import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: ['dist/**/*', 'node_modules/**/*', 'EI_Automation_Suite/**/*'],
  },
  firebaseRulesPlugin.configs['flat/recommended'],
];
