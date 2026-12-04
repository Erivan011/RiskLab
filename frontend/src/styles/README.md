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
