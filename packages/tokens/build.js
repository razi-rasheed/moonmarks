import StyleDictionary from 'style-dictionary';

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

// Themes are separate builds: semantic names collide across light/dark, so they
// cannot share one source set. Primitives are emitted once (light → :root); the
// dark build filters to semantic-only and keeps var() chains via outputReferences.
// NOTE: the dark build logs a per-token "reference not found in file" warning for
// each filtered-out primitive — this is EXPECTED (the primitive is defined in the
// light :root) and safe to ignore.
const themes = [
  { name: 'light', selector: ':root', semanticOnly: false, emitTs: true },
  { name: 'dark', selector: '[data-theme="dark"]', semanticOnly: true, emitTs: false },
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
            format: 'css/variables',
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
