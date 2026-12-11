CREATE TABLE dashboards (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  position INTEGER NOT NULL
) STRICT;

INSERT INTO dashboards (id, name, position) VALUES (1, 'Homelab', 0);

-- Recria a tabela para incluir o painel e a posição na grade. Os serviços
-- existentes vão para o painel padrão, na ordem em que foram criados.
CREATE TABLE services_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  dashboard_id INTEGER NOT NULL REFERENCES dashboards (id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  monitoring INTEGER NOT NULL DEFAULT 1 CHECK (monitoring IN (0, 1)),
  online INTEGER CHECK (online IN (0, 1)),
  latency_ms INTEGER,
  checked_at INTEGER
) STRICT;

INSERT INTO services_new (id, dashboard_id, position, name, url, monitoring, online, latency_ms, checked_at)
SELECT id, 1, row_number() OVER (ORDER BY id) - 1, name, url, monitoring, online, latency_ms, checked_at
FROM services;

-- Preserva o maior id já emitido (AUTOINCREMENT), mesmo que o serviço com esse
-- id tenha sido removido, para que ids antigos nunca sejam reutilizados.
INSERT INTO sqlite_sequence (name, seq)
SELECT 'services_new', 0
WHERE NOT EXISTS (SELECT 1 FROM sqlite_sequence WHERE name = 'services_new');

UPDATE sqlite_sequence
SET seq = max(seq, coalesce((SELECT seq FROM sqlite_sequence WHERE name = 'services'), 0))
WHERE name = 'services_new';

DROP TABLE services;
ALTER TABLE services_new RENAME TO services;

CREATE INDEX services_dashboard_position ON services (dashboard_id, position);
