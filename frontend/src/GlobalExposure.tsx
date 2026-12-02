import React, { useMemo, useState } from 'react';
import {
  BarChart,
  Bar,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { selectRows, cutoff } from './data.mjs';
import { supplierPerformance } from '../../web/purchase-engine.mjs';

import { DeltaChip } from './components/DeltaChip';
import { brl as money, percent } from './utils/format';

export interface GlobalExposureProps {
  data: any;
  month: number;
  scope: { currency: string; category: string; supplier: string; country: string };
  onCountry: (v: string) => void;
  onCurrency: (v: string) => void;
  onPair?: (country: string, currency: string) => void;
}

export function GlobalExposure({
  data,
  month,
  scope,
  onCountry,
  onCurrency,
  onPair,
}: GlobalExposureProps) {
  const [dimension, setDimension] = useState<'country' | 'currency'>('country');
  const rows = useMemo(() => selectRows(data, month, scope), [data, month, scope]);
  const asOf = cutoff(month, data.asOf);
  const total = rows.reduce((a: number, r: any) => a + r.actualBrl, 0);

  const groups = useMemo(() => {
    const grouped = new Map<string, any[]>();
    for (const r of rows as any[]) {
      const k = String(r[dimension]);
      const list = grouped.get(k);
      if (list) list.push(r);
      else grouped.set(k, [r]);
    }
    return [...grouped.entries()]
      .map(([name, items]) => {
        const actual = items.reduce((a: number, r: any) => a + r.actualBrl, 0);
        const budget = items.reduce((a: number, r: any) => a + r.budgetBrl, 0);
        const delivery = supplierPerformance(items, asOf);
        const delivered = delivery.reduce((a: number, x: any) => a + x.delivered, 0);
        const ontime = delivery.reduce((a: number, x: any) => a + x.onTime, 0);
        const open = items
          .filter((r: any) => !r.paidDate || r.paidDate > asOf)
          .reduce((a: number, r: any) => a + r.actualBrl, 0);
        return {
          name,
          actual,
          budget,
          delta: actual - budget,
          share: total ? actual / total : 0,
          orders: items.length,
          onTime: delivered ? ontime / delivered : null,
          open,
        };
      })
      .sort((a, b) => b.actual - a.actual);
  }, [rows, dimension, asOf, total]);

  const currencies = [...new Set(rows.map((r: any) => String(r.currency)))].sort();
  const countries = [...new Set(rows.map((r: any) => String(r.country)))].sort();

  const { cells, rowTotals, colTotals, grandTotal, max } = useMemo(() => {
    const map = new Map<string, number>();
    const rTot = new Map<string, number>();
    const cTot = new Map<string, number>();
    let gTot = 0;
    for (const r of rows as any[]) {
      const k = r.country + '|' + r.currency;
      map.set(k, (map.get(k) ?? 0) + r.actualBrl);
      rTot.set(r.country, (rTot.get(r.country) ?? 0) + r.actualBrl);
      cTot.set(r.currency, (cTot.get(r.currency) ?? 0) + r.actualBrl);
      gTot += r.actualBrl;
    }
    return {
      cells: map,
      rowTotals: rTot,
      colTotals: cTot,
      grandTotal: gTot,
      max: Math.max(1, ...map.values()),
    };
  }, [rows]);

  const toggleCountry = (name: string) => onCountry(scope.country === name ? 'ALL' : name);
  const toggleCurrency = (name: string) => onCurrency(scope.currency === name ? 'ALL' : name);
  const toggleCell = (country: string, currency: string) => {
    const active = scope.country === country && scope.currency === currency;
    const nextCountry = active ? 'ALL' : country;
    const nextCurrency = active ? 'ALL' : currency;
    if (onPair) {
      onPair(nextCountry, nextCurrency);
    } else {
      onCountry(nextCountry);
      onCurrency(nextCurrency);
    }
  };

  const hasGeoOrFxFilter = Boolean(scope.country || scope.currency);
  const hhiValue = groups.length
    ? Math.round(groups.reduce((a, g) => a + g.share * g.share, 0) * 10000)
    : null;
  const hhiBadge =
    hhiValue === null
      ? null
      : hhiValue < 1500
      ? { label: 'Baixa concentração', cls: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/30' }
      : hhiValue <= 2500
      ? { label: 'Moderada', cls: 'text-amber-300 bg-amber-500/10 border-amber-500/30' }
      : { label: 'Alta concentração', cls: 'text-red-400 bg-red-500/10 border-red-500/30' };

  return (
    <section className="space-y-5 animate-panel">
      <div className="glass-card hover-glow p-5">
        <div className="flex flex-wrap justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold">De onde compramos, em que moeda pagamos</h2>
            <p className="text-xs text-[#8B949E] mt-2">
              País é a origem do fornecedor; moeda é a unidade contratada no pedido. Uma não determina a outra.
            </p>
          </div>
          <div className="flex gap-2">
            {[
              ['country', 'Países'],
              ['currency', 'Moedas'],
            ].map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={dimension === key}
                onClick={() => setDimension(key as 'country' | 'currency')}
                className={
                  'text-xs rounded border px-3 py-2 cursor-pointer ' +
                  (dimension === key ? 'border-[#5B759B] bg-[#262B36]' : 'border-[#343B4A]')
                }
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid sm:grid-cols-3 gap-4 my-5 text-xs">
          <div>
            <span className="text-[#8B949E]">Variedade no recorte</span>
            <p className="font-mono text-xl mt-1">
              {countries.length} países / {currencies.length} moedas
            </p>
          </div>
          <div>
            <span className="text-[#8B949E]">Maior participação no faturamento</span>
            <p className="font-mono text-xl mt-1">
              {groups[0] ? `${groups[0].name} · ${percent(groups[0].share)}` : 'Sem dados'}
            </p>
          </div>
          <div>
            <span className="text-[#8B949E]">
              Concentração HHI · {dimension === 'country' ? 'países' : 'moedas'}
            </span>
            <div className="flex flex-wrap items-center gap-2 mt-1">
              <p className="font-mono text-xl">
                {hhiValue !== null ? hhiValue.toLocaleString('pt-BR') : '—'}
              </p>
              {hhiBadge && (
                <span className={`text-[10px] font-mono px-2 py-0.5 rounded border ${hhiBadge.cls}`}>
                  {hhiBadge.label}
                </span>
              )}
            </div>
          </div>
        </div>

        {groups.length ? (
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart layout="vertical" data={groups.slice(0, 10)} margin={{ left: 20, right: 30 }}>
                <CartesianGrid stroke="#262B36" horizontal={false} />
                <XAxis
                  type="number"
                  stroke="#8B949E"
                  fontSize={10}
                  tickFormatter={(n) => (n / 1000).toFixed(0) + ' mil'}
                />
                <YAxis type="category" dataKey="name" width={110} stroke="#8B949E" fontSize={11} />
                <Tooltip
                  contentStyle={{ background: '#12151B', borderColor: '#343B4A' }}
                  itemStyle={{ color: '#E5E5DC' }}
                  labelStyle={{ color: '#C4A982' }}
                  formatter={(v: unknown) => [money(Number(v)), 'Faturamento simulado']}
                />
                <Bar
                  dataKey="actual"
                  fill="#5B759B"
                  radius={[0, 3, 3, 0]}
                  animationDuration={650}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <p className="py-8 text-[#8B949E] text-sm">
            Nenhum pedido corresponde a esta combinação de filtros. Limpe os filtros para ampliar o recorte.
          </p>
        )}

        <p className="text-[11px] text-[#8B949E] mt-4">
          Gráfico: dez maiores participações, em BRL. HHI = soma dos quadrados das participações × 10.000; descreve concentração de faturamento, não uma classificação regulatória de risco.
        </p>
      </div>

      <div className="glass-card hover-glow p-5">
        <h3 className="text-sm font-semibold mb-4">
          Comparação reconciliada · {dimension === 'country' ? 'países' : 'moedas'}
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left whitespace-nowrap">
            <thead className="text-[#8B949E]">
              <tr>
                {[
                  dimension === 'country' ? 'Origem / filtrar' : 'Moeda / filtrar',
                  'Pedidos',
                  'Faturamento BRL',
                  'Participação',
                  'Desvio BRL',
                  'Em aberto BRL',
                  'Pontualidade',
                ].map((t) => (
                  <th key={t} className="p-3 border-b border-[#262B36]">
                    {t}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {groups.map((g) => {
                const isActive = (dimension === 'country' ? scope.country : scope.currency) === g.name;
                return (
                  <tr
                    key={g.name}
                    className={`border-b border-[#262B36] ${
                      isActive ? 'bg-[#1E232D]' : 'hover:bg-[#1E232D]/50'
                    }`}
                  >
                    <td className="p-3">
                      <button
                        type="button"
                        aria-pressed={isActive}
                        className="text-[#C4A982] underline cursor-pointer"
                        onClick={() =>
                          dimension === 'country' ? toggleCountry(g.name) : toggleCurrency(g.name)
                        }
                      >
                        {g.name}
                        {isActive ? ' (ativo)' : ''}
                      </button>
                    </td>
                    <td className="p-3 font-mono">{g.orders}</td>
                    <td className="p-3 font-mono">{money(g.actual)}</td>
                    <td className="p-3 font-mono">{percent(g.share)}</td>
                    <td className="p-3 font-mono">
                      <DeltaChip value={g.delta} format={money} />
                    </td>
                    <td className="p-3 font-mono">{money(g.open)}</td>
                    <td className="p-3 font-mono">
                      {g.onTime === null ? 'Sem desfecho' : percent(g.onTime)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="text-[11px] text-[#8B949E] mt-4">
          Desvio = faturamento − orçamento de cada grupo, aditivo ao desvio total. Em aberto inclui vencidos e a vencer, sem pagamento observado no corte. Pontualidade considera apenas entregas observadas.
        </p>
      </div>

      <div className="bg-[#161A22] border border-[#262B36] rounded-lg p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <div>
            <h3 className="text-sm font-semibold">Matriz de faturamento · país × moeda</h3>
            <p className="text-xs text-[#8B949E] mt-1">
              Intensidade relativa ao maior valor de uma célula. Valores em milhares de BRL; “—” significa ausência de operações. Clique em uma célula, país ou moeda para filtrar.
            </p>
          </div>
          {hasGeoOrFxFilter && (
            <button
              type="button"
              onClick={() => {
                if (onPair) {
                  onPair('ALL', 'ALL');
                } else {
                  onCountry('ALL');
                  onCurrency('ALL');
                }
              }}
              className="px-2.5 py-1.5 rounded text-xs font-mono bg-[#1E232D] border border-[#C4A982]/40 text-[#C4A982] cursor-pointer"
            >
              Limpar filtro ({scope.country || 'Todos'} × {scope.currency || 'Todas'}) ✕
            </button>
          )}
        </div>
        <div className="overflow-x-auto mt-3">
          <table className="w-full text-[11px] text-left">
            <thead>
              <tr>
                <th className="p-2">Origem</th>
                {currencies.map((c) => {
                  const activeCur = scope.currency === c;
                  return (
                    <th key={c} className="p-2 font-mono text-right">
                      <button
                        type="button"
                        aria-pressed={activeCur}
                        onClick={() => toggleCurrency(c)}
                        className={`underline-offset-2 cursor-pointer ${
                          activeCur ? 'text-[#C4A982] underline font-bold' : 'hover:text-[#C4A982]'
                        }`}
                      >
                        {c}
                      </button>
                    </th>
                  );
                })}
                <th className="p-2 text-right font-mono text-[#C4A982]">Total</th>
              </tr>
            </thead>
            <tbody>
              {countries.map((country) => {
                const activeCountry = scope.country === country;
                const rTotal = rowTotals.get(country) ?? 0;
                return (
                  <tr key={country}>
                    <th className="p-2 font-normal whitespace-nowrap">
                      <button
                        type="button"
                        aria-pressed={activeCountry}
                        onClick={() => toggleCountry(country)}
                        className={`text-left underline-offset-2 cursor-pointer ${
                          activeCountry
                            ? 'text-[#C4A982] underline font-semibold'
                            : 'hover:text-[#C4A982]'
                        }`}
                      >
                        {country}
                      </button>
                    </th>
                    {currencies.map((c) => {
                      const value = cells.get(country + '|' + c);
                      const cellActive = scope.country === country && scope.currency === c;
                      return (
                        <td
                          key={c}
                          title={value ? money(value) : 'Sem operações'}
                          className={`p-0 font-mono text-right border ${
                            cellActive ? 'border-[#C4A982]' : 'border-[#262B36]'
                          }`}
                          style={{
                            backgroundColor: value
                              ? `rgba(91,117,155,${0.12 + (0.6 * value) / max})`
                              : undefined,
                          }}
                        >
                          {value ? (
                            <button
                              type="button"
                              aria-pressed={cellActive}
                              aria-label={`Filtrar ${country} em ${c}: ${money(value)}`}
                              onClick={() => toggleCell(country, c)}
                              className="w-full h-full text-right font-mono p-2 cursor-pointer focus:outline-2 focus:outline-[#C4A982]"
                            >
                              {(value / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}
                            </button>
                          ) : (
                            <span className="block p-2 text-right text-[#8B949E]/50">—</span>
                          )}
                        </td>
                      );
                    })}
                    <td
                      className="p-2 font-mono text-right border border-[#262B36] text-[#C4A982] font-semibold"
                      title={money(rTotal)}
                    >
                      {(rTotal / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-[#343B4A] bg-[#12151B]">
                <th className="p-2 font-mono text-[#C4A982]">Total</th>
                {currencies.map((c) => {
                  const cTotal = colTotals.get(c) ?? 0;
                  return (
                    <td
                      key={c}
                      className="p-2 font-mono text-right border border-[#262B36] text-[#C4A982] font-semibold"
                      title={money(cTotal)}
                    >
                      {(cTotal / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}
                    </td>
                  );
                })}
                <td
                  className="p-2 font-mono text-right border border-[#262B36] text-[#FFFFFF] font-bold"
                  title={money(grandTotal)}
                >
                  {(grandTotal / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </section>
  );
}
