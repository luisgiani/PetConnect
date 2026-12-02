alter table public.animals
  drop constraint if exists animals_status_check;

alter table public.animals
  add constraint animals_status_check
    check (status in ('available', 'adopted', 'pending_confirmation'));

alter table public.animals
  add column confirmation_due_at timestamptz,
  add column confirmation_requested_at timestamptz;

update public.animals
set confirmation_due_at = now() + interval '7 days'
where status = 'available';

create index animals_confirmation_due_at_idx
  on public.animals (confirmation_due_at)
  where status = 'available';

create or replace function public.set_animal_confirmation_deadline()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    if new.status = 'available' then
      new.confirmation_due_at := now() + interval '7 days';
    else
      new.confirmation_due_at := null;
    end if;
    new.confirmation_requested_at := null;
    return new;
  end if;

  if new.status is distinct from old.status then
    if new.status = 'available' then
      new.confirmation_due_at := now() + interval '7 days';
      new.confirmation_requested_at := null;
    elsif new.status = 'pending_confirmation' then
      new.confirmation_due_at := null;
      new.confirmation_requested_at := now();
    else
      new.confirmation_due_at := null;
      new.confirmation_requested_at := null;
    end if;
  end if;

  return new;
end;
$$;

create trigger animals_set_confirmation_deadline
  before insert or update of status on public.animals
  for each row execute function public.set_animal_confirmation_deadline();

create table public.animal_push_tokens (
  user_id uuid not null references auth.users (id) on delete cascade,
  installation_id uuid not null,
  expo_push_token text not null,
  platform text not null check (platform in ('android', 'ios')),
  updated_at timestamptz not null default now(),
  primary key (user_id, installation_id),
  unique (expo_push_token)
);

alter table public.animal_push_tokens enable row level security;

create policy "Users manage their own animal push tokens"
  on public.animal_push_tokens for all
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create table public.animal_availability_notifications (
  id uuid primary key default gen_random_uuid(),
  animal_id uuid not null references public.animals (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  push_attempts integer not null default 0 check (push_attempts between 0 and 5),
  push_sent_at timestamptz,
  push_error text
);

create index animal_availability_notifications_owner_created_idx
  on public.animal_availability_notifications (owner_id, created_at desc);

alter table public.animal_availability_notifications enable row level security;

create policy "Owners read their availability notifications"
  on public.animal_availability_notifications for select
  using (owner_id = (select auth.uid()));

create or replace function public.create_animal_availability_notification()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.status = 'pending_confirmation'
    and (tg_op = 'INSERT' or old.status is distinct from 'pending_confirmation') then
    insert into public.animal_availability_notifications (animal_id, owner_id)
    values (new.id, new.owner_id);
  end if;
  return new;
end;
$$;

create trigger animals_create_availability_notification
  after insert or update of status on public.animals
  for each row execute function public.create_animal_availability_notification();

create or replace function public.respond_to_animal_confirmation(
  p_animal_id uuid,
  p_is_available boolean
)
returns public.animals
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  updated_animal public.animals;
begin
  if auth.uid() is null then
    raise exception 'Authentication is required.';
  end if;

  update public.animals
  set status = case when p_is_available then 'available' else 'adopted' end
  where id = p_animal_id
    and owner_id = auth.uid()
    and status = 'pending_confirmation'
  returning * into updated_animal;

  if not found then
    raise exception 'Animal not found or confirmation is no longer pending.';
  end if;

  return updated_animal;
end;
$$;

revoke all on function public.respond_to_animal_confirmation(uuid, boolean) from public, anon;
grant execute on function public.respond_to_animal_confirmation(uuid, boolean) to authenticated;

create or replace function public.process_due_animal_confirmations()
returns table (
  notification_id uuid,
  animal_id uuid,
  owner_id uuid,
  animal_name text,
  expo_push_token text
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.animals
  set status = 'pending_confirmation'
  where status = 'available'
    and confirmation_due_at <= now();

  return query
  with claimable as (
    select n.id
    from public.animal_availability_notifications n
    where n.push_sent_at is null
      and n.push_attempts < 5
      and exists (
        select 1
        from public.animal_push_tokens t
        where t.user_id = n.owner_id
      )
    order by n.created_at
    for update skip locked
    limit 500
  ),
  claimed as (
    update public.animal_availability_notifications n
    set push_attempts = n.push_attempts + 1,
        push_error = null
    from claimable c
    where n.id = c.id
    returning n.id, n.animal_id, n.owner_id
  )
  select
    c.id,
    c.animal_id,
    c.owner_id,
    a.name,
    t.expo_push_token
  from claimed c
  join public.animals a on a.id = c.animal_id
  join public.animal_push_tokens t on t.user_id = c.owner_id;
end;
$$;

revoke all on function public.process_due_animal_confirmations() from public, anon, authenticated;
grant execute on function public.process_due_animal_confirmations() to service_role;

create or replace function public.record_animal_confirmation_push_result(
  p_notification_id uuid,
  p_sent boolean,
  p_error text default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.animal_availability_notifications
  set push_sent_at = case when p_sent then now() else null end,
      push_error = case when p_sent then null else left(coalesce(p_error, 'Push delivery failed.'), 1000) end
  where id = p_notification_id;
end;
$$;

revoke all on function public.record_animal_confirmation_push_result(uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.record_animal_confirmation_push_result(uuid, boolean, text) to service_role;
