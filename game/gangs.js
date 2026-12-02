// Sundown County: gangs. Three gangs hold turf (8×8-block cells of the city), commit crimes, fight
// each other and the police, and go to war with you when you kill their members. The police Gang Unit
// keeps a file on each gang: turf, strength, losses, crimes, notable members and bounties.
// Strategy and bookkeeping live here; gangsters' moment-to-moment behaviour lives in entities.js.
const Gangs = (() => {
  const W = World, B = W.B, C = W.CITY, CELL = 8;
  const NI = Math.ceil((C.x1 - C.x0) / CELL), NJ = Math.ceil((C.y1 - C.y0) / CELL);
  const GANGS = {
    jh: {
      id: "jh", name: "JH Gang", short: "JH", color: "#2fb39d", dark: "#14574c", car: "meridian", carColor: "#1f7f70",
      outfit: { top: ["jh-track", "jh-track", "jh-tee"], hat: ["jh-cap", "hat-none"], pants: ["black", "jeans"] },
      guns: ["pistol", "pistol", "smg"], blurb: "Old West End crew. Runs car rings and protection money along Boon Lay Way.",
      boss: ["Jin Hao 'The Chairman' Tan", 78, 96], lts: [["Kelvin 'Knuckles' Lim", 90, 80], ["Marcus 'Ah Boy' Ong", 84, 124]],
      pool: ["Desmond 'Dee' Koh", "Raymond 'Ray-Ban' Goh", "Wei Jie 'Silent' Ng", "Benny 'Two Cents' Chua"]
    },
    skullz: {
      id: "skullz", name: "Bloody Skullz", short: "BS", color: "#e0484f", dark: "#5a1a1e", car: "stallion", carColor: "#2a0f12",
      outfit: { top: ["skz-tank", "skz-jacket"], hat: ["skz-bandana", "skz-bandana", "hat-none"], pants: ["black"] },
      guns: ["pistol", "shotgun", "shotgun", "smg"], blurb: "East Foundry outfit. Armed robbery, chop shops, and the docks.",
      boss: ["Victor 'Marrow' Krane", 172, 72], lts: [["Dominic 'Rattle' Reyes", 158, 90], ["Sasha 'Hex' Volkov", 170, 124]],
      pool: ["Bruno 'Grave' Mendes", "Talia 'Thorn' Black", "Ivan 'Ash' Petrov", "Rico 'Hollow' Vance"]
    },
    yb: {
      id: "yb", name: "Young Bloods", short: "YB", color: "#a86cf0", dark: "#3d2468", car: "mesa", carColor: "#4b2d8a",
      outfit: { top: ["yb-hoodie", "yb-hoodie", "yb-tee"], hat: ["yb-beanie", "hat-none"], pants: ["jeans", "black"] },
      guns: ["pistol", "pistol", "smg"], blurb: "Palm District and Southbank street crew. Muggings, carjackings, and turf grabs.",
      boss: ["Dante 'Lil D' Rivers", 108, 142], lts: [["Jojo 'Two-Step' Carter", 124, 118], ["Malik 'Tiny' Brooks", 104, 160]],
      pool: ["Andre 'Ace' Hill", "Kiki 'Blaze' Moreno", "Trey 'Smoke' Walker", "Nia 'Static' Price"]
    },
    // the mafia: police on the payroll, a Godfather who never sleeps in the same place twice, and hits instead of street wars
    giorno: {
      id: "giorno", name: "Giorno Family", short: "GF", color: "#d9b45f", dark: "#4a3a14", car: "meridian", carColor: "#121316", mafia: true,
      outfit: { top: ["suit-black", "suit-black", "suit-white"], hat: ["fedora", "fedora", "hat-none"], pants: ["black"], shoes: ["loafers"] },
      guns: ["pistol", "pistol", "rifle"], blurb: "Old-money crime family in Downtown and North Terrace. Rackets, bribes, and quiet murders. The police look the other way.",
      boss: ["Don Salvatore Giorno", 106, 60], bossSpots: [[106, 60], [132, 54], [140, 80], [131, 92]], titles: ["Godfather", "Consigliere", "Caporegime"],
      lts: [["Vincenzo 'The Accountant' Moretti", 134, 100], ["Luca 'Ice' Ferraro", 114, 64]],
      pool: ["Paolo 'Silk' Rinaldi", "Marco 'The Tailor' Bassi", "Gianni 'Two Hats' Conti", "Carlo 'The Priest' Esposito"]
    }
  };
  const IDS = Object.keys(GANGS);
  const WAR = [15, 45, 80]; // heat needed for war levels 1, 2, 3
  const BOUNTY = { leader: 5000, lieutenant: 2000 };
  const RESPAWN_S = 24 * 60; // a fallen notable is replaced after a game day (24 real minutes of play)

  let st = fresh();
  function fresh() {
    const s = { heat: {}, strength: {}, stats: {}, turf: [], hold: [], notables: [], news: [], warT: 30, crimeT: 40, hitT: 200, moveT: 480, bossSpot: 0, take: { casino: 0, protection: 0 } };
    for (const g of IDS) { s.heat[g] = 0; s.strength[g] = 100; s.stats[g] = { byPlayer: 0, byPolice: 0, byRivals: 0, arrests: 0, crimes: 0, murders: 0, jacks: 0, robberies: 0, turfWon: 0, turfLost: 0 }; }
    for (let cj = 0; cj < NJ; cj++) for (let ci = 0; ci < NI; ci++) { s.turf.push(startOwner(ci, cj)); s.hold.push(100); }
    for (const g of IDS) {
      const d = GANGS[g];
      const t = d.titles || ["Leader", "Lieutenant", "Lieutenant"];
      s.notables.push({ id: g + "-boss", gang: g, rank: "leader", title: t[0], name: d.boss[0], i: d.boss[1], j: d.boss[2], alive: true, wait: 0, next: 0, hidden: !!d.mafia });
      d.lts.forEach(([name, i, j], k) => s.notables.push({ id: g + "-lt" + k, gang: g, rank: "lieutenant", title: t[k + 1], name, i, j, alive: true, wait: 0, next: 0 }));
    }
    return s;
  }
  function cellCenter(ci, cj) { return [C.x0 + ci * CELL + CELL / 2, C.y0 + cj * CELL + CELL / 2]; }
  function cityCell(ci, cj) {
    let n = 0;
    for (let a = 0; a < CELL; a += 2) for (let b = 0; b < CELL; b += 2) if (W.region(C.x0 + ci * CELL + a, C.y0 + cj * CELL + b) === "city") n++;
    return n >= 6;
  }
  function startOwner(ci, cj) {
    if (!cityCell(ci, cj)) return "";
    const [i, j] = cellCenter(ci, cj), d = W.cityDistrict(Math.floor(i), Math.floor(j)).id;
    if (d === "westend") return "jh";
    if (d === "midtown") return i < 102 ? "jh" : "";
    if (d === "foundry") return "skullz";
    if (d === "palm") return "yb";
    if (d === "southbank") return i < 134 ? "yb" : "skullz";
    if (d === "downtown" || d === "terrace") return "giorno";
    return ""; // east Midtown stays neutral
  }
  const idx = (ci, cj) => ci >= 0 && cj >= 0 && ci < NI && cj < NJ ? cj * NI + ci : -1;
  function cellAt(x, y) { return idx(Math.floor((x / B - C.x0) / CELL), Math.floor((y / B - C.y0) / CELL)); }
  function ownerAt(x, y) { const k = cellAt(x, y); return k >= 0 ? st.turf[k] || null : null; }
  const war = g => g ? (st.heat[g] >= WAR[2] ? 3 : st.heat[g] >= WAR[1] ? 2 : st.heat[g] >= WAR[0] ? 1 : 0) : 0;
  const WAR_NAME = ["Neutral", "Hostile", "At war", "Blood feud"];
  const clock = G => (G && G.S && G.S.clock) || 0;
  const stamp = G => { const m = Math.floor(clock(G)) % 1440; return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0"); };
  let Gref = null;
  function news(text) {
    st.news.unshift({ t: stamp(Gref), text });
    if (st.news.length > 30) st.news.length = 30;
    if (typeof Log !== "undefined") Log.event("GANG", text);
  }
  const MAFIA_WAR = ["", "Word on the street: the Giorno Family wants a word with you.", "The Godfather has ordered a hit on you. Watch every face in the crowd.", "Every soldier in the Family is hunting you. Check your car."];
  function addHeat(g, n) {
    if (!GANGS[g]) return;
    const before = war(g);
    st.heat[g] = Math.max(0, Math.min(100, st.heat[g] + n));
    const after = war(g);
    if (after > before && Gref && GANGS[g].mafia) { // the Family doesn't announce itself
      Gref.emit("notice", MAFIA_WAR[after]);
      news(["", "Informants say the Giorno Family is asking questions about you.", "Informants report a contract on your life, ordered by the Giorno Family.", "The Giorno Family has every soldier looking for you."][after]);
    } else if (after > before && Gref) {
      Gref.emit("big", { title: GANGS[g].name.toUpperCase(), sub: ["", "are after you in their turf", "have declared war on you", "want you dead — blood feud"][after], kind: "gang" });
      news(GANGS[g].name + " " + ["", "turned hostile toward you", "declared war on you", "declared a blood feud on you"][after] + ".");
    }
  }
  function district(x, y) { try { return W.district(x, y); } catch { return "the city"; } }

  // a gangster went down: who did it, and what it means
  function killed(p, by) {
    const g = p.gang, d = GANGS[g];
    if (!d) return;
    const s = st.stats[g], rank = p.notable ? p.notable.rank : "member";
    if (by === "player") {
      s.byPlayer++;
      addHeat(g, d.mafia ? (rank === "leader" ? 100 : rank === "lieutenant" ? 45 : 16) : rank === "leader" ? 70 : rank === "lieutenant" ? 38 : 13);
      for (const o of IDS) if (o !== g) st.heat[o] = Math.max(0, st.heat[o] - 3); // rivals approve
    } else if (by === "cop") s.byPolice++;
    else if (by && by.startsWith("gang:")) s.byRivals++;
    st.strength[g] = Math.max(5, st.strength[g] - (rank === "leader" ? (d.mafia ? 40 : 25) : rank === "lieutenant" ? 12 : 2));
    if (p.notable) {
      const n = st.notables.find(q => q.id === p.notable.id);
      if (n && n.alive) {
        n.alive = false; n.wait = RESPAWN_S;
        const who = by === "player" ? "you" : by === "cop" ? "the police" : by && by.startsWith("gang:") ? GANGS[by.slice(5)].name : "someone";
        news(d.name + " " + (n.title || rank).toLowerCase() + " " + n.name + " was killed by " + who + " in " + district(p.x, p.y) + ".");
        if (Gref) {
          Gref.emit("big", { title: n.name.toUpperCase(), sub: d.name + " " + (n.title || rank).toLowerCase() + " · taken out", kind: "gang" });
          if (by === "player" && !d.mafia) Gref.pay(BOUNTY[rank], "Gang Unit bounty");
          if (by === "player" && d.mafia && rank === "leader") Gref.emit("notice", "The Godfather is dead. The Family will never forget this.");
        }
      }
    }
  }
  function hurt(p, by) { if (by === "player" && p.gang) addHeat(p.gang, p.notable ? 4 : 1.2); }
  // crimes the police logged (on screen or off)
  function crime(g, kind, x, y, quiet = false) {
    const s = st.stats[g];
    if (!s) return;
    if (GANGS[g].mafia && Math.random() < .7) return; // witnesses forget, files go missing
    s.crimes++;
    if (kind === "murder") s.murders++;
    if (kind === "carjacking") s.jacks++;
    if (kind === "robbery" || kind === "mugging") s.robberies++;
    if (!quiet && (kind === "murder" || kind === "robbery" || kind === "carjacking")) news({ murder: "Shooting", robbery: "Robbery", carjacking: "Carjacking", mugging: "Mugging" }[kind] + " in " + district(x, y) + " — " + (GANGS[g].mafia ? "no witnesses came forward." : GANGS[g].name + " suspected."));
  }
  function take(amount, from) { // the Family's income: casino winnings and protection money make it stronger
    if (!(amount > 0)) { if (from === "casino") st.take.casino += amount; return; }
    st.take[from] = (st.take[from] || 0) + amount;
    st.strength.giorno = Math.min(100, st.strength.giorno + amount / 2500);
  }
  function arrested(p) { if (st.stats[p.gang]) st.stats[p.gang].arrests++; }
  // the FBI's raid on the Giorno Grand Casino: lieutenants arrested, turf and strength lost, the bought cops lie low a while
  function fbiRaid() {
    st.raided = 1800;
    st.strength.giorno = Math.max(5, st.strength.giorno - 40);
    const lts = st.notables.filter(n => n.gang === "giorno" && n.rank === "lieutenant" && n.alive).slice(0, 2);
    for (const n of lts) { n.alive = false; n.wait = RESPAWN_S * 2; st.stats.giorno.arrests++; }
    let lost = 0;
    st.turf.forEach((o, k) => { if (o === "giorno" && W.hash(k, 7, 99) < .4) { st.turf[k] = ""; st.hold[k] = 50; lost++; } });
    news("FBI raid on the Giorno Grand Casino. " + (lts.length ? lts.map(n => n.name).join(" and ") + " arrested; " : "") + "the Family loses its grip on " + lost + " blocks.");
    return { arrested: lts.map(n => n.name), lost };
  }
  function playerDied() { for (const g of IDS) st.heat[g] *= .6; }

  // ---------------------------------------------------------------- turf
  const neighbours = k => { const ci = k % NI, cj = Math.floor(k / NI); return [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => idx(ci + a, cj + b)).filter(n => n >= 0); };
  function borders() { // [attacker cell, defender cell] pairs where two gangs meet, or a gang meets neutral ground
    const out = [];
    st.turf.forEach((o, k) => { if (!o) return; for (const n of neighbours(k)) if (st.turf[n] !== o && (st.turf[n] || cityCellCache[n])) out.push([k, n]); });
    return out;
  }
  const cityCellCache = [];
  for (let cj = 0; cj < NJ; cj++) for (let ci = 0; ci < NI; ci++) cityCellCache.push(cityCell(ci, cj));
  function pushTurf(k, attacker, amount, x, y) { // a fight in cell k went attacker's way
    const def = st.turf[k];
    if (def === attacker) { st.hold[k] = Math.min(100, st.hold[k] + amount); return; }
    st.hold[k] -= amount;
    if (st.hold[k] <= 0) {
      st.turf[k] = attacker; st.hold[k] = 40;
      st.stats[attacker].turfWon++;
      if (def) st.stats[def].turfLost++;
      const [i, j] = cellCenter(k % NI, Math.floor(k / NI));
      news(GANGS[attacker].name + " took a block of " + district(i * B, j * B) + (def ? " from " + GANGS[def].name : "") + ".");
      if (Gref) Gref.emit("notice", GANGS[attacker].name + " took over turf in " + district(i * B, j * B));
    }
  }
  function warTick(G) { // an off-screen clash somewhere along the borders
    const bs = borders();
    if (!bs.length) return;
    const [a, d] = bs[Math.floor(Math.random() * bs.length)], att = st.turf[a], def = st.turf[d];
    if (GANGS[att].mafia && Math.random() < .75) return; // the Family buys, it doesn't brawl
    const sa = st.strength[att] * (.6 + Math.random() * .8), sd = def ? st.strength[def] * (.7 + Math.random() * .8) * (GANGS[def].mafia ? 1.6 : 1.15) : 40;
    if (sa > sd) pushTurf(d, att, 10 + Math.random() * 18);
    else if (def) st.hold[d] = Math.min(100, st.hold[d] + 6);
    if (def && Math.random() < .5) { st.strength[def] = Math.max(5, st.strength[def] - 2); st.strength[att] = Math.max(5, st.strength[att] - 2); st.stats[def].byRivals++; st.stats[att].byRivals++; }
  }
  const STORES = () => W.places.filter(v => v.service === "mart" || v.service === "food");
  const MAFIA_CRIMES = ["A restaurant owner in {d} stopped paying protection. His place burned down overnight.", "A key witness in a {d} fraud case has disappeared.", "A city inspector in {d} was seen leaving a Giorno-owned club with an envelope.", "A shipment went missing from the docks. Paperwork traced to a {d} shell company."];
  function offscreenCrime(G) {
    const g = IDS[Math.floor(Math.random() * IDS.length)];
    if (GANGS[g].mafia) { // rackets and bribes: rarely make the file, never lead anywhere
      const own = st.turf.map((o, k) => o === g ? k : -1).filter(k => k >= 0);
      if (!own.length || Math.random() < .5) return;
      const k = own[Math.floor(Math.random() * own.length)], [i, j] = cellCenter(k % NI, Math.floor(k / NI));
      st.stats[g].crimes++;
      news(MAFIA_CRIMES[Math.floor(Math.random() * MAFIA_CRIMES.length)].replace("{d}", district(i * B, j * B)) + " No arrests.");
      return;
    }
    const own = st.turf.map((o, k) => o === g ? k : -1).filter(k => k >= 0);
    if (!own.length) return;
    const r = Math.random();
    if (r < .4) {
      const stores = STORES().filter(v => ownerAt(v.x, v.y) === g);
      if (stores.length) { const v = stores[Math.floor(Math.random() * stores.length)]; st.stats[g].crimes++; st.stats[g].robberies++; news("Armed robbery at " + v.name + " — " + GANGS[g].name + " suspected."); return; }
    }
    const k = own[Math.floor(Math.random() * own.length)], [i, j] = cellCenter(k % NI, Math.floor(k / NI));
    crime(g, r < .7 ? "carjacking" : "murder", i * B, j * B);
    if (Math.random() < .35) { st.stats[g].arrests++; news("Police arrested a " + GANGS[g].name + " member in " + district(i * B, j * B) + "."); }
  }
  function step(dt, G) {
    Gref = G;
    if (st.raided > 0) st.raided = Math.max(0, st.raided - dt);
    const here = G ? ownerAt((G.p.car || G.p).x, (G.p.car || G.p).y) : null;
    for (const g of IDS) {
      st.heat[g] = Math.max(0, st.heat[g] - dt * (here === g ? .05 : .12)); // cools off, slower in their turf
      const boss = st.notables.find(n => n.gang === g && n.rank === "leader");
      st.strength[g] = Math.min(100, st.strength[g] + dt * (boss && boss.alive ? .05 : .015));
    }
    st.warT -= dt;
    if (st.warT <= 0) { st.warT = 35 + Math.random() * 40; warTick(G); }
    st.crimeT -= dt;
    if (st.crimeT <= 0) { st.crimeT = 45 + Math.random() * 60; offscreenCrime(G); }
    const boss = st.notables.find(n => n.gang === "giorno" && n.rank === "leader"), d0 = GANGS.giorno;
    st.moveT -= dt;
    if (boss && st.moveT <= 0) { // never in one place for long (and never while you're watching)
      const pb = G ? (G.p.car || G.p) : { x: 0, y: 0 };
      if (Math.hypot(pb.x - boss.i * B, pb.y - boss.j * B) > 2600) {
        st.bossSpot = (st.bossSpot + 1 + Math.floor(Math.random() * (d0.bossSpots.length - 1))) % d0.bossSpots.length;
        [boss.i, boss.j] = d0.bossSpots[st.bossSpot];
        st.moveT = 360 + Math.random() * 360;
      } else st.moveT = 30;
    }
    st.hitT -= dt;
    if (st.hitT <= 0) { // the Godfather orders a hit on a rival boss
      st.hitT = 240 + Math.random() * 240;
      const targets = st.notables.filter(n => n.alive && n.gang !== "giorno" && (n.rank === "lieutenant" || Math.random() < .25));
      if (boss && boss.alive && targets.length && Math.random() < .6) {
        const n = targets[Math.floor(Math.random() * targets.length)];
        const near = G && Math.hypot((G.p.car || G.p).x - n.i * B, (G.p.car || G.p).y - n.j * B) < 3000;
        if (!near) {
          n.alive = false; n.wait = RESPAWN_S;
          st.stats[n.gang].byRivals++;
          st.strength[n.gang] = Math.max(5, st.strength[n.gang] - (n.rank === "leader" ? 25 : 12));
          news(GANGS[n.gang].name + " " + n.rank + " " + n.name + " was found dead in " + district(n.i * B, n.j * B) + ". Police have no leads.");
        }
      }
    }
    for (const n of st.notables) if (!n.alive && (n.wait = (n.wait || 0) - dt) <= 0) {
      const d = GANGS[n.gang], name = d.pool[n.next % d.pool.length];
      n.next++; n.name = name; n.alive = true;
      news(name + " has stepped up as the new " + d.name + " " + n.rank + ".");
    }
  }

  // ---------------------------------------------------------------- helpers for spawning and the UI
  const pick = (list, r) => list[Math.floor(r * list.length) % list.length];
  function look(g, rnd, base) {
    const o = GANGS[g].outfit, l = { ...base };
    l.top = pick(o.top, rnd()); l.hat = pick(o.hat, rnd()); l.pants = pick(o.pants, rnd());
    if (o.shoes) l.shoes = pick(o.shoes, rnd());
    return l;
  }
  const gun = (g, rnd) => pick(GANGS[g].guns, rnd());
  function cells() {
    const out = [];
    st.turf.forEach((o, k) => { if (!o) return; const ci = k % NI, cj = Math.floor(k / NI); out.push({ x: (C.x0 + ci * CELL) * B, y: (C.y0 + cj * CELL) * B, s: CELL * B, owner: o, hold: st.hold[k] }); });
    return out;
  }
  function hideouts() {
    return st.notables.map(n => {
      const d = GANGS[n.gang];
      if (n.hidden) return { id: "gang-" + n.id, notableId: n.id, gang: n.gang, name: "The Godfather", kind: n.name + " · whereabouts unknown", x: 122 * B, y: 60 * B, icon: "unknown", color: d.color, alive: n.alive, rank: n.rank, hidden: true, noTravel: true };
      return { id: "gang-" + n.id, notableId: n.id, gang: n.gang, name: n.rank === "leader" ? d.name + " HQ" : n.name, kind: (n.rank === "leader" ? (d.mafia ? "Family seat · " : "Gang HQ · ") + n.name : d.name + " " + (n.title || "lieutenant").toLowerCase()) + (n.alive ? "" : " · deceased"), x: n.i * B, y: n.j * B, icon: "skull", color: d.color, alive: n.alive, rank: n.rank };
    });
  }
  function report() { // the police Gang Unit file
    return IDS.map(g => {
      const d = GANGS[g], s = st.stats[g];
      return {
        id: g, name: d.name, color: d.color, blurb: d.blurb, turf: st.turf.filter(o => o === g).length, strength: Math.round(st.strength[g]),
        heat: Math.round(st.heat[g]), war: war(g), warName: WAR_NAME[war(g)], stats: { ...s, down: s.byPlayer + s.byPolice + s.byRivals },
        mafia: !!d.mafia, take: d.mafia ? { ...st.take } : null, fronts: d.mafia ? ["Giorno Grand Casino", "Protection rackets across Downtown and North Terrace"] : null,
        notables: st.notables.filter(n => n.gang === g).map(n => ({ name: n.name, rank: n.rank, title: n.title, alive: n.alive, bounty: n.alive && !d.mafia ? BOUNTY[n.rank] : 0, protected: !!d.mafia, where: n.hidden ? "Whereabouts unknown" : district(n.i * B, n.j * B) }))
      };
    });
  }
  function save() { return { raided: st.raided || 0, heat: st.heat, strength: st.strength, stats: st.stats, turf: st.turf, hold: st.hold, notables: st.notables, news: st.news, bossSpot: st.bossSpot, take: st.take }; }
  function load(d) {
    st = fresh();
    if (!d) return;
    try {
      for (const g of IDS) {
        if (d.heat && Number.isFinite(d.heat[g])) st.heat[g] = d.heat[g];
        if (d.strength && Number.isFinite(d.strength[g])) st.strength[g] = d.strength[g];
        if (d.stats && d.stats[g]) Object.assign(st.stats[g], d.stats[g]);
      }
      if (Array.isArray(d.turf) && d.turf.length === st.turf.length) { st.turf = d.turf.map(o => GANGS[o] ? o : ""); st.hold = d.hold.map(h => Number(h) || 50); }
      if (Array.isArray(d.notables)) for (const n of d.notables) { const m = st.notables.find(q => q.id === n.id); if (m) Object.assign(m, { name: n.name, alive: !!n.alive, wait: +n.wait || 0, next: +n.next || 0 }); }
      if (Array.isArray(d.news)) st.news = d.news.slice(0, 30);
      if (d.take) st.take = { casino: +d.take.casino || 0, protection: +d.take.protection || 0 };
      st.raided = +d.raided || 0;
      if (Number.isInteger(d.bossSpot) && GANGS.giorno.bossSpots[d.bossSpot]) { st.bossSpot = d.bossSpot; const b = st.notables.find(n => n.id === "giorno-boss"); [b.i, b.j] = GANGS.giorno.bossSpots[d.bossSpot]; }
    } catch { st = fresh(); }
  }
  return {
    GANGS, IDS, WAR, WAR_NAME, BOUNTY, CELL,
    isMafia: g => !!(GANGS[g] && GANGS[g].mafia),
    ownerAt, cellAt, war, addHeat, take, killed, hurt, crime, arrested, playerDied, step, pushTurf, fbiRaid, raided: () => (st.raided || 0) > 0,
    look, gun, cells, hideouts, report, news: () => st.news, notables: () => st.notables, heat: g => st.heat[g], strength: g => st.strength[g],
    save, load, reset: () => { st = fresh(); }
  };
})();
if (typeof module !== "undefined") module.exports = Gangs;
