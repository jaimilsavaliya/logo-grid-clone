/* Logo Grid clone: geometry engine.
   Grid definitions + planar arrangement (segments and circular arcs -> faces).
   Coordinates: the logo square is 0..1000; the grid continues outward. */
(function (root) {
  'use strict';
  const N = 1000, H = N / 2, B = N * 1.5, TAU = Math.PI * 2, PHI = (1 + Math.sqrt(5)) / 2;
  const rad = d => d * Math.PI / 180;

  /* ---------- primitives ---------- */
  const S = (a, b) => ({ k: 's', a, b });
  const C = (c, r, a0, a1) => (a0 === undefined ? { k: 'c', c, r } : { k: 'c', c, r, a0, a1 });
  const fullLine = (p, t) => S([p[0] - Math.cos(t) * B * 2, p[1] - Math.sin(t) * B * 2], [p[0] + Math.cos(t) * B * 2, p[1] + Math.sin(t) * B * 2]);

  // a family of parallel lines with direction t, spaced `step`, through the centre (+offset)
  function family(t, step, off = 0) {
    const out = [], nx = -Math.sin(t), ny = Math.cos(t), k = Math.ceil(B / step) + 1;
    for (let i = -k; i <= k; i++) { const d = (i + off) * step; out.push(fullLine([H + nx * d, H + ny * d], t)); }
    return out;
  }
  const squares = n => [...family(0, N / n, n % 2 ? 0.5 : 0), ...family(Math.PI / 2, N / n, n % 2 ? 0.5 : 0)];
  function lattice(n, half) {
    const s = N / n, out = [], m = n + 2;
    for (let i = -m; i <= n + m; i++) for (let j = -m; j <= n + m; j++) out.push([(i + (half ? 0.5 : 0)) * s, (j + (half ? 0.5 : 0)) * s]);
    return out;
  }
  function triLattice(e) {
    const out = [], h = e * Math.sqrt(3) / 2, rows = Math.ceil(B / h) + 1, cols = Math.ceil(B / e) + 1;
    for (let r = -rows; r <= rows; r++) for (let c = -cols; c <= cols; c++) out.push([H + c * e + (r % 2 ? e / 2 : 0), H + r * h]);
    return out;
  }
  const triangles = e => [...family(0, e * Math.sqrt(3) / 2), ...family(Math.PI / 3, e * Math.sqrt(3) / 2), ...family(2 * Math.PI / 3, e * Math.sqrt(3) / 2)];
  // lines along two lattice vectors (and optionally their difference)
  function vectorLattice(u, v, third) {
    const area = Math.abs(u[0] * v[1] - u[1] * v[0]);
    const fam = w => family(Math.atan2(w[1], w[0]), area / Math.hypot(w[0], w[1]));
    return [...fam(u), ...fam(v), ...(third ? fam([v[0] - u[0], v[1] - u[1]]) : [])];
  }
  function hexagon(c, r, t0 = Math.PI / 6) {
    const p = Array.from({ length: 6 }, (_, i) => [c[0] + r * Math.cos(t0 + i * Math.PI / 3), c[1] + r * Math.sin(t0 + i * Math.PI / 3)]);
    return p.map((q, i) => S(q, p[(i + 1) % 6]));
  }
  function hexagons(r) {
    const out = [], w = Math.sqrt(3) * r, rows = Math.ceil(B / (1.5 * r)) + 1, cols = Math.ceil(B / w) + 1;
    for (let i = -rows; i <= rows; i++) for (let j = -cols; j <= cols; j++) out.push(...hexagon([H + j * w + (i % 2 ? w / 2 : 0), H + i * 1.5 * r], r));
    return out;
  }

  /* ---------- the 27 grids (+ None) ---------- */
  const GRIDS = [
    { id: 'none', name: 'None', free: true, density: { min: 1, max: 1, value: 1, label: 'Cells across' }, make: () => [] },
    { id: 'square', name: 'Square', free: true, turns: true, density: { min: 2, max: 48, value: 8, label: 'Cells across' }, make: n => squares(n) },
    { id: 'cross', name: 'Square and diagonals', free: true, turns: true, density: { min: 2, max: 32, value: 6, label: 'Cells across' },
      make: n => [...squares(n), ...family(Math.PI / 4, N / n * Math.SQRT1_2, 0), ...family(-Math.PI / 4, N / n * Math.SQRT1_2, 0)] },
    { id: 'triangle', name: 'Triangles', free: true, turns: true, density: { min: 2, max: 40, value: 7, label: 'Triangles across' }, angle: { min: 30, max: 90, value: 60 },
      make: (n, a = 60) => a === 60 ? triangles(N / n) : vectorLattice([N / n, 0], [N / n * Math.cos(rad(a)), -(N / n) * Math.sin(rad(a))], true) },
    { id: 'hex', name: 'Hexagons', free: true, turns: true, density: { min: 2, max: 28, value: 5, label: 'Hexagons across' }, make: n => hexagons(N / n / Math.sqrt(3)) },
    { id: 'diamond', name: 'Diamonds', free: true, turns: true, density: { min: 2, max: 40, value: 7, label: 'Diamonds across' }, angle: { min: 30, max: 150, value: 90 },
      make: (n, a = 90) => { const h = N / n / 2, v = h * Math.tan(rad(a / 2)); return vectorLattice([h, v], [h, -v], false); } },
    { id: 'brick', name: 'Bricks', free: true, turns: true, density: { min: 2, max: 32, value: 6, label: 'Rows' },
      make: n => { const s = N / n, out = [...family(0, s, n % 2 ? 0.5 : 0)], m = n + 2;
        for (let r = -m; r < n + m; r++) for (let c = -m; c <= n + m; c++) { const x = (c + (r % 2 ? 0.5 : 0)) * s * 2 - s / 2; out.push(S([x, r * s], [x, (r + 1) * s])); }
        return out; } },
    { id: 'circles', name: 'Circles in squares', turns: true, density: { min: 1, max: 28, value: 4, label: 'Circles across' }, make: n => [...squares(n), ...lattice(n, true).map(p => C(p, N / n / 2))] },
    { id: 'rings', name: 'Rings and crosses', turns: true, density: { min: 1, max: 24, value: 5, label: 'Rings across' },
      make: n => [...lattice(n, false).map(p => C(p, N / n / 2)), ...family(Math.PI / 4, N / n * Math.SQRT1_2), ...family(-Math.PI / 4, N / n * Math.SQRT1_2)] },
    { id: 'overlap', name: 'Overlapping circles', turns: true, density: { min: 1, max: 20, value: 3, label: 'Circles across' }, make: n => lattice(n, false).map(p => C(p, N / n)) },
    { id: 'flower', name: 'Flower of life', turns: true, density: { min: 2, max: 20, value: 4, label: 'Circles across' }, make: n => triLattice(N / n).map(p => C(p, N / n)) },
    { id: 'isometric', name: 'Isometric', turns: true, density: { min: 2, max: 32, value: 6, label: 'Cells across' }, angle: { min: 15, max: 45, value: 30 },
      make: (n, a = 30) => { const s = N / n, h = s * Math.sqrt(3) / 2;
        if (a === 30) return [...family(Math.PI / 2, h), ...family(Math.PI / 6, h), ...family(-Math.PI / 6, h)];
        return vectorLattice([h, h * Math.tan(rad(a))], [h, -h * Math.tan(rad(a))], true); } },
    { id: 'iso-double', name: 'Isometric, doubled', turns: true, density: { min: 2, max: 32, value: 6, label: 'Cells across' }, angle: { min: 5, max: 50, value: 25, label: 'Gap', unit: '%' },
      make: (n, a = 25) => { const h = N / n * Math.sqrt(3) / 2, g = a / 100;
        return [...family(Math.PI / 2, h), ...family(Math.PI / 6, h), ...family(-Math.PI / 6, h), ...family(Math.PI / 6, h, g), ...family(-Math.PI / 6, h, g)]; } },
    { id: 'polar', name: 'Polar', turns: true, density: { min: 2, max: 24, value: 6, label: 'Rings' },
      make: n => { const out = []; for (let i = 1; i <= n; i++) out.push(C([H, H], H * i / n)); for (let i = 0; i < 8; i++) out.push(fullLine([H, H], i * Math.PI / 8)); return out; } },
    { id: 'radial-squares', name: 'Nested squares', turns: true, density: { min: 2, max: 24, value: 5, label: 'Squares' },
      make: n => { const out = []; for (let i = 1; i <= n; i++) { const o = H * i / n, a = [H - o, H - o], b = [H + o, H - o], c = [H + o, H + o], d = [H - o, H + o]; out.push(S(a, b), S(b, c), S(c, d), S(d, a)); }
        for (let i = 0; i < 4; i++) out.push(fullLine([H, H], i * Math.PI / 4)); return out; } },
    { id: 'golden', name: 'Golden circles', turns: true, density: { min: 2, max: 8, value: 4, label: 'Sizes' },
      make: n => { const t = N * 0.42, out = [fullLine([H, H], 0), fullLine([H, H], Math.PI / 2)];
        for (let i = 0; i < n; i++) { const s = t / Math.pow(PHI, i); out.push(C([H, H], s)); if (i) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) out.push(C([H + dx * (t - s), H + dy * (t - s)], s)); }
        return out; } },
    { id: 'octagon', name: 'Octagons and squares', turns: true, density: { min: 2, max: 20, value: 4, label: 'Octagons across' },
      make: n => { const s = N / n, w = s / (1 + Math.SQRT2), o = (s - w) / 2, out = [];
        for (const [x, y] of lattice(n, false)) { const p = [[x + o, y], [x + s - o, y], [x + s, y + o], [x + s, y + s - o], [x + s - o, y + s], [x + o, y + s], [x, y + s - o], [x, y + o]]; p.forEach((q, i) => out.push(S(q, p[(i + 1) % 8]))); }
        return out; } },
    { id: 'double-circles', name: 'Circle in circle', turns: true, density: { min: 1, max: 24, value: 4, label: 'Circles across' },
      make: n => [...squares(n), ...lattice(n, true).flatMap(p => [C(p, N / n / 2), C(p, N / n / 4)])] },
    { id: 'arcs', name: 'Arcs', turns: true, density: { min: 1, max: 20, value: 3, label: 'Cells across' }, make: n => [...squares(n), ...lattice(n, false).map(p => C(p, N / n))] },
    { id: 'spiral', name: 'Golden spiral', turns: true, density: { min: 3, max: 12, value: 7, label: 'Turns' },
      make: n => { const W = N * 0.92, Hh = W / PHI; let x = (N - W) / 2, y = (N - Hh) / 2, w = W, h = Hh;
        const out = [S([x, y], [x + w, y]), S([x + w, y], [x + w, y + h]), S([x + w, y + h], [x, y + h]), S([x, y + h], [x, y])];
        for (let i = 0; i < n; i++) { const q = i % 4;
          if (q === 0) { out.push(S([x + h, y], [x + h, y + h]), C([x + h, y + h], h, Math.PI, 1.5 * Math.PI)); x += h; w -= h; }
          else if (q === 1) { out.push(S([x, y + w], [x + w, y + w]), C([x, y + w], w, 1.5 * Math.PI, TAU)); y += w; h -= w; }
          else if (q === 2) { out.push(S([x + w - h, y], [x + w - h, y + h]), C([x + w - h, y], h, 0, Math.PI / 2)); w -= h; }
          else { out.push(S([x, y + h - w], [x + w, y + h - w]), C([x + w, y + h - w], w, Math.PI / 2, Math.PI)); h -= w; } }
        return out; } },
    { id: 'tri-circles', name: 'Triangles and circles', turns: true, density: { min: 2, max: 24, value: 5, label: 'Triangles across' },
      make: n => { const s = N / n, h = s * Math.sqrt(3) / 2, r = s / (2 * Math.sqrt(3)), out = [...triangles(s)], rows = Math.ceil(B / h) + 1, cols = Math.ceil(B / s) + 2;
        for (let i = -rows; i <= rows; i++) for (let j = -cols; j <= cols; j++) { const x = H + j * s + (i % 2 ? s / 2 : 0), y = H + i * h; out.push(C([x + s / 2, y + h - r], r), C([x, y + r], r)); }
        return out; } },
    { id: 'hex-circles', name: 'Hexagons and circles', turns: true, density: { min: 2, max: 20, value: 4, label: 'Hexagons across' },
      make: n => { const r = N / n / Math.sqrt(3), w = Math.sqrt(3) * r, out = hexagons(r), rows = Math.ceil(B / (1.5 * r)) + 1, cols = Math.ceil(B / w) + 1;
        for (let i = -rows; i <= rows; i++) for (let j = -cols; j <= cols; j++) out.push(C([H + j * w + (i % 2 ? w / 2 : 0), H + i * 1.5 * r], w / 2));
        return out; } },
    { id: 'sunburst', name: 'Sunburst', turns: true, density: { min: 4, max: 72, value: 12, label: 'Rays' },
      make: n => [...Array.from({ length: n }, (_, i) => fullLine([H, H], i * Math.PI / n)), C([H, H], N * 0.2), C([H, H], N * 0.4)] },
    { id: 'concentric', name: 'Concentric', density: { min: 2, max: 32, value: 7, label: 'Circles' },
      make: n => [fullLine([H, H], 0), fullLine([H, H], Math.PI / 2), ...Array.from({ length: n }, (_, i) => C([H, H], N * 0.48 * (i + 1) / n))] },
    { id: 'rosette', name: 'Rosette', turns: true, density: { min: 3, max: 24, value: 6, label: 'Petals' },
      make: n => { const t = N * 0.24; return [C([H, H], t), C([H, H], t * 2), ...Array.from({ length: n }, (_, i) => C([H + t * Math.cos(i * TAU / n), H + t * Math.sin(i * TAU / n)], t))]; } },
    { id: 'cross-rings', name: 'Diagonals and rings', turns: true, density: { min: 2, max: 32, value: 10, label: 'Cells across' },
      make: n => { const s = N / n, rings = Array.from({ length: Math.floor(n / 2) + 1 }, (_, i) => C([H, H], (i + 0.5) * s));
        return [...squares(n), ...family(Math.PI / 4, s * Math.SQRT1_2, 0), ...family(-Math.PI / 4, s * Math.SQRT1_2, 0), ...rings]; } },
    { id: 'tri-rings', name: 'Three rings', turns: true, density: { min: 3, max: 24, value: 9, label: 'Rings' },
      make: n => { const t = N * 0.52, h = t * Math.sqrt(3) / 2, o = N * 0.56 / n, y = H - h / 2;
        return [[H - t / 2, y], [H + t / 2, y], [H, y + h]].flatMap(c => Array.from({ length: n }, (_, i) => C(c, (i + 0.5) * o))); } },
    { id: 'star', name: 'Square and diamond', turns: true, density: { min: 2, max: 24, value: 4, label: 'Cells across' },
      make: n => [...squares(n), ...family(Math.PI / 4, N / n * Math.SQRT1_2), ...family(-Math.PI / 4, N / n * Math.SQRT1_2), ...lattice(n, true).map(p => C(p, N / n * 0.5))] },
  ];
  const ONCE = new Set(['golden', 'spiral', 'rosette', 'tri-rings']);  // not repeated outward
  const RAYS = new Set(['sunburst']);                                    // rays repeat, rings do not
  const gridById = id => GRIDS.find(g => g.id === id) || GRIDS[0];

  /* ---------- clipping ---------- */
  function clipSeg(a, b, box) {
    let t0 = 0, t1 = 1; const dx = b[0] - a[0], dy = b[1] - a[1];
    const test = (p, q) => { if (Math.abs(p) < 1e-12) return q >= 0; const r = q / p; if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; } return true; };
    const [x0, y0, x1, y1] = box;
    if (!test(-dx, a[0] - x0) || !test(dx, x1 - a[0]) || !test(-dy, a[1] - y0) || !test(dy, y1 - a[1])) return null;
    const p = [a[0] + t0 * dx, a[1] + t0 * dy], q = [a[0] + t1 * dx, a[1] + t1 * dy];
    return Math.hypot(q[0] - p[0], q[1] - p[1]) < 1e-6 ? null : S(p, q);
  }
  function circleTouches(c, r, box) {
    const [x0, y0, x1, y1] = box;
    const dx = Math.max(x0 - c[0], 0, c[0] - x1), dy = Math.max(y0 - c[1], 0, c[1] - y1);
    if (dx * dx + dy * dy >= r * r) return false;
    return Math.max(...[[x0, y0], [x1, y0], [x0, y1], [x1, y1]].map(([x, y]) => Math.hypot(x - c[0], y - c[1]))) >= r;
  }

  /* ---------- a grid layer -> primitives inside an area ---------- */
  function layerRaw(L, n, box, s) {
    const g = gridById(L.grid), t = rad(g.turns ? (L.turn || 0) : 0), co = Math.cos(t), si = Math.sin(t);
    const dx = (L.dx || 0) / s / 100 * N, dy = (L.dy || 0) / s / 100 * N;
    const tf = p => [H + dx + (p[0] - H) * co - (p[1] - H) * si, H + dy + (p[0] - H) * si + (p[1] - H) * co];
    const ang = g.angle ? Math.min(g.angle.max, Math.max(g.angle.min, L.angle ?? g.angle.value)) : undefined;
    const out = [];
    for (const p of g.make(n, ang)) {
      if (p.k === 's') { const q = clipSeg(tf(p.a), tf(p.b), box); if (q) out.push(q); }
      else { const c = tf(p.c); if (circleTouches(c, p.r, box)) out.push(p.a0 === undefined ? C(c, p.r) : C(c, p.r, p.a0 + t, p.a1 + t)); }
    }
    return out;
  }
  const scaleBox = (box, s) => (s === 1 ? box : box.map(v => H + (v - H) / s));
  const scalePrims = (ps, s) => s === 1 ? ps : ps.map(p => { const f = q => [H + (q[0] - H) * s, H + (q[1] - H) * s];
    return p.k === 's' ? S(f(p.a), f(p.b)) : p.a0 === undefined ? C(f(p.c), p.r * s) : C(f(p.c), p.r * s, p.a0, p.a1); });
  function tilesFor(box) {
    const m = Math.max(...box.map(v => Math.abs(v - H)));
    let n = Math.max(1, Math.ceil(2 * m / N - 1e-9)); return n % 2 ? n : n + 1;
  }
  const areaOf = k => [-N * (k - 1) / 2, -N * (k - 1) / 2, N * (k + 1) / 2, N * (k + 1) / 2];

  // the grid continues outward: compute a denser copy in the unit square and scale it up
  function layerPrims(L, box) {
    if (L.grid === 'none') return [];
    if (ONCE.has(L.grid)) return layerRaw(L, L.n, box, 1);
    const s = tilesFor(box), inner = scaleBox(box, s);
    if (RAYS.has(L.grid)) {
      const rays = scalePrims(layerRaw(L, L.n, inner, s).filter(p => p.k === 's'), s);
      return [...rays, ...layerRaw(L, L.n, box, 1).filter(p => p.k === 'c')];
    }
    return scalePrims(layerRaw(L, L.n * s, inner, s), s);
  }
  // what the canvas shows (non-repeating grids only inside the logo square)
  function displayPrims(L, box) {
    if (L.grid === 'none') return [];
    if (ONCE.has(L.grid)) return layerRaw(L, L.n, [0, 0, N, N], 1);
    if (RAYS.has(L.grid)) return [...layerPrims(L, box).filter(p => p.k === 's'), ...layerRaw(L, L.n, [0, 0, N, N], 1).filter(p => p.k === 'c')];
    return layerPrims(L, box);
  }

  /* ---------- user shapes -> primitives ---------- */
  function shapeCorners(sh) {
    const [a, b] = [sh.a, sh.b], t = rad(sh.turn || 0), cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2;
    let p;
    if (sh.k === 'tri') { const y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]); p = [[cx, y0], [Math.max(a[0], b[0]), y1], [Math.min(a[0], b[0]), y1]]; }
    else p = [a, [b[0], a[1]], b, [a[0], b[1]]];
    if (!t) return p;
    const co = Math.cos(t), si = Math.sin(t);
    return p.map(([x, y]) => [cx + (x - cx) * co - (y - cy) * si, cy + (x - cx) * si + (y - cy) * co]);
  }
  function shapePrims(sh, box) {
    const [a, b] = [sh.a, sh.b];
    if (sh.k === 'line') {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]); if (len < 1e-6) return [];
      if (!sh.extend) { const q = clipSeg(a, b, box); return q ? [q] : []; }
      const ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len;
      const q = clipSeg([a[0] - ux * N * 6, a[1] - uy * N * 6], [a[0] + ux * N * 6, a[1] + uy * N * 6], box); return q ? [q] : [];
    }
    if (sh.k === 'rect' || sh.k === 'tri') {
      if (Math.abs(b[0] - a[0]) < 1e-6 || Math.abs(b[1] - a[1]) < 1e-6) return [];
      const p = shapeCorners(sh); return p.map((q, i) => clipSeg(q, p[(i + 1) % p.length], box)).filter(Boolean);
    }
    const r = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return r > 1e-6 && circleTouches(a, r, box) ? [C(a, r)] : [];
  }
  function shapePath(sh) {
    const f = v => +v.toFixed(2), [a, b] = [sh.a, sh.b];
    if (sh.k === 'line') {
      if (!sh.extend) return `M${f(a[0])} ${f(a[1])}L${f(b[0])} ${f(b[1])}`;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / len * N * 30, uy = (b[1] - a[1]) / len * N * 30;
      return `M${f(a[0] - ux)} ${f(a[1] - uy)}L${f(a[0] + ux)} ${f(a[1] + uy)}`;
    }
    if (sh.k === 'rect' || sh.k === 'tri') return shapeCorners(sh).map((p, i) => `${i ? 'L' : 'M'}${f(p[0])} ${f(p[1])}`).join('') + 'Z';
    const r = f(Math.hypot(b[0] - a[0], b[1] - a[1]));
    return `M${f(a[0] - r)} ${f(a[1])}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
  }

  function primsPath(ps) {
    const f = v => +v.toFixed(2);
    return ps.map(p => {
      if (p.k === 's') return `M${f(p.a[0])} ${f(p.a[1])}L${f(p.b[0])} ${f(p.b[1])}`;
      const r = f(p.r);
      if (p.a0 === undefined) return `M${f(p.c[0] - p.r)} ${f(p.c[1])}A${r} ${r} 0 1 1 ${f(p.c[0] + p.r)} ${f(p.c[1])}A${r} ${r} 0 1 1 ${f(p.c[0] - p.r)} ${f(p.c[1])}`;
      const s = [p.c[0] + p.r * Math.cos(p.a0), p.c[1] + p.r * Math.sin(p.a0)], e = [p.c[0] + p.r * Math.cos(p.a1), p.c[1] + p.r * Math.sin(p.a1)];
      return `M${f(s[0])} ${f(s[1])}A${r} ${r} 0 ${p.a1 - p.a0 > Math.PI ? 1 : 0} 1 ${f(e[0])} ${f(e[1])}`;
    }).join('');
  }

  /* ---------- planar arrangement ---------- */
  const VTOL = 0.01, ETOL = 0.02;
  function primParam(p, q) {
    if (p.k === 's') { const dx = p.b[0] - p.a[0], dy = p.b[1] - p.a[1]; return Math.min(1, Math.max(0, ((q[0] - p.a[0]) * dx + (q[1] - p.a[1]) * dy) / (dx * dx + dy * dy))); }
    const t = Math.atan2(q[1] - p.c[1], q[0] - p.c[0]);
    if (p.a0 === undefined) return ((t % TAU) + TAU) % TAU;
    const o = (((t - p.a0) % TAU) + TAU) % TAU, span = p.a1 - p.a0;
    return o > span && o > (span + TAU) / 2 ? 0 : Math.min(o, span);
  }
  function onPrim(p, q) {
    if (p.k === 's') {
      const dx = p.b[0] - p.a[0], dy = p.b[1] - p.a[1], l2 = dx * dx + dy * dy, t = ((q[0] - p.a[0]) * dx + (q[1] - p.a[1]) * dy) / l2, l = Math.sqrt(l2);
      if (t < -ETOL / l || t > 1 + ETOL / l) return false;
      return Math.abs((q[0] - p.a[0]) * dy - (q[1] - p.a[1]) * dx) / l < ETOL;
    }
    if (Math.abs(Math.hypot(q[0] - p.c[0], q[1] - p.c[1]) - p.r) > ETOL) return false;
    if (p.a0 === undefined) return true;
    const o = (((Math.atan2(q[1] - p.c[1], q[0] - p.c[0]) - p.a0) % TAU) + TAU) % TAU, span = p.a1 - p.a0, tol = ETOL / p.r;
    return o <= span + tol || o >= TAU - tol;
  }
  function intersect(p, q) {
    if (p.k === 's' && q.k === 's') {
      const u = [p.b[0] - p.a[0], p.b[1] - p.a[1]], v = [q.b[0] - q.a[0], q.b[1] - q.a[1]], d = u[0] * v[1] - u[1] * v[0];
      if (Math.abs(d) < 1e-9) return [];
      const s = ((q.a[0] - p.a[0]) * v[1] - (q.a[1] - p.a[1]) * v[0]) / d, t = ((q.a[0] - p.a[0]) * u[1] - (q.a[1] - p.a[1]) * u[0]) / d;
      const es = ETOL / Math.hypot(u[0], u[1]), et = ETOL / Math.hypot(v[0], v[1]);
      return s < -es || s > 1 + es || t < -et || t > 1 + et ? [] : [[p.a[0] + s * u[0], p.a[1] + s * u[1]]];
    }
    if (p.k === 'c' && q.k === 's') return intersect(q, p);
    if (p.k === 's') {
      const dx = p.b[0] - p.a[0], dy = p.b[1] - p.a[1], fx = p.a[0] - q.c[0], fy = p.a[1] - q.c[1];
      const a = dx * dx + dy * dy, b = 2 * (fx * dx + fy * dy), c = fx * fx + fy * fy - q.r * q.r, L = Math.sqrt(a);
      let disc = b * b - 4 * a * c; const tangent = Math.abs(Math.abs(fx * dy - fy * dx) / L - q.r) < ETOL;
      if (disc < 0 && !tangent) return []; if (disc < 0) disc = 0;
      const sq = Math.sqrt(disc), ts = tangent && sq / (2 * a) < ETOL / L ? [-b / (2 * a)] : [(-b - sq) / (2 * a), (-b + sq) / (2 * a)], e = ETOL / L;
      return ts.filter(t => t >= -e && t <= 1 + e).map(t => [p.a[0] + t * dx, p.a[1] + t * dy]).filter(pt => onPrim(q, pt));
    }
    const dx = q.c[0] - p.c[0], dy = q.c[1] - p.c[1], d = Math.hypot(dx, dy);
    if (d < 1e-6 || d > p.r + q.r + ETOL || d < Math.abs(p.r - q.r) - ETOL) return [];
    const a = (p.r * p.r - q.r * q.r + d * d) / (2 * d), h2 = p.r * p.r - a * a, h = h2 > 0 ? Math.sqrt(h2) : 0;
    const mx = p.c[0] + a * dx / d, my = p.c[1] + a * dy / d;
    const pts = h < ETOL ? [[mx, my]] : [[mx - h * dy / d, my + h * dx / d], [mx + h * dy / d, my - h * dx / d]];
    return pts.filter(pt => onPrim(p, pt) && onPrim(q, pt));
  }
  const primBox = p => p.k === 's' ? [Math.min(p.a[0], p.b[0]), Math.min(p.a[1], p.b[1]), Math.max(p.a[0], p.b[0]), Math.max(p.a[1], p.b[1])] : [p.c[0] - p.r, p.c[1] - p.r, p.c[0] + p.r, p.c[1] + p.r];
  function dedupe(ps) {
    const seen = new Set(), out = [];
    for (const p of ps) {
      let k;
      if (p.k === 's') { const [a, b] = p.a[0] < p.b[0] || (p.a[0] === p.b[0] && p.a[1] < p.b[1]) ? [p.a, p.b] : [p.b, p.a]; k = `s${a[0].toFixed(2)},${a[1].toFixed(2)},${b[0].toFixed(2)},${b[1].toFixed(2)}`; }
      else k = `c${p.c[0].toFixed(2)},${p.c[1].toFixed(2)},${p.r.toFixed(2)},${p.a0 === undefined ? '' : p.a0.toFixed(4)},${p.a1 === undefined ? '' : p.a1.toFixed(4)}`;
      if (!seen.has(k)) { seen.add(k); out.push(p); }
    }
    return out;
  }

  function arrange(prims, box) {
    const [x0, y0, x1, y1] = box;
    const P = [S([x0, y0], [x1, y0]), S([x1, y0], [x1, y1]), S([x1, y1], [x0, y1]), S([x0, y1], [x0, y0]), ...dedupe(prims)];
    const V = [], hash = new Map(), cellKey = (i, j) => i + ',' + j;
    const vid = p => {
      const i = Math.floor(p[0] / 0.5), j = Math.floor(p[1] / 0.5);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const w of hash.get(cellKey(i + a, j + b)) || []) if (Math.abs(V[w][0] - p[0]) < VTOL && Math.abs(V[w][1] - p[1]) < VTOL) return w;
      V.push(p); const k = cellKey(i, j); (hash.get(k) || hash.set(k, []).get(k)).push(V.length - 1); return V.length - 1;
    };
    const inside = p => p[0] > x0 - 1e-6 && p[0] < x1 + 1e-6 && p[1] > y0 - 1e-6 && p[1] < y1 + 1e-6;
    const on = P.map(() => new Set());
    P.forEach((p, i) => {
      if (p.k === 's') { on[i].add(vid(p.a)); on[i].add(vid(p.b)); }
      else if (p.a0 !== undefined) {
        const s = [p.c[0] + p.r * Math.cos(p.a0), p.c[1] + p.r * Math.sin(p.a0)], e = [p.c[0] + p.r * Math.cos(p.a1), p.c[1] + p.r * Math.sin(p.a1)];
        if (inside(s)) on[i].add(vid(s)); if (inside(e)) on[i].add(vid(e));
      }
    });
    const boxes = P.map(primBox), order = P.map((_, i) => i).sort((a, b) => boxes[a][0] - boxes[b][0] || a - b);
    for (let a = 0; a < order.length; a++) for (let b = a + 1; b < order.length; b++) {
      const A = boxes[order[a]], Bx = boxes[order[b]];
      if (Bx[0] > A[2] + ETOL) break;
      if (A[1] > Bx[3] + ETOL || Bx[1] > A[3] + ETOL) continue;
      const i = Math.min(order[a], order[b]), j = Math.max(order[a], order[b]);
      for (const pt of intersect(P[i], P[j])) if (inside(pt)) { const w = vid(pt); on[i].add(w); on[j].add(w); }
    }
    const E = [], ekeys = new Map();
    const addEdge = (e, key) => { if (e.u === e.v && !e.arc) return; if (ekeys.has(key)) return; ekeys.set(key, E.length); E.push(e); };
    const ptOn = (p, t) => { const q = [p.c[0] + p.r * Math.cos(t), p.c[1] + p.r * Math.sin(t)]; return inside(q) ? vid(q) : -1; };
    P.forEach((p, i) => {
      let list = [...on[i]].map(v => ({ t: primParam(p, V[v]), v })).sort((a, b) => a.t - b.t).filter((x, k, arr) => !k || x.v !== arr[k - 1].v);
      if (p.k === 's') {
        for (let k = 0; k + 1 < list.length; k++) { const u = list[k].v, v = list[k + 1].v; if (u === v) continue;
          const m = [(V[u][0] + V[v][0]) / 2, (V[u][1] + V[v][1]) / 2]; if (inside(m)) addEdge({ u, v }, `s${Math.min(u, v)}-${Math.max(u, v)}`); }
        return;
      }
      const full = p.a0 === undefined, ck = `${p.c[0].toFixed(2)},${p.c[1].toFixed(2)},${p.r.toFixed(2)}`;
      const angOf = v => Math.atan2(V[v][1] - p.c[1], V[v][0] - p.c[0]);
      if (full) {
        if (list.length === 0) list = [{ t: 0, v: ptOn(p, 0) }, { t: Math.PI, v: ptOn(p, Math.PI) }].filter(x => x.v >= 0);
        else if (list.length === 1) { const t = (list[0].t + Math.PI) % TAU, v = ptOn(p, t); if (v >= 0) list.push({ t, v }); list.sort((a, b) => a.t - b.t); }
        if (list.length < 2) return;
      }
      const spans = [];
      for (let k = 0; k + 1 < list.length; k++) spans.push([list[k], list[k + 1], list[k + 1].t - list[k].t]);
      if (full) spans.push([list[list.length - 1], list[0], list[0].t + TAU - list[list.length - 1].t]);
      for (const [a, b, d] of spans) {
        if (d < 1e-9) continue;
        const t0 = angOf(a.v), mid = [p.c[0] + p.r * Math.cos(t0 + d / 2), p.c[1] + p.r * Math.sin(t0 + d / 2)];
        if (inside(mid)) addEdge({ u: a.v, v: b.v, arc: { c: p.c, r: p.r, t0, d } }, `c${ck}:${Math.min(a.v, b.v)}-${Math.max(a.v, b.v)}:${mid[0].toFixed(1)},${mid[1].toFixed(1)}`);
      }
    });
    // half-edges: 2e = u->v, 2e+1 = v->u
    const HE = [];
    E.forEach((e, ei) => {
      for (const back of [false, true]) {
        const from = back ? e.v : e.u, to = back ? e.u : e.v; let ang, bend = 0;
        if (!e.arc) ang = Math.atan2(V[to][1] - V[from][1], V[to][0] - V[from][0]);
        else {
          const { c, r, d } = e.arc, p = V[from], dir = back ? -Math.sign(d) : Math.sign(d), t = Math.atan2(p[1] - c[1], p[0] - c[0]);
          const step = Math.min(0.5, Math.abs(d) * r / 4) / r, q = [c[0] + r * Math.cos(t + dir * step), c[1] + r * Math.sin(t + dir * step)];
          ang = Math.atan2(q[1] - p[1], q[0] - p[0]);
          const tx = -Math.sin(t) * dir, ty = Math.cos(t) * dir; bend = (tx * (c[1] - p[1]) - ty * (c[0] - p[0])) / (r * r);
        }
        ang = ((ang % TAU) + TAU) % TAU; if (ang > TAU - 1e-9) ang = 0;
        HE.push({ e: ei, back, from, to, ang, bend });
      }
    });
    const out = V.map(() => []);
    HE.forEach((h, i) => out[h.from].push(i));
    for (const l of out) l.sort((a, b) => Math.abs(HE[a].ang - HE[b].ang) < 1e-7 ? HE[a].bend - HE[b].bend : HE[a].ang - HE[b].ang);
    const pos = new Int32Array(HE.length); for (const l of out) l.forEach((h, i) => (pos[h] = i));
    const next = new Int32Array(HE.length);
    for (let h = 0; h < HE.length; h++) { const tw = h ^ 1, l = out[HE[tw].from]; next[h] = l[(pos[tw] - 1 + l.length) % l.length]; }
    const faceOf = new Int32Array(HE.length).fill(-1), loops = [];
    for (let h = 0; h < HE.length; h++) {
      if (faceOf[h] >= 0) continue; const loop = []; let g = h, guard = 0;
      while (faceOf[g] < 0 && guard++ < HE.length + 2) { faceOf[g] = loops.length; loop.push(g); g = next[g]; }
      loops.push(loop);
    }
    const pieceOf = h => { const he = HE[h], e = E[he.e]; return { a: V[he.from], b: V[he.to], arc: e.arc ? { c: e.arc.c, r: e.arc.r, d: he.back ? -e.arc.d : e.arc.d } : null }; };
    const loopArea = loop => { let s = 0; for (const h of loop) { const p = pieceOf(h); s += (p.a[0] * p.b[1] - p.b[0] * p.a[1]) / 2; if (p.arc) s += p.arc.r * p.arc.r / 2 * (p.arc.d - Math.sin(p.arc.d)); } return s; };
    const cells = [], cellOfLoop = new Int32Array(loops.length).fill(-1);
    loops.forEach((loop, li) => {
      const a = loopArea(loop); if (a <= 0.05) return;
      const pieces = loop.map(pieceOf); cellOfLoop[li] = cells.length;
      cells.push(makeCell([pieces], a));
    });
    // holes (inner boundaries) join the cell that contains them
    loops.forEach((loop, li) => {
      if (cellOfLoop[li] >= 0 || !loop.length) return; const a = loopArea(loop); if (a > 0.05 || (Math.abs(a) < 0.05 && a > 0)) return;
      const p = pieceOf(loop[0]); let m, tdir;
      if (p.arc) { const t0 = Math.atan2(p.a[1] - p.arc.c[1], p.a[0] - p.arc.c[0]), tm = t0 + p.arc.d / 2; m = [p.arc.c[0] + p.arc.r * Math.cos(tm), p.arc.c[1] + p.arc.r * Math.sin(tm)]; const sg = Math.sign(p.arc.d); tdir = [-Math.sin(tm) * sg, Math.cos(tm) * sg]; }
      else { m = [(p.a[0] + p.b[0]) / 2, (p.a[1] + p.b[1]) / 2]; const l = Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1]) || 1; tdir = [(p.b[0] - p.a[0]) / l, (p.b[1] - p.a[1]) / l]; }
      const q = [m[0] - tdir[1] * 0.002, m[1] + tdir[0] * 0.002];
      let best = -1, bestA = Infinity;
      cells.forEach((c, ci) => { if (c.area >= bestA || q[0] < c.box[0] || q[0] > c.box[2] || q[1] < c.box[1] || q[1] > c.box[3]) return; if (cellContains(c, q)) { best = ci; bestA = c.area; } });
      if (best < 0) return;
      const c = cells[best]; c.loops.push(loop.map(pieceOf)); c.area += a; finishCell(c);
    });
    const lines = E.map(e => `M${fmt(V[e.u])}${pieceCmd({ a: V[e.u], b: V[e.v], arc: e.arc ? { c: e.arc.c, r: e.arc.r, d: e.arc.d } : null })}`).join('');
    const index = buildIndex(cells, box);
    return { cells, lines, box, index, verts: V };
  }

  /* ---------- cells ---------- */
  const fmt = p => `${+p[0].toFixed(3)} ${+p[1].toFixed(3)}`;
  function pieceCmd(p) {
    if (!p.arc) return `L${fmt(p.b)}`;
    const r = +p.arc.r.toFixed(3); return `A${r} ${r} 0 ${Math.abs(p.arc.d) > Math.PI ? 1 : 0} ${p.arc.d > 0 ? 1 : 0} ${fmt(p.b)}`;
  }
  const loopsPath = loops => loops.map(l => l.length ? `M${fmt(l[0].a)}${l.map(pieceCmd).join('')}Z` : '').join('');
  function samplePiece(p, out) {
    if (!p.arc) { out.push(p.b); return; }
    const { c, r, d } = p.arc, t0 = Math.atan2(p.a[1] - c[1], p.a[0] - c[0]), n = Math.max(2, Math.ceil(Math.abs(d) / (Math.PI / 24)));
    for (let i = 1; i <= n; i++) { const t = t0 + d * i / n; out.push([c[0] + r * Math.cos(t), c[1] + r * Math.sin(t)]); }
  }
  const loopPoly = l => { const pts = l.length ? [l[0].a] : []; l.forEach(p => samplePiece(p, pts)); return pts; };
  function makeCell(loops, area) { const c = { loops, area }; finishCell(c); return c; }
  function finishCell(c) {
    c.polys = c.loops.map(loopPoly);
    const b = [Infinity, Infinity, -Infinity, -Infinity];
    for (const p of c.polys[0]) { b[0] = Math.min(b[0], p[0]); b[1] = Math.min(b[1], p[1]); b[2] = Math.max(b[2], p[0]); b[3] = Math.max(b[3], p[1]); }
    c.box = b; c.d = loopsPath(c.loops);
    // centroid of the outer polygon -> stable key
    let A = 0, cx = 0, cy = 0; const pl = c.polys[0];
    for (let i = 0; i < pl.length; i++) { const p = pl[i], q = pl[(i + 1) % pl.length], k = p[0] * q[1] - q[0] * p[1]; A += k; cx += (p[0] + q[0]) * k; cy += (p[1] + q[1]) * k; }
    c.centroid = Math.abs(A) > 1e-9 ? [cx / (3 * A), cy / (3 * A)] : [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
    c.key = `${c.centroid[0].toFixed(1)},${c.centroid[1].toFixed(1)},${Math.round(c.area)}`;
    c.inner = interiorPoint(c);
  }
  function pointInPoly(pl, q) {
    let inside = false;
    for (let i = 0, j = pl.length - 1; i < pl.length; j = i++) {
      const a = pl[i], b = pl[j];
      if ((a[1] > q[1]) !== (b[1] > q[1]) && q[0] < (b[0] - a[0]) * (q[1] - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
    }
    return inside;
  }
  const cellContains = (c, q) => { let n = 0; for (const pl of c.polys) if (pointInPoly(pl, q)) n++; return n % 2 === 1; };
  function interiorPoint(c) {
    if (cellContains(c, c.centroid)) return c.centroid;
    // scan a horizontal line through the middle and take the widest inside run
    const [x0, y0, x1, y1] = c.box;
    for (const f of [0.5, 0.35, 0.65, 0.2, 0.8]) {
      const y = y0 + (y1 - y0) * f, xs = [];
      for (const pl of c.polys) for (let i = 0, j = pl.length - 1; i < pl.length; j = i++) { const a = pl[i], b = pl[j]; if ((a[1] > y) !== (b[1] > y)) xs.push((b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]); }
      xs.sort((a, b) => a - b); let best = null, bw = 0;
      for (let i = 0; i + 1 < xs.length; i += 2) if (xs[i + 1] - xs[i] > bw) { bw = xs[i + 1] - xs[i]; best = [(xs[i] + xs[i + 1]) / 2, y]; }
      if (best) return best;
    }
    return c.centroid;
  }
  function buildIndex(cells, box) {
    const size = 125, ix = v => Math.floor((v - box[0]) / size), iy = v => Math.floor((v - box[1]) / size), map = new Map();
    cells.forEach((c, i) => { for (let a = ix(c.box[0]); a <= ix(c.box[2]); a++) for (let b = iy(c.box[1]); b <= iy(c.box[3]); b++) { const k = a + ',' + b; (map.get(k) || map.set(k, []).get(k)).push(i); } });
    return { find(q) { const l = map.get(ix(q[0]) + ',' + iy(q[1])) || []; let best = -1, ba = Infinity;
      for (const i of l) { const c = cells[i]; if (c.area >= ba || q[0] < c.box[0] || q[0] > c.box[2] || q[1] < c.box[1] || q[1] > c.box[3]) continue; if (cellContains(c, q)) { best = i; ba = c.area; } }
      return best; } };
  }

  /* ---------- joining filled cells into shapes ---------- */
  const pk = p => `${p[0].toFixed(2)},${p[1].toFixed(2)}`;
  const arcKey = a => a ? `${a.c[0].toFixed(1)},${a.c[1].toFixed(1)},${a.r.toFixed(1)}` : '';
  function unionLoops(pieceLoops) {
    const all = [];
    pieceLoops.forEach(l => l.forEach(p => all.push(p)));
    const fwd = new Map();
    all.forEach((p, i) => { const k = pk(p.a) + '>' + pk(p.b) + '|' + arcKey(p.arc); (fwd.get(k) || fwd.set(k, []).get(k)).push(i); });
    const dead = new Uint8Array(all.length);
    all.forEach((p, i) => {
      if (dead[i]) return; const rk = pk(p.b) + '>' + pk(p.a) + '|' + arcKey(p.arc), l = fwd.get(rk);
      if (!l) return; const j = l.find(x => !dead[x] && x !== i); if (j === undefined) return; dead[i] = dead[j] = 1;
    });
    const byStart = new Map();
    all.forEach((p, i) => { if (dead[i]) return; const k = pk(p.a); (byStart.get(k) || byStart.set(k, []).get(k)).push(i); });
    const used = new Uint8Array(all.length), loops = [];
    all.forEach((p, i) => {
      if (dead[i] || used[i]) return; const loop = []; let j = i, guard = 0;
      while (j !== undefined && !used[j] && guard++ < all.length + 2) {
        used[j] = 1; loop.push(all[j]);
        const cand = (byStart.get(pk(all[j].b)) || []).filter(x => !used[x]);
        j = cand.length ? cand[0] : undefined;
      }
      if (loop.length) loops.push(simplify(loop));
    });
    return loops;
  }
  function simplify(loop) {
    const out = [];
    for (const p of loop) {
      const last = out[out.length - 1];
      if (last && !last.arc && !p.arc) {
        const ux = last.b[0] - last.a[0], uy = last.b[1] - last.a[1], vx = p.b[0] - p.a[0], vy = p.b[1] - p.a[1];
        const cr = ux * vy - uy * vx, dot = ux * vx + uy * vy;
        if (Math.abs(cr) < 1e-6 * Math.hypot(ux, uy) * Math.hypot(vx, vy) && dot > 0) { out[out.length - 1] = { a: last.a, b: p.b, arc: null }; continue; }
      }
      out.push(p);
    }
    if (out.length > 2) { const f = out[0], l = out[out.length - 1];
      if (!f.arc && !l.arc) { const ux = l.b[0] - l.a[0], uy = l.b[1] - l.a[1], vx = f.b[0] - f.a[0], vy = f.b[1] - f.a[1];
        if (Math.abs(ux * vy - uy * vx) < 1e-6 * Math.hypot(ux, uy) * Math.hypot(vx, vy) && ux * vx + uy * vy > 0) { out[0] = { a: l.a, b: f.b, arc: null }; out.pop(); } } }
    return out;
  }
  const signedArea = loop => { let s = 0; for (const p of loop) { s += (p.a[0] * p.b[1] - p.b[0] * p.a[1]) / 2; if (p.arc) s += p.arc.r * p.arc.r / 2 * (p.arc.d - Math.sin(p.arc.d)); } return s; };
  // path for joined loops, with optional rounded corners where two straight edges meet
  function roundedPath(loops, radius, inner) {
    if (!radius) return loopsPath(loops);
    return loops.map(loop => {
      if (!loop.length) return '';
      const sgn = Math.sign(signedArea(loop)) || 1, n = loop.length, cut = new Array(n).fill(null);
      for (let i = 0; i < n; i++) {
        const A = loop[i], Bp = loop[(i + 1) % n]; if (A.arc || Bp.arc) continue;
        const ux = A.b[0] - A.a[0], uy = A.b[1] - A.a[1], vx = Bp.b[0] - Bp.a[0], vy = Bp.b[1] - Bp.a[1], la = Math.hypot(ux, uy), lb = Math.hypot(vx, vy);
        if (la < 1e-6 || lb < 1e-6) continue;
        const cr = (ux * vy - uy * vx) / (la * lb); if (Math.abs(cr) < 1e-4) continue;
        const convex = Math.sign(cr) === sgn; if (!convex && !inner) continue;
        const cos = -(ux * vx + uy * vy) / (la * lb), theta = Math.acos(Math.max(-1, Math.min(1, cos)));
        const tanHalf = Math.tan(theta / 2); if (tanHalf < 1e-6) continue;
        let t = radius / tanHalf; t = Math.min(t, la / 2, lb / 2);
        const r = t * tanHalf, P = A.b;
        cut[i] = { p0: [P[0] - ux / la * t, P[1] - uy / la * t], p1: [P[0] + vx / lb * t, P[1] + vy / lb * t], r, sweep: cr > 0 ? 1 : 0 };
      }
      let d = '';
      const startOf = i => cut[(i - 1 + n) % n] ? cut[(i - 1 + n) % n].p1 : loop[i].a;
      d += `M${fmt(startOf(0))}`;
      for (let i = 0; i < n; i++) {
        const p = loop[i], c = cut[i];
        if (p.arc) d += pieceCmd(p);
        else d += `L${fmt(c ? c.p0 : p.b)}`;
        if (c) d += `A${+c.r.toFixed(3)} ${+c.r.toFixed(3)} 0 0 ${c.sweep} ${fmt(c.p1)}`;
      }
      return d + 'Z';
    }).join('');
  }
  function loopsBox(loops) {
    const b = [Infinity, Infinity, -Infinity, -Infinity];
    for (const l of loops) for (const p of loopPoly(l)) { b[0] = Math.min(b[0], p[0]); b[1] = Math.min(b[1], p[1]); b[2] = Math.max(b[2], p[0]); b[3] = Math.max(b[3], p[1]); }
    return b;
  }
  function transformPieces(loops, f, mirror) {
    // f maps points; arcs keep radius; mirror flips sweep direction
    return loops.map(l => {
      const m = l.map(p => ({ a: f(p.a), b: f(p.b), arc: p.arc ? { c: f(p.arc.c), r: p.arc.r, d: mirror ? -p.arc.d : p.arc.d } : null }));
      if (!mirror) return m;
      return m.reverse().map(p => ({ a: p.b, b: p.a, arc: p.arc ? { c: p.arc.c, r: p.arc.r, d: -p.arc.d } : null }));
    });
  }

  root.LG = { N, H, GRIDS, ONCE, RAYS, gridById, layerPrims, displayPrims, shapePrims, shapePath, shapeCorners, primsPath, arrange, areaOf,
    unionLoops, roundedPath, loopsPath, loopsBox, signedArea, transformPieces, cellContains, loopPoly, pointInPoly };
})(typeof window !== 'undefined' ? window : globalThis);
