-- GAHub Web Push subscriptions and background reminder delivery.

alter table public.notification_events drop constraint if exists notification_events_status_check;
alter table public.notification_events
  add constraint notification_events_status_check
  check (status in ('planned', 'delivering', 'shown', 'dismissed', 'cancelled', 'failed'));

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null,
  p256dh text not null check (length(btrim(p256dh)) > 0),
  auth text not null check (length(btrim(auth)) > 0),
  user_agent text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  revoked_at timestamptz,
  unique (endpoint),
  constraint push_subscriptions_workspace_user_fkey
    foreign key (workspace_id, user_id)
    references public.workspace_members(workspace_id, user_id)
    on delete cascade
);

create index if not exists push_subscriptions_active_workspace_user_idx
  on public.push_subscriptions (workspace_id, user_id, created_at desc)
  where revoked_at is null;

create index if not exists notification_events_push_due_idx
  on public.notification_events (planned_at, id)
  where event_type = 'document_expiry' and status in ('planned', 'delivering');

alter table public.push_subscriptions enable row level security;

revoke all on table public.push_subscriptions from public, anon, authenticated;
grant select, insert, update, delete on table public.push_subscriptions to authenticated, service_role;

drop policy if exists "members can read own push subscriptions" on public.push_subscriptions;
create policy "members can read own push subscriptions" on public.push_subscriptions
  for select to authenticated
  using (
    user_id = (select auth.uid())
    and public.is_workspace_member(workspace_id)
  );

drop policy if exists "members can add own push subscriptions" on public.push_subscriptions;
create policy "members can add own push subscriptions" on public.push_subscriptions
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and public.is_workspace_member(workspace_id)
  );

drop policy if exists "members can update own push subscriptions" on public.push_subscriptions;
create policy "members can update own push subscriptions" on public.push_subscriptions
  for update to authenticated
  using (
    user_id = (select auth.uid())
    and public.is_workspace_member(workspace_id)
  )
  with check (
    user_id = (select auth.uid())
    and public.is_workspace_member(workspace_id)
  );

drop policy if exists "members can delete own push subscriptions" on public.push_subscriptions;
create policy "members can delete own push subscriptions" on public.push_subscriptions
  for delete to authenticated
  using (
    user_id = (select auth.uid())
    and public.is_workspace_member(workspace_id)
  );

-- Only the service role may reconcile reminders for every workspace.
create or replace function public.enqueue_due_document_reminders(p_date date)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_enqueued integer := 0;
  v_cancelled integer := 0;
begin
  if p_date is null then
    raise exception 'p_date is required';
  end if;

  with due_documents as (
    select
      document.id,
      document.workspace_id,
      document.expires_at,
      offsets.days
    from public.document_records as document
    cross join lateral unnest(array[30, 15, 7, 3, 1, 0]) as offsets(days)
    where document.archived_at is null
      and document.expires_at is not null
      and document.expires_at - p_date = offsets.days
  )
  insert into public.notification_events (
    workspace_id,
    event_type,
    target_entity_type,
    target_entity_id,
    planned_at,
    status,
    dedupe_key
  )
  select
    workspace_id,
    'document_expiry',
    'document',
    id,
    now(),
    'planned',
    'document-expiry:' || id::text || ':' || expires_at::text || ':H-' || days::text
  from due_documents
  on conflict (workspace_id, dedupe_key) do nothing;

  get diagnostics v_enqueued = row_count;

  update public.notification_events as event
  set
    status = 'cancelled',
    executed_at = now(),
    error_message = null
  where event.event_type = 'document_expiry'
    and event.status in ('planned', 'delivering')
    and not exists (
      select 1
      from public.document_records as document
      where document.id = event.target_entity_id
        and document.workspace_id = event.workspace_id
        and event.target_entity_type = 'document'
        and document.archived_at is null
        and document.expires_at is not null
        and document.expires_at - p_date = any(array[30, 15, 7, 3, 1, 0])
        and event.dedupe_key = 'document-expiry:' || document.id::text || ':' || document.expires_at::text || ':H-' || (document.expires_at - p_date)::text
    );

  get diagnostics v_cancelled = row_count;

  return jsonb_build_object(
    'enqueued', v_enqueued,
    'cancelled', v_cancelled
  );
end;
$$;

-- Claims are atomic. Other workers skip locked rows, and a crashed worker's
-- delivering rows become eligible again only after the stale interval.
create or replace function public.claim_due_document_notifications(
  p_limit integer default 100,
  p_stale_after interval default interval '10 minutes'
)
returns setof public.notification_events
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_limit is null or p_limit < 1 or p_limit > 500 then
    raise exception 'p_limit must be between 1 and 500';
  end if;
  if p_stale_after is null or p_stale_after <= interval '0 seconds' then
    raise exception 'p_stale_after must be positive';
  end if;

  return query
  with candidates as (
    select event.id
    from public.notification_events as event
    where event.event_type = 'document_expiry'
      and event.planned_at <= now()
      and (
        event.status = 'planned'
        or (
          event.status = 'delivering'
          and coalesce(event.executed_at, event.created_at) < now() - p_stale_after
        )
      )
    order by (event.status = 'delivering') desc, event.planned_at, event.id
    limit p_limit
    for update skip locked
  )
  update public.notification_events as event
  set
    status = 'delivering',
    attempt_count = event.attempt_count + 1,
    executed_at = now(),
    error_message = null
  from candidates
  where event.id = candidates.id
  returning event.*;
end;
$$;

revoke all on function public.enqueue_due_document_reminders(date) from public, anon, authenticated;
grant execute on function public.enqueue_due_document_reminders(date) to service_role;

revoke all on function public.claim_due_document_notifications(integer, interval) from public, anon, authenticated;
grant execute on function public.claim_due_document_notifications(integer, interval) to service_role;
