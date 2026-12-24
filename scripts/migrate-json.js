'use strict';
/**
 * scripts/migrate-json.js — Safe JSON-to-PostgreSQL Migration Script
 *
 * Reads data/gsm_data.json (or a custom path passed as first argument)
 * without modifying or deleting the original JSON file, validates each
 * record, and inserts it into PostgreSQL inside a transaction.
 *
 * Usage:
 *   node scripts/migrate-json.js
 *   node scripts/migrate-json.js path/to/custom.json
 *   node scripts/migrate-json.js --dry-run
 */

const dotenv = require('dotenv');
dotenv.config({ path: '.env.local' });
dotenv.config();
const fs = require('fs');
const path = require('path');
const { getPool } = require('../lib/db');
const { getQuality } = require('../lib/readings');

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const fileArg = args.find((a) => !a.startsWith('--'));
const jsonPath = path.resolve(process.cwd(), fileArg || path.join('data', 'gsm_data.json'));

function normalizeRecord(raw) {
  const rssi = Number(raw.rssi);
  if (!Number.isFinite(rssi) || rssi < -125 || rssi > -20) {
    return null;
  }

  const callSuccess = Number(raw.call_success) === 1 ? 1 : 0;
  const location = String(raw.location || 'Unknown Location').trim().slice(0, 200) || 'Unknown Location';
  const contributorName = String(raw.contributor_name || 'Legacy JSON Import').trim().slice(0, 120) || 'Legacy JSON Import';

  let submittedAt = raw.timestamp ? new Date(raw.timestamp) : new Date();
  if (Number.isNaN(submittedAt.getTime())) submittedAt = new Date();

  let recordedDate = raw.recorded_date ? String(raw.recorded_date).slice(0, 10) : '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(recordedDate)) {
    recordedDate = submittedAt.toISOString().slice(0, 10);
  }

  const recordedTime = String(raw.time || raw.recorded_time || '').trim().slice(0, 16);
  const roundedRssi = Math.round(rssi * 10) / 10;

  return {
    contributor_name: contributorName,
    recorded_date: recordedDate,
    recorded_time: recordedTime,
    location,
    rssi: roundedRssi,
    call_success: callSuccess,
    quality: getQuality(roundedRssi),
    submitted_at: submittedAt.toISOString(),
  };
}

async function run() {
  if (!fs.existsSync(jsonPath)) {
    console.error(`JSON file not found: ${jsonPath}`);
    process.exit(1);
  }

  const rawText = fs.readFileSync(jsonPath, 'utf8');
  const parsed = JSON.parse(rawText);
  const observations = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed.observations)
      ? parsed.observations
      : [];

  console.log(`Found ${observations.length} observation(s) in ${jsonPath}`);

  const validRecords = [];
  let skipped = 0;
  for (const item of observations) {
    const norm = normalizeRecord(item);
    if (norm) validRecords.push(norm);
    else skipped++;
  }

  console.log(`Validated: ${validRecords.length}, Skipped invalid: ${skipped}`);

  if (dryRun) {
    console.log('[dry-run] No database changes made.');
    return;
  }

  const pool = getPool();
  const client = await pool.connect();

  try {
    const schemaPath = path.resolve(__dirname, '..', 'schema.sql');
    if (fs.existsSync(schemaPath)) {
      const schemaSql = fs.readFileSync(schemaPath, 'utf8');
      await client.query(schemaSql);
    }

    await client.query('BEGIN');
    let inserted = 0;
    let duplicates = 0;

    for (const rec of validRecords) {
      // Idempotency check: skip if an identical record already exists
      const existing = await client.query(
        `SELECT id FROM gsm_readings
         WHERE contributor_name = $1
           AND recorded_date = $2
           AND recorded_time = $3
           AND location = $4
           AND rssi = $5
           AND call_success = $6
         LIMIT 1`,
        [
          rec.contributor_name,
          rec.recorded_date,
          rec.recorded_time,
          rec.location,
          rec.rssi,
          rec.call_success,
        ]
      );

      if (existing.rows.length > 0) {
        duplicates++;
        continue;
      }

      await client.query(
        `INSERT INTO gsm_readings (
          contributor_name, recorded_date, recorded_time, location,
          rssi, call_success, quality, submitted_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          rec.contributor_name,
          rec.recorded_date,
          rec.recorded_time,
          rec.location,
          rec.rssi,
          rec.call_success,
          rec.quality,
          rec.submitted_at,
        ]
      );
      inserted++;
    }

    await client.query('COMMIT');

    const verify = await client.query('SELECT COUNT(*)::int AS total FROM gsm_readings');
    console.log(`Migration complete: inserted=${inserted}, skipped_duplicates=${duplicates}`);
    console.log(`Total rows currently in gsm_readings: ${verify.rows[0].total}`);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Migration failed and rolled back:', err.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

run();
