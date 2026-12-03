"use strict";

/* Entities: vehicle physics, traffic & police AI, pedestrians, weapons fire, explosions, particles.
   Headless (no DOM). The game module passes itself in as G. */
const Ent = (() => {
  const W = World, D = Data, B = W.B, DX = W.DX, DY = W.DY;
  const clamp = W.clamp, hyp = Math.hypot;
  let uid = 1, rngState = 12345;
  const rand = () => { rngState = (rngState * 1103515245 + 12345) & 0x7fffffff; return rngState / 0x7fffffff; };
  const angDiff = (a, b) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
  const vehicles = [], peds = [], projectiles = [], fx = [], decals = [], tracers = [];
  const takenParked = new Set(), spawnedParked = new Set();
  let G = null, heli = null, spawnTimer = 0, parkTimer = 0, gangTimer = 0, raidT = 40, hitT = 20, racketT = 25;
  const squadT = {};
  const GANGS_ON = () => typeof Gangs !== "undefined";

  // ---------------------------------------------------------------- vehicles
  function spawnVehicle(model, x, y, a, o = {}) {
    const M = D.vehicles[model] || D.vehicles.meridian;
    const v = {
      id: "v" + uid++, model, M, x, y, a, vx: 0, vy: 0, z: 0, vz: 0,
      color: o.color || W.pick(["#db7053", "#69aaa2", "#edc668", "#7495ac", "#e5d9ba", "#ab6471", "#4c5a63", "#b9c2c4", "#3f6b4f", "#2f3b52"], rand()),
      color2: o.color2 || null, livery: o.livery || (model === "cab" ? "none" : "none"), neon: o.neon || "", num: o.num || 0,
      hp: M.hp, maxHp: M.hp, dead: false, burn: 0, driver: null, ai: null,
      ctl: { gas: 0, brake: 0, steer: 0, hand: 0 }, braking: false, siren: false, stuck: 0, horn: 0,
      seed: uid, ...o
    };
    if (model === "cab") v.color = "#f2c94c";
    if (model === "police") v.color = "#f2f0ea";
    if (model === "medic") v.color = "#eeece4";
    vehicles.push(v);
    return v;
  }
  function circles(v, x = v.x, y = v.y, a = v.a) {
    const M = v.M, r = M.wid / 2, off = M.len / 2 - r, c = Math.cos(a), s = Math.sin(a);
    if (M.len > 44) return [[x + c * off, y + s * off, r], [x, y, r], [x - c * off, y - s * off, r]];
    return [[x + c * off, y + s * off, r], [x - c * off, y - s * off, r]];
  }
  const bodyBlocked = (v, x, y, a) => circles(v, x, y, a).some(([cx, cy, r]) => W.blocked(cx, cy, r - 1));
  const speedOf = v => hyp(v.vx, v.vy);
  const fwdSpeed = v => v.vx * Math.cos(v.a) + v.vy * Math.sin(v.a);

  function physics(v, dt) {
    const M = v.M, c = v.ctl;
    if (v.z > 0 || v.vz > 0) {
      v.vz -= 820 * dt;
      v.z += v.vz * dt;
      if (v.z <= 0) {
        const hard = -v.vz;
        v.z = 0; v.vz = 0;
        if (hard > 260) damageVehicle(v, (hard - 260) * .8, null);
        if (G) G.emit("land", v);
      }
      v.x += v.vx * dt; v.y += v.vy * dt;
      v.x = clamp(v.x, 20, W.width - 20); v.y = clamp(v.y, 20, W.height - 20);
      if (v.z < 6 && bodyBlocked(v, v.x, v.y, v.a)) { v.z = 0; v.vz = 0; v.vx *= -.3; v.vy *= -.3; }
      return;
    }
    const surf = W.surface(v.x, v.y);
    const rough = surf === "grass" || surf === "sand" || surf === "rock";
    const off = rough ? (M.offroad ? (surf === "rock" ? .8 : surf === "sand" ? .92 : .95) : surf === "rock" ? .48 : surf === "sand" ? .62 : .74) : 1;
    const max = M.max * off * (v.boost || 1);
    if (!v.dead && (c.steer || 0)) {
      const vf0 = fwdSpeed(v);
      const sf = clamp(Math.abs(vf0) / 80, 0, 1) * (1 - clamp((Math.abs(vf0) - 260) / 700, 0, .32));
      v.a += c.steer * M.steer * sf * Math.sign(vf0 || 1) * dt * (c.hand ? 1.4 : 1);
    }
    const fx_ = Math.cos(v.a), fy_ = Math.sin(v.a);
    let vf = v.vx * fx_ + v.vy * fy_, vr = -v.vx * fy_ + v.vy * fx_;
    if (!v.dead) {
      if (c.gas > 0 && vf < max) vf += M.accel * c.gas * dt * (vf < 0 ? 2.4 : 1) * (vf > max * .7 ? .6 : 1);
      if (c.brake > 0) { if (vf > 6) vf -= 430 * c.brake * dt; else if (vf > -max * .32) vf -= M.accel * .7 * c.brake * dt; }
    }
    const drag = v.dead ? 240 : c.hand ? 230 : c.gas || c.brake ? 9 : 60;
    vf = Math.sign(vf) * Math.max(0, Math.abs(vf) - drag * dt);
    if (Math.abs(vf) > max) vf -= Math.sign(vf) * Math.min(Math.abs(vf) - max, 260 * dt);
    const grip = (c.hand ? M.grip * .16 : M.grip) * (rough ? .75 : 1) * (v.dead ? 2 : 1);
    vr *= Math.exp(-grip * dt);
    v.vx = fx_ * vf - fy_ * vr;
    v.vy = fy_ * vf + fx_ * vr;
    v.braking = !v.dead && (c.brake > 0 && vf > 5 || c.hand > 0);
    if (Math.abs(vr) > 120 && G && Math.abs(vf) > 60) G.skid(v);
    const nx = v.x + v.vx * dt, ny = v.y + v.vy * dt;
    if (!bodyBlocked(v, nx, ny, v.a)) { v.x = nx; v.y = ny; return; }
    if (bodyBlocked(v, v.x, v.y, v.a)) { v.x = nx; v.y = ny; return; } // spawned inside: let it escape
    const sp = speedOf(v);
    if (!bodyBlocked(v, nx, v.y, v.a)) { v.x = nx; v.vy *= -.25; v.vx *= .9; }
    else if (!bodyBlocked(v, v.x, ny, v.a)) { v.y = ny; v.vx *= -.25; v.vy *= .9; }
    else { v.vx *= -.3; v.vy *= -.3; }
    const impact = sp - speedOf(v);
    if (impact > 90) {
      damageVehicle(v, (impact - 90) * 1.1 * (v.M.mass > 2 ? .4 : 1), null);
      if (G) G.emit("crash", { v, power: impact });
      if (v.driver === "player" && G) G.crashHurt(impact);
    }
  }
  function damageVehicle(v, amt, by) {
    if (v.dead || amt <= 0) return;
    if (v.invuln) return;
    v.hp -= amt;
    if (by === "player" && G) {
      v.hitByPlayer = (v.hitByPlayer || 0) + amt;
      if (v.ai && v.ai.kind === "cop") G.crime("hitcop", v.x, v.y);
      if (v.ai && v.ai.kind === "traffic") v.ai.panic = 8;
    }
    if (v.hp <= 0 && !v.burn) { v.hp = 0; v.burn = 3.6; v.burnBy = by; }
  }
  function destroyVehicle(v) {
    v.dead = true; v.burn = 0; v.hp = 0; v.siren = false;
    explode(v.x, v.y, v.burnBy, 1, v);
    if (v.burnBy === "player" && G) G.crime("destroy", v.x, v.y);
    if (v.ai && v.ai.kind !== "racer") v.ai = null;
    if (v.driver && v.driver !== "player") { v.driver = null; }
  }

  // ---------------------------------------------------------------- road following
  const lights = (i, j) => W.branches(i, j) >= 3 && !W.isRoundabout(i, j) && W.urban(W.region(Math.floor(i), Math.floor(j)));
  function lightState(i, j, d, t) {
    const k = (t + W.hash(i, j, 4) * 22) % 22, axis = d % 2;
    if (axis === 0) return k < 9 ? "g" : k < 11 ? "y" : "r";
    return k >= 11 && k < 20 ? "g" : k >= 20 ? "y" : "r";
  }
  function lanePoint(i, j, d, cls, lane, along) { // point on lane of road leaving node (i,j) in dir d, `along` units from node
    const o = W.laneOffset(cls, lane);
    return { x: i * B + DX[d] * along - DY[d] * o, y: j * B + DY[d] * along + DX[d] * o };
  }
  function entryPoint(i, j, d, cls, lane, dist) { // our lane (travelling in d), `dist` units before node (i,j)
    const o = W.laneOffset(cls, lane);
    return { x: i * B - DX[d] * dist - DY[d] * o, y: j * B - DY[d] * dist + DX[d] * o };
  }
  const cruiseFor = (cls, urb) => (urb ? (cls >= 2 ? 175 : 140) : cls === 3 ? 330 : cls === 2 ? 240 : 205) * (.85 + rand() * .3);
  // queue the lane points of a curved road, then set up whatever comes at its far end
  function polyPlan(v, p, fwd, lane, skipNear = null) {
    const ai = v.ai, lp = W.polyLane(p, fwd, p.cls >= 2 ? lane : 0);
    const endKey = fwd ? p.b : p.a, end = W.pnodes.get(endKey);
    const gridEnd = end.grid, da = fwd ? p.db : p.da;
    const xEnd = gridEnd ? W.crossHW(gridEnd[0], gridEnd[1], (da + 2) % 4) + 20 : 0;
    const mEnd = !gridEnd && W.miniOf(endKey), mR = mEnd ? mEnd.r + 14 : 0;
    for (const q of lp) {
      if (skipNear && hyp(q.x - skipNear.x, q.y - skipNear.y) < skipNear.r) continue;
      if (gridEnd && hyp(q.x - end.x, q.y - end.y) < xEnd) continue;
      if (mEnd && hyp(q.x - end.x, q.y - end.y) < mR) continue;
      ai.wp.push(q);
    }
    ai.cls = p.cls; ai.came = { p, fwd }; ai.turnAt = -1;
    if (ai.kind === "traffic") ai.cruise = cruiseFor(p.cls, p.urban) * (p.arterial ? 1.3 : 1);
    const sig = !gridEnd && W.signals.get(endKey);
    if (sig) { // remember where to stop for the junction's lights
      let st = null;
      for (const q of lp) if (hyp(q.x - end.x, q.y - end.y) > 84) st = q;
      if (st) (ai.sigs || (ai.sigs = [])).push({ x: st.x, y: st.y, key: endKey, main: sig.main.has(p.id) });
    }
    if (gridEnd) {
      const [ti, tj] = gridEnd;
      ai.d = (da + 2) % 4; ai.to = [ti, tj]; ai.pkey = null;
      ai.wp.push(entryPoint(ti, tj, ai.d, p.cls, p.cls >= 2 ? lane : 0, xEnd - 10));
      ai.stopIdx = ai.wp.length - 1;
    } else { ai.to = null; ai.pkey = endKey; ai.stopIdx = -1; }
  }
  function goalScore(ai, x, y) { return Math.abs(x - ai.goal.x) + Math.abs(y - ai.goal.y) + rand() * 120; }
  function planPolyNode(v) { // at a free junction out in the county
    const ai = v.ai, n = W.pnodes.get(ai.pkey), came = ai.came;
    let opts = n.adj.filter(o => !(came && o.p === came.p));
    if (!opts.length) { // dead end: loop round the turning circle and head back
      const last = ai.wp[ai.wp.length - 1] || { x: v.x, y: v.y }, a0 = Math.atan2(last.y - n.y, last.x - n.x);
      for (let t = .5; t < Math.PI * 2 - .6; t += .5) ai.wp.push({ x: n.x + Math.cos(a0 - t) * 24, y: n.y + Math.sin(a0 - t) * 24 });
      opts = n.adj;
    }
    let pick;
    const mini = W.miniOf(ai.pkey);
    if (ai.goal) pick = opts.reduce((b, o) => { const far = W.pnodes.get(o.fwd ? o.p.b : o.p.a), sc = goalScore(ai, far.x, far.y); return !b || sc < b.sc ? { o, sc } : b; }, null).o;
    else { const same = opts.filter(o => came && o.p.cls === came.p.cls && o.p.name === came.p.name); pick = same.length && rand() < .7 ? W.pick(same, rand()) : W.pick(opts, rand()); }
    if (mini) { // circle the little island anticlockwise
      const R = mini.r + 12, ring = (mini.r + mini.isl) / 2 + 2;
      while (ai.wp.length && hyp(ai.wp[ai.wp.length - 1].x - n.x, ai.wp[ai.wp.length - 1].y - n.y) < R) ai.wp.pop();
      const ep = ai.wp[ai.wp.length - 1] || { x: v.x, y: v.y };
      const lp = W.polyLane(pick.p, pick.fwd, 0), xp = lp.find(q => hyp(q.x - n.x, q.y - n.y) > R) || lp[lp.length - 1];
      const thIn = Math.atan2(ep.y - n.y, ep.x - n.x), thOut = Math.atan2(xp.y - n.y, xp.x - n.x);
      let delta = ((thIn - thOut) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
      if (delta < .5) delta += Math.PI * 2;
      ai.turnAt = ai.wp.length;
      const step = Math.min(.4, 34 / ring);
      for (let t = step * .6; t < delta - step * .4; t += step) ai.wp.push({ x: n.x + Math.cos(thIn - t) * ring, y: n.y + Math.sin(thIn - t) * ring });
      polyPlan(v, pick.p, pick.fwd, ai.lane || 0, { x: n.x, y: n.y, r: R });
      return;
    }
    polyPlan(v, pick.p, pick.fwd, ai.lane || 0, { x: n.x, y: n.y, r: 8 });
  }
  function planNext(v) { // extend waypoint list from the current target node
    const ai = v.ai;
    if (!ai.to) { if (ai.pkey) planPolyNode(v); return; }
    const [i, j] = ai.to, d = ai.d;
    const opts = [];
    for (let nd = 0; nd < 4; nd++) if (nd !== (d + 2) % 4 && W.link(i, j, nd)) opts.push(nd);
    let nd;
    if (ai.goal) { // greedy toward goal (cops)
      let best = Infinity;
      const all = opts.length ? opts : [(d + 2) % 4];
      for (const o of all) {
        const at = !W.edge(i, j, o) && W.attach(i, j, o), far = at ? W.pnodes.get(at.fwd ? at.p.b : at.p.a) : null;
        const dd = far ? goalScore(ai, far.x, far.y) : goalScore(ai, (i + DX[o]) * B, (j + DY[o]) * B);
        if (dd < best) { best = dd; nd = o; }
      }
    } else if (!opts.length) nd = (d + 2) % 4;
    else nd = opts.includes(d) && rand() < .55 ? d : W.pick(opts, rand());
    const cls = W.link(i, j, nd), cIn = W.link(i, j, (d + 2) % 4) || cls;
    const xIn = W.crossHW(i, j, d), xOut = W.crossHW(i, j, nd);
    const lane = cls >= 2 ? (ai.lane || 0) : 0, laneIn = cIn >= 2 ? (ai.lane || 0) : 0;
    if (W.isRoundabout(i, j)) { // drive round the island anticlockwise (as seen on the map)
      const cx = i * B, cy = j * B, R = 43;
      const ep = entryPoint(i, j, d, cIn, laneIn, W.RB + 12), xp = lanePoint(i, j, nd, cls, lane, W.RB + 12);
      const thIn = Math.atan2(ep.y - cy, ep.x - cx), thOut = Math.atan2(xp.y - cy, xp.x - cx);
      let delta = ((thIn - thOut) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
      if (delta < .5) delta += Math.PI * 2;
      ai.wp.push(ep);
      const first = ai.wp.length;
      for (let t = .3; t < delta - .2; t += .36) ai.wp.push({ x: cx + Math.cos(thIn - t) * R, y: cy + Math.sin(thIn - t) * R });
      ai.wp.push(xp);
      ai.from = [i, j]; ai.d = nd; ai.to = [i + DX[nd], j + DY[nd]]; ai.cls = cls; ai.came = null; ai.turnAt = first;
      const [ti, tj] = ai.to;
      ai.wp.push(entryPoint(ti, tj, nd, cls, lane, W.crossHW(ti, tj, nd) + 10));
      ai.stopIdx = ai.wp.length - 1;
      return;
    }
    if (nd === (d + 2) % 4) { // U-turn: loop through the node
      ai.wp.push(entryPoint(i, j, d, cIn, laneIn, xIn + 4));
      ai.wp.push({ x: i * B + DX[d] * 6, y: j * B + DY[d] * 6 });
    } else if (nd !== d) {
      ai.wp.push(entryPoint(i, j, d, cIn, laneIn, xIn + 10));
      const turnR = (nd - d + 4) % 4 === 1; // right turn hugs the corner
      const m = turnR ? .3 : .55;
      const p1 = entryPoint(i, j, d, cIn, laneIn, 0), p2 = lanePoint(i, j, nd, cls, lane, 0);
      ai.wp.push({ x: p1.x * (1 - m) + p2.x * m + (DX[d] * (turnR ? -4 : 6)), y: p1.y * (1 - m) + p2.y * m + DY[d] * (turnR ? -4 : 6) });
    }
    const turnAt = nd !== d ? ai.wp.length - 1 : -1;
    ai.from = [i, j];
    const at = !W.edge(i, j, nd) && W.attach(i, j, nd);
    if (at) { // onto a ramp, expressway or country road
      ai.wp.push(lanePoint(i, j, nd, cls, lane, xOut + 12));
      polyPlan(v, at.p, at.fwd, lane, { x: i * B, y: j * B, r: xOut + 40 });
      ai.turnAt = turnAt;
      return;
    }
    ai.wp.push(lanePoint(i, j, nd, cls, lane, xOut + 12));
    ai.turnAt = turnAt;
    ai.d = nd;
    ai.to = [i + DX[nd], j + DY[nd]];
    ai.cls = cls; ai.came = null;
    const urb = W.urban(W.region(Math.min(W.cols - 1, i), Math.min(W.rows - 1, j)));
    if (ai.kind === "traffic" && ai.cls !== ai.cruiseCls) { ai.cruise = cruiseFor(cls, urb); ai.cruiseCls = cls; }
    const [ti, tj] = ai.to;
    ai.wp.push(entryPoint(ti, tj, nd, cls, lane, W.crossHW(ti, tj, nd) + 10));
    ai.stopIdx = ai.wp.length - 1;
  }
  function follow(v, dt, want) {
    const ai = v.ai;
    if (!ai.wp.length) planNext(v);
    // advance waypoints
    while (ai.wp.length > 1 && hyp(ai.wp[0].x - v.x, ai.wp[0].y - v.y) < 24) { ai.prev = ai.wp.shift(); if (ai.stopIdx >= 0) ai.stopIdx--; if (ai.turnAt >= 0) ai.turnAt--; }
    if (ai.wp.length < 3) planNext(v);
    // pure pursuit along prev → wp0 → wp1
    const sp = Math.abs(fwdSpeed(v)), look = 26 + sp * .32;
    const pts = [ai.prev || { x: v.x, y: v.y }, ...ai.wp];
    let tx = pts[1].x, ty = pts[1].y;
    {
      const a = pts[0], b = pts[1], abx = b.x - a.x, aby = b.y - a.y, len = hyp(abx, aby) || 1;
      let t = clamp(((v.x - a.x) * abx + (v.y - a.y) * aby) / (len * len), 0, 1) * len + look;
      let k = 0;
      while (k < pts.length - 1) {
        const p = pts[k], q = pts[k + 1], l = hyp(q.x - p.x, q.y - p.y) || 1;
        if (t <= l) { tx = p.x + (q.x - p.x) * t / l; ty = p.y + (q.y - p.y) * t / l; break; }
        t -= l; k++;
        tx = q.x; ty = q.y;
      }
    }
    if (ai.swerve) { const ha = Math.atan2(ty - v.y, tx - v.x); tx += Math.sin(ha) * ai.swerve; ty -= Math.cos(ha) * ai.swerve; }
    const da = angDiff(v.a, Math.atan2(ty - v.y, tx - v.x));
    v.ctl.steer = clamp(da * 2.6, -1, 1);
    // slow for turns
    const turnPt = ai.turnAt >= 0 ? ai.wp[ai.turnAt] : null;
    if (turnPt) { const dt2 = hyp(turnPt.x - v.x, turnPt.y - v.y); if (dt2 < 150) want = Math.min(want, 78 + dt2 * .4); }
    if (Math.abs(da) > .7) want = Math.min(want, 70);
    if (ai.wp.length > 5) { // bends on curved roads
      const w = ai.wp, a1 = Math.atan2(w[1].y - w[0].y, w[1].x - w[0].x), a2 = Math.atan2(w[5].y - w[4].y, w[5].x - w[4].x);
      const bend = Math.abs(angDiff(a1, a2));
      if (bend > .35) want = Math.min(want, Math.max(110, 330 - bend * 260));
    }
    return want;
  }
  function throttle(v, want) {
    const s = fwdSpeed(v);
    v.ctl.gas = s < want - 6 ? 1 : s < want ? .3 : 0;
    v.ctl.brake = s > want + 18 ? clamp((s - want) / 80, .3, 1) : 0;
    v.ctl.hand = want <= 0 && s < 30 ? 1 : 0;
  }
  function obstacleAhead(v, range, ignore = null) {
    const c = Math.cos(v.a), s = Math.sin(v.a);
    let best = Infinity, who = null;
    const test = (o, rad) => {
      if (o === ignore) return;
      const dx = o.x - v.x, dy = o.y - v.y, along = dx * c + dy * s;
      if (along < 0 || along > range) return;
      const across = Math.abs(-dx * s + dy * c);
      if (across < rad + v.M.wid * .5 + 2 && along < best) { best = along; who = o; }
    };
    for (const o of vehicles) if (o !== v && Math.abs(o.x - v.x) < range && Math.abs(o.y - v.y) < range) test(o, o.M.wid * .5);
    for (const p of peds) if (!p.dead && Math.abs(p.x - v.x) < range && Math.abs(p.y - v.y) < range) test(p, 5);
    if (G && !G.p.car) test(G.p, 5);
    return { dist: best, who };
  }

  function trafficAI(v, dt) {
    const ai = v.ai, t = G ? G.elapsed : 0;
    let want = ai.cruise * (ai.panic > 0 ? 1.5 : 1);
    ai.panic = Math.max(0, (ai.panic || 0) - dt);
    want = follow(v, dt, want);
    // lights
    const [ti, tj] = ai.to || [-1, -1], stop = ai.wp[ai.stopIdx];
    if (!ai.panic && ai.to && stop && lights(ti, tj)) {
      const st = lightState(ti, tj, ai.d, t), d = hyp(stop.x - v.x, stop.y - v.y);
      const ahead = (stop.x - v.x) * Math.cos(v.a) + (stop.y - v.y) * Math.sin(v.a);
      if (ahead > 2 && d < 170 && (st === "r" || st === "y" && d > 50)) want = Math.min(want, Math.max(0, (d - 14) * 1.3));
    }
    if (ai.sigs && ai.sigs.length) { // traffic lights on Boon Lay Way
      const s = ai.sigs[0], d = hyp(s.x - v.x, s.y - v.y), ahead = (s.x - v.x) * Math.cos(v.a) + (s.y - v.y) * Math.sin(v.a);
      if (ahead < -6 || d > 3200) ai.sigs.shift();
      else if (!ai.panic) {
        const st = W.sigState(s.key, s.main, t);
        if (ahead > 2 && d < 360 && (st === "r" || st === "y" && d > 70)) want = Math.min(want, Math.max(0, (d - 12) * 1.05));
      }
    }
    ai.nudge = Math.max(0, (ai.nudge || 0) - dt);
    const ob = obstacleAhead(v, 120, ai.nudge > 0 ? ai.ignore : null);
    if (ob.who) {
      want = Math.min(want, Math.max(0, (ob.dist - 36) * 1.9));
      const o = ob.who, isCar = !!o.M;
      if (o === G?.p || o.driver === "player") { ai.block = (ai.block || 0) + dt; if (ai.block > 1.6 && v.horn <= 0) { v.horn = 1.2; G.emit("horn", v); } }
      // deadlock breaking: cross traffic, wrong-way cars, wrecks and abandoned cars
      if (isCar && speedOf(v) < 12) {
        const idle = !o.ai || o.dead || speedOf(o) < 8;
        const across = Math.abs(angDiff(v.a, o.a)) > .6;
        if (idle && (across || !o.driver || o.dead)) ai.waitT = (ai.waitT || 0) + dt;
        if (ai.waitT > 2.4) { ai.nudge = 2.4; ai.ignore = o; ai.swerve = !across ? 26 : 0; ai.waitT = 0; ai.nudges = (ai.nudges || 0) + 1; }
      }
    } else { ai.block = 0; ai.waitT = 0; }
    if (ai.nudge <= 0) ai.swerve = 0;
    ai.idle = speedOf(v) < 5 ? (ai.idle || 0) + dt : 0;
    v.horn = Math.max(0, v.horn - dt);
    throttle(v, want);
    // stuck recovery
    if (want > 30 && speedOf(v) < 6) ai.stuckT = (ai.stuckT || 0) + dt; else ai.stuckT = 0;
    if (ai.stuckT > 3.5) { v.ctl.gas = 0; v.ctl.brake = 1; v.ctl.steer = -v.ctl.steer; if (ai.stuckT > 5) ai.stuckT = 0; }
  }

  function startTraffic(v, i, j, d, lane, kind = "traffic") {
    const cls = W.edge(i, j, d);
    v.ai = { kind, from: [i, j], to: [i + DX[d], j + DY[d]], d, lane, cls, wp: [], prev: null, cruise: 0, panic: 0, stopIdx: -1, turnAt: -1 };
    const [ti, tj] = v.ai.to;
    v.ai.wp.push(entryPoint(ti, tj, d, cls, cls >= 2 ? lane : 0, W.crossHW(ti, tj, d) + 10));
    v.ai.stopIdx = 0;
    v.ai.prev = { x: v.x, y: v.y };
    const urb = W.urban(W.region(i, j));
    v.ai.cruise = cruiseFor(cls, urb);
  }
  function startPoly(v, pp, kind = "traffic") { // put an AI car onto a curved road near pp = nearestPoly()
    const fwd = rand() < .5, lane = pp.p.cls >= 2 ? (rand() < .5 ? 0 : 1) : 0, lp = W.polyLane(pp.p, fwd, lane);
    let k = fwd ? pp.k : lp.length - 1 - pp.k;
    k = clamp(k, 0, lp.length - 2);
    v.x = lp[k].x; v.y = lp[k].y; v.a = Math.atan2(lp[k + 1].y - lp[k].y, lp[k + 1].x - lp[k].x);
    v.ai = { kind, wp: [], prev: { x: v.x, y: v.y }, lane, cruise: cruiseFor(pp.p.cls, pp.p.urban), panic: 0, stopIdx: -1, turnAt: -1, to: null, d: 0 };
    polyPlan(v, pp.p, fwd, lane, { x: v.x, y: v.y, r: 4 });
    const first = v.ai.wp.findIndex(q => (q.x - v.x) * Math.cos(v.a) + (q.y - v.y) * Math.sin(v.a) > 10);
    if (first > 0) { v.ai.wp.splice(0, first); if (v.ai.stopIdx >= 0) v.ai.stopIdx -= first; }
  }
  function spawnTraffic(x, y) {
    const node = W.nearestNode(x, y, 2), pp = W.nearestPoly(x, y, 420);
    if (pp && (!node || pp.d < hyp(node[0] * B - x, node[1] * B - y))) {
      if (W.water(pp.x, pp.y) && pp.p.cls < 3 || W.miniAt(pp.x, pp.y, 40) || vehicles.some(o => Math.abs(o.x - pp.x) < 80 && Math.abs(o.y - pp.y) < 80)) return null;
      const urb0 = W.urban(W.region(Math.floor(pp.x / B), Math.floor(pp.y / B)));
      const v = spawnVehicle(W.pick(urb0 ? D.traffic.city : D.traffic.rural, rand()), pp.x, pp.y, 0);
      v.driver = "npc"; v.npcLook = D.randomLook(rand);
      startPoly(v, pp);
      if (bodyBlocked(v, v.x, v.y, v.a) || vehicles.some(o => o !== v && hyp(o.x - v.x, o.y - v.y) < 60)) { vehicles.splice(vehicles.indexOf(v), 1); return null; }
      const sp = v.ai.cruise * .8; v.vx = Math.cos(v.a) * sp; v.vy = Math.sin(v.a) * sp;
      return v;
    }
    if (!node) return null;
    const [i, j] = node, ds = [0, 1, 2, 3].filter(d => W.edge(i, j, d));
    if (!ds.length) return null;
    const d = W.pick(ds, rand()), cls = W.edge(i, j, d), lane = cls === 2 ? (rand() < .5 ? 0 : 1) : 0;
    const along = 70 + rand() * (B - 140);
    const p = lanePoint(i, j, d, cls, lane, along);
    if (vehicles.some(o => Math.abs(o.x - p.x) < 70 && Math.abs(o.y - p.y) < 70)) return null;
    if (W.water(p.x, p.y) && !W.roadAt(p.x, p.y)) return null;
    const urb = W.urban(W.region(i, j));
    const model = W.pick(urb ? D.traffic.city : D.traffic.rural, rand());
    const v = spawnVehicle(model, p.x, p.y, Math.atan2(DY[d], DX[d]));
    if (bodyBlocked(v, v.x, v.y, v.a)) { vehicles.splice(vehicles.indexOf(v), 1); return null; }
    v.driver = "npc";
    v.npcLook = D.randomLook(rand);
    startTraffic(v, i, j, d, lane);
    const sp = v.ai.cruise * .7;
    v.vx = Math.cos(v.a) * sp; v.vy = Math.sin(v.a) * sp;
    return v;
  }

  // ---------------------------------------------------------------- police
  function spawnCop(px, py) {
    for (let tries = 0; tries < 6; tries++) {
      const ang = rand() * Math.PI * 2, dist = G.viewR + 180 + rand() * 300;
      const x = px + Math.cos(ang) * dist, y = py + Math.sin(ang) * dist;
      const node = W.nearestNode(x, y, 3);
      if (!node) {
        const pp = W.nearestPoly(x, y, 500);
        if (!pp || W.miniAt(pp.x, pp.y, 40) || vehicles.some(o => Math.abs(o.x - pp.x) < 60 && Math.abs(o.y - pp.y) < 60)) continue;
        const fbi = G.wanted.level >= 5 && rand() < .45, v = spawnVehicle(fbi ? "fbi" : "police", pp.x, pp.y, 0, fbi ? { color: "#16181c" } : {});
        v.driver = "cop"; v.crew = fbi ? 3 : G.wanted.level >= 3 ? 2 : 1 + (rand() < .5 ? 1 : 0); v.siren = true; v.fbi = fbi;
        startPoly(v, pp, "cop");
        v.ai.goal = { x: px, y: py }; v.ai.cruise = 360;
        return v;
      }
      const [i, j] = node, ds = [0, 1, 2, 3].filter(d => W.edge(i, j, d));
      if (!ds.length) continue;
      const d = ds.reduce((b, o) => hyp((i + DX[o]) * B - px, (j + DY[o]) * B - py) < hyp((i + DX[b]) * B - px, (j + DY[b]) * B - py) ? o : b, ds[0]);
      const cls = W.edge(i, j, d), p = lanePoint(i, j, d, cls, 0, 60);
      if (vehicles.some(o => Math.abs(o.x - p.x) < 60 && Math.abs(o.y - p.y) < 60)) continue;
      const fbi = G.wanted.level >= 5 && rand() < .45, v = spawnVehicle(fbi ? "fbi" : "police", p.x, p.y, Math.atan2(DY[d], DX[d]), fbi ? { color: "#16181c" } : {});
      if (bodyBlocked(v, v.x, v.y, v.a)) { vehicles.splice(vehicles.indexOf(v), 1); continue; }
      v.driver = "cop"; v.crew = fbi ? 3 : G.wanted.level >= 3 ? 2 : 1 + (rand() < .5 ? 1 : 0); v.siren = true; v.fbi = fbi;
      startTraffic(v, i, j, d, 0, "cop");
      v.ai.goal = { x: px, y: py };
      v.ai.cruise = 330;
      return v;
    }
    return null;
  }
  function copAI(v, dt) {
    const ai = v.ai, p = G.p, tgt = p.car || p, lvl = G.wanted.level;
    const d = hyp(tgt.x - v.x, tgt.y - v.y);
    v.siren = lvl > 0;
    if (!lvl) { // stand down: drive off as traffic
      ai.kind = "traffic"; ai.goal = null; ai.cruise = 160; v.siren = false; return;
    }
    ai.goal = { x: tgt.x, y: tgt.y };
    const onFoot = !p.car;
    if (onFoot && d < 150 && v.crew > 0) { // deploy officers
      throttle(v, 0);
      v.ctl.steer = 0;
      if (speedOf(v) < 40) {
        for (let k = 0; k < v.crew; k++) {
          const side = k ? 1 : -1, ox = v.x - Math.sin(v.a) * 16 * side, oy = v.y + Math.cos(v.a) * 16 * side;
          if (!W.blocked(ox, oy, 5)) spawnPed(ox, oy, v.fbi ? { cop: true, fbi: true, state: "cop", armed: "rifle", hp: 110, look: agentLook() } : { cop: true, state: "cop", armed: lvl >= 2 ? (lvl >= 4 ? "smg" : "pistol") : null });
        }
        v.crew = 0; v.ai = null; v.driver = null; v.parkedCop = true;
      }
      return;
    }
    chase(v, dt, tgt, lvl >= 3 ? 2 : lvl >= 2 ? 1 : 0, "cop");
  }
  function chase(v, dt, tgt, fast, kind) { // pursue a target: straight at it when close, by road when far. fast: 0 tail, 1 ram, 2 all-out
    const ai = v.ai, d = hyp(tgt.x - v.x, tgt.y - v.y), push = fast === true ? 2 : fast || 0;
    if (d < 280) { // direct pursuit
      const lead = clamp(d / 300, 0, .6);
      const tx = tgt.x + (tgt.vx || 0) * lead, ty = tgt.y + (tgt.vy || 0) * lead;
      const da = angDiff(v.a, Math.atan2(ty - v.y, tx - v.x));
      v.ctl.steer = clamp(da * 2.2, -1, 1);
      const tsp = hyp(tgt.vx || 0, tgt.vy || 0);
      const want = push === 2 ? 420 : push === 1 ? (d > 60 ? 340 : Math.max(tsp + 40, 120)) : d > 120 ? 280 : d > 60 ? Math.max(0, tsp - 10) : 0; // at 1 star they sit on your tail and wait for you to stop
      throttle(v, Math.abs(da) > 1.4 ? 120 : want);
      ai.wp.length = 0; ai.prev = { x: v.x, y: v.y };
      ai.direct = true;
    } else {
      if (ai.direct) { // rejoin road network
        const n = W.nearestNode(v.x, v.y, 3), pp = W.nearestPoly(v.x, v.y, 300);
        if (pp && (!n || pp.d < hyp(n[0] * B - v.x, n[1] * B - v.y))) { const keep = { x: v.x, y: v.y, a: v.a }; startPoly(v, pp, kind); Object.assign(v, keep); v.ai.goal = { x: tgt.x, y: tgt.y }; v.ai.cruise = 360; }
        else if (n) { const [i, j] = n, ds = [0, 1, 2, 3].filter(k => W.edge(i, j, k)); if (ds.length) { startTraffic(v, i, j, W.pick(ds, rand()), 0, kind); v.ai.goal = { x: tgt.x, y: tgt.y }; v.ai.cruise = 330; } }
        ai.direct = false;
        return;
      }
      let want = follow(v, dt, ai.cruise);
      const ob = obstacleAhead(v, 90);
      if (ob.who && ob.who !== G.p && ob.who.driver !== "player") want = Math.min(want, Math.max(30, (ob.dist - 30) * 2));
      throttle(v, want);
    }
    const a2 = v.ai;
    if (!a2) return;
    if (speedOf(v) < 8 && Math.abs(v.ctl.gas) > 0) a2.stuckT = (a2.stuckT || 0) + dt; else a2.stuckT = 0;
    if (a2.stuckT > 1.6) { v.ctl.gas = 0; v.ctl.brake = 1; v.ctl.steer = -v.ctl.steer || 1; if (a2.stuckT > 2.8) a2.stuckT = 0; }
  }


  // ---------------------------------------------------------------- gangs (strategy lives in gangs.js)
  const nearPlayer = (o, r) => G && hyp((G.p.car || G.p).x - o.x, (G.p.car || G.p).y - o.y) < r;
  function spawnGangster(g, x, y, o = {}) {
    const p = spawnPed(x, y, { gang: g, look: Gangs.look(g, rand, D.randomLook(rand)), hp: 60, armed: rand() < .85 ? Gangs.gun(g, rand) : null, state: "hang", home: { x, y }, crimeT: 12 + rand() * 30, scanT: rand() * .5, fireT: .4 + rand() * .6, timer: rand() * 3, ...o });
    p.tough = true;
    return p;
  }
  function cornerNear(x, y, r = 2) {
    const n = W.nearestNode(x, y, r);
    if (!n) return null;
    for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]].sort(() => rand() - .5)) {
      const c = { i: n[0], j: n[1], sx, sy }, pos = cornerPos(c);
      if (!W.blocked(pos.x, pos.y, 6) && !W.water(pos.x, pos.y)) return { c, ...pos };
    }
    return null;
  }
  function crewAt(g, x, y, n, o = {}) {
    const at = cornerNear(x, y);
    if (!at || (!o.raid && Gangs.ownerAt(at.x, at.y) !== g)) return [];
    const made = [];
    for (let k = 0; k < n; k++) {
      const ox = at.x + (rand() - .5) * 26, oy = at.y + (rand() - .5) * 26;
      if (W.blocked(ox, oy, 5)) continue;
      made.push(spawnGangster(g, ox, oy, o));
    }
    return made;
  }
  function spawnNotable(n) {
    const at = cornerNear(n.i * B, n.j * B, 4);
    if (!at) return;
    const boss = n.rank === "leader";
    const mob = Gangs.isMafia(n.gang);
    const p = spawnGangster(n.gang, at.x, at.y, { hp: boss ? (mob ? 220 : 200) : 130, armed: boss ? (mob ? "pistol" : "rifle") : "smg", state: "guard", notable: { id: n.id, rank: n.rank, name: n.name } });
    p.look = mob ? { ...p.look, top: boss ? "suit-white" : "suit-black", hat: "fedora", extra: "watch" } : { ...p.look, extra: "chain", hat: boss ? "hat-none" : p.look.hat };
    for (let k = 0; k < (boss ? (mob ? 4 : 3) : 2); k++) {
      const a = k * 2.1 + rand(), gx = at.x + Math.cos(a) * 26, gy = at.y + Math.sin(a) * 26;
      if (!W.blocked(gx, gy, 5)) spawnGangster(n.gang, gx, gy, { state: "guard", hp: mob ? 95 : 80, armed: mob ? (rand() < .5 ? "rifle" : "smg") : rand() < .5 ? "smg" : "shotgun", guard: n.id });
    }
  }
  function spawnSquad(g, px, py) { // a car full of armed gangsters, hunting you
    for (let tries = 0; tries < 6; tries++) {
      const ang = rand() * Math.PI * 2, dist = G.viewR + 200 + rand() * 300;
      const x = px + Math.cos(ang) * dist, y = py + Math.sin(ang) * dist;
      const node = W.nearestNode(x, y, 3), d0 = Gangs.GANGS[g];
      let v = null;
      if (node) {
        const [i, j] = node, ds = [0, 1, 2, 3].filter(d => W.edge(i, j, d));
        if (!ds.length) continue;
        const d = W.pick(ds, rand()), cls = W.edge(i, j, d), q = lanePoint(i, j, d, cls, 0, 60);
        if (vehicles.some(o => Math.abs(o.x - q.x) < 60 && Math.abs(o.y - q.y) < 60)) continue;
        v = spawnVehicle(d0.car, q.x, q.y, Math.atan2(DY[d], DX[d]), { color: d0.carColor });
        if (bodyBlocked(v, v.x, v.y, v.a)) { vehicles.splice(vehicles.indexOf(v), 1); continue; }
        startTraffic(v, i, j, d, 0, "gang");
      } else {
        const pp = W.nearestPoly(x, y, 500);
        if (!pp || W.miniAt(pp.x, pp.y, 40) || vehicles.some(o => Math.abs(o.x - pp.x) < 60 && Math.abs(o.y - pp.y) < 60)) continue;
        v = spawnVehicle(d0.car, pp.x, pp.y, 0, { color: d0.carColor });
        startPoly(v, pp, "gang");
      }
      const lvl = Gangs.war(g);
      v.driver = "npc"; v.gang = g; v.squad = true; v.crew = lvl >= 3 ? 3 : 2;
      v.npcLook = Gangs.look(g, rand, D.randomLook(rand)); v.npcArmed = lvl >= 3 ? "smg" : Gangs.gun(g, rand);
      v.ai.goal = { x: px, y: py }; v.ai.cruise = 330;
      return v;
    }
    return null;
  }
  function gangCarAI(v, dt) {
    const ai = v.ai, g = v.gang, lvl = g ? Gangs.war(g) : 0, pl = G.p, tgt = pl.car || pl;
    if (lvl < (Gangs.isMafia(g) ? 3 : 2) || pl.dead || (G.S && G.S.inside)) { ai.kind = "traffic"; ai.goal = null; ai.cruise = 170; return; }
    const d = hyp(tgt.x - v.x, tgt.y - v.y);
    if (d < 170 && v.crew > 0 && (!pl.car || speedOf(pl.car) < 60)) { // pile out and fight
      throttle(v, 0); v.ctl.steer = 0;
      if (speedOf(v) < 40) {
        for (let k = 0; k < v.crew; k++) {
          const side = k % 2 ? 1 : -1, ox = v.x - Math.sin(v.a) * 16 * side + Math.cos(v.a) * (k > 1 ? -14 : 0), oy = v.y + Math.cos(v.a) * 16 * side + Math.sin(v.a) * (k > 1 ? -14 : 0);
          if (!W.blocked(ox, oy, 5)) spawnGangster(g, ox, oy, { grudge: true, squad: true, armed: lvl >= 3 ? (rand() < .5 ? "smg" : "shotgun") : Gangs.gun(g, rand), scanT: 0 });
        }
        v.crew = 0; v.ai = null; v.driver = null;
      }
      return;
    }
    if (d < 260 && pl.car && v.crew > 0) { // drive-by
      ai.shootT = (ai.shootT || 0) - dt;
      if (ai.shootT <= 0) { ai.shootT = .45 + rand() * .5; fire({ x: v.x, y: v.y, gang: g, vehicle: v }, v.npcArmed || "pistol", Math.atan2(tgt.y - v.y, tgt.x - v.x) + (rand() - .5) * .4); }
    }
    ai.goal = { x: tgt.x, y: tgt.y };
    chase(v, dt, tgt, true, "gang");
  }
  function driveOff(v) { // a carjacker puts his foot down
    const keep = { x: v.x, y: v.y, a: v.a }, n = W.nearestNode(v.x, v.y, 2);
    if (n) {
      const [i, j] = n, ds = [0, 1, 2, 3].filter(k => W.edge(i, j, k));
      if (ds.length) { const d = ds.reduce((b, o) => Math.abs(angDiff(v.a, Math.atan2(DY[o], DX[o]))) < Math.abs(angDiff(v.a, Math.atan2(DY[b], DX[b]))) ? o : b, ds[0]); startTraffic(v, i, j, d, 0, "traffic"); }
    } else { const pp = W.nearestPoly(v.x, v.y, 300); if (pp) startPoly(v, pp, "traffic"); }
    Object.assign(v, keep);
    if (v.ai) { v.ai.panic = 12; v.ai.cruise = 250; }
  }
  function policeResponse(x, y, chance, gang) { // a patrol pair comes to deal with the gang
    if (gang && Gangs.isMafia(gang)) return; // the Family has friends in the department
    if (rand() > chance || G.wanted.level || peds.filter(p => p.state === "copgang").length >= 4) return;
    for (let tries = 0; tries < 5; tries++) {
      const a = rand() * Math.PI * 2, at = cornerNear(x + Math.cos(a) * 380, y + Math.sin(a) * 380, 2);
      if (!at) continue;
      for (let k = 0; k < 2; k++) spawnPed(at.x + k * 12, at.y, { cop: true, state: "copgang", armed: "pistol", weapon: "pistol", scene: { x, y }, scanT: 0, fireT: 1, timer: 0, hp: 80 });
      return;
    }
  }
  function nearestCivilian(p, r) {
    let best = null, bd = r;
    for (const o of peds) { if (o.dead || o.cop || o.gang || o.state === "fare") continue; const d = hyp(o.x - p.x, o.y - p.y); if (d < bd) { bd = d; best = o; } }
    return best;
  }
  function pickFoe(p) {
    const g = p.gang, pl = G.p, pt = pl.car || pl;
    if (p.disguised && !p.revealed) return !pl.dead && !(G.S && G.S.inside) ? pt : null; // on a job: only you
    let best = null, bd = 1e9;
    const consider = (o, d) => { if (d < bd) { bd = d; best = o; } };
    if (!pl.dead && !(G.S && G.S.inside)) {
      const d = hyp(pt.x - p.x, pt.y - p.y), lvl = Gangs.war(g);
      const range = p.grudge ? 520 : p.squad ? 650 : lvl >= 2 ? 380 : lvl >= 1 && Gangs.ownerAt(pt.x, pt.y) === g ? 330 : p.guard || p.notable ? (lvl >= 1 ? 300 : 0) : 0;
      if (d < range) consider(pt, d * (p.grudge ? .5 : 1));
    }
    for (const o of peds) {
      if (o === p || o.dead) continue;
      const dx = o.x - p.x, dy = o.y - p.y;
      if (Math.abs(dx) > 340 || Math.abs(dy) > 340) continue;
      const d = hyp(dx, dy);
      if (o.gang && o.gang !== g) { if (d < 300) consider(o, d * (p.alert === o.gang ? .6 : 1)); }
      else if (o.cop && !o.gang && (o.state === "copgang" || (o.state === "cop" && p.alertCop)) && d < 290) consider(o, d * 1.1);
      else if (o === p.victim) consider(o, d * .3);
    }
    return best;
  }
  function gangFight(p, foe, dt) {
    const d = hyp(foe.x - p.x, foe.y - p.y), wp = p.armed && D.weapons[p.armed];
    if (p.disguised && !p.revealed) { // a hitman strolls up like any pedestrian, then draws
      if (d > 72 && !(G.p.car && foe === G.p.car && d < 140)) { p.weapon = null; moveTo(p, foe.x, foe.y, 44, dt); p.running = false; return; }
      p.revealed = true; p.fireT = .25;
      if (foe === G.p || foe === G.p.car) G.emit("notice", "Hitman! The Godfather sends his regards.");
    }
    p.weapon = p.armed || null;
    p.a = Math.atan2(foe.y - p.y, foe.x - p.x);
    if (wp) {
      const ideal = Math.min(wp.range * .5, foe === G.p.car ? 150 : 210);
      if (d > ideal) { moveTo(p, foe.x, foe.y, 92, dt); p.running = true; } else { p.moving = false; p.running = false; }
      p.a = Math.atan2(foe.y - p.y, foe.x - p.x);
      p.fireT -= dt;
      if (p.fireT <= 0 && d < wp.range * .9) {
        p.fireT = (wp.auto ? .42 : wp.pellets ? 1.2 : .8) + rand() * .7;
        fire({ x: p.x, y: p.y, ped: p, gang: p.gang }, p.armed, p.a + (rand() - .5) * (.1 + d / 1500));
      }
    } else if (d > 14) { moveTo(p, foe.x, foe.y, 100, dt); p.running = true; }
    else {
      p.moving = false; p.fireT -= dt;
      if (p.fireT <= 0) { p.fireT = .65; p.punch = .2; if (foe === G.p) G.hurtPlayer(6, p); else if (!foe.M) damagePed(foe, 9, "gang:" + p.gang, p.a, 50); G.emit("punch", p); }
    }
  }
  function startCrime(p) {
    p.crimeT = 20 + rand() * 35;
    const r = rand();
    if (r < .45) { const v = nearestCivilian(p, 230); if (v) { p.victim = v; p.state = "mug"; } }
    else if (r < .75) {
      const car = vehicles.find(v => v.driver === "npc" && v.ai && v.ai.kind === "traffic" && !v.gang && !v.squad && hyp(v.x - p.x, v.y - p.y) < 220 && speedOf(v) < 50);
      if (car) { p.jackCar = car; p.state = "jack"; }
    } else if (r < .87) {
      const v = nearestCivilian(p, 260);
      if (v) { p.victim = v; p.scanT = 0; scare(p.x, p.y, 280, p); policeResponse(p.x, p.y, .6, p.gang); }
    }
  }
  function gangHurt(p, by) {
    if (by === "player") {
      p.grudge = true; p.scanT = 0;
      if (GANGS_ON()) Gangs.hurt(p, by);
      for (const o of peds) if (o.gang === p.gang && !o.dead && hyp(o.x - p.x, o.y - p.y) < 360) { o.grudge = true; o.scanT = 0; }
    } else if (by === "cop") { p.alertCop = true; p.scanT = 0; }
    else if (typeof by === "string" && by.startsWith("gang:")) { p.alert = by.slice(5); p.scanT = 0; }
    if (p.state === "mug" || p.state === "jack") p.state = "hang";
  }
  function gangAI(p, dt) {
    p.punch = Math.max(0, p.punch - dt);
    if (p.victim && p.victim.dead) p.victim = null;
    p.scanT -= dt;
    if (p.scanT <= 0) { p.scanT = .35 + rand() * .3; p.foe = pickFoe(p); }
    const f = p.foe;
    if (f && (f.dead || (f === G.p && (G.p.dead || G.p.car)) || (f === G.p.car && G.p.car !== f) || (G.S && G.S.inside && (f === G.p || f === G.p.car)))) p.foe = null;
    if (p.foe) { gangFight(p, p.foe, dt); return; }
    p.running = false; p.weapon = null;
    if (p.hp < 18) { // badly hurt next to a cop: arrested
      const cop = peds.find(o => o.cop && !o.dead && hyp(o.x - p.x, o.y - p.y) < 45);
      if (cop) { Gangs.arrested(p); p.removeMe = true; return; }
    }
    switch (p.state) {
      case "hang": case "guard": {
        const h = p.home || p;
        if (hyp(h.x - p.x, h.y - p.y) > 24) moveTo(p, h.x, h.y, 32, dt);
        else {
          p.moving = false; p.timer -= dt;
          if (p.timer <= 0) { p.timer = 2 + rand() * 4; p.a = rand() * 6.28; if (p.state === "hang" && rand() < .3) p.home = { x: h.x + (rand() - .5) * 30, y: h.y + (rand() - .5) * 30 }; }
        }
        if (p.state === "hang" && !p.notable && !p.guard && !Gangs.isMafia(p.gang) && !(G.S && G.S.inside)) { p.crimeT -= dt; if (p.crimeT <= 0) startCrime(p); }
        break;
      }
      case "collect": racketStep(p, dt); break;
      case "raid": {
        const t = p.raidTo;
        if (!t || hyp(t.x - p.x, t.y - p.y) < 20) { p.state = "hang"; p.home = { x: p.x, y: p.y }; break; }
        moveTo(p, t.x, t.y, 75, dt); p.running = true;
        break;
      }
      case "mug": {
        const v = p.victim;
        if (!v || hyp(v.x - p.x, v.y - p.y) > 420) { p.state = "hang"; p.victim = null; break; }
        const d = moveTo(p, v.x, v.y, 82, dt); p.running = true;
        if (d < 14) {
          p.punch = .2; damagePed(v, 6, "gang:" + p.gang, p.a, 70);
          if (!v.dead) { v.state = "flee"; v.timer = 8; v.threat = p; }
          Gangs.crime(p.gang, "mugging", p.x, p.y, true);
          p.victim = null; p.state = "hang"; policeResponse(p.x, p.y, .35, p.gang);
        }
        break;
      }
      case "jack": {
        const v = p.jackCar;
        if (!v || v.dead || v.driver !== "npc" || hyp(v.x - p.x, v.y - p.y) > 320) { p.state = "hang"; p.jackCar = null; break; }
        const d = moveTo(p, v.x, v.y, 96, dt); p.running = true;
        if (d < 26 && speedOf(v) < 70) {
          bail(v, true);
          v.driver = "npc"; v.gang = p.gang; v.npcLook = p.look; v.npcArmed = p.armed;
          driveOff(v);
          Gangs.crime(p.gang, "carjacking", p.x, p.y, !nearPlayer(p, 700));
          p.removeMe = true;
          policeResponse(v.x, v.y, .4, p.gang);
        }
        break;
      }
      default: p.state = "hang"; p.home = { x: p.x, y: p.y };
    }
  }
  function copGangAI(p, dt) { // officers sent to a gang incident
    if (G.wanted.level) { p.state = "cop"; return; }
    p.scanT -= dt;
    if (p.scanT <= 0) {
      p.scanT = .5;
      let best = null, bd = 460;
      for (const o of peds) if (o.gang && !o.dead) { const d = hyp(o.x - p.x, o.y - p.y); if (d < bd) { bd = d; best = o; } }
      p.foe = best;
    }
    p.weapon = p.armed;
    const f = p.foe;
    if (f && !f.dead) {
      const d = hyp(f.x - p.x, f.y - p.y);
      p.a = Math.atan2(f.y - p.y, f.x - p.x);
      if (d > 150) { moveTo(p, f.x, f.y, 92, dt); p.running = true; } else { p.moving = false; p.running = false; }
      p.fireT -= dt;
      if (p.fireT <= 0 && d < 380) { // agents are trained marksmen; patrol officers aren't
        p.fireT = p.fbi ? .5 + rand() * .5 : .9 + rand() * .8;
        fire({ x: p.x, y: p.y, ped: p, cop: true, fbi: p.fbi }, p.armed, p.a + (rand() - .5) * (p.fbi ? .06 + d / 2500 : .2 + d / 1000));
      }
      return;
    }
    p.timer -= dt;
    if (p.scene && hyp(p.scene.x - p.x, p.scene.y - p.y) > 40 && p.timer > -25) { moveTo(p, p.scene.x, p.scene.y, 80, dt); p.running = true; }
    else if (p.timer < -10 || !p.scene) { p.state = "walk"; p.leave = 1; snapCorner(p); }
    else p.moving = false;
  }
  function gangPopulate(px, py) {
    const low = G.S && G.S.lowSpec, here = Gangs.ownerAt(px, py);
    const live = peds.filter(p => p.gang && !p.dead);
    // street crews in their turf, placed out of sight in the spawn ring
    const want = here ? (low ? 5 : 8) : 0;
    if (live.filter(p => !p.notable && !p.guard).length < want + 3) {
      const ang = rand() * Math.PI * 2, dist = G.viewR * (.75 + rand() * .45), x = px + Math.cos(ang) * dist, y = py + Math.sin(ang) * dist;
      const g = Gangs.ownerAt(x, y);
      if (g && live.filter(p => p.gang === g && !p.notable && !p.guard).length < (g === here ? want : 4)) crewAt(g, x, y, 2 + (rand() < .5 ? 1 : 0));
    }
    // notable gangsters at their hangouts
    for (const n of Gangs.notables()) {
      if (!n.alive || hyp(n.i * B - px, n.j * B - py) > G.viewR + 260) continue;
      if (!peds.some(p => p.notable && p.notable.id === n.id)) spawnNotable(n);
    }
    // the Godfather's hitmen: they look like anyone else until they draw
    const mob = Gangs.IDS.find(g => Gangs.isMafia(g)), mlvl = mob ? Gangs.war(mob) : 0;
    hitT -= .8;
    if (mlvl >= 1 && hitT <= 0) {
      const have = peds.filter(p => p.disguised && !p.dead).length;
      if (have < (mlvl >= 2 ? 2 : 1)) {
        const ang = rand() * Math.PI * 2, at = cornerNear(px + Math.cos(ang) * G.viewR * .95, py + Math.sin(ang) * G.viewR * .95, 2);
        if (at) spawnGangster(mob, at.x, at.y, { look: D.randomLook(rand), disguised: true, squad: true, grudge: true, armed: "pistol", hp: 75, scanT: 0 });
      }
      hitT = [0, 90, 55, 35][mlvl] + rand() * 30;
    }
    // hit squads when a gang is at war with you
    for (const g of Gangs.IDS) {
      const lvl = Gangs.war(g);
      squadT[g] = (squadT[g] || 0) - .8;
      if (lvl < (Gangs.isMafia(g) ? 3 : 2) || squadT[g] > 0) continue;
      const have = vehicles.filter(v => v.ai && v.ai.kind === "gang" && v.gang === g).length;
      if (have < (lvl >= 3 ? 2 : 1) && spawnSquad(g, px, py)) squadT[g] = lvl >= 3 ? 16 : 28;
    }
    // some traffic in a gang's turf is gang cars (only repainted out of sight)
    for (const v of vehicles) {
      if (v.gangRolled || !v.ai || v.ai.kind !== "traffic" || v.driver !== "npc" || hyp(v.x - px, v.y - py) < G.viewR * .8) continue;
      v.gangRolled = true;
      const g = Gangs.ownerAt(v.x, v.y);
      if (g && rand() < .14) { const d0 = Gangs.GANGS[g]; v.gang = g; v.color = d0.carColor; v.npcLook = Gangs.look(g, rand, D.randomLook(rand)); v.npcArmed = Gangs.gun(g, rand); }
    }
    // the Family collects protection money from the shops in its turf
    racketT -= .8;
    if (racketT <= 0) { racketT = 60 + rand() * 70; startRacket(px, py); }
    // turf wars: a rival crew raids the block you're on
    raidT -= .8;
    if (raidT <= 0) { raidT = 55 + rand() * 70; borderRaid(px, py); }
  }
  const RACKET_NAMES = ["Rossi's Trattoria", "the Lucky Dragon Bar", "Golden Mile Jewellers", "Vito's Barbershop", "the Sapphire Lounge", "Marlowe Dry Cleaners", "Bella Notte Bakery", "the Corner Deli", "Uptown Pawn & Gold", "Club Velvet", "the Harbor Grill", "Sal's Shoe Repair"];
  function startRacket(px, py) {
    const mob = Gangs.IDS.find(g => Gangs.isMafia(g));
    if (!mob || Gangs.ownerAt(px, py) !== mob || peds.some(p => p.job && !p.dead)) return;
    const shops = []; // storefronts with a sign, and the Family's turf venues, a short walk from you
    W.eachLotNear(px, py, G.viewR * 1.3, G.viewR * 1.3, L => {
      for (const b of L.buildings) if (b.sign && b.sign.length < 16 && b.sign !== "CASINO") {
        const x = b.x + b.w / 2, y = b.y + b.h + 10, d = hyp(x - px, y - py);
        if (d > 140 && d < G.viewR * 1.2 && !W.blocked(x, y, 5) && W.roadAt(x, y + 44) && Gangs.ownerAt(x, y) === mob) shops.push({ x, y, name: b.sign.charAt(0) + b.sign.slice(1).toLowerCase() });
      }
    });
    if (shops.length < 3) W.eachLotNear(px, py, G.viewR * 1.2, G.viewR * 1.2, L => { // any frontage: a bar, a trattoria, a jeweller…
      for (const b of L.buildings) {
        if (b.w < 40 || b.h < 40) continue;
        const x = b.x + b.w / 2, y = b.y + b.h + 10, d = hyp(x - px, y - py);
        if (d > 140 && d < G.viewR * 1.15 && !W.blocked(x, y, 5) && W.roadAt(x, y + 44) && Gangs.ownerAt(x, y) === mob) shops.push({ x, y, name: RACKET_NAMES[Math.floor(W.hash(Math.floor(b.x), Math.floor(b.y), 77) * RACKET_NAMES.length)] });
      }
    });
    for (const v of W.places) if (["food", "mart", "clothes", "guns", "spray", "dealer"].includes(v.service) && Gangs.ownerAt(v.x, v.y) === mob) { const d = hyp(v.x - px, v.y - py); if (d > 140 && d < G.viewR * 1.3) shops.push({ x: v.x, y: v.y + 6, name: v.name }); }
    if (!shops.length) return;
    const shop = W.pick(shops, rand());
    // start at the street corner nearest the shop, then follow the sidewalk to its door
    let walk = null;
    for (let k = 4; k < 40 && !walk; k += 2) if (!W.blocked(shop.x, shop.y + k, 5) && W.blocked(shop.x, shop.y + k + 8, 5) === false && W.roadAt(shop.x, shop.y + k + 14)) walk = { x: shop.x, y: shop.y + k };
    walk = walk || { x: shop.x, y: shop.y + 16 };
    const at = cornerNear(shop.x, walk.y + 30, 2);
    if (!at || hyp(at.x - px, at.y - py) < 120) return;
    const job = { shop, walk, phase: "walk", t: 0, walkT: 0, amount: 150 + Math.floor(rand() * 450), crew: [] };
    for (let k = 0; k < 2; k++) job.crew.push(spawnGangster(mob, at.x + k * 14, at.y, { state: "collect", job, armed: "pistol", hp: 70 }));
  }
  function racketStep(p, dt) { // one of the collectors: walk up, shake down, leave with the envelope
    const job = p.job, shop = job.shop, lead = job.crew.find(c => !c.dead) === p;
    if (job.phase === "walk") {
      job.walkT += lead ? dt : 0;
      if (job.walkT > 30) { job.phase = "leave"; return; } // couldn't get there: give up
      if (!p.onWalk) { if (moveTo(p, job.walk.x + (lead ? -10 : 12), job.walk.y, 46, dt) < 6) p.onWalk = true; p.running = false; return; }
      const d = moveTo(p, shop.x + (lead ? -10 : 12), shop.y + 6, 46, dt); p.running = false;
      if (d < 8 && lead) {
        job.phase = "talk"; job.t = 3.5;
        job.keeper = spawnPed(shop.x, shop.y - 2, { state: "stand", timer: 99, keeper: true });
        job.keeper.a = Math.PI / 2;
        if (nearPlayer(p, 650)) G.emit("notice", "Giorno collectors are leaning on " + shop.name + " for protection money");
      }
      return;
    }
    const k = job.keeper;
    if (job.phase === "talk") {
      if (k && !k.dead) p.a = Math.atan2(k.y - p.y, k.x - p.x);
      p.moving = false;
      if (!lead) return;
      job.t -= dt;
      if (job.t > 0) return;
      if (!k || k.dead) { job.phase = "leave"; return; }
      if (rand() < .78) { // pays up
        p.bag = job.amount; job.paid = true;
        k.state = "flee"; k.timer = .8; k.leave = 1; k.threat = p;
        Gangs.take(job.amount, "protection");
        if (nearPlayer(p, 650)) G.emit("notice", shop.name + " paid the Family $" + job.amount);
      } else { // refuses: a beating and a broken window
        for (const c of job.crew) { c.punch = .25; }
        damagePed(k, 18, "gang:" + p.gang, p.a, 80);
        if (!k.dead) { k.state = "flee"; k.timer = 8; k.threat = p; }
        fire({ x: p.x, y: p.y, ped: p, gang: p.gang }, "pistol", -Math.PI / 2);
        scare(shop.x, shop.y, 260, p);
        Gangs.crime(p.gang, "robbery", shop.x, shop.y, true);
        if (nearPlayer(p, 650)) G.emit("notice", "The owner of " + shop.name + " refused to pay. Bad idea.");
      }
      job.phase = "leave";
      return;
    }
    // leave: walk off, away from you, and vanish out of sight
    const pl = G.p.car || G.p, away = Math.atan2(p.y - pl.y, p.x - pl.x);
    moveTo(p, p.x + Math.cos(away) * 60, p.y + Math.sin(away) * 60, 50, dt);
    if (hyp(p.x - pl.x, p.y - pl.y) > G.viewR + 120) p.removeMe = true;
  }
  function borderRaid(px, py) {
    const def = Gangs.ownerAt(px, py);
    const rivals = Gangs.IDS.filter(g => g !== def);
    // rivals who hold turf within ~2 cells of here
    const near = rivals.filter(g => { for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) if (Gangs.ownerAt(px + a * Gangs.CELL * B, py + b * Gangs.CELL * B) === g) return true; return false; });
    if (!near.length || rand() < .35) return;
    const att = W.pick(near, rand());
    if (Gangs.isMafia(att)) return;
    const ang = rand() * Math.PI * 2, x = px + Math.cos(ang) * G.viewR * .9, y = py + Math.sin(ang) * G.viewR * .9;
    const target = cornerNear(px + (rand() - .5) * 200, py + (rand() - .5) * 200, 2) || { x: px, y: py };
    const raiders = crewAt(att, x, y, 3 + (rand() < .5 ? 1 : 0), { raid: true, state: "raid", raidTo: { x: target.x, y: target.y }, armed: Gangs.gun(att, rand) });
    if (!raiders.length) return;
    if (def) crewAt(def, target.x + 60, target.y + 40, 2);
    G.emit("notice", "Gang war! " + Gangs.GANGS[att].name + " are moving on " + (def ? Gangs.GANGS[def].name + " turf" : "this block"));
    policeResponse(target.x, target.y, .5);
  }

  // ---------------------------------------------------------------- the FBI
  const agentLook = () => ({ ...D.randomLook(rand), top: "suit-black", glasses: "shades", hat: "hat-none", extra: "extra-none" });
  function spawnAgents(x, y, n, o = {}) { // agents on foot, sent at the gangsters around (x, y)
    const made = [];
    for (let k = 0; k < n * 3 && made.length < n; k++) {
      const ox = x + (rand() - .5) * 120, oy = y + (rand() - .5) * 120;
      if (W.blocked(ox, oy, 6) || W.water(ox, oy)) continue;
      made.push(spawnPed(ox, oy, { cop: true, fbi: true, state: "copgang", armed: "rifle", weapon: "rifle", look: agentLook(), hp: 150, scene: { x, y }, scanT: 0, fireT: .8 + rand(), timer: 0, ...o }));
    }
    return made;
  }
  function spawnFedCar(x, y, a) { // a parked Bureau SUV, lights flashing
    const v = spawnVehicle("fbi", x, y, a, { color: "#16181c" });
    v.siren = true; v.fbi = true; v.persistent = true;
    return v;
  }
  function spawnBagman(pts) { // a Giorno car carrying the casino's take, driving a fixed route
    const a = Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x), gg = typeof Gangs !== "undefined" ? Gangs.GANGS.giorno : {};
    const v = spawnVehicle(gg.car || "phantom", pts[0].x, pts[0].y, a, { color: gg.carColor || "#1b1c1f" });
    v.driver = "racer"; v.persistent = true; v.bagman = true;
    v.ai = { kind: "racer", points: pts, k: 1, skill: .72, offset: 0, band: 1 };
    return v;
  }

  // ---------------------------------------------------------------- racers
  function racerAI(v, dt) {
    const ai = v.ai, pts = ai.points;
    if (ai.done) { throttle(v, 0); return; }
    if (G.race && G.race.phase !== "run") { throttle(v, 0); v.ctl.hand = 1; return; }
    let k = ai.k;
    while (k < pts.length - 1 && hyp(pts[k].x - v.x, pts[k].y - v.y) < 60) k++;
    ai.k = k;
    const off = ai.offset;
    const a = pts[Math.max(0, k - 1)], b = pts[k];
    const seg = Math.atan2(b.y - a.y, b.x - a.x);
    const look = 40 + speedOf(v) * .35;
    const abx = b.x - a.x, aby = b.y - a.y, len = hyp(abx, aby) || 1;
    const tproj = clamp(((v.x - a.x) * abx + (v.y - a.y) * aby) / (len * len), 0, 1) * len + look;
    let tx, ty;
    if (tproj < len || k >= pts.length - 1) { const t = Math.min(tproj, len); tx = a.x + abx * t / len - Math.sin(seg) * off; ty = a.y + aby * t / len + Math.cos(seg) * off; }
    else { const c = pts[k + 1], l2 = hyp(c.x - b.x, c.y - b.y) || 1, t = Math.min(tproj - len, l2), s2 = Math.atan2(c.y - b.y, c.x - b.x); tx = b.x + (c.x - b.x) * t / l2 - Math.sin(s2) * off; ty = b.y + (c.y - b.y) * t / l2 + Math.cos(s2) * off; }
    const da = angDiff(v.a, Math.atan2(ty - v.y, tx - v.x));
    v.ctl.steer = clamp(da * 2.8, -1, 1);
    let want = v.M.max * ai.skill;
    // look ahead along the route for the sharpest bend within braking distance
    const sp0 = speedOf(v);
    let acc = hyp(b.x - v.x, b.y - v.y), prevA = seg;
    for (let m = k; m < pts.length - 1 && acc < 520; m++) {
      const q0 = pts[m], q1 = pts[m + 1], segLen = hyp(q1.x - q0.x, q1.y - q0.y);
      // compare headings over ~120 units so gentle spline curves add up
      let n2 = m + 1, run = segLen;
      while (n2 < pts.length - 1 && run < 120) { run += hyp(pts[n2 + 1].x - pts[n2].x, pts[n2 + 1].y - pts[n2].y); n2++; }
      const ah = Math.atan2(pts[n2].y - q0.y, pts[n2].x - q0.x);
      const turn = Math.abs(angDiff(prevA, ah));
      if (turn > .35) {
        const corner = 140 + (1 - Math.min(1, turn / 1.6)) * 230;
        const brakeD = (sp0 * sp0 - corner * corner) / (2 * 380);
        if (acc < Math.max(50, brakeD + 40)) want = Math.min(want, corner);
      }
      if (m === k) prevA = Math.atan2(q1.y - q0.y, q1.x - q0.x);
      acc += segLen;
    }
    if (Math.abs(da) > .6) want = Math.min(want, 150);
    want *= ai.band || 1;
    if (v.bagman) { // a courier on public roads: follows the car ahead rather than ramming it, and pushes past a blockage
      const sp = speedOf(v), ob = obstacleAhead(v, 50 + sp * .8);
      ai.wait = ob.who && sp < 12 ? (ai.wait || 0) + dt : Math.max(0, (ai.wait || 0) - dt * 2);
      if (ob.who && ai.wait < 3.5) want = Math.min(want, Math.max(0, (ob.dist - 24) * 1.6));
      else if (ai.wait > 6) ai.wait = 0;
    }
    throttle(v, want);
    v.ctl.hand = 0;
    if (speedOf(v) < 10 && v.ctl.gas) ai.stuckT = (ai.stuckT || 0) + dt; else ai.stuckT = 0;
    if (ai.stuckT > 1.5) { v.ctl.gas = 0; v.ctl.brake = 1; v.ctl.steer = -v.ctl.steer || 1; if (ai.stuckT > 2.6) ai.stuckT = 0; }
  }

  // ---------------------------------------------------------------- pedestrians
  function spawnPed(x, y, o = {}) {
    const p = { id: "p" + uid++, x, y, a: rand() * 6.28, vx: 0, vy: 0, hp: o.cop ? 70 : 40, look: o.look || D.randomLook(rand), state: "walk", moving: false, running: false, phase: rand() * 6, timer: 0, punch: 0, fireT: 0, tough: rand() < .22, ...o };
    peds.push(p);
    return p;
  }
  function cornerPos(c) { const h = W.nodeHW(c.i, c.j) + 8; return { x: c.i * B + c.sx * h, y: c.j * B + c.sy * h }; }
  function nextCorner(p) {
    const c = p.corner, opts = [];
    if (W.edge(c.i, c.j, c.sx > 0 ? 0 : 2)) for (let k = 0; k < 3; k++) opts.push({ i: c.i + c.sx, j: c.j, sx: -c.sx, sy: c.sy });
    if (W.edge(c.i, c.j, c.sy > 0 ? 1 : 3)) for (let k = 0; k < 3; k++) opts.push({ i: c.i, j: c.j + c.sy, sx: c.sx, sy: -c.sy });
    opts.push({ i: c.i, j: c.j, sx: -c.sx, sy: c.sy }, { i: c.i, j: c.j, sx: c.sx, sy: -c.sy });
    const prev = p.prevCorner;
    let choices = opts.filter(o => !prev || o.i !== prev.i || o.j !== prev.j || o.sx !== prev.sx || o.sy !== prev.sy);
    if (!choices.length) choices = opts;
    p.prevCorner = c;
    p.corner = W.pick(choices, rand());
    p.target = cornerPos(p.corner);
  }
  // sidewalk walkers: along the pavement beside a curved road, picking a new road at each junction
  function sidePos(w) { const q = W.walkPoly(w.p, w.t), o = W.HW[w.p.cls] + W.SIDEWALK / 2 + 1; return { x: q.x - q.uy * o * w.side, y: q.y + q.ux * o * w.side }; }
  function snapSide(p) {
    const np = W.nearestPoly(p.x, p.y, 400);
    if (!np || np.p.cls === 3 || np.p.kind) return false;
    const cm = W.cumOf(np.p), a = np.p.pts[np.k - 1], t = cm[np.k - 1] + Math.hypot(np.x - a.x, np.y - a.y);
    const q = W.walkPoly(np.p, t), side = (p.x - q.x) * -q.uy + (p.y - q.y) * q.ux >= 0 ? 1 : -1;
    p.walk = { p: np.p, t, side, fwd: rand() < .5 };
    p.corner = null; p.target = sidePos(p.walk); p.state = "walk";
    return true;
  }
  function nextSide(p) {
    const w = p.walk, len = W.cumOf(w.p)[w.p.pts.length - 1];
    w.t += w.fwd ? 60 : -60;
    if (w.t > len - 24 || w.t < 24) { // at a junction: carry on along another road
      const key = w.fwd ? w.p.b : w.p.a, n = W.pnodes.get(key), opts = n ? n.adj.filter(o => o.p !== w.p && o.p.cls < 3 && !o.p.kind) : [];
      if (opts.length && rand() < .85) { const o = W.pick(opts, rand()); w.p = o.p; w.fwd = o.fwd; w.t = o.fwd ? 30 : W.cumOf(o.p)[o.p.pts.length - 1] - 30; if (rand() < .3) w.side = -w.side; }
      else { w.fwd = !w.fwd; w.t = clamp(w.t, 24, len - 24); }
    }
    p.target = sidePos(w);
  }
  function snapCorner(p) {
    const n = W.nearestNode(p.x, p.y, 2);
    if (!n && snapSide(p)) return;
    if (!n) { p.state = "stand"; return; }
    p.walk = null;
    p.corner = { i: n[0], j: n[1], sx: p.x >= n[0] * B ? 1 : -1, sy: p.y >= n[1] * B ? 1 : -1 };
    p.target = cornerPos(p.corner);
    p.prevCorner = null;
    p.state = "walk";
  }
  function moveTo(p, tx, ty, speed, dt) {
    const dx = tx - p.x, dy = ty - p.y, d = hyp(dx, dy);
    if (d < 1) { p.moving = false; return 0; }
    let a = Math.atan2(dy, dx);
    const step = Math.min(d, speed * dt);
    for (const off of [0, .5, -.5, 1, -1, 1.6, -1.6]) {
      const aa = a + off, nx = p.x + Math.cos(aa) * step, ny = p.y + Math.sin(aa) * step;
      if (!W.blocked(nx, ny, 4)) { p.x = nx; p.y = ny; p.a = aa; p.moving = true; return d; }
    }
    p.moving = false;
    return d;
  }
  // a car bearing down on someone: most leap clear, sideways to its path; a few freeze
  function diveFrom(p, v, dt) {
    if (p.dive > 0) {
      const nx = p.x + p.dvx * dt, ny = p.y + p.dvy * dt;
      if (!W.blocked(nx, ny, 4) && !W.water(nx, ny)) { p.x = nx; p.y = ny; }
      p.a = Math.atan2(p.dvy, p.dvx); p.moving = true; p.running = true;
      p.dive -= dt;
      return true;
    }
    if (p.freeze > 0) { p.freeze -= dt; return false; }
    const sp = speedOf(v);
    if (sp < 50) return false;
    const dx = p.x - v.x, dy = p.y - v.y;
    if (Math.abs(dx) > 280 || Math.abs(dy) > 280) return false;
    const hx = v.vx / sp, hy = v.vy / sp, along = dx * hx + dy * hy, side = dy * hx - dx * hy;
    if (along < 0 || along > v.M.len / 2 + sp * .6 || Math.abs(side) > v.M.wid / 2 + 14) return false;
    if (rand() < .12) { p.freeze = 1.2; return false; } // frozen in the headlights
    let sgn = Math.abs(side) > 2 ? Math.sign(side) : (rand() < .5 ? 1 : -1);
    const px = -hy, py = hx; // left of the car's path (screen coords)
    if (W.blocked(p.x + px * sgn * 30, p.y + py * sgn * 30, 4)) sgn = -sgn;
    p.dvx = px * sgn * 200; p.dvy = py * sgn * 200; p.dive = .36;
    return true;
  }
  function pedAI(p, dt) {
    p.punch = Math.max(0, p.punch - dt);
    if (p.knock) { // tumbling from a hit
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vx *= Math.exp(-4 * dt); p.vy *= Math.exp(-4 * dt);
      if (W.blocked(p.x, p.y, 3)) { p.x -= p.vx * dt; p.y -= p.vy * dt; p.vx = p.vy = 0; }
      p.knock -= dt;
      if (p.knock <= 0) p.knock = 0;
      return;
    }
    if (p.dead) { p.timer += dt; return; }
    if (p.gang) { gangAI(p, dt); return; }
    if (p.state === "copgang") { copGangAI(p, dt); return; }
    const pl = G.p, plTarget = pl.car || pl;
    if (pl.car && !p.cop && p.state !== "fight" && diveFrom(p, pl.car, dt)) return;
    switch (p.state) {
      case "walk": {
        if (!p.target) { snapCorner(p); if (p.state !== "walk") return; }
        const d = moveTo(p, p.target.x, p.target.y, p.speed || 34, dt);
        p.running = false;
        if (d < 4) { if (p.walk) nextSide(p); else nextCorner(p); }
        // dodge speeding player car
        if (pl.car && speedOf(pl.car) > 120) {
          const dd = hyp(pl.car.x - p.x, pl.car.y - p.y);
          if (dd < 70) { const away = Math.atan2(p.y - pl.car.y, p.x - pl.car.x); const nx = p.x + Math.cos(away) * 90 * dt, ny = p.y + Math.sin(away) * 90 * dt; if (!W.blocked(nx, ny, 4)) { p.x = nx; p.y = ny; } }
        }
        break;
      }
      case "beach": {
        if (!p.target || hyp(p.target.x - p.x, p.target.y - p.y) < 4) {
          p.timer -= dt;
          if (p.timer <= 0) { const t = { x: p.x + (rand() - .5) * 260, y: p.y + (rand() - .5) * 200 }; if (!W.water(t.x, t.y) && W.region(Math.floor(t.x / B), Math.floor(t.y / B)) === "beach") p.target = t; p.timer = 1 + rand() * 4; }
          p.moving = false;
        } else moveTo(p, p.target.x, p.target.y, 26, dt);
        break;
      }
      case "flee": {
        p.timer -= dt;
        const th = p.threat || plTarget;
        const away = Math.atan2(p.y - th.y, p.x - th.x);
        moveTo(p, p.x + Math.cos(away) * 50, p.y + Math.sin(away) * 50, 105, dt);
        p.running = true;
        if (p.timer <= 0) { p.running = false; if (p.beach) { p.state = "beach"; p.target = null; } else snapCorner(p); }
        break;
      }
      case "fight": {
        p.timer -= dt;
        const d = hyp(pl.x - p.x, pl.y - p.y);
        if (pl.car || d > 420 || p.timer <= 0 || G.p.dead) { snapCorner(p); break; }
        if (d > 15) moveTo(p, pl.x, pl.y, 95, dt), p.running = true;
        else { p.a = Math.atan2(pl.y - p.y, pl.x - p.x); p.moving = false; p.fireT -= dt; if (p.fireT <= 0) { p.fireT = .7; p.punch = .2; G.hurtPlayer(5, p); G.emit("punch", p); } }
        break;
      }
      case "cop": {
        const lvl = G.wanted.level, d = hyp(plTarget.x - p.x, plTarget.y - p.y);
        if (!lvl) { p.state = "walk"; p.cop = true; snapCorner(p); p.leave = 1; break; }
        if (!p.armed && lvl >= 2) p.armed = lvl >= 4 ? "smg" : "pistol";
        p.weapon = p.armed || null;
        if (p.armed && d < 280) {
          p.a = Math.atan2(plTarget.y - p.y, plTarget.x - p.x);
          if (d > 140) moveTo(p, plTarget.x, plTarget.y, 85, dt), p.running = true; else p.moving = false;
          p.fireT -= dt;
          if (p.fireT <= 0) { const wp = D.weapons[p.armed]; p.fireT = (wp.auto ? .7 : 1.1) + rand() * .9; fire({ x: p.x, y: p.y, ped: p, cop: true, fbi: p.fbi }, p.armed, p.a + (rand() - .5) * (.3 + d / 900)); }
        } else {
          moveTo(p, plTarget.x, plTarget.y, lvl === 1 ? 110 : 95, dt);
          p.running = true;
        }
        break;
      }
      case "stand": p.moving = false; p.timer -= dt; if (p.timer < -6) snapCorner(p); break;
      case "fare": p.moving = false; p.a = Math.atan2(plTarget.y - p.y, plTarget.x - p.x); break;
    }
  }
  function damagePed(p, amt, by, ang, knock = 0) {
    if (p.dead) return;
    p.hp -= amt;
    if (knock) { p.knock = .5; p.vx = Math.cos(ang) * knock; p.vy = Math.sin(ang) * knock; }
    for (let k = 0; k < 3; k++) fx.push({ kind: "blood", x: p.x, y: p.y, vx: Math.cos(ang + (rand() - .5)) * 60, vy: Math.sin(ang + (rand() - .5)) * 60, life: .35, max: .35 });
    if (p.hp <= 0) {
      p.dead = true; p.timer = 0; p.moving = false; p.state = "dead";
      decals.push({ kind: "blood", x: p.x, y: p.y, r: 6 + rand() * 5, t: 0 });
      if (p.gang && G) G.dropCash(p.x, p.y, 40 + Math.floor(rand() * (p.notable ? 600 : 160)) + (p.bag || 0));
      if (p.bag && G) G.emit("notice", "The Family's protection money is on the pavement ($" + p.bag + ")");
      else if (rand() < .55 && G) G.dropCash(p.x, p.y, 10 + Math.floor(rand() * 60));
      if (by === "player" && G) G.crime(p.cop ? "killcop" : p.gang ? (Gangs.isMafia(p.gang) ? "killmob" : "killgang") : p.byCar ? "roadkill" : "killped", p.x, p.y);
      if (GANGS_ON()) {
        if (p.gang) Gangs.killed(p, by);
        else if (typeof by === "string" && by.startsWith("gang:")) Gangs.crime(by.slice(5), "murder", p.x, p.y, !nearPlayer(p, 900));
      }
    } else if (p.gang) {
      gangHurt(p, by);
      if (by === "player" && G) G.crime("assault", p.x, p.y);
    } else if (by === "player" && G) {
      G.crime(p.cop ? "hitcop" : "assault", p.x, p.y);
      if (p.cop) { if (!G.wanted.level) G.crime("hitcop", p.x, p.y); }
      else if (p.tough && p.state !== "fight" && !p.beach) { p.state = "fight"; p.timer = 14; }
      else if (p.state !== "fight") { p.state = "flee"; p.timer = 8; p.threat = G.p; }
    }
  }
  function scare(x, y, radius, threat) {
    for (const p of peds) {
      if (p.dead || p.cop || p.gang || p.state === "fight" || p.state === "fare") continue;
      if (hyp(p.x - x, p.y - y) < radius) { p.state = "flee"; p.timer = 6 + rand() * 4; p.threat = threat || { x, y }; }
    }
    for (const v of vehicles) if (v.ai && v.ai.kind === "traffic" && hyp(v.x - x, v.y - y) < radius) v.ai.panic = 7;
  }
  function spawnPedsAround(px, py, want, viewR) {
    const urbanCount = peds.filter(p => !p.dead && !p.cop).length;
    if (urbanCount >= want) return;
    const ang = rand() * Math.PI * 2, dist = viewR * (.6 + rand() * .7);
    const x = px + Math.cos(ang) * dist, y = py + Math.sin(ang) * dist;
    const reg = W.region(Math.floor(x / B), Math.floor(y / B));
    if (reg === "beach") {
      if (!W.water(x, y) && !W.blocked(x, y, 5)) { const p = spawnPed(x, y, { state: "beach", beach: true, look: beachLook() }); p.timer = rand() * 3; }
      return;
    }
    if (!W.urban(reg)) return;
    const n = W.nearestNode(x, y, 1);
    if (!n) { // no street corners here (curved and angled streets): walk the pavement instead
      const p = spawnPed(x, y, { speed: 28 + rand() * 14 });
      if (!snapSide(p) || W.blocked(p.target.x, p.target.y, 5) || W.water(p.target.x, p.target.y)) { peds.splice(peds.indexOf(p), 1); return; }
      p.x = p.target.x; p.y = p.target.y; nextSide(p);
      return;
    }
    const c = { i: n[0], j: n[1], sx: rand() < .5 ? 1 : -1, sy: rand() < .5 ? 1 : -1 };
    const pos = cornerPos(c);
    if (W.blocked(pos.x, pos.y, 5) || W.water(pos.x, pos.y)) return;
    const p = spawnPed(pos.x, pos.y, { corner: c, speed: 28 + rand() * 14 });
    p.target = pos;
    nextCorner(p);
  }
  const beachLook = () => { const l = D.randomLook(rand); l.top = rand() < .5 ? "tank" : "hawaiian"; l.pants = "shorts"; l.shoes = "flipflops"; return l; };

  // ---------------------------------------------------------------- weapons
  function fire(shooter, wid, ang, o = {}) {
    const wp = D.weapons[wid];
    if (!wp) return;
    const sx = shooter.x + Math.cos(ang) * 9, sy = shooter.y + Math.sin(ang) * 9;
    if (G) G.emit("shot", { wid, x: shooter.x, y: shooter.y, player: !!shooter.player });
    fx.push({ kind: "flash", x: sx, y: sy, a: ang, life: .06, max: .06 });
    if (wp.rocket || wp.thrown) {
      const sp = wp.rocket ? wp.speed : Math.min(o.throwDist || 260, 320) * 1.6;
      projectiles.push({ kind: wp.rocket ? "rocket" : "grenade", x: sx, y: sy, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, t: 0, fuse: 1.8, owner: shooter, by: shooter.player ? "player" : shooter.cop ? "cop" : shooter.gang ? "gang:" + shooter.gang : null, ignore: shooter.vehicle });
      return;
    }
    const n = wp.pellets || 1;
    for (let k = 0; k < n; k++) {
      const a = ang + (rand() - .5) * 2 * (wp.spread || 0) * (shooter.player && shooter.moving ? 1.4 : 1);
      ray(shooter, sx, sy, a, wp.range, wp.dmg * (shooter.cop ? (shooter.fbi ? .6 : .38) : 1));
    }
  }
  function ray(shooter, x, y, a, range, dmg) {
    const dx = Math.cos(a), dy = Math.sin(a);
    let len = range;
    for (let t = 6; t < range; t += 6) if (W.wallAt(x + dx * t, y + dy * t)) { len = t; break; }
    let best = len, hit = null, kind = null;
    for (const p of peds) {
      if (p === shooter.ped || p.dead) continue;
      if (shooter.cop && p.cop) continue;
      if (shooter.gang && p.gang === shooter.gang) continue;
      const t = (p.x - x) * dx + (p.y - y) * dy;
      if (t < 0 || t > best) continue;
      if (Math.abs((p.x - x) * dy - (p.y - y) * dx) < 6) { best = t; hit = p; kind = "ped"; }
    }
    for (const v of vehicles) {
      if (v === shooter.vehicle) continue;
      if (Math.abs(v.x - x) > range + 40 || Math.abs(v.y - y) > range + 40) continue;
      for (const [cx, cy, r] of circles(v)) {
        const t = (cx - x) * dx + (cy - y) * dy;
        if (t < 0 || t > best) continue;
        if (Math.abs((cx - x) * dy - (cy - y) * dx) < r) { best = t - r * .5; hit = v; kind = "veh"; }
      }
    }
    if (!shooter.player && G && !G.p.car && !G.p.dead) {
      const pl = G.p, t = (pl.x - x) * dx + (pl.y - y) * dy;
      if (t > 0 && t < best && Math.abs((pl.x - x) * dy - (pl.y - y) * dx) < 6) { best = t; hit = pl; kind = "player"; }
    }
    const ex = x + dx * best, ey = y + dy * best;
    tracers.push({ x, y, ex, ey, life: .08 });
    const by = shooter.player ? "player" : shooter.cop ? "cop" : shooter.gang ? "gang:" + shooter.gang : null;
    if (kind === "ped") damagePed(hit, dmg, by, a, 40);
    else if (kind === "veh") {
      damageVehicle(hit, dmg * 1.4, by);
      fx.push({ kind: "spark", x: ex, y: ey, life: .15, max: .15 });
      if (hit.driver === "player" && !shooter.player && G && rand() < .3) G.hurtPlayer(dmg * .5, shooter);
      if (by === "player" && hit.ai && hit.ai.kind === "traffic") { hit.ai.panic = 8; if (rand() < .25 && hit.driver === "npc" && speedOf(hit) < 60) bail(hit, true); }
    } else if (kind === "player") G.hurtPlayer(dmg * (shooter.gang ? .55 : 1), shooter); // gangsters hit you softer than each other
    else if (best < range) fx.push({ kind: "spark", x: ex, y: ey, life: .12, max: .12 });
    if (by === "player") scare(x, y, 340, G.p);
    return hit;
  }
  function projectilesStep(dt) {
    for (let k = projectiles.length - 1; k >= 0; k--) {
      const pr = projectiles[k];
      pr.t += dt;
      const nx = pr.x + pr.vx * dt, ny = pr.y + pr.vy * dt;
      if (pr.kind === "rocket") {
        fx.push({ kind: "smoke", x: pr.x, y: pr.y, vx: 0, vy: 0, life: .7, max: .7, r: 4 });
        let boom = W.wallAt(nx, ny) || pr.t > 1.6;
        if (!boom) for (const v of vehicles) if (v !== pr.ignore && circles(v).some(([cx, cy, r]) => hyp(cx - nx, cy - ny) < r + 2)) { boom = true; break; }
        if (!boom) for (const p of peds) if (!p.dead && hyp(p.x - nx, p.y - ny) < 7 && p !== pr.owner.ped) { boom = true; break; }
        if (boom) { explode(nx, ny, pr.by, 1); projectiles.splice(k, 1); continue; }
        pr.x = nx; pr.y = ny;
      } else {
        if (W.blocked(nx, pr.y, 3)) pr.vx *= -.5; else pr.x = nx;
        if (W.blocked(pr.x, ny, 3)) pr.vy *= -.5; else pr.y = ny;
        const f = Math.exp(-2.2 * dt); pr.vx *= f; pr.vy *= f;
        pr.fuse -= dt;
        if (pr.fuse <= 0) { explode(pr.x, pr.y, pr.by, .9); projectiles.splice(k, 1); }
      }
    }
  }
  function explode(x, y, by, power = 1, source = null) {
    if (G) G.emit("explosion", { x, y, power });
    for (let k = 0; k < 18; k++) { const a = rand() * 6.28, s = 40 + rand() * 120; fx.push({ kind: "fire", x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: .5 + rand() * .4, max: .9, r: 6 + rand() * 8 }); }
    for (let k = 0; k < 12; k++) { const a = rand() * 6.28, s = 20 + rand() * 50; fx.push({ kind: "smoke", x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 1.4 + rand(), max: 2.4, r: 8 + rand() * 8 }); }
    fx.push({ kind: "ring", x, y, life: .35, max: .35, r: 90 * power });
    decals.push({ kind: "scorch", x, y, r: 26 * power, t: 0 });
    const R = 95 * power;
    for (const v of vehicles) {
      if (v === source) continue;
      const d = hyp(v.x - x, v.y - y);
      if (d < R) {
        const f = 1 - d / R, a = Math.atan2(v.y - y, v.x - x);
        damageVehicle(v, 1100 * f * power, by);
        v.vx += Math.cos(a) * 380 * f; v.vy += Math.sin(a) * 380 * f;
        if (f > .4 && !v.z) v.vz = 160 * f;
      }
    }
    for (const p of peds) { const d = hyp(p.x - x, p.y - y); if (d < R * .9) damagePed(p, 140 * (1 - d / R), by, Math.atan2(p.y - y, p.x - x), 240 * (1 - d / R)); }
    if (G && !G.p.dead) {
      const pl = G.p.car || G.p, d = hyp(pl.x - x, pl.y - y);
      if (d < R * 1.05) G.hurtPlayer((G.p.car ? 45 : 85) * (1 - d / (R * 1.05)) * power, { explosion: true, x, y });
    }
    scare(x, y, 520, { x, y });
    if (by === "player" && G) G.crime("explosion", x, y);
  }

  // ---------------------------------------------------------------- collisions
  function collideVehicles() {
    for (let a = 0; a < vehicles.length; a++) {
      const v = vehicles[a];
      for (let b = a + 1; b < vehicles.length; b++) {
        const u = vehicles[b];
        if (Math.abs(v.x - u.x) > 70 || Math.abs(v.y - u.y) > 70) continue;
        if ((v.z || 0) > 8 || (u.z || 0) > 8) continue;
        for (const [ax, ay, ar] of circles(v)) for (const [bx, by, br] of circles(u)) {
          const dx = bx - ax, dy = by - ay, d = hyp(dx, dy), min = ar + br;
          if (d >= min || d === 0) continue;
          const nx = dx / d, ny = dy / d, over = min - d;
          const mv = v.M.mass * (v.dead ? 2 : 1), mu = u.M.mass * (u.dead ? 2 : 1), tot = mv + mu;
          v.x -= nx * over * mu / tot; v.y -= ny * over * mu / tot;
          u.x += nx * over * mv / tot; u.y += ny * over * mv / tot;
          const rel = (u.vx - v.vx) * nx + (u.vy - v.vy) * ny;
          if (rel < 0) {
            const j = -(1.3) * rel / (1 / mv + 1 / mu);
            v.vx -= j * nx / mv; v.vy -= j * ny / mv;
            u.vx += j * nx / mu; u.vy += j * ny / mu;
            const impact = -rel;
            if (impact > 70) {
              // below 3 stars a police bump only dents your car; they want you stopped, not dead
              const soft = (x, o) => x.driver === "player" && o.ai && o.ai.kind === "cop" && G && G.wanted.level < 3 ? .4 : 1;
              damageVehicle(v, (impact - 70) * .9 * mu / tot * 2 * soft(v, u), u.driver === "player" ? "player" : null);
              damageVehicle(u, (impact - 70) * .9 * mv / tot * 2 * soft(u, v), v.driver === "player" ? "player" : null);
              if (G) G.emit("crash", { v, power: impact });
              for (const [x, o] of [[v, u], [u, v]]) {
                if (x.ai && x.ai.kind === "traffic" && o.driver === "player") { x.ai.panic = 6; if (impact > 160 && rand() < .3 && x.driver === "npc") bail(x, rand() < .4); }
                if (x.driver === "player" && G) G.crashHurt(impact * .7);
              }
            }
          }
        }
      }
    }
  }
  function runOver(v) {
    const sp = speedOf(v);
    const victims = peds.filter(p => !p.dead && Math.abs(p.x - v.x) < 40 && Math.abs(p.y - v.y) < 40);
    const check = (p, isPlayer) => {
      const hitc = circles(v).some(([cx, cy, r]) => hyp(cx - p.x, cy - p.y) < r + 5);
      if (!hitc) return;
      const a = Math.atan2(p.y - v.y, p.x - v.x);
      if (sp > 55 && (v.z || 0) < 10) {
        if (isPlayer) { G.hurtPlayer(sp * .16, { vehicle: v }); G.p.knockX = Math.cos(a) * sp * .5; G.p.knockY = Math.sin(a) * sp * .5; return; }
        const by = v.driver === "player" ? "player" : null;
        if (by && !p.knock) G.crime(p.cop ? "hitcop" : p.gang ? "hitped" : "runover", p.x, p.y);
        p.byCar = !!by;
        damagePed(p, sp * .3, by, Math.atan2(v.vy, v.vx), sp * .7);
        p.byCar = false;
        if (G) G.emit("thud", p);
      } else {
        const push = 30;
        if (isPlayer) { const nx = p.x + Math.cos(a) * push * .05, ny = p.y + Math.sin(a) * push * .05; if (!W.blocked(nx, ny, 5)) { p.x = nx; p.y = ny; } }
        else if (!W.blocked(p.x + Math.cos(a) * 2, p.y + Math.sin(a) * 2, 4)) { p.x += Math.cos(a) * 2; p.y += Math.sin(a) * 2; }
      }
    };
    for (const p of victims) check(p, false);
    if (G && !G.p.car && !G.p.dead && Math.abs(G.p.x - v.x) < 40 && Math.abs(G.p.y - v.y) < 40) check(G.p, true);
  }
  function bail(v, flee = true) {
    if (v.driver !== "npc") return null;
    const side = v.a + Math.PI / 2;
    let x = v.x + Math.cos(side) * 16, y = v.y + Math.sin(side) * 16;
    if (W.blocked(x, y, 4)) { x = v.x - Math.cos(side) * 16; y = v.y - Math.sin(side) * 16; }
    const p = spawnPed(x, y, { look: v.npcLook || D.randomLook(rand) });
    p.state = flee ? "flee" : "fight"; p.timer = flee ? 8 : 12; p.threat = G ? G.p : null;
    if (v.gang && GANGS_ON()) { // a gangster: he fights whoever pulled him out
      Object.assign(p, { gang: v.gang, hp: 60, armed: v.npcArmed || Gangs.gun(v.gang, rand), state: "hang", home: { x, y }, crimeT: 30, scanT: 0, fireT: .6 });
      if (G && hyp((G.p.car || G.p).x - v.x, (G.p.car || G.p).y - v.y) < 160) p.grudge = true;
      v.gang = null;
    }
    v.driver = null; v.ai = null; v.ctl = { gas: 0, brake: 0, steer: 0, hand: 1 };
    return p;
  }

  // ---------------------------------------------------------------- particles
  function fxStep(dt) {
    for (let k = fx.length - 1; k >= 0; k--) {
      const f = fx[k];
      f.life -= dt;
      if (f.life <= 0) { fx.splice(k, 1); continue; }
      if (f.vx !== undefined) { f.x += f.vx * dt; f.y += f.vy * dt; f.vx *= Math.exp(-3 * dt); f.vy *= Math.exp(-3 * dt); }
      if (f.kind === "smoke") f.r = (f.r || 6) + dt * 8;
    }
    for (let k = tracers.length - 1; k >= 0; k--) { tracers[k].life -= dt; if (tracers[k].life <= 0) tracers.splice(k, 1); }
    for (const d of decals) d.t += dt;
    while (decals.length > 160) decals.shift();
    while (fx.length > 600) fx.shift();
  }

  // ---------------------------------------------------------------- world population
  function populate(dt, px, py) {
    const viewR = G.viewR, reg = W.region(Math.floor(px / B), Math.floor(py / B));
    const urb = W.urban(reg);
    const racing = G.race && G.race.phase !== "done";
    // despawn
    for (let k = vehicles.length - 1; k >= 0; k--) {
      const v = vehicles[k], d = hyp(v.x - px, v.y - py);
      if (v.driver === "player" || v.persistent || (v.ai && v.ai.kind === "racer")) continue;
      const far = v.parkedId ? viewR + 500 : v.ai && (v.ai.kind === "cop" || v.ai.kind === "gang") ? viewR + 1100 : v.ai && v.ai.cls === 3 ? viewR + 1000 : viewR + 420;
      const hopeless = v.ai && v.ai.kind === "traffic" && (v.ai.idle || 0) > 14 && d > viewR * .85;
      if (d > far || hopeless) { vehicles.splice(k, 1); if (v.parkedId) spawnedParked.delete(v.parkedId); }
    }
    for (let k = peds.length - 1; k >= 0; k--) {
      const p = peds[k], d = hyp(p.x - px, p.y - py);
      if ((d > viewR + 300 && p.state !== "fare") || (p.dead && p.timer > 40) || (p.leave && d > viewR * .9)) peds.splice(k, 1);
    }
    // traffic
    spawnTimer -= dt;
    if (spawnTimer <= 0 && !racing) {
      spawnTimer = .12;
      const low = G.S && G.S.lowSpec;
      const nearHwy = W.segsAt(Math.floor(px / B), Math.floor(py / B)).length > 0 || W.nearestPoly(px, py, 900);
      const sub = W.zoneAt(Math.floor(px / B), Math.floor(py / B));
      const want = sub ? (sub.kind === "suburb" ? (low ? 6 : 9) : (low ? 8 : 12)) : urb ? (low ? 14 : 22) : reg === "airport" ? 3 : reg === "beach" ? 6 : nearHwy ? (low ? 7 : 11) : low ? 3 : 4;
      const have = vehicles.filter(v => v.ai && v.ai.kind === "traffic").length;
      if (have < want) {
        const ang = rand() * Math.PI * 2, dist = viewR + 60 + rand() * 260;
        let sx = px + Math.cos(ang) * dist, sy = py + Math.sin(ang) * dist;
        if (!urb || rand() < .3) { // aim for a curved road in the spawn ring
          const ring = [], R = viewR + 320;
          W.eachNear(px, py, R, R, (i, j) => { for (const sg of W.segsAt(i, j)) { const d = hyp(sg.x1 - px, sg.y1 - py); if (d > viewR + 40 && d < R) ring.push(sg); } });
          if (ring.length) { const sg = W.pick(ring, rand()); sx = sg.x1; sy = sg.y1; }
        }
        spawnTraffic(sx, sy);
      }
      spawnPedsAround(px, py, sub ? 10 : urb ? (low ? 18 : 30) : reg === "beach" ? (low ? 8 : 14) : 0, viewR);
      // police reinforcement
      const lvl = G.wanted.level;
      if (lvl > 0) {
        const cops = vehicles.filter(v => v.ai && v.ai.kind === "cop").length;
        if (cops < [0, 2, 3, 5, 7, 9][lvl] && rand() < .25) spawnCop(px, py);
      }
    }
    // gangs: street crews, notables at their hangouts, hit squads, turf raids
    gangTimer -= dt;
    if (gangTimer <= 0 && GANGS_ON() && !(G.S && G.S.inside) && !racing) { gangTimer = .8; gangPopulate(px, py); }
    // parked cars from lots
    parkTimer -= dt;
    if (parkTimer <= 0) {
      parkTimer = .4;
      W.eachLotNear(px, py, viewR + 120, viewR + 120, L => {
        for (const pc of L.parked) {
          if (spawnedParked.has(pc.id) || takenParked.has(pc.id)) continue;
          if (hyp(pc.x - px, pc.y - py) > viewR + 160) continue;
          if (vehicles.some(o => Math.abs(o.x - pc.x) < 24 && Math.abs(o.y - pc.y) < 24)) continue;
          const v = spawnVehicle(pc.model, pc.x, pc.y, pc.a, { color: pc.color, parkedId: pc.id });
          if (pc.model === "police") { v.siren = false; }
          spawnedParked.add(pc.id);
        }
      });
    }
    // helicopter
    if (G.wanted.level >= 4) {
      if (!heli) heli = { x: px - 900, y: py - 700, a: 0, z: 140, fireT: 2 };
      const tgt = G.p.car || G.p, a = Math.atan2(tgt.y - heli.y, tgt.x - heli.x), d = hyp(tgt.x - heli.x, tgt.y - heli.y);
      heli.a += angDiff(heli.a, a) * Math.min(1, dt * 2);
      const sp = d > 200 ? 300 : d * 1.2;
      heli.x += Math.cos(heli.a) * sp * dt; heli.y += Math.sin(heli.a) * sp * dt;
      if (G.wanted.level >= 5 && d < 380) { heli.fireT -= dt; if (heli.fireT <= 0) { heli.fireT = .16; fire({ x: heli.x, y: heli.y, cop: true }, "smg", Math.atan2(tgt.y - heli.y, tgt.x - heli.x) + (rand() - .5) * .3); if (rand() < .02) heli.fireT = 2.5; } }
    } else if (heli) {
      heli.x -= 400 * dt; heli.y -= 300 * dt;
      if (hyp(heli.x - px, heli.y - py) > 2500) heli = null;
    }
  }

  // ---------------------------------------------------------------- main step
  function update(dt, game) {
    G = game;
    const pl = G.p.car || G.p;
    populate(dt, pl.x, pl.y);
    for (const v of vehicles) {
      if (v.ai) {
        if (v.ai.kind === "traffic") trafficAI(v, dt);
        else if (v.ai.kind === "cop") copAI(v, dt);
        else if (v.ai.kind === "racer") racerAI(v, dt);
        else if (v.ai.kind === "gang") gangCarAI(v, dt);
      } else if (v.driver !== "player") { v.ctl.gas = 0; v.ctl.steer = 0; v.ctl.brake = 0; v.ctl.hand = speedOf(v) < 40 ? 1 : 0; }
      physics(v, dt);
      if (v.burn > 0) {
        v.burn -= dt;
        if (rand() < .6) fx.push({ kind: "fire", x: v.x + (rand() - .5) * 12, y: v.y + (rand() - .5) * 8, vx: 0, vy: -10, life: .4, max: .4, r: 5 });
        if (v.burn <= 0) destroyVehicle(v);
      } else if (!v.dead && v.hp < v.maxHp * .35 && rand() < .3) fx.push({ kind: "smoke", x: v.x + Math.cos(v.a) * v.M.len * .35, y: v.y + Math.sin(v.a) * v.M.len * .35, vx: (rand() - .5) * 20, vy: -15, life: 1, max: 1, r: 4 });
      if (v.dead && rand() < .05) fx.push({ kind: "smoke", x: v.x, y: v.y, vx: 0, vy: -12, life: 1.6, max: 1.6, r: 5 });
      if (speedOf(v) > 40) runOver(v);
    }
    collideVehicles();
    for (const p of peds) pedAI(p, dt);
    for (let k = peds.length - 1; k >= 0; k--) if (peds[k].removeMe) peds.splice(k, 1);
    projectilesStep(dt);
    fxStep(dt);
  }
  function clearAround(x, y, r, keep = () => false) {
    for (let k = vehicles.length - 1; k >= 0; k--) { const v = vehicles[k]; if (!keep(v) && hyp(v.x - x, v.y - y) < r && v.driver !== "player" && !v.persistent) { vehicles.splice(k, 1); if (v.parkedId) spawnedParked.delete(v.parkedId); } }
    for (let k = peds.length - 1; k >= 0; k--) if (hyp(peds[k].x - x, peds[k].y - y) < r && peds[k].state !== "fare") peds.splice(k, 1);
  }
  function clearPolice() {
    for (let k = vehicles.length - 1; k >= 0; k--) { const v = vehicles[k]; if ((v.ai && v.ai.kind === "cop") || v.parkedCop) { if (v.driver !== "player") vehicles.splice(k, 1); } }
    for (let k = peds.length - 1; k >= 0; k--) if (peds[k].cop) peds.splice(k, 1);
    heli = null;
  }
  function removeVehicle(v) { const k = vehicles.indexOf(v); if (k >= 0) vehicles.splice(k, 1); if (v.parkedId) spawnedParked.delete(v.parkedId); }
  function reset() { vehicles.length = 0; peds.length = 0; projectiles.length = 0; fx.length = 0; decals.length = 0; tracers.length = 0; takenParked.clear(); spawnedParked.clear(); heli = null; }

  return {
    vehicles, peds, projectiles, fx, decals, tracers, takenParked,
    get heli() { return heli; },
    bind: g => { G = g; },
    spawnVehicle, spawnPed, spawnTraffic, startTraffic, update, fire, explode, damageVehicle, damagePed, bail, scare,
    spawnGangster, spawnNotable, spawnSquad, crewAt, borderRaid, policeResponse, spawnAgents, spawnFedCar, spawnBagman, agentLook,
    clearAround, clearPolice, removeVehicle, reset, circles, bodyBlocked, speedOf, fwdSpeed, lightState, lights, angDiff, rand
  };
})();
