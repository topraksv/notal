import js from '@eslint/js';
import globals from 'globals';

export default [{
  files: ['**/*.{js,mjs,cjs}'],
  languageOptions: { ecmaVersion: 2026, globals: { ...globals.node, ...globals.browser, ...globals.audioWorklet } },
  rules: {
    ...js.configs.recommended.rules,
    indent: ['error', 2, { SwitchCase: 1, flatTernaryExpressions: true, ignoredNodes: ['TemplateLiteral *'] }],
    'no-cond-assign': 'off',
    'no-control-regex': 'off',
    'no-empty': ['error', { allowEmptyCatch: true }],
    'no-self-compare': 'error',
    'no-unneeded-ternary': 'error',
    'no-unused-expressions': ['error', { allowShortCircuit: true, allowTernary: true }],
    'no-useless-return': 'error',
  },
}];
