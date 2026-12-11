# ADR-004 — PostgreSQL e isolamento por restaurante
Estado: APROVADO (usuário, 2026-12-11)

## Opções
1. Schema único, coluna `restaurant_id` nas tabelas do restaurante + Row Level Security.
2. Um schema por restaurante.
3. Um banco por restaurante.

## Decisão proposta
Opção 1. Piloto com 5–10 restaurantes; RLS garante isolamento no servidor; consultas cruzadas do admin continuam simples.

## Regras
- Toda tabela com dado de restaurante tem `restaurant_id NOT NULL` e RLS ativa.
- Acesso do operador derivado de `restaurant_members(user_id, restaurant_id, role)`.
- Testes automáticos de acesso cruzado (operador A tentando ler/alterar B) obrigatórios no CI.
- Extensão PostGIS para distância; coordenadas nunca expostas ao cliente.
