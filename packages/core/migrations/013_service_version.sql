-- Versão da configuração de cada serviço (#24): aumenta a cada edição do admin. O
-- formulário envia a versão que abriu, e uma edição desatualizada é recusada em
-- vez de desfazer a mais recente. As checagens do worker não mudam a versão.
ALTER TABLE services ADD COLUMN version INTEGER NOT NULL DEFAULT 1;
