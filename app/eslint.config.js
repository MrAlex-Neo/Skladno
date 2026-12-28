const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    // Правила для React Compiler, в проекте он не включён. «Сегодня» и «вчера» у дат нарочно
    // считаются при отрисовке, а сборка фото нарочно начинается при открытии экрана.
    rules: { 'react-hooks/purity': 'off', 'react-hooks/set-state-in-effect': 'off' },
  },
  { ignores: ['dist/**', '.expo/**', 'android/**', 'ios/**', 'modules/*/android/build/**', 'modules/*/ios/vendor/**'] },
]);
