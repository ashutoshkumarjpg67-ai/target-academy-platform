-- v89 (18 Dec 2026) — scan HIGH fixes H4 + H9 (database side).
-- H4: admin khud ko suspend / apna role badal kar lockout nahi kar sakta;
--     suspended user ko sahi "Account suspended" message mile iske liye
--     chhota definer RPC (profile restrictive policy se padhi nahi jaati).
-- H9: tests ke DB defaults standing unlimited rule par (99999 / 0) +
--     CHECK constraints, taaki koi import/form value bhool jaye to test
--     chup-chaap 30-minute single-attempt na ban jaye.

create or replace function public.ta_my_account_active()
returns boolean
language sql security definer set search_path = public
as $$
  select is_active from public.profiles where id = auth.uid();
$$;
revoke all on function public.ta_my_account_active() from public, anon;
grant execute on function public.ta_my_account_active() to authenticated;

create or replace function public.guard_profile_role()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  if auth.uid() is null then
    return new;
  end if;
  -- v89: koi bhi apna role / is_active khud nahi badal sakta (admin bhi nahi).
  if auth.uid() = old.id then
    if new.role is distinct from old.role then
      raise exception 'apna role khud nahi badal sakte';
    end if;
    if new.is_active is distinct from old.is_active then
      raise exception 'apna khata khud suspend nahi kar sakte';
    end if;
  end if;
  if coalesce(public.my_role(), 'student') = 'admin' then
    return new;
  end if;
  -- Non-admin writers: role and is_active are immutable.
  if new.role is distinct from old.role then
    raise exception 'role can only be changed by admin';
  end if;
  if new.is_active is distinct from old.is_active then
    raise exception 'is_active can only be changed by admin';
  end if;
  -- Phase 4: roll_number and session are admin-only too.
  if new.roll_number is distinct from old.roll_number then
    raise exception 'roll_number can only be changed by admin';
  end if;
  if new.session is distinct from old.session then
    raise exception 'session can only be changed by admin';
  end if;
  -- Whitelist: only these columns may change on a self-update.
  if new.id is distinct from old.id then
    raise exception 'id cannot be changed';
  end if;
  if new.full_name is distinct from old.full_name then
    raise exception 'full_name cannot be changed by non-admin';
  end if;
  if new.father_name is distinct from old.father_name then
    raise exception 'father_name cannot be changed by non-admin';
  end if;
  if new.mother_name is distinct from old.mother_name then
    raise exception 'mother_name cannot be changed by non-admin';
  end if;
  if new.admission_date is distinct from old.admission_date then
    raise exception 'admission_date cannot be changed by non-admin';
  end if;
  if new.created_at is distinct from old.created_at then
    raise exception 'created_at cannot be changed';
  end if;
  -- Allowed for non-admins: photo_path, phone, dob, address.
  return new;
end;
$function$;

alter table public.tests alter column duration_minutes set default 99999;
alter table public.tests alter column max_attempts set default 0;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'tests_duration_positive') then
    alter table public.tests add constraint tests_duration_positive check (duration_minutes > 0) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'tests_max_attempts_nonneg') then
    alter table public.tests add constraint tests_max_attempts_nonneg check (max_attempts >= 0) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'tests_negative_nonneg') then
    alter table public.tests add constraint tests_negative_nonneg check (negative_marking >= 0) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'tests_passing_range') then
    alter table public.tests add constraint tests_passing_range check (passing_percent >= 0 and passing_percent <= 100) not valid;
  end if;
end $$;

alter table public.tests validate constraint tests_duration_positive;
alter table public.tests validate constraint tests_max_attempts_nonneg;
alter table public.tests validate constraint tests_negative_nonneg;
alter table public.tests validate constraint tests_passing_range;
