-- Aceita certificados TLS inválidos (por exemplo, autoassinados) nas checagens.
ALTER TABLE services ADD COLUMN ignore_tls_errors INTEGER NOT NULL DEFAULT 0 CHECK (ignore_tls_errors IN (0, 1));

-- Aumenta a cada mudança que invalida o resultado (URL, monitoramento, TLS). O worker
-- só grava uma checagem se a geração ainda for a mesma de quando ela começou.
ALTER TABLE services ADD COLUMN check_generation INTEGER NOT NULL DEFAULT 0;

CREATE INDEX services_due_checks ON services (monitoring, checked_at);

-- Configuração do worker em execução, usada pelo painel para saber quando um
-- resultado ficou antigo.
CREATE TABLE worker_status (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  interval_ms INTEGER NOT NULL,
  timeout_ms INTEGER NOT NULL,
  started_at INTEGER NOT NULL
) STRICT;
