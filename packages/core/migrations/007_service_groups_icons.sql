-- Grupo e ícone de cada serviço. O grupo é um texto livre (NULL = sem grupo):
-- os grupos de um painel são os nomes usados pelos seus serviços. O ícone é a
-- chave de um ícone do catálogo embutido (NULL = ícone padrão).
ALTER TABLE services ADD COLUMN group_name TEXT;
ALTER TABLE services ADD COLUMN icon TEXT;

CREATE INDEX services_dashboard_group ON services (dashboard_id, group_name);
