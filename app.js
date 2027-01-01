'use strict';
const VERSION = 7; // 改版時和 version.txt、sw.js 一起更新
const $ = id => document.getElementById(id);
const CATS = [['travel', '旅行', '#8dbbee'], ['social', '聚會', '#eda3b3'], ['family', '家人', '#cf9077'], ['stage', '表演創作', '#d57fc6'], ['work', '工作', '#ecc273'], ['movie', '電影', '#b5a5ee'], ['book', '看書', '#93cba4'], ['life', '生活', '#b8b189'],
  ['build', '做東西', '#6fc4cd'], ['win', '成就', '#f29b6c'], ['start', '新開始', '#d8d46a'], ['other', '其他', '#949aab']].map(([id, name, c]) => ({ id, name, c }));
// 自己加的類別和要統計的名字是個人資料，存在設定裡，不寫在程式裡
const BASE = [...CATS], EXTRA = ['#6f9fa3', '#c79ad0', '#86a5d8', '#d9a86c', '#8fbf8a', '#d98a96', '#9a93c9', '#b0a07c'];
let settings = { names: window.SEED?.names || [], cats: window.SEED?.cats || [], updated: 0 };
const applyCats = () => CATS.splice(0, CATS.length, ...[...BASE.slice(0, 3), ...settings.cats, ...BASE.slice(3)].filter(c => !(settings.hidden || []).includes(c.id)));
applyCats();
const catOf = id => CATS.find(c => c.id === id) || CATS.at(-1);
// 一個活動可以有好幾個類別：cats 放全部，cat 是第一個。只有一類時沒有 cats，和舊資料一樣。
// 還沒更新的裝置只會改 cat，改成不在 cats 裡的類別時，以 cat 為準
const ids = a => Array.isArray(a.cats) && a.cats.includes(a.cat) ? a.cats : [a.cat];
const catsOf = a => { const l = [...new Set(ids(a))].map(id => CATS.find(c => c.id === id)).filter(c => c && c.id !== 'other'); return l.length ? l : [CATS.at(-1)]; };
const has = (a, id) => catsOf(a).some(c => c.id === id), catNames = a => catsOf(a).map(c => c.name).join('、');
const setCats = (a, l) => { const k = [...new Set(l)].filter(x => x !== 'other'); a.cat = k[0] || 'other'; if (k.length > 1) a.cats = k; else delete a.cats; };
const blend = (l, to = '135deg') => l.length < 2 ? l[0] : `linear-gradient(${to},${l.map((c, i) => `${c} ${i / l.length * 100}% ${(i + 1) / l.length * 100}%`)})`;
const tint = (a, to) => blend(catsOf(a).map(c => c.c), to);
const DOW = '日一二三四五六', pad = n => String(n).padStart(2, '0');
const utc = s => { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const iso = d => d.toISOString().slice(0, 10);
const shift = (s, n) => { const d = utc(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
const dow = s => utc(s).getUTCDay();
const daysIn = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const md = s => `${Number(s.slice(5, 7))}月${Number(s.slice(8))}日`;
const when = a => a.start === a.end ? `${md(a.start)} 週${DOW[dow(a.start)]}` : `${md(a.start)}到${md(a.end)}`;
const name = a => a.title || (a.photos.length ? '照片' : '沒有名稱');
const newId = () => [...crypto.getRandomValues(new Uint8Array(12))].map(b => b.toString(16).padStart(2, '0')).join('');
Map.groupBy ??= (l, f) => { const m = new Map(); for (const x of l) { const k = f(x); m.has(k) ? m.get(k).push(x) : m.set(k, [x]); } return m; };
function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'css') for (const [n, x] of Object.entries(v)) e.style.setProperty(n, x);
    else if (k === 'aria') for (const [n, x] of Object.entries(v)) e.setAttribute('aria-' + n, x);
    else e[k] = v;
  }
  e.append(...kids.filter(k => k != null && k !== false)); return e;
}

/* ---------- 資料 ---------- */
const seed = window.SEED || { acts: [], pics: {} };
const acts = new Map(), urls = new Map(Object.entries(seed.pics));
const ui = { year: window.START_YEAR || Number(today().slice(0, 4)), pick: new Set(), mode: 'rich', view: 'fit' };
let memoryOnly = false, account = '', files = {}, folderId = '', synced = {}, syncedSet = 0;
const loading = new Map();
async function url(id) {
  if (urls.has(id)) return urls.get(id);
  if (!loading.has(id)) loading.set(id, (async () => {
    let v = await DB.pic(id);
    if (!v && files[id] && Drive.ready()) v = await slot(async () => { const b = await Drive.download(files[id]), x = { type: b.type, bytes: await b.arrayBuffer() }; await DB.putPic(id, x).catch(() => {}); return x; });
    if (!v) return '';
    const u = URL.createObjectURL(new Blob([v.bytes], { type: v.type })); urls.set(id, u); return u;
  })().finally(() => loading.delete(id)));
  return loading.get(id);
}
// 照片一次最多下載 4 張
let busyN = 0; const queue = [];
async function slot(fn) { if (busyN >= 4) await new Promise(r => queue.push(r)); busyN++; try { return await fn(); } finally { busyN--; queue.shift()?.(); } }
const paint = (e, id) => { url(id).then(u => { if (!u) return; if (e.tagName === 'IMG') e.src = u; else e.style.backgroundImage = `url("${u}")`; }).catch(() => {}); return e; };
const live = () => [...acts.values()].filter(a => !a.deleted);
const inYear = () => live().filter(a => a.start <= `${ui.year}-12-31` && a.end >= `${ui.year}-01-01`).sort((a, b) => a.start < b.start ? -1 : a.start > b.start ? 1 : a.end > b.end ? -1 : 1);
const onDay = (list, d) => list.filter(a => a.start <= d && a.end >= d);
// 多日活動的照片只放在第一天
const picsOn = (list, d) => list.filter(a => (a.start.startsWith(ui.year) ? a.start : `${ui.year}-01-01`) === d).flatMap(a => a.photos);

/* ---------- 全年畫面 ---------- */
const pen = document.createElement('canvas').getContext('2d');
function wide(list) {
  const cal = $('cal'), fitPage = ui.view === 'fit', colW = (cal.clientWidth - 70) / 37, picks = CATS.filter(c => ui.pick.has(c.id)).map(c => c.id), pick = picks.length;
  const hit = a => catsOf(a).some(c => ui.pick.has(c.id)), fade = a => pick && !hit(a) ? ' dim' : '';
  cal.className = `${fitPage ? 'fit' : 'title'}${pick ? ' picked' : ''}`;
  // 全年要放進一個畫面：用日曆上緣到視窗下緣的高度，平分給 12 個月
  const H = Math.max(38, Math.min(96, Math.floor((innerHeight - cal.getBoundingClientRect().top - scrollY - 88) / 12)));
  // 點選的類別各占一條橫排；點得越多，每一排越矮，真的放不下時最後幾類共用一排
  const nL = fitPage ? Math.min(pick, Math.max(1, Math.floor((H - 22) / 6))) : pick, L = pick ? Math.min(17, Math.floor((H - 22) / nL)) : 0, words = !fitPage || L >= 11;
  // 有好幾類的活動，會出現在每個被點選的類別那一排，顏色用那一類的
  const inLane = (a, l) => picks.find((id, i) => Math.min(i, nL - 1) === l && has(a, id)), paintIn = l => a => catOf(inLane(a, l)).c;
  if (fitPage) for (const [k, v] of [['--h', H], ['--L', L], ['--ph', H - nL * L - 8]]) cal.style.setProperty(k, `${v}px`);
  cal.classList.toggle('mini', !!pick && !words); cal.classList.toggle('slim', fitPage && !!pick && L < 15);
  pen.font = `700 12.5px ${getComputedStyle(document.body).fontFamily}`;
  // 橫軸是星期，每個月的 1 號從自己的星期那一欄開始，所以共 37 欄
  const head = el('div', { className: 'wk', aria: { hidden: true } }, el('span'), ...Array.from({ length: 37 }, (_, i) => el('span', { textContent: DOW[i % 7], className: i % 7 % 6 ? '' : 'we' })));
  cal.replaceChildren(head, ...Array.from({ length: 12 }, (_, i) => {
    const m = i + 1, n = daysIn(ui.year, m), key = `${ui.year}-${pad(m)}`, a0 = `${key}-01`, z0 = `${key}-${pad(n)}`, off = dow(a0), last = 37 - off;
    const mine = list.filter(a => a.start <= z0 && a.end >= a0), days = Array.from({ length: n }, (_, d) => `${key}-${pad(d + 1)}`);
    const lit = list.filter(hit), pics = days.map(d => { const p = picsOn(lit, d); return p.length ? [p, true] : [picsOn(list, d), !pick]; });
    const lanes = pick ? picks.slice(0, nL).map(() => []) : fitPage ? [[]] : [], over = {}, bits = [];
    const free = (l, s, e) => !(lanes[l] ??= []).some(([x, y]) => s <= y && e >= x), take = (l, s, e) => { if (!free(l, s, e)) return false; lanes[l].push([s, e]); return true; };
    const at = (s, e, row) => ({ 'grid-column': `${off + s + 1}/${off + e + 2}`, 'grid-row': row });
    // 跨日活動畫成長條；有點選類別時，每一類排在自己的橫排
    for (const a of mine.filter(a => a.start !== a.end)) {
      const s = a.start < a0 ? 1 : Number(a.start.slice(8)), e = a.end > z0 ? n : Number(a.end.slice(8)), low = pick && !hit(a);
      for (const on of low || !pick ? [-1] : lanes.slice(0, nL).flatMap((_, l) => inLane(a, l) ? [l] : [])) {
      const b = el('button', { className: `sp${a.start < a0 ? ' l' : ''}${a.end > z0 ? ' r' : ''}${fade(a)}${hit(a) ? ' hit' : ''}${on < 0 && catsOf(a).length > 1 ? ' multi' : ''}`, textContent: name(a), css: { '--c': on < 0 ? tint(a, '180deg') : paintIn(on)(a) } });
      let l = pick ? (low ? nL : on) : 0, row;
      if (fitPage && pick) { if (low || !take(l, s, e)) { b.classList.add('thin'); b.classList.remove('hit'); row = nL + 2; } else row = l + 2; }
      else { while (!take(l, s, e)) l = pick && l < nL ? nL : l + 1; row = fitPage ? 2 : l + 2; if (!pick) b.lane = l; }
      for (const x of Object.entries(at(s, e, row))) b.style.setProperty(...x);
      hook(b, [a]); bits.push(b);
      }
    }
    if (fitPage && !pick && lanes.length > 1) for (const b of bits) if (b.lane != null) { const k = 1 / lanes.length; b.classList.add('part'); b.style.setProperty('--k', k); b.style.setProperty('--l', b.lane); }
    const singles = mine.filter(a => a.start === a.end), dayOf = a => Number(a.start.slice(8));
    const group = l => [...Map.groupBy(l, dayOf)].sort((x, y) => x[0] - y[0]);
    const put = (g, d, row, s, e, flip, text, cls = '', color = a => tint(a)) => {
      const b = el('button', { className: `ev${flip ? ' flip' : ''}${text ? '' : ' only'}${cls}${g.some(a => has(a, 'win') || has(a, 'start')) ? ' star' : ''}`, aria: { label: g.map(name).join('、') }, css: { ...at(s, e, row), '--c': color(g[0]) } },
        ...g.slice(0, 5).map(a => el('i', { className: fade(a), css: { '--c': color(a) } })), text && el('span', { textContent: g.map(name).join('、') }));
      hook(b, g); bits.push(b);
    };
    const cols = g => Math.ceil((pen.measureText(g.map(name).join('、')).width + 14 + 11 * Math.min(5, g.length)) / colW);
    const left = singles.filter(a => !hit(a));
    for (let l = 0; l < nL; l++) {
      const bars = [...lanes[l]], own = singles.filter(a => inLane(a, l)), inBar = a => bars.some(([s, e]) => dayOf(a) >= s && dayOf(a) <= e);
      left.push(...own.filter(inBar)); // 落在同一排長條裡的那天，改放到最下面
      const front = group(own.filter(a => !inBar(a))); let used = -off;
      front.forEach(([d, g], i) => {
        used = Math.max(used, ...bars.filter(b => b[1] < d).map(b => b[1]));
        const room = Math.min(front[i + 1]?.[0] ?? last + 1, ...bars.filter(b => b[0] > d).map(b => b[0])) - d, back = d - used, full = cols(g);
        const flip = room < Math.min(full, 3) && back > room && back >= Math.min(full, 3), w = Math.min(full, flip ? back : room, 7), text = words && (w >= full || w >= 2);
        flip && text ? put(g, d, l + 2, d - w + 1, d, true, true, ' hit', paintIn(l)) : put(g, d, l + 2, d, text ? d + w - 1 : d, false, text, ' hit', paintIn(l));
        used = text && !flip ? d + w - 1 : d;
      });
    }
    const rest = group([...new Set(left)]);
    if (fitPage) for (const [d, g] of rest) put(g, d, pick ? nL + 2 : 3, d, d, false, false);
    else for (const [d, g] of rest) {
      const full = cols(g), top = nL, cls = pick && !g.some(hit) ? ' dim' : ''; let done = false;
      for (const need of new Set([Math.min(full, 7), Math.min(full, 4), Math.min(full, 3), 1])) {
        for (let l = top; l < top + 5 && !done; l++) for (const flip of [false, true]) {
          const s = flip ? d - need + 1 : d, e = s + need - 1;
          if (s < 1 - off || e > last || (flip && d + need - 1 <= last) || !take(l, s, e)) continue;
          put(g, d, l + 2, s, e, flip, need > 1 || full === 1, cls); done = true; break;
        }
        if (done) break;
      }
      if (!done) (over[d] ??= []).push(...g);
    }
    const row = el('section', { className: 'm', css: fitPage ? (pick ? { 'grid-template-rows': `minmax(0,1fr) repeat(${nL},${L}px) 8px` } : {}) : { 'grid-template-rows': `${pics.some(p => p[0].length) ? 56 : 20}px repeat(${Math.max(1, lanes.length)},18px) ${Object.keys(over).length ? 13 : 4}px` } }, el('h2', { textContent: `${m}月` }));
    for (let d = 1 - off; d <= last; d++) {
      if (d < 1 || d > n) { row.append(el('div', { className: 'x', css: { 'grid-column': off + d + 1 } })); continue; }
      const day = days[d - 1], [p, bright] = pics[d - 1];
      const b = el('button', { className: `d${d === 1 ? ' a' : d === n ? ' z' : ''}${dow(day) % 6 ? '' : ' we'}${day === today() ? ' today' : ''}`, css: { 'grid-column': off + d + 1 }, aria: { label: `${md(day)} 週${DOW[dow(day)]}，${onDay(list, day).length} 個活動` } }, el('span', { textContent: d }));
      b.dataset.day = day;
      if (p.length) b.append(paint(el('div', { className: `ph${bright ? '' : ' dim'}${pick || mine.some(a => a.start !== a.end && a.start <= day && a.end >= day) ? '' : ' more'}` }, p.length > 1 && el('b', { textContent: p.length })), p[0]));
      if (over[d]) b.append(el('div', { className: 'dots' }, ...over[d].map(a => el('i', { className: fade(a), css: { '--c': tint(a) } }))));
      row.append(b);
    }
    row.append(...bits); return row;
  }));
}
function tall(list) {
  const cal = $('cal'), pick = ui.pick.size, lit = a => catsOf(a).filter(c => !pick || ui.pick.has(c.id)).map(c => c.c), hit = a => lit(a).length > 0; cal.className = `tall${pick ? ' picked' : ''}`;
  cal.style.setProperty('--h', `${Math.max(12, Math.min(24, Math.floor((innerHeight - cal.getBoundingClientRect().top - scrollY - 82) / 37)))}px`);
  const cells = [el('span'), ...Array.from({ length: 12 }, (_, i) => el('h2', { textContent: i + 1, aria: { label: `${i + 1}月` } }))];
  for (let i = 0; i < 37; i++) {
    cells.push(el('span', { className: i % 7 % 6 ? 'n' : 'n we', textContent: DOW[i % 7] }));
    for (let m = 1; m <= 12; m++) {
      const d = i + 1 - dow(`${ui.year}-${pad(m)}-01`);
      if (d < 1 || d > daysIn(ui.year, m)) { cells.push(el('span')); continue; }
      const day = `${ui.year}-${pad(m)}-${pad(d)}`, all = onDay(list, day), here = all.filter(hit), one = here.find(a => a.start === a.end), span = here.find(a => a.start !== a.end), p = picsOn(list.filter(hit), day);
      const b = el('button', { className: `c${dow(day) % 6 ? '' : ' we'}${day === today() ? ' today' : ''}${one ? ' has' : ''}${pick && here.length ? ' hit' : ''}`, aria: { label: `${md(day)}，${all.length} 個活動` } });
      const cs = [...new Set(here.filter(a => a.start === a.end).flatMap(lit))].slice(0, 3);
      if (one) b.style.setProperty('--c', blend(cs, '90deg'));
      if (p.length && !pick) b.append(paint(el('div', { className: 'ph' }), p[0]));
      if (span) b.append(el('div', { className: 'sb', css: { '--c': blend(lit(span).slice(0, 3), one || (p.length && !pick) ? '180deg' : '90deg'), ...(one || (p.length && !pick) ? {} : { width: '100%' }) } }));
      if (!p.length || pick) b.append(el('span', { textContent: d }));
      b.dataset.day = day; cells.push(b);
    }
  }
  cal.replaceChildren(...cells);
}

/* ---------- 年度分析：全部由目前的記錄算出來 ---------- */
function stats(list) {
  const y = String(ui.year), now = today(), box = $('stats'), M = a => a.start < `${y}-01-01` ? 0 : Number(a.start.slice(5, 7)) - 1;
  if (list.length < 5) { box.replaceChildren(el('p', { className: 'empty', textContent: '記錄再多一點，這裡就會出現分析。' })); return; }
  const cats = CATS.map(c => ({ ...c, l: list.filter(a => has(a, c.id)) })).filter(c => c.l.length).sort((a, b) => (a.id === 'other') - (b.id === 'other') || b.l.length - a.l.length);
  const months = Array.from({ length: 12 }, (_, m) => list.filter(a => M(a) === m)), top = l => cats.map(c => [c.name, l.filter(a => has(a, c.id)).length]).filter(c => c[0] !== '其他').sort((a, b) => b[1] - a[1])[0];
  const on = new Set(); for (const a of list) for (let d = a.start; d <= a.end; d = shift(d, 1)) if (d.startsWith(y)) on.add(d);
  const end = y === now.slice(0, 4) ? now : `${y}-12-31`; let run = [0], gap = [0], r = 0, g = 0, total = 0;
  for (let d = `${y}-01-01`; d <= end; d = shift(d, 1)) { total++; if (on.has(d)) { r++; g = 0; } else { g++; r = 0; } if (r > run[0]) run = [r, d]; if (g > gap[0]) gap = [g, d]; }
  const range = ([n, d]) => n > 1 ? `${md(shift(d, 1 - n))}到${md(d)}` : md(d);
  const max = Math.max(...months.map(l => l.length)), busy = months.findIndex(l => l.length === max), bt = top(months[busy]);
  const trips = list.filter(a => has(a, 'travel') && a.start !== a.end).map(a => ({ a, n: Math.round((utc(a.end) - utc(a.start)) / 864e5) + 1 })).sort((a, b) => b.n - a.n), away = new Set(trips.flatMap(({ a, n }) => Array.from({ length: n }, (_, i) => shift(a.start, i)).filter(d => d.startsWith(y))));
  const fact = (big, label, more) => el('div', { className: 'fact' }, el('b', { textContent: big }), el('span', { textContent: label }), more && el('small', { textContent: more }));
  const facts = el('div', { className: 'facts' },
    fact(`${busy + 1}月`, '記錄最多的月份', `${max} 筆${bt?.[1] > 1 ? `，最多的是${bt[0]}，有 ${bt[1]} 筆` : ''}`),
    fact(`${on.size} 天`, '有留下記錄', `${total} 天裡的 ${Math.round(on.size / total * 100)}%`),
    trips.length ? fact(`${away.size} 天`, '在旅行', `${trips.length} 趟，最長的是「${name(trips[0].a)}」，${trips[0].n} 天`) : null,
    fact(`${run[0]} 天`, '最長的連續記錄', range(run)), gap[0] ? fact(`${gap[0]} 天`, '最長的空白', `${range(gap)}沒有記錄`) : null);
  // 類別 × 月份
  const peak = Math.max(...cats.flatMap(c => months.map(l => l.filter(a => has(a, c.id)).length)));
  const grid = el('div', { className: 'heat' }, el('span'), ...months.map((_, i) => el('span', { className: 'hd', textContent: i + 1 }, el('u', { textContent: '月' }))), el('span', { className: 'hd', textContent: '全年' }),
    ...cats.flatMap(c => [el('button', { className: 'cat', css: { '--c': c.c }, onclick: () => { ui.pick = new Set([c.id]); ui.view = 'fit'; render(); scrollTo(0, 0); } }, el('i'), c.name),
      ...months.map((l, i) => { const k = l.filter(a => has(a, c.id)).length; return el('span', { className: 'cell', textContent: k || '', aria: { label: `${i + 1}月${c.name} ${k} 筆` }, css: { background: k ? `color-mix(in srgb,${c.c} ${Math.round(28 + 72 * k / peak)}%,#ffffffa0)` : '#ffffff40' } }); }), el('b', { textContent: c.l.length })]),
    el('span', { className: 'sumrow', textContent: '合計' }), ...months.map(l => el('span', { className: 'sumrow', textContent: l.length || '' })), el('b', { className: 'sumrow', textContent: list.length }));
  const bars = (rows, color) => { const mx = Math.max(...rows.map(r => r[1])); return el('div', { className: 'bars' }, ...rows.flatMap(([t, n]) => [el('span', { textContent: t }), el('div', {}, el('i', { css: { width: `${n / mx * 100}%`, ...(color ? { '--c': color } : {}) } })), el('b', { textContent: n })])); };
  const one = list.filter(a => a.start === a.end), wd = [1, 2, 3, 4, 5, 6, 0].map(i => [`週${DOW[i]}`, one.filter(a => dow(a.start) === i).length]), we = wd[5][1] + wd[6][1];
  const half = cats.filter(c => c.id !== 'other').map(c => { const a = c.l.filter(x => M(x) < 6).length; return { ...c, a, b: c.l.length - a }; }).sort((p, q) => (q.b - q.a) - (p.b - p.a));
  const names = (settings.names).map(n => { const ks = n.split('|'); return [ks[0], list.filter(a => ks.some(k => `${a.title} ${a.note}`.toLowerCase().includes(k.toLowerCase()))).length]; }).filter(n => n[1] > 1).sort((a, b) => b[1] - a[1]).slice(0, 10);
  const first = list.filter(a => has(a, 'win') || has(a, 'start'));
  const card = (title, note, ...kids) => el('section', { className: 'panel' }, el('h2', { textContent: title }), note && el('p', { className: 'small', textContent: note }), ...kids);
  box.replaceChildren(facts, ...[
    card('每個月都在忙什麼', '顏色越深，筆數越多。點類別名稱，可以回到日曆看它的分佈。' + (list.some(a => catsOf(a).length > 1) ? '一個活動有好幾類時，每一類都會算到，合計只算一筆。' : ''), el('div', { className: 'scroll' }, grid)),
    seasons(list, card), overlap(list, card),
    card('上半年和下半年', y === now.slice(0, 4) && now < `${y}-12-01` ? '下半年還沒過完，只算到今天。' : '左邊是 1 到 6 月，右邊是 7 到 12 月。', el('div', { className: 'half' }, ...half.flatMap(c => [el('span', { textContent: c.name }), el('b', { textContent: c.a }), el('div', { css: { '--c': c.c } }, el('i', { className: 'a', css: { width: `${c.a / (c.a + c.b) * 100}%` } }), el('i', { css: { width: `${c.b / (c.a + c.b) * 100}%` } })), el('b', { textContent: c.b })]))),
    card('星期幾最常有記錄', one.length ? `單日活動有 ${Math.round(we / one.length * 100)}% 在週六、週日。` : '', bars(wd)),
    names.length ? card('最常出現的名字', '依標題和心得裡有寫到的筆數計算。', bars(names, '#eda3b3')) : null,
    first.length ? card('成就與新開始', '', el('ol', { className: 'miles' }, ...first.map(a => el('li', { css: { '--c': catOf(has(a, 'win') ? 'win' : 'start').c } }, el('i'), el('small', { textContent: md(a.start) }), el('button', { textContent: name(a).replace(/\s*·?\s*https?:\/\/\S+/g, '') || name(a), onclick: () => openDay(a.start.startsWith(y) ? a.start : `${y}-01-01`) }))))) : null].filter(Boolean));
}

/* 四季分布：算天數而不是筆數，出門七天的旅行才不會只算一筆。聚會和家人合成「親友」 */
function seasons(list, card) {
  const y = String(ui.year), now = today(), Q = d => Math.floor((Number(d.slice(5, 7)) - 1) / 3), kin = CATS.filter(c => ['social', 'family'].includes(c.id)), both = kin.length > 1;
  const themes = CATS.filter(c => c.id !== 'other' && !(both && c.id === 'family')).map(c => both && c.id === 'social' ? { name: '親友', c: c.c, ids: ['social', 'family'] } : { name: c.name, c: c.c, ids: [c.id] }).map(t => {
    const days = new Set(); for (const a of list) if (t.ids.some(id => has(a, id))) for (let d = a.start; d <= a.end; d = shift(d, 1)) if (d.startsWith(y)) days.add(d);
    const q = [0, 0, 0, 0]; for (const d of days) q[Q(d)]++; return { ...t, q, n: days.size };
  }).filter(t => t.n).sort((a, b) => b.n - a.n);
  if (!themes.length) return null;
  const max = Math.max(...themes.flatMap(t => t.q)), sum = [0, 1, 2, 3].map(i => themes.reduce((s, t) => s + t.q[i], 0)), part = i => y === now.slice(0, 4) && Q(now) === i && now < `${y}-${['03-31', '06-30', '09-30', '12-31'][i]}`;
  const say = [...new Set(['work', 'social', 'family', 'travel'].map(n => themes.find(t => t.ids.includes(n))).filter(Boolean))].map(t => { const m = Math.max(...t.q), k = t.q.flatMap((v, i) => v === m ? [`第 ${i + 1} 季`] : []); return k.length > 3 ? `${t.name}四季一樣多，各 ${m} 天` : `${t.name}在${k.join('、')}最多，${k.length > 1 ? '各' : '有'} ${m} 天`; });
  const box = card('四季分布', `數字是有幾天。同一天有兩類時，兩類各算一天。${both ? '「親友」是聚會加家人，' : ''}「其他」沒有算進去。`, say.length ? el('p', { className: 'say', textContent: say.join('；') + '。' }) : null,
    el('div', { className: 'seasons' }, el('span'), ...[0, 1, 2, 3].map(i => el('div', { className: 'sh' }, el('b', { textContent: `第 ${i + 1} 季` }), el('small', { textContent: part(i) ? `${i * 3 + 1}月到今天` : `${i * 3 + 1}到${i * 3 + 3}月` }))),
      el('span', { className: 'st', textContent: '比例' }), ...[0, 1, 2, 3].map(i => el('div', { className: 'mix', role: 'img', aria: { label: `第 ${i + 1} 季：${themes.filter(t => t.q[i]).map(t => `${t.name} ${Math.round(t.q[i] / sum[i] * 100)}%`).join('、') || '沒有記錄'}` } }, ...themes.filter(t => t.q[i]).map(t => el('i', { title: `${t.name} ${Math.round(t.q[i] / sum[i] * 100)}%`, css: { '--c': t.c, 'flex-grow': t.q[i] } })))),
      ...themes.flatMap(t => [el('span', { className: 'st', css: { '--c': t.c } }, el('i'), t.name), ...t.q.map(v => el('div', { className: `sq${v && v === Math.max(...t.q) ? ' peak' : ''}` }, el('div', {}, el('i', { css: { '--c': t.c, width: `${v / max * 100}%` } })), el('b', { textContent: v || '' })))])));
  box.classList.add('full'); return box;
}
/* 不同類別有沒有擠在同一段時間：看每一週有幾類、哪幾天有兩類以上 */
function overlap(list, card) {
  const y = String(ui.year), a0 = `${y}-01-01`, sun = shift(a0, -dow(a0)), use = list.filter(a => !has(a, 'other')), days = new Map();
  for (const a of use) for (let d = a.start; d <= a.end; d = shift(d, 1)) if (d.startsWith(y)) (days.get(d) ?? days.set(d, []).get(d)).push(a);
  // 同一個活動選了兩類，不算兩類重疊：要各有一個活動，只屬於其中一類，才算
  const apart = (l, p, q) => l.some(a => has(a, p) && !has(a, q)) && l.some(a => has(a, q) && !has(a, p));
  const pairsIn = l => { const c = CATS.filter(c => l.some(a => has(a, c.id))); return c.flatMap((p, i) => c.slice(i + 1).filter(q => apart(l, p.id, q.id)).map(q => `${p.name}和${q.name}`)); };
  // 一週有幾類：找出最多個彼此分得開的類別，分不開的併在一起顯示
  const stack = l => {
    const c = CATS.filter(c => l.some(a => has(a, c.id))); let most = [];
    (function grow(got, rest) { if (got.length + rest.length <= most.length) return; if (!rest.length) { most = got; return; } const [p, ...r] = rest; grow([...got, p], r.filter(q => apart(l, p.id, q.id))); grow(got, r); })([], c);
    const out = most.map(c => [c]); for (const q of c) if (!most.includes(q)) out.find(([p]) => !apart(l, p.id, q.id)).push(q);
    return out.map(g => ({ name: g.map(c => c.name).join('、'), c: blend(g.map(c => c.c), '90deg'), ids: g.map(c => c.id) }));
  };
  const weeks = [];
  for (let s = sun; s <= `${y}-12-31`; s = shift(s, 7)) {
    const e = shift(s, 6), l = use.filter(a => a.start <= e && a.end >= s);
    weeks.push({ s: s < a0 ? a0 : s, e: e > `${y}-12-31` ? `${y}-12-31` : e, l, cats: stack(l) });
  }
  const top = Math.max(...weeks.map(w => w.cats.length)); if (top < 2) return null;
  const best = weeks.filter(w => w.cats.length === top).sort((a, b) => b.l.length - a.l.length);
  const both = [...days].map(([d, l]) => [d, pairsIn(l)]).filter(([, p]) => p.length), mon = Array.from({ length: 12 }, (_, m) => both.filter(([d]) => Number(d.slice(5, 7)) === m + 1).length), mt = Math.max(...mon);
  const pairs = new Map();
  for (const [, l] of both) for (const k of l) pairs.set(k, (pairs.get(k) || 0) + 1);
  const pair = [...pairs].sort((a, b) => b[1] - a[1]).slice(0, 5), range = w => w.s === w.e ? md(w.s) : `${md(w.s)}到${md(w.e)}`;
  const detail = el('div', { className: 'wkInfo', aria: { live: 'polite' } });
  const cols = weeks.map(w => el('button', { disabled: !w.l.length, title: `${range(w)}，${w.cats.length} 類`, aria: { label: `${range(w)}，${w.cats.length} 類` }, onclick: () => show(w) }, ...w.cats.map(c => el('i', { css: { '--c': c.c } }))));
  function show(w) {
    cols.forEach((b, i) => b.setAttribute('aria-pressed', weeks[i] === w));
    detail.replaceChildren(el('b', { textContent: `${range(w)}，${w.cats.length} 類、${w.l.length} 筆` }), ...w.cats.map(c => el('p', { css: { '--c': c.c } }, el('i'), el('span', { textContent: `${c.name}：${w.l.filter(a => c.ids.some(id => has(a, id))).map(name).join('、')}` }))));
  }
  show(best[0]);
  const text = [`重疊最明顯的一週是 ${range(best[0])}，同時有 ${top} 類活動${best.length > 1 ? `；另外 ${best.slice(1, 4).map(range).join('、')}${best.length > 4 ? '等' : ''}也有 ${top} 類` : ''}。`,
    mt ? `以月份來看，${mon.flatMap((n, i) => n === mt ? [`${i + 1}月`] : []).join('、')}最明顯，有 ${mt} 天同一天出現兩類以上。` : ''].join('');
  const box = card('活動重疊在什麼時候', '每一直條是一週，疊得越高，那週不同類別的活動越多。點直條看內容。' + (use.some(a => catsOf(a).length > 1) ? '同一個活動選了好幾類，不算重疊。' : ''), el('p', { className: 'say', textContent: text }),
    el('div', { className: 'weeks', css: { '--n': weeks.length, '--top': top } }, ...cols, ...Array.from({ length: 12 }, (_, m) => el('small', { textContent: m + 1, css: { 'grid-column': Math.floor((utc(`${y}-${pad(m + 1)}-01`) - utc(sun)) / 6048e5) + 1 } }, el('u', { textContent: '月' })))),
    el('div', { className: 'lapRow' }, detail,
      el('div', {}, el('h3', { textContent: '每月有幾天重疊' }), el('div', { className: 'mon' }, ...mon.map((n, i) => el('span', {}, el('b', { textContent: n || '' }), el('i', { css: { height: `${mt ? n / mt * 54 : 0}px` } }), el('small', { textContent: i + 1 }))))),
      pair.length ? el('div', {}, el('h3', { textContent: '最常在同一天出現' }), ...pair.map(([k, n]) => el('p', { className: 'pair' }, k, el('b', { textContent: `${n} 天` })))) : null));
  box.classList.add('full'); return box;
}
/* 滑鼠停在活動上，直接看到照片和心得 */
const hover = matchMedia('(hover:hover) and (pointer:fine)').matches;
function hook(b, g) {
  b.onclick = () => openDay(g[0].start < `${ui.year}-01-01` ? `${ui.year}-01-01` : g[0].start);
  if (hover) { b.onmouseenter = () => peek(b, g); b.onmouseleave = () => { $('peek').hidden = true; }; }
}
function peek(at, list) {
  const box = $('peek'), a = list.find(a => a.photos.length), kids = [];
  if (a) { const im = el('img', { alt: '' }); im.onload = place; kids.push(paint(im, a.photos[0])); }
  for (const x of list.slice(0, 5)) kids.push(el('b', { textContent: name(x) }), el('small', { textContent: `${when(x)}・${catNames(x)}` }), x.note ? el('p', { textContent: x.note }) : '');
  box.replaceChildren(...kids); box.hidden = false; place();
  function place() {
    const r = at.getBoundingClientRect(), h = box.offsetHeight;
    box.style.left = Math.max(8, Math.min(innerWidth - 278, r.left)) + 'px';
    box.style.top = (r.bottom + 8 + h < innerHeight ? r.bottom + 8 : Math.max(8, r.top - h - 8)) + 'px';
  }
}
/* 點一天看內容；橫向拖過幾天，新增一段期間 */
let from = null, to = null;
const mark = () => { const [a, b] = [from, to].sort(); for (const c of $('cal').querySelectorAll('.d')) c.classList.toggle('pick', !!from && from !== to && c.dataset.day >= a && c.dataset.day <= b); };
$('cal').addEventListener('pointerdown', e => { const c = e.target.closest('.d'); if (c && e.pointerType === 'mouse' && e.button === 0) { from = to = c.dataset.day; $('peek').hidden = true; } });
$('cal').addEventListener('pointermove', e => {
  if (!from) return;
  const c = document.elementsFromPoint(e.clientX, e.clientY).find(x => x.classList?.contains('d')); if (c) { to = c.dataset.day; mark(); }
});
addEventListener('pointerup', () => { if (!from) return; const [a, b] = [from, to].sort(); from = null; mark(); if (a !== b) { dragged = true; setTimeout(() => { dragged = false; }); openEdit(null, a, b); } });
addEventListener('pointercancel', () => { from = null; mark(); });
let dragged = false;
$('cal').addEventListener('click', e => {
  const c = e.target.closest('[data-day]'); if (!c || dragged) return;
  onDay(inYear(), c.dataset.day).length ? openDay(c.dataset.day) : openEdit(null, c.dataset.day, c.dataset.day);
});
if (hover) $('cal').addEventListener('mouseover', e => {
  const c = e.target.closest('.d'); if (!c) { if (!e.target.closest('.ev,.sp')) $('peek').hidden = true; return; }
  const list = from ? [] : onDay(inYear(), c.dataset.day); list.length ? peek(c, list) : $('peek').hidden = true;
});
$('cal').addEventListener('mouseleave', () => { $('peek').hidden = true; });

/* ---------- 整頁 ---------- */
function render() {
  const all = inYear(), wrap = $('cats').clientWidth;
  for (const id of ui.pick) if (!all.some(a => has(a, id))) ui.pick.delete(id);
  const picked = a => catsOf(a).some(c => ui.pick.has(c.id)), clear = () => { ui.pick.clear(); render(); };
  $('year').textContent = ui.year; document.title = `${ui.year} 年記`;
  $('peek').hidden = true;
  const days = new Set(), trip = new Set();
  for (const a of all) for (let d = a.start; d <= a.end; d = shift(d, 1)) if (d.startsWith(ui.year)) { days.add(d); if (has(a, 'travel') && a.start !== a.end) trip.add(d); }
  $('sum').textContent = all.length ? [`${all.length} 個活動`, `${all.reduce((s, a) => s + a.photos.length, 0)} 張照片`, trip.size && `旅行 ${trip.size} 天`, `${days.size} 天有記錄`].filter(Boolean).join('，') : '還沒有記錄';
  $('cats').replaceChildren(...CATS.map(c => [c, all.filter(a => has(a, c.id)).length]).filter(([, n]) => n).map(([c, n]) => el('button', {
    css: { '--c': c.c }, aria: { pressed: ui.pick.has(c.id) }, onclick: () => { ui.pick.delete(c.id) || ui.pick.add(c.id); if (ui.view === 'stats') ui.view = 'fit'; render(); },
  }, el('i'), c.name, el('b', { textContent: n }))), ui.pick.size ? el('button', { className: 'clear', textContent: '全部顯示', onclick: clear }) : '');
  $('cats').classList.toggle('on', !!ui.pick.size);
  if (ui.pick.size) $('sum').replaceChildren(`${CATS.filter(c => ui.pick.has(c.id)).map(c => c.name).join('、')}，共 ${all.filter(picked).length} 個活動`, el('button', { textContent: '全部顯示', onclick: clear }));
  for (const b of $('zoom').children) b.setAttribute('aria-pressed', b.dataset.v === (wrap < 730 && ui.view === 'title' ? 'fit' : ui.view));
  syncButton();
  const kids = [];
  if (memoryOnly) kids.push('這個瀏覽器不讓網頁存檔，新增的內容關掉就會消失。');
  if (all.some(a => a.sample)) kids.push(`${ui.year} 是虛構的範例。`, el('button', { textContent: '清除範例', onclick: () => { for (const a of live()) if (a.sample) acts.delete(a.id); render(); } }));
  else if (Drive.enabled && !account) kids.push('登入 Google 後，年記會存到你自己的 Drive，手機和電腦都看得到。現在只存在這個瀏覽器。');
  if (!all.length) kids.push('點任何一天就能新增活動，電腦上可以橫向拖過幾天。', el('button', { textContent: '先看範例', onclick: addSamples }));
  $('notice').replaceChildren(...kids); $('notice').hidden = !kids.length;
  const st = ui.view === 'stats'; $('cal').hidden = $('log').hidden = st; $('stats').hidden = !st;
  if (st) stats(all); else { (wrap < 730 ? tall : wide)(all); drawList(); }
}
function addSamples() { const s = sampleData(ui.year); for (const [k, v] of Object.entries(s.pics)) urls.set(k, v); for (const a of s.acts) acts.set(a.id, a); render(); }
function drawList() {
  const list = inYear().filter(a => !ui.pick.size || catsOf(a).some(c => ui.pick.has(c.id)));
  for (const b of $('mode').children) b.setAttribute('aria-pressed', b.dataset.v === ui.mode);
  const q = $('q').value.trim().toLowerCase();
  const found = list.filter(a => (ui.mode === 'all' || a.photos.length || a.note) && (!q || `${a.title} ${a.note} ${catNames(a)}`.toLowerCase().includes(q)));
  const all = ui.mode === 'all', out = all || !found.length ? [] : [el('div', { className: 'cards' })]; let last = '';
  for (const a of found) {
    const m = a.start < `${ui.year}-01-01` ? 1 : Number(a.start.slice(5, 7));
    if (all && m !== last) { last = m; out.push(el('h3', { textContent: `${m}月` }), el('div')); }
    const go = () => openDay(a.start.startsWith(ui.year) ? a.start : `${ui.year}-01-01`);
    out.at(-1).append(all
      ? el('button', { className: 'item', css: { '--c': tint(a) }, onclick: go }, el('small', { textContent: a.start === a.end ? when(a) : `${md(a.start)}起` }), el('i'), el('span', { textContent: name(a) + (a.photos.length ? `　${a.photos.length} 張照片` : '') }))
      : el('button', { className: 'card', onclick: go }, a.photos.length ? paint(el('img', { alt: '', loading: 'lazy' }), a.photos[0]) : null, el('small', { textContent: when(a) }), el('b', { textContent: name(a) }), a.note ? el('p', { textContent: a.note }) : null));
  }
  $('list').replaceChildren(...(out.length ? out : [el('p', { className: 'empty', textContent: q ? '找不到符合的活動' : '加上照片或心得後，會出現在這裡。' })]));
}

/* ---------- 某一天 ---------- */
let day = '';
function openDay(d) {
  day = d; const list = onDay(inYear(), d);
  $('dayTitle').textContent = `${md(d)} 週${DOW[dow(d)]}`;
  $('dayPrev').disabled = d.endsWith('-01-01'); $('dayNext').disabled = d.endsWith('-12-31');
  $('dayBody').replaceChildren(...(list.length ? list.map(a => el('article', { className: 'act', css: { '--c': tint(a) } },
    el('div', { className: 'h' }, el('i'), el('b', { textContent: name(a) }), el('button', { textContent: '編輯', aria: { label: `編輯「${name(a)}」` }, onclick: () => { $('day').close(); openEdit(a); } })),
    el('small', { className: 'small', textContent: catNames(a) + (a.start === a.end ? '' : `，${when(a)}`) }),
    a.note ? el('p', { textContent: a.note }) : null,
    a.photos.length ? el('div', { className: 'pics' }, ...a.photos.map(p => paint(el('img', { alt: name(a), onclick: e => zoom(e.target.src, a) }), p))) : null))
    : [el('p', { className: 'empty', textContent: '這天沒有記錄。' })]));
  if (!$('day').open) $('day').showModal();
  $('day').scrollTop = 0;
}
$('dayPrev').onclick = () => openDay(shift(day, -1));
$('dayNext').onclick = () => openDay(shift(day, 1));
$('dayClose').onclick = () => $('day').close();
$('dayAdd').onclick = () => { $('day').close(); openEdit(null, day, day); };
function zoom(src, a) { $('big').querySelector('img').src = src; $('big').querySelector('p').textContent = `${name(a)}，${when(a)}`; $('big').showModal(); }
$('bigClose').onclick = () => $('big').close();
for (const d of ['day', 'big']) $(d).addEventListener('click', e => { if (e.target === $(d)) $(d).close(); });

/* ---------- 新增與編輯 ---------- */
let draft = null, dateTouched = false;
function openEdit(a, s, e) {
  const d = s || (String(ui.year) === today().slice(0, 4) ? today() : `${ui.year}-01-01`);
  draft = a ? { ...a, photos: [...a.photos], fresh: new Map() } : { id: newId(), start: d, end: e || d, title: '', cat: 'other', note: '', photos: [], fresh: new Map(), isNew: true };
  dateTouched = !!(a || s);
  $('editTitle').textContent = a ? '編輯活動' : '新增活動';
  $('title').value = draft.title; $('start').value = draft.start; $('end').value = draft.end; $('note').value = draft.note;
  $('del').hidden = !a; $('err').hidden = true; $('shotHint').textContent = a ? '' : '先選照片，日期會照拍攝日填好。';
  $('newCat').hidden = true; $('newCatName').value = '';
  drawShots(); drawPick(); $('edit').showModal(); $('edit').scrollTop = 0;
}
// 可以選好幾個；點「其他」會清掉別的，全部取消就回到「其他」
const toggleCat = id => { const l = catsOf(draft).map(c => c.id); setCats(draft, id === 'other' ? [] : l.includes(id) ? l.filter(x => x !== id) : [...l, id]); };
const drawPick = () => $('pick').replaceChildren(...CATS.map((c, i) => el('button', { type: 'button', role: 'checkbox', css: { '--c': c.c }, aria: { checked: has(draft, c.id) }, onclick: () => { toggleCat(c.id); drawPick(); $('pick').children[i].focus(); } }, el('i'), c.name)),
  el('button', { type: 'button', className: 'more', textContent: '＋ 新類別', onclick: () => { $('newCat').hidden = false; $('newCatName').focus(); } }));
const drawShots = () => $('shots').replaceChildren(...draft.photos.map((p, i) => el('div', {}, paint(el('img', { alt: `第 ${i + 1} 張照片` }), p), el('button', { type: 'button', className: 'rm', textContent: '✕', aria: { label: `移除第 ${i + 1} 張照片` }, onclick: () => { draft.photos.splice(i, 1); draft.fresh.delete(p); drawShots(); } }))),
  el('button', { type: 'button', className: 'pickPh', textContent: draft.photos.length ? '再加照片' : '選照片', onclick: () => $('file').click() }));
async function addInEdit() {
  const mine = draft, c = await addCat($('newCatName').value); if (!c || draft !== mine) return;
  if (!has(draft, c.id)) toggleCat(c.id); $('newCat').hidden = true; $('newCatName').value = ''; drawPick();
}
$('newCatAdd').onclick = addInEdit;
// 按 Enter 是加入類別，不是送出整個活動；注音選字時的 Enter 不算
const onEnter = (id, fn) => $(id).addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); if (!e.isComposing && e.keyCode !== 229) fn(); } });
onEnter('newCatName', addInEdit);
async function takenOn(file) { // 從 EXIF 找拍攝時間；JPEG 和 HEIC 都是明文，取最早的一個
  const s = new TextDecoder('latin1').decode(await file.arrayBuffer());
  const hits = [...s.matchAll(/((?:19|20)\d\d):([01]\d):([0-3]\d) \d\d:\d\d:\d\d/g)].map(m => `${m[1]}-${m[2]}-${m[3]}`).filter(d => !isNaN(utc(d)) && iso(utc(d)) === d);
  return hits.sort()[0] || '';
}
async function shrink(file) {
  const u = URL.createObjectURL(file);
  try {
    const im = new Image(); im.src = u; await im.decode();
    const k = Math.min(1, 1600 / Math.max(im.naturalWidth, im.naturalHeight)), c = el('canvas', { width: Math.round(im.naturalWidth * k), height: Math.round(im.naturalHeight * k) });
    c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    const out = t => new Promise(r => c.toBlob(r, t, .8));
    let b = await out('image/webp'); if (b?.type !== 'image/webp') b = await out('image/jpeg');
    if (!b) throw 0; return b;
  } catch { throw new Error(`讀不到「${file.name}」這張圖片`); } finally { URL.revokeObjectURL(u); }
}
async function addFiles(files) {
  if (!files.length) return;
  const mine = draft, dates = []; let bad = '';
  $('save').disabled = true; $('shotHint').textContent = '正在處理照片…';
  for (const f of files) try {
    const b = await shrink(f), id = newId();
    mine.fresh.set(id, { type: b.type, bytes: await b.arrayBuffer() }); urls.set(id, URL.createObjectURL(b)); mine.photos.push(id);
    const d = await takenOn(f); if (d) dates.push(d);
  } catch (e) { bad = e.message; }
  $('save').disabled = false; if (draft !== mine) return;
  dates.sort();
  let hint = '';
  if (dates.length && !dateTouched) { $('start').value = dates[0]; $('end').value = dates.at(-1); hint = '日期已照拍攝日填好。'; }
  else if (!dates.length && !dateTouched) hint = '照片裡沒有拍攝日期，請確認下面的日期。';
  $('shotHint').textContent = bad || hint; drawShots();
}
$('file').onchange = () => { const f = [...$('file').files]; $('file').value = ''; addFiles(f); };
$('start').onchange = () => { dateTouched = true; if ($('end').value < $('start').value || draft.start === draft.end) $('end').value = $('start').value; };
$('end').onchange = () => { dateTouched = true; draft.end = ''; };
async function put(a, pics) {
  if (a.sample) { acts.set(a.id, a); return; }
  a.updated = Date.now();
  if (!memoryOnly) await DB.save(a, pics);
  acts.set(a.id, a); scheduleSync(a.deleted ? 9000 : 1500);
}
$('edit').querySelector('form').onsubmit = async e => {
  e.preventDefault();
  const err = m => { $('err').textContent = m; $('err').hidden = false; $('err').scrollIntoView({ block: 'nearest' }); };
  if (!$('newCat').hidden && $('newCatName').value.trim()) await addInEdit(); // 打了類別名稱，但忘了按「加入」
  const { fresh, isNew, ...a } = draft;
  Object.assign(a, { title: $('title').value.trim(), start: $('start').value, end: $('end').value || $('start').value, note: $('note').value.trim() });
  const lost = (acts.get(a.id)?.photos || []).filter(p => !a.photos.includes(p)); if (lost.length) a.gone = [...new Set([...(a.gone || []), ...lost])];
  if (!a.title && !a.photos.length) return err('請寫活動名稱，或選一張照片。');
  if (a.end < a.start) return err('結束日期要在開始日期之後。');
  $('save').disabled = true;
  try { await put(a, [...fresh]); } catch (x) { return err(`沒有存成功，內容還在這裡，可以再按一次。原因：${x?.message || x}`); } finally { $('save').disabled = false; }
  $('edit').close(); if (ui.pick.size && !catsOf(a).some(c => ui.pick.has(c.id))) ui.pick.add(catsOf(a)[0].id);
  if (!a.start.startsWith(ui.year) && !a.end.startsWith(ui.year)) ui.year = Number(a.start.slice(0, 4));
  render(); toast('存好了');
};
$('del').onclick = async () => {
  const old = acts.get(draft.id);
  try { await put({ ...old, deleted: Date.now() }); } catch (x) { $('err').textContent = `沒有刪除成功：${x?.message || x}`; $('err').hidden = false; return; }
  $('edit').close(); render(); toast('已刪除', async () => { await put({ ...old }); render(); });
};
$('editClose').onclick = () => $('edit').close();
let toastT;
function toast(text, undo) {
  const t = $('toast'); clearTimeout(toastT); t.firstChild.textContent = text; t.lastChild.hidden = !undo; t.lastChild.onclick = () => { t.hidden = true; undo?.(); };
  t.hidden = false; toastT = setTimeout(() => { t.hidden = true; }, undo ? 8000 : 2500);
}

/* ---------- 操作 ---------- */
$('prev').onclick = () => { ui.year--; render(); };
$('next').onclick = () => { ui.year++; render(); };
$('zoom').onclick = e => { if (e.target.dataset.v != null) { ui.view = e.target.dataset.v; if (ui.view === 'stats') ui.pick.clear(); render(); } };
$('add').onclick = () => openEdit(null);
$('mode').onclick = e => { if (e.target.dataset.v) { ui.mode = e.target.dataset.v; drawList(); } };
$('q').oninput = () => { if ($('q').value) ui.mode = 'all'; drawList(); };
let lastW = 0;
let lastH = innerHeight;
new ResizeObserver(() => { const w = $('cats').clientWidth; if (Math.abs(w - lastW) > 4) { lastW = w; render(); } }).observe($('cats'));
if (hover) addEventListener('resize', () => { if (innerHeight !== lastH) { lastH = innerHeight; render(); } }); // 手機的網址列會伸縮，不跟著重排

/* ---------- 同步 ---------- */
let syncing = false, syncError = '', syncTimer, lastSync = 0, upLeft = 0;
const real = () => [...acts.values()].filter(a => !a.sample);
const waitingUp = () => real().filter(a => synced[a.id] !== (a.updated || 0)).length + ((settings.updated || 0) > syncedSet ? 1 : 0);
async function load() {
  for (const a of seed.acts) if (!acts.has(a.id)) acts.set(a.id, a);
  for (const a of await DB.all()) acts.set(a.id, a);
  account = await DB.kv('account') || ''; files = await DB.kv('files') || {}; folderId = await DB.kv('folder') || '';
  synced = await DB.kv('synced') || {}; syncedSet = await DB.kv('syncedSet') || 0;
  const s = await DB.kv('settings'); if (s && Array.isArray(s.names) && Array.isArray(s.cats)) { settings = s; applyCats(); }
}
// 提醒列出現或消失時，日曆高度要重算
const showState = () => { const was = $('stale').hidden; syncButton(); if (was !== $('stale').hidden) render(); };
const clock = t => { const d = new Date(t); return `${d.getHours()}:${pad(d.getMinutes())}`; };
function syncButton() {
  const b = $('sync'); b.hidden = !Drive.enabled;
  b.textContent = syncing ? (upLeft ? `上傳中，剩 ${upLeft} 張` : '同步中') : !account ? '登入 Google' : !Drive.ready() ? '重新登入' : syncError ? '再試同步' : waitingUp() ? '等待同步' : lastSync ? `已同步 ${clock(lastSync)}` : '同步';
  b.classList.toggle('alert', !syncing && !!account && (!Drive.ready() || !!syncError));
  const n = waitingUp(), t = $('stale'); t.hidden = !Drive.enabled || !account || (Drive.ready() && !syncError) || syncing;
  t.firstChild.textContent = (n ? `有 ${n} 項修改還沒存到 Drive，其他裝置看不到。` : '這裡可能不是最新的內容。') + (Drive.ready() ? '' : 'Google 登入每小時會過期，');
  t.lastChild.textContent = Drive.ready() ? '再試一次' : '重新登入就會同步';
}
async function claimAccount() {
  const who = await Drive.account(), before = account;
  if (before && before !== who) {
    if (waitingUp()) { Drive.signOut(); throw new Error(`這台裝置還有 ${before} 沒同步的內容，請先用原本的帳號登入`); }
    if (!await ask(`這台裝置原本用 ${before}。改用 ${who} 會清掉這台裝置上的暫存，Drive 裡的內容不受影響。`, '切換帳號')) { Drive.signOut(); return false; }
    await wipe();
  }
  await DB.setKv('account', who); account = who; return true;
}
async function wipe() { await DB.clear(); acts.clear(); urls.clear(); settings = { names: [], cats: [], updated: 0 }; applyCats(); await load(); }
async function connect() {
  try {
    if (!Drive.ready()) { await Drive.signIn(account); if (!await claimAccount()) return; }
    render(); await sync();
  } catch (e) { toast(e.message); } finally { render(); if ($('settings').open) drawSettings(); }
}
async function sync() {
  if (syncing || !Drive.enabled || !Drive.ready() || !account || !navigator.onLine) return;
  syncing = true; const quiet = setTimeout(syncButton, 600); let changed = true;
  try { changed = await Drive.sync(n => { upLeft = n; syncButton(); }); syncError = ''; lastSync = Date.now(); }
  catch (e) { console.error(e); if (syncError !== e.message) toast(e.message); syncError = e.message; }
  clearTimeout(quiet); syncing = false; upLeft = 0;
  await load(); changed ? render() : showState(); if ($('settings').open) drawSettings();
  if (!syncError && waitingUp()) scheduleSync(); // 同步期間又有修改
}
function scheduleSync(ms = 1500) { clearTimeout(syncTimer); if (Drive.enabled) syncTimer = setTimeout(sync, ms); }
$('sync').onclick = $('stale').lastChild.onclick = connect;
addEventListener('online', () => scheduleSync(300));
// 開著的時候每分鐘、回到這個畫面時立刻，去 Drive 拿別台裝置的修改，也檢查網頁有沒有新版
const POLL = window.YB_POLL || 60e3;
function wake(force) {
  if (document.hidden) return;
  showState(); checkVersion();
  if (Date.now() - lastSync > (force ? 5e3 : POLL - 1e3)) scheduleSync(100);
}
document.addEventListener('visibilitychange', () => wake(true));
for (const e of ['focus', 'pageshow']) addEventListener(e, () => wake(true));
setInterval(wake, POLL);
async function checkVersion() {
  if (!Drive.enabled) return;
  try {
    const r = await fetch('version.txt', { cache: 'no-store' }), v = r.ok && Number(await r.text());
    // 正在編輯時不重新整理；同一版只試一次，避免一直重開
    if (!v || v <= VERSION || syncing || document.querySelector('dialog[open]') || sessionStorage.getItem('yb-tried') === String(v)) return;
    sessionStorage.setItem('yb-tried', v); location.reload();
  } catch {}
}

/* ---------- 設定、匯入與匯出 ---------- */
function ask(text, yes) {
  return new Promise(ok => { const d = $('ask'); d.querySelector('p').textContent = text; $('askYes').textContent = yes; d.returnValue = ''; d.onclose = () => ok(d.returnValue === 'yes'); d.showModal(); });
}
function drawSettings() {
  const n = live().filter(a => !a.sample).length, w = waitingUp();
  $('store').textContent = !Drive.enabled ? `內容只存在這個瀏覽器，共 ${n} 個活動。` : account ? `存在 ${account} 的 Google Drive「年記」資料夾，共 ${n} 個活動。${w ? '還有內容等待同步。' : ''}` : `還沒登入，${n} 個活動只存在這個瀏覽器。`;
  $('ver').textContent = `版本 ${VERSION}`;
  $('storeActions').replaceChildren(...[
    Drive.enabled && el('button', { className: 'pill', textContent: account && Drive.ready() ? '立即同步' : account ? '重新登入' : '登入 Google', onclick: connect }),
    folderId && el('a', { className: 'pill', textContent: '開啟 Drive 資料夾', target: '_blank', rel: 'noopener', href: `https://drive.google.com/drive/folders/${encodeURIComponent(folderId)}` }),
    account && el('button', { className: 'pill', textContent: '登出', onclick: signOut })].filter(Boolean));
  if (document.activeElement !== $('names')) $('names').value = settings.names.map(x => x.replaceAll('|', '=')).join('\n');
  if (!$('myCats').contains(document.activeElement)) drawCats();
}
$('gear').onclick = () => { $('ioHint').textContent = ''; drawSettings(); $('settings').showModal(); $('settings').scrollTop = 0; };
$('setClose').onclick = () => $('settings').close();
const lines = id => [...new Set($(id).value.split('\n').map(x => x.trim()).filter(Boolean))];
async function saveSettings(next) {
  settings = { ...settings, ...next, updated: Date.now() }; applyCats(); render();
  try { await DB.setKv('settings', settings); scheduleSync(); } catch (e) { toast(`設定沒有存成功：${e.message}`); }
}
$('names').onchange = () => {
  const names = lines('names').map(x => x.split(/[=＝|]/).map(y => y.trim()).filter(Boolean).join('|')).filter(Boolean);
  if (JSON.stringify(names) !== JSON.stringify(settings.names)) saveSettings({ names });
};
// 新增類別；同名的已經有了，就直接用原本那個
async function addCat(text) {
  const n = text.trim().slice(0, 12); if (!n) return null;
  const old = CATS.find(c => c.name === n); if (old) return old;
  const gone = BASE.find(c => c.name === n); if (gone) { await saveSettings({ hidden: settings.hidden.filter(x => x !== gone.id) }); return gone; } // 加回刪掉的內建類別
  const c = { id: 'c' + newId().slice(0, 8), name: n, c: EXTRA.find(c => !settings.cats.some(x => x.c === c)) || EXTRA[settings.cats.length % EXTRA.length] };
  await saveSettings({ cats: [...settings.cats, c] }); return c;
}
function drawCats() {
  const edit = (id, v) => saveSettings({ cats: settings.cats.map(x => x.id === id ? { ...x, ...v } : x) });
  const count = id => live().filter(a => ids(a).includes(id));
  const del = (c, next) => el('button', { type: 'button', className: 'pill danger', textContent: '刪除', aria: { label: `刪除類別「${c.name}」` }, onclick: async () => {
    const l = count(c.id), n = l.length, multi = l.some(a => catsOf(a).length > 1); if (n && !await ask(`刪除「${c.name}」？裡面的 ${n} 個活動會留著，${multi ? '還有其他類別的照樣顯示，沒有的' : ''}改顯示在「其他」。`, '刪除類別')) return;
    await saveSettings(next()); drawCats(); } });
  const hidden = settings.hidden || [], gone = BASE.filter(c => hidden.includes(c.id));
  $('myCats').replaceChildren(...CATS.filter(c => c.id !== 'other').map(c => settings.cats.some(x => x.id === c.id) ? el('div', { className: 'catRow' },
    el('input', { type: 'color', value: c.c, aria: { label: `「${c.name}」的顏色` }, onchange: e => edit(c.id, { c: e.target.value }) }),
    el('input', { value: c.name, maxLength: 12, aria: { label: `「${c.name}」的名稱` }, onchange: async e => {
      const n = e.target.value.trim(); if (!n || [...CATS, ...BASE].some(x => x.id !== c.id && x.name === n)) { if (n) toast(`已經有「${n}」了`); e.target.value = c.name; return; }
      await edit(c.id, { name: n }); drawCats(); } }),
    del(c, () => ({ cats: settings.cats.filter(x => x.id !== c.id) })))
    : el('div', { className: 'catRow', css: { '--c': c.c } }, el('i'), el('span', { textContent: c.name }), del(c, () => ({ hidden: [...(settings.hidden || []), c.id] })))),
    gone.length ? el('p', { className: 'small gone' }, '已刪除的內建類別，點一下可以加回來：', ...gone.map(c => el('button', { type: 'button', textContent: c.name, aria: { label: `加回「${c.name}」` }, onclick: async () => { await saveSettings({ hidden: settings.hidden.filter(x => x !== c.id) }); drawCats(); } }))) : '');
}
const addInSettings = async () => { const before = CATS.length, c = await addCat($('setCatName').value); if (!c) return; if (CATS.length === before) toast(`已經有「${c.name}」了`); $('setCatName').value = ''; drawCats(); };
$('setCatAdd').onclick = addInSettings; onEnter('setCatName', addInSettings);
async function signOut() {
  if (!await ask(waitingUp() ? '還有內容沒有同步，登出會一起刪掉。確定登出？' : '登出並清掉這台裝置上的暫存？Drive 裡的內容不受影響。', '登出')) return;
  clearTimeout(syncTimer); Drive.signOut(); await wipe(); $('settings').close(); render();
}
const toBytes = d => { const m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/s.exec(d); return m && { type: m[1], bytes: Uint8Array.from(atob(m[2]), c => c.charCodeAt(0)).buffer }; };
const okDay = d => /^\d{4}-\d\d-\d\d$/.test(d) && !isNaN(utc(d)) && iso(utc(d)) === d;
// 收匯出的 .json，也收 Mac 上的試看版「打開我.html」。已經有的活動不會重複，也不會蓋掉後來的修改
async function importFile(file) {
  const text = await file.text(), k = text.indexOf('/*SEED*/'); let j;
  try { j = JSON.parse(k < 0 ? text : text.slice(k + 8, text.indexOf('/*END*/', k))); } catch { throw new Error('這不是年記的檔案'); }
  if (!Array.isArray(j?.acts)) throw new Error('這不是年記的檔案');
  const good = j.acts.filter(a => a && typeof a.id === 'string' && okDay(a.start) && okDay(a.end) && a.end >= a.start && !a.deleted).map(a => ({
    id: a.id, start: a.start, end: a.end, title: String(a.title || '').slice(0, 200), cat: String(a.cat || 'other'), ...(Array.isArray(a.cats) && a.cats.length > 1 ? { cats: a.cats.map(String) } : {}), note: String(a.note || ''), photos: (Array.isArray(a.photos) ? a.photos : []).filter(p => typeof p === 'string'), updated: Number(a.updated) || 1 }));
  const have = new Set(await DB.picIds()), known = new Set((await DB.all()).map(a => a.id)); let np = 0;
  for (const id of new Set(good.flatMap(a => a.photos))) { if (have.has(id) || files[id] || typeof j.pics?.[id] !== 'string') continue; const v = toBytes(j.pics[id]); if (v) { await DB.putPic(id, v); np++; } }
  const na = await DB.merge(good);
  const S = j.settings || j, cats = (S.cats || []).filter(c => c?.id && c.name && /^#[0-9a-f]{6}$/i.test(c.c) && !settings.cats.some(x => x.id === c.id || x.name === c.name)), names = (S.names || []).filter(n => typeof n === 'string' && !settings.names.includes(n));
  if (cats.length || names.length) { settings = { ...settings, names: [...settings.names, ...names], cats: [...settings.cats, ...cats.map(({ id, name, c }) => ({ id, name, c }))], updated: Date.now() }; await DB.setKv('settings', settings); }
  for (const a of live()) if (a.sample) acts.delete(a.id);
  await load(); if (good.length) ui.year = Number(good.map(a => a.start).sort().at(-1).slice(0, 4));
  render(); scheduleSync(300);
  return na ? `匯入了 ${na} 個活動、${np} 張照片。` : `檔案裡的 ${good.filter(a => known.has(a.id)).length} 個活動都已經在這裡了。`;
}
$('importFile').onchange = async () => {
  const f = $('importFile').files[0]; $('importFile').value = ''; if (!f) return;
  $('ioHint').textContent = '正在匯入，請不要關掉頁面…'; $('importBtn').disabled = true;
  let m; try { m = await importFile(f); } catch (e) { m = `沒有匯入成功：${e.message}`; }
  drawSettings(); $('ioHint').textContent = m; $('importBtn').disabled = false;
};
$('importBtn').onclick = () => $('importFile').click();
$('exportBtn').onclick = async () => {
  $('ioHint').textContent = '正在準備檔案…';
  try {
    const list = live().filter(a => !a.sample).map(({ gone, ...a }) => a), out = {}; let miss = 0;
    for (const id of new Set(list.flatMap(a => a.photos))) {
      if (seed.pics[id]) { out[id] = seed.pics[id]; continue; }
      await url(id).catch(() => {}); const v = await DB.pic(id);
      if (v) out[id] = await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(new Blob([v.bytes], { type: v.type })); }); else miss++;
    }
    const u = URL.createObjectURL(new Blob([JSON.stringify({ yearbook: 1, settings, acts: list, pics: out })], { type: 'application/json' }));
    el('a', { href: u, download: `年記備份 ${today()}.json` }).click(); setTimeout(() => URL.revokeObjectURL(u), 60e3);
    $('ioHint').textContent = miss ? `備份好了，但有 ${miss} 張照片讀不到，沒有包含在內。` : '備份檔已經下載。';
  } catch (e) { $('ioHint').textContent = `沒有備份成功：${e.message}`; }
};

(async () => {
  try { await load(); } catch { memoryOnly = true; }
  if (window.SHOW_SAMPLES) { $('gear').hidden = true; addSamples(); } else render();
  document.fonts?.ready.then(render);
  scheduleSync(300);
  if (Drive.enabled && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
