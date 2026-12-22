module.exports = {
  preset: 'jest-expo',
  // Reanimated 4 em Jest: resolver + setUpTests (guia oficial de testes).
  resolver: 'react-native-reanimated/jest/resolver',
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/src/$1' },
  // GK10-1: carrega os módulos de UI fora do corpo do 1º teste (ver jest/warmup.js).
  setupFiles: ['<rootDir>/jest/native-mocks.js'],
  setupFilesAfterEnv: ['<rootDir>/jest/reanimated-setup.js', '<rootDir>/jest/warmup.js'],
  // Metade dos núcleos: no runner do CI deixa folga de CPU em vez de saturá-lo.
  maxWorkers: '50%',
};
