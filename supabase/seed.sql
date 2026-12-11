-- Seed local (dados 100% sintéticos e fictícios — não são restaurantes reais).
-- Coordenadas aproximadas dos bairros, só para testar distância.
insert into public.restaurants (name, neighborhood, address, cuisines, price_range, dietary_options, lat, lng) values
  ('Cozinha Exemplo Mar', 'Boa Viagem', 'Rua Fictícia, 100', '{frutos_do_mar,nordestina}', 3, '{sem_gluten}', -8.1190, -34.9040),
  ('Sushi Teste', 'Casa Forte', 'Avenida Exemplo, 200', '{japonesa}', 3, '{sem_lactose}', -8.0350, -34.9180),
  ('Boteco Modelo', 'Recife Antigo', 'Rua de Teste, 300', '{petiscos,nordestina}', 2, '{}', -8.0630, -34.8710),
  ('Trattoria Demo', 'Graças', 'Rua Simulada, 400', '{italiana,pizza}', 2, '{vegetariano}', -8.0480, -34.8990),
  ('Café Protótipo', 'Espinheiro', 'Rua Amostra, 500', '{cafe_doces}', 1, '{vegano,vegetariano,sem_lactose}', -8.0440, -34.8920),
  ('Verde Fictício', 'Madalena', 'Rua Hipotética, 600', '{vegana,vegetariana}', 2, '{vegano,vegetariano,sem_gluten}', -8.0560, -34.9100);
