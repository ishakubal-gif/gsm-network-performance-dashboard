'use strict';

if (process.env.NODE_ENV !== 'production') {
  try {
    const dotenv = require('dotenv');
    dotenv.config({ path: '.env.local' });
    dotenv.config();
  } catch {
    // dotenv is optional if env vars are injected by the runtime
  }
}

const { Pool } = require('pg');

const GLOBAL_POOL_KEY = '__gsmDashboardPgPool';

/**
 * Return a shared pg.Pool instance suitable for both long-lived Node
 * servers and Vercel serverless functions.
 */
function getPool() {
  if (globalThis[GLOBAL_POOL_KEY]) {
    return globalThis[GLOBAL_POOL_KEY];
  }

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    const err = new Error('DATABASE_URL environment variable is not configured.');
    err.code = 'MISSING_DATABASE_URL';
    throw err;
  }

  const useSsl = process.env.PGSSL !== 'disable' && !connectionString.includes('sslmode=disable');

  const pool = new Pool({
    connectionString,
    ssl: useSsl ? { rejectUnauthorized: false } : false,
    max: Number(process.env.PG_POOL_MAX || 5),
    idleTimeoutMillis: 20000,
    connectionTimeoutMillis: 10000,
  });

  pool.on('error', (err) => {
    console.error('[db] Unexpected PostgreSQL pool error:', err.message);
  });

  globalThis[GLOBAL_POOL_KEY] = pool;
  return pool;
}

/**
 * Execute a parameterised SQL query.
 */
async function query(text, params = []) {
  const pool = getPool();
  return pool.query(text, params);
}

module.exports = {
  getPool,
  query,
};
