// Sundown County: debug log. Keeps the last few hundred game events and every error, on the device
// (localStorage). Pause → Bug report shows it, with Copy/Share, so a bug can be pasted to the developer.
const Log = (() => {
  const KEY = "sundown-log", MAX = 400;
  let lines = [], dirty = false, lastErr = "", errCount = 0;
  try { lines = JSON.parse(localStorage.getItem(KEY) || "[]"); } catch { lines = []; }
  const stamp = () => { const d = new Date(); return d.toTimeString().slice(0, 8); };
  function add(kind, msg) {
    lines.push(stamp() + " " + kind.padEnd(6) + " " + msg);
    if (lines.length > MAX) lines.splice(0, lines.length - MAX);
    dirty = true;
  }
  function flush() {
    if (!dirty) return;
    dirty = false;
    try { localStorage.setItem(KEY, JSON.stringify(lines)); } catch { /* storage full or blocked */ }
  }
  setInterval(flush, 3000);
  if (typeof addEventListener !== "undefined") addEventListener("pagehide", flush);
  function error(where, e) {
    const msg = (e && (e.stack || e.message)) || String(e);
    const short = String(msg).split("\n").slice(0, 4).join(" | ");
    if (short === lastErr) { errCount++; if (errCount % 50) return; add("ERROR", "(x" + errCount + ") " + where + ": " + short); flush(); return; }
    lastErr = short; errCount = 1;
    add("ERROR", where + ": " + short);
    flush();
  }
  if (typeof addEventListener !== "undefined") {
    addEventListener("error", e => error("page", e.error || e.message));
    addEventListener("unhandledrejection", e => error("promise", e.reason));
  }
  function session(version) {
    const nav = typeof navigator !== "undefined" ? navigator : {};
    add("START", "v" + version + " · " + (nav.userAgent || "?").replace(/\s+/g, " ").slice(0, 140) + " · screen " + (typeof screen !== "undefined" ? screen.width + "x" + screen.height : "?") + " · dpr " + (typeof devicePixelRatio !== "undefined" ? devicePixelRatio : "?"));
    flush();
  }
  return {
    event: (kind, msg) => add(kind, msg),
    error, session, flush,
    text: () => lines.join("\n"),
    count: () => lines.length,
    clear: () => { lines = []; dirty = true; flush(); }
  };
})();
if (typeof module !== "undefined") module.exports = Log;
