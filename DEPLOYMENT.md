# Neon PostgreSQL & Vercel Deployment Guide

## 1. Create a Neon PostgreSQL Database

1. Sign in at [Neon](https://neon.tech) and create a new project (e.g., `gsm-dashboard`).
2. Copy the **Connection String** (it looks like `postgresql://user:password@ep-xxx.region.aws.neon.tech/neondb?sslmode=require`).
3. Open the **Neon SQL Editor** in your Neon project and run the contents of [schema.sql](schema.sql) to create the `gsm_readings` table and indexes:

```sql
CREATE TABLE IF NOT EXISTS gsm_readings (
  id               SERIAL PRIMARY KEY,
  contributor_name VARCHAR(120) NOT NULL CHECK (char_length(trim(contributor_name)) > 0),
  recorded_date    DATE         NOT NULL,
  recorded_time    VARCHAR(16)  NOT NULL DEFAULT '',
  location         VARCHAR(200) NOT NULL CHECK (char_length(trim(location)) > 0),
  rssi             NUMERIC(5,1) NOT NULL CHECK (rssi >= -125 AND rssi <= -20),
  call_success     SMALLINT     NOT NULL CHECK (call_success IN (0, 1)),
  quality          VARCHAR(16)  NOT NULL CHECK (quality IN ('Strong', 'Medium', 'Weak')),
  submitted_at     TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
```

## 2. Migrate Existing JSON Records (Local)

1. Copy `.env.example` to `.env` and set `DATABASE_URL` to your Neon PostgreSQL connection string.
2. Install dependencies:
   ```bash
   npm install
   ```
3. Run the safe migration script (it reads `data/gsm_data.json` without modifying or deleting it):
   ```bash
   npm run migrate
   ```
   You can preview without writing to the database using:
   ```bash
   node scripts/migrate-json.js --dry-run
   ```

## 3. Deploy to Vercel

1. Push this repository to GitHub / GitLab / Bitbucket.
2. Go to [Vercel](https://vercel.com) → **Add New Project** → import your repository.
3. Leave the **Framework Preset** as **Other** (static files + `api/` serverless functions are configured via `vercel.json`).
4. Under **Environment Variables**, add:
   - **Name**: `DATABASE_URL`
   - **Value**: Your Neon PostgreSQL connection string (`postgresql://...?sslmode=require`)
   - **Environments**: Production, Preview, Development
5. Click **Deploy**.

## 4. Verify Production Deployment

- Open `https://<your-project>.vercel.app/api/status` — it should return `{"status":"online","database":"postgresql",...}`.
- Open `https://<your-project>.vercel.app/mobile.html` — submit a test GSM reading.
- Open `https://<your-project>.vercel.app/` — confirm the reading appears on the Dashboard charts and table.
- Open `https://<your-project>.vercel.app/admin.html` — test search, date/location filters, sorting, and **Download CSV**.
