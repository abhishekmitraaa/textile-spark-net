-- A block reaches the other person at once (2026-12-04, todo "Show a block to the other person straight away").
--
-- The database already refuses every way of reaching someone across a block (guard_message_insert,
-- chat_blocked_between). What the blocked person saw lagged: their open chat kept an open composer until they sent
-- something (refused) or reloaded. Now setting or lifting a block sends a "block" event on the live-update hub
-- (20261116100400) to both people, and an open chat re-reads chat_block_state() when it arrives.
--
-- Same mechanism as the hub's other sources: a statement-level trigger queues the two ids (admin.hub_send), and the
-- deferred admin.hub_flush() sends at commit, only for accounts the live_updates_hub switch allows. The event carries
-- no content, only that something about a block changed; the client asks chat_block_state(), which answers for the
-- caller only. Nothing else changes: no table, policy or grant.

begin;

create or replace function admin.hub_chat_blocks_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform admin.hub_send(array(
    select n.blocker_id from new_rows n
    union
    select n.blocked_id from new_rows n), 'block');
  return null;
end;
$$;

revoke all on function admin.hub_chat_blocks_changed() from public, anon, authenticated;

drop trigger if exists trg_chat_blocks_hub_ins on public.chat_blocks;
create trigger trg_chat_blocks_hub_ins after insert on public.chat_blocks
  referencing new table as new_rows for each statement execute function admin.hub_chat_blocks_changed();
drop trigger if exists trg_chat_blocks_hub_upd on public.chat_blocks;
create trigger trg_chat_blocks_hub_upd after update on public.chat_blocks
  referencing new table as new_rows for each statement execute function admin.hub_chat_blocks_changed();

drop trigger if exists trg_chat_blocks_hub_flush on public.chat_blocks;
create constraint trigger trg_chat_blocks_hub_flush after insert or update on public.chat_blocks
  deferrable initially deferred for each row execute function admin.hub_flush();

do $check$
begin
  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                  where n.nspname = 'admin' and p.proname = 'hub_chat_blocks_changed' and p.prosecdef) then
    raise exception 'self-check: admin.hub_chat_blocks_changed must be security definer';
  end if;
  if (select count(*) from pg_trigger where tgrelid = 'public.chat_blocks'::regclass
        and tgname in ('trg_chat_blocks_hub_ins', 'trg_chat_blocks_hub_upd', 'trg_chat_blocks_hub_flush')) <> 3 then
    raise exception 'self-check: chat_blocks is missing a hub trigger';
  end if;
end
$check$;

commit;
