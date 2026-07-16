# `@moonmarks/tokens` — Architecture

Design tokens compiled with Style Dictionary into themed CSS and a typed TS map of
CSS-variable references. Leaf template; see the
[root architecture](../../ARCHITECTURE.md) for system-wide concerns.

---

## 1. Purpose & Responsibility

Turn a two-tier token source (primitives → semantic) into runtime CSS variables
that drive theming, plus a typed TS module (`tokens.ts`) so code can reference
variable names safely. Theming is **CSS-driven**: the compiled CSS encodes the
light default, the dark override, and the OS-preference default — no JS on the
default path.

---

## 2. Public Interface

Package `exports`:

| Specifier | File | Content |
|-----------|------|---------|
| `.` | `dist/tokens.ts` | `tokens` const map (`name → 'var(--name)'`) + `TokenName` type |
| `./tokens.css` | `dist/theme-light.css` | Light theme under `:root` (+ primitives) |
| `./dark.css` | `dist/theme-dark.css` | Dark theme under `[data-theme="dark"]` and the OS-preference media query |

> `dist/` is **generated** (`node build.js`) and git-ignored. Consumers rely on the
> `build` task running first (Turbo `^build`).

---

## 3. Dependencies

**Inbound:** `apps/web` (imports the CSS for theming; may reference the typed map).

**Outbound:** `style-dictionary` (dev). No runtime dependency.

---

## 4. Internal Structure

| File / dir | Responsibility |
|------------|----------------|
| `build.js` | Style Dictionary config + two custom formats; builds light & dark |
| `tokens/primitives/*.json` | Raw values: `color`, `size` (space, radius) |
| `tokens/semantic/light/*.json` | Semantic aliases → primitives (light) |
| `tokens/semantic/dark/*.json` | Semantic aliases → primitives (dark) |
| `test/build.test.ts` | Asserts the generated output |
| `dist/` (generated) | `theme-light.css`, `theme-dark.css`, `tokens.ts` |

### Build model

```mermaid
graph LR
    prim[primitives/*.json] --> light[light build]
    prim --> dark[dark build]
    sl[semantic/light] --> light
    sd[semantic/dark] --> dark
    light --> lc[theme-light.css :root]
    light --> ts[tokens.ts]
    dark --> dc[theme-dark.css]
```

Two separate builds because semantic names collide across themes. Primitives emit
once (light → `:root`); the dark build filters to **semantic-only** and keeps
`var()` chains via `outputReferences`.

### Custom formats

- `typescript/css-var-refs` — emits `tokens` as `name → 'var(--name)'` so the TS map
  stays theme-aware at runtime (points at the variable, not a resolved value).
- `css/theme-dark` — emits the dark variables under **both** `[data-theme="dark"]`
  and `@media (prefers-color-scheme: dark) :root:not([data-theme="light"])` from one
  source, so an explicit override wins and the OS default applies otherwise.

---

## 5. Data & Contracts

Tokens use the **DTCG** format (`$value` / `$type`). Semantic groups that consumers
depend on include `color.bg/text/border/accent`, the `chart` colors (`chart-1`,
`chart-2`, `chart-grid`), and sizing (`space-*`, `radius-*`). Variable names are the
contract — the web app references `var(--chart-1)`, `var(--space-6)`, etc.

---

## 6. Testing

Vitest (node) — `test/build.test.ts` asserts the generated CSS/TS.

> **Expected warning:** the dark build logs a "reference not found in file" warning
> per filtered-out primitive (defined in the light `:root`). This is expected and
> safe — not a build failure.

---

## 7. Constraints & Invariants

- Theming stays **CSS-driven**: OS preference is the default, `data-theme` is the
  override. Do not move this decision into JS.
- `dist/` is generated — never edit by hand; change the JSON sources or `build.js`.
- Variable names are a consumed contract; renaming one is a breaking change for the
  web app.
- This package has **no** first-party hand-written TypeScript, so it intentionally
  defines no `typecheck` task (Turbo skips it) rather than a no-op script.
