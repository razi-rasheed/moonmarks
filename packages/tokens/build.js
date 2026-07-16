import StyleDictionary from 'style-dictionary';
import { formattedVariables } from 'style-dictionary/utils';

// Custom format: a typed TS map of CSS-var *references* (built-ins emit resolved
// values; outputReferences only affects CSS). This keeps tokens.ts pointing at
// var(--...) so it stays theme-aware at runtime.
StyleDictionary.registerFormat({
  name: 'typescript/css-var-refs',
  format: ({ dictionary }) =>
    'export const tokens = {\n' +
    dictionary.allTokens.map((t) => `  '${t.name}': 'var(--${t.name})',`).join('\n') +
    '\n} as const;\n\nexport type TokenName = keyof typeof tokens;\n',
});

// Custom format: emit the dark semantic tokens under TWO selectors from one
// source, so theming is CSS-driven with the OS preference as the default:
//   1. [data-theme="dark"]                          — explicit override always wins
//   2. @media (prefers-color-scheme: dark)          — OS default, applied only when
//      :root:not([data-theme="light"])                no explicit override is present
// This lets an explicit data-theme="light" beat an OS-dark machine, while a machine
// with no stored preference follows its OS automatically — no JS needed for the
// default path. The variable lines are generated once (with outputReferences so the
// var() chains survive) and reused in both blocks.
StyleDictionary.registerFormat({
  name: 'css/theme-dark',
  format: ({ dictionary, options }) => {
    const vars = formattedVariables({
      format: 'css',
      dictionary,
      outputReferences: options.outputReferences,
      usesDtcg: true, // source tokens use the DTCG $value/$type keys
    });
    const nested = vars.replace(/^/gm, '  '); // extra indent inside the media query
    return (
      '/**\n * Do not edit directly, this file was auto-generated.\n */\n\n' +
      `[data-theme="dark"] {\n${vars}\n}\n\n` +
      '@media (prefers-color-scheme: dark) {\n' +
      `  :root:not([data-theme="light"]) {\n${nested}\n  }\n` +
      '}\n'
    );
  },
});

// Themes are separate builds: semantic names collide across light/dark, so they
// cannot share one source set. Primitives are emitted once (light → :root); the
// dark build filters to semantic-only and keeps var() chains via outputReferences.
// NOTE: the dark build logs a per-token "reference not found in file" warning for
// each filtered-out primitive — this is EXPECTED (the primitive is defined in the
// light :root) and safe to ignore.
const themes = [
  { name: 'light', selector: ':root', semanticOnly: false, emitTs: true, format: 'css/variables' },
  // Dark uses the custom css/theme-dark format (both selectors); its `selector`
  // is baked into that format, so none is passed here.
  {
    name: 'dark',
    selector: undefined,
    semanticOnly: true,
    emitTs: false,
    format: 'css/theme-dark',
  },
];

for (const theme of themes) {
  const sd = new StyleDictionary({
    source: ['tokens/primitives/**/*.json', `tokens/semantic/${theme.name}/**/*.json`],
    platforms: {
      css: {
        transformGroup: 'css',
        buildPath: 'dist/',
        files: [
          {
            destination: `theme-${theme.name}.css`,
            format: theme.format,
            options: { selector: theme.selector, outputReferences: true },
            filter: theme.semanticOnly
              ? (token) => token.filePath.includes('/semantic/')
              : undefined,
          },
        ],
      },
      ...(theme.emitTs && {
        ts: {
          transformGroup: 'css',
          buildPath: 'dist/',
          files: [{ destination: 'tokens.ts', format: 'typescript/css-var-refs' }],
        },
      }),
    },
  });
  await sd.buildAllPlatforms();
}
