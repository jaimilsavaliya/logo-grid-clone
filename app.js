/* Logo Grid clone: application */
(function () {
  'use strict';
  const { N, GRIDS, gridById } = LG;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const STAGE = 560;                       // stage size at 100%
  const CELL_AREA = LG.areaOf(3);          // where cells exist
  const VIEW_AREA = LG.areaOf(5);          // where grid lines are drawn
  const DEFAULT_COLOURS = ['#ffffff', '#ff5a1f', '#2f6bff', '#ffc21a', '#1fb86a', '#8b5cf6'];
  const EXTRA_COLOURS = ['#ff3d7f', '#00c2d1', '#111111', '#b8b8b8'];
  const MAX_COLOURS = 10;
  const LS_KEY = 'lg-clone-state-v2', LIB_KEY = 'lg-clone-library', FAV_KEY = 'lg-clone-favs', UI_KEY = 'lg-clone-ui';

  const defaultLayer = (grid = 'cross', n = 4) => ({ grid, n, turn: 0, dx: 0, dy: 0 });
  const defaults = () => ({
    name: 'Untitled design',
    layers: [defaultLayer()], line: 1, followGrid: false, followShapes: false,
    shapes: [], colours: [...DEFAULT_COLOURS], pick: 0,
    outline: false, stroke: 12, radius: 0, roundInner: true,
    exportMode: 'logo', bg: 'none', bgColour: '#ffffff', room: 12,
    fills: [], mirrorX: false, mirrorY: false, spin: 1,
  });
  let S = load(LS_KEY) || defaults();
  S = Object.assign(defaults(), S);
  const ui = Object.assign({ tool: 'build', dark: true, noGrid: false, zoom: 0.8, ox: 0, oy: 0, rail: 'grids', sel: null,
    fmt: 'svg', size: 1080, exportGrid: false, proHidden: false, panelHidden: false, tbLeft: false, side: 'tool' }, load(UI_KEY) || {});
  ui.sel = null;
  const favs = new Set(load(FAV_KEY) || []);

  function load(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage full */ } }

  /* ================= arrangement ================= */
  let arr = null, arrSig = '', lastCost = 0, arrTimer = 0;
  const layerSig = L => [L.grid, L.n, L.turn || 0, L.dx || 0, L.dy || 0, L.angle ?? null];
  const signature = () => JSON.stringify([S.layers.map(layerSig), S.shapes.map(s => [s.k, s.a, s.b, s.turn || 0, !!s.extend])]);
  function allPrims(box) {
    const ps = [];
    S.layers.forEach(L => ps.push(...LG.layerPrims(L, box)));
    S.shapes.forEach(sh => ps.push(...LG.shapePrims(sh, box)));
    return ps;
  }
  function rebuild(force) {
    const sig = signature();
    if (!force && sig === arrSig && arr) return;
    clearTimeout(arrTimer);
    const run = () => {
      const t = performance.now();
      arr = LG.arrange(allPrims(CELL_AREA), CELL_AREA); arrSig = sig;
      lastCost = performance.now() - t;
      $('#busy').hidden = true;
      afterRebuild();
    };
    if (lastCost < 90 || force === 'now') run();
    else { arr = null; $('#busy').hidden = false; arrTimer = setTimeout(run, 140); }
  }
  let pendingRemap = null;
  function afterRebuild() {
    if (pendingRemap) { const f = pendingRemap; pendingRemap = null; f(); }
    hoverIdx = -1; drawHover(); renderFills();
  }

  /* ================= fills ================= */
  const fillPolys = f => f._polys || Object.defineProperty(f, '_polys', { value: f.loops.map(LG.loopPoly), enumerable: false })._polys;
  const fillContains = (f, q) => { let n = 0; for (const pl of fillPolys(f)) if (LG.pointInPoly(pl, q)) n++; return n % 2 === 1; };
  function symmetricPoints(p) {
    let pts = [p];
    if (S.mirrorX) pts = pts.flatMap(q => [q, [N - q[0], q[1]]]);
    if (S.mirrorY) pts = pts.flatMap(q => [q, [q[0], N - q[1]]]);
    if (S.spin > 1) pts = pts.flatMap(q => Array.from({ length: S.spin }, (_, i) => { const t = 2 * Math.PI * i / S.spin, c = Math.cos(t), s = Math.sin(t); return [N / 2 + (q[0] - N / 2) * c - (q[1] - N / 2) * s, N / 2 + (q[0] - N / 2) * s + (q[1] - N / 2) * c]; }));
    return pts;
  }
  function paintAt(p, erase, colourIdx = S.pick) {
    if (!arr) return false;
    let changed = false;
    for (const q of symmetricPoints(p)) {
      if (erase) {
        for (let i = S.fills.length - 1; i >= 0; i--) if (fillContains(S.fills[i], q)) { S.fills.splice(i, 1); changed = true; break; }
        continue;
      }
      const ci = arr.index.find(q); if (ci < 0) continue;
      const cell = arr.cells[ci], ex = S.fills.findIndex(f => f.key === cell.key);
      if (ex >= 0) { if (S.fills[ex].c !== colourIdx) { S.fills[ex].c = colourIdx; changed = true; } }
      else { S.fills.push({ c: colourIdx, key: cell.key, loops: cell.loops, pt: cell.inner }); changed = true; }
    }
    if (changed) { renderFills(); updateStats(); }
    return changed;
  }
  // re-find every fill in the new cells (used by "Logo follows ...")
  function remapFills(mapPt) {
    const seen = new Set(), out = [];
    for (const f of S.fills) {
      const q = mapPt(f.pt), ci = arr.index.find(q); if (ci < 0) continue;
      const cell = arr.cells[ci]; if (seen.has(cell.key)) continue; seen.add(cell.key);
      out.push({ c: f.c, key: cell.key, loops: cell.loops, pt: cell.inner });
    }
    S.fills = out;
  }
  function layerMap(o, n) {
    const go = gridById(o.grid), gn = gridById(n.grid);
    const to = (go.turns ? o.turn || 0 : 0) * Math.PI / 180, tn = (gn.turns ? n.turn || 0 : 0) * Math.PI / 180;
    const sc = o.grid === n.grid && !LG.ONCE.has(n.grid) ? o.n / n.n : 1;
    return p => {
      let x = p[0] - N / 2 - (o.dx || 0) * N / 100, y = p[1] - N / 2 - (o.dy || 0) * N / 100;
      [x, y] = [x * Math.cos(-to) - y * Math.sin(-to), x * Math.sin(-to) + y * Math.cos(-to)];
      x *= sc; y *= sc;
      [x, y] = [x * Math.cos(tn) - y * Math.sin(tn), x * Math.sin(tn) + y * Math.cos(tn)];
      return [x + N / 2 + (n.dx || 0) * N / 100, y + N / 2 + (n.dy || 0) * N / 100];
    };
  }
  const logoEmpty = () => S.fills.length === 0;

  /* ================= stage / view ================= */
  const port = $('#port'), content = $('#zpContent'), stage = $('#stage');
  function portSize() { const r = port.getBoundingClientRect(); return [r.width, r.height]; }
  function applyView() {
    const [w, h] = portSize(), size = STAGE * ui.zoom;
    const x = (w - size) / 2 + ui.ox, y = (h - size) / 2 + ui.oy;
    content.style.width = size + 'px'; content.style.height = size + 'px';
    content.style.transform = `translate(${x}px, ${y}px)`;
    $('#zoomLabel').textContent = Math.round(ui.zoom * 100) + '%';
    $('#zoomBtn').setAttribute('aria-label', 'Zoom, ' + Math.round(ui.zoom * 100) + '%');
  }
  function toWorld(cx, cy) {
    const r = content.getBoundingClientRect(), k = N / r.width;
    return [(cx - r.left) * k, (cy - r.top) * k];
  }
  function zoomTo(z, cx, cy) {
    z = clamp(z, 0.1, 32);
    const pr = port.getBoundingClientRect();
    if (cx === undefined) { cx = pr.left + pr.width / 2; cy = pr.top + pr.height / 2; }
    const before = toWorld(cx, cy);
    ui.zoom = z; applyView();
    const after = toWorld(cx, cy), k = STAGE * ui.zoom / N;
    ui.ox += (after[0] - before[0]) * k; ui.oy += (after[1] - before[1]) * k;
    applyView(); saveUI();
  }
  const fit = () => { ui.zoom = 0.8; ui.ox = 0; ui.oy = 0; applyView(); saveUI(); };

  /* ================= rendering ================= */
  const gridPath = $('#gridPath'), grid2Path = $('#grid2Path'), gridSvg = $('#gridSvg');
  gridSvg.setAttribute('viewBox', `${VIEW_AREA[0]} ${VIEW_AREA[1]} ${VIEW_AREA[2] - VIEW_AREA[0]} ${VIEW_AREA[3] - VIEW_AREA[1]}`);
  function renderGrid() {
    const op = ui.dark ? 0.45 : 0.55;
    [gridPath, grid2Path].forEach((p, i) => {
      const L = S.layers[i];
      p.setAttribute('d', !ui.noGrid && L ? LG.primsPath(LG.displayPrims(L, VIEW_AREA)) : '');
      p.setAttribute('stroke-width', S.line); p.setAttribute('stroke-opacity', op);
    });
  }
  const lum = hex => { const m = /^#?([\da-f]{6})$/i.exec(hex || ''); if (!m) return 0; const v = parseInt(m[1], 16), f = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }; return 0.2126 * f(v >> 16 & 255) + 0.7152 * f(v >> 8 & 255) + 0.0722 * f(v & 255); };
  function logoGroups() {
    const by = new Map();
    S.fills.forEach(f => { if (!by.has(f.c)) by.set(f.c, []); by.get(f.c).push(...f.loops); });
    return [...by.entries()].sort((a, b) => a[0] - b[0]).map(([c, loops]) => {
      const joined = LG.unionLoops(loops);
      return { c, colour: S.colours[c] || '#111', loops: joined, d: LG.roundedPath(joined, S.radius, S.roundInner) };
    });
  }
  let groupsCache = null;
  function renderFills() {
    const g = $('#fillsG'); groupsCache = logoGroups();
    const canvasLum = S.bg === 'colour' ? lum(S.bgColour) : (ui.dark ? lum('#040404') : lum('#f4f4f4'));
    g.innerHTML = groupsCache.map(gr => {
      if (S.outline) return `<path d="${gr.d}" fill="none" stroke="${gr.colour}" stroke-width="${S.stroke}" stroke-linejoin="round" stroke-linecap="round"/>`;
      const close = Math.abs(lum(gr.colour) - canvasLum) < 0.12;
      return `<path d="${gr.d}" fill="${gr.colour}"${close ? ` stroke="${ui.dark ? '#fff' : '#000'}" stroke-opacity=".4" stroke-width="1" vector-effect="non-scaling-stroke"` : ''}/>`;
    }).join('');
    const fr = exportFrame();
    $('#frameRect').setAttribute('d', !logoEmpty() && !ui.noGrid ? `M${fr[0]} ${fr[1]}h${fr[2]}v${fr[3]}h${-fr[2]}Z` : '');
    const bg = $('#stageBg');
    bg.style.background = S.bg === 'colour' ? S.bgColour : 'transparent';
    $('#iconPack').disabled = logoEmpty(); $('#clearLogo').disabled = logoEmpty();
    updateStats(); renderShapes(); renderGuides();
  }
  function renderGuides() {
    let d = '';
    if (S.mirrorX) d += `M500 -2000V3000`;
    if (S.mirrorY) d += `M-2000 500H3000`;
    if (S.spin > 1) for (let i = 0; i < S.spin; i++) { const t = -Math.PI / 2 + 2 * Math.PI * i / S.spin; d += `M500 500L${500 + 2200 * Math.cos(t)} ${500 + 2200 * Math.sin(t)}`; }
    const g = $('#symGuides'); g.setAttribute('d', d); g.setAttribute('stroke-dasharray', S.spin > 1 && !S.mirrorX && !S.mirrorY ? '2 5' : '6 5');
  }
  function renderShapes() {
    const g = $('#shapesG'), h = $('#handlesG'), k = N / (STAGE * ui.zoom);
    g.innerHTML = S.shapes.map(sh => `<path d="${LG.shapePath(sh)}" fill="none" stroke="#2f6bff" stroke-opacity="${sh.id === ui.sel ? 1 : 0.7}" stroke-width="${sh.id === ui.sel ? S.line + 1.5 : S.line + 0.5}" vector-effect="non-scaling-stroke"/>`).join('');
    const sh = S.shapes.find(s => s.id === ui.sel);
    h.innerHTML = sh ? handlesOf(sh).map(p => `<rect x="${p[0] - 4 * k}" y="${p[1] - 4 * k}" width="${8 * k}" height="${8 * k}" fill="#fff" stroke="#2f6bff" stroke-width="1.5" vector-effect="non-scaling-stroke"/>`).join('') + (sh.k === 'circle' ? `<circle cx="${sh.a[0]}" cy="${sh.a[1]}" r="${2.5 * k}" fill="#2f6bff"/>` : '') : '';
    renderShapeList();
  }
  const handlesOf = sh => sh.k === 'circle' ? [sh.b] : sh.k === 'line' ? [sh.a, sh.b] : [sh.a, sh.b];
  let hoverIdx = -1, hoverErase = false;
  function drawHover() {
    const line = $('#hoverLine'), fill = $('#hoverFill');
    if (!arr || hoverIdx < 0 || hoverIdx >= arr.cells.length || !['build', 'erase'].includes(ui.tool)) { line.setAttribute('d', ''); fill.setAttribute('d', ''); return; }
    const c = arr.cells[hoverIdx];
    line.setAttribute('d', c.d);
    if (hoverErase) { fill.setAttribute('d', c.d); fill.setAttribute('fill', ui.dark ? '#040404' : '#f4f4f4'); fill.setAttribute('fill-opacity', '.55'); }
    else { fill.setAttribute('d', c.d); fill.setAttribute('fill', S.colours[S.pick] || '#fff'); fill.setAttribute('fill-opacity', '.45'); }
  }
  function updateStats() {
    const n = S.fills.length;
    $('#statFilled').textContent = `${n} ${n === 1 ? 'cell' : 'cells'}`;
    $('#statGrid').textContent = S.layers.map(L => gridById(L.grid).name).join(' + ');
  }
  function renderAll() { renderGrid(); rebuild(); renderFills(); syncPanel(); applyView(); }

  /* ================= history ================= */
  const hist = [], fut = []; let lastSnap = '';
  const snap = () => JSON.stringify(S);
  function commit() {
    const s = snap(); if (s === lastSnap) return;
    if (lastSnap) { hist.push(lastSnap); if (hist.length > 120) hist.shift(); fut.length = 0; }
    lastSnap = s; save(LS_KEY, S); updateHistBtns();
  }
  let commitTimer = 0; const commitSoon = () => { clearTimeout(commitTimer); commitTimer = setTimeout(commit, 300); };
  function restore(s) { S = Object.assign(defaults(), JSON.parse(s)); lastSnap = s; save(LS_KEY, S); ui.sel = null; renderAll(); updateHistBtns(); }
  function undo() { commit(); if (!hist.length) return; fut.push(lastSnap); restore(hist.pop()); }
  function redo() { if (!fut.length) return; hist.push(lastSnap); restore(fut.pop()); }
  function updateHistBtns() { $('#undoBtn').disabled = !hist.length; $('#redoBtn').disabled = !fut.length; }
  const saveUI = () => save(UI_KEY, ui);

  /* ================= change helpers ================= */
  function changeLayer(i, patch) {
    const old = { ...S.layers[i] }, L = Object.assign(S.layers[i], patch);
    renderGrid();
    if (S.followGrid && i === 0 && S.fills.length) { const m = layerMap(old, L); pendingRemap = () => remapFills(m); }
    rebuild(); syncPanel(); commitSoon();
  }
  function changeShapes() {
    if (S.followShapes && S.fills.length) pendingRemap = () => remapFills(p => p);
    rebuild(); renderShapes(); commitSoon();
  }
  function set(key, v) {
    S[key] = v;
    if (['line'].includes(key)) renderGrid();
    if (['outline', 'stroke', 'radius', 'roundInner', 'bg', 'bgColour', 'exportMode', 'room'].includes(key)) renderFills();
    syncPanel(); commitSoon();
  }

  /* ================= panel controls ================= */
  // scrub slider
  function sliderCfg(el) {
    const key = el.dataset.key, li = el.dataset.layer !== undefined ? +el.dataset.layer : null;
    if (li !== null && !S.layers[li]) return null;
    const L = li !== null ? S.layers[li] : null, g = L ? gridById(L.grid) : null;
    if (key === 'n') return { label: g.density.label, min: g.density.min, max: g.density.max, step: 1, unit: '', get: () => L.n, set: v => changeLayer(li, { n: v }), off: g.id === 'none' };
    if (key === 'angle') return g.angle ? { label: g.angle.label || 'Angle', min: g.angle.min, max: g.angle.max, step: 1, unit: g.angle.unit || '°', get: () => L.angle ?? g.angle.value, set: v => changeLayer(li, { angle: v }) } : { off: true };
    const base = { label: el.dataset.label, min: +el.dataset.min, max: +el.dataset.max, step: +el.dataset.step, unit: el.dataset.unit || '' };
    if (li !== null) return { ...base, get: () => L[key] || 0, set: v => changeLayer(li, { [key]: v }), disabled: key === 'turn' && !g.turns, off: g.id === 'none' };
    if (key === 'shapeTurn') { const sh = S.shapes.find(s => s.id === ui.sel); return sh && sh.k !== 'line' && sh.k !== 'circle' ? { ...base, get: () => sh.turn || 0, set: v => { sh.turn = v; changeShapes(); } } : { off: true }; }
    if (key === 'stroke') return S.outline ? { ...base, get: () => S.stroke, set: v => set('stroke', v) } : { off: true };
    return { ...base, get: () => S[key], set: v => set(key, v) };
  }
  const fmtVal = (v, step) => { const d = step < 1 ? 1 : 0; let s = (+v).toFixed(d); if (d && s.endsWith('.0')) s = s.slice(0, -2); return s; };
  function buildSlider(el) {
    el.innerHTML = `<div class="sl-track" tabindex="0" role="slider"><span class="sl-fill" aria-hidden="true"></span><span class="sl-label"><label></label>${el.dataset.hint ? '<button type="button" class="hint-tip" aria-label="About this setting">?</button>' : ''}</span><output class="sl-out"></output></div>`;
    const tr = $('.sl-track', el), hint = $('.hint-tip', el);
    if (hint) hint.dataset.hint = el.dataset.hint;
    let drag = null;
    const valueAt = x => { const c = sliderCfg(el), r = tr.getBoundingClientRect(); return snapStep(c.min + clamp((x - r.left) / r.width, 0, 1) * (c.max - c.min), c); };
    const snapStep = (v, c) => clamp(Math.round((v - c.min) / c.step) * c.step + c.min, c.min, c.max);
    tr.addEventListener('pointerdown', e => {
      if (e.target.closest('.hint-tip') || e.target.closest('.sl-edit')) return;
      const c = sliderCfg(el); if (!c || c.off || c.disabled) return;
      tr.setPointerCapture(e.pointerId); tr.classList.add('is-drag');
      drag = { x: e.clientX, v: c.get(), moved: false };
    });
    tr.addEventListener('pointermove', e => {
      if (!drag) return; const c = sliderCfg(el);
      if (!drag.moved && Math.abs(e.clientX - drag.x) < 3) return;
      drag.moved = true;
      const r = tr.getBoundingClientRect(), dv = (e.clientX - drag.x) / r.width * (c.max - c.min) * (e.shiftKey ? 0.2 : 1);
      const v = snapStep(drag.v + dv, c); if (v !== c.get()) { c.set(v); paintSlider(el); }
    });
    const end = e => {
      if (!drag) return; tr.classList.remove('is-drag');
      if (!drag.moved) { const c = sliderCfg(el), v = valueAt(e.clientX); if (v !== c.get()) { c.set(v); paintSlider(el); } }
      drag = null; commitSoon();
    };
    tr.addEventListener('pointerup', end); tr.addEventListener('pointercancel', end);
    tr.addEventListener('keydown', e => {
      const c = sliderCfg(el); if (!c || c.off) return;
      let v = c.get(); const big = e.shiftKey ? 10 : 1;
      if (e.key === 'ArrowRight' || e.key === 'ArrowUp') v += c.step * big; else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') v -= c.step * big;
      else if (e.key === 'Home') v = c.min; else if (e.key === 'End') v = c.max; else if (e.key === 'Enter') { editValue(); return; } else return;
      e.preventDefault(); v = snapStep(v, c); c.set(v); paintSlider(el);
    });
    const editValue = () => {
      const c = sliderCfg(el); if (!c || c.off) return; const out = $('.sl-out', el);
      const inp = document.createElement('input'); inp.className = 'sl-edit'; inp.value = fmtVal(c.get(), c.step); out.replaceWith(inp); inp.focus(); inp.select();
      const done = ok => { if (ok) { const v = parseFloat(inp.value); if (!isNaN(v)) c.set(snapStep(v, c)); } inp.replaceWith(out); paintSlider(el); commitSoon(); };
      inp.addEventListener('keydown', e => { if (e.key === 'Enter') done(true); if (e.key === 'Escape') done(false); e.stopPropagation(); });
      inp.addEventListener('blur', () => inp.isConnected && done(true));
    };
    tr.addEventListener('dblclick', editValue);
  }
  function paintSlider(el) {
    const c = sliderCfg(el);
    el.classList.toggle('is-off', !c || !!c.off);
    if (!c || c.off) return;
    el.classList.toggle('is-disabled', !!c.disabled);
    const v = c.get(), tr = $('.sl-track', el);
    $('label', el).textContent = c.label;
    const out = $('.sl-out', el); if (out) out.textContent = fmtVal(v, c.step) + c.unit;
    tr.style.setProperty('--fill', ((v - c.min) / (c.max - c.min || 1) * 100) + '%');
    tr.setAttribute('aria-valuemin', c.min); tr.setAttribute('aria-valuemax', c.max); tr.setAttribute('aria-valuenow', v); tr.setAttribute('aria-label', c.label);
  }
  // segmented controls
  const SEG_MAP = {
    followGrid: [false, true], followShapes: [false, true], extend: [false, true], outline: [false, true], roundInner: [false, true],
    exportMode: ['logo', 'square', 'grid'], bg: ['none', 'colour'],
  };
  function buildSeg(el) {
    const key = el.dataset.key, opts = el.dataset.options.split('|');
    el.innerHTML = `<span class="lbl"><span>${el.dataset.label}</span>${el.dataset.hint ? '<button type="button" class="hint-tip" aria-label="About this setting">?</button>' : ''}</span><div class="seg" role="radiogroup" aria-label="${el.dataset.label}">${opts.map((o, i) => `<label${key === 'bg' && i === 0 ? ' title="None"' : ''}><input type="radio" name="seg-${key}" value="${i}">${key === 'bg' && i === 0 ? '<span class="none-ico" aria-label="None"></span>' : o}</label>`).join('')}</div>`;
    const hint = $('.hint-tip', el); if (hint) hint.dataset.hint = el.dataset.hint;
    $$('input', el).forEach(inp => inp.addEventListener('change', () => {
      const v = SEG_MAP[key][+inp.value];
      if (key === 'extend') { const sh = S.shapes.find(s => s.id === ui.sel); if (sh) { sh.extend = v; changeShapes(); } paintSeg(el); return; }
      set(key, v);
      if (key === 'followGrid' || key === 'followShapes') toast(v ? (key === 'followGrid' ? 'The logo now moves with the grid' : 'The logo now reshapes with your shapes') : 'The logo stays as drawn');
    }));
  }
  function paintSeg(el) {
    const key = el.dataset.key; let v;
    if (key === 'extend') { const sh = S.shapes.find(s => s.id === ui.sel); v = sh ? !!sh.extend : false; el.hidden = !sh || sh.k !== 'line'; }
    else v = S[key];
    const idx = Math.max(0, SEG_MAP[key].indexOf(v)), labels = $$('label', el);
    labels.forEach((l, i) => { l.classList.toggle('on', i === idx); $('input', l).checked = i === idx; });
    positionSeg($('.seg', el), labels[idx]);
  }
  function positionSeg(seg, lab) {
    if (!seg || !lab || !seg.offsetWidth) return;
    seg.style.setProperty('--x', lab.offsetLeft + 'px'); seg.style.setProperty('--w', lab.offsetWidth + 'px');
  }
  // simple seg for export popover
  function buildMiniSeg(el, options, get, setv) {
    el.innerHTML = options.map((o, i) => `<label><input type="radio" name="m-${el.id}" value="${i}">${o.label}</label>`).join('');
    const paint = () => { const labs = $$('label', el), idx = Math.max(0, options.findIndex(o => o.value === get())); labs.forEach((l, i) => l.classList.toggle('on', i === idx)); positionSeg(el, labs[idx]); };
    $$('input', el).forEach(inp => inp.addEventListener('change', () => { setv(options[+inp.value].value); paint(); }));
    el._paint = paint; paint();
  }

  /* ---------- grid thumbnails ---------- */
  const thumbCache = new Map();
  function thumbSVG(id) {
    if (!thumbCache.has(id)) {
      const g = gridById(id), L = defaultLayer(id, g.density.value), box = [0, 0, N, N];
      const a = LG.arrange(LG.layerPrims(L, box), box);
      thumbCache.set(id, `<svg viewBox="0 0 1000 1000" aria-hidden="true"><path d="${a.lines}" fill="none" stroke="#333" stroke-width="1" vector-effect="non-scaling-stroke"/></svg>`);
    }
    return thumbCache.get(id);
  }

  function syncPanel() {
    $$('.grid-pick').forEach(b => { const L = S.layers[+b.dataset.layer]; if (!L) return; const g = gridById(L.grid);
      const name = $('.gp-name', b); if (name.textContent !== g.name) { name.textContent = g.name; $('.gp-thumb', b).innerHTML = thumbSVG(g.id); }
      b.setAttribute('aria-label', `Grid: ${g.name}. Change`); });
    $$('.slider').forEach(paintSlider);
    $$('.seg-field').forEach(paintSeg);
    const two = S.layers.length > 1; $('#grid2Body').hidden = !two; $('#addGrid2').hidden = two;
    $('#bgColorRow').hidden = S.bg !== 'colour';
    $('#bgColorSwatch').style.background = S.bgColour; $('#bgColor').value = S.bgColour;
    if (document.activeElement !== $('#bgHex')) $('#bgHex').value = S.bgColour.toUpperCase();
    renderColours();
    $('#docName').textContent = S.name;
    $('#mirrorX').classList.toggle('is-on', S.mirrorX); $('#mirrorX').setAttribute('aria-pressed', S.mirrorX);
    $('#mirrorY').classList.toggle('is-on', S.mirrorY); $('#mirrorY').setAttribute('aria-pressed', S.mirrorY);
    $('#spinBtn').classList.toggle('is-on', S.spin > 1); $('#spinBtn').setAttribute('aria-pressed', S.spin > 1); $('#spinN').textContent = S.spin > 1 ? S.spin : '';
    $('#gridToggle').classList.toggle('is-on', !ui.noGrid); $('#gridToggle').setAttribute('aria-pressed', !ui.noGrid);
    $('#gridToggle').dataset.tip = ui.noGrid ? "Show grid (')" : "Hide grid (')"; $('#gridToggle').setAttribute('aria-label', ui.noGrid ? 'Show grid' : 'Hide grid');
    $('#lightCanvas').classList.toggle('is-on', !ui.dark); $('#darkCanvas').classList.toggle('is-on', ui.dark);
    $('#lightCanvas').setAttribute('aria-pressed', !ui.dark); $('#darkCanvas').setAttribute('aria-pressed', ui.dark);
    $('.ws-preview').classList.toggle('is-light', !ui.dark);
    updateStats();
  }

  /* ---------- colours ---------- */
  function renderColours() {
    const sw = $('#swatches');
    sw.innerHTML = S.colours.map((c, i) => `<button type="button" class="swatch" role="radio" aria-checked="${i === S.pick}" aria-label="Color ${i + 1}, ${c}" data-i="${i}" style="background:${c}"></button>`).join('');
    $('#colorCount').textContent = `${S.colours.length} of ${MAX_COLOURS}`;
    const rows = $('#colorRows');
    const focusIdx = document.activeElement && document.activeElement.classList.contains('hex') ? +document.activeElement.dataset.i : -1;
    if (focusIdx >= 0 && rows.children.length === S.colours.length) return; // don't disturb typing
    rows.innerHTML = S.colours.map((c, i) => `
      <div class="bd-color-row" data-i="${i}" draggable="false">
        <span class="bd-color-grip" role="button" tabindex="0" aria-label="Move color ${i + 1}: drag, or press the up and down arrows" data-i="${i}"><svg viewBox="0 0 10 14"><circle cx="3" cy="3" r="1.2"/><circle cx="7" cy="3" r="1.2"/><circle cx="3" cy="7" r="1.2"/><circle cx="7" cy="7" r="1.2"/><circle cx="3" cy="11" r="1.2"/><circle cx="7" cy="11" r="1.2"/></svg></span>
        <div class="colour-row"><label class="color-chip" aria-label="Color ${i + 1}: pick a color"><input type="color" value="${c}" data-i="${i}"><span style="background:${c}"></span></label><span class="cname">Color ${i + 1}</span>
        <input type="text" class="hex" maxlength="7" spellcheck="false" autocomplete="off" aria-label="Hex code for color ${i + 1}" value="${c.toUpperCase()}" data-i="${i}">
        <button type="button" class="bd-color-remove" aria-label="Remove color ${i + 1}" data-i="${i}" ${S.colours.length <= 1 ? 'disabled' : ''}><svg class="ico ico-sm" viewBox="0 0 24 24"><path d="M18 6l-12 12"/><path d="M6 6l12 12"/></svg></button></div>
      </div>`).join('');
    $('#addColor').hidden = S.colours.length >= MAX_COLOURS;
  }
  function setColour(i, c) { S.colours[i] = c; renderFills(); renderColours(); drawHover(); commitSoon(); }
  function removeColour(i) {
    if (S.colours.length <= 1) return;
    S.colours.splice(i, 1);
    S.fills = S.fills.filter(f => f.c !== i).map(f => ({ ...f, c: f.c > i ? f.c - 1 : f.c }));
    if (S.pick >= S.colours.length) S.pick = S.colours.length - 1; else if (S.pick > i) S.pick--;
    renderFills(); renderColours(); commit();
  }
  function moveColour(from, to) {
    if (to < 0 || to >= S.colours.length || from === to) return;
    const [c] = S.colours.splice(from, 1); S.colours.splice(to, 0, c);
    const map = S.colours.map((_, i) => i); // old index -> new index
    const order = [...Array(S.colours.length).keys()]; const [m] = order.splice(from, 1); order.splice(to, 0, m);
    order.forEach((old, nw) => (map[old] = nw));
    S.fills.forEach(f => (f.c = map[f.c])); S.pick = map[S.pick];
    renderFills(); renderColours(); commit();
  }
  function bindColours() {
    $('#swatches').addEventListener('click', e => { const b = e.target.closest('.swatch'); if (!b) return; S.pick = +b.dataset.i; if (ui.tool === 'erase') setTool('build'); renderColours(); drawHover(); commitSoon(); });
    const rows = $('#colorRows');
    rows.addEventListener('input', e => {
      const i = +e.target.dataset.i;
      if (e.target.type === 'color') { e.target.nextElementSibling.style.background = e.target.value; S.colours[i] = e.target.value; renderFills(); const hex = $(`.hex[data-i="${i}"]`, rows); if (hex) hex.value = e.target.value.toUpperCase(); $$('.swatch')[i].style.background = e.target.value; }
      if (e.target.classList.contains('hex')) { let v = e.target.value.trim(); if (!v.startsWith('#')) v = '#' + v; const ok = /^#[\da-f]{6}$/i.test(v); e.target.classList.toggle('bad', !ok && v.length >= 7); if (ok) { S.colours[i] = v.toLowerCase(); renderFills(); $$('.swatch')[i].style.background = v; const chip = e.target.parentElement.querySelector('.color-chip span'); chip.style.background = v; } }
    });
    rows.addEventListener('change', e => { if (e.target.type === 'color' || e.target.classList.contains('hex')) { renderColours(); commit(); } });
    rows.addEventListener('click', e => { const r = e.target.closest('.bd-color-remove'); if (r) removeColour(+r.dataset.i); });
    rows.addEventListener('keydown', e => { const g = e.target.closest('.bd-color-grip'); if (!g) return; const i = +g.dataset.i;
      if (e.key === 'ArrowUp') { e.preventDefault(); moveColour(i, i - 1); $$('.bd-color-grip')[Math.max(0, i - 1)]?.focus(); }
      if (e.key === 'ArrowDown') { e.preventDefault(); moveColour(i, i + 1); $$('.bd-color-grip')[Math.min(S.colours.length - 1, i + 1)]?.focus(); } });
    // drag to reorder via the grip
    let dragFrom = -1;
    rows.addEventListener('pointerdown', e => { const g = e.target.closest('.bd-color-grip'); if (!g) return; dragFrom = +g.dataset.i; g.setPointerCapture(e.pointerId); });
    rows.addEventListener('pointermove', e => { if (dragFrom < 0) return; $$('.bd-color-row', rows).forEach(r => r.classList.remove('drag-over'));
      const over = document.elementFromPoint(e.clientX, e.clientY)?.closest('.bd-color-row'); if (over) over.classList.add('drag-over'); });
    rows.addEventListener('pointerup', e => { if (dragFrom < 0) return; const over = document.elementFromPoint(e.clientX, e.clientY)?.closest('.bd-color-row');
      $$('.bd-color-row', rows).forEach(r => r.classList.remove('drag-over')); if (over) moveColour(dragFrom, +over.dataset.i); dragFrom = -1; });
    $('#addColor').addEventListener('click', () => {
      if (S.colours.length >= MAX_COLOURS) return;
      const next = [...DEFAULT_COLOURS, ...EXTRA_COLOURS].find(c => !S.colours.includes(c)) || '#888888';
      S.colours.push(next); S.pick = S.colours.length - 1; renderColours(); commit();
    });
    $('#bgColor').addEventListener('input', e => set('bgColour', e.target.value));
    $('#bgHex').addEventListener('input', e => { let v = e.target.value.trim(); if (!v.startsWith('#')) v = '#' + v; if (/^#[\da-f]{6}$/i.test(v)) set('bgColour', v.toLowerCase()); });
  }

  /* ---------- shapes list ---------- */
  const SHAPE_NAMES = { line: 'Line', rect: 'Rectangle', tri: 'Triangle', circle: 'Circle' };
  const SHAPE_ICONS = {
    line: '<path d="M4 18a2 2 0 1 0 4 0a2 2 0 1 0 -4 0"/><path d="M16 6a2 2 0 1 0 4 0a2 2 0 1 0 -4 0"/><path d="M7.5 16.5l9 -9"/>',
    rect: '<path d="M4 4h16v16h-16z"/>', tri: '<path d="M12 4.5l8.5 15h-17z"/>', circle: '<path d="M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0"/>',
  };
  function renderShapeList() {
    const list = $('#shapeList'); const counts = {};
    list.innerHTML = S.shapes.map(sh => { counts[sh.k] = (counts[sh.k] || 0) + 1;
      return `<div class="shape-item${sh.id === ui.sel ? ' sel' : ''}" data-id="${sh.id}"><svg class="ico" viewBox="0 0 24 24">${SHAPE_ICONS[sh.k]}</svg><span>${SHAPE_NAMES[sh.k]} ${counts[sh.k]}</span><button type="button" aria-label="Remove ${SHAPE_NAMES[sh.k]}" data-del="${sh.id}"><svg class="ico ico-sm" viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2 -2l1 -12M9 7v-3h6v3"/></svg></button></div>`; }).join('');
    $('#shapesNote').hidden = S.shapes.length > 0;
    const sel = S.shapes.find(s => s.id === ui.sel);
    $('#shapeOpts').hidden = !sel;
    $$('#shapeOpts .slider').forEach(paintSlider); $$('#shapeOpts .seg-field').forEach(paintSeg);
  }
  let shapeSeq = Date.now() % 100000;
  function addShape(k, a, b) {
    const sh = { id: 's' + (shapeSeq++), k, a, b, turn: 0, extend: false };
    S.shapes.push(sh); ui.sel = sh.id; changeShapes(); commit(); return sh;
  }
  function removeShape(id) { S.shapes = S.shapes.filter(s => s.id !== id); if (ui.sel === id) ui.sel = null; changeShapes(); commit(); }

  /* ================= canvas interaction ================= */
  let act = null, spaceDown = false;
  function snapPoint(p, free) {
    if (free || !arr) return p;
    const tol = 10 * N / (STAGE * ui.zoom); let best = null, bd = tol;
    // grid vertices near the pointer
    const V = arr.verts;
    for (let i = 0; i < V.length; i++) { const d = Math.abs(V[i][0] - p[0]) + Math.abs(V[i][1] - p[1]); if (d < bd * 1.5) { const e = Math.hypot(V[i][0] - p[0], V[i][1] - p[1]); if (e < bd) { bd = e; best = V[i]; } } }
    if (!best && Math.hypot(p[0] - 500, p[1] - 500) < tol) best = [500, 500];
    return best ? [best[0], best[1]] : p;
  }
  function hitShape(p) {
    const tol = 7 * N / (STAGE * ui.zoom);
    for (let i = S.shapes.length - 1; i >= 0; i--) {
      const sh = S.shapes[i];
      if (sh.k === 'circle') { const r = Math.hypot(sh.b[0] - sh.a[0], sh.b[1] - sh.a[1]), d = Math.hypot(p[0] - sh.a[0], p[1] - sh.a[1]); if (d < r + tol) return sh; continue; }
      if (sh.k === 'line') { const [a, b] = [sh.a, sh.b], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1, t = sh.extend ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2 : clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2, 0, 1);
        if (Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy) < tol) return sh; continue; }
      const poly = LG.shapeCorners(sh); if (LG.pointInPoly(poly, p)) return sh;
      for (let j = 0; j < poly.length; j++) { const a = poly[j], b = poly[(j + 1) % poly.length], dx = b[0] - a[0], dy = b[1] - a[1], t = clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1); if (Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy) < tol) return sh; }
    }
    return null;
  }
  function hitHandle(p) {
    const sh = S.shapes.find(s => s.id === ui.sel); if (!sh) return null;
    const tol = 8 * N / (STAGE * ui.zoom);
    if (Math.hypot(p[0] - sh.b[0], p[1] - sh.b[1]) < tol) return { sh, end: 'b' };
    if (sh.k !== 'circle' && Math.hypot(p[0] - sh.a[0], p[1] - sh.a[1]) < tol) return { sh, end: 'a' };
    return null;
  }
  const BUILD_CURSOR = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><path d="M4 2.5v17l4.3-4 2.7 6.2 3-1.3-2.7-6.1h6L4 2.5Z" fill="#000" stroke="#fff" stroke-width="1.4" stroke-linejoin="round"/><path d="M21 17.5v8M17 21.5h8" stroke="#fff" stroke-width="4.2" stroke-linecap="round"/><path d="M21 17.5v8M17 21.5h8" stroke="#000" stroke-width="1.8" stroke-linecap="round"/></svg>')}") 4 2, crosshair`;
  const ERASE_CURSOR = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><path d="M4 2.5v17l4.3-4 2.7 6.2 3-1.3-2.7-6.1h6L4 2.5Z" fill="#000" stroke="#fff" stroke-width="1.4" stroke-linejoin="round"/><path d="M17 21.5h8" stroke="#fff" stroke-width="4.2" stroke-linecap="round"/><path d="M17 21.5h8" stroke="#000" stroke-width="1.8" stroke-linecap="round"/></svg>')}") 4 2, crosshair`;
  function updateCursor(e) {
    let c = 'default';
    if (act && act.type === 'pan') c = 'grabbing';
    else if (spaceDown || ui.tool === 'hand') c = 'grab';
    else if (ui.tool === 'build') c = e && e.altKey ? ERASE_CURSOR : BUILD_CURSOR;
    else if (ui.tool === 'erase') c = ERASE_CURSOR;
    else if (['line', 'rect', 'tri', 'circle'].includes(ui.tool)) c = 'crosshair';
    else if (ui.tool === 'select' && e) { const p = toWorld(e.clientX, e.clientY); c = hitHandle(p) ? 'nwse-resize' : hitShape(p) ? 'move' : 'default'; }
    port.style.cursor = c;
  }
  port.addEventListener('pointerdown', e => {
    if (e.button === 2) return;
    port.focus({ preventScroll: true }); hideMenus();
    const p = toWorld(e.clientX, e.clientY);
    if (e.button === 1 || spaceDown || ui.tool === 'hand') { act = { type: 'pan', x: e.clientX, y: e.clientY, ox: ui.ox, oy: ui.oy }; }
    else if (ui.tool === 'build' || ui.tool === 'erase') {
      const erase = ui.tool === 'erase' || e.altKey;
      act = { type: 'paint', erase, changed: paintAt(p, erase), last: p };
    } else if (['line', 'rect', 'tri', 'circle'].includes(ui.tool)) {
      const a = snapPoint(p, e.metaKey || e.ctrlKey);
      act = { type: 'draw', a, sh: { id: 'draft', k: ui.tool, a, b: a, turn: 0 }, alt: e.altKey };
    } else if (ui.tool === 'select') {
      const h = hitHandle(p);
      if (h) act = { type: 'resize', ...h };
      else { const sh = hitShape(p); ui.sel = sh ? sh.id : null; renderShapes();
        if (sh) act = { type: 'move', sh, p, a: [...sh.a], b: [...sh.b] }; }
    }
    if (act) port.setPointerCapture(e.pointerId);
    updateCursor(e);
  });
  port.addEventListener('pointermove', e => {
    const p = toWorld(e.clientX, e.clientY);
    if (!act) {
      if ((ui.tool === 'build' || ui.tool === 'erase') && arr) {
        const ci = arr.index.find(p); hoverErase = ui.tool === 'erase' || e.altKey;
        if (ci !== hoverIdx || hoverErase !== port._he) { hoverIdx = ci; port._he = hoverErase; drawHover(); }
      }
      updateCursor(e); return;
    }
    if (act.type === 'pan') { ui.ox = act.ox + e.clientX - act.x; ui.oy = act.oy + e.clientY - act.y; applyView(); return; }
    if (act.type === 'paint') {
      // interpolate so quick drags don't skip cells
      const steps = Math.ceil(Math.hypot(p[0] - act.last[0], p[1] - act.last[1]) / 8);
      for (let i = 1; i <= steps; i++) { const q = [act.last[0] + (p[0] - act.last[0]) * i / steps, act.last[1] + (p[1] - act.last[1]) * i / steps]; if (paintAt(q, act.erase)) act.changed = true; }
      act.last = p; if (arr) { hoverIdx = arr.index.find(p); drawHover(); } return;
    }
    if (act.type === 'draw') {
      let b = snapPoint(p, e.metaKey || e.ctrlKey), a = act.a;
      if (e.shiftKey) {
        if (act.sh.k === 'line') { const ang = Math.round(Math.atan2(b[1] - a[1], b[0] - a[0]) / (Math.PI / 4)) * Math.PI / 4, l = Math.hypot(b[0] - a[0], b[1] - a[1]); b = [a[0] + l * Math.cos(ang), a[1] + l * Math.sin(ang)]; }
        else if (act.sh.k !== 'circle') { const s = Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])); b = [a[0] + Math.sign(b[0] - a[0] || 1) * s, a[1] + Math.sign(b[1] - a[1] || 1) * s]; }
      }
      if (e.altKey && act.sh.k !== 'circle') a = [2 * act.a[0] - b[0], 2 * act.a[1] - b[1]];
      act.sh.a = a; act.sh.b = b;
      $('#shapesG').insertAdjacentHTML('beforeend', ''); renderShapes();
      $('#shapesG').insertAdjacentHTML('beforeend', `<path d="${LG.shapePath(act.sh)}" fill="none" stroke="#2f6bff" stroke-width="${S.line + 1}" stroke-dasharray="6 4" vector-effect="non-scaling-stroke"/>`);
      return;
    }
    if (act.type === 'move') {
      let dx = p[0] - act.p[0], dy = p[1] - act.p[1];
      if (!(e.metaKey || e.ctrlKey)) { const s = snapPoint([act.a[0] + dx, act.a[1] + dy]); dx = s[0] - act.a[0]; dy = s[1] - act.a[1]; }
      act.sh.a = [act.a[0] + dx, act.a[1] + dy]; act.sh.b = [act.b[0] + dx, act.b[1] + dy]; renderShapes(); renderGridLive(); return;
    }
    if (act.type === 'resize') { act.sh[act.end] = snapPoint(p, e.metaKey || e.ctrlKey); renderShapes(); renderGridLive(); }
  });
  function renderGridLive() { /* shapes are drawn live; cells rebuild on release */ }
  const endAct = e => {
    if (!act) return;
    const a = act; act = null;
    if (a.type === 'paint' && a.changed) commit();
    if (a.type === 'pan') saveUI();
    if (a.type === 'draw') {
      const sh = a.sh, len = Math.hypot(sh.b[0] - sh.a[0], sh.b[1] - sh.a[1]);
      const ok = sh.k === 'circle' || sh.k === 'line' ? len > 4 : Math.abs(sh.b[0] - sh.a[0]) > 4 && Math.abs(sh.b[1] - sh.a[1]) > 4;
      if (ok) { if (sh.k === 'rect' || sh.k === 'tri') { const x0 = Math.min(sh.a[0], sh.b[0]), x1 = Math.max(sh.a[0], sh.b[0]), y0 = Math.min(sh.a[1], sh.b[1]), y1 = Math.max(sh.a[1], sh.b[1]); sh.a = [x0, y0]; sh.b = [x1, y1]; }
        addShape(sh.k, sh.a, sh.b); if (ui.rail !== 'shapes') setRail('shapes'); }
      else renderShapes();
    }
    if (a.type === 'move' || a.type === 'resize') { changeShapes(); commit(); }
    updateCursor(e);
  };
  port.addEventListener('pointerup', endAct); port.addEventListener('pointercancel', endAct);
  port.addEventListener('pointerleave', () => { if (!act) { hoverIdx = -1; drawHover(); } });
  port.addEventListener('wheel', e => {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) zoomTo(ui.zoom * Math.exp(-e.deltaY * 0.01), e.clientX, e.clientY);
    else { ui.ox -= e.deltaX; ui.oy -= e.deltaY; applyView(); clearTimeout(port._wt); port._wt = setTimeout(saveUI, 300); }
  }, { passive: false });
  port.addEventListener('contextmenu', e => {
    e.preventDefault(); if (!arr) return;
    const p = toWorld(e.clientX, e.clientY), ci = arr.index.find(p), cell = ci >= 0 ? arr.cells[ci] : null;
    const filled = cell ? S.fills.find(f => f.key === cell.key) || S.fills.find(f => fillContains(f, p)) : null;
    const items = [];
    if (cell) {
      items.push({ label: 'Fill with', kind: 'label' });
      S.colours.forEach((c, i) => items.push({ label: `Color ${i + 1}`, sw: c, act: () => { paintAt(p, false, i); commit(); } }));
      items.push({ sep: true });
      if (filled) { items.push({ label: 'Erase', act: () => { paintAt(p, true); commit(); } }); items.push({ label: 'Use this color', act: () => { S.pick = filled.c; renderColours(); commit(); }, disabled: filled.c === S.pick }); items.push({ sep: true }); }
    }
    items.push({ label: ui.noGrid ? 'Show grid' : 'Hide grid', kbd: "'", act: toggleGrid });
    items.push({ label: ui.dark ? 'Light canvas' : 'Dark canvas', act: () => setCanvas(!ui.dark) });
    items.push({ sep: true });
    items.push({ label: 'Clear the logo', act: clearLogo, disabled: logoEmpty() });
    if (S.shapes.length) items.push({ label: 'Remove all shapes', act: () => { S.shapes = []; ui.sel = null; changeShapes(); commit(); } });
    openMenu($('#ctxMenu'), items, { x: e.clientX, y: e.clientY });
  });
  window.addEventListener('resize', () => { applyView(); positionSideTabs(); positionSheet(); $$('.seg-field').forEach(paintSeg); });

  /* ================= tools / toolbar ================= */
  function setTool(t) {
    ui.tool = t; $$('.canvas-tool[data-tool]').forEach(b => { const on = b.dataset.tool === t; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', on); });
    if (t !== 'select') { ui.sel = null; renderShapes(); }
    hoverIdx = -1; drawHover(); updateCursor();
  }
  $$('.canvas-tool[data-tool]').forEach(b => b.addEventListener('click', () => setTool(b.dataset.tool)));
  $('#toolbarPos').addEventListener('click', () => { ui.tbLeft = !ui.tbLeft; applyTbPos(); saveUI(); });
  const applyTbPos = () => { $('#canvasTools').classList.toggle('is-left', ui.tbLeft); $('#tbPosBar').setAttribute('x', ui.tbLeft ? 3.25 : 11); };
  function toggleGrid() { ui.noGrid = !ui.noGrid; renderGrid(); renderFills(); syncPanel(); saveUI(); }
  function setCanvas(dark) { ui.dark = dark; renderGrid(); renderFills(); syncPanel(); drawHover(); saveUI(); }
  $('#gridToggle').addEventListener('click', toggleGrid);
  $('#lightCanvas').addEventListener('click', () => setCanvas(false));
  $('#darkCanvas').addEventListener('click', () => setCanvas(true));
  $('#mirrorX').addEventListener('click', () => { S.mirrorX = !S.mirrorX; renderGuides(); syncPanel(); commit(); });
  $('#mirrorY').addEventListener('click', () => { S.mirrorY = !S.mirrorY; renderGuides(); syncPanel(); commit(); });
  $('#spinBtn').addEventListener('click', e => {
    e.stopPropagation();
    openMenu($('#spinMenu'), [{ label: 'Turn copies round the middle', kind: 'label' }, ...[1, 2, 3, 4, 5, 6, 8].map(n => ({ label: n === 1 ? 'Off' : `${n} times`, checked: S.spin === n, act: () => { S.spin = n; renderGuides(); syncPanel(); commit(); } }))], { anchor: $('#spinBtn') });
  });
  $('#undoBtn').addEventListener('click', undo); $('#redoBtn').addEventListener('click', redo);
  $('#zoomBtn').addEventListener('click', e => {
    e.stopPropagation();
    openMenu($('#zoomMenu'), [
      { label: 'Zoom in', kbd: '+', act: () => zoomTo(ui.zoom * 1.25) }, { label: 'Zoom out', kbd: '−', act: () => zoomTo(ui.zoom / 1.25) },
      { sep: true }, { label: 'Zoom to fit', kbd: '⇧1', act: fit }, { label: 'Actual size', kbd: '0', act: () => { ui.zoom = 1; applyView(); saveUI(); } },
      { label: '200%', act: () => zoomTo(2) }, { label: '400%', act: () => zoomTo(4) }], { anchor: $('#zoomBtn') });
  });
  $('#keysBtn').addEventListener('click', e => { e.stopPropagation(); const p = $('#keysPop'); const open = p.hidden; hideMenus(); p.hidden = !open; $('#keysBtn').setAttribute('aria-expanded', open); });
  $('#keysPop').innerHTML = `<h3>Canvas shortcuts</h3><dl>
    <dt>Shape Builder</dt><dd><kbd>M</kbd></dd><dt>Erase</dt><dd><kbd>E</kbd> or <kbd>Alt</kbd>-click</dd><dt>Select</dt><dd><kbd>V</kbd></dd><dt>Hand</dt><dd><kbd>H</kbd> or hold <kbd>Space</kbd></dd>
    <dt>Line, Rectangle, Triangle, Circle</dt><dd><kbd>L</kbd> <kbd>R</kbd> <kbd>T</kbd> <kbd>O</kbd></dd><dt>Hide grid</dt><dd><kbd>'</kbd></dd>
    <dt>Zoom in / out</dt><dd><kbd>+</kbd> <kbd>−</kbd></dd><dt>Actual size / Fit</dt><dd><kbd>0</kbd> <kbd>⇧1</kbd></dd><dt>Undo / Redo</dt><dd><kbd>Ctrl Z</kbd> <kbd>⇧ Ctrl Z</kbd></dd>
    <dt>Delete shape</dt><dd><kbd>⌫</kbd></dd></dl>`;

  document.addEventListener('keydown', e => {
    const tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || e.target.isContentEditable) return;
    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
    if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
    if (mod) return;
    if (e.key === ' ' && !spaceDown) { spaceDown = true; updateCursor(); e.preventDefault(); return; }
    if (e.key === 'Escape') { hideMenus(); closeSheet(); closeModals(); if (ui.sel) { ui.sel = null; renderShapes(); } return; }
    if ((e.key === 'Delete' || e.key === 'Backspace') && ui.sel) { e.preventDefault(); removeShape(ui.sel); return; }
    if (e.target.closest && e.target.closest('.sl-track')) return;
    const map = { v: 'select', h: 'hand', m: 'build', e: 'erase', l: 'line', r: 'rect', t: 'tri', o: 'circle' };
    const k = e.key.toLowerCase();
    if (map[k] && !e.altKey) { setTool(map[k]); return; }
    if (e.key === "'") { toggleGrid(); return; }
    if (e.key === '+' || e.key === '=') zoomTo(ui.zoom * 1.25);
    else if (e.key === '-' || e.key === '_') zoomTo(ui.zoom / 1.25);
    else if (e.key === '0') { ui.zoom = 1; applyView(); saveUI(); }
    else if (e.key === '!' || (e.shiftKey && e.code === 'Digit1')) fit();
    else if (e.key === 'Alt') { hoverErase = true; drawHover(); updateCursor(e); }
    else if (ui.sel && e.key.startsWith('Arrow')) {
      e.preventDefault(); const sh = S.shapes.find(s => s.id === ui.sel); const st = e.altKey ? 1 : e.shiftKey ? 50 : 10;
      const d = { ArrowLeft: [-st, 0], ArrowRight: [st, 0], ArrowUp: [0, -st], ArrowDown: [0, st] }[e.key];
      sh.a = [sh.a[0] + d[0], sh.a[1] + d[1]]; sh.b = [sh.b[0] + d[0], sh.b[1] + d[1]]; changeShapes();
    }
  });
  document.addEventListener('keyup', e => { if (e.key === ' ') { spaceDown = false; updateCursor(); } if (e.key === 'Alt') { hoverErase = ui.tool === 'erase'; drawHover(); updateCursor(e); } });

  /* ================= menus ================= */
  function openMenu(menu, items, pos) {
    const wasOpen = !menu.hidden && menu._anchor === (pos.anchor || null);
    hideMenus(); if (wasOpen && pos.anchor) return;
    menu.innerHTML = '';
    items.forEach(it => {
      if (it.sep) { menu.insertAdjacentHTML('beforeend', '<div class="menu-sep"></div>'); return; }
      if (it.kind === 'label') { menu.insertAdjacentHTML('beforeend', `<div class="menu-label">${it.label}</div>`); return; }
      const b = document.createElement(it.href ? 'a' : 'button');
      if (it.href) { b.href = it.href; b.target = '_blank'; b.rel = 'noopener'; } else b.type = 'button';
      b.setAttribute('role', it.checked !== undefined ? 'menuitemradio' : 'menuitem');
      if (it.checked !== undefined) b.setAttribute('aria-checked', it.checked);
      b.innerHTML = `${it.sw ? `<span class="sw" style="background:${it.sw}"></span>` : ''}<span>${it.label}</span>${it.kbd ? `<kbd>${it.kbd}</kbd>` : ''}`;
      if (it.disabled) b.disabled = true;
      b.addEventListener('click', ev => { ev.stopPropagation(); hideMenus(); it.act && it.act(); });
      menu.appendChild(b);
    });
    menu.hidden = false; menu._anchor = pos.anchor || null;
    if (pos.anchor) pos.anchor.setAttribute('aria-expanded', 'true');
    if (pos.x !== undefined) {
      const r = menu.getBoundingClientRect();
      menu.style.left = Math.min(pos.x, innerWidth - r.width - 8) + 'px'; menu.style.top = Math.min(pos.y, innerHeight - r.height - 8) + 'px';
    }
  }
  function hideMenus() {
    $$('.menu').forEach(m => { if (!m.hidden && m._anchor) m._anchor.setAttribute('aria-expanded', 'false'); m.hidden = true; });
    $('#keysPop').hidden = true; $('#keysBtn').setAttribute('aria-expanded', 'false');
    $('#exportMenu').hidden = true; $('#exportBtn').setAttribute('aria-expanded', 'false');
    $('#tools-mega').hidden = true; $('#toolsMenuBtn').setAttribute('aria-expanded', 'false');
  }
  document.addEventListener('click', e => {
    if (e.target.closest('.menu, .export-menu, .keys-pop, .tools-mega, #toolsMenuBtn, #exportBtn, #keysBtn')) return;
    hideMenus();
    if (!e.target.closest('#gridSheet, .grid-pick')) closeSheet();
  });

  /* ================= rail / side tabs / panel ================= */
  const RAIL_TITLES = { grids: 'Grids', shapes: 'Shapes', style: 'Style', logo: 'Logo' };
  function setRail(r) {
    ui.rail = r; $('#workspace').dataset.railTab = r; $('#ws-settings-h').textContent = RAIL_TITLES[r];
    $$('.panel-rail button').forEach(b => b.setAttribute('aria-selected', b.dataset.rail === r));
    if (ui.panelHidden) togglePanel(false);
    if (ui.side !== 'tool') setSide('tool');
    requestAnimationFrame(() => $$('.seg-field').forEach(paintSeg)); saveUI();
  }
  $$('.panel-rail button').forEach(b => b.addEventListener('click', () => setRail(b.dataset.rail)));
  function togglePanel(hide) {
    ui.panelHidden = hide; $('#workspace').classList.toggle('panel-hidden', hide);
    const t = $('#panelToggle'); t.setAttribute('aria-pressed', hide); t.dataset.tip = hide ? 'Show panel' : 'Hide panel'; t.setAttribute('aria-label', t.dataset.tip);
    closeSheet(); requestAnimationFrame(applyView); saveUI();
  }
  $('#panelToggle').addEventListener('click', () => togglePanel(!ui.panelHidden));
  function positionSideTabs() {
    const tabs = $('.side-tabs'), on = $('.side-tabs button[aria-selected="true"]'); if (!on) return;
    tabs.style.setProperty('--tab-x', on.offsetLeft + 'px'); tabs.style.setProperty('--tab-w', on.offsetWidth + 'px');
  }
  function setSide(s) {
    ui.side = s; $$('.side-tabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.side === s));
    $('#sideTool').hidden = s !== 'tool'; $('#sideTools').hidden = s !== 'tools'; positionSideTabs();
    if (s === 'tool') requestAnimationFrame(() => $$('.seg-field').forEach(paintSeg));
  }
  $$('.side-tabs button').forEach(b => b.addEventListener('click', () => setSide(b.dataset.side)));
  $('#resetBtn').addEventListener('click', () => {
    const d = defaults();
    if (ui.rail === 'grids') { const old = { ...S.layers[0] }; S.layers = [defaultLayer()]; S.line = d.line; S.followGrid = false; if (S.fills.length && false) remapFills(layerMap(old, S.layers[0])); renderGrid(); rebuild(); }
    if (ui.rail === 'shapes') { S.shapes = []; ui.sel = null; S.followShapes = false; rebuild(); }
    if (ui.rail === 'style') { S.colours = [...DEFAULT_COLOURS]; S.pick = 0; S.outline = false; S.stroke = d.stroke; S.radius = 0; S.roundInner = true; S.fills.forEach(f => { if (f.c >= S.colours.length) f.c = 0; }); }
    if (ui.rail === 'logo') { S.exportMode = 'logo'; S.bg = 'none'; S.bgColour = '#ffffff'; S.room = 12; }
    renderFills(); syncPanel(); renderShapes(); commit(); toast(`${RAIL_TITLES[ui.rail]} reset`);
  });
  $('#proClose').addEventListener('click', () => { ui.proHidden = true; $('#proCard').hidden = true; saveUI(); });

  /* ---------- grid 2 / shapes buttons / logo actions ---------- */
  $('#addGrid2').addEventListener('click', () => { S.layers.push(defaultLayer('square', 4)); S.layers[1].turn = 45; renderGrid(); rebuild(); syncPanel(); commit(); });
  $('#removeGrid2').addEventListener('click', () => { S.layers = S.layers.slice(0, 1); renderGrid(); rebuild(); syncPanel(); commit(); });
  $$('.shape-add button').forEach(b => b.addEventListener('click', () => {
    const k = b.dataset.add, defs = { line: [[250, 750], [750, 250]], rect: [[300, 300], [700, 700]], tri: [[250, 280], [750, 720]], circle: [[500, 500], [750, 500]] };
    addShape(k, ...defs[k].map(p => [...p])); setTool('select');
  }));
  $('#shapeList').addEventListener('click', e => {
    const del = e.target.closest('[data-del]'); if (del) { removeShape(del.dataset.del); return; }
    const it = e.target.closest('.shape-item'); if (it) { ui.sel = it.dataset.id; if (ui.tool !== 'select') { ui.tool = 'select'; setTool('select'); ui.sel = it.dataset.id; } renderShapes(); }
  });
  function clearLogo() { S.fills = []; renderFills(); commit(); toast('Logo cleared'); }
  $('#clearLogo').addEventListener('click', clearLogo);
  $('#saveLib').addEventListener('click', () => saveToLibrary());
  $('#iconPack').addEventListener('click', () => exportIcons());

  /* ================= grid picker sheet ================= */
  let sheetLayer = 0;
  const sheet = $('#gridSheet');
  function positionSheet() {
    if (sheet.hidden) return;
    const panel = $('#panel').getBoundingClientRect(), ws = $('#workspace').getBoundingClientRect();
    const ref = ui.panelHidden ? $('.ws-rail').getBoundingClientRect() : panel;
    sheet.style.top = (ws.top + 8) + 'px'; sheet.style.height = (ws.height - 16) + 'px';
    sheet.style.right = (innerWidth - ref.left + 8) + 'px'; sheet.style.left = 'auto'; sheet.style.width = '360px';
  }
  function openSheet(layer, btn) {
    if (!sheet.hidden && sheetLayer === layer) { closeSheet(); return; }
    sheetLayer = layer; $$('.grid-pick').forEach(b => b.setAttribute('aria-expanded', b === btn));
    sheet.hidden = false; positionSheet(); renderSheet();
    requestAnimationFrame(() => { sheet.dataset.open = 'true'; });
    setTimeout(() => $('#gridSearch').focus({ preventScroll: true }), 60);
  }
  function closeSheet() {
    if (sheet.hidden) return; sheet.dataset.open = 'false'; $$('.grid-pick').forEach(b => b.setAttribute('aria-expanded', 'false'));
    setTimeout(() => { if (sheet.dataset.open === 'false') sheet.hidden = true; }, 200);
  }
  function renderSheet() {
    const q = $('#gridSearch').value.trim().toLowerCase(), cur = S.layers[sheetLayer]?.grid;
    const list = GRIDS.filter(g => !q || g.name.toLowerCase().includes(q));
    const card = g => `<div class="pick"><button data-pick="${g.id}" type="button" class="pick-btn" aria-pressed="${g.id === cur}" aria-label="${g.name}" title="${g.name}">${thumbSVG(g.id)}</button>
      <span class="pick-meta"><span class="pick-name" title="${g.name}">${g.name}</span>${g.free ? '' : '<span class="pro-tag">Pro</span>'}<button type="button" class="star" aria-pressed="${favs.has(g.id)}" aria-label="Star ${g.name}" data-star="${g.id}"><svg viewBox="0 0 24 24"><path d="M12 17.75l-6.172 3.245l1.179 -6.873l-5 -4.867l6.9 -1l3.086 -6.253l3.086 6.253l6.9 1l-5 4.867l1.179 6.873z"/></svg></button></span></div>`;
    const starred = list.filter(g => favs.has(g.id));
    let html = '';
    if (starred.length) html += `<section class="sheet-sec"><h3>Starred</h3><div class="pick-grid">${starred.map(card).join('')}</div></section>`;
    html += list.length ? `<section class="sheet-sec">${starred.length ? '<h3>All grids</h3>' : ''}<div class="pick-grid">${list.map(card).join('')}</div></section>` : `<div class="sheet-empty">No grid called “${q.replace(/</g, '&lt;')}”.</div>`;
    $('#sheetBody').innerHTML = html;
  }
  $$('.grid-pick').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); openSheet(+b.dataset.layer, b); }));
  $('#sheetClose').addEventListener('click', closeSheet);
  $('#gridSearch').addEventListener('input', renderSheet);
  $('#sheetBody').addEventListener('click', e => {
    const st = e.target.closest('[data-star]');
    if (st) { const id = st.dataset.star; favs.has(id) ? favs.delete(id) : favs.add(id); save(FAV_KEY, [...favs]); renderSheet(); return; }
    const pb = e.target.closest('[data-pick]'); if (!pb) return;
    const g = gridById(pb.dataset.pick), L = S.layers[sheetLayer];
    if (L.grid !== g.id) { const patch = { grid: g.id, n: g.density.value, angle: undefined }; if (!g.turns) patch.turn = 0; changeLayer(sheetLayer, patch); }
    renderSheet();
  });

  /* ================= export ================= */
  const FORMATS = [
    { id: 'svg', label: 'SVG', note: 'One clean shape per color. Opens in Figma, Illustrator and the browser, at any size.' },
    { id: 'pdf', label: 'PDF', note: 'A print-ready page with the logo at full resolution.' },
    { id: 'png', label: 'PNG', note: 'Transparent unless you pick a background color, under Logo.' },
    { id: 'webp', label: 'WebP', note: 'Small files for the web, transparent unless you pick a background.' },
    { id: 'pack', label: 'Pack', note: 'A ZIP with the SVG, PNGs at 512, 1080 and 2048 px, and favicons.' },
    { id: 'video', label: 'Video', note: 'A short draw-on video (WebM) of the logo filling in, cell by cell.' },
  ];
  function setupExport() {
    $('#fmtList').innerHTML = FORMATS.map(f => `<li role="radio" tabindex="0" data-fmt="${f.id}" aria-checked="${ui.fmt === f.id}"><span class="radio-dot" aria-hidden="true"></span><span>${f.label}</span></li>`).join('');
    $('#fmtList').addEventListener('click', e => { const li = e.target.closest('[data-fmt]'); if (li) { ui.fmt = li.dataset.fmt; paintExport(); saveUI(); } });
    $('#fmtList').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.target.click(); } });
    buildMiniSeg($('#sizeSeg'), [512, 1080, 2048].map(v => ({ label: v + ' px', value: v })), () => ui.size, v => { ui.size = v; saveUI(); });
    buildMiniSeg($('#gridLinesSeg'), [{ label: 'No', value: false }, { label: 'Yes', value: true }], () => ui.exportGrid, v => { ui.exportGrid = v; saveUI(); });
    $('#exportBtn').addEventListener('click', e => { e.stopPropagation(); const m = $('#exportMenu'), open = m.hidden; hideMenus(); m.hidden = !open; $('#exportBtn').setAttribute('aria-expanded', open); if (open) paintExport(); });
    $$('[data-close="exportMenu"]').forEach(b => b.addEventListener('click', hideMenus));
    $('#exportGo').addEventListener('click', () => { doExport(ui.fmt); });
  }
  function paintExport() {
    $$('#fmtList li').forEach(li => li.setAttribute('aria-checked', li.dataset.fmt === ui.fmt));
    $('#sizeField').hidden = !['png', 'webp', 'pdf', 'video'].includes(ui.fmt);
    $('#exportNote').textContent = FORMATS.find(f => f.id === ui.fmt).note + (logoEmpty() ? ' Fill some cells first.' : '');
    $('#sizeSeg')._paint(); $('#gridLinesSeg')._paint();
  }
  function exportFrame() {
    if (S.exportMode !== 'logo' || logoEmpty()) return [0, 0, N, N];
    const b = LG.loopsBox(S.fills.flatMap(f => f.loops)); let w = b[2] - b[0], h = b[3] - b[1];
    if (S.outline) { b[0] -= S.stroke / 2; b[1] -= S.stroke / 2; w += S.stroke; h += S.stroke; }
    const pad = Math.max(w, h) * S.room / 100;
    return [b[0] - pad, b[1] - pad, w + 2 * pad, h + 2 * pad].map(v => +v.toFixed(2));
  }
  function buildSVG(opts = {}) {
    const fr = exportFrame(), groups = logoGroups(), withGrid = opts.grid ?? (ui.exportGrid || S.exportMode === 'grid');
    const vb = fr.join(' ');
    let body = '';
    if (S.bg === 'colour') body += `<rect x="${fr[0]}" y="${fr[1]}" width="${fr[2]}" height="${fr[3]}" fill="${S.bgColour}"/>`;
    if (withGrid) {
      const box = [fr[0], fr[1], fr[0] + fr[2], fr[1] + fr[3]];
      const d = S.layers.map(L => LG.primsPath(LG.displayPrims(L, VIEW_AREA))).join('');
      const sd = S.shapes.map(LG.shapePath).join('');
      body += `<defs><clipPath id="lg-frame"><rect x="${box[0]}" y="${box[1]}" width="${fr[2]}" height="${fr[3]}"/></clipPath></defs><g clip-path="url(#lg-frame)" fill="none" stroke="#8a8f98" stroke-opacity=".55" stroke-width="${S.line * fr[2] / 560}"><path d="${d}"/>${sd ? `<path d="${sd}" stroke="#2f6bff"/>` : ''}</g>`;
    }
    body += groups.map(g => S.outline ? `<path d="${g.d}" fill="none" stroke="${g.colour}" stroke-width="${S.stroke}" stroke-linejoin="round" stroke-linecap="round"/>` : `<path d="${g.d}" fill="${g.colour}"/>`).join('');
    const w = opts.px ? opts.px : Math.round(fr[2]), h = opts.px ? Math.round(opts.px * fr[3] / fr[2]) : Math.round(fr[3]);
    return { svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" width="${w}" height="${h}">${body}</svg>`, frame: fr };
  }
  const fileBase = () => (S.name || 'logo').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'logo';
  function download(blob, name) { const u = URL.createObjectURL(blob), a = document.createElement('a'); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000); }
  function rasterize(px, type = 'image/png', quality, opaque) {
    return new Promise((res, rej) => {
      const { svg, frame } = buildSVG({ px }), img = new Image(), w = px, h = Math.round(px * frame[3] / frame[2]);
      img.onload = () => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d');
        if (opaque && S.bg !== 'colour') { x.fillStyle = '#ffffff'; x.fillRect(0, 0, w, h); }
        x.drawImage(img, 0, 0, w, h); c.toBlob(b => b ? res({ blob: b, w, h, canvas: c }) : rej(new Error('encode')), type, quality); };
      img.onerror = rej; img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    });
  }
  async function doExport(fmt) {
    if (logoEmpty() && fmt !== 'svg') { toast('Fill some cells first'); return; }
    hideMenus();
    try {
      if (fmt === 'svg') { download(new Blob([buildSVG().svg], { type: 'image/svg+xml' }), fileBase() + '.svg'); toast('SVG downloaded'); }
      if (fmt === 'png') { const r = await rasterize(ui.size); download(r.blob, `${fileBase()}-${ui.size}.png`); toast(`PNG downloaded, ${r.w}×${r.h}`); }
      if (fmt === 'webp') { const r = await rasterize(ui.size, 'image/webp', 0.92); download(r.blob, `${fileBase()}-${ui.size}.webp`); toast(`WebP downloaded, ${r.w}×${r.h}`); }
      if (fmt === 'pdf') { const r = await rasterize(ui.size, 'image/jpeg', 0.95, true); download(await makePDF(r), fileBase() + '.pdf'); toast('PDF downloaded'); }
      if (fmt === 'pack') { await exportPack(); }
      if (fmt === 'video') { await exportVideo(); }
    } catch (err) { console.error(err); toast('That export didn’t work in this browser'); }
  }
  async function makePDF(r) {
    const jpg = new Uint8Array(await r.blob.arrayBuffer()), W = 595.28, Hh = W * r.h / r.w, enc = new TextEncoder();
    const parts = [], offs = []; let len = 0;
    const push = x => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); len += b.length; };
    const obj = (n, s) => { offs[n] = len; push(`${n} 0 obj\n${s}\nendobj\n`); };
    push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
    obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
    obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W.toFixed(2)} ${Hh.toFixed(2)}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`);
    offs[4] = len; push(`4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${r.w} /Height ${r.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`); push(jpg); push('\nendstream\nendobj\n');
    const cs = `q ${W.toFixed(2)} 0 0 ${Hh.toFixed(2)} 0 0 cm /Im0 Do Q`; obj(5, `<< /Length ${cs.length} >>\nstream\n${cs}\nendstream`);
    const x = len; push(`xref\n0 6\n0000000000 65535 f \n${[1, 2, 3, 4, 5].map(n => String(offs[n]).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`);
    return new Blob(parts, { type: 'application/pdf' });
  }
  // minimal ZIP writer (stored)
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = b => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  async function zip(files) {
    const enc = new TextEncoder(), out = [], central = []; let off = 0;
    for (const f of files) {
      const data = typeof f.data === 'string' ? enc.encode(f.data) : new Uint8Array(await f.data.arrayBuffer()), name = enc.encode(f.name), crc = crc32(data);
      const h = new DataView(new ArrayBuffer(30)); h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true);
      out.push(new Uint8Array(h.buffer), name, data);
      const c = new DataView(new ArrayBuffer(46)); c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, name.length, true); c.setUint32(42, off, true);
      central.push(new Uint8Array(c.buffer), name); off += 30 + name.length + data.length;
    }
    const csize = central.reduce((s, b) => s + b.length, 0), e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, csize, true); e.setUint32(16, off, true);
    return new Blob([...out, ...central, new Uint8Array(e.buffer)], { type: 'application/zip' });
  }
  async function exportPack() {
    toast('Building the logo pack…');
    const files = [{ name: `${fileBase()}.svg`, data: buildSVG().svg }];
    for (const px of [512, 1080, 2048]) files.push({ name: `png/${fileBase()}-${px}.png`, data: (await rasterize(px)).blob });
    files.push(...await iconFiles('icons/'));
    download(await zip(files), `${fileBase()}-pack.zip`); toast('Logo pack downloaded');
  }
  async function iconFiles(prefix) {
    const keep = S.exportMode; S.exportMode = 'logo';
    const out = [];
    try { for (const [n, px] of [['favicon-16.png', 16], ['favicon-32.png', 32], ['apple-touch-icon.png', 180], ['icon-192.png', 192], ['icon-512.png', 512]]) out.push({ name: prefix + n, data: (await squareIcon(px)).blob }); }
    finally { S.exportMode = keep; }
    out.push({ name: prefix + 'site.webmanifest', data: JSON.stringify({ name: S.name, icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png' }] }, null, 2) });
    return out;
  }
  function squareIcon(px) {
    return new Promise((res, rej) => {
      const { svg, frame } = buildSVG({ px: 1024, grid: false }), img = new Image();
      img.onload = () => { const c = document.createElement('canvas'); c.width = c.height = px; const x = c.getContext('2d');
        if (S.bg === 'colour') { x.fillStyle = S.bgColour; x.fillRect(0, 0, px, px); }
        const ar = frame[2] / frame[3], w = ar >= 1 ? px : px * ar, h = ar >= 1 ? px / ar : px; x.drawImage(img, (px - w) / 2, (px - h) / 2, w, h);
        c.toBlob(b => b ? res({ blob: b }) : rej(), 'image/png'); };
      img.onerror = rej; img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    });
  }
  async function exportIcons() { if (logoEmpty()) return; toast('Making icons…'); download(await zip(await iconFiles('')), `${fileBase()}-icons.zip`); toast('Icon set downloaded (favicons, app icons, manifest)'); }
  async function exportVideo() {
    if (!window.MediaRecorder) { toast('Video export needs MediaRecorder'); return; }
    const px = Math.min(ui.size, 1080), fr = exportFrame(), h = Math.round(px * fr[3] / fr[2]), c = document.createElement('canvas'); c.width = px; c.height = h;
    const x = c.getContext('2d'), k = px / fr[2];
    const cells = [...S.fills].sort((a, b) => (a.pt[1] - b.pt[1]) || (a.pt[0] - b.pt[0]));
    const paths = cells.map(f => ({ p: new Path2D(LG.loopsPath(f.loops)), col: S.colours[f.c] || '#fff' }));
    const final = new Path2D(), groups = logoGroups().map(g => ({ p: new Path2D(g.d), col: g.colour }));
    const mime = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find(m => MediaRecorder.isTypeSupported(m)) || '';
    const rec = new MediaRecorder(c.captureStream(30), mime ? { mimeType: mime, videoBitsPerSecond: 6e6 } : undefined), chunks = [];
    rec.ondataavailable = e => e.data.size && chunks.push(e.data);
    const done = new Promise(r => (rec.onstop = r));
    toast('Recording the draw-on video…'); rec.start();
    const total = 2600, hold = 1000, t0 = performance.now();
    await new Promise(resolve => {
      const frame = () => {
        const t = performance.now() - t0, n = Math.min(paths.length, Math.floor(t / total * paths.length) + 1);
        x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = S.bg === 'colour' ? S.bgColour : (ui.dark ? '#040404' : '#ffffff'); x.fillRect(0, 0, px, h);
        x.setTransform(k, 0, 0, k, -fr[0] * k, -fr[1] * k);
        if (t < total) paths.slice(0, n).forEach(pp => { x.fillStyle = pp.col; x.fill(pp.p); x.strokeStyle = pp.col; x.lineWidth = 0.8 / k; x.stroke(pp.p); });
        else groups.forEach(g => { if (S.outline) { x.strokeStyle = g.col; x.lineWidth = S.stroke; x.lineJoin = 'round'; x.stroke(g.p); } else { x.fillStyle = g.col; x.fill(g.p); } });
        if (t < total + hold) requestAnimationFrame(frame); else resolve();
      };
      frame();
    });
    rec.stop(); await done; void final;
    download(new Blob(chunks, { type: 'video/webm' }), fileBase() + '.webm'); toast('Video downloaded');
  }

  /* ================= top bar menus ================= */
  $('#moreBtn').addEventListener('click', e => {
    e.stopPropagation();
    openMenu($('#moreMenu'), [
      { label: 'Copy SVG code', act: async () => { try { await navigator.clipboard.writeText(buildSVG().svg); toast('SVG code copied'); } catch (_) { toast('Clipboard is blocked here'); } } },
      { label: 'Copy as PNG', disabled: logoEmpty(), act: async () => { try { const r = await rasterize(1080); await navigator.clipboard.write([new ClipboardItem({ 'image/png': r.blob })]); toast('PNG copied'); } catch (_) { toast('Clipboard is blocked here'); } } },
      { sep: true }, { label: 'Send to', kind: 'label' },
      { label: 'Icon Pack (download icons)', disabled: logoEmpty(), act: exportIcons },
      { label: 'Logo pack (ZIP)', disabled: logoEmpty(), act: () => doExport('pack') },
      { sep: true }, { label: 'Open one.design/logo-grid', href: 'https://one.design/logo-grid' },
    ], { anchor: $('#moreBtn') });
  });
  $('#docNameBtn').addEventListener('click', e => {
    e.stopPropagation();
    const lib = load(LIB_KEY) || [];
    openMenu($('#docMenu'), [
      { label: 'Rename…', act: () => { const n = prompt('Name this design', S.name); if (n && n.trim()) { S.name = n.trim().slice(0, 60); syncPanel(); commit(); } } },
      { label: 'Save to Brand Library', act: () => saveToLibrary() },
      { label: `Open from Brand Library${lib.length ? ` (${lib.length})` : ''}`, act: openLibrary },
      { sep: true },
      { label: 'New design', act: () => { if (!logoEmpty() && !confirm('Start a new design? Unsaved changes stay in undo.')) return; commit(); const keep = S; S = defaults(); S.colours = [...keep.colours]; ui.sel = null; renderAll(); commit(); toast('New design'); } },
    ], { anchor: $('#docNameBtn') });
  });
  function saveToLibrary() {
    const lib = load(LIB_KEY) || [], { svg } = buildSVG({ grid: false });
    const ex = lib.findIndex(d => d.name === S.name);
    const item = { name: S.name, at: Date.now(), svg, state: JSON.parse(snap()) };
    if (ex >= 0) lib[ex] = item; else lib.unshift(item);
    save(LIB_KEY, lib.slice(0, 40)); toast(`Saved “${S.name}” to your Brand Library`);
  }
  function openLibrary() {
    const lib = load(LIB_KEY) || [], body = $('#libBody');
    body.innerHTML = lib.length ? `<p>Designs saved on this device.</p><div class="lib-list">${lib.map((d, i) => `<div class="lib-item"><div class="lib-thumb">${d.svg.replace('<svg ', '<svg preserveAspectRatio="xMidYMid meet" ')}</div><b>${d.name.replace(/</g, '&lt;')}</b><small>${new Date(d.at).toLocaleString()}</small><div><button type="button" data-open="${i}">Open</button><button type="button" class="del" data-del="${i}">Delete</button></div></div>`).join('')}</div>` : '<p>Nothing saved yet. Use <b>Save to Brand Library</b>, under Logo, to keep a design on this device.</p>';
    openModal('libModal');
  }
  $('#libBody').addEventListener('click', e => {
    const lib = load(LIB_KEY) || [];
    const o = e.target.closest('[data-open]'); if (o) { commit(); const d = lib[+o.dataset.open]; S = Object.assign(defaults(), d.state); ui.sel = null; renderAll(); commit(); closeModals(); toast(`Opened “${d.name}”`); return; }
    const d = e.target.closest('[data-del]'); if (d) { lib.splice(+d.dataset.del, 1); save(LIB_KEY, lib); openLibrary(); }
  });

  /* ================= modals ================= */
  function openModal(id) { $('#' + id).hidden = false; setTimeout(() => $('#' + id + ' .icon-btn')?.focus(), 30); }
  function closeModals() { $$('.modal').forEach(m => (m.hidden = true)); }
  $$('[data-close-modal]').forEach(b => b.addEventListener('click', closeModals));
  $$('.modal').forEach(m => m.addEventListener('click', e => { if (e.target === m) closeModals(); }));
  const HELP = [
    ['Pick a grid', 'Choose one under Grids, or None for a blank canvas. Each grid has its own size; some have an angle or a gap too.'],
    ['Fill cells', 'With Shape Builder (M), click a cell or drag across cells. Cells of one color join into one shape.'],
    ['Empty cells', 'Pick Erase (E), or hold Option (Alt) as you click. Right-click a cell for more.'],
    ['Mirror and turn', 'The buttons above the canvas repeat what you fill: left and right, top and bottom, or 2 to 8 times round the middle.'],
    ['Draw your own shapes', 'Add a line, rectangle, triangle or circle under Shapes, or draw one with its tool. Shift keeps straight angles and squares; Option (Alt) draws from the middle. Shapes snap to grid points and cut the cells they cross.'],
    ['Move or resize a shape', 'With Select (V), drag a shape to move it, or its square handle to resize it. Hold ⌘ (Ctrl) to move it freely; arrow keys nudge it.'],
    ['Change the grid', 'Changing a grid keeps what you’ve drawn exactly as it is; the new grid’s cells fill on top. Turn on Logo follows the grid, under Grids, to carry the logo with it.'],
    ['Stack grids', 'Add a grid under Grids, each with its own size, turn and shift.'],
    ['Style', 'Under Style, pick up to 10 colors, draw the logo as outlines, and round its corners.'],
    ['Export', 'Press Export for SVG, PDF, PNG, WebP, a logo pack or a draw-on video. Choose On its grid, under Logo, to show how it’s built.'],
    ['Zoom and pan', 'Pinch or Ctrl-scroll to zoom, scroll or hold Space to pan, 0 for actual size.'],
  ];
  $('#howtoBody').innerHTML = HELP.map(([h, p]) => `<h3>${h}</h3><p>${p}</p>`).join('') + '<h3>Private by design</h3><p>Everything runs in your browser. Nothing you make leaves this device.</p>';
  $('#howtoBtn').addEventListener('click', () => openModal('howtoModal'));
  $('#feedbackBtn').addEventListener('click', () => toast('Thanks! Feedback goes to one.design'));

  /* ================= tooltips / toast ================= */
  const tip = $('#floatTip'); let tipEl = null;
  document.addEventListener('pointerover', e => {
    const el = e.target.closest('[data-tip], .hint-tip[data-hint]');
    if (el === tipEl) return; tipEl = el;
    if (!el || el.getAttribute('aria-expanded') === 'true') { tip.classList.remove('on'); return; }
    const text = el.dataset.tip || el.dataset.hint; tip.textContent = text; tip.classList.toggle('wrap', !!el.dataset.hint && !el.dataset.tip);
    tip.style.left = '0px'; tip.style.top = '0px'; tip.classList.add('on');
    const r = el.getBoundingClientRect(), t = tip.getBoundingClientRect();
    let x, y;
    if (el.dataset.tipPos === 'left') { x = r.left - t.width - 8; y = r.top + r.height / 2 - t.height / 2; }
    else { x = r.left + r.width / 2 - t.width / 2; y = r.bottom + 8; if (y + t.height > innerHeight - 8) y = r.top - t.height - 8; }
    tip.style.left = clamp(x, 8, innerWidth - t.width - 8) + 'px'; tip.style.top = clamp(y, 8, innerHeight - t.height - 8) + 'px';
  });
  document.addEventListener('pointerdown', () => { tip.classList.remove('on'); tipEl = null; }, true);
  let toastT = 0;
  function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2400); }

  /* ================= tools menus / footer ================= */
  const TOOLS = {
    Brand: [['backdrop', 'Backdrop', 'Backgrounds in your colors, for every post.'], ['pixel-lab', 'Pixel Lab', 'Any photo as pixel art, a dither, a halftone or ASCII.'], ['bento', 'Bento*', 'Photos, numbers and color in one grid.'], ['logo-grid', 'Logo Grid', 'Build a logo on a grid, cell by cell.'], ['store-shots', 'Store Shots*', 'Screenshots that sell the app.'], ['qr-studio', 'QR Studio', 'Codes that look like you, and still scan.'], ['vector-trace', 'Vector Trace', 'Pixels in, paths out.'], ['watermark', 'Watermark', 'Sign your work in one pass.'], ['icon-pack', 'Icon Pack', 'One logo, every icon.'], ['screen-frame', 'Screen Frame*', 'Screenshots, dressed to share.'], ['palette', 'Palette', 'The colors in any picture.'], ['logo-package', 'Logo Package*', 'A master logo, ready to hand over.'], ['stamp-maker', 'Stamp Maker', 'Any picture, made a stamp.'], ['stat-shot', 'Stat Shot', 'Milestones worth sharing.']],
    Optimize: [['compress', 'Compress', 'Smaller files, same picture.'], ['resize', 'Resize', 'Exact sizes for every channel.'], ['cutout', 'Cutout', 'Lift the subject off the background.'], ['magic-eraser', 'Magic Eraser', 'Brush it away. It was never there.'], ['format-switch', 'Convert', 'The right format for the job.'], ['multi-crop', 'Multi Crop*', 'One folder. Every size you need.'], ['batch-rename', 'Batch Rename', 'Every file, named the same way.'], ['grid-slide', 'Grid & Slide*', 'One image, many posts.']],
    Privacy: [['blur-faces', 'Blur Faces', 'Share the moment, not the people.'], ['metadata-cleaner', 'Metadata Cleaner', 'Share the picture, not the location.'], ['screen-redact', 'Screen Redact', 'Hide the details, keep the picture.'], ['link-lock', 'Link Lock', 'A link that needs a password.']],
    Documents: [['pdf-toolkit', 'PDF Toolkit', 'Every page where you want it.'], ['pdf-info', 'PDF Info', 'What’s inside a PDF, at a glance.']],
    Folders: [['tools/video', 'Video / Audio', '11 tools']],
  };
  const toolName = n => n.replace('*', '') + (n.endsWith('*') ? ' <span class="pro-tag">Pro</span>' : '');
  const initials = n => n.replace('*', '').split(/[\s/&]+/).filter(Boolean).map(w => w[0]).join('').slice(0, 2);
  function buildToolsMenus() {
    const cats = Object.keys(TOOLS);
    $('.tm-tabs').innerHTML = cats.map((c, i) => `<button type="button" role="tab" aria-selected="${i === 0}" data-cat="${c}">${c}<span>${TOOLS[c].length}</span></button>`).join('') + `<div class="tm-foot"><a href="https://one.design/tools" target="_blank" rel="noopener">All 28 tools →</a><span><span class="dot"></span>Everything runs on this device</span></div>`;
    $('.tm-panels').innerHTML = cats.map((c, i) => `<ul data-cat="${c}" ${i ? 'hidden' : ''}>${TOOLS[c].map(([href, n, d]) => `<li><a href="https://one.design/${href}" target="_blank" rel="noopener" ${href === 'logo-grid' ? 'aria-current="page"' : ''}><span class="tm-ico">${initials(n)}</span><span><b>${toolName(n)}</b><small>${d}</small></span></a></li>`).join('')}</ul>`).join('');
    $('.tm-tabs').addEventListener('click', e => { const b = e.target.closest('[data-cat]'); if (!b) return; $$('.tm-tabs [data-cat]').forEach(x => x.setAttribute('aria-selected', x === b)); $$('.tm-panels ul').forEach(u => (u.hidden = u.dataset.cat !== b.dataset.cat)); });
    $('.tm-tabs').addEventListener('pointerover', e => { const b = e.target.closest('[data-cat]'); if (b) b.click(); });
    $('#toolsMenuBtn').addEventListener('click', e => { e.stopPropagation(); const m = $('#tools-mega'), open = m.hidden; hideMenus(); m.hidden = !open; $('#toolsMenuBtn').setAttribute('aria-expanded', open); });
    $('#sideTools').innerHTML = cats.map(c => `<div><h3>${c}</h3>${TOOLS[c].map(([href, n, d]) => `<a href="https://one.design/${href}" target="_blank" rel="noopener" ${href === 'logo-grid' ? 'aria-current="page"' : ''}><span class="tm-ico">${initials(n)}</span><span>${toolName(n)}<small>${d}</small></span></a>`).join('')}</div>`).join('');
    $('#footer').innerHTML = `<div class="foot-cols">${['Brand', 'Optimize', 'Privacy', 'Documents'].map(c => `<div><h2>${c}</h2>${TOOLS[c].map(([href, n]) => `<a href="https://one.design/${href}" target="_blank" rel="noopener">${n.replace('*', '')}</a>`).join('')}</div>`).join('')}
      <div><h2>One Design</h2><a href="https://one.design/tools" target="_blank" rel="noopener">All tools</a><a href="https://one.design/pricing" target="_blank" rel="noopener">Pricing</a><a href="https://one.design/logo-grid.md" target="_blank" rel="noopener">This page as text</a></div></div>
      <div class="foot-base"><span>Logo Grid · OD-077 · Brand. Everything runs on this device; your files never leave it.</span><span>A study clone of one.design/logo-grid. Not affiliated with One Design.</span></div>`;
  }

  /* ================= boot ================= */
  function boot() {
    $$('.slider').forEach(buildSlider);
    $$('.seg-field').forEach(buildSeg);
    bindColours(); setupExport(); buildToolsMenus();
    setRail(ui.rail || 'grids'); setSide('tool'); setTool('build'); applyTbPos();
    if (ui.proHidden) $('#proCard').hidden = true;
    if (ui.panelHidden) togglePanel(true);
    renderGrid(); rebuild('now'); renderFills(); syncPanel(); applyView(); positionSideTabs();
    lastSnap = snap(); updateHistBtns();
    requestAnimationFrame(() => { $$('.seg-field').forEach(paintSeg); positionSideTabs(); applyView(); });
    if (document.fonts) document.fonts.ready.then(() => { $$('.seg-field').forEach(paintSeg); positionSideTabs(); });
    window.__lg = { get state() { return S; }, get arr() { return arr; }, ui, paintAt, buildSVG, setTool, changeLayer };
  }
  boot();
})();
