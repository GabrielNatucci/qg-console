-- Aparência de cada painel, ajustada pelo modal Configurações.
ALTER TABLE dashboards ADD COLUMN theme TEXT NOT NULL DEFAULT 'estacao' CHECK (theme IN ('estacao', 'obsidiana', 'mare', 'ambar'));
ALTER TABLE dashboards ADD COLUMN card_shape TEXT NOT NULL DEFAULT 'rectangular' CHECK (card_shape IN ('rectangular', 'square'));
