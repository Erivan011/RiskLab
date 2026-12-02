import React from 'react';
import { Database, FileCheck2, Layers, ArrowUpRight, ShieldCheck } from 'lucide-react';
import { brl } from './utils/format';

export function Pipeline({ data, residual }: { data: any; residual: number }) {
  const run = data.run;
  const stages = [
    {
      icon: Layers,
      number: '01',
      title: 'Origem',
      tool: 'Python',
      description: `${data.run.rows} pedidos demonstrativos, com geração reproduzível por semente.`,
    },
    {
      icon: Database,
      number: '02',
      title: 'Tratamento',
      tool: 'SQLite',
      description: 'Validação, controle de duplicidade e carga incremental por pedido.',
    },
    {
      icon: FileCheck2,
      number: '03',
      title: 'Análise',
      tool: 'React',
      description: 'Recortes conectados ao orçamento, aos fornecedores e à decomposição.',
    },
  ];
  const roundedResidual = Math.abs(residual) < 0.005 ? 0 : residual;

  return (
    <section className="space-y-5 animate-panel">
      <div className="glass-card hover-glow overflow-hidden">
        <header className="p-5 sm:p-6 border-b border-[#262B36] flex flex-wrap justify-between gap-3 items-start">
          <div>
            <div className="text-[10px] font-mono tracking-[0.16em] text-[#8B949E] mb-2">
              DA ORIGEM À DECISÃO
            </div>
            <h2 className="text-lg font-semibold text-[#FFFFFF]">
              O caminho por trás dos números
            </h2>
            <p className="text-xs text-[#8B949E] mt-2">
              Uma base, três etapas. Cada indicador pode ser conferido até o pedido.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-[10px] font-mono rounded border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1.5 text-emerald-400">
              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
              INTEGRIDADE VERIFICADA · SHA-256
            </span>
            <span className="text-[10px] font-mono rounded border border-[#343B4A] bg-[#12151B] px-3 py-1.5 text-[#C4A982]">
              CORTE · {data.asOf}
            </span>
          </div>
        </header>
        <div className="grid md:grid-cols-3">
          {stages.map((s, i) => (
            <article
              key={s.number}
              className="p-5 sm:p-6 border-b md:border-b-0 md:border-r last:border-0 border-[#262B36] animate-panel"
              style={{ animationDelay: `${i * 80}ms` }}
            >
              <div className="flex items-center justify-between mb-6">
                <s.icon size={22} className="text-[#8B949E]" />
                <span className="text-[11px] font-mono text-[#5B759B]">{s.number} / 03</span>
              </div>
              <div className="flex gap-3 items-baseline">
                <h3 className="font-semibold text-[#FFFFFF]">{s.title}</h3>
                <span className="text-[10px] font-mono text-[#C4A982]">{s.tool}</span>
              </div>
              <p className="text-xs leading-relaxed text-[#8B949E] mt-2">{s.description}</p>
            </article>
          ))}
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
          <article key={m.label} className="glass-card hover-glow p-5">
            <span className="text-[10px] font-mono tracking-wider text-[#8B949E]">{m.label}</span>
            <div
              className={`font-mono text-3xl mt-3 mb-2 ${
                m.accent ? 'text-emerald-400' : 'text-[#E5E5DC]'
              }`}
            >
              {m.value}
            </div>
            <p className="text-xs text-[#8B949E]">{m.note}</p>
          </article>
        ))}
      </div>

      <div className="grid lg:grid-cols-2 gap-5">
        <article className="glass-card hover-glow p-5 sm:p-6">
          <h3 className="text-sm font-semibold mb-4 text-[#FFFFFF]">
            Conferência do histórico completo
          </h3>
          <dl className="text-xs space-y-4">
            {[
              ['Orçamento', brl(run.budgetBrl)],
              ['Faturamento simulado', brl(run.actualBrl)],
              ['Diferença', brl(run.actualBrl - run.budgetBrl)],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4 border-b border-[#262B36] pb-3">
                <dt className="text-[#8B949E]">{k}</dt>
                <dd className="font-mono text-[#C4A982]">{v}</dd>
              </div>
            ))}
          </dl>
          <p className="text-[11px] text-[#8B949E] mt-4">
            No recorte selecionado, o resíduo após atribuição e arredondamento é{' '}
            {brl(roundedResidual)}. A decomposição considera as 24 permutações dos quatro fatores.
          </p>
        </article>

        <article className="glass-card hover-glow p-5 sm:p-6">
          <h3 className="text-sm font-semibold mb-3 text-[#FFFFFF]">Explore a análise</h3>
          <p className="text-xs text-[#8B949E] leading-relaxed mb-4">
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
              className="flex items-center justify-between text-xs py-3 border-b border-[#262B36] hover:text-[#C4A982] transition-colors focus-ring"
            >
              {l.label}
              <ArrowUpRight size={14} />
            </a>
          ))}
        </article>
      </div>

      <details className="rounded-lg border border-[#262B36] bg-[#12151B] p-5 text-xs text-[#8B949E]">
        <summary className="cursor-pointer text-[#E5E5DC] font-medium">Detalhes de auditoria</summary>
        <div className="grid md:grid-cols-2 gap-5 mt-5">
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
            <a href="/purchase-research.json" download className="inline-block text-[#C4A982] mt-4 underline">
              Baixar base e metadados ↓
            </a>
          </div>
        </div>
      </details>
    </section>
  );
}
