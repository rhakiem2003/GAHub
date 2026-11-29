begin;

select plan(11);

select ok(
  not exists (
    select 1
    from pg_class as relation
    join pg_namespace as namespace on namespace.oid = relation.relnamespace
    where namespace.nspname = 'public'
      and relation.relkind = 'r'
      and not relation.relrowsecurity
  ),
  'every public table has row level security enabled'
);

select ok(
  not exists (
    select 1
    from pg_class as relation
    join pg_namespace as namespace on namespace.oid = relation.relnamespace
    where namespace.nspname = 'public'
      and relation.relkind = 'r'
      and has_table_privilege('anon', relation.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
  ),
  'anonymous clients have no operational table privileges'
);

select ok(
  not exists (
    select 1
    from pg_class as relation
    join pg_namespace as namespace on namespace.oid = relation.relnamespace
    where namespace.nspname = 'public'
      and relation.relkind = 'r'
      and not has_table_privilege('authenticated', relation.oid, 'SELECT')
  ),
  'authenticated clients can read every RLS-protected operational table'
);

select ok(
  not has_table_privilege('authenticated', 'public.workspace_members', 'INSERT,UPDATE,DELETE,TRUNCATE')
  and not has_table_privilege('authenticated', 'public.profiles', 'INSERT,DELETE,TRUNCATE'),
  'authenticated clients cannot mutate memberships or create and delete profiles directly'
);

select ok(
  has_function_privilege('authenticated', 'public.is_workspace_member(uuid)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.has_workspace_role(uuid,text[])', 'EXECUTE')
  and not has_function_privilege('anon', 'public.is_workspace_member(uuid)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.has_workspace_role(uuid,text[])', 'EXECUTE'),
  'workspace authorization helpers are executable only by intended server and authenticated roles'
);

select ok(
  not has_function_privilege('anon', 'public.create_personal_workspace_for_new_user()', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.create_personal_workspace_for_new_user()', 'EXECUTE')
  and not has_function_privilege('anon', 'public.record_document_renewal()', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.record_document_renewal()', 'EXECUTE')
  and not has_function_privilege('anon', 'public.validate_document_file_workspace()', 'EXECUTE'),
  'trigger functions are not directly executable by browser roles'
);

select ok(
  has_function_privilege('service_role', 'public.enqueue_due_document_reminders(date)', 'EXECUTE')
  and has_function_privilege('service_role', 'public.claim_due_document_notifications(integer,interval)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.enqueue_due_document_reminders(date)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.claim_due_document_notifications(integer,interval)', 'EXECUTE'),
  'reminder queue reconciliation remains service-role-only'
);

select ok(
  has_function_privilege('authenticated', 'public.restore_workspace_backup(jsonb)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.restore_workspace_backup(jsonb)', 'EXECUTE')
  and not has_function_privilege('service_role', 'public.restore_workspace_backup(jsonb)', 'EXECUTE'),
  'restore is callable only through the authenticated owner-checked RPC'
);

select ok(
  to_regprocedure('public.invoke_gahub_reminder_delivery()') is not null
  and to_regprocedure('public.schedule_gahub_reminder_delivery()') is not null,
  'explicit reminder scheduler activation functions exist'
);

select ok(
  not has_function_privilege('anon', 'public.invoke_gahub_reminder_delivery()', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.invoke_gahub_reminder_delivery()', 'EXECUTE')
  and not has_function_privilege('anon', 'public.schedule_gahub_reminder_delivery()', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.schedule_gahub_reminder_delivery()', 'EXECUTE'),
  'browser roles cannot invoke or activate the reminder scheduler'
);

select ok(
  exists (
    select 1
    from pg_constraint
    where conrelid = 'public.push_subscriptions'::regclass
      and conname = 'push_subscriptions_endpoint_https_check'
  ),
  'push subscriptions reject non-HTTPS or malformed endpoints'
);

select * from finish();
rollback;
