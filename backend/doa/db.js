import pg from "pg";
import "dotenv/config";
import csv from "csv-parser";
import fs from "fs";

const { Pool } = pg;
const db = new Pool({ connectionString: process.env.DATABASE_URL });

export async function createBatch(file) {
  const sql = `
    INSERT INTO "batch" (file_name, file_path, status)
    VALUES ($1, $2, $3)
    RETURNING id
  `;
  const { rows } = await db.query(sql, [
    file.originalname,
    file.path,
    "PENDING",
  ]);

  return rows[0].id;
}

// Create Batch + Validate & Store CSV Rows + Log Upload
export async function processUpload(file) {
  const rows = await new Promise((resolve, reject) => {
    const results = [];
    fs.createReadStream(file.path)
      .pipe(csv({ mapHeaders: ({ header }) => header.trim() }))
      .on("data", (row) => results.push(row))
      .on("end", () => resolve(results))
      .on("error", reject);
  });

  // Create Batch record
  const batchRes = await db.query(
    `INSERT INTO batch (file_name, file_path, status) VALUES ($1, $2, 'PENDING') RETURNING id`,
    [file.originalname, file.path],
  );
  const batchId = batchRes.rows[0].id;

  const validRows = [];
  const invalidRows = [];
  const seenIds = new Set();
  const requiredFields = [
    "transaction_id",
    "customer_name",
    "account_number",
    "amount",
  ];

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const rowNumber = i + 2; // +2 accounts for 0-index and CSV header row

    // Validating all 4 mandatory fields
    const transaction_id = row.transaction_id.trim();
    const customer_name = row.customer_name.trim();
    const account_number = row.account_number.trim();
    const numericAmount = parseFloat(row.amount);

    if (
      !transaction_id ||
      !customer_name ||
      !account_number ||
      !numericAmount
    ) {
      invalidRows.push({
        row: rowNumber,
        data: row,
        reason: `Missing mandatory field`,
      });
      continue;
    }

    // Validate amount > 0
    if (isNaN(numericAmount) || numericAmount <= 0) {
      invalidRows.push({
        row: rowNumber,
        data: row,
        reason: "Amount must be greater than zero",
      });
      continue;
    }

    // Checking for duplicate records
    if (seenIds.has(transaction_id)) {
      invalidRows.push({
        row: rowNumber,
        data: row,
        reason: `Duplicate transaction_id '${transaction_id}' in file`,
      });
      continue;
    }

    // Insert with status PENDING
    try {
      const insertRes = await db.query(
        `INSERT INTO transaction (batch_id, transaction_id, customer_name, account_number, amount, status)
         VALUES ($1, $2, $3, $4, $5, 'PENDING')
         RETURNING *`,
        [batchId, transaction_id, customer_name, account_number, numericAmount],
      );
      seenIds.add(transaction_id);
      validRows.push(insertRes.rows[0]);
    } catch (err) {
      if (err.code === "23505") {
        invalidRows.push({
          row: rowNumber,
          data: row,
          reason: `transaction_id '${transaction_id}' already exists in database`,
        });
      } else {
        throw err;
      }
    }
  }

  await db.query(
    `UPDATE batch
   SET total_rows = $1, valid_rows = $2, invalid_rows = $3
   WHERE id = $4`,
    [rows.length, validRows.length, invalidRows.length, batchId],
  );

  await logAudit(
    batchId,
    "BATCH_UPLOADED",
    `Uploaded ${file.originalname}: ${validRows.length} valid, ${invalidRows.length} invalid`,
  );

  return { batchId, validCount: validRows.length, invalidRows };
}

export async function getBatches() {
  const sql = `
    SELECT *
    FROM batch
    ORDER BY created_at DESC
  `;

  const { rows } = await db.query(sql);
  return rows;
}
// Get single batch and its transactions
export async function getBatchById(batchId) {
  const batchRes = await db.query(`SELECT * FROM batch WHERE id = $1`, [
    batchId,
  ]);
  if (batchRes.rows.length === 0) return null;

  const txRes = await db.query(
    `SELECT * FROM transaction WHERE batch_id = $1 ORDER BY id ASC`,
    [batchId],
  );

  return {
    ...batchRes.rows[0],
    transactions: txRes.rows,
  };
}

// Approve Batch (PENDING -> AUTHORIZED) + Audit Log
export async function approveBatch(batchId) {
  const batchRes = await db.query(`SELECT * FROM batch WHERE id = $1`, [
    batchId,
  ]);
  if (batchRes.rows.length === 0) return null;

  const updatedTx = await db.query(
    `UPDATE transaction 
     SET status = 'AUTHORIZED' 
     WHERE batch_id = $1 AND status = 'PENDING' 
     RETURNING id`,
    [batchId],
  );

  await db.query(`UPDATE batch SET status = 'APPROVED' WHERE id = $1`, [
    batchId,
  ]);

  await logAudit(
    batchId,
    "BATCH_APPROVED",
    `Approved batch #${batchId}: ${updatedTx.rowCount} pending transactions authorized`,
  );

  return { batchId, authorizedCount: updatedTx.rowCount };
}

// Helper: Log actions to AuditLog
export async function logAudit(batchId, action, details) {
  await db.query(
    `INSERT INTO audit_log (batch_id, action, details) VALUES ($1, $2, $3)`,
    [batchId, action, details],
  );
}

//  Get all Audit Logs
export async function getAuditLogs() {
  const { rows } = await db.query(
    `SELECT * FROM audit_log ORDER BY created_at DESC`,
  );
  return rows;
}
