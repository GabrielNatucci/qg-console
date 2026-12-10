CREATE TABLE services (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  monitoring INTEGER NOT NULL DEFAULT 1 CHECK (monitoring IN (0, 1)),
  online INTEGER CHECK (online IN (0, 1)),
  latency_ms INTEGER,
  checked_at INTEGER
) STRICT;
