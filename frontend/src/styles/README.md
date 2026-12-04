# RixLab Design System

Dark-mode native, quant-grade visual language for the RixLab risk platform.

## Files

- **`tokens.css`** — All design tokens (colors, typography, spacing, radii, shadows, z-index) + primitive components (buttons, cards, inputs, badges, tables, KPI cards, drawer, command palette, toast).
- **`typography.css`** — Font loading + typographic utility classes.

## Design Principles

1. **Dark-mode native** — luminance stacking (void → base → panel → elevated → hover → active). Light mode included via `prefers-color-scheme` and manual `[data-theme="light"]`.
2. **Single chromatic accent** — blue (`#3b82f6`) is the only brand color; semantic colors (emerald/amber/danger/gold) are reserved for risk signals.
3. **Fintech trust signals** — status dots with glow, colored deltas, tabular numerals in all data tables.
4. **No pure white text** — `#f1f5f9` on dark prevents eye strain (Linear lesson).
5. **Weight discipline** — 300/400/510/590 only; no 700.

## Usage

Import in `main.tsx` (or `App.tsx`):

```ts
import './styles/tokens.css';
import './styles/typography.css';
```

Use `rl-*` classes directly in JSX, or map to Tailwind via `@layer` if preferred. Component examples:

```jsx
<div className="rl-kpi">
  <div className="rl-kpi-label">VaR 99% 1d</div>
  <div className="rl-kpi-value">R$ 1.24M</div>
  <div className="rl-kpi-delta rl-kpi-delta-positive">▲ 3.2% vs ontem</div>
</div>

<button className="rl-btn rl-btn-primary">Calcular risco</button>
<span className="rl-badge rl-badge-danger"><span className="rl-status-dot rl-status-dot-danger" /> Breach</span>
```

Currency accents for FX pairs: `--rl-currency-usd`, `--rl-currency-eur`, `--rl-currency-brl`, `--rl-currency-gbp`, `--rl-currency-jpy`.

Sources: Linear (dark-native luminance, single accent, ghost buttons), Stripe (fintech typography, chromatic shadows), Vercel (mono authority).

## Component Reference

### Buttons

| Class | Purpose | Variant |
|-------|---------|---------|
| `.rl-btn.rl-btn-ghost` | Default action, secondary | Ghost — transparent, subtle border |
| `.rl-btn.rl-btn-subtle` | Toolbar, tertiary actions | Subtle — minimal chrome |
| `.rl-btn.rl-btn-primary` | CTA, brand action | Primary — blue fill, brand shadow |
| `.rl-btn.rl-btn-danger` | Destructive actions | Danger — red fill, danger shadow |
| `.rl-btn.rl-btn-pill` | Filter chips, tags | Pill — rounded, toggleable `.active` |
| `.rl-btn.rl-btn-icon` | Icon-only actions | Circle — 40×40px |
| `.rl-btn.rl-btn-sm` / `.rl-btn-lg` | Size modifiers | Composable with any variant |

**Example:**
```jsx
<button className="rl-btn rl-btn-primary">Calcular risco</button>
<button className="rl-btn rl-btn-ghost rl-btn-sm">Cancelar</button>
<span className="rl-btn rl-btn-pill active">USD</span>
```

### Cards & Surfaces

| Class | Purpose |
|-------|---------|
| `.rl-card` | Default surface — translucent, subtle border, card shadow |
| `.rl-card:hover` | Elevated on hover — stronger border, elevated shadow |
| `.rl-card-elevated` | Persistent elevated state — for featured content |

### Inputs & Forms

| Class | Purpose |
|-------|---------|
| `.rl-input` | Dark-native input — subtle bg, focus ring, error state via `.rl-input-error` |
| `.rl-label` | Caption-weight label, muted color, `margin-bottom: var(--rl-space-3)` |

### Badges & Status Indicators

| Class | Semantic Meaning | Color |
|-------|------------------|-------|
| `.rl-badge.rl-badge-success` | Positive, long, OK | Emerald |
| `.rl-badge.rl-badge-warning` | Attention, near-breach | Amber |
| `.rl-badge.rl-badge-danger` | Breach, error, short | Danger |
| `.rl-badge.rl-badge-info` | Neutral info, brand | Blue |
| `.rl-badge.rl-badge-gold` | Premium, carry, highlight | Gold |
| `.rl-badge.rl-badge-neutral` | Default, no signal | Muted |

**Status Dots** (combine with badges):
```jsx
<span className="rl-badge rl-badge-danger">
  <span className="rl-status-dot rl-status-dot-danger" /> Breach
</span>
```
Dots include `box-shadow: 0 0 8px <color>` for glow effect.

### KPI Cards — Quant Dashboard Staple

```jsx
<div className="rl-kpi">
  <div className="rl-kpi-label">VaR 99% 1d</div>
  <div className="rl-kpi-value">R$ 1.24M</div>
  <div className="rl-kpi-delta rl-kpi-delta-positive">▲ 3.2% vs ontem</div>
</div>
```

- `.rl-kpi-value` uses **tabular numerals** (JetBrains Mono, `font-variant-numeric: tabular-nums`)
- Deltas: `.rl-kpi-delta-positive` (emerald), `.rl-kpi-delta-negative` (danger), `.rl-kpi-delta-neutral` (muted)

### Tables — Data Dense, Readable

```jsx
<table className="rl-table">
  <thead>
    <tr><th>Moeda</th><th className="rl-table-number">VaR 99%</th></tr>
  </thead>
  <tbody>
    <tr><td>USD</td><td className="rl-table-number rl-table-currency">1.24M</td></tr>
  </tbody>
</table>
```

- Headers: micro, uppercase, tracking-wide, muted
- Numbers: `.rl-table-number` (mono + tabular-nums, right-aligned)
- Currency: `.rl-table-currency` (primary color)
- Row hover: subtle highlight

### Drawer / Modal (Right-side Panel)

```jsx
<aside className="rl-drawer" role="dialog">
  <div className="rl-drawer-header">
    <h2 className="rl-drawer-title">Detalhes do Pedido</h2>
    <button className="rl-btn rl-btn-icon rl-btn-ghost" aria-label="Fechar">×</button>
  </div>
  <div className="rl-drawer-content">…</div>
  <div className="rl-drawer-footer">…</div>
</aside>
<div className="rl-drawer-overlay" aria-hidden="true" />
```

- Fixed, right-anchored, 480px max-width
- Slide-in animation via `transform: translateX(100%) → 0`
- Overlay traps focus, closes on click/Escape

### Command Palette (⌘K) — Linear/Superhuman Style

```jsx
<div className="rl-command" role="dialog">
  <input className="rl-command-input" placeholder="Buscar comandos…" />
  <div className="rl-command-list">
    <div className="rl-command-item selected">
      <span className="rl-command-item-label">Ir para: Quant</span>
      <kbd className="rl-command-item-shortcut">⌘ 2</kbd>
    </div>
  </div>
</div>
```

- Centered, 640px max, scale-in animation
- Keyboard navigation: ↑/↓, Enter, Escape
- Extensible via `CommandRegistry` (see `frontend/src/commands/registry.ts`)

### Tooltips & Toasts

```jsx
<div className="rl-tooltip">Explicação contextual</div>

<div className="rl-toast">
  <div className="rl-toast-item success">
    <span className="rl-toast-message">Modelo GARCH atualizado</span>
    <button className="rl-toast-close" aria-label="Dismiss">×</button>
  </div>
</div>
```

- Toasts: bottom-right stack, slide-in animation, colored left border by type
- Auto-dismiss after 5s (implement in React layer)

## Token Categories

### Color System
- **Backgrounds**: `--rl-bg-void` → `--rl-bg-base` → `--rl-bg-panel` → `--rl-bg-elevated` → `--rl-bg-hover` → `--rl-bg-active`
- **Borders**: `--rl-border-subtle` → `--rl-border-default` → `--rl-border-strong`
- **Text**: `--rl-text-primary` → `--rl-text-secondary` → `--rl-text-muted` → `--rl-text-subtle` → `--rl-text-inverse`
- **Brand**: `--rl-accent-blue`, `--rl-accent-blue-glow`, `--rl-accent-blue-dim`
- **Semantic**: `--rl-accent-emerald/amber/danger/gold` + `*-dim` variants
- **Currency**: `--rl-currency-usd/eur/brl/gbp/jpy`

### Typography
- **Fonts**: `--rl-font-ui` (Inter Variable), `--rl-font-mono` (JetBrains Mono)
- **Features**: `--rl-font-features` (`cv01`, `ss03`)
- **Scale**: `--rl-text-display-xl` → `--rl-text-micro` (fluid `clamp()`)
- **Weights**: `--rl-weight-light` (300), `--rl-weight-regular` (400), `--rl-weight-medium` (510), `--rl-weight-semibold` (590)
- **Line heights**: `--rl-leading-tight` (1.0) → `--rl-leading-relaxed` (1.6)
- **Tracking**: `--rl-tracking-tightest` (-0.022em) → `--rl-tracking-wide` (0.01em)

### Spacing
- Base unit: 8px (`--rl-space-5`)
- Micro steps: 1, 2, 4, 7, 11, 12, 16, 19, 20, 22, 24, 28, 32, 35, 40, 48, 64, 80px

### Border Radius
- `--rl-radius-micro` (2px) → `--rl-radius-sm` (4px) → `--rl-radius-default` (6px) → `--rl-radius-card` (8px) → `--rl-radius-panel` (12px) → `--rl-radius-large` (22px) → `--rl-radius-pill` (9999px) → `--rl-radius-circle` (50%)

### Shadows & Depth
- **Structural**: `--rl-shadow-micro` → `--rl-shadow-sm` → `--rl-shadow-card` → `--rl-shadow-elevated` → `--rl-shadow-modal`
- **Focus**: `--rl-shadow-focus` (3px brand ring)
- **Chromatic**: `--rl-shadow-brand` (blue), `--rl-shadow-emerald`, `--rl-shadow-danger`

### Transitions
- `--rl-transition-fast` (80ms), `--rl-transition-base` (120ms), `--rl-transition-slow` (200ms), `--rl-transition-spring` (300ms, cubic-bezier spring)

### Z-Index
- Base (0) → Dropdown (100) → Sticky (200) → Overlay (300) → Modal (400) → Popover (500) → Toast (600) → Tooltip (700)

## Accessibility

- **Focus styles**: `:focus-visible` only — 3px brand ring, no outline for mouse users
- **Color contrast**: WCAG AA on all token combinations (verified)
- **Reduced motion**: `@media (prefers-reduced-motion: reduce)` disables transitions/animations
- **Tabular numerals**: `font-variant-numeric: tabular-nums` on all numeric displays
- **Screen readers**: `.rl-sr-only` utility for visually hidden labels

## Light Mode

Automatic via `@media (prefers-color-scheme: light)`. Manual override via `[data-theme="light"]` on `<html>` or root element. All semantic tokens adapt; brand accent unchanged.

## Sources & Inspiration

- **Linear** — dark-native luminance stacking, single accent, ghost buttons, weight discipline, micro-spacing
- **Stripe** — fintech typography, chromatic shadows, tabular numerals, trust signals
- **Vercel** — monospace authority, developer-first density
- **Bloomberg / TradingView** — status dots with glow, quant data density patterns

## Extending

1. **Add tokens** to `:root` in `tokens.css` following naming convention (`--rl-<category>-<variant>`)
2. **Add components** at end of `tokens.css` under `/* Primitive Components */`
3. **Document** new components here with usage examples
4. **No raw hex in components** — only semantic tokens
