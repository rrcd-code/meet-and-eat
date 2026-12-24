-- M11-B — "Sobre mim" no card do perfil (D34-06) e correções P3 do Gatekeeper no push (GK57-1, GK57-2).
-- Base: 20261223040000_m11c1_profile_food.sql (get_profile_card) e 20261223060000_m11p1_push.sql (fila do push).
--   * D34-06 (PROPOSTA): get_profile_card passa a devolver `bio` com o MESMO filtro do Descobrir
--     (`bio_hidden_at is null`). Em análise (pendente de revisão) ou oculta pelo admin = `null`, igual a "sem
--     descrição": a chave sempre existe e quem vê não distingue os casos. O portão não muda: is_regular_user +
--     can_view_profile (o próprio perfil, candidato visível — conta ativa, sem bloqueio nos dois sentidos,
--     filtros — ou match ativo com a outra conta ativa); fora disso, o mesmo erro neutro profile_unavailable.
--     Acréscimo (defesa em profundidade): bloqueio nos dois sentidos também dá profile_unavailable, mesmo que
--     um match ainda esteja 'active' por algum caminho que não passou por block_user.
--     A bio NÃO entra em private.profile_public_card, para o feed não receber a bio duas vezes (minimização: o
--     feed já tem a coluna `bio` com o mesmo filtro). Inclusive no próprio card a bio em análise sai `null`:
--     o autor vê "Em análise" por get_my_profile_extras.bio_hidden_by_moderation, não pelo card.
--   * GK57-1: push_report e push_claim devolviam a linha para 'pending' depois de conferir se já havia um
--     pendente igual. Um gatilho que inserisse o pendente entre a conferência e o update fazia o índice único
--     push_outbox_pending_key abortar o relato INTEIRO, e os avisos já entregues do mesmo relato voltavam após a
--     trava de 2 min e eram enviados de novo. Agora a volta para 'pending' passa por private.push_requeue, que
--     tenta o update num subbloco (savepoint) e, em unique_violation, junta o aviso ao pendente ('dropped' com
--     'merged', somando `coalesced` e o maior `ref_seq`). O índice único é a fonte da verdade (sem pré-conferência
--     sujeita a corrida); só aquela linha é afetada, nunca o relato todo.
--   * GK57-2: o teto de 10 avisos por hora passa a contar também as linhas já separadas NESTA reivindicação
--     (outras categorias da mesma pessoa no mesmo lote), então um lote não passa do teto.
-- Migração nova (Z-10): nenhuma migração mergeada é editada. Tudo com security definer e search_path = ''.

-- ---------------------------------------------------------------------------
-- 1. Card de um perfil (D34-06): + bio moderada. Reescrita de 20261223040000_m11c1_profile_food.sql.
-- ---------------------------------------------------------------------------
create or replace function public.get_profile_card(p_profile uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_profile is null or not (select private.is_regular_user()) or not (select private.can_view_profile(p_profile))
     -- defesa em profundidade: bloquear já encerra o match (block_user), mas o card nunca sai com bloqueio
     or (p_profile <> v_uid and (select private.is_blocked_between(v_uid, p_profile))) then
    perform private.biz_error('profile_unavailable');
  end if;
  return private.profile_public_card(p_profile)
    || jsonb_build_object('profile_id', p_profile,
         'display_name', (select display_name from public.profiles where id = p_profile),
         -- mesmo filtro do feed: em análise ou oculta = null (indistinguível de "sem descrição")
         'bio', (select case when p.bio_hidden_at is null then p.bio end from public.profiles p where p.id = p_profile),
         'food', private.profile_food_block(p_profile, v_uid));
end;
$$;

revoke all on function public.get_profile_card(uuid) from public, anon;
grant execute on function public.get_profile_card(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Volta para 'pending' sem corrida (GK57-1). Devolve true se voltou; false se juntou a um pendente igual.
--    Só para linhas que a chamada já travou (for update) e que estão em 'sending'.
-- ---------------------------------------------------------------------------
create function private.push_requeue(p_id bigint, p_not_before timestamptz)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  o private.push_outbox;
begin
  begin
    update private.push_outbox set status = 'pending', claim_id = null, locked_until = null,
      not_before = p_not_before, updated_at = now()
      where id = p_id;
    return true;
  exception when unique_violation then
    -- um gatilho criou (ou acabou de gravar) um pendente igual: este aviso se junta a ele
    select * into o from private.push_outbox where id = p_id;
    update private.push_outbox p set coalesced = least(p.coalesced::bigint + o.coalesced, 2147483647)::int,
      ref_seq = greatest(p.ref_seq, o.ref_seq), updated_at = now()
      where p.status = 'pending' and p.recipient = o.recipient and p.coalesce_key = o.coalesce_key;
    update private.push_outbox set status = 'dropped', drop_reason = 'merged', claim_id = null,
      locked_until = null, updated_at = now() where id = p_id;
    return false;
  end;
end;
$$;

revoke all on function private.push_requeue(bigint, timestamptz) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. push_claim: volta para 'pending' por push_requeue (GK57-1) e teto por hora conta o lote atual (GK57-2).
--    Reescrita de 20261223060000_m11p1_push.sql; o resto é igual.
-- ---------------------------------------------------------------------------
create or replace function public.push_claim(p_limit int default 100)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_claim uuid := gen_random_uuid();
  v_limit int := least(greatest(coalesce(p_limit, 100), 1), 500);
  o private.push_outbox;
  v_reason text;
  v_quiet timestamptz;
  v_hour_count int;
  v_jobs jsonb;
begin
  for o in
    select * from private.push_outbox q
    where ((q.status = 'pending' and q.not_before <= now()) or (q.status = 'sending' and q.locked_until < now()))
    order by q.not_before, q.id
    limit v_limit
    for update skip locked
  loop
    v_reason := coalesce(private.push_ineligible(o.recipient, o.counterpart, o.match_id, o.category),
                         private.push_stale_reason(o));
    if v_reason is not null then
      update private.push_outbox set status = 'dropped', drop_reason = v_reason, claim_id = null,
        locked_until = null, updated_at = now() where id = o.id;
      perform private.push_metric(o.category, 'dropped_' || v_reason);
      continue;
    end if;
    -- D-32: horário de silêncio (se ligado) adia até as 8h de Recife
    v_quiet := case when exists (select 1 from public.notification_prefs np
                                 where np.profile_id = o.recipient and np.quiet_hours)
                    then private.push_quiet_until(now()) end;
    -- teto por pessoa: 10 avisos por hora, contando os já separados neste lote (GK57-2)
    select count(*)::int into v_hour_count from private.push_outbox s
      where s.recipient = o.recipient
        and ((s.status = 'sent' and s.sent_at > now() - interval '1 hour')
             or (s.status = 'sending' and s.claim_id = v_claim));
    if v_quiet is not null or v_hour_count >= 10 then
      if o.status = 'pending' then
        -- já está pendente (dono do índice único): só adia
        update private.push_outbox set not_before = coalesce(v_quiet, now() + interval '15 minutes'),
          updated_at = now() where id = o.id;
        perform private.push_metric(o.category, case when v_quiet is not null then 'deferred_quiet' else 'deferred_rate' end);
      elsif private.push_requeue(o.id, coalesce(v_quiet, now() + interval '15 minutes')) then
        perform private.push_metric(o.category, case when v_quiet is not null then 'deferred_quiet' else 'deferred_rate' end);
      else
        perform private.push_metric(o.category, 'dropped_merged');
      end if;
      continue;
    end if;
    update private.push_outbox set status = 'sending', claim_id = v_claim, locked_until = now() + interval '2 minutes',
      attempts = least(attempts + 1, 10), updated_at = now() where id = o.id;
  end loop;

  select coalesce(jsonb_agg(j order by j ->> 'category'), '[]'::jsonb) into v_jobs from (
    select jsonb_build_object(
      'ids', jsonb_agg(q.id order by q.id),
      'category', q.category,
      'lock_screen_detail', coalesce((select np.lock_screen_detail from public.notification_prefs np
                                      where np.profile_id = q.recipient), 'nenhum'),
      'tokens', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'token', t.token) order by t.last_seen_at desc)
                          from public.push_tokens t where t.profile_id = q.recipient), '[]'::jsonb)) as j
    from private.push_outbox q
    where q.claim_id = v_claim and q.status = 'sending'
    group by q.recipient, q.category
  ) x;
  return jsonb_build_object('claim_id', v_claim, 'jobs', v_jobs);
end;
$$;

revoke all on function public.push_claim(int) from public, anon, authenticated;
grant execute on function public.push_claim(int) to service_role;

-- ---------------------------------------------------------------------------
-- 4. push_report: nova tentativa por push_requeue (GK57-1). Um pendente igual criado no meio do relato nunca
--    aborta o relato; os avisos 'sent' do mesmo relato ficam 'sent' (sem reenvio). Reescrita de
--    20261223060000_m11p1_push.sql; validação, contagens e retorno iguais.
-- ---------------------------------------------------------------------------
create or replace function public.push_report(p_claim uuid, p_results jsonb, p_invalid_tokens uuid[] default '{}')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r jsonb;
  v_outcome text;
  v_ids bigint[];
  v_retry_after int;
  o private.push_outbox;
  v_sent int := 0;
  v_retry int := 0;
  v_failed int := 0;
  v_invalid int := 0;
begin
  if p_claim is null or jsonb_typeof(coalesce(p_results, '[]'::jsonb)) <> 'array' then
    perform private.biz_error('invalid_option');
  end if;
  delete from public.push_tokens where id = any(coalesce(p_invalid_tokens, '{}'));
  get diagnostics v_invalid = row_count;
  perform private.push_metric('-', 'invalid_token', v_invalid);

  for r in select * from jsonb_array_elements(coalesce(p_results, '[]'::jsonb)) loop
    v_outcome := r ->> 'outcome';
    if v_outcome not in ('sent', 'retry', 'failed') or jsonb_typeof(r -> 'ids') <> 'array' then
      perform private.biz_error('invalid_option');
    end if;
    v_ids := array(select (e #>> '{}')::bigint from jsonb_array_elements(r -> 'ids') e);
    v_retry_after := least(greatest(coalesce((r ->> 'retry_after_s')::int, 0), 0), 3600);
    for o in select * from private.push_outbox q where q.id = any(v_ids) and q.claim_id = p_claim
               and q.status = 'sending' order by q.id for update loop
      if v_outcome = 'sent' then
        update private.push_outbox set status = 'sent', sent_at = now(), claim_id = null, locked_until = null,
          updated_at = now() where id = o.id;
        v_sent := v_sent + 1;
        perform private.push_metric(o.category, 'sent');
      elsif v_outcome = 'failed' or o.attempts >= 5 then
        update private.push_outbox set status = 'failed', drop_reason = case when v_outcome = 'failed'
          then 'rejected' else 'max_attempts' end, claim_id = null, locked_until = null, updated_at = now()
          where id = o.id;
        v_failed := v_failed + 1;
        perform private.push_metric(o.category, 'failed');
      elsif private.push_requeue(o.id, now() + greatest(make_interval(secs => v_retry_after),
              least(interval '30 seconds' * power(2, greatest(o.attempts - 1, 0)), interval '1 hour'))) then
        v_retry := v_retry + 1;
        perform private.push_metric(o.category, 'retry');
      else
        -- já havia (ou acabou de surgir) um aviso pendente igual: este se juntou a ele
        perform private.push_metric(o.category, 'dropped_merged');
      end if;
    end loop;
  end loop;
  return jsonb_build_object('sent', v_sent, 'retry', v_retry, 'failed', v_failed, 'invalid_tokens', v_invalid);
end;
$$;

revoke all on function public.push_report(uuid, jsonb, uuid[]) from public, anon, authenticated;
grant execute on function public.push_report(uuid, jsonb, uuid[]) to service_role;
