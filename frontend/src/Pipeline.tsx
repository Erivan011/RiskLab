import React, { useState } from 'react';
import {
  ArrowUpRight,
  ChevronRight,
  Database,
  FileCheck2,
  Layers,
  ShieldCheck,
} from 'lucide-react';
import { brl, signedBrlExact } from './utils/format';

export interface PipelineProps {
  data: any;
  residual: number;
}

type StageId = '01' | '02' | '03';

export function Pipeline({ data, residual }: PipelineProps) {
  const [activeStage, setActiveStage] = useState<StageId>('01');
  const run = data.run;
  const roundedResidual = Math.abs(residual) < 0.005 ? 0 : residual;
  const isReconciled = Math.abs(roundedResidual) < 0.01;
  const gatesClean = run.invalidRows === 0 && run.duplicateIds === 0;
  const schemaKeys = Object.keys(data.rows?.[0] ?? {});
  const planningFxEntries = Object.entries(data.planningFxBrlPerUnit ?? {}) as Array<[string, number]>;
  const generationRules = Array.isArray(data.generationRules) ? (data.generationRules as string[]) : [];

  const stages: Array<{
    id: StageId;
    icon: React.ComponentType<{ size?: number; className?: string; 'aria-hidden'?: boolean }>;
    number: StageId;
    title: string;
    tool: string;
    description: string;
    statusLabel: string;
    statusTone: 'info' | 'low' | 'med';
    inputs: string;
    transform: string;
    gate: string;
    output: string;
  }> = [
    {
      id: '01',
      icon: Layers,
      number: '01',
      title: 'Origem',
      tool: 'Python · purchase_pipeline.py',
      description: `${run.rows.toLocaleString('pt-BR')} pedidos demonstrativos, com geração reproduzível por semente.`,
      statusLabel: `Seed ${data.seed ?? '—'} · v${data.schemaVersion ?? '—'}`,
      statusTone: 'info',
      inputs: `${data.currencies?.length ?? 0} moedas · ${data.countries?.length ?? 0} países · ${data.suppliers?.length ?? 0} fornecedores`,
      transform: `Geração determinística jan–out/2026 (corte ${data.asOf})`,
      gate: run.duplicateIds === 0 ? 'Chaves únicas OK' : `${run.duplicateIds} duplicados`,
      output: `${run.rows.toLocaleString('pt-BR')} pedidos (${data.sourceKind ?? 'synthetic'})`,
    },
    {
      id: '02',
      icon: Database,
      number: '02',
      title: 'Tratamento',
      tool: 'SQLite · fact_purchase',
      description: 'Validação, controle de duplicidade e carga incremental por pedido.',
      statusLabel: gatesClean ? 'Gates OK (0 erros)' : 'Alertas na carga',
      statusTone: gatesClean ? 'low' : 'med',
      inputs: `${run.rows.toLocaleString('pt-BR')} registros + hash SHA-256`,
      transform: 'Upsert idempotente + índices compostos',
      gate: `Inválidos: ${run.invalidRows} · Duplicados: ${run.duplicateIds} · Δ ${run.changedRows}/${run.unchangedRows}`,
      output: `purchase-research.json (${brl(run.actualBrl)})`,
    },
    {
      id: '03',
      icon: FileCheck2,
      number: '03',
      title: 'Análise',
      tool: 'React · data.mjs & engine',
      description: 'Recortes conectados ao orçamento, aos fornecedores e à decomposição.',
      statusLabel: isReconciled ? 'Reconciliado' : 'Com resíduo',
      statusTone: isReconciled ? 'low' : 'med',
      inputs: 'purchase-research.json + terminal-quant-report.json',
      transform: 'Shapley 24 permutações · Wilson 95% · Aging · Cutoff',
      gate: `Resíduo no recorte: ${brl(roundedResidual)}`,
      output: '6 módulos do Terminal + CSV UTF-8 BOM',
    },
  ];

  const badgeToneClasses: Record<'info' | 'low' | 'med', string> = {
    info: 'bg-[var(--rl-risk-info-bg)] border-[var(--rl-risk-info-bd)] text-[var(--rl-risk-info)]',
    low: 'bg-[var(--rl-risk-low-bg)] border-[var(--rl-risk-low-bd)] text-[var(--rl-risk-low)]',
    med: 'bg-[var(--rl-risk-med-bg)] border-[var(--rl-risk-med-bd)] text-[var(--rl-risk-med)]',
  };

  const selectedStage = stages.find((s) => s.id === activeStage) ?? stages[0];

  return (
    <section className="space-y-5 animate-panel">
      <div className="glass-card hover-glow overflow-hidden">
        <header className="p-4 sm:p-6 border-b border-[var(--rl-border)] flex flex-wrap justify-between gap-3 items-start">
          <div>
            <div className="text-[10px] font-mono tracking-[0.16em] text-[var(--rl-text-subtle)] mb-2">
              DA ORIGEM À DECISÃO
            </div>
            <h2 className="text-lg font-semibold text-[var(--rl-text-primary)]">
              O caminho por trás dos números
            </h2>
            <p className="text-xs text-[var(--rl-text-subtle)] mt-1.5">
              Uma base, três etapas. Clique em uma etapa para inspecionar entradas, regras, gates e esquema.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-[10px] font-mono rounded-[6px] border border-[var(--rl-risk-low-bd)] bg-[var(--rl-risk-low-bg)] px-2.5 py-1.5 text-[var(--rl-risk-low)]">
              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
              INTEGRIDADE VERIFICADA · SHA-256
            </span>
            <span className="text-[10px] font-mono tabular-nums rounded-[6px] border border-[var(--rl-border-light)] bg-[var(--rl-bg-deep)] px-3 py-1.5 text-[var(--rl-accent-gold)]">
              CORTE · {data.asOf}
            </span>
          </div>
        </header>

        {/* Interactive 3-Stage Data Lineage Cards */}
        <div
          className="grid md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[var(--rl-border)]"
          role="group"
          aria-label="Etapas da linhagem de dados"
        >
          {stages.map((s, i) => {
            const isSelected = activeStage === s.id;
            return (
              <div key={s.number} className="relative flex">
                <button
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setActiveStage(s.id)}
                  style={{ animationDelay: `${i * 80}ms` }}
                  className={`w-full text-left p-5 sm:p-6 cursor-pointer tab-transition focus-ring animate-panel flex flex-col justify-between gap-4 ${
                    isSelected
                      ? 'bg-[var(--rl-bg-elevated)]/85 border-t-2 border-t-[var(--rl-accent-gold)]'
                      : 'hover:bg-[var(--rl-bg-elevated)]/40 border-t-2 border-t-transparent'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-4">
                      <div className="flex items-center gap-2">
                        <s.icon
                          size={20}
                          className={
                            isSelected
                              ? 'text-[var(--rl-accent-gold)]'
                              : 'text-[var(--rl-text-subtle)]'
                          }
                          aria-hidden={true}
                        />
                        <span className="text-[11px] font-mono tabular-nums text-[var(--rl-accent-blue)]">
                          {s.number} / 03
                        </span>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-[4px] border text-[10px] font-mono tabular-nums leading-none whitespace-nowrap ${
                          badgeToneClasses[s.statusTone]
                        }`}
                      >
                        {s.statusLabel}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-x-2.5 gap-y-0.5 items-baseline">
                      <h3 className="font-semibold text-[var(--rl-text-primary)]">{s.title}</h3>
                      <span className="text-[10px] font-mono text-[var(--rl-accent-gold)]">
                        {s.tool}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-[var(--rl-text-subtle)] mt-2">
                      {s.description}
                    </p>
                  </div>

                  <dl className="pt-3 border-t border-[var(--rl-hairline)] space-y-1.5 text-[11px] font-mono tabular-nums">
                    <div className="flex justify-between gap-2">
                      <dt className="text-[var(--rl-text-muted)] shrink-0">Entradas:</dt>
                      <dd className="text-[var(--rl-text-body)] text-right truncate">{s.inputs}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-[var(--rl-text-muted)] shrink-0">Gate:</dt>
                      <dd className="text-[var(--rl-text-primary)] text-right truncate">{s.gate}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-[var(--rl-text-muted)] shrink-0">Saída:</dt>
                      <dd className="text-[var(--rl-accent-gold)] text-right truncate">{s.output}</dd>
                    </div>
                  </dl>
                </button>

                {i < stages.length - 1 && (
                  <span
                    aria-hidden="true"
                    className="hidden md:flex items-center justify-center w-6 h-6 rounded-full bg-[var(--rl-bg-deep)] border border-[var(--rl-border-light)] text-[var(--rl-accent-gold)] absolute -right-3 top-6 z-10 pointer-events-none"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {/* Interactive Stage Inspector Panel */}
        <div
          className="p-4 sm:p-5 bg-[var(--rl-bg-deep)] border-t border-[var(--rl-border)] space-y-3"
          aria-live="polite"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-mono">
              <span className="text-[var(--rl-accent-gold)] font-semibold">
                Inspetor da Etapa {selectedStage.number} · {selectedStage.title}
              </span>
              <span className="text-[var(--rl-text-muted)]">({selectedStage.tool})</span>
            </div>
            <span className="text-[11px] font-mono text-[var(--rl-text-subtle)]">
              {selectedStage.transform}
            </span>
          </div>

          {activeStage === '01' && (
            <div className="grid lg:grid-cols-2 gap-4 text-xs">
              <div className="rounded-[8px] bg-[var(--rl-bg-card)] border border-[var(--rl-border)] p-3.5 space-y-2">
                <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--rl-text-subtle)]">
                  Regras de Geração Determinística ({generationRules.length})
                </div>
                <ul className="space-y-1.5 text-[11px] text-[var(--rl-text-body)] list-disc pl-4">
                  {generationRules.map((rule) => (
                    <li key={rule} className="leading-relaxed">
                      {rule}
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-[8px] bg-[var(--rl-bg-card)] border border-[var(--rl-border)] p-3.5 space-y-2">
                <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--rl-text-subtle)]">
                  Premissas de Câmbio Orçado (BRL / Moeda · {planningFxEntries.length} pares)
                </div>
                <div className="flex flex-wrap gap-1.5 font-mono tabular-nums text-[11px]">
                  {planningFxEntries.map(([cur, rate]) => (
                    <span
                      key={cur}
                      className="px-2 py-1 rounded-[4px] bg-[var(--rl-bg-deepest)] border border-[var(--rl-border)] text-[var(--rl-text-body)]"
                    >
                      <span className="text-[var(--rl-accent-gold)] font-semibold">{cur}</span>{' '}
                      {Number(rate).toFixed(4)}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeStage === '02' && (
            <div className="grid lg:grid-cols-2 gap-4 text-xs">
              <div className="rounded-[8px] bg-[var(--rl-bg-card)] border border-[var(--rl-border)] p-3.5 space-y-2 font-mono tabular-nums">
                <div className="text-[10px] uppercase tracking-wider text-[var(--rl-text-subtle)]">
                  Execução SQLite & Gates de Qualidade
                </div>
                <div className="text-[11px] text-[var(--rl-text-body)]">
                  Execução UTC:{' '}
                  <span className="text-[var(--rl-text-primary)]">
                    {new Date(run.executedAt).toLocaleString('pt-BR', { timeZone: 'UTC' })} UTC
                  </span>
                </div>
                <div className="text-[11px] text-[var(--rl-text-body)]">
                  Carga incremental: {run.changedRows} alterados · {run.unchangedRows} preservados
                </div>
                <pre className="text-[10px] text-[var(--rl-text-subtle)] bg-[var(--rl-bg-deepest)] border border-[var(--rl-hairline)] rounded p-2.5 whitespace-pre-wrap break-all leading-relaxed">
                  {run.queryPlan.join('\n')}
                </pre>
              </div>

              <div className="rounded-[8px] bg-[var(--rl-bg-card)] border border-[var(--rl-border)] p-3.5 space-y-2">
                <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--rl-text-subtle)]">
                  Esquema de Registro por Pedido ({schemaKeys.length} campos)
                </div>
                <div className="flex flex-wrap gap-1.5 font-mono text-[10px]">
                  {schemaKeys.map((field) => (
                    <span
                      key={field}
                      className="px-2 py-0.5 rounded-[4px] bg-[var(--rl-bg-deepest)] border border-[var(--rl-border)] text-[var(--rl-text-body)]"
                    >
                      {field}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeStage === '03' && (
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs font-mono tabular-nums">
              <div className="rounded-[8px] bg-[var(--rl-bg-card)] border border-[var(--rl-border)] p-3">
                <span className="text-[10px] text-[var(--rl-text-subtle)] uppercase">Orçamento Base</span>
                <div className="text-sm font-bold text-[var(--rl-text-primary)] mt-1">
                  {brl(run.budgetBrl)}
                </div>
              </div>
              <div className="rounded-[8px] bg-[var(--rl-bg-card)] border border-[var(--rl-border)] p-3">
                <span className="text-[10px] text-[var(--rl-text-subtle)] uppercase">Realizado Base</span>
                <div className="text-sm font-bold text-[var(--rl-accent-blue)] mt-1">
                  {brl(run.actualBrl)}
                </div>
              </div>
              <div className="rounded-[8px] bg-[var(--rl-bg-card)] border border-[var(--rl-border)] p-3">
                <span className="text-[10px] text-[var(--rl-text-subtle)] uppercase">Desvio Total</span>
                <div className="text-sm font-bold text-[var(--rl-accent-gold)] mt-1">
                  {signedBrlExact(run.actualBrl - run.budgetBrl)}
                </div>
              </div>
              <div className="rounded-[8px] bg-[var(--rl-bg-card)] border border-[var(--rl-border)] p-3">
                <span className="text-[10px] text-[var(--rl-text-subtle)] uppercase">Resíduo Shapley</span>
                <div
                  className={`text-sm font-bold mt-1 ${
                    isReconciled ? 'text-[var(--rl-risk-low)]' : 'text-[var(--rl-risk-med)]'
                  }`}
                >
                  {brl(roundedResidual)} · {isReconciled ? 'Reconciliado' : 'Com resíduo'}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="grid sm:grid-cols-3 gap-4">
        {[
          {
            label: 'PEDIDOS NA BASE',
            value: run.rows.toLocaleString('pt-BR'),
            note: 'Histórico completo · jan–out/2026',
            accent: false,
          },
          {
            label: 'REGISTROS INVÁLIDOS',
            value: String(run.invalidRows),
            note: 'Na última execução do pipeline',
            accent: run.invalidRows === 0,
          },
          {
            label: 'IDS DUPLICADOS',
            value: String(run.duplicateIds),
            note: 'Chave única por pedido',
            accent: run.duplicateIds === 0,
          },
        ].map((m) => (
          <article key={m.label} className="rl-kpi-card p-5">
            <span className="text-[10px] font-mono tracking-wider text-[var(--rl-text-subtle)]">
              {m.label}
            </span>
            <div
              className={`font-mono tabular-nums text-3xl mt-3 mb-2 ${
                m.accent ? 'text-[var(--rl-risk-low)]' : 'text-[var(--rl-text-body)]'
              }`}
            >
              {m.value}
            </div>
            <p className="text-xs text-[var(--rl-text-subtle)]">{m.note}</p>
          </article>
        ))}
      </div>

      <div className="grid lg:grid-cols-2 gap-5">
        <article className="rl-panel p-5 sm:p-6">
          <h3 className="text-sm font-semibold mb-4 text-[var(--rl-text-primary)]">
            Conferência do histórico completo
          </h3>
          <dl className="text-xs space-y-4 tabular-nums">
            {[
              ['Orçamento', brl(run.budgetBrl)],
              ['Faturamento simulado', brl(run.actualBrl)],
              ['Diferença', brl(run.actualBrl - run.budgetBrl)],
            ].map(([k, v]) => (
              <div
                key={k}
                className="flex justify-between gap-4 border-b border-[var(--rl-border)] pb-3"
              >
                <dt className="text-[var(--rl-text-subtle)]">{k}</dt>
                <dd className="font-mono text-[var(--rl-accent-gold)]">{v}</dd>
              </div>
            ))}
          </dl>
          <p className="text-[11px] text-[var(--rl-text-subtle)] mt-4">
            No recorte selecionado, o resíduo após atribuição e arredondamento é{' '}
            {brl(roundedResidual)}. A decomposição considera as 24 permutações dos quatro fatores.
          </p>
        </article>

        <article className="rl-panel p-5 sm:p-6">
          <h3 className="text-sm font-semibold mb-3 text-[var(--rl-text-primary)]">
            Explore a análise
          </h3>
          <p className="text-xs text-[var(--rl-text-subtle)] leading-relaxed mb-4">
            Operações sintéticas para investigar custos e entregas. Relatórios cambiais BCB
            separados, com cálculo Python e avaliação cronológica.
          </p>
          {[
            { label: 'Código e documentação', href: 'https://github.com/Erivan011/RiskLab' },
            { label: 'Explorador estatístico', href: '/data-explorer.html' },
            { label: 'Mesa de câmbio e caixa', href: '/editorial.html' },
          ].map((l) => (
            <a
              key={l.href}
              href={l.href}
              className="flex items-center justify-between text-xs py-3 border-b border-[var(--rl-border)] text-[var(--rl-text-body)] hover:text-[var(--rl-accent-gold)] transition-colors focus-ring"
            >
              {l.label}
              <ArrowUpRight size={14} aria-hidden="true" />
            </a>
          ))}
        </article>
      </div>

      <details className="rounded-[10px] border border-[var(--rl-border)] bg-[var(--rl-bg-deep)] p-5 text-xs text-[var(--rl-text-subtle)]">
        <summary className="cursor-pointer text-[var(--rl-text-body)] font-medium focus-ring rounded">
          Detalhes de auditoria
        </summary>
        <div className="grid md:grid-cols-2 gap-5 mt-5 tabular-nums">
          <div>
            <p>
              Última execução:{' '}
              {new Date(run.executedAt).toLocaleString('pt-BR', { timeZone: 'UTC' })} UTC
            </p>
            <p className="mt-2">
              Carga incremental: {run.changedRows} alterados · {run.unchangedRows} preservados.
            </p>
            <p className="font-mono break-all text-[10px] mt-4">SHA-256 da base: {run.sha256}</p>
          </div>
          <div>
            <p>Plano de consulta registrado</p>
            <pre className="font-mono text-[10px] whitespace-pre-wrap break-all mt-2 leading-relaxed">
              {run.queryPlan.join('\n')}
            </pre>
            <a
              href="/purchase-research.json"
              download
              className="inline-block text-[var(--rl-accent-gold)] mt-4 underline focus-ring rounded"
            >
              Baixar base e metadados ↓
            </a>
          </div>
        </div>
      </details>
    </section>
  );
}
