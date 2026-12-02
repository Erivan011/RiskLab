import React from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Line,
  ReferenceLine,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
} from 'recharts';

import { num, pValue as p, percentPrecise as pct } from './utils/format';

export interface QuantProps {
  report: any;
  currency: string;
  mode: string;
  onSelectCurrency?: (currency: string) => void;
}

export function Quant({ report, currency, mode, onSelectCurrency }: QuantProps) {
  const availableCurrencies = Object.keys(report.currencies);

  if (currency !== 'ALL' && !report.currencies[currency]) {
    return (
      <section className="bg-[#161A22] border border-[#262B36] p-6 rounded-lg animate-panel space-y-4">
        <h2 className="text-sm font-semibold">
          {currency === 'BRL'
            ? 'BRL · sem exposição cambial contra o real'
            : 'Histórico quantitativo indisponível · ' + currency}
        </h2>
        <p className="text-sm text-[#8B949E]">
          {currency === 'BRL'
            ? 'Pedidos em BRL têm conversão 1:1. Custos, entregas e pagamentos continuam na análise de compras; VaR cambial BRL/BRL não se aplica.'
            : 'Existem pedidos demonstrativos nesta moeda, mas não há série histórica oficial materializada suficiente para este backtest. Nenhum resultado USD é usado em seu lugar.'}
        </p>
        <p className="text-xs text-[#C4A982]">
          Relatórios disponíveis: {availableCurrencies.join(', ')}. Selecione uma dessas moedas para consultar o experimento.
        </p>
        {onSelectCurrency && (
          <div className="flex flex-wrap gap-2 pt-1">
            {availableCurrencies.map((cur) => (
              <button
                key={cur}
                type="button"
                onClick={() => onSelectCurrency(cur)}
                className="px-3 py-1.5 rounded-[6px] text-xs font-mono bg-[#1E232D] hover:bg-[#262B36] border border-[#5B759B]/60 text-[#E5E5DC] cursor-pointer"
              >
                Alternar para {cur}
              </button>
            ))}
          </div>
        )}
      </section>
    );
  }

  const key = currency === 'ALL' ? 'USD' : currency;
  const c = report.currencies[key];
  const names: Record<string, string> = {
    gaussian: 'Gaussiano',
    cornish_fisher: 'Cornish–Fisher',
    student: 't-Student · df=5',
  };

  const exceptionSeries = (() => {
    const byDate = new Map<string, Record<string, unknown>>();
    for (const [modelKey, bt] of Object.entries(c.backtests as Record<string, any>)) {
      for (const ex of bt.exceptions ?? []) {
        const existing = byDate.get(ex.date) ?? {
          date: ex.date,
          lossPct: Number((ex.lossRate * 100).toFixed(4)),
        };
        existing[modelKey + 'Pct'] = Number((ex.forecastRate * 100).toFixed(4));
        byDate.set(ex.date, existing);
      }
    }
    return [...byDate.values()].sort((a, b) =>
      String(a.date).localeCompare(String(b.date))
    );
  })();

  const longRunPct = Number(c.volatility.parameters.longRunAnnual) * 100;

  return (
    <section className="space-y-5 animate-panel">
      <div className="glass-card hover-glow p-5 space-y-4">
        <h2 className="text-sm font-semibold">
          {mode === 'backtest'
            ? 'Backtest cronológico · VaR & Expected Shortfall'
            : 'Volatilidade condicional · EWMA × GARCH(1,1)'}
        </h2>
        <p className="text-xs text-[#8B949E]">
          {key} · referência {report.asOf} · BCB/SGS · janela {report.window} retornos · confiança 99%. Experimento cambial separado dos pedidos sintéticos. Filtro de moeda disponível no cabeçalho; demais filtros e replay não alteram este relatório.
        </p>

        {mode === 'backtest' ? (
          <>
            <div className="grid sm:grid-cols-4 gap-3">
              {Object.entries({ ...names, student_es: 'ES · t-Student' }).map(([k, n]) => (
                <div key={k} className="bg-[#12151B] p-4 border border-[#262B36] rounded">
                  <small className="text-[#8B949E]">{String(n)}</small>
                  <div className="font-mono text-xl mt-2 text-[#C4A982]">{pct(c.latest[k])}</div>
                  <small>do nocional BRL hipotético</small>
                </div>
              ))}
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div className="bg-[#12151B] p-3.5 border border-[#262B36] rounded flex items-center justify-between text-xs font-mono">
                <span className="text-[#8B949E]">Assimetria (Skewness)</span>
                <span className="text-[#E5E5DC] font-semibold">{num(c.latest.skew, 2)}</span>
              </div>
              <div className="bg-[#12151B] p-3.5 border border-[#262B36] rounded flex items-center justify-between gap-2 text-xs font-mono">
                <span className="text-[#8B949E]">Curtose em excesso</span>
                <div className="flex items-center gap-2">
                  <span className="text-[#E5E5DC] font-semibold">
                    {num(c.latest.excess_kurtosis, 2)}
                  </span>
                  {c.latest.cf_warning && (
                    <span className="px-2 py-0.5 rounded bg-[#C4A982]/15 border border-[#C4A982]/40 text-[#C4A982] text-[10px]">
                      Instável (CF)
                    </span>
                  )}
                </div>
              </div>
            </div>

            {exceptionSeries.length > 0 && (
              <div className="bg-[#12151B] border border-[#262B36] rounded p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-[#E5E5DC]">
                    Cronologia das exceções (perda observada × VaR previsto)
                  </h3>
                  <span className="text-[11px] font-mono text-[#8B949E]">
                    {exceptionSeries.length} datas com violação em ao menos um modelo
                  </span>
                </div>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={exceptionSeries}>
                      <CartesianGrid stroke="#262B36" strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="date" stroke="#8B949E" fontSize={11} />
                      <YAxis
                        stroke="#8B949E"
                        fontSize={11}
                        tickFormatter={(v) => `${Number(v).toFixed(1).replace('.', ',')}%`}
                      />
                      <Tooltip
                        contentStyle={{
                          background: '#12151B',
                          borderColor: '#262B36',
                          fontSize: '12px',
                          fontFamily: 'monospace',
                        }}
                        itemStyle={{ color: '#E5E5DC' }}
                        labelStyle={{ color: '#C4A982' }}
                        formatter={(v: unknown, name: unknown) => [
                          v == null ? '—' : `${Number(v).toFixed(2).replace('.', ',')}%`,
                          String(name ?? ''),
                        ]}
                      />
                      <Legend wrapperStyle={{ fontSize: '11px' }} />
                      <Bar
                        dataKey="lossPct"
                        name="Perda FX observada (%)"
                        fill="#C4A982"
                        radius={[3, 3, 0, 0]}
                      />
                      <Line
                        type="monotone"
                        dataKey="gaussianPct"
                        name="VaR Gaussiano (%)"
                        stroke="#5B759B"
                        strokeWidth={2}
                        dot={{ r: 4 }}
                        connectNulls={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="cornish_fisherPct"
                        name="VaR Cornish–Fisher (%)"
                        stroke="#E5E5DC"
                        strokeDasharray="4 3"
                        strokeWidth={2}
                        dot={{ r: 4 }}
                        connectNulls={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="studentPct"
                        name="VaR t-Student (%)"
                        stroke="#7A90B0"
                        strokeWidth={2}
                        dot={{ r: 4 }}
                        connectNulls={false}
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-xs font-mono text-left">
                <thead>
                  <tr>
                    {[
                      'Modelo',
                      'Observações',
                      'Exceções / esperadas',
                      'Kupiec · p',
                      'Independência · p',
                      'Conjunta · p',
                      'Transições (00/01/10/11)',
                    ].map((t) => (
                      <th className="p-3 border-b border-[#262B36]" key={t}>
                        {t}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(c.backtests).map(([k, b]: [string, any]) => (
                    <tr key={k}>
                      <td className="p-3 border-b border-[#262B36]">{names[k] ?? k}</td>
                      <td className="p-3 border-b border-[#262B36]">{b.observations}</td>
                      <td className="p-3 border-b border-[#262B36]">
                        {`${b.breaches} / ${b.expectedBreaches.toFixed(2)}`}
                      </td>
                      <td
                        className="p-3 border-b border-[#262B36]"
                        title={`Kupiec LR = ${Number(b.kupiecLR).toFixed(2)}`}
                      >
                        <span
                          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border text-[11px] ${
                            b.kupiecP === null
                              ? 'border-[#343B4A] text-[#8B949E]'
                              : b.kupiecP >= 0.05
                              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
                              : 'border-red-500/30 bg-red-500/10 text-red-400'
                          }`}
                        >
                          {p(b.kupiecP)}
                        </span>
                      </td>
                      <td
                        className="p-3 border-b border-[#262B36]"
                        title={
                          b.independenceLR != null
                            ? `Independência LR = ${Number(b.independenceLR).toFixed(2)}`
                            : undefined
                        }
                      >
                        {p(b.independenceP)}
                      </td>
                      <td className="p-3 border-b border-[#262B36]">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border text-[11px] ${
                            b.conditionalP === null
                              ? 'border-[#343B4A] text-[#8B949E]'
                              : b.conditionalP >= 0.05
                              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
                              : 'border-red-500/30 bg-red-500/10 text-red-400'
                          }`}
                        >
                          {p(b.conditionalP)}
                        </span>
                      </td>
                      <td className="p-3 border-b border-[#262B36] text-[#C4A982]">
                        {Array.isArray(b.transitionCounts) ? b.transitionCounts.join(' / ') : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <p className="text-xs text-[#8B949E]">
              Cada previsão usa apenas retornos anteriores. Não rejeitar uma hipótese não aprova o modelo; poucas exceções reduzem a potência dos testes.{' '}
              {c.latest.cf_warning
                ? 'Assimetria/curtose elevadas: Cornish–Fisher pode ser instável.'
                : ''}
            </p>
            <details className="text-xs">
              <summary className="cursor-pointer text-[#C4A982]">
                Examinar exceções e fronteira de treino
              </summary>
              {Object.entries(c.backtests).map(([k, b]: [string, any]) => (
                <div key={k} className="mt-3">
                  <b>{names[k] ?? k}</b>
                  {b.exceptions.map((e: any) => (
                    <p key={e.date}>
                      {e.date} · treino até {e.trainingEnd} · perda {pct(e.lossRate)} · VaR{' '}
                      {pct(e.forecastRate)}
                    </p>
                  ))}
                </div>
              ))}
            </details>
          </>
        ) : (
          <>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={c.volatility.monthly.map((x: any) => ({
                    ...x,
                    ewma: x.ewma * 100,
                    garch: x.garch * 100,
                  }))}
                >
                  <CartesianGrid stroke="#262B36" strokeDasharray="3 3" />
                  <XAxis dataKey="month" stroke="#8B949E" fontSize={11} />
                  <YAxis
                    stroke="#8B949E"
                    fontSize={11}
                    tickFormatter={(v) => `${Number(v).toFixed(0)}%`}
                  />
                  <Tooltip
                    itemStyle={{ color: '#E5E5DC' }}
                    labelStyle={{ color: '#C4A982' }}
                    contentStyle={{
                      background: '#12151B',
                      borderColor: '#262B36',
                      fontSize: '12px',
                      fontFamily: 'monospace',
                    }}
                    formatter={(v: unknown, name: unknown) => [
                      `${Number(v).toFixed(2).replace('.', ',')}%`,
                      String(name ?? ''),
                    ]}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <ReferenceLine
                    y={longRunPct}
                    stroke="#8B949E"
                    strokeDasharray="4 4"
                    label={{
                      value: `Longo prazo (ω): ${num(longRunPct, 2)}%`,
                      fill: '#C4A982',
                      fontSize: 10,
                      position: 'insideTopRight',
                    }}
                  />
                  <Line
                    dataKey="ewma"
                    name={`EWMA (λ=${num(c.volatility.parameters.lambda_, 2)})`}
                    stroke="#5B759B"
                    strokeWidth={2}
                    animationDuration={850}
                  />
                  <Line
                    dataKey="garch"
                    name="GARCH(1,1)"
                    stroke="#C4A982"
                    strokeWidth={2}
                    animationDuration={850}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>

            <div className="grid sm:grid-cols-3 gap-3 text-xs font-mono">
              <div className="bg-[#12151B] border border-[#262B36] rounded p-3.5 space-y-1.5">
                <div className="text-[#8B949E] font-sans font-semibold">
                  EWMA (λ={num(c.volatility.parameters.lambda_, 2)})
                </div>
                <div className="flex justify-between">
                  <span className="text-[#8B949E]">RMSE variância (×10⁴):</span>
                  <span className="text-[#E5E5DC]">
                    {num(c.volatility.scores.ewma.rmseVariance * 1e4, 3)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#8B949E]">QLIKE médio:</span>
                  <span className="text-[#E5E5DC]">
                    {num(c.volatility.scores.ewma.meanQlike, 3)}
                  </span>
                </div>
              </div>

              <div className="bg-[#12151B] border border-[#262B36] rounded p-3.5 space-y-1.5">
                <div className="text-[#8B949E] font-sans font-semibold">GARCH(1,1)</div>
                <div className="flex justify-between">
                  <span className="text-[#8B949E]">RMSE variância (×10⁴):</span>
                  <span className="text-[#E5E5DC]">
                    {num(c.volatility.scores.garch.rmseVariance * 1e4, 3)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#8B949E]">QLIKE médio:</span>
                  <span className="text-[#E5E5DC]">
                    {num(c.volatility.scores.garch.meanQlike, 3)}
                  </span>
                </div>
              </div>

              <div className="bg-[#12151B] border border-[#262B36] rounded p-3.5 space-y-1.5">
                <div className="text-[#8B949E] font-sans font-semibold">
                  Persistência (ω / Meia-vida)
                </div>
                <div className="flex justify-between">
                  <span className="text-[#8B949E]">Longo prazo (ω):</span>
                  <span className="text-[#C4A982]">{num(longRunPct, 2)}% a.a.</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#8B949E]">Meia-vida:</span>
                  <span className="text-[#E5E5DC]">
                    {num(c.volatility.parameters.halfLife, 1)} dias úteis
                  </span>
                </div>
              </div>
            </div>

            <p className="text-xs text-[#8B949E]">
              Volatilidade anualizada prevista antes do último retorno mensal. GARCH parametrizado, sem ajuste por máxima verossimilhança. α={c.volatility.parameters.alpha}, β={c.volatility.parameters.beta}, λ={c.volatility.parameters.lambda_}.
            </p>
          </>
        )}

        <details className="text-xs text-[#8B949E]">
          <summary>Proveniência do relatório</summary>
          <p className="break-all mt-2">
            Geração {report.generatedAt} · SHA-256 {report.sourceSha256}
          </p>
        </details>
      </div>
    </section>
  );
}
