/**
 * Pré-carrega (e, com cache frio, transpila) os módulos de UI usados pelas telas
 * ANTES do primeiro teste de cada suíte.
 *
 * Por quê (GK10-1): o índice do `react-native` exporta componentes por getters
 * preguiçosos, então o primeiro `render()` de cada arquivo disparava o `require`
 * — e, sem cache do Jest (sempre o caso no CI), a transpilação Babel de toda a
 * árvore do RN — dentro do corpo do 1º teste. Isso custava ~3 s com a máquina
 * livre e passava de 5 s com o runner disputado, estourando o timeout padrão.
 * Código de setup não conta para o timeout do teste; o custo continua existindo,
 * mas é medido onde pertence.
 */
const RN = require('react-native');

// Acessar o getter força o require do componente (e de suas dependências).
void [
  RN.View,
  RN.Text,
  RN.TextInput,
  RN.Pressable,
  RN.ScrollView,
  RN.FlatList,
  RN.ActivityIndicator,
  RN.KeyboardAvoidingView,
  RN.Image,
  RN.Alert,
  RN.StyleSheet,
  RN.Platform,
];
require('@testing-library/react-native');
