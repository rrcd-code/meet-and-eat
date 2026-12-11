# Benchmark Tinder — Análise de funcionamento

Data: 2026-12-11 · Fonte do método: Seção 16 do prompt do projeto · Protocolo: `docs/PRODUCT/TINDER-BENCHMARK-PROTOCOL.md`
Etiquetas: **FATO PÚBLICO** (fonte oficial) · **OBSERVAÇÃO** (teste legítimo — nenhum realizado ainda) · **INFERÊNCIA** · **DESCONHECIDO**

> Limite: nenhuma conta foi usada, nenhum app foi inspecionado. Todo item vem de páginas públicas do Tinder/Match Group. Itens de OBSERVAÇÃO ficam pendentes de teste manual com conta própria do usuário.

## A. Onboarding
- FATO PÚBLICO: o app é gratuito na Google Play e App Store, com versão web.
- FATO PÚBLICO: o próprio Tinder diz que pede pouca informação ao usuário para recomendar perfis ("Powering Tinder").
- INFERÊNCIA: cadastro curto e perfil completado depois reduz abandono.
- OBSERVAÇÃO pendente: ordem das telas, momento dos pedidos de permissão (localização, notificações, fotos).

## B. Perfil
- FATO PÚBLICO: perfil inclui fotos, interesses e descrições de estilo de vida; quanto mais completo, melhor a recomendação.
- FATO PÚBLICO: o usuário escolhe se mostra identidade de gênero e orientação no perfil.
- FATO PÚBLICO: verificação de foto gera selo azul; há verificação por vídeo-selfie e, em alguns mercados, verificação de identidade opcional.

## C. Discovery
- FATO PÚBLICO: sinais declarados: localização, gênero, idade, preferências de distância e de gênero, interesses, estilo de vida, Likes e Nopes do usuário e da região, pistas anonimizadas das fotos.
- FATO PÚBLICO: atividade — e atividade simultânea — é o fator mais importante; perfis inativos são evitados.
- FATO PÚBLICO: o Elo Score não é mais usado; o sistema é dinâmico.
- FATO PÚBLICO: o algoritmo declara não rastrear religião, etnia ou status social.
- FATO PÚBLICO: recomendações com IA ("AI-powered matching", "Chemistry") existem em mercados selecionados, são opcionais e podem usar fotos da galeria com opt-in.
- DESCONHECIDO: pesos, ordenação e regras internas de exposição.

## D. Likes, Nopes e Matches
- FATO PÚBLICO: Like (direita) e Nope (esquerda); "match perdido" = dar Nope em quem tinha dado Like.
- INFERÊNCIA (consenso do mercado; a página oficial não detalha): match só existe com Like recíproco.
- FATO PÚBLICO: Rewind (desfazer) é recurso pago.
- DESCONHECIDO: tratamento de likes repetidos e frequência de reexibição.

## E. Chat
- FATO PÚBLICO: conversa após o match; Platinum permite mensagem antes do match.
- FATO PÚBLICO (Match Group, "Our Approach to Safety", https://mtch.com/?p=387, acesso 2026-12-11): usuários que receberam o aviso "Are You Sure?" mudaram o comportamento em 17% das vezes, editando ou apagando a mensagem.
- FATO PÚBLICO: unmatch encerra a conexão.

## F. Retenção e engajamento
- FATO PÚBLICO: atividade aumenta a visibilidade — incentivo direto a voltar ao app.
- FATO PÚBLICO: Boost dá visibilidade temporária; "Top Picks" diários no Gold.
- INFERÊNCIA: notificações de likes recebidos e de matches pendentes são o principal gatilho de retorno.

## G. Monetização
- FATO PÚBLICO: freemium com três assinaturas: Plus, Gold e Platinum (cumulativas). Gold mostra quem curtiu você e Top Picks; Platinum permite mensagem antes do match e prioriza seus likes.
- FATO PÚBLICO: o Tinder testa pacotes e preços por mercado.

## H. Segurança e confiança
- FATO PÚBLICO: Safety Center no app; bloquear perfil (o bloqueado não é avisado); bloquear contatos da agenda (opt-in); denúncia antes e depois do match; denúncia de algo ocorrido fora do app ou presencialmente; Share My Date; Face Check; verificação de foto.
- FATO PÚBLICO (Match Group): revisão manual de perfis e denúncias suspeitos; violações graves compartilhadas entre marcas do grupo.
- FATO PÚBLICO: dicas de primeiro encontro: conversar antes, controlar o próprio transporte, sair a qualquer momento.

## I. Experiência
- OBSERVAÇÃO pendente: hierarquia visual, microinterações, estados vazios/erro, acessibilidade.
- Regra do projeto: não reproduzir identidade visual, textos ou telas do Tinder.

## Fontes (acesso em 2026-12-11)
- Tinder Help — "Powering Tinder® — The Method Behind Our Matching" — https://www.help.tinder.com/hc/en-us/articles/7606685697037
- Tinder Help — "AI-powered matching" (https://www.help.tinder.com/hc/en-us/articles/34723594883213); "Chemistry" (https://www.help.tinder.com/hc/en-us/articles/42908926408333)
- Tinder FAQ — https://tinder.com/faq
- Safety Features — https://policies.tinder.com/community-resources/safety-features ; Safety Tips — https://tinder.com/safety-tips/ ; Reporting offline — https://www.help.tinder.com/hc/en-us/articles/115003822023
- Tinder Help — "Tinder subscriptions" — https://www.help.tinder.com/hc/en-us/articles/115004487406
- Match Group — Our Approach to Safety — https://mtch.com/?p=387
