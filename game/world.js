"use strict";

/* Sundown County world model.
   Pure data + geometry: no DOM, so the simulation can run in Node tests.
   Coordinates: world units. A block is B units square; road lines sit on block boundaries. */
const World = (() => {
  // the county's layout comes from mapdata.js (loaded before this file)
  const MD = typeof MapData !== "undefined" ? MapData : require("./mapdata.js");
  const B = 320, cols = MD.size.cols, rows = MD.size.rows;
  const width = B * cols, height = B * rows;
  const SIDEWALK = 16, HW = [0, 30, 46, 54];
  const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const mod = (a, n) => ((a % n) + n) % n;
  function hash(x, y, k = 0) {
    let n = Math.imul(x + 123, 374761393) + Math.imul(y + 91, 668265263) + Math.imul(k, 69069);
    n = Math.imul(n ^ n >>> 13, 1274126177);
    return ((n ^ n >>> 16) >>> 0) / 4294967296;
  }
  const pick = (arr, r) => arr[Math.min(arr.length - 1, Math.floor(r * arr.length))];
  // point in polygon (even-odd), points in blocks
  function inPoly(poly, x, y) {
    let inside = false;
    for (let a = 0, b = poly.length - 1; a < poly.length; b = a++) {
      const [xa, ya] = poly[a], [xb, yb] = poly[b];
      if ((ya > y) !== (yb > y) && x < (xb - xa) * (y - ya) / (yb - ya) + xa) inside = !inside;
    }
    return inside;
  }
  const bbox = poly => ({ x0: Math.min(...poly.map(p => p[0])), y0: Math.min(...poly.map(p => p[1])), x1: Math.max(...poly.map(p => p[0])), y1: Math.max(...poly.map(p => p[1])) });
  // piecewise-linear lookup in a list of [t, v] pairs sorted by t
  function lerpTable(tab, t) {
    if (t <= tab[0][0]) return tab[0][1];
    for (let k = 1; k < tab.length; k++) if (t <= tab[k][0]) { const [t0, v0] = tab[k - 1], [t1, v1] = tab[k]; return v0 + (v1 - v0) * (t - t0) / (t1 - t0); }
    return tab[tab.length - 1][1];
  }

  // ---------------------------------------------------------------- regions
  const CITY = { ...MD.palmCity }; // bounding box; the real outline is cityShape()
  // Palm City's outline: a lumpy blob that spreads along the coast in the south
  function cityShape(i, j) {
    if (i < CITY.x0 || i >= CITY.x1 || j < CITY.y0 || j >= CITY.y1) return false;
    const x = i + .5 - 128, y = j + .5 - 102, a = Math.atan2(y, x);
    const R = 1 + .12 * Math.sin(2 * a + .8) + .09 * Math.sin(3 * a + 2.3) + .06 * Math.sin(5 * a + 1.1) + .035 * Math.sin(8 * a + .3) + .02 * Math.sin(13 * a + 2);
    if (Math.hypot(x / 55, y / 58) < R) return true;
    if (j >= 136) { const w = 52 + 7 * Math.sin(j * .21) + 5 * Math.sin(j * .07 + 1); return Math.abs(i + .5 - 127 - 4 * Math.sin(j * .13)) < w; }
    return false;
  }
  const cityMemo = new Int8Array(cols * rows).fill(-1);
  const inCity = (i, j) => { if (i < 0 || j < 0 || i >= cols || j >= rows) return false; const k = j * cols + i; if (cityMemo[k] < 0) cityMemo[k] = cityShape(i, j) ? 1 : 0; return cityMemo[k] === 1; };
  const TOWNS = MD.towns.map(t => ({ ...t }));
  const AIRPORT = { ...MD.airport };
  const inRect = (r, i, j) => i >= r.x0 && i < r.x1 && j >= r.y0 && j < r.y1;
  const townAt = (i, j) => TOWNS.find(t => inRect(t, i, j));

  // ---------------------------------------------------------------- water
  const RV = MD.river, WAVE = MD.coast.wave, SHIFT = MD.coast.shift;
  const riverX = y => B * (RV.x + RV.a1 * Math.sin(y / B * RV.f1) + RV.a2 * Math.sin(y / B * RV.f2 + RV.p2));
  const RIVER = RV.halfWidth;
  const shiftFrom = SHIFT.find(s => s[1]) ? SHIFT[SHIFT.findIndex(s => s[1]) - 1][0] * B : Infinity; // the shore is unshifted west of here
  const coastY = x => {
    const y = B * (WAVE.base + WAVE.a1 * Math.sin(x / B * WAVE.f1) + WAVE.a2 * Math.sin(x / B * WAVE.f2 + WAVE.p2));
    return x <= shiftFrom ? y : y + B * lerpTable(SHIFT, x / B);
  };
  const LAKE = { x: MD.lake.x * B, y: MD.lake.y * B, r: MD.lake.r * B };
  const PIERS = MD.piers.map(p => ({ x0: p.x0 * B, x1: p.x1 * B, y0: p.y0 * B, y1: p.y1 * B }));
  const WALKS = (MD.marina && MD.marina.landmarks || []).filter(l => l.kind === "walkway").map(l => {
    const o = MD.marina.origin, x1 = (l.from[0] + o[0]) * B, y1 = (l.from[1] + o[1]) * B, x2 = (l.to[0] + o[0]) * B, y2 = (l.to[1] + o[1]) * B, hw = l.width * B / 2;
    return { ...l, x1, y1, x2, y2, hw, box: { x0: Math.min(x1, x2) - hw, x1: Math.max(x1, x2) + hw, y0: Math.min(y1, y2) - hw, y1: Math.max(y1, y2) + hw } };
  });
  const onWalk = (x, y) => WALKS.some(w => { if (x < w.box.x0 || x > w.box.x1 || y < w.box.y0 || y > w.box.y1) return false; const dx = w.x2 - w.x1, dy = w.y2 - w.y1, t = Math.max(0, Math.min(1, ((x - w.x1) * dx + (y - w.y1) * dy) / (dx * dx + dy * dy))); return Math.hypot(x - w.x1 - dx * t, y - w.y1 - dy * t) < w.hw; });
  const onPier = (x, y) => PIERS.some(p => x > p.x0 && x < p.x1 && y > p.y0 && y < p.y1) || onWalk(x, y);
  const lakeR = a => LAKE.r * (1 + .12 * Math.sin(a * 3) + .07 * Math.sin(a * 5 + 1));
  function inLake(x, y) {
    const dx = x - LAKE.x, dy = y - LAKE.y, d = Math.hypot(dx, dy);
    return d < LAKE.r * 1.2 && d < lakeR(Math.atan2(dy, dx));
  }
  const inRiver = (x, y) => Math.abs(x - riverX(y)) < RIVER + 14 * Math.sin(y * .004);
  const ocean = (x, y) => y > coastY(x) && !onPier(x, y);
  // straits, channels and other water drawn as polygons in the map file
  const toCounty = (w, o) => w.kind === "channel" ? { ...w, path: w.path.map(([x, y]) => [x + o[0], y + o[1]]) } : { ...w, poly: w.poly.map(([x, y]) => [x + o[0], y + o[1]]) };
  const WATERS = [...MD.water, ...(MD.eastSea ? [MD.eastSea] : []), ...(MD.marina ? MD.marina.water.map(w => toCounty(w, MD.marina.origin)) : [])].map(w => {
    if (w.kind !== "channel") return { ...w, box: bbox(w.poly) };
    // a channel (a river): a smoothed centre line and a half width
    const c = w.path, pts = [];
    for (let k = 0; k + 1 < c.length; k++) { const p0 = c[Math.max(0, k - 1)], p1 = c[k], p2 = c[k + 1], p3 = c[Math.min(c.length - 1, k + 2)]; for (let s = 0; s < 6; s++) { const t = s / 6, t2 = t * t, t3 = t2 * t, f = (a, b, cc, d) => .5 * (2 * b + (-a + cc) * t + (2 * a - 5 * b + 4 * cc - d) * t2 + (-a + 3 * b - 3 * cc + d) * t3); pts.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]); } }
    pts.push(c[c.length - 1]);
    const box = bbox(pts);
    return { ...w, pts, box: { x0: box.x0 - w.halfWidth, x1: box.x1 + w.halfWidth, y0: box.y0 - w.halfWidth, y1: box.y1 + w.halfWidth } };
  });
  const inChannel = (w, xb, yb) => { const p = w.pts, hw = w.halfWidth * (1 + .08 * Math.sin(xb * 1.7 + yb)); for (let k = 1; k < p.length; k++) { const [x1, y1] = p[k - 1], [x2, y2] = p[k]; if (Math.min(x1, x2) - hw > xb || Math.max(x1, x2) + hw < xb || Math.min(y1, y2) - hw > yb || Math.max(y1, y2) + hw < yb) continue; const dx = x2 - x1, dy = y2 - y1, t = Math.max(0, Math.min(1, ((xb - x1) * dx + (yb - y1) * dy) / (dx * dx + dy * dy || 1))); if (Math.hypot(xb - x1 - dx * t, yb - y1 - dy * t) < hw) return true; } return false; };
  const waterBodyAt = (x, y) => { const xb = x / B, yb = y / B; for (const w of WATERS) if (xb > w.box.x0 && xb < w.box.x1 && yb > w.box.y0 && yb < w.box.y1 && (w.kind === "channel" ? inChannel(w, xb, yb) : inPoly(w.poly, xb, yb))) return w; return null; };
  const nearWaterBody = (i, j) => WATERS.some(w => i >= w.box.x0 - 1.5 && i <= w.box.x1 + .5 && j >= w.box.y0 - 1.5 && j <= w.box.y1 + .5);
  // Tannery Works: an industrial estate whose streets run on a tilted grid, with a straight canal
  const TILT = { x0: 150, y0: 96, x1: 174, y1: 120, th: .6, su: 3.4, sv: 2.5 };
  const CANAL = (() => {
    const U = [Math.cos(TILT.th), Math.sin(TILT.th)], V = [-Math.sin(TILT.th), Math.cos(TILT.th)], off = 3.5 * TILT.sv;
    const c0 = [(TILT.x0 + TILT.x1) / 2 + V[0] * off, (TILT.y0 + TILT.y1) / 2 + V[1] * off];
    let t0 = -1e9, t1 = 1e9;
    for (const [p, d, lo, hi] of [[c0[0], U[0], TILT.x0 + .9, TILT.x1 - .9], [c0[1], U[1], TILT.y0 + .9, TILT.y1 - .9]]) {
      const a = (lo - p) / d, b = (hi - p) / d; t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b));
    }
    return { x1: (c0[0] + U[0] * t0) * B, y1: (c0[1] + U[1] * t0) * B, x2: (c0[0] + U[0] * t1) * B, y2: (c0[1] + U[1] * t1) * B, hw: 96 };
  })();
  function canalDist(x, y) {
    const c = CANAL, dx = c.x2 - c.x1, dy = c.y2 - c.y1, t = Math.max(0, Math.min(1, ((x - c.x1) * dx + (y - c.y1) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(x - c.x1 - dx * t, y - c.y1 - dy * t);
  }
  const inCanal = (x, y) => x > TILT.x0 * B && x < TILT.x1 * B && y > TILT.y0 * B && y < TILT.y1 * B && canalDist(x, y) < CANAL.hw;
  const nearCanal = (i, j) => i >= TILT.x0 - 1 && i <= TILT.x1 && j >= TILT.y0 - 1 && j <= TILT.y1 && canalDist((i + .5) * B, (j + .5) * B) < CANAL.hw + B;
  function water(x, y) {
    if (onPier(x, y)) return false;
    return y > coastY(x) || inRiver(x, y) || inLake(x, y) || inCanal(x, y) || !!waterBodyAt(x, y);
  }

  // ---------------------------------------------------------------- terrain regions from the map file
  const TERRAIN = MD.regions.map(r => {
    const t = { ...r };
    if (r.kind === "ridge") {
      const byY = r.spine.map(([x, yy]) => [yy, x]);
      t.spineX = y => lerpTable(byY, y);
      t.westW = y => r.west + 2.6 * Math.sin(y * .13) + 1.5 * Math.sin(y * .31 + 1); // the foothills wander
      t.southAt = x => r.south + 3 * Math.sin(x * .45) + 1.2 * Math.sin(x * .8 + 1); // a ragged end where the range meets the coast
      t.box = { x0: Math.min(...r.spine.map(p => p[0])) - r.west - 5, x1: Math.max(...r.spine.map(p => p[0])) + r.east, y0: r.spine[0][1], y1: r.south + 5 };
    } else t.box = bbox(r.poly);
    return t;
  });
  function terrainIn(t, xb, yb) {
    if (xb < t.box.x0 || xb > t.box.x1 || yb < t.box.y0 || yb > t.box.y1) return false;
    if (t.kind === "poly") return inPoly(t.poly, xb, yb);
    const sx = t.spineX(yb);
    return yb < t.southAt(xb) && xb > sx - t.westW(yb) && xb < sx + t.east;
  }
  const terrainAt = (xb, yb) => { for (let k = TERRAIN.length - 1; k >= 0; k--) if (terrainIn(TERRAIN[k], xb, yb)) return TERRAIN[k]; return null; };
  // ground height, 0..1: high along a ridge's spine, broken up into peaks and saddles, nothing elsewhere
  function elev(x, y) {
    const xb = x / B, yb = y / B, t = terrainAt(xb, yb);
    return t && t.kind === "ridge" ? elevIn(t, xb, yb) : 0;
  }
  function elevIn(t, xb, yb) {
    const sx = t.spineX(yb), d = xb < sx ? (sx - xb) / t.westW(yb) : (xb - sx) / t.east;
    return ridgeHeight(t, xb, yb, d, t.southAt(xb));
  }
  function ridgeHeight(t, xb, yb, d, south) {
    // broad massifs, sharp ridgelines between them, and small knolls
    // (each layer is turned to a different angle so the lattice doesn't show)
    const n = .5 * vnoise(xb * .94 - yb * .34, xb * .34 + yb * .94, 7, 41) + .38 * (1 - Math.abs(2 * vnoise(xb * .6 + yb * .8, -xb * .8 + yb * .6, 3.2, 42) - 1)) + .12 * vnoise(xb * .71 - yb * .71, xb * .71 + yb * .71, 1.2, 43);
    const taper = clamp((south - yb) / t.taper, 0, 1);
    return clamp((1 - d * d) * (n * 1.35 - .08) * taper, 0, 1);
  }
  // heights on a grid (n × n samples, `g` apart, starting at x0, y0): the same as elev() at each point,
  // but works out the per-row and per-column parts once, for drawing the relief quickly
  function elevGrid(x0, y0, g, nx, ny) {
    const out = new Float32Array(nx * ny);
    TERRAIN.forEach((t, k) => {
      if (t.kind !== "ridge") return;
      const later = TERRAIN.slice(k + 1), xs = new Float64Array(nx), south = new Float64Array(nx);
      for (let a = 0; a < nx; a++) { xs[a] = (x0 + a * g) / B; south[a] = t.southAt(xs[a]); }
      for (let b = 0; b < ny; b++) {
        const yb = (y0 + b * g) / B;
        if (yb < t.box.y0 || yb > t.box.y1) continue;
        const sx = t.spineX(yb), ww = t.westW(yb), lo = sx - ww, hi = sx + t.east;
        for (let a = 0; a < nx; a++) {
          const xb = xs[a];
          if (xb <= lo || xb >= hi || yb >= south[a] || later.some(o => terrainIn(o, xb, yb))) continue;
          const d = xb < sx ? (sx - xb) / ww : (xb - sx) / t.east;
          out[b * nx + a] = ridgeHeight(t, xb, yb, d, south[a]);
        }
      }
    });
    return out;
  }
  function vnoise(x, y, size, k) { // smooth value noise on a lattice `size` blocks wide, 0..1
    const fx = x / size, fy = y / size, ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy;
    const u = tx * tx * (3 - 2 * tx), v = ty * ty * (3 - 2 * ty);
    return (hash(ix, iy, k) * (1 - u) + hash(ix + 1, iy, k) * u) * (1 - v) + (hash(ix, iy + 1, k) * (1 - u) + hash(ix + 1, iy + 1, k) * u) * v;
  }

  const MC = MD.marina, MO = MC ? MC.origin : [0, 0];
  const mcW = ([x, y]) => [MO[0] + x, MO[1] + y]; // city-local blocks → county blocks
  const MSHAPE = MC ? MC.shape.map(mcW) : [], MBOX = MC ? bbox(MSHAPE) : null;
  const MDIST = MC ? MC.districts.map(d => ({ ...d, poly: d.poly.map(mcW), box: bbox(d.poly.map(mcW)) })) : [];
  // which district a point belongs to: the one it's in, or failing that the nearest (so the whole city is covered)
  const edgeDist = (poly, x, y) => { let best = Infinity; for (let a = 0, b = poly.length - 1; a < poly.length; b = a++) { const [x1, y1] = poly[b], [x2, y2] = poly[a], dx = x2 - x1, dy = y2 - y1, t = clamp(((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy || 1), 0, 1); best = Math.min(best, Math.hypot(x - x1 - dx * t, y - y1 - dy * t)); } return best; };
  function mDistrictAt(x, y) { // county blocks
    for (const d of MDIST) if (x > d.box.x0 && x < d.box.x1 && y > d.box.y0 && y < d.box.y1 && inPoly(d.poly, x, y)) return d;
    let best = null, bd = Infinity;
    for (const d of MDIST) { const e = edgeDist(d.poly, x, y); if (e < bd) { bd = e; best = d; } }
    return best;
  }
  // a place that `face`s a main road sits beside it (nearest `near`), squared up, with its front to the street
  function faceRoad(l) {
    const road = MC.roads.filter(r => r.name === l.face).map(r => r.line.filter(q => typeof q !== "string"));
    let best = null;
    for (const line of road) for (let k = 1; k < line.length; k++) {
      const [x1, y1] = line[k - 1], [x2, y2] = line[k], dx = x2 - x1, dy = y2 - y1, l2 = dx * dx + dy * dy || 1, t = clamp(((l.near[0] - x1) * dx + (l.near[1] - y1) * dy) / l2, 0, 1);
      const px = x1 + dx * t, py = y1 + dy * t, d = Math.hypot(l.near[0] - px, l.near[1] - py);
      if (!best || d < best.d) best = { d, px, py, ux: dx / Math.sqrt(l2), uy: dy / Math.sqrt(l2) };
    }
    if (!best) return;
    let nx = -best.uy, ny = best.ux;
    if ((l.near[0] - best.px) * nx + (l.near[1] - best.py) * ny < 0) { nx = -nx; ny = -ny; }
    const off = (HW[2] + SIDEWALK) / B + .22 + l.size[1] / 2;
    l.at = [best.px + nx * off, best.py + ny * off];
    l.rot = Math.atan2(nx, -ny) * 180 / Math.PI;
  }
  if (MC) for (const l of MC.landmarks || []) if (l.face) faceRoad(l);
  const LMK = (MC && MC.landmarks || []).filter(l => l.kind !== "walkway").map(l => { const [x, y] = mcW(l.at), th = (l.rot || 0) * Math.PI / 180; return { ...l, cx: x, cy: y, w: l.size[0], h: l.size[1], th, cs: Math.cos(th), sn: Math.sin(th) }; });
  const landmarkAt = (x, y, m = 0) => LMK.find(l => { const dx = x - l.cx, dy = y - l.cy; return Math.abs(dx * l.cs + dy * l.sn) < l.w / 2 + m && Math.abs(-dx * l.sn + dy * l.cs) < l.h / 2 + m; }) || null; // blocks
  const inMarina = (x, y) => !!MC && x > MBOX.x0 && x < MBOX.x1 && y > MBOX.y0 && y < MBOX.y1 && inPoly(MSHAPE, x, y);
  // half-block raster over the city: district, and whether a street may run there
  const RAS = 2, RX0 = MBOX ? Math.floor(MBOX.x0) - 2 : 0, RY0 = MBOX ? Math.floor(MBOX.y0) - 2 : 0;
  const RW = MBOX ? Math.ceil((MBOX.x1 - RX0 + 2) * RAS) : 0, RH = MBOX ? Math.ceil((MBOX.y1 - RY0 + 2) * RAS) : 0;
  const rDist = new Int8Array(RW * RH).fill(-1);
  const rIdx = (x, y) => { const a = Math.floor((x - RX0) * RAS), b = Math.floor((y - RY0) * RAS); return a >= 0 && b >= 0 && a < RW && b < RH ? b * RW + a : -1; };
  const rIn = new Uint8Array(RW * RH);
  if (MC) {
    for (let b = 0; b < RH; b++) for (let a = 0; a < RW; a++) if (inMarina(RX0 + (a + .5) / RAS, RY0 + (b + .5) / RAS)) rIn[b * RW + a] = 1;
    MDIST.forEach((d, n) => {
      for (let b = Math.max(0, Math.floor((d.box.y0 - RY0) * RAS)); b < Math.min(RH, Math.ceil((d.box.y1 - RY0) * RAS)); b++)
        for (let a = Math.max(0, Math.floor((d.box.x0 - RX0) * RAS)); a < Math.min(RW, Math.ceil((d.box.x1 - RX0) * RAS)); a++) {
          const k = b * RW + a;
          if (rIn[k] && rDist[k] < 0 && inPoly(d.poly, RX0 + (a + .5) / RAS, RY0 + (b + .5) / RAS)) rDist[k] = n;
        }
    });
    let front = []; for (let k = 0; k < RW * RH; k++) if (rDist[k] >= 0) front.push(k);
    while (front.length) { // the gaps between districts go to whichever district reaches them first
      const next = [];
      for (const k of front) for (const m of [k - 1, k + 1, k - RW, k + RW]) if (m >= 0 && m < RW * RH && rIn[m] && rDist[m] < 0 && Math.abs((m % RW) - (k % RW)) <= 1) { rDist[m] = rDist[k]; next.push(m); }
      front = next;
    }
  }
  const marinaDistrict = (x, y) => { const k = rIdx(x, y); return k >= 0 && rDist[k] >= 0 ? MDIST[rDist[k]] : null; };

  const wild = (i, j) => i + j * .55 + 7 * Math.sin(j * .09) + 5 * Math.sin(i * .07 + 1) < 150 ? "forest" : "desert";
  const deepWater = (i, j) => { // a whole cell under a water body
    for (const [a, b] of [[.5, .5], [.05, .05], [.95, .05], [.05, .95], [.95, .95]]) if (!waterBodyAt((i + a) * B, (j + b) * B)) return false;
    return true;
  };
  function regionOf(i, j) {
    const cx = (i + .5) * B, cy = (j + .5) * B;
    if (cy > coastY(cx) + 140) return "ocean";
    if (inCity(i, j)) return "city";
    if (inMarina(i + .5, j + .5) && !deepWater(i, j)) return "city";
    if (townAt(i, j)) return "town";
    if (inRect(AIRPORT, i, j)) return "airport";
    if ((i >= CITY.x0 && i < CITY.x1 && j >= CITY.y1) || cy > coastY(cx) - 2.2 * B) return "beach";
    if (deepWater(i, j)) return "ocean";
    const t = terrainAt(i + .5, j + .5);
    if (t) return t.region;
    return wild(i, j);
  }
  const REGIONS = ["ocean", "city", "town", "airport", "beach", "forest", "desert", "mountain", "plain"];
  const regionMemo = new Uint8Array(cols * rows); // 0 = not worked out yet
  function region(i, j) {
    if (i < 0 || j < 0 || i >= cols || j >= rows) return "ocean";
    const k = j * cols + i;
    if (!regionMemo[k]) { const r = regionOf(i, j); regionMemo[k] = REGIONS.indexOf(r) + 1 || 1; }
    return REGIONS[regionMemo[k] - 1];
  }
  const urban = r => r === "city" || r === "town";

  // ---------------------------------------------------------------- districts
  const DISTRICTS = {
    terrace: { id: "terrace", name: "North Terrace", plaza: "#c9c2a6", w: { villa: 5, houses: 4, park: 2, apartments: 1 }, big: ["mansion", "park2", "mansion"] },
    westend: { id: "westend", name: "Old West End", plaza: "#c4b9a0", w: { shops: 4, houses: 3, warehouse: 2, apartments: 2, parking: 1, gas: 1 }, big: ["mall", "park2", "parking2"] },
    midtown: { id: "midtown", name: "Midtown", plaza: "#c3bfae", w: { apartments: 4, office: 4, shops: 2, parking: 2, park: 1, gas: 1 }, big: ["mall", "park2", "plaza2"] },
    downtown: { id: "downtown", name: "Downtown", plaza: "#c9c6b8", w: { tower: 9, office: 3, parking: 1, park: 1 }, big: ["plaza2", "plaza2", "park2"] },
    palm: { id: "palm", name: "Palm District", plaza: "#c7bda6", w: { motel: 3, shops: 3, apartments: 3, parking: 2, houses: 2, gas: 1, park: 1 }, big: ["park2", "mall", "parking2"] },
    southbank: { id: "southbank", name: "Southbank", plaza: "#d3c7a5", w: { hotel: 4, shops: 2, apartments: 2, park: 1, parking: 2 }, big: ["hotel2", "park2"] },
    foundry: { id: "foundry", name: "East Foundry", plaza: "#b9b29f", w: { warehouse: 5, containers: 3, parking: 1, gas: 1, factory: 2 }, big: ["factory2", "containers2", "factory2"] }
  };
  function cityDistrict(i, j) {
    if (i >= MO[0] - 4) { const d = marinaDistrict(i + .5, j + .5) || (inMarina(i + .5, j + .5) ? mDistrictAt(i + .5, j + .5) : null); if (d) return d; }
    if (i + .5 > riverX((j + .5) * B) / B) return DISTRICTS.foundry;
    if (j >= 146) return DISTRICTS.southbank;
    if (i >= 112 && i < 144 && j >= 76 && j < 112) return DISTRICTS.downtown;
    if (j < 72) return DISTRICTS.terrace;
    if (i < 96) return DISTRICTS.westend;
    if (j < 112) return DISTRICTS.midtown;
    return DISTRICTS.palm;
  }

  // ---------------------------------------------------------------- venues
  const venueBayD = l => l.bay || l.floor ? Math.min(110, l.size[1] * B * .4) : 0; // a venue's spray bay, garage or forecourt, between it and the street
  const V = (id, name, kind, service, icon, color, i, j, extra = {}) => ({ id, name, kind, service, icon, color, i, j, span: 1, ...extra });
  // shops inside the malls (each opens its own menu from the mall directory)
  const T = (id, name, service, kind, extra = {}) => ({ id, name, service, kind, ...extra });
  const SHOPS = {
    threadline: T("threadline", "Threadline", "clothes", "Streetwear & sports", { tier: "mall" }),
    basics: T("basics", "Uptown Basics", "clothes", "Everyday clothes", { tier: "budget" }),
    lune: T("lune", "Maison Lune", "clothes", "Designer boutique", { tier: "lux" }),
    boba: T("boba", "Boba Bliss", "food", "Bubble tea", { menu: "bubbletea" }),
    pharmacy: T("pharmacy", "CarePlus Pharmacy", "food", "Pharmacy · first aid", { menu: "pharmacy" }),
    kopi: T("kopi", "Kopi & Kaya", "food", "Kopitiam cafe", { menu: "cafe" }),
    gear: T("gear", "Trailhead Outdoor", "gear", "Outdoor & safety gear")
  };
  const court = name => T("foodcourt", name, "food", "Food court", { menu: "foodcourt" });
  const places = [
    V("motel", "Palm Motel", "Safehouse", "safehouse", "bed", "#ffd67c", 99, 127, { price: 0 }),
    V("threads", "Thread Supply", "Clothes & accessories", "clothes", "shirt", "#f5a9aa", 97, 127, { tier: "budget" }),
    V("paint", "Sunset Customs", "Respray & mods", "spray", "spray", "#9edacc", 101, 127),
    V("range", "Tin Can Arms", "Gun store & range", "guns", "target", "#f5a9aa", 103, 127, { range: true }),
    V("burger", "Burger Shack", "Food", "food", "food", "#ffc27a", 105, 127, { menu: "burger" }),
    V("cars", "Vista Motors", "Car dealer", "dealer", "car", "#9edacc", 97, 135, { tier: "budget" }),
    V("hospital", "St. Clare Hospital", "Hospital", "hospital", "health", "#aadaaf", 100, 134, { span: 2 }),
    V("mart", "Corner Mart", "Convenience store", "mart", "bag", "#ffd67c", 103, 135, { menu: "mart" }),
    V("precinct", "Central Precinct", "Police station", "police", "badge", "#9cc0e6", 121, 95),
    V("vale", "Maison Vale", "Designer clothes", "clothes", "shirt", "#e9b6d8", 129, 95, { tier: "lux" }),
    V("loft", "Downtown Loft", "Property", "property", "home", "#ffd67c", 136, 103, { price: 60000 }),
    V("tower", "Sundown Tower", "Landmark", "landmark", "pin", "#cfd8e6", 126, 86, { span: 2 }),
    V("apex", "Apex Autohaus", "Luxury cars", "dealer", "car", "#e9b6d8", 108, 63, { tier: "lux" }),
    V("villa", "Terrace Villa", "Property", "property", "home", "#ffd67c", 90, 51, { price: 35000 }),
    V("gardens", "Terrace Gardens", "Botanical gardens", "landmark", "pin", "#bcdb93", 102, 50, { span: 2 }),
    V("stadium", "Westfield Stadium", "Stadium", "landmark", "flag", "#cbda9a", 84, 100, { span: 2 }),
    V("drivein", "Starlite Drive-In", "Outdoor cinema", "landmark", "star", "#efb3a4", 86, 140, { span: 2 }),
    V("westmart", "West End Mart", "Convenience store", "mart", "bag", "#ffd67c", 81, 119, { menu: "mart" }),
    V("dispatch", "County Dispatch", "Freight depot", "dispatch", "box", "#ffd67c", 168, 87),
    V("riverspray", "Riverside Respray", "Respray & mods", "spray", "spray", "#9edacc", 176, 114),
    V("harbor", "Harbor Arms", "Gun store", "guns", "target", "#f5a9aa", 166, 131),
    V("yard", "East Foundry Yard", "Steelworks", "landmark", "box", "#e6b991", 180, 94, { span: 2 }),
    V("tacos", "Taco Loco", "Food", "food", "food", "#ffc27a", 179, 114, { menu: "tacos" }),
    V("beachhouse", "Beach House", "Property", "property", "home", "#ffd67c", 120, 167, { price: 45000 }),
    V("pier", "Sundown Pier", "Boardwalk & wheel", "landmark", "pin", "#efb3a4", 132, 170, { noLot: true, mx: 132.5 * B, my: 171.2 * B }),
    V("pinepaint", "Pinecrest Paint", "Respray & mods", "spray", "spray", "#9edacc", 17, 64),
    V("pineclinic", "Pinecrest Clinic", "Clinic", "hospital", "health", "#aadaaf", 19, 64),
    V("cabin", "Forest Cabin", "Property", "property", "home", "#ffd67c", 21, 64, { price: 12000 }),
    V("pinemart", "Pinecrest General", "Convenience store", "mart", "bag", "#ffd67c", 16, 67, { menu: "mart" }),
    V("dusttrucks", "Dustwater Trucks", "Off-road dealer", "dealer", "car", "#e6b991", 210, 96, { tier: "offroad" }),
    V("desertarms", "Desert Arms", "Gun store", "guns", "target", "#f5a9aa", 212, 96),
    V("dustspray", "Dustwater Spray", "Respray & mods", "spray", "spray", "#9edacc", 214, 96),
    V("dustclinic", "Dustwater Clinic", "Clinic", "hospital", "health", "#aadaaf", 216, 96),
    V("diner", "Dustwater Diner", "Food", "food", "food", "#ffc27a", 212, 99, { menu: "diner" }),
    // malls: walk in for a directory of shops you can buy from
    V("bpoint", "Boon Lay Point", "Shopping mall", "mall", "mall", "#d3b8f0", 92, 130, { span: 2, tenants: [SHOPS.threadline, SHOPS.basics, court("Boon Lay Food Court"), SHOPS.boba, SHOPS.pharmacy, SHOPS.gear] }),
    V("galleria", "Galleria Downtown", "Shopping mall", "mall", "mall", "#d3b8f0", 132, 78, { span: 2, tenants: [SHOPS.lune, SHOPS.threadline, court("Galleria Food Hall"), SHOPS.kopi, SHOPS.boba, SHOPS.pharmacy] }),
    V("marinasq", "Marina Square", "Shopping mall", "mall", "mall", "#d3b8f0", 158, 152, { span: 2, tenants: [SHOPS.threadline, SHOPS.basics, court("Seaside Food Court"), SHOPS.kopi, SHOPS.pharmacy, SHOPS.gear] }),
    V("hawkerw", "Boon Lay Hawker Centre", "Hawker centre", "food", "food", "#ffc27a", 83, 128, { menu: "hawker" }),
    V("hawkere", "Tannery Hawker Centre", "Hawker centre", "food", "food", "#ffc27a", 170, 122, { menu: "hawker" }),
    // the Giorno Family's casino (slots, roulette, blackjack)
    V("casino", "Giorno Grand Casino", "Casino · Giorno Family", "casino", "dice", "#d9b45f", 128, 90, { span: 2 }),
    // mosques around the city
    V("masjid1", "Masjid Al-Falah", "Mosque", "mosque", "mosque", "#bfe3c9", 80, 108, { span: 2, dome: "#d9b44a" }),
    V("masjid2", "Masjid An-Nur", "Mosque", "mosque", "mosque", "#bfe3c9", 114, 120, { span: 2, dome: "#4e8a62" }),
    V("masjid3", "Masjid Darul Aman", "Mosque", "mosque", "mosque", "#bfe3c9", 178, 80, { span: 2, dome: "#3f8f95" }),
    V("masjid4", "Masjid Al-Ikhlas", "Mosque", "mosque", "mosque", "#bfe3c9", 108, 50, { span: 2, dome: "#3f6fa8" }),
    V("masjid5", "Masjid Ar-Rahman", "Mosque", "mosque", "mosque", "#bfe3c9", 100, 158, { span: 2, dome: "#d9b44a" }),
    V("ranch", "Desert Ranch", "Property", "property", "home", "#ffd67c", 222, 103, { price: 20000 }),
    V("sawmill", "Pinewood Sawmill", "Freight stop", "landmark", "box", "#b2d6a3", 36, 23),
    V("lodge", "Mirror Lake Lodge", "Lakeside lodge", "landmark", "pin", "#b2d6a3", 29, 23),
    V("fuel", "Redrock Fuel", "Gas & freight stop", "landmark", "fuel", "#f4ca8d", 200, 103),
    V("airfield", "Redrock Airfield", "Airport", "landmark", "plane", "#cfd8e6", 213, 47, { noLot: true, mx: 213.5 * B, my: 46.4 * B })
  ];
  // Marina City's landmarks (drawn by landmarkParts below, so they take no lot of their own)
  for (const l of (MD.marina && MD.marina.landmarks) || []) {
    const o = MD.marina.origin, c = l.at || [(l.from[0] + l.to[0]) / 2, (l.from[1] + l.to[1]) / 2], x = (c[0] + o[0]) * B, y = (c[1] + o[1]) * B;
    const door = l.service ? (() => { const th = (l.rot || 0) * Math.PI / 180, d = l.size[1] * B / 2 + 26; return [x - Math.sin(th) * d, y + Math.cos(th) * d]; })() : [x, y];
    const COL = { food: "#ffc27a", mosque: "#bfe3c9", hospital: "#aadaaf", police: "#9fc3e8", fbi: "#a9b8d8", guns: "#f5a9aa", clothes: "#f5a9aa", spray: "#9edacc", dealer: "#9edacc", mart: "#ffd67c", property: "#ffd67c", mall: "#d3b8f0", casino: "#d9b45f" };
    const extra = { noLot: true, mx: door[0], my: door[1], menu: l.menu, dome: l.dome, marina: true, tier: l.tier, price: l.price, house: l.house };
    if (venueBayD(l)) { const th = (l.rot || 0) * Math.PI / 180, bv = l.size[1] * B / 2 - venueBayD(l) / 2 - 2; extra.bay = { x: x - Math.sin(th) * bv, y: y + Math.cos(th) * bv, a: th - Math.PI / 2, w: Math.min(l.size[0] * B * .6, 160), h: venueBayD(l) - 10 }; }
    if (l.wire) { const th = (l.rot || 0) * Math.PI / 180, u = l.wire[0] * l.size[0] * B, w = l.wire[1] * l.size[1] * B; extra.wire = { x: x + u * Math.cos(th) - w * Math.sin(th), y: y + u * Math.sin(th) + w * Math.cos(th) }; }
    for (const k of Object.keys(extra)) if (extra[k] === undefined) delete extra[k];
    if (l.tenants) extra.tenants = l.tenants.map(t => t.startsWith("court:") ? court(t.slice(6)) : SHOPS[t]).filter(Boolean);
    places.push(V(l.id, l.name, l.desc || "Landmark", l.service || "landmark", l.icon || "pin", COL[l.service] || "#e9c7f0", Math.floor(x / B), Math.floor(y / B), extra));
  }
  const byId = Object.fromEntries(places.map(p => [p.id, p]));
  const venueBlock = new Map();
  for (const v of places) if (!v.noLot) for (let a = 0; a < v.span; a++) for (let b = 0; b < v.span; b++) venueBlock.set((v.i + a) + "," + (v.j + b), v);

  // ---------------------------------------------------------------- uneven blocks
  // The city is cut into 2×2 cells. A cell can be merged into one 2×2 lot (1), two 2×1 lots (2),
  // two 1×2 lots (3), a 2×1 lot on top (4) or a 1×2 lot on the left (5). Merging removes streets,
  // so blocks come in different sizes and many junctions become T-junctions.
  const CW = (CITY.x1 - CITY.x0) >> 1, CH = (CITY.y1 - CITY.y0) >> 1;
  const cellMemo = new Int8Array(CW * CH).fill(-1);
  function cellType(cx, cy) {
    if (cx < 0 || cy < 0 || cx >= CW || cy >= CH) return 0;
    const k = cy * CW + cx;
    if (cellMemo[k] >= 0) return cellMemo[k];
    const i = CITY.x0 + 2 * cx, j = CITY.y0 + 2 * cy;
    let res = 0, venue = null;
    if (!inCity(i, j) || !inCity(i + 1, j) || !inCity(i, j + 1) || !inCity(i + 1, j + 1) || zoneAt(i, j)) { cellMemo[k] = 0; return 0; }
    for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) venue = venue || venueBlock.get((i + a) + "," + (j + b));
    if (venue) res = venue.span === 2 && venue.i === i && venue.j === j ? 1 : 0;
    else {
      const d = cityDistrict(i, j).id, r = hash(cx, cy, 77);
      const t = d === "downtown" ? [.26, .36, .46, .5, .54] : d === "terrace" ? [.26, .32, .38, .48, .58] : d === "foundry" ? [.28, .4, .5, .55, .6] : [.15, .27, .39, .46, .53];
      res = r < t[0] ? 1 : r < t[1] ? 2 : r < t[2] ? 3 : r < t[3] ? 4 : r < t[4] ? 5 : 0;
    }
    cellMemo[k] = res;
    return res;
  }
  const merged = (cx, cy) => cellType(cx, cy) === 1;
  // is the interior vertical street of a cell removed in row b (0 top, 1 bottom)?
  const vGone = (t, b) => t === 1 || t === 2 || (t === 4 && b === 0);
  // is the interior horizontal street removed in column a (0 left, 1 right)?
  const hGone = (t, a) => t === 1 || t === 3 || (t === 5 && a === 0);

  // ---------------------------------------------------------------- curvy suburbs
  // Inside these 16×16-block zones the grid streets are removed and replaced by winding
  // streets with cul-de-sacs (see suburbStreets below). Zone edges are avenues, so they stay.
  const ZONES = [
    { id: "hillcrest", name: "Hillcrest Heights", kind: "suburb", x0: 70, y0: 72, x1: 86, y1: 88 },
    { id: "terracehills", name: "Terrace Hills", kind: "suburb", x0: 118, y0: 56, x1: 134, y1: 72 },
    { id: "coral", name: "Coral Gardens", kind: "suburb", x0: 78, y0: 144, x1: 94, y1: 160 },
    { id: "mesavista", name: "Mesa Vista", kind: "suburb", x0: 158, y0: 136, x1: 174, y1: 152 },
    { id: "westbrook", name: "Westbrook", kind: "suburb", x0: 86, y0: 96, x1: 102, y1: 120 },
    { id: "eastgate", name: "Eastgate Park", kind: "suburb", x0: 174, y0: 96, x1: 190, y1: 112 },
    { id: "ridgeview", name: "Ridgeview", kind: "suburb", x0: 86, y0: 56, x1: 102, y1: 72 },
    // star junctions: eight streets meet at a big fountain roundabout
    { id: "circus", name: "Midtown Circus", kind: "plaza", x0: 94, y0: 72, x1: 110, y1: 88 },
    // tilted-grid industrial estate (inspired by Kallang / Geylang Bahru)
    { id: "tannery", name: "Tannery Works", kind: "tilted", x0: TILT.x0, y0: TILT.y0, x1: TILT.x1, y1: TILT.y1, tilt: TILT },
    // crooked old streets on a warped lattice, with T-junctions and mini roundabouts
    { id: "oldharbor", name: "Old Harbor", kind: "oldtown", x0: 110, y0: 136, x1: 134, y1: 152 },
    { id: "marina", name: "Marina Quarter", kind: "oldtown", x0: 134, y0: 144, x1: 150, y1: 168, noMini: true,
      rows: ["Wharf Street", "Pier Row", "Salt Lane", "Gull Street", "Tide Row"], cols: ["Sail Lane", "Net Street", "Compass Lane"] }
  ];
  const roundabouts = new Set(), RB = 64, ISLAND = 24; // filled in after the races are routed
  const miniRb = [], MRB = 42, MISLAND = 15; // roundabouts at free junctions: { key, x, y, r, isl }
  const miniAt = (x, y, m = 0, inner = false) => { for (const q of miniRb) { const R = (inner ? q.isl : q.r) + m; if (Math.abs(x - q.x) < R && Math.abs(y - q.y) < R && Math.hypot(x - q.x, y - q.y) < R) return q; } return null; };
  const zoneAt = (i, j) => ZONES.find(z => i >= z.x0 && i < z.x1 && j >= z.y0 && j < z.y1) || null;
  const zoneLineV = (i, j) => ZONES.some(z => i > z.x0 && i < z.x1 && j >= z.y0 && j < z.y1);
  const zoneLineH = (i, j) => ZONES.some(z => j > z.y0 && j < z.y1 && i >= z.x0 && i < z.x1);

  const AVE_V = ["Pioneer Ave", "Westgate Blvd", "Alder Ave", "Birch Ave", "Cedar Ave", "Dune Ave", "Elm Ave", "Fig Ave", "Grove Ave", "Holly Ave", "Iris Ave", "Juniper Ave", "Kingsway", "Laurel Ave", "Mesa Ave", "Navy Ave", "Eastgate Blvd", "Frontier Blvd"];
  const AVE_H = ["Summit Road", "Ridge Road", "Terrace Ave", "Crown Ave", "Hillcrest Ave", "Grand Ave", "Union Ave", "Market St", "Commerce Ave", "Central Ave", "Mission Ave", "Harbor Ave", "Palm Boulevard", "Sunset Ave", "Marina Ave", "Seaview Ave", "Coral Ave", "Ocean Drive"];
  const ST_V = ["Ashby", "Bowery", "Carver", "Delmar", "Ellis", "Fulton", "Garnet", "Hayes", "Irving", "Jasper", "Kearny", "Larkin", "Mason", "Noriega", "Ortega", "Pacheco", "Quintara", "Rivera", "Steiner", "Taraval", "Ulloa", "Vicente", "Wawona", "Yorba"];

  // ---------------------------------------------------------------- Boon Lay Way
  // A long six-lane arterial with a planted median that curves right across the city, from the west
  // Beltway ramp to the east one: homes in the west, factories in the east, a bridge over the river.
  // Grid streets inside its corridor are removed; avenues meet it at junctions with traffic lights.
  const ART_NAME = "Boon Lay Way";
  const ART_CTRL = [[78, 120], [82, 121.8], [88, 125.2], [94, 129.2], [100, 130.6], [108, 130.8], [117, 131], [127, 131.6], [137, 131.3], [148, 129.8], [158, 128.6], [168, 127.6], [177, 126], [184, 123.4], [188.4, 121], [190, 120]];
  const ART_PTS = spline(ART_CTRL.map(q => [q[0] * B, q[1] * B]), 24);
  const artMask = new Set();
  for (const q of ART_PTS) {
    const qi = q.x / B, qj = q.y / B;
    for (let i = Math.floor(qi) - 1; i <= Math.floor(qi) + 1; i++) for (let j = Math.floor(qj) - 1; j <= Math.floor(qj) + 1; j++) {
      const dx = Math.max(i - qi, 0, qi - i - 1), dy = Math.max(j - qj, 0, qj - j - 1);
      if (Math.hypot(dx, dy) < .65) artMask.add(i + "," + j);
    }
  }
  const inArt = (i, j) => artMask.has(i + "," + j);

  // ---------------------------------------------------------------- roads
  function rawV(i, j) { // vertical segment x=i*B, from node (i,j) to (i,j+1)
    if (i <= 0 || i >= cols || j < 0 || j >= rows) return 0;
    if (inCity(i - 1, j) || inCity(i, j)) {
      if (zoneLineV(i, j) || inArt(i - 1, j) && inArt(i, j)) return 0;
      const o = i - CITY.x0;
      if (o % 8 === 0) return 2;
      if (o % 2 === 1 && vGone(cellType((o - 1) >> 1, (j - CITY.y0) >> 1), (j - CITY.y0) & 1)) return 0;
      return 1;
    }
    for (const t of TOWNS) if (i >= t.x0 && i <= t.x1 && j >= t.y0 && j < t.y1) return 1;
    return 0; // the countryside uses curved roads (see polylines below)
  }
  function rawH(i, j) { // horizontal segment y=j*B, from node (i,j) to (i+1,j)
    if (j <= 0 || j >= rows || i < 0 || i >= cols) return 0;
    if (inCity(i, j - 1) || inCity(i, j)) {
      if (zoneLineH(i, j) || inArt(i, j - 1) && inArt(i, j)) return 0;
      const o = j - CITY.y0;
      if (o % 8 === 0) return 2;
      if (o % 2 === 1 && hGone(cellType((i - CITY.x0) >> 1, (o - 1) >> 1), (i - CITY.x0) & 1)) return 0;
      return 1;
    }
    for (const t of TOWNS) if (j >= t.y0 && j <= t.y1 && i >= t.x0 && i < t.x1) return 1;
    return 0;
  }
  function nearWater(x0, y0, x1, y1) { // cheap bounding test before sampling
    const m = 420;
    if (Math.max(y0, y1) > Math.min(coastY(x0), coastY(x1)) - m) return true;
    for (const y of [y0, (y0 + y1) / 2, y1]) { const rx = riverX(y); if (rx > Math.min(x0, x1) - RIVER - m && rx < Math.max(x0, x1) + RIVER + m) return true; }
    return Math.hypot((x0 + x1) / 2 - LAKE.x, (y0 + y1) / 2 - LAKE.y) < LAKE.r * 1.25 + m + B;
  }
  const vMemo = new Int8Array((cols + 1) * (rows + 1)).fill(-1), hMemo = new Int8Array((cols + 1) * (rows + 1)).fill(-1);
  function vroad(i, j) {
    if (i < 0 || j < 0 || i > cols || j > rows) return 0;
    const k = j * (cols + 1) + i;
    if (vMemo[k] >= 0) return vMemo[k];
    let c = rawV(i, j);
    if (c && nearWater(i * B, j * B, i * B, (j + 1) * B)) {
      const x = i * B, m = HW[c] + 8;
      for (let y = j * B - m; y <= (j + 1) * B + m; y += 24) if (water(x - m, y) || water(x + m, y) || water(x, y)) { c = 0; break; }
    }
    vMemo[k] = c;
    return c;
  }
  function hroad(i, j) {
    if (i < 0 || j < 0 || i > cols || j > rows) return 0;
    const k = j * (cols + 1) + i;
    if (hMemo[k] >= 0) return hMemo[k];
    let c = rawH(i, j);
    if (c && nearWater(i * B, j * B, (i + 1) * B, j * B)) {
      const y = j * B, m = HW[c] + 8;
      for (let x = i * B - m; x <= (i + 1) * B + m; x += 24) {
        for (const yy of [y - m, y, y + m]) {
          if (inLake(x, yy) || y + m > coastY(x) - 20) { c = 0; break; }
          if (inRiver(x, yy) && c === 1) { c = 0; break; }
        }
        if (!c) break;
      }
    }
    hMemo[k] = c;
    return c;
  }
  const bridge = (i, j) => {
    const c = hroad(i, j);
    if (c !== 2) return false;
    for (let x = i * B; x <= (i + 1) * B; x += 32) if (inRiver(x, j * B)) return true;
    return false;
  };
  // ---------------------------------------------------------------- curved roads (expressways, ramps, country roads)
  // Each poly road is a smooth spline between two graph nodes. A node is either a city/town grid
  // node ("g<i>,<j>") or a free junction out in the county. Grid ends leave the node along an axis
  // so the grid's lanes, lights and crosswalks line up with them.
  const polys = [], pnodes = new Map(), attachMap = new Map();
  const gkey = (i, j) => "g" + i + "," + j;
  function pnode(key, x, y, grid = null) {
    let n = pnodes.get(key);
    if (!n) { n = { key, x, y, grid, adj: [] }; pnodes.set(key, n); }
    return n;
  }
  const axisDir = (dx, dy) => Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 0 : 2) : (dy >= 0 ? 1 : 3);
  function spline(ctrl, step = 34) {
    const out = [];
    for (let k = 0; k < ctrl.length - 1; k++) {
      const p0 = ctrl[Math.max(0, k - 1)], p1 = ctrl[k], p2 = ctrl[k + 1], p3 = ctrl[Math.min(ctrl.length - 1, k + 2)];
      const n = Math.max(1, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
      for (let s = 0; s < n; s++) {
        const t = s / n, t2 = t * t, t3 = t2 * t;
        const f = (a, b, c, d) => .5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
        out.push({ x: f(p0[0], p1[0], p2[0], p3[0]), y: f(p0[1], p1[1], p2[1], p3[1]) });
      }
    }
    const l = ctrl[ctrl.length - 1];
    out.push({ x: l[0], y: l[1] });
    return out;
  }
  // end: [i, j] grid node, or "name" of a junction (its position, in blocks, is in J)
  const J = Object.fromEntries(Object.entries(MD.junctions).map(([k, v]) => [k, [...v]]));
  function addPoly(name, cls, a, ctrl, b, step = 34) {
    const endPos = e => typeof e === "string" ? J[e] : e;
    const pa = endPos(a), pb = endPos(b);
    const pts = [pa, ...ctrl, pb].map(q => [q[0] * B, q[1] * B]);
    // grid ends leave along an axis for half a block
    const lead = (g, next) => { const d = axisDir(next[0] - g[0], next[1] - g[1]); return { d, pt: [g[0] + DX[d] * B * .5, g[1] + DY[d] * B * .5] }; };
    let da = -1, db = -1;
    if (Array.isArray(a)) { const l = lead(pts[0], pts[1]); da = l.d; pts.splice(1, 0, l.pt); }
    if (Array.isArray(b)) { const n = pts.length, l = lead(pts[n - 1], pts[n - 2]); db = l.d; pts.splice(n - 1, 0, l.pt); }
    const sp = spline(pts, step);
    const ka = Array.isArray(a) ? gkey(a[0], a[1]) : a, kb = Array.isArray(b) ? gkey(b[0], b[1]) : b;
    const mid = sp[sp.length >> 1];
    const p = { id: polys.length, name, cls, a: ka, b: kb, pts: sp, da, db, len: 0, urban: inCity(Math.floor(mid.x / B), Math.floor(mid.y / B)) };
    for (let k = 1; k < sp.length; k++) p.len += Math.hypot(sp[k].x - sp[k - 1].x, sp[k].y - sp[k - 1].y);
    polys.push(p);
    const na = pnode(ka, pa[0] * B, pa[1] * B, Array.isArray(a) ? a : null), nb = pnode(kb, pb[0] * B, pb[1] * B, Array.isArray(b) ? b : null);
    na.adj.push({ p, fwd: true }); nb.adj.push({ p, fwd: false });
    if (da >= 0) attachMap.set(a[0] + "," + a[1] + "," + da, { p, fwd: true });
    if (db >= 0) attachMap.set(b[0] + "," + b[1] + "," + db, { p, fwd: false });
    return p;
  }
  // Sundown Beltway: traced ~5 blocks outside the city's outline, from one end of Ocean Drive to the other
  const C0 = { x: 128, y: 102 }, BELT = "Sundown Beltway";
  const reach = ang => { let best = 0; for (let r = 8; r < 120; r += .5) { const i = Math.floor(C0.x + Math.cos(ang) * r), j = Math.floor(C0.y + Math.sin(ang) * r); if (inCity(i, j)) best = r; } return best; };
  const ring = [];
  { const raw = []; for (let ang = Math.PI * .66; ang <= Math.PI * 2.34; ang += .025) raw.push({ ang, r: Math.max(...[-.07, -.035, 0, .035, .07].map(d => reach(ang + d))) + 5.5 });
    const near = (x, y) => { for (let a = 0; a < 8; a++) if (inCity(Math.floor(x + Math.cos(a * .785) * 3), Math.floor(y + Math.sin(a * .785) * 3))) return true; return inCity(Math.floor(x), Math.floor(y)); };
    for (let k = 0; k < raw.length; k++) {
      let sum = 0, n = 0;
      for (let m = -4; m <= 4; m++) { const q = raw[Math.max(0, Math.min(raw.length - 1, k + m))]; sum += q.r; n++; }
      let r = sum / n;
      const ang = raw[k].ang;
      while (r < 130 && near(C0.x + Math.cos(ang) * r, C0.y + Math.sin(ang) * r)) r += .5; // keep clear of the streets
      ring.push([C0.x + Math.cos(ang) * r, C0.y + Math.sin(ang) * r]);
    }
    while (ring.length && ring[0][1] > 156) ring.shift(); // stop short of the coast: the ends curve down to Ocean Drive
    while (ring.length && ring[ring.length - 1][1] > 156) ring.pop(); }
  let ow = Infinity, oe = -Infinity;
  for (let i = 0; i < cols; i++) if (rawH(i, CITY.y1)) { ow = Math.min(ow, i); oe = Math.max(oe, i + 1); }
  const beltJ = new Map(), rampGrid = {};
  const nearestRing = (x, y, dir = null) => { // index of the ring point nearest (x, y), or nearest the ray from (x, y) along dir
    let best = 0, bd = Infinity;
    ring.forEach(([rx, ry], k) => {
      let d;
      if (dir === null) d = Math.hypot(rx - x, ry - y);
      else { const along = (rx - x) * DX[dir] + (ry - y) * DY[dir], perp = Math.abs(-(rx - x) * DY[dir] + (ry - y) * DX[dir]); d = along < 1 ? Infinity : perp * 4 + along; }
      if (d < bd) { bd = d; best = k; }
    });
    return Math.min(ring.length - 4, Math.max(3, best));
  };
  const junction = (name, k) => { for (const [n, kk] of beltJ) if (Math.abs(kk - k) < 3) { J[name] = J[n]; return n; } beltJ.set(name, k); J[name] = ring[k]; return name; };
  const alias = {};
  const named = (name, x, y) => { alias[name] = junction(name, nearestRing(x, y)); };
  const ramps = [];
  const rampAt = (side, line) => { // outermost city node on an avenue, heading out of town
    let node = null;
    if (side === "N") { for (let j = CITY.y0; j <= CITY.y1 && !node; j++) if (rawV(line, j)) node = [line, j]; }
    if (side === "W") { for (let i = CITY.x0; i <= CITY.x1 && !node; i++) if (rawH(i, line)) node = [i, line]; }
    if (side === "E") { for (let i = CITY.x1; i >= CITY.x0 && !node; i--) if (rawH(i - 1, line)) node = [i, line]; }
    if (!node) return;
    const dir = { N: 3, W: 2, E: 0 }[side], name = "ramp" + side + line, k = nearestRing(node[0], node[1], dir);
    alias[name] = junction(name, k);
    const ka = junction(name + "a", k - 3), kb = junction(name + "b", k + 3);
    // the fork sits between the expressway and town; slip roads peel off it towards each direction
    const q = ring[k], inx = C0.x - q[0], iny = C0.y - q[1], il = Math.hypot(inx, iny);
    J[name + "F"] = [q[0] + inx / il * 3, q[1] + iny / il * 3];
    rampGrid[name] = node;
    ramps.push({ name, node, k, ka, kb, nx: inx / il, ny: iny / il });
  };
  for (const j of [56, 88, 120, 152]) { rampAt("W", j); rampAt("E", j); }
  for (const i of [86, 118, 166]) rampAt("N", i);
  named("beltNW", 66, 46); named("beltNE", 193, 50); named("beltMesa", 194, 104);
  { // lay the ring down as poly roads split at the junctions
    const cuts = [...new Set(beltJ.values())].sort((a, b) => a - b), at = k => [...beltJ].find(([, kk]) => kk === k)[0];
    addPoly(BELT, 3, [ow, CITY.y1], [[ow - 3.5, CITY.y1 - .3], [ring[0][0] + .3, (ring[0][1] + CITY.y1) / 2], ...ring.slice(0, cuts[0]).filter((q, m) => m % 2 === 0)], at(cuts[0]));
    for (let c = 0; c + 1 < cuts.length; c++) addPoly(BELT, 3, at(cuts[c]), ring.slice(cuts[c] + 1, cuts[c + 1]).filter((q, m) => m % 2 === 0), at(cuts[c + 1]));
    addPoly(BELT, 3, at(cuts[cuts.length - 1]), ring.slice(cuts[cuts.length - 1] + 1).filter((q, m) => m % 2 === 0).concat([[ring[ring.length - 1][0] - .3, (ring[ring.length - 1][1] + CITY.y1) / 2], [oe + 3.5, CITY.y1 - .3]]), [oe, CITY.y1]);
  }
  for (const r of ramps) { // entrance/exit slip roads, then the ramp into town
    const nb = (kk, f) => [ring[kk][0] + r.nx * f, ring[kk][1] + r.ny * f];
    addPoly("Beltway exit", 1, r.ka, [nb(r.k - 2, .7), nb(r.k - 1, 1.7)], r.name + "F");
    addPoly("Beltway exit", 1, r.kb, [nb(r.k + 2, .7), nb(r.k + 1, 1.7)], r.name + "F");
    addPoly("Beltway ramp", 2, r.name + "F", [], r.node);
  }
  const JN = n => alias[n] || n;
  // country roads and expressways out to the towns, from the map file
  const roadEnd = e => typeof e === "string" && e.startsWith("belt:") ? JN(e.slice(5)) : e;
  for (const r of MD.roads) addPoly(r.name, r.cls, roadEnd(r.from), r.via, roadEnd(r.to));
  // non-grid neighbourhoods (see ZONES)
  const culdesacs = [];
  const ROWS = ["Market Street", "Chapel Row", "Mill Street", "Quay Street", "Ropewalk"];
  const COLS = ["Cobble Lane", "Tanner's Way", "Bell Street", "Saddler Lane", "Anchor Lane", "Lantern Row"];
  for (const z of ZONES) {
    const h = k => hash(z.x0, z.y0, k) - .5, mx = (z.x0 + z.x1) / 2, my = (z.y0 + z.y1) / 2, id = z.id;
    const ok = (i, j) => inCity(i, j) || inCity(i - 1, j) || inCity(i, j - 1) || inCity(i - 1, j - 1);
    if (z.kind === "plaza") {
      J[id + "C"] = [mx, my];
      miniRb.push({ key: id + "C", x: mx * B, y: my * B, r: 104, isl: 60, plaza: true });
      const arms = [
        [[mx, z.y0], [], 2], [[z.x1, my], [], 2], [[mx, z.y1], [], 2], [[z.x0, my], [], 2],
        [[z.x0 + 2, z.y0], [[z.x0 + 3, z.y0 + 2.4]], 1], [[z.x1, z.y0 + 2], [[z.x1 - 2.4, z.y0 + 3]], 1],
        [[z.x1 - 2, z.y1], [[z.x1 - 3, z.y1 - 2.4]], 1], [[z.x0, z.y1 - 2], [[z.x0 + 2.4, z.y1 - 3]], 1]
      ];
      for (const [g, c, cls] of arms) if (ok(g[0], g[1])) addPoly(z.name, cls, g, c, id + "C");
      continue;
    }
    if (z.kind === "tilted") { // streets on a tilted lattice; knocked-out links become dead-end lanes
      const T = z.tilt, U = [Math.cos(T.th), Math.sin(T.th)], V = [-Math.sin(T.th), Math.cos(T.th)];
      const at = (a, b) => [mx + U[0] * a * T.su + V[0] * b * T.sv, my + U[1] * a * T.su + V[1] * b * T.sv];
      const inside = p => p[0] > z.x0 + 1.3 && p[0] < z.x1 - 1.3 && p[1] > z.y0 + 1.3 && p[1] < z.y1 - 1.3 && canalDist(p[0] * B, p[1] * B) > 1.1 * B;
      const nk = (a, b) => id + "T" + a + "_" + b, live = new Map(), deg = new Map(), bump = (k, n = 1) => deg.set(k, (deg.get(k) || 0) + n);
      for (let a = -7; a <= 7; a++) for (let b = -7; b <= 7; b++) { const p = at(a, b); if (inside(p)) { J[nk(a, b)] = p; live.set(nk(a, b), [a, b]); } }
      const RT = ["Genting Lane", "Tannery Lane", "Genting Road", "Sallim Road", "Mattar Road", "Bakar Batu Road", "Kilang Road"];
      const rowName = b => b === 0 ? "Kallang Way" : RT[(b + 7) % RT.length];
      const links = [];
      for (const [k, [a, b]] of live) {
        if (live.has(nk(a + 1, b))) links.push({ a: k, b: nk(a + 1, b), name: rowName(b), main: b === 0, cross: false, h: hash(a, b, 61) });
        if (live.has(nk(a, b + 1))) links.push({ a: k, b: nk(a, b + 1), name: "Tannery Lorong " + (a + 8), main: false, cross: true, h: hash(a, b, 62) });
      }
      for (const l of links) { bump(l.a); bump(l.b); }
      // ways out to the surrounding avenues, along each street that runs off the lattice
      const used = [], outs = [];
      for (const [k, [a, b]] of live) for (const [da, db] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (live.has(nk(a + da, b + db))) continue;
        const p = J[k], D = [U[0] * da + V[0] * db, U[1] * da + V[1] * db];
        let t = 1e9;
        if (D[0] > 1e-6) t = Math.min(t, (z.x1 - p[0]) / D[0]); if (D[0] < -1e-6) t = Math.min(t, (z.x0 - p[0]) / D[0]);
        if (D[1] > 1e-6) t = Math.min(t, (z.y1 - p[1]) / D[1]); if (D[1] < -1e-6) t = Math.min(t, (z.y0 - p[1]) / D[1]);
        const hx = p[0] + D[0] * t, hy = p[1] + D[1] * t, vert = Math.abs(hx - z.x0) < .01 || Math.abs(hx - z.x1) < .01;
        const g = vert ? [Math.round(hx), clamp(Math.round(hy), z.y0 + 1, z.y1 - 1)] : [clamp(Math.round(hx), z.x0 + 1, z.x1 - 1), Math.round(hy)];
        const main = b === 0 && db === 0;
        if (!ok(g[0], g[1]) || used.some(q => Math.abs(q[0] - g[0]) + Math.abs(q[1] - g[1]) < 3)) continue;
        if (!main && (t > 5 || hash(a * 5 + da, b * 5 + db, 63) < .3)) continue;
        used.push(g); bump(k); outs.push({ g, k, name: rowName(db ? 99 : b).replace("Kilang", main ? "Kallang" : "Kilang"), main, cross: db !== 0, a });
      }
      // knock out some cross streets (and a few long ones) so blocks vary; half of them leave a dead-end lane
      const keep = [];
      for (const l of links) {
        const knock = !l.main && l.h < (l.cross ? .3 : .12) && deg.get(l.a) > 2 && deg.get(l.b) > 2;
        if (!knock) { keep.push(l); continue; }
        bump(l.a, -1); bump(l.b, -1);
        if (l.h < (l.cross ? .15 : .06)) {
          const pa = J[l.a], pb = J[l.b], dk = l.a + "D";
          if (J[dk]) continue;
          J[dk] = [pa[0] + (pb[0] - pa[0]) * .5, pa[1] + (pb[1] - pa[1]) * .5];
          addPoly(l.cross ? l.name : "Kilang Lane", 1, l.a, [], dk);
          culdesacs.push(dk);
        }
      }
      for (const l of keep) addPoly(l.name, l.main ? 2 : 1, l.a, [], l.b);
      for (const o of outs) addPoly(o.cross ? "Tannery Lorong " + (o.a + 8) : o.name, o.main ? 2 : 1, o.g, [], o.k);
      continue;
    }
    if (z.kind === "oldtown") {
      const gx = [], gy = [], nk = (a, b) => id + "L" + a + "_" + b, RW = z.rows || ROWS, CL = z.cols || COLS;
      for (let x = z.x0 + 4; x < z.x1; x += 4) gx.push(x);
      for (let y = z.y0 + 4; y < z.y1; y += 4) gy.push(y);
      gx.forEach((x, a) => gy.forEach((y, b) => { J[nk(a, b)] = [x + h(100 + a * 7 + b) * 1.6, y + h(200 + a * 7 + b) * 1.6]; }));
      const wig = (p, q, k) => { const dx = q[0] - p[0], dy = q[1] - p[1], L = Math.hypot(dx, dy) || 1, o = h(k) * 1.4; return [[(p[0] + q[0]) / 2 - dy / L * o, (p[1] + q[1]) / 2 + dx / L * o]]; };
      const links = [], deg = new Map(), bump = k => deg.set(k, (deg.get(k) || 0) + 1);
      gy.forEach((y, b) => gx.forEach((x, a) => {
        if (a + 1 < gx.length) links.push([nk(a, b), nk(a + 1, b), RW[b % RW.length], 300 + a * 7 + b]);
        if (b + 1 < gy.length) links.push([nk(a, b), nk(a, b + 1), CL[a % CL.length], 400 + a * 7 + b]);
      }));
      for (const l of links) { bump(l[0]); bump(l[1]); }
      const edges = [];
      gy.forEach((y, b) => { edges.push([[z.x0, y], nk(0, b), RW[b % RW.length]]); edges.push([[z.x1, y], nk(gx.length - 1, b), RW[b % RW.length]]); });
      gx.forEach((x, a) => { edges.push([[x, z.y0], nk(a, 0), CL[a % CL.length]]); edges.push([[x, z.y1], nk(a, gy.length - 1), CL[a % CL.length]]); });
      for (const e of edges) bump(e[1]);
      // knock out some links (never leaving a corner with fewer than 2 ways out) so blocks vary
      const keep = [];
      for (const l of links) { if (hash(l[3], z.x0, 9) < .3 && deg.get(l[0]) > 2 && deg.get(l[1]) > 2) { deg.set(l[0], deg.get(l[0]) - 1); deg.set(l[1], deg.get(l[1]) - 1); } else keep.push(l); }
      const edgeKeep = [];
      edges.forEach((e, k) => { if (k > 1 && hash(k, z.y0, 11) < .3 && deg.get(e[1]) > 2 && ok(e[0][0], e[0][1])) deg.set(e[1], deg.get(e[1]) - 1); else if (ok(e[0][0], e[0][1])) edgeKeep.push(e); });
      for (const [a, b, name, k] of keep) addPoly(name, 1, a, wig(J[a], J[b], k), b);
      for (const [g, n, name] of edgeKeep) addPoly(name, 1, g, [], n);
      if (!z.noMini) gx.forEach((x, a) => gy.forEach((y, b) => { const k = nk(a, b); if (deg.get(k) >= 4) miniRb.push({ key: k, x: J[k][0] * B, y: J[k][1] * B, r: 40, isl: 13 }); }));
      continue;
    }
    // winding suburban streets: four entrances meet at a mini roundabout; each arm has a cul-de-sac
    J[id + "C"] = [mx + h(1) * 3, my + h(2) * 3];
    miniRb.push({ key: id + "C", x: J[id + "C"][0] * B, y: J[id + "C"][1] * B, r: MRB, isl: MISLAND });
    J[id + "W"] = [z.x0 + 4 + h(3), my + 1.5 + h(4)]; J[id + "N"] = [mx - 1.5 + h(5), z.y0 + 4 + h(6)];
    J[id + "E"] = [z.x1 - 4 + h(7), my - 1.5 + h(8)]; J[id + "S"] = [mx + 1.5 + h(9), z.y1 - 4 + h(10)];
    const gm = [Math.round(mx), Math.round(my)];
    const arms = [
      { g: [z.x0, gm[1]], m: "W", c1: [z.x0 + 2, gm[1] + .4], dead: [z.x0 + 3.2 + h(11), z.y0 + 3 + h(12)], via: [z.x0 + 2.5, my - 3.5] },
      { g: [gm[0], z.y0], m: "N", c1: [gm[0] - .4, z.y0 + 2], dead: [z.x1 - 3 + h(13), z.y0 + 3.2 + h(14)], via: [mx + 3.5, z.y0 + 2.5] },
      { g: [z.x1, gm[1]], m: "E", c1: [z.x1 - 2, gm[1] - .4], dead: [z.x1 - 3.2 + h(15), z.y1 - 3 + h(16)], via: [z.x1 - 2.5, my + 3.5] },
      { g: [gm[0], z.y1], m: "S", c1: [gm[0] + .4, z.y1 - 2], dead: [z.x0 + 3 + h(17), z.y1 - 3.2 + h(18)], via: [mx - 3.5, z.y1 - 2.5] }
    ];
    for (const a of arms) {
      if (!ok(a.g[0], a.g[1])) continue;
      const mid = J[id + a.m], c = J[id + "C"];
      addPoly(z.name, 1, a.g, [a.c1], id + a.m);
      addPoly(z.name, 1, id + a.m, [[(mid[0] + c[0]) / 2 + h(20 + a.m.charCodeAt(0)) * 1.5, (mid[1] + c[1]) / 2 + h(30 + a.m.charCodeAt(0)) * 1.5]], id + "C");
      J[id + a.m + "D"] = a.dead;
      addPoly(z.name.split(" ")[0] + " Court", 1, id + a.m, [a.via], id + a.m + "D");
      culdesacs.push(id + a.m + "D");
    }
  }
  // Boon Lay Way: junctions where avenues cross it, short avenue links, then the road itself
  const signals = new Map();
  {
    const P = ART_PTS.map(q => [q.x / B, q.y / B]);
    const yAt = x => { for (let k = 1; k < P.length; k++) if ((P[k - 1][0] - x) * (P[k][0] - x) <= 0) return { y: P[k - 1][1] + (P[k][1] - P[k - 1][1]) * (x - P[k - 1][0]) / ((P[k][0] - P[k - 1][0]) || 1), k }; return null; };
    const cut = (i, j) => inArt(i - 1, j) && inArt(i, j);
    const ends = [{ node: ART_CTRL[0], k: 0 }];
    for (let i = CITY.x0 + 8; i < ART_CTRL[ART_CTRL.length - 1][0] - 3; i += 8) {
      if (i <= ART_CTRL[0][0] + 3) continue;
      const c = yAt(i);
      if (!c) continue;
      let wet = false;
      for (let a = -1.4; a <= 1.4; a += .35) for (let b = -1.4; b <= 1.4; b += .7) if (water((i + a) * B, (c.y + b) * B)) wet = true;
      if (wet) continue;
      let jt = Math.floor(c.y), jb = jt;
      while (cut(i, jt - 1)) jt--;
      while (cut(i, jb + 1)) jb++;
      const top = vroad(i, jt - 1) ? [i, jt] : null, bot = vroad(i, jb + 1) ? [i, jb + 1] : null;
      if (!top && !bot) continue;
      const key = "blw" + ends.length;
      J[key] = [i, c.y];
      const nm = AVE_V[(i - CITY.x0) / 8] || ART_NAME;
      if (top) addPoly(nm, 2, top, [], key);
      if (bot) addPoly(nm, 2, bot, [], key);
      ends.push({ node: key, k: c.k, i, y: c.y });
    }
    ends.push({ node: ART_CTRL[ART_CTRL.length - 1], k: P.length - 1 });
    for (let n = 1; n < ends.length; n++) {
      const a = ends[n - 1], b = ends[n], ctrl = [];
      for (let k = a.k + 20; k < b.k - 14; k += 20) ctrl.push(P[k]);
      const p = addPoly(ART_NAME, 3, a.node, ctrl, b.node);
      p.arterial = true; p.urban = true;
    }
    for (const e of ends) if (typeof e.node === "string") {
      const n = pnodes.get(e.node);
      signals.set(e.node, { key: e.node, x: n.x, y: n.y, off: hash(e.i, 7, 5) * 26, main: new Set(n.adj.filter(o => o.p.arterial).map(o => o.p.id)) });
    }
  }
  // the link to Marina City, laid after everything above so older roads keep their numbers
  const LEGACY_POLYS = polys.length;
  for (const r of MD.links || []) { const p = addPoly(r.name, r.cls, roadEnd(r.from), r.via, roadEnd(r.to)); if (r.kind) p.kind = r.kind; }
  // ---------------------------------------------------------------- Marina City streets
  // The map file draws the city's roads as lines, and each district has its own street grid. Here the lines
  // are cut where they cross, junctions are made at every crossing (close crossings share one), streets
  // are kept clear of expressways and water, loose ends are trimmed, and each piece becomes a road.
  const LINKS_END = polys.length; // roads up to here are the link; Marina City's follow
  if (MC) {
    const JUNC = .75;             // crossings closer than this (blocks) share a junction
    const endPos = e => typeof e === "string" ? J[e] : mcW(e);
    // 1. the drawn roads, as dense curves
    const lines = [];
    const curve = pts => spline(pts.map(q => [q[0] * B, q[1] * B]), 160).map(q => [q.x / B, q.y / B]);
    for (const r of MC.roads) {
      const pts = r.line.map(endPos);
      lines.push({ name: r.name, cls: r.cls, kind: r.kind || null, pts: pts.length > 2 ? curve(pts) : pts, ends: [typeof r.line[0] === "string" ? r.line[0] : null, typeof r.line[r.line.length - 1] === "string" ? r.line[r.line.length - 1] : null], drawn: true });
    }
    // spatial hash of drawn segments (for clearances while laying the grids)
    const SH = new Map(), shKey = (i, j) => i + "," + j;
    const segsOf = l => l.pts.slice(1).map((q, k) => ({ l, x1: l.pts[k][0], y1: l.pts[k][1], x2: q[0], y2: q[1] }));
    const hashSeg = (sg, m) => { for (let j = Math.floor(Math.min(sg.y1, sg.y2) - m); j <= Math.floor(Math.max(sg.y1, sg.y2) + m); j++) for (let i = Math.floor(Math.min(sg.x1, sg.x2) - m); i <= Math.floor(Math.max(sg.x1, sg.x2) + m); i++) { const k = shKey(i, j); if (!SH.has(k)) SH.set(k, []); SH.get(k).push(sg); } };
    for (const l of lines) for (const sg of segsOf(l)) hashSeg(sg, 1.5);
    const dSeg = (sg, x, y) => { const dx = sg.x2 - sg.x1, dy = sg.y2 - sg.y1, t = clamp(((x - sg.x1) * dx + (y - sg.y1) * dy) / (dx * dx + dy * dy || 1), 0, 1); return Math.hypot(x - sg.x1 - dx * t, y - sg.y1 - dy * t); };
    // water near each half-block (streets keep half a block clear of it)
    const rWet = new Uint8Array(RW * RH), rNearWet = new Uint8Array(RW * RH);
    for (let b = 0; b < RH; b++) for (let a = 0; a < RW; a++) if (water((RX0 + (a + .5) / RAS) * B, (RY0 + (b + .5) / RAS) * B)) rWet[b * RW + a] = 1;
    for (let b = 1; b < RH - 1; b++) for (let a = 1; a < RW - 1; a++) { const k = b * RW + a; rNearWet[k] = rWet[k] | rWet[k - 1] | rWet[k + 1] | rWet[k - RW] | rWet[k + RW]; }
    // may a district street run through (x, y), heading at angle `a`?
    const streetOK = (x, y, a, d) => {
      const rk = rIdx(x, y);
      if (rk < 0 || rDist[rk] < 0 || MDIST[rDist[rk]] !== d || rNearWet[rk] || landmarkAt(x, y, .3)) return false;
      for (const sg of SH.get(shKey(Math.floor(x), Math.floor(y))) || []) {
        const dd = dSeg(sg, x, y);
        if (sg.l.cls === 3 && dd < .95) return false; // keep clear of expressways
        if (dd < 1.05) { const sa = Math.atan2(sg.y2 - sg.y1, sg.x2 - sg.x1), da = Math.abs(Math.sin(sa - a)); if (da < .45) return false; } // nor run alongside a main road
      }
      return true;
    };
    // 2. each district's street grid: two families of parallel lines, kept where the district is
    const STREETS = {
      orchard: ["Scotts Road", "Paterson Road", "Cairnhill Road", "Killiney Road", "Emerald Hill Road", "Somerset Road", "Grange Road", "Cuppage Road", "Penang Road", "Tanglin Road"],
      civic: ["Stamford Road", "Coleman Street", "Hill Street", "St Andrew's Road", "Armenian Street", "Canning Rise", "Fort Canning Road", "Connaught Drive"],
      bugis: ["Middle Road", "Waterloo Street", "Queen Street", "Bencoolen Street", "Prinsep Street", "Albert Street", "Arab Street", "Haji Lane", "Bussorah Street", "Rochor Road", "Jalan Sultan", "Ophir Road"],
      littleindia: ["Serangoon Road", "Dunlop Street", "Dickson Road", "Campbell Lane", "Kerbau Road", "Belilios Road", "Hindoo Road", "Desker Road", "Rowell Road", "Race Course Road"],
      marinacentre: ["Temasek Avenue", "Raffles Avenue", "Esplanade Drive", "Temasek Boulevard", "Fountain Lane", "Marina Link"],
      raffles: ["Robinson Road", "Cecil Street", "Market Street", "Church Street", "Chulia Street", "D'Almeida Street", "Phillip Street", "Boon Tat Street", "Telok Ayer Street", "Cross Street"],
      chinatown: ["Pagoda Street", "Temple Street", "Smith Street", "Trengganu Street", "Sago Street", "Mosque Street", "Club Street", "Ann Siang Road", "Keong Saik Road", "Neil Road"],
      tanjongpagar: ["Anson Road", "Wallich Street", "Peck Seah Street", "Gopeng Street", "Craig Road", "Duxton Road", "Tras Street", "Bernam Street"],
      marinasouth: ["Marina Gardens Drive", "Bayfront Avenue", "Sheares Avenue", "Marina Way", "Straits Boulevard"],
      tiongbahru: ["Seng Poh Road", "Eng Hoon Street", "Yong Siak Street", "Moh Guan Terrace", "Kim Pong Road", "Chay Yan Street", "Lim Liak Street", "Tiong Poh Road", "Guan Chuan Street", "Eng Watt Street"],
      rivervalley: ["Mohamed Sultan Road", "Martin Road", "Kim Yam Road", "Unity Street", "Jiak Kim Street", "Zion Road", "Kim Seng Road", "Institution Hill"],
      newton: ["Newton Road", "Kampong Java Road", "Bukit Timah Road", "Dunearn Road", "Cavenagh Road", "Goodwood Hill", "Mount Elizabeth", "Monk's Hill Road"],
      keppel: ["Keppel Terminal Road", "Cantonment Road", "Kampong Bahru Road", "Spottiswoode Park", "Everton Road", "Blair Road"]
    };
    for (const d of MDIST) {
      const [deg, sp] = d.grid, a0 = deg * Math.PI / 180, names = STREETS[d.id] || ["Lorong " + d.name];
      const cx = (d.box.x0 + d.box.x1) / 2, cy = (d.box.y0 + d.box.y1) / 2, R = Math.hypot(d.box.x1 - d.box.x0, d.box.y1 - d.box.y0) / 2 + 3;
      let n = 0;
      for (const a of [a0, a0 + Math.PI / 2]) {
        const ux = Math.cos(a), uy = Math.sin(a), vx = -uy, vy = ux, off = (hash(d.id.length, Math.round(deg), 3) - .5) * sp;
        for (let k = -Math.ceil(R / sp); k <= Math.ceil(R / sp); k++) {
          let run = null;
          const flush = () => { if (run && run.length > 1 && Math.hypot(run[1][0] - run[0][0], run[1][1] - run[0][1]) > 1.6) lines.push({ name: names[n++ % names.length], cls: 1, kind: null, pts: run, ends: [null, null], grid: d.id }); run = null; };
          for (let t = -R; t <= R; t += .25) {
            const x = cx + vx * (k * sp + off) + ux * t, y = cy + vy * (k * sp + off) + uy * t;
            if (streetOK(x, y, a, d)) { if (!run) run = [[x, y], [x, y]]; else run[1] = [x, y]; } else flush();
          }
          flush();
        }
      }
    }
    // 3. every crossing between lines (and every end that lands on another line) becomes a junction
    const all = []; // { l, k, x1..y2 }
    lines.forEach(l => { l.box = bbox(l.pts); l.pts.slice(1).forEach((q, k) => all.push({ l, k, x1: l.pts[k][0], y1: l.pts[k][1], x2: q[0], y2: q[1] })); });
    const G2 = new Map();
    for (const sg of all) for (let j = Math.floor(Math.min(sg.y1, sg.y2) / 2); j <= Math.floor(Math.max(sg.y1, sg.y2) / 2); j++) for (let i = Math.floor(Math.min(sg.x1, sg.x2) / 2); i <= Math.floor(Math.max(sg.x1, sg.x2) / 2); i++) { const kk = i + "," + j; if (!G2.has(kk)) G2.set(kk, []); G2.get(kk).push(sg); }
    const hits = []; // { x, y, refs: [[line, param]] }  param = segment index + t
    const joinable = (a, b) => !(a.kind === "tunnel" || b.kind === "tunnel" || ((a.kind === "bridge") !== (b.kind === "bridge")) || (a.cls === 3 && b.cls === 1) || (a.cls === 1 && b.cls === 3));
    for (const [ck, cell] of G2) for (let p = 0; p < cell.length; p++) for (let q = p + 1; q < cell.length; q++) {
      const s1 = cell[p], s2 = cell[q];
      if (s1.l === s2.l || !joinable(s1.l, s2.l)) continue;
      const dx1 = s1.x2 - s1.x1, dy1 = s1.y2 - s1.y1, dx2 = s2.x2 - s2.x1, dy2 = s2.y2 - s2.y1, den = dx1 * dy2 - dy1 * dx2;
      if (Math.abs(den) < 1e-9) continue;
      const t = ((s2.x1 - s1.x1) * dy2 - (s2.y1 - s1.y1) * dx2) / den, u = ((s2.x1 - s1.x1) * dy1 - (s2.y1 - s1.y1) * dx1) / den;
      if (t < 0 || t > 1 || u < 0 || u > 1) continue;
      const hx = s1.x1 + dx1 * t, hy = s1.y1 + dy1 * t;
      if (Math.floor(hx / 2) + "," + Math.floor(hy / 2) !== ck) continue; // count each crossing once, in the cell it falls in
      hits.push({ x: s1.x1 + dx1 * t, y: s1.y1 + dy1 * t, refs: [[s1.l, s1.k + t], [s2.l, s2.k + u]] });
    }
    const ptAt = (l, par) => { const k = Math.max(0, Math.min(l.pts.length - 2, Math.floor(par))), t = par - k, a = l.pts[k], b = l.pts[k + 1]; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; };
    // ends: named county junctions, ends that meet other ends, ends that land on another line
    const project = (l, x, y) => { let best = null; l.pts.slice(1).forEach((q, k) => { const p0 = l.pts[k], dx = q[0] - p0[0], dy = q[1] - p0[1], t = clamp(((x - p0[0]) * dx + (y - p0[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1), d = Math.hypot(x - p0[0] - dx * t, y - p0[1] - dy * t); if (!best || d < best.d) best = { d, par: k + t }; }); return best; };
    for (const l of lines) for (const e of [0, 1]) {
      const [x, y] = e ? l.pts[l.pts.length - 1] : l.pts[0], par = e ? l.pts.length - 1 : 0;
      if (l.ends[e]) { hits.push({ x, y, refs: [[l, par]], key: l.ends[e] }); continue; }
      const refs = [[l, par]];
      for (const o of lines) {
        // ends join anything of a suitable class, but a bridge or tunnel only at its own ends
        if (o === l || (o.cls === 3 && l.cls === 1) || (o.cls === 1 && l.cls === 3) || x < o.box.x0 - 1 || x > o.box.x1 + 1 || y < o.box.y0 - 1 || y > o.box.y1 + 1) continue;
        const pr = project(o, x, y);
        if (!pr || pr.d >= JUNC) continue;
        if (o.kind && pr.par > .05 && pr.par < o.pts.length - 1.05) continue;
        refs.push([o, pr.par]);
      }
      if (refs.length > 1) { // the end snaps onto the most important road it lands on
        const [o, par] = refs.slice(1).reduce((b, r) => !b || r[0].cls > b[0].cls ? r : b, null), [sx, sy] = ptAt(o, par);
        hits.push({ x: sx, y: sy, refs, end: true });
      }
    }
    // 4. close hits share one junction
    const parent = hits.map((h, k) => k), find = k => parent[k] === k ? k : (parent[k] = find(parent[k]));
    const HG = new Map();
    hits.forEach((h, k) => { const kk = Math.floor(h.x / JUNC) + "," + Math.floor(h.y / JUNC); if (!HG.has(kk)) HG.set(kk, []); HG.get(kk).push(k); });
    hits.forEach((h, k) => { for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) for (const m of HG.get((Math.floor(h.x / JUNC) + di) + "," + (Math.floor(h.y / JUNC) + dj)) || []) if (m < k && Math.hypot(hits[m].x - h.x, hits[m].y - h.y) < JUNC) parent[find(k)] = find(m); });
    const groups = new Map();
    hits.forEach((h, k) => { const r = find(k); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(h); });
    let jn = 0;
    const lineCuts = new Map(); // line → [{ par, key }]
    for (const hs of groups.values()) {
      const named = hs.find(h => h.key), key = named ? named.key : "mc" + jn++;
      // the junction sits at its most important crossing, so main roads run straight through it
      if (!named) { const top = hs.reduce((b, h) => { const w = h.refs.reduce((s, [l]) => s + l.cls * l.cls, 0) + (h.refs.length > 1 ? (h.end ? 5 : 6) : 0); return !b || w > b.w ? { h, w } : b; }, null).h; J[key] = [top.x, top.y]; }
      for (const h of hs) for (const [l, par] of h.refs) { if (!lineCuts.has(l)) lineCuts.set(l, []); lineCuts.get(l).push({ par, key }); }
    }
    // 5. split each line at its junctions; loose ends become dead ends, short ones are trimmed
    const edges = [];
    for (const l of lines) {
      // cuts in order along the line; several in a row at the same junction become one, spanning them all
      const cuts = [];
      for (const c of (lineCuts.get(l) || []).sort((a, b) => a.par - b.par)) {
        const last = cuts[cuts.length - 1];
        if (last && last.key === c.key) last.out = c.par; else cuts.push({ key: c.key, par: c.par, out: c.par });
      }
      const ends = [{ par: 0, out: 0, key: null }, ...cuts, { par: l.pts.length - 1, out: l.pts.length - 1, key: null }];
      for (let k = 0; k + 1 < ends.length; k++) {
        const a = { key: ends[k].key, par: ends[k].out }, b = ends[k + 1];
        if (a.key && a.key === b.key) continue;
        const pa = a.key ? J[a.key] : ptAt(l, a.par), pb = b.key ? J[b.key] : ptAt(l, b.par);
        // the shape between the ends, minus points so near an end (a junction may have moved a little) that the curve would double back
        const mid = []; for (let m = Math.ceil(a.par + 1e-6); m < b.par - 1e-6; m++) { const q = l.pts[m]; if (Math.hypot(q[0] - pa[0], q[1] - pa[1]) > .7 && Math.hypot(q[0] - pb[0], q[1] - pb[1]) > .7) mid.push(q); }
        let len = 0; const chain = [pa, ...mid, pb]; for (let m = 1; m < chain.length; m++) len += Math.hypot(chain[m][0] - chain[m - 1][0], chain[m][1] - chain[m - 1][1]);
        if (len < .3) continue;
        edges.push({ l, a: a.key, b: b.key, pa, pb, mid, len });
      }
    }
    // trim loose ends: streets lose short stubs; anything else with a loose end becomes a dead end
    let changed = true;
    while (changed) {
      changed = false;
      const deg = new Map(); for (const e of edges) for (const k of [e.a, e.b]) if (k) deg.set(k, (deg.get(k) || 0) + 1);
      for (let n = edges.length - 1; n >= 0; n--) {
        const e = edges[n], loose = (!e.a || !e.b) || deg.get(e.a) === 1 || deg.get(e.b) === 1;
        if (!loose || J[e.a] && !e.a.startsWith("mc") && !e.b) continue;
        const both = !e.a && !e.b;
        if (both || (e.l.cls === 1 && e.len < 2.5) || (e.l.cls > 1 && e.len < 3.2 && (!e.a || !e.b))) { edges.splice(n, 1); changed = true; }
      }
    }
    // keep only what can be reached from the rest of the county (through the link's junctions)
    {
      const up = new Map(), f = k => { while (up.get(k) !== k) { up.set(k, up.get(up.get(k))); k = up.get(k); } return k; };
      const node = (e, s) => e[s] || "loose" + edges.indexOf(e) + s;
      for (const e of edges) for (const s of ["a", "b"]) if (!up.has(node(e, s))) up.set(node(e, s), node(e, s));
      for (const e of edges) up.set(f(node(e, "a")), f(node(e, "b")));
      const roots = new Set(edges.flatMap(e => [e.a, e.b]).filter(k => k && !k.startsWith("mc")).map(k => f(k)));
      for (let n = edges.length - 1; n >= 0; n--) if (!roots.has(f(node(edges[n], "a")))) edges.splice(n, 1);
    }
    // 6. lay the roads
    let dn = 0;
    const seen = new Set(), byKey = new Map();
    for (const e of edges) {
      for (const s of ["a", "b"]) if (!e[s]) { const k = "mcD" + dn++; J[k] = s === "a" ? e.pa : e.pb; e[s] = k; if (e.l.cls === 1) culdesacs.push(k); }
      const pk = [e.a, e.b].sort().join("|");
      if (e.a === e.b || seen.has(pk)) continue;
      seen.add(pk);
      const step = e.l.drawn ? Math.max(1, Math.round(1 / Math.max(.2, e.len / Math.max(1, e.mid.length + 1)))) : 0;
      const ctrl = e.l.drawn ? e.mid.filter((q, m) => m % Math.max(1, Math.round(e.mid.length / Math.max(1, Math.round(e.len)))) === 0) : [];
      const p = addPoly(e.l.name, e.l.cls, e.a, ctrl, e.b, e.l.drawn ? 34 : 110);
      if (e.l.kind) p.kind = e.l.kind;
      p.urban = true; p.marina = true;
      for (const k of [e.a, e.b]) { if (!byKey.has(k)) byKey.set(k, []); byKey.get(k).push(p); }
    }
    // named junctions
    for (const [nm, spec] of Object.entries(MC.named || {})) {
      const at = mcW(spec.at); let best = null, bd = Infinity;
      for (const [k, ps] of byKey) if (ps.some(p => p.name === spec.road) && k.startsWith("mc")) { const n = J[k], d = Math.hypot(n[0] - at[0], n[1] - at[1]); if (d < bd) { bd = d; best = k; } }
      if (best) alias[nm] = best;
    }
    // 7. traffic lights where main roads meet; the fountain roundabout
    const ronds = (MC.roundabouts || []).map(mcW);
    for (const [k, ps] of byKey) {
      if (!k.startsWith("mc") || k.startsWith("mcD")) continue;
      const n = J[k];
      if (ronds.some(r => Math.hypot(r[0] - n[0], r[1] - n[1]) < 1.6)) { miniRb.push({ key: k, x: n[0] * B, y: n[1] * B, r: 104, isl: 60, plaza: true }); continue; }
      const majors = new Set(ps.filter(p => p.cls >= 2).map(p => p.name));
      if (majors.size < 2 || ps.length < 3) continue; // a road that only changes its name here needs no lights
      const pn = pnodes.get(k), top = [...ps].sort((a, b) => b.cls - a.cls || b.len - a.len)[0];
      signals.set(k, { key: k, x: pn.x, y: pn.y, off: hash(Math.round(n[0] * 10), Math.round(n[1] * 10), 5) * 26, main: new Set(ps.filter(p => p.name === top.name).map(p => p.id)) });
    }
  }
  const armCache = new Map();
  function sigArms(key) { // the roads meeting at a signalised junction: direction out of it and half width
    if (armCache.has(key)) return armCache.get(key);
    const n = pnodes.get(key), arms = [];
    for (const o of n.adj) {
      const pts = o.fwd ? o.p.pts : [...o.p.pts].reverse(), q = pts.find(q => Math.hypot(q.x - n.x, q.y - n.y) > 80) || pts[pts.length - 1];
      arms.push({ a: Math.atan2(q.y - n.y, q.x - n.x), hw: HW[o.p.cls], main: o.p.arterial });
    }
    armCache.set(key, arms);
    return arms;
  }
  function sigState(key, main, t) {
    const s = signals.get(key), k = (t + s.off) % 26;
    if (main) return k < 11 ? "g" : k < 13 ? "y" : "r";
    return k >= 14 && k < 23 ? "g" : k >= 23 && k < 25 ? "y" : "r";
  }
  // spatial index of segments by block
  const polyIndex = new Array(cols * rows), NOSEGS = [];
  for (const p of polys) {
    let cum = 0;
    for (let k = 1; k < p.pts.length; k++) {
      const q0 = p.pts[k - 1], q1 = p.pts[k], len = Math.hypot(q1.x - q0.x, q1.y - q0.y);
      const sg = { p, k, x1: q0.x, y1: q0.y, x2: q1.x, y2: q1.y, hw: HW[p.cls], cls: p.cls, cum, len, butt: (k === 1 && p.da >= 0) || (k === p.pts.length - 1 && p.db >= 0) };
      cum += len;
      const m = HW[p.cls] + 40;
      for (let j = Math.floor((Math.min(q0.y, q1.y) - m) / B); j <= Math.floor((Math.max(q0.y, q1.y) + m) / B); j++)
        for (let i = Math.floor((Math.min(q0.x, q1.x) - m) / B); i <= Math.floor((Math.max(q0.x, q1.x) + m) / B); i++) {
          if (i < 0 || j < 0 || i >= cols || j >= rows) continue;
          const key = j * cols + i;
          (polyIndex[key] || (polyIndex[key] = [])).push(sg);
        }
    }
  }
  const segsAt = (i, j) => i < 0 || j < 0 || i >= cols || j >= rows ? NOSEGS : polyIndex[j * cols + i] || NOSEGS;
  function segDist(sg, x, y) {
    const dx = sg.x2 - sg.x1, dy = sg.y2 - sg.y1, l2 = dx * dx + dy * dy || 1;
    const t = clamp(((x - sg.x1) * dx + (y - sg.y1) * dy) / l2, 0, 1);
    return { d: Math.hypot(x - sg.x1 - dx * t, y - sg.y1 - dy * t), t };
  }
  function polyAt(x, y, m = 0, open = false) { // open: only roads open to the sky (not deep inside a tunnel)
    let best = 0;
    for (const sg of segsAt(Math.floor(x / B), Math.floor(y / B))) {
      if (sg.cls <= best) continue;
      const { d, t } = segDist(sg, x, y);
      if (d >= sg.hw + m) continue;
      if (open && sg.p.kind === "tunnel") { const a = sg.cum + t * sg.len; if (Math.min(a, sg.p.len - a) > PORTAL_CLEAR) continue; }
      best = sg.cls;
    }
    return best;
  }
  // ---------------------------------------------------------------- tunnels
  // A tunnel road runs under the ground: from above you see the mountain (crags may sit over it); inside,
  // its walls are solid. tunnelAt() says whether a point is in a tunnel's band and how deep in it is.
  const PORTAL_CLEAR = 170, TUNNEL_WALL = 6;
  function tunnelAt(x, y) {
    let best = null;
    for (const sg of segsAt(Math.floor(x / B), Math.floor(y / B))) {
      if (sg.p.kind !== "tunnel") continue;
      const { d, t } = segDist(sg, x, y);
      if (d > sg.hw + 36 || (best && d >= best.d)) continue;
      const along = sg.cum + t * sg.len;
      best = { p: sg.p, d, along, depth: Math.min(along, sg.p.len - along), hw: sg.hw, a: Math.atan2(sg.y2 - sg.y1, sg.x2 - sg.x1) };
    }
    return best;
  }
  function polyName(x, y, m = 0) {
    for (const sg of segsAt(Math.floor(x / B), Math.floor(y / B))) if (segDist(sg, x, y).d < sg.hw + m) return sg.p.name;
    return null;
  }
  function nearestPoly(x, y, maxD = 600) {
    let best = null;
    const r = Math.ceil(maxD / B);
    for (let j = Math.floor(y / B) - r; j <= Math.floor(y / B) + r; j++) for (let i = Math.floor(x / B) - r; i <= Math.floor(x / B) + r; i++)
      for (const sg of segsAt(i, j)) {
        const { d, t } = segDist(sg, x, y);
        if (d < maxD && (!best || d < best.d)) best = { d, p: sg.p, k: sg.k, x: sg.x1 + (sg.x2 - sg.x1) * t, y: sg.y1 + (sg.y2 - sg.y1) * t };
      }
    return best;
  }
  // overhead direction signs, squared up to the road beneath
  const SIGNS = (MD.signs || []).map(([x, y, text]) => {
    const np = nearestPoly(x * B, y * B, 500);
    if (!np) return null;
    const q0 = np.p.pts[np.k - 1], q1 = np.p.pts[np.k];
    return { x: np.x, y: np.y, a: Math.atan2(q1.y - q0.y, q1.x - q0.x), hw: HW[np.p.cls], text, road: np.p.name };
  }).filter(Boolean);
  const laneCache = new Map();
  function polyLane(p, fwd, lane) { // lane centre points, travelling a→b if fwd, offset to the driver's right
    const key = p.id + (fwd ? "f" : "r") + lane;
    let out = laneCache.get(key);
    if (out) return out;
    const pts = fwd ? p.pts : p.pts.slice().reverse(), o = laneOffset(p.cls, lane);
    out = pts.map((q, k) => {
      const a = pts[Math.max(0, k - 1)], b = pts[Math.min(pts.length - 1, k + 1)], l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      return { x: q.x - (b.y - a.y) / l * o, y: q.y + (b.x - a.x) / l * o };
    });
    laneCache.set(key, out);
    return out;
  }

  // edge from node (i,j) in direction d (0 E, 1 S, 2 W, 3 N): grid streets only
  const edge = (i, j, d) => d === 0 ? hroad(i, j) : d === 1 ? vroad(i, j) : d === 2 ? hroad(i - 1, j) : vroad(i, j - 1);
  // a curved road leaving grid node (i,j) in direction d
  const attach = (i, j, d) => attachMap.get(i + "," + j + "," + d) || null;
  // any road (grid or curved) leaving (i,j) in direction d → its class
  const link = (i, j, d) => edge(i, j, d) || (attach(i, j, d) ? attach(i, j, d).p.cls : 0);
  const nodeClass = (i, j) => Math.max(link(i, j, 0), link(i, j, 1), link(i, j, 2), link(i, j, 3));
  const nodeHW = (i, j) => HW[nodeClass(i, j)];
  const branches = (i, j) => (link(i, j, 0) ? 1 : 0) + (link(i, j, 1) ? 1 : 0) + (link(i, j, 2) ? 1 : 0) + (link(i, j, 3) ? 1 : 0);
  const crossHW = (i, j, d) => HW[Math.max(link(i, j, (d + 1) % 4), link(i, j, (d + 3) % 4))] || 0;
  function roadAt(x, y, m = 0) {
    const i = Math.round(x / B), j = Math.floor(y / B);
    let c = vroad(i, j);
    if (c && Math.abs(x - i * B) < HW[c] + m) return c;
    const jj = Math.round(y / B), ii = Math.floor(x / B);
    c = hroad(ii, jj);
    if (c && Math.abs(y - jj * B) < HW[c] + m) return c;
    const h = nodeHW(i, jj);
    if (h && Math.abs(x - i * B) < h + m && Math.abs(y - jj * B) < h + m) return 1;
    if (miniAt(x, y, m)) return 1;
    if (roundabouts.size && roundabouts.has(i + "," + jj) && Math.hypot(x - i * B, y - jj * B) < RB + m) return 2;
    return polyAt(x, y, m);
  }
  function sidewalkAt(x, y) {
    if (!urban(region(Math.floor(x / B), Math.floor(y / B)))) return false;
    return !roadAt(x, y) && roadAt(x, y, SIDEWALK) > 0;
  }
  function surface(x, y) {
    if (roadAt(x, y)) return "road";
    const i = Math.floor(x / B), j = Math.floor(y / B), r = region(i, j);
    if (r === "airport") return "road";
    if (onPier(x, y)) return "road";
    if (urban(r)) return "pave";
    if (r === "beach") return "sand";
    if (r === "desert") return "sand";
    if (r === "mountain") return elev(x, y) > .12 ? "rock" : "sand";
    return "grass";
  }
  function laneOffset(c, lane) { return c === 3 ? (lane ? 38 : 14) : c === 2 ? (lane ? 34 : 12) : 15; }

  // ---------------------------------------------------------------- names
  const ord = n => n + (n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th");
  function streetName(x, y) {
    const pn = polyName(x, y, SIDEWALK);
    if (pn && !vroad(Math.round(x / B), Math.floor(y / B)) && !hroad(Math.floor(x / B), Math.round(y / B))) return pn;
    const i = Math.round(x / B), j = Math.round(y / B), fi = Math.floor(x / B), fj = Math.floor(y / B);
    const dv = Math.abs(x - i * B), dh = Math.abs(y - j * B);
    const vc = vroad(i, fj), hc = hroad(fi, j);
    const useV = vc && dv < HW[vc] + SIDEWALK && (!hc || dv < dh);
    const useH = hc && dh < HW[hc] + SIDEWALK;
    const town = townAt(fi, fj);
    if (useV) {
      if (town) return i === Math.round((town.x0 + town.x1) / 2) ? "Main Street" : ST_V[mod(i, ST_V.length)] + " Road";
      if (inCity(i - 1, fj) || inCity(i, fj)) return (i - CITY.x0) % 8 === 0 ? AVE_V[(i - CITY.x0) / 8] : ST_V[mod(i - CITY.x0, ST_V.length)] + " Street";
      return vc === 2 ? "Route " + (1 + mod(i - CITY.x0, 256) / 32 * 2 | 0) : "County Road " + (100 + (i >> 4));
    }
    if (useH) {
      if (town) return town.name + " " + ord(1 + j - town.y0) + " St";
      if (inCity(fi, j - 1) || inCity(fi, j)) return (j - CITY.y0) % 8 === 0 ? AVE_H[(j - CITY.y0) / 8] : ord(1 + j - CITY.y0) + " Street";
      return hc === 2 ? "Highway " + (10 + mod(j - CITY.y0, 192) / 32 * 10) : "County Road " + (200 + (j >> 4));
    }
    return null;
  }
  function district(x, y) {
    const i = Math.floor(x / B), j = Math.floor(y / B), r = region(i, j);
    if (onPier(x, y)) return "Sundown Pier";
    { const tn = tunnelAt(x, y); if (tn && tn.depth > 30 && tn.d < tn.hw + 10) return tn.p.name; }
    if (water(x, y)) { for (const sg of segsAt(i, j)) if ((sg.p.kind === "bridge" || sg.p.kind === "causeway") && segDist(sg, x, y).d < sg.hw + 10) return sg.p.name; }
    if (water(x, y)) { const wb = waterBodyAt(x, y); return wb ? wb.name : ocean(x, y) ? MD.coast.name : inLake(x, y) ? MD.lake.name : MD.river.name; }
    if (r === "beach") { const b = MD.beaches.find(b => i >= b.x0 && i < b.x1); return b ? b.name : "Sundown Coast"; }
    if (r === "town") return townAt(i, j).name;
    if (r === "airport") return AIRPORT.name;
    if (r === "forest") return "Pinewood Forest";
    if (r === "desert") return "Redrock Desert";
    if (r === "ocean") return waterBodyAt(x, y) ? waterBodyAt(x, y).name : MD.coast.name;
    if (r === "mountain" || r === "plain") return terrainAt(i + .5, j + .5).name;
    return cityDistrict(i, j).name;
  }
  function area(x, y) { // broad area for HUD eyebrow
    const r = region(Math.floor(x / B), Math.floor(y / B));
    if (r === "mountain" || r === "plain") return terrainAt(Math.floor(x / B) + .5, Math.floor(y / B) + .5).area;
    { const tn = tunnelAt(x, y); if (tn && tn.depth > 30 && tn.d < tn.hw + 10) return tn.p.marina ? "MARINA CITY" : "REDROCK RANGE"; }
    { const wb = water(x, y) || r === "ocean" ? waterBodyAt(x, y) : null; if (wb) return wb.id === "strait" ? "THE STRAIT" : inMarina(x / B, y / B) ? "MARINA CITY" : wb.name.toUpperCase(); }
    if (r === "ocean") return x / B > 311 ? "EAST OF THE STRAIT" : "SUNDOWN BAY";
    if (r === "city" && inMarina(x / B, y / B)) return "MARINA CITY";
    if (x / B > 311 && r !== "city" && r !== "town") return "EAST OF THE STRAIT";
    return r === "forest" ? "WESTERN HIGHLANDS" : r === "desert" || r === "airport" ? "EASTERN BADLANDS" : r === "town" ? "COUNTY TOWN" : "PALM CITY";
  }

  // ---------------------------------------------------------------- stunts, packages, pickups
  const STUNTS = [
    { id: "s1", x: 204 * B, y: 48.2 * B, a: 0, name: "Runway Rocket" },
    { id: "s2", x: 224 * B, y: 53.4 * B, a: Math.PI, name: "Hangar Hop" },
    { id: "s3", x: 226 * B, y: 72 * B + 190, a: 0, name: "Mesa Leap" },
    { id: "s4", x: 240 * B, y: 88 * B + 190, a: Math.PI, name: "Badlands Bounce" },
    { id: "s5", x: 230 * B + 190, y: 124 * B, a: -Math.PI / 2, name: "Coyote Canyon" },
    { id: "s6", x: 50 * B, y: 40 * B + 190, a: Math.PI, name: "Timberline Launch" },
    { id: "s7", x: 110 * B, y: 170.6 * B, a: 0, name: "Boardwalk Bash" },
    { id: "s8", x: 202 * B + 160, y: 130 * B, a: 0, name: "County Line Kicker" }
  ];
  const stuntNear = (i, j) => STUNTS.filter(s => Math.abs(s.x - (i + .5) * B) < B * 1.6 && Math.abs(s.y - (j + .5) * B) < B * 1.6);

  function spotNear(i, j, k) { // a sidewalk/shoulder spot by a road node
    if (!nodeClass(i, j)) return null;
    const h = nodeHW(i, j) + 10, sx = hash(i, j, k) > .5 ? 1 : -1, sy = hash(i, j, k + 1) > .5 ? 1 : -1;
    const p = { x: i * B + sx * h, y: j * B + sy * h };
    return water(p.x, p.y) ? null : p;
  }
  function spotPoly(k) { // beside a curved road
    const p = polys[Math.floor(hash(k, 17, 3) * LEGACY_POLYS)], q = p.pts[Math.floor(hash(k, 19, 5) * p.pts.length)];
    const a = hash(k, 23, 7) * Math.PI * 2, d = HW[p.cls] + 24;
    const pt = { x: q.x + Math.cos(a) * d, y: q.y + Math.sin(a) * d };
    return water(pt.x, pt.y) || oldPolyAt(pt.x, pt.y, 6) ? null : pt;
  }
  // only the roads that existed before the link to Marina City (keeps scattered things where they were)
  const oldPolyAt = (x, y, m) => segsAt(Math.floor(x / B), Math.floor(y / B)).some(sg => sg.p.id < LEGACY_POLYS && segDist(sg, x, y).d < sg.hw + m);
  // anything scattered that now sits on a newer road is moved to the nearest clear spot beside it
  function offNewRoad(pt) {
    const onNew = segsAt(Math.floor(pt.x / B), Math.floor(pt.y / B)).some(sg => sg.p.id >= LEGACY_POLYS && segDist(sg, pt.x, pt.y).d < sg.hw + 20);
    if (!onNew) return pt;
    for (let r = 60; r <= 480; r += 30) for (let k = 0; k < 16; k++) {
      const x = pt.x + Math.cos(k * Math.PI / 8) * r, y = pt.y + Math.sin(k * Math.PI / 8) * r;
      if (!water(x, y) && !roadAt(x, y, 22)) { pt.x = x; pt.y = y; return pt; }
    }
    return pt;
  }
  const LEG = MD.legacy; // scatter inside the original county only, so it stays as it was
  const packages = [];
  for (let k = 0; packages.length < 50 && k < 12000; k++) {
    const i = 2 + Math.floor(hash(k, 3, 11) * (LEG.cols - 4)), j = 2 + Math.floor(hash(k, 5, 13) * (LEG.rows - 4));
    const p = k % 2 ? spotPoly(k) : spotNear(i, j, k * 3);
    if (!p || packages.some(q => Math.abs(q.x - p.x) + Math.abs(q.y - p.y) < 20 * B)) continue;
    packages.push({ id: "pkg" + packages.length, ...p });
  }
  const PICKUP_KINDS = ["health", "armor", "pistol", "smg", "shotgun", "health", "cash", "rifle", "grenade", "armor"];
  const pickups = [];
  for (let k = 0; pickups.length < 70 && k < 4000; k++) {
    const i = 2 + Math.floor(hash(k, 7, 21) * (LEG.cols - 4)), j = 2 + Math.floor(hash(k, 9, 23) * (LEG.rows - 4));
    const r = region(i, j), urb = urban(r);
    if (!urb && hash(k, 1, 5) > .3) continue;
    const p = urb ? spotNear(i, j, k * 5 + 1) : spotPoly(k * 7 + 2);
    if (!p || pickups.some(q => Math.abs(q.x - p.x) + Math.abs(q.y - p.y) < 6 * B)) continue;
    pickups.push({ id: "pu" + pickups.length, kind: pick(PICKUP_KINDS, hash(k, 2, 9)), ...p });
  }
  for (const p of [...packages, ...pickups]) offNewRoad(p);

  // ---------------------------------------------------------------- lots
  const PR = { pine: 7, oak: 8, palm: 4, bush: 0, cactus: 4, rock: 8, lamp: 2, bench: 0, hydrant: 2, bin: 3, umbrella: 0, towel: 0, planter: 6, fountain: 26, chimney: 9, pump: 4, plane: 34, tower: 0, wheel: 40, crane: 0, net: 0, stump: 3, log: 5, tent: 9 };
  const lotCache = new Map();
  function lotOrigin(i, j) { // → [ox, oy, width, height] in blocks
    if (inCity(i, j)) {
      const cx = (i - CITY.x0) >> 1, cy = (j - CITY.y0) >> 1, t = cellType(cx, cy);
      const x0 = CITY.x0 + 2 * cx, y0 = CITY.y0 + 2 * cy, a = i - x0, b = j - y0;
      if (t === 1) return [x0, y0, 2, 2];
      if (t === 2) return [x0, j, 2, 1];
      if (t === 3) return [i, y0, 1, 2];
      if (t === 4 && b === 0) return [x0, y0, 2, 1];
      if (t === 5 && a === 0) return [x0, y0, 1, 2];
    }
    return [i, j, 1, 1];
  }
  function lot(i, j) {
    i = clamp(i, 0, cols - 1);
    j = clamp(j, 0, rows - 1);
    const [ox, oy, sw, sh] = lotOrigin(i, j), key = ox + "," + oy;
    let L = lotCache.get(key);
    if (L) return L;
    L = makeLot(ox, oy, sw, sh, key);
    if (lotCache.size > 3000) lotCache.delete(lotCache.keys().next().value);
    lotCache.set(key, L);
    return L;
  }
  const CARPOOL = ["pico", "meridian", "meridian", "mesa", "comet", "stallion", "rancher", "boxvan", "pico", "meridian"];
  const PAINT = ["#db7053", "#69aaa2", "#edc668", "#7495ac", "#e5d9ba", "#ab6471", "#4c5a63", "#b9c2c4", "#3f6b4f", "#d9a05b", "#2f3b52", "#e8e4dc"];
  function makeLot(ox, oy, sw, sh, key) {
    const s = sw === 2 && sh === 2 ? 2 : 1;
    const L = { key, i: ox, j: oy, s, sw, sh, x: ox * B, y: oy * B, w: sw * B, h: sh * B, region: region(ox, oy), type: "wild", district: null, venue: venueBlock.get(key) || null, buildings: [], props: [], ground: [], parked: [], ramps: [] };
    let seed = 0;
    const r = () => hash(ox, oy, 1000 + seed++);
    const urb = urban(L.region);
    const edgeHW = side => {
      let c = 0;
      const n = side === "n" || side === "s" ? sw : sh;
      for (let k = 0; k < n; k++) c = Math.max(c, side === "n" ? hroad(ox + k, oy) : side === "s" ? hroad(ox + k, oy + sh) : side === "w" ? vroad(ox, oy + k) : vroad(ox + sw, oy + k));
      if (!c) for (let k = 1; k < 4 * n; k++) { // curved roads running along this edge
        const t = k / 4 * B;
        const [ex, ey] = side === "n" ? [L.x + t, L.y] : side === "s" ? [L.x + t, L.y + sh * B] : side === "w" ? [L.x, L.y + t] : [L.x + sw * B, L.y + t];
        c = Math.max(c, polyAt(ex, ey, 2));
      }
      return c ? HW[c] + (urb ? SIDEWALK : 8) : zoneAt(ox, oy) || inArt(ox, oy) ? 0 : (urb ? 10 : 2);
    };
    const iN = edgeHW("n"), iS = edgeHW("s"), iW = edgeHW("w"), iE = edgeHW("e");
    const inn = { x: L.x + iW, y: L.y + iN, w: sw * B - iW - iE, h: sh * B - iN - iS };
    L.inn = inn;
    const dry = (x, y, w, h) => !water(x, y) && !water(x + w, y) && !water(x, y + h) && !water(x + w, y + h) && !water(x + w / 2, y + h / 2);
    const bld = (x, y, w, h, style, o = {}) => {
      if (w < 8 || h < 8 || !dry(x - 4, y - 4, w + 8, h + 8)) return null;
      for (let a = 0; a <= 4; a++) for (let b2 = 0; b2 <= 4; b2++) if (polyAt(x + w * a / 4, y + h * b2 / 4, 16, true) || miniAt(x + w * a / 4, y + h * b2 / 4, 22)) return null;
      const b = { x, y, w, h, style, floors: 1, solid: true, ...o };
      L.buildings.push(b);
      return b;
    };
    const prop = (x, y, kind, o = {}) => {
      if (water(x, y) || roadAt(x, y, 6)) return;
      L.props.push({ x, y, kind, r: PR[kind] || 0, s: 1, a: 0, ...o });
    };
    const gnd = (x, y, w, h, kind, o = {}) => { if (kind === "stall" && (polyAt(x, y + h / 2, 16) || miniAt(x, y + h / 2, 16))) return; L.ground.push({ x, y, w, h, kind, ...o }); };
    const car = (x, y, a, model) => {
      if (water(x, y) || polyAt(x, y, 22) || miniAt(x, y, 22)) return;
      L.parked.push({ x, y, a, model: model || pick(CARPOOL, r()), color: pick(PAINT, r()), id: key + "#" + L.parked.length });
    };
    const parkingRow = (x, y, w, facing, n, chance = .6) => { // stalls along a row
      const step = 26;
      for (let k = 0; k * step + 20 < w && k < n; k++) {
        gnd(x + k * step, y, 1, 34, "stall");
        if (r() < chance) car(x + k * step + 13, y + 17, facing);
      }
      gnd(x + Math.floor(Math.min(n, w / step)) * step, y, 1, 34, "stall");
    };
    const trees = (n, kind, area = inn, pad = 10) => {
      for (let k = 0; k < n; k++) prop(area.x + pad + r() * (area.w - pad * 2), area.y + pad + r() * (area.h - pad * 2), kind, { s: .8 + r() * .6 });
    };
    const lamps = () => {
      if (!urb) return;
      for (const [x, y] of [[L.x + iW - 9, L.y + iN - 9], [L.x + sw * B - iE + 9, L.y + sh * B - iS + 9]]) prop(x, y, "lamp");
    };
    const notOnBuilding = p => !L.buildings.some(b => p.x > b.x - 6 && p.x < b.x + b.w + 6 && p.y > b.y - 6 && p.y < b.y + b.h + 6);
    const cleanProps = () => { L.props = L.props.filter(notOnBuilding); };

    const lmc = LM_CELLS.get(key);
    if (lmc) { L.ground.push(...lmc.g); L.buildings.push(...lmc.b); L.props.push(...lmc.p); L.zones = lmc.zones; }
    if (L.venue) {
      venueLot(L, inn, L.venue, { bld, prop, gnd, car, r, parkingRow, trees, lamps, dry });
      cleanProps();
      return L;
    }
    if (L.region === "city" && inMarina(ox + .5, oy + .5)) { // Marina City
      const d = marinaDistrict(ox + .5, oy + .5) || mDistrictAt(ox + .5, oy + .5);
      L.district = d.id;
      marinaLot(L, d, { bld, prop, gnd, car, r, parkingRow, trees, lamps, dry });
      return L;
    }
    if (L.region === "city" || L.region === "town") {
      const d = L.region === "city" ? cityDistrict(ox, oy) : { id: "town", plaza: "#c7bc9f", w: { houses: 5, shops: 2, park: 1, gas: 1 } };
      L.district = d.id;
      // riverside lots become promenades
      let wet = 0;
      for (let a = 0; a <= 4; a++) for (let b = 0; b <= 4; b++) if (water(inn.x + inn.w * a / 4, inn.y + inn.h * b / 4)) wet++;
      if (wet) L.type = "riverside";
      else if (zoneAt(ox, oy) && zoneAt(ox, oy).kind === "suburb") L.type = "suburb";
      else if (zoneAt(ox, oy) && zoneAt(ox, oy).kind === "oldtown") L.type = r() < .12 ? "park" : "oldtown";
      else if (s === 2) L.type = pick(d.big, r());
      else {
        const entries = Object.entries(d.w), total = entries.reduce((n, e) => n + e[1], 0);
        let roll = r() * total;
        L.type = entries.find(e => (roll -= e[1]) < 0)[0];
      }
      urbanLot(L, inn, d, { bld, prop, gnd, car, r, parkingRow, trees, lamps, dry });
      lamps();
      cleanProps();
      return L;
    }
    // ---------------- rural, beach, airport
    const stunts = stuntNear(ox, oy);
    const clear = (x, y) => !stunts.some(st => {
      const dx = x - st.x, dy = y - st.y, along = dx * Math.cos(st.a) + dy * Math.sin(st.a), across = -dx * Math.sin(st.a) + dy * Math.cos(st.a);
      return Math.abs(across) < 70 && along > -420 && along < 520;
    });
    const scatter = (n, kinds, pad = 12) => {
      for (let k = 0; k < n; k++) {
        const x = L.x + pad + r() * (B - pad * 2), y = L.y + pad + r() * (B - pad * 2), kind = pick(kinds, r());
        if (roadAt(x, y, 16) || !clear(x, y)) continue;
        prop(x, y, kind, { s: .75 + r() * .7 });
      }
    };
    for (const st of STUNTS) if (Math.floor(st.x / B) === ox && Math.floor(st.y / B) === oy) L.ramps.push(st);
    if (L.region === "forest") {
      const roll = r();
      if (roll < .035 && !roadAt(L.x + 160, L.y + 160, 120)) {
        L.type = "cabin";
        gnd(L.x + 90, L.y + 100, 150, 120, "dirt");
        bld(L.x + 110, L.y + 112, 76, 58, "cabin", { floors: 1 });
        prop(L.x + 210, L.y + 150, "log");
        scatter(16, ["pine", "pine", "oak"]);
      } else if (roll < .07) {
        L.type = "camp";
        gnd(L.x + 100, L.y + 100, 120, 110, "dirt");
        prop(L.x + 130, L.y + 140, "tent");
        prop(L.x + 185, L.y + 160, "tent", { a: 1 });
        prop(L.x + 160, L.y + 190, "stump");
        scatter(14, ["pine", "oak", "pine"]);
      } else scatter(22 + Math.floor(r() * 16), ["pine", "pine", "pine", "oak", "bush", "rock"]);
      L.props = L.props.filter(p => notOnBuilding(p) && !(L.type !== "wild" && p.x > L.x + 90 && p.x < L.x + 245 && p.y > L.y + 95 && p.y < L.y + 225 && p.kind !== "tent" && p.kind !== "log" && p.kind !== "stump"));
    } else if (L.region === "desert") {
      const roll = r();
      if (roll < .05 && !roadAt(L.x + 160, L.y + 160, 140) && clear(L.x + 160, L.y + 160)) {
        L.type = "mesa";
        const w = 120 + r() * 100, h = 100 + r() * 90;
        bld(L.x + 160 - w / 2, L.y + 160 - h / 2, w, h, "mesa", { floors: 3 });
        scatter(5, ["rock", "cactus"]);
      } else if (roll < .07 && !roadAt(L.x + 160, L.y + 160, 110)) {
        L.type = "shack";
        gnd(L.x + 100, L.y + 110, 130, 100, "dirt");
        bld(L.x + 120, L.y + 125, 62, 44, "shack");
        scatter(6, ["cactus", "rock"]);
      } else scatter(5 + Math.floor(r() * 9), ["cactus", "cactus", "rock", "bush"]);
      L.props = L.props.filter(notOnBuilding);
    } else if (L.region === "mountain") {
      // crags where the ground is high, boulders and scrub on the slopes; low saddles stay open
      L.type = "mountain";
      const e = elev(L.x + 160, L.y + 160), n = e > .72 ? 3 : e > .5 ? 2 : e > .3 ? 1 : 0;
      for (let k = 0; k < n; k++) {
        const w = 70 + r() * (60 + 110 * e), h = 64 + r() * (50 + 100 * e);
        const x = L.x + 8 + r() * Math.max(1, B - w - 50), y = L.y + 8 + r() * Math.max(1, B - h - 50);
        if (polyAt(x + w / 2, y + h / 2, Math.max(w, h) / 2 + 40, true)) continue;
        bld(x, y, w, h, "crag", { floors: 3 + Math.round(elev(x + w / 2, y + h / 2) * 10) });
      }
      scatter(3 + Math.floor(r() * (5 + 8 * (1 - e))), ["rock", "rock", "rock", "bush", "cactus"]);
      L.props = L.props.filter(p => notOnBuilding(p) && !water(p.x, p.y));
    } else if (L.region === "plain") {
      // open country east of the Strait: grass, scattered trees, the odd farm
      const roll = r();
      if (roll < .03 && !roadAt(L.x + 160, L.y + 160, 120)) {
        L.type = "farm";
        gnd(L.x + 70, L.y + 90, 190, 150, "dirt");
        bld(L.x + 100, L.y + 110, 70, 50, "ranch");
        prop(L.x + 220, L.y + 200, "log");
        scatter(6, ["oak", "palm", "bush"]);
      } else scatter(6 + Math.floor(r() * 12), ["oak", "oak", "palm", "bush", "bush", "rock"]);
      L.props = L.props.filter(notOnBuilding);
    } else if (L.region === "beach") {
      L.type = "beach";
      for (let k = 0; k < 7; k++) {
        const x = L.x + 20 + r() * 280, y = L.y + 40 + r() * 260;
        if (!clear(x, y) || water(x, y + 30) || onPier(x, y)) continue;
        if (r() < .6) { prop(x, y, "umbrella", { c: pick(["#e6735c", "#5fb3ad", "#f0c75e", "#e9e2cf"], r()) }); prop(x + 14, y + 8, "towel", { c: pick(["#d95f5f", "#6aa6d6", "#f1c35a"], r()) }); }
        else if (L.j < CITY.y1 + 2 && r() < .5) prop(x, y, "palm", { s: 1 + r() * .3 });
      }
      if (hash(ox, oy, 5) < .12 && !onPier(L.x + 160, L.y + 160)) { bld(L.x + 150, L.y + 120, 30, 30, "lifeguard"); }
      if (hash(ox, oy, 6) < .08) prop(L.x + 160, L.y + 200, "net");
      if (PIERS.some(p => p.x0 < L.x + B && p.x1 > L.x && p.y0 < L.y + B && p.y1 > L.y)) {
        L.type = "pier";
        if (oy === 177) prop(132.5 * B, 177.4 * B, "wheel");
      }
    } else if (L.region === "airport") {
      L.type = "airport";
      const jj = oy - AIRPORT.y0, ii = ox - AIRPORT.x0;
      if (jj === 1 && ii % 4 === 2 && ii < 30) {
        bld(L.x + 30, L.y + 20, 260, 170, "hangar", { floors: 2 });
        if (r() < .7) prop(L.x + 160, L.y + 260, "plane", { a: -Math.PI / 2 });
      }
      if (jj === 13 && ii >= 4 && ii <= 6) bld(L.x + 20, L.y + 60, 280, 180, "terminal", { floors: 3, sign: ii === 5 ? "REDROCK AIRFIELD" : "" });
      if (jj === 4 && ii % 6 === 4 && ii < 28) prop(L.x + 160, L.y + 140, "plane", { a: 0 });
    }
    return L;
  }

  // ---------------------------------------------------------------- Marina City blocks
  // Buildings line the streets, squared up to the road in front of them and facing it; then the rest of
  // the block fills in, in the district's style. A building turned to its street keeps an axis-aligned
  // box (x, y, w, h) for anything that only needs a rough footprint, plus its centre, size and angle.
  const MSTYLE = {
    shophouse: { front: [26, 38, 56, 74], gap: [0, 4], set: 4, floors: [2, 3], kinds: ["shophouse"], fill: .92, lat: [32, 76], fillSize: [32, 32, 62, 70], fillKinds: ["shophouse"], trees: 0 },
    tower: { front: [130, 190, 120, 170], gap: [16, 34], set: 12, floors: [20, 44], kinds: ["tower", "office", "tower"], fill: .9, lat: [190, 190], fillSize: [120, 160, 120, 160], fillKinds: ["tower", "office"], ground: "plaza", trees: .3 },
    mall: { front: [200, 280, 130, 180], gap: [18, 30], set: 10, floors: [5, 8], kinds: ["mall", "mall", "hotel"], fill: .8, lat: [200, 190], fillSize: [130, 170, 120, 160], fillKinds: ["hotel", "tower"], ground: "plaza", trees: .6 },
    hotel: { front: [150, 210, 110, 160], gap: [22, 40], set: 12, floors: [12, 30], kinds: ["hotel", "mall", "tower"], fill: .8, lat: [200, 190], fillSize: [120, 170, 110, 160], fillKinds: ["hotel", "office"], ground: "plaza", trees: .5 },
    civic: { front: [110, 170, 64, 100], gap: [50, 80], set: 26, floors: [2, 4], kinds: ["civic"], fill: .35, lat: [170, 150], fillSize: [80, 120, 56, 84], fillKinds: ["civic"], ground: "lawn", trees: 1 },
    garden: { front: [80, 120, 60, 90], gap: [120, 200], set: 30, floors: [2, 8], kinds: ["glass", "hotel"], fill: 0, lat: [200, 200], fillSize: [60, 90, 60, 90], fillKinds: ["glass"], ground: "lawn", trees: 1.6 },
    hdb: { front: [150, 210, 40, 52], gap: [40, 60], set: 22, floors: [10, 16], kinds: ["hdb"], fill: .85, lat: [210, 104], fillSize: [160, 190, 42, 50], fillKinds: ["hdb"], ground: "lawn", trees: 1 },
    condo: { front: [90, 120, 90, 120], gap: [30, 50], set: 20, floors: [14, 30], kinds: ["apartment", "tower"], fill: .75, lat: [150, 170], fillSize: [84, 110, 84, 110], fillKinds: ["apartment"], ground: "lawn", trees: 1, pool: .5 },
    port: { front: [150, 220, 80, 110], gap: [30, 40], set: 14, floors: [2, 3], kinds: ["warehouse"], fill: .75, lat: [62, 32], fillSize: [56, 56, 24, 24], fillKinds: ["container"], ground: "yard", trees: 0 }
  };
  const SHOP_COLS = ["#d98b5f", "#7fb3a5", "#e3c06b", "#c9767a", "#8fa9cf", "#e6d3a8", "#a3c47a", "#d9a2c2", "#7a9e9a", "#e8a66b"];
  const obbCorners = b => { const hx = b.lw / 2, hy = b.lh / 2; return [[-hx, -hy], [hx, -hy], [hx, hy], [-hx, hy]].map(([a, d]) => [b.cx + a * b.cs - d * b.sn, b.cy + a * b.sn + d * b.cs]); };
  const inOBB = (b, x, y, r = 0) => { const dx = x - b.cx, dy = y - b.cy; return Math.abs(dx * b.cs + dy * b.sn) < b.lw / 2 + r && Math.abs(-dx * b.sn + dy * b.cs) < b.lh / 2 + r; };
  function segRectDist(sg, b) { // distance from a road segment to a turned rectangle (0 if they cross)
    const tl = (x, y) => { const dx = x - b.cx, dy = y - b.cy; return [dx * b.cs + dy * b.sn, -dx * b.sn + dy * b.cs]; };
    const [px, py] = tl(sg.x1, sg.y1), [qx, qy] = tl(sg.x2, sg.y2), hx = b.lw / 2, hy = b.lh / 2;
    const ptRect = (x, y) => Math.hypot(Math.max(0, Math.abs(x) - hx), Math.max(0, Math.abs(y) - hy));
    // crossing: clip the segment against the rectangle
    let t0 = 0, t1 = 1;
    const dx = qx - px, dy = qy - py;
    for (const [pp, qq] of [[-dx, px + hx], [dx, hx - px], [-dy, py + hy], [dy, hy - py]]) {
      if (Math.abs(pp) < 1e-9) { if (qq < 0) { t0 = 2; break; } continue; }
      const t = qq / pp;
      if (pp < 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t);
    }
    if (t0 <= t1) return 0;
    const segPt = (x, y) => { const l2 = dx * dx + dy * dy || 1, t = clamp(((x - px) * dx + (y - py) * dy) / l2, 0, 1); return Math.hypot(x - px - dx * t, y - py - dy * t); };
    return Math.min(ptRect(px, py), ptRect(qx, qy), segPt(-hx, -hy), segPt(hx, -hy), segPt(hx, hy), segPt(-hx, hy));
  }
  function obbOverlap(a, b, gap = 0) { // separating axis test for two turned rectangles
    const ca = obbCorners(a), cb = obbCorners(b);
    for (const [ux, uy] of [[a.cs, a.sn], [-a.sn, a.cs], [b.cs, b.sn], [-b.sn, b.cs]]) {
      const pa = ca.map(([x, y]) => x * ux + y * uy), pb = cb.map(([x, y]) => x * ux + y * uy);
      if (Math.max(...pa) + gap < Math.min(...pb) || Math.max(...pb) + gap < Math.min(...pa)) return false;
    }
    return true;
  }
  const cumOf = p => p.cum || (p.cum = p.pts.reduce((acc, q, k) => { acc.push(k ? acc[k - 1] + Math.hypot(q.x - p.pts[k - 1].x, q.y - p.pts[k - 1].y) : 0); return acc; }, []));
  function walkPoly(p, t) { // point and unit direction at distance t along a road
    const cm = cumOf(p);
    let k = 1; while (k < cm.length - 1 && cm[k] < t) k++;
    const a = p.pts[k - 1], b = p.pts[k], l = cm[k] - cm[k - 1] || 1, f = clamp((t - cm[k - 1]) / l, 0, 1);
    return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, ux: (b.x - a.x) / l, uy: (b.y - a.y) / l };
  }
  // Buildings are laid out over 4×4-block areas (so big ones aren't squeezed into one block), each kept
  // inside its area, then filed under every block it touches; a block's lot picks up its share.
  const MCH = new Map(), CHK = 4;
  function walker(p) { // points along a road at increasing distances, without searching from the start each time
    const cm = cumOf(p); let k = 1;
    return t => { if (t < cm[k - 1]) k = 1; while (k < cm.length - 1 && cm[k] < t) k++; const a = p.pts[k - 1], b = p.pts[k], l = cm[k] - cm[k - 1] || 1, f = clamp((t - cm[k - 1]) / l, 0, 1); return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, ux: (b.x - a.x) / l, uy: (b.y - a.y) / l }; };
  }
  const SHOP_KINDS = { shophouse: 1 };
  function marinaChunk(ci, cj) {
    const key = ci + "," + cj;
    if (MCH.has(key)) return MCH.get(key);
    const cells = new Map(); MCH.set(key, cells);
    if (MCH.size > 400) MCH.delete(MCH.keys().next().value);
    const X0 = ci * CHK * B, Y0 = cj * CHK * B, X1 = X0 + CHK * B, Y1 = Y0 + CHK * B;
    const placed = [], seen = new Set();
    for (let j = cj * CHK; j < cj * CHK + CHK; j++) for (let i = ci * CHK; i < ci * CHK + CHK; i++) { const lmc = LM_CELLS.get(i + "," + j); if (lmc) for (const o of [...lmc.b, ...lmc.zones]) if (!seen.has(o)) { seen.add(o); if (o.x == null) { const cr = obbCorners(o), xs = cr.map(q => q[0]), ys = cr.map(q => q[1]); Object.assign(o, { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) }); } placed.push(o); } }
    const own = [];
    const mk = (cx, cy, lw, lh, rot) => ({ cx, cy, lw, lh, rot, cs: Math.cos(rot), sn: Math.sin(rot) });
    const inside = b => obbCorners(b).every(([x, y]) => x > X0 + 3 && x < X1 - 38 && y > Y0 + 3 && y < Y1 - 38);
    const clear = b => {
      const pts = obbCorners(b), bx0 = Math.min(...pts.map(q => q[0])), bx1 = Math.max(...pts.map(q => q[0])), by0 = Math.min(...pts.map(q => q[1])), by1 = Math.max(...pts.map(q => q[1]));
      for (const o of placed) if (o.x < bx1 + 6 && o.x + o.w > bx0 - 6 && o.y < by1 + 6 && o.y + o.h > by0 - 6 && obbOverlap(o, b, 6)) return false;
      pts.push([b.cx, b.cy]);
      if (pts.some(([x, y]) => water(x, y) || miniAt(x, y, 20) || !inMarina(x / B, y / B))) return false;
      const xs = pts.map(q => q[0]), ys = pts.map(q => q[1]);
      for (let j = Math.floor(Math.min(...ys) / B); j <= Math.floor(Math.max(...ys) / B); j++) for (let i = Math.floor(Math.min(...xs) / B); i <= Math.floor(Math.max(...xs) / B); i++)
        for (const sg of segsAt(i, j)) {
          if (sg.p.kind === "tunnel" && Math.min(sg.cum, sg.p.len - sg.cum) > PORTAL_CLEAR) continue;
          if (segRectDist(sg, b) < sg.hw + SIDEWALK - 2) return false;
        }
      return true;
    };
    const place = (b, style, extra) => {
      const cs = obbCorners(b), xs = cs.map(q => q[0]), ys = cs.map(q => q[1]);
      const bb = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys), ...b, style, floors: 1, solid: true, ...extra };
      placed.push(bb); own.push(bb); return bb;
    };
    const span = (lo, hi, v) => lo + (hi - lo) * v;
    const looks = (st, kind, v, v2) => ({ roof: kind === "shophouse" ? pick(SHOP_COLS, v) : kind === "hdb" ? "#d9d4c4" : undefined, facade: kind === "shophouse" ? pick(SHOP_COLS, v2) : undefined, color: kind === "container" ? pick(["#a8553f", "#3f6b80", "#6b7b3f", "#c08a3a", "#7b4f6b", "#5b6770"], v) : undefined });
    const distAt = (x, y) => marinaDistrict(x / B, y / B);
    // 1. along every road, both sides, buildings facing the street (sizes come from the road, so they agree everywhere)
    const roads = [...new Set([-1, 0, 1, 2, 3, 4].flatMap(dj => [-1, 0, 1, 2, 3, 4].flatMap(di => segsAt(ci * CHK + di, cj * CHK + dj).map(sg => sg.p))))].filter(p => p.kind !== "tunnel").sort((a, b) => a.id - b.id);
    for (const p of roads) {
      const cm = cumOf(p), len = cm[cm.length - 1];
      for (const side of [-1, 1]) {
        const at = walker(p);
        let t = hash(p.id, side, 401) * 20, n = 0;
        while (t < len) {
          const v1 = hash(p.id * 7 + n, side, 402), v2 = hash(p.id * 7 + n, side, 403), v3 = hash(p.id * 7 + n, side, 404);
          const q0 = at(t), probe = HW[p.cls] + SIDEWALK + 60;
          const d = distAt(q0.x - q0.uy * side * probe, q0.y + q0.ux * side * probe), st = d && (MSTYLE[d.style] || MSTYLE.hdb);
          if (!st) { t += 60; n++; continue; }
          const w = span(st.front[0], st.front[1], v1), dep = span(st.front[2], st.front[3], v2), o0 = HW[p.cls] + SIDEWALK + st.set;
          const q = at(t + w / 2), nx = -q.uy * side, ny = q.ux * side, mx = q.x + nx * (o0 + dep / 2), my = q.y + ny * (o0 + dep / 2);
          if (mx > X0 - w && mx < X1 + w && my > Y0 - w && my < Y1 + w) {
            const rot = Math.atan2(nx, -ny);
            for (const f of [1, .8, .62]) {
              const b = mk(q.x + nx * (o0 + dep * f / 2), q.y + ny * (o0 + dep * f / 2), w * f, dep * f, rot);
              if (b.cx < X0 || b.cx >= X1 || b.cy < Y0 || b.cy >= Y1) break;
              if (inside(b) && clear(b)) { const kind = pick(st.kinds, v3), vv = hash(n, p.id, 405); place(b, kind, { floors: Math.round(span(st.floors[0], st.floors[1], vv)), ...looks(st, kind, hash(n, p.id, 406), hash(n, p.id, 407)) }); break; }
            }
          }
          t += w + span(st.gap[0], st.gap[1], v3); n++;
        }
      }
    }
    // 2. the backs of the blocks: rows on each district's lattice, the same everywhere
    const here = new Set(); for (let y = Y0 + 80; y < Y1; y += 160) for (let x = X0 + 80; x < X1; x += 160) { const d = distAt(x, y); if (d) here.add(d); }
    for (const d of here) {
      const st = MSTYLE[d.style] || MSTYLE.hdb;
      if (!st.fill) continue;
      const ga = d.grid[0] * Math.PI / 180, ux = Math.cos(ga), uy = Math.sin(ga), su = st.lat[0], sv = st.lat[1];
      const corners = [[X0, Y0], [X1, Y0], [X0, Y1], [X1, Y1]], as = corners.map(([x, y]) => (x * ux + y * uy) / su), bs = corners.map(([x, y]) => (-x * uy + y * ux) / sv);
      for (let a = Math.floor(Math.min(...as)) - 1; a <= Math.ceil(Math.max(...as)); a++) for (let bq = Math.floor(Math.min(...bs)) - 1; bq <= Math.ceil(Math.max(...bs)); bq++) {
        if (hash(a, bq, 411 + d.id.length) > st.fill) continue;
        const px = (a + .5) * su * ux - (bq + .5) * sv * uy, py = (a + .5) * su * uy + (bq + .5) * sv * ux;
        if (px < X0 || px >= X1 || py < Y0 || py >= Y1 || distAt(px, py) !== d) continue;
        const w = span(st.fillSize[0], st.fillSize[1], hash(a, bq, 412)), dep = span(st.fillSize[2], st.fillSize[3], hash(a, bq, 413));
        const b = mk(px, py, w, dep, ga);
        if (!inside(b) || !clear(b)) continue;
        const kind = pick(st.fillKinds, hash(a, bq, 414)), v = hash(a, bq, 415);
        place(b, kind, { floors: kind === "container" ? 0 : Math.round(span(st.floors[0], st.floors[1], v)), ...looks(st, kind, v, hash(a, bq, 416)) });
        if (st.pool && hash(a, bq, 417) < st.pool) { const pb = mk(px - uy * (dep / 2 + 30), py + ux * (dep / 2 + 30), 50, 26, ga); if (inside(pb) && clear(pb)) place(pb, "pool", { floors: 0, solid: false }); }
      }
    }
    // 3. file everything under the blocks it touches (with room for its shadow)
    const cellOf = k => { if (!cells.has(k)) cells.set(k, { b: [], p: [] }); return cells.get(k); };
    for (const b of own) {
      const m = b.floors ? Math.min(34, 5 + b.floors * 2.1) : 0;
      for (let j = Math.floor((b.y - 2) / B); j <= Math.floor((b.y + b.h + m) / B); j++) for (let i = Math.floor((b.x - 2) / B); i <= Math.floor((b.x + b.w + m) / B); i++) cellOf(i + "," + j).b.push(b);
    }
    // 4. trees on the open ground
    for (let j = cj * CHK; j < cj * CHK + CHK; j++) for (let i = ci * CHK; i < ci * CHK + CHK; i++) {
      const d = distAt((i + .5) * B, (j + .5) * B), st = d && (MSTYLE[d.style] || MSTYLE.hdb);
      if (!st || !st.trees) continue;
      for (let k = 0; k < st.trees * 14; k++) {
        const x = i * B + 12 + hash(i, j, 500 + k) * (B - 24), y = j * B + 12 + hash(i, j, 700 + k) * (B - 24);
        if (roadAt(x, y, 26) || water(x, y) || placed.some(b => x > b.x - 12 && x < b.x + b.w + 12 && y > b.y - 12 && y < b.y + b.h + 12 && b.cs != null && inOBB(b, x, y, 12))) continue;
        cellOf(i + "," + j).p.push({ x, y, kind: d.style === "garden" || d.style === "civic" ? pick(["oak", "oak", "palm"], hash(i, j, 900 + k)) : pick(["oak", "palm"], hash(i, j, 900 + k)), r: PR.oak || 0, s: .8 + hash(i, j, 950 + k) * .5, a: 0 });
      }
    }
    return cells;
  }
  function marinaLot(L, d, h) {
    const st = MSTYLE[d.style] || MSTYLE.hdb;
    if (st.ground) L.ground.unshift({ x: L.x, y: L.y, w: B, h: B, kind: st.ground, under: true }); // drawn beneath any water
    const mine = marinaChunk(Math.floor(L.i / CHK), Math.floor(L.j / CHK)).get(L.i + "," + L.j);
    if (mine) { L.buildings.push(...mine.b); L.props.push(...mine.p); }
    L.type = "marina-" + d.style;
  }
  // ---------------------------------------------------------------- Marina City landmarks
  // Each landmark kind is built from parts in the landmark's own frame (u along its width, v along its depth,
  // from its centre, in world units): turned buildings, ground shapes and props. Parts are filed under every
  // block they touch, and each block's lot picks them up.
  const LM_CELLS = new Map();
  function landmarkParts(l) {
    const C = [l.cx * B, l.cy * B], Wd = l.w * B, Hd = l.h * B, out = { b: [], g: [], p: [] };
    const at = (u, v) => [C[0] + u * l.cs - v * l.sn, C[1] + u * l.sn + v * l.cs];
    const bl = (u, v, lw, lh, style, o = {}, dr = 0) => {
      const [cx, cy] = at(u, v), rot = l.th + dr, b = { cx, cy, lw, lh, rot, cs: Math.cos(rot), sn: Math.sin(rot), style, floors: 1, solid: true, lm: l.id, ...o };
      const cr = obbCorners(b), xs = cr.map(q => q[0]), ys = cr.map(q => q[1]);
      Object.assign(b, { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) });
      out.b.push(b); return b;
    };
    const rectPoly = (u, v, w, h) => [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([a, b]) => at(u + a, v + b));
    const gr = (kind, u, v, w, h, o = {}) => out.g.push({ kind, poly: rectPoly(u, v, w, h), under: true, ...o });
    const ell = (kind, u, v, rx, ry, o = {}) => { const [x, y] = at(u, v); out.g.push({ kind, ell: [x, y, rx, ry, l.th], under: true, ...o }); };
    const pr = (u, v, kind, o = {}) => { const [x, y] = at(u, v); out.p.push({ x, y, kind, r: kind === "oak" || kind === "palm" || kind === "pine" ? 6 : 0, s: 1, a: 0, ...o }); };
    const rnd = k => hash(Math.round(l.cx * 10), Math.round(l.cy * 10), k);
    const ring = (n, rx, ry, kind, k0 = 0) => { for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2; pr(Math.cos(a) * rx, Math.sin(a) * ry, kind, { s: .9 + rnd(k + k0) * .4 }); } };
    switch (l.kind) {
      case "padang": // a cricket green with a pavilion, edged with rain trees
        gr("lawn", 0, 0, Wd, Hd); gr("lawn", 0, 0, Wd - 30, Hd - 30, { stripes: true }); gr("pitch", 0, 0, 40, 130);
        bl(-Wd / 2 + 60, -Hd / 2 + 26, 90, 34, "civic", { floors: 2 });
        for (let k = 0; k < 12; k++) pr(-Wd / 2 + 20 + k * (Wd - 40) / 11, Hd / 2 - 14, "oak", { s: 1.2 });
        break;
      case "cityhall": // a long colonnaded hall, and the old Supreme Court with its dome at one end
        gr("plaza", 0, 0, Wd, Hd);
        bl(-Wd * .17, 0, Wd * .62, Hd * .8, "cityhall", { floors: 5 });
        bl(Wd * .33, 0, Wd * .3, Hd * .86, "cityhall", { floors: 5, dome: "#7ea89a" });
        break;
      case "colonial": // white wings with red roofs round a garden court, and palms
        gr("lawn", 0, 0, Wd, Hd);
        bl(0, -Hd / 2 + 60, Wd - 40, 90, "colonial", { floors: 3 });
        bl(-Wd / 2 + 60, 40, 90, Hd - 160, "colonial", { floors: 3 }, 0);
        bl(Wd / 2 - 60, 40, 90, Hd - 160, "colonial", { floors: 3 });
        gr("path", 0, 60, 40, Hd - 220); for (let k = 0; k < 8; k++) pr(-110 + (k % 4) * 73, (k < 4 ? -10 : 150), "palm", { s: 1.2 });
        pr(0, 60, "fountain");
        break;
      case "statue": // an original statue spouting water into the bay
        ell("plaza", 0, 0, Wd / 2, Hd / 2); bl(0, 0, 50, 50, "statue", { floors: 3, glow: "#a8e0ff", canopy: 120, noShadow: true });
        break;
      case "esplanade": // two spiky domes joined by a foyer
        gr("plaza", 0, 0, Wd, Hd);
        bl(-Wd * .22, 0, Wd * .38, Hd * .78, "durian", { floors: 6, glow: "#ffd9a0" });
        bl(Wd * .24, 0, Wd * .32, Hd * .66, "durian", { floors: 5, glow: "#ffd9a0" });
        bl(0, Hd * .18, Wd * .2, Hd * .3, "glass", { floors: 2 });
        for (let k = 0; k < 9; k++) pr(-Wd / 2 + 30 + k * (Wd - 60) / 8, Hd / 2 - 12, "palm");
        break;
      case "flyer": // a giant wheel on its base, lit at night
        gr("plaza", 0, 0, Wd, Hd);
        bl(0, Hd * .2, Wd * .5, Hd * .36, "glass", { floors: 2 });
        bl(0, -Hd * .1, 40, 40, "flyer", { floors: 12, wheel: Wd * .44, glow: "#9fd8ff", noShadow: true });
        break;
      case "convention": // a long, low hall with a ribbed roof
        gr("plaza", 0, 0, Wd, Hd);
        bl(0, -10, Wd * .92, Hd * .72, "convention", { floors: 4, sign: "MARINA CONVENTION CENTRE" });
        break;
      case "sands": // three towers carrying a sky park; a podium with the shops and the casino behind
        gr("plaza", 0, 0, Wd, Hd);
        bl(0, Hd * .33, Wd * .9, Hd * .3, "podium", { floors: 5, sign: "BAYFRONT SANDS" });
        for (const u of [-Wd * .33, 0, Wd * .33]) bl(u, -Hd * .06, 190, 470, "sandstower", { floors: 55, shadow: 90 });
        bl(-Wd * .03, -Hd * .27, Wd * 1.02, 120, "skypark", { floors: 0, solid: false, glow: "#ffe0a8" });
        break;
      case "gardens": { // supertrees, two glass domes, lawns and flower beds
        gr("lawn", 0, 0, Wd, Hd);
        for (let k = 0; k < 5; k++) ell("flowers", -Wd * .3 + k * Wd * .16, Hd * .3 + (k % 2) * 40, 60, 30);
        bl(-Wd * .3, -Hd * .3, Wd * .26, Hd * .3, "glassdome", { floors: 6 });
        bl(Wd * .02, -Hd * .3, Wd * .22, Hd * .28, "glassdome", { floors: 7 });
        // the grove: three great trees in the middle, a ring of smaller ones round them
        const trees = [[.2, 0, 1.6], [.28, .1, 1.5], [.14, .12, 1.45], [.06, -.04, 1.1], [.34, -.08, 1.1], [.36, .26, 1.05], [.04, .3, 1.1], [.22, .3, 1], [.42, .12, 1], [-.04, .14, 1], [.24, -.16, 1.05], [.12, -.18, 1]];
        for (const [u, v, s] of trees) bl(u * Wd, v * Hd, 30 * s, 30 * s, "supertree", { floors: Math.round(16 * s), canopy: 62 * s, glow: "#d97ee8", noShadow: true });
        for (let k = 0, n = Math.round(l.w * l.h * 4); k < n; k++) { const u = (rnd(k) - .5) * Wd * .9, v = (rnd(k + 4000) - .5) * Hd * .9; if (u > -Wd * .1 && u < Wd * .5 && v > -Hd * .3 && v < Hd * .4) continue; pr(u, v, rnd(k + 8000) < .5 ? "palm" : "oak"); }
        break;
      }
      case "market": // a covered street: a long striped canopy over two rows of stalls
        gr("plaza", 0, 0, Wd, Hd);
        bl(-Wd * .3, 0, Wd * .3, Hd * .96, "stalls", { floors: 1 });
        bl(Wd * .3, 0, Wd * .3, Hd * .96, "stalls", { floors: 1 });
        bl(0, 0, Wd * .5, Hd * .98, "canopy", { floors: 0, solid: false, glow: "#ffcf8a" });
        break;
      case "mosque":
        gr("plaza", 0, 0, Wd, Hd);
        bl(0, 0, Wd * .72, Hd * .72, "mosque", { floors: 3, dome: l.dome || "#d9b44a" });
        bl(-Wd * .44, -Hd * .44, 34, 34, "minaret", { floors: 16 }); bl(Wd * .44, -Hd * .44, 34, 34, "minaret", { floors: 16 });
        for (let k = 0; k < 6; k++) pr(-Wd * .4 + k * Wd * .16, Hd * .44, "palm");
        break;
      case "temple": // a gate, a courtyard with an urn, and a hall under stacked red roofs
        gr("plaza", 0, 0, Wd, Hd);
        bl(0, -Hd * .12, Wd * .78, Hd * .56, "temple", { floors: 4 });
        bl(0, Hd * .42, Wd * .34, 24, "templegate", { floors: 2 });
        pr(0, Hd * .2, "urn");
        break;
      case "hawker": // an open-sided hall with a vented roof
        gr("plaza", 0, 0, Wd, Hd);
        bl(0, 0, Wd * .86, Hd * .8, "hawkerhall", { floors: 2, sign: "HAWKER CENTRE" });
        break;
      case "quay": // bright old warehouses along the river under a run of white canopies
        gr("plaza", 0, 0, Wd, Hd);
        for (let k = 0; k < 5; k++) bl(-Wd * .4 + k * Wd * .2, -Hd * .14, Wd * .17, Hd * .5, "shophouse", { floors: 3, facade: ["#e8608a", "#5fb7e0", "#f2c14e", "#8ad06a", "#c487e8"][k], glow: ["#ff80aa", "#80d0ff", "#ffd070", "#a0ff90", "#e0a0ff"][k] });
        for (let k = 0; k < 9; k++) bl(-Wd * .44 + k * Wd * .11, Hd * .3, 70, 70, "petal", { floors: 0, solid: false });
        break;
      case "quayrow": // a curving row of shophouse restaurants with tables by the water
        gr("plaza", 0, 0, Wd, Hd);
        for (let k = 0; k < 12; k++) bl(-Wd / 2 + 40 + k * (Wd - 80) / 11, -Hd * .12, 64, Hd * .6, "shophouse", { floors: 3, facade: ["#d98b5f", "#7fb3a5", "#e3c06b", "#c9767a", "#8fa9cf", "#e6d3a8"][k % 6], roof: "#b8664a", glow: k % 3 ? null : "#ffd28a" });
        for (let k = 0; k < 10; k++) pr(-Wd / 2 + 60 + k * (Wd - 120) / 9, Hd * .34, "umbrella", { c: ["#e6735c", "#5fb3ad", "#f0c75e", "#e9e2cf"][k % 4] });
        break;
      case "hill": { // a wooded hill park, with the old fort gate and a lighthouse on top
        for (let k = 0; k < 5; k++) ell("hill" + k, 0, 0, Wd / 2 * (1 - k * .18), Hd / 2 * (1 - k * .18));
        bl(-Wd * .12, -Hd * .06, 70, 40, "fortgate", { floors: 3 });
        bl(Wd * .1, -Hd * .1, 30, 30, "lighthouse", { floors: 9, glow: "#fff0b0" });
        for (let k = 0, n = Math.round(l.w * l.h * 12); k < n; k++) { const a = rnd(k) * Math.PI * 2, r = .3 + rnd(k + 100) * .65; pr(Math.cos(a) * Wd / 2 * r, Math.sin(a) * Hd / 2 * r, rnd(k + 200) < .3 ? "palm" : "oak", { s: 1 + rnd(k + 300) * .5 }); }
        break;
      }
      case "rafflesplace": // a green square in a ring of the city's tallest towers
        gr("plaza", 0, 0, Wd, Hd); gr("lawn", 0, 0, Wd * .34, Hd * .34);
        bl(0, 0, 60, 40, "glass", { floors: 1 });
        for (const [u, v, f] of [[-.3, -.3, 70], [.3, -.3, 64], [-.3, .3, 60], [.3, .3, 74]]) bl(u * Wd, v * Hd, 210, 210, "tower", { floors: f, spire: true, shadow: 80 });
        ring(10, Wd * .19, Hd * .19, "palm");
        break;
      case "venue": { // a shop, station or office: one building, front to the street, maybe a bay or forecourt in front
        gr("plaza", 0, 0, Wd, Hd);
        const fl = l.floors || { hospital: 6, precinct: 4, office: 12, mall: 6, shop: 2, garagebldg: 2, showroom: 2, store: 1, diner: 1, tower: 30, hdb: 10 }[l.style] || 3;
        const bayD = venueBayD(l);
        bl(0, -bayD / 2, Wd * .9, Hd * .86 - bayD, l.style, { floors: fl, sign: l.sign || "", helipad: !!l.helipad, awning: l.style === "shop" || l.style === "store" || l.style === "diner" ? "#c94f3c" : undefined, roof: l.style === "hdb" ? "#d9d4c4" : undefined });
        if (bayD) { const bv = Hd / 2 - bayD / 2 - 2, bw = Math.min(Wd * .6, 160), [bx, by] = at(0, bv); gr(l.bay ? "bay" : l.floor, 0, bv, bw, bayD - 10, { loc: { cx: bx, cy: by, w: bw, h: bayD - 10, th: l.th } }); }
        for (const sd of [-1, 1]) pr(sd * Wd * .46, Hd * .42, "palm");
        break;
      }
      case "botanic": // lawns, Swan Lake, a bandstand and a glasshouse, and a great many trees
        gr("lawn", 0, 0, Wd, Hd, { stripes: false });
        ell("pond", -Wd * .2, Hd * .18, Wd * .14, Hd * .12);
        bl(Wd * .2, -Hd * .2, 60, 60, "bandstand", { floors: 2 });
        bl(Wd * .28, Hd * .26, 160, 90, "glassdome", { floors: 4 });
        for (let k = 0, n = Math.round(l.w * l.h * 11); k < n; k++) { const u = (rnd(k) - .5) * Wd * .94, v = (rnd(k + 500) - .5) * Hd * .94; if (Math.hypot((u + Wd * .2) / (Wd * .17), (v - Hd * .18) / (Hd * .15)) < 1) continue; pr(u, v, rnd(k + 900) < .25 ? "palm" : "oak", { s: 1 + rnd(k + 700) * .6 }); }
        break;
    }
    return out;
  }
  // footbridges over the water (walkable: see onWalk)
  for (const w of WALKS) {
    const len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1), rot = Math.atan2(w.y2 - w.y1, w.x2 - w.x1);
    const b = { cx: (w.x1 + w.x2) / 2, cy: (w.y1 + w.y2) / 2, lw: len, lh: w.hw * 2, rot, cs: Math.cos(rot), sn: Math.sin(rot), style: w.style, floors: 0, solid: false, glow: w.style === "helix" ? "#bfe6ff" : null, lm: w.id };
    const cr = obbCorners(b), xs = cr.map(q => q[0]), ys = cr.map(q => q[1]);
    Object.assign(b, { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) });
    w.part = b;
  }
  const fileUnder = (x0, y0, x1, y1, add) => { for (let j = Math.floor(y0 / B); j <= Math.floor(y1 / B); j++) for (let i = Math.floor(x0 / B); i <= Math.floor(x1 / B); i++) { const k = i + "," + j; if (!LM_CELLS.has(k)) LM_CELLS.set(k, { b: [], g: [], p: [], zones: [] }); add(LM_CELLS.get(k)); } };
  for (const l of LMK) {
    const parts = landmarkParts(l), zone = { cx: l.cx * B, cy: l.cy * B, lw: l.w * B, lh: l.h * B, rot: l.th, cs: l.cs, sn: l.sn };
    const zc = obbCorners(zone), zx = zc.map(q => q[0]), zy = zc.map(q => q[1]);
    fileUnder(Math.min(...zx), Math.min(...zy), Math.max(...zx), Math.max(...zy), c => c.zones.push(zone));
    for (const b of parts.b) { const m = Math.max(b.canopy || 0, b.wheel || 0, b.shadow || (b.floors ? Math.min(34, 5 + b.floors * 2.1) : 0)); fileUnder(b.x - m, b.y - m, b.x + b.w + m, b.y + b.h + m, c => c.b.push(b)); }
    for (const g of parts.g) { const pts = g.poly || [[g.ell[0] - g.ell[2], g.ell[1] - g.ell[3]], [g.ell[0] + g.ell[2], g.ell[1] + g.ell[3]]], xs = pts.map(q => q[0]), ys = pts.map(q => q[1]), m = g.ell ? Math.max(g.ell[2], g.ell[3]) : 0; fileUnder(Math.min(...xs) - m, Math.min(...ys) - m, Math.max(...xs) + m, Math.max(...ys) + m, c => c.g.push(g)); }
    for (const p of parts.p) fileUnder(p.x - 30, p.y - 30, p.x + 30, p.y + 30, c => c.p.push(p));
  }
  for (const w of WALKS) fileUnder(w.part.x, w.part.y, w.part.x + w.part.w, w.part.y + w.part.h, c => c.b.push(w.part));
  function urbanLot(L, inn, d, h) {
    const { bld, prop, gnd, car, r, parkingRow, trees } = h;
    const { x, y, w, h: hh } = inn;
    const cx = x + w / 2, cy = y + hh / 2;
    const roofs = ["#b7b6a7", "#a6b4ab", "#c7b5a1", "#a8afb2", "#bdb0a0", "#9faab0"];
    const warm = ["#c08367", "#c79774", "#ad8274", "#b9775f", "#cf9b7c"];
    const town = L.region === "town";
    switch (L.type) {
      case "tower": {
        gnd(x, y, w, hh, "plaza");
        const m = 18 + r() * 14, floors = 10 + Math.floor(r() * 12);
        bld(x + m, y + m, w - m * 2, hh - m * 2 - 8, "tower", { floors, roof: pick(["#8f9ea6", "#a3a9a0", "#7f8e96", "#b0aa9a", "#6f8590"], r()), deco: Math.floor(r() * 4) });
        for (const [px, py] of [[x + 8, y + 8], [x + w - 8, y + 8], [x + 8, y + hh - 8], [x + w - 8, y + hh - 8]]) prop(px, py, "planter");
        break;
      }
      case "office": {
        gnd(x, y, w, hh, "lot");
        const bh = hh * (.5 + r() * .12);
        bld(x + 12, y + 10, w - 24, bh, "office", { floors: 4 + Math.floor(r() * 5), roof: pick(roofs, r()) });
        parkingRow(x + 16, y + bh + 30, w - 32, -Math.PI / 2, 8, .55);
        break;
      }
      case "apartments": {
        gnd(x, y, w, hh, "lawn");
        const f = 3 + Math.floor(r() * 4);
        bld(x + 10, y + 10, w * .42, hh - 20, "apartment", { floors: f, roof: pick(roofs, r()) });
        bld(x + w * .58, y + 10, w * .42 - 10, hh * .55, "apartment", { floors: f - 1, roof: pick(roofs, r()) });
        trees(4, d.id === "palm" || d.id === "southbank" ? "palm" : "oak", { x: x + w * .55, y: y + hh * .62, w: w * .45, h: hh * .38 });
        prop(x + w * .7, y + hh * .8, "bench");
        break;
      }
      case "shops": {
        gnd(x, y, w, hh, "lot");
        const names = town ? ["DINER", "FEED & SEED", "HARDWARE", "POST OFFICE", "SALOON", "BAIT SHOP"] : ["MERCADO", "RECORDS", "HARDWARE", "BAKERY", "LAUNDRY", "PHARMACY", "PAWN", "NOODLES", "VIDEO", "DONUTS", "BARBER", "TATTOO"];
        const n = w > 200 ? 3 : 2, sw = (w - 20) / n;
        for (let k = 0; k < n; k++) bld(x + 10 + k * sw, y + 10, sw - 4, hh * .42, "shop", { floors: 1 + (r() < .3 ? 1 : 0), roof: pick(roofs, r()), sign: pick(names, r()), awning: pick(["#b77649", "#ad6d78", "#487f80", "#677b68", "#c49a4c"], r()) });
        parkingRow(x + 16, y + hh * .42 + 40, w - 32, -Math.PI / 2, 8, .5);
        break;
      }
      case "motel": {
        gnd(x, y, w, hh, "lot");
        bld(x + 6, y + 8, w * .56, 60, "motel", { floors: 2, roof: "#cf9277", sign: town ? "MOTEL" : pick(["SUNSET INN", "PALMS MOTEL", "STARLITE", "EL RANCHO", "VACANCY"], r()) });
        bld(x + 6, y + 80, 52, hh - 92, "rooms", { floors: 1, roof: "#c98b72" });
        bld(x + w * .55, y + 92, w * .3, hh * .3, "pool", { floors: 0, solid: true });
        for (let k = 0; k < 4; k++) car(x + 82 + k * 30, y + hh - 26, -Math.PI / 2);
        prop(x + w - 18, y + 20, "palm");
        prop(x + w - 18, y + hh * .55, "palm");
        break;
      }
      case "houses": {
        gnd(x, y, w, hh, "lawn");
        const cell = [[0, 0], [1, 0], [0, 1], [1, 1]];
        for (const [a, b] of cell) {
          const hx = x + 10 + a * w / 2, hy = y + 10 + b * hh / 2, hw2 = w / 2 - 34, hh2 = hh / 2 - 44;
          if (r() < .1) { trees(2, "oak", { x: hx, y: hy, w: w / 2 - 20, h: hh / 2 - 20 }); continue; }
          bld(hx + 4, hy + 4, hw2, hh2, "house", { floors: 1 + (r() < .3 ? 1 : 0), roof: pick(warm, r()) });
          gnd(hx + hw2 + 8, hy + 6, 22, hh / 2 - 22, "drive");
          if (r() < .55) car(hx + hw2 + 19, hy + hh2 - 4, Math.PI / 2);
          prop(hx + 14, hy + hh2 + 22, r() < .5 ? "oak" : (d.id === "palm" ? "palm" : "bush"), { s: .8 });
        }
        break;
      }
      case "villa": {
        gnd(x, y, w, hh, "lawn");
        bld(x + 14, y + 14, w * .55, hh * .45, "villa", { floors: 2, roof: pick(warm, r()) });
        bld(x + w * .2, y + hh * .62, w * .36, hh * .22, "pool", { floors: 0 });
        gnd(x + w * .72, y + 10, 30, hh - 20, "drive");
        car(x + w * .72 + 15, y + hh * .4, Math.PI / 2, pick(["velo", "comet", "phantom", "mesa"], r()));
        trees(5, r() < .5 ? "palm" : "oak", { x: x + w * .62, y: y + hh * .55, w: w * .36, h: hh * .4 });
        break;
      }
      case "warehouse": {
        gnd(x, y, w, hh, "yard");
        bld(x + 10, y + 10, w - 20, hh * .5, "warehouse", { floors: 2, roof: pick(["#8f9a9a", "#a2a598", "#9b8f84"], r()), sign: r() < .5 ? pick(["WESTERN STORAGE", "COLD STORAGE", "FREIGHT CO.", "MACHINE WORKS", "STEEL SUPPLY", "PALLET YARD"], r()) : "" });
        for (let k = 0; k < 3; k++) if (r() < .6) bld(x + 14 + k * 64, y + hh * .5 + 34, 54, 22, "container", { color: pick(["#a8553f", "#3f6b80", "#6b7b3f", "#c08a3a", "#7b4f6b"], r()) });
        if (r() < .6) car(x + w - 40, y + hh - 34, Math.PI, pick(["boxvan", "hauler"], r()));
        break;
      }
      case "containers": {
        gnd(x, y, w, hh, "yard");
        for (let rr = 0; rr < Math.floor((hh - 20) / 34); rr++) for (let k = 0; k < Math.floor((w - 20) / 62); k++) if (r() < .75) bld(x + 12 + k * 62, y + 12 + rr * 34, 56, 24, "container", { color: pick(["#a8553f", "#3f6b80", "#6b7b3f", "#c08a3a", "#7b4f6b", "#5b6770"], r()) });
        break;
      }
      case "factory": {
        gnd(x, y, w, hh, "yard");
        bld(x + 12, y + 12, w * .62, hh * .7, "factory", { floors: 3, roof: "#8d8d83" });
        prop(x + w * .82, y + 40, "chimney");
        prop(x + w * .82, y + 100, "chimney");
        break;
      }
      case "oldtown": { // terraced shops and houses packed between crooked streets
        gnd(x, y, w, hh, "lot");
        const names = ["BAKERY", "TAVERN", "BOOKS", "ANTIQUES", "CHANDLER", "TAILOR", "CAFE", "FISH MKT", "PAWN", "BARBER"];
        const old = ["#a8644f", "#b8735a", "#9a6a55", "#c08a62", "#8c7466", "#b09070", "#7e8a7a"];
        for (let b = 0; b < 3; b++) for (let a = 0; a < 3; a++) {
          const bw = (w - 8) / 3, bh = (hh - 8) / 3, bx = x + 4 + a * bw, by = y + 4 + b * bh;
          if (r() < .12) { prop(bx + bw / 2, by + bh / 2, "oak", { s: .8 }); continue; }
          const shop = r() < .4;
          bld(bx + 2, by + 2, bw - 4, bh - 4, shop ? "shop" : "house", shop
            ? { floors: 2, roof: pick(old, r()), sign: pick(names, r()), awning: pick(["#7a4f3a", "#5b6e5a", "#8a5060", "#3f6670"], r()) }
            : { floors: 1 + (r() < .6 ? 1 : 0), roof: pick(old, r()) });
        }
        if (r() < .5) prop(x + w / 2, y + hh / 2, "lamp");
        break;
      }
      case "suburb": { // houses scattered between the curving streets
        gnd(x, y, w, hh, "lawn");
        const warm2 = ["#c08367", "#c79774", "#ad8274", "#b9775f", "#cf9b7c", "#9c8f86", "#b8a37a"];
        for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) {
          const hx = x + 6 + a * (w - 12) / 3 + r() * 10, hy = y + 6 + b * (hh - 12) / 3 + r() * 10, hw2 = 34 + r() * 16, hh2 = 28 + r() * 14;
          if (r() < .25) { prop(hx + 20, hy + 20, r() < .5 ? "oak" : "bush", { s: .9 }); continue; }
          if (bld(hx, hy, hw2, hh2, "house", { floors: 1 + (r() < .25 ? 1 : 0), roof: pick(warm2, r()) })) {
            if (r() < .45) car(hx + hw2 + 10, hy + hh2 - 6, Math.PI / 2);
            if (r() < .3 && bld(hx + 2, hy + hh2 + 6, 18, 12, "pool", { floors: 0 })) { /* backyard pool */ }
          }
        }
        trees(5, d.id === "southbank" || d.id === "palm" ? "palm" : "oak");
        break;
      }
      case "park": case "riverside": {
        gnd(x, y, w, hh, "lawn");
        if (L.type === "park") { gnd(cx - 7, y, 14, hh, "path"); gnd(x, cy - 7, w, 14, "path"); if (r() < .4) prop(cx, cy, "fountain"); }
        else gnd(x, y + hh * .1, w, 14, "path");
        trees(L.type === "riverside" ? 6 : 9, d.id === "palm" || d.id === "southbank" ? "palm" : "oak");
        prop(cx + 30, cy + 20, "bench");
        prop(cx - 30, cy - 20, "bench");
        break;
      }
      case "parking": case "parking2": {
        gnd(x, y, w, hh, "lot");
        for (let rr = 0; rr < Math.floor((hh - 30) / 80); rr++) parkingRow(x + 14, y + 16 + rr * 80, w - 28, rr % 2 ? Math.PI / 2 : -Math.PI / 2, 30, .55);
        if (L.type === "parking2") bld(cx - 20, cy - 14, 40, 28, "booth");
        break;
      }
      case "gas": {
        gnd(x, y, w, hh, "lot");
        bld(x + 12, y + 12, w * .4, hh * .28, "shop", { floors: 1, roof: "#c7b5a1", sign: town ? "GAS & GO" : pick(["SUN OIL", "GAS & GO", "XPRESS", "FUEL"], r()), awning: "#c49a4c" });
        gnd(x + w * .2, y + hh * .48, w * .6, hh * .3, "canopy");
        for (let k = 0; k < 3; k++) prop(x + w * .3 + k * w * .2, y + hh * .63, "pump");
        break;
      }
      case "hotel": {
        gnd(x, y, w, hh, "plaza");
        bld(x + 12, y + 12, w - 24, hh * .48, "hotel", { floors: 6 + Math.floor(r() * 7), roof: pick(["#d9c6a3", "#cdb8a6", "#b8c8c4"], r()), sign: pick(["OCEAN GRAND", "CORAL HOTEL", "SEAVIEW", "THE PELICAN", "SUNDOWN SUITES"], r()) });
        bld(x + 20, y + hh * .62, w * .42, hh * .24, "pool", { floors: 0 });
        trees(4, "palm", { x: x + w * .6, y: y + hh * .58, w: w * .38, h: hh * .38 });
        break;
      }
      case "mall": {
        gnd(x, y, w, hh, "lot");
        bld(x + 40, y + 30, w - 80, hh * .5, "mall", { floors: 3, roof: "#b4b2a6", sign: pick(["SUNDOWN MALL", "PLAZA CENTER", "GALLERIA"], r()) });
        for (let rr = 0; rr < 3; rr++) parkingRow(x + 30, y + hh * .5 + 60 + rr * 74, w - 60, rr % 2 ? Math.PI / 2 : -Math.PI / 2, 40, .5);
        break;
      }
      case "plaza2": {
        gnd(x, y, w, hh, "plaza");
        bld(x + 20, y + 20, w * .38, hh * .38, "tower", { floors: 14 + Math.floor(r() * 10), roof: pick(["#8f9ea6", "#7f8e96", "#6f8590"], r()), deco: 1 + Math.floor(r() * 3) });
        bld(x + w * .58, y + 20, w * .36, hh * .55, "tower", { floors: 18 + Math.floor(r() * 10), roof: pick(["#a3a9a0", "#b0aa9a", "#8f9ea6"], r()), deco: Math.floor(r() * 4) });
        bld(x + 20, y + hh * .62, w * .32, hh * .32, "office", { floors: 6, roof: "#a8afb2" });
        prop(x + w * .62, y + hh * .78, "fountain");
        trees(6, "oak", { x: x + w * .45, y: y + hh * .62, w: w * .5, h: hh * .36 });
        break;
      }
      case "park2": {
        gnd(x, y, w, hh, "lawn");
        gnd(x, cy - 8, w, 16, "path");
        gnd(cx - 8, y, 16, hh, "path");
        bld(x + w * .58, y + hh * .58, w * .3, hh * .28, "pond", { floors: 0 });
        trees(22, d.id === "palm" || d.id === "southbank" ? "palm" : "oak");
        for (let k = 0; k < 4; k++) prop(cx + (k % 2 ? 26 : -26), cy + (k < 2 ? 40 : -40), "bench");
        prop(cx, cy, "fountain");
        break;
      }
      case "mansion": {
        gnd(x, y, w, hh, "lawn");
        bld(x + 40, y + 40, w * .45, hh * .32, "villa", { floors: 2, roof: pick(warm, r()) });
        bld(x + 60, y + hh * .5, w * .3, hh * .16, "pool", { floors: 0 });
        gnd(x + w * .6, y + 40, w * .3, hh * .2, "court");
        gnd(x + w * .5, y + hh * .75, 30, hh * .25, "drive");
        car(x + w * .5 + 15, y + hh * .82, Math.PI / 2, pick(["phantom", "velo", "comet"], r()));
        trees(18, r() < .5 ? "palm" : "oak", { x: x + 10, y: y + hh * .7, w: w * .4, h: hh * .28 });
        trees(8, "oak", { x: x + w * .6, y: y + hh * .5, w: w * .38, h: hh * .45 });
        break;
      }
      case "hotel2": {
        gnd(x, y, w, hh, "plaza");
        bld(x + 30, y + 30, w * .5, hh * .55, "hotel", { floors: 14 + Math.floor(r() * 6), roof: "#d9c6a3", sign: "GRAND SUNDOWN" });
        bld(x + w * .62, y + 40, w * .3, hh * .3, "pool", { floors: 0 });
        trees(12, "palm", { x: x + w * .58, y: y + hh * .45, w: w * .4, h: hh * .5 });
        break;
      }
      case "factory2": {
        gnd(x, y, w, hh, "yard");
        bld(x + 30, y + 30, w * .55, hh * .45, "factory", { floors: 4, roof: "#8d8d83" });
        for (let k = 0; k < 3; k++) prop(x + w * .75, y + 60 + k * 70, "chimney");
        for (let k = 0; k < 6; k++) bld(x + 30 + k * 76, y + hh * .7, 64, 26, "container", { color: pick(["#a8553f", "#3f6b80", "#6b7b3f", "#c08a3a"], r()) });
        car(x + w - 70, y + hh * .58, Math.PI, "hauler");
        break;
      }
      case "containers2": {
        gnd(x, y, w, hh, "yard");
        for (let rr = 0; rr < Math.floor((hh - 40) / 40); rr++) for (let k = 0; k < Math.floor((w - 40) / 66); k++) if (r() < .7 && !(rr % 4 === 3)) bld(x + 20 + k * 66, y + 20 + rr * 40, 58, 26, "container", { color: pick(["#a8553f", "#3f6b80", "#6b7b3f", "#c08a3a", "#7b4f6b", "#5b6770"], r()) });
        prop(x + w - 40, y + hh / 2, "crane");
        break;
      }
      default:
        gnd(x, y, w, hh, "lawn");
        trees(5, "oak");
    }
  }

  function venueLot(L, inn, v, h) {
    const { bld, prop, gnd, car, r, parkingRow, trees } = h;
    const { x, y, w, h: hh } = inn;
    L.type = "venue";
    L.district = L.region === "city" ? cityDistrict(L.i, L.j).id : L.region;
    const front = y + hh; // south edge of the lot interior (marker side)
    const S = v.service;
    const sign = v.name.toUpperCase();
    if (S === "safehouse") {
      gnd(x, y, w, hh, "lot");
      bld(x + 6, y + 8, w * .56, 62, "motel", { floors: 2, roof: "#cf9277", sign: "PALM MOTEL" });
      bld(x + 6, y + 80, 52, Math.max(30, hh - 150), "rooms", { floors: 1, roof: "#c98b72" });
      bld(x + w * .55, y + 92, w * .32, hh * .28, "pool", { floors: 0 });
      gnd(x + 6, front - 58, 64, 48, "garage");
      prop(x + w - 14, y + 18, "palm");
    } else if (S === "clothes") {
      gnd(x, y, w, hh, "plaza");
      bld(x + 10, y + 10, w - 20, hh * .55, "store", { floors: v.tier === "lux" ? 4 : 1, roof: v.tier === "lux" ? "#c9b8c8" : "#a8afb2", sign, awning: v.tier === "lux" ? "#7b4f6b" : "#ad6d78" });
      trees(2, v.tier === "lux" ? "oak" : "palm", { x: x + 10, y: front - 50, w: 40, h: 40 });
    } else if (S === "guns") {
      gnd(x, y, w, hh, "lot");
      bld(x + 10, y + 10, w * .6, hh * .5, "store", { floors: 1, roof: "#9b9b8c", sign, awning: "#677b68" });
      if (v.range) { gnd(x + w * .66, y + 10, w * .3, hh * .6, "range"); }
      parkingRow(x + 14, front - 46, w - 28, -Math.PI / 2, 6, .3);
    } else if (S === "spray") {
      gnd(x, y, w, hh, "lot");
      bld(x + 8, y + 8, w - 16, hh * .42, "garagebldg", { floors: 1, roof: "#8fa6a0", sign, awning: "#408887", bay: true });
      gnd(x + w / 2 - 40, y + hh * .42 + 8, 80, hh * .58 - 10, "bay");
    } else if (S === "dealer") {
      gnd(x, y, w, hh, "plaza");
      bld(x + 10, y + 10, w - 20, hh * .38, "showroom", { floors: 2, roof: v.tier === "lux" ? "#b8c3c9" : "#a6b4ab", sign, awning: v.tier === "lux" ? "#2f3b52" : "#487f80" });
      gnd(x + 10, y + hh * .38 + 18, w - 20, hh * .62 - 28, "showfloor");
    } else if (S === "hospital") {
      gnd(x, y, w, hh, "plaza");
      bld(x + 16, y + 16, w - 32, hh * (v.span > 1 ? .55 : .5), "hospital", { floors: v.span > 1 ? 8 : 2, roof: "#d7d9cf", sign, helipad: v.span > 1 });
      if (v.span > 1) for (let k = 0; k < 2; k++) car(x + 60 + k * 40, front - 40, -Math.PI / 2, "medic");
    } else if (S === "police") {
      gnd(x, y, w, hh, "lot");
      bld(x + 10, y + 10, w - 20, hh * .5, "precinct", { floors: 4, roof: "#9aa3ab", sign: "POLICE" });
      for (let k = 0; k < 3; k++) car(x + 30 + k * 40, y + hh * .5 + 50, -Math.PI / 2, "police");
    } else if (S === "casino") {
      gnd(x, y, w, hh, "plaza");
      const bh = hh * .56;
      bld(x + 20, y + 16, w - 40, bh, "casino", { floors: 6, sign: "CASINO" });
      gnd(x + w / 2 - 22, y + 16 + bh, 44, front - (y + 16 + bh) - 8, "carpet");
      prop(x + w / 2 - 90, y + 16 + bh + 50, "fountain"); prop(x + w / 2 + 90, y + 16 + bh + 50, "fountain");
      for (const fx of [.08, .92]) for (const fy of [.25, .5]) prop(x + w * fx, y + hh * fy, "palm");
      parkingRow(x + 24, front - 44, w * .3, -Math.PI / 2, 9, .85);
      parkingRow(x + w * .66, front - 44, w * .3, -Math.PI / 2, 9, .85);
      car(x + w / 2 - 50, y + 16 + bh + 18, 0, "phantom"); car(x + w / 2 + 50, y + 16 + bh + 18, Math.PI, "velo");
    } else if (S === "mall") {
      gnd(x, y, w, hh, "plaza");
      const bh = hh * .55;
      bld(x + 24, y + 18, w - 48, bh, "mall", { floors: 5, roof: "#c9c4b6", sign });
      gnd(x + w / 2 - 80, y + 18 + bh, 160, 30, "lot");
      trees(6, L.district === "downtown" ? "oak" : "palm", { x: x + 20, y: y + 18 + bh + 36, w: w - 40, h: 24 });
      parkingRow(x + 22, front - 44, w * .4, -Math.PI / 2, 12, .65);
      parkingRow(x + w * .56, front - 44, w * .4, -Math.PI / 2, 12, .65);
      car(x + w / 2 - 30, y + 18 + bh + 15, 0, "cab");
    } else if (S === "mosque") {
      gnd(x, y, w, hh, "lawn");
      gnd(x + 24, y + 24, w - 48, hh - 60, "plaza");
      const mw = w * .5, mh = hh * .4, mx0 = x + (w - mw) / 2, my0 = y + 44;
      bld(mx0, my0, mw, mh, "mosque", { floors: 3, dome: v.dome, sign });
      bld(mx0 + mw + 22, my0 - 4, 26, 26, "minaret", { floors: 10, dome: v.dome });
      prop(x + w / 2, my0 + mh + 56, "fountain");
      for (const fx of [.12, .88]) for (const fy of [.2, .45, .7]) prop(x + w * fx, y + hh * fy, "palm");
      parkingRow(x + 40, front - 44, w - 80, -Math.PI / 2, 14, .3);
    } else if (S === "food" && v.menu === "hawker") {
      gnd(x, y, w, hh, "plaza");
      bld(x + 18, y + 18, w - 36, hh * .5, "warehouse", { floors: 1, roof: "#b8644a", sign: "HAWKER CENTRE" });
      for (let k = 0; k < 4; k++) prop(x + 40 + k * (w - 80) / 3, y + hh * .5 + 50, "bush");
      parkingRow(x + 14, front - 46, w - 28, -Math.PI / 2, 6, .5);
    } else if (S === "food") {
      gnd(x, y, w, hh, "lot");
      bld(x + 30, y + 20, w * .5, hh * .42, "diner", { floors: 1, roof: "#d8b36a", sign: sign, awning: "#c4503c" });
      parkingRow(x + 14, front - 46, w - 28, -Math.PI / 2, 6, .4);
    } else if (S === "mart") {
      gnd(x, y, w, hh, "lot");
      bld(x + 20, y + 20, w * .6, hh * .45, "store", { floors: 1, roof: "#b7b6a7", sign, awning: "#c49a4c" });
      parkingRow(x + 14, front - 46, w - 28, -Math.PI / 2, 6, .4);
    } else if (S === "property") {
      gnd(x, y, w, hh, L.region === "desert" || L.region === "forest" ? "dirt" : "lawn");
      const style = v.id === "loft" ? "tower" : v.id === "cabin" ? "cabin" : v.id === "ranch" ? "ranch" : "villa";
      bld(x + 14, y + 14, w * .6, hh * .45, style, { floors: style === "tower" ? 16 : 2, roof: style === "tower" ? "#8f9ea6" : "#b9775f", deco: 2 });
      if (v.id === "villa" || v.id === "beachhouse") bld(x + w * .66, y + 20, w * .26, hh * .3, "pool", { floors: 0 });
      gnd(x + 6, front - 58, 64, 48, "garage");
      trees(4, L.region === "forest" ? "pine" : L.region === "desert" ? "cactus" : "palm", { x: x + w * .7, y: y + hh * .45, w: w * .28, h: hh * .3 });
    } else if (S === "dispatch") {
      gnd(x, y, w, hh, "yard");
      bld(x + 10, y + 10, w - 20, hh * .45, "warehouse", { floors: 2, roof: "#9b8f84", sign: "COUNTY FREIGHT" });
      car(x + 40, front - 40, -Math.PI / 2, "boxvan");
      car(x + w - 50, front - 40, -Math.PI / 2, "hauler");
    } else if (v.id === "tower") {
      gnd(x, y, w, hh, "plaza");
      bld(x + w * .25, y + hh * .15, w * .5, hh * .55, "tower", { floors: 40, roof: "#7f8e96", deco: 3, spire: true });
      prop(x + w / 2, y + hh * .85, "fountain");
      trees(10, "oak", { x: x + 10, y: y + hh * .75, w: w - 20, h: hh * .2 });
    } else if (v.id === "gardens") {
      gnd(x, y, w, hh, "lawn");
      bld(x + w * .3, y + 30, w * .4, hh * .2, "glass", { floors: 2 });
      for (let k = 0; k < 8; k++) gnd(x + 40 + (k % 4) * (w - 80) / 4, y + hh * .4 + Math.floor(k / 4) * hh * .25, (w - 80) / 4 - 16, hh * .2, "flowers");
      trees(14, "oak", { x: x + 10, y: y + hh * .85, w: w - 20, h: hh * .14 });
    } else if (v.id === "stadium") {
      gnd(x, y, w, hh, "lot");
      gnd(x + 60, y + 50, w - 120, hh - 160, "pitch");
      bld(x + 30, y + 20, w - 60, 28, "stand", { floors: 3 });
      bld(x + 30, y + hh - 110, w - 60, 28, "stand", { floors: 3 });
      bld(x + 20, y + 50, 28, hh - 160, "stand", { floors: 3 });
      bld(x + w - 48, y + 50, 28, hh - 160, "stand", { floors: 3 });
      parkingRow(x + 30, y + hh - 70, w - 60, -Math.PI / 2, 20, .5);
    } else if (v.id === "drivein") {
      gnd(x, y, w, hh, "dirt");
      bld(x + 60, y + 30, w - 120, 18, "screen", { floors: 4 });
      for (let rr = 0; rr < 5; rr++) for (let k = 0; k < 9; k++) { gnd(x + 70 + k * 46, y + 120 + rr * 70, 1, 30, "stall"); if (r() < .45) car(x + 93 + k * 46, y + 135 + rr * 70, -Math.PI / 2); }
      bld(x + w / 2 - 30, y + hh - 90, 60, 40, "booth");
    } else if (v.id === "yard") {
      gnd(x, y, w, hh, "yard");
      bld(x + 30, y + 30, w * .5, hh * .5, "foundry", { floors: 4, roof: "#8d7c6a", sign: "EAST FOUNDRY" });
      for (const k of [0, 1, 2]) prop(x + w * .7, y + 60 + k * 90, "chimney");
      car(x + 60, y + hh * .7, 0, "hauler");
    } else if (v.id === "sawmill") {
      gnd(x + 20, y + 20, w - 40, hh - 30, "dirt");
      bld(x + 40, y + 40, 140, 80, "mill", { floors: 2, roof: "#8a6a4f", sign: "PINEWOOD MILL" });
      for (let k = 0; k < 4; k++) prop(x + 200 + (k % 2) * 30, y + 60 + k * 30, "log");
      car(x + 80, y + hh - 40, 0, "rancher");
    } else if (v.id === "lodge") {
      gnd(x + 20, y + 40, w - 40, hh - 50, "dirt");
      bld(x + 60, y + 60, 150, 90, "cabin", { floors: 2, sign: "LODGE" });
      for (let k = 0; k < 6; k++) prop(x + 30 + r() * (w - 60), y + 20 + r() * 40, "pine");
    } else if (v.id === "fuel") {
      gnd(x + 10, y + 20, w - 20, hh - 20, "lot");
      bld(x + 30, y + 40, 110, 60, "shop", { floors: 1, roof: "#c7b5a1", sign: "REDROCK FUEL", awning: "#ad6953" });
      gnd(x + 150, y + 130, 120, 70, "canopy");
      for (let k = 0; k < 3; k++) prop(x + 170 + k * 40, y + 165, "pump");
      car(x + 60, y + hh - 30, 0, "hauler");
    } else {
      gnd(x, y, w, hh, "plaza");
      bld(x + 20, y + 20, w - 40, hh * .5, "store", { floors: 2, sign });
    }
  }

  // ---------------------------------------------------------------- places: markers
  for (const v of places) {
    if (v.noLot) { v.x = v.mx; v.y = v.my; continue; }
    const sy = (v.j + v.span) * B, c = hroad(v.i, v.j + v.span) || hroad(v.i + v.span - 1, v.j + v.span) || polyAt((v.i + v.span / 2) * B, sy, 4);
    v.x = (v.i + v.span / 2) * B;
    v.y = sy - (c ? HW[c] + SIDEWALK : 10) - 20;
  }
  // Marina City's landmarks: the marker goes at the entrance, on the pavement of the nearest ordinary street
  // (it's where you walk up to the hawker stalls, and where a GPS route ends)
  function entranceNear(x, y) {
    let best = null;
    const r = 8;
    for (let j = Math.floor(y / B) - r; j <= Math.floor(y / B) + r; j++) for (let i = Math.floor(x / B) - r; i <= Math.floor(x / B) + r; i++)
      for (const sg of segsAt(i, j)) {
        if (sg.cls > 2 || sg.p.kind) continue;
        const { d, t } = segDist(sg, x, y);
        if (!best || d < best.d) best = { d, sg, t };
      }
    if (!best) return null;
    const { sg, t } = best, px = sg.x1 + (sg.x2 - sg.x1) * t, py = sg.y1 + (sg.y2 - sg.y1) * t, l = Math.hypot(x - px, y - py) || 1;
    // the pavement is always clear of buildings (they keep back from it), so only water and landmark parts can be in the way;
    // checking those rather than calling blocked() keeps every block from being built at load time
    const lmSolid = (qx, qy) => { const c = LM_CELLS.get(Math.floor(qx / B) + "," + Math.floor(qy / B)); return !!c && c.b.some(b => b.solid && inOBB(b, qx, qy, 7)); };
    for (let o = HW[sg.cls] + SIDEWALK / 2; o < HW[sg.cls] + 80; o += 6) { const qx = px + (x - px) / l * o, qy = py + (y - py) / l * o; if (!lmSolid(qx, qy) && !water(qx, qy)) return { x: qx, y: qy }; }
    return { x: px + (x - px) / l * (HW[sg.cls] + 4), y: py + (y - py) / l * (HW[sg.cls] + 4) };
  }
  for (const v of places) if (v.marina) { const e = entranceNear(v.mx, v.my); if (e) { v.x = e.x; v.y = e.y; } }

  // ---------------------------------------------------------------- collision
  function solidAt(L, x, y, r) {
    for (const b of L.buildings) if (b.solid && x > b.x - r && x < b.x + b.w + r && y > b.y - r && y < b.y + b.h + r && (b.rot == null || inOBB(b, x, y, r))) return b;
    for (const p of L.props) if (p.r && (x - p.x) * (x - p.x) + (y - p.y) * (y - p.y) < (p.r + r) * (p.r + r)) return p;
    return null;
  }
  function blocked(x, y, r = 5) {
    if (x < r || y < r || x > width - r || y > height - r) return true;
    { const ni = Math.round(x / B), nj = Math.round(y / B); if (roundabouts.has(ni + "," + nj) && Math.hypot(x - ni * B, y - nj * B) < ISLAND + r) return true; }
    if (miniAt(x, y, r, true)) return true;
    { const tn = tunnelAt(x, y); if (tn && tn.depth > 0 && (tn.d < tn.hw || tn.depth > 10)) return tn.d + r > tn.hw + TUNNEL_WALL; }
    if (water(x, y) && !roadAt(x, y)) return true;
    const i = Math.floor(x / B), j = Math.floor(y / B);
    const L = lot(i, j);
    if (solidAt(L, x, y, r)) return true;
    const m = r + 12;
    const seen = [L.key];
    for (const [ax, ay] of [[x - m, y], [x + m, y], [x, y - m], [x, y + m]]) {
      const L2 = lot(Math.floor(ax / B), Math.floor(ay / B));
      if (seen.includes(L2.key)) continue;
      seen.push(L2.key);
      if (solidAt(L2, x, y, r)) return true;
    }
    return false;
  }
  // bullets: buildings only (props and trees let shots through)
  function wallAt(x, y) {
    if (x < 0 || y < 0 || x > width || y > height) return true;
    { const tn = tunnelAt(x, y); if (tn && tn.depth > 10) return tn.d > tn.hw + TUNNEL_WALL; }
    const L = lot(Math.floor(x / B), Math.floor(y / B));
    for (const b of L.buildings) if (b.solid && b.floors > 0 && x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h && (b.rot == null || inOBB(b, x, y))) return true;
    return false;
  }
  function eachNear(x, y, rx, ry, fn) {
    for (let j = Math.max(0, Math.floor((y - ry) / B)); j <= Math.min(rows - 1, Math.floor((y + ry) / B)); j++)
      for (let i = Math.max(0, Math.floor((x - rx) / B)); i <= Math.min(cols - 1, Math.floor((x + rx) / B)); i++) fn(i, j);
  }
  function eachLotNear(x, y, rx, ry, fn) {
    const seen = new Set();
    eachNear(x, y, rx, ry, (i, j) => { const L = lot(i, j); if (!seen.has(L.key)) { seen.add(L.key); fn(L); } });
  }
  function nearestNode(x, y, maxR = 4) {
    const ci = Math.round(x / B), cj = Math.round(y / B);
    let best = null, bd = Infinity;
    for (let r = 0; r <= maxR && !best; r++)
      for (let j = cj - r; j <= cj + r; j++) for (let i = ci - r; i <= ci + r; i++) {
        if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== r || !nodeClass(i, j)) continue;
        const d = Math.hypot(i * B - x, j * B - y);
        if (d < bd) { bd = d; best = [i, j]; }
      }
    return best;
  }

  // ---------------------------------------------------------------- A* routing on the road graph
  // Graph nodes: grid nodes (index j*NW+i) and free junctions (index NN+k). Edges: grid streets
  // and curved roads. State = node*4 + arrival axis, so turns can be penalised.
  const NW = cols + 1, NN = NW * (rows + 1);
  const freeNodes = [...pnodes.values()].filter(n => !n.grid);
  freeNodes.forEach((n, k) => { n.idx = NN + k; });
  for (const n of pnodes.values()) if (n.grid) n.idx = n.grid[1] * NW + n.grid[0];
  const TOTAL = NN + freeNodes.length;
  const gS = new Float32Array(TOTAL * 4), came = new Int32Array(TOTAL * 4), how = new Int32Array(TOTAL * 4), stamp = new Uint32Array(TOTAL * 4);
  let gen = 0;
  const nodeOf = idx => idx >= NN ? freeNodes[idx - NN] : null;
  const posOf = idx => idx >= NN ? freeNodes[idx - NN] : { x: (idx % NW) * B, y: ((idx / NW) | 0) * B };
  const keyIdx = k => { if (Array.isArray(k)) return k[1] * NW + k[0]; const n = pnodes.get(k); return n ? n.idx : -1; };
  function polyExits(idx) { // curved roads leaving this node → [{p, fwd, to, dOut, dIn}]
    let list;
    if (idx < NN) { const i = idx % NW, j = (idx / NW) | 0; list = []; for (let d = 0; d < 4; d++) { const a = attach(i, j, d); if (a) list.push(a); } }
    else list = nodeOf(idx).adj;
    return list.map(({ p, fwd }) => {
      const pts = p.pts, n = pts.length, far = pnodes.get(fwd ? p.b : p.a);
      const s0 = fwd ? pts[0] : pts[n - 1], s1 = fwd ? pts[Math.min(2, n - 1)] : pts[Math.max(0, n - 3)];
      const e1 = fwd ? pts[Math.max(0, n - 3)] : pts[Math.min(2, n - 1)], e0 = fwd ? pts[n - 1] : pts[0];
      return { p, fwd, to: far.idx, dOut: axisDir(s1.x - s0.x, s1.y - s0.y), dIn: axisDir(e0.x - e1.x, e0.y - e1.y) };
    });
  }
  // returns [{x, y, node?}] along road centre lines, or null
  function findPath(a, b, maxIter = 200000, roadsBefore = Infinity) { // roadsBefore: use only roads numbered below this
    const s = keyIdx(a), goal = keyIdx(b);
    if (s < 0 || goal < 0) return null;
    gen++;
    const gp = posOf(goal);
    const hf = [], hi = [];
    const push = (f, idx) => {
      let k = hf.length;
      hf.push(f); hi.push(idx);
      while (k > 0) { const q = (k - 1) >> 1; if (hf[q] <= f) break; hf[k] = hf[q]; hi[k] = hi[q]; k = q; }
      hf[k] = f; hi[k] = idx;
    };
    const pop = () => {
      const top = hi[0], lf = hf.pop(), li = hi.pop();
      if (hf.length) {
        let k = 0;
        for (;;) {
          let c = 2 * k + 1;
          if (c >= hf.length) break;
          if (c + 1 < hf.length && hf[c + 1] < hf[c]) c++;
          if (hf[c] >= lf) break;
          hf[k] = hf[c]; hi[k] = hi[c]; k = c;
        }
        hf[k] = lf; hi[k] = li;
      }
      return top;
    };
    const heur = idx => { const q = posOf(idx); return (Math.abs(q.x - gp.x) + Math.abs(q.y - gp.y)) / B * .55; };
    for (let d = 0; d < 4; d++) { const st = s * 4 + d; gS[st] = 0; came[st] = -1; how[st] = -1; stamp[st] = gen; push(heur(s), st); }
    let it = 0;
    const relax = (st, g, node, d, nd, nIdx, dIn, cost, viaPoly) => {
      const ns = nIdx * 4 + dIn, c = g + cost + (came[st] >= 0 && nd !== d ? 2.2 : 0);
      if (stamp[ns] !== gen || c < gS[ns]) { stamp[ns] = gen; gS[ns] = c; came[ns] = st; how[ns] = viaPoly; push(c + heur(nIdx), ns); }
    };
    while (hf.length && it++ < maxIter) {
      const st = pop(), node = st >> 2, d = st & 3, g = gS[st];
      if (node === goal) {
        const chain = [];
        for (let k = st; k >= 0; k = came[k]) chain.push(k);
        chain.reverse();
        const out = [];
        chain.forEach((k, n) => {
          const idx = k >> 2, h = how[k];
          if (h >= 0) { const p = polys[h >> 1], fwd = (h & 1) === 1, pts = fwd ? p.pts : p.pts.slice().reverse(); for (let m = 1; m < pts.length - 1; m++) out.push({ x: pts[m].x, y: pts[m].y }); }
          const q = posOf(idx);
          out.push({ x: q.x, y: q.y, node: idx });
        });
        return out;
      }
      if (node < NN) {
        const i = node % NW, j = (node / NW) | 0;
        for (let nd = 0; nd < 4; nd++) {
          if (came[st] >= 0 && how[st] < 0 && nd === (d + 2) % 4) continue;
          const c = edge(i, j, nd);
          if (!c) continue;
          relax(st, g, node, d, nd, (j + DY[nd]) * NW + i + DX[nd], nd, c === 2 ? .8 : 1, -1);
        }
      }
      for (const ex of polyExits(node)) {
        if (ex.p.id >= roadsBefore || (came[st] >= 0 && ex.dOut === (d + 2) % 4 && how[st] >= 0 && polys[how[st] >> 1] === ex.p)) continue;
        relax(st, g, node, d, ex.dOut, ex.to, ex.dIn, ex.p.len / B * (ex.p.cls === 3 ? .5 : ex.p.cls === 2 ? .75 : .9), ex.p.id * 2 + (ex.fwd ? 1 : 0));
      }
    }
    return null;
  }
  // the nearest graph node of any kind → grid [i, j] or junction key
  function nearestAny(x, y) {
    const g = nearestNode(x, y, 3);
    let best = g, bd = g ? Math.hypot(g[0] * B - x, g[1] * B - y) : Infinity;
    for (const n of freeNodes) { const d = Math.hypot(n.x - x, n.y - y); if (d < bd) { bd = d; best = n.key; } }
    return best;
  }
  // a drivable lane spot near (x, y): {x, y, a}
  function roadSpot(x, y) {
    const n = nearestNode(x, y, 3), pp = nearestPoly(x, y, 900);
    if (n && (!pp || Math.hypot(n[0] * B - x, n[1] * B - y) < pp.d + 200)) {
      for (let d = 0; d < 4; d++) { const c = edge(n[0], n[1], d); if (c) { const o = laneOffset(c, 0); return { x: n[0] * B + DX[d] * 70 - DY[d] * o, y: n[1] * B + DY[d] * 70 + DX[d] * o, a: Math.atan2(DY[d], DX[d]) }; } }
    }
    if (pp) {
      const q = polyLane(pp.p, true, 0), k = Math.min(q.length - 2, pp.k);
      return { x: q[k].x, y: q[k].y, a: Math.atan2(q[k + 1].y - q[k].y, q[k + 1].x - q[k].x) };
    }
    return null;
  }

  // ---------------------------------------------------------------- races
  // via: grid nodes [i, j] or junction names; the route between them is solved on the road graph
  const races = [
    { id: "strip", name: "Palm Strip Sprint", kind: "City circuit", via: [[106, 128], [126, 128], [126, 112], [102, 112], [102, 128], [106, 128]], laps: 1, prize: 1200, model: "comet" },
    { id: "downtown", name: "Downtown Circuit", kind: "2-lap circuit", via: [[118, 88], [142, 88], [142, 104], [118, 104], [118, 88]], laps: 2, prize: 2200, model: "velo" },
    { id: "riverrun", name: "River Run", kind: "Bridge circuit", via: [[134, 96], [174, 96], [174, 120], [134, 120], [134, 96]], laps: 1, prize: 1800, model: "stallion" },
    { id: "ocean", name: "Ocean Drive Dash", kind: "Coastal sprint", via: [[ow + 2, CITY.y1], [oe - 2, CITY.y1]], laps: 1, prize: 1500, model: "comet" },
    { id: "terrace", name: "Terrace Loop", kind: "Hill circuit", via: [[86, 56], [110, 56], [110, 72], [86, 72], [86, 56]], laps: 1, prize: 1300, model: "stallion" },
    { id: "beltway", name: "Beltway Blast", kind: "Expressway sprint", via: [rampGrid.rampN86, JN("rampN86"), JN("rampN166"), JN("rampE152"), rampGrid.rampE152], laps: 1, prize: 2600, model: "velo" },
    { id: "pines", name: "Pinewood Run", kind: "Forest rally", via: [[19, 62], [19, 60], JN("beltNW"), JN("rampW88"), [24, 66], [19, 66], [19, 62]], laps: 1, prize: 2400, model: "mesa" },
    { id: "dunes", name: "Redrock Rally", kind: "Desert rally", via: [[213, 100], [213, 102], "mesaJ", "mesaFar", JN("rampE152"), JN("beltMesa"), "mesaJ", [213, 102], [213, 100]], laps: 1, prize: 2400, model: "rancher" },
    { id: "drag", name: "Airfield Drag", kind: "Drag race", points: [[201 * B, 50 * B], [228.5 * B, 50 * B]], laps: 1, prize: 900, model: "phantom" },
    { id: "boonlay", name: "Boon Lay Sprint", kind: "Arterial sprint", via: ["blw1", "blw4", "blw7", "blw10", "blw12"], laps: 1, prize: 2000, model: "velo" },
    { id: "strait", name: "Strait Run", kind: "Tunnel & bridge sprint", via: ["redrockJ", "tunnelW", "tunnelE", "bridgeE", "wchNorth", "wchSouth", "causewayE", "causewayW", "redrockJ"], laps: 1, prize: 3500, model: "comet", newRoads: true },
    { id: "tour", name: "Sundown Grand Tour", kind: "Cross-county", via: [[118, 72], rampGrid.rampN118, JN("rampN118"), JN("beltNW"), [19, 60], [19, 66], [24, 66], JN("rampW88"), rampGrid.rampW88, [118, 88], [118, 72]], laps: 1, prize: 5000, model: "velo" }
  ];
  const raceCache = new Map();
  function raceRoute(rc) {
    if (raceCache.has(rc.id)) return raceCache.get(rc.id);
    let points = [];
    const cps = [];
    if (rc.points) {
      points = rc.points.map(([x, y]) => ({ x, y }));
      const [a, b] = points, n = 6;
      for (let k = 1; k <= n; k++) cps.push({ x: a.x + (b.x - a.x) * k / n, y: a.y + (b.y - a.y) * k / n });
    } else {
      for (let k = 0; k + 1 < rc.via.length; k++) {
        // races from before the link keep to the roads they were designed on
        const seg = findPath(JN(rc.via[k]), JN(rc.via[k + 1]), 200000, rc.newRoads ? Infinity : LEGACY_POLYS);
        if (!seg) return null;
        points = points.concat(points.length ? seg.slice(1) : seg);
      }
      // checkpoints: at corners, and at least every ~1600 units, never closer than 420
      let since = 0, lastCp = 0;
      for (let k = 1; k < points.length; k++) {
        since += Math.hypot(points[k].x - points[k - 1].x, points[k].y - points[k - 1].y);
        const p0 = points[k - 1], p1 = points[k], p2 = points[k + 1];
        let turn = 0;
        if (p2) { const a1 = Math.atan2(p1.y - p0.y, p1.x - p0.x), a2 = Math.atan2(p2.y - p1.y, p2.x - p1.x); turn = Math.abs(Math.atan2(Math.sin(a2 - a1), Math.cos(a2 - a1))); }
        const last = k === points.length - 1;
        if (last || (since > 420 && (turn > .6 || since > 1600))) { cps.push({ x: p1.x, y: p1.y }); since = 0; lastCp = k; }
      }
    }
    const lapCps = [];
    for (let l = 0; l < rc.laps; l++) lapCps.push(...cps.map(c => ({ ...c, lap: l })));
    const a0 = Math.atan2(points[1].y - points[0].y, points[1].x - points[0].x);
    const start = rc.points ? { x: points[0].x - 30, y: points[0].y, a: a0 } : { x: points[0].x + Math.cos(a0) * 70, y: points[0].y + Math.sin(a0) * 70, a: a0 };
    let len = 0;
    for (let k = 1; k < points.length; k++) len += Math.hypot(points[k].x - points[k - 1].x, points[k].y - points[k - 1].y);
    const first = rc.via ? rc.via[0] : null, lastV = rc.via ? rc.via[rc.via.length - 1] : null;
    const out = { points, checkpoints: lapCps, start, length: len * rc.laps, loop: !!first && String(first) === String(lastV) };
    raceCache.set(rc.id, out);
    return out;
  }
  for (const rc of races) { const r = raceRoute(rc); rc.x = r.start.x; rc.y = r.start.y; }
  // roundabouts at some big avenue crossings (never on a race line, next to a venue, or at a ramp)
  {
    const raceNodes = new Set();
    for (const rc of races) for (const q of raceRoute(rc).points) raceNodes.add(Math.round(q.x / B) + "," + Math.round(q.y / B));
    for (let j = CITY.y0 + 8; j < CITY.y1; j += 8) for (let i = CITY.x0 + 8; i < CITY.x1; i += 8) {
      if (hash(i, j, 404) > .11 || raceNodes.has(i + "," + j) || branches(i, j) !== 4) continue;
      if ([0, 1, 2, 3].some(d => attach(i, j, d))) continue;
      let busy = false;
      for (let a = -1; a <= 0; a++) for (let b = -1; b <= 0; b++) if (venueBlock.has((i + a) + "," + (j + b)) || zoneAt(i + a, j + b) || inArt(i + a, j + b)) busy = true;
      if (!busy && [[-1, -1], [0, -1], [-1, 0], [0, 0]].every(([a, b]) => inCity(i + a, j + b) && !water((i + a + .5) * B, (j + b + .5) * B))) roundabouts.add(i + "," + j);
    }
  }
  const isRoundabout = (i, j) => roundabouts.has(i + "," + j);

  return {
    B, cols, rows, width, height, HW, SIDEWALK, DX, DY, CITY, TOWNS, AIRPORT, LAKE, PIERS, STUNTS,
    clamp, distance, hash, mod, pick, region, urban, cityDistrict, district, area, streetName,
    water, ocean, inRiver, inLake, onPier, riverX, coastY,
    vroad, hroad, bridge, edge, nodeClass, nodeHW, branches, crossHW, roadAt, sidewalkAt, surface, laneOffset,
    places, byId, races, raceRoute, packages, pickups,
    lot, blocked, wallAt, eachNear, eachLotNear, nearestNode, findPath, merged, cellType,
    polys, pnodes, attach, link, polyAt, polyName, nearestPoly, polyLane, segsAt, nearestAny, roadSpot, gkey,
    ZONES, zoneAt, isRoundabout, roundabouts, RB, ISLAND, culdesacs, miniRb, MRB, MISLAND, miniAt, miniOf: key => miniRb.find(m2 => m2.key === key) || null, isMiniRb: key => miniRb.some(m2 => m2.key === key), JN,
    signals, sigState, sigArms, inArt, ART_NAME, nearCanal, CANAL,
    MAP: MD, LABELS: MD.labels, inMarina, marinaDistrict, MDIST, obbCorners, walkPoly, cumOf, elev, elevGrid, waterBodyAt, terrainAt, inPoly, tunnelAt, LEGACY_POLYS, SIGNS, PORTAL_CLEAR, TUNNEL_WALL,
    // does this cell need its water drawn? (cheap test before sampling water() across it)
    nearWaterCell: (i, j, reg = region(i, j)) => nearCanal(i, j) || reg === "beach" || reg === "ocean" || nearWaterBody(i, j) || Math.abs((i + .5) * B - riverX((j + .5) * B)) < 1.6 * B || Math.hypot((i + .5) * B - LAKE.x, (j + .5) * B - LAKE.y) < LAKE.r * 1.3 + B
  };
})();
if (typeof module !== "undefined") module.exports = World;
