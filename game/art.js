"use strict";

/* Procedural pixel art: cached 320×320 world tiles plus dynamic sprites. */
const Art = (() => {
  const W = World, B = W.B, D = Data;
  const tiles = new Map();
  const mk = (w, h) => { const cv = document.createElement("canvas"); cv.width = w; cv.height = h; return cv; };
  const rect = (c, x, y, w, h, color) => { c.fillStyle = color; c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); };
  function poly(c, pts, color) {
    c.fillStyle = color;
    c.beginPath();
    pts.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y));
    c.closePath();
    c.fill();
  }
  function ellipse(c, x, y, a, b, color, rot = 0) {
    c.fillStyle = color;
    c.beginPath();
    c.ellipse(x, y, Math.max(.1, a), Math.max(.1, b), rot, 0, Math.PI * 2);
    c.fill();
  }
  function line(c, x, y, xx, yy, color, w = 1) {
    c.strokeStyle = color;
    c.lineWidth = w;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(xx, yy);
    c.stroke();
  }
  function label(c, s, x, y, size, color, align = "center", font = "monospace") {
    c.font = "bold " + size + "px " + font;
    c.fillStyle = color;
    c.textAlign = align;
    c.fillText(s, x, y);
    c.textAlign = "left";
  }
  function shade(hex, f) { // f in -1..1
    const n = parseInt(hex.slice(1, 7), 16);
    let r = n >> 16, g = n >> 8 & 255, b = n & 255;
    const t = f < 0 ? 0 : 255, p = Math.abs(f);
    r = Math.round((t - r) * p + r); g = Math.round((t - g) * p + g); b = Math.round((t - b) * p + b);
    return "#" + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
  }

  const GROUND = { city: "#b6ab91", town: "#b5ab8b", forest: "#859263", desert: "#d5b884", beach: "#e4d2a2", airport: "#a39e8c", ocean: "#4d8f98", mountain: "#d5b884", plain: "#93a266" };
  const GK = { pond: "#5f9fb8", wicket: "#cdb78a", hill0: "#7f9a5e", hill1: "#88a364", hill2: "#91ac6b", hill3: "#9ab572", hill4: "#a3bd79", lot: "#96968a", plaza: "#c7bda6", lawn: "#91a06e", yard: "#a29b88", drive: "#aaa493", path: "#cdbf9f", dirt: "#b39d76", garage: "#59605c", bay: "#4f5c5a", showfloor: "#d9d6cb", range: "#8d8a74", pitch: "#6f9757", flowers: "#6a8659", court: "#4f7f8a", canopy: "#dcd5c3", sand: "#e0cc9a", carpet: "#8a1f2b" };
  const ASPHALT = "#666966";

  // ---------------------------------------------------------------- vegetation & props
  function tree(c, t) {
    const { x, y } = t, s = (t.s || 1) * 11;
    if (t.kind === "rock") {
      ellipse(c, x + 4, y + 4, s * .8, s * .45, "#4a42352e");
      poly(c, [[x - s * .6, y + 2], [x - 4, y - s * .5], [x + 5, y - s * .55], [x + s * .7, y + 1], [x + 4, y + s * .45]], "#a98160");
      poly(c, [[x - 4, y - s * .5], [x + 5, y - s * .55], [x + s * .5, y - 1], [x - 2, y - 2]], "#c49a72");
      return;
    }
    ellipse(c, x + 7, y + 6, s * .89, s * .39, "#37413650");
    if (t.kind === "cactus") {
      rect(c, x - 2, y - 14, 5, 17, "#526a47");
      rect(c, x - 7, y - 12, 3, 7, "#6b8150");
      rect(c, x - 5, y - 7, 6, 3, "#6b8150");
      rect(c, x + 2, y - 10, 5, 3, "#516f4c");
      rect(c, x + 5, y - 15, 3, 7, "#516f4c");
      rect(c, x - 1, y - 13, 1, 14, "#7d9661");
      return;
    }
    if (t.kind === "bush") {
      ellipse(c, x, y - 2, s * .6, s * .5, "#5d7a4a");
      ellipse(c, x - 2, y - 4, s * .4, s * .3, "#7c9a5a");
      return;
    }
    rect(c, x - 2, y - 10, 4, 14, "#705d42");
    if (t.kind === "pine") {
      for (let k = 0; k < 3; k++) {
        const w = s * (1 - k * .21), base = y - k * 7;
        poly(c, [[x, base - s * 1.5], [x + w, base], [x + 2, base + 3], [x - w, base]], ["#395948", "#41664e", "#517953"][k]);
        poly(c, [[x, base - s * 1.5], [x - 2, base - 1], [x - w, base]], ["#537c54", "#668957", "#78985e"][k]);
      }
      return;
    }
    if (t.kind === "oak") {
      ellipse(c, x, y - 6, s, s * .87, "#4d6946");
      ellipse(c, x - 3, y - 10, s * .82, s * .68, "#739052");
      ellipse(c, x - 5, y - 13, s * .46, s * .36, "#97a961");
      return;
    }
    const cy = y - 13, scale = s / 12; // palm
    for (let k = 0; k < 9; k++) {
      const a = k * .698 + .13 * Math.sin(x + k), dx = Math.cos(a) * scale, dy = Math.sin(a) * scale;
      const p = (l, w) => [x + dx * l - dy * w, cy + dy * l + dx * w];
      poly(c, [p(0, 0), p(8, -4), p(14, -3), p(21, 2), p(14, 0), p(15, 2), p(9, 0), p(10, 2), p(5, 1)], k % 2 ? "#507646" : "#63884b");
      line(c, x, cy, ...p(16, -1), k % 2 ? "#829b57" : "#9ba95f", 1);
    }
    rect(c, x - 1, cy - 1, 3, 3, "#b6ad62");
  }
  function prop(c, p) {
    const { x, y } = p;
    switch (p.kind) {
      case "pine": case "oak": case "palm": case "cactus": case "rock": case "bush": tree(c, p); return;
      case "lamp":
        rect(c, x + 1, y + 2, 9, 3, "#54594b55");
        rect(c, x - 1, y - 1, 3, 3, "#56594f");
        rect(c, x - 1, y - 7, 2, 7, "#5f6358");
        rect(c, x - 3, y - 9, 6, 3, "#44544e");
        rect(c, x - 1, y - 8, 2, 1, "#edbe70");
        return;
      case "bench": rect(c, x - 9, y - 3, 18, 6, "#6b5a45"); rect(c, x - 9, y - 3, 18, 1, "#8f7a5c"); rect(c, x - 9, y, 18, 1, "#8f7a5c"); return;
      case "hydrant": ellipse(c, x, y, 2.5, 2.5, "#c9493a"); return;
      case "bin": rect(c, x - 3, y - 3, 6, 6, "#3f5a4a"); rect(c, x - 3, y - 3, 6, 1, "#6b8a74"); return;
      case "umbrella": {
        ellipse(c, x + 5, y + 5, 12, 6, "#6b5a3a33");
        for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; poly(c, [[x, y], [x + Math.cos(a) * 12, y + Math.sin(a) * 12], [x + Math.cos(a + .785) * 12, y + Math.sin(a + .785) * 12]], k % 2 ? p.c || "#e6735c" : "#f4efe1"); }
        ellipse(c, x, y, 1.5, 1.5, "#4a4033");
        return;
      }
      case "towel": rect(c, x - 5, y - 9, 10, 18, p.c || "#d95f5f"); for (let k = 0; k < 3; k++) rect(c, x - 5, y - 7 + k * 6, 10, 2, "#f4efe1aa"); return;
      case "planter": rect(c, x - 6, y - 6, 12, 12, "#8b7f6b"); ellipse(c, x, y - 1, 5, 5, "#5d7a4a"); ellipse(c, x - 1, y - 2, 3, 3, "#7c9a5a"); return;
      case "fountain":
        ellipse(c, x + 3, y + 3, 27, 22, "#4a42352a"); ellipse(c, x, y, 26, 22, "#b7ae9a"); ellipse(c, x, y, 22, 18, "#6fb0b4"); ellipse(c, x, y, 7, 6, "#cdc5b0"); ellipse(c, x, y, 3, 3, "#9fd3d6");
        for (let k = 0; k < 6; k++) rect(c, x - 14 + k * 5, y - 8 + (k % 3) * 6, 3, 1, "#c6e6e2");
        return;
      case "urn": ellipse(c, x + 3, y + 3, 9, 8, "#2a2a2233"); ellipse(c, x, y, 9, 8, "#7a5a2a"); ellipse(c, x, y, 6, 5, "#b08a3a"); for (let k = 0; k < 4; k++) ellipse(c, x + Math.sin(k) * 3, y - 6 - k * 5, 2 + k, 2 + k, "#e8e2d855"); return;
      case "chimney": ellipse(c, x + 6, y + 6, 10, 9, "#40403a40"); ellipse(c, x, y, 9, 9, "#8c7d6c"); ellipse(c, x, y, 6, 6, "#3a3632"); return;
      case "pump": rect(c, x - 4, y - 3, 8, 6, "#c94f3c"); rect(c, x - 3, y - 2, 6, 2, "#f3e4c4"); return;
      case "plane": plane(c, x, y, p.a); return;
      case "wheel": {
        ellipse(c, x + 10, y + 10, 46, 44, "#3a3a3a33");
        c.strokeStyle = "#e6dcc8"; c.lineWidth = 3; c.beginPath(); c.arc(x, y, 40, 0, Math.PI * 2); c.stroke();
        for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6; line(c, x, y, x + Math.cos(a) * 40, y + Math.sin(a) * 40, "#cfc4ae", 1); rect(c, x + Math.cos(a) * 40 - 4, y + Math.sin(a) * 40 - 3, 8, 6, ["#e6735c", "#5fb3ad", "#f0c75e"][k % 3]); }
        ellipse(c, x, y, 6, 6, "#9a8f7a");
        return;
      }
      case "crane": rect(c, x - 140, y - 4, 160, 8, "#e0b13e"); for (let k = 0; k < 16; k++) line(c, x - 140 + k * 10, y - 4, x - 135 + k * 10, y + 4, "#a37e24"); rect(c, x - 6, y - 10, 16, 20, "#c4962c"); return;
      case "net": line(c, x - 30, y, x + 30, y, "#f4efe1", 1); rect(c, x - 31, y - 2, 2, 4, "#6b5a45"); rect(c, x + 29, y - 2, 2, 4, "#6b5a45"); return;
      case "stump": ellipse(c, x, y, 5, 5, "#7a5c3c"); ellipse(c, x, y, 3, 3, "#c49a6c"); return;
      case "log": rect(c, x - 14, y - 4, 28, 8, "#7a5c3c"); rect(c, x - 14, y - 4, 28, 2, "#9a7a52"); ellipse(c, x + 14, y, 3, 4, "#c49a6c"); return;
      case "tent": c.save(); c.translate(x, y); c.rotate(p.a || 0); poly(c, [[-12, -9], [12, -9], [14, 9], [-14, 9]], "#c96a3c"); poly(c, [[-12, -9], [12, -9], [0, 0]], "#e08a52"); line(c, -13, 0, 13, 0, "#7a3f22", 1); c.restore(); return;
    }
  }
  function plane(c, x, y, a = 0) {
    c.save(); c.translate(x, y); c.rotate(a);
    poly(c, [[-50, 6], [44, 6], [52, 14], [-44, 16]], "#3a3a3a22");
    rect(c, -46, -5, 92, 10, "#eceae2");
    ellipse(c, 46, 0, 8, 5, "#eceae2");
    poly(c, [[-4, -5], [10, -5], [-6, -48], [-14, -48]], "#d9d6cb");
    poly(c, [[-4, 5], [10, 5], [-6, 48], [-14, 48]], "#d9d6cb");
    poly(c, [[-44, -2], [-38, -2], [-46, -18], [-50, -18]], "#d9d6cb");
    poly(c, [[-44, 2], [-38, 2], [-46, 18], [-50, 18]], "#d9d6cb");
    rect(c, -40, -1, 80, 2, "#c0533f");
    rect(c, 40, -3, 6, 6, "#4b6a7a");
    c.restore();
  }

  // ---------------------------------------------------------------- buildings
  function shadowOf(c, b) {
    if (!b.floors || b.style === "crag" || b.noShadow) return; // crags (and a few landmarks) cast their own
    const s = b.shadow || Math.min(34, 5 + b.floors * 2.1);
    if (b.rot != null) { // the hull of the footprint and the footprint shifted by the shadow
      const cs = W.obbCorners(b), pts = cs.concat(cs.map(([x, y]) => [x + s, y + s])).sort((p, q) => p[0] - q[0] || p[1] - q[1]);
      const cross = (o, a, q) => (a[0] - o[0]) * (q[1] - o[1]) - (a[1] - o[1]) * (q[0] - o[0]), lo = [], hi = [];
      for (const p of pts) { while (lo.length > 1 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
      for (const p of pts.slice().reverse()) { while (hi.length > 1 && cross(hi[hi.length - 2], hi[hi.length - 1], p) <= 0) hi.pop(); hi.push(p); }
      poly(c, lo.slice(0, -1).concat(hi.slice(0, -1)), "rgba(44,46,38,.3)");
      return;
    }
    poly(c, [[b.x + 3, b.y + 3], [b.x + b.w, b.y], [b.x + b.w + s, b.y + s], [b.x + b.w + s, b.y + b.h + s], [b.x + s, b.y + b.h + s], [b.x, b.y + b.h]], "rgba(44,46,38,.3)");
  }
  function sign(c, b, text, x, y, maxW) {
    if (!text) return;
    if (b.flip) { c.save(); c.translate(x, y - 1); c.rotate(Math.PI); sign(c, {}, text, 0, 1, maxW); c.restore(); return; } // keep it readable on a building that faces down the screen
    const size = Math.min(10, Math.max(5, (maxW - 8) / (text.length * .64)));
    const w = Math.min(maxW, text.length * size * .64 + 8);
    rect(c, x - w / 2, y - 7, w, 12, "#3a4f49");
    rect(c, x - w / 2, y - 7, w, 1, "#6c8a80");
    label(c, text, x, y + 2.5, size, "#ffdda5");
  }
  function roofUnits(c, x, y, n, rnd) {
    for (let k = 0; k < n; k++) {
      const ux = x + k * 22, uy = y + (k % 2) * 4;
      rect(c, ux + 2, uy + 3, 16, 11, "#50574e55");
      rect(c, ux, uy, 16, 11, "#8e9890");
      rect(c, ux, uy, 16, 2, "#d6d3be");
      ellipse(c, ux + 8, uy + 6, 3, 3, "#5c706a");
    }
  }
  function building(c, b, L, n) {
    if (b.rot != null) { // turned to its street: draw it in its own frame, front (bottom) facing the road
      c.save(); c.translate(b.cx, b.cy); c.rotate(b.rot);
      building(c, { ...b, x: -b.lw / 2, y: -b.lh / 2, w: b.lw, h: b.lh, rot: null, seed: [Math.round(b.cx), Math.round(b.cy)], flip: Math.cos(b.rot) < 0 }, L, n);
      c.restore(); return;
    }
    const { x, y, w, h, style } = b, sx = b.seed ? b.seed[0] : Math.round(x), sy = b.seed ? b.seed[1] : Math.round(y), rnd = k => W.hash(sx, sy, k + n * 7);
    const outline = "#545850";
    const roof = b.roof || "#b7b6a7";
    switch (style) {
      case "pool": case "pond": {
        if (style === "pool") { rect(c, x - 3, y - 3, w + 6, h + 6, "#e1dccb"); rect(c, x, y, w, h, "#4f9fa3"); rect(c, x + 2, y + 2, w - 4, h - 4, "#6fc0bd"); for (let k = 0; k < w * h / 120; k++) rect(c, x + 4 + rnd(k) * (w - 10), y + 4 + rnd(k + 50) * (h - 8), 6, 1, "#b1ded0"); }
        else { ellipse(c, x + w / 2, y + h / 2, w / 2 + 3, h / 2 + 3, "#7b8a5a"); ellipse(c, x + w / 2, y + h / 2, w / 2, h / 2, "#5b9aa3"); ellipse(c, x + w / 2 - 6, y + h / 2 - 4, w / 3, h / 4, "#6fb0b4"); }
        return;
      }
      case "casino": { // burgundy palace with a gold roof, marquee bulbs and a big neon sign
        rect(c, x + 8, y + 8, w, h, "#2a2a2233");
        rect(c, x - 1, y - 1, w + 2, h + 2, "#3a1418"); rect(c, x, y, w, h, "#7a1f2b");
        rect(c, x + 6, y + 6, w - 12, h - 12, "#c9a24a"); rect(c, x + 10, y + 10, w - 20, h - 20, "#a8822e");
        for (let k = x + 14; k < x + w - 14; k += 22) rect(c, k, y + 10, 2, h - 20, "#c9a24a");
        ellipse(c, x + w / 2, y + h * .42, Math.min(w, h) * .2, Math.min(w, h) * .2, "#e6c76a"); ellipse(c, x + w / 2 - 6, y + h * .42 - 6, Math.min(w, h) * .08, Math.min(w, h) * .08, "#fff0b0");
        for (let k = x + 4; k < x + w - 2; k += 9) { rect(c, k, y + 2, 3, 3, "#fff3b0"); rect(c, k, y + h - 5, 3, 3, "#fff3b0"); }
        for (let k = y + 4; k < y + h - 2; k += 9) { rect(c, x + 2, k, 3, 3, "#fff3b0"); rect(c, x + w - 5, k, 3, 3, "#fff3b0"); }
        rect(c, x + w / 2 - 70, y + h - 30, 140, 22, "#1a0d10"); label(c, "♠ CASINO ♦", x + w / 2, y + h - 14, 13, "#ffd76a");
        return;
      }
      case "mosque": { // white prayer hall with a big central dome and four small ones
        const dome = b.dome || "#d9b44a", cx = x + w / 2, cy = y + h * .46, R = Math.min(w, h) * .3;
        rect(c, x + 7, y + 7, w, h, "#2a2a2230");
        rect(c, x - 1, y - 1, w + 2, h + 2, "#8d8a80"); rect(c, x, y, w, h, "#efe9dc");
        rect(c, x + 3, y + 3, w - 6, 2, "#fbf8f0"); rect(c, x + 3, y + h - 6, w - 6, 3, "#d6cfbd");
        for (let k = x + 10; k < x + w - 14; k += 16) { rect(c, k, y + h - 12, 7, 7, "#55706c"); ellipse(c, k + 3.5, y + h - 12, 3.5, 3.5, "#55706c"); }
        ellipse(c, cx + 6, cy + 6, R + 2, R + 2, "#2a2a2233");
        ellipse(c, cx, cy, R + 4, R + 4, "#d8d0bc");
        ellipse(c, cx, cy, R, R, shade(dome, -.18));
        ellipse(c, cx - R * .12, cy - R * .12, R * .82, R * .82, dome);
        ellipse(c, cx - R * .38, cy - R * .38, R * .28, R * .28, shade(dome, .35));
        ellipse(c, cx, cy, 3, 3, "#f0d070");
        for (const [dx, dy] of [[.13, .18], [.87, .18], [.13, .74], [.87, .74]]) { ellipse(c, x + w * dx, y + h * dy, 8, 8, "#d8d0bc"); ellipse(c, x + w * dx, y + h * dy, 6, 6, shade(dome, -.12)); ellipse(c, x + w * dx - 1.5, y + h * dy - 1.5, 3.5, 3.5, dome); }
        if (b.sign) sign(c, b, b.sign, cx, y + h - 16, w - 10);
        return;
      }
      case "minaret": { // tall tower: long shadow, white shaft, balcony and a small dome
        const dome = b.dome || "#d9b44a", cx = x + w / 2, cy = y + h / 2;
        for (let k = 1; k <= 10; k++) ellipse(c, cx + k * 4, cy + k * 4, w * .42, w * .42, "#2a2a2214");
        ellipse(c, cx, cy, w * .5 + 1, w * .5 + 1, "#8d8a80"); ellipse(c, cx, cy, w * .5, w * .5, "#f3eee3");
        ellipse(c, cx, cy, w * .38, w * .38, "#d8d0bc");
        ellipse(c, cx, cy, w * .28, w * .28, shade(dome, -.15)); ellipse(c, cx - 1.5, cy - 1.5, w * .2, w * .2, dome);
        ellipse(c, cx, cy, 1.6, 1.6, "#f0d070");
        return;
      }
      case "container": {
        const col = b.color || "#a8553f";
        rect(c, x, y, w, h, shade(col, -.3)); rect(c, x + 1, y + 1, w - 2, h - 2, col);
        for (let k = 4; k < w - 2; k += 4) rect(c, x + k, y + 1, 1, h - 2, shade(col, -.18));
        return;
      }
      case "crag": {
        const cx = x + w / 2, cy = y + h / 2, N = 16;
        const pts = []; for (let k = 0; k < N; k++) { const a = k / N * Math.PI * 2, rr = .74 + rnd(k) * .26; pts.push([cx + Math.cos(a) * w / 2 * rr, cy + Math.sin(a) * h / 2 * rr]); }
        const layer = (f, dy, col) => poly(c, pts.map(([px, py]) => [cx + (px - cx) * f + (rnd(px | 0) - .5) * 4 * (1 - f), cy + (py - cy) * f - dy]), col);
        const so = 6 + (b.floors || 3) * 1.6; poly(c, pts.map(([px, py]) => [px + so, py + so * 1.1]), "#3e271a48");
        layer(1, 0, "#7a4a31"); layer(.86, 3, "#8f5838"); layer(.7, 6, "#a56a44"); layer(.52, 9, "#ba7d52"); layer(.32, 12, "#cd9362");
        for (let k = 0; k < 7; k++) { const a = rnd(k + 30) * Math.PI * 2, r0 = .2 + rnd(k + 50) * .4; rect(c, cx + Math.cos(a) * w * r0 / 2, cy + Math.sin(a) * h * r0 / 2 - 6, 5 + rnd(k + 70) * 9, 1.4, "#5b372466"); }
        for (let k = 0; k < 5; k++) rect(c, cx - w * .12 + rnd(k + 90) * w * .24, cy - h * .12 + rnd(k + 95) * h * .24 - 12, 3, 1.4, "#e9b27f99");
        return;
      }
      case "mesa": {
        const cx = x + w / 2, cy = y + h / 2;
        const pts = []; for (let k = 0; k < 14; k++) { const a = k / 14 * Math.PI * 2, rr = .82 + rnd(k) * .2; pts.push([cx + Math.cos(a) * w / 2 * rr, cy + Math.sin(a) * h / 2 * rr]); }
        poly(c, pts.map(([px, py]) => [px + 14, py + 14]), "#6a4a3044");
        poly(c, pts, "#a0663f");
        poly(c, pts.map(([px, py]) => [cx + (px - cx) * .82, cy + (py - cy) * .82 - 3]), "#bd7a4a");
        poly(c, pts.map(([px, py]) => [cx + (px - cx) * .6, cy + (py - cy) * .6 - 6]), "#d18f59");
        for (let k = 0; k < 10; k++) rect(c, x + 10 + rnd(k + 20) * (w - 20), y + 10 + rnd(k + 40) * (h - 20), 6, 1, "#e8b07a88");
        return;
      }
      // ---------------- Marina City landmarks
      case "cityhall": { // neoclassical: pale roof behind a colonnade; the old Supreme Court has a dome
        rect(c, x - 1, y - 1, w + 2, h + 2, outline); rect(c, x, y, w, h, "#ece6d6");
        rect(c, x + 4, y + 4, w - 8, h - 22, "#c9c8b9"); rect(c, x + 4, y + 4, w - 8, 3, "#e2e1d4");
        rect(c, x + 2, y + h - 18, w - 4, 16, "#f6f1e4");
        for (let k = x + 8; k < x + w - 8; k += 10) { rect(c, k, y + h - 17, 4, 14, "#ddd6c4"); rect(c, k + 4, y + h - 17, 1, 14, "#b9b2a0"); }
        poly(c, [[x + w / 2 - 34, y + h - 18], [x + w / 2 + 34, y + h - 18], [x + w / 2, y + h - 30]], "#e5dfcf");
        if (b.dome) { const cx = x + w / 2, cy = y + h * .4, R = Math.min(w, h) * .34; ellipse(c, cx + 8, cy + 8, R + 3, R + 3, "#2a2a2235"); ellipse(c, cx, cy, R + 5, R + 5, "#d8d2c2"); ellipse(c, cx, cy, R, R, shade(b.dome, -.15)); for (let k = 0; k < 8; k++) line(c, cx, cy, cx + Math.cos(k * .785) * R, cy + Math.sin(k * .785) * R, shade(b.dome, -.3), 1); ellipse(c, cx - R * .3, cy - R * .3, R * .45, R * .45, shade(b.dome, .25)); ellipse(c, cx, cy, 5, 5, "#e6d38a"); }
        return;
      }
      case "colonial": { // whitewashed wing, red hipped roof, arcaded verandah to the garden
        rect(c, x - 1, y - 1, w + 2, h + 2, outline); rect(c, x, y, w, h, "#f3efe4");
        poly(c, [[x + 4, y + 4], [x + w - 4, y + 4], [x + w - 4 - Math.min(w, h) * .4, y + h * .45], [x + 4 + Math.min(w, h) * .4, y + h * .45]], "#c2694c");
        poly(c, [[x + 4 + Math.min(w, h) * .4, y + h * .45], [x + w - 4 - Math.min(w, h) * .4, y + h * .45], [x + w - 4, y + h - 14], [x + 4, y + h - 14]], "#ad5b40");
        for (let k = x + 6; k < x + w - 6; k += 12) { rect(c, k, y + h - 12, 8, 9, "#fbf8ef"); ellipse(c, k + 4, y + h - 12, 4, 3, "#fbf8ef"); }
        return;
      }
      case "statue": { // an original sculpture (a stylised wave), spouting water into the bay
        const cx = x + w / 2, cy = y + h / 2;
        ellipse(c, cx + 5, cy + 5, w / 2, h / 2, "#2a2a2233"); ellipse(c, cx, cy, w / 2, h / 2, "#bdb6a4"); ellipse(c, cx, cy, w / 2 - 5, h / 2 - 5, "#d9d3c3");
        poly(c, [[cx - 12, cy + 10], [cx - 6, cy - 14], [cx + 6, cy - 18], [cx + 12, cy - 6], [cx + 4, cy - 4], [cx + 8, cy + 10]], "#f4f2ea");
        poly(c, [[cx - 6, cy - 14], [cx + 6, cy - 18], [cx + 4, cy - 10]], "#e2ddd0");
        for (let k = 0; k < 12; k++) { const t = k / 11; ellipse(c, cx + 14 + t * 80, cy - 6 - Math.sin(t * Math.PI) * 26 + t * 14, 3 - t * 1.5, 3 - t * 1.5, "#bfe9f4cc"); }
        for (let k = 0; k < 6; k++) ellipse(c, cx + 96 + (W.hash(k, 1, 4) - .5) * 16, cy + 8 + (W.hash(k, 2, 4) - .5) * 10, 3, 2, "#e8f8fbaa");
        return;
      }
      case "durian": { // a dome clad in spiky sunshades
        const cx = x + w / 2, cy = y + h / 2;
        ellipse(c, cx, cy, w / 2, h / 2, "#7c7766");
        for (let r = 1; r > .1; r -= .12) {
          const n = Math.max(6, Math.round(26 * r));
          for (let k = 0; k < n; k++) { const a = (k + (r * 10 % 1)) / n * Math.PI * 2, px = cx + Math.cos(a) * w / 2 * r, py = cy + Math.sin(a) * h / 2 * r, sz = 5 + r * 4, lit = Math.cos(a + 2.35) * .2 + (1 - r) * .2; poly(c, [[px - sz, py + sz * .6], [px + sz, py + sz * .6], [px, py - sz]], shade("#b9a77a", lit)); }
        }
        ellipse(c, cx - w * .14, cy - h * .14, w * .12, h * .1, "#e8dcb488");
        return;
      }
      case "flyer": { // a giant wheel, seen a little from the south: hub on legs, the rim with its capsules
        const cx = x + w / 2, cy = y + h / 2, R = b.wheel || 120, hy = cy - R * .55;
        ellipse(c, cx + R * .5, cy + R * .25, R * .9, R * .22, "#2a2a2228");
        line(c, cx - 16, cy + 10, cx, hy, "#8f9aa3", 4); line(c, cx + 16, cy + 10, cx, hy, "#8f9aa3", 4);
        c.save(); c.translate(cx, hy); c.scale(1, .42);
        c.strokeStyle = "#dfe6ea"; c.lineWidth = 5; c.beginPath(); c.arc(0, 0, R, 0, Math.PI * 2); c.stroke();
        c.strokeStyle = "#9aa6ad"; c.lineWidth = 1.2; for (let k = 0; k < 28; k++) { const a = k / 28 * Math.PI * 2; c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(a) * R, Math.sin(a) * R); c.stroke(); }
        for (let k = 0; k < 28; k++) { const a = k / 28 * Math.PI * 2; ellipse(c, Math.cos(a) * R, Math.sin(a) * R, 6, 9, k % 7 ? "#cfe7f2" : "#f2c14e"); }
        c.restore();
        ellipse(c, cx, hy, 8, 6, "#6f7b83"); rect(c, cx - 14, cy, 28, 14, "#7a868e");
        return;
      }
      case "convention": { // a long, low hall with a ribbed, curved roof
        rect(c, x - 1, y - 1, w + 2, h + 2, outline); rect(c, x, y, w, h, "#e4e6e2");
        for (let k = x + 10; k < x + w - 6; k += 18) rect(c, k, y + 3, 2, h - 16, "#c9cdca");
        rect(c, x + 2, y + h - 12, w - 4, 10, "#8fb4c0"); for (let k = x + 4; k < x + w - 4; k += 9) rect(c, k, y + h - 11, 1, 8, "#d6e6ea");
        if (b.sign) sign(c, b, b.sign, x + w / 2, y + h - 18, w * .5);
        return;
      }
      case "podium": { // a low mall: skylights in rows, a glass front
        rect(c, x - 1, y - 1, w + 2, h + 2, outline); rect(c, x, y, w, h, "#d8d6cc");
        for (let k = x + 16; k < x + w - 30; k += 46) rect(c, k, y + 10, 28, h - 30, "#a9c7cf");
        rect(c, x + 2, y + h - 14, w - 4, 12, "#7fa4ae");
        if (b.sign) sign(c, b, b.sign, x + w / 2, y + h - 20, Math.min(220, w * .4));
        return;
      }
      case "sandstower": { // a tall slab with a curved, ribbed face
        rect(c, x - 1, y - 1, w + 2, h + 2, outline);
        const g = c.createLinearGradient(x, 0, x + w, 0); g.addColorStop(0, "#b9c7cf"); g.addColorStop(.6, "#e4ecef"); g.addColorStop(1, "#9fb0ba");
        c.fillStyle = g; c.fillRect(x, y, w, h);
        for (let k = y + 8; k < y + h - 4; k += 8) rect(c, x + 4, k, w - 8, 1, "#8fa1ab88");
        return;
      }
      case "skypark": { // the long deck across the three towers: gardens, a long pool, and a prow
        const r = h / 2;
        c.save(); c.beginPath(); c.moveTo(x + r, y); c.lineTo(x + w - 6, y); c.quadraticCurveTo(x + w + 40, y + h / 2, x + w - 6, y + h); c.lineTo(x + r, y + h); c.arc(x + r, y + r, r, Math.PI / 2, Math.PI * 1.5); c.closePath();
        c.fillStyle = "#2a2a2240"; c.save(); c.translate(38, 44); c.fill(); c.restore();
        c.fillStyle = "#7d8f86"; c.fill(); c.clip();
        rect(c, x, y, w, h * .3, "#6e8a76");
        rect(c, x + 30, y + h * .62, w * .48, h * .22, "#4fb4c8"); rect(c, x + 30, y + h * .62, w * .48, 2, "#bfeaf2");
        for (let k = 0; k < 18; k++) ellipse(c, x + 40 + k * (w - 80) / 17, y + h * .16, 6, 5, "#4f7a45");
        c.restore();
        return;
      }
      case "glassdome": { // a conservatory: a glass shell on white ribs
        const cx = x + w / 2, cy = y + h / 2;
        ellipse(c, cx + 10, cy + 10, w / 2, h / 2, "#2a2a2230"); ellipse(c, cx, cy, w / 2 + 2, h / 2 + 2, "#e9eef0"); ellipse(c, cx, cy, w / 2 - 2, h / 2 - 2, "#a9d3dc");
        for (let k = -4; k <= 4; k++) { c.save(); c.beginPath(); c.ellipse(cx, cy, w / 2 - 2, h / 2 - 2, 0, 0, Math.PI * 2); c.clip(); line(c, cx + k * w / 10, y, cx + k * w / 10 + 10, y + h, "#f4f8f8", 1.4); c.restore(); }
        ellipse(c, cx - w * .14, cy - h * .16, w * .16, h * .12, "#ffffff55"); ellipse(c, cx + w * .1, cy + h * .08, w * .14, h * .12, "#6f9a5c88");
        return;
      }
      case "supertree": { // a steel tree: a narrow trunk under a wide, latticed canopy
        const cx = x + w / 2, cy = y + h / 2, R = b.canopy || 40, top = cy - R * .55;
        ellipse(c, cx + R * .7, cy + R * .4, R * .9, R * .55, "#2a2a2228");
        rect(c, cx - 3, top, 6, cy - top, "#6b5a6e"); ellipse(c, cx, cy, w / 2, h / 2, "#6b5a6e");
        ellipse(c, cx, top, R, R * .62, "#7a3f78"); ellipse(c, cx, top, R * .86, R * .52, "#b0549e");
        c.strokeStyle = "#e5a2d6"; c.lineWidth = 1; for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2; c.beginPath(); c.moveTo(cx, top); c.lineTo(cx + Math.cos(a) * R * .86, top + Math.sin(a) * R * .52); c.stroke(); }
        ellipse(c, cx, top, R * .4, R * .25, "#6aa457"); ellipse(c, cx, top, R * .12, R * .08, "#ffd9f2");
        return;
      }
      case "stalls": { // rows of market stalls under bright little roofs
        rect(c, x, y, w, h, "#7e7769");
        for (let k = 0; y + k * 22 < y + h - 4; k++) { const col = ["#e6735c", "#f0c75e", "#5fb3ad", "#c46ad8", "#8ad06a"][k % 5]; rect(c, x + 1, y + k * 22 + 1, w - 2, 20, col); rect(c, x + 1, y + k * 22 + 1, w - 2, 3, shade(col, .25)); }
        return;
      }
      case "canopy": { // a long translucent awning over the market street
        c.globalAlpha = .55; rect(c, x, y, w, h, "#efe6cf"); for (let k = y; k < y + h; k += 14) rect(c, x, k, w, 7, "#e2603f"); c.globalAlpha = 1;
        for (let k = y + 20; k < y + h; k += 60) ellipse(c, x + w / 2, k, 4, 4, "#ffe7a6");
        return;
      }
      case "temple": { // a hall under two stacked red roofs, ridges trimmed in gold
        rect(c, x - 1, y - 1, w + 2, h + 2, outline); rect(c, x, y, w, h, "#9e2f27");
        rect(c, x + 3, y + 3, w - 6, h - 6, "#b8392d"); rect(c, x + 3, y + h / 2 - 2, w - 6, 4, "#e2b44a");
        rect(c, x + w * .2, y + h * .2, w * .6, h * .6, "#c94434"); rect(c, x + w * .2, y + h / 2 - 2, w * .6, 4, "#f0c95a");
        for (const [px, py] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h]]) ellipse(c, px, py, 4, 4, "#f0c95a");
        ellipse(c, x + w / 2, y + h / 2, 5, 5, "#f6dc7a");
        return;
      }
      case "templegate": { rect(c, x - 1, y - 1, w + 2, h + 2, outline); rect(c, x, y, w, h, "#3f7f5e"); rect(c, x, y + h / 2 - 1, w, 2, "#e2b44a"); rect(c, x + 4, y + h - 5, 6, 5, "#b8392d"); rect(c, x + w - 10, y + h - 5, 6, 5, "#b8392d"); return; }
      case "hawkerhall": { // an open-sided hall: a pale roof with a raised vent along the ridge
        rect(c, x - 1, y - 1, w + 2, h + 2, outline); rect(c, x, y, w, h, "#d7d3c6");
        rect(c, x + 6, y + h / 2 - 8, w - 12, 16, "#bdb8a8"); for (let k = x + 10; k < x + w - 10; k += 10) rect(c, k, y + h / 2 - 7, 5, 14, "#a7a292");
        for (let k = x + 4; k < x + w - 4; k += 26) { rect(c, k, y + 2, 2, h - 4, "#c4bfb0"); }
        if (b.sign) sign(c, b, b.sign, x + w / 2, y + h - 8, w * .7);
        return;
      }
      case "petal": { c.globalAlpha = .8; for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2; ellipse(c, x + w / 2 + Math.cos(a) * w * .2, y + h / 2 + Math.sin(a) * h * .2, w * .26, h * .26, "#f4f2ea"); } ellipse(c, x + w / 2, y + h / 2, 4, 4, "#c9c3b4"); c.globalAlpha = 1; return; }
      case "fortgate": { rect(c, x - 1, y - 1, w + 2, h + 2, "#5a4e3e"); rect(c, x, y, w, h, "#a99a7e"); rect(c, x + w / 2 - 10, y + h - 14, 20, 14, "#4a4033"); ellipse(c, x + w / 2, y + h - 14, 10, 6, "#4a4033"); for (let k = x + 2; k < x + w - 2; k += 10) rect(c, k, y, 6, 4, "#c2b493"); return; }
      case "lighthouse": { const cx = x + w / 2, cy = y + h / 2; ellipse(c, cx + 16, cy + 16, 12, 10, "#2a2a2230"); ellipse(c, cx, cy, w / 2, h / 2, "#f4f1e8"); ellipse(c, cx, cy, w / 2 - 5, h / 2 - 5, "#c9473b"); ellipse(c, cx, cy, 4, 4, "#ffe9a0"); return; }
      case "bandstand": { const cx = x + w / 2, cy = y + h / 2; poly(c, [0, 1, 2, 3, 4, 5, 6, 7].map(k => [cx + Math.cos(k * .785 + .39) * w / 2, cy + Math.sin(k * .785 + .39) * h / 2]), "#f4f1e8"); poly(c, [0, 1, 2, 3, 4, 5, 6, 7].map(k => [cx + Math.cos(k * .785 + .39) * w * .36, cy + Math.sin(k * .785 + .39) * h * .36]), "#6f9a7a"); ellipse(c, cx, cy, 4, 4, "#f4f1e8"); return; }
      case "helix": { // a footbridge wrapped in a steel double helix
        rect(c, x, y + 6, w, h, "#2a3a4030"); rect(c, x, y, w, h, "#d7dcdc"); rect(c, x, y + h * .3, w, h * .4, "#bcc4c4");
        c.strokeStyle = "#7f8f97"; c.lineWidth = 2; for (const ph of [0, Math.PI]) { c.beginPath(); for (let k = 0; k <= w; k += 4) { const yy = y + h / 2 + Math.sin(k / 22 + ph) * h * .55; k ? c.lineTo(x + k, yy) : c.moveTo(x + k, yy); } c.stroke(); }
        for (let k = x + 11; k < x + w; k += 22) rect(c, k, y - 2, 2, h + 4, "#9aa8ae");
        return;
      }
      case "barrage": { // the dam: a deck with sluice gates along the seaward side
        rect(c, x, y + 8, w, h, "#2a3a4030"); rect(c, x, y, w, h, "#bdb8aa"); rect(c, x, y + h * .4, w, h * .2, "#a6a192");
        for (let k = x + 20; k < x + w - 20; k += 46) { rect(c, k, y + h - 16, 30, 14, "#7a8a8f"); rect(c, k + 2, y + h - 14, 26, 3, "#9fb0b5"); }
        return;
      }
      case "shophouse": { // two or three storeys, pitched tile roof, a coloured front with shuttered windows
        const col = b.facade || "#d98b5f", tile = "#b8664a";
        rect(c, x - 1, y - 1, w + 2, h + 2, outline);
        rect(c, x, y, w, h * .5, shade(tile, .14)); rect(c, x, y + h * .5, w, h * .36, shade(tile, -.08)); rect(c, x, y + h * .5 - 1, w, 2, shade(tile, -.32));
        for (let k = 3; k < w - 1; k += 4) rect(c, x + k, y + 1, 1, h * .86 - 2, shade(tile, -.2) + "66");
        rect(c, x, y + h * .86, w, h * .14, col); rect(c, x, y + h * .86, w, 1.5, shade(col, -.25));
        const nw = Math.max(1, Math.floor(w / 13));
        for (let k = 0; k < nw; k++) { const wx = x + 4 + k * (w - 8) / nw; rect(c, wx, y + h * .88, 5, h * .07, "#3f5e5a"); rect(c, wx + 1, y + h * .88, 1, h * .07, "#7fa39b"); }
        if (b.roof) rect(c, x + w * .15, y + h * .2, w * .7, 2, b.roof);
        return;
      }
      case "hdb": { // a long slab block: pale roof, water tanks and lift cores, corridor stripes, a coloured band
        const band = ["#c9764e", "#5e8fb3", "#7aa35e", "#d1a64a", "#9a6bb0"][Math.floor(rnd(1) * 5)];
        rect(c, x - 1, y - 1, w + 2, h + 2, outline); rect(c, x, y, w, h, "#e2ddd0");
        rect(c, x + 2, y + 2, w - 4, h - 12, "#d4cfc0"); rect(c, x + 2, y + 2, w - 4, 2, "#ece8dc");
        for (let k = x + 8; k < x + w - 16; k += 30) { rect(c, k, y + 6, 12, 10, "#b9b4a6"); rect(c, k + 2, y + 8, 8, 6, "#a7c3c9"); }
        rect(c, x + 2, y + h - 10, w - 4, 3, band);
        for (let k = x + 4; k < x + w - 4; k += 6) rect(c, k, y + h - 7, 3, 5, "#7c8a8c");
        return;
      }
      case "civic": { // whitewashed colonial building: hipped red roof, a portico of columns, sometimes a dome
        rect(c, x - 1, y - 1, w + 2, h + 2, outline); rect(c, x, y, w, h, "#efeadc");
        poly(c, [[x + 4, y + 4], [x + w - 4, y + 4], [x + w - 14, y + h * .5], [x + 14, y + h * .5]], "#b9644a");
        poly(c, [[x + 14, y + h * .5], [x + w - 14, y + h * .5], [x + w - 4, y + h - 16], [x + 4, y + h - 16]], "#a5583f");
        if (rnd(3) < .45) { const cx = x + w / 2, cy = y + h * .45, rr = Math.min(w, h) * .2; ellipse(c, cx, cy, rr, rr, "#8fa3a0"); ellipse(c, cx - 3, cy - 3, rr / 2, rr / 2, "#b9c9c4"); }
        rect(c, x + 6, y + h - 14, w - 12, 12, "#f6f2e6");
        for (let k = x + 10; k < x + w - 10; k += 9) rect(c, k, y + h - 13, 3, 11, "#d3cdbd");
        return;
      }
      case "house": case "villa": case "cabin": case "ranch": case "shack": case "lifeguard": {
        const col = style === "cabin" || style === "shack" ? "#7d5a3c" : style === "lifeguard" ? "#d9634a" : style === "ranch" ? "#b9664a" : roof;
        rect(c, x - 1, y - 1, w + 2, h + 2, outline);
        if (w >= h) { rect(c, x, y, w, h / 2, shade(col, .12)); rect(c, x, y + h / 2, w, h / 2, shade(col, -.12)); rect(c, x, y + h / 2 - 1, w, 2, shade(col, -.3)); }
        else { rect(c, x, y, w / 2, h, shade(col, .12)); rect(c, x + w / 2, y, w / 2, h, shade(col, -.12)); rect(c, x + w / 2 - 1, y, 2, h, shade(col, -.3)); }
        if (style === "cabin") for (let k = 3; k < h; k += 5) rect(c, x, y + k, w, 1, "#5b3f28");
        else for (let k = 4; k < w - 2; k += 6) rect(c, x + k, y + 1, 1, h - 2, shade(col, -.05) + "88");
        if (style !== "lifeguard" && style !== "shack") { rect(c, x + w * .72, y + h * .18, 6, 7, "#6b5a4a"); rect(c, x + w * .72, y + h * .18, 6, 2, "#9a8a78"); }
        if (b.sign) sign(c, b, b.sign, x + w / 2, y + h - 6, w - 6);
        return;
      }
    }
    // flat-roofed buildings
    const fh = Math.max(6, Math.min(16, 4 + (b.floors || 1) * 1.1));
    rect(c, x, y, w, h, outline);
    const wall = style === "hospital" ? "#e6e3da" : style === "precinct" ? "#c2c7cc" : style === "tower" || style === "hotel" || style === "office" ? "#b8b2a2" : "#c5ae8d";
    rect(c, x + 1, y + h - fh, w - 2, fh - 1, wall);
    const rf = style === "hospital" ? "#e4e5de" : roof;
    rect(c, x + 2, y + 2, w - 4, h - fh - 2, rf);
    rect(c, x + 2, y + 2, w - 4, 2, shade(rf, .35));
    rect(c, x + 2, y + 4, 2, h - fh - 4, shade(rf, .25));
    rect(c, x + 2, y + h - fh - 2, w - 4, 2, shade(rf, -.25));
    // facade
    const fy = y + h - fh + 2;
    if (style === "tower" || style === "hotel" || style === "office" || style === "apartment" || style === "hospital" || style === "precinct") {
      for (let fx = x + 5; fx < x + w - 7; fx += 8) rect(c, fx, fy, 5, fh - 5, style === "apartment" ? "#5e6f6d" : "#6f8a96");
    } else if (style === "shop" || style === "store" || style === "diner" || style === "showroom" || style === "mall" || style === "motel") {
      rect(c, x + 4, fy, w - 8, fh - 5, style === "showroom" ? "#9cc3c9" : "#5e7471");
      for (let fx = x + 6; fx < x + w - 8; fx += 14) rect(c, fx, fy + 1, 6, fh - 7, "#a9c6bd");
      if (b.awning) { for (let ax = x + 2; ax < x + w - 2; ax += 8) { rect(c, ax, y + h - 3, 4, 6, b.awning); rect(c, ax + 4, y + h - 3, 4, 6, "#f0d7ad"); } }
    } else if (style === "garagebldg") {
      const dw = Math.min(70, w * .5);
      rect(c, x + w / 2 - dw / 2 - 3, fy - 2, dw + 6, fh - 1, "#e0b13e");
      for (let k = 0; k < dw; k += 6) rect(c, x + w / 2 - dw / 2 + k, fy - 2, 3, fh - 1, "#2a2a2a");
      rect(c, x + w / 2 - dw / 2, fy, dw, fh - 4, "#303634");
    } else {
      for (let fx = x + 9; fx < x + w - 14; fx += 26) { rect(c, fx, fy, 14, fh - 4, "#6a6f66"); for (let k = 0; k < fh - 4; k += 2) rect(c, fx, fy + k, 14, 1, "#7e837a"); }
    }
    // roofs
    switch (style) {
      case "tower": case "hotel": {
        for (let gx = x + 8; gx < x + w - 8; gx += 16) rect(c, gx, y + 6, 1, h - fh - 10, shade(rf, -.12));
        for (let gy = y + 8; gy < y + h - fh - 6; gy += 16) rect(c, x + 6, gy, w - 12, 1, shade(rf, -.12));
        const d = b.deco || 0, cx = x + w / 2, cy = y + (h - fh) / 2;
        if (b.spire) { for (let k = 0; k < 4; k++) rect(c, cx - 30 + k * 8, cy - 30 + k * 8, 60 - k * 16, 60 - k * 16, shade(rf, .1 * k)); ellipse(c, cx, cy, 3, 3, "#e0453a"); }
        else if (d === 1 && w > 70) { ellipse(c, cx, cy, 22, 22, "#55605f"); ellipse(c, cx, cy, 20, 20, "#6c7775"); label(c, "H", cx, cy + 6, 16, "#e8e2c8"); c.strokeStyle = "#e8e2c8"; c.lineWidth = 1; c.beginPath(); c.arc(cx, cy, 16, 0, Math.PI * 2); c.stroke(); }
        else if (d === 2) { ellipse(c, x + w - 24, y + 22, 10, 10, "#8a6a4a"); ellipse(c, x + w - 24, y + 22, 7, 7, "#a5835e"); roofUnits(c, x + 10, y + 12, Math.min(3, Math.floor((w - 50) / 22)), rnd); }
        else if (d === 3) { rect(c, x + 10, y + 10, w - 20, h - fh - 22, "#7f9a64"); for (let k = 0; k < 8; k++) ellipse(c, x + 16 + rnd(k) * (w - 32), y + 16 + rnd(k + 9) * (h - fh - 32), 5, 5, "#5d7a4a"); }
        else roofUnits(c, x + 10, y + 10, Math.min(4, Math.floor((w - 20) / 22)), rnd);
        if (b.sign) sign(c, b, b.sign, x + w / 2, y + h - fh - 9, w - 10);
        return;
      }
      case "hospital": {
        const cx = x + w / 2, cy = y + (h - fh) / 2;
        rect(c, cx - 5, cy - 16, 10, 32, "#d0493d"); rect(c, cx - 16, cy - 5, 32, 10, "#d0493d");
        if (b.helipad) { const hx = x + w - 40, hy = y + 34; ellipse(c, hx, hy, 24, 24, "#55605f"); label(c, "H", hx, hy + 6, 16, "#f0e8cc"); }
        sign(c, b, b.sign, x + w / 2, y + h - fh - 9, w - 10);
        return;
      }
      case "precinct": {
        const cx = x + w / 2, cy = y + (h - fh) / 2 - 6;
        poly(c, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(k => { const a = -Math.PI / 2 + k * Math.PI / 5, rr = k % 2 ? 7 : 16; return [cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]; }), "#e3c15a");
        rect(c, x + w / 2 - 34, y + h - fh - 18, 68, 13, "#2c4a7a"); label(c, "POLICE", x + w / 2, y + h - fh - 8, 10, "#f4f1e6");
        roofUnits(c, x + 10, y + 10, 2, rnd);
        return;
      }
      case "warehouse": case "factory": case "mill": case "foundry": case "hangar": case "terminal": case "mall": case "stand": case "glass": case "screen": case "garagebldg": case "showroom": {
        if (style === "glass") { for (let k = x + 6; k < x + w - 8; k += 12) rect(c, k, y + 5, 9, h - fh - 9, "#a9c8b3"); }
        else if (style === "stand") { for (let k = 0; k < (Math.min(w, h) - 6) / 4; k++) { if (w > h) rect(c, x + 3, y + 3 + k * 4, w - 6, 2, k % 2 ? "#9a6554" : "#d9b293"); else rect(c, x + 3 + k * 4, y + 3, 2, h - 6, k % 2 ? "#9a6554" : "#d9b293"); } }
        else if (style === "screen") { rect(c, x + 3, y + 3, w - 6, h - fh - 4, "#efece0"); }
        else if (style === "mall") { for (let k = x + 20; k < x + w - 30; k += 40) rect(c, k, y + 14, 22, h - fh - 28, "#9fc0c4"); roofUnits(c, x + 30, y + h - fh - 26, 4, rnd); }
        else { for (let k = x + 4; k < x + w - 4; k += 5) rect(c, k, y + 4, 1, h - fh - 7, shade(rf, -.1)); if (w > 90 && h > 60) roofUnits(c, x + 12, y + 12, Math.min(3, Math.floor((w - 30) / 22)), rnd); }
        if (b.sign) sign(c, b, b.sign, x + w / 2, y + h - fh - 9, w - 10);
        return;
      }
      default: {
        if (h - fh > 30 && w > 40) roofUnits(c, x + 8, y + 8, Math.min(2, Math.floor((w - 20) / 22)), rnd);
        if (style === "apartment") { for (let k = 0; k < 3; k++) rect(c, x + w - 20, y + 8 + k * 6, 12, 1, "#f2ede0"); rect(c, x + 8, y + h - fh - 18, 14, 10, "#8a8a7c"); }
        if (b.sign) sign(c, b, b.sign, x + w / 2, y + h - fh - 9, w - 8);
      }
    }
  }

  // ---------------------------------------------------------------- ground
  function groundPatch(c, g, L) {
    if (g.loc) { // a garage, bay or show floor turned to face its street: drawn square in its own frame, the label kept upright
      const o = g.loc, up = Math.cos(o.th) < 0 ? Math.PI : 0;
      c.save(); c.translate(o.cx, o.cy); c.rotate(o.th);
      groundPatch(c, { kind: g.kind, x: -o.w / 2, y: -o.h / 2, w: o.w, h: o.h, noLabel: true }, L);
      c.rotate(up);
      const t = { garage: "GARAGE", bay: "SPRAY" }[g.kind];
      if (t) label(c, t, 0, 4, 10, g.kind === "bay" ? "#f2c94c" : "#f0e2bc");
      c.restore();
      return;
    }
    if (g.poly || g.ell) { // a landmark's ground: a turned rectangle or an ellipse
      const col = GK[g.kind] || "#999";
      if (g.poly) poly(c, g.poly, col);
      else { c.save(); c.translate(g.ell[0], g.ell[1]); c.rotate(g.ell[4] || 0); ellipse(c, 0, 0, g.ell[2], g.ell[3], col); if (g.kind === "pond") { ellipse(c, 0, 0, g.ell[2] - 6, g.ell[3] - 6, "#6aaec4"); for (let k = 0; k < 14; k++) rect(c, -g.ell[2] * .6 + W.hash(k, 3, 9) * g.ell[2] * 1.2, -g.ell[3] * .5 + W.hash(k, 4, 9) * g.ell[3], 8, 1, "#a9dbe6"); } c.restore(); }
      if (g.kind === "lawn" && g.stripes && g.poly) { // mowing stripes
        c.save(); c.beginPath(); g.poly.forEach(([px, py], k) => k ? c.lineTo(px, py) : c.moveTo(px, py)); c.closePath(); c.clip();
        const [ax, ay] = g.poly[0], [bx, by] = g.poly[1], ux = (bx - ax), uy = (by - ay), ul = Math.hypot(ux, uy);
        c.strokeStyle = "#9cab77"; c.lineWidth = 12;
        for (let d = 0; d < ul; d += 24) { c.beginPath(); c.moveTo(ax + ux / ul * d - uy / ul * 2000, ay + uy / ul * d + ux / ul * 2000); c.lineTo(ax + ux / ul * d + uy / ul * 2000, ay + uy / ul * d - ux / ul * 2000); c.stroke(); }
        c.restore();
      }
      if (g.kind === "pitch" && g.poly) { const cx = g.poly.reduce((s, q) => s + q[0], 0) / 4, cy = g.poly.reduce((s, q) => s + q[1], 0) / 4; poly(c, g.poly.map(([px, py]) => [cx + (px - cx) * .5, cy + (py - cy) * .9]), GK.wicket); }
      if (g.kind === "flowers" && g.ell) for (let k = 0; k < 40; k++) { const a = W.hash(k, 7, 3) * 6.28, r = Math.sqrt(W.hash(k, 8, 3)) * .9; rect(c, g.ell[0] + Math.cos(a) * g.ell[2] * r, g.ell[1] + Math.sin(a) * g.ell[3] * r, 3, 3, ["#e07aa0", "#f2e4a0", "#c46ad8", "#ff9a6a"][k % 4]); }
      return;
    }
    const { x, y, w, h, kind } = g, rnd = k => W.hash(Math.round(x), Math.round(y), k);
    if (kind === "stall") { rect(c, x, y, 1, h, "#e1d7b8"); return; }
    rect(c, x, y, w, h, GK[kind] || "#999");
    switch (kind) {
      case "plaza": for (let k = 14; k < w; k += 14) rect(c, x + k, y, 1, h, "#b4aa93"); for (let k = 14; k < h; k += 14) rect(c, x, y + k, w, 1, "#b4aa93"); break;
      case "lawn": for (let k = 0; k < w * h / 140; k++) rect(c, x + rnd(k) * w, y + rnd(k + 900) * h, 2, 1, k % 2 ? "#a5b47c" : "#7f915f"); break;
      case "lot": case "yard": for (let k = 0; k < w * h / 400; k++) ellipse(c, x + rnd(k) * w, y + rnd(k + 900) * h, 3 + rnd(k + 300) * 4, 2, "#5a5a5018"); break;
      case "dirt": for (let k = 0; k < w * h / 160; k++) rect(c, x + rnd(k) * w, y + rnd(k + 900) * h, 2, 1, "#8f7b5a55"); break;
      case "garage":
        rect(c, x, y, w, 6, "#e0b13e"); for (let k = 0; k < w; k += 8) rect(c, x + k, y, 4, 6, "#2a2a2a");
        for (let k = 10; k < h; k += 4) rect(c, x + 2, y + k, w - 4, 1, "#6e7570");
        if (!g.noLabel) label(c, "GARAGE", x + w / 2, y + h / 2 + 5, 9, "#f0e2bc");
        break;
      case "bay":
        for (let k = 0; k < w + h; k += 10) line(c, Math.max(x, x + k - h), Math.min(y + h, y + k), Math.min(x + w, x + k), Math.max(y, y + k - w), "#3f4a48", 3);
        rect(c, x, y, 3, h, "#e0b13e"); rect(c, x + w - 3, y, 3, h, "#e0b13e");
        if (!g.noLabel) label(c, "SPRAY", x + w / 2, y + h - 10, 10, "#f2c94c");
        break;
      case "showfloor": for (let k = 0; k < w; k += 20) for (let m = 0; m < h; m += 20) rect(c, x + k, y + m, 19, 19, (k + m) % 40 ? "#e3e0d6" : "#d2cec2"); break;
      case "range": for (let k = 0; k < 4; k++) { rect(c, x + 4, y + 6 + k * h / 4, w - 8, 1, "#e1d7b8"); ellipse(c, x + w - 10, y + 12 + k * h / 4, 5, 5, "#e8e2c8"); ellipse(c, x + w - 10, y + 12 + k * h / 4, 2, 2, "#c9493a"); } break;
      case "pitch":
        for (let k = 0; k < w; k += 24) rect(c, x + k, y, 12, h, "#7aa361");
        c.strokeStyle = "#e6e3cc"; c.lineWidth = 2; c.strokeRect(x + 8, y + 8, w - 16, h - 16); line(c, x + w / 2, y + 8, x + w / 2, y + h - 8, "#e6e3cc", 2);
        c.beginPath(); c.arc(x + w / 2, y + h / 2, 30, 0, Math.PI * 2); c.stroke();
        break;
      case "flowers": for (let k = 0; k < w * h / 30; k++) rect(c, x + 2 + rnd(k) * (w - 4), y + 2 + rnd(k + 400) * (h - 4), 3, 3, ["#d0ae71", "#c78a78", "#e07aa0", "#f2e4a0"][k % 4]); break;
      case "court": c.strokeStyle = "#e9efe8"; c.lineWidth = 1; c.strokeRect(x + 6, y + 6, w - 12, h - 12); line(c, x + w / 2, y + 4, x + w / 2, y + h - 4, "#2a2a2a", 2); break;
      case "canopy": rect(c, x, y, w, h, "#8d8a7e"); rect(c, x + 2, y + 2, w - 4, h - 4, "#e2dccb"); rect(c, x + 2, y + 2, w - 4, 4, "#c94f3c"); break;
    }
  }

  // ---------------------------------------------------------------- roads
  function roads(c, i, j, urb, reg) {
    const x0 = i * B, y0 = j * B, HW = W.HW;
    const segs = [];
    for (const ii of [i, i + 1]) { const cl = W.vroad(ii, j); if (cl) segs.push({ v: true, x: ii * B, y: y0, cl, ii, jj: j }); }
    for (const jj of [j, j + 1]) { const cl = W.hroad(i, jj); if (cl) segs.push({ v: false, x: x0, y: jj * B, cl, ii: i, jj, bridge: W.bridge(i, jj) }); }
    const nodes = [[i, j], [i + 1, j], [i, j + 1], [i + 1, j + 1]].map(([a, b]) => ({ a, b, h: W.nodeHW(a, b) })).filter(n => n.h);
    if (!segs.length && !nodes.length) return;
    const e = urb ? W.SIDEWALK : 6;
    const ec = urb ? "#cfc6ad" : reg === "desert" ? "#c4ab7c" : reg === "mountain" ? "#b99572" : reg === "beach" ? "#d6c393" : reg === "airport" ? "#8f8b7c" : "#a2a07b";
    for (const s of segs) { const hw = HW[s.cl] + e; if (s.v) rect(c, s.x - hw, s.y, hw * 2, B, ec); else rect(c, s.x, s.y - hw, B, hw * 2, ec); }
    for (const n of nodes) rect(c, n.a * B - n.h - e, n.b * B - n.h - e, (n.h + e) * 2, (n.h + e) * 2, ec);
    const rbs = nodes.filter(n => W.isRoundabout(n.a, n.b));
    for (const n of rbs) ellipse(c, n.a * B, n.b * B, W.RB + e, W.RB + e, ec);
    if (urb) { // paving joints on sidewalks
      for (const s of segs) { const hw = HW[s.cl]; for (let k = 0; k < B; k += 12) { if (s.v) { rect(c, s.x - hw - e, s.y + k, e, 1, "#bdb49b"); rect(c, s.x + hw, s.y + k, e, 1, "#bdb49b"); } else { rect(c, s.x + k, s.y - hw - e, 1, e, "#bdb49b"); rect(c, s.x + k, s.y + hw, 1, e, "#bdb49b"); } } }
    }
    for (const s of segs) {
      const hw = HW[s.cl], col = s.bridge ? "#727470" : s.cl === 2 && !urb ? "#5f625f" : ASPHALT;
      if (s.v) rect(c, s.x - hw, s.y, hw * 2, B, col); else rect(c, s.x, s.y - hw, B, hw * 2, col);
      if (urb) { if (s.v) { rect(c, s.x - hw - 1, s.y, 1, B, "#8e8a7c"); rect(c, s.x + hw, s.y, 1, B, "#8e8a7c"); } else { rect(c, s.x, s.y - hw - 1, B, 1, "#8e8a7c"); rect(c, s.x, s.y + hw, B, 1, "#8e8a7c"); } }
    }
    for (const n of nodes) rect(c, n.a * B - n.h, n.b * B - n.h, n.h * 2, n.h * 2, ASPHALT);
    for (const n of rbs) { ellipse(c, n.a * B, n.b * B, W.RB + 1, W.RB + 1, "#8e8a7c"); ellipse(c, n.a * B, n.b * B, W.RB, W.RB, ASPHALT); }
    // grit
    for (let k = 0; k < 140; k++) {
      const x = x0 + W.hash(i, j, k + 3180) * B, y = y0 + W.hash(i, j, k + 3780) * B;
      if (W.roadAt(x, y)) rect(c, x, y, 2, 1, k % 2 ? "#8a8a7744" : "#41494755");
    }
    // markings
    for (const s of segs) {
      const hw = HW[s.cl];
      const n1 = s.v ? [s.ii, s.jj] : [s.ii, s.jj], n2 = s.v ? [s.ii, s.jj + 1] : [s.ii + 1, s.jj];
      const d = s.v ? 1 : 0;
      const sk1 = W.crossHW(n1[0], n1[1], d), sk2 = W.crossHW(n2[0], n2[1], d);
      const a = W.isRoundabout(n1[0], n1[1]) ? W.RB + 6 : sk1 ? sk1 + 6 : 0, b = B - (W.isRoundabout(n2[0], n2[1]) ? W.RB + 6 : sk2 ? sk2 + 6 : 0);
      const mark = (along, across, len, wdt, col) => s.v ? rect(c, s.x + across, s.y + along, wdt, len, col) : rect(c, s.x + along, s.y + across, len, wdt, col);
      if (s.cl === 1) { for (let t = a; t + 12 <= b; t += 24) mark(t, -1, 12, 2, "#d6bb7e"); }
      else {
        mark(a, -3, b - a, 2, "#d6bb7e"); mark(a, 1, b - a, 2, "#d6bb7e");
        for (let t = a; t + 14 <= b; t += 28) { mark(t, -24, 14, 2, "#dedad0"); mark(t, 22, 14, 2, "#dedad0"); }
        if (!urb) { mark(a, -hw + 3, b - a, 1, "#e8e4d8"); mark(a, hw - 4, b - a, 1, "#e8e4d8"); }
      }
      if (s.bridge) {
        rect(c, s.x, s.y - hw - 5, B, 4, "#d5cbb0"); rect(c, s.x, s.y + hw + 1, B, 4, "#d5cbb0");
        for (let k = 0; k < B; k += 16) { rect(c, s.x + k, s.y - hw - 6, 2, 6, "#a49b84"); rect(c, s.x + k, s.y + hw, 2, 6, "#a49b84"); }
      }
    }
    // crosswalks & stop lines
    if (urb) for (const n of nodes) {
      if (W.branches(n.a, n.b) < 3) continue;
      const nx = n.a * B, ny = n.b * B;
      if (W.isRoundabout(n.a, n.b)) n.h = W.RB - 2;
      for (let d = 0; d < 4; d++) {
        const cl = W.edge(n.a, n.b, d);
        if (!cl) continue;
        const hw = HW[cl];
        for (let k = -hw + 4; k < hw - 4; k += 8) {
          if (d === 0) rect(c, nx + n.h + 3, ny + k, 12, 4, "#dedad0");
          if (d === 2) rect(c, nx - n.h - 15, ny + k, 12, 4, "#dedad0");
          if (d === 1) rect(c, nx + k, ny + n.h + 3, 4, 12, "#dedad0");
          if (d === 3) rect(c, nx + k, ny - n.h - 15, 4, 12, "#dedad0");
        }
      }
    }
  }
  function roundaboutIslands(c, i, j) {
    for (const [a, b] of [[i, j], [i + 1, j], [i, j + 1], [i + 1, j + 1]]) {
      if (!W.isRoundabout(a, b)) continue;
      const x = a * B, y = b * B;
      c.strokeStyle = "#dedad0"; c.lineWidth = 1.5; c.setLineDash([8, 8]);
      c.beginPath(); c.arc(x, y, 44, 0, Math.PI * 2); c.stroke(); c.setLineDash([]);
      for (let d = 0; d < 4; d++) { // give-way dashes across each entry
        const ang = d * Math.PI / 2, cx = x + Math.cos(ang) * (W.RB - 3), cy = y + Math.sin(ang) * (W.RB - 3);
        for (let k = -40; k <= 40; k += 10) rect(c, cx - Math.sin(ang) * k - 2, cy + Math.cos(ang) * k - 2, 4, 4, "#e8e4d8");
      }
      ellipse(c, x + 4, y + 4, W.ISLAND + 3, W.ISLAND + 3, "#2a2a2233");
      ellipse(c, x, y, W.ISLAND + 3, W.ISLAND + 3, "#d8d1bb");
      ellipse(c, x, y, W.ISLAND, W.ISLAND, "#7f9a5e");
      for (let k = 0; k < 10; k++) { const t = k * .63; rect(c, x + Math.cos(t) * 15, y + Math.sin(t) * 15, 3, 3, ["#e07aa0", "#f2e4a0", "#d0ae71"][k % 3]); }
      tree(c, { x, y: y + 4, kind: "palm", s: 1.1 });
    }
  }
  // ---------------------------------------------------------------- link roads: bridge, causeway, tunnel portals, signs
  const along = (p, d) => { // point and heading at distance d along a road
    let acc = 0;
    for (let k = 1; k < p.pts.length; k++) {
      const a = p.pts[k - 1], b = p.pts[k], l = Math.hypot(b.x - a.x, b.y - a.y);
      if (acc + l >= d || k === p.pts.length - 1) { const t = Math.max(0, Math.min(1, (d - acc) / (l || 1))); return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, a: Math.atan2(b.y - a.y, b.x - a.x) }; }
      acc += l;
    }
  };
  const BRIDGES = W.polys.filter(p => p.kind === "bridge").map(p => Object.assign(p, { box: { x0: Math.min(...p.pts.map(q => q.x)), x1: Math.max(...p.pts.map(q => q.x)), y0: Math.min(...p.pts.map(q => q.y)), y1: Math.max(...p.pts.map(q => q.y)) } }));
  const PYLON_H = 150, CABLE = [44, 80, 116, 152, 188, 224, 260, 296, 332];
  const pylonsOf = p => p.len > 2400 ? [p.len * .3, p.len * .7] : [p.len / 2];
  const geoCache = new Map();
  function bridgeGeo(p) { // pylons, their legs and the cable anchors along the deck edges, worked out once
    if (geoCache.has(p.id)) return geoCache.get(p.id);
    const hw = W.HW[p.cls], top = [PYLON_H * .62, PYLON_H * .7];
    const pylons = pylonsOf(p).map(d0 => {
      const q = along(p, d0), nx = -Math.sin(q.a), ny = Math.cos(q.a);
      const sides = [-1, 1].map(sd => ({
        lx: q.x + nx * sd * (hw + 12), ly: q.y + ny * sd * (hw + 12),
        cx: q.x + nx * sd * (hw + 11), cy: q.y + ny * sd * (hw + 11),
        anchors: CABLE.flatMap(dd => [-1, 1].map(dir => along(p, d0 + dir * dd))).map(a => [a.x + nx * sd * (hw + 6), a.y + ny * sd * (hw + 6)])
      }));
      const xs = sides.flatMap(sd => [sd.lx + top[0], ...sd.anchors.map(a => a[0] + 16)]), ys = sides.flatMap(sd => [sd.ly + top[1], ...sd.anchors.map(a => a[1] + 18)]);
      return { q, sides, box: { x0: Math.min(...xs) - 20, x1: Math.max(...xs) + 20, y0: Math.min(...ys) - 20, y1: Math.max(...ys) + 20 } };
    });
    const lamps = [];
    for (let d = 40; d < p.len - 20; d += 110) { const q = along(p, d), nx = -Math.sin(q.a), ny = Math.cos(q.a); for (const sd of [-1, 1]) lamps.push([q.x + nx * sd * (hw + 4), q.y + ny * sd * (hw + 4)]); }
    const g = { hw, top, pylons, lamps };
    geoCache.set(p.id, g);
    return g;
  }
  const hits = (b, x0, y0) => b.x0 < x0 + B && b.x1 > x0 && b.y0 < y0 + B && b.y1 > y0;
  function bridgeUnder(c, p, i, j) { // shadows of the pylons and the cable fans, cast on the water
    const g = bridgeGeo(p), top = g.top;
    c.save(); c.lineCap = "round";
    for (const py of g.pylons) {
      if (!hits(py.box, i * B, j * B)) continue;
      for (const sd of py.sides) {
        c.strokeStyle = "rgba(18,42,52,.28)"; c.lineWidth = 9;
        c.beginPath(); c.moveTo(sd.lx + 16, sd.ly + 18); c.lineTo(sd.lx + top[0], sd.ly + top[1]); c.stroke();
        c.lineWidth = 1.2; c.strokeStyle = "rgba(18,42,52,.3)"; c.beginPath();
        for (const [ax, ay] of sd.anchors) { c.moveTo(sd.lx + top[0], sd.ly + top[1]); c.lineTo(ax + 16, ay + 18); }
        c.stroke();
      }
    }
    c.restore();
  }
  function bridgeOver(c, p) { // lamp posts, cables and the H-shaped pylons
    const g = bridgeGeo(p), hw = g.hw;
    for (const [x, y] of g.lamps) rect(c, x - 2, y - 2, 4, 4, "#55605c");
    c.save(); c.lineCap = "round";
    for (const py of g.pylons) {
      c.strokeStyle = "#f3efe4"; c.lineWidth = 1; c.beginPath();
      for (const sd of py.sides) for (const [ax, ay] of sd.anchors) { c.moveTo(sd.cx, sd.cy); c.lineTo(ax, ay); }
      c.stroke();
      c.save(); c.translate(py.q.x, py.q.y); c.rotate(py.q.a);
      rect(c, -4, -(hw + 12), 8, (hw + 12) * 2, "#8d897e"); rect(c, -3, -(hw + 11), 6, (hw + 11) * 2, "#c9c3b4"); // cross beam over the deck
      for (const sd of [-1, 1]) { rect(c, -11, sd * (hw + 12) - 11, 22, 22, "#6f6b62"); rect(c, -9, sd * (hw + 12) - 9, 18, 18, "#e2dccd"); rect(c, -9, sd * (hw + 12) - 9, 18, 5, "#f5f1e6"); }
      c.restore();
    }
    c.restore();
  }
  function causewayRocks(c, sg, wet) { // a low road on a bank of boulders
    const dx = sg.x2 - sg.x1, dy = sg.y2 - sg.y1, l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
    if (wet) { c.strokeStyle = "#7fb7b4"; c.lineWidth = sg.hw * 2 + 58; c.lineCap = "round"; c.beginPath(); c.moveTo(sg.x1, sg.y1); c.lineTo(sg.x2, sg.y2); c.stroke(); }
    c.strokeStyle = "#8d877b"; c.lineWidth = sg.hw * 2 + 36; c.beginPath(); c.moveTo(sg.x1, sg.y1); c.lineTo(sg.x2, sg.y2); c.stroke();
    for (let d = 0; d < l; d += 11) for (const sd of [-1, 1]) {
      const h = W.hash(Math.round(sg.x1 + d), sd, 77), x = sg.x1 + dx / l * d + nx * sd * (sg.hw + 10 + h * 8), y = sg.y1 + dy / l * d + ny * sd * (sg.hw + 10 + h * 8);
      ellipse(c, x + 1.5, y + 2, 6 + h * 4, 5 + h * 3, "#4f4b4455"); ellipse(c, x, y, 6 + h * 4, 5 + h * 3, h > .6 ? "#a59e91" : h > .3 ? "#8a847a" : "#77726a");
    }
    c.strokeStyle = "#d6cfbe"; c.lineWidth = sg.hw * 2 + 8; c.beginPath(); c.moveTo(sg.x1, sg.y1); c.lineTo(sg.x2, sg.y2); c.stroke();
  }
  function portal(c, p, start) { // where a road dives into the mountain: a dark mouth in a rock face
    const hw = W.HW[p.cls], q = along(p, start ? 0 : p.len), a = start ? q.a : q.a + Math.PI;
    const ux = Math.cos(a), uy = Math.sin(a), nx = -uy, ny = ux; // u points into the tunnel
    c.save();
    c.translate(q.x, q.y); c.rotate(a);
    const g = c.createLinearGradient(0, 0, 110, 0);
    g.addColorStop(0, "#4b4e4c"); g.addColorStop(.5, "#1b1d1d"); g.addColorStop(1, "#060707");
    c.fillStyle = g; c.fillRect(0, -hw - 6, 112, (hw + 6) * 2);
    rect(c, 0, -2, 40, 4, "#a9a79a55");
    c.restore();
    // in town, a concrete cut with retaining walls; in the hills, the cliff closes in around and over the bore
    if (W.region(Math.floor(q.x / B), Math.floor(q.y / B)) === "city") {
      c.save(); c.translate(q.x, q.y); c.rotate(a);
      rect(c, 0, -hw - 30, 120, 24, "#8c877a"); rect(c, 0, hw + 6, 120, 24, "#8c877a");      // the roof slab over the mouth, seen from above
      rect(c, 0, -hw - 6, 120, (hw + 6) * 2, "#6f6b61"); rect(c, 4, -hw - 2, 112, (hw + 2) * 2, "#7d796e");
      for (let k = 10; k < 120; k += 14) rect(c, k, -hw - 2, 2, (hw + 2) * 2, "#6a665c");
      for (const sd of [-1, 1]) { rect(c, -130, sd > 0 ? hw + 6 : -hw - 14, 130, 8, "#b5ae9e"); rect(c, -130, sd > 0 ? hw + 6 : -hw - 14, 130, 2, "#d8d2c2"); } // retaining walls along the ramp
      c.restore();
    } else {
    c.save();
    for (let k = 0; k < 30; k++) {
      const th = -1.95 + k / 29 * 3.9, R = hw + 40 + W.hash(k, start ? 1 : 2, 61) * 26;
      const x = q.x + (Math.cos(th) * ux + Math.sin(th) * nx) * R + ux * 44, y = q.y + (Math.cos(th) * uy + Math.sin(th) * ny) * R + uy * 44, r = 22 + W.hash(k, 5, 62) * 16;
      ellipse(c, x + 8, y + 9, r, r * .85, "#3e271a40"); ellipse(c, x, y, r, r * .85, "#8f5838"); ellipse(c, x - 3, y - 4, r * .7, r * .6, "#a86c45"); ellipse(c, x - 5, y - 7, r * .35, r * .3, "#c48a5c");
    }
    c.restore();
    }
    // portal frame, wing walls and the name
    c.save(); c.translate(q.x, q.y); c.rotate(a);
    rect(c, -2, -hw - 26, 18, (hw + 26) * 2, "#7c776b"); rect(c, 0, -hw - 24, 14, (hw + 24) * 2, "#cfc8b7");
    for (const sd of [-1, 1]) { c.save(); c.translate(4, sd * (hw + 22)); c.rotate(sd * 2.6); rect(c, 0, -4, 64, 8, "#7c776b"); rect(c, 0, -3, 62, 6, "#bdb6a5"); c.restore(); }
    c.save(); c.translate(7, 0); c.rotate(start ? Math.PI / 2 : -Math.PI / 2); label(c, p.name.toUpperCase(), 0, 3, 6.5, "#3c3a33"); c.restore();
    c.restore();
  }
  function gantry(c, sn) { // overhead direction sign across the road
    const span = sn.hw + 16, flip = Math.cos(sn.a) < -.2 || (Math.abs(Math.cos(sn.a)) <= .2 && Math.sin(sn.a) < 0);
    c.save(); c.translate(sn.x, sn.y); c.rotate(sn.a);
    rect(c, -3, -span + 9, 6, span * 2 - 18, "#00000030"); // shadow
    for (const sd of [-1, 1]) rect(c, -4, sd * span - 4, 8, 8, "#5a5f5b");
    rect(c, -2, -span, 4, span * 2, "#8a8f8a");
    rect(c, -8, -span + 8, 13, span * 2 - 16, "#1f6b45"); rect(c, -7, -span + 9, 11, span * 2 - 18, "#2b8256");
    c.rotate(flip ? -Math.PI / 2 : Math.PI / 2);
    const size = Math.min(7, (span * 2 - 24) / (sn.text.length * .62));
    label(c, sn.text, 0, (flip ? 1 : -1) * 1.5 + 2.4, size, "#f4f6ef");
    c.restore();
  }
  function polyRoads(c, i, j, urb, reg) {
    const all = W.segsAt(i, j);
    if (!all.length) return;
    const segs = all.filter(sg => sg.p.kind !== "tunnel"); // tunnels run underground: only their portals show
    const tunnels = [...new Set(all.filter(sg => sg.p.kind === "tunnel").map(sg => sg.p))];
    c.save();
    c.lineCap = "round"; c.lineJoin = "round";
    const seg = (sg, w, col, off = 0, dash = null) => {
      const dx = sg.x2 - sg.x1, dy = sg.y2 - sg.y1, l = Math.hypot(dx, dy) || 1, nx = -dy / l * off, ny = dx / l * off;
      c.strokeStyle = col; c.lineWidth = w; c.lineCap = sg.butt ? "butt" : "round";
      if (dash) { c.setLineDash(dash); c.lineDashOffset = sg.cum; c.lineCap = "butt"; }
      c.beginPath(); c.moveTo(sg.x1 + nx, sg.y1 + ny); c.lineTo(sg.x2 + nx, sg.y2 + ny); c.stroke();
      if (dash) { c.setLineDash([]); c.lineCap = "round"; }
    };
    const shoulder = urb ? "#cfc6ad" : reg === "desert" ? "#c4ab7c" : reg === "mountain" ? "#b99572" : reg === "beach" ? "#d6c393" : reg === "airport" ? "#8f8b7c" : "#a2a07b";
    for (const sg of segs) seg(sg, sg.hw * 2 + (sg.cls === 3 ? 16 : 12), shoulder);
    const bulbs = W.culdesacs.map(k => W.pnodes.get(k)).filter(n => n && n.x > i * B - 80 && n.x < (i + 1) * B + 80 && n.y > j * B - 80 && n.y < (j + 1) * B + 80);
    for (const n of bulbs) ellipse(c, n.x, n.y, 52, 52, shoulder);
    const big = [...new Set(segs.filter(sg => sg.p.kind === "bridge").map(sg => sg.p))];
    for (const sg of segs) {
      const wet = W.water((sg.x1 + sg.x2) / 2, (sg.y1 + sg.y2) / 2);
      if (sg.p.kind === "causeway") { causewayRocks(c, sg, wet); continue; }
      if (sg.p.kind === "bridge") { c.save(); c.translate(16, 18); seg(sg, sg.hw * 2 + 14, "rgba(18,42,52,.32)"); c.restore(); seg(sg, sg.hw * 2 + 14, "#ddd6c6"); seg(sg, sg.hw * 2 + 6, "#77736a"); continue; }
      if (wet) { seg(sg, sg.hw * 2 + 12, "#d5cbb0"); seg(sg, sg.hw * 2 + 4, "#8a8578"); }
    }
    for (const sg of segs) seg(sg, sg.hw * 2, sg.cls === 3 ? "#5c5f5d" : sg.cls === 2 ? "#626563" : "#686b67");
    for (const n of bulbs) { ellipse(c, n.x, n.y, 40, 40, "#686b67"); ellipse(c, n.x, n.y, 9, 9, "#8a9a66"); }
    const minis = W.miniRb.filter(m => m.x > i * B - m.r - 20 && m.x < (i + 1) * B + m.r + 20 && m.y > j * B - m.r - 20 && m.y < (j + 1) * B + m.r + 20);
    for (const m of minis) { ellipse(c, m.x, m.y, m.r + 12, m.r + 12, shoulder); ellipse(c, m.x, m.y, m.r, m.r, "#686b67"); }
    const sigs = [...W.signals.values()].filter(q => q.x > i * B - 160 && q.x < (i + 1) * B + 160 && q.y > j * B - 160 && q.y < (j + 1) * B + 160);
    for (const sg of segs) {
      if (sg.cls === 1) seg(sg, 2, "#d6bb7e", 0, [12, 12]);
      else if (sg.cls === 2) { seg(sg, 1.6, "#d6bb7e", -2); seg(sg, 1.6, "#d6bb7e", 2); seg(sg, 1.6, "#dedad0", -23, [14, 14]); seg(sg, 1.6, "#dedad0", 23, [14, 14]); }
      else if (sg.p.arterial) { // planted median with trees, broken at the junctions
        const mx = (sg.x1 + sg.x2) / 2, my = (sg.y1 + sg.y2) / 2;
        if (!sigs.some(q => Math.hypot(mx - q.x, my - q.y) < 112)) {
          seg(sg, 18, "#cfc6ad"); seg(sg, 13, "#7f9a5e");
          const L = Math.hypot(sg.x2 - sg.x1, sg.y2 - sg.y1) || 1;
          for (let d = Math.ceil(sg.cum / 96) * 96; d < sg.cum + L; d += 96) {
            const f = (d - sg.cum) / L, tx = sg.x1 + (sg.x2 - sg.x1) * f, ty = sg.y1 + (sg.y2 - sg.y1) * f;
            ellipse(c, tx + 3, ty + 3, 8, 8, "#2a2a2233"); ellipse(c, tx, ty, 8, 8, "#4f7a45"); ellipse(c, tx - 2, ty - 2, 4, 4, "#6f9a5c");
          }
        }
        seg(sg, 1.6, "#e8e4d8", -26, [16, 14]); seg(sg, 1.6, "#e8e4d8", 26, [16, 14]);
        seg(sg, 1.4, "#e8e4d8", -(sg.hw - 4)); seg(sg, 1.4, "#e8e4d8", sg.hw - 4);
      }
      else {
        seg(sg, 7, "#a9a79a"); seg(sg, 2, "#c9c6b6");
        seg(sg, 1.6, "#e8e4d8", -26, [16, 14]); seg(sg, 1.6, "#e8e4d8", 26, [16, 14]);
        seg(sg, 1.4, "#e8e4d8", -(sg.hw - 4)); seg(sg, 1.4, "#e8e4d8", sg.hw - 4);
      }
    }
    for (const sg of segs) if (sg.p.kind === "bridge") { seg(sg, 2, "#f1ece0", -(sg.hw + 4)); seg(sg, 2, "#f1ece0", sg.hw + 4); }
    for (const p of big) bridgeOver(c, p);
    for (const p of tunnels) { portal(c, p, true); portal(c, p, false); }
    for (const sn of W.SIGNS) if (sn.x > i * B - 200 && sn.x < (i + 1) * B + 200 && sn.y > j * B - 200 && sn.y < (j + 1) * B + 200) gantry(c, sn);
    for (const q of sigs) { // signalised junction: clear box, stop bars and zebra crossings
      ellipse(c, q.x, q.y, 62, 62, "#5c5f5d");
      for (const arm of W.sigArms(q.key)) {
        c.save(); c.translate(q.x, q.y); c.rotate(arm.a);
        rect(c, 70, -(arm.hw - 3), 4, arm.hw - 3, "#ecE8dc");
        for (let s2 = -arm.hw + 5; s2 < arm.hw - 6; s2 += 11) rect(c, 80, s2, 16, 6, "#e8e4d8");
        c.restore();
      }
    }
    for (const m of minis) { // repaint the junction over the centre lines, then the island
      ellipse(c, m.x, m.y, m.r - 2, m.r - 2, "#686b67");
      if (m.plaza) { // dashed lane ring and give-way marks
        c.save(); c.strokeStyle = "#e8e4d8"; c.lineWidth = 2; c.setLineDash([12, 12]);
        c.beginPath(); c.arc(m.x, m.y, (m.r + m.isl) / 2 + 2, 0, Math.PI * 2); c.stroke(); c.restore();
      }
      ellipse(c, m.x + 3, m.y + 3, m.isl + 2, m.isl + 2, "#2a2a2233");
      ellipse(c, m.x, m.y, m.isl + 2, m.isl + 2, "#d8d1bb");
      ellipse(c, m.x, m.y, m.isl, m.isl, "#7f9a5e");
      if (m.plaza) { // paved fountain in a ring of lawn
        ellipse(c, m.x, m.y, m.isl * .62, m.isl * .62, "#d8d1bb");
        ellipse(c, m.x, m.y, m.isl * .48, m.isl * .48, "#b9b2a0");
        ellipse(c, m.x, m.y, m.isl * .42, m.isl * .42, "#5f9fb8");
        ellipse(c, m.x, m.y, m.isl * .14, m.isl * .14, "#d8d1bb");
        ellipse(c, m.x, m.y, m.isl * .07, m.isl * .07, "#bfe4f0");
        for (let k = 0; k < 16; k++) rect(c, m.x + Math.cos(k * .3927) * m.isl * .8 - 1.5, m.y + Math.sin(k * .3927) * m.isl * .8 - 1.5, 4, 4, ["#e07aa0", "#f2e4a0", "#c46ad8"][k % 3]);
      } else for (let k = 0; k < 6; k++) rect(c, m.x + Math.cos(k) * m.isl * .55 - 1, m.y + Math.sin(k) * m.isl * .55 - 1, 3, 3, ["#e07aa0", "#f2e4a0"][k % 2]);
    }
    c.restore();
  }
  function runway(c, i, j) {
    const x0 = i * B, y0 = j * B;
    const clip = (x, y, w, h, col) => { const ax = Math.max(x, x0), ay = Math.max(y, y0), bx = Math.min(x + w, x0 + B), by = Math.min(y + h, y0 + B); if (bx > ax && by > ay) rect(c, ax, ay, bx - ax, by - ay, col); };
    const rx = 200 * B, rw = 28.5 * B, ry = 50 * B;
    clip(rx, ry - 66, rw, 132, "#585a5b");
    clip(rx, ry - 62, rw, 2, "#e8e4d8"); clip(rx, ry + 60, rw, 2, "#e8e4d8");
    for (let t = rx + 160; t < rx + rw - 160; t += 60) clip(t, ry - 2, 30, 4, "#ecebe3");
    for (const ex of [rx + 20, rx + rw - 100]) for (let k = -54; k < 54; k += 12) clip(ex, ry + k, 80, 6, "#ecebe3");
    const ty = 45.2 * B;
    clip(199 * B, ty - 28, 31 * B, 56, "#6a6b68");
    clip(199 * B, ty - 1, 31 * B, 2, "#e0b13e");
    for (let k = 0; k < 8; k++) clip(202 * B + k * 3.5 * B, ty + 26, 22, ry - ty - 92, "#6a6b68");
  }
  function pier(c, p, i, j) {
    const x0 = i * B, y0 = j * B;
    const ax = Math.max(p.x0, x0), ay = Math.max(p.y0, y0), bx = Math.min(p.x1, x0 + B), by = Math.min(p.y1, y0 + B);
    if (bx <= ax || by <= ay) return;
    rect(c, ax, ay, bx - ax, by - ay, "#a58a63");
    for (let y = Math.ceil(ay / 6) * 6; y < by; y += 6) rect(c, ax, y, bx - ax, 1, "#7d6447");
    rect(c, p.x0, ay, 3, by - ay, "#6b5238"); rect(c, p.x1 - 3, ay, 3, by - ay, "#6b5238");
  }
  function ramp(c, s) {
    c.save(); c.translate(s.x, s.y); c.rotate(s.a);
    poly(c, [[-36, -22], [36, -22], [40, 26], [-32, 26]], "#3a3a3a33");
    rect(c, -36, -22, 72, 44, "#8a7a62");
    for (let k = 0; k < 6; k++) rect(c, -36 + k * 12, -22, 6, 44, "#a89676");
    rect(c, 30, -22, 6, 44, "#e0b13e");
    for (let k = 0; k < 44; k += 8) rect(c, 30, -22 + k, 6, 4, "#2a2a2a");
    poly(c, [[-14, -8], [6, 0], [-14, 8]], "#f2e4c4");
    c.restore();
  }
  function waterLayer(c, i, j) {
    const x0 = i * B, y0 = j * B, g = 4, n = B / g;
    { // open water: a tile that's the same water all the way across (and a little beyond, for the shore line) is one fill
      let open = true, deep = 0, shallow = 0;
      const test = (x, y) => { if (!W.water(x, y)) return false; if (W.ocean(x, y) && y > W.coastY(x) + 260) deep++; else shallow++; return true; };
      for (let a = 0; a <= 8 && open; a++) for (let b = 0; b <= 8 && open; b++) open = test(x0 + a * 40, y0 + b * 40);
      for (let k = 0; k <= 16 && open; k++) { const t = k * 20; open = test(x0 + t, y0 - 4) && test(x0 + t, y0 + B + 4) && test(x0 - 4, y0 + t) && test(x0 + B + 4, y0 + t); }
      if (open && (!deep || !shallow)) {
        rect(c, x0, y0, B, B, deep ? "#4a8892" : "#5b9aa3");
        for (let k = 0; k < 70; k++) rect(c, x0 + W.hash(i, j, k + 5100) * B, y0 + W.hash(i, j, k + 5300) * B, 5 + W.hash(i, j, k) * 6, 1, "#8cc4c4");
        return;
      }
    }
    const grid = new Uint8Array((n + 2) * (n + 2));
    let any = false;
    for (let a = -1; a <= n; a++) for (let b = -1; b <= n; b++) {
      const wv = W.water(x0 + a * g + 2, y0 + b * g + 2) ? 1 : 0;
      grid[(b + 1) * (n + 2) + a + 1] = wv;
      any = any || wv;
    }
    if (!any) return;
    const at = (a, b) => grid[(b + 1) * (n + 2) + a + 1];
    for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) {
      if (!at(a, b)) { if (at(a - 1, b) || at(a + 1, b) || at(a, b - 1) || at(a, b + 1)) rect(c, x0 + a * g, y0 + b * g, g, g, "#c9b98c"); continue; }
      const shore = !at(a - 1, b) || !at(a + 1, b) || !at(a, b - 1) || !at(a, b + 1);
      const deep = W.ocean(x0 + a * g, y0 + b * g) && y0 + b * g > W.coastY(x0 + a * g) + 260;
      rect(c, x0 + a * g, y0 + b * g, g, g, shore ? "#cfe6dc" : deep ? "#4a8892" : "#5b9aa3");
    }
    for (let k = 0; k < 70; k++) {
      const x = x0 + W.hash(i, j, k + 5100) * B, y = y0 + W.hash(i, j, k + 5300) * B;
      if (W.water(x, y)) rect(c, x, y, 5 + W.hash(i, j, k) * 6, 1, "#8cc4c4");
    }
  }
  // mountain ground: colour by height, stepped into terraces with contour lines, lit from the north-west
  const RAMP = [[0, [213, 184, 132]], [.18, [203, 162, 113]], [.38, [188, 134, 91]], [.58, [168, 110, 73]], [.78, [146, 92, 61]], [1, [124, 79, 54]]];
  function rampAt(e) {
    for (let k = 1; k < RAMP.length; k++) if (e <= RAMP[k][0]) { const [e0, c0] = RAMP[k - 1], [e1, c1] = RAMP[k], t = (e - e0) / (e1 - e0); return c0.map((v, n) => v + (c1[n] - v) * t); }
    return RAMP[RAMP.length - 1][1];
  }
  let reliefCv = null;
  const LEVELS = 9;
  function relief(c, i, j) {
    const g = 10, n = B / g, x0 = i * B, y0 = j * B, N2 = n + 2;
    if (!reliefCv) reliefCv = mk(n, n);
    const m = reliefCv.getContext("2d"), img = m.createImageData(n, n), d = img.data;
    const E = W.elevGrid(x0 - g / 2, y0 - g / 2, g, N2, N2); // heights at sample centres, with a one-sample border
    const at = (a, b) => E[(b + 1) * N2 + a + 1];
    for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) {
      const e = at(a, b), band = Math.floor(e * LEVELS), stepped = .6 * e + .4 * (band + .5) / LEVELS;
      const col = rampAt(e < .02 ? e : stepped), lit = (at(a - 1, b - 1) - at(a + 1, b + 1)) * 26;
      const f = 1 + Math.max(-.32, Math.min(.28, lit)), o = (b * n + a) * 4;
      d[o] = col[0] * f; d[o + 1] = col[1] * f; d[o + 2] = col[2] * f; d[o + 3] = 255;
    }
    m.putImageData(img, 0, 0);
    c.save(); c.imageSmoothingEnabled = true; c.drawImage(reliefCv, 0, 0, n, n, x0, y0, B, B);
    // contour lines, traced between samples (marching squares) so they come out smooth
    c.beginPath();
    const px = a => x0 + (a + .5) * g, py = b => y0 + (b + .5) * g;
    for (let L = 1; L < LEVELS; L++) {
      const v = L / LEVELS;
      for (let b = -1; b < n; b++) for (let a = -1; a < n; a++) {
        const e00 = at(a, b), e10 = at(a + 1, b), e01 = at(a, b + 1), e11 = at(a + 1, b + 1);
        const k = (e00 > v) | (e10 > v) << 1 | (e11 > v) << 2 | (e01 > v) << 3;
        if (k === 0 || k === 15) continue;
        const top = [px(a) + g * (v - e00) / (e10 - e00), py(b)], bot = [px(a) + g * (v - e01) / (e11 - e01), py(b + 1)];
        const lef = [px(a), py(b) + g * (v - e00) / (e01 - e00)], rig = [px(a + 1), py(b) + g * (v - e10) / (e11 - e10)];
        const segs = { 1: [lef, top], 2: [top, rig], 3: [lef, rig], 4: [rig, bot], 5: [lef, top, rig, bot], 6: [top, bot], 7: [lef, bot], 8: [bot, lef], 9: [bot, top], 10: [top, rig, bot, lef], 11: [bot, rig], 12: [rig, lef], 13: [rig, top], 14: [top, lef] }[k];
        for (let q = 0; q < segs.length; q += 2) { c.moveTo(segs[q][0], segs[q][1]); c.lineTo(segs[q + 1][0], segs[q + 1][1]); }
      }
    }
    c.strokeStyle = "rgba(78,46,28,.3)"; c.lineWidth = 1.3; c.lineCap = "round"; c.stroke();
    c.restore();
  }
  const nearWater = (i, j, reg) => W.nearWaterCell(i, j, reg);

  function tile(i, j) {
    const key = i + "," + j;
    let cv = tiles.get(key);
    if (cv) return cv;
    cv = mk(B, B);
    const c = cv.getContext("2d");
    const L = W.lot(i, j), reg = W.region(i, j), urb = reg === "city" || reg === "town", x0 = i * B, y0 = j * B;
    const rnd = k => W.hash(i, j, k);
    c.translate(-x0, -y0);
    rect(c, x0, y0, B, B, GROUND[reg] || "#999");
    for (let k = 0; k < (urb ? 380 : 700); k++) rect(c, x0 + rnd(k + 400) * B, y0 + rnd(k + 1500) * B, 1 + rnd(k + 2400) * 4, 1, k % 3 === 0 ? "#f2e1b84d" : "#524e3a24");
    if (reg === "forest") for (let k = 0; k < 40; k++) ellipse(c, x0 + rnd(k + 60) * B, y0 + rnd(k + 90) * B, 8 + rnd(k) * 10, 5 + rnd(k + 7) * 6, k % 2 ? "#7a8a5a55" : "#95a06a44");
    if (reg === "desert") for (let k = 0; k < 18; k++) ellipse(c, x0 + rnd(k + 60) * B, y0 + rnd(k + 90) * B, 14 + rnd(k) * 16, 4 + rnd(k + 7) * 4, "#c9a87266");
    if (reg === "mountain") relief(c, i, j);
    if (reg === "plain") for (let k = 0; k < 46; k++) ellipse(c, x0 + rnd(k + 60) * B, y0 + rnd(k + 90) * B, 7 + rnd(k) * 12, 4 + rnd(k + 7) * 6, k % 3 ? "#7f915755" : "#adb57a44");
    for (const g of L.ground) if (g.under) groundPatch(c, g, L); // ground that water may lie over (Marina City)
    if (nearWater(i, j, reg)) waterLayer(c, i, j);
    for (const p of BRIDGES) if (p.box.x0 < (i + 1) * B + 260 && p.box.x1 > i * B - 260 && p.box.y0 < (j + 1) * B + 260 && p.box.y1 > j * B - 260) bridgeUnder(c, p, i, j); // shadows reach past the deck
    for (const p of W.PIERS) pier(c, p, i, j);
    for (const g of L.ground) if (!g.under) groundPatch(c, g, L);
    if (reg === "airport") runway(c, i, j);
    roads(c, i, j, urb, reg);
    polyRoads(c, i, j, urb, reg);
    roundaboutIslands(c, i, j);
    for (const s of L.ramps) ramp(c, s);
    for (const b of L.buildings) shadowOf(c, b);
    L.buildings.forEach((b, n) => building(c, b, L, n));
    L.props.slice().sort((a, b) => a.y - b.y).forEach(p => prop(c, p));
    if (tiles.size >= 140) tiles.delete(tiles.keys().next().value);
    tiles.set(key, cv);
    return cv;
  }

  // ---------------------------------------------------------------- vehicles
  function car(c, v, t = 0) {
    const M = D.vehicles[v.model] || D.vehicles.meridian;
    const L = M.len, H = M.wid, hl = L / 2, hh = H / 2, z = v.z || 0;
    c.save();
    c.translate(v.x, v.y);
    c.save();
    c.translate(3 + z * .5, 4 + z * .5);
    c.rotate(v.a);
    rect(c, -hl + 1, -hh + 1, L, H, "#26282544");
    c.restore();
    c.rotate(v.a);
    if (z) c.scale(1 + z / 240, 1 + z / 240);
    const dead = v.dead, hp = v.hp / (v.maxHp || M.hp);
    const col = dead ? "#3b3633" : v.color || "#db7053";
    const col2 = dead ? "#2e2a28" : v.color2 || shade(col, -.28);
    const dark = shade(col, -.35), glass = dead ? "#2a2a2a" : "#3c5458", glassHi = dead ? "#333" : "#88b1ae";
    if (M.bike) {
      rect(c, -hl, -1.5, L, 3, "#2a2c2b");
      ellipse(c, hl - 3, 0, 3, 2, "#303533"); ellipse(c, -hl + 3, 0, 3, 2, "#303533");
      poly(c, [[-6, -3], [6, -3.5], [8, 0], [6, 3.5], [-6, 3]], col);
      rect(c, hl - 4, -3, 2, 6, "#888");
      if (v.driver) { ellipse(c, -1, 0, 4, 5, v.riderTop || "#3a3f44"); ellipse(c, 1, 0, 3, 3, v.helmet || "#1f2226"); }
      if (!dead) rect(c, hl - 1, -1, 2, 2, "#ffedac");
      c.restore();
      return;
    }
    // tires
    const tw = Math.min(7, L * .2);
    for (const x of [-hl + 4, hl - 4 - tw]) { rect(c, x, -hh - 1, tw, 3, "#232625"); rect(c, x, hh - 2, tw, 3, "#232625"); }
    const style = M.style;
    if (style === "truck" || style === "bus" || style === "van" || style === "medic") {
      const cab = style === "bus" ? 0 : style === "truck" ? 14 : 12;
      rect(c, -hl, -hh, L, H, "#3b403c");
      if (style === "bus") {
        rect(c, -hl + 1, -hh + 1, L - 2, H - 2, col);
        for (let x = -hl + 6; x < hl - 8; x += 8) { rect(c, x, -hh + 1, 6, 2, glass); rect(c, x, hh - 3, 6, 2, glass); }
        rect(c, hl - 5, -hh + 2, 3, H - 4, glass);
        rect(c, -hl + 10, -4, 20, 8, shade(col, -.15)); rect(c, 4, -3, 14, 6, "#a7aea9");
      } else {
        rect(c, hl - cab, -hh + 1, cab - 1, H - 2, style === "truck" ? col : col);
        rect(c, hl - 6, -hh + 2, 4, H - 4, glass);
        rect(c, hl - 5, -hh + 3, 2, 3, glassHi);
        const boxCol = style === "medic" ? "#eeece4" : style === "truck" ? (v.color2 || "#d9d6cb") : col;
        rect(c, -hl + 1, -hh + 1, L - cab - 2, H - 2, boxCol);
        rect(c, -hl + 1, -hh + 1, L - cab - 2, 2, shade(boxCol, .2));
        for (let x = -hl + 6; x < hl - cab - 4; x += 8) rect(c, x, -hh + 3, 1, H - 6, shade(boxCol, -.12));
        if (style === "medic") { rect(c, -hl + 1, -1.5, L - cab - 2, 3, "#c9493a"); rect(c, -6, -5, 3, 10, "#c9493a"); rect(c, -9.5, -1.5, 10, 3, "#c9493a"); lightbar(c, hl - cab - 4, v, t, "#e04a3a", "#e04a3a"); }
      }
      if (!dead) { rect(c, hl - 1, -hh + 2, 2, 3, "#ffedac"); rect(c, hl - 1, hh - 5, 2, 3, "#ffedac"); }
      rect(c, -hl, -hh + 2, 2, 3, v.braking ? "#ff5a45" : "#ad5147"); rect(c, -hl, hh - 5, 2, 3, v.braking ? "#ff5a45" : "#ad5147");
    } else {
      const low = style === "super" || style === "hyper" || style === "sports";
      const shape = style === "buggy"
        ? [[-hl + 2, -hh + 3], [hl - 4, -hh + 2], [hl, -hh + 5], [hl, hh - 5], [hl - 4, hh - 2], [-hl + 2, hh - 3]]
        : low ? [[-hl, -hh + 2], [-hl + 3, -hh], [hl - 8, -hh], [hl, -hh + 4], [hl, hh - 4], [hl - 8, hh], [-hl + 3, hh], [-hl, hh - 2]]
          : [[-hl, -hh + 3], [-hl + 3, -hh], [hl - 6, -hh], [hl, -hh + 3], [hl + 1, hh - 3], [hl - 6, hh], [-hl + 3, hh], [-hl, hh - 3]];
      poly(c, shape, "#3d423e");
      c.save(); c.scale(.94, .88);
      poly(c, shape, col);
      c.restore();
      // livery under glass
      livery(c, v, L, H, col2);
      if (style === "taxi") { rect(c, -hl + 2, -hh + 1, L - 4, 2, "#2a2a2a"); for (let x = -hl + 2; x < hl - 2; x += 4) rect(c, x, -hh + 1, 2, 2, "#f4efe1"); }
      if (style === "police") { rect(c, -hl + 2, -hh + 1, L - 4, H - 2, "#f2f0ea"); rect(c, -4, -hh + 1, 12, H - 2, "#1f2a3a"); rect(c, hl - 7, -hh + 1, 6, H - 2, "#1f2a3a"); rect(c, -hl + 2, -hh + 1, 5, H - 2, "#1f2a3a"); }
      const ws = low ? 3 : 4; // windshield
      const roofX = low ? -6 : -8, roofW = low ? 10 : 13;
      poly(c, [[roofX + roofW, -hh + 3], [roofX + roofW + ws + 3, -hh + 4], [roofX + roofW + ws + 4, hh - 4], [roofX + roofW, hh - 3]], glass);
      poly(c, [[roofX + roofW + 1, -hh + 4], [roofX + roofW + ws + 2, -hh + 5], [roofX + roofW + ws + 2, -1], [roofX + roofW + 1, -1]], glassHi);
      if (style === "pickup") {
        rect(c, roofX - 3, -hh + 3, roofW + 3, H - 6, col);
        rect(c, roofX - 3, -hh + 3, 2, H - 6, glass);
        rect(c, -hl + 2, -hh + 3, roofX - 4 + hl, H - 6, shade(col, -.35));
        rect(c, -hl + 3, -hh + 4, roofX - 6 + hl, H - 8, "#4a4a44");
      } else if (style === "buggy") {
        rect(c, -6, -hh + 3, 14, H - 6, "#2a2c2b");
        line(c, -6, -hh + 3, 8, hh - 3, "#c9c9c0", 1.5); line(c, -6, hh - 3, 8, -hh + 3, "#c9c9c0", 1.5);
        ellipse(c, 0, 0, 3, 3, v.riderTop || "#3a3f44");
      } else {
        rect(c, roofX - 3, -hh + 3, 3, H - 6, glass); // rear window
        rect(c, roofX, -hh + 3, roofW, H - 6, style === "police" ? "#f2f0ea" : shade(col, .06));
        rect(c, roofX + 1, -hh + 4, roofW - 4, 1, "#ffffff40");
        if (style === "suv") { rect(c, roofX + 1, -hh + 4, roofW - 2, 1, "#4f5951"); rect(c, roofX + 1, hh - 5, roofW - 2, 1, "#4f5951"); }
        if (style === "taxi") { rect(c, roofX + 3, -3, 6, 6, "#f2c94c"); rect(c, roofX + 4, -2, 4, 4, "#2a2a2a"); }
        if (style === "police") lightbar(c, roofX + roofW / 2 - 1, v, t, "#e04a3a", "#3a7be0");
        if (v.livery === "checker") for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) rect(c, roofX + 1 + a * 3.5, -hh + 4 + b * (H - 8) / 3, 3.5, (H - 8) / 3, (a + b) % 2 ? "#1b1c1f" : "#f4f1e6");
        if (v.livery === "number") { ellipse(c, roofX + roofW / 2, 0, 4.5, 4.5, "#f4f1e6"); label(c, String(v.num || 7), roofX + roofW / 2, 3, 7, "#1b1c1f"); }
      }
      if (style === "muscle") { rect(c, roofX + roofW + ws + 6, -2, 7, 4, dark); }
      if (style === "super" || style === "hyper") { rect(c, -hl + 1, -hh + 2, 3, H - 4, dark); rect(c, -hl + 1, -hh + 1, 2, H - 2, "#2a2c2b"); }
      if (!dead) { rect(c, hl - 3, -hh + 2, 2, 3, "#ffedac"); rect(c, hl - 3, hh - 5, 2, 3, "#ffedac"); }
      if (v.fbi && !dead && v.siren) { const on = Math.sin(t * 18) > 0; rect(c, hl - 2, -3, 2, 2.5, on ? "#ff5040" : "#4a90ff"); rect(c, hl - 2, .5, 2, 2.5, on ? "#4a90ff" : "#ff5040"); rect(c, roofX + roofW - 2, -2, 2, 4, on ? "#ff5040aa" : "#4a90ffaa"); } // hidden grille and dash lights
      rect(c, -hl + 1, -hh + 2, 2, 3, v.braking ? "#ff5a45" : "#ad5147"); rect(c, -hl + 1, hh - 5, 2, 3, v.braking ? "#ff5a45" : "#ad5147");
    }
    if (!dead && hp < .55) { for (let k = 0; k < 5; k++) ellipse(c, -hl + 4 + W.hash(k, v.seed || 1, 3) * (L - 8), -hh + 3 + W.hash(k, v.seed || 1, 4) * (H - 6), 2.5, 1.5, "#2a2a2a55"); }
    if (dead) for (let k = 0; k < 6; k++) ellipse(c, -hl + 4 + W.hash(k, 9, 3) * (L - 8), -hh + 3 + W.hash(k, 9, 4) * (H - 6), 3, 2, "#1a1918");
    c.restore();
  }
  function lightbar(c, x, v, t, a, b) {
    rect(c, x - 1, -6, 4, 12, "#2a2a2a");
    const on = v.siren ? Math.sin(t * 18) > 0 : null;
    rect(c, x, -5, 2, 5, on === null ? "#7a2a2a" : on ? "#ff5040" : "#5a2a2a");
    rect(c, x, 0, 2, 5, on === null ? "#2a3a6a" : !on ? b === a ? "#ff5040" : "#4a90ff" : "#2a3a5a");
  }
  function livery(c, v, L, H, col2) {
    const hl = L / 2, hh = H / 2;
    switch (v.livery) {
      case "stripes": rect(c, -hl + 1, -3, L - 2, 2, col2); rect(c, -hl + 1, 1, L - 2, 2, col2); break;
      case "twotone": rect(c, -hl + 1, -hh + 2, L * .45, H - 4, col2); break;
      case "flames": for (let k = 0; k < 3; k++) { const y = -hh + 3 + k * (H - 6) / 2.5; poly(c, [[hl - 2, y], [hl - 12, y - 2], [hl - 9, y + 1], [hl - 18, y + 1.5], [hl - 8, y + 3], [hl - 2, y + 2.5]], k % 2 ? "#f2c94c" : "#e06a2a"); } break;
    }
  }
  function heli(c, h, t) {
    const z = h.z || 120;
    c.save();
    c.translate(h.x + z * .5, h.y + z * .6);
    c.rotate(h.a);
    ellipse(c, 0, 0, 22, 10, "#1e201f44");
    rect(c, -34, -2, 24, 4, "#1e201f44");
    c.restore();
    c.save();
    c.translate(h.x, h.y);
    c.rotate(h.a);
    rect(c, -36, -2, 26, 4, "#2a3a5a");
    rect(c, -40, -7, 6, 14, "#2a3a5a");
    ellipse(c, 0, 0, 18, 9, "#f2f0ea");
    ellipse(c, 6, 0, 10, 7, "#1f2a3a");
    ellipse(c, 9, -2, 5, 3, "#88b1ae");
    rect(c, -12, -9, 18, 2, "#2a2a2a"); rect(c, -12, 7, 18, 2, "#2a2a2a");
    c.rotate(t * 30);
    c.globalAlpha = .55;
    rect(c, -32, -1.5, 64, 3, "#2a2a2a");
    rect(c, -1.5, -32, 3, 64, "#2a2a2a");
    c.globalAlpha = 1;
    c.restore();
  }

  // ---------------------------------------------------------------- people
  const item = id => D.clothesById[id] || {};
  function person(c, p, t = 0) {
    const look = p.look || D.defaultLook;
    c.save();
    c.translate(p.x, p.y);
    if (p.dead) {
      c.rotate(p.a || 0);
      ellipse(c, 0, 0, 9, 5, ((p.cop && !p.fbi) ? "#2c3e5c" : item(look.top).color) || "#777");
      ellipse(c, 8, 0, 3.4, 3.4, look.skin);
      rect(c, -12, -4, 6, 3, (p.cop && !p.fbi) ? "#1f2a3a" : item(look.pants).color || "#3f5675");
      rect(c, -12, 1, 6, 3, (p.cop && !p.fbi) ? "#1f2a3a" : item(look.pants).color || "#3f5675");
      c.restore();
      return;
    }
    ellipse(c, 2, 3, 6.5, 3.5, "#35453b55");
    c.rotate(p.a || 0);
    const top = (p.cop && !p.fbi) ? { color: "#2c3e5c", style: "tee" } : item(look.top);
    const pants = (p.cop && !p.fbi) ? { color: "#1f2a3a", style: "long" } : item(look.pants);
    const shoes = item(look.shoes);
    const step = p.moving ? Math.sin(t * (p.running ? 18 : 13) + (p.phase || 0)) * (p.running ? 3.2 : 2.3) : 0;
    const legCol = pants.style === "shorts" ? look.skin : pants.color || "#3f5675";
    rect(c, -3 + step, -4, 5, 3, legCol);
    rect(c, -3 - step, 1, 5, 3, legCol);
    if (pants.style === "shorts") { rect(c, -3 + step * .4, -4, 3, 3, pants.color); rect(c, -3 - step * .4, 1, 3, 3, pants.color); }
    rect(c, 2 + step, -4, 2, 3, shoes.color || "#e9e6dc");
    rect(c, 2 - step, 1, 2, 3, shoes.color || "#e9e6dc");
    const ex = item(look.extra);
    if (ex.style === "backpack") { rect(c, -7.5, -4, 4, 8, ex.color); rect(c, -7.5, -4, 4, 1, shade(ex.color, .2)); }
    const tc = top.color || "#df9663";
    ellipse(c, 0, 0, 4.6, 6.3, tc);
    if (top.style === "hawaiian") for (let k = 0; k < 5; k++) ellipse(c, -2 + (k % 3) * 2, -4 + k * 2, .9, .9, top.color2);
    if (top.style === "flannel") for (let k = -4; k < 5; k += 2) rect(c, -4, k, 8, 1, top.color2 + "aa");
    if (top.style === "suit") { poly(c, [[3.5, -1.8], [1, 0], [3.5, 1.8]], top.color2); rect(c, 2.6, -.4, 1.4, .8, "#9a2b2b"); }
    if (top.style === "track") { rect(c, -4, -.6, 8.5, 1.2, top.color2); }
    if (top.style === "jacket") rect(c, 2.5, -2, 1.5, 4, shade(tc, -.3));
    if (top.style === "hoodie") ellipse(c, -3, 0, 2.4, 3.6, shade(tc, -.15));
    if (p.cop) { rect(c, 1, -3.5, 2, 2, "#e3c15a"); }
    const arm = top.style === "tank" ? look.skin : top.color ? shade(tc, -.08) : "#c99b78";
    const hold = p.weapon && p.weapon !== "fist";
    if (hold) {
      ellipse(c, 4, 3, 3.6, 2, arm);
      ellipse(c, 2, -4.5, 3, 2, arm);
      const gl = { pistol: 7, smg: 9, shotgun: 12, rifle: 13, rpg: 15, grenade: 4 }[p.weapon] || 7;
      rect(c, 5, 1.6, gl, 2.4, p.weapon === "rpg" ? "#4a5a3a" : "#26282a");
      if (p.weapon === "rpg") ellipse(c, 5 + gl, 2.8, 2, 2, "#6a7a4a");
      ellipse(c, 6, 2.6, 1.4, 1.4, look.skin);
    } else {
      const sw = p.moving ? Math.sin(t * 13 + (p.phase || 0)) * 1.8 : 0;
      ellipse(c, 1 - sw, -5.2, 2.8, 2.1, arm);
      ellipse(c, 1 + sw, 5.2, 2.8, 2.1, arm);
      if (p.punch > 0) ellipse(c, 6, 3, 2, 2, look.skin);
    }
    if (ex.style === "scarf") { rect(c, -2, -3.5, 3, 7, ex.color); rect(c, -6, 2, 5, 2, ex.color); }
    if (ex.style === "chain") { c.strokeStyle = ex.color; c.lineWidth = 1; c.beginPath(); c.arc(1.6, 0, 3.2, -1.1, 1.1); c.stroke(); }
    if (ex.style === "watch") rect(c, 0, 6, 1.6, 1.6, ex.color);
    // head
    ellipse(c, .8, 0, 3.6, 3.5, look.skin);
    const hat = (p.cop && !p.fbi) ? { style: "cap", color: "#1f2a3a" } : item(look.hat);
    if (!hat.style || hat.style === "bandana") ellipse(c, -.4, 0, 3.2, 3.1, look.hair || "#3a2c22");
    switch (hat.style) {
      case "cap": ellipse(c, 0, 0, 3.4, 3.4, hat.color); rect(c, 2.6, -2.2, 2.6, 4.4, shade(hat.color, .15)); break;
      case "beanie": ellipse(c, -.2, 0, 3.7, 3.6, hat.color); for (let k = -2; k <= 2; k += 2) rect(c, -3, k, 6, .7, shade(hat.color, -.2)); break;
      case "bucket": ellipse(c, 0, 0, 5.2, 5.2, shade(hat.color, -.1)); ellipse(c, 0, 0, 3.4, 3.4, hat.color); break;
      case "cowboy": ellipse(c, 0, 0, 7, 5.6, shade(hat.color, -.15)); ellipse(c, 0, 0, 3.4, 2.8, hat.color); rect(c, -.5, -2.8, 1, 5.6, shade(hat.color, -.35)); break;
      case "fedora": ellipse(c, 0, 0, 5.4, 5, hat.color); ellipse(c, 0, 0, 3.6, 3.3, shade(hat.color, .12)); c.strokeStyle = "#7a2a2a"; c.lineWidth = .8; c.beginPath(); c.arc(0, 0, 3.6, 0, Math.PI * 2); c.stroke(); break;
      case "beret": ellipse(c, -.6, .6, 3.8, 3.6, hat.color); break;
      case "bandana": ellipse(c, -.5, 0, 3.4, 3.3, hat.color); rect(c, -5, -.8, 2, 1.6, hat.color); break;
    }
    const gl = item(look.glasses);
    if (gl.style === "shades" || gl.style === "visor") rect(c, 2.8, -2.6, 1.5, 5.2, gl.color);
    if (gl.style === "aviators") { rect(c, 3, -2.6, 1.3, 2.2, "#3a3a2a"); rect(c, 3, .4, 1.3, 2.2, "#3a3a2a"); rect(c, 2.6, -2.8, .6, 5.6, gl.color); }
    if (gl.style === "round") { ellipse(c, 3.4, -1.4, .9, 1.2, gl.color); ellipse(c, 3.4, 1.4, .9, 1.2, gl.color); }
    c.restore();
  }
  // front-view paper doll for the clothes shop preview
  function doll(c, look, w, h) {
    c.clearRect(0, 0, w, h);
    const s = Math.min(w / 60, h / 120), cx = w / 2;
    c.save();
    c.translate(cx, h * .06);
    c.scale(s, s);
    const top = item(look.top), pants = item(look.pants), shoes = item(look.shoes), hat = item(look.hat), gl = item(look.glasses), ex = item(look.extra);
    ellipse(c, 0, 112, 20, 4, "#00000033");
    const legC = pants.style === "shorts" ? look.skin : pants.color;
    rect(c, -11, 62, 9, 44, legC); rect(c, 2, 62, 9, 44, legC);
    if (pants.style === "shorts") { rect(c, -12, 60, 10, 20, pants.color); rect(c, 2, 60, 10, 20, pants.color); }
    else { rect(c, -12, 58, 24, 8, pants.color); }
    const sh = shoes.color || "#ddd";
    rect(c, -13, 104, 12, 6, sh); rect(c, 1, 104, 12, 6, sh);
    if (shoes.style === "boot") { rect(c, -13, 96, 11, 10, sh); rect(c, 2, 96, 11, 10, sh); }
    if (shoes.style === "sandal") { rect(c, -13, 104, 12, 6, look.skin); rect(c, 1, 104, 12, 6, look.skin); rect(c, -13, 108, 12, 2, sh); rect(c, 1, 108, 12, 2, sh); }
    if (ex.style === "backpack") { rect(c, -18, 26, 4, 22, ex.color); rect(c, 14, 26, 4, 22, ex.color); }
    const tc = top.color;
    const armC = top.style === "tank" ? look.skin : shade(tc, -.06);
    rect(c, -22, 26, 8, 30, armC); rect(c, 14, 26, 8, 30, armC);
    if (top.style === "tee" || top.style === "hawaiian") { rect(c, -22, 40, 8, 16, look.skin); rect(c, 14, 40, 8, 16, look.skin); }
    ellipse(c, -18, 58, 4, 4, look.skin); ellipse(c, 18, 58, 4, 4, look.skin);
    rect(c, -15, 24, 30, 38, tc);
    if (top.style === "tank") { rect(c, -15, 24, 6, 6, look.skin); rect(c, 9, 24, 6, 6, look.skin); }
    if (top.style === "hawaiian") for (let k = 0; k < 10; k++) ellipse(c, -11 + (k % 4) * 7, 29 + Math.floor(k / 4) * 10 + (k % 2) * 3, 2, 2, top.color2);
    if (top.style === "flannel") { for (let k = 26; k < 60; k += 6) rect(c, -15, k, 30, 2, top.color2 + "99"); for (let k = -13; k < 14; k += 6) rect(c, k, 24, 2, 38, top.color2 + "66"); }
    if (top.style === "suit") { poly(c, [[-6, 24], [0, 40], [6, 24]], top.color2); rect(c, -1.5, 26, 3, 14, "#9a2b2b"); poly(c, [[-15, 24], [-5, 24], [-1, 44], [-15, 30]], shade(tc, -.12)); poly(c, [[15, 24], [5, 24], [1, 44], [15, 30]], shade(tc, -.12)); }
    if (top.style === "jacket") { rect(c, -2, 24, 4, 38, shade(tc, -.25)); rect(c, -15, 24, 5, 38, shade(tc, -.1)); rect(c, 10, 24, 5, 38, shade(tc, -.1)); rect(c, -3, 25, 6, 12, "#ecebe4"); }
    if (top.style === "hoodie") { ellipse(c, 0, 25, 11, 5, shade(tc, -.15)); rect(c, -8, 44, 16, 8, shade(tc, -.1)); }
    if (top.style === "track") { rect(c, -1, 24, 2, 38, top.color2); rect(c, -22, 26, 2, 30, top.color2); rect(c, 20, 26, 2, 30, top.color2); }
    rect(c, -5, 18, 10, 8, look.skin);
    ellipse(c, 0, 10, 10, 12, look.skin);
    if (!hat.style || hat.style === "beret") { ellipse(c, 0, 2, 11, 7, look.hair); rect(c, -10, 2, 4, 10, look.hair); rect(c, 6, 2, 4, 10, look.hair); }
    rect(c, -5, 8, 3, 2, "#2a2a2a"); rect(c, 2, 8, 3, 2, "#2a2a2a");
    rect(c, -3, 16, 6, 1.5, "#8a4a3a");
    switch (hat.style) {
      case "cap": ellipse(c, 0, 1, 11, 7, hat.color); rect(c, -11, 2, 22, 4, hat.color); rect(c, -4, 4, 16, 3, shade(hat.color, .15)); break;
      case "beanie": rect(c, -11, -4, 22, 10, hat.color); ellipse(c, 0, -4, 11, 5, hat.color); rect(c, -11, 3, 22, 3, shade(hat.color, -.2)); break;
      case "bucket": rect(c, -10, -4, 20, 8, hat.color); rect(c, -15, 3, 30, 3, shade(hat.color, -.1)); break;
      case "cowboy": rect(c, -9, -8, 18, 12, hat.color); rect(c, -20, 2, 40, 3, shade(hat.color, -.15)); rect(c, -9, 0, 18, 2, shade(hat.color, -.35)); break;
      case "fedora": rect(c, -10, -6, 20, 10, hat.color); rect(c, -15, 3, 30, 3, hat.color); rect(c, -10, 0, 20, 2, "#7a2a2a"); break;
      case "beret": ellipse(c, 3, -1, 12, 5, hat.color); break;
      case "bandana": ellipse(c, 0, 0, 11, 6, hat.color); rect(c, -11, 0, 22, 4, hat.color); rect(c, 9, 2, 6, 3, hat.color); break;
    }
    if (gl.style === "shades" || gl.style === "visor") rect(c, -9, 6, 18, 5, gl.color);
    if (gl.style === "aviators") { rect(c, -9, 6, 8, 5, "#3a3a2a"); rect(c, 1, 6, 8, 5, "#3a3a2a"); rect(c, -9, 6, 18, 1, gl.color); }
    if (gl.style === "round") { c.strokeStyle = gl.color; c.lineWidth = 1.5; c.beginPath(); c.arc(-4.5, 9, 3.5, 0, 7); c.stroke(); c.beginPath(); c.arc(4.5, 9, 3.5, 0, 7); c.stroke(); }
    if (ex.style === "scarf") { rect(c, -8, 18, 16, 6, ex.color); rect(c, 3, 22, 5, 14, ex.color); }
    if (ex.style === "chain") { c.strokeStyle = ex.color; c.lineWidth = 2; c.beginPath(); c.arc(0, 22, 8, .3, Math.PI - .3); c.stroke(); }
    if (ex.style === "watch") rect(c, -21, 52, 6, 3, ex.color);
    c.restore();
  }

  // ---------------------------------------------------------------- pickups & icons
  function pickup(c, p, t) {
    const bob = Math.sin(t * 3 + p.x) * 1.5, x = p.x, y = p.y + bob;
    ellipse(c, p.x, p.y + 7, 7, 2.5, "#00000033");
    switch (p.kind) {
      case "health": rect(c, x - 6, y - 6, 12, 12, "#f4f1e6"); rect(c, x - 1.5, y - 4.5, 3, 9, "#d0493d"); rect(c, x - 4.5, y - 1.5, 9, 3, "#d0493d"); break;
      case "armor": poly(c, [[x - 6, y - 6], [x + 6, y - 6], [x + 7, y + 3], [x, y + 7], [x - 7, y + 3]], "#3a6fb0"); rect(c, x - 3, y - 3, 6, 2, "#9cc0e6"); break;
      case "cash": rect(c, x - 7, y - 4, 14, 8, "#5f9a55"); rect(c, x - 6, y - 3, 12, 6, "#8cc47a"); label(c, "$", x, y + 3, 8, "#2f5a2a"); break;
      case "package": rect(c, x - 6, y - 6, 12, 12, "#b8864e"); rect(c, x - 6, y - 1, 12, 2, "#e8c35a"); rect(c, x - 1, y - 6, 2, 12, "#e8c35a"); ellipse(c, x, y, 12 + Math.sin(t * 5) * 2, 12 + Math.sin(t * 5) * 2, "#ffe08a22"); break;
      default: ellipse(c, x, y, 8, 8, "#e0b13e"); ellipse(c, x, y, 6.5, 6.5, "#f6d77a"); weaponIcon(c, p.kind, x, y, .55); break;
    }
  }
  function weaponIcon(c, w, x, y, s = 1) {
    c.save(); c.translate(x, y); c.scale(s, s);
    const k = "#26282a";
    switch (w) {
      case "fist": ellipse(c, 0, 0, 7, 6, "#c99b78"); for (let n = 0; n < 4; n++) rect(c, -6 + n * 3.2, -7, 2.6, 4, "#b8876a"); break;
      case "pistol": rect(c, -8, -4, 15, 5, k); rect(c, -7, 0, 5, 8, k); break;
      case "smg": rect(c, -10, -4, 20, 5, k); rect(c, -4, 0, 4, 9, k); rect(c, 2, 0, 3, 6, k); rect(c, -14, -3, 4, 3, k); break;
      case "shotgun": rect(c, -14, -3, 26, 4, k); rect(c, -16, -2, 6, 7, "#6b4a2e"); rect(c, 0, 1, 8, 3, "#6b4a2e"); break;
      case "rifle": rect(c, -14, -3, 28, 4, k); rect(c, -16, -2, 6, 7, k); rect(c, -2, 1, 4, 8, k); rect(c, 4, -6, 6, 3, k); break;
      case "rpg": rect(c, -15, -3, 28, 6, "#4a5a3a"); poly(c, [[13, -5], [19, 0], [13, 5]], "#6a7a4a"); rect(c, -4, 3, 3, 6, k); break;
      case "grenade": ellipse(c, 0, 1, 6, 7, "#4a5a3a"); rect(c, -2, -8, 4, 4, k); rect(c, 2, -8, 4, 2, k); break;
    }
    c.restore();
  }

  return { rect, poly, ellipse, line, label, shade, tile, cached: (i, j) => tiles.get(i + "," + j), car, heli, person, doll, pickup, weaponIcon, plane, GK };
})();
