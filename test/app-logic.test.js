const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const http = require('node:http');

const ROOT = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

function extractScripts(source) {
  const scripts = [];
  const re = /<script\b[^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(source)) !== null) {
    if (m[1].trim()) scripts.push(m[1]);
  }
  return scripts;
}

function makeFakeElement(id = '', tag = 'div', resolver = null) {
  const attrs = new Map();
  const classes = new Set();
  const childQueryMap = new Map();
  const style = {
    setProperty: () => {},
    removeProperty: () => '',
    getPropertyValue: () => ''
  };
  const dataset = {};
  const el = {
    id,
    tagName: tag.toUpperCase(),
    nodeName: tag.toUpperCase(),
    nodeType: 1,
    hidden: false,
    value: '',
    checked: false,
    disabled: false,
    selectedIndex: 0,
    options: [],
    elements: {},
    style,
    dataset,
    children: [],
    previousElementSibling: null,
    nextElementSibling: null,
    isConnected: true,
    _innerHTML: '',
    _textContent: '',
    classList: {
      add: (...xs) => xs.forEach(x => classes.add(x)),
      remove: (...xs) => xs.forEach(x => classes.delete(x)),
      toggle: (x, f) => {
        const on = f === undefined ? !classes.has(x) : !!f;
        if (on) classes.add(x); else classes.delete(x);
        return on;
      },
      contains: x => classes.has(x)
    },
    setAttribute(k, v) { attrs.set(k, String(v)); },
    getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
    hasAttribute(k) { return attrs.has(k); },
    matches: () => false,
    querySelector(sel) {
      if (resolver && sel.startsWith('#')) return resolver(sel);
      if (!childQueryMap.has(sel)) {
        const childTag = sel.includes('input') ? 'input' : sel.includes('select') ? 'select' : 'div';
        childQueryMap.set(sel, makeFakeElement(sel.startsWith('#') ? sel.slice(1) : '', childTag, resolver));
      }
      return childQueryMap.get(sel);
    },
    querySelectorAll: () => [],
    closest: () => null,
    addEventListener: () => {},
    dispatchEvent: () => true,
    focus: () => {},
    select: () => {},
    setSelectionRange: () => {},
    scrollIntoView: () => {},
    after: () => {},
    remove: () => {},
    replaceWith: () => {},
    insertAdjacentHTML: () => {},
    appendChild: c => { el.children.push(c); return c; },
    set innerHTML(v) { el._innerHTML = String(v); },
    get innerHTML() { return el._innerHTML; },
    set textContent(v) { el._textContent = String(v); },
    get textContent() { return el._textContent; }
  };
  return el;
}

function loadAppContext({ fakeNow, capacitor = null, onSetItem = null, swRegister = null, initialStorage = null } = {}) {
  const scripts = extractScripts(html);
  const store = new Map(initialStorage ? Object.entries(initialStorage) : []);
  const els = new Map();
  const getEl = sel => {
    const id = sel.startsWith('#') ? sel.slice(1) : sel;
    if (!els.has(id)) els.set(id, makeFakeElement(id, 'div', getEl));
    return els.get(id);
  };
  for (const id of ['app', 'bn', 'pc', 'pvb', 'hdm', 'hdq', 'ts', 'ov', 'md', 'cv', 'ce', 'cr', 'kp', 'mf', 'splash', 'cl', 'ha', 'hl']) {
    getEl(id);
  }
  const mfEl = getEl('mf');
  mfEl.elements = {
    type: makeFakeElement('', 'select', getEl),
    categoryId: makeFakeElement('', 'select', getEl),
    walletId: makeFakeElement('', 'select', getEl),
    pocketId: makeFakeElement('', 'select', getEl),
    dailyOn: makeFakeElement('', 'input', getEl),
    amount: makeFakeElement('', 'input', getEl),
    title: makeFakeElement('', 'input', getEl),
    datetime: makeFakeElement('', 'input', getEl),
    q: makeFakeElement('', 'input', getEl)
  };

  const RealDate = Date;
  const FakeDate = fakeNow
    ? class extends RealDate {
        constructor(...args) {
          if (args.length === 0) return new RealDate(fakeNow);
          return new RealDate(...args);
        }
        static now() { return new RealDate(fakeNow).getTime(); }
      }
    : RealDate;

  const doc = {
    body: makeFakeElement('body', 'body', getEl),
    documentElement: makeFakeElement('html', 'html', getEl),
    querySelector: s => (s.startsWith('#') ? getEl(s) : makeFakeElement('', 'meta', getEl)),
    querySelectorAll: () => [],
    getElementById: id => getEl('#' + id),
    createElement: tag => makeFakeElement('', tag, getEl),
    createTreeWalker: () => ({ nextNode: () => null }),
    addEventListener: () => {}
  };

  class NoopObserver {
    observe() {}
    disconnect() {}
    takeRecords() { return []; }
  }

  const loadHandlers = [];
  const ctx = {
    console,
    Math,
    JSON,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Map,
    Set,
    RegExp,
    Error,
    SyntaxError,
    TypeError,
    Intl,
    Promise,
    Uint8Array,
    btoa: str => Buffer.from(str, 'binary').toString('base64'),
    performance: { now: () => 0 },
    Date: FakeDate,
    setTimeout: () => 1,
    clearTimeout: () => {},
    requestAnimationFrame: () => 1,
    matchMedia: () => ({ matches: false, addEventListener: () => {} }),
    localStorage: {
      getItem: k => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => {
        if (onSetItem) onSetItem(k, v);
        store.set(k, String(v));
      },
      removeItem: k => store.delete(k)
    },
    navigator: {
      onLine: true,
      userAgent: 'NodeTest',
      serviceWorker: swRegister ? { register: swRegister } : undefined
    },
    document: doc,
    window: null,
    Capacitor: capacitor || undefined,
    location: { protocol: 'http:', hostname: '127.0.0.1', href: 'http://127.0.0.1:3000/', pathname: '/', search: '', hash: '', reload: () => {} },
    history: { replaceState: () => {}, pushState: () => {} },
    URL,
    Blob,
    MutationObserver: NoopObserver,
    IntersectionObserver: NoopObserver,
    HTMLSelectElement: function () {},
    NodeFilter: { SHOW_TEXT: 4 },
    Event: function (t) { this.type = t; },
    FormData: function () { return []; }
  };
  ctx.HTMLSelectElement.prototype = { value: '', selectedIndex: 0 };
  ctx.window = ctx;
  ctx.scrollTo = () => {};
  ctx.addEventListener = (ev, fn) => {
    if (ev === 'load' && typeof fn === 'function') loadHandlers.push(fn);
  };

  vm.createContext(ctx);
  for (const code of scripts) {
    vm.runInContext(code, ctx);
  }
  const run = expr => vm.runInContext(expr, ctx);
  Object.defineProperty(ctx, '_S', { get: () => run('S') });
  return { ctx, els, getEl, run, loadHandlers, store };
}

test('All inline scripts in index.html parse cleanly without syntax errors', () => {
  const scripts = extractScripts(html);
  assert.ok(scripts.length >= 4);
  for (const code of scripts) {
    assert.doesNotThrow(() => new vm.Script(code));
  }
});

test('AI files and references are completely removed from client & server', () => {
  const removed = ['ai.js', 'ai-client.js', 'www/ai-client.js', 'lib/ai-logic.js', 'test/ai.test.js', 'test/ai-client.test.js', '.env.example'];
  for (const rel of removed) {
    assert.equal(fs.existsSync(path.join(ROOT, rel)), false, `${rel} should be deleted`);
  }
  assert.equal(/\/api\/ai|ai-client\.js|aiConsentOv|CelenganAIKey|aiAnalyticsCard|prevSharePct/i.test(html), false);
});

test('App boots cleanly without ReferenceError and renders tabs/modals', () => {
  const { ctx, run } = loadAppContext({ fakeNow: '2026-12-10T10:00:00' });
  assert.doesNotThrow(() => ctx.render());
  assert.doesNotThrow(() => run('FORMS.set()'));
  assert.doesNotThrow(() => run('FORMS.tx()'));
  assert.doesNotThrow(() => ctx.REP());
});

test('A1: calculateBudgetFunding ignores tracking/income categories and sums per-category remaining', () => {
  const { ctx } = loadAppContext({ fakeNow: '2026-12-10T10:00:00' });
  const res = ctx.calculateBudgetFunding({
    wallets: [
      { id: 'w1', balance: 1000000, includeInBudget: true },
      { id: 'w2', balance: 500000, includeInBudget: false }
    ],
    categories: [
      { id: 'c1', kind: 'expense', type: 'limit', budget: 300000 },
      { id: 'c2', kind: 'expense', type: 'limit', budget: 200000 },
      { id: 'c3', kind: 'expense', type: 'tracking', budget: 999999 },
      { id: 'i1', kind: 'income', type: 'tracking', budget: 0 }
    ],
    transactions: [
      { type: 'expense', categoryId: 'c1', amount: 400000, date: '2026-12-02' }, // over-budget by 100k -> remaining 0 (must not eat c2)
      { type: 'expense', categoryId: 'c2', amount: 50000, date: '2026-12-03' },  // remaining 150k
      { type: 'expense', categoryId: 'c3', amount: 250000, date: '2026-12-04' }, // tracking -> ignored
      { type: 'income', categoryId: 'i1', amount: 800000, date: '2026-12-01' }   // income -> ignored
    ],
    period: '2026-12',
    sweptAmount: 20000
  });
  assert.equal(res.totalBudgeted, 500000);
  assert.equal(res.totalSpentLimit, 450000);
  assert.equal(res.totalSpent, 450000);
  assert.equal(res.remainingBudget, 130000); // max(0, (0 + 150000) - 20000)
  assert.equal(res.unallocatedFunds, 870000);
  assert.equal(res.status, 'surplus');
});

test('A2, A5, A6: evalAB uses proportional rounding, clamps down, and includes zero-spend months in divisor', () => {
  const { ctx, run } = loadAppContext({ fakeNow: '2026-12-10T10:00:00' });
  const S = run('S');
  const cSmall = S.categories.find(c => c.name === 'Parkir'); // budget 10.000
  const cMid = S.categories.find(c => c.name === 'Kuota/Pulsa'); // budget 50.000
  const cBig = S.categories.find(c => c.name === 'Makan & Minum'); // budget 1.500.000
  cSmall.budget = 15000;
  cMid.budget = 100000;

  S.transactions = [
    // Earliest tx in 2026-09 so window = [2026-09, 2026-10, 2026-11] (3 months)
    { id: 't1', type: 'expense', categoryId: cSmall.id, amount: 30000, date: '2026-11-05' }, // avg = 30k/3 = 10k (< 70% of 15k), 10k*1.05=10.5k -> step 1000 -> 11k <= 15k
    { id: 't2', type: 'expense', categoryId: cMid.id, amount: 180000, date: '2026-09-10' }, // avg = 180k/3 = 60k (< 70% of 100k), 60k*1.05=63k -> step 5000 -> 65k
    { id: 't3', type: 'expense', categoryId: cBig.id, amount: 6000000, date: '2026-10-12' } // avg = 2M (> 1.5M), 2M*1.1=2.2M -> step 10000 -> 2.2M
  ];

  const rows = ctx.evalAB('2026-12');
  const rSmall = rows.find(r => r.id === cSmall.id);
  const rMid = rows.find(r => r.id === cMid.id);
  const rBig = rows.find(r => r.id === cBig.id);

  assert.equal(rSmall.avg, 10000);
  assert.equal(rSmall.n, 3);
  assert.equal(rSmall.code, 'down');
  assert.equal(rSmall.nb, 11000);
  assert.ok(rSmall.nb <= rSmall.old);

  assert.equal(rMid.avg, 60000);
  assert.equal(rMid.nb, 65000);

  assert.equal(rBig.avg, 2000000);
  assert.equal(rBig.nb, 2200000);
});

test('A3 & A4: ACT.apAB and FORMS.ecat store monthly budgets in c.bm[m] without mutating historical c.budget', () => {
  const { ctx, getEl, run } = loadAppContext({ fakeNow: '2026-12-10T10:00:00' });
  const S = run('S');
  const c = S.categories.find(x => x.name === 'Makan & Minum');
  const origBudget = c.budget; // 1.500.000
  ctx._abItem = { id: c.id, name: c.name, icon: c.icon, old: origBudget, nb: 1800000, avg: 1650000, code: 'up', n: 3 };
  run("AB = [_abItem]; MF = '2026-12'; ACT.apAB();");

  assert.equal(c.budget, origBudget, 'global c.budget must not be overwritten');
  assert.equal(c.bm['2026-12'], 1800000);
  assert.equal(run("bud(S.categories.find(x => x.name === 'Makan & Minum'), '2026-11')"), origBudget);
  assert.equal(run("bud(S.categories.find(x => x.name === 'Makan & Minum'), '2026-12')"), 1800000);

  // Now simulate FORMS.ecat save for 2026-12
  ctx._cid = c.id;
  ctx._subArg = { name: c.name, icon: c.icon, type: 'limit', daily: 'on', bm: '1950000' };
  const res = run("FORMS.ecat(_cid); SUB(_subArg);");
  assert.notEqual(res, false);
  assert.equal(c.budget, origBudget);
  assert.equal(c.bm['2026-12'], 1950000);
  assert.equal(run("bud(S.categories.find(x => x.name === 'Makan & Minum'), '2026-10')"), origBudget);
  assert.ok(getEl('ts').textContent.length > 0);
});

test('A7 & A8: budgetFundingCardHTML hides unallocated status on past months & ACT.sweep confirms mid-month', () => {
  const { ctx, getEl, run } = loadAppContext({ fakeNow: '2026-12-10T10:00:00' });
  const S = run('S');
  run("MF = '2026-11';");
  const pastHtml = ctx.budgetFundingCardHTML();
  assert.equal(pastHtml.includes('bf-status'), false);

  run("MF = '2026-12';");
  const curHtml = ctx.budgetFundingCardHTML();
  assert.equal(curHtml.includes('bf-status'), true);

  // Fund operational wallet w2 and run ACT.sweep on Dec 10 (before Dec 31) -> must open confirmation modal
  const w2 = S.wallets.find(w => w.id === 'w2');
  w2.balance = 5000000;
  const txCountBefore = S.transactions.length;
  run('ACT.sweep();');
  assert.equal(S.transactions.length, txCountBefore, 'should wait for confirmation before sweeping mid-month');
  assert.equal(getEl('ov').hidden, false);
  assert.ok(getEl('md').innerHTML.includes('21 hari'), 'should display remaining days in current month');
  run('ACT.yes();');
  assert.equal(S.transactions.length, txCountBefore + 1);
  assert.equal(S.transactions.at(-1).isBudgetSweep, true);
});

test('A9 & A10: trendCard, REP, and histAnalyticsView use pro-rata comparison and unified calendar days', () => {
  // Dec 10 of 2026; Nov 2026 has 30 days -> 10/30 = 1/3
  const { ctx, getEl, run } = loadAppContext({ fakeNow: '2026-12-10T10:00:00' });
  const S = run('S');
  S.transactions = [
    { id: 'p1', type: 'expense', title: 'Nov', amount: 3000000, date: '2026-11-15T10:00', categoryId: 'k1', walletId: 'w1' },
    { id: 'c1', type: 'expense', title: 'Dec', amount: 1000000, date: '2026-12-01T10:00', categoryId: 'k1', walletId: 'w1' },
    { id: 'c2', type: 'income', title: 'Gaji', amount: 5000000, date: '2026-12-02T10:00', categoryId: 'ik1', walletId: 'w2' }
  ];

  // Pro-rata Nov for 10 days = 3,000,000 * (10/30) = 1,000,000 -> 0% diff (not -67%)
  const tHtml = ctx.trendCard();
  assert.ok(tHtml.includes('0%'), `Expected 0% pro-rata comparison in trendCard, got: ${tHtml}`);

  run("MF = '2026-12'; R3 = false;");
  ctx.REP();
  const repMd = getEl('md').innerHTML;
  assert.ok(repMd.includes('0% vs bulan lalu'), 'REP must use pro-rata comparison');
  // Dec average/day = 1,000,000 / 10 days = Rp 100.000
  assert.ok(repMd.includes('Rata-rata/hari: Rp') && repMd.includes('100.000'), `Expected Rp 100.000/day in REP, got: ${repMd}`);

  // histAnalyticsView for Dec 2026 must also divide 1,000,000 by 10 days = Rp 100.000 (not 1 or 2 tx days)
  const haHtml = run("histAnalyticsView(hist())");
  assert.ok(haHtml.includes('100.000'), `Expected Rp 100.000/day in histAnalyticsView, got: ${haHtml}`);

  // Past month Nov 2026 must divide 3,000,000 by 30 days = Rp 100.000
  const haNovHtml = run("MF = '2026-11'; R3 = false; histAnalyticsView(hist())");
  assert.ok(haNovHtml.includes('100.000'), `Expected Rp 100.000/day in Nov histAnalyticsView, got: ${haNovHtml}`);
});

test('server.js serves built www/ and returns 404 for missing static assets and /api/ai/*', async () => {
  const { createApp } = require('../server');
  const app = createApp();
  const server = http.createServer(app);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const fetchStatus = p => new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path: p }, res => {
      res.resume();
      resolve(res.statusCode);
    }).on('error', reject);
  });
  try {
    assert.equal(await fetchStatus('/'), 200);
    assert.equal(await fetchStatus('/ai-client.js'), 404);
    assert.equal(await fetchStatus('/missing.css'), 404);
    assert.equal(await fetchStatus('/missing.png'), 404);
    assert.equal(await fetchStatus('/api/ai/status'), 404);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test('weekBounds clips Monday-Sunday window at month start and end', () => {
  const { ctx } = loadAppContext({ fakeNow: '2026-12-16T10:00:00' });

  const mid = ctx.weekBounds(new Date('2026-12-16T10:00:00')); // Wed Dec 16 2026
  assert.equal(mid.start, '2026-12-14');
  assert.equal(mid.end, '2026-12-20');
  assert.equal(mid.weekDays, 7);
  assert.equal(mid.weekDaysLeft, 5);
  assert.equal(mid.futureWeekDays, 4);

  const monthEnd = ctx.weekBounds(new Date('2026-12-28T10:00:00')); // Mon Dec 28 2026
  assert.equal(monthEnd.start, '2026-12-28');
  assert.equal(monthEnd.end, '2026-12-31');
  assert.equal(monthEnd.weekDays, 4);
  assert.equal(monthEnd.weekDaysLeft, 4);
  assert.equal(monthEnd.futureWeekDays, 3);

  const monthStart = ctx.weekBounds(new Date('2027-01-01T10:00:00')); // Fri Jan 1 2027
  assert.equal(monthStart.start, '2027-01-01');
  assert.equal(monthStart.end, '2027-01-03');
  assert.equal(monthStart.weekDays, 3);
  assert.equal(monthStart.weekDaysLeft, 3);
  assert.equal(monthStart.futureWeekDays, 2);

  const lastDay = ctx.weekBounds(new Date('2026-12-31T10:00:00')); // Thu Dec 31 2026
  assert.equal(lastDay.start, '2026-12-28');
  assert.equal(lastDay.end, '2026-12-31');
  assert.equal(lastDay.weekDays, 4);
  assert.equal(lastDay.weekDaysLeft, 1);
  assert.equal(lastDay.futureWeekDays, 0);
});

test('safe() computes weekly limit without double counting and handles overspend, redistribution, zero balance, bills, and non-daily spend', () => {
  const setup = (fakeNow, bal, bills, txs = []) => {
    const h = loadAppContext({ fakeNow });
    const S = h.run('S');
    S.wallets = [{ id: 'w1', name: 'Utama', type: 'cash', icon: '💵', balance: bal, daily: true }];
    S.pockets = [];
    S.categories = [
      { id: 'c1', name: 'Makan', icon: '🍜', kind: 'expense', type: 'limit', daily: true, budget: 0 },
      { id: 'c2', name: 'Besar', icon: '🛒', kind: 'expense', type: 'limit', daily: false, budget: 0 }
    ];
    S.schedules = bills > 0
      ? [{ id: 'sc1', title: 'Listrik', type: 'expense', amount: bills, active: true, nextDate: fakeNow.slice(0, 10) }]
      : [];
    S.transactions = txs;
    return { ...h, S };
  };

  // Mon 28 Dec 2026: bal 1.000.000, bills 200.000, weekSpent 0
  const base = setup('2026-12-28T09:00:00', 1000000, 200000);
  const s0 = base.ctx.safe();
  assert.equal(s0.weekStart, '2026-12-28');
  assert.equal(s0.weekEnd, '2026-12-31');
  assert.equal(s0.weekDays, 4);
  assert.equal(s0.weekLimit, 800000);
  assert.equal(s0.weekRemaining, 800000);
  assert.equal(s0.dailyAllow, 200000);
  assert.equal(s0.todayLimit, 200000);
  assert.equal(s0.todayRemaining, 200000);

  // Spend Rp50.000 daily on Monday (wallet balance drops to 950.000) -> weekLimit stays 800.000 (no double counting)
  const after50 = setup('2026-12-28T12:00:00', 950000, 200000, [
    { id: 't1', type: 'expense', title: 'Makan', amount: 50000, date: '2026-12-28T11:30', walletId: 'w1', categoryId: 'c1', daily: true }
  ]);
  const s1 = after50.ctx.safe();
  assert.equal(s1.weekLimit, 800000);
  assert.equal(s1.weekSpent, 50000);
  assert.equal(s1.weekRemaining, 750000);
  assert.equal(s1.dailyAllow, 187500);
  assert.equal(s1.todayLimit, 200000);
  assert.equal(s1.todayRemaining, 150000);

  // Big spend Rp300.000 daily on Monday (balance 700.000) -> todayRemaining negative, tomorrowPerDay adjusted
  const overspend = setup('2026-12-28T15:00:00', 700000, 200000, [
    { id: 't2', type: 'expense', title: 'Belanja', amount: 300000, date: '2026-12-28T14:00', walletId: 'w1', categoryId: 'c1', daily: true }
  ]);
  const s2 = overspend.ctx.safe();
  assert.equal(s2.weekLimit, 800000);
  assert.equal(s2.weekRemaining, 500000);
  assert.equal(s2.todayRemaining, -100000);
  assert.equal(s2.tomorrowPerDay, 166667);

  // Tuesday 29 Dec after Monday Rp50.000 spend -> unspent redistributed to 3 days left (750k / 3 = 250k)
  const tue = setup('2026-12-29T09:00:00', 950000, 200000, [
    { id: 't1', type: 'expense', title: 'Makan', amount: 50000, date: '2026-12-28T11:30', walletId: 'w1', categoryId: 'c1', daily: true }
  ]);
  const s3 = tue.ctx.safe();
  assert.equal(s3.weekLimit, 800000);
  assert.equal(s3.weekRemaining, 750000);
  assert.equal(s3.weekDaysLeft, 3);
  assert.equal(s3.dailyAllow, 250000);
  assert.equal(s3.todayLimit, 250000);
  assert.equal(s3.todayRemaining, 250000);

  // Zero balance & bills > balance -> clamped safely at 0 (no NaN / negative limits)
  const zero = setup('2026-12-16T09:00:00', 0, 250000);
  const s4 = zero.ctx.safe();
  assert.equal(s4.weekLimit, 0);
  assert.equal(s4.dailyAllow, 0);
  assert.equal(s4.todayLimit, 0);
  assert.equal(s4.todayRemaining, 0);

  // Non-daily expense on Wed Dec 16 reduces pool and spreads over remaining month from start of week (18 days)
  const nd = setup('2026-12-16T12:00:00', 1800000, 0, [
    { id: 't3', type: 'expense', title: 'Servis', amount: 200000, date: '2026-12-16T10:00', walletId: 'w1', categoryId: 'c2', daily: false }
  ]);
  const s5 = nd.ctx.safe();
  assert.equal(s5.weekSpent, 0);
  assert.equal(s5.nd, 200000);
  assert.equal(s5.daysFromWeekStart, 18); // Dec 14..31
  assert.equal(s5.weekLimit, 700000); // (1.800.000 / 18) * 7
});

test('Security: validBackup rejects non-string optional fields and prototype keys; accepts valid legacy backup', () => {
  const { ctx } = loadAppContext({ fakeNow: '2026-12-10T10:00:00' });
  const legacy = {
    wallets: [{ id: 'w1', name: 'Tunai', balance: 100000, icon: '💵', type: 'cash' }],
    categories: [{ id: 'c1', name: 'Makan', icon: '🍜', kind: 'expense', type: 'limit', bm: { '2026-12': 500000 } }],
    pockets: [],
    transactions: [{ id: 't1', date: '2026-12-01T08:00', amount: 25000, type: 'expense', title: 'Sarapan', walletId: 'w1', categoryId: 'c1' }],
    receivables: [],
    tpls: [],
    recurring: [],
    goals: [],
    autos: [],
    wishlist: [],
    config: { ver: 4, rollMode: 'spread' }
  };
  assert.equal(ctx.validBackup(legacy), '');

  const badIcon = JSON.parse(JSON.stringify(legacy));
  badIcon.wallets[0].icon = { nested: true };
  assert.equal(ctx.validBackup(badIcon), 'data dompet rusak');

  const protoAttack = JSON.parse('{"__proto__":{"polluted":true},"wallets":[{"id":"w1","name":"A","balance":1}],"categories":[],"pockets":[],"transactions":[],"receivables":[],"tpls":[],"targets":[],"schedules":[]}');
  assert.equal(ctx.validBackup(protoAttack), 'format objek cadangan tidak aman');

  const badBm = JSON.parse(JSON.stringify(legacy));
  badBm.categories[0].bm = JSON.parse('{"constructor":{}}');
  assert.equal(ctx.validBackup(badBm), 'data kategori rusak');
});

test('ACT.rs confirms before overwriting data, then restores on ACT.yes()', () => {
  const { getEl, run } = loadAppContext({ fakeNow: '2026-12-10T10:00:00' });
  const origName = run('S.wallets[0].name');
  const backup = {
    wallets: [{ id: 'w_new', name: 'Dompet Pulih', balance: 555000, icon: '🏦', type: 'bank' }],
    categories: [{ id: 'c1', name: 'Makan', icon: '🍜', kind: 'expense', type: 'limit' }],
    pockets: [],
    transactions: [],
    receivables: [],
    tpls: [],
    targets: [],
    schedules: [],
    config: { ver: 4 }
  };
  getEl('t2').value = JSON.stringify(backup);
  run('ACT.rs();');
  assert.equal(getEl('ov').hidden, false, 'confirmation modal should open');
  assert.equal(run('S.wallets[0].name'), origName, 'state must not be overwritten before confirmation');
  assert.ok(getEl('md').innerHTML.includes('Pulihkan Cadangan?'));

  run('ACT.yes();');
  assert.equal(run('S.wallets[0].name'), 'Dompet Pulih');
  assert.equal(run('S.wallets[0].balance'), 555000);
});

test('XSS & UI: ACT.ab escapes icon/name, and ACT.whyWeekly/ACT.sim render weekly metrics cleanly', () => {
  const { ctx, getEl, run } = loadAppContext({ fakeNow: '2026-12-28T10:00:00' });
  const S = run('S');
  S.categories[0].icon = '<img src=x onerror=alert(1)>';
  S.categories[0].name = '<b>Makan</b>';
  S.categories[0].budget = 100000;
  S.transactions = [
    { id: 't1', type: 'expense', categoryId: S.categories[0].id, amount: 300000, date: '2026-11-10', walletId: S.wallets[0].id }
  ];
  run('ACT.ab();');
  const abHtml = getEl('md').innerHTML;
  assert.equal(abHtml.includes('<img src=x'), false, 'r.icon must be escaped');
  assert.equal(abHtml.includes('&lt;img src=x onerror=alert(1)&gt;'), true);
  assert.equal(abHtml.includes('<b>Makan</b>'), false, 'r.name must be escaped');

  assert.doesNotThrow(() => run('ACT.whyWeekly();'));
  assert.ok(getEl('md').innerHTML.includes('jatah minggu ini'));

  S.targets = [{ id: 'tg1', title: 'Sepeda', targetAmount: 500000, savedAmount: 100000, stage: 'target', walletId: S.wallets[0].id }];
  assert.doesNotThrow(() => run("ACT.sim({ dataset: { id: 'tg1' } })"));
  assert.ok(getEl('md').innerHTML.includes('Batas mingguan'));
});

test('save() catches QuotaExceededError and sets SAVE_FAILED with user-facing toast', () => {
  const quotaErr = new Error('Storage full');
  quotaErr.name = 'QuotaExceededError';
  const origConsoleError = console.error;
  console.error = () => {};
  try {
    const { getEl, run } = loadAppContext({
      fakeNow: '2026-12-10T10:00:00',
      onSetItem: () => { throw quotaErr; }
    });
    run('save();');
    assert.equal(run('SAVE_FAILED'), true);
    assert.ok(getEl('ts').textContent.includes('Penyimpanan penuh'));
  } finally {
    console.error = origConsoleError;
  }
});

test('Capacitor native guards skip SW, share PDF via Filesystem+Share, and handle backButton', async () => {
  let swCalls = 0;
  let fsCall = null;
  let shareCall = null;
  let minimized = 0;
  let backHandler = null;

  const cap = {
    isNativePlatform: () => true,
    Plugins: {
      Filesystem: {
        writeFile: async args => {
          fsCall = args;
          return { uri: 'file:///cache/' + args.path };
        }
      },
      Share: {
        share: async args => {
          shareCall = args;
        }
      },
      App: {
        addListener: (ev, fn) => { if (ev === 'backButton') backHandler = fn; },
        minimizeApp: () => { minimized++; }
      }
    }
  };

  const { getEl, run, loadHandlers } = loadAppContext({
    fakeNow: '2026-12-28T10:00:00',
    capacitor: cap,
    swRegister: () => { swCalls++; return Promise.resolve(); }
  });

  loadHandlers.forEach(fn => fn());
  assert.equal(swCalls, 0, 'service worker must not register inside Capacitor native shell');
  assert.equal(typeof backHandler, 'function', 'backButton listener must be registered');

  // When modal is open (and picker overlays are hidden), backButton closes modal instead of minimizing app
  getEl('pks').hidden = true;
  getEl('pki').hidden = true;
  getEl('cv').hidden = true;
  getEl('ov').hidden = false;
  backHandler();
  assert.equal(getEl('ov').hidden, true);
  assert.equal(minimized, 0);

  // When no modal is open, backButton minimizes app
  backHandler();
  assert.equal(minimized, 1);

  // PDF download delegates to Filesystem (CACHE) + Share
  run('ACT.pdfdl();');
  await new Promise(r => setImmediate(r));
  assert.ok(fsCall && fsCall.directory === 'CACHE', 'PDF should be written to CACHE directory');
  assert.ok(typeof fsCall.data === 'string' && fsCall.data.length > 0, 'PDF data should be base64');
  assert.ok(shareCall && shareCall.url === 'file:///cache/' + fsCall.path);
});

function decodePdf(bytes) {
  return Buffer.from(bytes).toString('latin1');
}

function assertValidPdf(bytes, expectedMinPages = 4) {
  const txt = decodePdf(bytes);
  assert.ok(txt.startsWith('%PDF-1.4\n'), 'PDF must start with %PDF-1.4');
  assert.ok(txt.trimEnd().endsWith('%%EOF'), 'PDF must end with %%EOF');
  assert.equal(/NaN|undefined/.test(txt), false, 'PDF stream must not contain NaN or undefined');
  const m = txt.match(/\/Count (\d+)/);
  assert.ok(m, 'PDF must declare page /Count');
  const count = Number(m[1]);
  assert.ok(count >= expectedMinPages, `Expected at least ${expectedMinPages} pages, got ${count}`);
  // Verify every stream's /Length matches actual stream byte count
  const re = /<<\/Length (\d+)>>\nstream\n([\s\S]*?)\nendstream/g;
  let sm, streams = 0;
  while ((sm = re.exec(txt)) !== null) {
    assert.equal(Number(sm[1]), sm[2].length, `Stream ${streams + 1} length mismatch`);
    streams++;
  }
  assert.equal(streams, count, 'Number of content streams must equal /Count');
  // Verify footer Halaman i/count appears on every page
  for (let i = 1; i <= count; i++) {
    assert.ok(txt.includes(`(Halaman ${i}/${count})`), `Missing footer Halaman ${i}/${count}`);
  }
  return { txt, count };
}

test('PDF report: Dec 2026 reference scenario fixes Bug #1 (no "naik 0%") and Bug #2 (Hiburan >100%) and matches target pool', () => {
  const { ctx, run } = loadAppContext({ fakeNow: '2026-12-28T10:00:00' });
  const S = run('S');
  // Misleading names to prove classification uses flags, NOT names
  S.wallets = [
    { id: 'w1', name: 'Tabungan Palsu Harian', type: 'Tunai', icon: '💵', balance: 5000000, daily: true },
    { id: 'w2', name: 'Dompet Belanja Terkunci', type: 'Bank', icon: '🏦', balance: 3000000, daily: false }
  ];
  S.pockets = [
    { id: 'p1', walletId: 'w1', name: 'Jajan Mingguan', icon: '🍜', type: 'spending', balance: 400000 },
    { id: 'p2', walletId: 'w1', name: 'Darurat', icon: '🛡️', type: 'emergency', balance: 1500000 },
    { id: 'p3', walletId: 'w1', name: 'Dana Liburan', icon: '✈️', type: 'saving', balance: 1000000 },
    { id: 'p4', walletId: 'w2', name: 'Komitmen Pajak', icon: '🧾', type: 'spending', balance: 600000 }
  ];
  // Categories totaling 11.185.000 budget
  S.categories = [
    { id: 'c_mkn', name: 'Makan & Minum', icon: '🍽️', kind: 'expense', type: 'limit', budget: 4000000 },
    { id: 'c_hib', name: 'Hiburan', icon: '🎮', kind: 'expense', type: 'limit', budget: 170000 }, // 170.340 -> >100%
    { id: 'c_ov1', name: 'Over1', icon: 'a', kind: 'expense', type: 'limit', budget: 100000 },
    { id: 'c_ov2', name: 'Over2', icon: 'a', kind: 'expense', type: 'limit', budget: 100000 },
    { id: 'c_ov3', name: 'Over3', icon: 'a', kind: 'expense', type: 'limit', budget: 100000 },
    { id: 'c_ov4', name: 'Over4', icon: 'a', kind: 'expense', type: 'limit', budget: 100000 },
    { id: 'c_ov5', name: 'Over5', icon: 'a', kind: 'expense', type: 'limit', budget: 100000 },
    { id: 'c_ov6', name: 'Over6', icon: 'a', kind: 'expense', type: 'limit', budget: 100000 },
    { id: 'c_rem', name: 'Sisa Besar', icon: '🏠', kind: 'expense', type: 'limit', budget: 5415000 },
    { id: 'c_zero', name: 'Belum Dipakai', icon: '🧰', kind: 'expense', type: 'limit', budget: 1000000 },
    { id: 'c_adm', name: 'Biaya Admin', icon: '🏦', kind: 'expense', type: 'tracking', budget: 0 },
    { id: 'i_gaji', name: 'Gaji', icon: '💼', kind: 'income', type: 'tracking', budget: 0 }
  ];
  // Total budgeted = 4.000.000 + 170.000 + 600.000 + 5.415.000 + 1.000.000 = 11.185.000
  // Over amounts: Hiburan +340, Over1..6 each +100.000 => total over = 600.340
  // Spent in Makan = 3.418.825 (rem 581.175); Sisa Besar = 4.000.000 (rem 1.415.000); Belum Dipakai = 0 (rem 1.000.000)
  // Wait: sum of rem not exhausted = 581.175 + 1.415.000 + 1.000.000 = 2.996.175!
  // Total spent = 3.418.825 + 170.340 + 6*(200.000) + 4.000.000 = 8.789.165; add tracking 6.046 = 8.795.211!
  // Nov 2026 (30 days): to get prorata at 28/30 = 8.832.566 -> Nov total = 8832566 * 30 / 28 = 9.463.464
  S.transactions = [
    { id: 'n1', type: 'expense', title: 'Nov', amount: 9463464, date: '2026-11-15T10:00', categoryId: 'c_mkn', walletId: 'w1' },
    { id: 'i1', type: 'income', title: 'Gaji Des', amount: 13088426, date: '2026-12-01T08:00', categoryId: 'i_gaji', walletId: 'w1' },
    { id: 'tr1', type: 'transfer', title: 'Pindah ke tabungan', amount: 2500000, date: '2026-12-02T09:00', walletId: 'w1', toWalletId: 'w2' },
    { id: 'e1', type: 'expense', title: 'Makan', amount: 3418825, date: '2026-12-10T12:00', categoryId: 'c_mkn', walletId: 'w1' },
    { id: 'e2', type: 'expense', title: 'Hiburan Game', amount: 170340, date: '2026-12-12T12:00', categoryId: 'c_hib', walletId: 'w1' },
    { id: 'e3', type: 'expense', title: 'Over 1', amount: 200000, date: '2026-12-13T12:00', categoryId: 'c_ov1', walletId: 'w1' },
    { id: 'e4', type: 'expense', title: 'Over 2', amount: 200000, date: '2026-12-14T12:00', categoryId: 'c_ov2', walletId: 'w1' },
    { id: 'e5', type: 'expense', title: 'Over 3', amount: 200000, date: '2026-12-15T12:00', categoryId: 'c_ov3', walletId: 'w1' },
    { id: 'e6', type: 'expense', title: 'Over 4', amount: 200000, date: '2026-12-16T12:00', categoryId: 'c_ov4', walletId: 'w1' },
    { id: 'e7', type: 'expense', title: 'Over 5', amount: 200000, date: '2026-12-17T12:00', categoryId: 'c_ov5', walletId: 'w1' },
    { id: 'e8', type: 'expense', title: 'Over 6', amount: 200000, date: '2026-12-18T12:00', categoryId: 'c_ov6', walletId: 'w1' },
    { id: 'e9', type: 'expense', title: 'Kebutuhan', amount: 4000000, date: '2026-12-20T12:00', categoryId: 'c_rem', walletId: 'w1' },
    { id: 'e10', type: 'expense', title: 'Admin Transfer', amount: 6046, date: '2026-12-21T12:00', categoryId: 'c_adm', walletId: 'w1' }
  ];
  S.schedules = [
    { id: 'sc1', title: 'Biaya Admin Bank', type: 'expense', amount: 17000, active: true, nextDate: '2026-12-31', categoryId: 'c_adm' }
  ];
  S.targets = [
    { id: 't1', title: 'Target 1', targetAmount: 800000, savedAmount: 0, stage: 'target' },
    { id: 't2', title: 'Target 2', targetAmount: 1000000, savedAmount: 0, stage: 'target' },
    { id: 't3', title: 'Target 3', targetAmount: 500000, savedAmount: 0, stage: 'wishlist' }
  ];

  const r = ctx.__genReport('2026-12');
  const { txt, count } = assertValidPdf(r.bytes, 4);
  assert.equal(count, 4);
  const m = r.meta;

  // Exact reference figures
  assert.equal(m.inc, 13088426);
  assert.equal(m.exT, 8795211);
  assert.equal(m.totalBudgeted, 11185000);
  assert.equal(m.remBudNotExhausted, 2996175);
  assert.equal(m.billsLeft, 17000);
  assert.equal(m.dayaBeli, 4276215);
  assert.equal(m.billCoveredByBudget, 0);
  assert.equal(m.targetPool, 1280040);

  // Bug #1: never "naik 0%" or "turun 0%"; shows "relatif sama" with direction
  assert.equal(/naik 0%|turun 0%/i.test(m.cmpText), false, `Got bad cmpText: ${m.cmpText}`);
  assert.ok(m.cmpText.includes('relatif sama'), `Expected "relatif sama", got: ${m.cmpText}`);
  assert.ok(m.cmpText.includes('turun Rp'), `Expected downward direction, got: ${m.cmpText}`);

  // Bug #2: Hiburan included in over-budget list (all 7 listed!) and shown as >100%
  assert.equal(m.overBudCount, 7);
  assert.ok(m.overBudNames.includes('Hiburan'));
  assert.ok(txt.includes('>100%'), 'Over-budget Hiburan rounding to 100% must display >100%');
  assert.ok(txt.includes('Hiburan'), 'Hiburan must appear in over-budget section');

  // Transfers excluded from income/expense; bucket totals strictly from flags equal wallet total
  assert.equal(m.balOperasional, 2500000); // w1 mainBal (5M - 2.9M = 2.1M) + p1 spending (400k)
  assert.equal(m.balTerkunci, 2100000);   // p2 emergency (1.5M) + p4 spending in non-daily w2 (600k)
  assert.equal(m.balTabungan, 3400000);   // w2 mainBal (3M - 600k = 2.4M) + p3 saving (1M)
  assert.equal(m.bucketSum, 8000000);
  assert.equal(m.bucketSum, m.totalSaldo);
  assert.ok(txt.includes('tidak dihitung sebagai pemasukan atau pengeluaran'));

  // Waterfall allocation: pool 1.280.040 -> T1 gets 800.000 (1 bln), T2 gets 480.040 (2 bln), T3 gets 0 (2 bln)
  assert.equal(m.targetResults[0].alloc, 800000);
  assert.equal(m.targetResults[0].estMonths, 1);
  assert.equal(m.targetResults[1].alloc, 480040);
  assert.equal(m.targetResults[1].estMonths, 2);
  assert.equal(m.targetResults[2].alloc, 0);
  assert.equal(m.targetResults[2].estMonths, 2);

  // Daily/weekly limits match safe() on home screen
  const sf = ctx.safe();
  assert.ok(txt.includes(run(`fmt(${sf.dailyAllow})`).replace(/\u00a0/g, ' ') + '/hari'));
  assert.ok(txt.includes(run(`fmt(${sf.weekLimit})`).replace(/\u00a0/g, ' ') + '/minggu'));

  // Balance delta accurate (prior month tx exists, no Saldo awal adjust)
  assert.equal(m.balDelta, 13088426 - 8795211);
});

test('PDF report: unpaid bill inside limit category is NOT double-counted in targetPool', () => {
  const { ctx, run } = loadAppContext({ fakeNow: '2026-12-20T10:00:00' });
  const S = run('S');
  S.wallets = [{ id: 'w1', name: 'Utama', type: 'Bank', icon: '🏦', balance: 5000000, daily: true }];
  S.pockets = [];
  S.categories = [
    { id: 'c_lis', name: 'Listrik', icon: '💡', kind: 'expense', type: 'limit', budget: 600000 },
    { id: 'i1', name: 'Gaji', icon: '💼', kind: 'income', type: 'tracking', budget: 0 }
  ];
  S.transactions = [
    { id: 't1', type: 'income', title: 'Gaji', amount: 2000000, date: '2026-12-01', categoryId: 'i1', walletId: 'w1' }
  ];
  S.schedules = [
    { id: 'sc1', title: 'Tagihan Listrik', type: 'expense', amount: 300000, active: true, nextDate: '2026-12-25', categoryId: 'c_lis' }
  ];
  const r = ctx.__genReport('2026-12');
  assert.equal(r.meta.dayaBeli, 1700000);
  assert.equal(r.meta.remBudNotExhausted, 600000);
  assert.equal(r.meta.billCoveredByBudget, 300000);
  assert.equal(r.meta.targetPool, 1400000); // 2.000.000 - 600.000 (NOT 2.000.000 - 900.000!)
});

test('PDF report: start of month with no expenses, past month, 3m, all, empty data, and negative target pool', () => {
  // 1. Start of month without expenses
  const h1 = loadAppContext({ fakeNow: '2026-12-01T08:00:00' });
  const S1 = h1.run('S');
  S1.transactions = [
    { id: 'i1', type: 'income', title: 'Gaji', amount: 5000000, date: '2026-12-01T07:00', categoryId: 'ik1', walletId: 'w1' },
    { id: 'adj1', type: 'adjust', title: 'Cocokkan saldo: Saldo awal', amount: 1000000, date: '2026-12-01T06:00', walletId: 'w1' }
  ];
  S1.schedules = [];
  const rStart = h1.ctx.__genReport('2026-12');
  assertValidPdf(rStart.bytes, 4);
  assert.equal(rStart.meta.statusLbl, 'AMAN');
  assert.equal(rStart.meta.exT, 0);
  assert.equal(rStart.meta.balDelta, null); // Saldo awal adjust -> belum tersedia

  // 2. Past month, 3m, and all hide daily/weekly limits & days left
  const h2 = loadAppContext({ fakeNow: '2026-12-28T10:00:00' });
  const S2 = h2.run('S');
  S2.transactions = [
    { id: 'p1', type: 'income', title: 'Gaji Nov', amount: 4000000, date: '2026-11-01', categoryId: 'ik1', walletId: 'w1' },
    { id: 'p2', type: 'expense', title: 'Belanja Nov', amount: 5000000, date: '2026-11-10', categoryId: 'k1', walletId: 'w1' }
  ];
  S2.targets = [{ id: 'tg1', title: 'Laptop', targetAmount: 10000000, savedAmount: 0, stage: 'target' }];
  for (const p of ['2026-11', '3m', 'all']) {
    const rp = h2.ctx.__genReport(p);
    const { txt } = assertValidPdf(rp.bytes, 4);
    assert.equal(rp.meta.isCur, false);
    assert.equal(rp.meta.balDelta, null);
    assert.equal(txt.includes('Batas belanja (Beranda)'), false, `Period ${p} must hide daily/weekly limit`);
    assert.equal(txt.includes('belum bisa diperkirakan'), true, `Negative pool in ${p} must show "belum bisa diperkirakan"`);
    assert.equal(rp.meta.targetResults[0].estMonths, null);
  }

  // 3. Empty data
  const h3 = loadAppContext({ fakeNow: '2026-12-15T10:00:00' });
  const S3 = h3.run('S');
  S3.wallets = []; S3.pockets = []; S3.categories = []; S3.transactions = []; S3.schedules = []; S3.targets = [];
  const rEmpty = h3.ctx.__genReport('2026-12');
  assertValidPdf(rEmpty.bytes, 4);
  assert.equal(rEmpty.meta.statusLbl, 'BELUM ADA DATA');
  assert.equal(rEmpty.meta.bucketSum, 0);
});

test('PDF report: 30+ categories and 30+ pockets paginate cleanly without clipping', () => {
  const { ctx, run } = loadAppContext({ fakeNow: '2026-12-20T10:00:00' });
  const S = run('S');
  S.wallets = [
    { id: 'w1', name: 'Utama Harian', type: 'Bank', icon: '🏦', balance: 40000000, daily: true },
    { id: 'w2', name: 'Tabungan Utama', type: 'Tabungan', icon: '💰', balance: 20000000, daily: false }
  ];
  S.pockets = Array.from({ length: 34 }, (_, i) => ({
    id: 'p' + i,
    walletId: i < 20 ? 'w1' : 'w2',
    name: `Kantong ke-${i + 1}`,
    icon: '👝',
    type: i % 3 === 0 ? 'saving' : i % 3 === 1 ? 'emergency' : 'spending',
    balance: 500000
  }));
  S.categories = Array.from({ length: 36 }, (_, i) => ({
    id: 'c' + i,
    name: `Kategori Panjang ${i + 1}`,
    icon: '📌',
    kind: 'expense',
    type: 'limit',
    budget: 200000
  }));
  S.categories.push({ id: 'inc1', name: 'Gaji', icon: '💼', kind: 'income', type: 'tracking', budget: 0 });
  S.transactions = [
    { id: 'in1', type: 'income', title: 'Gaji', amount: 15000000, date: '2026-12-01', categoryId: 'inc1', walletId: 'w1' },
    ...Array.from({ length: 32 }, (_, i) => ({
      id: 'tx' + i,
      type: 'expense',
      title: `Belanja ${i + 1}`,
      amount: 100000 + i * 5000,
      date: `2026-12-${String((i % 20) + 1).padStart(2, '0')}T10:00`,
      categoryId: 'c' + i,
      walletId: 'w1'
    }))
  ];
  S.targets = [];

  const r = ctx.__genReport('2026-12');
  const { count } = assertValidPdf(r.bytes, 5);
  assert.ok(count >= 5, `Expected overflow beyond 4 pages for 30+ categories & pockets, got ${count}`);
  assert.equal(r.meta.zeroBudCount, 4); // c32..c35 summarized into 1 row
  assert.equal(r.meta.bucketSum, r.meta.totalSaldo);
});


