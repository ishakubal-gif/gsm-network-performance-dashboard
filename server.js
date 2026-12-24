'use strict';
/**
 * server.js — GSM Dashboard Local Development Server (PostgreSQL-backed)
 *
 * Uses the exact same database and validation layer (lib/readings.js)
 * as the Vercel serverless functions in api/.
 */

const dotenv = require('dotenv');
dotenv.config({ path: '.env.local' });
dotenv.config();
const express = require('express');
const cors = require('cors');
const path = require('path');

const {
  checkRateLimit,
  validateReadingInput,
  listReadings,
  insertReading,
  getLatestReading,
  getReadingsCount,
  exportAsCSV,
  handleServerError,
} = require('./lib/readings');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({ limit: '32kb' }));
app.use(express.static(path.join(__dirname, 'public')));

app.get('/', (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.get('/api/data', async (req, res) => {
  try {
    const observations = await listReadings(req.query || {});
    res.json({
      metadata: {
        project: 'GSM Network Performance Dashboard',
        last_updated: new Date().toISOString(),
        total_readings: observations.length,
      },
      observations,
    });
  } catch (err) {
    handleServerError(res, 'GET /api/data', err);
  }
});

app.get('/api/latest', async (_req, res) => {
  try {
    const reading = await getLatestReading();
    if (!reading) {
      return res.json({ message: 'No readings yet', reading: null });
    }
    res.json({ reading });
  } catch (err) {
    handleServerError(res, 'GET /api/latest', err);
  }
});

app.get('/api/status', async (_req, res) => {
  try {
    const readings = await getReadingsCount();
    res.json({
      status: 'online',
      database: 'postgresql',
      readings,
      uptime_sec: Math.floor(process.uptime()),
      server_time: new Date().toISOString(),
    });
  } catch (err) {
    handleServerError(res, 'GET /api/status', err);
  }
});

app.post('/api/data', async (req, res) => {
  const rate = checkRateLimit(req);
  if (!rate.allowed) {
    res.setHeader('Retry-After', String(rate.retryAfterSec));
    return res.status(429).json({
      error: `Too many submissions. Please wait ${rate.retryAfterSec} seconds before trying again.`,
    });
  }

  const validation = validateReadingInput(req.body);
  if (!validation.ok) {
    return res.status(400).json({
      error: validation.errors[0],
      errors: validation.errors,
    });
  }

  try {
    const reading = await insertReading(validation.data);
    res.status(201).json({ success: true, reading });
  } catch (err) {
    handleServerError(res, 'POST /api/data', err);
  }
});

app.get('/api/export/csv', async (req, res) => {
  try {
    const readings = await listReadings(req.query || {});
    const csv = exportAsCSV(readings);
    const stamp = new Date().toISOString().slice(0, 10);
    res.set({
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="gsm_readings_${stamp}.csv"`,
    });
    res.send(csv);
  } catch (err) {
    handleServerError(res, 'GET /api/export/csv', err);
  }
});

app.get('/api/export/json', async (req, res) => {
  try {
    const observations = await listReadings(req.query || {});
    const payload = JSON.stringify(
      {
        metadata: {
          project: 'GSM Network Performance Dashboard',
          exported_at: new Date().toISOString(),
          total: observations.length,
        },
        observations,
      },
      null,
      2
    );
    const stamp = new Date().toISOString().slice(0, 10);
    res.set({
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="gsm_readings_${stamp}.json"`,
    });
    res.send(payload);
  } catch (err) {
    handleServerError(res, 'GET /api/export/json', err);
  }
});

if (require.main === module) {
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`GSM Dashboard server running on http://localhost:${PORT}`);
  });
}

module.exports = app;
