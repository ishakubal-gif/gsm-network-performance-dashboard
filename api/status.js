'use strict';

const { getReadingsCount, handleServerError } = require('../lib/readings');

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed.' });
  }

  try {
    const readings = await getReadingsCount();
    return res.status(200).json({
      status: 'online',
      database: 'postgresql',
      readings,
      server_time: new Date().toISOString(),
    });
  } catch (err) {
    return handleServerError(res, 'GET /api/status', err);
  }
};
