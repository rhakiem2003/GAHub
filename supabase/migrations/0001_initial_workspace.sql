-- GAHub Personal-first v1.3
-- One owner in V1; workspace isolation and membership model are present from day one.
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  avatar_url text,
  preferences jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'Workspace GA Saya',
  timezone text not null default 'Asia/Jakarta',
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.workspace_members (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'owner'
    check (role in ('owner', 'ga_operator', 'supervisor', 'finance', 'read_only')),
  status text not null default 'active' check (status in ('active', 'invited', 'disabled')),
  joined_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);

create or replace function public.is_workspace_member(target_workspace uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.workspace_members wm
    where wm.workspace_id = target_workspace
      and wm.user_id = auth.uid()
      and wm.status = 'active'
  );
$$;

create or replace function public.has_workspace_role(target_workspace uuid, allowed_roles text[])
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.workspace_members wm
    where wm.workspace_id = target_workspace
      and wm.user_id = auth.uid()
      and wm.status = 'active'
      and wm.role = any(allowed_roles)
  );
$$;

-- Initial personal workspace is created by the auth trigger. Public sign-up stays disabled in Auth settings.
create or replace function public.create_personal_workspace_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  new_workspace_id uuid;
  workspace_name text;
  display_name_value text;
begin
  workspace_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'workspace_name'), ''),
    'Workspace GA Saya'
  );
  display_name_value := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'Owner'
  );

  insert into public.profiles (user_id, display_name)
  values (new.id, display_name_value)
  on conflict (user_id) do nothing;

  insert into public.workspaces (name, timezone)
  values (workspace_name, 'Asia/Jakarta')
  returning id into new_workspace_id;

  insert into public.workspace_members (workspace_id, user_id, role, status, joined_at)
  values (new_workspace_id, new.id, 'owner', 'active', now());

  return new;
end;
$$;

drop trigger if exists on_auth_user_created_gahub on auth.users;
create trigger on_auth_user_created_gahub
  after insert on auth.users
  for each row execute procedure public.create_personal_workspace_for_new_user();

create table if not exists public.document_records (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  document_type text not null,
  name text not null,
  number text not null default '',
  vehicle_number text not null default '',
  owner_name text not null default '',
  entity_name text not null default '',
  issued_at date,
  expires_at date,
  notes text not null default '',
  archived_at timestamptz,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_by uuid not null references auth.users(id) on delete restrict,
  updated_at timestamptz not null default now()
);

create table if not exists public.document_files (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  document_id uuid not null references public.document_records(id) on delete cascade,
  storage_path text not null unique,
  file_name text not null,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes >= 0),
  uploaded_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now()
);

create table if not exists public.renewal_history (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  document_id uuid not null references public.document_records(id) on delete cascade,
  previous_expiry date,
  new_expiry date,
  file_id uuid references public.document_files(id) on delete set null,
  note text not null default '',
  changed_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now()
);

create or replace function public.record_document_renewal()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if new.expires_at is distinct from old.expires_at then
    insert into public.renewal_history (
      workspace_id, document_id, previous_expiry, new_expiry, note, changed_by
    )
    values (
      new.workspace_id, new.id, old.expires_at, new.expires_at,
      'Perubahan tanggal berlaku dicatat otomatis dari form dokumen.',
      coalesce(auth.uid(), new.updated_by)
    );
  end if;
  return new;
end;
$$;

drop trigger if exists on_document_expiry_changed on public.document_records;
create trigger on_document_expiry_changed
  after update of expires_at on public.document_records
  for each row execute procedure public.record_document_renewal();

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  title text not null,
  details text not null default '',
  category text not null default 'Operasional'
    check (category in ('Operasional', 'Administrasi', 'Follow-up', 'Pemeliharaan', 'Lainnya')),
  priority text not null default 'Sedang'
    check (priority in ('Tinggi', 'Sedang', 'Rendah')),
  status text not null default 'Belum Mulai'
    check (status in ('Belum Mulai', 'Berjalan', 'Selesai', 'Ditunda', 'Dibatalkan')),
  start_at date,
  due_at date,
  notes text not null default '',
  linked_entity_type text,
  linked_entity_id uuid,
  completed_at timestamptz,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_by uuid not null references auth.users(id) on delete restrict,
  updated_at timestamptz not null default now()
);

create table if not exists public.document_templates (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid references public.workspaces(id) on delete cascade,
  template_key text not null,
  name text not null,
  version integer not null default 1 check (version > 0),
  schema jsonb not null default '{}'::jsonb,
  storage_path text,
  is_system boolean not null default false,
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, template_key, version)
);

create table if not exists public.generated_documents (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  template_id uuid references public.document_templates(id) on delete set null,
  template_key text not null,
  template_version integer not null default 1,
  input_snapshot jsonb not null default '{}'::jsonb,
  file_name text not null,
  output_storage_path text,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now()
);

create table if not exists public.notification_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  event_type text not null,
  target_entity_type text not null,
  target_entity_id uuid not null,
  planned_at timestamptz not null,
  executed_at timestamptz,
  status text not null default 'planned'
    check (status in ('planned', 'shown', 'dismissed', 'cancelled', 'failed')),
  attempt_count integer not null default 0 check (attempt_count >= 0),
  error_message text,
  dedupe_key text not null,
  created_at timestamptz not null default now(),
  unique (workspace_id, dedupe_key)
);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  actor_id uuid not null references auth.users(id) on delete restrict,
  action text not null,
  entity text not null,
  entity_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists workspace_members_user_idx on public.workspace_members(user_id, status);
create index if not exists document_records_workspace_expiry_idx on public.document_records(workspace_id, expires_at)
  where archived_at is null;
create index if not exists document_records_workspace_name_idx on public.document_records(workspace_id, name);
create index if not exists document_files_document_idx on public.document_files(workspace_id, document_id, created_at desc);
create index if not exists renewal_history_document_idx on public.renewal_history(workspace_id, document_id, created_at desc);
create index if not exists tasks_workspace_due_idx on public.tasks(workspace_id, due_at, status);
create index if not exists generated_documents_workspace_created_idx on public.generated_documents(workspace_id, created_at desc);
create index if not exists audit_logs_workspace_created_idx on public.audit_logs(workspace_id, created_at desc);
create index if not exists notification_events_workspace_planned_idx on public.notification_events(workspace_id, planned_at, status);

alter table public.profiles enable row level security;
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.document_records enable row level security;
alter table public.document_files enable row level security;
alter table public.renewal_history enable row level security;
alter table public.tasks enable row level security;
alter table public.document_templates enable row level security;
alter table public.generated_documents enable row level security;
alter table public.notification_events enable row level security;
alter table public.audit_logs enable row level security;

drop policy if exists "users can read own profile" on public.profiles;
create policy "users can read own profile" on public.profiles for select
using (user_id = auth.uid());
drop policy if exists "users can update own profile" on public.profiles;
create policy "users can update own profile" on public.profiles for update
using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "members can read workspaces" on public.workspaces;
create policy "members can read workspaces" on public.workspaces for select
using (public.is_workspace_member(id));
drop policy if exists "owners can update workspaces" on public.workspaces;
create policy "owners can update workspaces" on public.workspaces for update
using (public.has_workspace_role(id, array['owner']))
with check (public.has_workspace_role(id, array['owner']));

drop policy if exists "members can read membership" on public.workspace_members;
create policy "members can read membership" on public.workspace_members for select
using (public.is_workspace_member(workspace_id));

drop policy if exists "members can read documents" on public.document_records;
create policy "members can read documents" on public.document_records for select
using (public.is_workspace_member(workspace_id));
drop policy if exists "operators can create documents" on public.document_records;
create policy "operators can create documents" on public.document_records for insert
with check (
  public.has_workspace_role(workspace_id, array['owner', 'ga_operator', 'supervisor'])
  and created_by = auth.uid()
  and updated_by = auth.uid()
);
drop policy if exists "operators can update documents" on public.document_records;
create policy "operators can update documents" on public.document_records for update
using (public.has_workspace_role(workspace_id, array['owner', 'ga_operator', 'supervisor']))
with check (
  public.has_workspace_role(workspace_id, array['owner', 'ga_operator', 'supervisor'])
  and updated_by = auth.uid()
);
drop policy if exists "owners can delete documents" on public.document_records;
create policy "owners can delete documents" on public.document_records for delete
using (public.has_workspace_role(workspace_id, array['owner']));

drop policy if exists "members can read document files" on public.document_files;
create policy "members can read document files" on public.document_files for select
using (public.is_workspace_member(workspace_id));
drop policy if exists "operators can add document files" on public.document_files;
create policy "operators can add document files" on public.document_files for insert
with check (
  public.has_workspace_role(workspace_id, array['owner', 'ga_operator', 'supervisor'])
  and uploaded_by = auth.uid()
);
drop policy if exists "owners can delete document files" on public.document_files;
create policy "owners can delete document files" on public.document_files for delete
using (public.has_workspace_role(workspace_id, array['owner']));

drop policy if exists "members can read renewal history" on public.renewal_history;
create policy "members can read renewal history" on public.renewal_history for select
using (public.is_workspace_member(workspace_id));
drop policy if exists "operators can add renewal history" on public.renewal_history;
create policy "operators can add renewal history" on public.renewal_history for insert
with check (
  public.has_workspace_role(workspace_id, array['owner', 'ga_operator', 'supervisor'])
  and changed_by = auth.uid()
);

drop policy if exists "members can read tasks" on public.tasks;
create policy "members can read tasks" on public.tasks for select
using (public.is_workspace_member(workspace_id));
drop policy if exists "operators can create tasks" on public.tasks;
create policy "operators can create tasks" on public.tasks for insert
with check (
  public.has_workspace_role(workspace_id, array['owner', 'ga_operator', 'supervisor'])
  and created_by = auth.uid()
  and updated_by = auth.uid()
);
drop policy if exists "operators can update tasks" on public.tasks;
create policy "operators can update tasks" on public.tasks for update
using (public.has_workspace_role(workspace_id, array['owner', 'ga_operator', 'supervisor']))
with check (
  public.has_workspace_role(workspace_id, array['owner', 'ga_operator', 'supervisor'])
  and updated_by = auth.uid()
);
drop policy if exists "owners can delete tasks" on public.tasks;
create policy "owners can delete tasks" on public.tasks for delete
using (public.has_workspace_role(workspace_id, array['owner']));

drop policy if exists "members can read templates" on public.document_templates;
create policy "members can read templates" on public.document_templates for select
using (
  (is_system = true and workspace_id is null)
  or public.is_workspace_member(workspace_id)
);
drop policy if exists "owners can manage templates" on public.document_templates;
create policy "owners can manage templates" on public.document_templates for all
using (public.has_workspace_role(workspace_id, array['owner']))
with check (public.has_workspace_role(workspace_id, array['owner']));

drop policy if exists "members can read generated docs" on public.generated_documents;
create policy "members can read generated docs" on public.generated_documents for select
using (public.is_workspace_member(workspace_id));
drop policy if exists "operators can create generated docs" on public.generated_documents;
create policy "operators can create generated docs" on public.generated_documents for insert
with check (
  public.has_workspace_role(workspace_id, array['owner', 'ga_operator', 'supervisor'])
  and created_by = auth.uid()
);
drop policy if exists "owners can delete generated docs" on public.generated_documents;
create policy "owners can delete generated docs" on public.generated_documents for delete
using (public.has_workspace_role(workspace_id, array['owner']));

drop policy if exists "members can read notification events" on public.notification_events;
create policy "members can read notification events" on public.notification_events for select
using (public.is_workspace_member(workspace_id));
drop policy if exists "members can add notification events" on public.notification_events;
create policy "members can add notification events" on public.notification_events for insert
with check (public.is_workspace_member(workspace_id));
drop policy if exists "members can update notification events" on public.notification_events;
create policy "members can update notification events" on public.notification_events for update
using (public.is_workspace_member(workspace_id))
with check (public.is_workspace_member(workspace_id));

drop policy if exists "members can read audit logs" on public.audit_logs;
create policy "members can read audit logs" on public.audit_logs for select
using (public.is_workspace_member(workspace_id));
drop policy if exists "members can create audit logs" on public.audit_logs;
create policy "members can create audit logs" on public.audit_logs for insert
with check (
  public.is_workspace_member(workspace_id)
  and actor_id = auth.uid()
);

-- Private document and template bucket. Upload only approved office/document formats.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'gahub-private',
  'gahub-private',
  false,
  10485760,
  array[
    'application/pdf',
    'image/jpeg',
    'image/png',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  ]
)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "workspace members can read private files" on storage.objects;
create policy "workspace members can read private files" on storage.objects for select
using (
  bucket_id = 'gahub-private'
  and public.is_workspace_member((storage.foldername(name))[1]::uuid)
);
drop policy if exists "workspace operators can upload private files" on storage.objects;
create policy "workspace operators can upload private files" on storage.objects for insert
with check (
  bucket_id = 'gahub-private'
  and public.has_workspace_role((storage.foldername(name))[1]::uuid, array['owner', 'ga_operator', 'supervisor'])
);
drop policy if exists "workspace owners can update private files" on storage.objects;
create policy "workspace owners can update private files" on storage.objects for update
using (
  bucket_id = 'gahub-private'
  and public.has_workspace_role((storage.foldername(name))[1]::uuid, array['owner'])
)
with check (
  bucket_id = 'gahub-private'
  and public.has_workspace_role((storage.foldername(name))[1]::uuid, array['owner'])
);
drop policy if exists "workspace owners can delete private files" on storage.objects;
create policy "workspace owners can delete private files" on storage.objects for delete
using (
  bucket_id = 'gahub-private'
  and public.has_workspace_role((storage.foldername(name))[1]::uuid, array['owner'])
);
