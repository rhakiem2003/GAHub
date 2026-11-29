begin;

select plan(3);

select ok(
  exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'notification_events'
      and policyname = 'operators can update notification events'
      and cmd = 'UPDATE'
  ),
  'notification updates require an operational workspace role'
);

select ok(
  not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'notification_events'
      and policyname = 'members can update notification events'
  ),
  'read-only members cannot update notification events'
);

select ok(
  exists (
    select 1 from pg_trigger
    where tgname = 'validate_document_file_workspace'
      and tgrelid = 'public.document_files'::regclass
      and not tgisinternal
  ),
  'document files validate workspace ownership'
);

select * from finish();
rollback;
