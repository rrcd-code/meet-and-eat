-- Guarda (GK60-5, QA61-3): este seed é SÓ para o banco local de desenvolvimento (`supabase start`/`supabase db reset`
-- sem --linked, e o Postgres do CI). Ele cria contas sem senha (operador, admin e perfis demo) e aprova bios
-- sem passar pela moderação. Defesa PARCIAL, em duas checagens, antes de inserir qualquer linha:
--   1. `ssl = off`: o banco hospedado do Supabase sempre atende com TLS (`ssl = on`); o local da CLI e o do CI não.
--   2. banco vazio: `db reset` local e CI aplicam o seed logo depois das migrações, sem nenhuma linha em
--      auth.users nem em public.restaurants; um banco em uso (ou já semeado) tem linhas e aborta.
-- Nunca use `supabase db reset --linked` (apaga o banco hospedado); ver docs/DEVELOPMENT.md.
do $guard$
begin
  if current_setting('ssl') <> 'off' then
    raise exception 'seed.sql é só para o banco local de desenvolvimento (ssl = %): abortado sem alterar dados',
      current_setting('ssl')
      using hint = 'Rode `pnpm db:reset` no banco local. Nunca `supabase db reset --linked`.';
  end if;
  if exists (select 1 from auth.users) or exists (select 1 from public.restaurants) then
    raise exception 'seed.sql só roda em banco recém-criado (auth.users ou public.restaurants já têm linhas): abortado sem alterar dados'
      using hint = 'Rode `pnpm db:reset` no banco local, que recria o banco vazio antes do seed.';
  end if;
end
$guard$;

-- Seed local (dados 100% sintéticos e fictícios — não são restaurantes reais).
-- Coordenadas aproximadas dos bairros, só para testar distância.
insert into public.restaurants (name, neighborhood, address, cuisines, price_range, dietary_options, lat, lng) values
  ('Cozinha Exemplo Mar', 'Boa Viagem', 'Rua Fictícia, 100', '{frutos_do_mar,nordestina}', 3, '{sem_gluten,pescetariano}', -8.1190, -34.9040),
  ('Sushi Teste', 'Casa Forte', 'Avenida Exemplo, 200', '{japonesa}', 3, '{sem_lactose}', -8.0350, -34.9180),
  ('Boteco Modelo', 'Recife Antigo', 'Rua de Teste, 300', '{petiscos,nordestina}', 2, '{}', -8.0630, -34.8710),
  ('Trattoria Demo', 'Graças', 'Rua Simulada, 400', '{italiana,pizza}', 2, '{vegetariano}', -8.0480, -34.8990),
  ('Café Protótipo', 'Espinheiro', 'Rua Amostra, 500', '{cafe_doces}', 1, '{vegano,vegetariano,sem_lactose,sem_acucar}', -8.0440, -34.8920),
  ('Verde Fictício', 'Madalena', 'Rua Hipotética, 600', '{vegana,vegetariana}', 2, '{vegano,vegetariano,sem_gluten,alergia_castanhas}', -8.0560, -34.9100);

-- Horário de funcionamento (Marco 4). weekday: 0 = domingo … 6 = sábado, horário de Recife.
-- Almoço e jantar com pequenas variações; o Café Protótipo abre de manhã e à tarde.
insert into public.restaurant_hours (restaurant_id, weekday, opens, closes)
select r.id, d, h.opens, h.closes
from public.restaurants r
join (values
  ('Cozinha Exemplo Mar', time '11:30', time '15:00'), ('Cozinha Exemplo Mar', time '18:00', time '23:00'),
  ('Sushi Teste', time '12:00', time '15:00'), ('Sushi Teste', time '18:30', time '23:30'),
  ('Boteco Modelo', time '11:30', time '15:30'), ('Boteco Modelo', time '17:00', time '23:30'),
  ('Trattoria Demo', time '11:30', time '15:00'), ('Trattoria Demo', time '18:00', time '23:00'),
  ('Café Protótipo', time '08:00', time '12:00'), ('Café Protótipo', time '14:00', time '20:00'),
  ('Verde Fictício', time '11:00', time '15:00'), ('Verde Fictício', time '18:00', time '22:00')
) as h (name, opens, closes) on h.name = r.name
cross join generate_series(0, 6) as d
-- Trattoria fecha às segundas; Sushi não abre no almoço de domingo
where not (r.name = 'Trattoria Demo' and d = 1)
  and not (r.name = 'Sushi Teste' and d = 0 and h.opens = time '12:00');

-- Operador fictício, SÓ para o ambiente local (login por código de 6 dígitos no Mailpit; sem senha).
-- Vinculado ao 'Cozinha Exemplo Mar'. Ver docs/DEVELOPMENT.md.
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
) values (
  '00000000-0000-0000-0000-000000000000', '0d000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated',
  'operador@exemplo.test', '', now(),
  '{"provider":"email","providers":["email"]}', '{}', now(), now(),
  '', '', '', ''
);
insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
values (
  gen_random_uuid(), '0d000000-0000-4000-8000-000000000001', '0d000000-0000-4000-8000-000000000001',
  '{"sub":"0d000000-0000-4000-8000-000000000001","email":"operador@exemplo.test","email_verified":true}',
  'email', now(), now(), now()
);
-- o perfil é criado pelo gatilho on_auth_user_created
update public.profiles
  set platform_role = 'restaurant_operator', status = 'active', display_name = 'Operador Exemplo'
  where id = '0d000000-0000-4000-8000-000000000001';
insert into public.restaurant_members (restaurant_id, user_id, role)
select id, '0d000000-0000-4000-8000-000000000001', 'dono' from public.restaurants where name = 'Cozinha Exemplo Mar';

-- Admin fictício, SÓ para o ambiente local (Marco 5; mesmo login por código no Mailpit; sem senha).
-- Fora do local não há seed; criar o primeiro admin no hospedado é OPEN QUESTION (M6). Ver docs/DEVELOPMENT.md.
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
) values (
  '00000000-0000-0000-0000-000000000000', '0a000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated',
  'admin@exemplo.test', '', now(),
  '{"provider":"email","providers":["email"]}', '{}', now(), now(),
  '', '', '', ''
);
insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
values (
  gen_random_uuid(), '0a000000-0000-4000-8000-000000000001', '0a000000-0000-4000-8000-000000000001',
  '{"sub":"0a000000-0000-4000-8000-000000000001","email":"admin@exemplo.test","email_verified":true}',
  'email', now(), now(), now()
);
-- o perfil é criado pelo gatilho on_auth_user_created
update public.profiles
  set platform_role = 'admin', status = 'active', display_name = 'Admin Exemplo'
  where id = '0a000000-0000-4000-8000-000000000001';

-- Cardápio fictício (Marco 8-A): itens 100% sintéticos, sem foto. Preço em centavos.
insert into public.menu_categories (restaurant_id, name, position)
select r.id, c.name, c.position
from public.restaurants r
join (values
  ('Cozinha Exemplo Mar', 'Entradas', 0), ('Cozinha Exemplo Mar', 'Pratos principais', 1),
  ('Cozinha Exemplo Mar', 'Sobremesas', 2),
  ('Sushi Teste', 'Combinados', 0), ('Sushi Teste', 'Quentes', 1),
  ('Boteco Modelo', 'Petiscos', 0),
  ('Trattoria Demo', 'Massas', 0), ('Trattoria Demo', 'Pizzas', 1),
  ('Café Protótipo', 'Cafés', 0), ('Café Protótipo', 'Doces', 1),
  ('Verde Fictício', 'Pratos', 0)
) as c (restaurant, name, position) on c.restaurant = r.name;

insert into public.menu_items (restaurant_id, category_id, name, description, price_cents, is_available, position)
select c.restaurant_id, c.id, i.name, i.description, i.price_cents, i.available, i.position
from public.menu_categories c
join public.restaurants r on r.id = c.restaurant_id
join (values
  ('Cozinha Exemplo Mar', 'Entradas', 'Casquinha de teste', 'Entrada fictícia para o ambiente local', 3200, true, 0),
  ('Cozinha Exemplo Mar', 'Pratos principais', 'Moqueca exemplo', 'Peixe e camarão (prato fictício), serve 2', 14900, true, 0),
  ('Cozinha Exemplo Mar', 'Pratos principais', 'Baião de teste', 'Arroz, feijão verde e queijo coalho', 6900, true, 1),
  ('Cozinha Exemplo Mar', 'Sobremesas', 'Cartola modelo', 'Banana, queijo e canela', 2400, true, 0),
  ('Cozinha Exemplo Mar', 'Sobremesas', 'Bolo de rolo demo', 'Fatia (item esgotado de exemplo)', 1800, false, 1),
  ('Sushi Teste', 'Combinados', 'Combinado fictício 20 peças', 'Peças variadas', 8900, true, 0),
  ('Sushi Teste', 'Quentes', 'Yakissoba de legumes', 'Sem carne', 5400, true, 0),
  ('Boteco Modelo', 'Petiscos', 'Macaxeira frita', 'Porção', 2900, true, 0),
  ('Boteco Modelo', 'Petiscos', 'Dadinho de tapioca', 'Com molho de pimenta', 3100, true, 1),
  ('Trattoria Demo', 'Massas', 'Espaguete ao sugo', 'Molho de tomate e manjericão', 5800, true, 0),
  ('Trattoria Demo', 'Pizzas', 'Pizza margherita demo', 'Média, 6 fatias', 6400, true, 0),
  ('Café Protótipo', 'Cafés', 'Café coado', 'Xícara', 900, true, 0),
  ('Café Protótipo', 'Doces', 'Bolo vegano de cenoura', 'Fatia', 1400, true, 0),
  ('Verde Fictício', 'Pratos', 'Bowl verde', 'Grãos, folhas e legumes assados', 4800, true, 0)
) as i (restaurant, category, name, description, price_cents, available, position)
  on i.restaurant = r.name and i.category = c.name;

insert into public.menu_item_tags (item_id, tag_key)
select i.id, t.tag
from public.menu_items i
join (values
  ('Casquinha de teste', 'sem_gluten'), ('Moqueca exemplo', 'sem_gluten'), ('Moqueca exemplo', 'para_compartilhar'),
  ('Baião de teste', 'vegetariano'), ('Cartola modelo', 'vegetariano'),
  ('Yakissoba de legumes', 'vegetariano'), ('Yakissoba de legumes', 'sem_lactose'),
  ('Macaxeira frita', 'vegano'), ('Macaxeira frita', 'sem_gluten'), ('Macaxeira frita', 'para_compartilhar'),
  ('Dadinho de tapioca', 'apimentado'), ('Espaguete ao sugo', 'vegetariano'),
  ('Pizza margherita demo', 'vegetariano'), ('Café coado', 'vegano'),
  ('Bolo vegano de cenoura', 'vegano'), ('Bolo vegano de cenoura', 'sem_lactose'),
  ('Bowl verde', 'vegano'), ('Bowl verde', 'sem_gluten'), ('Bowl verde', 'sem_lactose')
) as t (item, tag) on t.item = i.name;

-- ---------------------------------------------------------------------------------------------------------------
-- Perfis de demonstração do app (M12-A, D-35) — SÓ para o ambiente local; pessoas 100% fictícias.
-- Nomes, bios e respostas inventados; sem fotos: o app mostra o prato ilustrado da marca (gerado, não fotográfico).
-- Nunca use foto de pessoa real. Login como em docs/DEVELOPMENT.md (código de 6 dígitos no Mailpit; sem senha).
-- E-mails no domínio reservado .test (RFC 6761). Este bloco aprova as bios direto (sem fila de moderação):
-- NUNCA rode este seed fora do banco local.
-- ---------------------------------------------------------------------------------------------------------------
create temp table demo_people (
  id uuid, email text, nome text, nascimento date, genero public.gender, busca public.gender[], bairro text,
  lat numeric, lng numeric, bio text, cozinhas text[], estilos text[], precos smallint[], intencao text, profissao text, filhos text
);
insert into demo_people values
  ('de000000-0000-4000-8000-000000000001', 'demo.marina@exemplo.test', 'Marina', '1997-03-14', 'mulher', '{homem}',
   'Graças', -8.05, -34.90,
   'Arquiteta, viciada em feira de domingo e em descobrir o melhor caldinho de cada bairro.',
   '{nordestina,frutos_do_mar,japonesa,cafe_doces}', '{boteco,brunch}', '{1,2}', 'namoro_serio', 'Arquiteta', 'quero'),
  ('de000000-0000-4000-8000-000000000002', 'demo.rafael@exemplo.test', 'Rafael', '1994-08-02', 'homem', '{mulher}',
   'Boa Viagem', -8.12, -34.90,
   'Cozinho moqueca para os amigos todo mês. Procuro alguém para dividir a mesa e a conta da sobremesa.',
   '{frutos_do_mar,nordestina,italiana,petiscos}', '{jantar_romantico,boteco}', '{3}', 'namoro_serio', 'Engenheiro civil',
   'tenho_quero_mais'),
  ('de000000-0000-4000-8000-000000000003', 'demo.julia@exemplo.test', 'Júlia', '1999-11-21', 'mulher', '{homem,mulher}',
   'Espinheiro', -8.04, -34.89,
   'Professora de música. Sou do time do café coado e do bolo de rolo na padaria da esquina.',
   '{cafe_doces,vegetariana,arabe,japonesa}', '{cafe,brunch}', '{1}', 'ainda_descobrindo', 'Professora',
   'talvez_futuro'),
  ('de000000-0000-4000-8000-000000000004', 'demo.thiago@exemplo.test', 'Thiago', '1996-05-09', 'homem', '{mulher}',
   'Recife Antigo', -8.06, -34.87,
   'Designer e ciclista. Meu programa favorito é happy hour no Recife Antigo depois do pôr do sol.',
   '{petiscos,hamburguer,japonesa,mexicana}', '{happy_hour,boteco}', '{2,3}', 'casual', 'Designer', 'nao_quero'),
  ('de000000-0000-4000-8000-000000000005', 'demo.bianca@exemplo.test', 'Bianca', '1993-01-27', 'mulher', '{homem}',
   'Casa Forte', -8.03, -34.92,
   'Nutricionista que não dispensa uma tapioca de queijo coalho. Gosto de restaurante pequeno e conversa longa.',
   '{nordestina,vegetariana,portuguesa,peruana}', '{jantar_romantico,experiencia_gastronomica}', '{3,4}', 'namoro_serio',
   'Nutricionista', 'tenho_nao_quero_mais'),
  ('de000000-0000-4000-8000-000000000006', 'demo.caio@exemplo.test', 'Caio', '1998-07-30', 'homem', '{homem}',
   'Madalena', -8.06, -34.91,
   'Jornalista, curioso por comida de rua. Topo atravessar a cidade por um acarajé bem feito.',
   '{nordestina,chinesa,petiscos,vegana}', '{almoco,boteco}', '{1,2}', 'ainda_descobrindo', 'Jornalista',
   'prefiro_nao_dizer');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
)
select '00000000-0000-0000-0000-000000000000', d.id, 'authenticated', 'authenticated', d.email, '', now(),
  '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''
from demo_people d;
insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), d.id, d.id::text,
  jsonb_build_object('sub', d.id::text, 'email', d.email, 'email_verified', true), 'email', now(), now(), now()
from demo_people d;

-- o perfil é criado pelo gatilho on_auth_user_created; aqui só completa o onboarding
insert into public.consents (profile_id, type, version)
select d.id, c.type::public.consent_type, 'v0-rascunho'
from demo_people d cross join (values ('termos'), ('privacidade'), ('genero_preferencia')) as c (type);
update public.profile_private pp
  set birth_date = d.nascimento, gender = d.genero, seeking = d.busca, neighborhood = d.bairro, radius_km = 20,
      lat_rounded = d.lat, lng_rounded = d.lng
  from demo_people d where pp.profile_id = d.id;
insert into public.food_profiles (profile_id, cuisines, outing_styles, price_ranges, relationship_intent)
select d.id, d.cozinhas, d.estilos, d.precos, d.intencao::public.relationship_intent from demo_people d;
insert into public.availability (profile_id, weekday, period)
select d.id, s.weekday, s.period::public.day_period
from demo_people d cross join (values (5, 'noite'), (6, 'tarde'), (0, 'manha')) as s (weekday, period);
insert into public.profile_details (profile_id, profession, drinking, exercise, children_plans)
select d.id, d.profissao, 'as_vezes', 'frequente', d.filhos from demo_people d;
update public.profiles p
  set status = 'active', display_name = d.nome, bio = d.bio, last_active_at = now()
  from demo_people d where p.id = d.id;
-- seed roda como postgres: a bio dos perfis de demonstração já nasce aprovada
update public.profiles p set bio_hidden_at = null from demo_people d where p.id = d.id;
delete from private.bio_moderation where profile_id in (select id from demo_people);

insert into public.profile_prompt_answers (profile_id, prompt_key, position, kind, answer_text)
select d.id, a.prompt_key, a.position, 'texto', a.answer
from demo_people d
join (values
  ('Marina', 'comida_rua', 1, 'Caldinho de feijão com queijo coalho, de pé no balcão.'),
  ('Marina', 'cafe_domingo', 2, 'Cuscuz com ovo, café passado e o jornal do bairro.'),
  ('Rafael', 'cozinho_bem', 1, 'Moqueca de peixe com pirão. A receita é da minha avó.'),
  ('Rafael', 'dividir_sobremesa', 2, 'Cartola, sem discussão.'),
  ('Júlia', 'doce_ou_salgado', 1, 'Doce. Bolo de rolo resolve qualquer tarde.'),
  ('Júlia', 'proximo_restaurante', 2, 'Um árabe pequeno que abriu perto da praça.'),
  ('Thiago', 'pedido_bar_esquina', 1, 'Dadinho de tapioca e uma conversa sem pressa.'),
  ('Thiago', 'encontro_bom', 2, 'Começa com petisco no Recife Antigo e termina com sorvete na beira do rio.'),
  ('Bianca', 'lugar_impressionar', 1, 'Um bistrô escondido em Casa Forte com mesa no quintal.'),
  ('Bianca', 'receita_familia', 2, 'O bolo de macaxeira da minha tia.'),
  ('Caio', 'atravesso_cidade', 1, 'Acarajé com vatapá caprichado.'),
  ('Caio', 'mais_diferente_provei', 2, 'Sorvete de tapioca com coco queimado.')
) as a (nome, prompt_key, position, answer) on a.nome = d.nome;
drop table demo_people;
