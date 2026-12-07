// Writer core: typing, the moving sheet, storage and menus. It knows nothing about any
// particular machine — layout, artwork, controls and the mechanism come from a theme pack
// in themes/<id>/ (theme.json + theme.css + assets).
import {setupWorkMode} from './work-ui.js';
import {buildMechanism} from './mechanism.js';
import {sound, setVolume, unlock} from './sound.js';

const Q = new URLSearchParams(location.search);
const SHOT = Q.has('shot');
const $ = id => document.getElementById(id);
const stage = $('stage'), input = $('input'), ink = $('ink'), paper = $('paper'), machine = $('machine');
const STORE = 'writer.flat.v1', THEME_KEY = 'writer.theme';
const SERVER = location.protocol.startsWith('http') && !SHOT;

// ───────── theme ─────────
const themes = await (await fetch('themes/index.json')).json();
let draftTheme = null, initialText = null;
if (SERVER) {
  try { const d = await (await fetch('/api/draft')).json(); if (d.draft) { initialText = d.draft.text; draftTheme = d.draft.theme; } } catch {}
}
const legacy = {new: 'porcelain', old: 'vintage'};
let themeId = Q.get('theme') || localStorage.getItem(THEME_KEY) || legacy[draftTheme] || draftTheme || themes[0].id;
if (!themes.some(t => t.id === themeId)) themeId = themes[0].id;
const base = `themes/${themeId}/`;
const TH = await (await fetch(base + 'theme.json')).json();
await new Promise(done => { const l = $('theme-css'); l.onload = l.onerror = done; l.href = base + 'theme.css'; });
document.body.dataset.theme = themeId;
$('brand').textContent = TH.brand ?? 'writer';

// The sheet's typeface (思源宋体, bundled) must be ready before the first line is drawn.
try { await Promise.race([Promise.all(['400 24px "Writer Serif"', '600 36px "Writer Serif"'].map(f => document.fonts.load(f, '永'))), new Promise(r => setTimeout(r, 4000))]); } catch {}
const [PRINT_X, PRINT_Y] = TH.print;
const PP = TH.paper, TX = TH.text;
const MARGIN = PP.margin, MAXW = PP.w - 2 * MARGIN;
const BODY = {size: TX.body[0], adv: TX.body[1]}, TITLE = {size: TX.title[0], adv: TX.title[1]};
const {titleY: TITLE_Y, afterTitle: AFTER_TITLE, pitch: PITCH, empty: EMPTY} = TX;
const CLIP_H = PP.clipBottom - PP.clipTop;
// Two kinds of machine: 'paper' — a typewriter, the sheet moves and the print point stays;
// 'screen' — a display, the page stays put and the cursor moves; full pages flip.
const SCREEN = TH.mode === 'screen';
const SC = TH.screen || {};
if (SCREEN) { paper.style.display = 'none'; $('clip').style.zIndex = TH.inkZ ?? 4; }
Object.assign($('clip').style, {top: PP.clipTop + 'px', height: CLIP_H + 'px'});
Object.assign(paper.style, {width: PP.w + 'px', height: PP.h + 'px'});

// Theme layers, controls, gauge and the mechanism window.
const el = (tag, cls, css = {}) => { const e = document.createElement(tag); if (cls) e.className = cls; Object.assign(e.style, css); return e; };
const px = v => v + 'px';
let leverEl = null, leverSpec = null;
for (const L of TH.layers) {
  const img = el('img', 'layer', {left: px(L.x), top: px(L.y), width: px(L.w), height: px(L.h), zIndex: L.z});
  img.src = base + L.src; img.alt = ''; img.draggable = false;
  if (L.role === 'lever') { leverEl = img; leverSpec = L; img.style.transformOrigin = `${L.pivot[0]}px ${L.pivot[1]}px`; }
  machine.append(img);
}
const MB = TH.mechanism?.box;
let mv = null;
if (MB) { mv = el('canvas', '', {left: px(MB[0]), top: px(MB[1]), width: px(MB[2]), height: px(MB[3]), zIndex: 4}); mv.id = 'mv'; machine.append(mv); }
let needleEl = null;
if (TH.gauge) { needleEl = el('div', '', {left: px(TH.gauge.x), top: px(TH.gauge.y), zIndex: 6}); needleEl.id = 'needle'; needleEl.append(el('i'), el('b')); machine.append(needleEl); }
// Live text a theme draws onto its machine (an LCD, a page counter…): {page} {pages} {words} {title}.
const liveTexts = (TH.texts || []).map(T => {
  const e = el('div', 'live', {left: px(T.x), top: px(T.y), width: px(T.w), height: px(T.h), zIndex: T.z ?? 6, textAlign: T.align || 'left'});
  e.id = T.id; e.tpl = T.tpl; machine.append(e); return e;
});
// Indicator lamps: steady glow that flares on each strike.
const lamps = (TH.lamps || []).map(Lp => {
  const e = el('div', 'lamp', {left: px(Lp.x - Lp.r), top: px(Lp.y - Lp.r), width: px(Lp.r * 2), height: px(Lp.r * 2), zIndex: Lp.z ?? 6, borderRadius: '50%', pointerEvents: 'none', mixBlendMode: 'screen',
    background: `radial-gradient(circle, ${Lp.color} 0%, ${Lp.color}88 30%, transparent 70%)`, opacity: Lp.base ?? .3});
  e.spec = Lp; machine.append(e); return e;
});
let lampKick = 0;
// Decal slots: the user's own artwork (see 设置 › 贴画). Missing files simply leave the slot empty.
const decalEls = (TH.decals || []).map(D => {
  const box = el('div', 'decal', {left: px(D.x), top: px(D.y), width: px(D.w), height: px(D.h), zIndex: D.z ?? 0, pointerEvents: 'none', display: 'flex', alignItems: D.alignY || 'flex-end', justifyContent: D.alignX || 'flex-start'});
  const img = el('img', '', {maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', display: 'none', filter: D.filter || ''});
  img.onload = () => { img.style.display = 'block'; }; img.onerror = () => { img.style.display = 'none'; };
  box.append(img); machine.append(box); return {D, img};
});
function loadDecals() {
  if (!SERVER) return;
  for (const {D, img} of decalEls) img.src = `/decals/${themeId}/${D.file}?t=${Date.now()}`;
}
loadDecals();
addEventListener('focus', loadDecals);
let flashEl = null;
if (SC.flash) { flashEl = el('div', '', {left: px(SC.flash[0]), top: px(SC.flash[1]), width: px(SC.flash[2]), height: px(SC.flash[3]), zIndex: 8, pointerEvents: 'none', opacity: 0, borderRadius: px(SC.flashRadius ?? 0)}); flashEl.id = 'flash'; machine.append(flashEl); }
const controls = {};
for (const C of TH.controls) {
  const c = el(C.src ? 'img' : 'div', 'ctl', {left: px(C.x), top: px(C.y), width: px(C.w), height: px(C.h), zIndex: C.z ?? 6});
  c.id = C.id; c.dataset.kind = C.kind;
  if (C.src) { c.src = base + C.src; c.draggable = false; }
  if (C.kind === 'toggle') c.append(el('div', 'knob'));
  c.spec = C; controls[C.action] = c; machine.append(c);
}
const caret = $('caret');
Object.assign(caret.style, {left: px(PRINT_X), top: px(PRINT_Y - 13.5), zIndex: 9});
const CARET_H = parseFloat(getComputedStyle(caret).height) || 27;

// ───────── stage fit ─────────
let scale = 1, dirty = true;
const dpr = () => Math.min(2, devicePixelRatio || 1);
function fit() {
  scale = Math.min(innerWidth / 1585, innerHeight / 992);
  const ox = (innerWidth - 1585 * scale) / 2, oy = (innerHeight - 992 * scale) / 2;
  stage.style.transform = `translate(${ox}px,${oy}px) scale(${scale})`;
  ink.width = Math.round(1585 * scale * dpr()); ink.height = Math.round(CLIP_H * scale * dpr());
  Object.assign(ink.style, {width: '1585px', height: px(CLIP_H), left: '3000px'});
  mech.resize(scale, dpr());
  // Keep the hidden textarea at the print point so the IME candidate window opens there.
  Object.assign(input.style, {left: px(ox + PRINT_X * scale), top: px(oy + (PRINT_Y - 12) * scale)});
  dirty = true;
}

// Paper grain.
{
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d'), d = g.createImageData(256, 256);
  for (let i = 0; i < d.data.length; i += 4) { const v = 236 + Math.random() * 19; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
  g.putImageData(d, 0, 0);
  paper.style.setProperty('--grain', `url(${c.toDataURL()})`);
}

// ───────── text layout ─────────
const graphemes = s => Array.from(new Intl.Segmenter('zh', {granularity: 'grapheme'}).segment(s), x => x.segment);
const wide = ch => /[ᄀ-ᅟ⺀-꓏가-힣豈-﫿︰-﹏＀-｠￠-￦]|\p{Extended_Pictographic}/u.test(ch);
const hash = (a, b) => { let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be59b, 0xc2b2ae35); h ^= h >>> 13; return ((Math.imul(h, 0x27d4eb2f) >>> 0) / 4294967296); };
function layout(chars) {
  const lines = [{y: TITLE_Y, title: true, items: [], w: 0}];
  let cur = lines[0];
  const newLine = () => { cur = {y: 0, title: false, items: [], w: 0}; lines.push(cur); };
  for (const ch of chars) {
    if (ch === '\n') { newLine(); continue; }
    const m = cur.title ? TITLE : BODY, a = m.adv * (wide(ch) ? 1 : .5);
    if (cur.w + a > MAXW + .1) newLine();
    cur.items.push({ch, x: cur.w, a}); cur.w += a;
  }
  // Feed per line; an empty line takes a shorter feed.
  for (let i = 1; i < lines.length; i++) {
    const empty = !lines[i].items.length && i < lines.length - 1;
    lines[i].y = lines[i - 1].y + (lines[i - 1].title ? AFTER_TITLE : empty ? EMPTY : PITCH);
  }
  // Screen pages break between whole lines; each later page starts at the first-line slot.
  if (SCREEN) {
    let page = 0, off = 0; lines.offs = [0];
    for (const L of lines) {
      if (PP.y + L.y + off > SC.bottom) { page++; off = SC.firstY - L.y; lines.offs.push(off); }
      L.page = page;
    }
  }
  return lines;
}

// ───────── state ─────────
let printed = [], lines = layout([]), wrapPending = false, composing = false, busyUntil = 0, now = 0;
const pos = {x: 0, y: 0, tx: 0, ty: 0, rateX: 30};
const strikes = [];
let returnAt = -1e9, soundOn = true;
let viewPage = null;

function target() {
  const L = lines.at(-1);
  if (SCREEN) { pos.tx = 0; pos.ty = lines.offs[viewPage ?? L.page]; return; }
  pos.tx = PRINT_X - MARGIN - L.w - PP.x;
  pos.ty = PRINT_Y - L.y - PP.y;
  if (wrapPending) { pos.tx = PRINT_X - MARGIN - PP.x; pos.ty -= PITCH; }
}
function relayout(rate) { lines = layout(printed); target(); if (rate) pos.rateX = rate; dirty = true; updateMeta(); }
function updateMeta() {
  $('count').textContent = `${printed.filter(c => c.trim()).length} 字`;
  $('doc').textContent = lines[0].items.map(i => i.ch).join('') || '未命名';
  const two = n => String(n).padStart(2, '0');
  const page = SCREEN ? lines.at(-1).page + 1 : Math.floor(Math.max(0, lines.at(-1).y - TITLE_Y) / (PITCH * 28)) + 1;
  const pages = page, shown = SCREEN ? (viewPage ?? page - 1) + 1 : page;
  $('page').textContent = `第 ${two(shown)} 页`;
  const vars = {page: two(shown), pages: two(pages), words: printed.filter(c => c.trim()).length, title: $('doc').textContent, status: $('saved').textContent === '保存中' ? 'SAVING...' : $('saved').textContent === '未能保存' ? 'SAVE ERROR' : 'SYSTEM READY'};
  for (const e of liveTexts) e.textContent = e.tpl.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
}

const mech = MB ? buildMechanism(mv, TH.mechanism, MB) : {pressure: 0, strike() {}, carriageReturn() {}, update() {}, resize() {}};
function startStrike(ch) { strikes.push({t0: now, ch, hit: false}); if (soundOn) sound('key'); }
function startReturn() { returnAt = now; if (soundOn) sound('return'); mech.carriageReturn(); }
function pump() {
  if (now < busyUntil) return;
  const tgt = graphemes(input.value);
  let k = 0;
  while (k < printed.length && k < tgt.length && printed[k] === tgt[k]) k++;
  if (k < printed.length) { printed = printed.slice(0, k); wrapPending = false; relayout(24); if (soundOn) sound('backspace'); busyUntil = now + 50; return; }
  if (k === tgt.length || composing) return;
  if (tgt.length - k > 30) { printed = tgt.slice(0, tgt.length - 3); relayout(10); return; }
  const ch = tgt[k];
  if (SCREEN) { viewPage = null; if (ch === '\n') { printed.push(ch); relayout(); if (soundOn) sound('key'); busyUntil = now + 40; } else { startStrike(ch); busyUntil = now + 30; } return; }
  if (ch === '\n') { printed.push(ch); wrapPending = false; relayout(7); startReturn(); busyUntil = now + 480; return; }
  const L = lines.at(-1), m = L.title ? TITLE : BODY, a = m.adv * (wide(ch) ? 1 : .5);
  if (!wrapPending && L.w + a > MAXW + .1) { wrapPending = true; target(); pos.rateX = 7; startReturn(); busyUntil = now + 480; return; }
  startStrike(ch);
  busyUntil = now + 78;
}

// ───────── ink ─────────
const ctx = ink.getContext('2d');
const [IR, IG, IB] = TX.ink;
function drawInk() {
  const k = scale * dpr();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, ink.width, ink.height);
  ctx.setTransform(k, 0, 0, k, 0, -PP.clipTop * k);
  const x0 = PP.x + pos.x + MARGIN, y0 = PP.y + pos.y;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const shownPage = SCREEN ? (viewPage ?? lines.at(-1).page) : -1;
  for (const L of lines) {
    if (SCREEN && L.page !== shownPage) continue;
    const y = y0 + L.y;
    if (y < PP.clipTop - 30 || y > PP.clipBottom + 30) continue;
    const m = L.title ? TITLE : BODY;
    ctx.font = `${L.title ? (TX.titleWeight ?? 600) : (TX.weight ?? 400)} ${m.size}px ${TX.font}`;
    L.items.forEach((it, i) => {
      const h = hash(Math.round(L.y), i + it.ch.codePointAt(0));
      const c = `rgba(${IR},${IG},${IB},${.86 + .14 * h})`, X = x0 + it.x + it.a / 2 + (h - .5) * .5, Y = y + (hash(i, Math.round(L.y)) - .5) * .7;
      ctx.fillStyle = c; ctx.strokeStyle = c; ctx.lineWidth = L.title ? (TX.titleStroke ?? .55) : (TX.stroke ?? .4);
      ctx.fillText(it.ch, X, Y); ctx.strokeText(it.ch, X, Y);
    });
  }
  paper.style.left = px(3000 + PP.x + pos.x);
  paper.style.top = px(PP.y + pos.y - PP.clipTop);
}

// ───────── input ─────────
function keepEnd() { const n = input.value.length; if (input.selectionStart !== n || input.selectionEnd !== n) input.setSelectionRange(n, n); }
// IME: never touch the selection while text is being composed — WebKit treats that as
// interrupting the composition and the composing state can get stuck. The state also
// heals itself from every input/key event, so it can never wedge the page.
input.addEventListener('compositionstart', () => { composing = true; });
input.addEventListener('compositionend', () => { unlock(); composing = false; setTimeout(() => { if (!composing) keepEnd(); }, 0); save(); });
input.addEventListener('input', e => {
  composing = !!e.isComposing;
  if (!composing) keepEnd();
  save(); caret.classList.remove('blink'); clearTimeout(input._b); input._b = setTimeout(() => caret.classList.add('blink'), 900);
});
input.addEventListener('keydown', e => {
  unlock();
  if (!e.isComposing && e.keyCode !== 229) composing = false;
  if (!composing && /^Arrow|^Home$|^End$|^Page/.test(e.key)) e.preventDefault();
});
input.addEventListener('blur', () => { composing = false; });
addEventListener('pointerdown', e => { unlock(); if (!e.target.closest('dialog')) setTimeout(() => input.focus({preventScroll: true}), 0); });

// ───────── storage: the local Writer service (git), falling back to this browser ─────────
const post = (url, body = {}) => fetch(url, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)}).then(async r => { const d = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(Error(d.error || '本地服务出错'), {data: d}); return d; });
let saveT, saving = Promise.resolve(), ready = false;
function save() { if (!ready) return; $('saved').textContent = '保存中'; updateMeta(); clearTimeout(saveT); saveT = setTimeout(flush, 500); }
function flush() {
  clearTimeout(saveT);
  const text = input.value;
  try { localStorage.setItem(STORE, text); } catch {}
  if (!SERVER) { $('saved').textContent = '已保存'; return Promise.resolve(); }
  saving = saving.catch(() => {}).then(() => post('/api/draft', {text, theme: themeId}))
    .then(() => { $('saved').textContent = '已保存'; updateMeta(); }, () => { $('saved').textContent = '未能保存'; updateMeta(); });
  return saving;
}
addEventListener('pagehide', () => { if (ready && SERVER) fetch('/api/draft', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({text: input.value, theme: themeId}), keepalive: true}).catch(() => {}); });

let toastT;
const notify = m => { const t = $('toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2800); };
window.exported = notify;

function loadText(text) {
  input.value = text; printed = graphemes(text); wrapPending = false; strikes.length = 0;
  relayout(30); pos.x = pos.tx; pos.y = pos.ty; dirty = true; keepEnd();
}
function rollOut() {
  return new Promise(done => {
    const start = pos.y, t0 = performance.now();
    const roll = t => { const u = Math.min(1, (t - t0) / 600); pos.y = start - u * u * 1500; pos.ty = pos.y; dirty = true; u < 1 ? requestAnimationFrame(roll) : done(); };
    requestAnimationFrame(roll);
  });
}
function feedIn(text) { loadText(text); pos.y = pos.ty + 760; dirty = true; }

// ───────── actions (bound to whatever control a theme provides) ─────────
function setSound(on) {
  soundOn = on; setVolume(on ? .35 : 0);
  const c = controls.sound; if (c) { c.classList.toggle('on', on); if (c.spec.kind === 'knob') c.style.transform = `rotate(${on ? c.spec.on ?? 0 : c.spec.off ?? -60}deg)`; }
  try { localStorage.setItem(STORE + '.sound', on ? '1' : '0'); } catch {}
}
let feeding = false;
async function feed() {
  if (feeding || !input.value.trim()) return;
  feeding = true;
  try {
    await flush();
    const d = SERVER ? await post('/api/new') : {};
    if (soundOn) sound('return');
    await rollOut();
    feedIn('');
    if (!SERVER) try { localStorage.setItem(STORE, ''); } catch {}
    notify((d.hash ? '已封存 ' + d.hash : '已换纸') + (d.pushed ? ' · 已推送' : '') + (d.pushError ? ' · ' + d.pushError : ''));
  } catch (e) { notify('换纸失败：' + e.message); }
  finally { feeding = false; input.focus({preventScroll: true}); }
}
function carriageReturn() { input.setRangeText('\n', input.value.length, input.value.length, 'end'); input.dispatchEvent(new Event('input')); }
function turnPage(d) {
  if (!SCREEN) return;
  const last = lines.at(-1).page;
  viewPage = Math.min(last, Math.max(0, (viewPage ?? last) + d));
  if (viewPage === last) viewPage = null;
  target(); updateMeta(); dirty = true;
}
const ACTIONS = {sound: () => setSound(!soundOn), feed, return: carriageReturn, papers: () => showPapers(), focus: () => $('m2').onclick(), pageUp: () => turnPage(-1), pageDown: () => turnPage(1)};
for (const [action, c] of Object.entries(controls)) {
  c.addEventListener('click', () => ACTIONS[action]?.());
  if (c.spec.kind === 'button') {
    c.addEventListener('pointerdown', () => { c.style.transform = `translateY(${c.spec.press ?? 1.2}px)`; c.style.filter = 'brightness(.93)'; });
    const up = () => { c.style.transform = ''; c.style.filter = ''; };
    c.addEventListener('pointerup', up); c.addEventListener('pointerleave', up);
  }
  if (c.spec.kind === 'knob') c.style.transition = 'transform .25s cubic-bezier(.3,1.4,.6,1)';
}
const native = window.webkit?.messageHandlers?.native;
$('m2').onclick = () => { const on = document.body.classList.toggle('focus'); native?.postMessage(on ? 'fullscreen' : 'exit'); };
window.leaveFocus = () => document.body.classList.remove('focus');
$('m3').onclick = () => {
  const name = ($('doc').textContent || 'writer') + '.md', text = input.value + '\n';
  if (native) return native.postMessage({action: 'export', name, text});
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], {type: 'text/markdown'})); a.download = name; a.click(); notify('已导出 ' + name);
};

// 文稿: every sheet in the folder, the archive log, feed / archive / settings.
const row = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const when = ms => { const d = new Date(ms), n = new Date(), two = x => String(x).padStart(2, '0'); return d.toDateString() === n.toDateString() ? `今天 ${two(d.getHours())}:${two(d.getMinutes())}` : `${d.getMonth() + 1}月${d.getDate()}日`; };
async function showPapers() {
  if (!SERVER) return notify('请在 Writer 应用里打开');
  try {
    await flush();
    const d = await (await fetch('/api/papers')).json();
    $('papers-dir').textContent = d.dir;
    $('paper-list').replaceChildren(...(d.papers.length ? d.papers.map(p => {
      const li = row('li'), b = row('button'); b.type = 'button'; if (p.current) b.className = 'cur';
      b.append(row('b', '', p.title), row('small', '', p.words + ' 字 · ' + when(p.changed)));
      b.onclick = () => openPaper(p.file, p.current);
      // Delete takes two clicks: the first arms it, the second confirms.
      const del = row('button', 'del', '删除'); del.type = 'button'; del.title = '删除这张稿纸';
      del.onclick = async e => {
        e.stopPropagation();
        if (!del.classList.contains('armed')) { del.classList.add('armed'); del.textContent = '确认删除'; setTimeout(() => { del.classList.remove('armed'); del.textContent = '删除'; }, 3000); return; }
        del.disabled = true;
        try {
          await flush();
          const d = await post('/api/delete', {file: p.file});
          if (d.current) { $('papers').close(); await rollOut(); feedIn(''); }
          notify(`已删除《${p.title}》` + (d.hash ? '，Git 里仍保留历史' : '') + (d.pushed ? ' · 已推送' : '') + (d.pushError ? ' · ' + d.pushError : ''));
          if (!d.current) showPapers();
        } catch (err) { notify('删除失败：' + err.message); del.disabled = false; }
      };
      li.append(b, del); return li;
    }) : [row('li', 'empty', '还没有稿件')]));
    $('history-list').replaceChildren(...(d.history.length ? d.history.slice(0, 12).map(h => { const li = row('li'); li.append(row('span', '', h.message), row('small', '', h.date)); return li; }) : [row('li', 'empty', '还没有存档过')]));
    $('papers').showModal();
  } catch { notify('读取稿件失败，请检查本地服务'); }
}
async function openPaper(file, current) {
  $('papers').close();
  if (current) return;
  try { await flush(); const d = (await post('/api/open', {file})).draft; await rollOut(); feedIn(d.text); }
  catch (e) { notify('打开失败：' + e.message); }
}
$('m1').onclick = showPapers;

// 录屏: in the Mac app the window is recorded natively (ScreenCaptureKit, with sound);
// in a browser, the tab is recorded and downloaded.
let mrec = null;
window.recordState = on => { document.body.classList.toggle('recording', on); if (!native) $('rec').textContent = on ? '停止录屏' : '录屏'; };
async function browserRecord() {
  if (mrec) { mrec.stop(); return; }
  try {
    const stream = await navigator.mediaDevices.getDisplayMedia({video: {frameRate: 60}, audio: true, preferCurrentTab: true, selfBrowserSurface: 'include'});
    const type = MediaRecorder.isTypeSupported('video/mp4') ? 'video/mp4' : 'video/webm';
    const chunks = [];
    mrec = new MediaRecorder(stream, {mimeType: type, videoBitsPerSecond: 12e6});
    mrec.ondataavailable = e => e.data.size && chunks.push(e.data);
    mrec.onstop = () => {
      stream.getTracks().forEach(t => t.stop());
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(chunks, {type}));
      a.download = `Writer 录屏 ${new Date().toLocaleString('zh-CN').replace(/[/:]/g, '-')}.${type.includes('mp4') ? 'mp4' : 'webm'}`; a.click();
      mrec = null; window.recordState(false); notify('录屏已下载');
    };
    stream.getVideoTracks()[0].onended = () => mrec?.stop();
    mrec.start(1000); window.recordState(true);
  } catch { notify('没有开始录屏'); }
}
$('rec').onclick = () => native ? native.postMessage('record') : browserRecord();
$('papers').addEventListener('close', () => input.focus({preventScroll: true}));
$('do-feed').onclick = () => { $('papers').close(); feed(); };
$('do-commit').onclick = async () => {
  const b = $('do-commit'); b.disabled = true;
  try { await flush(); const d = await post('/api/commit'); notify((d.hash ? '已存档 ' + d.hash : d.message || '没有新的改动') + (d.pushed ? ' · 已推送' : '') + (d.pushError ? ' · ' + d.pushError : '')); $('papers').close(); }
  catch (e) { notify('存档失败：' + e.message); }
  finally { b.disabled = false; }
};
$('do-prefs').onclick = async () => {
  $('papers').close();
  $('folder-note').textContent = $('remote-note').textContent = '';
  $('themes').replaceChildren(...themes.map(t => {
    const b = row('button', '', t.name); b.type = 'button'; b.setAttribute('aria-pressed', String(t.id === themeId));
    b.onclick = async () => { if (t.id === themeId) return; try { localStorage.setItem(THEME_KEY, t.id); } catch {} await flush(); location.reload(); };
    return b;
  }));
  $('decals').hidden = !TH.decals?.length;
  renderDecalSlots();
  $('prefs').showModal();
  if (!SERVER) return;
  try { $('folder').value = (await (await fetch('/api/folder')).json()).dir || ''; $('remote').value = (await (await fetch('/api/remote')).json()).url || ''; } catch {}
};
$('prefs').addEventListener('close', () => input.focus({preventScroll: true}));
$('decal-open').onclick = async () => {
  try {
    const {dir} = await (await fetch('/api/decals')).json();
    const folder = dir + '/' + themeId;
    if (native) native.postMessage({action: 'openFolder', path: folder}); else notify('贴画文件夹：' + folder);
  } catch { notify('请在 Writer 应用里打开'); }
};

// ── decal editor: pick a slot, paste / choose / drop an image, crop to the slot, save ──
let activeSlot = 0;
function renderDecalSlots() {
  if (!TH.decals?.length) return;
  $('decal-list').replaceChildren(...TH.decals.map((D, i) => {
    const li = row('li', i === activeSlot ? 'on' : ''), th = row('div', 'thumb'), meta = row('div', 'meta', D.label);
    th.style.backgroundImage = `url("/decals/${themeId}/${D.file}?t=${Date.now()}")`;
    meta.append(row('small', '', `${D.w * 2}×${D.h * 2} · ⌘V 粘贴`));
    const pick = row('button', '', '选择图片'), del = row('button', '', '删除');
    pick.type = del.type = 'button';
    pick.onclick = e => { e.stopPropagation(); activeSlot = i; $('decal-file').click(); };
    del.onclick = async e => {
      e.stopPropagation();
      try { await post('/api/decal-delete', {theme: themeId, file: D.file}); loadDecals(); renderDecalSlots(); notify('已删除' + D.label + '的贴画'); }
      catch (err) { notify('删除失败：' + err.message); }
    };
    li.onclick = () => { activeSlot = i; renderDecalSlots(); };
    li.append(th, meta, pick, del); return li;
  }));
}
async function imageFrom(blob) { try { return await createImageBitmap(blob); } catch { notify('这不是能用的图片'); return null; } }
function decalTarget() { return $('prefs').open && TH.decals?.length ? TH.decals[activeSlot] : null; }
document.addEventListener('paste', async e => {
  const D = decalTarget(); if (!D) return;
  const item = [...(e.clipboardData?.items || [])].find(it => it.type.startsWith('image/'));
  if (!item) { notify('剪贴板里没有图片'); return; }
  e.preventDefault();
  const img = await imageFrom(item.getAsFile()); if (img) openCropper(D, img);
});
$('decal-file').onchange = async () => { const f = $('decal-file').files[0]; $('decal-file').value = ''; const D = TH.decals?.[activeSlot]; if (f && D) { const img = await imageFrom(f); if (img) openCropper(D, img); } };
$('prefs').addEventListener('dragover', e => { if (decalTarget()) e.preventDefault(); });
$('prefs').addEventListener('drop', async e => {
  const D = decalTarget(); const f = [...(e.dataTransfer?.files || [])].find(f => f.type.startsWith('image/'));
  if (!D || !f) return; e.preventDefault(); const img = await imageFrom(f); if (img) openCropper(D, img);
});

// Cropper: the frame has the slot's shape; the image pans and zooms underneath it.
const crop = {img: null, D: null, s: 1, x: 0, y: 0, frame: null};
const cc = $('crop-canvas'), cctx = cc.getContext('2d');
function cropLayout() {
  const r = $('crop-stage').getBoundingClientRect(), k = devicePixelRatio || 1;
  cc.width = r.width * k; cc.height = r.height * k;
  const pad = 30, ar = crop.D.w / crop.D.h;
  let fw = r.width - pad * 2, fh = fw / ar;
  if (fh > r.height - pad * 2) { fh = r.height - pad * 2; fw = fh * ar; }
  crop.frame = {x: (r.width - fw) / 2, y: (r.height - fh) / 2, w: fw, h: fh, k};
}
function cropFit(mode) {
  const F = crop.frame, sx = F.w / crop.img.width, sy = F.h / crop.img.height;
  crop.s = mode === 'fill' ? Math.max(sx, sy) : Math.min(sx, sy);
  crop.x = F.x + (F.w - crop.img.width * crop.s) / 2;
  crop.y = F.y + F.h - crop.img.height * crop.s;   // sit on the bottom edge, like a figure standing in its slot
  if (mode === 'fill') crop.y = F.y + (F.h - crop.img.height * crop.s) / 2;
  $('crop-zoom').value = crop.s; drawCrop();
}
function drawCrop() {
  const F = crop.frame, k = F.k;
  cctx.setTransform(k, 0, 0, k, 0, 0);
  cctx.clearRect(0, 0, cc.width, cc.height);
  cctx.drawImage(crop.img, crop.x, crop.y, crop.img.width * crop.s, crop.img.height * crop.s);
  cctx.fillStyle = 'rgba(20,18,16,.55)';
  cctx.beginPath(); cctx.rect(0, 0, cc.width / k, cc.height / k); cctx.rect(F.x, F.y + F.h, F.w, -F.h); cctx.fill('evenodd');
  cctx.strokeStyle = '#fff'; cctx.lineWidth = 1.5; cctx.setLineDash([6, 4]); cctx.strokeRect(F.x, F.y, F.w, F.h); cctx.setLineDash([]);
}
function openCropper(D, img) {
  crop.D = D; crop.img = img;
  $('crop-title').textContent = '裁剪：' + D.label;
  $('cropper').showModal();
  requestAnimationFrame(() => { cropLayout(); $('crop-zoom').min = Math.min(crop.frame.w / img.width, crop.frame.h / img.height) * .3; $('crop-zoom').max = Math.max(crop.frame.w / img.width, crop.frame.h / img.height) * 4; cropFit('fit'); });
}
function zoomAt(ns, cx, cy) { const r = ns / crop.s; crop.x = cx - (cx - crop.x) * r; crop.y = cy - (cy - crop.y) * r; crop.s = ns; drawCrop(); }
$('crop-zoom').oninput = () => { const F = crop.frame; zoomAt(+$('crop-zoom').value, F.x + F.w / 2, F.y + F.h / 2); };
$('crop-stage').addEventListener('wheel', e => {
  e.preventDefault(); const r = $('crop-stage').getBoundingClientRect();
  const ns = Math.min(+$('crop-zoom').max, Math.max(+$('crop-zoom').min, crop.s * Math.exp(-e.deltaY * .002)));
  zoomAt(ns, e.clientX - r.left, e.clientY - r.top); $('crop-zoom').value = ns;
}, {passive: false});
$('crop-stage').addEventListener('pointerdown', e => {
  const sx = e.clientX, sy = e.clientY, ox = crop.x, oy = crop.y; $('crop-stage').setPointerCapture(e.pointerId);
  const move = ev => { crop.x = ox + ev.clientX - sx; crop.y = oy + ev.clientY - sy; drawCrop(); };
  const up = () => { $('crop-stage').removeEventListener('pointermove', move); $('crop-stage').removeEventListener('pointerup', up); };
  $('crop-stage').addEventListener('pointermove', move); $('crop-stage').addEventListener('pointerup', up);
});
$('crop-fit').onclick = () => cropFit('fit');
$('crop-fill').onclick = () => cropFit('fill');
$('crop-save').onclick = async () => {
  const F = crop.frame, D = crop.D, W = D.w * 2, H = D.h * 2, k = W / F.w;
  const out = document.createElement('canvas'); out.width = W; out.height = H;
  const o = out.getContext('2d'); o.imageSmoothingQuality = 'high';
  o.drawImage(crop.img, (crop.x - F.x) * k, (crop.y - F.y) * k, crop.img.width * crop.s * k, crop.img.height * crop.s * k);
  const b = $('crop-save'); b.disabled = true;
  try {
    await post('/api/decal', {theme: themeId, file: D.file, data: out.toDataURL('image/png')});
    $('cropper').close(); loadDecals(); renderDecalSlots(); notify('已保存' + D.label + '的贴画');
  } catch (e) { notify('保存失败：' + e.message); }
  finally { b.disabled = false; }
};
if (native) { $('folder-pick').onclick = () => native.postMessage('chooseFolder'); window.folderChosen = dir => { $('folder').value = dir; $('folder-note').textContent = ''; }; }
else $('folder-pick').hidden = true;
$('folder-save').onclick = async () => {
  const b = $('folder-save'); b.disabled = true; $('folder-note').textContent = '正在切换…';
  try {
    await flush();
    const d = await post('/api/folder', {dir: $('folder').value.trim()});
    $('folder-note').textContent = d.message || '已切换'; $('folder').value = d.dir;
    const draft = (await (await fetch('/api/draft')).json()).draft;
    loadText(draft?.text || '');
    $('remote').value = (await (await fetch('/api/remote')).json()).url || '';
  } catch (e) { $('folder-note').textContent = e.message; }
  finally { b.disabled = false; }
};
$('remote-save').onclick = async () => {
  const b = $('remote-save'); b.disabled = true; $('remote-note').textContent = '正在连接…';
  try { await flush(); const d = await post('/api/remote', {url: $('remote').value.trim()}); $('remote-note').textContent = d.message; }
  catch (e) { $('remote-note').textContent = e.message; }
  finally { b.disabled = false; }
};

// ───────── start ─────────
const SAMPLE = '未来的来信\n清晨，城市在蒸汽的轻响中醒来。\n她把一张新纸送进机器，等指针归零。\n\n窗外的飞船缓缓驶过，\n阳光落在桌面，也落在尚未写下的句子里。\n\n她写下第一句话：\n你好，未来。';
let soundPref = '1'; try { soundPref = localStorage.getItem(STORE + '.sound') ?? '1'; } catch {}
setSound(soundPref !== '0');
if (SHOT) initialText = Q.get('text') ?? SAMPLE;
else if (initialText == null) initialText = localStorage.getItem(STORE) ?? SAMPLE;
if (SERVER && initialText == null) notify('本地服务没有响应，稿件暂存在这台电脑的浏览器里');
loadText(initialText);
ready = true;
if (SERVER) setupWorkMode({post,flush,editor:input});
const REF = Q.has('ref');
if (REF) { pos.x = 0; pos.y = 0; if (TX.refCaret) Object.assign(caret.style, {left: px(TX.refCaret[0]), top: px(TX.refCaret[1])}); }
fit();
addEventListener('resize', () => { fit(); if (SHOT) frame(.016); });
input.focus({preventScroll: true}); keepEnd();
document.body.classList.remove('loading');

// ───────── animation ─────────
const ease = (t, a, b) => Math.min(1, Math.max(0, (t - a) / (b - a)));
const smooth = t => t * t * (3 - 2 * t);
const G = TH.gauge || {zero: 0, perBar: 0, pose: 0};
let needle = G.zero - .15 * G.perBar, needleV = 0;
function frame(dt) {
  now += dt * 1000;
  pump();
  for (let i = strikes.length - 1; i >= 0; i--) {
    const s = strikes[i];
    if (!s.hit && now - s.t0 >= (SCREEN ? 25 : 52)) { s.hit = true; printed.push(s.ch); wrapPending = false; relayout(34); mech.strike(); lampKick = 1; }
    if (now - s.t0 > 60) strikes.splice(i, 1);
  }
  if (SCREEN && !REF) {
    // A display doesn't scroll: when the page changes it flashes and redraws, like e-ink.
    if (pos.y !== pos.ty) { pos.y = pos.ty; pos.x = pos.tx; dirty = true; { const [c1, c2] = SC.flashColors ?? ['#111', '#f4f4ef']; flashEl?.animate([{opacity: 0, background: c1}, {opacity: SC.flashOpacity ?? .92, background: c1, offset: .25}, {opacity: (SC.flashOpacity ?? .92) * .95, background: c2, offset: .55}, {opacity: 0, background: c2}], {duration: SC.flashMs ?? 360, easing: 'linear'}); } }
    const L = lines.at(-1), cy = PP.y + pos.y + L.y;
    caret.style.left = px(PP.x + MARGIN + L.w + (SC.caretGap ?? 3));
    caret.style.top = px(cy - CARET_H / 2);
    caret.style.visibility = viewPage == null ? 'visible' : 'hidden';
  } else if (!REF) {
    const ox = pos.x, oy = pos.y;
    pos.x += (pos.tx - pos.x) * (1 - Math.exp(-dt * pos.rateX));
    pos.y += (pos.ty - pos.y) * (1 - Math.exp(-dt * 11));
    if (Math.abs(pos.x - ox) + Math.abs(pos.y - oy) > .01) dirty = true;
  }
  if (leverEl) {
    const tr = now - returnAt;
    const lv = tr < 0 || tr > 560 ? 0 : tr < 140 ? smooth(tr / 140) : tr < 300 ? 1 : 1 - smooth(ease(tr, 300, 560));
    leverEl.style.transform = `rotate(${(leverSpec.swing ?? -14) * lv}deg)`;
  }
  // Gauge needle with a little mass.
  const ang = SHOT ? G.pose : G.zero - (.15 + mech.pressure * 1.6) * G.perBar;
  if (SHOT) needle = ang;
  needleV += ((ang - needle) * 220 - needleV * 17) * dt; needle += needleV * dt;
  lampKick *= Math.exp(-dt / .14);
  for (const e of lamps) e.style.opacity = (e.spec.base ?? .3) + (e.spec.flare ?? .7) * lampKick;
  if (needleEl) needleEl.style.transform = `rotate(${90 - needle}deg)`;
  mech.update(dt, (PRINT_X - MARGIN - PP.x - pos.x) / BODY.adv);
  if (dirty) { drawInk(); dirty = false; }
}
if (SHOT) { frame(0); frame(.016); document.title = 'READY'; }
else {
  let last = performance.now();
  // One bad frame must never stop the machine: report it and keep going.
  let reported = 0;
  const loop = t => {
    requestAnimationFrame(loop);
    try { frame(Math.min(.05, (t - last) / 1000)); }
    catch (e) { if (reported++ < 3) { console.error(e); (window.__log ||= []).push(String(e.stack || e)); } }
    last = t;
  };
  requestAnimationFrame(loop);
}
