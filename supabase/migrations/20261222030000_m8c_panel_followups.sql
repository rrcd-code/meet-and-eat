-- M8-C painel — follow-ups pequenos do Gatekeeper do PR #34 (P3-1 e P3-2). Sem tabela nova, sem grant novo.
-- Dados sintéticos só nos testes (supabase/tests/database/12_m8c_panel_followups.test.sql).
--
-- P3-1: o admin lê tipo, observações e limites pela lista do painel (restaurant_list_surprises) — agora auditado
--       ('surprises_listed', sem conteúdo no metadata). A função deixa de ser `stable` porque grava no audit_log.
-- P3-2: as cascatas (reserva cancelada, conta inativa, bloqueio do recurso) usavam o status gravado. Uma surpresa
--       já vencida/realizada pelo relógio (antes do próximo surprise_tick) virava `cancelada`. Agora a cascata usa o
--       status efetivo: o que já venceu é persistido como `expirada`/`realizada` (como o tick faria) e só o que está
--       de fato aberto é cancelado.

-- ---------------------------------------------------------------------------
-- P3-1: leitura do admin pela lista do painel é auditada
-- ---------------------------------------------------------------------------
create or replace function public.restaurant_list_surprises(p_restaurant_id uuid)
returns table (
  surprise_id uuid,
  request_id uuid,
  recipient text,
  recipient_label text,
  status text,
  surprise_type text,
  menu_item_id uuid,
  menu_item_name text,
  creator_note text,
  invitee_limits text[],
  invitee_note text,
  starts_at timestamptz,
  decline_reason text,
  decline_text text,
  decided_at timestamptz,
  can_decide boolean,
  updated_at timestamptz
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_decide boolean;
begin
  if (select auth.uid()) is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_restaurant_id is null or not (select private.can_operate_restaurant(p_restaurant_id)) then
    perform private.biz_error('not_allowed');
  end if;
  v_decide := (select private.can_decide_surprise(p_restaurant_id));
  -- GK PR #34 P3-1: membro do restaurante lê o que precisa para executar; o admin lê para moderar, auditado
  if (select private.is_admin()) then
    perform private.admin_audit('surprises_listed', 'restaurants', p_restaurant_id::text, '{}'::jsonb);
  end if;
  return query
  with v as (
    select s.*, private.surprise_effective_status(s.status, s.invitee_deadline, s.starts_at) as eff
    from public.surprises s
    where s.restaurant_id = p_restaurant_id and s.sent_to_restaurant_at is not null
  )
  select v.id, v.reservation_id,
    case when v.invitee_is_holder then 'titular' else 'acompanhante' end,
    case when v.invitee_is_holder then 'Surpresa para o titular da reserva' else 'Surpresa para o acompanhante' end,
    v.eff::text,
    case when v.eff in ('aguardando_restaurante', 'confirmada', 'realizada') then v.surprise_type::text end,
    case when v.eff in ('aguardando_restaurante', 'confirmada', 'realizada') then v.menu_item_id end,
    case when v.eff in ('aguardando_restaurante', 'confirmada', 'realizada')
      then (select i.name from public.menu_items i where i.id = v.menu_item_id) end,
    case when v.eff in ('aguardando_restaurante', 'confirmada', 'realizada') and not v.creator_note_hidden
      then v.creator_note end,
    case when v.eff in ('aguardando_restaurante', 'confirmada', 'realizada') then v.invitee_limits::text[] end,
    case when v.eff in ('aguardando_restaurante', 'confirmada', 'realizada') and not v.invitee_note_hidden
      then v.invitee_note end,
    v.starts_at,
    v.decline_reason::text,
    case when not v.decline_text_hidden then v.decline_text end,
    v.decided_at,
    (v_decide and v.eff = 'aguardando_restaurante'),
    v.updated_at
  from v
  order by (v.eff = 'aguardando_restaurante') desc, v.starts_at desc
  limit 200;
end;
$$;

revoke all on function public.restaurant_list_surprises(uuid) from public, anon;
grant execute on function public.restaurant_list_surprises(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- P3-2: cascatas pelo status efetivo
-- ---------------------------------------------------------------------------
create or replace function private.cancel_open_surprises(p_reservation uuid, p_user uuid, p_actor_kind text, p_actor uuid,
  p_reason text, p_only_as_creator boolean default false)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v_eff public.surprise_status;
  n int := 0;
begin
  for r in
    select s.id, s.status, s.invitee_deadline, s.starts_at from public.surprises s
    where private.surprise_is_open(s.status)
      and (p_reservation is null or s.reservation_id = p_reservation)
      and (p_user is null or s.creator_id = p_user or (not p_only_as_creator and s.invitee_id = p_user))
    order by s.id
    for update
  loop
    v_eff := private.surprise_effective_status(r.status, r.invitee_deadline, r.starts_at);
    if private.surprise_is_open(v_eff) then
      perform private.set_surprise_status(r.id, 'cancelada', p_actor_kind, p_actor, p_reason);
      n := n + 1;
    elsif v_eff = 'expirada' then
      -- o tick ainda não rodou: grava o que o relógio já decidiu, com o mesmo ator/motivo do tick
      perform private.set_surprise_status(r.id, 'expirada', 'sistema', null, 'prazo');
    elsif v_eff = 'realizada' then
      perform private.set_surprise_status(r.id, 'realizada', 'sistema', null);
    end if;
  end loop;
  return n;
end;
$$;

revoke all on function private.cancel_open_surprises(uuid, uuid, text, uuid, text, boolean) from public, anon, authenticated;
