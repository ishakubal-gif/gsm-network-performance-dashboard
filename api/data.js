'use strict';

const {
  checkRateLimit,
  validateReadingInput,
  listReadings,
  insertReading,
  handleServerError,
} = require('../lib/readings');

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'GET') {
    try {
      const observations = await listReadings(req.query || {});
      return res.status(200).json({
        metadata: {
          project: 'GSM Network Performance Dashboard',
          last_updated: new Date().toISOString(),
          total_readings: observations.length,
        },
        observations,
      });
    } catch (err) {
      return handleServerError(res, 'GET /api/data', err);
    }
  }

  if (req.method === 'POST') {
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
      return res.status(201).json({
        success: true,
        reading,
      });
    } catch (err) {
      return handleServerError(res, 'POST /api/data', err);
    }
  }

  res.setHeader('Allow', 'GET, POST');
  return res.status(405).json({ error: 'Method not allowed.' });
};
