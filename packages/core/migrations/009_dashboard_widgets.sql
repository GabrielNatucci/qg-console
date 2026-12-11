-- Conteúdo da faixa de widgets de cada painel (Saúde da rede ou Relógio e clima),
-- com o fuso do relógio e a cidade do clima.
ALTER TABLE dashboards ADD COLUMN widgets TEXT NOT NULL DEFAULT 'health' CHECK (widgets IN ('health', 'clock-weather'));
ALTER TABLE dashboards ADD COLUMN time_zone TEXT NOT NULL DEFAULT 'America/Sao_Paulo';
ALTER TABLE dashboards ADD COLUMN weather_city TEXT NOT NULL DEFAULT 'São Paulo';
