import { END_DATE, NEVER, ANSWERS, BET_PRICE, toDay, fromDay } from './rules.js';

// ---------- Google Form settings ----------
// Fill these in from the form's "Get pre-filled link" (see _README.md in this folder).
// Until FORM.url is set, the sign-up button stays disabled.
const FORM = {
  url: 'https://docs.google.com/forms/d/e/1FAIpQLSeLN8u1zWcR97ik9b4qfULe-UcrcEMPNQd5BDJ6L0uc_7mC9w/viewform',
  dateEntry: 'entry.462800498',    // "Date choice" question
  answerEntry: 'entry.481457908',  // "P = NP or P ≠ NP?" question
};
// These must match the Answer question's choices in the form exactly.
const FORM_CHOICES = { 'P=NP': 'P = NP', 'P!=NP': 'P ≠ NP', [NEVER]: 'Not resolved by March 12, 2027' };

// Which answer goes above the timeline's line, and which below.
const TOP = 'P!=NP';
const BOTTOM = 'P=NP';
const sideClass = (answer) => (answer === 'P=NP' ? 'eq' : 'neq');

const $ = (id) => document.getElementById(id);
const chartEl = $('chart');
const tooltip = $('tooltip');
const dialog = $('dialog');
const form = $('bet-form');
const dateInput = $('date');
const message = $('message');
const submitBtn = $('submit');

const localToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const TODAY = localToday();
const TODAY_DAY = toDay(TODAY);
const END_DAY = toDay(END_DATE);
let bets = [];
let layout = null; // geometry from the last render, used for hit-testing
let hover = null;  // { day, answer } under the pointer
let pendingNever = false;

dateInput.min = TODAY;
dateInput.max = END_DATE;

const fmt = (iso, opts = { month: 'short', day: 'numeric', year: 'numeric' }) =>
  new Date(iso + 'T12:00:00Z').toLocaleDateString(undefined, { ...opts, timeZone: 'UTC' });
const fmtLong = (iso) => fmt(iso, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const money = (n) => `$${n.toLocaleString()}`;

// Paid bets are solid; tentative (unpaid) bets are faded with a solid outline.
const dotStyle = (b, color) => b.paid
  ? `fill="${color}"`
  : `fill="${color}" fill-opacity="0.3" stroke="${color}" stroke-width="1.25"`;

function renderPool() {
  const paid = bets.filter((b) => b.paid).length;
  const tentative = bets.length - paid;
  $('pool').innerHTML = `<strong>${money(paid * BET_PRICE)}</strong> in the pool` +
    (tentative ? ` · ${money(tentative * BET_PRICE)} more tentative (${plural(tentative, 'unpaid bet')})` : '');
}

// ---------- Timeline ----------

function render() {
  const W = Math.max(300, chartEl.clientWidth);
  const narrow = W < 560;
  const pad = { l: narrow ? 8 : 52, r: 8 };
  const dated = bets.filter((b) => b.date !== NEVER);
  const never = bets.filter((b) => b.date === NEVER);

  // "After Mar 12" column to the right of the timeline.
  const colW = narrow ? 64 : 104;
  const colGap = 12;
  const plotR = W - pad.r - colW - colGap;
  const colX = plotR + colGap;

  const startDay = Math.min(TODAY_DAY, ...dated.map((b) => toDay(b.date)));
  const nDays = END_DAY - startDay + 1;
  const dayW = (plotR - pad.l) / nDays;
  const x = (day) => pad.l + (day - startDay) * dayW;

  // Stack bets per day, per side.
  const stacks = { 'P=NP': new Map(), 'P!=NP': new Map() };
  for (const b of dated) { // stacked in the order they appear in bets.json
    const m = stacks[b.answer];
    if (!m) continue;
    const d = toDay(b.date);
    if (!m.has(d)) m.set(d, []);
    m.get(d).push(b);
  }
  // Dots may overlap neighbouring days slightly on a long timeline, so they stay visible.
  const r = Math.max(3.5, Math.min(6, dayW / 2 - 0.5));
  const step = r * 2 + 2;
  const tallest = (m) => Math.max(0, ...[...m.values()].map((v) => v.length));
  // Never-bets fill a grid centred on the axis (with room for a ghost dot).
  const nStep = 14;
  const perRow = Math.max(1, Math.floor((colW - 8) / nStep));
  const neverRows = Math.ceil((never.length + 1) / perRow);
  const neverHalf = (neverRows * nStep) / 2 + 12;
  const sideH = (m) => Math.max(80, (tallest(m) + 1) * step + 16, neverHalf);
  const topH = sideH(stacks[TOP]);
  const botH = sideH(stacks[BOTTOM]);
  const axisY = 8 + topH;
  const labelsY = axisY + botH + 16;
  const H = labelsY + 8;
  const dotY = (answer, i) => answer === TOP ? axisY - 10 - r - i * step : axisY + 10 + r + i * step;
  const neverPos = (i) => {
    const rowLen = Math.min(perRow, never.length + 1);
    const left = colX + (colW - rowLen * nStep) / 2 + nStep / 2;
    return { cx: left + (i % perRow) * nStep, cy: axisY - ((neverRows - 1) * nStep) / 2 + Math.floor(i / perRow) * nStep };
  };

  layout = { W, startDay, nDays, dayW, pad, plotR, colX, colW, axisY, top: 8, bottom: axisY + botH, stacks, never };

  const parts = [];

  // "After Mar 12" column.
  parts.push(`<rect x="${colX}" y="8" width="${colW}" height="${topH + botH}" rx="6"
    fill="var(--never)" opacity="${hover?.never ? 0.16 : 0.07}"/>`);
  parts.push(`<text x="${colX + colW / 2}" y="${labelsY}" text-anchor="middle">${narrow ? 'After' : 'After Mar 12'}</text>`);
  never.forEach((b, i) => {
    const { cx, cy } = neverPos(i);
    parts.push(`<circle cx="${cx}" cy="${cy}" r="5" ${dotStyle(b, 'var(--never)')}/>`);
  });
  if (hover?.never) {
    const { cx, cy } = neverPos(never.length);
    parts.push(`<circle cx="${cx}" cy="${cy}" r="5" fill="none" stroke="var(--never)" stroke-width="1.5" stroke-dasharray="2 2"/>`);
  }

  // Halves (clickable areas) and past shading.
  const futureX = x(Math.max(startDay, TODAY_DAY));
  for (const [answer, y, h] of [[TOP, 8, topH], [BOTTOM, axisY, botH]]) {
    const active = hover && hover.answer === answer;
    parts.push(`<rect x="${futureX}" y="${y}" width="${plotR - futureX}" height="${h}"
      fill="var(${answer === 'P=NP' ? '--eq' : '--neq'})" opacity="${active ? 0.1 : 0.04}"/>`);
  }
  if (futureX > pad.l) {
    parts.push(`<rect x="${pad.l}" y="8" width="${futureX - pad.l}" height="${topH + botH}" fill="var(--grid)" opacity="0.6"/>`);
  }

  // Ticks: 1st and 15th of each month (just the 1st on narrow screens), plus the end date.
  const tickDays = [];
  for (let d = startDay; d <= END_DAY; d++) {
    const dom = +fromDay(d).slice(8, 10);
    if (dom === 1 || (!narrow && dom === 15)) tickDays.push(d);
  }
  for (const d of tickDays) {
    const iso = fromDay(d);
    const gx = x(d);
    parts.push(`<line x1="${gx}" x2="${gx}" y1="8" y2="${axisY + botH}" stroke="var(--grid)"/>`);
    if (plotR - gx > 60) { // leave room for the end-date label
      const label = iso.slice(5) === '01-01' ? fmt(iso, { month: 'short', year: 'numeric' })
        : fmt(iso, { month: 'short', day: 'numeric' });
      parts.push(`<text x="${gx}" y="${labelsY}" text-anchor="middle">${label}</text>`);
    }
  }
  parts.push(`<text x="${plotR}" y="${labelsY}" text-anchor="end">Mar 12</text>`);

  // Today marker.
  const tx = x(TODAY_DAY);
  parts.push(`<line x1="${tx}" x2="${tx}" y1="8" y2="${axisY + botH}" stroke="var(--muted)" stroke-dasharray="2 3"/>`);
  if (tickDays.every((d) => x(d) - tx > 60 || tx - x(d) > 30)) {
    parts.push(`<text x="${tx}" y="${labelsY}" text-anchor="start">Today</text>`);
  }

  // Axis and side labels.
  parts.push(`<line x1="${pad.l}" x2="${plotR}" y1="${axisY}" y2="${axisY}" stroke="var(--text)" stroke-width="1.5"/>`);
  if (!narrow) {
    parts.push(`<text x="${pad.l - 8}" y="${axisY - 10}" text-anchor="end" class="side ${sideClass(TOP)}">${ANSWERS[TOP]}</text>`);
    parts.push(`<text x="${pad.l - 8}" y="${axisY + 20}" text-anchor="end" class="side ${sideClass(BOTTOM)}">${ANSWERS[BOTTOM]}</text>`);
  } else {
    parts.push(`<text x="${plotR - 4}" y="22" text-anchor="end" class="side ${sideClass(TOP)}">${ANSWERS[TOP]}</text>`);
    parts.push(`<text x="${plotR - 4}" y="${axisY + botH - 8}" text-anchor="end" class="side ${sideClass(BOTTOM)}">${ANSWERS[BOTTOM]}</text>`);
  }

  // Bet dots.
  for (const answer of ['P=NP', 'P!=NP']) {
    const color = answer === 'P=NP' ? 'var(--eq)' : 'var(--neq)';
    for (const [d, list] of stacks[answer]) {
      list.forEach((b, i) => {
        parts.push(`<circle cx="${x(d) + dayW / 2}" cy="${dotY(answer, i)}" r="${r}" ${dotStyle(b, color)}/>`);
      });
    }
  }

  // Ghost dot where your bet would go.
  if (hover && !hover.never) {
    const n = stacks[hover.answer].get(hover.day)?.length || 0;
    const color = hover.answer === 'P=NP' ? 'var(--eq)' : 'var(--neq)';
    const cx = x(hover.day) + dayW / 2;
    parts.push(`<line x1="${cx}" x2="${cx}" y1="8" y2="${axisY + botH}" stroke="${color}" opacity="0.35"/>`);
    parts.push(`<circle cx="${cx}" cy="${dotY(hover.answer, n)}" r="${r}" fill="none" stroke="${color}"
      stroke-width="1.5" stroke-dasharray="2 2"/>`);
  }

  chartEl.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img"
    aria-label="Timeline of bets from today to March 12, 2027. ${ANSWERS[TOP]} bets above the line, ${ANSWERS[BOTTOM]} below, not resolved by March 12 on the right.">${parts.join('')}</svg>`;

  const eq = dated.filter((b) => b.answer === 'P=NP').length;
  $('summary').textContent = bets.length
    ? `${plural(bets.length, 'bet')} so far: ${dated.length - eq} on P ≠ NP, ${eq} on P = NP, ${never.length} on not resolved by Mar 12.`
    : 'No bets yet. Be the first!';
  renderPool();
}

// Map a pointer event to { day, answer }, { never: true }, or null.
function hitTest(e) {
  const svg = chartEl.querySelector('svg');
  if (!svg || !layout) return null;
  const rect = svg.getBoundingClientRect();
  const scale = layout.W / rect.width;
  const px = (e.clientX - rect.left) * scale;
  const py = (e.clientY - rect.top) * scale;
  if (py < layout.top || py > layout.bottom) return null;
  if (px >= layout.colX && px <= layout.colX + layout.colW) return { never: true };
  const i = Math.floor((px - layout.pad.l) / layout.dayW);
  if (i < 0 || i >= layout.nDays) return null;
  return { day: layout.startDay + i, answer: py < layout.axisY ? TOP : BOTTOM };
}

function showTip(e, html) {
  const card = tooltip.parentElement.getBoundingClientRect();
  tooltip.innerHTML = html;
  tooltip.hidden = false;
  const tw = tooltip.offsetWidth;
  let left = e.clientX - card.left + 14;
  if (left + tw > card.width - 8) left = e.clientX - card.left - tw - 14;
  tooltip.style.left = `${Math.max(4, left)}px`;
  tooltip.style.top = `${e.clientY - card.top + 16}px`;
}

chartEl.addEventListener('pointermove', (e) => {
  const h = hitTest(e);
  const canBet = h && (h.never || h.day >= TODAY_DAY);
  const next = canBet ? h : null;
  if (next?.never !== hover?.never || next?.day !== hover?.day || next?.answer !== hover?.answer) {
    hover = next;
    render();
  }
  if (!h) { tooltip.hidden = true; return; }
  const list = h.never ? layout.never : layout.stacks[h.answer].get(h.day) || [];
  const names = list.length ? `<div class="tip-names">${list.map((b) => esc(b.name) + (b.paid ? '' : ' <em>(tentative)</em>')).join(', ')}</div>` : '';
  const title = h.never ? 'Not resolved by March 12, 2027' : `${fmt(fromDay(h.day))} · ${ANSWERS[h.answer]}`;
  showTip(e, `<strong>${title}</strong>${names}
    <div class="tip-hint">${canBet ? 'Click to bet here' : 'This date has passed'}</div>`);
});
chartEl.addEventListener('pointerleave', () => {
  tooltip.hidden = true;
  if (hover) { hover = null; render(); }
});
chartEl.addEventListener('click', (e) => {
  const h = hitTest(e);
  if (!h) return;
  if (h.never) return openDialog({ never: true });
  if (h.day < TODAY_DAY) return;
  openDialog({ date: fromDay(h.day), answer: h.answer });
});

// ---------- Dialog ----------

function openDialog({ date, answer, never = false }) {
  pendingNever = never;
  $('date-fields').hidden = never;
  if (!never) {
    dateInput.value = date;
    form.elements.answer.value = answer;
  }
  message.textContent = '';
  message.className = 'message';
  updateDialogText();
  tooltip.hidden = true;
  dialog.showModal();
  submitBtn.focus();
}

const NEXT_STEP = `Continue to the sign-up form to enter your display name and email. ` +
  `Each bet is $${BET_PRICE}. Your bet will appear on the timeline once it's been added, ` +
  `and shows as tentative until it's paid.`;

function formLink() {
  if (!FORM.url) return null;
  const params = new URLSearchParams({ usp: 'pp_url' });
  if (pendingNever) {
    if (FORM.answerEntry) params.set(FORM.answerEntry, FORM_CHOICES[NEVER]);
  } else {
    const date = dateInput.value;
    if (!date || date < TODAY || date > END_DATE) return null;
    if (FORM.dateEntry) params.set(FORM.dateEntry, date);
    if (FORM.answerEntry) params.set(FORM.answerEntry, FORM_CHOICES[form.elements.answer.value]);
  }
  return `${FORM.url}?${params}`;
}

function updateDialogText() {
  if (pendingNever) {
    $('dialog-title').textContent = 'You’re betting it won’t be resolved by March 12, 2027.';
    $('dialog-detail').textContent = NEXT_STEP;
  } else {
    const date = dateInput.value;
    const answer = ANSWERS[form.elements.answer.value] || '';
    $('dialog-title').textContent = date ? `You’re betting ${answer}, resolved on ${fmtLong(date)}.` : 'Pick a date.';
    $('dialog-detail').textContent = date
      ? `You win if yours is the latest correct bet on or before the day it's resolved. ${NEXT_STEP}`
      : '';
  }
  const link = formLink();
  submitBtn.href = link || '#';
  submitBtn.setAttribute('aria-disabled', link ? 'false' : 'true');
  message.className = 'message';
  message.textContent = !FORM.url ? 'The sign-up form isn’t open yet. Check back soon!'
    : !link ? `Pick a date between ${fmt(TODAY)} and ${fmt(END_DATE)}.` : '';
}

form.addEventListener('input', updateDialogText);
form.addEventListener('change', updateDialogText);
$('cancel').addEventListener('click', () => dialog.close());
dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });

form.addEventListener('submit', (e) => e.preventDefault());
// Opening the form leaves the timeline as it was; close the popup behind it.
submitBtn.addEventListener('click', (e) => {
  if (submitBtn.getAttribute('aria-disabled') === 'true') { e.preventDefault(); return; }
  setTimeout(() => dialog.close(), 0);
});

// bets.json is edited by hand: a list of { name, date, answer, paid }.
// date is "YYYY-MM-DD" (with answer "P=NP" or "P!=NP"), or "never" (no answer).
async function loadBets() {
  try {
    const res = await fetch('bets.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error(res.status);
    const data = await res.json();
    bets = (Array.isArray(data) ? data : []).filter((b) =>
      b && typeof b.name === 'string' &&
      (b.date === NEVER || (/^\d{4}-\d{2}-\d{2}$/.test(b.date) && ANSWERS[b.answer])));
    const skipped = (Array.isArray(data) ? data.length : 0) - bets.length;
    if (skipped) console.warn(`bets.json: skipped ${skipped} entr${skipped === 1 ? 'y' : 'ies'} with a missing name, bad date or bad answer.`);
  } catch {
    $('summary').textContent = 'Could not load bets.';
    return;
  }
  render();
}

let resizeTimer;
window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(render, 100); });

render();
loadBets();
