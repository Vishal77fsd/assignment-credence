# Transaction Import & Approval Tool

A small web application for uploading transaction data from a CSV file, reviewing imported batches, approving transactions, and viewing an audit history.

## Features

- Upload a CSV and validate its transaction rows.
- Review batches, including total, valid, and invalid row counts.
- View the transactions in each batch and their statuses.
- Approve a batch, which changes its pending transactions to `AUTHORIZED`.
- Review audit log entries for uploads and approvals.
- Download a sample CSV from the web page.

Each CSV must contain these column headers:

```csv
transaction_id,customer_name,account_number,amount
```

Amounts must be greater than zero. Duplicate transaction IDs and rows with missing required values are reported as invalid. The included sample file is [sample_transactions.csv](backend/sample_transactions.csv).

## Requirements

- Node.js and npm
- PostgreSQL

## Run locally

1. Create a PostgreSQL database for the application.
2. From the project root, run the SQL in [db.sql](backend/schema/db.sql) against that database. For example, with `psql`:

   ```sh
   psql -d your_database_name -f backend/schema/db.sql
   ```

3. Create `backend/.env` with your PostgreSQL connection string:

   ```env
   DATABASE_URL=postgresql://username:password@localhost:5432/your_database_name
   ```

4. Install dependencies and start the API:

   ```sh
   cd backend
   npm install
   npm start
   ```

   The API runs at `http://localhost:3000`.

5. Open [index.html](frontend/index.html) in a browser. The page connects to the API at `http://localhost:3000`.

## API endpoints

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/` | Check that the server is running |
| `POST` | `/upload` | Upload a CSV using the `file` form field |
| `GET` | `/batches` | List uploaded batches |
| `GET` | `/batches/:id` | Get a batch and its transactions |
| `POST` | `/batches/:id/approve` | Approve a batch |
| `GET` | `/audit-logs` | List audit log entries |