"use strict";

/* Synthesized sound: no audio files. Engine hum, guns, explosions, siren, horn and UI blips. */
const Sfx = (() => {
  let ctx = null, master = null, noise = null, engine = null, siren = null, on = false;
  function init() {
    if (ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = .5; master.connect(ctx.destination);
    const len = ctx.sampleRate * 1.5, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    noise = buf;
    // engine: two detuned saws through a lowpass
    const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    o1.type = "sawtooth"; o2.type = "square"; o2.detune.value = -1200;
    f.type = "lowpass"; f.frequency.value = 400; g.gain.value = 0;
    o1.connect(f); o2.connect(f); f.connect(g); g.connect(master);
    o1.start(); o2.start();
    engine = { o1, o2, f, g };
    const s1 = ctx.createOscillator(), sg = ctx.createGain();
    s1.type = "triangle"; sg.gain.value = 0; s1.connect(sg); sg.connect(master); s1.start();
    siren = { o: s1, g: sg };
  }
  async function toggle() {
    init();
    if (!ctx) return false;
    await ctx.resume();
    on = !on;
    master.gain.value = on ? .5 : 0;
    return on;
  }
  const ok = () => on && ctx;
  function tone(freq, dur = .1, type = "sine", vol = .06, slide = 0) {
    if (!ok()) return;
    const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0008, t + dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + .02);
  }
  function burst(dur, freq, vol = .25, q = 1, type = "lowpass") {
    if (!ok()) return;
    const t = ctx.currentTime, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noise; f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    f.frequency.exponentialRampToValueAtTime(Math.max(40, freq * .2), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
    s.connect(f); f.connect(g); g.connect(master); s.start(t, Math.random()); s.stop(t + dur + .05);
  }
  function shot(pitch = 1, dist = 0) { const v = .22 * Math.max(.15, 1 - dist / 900); burst(.12 / pitch + .03, 2600 * pitch, v, .8); tone(140 * pitch, .06, "square", v * .3, .4); }
  function boom(dist = 0) { const v = .5 * Math.max(.2, 1 - dist / 1500); burst(1.1, 900, v, .6); tone(60, .6, "sine", v * .6, .3); }
  function crash(power) { burst(.18, 700, Math.min(.35, power / 900), 1.2); }
  function update(G) {
    if (!ctx || !engine) return;
    const t = ctx.currentTime, car = G.p.car;
    const run = on && car && !car.dead && G.mode === "play";
    const sp = car ? Math.hypot(car.vx, car.vy) : 0, gas = car ? car.ctl.gas : 0;
    const base = car && car.M.bike ? 70 : car && car.M.mass > 2 ? 32 : 44;
    const gear = sp / 110, rpm = base + (gear % 1) * 70 + Math.floor(gear) * 12 + gas * 18;
    engine.o1.frequency.setTargetAtTime(rpm, t, .08);
    engine.o2.frequency.setTargetAtTime(rpm, t, .08);
    engine.f.frequency.setTargetAtTime(300 + gas * 500 + sp, t, .1);
    engine.g.gain.setTargetAtTime(run ? .05 + gas * .04 : 0, t, .1);
    let near = Infinity;
    const pb = car || G.p;
    for (const v of Ent.vehicles) if (v.siren) near = Math.min(near, Math.hypot(v.x - pb.x, v.y - pb.y));
    const sv = on && near < 900 && G.mode === "play" ? .035 * (1 - near / 900) : 0;
    siren.o.frequency.setTargetAtTime(Math.sin(t * 2.6) > 0 ? 960 : 700, t, .05);
    siren.g.gain.setTargetAtTime(sv, t, .1);
  }
  return {
    toggle, update, tone, shot, boom, crash, burst,
    get on() { return on; },
    ping: () => tone(880, .12, "sine", .07), beep: () => tone(1900, .06, "square", .05), cash: () => { tone(1320, .08, "square", .04); setTimeout(() => tone(1760, .12, "square", .04), 70); },
    deny: () => tone(160, .2, "square", .05), click: () => tone(600, .04, "square", .03), horn: () => { tone(330, .35, "sawtooth", .05); tone(415, .35, "sawtooth", .04); },
    punch: () => burst(.08, 500, .2), thud: () => burst(.12, 300, .3), count: n => tone(n ? 520 : 1040, n ? .18 : .5, "square", .06),
    hurt: () => tone(110, .15, "sawtooth", .05, .6), pickup: () => tone(990, .1, "triangle", .07, 1.5), big: () => tone(220, .5, "sawtooth", .05, .5)
  };
})();
