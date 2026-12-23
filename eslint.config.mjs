import js from '@eslint/js';
import { includeIgnoreFile } from '@eslint/compat';
import mocha from 'eslint-plugin-mocha';
import prettier from 'eslint-config-prettier';
import globals from 'globals';
import path from 'path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// A chai matcher that returns a promise (`eventually`, `reverted*`, `emit`, balance changes) must be awaited or
// returned, otherwise its failure surfaces as an unhandled rejection, possibly in another test.
const ASYNC_MATCHERS = new Set([
  'eventually',
  'fulfilled',
  'rejected',
  'rejectedWith',
  'revert',
  'reverted',
  'revertedWith',
  'revertedWithCustomError',
  'revertedWithPanic',
  'revertedWithoutReason',
  'emit',
  'changeTokenBalance',
  'changeTokenBalances',
  'changeEtherBalance',
  'changeEtherBalances',
]);

const awaitAsyncMatchers = {
  meta: { type: 'problem', messages: { missingAwait: 'Async chai matcher must be awaited or returned.' } },
  create: context => ({
    'CallExpression[callee.name="expect"]'(node) {
      // Walk up the `expect(...).a.b(...).c` chain, looking for an async matcher.
      let isAsync = false;
      let top = node;
      while (
        (top.parent.type === 'MemberExpression' && top.parent.object === top) ||
        (top.parent.type === 'CallExpression' && top.parent.callee === top)
      ) {
        top = top.parent;
        isAsync ||= top.type === 'MemberExpression' && ASYNC_MATCHERS.has(top.property.name);
      }
      // The promise is dropped if the chain is a statement, or the body of an arrow passed to `forEach`.
      if (
        isAsync &&
        (top.parent.type === 'ExpressionStatement' ||
          (top.parent.type === 'ArrowFunctionExpression' &&
            top.parent.body === top &&
            top.parent.parent.type === 'CallExpression' &&
            top.parent.parent.callee.property?.name === 'forEach'))
      ) {
        context.report({ node: top, messageId: 'missingAwait' });
      }
    },
  }),
};

export default [
  js.configs.recommended,
  prettier,
  {
    plugins: { mocha, local: { rules: { 'await-async-matchers': awaitAsyncMatchers } } },
    rules: {
      'mocha/no-async-suite': 'error',
      'mocha/no-exclusive-tests': 'error',
      'mocha/no-pending-tests': 'error',
      'local/await-async-matchers': 'error',
    },
  },
  {
    languageOptions: {
      ecmaVersion: 2022,
      globals: {
        ...globals.browser,
        ...globals.mocha,
        ...globals.node,
      },
    },
  },
  includeIgnoreFile(path.resolve(__dirname, '.gitignore')),
];
