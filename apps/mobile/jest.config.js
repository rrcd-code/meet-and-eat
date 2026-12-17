module.exports = {
  preset: 'jest-expo',
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/src/$1' },
  // GK10-1: carrega os módulos de UI fora do corpo do 1º teste (ver jest/warmup.js).
  setupFilesAfterEnv: ['<rootDir>/jest/warmup.js'],
  // Metade dos núcleos: no runner do CI deixa folga de CPU em vez de saturá-lo.
  maxWorkers: '50%',
};
