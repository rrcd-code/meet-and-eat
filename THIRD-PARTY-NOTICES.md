# Avisos de terceiros

Componentes de terceiros **distribuídos dentro do app Android** (vão no APK/AAB) e os avisos que as licenças exigem. O app mostra o mesmo texto em **Perfil → Licenças** (`apps/mobile/src/app/licenses.tsx`).

## Fontes da marca (SIL Open Font License 1.1)

| Fonte | Aviso de copyright | Pacote |
| --- | --- | --- |
| Bricolage Grotesque | Copyright 2022 The Bricolage Grotesque Project Authors (https://github.com/ateliertriay/bricolage) | `@expo-google-fonts/bricolage-grotesque` |
| Plus Jakarta Sans | Copyright 2020 The Plus Jakarta Sans Project Authors (https://github.com/tokotype/PlusJakartaSans) | `@expo-google-fonts/plus-jakarta-sans` |

Texto integral da OFL-1.1, com os dois avisos: [`apps/mobile/assets/fonts/OFL.txt`](apps/mobile/assets/fonts/OFL.txt). Cópia usada pelo app: `apps/mobile/src/lib/licenses.ts` (o teste `licenses.test.tsx` garante que é igual).

## Fora do app

- `@resvg/resvg-js` (MPL-2.0) é só ferramenta de desenvolvimento (`scripts/brand-assets.mjs`, devDependency da raiz). Não é distribuído.
- As demais dependências npm trazem as próprias licenças nos pacotes. Revisar a lista completa antes da loja faz parte do checklist jurídico do M6/M10.
