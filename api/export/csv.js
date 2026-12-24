'use strict';

const { listReadings, exportAsCSV, handleServerError } = require('../../lib/readings');

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed.' });
  }

  try {
    const readings = await listReadings(req.query || {});
    const csv = exportAsCSV(readings);
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="gsm_readings_${stamp}.csv"`);
    return res.status(200).send(csv);
  } catch (err) {
    return handleServerError(res, 'GET /api/export/csv', err);
  }
};
