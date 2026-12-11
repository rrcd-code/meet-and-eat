-- Seed local (dados 100% sintéticos e fictícios — não são restaurantes reais).
insert into public.restaurants (name, neighborhood, address, cuisines, price_range, dietary_options) values
  ('Cozinha Exemplo Mar', 'Boa Viagem', 'Rua Fictícia, 100', '{frutos_do_mar,nordestina}', 3, '{sem_gluten}'),
  ('Sushi Teste', 'Casa Forte', 'Avenida Exemplo, 200', '{japonesa}', 3, '{sem_lactose}'),
  ('Boteco Modelo', 'Recife Antigo', 'Rua de Teste, 300', '{petiscos,nordestina}', 2, '{}'),
  ('Trattoria Demo', 'Graças', 'Rua Simulada, 400', '{italiana,pizza}', 2, '{vegetariano}'),
  ('Café Protótipo', 'Espinheiro', 'Rua Amostra, 500', '{cafe_doces}', 1, '{vegano,vegetariano,sem_lactose}'),
  ('Verde Fictício', 'Madalena', 'Rua Hipotética, 600', '{vegana,vegetariana}', 2, '{vegano,vegetariano,sem_gluten}');
