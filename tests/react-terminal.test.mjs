import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  slice,
  orders,
  suppliers,
  costBridge,
  brl,
  signedBrl,
  ordersToCsv,
} from '../frontend/src/data.mjs';

const data = JSON.parse(
  readFileSync(new URL('../web/purchase-research.json', import.meta.url), 'utf8')
);

test('React adapter reconciles full dataset and Shapley after currency/category/supplier cross-filter', () => {
  for (const filter of [
    {},
    { currency: 'USD' },
    { category: 'Sensores' },
    { currency: 'EUR', supplier: 'Han River' },
  ]) {
    const s = slice(data, 10, filter);
    const r = orders(data, 10, filter);
    assert.equal(s.cumOrders, r.length);
    assert.ok(Math.abs(s.cumBilled - r.reduce((a, row) => a + row.billedBrl, 0)) < 0.001);
    assert.ok(
      Math.abs(s.cumVariance - s.fxEffect - s.volEffect - s.priceEffect - s.mixEffect) < 1e-7
    );
    assert.ok(
      r.every(
        (row) =>
          (!filter.currency || row.currency === filter.currency) &&
          (!filter.category || row.category === filter.category) &&
          (!filter.supplier || row.supplier === filter.supplier)
      )
    );
  }
});

test('Replay excludes later orders and censors unobserved delivery outcomes', () => {
  const january = orders(data, 1);
  const s = slice(data, 1);
  assert.equal(s.cumOrders, 80);
  assert.ok(january.every((r) => r.orderDate <= '2026-01-31'));
  for (const r of january) {
    const source = data.rows.find((x) => x.id === r.poId);
    if (source.deliveryDate > '2026-01-31') assert.ok(!r.status.startsWith('DELIVERED'));
  }
  for (const r of suppliers(data, 1)) assert.ok(r.delivered <= r.totalOrders);
});

test('An empty recut remains finite and has no invented suppliers or orders', () => {
  const f = { supplier: 'absent' };
  assert.equal(slice(data, 10, f).cumBilled, 0);
  assert.deepEqual(orders(data, 10, f), []);
  assert.deepEqual(suppliers(data, 10, f), []);
});

test('BRL has domestic purchases and outcomes but exactly zero FX attribution', () => {
  const brlSlice = slice(data, 10, { currency: 'BRL' });
  const r = orders(data, 10, { currency: 'BRL' });
  assert.equal(r.length, 80);
  assert.ok(brlSlice.cumBilled > 0);
  assert.ok(brlSlice.cumBudget > 0);
  assert.ok(brlSlice.deliveredCount > 0);
  assert.equal(brlSlice.fxEffect, 0);
  assert.ok(
    r.every((row) => row.ptaxOrderDate === 1 && row.ptaxInvoiceDate === 1 && row.shapleyFxBrl === 0)
  );
});

test('All ten currencies and twenty countries have records and reconcile to full totals', () => {
  const currencies = [...new Set(data.rows.map((r) => r.currency))];
  const countries = [...new Set(data.rows.map((r) => r.country))];
  assert.equal(currencies.length, 10);
  assert.equal(countries.length, 20);
  for (const dim of ['currency', 'country']) {
    const values = [...new Set(data.rows.map((r) => r[dim]))];
    const slices = values.map((v) => slice(data, 10, { [dim]: v }));
    assert.ok(slices.every((x) => x.cumOrders > 0));
    assert.equal(
      slices.reduce((a, s) => a + s.cumOrders, 0),
      800
    );
    assert.ok(
      Math.abs(slices.reduce((a, s) => a + s.cumBilled, 0) - data.run.actualBrl) < 0.001
    );
  }
  assert.ok(new Set(data.rows.filter((r) => r.country === 'China').map((r) => r.currency)).size > 1);
});

test('Country/currency/category cross-filter constrains suppliers and order details', () => {
  const f = { country: 'China', currency: 'USD' };
  const r = orders(data, 10, f);
  const s = slice(data, 10, f);
  assert.ok(r.length > 0);
  assert.ok(r.every((row) => row.country === 'China' && row.currency === 'USD'));
  assert.equal(r.length, s.cumOrders);
  assert.ok(suppliers(data, 10, f).every((sup) => sup.country === 'China'));
});

test('Waterfall anchors negative FX and price effects to the preceding cost rather than zero', () => {
  const bars = costBridge({ budget: 100, fx: -20, volume: 10, price: -5, mix: 2 });
  assert.deepEqual(
    bars.slice(1, 5).map((b) => [b.BaseInvisivel, b.Delta, b.signed]),
    [
      [80, 20, -20],
      [80, 10, 10],
      [85, 5, -5],
      [85, 2, 2],
    ]
  );
  assert.equal(bars.at(-1).Delta, 87);
  for (const c of data.currencies) {
    const s = slice(data, 10, { currency: c });
    const b = costBridge({
      budget: s.cumBudget,
      fx: s.fxEffect,
      volume: s.volEffect,
      price: s.priceEffect,
      mix: s.mixEffect,
    });
    assert.ok(Math.abs(b.at(-1).Delta - s.cumBilled) < 1e-7);
  }
});

test('brl and signedBrl format positive, negative, zero, -0, and sub-cent floats without sign glitches', () => {
  const norm = (s) => s.replace(/\u00a0/g, ' ');
  assert.equal(norm(brl(12798.36)), 'R$ 12.798,36');
  assert.equal(norm(brl(-0)), 'R$ 0,00');
  assert.equal(norm(brl(-0.001)), 'R$ 0,00');

  assert.equal(norm(signedBrl(12798.36)), '+R$ 12.798,36');
  assert.equal(norm(signedBrl(-12798.36)), '-R$ 12.798,36');
  assert.equal(norm(signedBrl(0)), '+R$ 0,00');
  assert.equal(norm(signedBrl(-0)), '+R$ 0,00');
  assert.equal(norm(signedBrl(-0.001)), '+R$ 0,00');
  assert.equal(norm(signedBrl(-0.005)), '-R$ 0,01');

  const allOrders = orders(data, 10);
  assert.equal(allOrders.length, 800);
  assert.ok(allOrders.some((o) => o.shapleyFxBrl < 0));
  for (const o of allOrders) {
    for (const val of [
      o.shapleyFxBrl,
      o.shapleyPriceBrl,
      o.shapleyVolBrl,
      o.shapleyMixBrl,
      o.rounding,
    ]) {
      const rendered = signedBrl(val);
      assert.ok(!rendered.includes('+-') && !rendered.includes('-+'), rendered);
    }
  }
});

test('Order enrichment exposes metadata and reconciles Drawer Shapley + rounding to billedBrl', () => {
  const allOrders = orders(data, 10);
  for (const o of allOrders) {
    assert.equal(typeof o.sku, 'string');
    assert.ok(o.sku.length > 0);
    assert.equal(typeof o.promisedDate, 'string');
    assert.equal(typeof o.dueDate, 'string');
    assert.equal(typeof o.budgetQty, 'number');
    assert.equal(typeof o.actualQty, 'number');
    assert.equal(typeof o.budgetPrice, 'number');
    assert.equal(typeof o.actualPrice, 'number');
    assert.equal(typeof o.shapleyMixBrl, 'number');
    assert.equal(typeof o.rounding, 'number');
    const sum =
      o.budgetBrl +
      o.shapleyFxBrl +
      o.shapleyVolBrl +
      o.shapleyPriceBrl +
      o.shapleyMixBrl +
      o.rounding;
    assert.ok(Math.abs(sum - o.billedBrl) < 1e-7, `${o.poId}: ${sum} vs ${o.billedBrl}`);
  }
});

test('Replay censors future deliveryDate and paidDate at month cutoff', () => {
  const january = orders(data, 1);
  let censoredDeliveries = 0;
  let censoredPayments = 0;
  for (const o of january) {
    const src = data.rows.find((x) => x.id === o.poId);
    if (src.deliveryDate && src.deliveryDate > '2026-01-31') {
      assert.equal(o.deliveryDate, null);
      censoredDeliveries++;
    } else {
      assert.equal(o.deliveryDate, src.deliveryDate);
    }
    if (src.paidDate && src.paidDate > '2026-01-31') {
      assert.equal(o.paidDate, null);
      censoredPayments++;
    } else {
      assert.equal(o.paidDate, src.paidDate);
    }
  }
  assert.ok(censoredDeliveries > 0 || censoredPayments > 0);
});

test('slice() agePayables, categories, roundingBrl and pureMixEffect reconcile to totals', () => {
  const s = slice(data, 10);
  assert.equal(s.agePayables.length, 4);
  assert.deepEqual(
    s.agePayables.map((b) => b.label),
    ['A vencer', '1–15 dias', '16–30 dias', '31+ dias']
  );
  const overdueSum = s.agePayables.slice(1).reduce((a, b) => a + b.value, 0);
  assert.ok(Math.abs(overdueSum - s.overdueBrl) < 1e-7);

  assert.equal(s.categories.length, 4);
  for (let i = 1; i < s.categories.length; i++) {
    assert.ok(s.categories[i - 1].actualBrl >= s.categories[i].actualBrl);
  }
  assert.equal(
    s.categories.reduce((a, c) => a + c.orders, 0),
    s.cumOrders
  );
  assert.ok(Math.abs(s.categories.reduce((a, c) => a + c.actualBrl, 0) - s.cumBilled) < 1e-5);
  assert.ok(Math.abs(s.categories.reduce((a, c) => a + c.budgetBrl, 0) - s.cumBudget) < 1e-5);
  assert.ok(Math.abs(s.categories.reduce((a, c) => a + c.share, 0) - 1) < 1e-9);
  assert.ok(Math.abs(s.pureMixEffect + s.roundingBrl - s.mixEffect) < 1e-12);
});

test('ordersToCsv emits UTF-8 BOM, neutralizes formula injection, and escapes quotes/commas', () => {
  const csv = ordersToCsv([
    {
      poId: '=CMD()',
      sku: '+SUM(A1)',
      supplier: '@evil, "corp"',
      country: '-abc',
      category: '\tSensores',
      currency: 'USD',
      orderDate: '2026-01-05',
      promisedDate: '2026-01-20',
      deliveryDate: null,
      dueDate: '2026-02-05',
      paidDate: null,
      status: 'OVERDUE_PENDING',
      delayDays: 5,
      budgetQty: 10,
      actualQty: 10,
      budgetPrice: 5,
      actualPrice: 5,
      ptaxOrderDate: 5.1,
      ptaxInvoiceDate: 5.2,
      budgetBrl: 255,
      billedBrl: 260,
      shapleyFxBrl: -12.34,
      shapleyPriceBrl: 0,
      shapleyVolBrl: 0,
      shapleyMixBrl: 0,
      rounding: 0.01,
    },
  ]);

  assert.ok(csv.startsWith('\uFEFFpoId,sku,supplier,'));
  const lines = csv.slice(1).split('\r\n');
  assert.equal(lines.length, 2);
  assert.ok(lines[1].startsWith("'=CMD(),'+SUM(A1),\"'@evil, \"\"corp\"\"\",'-abc,'\tSensores,"));
  // Negative numeric float must NOT be prefixed with apostrophe
  assert.ok(lines[1].includes(',-12.34,'));
});
