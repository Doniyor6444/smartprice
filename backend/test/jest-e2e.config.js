module.exports = {
  rootDir: '.',
  testRegex: '.*\\.e2e-spec\\.ts$',
  transform: { '^.+\\.ts$': ['ts-jest', { tsconfig: '<rootDir>/../tsconfig.json', diagnostics: { ignoreCodes: [151001] } }] },
  testEnvironment: 'node',
  globalSetup: '<rootDir>/global-setup.js',
  setupFiles: ['<rootDir>/setup-env.js'],
  testTimeout: 30000,
};
