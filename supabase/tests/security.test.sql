begin;

select plan(7);

select ok(
  (select relrowsecurity from pg_class where oid = 'public.profiles'::regclass),
  'profiles has row level security enabled'
);
select ok(
  (select relrowsecurity from pg_class where oid = 'public.workspaces'::regclass),
  'workspaces has row level security enabled'
);
select ok(
  (select relrowsecurity from pg_class where oid = 'public.workspace_members'::regclass),
  'workspace_members has row level security enabled'
);
select ok(
  (select relrowsecurity from pg_class where oid = 'public.document_records'::regclass),
  'document_records has row level security enabled'
);
select ok(
  (select relrowsecurity from pg_class where oid = 'public.tasks'::regclass),
  'tasks has row level security enabled'
);
select ok(
  not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'workspace_members'
      and cmd in ('INSERT', 'UPDATE', 'DELETE', 'ALL')
  ),
  'clients cannot create, change, or delete workspace memberships'
);
select ok(
  exists (
    select 1 from storage.buckets
    where id = 'gahub-private' and public = false
  ),
  'private storage bucket exists and is not public'
);

select * from finish();
rollback;
