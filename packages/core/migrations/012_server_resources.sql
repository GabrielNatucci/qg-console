-- Última leitura de CPU e RAM do host, gravada pelo worker para o widget
-- Recursos do servidor (#15). Uma métrica sem valor tem o motivo em *_issue.
CREATE TABLE server_resources (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  sampled_at INTEGER NOT NULL,
  cpu_percent REAL CHECK (cpu_percent BETWEEN 0 AND 100),
  cpu_issue TEXT CHECK (cpu_issue IN ('missing', 'lxcfs', 'unreadable')),
  memory_used_bytes INTEGER CHECK (memory_used_bytes >= 0),
  memory_total_bytes INTEGER CHECK (memory_total_bytes > 0),
  memory_issue TEXT CHECK (memory_issue IN ('missing', 'lxcfs', 'unreadable'))
) STRICT;
