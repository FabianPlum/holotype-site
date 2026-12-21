/* Holotype website: theme switch, chapter bar, the figures (drawn from the data that the build wrote into the page),
   the table views and the demo loader. No library. */
(() => {
  'use strict';
  const D = JSON.parse(document.getElementById('figdata').textContent);
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const NS = 'http://www.w3.org/2000/svg';
  const S = (tag, attrs, parent, text) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (text != null) e.textContent = text; if (parent) parent.append(e); return e; };
  const H = (tag, cls, text, parent) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; if (parent) parent.append(e); return e; };
  const num = (x, d = 0) => x.toLocaleString('en-GB', { minimumFractionDigits: d, maximumFractionDigits: d });
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const root = document.documentElement;

  /* ------------------------------------------------------------ theme */
  const demoFrames = [];
  const themeNow = () => root.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  const pushTheme = f => { try { f.contentDocument.documentElement.setAttribute('data-theme', themeNow()); } catch (e) { /* not ready yet */ } };
  $('#theme').addEventListener('click', () => {
    const t = themeNow() === 'dark' ? 'light' : 'dark';
    root.setAttribute('data-theme', t);
    try { localStorage.setItem('holotype-theme', t); } catch (e) { /* private mode */ }
    demoFrames.forEach(pushTheme);
  });

  /* ------------------------------------------------------------ chapter bar: each chapter fills as it is read */
  const secs = $$('main > section.ch'), items = $$('.bar ol li');
  let ticking = false;
  const progress = () => {
    ticking = false;
    const mid = innerHeight * 0.5, end = scrollY + innerHeight >= root.scrollHeight - 2;
    secs.forEach((s, i) => {
      const r = s.getBoundingClientRect();
      let p = Math.min(1, Math.max(0, (mid - r.top) / r.height));
      if (end && i === secs.length - 1) p = 1;
      items[i].querySelector('.fill').style.width = (100 * p).toFixed(1) + '%';
      items[i].classList.toggle('on', p > 0 && p < 1);
    });
  };
  const onScroll = () => { if (!ticking) { ticking = true; requestAnimationFrame(progress); } };
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', onScroll);
  progress();

  /* ------------------------------------------------------------ helpers shared by the figures */
  function tipFor(host) {
    const t = H('div', 'tip gone', null, host);
    return {
      show(html, x, y) {
        t.innerHTML = html; t.classList.remove('gone');
        const w = t.offsetWidth, W = host.clientWidth;
        t.style.left = Math.min(Math.max(x, w / 2 - 6), W - w / 2 + 6) + 'px';
        t.style.top = y + 'px';
        const above = host.getBoundingClientRect().top + y - t.offsetHeight - 14;
        t.style.transform = above < $('.bar').offsetHeight + 4 ? 'translate(-50%, 14px)' : '';
      },
      hide() { t.classList.add('gone'); },
    };
  }
  function table(id, heads, rows) {       // heads: [label, numeric?]; rows: arrays of cell text
    const host = document.getElementById(id), tb = H('table', '', null, host);
    const tr = H('tr', '', null, H('thead', '', null, tb));
    heads.forEach(h => { const th = H('th', h[1] ? 'num' : '', h[0], tr); th.scope = 'col'; });
    const body = H('tbody', '', null, tb);
    for (const r of rows) { const row = H('tr', '', null, body); r.forEach((c, i) => H('td', heads[i][1] ? 'num' : '', c, row)); }
  }
  for (const b of $$('[data-table]')) {
    b.addEventListener('click', () => {
      const on = document.getElementById(b.dataset.table).classList.toggle('on');
      b.setAttribute('aria-expanded', on); b.textContent = on ? 'Hide data' : 'Data';
    });
  }
  /* draws again whenever the width of the host changes, so that lettering keeps its size on every screen */
  function responsive(host, draw) {
    let last = -1;
    const go = () => { const w = host.clientWidth; if (w && w !== last) { last = w; draw(w); } };
    new ResizeObserver(go).observe(host); go();
  }

  /* ------------------------------------------------------------ Fig. 2: three rigs */
  (function rigs() {
    const host = $('#rigs');
    for (const r of D.rigs) {
      const fig = H('div', 'rig', null, host);
      const svg = S('svg', { viewBox: `0 0 ${r.w} ${r.h}`, role: 'img', 'aria-label': `${r.name}. Outline of the mean shape with its ${r.joints} joints.` }, fig);
      S('path', { d: r.outline, class: 'sil' }, svg);
      for (const b of r.bones) if (b[0] !== b[2] || b[1] !== b[3]) S('line', { x1: b[0], y1: b[1], x2: b[2], y2: b[3], class: 'bone' }, svg);
      r.dots.forEach((p, i) => { if (i) S('circle', { cx: p[0], cy: p[1], r: 7, class: 'joint' }, svg); });
      S('circle', { cx: r.dots[0][0], cy: r.dots[0][1], r: 12, class: 'joint root' }, svg);
      H('h4', '', r.name, fig);
      H('p', '', null, fig).innerHTML = `${esc(r.sub)}<br><b>${r.joints}</b> joints · <b>${num(r.vertices)}</b> vertices · <b>${r.shape_components}</b> shape components`;
    }
    table('t-rigs', [['Model'], ['Skeleton'], ['Joints', 1], ['Joints with limits', 1], ['Vertices', 1], ['Shape components', 1]],
      D.rigs.map(r => [r.name, r.sub, r.joints, r.limited_joints, num(r.vertices), r.shape_components]));
  })();

  /* ------------------------------------------------------------ Fig. 4: components (two line charts on a log axis) */
  function lineChart(host, o) {
    const tip = tipFor(host);
    responsive(host, W => {
      host.querySelector('svg')?.remove();
      const Ht = o.h, m = { l: 34, r: 16, t: 14, b: 36 }, pw = W - m.l - m.r, ph = Ht - m.t - m.b;
      const lx = Math.log(o.x[0]), ux = Math.log(o.x[1]);
      const X = k => m.l + (Math.log(k) - lx) / (ux - lx) * pw, Y = v => m.t + (1 - (v - o.y[0]) / (o.y[1] - o.y[0])) * ph;
      const svg = S('svg', { width: W, height: Ht, viewBox: `0 0 ${W} ${Ht}`, role: 'img', 'aria-label': o.label });
      for (const v of o.yticks) { S('line', { x1: m.l, x2: m.l + pw, y1: Y(v), y2: Y(v), class: v === o.y[0] ? 'axis' : 'grid' }, svg); S('text', { x: m.l - 7, y: Y(v) + 4, 'text-anchor': 'end' }, svg, o.yfmt(v)); }
      for (const k of o.xticks) { S('line', { x1: X(k), x2: X(k), y1: m.t + ph, y2: m.t + ph + 5, class: 'axis' }, svg); S('text', { x: X(k), y: m.t + ph + 19, 'text-anchor': 'middle' }, svg, k); }
      S('text', { x: m.l + pw, y: Ht - 2, 'text-anchor': 'end' }, svg, 'shape components (log scale)');
      S('line', { x1: X(o.mark), x2: X(o.mark), y1: m.t, y2: m.t + ph, class: 'ref' }, svg);
      for (const s of o.series) {
        S('path', { d: s.pts.map((p, i) => (i ? 'L' : 'M') + X(p[0]).toFixed(1) + ',' + Y(p[1]).toFixed(1)).join(''), class: s.cls }, svg);
        if (s.dots) for (const p of s.pts) if (p[0] !== o.mark) S('circle', { cx: X(p[0]), cy: Y(p[1]), r: 4, class: 'mk small' }, svg);
      }
      for (const a of o.notes) {
        S('circle', { cx: X(a.k), cy: Y(a.v), r: 5, class: 'mk ' + a.cls }, svg);
        S('text', { x: X(a.k) + 10, y: Y(a.v) + (a.up ? -11 : 18), class: 'lab' }, svg, a.text);
      }
      const cross = S('line', { y1: m.t, y2: m.t + ph, class: 'cross', visibility: 'hidden' }, svg);
      const hot = o.series.map(s => S('circle', { r: 5, class: 'hl', visibility: 'hidden' }, svg));
      const ks = o.series[0].pts.map(p => p[0]);
      const move = e => {
        const r = svg.getBoundingClientRect(), px = e.clientX - r.left;
        let best = 0; ks.forEach((k, i) => { if (Math.abs(X(k) - px) < Math.abs(X(ks[best]) - px)) best = i; });
        const k = ks[best]; cross.setAttribute('x1', X(k)); cross.setAttribute('x2', X(k)); cross.setAttribute('visibility', 'visible');
        o.series.forEach((s, j) => { hot[j].setAttribute('cx', X(k)); hot[j].setAttribute('cy', Y(s.pts[best][1])); hot[j].setAttribute('visibility', 'visible'); });
        tip.show(o.tip(best), X(k), Y(Math.max(...o.series.map(s => s.pts[best][1]))));
      };
      const leave = () => { cross.setAttribute('visibility', 'hidden'); hot.forEach(h => h.setAttribute('visibility', 'hidden')); tip.hide(); };
      svg.addEventListener('pointermove', move); svg.addEventListener('pointerdown', move); svg.addEventListener('pointerleave', leave);
      host.prepend(svg);
    });
  }
  (function components() {
    const C = D.components, V = C.variance, Q = C.distance, K = C.k_model, K90 = C.k_90;
    const vAt = k => V.cum_pct[V.k.indexOf(k)], iK = Q.k.indexOf(K);
    lineChart($('#c-var'), {
      h: 280, x: [1, 100], y: [70, 100], yticks: [70, 80, 90, 100], yfmt: v => v, xticks: [1, 2, 5, 10, 25, 50, 100], mark: K,
      label: `Share of the shape variation held by the first components. ${K} components hold ${vAt(K).toFixed(1)} percent.`,
      series: [{ cls: 'l1', pts: V.k.map((k, i) => [k, V.cum_pct[i]]) }],
      notes: [{ k: K, v: vAt(K), cls: 'red', text: `${vAt(K).toFixed(1)} %` }, { k: K90, v: vAt(K90), cls: 'hollow', text: `${vAt(K90).toFixed(1)} %` }],
      tip: i => `<b>${V.k[i]}</b> component${V.k[i] > 1 ? 's' : ''}<br>${V.cum_pct[i].toFixed(1)} % of the variation`,
    });
    lineChart($('#c-dist'), {
      h: 280, x: [Q.k[0], 100], y: [0, 3.2], yticks: [0, 1, 2, 3], yfmt: v => v, xticks: [5, 10, 25, 50, 100], mark: K,
      label: `Distance between the model's surface and the registered surface of the median ant. With ${K} components half of the surface points lie within ${Q.typical_pct[iK].toFixed(2)} percent of the mean ant's length.`,
      series: [{ cls: 'l2', dots: 1, pts: Q.k.map((k, i) => [k, Q.p95_pct[i]]) }, { cls: 'l1', dots: 1, pts: Q.k.map((k, i) => [k, Q.typical_pct[i]]) }],
      notes: [{ k: K, v: Q.p95_pct[iK], cls: 'red', up: 1, text: `${Q.p95_pct[iK].toFixed(2)} %` }, { k: K, v: Q.typical_pct[iK], cls: 'red', up: 1, text: `${Q.typical_pct[iK].toFixed(2)} %` }],
      tip: i => `<b>${Q.k[i]}</b> components<br>half of the points within ${Q.typical_pct[i].toFixed(2)} %<br>95 % within ${Q.p95_pct[i].toFixed(2)} %`,
    });
    table('t-comp', [['Components', 1], ['Variation held, %', 1], ['Median point, % of length', 1], ['95th percentile point, % of length', 1]],
      Q.k.map((k, i) => [k, vAt(k).toFixed(2), Q.typical_pct[i].toFixed(2), Q.p95_pct[i].toFixed(2)]));
  })();

  /* ------------------------------------------------------------ Fig. 5: the shape map */
  (function map() {
    const M = D.map, P = M.points, host = $('#c-map'), tip = tipFor(host), SETS = ['AntScan', 'tunosemi'];
    const key = $('#k-map');
    [[M.n_antscan, 'scans'], [M.n_tunosemi, 'models']].forEach(([n, noun], s) => { const li = H('li', '', null, key); H('i', '', null, li).style.background = `var(--series-${s + 1})`; li.append(`${SETS[s]} · ${n} ${noun}`); });
    const ext = (f, pick) => P.reduce((a, p) => pick(f(p), f(a)) ? p : a, P[0]);
    const ends = [[ext(p => p.x, (a, b) => a < b), -11], [ext(p => p.x, (a, b) => a > b), 20], [ext(p => p.y, (a, b) => a > b), -11], [ext(p => p.y, (a, b) => a < b), 20]];
    const x0 = Math.min(...P.map(p => p.x)) - 0.35, x1 = Math.max(...P.map(p => p.x)) + 0.35;
    const y0 = Math.min(...P.map(p => p.y)) - 0.6, y1 = Math.max(...P.map(p => p.y)) + 0.65;
    responsive(host, W => {
      host.querySelector('svg')?.remove();
      const Ht = Math.round(Math.min(540, Math.max(320, W * 0.56))), m = { l: 34, r: 14, t: 26, b: 46 }, pw = W - m.l - m.r, ph = Ht - m.t - m.b;
      const X = v => m.l + (v - x0) / (x1 - x0) * pw, Y = v => m.t + (1 - (v - y0) / (y1 - y0)) * ph, R = W < 520 ? 3.2 : 4;
      const svg = S('svg', { width: W, height: Ht, viewBox: `0 0 ${W} ${Ht}`, role: 'img', 'aria-label': `Scatter plot of ${P.length} ants on the first two shape components. Both collections overlap in one space.` });
      for (let v = Math.ceil(x0); v <= x1; v++) { S('line', { x1: X(v), x2: X(v), y1: m.t, y2: m.t + ph, class: v === 0 ? 'axis' : 'grid' }, svg); S('text', { x: X(v), y: m.t + ph + 17, 'text-anchor': 'middle' }, svg, v === 0 ? '0' : (v > 0 ? '+' : '−') + Math.abs(v)); }
      for (let v = Math.ceil(y0); v <= y1; v++) { S('line', { x1: m.l, x2: m.l + pw, y1: Y(v), y2: Y(v), class: v === 0 ? 'axis' : 'grid' }, svg); S('text', { x: m.l - 7, y: Y(v) + 4, 'text-anchor': 'end' }, svg, v === 0 ? '0' : (v > 0 ? '+' : '−') + Math.abs(v)); }
      S('text', { x: m.l, y: 12, class: 'lab' }, svg, `Component 2 · ${M.pct[1].toFixed(1)} % of the variation`);
      S('text', { x: m.l + pw / 2, y: Ht - 6, class: 'lab', 'text-anchor': 'middle' }, svg, `Component 1 · ${M.pct[0].toFixed(1)} %`);
      const lo = M.x_negative_means_longer_legs ? 'longer legs' : 'shorter legs', hi = M.x_negative_means_longer_legs ? 'shorter legs' : 'longer legs';
      S('text', { x: m.l, y: Ht - 6 }, svg, '← ' + lo); S('text', { x: m.l + pw, y: Ht - 6, 'text-anchor': 'end' }, svg, hi + ' →');
      const g = S('g', {}, svg);
      for (const p of P) S('circle', { cx: X(p.x).toFixed(1), cy: Y(p.y).toFixed(1), r: R, class: 's' + (p.s + 1) }, g);
      if (W >= 640) for (const [p, dy] of ends) { const f = (X(p.x) - m.l) / pw, anchor = f < 0.25 ? 'start' : f > 0.75 ? 'end' : 'middle'; S('text', { x: X(p.x) + (anchor === 'start' ? -R : anchor === 'end' ? R : 0), y: Y(p.y) + dy, class: 'nm', 'text-anchor': anchor }, svg, p.n); }
      S('rect', { x: m.l, y: m.t, width: pw, height: ph, fill: 'none', class: 'grid' }, svg);
      const hl = S('circle', { r: R + 3.5, class: 'hl', visibility: 'hidden' }, svg);
      const move = e => {
        const r = svg.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top;
        let best = null, bd = 20 * 20;
        for (const p of P) { const d = (X(p.x) - px) ** 2 + (Y(p.y) - py) ** 2; if (d < bd) { bd = d; best = p; } }
        if (!best) { hl.setAttribute('visibility', 'hidden'); tip.hide(); return; }
        hl.setAttribute('cx', X(best.x)); hl.setAttribute('cy', Y(best.y)); hl.setAttribute('visibility', 'visible');
        tip.show(`<i>${esc(best.n)}</i><br>${SETS[best.s]} · ${esc(best.sub)}`, X(best.x), Y(best.y));
      };
      svg.addEventListener('pointermove', move); svg.addEventListener('pointerdown', move);
      svg.addEventListener('pointerleave', () => { hl.setAttribute('visibility', 'hidden'); tip.hide(); });
      host.prepend(svg);
    });
    const sg = v => (v < 0 ? '−' : '+') + Math.abs(v).toFixed(2);
    table('t-map', [['Specimen'], ['Collection'], ['Subfamily'], ['Component 1, SD', 1], ['Component 2, SD', 1]], P.map(p => [p.n, SETS[p.s], p.sub, sg(p.x), sg(p.y)]));
  })();

  /* ------------------------------------------------------------ Fig. 6: test error, one row per model */
  (function accuracy() {
    const host = $('#c-acc'), tip = tipFor(host), MAX = 6;
    const groups = [['blocked', 'Blocked split · the middle fifth of every recording is held out'], ['random', 'Random split · test frames lie between training frames']];
    const pc = v => (100 * v / MAX).toFixed(2) + '%';
    for (const [split, title] of groups) {
      const g = H('div', 'grp', null, host); H('h4', '', title, g);
      for (const a of D.accuracy.filter(x => x.split === split)) {
        const row = H('div', 'row', null, g); row.tabIndex = 0;
        const who = H('div', 'who', a.animal + ', ' + a.views, row); H('small', '', 'checkpoint of epoch ' + a.epoch, who);
        const tr = H('div', 'track', null, row);
        for (let v = 0; v <= MAX; v++) H('span', 'gl', null, tr).style.left = pc(v);
        H('span', 'stem', null, tr).style.width = pc(a.mm);
        const named = a.parts.length <= 2;      // few enough to name them on the chart itself
        for (const p of a.parts) {
          H('span', 'tk', null, tr).style.left = pc(p.mm);
          if (named) { const l = H('span', 'tl ' + (p.mm > 0.8 * MAX ? 'r' : p.mm < 0.2 * MAX ? 'l' : ''), p.name.replace(' mouse', ''), tr); H('span', 'v', ' ' + p.mm.toFixed(2), l); l.style.left = pc(p.mm); }
        }
        H('span', 'pt', null, tr).style.left = pc(a.mm);
        H('div', 'val', null, row).innerHTML = `${a.mm.toFixed(2)} <small>mm</small>`;
        row.setAttribute('aria-label', `${a.animal}, ${a.views}, ${split} split. ${a.mm.toFixed(2)} millimetres over all test frames. ` + a.parts.map(p => `${p.name} ${p.mm.toFixed(2)}`).join(', ') + '.');
        const show = () => {
          const html = `<b>${esc(a.animal)}, ${esc(a.views)}</b><br>all test frames ${a.mm.toFixed(2)} mm<br>` + a.parts.map(p => `${esc(p.name)} ${p.mm.toFixed(2)}`).join('<br>');
          const hr = host.getBoundingClientRect(), r = tr.getBoundingClientRect();
          tip.show(html, r.left - hr.left + r.width * a.mm / MAX, r.top - hr.top + r.height / 2 - 4);
        };
        row.addEventListener('pointerenter', show); row.addEventListener('focus', show);
        row.addEventListener('pointerleave', () => tip.hide()); row.addEventListener('blur', () => tip.hide());
      }
      const ax = H('div', 'axis', null, g); H('span', 'sp', null, ax);
      const tk = H('div', 'ticks', null, ax);
      for (let v = 0; v <= MAX; v++) H('span', '', v === MAX ? v + ' mm' : String(v), tk).style.left = pc(v);
      H('span', 'sp', null, ax);
    }
    const rows = [];
    for (const a of D.accuracy) {
      rows.push([a.animal, a.views, a.split, a.epoch, 'all test frames', a.mm.toFixed(2)]);
      for (const p of a.parts) rows.push(['', '', '', '', p.name, p.mm.toFixed(2)]);
      if (a.apart) rows.push(['', '', '', '', a.apart.name, a.apart.mm.toFixed(2)]);
    }
    table('t-acc', [['Animal'], ['Views'], ['Split'], ['Epoch', 1], ['Frames'], ['Error, mm', 1]], rows);
  })();

  /* ------------------------------------------------------------ demos: the poster is swapped for the page itself */
  for (const d of $$('.demo')) {
    const v = d.querySelector('.view'), go = d.querySelector('.go');
    const load = () => {
      if (d.classList.contains('live')) return;
      v.replaceChildren(); go.remove();
      const f = document.createElement('iframe');
      f.title = d.querySelector('h3').textContent; f.allow = 'fullscreen';
      if (d.id === 'demo-scan') { demoFrames.push(f); f.addEventListener('load', () => pushTheme(f)); }   // this page shares the site's look and follows its theme
      f.src = d.dataset.src;
      v.append(f); d.classList.add('live');
      requestAnimationFrame(() => d.scrollIntoView({ block: 'start', behavior: 'smooth' }));
    };
    go.addEventListener('click', load); v.addEventListener('click', load);
  }
})();
