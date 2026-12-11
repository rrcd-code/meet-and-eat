# ADR-006 — Chat e notificações
Estado: APROVADO (usuário, 2026-12-11)

## Opções de chat
1. Supabase Realtime sobre a tabela `messages` (RLS limita aos dois participantes).
2. Serviço externo de chat (Stream, Sendbird) — pago e envia conversas a terceiros.

## Opções de push
1. Expo Notifications → Firebase Cloud Messaging (gratuito; exige projeto Firebase só para FCM).
2. Sem push no MVP (só in-app).

## Decisão proposta
Chat: opção 1. Push: opção 1, disparado por Edge Function em eventos reais (match, mensagem, proposta, reserva). Conteúdo da notificação sem texto da mensagem nem dados sensíveis ("Você tem uma nova mensagem").

## Consequências
− Criar projeto Firebase (gratuito) no M2 — **conta externa: pedir aprovação**.
