import React from 'react';
import { X } from 'lucide-react';
import type { PurchaseOrderDetail } from '../types';
import { brl, signedBrl } from '../data.mjs';
import { StatusBadge } from './StatusBadge';

interface OrderDrawerProps {
  order: PurchaseOrderDetail | null;
  onClose: () => void;
}

export function OrderDrawer({ order, onClose }: OrderDrawerProps) {
  if (!order) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Raio-X do pedido"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 bg-black/60 backdrop-blur-xs z-40 flex justify-end"
    >
      <div className="w-full max-w-md bg-[var(--rl-bg-deep)] border-l border-[var(--rl-border)] h-full p-5 sm:p-6 flex flex-col justify-between animate-panel overflow-y-auto custom-scrollbar">
        <div className="space-y-5">
          <div className="flex items-center justify-between pb-4 border-b border-[var(--rl-border)]">
            <div>
              <span className="text-[10px] font-mono uppercase tracking-wider text-[var(--rl-accent-gold)]">
                RAIO-X DE AUDITORIA DO PEDIDO
              </span>
              <div className="flex items-center gap-2.5 mt-0.5">
                <h3 className="text-lg font-bold font-mono text-[var(--rl-text-primary)]">
                  {order.poId}
                </h3>
                <StatusBadge status={order.status} compact />
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded bg-[var(--rl-bg-card)] hover:bg-[var(--rl-bg-elevated)] text-[var(--rl-text-subtle)] hover:text-[var(--rl-text-primary)] cursor-pointer focus-ring"
              aria-label="Fechar detalhamento"
            >
              <X className="w-4 h-4" />
            </button>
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
                <span className="text-[var(--rl-text-primary)]">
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
                <span className="text-[var(--rl-accent-gold)]">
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

            <div className="p-3.5 rounded-[8px] bg-[var(--rl-bg-card)] border border-[var(--rl-border)] space-y-2">
              <div className="text-[11px] text-[var(--rl-text-subtle)] uppercase">
                Decomposição Shapley Individual da Nota
              </div>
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

            <div className="p-3 rounded-[8px] bg-[var(--rl-bg-deepest)] border border-[var(--rl-border)] text-[11px] text-[var(--rl-text-subtle)]">
              SHA-256 da base:{' '}
              <span className="text-[var(--rl-text-primary)] break-all">{order.sha256}</span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full py-2 mt-4 rounded-[6px] bg-[var(--rl-accent-blue)] hover:bg-[#6E9BF2] text-[#FFFFFF] text-xs font-mono font-semibold cursor-pointer focus-ring"
        >
          Fechar Raio-X
        </button>
      </div>
    </div>
  );
}
