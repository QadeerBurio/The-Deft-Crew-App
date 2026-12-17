// https://docs.expo.dev/guides/using-eslint/
// The ESLint flat config only. (Two Babel configs used to follow in this file; the last
// module.exports won, so ESLint got a Babel config and couldn't run. Babel never read this file:
// it uses babel-preset-expo by default, which adds the Reanimated plugin itself.)
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

// fix/health-app (#7): Node files (scripts, tests, configs, plugins) run in Node, not in the app: Node's globals there
const NODE_GLOBALS = { __dirname: 'readonly', __filename: 'readonly', require: 'readonly', module: 'writable', exports: 'writable', process: 'readonly', Buffer: 'readonly', global: 'readonly', console: 'readonly', setTimeout: 'readonly', clearTimeout: 'readonly', setInterval: 'readonly', clearInterval: 'readonly', setImmediate: 'readonly' };

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*'],
  },
  {
    files: ['scripts/**/*.js', 'tests/**/*.js', 'plugins/**/*.js', '*.config.js', 'metro.config.js'],
    languageOptions: { globals: NODE_GLOBALS },
  },
]);
