# DESIGN.md - RiskLab Analytics Terminal

## Overview

**RiskLab** é um terminal de análise de dados financeiros em React/TypeScript com tema escuro. Interface inspirada em terminais de trading profissional, com foco em performance e usabilidade.

## Design System

### Color Palette (OKLCH)

| Token | OKLCH | Propósito |
|-------|-------|-----------|
| `--rl-bg-deep` | oklch(20% 0.05 250) | Fundo principal |
| `--rl-bg-elevated` | oklch(18% 0.08 250) | Cards/elevations |
| `--rl-text-primary` | oklch(95% 0.01 250) | Texto principal |
| `--rl-text-subtle` | oklch(70% 0.02 250) | Texto secundário |
| `--rl-accent-gold` | oklch(80% 0.25 70) | Destaque/fundo |
| `--rl-accent-cyan` | oklch(85% 0.15 200) | Informação |

### Typography

- **Display**: Inter Bold - Cabeçalhos grandes
- **Body**: Inter Regular - Texto principal
- **Mono**: JetBrains Mono - Dados/financial

### Components

| Component | Props Principais | Estados |
|-----------|------------------|---------|
| KpiCard | label, value, tone, progressPct, badge | default, hover-glow |
| AppShell | activeTab, timeline, filters | sidebar, header, command palette |
| Timeline | month, date | scrubbable, animated |

### Motion Budget

- **Timeline**: 3 scroll-pattern families
- **Enter**: ease-out 200-500ms
- **Button**: 100-160ms
- **Tooltip**: 125-200ms

## User Flows

1. **Filtrar por moeda**: `currency USD` → filtra KPIs
2. **Timeline scrub**: arrastar timeline → dados recalculam
3. **Executar comando**: `Ctrl+K` → paleta → digitar
4. **Exportar**: botão CSV → download

## Accessibility

- Contrast ratio ≥ 4.5:1
- Keyboard navigation completo
- ARIA labels em elementos interativos