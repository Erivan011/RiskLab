import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Clock, X } from 'lucide-react';
import type { PurchaseOrderDetail } from '../types';
import { brl, signedBrl } from '../data.mjs';
import { StatusBadge } from './StatusBadge';

interface OrderDrawerProps {
  order: PurchaseOrderDetail | null;
  onClose: () => void;
  cutoffDate?: string;
}

type StageTone = 'done' | 'warn' | 'danger' | 'pending';

interface LifecycleStage {
  id: string;
  step: string;
  label: string;
  dateLabel: string;
  tone: StageTone;
  statusText: string;
  detail: string;
}

const STAGE_STYLES: Record<
  StageTone,
  { dot: string; ring: string; badge: string; text: string }
> = {
  done: {
    dot: 'bg-[var(--rl-risk-low)]',
    ring: 'border-[var(--rl-risk-low-bd)] bg-[var(--rl-risk-low-bg)] text-[var(--rl-risk-low)]',
    badge: 'bg-[var(--rl-risk-low-bg)] border-[var(--rl-risk-low-bd)] text-[var(--rl-risk-low)]',
    text: 'text-[var(--rl-risk-low)]',
  },
  warn: {
    dot: 'bg-[var(--rl-risk-med)]',
    ring: 'border-[var(--rl-risk-med-bd)] bg-[var(--rl-risk-med-bg)] text-[var(--rl-risk-med)]',
    badge: 'bg-[var(--rl-risk-med-bg)] border-[var(--rl-risk-med-bd)] text-[var(--rl-risk-med)]',
    text: 'text-[var(--rl-risk-med)]',
  },
  danger: {
    dot: 'bg-[var(--rl-risk-high)]',
    ring: 'border-[var(--rl-risk-high-bd)] bg-[var(--rl-risk-high-bg)] text-[var(--rl-risk-high)]',
    badge: 'bg-[var(--rl-risk-high-bg)] border-[var(--rl-risk-high-bd)] text-[var(--rl-risk-high)]',
    text: 'text-[var(--rl-risk-high)]',
  },
  pending: {
    dot: 'bg-[var(--rl-accent-blue)]',
    ring: 'border-[var(--rl-risk-info-bd)] bg-[var(--rl-risk-info-bg)] text-[var(--rl-risk-info)]',
    badge: 'bg-[var(--rl-risk-info-bg)] border-[var(--rl-risk-info-bd)] text-[var(--rl-risk-info)]',
    text: 'text-[var(--rl-risk-info)]',
  },
};

function diffDays(fromIso: string, toIso: string): number | null {
  const a = Date.parse(fromIso);
  const b = Date.parse(toIso);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.round((b - a) / 86_400_000);
}

export function OrderDrawer({ order, onClose, cutoffDate }: OrderDrawerProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  const defaultStageIdx = order ? (order.paidDate ? 4 : order.deliveryDate ? 3 : 2) : 0;
  const [selectedStageIdx, setSelectedStageIdx] = useState<number>(defaultStageIdx);

  useEffect(() => {
    if (!order) return;
    setSelectedStageIdx(order.paidDate ? 4 : order.deliveryDate ? 3 : 2);
  }, [order?.poId, order?.paidDate, order?.deliveryDate]);

  useEffect(() => {
    if (!order || typeof document === 'undefined') return;

    const rafId =
      typeof requestAnimationFrame === 'function'
        ? requestAnimationFrame(() => {
            closeBtnRef.current?.focus();
          })
        : null;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key === 'Tab' && panelRef.current) {
        const focusables = Array.from(
          panelRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement as HTMLElement | null;
        if (e.shiftKey && (active === first || !panelRef.current.contains(active))) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && active === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      if (rafId !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafId);
      }
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [order, onClose]);

  const stages = useMemo<LifecycleStage[]>(() => {
    if (!order) return [];
    const leadDays = diffDays(order.orderDate, order.promisedDate);
    const refDate = cutoffDate ?? order.dueDate;
    const dueDelta = diffDays(order.dueDate, refDate);
    const paidVsDue = order.paidDate ? diffDays(order.dueDate, order.paidDate) : null;

    const deliveryTone: StageTone =
      order.status === 'OVERDUE_PENDING'
        ? 'danger'
        : order.status === 'DELIVERED_LATE'
        ? 'warn'
        : order.deliveryDate
        ? 'done'
        : 'pending';

    const duePassedUnpaid = !order.paidDate && Boolean(cutoffDate && cutoffDate > order.dueDate);
    const dueTone: StageTone = order.paidDate
      ? paidVsDue !== null && paidVsDue > 0
        ? 'warn'
        : 'done'
      : duePassedUnpaid
      ? 'danger'
      : 'pending';

    const paidTone: StageTone = order.paidDate
      ? paidVsDue !== null && paidVsDue > 0
        ? 'warn'
        : 'done'
      : duePassedUnpaid
      ? 'danger'
      : 'pending';

    return [
      {
        id: 'order',
        step: '1',
        label: 'Pedido',
        dateLabel: order.orderDate,
        tone: 'done',
        statusText: 'Emitido',
        detail: `Ordem emitida em ${order.orderDate} (${order.currency} · PTAX base R$ ${order.ptaxOrderDate.toFixed(
          4
        )}).`,
      },
      {
        id: 'promised',
        step: '2',
        label: 'Promessa',
        dateLabel: order.promisedDate,
        tone: order.delayDays > 0 ? 'warn' : 'done',
        statusText: leadDays !== null ? `Prazo ${leadDays}d` : 'SLA acordado',
        detail: `Entrega prometida para ${order.promisedDate}${
          leadDays !== null ? ` (janela contratada de ${leadDays} dias)` : ''
        }.`,
      },
      {
        id: 'delivery',
        step: '3',
        label: 'Entrega',
        dateLabel: order.deliveryDate ?? 'Pendente',
        tone: deliveryTone,
        statusText:
          order.status === 'DELIVERED_ON_TIME'
            ? 'No prazo'
            : order.status === 'DELIVERED_LATE'
            ? `+${order.delayDays}d atraso`
            : order.status === 'OVERDUE_PENDING'
            ? `Vencida (+${order.delayDays}d)`
            : 'Em trânsito',
        detail: order.deliveryDate
          ? order.delayDays > 0
            ? `Recebimento observado em ${order.deliveryDate} com atraso físico de ${order.delayDays} dia(s) frente à promessa.`
            : `Recebimento concluído em ${order.deliveryDate} dentro do SLA acordado.`
          : `Sem entrega observada até o corte${cutoffDate ? ` (${cutoffDate})` : ''}; desvio atual de ${
              order.delayDays
            } dia(s).`,
      },
      {
        id: 'due',
        step: '4',
        label: 'Vencimento',
        dateLabel: order.dueDate,
        tone: dueTone,
        statusText: duePassedUnpaid
          ? `Vencido ${dueDelta !== null && dueDelta > 0 ? `+${dueDelta}d` : ''}`
          : order.paidDate
          ? 'Quitado'
          : 'A vencer',
        detail: duePassedUnpaid
          ? `Título venceu em ${order.dueDate}${
              dueDelta !== null && dueDelta > 0 ? ` (${dueDelta}d além do vencimento no corte ${refDate})` : ''
            }.`
          : `Vencimento financeiro programado para ${order.dueDate}.`,
      },
      {
        id: 'paid',
        step: '5',
        label: 'Liquidação',
        dateLabel: order.paidDate ?? 'Em aberto',
        tone: paidTone,
        statusText: order.paidDate
          ? paidVsDue !== null && paidVsDue > 0
            ? `Pago +${paidVsDue}d`
            : 'Liquidado'
          : duePassedUnpaid
          ? 'Em atraso'
          : 'Em aberto',
        detail: order.paidDate
          ? `Pagamento observado em ${order.paidDate} · PTAX faturada R$ ${order.ptaxInvoiceDate.toFixed(
              4
            )}.`
          : `Fatura em aberto no corte${cutoffDate ? ` (${cutoffDate})` : ''} · exposição ${brl(
              order.billedBrl
            )}.`,
      },
    ];
  }, [order, cutoffDate]);

  const shapleyFactors = useMemo(() => {
    if (!order) return [];
    return [
      { key: 'fx', label: 'Câmbio (FX)', value: order.shapleyFxBrl, color: '#D4B483' },
      { key: 'price', label: 'Preço', value: order.shapleyPriceBrl, color: '#2DD4BF' },
      { key: 'vol', label: 'Volume', value: order.shapleyVolBrl, color: '#5B8DEF' },
      { key: 'mix', label: 'Composição', value: order.shapleyMixBrl, color: '#94A3B8' },
    ];
  }, [order]);

  if (!order) return null;

  const activeStage = stages[selectedStageIdx] ?? stages[0];
  const totalAbsShapley = shapleyFactors.reduce((a, f) => a + Math.abs(f.value), 0);
  const maxAbsShapley = Math.max(1, ...shapleyFactors.map((f) => Math.abs(f.value)));
  const netDeltaBrl = order.billedBrl - order.budgetBrl;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Raio-X do pedido"
      aria-labelledby="order-drawer-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 bg-black/60 backdrop-blur-xs z-40 flex justify-end"
    >
      <div
        ref={panelRef}
        className="w-full sm:max-w-lg bg-[var(--rl-bg-deep)] border-l border-[var(--rl-border)] h-full p-4 sm:p-6 flex flex-col justify-between animate-panel overflow-y-auto overflow-x-hidden custom-scrollbar"
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2 pb-4 border-b border-[var(--rl-border)]">
            <div className="min-w-0">
              <span className="text-[10px] font-mono uppercase tracking-wider text-[var(--rl-accent-gold)]">
                RAIO-X DE AUDITORIA DO PEDIDO
              </span>
              <div className="flex flex-wrap items-center gap-2 mt-0.5">
                <h3
                  id="order-drawer-title"
                  className="text-lg font-bold font-mono text-[var(--rl-text-primary)] truncate"
                >
                  {order.poId}
                </h3>
                <StatusBadge status={order.status} compact />
              </div>
            </div>
            <button
              ref={closeBtnRef}
              type="button"
              onClick={onClose}
              className="p-1.5 rounded bg-[var(--rl-bg-card)] hover:bg-[var(--rl-bg-elevated)] text-[var(--rl-text-subtle)] hover:text-[var(--rl-text-primary)] cursor-pointer focus-ring shrink-0"
              aria-label="Fechar detalhamento"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          {/* Interactive 5-Stage Order Lifecycle Stepper */}
          <div className="p-3.5 rounded-[8px] bg-[var(--rl-bg-card)] border border-[var(--rl-border)] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-mono uppercase tracking-wider text-[var(--rl-text-subtle)]">
                Ciclo de Vida do Pedido (5 Etapas)
              </span>
              {cutoffDate && (
                <span className="text-[10px] font-mono text-[var(--rl-text-muted)]">
                  Corte: {cutoffDate}
                </span>
              )}
            </div>

            <div className="grid grid-cols-5 gap-1.5" role="group" aria-label="Etapas do ciclo de vida">
              {stages.map((stage, idx) => {
                const isActive = idx === selectedStageIdx;
                const st = STAGE_STYLES[stage.tone];
                const Icon =
                  stage.tone === 'done'
                    ? CheckCircle2
                    : stage.tone === 'danger'
                    ? AlertCircle
                    : Clock;
                return (
                  <button
                    key={stage.id}
                    type="button"
                    aria-pressed={isActive}
                    aria-label={`${stage.step}. ${stage.label}: ${stage.dateLabel} (${stage.statusText})`}
                    onClick={() => setSelectedStageIdx(idx)}
                    className={`p-1.5 sm:p-2 rounded-[6px] border text-left transition cursor-pointer focus-ring min-w-0 ${
                      isActive
                        ? 'bg-[var(--rl-bg-elevated)] border-[var(--rl-accent-gold)]'
                        : 'bg-[var(--rl-bg-deepest)] border-[var(--rl-border)] hover:border-[var(--rl-border-light)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={`inline-flex items-center justify-center w-4 h-4 rounded-full border text-[9px] font-mono ${st.ring}`}
                      >
                        {stage.step}
                      </span>
                      <Icon className={`w-3 h-3 shrink-0 ${st.text}`} aria-hidden="true" />
                    </div>
                    <div className="mt-1.5 text-[10px] font-sans font-medium text-[var(--rl-text-primary)] truncate">
                      {stage.label}
                    </div>
                    <div className="text-[9px] font-mono tabular-nums text-[var(--rl-text-muted)] truncate">
                      {stage.dateLabel}
                    </div>
                  </button>
                );
              })}
            </div>

            {activeStage && (
              <div className="rounded-[6px] bg-[var(--rl-bg-deepest)] border border-[var(--rl-hairline)] p-2.5 space-y-1">
                <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                  <span className="font-semibold text-[var(--rl-text-primary)]">
                    Etapa {activeStage.step} · {activeStage.label}
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded-[4px] border text-[10px] leading-none ${
                      STAGE_STYLES[activeStage.tone].badge
                    }`}
                  >
                    {activeStage.statusText}
                  </span>
                </div>
                <p className="text-[11px] text-[var(--rl-text-subtle)] leading-relaxed">
                  {activeStage.detail}
                </p>
              </div>
            )}
          </div>

          <div className="space-y-3 font-mono text-xs tabular-nums">
            <div className="p-3.5 rounded-[8px] bg-[var(--rl-bg-card)] border border-[var(--rl-border)] space-y-2">
              <div className="flex justify-between gap-2">
                <span className="text-[var(--rl-text-subtle)]">Fornecedor:</span>
                <span className="text-[var(--rl-text-primary)] font-bold text-right">
                  {order.supplier} ({order.currency})
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[var(--rl-text-subtle)]">País de origem:</span>
                <span>{order.country}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[var(--rl-text-subtle)]">SKU / Categoria:</span>
                <span className="text-[var(--rl-text-primary)] text-right">
                  {order.sku} · {order.category}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[var(--rl-text-subtle)]">Quantidade (Orç. → Real.):</span>
                <span className="text-[var(--rl-text-primary)]">
                  {order.budgetQty.toLocaleString('pt-BR')} →{' '}
                  {order.actualQty.toLocaleString('pt-BR')}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[var(--rl-text-subtle)]">
                  Preço Unitário ({order.currency}):
                </span>
                <span className="text-[var(--rl-text-primary)]">
                  {order.budgetPrice.toFixed(2)} → {order.actualPrice.toFixed(2)}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[var(--rl-text-subtle)]">Data do Pedido:</span>
                <span className="text-[var(--rl-text-primary)]">{order.orderDate}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[var(--rl-text-subtle)]">Promessa de Entrega:</span>
                <span className="text-[var(--rl-text-primary)]">{order.promisedDate}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[var(--rl-text-subtle)]">Entrega Observada:</span>
                <span className="text-[var(--rl-text-primary)]">
                  {order.deliveryDate ?? 'Pendente no corte'}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[var(--rl-text-subtle)]">Vencimento:</span>
                <span className="text-[var(--rl-text-primary)]">{order.dueDate}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[var(--rl-text-subtle)]">Pagamento Observado:</span>
                <span className="text-[var(--rl-text-primary)]">
                  {order.paidDate ?? 'Em aberto no corte'}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[var(--rl-text-subtle)]">
                  Câmbio simulado base vs. faturado:
                </span>
                <span className="text-[var(--rl-accent-gold)] text-right">
                  R$ {order.ptaxOrderDate.toFixed(4)} → R$ {order.ptaxInvoiceDate.toFixed(4)}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[var(--rl-text-subtle)]">Atraso Físico:</span>
                <span className="text-[var(--rl-text-primary)]">
                  {order.delayDays} dias ({order.status})
                </span>
              </div>
            </div>

            <div className="p-3.5 rounded-[8px] bg-[var(--rl-bg-card)] border border-[var(--rl-border)] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-[11px] text-[var(--rl-text-subtle)] uppercase">
                  Decomposição Shapley Individual da Nota
                </div>
                <span className="text-[11px] text-[var(--rl-accent-gold)]">
                  Δ {signedBrl(netDeltaBrl)}
                </span>
              </div>

              {/* Mini Shapley Attribution Bar */}
              <div className="rounded-[6px] bg-[var(--rl-bg-deepest)] border border-[var(--rl-hairline)] p-2.5 space-y-2.5">
                <div className="flex items-center justify-between text-[10px] text-[var(--rl-text-muted)]">
                  <span>Peso relativo |Shapley|</span>
                  <span>Soma abs.: {brl(totalAbsShapley)}</span>
                </div>

                <div
                  className="w-full h-2.5 rounded-full bg-[var(--rl-bg-card)] border border-[var(--rl-border)] overflow-hidden flex"
                  role="img"
                  aria-label="Distribuição proporcional dos fatores Shapley"
                >
                  {totalAbsShapley > 0 ? (
                    shapleyFactors
                      .filter((f) => Math.abs(f.value) > 0)
                      .map((f) => {
                        const pct = (Math.abs(f.value) / totalAbsShapley) * 100;
                        return (
                          <div
                            key={f.key}
                            title={`${f.label}: ${signedBrl(f.value)} (${pct.toFixed(1)}%)`}
                            style={{
                              width: `${pct}%`,
                              backgroundColor: f.value < 0 ? '#34D399' : f.color,
                            }}
                            className="h-full border-r border-[var(--rl-bg-deepest)] last:border-r-0"
                          />
                        );
                      })
                  ) : (
                    <div className="w-full h-full bg-[var(--rl-border)]" />
                  )}
                </div>

                {/* Diverging signed micro-bars per factor */}
                <div className="space-y-1.5">
                  {shapleyFactors.map((f) => {
                    const relPct =
                      Math.abs(f.value) > 0
                        ? Math.max(4, Math.round((Math.abs(f.value) / maxAbsShapley) * 100))
                        : 0;
                    const weightPct =
                      totalAbsShapley > 0 ? (Math.abs(f.value) / totalAbsShapley) * 100 : 0;
                    const isNeg = f.value < 0;
                    return (
                      <div key={f.key} className="grid grid-cols-[74px_1fr_auto] items-center gap-2 text-[10px]">
                        <span className="text-[var(--rl-text-subtle)] truncate">{f.label}</span>
                        <div className="relative h-2 rounded-full bg-[var(--rl-bg-card)] overflow-hidden flex items-center">
                          <span
                            aria-hidden="true"
                            className="absolute left-1/2 top-0 bottom-0 w-px bg-[var(--rl-border-light)]"
                          />
                          {relPct > 0 && (
                            <div
                              className="absolute top-0 bottom-0 rounded-full"
                              style={{
                                width: `${relPct / 2}%`,
                                left: isNeg ? `${50 - relPct / 2}%` : '50%',
                                backgroundColor: isNeg ? '#34D399' : f.color,
                              }}
                            />
                          )}
                        </div>
                        <span className="text-[var(--rl-text-muted)] w-9 text-right">
                          {weightPct.toFixed(0)}%
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex justify-between">
                  <span className="text-[var(--rl-text-subtle)]">Orçamento Base:</span>
                  <span className="text-[var(--rl-text-primary)]">{brl(order.budgetBrl)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--rl-text-subtle)]">Efeito Câmbio (FX):</span>
                  <span className="text-[var(--rl-accent-gold)]">
                    {signedBrl(order.shapleyFxBrl)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--rl-text-subtle)]">Efeito Preço:</span>
                  <span className="text-[var(--rl-text-body)]">
                    {signedBrl(order.shapleyPriceBrl)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--rl-text-subtle)]">Efeito Volume:</span>
                  <span className="text-[var(--rl-accent-blue)]">
                    {signedBrl(order.shapleyVolBrl)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--rl-text-subtle)]">Efeito Composição:</span>
                  <span className="text-[var(--rl-text-subtle)]">
                    {signedBrl(order.shapleyMixBrl)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--rl-text-subtle)]">Arredondamento:</span>
                  <span className="text-[var(--rl-text-subtle)]">{signedBrl(order.rounding)}</span>
                </div>
                <div className="pt-2 border-t border-[var(--rl-border)] flex justify-between font-bold">
                  <span className="text-[var(--rl-text-primary)]">Total Faturado:</span>
                  <span className="text-[var(--rl-text-primary)]">{brl(order.billedBrl)}</span>
                </div>
              </div>
            </div>

            <div className="p-3 rounded-[8px] bg-[var(--rl-bg-deepest)] border border-[var(--rl-border)] text-[11px] text-[var(--rl-text-subtle)]">
              SHA-256 da base:{' '}
              <span className="text-[var(--rl-text-primary)] break-all">{order.sha256}</span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full py-2 mt-4 rounded-[6px] bg-[var(--rl-accent-blue)] hover:bg-[#6E9BF2] text-[var(--rl-text-primary)] text-xs font-mono font-semibold cursor-pointer focus-ring"
        >
          Fechar Raio-X
        </button>
      </div>
    </div>
  );
}
