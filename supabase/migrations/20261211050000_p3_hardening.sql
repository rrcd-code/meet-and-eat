-- Meet & Eat — endurecimento P3 do banco (sem funcionalidade nova). Backlog: docs/PRODUCT/BACKLOG-MVP.md
--   * GK9-2 (PR #9): anon não executa as RPCs do M4 nem lê as tabelas do M4 (testes em 06_hardening);
--     as duas funções de gatilho do M4 ainda tinham EXECUTE para PUBLIC — revogado aqui;
--   * PR #9 P3-4 / US-33: eventos pseudonimizados `proposta_encontro` e `reserva_confirmada`;
--   * PR #5 P3: send_message recusa mensagem "vazia" só com espaços Unicode e caracteres invisíveis/de formatação;
--   * PR #5 P3: touch_activity não faz nada para conta excluída/suspensa nem para operador/admin.
-- Migrations já mergeadas não são editadas; as funções abaixo são redefinidas mantendo assinatura,
-- security definer, search_path vazio e privilégios (revoke public/anon, grant authenticated).

-- ---------------------------------------------------------------------------
-- GK9-2: funções de gatilho do M4 sem EXECUTE para ninguém (o gatilho dispara sem checar EXECUTE)
-- ---------------------------------------------------------------------------
revoke all on function private.validate_reservation_transition() from public, anon, authenticated;
revoke all on function private.touch_proposal() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- US-33: nome do evento de proposta alinhado ao backlog (encontro_proposto → proposta_encontro)
-- Eventos já gravados são renomeados (mesmo significado, só o rótulo; sem dado pessoal envolvido).
-- ---------------------------------------------------------------------------
update public.events set name = 'proposta_encontro' where name = 'encontro_proposto';

create or replace function public.propose_date(p_match_id uuid, p_restaurant_id uuid, p_starts_at timestamptz)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_id uuid;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not (select private.can_plan_in_match(p_match_id)) then
    perform private.biz_error('match_unavailable');
  end if;
  -- trava o match (só depois de saber que é participante) e confere de novo: serializa com outra proposta,
  -- aceite, desfazer match e bloqueio
  perform 1 from public.matches where id = p_match_id for update;
  if not (select private.can_plan_in_match(p_match_id)) then
    perform private.biz_error('match_unavailable');
  end if;
  if p_restaurant_id is null
     or not exists (select 1 from public.restaurants r where r.id = p_restaurant_id and r.status = 'active') then
    perform private.biz_error('restaurant_unavailable');
  end if;
  if p_starts_at is null or p_starts_at < now() + interval '1 hour' then
    perform private.biz_error('past_date');
  end if;
  if p_starts_at > now() + interval '30 days' then
    perform private.biz_error('too_far');
  end if;
  if not (select private.is_valid_slot(p_restaurant_id, p_starts_at)) then
    perform private.biz_error('outside_hours');
  end if;

  -- propostas pendentes que já passaram do prazo deixam de bloquear o match
  update public.date_proposals set status = 'expired'
    where match_id = p_match_id and status = 'pending' and starts_at < now() + interval '1 hour';

  if exists (select 1 from public.date_proposals where match_id = p_match_id and status = 'pending')
     or exists (
       select 1 from public.reservation_requests
       where match_id = p_match_id and status in ('pending', 'confirmed') and starts_at > now()
     ) then
    perform private.biz_error('open_plan_exists');
  end if;

  insert into public.date_proposals (match_id, proposer_id, restaurant_id, starts_at)
    values (p_match_id, v_uid, p_restaurant_id, p_starts_at)
    returning id into v_id;
  -- US-33: evento pseudonimizado (só o pseudo_id de quem propôs; sem match, restaurante ou horário)
  perform private.log_event(v_uid, 'proposta_encontro', '{}'::jsonb);
  return v_id;
end;
$$;

revoke all on function public.propose_date(uuid, uuid, timestamptz) from public, anon;
grant execute on function public.propose_date(uuid, uuid, timestamptz) to authenticated;

create or replace function public.decide_reservation(p_request_id uuid, p_confirm boolean, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_restaurant uuid;
  v_status text;
  v_starts timestamptz;
  v_proposer uuid;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_confirm is null then raise exception 'invalid input' using errcode = '22023'; end if;
  select restaurant_id into v_restaurant from public.reservation_requests where id = p_request_id;
  if v_restaurant is null then perform private.biz_error('reservation_unavailable'); end if;
  if not (select private.can_operate_restaurant(v_restaurant)) then perform private.biz_error('not_allowed'); end if;
  if p_confirm then
    v_reason := null; -- na confirmação o motivo é ignorado
  elsif v_reason is not null and char_length(v_reason) > 200 then
    raise exception 'reason too long' using errcode = '22023';
  end if;

  -- trava a linha: entre duas decisões simultâneas, exatamente uma vence; a outra vê o status já mudado
  select status, starts_at, proposer_id into v_status, v_starts, v_proposer
    from public.reservation_requests where id = p_request_id for update;
  if v_status <> 'pending' or v_starts <= now() then perform private.biz_error('reservation_unavailable'); end if;

  perform private.set_reservation_status(
    p_request_id, case when p_confirm then 'confirmed' else 'declined' end, 'restaurante', v_uid,
    case when p_confirm then null else v_reason end
  );
  insert into public.audit_log (actor_id, action, entity, entity_id, metadata)
    values (v_uid, case when p_confirm then 'reservation_confirmed' else 'reservation_declined' end,
      'reservation_requests', p_request_id::text,
      jsonb_build_object('restaurant_id', v_restaurant, 'with_reason', (not p_confirm) and v_reason is not null));
  -- US-33: reserva confirmada vira evento pseudonimizado de quem propôs (PROPOSTA: uma vez por reserva,
  -- atribuída a quem propôs). Nunca com o id do operador, do restaurante ou do pedido.
  if p_confirm and v_proposer is not null then
    perform private.log_event(v_proposer, 'reserva_confirmada', '{}'::jsonb);
  end if;
end;
$$;

revoke all on function public.decide_reservation(uuid, boolean, text) from public, anon;
grant execute on function public.decide_reservation(uuid, boolean, text) to authenticated;

-- ---------------------------------------------------------------------------
-- PR #5 P3: mensagem em branco após remover TODO espaço Unicode e caracteres invisíveis/de formatação
-- (U+3000, U+2000–U+200A, U+200B–U+200F, U+2060–U+206F, U+FEFF, U+00A0, U+00AD, preenchedores Hangul,
-- seletores de variação, tags etc.). O texto gravado continua com o mesmo btrim do M3.
-- Mantém: assinatura, trava por usuário, limite por minuto e o filtro de platform_role do M4
-- (via private.is_active_match_participant → private.is_regular_user).
-- ---------------------------------------------------------------------------
create or replace function public.send_message(p_match uuid, p_body text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_limits jsonb := coalesce((select value from public.app_config where key = 'limits'), '{}');
  v_max_chars int := coalesce((v_limits ->> 'message_max_chars')::int, 1000);
  v_per_minute int := coalesce((v_limits ->> 'messages_per_minute')::int, 20);
  v_body text := btrim(coalesce(p_body, ''), E' \t\n\r\u00a0\u200b\u2028\u2029\ufeff');
  v_id bigint;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not exists (select 1 from public.profiles where id = v_uid and status = 'active') then
    raise exception 'profile not active' using errcode = '42501';
  end if;
  if not (select private.is_active_match_participant(p_match)) then
    raise exception 'no active match' using errcode = '42501';
  end if;
  if v_body = '' or char_length(v_body) > v_max_chars
     or regexp_replace(v_body, '[\u0009-\u000d\u0020\u0085\u00a0\u00ad\u034f\u061c\u115f\u1160\u1680\u180b-\u180f\u2000-\u200f\u2028-\u202f\u205f-\u206f\u2800\u3000\u3164\ufe00-\ufe0f\ufeff\uffa0\ufff9-\ufffb\U0001d173-\U0001d17a\U000e0000-\U000e007f\U000e0100-\U000e01ef]+', '', 'g') = '' then
    raise exception 'invalid message' using errcode = '22023';
  end if;
  -- trava por usuário antes de contar (paralelismo não fura o limite)
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text, 5));
  if (select count(*) from public.messages where sender_id = v_uid and created_at > now() - interval '1 minute') >= v_per_minute then
    raise exception 'rate limit' using errcode = '53400';
  end if;

  insert into public.messages (match_id, sender_id, body) values (p_match, v_uid, v_body) returning id into v_id;
  update public.profiles set last_active_at = now() where id = v_uid;
  if not exists (select 1 from public.messages where match_id = p_match and id <> v_id) then
    perform private.log_event(v_uid, 'primeira_mensagem', '{}'::jsonb);
  end if;
  return v_id;
end;
$$;

revoke all on function public.send_message(uuid, text) from public, anon;
grant execute on function public.send_message(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- PR #5 P3: abrir o app só conta atividade de usuário comum com conta ativa
-- (conta excluída/suspensa/pendente, operador e admin: nada acontece)
-- ---------------------------------------------------------------------------
create or replace function public.touch_activity()
returns void
language sql
security definer
set search_path = ''
as $$
  update public.profiles set last_active_at = now()
  where id = (select auth.uid()) and status = 'active' and platform_role = 'user';
$$;

revoke all on function public.touch_activity() from public, anon;
grant execute on function public.touch_activity() to authenticated;
