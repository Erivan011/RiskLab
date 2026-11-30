/**
 * Centralized formatting utilities for RiskLab.
 * Replace inline formatting lambdas with these across components.
 *
 * All monetary formatting uses pt-BR locale with BRL currency.
 */

// ─── Monetary ─────────────────────────────────────────────────────────────────

const brlFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  maximumFractionDigits: 0,
});

/** Full BRL format: R$ 1.234.567 */
export const brl = (n: number): string => brlFormatter.format(n);

/** Compact BRL: R$ 1,2M / R$ 123k / R$ 42 */
export function formatCompactBrl(value: number): string {
  const n = Object.is(value, -0) || Math.abs(value) < 0.5 ? 0 : value;
  const abs = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (abs >= 1_000_000)
    return `${sign}R$ ${(abs / 1_000_000).toFixed(1).replace('.', ',')}M`;
  if (abs >= 1_000) return `${sign}R$ ${Math.round(abs / 1_000)}k`;
  return `${sign}R$ ${Math.round(abs)}`;
}

/** Signed BRL for deltas: +R$ 42k / -R$ 1,2M */
export function signedBrl(value: number): string {
  const abs = Math.abs(value);
  const sign = value > 0 ? '+' : value < 0 ? '-' : '';
  if (abs >= 1_000_000)
    return `${sign}R$ ${(abs / 1_000_000).toFixed(1).replace('.', ',')}M`;
  if (abs >= 1_000) return `${sign}R$ ${Math.round(abs / 1_000)}k`;
  return `${sign}R$ ${Math.round(abs)}`;
}

// ─── Percentage ───────────────────────────────────────────────────────────────

const pctFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'percent',
  maximumFractionDigits: 1,
});

const pctPreciseFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'percent',
  maximumFractionDigits: 2,
});

/** Format as percent: 12,3% */
export const percent = (n: number): string => pctFormatter.format(n);

/** Format as percent with 2 decimals: 12,34% */
export const percentPrecise = (n: number): string => pctPreciseFormatter.format(n);

// ─── Numeric ──────────────────────────────────────────────────────────────────

/** Format number with given decimal places (pt-BR locale) */
export const num = (n: number, decimals = 2): string =>
  n.toLocaleString('pt-BR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });

/** Format p-value or null-safe float to 4 decimal places */
export const pValue = (n: number | null): string =>
  n === null ? 'Não estimável' : n.toFixed(4);

// ─── Text ─────────────────────────────────────────────────────────────────────

/** Accent-insensitive lowercase normalizer for search */
export const normalizeText = (s: string): string =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// ─── Date ─────────────────────────────────────────────────────────────────────

const dateFormatter = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

/** Format ISO date string: "14 nov. 2026" */
export function formatDate(iso: string): string {
  try {
    return dateFormatter.format(new Date(iso + 'T12:00:00'));
  } catch {
    return iso;
  }
}

/** Relative days label: "há 3 dias" / "em 2 dias" / "hoje" */
export function relativeDays(days: number): string {
  if (days === 0) return 'hoje';
  if (days > 0) return `há ${days} dia${days > 1 ? 's' : ''}`;
  const abs = Math.abs(days);
  return `em ${abs} dia${abs > 1 ? 's' : ''}`;
}
