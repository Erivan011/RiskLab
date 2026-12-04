# ADR 0003: Frontend Architecture — React 19 + TypeScript + Zustand + Tailwind v4

## Status
Accepted

## Context
Current frontend uses React 19, TypeScript, Vite, Tailwind CSS v4, Recharts, Lucide icons. State is managed via React hooks (`useState`, `useMemo`, `useCallback`) with prop drilling. No design system, no persistence, no offline support, no component library documentation.

## Decision
**State Management:** Zustand with selective persistence
- Global store for user preferences (filters, hedge params, command palette)
- Derived state computed via selectors (no redundant state)
- No Context API for global state (avoids re-renders)

**Design System:** Custom tokens via CSS variables + Tailwind v4
- Semantic color tokens (`--rl-bg-deep`, `--rl-accent-blue`, etc.)
- Dark/light mode via `prefers-color-scheme` + manual toggle
- Typography scale, spacing scale, border radius scale
- WCAG AA contrast ratios verified

**Component Architecture:**
```
frontend/src/
├── components/
│   ├── ui/              # Primitive components (Button, Card, Input, Badge, etc.)
│   ├── charts/          # Rechart wrappers (Waterfall, TimeSeries, Distribution)
│   ├── terminal/        # TerminalShell, CommandPalette, KpiCard, OrderDrawer
│   └── forms/           # FormField, Select, Slider, DatePicker
├── views/               # Page-level compositions (OverviewView, QuantView, etc.)
├── hooks/               # Reusable logic (useTimeline, useFilters, useOrders)
├── stores/              # Zustand stores (useRiskLabStore)
├── commands/            # CommandRegistry, built-in commands
├── styles/              # tokens.css, globals.css, components.css
└── types/               # Strict TypeScript interfaces (no `any`)
```

**PWA / Offline-First:**
- Workbox service worker (via Vite plugin)
- Cache-first for static artifacts (JSON data, JS/CSS)
- Network-first for API calls with stale-while-revalidate fallback
- Background sync for user actions when offline

**Testing:**
- Vitest + React Testing Library for unit/integration
- Playwright for E2E (critical paths: filter → chart update, command palette, drawer)
- Storybook for component documentation + visual regression (Chromatic)

**Performance:**
- Code splitting per view (`React.lazy` + `Suspense`)
- Virtualized lists for orders table (`@tanstack/react-virtual`)
- Memoized chart components (`React.memo` + `useMemo` for data transforms)
- Web Workers for heavy computations (Shapley, backtest replay)

## Consequences
### Positive
- Predictable state, easy debugging (Zustand devtools)
- Design system ensures visual consistency, faster UI development
- PWA enables mobile "app-like" experience (installable, offline)
- Component library serves as living documentation
- TypeScript strict mode catches prop mismatches at compile time

### Negative
- Initial setup overhead (Zustand, Workbox, Storybook, Playwright)
- Team must learn Tailwind v4 CSS-first config (no `tailwind.config.js`)
- Virtualization adds complexity for simple lists

## Implementation Notes
- Migrate existing components incrementally (one view per sprint)
- Keep `data.mjs` as adapter layer during migration
- Use `@tailwindcss/postcss` plugin (Tailwind v4)
- Enable `typescript: { strict: true, noUncheckedIndexedAccess: true }` in `tsconfig.json`

## References
- [Zustand](https://github.com/pmndrs/zustand)
- [Tailwind CSS v4](https://tailwindcss.com/blog/tailwindcss-v4)
- [Workbox](https://developer.chrome.com/docs/workbox/)
- [Storybook for React](https://storybook.js.org/frameworks/react/)
- [Playwright](https://playwright.dev/)