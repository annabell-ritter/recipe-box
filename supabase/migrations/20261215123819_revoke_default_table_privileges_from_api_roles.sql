-- New tables in public no longer give anon and authenticated any rights by default.
--
-- Supabase set up default privileges so that every table the postgres role
-- creates in public (which is how migrations run) gives anon and
-- authenticated TRUNCATE, REFERENCES, TRIGGER and MAINTAIN. They already got
-- no select, insert, update or delete. The Data API cannot use these four
-- rights, but RLS does not apply to TRUNCATE, and users should only get what
-- a migration grants them on purpose.
--
-- This changes only tables created from now on. The existing tables (recipes,
-- chat_messages) never had these rights: their migrations revoke all from
-- anon and authenticated and then grant only what the app needs. Keep doing
-- that in every new table migration.
--
-- service_role keeps its default rights; the app never uses that role.
-- Tables created by supabase_admin (Supabase itself) follow that role's own
-- defaults, which migrations cannot change.

alter default privileges for role postgres in schema public
  revoke truncate, references, trigger, maintain on tables from anon, authenticated;
