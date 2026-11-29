begin;

-- Supabase no longer exposes every new public table to the Data API by default.
-- Table privileges and RLS are separate: grants make the endpoint reachable,
-- while the existing policies continue to control which rows each role sees.
revoke all on table
  public.profiles,
  public.workspaces,
  public.workspace_members,
  public.document_records,
  public.document_files,
  public.renewal_history,
  public.tasks,
  public.document_templates,
  public.generated_documents,
  public.notification_events,
  public.audit_logs,
  public.push_subscriptions
from public, anon, authenticated;

grant all on table
  public.profiles,
  public.workspaces,
  public.workspace_members,
  public.document_records,
  public.document_files,
  public.renewal_history,
  public.tasks,
  public.document_templates,
  public.generated_documents,
  public.notification_events,
  public.audit_logs,
  public.push_subscriptions
to service_role;

grant usage on schema public to anon, authenticated, service_role;

grant select, update on table public.profiles to authenticated;
grant select, update on table public.workspaces to authenticated;
grant select on table public.workspace_members to authenticated;
grant select, insert, update, delete on table public.document_records to authenticated;
grant select, insert, delete on table public.document_files to authenticated;
grant select, insert on table public.renewal_history to authenticated;
grant select, insert, update, delete on table public.tasks to authenticated;
grant select, insert, update, delete on table public.document_templates to authenticated;
grant select, insert, delete on table public.generated_documents to authenticated;
grant select, insert, update on table public.notification_events to authenticated;
grant select, insert on table public.audit_logs to authenticated;
grant select, insert, update, delete on table public.push_subscriptions to authenticated;

alter table public.push_subscriptions
  drop constraint if exists push_subscriptions_endpoint_https_check;
alter table public.push_subscriptions
  add constraint push_subscriptions_endpoint_https_check
  check (
    length(endpoint) between 12 and 2048
    and endpoint ~ '^https://[A-Za-z0-9.-]+(:[0-9]+)?/[^?#]*$'
    and endpoint !~ '[[:space:]]'
  );

revoke all on function public.is_workspace_member(uuid) from public, anon, authenticated, service_role;
grant execute on function public.is_workspace_member(uuid) to authenticated, service_role;

revoke all on function public.has_workspace_role(uuid, text[]) from public, anon, authenticated, service_role;
grant execute on function public.has_workspace_role(uuid, text[]) to authenticated, service_role;

revoke all on function public.create_personal_workspace_for_new_user() from public, anon, authenticated;
revoke all on function public.record_document_renewal() from public, anon, authenticated;
revoke all on function public.validate_document_file_workspace() from public, anon, authenticated;

-- The cron command calls this function instead of embedding credentials in
-- cron.job. The service-role key is read from Vault only at execution time.
create or replace function public.invoke_gahub_reminder_delivery()
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  project_url text;
  service_role_key text;
  request_id bigint;
begin
  select decrypted_secret into project_url
  from vault.decrypted_secrets
  where name = 'gahub_project_url'
  limit 1;

  select decrypted_secret into service_role_key
  from vault.decrypted_secrets
  where name = 'gahub_reminder_service_role_key'
  limit 1;

  if project_url is null or btrim(project_url) = '' then
    raise exception 'GAHub reminder scheduler secret gahub_project_url is missing';
  end if;
  if service_role_key is null or btrim(service_role_key) = '' then
    raise exception 'GAHub reminder scheduler secret gahub_reminder_service_role_key is missing';
  end if;
  if project_url not like 'https://%' then
    raise exception 'GAHub reminder scheduler requires an HTTPS project URL';
  end if;

  select net.http_post(
    url := rtrim(project_url, '/') || '/functions/v1/send-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || service_role_key,
      'apikey', service_role_key
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  ) into request_id;

  return request_id;
end;
$$;

revoke all on function public.invoke_gahub_reminder_delivery() from public, anon, authenticated, service_role;
grant execute on function public.invoke_gahub_reminder_delivery() to service_role;

-- Activation is explicit and occurs only after the function is deployed and
-- both Vault secrets are configured. This migration does not start a job that
-- would fail every five minutes on an unconfigured project.
create or replace function public.schedule_gahub_reminder_delivery()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    raise exception 'Enable the pg_cron extension before scheduling GAHub reminders';
  end if;
  if not exists (select 1 from pg_extension where extname = 'pg_net') then
    raise exception 'Enable the pg_net extension before scheduling GAHub reminders';
  end if;
  if not exists (
    select 1 from vault.decrypted_secrets
    where name in ('gahub_project_url', 'gahub_reminder_service_role_key')
      and decrypted_secret is not null
      and btrim(decrypted_secret) <> ''
    having count(*) = 2
  ) then
    raise exception 'Configure both GAHub reminder Vault secrets before scheduling';
  end if;

  perform cron.schedule(
    'gahub-send-reminders-every-five-minutes',
    '*/5 * * * *',
    'select public.invoke_gahub_reminder_delivery();'
  );
end;
$$;

revoke all on function public.schedule_gahub_reminder_delivery() from public, anon, authenticated, service_role;
grant execute on function public.schedule_gahub_reminder_delivery() to service_role;

commit;
