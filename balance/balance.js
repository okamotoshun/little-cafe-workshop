// バランス可視化ページ。data.json（tool/balance/run.dart の summary.json）を読んでグラフにする。
// 文字列はすべて textContent で入れる（データから来た名前を HTML として扱わない）。
(function () {
  'use strict';
  const SVG = 'http://www.w3.org/2000/svg';

  const T = {
    strategies: {
      doNothing: { ja: '何もしない', en: 'Do nothing', dja: '最初の設定のまま、毎日開店する。', den: 'Keeps the starting setup and opens every day.' },
      beginner: { ja: '初心者', en: 'Beginner', dja: '多めに仕入れ、列ができたらスタッフを足す。値段は変えない。', den: 'Overstocks, hires when queues form, never changes prices.' },
      steady: { ja: '堅実', en: 'Steady', dja: '実績にあわせて仕入れ、標準の値段で営業。週1回休む。', den: 'Orders from recent demand at standard prices, one day off a week.' },
      highPrice: { ja: '高単価', en: 'Premium', dja: '堅実と同じ仕入れで、値段を3割上げる。', den: 'Like Steady but with prices 30% higher.' },
      lowPrice: { ja: '薄利多売', en: 'Low price', dja: '値段を2割下げ、多めに仕入れる。', den: 'Prices 20% lower, with extra stock.' },
      random: { ja: 'でたらめ', en: 'Random', dja: 'メニュー・値段・仕入れを毎日でたらめに決める（計算が壊れないかの確認用）。', den: 'Random menu, prices and orders every day (to check nothing breaks).' },
    },
    locations: {
      stationFront: { ja: '駅前', en: 'Station front' },
      harborStreet: { ja: '港通り', en: 'Harbor street' },
      residentialCorner: { ja: '住宅街の角', en: 'Residential corner' },
    },
    ui: {
      runs: { ja: '回の営業', en: 'café runs' },
      violations: { ja: '計算の食い違い', en: 'accounting errors' },
      luck: { ja: '運で決まる割合', en: 'share decided by luck' },
      spread: { ja: '場所による差（一番/最下位）', en: 'location gap (best/worst)' },
      meta: { ja: (d) => `${d.days}日 × 乱数 ${d.seeds}通り × 作戦 ${d.strategies.length} × 場所 ${d.locations.length}（計 ${d.runs} 回、${(d.elapsedMs / 1000).toFixed(1)}秒）・作成 ${fmtDate(d.generatedAt, 'ja')}`,
              en: (d) => `${d.days} days × ${d.seeds} seeds × ${d.strategies.length} strategies × ${d.locations.length} locations (${d.runs} runs in ${(d.elapsedMs / 1000).toFixed(1)} s) · generated ${fmtDate(d.generatedAt, 'en')}` },
      day: { ja: (n) => `${n}日目`, en: (n) => `Day ${n}` },
      dayAxis: { ja: '日', en: 'day' },
      ok: { ja: '✓ 合格', en: '✓ Met' },
      ng: { ja: '✗ 未達', en: '✗ Not yet' },
      noData: { ja: 'データ（data.json）を読み込めませんでした。tool/site/build.sh でサイトを組み立ててから開いてください。', en: 'Could not load data.json. Build the site with tool/site/build.sh first.' },
      cols: {
        ja: ['作戦', '営業利益/日', '原価率', '人件費率', 'FL比率', '廃棄/売上', '評価★', '資金切れ', '倒産'],
        en: ['Strategy', 'Profit/day', 'Food cost', 'Labor', 'FL ratio', 'Waste/sales', 'Rating', 'Ran out of cash', 'Bankrupt'],
      },
    },
  };

  let data = null;
  let location = null;
  let focus = null; // 凡例で強調している作戦
  const lang = () => (window.siteLang ? window.siteLang() : 'ja');
  const tr = (o) => o[lang()];
  const color = (s) => `var(--s-${s})`;
  const nf = () => new Intl.NumberFormat(lang() === 'ja' ? 'ja-JP' : 'en-US');
  // お金は内部の基準単位（円相当）。サイトは日本語なら円、英語なら単位なしの数値＋「¥」で統一する
  const yen = (v) => `${v < 0 ? '−' : ''}¥${nf().format(Math.abs(Math.round(v)))}`;
  const pct = (v) => (v == null ? '–' : `${(+v).toFixed(1)}%`);
  function fmtDate(iso, l) {
    if (!iso) return '–';
    return new Date(iso).toLocaleDateString(l === 'ja' ? 'ja-JP' : 'en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  }
  function el(tag, attrs = {}, text) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    if (text != null) e.textContent = text;
    return e;
  }
  function s(tag, attrs = {}, text) {
    const e = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    if (text != null) e.textContent = text;
    return e;
  }
  const groupsAt = (loc) => data.strategies.map((st) => data.groups.find((g) => g.strategy === st && g.location === loc));

  // ---- ツールチップ ----
  const tip = document.getElementById('tooltip');
  function showTip(evt, title, rows) {
    tip.replaceChildren(el('div', { class: 't' }, title));
    for (const r of rows) {
      const row = el('div', { class: 'row' });
      const name = el('span');
      if (r.color) { const k = el('i', { class: 'key' }); k.style.borderColor = r.color; name.append(k); }
      name.append(document.createTextNode(r.label));
      row.append(el('b', {}, r.value), name);
      tip.append(row);
    }
    tip.hidden = false;
    const pad = 14;
    const w = tip.offsetWidth, h = tip.offsetHeight;
    let x = evt.clientX + pad, y = evt.clientY + pad;
    if (x + w > innerWidth - 8) x = evt.clientX - w - pad;
    if (y + h > innerHeight - 8) y = evt.clientY - h - pad;
    tip.style.left = `${Math.max(8, x)}px`;
    tip.style.top = `${Math.max(8, y)}px`;
  }
  const hideTip = () => { tip.hidden = true; };

  // ---- 目盛り ----
  function niceTicks(min, max, count) {
    const span = max - min || 1;
    const step0 = span / count;
    const mag = Math.pow(10, Math.floor(Math.log10(step0)));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((v) => span / v <= count) || mag * 10;
    const ticks = [];
    const end = Math.ceil(max / step) * step;
    for (let v = Math.floor(min / step) * step; v <= end + 1e-9; v += step) ticks.push(v);
    return ticks;
  }
  const short = (v) => {
    const a = Math.abs(v);
    if (lang() === 'ja') return a >= 10000 ? `${v / 10000}万` : nf().format(v);
    return a >= 1000 ? `${v / 1000}k` : nf().format(v);
  };

  // ---- KPI ----
  function renderKpis() {
    const box = document.getElementById('kpis');
    const items = [
      [nf().format(data.runs), tr(T.ui.runs)],
      [String(data.violations), tr(T.ui.violations)],
      [`${data.luckSharePercent}%`, tr(T.ui.luck)],
      [data.locationSpreadRatio == null ? '∞' : `${data.locationSpreadRatio}×`, tr(T.ui.spread)],
    ];
    box.replaceChildren(...items.map(([v, l]) => {
      const k = el('div', { class: 'kpi' });
      k.append(el('div', { class: 'v' }, v), el('div', { class: 'l' }, l));
      return k;
    }));
    document.getElementById('meta').textContent = tr(T.ui.meta)(data);
  }

  // ---- 合格ライン（docs/09_variations_and_balance.md 2.5節のうち、今測れるもの） ----
  function renderChecks() {
    const L = lang();
    const locName = (id) => (T.locations[id] || { ja: id, en: id })[L];
    const beginner = data.groups.filter((g) => g.strategy === 'beginner');
    const worstBeg = beginner.reduce((a, b) => (b.bankruptRate > a.bankruptRate ? b : a), beginner[0]);
    const steady = data.groups.filter((g) => g.strategy === 'steady');
    const fl = steady.map((g) => g.medianFlRatioPercent).filter((v) => v != null);
    const checks = [
      {
        ok: data.violations === 0,
        ja: 'M10　お金・在庫・人数の計算が1件も食い違わない', en: 'M10 · No accounting errors in money, stock or headcount',
        dja: `${data.violations} 件`, den: `${data.violations} found`,
      },
      {
        ok: data.luckSharePercent <= 30,
        ja: 'M5　運で決まる割合が3割以下', en: 'M5 · Luck explains at most 30% of the spread',
        dja: `${data.luckSharePercent}%`, den: `${data.luckSharePercent}%`,
      },
      {
        ok: data.locationSpreadRatio != null && data.locationSpreadRatio <= 3,
        ja: 'M1　場所による差が3倍以内', en: 'M1 · Best vs worst location within 3×',
        dja: data.locationSpreadRatio == null ? '勝ち筋のない場所がある' : `${data.locationSpreadRatio} 倍`,
        den: data.locationSpreadRatio == null ? 'a location has no winning strategy' : `${data.locationSpreadRatio}×`,
      },
      worstBeg && {
        ok: worstBeg.bankruptRate < 0.05,
        ja: 'M4　初心者の倒産率が5%未満（どの場所でも）', en: 'M4 · Beginner bankruptcy under 5% in every location',
        dja: `一番高い場所：${locName(worstBeg.location)} ${Math.round(worstBeg.bankruptRate * 100)}%`,
        den: `worst: ${locName(worstBeg.location)} ${Math.round(worstBeg.bankruptRate * 100)}%`,
      },
      fl.length && {
        ok: fl.every((v) => v >= 50 && v <= 65),
        ja: 'M9　上手な作戦（堅実）の FL比率が 50〜65%', en: 'M9 · A good player (Steady) has an FL ratio of 50–65%',
        dja: `${Math.min(...fl).toFixed(1)}〜${Math.max(...fl).toFixed(1)}%`,
        den: `${Math.min(...fl).toFixed(1)}–${Math.max(...fl).toFixed(1)}%`,
      },
    ].filter(Boolean);
    document.getElementById('checks').replaceChildren(...checks.map((c) => {
      const li = el('li');
      li.append(
        el('span', { class: `st ${c.ok ? 'ok' : 'ng'}` }, c.ok ? tr(T.ui.ok) : tr(T.ui.ng)),
        el('span', {}, c[L]),
        el('span', { class: 'detail' }, c['d' + L]),
      );
      return li;
    }));
  }

  // ---- 場所の切り替え ----
  function renderFilters() {
    const box = document.getElementById('filters');
    box.replaceChildren(...data.locations.map((loc) => {
      const b = el('button', { type: 'button', 'aria-pressed': String(loc === location) }, (T.locations[loc] || { ja: loc, en: loc })[lang()]);
      b.addEventListener('click', () => { location = loc; renderAll(); });
      return b;
    }));
  }

  function renderLegend() {
    const box = document.getElementById('legend-cash');
    box.replaceChildren(...data.strategies.map((st) => {
      const b = el('button', { type: 'button', 'aria-pressed': String(focus === st) });
      const k = el('i', { class: 'key' });
      k.style.borderColor = color(st);
      b.append(k, document.createTextNode((T.strategies[st] || { ja: st, en: st })[lang()]));
      b.addEventListener('mouseenter', () => { focus = st; renderCash(); });
      b.addEventListener('mouseleave', () => { focus = null; renderCash(); });
      b.addEventListener('focus', () => { focus = st; renderCash(); });
      b.addEventListener('blur', () => { focus = null; renderCash(); });
      return b;
    }));
  }

  // ---- 現金の推移（折れ線） ----
  function renderCash() {
    const box = document.getElementById('chart-cash');
    const groups = groupsAt(location);
    const W = Math.max(320, box.clientWidth || 960), H = W < 600 ? 260 : 340, m = { t: 12, r: 16, b: 30, l: 52 };
    const days = data.days;
    const all = groups.flatMap((g) => g.cash.p50);
    const lo = Math.min(0, ...all), hi = Math.max(...all);
    const ticks = niceTicks(lo, hi, 5);
    const y0 = ticks[0], y1 = ticks[ticks.length - 1];
    const x = (i) => m.l + (i / (days - 1)) * (W - m.l - m.r);
    const y = (v) => H - m.b - ((v - y0) / (y1 - y0)) * (H - m.t - m.b);
    const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': tr({ ja: '手元の現金の推移', en: 'Cash on hand over time' }) });
    for (const t of ticks) {
      svg.append(s('line', { class: t === 0 ? 'zero-line' : 'grid-line', x1: m.l, x2: W - m.r, y1: y(t), y2: y(t) }));
      svg.append(s('text', { x: m.l - 8, y: y(t) + 4, 'text-anchor': 'end' }, short(t)));
    }
    for (const d of niceTicks(1, days, W < 600 ? 4 : 6).filter((d) => d >= 1 && d <= days)) {
      svg.append(s('text', { x: x(d - 1), y: H - 8, 'text-anchor': 'middle' }, d === 1 ? tr(T.ui.day)(1) : String(d)));
    }
    groups.forEach((g, i) => {
      const st = data.strategies[i];
      const path = g.cash.p50.map((v, d) => `${d ? 'L' : 'M'}${x(d).toFixed(1)},${y(v).toFixed(1)}`).join('');
      const p = s('path', { d: path, class: `series${focus && focus !== st ? ' dim' : ''}` });
      p.style.stroke = color(st);
      svg.append(p);
    });
    const cross = s('line', { class: 'crosshair', y1: m.t, y2: H - m.b, visibility: 'hidden' });
    svg.append(cross);
    const hit = s('rect', { x: m.l, y: m.t, width: W - m.l - m.r, height: H - m.t - m.b, fill: 'transparent', tabindex: '0' });
    const at = (evt) => {
      const r = svg.getBoundingClientRect();
      const px = ((evt.clientX - r.left) / r.width) * W;
      return Math.max(0, Math.min(days - 1, Math.round(((px - m.l) / (W - m.l - m.r)) * (days - 1))));
    };
    hit.addEventListener('pointermove', (evt) => {
      const d = at(evt);
      cross.setAttribute('x1', x(d)); cross.setAttribute('x2', x(d)); cross.setAttribute('visibility', 'visible');
      const rows = groups.map((g, i) => ({ v: g.cash.p50[d], st: data.strategies[i] }))
        .sort((a, b) => b.v - a.v)
        .map((r) => ({ value: yen(r.v), label: T.strategies[r.st][lang()], color: color(r.st) }));
      showTip(evt, tr(T.ui.day)(d + 1), rows);
    });
    hit.addEventListener('pointerleave', () => { cross.setAttribute('visibility', 'hidden'); hideTip(); });
    svg.append(hit);
    box.replaceChildren(svg);
  }

  // ---- 1回ずつの営業利益（点の帯） ----
  function renderProfit() {
    const box = document.getElementById('chart-profit');
    const groups = groupsAt(location);
    const rowH = 40, W = Math.max(320, box.clientWidth || 960), m = { t: 8, r: 16, b: 30, l: W < 600 ? 80 : 96 };
    const H = m.t + m.b + rowH * groups.length;
    const all = groups.flatMap((g) => g.profitPerDay);
    const ticks = niceTicks(Math.min(0, ...all), Math.max(0, ...all), W < 600 ? 4 : 6);
    const x0 = ticks[0], x1 = ticks[ticks.length - 1];
    const x = (v) => m.l + ((v - x0) / (x1 - x0)) * (W - m.l - m.r);
    const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': tr({ ja: '1日あたりの営業利益', en: 'Operating profit per day' }) });
    for (const t of ticks) {
      svg.append(s('line', { class: t === 0 ? 'zero-line' : 'grid-line', x1: x(t), x2: x(t), y1: m.t, y2: H - m.b }));
      svg.append(s('text', { x: x(t), y: H - 8, 'text-anchor': 'middle' }, short(t)));
    }
    groups.forEach((g, i) => {
      const st = data.strategies[i];
      const cy = m.t + rowH * i + rowH / 2;
      svg.append(s('text', { class: 'row-label', x: m.l - 10, y: cy + 4, 'text-anchor': 'end' }, T.strategies[st][lang()]));
      // 同じ値が重ならないよう、行の中で少し上下にずらす（決まったずらし方なので毎回同じ絵になる）
      g.profitPerDay.forEach((v, k) => {
        const jitter = ((k * 7) % 11 - 5) * 2;
        const c = s('circle', { class: 'dot', cx: x(v), cy: cy + jitter, r: 4.5, tabindex: '-1' });
        c.style.fill = color(st);
        svg.append(c);
        const hitC = s('circle', { cx: x(v), cy: cy + jitter, r: 12, fill: 'transparent' });
        hitC.addEventListener('pointermove', (evt) => showTip(evt, `${T.strategies[st][lang()]} · seed ${k + 1}`, [
          { value: yen(v), label: tr({ ja: '営業利益/日', en: 'profit/day' }), color: color(st) },
        ]));
        hitC.addEventListener('pointerleave', hideTip);
        svg.append(hitC);
      });
      svg.append(s('line', { class: 'median-tick', x1: x(g.medianProfitPerDay), x2: x(g.medianProfitPerDay), y1: cy - 14, y2: cy + 14 }));
    });
    box.replaceChildren(svg);
  }

  // ---- 表（グラフの数字をすべて文字でも読めるように） ----
  function renderTable() {
    const table = document.getElementById('table');
    const cols = tr(T.ui.cols);
    const head = el('tr');
    cols.forEach((c, i) => head.append(el('th', i ? { class: 'num' } : {}, c)));
    const rows = groupsAt(location).map((g, i) => {
      const st = data.strategies[i];
      const tr_ = el('tr');
      const name = el('td');
      const k = el('i', { class: 'key' });
      k.style.cssText = `display:inline-block;width:12px;border-top:2px solid ${color(st)};margin-right:8px;vertical-align:middle`;
      name.append(k, document.createTextNode(T.strategies[st][lang()]));
      tr_.append(name);
      [yen(g.medianProfitPerDay), pct(g.medianCostRatePercent), pct(g.medianLaborRatePercent), pct(g.medianFlRatioPercent),
        pct(g.medianWastePercent), `★${g.medianFinalRating.toFixed(2)}`, `${Math.round(g.ranOutOfCashRate * 100)}%`,
        `${Math.round(g.bankruptRate * 100)}%`].forEach((v) => tr_.append(el('td', { class: 'num' }, v)));
      return tr_;
    });
    const thead = el('thead'); thead.append(head);
    const tbody = el('tbody'); tbody.append(...rows);
    table.replaceChildren(thead, tbody);
  }

  function renderStrategies() {
    const box = document.getElementById('strategies');
    box.replaceChildren(...data.strategies.map((st) => {
      const c = el('div', { class: 'card' });
      const h = el('h3', { style: 'margin-top:0;display:flex;align-items:center;gap:8px' });
      const k = el('i', { class: 'key' });
      k.style.cssText = `display:inline-block;width:16px;border-top:3px solid ${color(st)}`;
      h.append(k, document.createTextNode(T.strategies[st][lang()]));
      c.append(h, el('p', { style: 'margin:0' }, T.strategies[st]['d' + lang()]));
      return c;
    }));
  }

  function renderAll() {
    if (!data) return;
    renderKpis(); renderChecks(); renderFilters(); renderLegend();
    renderCash(); renderProfit(); renderTable(); renderStrategies();
  }

  document.addEventListener('langchange', renderAll);
  let resizeTimer = null;
  let lastWidth = innerWidth;
  addEventListener('resize', () => {
    if (innerWidth === lastWidth) return;
    lastWidth = innerWidth;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => { if (data) { renderCash(); renderProfit(); } }, 150);
  });
  fetch('data.json')
    .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then((d) => { data = d; location = d.locations[0]; renderAll(); })
    .catch(() => { document.getElementById('meta').textContent = tr(T.ui.noData); });
})();
