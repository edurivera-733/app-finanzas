/* Mis Finanzas — app de finanzas personales (PWA, datos 100% locales) */
'use strict';

/* =========================================================
   Constantes
   ========================================================= */
const STORE_KEY = 'misfinanzas.v1';

const CURRENCIES = {
  CLP: { locale: 'es-CL', name: 'Peso chileno' },
  MXN: { locale: 'es-MX', name: 'Peso mexicano' },
  COP: { locale: 'es-CO', name: 'Peso colombiano' },
  ARS: { locale: 'es-AR', name: 'Peso argentino' },
  PEN: { locale: 'es-PE', name: 'Sol peruano' },
  UYU: { locale: 'es-UY', name: 'Peso uruguayo' },
  BOB: { locale: 'es-BO', name: 'Boliviano' },
  PYG: { locale: 'es-PY', name: 'Guaraní' },
  GTQ: { locale: 'es-GT', name: 'Quetzal' },
  CRC: { locale: 'es-CR', name: 'Colón costarricense' },
  DOP: { locale: 'es-DO', name: 'Peso dominicano' },
  USD: { locale: 'es-US', name: 'Dólar estadounidense' },
  EUR: { locale: 'es-ES', name: 'Euro' },
};
const REGION_CURRENCY = {
  CL: 'CLP', MX: 'MXN', CO: 'COP', AR: 'ARS', PE: 'PEN', UY: 'UYU', BO: 'BOB', PY: 'PYG',
  GT: 'GTQ', CR: 'CRC', DO: 'DOP', US: 'USD', EC: 'USD', SV: 'USD', PA: 'USD', ES: 'EUR',
};

const KINDS = {
  fijo: { label: 'Fijo', plural: 'Gastos fijos', color: 'var(--s-fijo)', hint: 'Arriendo, cuentas, suscripciones' },
  variable: { label: 'Variable', plural: 'Gastos variables', color: 'var(--s-variable)', hint: 'Supermercado, transporte, salidas' },
  hormiga: { label: 'Hormiga', plural: 'Gastos hormiga', color: 'var(--s-hormiga)', hint: 'Pequeños gastos diarios: café, snacks…' },
};
const KIND_ORDER = ['fijo', 'variable', 'hormiga'];

const TAB_TITLES = { inicio: 'Inicio', movimientos: 'Movimientos', fijos: 'Pagos', metas: 'Metas', ajustes: 'Ajustes' };

const CREDIT_KINDS = {
  tarjeta: { icon: '💳', label: 'Tarjeta de crédito' },
  prestamo: { icon: '🏦', label: 'Préstamo' },
};

function defaultCategories() {
  const g = (id, emoji, name, kind, budget = 0) => ({ id, emoji, name, type: 'egreso', kind, budget });
  const i = (id, emoji, name) => ({ id, emoji, name, type: 'ingreso', kind: 'variable', budget: 0 });
  return [
    g('c-vivienda', '🏠', 'Vivienda', 'fijo'),
    g('c-servicios', '💡', 'Servicios básicos', 'fijo'),
    g('c-internet', '📱', 'Internet y telefonía', 'fijo'),
    g('c-suscripciones', '📺', 'Suscripciones', 'fijo'),
    g('c-creditos', '🏦', 'Créditos y deudas', 'fijo'),
    g('c-intereses', '🧾', 'Intereses y comisiones', 'fijo'),
    g('c-educacion', '🎓', 'Educación', 'fijo'),
    g('c-super', '🛒', 'Supermercado', 'variable'),
    g('c-transporte', '🚗', 'Transporte', 'variable'),
    g('c-restaurantes', '🍽️', 'Restaurantes', 'variable'),
    g('c-salud', '💊', 'Salud', 'variable'),
    g('c-compras', '🛍️', 'Compras', 'variable'),
    g('c-ocio', '🎉', 'Ocio', 'variable'),
    g('c-mascotas', '🐾', 'Mascotas', 'variable'),
    g('c-regalos', '🎁', 'Regalos', 'variable'),
    g('c-cafe', '☕', 'Café', 'hormiga'),
    g('c-snacks', '🍫', 'Snacks y antojos', 'hormiga'),
    g('c-delivery', '🛵', 'Delivery', 'hormiga'),
    g('c-apps', '🚕', 'Taxis / apps', 'hormiga'),
    g('c-otros', '📦', 'Otros gastos', 'variable'),
    i('c-sueldo', '💼', 'Sueldo'),
    i('c-freelance', '💻', 'Trabajos extra'),
    i('c-inversiones', '📈', 'Inversiones'),
    i('c-otros-ing', '💰', 'Otros ingresos'),
  ];
}

function guessCurrency() {
  const langs = navigator.languages || [navigator.language || 'es'];
  for (const l of langs) {
    const region = (l.split('-')[1] || '').toUpperCase();
    if (REGION_CURRENCY[region]) return REGION_CURRENCY[region];
  }
  return 'USD';
}

function freshDB() {
  return {
    version: 4,
    updatedAt: '',
    settings: {
      currency: guessCurrency(), theme: 'auto', name: '', savingsGoalPct: 20, onboarded: false,
      createdAt: new Date().toISOString(), lastBackup: '', backupSnoozeUntil: '', initialBalance: 0,
    },
    categories: defaultCategories(),
    transactions: [],
    fixed: [],
    goals: [],
    credits: [],
    cards: [],
  };
}

/* =========================================================
   Persistencia
   ========================================================= */
const arr = (x) => (Array.isArray(x) ? x : []);

// Deja las notas de las cuotas como “Nombre · cuota k de n”, en orden de fecha
function renumberCreditTxs(c, txs) {
  txs.filter((t) => t.creditId === c.id)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.created || 0) - (b.created || 0)))
    .forEach((t, i) => {
      if (!t.note || /cuota \d+ de \d+/.test(t.note)) t.note = `${c.name} · cuota ${(c.paidBefore || 0) + i + 1} de ${c.n}`;
    });
}

function normalize(d) {
  const base = freshDB();
  const out = {
    version: 4,
    updatedAt: (d && d.updatedAt) || '',
    settings: { ...base.settings, ...(d && d.settings) },
    categories: Array.isArray(d && d.categories) ? d.categories : base.categories,
    transactions: arr(d && d.transactions),
    fixed: arr(d && d.fixed),
    goals: arr(d && d.goals).map((g) => ({ ...g })),
    credits: arr(d && d.credits),
    cards: arr(d && d.cards),
  };
  // v3 → v4: en compras con tarjeta, quitar cuotas cargadas antes del mes de la cuota 1
  if (((d && d.version) || 1) < 4) {
    for (const c of out.credits) {
      if (!c.cardId || !c.firstMonth) continue;
      const before = out.transactions.length;
      out.transactions = out.transactions.filter((t) => !(t.creditId === c.id && t.date.slice(0, 7) < c.firstMonth));
      if (out.transactions.length !== before) renumberCreditTxs(c, out.transactions);
    }
  }
  // v2 → v3: categoría para intereses y comisiones de tarjetas
  if (!out.categories.some((c) => c.id === 'c-intereses')) {
    out.categories.push({ id: 'c-intereses', emoji: '🧾', name: 'Intereses y comisiones', type: 'egreso', kind: 'fijo', budget: 0 });
  }
  // v1 → v2: los aportes a metas pasan a ser movimientos de ahorro
  for (const g of out.goals) {
    if (!Array.isArray(g.contributions)) continue;
    for (const c of g.contributions) {
      if (!c || !c.amount) continue;
      const opening = c.note === 'Saldo inicial';
      out.transactions.push({
        id: c.id || 'm' + Math.random().toString(36).slice(2, 10), created: Date.now(), type: 'ahorro',
        amount: Math.abs(c.amount), withdraw: c.amount < 0 || undefined, opening: opening || undefined,
        date: c.date || new Date().toISOString().slice(0, 10), note: opening ? 'Ahorro previo' : c.note || '', goalId: g.id,
      });
    }
    delete g.contributions;
  }
  return out;
}

function load() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) return normalize(JSON.parse(raw));
  } catch (e) { console.warn('No se pudieron leer los datos', e); }
  return freshDB();
}

let db = load();

function save() {
  db.updatedAt = new Date().toISOString();
  writeLocal();
  cloudSchedule();
}
function writeLocal() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(db));
  } catch (e) {
    toast('⚠️ No se pudo guardar. Exporta un respaldo.');
  }
}
const hasData = () => !!(db.transactions.length || db.fixed.length || db.goals.length || db.credits.length || db.cards.length);

/* =========================================================
   Utilidades
   ========================================================= */
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const pad = (n) => String(n).padStart(2, '0');
const round2 = (n) => Math.round(n * 100) / 100;
const $ = (sel, root = document) => root.querySelector(sel);

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
const currentMonth = () => todayISO().slice(0, 7);
function parseISO(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}
function addMonths(key, n) {
  const [y, m] = key.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}
function daysInMonth(key) {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}
const fmtMonthLong = new Intl.DateTimeFormat('es', { month: 'long', year: 'numeric' });
const fmtMonthShort = new Intl.DateTimeFormat('es', { month: 'short' });
const fmtMonthOnly = new Intl.DateTimeFormat('es', { month: 'long' });
const fmtDay = new Intl.DateTimeFormat('es', { weekday: 'long', day: 'numeric', month: 'long' });
const fmtDateShort = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short' });
const monthLabel = (key) => fmtMonthLong.format(parseISO(key + '-01')).replace(' de ', ' ');
const monthShort = (key) => fmtMonthShort.format(parseISO(key + '-01')).replace('.', '');
const monthName = (key) => fmtMonthOnly.format(parseISO(key + '-01'));

function dayLabel(iso) {
  const t = todayISO();
  if (iso === t) return 'Hoy';
  const y = new Date(); y.setDate(y.getDate() - 1);
  if (iso === `${y.getFullYear()}-${pad(y.getMonth() + 1)}-${pad(y.getDate())}`) return 'Ayer';
  return fmtDay.format(parseISO(iso));
}

let nfFull, nfInt, nfCompact;
function setupFormat() {
  const cur = CURRENCIES[db.settings.currency] ? db.settings.currency : 'USD';
  const locale = CURRENCIES[cur].locale;
  nfFull = new Intl.NumberFormat(locale, { style: 'currency', currency: cur });
  nfInt = new Intl.NumberFormat(locale, { style: 'currency', currency: cur, maximumFractionDigits: 0, minimumFractionDigits: 0 });
  nfCompact = new Intl.NumberFormat(locale, { style: 'currency', currency: cur, notation: 'compact', maximumFractionDigits: 1 });
}
function money(n) {
  n = round2(n || 0);
  const s = Number.isInteger(n) ? nfInt.format(Math.abs(n)) : nfFull.format(Math.abs(n));
  return (n < 0 ? '−' : '') + s;
}
const moneyCompact = (n) => (Math.abs(n) < 10000 ? money(n) : nfCompact.format(n));
const signed = (n, type) => (type === 'ingreso' ? '+' : '−') + money(Math.abs(n));
const pct = (r) => `${Math.round(r * 100)}\u00a0%`;

function parseAmount(input) {
  let s = String(input == null ? '' : input).trim().replace(/[^\d.,]/g, '');
  if (!s) return NaN;
  const hasDot = s.includes('.');
  const hasComma = s.includes(',');
  if (hasDot && hasComma) {
    const dec = s.lastIndexOf('.') > s.lastIndexOf(',') ? '.' : ',';
    const th = dec === '.' ? ',' : '.';
    s = s.split(th).join('').replace(dec, '.');
  } else if (hasComma) {
    s = /^\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, '') : s.replace(/,(?=[^,]*$)/, '.').replace(/,/g, '');
  } else if (hasDot) {
    if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    else s = s.replace(/\.(?=.*\.)/g, '');
  }
  const n = parseFloat(s);
  return Number.isFinite(n) ? round2(n) : NaN;
}

function catById(id) {
  return db.categories.find((c) => c.id === id) || { id: '', emoji: '📦', name: 'Sin categoría', type: 'egreso', kind: 'variable', budget: 0 };
}
const catsOfType = (type) => db.categories.filter((c) => c.type === type);

/* =========================================================
   Cálculos
   ========================================================= */
const savingValue = (t) => (t.withdraw ? -t.amount : t.amount);

function monthStats(key, untilDay = 31) {
  const txs = db.transactions.filter((t) => t.date && t.date.startsWith(key) && +t.date.slice(8, 10) <= untilDay);
  let ingresos = 0, gastos = 0, ahorro = 0, hormigaCount = 0, conTarjeta = 0, pagosTarjeta = 0;
  const byKind = { fijo: 0, variable: 0, hormiga: 0 };
  const byCat = {};
  for (const t of txs) {
    if (t.type === 'ingreso') { ingresos += t.amount; continue; }
    if (t.type === 'ahorro') { if (!t.opening) ahorro += savingValue(t); continue; }
    if (t.type === 'pago') { pagosTarjeta += t.amount; continue; }
    gastos += t.amount;
    if (t.cardId) conTarjeta += t.amount;
    const k = KINDS[t.kind] ? t.kind : 'variable';
    byKind[k] += t.amount;
    if (k === 'hormiga') hormigaCount++;
    byCat[t.categoryId] = (byCat[t.categoryId] || 0) + t.amount;
  }
  // balance = dinero que realmente entró y salió (las compras con tarjeta salen al pagar la tarjeta)
  return {
    key, txs, ingresos, gastos, ahorro, conTarjeta, pagosTarjeta, neto: ingresos - gastos,
    balance: ingresos - (gastos - conTarjeta) - pagosTarjeta - ahorro, byKind, byCat, hormigaCount,
  };
}

// Saldo disponible: saldo inicial + ingresos − gastos pagados − pagos de tarjeta − ahorro
function balanceUntil(key) {
  let b = +db.settings.initialBalance || 0;
  for (const t of db.transactions) {
    if (t.date.slice(0, 7) > key) continue;
    if (t.type === 'ingreso') b += t.amount;
    else if (t.type === 'egreso') { if (!t.cardId) b -= t.amount; }
    else if (t.type === 'pago') b -= t.amount;
    else if (t.type === 'ahorro' && !t.opening) b -= savingValue(t);
  }
  return b;
}

/* ---------- Tarjetas de crédito ---------- */
const cardById = (id) => db.cards.find((c) => c.id === id);
const cardName = (id) => { const c = cardById(id); return c ? c.name : 'Tarjeta eliminada'; };
function cardDebt(card, untilDate = '9999-12-31') {
  let d = 0;
  for (const t of db.transactions) {
    if (t.cardId !== card.id || t.date > untilDate) continue;
    if (t.type === 'egreso') d += t.amount;
    else if (t.type === 'pago') d -= t.amount;
  }
  return round2(d);
}
const cardPayments = (card) => db.transactions.filter((t) => t.type === 'pago' && t.cardId === card.id).sort(byDateDesc);
const cardChargedIn = (card, key) => db.transactions.reduce((s, t) => (t.type === 'egreso' && t.cardId === card.id && t.date.startsWith(key) ? s + t.amount : s), 0);
const totalCardDebt = () => db.cards.reduce((s, c) => s + Math.max(0, cardDebt(c)), 0);
// Lo cargado desde el último pago (y lo que quedó pendiente de antes)
function cardStatement(card) {
  const last = cardPayments(card)[0];
  const since = last ? last.date : '';
  const prev = last ? Math.max(0, cardDebt(card, since)) : 0;
  const charges = db.transactions.filter((t) => t.type === 'egreso' && t.cardId === card.id && t.date > since).sort(byDateDesc);
  return { last, prev, charges };
}

// Los cargos automáticos (suscripciones y cuotas) se registran solos en la tarjeta el día que corresponde
function autoChargeCards() {
  if (!db.cards.length || (sheetCtx && sheetCtx.kind === 'conflict')) return 0;
  const key = currentMonth();
  const today = new Date().getDate();
  const dateFor = (day) => `${key}-${pad(Math.min(day || 1, daysInMonth(key)))}`;
  let n = 0;
  for (const f of db.fixed) {
    if (f.type !== 'egreso' || !f.cardId || f.active === false || !cardById(f.cardId) || f.skip === key) continue;
    if ((f.day || 1) > today || db.transactions.some((t) => t.fixedId === f.id && t.date.startsWith(key))) continue;
    db.transactions.push({ id: uid(), created: Date.now(), type: 'egreso', kind: 'fijo', categoryId: f.categoryId, amount: f.amount, date: dateFor(f.day), note: f.name, fixedId: f.id, cardId: f.cardId });
    n++;
  }
  for (const c of db.credits) {
    if (!c.cardId || !cardById(c.cardId) || c.skip === key || key < c.firstMonth || creditLeft(c) <= 0) continue;
    if ((c.day || 1) > today || creditTxIn(c, key)) continue;
    const k = creditPaid(c) + 1;
    db.transactions.push({ id: uid(), created: Date.now(), type: 'egreso', kind: 'fijo', categoryId: c.categoryId, amount: c.cuota, date: dateFor(c.day), note: `${c.name} · cuota ${k} de ${c.n}`, creditId: c.id, cardId: c.cardId });
    n++;
  }
  if (n) save();
  return n;
}
function savedUntil(key) {
  return db.transactions.reduce((s, t) => (t.type === 'ahorro' && t.date.slice(0, 7) <= key ? s + savingValue(t) : s), 0);
}

const goalById = (id) => db.goals.find((g) => g.id === id);
const goalTxs = (g) => db.transactions.filter((t) => t.type === 'ahorro' && t.goalId === g.id);
const goalSaved = (g) => goalTxs(g).reduce((s, t) => s + savingValue(t), 0);
const totalInGoals = () => db.goals.reduce((s, g) => s + goalSaved(g), 0);

/* ---------- Compras en cuotas ---------- */
const creditTxs = (c) => db.transactions.filter((t) => t.creditId === c.id);
const creditPaid = (c) => Math.min(c.n, (c.paidBefore || 0) + creditTxs(c).length);
const creditLeft = (c) => Math.max(0, c.n - creditPaid(c));
const creditEnd = (c) => addMonths(c.firstMonth, c.n - 1);
const creditTxIn = (c, key) => creditTxs(c).filter((t) => t.date.startsWith(key)).sort(byDateDesc)[0];
const creditsActive = (key) => db.credits.filter((c) => creditLeft(c) > 0 || creditTxIn(c, key));
const creditsDueIn = (key) => db.credits.filter((c) => key >= c.firstMonth && (creditTxIn(c, key) || creditLeft(c) > 0));
const creditAmountIn = (c, key) => { const t = creditTxIn(c, key); return t ? t.amount : c.cuota; };

function roundMoney(n) {
  return nfFull && nfFull.resolvedOptions().maximumFractionDigits === 0 ? Math.round(n) : round2(n);
}
// Cuota fija (sistema francés). Tasa mensual en %
function cuotaCalc(total, n, ratePct) {
  if (!(total > 0) || !(n > 0)) return 0;
  const i = (ratePct || 0) / 100;
  return roundMoney(i > 0 ? (total * i) / (1 - Math.pow(1 + i, -n)) : total / n);
}
const fmtRate = (r) => String(round2(r)).replace('.', ',');

function fixedStatus(key) {
  return db.fixed
    .filter((f) => f.active !== false)
    .sort((a, b) => (a.day || 1) - (b.day || 1))
    .map((f) => ({ f, tx: db.transactions.find((t) => t.fixedId === f.id && t.date.startsWith(key)) }));
}

function budgetRows(stats) {
  return db.categories
    .filter((c) => c.type === 'egreso' && c.budget > 0)
    .map((c) => {
      const spent = stats.byCat[c.id] || 0;
      const r = spent / c.budget;
      return { c, spent, r, status: r > 1 ? 'critical' : r >= 0.8 ? 'warning' : 'good' };
    })
    .sort((a, b) => b.r - a.r);
}

/* =========================================================
   Estado UI
   ========================================================= */
const ui = {
  tab: 'inicio',
  month: currentMonth(),
  filter: { type: 'all', q: '', cat: '' },
  chartSel: null,
  showTable: false,
};
let sheetCtx = null;

/* =========================================================
   Render principal
   ========================================================= */
const view = $('#view');

function render() {
  setupFormat();
  applyTheme();
  const showMonth = ['inicio', 'movimientos', 'fijos'].includes(ui.tab);
  $('#monthNav').hidden = !showMonth;
  $('#monthLabel').textContent = monthLabel(ui.month) + (ui.month === currentMonth() ? '' : ' ↺');
  const name = db.settings.name.trim();
  $('#title').textContent = ui.tab === 'inicio' ? (name ? `Hola, ${name}` : 'Mis Finanzas') : TAB_TITLES[ui.tab];
  document.querySelectorAll('.tabbar .tab[data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === ui.tab));
  const fn = { inicio: renderInicio, movimientos: renderMovimientos, fijos: renderFijos, metas: renderMetas, ajustes: renderAjustes }[ui.tab];
  view.innerHTML = fn();
  updateCloudBadge();
}

function applyTheme() {
  const t = db.settings.theme;
  if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
  else delete document.documentElement.dataset.theme;
}

/* ---------- Componentes ---------- */
function txItem(t) {
  const sub = [t.note ? esc(t.note) : '', t.cardId && t.type === 'egreso' ? `💳 ${esc(cardName(t.cardId))}` : '', fmtDateShort.format(parseISO(t.date))].filter(Boolean).join(' · ');
  let emoji, title, tag = '', amt;
  if (t.type === 'pago') {
    emoji = '💳';
    title = `Pago ${cardName(t.cardId)}`;
    tag = '<span class="tag pago">Pago tarjeta</span>';
    amt = `<span class="amt">−${money(t.amount)}</span>`;
  } else if (t.type === 'ahorro') {
    const g = goalById(t.goalId);
    emoji = g ? g.emoji || '🎯' : '🐷';
    title = (t.withdraw ? 'Retiro de ahorro' : 'Ahorro') + (g ? ` · ${g.name}` : '');
    tag = t.opening ? '<span class="tag sav">Previo</span>' : '';
    amt = `<span class="amt sav">${t.withdraw ? '−' : ''}${money(t.amount)}</span>`;
  } else {
    const c = catById(t.categoryId);
    emoji = c.emoji;
    title = c.name;
    if (t.creditId) tag = '<span class="tag cuota">Cuota</span>';
    else if (t.type === 'egreso') tag = `<span class="tag ${esc(t.kind)}">${esc((KINDS[t.kind] || KINDS.variable).label)}</span>`;
    amt = `<span class="amt ${t.type === 'ingreso' ? 'pos' : ''}">${signed(t.amount, t.type)}</span>`;
  }
  return `<button class="item" data-action="edit-tx" data-id="${esc(t.id)}">
    <span class="emoji" aria-hidden="true">${esc(emoji)}</span>
    <span class="main"><div class="t1">${esc(title)}${tag}</div><div class="t2">${sub}</div></span>
    ${amt}
  </button>`;
}

function meter(ratio, cls = '') {
  const w = Math.max(0, Math.min(1, ratio)) * 100;
  return `<div class="meter ${cls}" role="img" aria-label="${Math.round(ratio * 100)} %"><span style="width:${w.toFixed(1)}%"></span></div>`;
}

const STATUS_LABEL = {
  good: '✓ Dentro del presupuesto',
  warning: '⚠︎ Cerca del límite',
  critical: '✕ Excedido',
};

/* =========================================================
   Vista: Inicio (dashboard)
   ========================================================= */
function renderInicio() {
  const key = ui.month;
  const m = monthStats(key);
  const prev = monthStats(addMonths(key, -1));
  // Para el mes en curso, comparar contra el mes anterior hasta el mismo día
  const isCurrent = key === currentMonth();
  const prevCmp = isCurrent ? monthStats(addMonths(key, -1), new Date().getDate()) : prev;
  const goalPct = (db.settings.savingsGoalPct || 0) / 100;
  let html = '';

  if (!hasData()) {
    html += `<div class="card empty">
      <div class="big">👋</div>
      <p style="color:var(--ink-1);font-weight:600;font-size:18px">¡Bienvenido a Mis Finanzas!</p>
      <p class="sub" style="margin:6px 0 14px">Registra tus ingresos y gastos, marca tus gastos fijos y descubre cuánto se te va en gastos hormiga.</p>
      <div class="btn-row"><button class="btn primary" data-action="add">Agregar movimiento</button></div>
      <div class="btn-row"><button class="btn" data-action="go" data-tab="fijos">Configurar gastos fijos</button></div>
      <div class="btn-row"><button class="btn" data-action="sample">Ver con datos de ejemplo</button></div>
    </div>`;
  }

  html += backupReminder();

  // Héroe: saldo disponible
  const saldo = balanceUntil(key);
  const ib = +db.settings.initialBalance || 0;
  html += `<section class="card hero">
    <div class="label">Saldo disponible${isCurrent ? '' : ` <span class="muted small">al cierre de ${esc(monthShort(key))}</span>`}</div>
    <div class="value num ${saldo < 0 ? 'neg' : ''}">${money(saldo)}</div>
    <div class="meta"><span>Balance de ${esc(monthName(key))}: <b class="num ${m.balance < 0 ? 'neg' : 'pos'}">${m.balance > 0 ? '+' : ''}${money(m.balance)}</b></span>
      ${totalCardDebt() > 0 ? `<span>💳 Por pagar en tarjetas: <b class="num">${money(totalCardDebt())}</b></span>` : ''}</div>
    <p class="note">Ingresos − gastos − lo que apartas como ahorro${db.cards.length ? '. Las compras con tarjeta se descuentan cuando pagas la tarjeta' : ''}${ib ? `, partiendo de un saldo inicial de ${money(ib)}` : ''}.
      <button class="link inline" data-action="edit-initial">${ib ? 'Editar saldo inicial' : '¿Ya tenías dinero? Agrega tu saldo inicial'}</button></p>
  </section>`;

  // Ahorro: del mes y total a la fecha
  html += renderSavingsCard(key, m, goalPct);

  // Tarjetas de crédito
  html += renderCardsCard(key);

  // Tiles
  const delta = (cur, before, upIsGood) => {
    if (!before) return '<div class="delta">&nbsp;</div>';
    const ch = (cur - before) / before;
    const good = upIsGood ? ch >= 0 : ch <= 0;
    return `<div class="delta"><span class="${good ? 'pos' : 'neg'}">${ch >= 0 ? '▲' : '▼'} ${pct(Math.abs(ch))}</span> vs ${esc(monthShort(prev.key))}${isCurrent ? ' a la fecha' : ''}</div>`;
  };
  const due = creditsDueIn(key);
  const dueAmt = due.reduce((s2, c) => s2 + creditAmountIn(c, key), 0);
  const duePaid = due.filter((c) => creditTxIn(c, key)).length;
  html += `<div class="tiles">
    <button class="card tile" data-action="filter-go" data-type="ingreso" style="text-align:left">
      <div class="label">Ingresos</div><div class="value num">${money(m.ingresos)}</div>${delta(m.ingresos, prevCmp.ingresos, true)}
    </button>
    <button class="card tile" data-action="filter-go" data-type="egreso" style="text-align:left">
      <div class="label">Gastos</div><div class="value num">${money(m.gastos)}</div>${delta(m.gastos, prevCmp.gastos, false)}
    </button>
    <button class="card tile" data-action="go" data-tab="fijos" style="text-align:left">
      <div class="label">Cuotas del mes</div><div class="value num">${money(dueAmt)}</div>
      <div class="delta">${due.length ? `${duePaid} de ${due.length} pagadas` : 'Sin compras en cuotas'}</div>
    </button>
    <button class="card tile" data-action="go" data-tab="metas" style="text-align:left">
      <div class="label">En metas de ahorro</div><div class="value num">${money(totalInGoals())}</div><div class="delta">${db.goals.length} ${db.goals.length === 1 ? 'meta' : 'metas'}</div>
    </button>
  </div>`;

  // Consejos
  const tips = insights(key, m, prev, goalPct);
  if (tips.length) {
    html += `<section class="card"><div class="card-head"><h2>Resumen inteligente</h2></div>
      <ul class="insights">${tips.map(([i, t]) => `<li><span class="i" aria-hidden="true">${i}</span><span>${t}</span></li>`).join('')}</ul></section>`;
  }

  // Cuotas en curso
  html += renderCreditsCard(key);

  // Distribución fijo / variable / hormiga
  if (m.gastos > 0) {
    html += `<section class="card"><div class="card-head"><h2>¿En qué se va tu dinero?</h2></div>
      <div class="segbar" role="img" aria-label="Distribución de gastos por tipo">
        ${KIND_ORDER.filter((k) => m.byKind[k] > 0).map((k) => `<span style="flex:${m.byKind[k]};background:${KINDS[k].color}" title="${KINDS[k].plural}: ${money(m.byKind[k])}"></span>`).join('')}
      </div>
      <ul class="legend">
        ${KIND_ORDER.map((k) => `<li><button class="row" style="width:100%" data-action="filter-go" data-type="${k}">
          <span class="sw" style="background:${KINDS[k].color}"></span><span class="name" style="text-align:left">${KINDS[k].plural}</span>
          <span class="val num">${money(m.byKind[k])}</span><span class="pct num">${pct(m.byKind[k] / m.gastos)}</span></button></li>`).join('')}
      </ul></section>`;
  }

  // Gastos hormiga
  html += renderHormigaCard(m);

  // Fijos del mes
  html += renderFixedSummary(key);

  // Presupuestos
  const budgets = budgetRows(m);
  if (budgets.length) {
    html += `<section class="card"><div class="card-head"><h2>Presupuestos</h2><button class="link" data-action="go" data-tab="ajustes">Editar</button></div>
      <div class="cbars">${budgets.map(({ c, spent, r, status }) => `
        <button class="cbar" data-action="filter-cat" data-id="${esc(c.id)}">
          <div class="top"><span aria-hidden="true">${esc(c.emoji)}</span><span class="name">${esc(c.name)}</span>
            <span class="num small">${money(spent)} <span class="muted">/ ${money(c.budget)}</span></span></div>
          ${meter(r, status)}
          <div class="row"><span class="status">${STATUS_LABEL[status]}</span><span class="spacer"></span>
            <span class="small muted num">${r > 1 ? `+${money(spent - c.budget)}` : `Quedan ${money(c.budget - spent)}`}</span></div>
        </button>`).join('')}</div></section>`;
  }

  // Gastos por categoría
  const cats = Object.entries(m.byCat).sort((a, b) => b[1] - a[1]);
  if (cats.length) {
    const top = cats.slice(0, 7);
    const rest = cats.slice(7).reduce((s, [, v]) => s + v, 0);
    const max = top[0][1];
    html += `<section class="card"><div class="card-head"><h2>Gastos por categoría</h2><span class="muted small">${esc(monthName(key))}</span></div>
      <div class="cbars">
        ${top.map(([id, v]) => { const c = catById(id); return `<button class="cbar" data-action="filter-cat" data-id="${esc(id)}">
          <div class="top"><span aria-hidden="true">${esc(c.emoji)}</span><span class="name">${esc(c.name)}</span>
          <span class="num small">${money(v)}</span><span class="muted small num" style="width:40px;text-align:right">${pct(v / m.gastos)}</span></div>
          <div class="track"><div class="fill" style="width:${((v / max) * 100).toFixed(1)}%"></div></div></button>`; }).join('')}
        ${rest > 0 ? `<div class="cbar"><div class="top"><span>➕</span><span class="name">Otras categorías</span><span class="num small">${money(rest)}</span><span class="muted small num" style="width:40px;text-align:right">${pct(rest / m.gastos)}</span></div>
          <div class="track"><div class="fill" style="width:${((rest / max) * 100).toFixed(1)}%;opacity:.5"></div></div></div>` : ''}
      </div></section>`;
  }

  // Tendencia 6 meses
  html += renderTrendCard(key);

  // Metas
  if (db.goals.length) {
    html += `<section class="card"><div class="card-head"><h2>Metas de ahorro</h2><button class="link" data-action="go" data-tab="metas">Ver todas</button></div>
      ${db.goals.slice(0, 3).map(goalBlock).join('')}</section>`;
  }

  // Últimos movimientos
  const last = [...m.txs].sort(byDateDesc).slice(0, 5);
  html += `<section class="card"><div class="card-head"><h2>Últimos movimientos</h2><button class="link" data-action="go" data-tab="movimientos">Ver todos</button></div>
    ${last.length ? `<div class="list">${last.map(txItem).join('')}</div>` : `<p class="muted">Aún no hay movimientos en ${esc(monthName(key))}.</p>`}
  </section>`;

  return html;
}

function byDateDesc(a, b) {
  return a.date < b.date ? 1 : a.date > b.date ? -1 : (b.created || 0) - (a.created || 0);
}

function insights(key, m, prev, goalPct) {
  const out = [];
  const isCurrent = key === currentMonth();
  const fs = fixedStatus(key);
  const pending = fs.filter((x) => !x.tx && x.f.type === 'egreso');
  const pendingCuotas = creditsDueIn(key).filter((c) => !creditTxIn(c, key));
  const pendingAmt = pending.reduce((s, x) => s + x.f.amount, 0) + pendingCuotas.reduce((s, c) => s + c.cuota, 0);
  const pendingN = pending.length + pendingCuotas.length;
  const g = db.settings.savingsGoalPct || 0;
  const target = goalPct * m.ingresos;

  if (m.ingresos > 0) {
    if (m.ahorro > 0 && m.ahorro >= target) out.push(['✅', `Este mes ahorraste <b>${money(m.ahorro)}</b> (${pct(m.ahorro / m.ingresos)} de tus ingresos): cumples tu meta del ${g}&nbsp;%.`]);
    else if (m.ahorro > 0) out.push(['💡', `Llevas <b>${money(m.ahorro)}</b> ahorrado este mes. Para tu meta del ${g}&nbsp;% te faltan <b>${money(target - m.ahorro)}</b>.`]);
    else if (target > 0) out.push(['🐷', `Aún no registras ahorro este mes. Tu meta del ${g}&nbsp;% equivale a <b>${money(target)}</b>.`]);
  }
  if (m.neto < 0) out.push(['🚨', `Este mes gastaste <b>${money(-m.neto)}</b> más de lo que ingresó.`]);
  if (m.byKind.hormiga > 0) {
    out.push(['🐜', `Tus gastos hormiga suman <b>${money(m.byKind.hormiga)}</b> (${m.hormigaCount} compras). A este ritmo serían ~<b>${money(m.byKind.hormiga * 12)}</b> al año.`]);
  }
  if (isCurrent && pendingN) {
    out.push(['📅', `Tienes ${pendingN} ${pendingN === 1 ? 'pago pendiente' : 'pagos pendientes'} (fijos y cuotas) por <b>${money(pendingAmt)}</b>.`]);
  }
  const owed = db.cards.map((c) => [c, cardDebt(c)]).filter(([, d]) => d > 0);
  if (owed.length) {
    const total = owed.reduce((s, [, d]) => s + d, 0);
    const next = owed.filter(([c]) => c.dueDay).sort((a, b) => a[0].dueDay - b[0].dueDay)[0];
    out.push(['💳', `Debes <b>${money(total)}</b> en ${owed.length === 1 ? esc(owed[0][0].name) : 'tus tarjetas'}${next ? `. ${esc(next[0].name)} se paga el día ${next[0].dueDay} (${money(next[1])})` : ''}.`]);
  }
  const act = db.credits.filter((c) => creditLeft(c) > 0);
  if (act.length) {
    const monthly = act.reduce((s, c) => s + c.cuota, 0);
    const debt = act.reduce((s, c) => s + creditLeft(c) * c.cuota, 0);
    out.push(['💳', `Pagas <b>${money(monthly)}</b> al mes en cuotas y te quedan <b>${money(debt)}</b> por pagar.`]);
  }
  if (isCurrent && m.gastos > 0) {
    const d = new Date().getDate();
    const days = daysInMonth(key);
    if (d < days) {
      const variable = m.byKind.variable + m.byKind.hormiga;
      const proj = m.byKind.fijo + pendingAmt + (variable / d) * days;
      out.push(['📈', `Al ritmo actual cerrarías ${esc(monthName(key))} con ~<b>${money(proj)}</b> en gastos.`]);
    }
  }
  const over = budgetRows(m).filter((b) => b.status === 'critical');
  if (over.length) out.push(['⚠️', `Superaste el presupuesto de ${over.map((b) => esc(b.c.name)).join(', ')}.`]);
  if (!isCurrent && prev.gastos > 0 && m.gastos > 0) {
    const ch = (m.gastos - prev.gastos) / prev.gastos;
    if (Math.abs(ch) >= 0.05) out.push([ch > 0 ? '⬆️' : '⬇️', `Gastaste ${pct(Math.abs(ch))} ${ch > 0 ? 'más' : 'menos'} que en ${esc(monthName(prev.key))}.`]);
  }
  return out.slice(0, 6);
}

function renderSavingsCard(key, m, goalPct) {
  const total = savedUntil(key);
  const target = goalPct * m.ingresos;
  const r = target > 0 ? m.ahorro / target : 0;
  const pendingFixed = fixedStatus(key).filter((x) => x.f.type === 'ahorro' && !x.tx);
  return `<section class="card">
    <div class="card-head"><h2>🐷 Ahorro</h2><button class="link" data-action="add-saving">+ Ahorrar</button></div>
    <div class="kv lg" style="grid-template-columns:1fr 1fr">
      <div><div class="k">Ahorro del mes</div><div class="v num">${money(m.ahorro)}</div></div>
      <div><div class="k">Total ahorrado a la fecha</div><div class="v num">${money(total)}</div></div>
    </div>
    ${m.ingresos > 0 && target > 0 ? `
      <div class="row" style="margin:12px 0 6px"><span class="sub">Meta del mes: <b class="num">${money(target)}</b></span><span class="spacer"></span>
        <span class="small muted">${db.settings.savingsGoalPct}&nbsp;% de tus ingresos</span></div>
      ${meter(r, r >= 1 ? 'good' : '')}
      <div class="status" style="margin-top:6px">${r >= 1 ? '✓ ¡Meta del mes cumplida!' : m.ahorro > 0 ? `Vas en el ${pct(r)} · te faltan ${money(target - m.ahorro)}` : 'Aún no registras ahorro este mes'}</div>`
      : `<p class="note">Anota cuánto apartas cada mes con “+ Ahorrar”. Al registrar tus ingresos verás tu meta del ${db.settings.savingsGoalPct}&nbsp;%.</p>`}
    ${pendingFixed.length ? `<div class="list" style="margin-top:6px">${pendingFixed.map(fixedRow).join('')}</div>` : ''}
  </section>`;
}

function creditBlock(c, key) {
  const paid = creditPaid(c);
  const left = creditLeft(c);
  const info = CREDIT_KINDS[c.kind] || CREDIT_KINDS.tarjeta;
  const txIn = creditTxIn(c, key);
  const bar = c.n <= 60
    ? `<div class="cuotas" style="gap:${c.n > 24 ? 2 : 4}px" role="img" aria-label="${paid} de ${c.n} cuotas pagadas">${Array.from({ length: c.n }, (_, i) => `<span class="${i < paid ? 'on' : ''}"></span>`).join('')}</div>`
    : `<div style="margin:12px 0 10px">${meter(paid / c.n, 'cuota')}</div>`;
  const interest = c.rate > 0 ? `${fmtRate(c.rate)}&nbsp;% mensual` : c.kind === 'tarjeta' ? 'Sin interés' : 'Cuota fija';
  const status = left === 0 ? '🎉 ¡Pagada por completo!'
    : left === 1 ? `Te queda solo la última cuota (${money(c.cuota)}).`
      : `Quedan ${left} · ${money(left * c.cuota)} por pagar. Termina en ${esc(monthLabel(creditEnd(c)))}.`;
  let action = '';
  if (key < c.firstMonth) action = `<span class="small muted">Primera cuota en ${esc(monthLabel(c.firstMonth))}</span>`;
  else if (txIn || left > 0) {
    const label = c.cardId ? (txIn ? `✓ Cargada a ${cardName(c.cardId)}` : `Cargar cuota ${paid + 1}`) : txIn ? '✓ Pagada este mes' : `Pagar cuota ${paid + 1}`;
    action = `<button class="check ${txIn ? 'on' : ''}" data-action="toggle-credit" data-id="${esc(c.id)}">${esc(label)}</button>`;
  }
  return `<div class="credit">
    <button class="credit-main" data-action="edit-credit" data-id="${esc(c.id)}">
      <div class="credit-top"><span class="credit-name">${esc(c.name)}</span><span class="badge">${info.icon} ${esc(c.cardId ? cardName(c.cardId) : c.lender || info.label)}</span></div>
      <div class="small muted" style="margin-top:2px">${interest}${c.note ? ` · ${esc(c.note)}` : ''}</div>
      ${bar}
      <div class="credit-line">${paid ? `Cuota <b>${paid} de ${c.n}</b>` : `<b>${c.n} cuotas</b>`} · ${money(c.cuota)}</div>
      <div class="small muted" style="margin-top:4px">${status}</div>
    </button>
    ${action ? `<div class="row" style="margin-top:10px"><span class="spacer"></span>${action}</div>` : ''}
  </div>`;
}

function renderCreditsCard(key) {
  const act = creditsActive(key);
  if (!act.length) return '';
  const monthAmt = creditsDueIn(key).reduce((s, c) => s + creditAmountIn(c, key), 0);
  const debt = act.reduce((s, c) => s + creditLeft(c) * c.cuota, 0);
  return `<section class="card"><div class="card-head"><h2>💳 Cuotas en curso</h2><button class="link" data-action="go" data-tab="fijos">Ver todas</button></div>
    <p class="sub" style="margin:-4px 0 12px">Este mes: <b class="num">${money(monthAmt)}</b> · Deuda pendiente: <b class="num">${money(debt)}</b></p>
    ${act.slice(0, 3).map((c) => creditBlock(c, key)).join('')}
    ${act.length > 3 ? `<div class="btn-row"><button class="btn sm" data-action="go" data-tab="fijos">Ver ${act.length - 3} más</button></div>` : ''}
  </section>`;
}

function cardBlock(card, key) {
  const debt = cardDebt(card);
  const month = cardChargedIn(card, key);
  const last = cardPayments(card)[0];
  return `<div class="credit">
    <div class="credit-top"><span class="credit-name">💳 ${esc(card.name)}</span>${card.dueDay ? `<span class="badge">Se paga el día ${card.dueDay}</span>` : ''}
      <span class="spacer"></span><button class="link inline" data-action="edit-card" data-id="${esc(card.id)}">Editar</button></div>
    <div class="row" style="margin-top:10px;align-items:flex-end">
      <div><div class="small muted">Por pagar</div><div class="card-debt num">${money(Math.max(0, debt))}</div></div><span class="spacer"></span>
      <div style="text-align:right"><div class="small muted">Cargado en ${esc(monthShort(key))}</div><div class="num" style="font-weight:600">${money(month)}</div></div>
    </div>
    ${debt < 0 ? `<div class="small muted">Saldo a favor: ${money(-debt)}</div>` : ''}
    <div class="small muted" style="margin-top:4px">${last ? `Último pago: ${money(last.amount)} el ${esc(fmtDateShort.format(parseISO(last.date)))}` : 'Aún no registras pagos de esta tarjeta'}</div>
    <div class="btn-row"><button class="btn sm" data-action="filter-card" data-id="${esc(card.id)}">Ver cargos</button><button class="btn sm primary" data-action="pay-card" data-id="${esc(card.id)}">Pagar tarjeta</button></div>
  </div>`;
}
function renderCardsCard(key) {
  if (!db.cards.length) return '';
  return `<section class="card"><div class="card-head"><h2>💳 Tarjetas de crédito</h2><span class="small muted">Total: <b class="num">${money(totalCardDebt())}</b></span></div>
    ${db.cards.map((c) => cardBlock(c, key)).join('')}</section>`;
}

function renderHormigaCard(m) {
  const hormigaCats = catsOfType('egreso').filter((c) => c.kind === 'hormiga');
  const total = m.byKind.hormiga;
  const avg = m.hormigaCount ? total / m.hormigaCount : 0;
  const share = m.gastos ? total / m.gastos : 0;
  const top = Object.entries(
    m.txs.filter((t) => t.type === 'egreso' && t.kind === 'hormiga').reduce((acc, t) => ((acc[t.categoryId] = (acc[t.categoryId] || 0) + t.amount), acc), {})
  ).sort((a, b) => b[1] - a[1]).slice(0, 3);
  return `<section class="card"><div class="card-head"><h2>🐜 Gastos hormiga</h2><button class="link" data-action="filter-go" data-type="hormiga">Ver</button></div>
    <div class="kv">
      <div><div class="k">Total mes</div><div class="v num">${money(total)}</div></div>
      <div><div class="k">Compras</div><div class="v num">${m.hormigaCount}</div></div>
      <div><div class="k">Promedio</div><div class="v num">${money(avg)}</div></div>
    </div>
    ${total > 0 ? `<p class="sub" style="margin-top:10px">Son el <b>${pct(share)}</b> de tus gastos. En un año: <b>${money(total * 12)}</b>.</p>` : `<p class="sub" style="margin-top:10px">Los pequeños gastos diarios suman mucho. Regístralos rápido aquí:</p>`}
    ${top.length ? `<p class="small muted" style="margin-top:6px">Más frecuentes: ${top.map(([id, v]) => `${esc(catById(id).emoji)} ${esc(catById(id).name)} (${money(v)})`).join(' · ')}</p>` : ''}
    <div class="quick">${hormigaCats.slice(0, 6).map((c) => `<button class="chip" data-action="quick-hormiga" data-id="${esc(c.id)}">+ ${esc(c.emoji)} ${esc(c.name)}</button>`).join('')}</div>
  </section>`;
}

function renderFixedSummary(key) {
  const fs = fixedStatus(key).filter((x) => x.f.type === 'egreso');
  if (!fs.length) {
    return `<section class="card"><div class="card-head"><h2>Gastos fijos del mes</h2></div>
      <p class="sub">Agrega tus gastos fijos (arriendo, luz, internet…) para controlar qué ya pagaste cada mes.</p>
      <div class="btn-row"><button class="btn" data-action="new-fixed">+ Agregar gasto fijo</button></div></section>`;
  }
  const total = fs.reduce((s, x) => s + x.f.amount, 0);
  const paid = fs.filter((x) => x.tx);
  const paidAmt = paid.reduce((s, x) => s + x.tx.amount, 0);
  const pending = fs.filter((x) => !x.tx);
  return `<section class="card"><div class="card-head"><h2>Gastos fijos del mes</h2><button class="link" data-action="go" data-tab="fijos">Ver todos</button></div>
    <div class="row" style="margin-bottom:8px"><span class="sub">Pagados ${paid.length} de ${fs.length}</span><span class="spacer"></span>
      <span class="num small">${money(paidAmt)} <span class="muted">/ ${money(total)}</span></span></div>
    ${meter(total ? paidAmt / total : 0, 'good')}
    ${pending.length ? `<div class="list" style="margin-top:6px">${pending.slice(0, 4).map(fixedRow).join('')}</div>`
      : `<p class="sub" style="margin-top:10px">🎉 ¡Todos tus gastos fijos de ${esc(monthName(key))} están pagados!</p>`}
  </section>`;
}

function fixedEmoji(f) {
  if (f.type === 'ahorro') { const g = goalById(f.goalId); return g ? g.emoji || '🎯' : '🐷'; }
  return catById(f.categoryId).emoji;
}
function fixedRow({ f, tx }) {
  const isIn = f.type === 'ingreso';
  const isSav = f.type === 'ahorro';
  const onCard = f.type === 'egreso' && f.cardId;
  const doneLabel = isSav ? '✓ Ahorrado' : isIn ? '✓ Recibido' : onCard ? '✓ Cargado' : '✓ Pagado';
  const todoLabel = isSav ? 'Ahorrar' : isIn ? 'Recibir' : onCard ? 'Cargar' : 'Pagar';
  const g = isSav ? goalById(f.goalId) : null;
  return `<div class="item">
    <button class="emoji" data-action="edit-fixed" data-id="${esc(f.id)}" aria-label="Editar ${esc(f.name)}">${esc(fixedEmoji(f))}</button>
    <button class="main" style="text-align:left" data-action="edit-fixed" data-id="${esc(f.id)}">
      <div class="t1">${esc(f.name)}</div>
      <div class="t2"><span class="num ${isIn ? 'pos' : ''}" style="color:${isIn ? '' : 'var(--ink-1)'};font-weight:600">${money(tx ? tx.amount : f.amount)}</span> · día ${f.day || 1}${g ? ` · ${esc(g.name)}` : ''}${onCard ? ` · 💳 ${esc(cardName(f.cardId))}` : ''}</div></button>
    <button class="check ${tx ? 'on' : ''}" data-action="toggle-fixed" data-id="${esc(f.id)}">${tx ? doneLabel : todoLabel}</button>
  </div>`;
}

/* ---------- Gráfico de columnas (6 meses) ---------- */
function niceMax(v) {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
  return step * p;
}
function colPath(x, y, w, h, r = 4) {
  if (h <= 0) return '';
  r = Math.min(r, h, w / 2);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

function renderTrendCard(key) {
  const months = Array.from({ length: 6 }, (_, i) => addMonths(key, i - 5));
  const data = months.map((k) => monthStats(k));
  if (!data.some((d) => d.ingresos || d.gastos || d.ahorro)) return '';
  const sel = ui.chartSel != null && ui.chartSel < 6 ? ui.chartSel : 5;
  const W = 340, H = 170, L = 44, T = 8, B = 22;
  const plotW = W - L, plotH = H - T - B;
  const max = niceMax(Math.max(...data.map((d) => Math.max(d.ingresos, d.gastos))));
  const band = plotW / 6;
  const bw = Math.min(14, (band - 14) / 2);
  const y = (v) => T + plotH - (v / max) * plotH;
  let svg = '';
  for (let i = 0; i <= 4; i++) {
    const v = (max / 4) * i;
    const yy = y(v);
    svg += `<line class="${i === 0 ? 'base' : 'grid'}" x1="${L}" x2="${W}" y1="${yy}" y2="${yy}"/>`;
    svg += `<text x="${L - 6}" y="${yy + 4}" text-anchor="end">${esc(moneyCompact(v))}</text>`;
  }
  data.forEach((d, i) => {
    const cx = L + band * i + band / 2;
    svg += `<rect class="hit ${i === sel ? 'sel' : ''}" x="${L + band * i + 2}" y="${T}" width="${band - 4}" height="${plotH}" rx="6" data-action="chart-sel" data-i="${i}"/>`;
    const hi = plotH * (d.ingresos / max), hg = plotH * (d.gastos / max);
    svg += `<path d="${colPath(cx - bw - 1, T + plotH - hi, bw, hi)}" fill="var(--s-ingreso)" pointer-events="none"/>`;
    svg += `<path d="${colPath(cx + 1, T + plotH - hg, bw, hg)}" fill="var(--s-gasto)" pointer-events="none"/>`;
    svg += `<text x="${cx}" y="${H - 6}" text-anchor="middle" class="${i === sel ? 'sel' : ''}">${esc(monthShort(d.key))}</text>`;
  });
  const s = data[sel];
  const table = `<table class="data"><thead><tr><th>Mes</th><th>Ingresos</th><th>Gastos</th><th>Ahorro</th></tr></thead><tbody>
    ${data.map((d) => `<tr><td>${esc(monthShort(d.key))}</td><td>${money(d.ingresos)}</td><td>${money(d.gastos)}</td><td class="${d.ahorro < 0 ? 'neg' : ''}">${money(d.ahorro)}</td></tr>`).join('')}
  </tbody></table>`;
  return `<section class="card"><div class="card-head"><h2>Últimos 6 meses</h2><button class="link" data-action="toggle-table">${ui.showTable ? 'Ver gráfico' : 'Ver tabla'}</button></div>
    ${ui.showTable ? table : `
    <div class="chart-readout"><strong>${esc(monthLabel(s.key))}</strong>
      <span class="k"><i class="sw" style="background:var(--s-ingreso)"></i>Ingresos ${money(s.ingresos)}</span>
      <span class="k"><i class="sw" style="background:var(--s-gasto)"></i>Gastos ${money(s.gastos)}</span>
      <span class="k">Ahorro <b class="${s.ahorro < 0 ? 'neg' : ''}">${money(s.ahorro)}</b></span></div>
    <svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Ingresos y gastos de los últimos 6 meses">${svg}</svg>
    <div class="chart-legend"><span><i style="background:var(--s-ingreso)"></i>Ingresos</span><span><i style="background:var(--s-gasto)"></i>Gastos</span><span class="muted">Toca un mes para ver el detalle</span></div>`}
  </section>`;
}

/* =========================================================
   Vista: Movimientos
   ========================================================= */
const FILTERS = [
  ['all', 'Todos'], ['ingreso', 'Ingresos'], ['egreso', 'Gastos'], ['ahorro', '🐷 Ahorro'], ['tarjeta', '💳 Con tarjeta'], ['cuota', 'Cuotas'],
  ['fijo', 'Fijos'], ['variable', 'Variables'], ['hormiga', '🐜 Hormiga'],
];
function txSearchText(t) {
  if (t.type === 'pago') return `pago tarjeta ${cardName(t.cardId)} ${t.note || ''} ${t.amount}`.toLowerCase();
  if (t.cardId) return `${catById(t.categoryId).name} ${cardName(t.cardId)} ${t.note || ''} ${t.amount}`.toLowerCase();
  const name = t.type === 'ahorro' ? `ahorro ${(goalById(t.goalId) || {}).name || ''}` : catById(t.categoryId).name;
  return `${name} ${t.note || ''} ${t.amount}`.toLowerCase();
}

function filteredTxs() {
  const f = ui.filter;
  const q = f.q.trim().toLowerCase();
  return db.transactions
    .filter((t) => t.date.startsWith(ui.month))
    .filter((t) => {
      if (f.type === 'ingreso' || f.type === 'egreso' || f.type === 'ahorro') return t.type === f.type;
      if (f.type === 'cuota') return !!t.creditId;
      if (f.type === 'tarjeta') return !!t.cardId;
      if (KINDS[f.type]) return t.type === 'egreso' && t.kind === f.type;
      return true;
    })
    .filter((t) => !f.cat || t.categoryId === f.cat)
    .filter((t) => !f.card || t.cardId === f.card)
    .filter((t) => !q || txSearchText(t).includes(q))
    .sort(byDateDesc);
}

function renderMovimientos() {
  const cat = ui.filter.cat ? catById(ui.filter.cat) : null;
  return `
    <input class="input search" type="search" placeholder="Buscar por categoría, nota o monto" value="${esc(ui.filter.q)}" data-input="search" enterkeyhint="search">
    <div class="chips" style="margin-bottom:10px">
      ${FILTERS.map(([k, l]) => `<button class="chip ${ui.filter.type === k ? 'on' : ''}" data-action="filter" data-type="${k}">${l}</button>`).join('')}
    </div>
    ${cat ? `<div class="chips" style="margin-bottom:10px"><button class="chip on" data-action="clear-cat">${esc(cat.emoji)} ${esc(cat.name)} ✕</button></div>` : ''}
    ${ui.filter.card ? `<div class="chips" style="margin-bottom:10px"><button class="chip on" data-action="clear-card">💳 ${esc(cardName(ui.filter.card))} ✕</button>
      ${cardById(ui.filter.card) ? `<button class="chip" data-action="pay-card" data-id="${esc(ui.filter.card)}">Pagar tarjeta</button>` : ''}</div>` : ''}
    <div id="txList">${renderTxList()}</div>`;
}

function renderTxList() {
  const txs = filteredTxs();
  if (!txs.length) {
    return `<div class="card empty"><div class="big">🧾</div><p>No hay movimientos ${ui.filter.type !== 'all' || ui.filter.q || ui.filter.cat ? 'con estos filtros ' : ''}en ${esc(monthName(ui.month))}.</p>
      <div class="btn-row"><button class="btn primary" data-action="add">Agregar movimiento</button></div></div>`;
  }
  const inc = txs.filter((t) => t.type === 'ingreso').reduce((s, t) => s + t.amount, 0);
  const out = txs.filter((t) => t.type === 'egreso').reduce((s, t) => s + t.amount, 0);
  const sav = txs.filter((t) => t.type === 'ahorro').reduce((s, t) => s + savingValue(t), 0);
  const groups = {};
  txs.forEach((t) => (groups[t.date] = groups[t.date] || []).push(t));
  return `<div class="row small sub" style="padding:0 4px;margin-bottom:-6px">
      <span>${txs.length} movimientos</span><span class="spacer"></span>
      ${inc ? `<span class="pos num">+${money(inc)}</span>` : ''}${out ? `<span class="num">−${money(out)}</span>` : ''}${sav ? `<span class="num">🐷 ${money(sav)}</span>` : ''}</div>
    ${Object.entries(groups).map(([date, list]) => {
      const net = list.reduce((s, t) => s + (t.type === 'ingreso' ? t.amount : t.type === 'egreso' ? -t.amount : t.type === 'pago' || t.opening ? 0 : -savingValue(t)), 0);
      return `<div class="day-head"><span>${esc(dayLabel(date))}</span><span class="num">${money(net)}</span></div>
        <div class="card" style="padding:2px 14px"><div class="list">${list.map(txItem).join('')}</div></div>`;
    }).join('')}`;
}

/* =========================================================
   Vista: Pagos (fijos + cuotas)
   ========================================================= */
function renderFijos() {
  const key = ui.month;
  const fs = fixedStatus(key);
  const outs = fs.filter((x) => x.f.type === 'egreso');
  const ins = fs.filter((x) => x.f.type === 'ingreso');
  const savs = fs.filter((x) => x.f.type === 'ahorro');
  const due = creditsDueIn(key);
  const fixedOut = outs.reduce((s2, x) => s2 + x.f.amount, 0);
  const totalOut = fixedOut + due.reduce((s2, c) => s2 + creditAmountIn(c, key), 0);
  const totalIn = ins.reduce((s2, x) => s2 + x.f.amount, 0);
  const paidAmt = outs.filter((x) => x.tx).reduce((s2, x) => s2 + x.tx.amount, 0)
    + due.filter((c) => creditTxIn(c, key)).reduce((s2, c) => s2 + creditTxIn(c, key).amount, 0);
  const pendingOut = outs.filter((x) => !x.tx);
  const inactive = db.fixed.filter((f) => f.active === false);
  const active = creditsActive(key);
  const finished = db.credits.filter((c) => !active.includes(c));
  let html = `<section class="card">
    <div class="kv">
      <div><div class="k">Fijos + cuotas</div><div class="v num">${money(totalOut)}</div></div>
      <div><div class="k">Pagado</div><div class="v num">${money(paidAmt)}</div></div>
      <div><div class="k">Pendiente</div><div class="v num">${money(Math.max(0, totalOut - paidAmt))}</div></div>
    </div>
    ${totalOut ? `<div style="margin-top:12px">${meter(paidAmt / totalOut, 'good')}</div>` : ''}
    ${totalIn ? `<p class="sub" style="margin-top:10px">Tus gastos fijos y cuotas consumen el <b>${pct(totalOut / totalIn)}</b> de tus ingresos fijos (${money(totalIn)}). Lo ideal es que no superen el 50&nbsp;%.</p>` : ''}
    <div class="btn-row">
      <button class="btn primary" data-action="new-fixed">+ Nuevo fijo</button>
      <button class="btn primary" data-action="new-credit">+ Compra en cuotas</button>
    </div>
    ${pendingOut.length ? `<div class="btn-row"><button class="btn" data-action="pay-all">Marcar todos los fijos como pagados</button></div>` : ''}
    <p class="note">Toca “Pagar” para registrar el pago de ${esc(monthName(key))} como gasto. Toca el nombre para editar.</p>
  </section>`;
  html += `<h3 class="section-title">Tarjetas de crédito</h3>`;
  html += db.cards.length
    ? `<section class="card">${db.cards.map((c) => cardBlock(c, key)).join('')}
        <div class="btn-row"><button class="btn sm" data-action="new-card">+ Agregar tarjeta</button></div></section>`
    : `<section class="card"><p class="sub">Agrega tus tarjetas (Visa, Mastercard, CMR…) para anotar en qué gastas con cada una y, al pagarlas, saber exactamente qué estás pagando.</p>
        <div class="btn-row"><button class="btn" data-action="new-card">+ Agregar tarjeta</button></div></section>`;
  html += `<h3 class="section-title">Compras en cuotas</h3>`;
  html += active.length
    ? `<section class="card">${active.map((c) => creditBlock(c, key)).join('')}</section>`
    : `<section class="card"><p class="sub">Registra compras con tarjeta de crédito o préstamos en cuotas y lleva la cuenta de cuántas te quedan.</p>
        <div class="btn-row"><button class="btn" data-action="new-credit">+ Agregar compra en cuotas</button></div></section>`;
  if (finished.length) {
    html += `<h3 class="section-title">Cuotas terminadas</h3><section class="card" style="padding:4px 14px"><div class="list">
      ${finished.map((c) => `<button class="item" data-action="edit-credit" data-id="${esc(c.id)}"><span class="emoji">${(CREDIT_KINDS[c.kind] || CREDIT_KINDS.tarjeta).icon}</span>
        <span class="main"><div class="t1">${esc(c.name)}</div><div class="t2">${c.n} cuotas de ${money(c.cuota)} · terminó en ${esc(monthLabel(creditEnd(c)))}</div></span><span class="chev">›</span></button>`).join('')}
    </div></section>`;
  }
  html += `<h3 class="section-title">Gastos fijos</h3><section class="card" style="padding:4px 14px">
    ${outs.length ? `<div class="list">${outs.map(fixedRow).join('')}</div>` : `<p class="muted" style="padding:12px 0">Aún no tienes gastos fijos.</p>`}</section>`;
  html += `<h3 class="section-title">Ingresos fijos</h3><section class="card" style="padding:4px 14px">
    ${ins.length ? `<div class="list">${ins.map(fixedRow).join('')}</div>` : `<p class="muted" style="padding:12px 0">Agrega tu sueldo u otros ingresos que recibes cada mes.</p>`}</section>`;
  html += `<h3 class="section-title">Ahorro fijo</h3><section class="card" style="padding:4px 14px">
    ${savs.length ? `<div class="list">${savs.map(fixedRow).join('')}</div>` : `<p class="muted" style="padding:12px 0">¿Apartas un monto cada mes? Agrégalo con “+ Nuevo fijo” → Ahorro.</p>`}</section>`;
  if (inactive.length) {
    html += `<h3 class="section-title">Pausados</h3><section class="card" style="padding:4px 14px"><div class="list">
      ${inactive.map((f) => `<button class="item" data-action="edit-fixed" data-id="${esc(f.id)}"><span class="emoji">${esc(fixedEmoji(f))}</span>
        <span class="main"><div class="t1">${esc(f.name)}</div><div class="t2">Pausado</div></span><span class="amt muted">${money(f.amount)}</span></button>`).join('')}
    </div></section>`;
  }
  return html;
}

/* =========================================================
   Vista: Metas
   ========================================================= */
function goalBlock(g) {
  const saved = goalSaved(g);
  const r = g.target > 0 ? saved / g.target : 0;
  let plan = '';
  if (r >= 1) plan = '🎉 ¡Meta cumplida!';
  else if (g.deadline) {
    const now = currentMonth();
    const [y1, m1] = now.split('-').map(Number);
    const [y2, m2] = g.deadline.split('-').map(Number);
    const left = (y2 - y1) * 12 + (m2 - m1) + 1;
    plan = left > 0 ? `Ahorra ${money(Math.ceil((g.target - saved) / left))}/mes para lograrlo en ${esc(monthLabel(g.deadline))}` : `Fecha límite vencida (${esc(monthLabel(g.deadline))})`;
  }
  return `<button class="goal" data-action="edit-goal" data-id="${esc(g.id)}">
    <div class="row"><span class="emoji" aria-hidden="true">${esc(g.emoji || '🎯')}</span>
      <span class="main" style="flex:1;min-width:0"><div class="t1" style="font-weight:600">${esc(g.name)}</div>
      <div class="t2 num">${money(saved)} de ${money(g.target)}</div></span>
      <span class="num" style="font-weight:650">${pct(Math.min(r, 9.99))}</span></div>
    ${meter(r)}
    ${plan ? `<div class="small muted">${plan}</div>` : ''}
  </button>`;
}

function renderMetas() {
  const total = savedUntil('9999-12');
  const inGoals = totalInGoals();
  const thisMonth = monthStats(currentMonth()).ahorro;
  let html = `<section class="card hero">
    <div class="label">Total ahorrado a la fecha</div>
    <div class="value num">${money(total)}</div>
    <div class="meta"><span>Este mes: <b class="num">${money(thisMonth)}</b></span><span>En metas: <b class="num">${money(inGoals)}</b></span>
      <span>Sin meta: <b class="num">${money(total - inGoals)}</b></span></div>
    <div class="btn-row"><button class="btn primary" data-action="add-saving">+ Ahorrar</button><button class="btn" data-action="new-goal">+ Nueva meta</button></div>
    <p class="note">Cada ahorro que anotas se descuenta de tu saldo disponible y se suma aquí. Puedes asignarlo a una meta o dejarlo libre.</p>
  </section>`;
  const recent = db.transactions.filter((t) => t.type === 'ahorro').sort(byDateDesc).slice(0, 8);
  const recentHtml = recent.length ? `<h3 class="section-title">Últimos ahorros</h3><section class="card" style="padding:2px 14px"><div class="list">${recent.map(txItem).join('')}</div></section>` : '';
  if (!db.goals.length) {
    html += `<div class="card empty"><div class="big">🎯</div><p>Crea tu primera meta: fondo de emergencia, viaje, auto…</p>
      <div class="btn-row"><button class="btn primary" data-action="new-goal">+ Nueva meta</button></div></div>`;
    return html + recentHtml;
  }
  html += db.goals.map((g) => `<section class="card">${goalBlock(g)}
    <div class="btn-row"><button class="btn sm" data-action="contrib" data-id="${esc(g.id)}" data-sign="1">+ Aportar</button>
    <button class="btn sm" data-action="contrib" data-id="${esc(g.id)}" data-sign="-1">− Retirar</button></div></section>`).join('');
  return html + recentHtml;
}

/* =========================================================
   Vista: Ajustes
   ========================================================= */
function renderAjustes() {
  const s = db.settings;
  const catList = (type) => catsOfType(type).map((c) => `<button class="item" data-action="edit-cat" data-id="${esc(c.id)}">
      <span class="emoji">${esc(c.emoji)}</span>
      <span class="main"><div class="t1">${esc(c.name)}</div><div class="t2">${type === 'egreso' ? `${KINDS[c.kind] ? KINDS[c.kind].label : 'Variable'}${c.budget > 0 ? ` · Presupuesto ${money(c.budget)}` : ''}` : 'Ingreso'}</div></span>
      <span class="chev">›</span></button>`).join('');
  return `
  <h3 class="section-title">General</h3>
  <section class="card">
    <div class="field"><label for="setName">Tu nombre</label><input id="setName" class="input" data-setting="name" value="${esc(s.name)}" placeholder="Opcional" autocomplete="given-name"></div>
    <div class="field"><label for="setCur">Moneda</label><select id="setCur" class="select" data-setting="currency">
      ${Object.entries(CURRENCIES).map(([k, v]) => `<option value="${k}" ${k === s.currency ? 'selected' : ''}>${k} — ${v.name}</option>`).join('')}</select></div>
    <div class="field"><label for="setInitial">Saldo inicial (dinero que tenías al empezar)</label>
      <input id="setInitial" class="input num" inputmode="decimal" data-setting="initialBalance" value="${esc(amountStr(s.initialBalance))}" placeholder="0"></div>
    <div class="field"><label for="setGoal">Meta de ahorro mensual (% de tus ingresos)</label>
      <input id="setGoal" class="input" type="number" inputmode="numeric" min="0" max="100" data-setting="savingsGoalPct" value="${esc(s.savingsGoalPct)}"></div>
    <div class="field" style="margin-bottom:0"><span class="lbl">Apariencia</span>
      <div class="seg">${[['auto', 'Automática'], ['light', 'Clara'], ['dark', 'Oscura']].map(([k, l]) => `<button class="${s.theme === k ? 'on' : ''}" data-action="theme" data-v="${k}">${l}</button>`).join('')}</div></div>
  </section>

  <h3 class="section-title">Tarjetas de crédito</h3>
  <section class="card settings-list" style="padding:4px 14px">
    ${db.cards.length ? `<div class="list">${db.cards.map((c) => `<button class="item" data-action="edit-card" data-id="${esc(c.id)}"><span class="emoji">💳</span>
      <span class="main"><div class="t1">${esc(c.name)}</div><div class="t2">Por pagar ${money(Math.max(0, cardDebt(c)))}${c.dueDay ? ` · se paga el día ${c.dueDay}` : ''}</div></span><span class="chev">›</span></button>`).join('')}</div>`
      : '<p class="muted" style="padding:12px 0">Aún no agregas tarjetas.</p>'}
  </section>
  <div class="btn-row"><button class="btn block" data-action="new-card">+ Agregar tarjeta</button></div>

  <h3 class="section-title">Categorías de gasto y presupuestos</h3>
  <section class="card settings-list" style="padding:4px 14px"><div class="list">${catList('egreso')}</div></section>
  <h3 class="section-title">Categorías de ingreso</h3>
  <section class="card settings-list" style="padding:4px 14px"><div class="list">${catList('ingreso')}</div></section>
  <div class="btn-row"><button class="btn block" data-action="new-cat">+ Nueva categoría</button></div>

  <h3 class="section-title">Bloqueo de la app</h3>
  <section class="card" id="lockCard">${renderLockCard()}</section>

  <h3 class="section-title">Copia automática en Google Drive</h3>
  <section class="card" id="cloudCard">${renderCloudCard()}</section>

  <h3 class="section-title">Respaldo en iCloud / Archivos</h3>
  <section class="card">
    <p class="sub">Guarda un archivo de respaldo y elige “Guardar en Archivos” → iCloud Drive. Sirve para recuperar tus datos si borras la app o cambias de iPhone.</p>
    <p class="small muted" style="margin-top:6px">Último respaldo: <b>${db.settings.lastBackup ? esc(fmtDateTime(db.settings.lastBackup)) : 'nunca'}</b></p>
    <div class="btn-row"><button class="btn" data-action="export-json">⬆︎ Exportar respaldo</button><button class="btn" data-action="import-json">⬇︎ Importar</button></div>
    <div class="btn-row"><button class="btn" data-action="export-csv">Exportar a Excel (CSV)</button></div>
  </section>

  <h3 class="section-title">Instalar en tu iPhone</h3>
  <section class="card">
    <ol class="steps"><li>Abre esta página en <b>Safari</b>.</li><li>Toca el botón <b>Compartir</b> (cuadrado con flecha).</li>
    <li>Elige <b>“Agregar a pantalla de inicio”</b>.</li><li>Abre “Finanzas” desde tu pantalla de inicio: funciona sin internet.</li></ol>
  </section>

  <h3 class="section-title">Zona de datos</h3>
  <section class="card">
    <div class="btn-row" style="margin-top:0"><button class="btn" data-action="sample">Cargar datos de ejemplo</button></div>
    <div class="btn-row"><button class="btn danger" data-action="reset">Borrar todos los datos</button></div>
  </section>
  <p class="note" style="text-align:center;margin:16px 0">Mis Finanzas · v2.0 · Sin cuentas, sin anuncios, sin servidores.</p>`;
}

/* =========================================================
   Hojas (formularios)
   ========================================================= */
const sheet = $('#sheet');
const backdrop = $('#backdrop');

function openSheet(html) {
  sheet.innerHTML = `<div class="grabber"></div>${html}`;
  sheet.hidden = false;
  backdrop.hidden = false;
  document.body.style.overflow = 'hidden';
}
function closeSheet() {
  sheet.hidden = true;
  backdrop.hidden = true;
  sheet.innerHTML = '';
  sheetCtx = null;
  document.body.style.overflow = '';
}
function sheetHead(title, saveAction, saveLabel = 'Guardar') {
  return `<div class="sheet-head"><button class="link" data-action="close-sheet">Cancelar</button><h2>${esc(title)}</h2>
    ${saveAction ? `<button class="link strong" data-action="${saveAction}">${esc(saveLabel)}</button>` : '<span style="width:60px"></span>'}</div>`;
}
const val = (id) => { const el = document.getElementById(id); return el ? el.value : ''; };
const amountStr = (n) => (n ? String(n) : '');

/* ---------- Forma de pago ---------- */
function payWithChips(selected, action, label) {
  return `<div class="field"><span class="lbl">${esc(label)}</span><div class="chips" style="flex-wrap:wrap">
    <button class="chip ${!selected ? 'on' : ''}" data-action="${action}" data-id="">💵 Efectivo / débito</button>
    ${db.cards.map((c) => `<button class="chip ${selected === c.id ? 'on' : ''}" data-action="${action}" data-id="${esc(c.id)}">💳 ${esc(c.name)}</button>`).join('')}
    <button class="chip" data-action="new-card" data-from="${action}">＋ Tarjeta</button>
  </div>${selected ? `<div class="note" style="margin-top:2px">${action === 'fx-card' ? 'Se cargará sola a la tarjeta cada mes el día indicado.' : 'Se suma a lo que debes en la tarjeta. Se descuenta de tu saldo cuando pagas la tarjeta.'}</div>` : ''}</div>`;
}

/* ---------- Movimiento ---------- */
function openTxSheet(opts = {}) {
  const existing = opts.id ? db.transactions.find((t) => t.id === opts.id) : null;
  const type = existing ? existing.type : opts.type || 'egreso';
  const firstCat = type === 'ahorro' ? null : catsOfType(type)[0];
  const categoryId = type === 'ahorro' ? '' : existing ? existing.categoryId : opts.categoryId || (firstCat ? firstCat.id : '');
  sheetCtx = {
    kind: 'tx',
    id: existing ? existing.id : null,
    type,
    categoryId,
    expKind: existing ? existing.kind || 'variable' : opts.kind || catById(categoryId).kind || 'variable',
    amount: existing ? amountStr(existing.amount) : '',
    date: existing ? existing.date : defaultDateForMonth(),
    note: existing ? existing.note || '' : '',
    repeat: false,
    fixedId: existing ? existing.fixedId || null : null,
    creditId: existing ? existing.creditId || null : null,
    cardId: existing ? existing.cardId || '' : opts.cardId || '',
    goalId: existing ? existing.goalId || '' : opts.goalId || '',
    withdraw: existing ? !!existing.withdraw : !!opts.withdraw,
    opening: existing ? !!existing.opening : false,
  };
  drawTxSheet(true);
}

function defaultDateForMonth() {
  return ui.month === currentMonth() ? todayISO() : `${ui.month}-${pad(Math.min(new Date().getDate(), daysInMonth(ui.month)))}`;
}

function syncTxDraft() {
  if (!sheetCtx || sheetCtx.kind !== 'tx') return;
  sheetCtx.amount = val('txAmount');
  sheetCtx.date = val('txDate') || sheetCtx.date;
  sheetCtx.note = val('txNote');
  const rep = document.getElementById('txRepeat');
  sheetCtx.repeat = rep ? rep.checked : false;
  const op = document.getElementById('txOpening');
  if (op) sheetCtx.opening = op.checked;
}

function drawTxSheet(focus) {
  const d = sheetCtx;
  const isOut = d.type === 'egreso';
  const isSav = d.type === 'ahorro';
  const cats = isSav ? [] : catsOfType(d.type);
  const typeWord = isSav ? 'ahorros' : isOut ? 'gastos' : 'ingresos';
  const canRepeat = !d.id && !d.fixedId && !(isSav && (d.withdraw || d.opening));
  sheet.innerHTML = `<div class="grabber"></div>
    ${sheetHead(d.id ? 'Editar movimiento' : 'Nuevo movimiento', 'save-tx')}
    <div class="seg" style="margin-bottom:14px">
      <button class="${isOut ? 'on' : ''}" data-action="tx-type" data-v="egreso">Gasto</button>
      <button class="${d.type === 'ingreso' ? 'on' : ''}" data-action="tx-type" data-v="ingreso">Ingreso</button>
      <button class="${isSav ? 'on' : ''}" data-action="tx-type" data-v="ahorro">🐷 Ahorro</button>
    </div>
    <div class="field"><input id="txAmount" class="input amount num" inputmode="decimal" placeholder="0" value="${esc(d.amount)}" aria-label="Monto" autocomplete="off"></div>
    ${isSav ? `
    <div class="field"><div class="seg">
      <button class="${!d.withdraw ? 'on' : ''}" data-action="tx-withdraw" data-v="0">Aportar</button>
      <button class="${d.withdraw ? 'on' : ''}" data-action="tx-withdraw" data-v="1">Retirar</button>
    </div><div class="note" style="margin-top:2px">${d.withdraw ? 'Sacas dinero de tus ahorros: vuelve a tu saldo disponible.' : 'Apartas dinero de tu saldo disponible y lo sumas a tus ahorros.'}</div></div>
    <div class="field"><span class="lbl">¿Para qué meta?</span><div class="chips" style="flex-wrap:wrap">
      <button class="chip ${!d.goalId ? 'on' : ''}" data-action="tx-goal" data-id="">🐷 Sin meta</button>
      ${db.goals.map((g) => `<button class="chip ${d.goalId === g.id ? 'on' : ''}" data-action="tx-goal" data-id="${esc(g.id)}">${esc(g.emoji || '🎯')} ${esc(g.name)}</button>`).join('')}
    </div></div>
    ${!d.withdraw ? `<div class="switch-row"><span><b>Ya lo tenía ahorrado</b><br><span class="small muted">No descuenta de tu saldo ni cuenta como ahorro del mes; solo suma al total ahorrado.</span></span>
      <label class="switch"><input type="checkbox" id="txOpening" ${d.opening ? 'checked' : ''}><span></span></label></div>` : ''}`
    : `${isOut ? `<div class="field"><span class="lbl">Tipo de gasto</span><div class="seg">
      ${KIND_ORDER.map((k) => `<button class="${d.expKind === k ? 'on' : ''}" data-action="tx-kind" data-v="${k}">${k === 'hormiga' ? '🐜 ' : ''}${KINDS[k].label}</button>`).join('')}
    </div><div class="note" style="margin-top:2px">${KINDS[d.expKind].hint}</div></div>
    ${payWithChips(d.cardId, 'tx-card', 'Pagado con')}` : ''}
    <div class="field"><span class="lbl">Categoría</span><div class="cat-grid">
      ${cats.map((c) => `<button class="cat-opt ${c.id === d.categoryId ? 'on' : ''}" data-action="tx-cat" data-id="${esc(c.id)}"><span class="e">${esc(c.emoji)}</span>${esc(c.name)}</button>`).join('')}
      <button class="cat-opt" data-action="new-cat" data-type="${d.type}"><span class="e">＋</span>Nueva</button>
    </div></div>`}
    <div class="field-row">
      <div class="field"><label for="txDate">Fecha</label><input id="txDate" class="input" type="date" value="${esc(d.date)}"></div>
      <div class="field"><label for="txNote">Nota</label><input id="txNote" class="input" value="${esc(d.note)}" placeholder="Opcional" enterkeyhint="done"></div>
    </div>
    ${canRepeat ? `<div class="switch-row"><span><b>Repetir cada mes</b><br><span class="small muted">Lo agrega a tus ${typeWord} fijos</span></span>
      <label class="switch"><input type="checkbox" id="txRepeat" ${d.repeat ? 'checked' : ''}><span></span></label></div>` : ''}
    ${d.fixedId ? `<p class="note">🔁 Movimiento generado desde un fijo mensual.</p>` : ''}
    ${d.creditId ? `<p class="note">💳 Pago de una compra en cuotas. Si lo eliminas, la cuota vuelve a quedar pendiente.</p>` : ''}
    <div class="btn-row"><button class="btn primary" data-action="save-tx">Guardar</button></div>
    ${isOut && !d.id ? `<div class="btn-row"><button class="btn" data-action="new-credit-from-tx">💳 ¿Fue en cuotas? Regístralo como compra en cuotas</button></div>` : ''}
    ${d.id ? `<div class="btn-row"><button class="btn" data-action="dup-tx">Duplicar</button><button class="btn danger" data-action="del-tx">Eliminar</button></div>` : ''}`;
  sheet.hidden = false;
  backdrop.hidden = false;
  document.body.style.overflow = 'hidden';
  if (focus && !d.id) setTimeout(() => { const a = $('#txAmount'); if (a) a.focus(); }, 60);
}

function saveTx() {
  syncTxDraft();
  const d = sheetCtx;
  const amount = parseAmount(d.amount);
  if (!(amount > 0)) { toast('Ingresa un monto válido'); $('#txAmount').focus(); return; }
  const isSav = d.type === 'ahorro';
  if (!isSav && !d.categoryId) { toast('Elige una categoría'); return; }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date)) { toast('Fecha inválida'); return; }
  const data = {
    type: d.type, amount, date: d.date, note: d.note.trim(),
    categoryId: isSav ? undefined : d.categoryId,
    kind: d.type === 'egreso' ? d.expKind : undefined,
    cardId: d.type === 'egreso' && d.cardId ? d.cardId : undefined,
    goalId: isSav && d.goalId ? d.goalId : undefined,
    withdraw: isSav && d.withdraw ? true : undefined,
    opening: isSav && !d.withdraw && d.opening ? true : undefined,
  };
  let t;
  if (d.id) {
    t = db.transactions.find((x) => x.id === d.id);
    Object.assign(t, data);
  } else {
    t = { id: uid(), created: Date.now(), ...data };
    if (d.repeat && !data.withdraw && !data.opening) {
      const g = goalById(d.goalId);
      const name = d.note.trim() || (isSav ? (g ? `Ahorro ${g.name}` : 'Ahorro mensual') : catById(d.categoryId).name);
      const f = { id: uid(), name, type: d.type, amount, categoryId: data.categoryId || '', goalId: data.goalId, cardId: data.cardId, day: parseISO(d.date).getDate(), active: true };
      db.fixed.push(f);
      t.fixedId = f.id;
      if (d.type === 'egreso') t.kind = 'fijo';
    }
    db.transactions.push(t);
  }
  Object.keys(t).forEach((k) => t[k] === undefined && delete t[k]);
  save();
  closeSheet();
  ui.month = d.date.slice(0, 7);
  render();
  const g = isSav ? goalById(d.goalId) : null;
  if (g && !d.withdraw && goalSaved(g) >= g.target) toast(`🎉 ¡Cumpliste la meta ${g.name}!`);
  else toast(d.id ? 'Movimiento actualizado' : isSav ? (d.withdraw ? 'Retiro registrado' : 'Ahorro guardado 🐷') : d.type === 'ingreso' ? 'Ingreso guardado' : 'Gasto guardado');
}

/* ---------- Gasto/ingreso fijo ---------- */
function openFixedSheet(id) {
  const f = id ? db.fixed.find((x) => x.id === id) : null;
  const type = f ? f.type : 'egreso';
  const fixedCat = catsOfType(type).find((c) => c.kind === 'fijo') || catsOfType(type)[0];
  sheetCtx = {
    kind: 'fixed', id: f ? f.id : null, type, goalId: f ? f.goalId || '' : '', cardId: f ? f.cardId || '' : '',
    categoryId: f ? f.categoryId : fixedCat ? fixedCat.id : '',
    name: f ? f.name : '', amount: f ? amountStr(f.amount) : '', day: f ? f.day : 1,
    active: f ? f.active !== false : true,
  };
  drawFixedSheet();
}
function syncFixedDraft() {
  const d = sheetCtx;
  d.name = val('fxName'); d.amount = val('fxAmount'); d.day = val('fxDay');
  const a = document.getElementById('fxActive'); if (a) d.active = a.checked;
}
function drawFixedSheet() {
  const d = sheetCtx;
  const isOut = d.type === 'egreso';
  const isSav = d.type === 'ahorro';
  openSheet(`${sheetHead(d.id ? 'Editar fijo' : 'Nuevo fijo', 'save-fixed')}
    <div class="seg" style="margin-bottom:14px">
      <button class="${isOut ? 'on' : ''}" data-action="fx-type" data-v="egreso">Gasto</button>
      <button class="${d.type === 'ingreso' ? 'on' : ''}" data-action="fx-type" data-v="ingreso">Ingreso</button>
      <button class="${isSav ? 'on' : ''}" data-action="fx-type" data-v="ahorro">🐷 Ahorro</button>
    </div>
    <div class="field"><label for="fxName">Nombre</label><input id="fxName" class="input" value="${esc(d.name)}" placeholder="${isSav ? 'Ej: Ahorro mensual' : isOut ? 'Ej: Arriendo, Luz, Netflix' : 'Ej: Sueldo'}"></div>
    <div class="field-row">
      <div class="field"><label for="fxAmount">Monto mensual</label><input id="fxAmount" class="input num" inputmode="decimal" value="${esc(d.amount)}" placeholder="0"></div>
      <div class="field"><label for="fxDay">Día del mes</label><input id="fxDay" class="input" type="number" inputmode="numeric" min="1" max="31" value="${esc(d.day)}"></div>
    </div>
    ${isSav ? `<div class="field"><span class="lbl">¿Para qué meta?</span><div class="chips" style="flex-wrap:wrap">
      <button class="chip ${!d.goalId ? 'on' : ''}" data-action="fx-goal" data-id="">🐷 Sin meta</button>
      ${db.goals.map((g) => `<button class="chip ${d.goalId === g.id ? 'on' : ''}" data-action="fx-goal" data-id="${esc(g.id)}">${esc(g.emoji || '🎯')} ${esc(g.name)}</button>`).join('')}
    </div></div>` : `<div class="field"><span class="lbl">Categoría</span><div class="cat-grid">
      ${catsOfType(d.type).map((c) => `<button class="cat-opt ${c.id === d.categoryId ? 'on' : ''}" data-action="fx-cat" data-id="${esc(c.id)}"><span class="e">${esc(c.emoji)}</span>${esc(c.name)}</button>`).join('')}
    </div></div>`}
    ${isOut ? payWithChips(d.cardId, 'fx-card', 'Se paga con') : ''}
    ${d.id ? `<div class="switch-row"><span><b>Activo</b><br><span class="small muted">Desactívalo para pausarlo sin borrarlo</span></span>
      <label class="switch"><input type="checkbox" id="fxActive" ${d.active ? 'checked' : ''}><span></span></label></div>` : ''}
    <div class="btn-row"><button class="btn primary" data-action="save-fixed">Guardar</button></div>
    ${d.id ? `<div class="btn-row"><button class="btn danger" data-action="del-fixed">Eliminar</button></div>
      <p class="note">Cambiar el monto no modifica los pagos ya registrados. Eliminarlo tampoco borra los movimientos pasados.</p>` : ''}`);
}
function saveFixed() {
  syncFixedDraft();
  const d = sheetCtx;
  const amount = parseAmount(d.amount);
  if (!d.name.trim()) { toast('Escribe un nombre'); return; }
  if (!(amount > 0)) { toast('Ingresa un monto válido'); return; }
  const day = Math.min(31, Math.max(1, parseInt(d.day, 10) || 1));
  const isSav = d.type === 'ahorro';
  const data = {
    name: d.name.trim(), type: d.type, amount, categoryId: isSav ? '' : d.categoryId, goalId: isSav && d.goalId ? d.goalId : undefined,
    cardId: d.type === 'egreso' && d.cardId ? d.cardId : undefined, day, active: d.active,
  };
  let f;
  if (d.id) { f = db.fixed.find((x) => x.id === d.id); Object.assign(f, data); }
  else { f = { id: uid(), ...data }; db.fixed.push(f); }
  Object.keys(f).forEach((k) => f[k] === undefined && delete f[k]);
  save(); closeSheet(); autoChargeCards(); render();
  toast('Guardado');
}
function toggleFixed(id, key = ui.month) {
  const f = db.fixed.find((x) => x.id === id);
  if (!f) return;
  const tx = db.transactions.find((t) => t.fixedId === id && t.date.startsWith(key));
  if (tx) {
    db.transactions = db.transactions.filter((t) => t !== tx);
    if (f.cardId && key === currentMonth()) f.skip = key; // no volver a cargarlo solo este mes
  } else {
    if (f.skip === key) delete f.skip;
    const t = {
      id: uid(), created: Date.now(), type: f.type, amount: f.amount,
      date: `${key}-${pad(Math.min(f.day || 1, daysInMonth(key)))}`, note: f.name, fixedId: f.id,
    };
    if (f.type === 'ahorro') { if (f.goalId) t.goalId = f.goalId; }
    else { t.categoryId = f.categoryId; if (f.type === 'egreso') { t.kind = 'fijo'; if (f.cardId) t.cardId = f.cardId; } }
    db.transactions.push(t);
  }
  save(); render();
  toast(tx ? 'Marcado como pendiente' : f.type === 'ahorro' ? `🐷 ${f.name} ahorrado` : f.type === 'ingreso' ? `✓ ${f.name} recibido` : `✓ ${f.name} pagado`);
}

/* ---------- Metas ---------- */
const GOAL_EMOJIS = ['🎯', '🛟', '✈️', '🚗', '🏠', '💻', '🎓', '💍', '🏖️', '📱', '👶', '🐶'];
function openGoalSheet(id) {
  const g = id ? db.goals.find((x) => x.id === id) : null;
  sheetCtx = { kind: 'goal', id: g ? g.id : null, emoji: g ? g.emoji || '🎯' : '🎯' };
  const contribs = g ? goalTxs(g).sort(byDateDesc) : [];
  openSheet(`${sheetHead(g ? 'Editar meta' : 'Nueva meta', 'save-goal')}
    <div class="field"><span class="lbl">Ícono</span><div class="chips" id="goalEmojis">
      ${GOAL_EMOJIS.map((e) => `<button class="chip ${e === sheetCtx.emoji ? 'on' : ''}" data-action="goal-emoji" data-v="${e}">${e}</button>`).join('')}</div></div>
    <div class="field"><label for="gName">Nombre</label><input id="gName" class="input" value="${esc(g ? g.name : '')}" placeholder="Ej: Fondo de emergencia"></div>
    <div class="field-row">
      <div class="field"><label for="gTarget">Monto objetivo</label><input id="gTarget" class="input num" inputmode="decimal" value="${esc(g ? amountStr(g.target) : '')}" placeholder="0"></div>
      <div class="field"><label for="gDeadline">Fecha límite</label><input id="gDeadline" class="input" type="month" value="${esc(g ? g.deadline || '' : '')}"></div>
    </div>
    ${!g ? `<div class="field"><label for="gInitial">¿Cuánto llevas ahorrado para esta meta? (opcional)</label><input id="gInitial" class="input num" inputmode="decimal" placeholder="0"></div>` : ''}
    <div class="btn-row"><button class="btn primary" data-action="save-goal">Guardar</button></div>
    ${g ? `<div class="btn-row"><button class="btn" data-action="contrib" data-id="${esc(g.id)}" data-sign="1">+ Aportar</button><button class="btn" data-action="contrib" data-id="${esc(g.id)}" data-sign="-1">− Retirar</button></div>
      <h3 class="section-title">Historial (${contribs.length})</h3>
      ${contribs.length ? `<div class="list">${contribs.map(txItem).join('')}</div>` : '<p class="muted small">Sin aportes aún.</p>'}
      <div class="btn-row"><button class="btn danger" data-action="del-goal">Eliminar meta</button></div>` : ''}`);
}
function saveGoal() {
  const name = val('gName').trim();
  const target = parseAmount(val('gTarget'));
  if (!name) { toast('Escribe un nombre'); return; }
  if (!(target > 0)) { toast('Ingresa un monto objetivo'); return; }
  const data = { name, target, deadline: val('gDeadline'), emoji: sheetCtx.emoji };
  if (sheetCtx.id) Object.assign(db.goals.find((g) => g.id === sheetCtx.id), data);
  else {
    const g = { id: uid(), ...data };
    const init = parseAmount(val('gInitial'));
    if (init > 0) db.transactions.push({ id: uid(), created: Date.now(), type: 'ahorro', amount: init, opening: true, goalId: g.id, date: todayISO(), note: 'Ahorro previo' });
    db.goals.push(g);
  }
  save(); closeSheet(); render(); toast('Meta guardada');
}
/* ---------- Saldo inicial ---------- */
function openInitialSheet() {
  sheetCtx = { kind: 'initial' };
  openSheet(`${sheetHead('Saldo inicial', 'save-initial')}
    <p class="sub" style="margin-bottom:12px">¿Cuánto dinero disponible tenías (en tu cuenta o efectivo) cuando empezaste a usar la app? Se suma a tu saldo disponible.</p>
    <div class="field"><input id="ibAmount" class="input amount num" inputmode="decimal" placeholder="0" value="${esc(amountStr(db.settings.initialBalance))}" aria-label="Saldo inicial"></div>
    <p class="note">Si además ya tenías ahorros, regístralos con “+ Ahorrar” activando “Ya lo tenía ahorrado”.</p>
    <div class="btn-row"><button class="btn primary" data-action="save-initial">Guardar</button></div>`);
  setTimeout(() => { const a = $('#ibAmount'); if (a) a.focus(); }, 60);
}

/* ---------- Compras en cuotas ---------- */
function openCreditSheet(id, preset = {}) {
  const c = id ? db.credits.find((x) => x.id === id) : null;
  const defCat = db.categories.find((x) => x.id === 'c-creditos') || catsOfType('egreso')[0];
  sheetCtx = {
    kind: 'credit', id: c ? c.id : null, ckind: c ? c.kind : 'tarjeta', withInterest: c ? c.rate > 0 : false, manual: c ? !!c.cuotaManual : false,
    lender: c ? c.lender || '' : '', cardId: c ? c.cardId || '' : preset.cardId || '',
    firstAuto: !c, // mientras el usuario no elija el mes, se ajusta según tarjeta o préstamo
  };
  drawCreditSheet(c ? { ...c, total: amountStr(c.total), cuota: amountStr(c.cuota), rate: c.rate ? fmtRate(c.rate) : '' } : {
    name: preset.name || '', lender: '', total: preset.total || '', n: '', rate: '', cuota: '', firstMonth: defaultFirstMonth('tarjeta'),
    day: Math.min(new Date().getDate(), 28), paidBefore: 0, categoryId: preset.categoryId || (defCat ? defCat.id : ''), note: '',
  });
}
// Con tarjeta, la cuota 1 normalmente se cobra el mes siguiente a la compra
const defaultFirstMonth = (kind) => (kind === 'tarjeta' ? addMonths(ui.month, 1) : ui.month);
function readCreditForm() {
  return {
    name: val('crName'), lender: document.getElementById('crLender') ? val('crLender') : (sheetCtx && sheetCtx.lender) || '',
    cardId: document.getElementById('crCard') ? val('crCard').replace('__new', '') : (sheetCtx && sheetCtx.cardId) || '', total: val('crTotal'), n: val('crN'), rate: val('crRate'),
    cuota: val('crCuota'), firstMonth: val('crFirst'), day: val('crDay'), paidBefore: val('crPaid'),
    categoryId: val('crCat'), note: val('crNote'),
  };
}
function drawCreditSheet(v) {
  const d = sheetCtx;
  const isCard = d.ckind === 'tarjeta';
  const c = d.id ? db.credits.find((x) => x.id === d.id) : null;
  const showRate = !isCard || d.withInterest;
  openSheet(`${sheetHead(c ? 'Editar compra en cuotas' : 'Nueva compra en cuotas', 'save-credit')}
    <div data-credit>
    <div class="seg" style="margin-bottom:14px">
      <button class="${isCard ? 'on' : ''}" data-action="cr-kind" data-v="tarjeta">💳 Tarjeta de crédito</button>
      <button class="${!isCard ? 'on' : ''}" data-action="cr-kind" data-v="prestamo">🏦 Préstamo</button>
    </div>
    <div class="field"><label for="crName">${isCard ? '¿Qué compraste?' : '¿Para qué es el préstamo?'}</label>
      <input id="crName" class="input" value="${esc(v.name)}" placeholder="${isCard ? 'Ej: MacBook, cama, celular' : 'Ej: Auto, estudios, deudas'}"></div>
    ${isCard ? `<div class="field"><label for="crCard">¿Con qué tarjeta?</label><select id="crCard" class="select">
      <option value="">Sin especificar</option>
      ${db.cards.map((c) => `<option value="${esc(c.id)}" ${v.cardId === c.id ? 'selected' : ''}>💳 ${esc(c.name)}</option>`).join('')}
      <option value="__new">＋ Agregar tarjeta…</option></select>
      <div class="note" style="margin-top:2px">${v.cardId ? 'Cada cuota se cargará sola a esta tarjeta el día de pago.' : 'Elige la tarjeta para que cada cuota se sume a lo que debes en ella.'}</div></div>`
    : `<div class="field"><label for="crLender">Banco o financiera <span class="muted">(opcional)</span></label>
      <input id="crLender" class="input" value="${esc(v.lender)}" placeholder="Ej: BancoEstado"></div>`}
    <div class="field-row">
      <div class="field"><label for="crTotal">${isCard ? 'Precio de la compra' : 'Monto del préstamo'}</label><input id="crTotal" class="input num" inputmode="decimal" value="${esc(v.total)}" placeholder="0"></div>
      <div class="field"><label for="crN">N° de cuotas</label><input id="crN" class="input num" type="number" inputmode="numeric" min="1" max="360" value="${esc(v.n)}" placeholder="Ej: 12"></div>
    </div>
    ${isCard ? `<div class="field"><span class="lbl">Interés</span><div class="seg">
      <button class="${!d.withInterest ? 'on' : ''}" data-action="cr-int" data-v="0">Sin interés</button>
      <button class="${d.withInterest ? 'on' : ''}" data-action="cr-int" data-v="1">Con interés</button></div></div>` : ''}
    ${showRate ? `<div class="field"><label for="crRate">Tasa de interés mensual (%)</label>
      <input id="crRate" class="input num" inputmode="decimal" value="${esc(v.rate)}" placeholder="${isCard ? 'Ej: 2,5' : 'Ej: 1,2 (0 si no la sabes)'}">
      <div class="note" style="margin-top:2px">Aparece en tu estado de cuenta o simulación como “tasa mensual”.</div></div>` : ''}
    <div class="field"><label for="crCuota">Valor de cada cuota</label>
      <input id="crCuota" class="input num" inputmode="decimal" value="${esc(v.cuota)}" placeholder="Se calcula solo">
      <div class="note" id="crSummary" style="margin-top:2px"></div></div>
    <div class="field-row">
      <div class="field"><label for="crFirst">Mes de la cuota 1</label><input id="crFirst" class="input" type="month" value="${esc(v.firstMonth)}"></div>
      <div class="field"><label for="crDay">Día de pago</label><input id="crDay" class="input" type="number" inputmode="numeric" min="1" max="31" value="${esc(v.day)}"></div>
    </div>
    <div class="note" id="crSched" style="margin:-8px 0 14px"></div>
    <div class="field"><label for="crPaid">Cuotas que ya pagaste antes de anotarla aquí</label>
      <input id="crPaid" class="input num" type="number" inputmode="numeric" min="0" value="${esc(v.paidBefore || 0)}"></div>
    <div class="field"><label for="crCat">Categoría del gasto</label><select id="crCat" class="select">
      ${catsOfType('egreso').map((x) => `<option value="${esc(x.id)}" ${x.id === v.categoryId ? 'selected' : ''}>${esc(x.emoji)} ${esc(x.name)}</option>`).join('')}</select></div>
    <div class="field"><label for="crNote">Nota <span class="muted">(opcional)</span></label><input id="crNote" class="input" value="${esc(v.note)}" placeholder="Ej: para la casa"></div>
    </div>
    <div class="btn-row"><button class="btn primary" data-action="save-credit">Guardar</button></div>
    ${c ? `<div class="btn-row">
      ${creditLeft(c) > 0 ? '<button class="btn" data-action="credit-pay-next">Pagar siguiente cuota</button>' : ''}
      ${creditTxs(c).length ? '<button class="btn" data-action="credit-undo-last">Deshacer último pago</button>' : ''}</div>
      <div class="btn-row"><button class="btn danger" data-action="del-credit">Eliminar</button></div>
      <p class="note">Pagadas: ${creditPaid(c)} de ${c.n}. Eliminarla no borra los pagos ya registrados como gastos.</p>`
    : '<p class="note">Cada cuota que pagues se registra como gasto del mes en la categoría elegida.</p>'}`);
  recalcCredit();
}
function creditNumbers() {
  const isCard = sheetCtx.ckind === 'tarjeta';
  const total = parseAmount(val('crTotal'));
  const n = parseInt(val('crN'), 10);
  const rate = isCard && !sheetCtx.withInterest ? 0 : (parseAmount(val('crRate')) || 0);
  return { total, n, rate };
}
function recalcCredit(srcId) {
  if (!sheetCtx || sheetCtx.kind !== 'credit') return;
  const cuotaEl = $('#crCuota');
  if (srcId === 'crCuota') sheetCtx.manual = !!cuotaEl.value.trim();
  const { total, n, rate } = creditNumbers();
  if (!sheetCtx.manual) {
    const c = cuotaCalc(total, n, rate);
    cuotaEl.value = c ? String(c) : '';
  }
  if (srcId === 'crFirst') sheetCtx.firstAuto = false;
  const sched = $('#crSched');
  const first = val('crFirst');
  if (sched) {
    if (!/^\d{4}-\d{2}$/.test(first)) sched.textContent = 'Elige el mes en que te cobran la cuota 1.';
    else {
      const isCard = sheetCtx.ckind === 'tarjeta';
      const where = isCard && val('crCard') && val('crCard') !== '__new' ? 'se carga a la tarjeta' : 'se paga';
      sched.innerHTML = `La cuota 1 ${where} en <b>${esc(monthLabel(first))}</b>${n > 1 ? ` y la última (${n}) en <b>${esc(monthLabel(addMonths(first, n - 1)))}</b>` : ''}.${isCard ? ' Si compraste este mes, normalmente es el mes siguiente.' : ''}`;
    }
  }
  const cuota = parseAmount(cuotaEl.value);
  const sum = $('#crSummary');
  if (!sum) return;
  if (cuota > 0 && n > 0) {
    const pay = cuota * n;
    const interest = total > 0 ? pay - total : 0;
    sum.innerHTML = `Total a pagar: <b>${money(pay)}</b>${interest > 0.5 ? ` · Intereses: <b>${money(interest)}</b>` : total > 0 ? ' · Sin intereses' : ''}${sheetCtx.manual ? ' · <button class="link inline" data-action="cr-auto">Calcular automáticamente</button>' : ''}`;
  } else sum.textContent = 'Ingresa el monto y el número de cuotas (o el valor de la cuota).';
}
function saveCredit() {
  const v = readCreditForm();
  const d = sheetCtx;
  const name = v.name.trim();
  if (!name) { toast('Escribe qué compraste'); return; }
  const n = parseInt(v.n, 10);
  if (!(n >= 1 && n <= 360)) { toast('Ingresa el número de cuotas'); return; }
  const { rate } = creditNumbers();
  let total = parseAmount(v.total);
  let cuota = parseAmount(v.cuota);
  if (!(cuota > 0)) cuota = cuotaCalc(total, n, rate);
  if (!(total > 0) && cuota > 0) total = roundMoney(cuota * n);
  if (!(cuota > 0)) { toast('Ingresa el monto o el valor de la cuota'); return; }
  const data = {
    kind: d.ckind, name, lender: (d.ckind === 'tarjeta' && cardById(v.cardId) ? cardById(v.cardId).name : v.lender).trim(),
    cardId: d.ckind === 'tarjeta' && v.cardId ? v.cardId : undefined, total, n, rate, cuota, cuotaManual: d.manual,
    firstMonth: /^\d{4}-\d{2}$/.test(v.firstMonth) ? v.firstMonth : ui.month,
    day: Math.min(31, Math.max(1, parseInt(v.day, 10) || 1)),
    paidBefore: Math.min(n, Math.max(0, parseInt(v.paidBefore, 10) || 0)),
    categoryId: v.categoryId, note: v.note.trim(),
  };
  let cr;
  let removed = 0;
  if (d.id) {
    cr = db.credits.find((c) => c.id === d.id);
    const oldFirst = cr.firstMonth;
    Object.assign(cr, data);
    if (cr.firstMonth > oldFirst) {
      // La cuota 1 se movió a un mes posterior: quitar las cuotas registradas antes de ese mes
      const before = db.transactions.length;
      db.transactions = db.transactions.filter((t) => !(t.creditId === cr.id && t.date.slice(0, 7) < cr.firstMonth));
      removed = before - db.transactions.length;
      delete cr.skip;
    }
    renumberCreditTxs(cr, db.transactions);
  } else { cr = { id: uid(), created: Date.now(), ...data }; db.credits.push(cr); }
  if (!cr.cardId) delete cr.cardId;
  save(); closeSheet(); autoChargeCards(); render();
  const firstTxt = `cuota 1 en ${monthLabel(cr.firstMonth)}`;
  toast(d.id ? `Compra actualizada${removed ? ` · se quitó ${removed === 1 ? 'la cuota cargada' : `${removed} cuotas cargadas`} antes de ${monthLabel(cr.firstMonth)}` : ''}`
    : `Guardada: ${n} cuotas de ${money(cuota)} · ${firstTxt}`);
}
function payCredit(c, key) {
  if (creditLeft(c) <= 0) { toast('Esta compra ya está pagada'); return; }
  if (key < c.firstMonth) { toast(`La cuota 1 es en ${monthLabel(c.firstMonth)}`); return; }
  const k = creditPaid(c) + 1;
  const t = {
    id: uid(), created: Date.now(), type: 'egreso', kind: 'fijo', categoryId: c.categoryId, amount: c.cuota,
    date: key === currentMonth() ? todayISO() : `${key}-${pad(Math.min(c.day || 1, daysInMonth(key)))}`,
    note: `${c.name} · cuota ${k} de ${c.n}`, creditId: c.id,
  };
  if (c.cardId) t.cardId = c.cardId;
  if (c.skip === key) delete c.skip;
  db.transactions.push(t);
  save(); render();
  toast(k === c.n ? `🎉 ¡Terminaste de pagar ${c.name}!` : c.cardId ? `✓ Cuota ${k} de ${c.n} cargada a ${cardName(c.cardId)}` : `✓ Cuota ${k} de ${c.n} pagada`);
}

/* ---------- Tarjetas de crédito ---------- */
function openCardSheet(id, returnTo = null) {
  const c = id ? cardById(id) : null;
  sheetCtx = { kind: 'card', id: c ? c.id : null, returnTo };
  const used = c ? db.transactions.filter((t) => t.cardId === c.id).length : 0;
  openSheet(`${sheetHead(c ? 'Editar tarjeta' : 'Nueva tarjeta', 'save-card')}
    <div class="field"><label for="cdName">Nombre de la tarjeta</label>
      <input id="cdName" class="input" value="${esc(c ? c.name : '')}" placeholder="Ej: Visa Santander, CMR, Lider BCI" autocomplete="off"></div>
    <div class="field"><label for="cdDue">Día de pago <span class="muted">(opcional)</span></label>
      <input id="cdDue" class="input" type="number" inputmode="numeric" min="1" max="31" value="${esc(c && c.dueDay ? c.dueDay : '')}" placeholder="Ej: 5">
      <div class="note" style="margin-top:2px">El día en que vence el pago de la tarjeta, para recordártelo.</div></div>
    <div class="btn-row"><button class="btn primary" data-action="save-card">Guardar</button></div>
    ${c ? `<div class="btn-row"><button class="btn danger" data-action="del-card">Eliminar tarjeta</button></div>
      ${used ? `<p class="note">Tiene ${used} movimientos. Si la eliminas, esos gastos y pagos se mantienen en tu historial.</p>` : ''}` : ''}`);
  if (!c) setTimeout(() => { const a = $('#cdName'); if (a) a.focus(); }, 60);
}
function saveCard() {
  const name = val('cdName').trim();
  if (!name) { toast('Escribe el nombre de la tarjeta'); return; }
  if (db.cards.some((c) => c.name.toLowerCase() === name.toLowerCase() && c.id !== sheetCtx.id)) { toast('Ya tienes una tarjeta con ese nombre'); return; }
  const due = parseInt(val('cdDue'), 10);
  const editing = !!sheetCtx.id;
  const data = { name, dueDay: due >= 1 && due <= 31 ? due : undefined };
  let card;
  if (sheetCtx.id) { card = cardById(sheetCtx.id); Object.assign(card, data); }
  else { card = { id: 'k' + uid(), ...data }; db.cards.push(card); }
  if (!card.dueDay) delete card.dueDay;
  save();
  const r = sheetCtx.returnTo;
  if (r) {
    sheetCtx = r.ctx;
    sheetCtx.cardId = card.id;
    if (r.ctx.kind === 'tx') drawTxSheet(false);
    else if (r.ctx.kind === 'fixed') drawFixedSheet();
    else if (r.ctx.kind === 'credit') drawCreditSheet({ ...r.v, cardId: card.id });
    render();
    return;
  }
  closeSheet(); render(); toast(editing ? 'Tarjeta actualizada' : `💳 ${name} agregada`);
}

// Pagar la tarjeta: muestra lo cargado y permite repartir lo que no estaba anotado
function openCardPay(cardId) {
  const card = cardById(cardId);
  if (!card) return;
  sheetCtx = { kind: 'cardpay', cardId, debt: Math.max(0, cardDebt(card)), splits: [] };
  const st = cardStatement(card);
  const groups = {};
  for (const t of st.charges) {
    const k = t.creditId ? '__cuotas' : t.categoryId;
    groups[k] = (groups[k] || 0) + t.amount;
  }
  const rows = Object.entries(groups).sort((a, b) => b[1] - a[1]).map(([k, v]) => {
    const c = k === '__cuotas' ? { emoji: '🧾', name: 'Cuotas de compras' } : catById(k);
    return `<div class="row split-line"><span aria-hidden="true">${esc(c.emoji)}</span><span class="spacer" style="flex:1">${esc(c.name)}</span><span class="num">${money(v)}</span></div>`;
  }).join('');
  const d = sheetCtx.debt;
  openSheet(`${sheetHead(`Pagar ${card.name}`, 'save-cardpay', 'Pagar')}
    <div data-cardpay>
    <div class="kv lg" style="grid-template-columns:1fr 1fr">
      <div><div class="k">Por pagar</div><div class="v num">${money(d)}</div></div>
      <div><div class="k">Último pago</div><div class="v num" style="font-size:15px">${st.last ? `${money(st.last.amount)} · ${esc(fmtDateShort.format(parseISO(st.last.date)))}` : '—'}</div></div>
    </div>
    <h3 class="section-title">${st.charges.length ? `Lo que cargaste${st.last ? ' desde el último pago' : ''}` : 'Cargos anotados'}</h3>
    ${st.prev > 0 ? `<div class="row split-line"><span>↩︎</span><span style="flex:1">Saldo pendiente anterior</span><span class="num">${money(st.prev)}</span></div>` : ''}
    ${rows || '<p class="sub">No tienes compras anotadas en esta tarjeta. Escribe cuánto pagaste y repártelo por categoría para saber en qué se gastó.</p>'}
    ${st.charges.length ? `<button class="link inline small" data-action="filter-card" data-id="${esc(card.id)}" style="margin-top:6px">Ver cada cargo →</button>` : ''}
    <div class="field" style="margin-top:16px"><label for="cpAmount">¿Cuánto pagaste?</label>
      <input id="cpAmount" class="input amount num" inputmode="decimal" value="${esc(amountStr(d))}" placeholder="0" aria-label="Monto pagado"></div>
    <div id="cpDiff"></div>
    <div class="field-row">
      <div class="field"><label for="cpDate">Fecha</label><input id="cpDate" class="input" type="date" value="${esc(todayISO())}"></div>
      <div class="field"><label for="cpNote">Nota</label><input id="cpNote" class="input" placeholder="Opcional"></div>
    </div>
    </div>
    <div class="btn-row"><button class="btn primary" data-action="save-cardpay">Registrar pago</button></div>
    <p class="note">El pago descuenta el dinero de tu saldo, pero no se cuenta otra vez como gasto: tus gastos ya quedaron en sus categorías.</p>`);
  renderCardPayDiff();
}
function syncSplits() {
  if (!sheetCtx || sheetCtx.kind !== 'cardpay') return;
  sheetCtx.splits = sheetCtx.splits.map((r, i) => ({
    cat: val(`spCat${i}`) || r.cat,
    amount: document.getElementById(`spAmt${i}`) ? val(`spAmt${i}`) : r.amount,
  }));
}
function cardPayDiff() {
  const amount = parseAmount(val('cpAmount')) || 0;
  return round2(amount - sheetCtx.debt);
}
function renderCardPayDiff() {
  const box = $('#cpDiff');
  if (!box) return;
  const diff = cardPayDiff();
  const card = cardById(sheetCtx.cardId);
  if (diff > 0.5) {
    const usage = {};
    db.transactions.forEach((t) => { if (t.type === 'egreso' && t.cardId) usage[t.categoryId] = (usage[t.categoryId] || 0) + 1; });
    const quick = [...new Set(['c-intereses', 'c-suscripciones', ...Object.entries(usage).sort((a, b) => b[1] - a[1]).map(([k]) => k), 'c-super', 'c-compras', 'c-restaurantes'])]
      .filter((id) => db.categories.some((c) => c.id === id && c.type === 'egreso')).slice(0, 6);
    const opts = (sel) => catsOfType('egreso').map((c) => `<option value="${esc(c.id)}" ${c.id === sel ? 'selected' : ''}>${esc(c.emoji)} ${esc(c.name)}</option>`).join('');
    box.innerHTML = `<div class="split-box">
      <p><b>Pagaste ${money(diff)} más de lo anotado.</b> ¿En qué se gastó? Repártelo:</p>
      ${sheetCtx.splits.map((r, i) => `<div class="split-row">
        <select id="spCat${i}" class="select">${opts(r.cat)}</select>
        <input id="spAmt${i}" class="input num" inputmode="decimal" value="${esc(r.amount)}" placeholder="0" data-split>
        <button class="icon-btn" data-action="split-del" data-i="${i}" aria-label="Quitar">✕</button></div>`).join('')}
      <div class="chips" style="flex-wrap:wrap;margin-top:8px">
        ${quick.map((id) => `<button class="chip" data-action="split-add" data-id="${esc(id)}">+ ${esc(catById(id).emoji)} ${esc(catById(id).name)}</button>`).join('')}
        <button class="chip" data-action="split-add" data-id="">+ Otra</button>
      </div>
      <div class="status" id="cpRemain" style="margin-top:10px"></div>
    </div>`;
    updateSplitRemain();
  } else if (diff < -0.5) {
    box.innerHTML = `<p class="note">Quedarán <b>${money(-diff)}</b> pendientes en ${esc(card.name)} para el próximo pago.</p>`;
  } else {
    box.innerHTML = sheetCtx.debt > 0 ? '<p class="note">✓ Pagas el total de la tarjeta.</p>' : '';
  }
}
function updateSplitRemain() {
  const el = $('#cpRemain');
  if (!el) return;
  const diff = cardPayDiff();
  const assigned = sheetCtx.splits.reduce((s, r, i) => s + (parseAmount(val(`spAmt${i}`)) || 0), 0);
  const rem = round2(diff - assigned);
  el.innerHTML = rem > 0.5 ? `Falta asignar <b class="num">${money(rem)}</b> · si lo dejas así irá a “Otros gastos”`
    : rem < -0.5 ? `<span class="neg">⚠︎ Asignaste ${money(-rem)} de más</span>` : '<span class="pos">✓ Todo asignado</span>';
}
function saveCardPay() {
  const card = cardById(sheetCtx.cardId);
  const amount = parseAmount(val('cpAmount'));
  if (!(amount > 0)) { toast('Ingresa cuánto pagaste'); return; }
  const date = val('cpDate');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { toast('Fecha inválida'); return; }
  const note = val('cpNote').trim();
  syncSplits();
  const diff = round2(amount - sheetCtx.debt);
  const payId = uid();
  const parts = [];
  if (diff > 0.5) {
    const rows = sheetCtx.splits.map((r) => ({ cat: r.cat, amount: parseAmount(r.amount) || 0 })).filter((r) => r.amount > 0);
    const assigned = rows.reduce((s, r) => s + r.amount, 0);
    if (assigned > diff + 0.5) { toast(`Repartiste ${money(assigned - diff)} de más`); return; }
    const left = round2(diff - assigned);
    if (left > 0.5) rows.push({ cat: db.categories.some((c) => c.id === 'c-otros') ? 'c-otros' : catsOfType('egreso')[0].id, amount: left });
    rows.forEach((r) => parts.push({
      id: uid(), created: Date.now(), type: 'egreso', kind: catById(r.cat).kind || 'variable', categoryId: r.cat,
      amount: round2(r.amount), date, note: note || `Detalle pago ${card.name}`, cardId: card.id, payId,
    }));
  }
  db.transactions.push(...parts, { id: payId, created: Date.now() + 1, type: 'pago', cardId: card.id, amount, date, note });
  save(); closeSheet(); ui.month = date.slice(0, 7); render();
  const left = Math.max(0, cardDebt(card));
  toast(`✓ Pago de ${money(amount)} a ${card.name}${parts.length ? ` · ${parts.length} ${parts.length === 1 ? 'parte' : 'partes'} anotadas` : ''}${left > 0.5 ? ` · quedan ${money(left)}` : ''}`);
}

function openPagoSheet(id) {
  const t = db.transactions.find((x) => x.id === id);
  if (!t) return;
  const parts = db.transactions.filter((x) => x.payId === t.id);
  sheetCtx = { kind: 'pago', id };
  openSheet(`${sheetHead(`Pago ${cardName(t.cardId)}`, 'save-pago')}
    <div class="field"><input id="pgAmount" class="input amount num" inputmode="decimal" value="${esc(amountStr(t.amount))}" aria-label="Monto"></div>
    <div class="field-row">
      <div class="field"><label for="pgDate">Fecha</label><input id="pgDate" class="input" type="date" value="${esc(t.date)}"></div>
      <div class="field"><label for="pgNote">Nota</label><input id="pgNote" class="input" value="${esc(t.note || '')}" placeholder="Opcional"></div>
    </div>
    ${parts.length ? `<h3 class="section-title">Repartido en</h3><div class="list">${parts.map(txItem).join('')}</div>` : ''}
    <div class="btn-row"><button class="btn primary" data-action="save-pago">Guardar</button></div>
    <div class="btn-row"><button class="btn danger" data-action="del-pago">Eliminar pago</button></div>
    ${parts.length ? `<p class="note">Si eliminas el pago también se eliminan las ${parts.length} partes que repartiste en él.</p>` : ''}`);
}

/* ---------- Categorías ---------- */
function openCatSheet(id, type) {
  const c = id ? db.categories.find((x) => x.id === id) : null;
  const returnTo = sheetCtx && (sheetCtx.kind === 'tx') ? { ...sheetCtx } : null;
  sheetCtx = { kind: 'cat', id: c ? c.id : null, type: c ? c.type : type || 'egreso', expKind: c ? c.kind || 'variable' : 'variable', returnTo };
  drawCatSheet(c);
}
function drawCatSheet(c) {
  const d = sheetCtx;
  const name = c ? c.name : val('catName');
  const emoji = c ? c.emoji : val('catEmoji') || '🏷️';
  const budget = c ? amountStr(c.budget) : val('catBudget');
  const isOut = d.type === 'egreso';
  const used = c ? db.transactions.filter((t) => t.categoryId === c.id).length : 0;
  openSheet(`${sheetHead(c ? 'Editar categoría' : 'Nueva categoría', 'save-cat')}
    ${!c ? `<div class="seg" style="margin-bottom:14px">
      <button class="${isOut ? 'on' : ''}" data-action="cat-type" data-v="egreso">Gasto</button>
      <button class="${!isOut ? 'on' : ''}" data-action="cat-type" data-v="ingreso">Ingreso</button></div>` : ''}
    <div class="row" style="align-items:flex-end;gap:10px">
      <div class="field"><label for="catEmoji">Emoji</label><input id="catEmoji" class="input emoji-input" value="${esc(emoji)}" maxlength="8"></div>
      <div class="field" style="flex:1"><label for="catName">Nombre</label><input id="catName" class="input" value="${esc(name)}" placeholder="Ej: Gimnasio"></div>
    </div>
    ${isOut ? `<div class="field"><span class="lbl">Tipo de gasto por defecto</span><div class="seg">
      ${KIND_ORDER.map((k) => `<button class="${d.expKind === k ? 'on' : ''}" data-action="cat-kind" data-v="${k}">${KINDS[k].label}</button>`).join('')}</div></div>
    <div class="field"><label for="catBudget">Presupuesto mensual (opcional)</label><input id="catBudget" class="input num" inputmode="decimal" value="${esc(budget)}" placeholder="Sin presupuesto"></div>` : ''}
    <div class="btn-row"><button class="btn primary" data-action="save-cat">Guardar</button></div>
    ${c ? `<div class="btn-row"><button class="btn danger" data-action="del-cat">Eliminar categoría</button></div>
      ${used ? `<p class="note">Tiene ${used} movimientos. Si la eliminas, pasarán a “Sin categoría”.</p>` : ''}` : ''}`);
}
function saveCat() {
  const d = sheetCtx;
  const name = val('catName').trim();
  if (!name) { toast('Escribe un nombre'); return; }
  const budget = parseAmount(val('catBudget'));
  const data = { name, emoji: val('catEmoji').trim() || '🏷️', type: d.type, kind: d.type === 'egreso' ? d.expKind : 'variable', budget: budget > 0 ? budget : 0 };
  let newId = d.id;
  if (d.id) Object.assign(db.categories.find((c) => c.id === d.id), data);
  else { newId = 'c-' + uid(); db.categories.push({ id: newId, ...data }); }
  save();
  if (d.returnTo) {
    sheetCtx = d.returnTo;
    if (sheetCtx.type === data.type) { sheetCtx.categoryId = newId; if (data.type === 'egreso') sheetCtx.expKind = data.kind; }
    drawTxSheet(false);
    render();
    return;
  }
  closeSheet(); render(); toast('Categoría guardada');
}

/* =========================================================
   Respaldo / importación / ejemplo
   ========================================================= */
async function shareOrDownload(filename, content, mime) {
  const file = new File([content], filename, { type: mime });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: filename }); return true; }
    catch (e) { if (e && e.name === 'AbortError') return false; }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return true;
}
async function exportJSON() {
  const ok = await shareOrDownload(`mis-finanzas-${todayISO()}.json`, JSON.stringify(db, null, 2), 'application/json');
  if (!ok) return;
  db.settings.lastBackup = new Date().toISOString();
  db.settings.backupSnoozeUntil = '';
  save(); render();
  toast('Respaldo guardado ✓');
}
function exportCSV() {
  const q = (s) => `"${String(s == null ? '' : s).replace(/"/g, '""')}"`;
  const rows = [['Fecha', 'Tipo', 'Categoría', 'Clase de gasto', 'Monto', 'Nota', 'Tarjeta'].map(q).join(';')];
  [...db.transactions].sort((a, b) => (a.date < b.date ? -1 : 1)).forEach((t) => {
    const isSav = t.type === 'ahorro';
    const tipo = t.type === 'pago' ? 'Pago de tarjeta' : isSav ? (t.withdraw ? 'Retiro de ahorro' : 'Ahorro') : t.type === 'ingreso' ? 'Ingreso' : 'Gasto';
    const cat = t.type === 'pago' ? '' : isSav ? ((goalById(t.goalId) || {}).name || 'Ahorro') : catById(t.categoryId).name;
    const clase = t.type === 'egreso' ? (t.creditId ? 'Cuota' : (KINDS[t.kind] || KINDS.variable).label) : isSav && t.opening ? 'Ahorro previo' : '';
    rows.push([t.date, tipo, cat, clase, String(isSav ? savingValue(t) : t.amount).replace('.', ','), t.note || '', t.cardId ? cardName(t.cardId) : ''].map(q).join(';'));
  });
  shareOrDownload(`mis-finanzas-${todayISO()}.csv`, '﻿' + rows.join('\r\n'), 'text/csv');
}
function importJSON(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(reader.result);
      if (!data || !Array.isArray(data.transactions)) throw new Error('formato');
      if (!confirm(`Esto reemplazará tus datos actuales por el respaldo (${data.transactions.length} movimientos). ¿Continuar?`)) return;
      db = normalize(data); save(); autoChargeCards(); render(); toast('Respaldo importado ✓');
    } catch (e) { toast('El archivo no es un respaldo válido'); }
  };
  reader.readAsText(file);
}

function sampleData() {
  const d = freshDB();
  d.settings = { ...db.settings, onboarded: true };
  const cur = currentMonth();
  const today = new Date().getDate();
  const scale = { CLP: 1000, COP: 4000, ARS: 1000, PYG: 7000, CRC: 500, MXN: 18, DOP: 60, UYU: 40, PEN: 3.7, BOB: 7, GTQ: 7.8, USD: 1, EUR: 1 }[d.settings.currency] || 1;
  const amt = (usd) => (scale >= 100 ? Math.round((usd * scale) / 100) * 100 : Math.round(usd * scale * 100) / 100);
  const setB = (id, usd) => { d.categories.find((c) => c.id === id).budget = amt(usd); };
  setB('c-super', 400); setB('c-restaurantes', 150); setB('c-cafe', 40); setB('c-transporte', 120);
  const fixed = [
    ['Sueldo', 'ingreso', 2500, 'c-sueldo', 1],
    ['Arriendo', 'egreso', 700, 'c-vivienda', 5],
    ['Luz y agua', 'egreso', 70, 'c-servicios', 10],
    ['Internet y celular', 'egreso', 45, 'c-internet', 12],
    ['Netflix + Spotify', 'egreso', 22, 'c-suscripciones', 15],
  ].map(([name, type, usd, categoryId, day]) => ({ id: uid(), name, type, amount: amt(usd), categoryId, day, active: true }));
  const visa = { id: 'k' + uid(), name: 'Visa Santander', dueDay: 5 };
  const master = { id: 'k' + uid(), name: 'Mastercard Falabella', dueDay: 15 };
  d.cards = [visa, master];
  fixed.find((f) => f.name === 'Netflix + Spotify').cardId = visa.id;
  const fondo = { id: uid(), name: 'Fondo de emergencia', emoji: '🛟', target: amt(4500), deadline: addMonths(cur, 12) };
  const vacas = { id: uid(), name: 'Vacaciones', emoji: '🏖️', target: amt(1500), deadline: addMonths(cur, 7) };
  d.goals = [fondo, vacas];
  fixed.push({ id: uid(), name: 'Ahorro mensual', type: 'ahorro', amount: amt(250), categoryId: '', goalId: fondo.id, day: 2, active: true });
  d.fixed = fixed;
  d.settings.initialBalance = amt(800);
  const mkCredit = (o) => ({ id: uid(), created: Date.now(), cuotaManual: false, note: '', paidBefore: 0, categoryId: 'c-creditos', ...o, cuota: cuotaCalc(o.total, o.n, o.rate) });
  d.credits = [
    mkCredit({ kind: 'tarjeta', name: 'Cama', lender: visa.name, cardId: visa.id, total: amt(210), n: 3, rate: 0, firstMonth: addMonths(cur, -2), day: 10, categoryId: 'c-compras', note: 'para el dormitorio' }),
    mkCredit({ kind: 'tarjeta', name: 'MacBook', lender: master.name, cardId: master.id, total: amt(1500), n: 24, rate: 1.5, firstMonth: addMonths(cur, -1), day: 10, categoryId: 'c-compras' }),
    mkCredit({ kind: 'prestamo', name: 'Auto', lender: 'BancoEstado', total: amt(8000), n: 48, rate: 1.1, firstMonth: addMonths(cur, -10), day: 20, paidBefore: 7 }),
  ];
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const tx = (date, type, usd, categoryId, kind, note = '', fixedId) => d.transactions.push({ id: uid(), created: Date.now(), date, type, amount: amt(usd), categoryId, kind: type === 'egreso' ? kind : undefined, note, fixedId });
  for (let back = 3; back >= 0; back--) {
    const key = addMonths(cur, -back);
    const lastDay = back === 0 ? today : daysInMonth(key);
    const D = (n) => `${key}-${pad(Math.min(n, daysInMonth(key)))}`;
    fixed.forEach((f) => {
      if (f.day > lastDay) return;
      if (f.type === 'ahorro') d.transactions.push({ id: uid(), created: Date.now(), date: D(f.day), type: 'ahorro', amount: f.amount, goalId: f.goalId, note: f.name, fixedId: f.id });
      else d.transactions.push({ id: uid(), created: Date.now(), date: D(f.day), type: f.type, amount: f.amount, categoryId: f.categoryId, kind: f.type === 'egreso' ? 'fijo' : undefined, note: f.name, fixedId: f.id, cardId: f.cardId });
    });
    if (back > 0) {
      d.credits.forEach((c) => {
        if (key < c.firstMonth) return;
        const k = c.paidBefore + d.transactions.filter((t) => t.creditId === c.id).length + 1;
        if (k > c.n) return;
        d.transactions.push({ id: uid(), created: Date.now(), date: D(c.day), type: 'egreso', kind: 'fijo', categoryId: c.categoryId, amount: c.cuota, note: `${c.name} · cuota ${k} de ${c.n}`, creditId: c.id, cardId: c.cardId });
      });
      d.transactions.push({ id: uid(), created: Date.now(), date: D(25), type: 'ahorro', amount: amt(150), goalId: vacas.id, note: '' });
    }
    if (back === 3) d.transactions.push({ id: uid(), created: Date.now(), date: D(1), type: 'ahorro', amount: amt(1200), goalId: fondo.id, opening: true, note: 'Ahorro previo' });
    if (back === 2 && lastDay >= 18) tx(D(18), 'ingreso', 350, 'c-freelance', null, 'Proyecto web');
    for (let day = 1; day <= lastDay; day++) {
      if (rnd() < 0.55) tx(D(day), 'egreso', 2.5 + rnd() * 3, 'c-cafe', 'hormiga', rnd() < 0.5 ? 'Café' : 'Latte');
      if (rnd() < 0.25) tx(D(day), 'egreso', 1.5 + rnd() * 4, 'c-snacks', 'hormiga');
      if (rnd() < 0.12) tx(D(day), 'egreso', 8 + rnd() * 10, 'c-delivery', 'hormiga');
      if (rnd() < 0.1) tx(D(day), 'egreso', 5 + rnd() * 8, 'c-apps', 'hormiga');
      if (day % 7 === 3) tx(D(day), 'egreso', 70 + rnd() * 45, 'c-super', 'variable', 'Compra semanal');
      if (rnd() < 0.15) tx(D(day), 'egreso', 15 + rnd() * 25, 'c-transporte', 'variable', 'Bencina / transporte');
      if (rnd() < 0.1) { tx(D(day), 'egreso', 20 + rnd() * 35, 'c-restaurantes', 'variable'); d.transactions[d.transactions.length - 1].cardId = visa.id; }
      if (rnd() < 0.05) { tx(D(day), 'egreso', 25 + rnd() * 60, 'c-compras', 'variable'); d.transactions[d.transactions.length - 1].cardId = master.id; }
      if (rnd() < 0.04) tx(D(day), 'egreso', 15 + rnd() * 40, 'c-ocio', 'variable', 'Cine / salida');
      if (rnd() < 0.03) tx(D(day), 'egreso', 10 + rnd() * 30, 'c-salud', 'variable', 'Farmacia');
    }
  }
  // Pagos de tarjeta: cada mes se paga lo cargado hasta fin del mes anterior
  for (let back = 2; back >= 0; back--) {
    const key = addMonths(cur, -back);
    const prevEnd = `${addMonths(key, -1)}-31`;
    d.cards.forEach((card) => {
      if (back === 0 && card.dueDay > today) return;
      const debt = d.transactions.reduce((s, t) => (t.cardId === card.id && t.date <= prevEnd ? s + (t.type === 'pago' ? -t.amount : t.amount) : s), 0);
      if (debt > 0) d.transactions.push({ id: uid(), created: Date.now(), date: `${key}-${pad(card.dueDay)}`, type: 'pago', cardId: card.id, amount: round2(debt), note: '' });
    });
  }
  d.transactions.forEach((t) => Object.keys(t).forEach((k) => t[k] === undefined && delete t[k]));
  return d;
}

/* =========================================================
   Copia automática en Google Drive (Google Apps Script)
   ========================================================= */
const SYNC_KEY = 'misfinanzas.sync';
const cloud = (() => {
  const base = { url: '', key: '', lastSyncedAt: '' };
  try { return { ...base, ...JSON.parse(localStorage.getItem(SYNC_KEY) || '{}') }; } catch (e) { return base; }
})();
const cloudState = { status: 'off', error: '', checked: false, busy: false, pending: false, timer: null, lastCheck: 0 };
const cloudOn = () => !!(cloud.url && cloud.key);
const validCloudUrl = (u) => /^https:\/\/script\.google\.com\/(a\/[^/]+\/)?macros\/s\/[\w-]+\/exec$/.test(u);

function saveSync() {
  try { localStorage.setItem(SYNC_KEY, JSON.stringify(cloud)); } catch (e) { /* sin espacio */ }
}
function newCloudKey() {
  const a = new Uint8Array(12);
  crypto.getRandomValues(a);
  return 'mf-' + Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('');
}
function errMsg(e) {
  if (e instanceof TypeError) return 'Sin conexión, o la aplicación web no tiene acceso para “Cualquier usuario”.';
  return (e && e.message) || 'Error desconocido';
}
function setCloudStatus(status, error = '') {
  cloudState.status = status;
  cloudState.error = error;
  updateCloudBadge();
}
const fmtDateTimeI = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const fmtDateTime = (iso) => fmtDateTimeI.format(new Date(iso));
function ago(iso) {
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (m < 1) return 'recién';
  if (m < 60) return `hace ${m} min`;
  if (m < 1440) return `hace ${Math.round(m / 60)} h`;
  return fmtDateTime(iso);
}

async function cloudCall(action, extra = {}) {
  const res = await fetch(cloud.url, { method: 'POST', body: JSON.stringify({ action, key: cloud.key, ...extra }) });
  let j;
  try { j = await res.json(); } catch (e) {
    throw new Error('Google respondió algo inesperado. Revisa que la implementación sea “Aplicación web” con acceso “Cualquier usuario”.');
  }
  if (!j.ok) throw new Error(j.error === 'Clave incorrecta' ? 'La clave no coincide con la del código que pegaste en Google.' : j.error || 'Error desconocido');
  return j;
}

function cloudSchedule(ms = 1500) {
  if (!cloudOn()) return;
  cloudState.pending = true;
  clearTimeout(cloudState.timer);
  if (cloudState.checked && !cloudState.busy) setCloudStatus('pending');
  cloudState.timer = setTimeout(cloudPush, ms);
}

async function cloudPush() {
  if (!cloudOn()) return;
  // No subir nada hasta comparar con lo que hay en Drive (evita pisar datos de otro dispositivo)
  if (!cloudState.checked || cloudState.busy) { cloudState.pending = true; return; }
  clearTimeout(cloudState.timer);
  cloudState.busy = true;
  cloudState.pending = false;
  setCloudStatus('syncing');
  const at = db.updatedAt || new Date().toISOString();
  try {
    await cloudCall('save', { data: db, updatedAt: at });
    cloud.lastSyncedAt = at;
    saveSync();
    cloudState.busy = false;
    setCloudStatus('ok');
  } catch (e) {
    cloudState.busy = false;
    setCloudStatus('error', errMsg(e));
    return;
  }
  if (cloudState.pending) cloudSchedule(300);
}

async function cloudCheck() {
  if (!cloudOn() || cloudState.busy) return;
  cloudState.busy = true;
  setCloudStatus('syncing');
  let r;
  try { r = await cloudCall('load'); } catch (e) {
    cloudState.busy = false;
    setCloudStatus('error', errMsg(e));
    return;
  }
  cloudState.busy = false;
  cloudState.checked = true;
  cloudState.lastCheck = Date.now();
  const localAt = db.updatedAt || '';
  const remoteAt = (r.data && r.updatedAt) || '';
  if (!r.data) return hasData() ? cloudPush() : setCloudStatus('ok');
  if (localAt > remoteAt) return cloudPush();
  if (localAt === remoteAt) return cloudState.pending ? cloudPush() : setCloudStatus('ok');
  // Drive tiene datos más nuevos (por ejemplo, de otro dispositivo)
  const localChanged = hasData() && localAt > (cloud.lastSyncedAt || '');
  if (!localChanged) applyCloud(r, hasData() ? 'Datos actualizados desde Google Drive' : 'Datos recuperados desde Google Drive ✓');
  else openConflictSheet(r);
}

function applyCloud(r, msg) {
  db = normalize(r.data);
  db.updatedAt = r.updatedAt || db.updatedAt;
  writeLocal();
  cloud.lastSyncedAt = db.updatedAt;
  saveSync();
  cloudState.checked = true;
  cloudState.pending = false;
  setCloudStatus('ok');
  render();
  if (msg) toast(msg);
}

function openConflictSheet(r, firstTime = false) {
  sheetCtx = { kind: 'conflict', remote: r };
  const rc = (r.data.transactions || []).length;
  setCloudStatus('pending');
  openSheet(`${sheetHead(firstTime ? 'Ya tienes datos en Drive' : 'Hay cambios en dos lugares', null)}
    <p class="sub" style="margin-bottom:12px">${firstTime
      ? 'Encontramos una copia en tu Google Drive y también hay datos en este iPhone. ¿Cuáles quieres conservar?'
      : 'Los datos de Google Drive cambiaron desde otro dispositivo, y este iPhone también tiene cambios sin guardar. Elige cuáles conservar.'}</p>
    <div class="kv" style="grid-template-columns:1fr 1fr">
      <div><div class="k">☁️ Google Drive</div><div class="v">${rc} movimientos</div><div class="k">${r.updatedAt ? esc(fmtDateTime(r.updatedAt)) : ''}</div></div>
      <div><div class="k">📱 Este iPhone</div><div class="v">${db.transactions.length} movimientos</div><div class="k">${db.updatedAt ? esc(fmtDateTime(db.updatedAt)) : ''}</div></div>
    </div>
    <div class="btn-row"><button class="btn primary" data-action="conflict-remote">Usar los de Google Drive</button></div>
    <div class="btn-row"><button class="btn" data-action="conflict-local">Usar los de este iPhone</button></div>
    <p class="note">Los datos que no elijas no se pierden del todo: Google Drive guarda una copia por día en la carpeta “Mis Finanzas (respaldos)”.</p>`);
}

async function cloudConnect() {
  const url = val('cloudUrl').trim();
  const key = val('cloudKey').trim();
  if (!validCloudUrl(url)) { toast('Pega la URL de la aplicación web: empieza con https://script.google.com/macros/s/ y termina en /exec'); return; }
  if (!key) { toast('Falta la clave'); return; }
  cloud.url = url; cloud.key = key; cloud.lastSyncedAt = '';
  saveSync();
  cloudState.checked = false;
  render();
  setCloudStatus('syncing');
  let r;
  try { r = await cloudCall('load'); } catch (e) {
    cloud.url = ''; saveSync();
    setCloudStatus('off');
    render();
    toast('No se pudo conectar: ' + errMsg(e));
    return;
  }
  cloudState.checked = true;
  cloudState.lastCheck = Date.now();
  if (r.data && hasData() && r.updatedAt !== db.updatedAt) { render(); openConflictSheet(r, true); return; }
  if (r.data && !hasData()) { applyCloud(r, '¡Conectado! Recuperamos tus datos de Google Drive ✓'); return; }
  if (!db.updatedAt) { db.updatedAt = new Date().toISOString(); writeLocal(); }
  await cloudPush();
  render();
  if (cloudState.status === 'ok') toast('¡Conectado! Tus datos se guardan solos en Google Drive ✓');
}

async function cloudRestore() {
  setCloudStatus('syncing');
  let r;
  try { r = await cloudCall('load'); } catch (e) { setCloudStatus('error', errMsg(e)); toast(errMsg(e)); return; }
  if (!r.data) { setCloudStatus('ok'); toast('Aún no hay datos en Google Drive'); return; }
  if (!confirm(`¿Reemplazar los datos de este iPhone por la copia de Google Drive (${r.data.transactions.length} movimientos, ${r.updatedAt ? fmtDateTime(r.updatedAt) : ''})?`)) { setCloudStatus('ok'); return; }
  applyCloud(r, 'Datos recuperados desde Google Drive ✓');
}

function cloudStatusHTML() {
  const st = cloudState.status;
  if (st === 'error') return `<span class="status" style="color:var(--neg-ink)">⚠︎ No se pudo guardar</span><div class="small muted" style="margin-top:2px">${esc(cloudState.error)}</div>`;
  if (st === 'syncing' || st === 'pending' || !cloudState.checked) return '<span class="status">↻ Guardando en Google Drive…</span>';
  return `<span class="status" style="color:var(--pos-ink)">✓ Todo guardado en Google Drive</span>${cloud.lastSyncedAt ? `<span class="small muted"> · ${esc(ago(cloud.lastSyncedAt))}</span>` : ''}`;
}

function renderCloudCard() {
  if (cloudOn()) {
    return `<div id="cloudStatus">${cloudStatusHTML()}</div>
      <p class="note">Cada cambio se guarda solo en la carpeta <b>“Mis Finanzas (respaldos)”</b> de tu Google Drive, con una copia por día de los últimos 60 días.</p>
      <div class="btn-row"><button class="btn sm" data-action="cloud-push">Guardar ahora</button><button class="btn sm" data-action="cloud-restore">Recuperar desde Drive</button></div>
      ${cloudState.status === 'error' ? '<div class="btn-row"><button class="btn sm primary" data-action="cloud-retry">Reintentar</button></div>' : ''}
      <p class="note">¿Otro dispositivo? Abre la app ahí, entra a Ajustes y conecta con la misma URL y esta clave:</p>
      <div class="row" style="margin-top:6px"><code class="small" style="flex:1;min-width:0;overflow-wrap:anywhere">${esc(cloud.key)}</code><button class="btn sm" data-action="cloud-copy-key">Copiar</button></div>
      <div class="btn-row"><button class="btn sm danger" data-action="cloud-disconnect">Desconectar</button></div>`;
  }
  return `<p class="sub">Guarda tus datos solos en <b>tu</b> Google Drive cada vez que anotas algo. Si borras la app o cambias de teléfono, los recuperas al conectar de nuevo. Se configura una sola vez (unos 10 minutos).</p>
    <div class="btn-row"><button class="btn primary" data-action="cloud-guide">Paso a paso: activar</button></div>
    <div class="field" style="margin-top:14px"><label for="cloudUrl">URL de la aplicación web</label>
      <input id="cloudUrl" class="input" inputmode="url" autocapitalize="off" autocomplete="off" spellcheck="false" placeholder="https://script.google.com/macros/s/…/exec" value="${esc(cloud.url)}"></div>
    <div class="field"><label for="cloudKey">Clave</label>
      <input id="cloudKey" class="input" autocapitalize="off" autocomplete="off" spellcheck="false" placeholder="Se crea al abrir el paso a paso" value="${esc(cloud.key)}"></div>
    <div class="btn-row" style="margin-top:0"><button class="btn" data-action="cloud-connect">Conectar</button></div>`;
}

function updateCloudBadge() {
  const b = $('#cloudBtn');
  if (!b) return;
  b.hidden = !cloudOn();
  if (!cloudOn()) return;
  const st = cloudState.checked || cloudState.status === 'error' ? cloudState.status : 'syncing';
  const map = {
    ok: ['var(--good)', '✓', 'Guardado en Google Drive'],
    syncing: ['var(--accent)', '↻', 'Guardando en Google Drive'],
    pending: ['var(--accent)', '↻', 'Guardando en Google Drive'],
    error: ['var(--critical)', '!', 'Error al guardar en Google Drive'],
    off: ['var(--ink-3)', '', 'Copia en Google Drive'],
  };
  const [c, g, label] = map[st] || map.off;
  b.innerHTML = `<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path fill="currentColor" d="M19.35 10.04A7.49 7.49 0 0 0 12 4C9.11 4 6.6 5.64 5.35 8.04A6 6 0 0 0 6 20h13a5 5 0 0 0 .35-9.96Z"/></svg><span class="cloud-dot" style="background:${c}">${g}</span>`;
  b.setAttribute('aria-label', label);
  b.title = label;
  const s = document.getElementById('cloudStatus');
  if (s) s.innerHTML = cloudStatusHTML();
}

async function openCloudGuide() {
  if (!cloud.key) { cloud.key = newCloudKey(); saveSync(); }
  const k = $('#cloudKey');
  if (k && !k.value) k.value = cloud.key;
  sheetCtx = { kind: 'guide' };
  openSheet(`${sheetHead('Activar copia en Google Drive', null)}
    <ol class="steps">
      <li>Toca <b>Copiar código</b> (ya incluye tu clave secreta). Si lo harás en el computador, toca <b>Enviar</b> y mándatelo por correo o WhatsApp.</li>
      <li>Abre <a href="https://script.google.com/home" target="_blank" rel="noopener">script.google.com</a> e inicia sesión con tu Gmail. En iPhone, en Safari toca <b>aA → Solicitar sitio web de escritorio</b>. Toca <b>Nuevo proyecto</b>.</li>
      <li>Borra todo el texto que aparece, <b>pega el código</b> y toca <b>Guardar</b> (💾).</li>
      <li>Toca <b>Implementar → Nueva implementación</b>. En ⚙️ “Seleccionar tipo” elige <b>Aplicación web</b>. Ejecutar como: <b>Yo</b>. Quién tiene acceso: <b>Cualquier usuario</b>. Toca <b>Implementar</b>.</li>
      <li>Toca <b>Autorizar acceso</b> y elige tu cuenta. Si dice “Google no verificó esta app”, toca <b>Configuración avanzada → Ir a … (no seguro)</b> y luego <b>Permitir</b>. Es normal: el script es tuyo y solo tú lo usas.</li>
      <li>Copia la <b>URL de la aplicación web</b> (termina en <code>/exec</code>), vuelve a esta app, pégala en <b>Ajustes → URL de la aplicación web</b> y toca <b>Conectar</b>.</li>
    </ol>
    <div class="btn-row"><button class="btn primary" data-action="cloud-copy">Copiar código</button><button class="btn" data-action="cloud-share">Enviar</button></div>
    <textarea id="cloudCode" class="input small" readonly rows="6" style="margin-top:12px;font-family:ui-monospace,Menlo,monospace;font-size:12px">Cargando código…</textarea>
    <p class="note">Tu clave: <code>${esc(cloud.key)}</code>. Solo quien tenga la URL y la clave puede leer o guardar tus datos. Nadie más (ni GitHub ni esta app) los recibe.</p>
    <div class="btn-row"><button class="btn" data-action="close-sheet">Listo</button></div>`);
  try {
    const res = await fetch('google-apps-script/Codigo.gs', { cache: 'no-cache' });
    const code = (await res.text()).replace('PEGA-AQUI-TU-CLAVE', cloud.key);
    const t = $('#cloudCode');
    if (t) t.value = code;
  } catch (e) {
    const t = $('#cloudCode');
    if (t) t.value = 'No se pudo cargar el código. Revisa tu conexión a internet y vuelve a abrir este paso a paso.';
  }
}

function copyText(text, msg) {
  const done = () => toast(msg);
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(done, () => fallbackCopy(text) && done());
  } else if (fallbackCopy(text)) done();
}
function fallbackCopy(text) {
  const ta = document.createElement('textarea');
  ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
  document.body.appendChild(ta); ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
  ta.remove();
  if (!ok) toast('No se pudo copiar: mantén presionado el texto y elige Copiar');
  return ok;
}
function copyCloudCode() {
  const t = $('#cloudCode');
  if (!t || t.value.startsWith('Cargando') || t.value.startsWith('No se pudo')) { toast('Espera a que cargue el código'); return; }
  copyText(t.value, 'Código copiado ✓ Ahora ábrelo en script.google.com');
}

/* ---------- Recordatorio de respaldo ---------- */
function backupReminder() {
  if (!hasData()) return '';
  const s = db.settings;
  const now = Date.now();
  if (s.backupSnoozeUntil && now < Date.parse(s.backupSnoozeUntil)) return '';
  const cloudOk = cloudOn() && cloudState.status !== 'error';
  const since = Date.parse(s.lastBackup || s.createdAt || '') || now;
  const days = Math.floor((now - since) / 864e5);
  if (days < (cloudOk ? 30 : 7)) return '';
  if (s.lastBackup && (db.updatedAt || '') <= s.lastBackup) return '';
  return `<section class="card">
    <div class="row" style="align-items:flex-start"><span class="emoji" aria-hidden="true">💾</span>
      <div style="flex:1"><b>Haz un respaldo en iCloud</b>
        <p class="sub" style="margin-top:2px">${s.lastBackup ? `Tu último respaldo fue hace ${days} días.` : 'Aún no has guardado ningún respaldo.'}
        ${cloudOk ? 'Ya tienes copia automática en Google Drive; este es un respaldo extra.' : 'Si borras la app o cambias de iPhone, lo vas a necesitar.'}</p></div></div>
    <div class="btn-row"><button class="btn sm primary" data-action="export-json">Respaldar ahora</button><button class="btn sm" data-action="snooze-backup">Más tarde</button></div>
    <p class="note">Al respaldar elige “Guardar en Archivos” → iCloud Drive.${!cloudOn() ? ' O mejor, <button class="link" style="color:var(--accent);font-size:inherit" data-action="cloud-goto">activa la copia automática en Google Drive</button>.' : ''}</p>
  </section>`;
}

/* =========================================================
   Toast con deshacer
   ========================================================= */
let toastTimer;
function toast(msg, undoFn) {
  const el = $('#toast');
  el.innerHTML = `<span>${esc(msg)}</span>${undoFn ? '<button data-action="undo">Deshacer</button>' : ''}`;
  el.hidden = false;
  toast.undo = undoFn || null;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; toast.undo = null; }, undoFn ? 5000 : 2200);
}
function withUndo(msg, mutate) {
  const snapshot = JSON.stringify(db);
  mutate();
  save(); closeSheet(); render();
  toast(msg, () => { db = normalize(JSON.parse(snapshot)); save(); render(); toast('Restaurado'); });
}

/* =========================================================
   Bloqueo de la app (código + Face ID / Touch ID)
   Se guarda aparte de los datos: no se exporta ni se sincroniza.
   ========================================================= */
const LOCK_KEY = 'misfinanzas.lock';
const lockCfg = (() => {
  const base = { enabled: false, hash: '', salt: '', len: 4, delay: 0, credId: '' };
  try { return { ...base, ...JSON.parse(localStorage.getItem(LOCK_KEY) || '{}') }; } catch (e) { return base; }
})();
const lockUI = { mode: null, buf: '', first: '', len: 4, msg: '', onDone: null, attempts: 0, until: 0, hiddenAt: 0, bioAvail: false, bioBusy: false };
const lockEl = $('#lock');

function saveLock() {
  try { localStorage.setItem(LOCK_KEY, JSON.stringify(lockCfg)); } catch (e) { /* sin espacio */ }
}
async function hashPin(pin, salt) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}:${pin}`));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (str) => Uint8Array.from(atob(str), (c) => c.charCodeAt(0));
async function bioAvailable() {
  try { return !!(window.PublicKeyCredential && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()); }
  catch (e) { return false; }
}
async function bioRegister() {
  const cred = await navigator.credentials.create({
    publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      rp: { name: 'Mis Finanzas' },
      user: { id: crypto.getRandomValues(new Uint8Array(16)), name: 'Mis Finanzas', displayName: 'Mis Finanzas' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'preferred' },
      attestation: 'none',
      timeout: 60000,
    },
  });
  lockCfg.credId = b64(cred.rawId);
  saveLock();
}
async function bioUnlock(auto = false) {
  if (!lockCfg.credId || lockUI.bioBusy || lockUI.mode !== 'unlock') return;
  lockUI.bioBusy = true;
  try {
    await navigator.credentials.get({
      publicKey: {
        challenge: crypto.getRandomValues(new Uint8Array(32)),
        allowCredentials: [{ type: 'public-key', id: unb64(lockCfg.credId) }],
        userVerification: 'required',
        timeout: 60000,
      },
    });
    hideLock();
  } catch (e) {
    if (!auto && lockUI.mode) { lockUI.msg = `No se pudo usar ${bioName()}. Ingresa tu código.`; drawLock(); }
  } finally {
    lockUI.bioBusy = false;
  }
}
const bioName = () => (/iPhone|iPad|Mac/.test(navigator.userAgent) ? 'Face ID / Touch ID' : 'huella o rostro');

function showLock(mode, opts = {}) {
  lockUI.mode = mode;
  lockUI.buf = '';
  lockUI.msg = opts.msg || '';
  lockUI.onDone = opts.onDone || null;
  lockUI.len = mode === 'setup1' ? opts.len || 4 : mode === 'setup2' ? lockUI.len : lockCfg.len;
  lockEl.hidden = false;
  document.body.classList.add('is-locked');
  drawLock();
  if (mode === 'unlock' && lockCfg.credId && document.visibilityState === 'visible') setTimeout(() => bioUnlock(true), 300);
}
function hideLock() {
  lockEl.hidden = true;
  lockEl.innerHTML = '';
  lockUI.mode = null;
  lockUI.buf = '';
  lockUI.attempts = 0;
  document.body.classList.remove('is-locked');
}
function lockNow() {
  if (lockCfg.enabled && lockUI.mode !== 'unlock') { closeSheet(); showLock('unlock'); }
}

function drawLock() {
  const m = lockUI.mode;
  const titles = {
    unlock: ['Mis Finanzas', 'Ingresa tu código'],
    setup1: ['Crea tu código', `Elige ${lockUI.len} números que recuerdes`],
    setup2: ['Confirma tu código', 'Escríbelo de nuevo'],
    verify: ['Código actual', 'Ingresa tu código para continuar'],
  };
  const [title, sub] = titles[m];
  const wait = Math.max(0, Math.ceil((lockUI.until - Date.now()) / 1000));
  const dots = Array.from({ length: lockUI.len }, (_, i) => `<span class="${i < lockUI.buf.length ? 'on' : ''}"></span>`).join('');
  const key = (k, label = k) => `<button class="key" data-action="pin-key" data-k="${k}" aria-label="${label}">${label}</button>`;
  const bioKey = m === 'unlock' && lockCfg.credId
    ? `<button class="key key-text" data-action="pin-bio" aria-label="Desbloquear con ${bioName()}">${/iPhone|iPad/.test(navigator.userAgent) ? '🙂' : '🔐'}</button>`
    : '<span></span>';
  lockEl.innerHTML = `<div class="lock-inner">
    <img class="lock-logo" src="icons/apple-touch-icon.png" alt="" width="64" height="64">
    <h2>${esc(title)}</h2>
    <p class="sub">${esc(sub)}</p>
    <div class="pin-dots" id="pinDots" aria-label="${lockUI.buf.length} de ${lockUI.len} dígitos">${dots}</div>
    <p class="lock-msg" role="alert">${wait ? `Demasiados intentos. Espera ${wait} s.` : esc(lockUI.msg)}</p>
    <div class="keypad">
      ${['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((k) => key(k)).join('')}
      ${bioKey}${key('0')}<button class="key key-text" data-action="pin-key" data-k="del" aria-label="Borrar">⌫</button>
    </div>
    <div class="lock-foot">
      ${m === 'unlock' ? `${lockCfg.credId ? `<button class="link" data-action="pin-bio">Usar ${bioName()}</button>` : ''}
        <button class="link" data-action="pin-forgot">¿Olvidaste tu código?</button>` : ''}
      ${m === 'setup1' ? `<button class="link" data-action="pin-len">Usar código de ${lockUI.len === 4 ? 6 : 4} dígitos</button>` : ''}
      ${m !== 'unlock' ? '<button class="link" data-action="pin-cancel">Cancelar</button>' : ''}
    </div>
  </div>`;
  if (wait) setTimeout(drawLock, 1000);
}
function shakeDots() {
  const d = $('#pinDots');
  if (!d) return;
  d.classList.remove('shake'); void d.offsetWidth; d.classList.add('shake');
  if (navigator.vibrate) navigator.vibrate(120);
}

async function pinKey(k) {
  if (!lockUI.mode || Date.now() < lockUI.until) return;
  if (k === 'del') lockUI.buf = lockUI.buf.slice(0, -1);
  else if (lockUI.buf.length < lockUI.len) lockUI.buf += k;
  lockUI.msg = '';
  drawLock();
  if (lockUI.buf.length < lockUI.len) return;
  const pin = lockUI.buf;
  const m = lockUI.mode;
  if (m === 'setup1') {
    lockUI.first = pin;
    showLock('setup2', { onDone: lockUI.onDone });
    return;
  }
  if (m === 'setup2') {
    if (pin !== lockUI.first) { lockUI.first = ''; showLock('setup1', { len: lockUI.len, msg: 'Los códigos no coinciden. Inténtalo de nuevo.', onDone: lockUI.onDone }); shakeDots(); return; }
    lockCfg.salt = b64(crypto.getRandomValues(new Uint8Array(16)));
    lockCfg.hash = await hashPin(pin, lockCfg.salt);
    lockCfg.len = lockUI.len;
    lockCfg.enabled = true;
    saveLock();
    const done = lockUI.onDone;
    hideLock();
    render();
    if (done) done(); else toast('🔒 Código de bloqueo activado');
    return;
  }
  // unlock / verify
  const ok = (await hashPin(pin, lockCfg.salt)) === lockCfg.hash;
  if (ok) {
    const done = lockUI.onDone;
    hideLock();
    if (done) done();
    return;
  }
  lockUI.attempts++;
  lockUI.buf = '';
  lockUI.msg = 'Código incorrecto';
  if (lockUI.attempts >= 5) { lockUI.until = Date.now() + 30000; lockUI.attempts = 0; }
  drawLock();
  shakeDots();
}

function renderLockCard() {
  if (!lockCfg.enabled) {
    return `<p class="sub">Pide un código ${lockUI.bioAvail ? `(o ${bioName()}) ` : ''}cada vez que abras la app, para que nadie más vea tus finanzas.</p>
      <div class="btn-row"><button class="btn primary" data-action="lock-setup">🔒 Activar código de bloqueo</button></div>`;
  }
  const delays = [[0, 'Al salir'], [1, '1 min'], [5, '5 min'], [15, '15 min']];
  return `<div class="status" style="color:var(--pos-ink)">🔒 Bloqueo activado · código de ${lockCfg.len} dígitos</div>
    <div class="field" style="margin-top:12px"><span class="lbl">Pedir el código</span><div class="seg">
      ${delays.map(([v, l]) => `<button class="${+lockCfg.delay === v ? 'on' : ''}" data-action="lock-delay" data-v="${v}">${l}</button>`).join('')}</div>
      <div class="note" style="margin-top:2px">Tiempo fuera de la app antes de volver a pedir el código. Siempre se pide al abrirla.</div></div>
    ${lockUI.bioAvail ? `<div class="switch-row"><span><b>Desbloquear con ${bioName()}</b><br><span class="small muted">El código sigue funcionando como respaldo</span></span>
      <label class="switch"><input type="checkbox" id="lockBio" ${lockCfg.credId ? 'checked' : ''}><span></span></label></div>` : ''}
    <div class="btn-row"><button class="btn sm" data-action="lock-now">Bloquear ahora</button><button class="btn sm" data-action="lock-change">Cambiar código</button></div>
    <div class="btn-row"><button class="btn sm danger" data-action="lock-off">Desactivar bloqueo</button></div>
    <p class="note">Si olvidas el código tendrás que borrar los datos de este iPhone para entrar. Con la copia automática en Google Drive activa, se recuperan solos.</p>`;
}

/* =========================================================
   Acciones
   ========================================================= */
const actions = {
  go: (el) => { ui.tab = el.dataset.tab; if (ui.tab !== 'movimientos') ui.filter.cat = ''; render(); window.scrollTo(0, 0); },
  month: (el) => { ui.month = addMonths(ui.month, +el.dataset.delta); ui.chartSel = null; render(); },
  'month-today': () => { ui.month = currentMonth(); ui.chartSel = null; render(); },
  add: () => openTxSheet({ type: 'egreso' }),
  'close-sheet': () => closeSheet(),
  undo: () => { const fn = toast.undo; $('#toast').hidden = true; if (fn) fn(); },

  // Dashboard
  'filter-go': (el) => { ui.tab = 'movimientos'; ui.filter = { type: el.dataset.type, q: '', cat: '' }; render(); window.scrollTo(0, 0); },
  'filter-cat': (el) => { ui.tab = 'movimientos'; ui.filter = { type: 'all', q: '', cat: el.dataset.id }; render(); window.scrollTo(0, 0); },
  'chart-sel': (el) => { ui.chartSel = +el.dataset.i; render(); },
  'toggle-table': () => { ui.showTable = !ui.showTable; render(); },
  'quick-hormiga': (el) => openTxSheet({ type: 'egreso', categoryId: el.dataset.id, kind: 'hormiga' }),
  sample: () => {
    if (db.transactions.length && !confirm('Esto reemplazará tus datos actuales por datos de ejemplo. ¿Continuar?')) return;
    const snapshot = JSON.stringify(db);
    db = sampleData(); save(); autoChargeCards(); ui.month = currentMonth(); ui.tab = 'inicio'; render(); window.scrollTo(0, 0);
    toast('Datos de ejemplo cargados', () => { db = normalize(JSON.parse(snapshot)); save(); render(); });
  },

  // Movimientos
  filter: (el) => { ui.filter.type = el.dataset.type; render(); },
  'clear-cat': () => { ui.filter.cat = ''; render(); },
  'edit-tx': (el) => {
    const t = db.transactions.find((x) => x.id === el.dataset.id);
    if (t && t.type === 'pago') openPagoSheet(t.id); else openTxSheet({ id: el.dataset.id });
  },
  'tx-card': (el) => { syncTxDraft(); sheetCtx.cardId = el.dataset.id; drawTxSheet(false); },
  'fx-card': (el) => { syncFixedDraft(); sheetCtx.cardId = el.dataset.id; drawFixedSheet(); },

  // Tarjetas de crédito
  'new-card': (el) => {
    const from = el.dataset.from;
    let returnTo = null;
    if (from === 'tx-card') { syncTxDraft(); returnTo = { ctx: { ...sheetCtx } }; }
    else if (from === 'fx-card') { syncFixedDraft(); returnTo = { ctx: { ...sheetCtx } }; }
    openCardSheet(null, returnTo);
  },
  'edit-card': (el) => openCardSheet(el.dataset.id),
  'save-card': () => saveCard(),
  'del-card': () => {
    const id = sheetCtx.id;
    const debt = cardDebt(cardById(id));
    if (debt > 0.5 && !confirm(`Esta tarjeta tiene ${money(debt)} por pagar. Si la eliminas, esa deuda ya no aparecerá. ¿Eliminarla igual?`)) return;
    withUndo('Tarjeta eliminada', () => {
    db.cards = db.cards.filter((c) => c.id !== id);
    db.fixed.forEach((f) => { if (f.cardId === id) delete f.cardId; });
    db.credits.forEach((c) => { if (c.cardId === id) delete c.cardId; });
  }); },
  'pay-card': (el) => openCardPay(el.dataset.id),
  'filter-card': (el) => { closeSheet(); ui.tab = 'movimientos'; ui.filter = { type: 'all', q: '', cat: '', card: el.dataset.id }; render(); window.scrollTo(0, 0); },
  'clear-card': () => { ui.filter.card = ''; render(); },
  'split-add': (el) => {
    syncSplits();
    const assigned = sheetCtx.splits.reduce((s, r) => s + (parseAmount(r.amount) || 0), 0);
    const rem = round2(cardPayDiff() - assigned);
    sheetCtx.splits.push({ cat: el.dataset.id || 'c-otros', amount: rem > 0 ? String(rem) : '' });
    renderCardPayDiff();
    const last = document.getElementById(`spAmt${sheetCtx.splits.length - 1}`);
    if (last) last.focus();
  },
  'split-del': (el) => { syncSplits(); sheetCtx.splits.splice(+el.dataset.i, 1); renderCardPayDiff(); },
  'save-cardpay': () => saveCardPay(),
  'save-pago': () => {
    const t = db.transactions.find((x) => x.id === sheetCtx.id);
    const amount = parseAmount(val('pgAmount'));
    if (!(amount > 0)) { toast('Ingresa un monto válido'); return; }
    t.amount = amount; t.date = val('pgDate') || t.date; t.note = val('pgNote').trim();
    save(); closeSheet(); render(); toast('Pago actualizado');
  },
  'del-pago': () => { const id = sheetCtx.id; withUndo('Pago eliminado', () => { db.transactions = db.transactions.filter((t) => t.id !== id && t.payId !== id); }); },
  'tx-type': (el) => {
    syncTxDraft();
    if (sheetCtx.type === el.dataset.v) return;
    sheetCtx.type = el.dataset.v;
    const first = sheetCtx.type === 'ahorro' ? null : catsOfType(sheetCtx.type)[0];
    sheetCtx.categoryId = first ? first.id : '';
    sheetCtx.expKind = first ? first.kind : 'variable';
    drawTxSheet(false);
  },
  'tx-withdraw': (el) => { syncTxDraft(); sheetCtx.withdraw = el.dataset.v === '1'; if (sheetCtx.withdraw) sheetCtx.opening = false; drawTxSheet(false); },
  'tx-goal': (el) => { syncTxDraft(); sheetCtx.goalId = el.dataset.id; drawTxSheet(false); },
  'add-saving': () => openTxSheet({ type: 'ahorro' }),
  'new-credit-from-tx': () => {
    syncTxDraft();
    const d = sheetCtx;
    const preset = { total: d.amount, name: d.note, categoryId: d.categoryId };
    closeSheet();
    openCreditSheet(null, preset);
  },
  'tx-kind': (el) => { syncTxDraft(); sheetCtx.expKind = el.dataset.v; drawTxSheet(false); },
  'tx-cat': (el) => {
    syncTxDraft();
    sheetCtx.categoryId = el.dataset.id;
    if (sheetCtx.type === 'egreso') sheetCtx.expKind = catById(el.dataset.id).kind || 'variable';
    drawTxSheet(false);
  },
  'save-tx': () => saveTx(),
  'dup-tx': () => {
    const t = db.transactions.find((x) => x.id === sheetCtx.id);
    db.transactions.push({ ...t, id: uid(), created: Date.now(), date: todayISO(), fixedId: undefined });
    save(); closeSheet(); ui.month = currentMonth(); render(); toast('Movimiento duplicado para hoy');
  },
  'del-tx': () => { const id = sheetCtx.id; withUndo('Movimiento eliminado', () => { db.transactions = db.transactions.filter((t) => t.id !== id); }); },

  // Saldo inicial
  'edit-initial': () => openInitialSheet(),
  'save-initial': () => {
    const v = val('ibAmount').trim();
    const n = v ? parseAmount(v) : 0;
    if (!Number.isFinite(n)) { toast('Ingresa un monto válido'); return; }
    db.settings.initialBalance = n;
    save(); closeSheet(); render(); toast('Saldo inicial guardado');
  },

  // Compras en cuotas
  'new-credit': () => openCreditSheet(null),
  'edit-credit': (el) => openCreditSheet(el.dataset.id),
  'cr-kind': (el) => {
    const v = readCreditForm();
    sheetCtx.ckind = el.dataset.v;
    if (sheetCtx.firstAuto) v.firstMonth = defaultFirstMonth(sheetCtx.ckind);
    drawCreditSheet(v);
  },
  'cr-int': (el) => { const v = readCreditForm(); sheetCtx.withInterest = el.dataset.v === '1'; if (!sheetCtx.withInterest) v.rate = ''; drawCreditSheet(v); },
  'cr-auto': () => { sheetCtx.manual = false; recalcCredit(); },
  'save-credit': () => saveCredit(),
  'toggle-credit': (el) => {
    const c = db.credits.find((x) => x.id === el.dataset.id);
    if (!c) return;
    const t = creditTxIn(c, ui.month);
    if (t) {
      db.transactions = db.transactions.filter((x) => x !== t);
      if (c.cardId && ui.month === currentMonth()) c.skip = ui.month;
      save(); render(); toast('Pago de cuota deshecho');
    } else payCredit(c, ui.month);
  },
  'credit-pay-next': () => { const c = db.credits.find((x) => x.id === sheetCtx.id); closeSheet(); payCredit(c, ui.month); },
  'credit-undo-last': () => {
    const c = db.credits.find((x) => x.id === sheetCtx.id);
    const last = creditTxs(c).sort(byDateDesc)[0];
    if (!last) return;
    withUndo('Último pago deshecho', () => { db.transactions = db.transactions.filter((t) => t !== last); });
  },
  'del-credit': () => { const id = sheetCtx.id; withUndo('Compra en cuotas eliminada', () => { db.credits = db.credits.filter((c) => c.id !== id); }); },

  // Fijos
  'new-fixed': () => openFixedSheet(null),
  'edit-fixed': (el) => openFixedSheet(el.dataset.id),
  'toggle-fixed': (el) => toggleFixed(el.dataset.id),
  'pay-all': () => {
    const pend = fixedStatus(ui.month).filter((x) => !x.tx && x.f.type === 'egreso');
    if (!confirm(`¿Registrar ${pend.length} gastos fijos como pagados en ${monthName(ui.month)}?`)) return;
    pend.forEach(({ f }) => db.transactions.push({ id: uid(), created: Date.now(), type: 'egreso', amount: f.amount, categoryId: f.categoryId, kind: 'fijo', note: f.name, fixedId: f.id, date: `${ui.month}-${pad(Math.min(f.day || 1, daysInMonth(ui.month)))}` }));
    save(); render(); toast('Gastos fijos registrados ✓');
  },
  'fx-type': (el) => {
    syncFixedDraft();
    sheetCtx.type = el.dataset.v;
    const c = sheetCtx.type === 'ahorro' ? null : catsOfType(sheetCtx.type).find((x) => x.kind === 'fijo') || catsOfType(sheetCtx.type)[0];
    sheetCtx.categoryId = c ? c.id : '';
    drawFixedSheet();
  },
  'fx-cat': (el) => { syncFixedDraft(); sheetCtx.categoryId = el.dataset.id; drawFixedSheet(); },
  'fx-goal': (el) => { syncFixedDraft(); sheetCtx.goalId = el.dataset.id; drawFixedSheet(); },
  'save-fixed': () => saveFixed(),
  'del-fixed': () => { const id = sheetCtx.id; withUndo('Fijo eliminado', () => { db.fixed = db.fixed.filter((f) => f.id !== id); }); },

  // Metas
  'new-goal': () => openGoalSheet(null),
  'edit-goal': (el) => openGoalSheet(el.dataset.id),
  'goal-emoji': (el) => {
    sheetCtx.emoji = el.dataset.v;
    document.querySelectorAll('#goalEmojis .chip').forEach((b) => b.classList.toggle('on', b.dataset.v === el.dataset.v));
  },
  'save-goal': () => saveGoal(),
  'del-goal': () => {
    const id = sheetCtx.id;
    withUndo('Meta eliminada (sus ahorros siguen en tu total)', () => {
      db.goals = db.goals.filter((g) => g.id !== id);
      db.transactions.forEach((t) => { if (t.goalId === id) delete t.goalId; });
      db.fixed.forEach((f) => { if (f.goalId === id) delete f.goalId; });
    });
  },
  contrib: (el) => openTxSheet({ type: 'ahorro', goalId: el.dataset.id, withdraw: el.dataset.sign === '-1' }),

  // Categorías
  'new-cat': (el) => { if (sheetCtx && sheetCtx.kind === 'tx') syncTxDraft(); openCatSheet(null, el.dataset.type); },
  'edit-cat': (el) => openCatSheet(el.dataset.id),
  'cat-type': (el) => { sheetCtx.type = el.dataset.v; drawCatSheet(null); },
  'cat-kind': (el) => {
    sheetCtx.expKind = el.dataset.v;
    sheet.querySelectorAll('[data-action="cat-kind"]').forEach((b) => b.classList.toggle('on', b.dataset.v === el.dataset.v));
  },
  'save-cat': () => saveCat(),
  'del-cat': () => { const id = sheetCtx.id; withUndo('Categoría eliminada', () => { db.categories = db.categories.filter((c) => c.id !== id); }); },

  // Copia en Google Drive y recordatorio
  'snooze-backup': () => {
    db.settings.backupSnoozeUntil = new Date(Date.now() + 3 * 864e5).toISOString();
    save(); render(); toast('Te lo recordaré en 3 días');
  },
  'cloud-goto': () => { ui.tab = 'ajustes'; render(); const c = $('#cloudCard'); if (c) c.scrollIntoView({ block: 'center' }); },
  'cloud-guide': () => openCloudGuide(),
  'cloud-copy': () => copyCloudCode(),
  'cloud-share': () => {
    const t = $('#cloudCode');
    if (t && navigator.share) navigator.share({ title: 'Código Mis Finanzas', text: t.value }).catch(() => {});
    else copyCloudCode();
  },
  'cloud-connect': () => cloudConnect(),
  'cloud-push': async () => { await cloudPush(); if (cloudState.status === 'ok') toast('Guardado en Google Drive ✓'); },
  'cloud-retry': () => cloudCheck(),
  'cloud-restore': () => cloudRestore(),
  'cloud-copy-key': () => copyText(cloud.key, 'Clave copiada'),
  'cloud-disconnect': () => {
    if (!confirm('¿Desconectar la copia automática? Tus datos quedan en este iPhone y la copia existente sigue en tu Google Drive.')) return;
    cloud.url = ''; cloud.lastSyncedAt = ''; saveSync();
    cloudState.status = 'off'; cloudState.checked = false;
    render(); toast('Copia automática desactivada');
  },
  'conflict-remote': () => { const r = sheetCtx.remote; closeSheet(); applyCloud(r, 'Datos de Google Drive cargados ✓'); },
  'conflict-local': async () => { closeSheet(); cloudState.checked = true; await cloudPush(); if (cloudState.status === 'ok') toast('Se guardaron en Google Drive los datos de este iPhone ✓'); },

  // Ajustes
  theme: (el) => { db.settings.theme = el.dataset.v; save(); render(); },

  // Bloqueo
  'pin-key': (el) => pinKey(el.dataset.k),
  'pin-bio': () => bioUnlock(),
  'pin-len': () => showLock('setup1', { len: lockUI.len === 4 ? 6 : 4, onDone: lockUI.onDone }),
  'pin-cancel': () => hideLock(),
  'pin-forgot': () => {
    const drive = cloudOn();
    if (!confirm(`Sin el código, la única forma de entrar es borrar los datos de la app en este iPhone.${drive ? ' Como tienes la copia automática en Google Drive, se recuperarán al abrirla de nuevo.' : ' Si tienes un respaldo, podrás importarlo después.'}

¿Borrar los datos de este dispositivo?`)) return;
    if (!drive && !confirm('Esto no se puede deshacer. ¿Seguro?')) return;
    try { localStorage.removeItem(STORE_KEY); localStorage.removeItem(LOCK_KEY); } catch (e) { /* nada */ }
    location.reload();
  },
  'lock-setup': () => showLock('setup1', {
    len: 4,
    onDone: () => {
      toast('🔒 Código de bloqueo activado');
      if (lockUI.bioAvail) setTimeout(() => { const c = $('#lockCard'); if (c) c.scrollIntoView({ block: 'center' }); }, 50);
    },
  }),
  'lock-delay': (el) => { lockCfg.delay = +el.dataset.v; saveLock(); render(); },
  'lock-now': () => lockNow(),
  'lock-change': () => showLock('verify', { onDone: () => showLock('setup1', { len: lockCfg.len, onDone: () => toast('Código cambiado ✓') }) }),
  'lock-off': () => showLock('verify', {
    onDone: () => {
      lockCfg.enabled = false; lockCfg.hash = ''; lockCfg.salt = ''; lockCfg.credId = '';
      saveLock(); render(); toast('Bloqueo desactivado');
    },
  }),
  'export-json': () => exportJSON(),
  'export-csv': () => exportCSV(),
  'import-json': () => $('#importFile').click(),
  reset: () => {
    if (!confirm(`¿Borrar TODOS tus datos?${cloudOn() ? ' También se borrarán de la copia en Google Drive (el historial diario se conserva).' : ''} Te recomendamos exportar un respaldo antes.`)) return;
    const snapshot = JSON.stringify(db);
    const keep = { currency: db.settings.currency, theme: db.settings.theme };
    db = freshDB(); Object.assign(db.settings, keep); save(); ui.tab = 'inicio'; render();
    toast('Datos borrados', () => { db = normalize(JSON.parse(snapshot)); save(); render(); });
  },
};

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const fn = actions[el.dataset.action];
  if (fn) { e.preventDefault(); fn(el, e); }
});

document.addEventListener('input', (e) => {
  if (e.target.closest && e.target.closest('[data-credit]')) recalcCredit(e.target.id);
  if (e.target.id === 'cpAmount') { syncSplits(); renderCardPayDiff(); }
  if (e.target.dataset && e.target.dataset.split !== undefined) updateSplitRemain();
  if (e.target.dataset.input === 'search') {
    ui.filter.q = e.target.value;
    $('#txList').innerHTML = renderTxList();
  }
});

document.addEventListener('change', async (e) => {
  if (e.target.id === 'crFirst') { recalcCredit('crFirst'); return; }
  if (e.target.id === 'crCard') {
    if (e.target.value === '__new') {
      const v = readCreditForm();
      openCardSheet(null, { ctx: { ...sheetCtx }, v });
    } else { const v = readCreditForm(); sheetCtx.cardId = v.cardId; drawCreditSheet(v); }
    return;
  }
  if (e.target.id === 'lockBio') {
    if (e.target.checked) {
      try { await bioRegister(); toast(`${bioName()} activado ✓`); }
      catch (err) { e.target.checked = false; toast(`No se pudo activar ${bioName()}`); }
    } else { lockCfg.credId = ''; saveLock(); toast(`${bioName()} desactivado`); }
    return;
  }
  const key = e.target.dataset.setting;
  if (!key) return;
  let v = e.target.value;
  if (key === 'savingsGoalPct') v = Math.max(0, Math.min(100, parseInt(v, 10) || 0));
  if (key === 'initialBalance') v = parseAmount(v) || 0;
  db.settings[key] = v;
  save(); render();
  toast('Ajuste guardado');
});

document.addEventListener('keydown', (e) => {
  if (lockUI.mode) {
    if (/^\d$/.test(e.key)) { e.preventDefault(); pinKey(e.key); }
    else if (e.key === 'Backspace') { e.preventDefault(); pinKey('del'); }
    return;
  }
  if (e.key === 'Escape' && !sheet.hidden) closeSheet();
  if (e.key === 'Enter' && !sheet.hidden && e.target.matches('input:not([type=checkbox])')) {
    const btn = sheet.querySelector('.sheet-head .link.strong');
    if (btn) { e.preventDefault(); btn.click(); }
  }
});

$('#importFile').addEventListener('change', (e) => {
  const f = e.target.files && e.target.files[0];
  if (f) importJSON(f);
  e.target.value = '';
});

// Mantener el mes actual al volver a la app tras días sin abrirla
let lastActiveMonth = currentMonth();
document.addEventListener('visibilitychange', () => {
  if (lockCfg.enabled) {
    if (document.visibilityState === 'hidden') {
      lockUI.hiddenAt = Date.now();
      if (+lockCfg.delay === 0) lockNow();
    } else if (lockUI.mode !== 'unlock' && Date.now() - lockUI.hiddenAt >= lockCfg.delay * 60000) lockNow();
    else if (lockUI.mode === 'unlock' && lockCfg.credId) setTimeout(() => bioUnlock(true), 300);
  }
  if (document.visibilityState === 'hidden' && cloudOn() && cloudState.pending) cloudPush();
  if (document.visibilityState === 'visible') {
    const check = cloudOn() && Date.now() - cloudState.lastCheck > 60000 ? cloudCheck() : Promise.resolve();
    check.then(() => { if (autoChargeCards()) render(); });
  }
  if (document.visibilityState === 'visible' && currentMonth() !== lastActiveMonth) {
    if (ui.month === lastActiveMonth) ui.month = currentMonth();
    lastActiveMonth = currentMonth();
    render();
  }
});

/* =========================================================
   Inicio
   ========================================================= */
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
if (lockCfg.enabled) showLock('unlock');
render();
bioAvailable().then((ok) => { lockUI.bioAvail = ok; if (ui.tab === 'ajustes') render(); });
// Primero comparar con Google Drive (si está activo) y después cargar suscripciones y cuotas a las tarjetas
(cloudOn() ? cloudCheck() : Promise.resolve()).then(() => { if (autoChargeCards()) render(); });
window.addEventListener('online', () => { if (cloudOn() && cloudState.status === 'error') cloudCheck(); });

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
