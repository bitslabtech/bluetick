// Server lint is deliberately narrow: only catch names that don't exist, which crash at runtime
// (several shipped before this check). Run with: npm run lint:undef
const globals = require('globals');

module.exports = [
    { ignores: ['node_modules/**', 'public/**', 'uploads/**', 'plugins/**', 'logs/**'] },
    {
        files: ['**/*.js'],
        languageOptions: { sourceType: 'commonjs', ecmaVersion: 'latest', globals: { ...globals.node } },
        linterOptions: { reportUnusedDisableDirectives: 'off' },
        rules: { 'no-undef': 'error' },
    },
    { files: ['tests/**'], languageOptions: { globals: { ...globals.jest } } },
];
