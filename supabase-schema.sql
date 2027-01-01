-- First-time initialization only. Run once in the project's SQL editor.
begin;
create table public.stm32_progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  module_key text not null check (module_key ~ '^stm32-chapters-v1-(1-2|3-4|5-6|7-8|9-10|11-12|13-14|15-15)$'),
  state jsonb not null check (jsonb_typeof(state) = 'object' and octet_length(state::text) <= 524288),
  revision bigint not null default 1 check (revision > 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, module_key)
);
alter table public.stm32_progress enable row level security;
revoke all on table public.stm32_progress from anon, authenticated;
grant select, insert, update on table public.stm32_progress to authenticated;
create policy stm32_read_own on public.stm32_progress for select to authenticated using ((select auth.uid()) = user_id);
create policy stm32_insert_own on public.stm32_progress for insert to authenticated with check ((select auth.uid()) = user_id);
create policy stm32_update_own on public.stm32_progress for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create function public.stm32_save_progress(p_module text, p_state jsonb, p_expected_revision bigint)
returns bigint language plpgsql security invoker set search_path = '' as $$
declare uid uuid := auth.uid(); next_revision bigint;
begin
  if uid is null then raise exception 'Authentication required'; end if;
  if p_expected_revision = 0 then
    insert into public.stm32_progress(user_id,module_key,state) values(uid,p_module,p_state)
      on conflict (user_id,module_key) do nothing returning revision into next_revision;
  else
    update public.stm32_progress set state=p_state, revision=revision+1, updated_at=now()
      where user_id=uid and module_key=p_module and revision=p_expected_revision returning revision into next_revision;
  end if;
  return next_revision;
end; $$;
revoke all on function public.stm32_save_progress(text,jsonb,bigint) from public, anon;
grant execute on function public.stm32_save_progress(text,jsonb,bigint) to authenticated;
commit;
