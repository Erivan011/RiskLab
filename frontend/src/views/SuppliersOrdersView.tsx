import React, { useMemo } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUpDown,
  Layers,
  Search,
  ShieldAlert,
  X,
} from 'lucide-react';
import type {
  OrderSortKey,
  OrderSortState,
  OrderStatusFilter,
  PurchaseOrderDetail,
  SupplierEntry,
} from '../types';
import { STATUS_LABELS } from '../types';
import { brl, signedBrl } from '../data.mjs';
import { KpiCard } from '../components/KpiCard';
import { SortableTh } from '../components/SortableTh';
import { StatusBadge } from '../components/StatusBadge';

interface SuppliersOrdersViewProps {
  suppliers: SupplierEntry[];
  crossFilteredSupplier: string;
  onToggleSupplier: (name: string) => void;
  orderSearch: string;
  onOrderSearchChange: (val: string) => void;
  orderStatusFilter: OrderStatusFilter;
  onOrderStatusChange: (status: OrderStatusFilter) => void;
  orderStatusCounts: Record<OrderStatusFilter, number>;
  orderSort: OrderSortState;
  onToggleSort: (key: OrderSortKey) => void;
  visibleOrders: PurchaseOrderDetail[];
  orderLimit: number;
  onLoadMore: () => void;
  drawerOrderPoId: string | null;
  onOpenDrawer: (po: PurchaseOrderDetail) => void;
  cutoffDate?: string;
}

const SORT_LABELS: Record<OrderSortKey, string> = {
  poId: 'PO ID',
  orderDate: 'Data Pedido',
  budgetBrl: 'Orçado (BRL)',
  billedBrl: 'Faturado (BRL)',
  shapleyFxBrl: 'Shapley FX',
  delayDays: 'Atraso (dias)',
};

function getSupplierTier(s: SupplierEntry): { label: string; cls: string } {
  if (s.delivered === 0) {
    return {
      label: 'Sem desfecho',
      cls: 'bg-[var(--rl-risk-info-bg)] border-[var(--rl-risk-info-bd)] text-[var(--rl-risk-info)]',
    };
  }
  if (s.onTimePct >= 85) {
    return {
      label: 'Confiável',
      cls: 'bg-[var(--rl-risk-low-bg)] border-[var(--rl-risk-low-bd)] text-[var(--rl-risk-low)]',
    };
  }
  if (s.onTimePct >= 70) {
    return {
      label: 'Atenção',
      cls: 'bg-[var(--rl-risk-med-bg)] border-[var(--rl-risk-med-bd)] text-[var(--rl-risk-med)]',
    };
  }
  return {
    label: 'Crítico',
    cls: 'bg-[var(--rl-risk-high-bg)] border-[var(--rl-risk-high-bd)] text-[var(--rl-risk-high)]',
  };
}

export function SuppliersOrdersView({
  suppliers,
  crossFilteredSupplier,
  onToggleSupplier,
  orderSearch,
  onOrderSearchChange,
  orderStatusFilter,
  onOrderStatusChange,
  orderStatusCounts,
  orderSort,
  onToggleSort,
  visibleOrders,
  orderLimit,
  onLoadMore,
  drawerOrderPoId,
  onOpenDrawer,
  cutoffDate,
}: SuppliersOrdersViewProps) {
  const summary = useMemo(() => {
    const totalBilled = suppliers.reduce((a, s) => a + s.billedBrl, 0);
    const totalBudget = suppliers.reduce((a, s) => a + s.budgetBrl, 0);
    const totalExposed = suppliers.reduce((a, s) => a + s.exposedBrl, 0);
    const totalOverdue = suppliers.reduce((a, s) => a + s.overduePending, 0);
    const netFxDrift = suppliers.reduce((a, s) => a + s.fxDriftBrl, 0);
    const totalDelivered = suppliers.reduce((a, s) => a + s.delivered, 0);
    const weightedOnTimePct =
      totalDelivered > 0
        ? suppliers.reduce((a, s) => a + s.onTimePct * s.delivered, 0) / totalDelivered
        : 0;
    const criticalCount = suppliers.filter((s) => s.delivered > 0 && s.onTimePct < 70).length;
    const smallSampleCount = suppliers.filter(
      (s) => s.delivered > 0 && s.delivered < 30
    ).length;

    const bySpend = [...suppliers].sort((a, b) => b.billedBrl - a.billedBrl);
    const top1 = bySpend[0] ?? null;
    const top3Spend = bySpend.slice(0, 3).reduce((a, s) => a + s.billedBrl, 0);
    const top1SharePct = totalBilled > 0 && top1 ? (top1.billedBrl / totalBilled) * 100 : 0;
    const top3SharePct = totalBilled > 0 ? (top3Spend / totalBilled) * 100 : 0;
    const hhi =
      totalBilled > 0
        ? Math.round(
            suppliers.reduce((a, s) => a + Math.pow(s.billedBrl / totalBilled, 2), 0) * 10000
          )
        : 0;

    const topRisk = [...suppliers].sort(
      (a, b) => b.exposedBrl - a.exposedBrl || a.onTimePct - b.onTimePct
    )[0] ?? null;
    const topRiskSharePct =
      totalExposed > 0 && topRisk ? (topRisk.exposedBrl / totalExposed) * 100 : 0;

    const byFx = [...suppliers].sort(
      (a, b) => Math.abs(b.fxDriftBrl) - Math.abs(a.fxDriftBrl)
    );
    const topFx = byFx[0] ?? null;
    const totalAbsFx = suppliers.reduce((a, s) => a + Math.abs(s.fxDriftBrl), 0);
    const topFxSharePct =
      totalAbsFx > 0 && topFx ? (Math.abs(topFx.fxDriftBrl) / totalAbsFx) * 100 : 0;

    return {
      totalBilled,
      totalBudget,
      totalExposed,
      totalOverdue,
      netFxDrift,
      totalDelivered,
      weightedOnTimePct,
      criticalCount,
      smallSampleCount,
      top1,
      top1SharePct,
      top3SharePct,
      hhi,
      topRisk,
      topRiskSharePct,
      topFx,
      topFxSharePct,
    };
  }, [suppliers]);

  const hhiBadge =
    summary.totalBilled === 0
      ? { label: 'Sem dados', tone: 'info' as const }
      : summary.hhi < 1500
      ? { label: 'Diversificado', tone: 'low' as const }
      : summary.hhi <= 2500
      ? { label: 'Moderado', tone: 'med' as const }
      : { label: 'Concentrado', tone: 'high' as const };

  return (
    <div className="space-y-6">
      {/* Institutional Supplier Risk Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiCard
          label="Concentração de Fornecedores"
          tone={hhiBadge.tone === 'high' ? 'danger' : hhiBadge.tone === 'med' ? 'amber' : 'blue'}
          icon={<Layers className="w-3.5 h-3.5 text-[var(--rl-accent-blue)]" aria-hidden="true" />}
          badge={hhiBadge.label}
          badgeTone={hhiBadge.tone}
          value={
            summary.totalBilled > 0
              ? `${summary.hhi.toLocaleString('pt-BR')} HHI`
              : 'Sem dados'
          }
          benchmarkLeft={
            summary.top1
              ? `Top-1: ${summary.top1.name} (${summary.top1SharePct.toFixed(1).replace('.', ',')}%)`
              : 'Sem faturamento no corte'
          }
          benchmarkRight={`Top-3: ${summary.top3SharePct.toFixed(0)}%`}
          progressPct={summary.top3SharePct}
          progressTone={hhiBadge.tone === 'high' ? 'danger' : 'blue'}
        />

        <KpiCard
          label="Maior Risco Exposto"
          tone={summary.totalExposed > 0 ? 'danger' : 'emerald'}
          icon={
            <ShieldAlert
              className={`w-3.5 h-3.5 ${
                summary.totalExposed > 0 ? 'text-[var(--rl-risk-high)]' : 'text-[var(--rl-risk-low)]'
              }`}
              aria-hidden="true"
            />
          }
          badge={`${summary.totalOverdue} venc.`}
          badgeTone={summary.totalOverdue > 0 ? 'high' : 'low'}
          value={summary.topRisk ? brl(summary.topRisk.exposedBrl) : 'Sem dados'}
          benchmarkLeft={
            summary.topRisk
              ? `${summary.topRisk.name} · ${summary.topRisk.overduePending} pend.`
              : 'Sem exposição vencida'
          }
          benchmarkRight={`Total: ${brl(summary.totalExposed)}`}
          progressPct={summary.topRiskSharePct}
          progressTone={summary.totalExposed > 0 ? 'danger' : 'emerald'}
        />

        <KpiCard
          label="SLA & Confiabilidade (Wilson 95%)"
          tone={
            summary.totalDelivered === 0
              ? 'blue'
              : summary.weightedOnTimePct >= 85
              ? 'emerald'
              : summary.weightedOnTimePct >= 70
              ? 'amber'
              : 'danger'
          }
          icon={<Activity className="w-3.5 h-3.5 text-[var(--rl-risk-low)]" aria-hidden="true" />}
          badge={
            summary.totalDelivered === 0
              ? 'Sem desfecho'
              : summary.weightedOnTimePct >= 85
              ? 'SLA ≥ 85%'
              : summary.criticalCount > 0
              ? `${summary.criticalCount} crítico(s)`
              : 'Abaixo de 85%'
          }
          badgeTone={
            summary.totalDelivered === 0
              ? 'info'
              : summary.weightedOnTimePct >= 85
              ? 'low'
              : summary.weightedOnTimePct >= 70
              ? 'med'
              : 'high'
          }
          value={
            summary.totalDelivered > 0
              ? `${summary.weightedOnTimePct.toFixed(1).replace('.', ',')}%`
              : 'Sem desfecho'
          }
          benchmarkLeft={
            summary.smallSampleCount > 0
              ? `${summary.smallSampleCount} fornec. c/ n < 30`
              : `${summary.totalDelivered} entregas observadas`
          }
          benchmarkRight="Meta 85%"
          progressPct={summary.weightedOnTimePct}
          progressTone={
            summary.weightedOnTimePct >= 85
              ? 'emerald'
              : summary.weightedOnTimePct >= 70
              ? 'amber'
              : 'danger'
          }
          thresholdTickPct={85}
        />

        <KpiCard
          label="Exposição Cambial (Deriva FX)"
          tone="gold"
          icon={<AlertTriangle className="w-3.5 h-3.5 text-[var(--rl-accent-gold)]" aria-hidden="true" />}
          badge={summary.topFx ? `${summary.topFx.currency} · ${summary.topFx.name.split(' ')[0]}` : 'FX'}
          badgeTone={summary.netFxDrift > 0 ? 'gold' : 'low'}
          value={suppliers.length > 0 ? signedBrl(summary.netFxDrift) : 'Sem dados'}
          benchmarkLeft={`Faturado: ${brl(summary.totalBilled)}`}
          benchmarkRight={`Orç.: ${brl(summary.totalBudget)}`}
          progressPct={summary.topFxSharePct}
          progressTone="gold"
        />
      </div>

      {/* Suppliers Scorecard Table */}
      <div className="rl-panel p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-[var(--rl-text-primary)]">
              Desempenho dos Fornecedores (Clique em um Fornecedor para Cross-Filtering dos Pedidos)
            </h2>
            <p className="text-xs text-[var(--rl-text-subtle)] mt-0.5">
              {cutoffDate ? `Corte ${cutoffDate} · ` : ''}Wilson 95% entre entregues · meta SLA 85% · tendência acumulada dos últimos 6 cortes · pendentes excluídos da pontualidade
            </p>
          </div>
          {crossFilteredSupplier !== 'ALL' && (
            <button
              type="button"
              onClick={() => onToggleSupplier('ALL')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[6px] text-xs font-mono bg-[var(--rl-bg-elevated)] border border-[var(--rl-accent-gold)]/45 text-[var(--rl-accent-gold)] hover:bg-[var(--rl-bg-hover)] cursor-pointer focus-ring tab-transition"
            >
              <span>Limpar filtro: {crossFilteredSupplier}</span>
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
            <thead>
              <tr className="border-b border-[var(--rl-border)] text-[var(--rl-text-subtle)] text-[11px]">
                <th className="py-2.5 px-2 sm:px-2.5 font-sans">Fornecedor</th>
                <th className="py-2.5 px-2.5 hidden sm:table-cell">Risco / Tier</th>
                <th className="py-2.5 px-2.5 text-center hidden md:table-cell">Entregues</th>
                <th className="py-2.5 px-2 sm:px-2.5">Pontualidade</th>
                <th className="py-2.5 px-2.5 text-right hidden lg:table-cell">Atraso médio</th>
                <th className="py-2.5 px-2.5 text-center hidden lg:table-cell">Pendentes vencidos</th>
                <th className="py-2.5 px-2.5 w-52 hidden md:table-cell">Wilson 95%</th>
                <th className="py-2.5 px-2.5 text-center hidden xl:table-cell">Tendência 6m</th>
                <th className="py-2.5 px-2.5 text-right hidden xl:table-cell">Faturado / FX</th>
                <th className="py-2.5 px-2 sm:px-2.5 text-right">Valor Exposto</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--rl-hairline)]">
              {suppliers.map((s) => {
                const isSelected = crossFilteredSupplier === s.name;
                const tier = getSupplierTier(s);
                const smallSample = s.delivered > 0 && s.delivered < 30;
                const barWidth = Math.max(2, s.wilsonUpper - s.wilsonLower);

                return (
                  <tr
                    key={s.id}
                    role="button"
                    tabIndex={0}
                    aria-pressed={isSelected}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onToggleSupplier(isSelected ? 'ALL' : s.name);
                      }
                    }}
                    onClick={() => onToggleSupplier(isSelected ? 'ALL' : s.name)}
                    className={`cursor-pointer transition ${
                      isSelected
                        ? 'bg-[var(--rl-bg-elevated)] border-l-2 border-l-[var(--rl-accent-gold)]'
                        : 'hover:bg-[var(--rl-bg-elevated)]/55'
                    }`}
                  >
                    <td className="py-2.5 px-2 sm:px-2.5 font-sans">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-[var(--rl-text-primary)]">{s.name}</span>
                        <span className="text-[11px] font-mono text-[var(--rl-text-subtle)]">
                          ({s.currency})
                        </span>
                      </div>
                      <small className="block text-[var(--rl-text-muted)] mt-0.5">
                        {s.country} · {s.category}
                      </small>
                      <div className="flex flex-wrap items-center gap-1 mt-1 sm:hidden font-mono text-[10px]">
                        <span className={`px-1.5 py-0.5 rounded-[4px] border leading-none ${tier.cls}`}>
                          {tier.label}
                        </span>
                        {smallSample && (
                          <span className="px-1.5 py-0.5 rounded-[4px] border border-[var(--rl-border-light)] bg-[var(--rl-bg-deepest)] text-[var(--rl-text-subtle)] leading-none">
                            n &lt; 30
                          </span>
                        )}
                        <span className="text-[var(--rl-text-muted)]">
                          {s.delivered}/{s.totalOrders}
                        </span>
                      </div>
                    </td>

                    <td className="py-2.5 px-2.5 hidden sm:table-cell">
                      <div className="flex flex-wrap items-center gap-1 font-mono">
                        <span
                          className={`inline-flex items-center px-1.5 py-0.5 rounded-[4px] border text-[10px] leading-none whitespace-nowrap ${tier.cls}`}
                        >
                          {tier.label}
                        </span>
                        {smallSample && (
                          <span
                            title="Amostra pequena (< 30 entregas observadas): intervalo de Wilson amplo"
                            className="inline-flex items-center px-1.5 py-0.5 rounded-[4px] border border-[var(--rl-border-light)] bg-[var(--rl-bg-deepest)] text-[var(--rl-text-subtle)] text-[9px] leading-none whitespace-nowrap"
                          >
                            n &lt; 30
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="py-2.5 px-2.5 text-center text-[var(--rl-text-body)] hidden md:table-cell">
                      {s.delivered}/{s.totalOrders}
                    </td>

                    <td className="py-2.5 px-2 sm:px-2.5">
                      <span className="font-bold text-[var(--rl-text-primary)]">
                        {s.delivered
                          ? `${s.onTimePct.toFixed(1).replace('.', ',')}%`
                          : 'Sem desfecho'}
                      </span>
                      <small className="block md:hidden text-[10px] text-[var(--rl-text-muted)] mt-0.5">
                        {s.delivered
                          ? `[${s.wilsonLower.toFixed(0)}–${s.wilsonUpper.toFixed(0)}%] · ${s.avgDelayDays
                              .toFixed(1)
                              .replace('.', ',')}d`
                          : 'Sem entregas'}
                      </small>
                    </td>

                    <td className="py-2.5 px-2.5 text-right text-[var(--rl-text-body)] hidden lg:table-cell">
                      {s.delivered ? `${s.avgDelayDays.toFixed(1).replace('.', ',')} d` : '—'}
                    </td>

                    <td
                      className={`py-2.5 px-2.5 text-center font-semibold hidden lg:table-cell ${
                        s.overduePending > 0
                          ? 'text-[var(--rl-accent-gold)]'
                          : 'text-[var(--rl-text-muted)]'
                      }`}
                    >
                      {s.overduePending}
                    </td>

                    <td className="py-2.5 px-2.5 hidden md:table-cell">
                      {s.delivered === 0 ? (
                        <div className="space-y-1">
                          <div className="w-full h-2 bg-[var(--rl-bg-deepest)] border border-[var(--rl-border)] rounded-[3px] relative overflow-hidden">
                            <span
                              aria-hidden="true"
                              className="absolute top-0 bottom-0 w-0.5 bg-[var(--rl-text-primary)]/40"
                              style={{ left: '85%' }}
                            />
                          </div>
                          <span className="block text-[10px] text-[var(--rl-text-muted)]">
                            Sem desfecho
                          </span>
                        </div>
                      ) : (
                        <div className="space-y-1">
                          <div
                            className="w-full h-2 bg-[var(--rl-bg-deepest)] border border-[var(--rl-border)] rounded-[3px] relative overflow-hidden"
                            title={`IC Wilson 95%: ${s.wilsonLower.toFixed(1)}% – ${s.wilsonUpper.toFixed(1)}% (Meta 85%)`}
                          >
                            <div
                              className="absolute top-0 bottom-0 bg-[#5B8DEF]/45 animate-wilson-bar"
                              style={{
                                left: `${s.wilsonLower}%`,
                                width: `${barWidth}%`,
                              }}
                            />
                            <div
                              className="absolute top-0 bottom-0 w-1 bg-[var(--rl-accent-gold)]"
                              style={{ left: `${Math.min(99, Math.max(0, s.onTimePct))}%` }}
                            />
                            <span
                              aria-hidden="true"
                              className="absolute top-0 bottom-0 w-0.5 bg-[var(--rl-text-primary)]/70"
                              style={{ left: '85%' }}
                            />
                          </div>
                          <span className="block text-[10px] text-[var(--rl-text-subtle)]">
                            [{s.wilsonLower.toFixed(0)}% – {s.wilsonUpper.toFixed(0)}%]
                          </span>
                        </div>
                      )}
                    </td>

                    <td className="py-2.5 px-2.5 text-center hidden xl:table-cell">
                      <svg width="64" height="18" className="inline-block" aria-hidden="true">
                        {s.sparkline.length === 1 ? (
                          <circle
                            cx={6}
                            cy={16 - (s.sparkline[0] / 100) * 14}
                            r={2.5}
                            fill={s.onTimePct < 40 ? '#D4B483' : '#5B8DEF'}
                          />
                        ) : (
                          <polyline
                            fill="none"
                            stroke={s.onTimePct < 40 ? '#D4B483' : '#5B8DEF'}
                            strokeWidth="1.8"
                            points={s.sparkline
                              .map((v, idx) => `${idx * 11},${16 - (v / 100) * 14}`)
                              .join(' ')}
                          />
                        )}
                      </svg>
                    </td>

                    <td className="py-2.5 px-2.5 text-right hidden xl:table-cell">
                      <span className="block text-[var(--rl-text-primary)]">{brl(s.billedBrl)}</span>
                      <span
                        className={`block text-[10px] ${
                          s.fxDriftBrl > 0
                            ? 'text-[var(--rl-accent-gold)]'
                            : s.fxDriftBrl < 0
                            ? 'text-[var(--rl-risk-low)]'
                            : 'text-[var(--rl-text-muted)]'
                        }`}
                      >
                        FX {signedBrl(s.fxDriftBrl)}
                      </span>
                    </td>

                    <td
                      className={`py-2.5 px-2 sm:px-2.5 text-right font-bold ${
                        s.exposedBrl > 0
                          ? 'text-[var(--rl-accent-gold)]'
                          : 'text-[var(--rl-text-muted)]'
                      }`}
                    >
                      {brl(s.exposedBrl)}
                      <small className="block xl:hidden text-[10px] font-normal text-[var(--rl-text-subtle)] mt-0.5">
                        FX {signedBrl(s.fxDriftBrl)}
                      </small>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Purchase Orders Table */}
      <div className="rl-panel p-4 sm:p-5 space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-[var(--rl-text-primary)] mb-1">
            Pedidos e Pagamentos (Clique em qualquer linha para abrir a Gaveta Lateral de Raio-X do Pedido)
          </h3>
          <p className="text-xs text-[var(--rl-text-subtle)]">
            Inspecione o câmbio sintético de base e de faturamento e a decomposição Shapley individual
          </p>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row gap-2 flex-1">
            <div className="relative flex-1 max-w-sm">
              <Search
                className="w-3.5 h-3.5 text-[var(--rl-text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="orderSearch"
                type="search"
                aria-label="Buscar pedido por PO, SKU ou fornecedor"
                value={orderSearch}
                onChange={(e) => onOrderSearchChange(e.target.value)}
                placeholder="Buscar por PO, SKU ou fornecedor..."
                className="w-full bg-[var(--rl-bg-deepest)] border border-[var(--rl-border-light)] rounded-[6px] pl-8 pr-3 py-1.5 text-xs font-mono text-[var(--rl-text-primary)] placeholder:text-[var(--rl-text-muted)] focus-ring"
              />
            </div>

            {/* Mobile sort control synced with orderSort / onToggleSort */}
            <div className="flex items-center gap-1.5 md:hidden">
              <label htmlFor="mobileOrderSort" className="sr-only">
                Ordenar pedidos por
              </label>
              <select
                id="mobileOrderSort"
                aria-label="Ordenar pedidos por"
                value={orderSort.key}
                onChange={(e) => onToggleSort(e.target.value as OrderSortKey)}
                className="flex-1 bg-[var(--rl-bg-deepest)] border border-[var(--rl-border-light)] rounded-[6px] px-2.5 py-1.5 text-xs font-mono text-[var(--rl-text-primary)] focus-ring"
              >
                {(Object.keys(SORT_LABELS) as OrderSortKey[]).map((key) => (
                  <option key={key} value={key}>
                    Ordenar: {SORT_LABELS[key]}
                  </option>
                ))}
              </select>
              <button
                type="button"
                aria-label={`Inverter direção da ordenação (${orderSort.dir === 'asc' ? 'crescente' : 'decrescente'})`}
                onClick={() => onToggleSort(orderSort.key)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[6px] border border-[var(--rl-border-light)] bg-[var(--rl-bg-deep)] text-[11px] font-mono text-[var(--rl-accent-gold)] focus-ring"
              >
                <ArrowUpDown className="w-3 h-3" aria-hidden="true" />
                {orderSort.dir === 'asc' ? 'ASC' : 'DESC'}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(STATUS_LABELS) as OrderStatusFilter[]).map((st) => {
              const active = orderStatusFilter === st;
              return (
                <button
                  key={st}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onOrderStatusChange(st)}
                  className={`px-2.5 py-1 rounded-[6px] text-[11px] font-mono border cursor-pointer tab-transition focus-ring ${
                    active
                      ? 'bg-[var(--rl-bg-elevated)] border-[var(--rl-accent-gold)] text-[var(--rl-accent-gold)]'
                      : 'bg-[var(--rl-bg-deep)] border-[var(--rl-border)] text-[var(--rl-text-subtle)] hover:text-[var(--rl-text-primary)]'
                  }`}
                >
                  {STATUS_LABELS[st]} ({orderStatusCounts[st]})
                </button>
              );
            })}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
            <thead>
              <tr className="border-b border-[var(--rl-border)] text-[var(--rl-text-subtle)]">
                <SortableTh sortKey="poId" currentSort={orderSort} onToggle={onToggleSort}>
                  PO ID
                </SortableTh>
                <th className="py-2.5 px-2.5 border-b border-[var(--rl-border)] text-left font-mono text-xs text-[var(--rl-text-subtle)] hidden md:table-cell">
                  Fornecedor
                </th>
                <SortableTh
                  sortKey="orderDate"
                  currentSort={orderSort}
                  onToggle={onToggleSort}
                  className="hidden lg:table-cell"
                >
                  Data Pedido
                </SortableTh>
                <th className="py-2.5 px-2.5 border-b border-[var(--rl-border)] text-left font-mono text-xs text-[var(--rl-text-subtle)] hidden xl:table-cell">
                  Moeda / PTAX
                </th>
                <SortableTh
                  sortKey="budgetBrl"
                  currentSort={orderSort}
                  onToggle={onToggleSort}
                  align="right"
                  className="hidden lg:table-cell"
                >
                  Orçado
                </SortableTh>
                <SortableTh
                  sortKey="billedBrl"
                  currentSort={orderSort}
                  onToggle={onToggleSort}
                  align="right"
                >
                  Faturado
                </SortableTh>
                <SortableTh
                  sortKey="shapleyFxBrl"
                  currentSort={orderSort}
                  onToggle={onToggleSort}
                  align="right"
                  className="hidden md:table-cell"
                >
                  Shapley FX
                </SortableTh>
                <SortableTh
                  sortKey="delayDays"
                  currentSort={orderSort}
                  onToggle={onToggleSort}
                  align="right"
                  className="hidden md:table-cell"
                >
                  Atraso
                </SortableTh>
                <th className="py-2.5 px-2 sm:px-2.5 border-b border-[var(--rl-border)] text-left font-mono text-xs text-[var(--rl-text-subtle)]">
                  Status
                </th>
                <th className="py-2.5 px-2.5 border-b border-[var(--rl-border)] text-left font-mono text-xs text-[var(--rl-text-subtle)] hidden sm:table-cell">
                  Ação
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--rl-hairline)]">
              {visibleOrders.slice(0, orderLimit).map((po) => {
                const isActiveRow = drawerOrderPoId === po.poId;
                const fcyNotional = po.actualQty * po.actualPrice;

                return (
                  <tr
                    key={po.poId}
                    role="button"
                    tabIndex={0}
                    aria-pressed={isActiveRow}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onOpenDrawer(po);
                      }
                    }}
                    onClick={() => onOpenDrawer(po)}
                    className={`cursor-pointer transition ${
                      isActiveRow
                        ? 'bg-[var(--rl-bg-elevated)] border-l-2 border-l-[var(--rl-accent-gold)]'
                        : 'hover:bg-[var(--rl-bg-elevated)]'
                    }`}
                  >
                    <td className="py-2.5 px-2 sm:px-2.5 font-bold text-[var(--rl-text-primary)]">
                      {po.poId}
                      <small className="block text-[10px] font-normal text-[var(--rl-text-muted)]">
                        {po.sku} · {po.currency}
                      </small>
                      <small className="block md:hidden text-[10px] font-sans font-normal text-[var(--rl-text-subtle)] mt-0.5">
                        {po.supplier} · {po.orderDate}
                      </small>
                    </td>

                    <td className="py-2.5 px-2.5 font-sans text-[var(--rl-text-body)] hidden md:table-cell">
                      <span className="block">{po.supplier}</span>
                      <small className="block xl:hidden text-[10px] font-mono text-[var(--rl-text-muted)]">
                        {po.currency} · {po.ptaxOrderDate.toFixed(4)} → {po.ptaxInvoiceDate.toFixed(4)}
                      </small>
                    </td>

                    <td className="py-2.5 px-2.5 text-[var(--rl-text-subtle)] hidden lg:table-cell">
                      {po.orderDate}
                    </td>

                    <td className="py-2.5 px-2.5 hidden xl:table-cell">
                      <span className="block text-[var(--rl-text-body)]">
                        {po.currency}{' '}
                        {fcyNotional.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}
                      </span>
                      <small className="block text-[10px] text-[var(--rl-text-muted)]">
                        {po.ptaxOrderDate.toFixed(4)} → {po.ptaxInvoiceDate.toFixed(4)}
                      </small>
                    </td>

                    <td className="py-2.5 px-2.5 text-right text-[var(--rl-text-subtle)] hidden lg:table-cell">
                      {brl(po.budgetBrl)}
                    </td>

                    <td className="py-2.5 px-2 sm:px-2.5 text-right">
                      <span className="text-[var(--rl-text-primary)] font-bold block">
                        {brl(po.billedBrl)}
                      </span>
                      <small className="block md:hidden text-[10px] text-[var(--rl-accent-gold)]">
                        FX {signedBrl(po.shapleyFxBrl)}
                      </small>
                    </td>

                    <td
                      className={`py-2.5 px-2.5 text-right hidden md:table-cell ${
                        po.shapleyFxBrl > 0
                          ? 'text-[var(--rl-accent-gold)]'
                          : po.shapleyFxBrl < 0
                          ? 'text-[var(--rl-risk-low)]'
                          : 'text-[var(--rl-text-muted)]'
                      }`}
                    >
                      {signedBrl(po.shapleyFxBrl)}
                    </td>

                    <td className="py-2.5 px-2.5 text-right text-[var(--rl-text-body)] hidden md:table-cell">
                      {po.delayDays} d
                    </td>

                    <td className="py-2.5 px-2 sm:px-2.5">
                      <StatusBadge status={po.status} compact />
                      <small className="block sm:hidden text-[10px] text-[var(--rl-accent-blue)] mt-1">
                        {isActiveRow ? 'Aberto •' : 'Abrir →'}
                      </small>
                    </td>

                    <td className="py-2.5 px-2.5 text-[var(--rl-accent-blue)] underline hidden sm:table-cell whitespace-nowrap">
                      {isActiveRow ? 'Em inspeção →' : 'Abrir Raio-X →'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {visibleOrders.length === 0 && (
            <p className="py-6 text-xs text-[var(--rl-text-subtle)]">
              Nenhum pedido corresponde à busca ou filtro de status selecionado.
            </p>
          )}

          <div className="flex gap-4 items-center text-xs mt-4 text-[var(--rl-text-subtle)]">
            {Math.min(orderLimit, visibleOrders.length)} de {visibleOrders.length} pedidos
            {orderLimit < visibleOrders.length && (
              <button
                type="button"
                className="border border-[var(--rl-border-light)] px-3 py-1.5 rounded-[6px] text-[var(--rl-accent-gold)] hover:bg-[var(--rl-bg-elevated)] cursor-pointer focus-ring"
                onClick={onLoadMore}
              >
                Carregar mais 30
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
