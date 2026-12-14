-- Remove os grupos de serviços (#40). Os ícones continuam.
DROP INDEX services_dashboard_group;
ALTER TABLE services DROP COLUMN group_name;
