import tseslint from 'typescript-eslint';

const focusedOrSkipped = ['it', 'test', 'describe'].flatMap((object) =>
  ['only', 'skip', 'todo', 'skipIf', 'runIf'].map((property) => ({
    object,
    property,
    message: 'Every committed test must run.',
  })),
);

export default tseslint.config(
  { ignores: ['dist/**', 'coverage/**', 'fixtures/**'] },
  ...tseslint.configs.recommended,
  {
    files: ['test/**/*.ts'],
    rules: { 'no-restricted-properties': ['error', ...focusedOrSkipped] },
  },
);
