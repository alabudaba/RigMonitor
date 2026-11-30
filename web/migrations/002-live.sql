ALTER TABLE device_links ADD COLUMN next_poll INTEGER NOT NULL DEFAULT 0;
ALTER TABLE device_links ADD COLUMN denied INTEGER NOT NULL DEFAULT 0;
ALTER TABLE device_links ADD COLUMN name TEXT NOT NULL DEFAULT 'My PC';
ALTER TABLE devices ADD COLUMN inventory TEXT;
CREATE INDEX sessions_user ON sessions(user_id);
CREATE INDEX sessions_expiry ON sessions(expires_at);
CREATE INDEX devices_user ON devices(user_id);
CREATE INDEX links_expiry ON device_links(expires_at);

