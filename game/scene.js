"use strict";

/* Camera, world rendering, lighting, radar and atlas. */
const Scene = (() => {
  const W = World, G = Game, A = Art, E = Ent, D = Data, B = W.B;
  const canvas = document.querySelector("#world"), c = canvas.getContext("2d", { alpha: false });
  const radar = document.querySelector("#radar"), rc = radar.getContext("2d");
  const light = document.createElement("canvas"), lc = light.getContext("2d");
  let dpr = 1, view = { left: 0, top: 0, w: 1, h: 1, zoom: 1 };
  const coarse = typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches;
  const q = { dpr: coarse ? 1.35 : 1.6, max: coarse ? 1.5 : 1.6, budget: coarse ? 3 : 5 };
  const hyp = Math.hypot;
  const REGION_COL = { city: "#b6ab91", town: "#b5ab8b", forest: "#859263", desert: "#d5b884", beach: "#e4d2a2", airport: "#a39e8c", ocean: "#4d8f98", mountain: "#b98a62", plain: "#93a266" };
  const MAP_COL = { city: "#8d8f80", town: "#8f8e7c", forest: "#5f7655", desert: "#c2a273", beach: "#dcc893", airport: "#9a9586", ocean: "#3f7f8a", mountain: "#a8774f", plain: "#7f9258" };
  // mountains on the maps: tinted by height and lit from the north-west, like a relief map
  const MTN = [[0, [194, 162, 115]], [.3, [178, 133, 90]], [.6, [150, 100, 66]], [1, [110, 70, 46]]];
  function mtnRGB(x, y) {
    const e = W.elev(x, y), d = 140, lit = (W.elev(x - d, y - d) - W.elev(x + d, y + d)) * 2.4, f = 1 + Math.max(-.3, Math.min(.3, lit));
    let k = 1; while (k < MTN.length - 1 && e > MTN[k][0]) k++;
    const [e0, c0] = MTN[k - 1], [e1, c1] = MTN[k], t = Math.max(0, Math.min(1, (e - e0) / (e1 - e0)));
    return c0.map((v, n) => Math.round((v + (c1[n] - v) * t) * f));
  }
  const mtnCol = (x, y) => "rgb(" + mtnRGB(x, y).join(",") + ")";
  const rgbOf = hex => [1, 3, 5].map(k => parseInt(hex.slice(k, k + 2), 16));

  function toWorld(cx, cy) { return { x: view.left + cx / view.zoom, y: view.top + cy / view.zoom }; }

  // ---------------------------------------------------------------- pictograms (markers, radar, map)
  function icon(ctx, kind, x, y, s = 1, col = "#ffe1a9") {
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
    ctx.fillStyle = col; ctx.strokeStyle = col; ctx.lineWidth = 1.3;
    const R = (a, b, w, h) => ctx.fillRect(a, b, w, h);
    switch (kind) {
      case "bed": case "home": ctx.beginPath(); ctx.moveTo(-5, 0); ctx.lineTo(0, -5); ctx.lineTo(5, 0); ctx.fill(); R(-4, 0, 8, 5); ctx.fillStyle = "#394a3f"; R(-1, 2, 2, 3); break;
      case "shirt": ctx.beginPath(); ctx.moveTo(-5, -3); ctx.lineTo(-2, -5); ctx.lineTo(2, -5); ctx.lineTo(5, -3); ctx.lineTo(4, 0); ctx.lineTo(3, -1); ctx.lineTo(3, 5); ctx.lineTo(-3, 5); ctx.lineTo(-3, -1); ctx.lineTo(-4, 0); ctx.fill(); break;
      case "spray": R(-2.5, -2, 5, 7); R(-1.5, -4, 3, 2); R(2, -5, 3, 1); R(3, -3, 2, 1); break;
      case "target": ctx.beginPath(); ctx.arc(0, 0, 5, 0, 7); ctx.stroke(); ctx.beginPath(); ctx.arc(0, 0, 2, 0, 7); ctx.fill(); R(-6, -.5, 12, 1); R(-.5, -6, 1, 12); break;
      case "car": R(-5, -1, 10, 4); R(-3, -3, 6, 2); ctx.fillStyle = "#394a3f"; R(-4, 3, 2, 1); R(2, 3, 2, 1); break;
      case "health": R(-1.5, -5, 3, 10); R(-5, -1.5, 10, 3); break;
      case "badge": ctx.beginPath(); for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, r = k % 2 ? 2.2 : 5.5; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); } ctx.fill(); break;
      case "food": ctx.beginPath(); ctx.arc(0, -1, 5, Math.PI, 0); ctx.fill(); R(-5, 0, 10, 1.5); R(-5, 2.5, 10, 2); break;
      case "bag": R(-4, -2, 8, 7); ctx.beginPath(); ctx.arc(0, -2, 2.5, Math.PI, 0); ctx.stroke(); ctx.fillStyle = "#394a3f"; R(-.5, 0, 1, 4); break;
      case "box": R(-4.5, -4.5, 9, 9); ctx.fillStyle = "#394a3f"; R(-4.5, -.5, 9, 1); R(-.5, -4.5, 1, 9); break;
      case "flag": R(-4, -5, 1.5, 10); for (let a = 0; a < 3; a++) for (let b = 0; b < 2; b++) { ctx.fillStyle = (a + b) % 2 ? "#394a3f" : col; R(-2.5 + a * 2.5, -5 + b * 2.5, 2.5, 2.5); } break;
      case "star": ctx.beginPath(); for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, r = k % 2 ? 2.2 : 5.5; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); } ctx.fill(); break;
      case "plane": R(-5, -1, 10, 2); R(-1, -5, 2, 10); R(-5, -3, 1.5, 6); break;
      case "fuel": R(-4, -4, 6, 9); R(2, -2, 2, 1); R(3, -2, 1, 5); break;
      case "unknown": ctx.font = "bold 11px monospace"; ctx.textAlign = "center"; ctx.fillText("?", 0, 4); ctx.textAlign = "left"; break;
      case "dice": R(-5, -5, 10, 10); ctx.fillStyle = "#24312a"; for (const [a, b] of [[-2.6, -2.6], [2.6, 2.6], [0, 0], [2.6, -2.6], [-2.6, 2.6]]) { ctx.beginPath(); ctx.arc(a, b, 1.1, 0, 7); ctx.fill(); } break;
      case "skull": ctx.beginPath(); ctx.arc(0, -1, 4.6, 0, 7); ctx.fill(); R(-2.6, 2, 5.2, 3.4); ctx.fillStyle = "#24312a"; ctx.beginPath(); ctx.arc(-1.8, -1.2, 1.3, 0, 7); ctx.arc(1.8, -1.2, 1.3, 0, 7); ctx.fill(); R(-.5, 1, 1, 1.4); R(-1.5, 4, .8, 1.4); R(.7, 4, .8, 1.4); break;
      case "mosque": ctx.beginPath(); ctx.arc(-1, 0, 3.8, Math.PI, 0); ctx.fill(); R(-5, 0, 8, 5); R(4, -5, 1.6, 10); R(3.6, -5.5, 2.4, 1.2); ctx.fillStyle = "#394a3f"; R(-2, 2, 2, 3); break;
      case "mall": R(-5, -4, 10, 2); R(-4.5, -2, 9, 7); ctx.fillStyle = "#394a3f"; R(-1, 1, 2, 4); R(-3.5, -1, 2, 2); R(1.5, -1, 2, 2); break;
      default: ctx.beginPath(); ctx.arc(0, 0, 3.5, 0, 7); ctx.fill();
    }
    ctx.restore();
  }

  // ---------------------------------------------------------------- mini tiles (radar & map)
  const minis = new Map();
  function mini(i, j) {
    const key = i + "," + j;
    let cv = minis.get(key);
    if (cv) return cv;
    const S = 32, k = S / B;
    cv = document.createElement("canvas"); cv.width = S; cv.height = S;
    const m = cv.getContext("2d");
    const reg = W.region(i, j);
    m.fillStyle = MAP_COL[reg]; m.fillRect(0, 0, S, S);
    if (reg === "mountain") { // shaded relief, sampled small and scaled up smoothly
      const t = document.createElement("canvas"); t.width = t.height = 8;
      const tc = t.getContext("2d");
      for (let a = 0; a < 8; a++) for (let b = 0; b < 8; b++) { tc.fillStyle = mtnCol(i * B + (a + .5) * 40, j * B + (b + .5) * 40); tc.fillRect(a, b, 1, 1); }
      m.imageSmoothingEnabled = true; m.drawImage(t, 0, 0, S, S);
    }
    const nearW = W.nearWaterCell(i, j, reg);
    if (nearW) { m.fillStyle = "#4f93a0"; for (let a = 0; a < 16; a++) for (let b = 0; b < 16; b++) if (W.water(i * B + a * 20 + 10, j * B + b * 20 + 10)) m.fillRect(a * 2, b * 2, 2, 2); }
    const L = W.lot(i, j);
    m.fillStyle = reg === "forest" ? "#4f6648" : reg === "mountain" ? "#6e432c" : "#6c7166";
    for (const b of L.buildings) if (b.floors) {
      if (b.rot != null) { m.beginPath(); W.obbCorners(b).forEach(([x, y], n) => n ? m.lineTo((x - i * B) * k, (y - j * B) * k) : m.moveTo((x - i * B) * k, (y - j * B) * k)); m.fill(); }
      else m.fillRect((b.x - i * B) * k, (b.y - j * B) * k, Math.max(1, b.w * k), Math.max(1, b.h * k));
    }
    m.fillStyle = "#e3dbc0";
    const seg = (cl, v, x, y) => { const w = Math.max(1.4, W.HW[cl] * 2 * k * .9); if (v) m.fillRect(x - w / 2, y, w, S); else m.fillRect(x, y - w / 2, S, w); };
    for (const [ii, x] of [[i, 0], [i + 1, S]]) { const cl = W.vroad(ii, j); if (cl) seg(cl, true, x, 0); }
    for (const [jj, y] of [[j, 0], [j + 1, S]]) { const cl = W.hroad(i, jj); if (cl) seg(cl, false, 0, y); }
    const segs = W.segsAt(i, j);
    if (segs.length) {
      m.save(); m.translate(-i * B * k, -j * B * k); m.lineCap = "round";
      for (const sg of segs) {
        m.strokeStyle = sg.p.arterial ? "#f6dcaa" : sg.cls === 3 ? "#f2c27a" : "#e3dbc0"; m.lineWidth = Math.max(1.6, sg.hw * 2 * k * .9);
        if (sg.p.kind === "tunnel") { m.setLineDash([5, 4]); m.lineDashOffset = -sg.cum * k; m.lineCap = "butt"; m.globalAlpha = .75; }
        m.beginPath(); m.moveTo(sg.x1 * k, sg.y1 * k); m.lineTo(sg.x2 * k, sg.y2 * k); m.stroke();
        if (sg.p.kind === "tunnel") { m.setLineDash([]); m.lineCap = "round"; m.globalAlpha = 1; }
      }
      m.restore();
    }
    for (const [a, b] of [[i, j], [i + 1, j], [i, j + 1], [i + 1, j + 1]]) if (W.isRoundabout(a, b)) { m.fillStyle = "#e3dbc0"; m.beginPath(); m.arc((a - i) * S, (b - j) * S, 6.5, 0, 7); m.fill(); m.fillStyle = "#6f8a5a"; m.beginPath(); m.arc((a - i) * S, (b - j) * S, 2.6, 0, 7); m.fill(); }
    for (const q of W.miniRb) if (q.r > 50 && q.x >= i * B - 120 && q.x < (i + 1) * B + 120 && q.y >= j * B - 120 && q.y < (j + 1) * B + 120) { m.strokeStyle = "#e3dbc0"; m.lineWidth = 3; m.beginPath(); m.arc((q.x - i * B) * k, (q.y - j * B) * k, q.r * k * .85, 0, 7); m.stroke(); }
    for (const key of W.culdesacs) { const n = W.pnodes.get(key); if (n && n.x >= i * B - 40 && n.x < (i + 1) * B + 40 && n.y >= j * B - 40 && n.y < (j + 1) * B + 40) { m.fillStyle = "#e3dbc0"; m.beginPath(); m.arc((n.x - i * B) * k, (n.y - j * B) * k, 4, 0, 7); m.fill(); } }
    if (reg === "airport") { m.fillStyle = "#5d5f60"; const ry = 50 * B - j * B; if (Math.abs(ry - 16 / k) < 400) m.fillRect(0, (50 * B - 66 - j * B) * k, S, 132 * k); }
    minis.set(key, cv);
    if (minis.size > 1600) minis.delete(minis.keys().next().value);
    return cv;
  }
  // The full county map is drawn once. It's built a slice at a time in idle moments after the game starts,
  // so opening the map doesn't stall; baseMap() finishes the job at once if it's needed sooner.
  let base = null, baseJob = null;
  function baseMap() {
    if (base) return base;
    if (!baseJob) baseJob = baseBuild();
    while (!baseJob.next().done);
    return base;
  }
  {
    const idle = window.requestIdleCallback ? (f => requestIdleCallback(f, { timeout: 1500 })) : (f => setTimeout(() => f({ timeRemaining: () => 6, didTimeout: false }), 120));
    const warm = dl => {
      if (base) return;
      if (!baseJob) baseJob = baseBuild();
      do { if (baseJob.next().done) return; } while (dl.timeRemaining() > 3);
      idle(warm);
    };
    setTimeout(() => idle(warm), 2500);
  }
  function* baseBuild() {
    const s = 4, cv = document.createElement("canvas");
    cv.width = W.cols * s; cv.height = W.rows * s;
    const m = cv.getContext("2d");
    const DCOL = { downtown: "#7d7f78", terrace: "#86917a", westend: "#8f8b7c", midtown: "#888a7f", palm: "#94907c", southbank: "#9c9680", foundry: "#867e70" };
    // ground and water, two pixels a block, then scaled up
    const NX = W.cols * 2, NY = W.rows * 2, px = new ImageData(NX, NY), d = px.data;
    const COL = {}, DRGB = {}, WAT = rgbOf("#4f93a0");
    for (const k in MAP_COL) COL[k] = rgbOf(MAP_COL[k]);
    for (const k in DCOL) DRGB[k] = rgbOf(DCOL[k]);
    const put = (x, y, c) => { const o = (y * NX + x) * 4; d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = 255; };
    for (let j = 0; j < W.rows; j++) for (let i = 0; i < W.cols; i++) {
      const r = W.region(i, j), wet = W.nearWaterCell(i, j, r), cd = r === "city" ? W.cityDistrict(i, j) : null, c = cd ? DRGB[cd.id] || (DRGB[cd.id] = rgbOf(cd.color || "#8d8f80")) : COL[r];
      for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) {
        const x = (i + a / 2 + .25) * B, y = (j + b / 2 + .25) * B;
        put(i * 2 + a, j * 2 + b, wet && W.water(x, y) ? WAT : r === "mountain" ? mtnRGB(x, y) : c);
      }
      if (i === W.cols - 1 && j % 3 === 2) yield;
    }
    const pc = document.createElement("canvas"); pc.width = NX; pc.height = NY; pc.getContext("2d").putImageData(px, 0, 0);
    m.imageSmoothingEnabled = false; m.drawImage(pc, 0, 0, NX * 2, NY * 2);
    for (const pass of [1, 2]) {
      m.fillStyle = pass === 1 ? "#b9b39c" : "#efe6c8";
      for (let j = 0; j <= W.rows; j++) for (let i = 0; i <= W.cols; i++) {
        const v = W.vroad(i, j), h = W.hroad(i, j), urb = W.urban(W.region(Math.min(i, W.cols - 1), Math.min(j, W.rows - 1)));
        const wid = c => c === 2 ? 2 : urb ? .6 : 1.2;
        if (v && (pass === 2) === (v === 2 || !urb)) m.fillRect(i * s - wid(v) / 2, j * s, wid(v), s);
        if (h && (pass === 2) === (h === 2 || !urb)) m.fillRect(i * s, j * s - wid(h) / 2, s, wid(h));
        if (i === W.cols && j % 30 === 29) yield;
      }
    }
    m.lineCap = "round"; m.lineJoin = "round";
    for (const p of W.polys) {
      m.strokeStyle = p.arterial ? "#f6dcaa" : p.cls === 3 ? "#f2c27a" : p.cls === 2 ? "#efe6c8" : "#e8dcb4";
      m.lineWidth = p.cls === 3 ? 3.2 : p.cls === 2 ? 2 : 1.6;
      m.setLineDash(p.kind === "tunnel" ? [4, 3] : []);
      m.beginPath(); p.pts.forEach((q, k) => k ? m.lineTo(q.x / B * s, q.y / B * s) : m.moveTo(q.x / B * s, q.y / B * s)); m.stroke();
    }
    m.setLineDash([]);
    base = cv;
  }

  // ---------------------------------------------------------------- lighting
  function darkness(clock) {
    const h = clock / 60;
    if (h >= 7 && h < 18.5) return 0;
    if (h >= 20.5 || h < 5) return 1;
    if (h >= 18.5) return (h - 18.5) / 2;
    return 1 - (h - 5) / 2;
  }
  function lighting(t, dark) {
    if (light.width !== canvas.width || light.height !== canvas.height) { light.width = canvas.width; light.height = canvas.height; }
    lc.setTransform(1, 0, 0, 1, 0, 0);
    lc.globalCompositeOperation = "source-over";
    lc.clearRect(0, 0, light.width, light.height);
    lc.fillStyle = "rgba(10,16,42," + (.64 * dark).toFixed(3) + ")";
    lc.fillRect(0, 0, light.width, light.height);
    const z = view.zoom * dpr;
    lc.setTransform(z, 0, 0, z, -view.left * z, -view.top * z);
    lc.globalCompositeOperation = "destination-out";
    const hole = (x, y, r, a = 1) => {
      const g = lc.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, "rgba(0,0,0," + a + ")"); g.addColorStop(1, "rgba(0,0,0,0)");
      lc.fillStyle = g; lc.beginPath(); lc.arc(x, y, r, 0, 7); lc.fill();
    };
    const inView = (x, y, m = 120) => x > view.left - m && x < view.left + view.w + m && y > view.top - m && y < view.top + view.h + m;
    W.eachLotNear(view.left + view.w / 2, view.top + view.h / 2, view.w / 2 + 80, view.h / 2 + 80, L => {
      for (const p of L.props) if (p.kind === "lamp" && inView(p.x, p.y)) hole(p.x, p.y - 8, 78, .85);
      for (const b of L.buildings) if (b.sign && inView(b.x + b.w / 2, b.y + b.h)) hole(b.x + b.w / 2, b.y + b.h - 8, 46, .7);
      for (const b of L.buildings) if (b.glow && inView(b.x + b.w / 2, b.y + b.h / 2, 200)) hole(b.cx != null ? b.cx : b.x + b.w / 2, b.cy != null ? b.cy : b.y + b.h / 2, Math.max(60, Math.min(200, (b.canopy || b.wheel || Math.max(b.w, b.h) / 2) * 1.2)), .8);
      if (L.type === "tower" || L.type === "plaza2" || L.type === "hotel" || L.type === "office") for (const b of L.buildings) for (let k = 0; k < 3; k++) { const hx = b.x + W.hash(b.x | 0, k, 2) * b.w, hy = b.y + W.hash(b.y | 0, k, 3) * b.h; if (inView(hx, hy) && W.hash(L.i, L.j, k + (Math.floor(G.clock / 90))) < .6) hole(hx, hy, 14, .55); }
    });
    for (const v of W.places) if (inView(v.x, v.y)) hole(v.x, v.y, 54, .8);
    for (const r of W.races) if (inView(r.x, r.y)) hole(r.x, r.y, 60, .9);
    for (const v of E.vehicles) {
      if (v.dead || !inView(v.x, v.y, 200) || (!v.driver && !v.ai)) continue;
      const ca = Math.cos(v.a), sa = Math.sin(v.a), f = v.M.len / 2;
      hole(v.x + ca * (f + 46), v.y + sa * (f + 46), 58, .8);
      hole(v.x + ca * (f + 100), v.y + sa * (f + 100), 50, .45);
      hole(v.x + ca * f, v.y + sa * f, 16, .9);
    }
    for (const v of E.vehicles) if (v.neon && !v.dead && inView(v.x, v.y)) hole(v.x, v.y, v.M.len * 1.1, .7);
    if (view.left + view.w > 198 * B && view.left < 231 * B && view.top + view.h > 40 * B && view.top < 56 * B) {
      for (let x = 200 * B; x < 228.5 * B; x += 160) for (const y of [50 * B - 62, 50 * B + 62]) if (inView(x, y)) hole(x, y, 18, .9);
    }
    const pb = G.p.car || G.p;
    hole(pb.x, pb.y, 46, .55);
    for (const f of E.fx) if ((f.kind === "fire" || f.kind === "flash") && inView(f.x, f.y)) hole(f.x, f.y, f.kind === "flash" ? 40 : 50, .6);
    for (const v of E.vehicles) if (v.burn > 0 && inView(v.x, v.y)) hole(v.x, v.y, 80, .8);
    const h = E.heli;
    if (h) { const tg = G.p.car || G.p; hole(tg.x + Math.sin(t) * 20, tg.y + Math.cos(t * .7) * 20, 75, .95); }
    lc.globalCompositeOperation = "source-over";
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(light, 0, 0);
    // additive glows
    c.setTransform(z, 0, 0, z, -view.left * z, -view.top * z);
    c.globalCompositeOperation = "lighter";
    for (const v of E.vehicles) {
      if (v.dead || !inView(v.x, v.y)) continue;
      if (v.siren) { const on = Math.sin(t * 18) > 0; c.globalAlpha = .35 * dark + .1; A.ellipse(c, v.x, v.y, 34, 34, on ? "#ff3020" : "#2060ff"); c.globalAlpha = 1; }
      if ((v.driver || v.ai) && dark > .2) { const ca = Math.cos(v.a), sa = Math.sin(v.a), bk = -v.M.len / 2; c.globalAlpha = .5 * dark; A.ellipse(c, v.x + ca * bk, v.y + sa * bk, 7, 7, v.braking ? "#ff4030" : "#801810"); c.globalAlpha = 1; }
    }
    if (dark > .2) W.eachLotNear(view.left + view.w / 2, view.top + view.h / 2, view.w / 2 + 40, view.h / 2 + 40, L => { c.globalAlpha = .12 * dark; for (const p of L.props) if (p.kind === "lamp" && inView(p.x, p.y, 40)) A.ellipse(c, p.x, p.y - 6, 40, 40, "#ffc070"); c.globalAlpha = 1; });
    if (dark > .2) { // lit landmarks: supertrees, the wheel, the sky park, the quays
      const seen = new Set();
      W.eachLotNear(view.left + view.w / 2, view.top + view.h / 2, view.w / 2 + 120, view.h / 2 + 120, L => {
        for (const b of L.buildings) if (b.glow && !seen.has(b) && inView(b.x + b.w / 2, b.y + b.h / 2, 200)) {
          seen.add(b);
          const x = b.cx != null ? b.cx : b.x + b.w / 2, y = b.cy != null ? b.cy : b.y + b.h / 2, R = Math.max(40, Math.min(160, (b.canopy || b.wheel || Math.max(b.lw || b.w, b.lh || b.h) / 2)));
          c.globalAlpha = (.22 + .06 * Math.sin(t * 2 + x * .01)) * dark;
          const yy = b.style === "supertree" ? y - (b.canopy || 40) * .55 : b.style === "flyer" ? y - (b.wheel || 100) * .55 : y;
          A.ellipse(c, x, yy, R, b.style === "flyer" ? R * .5 : R * .8, b.glow);
        }
      });
      c.globalAlpha = 1;
    }
    c.globalCompositeOperation = "source-over";
  }

  // ---------------------------------------------------------------- world draw
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    dpr = Math.min(window.devicePixelRatio || 1, q.dpr);
    const cw = Math.max(1, Math.round(w * dpr)), ch = Math.max(1, Math.round(h * dpr));
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    return { w, h };
  }
  function marker(v, t) {
    const x = v.x, y = v.y;
    c.save(); c.translate(x, y);
    c.strokeStyle = v.color; c.lineWidth = 1.5; c.globalAlpha = .65 + Math.sin(t * 3) * .25;
    c.beginPath(); c.ellipse(0, 0, 16, 9, 0, 0, Math.PI * 2); c.stroke();
    c.globalAlpha = 1;
    const yy = -22 + Math.sin(t * 2.2) * 1.6;
    A.poly(c, [[-8, yy - 9], [8, yy - 9], [8, yy + 4], [0, yy + 10], [-8, yy + 4]], "#2b3a33");
    A.poly(c, [[-6.5, yy - 7.5], [6.5, yy - 7.5], [6.5, yy + 3.4], [0, yy + 8.2], [-6.5, yy + 3.4]], "#394a3f");
    icon(c, v.icon, 0, yy - 1.5, .9, v.color);
    c.restore();
  }
  function raceCircle(r, t) {
    c.save(); c.translate(r.x, r.y);
    c.fillStyle = "#fac07730"; c.beginPath(); c.arc(0, 0, 30, 0, 7); c.fill();
    c.strokeStyle = "#ffe0a2"; c.lineWidth = 2.5; c.setLineDash([7, 4]); c.lineDashOffset = -t * 14;
    c.beginPath(); c.arc(0, 0, 30, 0, 7); c.stroke(); c.setLineDash([]);
    for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) A.rect(c, -8 + a * 4, -8 + b * 4, 4, 4, (a + b) % 2 ? "#2b2b2b" : "#f4efe1");
    const yy = -40 + Math.sin(t * 2) * 2;
    A.poly(c, [[-9, yy - 10], [9, yy - 10], [9, yy + 4], [0, yy + 11], [-9, yy + 4]], "#2b3a33");
    icon(c, "flag", 0, yy - 2, 1, "#ffcf7a");
    c.restore();
  }
  function trafficLights(t) {
    if (view.zoom < .7) return;
    for (const q of W.signals.values()) {
      if (q.x < view.left - 200 || q.x > view.left + view.w + 200 || q.y < view.top - 200 || q.y > view.top + view.h + 200) continue;
      for (const arm of W.sigArms(q.key)) {
        const ux = Math.cos(arm.a), uy = Math.sin(arm.a), st = W.sigState(q.key, arm.main, G.elapsed);
        const px = q.x + ux * 66 + uy * (arm.hw + 9), py = q.y + uy * 66 - ux * (arm.hw + 9);
        A.rect(c, px - 3, py - 3, 6, 6, "#2a2e2b");
        A.rect(c, px - 2, py - 2, 4, 4, st === "g" ? "#5ff07a" : st === "y" ? "#ffd04a" : "#ff4a3a");
      }
    }
    const i0 = Math.floor(view.left / B), i1 = Math.ceil((view.left + view.w) / B), j0 = Math.floor(view.top / B), j1 = Math.ceil((view.top + view.h) / B);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      if (!E.lights(i, j)) continue;
      const h = W.nodeHW(i, j) + 5, x = i * B, y = j * B;
      for (const [sx, sy, d] of [[1, 1, 3], [-1, -1, 1], [-1, 1, 0], [1, -1, 2]]) {
        if (!W.edge(i, j, d)) continue;
        const st = E.lightState(i, j, d, G.elapsed);
        const px = x + sx * h, py = y + sy * h;
        A.rect(c, px - 2, py - 2, 4, 4, "#2a2e2b");
        A.rect(c, px - 1, py - 1, 2, 2, st === "g" ? "#5ff07a" : st === "y" ? "#ffd04a" : "#ff4a3a");
      }
    }
  }
  function decals() {
    for (const d of E.decals) {
      if (d.x < view.left - 60 || d.x > view.left + view.w + 60 || d.y < view.top - 60 || d.y > view.top + view.h + 60) continue;
      if (d.kind === "skid") { c.save(); c.translate(d.x, d.y); c.rotate(d.a); c.globalAlpha = Math.max(0, .35 - d.t / 80); A.rect(c, -3, -d.w / 2, 6, 3, "#222"); A.rect(c, -3, d.w / 2 - 3, 6, 3, "#222"); c.restore(); }
      else if (d.kind === "blood") { c.globalAlpha = Math.max(0, .75 - d.t / 120); A.ellipse(c, d.x, d.y, d.r, d.r * .7, "#7a1f1a"); }
      else if (d.kind === "scorch") { c.globalAlpha = Math.max(0, .6 - d.t / 160); A.ellipse(c, d.x, d.y, d.r, d.r * .8, "#1e1c1a"); }
    }
    c.globalAlpha = 1;
  }
  function effects(t) {
    for (const tr of E.tracers) { c.globalAlpha = Math.min(1, tr.life * 14); A.line(c, tr.x, tr.y, tr.ex, tr.ey, "#ffe9a8", 1.2); }
    c.globalAlpha = 1;
    for (const pr of E.projectiles) {
      if (pr.kind === "rocket") { c.save(); c.translate(pr.x, pr.y); c.rotate(Math.atan2(pr.vy, pr.vx)); A.rect(c, -5, -1.5, 10, 3, "#6a7a4a"); A.rect(c, -8, -1, 3, 2, "#ffb347"); c.restore(); }
      else { A.ellipse(c, pr.x, pr.y, 3, 3, "#4a5a3a"); if (Math.sin(pr.fuse * 20) > 0) A.ellipse(c, pr.x, pr.y - 1, 1, 1, "#ff5040"); }
    }
    for (const f of E.fx) {
      const k = f.life / f.max;
      if (f.kind === "fire") { c.globalAlpha = k; A.ellipse(c, f.x, f.y, f.r * (1.4 - k * .6), f.r * (1.4 - k * .6), k > .6 ? "#fff0a0" : k > .3 ? "#ffa040" : "#c04020"); }
      else if (f.kind === "smoke") { c.globalAlpha = k * .45; A.ellipse(c, f.x, f.y, f.r, f.r, "#3a3836"); }
      else if (f.kind === "blood") { c.globalAlpha = k; A.rect(c, f.x, f.y, 2, 2, "#9a2a22"); }
      else if (f.kind === "spark") { c.globalAlpha = k; A.rect(c, f.x - 1.5, f.y - 1.5, 3, 3, "#ffe08a"); }
      else if (f.kind === "flash") { c.globalAlpha = k * 15; A.ellipse(c, f.x, f.y, 5, 4, "#fff4c0"); }
      else if (f.kind === "ring") { c.globalAlpha = k; c.strokeStyle = "#ffe0a0"; c.lineWidth = 3; c.beginPath(); c.arc(f.x, f.y, f.r * (1 - k), 0, 7); c.stroke(); }
    }
    c.globalAlpha = 1;
  }
  // ---------------------------------------------------------------- tunnels
  function tunnelView() { // the tunnel the player is deep inside, or null
    const pb = G.p.car || G.p, tn = W.tunnelAt(pb.x, pb.y);
    return tn && tn.depth > 30 && tn.d < tn.hw + 14 ? tn : null;
  }
  const tunnelEdges = new Map();
  function edgesOf(p) { // the tunnel's outline: wall faces on both sides
    if (tunnelEdges.has(p.id)) return tunnelEdges.get(p.id);
    const o = W.HW[p.cls] + W.TUNNEL_WALL + 8, L = [], R = [];
    p.pts.forEach((q, k) => {
      const a = p.pts[Math.max(0, k - 1)], b = p.pts[Math.min(p.pts.length - 1, k + 1)], l = Math.hypot(b.x - a.x, b.y - a.y) || 1, nx = -(b.y - a.y) / l, ny = (b.x - a.x) / l;
      L.push([q.x + nx * o, q.y + ny * o]); R.push([q.x - nx * o, q.y - ny * o]);
    });
    const e = { poly: L.concat(R.reverse()) };
    tunnelEdges.set(p.id, e);
    return e;
  }
  const strokePts = (p, w, col, dash = null, off = 0) => {
    c.strokeStyle = col; c.lineWidth = w; c.setLineDash(dash || []); c.lineCap = dash ? "butt" : "round"; c.lineJoin = "round";
    c.beginPath();
    p.pts.forEach((q, k) => {
      let x = q.x, y = q.y;
      if (off) { const a = p.pts[Math.max(0, k - 1)], b = p.pts[Math.min(p.pts.length - 1, k + 1)], l = Math.hypot(b.x - a.x, b.y - a.y) || 1; x -= (b.y - a.y) / l * off; y += (b.x - a.x) / l * off; }
      k ? c.lineTo(x, y) : c.moveTo(x, y);
    });
    c.stroke(); c.setLineDash([]);
  };
  function tunnelInside(tn, t) { // the bore: tiled walls, road, lane lines and a row of lamps
    const p = tn.p, hw = W.HW[p.cls], wall = (hw + W.TUNNEL_WALL + 8) * 2;
    strokePts(p, wall + 10, "#2a2826");
    strokePts(p, wall, "#77746b");
    strokePts(p, wall - 8, "#5d5b55");
    strokePts(p, hw * 2 + 6, "#9b998f");
    strokePts(p, hw * 2, "#3f4241");
    for (const o of [-26, 26]) strokePts(p, 1.6, "#d9d5c6", [16, 14], o);
    for (const o of [-(hw - 4), hw - 4]) strokePts(p, 1.6, "#e8c15a", null, o);
    strokePts(p, 3, "#b8b5a8");
  }
  function tunnelMask(tn, t) { // darkness everywhere but the bore, then the lamps
    const p = tn.p, hw = W.HW[p.cls], e = edgesOf(p);
    c.save();
    // daylight spills in through the nearer portal
    const pb = G.p.car || G.p, ends = [p.pts[0], p.pts[p.pts.length - 1]], out = [p.pts[Math.min(4, p.pts.length - 1)], p.pts[Math.max(0, p.pts.length - 5)]];
    const k0 = Math.hypot(ends[0].x - pb.x, ends[0].y - pb.y) < Math.hypot(ends[1].x - pb.x, ends[1].y - pb.y) ? 0 : 1, en = ends[k0], dl = Math.hypot(en.x - out[k0].x, en.y - out[k0].y) || 1;
    const lx = en.x + (en.x - out[k0].x) / dl * 120, ly = en.y + (en.y - out[k0].y) / dl * 120;
    const gl = c.createRadialGradient(lx, ly, 20, lx, ly, 520);
    gl.addColorStop(0, "rgba(6,8,10,.35)"); gl.addColorStop(1, "rgba(6,8,10,.9)");
    c.fillStyle = gl;
    c.beginPath(); c.rect(view.left - 10, view.top - 10, view.w + 20, view.h + 20);
    e.poly.forEach(([x, y], k) => k ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath();
    c.fill("evenodd");
    c.globalAlpha = .18; c.fillStyle = "#0b0d14";
    c.beginPath(); e.poly.forEach(([x, y], k) => k ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath(); c.fill();
    c.globalAlpha = 1; c.globalCompositeOperation = "lighter";
    let acc = 0;
    for (let k = 1; k < p.pts.length; k++) {
      const a = p.pts[k - 1], b = p.pts[k], l = Math.hypot(b.x - a.x, b.y - a.y), nx = -(b.y - a.y) / (l || 1), ny = (b.x - a.x) / (l || 1);
      for (let d = Math.ceil(acc / 90) * 90; d < acc + l; d += 90) {
        const f = (d - acc) / (l || 1), x = a.x + (b.x - a.x) * f, y = a.y + (b.y - a.y) * f;
        if (x < view.left - 100 || x > view.left + view.w + 100 || y < view.top - 100 || y > view.top + view.h + 100) continue;
        for (const sd of [-1, 1]) {
          const lx = x + nx * sd * (hw + W.TUNNEL_WALL + 4), ly = y + ny * sd * (hw + W.TUNNEL_WALL + 4);
          const g = c.createRadialGradient(lx, ly, 1, lx, ly, 46); g.addColorStop(0, "rgba(255,190,110,.32)"); g.addColorStop(1, "rgba(255,170,90,0)");
          c.fillStyle = g; c.beginPath(); c.arc(lx, ly, 46, 0, 7); c.fill();
          c.fillStyle = "#ffd9a0"; c.fillRect(lx - 4, ly - 1.5, 8, 3);
        }
      }
      acc += l;
    }
    c.restore();
  }
  function draw(t) {
    const { w, h } = resize();
    G.setView(w, h);
    const z = G.cam.zoom, sh = G.cam.shake;
    view.zoom = z; view.w = w / z; view.h = h / z;
    view.left = G.cam.x - view.w / 2 + (sh ? (Math.random() - .5) * sh : 0);
    view.top = G.cam.y - view.h / 2 + (sh ? (Math.random() - .5) * sh : 0);
    const s = z * dpr;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = "#3f7f8a";
    c.fillRect(0, 0, canvas.width, canvas.height);
    c.setTransform(s, 0, 0, s, Math.round(-view.left * s), Math.round(-view.top * s));
    c.imageSmoothingEnabled = false;
    if (G.S.inside) { insideView(t); return; }
    const i0 = Math.max(0, Math.floor(view.left / B)), i1 = Math.min(W.cols - 1, Math.floor((view.left + view.w) / B));
    const j0 = Math.max(0, Math.floor(view.top / B)), j1 = Math.min(W.rows - 1, Math.floor((view.top + view.h) / B));
    let budget = q.budget;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      let tile = A.cached(i, j);
      if (!tile && budget > 0) { tile = A.tile(i, j); budget--; }
      if (tile) c.drawImage(tile, i * B, j * B, B + .6, B + .6);
      else { c.fillStyle = REGION_COL[W.region(i, j)]; c.fillRect(i * B, j * B, B + 1, B + 1); }
    }
    // underground? then the tunnel is drawn over the mountain, and only what's in the tunnel shows
    const under = tunnelView(), hide = o => { const tn = W.tunnelAt(o.x, o.y), inT = !!tn && tn.d < tn.hw + 14 && tn.depth > 0; return under ? !inT : inT && tn.depth > 30; };
    if (under) tunnelInside(under, t);
    decals();
    trafficLights(t);
    const inView0 = (o, m = 60) => o.x > view.left - m && o.x < view.left + view.w + m && o.y > view.top - m && o.y < view.top + view.h + m;
    const inView = (o, m) => inView0(o, m) && !hide(o);
    for (const r of W.races) if (inView(r, 80) && !G.race) raceCircle(r, t);
    for (const v of W.places) if (inView(v)) marker(v, t);
    for (const pu of W.pickups) if (inView(pu) && !((G.S.taken.get(pu.id) || 0) > G.elapsed)) A.pickup(c, pu, t);
    for (const pk of W.packages) if (inView(pk) && !G.S.packages.includes(pk.id)) A.pickup(c, { ...pk, kind: "package" }, t);
    for (const dr of G.S.drops) if (inView(dr)) A.pickup(c, dr, t);
    const ground = [], air = [];
    for (const v of E.vehicles) if (inView(v, 80)) ((v.z || 0) > 3 ? air : ground).push(v);
    const dk = darkness(G.clock);
    for (const v of ground) if (v.neon && !v.dead) {
      const r = v.M.len * .85, g = c.createRadialGradient(v.x, v.y, 2, v.x, v.y, r);
      g.addColorStop(0, v.neon); g.addColorStop(1, v.neon + "00");
      c.globalAlpha = .3 + dk * .55; c.fillStyle = g;
      c.save(); c.translate(v.x, v.y); c.rotate(v.a); c.scale(1, .62); c.translate(-v.x, -v.y); c.beginPath(); c.arc(v.x, v.y, r, 0, 7); c.fill(); c.restore();
      c.globalAlpha = 1;
    }
    for (const v of ground) A.car(c, v, t);
    for (const p of E.peds) if (inView(p)) { if (p.dead) A.person(c, p, t); }
    const GC = typeof Gangs !== "undefined" ? Gangs.GANGS : null;
    if (GC) for (const p of E.peds) if (p.gang && !p.dead && (!p.disguised || p.revealed) && inView(p)) { c.globalAlpha = .45; A.ellipse(c, p.x, p.y + 2, p.notable ? 11 : 8, p.notable ? 6 : 4.5, GC[p.gang].color); c.globalAlpha = 1; }
    for (const p of E.peds) if (inView(p) && !p.dead) A.person(c, p, t);
    if (GC) for (const p of E.peds) if (p.notable && !p.dead && inView(p)) { // name tags over notable gangsters
      const nm = p.notable.name, w = nm.length * 4.6 + 10;
      A.rect(c, p.x - w / 2, p.y - 31, w, 11, "#141a17cc"); A.rect(c, p.x - w / 2, p.y - 31, 2.5, 11, GC[p.gang].color);
      A.label(c, nm, p.x + 1, p.y - 22.5, 7, GC[p.gang].color);
    }
    if (G.S.aimLine && G.aim.active && !G.S.cut) {
      const pb = G.p.car || G.p, a = Math.atan2(G.aim.y - pb.y, G.aim.x - pb.x);
      c.strokeStyle = "#ffe9a8aa"; c.lineWidth = 1.5; c.setLineDash([5, 6]);
      c.beginPath(); c.moveTo(pb.x + Math.cos(a) * 12, pb.y + Math.sin(a) * 12); c.lineTo(pb.x + Math.cos(a) * 150, pb.y + Math.sin(a) * 150); c.stroke(); c.setLineDash([]);
    }
    if (!G.p.car) {
      A.person(c, { ...G.p, weapon: G.p.cur, look: G.p.look }, t);
      if (!G.S.cut) A.poly(c, [[G.p.x - 3, G.p.y - 15], [G.p.x + 3, G.p.y - 15], [G.p.x, G.p.y - 11]], "#fff0c5");
    }
    for (const v of air) A.car(c, v, t);
    effects(t);
    // fares, race checkpoints, gps arrow
    const tx = G.S.taxi;
    if (tx && tx.stage === "pickup" && tx.fare) { c.strokeStyle = "#7fe08a"; c.lineWidth = 2; c.setLineDash([5, 4]); c.beginPath(); c.arc(tx.fare.x, tx.fare.y, 22 + Math.sin(t * 4) * 3, 0, 7); c.stroke(); c.setLineDash([]); }
    const r = G.race;
    if (r && r.phase !== "done") {
      const cps = r.route.checkpoints;
      for (let k = r.cp; k < Math.min(cps.length, r.cp + 2); k++) {
        const cp = cps[k], last = k === cps.length - 1;
        c.globalAlpha = k === r.cp ? .9 : .4;
        c.strokeStyle = last ? "#f4efe1" : "#ffcf6a"; c.lineWidth = k === r.cp ? 5 : 3;
        c.beginPath(); c.arc(cp.x, cp.y, 70 + (k === r.cp ? Math.sin(t * 5) * 4 : 0), 0, 7); c.stroke();
        if (last) for (let a = 0; a < 6; a++) for (let b = 0; b < 2; b++) A.rect(c, cp.x - 24 + a * 8, cp.y - 8 + b * 8, 8, 8, (a + b) % 2 ? "#222" : "#f4efe1");
        c.globalAlpha = 1;
      }
    }
    const nav = G.gps();
    if (nav && !G.S.cut) {
      const tg = nav.target, pb = G.p.car || G.p;
      let nx = tg.x, ny = tg.y;
      if (nav.path && nav.path.length > 2) { const q = nav.path.find((pt, k) => k > 0 && hyp(pt.x - pb.x, pt.y - pb.y) > 70) || tg; nx = q.x; ny = q.y; }
      const a = Math.atan2(ny - pb.y, nx - pb.x), d = hyp(tg.x - pb.x, tg.y - pb.y);
      if (d > 60) { c.save(); c.translate(pb.x + Math.cos(a) * 34, pb.y + Math.sin(a) * 34); c.rotate(a); c.scale(1.5, 1.5); A.poly(c, [[-6, -5], [8, 0], [-6, 5], [-3, 0]], "#25392e"); A.poly(c, [[-4, -3], [5, 0], [-4, 3], [-2, 0]], r ? "#ffcf6a" : "#ffe28a"); c.restore(); }
      const fj = G.S.fbi.job;
      if (!r && fj && fj.kind === "tail" && fj.car) { // the bagman: a ring that reddens as he starts to notice you
        const k = Math.min(1, (fj.near || 0) / 2.5);
        c.strokeStyle = k > 0 ? "rgba(255," + Math.round(200 - k * 140) + ",80," + (.6 + .4 * Math.abs(Math.sin(t * (4 + k * 10)))) + ")" : "#8fb4ff"; c.lineWidth = 3; c.setLineDash([6, 5]);
        c.beginPath(); c.arc(fj.car.x, fj.car.y, 30, 0, 7); c.stroke(); c.setLineDash([]);
      }
      if (!r && (G.S.way || G.S.delivery || (tx && tx.stage === "drop") || (fj && fj.kind !== "tail"))) { c.strokeStyle = "#ffe28a"; c.lineWidth = 3; c.setLineDash([6, 5]); c.beginPath(); c.arc(tg.x, tg.y, 34, 0, 7); c.stroke(); c.setLineDash([]); }
    }
    if (E.heli) A.heli(c, E.heli, t);
    if (under) tunnelMask(under, t);
    // spray booth cutscene: roller door
    const cut = G.S.cut;
    if (cut && (cut.kind === "sprayIn" || cut.kind === "sprayOut")) {
      const k = Math.min(1, cut.t / cut.dur), closed = cut.kind === "sprayIn" ? Math.min(1, k * 1.6) : Math.max(0, 1 - k * 1.6);
      const vb = cut.venue.bay, L = vb ? null : W.lot(cut.venue.i, cut.venue.j), bay = vb ? { x: -vb.w / 2, y: -vb.h / 2, w: vb.w, h: vb.h } : L.ground.find(g => g.kind === "bay");
      if (vb) { c.save(); c.translate(vb.x, vb.y); c.rotate(vb.a + Math.PI / 2); } // a Marina bay, turned to its street
      if (bay) {
        A.rect(c, bay.x - 6, bay.y, bay.w + 12, bay.h * closed, "#5b6461");
        for (let y = bay.y; y < bay.y + bay.h * closed; y += 5) A.rect(c, bay.x - 6, y, bay.w + 12, 1, "#3e4644");
        A.rect(c, bay.x - 6, bay.y + bay.h * closed - 3, bay.w + 12, 3, "#e0b13e");
        if (cut.kind === "sprayOut" && k < .7 && !vb) for (let n = 0; n < 6; n++) A.ellipse(c, cut.x + Math.sin(t * 7 + n) * 18, cut.y + Math.cos(t * 5 + n * 2) * 22, 2, 2, "#fff8d0");
      }
      if (vb) c.restore();
    }
    if (cut && cut.kind === "reveal") for (let n = 0; n < 10; n++) { const a = t * 2 + n * .63; A.ellipse(c, cut.x + Math.cos(a) * 40, cut.y + Math.sin(a) * 30, 1.6, 1.6, "#fff4c0"); }
    // time of day
    const dark = darkness(G.clock);
    if (dark > .02 && !under) lighting(t, dark);
    const dusk = Math.sin(Math.PI * Math.min(1, dark * 1.6)) * (G.clock > 720 ? 1 : .6);
    if (dusk > .02) { c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = "rgba(255,130,60," + (.12 * dusk).toFixed(3) + ")"; c.fillRect(0, 0, canvas.width, canvas.height); }
    c.setTransform(1, 0, 0, 1, 0, 0);
    fadeOver();
  }

  function fadeOver() {
    if (G.S.fade > 0) { c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = "rgba(10,12,14," + Math.min(1, G.S.fade).toFixed(3) + ")"; c.fillRect(0, 0, canvas.width, canvas.height); }
  }
  function insideView(t) { // walking around a mall
    const st = G.S.inside;
    Interior.draw(c, st, t, A);
    A.person(c, { ...G.p, weapon: "fist", look: G.p.look }, t);
    A.poly(c, [[G.p.x - 3, G.p.y - 15], [G.p.x + 3, G.p.y - 15], [G.p.x, G.p.y - 11]], "#fff0c5");
    c.setTransform(1, 0, 0, 1, 0, 0);
    const fl = st.lay.floors[st.f], txt = st.venue.name + " · " + fl.name;
    c.font = "bold " + Math.round(13 * dpr) + "px monospace"; c.textAlign = "center";
    const tw = c.measureText(txt).width + 24 * dpr, cx = canvas.width / 2, y0 = 14 * dpr;
    c.fillStyle = "rgba(20,28,24,.78)"; c.fillRect(cx - tw / 2, y0, tw, 26 * dpr);
    c.fillStyle = "#f6f1e4"; c.fillText(txt, cx, y0 + 18 * dpr); c.textAlign = "left";
    fadeOver();
  }
  // ---------------------------------------------------------------- radar
  function drawRadar(t) {
    const size = radar.clientWidth || 150;
    const pr = Math.min(window.devicePixelRatio || 1, 2);
    if (radar.width !== Math.round(size * pr)) { radar.width = radar.height = Math.round(size * pr); }
    rc.setTransform(pr, 0, 0, pr, 0, 0);
    const R = size / 2, pb = G.p.car || G.p;
    const sp = G.p.car ? E.speedOf(G.p.car) : 0;
    const units = 9 + Math.min(10, sp / 45);
    rc.clearRect(0, 0, size, size);
    if (G.S.inside) { rc.save(); rc.beginPath(); rc.arc(R, R, R - 3, 0, 7); rc.clip(); Interior.drawMini(rc, G.S.inside, size, G.p); rc.restore(); return; }
    rc.save();
    rc.beginPath(); rc.arc(R, R, R - 3, 0, 7); rc.clip();
    rc.fillStyle = "#3f7f8a"; rc.fillRect(0, 0, size, size);
    const x0 = pb.x - R * units, y0 = pb.y - R * units;
    const sx = x => (x - x0) / units, sy = y => (y - y0) / units;
    rc.imageSmoothingEnabled = false;
    W.eachNear(pb.x, pb.y, R * units, R * units, (i, j) => rc.drawImage(mini(i, j), sx(i * B), sy(j * B), B / units + .6, B / units + .6));
    const nav = G.gps();
    if (nav && nav.path) {
      rc.strokeStyle = G.race ? "#ffcf6a" : "#c78cff"; rc.lineWidth = 3; rc.lineJoin = "round";
      rc.beginPath(); nav.path.forEach((q, k) => k ? rc.lineTo(sx(q.x), sy(q.y)) : rc.moveTo(sx(q.x), sy(q.y))); rc.stroke();
    }
    const blip = (x, y, kind, col, clampEdge = false) => {
      let bx = sx(x), by = sy(y);
      const d = hyp(bx - R, by - R);
      if (d > R - 9) { if (!clampEdge) return; bx = R + (bx - R) / d * (R - 9); by = R + (by - R) / d * (R - 9); }
      rc.fillStyle = "#24312a"; rc.beginPath(); rc.arc(bx, by, 6.5, 0, 7); rc.fill();
      icon(rc, kind, bx, by, .78, col);
    };
    for (const v of W.places) if (v.service !== "landmark" && v.service !== "mosque") blip(v.x, v.y, v.icon, v.color);
    if (!G.race) for (const r of W.races) blip(r.x, r.y, "flag", "#ffcf7a");
    for (const v of E.vehicles) if (v.ai && v.ai.kind === "cop") { const bx = sx(v.x), by = sy(v.y); if (hyp(bx - R, by - R) < R - 4) { rc.fillStyle = Math.sin(t * 10) > 0 ? "#ff4a3a" : "#4a8aff"; rc.fillRect(bx - 2.5, by - 2.5, 5, 5); } }
    for (const q of E.peds) if (q.cop && !q.dead) { const bx = sx(q.x), by = sy(q.y); if (hyp(bx - R, by - R) < R - 4) { rc.fillStyle = "#6aa0ff"; rc.fillRect(bx - 1.5, by - 1.5, 3, 3); } }
    if (typeof Gangs !== "undefined") for (const q of E.peds) if (q.gang && !q.dead && (!q.disguised || q.revealed)) { const bx = sx(q.x), by = sy(q.y), r2 = q.notable ? 3 : 1.6; if (hyp(bx - R, by - R) < R - 4) { rc.fillStyle = Gangs.GANGS[q.gang].color; rc.fillRect(bx - r2, by - r2, r2 * 2, r2 * 2); if (q.notable) { rc.strokeStyle = "#141a17"; rc.lineWidth = 1; rc.strokeRect(bx - r2, by - r2, r2 * 2, r2 * 2); } } }
    if (G.race) for (const r of G.race.racers) { const bx = sx(r.v.x), by = sy(r.v.y); if (hyp(bx - R, by - R) < R - 4) { rc.fillStyle = "#f4efe1"; rc.beginPath(); rc.arc(bx, by, 2.5, 0, 7); rc.fill(); } }
    if (nav) blip(nav.target.x, nav.target.y, G.race ? "flag" : "pin", G.race ? "#ffcf6a" : "#ffe28a", true);
    rc.restore();
    // player arrow
    rc.save(); rc.translate(R, R); rc.rotate(G.p.car ? G.p.car.a : G.p.a);
    A.poly(rc, [[-6, -5], [8, 0], [-6, 5], [-3, 0]], "#1d2621"); A.poly(rc, [[-4.5, -3.5], [6, 0], [-4.5, 3.5], [-2, 0]], "#fff7d2");
    rc.restore();
    // ring
    const lvl = G.wanted.level;
    rc.lineWidth = 4;
    rc.strokeStyle = lvl ? (Math.sin(t * 8) > 0 ? "#d6423a" : "#3d6fd6") : "#24312a";
    rc.beginPath(); rc.arc(R, R, R - 2, 0, 7); rc.stroke();
    rc.fillStyle = "#f6ebd1"; rc.font = "bold 10px monospace"; rc.textAlign = "center";
    rc.fillText("N", R, 13);
  }

  // ---------------------------------------------------------------- atlas (map screen)
  function map(ctx, w, h, cx, cy, units, sel, t = 0) {
    const x0 = cx - w * units / 2, y0 = cy - h * units / 2;
    const sx = x => (x - x0) / units, sy = y => (y - y0) / units;
    ctx.fillStyle = "#3f7f8a"; ctx.fillRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = units < 12;
    if (units <= 14) {
      const i0 = Math.max(0, Math.floor(x0 / B)), i1 = Math.min(W.cols - 1, Math.floor((x0 + w * units) / B)), j0 = Math.max(0, Math.floor(y0 / B)), j1 = Math.min(W.rows - 1, Math.floor((y0 + h * units) / B));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) ctx.drawImage(mini(i, j), sx(i * B), sy(j * B), B / units + .6, B / units + .6);
    } else {
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(baseMap(), sx(0), sy(0), W.width / units, W.height / units);
    }
    if (units > 50) {
      ctx.font = "bold 11px monospace"; ctx.textAlign = "center";
      for (const [name, i, j] of W.LABELS) {
        const x = sx(i * B), y = sy(j * B), tw = ctx.measureText(name).width;
        ctx.fillStyle = "#24312acc"; ctx.fillRect(x - tw / 2 - 4, y - 11, tw + 8, 15);
        ctx.fillStyle = "#efe5be"; ctx.fillText(name, x, y);
      }
      ctx.textAlign = "left";
    } else if (units < 14) {
      ctx.font = "bold 10px monospace"; ctx.textAlign = "center"; ctx.fillStyle = "#24312a";
      const seen = new Set();
      for (let j = Math.floor(y0 / B); j <= (y0 + h * units) / B; j++) for (let i = Math.floor(x0 / B); i <= (x0 + w * units) / B; i++) {
        if ((i - W.CITY.x0) % 8 === 0 && j % 4 === 2) { const n = W.streetName(i * B, (j + .5) * B); if (n && !seen.has(n + j)) { seen.add(n + j); ctx.save(); ctx.translate(sx(i * B), sy((j + .5) * B)); ctx.rotate(-Math.PI / 2); ctx.fillText(n, 0, 3); ctx.restore(); } }
        if ((j - W.CITY.y0) % 8 === 0 && i % 4 === 2) { const n = W.streetName((i + .5) * B, j * B); if (n) ctx.fillText(n, sx((i + .5) * B), sy(j * B) + 3); }
      }
      ctx.textAlign = "left";
    }
    if (overlay.turf && typeof Gangs !== "undefined") { // gang turf: coloured blocks, hatched where the hold is shaky
      for (const q of Gangs.cells()) {
        const col = Gangs.GANGS[q.owner].color, x = sx(q.x), y = sy(q.y), s2 = q.s / units;
        if (x > w || y > h || x + s2 < 0 || y + s2 < 0) continue;
        ctx.globalAlpha = .34; ctx.fillStyle = col; ctx.fillRect(x, y, s2, s2);
        if (q.hold < 50) { ctx.globalAlpha = .55; ctx.strokeStyle = "#141a17"; ctx.lineWidth = 1; ctx.beginPath(); for (let k = -s2; k < s2; k += 7) { ctx.moveTo(x + Math.max(0, k), y + Math.max(0, -k)); ctx.lineTo(x + Math.min(s2, k + s2), y + Math.min(s2, s2 - k)); } ctx.stroke(); }
        ctx.globalAlpha = .7; ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.strokeRect(x + .5, y + .5, s2 - 1, s2 - 1);
      }
      ctx.globalAlpha = 1;
      for (const hq of Gangs.hideouts()) { const x = sx(hq.x), y = sy(hq.y); ctx.globalAlpha = hq.alive ? 1 : .45; ctx.fillStyle = "#24312a"; ctx.beginPath(); ctx.arc(x, y, hq.rank === "leader" ? 9 : 7, 0, 7); ctx.fill(); icon(ctx, hq.hidden ? "unknown" : "skull", x, y, (hq.rank === "leader" ? 9 : 7) / 8.5, hq.color); ctx.globalAlpha = 1; }
      const pb2 = G.worldPos(), o2 = Gangs.ownerAt(pb2.x, pb2.y);
      ctx.font = "bold 11px monospace"; const tl = o2 ? "You're in " + Gangs.GANGS[o2].name + " turf" : "Neutral ground";
      ctx.fillStyle = "#24312add"; ctx.fillRect(8, 8, ctx.measureText(tl).width + 14, 18); ctx.fillStyle = o2 ? Gangs.GANGS[o2].color : "#e8dfc2"; ctx.fillText(tl, 15, 21);
    }
    const nav = G.gps();
    if (nav && nav.path) { ctx.strokeStyle = "#c78cff"; ctx.lineWidth = 3; ctx.beginPath(); nav.path.forEach((q, k) => k ? ctx.lineTo(sx(q.x), sy(q.y)) : ctx.moveTo(sx(q.x), sy(q.y))); ctx.stroke(); }
    const pin = (x, y, kind, col, r = 7) => { ctx.fillStyle = "#24312a"; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); icon(ctx, kind, x, y, r / 8.5, col); };
    for (const v of W.places) pin(sx(v.x), sy(v.y), v.icon, v.color, v === sel ? 10 : 7);
    for (const r of W.races) pin(sx(r.x), sy(r.y), "flag", "#ffcf7a", r === sel ? 10 : 7);
    if (G.S.way) pin(sx(G.S.way.x), sy(G.S.way.y), "pin", "#ffe28a", 6);
    if (sel && !sel.id) pin(sx(sel.x), sy(sel.y), "pin", "#ffbe73", 8);
    const pb = G.worldPos();
    ctx.save(); ctx.translate(sx(pb.x), sy(pb.y)); ctx.rotate(G.p.car ? G.p.car.a : G.p.a); ctx.scale(1.4, 1.4);
    A.poly(ctx, [[-6, -5], [8, 0], [-6, 5], [-3, 0]], "#1d2621"); A.poly(ctx, [[-4.5, -3.5], [6, 0], [-4.5, 3.5], [-2, 0]], "#fff7d2");
    ctx.restore();
    if (sel) {
      const x = sx(sel.x), y = sy(sel.y);
      const label = sel.name || "Waypoint";
      ctx.font = "bold 12px monospace";
      const tw = ctx.measureText(label).width, tx = W.clamp(x + 12, 4, w - tw - 14), ty = W.clamp(y - 14, 4, h - 22);
      ctx.fillStyle = "#24312aee"; ctx.fillRect(tx, ty, tw + 10, 18);
      ctx.fillStyle = "#ffe1a9"; ctx.fillText(label, tx + 5, ty + 13);
    }
  }

  const overlay = { turf: false };
  return { draw, drawRadar, map, toWorld, icon, darkness, view, baseMap, q, overlay };
})();
