-- Seed local (dados 100% sintéticos e fictícios — não são restaurantes reais).
-- Coordenadas aproximadas dos bairros, só para testar distância.
insert into public.restaurants (name, neighborhood, address, cuisines, price_range, dietary_options, lat, lng) values
  ('Cozinha Exemplo Mar', 'Boa Viagem', 'Rua Fictícia, 100', '{frutos_do_mar,nordestina}', 3, '{sem_gluten}', -8.1190, -34.9040),
  ('Sushi Teste', 'Casa Forte', 'Avenida Exemplo, 200', '{japonesa}', 3, '{sem_lactose}', -8.0350, -34.9180),
  ('Boteco Modelo', 'Recife Antigo', 'Rua de Teste, 300', '{petiscos,nordestina}', 2, '{}', -8.0630, -34.8710),
  ('Trattoria Demo', 'Graças', 'Rua Simulada, 400', '{italiana,pizza}', 2, '{vegetariano}', -8.0480, -34.8990),
  ('Café Protótipo', 'Espinheiro', 'Rua Amostra, 500', '{cafe_doces}', 1, '{vegano,vegetariano,sem_lactose}', -8.0440, -34.8920),
  ('Verde Fictício', 'Madalena', 'Rua Hipotética, 600', '{vegana,vegetariana}', 2, '{vegano,vegetariano,sem_gluten}', -8.0560, -34.9100);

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
  'operador@exemplo.com', '', now(),
  '{"provider":"email","providers":["email"]}', '{}', now(), now(),
  '', '', '', ''
);
insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
values (
  gen_random_uuid(), '0d000000-0000-4000-8000-000000000001', '0d000000-0000-4000-8000-000000000001',
  '{"sub":"0d000000-0000-4000-8000-000000000001","email":"operador@exemplo.com","email_verified":true}',
  'email', now(), now(), now()
);
-- o perfil é criado pelo gatilho on_auth_user_created
update public.profiles
  set platform_role = 'restaurant_operator', status = 'active', display_name = 'Operador Exemplo'
  where id = '0d000000-0000-4000-8000-000000000001';
insert into public.restaurant_members (restaurant_id, user_id, role)
select id, '0d000000-0000-4000-8000-000000000001', 'operator' from public.restaurants where name = 'Cozinha Exemplo Mar';

-- Admin fictício, SÓ para o ambiente local (Marco 5; mesmo login por código no Mailpit; sem senha).
-- Fora do local não há seed; criar o primeiro admin no hospedado é OPEN QUESTION (M6). Ver docs/DEVELOPMENT.md.
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
) values (
  '00000000-0000-0000-0000-000000000000', '0a000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated',
  'admin@exemplo.com', '', now(),
  '{"provider":"email","providers":["email"]}', '{}', now(), now(),
  '', '', '', ''
);
insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
values (
  gen_random_uuid(), '0a000000-0000-4000-8000-000000000001', '0a000000-0000-4000-8000-000000000001',
  '{"sub":"0a000000-0000-4000-8000-000000000001","email":"admin@exemplo.com","email_verified":true}',
  'email', now(), now(), now()
);
-- o perfil é criado pelo gatilho on_auth_user_created
update public.profiles
  set platform_role = 'admin', status = 'active', display_name = 'Admin Exemplo'
  where id = '0a000000-0000-4000-8000-000000000001';
