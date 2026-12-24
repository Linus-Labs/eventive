/* The approval box. Spock, the AI user, cannot change protected things: client prices, supplier picks, a client's yes, papers,
   payments, deletes. The database keeps such a request aside (doors wait_list and wait_decide, see SPEC.md, AI) until a person decides.
   This file shows what waits, in plain words, to the people who may decide: an Admin, or the lead of the job who sees client prices.
   It holds no sum and no rule of its own: who may decide, and whether the record moved, is settled by the database. */
var WAITING = (function () {
  "use strict";
  var list = [], past = {}, clash = {}, saving = 0, said = null, on = false, who = "", drawn = "", loading = null;
  /* turn: the number of the newest question for the list; an older answer is dropped. fresh: the comparison stands on the newest saved values. unsure: decisions whose answer never came */
  var turn = 0, fresh = false, asking = null, unsure = {};

  function el(id) { return document.getElementById(id); }
  function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function isObj(x) { return !!x && typeof x === "object" && !Array.isArray(x); }
  function blank(x) { return x === undefined || x === null || x === "" || x === false || (Array.isArray(x) && !x.length) || (isObj(x) && !Object.keys(x).length); }
  function same(a, b) {
    if (a === b || (a === undefined && b === null) || (a === null && b === undefined)) return true; if (!a || !b || typeof a !== "object" || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b)) return false;
    var ks = Object.keys(Object.assign({}, a, b)); return ks.every(function (k) { return same(a[k], b[k]); });
  }

  /* the version of a record as this page last heard it from the database; 0 = not there */
  function verOf(kind, id) { var s = LIVE._.S.get(kind + "|" + id); return s ? s.ver : 0; }

  /* ---------- the record a request is about ---------- */
  /* as the database has it, never what is on the screen and not saved yet: the version and the values come from the same place */
  function saved(kind, id) { var k = LIVE.kept(kind, id); return k && k.ver ? k : null; }
  function rec(kind, id) {
    var one = function (a) { return (a || []).filter(function (x) { return x.id === id; })[0]; }, hit;
    if (kind === "settings" || kind === "template") return D[kind];
    if (kind === "lists") return { v: D.lists }; if (kind === "options") return D.options[id] ? { v: D.options[id] } : undefined;
    if (["people", "clients", "jobs", "suppliers"].indexOf(kind) >= 0) return own(D[kind], id) ? D[kind][id] : undefined;
    if (["papers", "cinvoices"].indexOf(kind) >= 0) { Object.keys(D.clientMoney).forEach(function (k) { hit = hit || one(D.clientMoney[k][kind === "papers" ? "signed" : "invoices"]); }); return hit; }
    if (["files", "notes", "copies"].indexOf(kind) >= 0) { Object.keys(D[kind]).forEach(function (k) { hit = hit || one(D[kind][k]); }); return hit; }
    return one(D[kind]);
  }
  function jobOf(o) {
    var h = saved(o.kind, o.id), r = h ? h.data : null, s = o.set || {}, k = "";
    if (o.kind === "jobs") return o.id;
    if (r && r.job !== undefined) k = r.job; else if (h && h.job) k = h.job; else if (s.job !== undefined) k = s.job; else k = o.job || "";
    return k;
  }
  function nameOf(kind, r) {
    if (!r) return ""; var sup = function () { return r.sup && D.suppliers[r.sup] ? D.suppliers[r.sup].name : r.supText || ""; };
    if (kind === "cards") return cardHead({ title: r.title || "" }); if (kind === "items") return r.n || ""; if (kind === "jobs") return r.name || r.short || "";
    if (kind === "supInv") return [sup(), r.no].filter(Boolean).join(", "); if (kind === "quotes") return [sup(), r.ref].filter(Boolean).join(", ");
    if (kind === "papers" || kind === "cinvoices" || kind === "copies") return [r.no, r.what].filter(Boolean).join(", ");
    return { settings: "The rules", template: "The job standard", lists: "The board lists" }[kind] || r.full || r.name || r.label || r.t || "";
  }

  /* ---------- words ---------- */
  var KIND = { settings: "settings", template: "job standard", options: "list in Settings", lists: "board lists", people: "person", clients: "client", jobs: "job", suppliers: "supplier", pastJobs: "past job", quotes: "supplier quote", items: "item", cards: "card", supInv: "supplier invoice", papers: "signed paper", cinvoices: "client invoice", copies: "copy of a paper", files: "file", notes: "note" };
  var OPTION = { categories: "Categories", units: "Units", currencies: "Currencies", kinds: "Kinds of work", eventKinds: "Kinds of event", fileKinds: "Kinds of file", groups: "Groups" };
  var WORD = {
    price: "Client price", unitPrice: "Client price of 1", markup: "Mark-up", svc: "Service charge", basis: "How the price is set", priceAuto: "Price follows our cost until the yes", follow: "Price keeps following our cost", nc: "Not charged to the client", pp: "Plus plus", optPick: "Option the client picked", opts: "Options",
    pick: "Picked supplier", yes: "Client\u2019s yes", approved: "What the client approved", st: "Where it is", prevSt: "Where it was before", booked: "Booking", preYes: "Yes before it was dropped", why: "Reason",
    n: "Name", name: "Name", short: "Short name", full: "Full name", mkRule: "Mark-up rule", pctOf: "Percentage of", direct: "The client pays the supplier direct", guestsOf: "Quantity follows", opt: "Optional", ck: "Kind of change", gmin: "Guaranteed by the venue", title: "Title", desc: "Description", sec: "Section", cat: "Category", qty: "Quantity in words", qn: "Quantity", unit: "Unit", times: "Times", tw: "Times what", ov: "Our cost, set by hand", costs: "Supplier prices", extras: "Extra costs", est: "Cost is an estimate", recheck: "What is not final", needBy: "Needed on", orderBy: "Order by", own: "Our own fee", g: "Belongs to", paper: "Signed paper", vo: "Variation order", voOut: "Variation order sent", prov: "Draws from", of: "Is about", card: "Task", payCard: "Payment task", proofSent: "Proof sent", proofOk: "Proof approved", job: "Job", hist: "Change log", log: "Change log",
    stage: "Stage", stages: "Stages", checks: "Checks", stageLog: "Stage log", closed: "Closed", archived: "Archived", won: "Date won", lead: "Lead", team: "Team", dates: "Event dates", client: "Client", contact: "Client contact", contacts: "Contacts", guests: "Guests", cur: "Currency", priceCur: "Quotation currency", rate: "Exchange rate", rateDate: "Rate taken on", gstRate: "GST", terms: "Terms", colour: "Colour", seen: "Warnings marked seen", ruleOff: "Warnings switched off",
    no: "Number", what: "What it is", date: "Date", due: "Due", amt: "Amount", net: "Amount before GST", gst: "GST", total: "Total", lines: "Lines", file: "File", files: "Files", kind: "Kind", sent: "Sent on", po: "Client PO number", billTo: "Bill to", planned: "Planned only", deposit: "Deposit invoice", term: "Payment term", rec: "Money received", bf: "Brought forward", cancelled: "Cancelled", reason: "Reason", pays: "Payments", charge: "Bank charge", ref: "Reference", note: "Note", rest: "The rest is", last: "Last invoice", sup: "Supplier", supText: "Supplier name", supGone: "Deleted supplier",
    role: "Role", money: "Sees client prices and margin", left: "Left on", email: "Email", mobile: "Mobile", phone: "Phone", opens: "Start screen", owner: "Owner", members: "Members", steps: "Steps", comments: "Comments", list: "List", asked: "Asked by", done: "Done", doneAt: "Done on", doneBy: "Done by", who: "By", by: "By", at: "At", how: "How", item: "Item", t: "Text", d: "What it is", w: "What it is", label: "Name", path: "Place", url: "Link", removed: "Removed", deleted: "Deleted", off: "Switched off", auto: "Ticks by itself", exception: "Why before the deposit", valid: "Good until", covers: "For the date", prices: "GST on the paper", min: "Minimum order", start: "First day", end: "Last day", city: "City", venue: "Venue", pct: "Share", days: "Days", type: "Kind", v: "The list", rule: "Due by rule", markupHotel: "Mark-up on hotel lines", markupChange: "Mark-up after signing", marginWarn: "Warn when a margin is under", noFrom: "Last quotation number", noFromVo: "Last variation order number", companyName: "Company name", homeCur: "Home currency", svcRate: "Service charge", priceRoundTo: "Prices round to", quoteWarnDays: "Days before a quote runs out", payWarnDays: "Days before a supplier invoice is due", orderWarnDays: "Days before an order-by date", nearEventDays: "Days before the event", proofHours: "Hours for a proof", invoiceDueDays: "Invoice payment terms in days", itemKind: "Kind of work for an item", tags: "Tags", cats: "Categories", legal: "Legal name"
  };
  var ONE = { opts: "Option", costs: "Supplier price", extras: "Extra cost", stages: "Stage", checks: "Check", dates: "Event date", terms: "Term", lines: "Line", rec: "Money received", bf: "Brought forward", pays: "Payment", contacts: "Contact", steps: "Step", comments: "Comment", files: "File", hist: "Change log", log: "Change log", stageLog: "Stage log", v: "Entry", baseLists: "Board list", starters: "First card" };
  function word(k, v) { return k === "cur" && typeof v === "number" ? "What the client paid" : k === "full" && typeof v === "number" ? "Full price to show" : own(WORD, k) ? WORD[k] : cap(String(k).replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").toLowerCase()); }

  /* 1 value in words. x = {kind, job, r: the record as it would be, par: the object the value sits in} */
  var PCT = { markupHotel: 1, markupChange: 1, marginWarn: 1, markup: 1, gstRate: 1, svcRate: 1, svc: 1, pct: 1 }, MONEY = { price: 1, unitPrice: 1, amt: 1, net: 1, gst: 1, total: 1, ov: 1, charge: 1, full: 1 }, PEOPLE = { owner: 1, lead: 1, by: 1, who: 1, doneBy: 1, members: 1, team: 1 };
  /* The box reads and works out everything with the jobs and the rules as the database has them: a change of a currency, a rate or a rule that is not saved yet does not count here */
  function asSaved(f) {
    var j = D.jobs, s = D.settings, h = saved("settings", "main"); try { D.jobs = Object.assign({}, j); Object.keys(j).forEach(function (k) { var x = saved("jobs", k); if (x) D.jobs[k] = x.data; }); if (h) D.settings = h.data; return f(); } finally { D.jobs = j; D.settings = s; }
  }
  function cash(v, k, x) {
    var par = x.par || {}; if (x.kind === "cinvoices" && x.at === "rec") return curTxt(v, HC()); /* what landed in our bank and the bank's charge are in our own currency; cur is what the client paid, in the currency of the invoice */
    var cur = par.cur || (x.kind === "cinvoices" || x.kind === "supInv" || x.kind === "quotes" ? x.r.cur : x.kind === "jobs" ? x.r.priceCur === "home" ? HC() : x.r.cur || HC() : "");
    if (cur) return curTxt(v, cur); if (x.kind === "items" && (k === "ov" || x.at === "extras" || x.at === "costs")) return money(v);
    return x.job && J(x.job) && x.kind !== "supInv" && x.kind !== "quotes" ? cp(v, x.job) : money(v);
  }
  function txt(k, v, x) {
    var r = x.r || {}, h;
    if (k === "nc" || k === "money" || typeof v === "boolean") return v ? "Yes" : "No";
    if (v === undefined || v === null || v === "") return k === "price" ? "no price" : "nothing";
    if (k === "pctOf" && Array.isArray(v)) return v.map(function (id) { h = itemById(id); return h ? h.n : "an item that is not there"; }).join(", ") || "nothing";
    if (Array.isArray(v)) return v.length ? v.map(function (y) { return isObj(y) ? phrase(y, k, x) : txt(k, y, x); }).join(isObj(v[0]) ? "; " : ", ") : "nothing";
    if (isObj(v)) return phrase(v, k, x);
    if (typeof v === "number") {
      if (k === "cur") return curTxt(v, r.cur || HC());
      if (PCT[k]) return v + "%"; if (k === "stage" && x.kind === "jobs") { h = (r.stages || (J(x.job) || {}).stages || [])[v]; return h ? h.t : String(v + 1); }
      if (own(MONEY, k)) return cash(v, k, x); return k === "rate" ? String(v) : v.toLocaleString("en-SG", { maximumFractionDigits: 6 });
    }
    v = String(v);
    if (k === "st" || k === "prevSt") return ST[v] || v; if (PEOPLE[k]) return D.people[v] ? PL(v) : cap(v);
    if (k === "pick") { h = (r.costs || []).filter(function (c) { return c.id === v; })[0]; return h ? supName(h) + (h.w ? ", " + h.w : "") + ", " + (typeof h.price === "number" ? cash(h.price, "price", { par: h }) + (h.unit && h.unit !== "lot" ? " each " + h.unit : "") : "no price") : "a supplier that is not on the item"; }
    if (k === "optPick") { h = (r.opts || []).filter(function (c) { return c.id === v; })[0]; return h ? h.w || h.t || h.n || "Option" : "an option that is not on the item"; }
    if (k === "sup") return D.suppliers[v] ? D.suppliers[v].name : "a supplier that is not in the app"; if (k === "client") return D.clients[v] ? D.clients[v].name : v; if (k === "job") return J(v) ? J(v).short : v;
    if (k === "card" || k === "payCard") { h = cardById(v); return h ? cardHead(h) : "a card that is not there"; } if (k === "item" || k === "of" && x.kind === "items") { h = itemById(v); return h ? h.n : "an item that is not there"; }
    if (k === "of" && x.kind === "cinvoices") { h = ivById(x.job, v); return h ? h.no || h.what : v; }
    if (k === "paper") { h = paperOf(x.job, v); return h ? h.no : v; } if (k === "prov") return provName(x.job, v); if (k === "term") { h = termById(x.job, v); return h ? h.t || h.name || termWords(h) : v; }
    if (k === "g") return { signed: "The signed quotation", change: "The changes" }[v] || v; if (k === "basis") return { price: "1 price for all of it", unit: "Price of 1, times the quantity", markup: "Our cost plus mark-up" }[v] || v;
    if (k === "mkRule") return MKR[v] || v; if (k === "guestsOf") return cap(guestWord(x.job, v)); if (k === "ck") return { more: "More or fewer of a signed line", remove: "Removes a signed line", swapout: "Swap, takes a signed line off", swapin: "Swap, replaces a signed line", instead: "Instead of another line" }[v] || v;
    if (k === "role" && x.kind === "people") return ROLES[v] || v; if (k === "opens") return VIEWS[v] || v; if (k === "priceCur" && v === "home") return HC();
    if (k === "prices") return { before: "before GST", "with": "with GST", pp: "plus plus", nett: "nett", unknown: "not stated" }[v] || v;
    if (/^\d{4}-\d\d-\d\d$/.test(v)) return dLong(v); if (/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(v)) return dtShort(v);
    return v;
  }
  /* a whole object in 1 line: every part of it that holds something */
  function phrase(o, k, x) {
    var y = Object.assign({}, x, { par: o, at: k }), first = ["how", "t", "n", "d", "w", "name", "label", "no", "date"].filter(function (f) { return !blank(o[f]) && typeof o[f] !== "object"; })[0], out = [];
    if (first) out.push(txt(first, o[first], y));
    Object.keys(o).forEach(function (f) { if (f === first || f === "id" || f === "_h" || blank(o[f])) return; if (o[f] === true) out.push(word(f).toLowerCase()); else out.push(word(f, o[f]).toLowerCase() + " " + txt(f, o[f], y)); });
    return out.join(", ") || "nothing";
  }

  /* ---------- what a request changes, part by part ---------- */
  /* these read best as 1 line */
  var WHOLE = { yes: 1, preYes: 1, booked: 1, approved: 1, deleted: 1, removed: 1, cancelled: 1, closed: 1, given: 1, voOut: 1, off: 1, rule: 1, known: 1, src: 1, resolved: 1 };
  function key(x, i, all) { var k = x.id || x.t || x.n || x.d || x.name || x.no || x.date || "#" + i; return x.id ? k : k + "|" + all.slice(0, i).filter(function (y) { return (y.t || y.n || y.d || y.name || y.no || y.date) === (x.t || x.n || x.d || x.name || x.no || x.date); }).length; }
  function at(v, path) { path.forEach(function (p) { v = v === undefined || v === null ? undefined : p.e !== undefined ? (Array.isArray(v) ? v.filter(function (x, i) { return isObj(x) && key(x, i, v) === p.e; })[0] : undefined) : v[p.k]; }); return v; }
  function entry(k, x) { var t = [x.t, x.n, x.d, x.w, x.name, x.label, x.no, x.ref].filter(function (z) { return typeof z === "string" && z; })[0] || (x.date ? dShort(x.date) : ""); return (ONE[k] || word(k)) + (t ? ": " + (t.length > 70 ? t.slice(0, 68) + "\u2026" : t) : ""); }
  function diff(a, b, path, label, k, out) {
    if (same(a, b)) return out;
    var leaf = function () { out.push({ path: path, label: label, k: k, old: a, now: b }); return out; };
    if (WHOLE[k] || !(a && typeof a === "object" || b && typeof b === "object")) return leaf();
    if (Array.isArray(a || b)) {
      var A = Array.isArray(a) ? a : [], B = Array.isArray(b) ? b : []; if (!A.concat(B).every(isObj)) return leaf();
      var ka = A.map(function (x, i) { return key(x, i, A); }), kb = B.map(function (x, i) { return key(x, i, B); }), n0 = out.length;
      A.forEach(function (x, i) { var j = kb.indexOf(ka[i]), p = path.concat({ e: ka[i] }), l = entry(k, x); if (j < 0) out.push({ path: p, label: l, k: k, old: x, now: undefined, gone: true, par: x }); else diff(x, B[j], p, l, "", out); });
      B.forEach(function (x, i) { if (ka.indexOf(kb[i]) < 0) out.push({ path: path.concat({ e: kb[i] }), label: entry(k, x), k: k, old: undefined, now: x, added: true, par: x }); });
      if (out.length === n0) out.push({ path: path, label: label, k: k, old: "", now: "", order: true });
      return out;
    }
    var O = isObj(a) ? a : {}, N = isObj(b) ? b : {};
    Object.keys(Object.assign({}, O, N)).sort(function (x, y) { return rank(x) - rank(y); }).forEach(function (f) { if (f === "id" || f === "_h") return; var n = out.length, wd = word(f, typeof N[f] === "number" ? N[f] : O[f]); diff(O[f], N[f], path.concat({ k: f }), (label ? label + ", " : "") + (label ? wd.charAt(0).toLowerCase() + wd.slice(1) : wd), f, out); for (; n < out.length; n++) if (!out[n].par) out[n].par = N === b ? N : O; });
    return out;
  }
  var FIRST = ["done", "price", "unitPrice", "markup", "basis", "pick", "yes", "st", "booked", "stage", "total", "net", "amt", "no", "what", "date", "due", "n", "name"];
  function rank(k) { var i = FIRST.indexOf(k); return i < 0 ? 99 : i; }
  /* the state of 1 record in a request against what the database holds now */
  function look(o, w) {
    var h0 = saved(o.kind, o.id), r = h0 ? h0.data : undefined, ver = h0 ? h0.ver : 0, v = { op: o, r: r, job: jobOf(o), isNew: !o.del && !o.undel && !o.ver, rows: [], also: [], moved: "" };
    if (o.undel) { if (ver) v.moved = "back"; return v; }
    if (o.ver && !ver) v.moved = "gone"; else if (v.isNew && ver) v.moved = "taken"; else if (o.ver && ver > o.ver) v.moved = "changed"; else if (clash[w.id]) v.moved = o.ver ? "changed" : "";
    var was = Object.assign({}, r || {}), h = past[o.kind + "|" + o.id], known = !!h;
    if (v.moved === "changed" && h) h.filter(function (c) { return c.ver > o.ver; }).sort(function (a, b) { return b.ver - a.ver; }).forEach(function (c) {
      v.last = v.last || c; Object.keys(c.changed || {}).forEach(function (k) { if (k.charAt(0) === "_") return; was[k] = c.changed[k].o; if (was[k] === null) delete was[k]; if (v.also.indexOf(k) < 0) v.also.push(k); });
    });
    v.known = v.moved !== "changed" || known;
    if (o.del) { v.r = r || (v.moved ? null : {}); return v; }
    var goal = Object.assign({}, was, o.set || {}); (o.unset || []).forEach(function (k) { delete goal[k]; }); v.goal = goal; v.was = was;
    Object.keys(o.set || {}).concat(o.unset || []).sort(function (a, b) { return rank(a) - rank(b); }).forEach(function (k) { if (k === "id" || k === "_h" || (v.isNew && k === "job")) return; if (v.isNew && blank(goal[k])) return; diff(v.isNew ? undefined : was[k], goal[k], [{ k: k }], word(k), k, v.rows); });
    v.rows.forEach(function (x) { x.here = at(r || {}, x.path); if (!same(x.here, x.old)) x.other = true; });
    v.also = v.also.filter(function (k) { return !own(o.set || {}, k) && k !== "hist" && k !== "log"; });
    return v;
  }
  /* what kind of decision it is: the headline, and the reason it waits */
  function gist(v) {
    var o = v.op, s = Object.assign({}, o.set || {}); (o.unset || []).forEach(function (k) { s[k] = null; }); var has = function () { return Array.prototype.some.call(arguments, function (k) { return own(s, k) && (v.isNew || v.rows.some(function (x) { return x.path[0].k === k; })); }); }, out = [], yesNow = (v.r || {}).yes;
    if (o.del) return [["Delete this " + KIND[o.kind], "deletes"]]; if (o.undel) return [["Bring back a deleted " + KIND[o.kind], "deletes"]];
    if (o.kind === "items") {
      if (v.isNew) out.push(["Add an item", "client prices"]);
      else {
        if (has("price", "unitPrice", "markup", "svc", "basis", "priceAuto", "follow", "nc", "pp", "opts", "pct", "pctOf", "direct", "full", "mkRule")) out.push(["Change the client price", "client prices"]);
        if (has("pick", "costs")) out.push([has("pick") ? "Pick the supplier" : "Change a supplier price", "supplier picks"]);
        if (has("yes", "approved", "optPick") || (has("st") && !has("booked"))) out.push([(own(s, "yes") ? s.yes : yesNow) ? "Record the client\u2019s yes" : s.st === "dropped" ? "Drop this item" : "Take back the client\u2019s yes", "a client\u2019s yes"]);
        if (has("booked")) out.push([s.booked ? "Book the supplier" : "Undo the booking", "bookings"]);
        if (has("g", "paper", "vo", "prov")) out.push(["Move the item to another paper", "signed papers"]);
      }
    } else if (o.kind === "papers") out.push([(v.isNew ? "Add" : "Change") + " a signed paper", "signed papers"]);
    else if (o.kind === "cinvoices") out.push([v.isNew ? "Add a client invoice" : has("rec") ? "Record client money" : "Change a client invoice", "client money"]);
    else if (o.kind === "supInv") out.push([has("pays") && !v.isNew ? "Record a supplier payment" : (v.isNew ? "Add" : "Change") + " a supplier invoice", "payments"]);
    else if (o.kind === "jobs") { if (has("closed", "archived")) out.push([s.closed || s.archived ? "Close the job" : "Open the job again", "closing a job"]); if (has("stage")) out.push(["Move the job to another stage", "the stage of a job"]); if (has("checks")) out.push(["Change a check of the job", "the checks of a job"]); if (has("won")) out.push(["Change the date won", "a won job"]); if (v.isNew) out = [["Add a job", "new jobs"]]; }
    else if (o.kind === "people") out.push([(v.isNew ? "Add" : "Change") + " a person", "people and what they may see"]);
    else if (["settings", "options", "template", "lists"].indexOf(o.kind) >= 0) out.push(["Change " + { settings: "the rules", template: "the job standard", lists: "the board lists" }[o.kind] || "a list in Settings", "the settings"]);
    if (o.kind === "options") out = [["Change a list in Settings", "the settings"]];
    return out.length ? out : [[(v.isNew ? "Add a " : "Change this ") + KIND[o.kind], ""]];
  }
  /* the database writes "items i40: price". Any other reason is in someone's own words and is shown as it is */
  function reason(w, heads) {
    var auto = String(w.why || "").split("; ").every(function (p) { return /^\w+ [\w-]+: [\w, ]*$/.test(p); }); if (w.why && !auto) return esc(w.why);
    var a = heads.map(function (h) { return h[1]; }).filter(function (x, i, l) { return x && l.indexOf(x) === i; }); return a.length ? "Only a person decides on " + esc(a.length > 1 ? a.slice(0, -1).join(", ") + " and " + a[a.length - 1] : a[0]) + "." : "Only a person decides on this.";
  }

  /* ---------- drawing ---------- */
  function wrap(html, long) { return long ? '<div class="wt-long" tabindex="0">' + html + "</div>" : html; }
  function val(row, v, side) {
    var x = side === "here" ? row.here : side === "old" ? row.old : row.now, r = side === "now" ? v.goal : side === "here" ? v.r || {} : v.was,
      /* each column reads the amount with the currency that stands beside it in that same column */
      c = { kind: v.op.kind, job: v.job, r: r, par: at(r, row.path.slice(0, -1)) || row.par, at: row.path[0].k };
    if (row.order) return side === "now" ? "A new order" : "";
    if (x === undefined && row.gone && side === "now") return '<span class="wt-out">Taken out</span>'; if (blank(x) && x !== false && !(row.k === "price" && x === 0)) return '<span class="wt-none">' + (row.k === "price" ? "no price" : "nothing") + "</span>";
    var t = txt(row.k, x, c); if (side !== "now" || typeof row.old !== "string" || typeof row.now !== "string" || t.length < 40) return wrap(esc(t), t.length > 320);
    /* in a long text only what is new is marked */
    var a = txt(row.k, row.old, c), i = 0, j = 0; if (!row.old.trim()) return wrap(esc(t), t.length > 320); while (i < a.length && i < t.length && a[i] === t[i]) i++; while (j < a.length - i && j < t.length - i && a[a.length - 1 - j] === t[t.length - 1 - j]) j++;
    while (i > 0 && /\S/.test(t[i - 1])) i--; while (j > 0 && /\S/.test(t[t.length - j])) j--; if (t.length - j <= i) return wrap(esc(t), t.length > 320);
    return wrap(esc(t.slice(0, i)) + "<mark>" + esc(t.slice(i, t.length - j)) + "</mark>" + esc(t.slice(t.length - j)), t.length > 320);
  }
  function table(v) {
    var three = v.moved === "changed" && v.known, td = function (cls, lab, html) { return '<td class="' + cls + '" data-l="' + lab + '">' + html + "</td>"; };
    if (!v.rows.length) return v.op.del || v.op.undel ? "" : '<p class="small wt-same">The record already reads like this, so nothing would change.</p>';
    if (v.isNew) return '<table class="wt-t wt-new"><tbody>' + v.rows.map(function (r) { return "<tr><th scope=\"row\">" + esc(r.label) + "</th>" + td("wt-n", "", val(r, v, "now")) + "</tr>"; }).join("") + "</tbody></table>";
    return '<table class="wt-t' + (three ? " wt-3" : "") + '"><thead><tr><th scope="col"><span class="sr">Part</span></th>' + (three ? '<th scope="col">When Spock asked</th>' : "") + '<th scope="col">Now</th><th scope="col">' + esc(asker(v.w)) + " wants</th></tr></thead><tbody>" + v.rows.map(function (r) {
      return "<tr><th scope=\"row\">" + esc(r.label) + "</th>" + (three ? td("wt-o", "When " + esc(asker(v.w)) + " asked", val(r, v, "old")) + td("wt-h" + (r.other ? " wt-diff" : ""), "Now", val(r, v, "here")) : td("wt-o", "Now", val(r, v, "here"))) + td("wt-n", esc(asker(v.w)) + " wants", val(r, v, "now")) + "</tr>";
    }).join("") + "</tbody></table>";
  }
  function asker(w) { return D.people[w.by] ? P(w.by) : cap(w.by || "Spock"); }
  function movedSay(v, w) {
    var c = v.last, by = c ? (D.people[c.by] ? P(c.by) : cap(c.by)) : "", when = c ? stamp(c.at) : "", also = v.also.map(function (k) { return word(k).toLowerCase(); });
    var say = v.moved === "gone" ? "This " + KIND[v.op.kind] + " was deleted since " + asker(w) + " asked." : v.moved === "taken" ? "This is already in the app." : v.moved === "back" ? "This is already back in the app." : "This changed since " + asker(w) + " asked.";
    return '<div class="wt-moved"><i class=i-warn></i><div><b>' + esc(say) + "</b><span>" + (c ? esc(by) + " changed it " + esc(when) + ". " : "") + (also.length ? "Also changed: " + esc(also.join(", ")) + ". " : "") + "It cannot be approved as it is. " + (v.moved === "changed" ? "Turn it down, then make the change yourself or let " + esc(asker(w)) + " ask again." : "Turn it down to clear it.") + "</span></div></div>";
  }
  /* database time, as this screen's clock shows it */
  function stamp(t) { var d = new Date(t); if (isNaN(d)) return ""; var p = function (n) { return (n < 10 ? "0" : "") + n; }, day = iso(d), hm = p(d.getHours()) + ":" + p(d.getMinutes()); return day === TODAY() ? "today at " + hm : dShort(day) + (day.slice(0, 4) !== TODAY().slice(0, 4) ? " " + day.slice(0, 4) : "") + " at " + hm; }
  var CANOPEN = { items: 1, cards: 1, quotes: 1, supInv: 1, jobs: 1, papers: 1, cinvoices: 1 };
  function record(v, w, many) {
    var o = v.op, name = nameOf(o.kind, v.r) || nameOf(o.kind, v.goal) || (v.r ? "" : cap(KIND[o.kind]) + " that is not there any more"), open = v.r && !v.isNew && CANOPEN[o.kind];
    if (o.kind === "options") name = OPTION[o.id] || name;
    if (o.undel && !v.r) name = "A deleted " + KIND[o.kind];
    return '<div class="wt-rec">' + (many ? '<div class="wt-sub">' + esc(gist(v).map(function (g) { return g[0]; }).join(", ")) + "</div>" : "") + '<div class="wt-name">' + (open ? '<button class="wt-open" type="button" data-wtopen="' + esc(o.kind + "|" + o.id) + '" title="Open this ' + KIND[o.kind] + '">' + esc(name) + "<i class=i-right></i></button>" : "<span>" + esc(name) + "</span>") + (v.job && J(v.job) ? jobLabel(v.job) : '<span class="small">' + esc(cap(KIND[o.kind])) + "</span>") + "</div>" +
      (v.moved ? movedSay(v, w) : "") + (o.del && !v.moved ? '<p class="wt-del">' + esc(holds(o.kind, v.r, v.job)) + "</p>" : "") + table(v) + "</div>";
  }
  /* before a delete: what goes with it */
  function holds(kind, r, job) {
    var a = []; if (kind === "items") { var p = linePrice(r), c = lineCost(r); a.push(ST[r.st] || ""); if (typeof p === "number") a.push("client price " + cp(p, r.job)); if (c !== null) a.push("our cost " + money(c)); }
    else if (kind === "papers") a.push("amount " + cp(paperAmt(job, r), job)); else if ((kind === "cinvoices" || kind === "supInv") && typeof r.total === "number") a.push("total " + curTxt(r.total, r.cur || HC())); else if (kind === "cards") a.push(r.steps.length + (r.steps.length === 1 ? " step" : " steps"), r.owner ? "owner " + P(r.owner) : "");
    a = a.filter(Boolean); return "It leaves the app" + (a.length ? " with everything on it: " + a.join(", ") : "") + ". An Admin can bring it back.";
  }
  function box(w) {
    var vs = w.ops.map(function (o) { var v = look(o, w); v.w = w; if (own(unsure, w.id)) v.moved = false; return v; }), many = vs.length > 1, heads = [], moved = vs.some(function (v) { return v.moved; }), del = vs.some(function (v) { return v.op.del; }), busy = saving === w.id || own(unsure, w.id), off = !ready();
    vs.forEach(function (v) { gist(v).forEach(function (g) { if (!heads.some(function (h) { return h[0] === g[0]; })) heads.push(g); }); });
    var title = heads.length > 2 ? vs.length + " changes that belong together" : heads.map(function (h, i) { return i ? h[0].charAt(0).toLowerCase() + h[0].slice(1) : h[0]; }).join(" and ");
    return '<section class="wt-box' + (moved ? " is-moved" : "") + '" data-wt="' + w.id + '" aria-label="' + esc(title) + '"><header class="wt-top">' + face(w.by) + '<div><h3>' + esc(title) + '</h3><p class="small">' + esc(asker(w)) + " asked " + esc(stamp(w.at)) + ". " + reason(w, heads) + "</p></div></header>" +
      vs.map(function (v) { return record(v, w, many); }).join("") +
      '<footer class="wt-foot">' + (many ? '<span class="small">1 decision for all ' + vs.length + " records.</span>" : "") + (off && !moved ? '<span class="small">' + (asking ? "Checking the newest saved values." : "The newest saved values are not here yet. The app keeps trying.") + "</span>" : "") + '<span class="wt-err" role="alert"></span><button class="btn" type="button" data-wtno="' + w.id + '"' + (busy ? " disabled" : "") + '>Turn down</button>' + (moved ? "" : '<button class="btn ' + (del ? "btn-danger" : "btn-primary") + '" type="button" data-wtyes="' + w.id + '"' + (busy || off ? " disabled" : "") + (off ? ' title="Approve opens when the newest saved values are here"' : "") + ">" + (saving === w.id ? "Saving" : del ? "Approve the delete" : "Approve") + "</button>") + "</footer></section>";
  }
  function body() {
    var n = list.length; return (said ? '<div class="wt-said' + (said.bad ? " bad" : "") + '" role="status"><i class=i-' + (said.bad ? "warn" : "check") + "></i><span>" + esc(said.t) + "</span></div>" : "") +
      (n ? list.map(function (w) { try { return asSaved(function () { return box(w); }); } catch (e) { if (window.console) console.warn("waiting: " + (e && e.message)); return '<section class="wt-box" data-wt="' + w.id + '"><header class="wt-top">' + face(w.by) + "<div><h3>A change this screen cannot show in full</h3><p class=\"small\">" + esc(asker(w)) + " asked " + esc(stamp(w.at)) + ". It can be turned down here. Do not approve what you cannot read.</p></div></header><footer class=\"wt-foot\"><button class=\"btn\" type=\"button\" data-wtno=\"" + w.id + "\">Turn down</button></footer></section>"; } }).join("") : '<div class="empty"><i class=i-check></i><b>Nothing waits for you</b><span>When Spock asks for a change only a person may make, it shows here.</span></div>');
  }
  function sub() { return list.length ? "Nothing has changed yet. Each one waits until you decide." : ""; }
  function ready() { return fresh && !LIVE.waits(); }
  /* asks for what was saved last; until that is here nothing can be approved */
  function check() { if (asking) return asking; asking = LIVE.sync().then(function (y) { fresh = y; }, function () { fresh = false; }).then(function () { asking = null; again(); }); return asking; }
  function isOpen() { return dlg.open && !!dlg.querySelector("[data-waitpop]"); }
  function show() {
    said = null; fresh = false; var c = check(); drawn = body(); openDlg(head("Waiting for your yes" + (list.length ? '<span class="cnt wt-n1">' + list.length + "</span>" : ""), sub(), 'data-waithead="1"') + '<div class="wt" data-waitpop="1">' + drawn + "</div>"); load(); return c;
  }
  function again() {
    if (!isOpen()) return; var b = body(), p = dlg.querySelector("[data-waitpop]"); if (b === drawn) return; drawn = b;
    var a = document.activeElement, back = a && p.contains(a) && a.closest("[data-wt]"), y = dlg.scrollTop; p.innerHTML = b;
    var h = dlg.querySelector("[data-waithead]"); if (h) h.outerHTML = head("Waiting for your yes" + (list.length ? '<span class="cnt wt-n1">' + list.length + "</span>" : ""), sub(), 'data-waithead="1"');
    dlg.scrollTop = said ? 0 : y; if (back || a === document.body) { var n = back && p.querySelector('[data-wt="' + back.dataset.wt + '"] .btn:not([disabled])') || dlg; n.focus({ preventScroll: true }); }
  }
  /* the count beside the face, and the row in the menu under it. Neither is there when nothing waits */
  function mark() {
    var n = on ? list.length : 0, me = document.querySelector(".topbar .me"), b = el("waitBtn"), say = n + (n === 1 ? " change waits" : " changes wait") + " for your yes";
    if (!n) { if (b) b.remove(); } else {
      if (!b) { b = document.createElement("button"); b.type = "button"; b.id = "waitBtn"; b.className = "wt-btn"; b.dataset.wtshow = "1"; me.parentNode.insertBefore(b, me); }
      if (b.dataset.n !== String(n)) { b.dataset.n = n; b.innerHTML = "<i class=i-bell></i><b>" + (n > 99 ? "99+" : n) + "</b>"; } b.title = say; b.setAttribute("aria-label", say);
    }
    var m = el("meMenu"), r = m && m.querySelector("[data-wtshow]"), at0 = m && m.querySelector('[data-act="profile"]');
    if (r) r.remove(); if (n && at0) at0.insertAdjacentHTML("beforebegin", '<button class="w1-mi" type="button" data-wtshow="1"><i class=i-bell></i>Waiting for your yes<span class="cnt wt-n1">' + n + "</span></button>");
  }

  /* ---------- the database ---------- */
  function may() { var m = LIVE._.me(); return !!m && !m.is_ai && canMoney(); }
  function load(now) {
    if (!on || (loading && !now)) return loading; var me = who, n = ++turn, mine = function () { return on && me === who && n === turn; };
    loading = LIVE.rpc("wait_list").then(function (r) {
      if (!mine()) return; list = (Array.isArray(r) ? r : []).filter(function (w) { return w.state === "waiting" && Array.isArray(w.ops) && w.ops.length; }).sort(function (a, b) { return a.id - b.id; });
      known(); return older();
    }).then(function () { if (n !== turn) return; loading = null; mark(); again(); }, function () { if (n === turn) loading = null; });
    return loading;
  }
  /* a decision without an answer: the list, asked for afterwards, says what became of it */
  function known() {
    Object.keys(unsure).forEach(function (id) {
      var what = unsure[id], waits = list.some(function (x) { return x.id === +id; }); delete unsure[id];
      said = waits ? { bad: true, t: "The answer did not get through. Nothing was decided on " + what + ". Try again." } : { t: "The answer got lost on the way, but " + what + " no longer waits: it is decided. Open the record to see how it stands." }; if (!waits) LIVE._.pull();
    });
  }
  /* for a record that moved: what it was when the request was made. The history says so */
  function older() {
    var ask = []; list.forEach(function (w) { w.ops.forEach(function (o) { var v = verOf(o.kind, o.id), k = o.kind + "|" + o.id; if (!o.ver || o.undel || !(v > o.ver)) return; if (past[k] && past[k].v === v) return; ask.push(LIVE.rpc("history", { kind: o.kind, id: o.id }).then(function (h) { past[k] = Array.isArray(h) ? h : []; past[k].v = v; }, function () { })); }); });
    return Promise.all(ask);
  }
  var NO = { money_field: "It changes client money, and your sign-in does not see that.", not_allowed: "Your role does not allow this change.", no_job: "Its job is no longer there.", not_found: "The record, or one it points to, is no longer there.", needs_price: "It fixes a client price, and your sign-in does not see that.", hidden_text: "It changes a text with a part that is hidden from you.", hidden_entry: "It takes away something that is hidden from you.", open_file: "A signed paper or an invoice has to be stored apart from other files first.", own_login: "It would end your own sign-in. Another Admin can approve it.",
    in_use: function (f) { return f.count === 1 ? "1 record still belongs to it." : (f.count ? f.count + " records" : "Other records") + " still belong to it."; }, bad_value: "A part of it has a form the database does not take." };
  function decide(id, yes) {
    if (saving || own(unsure, id) || (yes && !ready())) return; var w = list.filter(function (x) { return x.id === id; })[0]; if (!w) return; var names = w.ops.map(function (o) { var v = look(o, w); return nameOf(o.kind, v.r) || nameOf(o.kind, v.goal) || KIND[o.kind]; }), what = names[0] + (names.length > 1 ? " and " + (names.length - 1) + " more" : "");
    saving = id; said = null; again();
    LIVE.rpc("wait_decide", { id: id, ok: yes }).then(function (r) {
      saving = 0; r = r || {};
      if (r.ok) { list = list.filter(function (x) { return x.id !== id; }); delete clash[id]; said = { t: yes ? "Approved and saved: " + what + "." : "Turned down: " + what + ". Nothing changed." }; mark(); again(); LIVE._.pull(); return load(true); }
      if (r.conflicts) { clash[id] = 1; said = { bad: true, t: "Not approved. " + what + " changed since " + asker(w) + " asked." }; again(); return LIVE._.pull().then(function () { return older(); }).then(again); }
      var f = (r.refused || [])[0] || {}; said = { bad: true, t: "Not approved. " + ((typeof NO[f.code] === "function" ? NO[f.code](f) : NO[f.code]) || "The database refused it.") + " It still waits." }; again();
    }).catch(function (e) {
      saving = 0; var m = String(e && e.message || "");
      if (/not_waiting/.test(m)) { list = list.filter(function (x) { return x.id !== id; }); said = { t: "Someone else decided on " + what + " a moment ago." }; }
      else if (/not_allowed/.test(m)) said = { bad: true, t: "Your sign-in may not decide on this one any more." };
      else { unsure[id] = what; said = { bad: true, t: (navigator.onLine === false || /fetch|network|load failed/i.test(m) ? "No internet." : "The database did not answer.") + " It is not known yet if your answer for " + what + " arrived. The app finds out before you decide again." }; }
      mark(); again(); return load(true);
    });
  }

  /* ---------- clicks ---------- */
  function openRec(kind, id) {
    var r = rec(kind, id), k = r && jobOf({ kind: kind, id: id }); if (!r) return;
    if (kind === "items") { itemDlg(id); backTo(show); } else if (kind === "cards") { openDlg(cardDetail(id)); backTo(show); } else if (kind === "quotes") { quoteDlg(id); backTo(show); }
    else if (kind === "supInv") { supInvForm(id, { back: show }); }
    else { closeDlg(); go("job", { job: k }); if (kind !== "jobs") { var b = document.createElement("button"); b.dataset.paper = k + (kind === "papers" ? "|price" : "|money"); b.hidden = true; el("app").appendChild(b); b.click(); b.remove(); } }
  }
  document.addEventListener("click", function (e) {
    var t = e.target.closest && e.target.closest("[data-wtshow],[data-wtyes],[data-wtno],[data-wtopen]"); if (!t) return;
    if (t.dataset.wtshow) { var m = el("meMenu"); if (m) m.hidden = true; el("meBtn").setAttribute("aria-expanded", "false"); show(); }
    else if (t.dataset.wtyes) decide(+t.dataset.wtyes, true); else if (t.dataset.wtno) decide(+t.dataset.wtno, false);
    else { var p = t.dataset.wtopen.split("|"); openRec(p[0], p[1]); }
  });
  /* the page draws the menu again after every change: the count goes back on, and an open box follows the records */
  var menu0 = renderMenu; renderMenu = function () { menu0(); mark(); if (list.length && isOpen()) again(); };

  /* a request does not ring by itself, so the list is asked for at the start, every minute, and when the window comes to the front */
  function tick() {
    var now = el("gate").hidden && !el("app").hidden && !!state.who && may(); if (now && who !== state.who) { on = false; list = []; past = {}; clash = {}; unsure = {}; turn++; loading = null; }
    if (now === on) return; on = now; who = now ? state.who : ""; if (on) load(); else { list = []; mark(); }
  }
  setInterval(tick, 1000); setInterval(function () { if (!on || document.hidden) return; if (Object.keys(unsure).length) load(); if (isOpen() && !ready()) check(); }, 3000); setInterval(function () { if (on && !document.hidden) load(); }, 60000);
  window.addEventListener("focus", function () { if (on) load(); }); document.addEventListener("visibilitychange", function () { if (on && !document.hidden) load(); });
  return { show: show, load: load, list: function () { return list; } };
})();
