// ESLint covers only what oxlint cannot: Vue <template> rules (needs vue-eslint-parser).
// Script/TS rules live in .oxlintrc.json; rules oxlint already enforces are switched off here.
import oxlint from 'eslint-plugin-oxlint'
import pluginVue from 'eslint-plugin-vue'
import tseslint from 'typescript-eslint'

const vueFiles = ['**/*.vue']

const NATIVE_TITLE = {
  element: '/^([a-z].*|FlagTag|Button|(DropdownMenu|Popover|Tabs|Combobox|Select).+)$/',
  message: 'Wrap it in <Tooltip text="…"> instead of the browser’s title.',
}

export default [
  { ignores: ['node_modules/**', '.output/**', '.wxt/**', 'research/**'] },
  ...pluginVue.configs['flat/recommended'].map((config) => ({ ...config, files: vueFiles })),
  {
    files: vueFiles,
    languageOptions: { parserOptions: { parser: tseslint.parser } },
    rules: {
      // Formatting is oxfmt's job.
      'vue/max-attributes-per-line': 'off',
      'vue/singleline-html-element-content-newline': 'off',
      'vue/html-self-closing': 'off',
      'vue/html-indent': 'off',
      'vue/html-closing-bracket-newline': 'off',
      'vue/multiline-html-element-content-newline': 'off',
      // Optional TS props are `undefined` by design; forcing defaults adds noise.
      'vue/require-default-prop': 'off',
      // Hints go through `ui/tooltip/Tooltip.ts`. A component may have a `title` prop of its own;
      // these pass theirs on to the element.
      'vue/no-restricted-static-attribute': ['error', { key: 'title', ...NATIVE_TITLE }],
      'vue/no-restricted-v-bind': ['error', { argument: 'title', ...NATIVE_TITLE }],
    },
  },
  {
    // Design-system primitives are named after the element they wrap (Button, Tooltip…).
    files: ['apps/extension/src/ui/**/*.vue'],
    rules: { 'vue/multi-word-component-names': 'off' },
  },
  ...oxlint.buildFromOxlintConfigFile('./.oxlintrc.json').map((config) => ({
    ...config,
    files: vueFiles,
  })),
]
