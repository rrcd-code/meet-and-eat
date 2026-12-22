/**
 * Setup oficial das libs nativas de gesto/animação (UX-2), conforme os guias de teste da
 * Software Mansion: o Jest não tem o runtime de worklets nem o módulo nativo do gesture-handler.
 * O resolver do Reanimated fica em jest.config.js.
 */
require('react-native-gesture-handler/jestSetup');

jest.mock('react-native-worklets', () => require('react-native-worklets/src/mock'));
