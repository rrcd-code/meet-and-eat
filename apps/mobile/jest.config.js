module.exports = {
  preset: 'jest-expo',
  // telas com vários toques assíncronos passam de 5 s no runner do CI
  testTimeout: 15000,
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/src/$1' },
};
