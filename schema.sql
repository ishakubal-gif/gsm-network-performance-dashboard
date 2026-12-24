-- PostgreSQL Schema for GSM Network Performance Dashboard
-- Compatible with Neon PostgreSQL (PostgreSQL 15+)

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

CREATE INDEX IF NOT EXISTS idx_gsm_readings_recorded_date
  ON gsm_readings (recorded_date DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_gsm_readings_location
  ON gsm_readings (location);

CREATE INDEX IF NOT EXISTS idx_gsm_readings_contributor
  ON gsm_readings (LOWER(contributor_name));
