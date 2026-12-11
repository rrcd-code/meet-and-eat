# ADR-001 — Framework do app mobile
Estado: APROVADO (usuário, 2026-12-11) · Data: 2026-12-11 · Restrição: D-01 / ADR-000 no índice (somente Android agora, iOS depois)

## Opções
| Critério | React Native + Expo + TypeScript | Kotlin + Jetpack Compose | Flutter (Dart) |
|---|---|---|---|
| iOS depois sem reescrever | Sim | Não (reescrever ou KMP) | Sim |
| Mesma linguagem do painel web e do backend | Sim (TS) | Não | Não |
| Ambiente já instalado no PC do usuário | Expo, Android SDK, Maestro | Android Studio | Não |
| Curva para quem está aprendendo programação | Média | Alta | Média |
| Acesso a recursos nativos do MVP (câmera/galeria, localização, push) | Sim, via módulos Expo | Total | Sim |
| Custo | Gratuito (open source) | Gratuito | Gratuito |

## Decisão proposta
React Native + Expo (SDK estável mais recente no início do M2) + TypeScript estrito, Expo Router para navegação, TanStack Query para dados do servidor e Zustand para estado local.

## Consequências
+ Um código para Android agora e iOS depois; TS em todo o projeto.
− Desempenho de animações complexas inferior ao nativo (irrelevante no MVP).
− Builds de release Android podem ser locais (grátis) ou na nuvem EAS (limite gratuito mensal).
