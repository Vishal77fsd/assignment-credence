import express from "express";
import cors from "cors";
import multer from "multer";
import "dotenv/config";
import {
  processUpload,
  getBatches,
  getAuditLogs,
  getBatchById,
  approveBatch,
} from "./doa/db.js";
const app = express();

app.use(express.urlencoded({ extended: true }));
app.use(cors());

// Configure Multer (saves files to an 'uploads/' folder)
const upload = multer({
  dest: "uploads/",
});

// HEALTH CHECK
app.get("/", (req, res) => {
  res.send("Hello World");
});

// FILE UPLOAD
app.post("/upload", upload.single("file"), async (req, res) => {
  try {
    const data = req.file;
    console.log(data);

    if (!data) {
      return res
        .status(400)
        .json({ message: "No file received", success: false });
    }

    // Save batch record in SQL and get the new batch ID
    const result = await processUpload(data);

    return res.json({
      message: "CSV file uploaded successfully.",
      success: true,
      ...result,
      file: req.file,
    });
  } catch (err) {
    console.log(err);
    return res.json({
      error: err.text,
      status: false,
    });
  }
});

// GET BATCHES
app.get("/batches", async (req, res, next) => {
  try {
    const batches = await getBatches();
    return res.json({
      success: true,
      batches,
    });
  } catch (err) {
    next(err);
  }
});

// GET /batches/:id
app.get("/batches/:id", async (req, res, next) => {
  try {
    const batch = await getBatchById(req.params.id);
    if (!batch) {
      return res
        .status(404)
        .json({ success: false, message: "Batch not found" });
    }
    return res.json({ success: true, batch });
  } catch (err) {
    next(err);
  }
});

// POST /batches/:id/approve
app.post("/batches/:id/approve", async (req, res, next) => {
  try {
    const result = await approveBatch(req.params.id);
    if (!result) {
      return res
        .status(404)
        .json({ success: false, message: "Batch not found" });
    }
    return res.json({
      success: true,
      message: "Batch approved",
      ...result,
    });
  } catch (err) {
    next(err);
  }
});

// GET /audit-logs
app.get("/audit-logs", async (req, res, next) => {
  try {
    const logs = await getAuditLogs();
    return res.json({ success: true, logs });
  } catch (err) {
    next(err);
  }
});

app.listen(3000, () => {
  console.log("Server is running on http://localhost:3000");
});
