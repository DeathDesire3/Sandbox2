"use strict";

const Art = (() => {
  const tiles = new Map(),
    B = World.B;
  const rect = (c, x, y, w, h, color) => {
    c.fillStyle = color;
    c.fillRect(Math.round(x), Math.round(y), w, h);
  };
  function poly(c, pts, color) {
    c.fillStyle = color;
    c.beginPath();
    pts.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y));
    c.closePath();
    c.fill();
  }
  function ellipse(c, x, y, a, b, color) {
    c.fillStyle = color;
    c.beginPath();
    c.ellipse(x, y, a, b, 0, 0, Math.PI * 2);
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
  function label(c, s, x, y, size, color, align = "center") {
    c.font = "bold " + size + "px monospace";
    c.fillStyle = color;
    c.textAlign = align;
    c.fillText(s, x, y);
    c.textAlign = "left";
  }
  function tree(c, t) {
    const {
      x,
      y,
      s
    } = t;
    ellipse(c, x + 7, y + 6, s * .89, s * .39, "#37413650");
    if (t.t === "rock") {
      poly(c, [[x - s * .5, y + 1], [x - 3, y - 7], [x + 6, y - 6], [x + 10, y + 2], [x + 5, y + 5]], "#a98160");
      line(c, x - 4, y - 5, x + 5, y - 5, "#dfbf88", 2);
      return;
    }
    if (t.t === "cactus") {
      rect(c, x - 2, y - 14, 5, 17, "#526a47");
      rect(c, x - 7, y - 12, 3, 7, "#6b8150");
      rect(c, x - 5, y - 7, 6, 3, "#6b8150");
      rect(c, x + 2, y - 10, 5, 3, "#516f4c");
      rect(c, x + 5, y - 15, 3, 7, "#516f4c");
      return;
    }
    rect(c, x - 2, y - 10, 4, 14, "#705d42");
    if (t.t === "pine") {
      for (let k = 0; k < 3; k++) {
        const w = s * (1 - k * .21),
          base = y - k * 7;
        poly(c, [[x, base - s * 1.5], [x + w, base], [x + 2, base + 3], [x - w, base]], ["#395948", "#41664e", "#517953"][k]);
        poly(c, [[x, base - s * 1.5], [x - 2, base - 1], [x - w, base]], ["#537c54", "#668957", "#78985e"][k]);
      }
      return;
    }
    if (t.t === "round") {
      ellipse(c, x, y - 6, s, s * .87, "#4d6946");
      ellipse(c, x - 3, y - 10, s * .82, s * .68, "#739052");
      ellipse(c, x - 5, y - 13, s * .46, s * .36, "#97a961");
      return;
    }
    const cy = y - 13,
      scale = s / 12;
    for (let k = 0; k < 9; k++) {
      const a = k * .698 + .13 * Math.sin(x + k),
        dx = Math.cos(a) * scale,
        dy = Math.sin(a) * scale;
      const p = (l, w) => [x + dx * l - dy * w, cy + dy * l + dx * w];
      poly(c, [p(0, 0), p(8, -4), p(14, -3), p(21, 2), p(14, 0), p(15, 2), p(9, 0), p(10, 2), p(5, 1)], k % 2 ? "#507646" : "#63884b");
      line(c, x, cy, ...p(16, -1), k % 2 ? "#829b57" : "#9ba95f", 1);
    }
    rect(c, x - 1, cy - 1, 3, 3, "#b6ad62");
  }
  const names = {
    foundry: "EAST FOUNDRY",
    dispatch: "COUNTY FREIGHT",
    sawmill: "PINEWOOD MILL",
    station: "REDROCK FUEL",
    motel: "PALM MOTEL",
    threads: "THREAD SUPPLY",
    paint: "SUNSET CUSTOMS",
    cars: "VISTA MOTORS",
    range: "TIN CAN ARMS",
    clinic: "PALM CLINIC",
    shops: "MERCADO",
    warehouse: "WESTERN STORAGE",
    rooms: "",
    tower: "",
    villa: "",
    shed: ""
  };
  function building(c, b, t, n) {
    const {
        x,
        y,
        w,
        h,
        style
      } = b,
      rnd = k => World.hash(t.i, t.j, k + n * 43);
    const cool = ["#b7b6a7", "#a6b4ab", "#c7b5a1", "#a8afb2"],
      warm = ["#c08367", "#c79774", "#ad8274"];
    const roof = style === "glass" ? "#88aaa0" : style === "stand" ? "#ac8b72" : style === "motel" ? "#cf9277" : style === "villa" ? warm[Math.floor(rnd(6) * 3)] : cool[Math.floor(rnd(6) * 4)];
    poly(c, [[x + 2, y + 2], [x + w, y], [x + w + 12, y + 12], [x + w + 12, y + h + 12], [x + 12, y + h + 12], [x, y + h]], "#474c444e");
    rect(c, x, y, w, h, "#595d56");
    rect(c, x + 2, y + 2, w - 4, h - 4, "#c5ae8d");
    rect(c, x + 3, y + 3, w - 6, h - 14, roof);
    rect(c, x + 3, y + 3, w - 6, 2, "#e5d5b6");
    rect(c, x + 4, y + 6, 2, h - 20, "#e1cdb0");
    rect(c, x + 4, y + h - 14, w - 8, 3, "#77776b");
    for (let k = 0; k < Math.floor(w * h / 38); k++) {
      const a = rnd(k + 201),
        d = rnd(k + 717);
      rect(c, x + 7 + a * (w - 16), y + 7 + d * (h - 27), k % 3 + 1, 1, k % 2 ? "#ffffff18" : "#38382b17");
    }
    for (let fx = x + 9; fx < x + w - 9; fx += 16) {
      rect(c, fx, y + h - 9, 11, 7, "#586a67");
      rect(c, fx + 1, y + h - 8, 4, 3, "#99b8af");
    }
    const unit = (ux, uy) => {
      rect(c, ux + 3, uy + 3, 17, 12, "#60685b66");
      rect(c, ux, uy, 17, 12, "#87928a");
      rect(c, ux, uy, 17, 2, "#dad5ba");
      for (let k = 0; k < 4; k++) rect(c, ux + 3, uy + 3 + k * 2, 10, 1, "#5c706a");
    };
    if (h > 45) {
      unit(x + 11, y + 12);
      if (w > 115) unit(x + 31, y + 12);
    }
    if (style === "screen") {
      rect(c, x + 4, y + 4, w - 8, 11, "#d8d5bd");
      return;
    }
    if (style === "stand") {
      for (let k = 0; k < 3; k++) rect(c, x + 4, y + 4 + k * 5, w - 8, 2, k % 2 ? "#9a6554" : "#d9b293");
      return;
    }
    if (style === "glass") {
      for (let k = 0; k < 8; k++) rect(c, x + 8 + k * 14, y + 7, 10, 19, "#a9c8b3");
      return;
    }
    if (style === "tower") {
      rect(c, x + 16, y + 43, w - 29, 40, "#797f76");
      rect(c, x + 17, y + 43, w - 32, 37, "#c2b9a8");
      for (let k = 0; k < 3; k++) rect(c, x + 20 + k * 14, y + 51, 9, 16, "#819598");
    } else if (style === "villa" || style === "rooms") {
      for (let sy = y + 27; sy < y + h - 16; sy += 5) line(c, x + 6, sy, x + w - 6, sy, "#7d655b4d");
    } else {
      const accent = {
        foundry: "#996c4f",
        motel: "#ad5849",
        threads: "#ad6d78",
        range: "#677b68",
        cars: "#487f80",
        paint: "#408887",
        clinic: "#63876c",
        shops: "#b77649"
      }[style] || "#81897c";
      rect(c, x + 3, y + h - 19, w - 6, 8, accent);
      for (let ax = x + 5; ax < x + w - 6; ax += 12) rect(c, ax, y + h - 19, 5, 7, "#f0d7ad");
      if (names[style]) {
        const signs = style === "warehouse" ? ["WESTERN STORAGE", "COLD STORAGE", "FREIGHT CO.", "MACHINE WORKS"] : style === "shops" ? ["MERCADO", "RECORDS", "HARDWARE", "BAKERY"] : null;
        const s = signs ? signs[Math.floor(rnd(58) * signs.length)] : names[style],
          size = Math.min(11, (w - 14) / (s.length * .63));
        rect(c, x + w / 2 - s.length * size * .31 - 4, y + h - 37, s.length * size * .62 + 8, 14, "#455e57");
        label(c, s, x + w / 2, y + h - 27, size, "#ffdda5");
      }
    }
  }
  function motel(c) {
    rect(c, 155, 154, 86, 67, "#dbc9a4");
    rect(c, 161, 162, 72, 50, "#878b75");
    rect(c, 163, 164, 68, 46, "#e6dcc2");
    rect(c, 166, 167, 62, 40, "#61acab");
    rect(c, 169, 170, 56, 34, "#75c0b8");
    for (let k = 0; k < 12; k++) rect(c, 172 + k * 17 % 44, 175 + k * 13 % 26, 7, 1, "#b1ded0");
    for (let k = 0; k < 3; k++) {
      rect(c, 245, 163 + k * 18, 8, 13, "#efe6c7");
      rect(c, 246, 165 + k * 18, 6, 7, "#af7965");
    }
    rect(c, 119, 175, 2, 24, "#837058");
    rect(c, 118, 192, 4, 8, "#655e51");
    rect(c, 105, 164, 34, 22, "#725c4d");
    rect(c, 103, 162, 34, 22, "#ebc58c");
    rect(c, 105, 164, 30, 18, "#b06150");
    label(c, "PALM", 120, 172, 8, "#fff1b9");
    label(c, "MOTEL", 120, 180, 7, "#ffe8b0");
  }
  function tile(t) {
    const key = t.i + "," + t.j;
    if (tiles.has(key)) return tiles.get(key);
    const canvas = document.createElement("canvas");
    canvas.width = B;
    canvas.height = B;
    const c = canvas.getContext("2d"),
      {
        i,
        j,
        zone
      } = t,
      city = zone === "city",
      rnd = k => World.hash(i, j, k);
    rect(c, 0, 0, B, B, city ? "#b6ab91" : zone === "forest" ? "#879365" : "#d5b884");
    for (let k = 0; k < (city ? 570 : 850); k++) {
      const x = rnd(k + 400) * B,
        y = rnd(k + 1500) * B;
      rect(c, x, y, 1 + rnd(k + 2400) * 4, 1, k % 3 === 0 ? "#f2e1b84d" : "#524e3a24");
    }
    if (city) {
      rect(c, 34, 34, 252, 252, "#c7bda6");
      for (let k = 40; k < 285; k += 14) {
        line(c, k, 34, k, 285, "#a79e8a5c");
        line(c, 34, k, 286, k, "#a79e8a5c");
      }
      rect(c, 47, 47, 226, 226, t.type === "park" ? "#91a06e" : t.type === "motel" ? "#adab94" : "#96968a");
      if (t.type === "park") {
        rect(c, 148, 47, 16, 227, "#c6b899");
        rect(c, 47, 150, 226, 13, "#c6b899");
      } else {
        const lotsY = t.type === "motel" ? 224 : 232;
        for (let k = 0; k < 6; k++) {
          rect(c, 82 + k * 24, lotsY, 1, 27, "#d9cda9");
          rect(c, 82 + k * 24, lotsY, 18, 1, "#d9cda9");
        }
        for (let k = 0; k < 190; k++) rect(c, 48 + rnd(k + 50) * 222, 50 + rnd(k + 823) * 220, 2, 1, "#e9e4c924");
      }
    }
    const vs = [World.vroad(i, j), World.vroad(i + 1, j)],
      hs = [World.hroad(i, j), World.hroad(i, j + 1)];
    for (let k = 0; k < 2; k++) {
      const s = k * B;
      if (vs[k]) {
        rect(c, s - 33, 0, 66, B, "#d3c6a6");
        rect(c, s - 30, 0, 60, B, "#666966");
      }
      if (hs[k]) {
        rect(c, 0, s - 33, B, 66, "#d3c6a6");
        rect(c, 0, s - 30, B, 60, "#666966");
      }
    }
    for (let k = 0; k < 2; k++) {
      const s = k * B;
      if (vs[k]) rect(c, s - 30, 0, 60, B, "#666966");
      if (hs[k]) rect(c, 0, s - 30, B, 60, "#666966");
    }
    for (let k = 0; k < 2; k++) {
      const s = k * B;
      for (let n = 0; n < B; n += 24) {
        if (vs[k] && (!hs[0] || n > 38) && (!hs[1] || n < B - 46)) rect(c, s - 1, n, 2, 12, "#d1b680");
        if (hs[k] && (!vs[0] || n > 38) && (!vs[1] || n < B - 46)) rect(c, n, s - 1, 12, 2, "#d1b680");
      }
      if (city) for (const u of [38, B - 43]) {
        for (let p = 4; p < 27; p += 6) {
          rect(c, k ? B - p : p, u, 3, 6, "#cfcbb8");
          rect(c, u, k ? B - p : p, 6, 3, "#cfcbb8");
        }
      }
    }
    for (let k = 0; k < 180; k++) {
      const x = rnd(k + 3180) * B,
        y = rnd(k + 3780) * B;
      if (World.roadAt(i * B + x, j * B + y)) rect(c, x, y, 2, 1, k % 2 ? "#8a8a7744" : "#41494755");
    }
    if (t.type === "sawmill" || t.type === "station") {
      rect(c, 48, 45, 205, 158, t.type === "station" ? "#b8aa8a" : "#aa9675");
      for (let k = 0; k < 130; k++) rect(c, 49 + rnd(k + 70) * 201, 47 + rnd(k + 290) * 151, 3, 1, "#6c63543d");
      t.buildings.forEach((b, n) => building(c, b, t, n));
      if (t.type === "sawmill") {
        for (let k = 0; k < 6; k++) {
          rect(c, 166, 175 + k * 3, 54, 3, "#896649");
          rect(c, 169, 175 + k * 3, 48, 1, "#c19b69");
        }
      } else {
        rect(c, 95, 62, 98, 9, "#766a5c66");
        rect(c, 91, 54, 98, 11, "#ad6953");
        rect(c, 91, 54, 98, 3, "#ead0a0");
        for (const x of [105, 168]) {
          rect(c, x, 67, 6, 8, "#b06d52");
          rect(c, x, 67, 6, 3, "#e4cca4");
        }
      }
    }
    if (city) {
      for (const [x, y] of [[37, 37], [282, 282]]) {
        rect(c, x + 1, y + 2, 9, 3, "#54594b55");
        rect(c, x, y - 4, 3, 8, "#56594f");
        rect(c, x - 1, y - 6, 5, 6, "#44544e");
        rect(c, x, y - 5, 2, 2, "#edbe70");
      }
      if (t.type === "stadium") {
        ellipse(c, 157, 157, 101, 62, "#b57b67");
        ellipse(c, 157, 157, 92, 54, "#d7b49a");
        ellipse(c, 157, 157, 90, 52, "#b57b67");
        rect(c, 86, 117, 142, 80, "#79955e");
        c.strokeStyle = "#d9d6ab";
        c.strokeRect(91, 121, 132, 72);
        line(c, 157, 121, 157, 193, "#d9d6ab");
        c.beginPath();
        c.arc(157, 157, 14, 0, Math.PI * 2);
        c.stroke();
      } else if (t.type === "drivein") {
        for (let row = 0; row < 4; row++) for (let n = 0; n < 7; n++) {
          rect(c, 65 + n * 28, 117 + row * 23, 15, 1, "#decc9d");
          rect(c, 65 + n * 28, 117 + row * 23, 1, 12, "#decc9d");
        }
      } else if (t.type === "gardens") {
        rect(c, 55, 115, 208, 142, "#adb28b");
        for (let k = 0; k < 8; k++) {
          let x = 61 + k % 4 * 50,
            y = 123 + Math.floor(k / 4) * 67;
          rect(c, x, y, 38, 53, "#698659");
          for (let n = 0; n < 16; n++) rect(c, x + 3 + rnd(k * 16 + n) * 30, y + 3 + rnd(600 + k * 16 + n) * 44, 3, 3, n % 2 ? "#d0ae71" : "#c78a78");
        }
      } else if (t.type === "foundry") {
        for (const x of [86, 124, 161]) {
          ellipse(c, x + 4, 189, 15, 12, "#6d7064");
          ellipse(c, x, 184, 14, 13, "#a9a295");
          ellipse(c, x, 183, 9, 8, "#938e7e");
          ellipse(c, x, 183, 4, 4, "#666d60");
        }
      }
      if (t.type === "motel") motel(c);
      t.buildings.forEach((b, n) => building(c, b, t, n));
      if (j === 72 && i % 2 === 0) label(c, "PALM  BLVD", 174, 14, 7, "#dfd7c28a");
    }
    t.trees.slice().sort((a, b) => a.y - b.y).forEach(v => tree(c, v));
    if (tiles.size >= 92) tiles.delete(tiles.keys().next().value);
    tiles.set(key, canvas);
    return canvas;
  }
  function car(c, v) {
    c.save();
    c.translate(Math.round(v.x), Math.round(v.y));
    c.rotate(v.a);
    const suv = v.model === "mesa",
      sport = v.model === "velo",
      len = suv ? 34 : 32;
    rect(c, -len / 2 + 2, -6, len, 16, "#363c395e");
    for (const x of [-11, 7]) {
      rect(c, x, -9, 6, 4, "#303533");
      rect(c, x, 5, 6, 4, "#303533");
    }
    const shape = [[-16, -5], [-13, -8], [10, -8], [16, -5], [17, 4], [12, 8], [-13, 8], [-16, 5]];
    poly(c, shape, "#454b45");
    c.scale(.95, .90);
    poly(c, shape, v.color);
    rect(c, -7, -6, 14, 12, "#354d50");
    poly(c, [[3, -6], [7, -5], [9, 5], [4, 6]], "#88b1ae");
    rect(c, -7, -5, 3, 10, "#638785");
    rect(c, -4, -6, suv ? 8 : 7, 12, v.color);
    rect(c, -3, -5, 5, 1, "#f2e1bd88");
    rect(c, 9, -5, 5, 1, "#ffffff55");
    rect(c, 14, -5, 2, 3, "#ffedac");
    rect(c, 14, 3, 2, 3, "#ffedac");
    rect(c, -15, -5, 2, 3, "#ad5147");
    rect(c, -15, 3, 2, 3, "#ad5147");
    rect(c, -15, -2, 1, 4, "#e5dbc5");
    if (sport) {
      rect(c, -13, -8, 2, 16, "#414a46");
      rect(c, 8, -1, 7, 2, "#f6d5a2");
    }
    if (suv) {
      rect(c, -9, -6, 10, 2, "#4f5951");
      rect(c, -9, 4, 10, 2, "#4f5951");
    }
    c.restore();
  }
  function person(c, p, player = false, time = 0) {
    c.save();
    c.translate(p.x, p.y);
    ellipse(c, 2, 3, 6, 3, "#35453b55");
    c.rotate(p.a || 0);
    const step = p.moving ? Math.sin(time * 14) * 2 : 0;
    rect(c, -4 + step, -3, 5, 3, "#344542");
    rect(c, -4 - step, 1, 5, 3, "#344542");
    ellipse(c, 0, 0, 4.5, 6, p.shirt || "#b56952");
    ellipse(c, 1, -5, 2.5, 2.2, "#c99b78");
    ellipse(c, 1, 5, 2.5, 2.2, "#c99b78");
    ellipse(c, 1, 0, 3.8, 3.7, "#c69672");
    ellipse(c, 0, 0, 3.3, 3.1, "#4d4035");
    if (p.acc === "cap") {
      rect(c, -2, -3, 6, 6, "#d6b176");
      rect(c, 3, -2, 2, 4, "#edcd91");
    }
    if (p.acc === "scarf") rect(c, -3, -4, 2, 8, "#d05c48");
    c.restore();
    if (player) {
      poly(c, [[p.x - 3, p.y - 13], [p.x + 3, p.y - 13], [p.x, p.y - 9]], "#fff0c5");
    }
  }
  return {
    rect,
    ellipse,
    line,
    label,
    poly,
    tile,
    car,
    person
  };
})();
