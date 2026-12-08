-- 1. Record Supabase's automatic-RLS helper in a migration and lock it down.
--
-- public.rls_auto_enable() and the event trigger ensure_rls were created by
-- the dashboard's automatic-RLS option, so they existed only in the live
-- database. They turn on Row Level Security for every new table in public.
-- The definitions below are copied unchanged from the live database, so the
-- migration files and the database match again.
--
-- The function is SECURITY DEFINER in the exposed public schema, and anon and
-- authenticated could execute it. Only the event trigger needs it, and event
-- triggers do not check EXECUTE when they fire, so nobody else gets to call it.

create or replace function public.rls_auto_enable()
 returns event_trigger
 language plpgsql
 security definer
 set search_path to 'pg_catalog'
as $function$
declare
  cmd record;
  tbl name;
begin
  for cmd in
    select *
    from pg_event_trigger_ddl_commands()
    where command_tag in ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      and object_type in ('table','partitioned table')
  loop
     if cmd.schema_name is not null and cmd.schema_name in ('public') and cmd.schema_name not in ('pg_catalog','information_schema') and cmd.schema_name not like 'pg_toast%' and cmd.schema_name not like 'pg_temp%' then
      begin
        select c.relname into tbl from pg_catalog.pg_class c where c.oid = cmd.objid;
        execute format('alter table if exists %I.%I enable row level security', cmd.schema_name, tbl);
        raise log 'rls_auto_enable: enabled RLS on %', cmd.object_identity;
      exception
        when others then
          raise log 'rls_auto_enable: failed to enable RLS on %', cmd.object_identity;
      end;
     else
        raise log 'rls_auto_enable: skip % (either system schema or not in enforced list: %.)', cmd.object_identity, cmd.schema_name;
     end if;
  end loop;
end;
$function$;

do $$
begin
  if not exists (select 1 from pg_event_trigger where evtname = 'ensure_rls') then
    create event trigger ensure_rls
      on ddl_command_end
      when tag in ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      execute function public.rls_auto_enable();
  end if;
end;
$$;

revoke execute on function public.rls_auto_enable() from public, anon, authenticated;

-- 2. Signed-in users may only change a recipe's title, ingredients and
-- instructions. id, user_id and created_at can no longer be updated by the
-- app's roles (the update policy already stopped moving a recipe to another
-- user; this closes the remaining columns, as was done for chat_messages).
-- Select, insert and delete privileges, and all RLS policies, are unchanged.

revoke update on table public.recipes from authenticated;
grant update (title, ingredients, instructions) on table public.recipes to authenticated;
