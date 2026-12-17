-- Meet & Eat — endurecimento P3 do banco, parte 2 (sem funcionalidade nova). Backlog: docs/PRODUCT/BACKLOG-MVP.md
--   * QA20-3 / D-15 (decisão do usuário em 2026-12-17 14:38): o ÚLTIMO admin ativo não exclui a própria conta
--     (prepare_account_deletion recusa com `last_admin`). As RPCs de admin já não removem nem desativam admin
--     (admin_resolve_report e admin_link_operator recusam conta de admin; admin_reinstate_account só reativa).
--   * QA20-2: prepare_account_deletion recusa com códigos distintos na mensagem (`underage`, `suspended`,
--     `banned`, `last_admin`), sempre com errcode 42501; a Edge Function delete-account repassa o código.
--   * PR #16 P3: a leitura de dietary_private exige o consentimento `restricoes_alimentares` ativo (RLS).
--   * PR #15 P3: send_message apara das bordas os caracteres invisíveis/de formatação (ex.: ZWJ U+200D) e recusa
--     mensagem sem nenhum caractere-base visível (ex.: só uma marca combinante U+0301).
-- Migrations já mergeadas não são editadas; as funções abaixo são redefinidas mantendo assinatura,
-- security definer, search_path vazio, travas e privilégios (revoke public/anon, grant authenticated).

-- ---------------------------------------------------------------------------
-- D-15 / QA20-3 + QA20-2: exclusão da própria conta
-- ---------------------------------------------------------------------------
create or replace function public.prepare_account_deletion()
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_status public.profile_status;
  v_role public.platform_role;
  v_paths text[];
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select status, platform_role into v_status, v_role from public.profiles where id = v_uid;
  -- Conta de menor, suspensa ou banida: pedido pelo suporte (OQ-18). A mensagem é o código da recusa.
  if v_status in ('underage', 'suspended', 'banned') then
    raise exception '%', v_status::text using errcode = '42501';
  end if;
  -- D-15: o último admin ativo não se autoexclui (a plataforma ficaria sem administração).
  -- Trava global curta: dois admins excluindo ao mesmo tempo não deixam a plataforma sem nenhum.
  if v_role = 'admin' and v_status = 'active' then
    perform pg_advisory_xact_lock(hashtextextended('meet-and-eat:last-active-admin', 0));
    if not exists (
      select 1 from public.profiles
      where platform_role = 'admin' and status = 'active' and id <> v_uid
    ) then
      raise exception 'last_admin' using errcode = '42501';
    end if;
  end if;

  select coalesce(array_agg(path), '{}') into v_paths from public.profile_photos where profile_id = v_uid;

  if v_status = 'deleted' then
    return v_paths;
  end if;

  insert into public.deleted_conversation_archive (remaining_user_id, snapshot)
  select case when m.user_a = v_uid then m.user_b else m.user_a end,
    jsonb_agg(jsonb_build_object(
      'de', case when x.sender_id = v_uid then 'conta_excluida' else 'participante' end,
      'texto', x.body, 'em', x.created_at) order by x.id)
  from public.matches m
  join public.messages x on x.match_id = m.id
  where v_uid in (m.user_a, m.user_b)
  group by m.id, m.user_a, m.user_b;

  update public.profiles set status = 'deleted', display_name = null, bio = null where id = v_uid;
  update public.matches set status = 'unmatched', ended_at = now()
    where v_uid in (user_a, user_b) and status = 'active';
  delete from public.messages where sender_id = v_uid;
  delete from public.profile_photos where profile_id = v_uid;
  delete from public.availability where profile_id = v_uid;
  delete from public.favorite_restaurants where profile_id = v_uid;
  delete from public.dietary_private where profile_id = v_uid;
  delete from public.food_profiles where profile_id = v_uid;
  update public.profile_private
    set gender = null, seeking = '{}', neighborhood = null, lat_rounded = null, lng_rounded = null
    where profile_id = v_uid;
  update public.consents set revoked_at = now() where profile_id = v_uid and revoked_at is null;

  insert into public.audit_log (actor_id, action, entity, entity_id) values (v_uid, 'account_deletion_requested', 'profiles', v_uid::text);
  return v_paths;
end;
$$;

revoke all on function public.prepare_account_deletion() from public, anon;
grant execute on function public.prepare_account_deletion() to authenticated;

-- ---------------------------------------------------------------------------
-- PR #16 P3: restrições alimentares só são lidas com o consentimento ativo (defesa em profundidade; revogar
-- o consentimento continua apagando as restrições — confirmar com o PO se deve só ocultar).
-- ---------------------------------------------------------------------------
drop policy dietary_select_own on public.dietary_private;
create policy dietary_select_own on public.dietary_private
  for select to authenticated
  using (
    profile_id = (select auth.uid())
    and exists (
      select 1 from public.consents c
      where c.profile_id = (select auth.uid()) and c.type = 'restricoes_alimentares' and c.revoked_at is null
    )
  );

-- ---------------------------------------------------------------------------
-- PR #15 P3: send_message
--   * apara das bordas os mesmos espaços/invisíveis da checagem de mensagem vazia, EXCETO os que mudam o
--     caractere anterior (seletores de variação U+FE00–U+FE0F/U+E0100–U+E01EF, tags U+E0000–U+E007F de
--     bandeiras, seletores mongóis U+180B–U+180D/U+180F, CGJ U+034F e o preenchedor Hangul U+1160):
--     "❤️" e "🏴 de Inglaterra" continuam iguais; ZWJ/ZWSP/BOM nas bordas saem;
--   * recusa mensagem sem caractere-base visível: só invisíveis e marcas combinantes (U+0300–U+036F,
--     U+0483–U+0489, U+1AB0–U+1AFF, U+1DC0–U+1DFF, U+20D0–U+20FF, U+FE20–U+FE2F).
-- Mantém: assinatura, trava por usuário, limite por minuto, filtro de platform_role e eventos.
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
  v_body text := regexp_replace(
    btrim(coalesce(p_body, ''), E' \t\n\r\u00a0\u200b\u2028\u2029\ufeff'),
    '^[\u0009-\u000d\u0020\u0085\u00a0\u00ad\u061c\u115f\u1680\u180e\u2000-\u200f\u2028-\u202f\u205f-\u206f\u2800\u3000\u3164\ufeff\uffa0\ufff9-\ufffb]+|[\u0009-\u000d\u0020\u0085\u00a0\u00ad\u061c\u115f\u1680\u180e\u2000-\u200f\u2028-\u202f\u205f-\u206f\u2800\u3000\u3164\ufeff\uffa0\ufff9-\ufffb]+$',
    '', 'g');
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
     or regexp_replace(v_body, '[\u0009-\u000d\u0020\u0085\u00a0\u00ad\u034f\u061c\u115f\u1160\u1680\u180b-\u180f\u2000-\u200f\u2028-\u202f\u205f-\u206f\u2800\u3000\u3164\ufe00-\ufe0f\ufeff\uffa0\ufff9-\ufffb\U0001d173-\U0001d17a\U000e0000-\U000e007f\U000e0100-\U000e01ef\u0300-\u036f\u0483-\u0489\u1ab0-\u1aff\u1dc0-\u1dff\u20d0-\u20ff\ufe20-\ufe2f]+', '', 'g') = '' then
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
