# Avisos de terceiros

Componentes de terceiros **distribuídos dentro do app Android** (vão no APK/AAB) e os avisos que as licenças exigem. O app mostra o mesmo texto em **Perfil → Licenças** (`apps/mobile/src/app/licenses.tsx`).

## Fontes da marca (SIL Open Font License 1.1)

| Fonte | Aviso de copyright | Pacote |
| --- | --- | --- |
| Bricolage Grotesque | Copyright 2022 The Bricolage Grotesque Project Authors (https://github.com/ateliertriay/bricolage) | `@expo-google-fonts/bricolage-grotesque` |
| Plus Jakarta Sans | Copyright 2020 The Plus Jakarta Sans Project Authors (https://github.com/tokotype/PlusJakartaSans) | `@expo-google-fonts/plus-jakarta-sans` |

Texto integral da OFL-1.1, com os dois avisos: [`apps/mobile/assets/fonts/OFL.txt`](apps/mobile/assets/fonts/OFL.txt). Cópia usada pelo app: `apps/mobile/src/lib/licenses.ts` (o teste `licenses.test.tsx` garante que é igual).

## Ícones (MIT)

O app importa só `@expo/vector-icons/Ionicons` (subcaminho, GK60-4), então só a fonte `Ionicons.ttf` vai no APK. O teste `licenses.test.tsx` falha se algum arquivo de `apps/mobile/src` voltar a importar a raiz `@expo/vector-icons`, que levaria as 19 famílias de ícones (algumas com outras licenças: Apache-2.0, OFL-1.1, CC BY-SA 4.0).

| Componente | Aviso de copyright | Licença | Pacote |
| --- | --- | --- | --- |
| Ionicons (fonte) | Copyright (c) 2015-present Ionic (https://ionic.io/) | MIT | `@expo/vector-icons` |
| @expo/vector-icons / react-native-vector-icons | Copyright (c) 2015 Joel Arvidsson; Copyright (c) 2020 650 Industries | MIT | `@expo/vector-icons` |

Texto integral: `apps/mobile/src/lib/licenses.ts` (`ICON_LICENSE_TEXT`; o teste confere que contém o `LICENSE` do pacote). Ao usar outra família de ícones, importe pelo subcaminho dela, confira a licença e atualize esta seção e a tela.

## Fora do app

- `@resvg/resvg-js` (MPL-2.0) é só ferramenta de desenvolvimento (`scripts/brand-assets.mjs`, devDependency da raiz). Não é distribuído.
- As demais dependências npm trazem as próprias licenças nos pacotes. Revisar a lista completa antes da loja faz parte do checklist jurídico do M6/M10.
