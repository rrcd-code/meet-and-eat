# ADR-007 — Mapas, geolocalização e privacidade
Estado: APROVADO (usuário, 2026-12-11)

## Opções
1. Sem SDK de mapas no MVP: usuário escolhe bairro ou permite localização aproximada; distância calculada no servidor; endereço do restaurante abre o app de mapas do celular.
2. Google Maps SDK com mapa dentro do app (chave de API, cobrança por uso acima da cota, dados enviados ao Google).

## Decisão proposta
Opção 1. Localização armazenada arredondada (~1 km), sem histórico; cliente recebe só distância arredondada ("a 3 km"); nunca coordenadas de outro usuário.

## Consequências
+ Sem custo nem chave de API; menor risco de exposição de rotina (trilateração).
− Sem mapa visual no app (avaliar depois do beta).
