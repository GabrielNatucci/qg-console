-- Posição do bloco de widgets em cada painel (#16): acima da grade (Topo), à
-- esquerda ou à direita dela. Vale para Relógio e clima.
ALTER TABLE dashboards ADD COLUMN widgets_position TEXT NOT NULL DEFAULT 'top' CHECK (widgets_position IN ('top', 'left', 'right'));
