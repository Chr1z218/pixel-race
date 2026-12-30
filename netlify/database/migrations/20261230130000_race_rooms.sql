CREATE TABLE IF NOT EXISTS race_rooms (
 code VARCHAR(8) PRIMARY KEY,
 state JSONB NOT NULL,
 expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS race_rooms_expiry ON race_rooms(expires_at);
