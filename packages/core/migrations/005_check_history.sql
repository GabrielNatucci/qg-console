-- Histórico das checagens concluídas, para o gráfico de disponibilidade. O worker
-- grava uma amostra por resultado e apaga as antigas (veja CHECK_HISTORY_RETENTION_MS).
CREATE TABLE check_samples (
  service_id INTEGER NOT NULL REFERENCES services (id) ON DELETE CASCADE,
  checked_at INTEGER NOT NULL,
  online INTEGER NOT NULL CHECK (online IN (0, 1))
) STRICT;

-- Leitura por serviço (gráfico do painel e remoção em cascata) e limpeza por idade.
CREATE INDEX check_samples_service ON check_samples (service_id, checked_at);
CREATE INDEX check_samples_checked_at ON check_samples (checked_at);
