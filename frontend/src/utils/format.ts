/**
 * Centralized formatting utilities for RiskLab.
 * All monetary formatting uses pt-BR locale with BRL currency.
 */

// ─── Monetary ─────────────────────────────────────────────────────────────────

const brlFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  maximumFractionDigits: 0,
});

const brl2Formatter = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Full BRL format (0 decimals, for GlobalExposure / Pipeline): R$ 1.234.567 */
export const brl = (n: number): string => {
  const safe = !Number.isFinite(n) || Object.is(n, -0) || Math.abs(n) < 0.5 ? 0 : n;
  return brlFormatter.format(safe);
};

/** Exact 2-decimal BRL format (-0 safe): R$ 12.798,36 */
export function brlExact(value: number): string {
  const safe =
    !Number.isFinite(value) || Object.is(value, -0) || Math.abs(value) < 0.005
      ? 0
      : value;
  return `R$ ${brl2Formatter.format(safe)}`;
}

/** Signed exact 2-decimal BRL format (-0 safe): +R$ 12.798,36 / -R$ 12.798,36 */
export function signedBrlExact(value: number): string {
  const safe =
    !Number.isFinite(value) || Object.is(value, -0) || Math.abs(value) < 0.005
      ? 0
      : value;
  const sign = safe < 0 ? '-' : '+';
  return `${sign}R$ ${brl2Formatter.format(Math.abs(safe))}`;
}

/** Compact BRL (-0 safe): R$ 1,2M / R$ 13k / R$ 42 */
export function formatCompactBrl(value: number): string {
  const n =
    !Number.isFinite(value) || Object.is(value, -0) || Math.abs(value) < 0.5
      ? 0
      : value;
  const abs = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (abs >= 1_000_000)
    return `${sign}R$ ${(abs / 1_000_000).toFixed(1).replace('.', ',')}M`;
  if (abs >= 1_000) return `${sign}R$ ${Math.round(abs / 1_000)}k`;
  return `${sign}R$ ${Math.round(abs)}`;
}

/** Signed compact BRL for deltas (-0 safe): +R$ 42k / -R$ 1,2M / R$ 0 */
export function signedCompactBrl(value: number): string {
  const n =
    !Number.isFinite(value) || Object.is(value, -0) || Math.abs(value) < 0.5
      ? 0
      : value;
  const abs = Math.abs(n);
  const sign = n > 0 ? '+' : n < 0 ? '-' : '';
  if (abs >= 1_000_000)
    return `${sign}R$ ${(abs / 1_000_000).toFixed(1).replace('.', ',')}M`;
  if (abs >= 1_000) return `${sign}R$ ${Math.round(abs / 1_000)}k`;
  return `${sign}R$ ${Math.round(abs)}`;
}

/** Backward-compatible alias for signedCompactBrl */
export const signedBrl = signedCompactBrl;

// ─── Percentage ───────────────────────────────────────────────────────────────

const pctFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'percent',
  maximumFractionDigits: 1,
});

const pctPreciseFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'percent',
  maximumFractionDigits: 2,
});

/** Normalize -0 / tiny negative values that format as -0 */
function stripNegativeZero(formatted: string): string {
  return /^-0(?:[.,]0+)?%?$/.test(formatted) ? formatted.slice(1) : formatted;
}

/** Format as percent: 12,3% */
export const percent = (n: number): string => {
  if (!Number.isFinite(n)) return 'Não estimável';
  const safe = Object.is(n, -0) || Math.abs(n) < 1e-12 ? 0 : n;
  return stripNegativeZero(pctFormatter.format(safe));
};

/** Format as percent with 2 decimals: 12,34% */
export const percentPrecise = (n: number): string => {
  if (!Number.isFinite(n)) return 'Não estimável';
  const safe = Object.is(n, -0) || Math.abs(n) < 1e-12 ? 0 : n;
  return stripNegativeZero(pctPreciseFormatter.format(safe));
};

/** Signed percentage from percentage value (e.g. 7.7 -> "+7,7%", -0.04 -> "0,0%") */
export function percentSigned(n: number, decimals = 1): string {
  if (!Number.isFinite(n)) return 'Não estimável';
  const safe = Object.is(n, -0) ? 0 : n;
  const roundedAbs = Math.abs(safe).toFixed(decimals);
  if (Number(roundedAbs) === 0) {
    return `${roundedAbs.replace('.', ',')}%`;
  }
  const sign = safe > 0 ? '+' : '-';
  return `${sign}${roundedAbs.replace('.', ',')}%`;
}

// ─── Numeric ──────────────────────────────────────────────────────────────────

/** Format number with given decimal places (pt-BR locale) */
export const num = (n: number, decimals = 2): string => {
  if (!Number.isFinite(n)) return 'Não estimável';
  const safe = Object.is(n, -0) || Math.abs(n) < 1e-12 ? 0 : n;
  const formatted = safe.toLocaleString('pt-BR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return stripNegativeZero(formatted);
};

/** Format p-value or null-safe float to 4 decimal places */
export const pValue = (n: number | null): string =>
  n === null || !Number.isFinite(n) ? 'Não estimável' : n.toFixed(4);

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
