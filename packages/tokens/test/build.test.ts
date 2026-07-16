import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const dist = join(__dirname, '..', 'dist');

beforeAll(() => {
  execFileSync('node', ['build.js'], { cwd: join(__dirname, '..') });
});

describe('token build', () => {
  it('emits light theme under :root with semantic + primitive vars', () => {
    const css = readFileSync(join(dist, 'theme-light.css'), 'utf8');
    expect(css).toContain(':root');
    expect(css).toContain('--color-bg-default:');
    expect(css).toContain('--color-blue-500:'); // primitive present in :root
    expect(css).toContain('--chart-1:');
  });

  it('emits dark theme under [data-theme="dark"] as semantic overrides', () => {
    const css = readFileSync(join(dist, 'theme-dark.css'), 'utf8');
    expect(css).toContain('[data-theme="dark"]');
    expect(css).toContain('--color-bg-default:');
    expect(css).not.toContain('--color-blue-500:'); // primitives filtered out
  });

  it('emits a typed tokens.ts of var() references', () => {
    const ts = readFileSync(join(dist, 'tokens.ts'), 'utf8');
    expect(ts).toContain("'color-bg-default': 'var(--color-bg-default)'");
    expect(ts).toContain('export type TokenName');
  });
});
