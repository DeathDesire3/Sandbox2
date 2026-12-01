"use strict";

const Scene = (() => {
  const W = World,
    G = Game,
    A = Art,
    canvas = document.querySelector("#world"),
    c = canvas.getContext("2d", {
      alpha: false
    });
  const radar = document.querySelector("#radar"),
    rc = radar.getContext("2d");
  let left = 0,
    top = 0,
    scale = 1,
    atlasBase = null;
  const pointToWorld = (x, y) => ({
    x: left + x / scale,
    y: top + y / scale
  });
  function marker(ctx, v, time) {
    if (v.id === "motel") return;
    const x = v.x,
      y = v.y,
      trial = !!v.route;
    ctx.save();
    ctx.translate(x, y);
    if (trial) {
      ctx.fillStyle = "#fac07736";
      ctx.beginPath();
      ctx.ellipse(0, 0, 26, 19, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#ffe0a2";
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 3]);
      ctx.lineDashOffset = -time * 10;
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (v.id !== "motel") {
      ctx.strokeStyle = v.color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(0, 0, 14, 8, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    const yy = -16 + Math.sin(time * 2) * 1.2;
    A.poly(ctx, [[-7, yy - 8], [7, yy - 8], [7, yy + 3], [0, yy + 9], [-7, yy + 3]], "#394a3f");
    if (trial) {
      A.line(ctx, -3, yy - 5, -3, yy + 4, "#ffe5b0");
      for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) A.rect(ctx, -2 + i * 2, yy - 5 + j * 2, 2, 2, (i + j) % 2 ? "#b47754" : "#f2dfba");
    } else A.label(ctx, {
      motel: "M",
      threads: "T",
      paint: "P",
      cars: "V",
      range: "◎",
      clinic: "+",
      dispatch: "D",
      station: "F",
      sawmill: "S",
      foundry: "Y",
      stadium: "S",
      drivein: "★",
      gardens: "G"
    }[v.id], 0, yy + 2, 9, v.color);
    ctx.restore();
  }
  function arrow(ctx, x, y, a, color, s = 1) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a);
    ctx.scale(s, s);
    A.poly(ctx, [[-6, -5], [8, 0], [-6, 5], [-3, 0]], "#25392e");
    A.poly(ctx, [[-4, -3], [5, 0], [-4, 3], [-2, 0]], color);
    ctx.restore();
  }
  function draw() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    scale = w < 660 ? 1.12 : 1.48;
    const cw = Math.max(1, Math.round(w / scale)),
      ch = Math.max(1, Math.round(h / scale));
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }
    left = Math.round(W.clamp(G.camera.x - cw / 2, 0, Math.max(0, W.width - cw)));
    top = Math.round(W.clamp(G.camera.y - ch / 2, 0, Math.max(0, W.height - ch)));
    c.imageSmoothingEnabled = false;
    c.save();
    c.translate(-left, -top);
    W.eachNear(left + cw / 2, top + ch / 2, cw / 2 + 1, ch / 2 + 1, t => {
      c.drawImage(A.tile(t), t.i * W.B, t.j * W.B);
      for (const v of t.cars) if (v.id !== G.car.id && !G.spent.has(v.id)) A.car(c, v);
    });
    const inView = v => v.x > left - 40 && v.x < left + cw + 40 && v.y > top - 40 && v.y < top + ch + 40;
    G.people.filter(inView).forEach(v => A.person(c, v, false, G.elapsed));
    G.traffic.filter(inView).forEach(v => A.car(c, v));
    A.car(c, G.car);
    if (G.police) {
      A.car(c, G.police);
      A.rect(c, G.police.x - 3, G.police.y - 3, 6, 3, Math.sin(G.elapsed * 16) > 0 ? "#d67861" : "#78b6ca");
    }
    if (G.race?.phase === "run") {
      c.save();
      c.globalAlpha = .7;
      A.car(c, G.race.pace);
      c.restore();
    }
    W.places.filter(inView).forEach(v => marker(c, v, G.elapsed));
    if (!G.riding) A.person(c, G.p, true, G.elapsed);else A.poly(c, [[G.p.x - 3, G.p.y - 17], [G.p.x + 3, G.p.y - 17], [G.p.x, G.p.y - 13]], "#fff0bf");
    G.effects.forEach(e => A.line(c, e.x + Math.cos(e.a) * 8, e.y + Math.sin(e.a) * 8, e.x + Math.cos(e.a) * e.length, e.y + Math.sin(e.a) * e.length, "#f9dc97", 2));
    const dest = G.race?.venue.route[G.race.gate] || G.way;
    if (dest) {
      c.strokeStyle = "#fada8b";
      c.lineWidth = 3;
      c.setLineDash([6, 5]);
      c.beginPath();
      c.arc(dest.x, dest.y, 29, 0, Math.PI * 2);
      c.stroke();
      c.setLineDash([]);
      const dx = dest.x - G.p.x,
        dy = dest.y - G.p.y,
        a = Math.atan2(dy, dx);
      if (Math.hypot(dx, dy) > 43) arrow(c, G.p.x + Math.cos(a) * 32, G.p.y + Math.sin(a) * 32, a, "#ffce77", 1.45);
    }
    c.restore();
  }
  const mapColors = {
    city: "#828774",
    forest: "#687e5e",
    desert: "#b99b6f"
  };
  function baseMap() {
    if (atlasBase) return atlasBase;
    const b = 6,
      buf = document.createElement("canvas");
    buf.width = W.cols * b;
    buf.height = W.rows * b;
    const z = buf.getContext("2d");
    for (let j = 0; j < W.rows; j++) for (let i = 0; i < W.cols; i++) {
      const x = i * b,
        y = j * b;
      A.rect(z, x, y, b, b, mapColors[W.biome(i, j)]);
      if (W.vroad(i, j)) A.rect(z, x, y, i % 6 === 0 ? 1 : .45, b, "#d6cfb3");
      if (W.hroad(i, j)) A.rect(z, x, y, b, j % 6 === 0 ? 1 : .45, "#d6cfb3");
    }
    atlasBase = buf;
    return buf;
  }
  function map(ctx, w, h, cx, cy, units, mini, sel) {
    const x0 = cx - w * units / 2,
      y0 = cy - h * units / 2;
    const sx = x => (x - x0) / units,
      sy = y => (y - y0) / units;
    ctx.fillStyle = "#344c45";
    ctx.fillRect(0, 0, w, h);
    if (units < 22) {
      W.eachNear(cx, cy, w * units / 2 + W.B, h * units / 2 + W.B, t => {
        const x = t.i * W.B,
          y = t.j * W.B,
          b = W.B / units;
        ctx.fillStyle = mapColors[t.zone];
        ctx.fillRect(sx(x), sy(y), b + 1, b + 1);
        if (t.zone === "city") {
          ctx.fillStyle = "#687567";
          for (const v of t.buildings) ctx.fillRect(sx(x + v.x), sy(y + v.y), v.w / units, v.h / units);
        }
        ctx.fillStyle = "#d4cbae";
        if (W.hroad(t.i, t.j)) ctx.fillRect(sx(x), sy(y), b, Math.max(1, 42 / units));
        if (W.vroad(t.i, t.j)) ctx.fillRect(sx(x), sy(y), Math.max(1, 42 / units), b);
      });
    } else {
      const base = baseMap();
      ctx.drawImage(base, sx(0), sy(0), W.width / units, W.height / units);
    }
    const dest = G.race?.venue.route[G.race.gate] || G.way;
    if (dest) {
      ctx.setLineDash([4, 4]);
      A.line(ctx, sx(G.p.x), sy(G.p.y), sx(dest.x), sy(dest.y), "#ffda88", 2);
      ctx.setLineDash([]);
    }
    for (const v of W.places) {
      if (!mini && v === sel) continue;
      const x = sx(v.x),
        y = sy(v.y),
        r = v.route ? 3.5 : 2.8;
      A.ellipse(ctx, x, y, r + 1, r + 1, "#384b40");
      A.ellipse(ctx, x, y, r, r, v.color);
    }
    if (!mini && units > 65) {
      for (const [name, i, j] of [["PINEWOOD FOREST", 22, 17], ["PALM CITY", 93, 65], ["REDROCK DESERT", 165, 128]]) {
        const x = sx(i * W.B),
          y = sy(j * W.B);
        ctx.font = "bold 10px monospace";
        const width = ctx.measureText(name).width;
        A.rect(ctx, x - width / 2 - 4, y - 10, width + 8, 13, "#364b3cbb");
        A.label(ctx, name, x, y, 10, "#efe5be");
      }
    }
    if (!mini && sel) {
      const x = sx(sel.x),
        y = sy(sel.y);
      A.ellipse(ctx, x, y, 7, 7, "#2d4036");
      A.ellipse(ctx, x, y, 4, 4, "#ffbe73");
      if (x > 0 && y > 0 && x < w && y < h) {
        const label = sel.name;
        ctx.font = "bold 11px monospace";
        const tw = ctx.measureText(label).width;
        const tx = W.clamp(x + 10, 3, Math.max(3, w - tw - 12)),
          ty = W.clamp(y - 12, 4, h - 22);
        A.rect(ctx, tx, ty, tw + 9, 16, "#29392feb");
        A.label(ctx, label, tx + 4, ty + 12, 11, "#ffe1a9", "left");
      }
    }
    if (mini && dest) {
      const x = W.clamp(sx(dest.x), 5, w - 5),
        y = W.clamp(sy(dest.y), 5, h - 5);
      A.ellipse(ctx, x, y, 3, 3, "#ffbf61");
    }
    arrow(ctx, sx(G.p.x), sy(G.p.y), G.p.a, "#fff7d2", mini ? 1.35 : 1.25);
  }
  function drawRadar() {
    const w = Math.max(1, radar.clientWidth),
      h = Math.max(1, radar.clientHeight);
    if (radar.width !== w || radar.height !== h) {
      radar.width = w;
      radar.height = h;
    }
    map(rc, w, h, G.p.x, G.p.y, 6.8, true, null);
  }
  return {
    draw,
    drawRadar,
    map,
    pointToWorld
  };
})();
