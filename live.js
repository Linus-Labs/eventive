/* The live part of the app: signing in, loading, saving, other people's changes, files.
   The screens are in app.js. Every record is 1 row in the database (see SPEC.md, Records); this file turns the
   rows into D, watches D for changes, and sends only what changed. */
var LIVE = (function () {
  var cfg = window.EVENTIVE || {}, STD = window.EVENTIVE_STANDARD || {}, sb = null;
  var who = null;                 /* me(): person, role, money, name */
  /* 1 record is held in 3 states, and none of them is ever the same object as another: S what the database is known to hold, FLY and SENT what was asked of it
     and is not answered yet, D (with W and O) what the person sees. Everything below, sending, putting together, undo and what is kept on the device, works from these. */
  var S = new Map();              /* key -> {ver, ord, job, s:{field: text}, h: the mark on hidden things} */
  var FLY = null;                 /* the save on its way: key -> what it asks for, see tryOf() */
  var SENT = new Map();           /* saves whose answer never came: key -> [what was asked]. The database may have them or not; the next row tells */
  var W = new Map();              /* D as it was at the last look: key -> {job, s:{field: text}} */
  var O = new Map();              /* the place number of every record in D */
  var GONE = new Map();           /* records the database holds as deleted: key -> their last S row with the number of the deletion, so an Undo can bring them back */
  /* the project this page talks to. The sign-in and what is kept on this device go under its name, so another project never gets them */
  var REF = String(cfg.url || "none").replace(/^[a-z]+:\/\//i, "").replace(/[^A-Za-z0-9.-]+/g, "_").replace(/_+$/, "");
  var cursor = 0, started = false, waiting = [], lastErr = "", stuck = "", tries = 0, epoch = 0;
  var MAX_FILE = 50 * 1024 * 1024, BUCKET = "eventive-files";

  /* ---------- small tools ---------- */
  function el(id) { return document.getElementById(id); }
  function K(kind, id) { return kind + "|" + id; }
  function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function isObj(x) { return !!x && typeof x === "object" && !Array.isArray(x); }
  function copy(x) { return x === undefined ? undefined : JSON.parse(JSON.stringify(x)); }
  /* the same value, whatever the order of its fields (the database keeps fields in its own order) */
  function same(a, b) {
    if (a === b) return true; if (a === undefined) a = null; if (b === undefined) b = null; if (a === null || b === null) return a === b; if (typeof a !== "object" || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b)) return false;
    if (Array.isArray(a)) return a.length === b.length && a.every(function (x, i) { return same(x, b[i]); });
    var ka = Object.keys(a).filter(function (k) { return a[k] !== undefined; }), kb = Object.keys(b).filter(function (k) { return b[k] !== undefined; });
    return ka.length === kb.length && ka.every(function (k) { return own(b, k) && same(a[k], b[k]); });
  }
  function un(t) { return t === undefined || t === null ? undefined : JSON.parse(t); }
  function sameText(a, b) { if (a === null) a = undefined; if (b === null) b = undefined; return a === b || (a !== undefined && b !== undefined && same(JSON.parse(a), JSON.parse(b))); }
  var lastId = 0, spin = Math.floor(Math.random() * 1000);
  /* the clock in thousandths of a millisecond: it always rises, still sorts by time, and 2 people never make the same one */
  function newId(p) { var n = Date.now() * 1000 + spin; if (n <= lastId) n = lastId + 1; lastId = n; return p + n; }

  /* ---------- D and its records ---------- */
  var SKIP = { settings: { today: 1, signIn: 1, backupAt: 1 } };
  var MAPS = ["people", "clients", "jobs", "suppliers"], LISTED = ["pastJobs", "quotes", "items", "cards", "supInv"];
  /* the order kinds are sent in, so a job is there before what belongs to it */
  var RANK = ["settings", "options", "lists", "template", "people", "clients", "suppliers", "jobs", "pastJobs", "quotes", "cards", "items", "supInv", "papers", "cinvoices", "copies", "files", "notes"];
  function inJobs(kind) {
    if (kind === "papers" || kind === "cinvoices") return { get: function (k) { return ((D.clientMoney || {})[k] || {})[kind === "papers" ? "signed" : "invoices"]; }, make: function (k) { return CM(k)[kind === "papers" ? "signed" : "invoices"]; }, put: function (k, a) { CM(k)[kind === "papers" ? "signed" : "invoices"] = a; }, jobs: function () { return Object.keys(D.clientMoney || {}); } };
    return { get: function (k) { return (D[kind] || {})[k]; }, make: function (k) { return (D[kind][k] = D[kind][k] || []); }, put: function (k, a) { D[kind][k] = a; }, jobs: function () { return Object.keys(D[kind] || {}); } };
  }
  /* every list of records in its order: [group name, [{kind, id, job, ref}]] */
  function groups() {
    var out = [], one = function (kind, id, ref) { return { kind: kind, id: id, job: "", ref: ref }; };
    if (D.settings) out.push(["settings", [one("settings", "main", D.settings)]]);
    if (D.template) out.push(["template", [one("template", "main", D.template)]]);
    if (D.options) out.push(["options", Object.keys(D.options).map(function (x) { return one("options", x, { v: D.options[x] }); })]);
    if (D.lists) out.push(["lists", [one("lists", "main", { v: D.lists })]]);
    MAPS.forEach(function (kind) { out.push([kind, Object.keys(D[kind] || {}).map(function (id) { return { kind: kind, id: id, job: kind === "jobs" ? id : "", ref: D[kind][id] }; })]); });
    LISTED.forEach(function (kind) { out.push([kind, (D[kind] || []).map(function (r) { return { kind: kind, id: r.id, job: r.job || "", ref: r }; })]); });
    ["papers", "cinvoices", "copies", "files", "notes"].forEach(function (kind) { var a = inJobs(kind); a.jobs().forEach(function (k) { out.push([kind + "|" + k, (a.get(k) || []).map(function (r) { return { kind: kind, id: r.id, job: k, ref: r }; })]); }); });
    return out;
  }
  function texts(kind, ref) {
    var o = {}, skip = SKIP[kind] || {}; if (who && !who.money && BLIND[kind]) ref = BLIND[kind](ref);
    Object.keys(ref).forEach(function (k) { if (k === "_h" || skip[k]) return; var t = JSON.stringify(ref[k]); if (t !== undefined) o[k] = t; });
    return o;
  }
  /* A step of a card is found by its own number, never by its place. An old step without one gets a number made from its card and its place, so every page
     gives it the same one; it goes to the database with the next save of that card. */
  function numbered(r) {
    if (r && r.kind === "cards" && r.data && Array.isArray(r.data.steps)) { var had = {}; r.data.steps.forEach(function (s) { if (s && s.id) had[s.id] = 1; }); r.data.steps.forEach(function (s, i) { if (!isObj(s) || s.id) return; var n = r.id + "~" + i; while (had[n]) n += "x"; had[n] = 1; s.id = n; }); }
    return r;
  }
  function newSteps() { D.cards.forEach(function (c) { var had = {}; (c.steps || []).forEach(function (s) { if (!s.id || had[s.id]) s.id = newId("s"); had[s.id] = 1; }); }); }
  /* ---------- what is hidden from a person without the client price tick ----------
     The database sends no client price, only its sign and whether there is one (_h, see supabase/FIELDS.md). The screens never show
     a client price to this person, but they do ask "is there one" and "does it hand money back". So the page puts a stand-in
     of the right sign where the price was. BLIND takes every stand-in out again before a record is compared or sent. */
  var DOT = 0.0104;
  var RATES = ["markup", "markupHotel", "markupChange", "marginWarn"];
  function isDot(x) { return typeof x === "number" && Math.abs(x) < 0.02; }
  function dress(kind, d) {
    if (!d || !d._h || !who || who.money) return d;
    if (kind === "items") {
      var h = d._h, p = typeof h.p === "number" ? h.p : null; d.price = p === null ? null : p * DOT; d.markup = h.m ? 1 : null; d.unitPrice = d.basis === "unit" && p ? p * DOT : null;
      (d.opts || []).forEach(function (o, i) { o.price = (h.o || [])[i] ? DOT : null; });
    } else if (kind === "settings") RATES.forEach(function (k) { if (k === "markup" || k in d) d[k] = 1; });
    else if (kind === "jobs") { if (isForeign(d.cur) && (d.rate === null || d.rate === undefined)) d.rate = 1; }
    else if (kind === "papers") d.file = "(hidden)";
    else if (kind === "cinvoices") d.file = "(hidden)";
    else if (kind === "files") veil(d); else if (kind === "cards") (d.files || []).forEach(veil);
    return d;
  }
  function veil(f) { if (f && f._h && f.path === "" && !f.url) f.path = "(hidden)"; }
  function bare(f) { return f && f._h && f.path === "(hidden)" ? Object.assign({}, f, { path: "" }) : f; }
  var BLIND = {
    items: function (l) {
      var o = Object.assign({}, l, { price: null, markup: null, unitPrice: null, svc: null }); if (l.approved && isDot(l.approved.price)) o.approved = Object.assign({}, l.approved, { price: null });
      if (l.opts && l.opts.some(function (x) { return isDot(x.price); })) o.opts = l.opts.map(function (x) { return isDot(x.price) ? Object.assign({}, x, { price: null }) : x; }); return o;
    },
    settings: function (d) { var o = Object.assign({}, d); RATES.forEach(function (k) { if (k === "markup" || k in o) o[k] = null; }); return o; },
    jobs: function (d) { return d._h && isForeign(d.cur) ? Object.assign({}, d, { rate: null }) : d; },
    papers: function (d) { return d._h ? Object.assign({}, d, { file: "" }) : d; },
    cinvoices: function (d) { return d._h ? Object.assign({}, d, { file: "" }) : d; }, files: bare,
    cards: function (c) { return (c.files || []).some(function (f) { return f && f._h; }) ? Object.assign({}, c, { files: c.files.map(function (f) { f = bare(f); return f && f._h ? Object.keys(f).reduce(function (o, k) { if (k !== "_h") o[k] = f[k]; return o; }, {}) : f; }) }) : c; }
  };
  /* "Deposit cleared" and "Client paid in full" are worked out from the client's payments. A person without the tick does not get those,
     so the page of a person who has it writes the answer on the check, and the others read it there */
  function known(c) { return c.known ? { done: !!c.known.done, date: c.known.date || "" } : { done: false, date: "", unknown: true }; }
  function tellChecks() {
    if (!who || !who.money || !canMoney()) return;
    Object.keys(D.jobs).forEach(function (k) { if (!D.jobs[k].archived) (D.jobs[k].checks || []).forEach(function (c) { if (!c.auto || (c.role !== "deposit" && c.role !== "paid")) return; var a = autoCheck(k, c), n = { done: a.done, date: a.date }; if (!same(c.known, n)) c.known = n; }); });
  }
  /* a line that is a percentage of others, with a yes and no signed paper: its sum moves with those lines. A page that sees client prices writes it on the line, for the database and the others */
  function tellPct() {
    if (!who || !who.money || !canMoney()) return;
    D.items.forEach(function (l) { if (!isPct(l) || !isYes(l) || l.nc || l.g === "signed" || l.vo) return; /* signed: also while its paper is still on the way to this page */ var p = linePrice(l); if (typeof p === "number" && p !== l.price) l.price = p; });
  }
  function find(kind, id) {
    if (kind === "settings") return D.settings; if (kind === "template") return D.template;
    if (kind === "options") return D.options && D.options[id] ? { v: D.options[id] } : undefined; if (kind === "lists") return D.lists ? { v: D.lists } : undefined;
    if (MAPS.indexOf(kind) >= 0) return (D[kind] || {})[id];
    if (LISTED.indexOf(kind) >= 0) return (D[kind] || []).filter(function (r) { return r.id === id; })[0];
    var a = inJobs(kind), hit; a.jobs().forEach(function (k) { (a.get(k) || []).forEach(function (r) { if (r.id === id) hit = r; }); }); return hit;
  }
  function takeOut(kind, id) {
    if (MAPS.indexOf(kind) >= 0) { delete D[kind][id]; if (kind === "jobs") ["clientMoney", "files", "notes", "copies", "warnings"].forEach(function (z) { if (D[z]) delete D[z][id]; }); return; }
    var cut = function (a) { for (var i = (a || []).length - 1; i >= 0; i--) if (a[i].id === id) a.splice(i, 1); };
    if (LISTED.indexOf(kind) >= 0) return cut(D[kind]);
    if (["papers", "cinvoices", "copies", "files", "notes"].indexOf(kind) >= 0) { var a = inJobs(kind); a.jobs().forEach(function (k) { cut(a.get(k)); }); }
  }
  /* puts a whole new record in; sort() gives it its place */
  function putIn(kind, id, job, data) {
    if (kind === "settings" || kind === "template") D[kind] = data; else if (kind === "options") D.options[id] = data.v || []; else if (kind === "lists") D.lists = data.v || [];
    else if (MAPS.indexOf(kind) >= 0) D[kind][id] = data; else if (LISTED.indexOf(kind) >= 0) D[kind].push(data);
    else inJobs(kind).make(job).push(data);
  }
  function ordOf(kind) { return function (r) { var o = O.get(K(kind, typeof r === "string" ? r : r.id)); return o === undefined ? Infinity : o; }; }
  function sortBy(a, f) { return a.map(function (x, i) { return [f(x), i, x]; }).sort(function (x, y) { return x[0] - y[0] || x[1] - y[1]; }).map(function (x) { return x[2]; }); }
  /* 2 records with the same place number stand in the order of their ids, so the order is the same for everybody */
  function byPlace(oa, ia, ob, ib) { return oa < ob ? -1 : oa > ob ? 1 : ia < ib ? -1 : ia > ib ? 1 : 0; }
  function sorted(a, kind) { var o = ordOf(kind), id = function (r) { return typeof r === "string" ? r : r.id; }, b = a.map(function (x, i) { return [o(x), id(x), i, x]; }).sort(function (x, y) { return x[0] === Infinity && y[0] === Infinity ? x[2] - y[2] : byPlace(x[0], x[1], y[0], y[1]); }).map(function (x) { return x[3]; }); return b.every(function (x, i) { return x === a[i]; }) ? null : b; }
  /* puts the lists back in the order of their place numbers, keeping the same list objects */
  function sort(kinds) {
    MAPS.forEach(function (kind) { if (!kinds[kind]) return; var ids = Object.keys(D[kind]), b = sorted(ids, kind); if (b) { var o = D[kind], keep = b.map(function (id) { return o[id]; }); ids.forEach(function (id) { delete o[id]; }); b.forEach(function (id, i) { o[id] = keep[i]; }); } });
    LISTED.forEach(function (kind) { if (!kinds[kind]) return; var b = sorted(D[kind], kind); if (b) D[kind].splice.apply(D[kind], [0, b.length].concat(b)); });
    ["papers", "cinvoices", "copies", "files", "notes"].forEach(function (kind) { if (!kinds[kind]) return; var a = inJobs(kind); a.jobs().forEach(function (k) { var l = a.get(k), b = l && sorted(l, kind); if (b) l.splice.apply(l, [0, b.length].concat(b)); }); });
  }
  /* fills in what the screens expect on every record, as loading a data file does */
  function tidy() {
    D.version = 7; if (D.settings) { D.settings.today = D.settings.today || ""; }
    ["clientMoney", "warnings", "files", "notes", "copies", "suppliers", "clients", "people", "jobs", "options"].forEach(function (k) { if (!D[k]) D[k] = {}; });
    ["quotes", "pastJobs", "supInv", "items", "cards", "lists"].forEach(function (k) { if (!D[k]) D[k] = []; });
    /* while the app is open an item may come before its paper, or its paper may be out on this page only: the item stays as the database has it. When everything is loaded at once, an item without its paper has nothing signed */
    var on = !started ? [] : D.items.filter(function (l) { return l.g === "signed"; }).map(function (l) { return [l, l.paper]; }); fill(); upgradeData(D);
    Object.keys(D.jobs).forEach(function (k) { var j = D.jobs[k]; ["stageLog", "log", "terms"].forEach(function (f) { if (!Array.isArray(j[f])) j[f] = []; }); if (!j.seen) j.seen = {}; });
    DONE = LR("done"); w4Fill(); on.forEach(function (x) { x[0].g = "signed"; x[0].paper = x[1]; });
  }
  /* a record that came without some of its parts (a freelancer gets only a few) still has to draw */
  function fill() {
    var need = function (o, a, v) { a.forEach(function (k) { if (o[k] === undefined || o[k] === null) o[k] = v === undefined ? [] : typeof v === "object" ? copy(v) : v; }); };
    /* a freelancer gets only names of people: their own role comes from the sign-in */
    if (who && who.person) { var u = D.people[who.person] = D.people[who.person] || { name: who.name || "", full: who.name || "", left: "" }; if (!u.role) { u.role = who.role; u.money = !!who.money; } }
    Object.keys(D.people).forEach(function (p) { need(D.people[p], ["name"], ""); if (!D.people[p].full) D.people[p].full = D.people[p].name; });
    Object.keys(D.jobs).forEach(function (k) { var j = D.jobs[k]; need(j, ["dates", "team", "stages", "checks"]); need(j, ["contact"], {}); need(j, ["stage"], 0); if (j.priceCur === undefined) j.priceCur = ""; if (j.real === undefined) j.real = true; if (!j.stages.length) (D.template.stages || [{ t: "" }]).forEach(function (s) { j.stages.push({ t: s.t || s.n || "", due: "" }); }); });
    D.items.forEach(function (l) { need(l, ["costs", "hist", "extras", "opts"]); need(l, ["n", "qty"], ""); need(l, ["st"], "quoted"); });
    D.quotes.forEach(function (q) { need(q, ["lines", "files"]); }); D.supInv.forEach(function (v) { need(v, ["lines", "pays", "log"]); });
    D.cards.forEach(function (c) { need(c, ["steps", "members", "comments", "files", "log"]); need(c, ["title", "due"], ""); });
    Object.keys(D.suppliers).forEach(function (s) { need(D.suppliers[s], ["cats", "tags", "contacts"]); need(D.suppliers[s], ["name"], ""); });
    Object.keys(D.clientMoney).forEach(function (k) { (D.clientMoney[k].signed || []).forEach(function (p) { need(p, ["lines"]); }); (D.clientMoney[k].invoices || []).forEach(function (v) { need(v, ["rec", "bf", "log"]); }); });
  }
  /* changes an object to look like another one, but keeps the same objects inside it, because an open form may hold on to them */
  function graft(to, from) {
    Object.keys(to).forEach(function (k) { if (!own(from, k)) delete to[k]; });
    Object.keys(from).forEach(function (k) { to[k] = graftVal(to[k], from[k]); });
    return to;
  }
  function graftVal(a, b) {
    if (isObj(a) && isObj(b)) return graft(a, b);
    if (Array.isArray(a) && Array.isArray(b)) {
      var byId = {}, ids = b.length && b.every(function (x) { return isObj(x) && x.id; });
      if (ids) a.forEach(function (x) { if (isObj(x) && x.id) byId[x.id] = x; });
      var out = b.map(function (x, i) { return ids ? (byId[x.id] ? graft(byId[x.id], x) : x) : graftVal(a[i], x); });
      a.length = 0; out.forEach(function (x) { a.push(x); }); return a;
    }
    return b;
  }

  /* ---------- places: only the rows whose place changed get a new number ---------- */
  function places() {
    var moved = [];
    groups().forEach(function (g) {
      var rows = g[1], n = rows.length, ord = rows.map(function (r) { return O.get(K(r.kind, r.id)); });
      var after = function (i, j) { return byPlace(ord[j], rows[j].id, ord[i], rows[i].id) <= 0; }; /* row i may stand after row j */
      if (ord.every(function (x, i) { return x !== undefined && (!i || after(i, i - 1)); })) return;
      /* the longest run that is still in order keeps its numbers */
      var tail = [], prev = [], keep = {};
      ord.forEach(function (x, i) { if (x === undefined) return; var lo = 0, hi = tail.length; while (lo < hi) { var m = (lo + hi) >> 1; if (after(i, tail[m])) lo = m + 1; else hi = m; } prev[i] = lo ? tail[lo - 1] : -1; tail[lo] = i; });
      for (var t = tail.length ? tail[tail.length - 1] : -1; t >= 0; t = prev[t]) keep[t] = 1;
      for (var i = 0; i < n; i++) {
        if (keep[i]) continue;
        var j = i; while (j < n && !keep[j]) j++;
        var a = i ? ord[i - 1] : null, b = j < n ? ord[j] : null;
        while (b !== null && a !== null && (b - a) / (j - i + 1) < 1e-7) { keep[j] = 0; while (j < n && !keep[j]) j++; b = j < n ? ord[j] : null; }
        for (var q = i; q < j; q++) { var c = q - i + 1; ord[q] = a === null && b === null ? c : b === null ? Math.floor(a) + c : a === null ? b - (j - i + 1) + c : a + (b - a) * c / (j - i + 1); moved.push([rows[q], ord[q]]); }
        i = j - 1;
      }
    });
    return moved;
  }

  /* ---------- looking for changes ----------
     Each look compares D with the last look. What changed goes on your last Undo step, and to the database. */
  function mark(entry) { hold(); scan(); entry.chg = new Map(); soon(); return entry; }
  function note(ch) {
    var top = undoStack[undoStack.length - 1]; if (!top || !top.chg) return; var c = top.chg.get(ch.key);
    if (!c) { top.chg.set(ch.key, ch); return; }
    if (ch.gone) { if (c.made) top.chg.delete(ch.key); else { Object.keys(ch.was).forEach(function (k) { if (!own(c.o, k) && !own(c.n, k)) c.o[k] = ch.was[k]; }); c.gone = true; c.was = Object.assign({}, ch.was, c.o); Object.keys(c.n).forEach(function (k) { if (!own(c.o, k)) delete c.was[k]; }); } return; }
    if (ch.made && c.gone) { c.gone = false; c.o = {}; c.n = {}; Object.keys(Object.assign({}, c.was, ch.n)).forEach(function (k) { if (!sameText(c.was[k], ch.n[k])) { if (own(c.was, k)) c.o[k] = c.was[k]; if (own(ch.n, k)) c.n[k] = ch.n[k]; c.keys[k] = 1; } }); return; }
    Object.keys(ch.keys).forEach(function (k) { if (!c.keys[k] && !c.made) { if (own(ch.o, k)) c.o[k] = ch.o[k]; } c.keys[k] = 1; if (own(ch.n, k)) c.n[k] = ch.n[k]; else delete c.n[k]; });
    if (ch.no !== undefined) { if (c.oo === undefined) c.oo = ch.oo; c.no = ch.no; }
  }
  /* a stored file and its record carry the same id: the database checks this for a freelancer */
  var upIds = {};
  function fileIds() {
    if (!Object.keys(upIds).length) return;
    var fix = function (kind, id, a) { (a || []).forEach(function (f) { var n = f && upIds[f.path], w = n && W.get(K(kind, id || f.id)); if (!n || a.some(function (x) { return x.id === n; })) return; if (id ? w && (w.s.files || "").indexOf(JSON.stringify(f.id)) >= 0 : w) return; f.id = n; delete upIds[f.path]; }); };
    D.cards.forEach(function (c) { fix("cards", c.id, c.files); }); Object.keys(D.files).forEach(function (k) { fix("files", "", D.files[k]); });
  }
  /* what this person changed on this page, with the time. Work that an earlier page left on the device may come back after that, and the newest has to count. touched: the time of the last one */
  var done1 = [], touched = 0;
  function scan(quiet) {
    if (!started) return false; fileIds(); newSteps(); tellChecks(); tellPct();
    var seen = new Set(), any = false, moved = new Map(); places().forEach(function (m) { moved.set(K(m[0].kind, m[0].id), m[1]); });
    groups().forEach(function (g) {
      g[1].forEach(function (r) {
        /* 2 records of a kind never share an id: the second would be lost */
        if (seen.has(K(r.kind, r.id)) && r.ref.id) r.ref.id = r.id = newId(String(r.id).replace(/\d.*$/, "") || "r");
        var key = K(r.kind, r.id), w = W.get(key), s = texts(r.kind, r.ref), ch = null; seen.add(key);
        if (!w) { if (moved.has(key)) O.set(key, moved.get(key)); ch = { key: key, kind: r.kind, id: r.id, job: r.job, made: true, o: {}, n: s, keys: {} }; Object.keys(s).forEach(function (k) { ch.keys[k] = 1; }); }
        else {
          var o = {}, n = {}, ks = {}, hit = false;
          Object.keys(s).forEach(function (k) { if (s[k] !== w.s[k]) { hit = true; ks[k] = 1; n[k] = s[k]; if (own(w.s, k)) o[k] = w.s[k]; } });
          Object.keys(w.s).forEach(function (k) { if (!own(s, k)) { hit = true; ks[k] = 1; o[k] = w.s[k]; } });
          if (hit) ch = { key: key, kind: r.kind, id: r.id, job: r.job, o: o, n: n, keys: ks, all: s };
          if (moved.has(key)) { ch = ch || { key: key, kind: r.kind, id: r.id, job: r.job, o: {}, n: {}, keys: {} }; ch.oo = O.get(key); ch.no = moved.get(key); O.set(key, ch.no); }
        }
        if (ch && (!quiet || quiet === "undo")) { touched = Date.now(); done1.push({ key: key, at: touched, o: w ? w.s : {}, n: s, moved: ch.no !== undefined }); if (done1.length > 2000) done1.shift(); }
        if (ch) { any = true; W.set(key, { kind: r.kind, id: r.id, job: r.job, s: s }); if (!quiet) note(ch); }
      });
    });
    W.forEach(function (w, key) { if (seen.has(key)) return; any = true; W.delete(key); if (!quiet) note({ key: key, kind: w.kind, id: w.id, job: w.job, gone: true, was: w.s, o: {}, n: {}, keys: {} }); });
    if (any) paint();
    return any;
  }
  var soonT = 0;
  function soon() { clearTimeout(soonT); soonT = setTimeout(function () { scan(); send(); }, 0); }
  /* everything the database does not have yet, as far as this page knows */
  /* a fixed copy goes to the database as it was made. A correction or a cancellation of it follows in the save after that */
  function asMade(kind, s) { return kind === "copies" ? Object.assign({}, s, { fix: "[]", cancelled: "null" }) : s; }
  function diff() {
    var ops = [];
    W.forEach(function (w, key) {
      var s = S.get(key), g = GONE.get(key), i = key.indexOf("|"), kind = key.slice(0, i), id = key.slice(i + 1), ord = O.get(key); if (!s || !s.ver) w = { job: w.job, s: asMade(kind, w.s) };
      if (!s && g && g.ver) { ops.push({ kind: kind, id: id, undel: true, ver: g.ver }); return; }
      var set = {}, un = [], any = false;
      Object.keys(w.s).forEach(function (k) { if (!s || !sameText(s.s[k], w.s[k])) { set[k] = JSON.parse(w.s[k]); any = true; } });
      /* a record the database has never had goes whole */
      if (any && s && !s.ver) Object.keys(w.s).forEach(function (k) { set[k] = JSON.parse(w.s[k]); });
      if (s) Object.keys(s.s).forEach(function (k) { if (!own(w.s, k)) { un.push(k); any = true; } });
      if (!s || any || (ord !== undefined && s.ord !== ord) || s.job !== w.job) { var op = { kind: kind, id: id, job: w.job, ord: ord === undefined ? 0 : ord, ver: s ? s.ver : 0, set: set }; if (un.length) op.unset = un; ops.push(op); }
    });
    S.forEach(function (s, key) { if (!W.has(key) && s.ver) { var i = key.indexOf("|"); ops.push({ kind: key.slice(0, i), id: key.slice(i + 1), ver: s.ver, del: true }); } });
    ops.sort(function (a, b) { return (a.undel ? 0 : 1) - (b.undel ? 0 : 1) || (a.del ? 1 : 0) - (b.del ? 1 : 0) || (RANK.indexOf(a.kind) - RANK.indexOf(b.kind)) * (a.del ? -1 : 1); });
    return ops;
  }
  /* what goes in 1 save: a deleted record first has to be back before it can be changed */
  function firstOf(ops) { return ops.length && ops[0].undel ? ops.filter(function (o) { return o.undel; }) : ops; }
  /* a save without an answer: nobody knows if the database has it */
  function asking() { var y = false; SENT.forEach(function (l) { if (l.some(function (a) { return a.open; })) y = true; }); return y; }
  function pending() { if (!started) return false; scan(); return sending || asking() || diff().length > 0; }
  /* what a save asks for 1 record: the version it stands on, and per field what was there and what is wanted */
  function tryOf(op) {
    var key = K(op.kind, op.id), s = S.get(key), g = GONE.get(key), w = W.get(key), a = { key: key, kind: op.kind, id: op.id, job: w ? w.job : (s || {}).job || "", act: op.del ? "del" : op.undel ? "undel" : s ? "set" : "new", ver: op.ver || 0, was: {}, set: {}, ord0: (s || g || {}).ord, ord: O.get(key), open: true };
    if (a.act === "set" || a.act === "new") { var ws = a.act === "new" ? asMade(op.kind, w.s) : w.s; changed(s ? s.s : {}, ws).forEach(function (k) { a.was[k] = s && own(s.s, k) ? s.s[k] : null; a.set[k] = own(ws, k) ? ws[k] : null; }); }
    return a;
  }
  function changed(a, b) { return Object.keys(Object.assign({}, a, b)).filter(function (k) { return !sameText(a[k], b[k]); }); }
  /* a snapshot with 1 such save put on it */
  function over(b, a) { var s = Object.assign({}, b ? b.s : {}); Object.keys(a.set).forEach(function (k) { if (a.set[k] === null) delete s[k]; else s[k] = a.set[k]; }); return { ord: a.ord, s: s }; }
  /* Was it my save? What a row holds does not prove it: 2 people can type the same, and someone may have changed it back since. The history of the record does. Its entry right after
     the version my save stood on has to be by me, with exactly the fields I sent and their values. hit: true, false, or "maybe" when a part is hidden from me or the history is closed.
     It is only asked when a save got no clear answer and the record has moved on. l: [{kind, id, ver, tries}] */
  function puts(a) { return a.act === "set" || a.act === "new"; }
  function judge(l) {
    var open1 = function (x) { return x.tries.filter(function (a) { return puts(a) && a.hit === undefined && a.ver < x.ver; }); };
    return Promise.all(l.filter(function (x) { return open1(x).length; }).map(function (x) {
      return rpc("history", { kind: x.kind, id: x.id }).then(function (h) {
        open1(x).forEach(function (a) { var c = (h || []).filter(function (e) { return e.ver === a.ver + 1; })[0]; a.hit = !!c && c.by === who.person && wasMine(a, c.changed || {}); });
      }, function (e) { if (!answered(e)) throw e; open1(x).forEach(function (a) { a.hit = "maybe"; }); });
    }));
  }
  function clear(r) { return !(SENT.get(K(r.kind, r.id)) || []).some(function (a) { return puts(a) && a.hit === undefined && a.ver < (r.ver || 0); }); }
  function wasMine(a, c) {
    var nil = function (x) { return x === undefined || x === null; }, mine = Object.keys(a.set).filter(function (k) { return !nil(un(a.set[k])) || !nil(un(a.was[k])); }), theirs = Object.keys(c).filter(function (k) { return k.charAt(0) !== "_" && !(nil(c[k].o) && nil(c[k].n)); }), sure = true;
    if (!same(mine.sort(), theirs.sort()) || (a.act === "set" && a.ord !== undefined && a.ord !== (c._ord ? c._ord.n : a.ord0))) return false;
    /* the database may take an amount out of a trail line, and hides from me what I may not see */
    return mine.every(function (k) { var v = un(a.set[k]); if (nil(v) ? nil(c[k].n) : same(c[k].n, v)) return true; sure = false; return (!!c[k].h && seen1(c[k].n, v)) || k === "log" || k === "hist"; }) && (sure || "maybe");
  }
  /* n came with something hidden: what can be seen of it has to be the same */
  function seen1(n, v) {
    if (n === undefined || n === null || same(n, v)) return true; if (typeof n === "string" && typeof v === "string") { var at = 0; return n.indexOf("(hidden)") >= 0 && n.split("(hidden)").every(function (x) { var i = v.indexOf(x, at); at = i + x.length; return i >= 0; }); }
    return !!v && typeof v === "object" && typeof n === "object" && Array.isArray(n) === Array.isArray(v) && (!Array.isArray(n) || n.length === v.length) && Object.keys(n).every(function (k) { return k === "_h" || seen1(n[k], v[k]); });
  }
  function judgeRows(rows) { return judge(newest(rows).map(function (r) { return { kind: r.kind, id: r.id, ver: r.ver || 0, tries: SENT.get(K(r.kind, r.id)) || [] }; })); }
  /* Which of my saves does the database have: the 1 that fits. When 2 different ones may be it, nobody can tell, and what they touched counts as changed by both */
  var UNSURE = '"\\u0000"';
  function arrived(l) {
    var c = l.filter(function (a) { return a.hit === true; }); if (!c.length) c = l.filter(function (a) { return a.hit === "maybe"; });
    c = c.filter(function (a, i) { return !c.slice(0, i).some(function (z) { return z.ord === a.ord && !changed(z.set, a.set).length; }); }); if (c.length < 2) return c[0] || null;
    var x = Object.assign({}, c[0], { ver: -2, set: {}, ord: c[0].ord0 }); c.forEach(function (a) { Object.keys(a.set).forEach(function (k) { x.set[k] = UNSURE; }); }); return x;
  }
  function settled(key, ver) { var l = (SENT.get(key) || []).filter(function (a) { return a.ver >= ver; }); if (l.length) SENT.set(key, l); else SENT.delete(key); }
  /* ---------- work that would be lost ----------
     1 answer for the browser's warning, the Mac app's Quit and the reload: a change not saved yet, a file going up, or something typed in a form, a card, a note or a new card. */
  var typedIn = new WeakSet();
  function draftNow() { var g = { qtsave: function () { return quoteDraft; }, supsave: function () { return supDraft; }, sgsave: function () { return sigDraft; }, jobsave: function () { return jobDraft; }, itemsave: function () { return itemDraft; }, sisave: function () { return siDraft; }, tmsave: function () { return tmDraft; }, datessave: function () { return datesDraft; } }; for (var k in g) if (dlg.querySelector("[data-" + k + "]")) return g[k](); return null; }
  function moved(i) { return i.type === "checkbox" || i.type === "radio" ? i.checked !== i.defaultChecked : i.tagName === "SELECT" ? Array.prototype.some.call(i.options, function (o) { return o.defaultSelected; }) ? !(i.selectedOptions[0] || {}).defaultSelected : i.selectedIndex > 0 : i.type === "file" ? !!(i.files && i.files.length) : i.value !== i.defaultValue; }
  function formOpen() {
    if (!dlg.open) return false; if (cardDirty().length) return true; var d = draftNow(); if (d) return typedIn.has(d);
    return !!dlg.querySelector("[data-formsave],[data-datasave]") && Array.prototype.some.call(dlg.querySelectorAll("input,select,textarea"), moved);
  }
  function loose() { var n = state.noteD, b = state.addBox, e = document.querySelector("[data-ednin]"); return !!(n && n.t && n.t.trim()) || !!(b && b.title && b.title.trim()) || !!(e && moved(e)); }
  function unsaved() { return started && (pending() || uploads.some(function (u) { return u.state === "up"; }) || formOpen() || loose()); }

  /* What a new version would lose although nothing waits to be saved: a form closed by accident that can still come back, and a message with the person's own words or choice */
  function leftOver() { return !started ? { forms: [], notes: [] } : { forms: [lostDraft, lostForm, lostKeep].filter(Boolean), notes: says.filter(function (n) { return n.mine; }) }; }

  /* ---------- kept on this device until the database has it ----------
     A change is written here before it is sent and taken out after the answer, so a crash or a reload with no internet loses nothing: what is not sent, what is on
     its way, and what was sent without an answer. The same for typed text of a card, a note and a new card. Every open page has its own line, under the number of
     the sign-in: another person's work is never read. A line is taken away only when its work is safe somewhere else. */
  var uid = "", tabId = "", disk0 = null, line2 = Promise.resolve(true), lastKept = "", noDisk = false, diskSay = null;
  var drafts0 = [], draftSay = {}; /* drafts0: text of cards from an earlier page, until its card is opened. It is safe on the device, so closing the page does not ask about it */
  function onDisk(mode, f) {
    if (!disk0) disk0 = new Promise(function (ok, no) { var q = indexedDB.open("eventive-" + REF, 1); q.onupgradeneeded = function () { q.result.createObjectStore("unsent", { keyPath: "tab" }); }; q.onsuccess = function () { ok(q.result); }; q.onerror = function () { disk0 = null; no(q.error); }; });
    var job = disk0.then(function (db) { return new Promise(function (ok, no) { var t = db.transaction("unsent", mode), q = f(t.objectStore("unsent")); t.oncomplete = function () { ok(q && q.result); }; t.onerror = t.onabort = function () { no(t.error); }; }); });
    return Promise.race([job, new Promise(function (ok, no) { setTimeout(function () { no(new Error("the device does not answer")); }, 5000); })]);
  }
  function drafts() {
    var o = {}, any = false, c = cardDirty(), n = state.noteD, b = state.addBox;
    o.cv = drafts0.slice(); if (c.length) { o.cv.push({ id: state.cv.id, txt: {}, was: {}, ns: state.cv.ns || null }); c.forEach(function (k) { var x = o.cv[o.cv.length - 1]; x.txt[k] = state.cv.txt[k]; if (state.cv.was[k] !== undefined) x.was[k] = state.cv.was[k]; }); } any = o.cv.length > 0;
    if (n && n.t && n.t.trim()) { any = true; o.note = n; } if (b && b.title && b.title.trim()) { any = true; o.add = b; }
    return any ? o : null;
  }
  /* 1 line for each record that is not settled: what it stood on (base), what is wanted (want), both only for the fields that changed, and the saves without an
     answer. all is the whole text, for a record that was deleted in between; thin leaves it out, when the person may no longer see everything in it */
  /* a new card that was undone while its first save was on its way: that save can still land, however late, so the deletion is remembered */
  function ghosts(l) { return (l || []).filter(function (a) { return a.act === "new"; }); }
  function unsent(thin) {
    var ks = new Map(); SENT.forEach(function (l, key) { if (!W.has(key) && !S.has(key) && !GONE.has(key) && ghosts(l).length) ks.set(key, 1); }); diff().forEach(function (o) { ks.set(K(o.kind, o.id), 1); }); SENT.forEach(function (l, key) { if (l.some(function (a) { return a.open; })) ks.set(key, 1); }); if (FLY) FLY.forEach(function (a, key) { ks.set(key, 1); });
    return Array.from(ks.keys()).map(function (key) {
      var s = S.get(key), g = GONE.get(key), b = s || g, w = W.get(key), i = key.indexOf("|"), tr = (SENT.get(key) || []).concat(FLY && FLY.get(key) ? [FLY.get(key)] : []);
      var r = { kind: key.slice(0, i), id: key.slice(i + 1), job: (w || b || {}).job || "", st: s ? "live" : g ? "gone" : "new", ver: b ? b.ver : 0, ord0: b ? b.ord : null, ord: O.get(key), base: {}, want: {}, tr: tr };
      if (!w) { r.del = true; return r; }
      var ps = b ? b.s : {}, put = function (k) { r.base[k] = own(ps, k) ? ps[k] : null; r.want[k] = own(w.s, k) ? w.s[k] : null; }; changed(ps, w.s).forEach(put); tr.forEach(function (a) { Object.keys(a.set).forEach(put); });
      if (!thin) { r.all = w.s; var f = find(r.kind, r.id); r.h = f && f._h !== undefined ? f._h : b && b.h; } return r;
    });
  }
  /* true when it is on the device */
  function keep(thin) {
    if (!started || !uid) return line2;
    var x = { tab: tabId, uid: uid, at: touched, money: !!who.money, recs: unsent(thin), drafts: drafts() }; if (aside.length) x.typed = aside; var t = JSON.stringify(x), any = x.recs.length || x.drafts || x.typed; if (t === lastKept) return line2; lastKept = t; x = JSON.parse(t);
    line2 = line2.then(function () { return onDisk("readwrite", function (st) { return any ? st.put(x) : st.delete(x.tab); }); }).then(function () { diskIs(true); return true; }, function () { if (lastKept === t) lastKept = ""; if (any) diskIs(false); return false; }); return line2;
  }
  /* the device cannot keep anything: that is said once, and the mark at the top says it for as long as it is so */
  function diskIs(ok) {
    if (ok === !noDisk) return; noDisk = !ok; if (!started) return; if (ok) { unsay(diskSay); diskSay = null; } else diskSay = tell("bad", "This device cannot keep your unsaved work.", "Until the mark at the top says Saved, your changes are only on this screen. Leave the app open, and free some space on this device.");
    mark1();
  }
  function forget() { lastKept = ""; line2 = line2.then(function () { return onDisk("readwrite", function (st) { return st.delete(tabId); }); }).then(function () { return true; }, function () { return false; }); return line2; }
  /* What earlier pages of this person left behind, 1 page after the other. A page that is still open keeps its own: its line is taken over only when that page is gone */
  var bringing = Promise.resolve(), older = 0; /* older: pages whose work is not back yet */
  function takeOver() {
    var my = epoch, me1 = uid, on = function () { return my === epoch && started; }, slow = null;
    var read = function () { return onDisk("readonly", function (st) { return st.getAll(); }).then(function (all) { unsay(slow); return all; }, function () {
      if (!on()) return []; if (!slow) slow = tell("bad", "The work kept on this device could not be read yet.", "If you had changes that were not saved, they are still on this device. The app keeps trying."); return new Promise(function (ok) { setTimeout(ok, 2000); }).then(function () { return on() ? read() : []; });
    }); };
    read().then(function (all) {
      all.filter(function (x) { return x.uid === me1 && x.tab !== tabId; }).forEach(function (x) {
        var began = false, one = function () {
          return on() ? onDisk("readonly", function (st) { return st.get(x.tab); }).then(function (y) {
            if (!y) return; var z = sift(y); y = z.good; if (!y) { cannotRead(); return; } return calm().then(function () { return level(y); }).then(function () { return judge((y.recs || []).map(function (r) { var s = S.get(K(r.kind, r.id)); return { kind: r.kind, id: r.id, ver: s ? s.ver : 0, tries: r.tr || [] }; })); }).then(calm).then(function () { if (!on()) return; began = true; var odd = bring(y); if (odd.length) { z.bad = z.bad || { tab: y.tab, uid: y.uid, money: y.money }; z.bad.recs = (z.bad.recs || []).concat(odd); } if (z.bad) cannotRead(); return keep(); }).then(function (kept) { if (kept === true && on()) return onDisk("readwrite", function (st) { return z.bad ? st.put(z.bad) : st.delete(y.tab); }); });
          /* no internet just now, or the device is slow: the work stays where it is, and this is tried again */
          }).catch(function () { return began ? null : new Promise(function (ok) { setTimeout(ok, 1500); }).then(one); }) : null;
        }, end = function () { if (my === epoch) { older--; paint(); } }, go = function () { if (!on()) return; older++; paint(); bringing = bringing.then(one, one).then(end, end); return bringing; };
        if (navigator.locks) navigator.locks.request("eventive-" + x.tab, go).catch(function () { }); else go();
      });
    }).catch(function () { });
  }
  function cannotRead() { tell("mix", "Some of the work kept on this device cannot be read.", "It stays on this device, and nothing else is held up by it. If a change of yours is missing, make it once more."); }
  /* Kept work in 2 parts: what has the form this page knows, and what has not. The second stays on the device as it is. good is null when there is nothing to bring */
  function sift(y) {
    var bad = { tab: y.tab, uid: y.uid, money: y.money }, no = false, part = function (a, f, put) { if (a === undefined || a === null) return []; if (!Array.isArray(a)) { no = true; put(a); return []; } var b = a.filter(function (x) { return !f(x); }); if (b.length) { no = true; put(b); } return a.filter(f); };
    var words = function (o) { return isObj(o) && Object.keys(o).every(function (k) { return typeof o[k] === "string"; }); }, d = y.drafts, dd = {}, bd = {};
    var g = { tab: y.tab, uid: y.uid, at: y.at, money: y.money, recs: part(y.recs, function (r) { return isObj(r) && RANK.indexOf(r.kind) >= 0 && typeof r.id === "string" && Array.isArray(r.tr) && r.tr.every(function (a) { return isObj(a) && isObj(a.set) && isObj(a.was); }) && (r.del === true || (isObj(r.want) && isObj(r.base))); }, function (b) { bad.recs = b; }),
      typed: part(y.typed, function (x) { return isObj(x) && typeof x.v === "string"; }, function (b) { bad.typed = b; }) };
    if (d !== undefined && d !== null && !isObj(d)) { no = true; bad.drafts = d; } else if (d) {
      dd.cv = part(d.cv, function (c) { return isObj(c) && typeof c.id === "string" && words(c.txt); }, function (b) { bd.cv = b; });
      [["note", "t"], ["add", "title"]].forEach(function (k) { var x = d[k[0]]; if (x === undefined || x === null) return; if (isObj(x) && typeof x[k[1]] === "string") dd[k[0]] = x; else { no = true; bd[k[0]] = x; } }); if (Object.keys(bd).length) bad.drafts = bd;
    }
    g.drafts = dd; if (!g.typed.length) delete g.typed; return { good: g.recs.length || g.typed || dd.note || dd.add || (dd.cv || []).length || !no ? g : null, bad: no ? bad : null };
  }
  /* The other page may have seen more than this one: then this one first gets the newest rows. Without them a deletion of a record that is not here yet would be forgotten */
  function level(y) {
    var behind = function () { return (y.recs || []).some(function (r) { var k = K(r.kind, r.id); return r.st !== "new" && r.ver > Math.max((S.get(k) || {}).ver || 0, (GONE.get(k) || {}).ver || 0); }); };
    if (!behind()) return; return queue(pull).then(function (ok) { if (!ok && behind()) throw new Error("not up to date yet"); return new Promise(function (go) { (function look() { if (!started || (!sending && !waiting.length)) return go(); drain(); setTimeout(look, 300); })(); }); });
  }
  function calm() { return new Promise(function (ok) { (function look() { if (!started || !busy()) return ok(); setTimeout(look, 300); })(); }); }
  /* Puts kept work on top of what is here now, each field against what it stood on when it was made. What has changed since, in the database or by another page of
     this person, is put together part by part, and what cannot be is said. */
  function bring(y) {
    scan(); touched = Math.max(touched, y.at || 0); var kinds = {}, n = 0, lost = [], lone = [], odd = [], decs = [], again = []; /* again: what I did once more on this page, later */
    /* shut: this was typed while client prices could be seen, and now they cannot. What holds an amount is not brought back; its words are shown without the amount */
    var shut = !who.money && y.money !== false, hid = function (s) { return shut ? maskAmt(s, "(hidden)") : String(s); }, amt = function (v, k) { return shut && (typeof v === "string" ? maskAmt(v, "") !== v : typeof v === "number" ? k === "amt" || k === "rate" : !!v && typeof v === "object" && Object.keys(v).some(function (z) { return amt(v[z], z); })); };
    var one = function (r) {
      var key = K(r.kind, r.id), s = S.get(key), w = W.get(key), cur = find(r.kind, r.id), ver = s ? s.ver : 0, hit = arrived(r.tr); kinds[r.kind] = 1; n++;
      /* a save of it may still arrive: the database takes it only on the version it was made for. It counts here only when that work is on this page too, or its arrival would look like something I took out */
      var late = function () { var l = r.tr.filter(function (a) { return a.ver >= ver; }); l.forEach(function (a) { a.open = false; }); if (l.length) SENT.set(key, (SENT.get(key) || []).concat(l)); };
      if (r.del) { if (!cur) { n--; if (!s && !GONE.has(key) && ghosts(r.tr).length) { ghosts(r.tr).forEach(function (a) { a.open = false; }); SENT.set(key, (SENT.get(key) || []).concat(ghosts(r.tr))); } return; } if (s && s.ver === (hit ? hit.ver + 1 : r.ver) && !changed(s.s, w ? w.s : {}).length) { takeOut(r.kind, r.id); late(); } else lost.push({ key: key, kind: r.kind, id: r.id, delMine: true, seen: texts(r.kind, cur) }); return; }
      if (shut) { /* a change that holds an amount goes, 1 entry or 1 field at a time; a client paper, and a new item with a client price, as a whole */
        var away = [], d0 = r.kind === "items" && r.st === "new" ? decOf(r.want) : {}; if (r.kind === "papers" || r.kind === "cinvoices" || r.kind === "copies" || Object.keys(d0).some(function (k) { return typeof d0[k] === "number" || (d0[k] && typeof d0[k].price === "number"); })) { lone.push(hid(nameOf(r.kind, cur || un1(over(null, { set: r.want }).s))) + ": your change to its client price"); return; }
        Object.keys(r.want).forEach(function (k) { var v = without1(un(r.base[k]), un(r.want[k]), k === "costs" || k === "extras" ? function () { return false; } : amt, k === "log" || k === "hist" ? [] : away, k); r.want[k] = v === undefined ? null : JSON.stringify(v); }); lone = lone.concat(away.map(hid)); delete r.all; if (r.st === "new" && away.length) return;
      }
      if (!r.all && r.st === "new") r.all = over(null, { set: r.want }).s;
      var whole = function () { var d = {}; if (!r.all) return null; Object.keys(r.all).forEach(function (k) { d[k] = un(r.all[k]); }); if (r.h !== undefined) d._h = r.h; dress(r.kind, d); return d; }, d = whole();
      if (!cur) {
        if (!d) { lone = lone.concat(added(r.base, r.want)); return; }
        /* deleted by me and taken back before the answer came: it goes back */
        var mineDel = !s && r.st === "live" ? r.tr.filter(function (a) { return a.act === "del"; }).pop() : null; if (mineDel) GONE.set(key, { ver: mineDel.ver + 1, ord: r.ord0, job: r.job, h: r.h, s: over({ s: r.all }, { set: r.base }).s });
        if (!s && (r.st !== "live" || mineDel)) { if (r.st === "gone") GONE.set(key, { ver: r.ver, ord: r.ord0, job: r.job, h: r.h, s: over({ s: r.all }, { set: r.base }).s }); putIn(r.kind, r.id, r.job, d); O.set(key, typeof r.ord === "number" ? r.ord : 0); late(); return; }
        /* deleted since. The number of the deletion is at least the next one; the database tells the right one when it is asked */
        if (!s) GONE.set(key, { ver: r.ver + 1, ord: r.ord0, job: r.job, h: r.h, s: over({ s: r.all }, { set: r.base }).s }); if (who.role === "freelancer") { offCard(key, nameOf(r.kind, d), r.base, r.want); return; } lost.push({ key: key, kind: r.kind, id: r.id, job: r.job, whole: r.all, label: nameOf(r.kind, d) }); return;
      }
      late(); var cs = texts(r.kind, cur), all = r.all || cs, i0 = lost.length, newer = done1.filter(function (d) { return d.key === key && d.at > (y.at || 0); });
      blend(r.kind, r.id, cur, over({ s: all }, { set: Object.assign({}, r.base, hit ? hit.set : {}) }).s, over({ s: all }, { set: r.want }).s, cs, shut ? "shut" : !!s && s.ver !== r.ver && !(hit && s.ver === hit.ver + 1), lost, decs, newer, again);
      if (shut) lost.splice(i0).forEach(function (x) { if (!amt(x.mine)) lost.push(x); });
      var o0 = hit ? hit.ord : r.ord0, o1 = O.get(key); if (typeof r.ord === "number" && r.ord !== o0 && r.ord !== o1) { var mv = newer.some(function (d) { return d.moved; }); if (o1 === o0 && !mv) O.set(key, r.ord); else (mv ? again : lost).push({ key: key, kind: r.kind, id: r.id, path: ["~ord"], mine: r.ord, theirs: o1, label: nameOf(r.kind, cur) }); }
    };
    /* 1 record that does not fit never holds up the others: it stays on the device */
    (y.recs || []).forEach(function (r) { try { one(r); } catch (e) { odd.push(r); if (window.console) console.warn("kept work: " + (e && e.message)); } });
    if (y.recs && y.recs.length) { sort(kinds); tidy(); settleRest(); decided(decs, hid); scan(true); if (lost.length) say(lost); if (again.length) say(again, false, true); }
    var f = y.drafts || {}, nd = state.noteD, free = !canCost();
    if (f.note) { if (amt(f.note.t)) lone.push(hid(f.note.t)); else if (!D.jobs[f.note.job] || free || (nd && nd.t && nd.job !== f.note.job)) lone.push(f.note.t); else if (nd && nd.t) nd.t += "\n" + f.note.t; else state.noteD = f.note; }
    if (f.add) { if (amt(f.add.title)) lone.push(hid(f.add.title)); else if (free || (state.addBox && state.addBox.title)) lone.push(f.add.title); else state.addBox = f.add; }
    (f.cv || []).forEach(function (c) {
      var there = cardById(c.id), t = {}, was = {}, w0 = c.was || {}; Object.keys(c.txt).forEach(function (k) { if (there && fits(there, k) && !amt([c.txt[k], w0[k]])) { t[k] = c.txt[k]; was[k] = w0[k] || ""; } else lone.push(hid(c.txt[k])); }); if (!Object.keys(t).length) return;
      var old = drafts0.filter(function (x) { return x.id === c.id; })[0]; if (!old) drafts0.push({ id: c.id, txt: t, was: was, ns: c.ns }); else join1(old, t, was, there, c.ns);
      draftSay[c.id] = tell("mix", "You were writing on a card when the app closed.", "What you typed on " + nameOf("cards", there) + " is still here.", "Open the card", function () {
        delete draftSay[c.id]; if (cardById(c.id)) { if (state.cv && state.cv.id === c.id) state.cv = null; openDlg(cardDetail(c.id)); return; }
        /* deleted since: the words are shown instead */
        drafts0 = drafts0.filter(function (x) { if (x.id !== c.id) return true; noPlace(Object.keys(x.txt).map(function (k) { return x.txt[k]; })); return false; });
      }, { opens: true, of: c.id });
    });
    var typed = (y.typed || []).map(function (x) { return (x.l ? x.l + ": " : "") + hid(x.v); }).concat(lone);
    if (typed.length) noPlace(typed, (y.typed ? "You were typing when what you may see was changed." : ""), typed.join().indexOf("(hidden)") >= 0 ? " Amounts are left out, because you no longer see client prices." : "");
    redraw(); if (n) { if (!notice) toast("Changes that were not saved yet are back. They are being saved now.", true); send(); }
    return odd;
  }
  function noPlace(l, title, more) { if (l.length) tell("mix", title || "Something you were typing when the app closed has no place any more.", "Copy it if you need it: " + l.join(" / ") + (more || ""), "", null, { mine: true }); }
  /* v without what changed in it since b and does not fit (no): 1 entry of a list or 1 field at a time. The words of what goes are put in away */
  function without1(b, v, no, away, k) {
    if (same(b, v) || !no(v, k)) return v;
    if (Array.isArray(v)) return v.map(function (x) { var o = (Array.isArray(b) ? b : []).filter(function (y) { return isObj(x) && x.id ? y.id === x.id : same(x, y); })[0]; if (o !== undefined || !no(x)) return without1(o, x, no, away); away.push(wordsOf(x)); return undefined; }).filter(function (x) { return x !== undefined; });
    if (isObj(v) && isObj(b)) { var o = {}; Object.keys(v).forEach(function (z) { var y = without1(b[z], v[z], no, away, z); if (y !== undefined) o[z] = y; }); return o; }
    away.push(typeof v === "number" ? "(hidden)" : wordsOf(v)); return b;
  }
  function wordsOf(x) { return isObj(x) ? String(x.t || x.label || x.n || x.name || x.d || x.url || "") : String(x); }
  /* what this person added or typed, in words: new comments, steps and files, and changed texts. For a record that is not there any more */
  function added(b, m) {
    var out = []; Object.keys(m).forEach(function (k) { var v = un(m[k]), o = un(b[k]) || []; if (typeof v === "string") { if (["title", "desc", "asked", "note", "t", "n", "name"].indexOf(k) >= 0 && v !== o) out.push(v); }
      else if (["comments", "steps", "files"].indexOf(k) >= 0 && Array.isArray(v)) v.forEach(function (x) { var y = o.filter(function (z) { return z.id === x.id; })[0]; if ((!y || wordsOf(y) !== wordsOf(x)) && (k !== "comments" || x.who === who.person)) out.push(wordsOf(x) + (k === "steps" && !y ? stepTo(x) : "")); }); }); return out.filter(Boolean);
  }
  function stepTo(ns) { return ns && (ns.who || ns.due) ? " (" + [ns.who ? P(ns.who) : "", ns.due ? dShort(ns.due) : ""].filter(Boolean).join(", ") + ")" : ""; }
  /* may this typed text go back in its box: the step or comment is still there, and this person may change it */
  function fits(c, k) {
    var two = k.slice(0, 2), has = function (a) { return (a || []).some(function (x) { return x.id === k.slice(2); }); }; if ((two === "s:" && !has(c.steps)) || (k.slice(0, 3) === "ch:" && !c.steps.some(function (x) { return x.id === k.slice(3); })) || (two === "c:" && !has(c.comments))) return false;
    return (canCost() || k === "comment" || two === "c:") && (who.money || String(txtBase(c, k)).indexOf("(hidden)") < 0);
  }
  /* 2 windows had text for the same card. 2 comments become 1; of 2 texts for the same place the card keeps 1 and the other is shown to copy */
  function join1(old, t, was, c, ns) {
    Object.keys(t).forEach(function (k) {
      if (old.txt[k] === undefined) { old.txt[k] = t[k]; old.was[k] = was[k]; if (k === "newstep") old.ns = ns; return; } if (old.txt[k].trim() === t[k].trim()) return; if (k === "comment") { old.txt[k] += "\n" + t[k]; return; }
      tell("mix", "You typed 2 texts for the same place on a card, in 2 windows.", cap(nameOf("cards", c)) + ", " + ({ title: "title", desc: "description", asked: "asked by", newstep: "new step" }[k] || (k.slice(0, 2) === "s:" ? "a step" : "a comment")) + ": the card holds 1 of them. Copy the other if you need it: " + t[k] + (k === "newstep" ? stepTo(ns) : ""), "", null, { mine: true });
    });
  }
  /* A card is gone for a freelancer: they were taken off it, or it was deleted. Nothing of the card comes back; only what they wrote is shown, to copy */
  function offCard(key, label, b, m) {
    var say1 = added(b, m);
    tell("mix", cap(label || "a card") + " is no longer on your list.", say1.length ? "What you added to it was not saved. Copy it if you need it: " + say1.join(" / ") : "Your last change to it was not saved.", "", null, { of: key, mine: say1.length > 0 });
  }
  /* ---------- 1 decision that lies in several fields ----------
     Where an item stands, the client's yes, what was approved, the client price, the option, the supplier pick, the signed paper and the booking are 1 decision. When 2 people changed
     something in it and do not agree, the version that was saved first keeps all of it, and mine goes into a message. Everything else of the item is put together as usual. */
  var DEC = ["st", "prevSt", "why", "removedBy", "closedCard", "yes", "approved", "booked", "price", "priceAuto", "unitPrice", "markup", "svc", "pp", "basis", "follow", "nc", "optPick", "pick", "g", "paper", "preYes", "vo", "voOut", "prov", "pct", "pctOf", "direct", "full"];
  function byId(l) { var o = {}; (Array.isArray(l) ? l : []).forEach(function (x) { o[x.id] = x; }); return o; }
  /* the decision as 1 object. Invoiced and paid follow the supplier invoices, so they count as a yes. now: what the client price comes to, so a cost or a mark-up that moves it counts too */
  function decOf(s) {
    var o = {}, x = byId(un(s.opts)); DEC.forEach(function (k) { var v = un(s[k]); if ((v || v === 0) && !(Array.isArray(v) && !v.length)) o[k] = v; }); if (o.st && o.st !== "quoted" && o.st !== "dropped") o.st = "confirmed";
    Object.keys(x).forEach(function (id) { o["opt " + id] = x[id].price === undefined ? null : x[id].price; }); if (who.money) try { o.now = linePrice(un1(s)); } catch (e) { o.now = NaN; } return o;
  }
  function parts(a, b) { return Object.keys(Object.assign({}, a, b)).filter(function (k) { return !same(a[k], b[k]); }); }
  /* b is what mine stood on, m mine, t theirs: whole items in texts. moved: theirs is a newer version by someone else, or "shut": I no longer see client prices. Gives null, or m without my part of the decision */
  function clash(b, m, t, moved) {
    var B = decOf(b), M = decOf(m), T = decOf(t), mine = parts(B, M), blind = !who.money && moved && !B.yes && !!M.yes; /* a yes to a price this person cannot see: it may have moved */
    if (!mine.length || !(moved === "shut" || blind || (moved === "own" && parts(M, T).some(function (k) { return k !== "now"; })) || (parts(B, T).length && parts(M, T).some(function (k) { return k !== "now"; })))) return null;
    var x = Object.assign({}, m), bo = byId(un(b.opts)), to = byId(un(t.opts)), mo = byId(un(m.opts)), l = (un(m.opts) || []).map(function (o) { var y = bo[o.id] || to[o.id]; return Object.assign({}, o, { price: y ? y.price : null }); });
    Object.keys(bo).forEach(function (id) { if (!mo[id]) l.push(bo[id]); }); if (l.length) x.opts = JSON.stringify(l); DEC.forEach(function (k) { if (own(b, k)) x[k] = b[k]; else delete x[k]; });
    return { m: x, B: B, M: M, T: T, mine: mine, shut: moved === "shut", own: moved === "own", names: Object.assign({}, bo, mo), costs: byId((un(t.costs) || []).concat(un(m.costs) || [])) };
  }
  /* 1 part of a decision in words */
  var DW = { st: "Where it is", why: "Reason", yes: "Client's yes", approved: "Approved", booked: "Booking", unitPrice: "Price of 1", markup: "Mark-up", svc: "Service charge", pp: "Service charge on top", basis: "Price set by", priceAuto: "Price follows our cost until the yes", follow: "Price keeps following our cost", nc: "Not charged", optPick: "Option", pick: "Supplier", paper: "Signed paper", vo: "Variation order", voOut: "Variation order sent", prov: "Draws from", pct: "Percentage", pctOf: "Percentage of", direct: "Client pays direct", full: "Full price shown", now: "Client price" };
  function decWord(k, v, c, job) {
    var amt = function (p) { return typeof p !== "number" ? "" : who.money ? cp(p, job) : "(hidden)"; }, file = function (f) { return f ? "file " + String(f).split("/").pop() : ""; }, all = function (a) { return a.filter(Boolean).join(", "); };
    if (v === undefined || v === null || v === "" || v === false) return k === "now" || k.slice(0, 4) === "opt " ? "no price" : "nothing"; if (v === true) return "yes";
    if (k === "now" || k === "unitPrice" || k === "full" || k.slice(0, 4) === "opt ") return amt(v); if (k === "pctOf") return v.map(function (id) { return itemById(id) ? sn(itemById(id)) : "a line that is gone"; }).join(", "); if (k === "yes") return all([v.how, dShort(v.date), file(v.file)]); if (k === "approved") return all([v.sup, v.w, amt(v.price), dShort(v.date)]) || "yes";
    if (k === "booked") return all([dShort(v.date), v.terms, file(v.file), v.exception]); if (k === "st") return ST[v] || v; if (k === "optPick") return (c.names[v] || {}).label || "another option"; if (k === "pick") return c.costs[v] ? supName(c.costs[v]) : "another quote";
    if (k === "paper") return (paperOf(job, v) || {}).no || "a signed paper"; if (k === "prov") return provName(job, v); if (k === "voOut") return all([v.no, dShort(v.date)]); if (k === "basis") return v === "unit" ? "quantity" : "total"; return k !== "markup" && k !== "svc" && k !== "pct" ? String(v) : who.money ? v + "%" : "(hidden)";
  }
  /* a signed paper has a line for each item on it: mine goes from the paper I put it on, and theirs is back on the paper I took it off */
  function paperLine(c, it) {
    var id = c.T.paper, p = c.M.paper && paperOf(it.job, c.M.paper), s = id && S.get(K("papers", id)), q = s && paperOf(it.job, id), set = function (x, f) { x.lines = f; x.amt = r2(sum(f, function (y) { return y.kind === "opt" ? 0 : y.amt || 0; })); };
    /* mine was a correction of its line: the line goes back with it */
    if (c.mine.indexOf("paper") < 0) { var l0 = q && (un(s.s.lines) || []).filter(function (x) { return x.item === it.id; }); if (l0 && l0.length === 1 && (q.lines || []).some(function (x) { return x.id === l0[0].id && !same(x, l0[0]); })) set(q, q.lines.map(function (x) { return x.id === l0[0].id ? l0[0] : x; }));
      /* what I did later stands on the item: its line, the paper and the copy say the same as the item */
      var on = c.own ? paperLinesOf(it).filter(function (o) { return o.p.id === it.paper && typeof it.price === "number" && o.x.amt !== it.price; }) : []; if (on.length) fixPaperLine(it, on); return; }
    if (p && p.lines && c.M.paper !== id) set(p, p.lines.filter(function (x) { return x.item !== it.id; })); if (!s) return; s = un1(s.s);
    if (!q) { putIn("papers", id, it.job, s); set(s, (s.lines || []).filter(function (x) { var y = x.item && itemById(x.item); return !x.item || (y && (y.paper === id || x.kind === "opt")); })); }
    else if (!(q.lines || []).some(function (x) { return x.item === it.id; })) set(q, (q.lines || []).concat((s.lines || []).filter(function (x) { return x.item === it.id; })));
  }
  /* after the records are put together: the steps and the status follow the decision that stays, and mine is shown so it can be recorded again. mask takes amounts out of old words */
  function decided(l, mask) {
    var jobs = {};
    l.forEach(function (c) {
      var it = find("items", c.id); if (!it) return; paperLine(c, it); if (!isYes(it)) { untick(it, "yes"); putBack(it); } if (!it.booked) untick(it, "book"); syncStatus(it); hist(it, "A change of the price, the yes or the booking was not kept: " + (c.shut ? "client prices are hidden from " + P(who.person) + " now" : c.own ? "it was changed once more later" : "someone else had just changed the item"));
      var ks = c.mine.concat(["st", "now"].filter(function (k) { return c.mine.indexOf(k) < 0 && !same(c.B[k], c.T[k]); })).filter(function (k) { return DW[k] || k.slice(0, 4) === "opt "; }), span = function (w, k, v) { return '<span class="lvn-v"><i>' + w + "</i>" + esc(mask(decWord(k, v, c, it.job))) + "</span>"; };
      tell("mix", cap(nameOf("items", it)) + (c.shut ? ": your change is not saved, because you no longer see client prices." : c.own ? " was changed by you once more, later. The newest is kept, and this older change is not saved." : " was changed by someone else at the same moment. Theirs is kept, and yours is not saved."), '<ul class="lvn-l">' + ks.map(function (k) { return "<li><b>" + esc(DW[k] || "Price of " + ((c.names[k.slice(4)] || {}).label || "an option")) + "</b>" + (c.B[k] === "\u0000" ? "" : span("Before", k, c.B[k])) + span("Yours", k, c.M[k]) + span("Now", k, c.T[k]) + "</li>"; }).join("") + "</ul>" + (who.money ? "" : "<span>You do not see its client price"+(c.shut ? "" : ", and it may have changed") + ". Ask someone who sees client prices first.</span>") + "<span>To record yours, open the item and do it again.</span>", "Open the item", function () { if (itemById(c.id)) itemDlg(c.id); }, { raw: true, mine: true, opens: true, stays: true, of: "items|" + c.id + "|decision" }); jobs[it.job] = 1;
    });
    mendCopies(jobs);
  }
  /* an item can reach this page before its paper does. When I corrected its price and that is not saved yet, its line on the paper gets the same price */
  function mendLines(k) {
    if (canMoney()) D.items.forEach(function (it) {
      var s = it.job === k && it.paper && isYes(it) && typeof it.price === "number" && S.get(K("items", it.id)); if (!s || un(s.s.price) === it.price) return;
      var on = paperLinesOf(it).filter(function (o) { return o.p.id === it.paper && o.x.amt !== it.price; }); if (on.length) fixPaperLine(it, on);
    });
  }
  /* the fixed copies of these jobs say what the papers say now, after 2 changes were put together. A paper that is back has a copy again */
  function mendCopies(jobs) { Object.keys(jobs).forEach(function (k) { mendLines(k); copySync(k, "Someone else had just changed the item", "", true); copyBack(k); }); }
  /* 1 record put together: b is what my work stood on, m what I want, t what is there now, all whole and in texts. The only way for what comes in, a save whose answer was lost, and kept work */
  function blend(kind, id, cur, b, m, t, moved, lost, decs, newer, again) {
    newer = newer || []; if (moved !== "shut" && kind === "items" && newer.some(function (d) { return parts(decOf(d.o), decOf(d.n)).length; })) moved = "own";
    var key = K(kind, id), c = kind === "items" ? clash(b, m, t, moved) : null; if (c) { c.id = id; decs.push(c); m = c.m; }
    /* mine is older than what I did later on this page: that goes on top of it first, change by change, and wins */
    newer.forEach(function (d) {
      var b1 = Object.assign({}, b), m1 = Object.assign({}, m), on = function (x, k, l) { var v = merge(un(d.o[k]), un(x[k]), un(d.n[k]), [k], l); if (v === undefined) delete x[k]; else x[k] = JSON.stringify(v); };
      changed(d.o, d.n).forEach(function (k) {
        if (sameText(b[k], m[k])) return; var l = [], l0 = []; on(m1, k, l); on(b1, k, l0);
        l.forEach(function (x) { if (!l0.some(function (y) { return same(x.path, y.path) && same(x.mine, y.mine); })) again.push({ key: key, kind: kind, id: id, path: x.path, mine: x.mine, theirs: x.theirs, label: nameOf(kind, cur) }); });
      }); b = b1; m = m1;
    });
    changed(b, m).forEach(function (k) { put1(kind, id, cur, k, b[k], m[k], t[k], key, lost); }); if (kind === "cards") settleCard(cur, b, m, t, lost, key); dress(kind, cur); if (kind === "cinvoices") twiceSay(key, id, b, m, t);
  }
  /* 2 people wrote down the same bank payment before they saw each other's record. Both stay on the invoice; it is asked, and the row itself says so until 1 is gone */
  function twiceSay(key, id, b, m, t) {
    var v = find("cinvoices", id); if (!v) return; var old = un(b.rec) || [], isNew = function (x) { return !old.some(function (y) { return y.id === x.id; }) && (v.rec || []).some(function (y) { return y.id === x.id; }); }, th = (un(t.rec) || []).filter(isNew);
    (un(m.rec) || []).filter(isNew).forEach(function (x) {
      var y = th.filter(function (z) { return z.id !== x.id && sameMoney(x, z); })[0]; if (!y) return;
      tell("mix", "The same money may be on " + (v.no || "an invoice") + " 2 times.", money(Math.abs(x.amt)) + " of " + dShort(x.date) + " with the bank reference " + x.ref + " was recorded by you and by someone else. Both are on the invoice and both count. If it is 1 payment, take yours off. If they are 2, close this message.", "Take mine off", function () {
        /* both have to be there still, as they were when this was asked. Otherwise the money may be on it only 1 time now */
        var v1 = find("cinvoices", id), l = (v1 && v1.rec) || [], z = l.filter(function (w) { return same(w, x); })[0]; if (!z || !l.some(function (w) { return same(w, y); })) { tell("mix", "Nothing was taken off.", "1 of the 2 records of this money was changed or taken off since. Look at " + (v.no || "the invoice") + " and decide there.", "", null, { of: key }); return; }
        save(); v1.rec = l.filter(function (w) { return w !== z; }); clog(v1, "Record deleted: " + money(z.amt) + " of " + dShort(z.date)); renderAll(); soon(); toast("Your record of the money is taken off.");
      }, { of: key + "|" + x.id });
    });
  }
  /* 1 field: b is what my work stood on, m what I want, t what is there now. All 3 are texts */
  function put1(kind, id, cur, k, b, m, t, key, lost) {
    if (sameText(m, b) || sameText(m, t)) return; var miss = [], v = kind === "cards" && k === "title" ? mergeTitle(un(b), un(m), un(t), miss) : merge(un(b), un(m), un(t), [k], miss); miss.forEach(function (x) { lost.push({ key: key, kind: kind, id: id, path: x.path, mine: x.mine, theirs: x.theirs, label: nameOf(kind, cur) }); });
    if (same(v, un(t)) && (v === undefined) === (un(t) === undefined)) return;
    if (kind === "options") graftVal(D.options[id], v || []); else if (kind === "lists") graftVal(D.lists, v || []); else if (v === undefined) delete cur[k]; else cur[k] = graftVal(cur[k], v);
  }
  var cv0 = cv4;
  cv4 = function (id) {
    /* once for each opening of the card: while it is open, drawing it again leaves the typed text alone */
    var f = dlg.open && dlg.querySelector("[data-cardform]"), i = drafts0.map(function (x) { return x.id; }).lastIndexOf(id); if (i < 0 || (f && f.dataset.cardform === id && state.cv && state.cv.id === id)) return cv0(id);
    var x = drafts0.splice(i, 1)[0], c = cardById(id), out = []; Object.keys(x.txt).forEach(function (k) { if (c && fits(c, k)) return; out.push(x.txt[k]); delete x.txt[k]; }); state.cv = { id: id, txt: x.txt, was: x.was || {}, pop: "", log: false, ns: x.ns };
    unsay(draftSay[id]); delete draftSay[id]; noPlace(out); return cv0(id);
  };
  /* ---------- undo: takes back only what your last change touched ---------- */
  function takeBack(e) {
    /* someone else has built on a decision of this step, such as booking what I said yes to: then the whole step stays, with its paper and its card */
    var held = ""; e.chg.forEach(function (c) {
      var cur = c.kind === "items" && c.all && find("items", c.id), laid = function (x) { var y = Object.assign({}, c.all); Object.keys(c.keys).forEach(function (k) { if (own(x, k)) y[k] = x[k]; else delete y[k]; }); return y; };
      if (cur && clash(laid(c.n), laid(c.o), texts("items", cur), false)) held = nameOf("items", cur);
    }); if (held) return "Nothing was undone: someone else has changed " + held + " since.";
    /* a copy of a sent or signed paper is never taken out again: it is marked as undone */
    var jobs = {}, chg = new Map(); e.chg.forEach(function (c, key) { if (c.job && (c.kind === "copies" || c.kind === "papers" || c.kind === "items")) jobs[c.job] = 1; if (c.kind === "copies") return; chg.set(key, c); });
    var kinds = {}, left = revert(chg, kinds); sort(kinds); tidy(); Object.keys(jobs).forEach(copyUndo); scan("undo"); soon();
    return left ? "Undone, except for " + (left === 1 ? "1 part" : left + " parts") + " that someone else has changed since." : "";
  }
  function laid(x, keys) { var y = {}; Object.keys(keys).forEach(function (k) { if (own(x, k)) y[k] = x[k]; }); return y; }
  /* My Changes asked is taken back while someone else asked for the same round, or for the next one since: the round and the open steps stay, only my own words go. Gives what the steps go back to */
  function stillAsked(c, cs) {
    var was = byId(un(c.o.steps)), now = byId(un(cs.steps)), held = false, l = (un(c.n.steps) || []).map(function (s) {
      var mine = (s.rb || []).filter(function (x) { return ((was[s.id] || {}).rb || []).indexOf(x) < 0; }); if (!mine.length || !now[s.id]) return s;
      if (!((now[s.id].round || 1) > (s.round || 1)) && !mine.some(function (x) { return (now[s.id].rb || []).some(function (y) { return y !== x && y.split(":")[0] === x.split(":")[0]; }); })) return s;
      held = true; s = Object.assign({}, s, { rb: s.rb.filter(function (x) { return mine.indexOf(x) < 0; }) }); if (!s.rb.length) delete s.rb; return s;
    }); return held ? Object.assign({}, c.o, { steps: JSON.stringify(l) }) : c.o;
  }
  /* I picked a kind of work and take it back, while someone else picked the same one or has worked on its steps since: the kind and its steps stay */
  function kindHeld(c, cs, o) {
    var of = function (x) { var y = un(x.title); return typeof y === "string" ? kindOf({ title: y }) : ""; }, n = own(c.keys, "title") && own(c.keys, "steps") ? of(c.n) : ""; if (!n || n === of(c.o) || of(cs) !== n) return o;
    var had = un(c.n.log) || [], ids = kindSteps(n).map(function (d) { return d.id; }), mine = byId(un(c.n.steps)), say1 = "Kind of work set to " + n;
    var picked = (un(cs.log) || []).some(function (e) { return e.who !== who.person && (e.t === say1 || [" (", ":", ","].some(function (x) { return e.t.indexOf(say1 + x) === 0; })) && !had.some(function (h) { return same(h, e); }); });
    var worked = (un(cs.steps) || []).some(function (s) { return ids.indexOf(s.k) >= 0 && mine[s.id] && !same(mine[s.id], s); }); if (!picked && !worked) return o;
    var x = Object.assign({}, o); ["title", "steps", "log"].forEach(function (k) { if (own(c.n, k)) x[k] = c.n[k]; }); return x;
  }
  /* takes changes out of D again and leaves everything that came after them */
  function revert(chg, kinds) {
    var left = 0;
    chg.forEach(function (c, key) {
      var cur = find(c.kind, c.id), cs = cur ? texts(c.kind, cur) : null; kinds[c.kind] = 1;
      if (c.made) {
        if (!cur) return;
        /* somebody has worked on it since: it stays */
        if (changed(cs, c.n).length) { left++; return; }
        takeOut(c.kind, c.id); return;
      }
      if (c.gone) {
        if (cur) return; if (c.job && c.kind !== "jobs" && RANK.indexOf(c.kind) > 7 && !D.jobs[c.job] && !chg.has(K("jobs", c.job))) { left++; return; }
        var d = {}, h = (S.get(key) || GONE.get(key) || {}).h; Object.keys(c.was).forEach(function (k) { d[k] = JSON.parse(c.was[k]); }); if (h !== undefined) d._h = copy(h); putIn(c.kind, c.id, c.job, dress(c.kind, d)); return;
      }
      if (!cur) { left++; return; }
      var o = c.kind === "cards" && own(c.keys, "steps") ? stillAsked(c, cs) : c.o; if (c.kind === "cards") o = kindHeld(c, cs, o); if (o !== c.o) left++; var pre = o;
      Object.keys(c.keys).forEach(function (k) {
        var was = own(o, k) ? o[k] : undefined, mine = own(c.n, k) ? c.n[k] : undefined, now = cs[k];
        if (sameText(now, mine)) { if (was === undefined) delete cur[k]; else cur[k] = graftVal(cur[k], JSON.parse(was)); return; }
        var lost = [], m = c.kind === "cards" && k === "title" ? mergeTitle(un(mine), un(was), un(now), lost) : merge(un(mine), un(was), un(now), [k], lost); if (lost.length) left++;
        if (m === undefined) delete cur[k]; else cur[k] = graftVal(cur[k], m);
      });
      if (c.kind === "cards") settleCard(cur, Object.assign({}, cs, laid(c.n, c.keys)), Object.assign({}, cs, laid(pre, c.keys)), cs, null, "");
      dress(c.kind, cur);
      /* the database ended the sign-in with that change; it is joined again with the change back */
      if (c.kind === "people" && (own(c.keys, "email") || own(c.keys, "left")) && String(cur.email || "").trim() && !cur.left) links[c.id] = 1;
      if (c.kind === "options") D.options[c.id] = cur.v; if (c.kind === "lists") D.lists = cur.v;
      if (c.no !== undefined && O.get(key) === c.no) O.set(key, c.oo);
    });
    settleRest(); return left;
  }
  /* ---------- putting 2 people's changes together ----------
     b is what both started from, m is mine, t is theirs. Where both changed the same thing, theirs stays and it is noted in lost. */
  function merge(b, m, t, path, lost) {
    if (same(m, b)) return t; if (same(t, b) || same(m, t)) return m;
    if (isObj(m) && isObj(t)) {
      var out = {}, B = isObj(b) ? b : {};
      Object.keys(Object.assign({}, t, m)).forEach(function (k) { var v = merge(B[k], m[k], t[k], path.concat(k), lost); if (v !== undefined) out[k] = v; });
      return out;
    }
    if (Array.isArray(m) && Array.isArray(t)) return mergeList(Array.isArray(b) ? b : [], m, t, path, lost);
    lost.push({ path: path, mine: copy(m), theirs: copy(t) }); return t;
  }
  /* ---------- the steps of a card, when 2 people changed them at the same moment ----------
     A tick, its person and its date are 1 set, and so is what the kind of work gave a step: they come from 1 of the 2, never half from each. A round never goes down.
     The item of a step and what it ticks there are 1 set too. It follows the one who changed the item, and a tick that was made for the old item does not go to the new one: settleCard keeps it. */
  function cut(x, ks) { var o = {}; ks.forEach(function (k) { if (x[k] !== undefined) o[k] = x[k]; }); return o; }
  function mergeStep(b, m, t, path, lost) {
    var B = isObj(b) ? b : {}, m1 = Object.assign({}, m), t1 = Object.assign({}, t), LK = ["item", "act"], moved = function (x) { return (x.item || "") !== (B.item || ""); };
    if ((moved(m) || moved(t)) && !same(cut(m, LK), cut(t, LK))) {
      var win = moved(t) ? t : m, lose = win === t ? m1 : t1, ks0 = LK.concat(win.item && lose.done && !B.done ? ["done", "doneAt", "doneBy", "t", "orig"] : []);
      if (!same(cut(win, LK), cut(B, LK))) ks0.forEach(function (k) { if (own(B, k)) lose[k] = B[k]; else delete lose[k]; });
    }
    /* a yes or a booking writes itself behind the words of the step. When the other changed those words at the same moment, it stands behind the new words, and those are the ones that come back when it is taken off */
    [[m1, t1], [t1, m1]].forEach(function (p) {
      var x = p[0], y = p[1]; if (B.done || !x.done || y.done || !x.orig || x.orig !== (B.orig || B.t) || String(x.t).indexOf(x.orig) || y.t === B.t || y.orig !== B.orig) return; y.t = y.t + String(x.t).slice(x.orig.length); y.orig = y.t.slice(0, y.t.length - (x.t.length - x.orig.length)); x.t = y.t; x.orig = y.orig;
    });
    [["done", "doneAt", "doneBy"], MARKS].forEach(function (ks, i) {
      var b0 = cut(B, ks), m0 = cut(m1, ks), t0 = cut(t1, ks); if (same(b0, m0) || same(b0, t0) || same(m0, t0)) return;
      ks.forEach(function (k) { if (own(B, k)) m1[k] = B[k]; else delete m1[k]; }); if (!i && !!m.done !== !!t.done) lost.push({ path: path.concat("done"), mine: !!m.done, theirs: !!t.done });
    });
    if (m1.round && t1.round && m1.round !== t1.round) m1.round = t1.round = Math.max(m1.round, t1.round);
    if (B.rb || m1.rb || t1.rb) { B = Object.assign({}, B, { rb: B.rb || [] }); m1.rb = m1.rb || []; t1.rb = t1.rb || []; }
    var r = merge(B, m1, t1, path, lost); if (r.rb && !r.rb.length) delete r.rb; if (r.done && r.na && canCost()) delete r.na; /* ticked by 1 and not needed for the other: the tick counts */ return r;
  }
  /* The title holds the kind of work in front of the words. When 1 changed the kind and the other the words, both stay */
  function mergeTitle(b, m, t, lost) {
    var cut = function (x) { x = String(x || ""); var k = kindOf({ title: x }); return [k, k ? x.slice(k.length + 1).trim() : x]; }, B = cut(b), M = cut(m), T = cut(t), pick = function (i) { return M[i] === B[i] ? T[i] : T[i] === B[i] || M[i] === T[i] ? M[i] : null; };
    if (M[0] === B[0] && T[0] === B[0]) return merge(b, m, t, ["title"], lost); var k = pick(0), w = pick(1); if (k === null || w === null) lost.push({ path: ["title"], mine: m, theirs: t }); if (k === null) k = T[0]; if (w === null) w = T[1]; return (k ? k + ": " : "") + w;
  }
  /* after the fields of a card are put together: a yes given while changes were asked is open again, and the steps follow the kind that is in the title now. b, m, t: the 3 cards in texts. */
  var rest = [];
  function settleCard(cur, b, m, t, lost, key) {
    if (!cur || !Array.isArray(cur.steps)) return; var of = function (x) { return un(x.steps) || []; }, get = function (x, id) { return of(x).filter(function (s) { return s.id === id; })[0]; }, rnd = function (x, s) { return (get(x, s.id) || {}).round || 1; }, asks = function (x, s) { return rnd(x, s) > rnd(b, s); }, TICK = ["done", "doneAt", "doneBy"];
    var onItem = function (s) { return !!s.item && (s.act === "yes" || s.act === "book"); }, setTick = function (s, x) { TICK.forEach(function (f) { if (x[f] !== undefined) s[f] = x[f]; else delete s[f]; }); };
    /* both asked for changes: all ticks of that part were taken off when they asked, so a tick that 1 of them has there now is one of the new round, also when it looks like the old one */
    cur.steps.forEach(function (y, i) {
      if (!y.k || !(y.rb || []).length || !asks(m, y) || !asks(t, y)) return; var r = y.y ? [loopTo(cur, i), i] : runOf(cur, i), rm = rnd(m, y), rt = rnd(t, y);
      if (r) cur.steps.slice(r[0], i + 1).forEach(function (s) {
        if (!s.k || onItem(s)) return; var a = get(m, s.id) || {}, c = get(t, s.id) || {}, x = rm > rt ? a : rt > rm ? c : c.done ? c : a; setTick(s, x); if (!s.done) s.done = false; else if (canCost()) delete s.na;
        if (lost && !!a.done === !!s.done) for (var j = lost.length - 1; j >= 0; j--) if (lost[j].key === key && lost[j].path && lost[j].path[1] === "#" + s.id && lost[j].path[2] === "done") lost.splice(j, 1);
      });
    });
    cur.steps.forEach(function (s, i) {
      if (!s.k || !s.y || !s.done || onItem(s) || (get(b, s.id) || {}).done) return;
      [[m, t], [t, m]].forEach(function (p) {
        if (!s.done || !(get(p[0], s.id) || {}).done || (get(p[1], s.id) || { done: true }).done) return;
        if (!cur.steps.some(function (y, j) { return j >= i && y.y && asks(p[1], y) && !asks(p[0], y) && loopTo(cur, j) <= i; })) return;
        if (p[0] === m && lost) lost.push({ key: key, kind: "cards", id: cur.id, path: ["steps", "#" + s.id, "done"], mine: true, theirs: false, label: nameOf("cards", cur), again: s.t });
        if (canCost()) clog(cur, "Changes were asked at the same moment: the yes on \"" + s.t + "\" (ticked by " + P(s.doneBy) + ") is open again"); s.done = false; delete s.doneAt; delete s.doneBy; if (s.orig) s.t = s.orig;
      });
    });
    /* a tick goes back whole, with its person and date, see mineBack */
    (lost || []).forEach(function (x) { if (x.key !== key || !x.path || x.path[0] !== "steps" || x.path[2] !== "done" || x.again) return; var l = of(m), i = l.map(function (s) { return "#" + s.id; }).indexOf(x.path[1]); if (i >= 0) { x.tick = cut(l[i], TICK); x.round = roundOf({ steps: l }, i); } });
    var word = function (x) { var y = un(x.title); return typeof y === "string" ? kindOf({ title: y }) : ""; }, k0 = word(b), moved = word(m) !== k0 || word(t) !== k0;
    /* a tick that was made while someone else gave the step another item, or took it away with its kind */
    var made = function (p, s) { var x = get(p, s.id); return x && x.done && !(get(b, s.id) || {}).done && !s.done && s.item && s.item !== x.item ? x : null; };
    if (!canCost()) { /* a freelancer can bring no step back. The tick goes into the trail of the card, and the next page of someone on the staff puts it on the card: see keepTicks */
      of(m).forEach(function (x) {
        var w = get(b, x.id), s = cur.steps.filter(function (y) { return y.id === x.id; })[0]; if (!x.done || (w || {}).done || x.doneBy !== who.person || !(s ? made(m, s) : w && w.k && moved)) return;
        if (!lost) return; for (var i = lost.length - 1; i >= 0; i--) if (lost[i].key === key && lost[i].path && lost[i].path[1] === "#" + x.id) lost.splice(i, 1);
        cur.log = cur.log || []; cur.log.push({ at: nowStamp(), who: who.person, t: "Tick kept, the card was changed at the same moment: " + x.t, step: copy(x) });
        tell("mix", "Your tick is kept.", cap(nameOf("cards", cur)) + " was changed by someone else at the same moment. Your tick on \u201c" + x.t + "\u201d comes back on the card by itself.", "", null, { of: key + "|" + x.id });
      }); return;
    }
    cur.steps.slice().forEach(function (s) { [m, t].forEach(function (p) { var x = made(p, s); if (x) rest.push([cur.id, s.item, s.id, keepTick(cur, x, s)]); }); });
    if (moved || kindMixed(cur)) {
      /* a step of the old kind that 1 of them worked on stays, whoever was first; one nobody worked on goes without a word */
      var logs = function (p, s) { return (un(p.log) || []).filter(function (e) { return e.t === "Step deleted: " + s.t; }).length; }, cutBy = function (s) { return logs(m, s) > logs(b, s); };
      var off = []; for (var i = moved && lost ? lost.length - 1 : -1; i >= 0; i--) {
        var x = lost[i], id = x.key === key && x.path && x.path.length === 2 && x.path[0] === "steps" ? String(x.path[1]).slice(1) : "", w = id && get(b, id); if (!w || !w.k) continue;
        if (x.theirs === undefined && x.mine) { if (stepKept(cur, x.mine)) cur.steps.unshift(copy(x.mine)); lost.splice(i, 1); } else if (x.mine === undefined) { lost.splice(i, 1); if (word(m) === k0 || !word(m) || cutBy(w)) off.push(x); }
      }
      kindSettle(cur); off.forEach(function (x) { if (get({ steps: JSON.stringify(cur.steps) }, String(x.path[1]).slice(1))) lost.push(x); }); /* I deleted it, not my change of the kind, and it is still here: that is said */
      var no = of(m).filter(function (s) { return s.na && !(get(b, s.id) || {}).na && !cur.steps.some(function (y) { return y.id === s.id; }); }).length;
      if (lost && no) tell("mix", "Your Not needed went with the steps.", cap(nameOf("cards", cur)) + " got another kind of work at the same moment. " + (no === 1 ? "1 step you marked" : no + " steps you marked") + " Not needed " + (no === 1 ? "is" : "are") + " no longer on it.", "", null, { of: key + "|na" });
    }
    /* 1 gave the card to someone else and the other brought or skipped steps: no step that follows the owner stays with the old one */
    var o0 = un(b.owner), to = [m, t].filter(function (p) { return un(p.owner) !== o0 && un(p.owner) === cur.owner; });
    if (o0 && to.length) cur.steps.forEach(function (s) {
      if (s.done || s.who !== o0 || !(s.na || (s.k && stepWho(Object.assign({}, cur, { owner: o0 }), s.r) === o0 && !to.some(function (p) { return (get(p, s.id) || {}).who === o0; })))) return; s.who = s.k ? stepWho(cur, s.r) : cur.owner;
    });
    /* the rest waits until the items and the invoices are put together too: an item whose steps gave way, and the title of a payment card */
    var ids = function (p) { return of(p).filter(onItem).map(function (s) { return s.item; }); }, had = ids(b); ids(m).concat(ids(t)).forEach(function (l) { if (had.indexOf(l) < 0) rest.push([cur.id, l]); });
    if (["title", "due"].some(function (k) { return !sameText(m[k], b[k]) || !sameText(t[k], b[k]); })) {
      rest.push([cur.id, ""]); if (lost && payOfCard(cur.id) && (word(m) === k0 || word(t) === k0 || word(m) === word(t))) for (var j = lost.length - 1; j >= 0; j--) if (lost[j].key === key && lost[j].path && lost[j].path[0] === "title") lost.splice(j, 1);
    }
  }
  function settleRest() {
    rest.splice(0).forEach(function (r) {
      var c = cardById(r[0]), l = r[1] && itemById(r[1]), v = r[1] ? null : payOfCard(r[0]); if (!c || !canCost()) return;
      /* the item went and came back, and what was ticked for it counts on the item: then the tick was this step's own, and it needs no line of its own */
      if (r[3]) {
        var s = c.steps.filter(function (x) { return x.id === r[2]; })[0], y = c.steps.filter(function (x) { return x.id === r[3]; })[0]; if (!l || !s || !y || s.done || s.item !== l.id || !(s.act === "yes" ? isYes(l) : s.act === "book" && l.booked) || (y.orig || y.t) !== (s.orig || s.t)) return;
        TICK1.concat("t", "orig").forEach(function (f) { if (y[f] !== undefined) s[f] = y[f]; }); s.given = null; c.steps.splice(c.steps.indexOf(y), 1); return;
      }
      if (v) c.title = payTitle(v, c);
      if (l && l.card === c.id && !c.steps.some(function (s) { return s.item === l.id && (s.act === "yes" || s.act === "book"); })) itemStepsOn(c, l);
    });
  }
  /* a tick whose step is about something else now stays on the card as a plain step that is done, above the step it was made on */
  function keepTick(c, x, s) { var y = stepPlain(Object.assign(copy(x), { id: newId("s") })); delete y.item; delete y.act; c.steps.splice(s ? c.steps.indexOf(s) : 0, 0, y); return y.id; }
  /* the ticks of freelancers that waited in the trail of a card. Every page of the staff does the same, so 2 at once make 1 step */
  function keepTicks() {
    var any = false; if (canCost()) D.cards.forEach(function (c) {
      (c.log || []).forEach(function (e) {
        var x = e.step; if (!isObj(x) || !x.id) return; delete e.step; any = true; var s = c.steps.filter(function (y) { return y.id === x.id; })[0], d = null;
        if (/\(hidden\)|\(amount hidden\)/.test(x.t)) { D.options.kinds.forEach(function (o) { kindIds(o).forEach(function (y) { if (y.id === x.k) d = y; }); }); if (d) x.t = d.t; }
        if (s && (s.done || (s.item || "") === (x.item || ""))) { if (!s.done) { TICK1.forEach(function (f) { s[f] = x[f]; }); delete s.na; } return; }
        if (s) { x.id += "~t"; if (c.steps.some(function (y) { return y.id === x.id; })) return; stepPlain(x); delete x.item; delete x.act; c.steps.splice(c.steps.indexOf(s), 0, x); return; }
        c.steps.unshift(x); if (kindOf(c)) kindSettle(c); else stepPlain(x);
      });
    }); return any;
  }
  var TICK1 = ["done", "doneAt", "doneBy"];
  function mergeList(b, m, t, path, lost) {
    var idd = function (a) { return a.every(function (x) { return isObj(x) && x.id; }); }, obj = function (a) { return a.every(isObj); };
    if (idd(b) && idd(m) && idd(t)) return mergeIds(b, m, t, path, lost, "");
    if (obj(b) && obj(m) && obj(t)) {
      /* a list whose entries have no numbers (a log, the checks of a job): each entry is found by what it holds, never by its place alone. They get numbers for as long as this takes */
      var n = 0, tag = function (a, ids) { return a.map(function (x, i) { return { id: ids[i], x: x }; }); }, ib = b.map(function (x, i) { return "b" + i; }), im = alike(b, m, ib), it = alike(b, t, ib), free = {};
      it = it.map(function (id, i) { if (id) return id; id = "t" + n++; free[id] = t[i]; return id; });
      im = im.map(function (id, i) { if (id) return id; for (var k in free) if (same(free[k], m[i])) { delete free[k]; return k; } return "m" + n++; });
      return mergeIds(tag(b, ib), tag(m, im), tag(t, it), path, lost, "x");
    }
    /* plain lists such as members and tags */
    var has = function (a, x) { return a.some(function (y) { return same(x, y); }); };
    var r = t.filter(function (x) { return !has(b, x) || has(m, x); }); m.forEach(function (x) { if (!has(b, x) && !has(r, x)) r.push(x); }); return r;
  }
  /* which entry of b each entry of a is: first what is unchanged, in order; then, between those, the ones that still look most like it */
  function alike(b, a, ids) {
    var tb = b.map(function (x) { return JSON.stringify(x); }), ta = a.map(function (x) { return JSON.stringify(x); }), n = b.length, m = a.length, out = [], L = [], i, j, eq = function (i, j) { return tb[i] === ta[j] || same(b[i], a[j]); };
    var lo = 0; while (lo < n && lo < m && eq(lo, lo)) { out[lo] = ids[lo]; lo++; } var hb = n, ha = m; while (hb > lo && ha > lo && eq(hb - 1, ha - 1)) { hb--; ha--; out[ha] = ids[hb]; }
    for (i = hb; i >= lo; i--) { L[i] = []; for (j = ha; j >= lo; j--) L[i][j] = i === hb || j === ha ? 0 : eq(i, j) ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]); }
    var pair = function (i0, i1, j0, j1) {
      var like = function (x, y) { var ks = Object.keys(Object.assign({}, x, y)), k = ks.filter(function (k) { return same(x[k], y[k]); }).length, w = x.t || x.n || x.d || x.name; return (w && w === (y.t || y.n || y.d || y.name) ? 1 : 0) + (ks.length ? k / ks.length : 0); }, all = [];
      for (var p = i0; p < i1; p++) for (var q = j0; q < j1; q++) { var s = like(b[p], a[q]); if (s >= 0.5) all.push([s, -Math.abs((p - i0) - (q - j0)), p, q]); }
      all.sort(function (x, y) { return y[0] - x[0] || y[1] - x[1]; }); var used = {}; all.forEach(function (x) { if (used["b" + x[2]] || used["a" + x[3]]) return; used["b" + x[2]] = used["a" + x[3]] = 1; out[x[3]] = ids[x[2]]; });
      if (i1 - i0 === j1 - j0) { var lb = [], la = []; for (p = i0; p < i1; p++) if (!used["b" + p]) lb.push(p); for (q = j0; q < j1; q++) if (!used["a" + q]) la.push(q); lb.forEach(function (p, i) { out[la[i]] = ids[p]; }); }
    };
    i = lo; j = lo; var pi = lo, pj = lo; while (i < hb && j < ha) { if (eq(i, j) && L[i][j] === L[i + 1][j + 1] + 1) { pair(pi, i, pj, j); out[j] = ids[i]; i++; j++; pi = i; pj = j; } else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++; } pair(pi, hb, pj, ha);
    for (j = 0; j < m; j++) out[j] = out[j] || ""; return out;
  }
  /* box: the entries sit in a box {id, x} made by mergeList; without it they carry their own id */
  function mergeIds(b, m, t, path, lost, box) {
    var ix = function (a) { var o = {}; a.forEach(function (x) { o[x.id] = x; }); return o; }, B = ix(b), M = ix(m), T0 = ix(t), v = function (e) { return e && box ? e.x : e; }, ids = function (a, x) { return a.filter(function (e) { return x[e.id]; }).map(function (e) { return e.id; }); };
    var mSame = same(ids(m, B), ids(b, M)), tSame = same(ids(t, B), ids(b, T0)), ord0 = t, out = [], tail = (!!who && who.role === "freelancer") || path[0] === "fix" /* the corrections of a fixed copy: the database takes a new one at the end only */, spot = function (e) { return box ? "@" + t.indexOf(e) : "#" + e.id; };
    /* both put the same list in another order */
    if (!mSame && tSame) ord0 = sortLike(t, m); else if (!mSame && !box && !same(ids(m, T0), ids(t, M))) lost.push({ path: path.concat("~order"), mine: m.map(function (e) { return e.id; }), theirs: t.map(function (e) { return e.id; }) });
    ord0.forEach(function (e) {
      var be = B[e.id], me = M[e.id];
      if (!me) { if (!be || !same(be, e)) { out.push(e); if (be) lost.push({ path: path.concat(spot(e)), mine: undefined, theirs: copy(v(e)) }); } return; }
      /* 2 people brought in the same step of a kind of work: what 1 of them filled in or ticked since then counts, not the empty one of the other */
      if (!be && !box && (me.k || e.k) && (!me.k || !e.k || me.k === e.k)) { be = {}; Object.keys(e).forEach(function (k) { if (e[k] === false || e[k] === "" || e[k] === null) be[k] = e[k]; }); Object.keys(me).forEach(function (k) { if (me[k] === false || me[k] === "" || me[k] === null) be[k] = me[k]; }); }
      var r = (!box && path.length === 1 && path[0] === "steps" ? mergeStep : merge)(v(be), v(me), v(e), path.concat(spot(e)), lost); out.push(box ? { id: e.id, x: r } : r);
    });
    m.forEach(function (e, i) {
      if (T0[e.id]) return; var be = B[e.id]; if (be) { if (!same(be, e)) lost.push({ path: path.concat(box ? "@-1" : "#" + e.id), mine: copy(v(e)), theirs: undefined }); return; }
      /* a new one goes behind the one it was put behind; for a freelancer at the end, as the database asks */
      var p = -1; if (!tail && i) for (var q = 0; q < out.length; q++) if (out[q].id === m[i - 1].id) p = q; if (p >= 0) out.splice(p + 1, 0, e); else if (!i && !tail && m.length > 1 && b.length) out.unshift(e); else out.push(e);
    });
    out = out.map(v);
    /* a list that runs in time stays so */
    var stamp = function (x) { return isObj(x) ? x.at && x.at.length > 8 ? x.at : x.d ? x.d + "T" + (x.at || "") : "" : ""; }, inTime = function (a) { return a.every(function (x, i) { return stamp(x) && (!i || stamp(x) >= stamp(a[i - 1])); }); };
    if (!tail && out.length > 1 && inTime(b.map(v)) && inTime(m.map(v)) && inTime(t.map(v))) out = out.map(function (x, i) { return [stamp(x), i, x]; }).sort(function (x, y) { return x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : x[1] - y[1]; }).map(function (x) { return x[2]; });
    return out;
  }
  function sortLike(t, m) { var ix = function (x) { for (var i = 0; i < m.length; i++) if (m[i].id === x.id) return i; return -1; }, last = -1; return sortBy(t, function (x) { var i = ix(x); if (i >= 0) last = i; return i >= 0 ? i : last + 0.5; }); }

  /* ---------- rows that come in ---------- */
  function typing() {
    if (dragId || dragLine || pressed) return true;
    var a = document.activeElement; if (!a || a === document.body) return false;
    if (a.tagName === "SELECT") return Date.now() - touched < 8000;
    if (a.id === "gSearch" || !(a.tagName === "TEXTAREA" || (a.tagName === "INPUT" && ["checkbox", "radio", "button", "file"].indexOf(a.type) < 0))) return false;
    /* an empty box with the cursor in it is not typing; the cursor is put back after drawing */
    return !!a.value || Date.now() - touched < 4000;
  }
  /* a form that is open holds its own copy: changes wait until it is closed, then they are put together field by field */
  function inForm() { return dlg.open && (!!dlg.querySelector(".form-foot") || cardDirty().length > 0); }
  /* a new card half typed counts only while its box is on the screen. On another screen its text is kept and nothing has to wait for it */
  function boxSeen() { var e = el("acTitle"); return !!(e && e.getClientRects().length && state.addBox && state.addBox.title && state.addBox.title.trim()); }
  function busy() { return typing() || inForm() || !!(state.edn) || boxSeen(); }
  /* The newest row of each record, a deletion included. Of 2 with the same number the later one counts: the database sends a record again when only what a person may see of it changed */
  function newest(rows) { var m = new Map(); rows.forEach(function (r) { var k = K(r.kind, r.id), o = m.get(k); if (!o || (r.ver || 0) >= (o.ver || 0)) m.set(k, r); }); return Array.from(m.values()); }
  /* A row that is older than what this page knows is no news. My own saved change comes back with the same number: it is news only when the database worked something out itself */
  function news(r) {
    var key = K(r.kind, r.id), s = S.get(key), g = GONE.get(key), v = r.ver || 0, f;
    if (r.gone) return s ? !v || v >= s.ver : g ? v > g.ver : W.has(key);
    /* the same number again: a card or job that this person sees once more. A real deletion has a number of its own */
    if (!s) return !g || v >= g.ver; if (v !== s.ver) return v > s.ver;
    f = find(r.kind, r.id); return !sameRow(texts(r.kind, r.data || {}), s.s, r.kind) || (typeof r.ord === "number" && r.ord !== s.ord) || (!!f && !same(f._h, (r.data || {})._h));
  }
  /* A record of a kind this page does not know: a newer app has it. It is left out: never shown, never sent back, never deleted */
  function knownKinds(rows) { return (rows || []).filter(function (r) { return r && RANK.indexOf(r.kind) >= 0; }); }
  function arrive(rows) { rows = knownKinds(rows); /* a deletion also takes away a row that still waits: first the newest of each record, then what is news */
    waiting = newest(waiting.concat(rows.map(numbered))).filter(news); drain(); }
  /* while a save is on its way the rows wait too, so what comes in is always put on a known state */
  var judging = false;
  function drain() {
    if (!waiting.length || sending || busy()) return; var r = waiting.filter(clear); waiting = waiting.filter(function (x) { return !clear(x); });
    /* a row that may hold my own save waits until the history has told */
    if (waiting.length && !judging) { judging = true; var my = epoch, end = function (ms) { return function () { setTimeout(function () { judging = false; if (my === epoch) drain(); }, ms); }; }; queue(function () { return judgeRows(waiting).then(end(0), end(2000)); }); }
    if (r.length && take(r)) redraw();
  }
  function take(rows) {
    scan(); rows = newest(rows.map(numbered)).filter(news); if (!rows.length) return false;
    var fresh = [], kinds = {}, lostAll = [], redo = false;
    rows.forEach(function (r) {
      var key = K(r.kind, r.id), s = S.get(key), g = GONE.get(key), w = W.get(key); kinds[r.kind] = 1; if (r.kind === "people" && who && r.id === who.person) redo = true;
      if (r.gone) {
        var b0 = s || g || { ord: O.get(key), job: (w || {}).job, s: w ? w.s : {} }, mine0 = (SENT.get(key) || []).some(function (a) { return a.act === "del" && r.ver === a.ver + 1; }); GONE.set(key, { ver: r.ver || b0.ver || 0, ord: b0.ord, job: b0.job, s: b0.s, h: b0.h }); S.delete(key); settled(key, r.ver || 0);
        /* put back here in the meantime: it stays, and goes to the database as a restore */
        if (!w || mine0 || (!s && g)) return;
        if (who.role === "freelancer") { if (s && changed(s.s, w.s).length) offCard(key, nameOf(r.kind, find(r.kind, r.id)), s.s, w.s); }
        else if (!s || changed(s.s, w.s).length || (O.get(key) !== undefined && O.get(key) !== s.ord)) lostAll.push({ key: key, kind: r.kind, id: r.id, job: w.job, whole: w.s, label: nameOf(r.kind, find(r.kind, r.id)) });
        W.delete(key); takeOut(r.kind, r.id); return;
      }
      var sc = texts(r.kind, r.data || {}), hit = arrived(SENT.get(key) || []), base = hit ? over(s || g, hit) : s || g || null, made = !s && !g && !w && (SENT.get(key) || []).some(function (a) { return a.act === "new"; }), h = (r.data || {})._h; settled(key, r.ver);
      if (!w && base && (s || made)) {
        /* deleted here and not saved yet. If someone else changed it meanwhile, it stays */
        if (sameRow(sc, base.s, r.kind)) { /* a move of theirs counts when I take my deletion back */ if (typeof r.ord === "number" && O.get(key) === base.ord) O.set(key, r.ord); S.set(key, { ver: r.ver, ord: r.ord, job: r.job || "", s: Object.assign({}, base.s, sc), h: h }); return; }
        lostAll.push({ key: key, kind: r.kind, id: r.id, delMine: true });
      }
      GONE.delete(key);
      var mine = w && (!base || changed(base.s, w.s).length || O.get(key) !== base.ord) ? { s: w.s, ord: O.get(key) } : null, cur = find(r.kind, r.id), data = dress(r.kind, copy(r.data) || {});
      if (r.kind === "settings") { data.today = (D.settings || {}).today || ""; }
      if (cur && r.kind !== "options" && r.kind !== "lists") {
        /* a paper or a note never changes its job, but an item list could: keep the object, change what is in it */
        graft(cur, data);
      } else if (cur) { graftVal(cur.v, data.v || []); }
      else putIn(r.kind, r.id, r.job, data);
      O.set(key, typeof r.ord === "number" ? r.ord : 0);
      fresh.push({ key: key, kind: r.kind, id: r.id, job: r.job || "", ver: r.ver, ord: O.get(key), mine: mine, base: base || { s: {} }, h: h, own: !!s && s.ver === r.ver, moved: !(s && s.ver === r.ver) && !(hit && r.ver === hit.ver + 1) });
    });
    /* now D holds theirs, filled in as the screens need it. That is the snapshot; my own work goes on top of it */
    sort(kinds); tidy(); var put = false, decs = [];
    fresh.forEach(function (f) {
      var ref = find(f.kind, f.id); if (!ref) return; var ts = texts(f.kind, ref), i0 = lostAll.length;
      S.set(f.key, { ver: f.ver, ord: f.ord, job: f.job, s: ts, h: f.h }); W.set(f.key, { kind: f.kind, id: f.id, job: f.job, s: ts }); if (!f.mine) return;
      /* the same version once more, because what this person may see has changed: my work goes on top of the row as it is now */
      var b = f.base.s, m = f.mine.s; if (f.own) { m = Object.assign({}, ts); changed(b, f.mine.s).forEach(function (k) { var v = merge(un(b[k]), un(ts[k]), un(f.mine.s[k]), [k], []); if (v === undefined) delete m[k]; else m[k] = JSON.stringify(v); }); b = ts; }
      blend(f.kind, f.id, ref, b, m, ts, f.moved, lostAll, decs); put = true;
      if (f.mine.ord === undefined || f.mine.ord === f.base.ord || f.mine.ord === f.ord || f.base.ord === undefined) return;
      if (f.ord === f.base.ord) O.set(f.key, f.mine.ord); else lostAll.push({ key: f.key, kind: f.kind, id: f.id, path: ["~ord"], mine: f.mine.ord, theirs: f.ord, label: nameOf(f.kind, ref), quiet: lostAll.slice(i0).some(function (x) { return x.path && x.path[0] === "list"; }) });
    });
    /* an invoice with another date, number or supplier: its card may have been put together before the invoice came */
    fresh.forEach(function (f) { var v = f.kind === "supInv" && f.base.s.id && find(f.kind, f.id); if (v && v.payCard && ["due", "no", "sup"].some(function (k) { return !sameText(f.base.s[k], JSON.stringify(v[k])); })) { rest.push([v.payCard, ""]); put = true; } });
    if (put) { sort(kinds); tidy(); settleRest(); }
    /* I deleted a paper that someone else had just changed, so it is still here: then its items are still on it too */
    lostAll.forEach(function (x) {
      if (!x.delMine || x.kind !== "papers") return; D.items.forEach(function (it) {
        var s = S.get(K("items", it.id)), c; if (!s || un(s.s.paper) !== x.id || it.paper === x.id) return;
        c = clash(s.s, texts("items", it), s.s, "own"); if (!c) return; c.id = it.id; c.own = false; decs.push(c); graft(it, un1(c.m));
      });
    }); decided(decs, String);
    /* work on a signed line that is still on this page, or the last correction of it was mine: only the page that did it mends the copy */
    var on = {}; fresh.forEach(function (f) { if (f.mine && ["items", "papers", "copies"].indexOf(f.kind) >= 0) on[f.job] = 1; }); if (kinds.items || kinds.papers) W.forEach(function (w, key) { var s = S.get(key); if (w.kind === "copies" && (!s || changed(s.s, w.s).length)) on[w.job] = 1; else if (w.kind === "copies" && fresh.some(function (f) { return f.job === w.job && (f.kind === "papers" || f.kind === "items"); }) && ((un(w.s.fix) || []).slice(-1)[0] || {}).who === who.person) on[w.job] = 1; }); mendCopies(on);
    DONE = LR("done"); if (keepTicks()) soon(); scan(true);
    if (lostAll.length) say(lostAll);
    if (redo) checkMe();
    paint(); return true;
  }
  /* a: a row as it comes, b: the same record on this page. The page fills in empty parts that the database does not have; anything else that is missing in the row was taken out */
  var EMPTY = /^(null|false|0|""|\[\]|\{\})$/;
  function sameRow(a, b, kind) { var skip = SKIP[kind] || {}; return Object.keys(Object.assign({}, a, b)).every(function (k) { return skip[k] || k === "_h" || (!own(a, k) ? EMPTY.test(b[k]) : sameText(a[k], b[k])); }); }

  /* ---------- drawing again without disturbing the person ---------- */
  function pathOf(e) { var p = []; while (e && e !== document.documentElement) { if (e.id) { p.unshift("#" + e.id); break; } var i = 1, s = e; while ((s = s.previousElementSibling)) i++; p.unshift(e.tagName.toLowerCase() + ":nth-child(" + i + ")"); e = e.parentElement; } return p.join(">"); }
  function redraw() {
    var at = [], x = window.scrollX, y = window.scrollY, a = document.activeElement, ap = a && a !== document.body && a !== dlg ? pathOf(a) : "", av = a && a.value, sel = null;
    try { sel = a && a.selectionStart !== undefined && a.selectionStart !== null ? [a.selectionStart, a.selectionEnd] : null; } catch (e) { }
    document.querySelectorAll("#app *, #dlg, #dlg *").forEach(function (e) { if (e.scrollTop || e.scrollLeft) at.push([pathOf(e), e.scrollTop, e.scrollLeft]); });
    if (state.view === "job" && !(J(state.job) && !J(state.job).archived)) { if (dlg.open) dlg.close(); go("jobs"); return; }
    if (state.sup && !D.suppliers[state.sup]) state.sup = "";
    renderAll(); again();
    at.forEach(function (p) { var e = null; try { e = document.querySelector(p[0]); } catch (z) { } if (e) { e.scrollTop = p[1]; e.scrollLeft = p[2]; } });
    window.scrollTo(x, y);
    if (ap && document.activeElement !== a) { var n = null; try { n = document.querySelector(ap); } catch (z) { } if (n && n.tagName === a.tagName && n.focus) { n.focus({ preventScroll: true }); if (sel && n.value === av) try { n.setSelectionRange(sel[0], sel[1]); } catch (z) { } } }
  }
  /* an open pop-up that only shows things is drawn again too */
  function again() {
    if (!dlg.open) return; var c = dlg.querySelector("[data-cardform]"), bk = w1Back, hasBk = !!dlg.querySelector("[data-back]"), n = notice && notice.parentNode === dlg;
    if (c) { if (!cardById(c.dataset.cardform)) { state.cv = null; dlg.close(); toast("That card was deleted by someone else.", true); return; } openDlg(cardDetail(c.dataset.cardform)); }
    else if (dlg.querySelector("[data-costpop]")) costPop(); else if (dlg.querySelector("[data-moneypop]")) moneyPop();
    else if (dlg.querySelector("[data-settab]") && isAdmin()) { if (state.setTab !== "rules") dataDlg(state.setTab); }
    else return;
    if (hasBk && bk) backTo(bk);
  }

  /* ---------- the line to the database: 1 thing at a time ---------- */
  var line = Promise.resolve(), sending = false, pulling = false, retryT = 0;
  function queue(f) { line = line.then(f, f); return line; }
  function rpc(name, args) { return sb.schema("eventive").rpc(name, args || {}).then(function (r) { if (r.error) throw Object.assign(new Error(r.error.message || "error"), { code: r.error.code, status: r.status, hint: r.error.hint, details: r.error.details }); return r.data; }); }
  function offline(e) { return !navigator.onLine || (e && (e.name === "TypeError" || e.name === "AuthRetryableFetchError" || e.status === 0 || /fetch|network|load failed/i.test(e.message || ""))); }
  function denied(e) { return !!e && (/not_allowed/.test(e.message || "") || e.code === "PGRST301" || e.code === "PGRST303" || e.status === 401); }
  function send() { if (!started || sending || (!diff().length && !asking())) { paint(); return; } sending = true; paint(); queue(push); }
  /* a save went out and no answer came. The next pull tells whether the database has it */
  function settle() {
    var my = epoch; return rpc("pull", { since: cursor }).then(function (r) { return judgeRows(waiting.concat((r && r.rows) || [])).then(function () { return r; }); }).then(function (r) {
      if (my !== epoch || !r) return; hear(r); if (anew) return; var now = waiting.filter(function (x) { return SENT.has(K(x.kind, x.id)); }); waiting = waiting.filter(function (x) { return now.indexOf(x) < 0; });
      if (take(now)) { if (!busy()) redraw(); else later = true; } SENT.forEach(function (l) { l.forEach(function (a) { a.open = false; }); });
    });
  }
  /* the database answered, so it is known that nothing was saved */
  function answered(e) { return !!(e && e.code) || (e && e.status >= 400 && e.status < 500); }
  function push() {
    var my = epoch, ops = [], steps = [], went = false;
    return Promise.resolve(asking() ? settle() : null).then(function () {
      if (my !== epoch) return; scan(); ops = firstOf(diff()); if (!ops.length) { sending = false; stuck = ""; tries = 0; paint(); drain(); return; }
      FLY = new Map(); ops.forEach(function (o) { var a = tryOf(o); FLY.set(a.key, a); });
      /* the steps of Undo as they are now: if the database says no, exactly these can be taken back, without what is done from here on */
      steps = undoStack.filter(function (e) { return e.chg && Array.from(e.chg.keys()).some(function (k) { return FLY.has(k); }); }).map(function (e) { var m = new Map(); e.chg.forEach(function (c, k) { m.set(k, Object.assign({}, c, { o: Object.assign({}, c.o), n: Object.assign({}, c.n), keys: Object.assign({}, c.keys) })); }); return { e: e, chg: m }; });
      return keep().then(function () { if (my !== epoch) return null; went = true; return rpc("push", { ops: ops, via: "app" }); }).then(function (r) {
        /* it may be this very save that arrived twice, and the second answer came: then the database holds what was sent */
        if (my !== epoch || !r || !r.conflicts) return r; FLY.forEach(function (a, key) { if (r.conflicts.some(function (c) { return K(c.kind, c.id) === key; })) SENT.set(key, (SENT.get(key) || []).concat(a)); }); return judgeRows(r.conflicts).then(function () { return r; });
      }).then(function (r) { if (my !== epoch) return; var sent = FLY; FLY = null; sending = false; lastErr = ""; return answer(r || {}, ops, sent, steps); });
    }).catch(function (e) {
      if (my !== epoch) return; sending = false;
      if (FLY) { if (went && !answered(e)) FLY.forEach(function (a, key) { SENT.set(key, (SENT.get(key) || []).concat(a)); }); FLY = null; }
      if (denied(e)) { stuck = "Not saved: you are signed out."; paint(); return checkMe(); }
      stuck = offline(e) ? "Not saved: no internet" : "Not saved: the database did not take it. The app tries again."; lastErr = String(e && e.message || e); tries++; again2(offline(e) ? 3000 : Math.min(30000, 2000 * tries)); paint(); drain();
    });
  }
  function answer(r, ops, sent, steps) {
    if (r.ok && !r.waiting) {
      tries = 0; (r.vers || []).forEach(function (v) {
        var key = K(v.kind, v.id), s = S.get(key), g = GONE.get(key), a = sent.get(key); if (!a || (s && s.ver > v.ver)) return; settled(key, v.ver);
        if (a.act === "del") { if (s) GONE.set(key, Object.assign({}, s, { ver: v.ver })); S.delete(key); }
        else if (a.act === "undel") { GONE.delete(key); S.set(key, { ver: v.ver, ord: g ? g.ord : a.ord, job: g ? g.job : a.job, s: g ? g.s : {}, h: g && g.h }); }
        else S.set(key, { ver: v.ver, ord: a.ord, job: a.job, s: over(s, a).s, h: s && s.h });
      });
      stuck = ""; refusals = {}; scan(); paint(); linkUp(); drain(); if (diff().length) send(); return;
    }
    if (r.conflicts) {
      /* somebody saved first: put both together, then send again */
      r.conflicts.forEach(function (c) { var a = sent.get(K(c.kind, c.id)); if (a) a.open = false; });
      take(r.conflicts.map(function (c) { var key = K(c.kind, c.id), s = S.get(key) || GONE.get(key) || {}; return { kind: c.kind, id: c.id, job: c.job !== undefined ? c.job : s.job !== undefined ? s.job : (W.get(key) || {}).job || "", ord: typeof c.ord === "number" ? c.ord : s.ord !== undefined ? s.ord : O.get(key), ver: c.ver, data: c.data, gone: c.gone }; }));
      if (!busy()) redraw(); else later = true;
      if (++tries < 8) { if (diff().length) send(); } else { stuck = "Not saved: someone is changing the same record. The app keeps trying."; again2(4000); } drain(); return pull();
    }
    if (r.refused || r.ok) { back(r.ok ? [] : r.refused, ops, sent, steps, !!r.ok); return; }
    stuck = "Not saved: the database gave an answer the app does not know."; again2(8000); paint(); drain();
  }
  var later = false;
  function again2(ms) { clearTimeout(retryT); retryT = setTimeout(function () { send(); }, ms); }
  function hear(r) { down = false; if (r.full) { anew = true; meOk = false; paint(); return checkMe(); } arrive(r.rows || []); if (r.seq > cursor) cursor = r.seq; paint(); }
  function pull() {
    var my = epoch; if (anew) return meOk ? fresh() : checkMe();
    return rpc("pull", { since: cursor }).then(function (r) { if (my !== epoch || !r) return; return judgeRows(waiting.concat(r.rows || [])).then(function () { if (my !== epoch) return; hear(r); return true; }); })
      .catch(function (e) { if (my !== epoch) return; if (denied(e)) return checkMe(); if (offline(e)) down = true; paint(); });
  }
  /* The database was put back, or my rights changed. With new rights the page is covered at once, see cover(). Otherwise everything is read again as soon as nothing of mine is open */
  var anew = false, meOk = false;
  function fresh() { if (!anew || !started || busy() || pending()) return; anew = false; return open(); }
  var down = false, pullT = 0;
  function pullSoon(ms) { if (!started) return; clearTimeout(pullT); pullT = setTimeout(function () { if (pulling) return; pulling = true; queue(pull).then(function () { pulling = false; }); }, ms === undefined ? 40 : ms); }

  /* ---------- the database said no ---------- */
  var WHY = {
    money_field: function (r) { return ({ yes: "The client's yes is on a paper already. A person with the client price tick has to take it back.", nc: "The client said yes to this item, or it takes a signed line off, so a person with the client price tick decides if it is charged.", seen: "This warning is about client money. A person with the client price tick marks it as seen.",
      kind: "A signed paper or an invoice is added by a person with the client price tick.", files: "A signed paper or an invoice is added by a person with the client price tick." })[r.field] || "It changes a client price or client money, which needs the client price tick. An Admin gives it under Settings, People."; },
    hidden_text: "It holds an amount that is hidden from you. Leave the hidden part as it is, or ask someone with the client price tick.",
    hidden_entry: "It takes away something that is hidden from you. Ask someone with the client price tick.",
    needs_price: "This yes fixes a client price that is hidden from you, so a person with the client price tick must record this one.",
    open_file: "A signed paper or an invoice is stored apart from other files. Open the file, choose its kind again and save, or upload it again as that kind.",
    own_login: "It is your own sign-in. Another Admin can change it.",
    fixed_copy: "The copy of a paper that was sent or signed does not change.", no_used: "This number is used on another job already. Type another number.",
    not_allowed: "Your role does not allow this.", bad_who: "It is written in someone else's name.", no_job: "Its job is no longer there.", not_found: function (r) { return r.field === "sup" ? "Its supplier was deleted. Pick another one." : r.field === "client" ? "Its client was deleted. Pick another one." : "It is no longer there."; },
    in_use: function (r) { var n = r.count || 0; return n === 1 ? "1 record still belongs to it. Move or delete that one first." : (n ? n + " records" : "Other records") + " still belong to it. Move or delete those first."; }, too_big: "It is too long for 1 record. Make it shorter or add it as a file.",
    twice: "It was sent twice in 1 go. Do it once more.", bad_value: "A part of it has a form the database does not take.", bad_kind: "The database does not know this kind of record.", bad_id: "Its number is not one the database takes.", bad_key: "It has a part the database does not know.", bad_op: "The database did not understand the change."
  };
  /* A refused save: nothing of it is in the database. Only the refused part is taken back: the step of the person it belongs to, as it was when it was sent. What they did
     after that stays, and the rest of the save goes again. */
  var refusals = {};
  function back(list, ops, sent, steps, held0) {
    clearTimeout(soonT); scan(); if (!list.length) list = ops.map(function (o) { return { kind: o.kind, id: o.id }; });
    var hits = [], names = [], why = "", kinds = {}, now = function (key) { var w = W.get(key); return w ? w.s : null; }, i;
    list.forEach(function (r) {
      var key = K(r.kind, r.id), a = sent.get(key); if (!a) return; var n = nameOf(r.kind, find(r.kind, r.id) || un1((S.get(key) || GONE.get(key) || {}).s));
      /* a new record that was changed again since goes once more as it is now */
      if (a.act === "new" && now(key) && changed(now(key), over(null, a).s).length) return;
      /* the fields that are refused. A yes can be refused for its price, which is not in the save itself: then it is the decision, and nothing else of the item */
      var ks = a.act === "set" && r.field ? (r.kind === "items" && DEC.indexOf(r.field) >= 0 ? DEC : [r.field]).filter(function (k) { return own(a.set, k); }) : [];
      hits.push({ key: key, a: a, ks: ks.length ? ks : null, sig: key + "|" + (r.field || "") + "|" + JSON.stringify(a.set) }); if (n && names.indexOf(n) < 0) names.push(n); if (!why) why = typeof WHY[r.code] === "function" ? WHY[r.code](r) : WHY[r.code] || "";
    });
    /* What this save carried, with less in it after every step that is taken back. An older change that the database has already, or that somebody else made as well, is no part of it and stays */
    var left = new Map(), carried = function (key) { if (!left.has(key)) left.set(key, Object.assign({}, sent.get(key).set)); return left.get(key); };
    var without = function (key, c, k) { var a = sent.get(key), s = S.get(key); if (!a || a.act !== "set" || !s || c.made || c.gone || !own(a.set, k) || !own(c.keys, k)) return null; var v = un(carried(key)[k]), x = only(merge(un(c.n[k]), un(c.o[k]), v, [k], []), v, un(s.s[k])); return same(x, v) && (x === undefined) === (v === undefined) ? null : { t: x === undefined ? null : JSON.stringify(x) }; };
    var entire = function (key, c) { var a = sent.get(key); return !!a && (a.act === "new" || (a.act === "del" && c.gone) || (a.act === "undel" && c.made)); }, placed = function (key, c) { var a = sent.get(key), s = S.get(key); return !!a && !!s && c.no !== undefined && a.ord === c.no && a.ord !== s.ord; };
    var touched = function (h, c) { return !!c && (entire(h.key, c) || (h.a.act === "set" && ((h.ks || Object.keys(h.a.set)).some(function (k) { return without(h.key, c, k); }) || (!h.ks && placed(h.key, c))))); };
    for (i = steps.length - 1; i >= 0; i--) if (hits.some(function (h) { return touched(h, steps[i].chg.get(h.key)); })) {
      var all = new Map(), part = new Map(); steps[i].chg.forEach(function (c, key) {
        if (entire(key, c)) { all.set(key, c); return; } var p = { key: key, kind: c.kind, id: c.id, job: c.job, o: {}, n: {}, keys: {} }, cur = find(c.kind, c.id), any = false;
        Object.keys(c.keys).forEach(function (k) { var x = without(key, c, k); if (!x) return; any = true; if (cur) { var cs = texts(c.kind, cur); put1(c.kind, c.id, cur, k, carried(key)[k], x.t, own(cs, k) ? cs[k] : null, key, []); } carried(key)[k] = x.t; p.keys[k] = 1; if (own(c.o, k)) p.o[k] = c.o[k]; if (own(c.n, k)) p.n[k] = c.n[k]; });
        if (placed(key, c)) { any = true; if (O.get(key) === c.no) O.set(key, c.oo); p.no = c.no; p.oo = c.oo; } if (any) { kinds[c.kind] = 1; if (cur) dress(c.kind, cur); part.set(key, p); }
      });
      revert(all, kinds); all.forEach(function (c, key) { part.set(key, c); }); shed({ e: steps[i].e, chg: part }, steps.slice(0, i));
    }
    hits.forEach(function (h) {
      var a = h.a, s = S.get(h.key), cur = find(a.kind, a.id), again = refusals[h.sig] = (refusals[h.sig] || 0) + 1; kinds[a.kind] = 1;
      if (a.act === "new" || a.act === "undel") { if (cur) takeOut(a.kind, a.id); return; }
      if (!s) return; var d = un1(s.s); if (s.h !== undefined) d._h = copy(s.h);
      if (!cur) { /* deleted by the person after this edit was sent: that later deletion stays, and goes out next */ if (a.act === "set") return; putIn(a.kind, a.id, s.job, dress(a.kind, d)); O.set(h.key, s.ord); return; }
      if (a.act === "del") return;
      var cs = texts(a.kind, cur);
      /* refused twice as it stands: then the whole record goes back to what the database holds */
      if (again > 2) { dress(a.kind, d); if (a.kind === "settings") d.today = D.settings.today; if (a.kind === "options" || a.kind === "lists") graftVal(cur.v, d.v || []); else graft(cur, d); O.set(h.key, s.ord); return; }
      (h.ks || Object.keys(a.set)).forEach(function (k) { put1(a.kind, a.id, cur, k, carried(h.key)[k], own(s.s, k) ? s.s[k] : null, own(cs, k) ? cs[k] : null, h.key, []); }); dress(a.kind, cur);
      if (!h.ks && O.get(h.key) === a.ord) O.set(h.key, s.ord);
    });
    sort(kinds); tidy(); clearTimeout(soonT); scan("undo"); stuck = ""; tries = 0;
    if (held0) toast("This needs a yes from a person first. It is on the waiting list.", true);
    else if (hits.length) tell("bad", "Not saved" + (names.length ? ": " + names.slice(0, 2).join(", ") + (names.length > 2 ? " and " + (names.length - 2) + " more" : "") : "") + ".", (why || "The database refused this change.") + (diff().length ? " That change is taken back. The rest of your work stays." : " It is back to how it was."));
    if (!busy()) redraw(); else later = true;
    paint(); drain(); if (diff().length) send(); pullSoon(0);
  }
  /* x is v with a change taken out of it, s what the database holds: where v and s agree there was nothing to take out */
  function only(x, v, s) {
    if (same(v, s)) return s; if (same(x, v)) return v;
    if (isObj(x) && isObj(v) && isObj(s)) { var o = {}; Object.keys(Object.assign({}, s, v, x)).forEach(function (k) { var y = only(x[k], v[k], s[k]); if (y !== undefined) o[k] = y; }); return o; }
    var idd = function (l) { return Array.isArray(l) && l.every(function (e) { return isObj(e) && e.id; }); }; if (!idd(x) || !idd(v) || !idd(s)) return x;
    var at = function (l, id) { return l.filter(function (e) { return e.id === id; })[0]; }, out = []; x.forEach(function (e) { var a = at(v, e.id), b = at(s, e.id), y = a || b ? only(e, a, b) : undefined; if (y !== undefined) out.push(y); });
    v.forEach(function (e, i) { var b = at(s, e.id); if (at(x, e.id) || !b || !same(e, b)) return; var p = i ? out.map(function (z) { return z.id; }).indexOf(v[i - 1].id) : -1; out.splice(p + 1, 0, e); }); return out;
  }
  function un1(s) { if (!s) return undefined; var d = {}; Object.keys(s).forEach(function (k) { d[k] = JSON.parse(s[k]); }); return d; }
  /* the steps of Undo no longer hold what was refused: st goes, and what later steps remember of it too */
  function shed(st, before) {
    var clean1 = function (c0, k, x) { var v = merge(un(c0.n[k]), un(c0.o[k]), un(x), [k], []); return v === undefined ? undefined : JSON.stringify(v); }, put = function (o, k, v) { if (v === undefined) delete o[k]; else o[k] = v; };
    undoStack.forEach(function (e) {
      if (!e.chg || before.some(function (x) { return x.e === e; })) return;
      st.chg.forEach(function (c0, key) {
        var c = e.chg.get(key); if (!c) return; if (c0.made || c0.gone) { e.chg.delete(key); return; }
        if (c.gone && e !== st.e) Object.keys(c0.keys).forEach(function (k) { put(c.was, k, clean1(c0, k, c.was[k])); });
        Object.keys(c0.keys).forEach(function (k) { if (!own(c.keys, k)) return; if (e === st.e && sameText(c.n[k], c0.n[k])) { delete c.keys[k]; delete c.o[k]; delete c.n[k]; return; } if (e !== st.e) put(c.o, k, clean1(c0, k, c.o[k])); put(c.n, k, clean1(c0, k, c.n[k])); });
        if (e === st.e && c.no === c0.no) { delete c.no; delete c.oo; } if (!Object.keys(c.keys).length && c.no === undefined && !c.made && !c.gone) e.chg.delete(key);
      });
    });
    var i = undoStack.indexOf(st.e); if (i >= 0 && !st.e.chg.size) undoStack.splice(i, 1);
  }
  /* ---------- words for a person ---------- */
  var KW = { settings: "the rules", template: "the job standard", options: "a list in Settings", lists: "the board lists", people: "a person", clients: "a client", jobs: "a job", suppliers: "a supplier", pastJobs: "a past job", quotes: "a quote", items: "an item", cards: "a card", supInv: "a supplier invoice", papers: "a signed paper", cinvoices: "a client invoice", copies: "a copy of a paper", files: "a file", notes: "a note" };
  var FW = { n: "name", name: "name", short: "short name", full: "full name", title: "title", desc: "description", due: "date", owner: "owner", list: "list", members: "members", steps: "steps", comments: "comments", files: "files", price: "price", qn: "how many", qty: "how many", ov: "typed cost", pick: "picked quote", st: "where it is", cat: "category", sec: "section", needBy: "needed by", orderBy: "order by", yes: "client's yes", booked: "booking", costs: "cost lines", extras: "extra costs", opts: "options", unitPrice: "unit price", markup: "mark-up", stage: "stage", stages: "stage dates", checks: "checks", dates: "event dates", lead: "lead", team: "team", won: "date won", note: "note", t: "text", label: "name", kind: "kind", phone: "phone", email: "email", mobile: "mobile", role: "role", contacts: "contacts", tags: "tags", cats: "categories", terms: "terms", lead2: "lead time", lines: "lines", total: "total", net: "amount before GST", gst: "GST", no: "number", date: "date", rate: "rate", cur: "currency", pays: "payments", rec: "money received", valid: "valid until", v: "list", asked: "asked by", done: "done tick", na: "not needed", round: "round", y: "yes", again: "can repeat", g: "heading", words: "words that suggest it", amt: "amount", w: "what it is", d: "text" };
  function nameOf(kind, r) {
    if (!r) return KW[kind] || "a record"; if (kind === "settings" || kind === "template" || kind === "lists" || kind === "options") return KW[kind];
    if (kind === "cards") return String(r.title || "a card").split("|")[0].trim(); if (kind === "items") return sn(r) || "an item"; if (kind === "jobs") return r.short || r.name || "a job"; if (kind === "supInv" || kind === "papers" || kind === "cinvoices" || kind === "copies") return r.no ? (kind === "supInv" ? "invoice " : kind === "copies" ? "the copy of " : "") + r.no : KW[kind];
    if (kind === "quotes") return "a quote from " + ((D.suppliers[r.sup] || {}).name || "a supplier"); if (kind === "notes") return r.t ? "the note \u201c" + (r.t.length > 40 ? r.t.slice(0, 38) + "\u2026" : r.t) + "\u201d" : "a note"; return r.name || r.label || KW[kind];
  }
  function fieldOf(path) { if (path[0] === "~ord") return "place in the list"; for (var i = path.length - 1; i >= 0; i--) if (typeof path[i] === "string" && path[i].charAt(0) !== "#" && FW[path[i]]) return (path[path.length - 1] === "~order" ? "order of the " : "") + FW[path[i]]; return "a detail"; }
  function show(v) {
    if (v === undefined || v === null || v === "") return "empty"; if (typeof v === "boolean") return v ? "on" : "off"; if (typeof v === "number") return String(v);
    if (typeof v === "string") { if (/^\d{4}-\d\d-\d\d$/.test(v)) return dShort(v); if (D.people[v]) return P(v); if (D.suppliers[v]) return D.suppliers[v].name; if (ST[v]) return ST[v]; if (/^[a-z]+\d{6,}$/.test(v)) return "another pick"; return "\u201c" + (v.length > 60 ? v.slice(0, 58) + "\u2026" : v) + "\u201d"; }
    if (Array.isArray(v)) return v.length + (v.length === 1 ? " entry" : " entries"); return v.t || v.name || v.n || v.no ? "\u201c" + (v.t || v.name || v.n || v.no) + "\u201d" : "another value";
  }
  /* both people changed the same thing: theirs stays, and 1 press puts yours back */
  /* mine1: it was me who changed it once more, later */
  function say(lost, part, mine1) {
    var seen = {}, rows = lost.filter(function (x) { if (x.quiet) return false; if (x.delMine || x.whole) return true; var k = x.key + "|" + fieldOf(x.path) + "|" + show(x.mine); if (seen[k]) return false; seen[k] = 1; return true; });
    lost.forEach(function (x) { if (x.delMine && !x.seen) { var r = find(x.kind, x.id); x.seen = r ? texts(x.kind, r) : {}; } });
    var line1 = function (x) {
      if (x.delMine) return "<b>" + esc(nameOf(x.kind, find(x.kind, x.id))) + "</b> was deleted by you, but someone else had just changed it, so it is still here.";
      if (x.whole) return "<b>" + esc(cap(x.label || "")) + "</b> was deleted by someone else, so your change to it was not kept.";
      if (x.again) return "<b>" + esc(cap(x.label || "")) + "</b>: changes were asked at the same moment, so the yes on " + esc(show(x.again)) + " is open again. If it still counts, press Yes again.";
      if (x.path[0] === "~ord") return "<b>" + esc(cap(x.label || "")) + "</b> was moved by you " + (mine1 ? "2 times. It stands where you put it last." : "and by someone else. It stands where they put it.");
      if (x.path[x.path.length - 1] === "~order") return "<b>" + esc(cap(x.label || "")) + "</b>, " + esc(fieldOf(x.path)) + ": " + (mine1 ? "you changed it 2 times. The newest is kept." : "you both changed it. Theirs is kept.");
      return "<b>" + esc(cap(x.label || "")) + "</b>, " + esc(fieldOf(x.path)) + "<span class=\"lvn-v\"><i>" + (mine1 ? "Before" : "Yours") + "</i>" + esc(show(x.mine)) + "</span><span class=\"lvn-v\"><i>Now</i>" + esc(show(x.theirs)) + "</span>";
    };
    return tell("mix", lost.some(function (x) { return x.moved; }) ? "It was changed once more in the meantime. " + (part ? "The rest of yours is back, this is not." : "Nothing was put back yet.") : mine1 ? "You changed the same thing 2 times. The newest is kept." : "Someone else changed the same thing first. Theirs is kept.", '<ul class="lvn-l">' + rows.slice(0, 5).map(function (x) { return "<li>" + line1(x) + "</li>"; }).join("") + (rows.length > 5 ? "<li>and " + (rows.length - 5) + " more</li>" : "") + "</ul>", rows.every(function (x) { return x.again; }) ? "" : "Put mine back", function () { mineBack(lost.filter(function (x) { return !x.again; })); }, { raw: true, mine: true, of: rows.map(function (x) { return x.key + "|" + (x.path || []).join("/"); }).join() });
  }
  /* 1 part of a record by its path: "#x" is the entry with that number, "@3" an entry without one */
  function stepIn(o, s) { return o === undefined || o === null ? undefined : typeof s === "string" && s.charAt(0) === "#" ? (Array.isArray(o) ? o.filter(function (z) { return z.id === s.slice(1); })[0] : undefined) : typeof s === "string" && s.charAt(0) === "@" ? (Array.isArray(o) ? o[+s.slice(1)] : undefined) : o[s]; }
  /* Before mine goes back, each part is held against what the message showed. What someone changed again since is shown once more with its newer value; what has no place any more is said */
  function mineBack(lost) {
    if (!started) return; scan(); var go = [], moved = [], gone = [], noYes1 = [], known1 = waiting.length;
    if (known1) { var r = waiting.filter(clear); waiting = waiting.filter(function (x) { return !clear(x); }); if (r.length && take(r)) redraw(); }
    lost.forEach(function (x) {
      var cur = find(x.kind, x.id), again = function (y) { moved.push(Object.assign({}, x, { moved: true }, y)); };
      if (x.delMine) { if (!cur) return; var ts = texts(x.kind, cur); if (changed(ts, x.seen || ts).length) again({ seen: ts }); else go.push(x); return; }
      if (x.whole) { if (!cur) { go.push(x); return; } var cs = texts(x.kind, cur), ks = changed(cs, x.whole); ks.forEach(function (k) { again({ whole: undefined, path: [k], mine: un(x.whole[k]), theirs: un(cs[k]), label: nameOf(x.kind, cur) }); }); return; }
      if (!cur) { gone.push(x); return; }
      if (x.path[0] === "~ord") { if (O.get(x.key) === x.theirs) go.push(x); else again({ theirs: O.get(x.key) }); return; }
      var o = cur, p = x.path.slice(), k = p.pop(); p.forEach(function (s) { o = stepIn(o, s); }); if (o === undefined || o === null) { gone.push(x); return; }
      /* a yes goes back only while nobody asked for changes since: then it has to be given again */
      if (x.kind === "cards" && k === "done" && x.mine === true && o.y && !o.done && roundOf(cur, cur.steps.indexOf(o)) > (x.round || 1)) { noYes1.push(o.t); return; }
      if (k === "~order") { var ids = (o || []).map(function (z) { return z.id; }); if (same(ids, x.theirs)) go.push(x); else again({ theirs: ids }); return; }
      if (k === "@-1") { go.push(x); return; }
      var v = stepIn(o, k); if (same(v, x.theirs)) go.push(x); else if (!same(v, x.mine)) again({ theirs: copy(v) });
    });
    if (go.length) {
      save(); var kinds = {};
      go.forEach(function (x) {
        kinds[x.kind] = 1; if (x.delMine) { takeOut(x.kind, x.id); return; }
        if (x.whole) { var d = un1(x.whole), g = GONE.get(x.key) || {}, h = g.h; if (h !== undefined) d._h = copy(h); putIn(x.kind, x.id, x.job || "", dress(x.kind, d)); if (O.get(x.key) === undefined && typeof g.ord === "number") O.set(x.key, g.ord); return; }
        if (x.path[0] === "~ord") { O.set(x.key, x.mine); return; }
        var o = find(x.kind, x.id), p = x.path.slice(), k = p.pop(), top = o; p.forEach(function (s) { o = stepIn(o, s); });
        if (k === "~order") { var b = sortLike(o, x.mine.map(function (id) { return { id: id }; })); o.splice.apply(o, [0, b.length].concat(b)); }
        else if (typeof k === "string" && (k.charAt(0) === "#" || k.charAt(0) === "@")) { var i = k.charAt(0) === "@" ? +k.slice(1) : o.map(function (z) { return z.id; }).indexOf(k.slice(1)); if (x.mine === undefined) { if (i >= 0) o.splice(i, 1); } else if (i >= 0) o[i] = graftVal(o[i], copy(x.mine)); else o.push(copy(x.mine)); }
        else if (x.tick && k === "done") { TICK1.forEach(function (f) { if (x.tick[f] !== undefined) o[f] = x.tick[f]; else delete o[f]; }); if (o.done && canCost()) delete o.na; }
        else if (x.mine === undefined) delete o[k]; else if (x.kind === "cards" && k === "title" && o === top) { kindTitle(o, x.mine); rest.push([o.id, ""]); settleRest(); } else o[k] = graftVal(o[k], copy(x.mine));
        dress(x.kind, top);
      });
      sort(kinds); tidy(); redraw(); soon();
    }
    if (moved.length) say(moved, go.length > 0);
    if (noYes1.length) tell("mix", "The yes was not put back.", "Someone asked for changes since. Look at the new version first, then press Yes on " + noYes1.map(show).join(", ") + ".", "", null, { mine: true });
    if (gone.length) tell("mix", "Not everything could be put back.", gone.map(function (x) { return cap(x.label || nameOf(x.kind)) + ", " + fieldOf(x.path) + ": it is no longer there. Yours was " + show(x.mine) + "."; }).join(" "), "", null, { mine: true });
    if (go.length && !moved.length && !gone.length) toast("Yours is back."); else if (go.length) toast("The rest of yours is back.");
  }
  /* Messages that stay until they are read. They stand in line: a new one never pushes away one that was not read, with the button on it. html is built here, never from a record without esc() */
  var notice = null, says = [];
  function host() { return dlg.open ? dlg : document.body; }
  /* of: what the message is about. 2 records can carry the same name, and then each has its own message. mine: words or a choice of the person that are only in this message.
     opens: its button puts something else on the screen, so a form that is being filled in comes first */
  function tell(kind, title, html, btn, fn, more) {
    more = more || {}; var old = says.filter(function (n) { return n.title === title && n.html === html && n.btn === btn && n.of === more.of; })[0]; if (old) { old.fn = fn; return old; }
    var n = Object.assign({ kind: kind, title: title, html: html, btn: btn, fn: fn }, more, { of: more.of }); says.push(n); sayNext(); return n;
  }
  /* is the way free to open something? With text typed in a form or a card it is not: the card asks what to do with it, and the message waits */
  function free1() { if (!formOpen()) return true; if (cardDirty().length) cardGuard(); if (notice) { var m = notice.querySelector(".lvn-n"); m.textContent = "Save or close what you have open first. This message waits."; m.hidden = false; } return false; }
  function unsay(n) { var i = says.indexOf(n); if (i < 0) return; says.splice(i, 1); sayNext(); }
  function sayNext() {
    var n = says[0], more = says.length - 1, w = more > 0 ? more + (more === 1 ? " more message" : " more messages") + " after this one" : "";
    if (notice && notice.of === n) { var m = notice.querySelector(".lvn-n"); m.textContent = w; m.hidden = !w; return; }
    if (notice) notice.remove(); notice = null; if (!n) return; notice = document.createElement("div"); notice.of = n; notice.className = "lvn lvn-" + n.kind; notice.setAttribute("role", "alert");
    notice.innerHTML = "<i class=" + (n.kind === "ok" ? "i-check" : "i-warn") + '></i><div class="lvn-b"><b>' + esc(n.title) + "</b>" + (n.html ? (n.raw ? n.html : "<span>" + esc(n.html) + "</span>") : "") + '<span class="lvn-n small"' + (w ? "" : " hidden") + ">" + w + '</span></div><div class="lvn-a">' + (n.btn ? '<button class="btn btn-sm" type="button" data-lngo="1">' + esc(n.btn) + "</button>" : "") + '<button class="x" type="button" data-lnx="1" aria-label="Close this message"><i class=i-x></i></button></div>';
    notice.addEventListener("click", function (e) { e.stopPropagation(); var g = e.target.closest("[data-lngo]"), x = e.target.closest("[data-lnx]"); if (!g && !x) return; if (g && n.opens && !free1()) return; if (!g || !n.stays) unsay(n); if (g && n.fn) n.fn(); });
    host().appendChild(notice);
  }
  /* ---------- Saved, Saving, Not saved ---------- */
  var savedT = 0, wasOpen = false;
  /* The Mac app: the number on its Dock icon, and whether Quit has to ask first. In a browser this door is not there and nothing happens */
  var mac = null, dockN = null, askMac = false; try { mac = window.webkit.messageHandlers.eventive || null; } catch (e) { }
  function tellMac() { if (!mac) return; var n = started ? el("cMine").textContent.trim() : ""; if (n === "0") n = ""; if (n !== dockN) { dockN = n; try { mac.postMessage({ dock: n }); } catch (e) { } } }
  if (mac) { new MutationObserver(tellMac).observe(el("cMine"), { childList: true, characterData: true, subtree: true }); Object.defineProperty(window, "EVENTIVE_UNSAVED", { configurable: true, get: function () { return askMac || unsaved(); }, set: function (v) { askMac = v === true; } }); }
  function mark1() {
    tellMac(); var m = el("saveMark"); if (!m || !started) return; var open = sending || older > 0 || asking() || diff().length > 0, no = navigator.onLine === false || down, st = open ? (stuck || no || noDisk ? "off" : "going") : no ? "gone" : "ok";
    var t = { off: no ? "Not saved: no internet" : stuck || "Not saved yet", going: "Saving", gone: "No internet", ok: "Saved" }[st], s = { off: "Not saved", going: "Saving", gone: "No internet", ok: "Saved" }[st];
    var tip = { off: noDisk ? "Your changes are only on this screen: this device cannot keep them. Leave the app open until this says Saved." : "Your changes are kept on this device and sent when the internet is back.", going: "Sending your change", gone: "You see the records as they were when the internet went.", ok: "Everything is saved" }[st];
    m.hidden = false; if (m.dataset.st !== st || m.dataset.t !== t || m.dataset.say !== tip) { m.dataset.st = st; m.dataset.t = t; m.dataset.say = tip; m.innerHTML = "<i class=" + { off: "i-warn", going: "sm-ring", gone: "i-info", ok: "i-check" }[st] + '></i><span class="sm-l">' + esc(t) + '</span><span class="sm-s" aria-hidden="true">' + esc(s) + "</span>"; m.title = tip; if (m.dataset.tip) m.dataset.tip = tip; }
    if (open) wasOpen = true; else if (wasOpen) { wasOpen = false; m.classList.add("just"); clearTimeout(savedT); savedT = setTimeout(function () { m.classList.remove("just"); }, 1600); }
  }
  function paint() { if (!started) { tellMac(); return; } mark1(); keep(); }
  /* ---------- files ---------- */
  var uploads = [], fileKeys = new WeakMap(), pressed = false, touched = 0;
  function clean(n) { n = String(n || "file").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9 ._()+,=@&$!'-]+/g, "_").replace(/ {2,}/g, " ").trim(); if (n.length > 120) n = n.slice(0, 100) + n.slice(-20); return /[A-Za-z0-9]/.test(n) ? n : "file" + (/(\.[A-Za-z0-9]+)$/.exec(n) || [""])[0]; }
  /* client papers go in the part of the store that needs the client price tick */
  function moneyKind(n) { return (D.options.fileKinds || []).some(function (o) { return o.n === n && (o.role === "signed" || o.role === "invoice"); }); }
  function isMoneyFile(inp) {
    if (!canMoney()) return false; if (inp.id === "sg_file" || inp.id === "jf_qfile") return true;
    var kd = el("f_kind"); if (kd && dlg.contains(kd) && dlg.contains(inp)) return moneyKind(kd.value);
    if (inp.id === "si_file" || inp.id === "qh_file") return false;
    /* the forms under Money in, the client's yes, and a variation order as it was sent */
    return !!(el("f_net") || el("f_rest") || el("f_cnet") || el("f_how") && inp.id === "f_file" || inp.id === "f_vofile");
  }
  function kindForm(inp) { var kd = el("f_kind"); return !!(kd && dlg.contains(kd) && dlg.contains(inp)); }
  /* A picked file only gets its place here. It goes up when the form is saved: see hold() */
  function fileName(inp) {
    if (!inp || !inp.files || !inp.files[0]) return ""; var f = inp.files[0], u = fileKeys.get(f), part = isMoneyFile(inp) ? "m/" : "o/";
    if (u && u.state === "out") return ""; if (!u || u.part !== part) { if (u) drop(u); u = place({ file: f, name: clean(f.name), part: part }); fileKeys.set(f, u); } return u.path;
  }
  function place(u) { u.id = newId("f"); u.path = u.part + u.id + "/" + u.name; u.state = "new"; u.pct = 0; u.why = ""; if (uploads.indexOf(u) < 0) uploads.push(u); return u; }
  /* A stored file becomes a client paper: it goes up again in the part that needs the client price tick. "" = it can stay where it is */
  function rekind(path, kind) {
    if (!moneyKind(kind) || !/^o\/[^\/]+\/[^\/]+$/.test(path || "")) return ""; if (!canMoney()) return "";
    var u = uploads.filter(function (x) { return x.src === path && x.box === formSave; })[0]; return (u || place({ src: path, box: formSave, name: baseName(path), part: "m/" })).path;
  }
  /* the files of the form that is open: chosen in one of its boxes, or named in what it holds */
  function mine() { var d = draftNow(), t = d ? JSON.stringify(d === quoteDraft ? d.q : d === supDraft ? d.s : d) : "", ins = Array.prototype.map.call(dlg.querySelectorAll('input[type="file"]'), function (i) { return i.files && i.files[0]; }); return uploads.filter(function (u) { return u.state !== "out" && ((u.file && ins.indexOf(u.file) >= 0) || (u.box && u.box === formSave) || t.indexOf(u.path) >= 0); }); }
  /* Every form checks what was typed, calls save(), and only then changes a record. So save() is where a form waits for its files: it stops here, the files go up,
     and the same button is pressed again. Nothing goes up from a form that is cancelled or not filled in */
  var HOLD = new Error("waiting for the files of this form"), trigger = null, held = null, said = [], agreed = null, ask0 = ask;
  window.addEventListener("error", function (e) { if (e.error === HOLD) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  ask = function (m) { if (agreed && agreed.indexOf(m) >= 0) return true; var y = ask0(m); if (y) said.push(m); return y; };
  document.addEventListener("click", function (e) { var b = e.target.closest && e.target.closest("button"); trigger = b && dlg.contains(b) ? b : null; if (!agreed) said = []; }, true);
  function hold() {
    if (!dlg.open || (trigger && /del|extra/.test(Object.keys(trigger.dataset).join()))) return; var a = mine().filter(function (u) { return u.state !== "done"; }); if (!a.length) return;
    var b = trigger && trigger.isConnected ? trigger : dlg.querySelector(SAVES); held = { b: b, said: said.slice() }; if (b) b.classList.add("is-wait"); err(""); a.forEach(function (u) { if (u.state !== "up") up(u); }); throw HOLD;
  }
  function go1() {
    if (!held) return; var a = mine(), h = held; if (a.some(function (u) { return u.state === "up"; })) return; if (h.b) h.b.classList.remove("is-wait");
    if (a.some(function (u) { return u.state === "bad"; })) { err("A file did not upload. Try it again or leave it out, then save."); return; }
    held = null; var b = h.b && h.b.isConnected ? h.b : dlg.querySelector(SAVES); if (!b || !dlg.open) return; agreed = h.said; try { b.click(); } finally { agreed = null; }
  }
  /* the form of a file is gone: a file on its way stops, and is ready to go again if the form comes back */
  function strays() { if (!uploads.some(function (u) { return u.state === "up" || u.state === "bad"; })) return; var a = dlg.open ? mine() : []; uploads.forEach(function (u) { if ((u.state === "up" || u.state === "bad") && a.indexOf(u) < 0) { var x = u.x; u.x = null; u.run = 0; u.state = "new"; if (x) try { x.abort(); } catch (e) { } } }); if (!a.length) held = null; tray(); }
  function drop(u) { uploads = uploads.filter(function (x) { return x !== u; }); }
  function up(u) {
    var run = u.run = Math.random(), live = function () { return u.run === run && u.state === "up"; }, done = function () { u.x = null; u.state = "done"; u.pct = 100; upIds[u.path] = u.id; tray(); go1(); };
    if (u.file && u.file.size > MAX_FILE) { u.state = "bad"; u.why = BIG; u.big = true; tray(); go1(); return; }
    u.state = "up"; u.pct = 0; u.why = ""; if (held && held.b) held.b.classList.add("is-wait"); tray();
    (u.file ? Promise.resolve() : sb.storage.from(BUCKET).download(u.src).then(function (r) { if (r.error) throw r.error; u.file = r.data; })).then(function () { return sb.auth.getSession(); }).then(function (r) {
      var tk = r.data && r.data.session && r.data.session.access_token; if (!tk) throw new Error("signed out"); if (!live()) return;
      return new Promise(function (ok, no) {
        var x = new XMLHttpRequest(); u.x = x; x.open("POST", cfg.url.replace(/\/$/, "") + "/storage/v1/object/" + BUCKET + "/" + u.path.split("/").map(encodeURIComponent).join("/"));
        x.setRequestHeader("Authorization", "Bearer " + tk); x.setRequestHeader("apikey", cfg.key); x.setRequestHeader("x-upsert", "false"); x.setRequestHeader("cache-control", "max-age=3600"); x.setRequestHeader("content-type", u.file.type || "application/octet-stream");
        x.upload.onprogress = function (e) { if (e.lengthComputable && live()) { u.pct = Math.min(99, Math.round(e.loaded / e.total * 100)); tray(); } };
        x.onload = function () { if (x.status >= 200 && x.status < 300) return ok(); var m = ""; try { var j = JSON.parse(x.responseText); m = (j.error || "") + " " + (j.message || ""); } catch (e) { } no(Object.assign(new Error(m || "error"), { status: x.status })); };
        x.onerror = function () { no(Object.assign(new Error("network"), { net: true })); }; x.ontimeout = x.onerror; x.send(u.file);
      });
    }).then(function () { if (live()) done(); }).catch(function (e) {
      if (!live()) return; u.x = null;
      /* A file is there already under this number. When it is this very file, an earlier try got there and only its answer was lost. When it is another one, this one goes up under a new number.
         While the store says "it is there" and "not found" in turn, or does not answer, the number stays: a new one would store the file twice */
      if (e.status === 409 || /duplicate|already exists/i.test(e.message || "")) {
        sameFile(u).then(function (yes) { if (!live()) return; u.again = 0; if (yes) { done(); return; } var was = u.path; place(u); inDrafts(was, u.path); up(u); }, function (e2) {
          if (!live()) return; u.again = (u.again || 0) + 1; if (gone404(e2) && u.again < 4) { setTimeout(function () { if (live()) up(u); }, 700 * u.again); return; }
          u.again = 0; u.state = "bad"; u.why = offline(e2) ? "No internet." : "The file store did not answer."; tray(); go1(); }); return; }
      u.state = "bad"; u.why = e.net || !navigator.onLine ? "No internet." : e.status === 413 ? BIG : e.status === 403 || /security|policy/i.test(e.message) ? "You are not allowed to add this kind of file." : "The file store did not take it."; tray(); go1();
    });
  }
  function gone404(e) { return !!e && (e.status === 404 || String(e.statusCode) === "404" || /not.?found/i.test(e.message || "")); }
  /* true or false only when the store gave the file; anything else is an error */
  function sameFile(u) {
    return sb.storage.from(BUCKET).download(u.path).then(function (r) {
      if (r.error) throw r.error; if (!r.data) throw new Error("no answer"); if (r.data.size !== u.file.size) return false;
      return Promise.all([r.data.arrayBuffer(), u.file.arrayBuffer()]).then(function (b) { var x = new Uint8Array(b[0]), y = new Uint8Array(b[1]); for (var i = 0; i < x.length; i++) if (x[i] !== y[i]) return false; return true; });
    });
  }
  var BIG = "It is larger than 50 MB. Add a link to it instead.";
  /* a form that is drawn again keeps the place of its file in its own copy: put another there, or "" for none */
  function inDrafts(from, to) {
    var sw = function (o, k) { if (o && typeof o[k] === "string" && o[k].indexOf(from) === 0) o[k] = to ? to + o[k].slice(from.length) : ""; };
    sw(siDraft, "file"); sw(sigDraft, "file"); if (jobDraft) sw(jobDraft.v, "qfile"); if (itemDraft && itemDraft.quotes) itemDraft.quotes.forEach(function (q) { sw(q, "f"); });
    if (quoteDraft && quoteDraft.q) { var a = quoteDraft.q.files || []; a.forEach(function (x, i) { sw(a, i); }); if (!to && a.indexOf("") >= 0) { readQuoteDraft(); quoteDraft.q.files = quoteDraft.q.files.filter(Boolean); renderQuoteDlg("#qh_file"); } }
  }
  /* takes a file that did not go up out of whatever form holds it */
  function leaveOut(u) {
    var x = u.x; u.state = "out"; u.x = null; if (x) try { x.abort(); } catch (e) { }
    inDrafts(u.path, ""); dlg.querySelectorAll('input[type="file"]').forEach(function (i) { if (i.files && i.files[0] === u.file) i.value = ""; });
    drop(u); if (held && held.b) held.b.classList.remove("is-wait"); held = null; err(""); tray();
  }
  var trayEl = null;
  function tray() {
    tellMac();
    var act = uploads.filter(function (u) { return u.state === "up" || u.state === "bad" || (u.state === "done" && !u.seen); });
    if (!act.length) { if (trayEl) { trayEl.remove(); trayEl = null; } return; }
    if (!trayEl) { trayEl = document.createElement("div"); trayEl.className = "up-tray"; trayEl.setAttribute("role", "status"); trayEl.addEventListener("click", function (e) { e.stopPropagation(); var a = e.target.closest("[data-upg]"), b = e.target.closest("[data-upx]"), f = function (id) { return uploads.filter(function (u) { return u.id === id; })[0]; }; if (a) { err(""); up(f(a.dataset.upg)); } if (b) leaveOut(f(b.dataset.upx)); }); }
    if (trayEl.parentNode !== host()) host().appendChild(trayEl);
    trayEl.innerHTML = act.map(function (u) { return '<div class="up-r up-' + u.state + '"><i class=' + (u.state === "bad" ? "i-warn" : u.state === "done" ? "i-check" : "i-clip") + '></i><div class="up-b"><b>' + esc(u.name) + "</b><span>" + (u.state === "bad" ? "Not uploaded. " + esc(u.why) : u.state === "done" ? "Uploaded" : "Uploading, " + u.pct + "%" + (held ? ". It saves when this is done" : "")) + '</span><span class="up-t"><span style="width:' + u.pct + '%"></span></span></div>' + (u.state === "bad" ? (u.big ? "" : '<button class="btn btn-sm" type="button" data-upg="' + u.id + '">Try again</button>') + '<button class="btn btn-sm btn-ghost" type="button" data-upx="' + u.id + '">Leave it out</button>' : "") + "</div>"; }).join("");
    act.forEach(function (u) { if (u.state === "done") { u.seen = 1; setTimeout(function () { uploads = uploads.filter(function (x) { return x !== u; }); tray(); }, 1800); } });
  }
  var SAVES = "[data-formsave],[data-sisave],[data-qtsave],[data-supsave],[data-sgsave],[data-itemsave],[data-jobsave]";
  var urls = [], VIEW = { pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", avif: "image/avif", bmp: "image/bmp", txt: "text/plain", csv: "text/plain" };
  function fetchTo(u, nm) { var a = document.createElement("a"); a.href = u; a.download = nm; document.body.appendChild(a); a.click(); a.remove(); }
  function openFile(path) {
    var p = String(path || "").replace(/ \(uploaded [^)]*\)$/, ""), nm = baseName(p);
    if (!/^[om]\/[^\/]+\/[^\/]+$/.test(p)) { openDlg(head("Open a file") + '<div class="small">This file is kept in the company folder.</div><p><code>' + esc(p) + "</code></p>"); return; }
    /* The file is fetched with this person's sign-in and shown from memory: no link to it leaves the page. The Mac app shows it in its own viewer. A browser shows
       only kinds that cannot run anything (a stored web page could act as this page); every other kind is saved in Downloads */
    var inMac = document.documentElement.hasAttribute("data-mac"), ext = (/\.([a-z0-9]+)$/i.exec(nm) || ["", ""])[1].toLowerCase(), type = VIEW[ext] || "", w = null;
    if (!inMac && type) { try { w = window.open("", "_blank"); if (w) { w.document.title = nm; w.document.body.textContent = "Opening " + nm; } } catch (e) { } }
    var my = epoch; sb.storage.from(BUCKET).download(p).then(function (r) {
      if (r.error) throw r.error; if (my !== epoch) { if (w) w.close(); return; } var u = URL.createObjectURL(new File([r.data], nm, { type: type || (inMac && r.data.type) || "application/octet-stream" })); urls.push(u);
      if (inMac) { window.open(u, "_blank"); return; } if (!type) { fetchTo(u, nm); toast(nm + " is in your Downloads.", true); return; } if (w && !w.closed) { w.location.replace(u); return; }
      openDlg(head("Open a file") + '<div class="small">Your browser stopped the new tab. Open it here.</div><p><a class="crumb" target="_blank" href="' + esc(u) + '">' + esc(nm) + "</a></p>");
    }).catch(function (e) { if (w) try { w.close(); } catch (z) { } var o = e && e.originalError, st = (o && o.status) || e.status; toast(st === 400 || st === 404 || /not.?found/i.test(e.message || "") ? "That file is not in the store, or it is not shown for your sign-in." : offline(e) ? "The file did not open: no internet." : "The file did not open. Try again.", true); });
  }

  /* ---------- people: the sign-in behind a person ----------
     Saving a person with an email links the sign-in that has this email, once the person is in the database. */
  var links = {}, person0 = personForm;
  personForm = function (p) {
    person0(p); var f = formSave; if (!f) return;
    formSave = function () {
      var had = Object.keys(D.people), mail0 = p !== "new" && D.people[p] ? String(D.people[p].email || "").trim() : ""; f(); if (el("f_full") && el("formErr") && el("formErr").textContent) return;
      Object.keys(D.people).forEach(function (k) { if ((k === p || had.indexOf(k) < 0) && String(D.people[k].email || "").trim()) links[k] = 1; });
      /* the email was taken off: the database ends that sign-in together with the change */
      if (mail0 && D.people[p] && !String(D.people[p].email || "").trim()) offs[p] = mail0; soon(); setTimeout(linkUp, 50);
    };
  };
  var offs = {};
  /* "active again" in the team list: the sign-in ended when the person left, so it is joined again */
  document.addEventListener("click", function (e) { var b = started && e.target.closest && e.target.closest("[data-preact]"), p = b && b.dataset.preact; if (p) setTimeout(function () { if (started && D.people[p] && !D.people[p].left && String(D.people[p].email || "").trim()) links[p] = 1; }, 0); }, true);
  function linkUp() {
    if (!started || !isAdmin() || sending) return; var open = diff().filter(function (o) { return o.kind === "people"; }).map(function (o) { return o.id; });
    Object.keys(offs).forEach(function (p) { if (open.indexOf(p) >= 0) return; var m = offs[p]; delete offs[p]; if (D.people[p] && !String(D.people[p].email || "").trim()) toast(P(p) + " can no longer sign in with " + m + ".", true); });
    Object.keys(links).forEach(function (p) {
      if (open.indexOf(p) >= 0) return; delete links[p]; var x = D.people[p], m = x && String(x.email || "").trim(); if (!m) return;
      rpc("people_login", { person: p, email: m }).then(function () { toast(P(p) + " can sign in with " + m + ".", true); }).catch(function (e) {
        if (offline(e)) { links[p] = 1; return; }
        var c = e.message || ""; tell("mix", P(p) + " is on the team list, but cannot sign in yet.", /own_login/.test(c) ? m + " is your own sign-in. Give this person another email." : /no_user/.test(c) ? "There is no sign-in for " + m + ". One has to be made first. Then open the person here and press Save again." : "The sign-in for " + m + " could not be joined to this person. Open the person here and press Save again.");
      });
    });
  }

  /* ---------- the sign-in screens ---------- */
  function gate(html) { el("app").hidden = true; el("gate").hidden = false; document.body.classList.add("at-gate"); if (dlg.open) dlg.close(); el("gateBody").innerHTML = html; var f = el("gateBody").querySelector("[autofocus]"); if (f) f.focus(); }
  function gErr(t) { var e = el("gErr"); if (e) { e.textContent = t; e.hidden = !t; } var b = el("gateBody").querySelector("[type=submit]"); if (b) { b.disabled = false; b.classList.remove("is-wait"); } }
  function gBusy() { gErr(""); var b = el("gateBody").querySelector("[type=submit]"); if (b) { b.disabled = true; b.classList.add("is-wait"); } }
  function gWait(t) { gate('<div class="gate-wait" role="status"><span class="gate-bar" aria-hidden="true"></span><p>' + esc(t) + "</p></div>"); }
  var F = function (id, lab, type, more) { return '<div class="field"><label for="' + id + '">' + lab + '</label><input class="inp" id="' + id + '" type="' + type + '" ' + (more || "") + "></div>"; };
  var errBox = '<div class="gate-err" id="gErr" role="alert" hidden></div>';
  function plain(e) {
    var c = (e && e.code) || "", m = (e && e.message) || ""; if (offline(e)) return "No internet. Check the connection and try again.";
    if (c === "invalid_credentials" || /invalid login/i.test(m)) return "That email or password is not right."; if (c === "mfa_verification_failed" || /invalid totp|invalid.*code/i.test(m)) return "That code is not right. The code changes every 30 seconds, so type the newest one.";
    if (c === "mfa_challenge_expired" || /expired/i.test(m)) return "That code is too old. Type the newest one."; if (e && e.status === 429 || /rate limit/i.test(m)) return "Too many tries. Wait a minute and try again."; if (c === "email_not_confirmed") return "This sign-in is not switched on yet. Ask an Admin.";
    if (c === "user_banned") return "This sign-in is switched off. Ask an Admin."; return "The sign-in did not work. Try again in a minute.";
  }
  function onSubmit(f) { var fm = el("gateBody").querySelector("form"); fm.addEventListener("submit", function (e) { e.preventDefault(); f(); }); }
  function signInPage(msg) {
    gate('<h1>Sign in</h1><form novalidate>' + F("gMail", "Email", "email", 'autocomplete="username" autocapitalize="none" spellcheck="false" inputmode="email" autofocus') + '<div class="field"><label for="gPass">Password</label><span class="gate-pw"><input class="inp" id="gPass" type="password" autocomplete="current-password"><button class="btn btn-ico" type="button" id="gEye" aria-pressed="false" aria-label="Show the password"><i class=i-eye></i></button></span></div>' + errBox + '<button class="btn btn-primary gate-go" type="submit"><span>Sign in</span></button></form><p class="gate-note">Forgot the password? Ask an Admin for a new one.</p>');
    if (msg) gErr(msg);
    el("gEye").addEventListener("click", function () { var p = el("gPass"), on = p.type === "password"; p.type = on ? "text" : "password"; this.setAttribute("aria-pressed", on); this.setAttribute("aria-label", on ? "Hide the password" : "Show the password"); this.innerHTML = "<i class=" + (on ? "i-off" : "i-eye") + "></i>"; p.focus(); });
    onSubmit(function () {
      var m = el("gMail").value.trim(), p = el("gPass").value; if (!m || !p) { gErr(!m ? "Type your email." : "Type your password."); (m ? el("gPass") : el("gMail")).focus(); return; }
      gBusy(); sb.auth.signInWithPassword({ email: m, password: p }).then(function (r) { if (r.error) throw r.error; return second(); }).catch(function (e) { gErr(plain(e)); var x = el("gPass"); if (x && !offline(e)) x.select(); });
    });
  }
  /* step 2: the code. A person with no phone set up yet goes through setting it up; with 1 step done nobody sees data */
  function second() {
    return sb.auth.mfa.listFactors().then(function (r) {
      if (r.error) throw r.error; var ok = (r.data.totp || []).filter(function (f) { return f.status === "verified"; })[0];
      return ok ? codePage(ok.id) : setupPage(r.data.all || []);
    });
  }
  var codeBox = function () { return '<div class="field"><label for="gCode">6-digit code</label><input class="inp gate-code" id="gCode" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="7" placeholder="000000" autofocus></div>'; };
  function codeForm(fid) {
    var run = false, inp = el("gCode"), go = function () {
      var c = inp.value.replace(/\D/g, ""); if (c.length !== 6) { gErr("The code has 6 digits."); inp.focus(); return; } if (run) return; run = true; gBusy();
      sb.auth.mfa.challengeAndVerify({ factorId: fid, code: c }).then(function (r) { if (r.error) throw r.error; return open(); }).catch(function (e) { run = false; gErr(plain(e)); if (!offline(e)) { inp.value = ""; } inp.focus(); });
    };
    onSubmit(go); inp.addEventListener("input", function () { if (inp.value.replace(/\D/g, "").length === 6) go(); });
    var o = el("gOut"); if (o) o.addEventListener("click", function () { signOut(true); });
  }
  function codePage(fid) { gate('<h1>Your phone code</h1><p class="gate-say">Open the code app on your phone and type the code it shows for Eventive.</p><form novalidate>' + codeBox() + errBox + '<button class="btn btn-primary gate-go" type="submit"><span>Continue</span></button></form><p class="gate-note">New phone? Ask an Admin to clear the old one. <button class="crumb" type="button" id="gOut">Use another account</button></p>'); codeForm(fid); }
  function setupPage(old) {
    gWait("Making your code");
    return Promise.all(old.filter(function (f) { return f.status !== "verified"; }).map(function (f) { return sb.auth.mfa.unenroll({ factorId: f.id }).catch(function () { }); })).then(function () { return sb.auth.mfa.enroll({ factorType: "totp", issuer: "Eventive", friendlyName: "Phone " + new Date().toISOString().slice(0, 16) }); }).then(function (r) {
      if (r.error) throw r.error; var t = r.data.totp, key = String(t.secret).replace(/(.{4})/g, "$1 ").trim();
      gate('<h1>Set up your phone code</h1><p class="gate-say">Every sign-in asks for a code from your phone. You set it up once.</p><form novalidate><ol class="gate-steps"><li><b>Get a code app</b><span>Google Authenticator, Microsoft Authenticator or Apple Passwords all work.</span></li><li><b>Scan this in the app</b><span class="gate-qr"><img alt="The square code to scan" width="168" height="168"></span><span>Cannot scan? Type this key instead.</span><span class="gate-key"><code id="gKey">' + esc(key) + '</code><button class="btn btn-sm" type="button" id="gCopy"><i class=i-copy></i>Copy</button></span></li><li><b>Type the code it shows</b>' + codeBox() + "</li></ol>" + errBox + '<button class="btn btn-primary gate-go" type="submit"><span>Finish</span></button></form><p class="gate-note"><button class="crumb" type="button" id="gOut">Use another account</button></p>');
      /* the library gives the drawing as plain text in an address; a # in it would cut it short */
      var qr = String(t.qr_code), at = qr.indexOf("<"); el("gateBody").querySelector("img").src = at >= 0 ? "data:image/svg+xml," + encodeURIComponent(qr.slice(at)) : qr; codeForm(r.data.id); el("gate").scrollTop = 0;
      el("gCopy").addEventListener("click", function () { var b = this, done = function (w) { b.lastChild.textContent = w; }; try { navigator.clipboard.writeText(t.secret).then(function () { done("Copied"); }, function () { done("Select it by hand"); }); } catch (e) { done("Select it by hand"); } });
    }).catch(function (e) { problem("The code could not be made", plain(e), second); });
  }
  function problem(title, text, retry, more) {
    gate('<div class="gate-ico"><i class=i-warn></i></div><h1>' + esc(title) + '</h1><p class="gate-say">' + esc(text) + '</p><div class="gate-acts"><button class="btn btn-primary gate-go" type="button" id="gTry"><span>Try again</span></button><button class="btn gate-go" type="button" id="gOut"><span>' + (more || "Sign out") + "</span></button></div>");
    el("gTry").addEventListener("click", function () { gWait("Trying again"); Promise.resolve(retry()).catch(function (e) { problem(title, plain(e), retry, more); }); }); el("gOut").addEventListener("click", function () { signOut(true); });
  }
  function notListed() { return sb.auth.getUser().then(function (r) { return (r.data && r.data.user && r.data.user.email) || "This account"; }, function () { return "This account"; }).then(function (m) { problem("Not on the team list", m + " is signed in, but is not on the team list. Ask an Admin to add this email under Settings, People, then try again.", open, "Use another account"); }); }

  /* ---------- opening ---------- */
  function open() {
    gWait("Loading the records"); epoch++; older = 0; started = false; anew = false; done1 = []; if (dlg.open) dlg.close();
    return sb.auth.getSession().then(function (r) { uid = (r.data && r.data.session && r.data.session.user.id) || ""; return rpc("me"); }).then(function (m) { who = Array.isArray(m) ? m[0] : m; if (!who || !who.person) throw Object.assign(new Error("not_allowed")); return rpc("pull", { since: 0 }); }).then(function (r) { build(r || { seq: 0, rows: [] }); }).catch(function (e) {
      if (/not_allowed/.test(e.message || "")) return sb.auth.mfa.getAuthenticatorAssuranceLevel().then(function (a) { return a.data && a.data.currentLevel !== "aal2" ? second() : notListed(); });
      if (denied(e)) return signOut(true, "You were signed out. Sign in again.");
      problem(offline(e) ? "No internet" : "The records did not load", offline(e) ? "The app needs the internet to open. Check the connection and try again." : "The database did not answer as it should. Try again in a minute.", open); if (!offline(e) && window.console) console.warn("load: " + (e && e.message));
    });
  }
  function empty() { return { version: 7, people: {}, clients: {}, jobs: {}, suppliers: {}, pastJobs: [], quotes: [], items: [], cards: [], supInv: [], clientMoney: {}, files: {}, notes: {}, copies: {}, warnings: {}, options: {}, lists: [] }; }
  function build(r) {
    var rows = knownKinds(r.rows).map(numbered), has = function (k) { return rows.some(function (x) { return x.kind === k && !x.gone; }); };
    S.clear(); W.clear(); O.clear(); GONE.clear(); SENT.clear(); FLY = null; refusals = {}; tries = 0; waiting = []; undoStack.length = 0; stuck = ""; cursor = r.seq || 0;
    if (!has("settings") || !has("template") || !has("lists")) return setUp(rows);
    D = empty();
    rows.filter(function (x) { return !x.gone; }).sort(function (a, b) { return byPlace(a.ord || 0, a.id, b.ord || 0, b.id); }).forEach(function (x) { putIn(x.kind, x.id, x.job, dress(x.kind, copy(x.data) || {})); O.set(K(x.kind, x.id), x.ord || 0); });
    tidy(); D.about = "Eventive app"; D.settings.signIn = undefined; delete D.settings.signIn;
    var by = new Map(); rows.forEach(function (x) { by.set(K(x.kind, x.id), x); });
    groups().forEach(function (g) { g[1].forEach(function (q) { var key = K(q.kind, q.id), x = by.get(key), t = texts(q.kind, q.ref); W.set(key, { kind: q.kind, id: q.id, job: q.job, s: t }); if (x) S.set(key, { ver: x.ver, ord: x.ord || 0, job: x.job || "", s: t, h: (x.data || {})._h }); else if (!O.has(key)) O.set(key, 0); }); });
    /* what the page added by itself while loading (a new list in Settings, say) is not a change of this person */
    W.forEach(function (w, key) { if (!S.has(key)) S.set(key, { ver: 0, ord: O.get(key), job: w.job, s: w.s }); });
    state.who = who.person;
    if (!D.jobs[state.job] || D.jobs[state.job].archived) state.job = liveJobs()[0] || "";
    started = true; if (keepTicks()) scan(true); tellChecks(); el("gate").hidden = true; el("app").hidden = false; document.body.classList.remove("at-gate"); go(state.back || opensOn(state.who)); listen(); paint(); soon(); takeOver();
  }
  /* a database with no rules and lists in it yet */
  function setUp(rows) {
    if (who.role !== "admin") return problem("The app is not set up yet", "It has no rules and lists. An Admin sets them up at their first sign-in.", open);
    var kept = rows.filter(function (x) { return !x.gone; });
    gate('<h1>Set up the app</h1><p class="gate-say">The database is empty. This puts in the standard rules, the 8 stages, the 8 checks, the board lists and the lists for pickers. It adds no jobs, no clients and no people. You can change most of it under Settings.</p><form novalidate>' + errBox + '<button class="btn btn-primary gate-go" type="submit" autofocus><span>Set up the app</span></button></form><p class="gate-note"><button class="crumb" type="button" id="gOut">Sign out</button></p>');
    el("gOut").addEventListener("click", function () { signOut(true); });
    onSubmit(function () {
      gBusy(); var have = {}; kept.forEach(function (x) { have[K(x.kind, x.id)] = 1; });
      var ops = [["settings", "main", STD.settings], ["template", "main", STD.template], ["lists", "main", { v: STD.lists }]].concat(Object.keys(STD.options).map(function (k) { return ["options", k, { v: STD.options[k] }]; })).filter(function (x) { return !have[K(x[0], x[1])]; }).map(function (x, i) { var set = copy(x[2]); if (x[0] === "settings") delete set.backupAt; return { kind: x[0], id: x[1], job: "", ord: i, ver: 0, set: set }; });
      rpc("push", { ops: ops, via: "app" }).then(function (r) { if (!r || (!r.ok && !r.conflicts)) throw new Error("refused"); return open(); }).catch(function (e) { gErr(offline(e) ? plain(e) : "The set-up was not saved. Try again."); });
    });
  }
  /* Am I still allowed in, and did what I may see change. If it did, nothing of the old page stays on the screen, whatever is open or being typed */
  function checkMe() {
    var my = epoch; return rpc("me").then(function (m) { if (my !== epoch || !started) return; m = Array.isArray(m) ? m[0] : m; if (m && who && m.person === who.person && m.role === who.role && !!m.money === !!who.money) { meOk = true; fresh(); return; } return cover(!!who.money && !(m && m.money)); })
      .catch(function (e) { if (my !== epoch || offline(e)) return; if (!/not_allowed/.test(e.message || "") && !denied(e)) return; return sb.auth.getSession().then(function (r) { var on = !!(r.data && r.data.session); return leave(on ? "" : "You were signed out. Sign in again.", false, false, on); }); });
  }
  /* The page is covered and loads again. What was not saved goes on the device first, only the parts this person changed, and so does what they were typing */
  var aside = [], typed0 = { of: null, m: new Map() };
  document.addEventListener("input", function (e) {
    var i = e.target; if (!started || !dlg.open || !dlg.contains(i) || i.dataset.ctx || !(i.tagName === "TEXTAREA" || (i.tagName === "INPUT" && /^(text|search|number|email|tel|url|date)?$/.test(i.getAttribute("type") || "")))) return;
    var h = dlg.querySelector("h3,h2,.dlg-h") || dlg, of = h.textContent.slice(0, 80), l = (i.labels && i.labels[0] && i.labels[0].textContent) || i.getAttribute("aria-label") || i.placeholder || ""; if (typed0.of !== of) typed0 = { of: of, m: new Map() }; typed0.m.set(i.id || l || i, { l: l.replace(/\s+/g, " ").trim(), v: i.value });
  }, true);
  function typing1() { return dlg.open && formOpen() && !cardDirty().length ? Array.from(typed0.m.values()).filter(function (x) { return String(x.v).trim(); }) : []; }
  /* shut: client prices are closed to this person from now on, so what is shown to copy goes without its numbers */
  function cover(shut) {
    if (!started) return; scan(); aside = typing1(); var kept = keep(true), left = aside.map(function (x) { return (x.l ? x.l + ": " : "") + x.v; }).concat(cardDirty().map(function (k) { return state.cv.txt[k]; })), again = function () { location.reload(); };
    if (state.noteD && state.noteD.t) left.push(state.noteD.t); if (shut) left = left.map(function (x) { return x.replace(/\d(?:[\d.,]*\d)?/g, "(hidden)"); }); stop(); aside = []; gWait("What you may see was changed. One moment");
    return kept.then(function (ok) {
      if (ok || !left.length) return again();
      gate('<h1>What you may see was changed</h1><p class="gate-say">This device could not keep what you were typing. Copy it, then go on.</p><p class="gate-say">' + esc(left.join(" / ")) + '</p><button class="btn btn-primary gate-go" type="button" id="gOn"><span>Go on</span></button>'); el("gOn").addEventListener("click", again);
    });
  }
  var chan = null;
  function listen() {
    if (chan) { sb.removeChannel(chan); chan = null; }
    chan = sb.channel("eventive-changes").on("postgres_changes", { event: "INSERT", schema: "eventive", table: "ping" }, function () { pullSoon(); });
    chan.subscribe(function (st) { if (st === "SUBSCRIBED") pullSoon(0); });
  }
  function stop() {
    started = false; epoch++; sending = false; older = 0; uid = ""; done1 = []; touched = 0; clearTimeout(retryT); clearTimeout(soonT); clearTimeout(pullT); if (chan) { sb.removeChannel(chan); chan = null; } says = []; if (notice) { notice.remove(); notice = null; } diskSay = null; noDisk = false; anew = false; typed0 = { of: null, m: new Map() };
    uploads.forEach(function (u) { var x = u.x; u.x = null; u.run = 0; u.state = "out"; if (x) try { x.abort(); } catch (e) { } }); uploads = []; fileKeys = new WeakMap(); upIds = {}; links = {}; offs = {}; held = trigger = agreed = null; said = []; if (trayEl) { trayEl.remove(); trayEl = null; }
    urls.forEach(function (u) { URL.revokeObjectURL(u); }); urls = []; drafts0 = []; draftSay = {}; if (dlg.open) dlg.close(); el("dlgBody").innerHTML = "";
    siDraft = sigDraft = jobDraft = itemDraft = quoteDraft = supDraft = tmDraft = datesDraft = ciDraft = rcDraft = lostDraft = lostForm = lostKeep = null; state.cv = state.noteD = state.addBox = state.edn = null;
    D = {}; S.clear(); W.clear(); O.clear(); GONE.clear(); SENT.clear(); FLY = null; waiting = []; undoStack.length = 0; el("saveMark").hidden = true; tellMac();
  }
  /* Out, for whatever reason: everything is cleared and the page starts afresh, so the next person finds nothing. What was not sent stays on this device for
     the person it belongs to, except when they chose to lose it */
  function leave(msg, out, lose, thin) {
    var kept = started ? lose ? forget() : keep(thin) : line2; stop(); gWait(out ? "Signing out" : "One moment"); try { if (msg) sessionStorage.setItem("eventive-say", msg); } catch (e) { }
    var end = function () { location.reload(); }; return kept.then(function () { return out ? sb.auth.signOut({ scope: "local" }) : null; }).then(end, end);
  }
  function signOut(quiet, msg) {
    var lose = !quiet && (unsaved() || drafts0.length > 0); if (lose && !ask0("Some of your work is not saved yet. Sign out and lose it?")) return;
    return leave(msg || "", true, !quiet);
  }

  /* ---------- My profile: the password ---------- */
  var profile0 = profileDlg;
  profileDlg = function () {
    profile0(); var foot = dlg.querySelector(".form-foot"); if (!foot) return;
    if (!isAdmin()) { dlg.querySelectorAll('.form .inp').forEach(function (i) { i.setAttribute(i.tagName === "SELECT" ? "disabled" : "readonly", ""); }); var sv = foot.querySelector("[data-formsave]"); if (sv) sv.remove(); formSave = null; var c = foot.querySelector("[data-close]"); if (c) c.textContent = "Close"; el("formErr").insertAdjacentHTML("beforebegin", '<p class="small lv-ro">An Admin changes these under Settings, People.</p>'); }
    foot.insertAdjacentHTML("afterbegin", '<button class="btn lv-pw" type="button" data-lvpw="1"><i class=i-lock></i>Change password</button>');
  };
  function passForm() {
    formDlg("Change password", "At least 10 characters. You stay signed in on this device.", [{ k: "p1", label: "New password", type: "password", req: true }, { k: "p2", label: "The same again", type: "password", req: true }], "Change password", function (v) {
      if (v.p1.length < 10) return "Use at least 10 characters."; if (v.p1 !== v.p2) return "The 2 passwords are not the same.";
      var b = dlg.querySelector("[data-formsave]"); if (b.disabled) return ""; b.disabled = true;
      /* the answer belongs to this form and this sign-in: another form that is open by then is left alone */
      var my = epoch, here = function () { return my === epoch && dlg.open && b.isConnected; }, no = function (t) { if (here()) { b.disabled = false; err(t); } else if (my === epoch) tell("bad", "The password was not changed.", t); };
      sb.auth.updateUser({ password: v.p1 }).then(function (r) { if (r.error) throw r.error; if (my !== epoch) return; if (here()) closeDlg(); toast("Password changed.", true); }).catch(function (e) { var c = e.code || ""; no(offline(e) ? plain(e) : c === "same_password" ? "That is the password you have now. Pick a new one." : c === "weak_password" ? "That password is too easy to guess. Use a longer one." : /reauth/.test(c) ? "Sign out and in again, then change it." : "The password was not changed. Try again in a minute."); });
    });
    el("f_p1").autocomplete = el("f_p2").autocomplete = "new-password"; backTo(profileDlg);
  }

  /* ---------- starting ---------- */
  tabId = newId("t"); if (navigator.locks) navigator.locks.request("eventive-" + tabId, function () { return new Promise(function () { }); }).catch(function () { });
  document.addEventListener("change", function (e) { var i = e.target; if (i && i.type === "file" && i.files && i.files[0] && i.files[0].size > MAX_FILE) { err(i.files[0].name + " is not taken. " + BIG); i.value = ""; e.stopImmediatePropagation(); } }, true);
  var typeT = 0; ["input", "change"].forEach(function (n) { document.addEventListener(n, function (e) { if (!started) return; if (dlg.open && dlg.contains(e.target)) { var d = draftNow(); if (d) typedIn.add(d); } clearTimeout(typeT); typeT = setTimeout(keep, 250); }); });
  /* a form that was closed and is brought back still holds unsaved work */
  document.addEventListener("click", function (e) { if (e.target.closest && e.target.closest("#draftBtn,[data-keepback]")) setTimeout(function () { var d = dlg.open && draftNow(); if (d) typedIn.add(d); }, 0); });
  new MutationObserver(strays).observe(el("dlgBody"), { childList: true });
  document.addEventListener("click", function (e) { if (e.target.closest && e.target.closest("[data-lvpw]")) passForm(); });
  document.addEventListener("pointerdown", function () { pressed = true; touched = Date.now(); }, true);
  ["input", "keydown"].forEach(function (n) { document.addEventListener(n, function () { touched = Date.now(); }, true); });
  document.addEventListener("change", function (e) { if (e.target.tagName === "SELECT") touched = 0; }, true);
  ["pointerup", "pointercancel", "dragend"].forEach(function (n) { document.addEventListener(n, function () { setTimeout(function () { pressed = false; drain(); }, 0); }, true); });
  ["click", "change", "drop", "keyup", "focusout"].forEach(function (n) { document.addEventListener(n, function () { if (started) { soon(); setTimeout(idle, 0); } }); });
  dlg.addEventListener("close", function () { typed0 = { of: null, m: new Map() }; if (notice && notice.parentNode === dlg) document.body.appendChild(notice); if (trayEl) { document.body.appendChild(trayEl); } strays(); setTimeout(idle, 0); });
  new MutationObserver(function () { if (dlg.open) { if (notice && notice.parentNode !== dlg) dlg.appendChild(notice); if (trayEl && trayEl.parentNode !== dlg) dlg.appendChild(trayEl); } }).observe(dlg, { attributes: true, attributeFilter: ["open"] });
  function idle() { if (!started || busy()) return; if (waiting.length) drain(); else if (later) redraw(); later = false; }
  setInterval(function () { if (!started) return; if (scan()) send(); else if (!sending && !stuck && (diff().length || asking())) send(); if (Object.keys(links).length || Object.keys(offs).length) linkUp(); idle(); if (anew) { if (meOk) fresh(); else if (!sending) checkMe(); } keep(); }, 1000);
  setInterval(function () { if (started && !document.hidden) pullSoon(0); }, 60000);
  window.addEventListener("focus", function () { pullSoon(0); });
  document.addEventListener("visibilitychange", function () { if (!started) return; if (document.hidden) { scan(); send(); } else pullSoon(0); });
  window.addEventListener("online", function () { down = false; stuck = ""; tries = 0; if (started) { send(); pullSoon(0); paint(); } });
  window.addEventListener("offline", function () { paint(); });
  window.addEventListener("pagehide", function () { if (started) { scan(); send(); } });
  function narrow() { /* this page may talk to this 1 database only */ var u; try { u = new URL(cfg.url); } catch (e) { return; } var m = document.createElement("meta"); m.httpEquiv = "Content-Security-Policy"; m.content = "connect-src " + u.origin + " " + u.origin.replace(/^http/, "ws"); document.head.appendChild(m); }
  function begin0() {
    var say0 = ""; try { say0 = sessionStorage.getItem("eventive-say") || ""; sessionStorage.removeItem("eventive-say"); } catch (e) { }
    tellMac();
    if (!cfg.url || !cfg.key) { gate('<h1>Not connected yet</h1><p class="gate-say">The address of the database is not filled in. It goes in config.js.</p>'); return; }
    if (!window.supabase) { gate('<h1>The app did not load fully</h1><p class="gate-say">Load the page again.</p>'); return; }
    narrow(); sb = window.supabase.createClient(cfg.url, cfg.key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: "eventive-sign-in-" + REF } });
    /* signed out, or another person signed in, in another tab */
    sb.auth.onAuthStateChange(function (ev, ses) { var out = ev === "SIGNED_OUT"; if (started && (out || (ses && ses.user && uid && ses.user.id !== uid))) setTimeout(function () { if (started) leave(out ? "You were signed out. Sign in again." : ""); }, 0); });
    sb.auth.getSession().then(function (r) { if (!r.data || !r.data.session) return signInPage(r.error && offline(r.error) ? plain(r.error) : say0); return sb.auth.mfa.getAuthenticatorAssuranceLevel().then(function (a) { return a.data && a.data.currentLevel === "aal2" ? open() : second(); }); })
      .catch(function (e) { problem(offline(e) ? "No internet" : "The app did not open", plain(e), function () { location.reload(); }); });
  }
  setTimeout(begin0, 0);

  return { newId: newId, /* the texts on this page came without the amounts that the person on the screen may not see */ hid: function () { return !!who && !who.money && who.person === state.who; }, mark: mark, scan: scan, takeBack: takeBack,
    /* is this record on the screen exactly as the database has it */
    stands: function (kind, id) { var s = S.get(K(kind, id)), r = find(kind, id); return !!(s && s.ver && r) && !changed(s.s, texts(kind, r)).length; },
    /* the record as the database has it, and which version. Never the working copy */
    kept: function (kind, id) { var s = S.get(K(kind, id)); return s ? { ver: s.ver, job: s.job, ord: s.ord, data: un1(s.s) } : null; }, waits: function () { return waiting.length > 0 || anew; },
    /* asks the database for what is new. True when it answered and all of it is taken in */
    sync: function () { return queue(function () { var my = epoch; return pull().then(function (ok) { return my === epoch && ok === true && !waiting.length && !anew; }); }); }, known: known, unsaved: unsaved, leftOver: leftOver, signOut: signOut, openFile: openFile, fileName: fileName, rekind: rekind, moneyKind: moneyKind, rpc: rpc,
    /* for the tests */
    _: { files: function () { return uploads.map(function (u) { return { path: u.path, state: u.state }; }); }, ref: REF, state: function () { return { cursor: cursor, sending: sending, open: started ? diff() : [], asking: started && asking(), says: says.map(function (n) { return n.title + " " + n.html; }), stuck: stuck, lastErr: lastErr, waiting: waiting.length, older: older, busy: started && busy(), started: started }; }, merge: merge, S: S, W: W, O: O, kept: function () { scan(); return keep(); }, pull: function () { return queue(pull); }, places: places, me: function () { return who; } } };
})();
