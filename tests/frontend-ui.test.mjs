import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { orders } from '../frontend/src/data.mjs';
import { commandMatches } from '../web/terminal-state.mjs';

const dataset = JSON.parse(
  readFileSync(new URL('../web/purchase-research.json', import.meta.url), 'utf8')
);
const quantReport = JSON.parse(
  readFileSync(new URL('../web/terminal-quant-report.json', import.meta.url), 'utf8')
);

const vite = await createServer({
  root: 'frontend',
  configFile: false,
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'silent',
});

after(async () => {
  await vite.close();
});

const appMod = await vite.ssrLoadModule('/src/App.tsx');
const animMod = await vite.ssrLoadModule('/src/AnimatedNumber.tsx');
const quantMod = await vite.ssrLoadModule('/src/Quant.tsx');
const globalMod = await vite.ssrLoadModule('/src/GlobalExposure.tsx');
const pipelineMod = await vite.ssrLoadModule('/src/Pipeline.tsx');

const App = appMod.default;
const { formatCompactBrl, filterAndSortOrders } = appMod;
const { AnimatedNumber, prefersReducedMotion } = animMod;
const { Quant } = quantMod;
const { GlobalExposure } = globalMod;
const { Pipeline } = pipelineMod;

test('Overview SSR renders navigation, aria attributes, Payables Aging, Categories, and CSV export', () => {
  const html = renderToStaticMarkup(React.createElement(App));
  assert.ok(html.includes('RiskLab'));
  assert.ok(html.includes('href="/editorial.html"'));
  assert.ok(html.includes('href="/analytics.html"'));
  assert.ok(html.includes('href="/data-explorer.html"'));
  assert.ok(html.includes('aria-current="page"'));
  assert.ok(html.includes('aria-label="Neutralização FX hipotética"'));
  assert.ok(html.includes('Aging de Contas a Pagar'));
  for (const bin of ['A vencer', '1–15 dias', '16–30 dias', '31+ dias']) {
    assert.ok(html.includes(bin), `Missing aging bin: ${bin}`);
  }
  assert.ok(html.includes('Gastos e Desvio por Categoria'));
  for (const cat of ['Sensores', 'Conectores', 'Placas', 'Instrumentação']) {
    assert.ok(html.includes(cat), `Missing category: ${cat}`);
  }
  assert.ok(html.includes('Exportar CSV (800)'));
  assert.ok(!html.includes('+-') && !html.includes('-+'));
});

test('What-If active badge renders when initialHedgeRatioPct > 0', () => {
  const html = renderToStaticMarkup(
    React.createElement(App, { initialHedgeRatioPct: 50 })
  );
  assert.ok(html.includes('Hedge What-If: 50% (85% efet.)'));
  assert.ok(html.includes('Cenário What-If: 50%'));
});

test('Tab 4 SSR renders delay, overdue pending, search/status/sort controls, and zero sign glitches', () => {
  const html = renderToStaticMarkup(
    React.createElement(App, { initialTab: 'suppliers_orders' })
  );
  assert.ok(html.includes('Atraso médio'));
  assert.ok(html.includes('Pendentes vencidos'));
  assert.ok(html.includes('aria-pressed='));
  assert.ok(html.includes('aria-label="Buscar pedido por PO, SKU ou fornecedor"'));
  assert.ok(html.includes('Pendente vencido'));
  assert.ok(html.includes('Entregue c/ atraso'));
  assert.ok(html.includes('aria-sort="descending"'));
  assert.ok(!html.includes('+-') && !html.includes('-+'));
});

test('Single-point sparkline renders a <circle> when initialTimelineIdx is 1', () => {
  const html = renderToStaticMarkup(
    React.createElement(App, { initialTab: 'suppliers_orders', initialTimelineIdx: 1 })
  );
  assert.ok(html.includes('<circle'));
  assert.ok(!html.includes('<polyline'));
});

test('Negative-Shapley Drawer SSR renders dialog, signed negative BRL, Composição, Arredondamento, SKU and dates', () => {
  const negOrder = orders(dataset, 10).find((o) => o.shapleyFxBrl < 0);
  assert.ok(negOrder, 'Expected at least one order with negative shapleyFxBrl');
  const html = renderToStaticMarkup(
    React.createElement(App, {
      initialTab: 'suppliers_orders',
      initialOrderPoId: negOrder.poId,
    })
  );
  assert.ok(html.includes('role="dialog"'));
  assert.ok(html.includes('aria-modal="true"'));
  assert.ok(html.includes(negOrder.poId));
  assert.ok(html.includes('-R$'));
  assert.ok(html.includes('Efeito Composição:'));
  assert.ok(html.includes('Arredondamento:'));
  assert.ok(html.includes('SKU / Categoria:'));
  assert.ok(html.includes('Promessa de Entrega:'));
  assert.ok(html.includes('Vencimento:'));
  assert.ok(html.includes('Pagamento Observado:'));
  assert.ok(!html.includes('+-') && !html.includes('-+'));
});

test('Command Palette SSR renders dynamic commands, listbox semantics, empty state, and accent-insensitive matching', () => {
  const openHtml = renderToStaticMarkup(
    React.createElement(App, { initialCommandOpen: true })
  );
  assert.ok(openHtml.includes('role="listbox"'));
  assert.ok(openHtml.includes('role="option"'));
  assert.ok(openHtml.includes('Investigar fornecedor: Han River'));
  assert.ok(openHtml.includes('Filtrar moeda: USD'));
  assert.ok(openHtml.includes('Filtrar país: China'));

  const emptyHtml = renderToStaticMarkup(
    React.createElement(App, {
      initialCommandOpen: true,
      initialCommandQuery: 'zzz_inexistente',
    })
  );
  assert.ok(emptyHtml.includes('Nenhum comando ou filtro encontrado'));

  const sampleCmds = [
    { label: 'Ir para: Países & moedas', keywords: 'pais composicao' },
    { label: 'Investigar fornecedor: São Paulo Tech', keywords: 'fornecedor' },
  ];
  assert.equal(commandMatches(sampleCmds, 'paises').length, 1);
  assert.equal(commandMatches(sampleCmds, 'sao paulo').length, 1);
  assert.equal(commandMatches(sampleCmds, 'composicao').length, 1);
});

test('Pure UI helpers formatCompactBrl and filterAndSortOrders behave deterministically', () => {
  assert.equal(formatCompactBrl(0), 'R$ 0');
  assert.equal(formatCompactBrl(940), 'R$ 940');
  assert.equal(formatCompactBrl(12500), 'R$ 13k');
  assert.equal(formatCompactBrl(-1500000), '-R$ 1,5M');

  const sampleOrders = orders(dataset, 10).slice(0, 40);
  const first = sampleOrders[0];
  const bySku = filterAndSortOrders(sampleOrders, {
    search: first.sku,
    status: 'ALL',
    sort: { key: 'poId', dir: 'asc' },
  });
  assert.ok(bySku.length >= 1);
  assert.ok(bySku.every((o) => o.sku === first.sku));

  const sortedAsc = filterAndSortOrders(sampleOrders, {
    search: '',
    status: 'ALL',
    sort: { key: 'billedBrl', dir: 'asc' },
  });
  for (let i = 1; i < sortedAsc.length; i++) {
    assert.ok(sortedAsc[i - 1].billedBrl <= sortedAsc[i].billedBrl);
  }

  const overdueOnly = filterAndSortOrders(sampleOrders, {
    search: '',
    status: 'OVERDUE_PENDING',
    sort: { key: 'delayDays', dir: 'desc' },
  });
  assert.ok(overdueOnly.every((o) => o.status === 'OVERDUE_PENDING'));
});

test('AnimatedNumber SSR renders formatted value and prefersReducedMotion checks media query safely', () => {
  const html = renderToStaticMarkup(
    React.createElement(AnimatedNumber, {
      value: 1234.56,
      format: (n) => `R$ ${n.toFixed(2).replace('.', ',')}`,
      className: 'kpi-num',
    })
  );
  assert.ok(html.includes('R$ 1234,56'));
  assert.ok(html.includes('class="kpi-num"'));
  assert.equal(prefersReducedMotion(), false);

  const prevWindow = globalThis.window;
  try {
    globalThis.window = {
      matchMedia: (q) => ({
        matches: q === '(prefers-reduced-motion: reduce)',
      }),
    };
    assert.equal(prefersReducedMotion(), true);
  } finally {
    if (prevWindow === undefined) {
      delete globalThis.window;
    } else {
      globalThis.window = prevWindow;
    }
  }
});

test('Tab 3 NDF carry/notional and Quant backtest/volatility + BRL/JPY guards render cleanly', () => {
  const tab3Html = renderToStaticMarkup(
    React.createElement(App, { initialTab: 'ndf_carry_garch' })
  );
  assert.ok(tab3Html.includes('Nocional NDF (USD)'));
  assert.ok(tab3Html.includes('Pontos a termo'));
  assert.ok(tab3Html.includes('Custo de carrego (BRL)'));
  assert.ok(tab3Html.includes('RMSE variância'));
  assert.ok(tab3Html.includes('QLIKE médio'));
  assert.ok(tab3Html.includes('Meia-vida'));

  const btHtml = renderToStaticMarkup(
    React.createElement(Quant, { report: quantReport, currency: 'USD', mode: 'backtest' })
  );
  assert.ok(btHtml.includes('Assimetria (Skewness)'));
  assert.ok(btHtml.includes('Curtose em excesso'));
  assert.ok(btHtml.includes('Instável (CF)'));
  assert.ok(btHtml.includes('Transições (00/01/10/11)'));
  assert.ok(btHtml.includes('192 / 6 / 6 / 1'));

  const brlHtml = renderToStaticMarkup(
    React.createElement(Quant, {
      report: quantReport,
      currency: 'BRL',
      mode: 'backtest',
      onSelectCurrency: () => {},
    })
  );
  assert.ok(brlHtml.includes('BRL · sem exposição cambial'));
  assert.ok(brlHtml.includes('Alternar para USD'));

  const jpyHtml = renderToStaticMarkup(
    React.createElement(Quant, { report: quantReport, currency: 'JPY', mode: 'backtest' })
  );
  assert.ok(jpyHtml.includes('Histórico quantitativo indisponível · JPY'));
});

test('GlobalExposure and Pipeline SSR render matrix totals, aria-pressed, and pipeline telemetry', () => {
  const globalHtml = renderToStaticMarkup(
    React.createElement(GlobalExposure, {
      data: dataset,
      month: 10,
      scope: { currency: 'USD', category: '', supplier: '', country: 'China' },
      onCountry: () => {},
      onCurrency: () => {},
      onPair: () => {},
    })
  );
  assert.ok(globalHtml.includes('Matriz de faturamento · país × moeda'));
  assert.ok(globalHtml.includes('<tfoot>'));
  assert.ok(globalHtml.includes('Limpar filtro (China × USD)'));
  assert.ok(globalHtml.includes('aria-pressed="true"'));

  const pipeHtml = renderToStaticMarkup(
    React.createElement(Pipeline, { data: dataset, residual: 0 })
  );
  assert.ok(pipeHtml.includes('DA ORIGEM À DECISÃO'));
  assert.ok(pipeHtml.includes('Conferência do histórico completo'));
  assert.ok(pipeHtml.includes('800'));
});
