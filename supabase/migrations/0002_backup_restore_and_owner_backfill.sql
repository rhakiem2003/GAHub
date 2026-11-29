-- GAHub full backup/restore v2.
-- Run this migration before enabling hosted owner creation so existing auth users
-- without any workspace membership are given one idempotent personal workspace.

create or replace function public.backfill_personal_workspaces()
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  user_row record;
  new_workspace_id uuid;
  created_count integer := 0;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('gahub:backfill-personal-workspaces', 0));

  for user_row in
    select id, email, raw_user_meta_data
    from auth.users
    order by id
  loop
    insert into public.profiles (user_id, display_name)
    values (
      user_row.id,
      pg_catalog.coalesce(
        pg_catalog.nullif(pg_catalog.btrim(user_row.raw_user_meta_data ->> 'full_name'), ''),
        pg_catalog.nullif(pg_catalog.split_part(pg_catalog.coalesce(user_row.email, ''), '@', 1), ''),
        'Owner'
      )
    )
    on conflict (user_id) do nothing;

    -- Never add a second workspace to a user who already has any membership.
    if not exists (
      select 1
      from public.workspace_members membership
      where membership.user_id = user_row.id
    ) then
      insert into public.workspaces (name, timezone)
      values (
        pg_catalog.coalesce(
          pg_catalog.nullif(pg_catalog.btrim(user_row.raw_user_meta_data ->> 'workspace_name'), ''),
          'Workspace GA Saya'
        ),
        'Asia/Jakarta'
      )
      returning id into new_workspace_id;

      insert into public.workspace_members (workspace_id, user_id, role, status, joined_at)
      values (new_workspace_id, user_row.id, 'owner', 'active', pg_catalog.now());

      created_count := created_count + 1;
    end if;
  end loop;

  return created_count;
end;
$function$;

revoke all on function public.backfill_personal_workspaces() from public, anon, authenticated, service_role;

-- This intentionally runs as part of the migration. The function is not an RPC.
select public.backfill_personal_workspaces();

create or replace function public.restore_workspace_backup(payload jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  caller_id uuid := auth.uid();
  workspace_id uuid;
  caller_role text;
  backup_workspace_id uuid;
  restore_id uuid;
  membership_count bigint;
  item_count bigint;
  table_name text;
  field_name text;
  path_field text;
  row_item jsonb;
  path_record record;
  workspace_row jsonb;
  settings_row jsonb;
  expected_keys text[];
  actor_keys text[];
  restore_prefix text;
  staged_path text;
  envelope_keys constant text[] := array[
    'product', 'backupVersion', 'exportedAt', 'workspaceId', 'restoreId',
    'workspace', 'settings', 'records', 'attachments', 'renewals', 'tasks',
    'templates', 'generatedDocuments', 'notifications', 'activities'
  ];
  table_names constant text[] := array[
    'records', 'attachments', 'renewals', 'tasks', 'templates',
    'generatedDocuments', 'notifications', 'activities'
  ];
begin
  if caller_id is null then
    raise exception 'Restore memerlukan pengguna yang terautentikasi.' using errcode = '42501';
  end if;

  select count(*) into membership_count
  from public.workspace_members membership
  where membership.user_id = caller_id
    and membership.status = 'active';

  if membership_count <> 1 then
    raise exception 'Restore hanya untuk owner dengan tepat satu workspace aktif.' using errcode = '42501';
  end if;

  select membership.workspace_id, membership.role
  into workspace_id, caller_role
  from public.workspace_members membership
  where membership.user_id = caller_id
    and membership.status = 'active';

  if caller_role <> 'owner' then
    raise exception 'Restore hanya dapat dilakukan owner workspace.' using errcode = '42501';
  end if;

  -- Serialize replacements for this workspace without locking unrelated workspaces.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('gahub:restore:' || workspace_id::text, 0));

  select count(*) into membership_count
  from public.workspace_members membership
  where membership.user_id = caller_id
    and membership.status = 'active';

  if membership_count <> 1 or not exists (
    select 1
    from public.workspace_members membership
    where membership.workspace_id = workspace_id
      and membership.user_id = caller_id
      and membership.status = 'active'
      and membership.role = 'owner'
  ) then
    raise exception 'Hak owner atau jumlah workspace aktif berubah sebelum restore.' using errcode = '42501';
  end if;

  perform id
  from public.workspaces
  where id = workspace_id
  for update;

  if not found then
    raise exception 'Workspace tujuan restore tidak ditemukan.' using errcode = '42501';
  end if;

  if payload is null or pg_catalog.jsonb_typeof(payload) <> 'object' then
    raise exception 'Payload restore harus berupa objek JSON.' using errcode = '22023';
  end if;

  select count(*) into item_count from pg_catalog.jsonb_object_keys(payload);
  if item_count <> pg_catalog.cardinality(envelope_keys) or not (payload ?& envelope_keys) then
    raise exception 'Payload restore memiliki field yang hilang atau tidak dikenal.' using errcode = '22023';
  end if;
  if payload ->> 'product' is distinct from 'GAHub' or payload -> 'backupVersion' <> '2'::jsonb then
    raise exception 'Produk atau versi backup restore tidak didukung.' using errcode = '22023';
  end if;

  backup_workspace_id := (payload ->> 'workspaceId')::uuid;
  restore_id := (payload ->> 'restoreId')::uuid;
  if backup_workspace_id <> workspace_id then
    raise exception 'Payload restore berasal dari workspace lain.' using errcode = '42501';
  end if;
  perform (payload ->> 'exportedAt')::timestamptz;

  workspace_row := payload -> 'workspace';
  settings_row := payload -> 'settings';
  if pg_catalog.jsonb_typeof(workspace_row) <> 'object'
    or pg_catalog.jsonb_typeof(settings_row) <> 'object' then
    raise exception 'Workspace dan settings restore harus berupa objek.' using errcode = '22023';
  end if;

  select count(*) into item_count from pg_catalog.jsonb_object_keys(workspace_row);
  if item_count <> 6 or not (workspace_row ?& array['id', 'name', 'timezone', 'settings', 'created_at', 'updated_at']) then
    raise exception 'Objek workspace restore memiliki field yang tidak valid.' using errcode = '22023';
  end if;
  if (workspace_row ->> 'id')::uuid <> workspace_id then
    raise exception 'ID workspace pada payload tidak cocok.' using errcode = '22023';
  end if;
  perform (workspace_row ->> 'created_at')::timestamptz;
  perform (workspace_row ->> 'updated_at')::timestamptz;

  select count(*) into item_count from pg_catalog.jsonb_object_keys(settings_row);
  if item_count <> 7 or not (settings_row ?& array['name', 'ownerName', 'unitName', 'signatoryTitle', 'address', 'timezone', 'theme']) then
    raise exception 'Objek settings restore memiliki field yang tidak valid.' using errcode = '22023';
  end if;
  foreach field_name in array array['name', 'ownerName', 'unitName', 'signatoryTitle', 'address', 'timezone', 'theme'] loop
    if pg_catalog.jsonb_typeof(settings_row -> field_name) <> 'string' then
      raise exception 'Field settings %. harus berupa teks.', field_name using errcode = '22023';
    end if;
  end loop;
  if settings_row ->> 'theme' not in ('light', 'dark') then
    raise exception 'Tema restore tidak didukung.' using errcode = '22023';
  end if;
  perform pg_catalog.timezone(settings_row ->> 'timezone', pg_catalog.now());

  if pg_catalog.jsonb_typeof(workspace_row -> 'settings') <> 'object' then
    raise exception 'Settings internal workspace harus berupa objek.' using errcode = '22023';
  end if;
  select count(*) into item_count from pg_catalog.jsonb_object_keys(workspace_row -> 'settings');
  if item_count <> 4 or not ((workspace_row -> 'settings') ?& array['unitName', 'signatoryTitle', 'address', 'theme']) then
    raise exception 'Settings internal workspace memiliki field yang tidak valid.' using errcode = '22023';
  end if;
  foreach field_name in array array['unitName', 'signatoryTitle', 'address', 'theme'] loop
    if pg_catalog.jsonb_typeof(workspace_row -> field_name) <> 'string' then
      raise exception 'Field settings internal %. harus berupa teks.', field_name using errcode = '22023';
    end if;
  end loop;
  if workspace_row ->> 'name' is distinct from settings_row ->> 'name'
    or workspace_row ->> 'timezone' is distinct from settings_row ->> 'timezone'
    or workspace_row -> 'settings' is distinct from pg_catalog.jsonb_build_object(
      'unitName', settings_row -> 'unitName',
      'signatoryTitle', settings_row -> 'signatoryTitle',
      'address', settings_row -> 'address',
      'theme', settings_row -> 'theme'
    ) then
    raise exception 'Settings restore tidak konsisten dengan workspace.' using errcode = '22023';
  end if;

  foreach table_name in array table_names loop
    if pg_catalog.jsonb_typeof(payload -> table_name) <> 'array' then
      raise exception 'Tabel %. harus berupa array.', table_name using errcode = '22023';
    end if;
    if pg_catalog.jsonb_array_length(payload -> table_name) > 20000 then
      raise exception 'Tabel %. melebihi batas 20.000 baris.', table_name using errcode = '22023';
    end if;

    expected_keys := case table_name
      when 'records' then array['id', 'workspace_id', 'document_type', 'name', 'number', 'vehicle_number', 'owner_name', 'entity_name', 'issued_at', 'expires_at', 'notes', 'archived_at', 'created_by', 'created_at', 'updated_by', 'updated_at']
      when 'attachments' then array['id', 'workspace_id', 'document_id', 'storage_path', 'file_name', 'mime_type', 'size_bytes', 'uploaded_by', 'created_at']
      when 'renewals' then array['id', 'workspace_id', 'document_id', 'previous_expiry', 'new_expiry', 'file_id', 'note', 'changed_by', 'created_at']
      when 'tasks' then array['id', 'workspace_id', 'title', 'details', 'category', 'priority', 'status', 'start_at', 'due_at', 'notes', 'linked_entity_type', 'linked_entity_id', 'completed_at', 'created_by', 'created_at', 'updated_by', 'updated_at']
      when 'templates' then array['id', 'workspace_id', 'template_key', 'name', 'version', 'schema', 'storage_path', 'is_system', 'is_active', 'created_by', 'created_at', 'updated_at']
      when 'generatedDocuments' then array['id', 'workspace_id', 'template_id', 'template_key', 'template_version', 'input_snapshot', 'file_name', 'output_storage_path', 'created_by', 'created_at']
      when 'notifications' then array['id', 'workspace_id', 'event_type', 'target_entity_type', 'target_entity_id', 'planned_at', 'executed_at', 'status', 'attempt_count', 'error_message', 'dedupe_key', 'created_at']
      when 'activities' then array['id', 'workspace_id', 'actor_id', 'action', 'entity', 'entity_id', 'metadata', 'created_at']
    end case;

    for row_item in select value from pg_catalog.jsonb_array_elements(payload -> table_name) loop
      if pg_catalog.jsonb_typeof(row_item) <> 'object' then
        raise exception 'Baris pada %. harus berupa objek.', table_name using errcode = '22023';
      end if;
      select count(*) into item_count from pg_catalog.jsonb_object_keys(row_item);
      if item_count <> pg_catalog.cardinality(expected_keys) or not (row_item ?& expected_keys) then
        raise exception 'Baris pada %. memiliki field yang hilang atau tidak dikenal.', table_name using errcode = '22023';
      end if;
      perform (row_item ->> 'id')::uuid;
      if (row_item ->> 'workspace_id')::uuid <> workspace_id then
        raise exception 'Baris %. memiliki workspace_id yang tidak cocok.', table_name using errcode = '22023';
      end if;

      actor_keys := case table_name
        when 'records' then array['created_by', 'updated_by']
        when 'attachments' then array['uploaded_by']
        when 'renewals' then array['changed_by']
        when 'tasks' then array['created_by', 'updated_by']
        when 'templates' then array['created_by']
        when 'generatedDocuments' then array['created_by']
        when 'activities' then array['actor_id']
        else array[]::text[]
      end case;
      foreach field_name in array actor_keys loop
        if row_item ->> field_name is not null then
          perform (row_item ->> field_name)::uuid;
        end if;
      end loop;
    end loop;

    if exists (
      select 1
      from pg_catalog.jsonb_array_elements(payload -> table_name) as items(value)
      group by (value ->> 'id')
      having count(*) > 1
    ) then
      raise exception 'Tabel %. memiliki ID duplikat.', table_name using errcode = '22023';
    end if;
  end loop;

  -- Validate all relations before deleting anything.
  if exists (
    select 1
    from pg_catalog.jsonb_array_elements(payload -> 'attachments') as files(value)
    where not exists (
      select 1 from pg_catalog.jsonb_array_elements(payload -> 'records') as records(value)
      where (records.value ->> 'id')::uuid = (files.value ->> 'document_id')::uuid
    )
  ) then
    raise exception 'Lampiran memiliki referensi dokumen yang tidak ada.' using errcode = '22023';
  end if;

  if exists (
    select 1
    from pg_catalog.jsonb_array_elements(payload -> 'renewals') as renewals(value)
    where (renewals.value ->> 'document_id')::uuid not in (
      select (records.value ->> 'id')::uuid from pg_catalog.jsonb_array_elements(payload -> 'records') as records(value)
    )
    or (
      renewals.value ->> 'file_id' is not null
      and not exists (
        select 1
        from pg_catalog.jsonb_array_elements(payload -> 'attachments') as files(value)
        where (files.value ->> 'id')::uuid = (renewals.value ->> 'file_id')::uuid
          and (files.value ->> 'document_id')::uuid = (renewals.value ->> 'document_id')::uuid
      )
    )
  ) then
    raise exception 'Riwayat perpanjangan memiliki referensi yang tidak cocok.' using errcode = '22023';
  end if;

  if exists (
    select 1
    from pg_catalog.jsonb_array_elements(payload -> 'tasks') as tasks(value)
    where ((tasks.value ->> 'linked_entity_type') is null) <> ((tasks.value ->> 'linked_entity_id') is null)
      or (tasks.value ->> 'linked_entity_type') not in ('document', 'task')
      or (
        tasks.value ->> 'linked_entity_type' = 'document'
        and (tasks.value ->> 'linked_entity_id')::uuid not in (
          select (records.value ->> 'id')::uuid from pg_catalog.jsonb_array_elements(payload -> 'records') as records(value)
        )
      )
      or (
        tasks.value ->> 'linked_entity_type' = 'task'
        and (tasks.value ->> 'linked_entity_id')::uuid not in (
          select (linked_tasks.value ->> 'id')::uuid from pg_catalog.jsonb_array_elements(payload -> 'tasks') as linked_tasks(value)
        )
      )
  ) then
    raise exception 'Tugas memiliki tautan entitas yang tidak valid.' using errcode = '22023';
  end if;

  if exists (
    select 1
    from pg_catalog.jsonb_array_elements(payload -> 'generatedDocuments') as generated(value)
    where generated.value ->> 'template_id' is not null
      and not exists (
        select 1
        from pg_catalog.jsonb_array_elements(payload -> 'templates') as templates(value)
        where (templates.value ->> 'id')::uuid = (generated.value ->> 'template_id')::uuid
          and templates.value ->> 'template_key' = generated.value ->> 'template_key'
          and (templates.value ->> 'version')::integer = (generated.value ->> 'template_version')::integer
      )
  ) then
    raise exception 'Dokumen hasil memiliki referensi template yang tidak cocok.' using errcode = '22023';
  end if;

  if exists (
    select 1
    from pg_catalog.jsonb_array_elements(payload -> 'notifications') as notifications(value)
    where notifications.value ->> 'target_entity_type' <> 'document'
      or (notifications.value ->> 'target_entity_id')::uuid not in (
        select (records.value ->> 'id')::uuid from pg_catalog.jsonb_array_elements(payload -> 'records') as records(value)
      )
  ) then
    raise exception 'Notifikasi memiliki referensi dokumen yang tidak ada.' using errcode = '22023';
  end if;

  if exists (
    select 1
    from pg_catalog.jsonb_array_elements(payload -> 'templates') as templates(value)
    group by templates.value ->> 'template_key', (templates.value ->> 'version')::integer
    having count(*) > 1
  ) or exists (
    select 1
    from pg_catalog.jsonb_array_elements(payload -> 'notifications') as notifications(value)
    group by notifications.value ->> 'dedupe_key'
    having count(*) > 1
  ) or exists (
    select 1
    from pg_catalog.jsonb_array_elements(payload -> 'attachments') as files(value)
    group by files.value ->> 'storage_path'
    having count(*) > 1
  ) then
    raise exception 'Payload memiliki versi, dedupe key, atau storage path duplikat.' using errcode = '22023';
  end if;

  -- A database restore cannot atomically include Storage. The client must upload
  -- every binary first; verify those staged objects before replacing any rows.
  restore_prefix := workspace_id::text || '/restore/' || restore_id::text || '/';
  for path_record in
    select value, 'storage_path'::text as path_field, true as required
    from pg_catalog.jsonb_array_elements(payload -> 'attachments')
    union all
    select value, 'storage_path'::text as path_field, false as required
    from pg_catalog.jsonb_array_elements(payload -> 'templates')
    union all
    select value, 'output_storage_path'::text as path_field, false as required
    from pg_catalog.jsonb_array_elements(payload -> 'generatedDocuments')
  loop
    staged_path := path_record.value ->> path_record.path_field;
    if staged_path is null then
      if path_record.required then
        raise exception 'Lampiran tidak memiliki storage path staging.' using errcode = '22023';
      end if;
      continue;
    end if;
    if pg_catalog.left(staged_path, pg_catalog.length(restore_prefix)) <> restore_prefix
      or pg_catalog.array_length(pg_catalog.string_to_array(staged_path, '/'), 1) <> 4
      or pg_catalog.strpos(staged_path, '../') > 0 then
      raise exception 'Storage path % berada di luar prefix staging restore.', staged_path using errcode = '22023';
    end if;
    perform (pg_catalog.split_part(staged_path, '/', 4))::uuid;
    if not exists (
      select 1
      from storage.objects object_row
      where object_row.bucket_id = 'gahub-private'
        and object_row.name = staged_path
    ) then
      raise exception 'File staging % belum tersedia di Storage.', staged_path using errcode = '22023';
    end if;
  end loop;

  -- Everything below is one Postgres transaction. Any failure rolls back the
  -- complete operational replacement; memberships and auth.users are untouched.
  delete from public.audit_logs as target where target.workspace_id = workspace_id;
  delete from public.notification_events as target where target.workspace_id = workspace_id;
  delete from public.renewal_history as target where target.workspace_id = workspace_id;
  delete from public.generated_documents as target where target.workspace_id = workspace_id;
  delete from public.tasks as target where target.workspace_id = workspace_id;
  delete from public.document_files as target where target.workspace_id = workspace_id;
  delete from public.document_records as target where target.workspace_id = workspace_id;
  delete from public.document_templates as target where target.workspace_id = workspace_id;

  insert into public.document_records (
    id, workspace_id, document_type, name, number, vehicle_number, owner_name,
    entity_name, issued_at, expires_at, notes, archived_at, created_by,
    created_at, updated_by, updated_at
  )
  select
    (value ->> 'id')::uuid, workspace_id, value ->> 'document_type', value ->> 'name',
    value ->> 'number', value ->> 'vehicle_number', value ->> 'owner_name',
    value ->> 'entity_name', (value ->> 'issued_at')::date, (value ->> 'expires_at')::date,
    value ->> 'notes', (value ->> 'archived_at')::timestamptz, caller_id,
    (value ->> 'created_at')::timestamptz, caller_id, (value ->> 'updated_at')::timestamptz
  from pg_catalog.jsonb_array_elements(payload -> 'records');

  insert into public.document_files (
    id, workspace_id, document_id, storage_path, file_name, mime_type,
    size_bytes, uploaded_by, created_at
  )
  select
    (value ->> 'id')::uuid, workspace_id, (value ->> 'document_id')::uuid,
    value ->> 'storage_path', value ->> 'file_name', value ->> 'mime_type',
    (value ->> 'size_bytes')::bigint, caller_id, (value ->> 'created_at')::timestamptz
  from pg_catalog.jsonb_array_elements(payload -> 'attachments');

  insert into public.renewal_history (
    id, workspace_id, document_id, previous_expiry, new_expiry, file_id,
    note, changed_by, created_at
  )
  select
    (value ->> 'id')::uuid, workspace_id, (value ->> 'document_id')::uuid,
    (value ->> 'previous_expiry')::date, (value ->> 'new_expiry')::date,
    (value ->> 'file_id')::uuid, value ->> 'note', caller_id,
    (value ->> 'created_at')::timestamptz
  from pg_catalog.jsonb_array_elements(payload -> 'renewals');

  insert into public.tasks (
    id, workspace_id, title, details, category, priority, status, start_at,
    due_at, notes, linked_entity_type, linked_entity_id, completed_at,
    created_by, created_at, updated_by, updated_at
  )
  select
    (value ->> 'id')::uuid, workspace_id, value ->> 'title', value ->> 'details',
    value ->> 'category', value ->> 'priority', value ->> 'status',
    (value ->> 'start_at')::date, (value ->> 'due_at')::date, value ->> 'notes',
    value ->> 'linked_entity_type', (value ->> 'linked_entity_id')::uuid,
    (value ->> 'completed_at')::timestamptz, caller_id,
    (value ->> 'created_at')::timestamptz, caller_id, (value ->> 'updated_at')::timestamptz
  from pg_catalog.jsonb_array_elements(payload -> 'tasks');

  insert into public.document_templates (
    id, workspace_id, template_key, name, version, schema, storage_path,
    is_system, is_active, created_by, created_at, updated_at
  )
  select
    (value ->> 'id')::uuid, workspace_id, value ->> 'template_key', value ->> 'name',
    (value ->> 'version')::integer, value -> 'schema', value ->> 'storage_path',
    (value ->> 'is_system')::boolean, (value ->> 'is_active')::boolean,
    case when value ->> 'created_by' is null then null else caller_id end,
    (value ->> 'created_at')::timestamptz, (value ->> 'updated_at')::timestamptz
  from pg_catalog.jsonb_array_elements(payload -> 'templates');

  insert into public.generated_documents (
    id, workspace_id, template_id, template_key, template_version,
    input_snapshot, file_name, output_storage_path, created_by, created_at
  )
  select
    (value ->> 'id')::uuid, workspace_id, (value ->> 'template_id')::uuid,
    value ->> 'template_key', (value ->> 'template_version')::integer,
    value -> 'input_snapshot', value ->> 'file_name', value ->> 'output_storage_path',
    caller_id, (value ->> 'created_at')::timestamptz
  from pg_catalog.jsonb_array_elements(payload -> 'generatedDocuments');

  insert into public.notification_events (
    id, workspace_id, event_type, target_entity_type, target_entity_id,
    planned_at, executed_at, status, attempt_count, error_message, dedupe_key,
    created_at
  )
  select
    (value ->> 'id')::uuid, workspace_id, value ->> 'event_type',
    value ->> 'target_entity_type', (value ->> 'target_entity_id')::uuid,
    (value ->> 'planned_at')::timestamptz, (value ->> 'executed_at')::timestamptz,
    value ->> 'status', (value ->> 'attempt_count')::integer,
    value ->> 'error_message', value ->> 'dedupe_key', (value ->> 'created_at')::timestamptz
  from pg_catalog.jsonb_array_elements(payload -> 'notifications');

  insert into public.audit_logs (
    id, workspace_id, actor_id, action, entity, entity_id, metadata, created_at
  )
  select
    (value ->> 'id')::uuid, workspace_id, caller_id, value ->> 'action',
    value ->> 'entity', (value ->> 'entity_id')::uuid, value -> 'metadata',
    (value ->> 'created_at')::timestamptz
  from pg_catalog.jsonb_array_elements(payload -> 'activities');

  update public.workspaces
  set name = workspace_row ->> 'name',
      timezone = workspace_row ->> 'timezone',
      settings = workspace_row -> 'settings',
      created_at = (workspace_row ->> 'created_at')::timestamptz,
      updated_at = (workspace_row ->> 'updated_at')::timestamptz
  where id = workspace_id;

  insert into public.profiles (user_id, display_name, updated_at)
  values (caller_id, settings_row ->> 'ownerName', pg_catalog.now())
  on conflict (user_id) do update
  set display_name = excluded.display_name,
      updated_at = pg_catalog.now();
end;
$function$;

revoke all on function public.restore_workspace_backup(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.restore_workspace_backup(jsonb) to authenticated;

-- Defense in depth: the restore function never disables RLS on any table.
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
