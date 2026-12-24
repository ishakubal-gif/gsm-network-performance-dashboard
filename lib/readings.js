'use strict';

const { query } = require('./db');
const { isValidLocation } = require('../public/locations');

const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 25;
const rateBuckets = new Map();

/**
 * Compute signal quality label from RSSI (dBm).
 * Preserves existing project thresholds:
 *   Strong >= -65 dBm
 *   Medium >= -85 dBm
 *   Weak   <  -85 dBm
 */
function getQuality(rssi) {
  if (rssi >= -65) return 'Strong';
  if (rssi >= -85) return 'Medium';
  return 'Weak';
}

/**
 * Extract client IP address from Vercel / Express request headers.
 */
function getClientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.headers['x-real-ip'] || req.socket?.remoteAddress || 'unknown';
}

/**
 * Lightweight sliding-window rate limiter for public submissions.
 */
function checkRateLimit(req) {
  const ip = getClientIp(req);
  const now = Date.now();
  const cutoff = now - RATE_LIMIT_WINDOW_MS;

  if (rateBuckets.size > 2000) {
    for (const [key, timestamps] of rateBuckets.entries()) {
      const recent = timestamps.filter((t) => t > cutoff);
      if (recent.length === 0) rateBuckets.delete(key);
      else rateBuckets.set(key, recent);
    }
  }

  const timestamps = (rateBuckets.get(ip) || []).filter((t) => t > cutoff);
  if (timestamps.length >= RATE_LIMIT_MAX_REQUESTS) {
    const oldest = timestamps[0];
    const retryAfterSec = Math.max(1, Math.ceil((oldest + RATE_LIMIT_WINDOW_MS - now) / 1000));
    return { allowed: false, retryAfterSec };
  }

  timestamps.push(now);
  rateBuckets.set(ip, timestamps);
  return { allowed: true, retryAfterSec: 0 };
}

/**
 * Validate and normalize a GSM reading submission payload.
 */
function validateReadingInput(body) {
  const errors = [];
  if (!body || typeof body !== 'object') {
    return { ok: false, errors: ['Invalid JSON request body.'] };
  }

  // Honeypot spam trap
  if (typeof body.website === 'string' && body.website.trim().length > 0) {
    return { ok: false, errors: ['Submission rejected.'] };
  }

  const contributorName = typeof body.contributor_name === 'string' ? body.contributor_name.trim() : '';
  if (!contributorName) {
    errors.push('Contributor name is required.');
  } else if (contributorName.length > 120) {
    errors.push('Contributor name must be 120 characters or fewer.');
  }

  const recordedDate = typeof body.recorded_date === 'string' ? body.recorded_date.trim() : '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(recordedDate)) {
    errors.push('Recording date must be in YYYY-MM-DD format.');
  } else {
    const parsed = new Date(`${recordedDate}T00:00:00Z`);
    const [y, m, d] = recordedDate.split('-').map(Number);
    if (
      Number.isNaN(parsed.getTime()) ||
      parsed.getUTCFullYear() !== y ||
      parsed.getUTCMonth() + 1 !== m ||
      parsed.getUTCDate() !== d ||
      y < 2000 ||
      y > 2100
    ) {
      errors.push('Recording date is not a valid calendar date.');
    }
  }

  const location = typeof body.location === 'string' ? body.location.trim() : '';
  if (!location) {
    errors.push('College location is required.');
  } else if (!isValidLocation(location)) {
    errors.push('Please select a valid VIT Mumbai college location from the list.');
  }

  const rssiRaw = body.rssi;
  const rssiNum = typeof rssiRaw === 'number' ? rssiRaw : Number(String(rssiRaw ?? '').trim());
  if (rssiRaw === undefined || rssiRaw === null || String(rssiRaw).trim() === '' || !Number.isFinite(rssiNum)) {
    errors.push('RSSI must be a valid number.');
  } else if (rssiNum < -125 || rssiNum > -20) {
    errors.push('RSSI must be between -125 and -20 dBm.');
  }

  let callSuccess = null;
  if (body.call_success === 1 || body.call_success === '1' || body.call_success === true) {
    callSuccess = 1;
  } else if (body.call_success === 0 || body.call_success === '0' || body.call_success === false) {
    callSuccess = 0;
  } else {
    errors.push('Call result must be Connected (1) or Dropped (0).');
  }

  let recordedTime = typeof body.time === 'string' ? body.time.trim() : '';
  if (!recordedTime) {
    recordedTime = new Date().toLocaleTimeString('en-IN', {
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Asia/Kolkata',
    });
  }
  if (recordedTime.length > 16) {
    recordedTime = recordedTime.slice(0, 16);
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  const roundedRssi = Math.round(rssiNum * 10) / 10;
  return {
    ok: true,
    data: {
      contributor_name: contributorName,
      recorded_date: recordedDate,
      recorded_time: recordedTime,
      location,
      rssi: roundedRssi,
      call_success: callSuccess,
      quality: getQuality(roundedRssi),
    },
  };
}

/**
 * Format a database row into the API response shape.
 */
function mapRow(row) {
  const dateStr =
    row.recorded_date instanceof Date
      ? row.recorded_date.toISOString().slice(0, 10)
      : String(row.recorded_date || '').slice(0, 10);
  const submittedIso =
    row.submitted_at instanceof Date
      ? row.submitted_at.toISOString()
      : new Date(row.submitted_at).toISOString();

  return {
    id: Number(row.id),
    contributor_name: row.contributor_name,
    recorded_date: dateStr,
    recorded_time: row.recorded_time || '',
    time: row.recorded_time || '',
    location: row.location,
    rssi: Number(row.rssi),
    call_success: Number(row.call_success),
    quality: row.quality,
    submitted_at: submittedIso,
    timestamp: submittedIso,
  };
}

const SORT_ALLOWLIST = {
  date_desc: 'recorded_date DESC, id DESC',
  date_asc: 'recorded_date ASC, id ASC',
  id_desc: 'id DESC',
  id_asc: 'id ASC',
};

/**
 * Build parameterised WHERE and ORDER BY clauses from query params.
 */
function buildFilterSql(filters = {}) {
  const conditions = [];
  const params = [];

  if (filters.contributor && String(filters.contributor).trim()) {
    params.push(`%${String(filters.contributor).trim()}%`);
    conditions.push(`contributor_name ILIKE $${params.length}`);
  }

  if (filters.date && /^\d{4}-\d{2}-\d{2}$/.test(String(filters.date).trim())) {
    params.push(String(filters.date).trim());
    conditions.push(`recorded_date = $${params.length}`);
  }

  if (filters.location && String(filters.location).trim()) {
    params.push(`%${String(filters.location).trim()}%`);
    conditions.push(`location ILIKE $${params.length}`);
  }

  if (filters.quality && ['Strong', 'Medium', 'Weak'].includes(String(filters.quality))) {
    params.push(String(filters.quality));
    conditions.push(`quality = $${params.length}`);
  }

  if (filters.call_success === '0' || filters.call_success === '1') {
    params.push(Number(filters.call_success));
    conditions.push(`call_success = $${params.length}`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const orderBy = SORT_ALLOWLIST[filters.sort] || SORT_ALLOWLIST.id_asc;

  return { whereClause, orderBy, params };
}

/**
 * Fetch readings from PostgreSQL with optional filters & sorting.
 */
async function listReadings(filters = {}) {
  const { whereClause, orderBy, params } = buildFilterSql(filters);
  const sql = `
    SELECT id, contributor_name, recorded_date, recorded_time, location,
           rssi, call_success, quality, submitted_at
    FROM gsm_readings
    ${whereClause}
    ORDER BY ${orderBy}
  `;
  const result = await query(sql, params);
  return result.rows.map(mapRow);
}

/**
 * Insert a validated reading into PostgreSQL.
 */
async function insertReading(data) {
  const sql = `
    INSERT INTO gsm_readings (
      contributor_name, recorded_date, recorded_time, location,
      rssi, call_success, quality
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7)
    RETURNING id, contributor_name, recorded_date, recorded_time, location,
              rssi, call_success, quality, submitted_at
  `;
  const params = [
    data.contributor_name,
    data.recorded_date,
    data.recorded_time,
    data.location,
    data.rssi,
    data.call_success,
    data.quality,
  ];
  const result = await query(sql, params);
  return mapRow(result.rows[0]);
}

/**
 * Get the most recently submitted reading.
 */
async function getLatestReading() {
  const sql = `
    SELECT id, contributor_name, recorded_date, recorded_time, location,
           rssi, call_success, quality, submitted_at
    FROM gsm_readings
    ORDER BY submitted_at DESC, id DESC
    LIMIT 1
  `;
  const result = await query(sql);
  return result.rows.length > 0 ? mapRow(result.rows[0]) : null;
}

/**
 * Get total reading count from PostgreSQL.
 */
async function getReadingsCount() {
  const result = await query('SELECT COUNT(*)::int AS total FROM gsm_readings');
  return result.rows[0]?.total || 0;
}

/**
 * Escape a single CSV cell safely per RFC 4180.
 */
function csvCell(value) {
  const str = value === undefined || value === null ? '' : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Convert reading records to an Excel- and Google-Sheets-compatible CSV string.
 */
function exportAsCSV(readings) {
  const headers = [
    'Record ID',
    'Contributor Name',
    'Recording Date',
    'Recording Time',
    'College Location',
    'RSSI (dBm)',
    'Call Result',
    'Signal Quality',
    'Submission Timestamp',
  ];

  const rows = readings.map((r) => [
    r.id,
    r.contributor_name,
    r.recorded_date,
    r.recorded_time || r.time || '',
    r.location,
    r.rssi,
    Number(r.call_success) === 1 ? 'Connected' : 'Dropped',
    r.quality,
    r.submitted_at || r.timestamp || '',
  ].map(csvCell).join(','));

  // Prefix UTF-8 BOM so Excel opens special characters cleanly
  return '\uFEFF' + [headers.map(csvCell).join(','), ...rows].join('\r\n');
}

/**
 * Send a safe JSON error response without leaking internal DB details.
 */
function handleServerError(res, context, err) {
  console.error(`[${context}]`, err?.message || err);
  if (err?.code === 'MISSING_DATABASE_URL') {
    return res.status(503).json({
      error: 'Database is not configured on the server.',
    });
  }
  return res.status(500).json({
    error: 'A server database error occurred. Please try again later.',
  });
}

module.exports = {
  getQuality,
  checkRateLimit,
  validateReadingInput,
  listReadings,
  insertReading,
  getLatestReading,
  getReadingsCount,
  exportAsCSV,
  handleServerError,
};
