'use strict';

const { getLatestReading, handleServerError } = require('../lib/readings');

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed.' });
  }

  try {
    const reading = await getLatestReading();
    if (!reading) {
      return res.status(200).json({ message: 'No readings yet', reading: null });
    }
    return res.status(200).json({ reading });
  } catch (err) {
    return handleServerError(res, 'GET /api/latest', err);
  }
};
