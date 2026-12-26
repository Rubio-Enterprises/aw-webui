// Tests can be added in the aw-webui/test folder
// File names that end with .test.ts will be run in the jsdom testEnvironment
// File names that end with .test.node.ts will be run in the node testEnvironment

// Packages that ship ES modules only. babel-jest compiles them to CommonJS.
const esmPackages = [
  'bootstrap-vue-next',
  '@vueuse',
  'ohash',
  'color',
  'color-convert',
  'color-name',
  'color-string',
  'nostics',
  '@unicode/unicode-13\\.0\\.0',
];
const transformIgnorePatterns = [`/node_modules/(?!(${esmPackages.join('|')})/)`];

// Pug templates are fragments: the html doctype keeps attributes like `checked` as written
const globals = { 'vue-jest': { pug: { doctype: 'html' } } };

module.exports = {
  // CPU-derived defaults overcommit memory in containers on high-core hosts.
  // Keep a bounded default; developers can still override it with --maxWorkers.
  maxWorkers: 2,
  collectCoverage: true,
  collectCoverageFrom: ['src/**/*.{js,ts}'],
  projects: [
    {
      displayName: 'jsdom',
      globals,
      testEnvironment: 'jsdom',
      // jsdom resolves the "browser" export condition, which gives Vue's ES module build
      testEnvironmentOptions: { customExportConditions: ['node', 'node-addons'] },
      setupFilesAfterEnv: ['<rootDir>/test/jest-setup.js'],
      transform: {
        '^.+\\.m?js$': 'babel-jest',
        '^.+\\.ts$': 'ts-jest',
        '^.+\\.vue$': '<rootDir>/test/helpers/vueTransform.cjs',
      },
      transformIgnorePatterns,
      testMatch: ['**/test/**/*.test.{js,ts}?(x)'],
      moduleNameMapper: {
        '^~/(.+)$': '<rootDir>/src/$1',
        '\\.(css|scss)$': '<rootDir>/test/helpers/styleStub.js',
        '^d3$': '<rootDir>/node_modules/d3/dist/d3.min.js',
        // The d3 bundle already installs selection.transition()
        '^d3-transition$': '<rootDir>/node_modules/d3/dist/d3.min.js',
      },
      moduleFileExtensions: ['js', 'mjs', 'ts', 'vue', 'json'],
      modulePathIgnorePatterns: ['test/e2e/screenshot.test.ts'], // Don't run this file in npm test
    },
    {
      displayName: 'node',
      globals,
      preset: 'ts-jest',
      testEnvironment: 'node',
      testMatch: ['**/test/**/*.test.node.{js,ts}?(x)'],
      transform: {
        '^.+\\.m?js$': 'babel-jest',
        '^.+\\.ts$': 'ts-jest',
        '^.+\\.vue$': '<rootDir>/test/helpers/vueTransform.cjs',
      },
      transformIgnorePatterns,
      moduleNameMapper: {
        '^~/(.+)$': '<rootDir>/src/$1',
        '\\.(css|scss)$': '<rootDir>/test/helpers/styleStub.js',
        '^d3$': '<rootDir>/node_modules/d3/dist/d3.min',
        '^d3-transition$': '<rootDir>/node_modules/d3/dist/d3.min',
      },
    },
  ],
};
