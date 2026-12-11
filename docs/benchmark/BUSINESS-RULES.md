# Regras de negócio derivadas do benchmark

Cada regra: descoberta → decisão → requisito → critério de aceite.

| ID | Descoberta | Decisão | Requisito | Critério de aceite |
|---|---|---|---|---|
| BR-01 | Match exige interesse recíproco (INFERÊNCIA) | ADOTAR | Match criado só com like mútuo | Nenhum match é criado por uma interação unilateral |
| BR-02 | Likes repetidos não documentados (DESCONHECIDO) | Regra própria | Um par tem no máximo uma interação ativa por direção | Curtir duas vezes não cria dois registros; match nunca duplica |
| BR-03 | Bloqueio esconde os dois lados, sem aviso (FATO) | ADOTAR | Bloqueio remove o perfil da descoberta, desfaz o match e fecha o chat nos dois lados | Após bloquear, nenhum dos dois vê o outro em descoberta, matches ou chat; o bloqueado não é notificado |
| BR-04 | Denúncia pré, pós-match e offline (FATO) | ADOTAR | Denúncia disponível no card, no chat e após encontro, com categoria "aconteceu no encontro" | Denúncia gera registro para moderação; o denunciado não é avisado |
| BR-05 | Perfis inativos são evitados (FATO) | ADAPTAR | Usuário sem atividade há 30 dias sai da descoberta até voltar | Perfil inativo não aparece; volta ao abrir o app |
| BR-06 | Rewind pago (FATO) | ADAPTAR | Desfazer a última ação de passar, grátis, uma vez por card | Desfazer restaura o card; não desfaz um match já criado |
| BR-07 | Algoritmo não rastreia religião/etnia (FATO) | ADOTAR | Score não usa religião, etnia nem restrições alimentares | Mudar restrições não altera o score entre duas pessoas |
| BR-08 | Platinum permite mensagem antes do match (FATO) | NÃO ADOTAR | Chat só após match | Nenhuma mensagem pode ser enviada sem match ativo |
| BR-09 | Boost/visibilidade paga (FATO) | FUTURO | — | — |
| BR-10 | Compartilhar encontro (Share My Date) (FATO) | FUTURO | Compartilhar com contato de confiança | Pós-MVP (Pitch v3) |
