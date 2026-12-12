-- Tema único da aplicação (#41), em vez de um tema por painel. Começa com o
-- tema do primeiro painel, o que abria em `/` e nas páginas fora de um painel.
CREATE TABLE app_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  theme TEXT NOT NULL DEFAULT 'estacao' CHECK (theme IN ('estacao', 'obsidiana', 'mare', 'ambar'))
) STRICT;

INSERT INTO app_settings (id, theme)
VALUES (1, coalesce((SELECT theme FROM dashboards ORDER BY position, id LIMIT 1), 'estacao'));

ALTER TABLE dashboards DROP COLUMN theme;
