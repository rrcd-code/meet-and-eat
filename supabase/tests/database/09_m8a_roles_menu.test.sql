-- Testes do Marco 8, fatia A (pgTAP). Migration: 20261222000000_m8a_roles_menu.sql. Dados 100% sintéticos.
-- Papéis dono/gerente/funcionário (operator → dono), convites (admin → dono; dono → gerente/funcionário),
-- último dono, cardápio (CRUD, disponibilidade, moderação, leitura do app) e Storage menu-photos.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(218);

-- ---------------------------------------------------------------- fixtures
-- R1/R2 ativos, R3 inativo. D e D2 donos do R1, G gerente do R1, F funcionário do R1, S funcionário suspenso do R1,
-- O dono do R2, H funcionário do R2, U usuário comum, A admin. Para convites: N conta nova (pendente),
-- M pendente que NÃO foi criada na chamada, X usuário comum ativo, P operador sem vínculo, L pendente (admin).
insert into auth.users (id, email) values
  ('b9000000-0000-4000-8000-0000000000d1', 'd1@example.test'),
  ('b9000000-0000-4000-8000-0000000000d2', 'd2@example.test'),
  ('b9000000-0000-4000-8000-000000000011', 'g@example.test'),
  ('b9000000-0000-4000-8000-000000000012', 'f@example.test'),
  ('b9000000-0000-4000-8000-000000000013', 's@example.test'),
  ('b9000000-0000-4000-8000-000000000021', 'o@example.test'),
  ('b9000000-0000-4000-8000-000000000031', 'u@example.test'),
  ('b9000000-0000-4000-8000-000000000041', 'a@example.test'),
  ('b9000000-0000-4000-8000-000000000051', 'n@example.test'),
  ('b9000000-0000-4000-8000-000000000052', 'm@example.test'),
  ('b9000000-0000-4000-8000-000000000053', 'x@example.test'),
  ('b9000000-0000-4000-8000-000000000054', 'p@example.test'),
  ('b9000000-0000-4000-8000-000000000055', 'l@example.test'),
  ('b9000000-0000-4000-8000-000000000056', 'h@example.test');
update public.profiles set status = 'active', display_name = 'Pessoa Teste' where id::text like 'b9000000%';
update public.profiles set platform_role = 'restaurant_operator'
  where id in ('b9000000-0000-4000-8000-0000000000d1', 'b9000000-0000-4000-8000-0000000000d2',
               'b9000000-0000-4000-8000-000000000011', 'b9000000-0000-4000-8000-000000000012',
               'b9000000-0000-4000-8000-000000000013', 'b9000000-0000-4000-8000-000000000021',
               'b9000000-0000-4000-8000-000000000054', 'b9000000-0000-4000-8000-000000000056');
update public.profiles set status = 'suspended' where id = 'b9000000-0000-4000-8000-000000000013';
update public.profiles set platform_role = 'admin' where id = 'b9000000-0000-4000-8000-000000000041';
update public.profiles set status = 'pending_onboarding'
  where id in ('b9000000-0000-4000-8000-000000000051', 'b9000000-0000-4000-8000-000000000052',
               'b9000000-0000-4000-8000-000000000055');

insert into public.restaurants (id, name, neighborhood, address, cuisines, price_range, status) values
  ('b9100000-0000-4000-8000-000000000001', 'Cardápio Um', 'Boa Viagem', 'Rua de Teste, 1', '{nordestina}', 2, 'active'),
  ('b9100000-0000-4000-8000-000000000002', 'Cardápio Dois', 'Graças', 'Rua de Teste, 2', '{italiana}', 2, 'active'),
  ('b9100000-0000-4000-8000-000000000003', 'Cardápio Três', 'Derby', 'Rua de Teste, 3', '{pizza}', 2, 'inactive');

-- D sem papel explícito: o padrão da coluna é 'dono'
insert into public.restaurant_members (restaurant_id, user_id) values
  ('b9100000-0000-4000-8000-000000000001', 'b9000000-0000-4000-8000-0000000000d1');
insert into public.restaurant_members (restaurant_id, user_id, role) values
  ('b9100000-0000-4000-8000-000000000001', 'b9000000-0000-4000-8000-0000000000d2', 'dono'),
  ('b9100000-0000-4000-8000-000000000001', 'b9000000-0000-4000-8000-000000000011', 'gerente'),
  ('b9100000-0000-4000-8000-000000000001', 'b9000000-0000-4000-8000-000000000012', 'funcionario'),
  ('b9100000-0000-4000-8000-000000000001', 'b9000000-0000-4000-8000-000000000013', 'funcionario'),
  ('b9100000-0000-4000-8000-000000000002', 'b9000000-0000-4000-8000-000000000021', 'dono'),
  ('b9100000-0000-4000-8000-000000000003', 'b9000000-0000-4000-8000-000000000021', 'dono'),
  ('b9100000-0000-4000-8000-000000000002', 'b9000000-0000-4000-8000-000000000056', 'funcionario');

insert into public.menu_categories (id, restaurant_id, name, position) values
  ('b9200000-0000-4000-8000-000000000001', 'b9100000-0000-4000-8000-000000000001', 'Pratos', 0),
  ('b9200000-0000-4000-8000-000000000002', 'b9100000-0000-4000-8000-000000000002', 'Pratos R2', 0),
  ('b9200000-0000-4000-8000-000000000003', 'b9100000-0000-4000-8000-000000000003', 'Pratos R3', 0),
  ('b9200000-0000-4000-8000-000000000004', 'b9100000-0000-4000-8000-000000000001', 'Vazia', 1);
insert into public.menu_items (id, restaurant_id, category_id, name, description, price_cents, is_available, updated_by) values
  ('b9300000-0000-4000-8000-000000000001', 'b9100000-0000-4000-8000-000000000001', 'b9200000-0000-4000-8000-000000000001',
   'Moqueca fictícia', 'Prato de teste', 8900, true, 'b9000000-0000-4000-8000-0000000000d1'),
  ('b9300000-0000-4000-8000-000000000002', 'b9100000-0000-4000-8000-000000000001', 'b9200000-0000-4000-8000-000000000001',
   'Cartola fictícia', '', 1500, true, 'b9000000-0000-4000-8000-0000000000d1'),
  ('b9300000-0000-4000-8000-000000000003', 'b9100000-0000-4000-8000-000000000001', 'b9200000-0000-4000-8000-000000000001',
   'Esgotado fictício', '', 2000, false, 'b9000000-0000-4000-8000-0000000000d1'),
  ('b9300000-0000-4000-8000-000000000004', 'b9100000-0000-4000-8000-000000000002', 'b9200000-0000-4000-8000-000000000002',
   'Item do R2', '', 3000, true, null),
  ('b9300000-0000-4000-8000-000000000005', 'b9100000-0000-4000-8000-000000000003', 'b9200000-0000-4000-8000-000000000003',
   'Item do R3', '', 3000, true, null);
insert into public.menu_item_tags (item_id, tag_key) values
  ('b9300000-0000-4000-8000-000000000001', 'sem_gluten'),
  ('b9300000-0000-4000-8000-000000000003', 'vegano');

-- ---------------------------------------------------------------- 1. papéis e migração operator → dono
select results_eq($$ select enum_range(null::public.restaurant_member_role)::text $$,
  $$ values ('{dono,gerente,funcionario}'::text) $$, 'papéis do restaurante: dono, gerente, funcionario');
select is((select role::text from public.restaurant_members
           where user_id = 'b9000000-0000-4000-8000-0000000000d1'), 'dono', 'papel padrão do vínculo é dono');
select throws_ok($$ insert into public.restaurant_members (restaurant_id, user_id, role)
  values ('b9100000-0000-4000-8000-000000000002', 'b9000000-0000-4000-8000-000000000054', 'operator') $$,
  '22P02', null, 'papel antigo operator não é mais aceito');
select is((select count(*)::int from public.restaurant_members where role::text not in ('dono', 'gerente', 'funcionario')),
  0, 'nenhum vínculo fora dos três papéis');
select is((select count(*)::int from public.catalog_menu_tags where key in ('vegano', 'vegetariano', 'sem_gluten', 'sem_lactose')),
  4, 'catálogo de tags tem vegano, vegetariano, sem glúten e sem lactose');
select is(((select value from public.app_config where key = 'limits') ->> 'menu_max_items')::int, 300,
  'limite PROPOSTA de 300 itens em app_config');

-- ---------------------------------------------------------------- 2. atributos de segurança das funções
select ok(bool_and(p.prosecdef), 'RPCs novas de escrita/painel são security definer')
  from pg_proc p where p.oid in (
    'public.menu_save_category(uuid, uuid, text, integer)'::regprocedure,
    'public.menu_delete_category(uuid)'::regprocedure,
    'public.menu_save_item(uuid, uuid, uuid, text, text, integer, text[], boolean, integer)'::regprocedure,
    'public.menu_delete_item(uuid)'::regprocedure,
    'public.menu_set_item_availability(uuid, boolean)'::regprocedure,
    'public.menu_set_item_photo(uuid, text)'::regprocedure,
    'public.admin_moderate_menu_item(uuid, boolean, text)'::regprocedure,
    'public.restaurant_get_menu(uuid)'::regprocedure,
    'public.restaurant_list_members(uuid)'::regprocedure,
    'public.restaurant_remove_member(uuid, uuid)'::regprocedure,
    'public.member_create_invitation(uuid, text, uuid, text)'::regprocedure,
    'public.restaurant_list_invitations(uuid)'::regprocedure,
    'public.restaurant_revoke_invitation(uuid)'::regprocedure,
    'public.get_my_restaurant_invitations()'::regprocedure,
    'public.accept_restaurant_invitation(uuid)'::regprocedure,
    'public.service_find_user_by_email(text)'::regprocedure,
    'public.get_operator_restaurants()'::regprocedure,
    'public.admin_list_operators(uuid)'::regprocedure,
    'public.admin_link_operator(text, uuid)'::regprocedure);
select ok(not (select prosecdef from pg_proc where oid = 'public.get_restaurant_menu(uuid)'::regprocedure),
  'get_restaurant_menu é security invoker (RLS e grants de coluna valem)');
select ok(bool_and(p.proconfig @> array['search_path=""']), 'funções novas com search_path vazio')
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where (n.nspname = 'public' and p.proname in ('menu_save_category', 'menu_delete_category', 'menu_save_item',
           'menu_delete_item', 'menu_set_item_availability', 'menu_set_item_photo', 'admin_moderate_menu_item',
           'restaurant_get_menu', 'get_restaurant_menu', 'restaurant_list_members', 'restaurant_remove_member',
           'member_create_invitation', 'service_find_user_by_email', 'get_operator_restaurants', 'admin_list_operators',
           'member_invite_log', 'decide_reservation', 'restaurant_list_invitations', 'restaurant_revoke_invitation',
           'get_my_restaurant_invitations', 'accept_restaurant_invitation'))
     or (n.nspname = 'private' and p.proname in ('restaurant_actor_role', 'can_edit_menu', 'menu_require_editor',
           'can_write_menu_photo', 'can_read_menu_folder', 'menu_photo_in_use', 'is_active_account',
           'can_decide_restaurant', 'require_owner', 'invitation_status'));
select ok(not bool_or(has_function_privilege('anon', p.oid, 'execute')), 'anon não executa nenhuma função nova')
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where (n.nspname = 'public' and p.proname in ('menu_save_category', 'menu_delete_category', 'menu_save_item',
           'menu_delete_item', 'menu_set_item_availability', 'menu_set_item_photo', 'admin_moderate_menu_item',
           'restaurant_get_menu', 'get_restaurant_menu', 'restaurant_list_members', 'restaurant_remove_member',
           'member_create_invitation', 'service_find_user_by_email', 'member_invite_log', 'restaurant_list_invitations',
           'restaurant_revoke_invitation', 'get_my_restaurant_invitations', 'accept_restaurant_invitation'))
     or (n.nspname = 'private' and p.proname in ('restaurant_actor_role', 'can_edit_menu', 'menu_require_editor',
           'can_write_menu_photo', 'can_read_menu_folder', 'menu_photo_in_use', 'invitation_status'));
select ok(not has_function_privilege('authenticated', 'public.member_create_invitation(uuid, text, uuid, text)', 'execute'),
  'authenticated não cria convite direto (só a Edge Function, com service role)');
select ok(not has_table_privilege('authenticated', 'public.restaurant_invitations', 'select')
  and not has_table_privilege('authenticated', 'public.restaurant_invitations', 'insert')
  and not has_table_privilege('anon', 'public.restaurant_invitations', 'select'), 'convites sem acesso direto à tabela');
select ok(not has_function_privilege('authenticated', 'public.service_find_user_by_email(text)', 'execute'),
  'authenticated não consulta conta por e-mail (sem enumeração pelo dono)');
select ok(has_function_privilege('service_role', 'public.member_create_invitation(uuid, text, uuid, text)', 'execute'),
  'service_role cria convite');
select ok(not has_function_privilege('authenticated', 'private.restaurant_actor_role(uuid)', 'execute'),
  'authenticated não chama private.restaurant_actor_role direto');
select ok(not has_table_privilege('authenticated', 'public.menu_items', 'insert')
  and not has_table_privilege('authenticated', 'public.menu_items', 'update')
  and not has_table_privilege('authenticated', 'public.menu_items', 'delete')
  and not has_table_privilege('authenticated', 'public.menu_categories', 'insert')
  and not has_table_privilege('authenticated', 'public.menu_item_tags', 'insert'),
  'sem escrita direta nas tabelas do cardápio');
select ok(not has_column_privilege('authenticated', 'public.menu_items', 'updated_by', 'select')
  and not has_column_privilege('authenticated', 'public.menu_items', 'hidden_reason', 'select')
  and not has_column_privilege('authenticated', 'public.menu_items', 'is_available', 'select'),
  'colunas internas/de membro do item não são legíveis direto');
select ok(not has_table_privilege('anon', 'public.menu_items', 'select')
  and not has_table_privilege('anon', 'public.menu_categories', 'select')
  and not has_table_privilege('anon', 'public.catalog_menu_tags', 'select'), 'anon não lê o cardápio');
select ok((select bool_and(relrowsecurity) from pg_class where oid in ('public.menu_items'::regclass,
  'public.menu_categories'::regclass, 'public.menu_item_tags'::regclass, 'public.catalog_menu_tags'::regclass)),
  'RLS ligada nas tabelas do cardápio');

-- ---------------------------------------------------------------- 3. anon
set local role anon;
select throws_ok($$ select public.menu_save_category('b9100000-0000-4000-8000-000000000001', null, 'X') $$,
  '42501', null, 'anon: menu_save_category');
select throws_ok($$ select * from public.get_restaurant_menu('b9100000-0000-4000-8000-000000000001') $$,
  '42501', null, 'anon: get_restaurant_menu');
select throws_ok($$ select public.menu_set_item_availability('b9300000-0000-4000-8000-000000000001', false) $$,
  '42501', null, 'anon: menu_set_item_availability');
select throws_ok($$ select count(*) from public.menu_items $$, '42501', null, 'anon: select direto em menu_items');
reset role;

-- ---------------------------------------------------------------- 4. papel no painel
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-000000000011","role":"authenticated"}', true);
select results_eq($$ select restaurant_id, member_role from public.get_operator_restaurants() $$,
  $$ values ('b9100000-0000-4000-8000-000000000001'::uuid, 'gerente'::text) $$, 'gerente vê o restaurante com o papel');
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-0000000000d1","role":"authenticated"}', true);
select results_eq($$ select member_role from public.get_operator_restaurants() $$, $$ values ('dono'::text) $$,
  'dono vê o papel dono');
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-000000000013","role":"authenticated"}', true);
select is((select count(*)::int from public.get_operator_restaurants()), 0, 'funcionário suspenso não lista restaurantes');
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-000000000041","role":"authenticated"}', true);
select ok((select bool_and(member_role = 'admin') from public.get_operator_restaurants()), 'admin aparece como admin');
select ok(exists (select 1 from public.admin_list_operators('b9100000-0000-4000-8000-000000000001')
                  where user_id = 'b9000000-0000-4000-8000-000000000011' and member_role = 'gerente'),
  'admin_list_operators devolve o papel');

-- ---------------------------------------------------------------- 5. cardápio: dono e gerente editam
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-0000000000d1","role":"authenticated"}', true);
select lives_ok($$ select public.menu_save_category('b9100000-0000-4000-8000-000000000001', null, '  Entradas  ') $$,
  'dono cria categoria');
select throws_ok($$ select public.menu_save_category('b9100000-0000-4000-8000-000000000001', null, 'entradas') $$,
  'P0001', 'category_exists', 'nome de categoria repetido (sem diferenciar maiúsculas) é recusado');
select throws_ok($$ select public.menu_save_category('b9100000-0000-4000-8000-000000000001', null, '   ') $$,
  'P0001', 'invalid_name', 'categoria sem nome é recusada');
select throws_ok($$ select public.menu_save_category('b9100000-0000-4000-8000-000000000001', null, repeat('a', 41)) $$,
  'P0001', 'invalid_name', 'categoria com mais de 40 caracteres é recusada');
select lives_ok($$ select public.menu_save_item('b9100000-0000-4000-8000-000000000001', null,
  'b9200000-0000-4000-8000-000000000001', 'Baião fictício', 'Descrição de teste', 4500,
  array['vegetariano', 'sem_gluten', 'vegetariano']) $$, 'dono cria item com tags (repetida é ignorada)');
reset role;
select results_eq($$ select price_cents, is_available, updated_by from public.menu_items where name = 'Baião fictício' $$,
  $$ values (4500, true, 'b9000000-0000-4000-8000-0000000000d1'::uuid) $$, 'item criado com preço em centavos e autor');
select results_eq($$ select array_agg(t.tag_key order by t.tag_key) from public.menu_item_tags t
  join public.menu_items i on i.id = t.item_id where i.name = 'Baião fictício' $$,
  $$ values (array['sem_gluten', 'vegetariano']) $$, 'tags gravadas sem repetição');
select is((select count(*)::int from public.audit_log where action = 'menu_item_created'
           and actor_id = 'b9000000-0000-4000-8000-0000000000d1'
           and metadata ->> 'restaurant_id' = 'b9100000-0000-4000-8000-000000000001'), 1, 'criação de item auditada');
select is((select count(*)::int from public.audit_log where action = 'menu_category_created'
           and metadata ->> 'name' = 'Entradas'), 1, 'criação de categoria auditada (nome aparado)');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-0000000000d1","role":"authenticated"}', true);
select throws_ok($$ select public.menu_save_item('b9100000-0000-4000-8000-000000000001', null,
  'b9200000-0000-4000-8000-000000000001', 'Grátis', '', 0) $$, 'P0001', 'invalid_price', 'preço zero é recusado');
select throws_ok($$ select public.menu_save_item('b9100000-0000-4000-8000-000000000001', null,
  'b9200000-0000-4000-8000-000000000001', 'Caro', '', 1000000) $$, 'P0001', 'invalid_price', 'preço acima de R$ 9.999,99 é recusado');
select throws_ok($$ select public.menu_save_item('b9100000-0000-4000-8000-000000000001', null,
  'b9200000-0000-4000-8000-000000000001', 'Sem preço', '', null) $$, 'P0001', 'invalid_price', 'preço é obrigatório (PROPOSTA)');
select throws_ok($$ select public.menu_save_item('b9100000-0000-4000-8000-000000000001', null,
  'b9200000-0000-4000-8000-000000000001', repeat('a', 81), '', 100) $$, 'P0001', 'invalid_name', 'nome acima de 80 é recusado');
select throws_ok($$ select public.menu_save_item('b9100000-0000-4000-8000-000000000001', null,
  'b9200000-0000-4000-8000-000000000001', 'Longo', repeat('a', 301), 100) $$, 'P0001', 'invalid_description',
  'descrição acima de 300 é recusada');
select throws_ok($$ select public.menu_save_item('b9100000-0000-4000-8000-000000000001', null,
  'b9200000-0000-4000-8000-000000000001', 'Tag ruim', '', 100, array['saudavel']) $$, 'P0001', 'invalid_tag',
  'tag fora do catálogo é recusada');
select throws_ok($$ select public.menu_save_item('b9100000-0000-4000-8000-000000000001', null,
  'b9200000-0000-4000-8000-000000000002', 'Categoria alheia', '', 100) $$, 'P0001', 'category_not_found',
  'categoria de outro restaurante é recusada');
select throws_ok($$ select public.menu_save_item('b9100000-0000-4000-8000-000000000001', 'b9300000-0000-4000-8000-000000000004',
  'b9200000-0000-4000-8000-000000000001', 'Sequestro', '', 100) $$, 'P0001', 'item_not_found',
  'editar item de outro restaurante pelo id é recusado');
select throws_ok($$ select public.menu_delete_category('b9200000-0000-4000-8000-000000000001') $$,
  'P0001', 'category_not_empty', 'categoria com itens não é excluída');

select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-000000000011","role":"authenticated"}', true);
select lives_ok($$ select public.menu_save_item('b9100000-0000-4000-8000-000000000001', 'b9300000-0000-4000-8000-000000000002',
  'b9200000-0000-4000-8000-000000000001', 'Cartola da casa', 'Com queijo', 1800, array['vegetariano'], true, 5) $$,
  'gerente edita item');
select lives_ok($$ select public.menu_save_category('b9100000-0000-4000-8000-000000000001',
  'b9200000-0000-4000-8000-000000000004', 'Bebidas', 3) $$, 'gerente renomeia/reordena categoria');
select lives_ok($$ select public.menu_delete_category('b9200000-0000-4000-8000-000000000004') $$,
  'gerente exclui categoria vazia');
reset role;
select results_eq($$ select name, price_cents, position, updated_by from public.menu_items
  where id = 'b9300000-0000-4000-8000-000000000002' $$,
  $$ values ('Cartola da casa'::text, 1800, 5, 'b9000000-0000-4000-8000-000000000011'::uuid) $$, 'edição gravada');
select results_eq($$ select array_agg(tag_key) from public.menu_item_tags where item_id = 'b9300000-0000-4000-8000-000000000002' $$,
  $$ values (array['vegetariano']) $$, 'tags substituídas na edição');
select is((select count(*)::int from public.audit_log where action in ('menu_item_updated', 'menu_category_updated', 'menu_category_deleted')
           and actor_id = 'b9000000-0000-4000-8000-000000000011'), 3, 'edições do gerente auditadas');

-- limite de categorias (PROPOSTA, app_config)
update public.app_config set value = value || '{"menu_max_categories":2}'::jsonb where key = 'limits';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-0000000000d1","role":"authenticated"}', true);
select throws_ok($$ select public.menu_save_category('b9100000-0000-4000-8000-000000000001', null, 'Terceira') $$,
  'P0001', 'menu_limit_reached', 'limite de categorias por restaurante');
reset role;
update public.app_config set value = value || '{"menu_max_categories":30,"menu_max_items":4}'::jsonb where key = 'limits';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-0000000000d1","role":"authenticated"}', true);
select throws_ok($$ select public.menu_save_item('b9100000-0000-4000-8000-000000000001', null,
  'b9200000-0000-4000-8000-000000000001', 'Quinto', '', 100) $$, 'P0001', 'menu_limit_reached', 'limite de itens por restaurante');
reset role;
update public.app_config set value = value || '{"menu_max_items":300}'::jsonb where key = 'limits';

-- ---------------------------------------------------------------- 6. funcionário: só disponibilidade
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-000000000012","role":"authenticated"}', true);
select throws_ok($$ select public.menu_save_category('b9100000-0000-4000-8000-000000000001', null, 'Do funcionário') $$,
  'P0001', 'not_allowed', 'funcionário não cria categoria');
select throws_ok($$ select public.menu_save_item('b9100000-0000-4000-8000-000000000001', null,
  'b9200000-0000-4000-8000-000000000001', 'Do funcionário', '', 100) $$, 'P0001', 'not_allowed', 'funcionário não cria item');
select throws_ok($$ select public.menu_save_item('b9100000-0000-4000-8000-000000000001', 'b9300000-0000-4000-8000-000000000001',
  'b9200000-0000-4000-8000-000000000001', 'Moqueca barata', '', 100) $$, 'P0001', 'not_allowed', 'funcionário não edita item');
select throws_ok($$ select public.menu_delete_item('b9300000-0000-4000-8000-000000000001') $$,
  'P0001', 'not_allowed', 'funcionário não exclui item');
select throws_ok($$ select public.menu_delete_category('b9200000-0000-4000-8000-000000000001') $$,
  'P0001', 'not_allowed', 'funcionário não exclui categoria');
select throws_ok($$ select public.menu_set_item_photo('b9300000-0000-4000-8000-000000000001', null) $$,
  'P0001', 'not_allowed', 'funcionário não mexe na foto');
select lives_ok($$ select public.menu_set_item_availability('b9300000-0000-4000-8000-000000000001', false) $$,
  'funcionário marca item como esgotado');
select lives_ok($$ select public.menu_set_item_availability('b9300000-0000-4000-8000-000000000001', false) $$,
  'repetir a mesma disponibilidade é idempotente');
select ok(exists (select 1 from public.restaurant_get_menu('b9100000-0000-4000-8000-000000000001')
                  where item_id = 'b9300000-0000-4000-8000-000000000001' and not is_available),
  'funcionário lê o cardápio completo no painel (inclui esgotado)');
select throws_ok($$ select * from public.restaurant_list_members('b9100000-0000-4000-8000-000000000001') $$,
  'P0001', 'not_allowed', 'funcionário não lista a equipe');
reset role;
select is((select count(*)::int from public.audit_log where action = 'menu_item_availability_changed'
           and actor_id = 'b9000000-0000-4000-8000-000000000012'), 1, 'troca de disponibilidade auditada uma vez');
select results_eq($$ select name, price_cents from public.menu_items where id = 'b9300000-0000-4000-8000-000000000001' $$,
  $$ values ('Moqueca fictícia'::text, 8900) $$, 'funcionário não alterou nome nem preço');

-- funcionário suspenso não faz nada
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-000000000013","role":"authenticated"}', true);
select throws_ok($$ select public.menu_set_item_availability('b9300000-0000-4000-8000-000000000002', false) $$,
  'P0001', 'not_allowed', 'funcionário suspenso não muda disponibilidade');
select throws_ok($$ select * from public.restaurant_get_menu('b9100000-0000-4000-8000-000000000001') $$,
  'P0001', 'not_allowed', 'funcionário suspenso não lê o painel');

-- ---------------------------------------------------------------- 7. acesso cruzado e usuário comum
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-000000000021","role":"authenticated"}', true);
select throws_ok($$ select public.menu_save_item('b9100000-0000-4000-8000-000000000001', null,
  'b9200000-0000-4000-8000-000000000001', 'Invasão', '', 100) $$, 'P0001', 'not_allowed', 'dono do R2 não cria item no R1');
select throws_ok($$ select public.menu_set_item_availability('b9300000-0000-4000-8000-000000000002', false) $$,
  'P0001', 'not_allowed', 'dono do R2 não muda disponibilidade no R1');
select throws_ok($$ select public.menu_delete_item('b9300000-0000-4000-8000-000000000002') $$,
  'P0001', 'not_allowed', 'dono do R2 não exclui item do R1');
select throws_ok($$ select * from public.restaurant_get_menu('b9100000-0000-4000-8000-000000000001') $$,
  'P0001', 'not_allowed', 'dono do R2 não lê o painel do R1');
select throws_ok($$ select * from public.restaurant_list_members('b9100000-0000-4000-8000-000000000001') $$,
  'P0001', 'not_allowed', 'dono do R2 não lista a equipe do R1');
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-000000000056","role":"authenticated"}', true);
select throws_ok($$ select public.menu_set_item_availability('b9300000-0000-4000-8000-000000000002', false) $$,
  'P0001', 'not_allowed', 'funcionário do R2 não muda disponibilidade no R1');
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-000000000031","role":"authenticated"}', true);
select throws_ok($$ select public.menu_save_category('b9100000-0000-4000-8000-000000000001', null, 'Usuário') $$,
  'P0001', 'not_allowed', 'usuário comum não cria categoria');
select throws_ok($$ select public.menu_save_item('b9100000-0000-4000-8000-000000000001', 'b9300000-0000-4000-8000-000000000002',
  'b9200000-0000-4000-8000-000000000001', 'Usuário', '', 100) $$, 'P0001', 'not_allowed', 'usuário comum não edita item');
select throws_ok($$ select public.menu_set_item_availability('b9300000-0000-4000-8000-000000000002', false) $$,
  'P0001', 'not_allowed', 'usuário comum não muda disponibilidade');
select throws_ok($$ select public.menu_delete_item('b9300000-0000-4000-8000-000000000002') $$,
  'P0001', 'not_allowed', 'usuário comum não exclui item');
select throws_ok($$ select * from public.restaurant_get_menu('b9100000-0000-4000-8000-000000000001') $$,
  'P0001', 'not_allowed', 'usuário comum não lê o painel');
select throws_ok($$ select public.admin_moderate_menu_item('b9300000-0000-4000-8000-000000000002', true, 'x') $$,
  'P0001', 'not_allowed', 'usuário comum não modera');

-- ---------------------------------------------------------------- 8. leitura do app
select results_eq($$ select item_name from public.get_restaurant_menu('b9100000-0000-4000-8000-000000000001') $$,
  $$ values ('Baião fictício'::text), ('Cartola da casa'::text) $$,
  'app vê só os itens disponíveis do R1 (esgotados somem)');
select results_eq($$ select tags from public.get_restaurant_menu('b9100000-0000-4000-8000-000000000001')
  where item_name = 'Baião fictício' $$, $$ values (array['sem_gluten', 'vegetariano']) $$, 'app vê as tags do item');
select is((select count(*)::int from public.get_restaurant_menu('b9100000-0000-4000-8000-000000000003')), 0,
  'restaurante inativo: cardápio vazio no app');
select is((select count(*)::int from public.menu_items where restaurant_id::text like 'b9100000%'), 3,
  'select direto: só itens visíveis (2 do R1 + 1 do R2; o seed local não conta)');
select is((select count(*)::int from public.menu_categories where restaurant_id = 'b9100000-0000-4000-8000-000000000003'), 0,
  'select direto: categoria de restaurante inativo não aparece');
select is((select count(*)::int from public.menu_item_tags where item_id = 'b9300000-0000-4000-8000-000000000003'), 0,
  'tags de item esgotado não aparecem');
select throws_ok($$ select updated_by from public.menu_items $$, '42501', null, 'app não lê quem editou o item');
select throws_ok($$ select is_available, hidden_reason from public.menu_items $$, '42501', null, 'app não lê flags internas');
select is((select count(*)::int from public.restaurant_members), 0, 'app não vê membros do restaurante');
reset role;

-- ---------------------------------------------------------------- 9. Storage menu-photos
select results_eq($$ select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'menu-photos' $$,
  $$ values (true, 5242880::bigint, array['image/jpeg', 'image/png', 'image/webp']) $$,
  'bucket menu-photos: leitura pública, 5 MB, JPEG/PNG/WebP (PROPOSTA OQ-D18-04)');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-0000000000d1","role":"authenticated"}', true);
select lives_ok($$ insert into storage.objects (bucket_id, name, metadata) values ('menu-photos',
  'b9100000-0000-4000-8000-000000000001/b9300000-0000-4000-8000-000000000001/c9000000-0000-4000-8000-000000000001.jpg',
  '{"size":20480}') $$, 'dono envia foto na pasta do item do próprio restaurante');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('menu-photos',
  'b9100000-0000-4000-8000-000000000001/b9300000-0000-4000-8000-000000000001/foto.jpg') $$,
  '42501', null, 'nome de arquivo fora do padrão é recusado');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('menu-photos',
  'b9100000-0000-4000-8000-000000000001/b9300000-0000-4000-8000-000000000004/c9000000-0000-4000-8000-000000000009.jpg') $$,
  '42501', null, 'item de outro restaurante na pasta do R1 é recusado');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('menu-photos',
  'b9100000-0000-4000-8000-000000000001/../b9100000-0000-4000-8000-000000000002/c9000000-0000-4000-8000-000000000009.jpg') $$,
  '42501', null, 'caminho com ../ é recusado');
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-000000000011","role":"authenticated"}', true);
select lives_ok($$ insert into storage.objects (bucket_id, name, metadata) values ('menu-photos',
  'b9100000-0000-4000-8000-000000000001/b9300000-0000-4000-8000-000000000001/c9000000-0000-4000-8000-000000000002.webp',
  '{"size":512}') $$, 'gerente envia foto');
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-000000000012","role":"authenticated"}', true);
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('menu-photos',
  'b9100000-0000-4000-8000-000000000001/b9300000-0000-4000-8000-000000000001/c9000000-0000-4000-8000-000000000003.jpg') $$,
  '42501', null, 'funcionário não envia foto');
select is((select count(*)::int from storage.objects where bucket_id = 'menu-photos'), 2,
  'funcionário lista os arquivos do próprio restaurante pela API autenticada');
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-000000000021","role":"authenticated"}', true);
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('menu-photos',
  'b9100000-0000-4000-8000-000000000001/b9300000-0000-4000-8000-000000000001/c9000000-0000-4000-8000-000000000004.jpg') $$,
  '42501', null, 'dono do R2 não envia foto no R1');
select is((select count(*)::int from storage.objects where bucket_id = 'menu-photos'), 0,
  'dono do R2 não lista arquivos do R1');
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-000000000031","role":"authenticated"}', true);
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('menu-photos',
  'b9100000-0000-4000-8000-000000000001/b9300000-0000-4000-8000-000000000001/c9000000-0000-4000-8000-000000000005.jpg') $$,
  '42501', null, 'usuário comum não envia foto');

select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-0000000000d1","role":"authenticated"}', true);
select throws_ok($$ select public.menu_set_item_photo('b9300000-0000-4000-8000-000000000001',
  'b9100000-0000-4000-8000-000000000001/b9300000-0000-4000-8000-000000000001/c9000000-0000-4000-8000-000000000099.jpg') $$,
  'P0001', 'photo_not_uploaded', 'foto sem arquivo no bucket é recusada');
select throws_ok($$ select public.menu_set_item_photo('b9300000-0000-4000-8000-000000000001',
  'b9100000-0000-4000-8000-000000000001/b9300000-0000-4000-8000-000000000002/c9000000-0000-4000-8000-000000000001.jpg') $$,
  'P0001', 'invalid_photo_path', 'foto de outro item é recusada');
select throws_ok($$ select public.menu_set_item_photo('b9300000-0000-4000-8000-000000000001',
  'b9100000-0000-4000-8000-000000000001/b9300000-0000-4000-8000-000000000001/c9000000-0000-4000-8000-000000000002.webp') $$,
  'P0001', 'photo_too_small', 'arquivo menor que 1 KB é recusado');
select is(public.menu_set_item_photo('b9300000-0000-4000-8000-000000000001',
  'b9100000-0000-4000-8000-000000000001/b9300000-0000-4000-8000-000000000001/c9000000-0000-4000-8000-000000000001.jpg'),
  null::text, 'dono define a foto (sem foto anterior)');
-- o Supabase bloqueia DELETE direto em storage.objects; liberamos só nesta transação para testar a política
select set_config('storage.allow_delete_query', 'true', true);
select results_eq($$ with d as (delete from storage.objects where bucket_id = 'menu-photos'
  and name like '%c9000000-0000-4000-8000-000000000001.jpg' returning 1) select count(*)::int from d $$,
  $$ values (0) $$, 'arquivo referenciado pelo item não é apagado');
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-000000000012","role":"authenticated"}', true);
select results_eq($$ with d as (delete from storage.objects where bucket_id = 'menu-photos'
  and name like '%c9000000-0000-4000-8000-000000000002.webp' returning 1) select count(*)::int from d $$,
  $$ values (0) $$, 'funcionário não apaga arquivo');
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-0000000000d1","role":"authenticated"}', true);
select results_eq($$ with d as (delete from storage.objects where bucket_id = 'menu-photos'
  and name like '%c9000000-0000-4000-8000-000000000002.webp' returning 1) select count(*)::int from d $$,
  $$ values (1) $$, 'dono apaga arquivo não referenciado');
select is(public.menu_set_item_photo('b9300000-0000-4000-8000-000000000001', null),
  'b9100000-0000-4000-8000-000000000001/b9300000-0000-4000-8000-000000000001/c9000000-0000-4000-8000-000000000001.jpg',
  'remover a foto devolve o caminho antigo para apagar o arquivo');
select is(public.menu_set_item_photo('b9300000-0000-4000-8000-000000000001',
  'b9100000-0000-4000-8000-000000000001/b9300000-0000-4000-8000-000000000001/c9000000-0000-4000-8000-000000000001.jpg'),
  null::text, 'dono define a foto de novo');
reset role;
select is((select count(*)::int from public.audit_log where action in ('menu_item_photo_set', 'menu_item_photo_removed')
           and entity_id = 'b9300000-0000-4000-8000-000000000001'), 3, 'troca de foto auditada');

-- ---------------------------------------------------------------- 10. moderação do admin (US-41)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-0000000000d1","role":"authenticated"}', true);
select throws_ok($$ select public.admin_moderate_menu_item('b9300000-0000-4000-8000-000000000001', true, 'Teste') $$,
  'P0001', 'not_allowed', 'dono não usa a moderação do admin');
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-000000000041","role":"authenticated"}', true);
select throws_ok($$ select public.admin_moderate_menu_item('b9300000-0000-4000-8000-000000000001', true, '  ') $$,
  'P0001', 'invalid_reason', 'ocultar exige motivo');
select is(public.admin_moderate_menu_item('b9300000-0000-4000-8000-000000000001', true, 'Foto imprópria (teste)'),
  'b9100000-0000-4000-8000-000000000001/b9300000-0000-4000-8000-000000000001/c9000000-0000-4000-8000-000000000001.jpg',
  'admin oculta item e recebe o caminho da foto para apagar');
select results_eq($$ with d as (delete from storage.objects where bucket_id = 'menu-photos'
  and name like '%c9000000-0000-4000-8000-000000000001.jpg' returning 1) select count(*)::int from d $$,
  $$ values (1) $$, 'admin apaga o arquivo público da foto removida');
select lives_ok($$ select public.menu_save_item('b9100000-0000-4000-8000-000000000002', null,
  'b9200000-0000-4000-8000-000000000002', 'Item do admin', '', 990) $$, 'admin edita cardápio de qualquer restaurante');
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-0000000000d1","role":"authenticated"}', true);
select lives_ok($$ select public.menu_save_item('b9100000-0000-4000-8000-000000000001', 'b9300000-0000-4000-8000-000000000001',
  'b9200000-0000-4000-8000-000000000001', 'Moqueca fictícia', 'Editada', 8900, '{}', true) $$,
  'dono edita item ocultado');
select results_eq($$ select hidden_by_admin, hidden_reason from public.restaurant_get_menu('b9100000-0000-4000-8000-000000000001')
  where item_id = 'b9300000-0000-4000-8000-000000000001' $$, $$ values (true, 'Foto imprópria (teste)'::text) $$,
  'editar não reexibe: painel mostra "Ocultado pela moderação" com o motivo');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('menu-photos',
  'b9100000-0000-4000-8000-000000000001/b9300000-0000-4000-8000-000000000001/c9000000-0000-4000-8000-000000000006.jpg') $$,
  '42501', null, 'dono não envia foto para item oculto');
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-000000000012","role":"authenticated"}', true);
select throws_ok($$ select public.menu_set_item_availability('b9300000-0000-4000-8000-000000000001', true) $$,
  'P0001', 'item_hidden', 'funcionário não mexe na disponibilidade de item ocultado pela moderação');
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-0000000000d1","role":"authenticated"}', true);
select lives_ok($$ select public.menu_set_item_availability('b9300000-0000-4000-8000-000000000001', true) $$,
  'dono ainda muda a disponibilidade do item oculto');
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-000000000031","role":"authenticated"}', true);
select ok(not exists (select 1 from public.get_restaurant_menu('b9100000-0000-4000-8000-000000000001')
                      where item_id = 'b9300000-0000-4000-8000-000000000001'), 'item oculto some do app');
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-000000000041","role":"authenticated"}', true);
select lives_ok($$ select public.admin_moderate_menu_item('b9300000-0000-4000-8000-000000000001', false) $$,
  'admin reexibe o item');
reset role;
select is((select count(*)::int from public.audit_log where action in ('menu_item_hidden', 'menu_item_unhidden')
           and entity_id = 'b9300000-0000-4000-8000-000000000001'), 2, 'moderação auditada');

-- excluir item devolve o caminho da foto
insert into storage.objects (bucket_id, name, metadata) values ('menu-photos',
  'b9100000-0000-4000-8000-000000000001/b9300000-0000-4000-8000-000000000002/c9000000-0000-4000-8000-000000000007.png', '{"size":4096}');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-000000000011","role":"authenticated"}', true);
select is(public.menu_set_item_photo('b9300000-0000-4000-8000-000000000002',
  'b9100000-0000-4000-8000-000000000001/b9300000-0000-4000-8000-000000000002/c9000000-0000-4000-8000-000000000007.png'),
  null::text, 'gerente define foto do item');
select is(public.menu_delete_item('b9300000-0000-4000-8000-000000000002'),
  'b9100000-0000-4000-8000-000000000001/b9300000-0000-4000-8000-000000000002/c9000000-0000-4000-8000-000000000007.png',
  'gerente exclui item e recebe o caminho da foto');
reset role;
select ok(not exists (select 1 from public.menu_item_tags where item_id = 'b9300000-0000-4000-8000-000000000002'),
  'tags do item excluído somem');
select is((select count(*)::int from public.audit_log where action = 'menu_item_deleted'
           and entity_id = 'b9300000-0000-4000-8000-000000000002'), 1, 'exclusão auditada');

-- ---------------------------------------------------------------- 10b. pedidos de reserva por papel (QA PR #31, P1)
-- Ler pedidos/histórico: qualquer papel do restaurante ou admin. Decidir: só dono, gerente ou admin (D19-03).
insert into public.reservation_requests (id, restaurant_id, starts_at, contact_first_name) values
  ('b9400000-0000-4000-8000-000000000001', 'b9100000-0000-4000-8000-000000000001', now() + interval '3 days', 'Teste'),
  ('b9400000-0000-4000-8000-000000000002', 'b9100000-0000-4000-8000-000000000001', now() + interval '3 days', 'Teste'),
  ('b9400000-0000-4000-8000-000000000003', 'b9100000-0000-4000-8000-000000000001', now() + interval '3 days', 'Teste'),
  ('b9400000-0000-4000-8000-000000000004', 'b9100000-0000-4000-8000-000000000002', now() + interval '3 days', 'Teste');
select ok((select prosecdef and proconfig @> array['search_path=""'] from pg_proc
           where oid = 'public.decide_reservation(uuid, boolean, text)'::regprocedure),
  'decide_reservation segue security definer com search_path vazio');
select ok(not has_function_privilege('authenticated', 'private.can_decide_restaurant(uuid)', 'execute'),
  'authenticated não chama private.can_decide_restaurant direto');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-000000000012","role":"authenticated"}', true);
select is((select count(*)::int from public.get_restaurant_requests('b9100000-0000-4000-8000-000000000001')), 3, 'funcionário lista os pedidos do restaurante');
select lives_ok($$ select * from public.get_request_history('b9400000-0000-4000-8000-000000000001') $$,
  'funcionário lê o histórico do pedido');
select throws_ok($$ select public.decide_reservation('b9400000-0000-4000-8000-000000000001', true) $$,
  'P0001', 'not_allowed', 'funcionário não confirma pedido');
select throws_ok($$ select public.decide_reservation('b9400000-0000-4000-8000-000000000001', false, 'Lotado') $$,
  'P0001', 'not_allowed', 'funcionário não recusa pedido');
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-000000000013","role":"authenticated"}', true);
select throws_ok($$ select * from public.get_restaurant_requests('b9100000-0000-4000-8000-000000000001') $$, 'P0001', 'not_allowed',
  'funcionário suspenso não lista pedidos');
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-000000000011","role":"authenticated"}', true);
select lives_ok($$ select public.decide_reservation('b9400000-0000-4000-8000-000000000001', true) $$, 'gerente confirma pedido');
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-0000000000d1","role":"authenticated"}', true);
select lives_ok($$ select public.decide_reservation('b9400000-0000-4000-8000-000000000002', false, 'Sem mesa') $$,
  'dono recusa pedido');
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-000000000021","role":"authenticated"}', true);
select throws_ok($$ select public.decide_reservation('b9400000-0000-4000-8000-000000000003', true) $$,
  'P0001', 'not_allowed', 'dono do R2 não decide pedido do R1');
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-000000000056","role":"authenticated"}', true);
select throws_ok($$ select public.decide_reservation('b9400000-0000-4000-8000-000000000004', true) $$,
  'P0001', 'not_allowed', 'funcionário do R2 não decide pedido do R2');
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-000000000031","role":"authenticated"}', true);
select throws_ok($$ select public.decide_reservation('b9400000-0000-4000-8000-000000000003', true) $$,
  'P0001', 'not_allowed', 'usuário do app não decide pedido');
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-000000000041","role":"authenticated"}', true);
select lives_ok($$ select public.decide_reservation('b9400000-0000-4000-8000-000000000003', true) $$, 'admin decide pedido');
reset role;
select results_eq($$ select id::text, status from public.reservation_requests where id::text like 'b9400000%' order by id $$,
  $$ values ('b9400000-0000-4000-8000-000000000001', 'confirmed'::text), ('b9400000-0000-4000-8000-000000000002', 'declined'),
            ('b9400000-0000-4000-8000-000000000003', 'confirmed'), ('b9400000-0000-4000-8000-000000000004', 'pending') $$,
  'só as decisões de dono/gerente/admin valeram');

-- ---------------------------------------------------------------- 11. convites
-- admin convida dono (L pendente)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-000000000041","role":"authenticated"}', true);
select lives_ok($$ select public.admin_link_operator('l@example.test', 'b9100000-0000-4000-8000-000000000002') $$,
  'admin vincula conta nova como dono');
select lives_ok($$ select public.admin_link_operator('h@example.test', 'b9100000-0000-4000-8000-000000000002') $$,
  'admin promove funcionário a dono');
reset role;
select results_eq($$ select user_id, role::text from public.restaurant_members
  where restaurant_id = 'b9100000-0000-4000-8000-000000000002' order by user_id $$,
  $$ values ('b9000000-0000-4000-8000-000000000021'::uuid, 'dono'::text),
            ('b9000000-0000-4000-8000-000000000055'::uuid, 'dono'::text),
            ('b9000000-0000-4000-8000-000000000056'::uuid, 'dono'::text) $$, 'admin_link_operator grava dono');
select is((select metadata ->> 'previous_member_role' from public.audit_log where action = 'operator_linked'
           and metadata ->> 'user_id' = 'b9000000-0000-4000-8000-000000000056'), 'funcionario',
  'auditoria guarda o papel anterior');

-- dono convida gerente/funcionário: convite PENDENTE com aceite (QA PR #31 reteste 2). Nada depende da conta.
-- N conta nova (pendente), U usuário ativo do app, ninguem@ sem conta, P operador sem vínculo, F já membro, O dono do R2.
set local role service_role;
select lives_ok($$ select public.member_create_invitation('b9000000-0000-4000-8000-0000000000d1', ' N@Example.test ', 'b9100000-0000-4000-8000-000000000001', 'gerente') $$,
  'dono convida e-mail de conta nova');
select lives_ok($$ select public.member_create_invitation('b9000000-0000-4000-8000-0000000000d1', 'u@example.test', 'b9100000-0000-4000-8000-000000000001', 'funcionario') $$,
  'dono convida e-mail de usuário do app (mesmo resultado)');
select lives_ok($$ select public.member_create_invitation('b9000000-0000-4000-8000-0000000000d1', 'ninguem@example.test', 'b9100000-0000-4000-8000-000000000001', 'funcionario') $$,
  'dono convida e-mail sem conta (mesmo resultado)');
select lives_ok($$ select public.member_create_invitation('b9000000-0000-4000-8000-0000000000d1', 'p@example.test', 'b9100000-0000-4000-8000-000000000001', 'funcionario') $$,
  'dono convida operador sem vínculo');
select lives_ok($$ select public.member_create_invitation('b9000000-0000-4000-8000-0000000000d1', 'f@example.test', 'b9100000-0000-4000-8000-000000000001', 'gerente') $$,
  'dono convida membro atual para outro papel');
select lives_ok($$ select public.member_create_invitation('b9000000-0000-4000-8000-0000000000d1', 'o@example.test', 'b9100000-0000-4000-8000-000000000001', 'funcionario') $$,
  'dono convida dono de outro restaurante');
select throws_ok($$ select public.member_create_invitation('b9000000-0000-4000-8000-0000000000d1', 'z@example.test', 'b9100000-0000-4000-8000-000000000001', 'dono') $$,
  'P0001', 'invalid_role', 'dono não convida dono');
select throws_ok($$ select public.member_create_invitation('b9000000-0000-4000-8000-0000000000d1', 'sem-arroba', 'b9100000-0000-4000-8000-000000000001', 'gerente') $$,
  'P0001', 'invalid_email', 'e-mail inválido');
select throws_ok($$ select public.member_create_invitation('b9000000-0000-4000-8000-000000000011', 'z@example.test', 'b9100000-0000-4000-8000-000000000001', 'gerente') $$,
  'P0001', 'not_allowed', 'gerente não convida');
select throws_ok($$ select public.member_create_invitation('b9000000-0000-4000-8000-000000000021', 'z@example.test', 'b9100000-0000-4000-8000-000000000001', 'gerente') $$,
  'P0001', 'not_allowed', 'dono do R2 não convida para o R1');
select throws_ok($$ select public.member_create_invitation('b9000000-0000-4000-8000-000000000041', 'z@example.test', 'b9100000-0000-4000-8000-000000000001', 'gerente') $$,
  'P0001', 'not_allowed', 'admin não convida gerente/funcionário (só dono — CONFIRMADO)');
select results_eq($$ select user_id, status from public.service_find_user_by_email(' N@example.test ') $$,
  $$ values ('b9000000-0000-4000-8000-000000000051'::uuid, 'pending_onboarding'::text) $$, 'busca por e-mail da Edge Function');
reset role;
select is((select count(*)::int from public.restaurant_invitations where restaurant_id = 'b9100000-0000-4000-8000-000000000001' and status = 'pending'), 6,
  'seis convites pendentes');
select is((select email from public.restaurant_invitations where email like 'n@%'), 'n@example.test', 'e-mail normalizado');
update public.app_config set value = value || '{"member_invites_per_hour":6}'::jsonb where key = 'limits';
set local role service_role;
select throws_ok($$ select public.member_create_invitation('b9000000-0000-4000-8000-0000000000d1', 'z@example.test', 'b9100000-0000-4000-8000-000000000001', 'gerente') $$,
  'P0001', 'rate_limited', 'limite de tentativas por hora (antes de qualquer e-mail)');
reset role;
update public.app_config set value = value || '{"member_invites_per_hour":20}'::jsonb where key = 'limits';

-- resistência à enumeração: nenhum vínculo nasce no convite; a lista de convites é igual para conta e sem conta
select is((select count(*)::int from public.restaurant_members where restaurant_id = 'b9100000-0000-4000-8000-000000000001'
           and user_id in ('b9000000-0000-4000-8000-000000000051', 'b9000000-0000-4000-8000-000000000031',
                           'b9000000-0000-4000-8000-000000000054')), 0, 'convite não cria vínculo (conta nova ou existente)');
select results_eq($$ select coalesce(array_agg(a.attname::text order by a.attnum), '{}')
  from unnest((select proargnames from pg_proc where oid = 'public.restaurant_list_invitations(uuid)'::regprocedure)) with ordinality a(attname, attnum)
  where a.attnum > 1 $$,
  $$ values (array['invitation_id', 'email', 'member_role', 'status', 'invited_at', 'expires_at']) $$,
  'lista de convites só tem e-mail, papel, status e datas (sem conta nem id de usuário)');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-0000000000d1","role":"authenticated"}', true);
select results_eq($$ select member_role, status, expires_at - invited_at from public.restaurant_list_invitations('b9100000-0000-4000-8000-000000000001')
  where email in ('u@example.test', 'ninguem@example.test') $$,
  $$ values ('funcionario'::text, 'pending'::text, interval '7 days'), ('funcionario', 'pending', interval '7 days') $$,
  'usuário do app e e-mail sem conta aparecem iguais para o dono');
select is((select count(*)::int from public.restaurant_list_members('b9100000-0000-4000-8000-000000000001')), 5, 'equipe do dono não muda com convites');
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-000000000011","role":"authenticated"}', true);
select is((select count(*)::int from public.restaurant_list_invitations('b9100000-0000-4000-8000-000000000001')), 6, 'gerente vê os convites');
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-000000000012","role":"authenticated"}', true);
select throws_ok($$ select * from public.restaurant_list_invitations('b9100000-0000-4000-8000-000000000001') $$, 'P0001', 'not_allowed', 'funcionário não vê convites');
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-000000000021","role":"authenticated"}', true);
select throws_ok($$ select * from public.restaurant_list_invitations('b9100000-0000-4000-8000-000000000001') $$, 'P0001', 'not_allowed', 'dono do R2 não vê convites do R1');
reset role;
-- renovar: novo convite para o mesmo e-mail pendente atualiza papel e prazo (sem duplicar)
set local role service_role;
select lives_ok($$ select public.member_create_invitation('b9000000-0000-4000-8000-0000000000d1', 'u@example.test', 'b9100000-0000-4000-8000-000000000001', 'gerente') $$, 'convite renovado');
reset role;
select results_eq($$ select count(*)::int, min(role::text) from public.restaurant_invitations where email = 'u@example.test' $$,
  $$ values (1, 'gerente'::text) $$, 'renovação não duplica e troca o papel');
select set_config('t.inv_n', (select id::text from public.restaurant_invitations where email = 'n@example.test'), true);
select set_config('t.inv_u', (select id::text from public.restaurant_invitations where email = 'u@example.test'), true);
select set_config('t.inv_x', (select id::text from public.restaurant_invitations where email = 'ninguem@example.test'), true);
select set_config('t.inv_f', (select id::text from public.restaurant_invitations where email = 'f@example.test'), true);

-- aceite
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-000000000053","role":"authenticated"}', true);
select throws_ok($$ select public.accept_restaurant_invitation(current_setting('t.inv_n')::uuid) $$,
  'P0001', 'invitation_unavailable', 'outra pessoa não aceita convite de outro e-mail');
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-000000000051","role":"authenticated"}', true);
select results_eq($$ select restaurant_id, member_role from public.get_my_restaurant_invitations() $$,
  $$ values ('b9100000-0000-4000-8000-000000000001'::uuid, 'gerente'::text) $$, 'conta nova vê o próprio convite');
select lives_ok($$ select public.accept_restaurant_invitation(current_setting('t.inv_n')::uuid) $$, 'conta nova aceita');
select throws_ok($$ select public.accept_restaurant_invitation(current_setting('t.inv_n')::uuid) $$,
  'P0001', 'invitation_unavailable', 'aceitar de novo é recusado');
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-000000000031","role":"authenticated"}', true);
select throws_ok($$ select public.accept_restaurant_invitation(current_setting('t.inv_u')::uuid) $$,
  'P0001', 'account_in_use', 'conta já usada no app não vira operador (só o titular vê o motivo)');
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-000000000054","role":"authenticated"}', true);
select lives_ok($$ select public.accept_restaurant_invitation((select invitation_id from public.get_my_restaurant_invitations())) $$,
  'operador existente aceita explicitamente');
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-000000000021","role":"authenticated"}', true);
select lives_ok($$ select public.accept_restaurant_invitation((select invitation_id from public.get_my_restaurant_invitations())) $$,
  'membro de outro restaurante aceita explicitamente');
select lives_ok($$ select public.restaurant_remove_member('b9100000-0000-4000-8000-000000000001', 'b9000000-0000-4000-8000-000000000021') $$,
  'e pode sair depois');
reset role;
select results_eq($$ select user_id, role::text, created_by from public.restaurant_members where restaurant_id = 'b9100000-0000-4000-8000-000000000001'
  and user_id in ('b9000000-0000-4000-8000-000000000051', 'b9000000-0000-4000-8000-000000000054') order by user_id $$,
  $$ values ('b9000000-0000-4000-8000-000000000051'::uuid, 'gerente'::text, 'b9000000-0000-4000-8000-0000000000d1'::uuid),
            ('b9000000-0000-4000-8000-000000000054'::uuid, 'funcionario'::text, 'b9000000-0000-4000-8000-0000000000d1'::uuid) $$,
  'vínculos criados só no aceite, com o dono como autor do convite');
select results_eq($$ select platform_role::text, status::text from public.profiles where id = 'b9000000-0000-4000-8000-000000000051' $$,
  $$ values ('restaurant_operator'::text, 'active'::text) $$, 'conta nova vira operador ativo ao aceitar');
select results_eq($$ select platform_role::text, status::text from public.profiles where id = 'b9000000-0000-4000-8000-000000000031' $$,
  $$ values ('user'::text, 'active'::text) $$, 'usuário do app continua usuário');

-- revogar
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-000000000012","role":"authenticated"}', true);
select throws_ok($$ select public.restaurant_revoke_invitation(current_setting('t.inv_f')::uuid) $$,
  'P0001', 'not_allowed', 'funcionário não revoga');
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-0000000000d1","role":"authenticated"}', true);
select lives_ok($$ select public.restaurant_revoke_invitation(current_setting('t.inv_f')::uuid) $$, 'dono revoga convite pendente');
select throws_ok($$ select public.restaurant_revoke_invitation(current_setting('t.inv_f')::uuid) $$,
  'P0001', 'invitation_unavailable', 'revogar de novo é recusado');
select throws_ok($$ select public.restaurant_revoke_invitation(current_setting('t.inv_n')::uuid) $$,
  'P0001', 'invitation_unavailable', 'convite aceito não é revogado');
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-000000000011","role":"authenticated"}', true);
select lives_ok($$ select public.restaurant_revoke_invitation(current_setting('t.inv_x')::uuid) $$, 'gerente revoga convite pendente');
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-000000000012","role":"authenticated"}', true);
select throws_ok($$ select public.accept_restaurant_invitation(current_setting('t.inv_f')::uuid) $$,
  'P0001', 'invitation_unavailable', 'convite revogado não é aceito');
reset role;
select results_eq($$ select role::text from public.restaurant_members where user_id = 'b9000000-0000-4000-8000-000000000012' $$,
  $$ values ('funcionario'::text) $$, 'papel do membro não mudou com o convite revogado');

-- expirar (7 dias, PROPOSTA)
update public.restaurant_invitations set expires_at = now() - interval '1 minute' where id = current_setting('t.inv_u')::uuid;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-0000000000d1","role":"authenticated"}', true);
select is((select status from public.restaurant_list_invitations('b9100000-0000-4000-8000-000000000001') where email = 'u@example.test'), 'expired',
  'convite vencido aparece como expirado');
select throws_ok($$ select public.restaurant_revoke_invitation(current_setting('t.inv_u')::uuid) $$,
  'P0001', 'invitation_unavailable', 'convite vencido não é revogado');
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-000000000031","role":"authenticated"}', true);
select is((select count(*)::int from public.get_my_restaurant_invitations()), 0, 'convite vencido some para o convidado');
reset role;
set local role service_role;
select lives_ok($$ select public.member_create_invitation('b9000000-0000-4000-8000-0000000000d1', 'u@example.test', 'b9100000-0000-4000-8000-000000000001', 'funcionario') $$,
  'novo convite depois do vencido');
reset role;
select results_eq($$ select status, count(*)::int from public.restaurant_invitations where email = 'u@example.test'
  group by status order by status $$, $$ values ('expired'::text, 1), ('pending'::text, 1) $$,
  'vencido fica registrado como expirado e o novo nasce pendente');
select results_eq($$ select action, count(*)::int from public.audit_log
  where action like 'member_invitation_%' and entity_id in (select id::text from public.restaurant_invitations)
  group by action order by action $$,
  $$ values ('member_invitation_accepted'::text, 3), ('member_invitation_created'::text, 8), ('member_invitation_revoked'::text, 2) $$,
  'criação, aceite e revogação auditados');

-- falha interna do convite (envio do e-mail etc.): só no audit_log
set local role service_role;
select lives_ok($$ select public.member_invite_log('b9000000-0000-4000-8000-0000000000d1', 'b9100000-0000-4000-8000-000000000001',
  'invite_failed', 'over_email_send_rate_limit') $$, 'falha de envio do convite fica registrada');
select throws_ok($$ select public.member_invite_log('b9000000-0000-4000-8000-0000000000d1', 'b9100000-0000-4000-8000-000000000001',
  'qualquer') $$, 'P0001', 'invalid_value', 'só desfechos de falha conhecidos');
reset role;
select ok(not has_function_privilege('authenticated', 'public.member_invite_log(uuid, uuid, text, text)', 'execute')
  and not has_function_privilege('authenticated', 'public.service_find_user_by_email(text)', 'execute'),
  'authenticated não chama as RPCs internas do convite');
select is((select metadata ->> 'failure' from public.audit_log where action = 'member_invite_failed'
           and actor_id = 'b9000000-0000-4000-8000-0000000000d1'), 'invite_failed', 'desfecho real auditado');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-0000000000d1","role":"authenticated"}', true);
select is((select count(*)::int from public.audit_log), 0, 'dono não lê o audit_log');
reset role;

-- restaurante inativo: dono não edita o cardápio; conta suspensa não lê o cardápio pelo app
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-000000000021","role":"authenticated"}', true);
select throws_ok($$ select public.menu_save_item('b9100000-0000-4000-8000-000000000003', 'b9300000-0000-4000-8000-000000000005',
  'b9200000-0000-4000-8000-000000000003', 'Item do R3', 'x', 100) $$, 'P0001', 'not_allowed',
  'dono de restaurante inativo não edita o cardápio');
select throws_ok($$ select public.menu_set_item_availability('b9300000-0000-4000-8000-000000000005', false) $$,
  'P0001', 'not_allowed', 'dono de restaurante inativo não muda disponibilidade');
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-000000000041","role":"authenticated"}', true);
select lives_ok($$ select public.menu_set_item_availability('b9300000-0000-4000-8000-000000000005', false) $$,
  'admin muda disponibilidade em restaurante inativo');
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-000000000013","role":"authenticated"}', true);
select is((select count(*)::int from public.get_restaurant_menu('b9100000-0000-4000-8000-000000000001')), 0,
  'conta suspensa não lê o cardápio pelo app');
select is((select count(*)::int from public.menu_categories), 0, 'conta suspensa não lê categorias direto');
reset role;

-- ---------------------------------------------------------------- 12. equipe e último dono
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-0000000000d1","role":"authenticated"}', true);
select results_eq($$ select member_role, count(*)::int from public.restaurant_list_members('b9100000-0000-4000-8000-000000000001')
  group by member_role order by member_role $$,
  $$ values ('dono'::text, 2), ('funcionario'::text, 3), ('gerente'::text, 2) $$, 'dono lista a equipe com papéis');
select lives_ok($$ select public.restaurant_remove_member('b9100000-0000-4000-8000-000000000001', 'b9000000-0000-4000-8000-000000000012') $$,
  'dono remove funcionário');
select lives_ok($$ select public.restaurant_remove_member('b9100000-0000-4000-8000-000000000001', 'b9000000-0000-4000-8000-000000000012') $$,
  'remover de novo é idempotente');
select throws_ok($$ select public.restaurant_remove_member('b9100000-0000-4000-8000-000000000001', 'b9000000-0000-4000-8000-0000000000d2') $$,
  'P0001', 'not_allowed', 'dono não remove outro dono');
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-000000000011","role":"authenticated"}', true);
select throws_ok($$ select public.restaurant_remove_member('b9100000-0000-4000-8000-000000000001', 'b9000000-0000-4000-8000-000000000051') $$,
  'P0001', 'not_allowed', 'gerente não remove membro');
select lives_ok($$ select public.restaurant_remove_member('b9100000-0000-4000-8000-000000000001', 'b9000000-0000-4000-8000-000000000011') $$,
  'gerente sai do restaurante');
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-000000000041","role":"authenticated"}', true);
select throws_ok($$ select public.restaurant_remove_member('b9100000-0000-4000-8000-000000000001', 'b9000000-0000-4000-8000-000000000051') $$,
  'P0001', 'not_allowed', 'admin usa admin_unlink_operator, não a RPC do dono');
select ok(exists (select 1 from public.restaurant_list_members('b9100000-0000-4000-8000-000000000001')), 'admin lista a equipe');
reset role;
update public.profiles set status = 'suspended' where id = 'b9000000-0000-4000-8000-0000000000d2';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-0000000000d1","role":"authenticated"}', true);
select throws_ok($$ select public.restaurant_remove_member('b9100000-0000-4000-8000-000000000001', 'b9000000-0000-4000-8000-0000000000d1') $$,
  'P0001', 'last_owner', 'dono não sai se o outro dono está suspenso (último dono ativo)');
reset role;
update public.profiles set status = 'active' where id = 'b9000000-0000-4000-8000-0000000000d2';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-0000000000d2","role":"authenticated"}', true);
select lives_ok($$ select public.restaurant_remove_member('b9100000-0000-4000-8000-000000000001', 'b9000000-0000-4000-8000-0000000000d2') $$,
  'segundo dono sai (ainda há dono ativo)');
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-0000000000d1","role":"authenticated"}', true);
select throws_ok($$ select public.restaurant_remove_member('b9100000-0000-4000-8000-000000000001', 'b9000000-0000-4000-8000-0000000000d1') $$,
  'P0001', 'last_owner', 'último dono ativo não sai');
reset role;
select is((select count(*)::int from public.audit_log where action = 'member_removed'
           and entity_id = 'b9100000-0000-4000-8000-000000000001'), 4, 'remoções auditadas (inclui a saída do convidado de outro restaurante)');
select is((select count(*)::int from public.restaurant_members where restaurant_id = 'b9100000-0000-4000-8000-000000000001'
           and role = 'dono'), 1, 'restaurante continua com um dono');
-- o membro removido perde o acesso ao painel e ao cardápio do restaurante
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b9000000-0000-4000-8000-000000000012","role":"authenticated"}', true);
select throws_ok($$ select public.menu_set_item_availability('b9300000-0000-4000-8000-000000000001', true) $$,
  'P0001', 'not_allowed', 'funcionário removido não muda disponibilidade');
select is((select count(*)::int from public.get_operator_restaurants()), 0, 'funcionário removido não lista o restaurante');
reset role;

select * from finish();
rollback;
