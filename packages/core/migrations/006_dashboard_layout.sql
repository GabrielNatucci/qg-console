-- Preferências da grade de cada painel, ajustadas pelo modal Editar painel.
ALTER TABLE dashboards ADD COLUMN grid_columns INTEGER NOT NULL DEFAULT 3 CHECK (grid_columns BETWEEN 1 AND 4);
ALTER TABLE dashboards ADD COLUMN density TEXT NOT NULL DEFAULT 'comfortable' CHECK (density IN ('comfortable', 'compact'));
