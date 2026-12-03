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
const formatMod = await vite.ssrLoadModule('/src/utils/format.ts');
const compMod = await vite.ssrLoadModule('/src/components/index.ts');
const ndfMod = await vite.ssrLoadModule('/src/views/NdfCarryView.tsx');

const App = appMod.default;
const { formatCompactBrl, filterAndSortOrders } = appMod;
const { AnimatedNumber, prefersReducedMotion } = animMod;
const { Quant } = quantMod;
const { GlobalExposure } = globalMod;
const { Pipeline } = pipelineMod;
const { brlExact, signedBrlExact, signedCompactBrl, percentSigned, num, percent, percentPrecise, pValue } = formatMod;
const { DeltaChip, SortableTh, TerminalShell } = compMod;
const { NdfCarryView } = ndfMod;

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

test('M2 format.ts helpers handle -0, near-zero, and signed formatting without sign glitches', () => {
  assert.equal(brlExact(-0), 'R$ 0,00');
  assert.equal(brlExact(-0.001), 'R$ 0,00');
  assert.equal(brlExact(12798.36), 'R$ 12.798,36');
  assert.equal(signedBrlExact(-0), '+R$ 0,00');
  assert.equal(signedBrlExact(-12798.36), '-R$ 12.798,36');
  assert.equal(signedCompactBrl(-0), 'R$ 0');
  assert.equal(signedCompactBrl(-1500000), '-R$ 1,5M');
  assert.equal(signedCompactBrl(42000), '+R$ 42k');
  assert.equal(percentSigned(-0), '0,0%');
  assert.equal(percentSigned(7.74, 1), '+7,7%');
  assert.equal(percentSigned(-3.21, 1), '-3,2%');
});

test('M2 DeltaChip and SortableTh preserve WAI-ARIA and sign-safety contracts', () => {
  const chipHtml = renderToStaticMarkup(
    React.createElement(DeltaChip, { value: -0 })
  );
  assert.ok(!chipHtml.includes('+-') && !chipHtml.includes('-+'));
  assert.ok(chipHtml.includes('R$ 0'));

  const thHtml = renderToStaticMarkup(
    React.createElement(
      'table',
      null,
      React.createElement(
        'thead',
        null,
        React.createElement(
          'tr',
          null,
          React.createElement(
            SortableTh,
            {
              sortKey: 'billedBrl',
              currentSort: { key: 'billedBrl', dir: 'desc' },
              onToggle: () => {},
              align: 'right',
            },
            'Faturado'
          )
        )
      )
    )
  );
  assert.match(thHtml, /<th[^>]*aria-sort="descending"/);
  assert.doesNotMatch(thHtml, /<button[^>]*aria-sort=/);
});

test('M2 Overview, NDF Tenor Ladder, GARCH Regime, Basel Traffic Light, and #orderSearch SSR contracts', () => {
  const overviewHtml = renderToStaticMarkup(React.createElement(App));
  assert.ok(overviewHtml.includes('Residual:'));
  assert.ok(overviewHtml.includes('Distribuição percentual do aging em aberto'));

  const tab3Html = renderToStaticMarkup(
    React.createElement(App, { initialTab: 'ndf_carry_garch' })
  );
  assert.ok(tab3Html.includes('Curva de Sensibilidade por Prazo (Tenor Ladder)'));
  assert.ok(tab3Html.includes('Breakeven cambial em 63 DU'));
  assert.ok(tab3Html.includes('Matriz de Cobertura sobre Exposição Aberta'));
  assert.ok(tab3Html.includes('Indicador de Regime GARCH(1,1)'));
  assert.ok(tab3Html.includes('Regime Elevado / Estresse'));

  const btHtml = renderToStaticMarkup(
    React.createElement(Quant, { report: quantReport, currency: 'USD', mode: 'backtest' })
  );
  assert.ok(btHtml.includes('Semáforo Basileia'));
  assert.ok(btHtml.includes('Amarelo'));
  assert.ok(btHtml.includes('Verde'));
  assert.ok(btHtml.includes('Rejeita H₀ (p&lt;0,05)'));
  assert.ok(btHtml.includes('Não rejeita (p≥0,05)'));
  assert.ok(btHtml.includes('ES / VaR'));

  const tab4Html = renderToStaticMarkup(
    React.createElement(App, { initialTab: 'suppliers_orders' })
  );
  assert.ok(tab4Html.includes('id="orderSearch"'));
});

test('M2 Iteration 2: format.ts guards -0, near-zero, and non-finite inputs across num/percent/percentPrecise/pValue', () => {
  assert.equal(num(-0, 2), '0,00');
  assert.equal(num(-0.001, 2), '0,00');
  assert.equal(percent(-0), '0%');
  assert.equal(percent(-0.0001), '0%');
  assert.equal(percentPrecise(-0), '0%');
  assert.equal(percentPrecise(-0.00001), '0%');

  for (const bad of [NaN, Infinity, -Infinity]) {
    assert.equal(num(bad, 1), 'Não estimável');
    assert.equal(percent(bad), 'Não estimável');
    assert.equal(percentPrecise(bad), 'Não estimável');
    assert.equal(pValue(bad), 'Não estimável');
    assert.ok(!num(bad, 1).includes('∞') && !num(bad, 1).includes('NaN'));
    assert.ok(!percent(bad).includes('∞') && !percent(bad).includes('NaN'));
  }
});

test('M2 Iteration 2: Quant guards non-finite halfLife and expectedBreaches without ∞ or NaN', () => {
  const degenReport = structuredClone(quantReport);
  degenReport.currencies.USD.volatility.parameters.halfLife = Infinity;
  degenReport.currencies.USD.backtests.gaussian.expectedBreaches = undefined;

  const volHtml = renderToStaticMarkup(
    React.createElement(Quant, { report: degenReport, currency: 'USD', mode: 'volatility' })
  );
  assert.ok(volHtml.includes('Não estacionário (α+β ≥ 1)'));
  assert.ok(!volHtml.includes('∞'));
  assert.ok(!volHtml.includes('NaN'));

  const btHtml = renderToStaticMarkup(
    React.createElement(Quant, { report: degenReport, currency: 'USD', mode: 'backtest' })
  );
  assert.ok(!btHtml.includes('NaN'));
  assert.ok(!btHtml.includes('∞'));
});

test('M2 Iteration 2: Hero KPI mitigation badge is sign-safe across all 10 currencies (incl. CNY & BRL) and avoids duplicate % at 0% hedge', () => {
  const cnyHtml = renderToStaticMarkup(
    React.createElement(App, { initialCurrencyFilter: 'CNY', initialHedgeRatioPct: 50 })
  );
  assert.ok(cnyHtml.includes('+R$ 4.844,00 mitig.'), `Expected +R$ 4.844,00 mitig. in CNY HTML`);
  assert.ok(!cnyHtml.includes('-R$ -'));

  const brlHtml = renderToStaticMarkup(
    React.createElement(App, { initialCurrencyFilter: 'BRL', initialHedgeRatioPct: 50 })
  );
  assert.ok(brlHtml.includes('R$ 0,00 mitig.'), `Expected R$ 0,00 mitig. in BRL HTML`);
  assert.ok(!brlHtml.includes('-R$ 0'));

  for (const cur of dataset.currencies) {
    for (const hedge of [0, 50]) {
      const html = renderToStaticMarkup(
        React.createElement(App, { initialCurrencyFilter: cur, initialHedgeRatioPct: hedge })
      );
      assert.ok(!html.includes('-R$ -'), `Double-minus found for ${cur} hedge=${hedge}`);
      assert.doesNotMatch(
        html,
        /-R\$\s*0(?:,00)?(?![,\d])/,
        `Negative zero BRL found for ${cur} hedge=${hedge}`
      );
      assert.ok(!html.includes('+-') && !html.includes('-+'), `Sign glitch found for ${cur} hedge=${hedge}`);
    }
  }

  // At 0% hedge, badge shows signed variance % and secondaryValue should not duplicate it
  const zeroHedgeHtml = renderToStaticMarkup(
    React.createElement(App, { initialCurrencyFilter: 'USD', initialHedgeRatioPct: 0 })
  );
  assert.ok(!zeroHedgeHtml.includes('(+7,7%)') && !zeroHedgeHtml.includes('(7,7%)'));
});

test('M2 Iteration 2: TerminalShell <main> keys on activeTab (not pulseTrigger) and NdfCarryView disables non-zero presets on zero exposure', () => {
  const shellSrc = readFileSync(
    new URL('../frontend/src/components/TerminalShell.tsx', import.meta.url),
    'utf8'
  );
  assert.match(shellSrc, /<main[\s\S]*?key=\{activeTab\}/);
  assert.doesNotMatch(shellSrc, /key=\{pulseKey\}/);

  const shellA = renderToStaticMarkup(
    React.createElement(
      TerminalShell,
      {
        activeTab: 'overview',
        onSelectTab: () => {},
        timelineIdx: 10,
        currentSliceLabel: 'out. de 2026',
        isPlayingTimeline: false,
        onToggleReplay: () => {},
        onScrubTimeline: () => {},
        hedgeRatioPct: 0,
        onHedgeRatioChange: () => {},
        fxSaved: 0,
        currencyFilter: 'ALL',
        onCurrencyChange: () => {},
        countryFilter: 'ALL',
        onCountryChange: () => {},
        categoryFilter: 'ALL',
        onCategoryChange: () => {},
        crossFilteredSupplier: 'ALL',
        onClearSupplier: () => {},
        activeFilterCount: 0,
        onResetAllFilters: () => {},
        currencies: ['USD'],
        countries: ['China'],
        categories: ['Sensores'],
        filteredOrdersCount: 10,
        onExportCsv: () => {},
        onOpenCommandPalette: () => {},
        datasetMeta: {
          rows: 800,
          countriesCount: 6,
          currenciesCount: 10,
          asOf: '2026-10-31',
          sha256: 'abc1234',
        },
        reportAsOf: '2026-10-31',
        pulseKey: 'overview-0',
      },
      React.createElement('div', null, 'child')
    )
  );
  assert.ok(shellA.includes('<main'));

  const zeroExpHtml = renderToStaticMarkup(
    React.createElement(NdfCarryView, {
      report: quantReport,
      currencyFilter: 'USD',
      cdiRatePct: 11.25,
      sofrCupomPct: 4.85,
      ndfNotionalOverride: null,
      computedMetrics: {
        adjBilled: 0,
        adjVariance: 0,
        adjVariancePct: 0,
        adjFx: 0,
        fxSaved: 0,
        adjOnTime: 0,
        adjOverdue: 0,
        ndfCurrency: 'USD',
        openNdfFcy: 0,
        openNdfBrl: 0,
        effectiveNdfNotional: 0,
        spotPtax: 5.342,
        forwardNdfRate: 5.4206,
        forwardPoints: 0.0786,
        carryCostBrl: 0,
        waterfallBridge: [],
      },
      onCdiRateChange: () => {},
      onSofrCupomChange: () => {},
      onNdfNotionalChange: () => {},
      onSelectCurrency: () => {},
    })
  );
  const disabledBtns = zeroExpHtml.match(/<button[^>]*disabled=""[^>]*>(50|80|100)%<\/button>/g) ?? [];
  assert.equal(disabledBtns.length, 3, 'Expected 50%, 80%, and 100% presets disabled when openNdfFcy === 0');
  assert.doesNotMatch(zeroExpHtml, /<button[^>]*disabled=""[^>]*>0%<\/button>/);
});

const supOrdersMod = await vite.ssrLoadModule('/src/views/SuppliersOrdersView.tsx');
const { SuppliersOrdersView } = supOrdersMod;
const { computeExposureMatrix, formatHeatmapValue } = globalMod;
const { selectRows } = await vite.ssrLoadModule('/src/data.mjs');

test('M3 format.ts: percentSigned avoids -0,0% / +0,0% on near-zero values and handles non-finite inputs', () => {
  assert.equal(percentSigned(-0.0336, 1), '0,0%');
  assert.equal(percentSigned(0.0336, 1), '0,0%');
  assert.equal(percentSigned(-0.0001, 1), '0,0%');
  assert.equal(percentSigned(-0.004, 2), '0,00%');
  assert.equal(percentSigned(-0.06, 1), '-0,1%');
  assert.equal(percentSigned(0.06, 1), '+0,1%');
  assert.equal(percentSigned(NaN), 'Não estimável');
  assert.equal(percentSigned(Infinity), 'Não estimável');
  assert.equal(percentSigned(-Infinity), 'Não estimável');
});

test('M3 SuppliersOrdersView: institutional risk summary strip, Wilson numeric bounds, risk tiers, and clear-filter button', () => {
  const htmlM10 = renderToStaticMarkup(
    React.createElement(App, { initialTab: 'suppliers_orders', initialTimelineIdx: 10 })
  );
  for (const heading of [
    'Concentração de Fornecedores',
    'Maior Risco Exposto',
    'SLA &amp; Confiabilidade (Wilson 95%)',
    'Exposição Cambial (Deriva FX)',
    'Risco / Tier',
    'Moeda / PTAX',
    'Faturado / FX',
  ]) {
    assert.ok(htmlM10.includes(heading), `Expected heading/label ${heading} in M3 SuppliersOrdersView`);
  }
  assert.ok(htmlM10.includes('id="mobileOrderSort"'));
  assert.match(htmlM10, /\[\d+% – \d+%\]/, 'Expected numeric Wilson 95% bounds');
  assert.ok(htmlM10.includes('Crítico') || htmlM10.includes('Confiável'));
  assert.ok(!htmlM10.includes('+-') && !htmlM10.includes('-+'));
  assert.doesNotMatch(htmlM10, /-R\$\s*0(?:,00)?(?![,\d])/);

  const htmlM1 = renderToStaticMarkup(
    React.createElement(App, { initialTab: 'suppliers_orders', initialTimelineIdx: 1 })
  );
  assert.ok(htmlM1.includes('n &lt; 30'), 'Expected small-sample n < 30 tag in Month 1');
  assert.ok(!htmlM1.includes('NaN'));

  const filteredHtml = renderToStaticMarkup(
    React.createElement(SuppliersOrdersView, {
      suppliers: [],
      crossFilteredSupplier: 'Han River',
      onToggleSupplier: () => {},
      orderSearch: '',
      onOrderSearchChange: () => {},
      orderStatusFilter: 'ALL',
      onOrderStatusChange: () => {},
      orderStatusCounts: {
        ALL: 0,
        OVERDUE_PENDING: 0,
        DELIVERED_LATE: 0,
        DELIVERED_ON_TIME: 0,
        PENDING: 0,
      },
      orderSort: { key: 'billedBrl', dir: 'desc' },
      onToggleSort: () => {},
      visibleOrders: [],
      orderLimit: 30,
      onLoadMore: () => {},
      drawerOrderPoId: null,
      onOpenDrawer: () => {},
      cutoffDate: '2026-10-28',
    })
  );
  assert.ok(filteredHtml.includes('Limpar filtro: Han River'));
});

test('M3 OrderDrawer: 5-stage lifecycle stepper, mini Shapley attribution bar, and ARIA focus/title wiring', () => {
  const negOrder = orders(dataset, 10).find((o) => o.shapleyFxBrl < 0);
  assert.ok(negOrder);
  const drawerHtml = renderToStaticMarkup(
    React.createElement(App, {
      initialTab: 'suppliers_orders',
      initialOrderPoId: negOrder.poId,
    })
  );
  assert.ok(drawerHtml.includes('aria-labelledby="order-drawer-title"'));
  assert.ok(drawerHtml.includes('id="order-drawer-title"'));
  assert.ok(drawerHtml.includes('Ciclo de Vida do Pedido (5 Etapas)'));
  assert.ok(drawerHtml.includes('Peso relativo |Shapley|'));
  assert.ok(drawerHtml.includes('Distribuição proporcional dos fatores Shapley'));
  assert.ok(drawerHtml.includes('sm:max-w-lg'));
  assert.ok(drawerHtml.includes('overflow-x-hidden'));
  assert.ok(!drawerHtml.includes('+-') && !drawerHtml.includes('-+'));
});

test('M3 GlobalExposure: calibrated legend, %/R$ toggle, accounting identities, and zero legacy hexes', () => {
  const globalSrc = readFileSync(
    new URL('../frontend/src/GlobalExposure.tsx', import.meta.url),
    'utf8'
  );
  for (const legacyHex of [
    '#12151B',
    '#161A22',
    '#1E232D',
    '#262B36',
    '#343B4A',
    '#8B949E',
    '#C4A982',
    '#5B759B',
    '#E5E5DC',
    '#FFFFFF',
  ]) {
    assert.ok(!globalSrc.includes(legacyHex), `Legacy hex ${legacyHex} still present in GlobalExposure.tsx`);
  }

  const globalHtml = renderToStaticMarkup(
    React.createElement(GlobalExposure, {
      data: dataset,
      month: 10,
      scope: { currency: '', category: '', supplier: '', country: '' },
      onCountry: () => {},
      onCurrency: () => {},
      onPair: () => {},
    })
  );
  assert.ok(globalHtml.includes('aria-label="Unidade da matriz"'));
  assert.ok(globalHtml.includes('R$ (mil)'));
  assert.ok(globalHtml.includes('Part. (%)'));
  assert.ok(globalHtml.includes('Escala calibrada'));
  assert.ok(globalHtml.includes('Pico:'));

  // Accounting math checks across full, filtered, and empty scopes
  const fullRows = selectRows(dataset, 10, {});
  const fullMatrix = computeExposureMatrix(fullRows);
  const sumRowTotals = [...fullMatrix.rowTotals.values()].reduce((a, b) => a + b, 0);
  const sumColTotals = [...fullMatrix.colTotals.values()].reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(sumRowTotals - fullMatrix.grandTotal) < 0.01);
  assert.ok(Math.abs(sumColTotals - fullMatrix.grandTotal) < 0.01);
  assert.equal(formatHeatmapValue(fullMatrix.grandTotal, fullMatrix.grandTotal, 'pct'), '100,0%');

  const chinaRows = selectRows(dataset, 10, { country: 'China' });
  const chinaMatrix = computeExposureMatrix(chinaRows);
  assert.equal(formatHeatmapValue(chinaMatrix.grandTotal, chinaMatrix.grandTotal, 'pct'), '100,0%');

  const emptyRows = selectRows(dataset, 10, { country: 'Brasil', supplier: 'Han River' });
  const emptyMatrix = computeExposureMatrix(emptyRows);
  assert.equal(emptyMatrix.grandTotal, 0);
  assert.equal(formatHeatmapValue(0, emptyMatrix.grandTotal, 'pct'), '0,0%');
});

test('M3 Pipeline: interactive 3-stage lineage cards, inspector panel, real gate statuses, and zero legacy hexes', () => {
  const pipeSrc = readFileSync(
    new URL('../frontend/src/Pipeline.tsx', import.meta.url),
    'utf8'
  );
  for (const legacyHex of [
    '#12151B',
    '#161A22',
    '#1E232D',
    '#262B36',
    '#343B4A',
    '#8B949E',
    '#C4A982',
    '#5B759B',
    '#E5E5DC',
    '#FFFFFF',
  ]) {
    assert.ok(!pipeSrc.includes(legacyHex), `Legacy hex ${legacyHex} still present in Pipeline.tsx`);
  }

  const pipeCleanHtml = renderToStaticMarkup(
    React.createElement(Pipeline, { data: dataset, residual: 0 })
  );
  assert.ok(pipeCleanHtml.includes('aria-label="Etapas da linhagem de dados"'));
  assert.ok(pipeCleanHtml.includes('Seed 202610'));
  assert.ok(pipeCleanHtml.includes('Gates OK (0 erros)'));
  assert.ok(pipeCleanHtml.includes('Reconciliado'));
  assert.ok(pipeCleanHtml.includes('Inspetor da Etapa 01'));
  assert.ok(pipeCleanHtml.includes('Regras de Geração Determinística'));
  assert.ok(pipeCleanHtml.includes('Premissas de Câmbio Orçado'));

  const pipeDriftHtml = renderToStaticMarkup(
    React.createElement(Pipeline, { data: dataset, residual: 12.34 })
  );
  assert.ok(pipeDriftHtml.includes('Com resíduo'));
});
