import React from 'react';
import { Search } from 'lucide-react';
import type {
  OrderSortKey,
  OrderSortState,
  OrderStatusFilter,
  PurchaseOrderDetail,
  SupplierEntry,
} from '../types';
import { STATUS_LABELS } from '../types';
import { brl, signedBrl } from '../data.mjs';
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
}: SuppliersOrdersViewProps) {
  return (
    <div className="space-y-6">
      {/* Suppliers Scorecard Table */}
      <div className="rl-panel p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h2 className="text-sm font-semibold text-[var(--rl-text-primary)]">
              Desempenho dos Fornecedores (Clique em um Fornecedor para Cross-Filtering dos Pedidos)
            </h2>
            <p className="text-xs text-[var(--rl-text-subtle)] mt-0.5">
              Wilson 95% entre entregues · tendência acumulada dos últimos 6 cortes · pendentes excluídos da pontualidade
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
            <thead>
              <tr className="border-b border-[var(--rl-border)] text-[var(--rl-text-subtle)] text-[11px]">
                <th className="py-2.5 px-2.5 font-sans">Fornecedor</th>
                <th className="py-2.5 px-2.5 text-center">Entregues</th>
                <th className="py-2.5 px-2.5">Pontualidade</th>
                <th className="py-2.5 px-2.5 text-right">Atraso médio</th>
                <th className="py-2.5 px-2.5 text-center">Pendentes vencidos</th>
                <th className="py-2.5 px-2.5 w-60">Wilson 95%</th>
                <th className="py-2.5 px-2.5 text-center">Tendência 6m</th>
                <th className="py-2.5 px-2.5 text-right">Valor Exposto</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--rl-hairline)]">
              {suppliers.map((s) => {
                const isSelected = crossFilteredSupplier === s.name;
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
                        ? 'bg-[var(--rl-bg-elevated)]'
                        : 'hover:bg-[var(--rl-bg-elevated)]/55'
                    }`}
                  >
                    <td className="py-2.5 px-2.5 font-sans">
                      <span className="font-semibold text-[var(--rl-text-primary)]">{s.name}</span>{' '}
                      <span className="text-[11px] text-[var(--rl-text-subtle)]">
                        ({s.currency})
                      </span>
                      <small className="block text-[var(--rl-text-muted)] mt-0.5">{s.country}</small>
                    </td>
                    <td className="py-2.5 px-2.5 text-center text-[var(--rl-text-body)]">
                      {s.delivered}/{s.totalOrders}
                    </td>
                    <td className="py-2.5 px-2.5 font-bold text-[var(--rl-text-primary)]">
                      {s.delivered
                        ? `${s.onTimePct.toFixed(1).replace('.', ',')}%`
                        : 'Sem desfecho'}
                    </td>
                    <td className="py-2.5 px-2.5 text-right text-[var(--rl-text-body)]">
                      {s.delivered ? `${s.avgDelayDays.toFixed(1).replace('.', ',')} d` : '—'}
                    </td>
                    <td
                      className={`py-2.5 px-2.5 text-center font-semibold ${
                        s.overduePending > 0
                          ? 'text-[var(--rl-accent-gold)]'
                          : 'text-[var(--rl-text-muted)]'
                      }`}
                    >
                      {s.overduePending}
                    </td>
                    <td className="py-2.5 px-2.5">
                      <div className="w-full h-2 bg-[var(--rl-bg-deepest)] border border-[var(--rl-border)] rounded-[3px] relative overflow-hidden">
                        <div
                          className="absolute top-0 bottom-0 bg-[#5B8DEF]/45 animate-wilson-bar"
                          style={{
                            left: `${s.wilsonLower}%`,
                            width: `${s.wilsonUpper - s.wilsonLower}%`,
                          }}
                        />
                        <div
                          className="absolute top-0 bottom-0 w-1 bg-[var(--rl-accent-gold)]"
                          style={{ left: `${s.onTimePct}%` }}
                        />
                      </div>
                    </td>
                    <td className="py-2.5 px-2.5 text-center">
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
                    <td className="py-2.5 px-2.5 text-right font-bold text-[var(--rl-accent-gold)]">
                      {brl(s.exposedBrl)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Purchase Orders Table */}
      <div className="rl-panel p-5 space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-[var(--rl-text-primary)] mb-1">
            Pedidos e Pagamentos (Clique em qualquer linha para abrir a Gaveta Lateral de Raio-X do Pedido)
          </h3>
          <p className="text-xs text-[var(--rl-text-subtle)]">
            Inspecione o câmbio sintético de base e de faturamento e a decomposição Shapley individual
          </p>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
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
                <th className="py-2.5 px-2.5 border-b border-[var(--rl-border)] text-left font-mono text-xs text-[var(--rl-text-subtle)]">
                  Fornecedor
                </th>
                <SortableTh sortKey="orderDate" currentSort={orderSort} onToggle={onToggleSort}>
                  Data Pedido
                </SortableTh>
                <SortableTh
                  sortKey="budgetBrl"
                  currentSort={orderSort}
                  onToggle={onToggleSort}
                  align="right"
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
                >
                  Shapley FX
                </SortableTh>
                <SortableTh
                  sortKey="delayDays"
                  currentSort={orderSort}
                  onToggle={onToggleSort}
                  align="right"
                >
                  Atraso
                </SortableTh>
                <th className="py-2.5 px-2.5 border-b border-[var(--rl-border)] text-left font-mono text-xs text-[var(--rl-text-subtle)]">
                  Status
                </th>
                <th className="py-2.5 px-2.5 border-b border-[var(--rl-border)] text-left font-mono text-xs text-[var(--rl-text-subtle)]">
                  Ação
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--rl-hairline)]">
              {visibleOrders.slice(0, orderLimit).map((po) => (
                <tr
                  key={po.poId}
                  role="button"
                  tabIndex={0}
                  aria-pressed={drawerOrderPoId === po.poId}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onOpenDrawer(po);
                    }
                  }}
                  onClick={() => onOpenDrawer(po)}
                  className="hover:bg-[var(--rl-bg-elevated)] cursor-pointer transition"
                >
                  <td className="py-2.5 px-2.5 font-bold text-[var(--rl-text-primary)]">
                    {po.poId}
                    <small className="block text-[10px] font-normal text-[var(--rl-text-muted)]">
                      {po.sku}
                    </small>
                  </td>
                  <td className="py-2.5 px-2.5 font-sans text-[var(--rl-text-body)]">
                    {po.supplier}
                  </td>
                  <td className="py-2.5 px-2.5 text-[var(--rl-text-subtle)]">{po.orderDate}</td>
                  <td className="py-2.5 px-2.5 text-right text-[var(--rl-text-subtle)]">
                    {brl(po.budgetBrl)}
                  </td>
                  <td className="py-2.5 px-2.5 text-right text-[var(--rl-text-primary)] font-bold">
                    {brl(po.billedBrl)}
                  </td>
                  <td className="py-2.5 px-2.5 text-right text-[var(--rl-accent-gold)]">
                    {signedBrl(po.shapleyFxBrl)}
                  </td>
                  <td className="py-2.5 px-2.5 text-right text-[var(--rl-text-body)]">
                    {po.delayDays} d
                  </td>
                  <td className="py-2.5 px-2.5">
                    <StatusBadge status={po.status} compact />
                  </td>
                  <td className="py-2.5 px-2.5 text-[var(--rl-accent-blue)] underline">
                    Abrir Raio-X →
                  </td>
                </tr>
              ))}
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
