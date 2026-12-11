# ADR-008 — Upload e armazenamento de imagens
Estado: APROVADO (usuário, 2026-12-11)

## Opções
1. Supabase Storage, bucket privado, URLs assinadas de curta duração.
2. Cloudinary/S3 separado.

## Decisão proposta
Opção 1. No app: redimensionar (máx. 1080 px) e **remover metadados EXIF (inclusive GPS)** antes do envio; até 6 fotos; formatos JPEG/PNG/WebP; limite de tamanho verificado também no servidor. Fotos de usuário bloqueado ou excluído deixam de ser servidas.

## Consequências
− Plano Free tem 1 GB de arquivos: suficiente para desenvolvimento; monitorar no beta.
− Moderação de imagens é manual no MVP (denúncia).
