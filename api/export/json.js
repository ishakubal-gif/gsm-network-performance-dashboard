'use strict';

const { listReadings, handleServerError } = require('../../lib/readings');

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed.' });
  }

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
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="gsm_readings_${stamp}.json"`);
    return res.status(200).send(payload);
  } catch (err) {
    return handleServerError(res, 'GET /api/export/json', err);
  }
};
