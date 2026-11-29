begin;

create or replace function public.validate_document_file_workspace()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if not exists (
    select 1
    from public.document_records
    where id = new.document_id
      and workspace_id = new.workspace_id
  ) then
    raise exception 'Document file workspace must match its document workspace';
  end if;
  return new;
end;
$$;

drop trigger if exists validate_document_file_workspace on public.document_files;
create trigger validate_document_file_workspace
before insert or update of workspace_id, document_id on public.document_files
for each row execute procedure public.validate_document_file_workspace();

drop policy if exists "members can add notification events" on public.notification_events;
create policy "operators can add notification events" on public.notification_events
for insert
with check (
  public.has_workspace_role(workspace_id, array['owner', 'ga_operator', 'supervisor'])
);

drop policy if exists "members can update notification events" on public.notification_events;
create policy "operators can update notification events" on public.notification_events
for update
using (public.has_workspace_role(workspace_id, array['owner', 'ga_operator', 'supervisor']))
with check (public.has_workspace_role(workspace_id, array['owner', 'ga_operator', 'supervisor']));

commit;
