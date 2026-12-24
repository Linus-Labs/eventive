"use strict";
/* The screens hold no job data. Everything comes from one data file (in the real app, the database). */
function money(x) { return x === null || x === undefined || isNaN(x) ? "" : Number(x).toLocaleString("en-SG", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
function pct(m, p) { return p ? (m / p * 100).toFixed(1) + "%" : ""; }
function esc(s) { return String(s === null || s === undefined ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
function dShort(iso) { if (!iso) return ""; var d = new Date(iso + "T00:00:00"); return isNaN(d) ? "" : d.toLocaleDateString("en-GB", { day: "numeric", month: "short" }); }
function dLong(iso) { var d = new Date(iso + "T00:00:00"); return d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" }); }
function days(a, b) { if (!a || !b) return null; return Math.round((new Date(b + "T00:00:00") - new Date(a + "T00:00:00")) / 86400000); }
function iso(d) { return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
function addDays(s, n) { var d = new Date(s + "T00:00:00"); d.setDate(d.getDate() + n); return iso(d); }
function num(s) { if (s === null || s === undefined) return null; var x = String(s).replace(/,/g, "").trim(); if (!/^-?(\d+\.?\d*|\.\d+)$/.test(x)) return null; return parseFloat(x); }
/* a count is a number only when the text holds one number and at most a unit word: "12 trips" is 12; "50 or 100" and "5 sofas, 4 tables" are not one number */
function qnum(s) { if (typeof s === "number") return s; var m = String(s === null || s === undefined ? "" : s).replace(/,/g, "").trim().match(/^(\d+(?:\.\d+)?)\s*([^\d]*)$/); return m ? +m[1] : null; }
function splitQty(s) { var t = String(s === null || s === undefined ? "" : s).trim(), m = t.replace(/,/g, "").match(/^(\d+(?:\.\d+)?)\s*([^\d]*)$/); return m ? { qn: +m[1], unit: m[2].trim() } : { qn: null, unit: t }; }
function dtShort(s) { if (!s) return ""; var d = new Date(s.length > 10 ? s : s + "T00:00:00"); return isNaN(d) ? "" : d.toLocaleDateString("en-GB", { day: "numeric", month: "short" }) + (s.length > 10 ? " " + s.slice(11, 16) : ""); }
function sum(a, f) { return a.reduce(function (t, x) { return t + (f(x) || 0); }, 0); }
function r2(x) { return Math.round(x * 100) / 100; }
function ask(msg) { try { return window.confirm(msg); } catch (e) { return true; } }

/* ---------- the data ---------- */
var D = {};
var BLOBS = {}; /* files uploaded in this browser session, so they can be opened; not saved in the data (in the real app they live in file storage) */
/* the standard board lists are found by the role each carries in the data, never by their names */
var DONE = "", ARCH = "archived";
function loadData(obj) {
  D = upgradeData(JSON.parse(JSON.stringify(obj)));
  ["clientMoney", "warnings", "files", "notes", "copies", "suppliers", "clients"].forEach(function (k) { if (!D[k]) D[k] = {}; });
  ["quotes", "pastJobs", "supInv"].forEach(function (k) { if (!D[k]) D[k] = []; });
  Object.keys(D.jobs).forEach(function (k) { var j = D.jobs[k]; ["stageLog", "log", "terms"].forEach(function (f) { if (!Array.isArray(j[f])) j[f] = []; }); if (!j.seen) j.seen = {}; });
  DONE = LR("done"); w4Fill();
  var p = activePeople(), si = D.settings.signIn;
  if (!D.people[state.who] || D.people[state.who].left) state.who = si && D.people[si] && !D.people[si].left ? si : p[0];
  if (!D.jobs[state.job] || D.jobs[state.job].archived) state.job = liveJobs()[0];
}
/* settings and lists a person edits under Settings */
function HC() { return (D.settings && D.settings.homeCur) || ""; }
function optOn(k, keep) { return ((D.options || {})[k] || []).filter(function (o) { return !o.off || o.n === keep; }).map(function (o) { return o.n; }); }
function LN() { return D.lists.map(function (L) { return L.name; }); }
function LR(role) { var L = (D.lists || []).filter(function (x) { return x.role === role; })[0]; return L ? L.name : ""; }
/* a rate as a person reads it: 1.35, 0.0000855 */
function rtx(x) { return typeof x !== "number" || !(x > 0) ? String(x) : x.toFixed(x >= 1 ? 6 : Math.min(12, 2 - Math.floor(Math.log10(x)) + 1)).replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, ""); }
function curTxt(x, cur) { return (cur && cur !== HC() ? cur + " " : "") + money(x); }
/* people: 3 roles. Admin sees and changes everything. Staff works on the board, suppliers, quotes and costs, and sees
   client prices and margin only with the tick on their own line. A freelancer sees their own tasks and no money. */
var ROLES = { admin: "Admin", staff: "Staff", freelancer: "Freelancer" };
var ROLE_OPENS = { admin: "jobs", staff: "board", freelancer: "mine" };
var VIEWS = { jobs: "All jobs", board: "Ops board", mine: "My tasks", suppliers: "Suppliers" };
var FACE_COLOURS = ["#3f6fb5", "#1f7a5a", "#a4487e", "#b0611a", "#6a55b8", "#2a7f8f", "#7a6a2a", "#b3443f"];
function activePeople() { return Object.keys(D.people).filter(function (p) { return !D.people[p].left; }); }
function me() { return D.people[state.who] || {}; }
function isAdmin() { return me().role === "admin"; }
function canMoney() { var m = me(); return m.role === "admin" || (m.role === "staff" && !!m.money); }
function canCost() { return me().role !== "freelancer"; }
function canView(v) { return me().role !== "freelancer" || v === "mine"; }
function opensOn(p) { var x = D.people[p] || {}, v = x.opens || ROLE_OPENS[x.role] || "mine"; return x.role === "freelancer" ? "mine" : v; }
/* a client price in a sentence: a person without the tick reads "hidden" */
function pm(x) { return canMoney() ? money(x) : "hidden"; }
/* now, for hour counts: the pretend day keeps the real clock time */
function NOW() { var n = new Date(); if (!D.settings.today) return n; var d = new Date(D.settings.today + "T00:00:00"); d.setHours(n.getHours(), n.getMinutes()); return d; }
function snapshot() { return JSON.stringify(D); }
function nid(p) { return LIVE.newId(p); }
function TODAY() { return D.settings.today || iso(new Date()); }
function P(p) { return D.people[p] ? D.people[p].name : (p || "nobody"); }
/* on a past record a person who left keeps their name, marked */
function PL(p) { return P(p) + (D.people[p] && D.people[p].left ? " (left)" : ""); }
function initials(p) { var n = P(p).replace(/[^A-Za-z0-9]/g, ""); return (n.slice(0, 2) || "?").toUpperCase(); }
function face(p, cls) { var x = D.people[p]; return '<span class="face' + (x && x.colour ? " fc" : "") + (cls ? " " + cls : "") + (x && x.left ? " w1-gone" : "") + '"' + (x && x.colour ? ' style="--jc:' + esc(x.colour) + '"' : "") + ' title="' + esc(PL(p)) + '">' + esc(initials(p)) + "</span>"; }
/* every picker lists active people only; a person who left shows only on a record they are already on */
function peopleList(keep) { var ps = activePeople(); if (keep && D.people[keep] && ps.indexOf(keep) < 0) ps.push(keep); return ps.map(function (p) { return [p, PL(p)]; }); }

/* ---------- jobs ---------- */
function J(k) { return D.jobs[k]; }
/* the short name buttons use: "1.1 Private cars, 18 Jan" is "Private cars" */
function sn(l) { return String(l.n || "").replace(/^\d+(\.\d+)*\s+/, "").replace(/\s*\(.*$/, "").split(",")[0].trim() || l.n; }
function liveJobs() { return Object.keys(D.jobs || {}).filter(function (k) { return !D.jobs[k].archived && shownJob(k); }); }
function lbl(k) { return jobLabel(k); }
function trainTag(k) { return J(k) && !J(k).real ? ' <span class="badge badge-muted">Sample</span>' : ""; }
function allowName(k) { return (J(k) && J(k).allowName) || "provisional sum"; }
/* a job's days live in its date rows: one row for one event, one row per city for a roadshow */
function jS(j) { var a = ((j && j.dates) || []).map(function (d) { return d.start; }).filter(Boolean).sort(); return a[0] || ""; }
function jE(j) { var a = ((j && j.dates) || []).map(function (d) { return d.end || d.start; }).filter(Boolean).sort(); return a[a.length - 1] || ""; }
function dSpan(a, b) { if (!a) return ""; if (!b || b === a) return dShort(a) + " " + a.slice(0, 4); return (a.slice(0, 7) === b.slice(0, 7) ? String(+a.slice(8, 10)) : dShort(a)) + " to " + dShort(b) + " " + b.slice(0, 4); }
function jWhen(j) {
  var ds = (j.dates || []).filter(function (d) { return d.start; });
  if (!ds.length) return "No date yet";
  if (ds.length === 1) return dSpan(ds[0].start, ds[0].end) + [ds[0].venue, ds[0].city].filter(Boolean).map(function (x) { return ", " + x; }).join("");
  return ds.map(function (d) { return dShort(d.start) + (d.city ? " " + d.city : ""); }).join(", ") + " " + jE(j).slice(0, 4);
}
/* a date on the job standard: so many days from the day won, the first day or the last day */
function ruleDue(j, r) { if (!r) return ""; var b = { won: j.won, first: jS(j), last: jE(j) }[r.from]; return b ? addDays(b, r.days || 0) : ""; }
function clientName(k) { var j = J(k), c = j && D.clients[j.client]; return c ? c.name : ""; }
/* 3 checks tick themselves: Items booked from the quotes table, Deposit cleared and Client paid in full from Money in. A person can set one by hand, with a reason, and that wins */
function checkDone(k, c) { if (c.auto) { if (c.manual) return !!c.manual.done; return autoCheck(k, c).done; } return c.done; }
function checkDate(k, c) { if (!c.auto) return c.date; if (c.manual) return c.manual.done ? c.manual.date : ""; return autoCheck(k, c).date; }
/* a stage is late when it, or any later stage, is past its date and the job has not reached the stage after it */
function stageLate(k) { var j = J(k), t = TODAY(); for (var i = j.stage; i < j.stages.length; i++) { var s = j.stages[i]; if (s.due && s.due < t) return s; } return null; }
function stageIsLate(j, i) { return i >= j.stage && !!j.stages[i].due && j.stages[i].due < TODAY(); }

/* ---------- items and quotes ---------- */
function jl(job) { return D.items.filter(function (l) { return l.job === (job === undefined ? state.job : job); }); }
function itemById(id) { return D.items.filter(function (l) { return l.id === id; })[0]; }
function allQuotes() { var out = []; D.items.forEach(function (l) { l.costs.forEach(function (q) { out.push({ l: l, q: q }); }); }); return out; }
function quoteById(id) { var r = allQuotes().filter(function (o) { return o.q.id === id; })[0]; return r || null; }
function liveQuotes(l) { return l.costs.filter(function (q) { return !q.deleted; }); }
/* a cost line on an item is a copy of one line of a supplier's quote. It keeps where it came from; changing the copy never changes the quote. */
function qMain(q) { return q; }
function supName(q) { var s = q && D.suppliers[q.sup]; return s ? s.name : q && q.supGone ? q.supGone : "Supplier to confirm"; }
function isForeign(cur) { return !!cur && cur !== HC(); }
/* what the supplier's paper says, in the supplier's own currency: how many, times, unit price */
function clAmt(q) { return typeof q.price !== "number" || typeof q.qty !== "number" ? null : q.qty * (q.times || 1) * q.price; }
/* our cost before GST: a price that includes GST has it taken out at the rate saved on the line; a "plus plus" price has the service charge put on */
function beforeGst(a, q) { return q.prices === "with" ? a / (1 + (q.gstRate || 0) / 100) : q.prices === "pp" ? a * (1 + (q.svc || 0) / 100) : a; }
/* then into the home currency at the rate typed on the quote */
function clCost(q) { var a = clAmt(q); if (a === null) return null; if (isForeign(q.cur) && !(q.rate > 0)) return null; return r2(beforeGst(a, q) * (isForeign(q.cur) ? q.rate : 1) + 1e-9); }
function qCost(l, q) { return clCost(q); }
/* "5 pieces", "1 person × 2 days" */
function unitN(n, u) { return !u || n === 1 || !/^(piece|person|day|hour|night|trip|show|set|lot)$/.test(u) ? u : u === "person" ? "people" : u + "s"; }
function timesN(n, w) { return w && n === 1 ? w.replace(/s$/, "") : w; }
function qtyTxt(q) { return typeof q.qty !== "number" ? "" : String(q.qty) + (q.unit ? " " + unitN(q.qty, q.unit) : "") + (q.times ? " \u00d7 " + q.times + (q.tw ? " " + timesN(q.times, q.tw) : "") : ""); }
/* one line that reads a cost line out: 120 piece at THB 125.00, THB 1 = SGD 0.038 */
function clSum(q) {
  if (typeof q.price !== "number") return "";
  var t = (qtyTxt(q) ? esc(qtyTxt(q)) + " at " : "") + esc(curTxt(q.price, q.cur));
  if (isForeign(q.cur)) t += ", " + esc(q.cur) + " 1 = " + esc(HC()) + " " + (q.rate > 0 ? rtx(q.rate) : '<span class="miss">no rate</span>');
  if (q.prices === "with") t += ", price includes GST " + (q.gstRate || 0) + "%";
  if (q.prices === "pp") t += ", plus " + (q.svc || 0) + "% service charge";
  return t;
}
/* the full cost of using this quote: its cost, plus the extra cost; the typed actual cost replaces both on the picked quote */
function qFull(l, q) { if (q.id === l.pick && l.ov !== null && l.ov !== undefined) return l.ov; var c = qCost(l, q); return c === null ? null : r2(c + extraCost(l)); }
/* mark-up is a percent on our cost; the price rounds up to the step set in the data (0.01 = to the cent) */
function withMarkup(c, pctv) { var x = c * (1 + pctv / 100), st = (D.settings && D.settings.priceRoundTo) || 0.01; return r2(Math.ceil((x - 0.00005) / st - 1e-9) * st); }
/* the mark-up a new item starts with. Every rate is read from Settings; a rate nobody saved there is not used. A typed price or mark-up always wins, and an item that is there keeps its own */
function houseRate(k) { var x = D.settings[k]; return typeof x === "number" ? x : null; }
function houseMark(job, own, mk) {
  if (own) return 0; if (mk === "hotel") return houseRate("markupHotel");
  var a = houseRate("markup"), b = houseRate("markupChange"); return !mk && b !== null && b > a && hasQuo(job) ? b : a;
}
/* the rule a category brings: written on the category (mk), and until it is, by the name it came with. Nothing while no rate is typed for it */
var CATMK0 = { "Hotel rooms": "hotel" };
function catRule(cat) { var c = cat && D.options.categories.filter(function (x) { return x.n === cat; })[0], k = !c ? "" : typeof c.mk === "string" ? c.mk : CATMK0[c.n] || ""; return k === "hotel" && canMoney() && houseRate("markupHotel") === null ? "" : k; }
var MKR = { "": "The usual rule", hotel: "Hotel line", no35: "Never the rate for a change" };
function mkrText(k) { var h = houseRate("markupHotel"), c = houseRate("markupChange"); return !canMoney() ? MKR[k] : k === "hotel" && h !== null ? "Hotel line, cost + " + h + "%" : k === "no35" && c !== null ? "Never the " + c + "% after signing" : MKR[k]; }
/* the margin of 1 line in percent, not rounded. null: it has none */
function marginRaw(l) { var c = lineCost(l), p = linePrice(l), hp = p === null || p === undefined ? null : inHome(p, l.job); return c === null || !(hp > 0) ? null : (hp - c) / hp * 100; }
/* as the screen shows it: 1 decimal, or 2 when 1 would lift it to the margin in Settings */
function marginOf(l) { var x = marginRaw(l), w = houseRate("marginWarn"), m = x === null ? null : Math.round(x * 10) / 10; return m !== null && w !== null && m >= w && x < w - 1e-9 ? Math.floor(x * 100) / 100 : m; }
/* under the margin set in Settings. A hotel line, our own staff, a minus line and a line that loses money (it has its own warning) are not in it */
function isThin(l) { var w = houseRate("marginWarn"), m; if (w === null || l.st === "dropped" || noSup(l) || l.nc || l.mkRule === "hotel" || isCredit(l)) return false; m = marginRaw(l); return m !== null && m >= 0 && m < w - 1e-9; }
function qPrice(l, q) { if (l.priceAuto && l.markup !== null && l.markup !== undefined && qFull(l, q) !== null) return withMarkup(qFull(l, q), l.markup); return q.p !== null && q.p !== undefined ? q.p : null; }
function picked(l) { var q = l.costs.filter(function (x) { return x.id === l.pick && !x.deleted; })[0]; return q || null; }
function extraCost(l) { return sum(l.extras || [], function (x) { return typeof x.amt === "number" ? x.amt : 0; }); }
/* supplier invoices: the picked supplier's invoices are the cost once they reach the quote, once one is marked final, or when there is no quote.
   Invoices from a supplier used before a change stay a cost, shown apart from the new supplier's cost. The records are in the wave 3 block. */
function curSup(l) { var q = picked(l), m = q ? qMain(q) : null; return m ? m.sup : ""; }
/* sh: the shares of supplier invoices that fall on 1 item. cmp is the share at the quote's own rate, so a bank rate a little under the quote does not hide a full invoice */
function partsOf(qc, sh, cs) {
  var cur = [], old = [];
  sh.forEach(function (s) { if (!cs || !s.sup || s.sup === cs) cur.push(s); else old.push(s); });
  var A = function (s) { return s.amt; }, ct = r2(sum(cur, A)), ot = r2(sum(old, A)), last = cur.some(function (s) { return s.last; });
  var useInv = cur.length > 0 && (qc === null || last || r2(sum(cur, function (s) { return s.cmp; })) >= qc - 0.005), c = useInv ? ct : qc;
  return { cur: c, old: ot, from: useInv ? "invoices" : qc === null ? (old.length ? "old" : "none") : "quote", n: cur.length, oldN: old.length, last: last, total: c === null && !old.length ? null : r2((c || 0) + ot) };
}
/* an extra cost from another supplier has its own invoice: it replaces that extra cost once it reaches it, never the main supplier's cost */
function costPartsOf(qc, extras, cs, sh) {
  var ex = 0, now = 0, seen = {};
  if (qc !== null) extras.forEach(function (x) {
    if (!x.sup || x.sup === cs || seen[x.sup]) return; seen[x.sup] = 1;
    var e = r2(sum(extras.filter(function (z) { return z.sup === x.sup; }), function (z) { return typeof z.amt === "number" ? z.amt : 0; })), mine = sh.filter(function (s) { return s.sup === x.sup; });
    var use = mine.length && (mine.some(function (s) { return s.last; }) || r2(sum(mine, function (s) { return s.cmp; })) >= e - 0.005);
    ex += e; now += use ? sum(mine, function (s) { return s.amt; }) : e; sh = sh.filter(function (s) { return mine.indexOf(s) < 0; });
  });
  var pt = partsOf(qc === null ? null : r2(qc - ex), sh, cs);
  if (pt.cur !== null) pt.cur = r2(pt.cur + now); if (pt.total !== null) pt.total = r2(pt.total + now);
  return pt;
}
function costParts(l) { return costPartsOf(quotedCost(l), l.extras || [], curSup(l), shares(l)); }
function workedCost(l) { return costParts(l).total; }
function costFrom(l) { return l.ov !== null && l.ov !== undefined && !ovLow(l) ? "typed" : ovLow(l) ? "invoices" : costParts(l).from; }
function quotedCost(l) { var q = picked(l); var c = q ? qCost(l, q) : null; return c === null ? null : r2(c + extraCost(l)); }
/* what suppliers have invoiced for this item is the least it costs: a lower typed or quoted cost never hides an invoice */
function invoicedCost(l) { return r2(sum(shares(l), function (s) { return s.amt; })); }
function ovLow(l) { return l.ov !== null && l.ov !== undefined && l.ov < invoicedCost(l) - 0.005; }
function lineCost(l) { var c = l.ov !== null && l.ov !== undefined ? l.ov : workedCost(l), iv = invoicedCost(l); return c === null ? null : c < iv - 0.005 ? iv : c; }
function isYes(l) { return l.st !== "quoted" && l.st !== "dropped"; }
/* the price is locked once it is on signed paper, or once the client said yes, even if the item is later dropped */
var ST = { quoted: "Waiting for the client's yes", confirmed: "Client said yes", booked: "Booked with supplier", invoiced: "Supplier invoice in", paid: "Supplier paid", dropped: "Dropped" };
var NEXT = { quoted: ["yes", "Client said yes \u2192"], confirmed: ["book", "Mark booked \u2192"], booked: ["invoice", "Add supplier invoice \u2192"], invoiced: ["paid", "Record payment \u2192"] };
function invPaid(v) { return r2(sum(v.pays, function (p) { return p.amt; })); }
function invOpen(v) { return v.total - invPaid(v) > 0.005; }
/* where an item is: the person sets waiting, confirmed, booked or dropped; invoiced and paid follow the supplier invoices */
function syncStatus(l) {
  if (l.nc && l.st === "quoted") l.st = "confirmed";
  if (l.st === "quoted" || l.st === "dropped") return;
  if (!l.booked) { l.st = "confirmed"; return; }
  if (!invs(l).length) { l.st = "booked"; return; }
  /* Paid only when every invoice is paid and what was paid reaches the whole cost */
  l.st = invs(l).every(function (v) { return !invOpen(v); }) && costState(l).paidFull ? "paid" : "invoiced";
}

/* ---------- client money ---------- */
function CM(job) { var k = job === undefined ? state.job : job; if (!D.clientMoney[k]) D.clientMoney[k] = { signed: [], invoices: [] }; return D.clientMoney[k]; }
function received(v) { return r2(sum(v.rec, function (r) { return r.amt; })); }
function lastRec(v) { return v.rec[v.rec.length - 1] || null; }
/* everything about 1 client invoice is worked out in the currency of that invoice */
function gapOf(v) { return !isLive(v) || isCN(v) ? 0 : r2(owed(v) - got(v)); }
/* what happens to the part that did not come in: still to come here (the rule), added to the final invoice, or not to be collected */
function restOf(v) { var rs = v.rec.filter(function (r) { return !r.refund; }), lr = rs[rs.length - 1]; return lr ? lr.rest || "due" : "due"; }

/* wave 3 */
/* ---------- wave 3: job money ---------- */
/* the job's price currency: every client price, option, signed paper and variation order on the job is typed and shown in it.
   It is the billing currency, unless the quotation was written in the home currency and only billed in another one. */
function PC(k) { var j = J(k); return j ? (j.priceCur === "home" ? HC() : j.cur || HC()) : HC(); }
function PR(k) { return isForeign(PC(k)) && J(k).rate > 0 ? J(k).rate : 1; }
function cp(x, k) { return x === null || x === undefined ? "" : curTxt(x, PC(k === undefined ? state.job : k)); }
function inHome(x, k) { return x === null || x === undefined ? null : r2(x * PR(k === undefined ? state.job : k)); }
function pcLab(k) { var c = PC(k); return isForeign(c) ? " (" + c + ")" : ""; }
/* has the job any client price yet: its price currency then stays as it is */
function hasPrices(k) { return CM(k).signed.length > 0 || jl(k).some(function (l) { return !l.nc && ((typeof l.price === "number" && l.price !== 0) || typeof l.unitPrice === "number" || (l.opts || []).some(function (o) { return typeof o.price === "number"; })); }); }

/* ---------- supplier invoices: 1 record for each invoice, under its supplier. Its lines point to the items it covers, and 1 payment pays it.
   Amounts on the record are in the invoice's own currency. net is before GST, total is what we pay. ---------- */
function supInvs(k) { return D.supInv.filter(function (v) { return v.job === k; }); }
function supInvById(id) { return D.supInv.filter(function (v) { return v.id === id; })[0]; }
function invs(l) { return D.supInv.filter(function (v) { return v.lines.some(function (x) { return x.item === l.id; }); }); }
function invItems(v) { return v.lines.map(function (x) { return itemById(x.item); }).filter(Boolean); }
function supNm(v) { return v.sup && D.suppliers[v.sup] ? D.suppliers[v.sup].name : "the supplier"; }
function invRate(v) { return isForeign(v.cur) ? v.rate || 0 : 1; }
function bankOut(v) { return r2(sum(v.pays, function (p) { return isForeign(v.cur) ? p.home : p.amt; })); }
/* our cost of an invoice, before GST, in the home currency: what left the bank, plus what is still to pay at the rate on the invoice */
function invHome(v) {
  if (!isForeign(v.cur)) return v.net; if (!v.total) return 0;
  return r2((bankOut(v) + (invOpen(v) ? (v.total - invPaid(v)) * invRate(v) : 0)) * v.net / v.total);
}
function invPaidHome(v) { return v.total ? r2(Math.min(bankOut(v) * v.net / v.total, invHome(v))) : 0; }
/* the exchange difference, once a foreign invoice is paid in full */
function fxDiff(v) { return isForeign(v.cur) && v.pays.length && !invOpen(v) ? r2(invHome(v) - r2(v.net * invRate(v))) : 0; }
function splitOn(v, whole, id) { var left = whole, out = 0; v.lines.forEach(function (x, i) { var a = i === v.lines.length - 1 ? r2(left) : v.net ? r2(whole * x.amt / v.net) : 0; left = r2(left - a); if (x.item === id) out = a; }); return out; }
function shares(l, q) {
  q = q || picked(l);
  return invs(l).map(function (v) {
    var ln = v.lines.filter(function (x) { return x.item === l.id; })[0], rt = q && q.cur === v.cur && q.rate > 0 ? q.rate : invRate(v);
    return { v: v, ln: ln, sup: v.sup, last: !!v.last, amt: splitOn(v, invHome(v), l.id), paid: splitOn(v, invPaidHome(v), l.id), cmp: isForeign(v.cur) ? r2(ln.amt * rt) : ln.amt };
  });
}
/* how far the cost of 1 item has got, in the home currency: c the cost, inv what is invoiced, paid what is paid, rest what is not invoiced yet */
function costState(l) {
  var sh = shares(l), c = noSup(l) || takesOff(l) ? 0 : lineCost(l), C = c || 0, iv = r2(sum(sh, function (s) { return s.amt; })), pd = r2(sum(sh, function (s) { return s.paid; }));
  return { c: c, inv: iv, paid: pd, rest: r2(Math.max(0, C - iv)), full: sh.length > 0 && c !== null && iv >= C - 0.005, paidFull: sh.length > 0 && c !== null && pd >= C - 0.005 && !sh.some(function (s) { return invOpen(s.v); }) };
}
/* the next step of an item; a cost that is only part invoiced goes back to the invoice step once the invoices in hand are paid */
function nextOf(l) { if (l.st === "invoiced" && !invs(l).some(invOpen)) return NEXT.booked; return NEXT[l.st]; }
/* after a save: back to the pop-up it was opened from, or closed */
function doneTo(back) { w1Back = null; renderAll(); if (back) back(); else closeDlg(); }
function costPop() { openDlg(kpiDetail("cost")); }
function moneyPop() { openDlg(kpiDetail("money")); }
/* where a money form was opened from */
function cameFrom(t) {
  var c = t && t.closest("[data-fromcard]"); if (c) { var cid = c.dataset.fromcard; return function () { openDlg(cardDetail(cid)); }; }
  if (itemDraft && itemDraft.id !== "new") { var id = itemDraft.id; return function () { itemDlg(id, { tab: 2 }); }; }
  if (dlg.open && dlg.querySelector("[data-costpop]")) return costPop;
  if (dlg.open && dlg.querySelector("[data-moneypop]")) return moneyPop;
  return null;
}
var siDraft = null;
/* the lines a supplier's invoice can cover: the items on this job where that supplier's price is in use, or an extra cost is theirs */
function siCands(d) {
  return jl(d.job).filter(function (l) { return l.st !== "dropped" && !noSup(l) && !takesOff(l) && (curSup(l) === d.sup || (l.extras || []).some(function (x) { return x.sup === d.sup; })); });
}
/* what is still to be invoiced on an item by this supplier, before GST, in the invoice's currency */
function siLeft(d, l) {
  var rate = isForeign(d.cur) ? num(d.rate) || 0 : 1, q = picked(l), x = 0, ex = l.extras || [];
  if (q && q.sup === d.sup) { var a = clAmt(q); x = a === null ? 0 : (q.cur || HC()) === d.cur ? beforeGst(a, q) : rate ? (clCost(q) || 0) / rate : 0; }
  var e = sum(ex, function (z) { return z.sup === d.sup || (!z.sup && q && q.sup === d.sup) ? z.amt || 0 : 0; }); x += rate ? e / rate : 0;
  var done = sum(invs(l), function (v) { if (v.id === d.id || v.sup !== d.sup) return 0; var a = v.lines.filter(function (z) { return z.item === l.id; })[0].amt; return v.cur === d.cur ? a : rate ? a * invRate(v) / rate : 0; });
  return { q: r2(x), left: r2(x - done), done: r2(done) };
}
function siRow(d, l, on, amt) { var s = siLeft(d, l); return { item: l.id, on: on, amt: amt !== undefined ? amt : s.left > 0.005 ? s.left.toFixed(2) : "", q: s.q, done: s.done }; }
/* currency, rate, GST and lines start from the supplier and its quote */
function siStart(d) {
  var c = siCands(d), first = d.item && c.indexOf(itemById(d.item)) >= 0 ? itemById(d.item) : c.filter(function (l) { return l.booked; })[0] || c[0], q = first ? picked(first) : null, s = D.suppliers[d.sup];
  d.cur = q && q.sup === d.sup ? q.cur || HC() : HC(); d.rate = isForeign(d.cur) && q && q.rate > 0 ? String(q.rate) : "";
  d.gstRate = !isForeign(d.cur) && s && s.gstReg === "yes" ? D.settings.gstRate : null; d.gst = ""; d.gstTyped = false;
  var its = c.slice(); if (d.item && its.indexOf(itemById(d.item)) < 0) its.unshift(itemById(d.item));
  d.rows = its.map(function (l) { return siRow(d, l, d.item ? l.id === d.item : !!l.booked && siLeft(d, l).left > 0.005); });
}
function supInvForm(vid, o) {
  o = o || {}; var v = vid === "new" ? null : supInvById(vid), l = o.item ? itemById(o.item) : null; if (vid !== "new" && !v) return;
  if (v) {
    siDraft = { id: v.id, job: v.job, item: "", sup: v.sup, no: v.no, date: v.date, due: v.due, cur: v.cur || HC(), rate: isForeign(v.cur) ? String(v.rate) : "", gstRate: v.gstRate, gst: v.gst ? v.gst.toFixed(2) : "", gstTyped: true, last: !!v.last, note: v.note || "", file: v.file || "", back: o.back || null, rows: [] };
    siDraft.rows = v.lines.map(function (x) { return siRow(siDraft, itemById(x.item), true, x.amt.toFixed(2)); }).concat(siCands(siDraft).filter(function (z) { return !v.lines.some(function (x) { return x.item === z.id; }); }).map(function (z) { return siRow(siDraft, z, false); }));
  } else {
    siDraft = { id: "", job: l ? l.job : o.job || state.job, item: l ? l.id : "", sup: o.sup || (l ? curSup(l) : ""), no: "", date: TODAY(), due: "", cur: HC(), rate: "", gstRate: null, gst: "", gstTyped: false, last: false, note: "", file: "", back: o.back || null, rows: [] };
    if (!siDraft.sup && !l) { var bk = jl(siDraft.job).filter(function (z) { return z.booked && curSup(z) && siLeft(Object.assign({}, siDraft, { sup: curSup(z), cur: (picked(z) || {}).cur || HC(), rate: String((picked(z) || {}).rate || 1) }), z).left > 0.005; })[0]; if (bk) siDraft.sup = curSup(bk); }
    siStart(siDraft);
  }
  renderSupInv("#si_no");
}
function siSum(d) {
  var net = r2(sum(d.rows, function (r) { return r.on ? num(r.amt) || 0 : 0; })), has = d.gstRate !== null && d.gstRate !== undefined;
  var gst = !has ? 0 : d.gstTyped && num(d.gst) !== null ? r2(num(d.gst)) : r2(net * d.gstRate / 100 + 1e-9), rate = isForeign(d.cur) ? num(d.rate) : 1;
  return { net: net, gst: gst, total: r2(net + gst), home: rate > 0 ? r2(net * rate) : null, has: has };
}
function siNote(d) {
  var s = siSum(d); if (!s.net) return "Tick the items this invoice covers and check each amount, before GST.";
  return isForeign(d.cur) ? "Our cost is " + (s.home === null ? "worked out once you type the rate." : HC() + " " + money(s.home) + " until it is paid, then the " + HC() + " that left the bank.") : "";
}
function siWarn(d, r) { var a = num(r.amt); return r.on && a !== null && r.q > 0 && a + r.done > r.q + 0.005 ? "More than the quote, " + curTxt(r.q, d.cur) + ". Is this amount before GST?" : ""; }
function renderSupInv(focus) {
  var d = siDraft, v = d.id ? supInvById(d.id) : null, fx = isForeign(d.cur), s = siSum(d), paid = v ? invPaid(v) : 0;
  var I = function (k, label, val, o) { o = o || {}; label = label.replace(" *", ' <span class="f-req">*</span>'); return '<div class="field' + (o.cls ? " " + o.cls : "") + '"><label for="si_' + k + '">' + label + '</label><input class="inp" id="si_' + k + '" type="' + (o.type || "text") + '" value="' + esc(val === null || val === undefined ? "" : val) + '"' + (o.ph ? ' placeholder="' + esc(o.ph) + '"' : "") + (o.num ? ' inputmode="decimal"' : "") + ">" + (o.hint ? '<span class="hint">' + o.hint + "</span>" : "") + "</div>"; };
  var S = function (k, label, val, opts, dis) { label = label.replace(" *", ' <span class="f-req">*</span>'); return '<div class="field"><label for="si_' + k + '">' + label + '</label><select class="inp" id="si_' + k + '"' + (dis ? " disabled" : "") + ">" + optsHtml(opts, val) + "</select></div>"; };
  var sups = Object.keys(D.suppliers).filter(function (k) { return D.suppliers[k].state !== "off" || k === d.sup; }).sort(function (a, b) { return D.suppliers[a].name.localeCompare(D.suppliers[b].name); }).map(function (k) { return [k, D.suppliers[k].name]; });
  var other = jl(d.job).filter(function (l) { return l.st !== "dropped" && !noSup(l) && !takesOff(l) && !d.rows.some(function (r) { return r.item === l.id; }); });
  var gr = typeof d.gstRate === "number" ? d.gstRate : D.settings.gstRate;
  var html = head((v ? "Supplier invoice " + esc(v.no) : "Add a supplier invoice") + itip("1 record for the whole invoice. It gets 1 Payment card in " + esc(LR("pay")) + ".")) + '<div class="form" data-siform="1"><div class="g ' + (fx ? "" : "w3-s5") + '" style="--c:3">' +
    S("sup", "Supplier *", d.sup, [["", "Pick the supplier who sent it"]].concat(sups), paid > 0) + I("no", "Invoice number *", d.no, { ph: "As printed" }) + I("date", "Invoice date *", d.date, { type: "date" }) + I("due", "Pay by", d.due, { type: "date" }) +
    S("cur", "Currency", d.cur, optOn("currencies", d.cur).map(function (c) { return [c, c]; }), paid > 0) + (fx ? I("rate", "Rate: " + esc(d.cur) + " 1 = " + esc(HC()) + " *", d.rate, { num: true, ph: "from the quote" }) : "") + "</div>" +
    '<div class="w3-sil"><div class="w3-sih"><span>What it covers' + itip("The items of this supplier on the job, with what is left of the quote.") + '</span><span class="small">Before GST</span></div>' + (d.rows.length ? "" : '<div class="small">No item on this job uses this supplier. Add the item it is for below.</div>') + d.rows.map(function (r, i) {
      var l = itemById(r.item), w = siWarn(d, r);
      return '<div class="w3-sir"><label class="tick"><input type="checkbox" data-sion="' + i + '"' + (r.on ? " checked" : "") + '> <span>' + esc(l.n) + '<span class="small w3-b">' + [l.booked ? "Booked" : "Not booked yet", r.q ? "Quote " + esc(curTxt(r.q, d.cur)) : "", r.done ? "Already invoiced " + esc(curTxt(r.done, d.cur)) : ""].filter(Boolean).join(" &middot; ") + "</span></span></label>" +
        '<div class="field"><label for="si_a' + i + '" class="sr">Amount before GST for ' + esc(sn(l)) + '</label><input class="inp num" id="si_a' + i + '" data-siamt="' + i + '" inputmode="decimal" placeholder="0.00" value="' + esc(r.amt) + '"></div><span class="small bad-text w3-siw" data-siwarn="' + i + '">' + esc(w) + "</span></div>";
    }).join("") + (other.length ? '<div class="field"><label for="si_more" class="sr">Add another item on this job</label><select class="inp" id="si_more"><option value="">+ Another item on this job</option>' + other.map(function (l) { return '<option value="' + l.id + '">' + esc(l.n) + "</option>"; }).join("") + "</select></div>" : "") + "</div>" +
    '<div class="w3-sib"><div class="w3-sit"><div class="field"><span class="f-lab">Before GST' + (fx ? "" : ", our cost") + '</span><div class="outv" id="si_net">' + money(s.net) + '</div></div><div class="w3-sig">' +
    S("gr", "GST on it", d.gstRate === null || d.gstRate === undefined ? "" : "r", [["", "No GST"], ["r", "GST " + gr + "%"]]) + (s.has ? I("gst", "GST amount", d.gstTyped && d.gst !== "" ? d.gst : s.gst.toFixed(2), { num: true }) : '<div class="field"><span class="sr">GST amount</span><div class="outv">0.00</div></div>') +
    '</div><div class="field keyf"><span class="f-lab">Total to pay</span><div class="outv" id="si_total">' + esc(curTxt(s.total, d.cur)) + '</div></div></div><div class="w3-sic"><div class="small" id="si_say">' + esc(siNote(d)) + "</div>" +
    '<label class="tick"><input type="checkbox" id="si_last"' + (d.last ? " checked" : "") + "> <span>Final invoice from this supplier" + itip("Its invoices are then our cost, even below the quote.") + "</span></label>" +
    I("note", "Note", d.note, { ph: "50% deposit" }) + '<div class="field"><label for="si_file">Invoice file</label><input class="inp" id="si_file" type="file">' + (d.file ? '<span class="hint">Now: ' + esc(baseName(d.file)) + "</span>" : "") + "</div></div></div>" +
    (v && v.pays.length ? '<div class="w3-pays"><b>Payments</b>' + payLines(v) + "</div>" : "") +
    '<div class="err" id="formErr" role="alert"></div><div class="form-foot sticky-foot">' + (v ? '<span class="foot-left"><button class="btn btn-danger" type="button" data-sidel="1">Delete invoice</button></span>' : "") + '<button class="btn" type="button" data-close="1">Cancel</button><button class="btn btn-primary" type="button" data-sisave="1">Save</button></div></div>';
  openDlg(html); siDraft = d; formSave = saveSupInv; dlg.classList.add("wide"); if (d.back) backTo(d.back);
  var el = focus ? dlg.querySelector(focus) : null; if (el && el.focus) el.focus();
}
function siRead() {
  var d = siDraft, g = function (k) { var el = document.getElementById("si_" + k); return el ? el.value.trim() : undefined; };
  if (!d || !dlg.querySelector("[data-siform]")) return;
  ["no", "date", "due", "rate", "note"].forEach(function (k) { var x = g(k); if (x !== undefined) d[k] = x; });
  if (d.gstTyped && g("gst") !== undefined) d.gst = g("gst");
  d.last = document.getElementById("si_last").checked; var fn = fileName(document.getElementById("si_file")); if (fn) d.file = fn + " (uploaded " + dShort(TODAY()) + ")";
  dlg.querySelectorAll("[data-sion]").forEach(function (b) { d.rows[+b.dataset.sion].on = b.checked; });
  dlg.querySelectorAll("[data-siamt]").forEach(function (b) { d.rows[+b.dataset.siamt].amt = b.value.trim(); });
}
function siLive(t) {
  var d = siDraft; if (t && t.id === "si_gst") d.gstTyped = t.value.trim() !== "";
  if (t && t.dataset.siamt) { var tb = dlg.querySelector('[data-sion="' + t.dataset.siamt + '"]'); if (tb && t.value.trim() && !tb.checked) tb.checked = true; }
  siRead(); var s = siSum(d), E = function (id, x) { var el = document.getElementById(id); if (el) el.textContent = x; };
  E("si_net", money(s.net)); E("si_total", curTxt(s.total, d.cur)); E("si_say", siNote(d));
  var ge = document.getElementById("si_gst"); if (ge && !d.gstTyped && ge !== t) ge.value = s.gst.toFixed(2);
  dlg.querySelectorAll("[data-siwarn]").forEach(function (b) { b.textContent = siWarn(d, d.rows[+b.dataset.siwarn]); });
}
function saveSupInv() {
  siRead(); var d = siDraft, v = d.id ? supInvById(d.id) : null, rows = d.rows.filter(function (r) { return r.on; }), s = siSum(d);
  if (!d.sup) return err("Pick the supplier who sent it."); if (!d.no) return err("Fill in: Invoice number."); if (!d.date) return err("Fill in: Invoice date."); if (d.date > TODAY()) return err("Invoice date cannot be after today.");
  var dup = D.supInv.filter(function (x) { return x !== v && x.sup === d.sup && x.no.toLowerCase() === d.no.toLowerCase(); })[0]; if (dup) return err("Invoice " + d.no + " from this supplier is already on file, on " + (J(dup.job) ? J(dup.job).short : "another job") + ".");
  if (!rows.length) return err("Tick at least 1 item this invoice covers.");
  for (var i = 0; i < rows.length; i++) if (!(num(rows[i].amt) > 0)) return err("Type the amount before GST for " + sn(itemById(rows[i].item)) + ", above 0.");
  if (isForeign(d.cur) && !(num(d.rate) > 0)) return err("Type the exchange rate: " + d.cur + " 1 = " + HC() + " how much.");
  if (s.has && d.gstTyped && (num(d.gst) === null || num(d.gst) < 0)) return err("GST amount must be a number of 0 or more.");
  if (v && s.total < invPaid(v) - 0.005) return err(curTxt(invPaid(v), v.cur) + " is already paid on this invoice, so its total cannot be less.");
  var ids = rows.map(function (r) { return r.item; }); if (v) v.lines.forEach(function (x) { if (ids.indexOf(x.item) < 0) ids.push(x.item); });
  var was = {}; ids.forEach(function (id) { was[id] = costParts(itemById(id)).from; });
  save(); var isNew = !v, old = v ? clone(v) : null;
  if (isNew) { v = { id: nid("v"), job: d.job, pays: [], payCard: "", log: [] }; D.supInv.push(v); }
  Object.assign(v, { sup: d.sup, no: d.no, date: d.date, due: d.due, cur: d.cur, rate: isForeign(d.cur) ? num(d.rate) : 1, gstRate: s.has ? d.gstRate : null, net: s.net, gst: s.gst, total: s.total, last: d.last, note: d.note, file: d.file,
    lines: rows.map(function (r) { var o0 = old && old.lines.filter(function (x) { return x.item === r.item; })[0]; return { id: o0 ? o0.id : nid("vl"), item: r.item, amt: r2(num(r.amt)) }; }) });
  if (isNew) clog(v, "Added, " + curTxt(v.total, v.cur)); else if (old.total !== v.total) clog(v, "Total changed from " + curTxt(old.total, old.cur) + " to " + curTxt(v.total, v.cur)); else clog(v, "Details changed");
  ids.forEach(function (id) {
    var l = itemById(id), ln = v.lines.filter(function (x) { return x.item === id; })[0], ol = old && old.lines.filter(function (x) { return x.item === id; })[0];
    if (ln && !ol) hist(l, "Supplier invoice " + v.no + " came in, " + curTxt(ln.amt, v.cur) + " before GST" + (v.last ? " (final invoice)" : ""));
    else if (!ln) hist(l, "Taken off supplier invoice " + v.no); else if (ol.amt !== ln.amt) hist(l, "Its part of supplier invoice " + v.no + " changed", curTxt(ol.amt, old.cur), curTxt(ln.amt, v.cur));
    if (old && ln && !!old.last !== !!v.last) hist(l, "Invoice " + v.no + (v.last ? " marked" : " no longer marked") + " as the supplier's final invoice");
    if (was[id] !== "invoices") offerInvoiceCost(l); syncStatus(l); openLines[id] = true;
  });
  syncPayCard(v); var back = d.back; siDraft = null; doneTo(back);
  toast(isNew ? "Invoice " + v.no + " saved, " + curTxt(v.total, v.cur) + " to pay. Its Payment card is in " + LR("pay") + "." : "Invoice saved; its Payment card follows.");
}
function delSupInv() {
  var d = siDraft, v = supInvById(d.id); if (v.pays.length) return err("A payment is recorded on this invoice, so it stays. Delete the payment first if it was typed by mistake.");
  if (!ask("Delete supplier invoice " + v.no + "? Its Payment card is archived.")) return;
  save(); var pc = v.payCard && cardById(v.payCard), its = invItems(v); if (pc) { pc.prev = pc.list; pc.list = ARCH; }
  D.supInv.splice(D.supInv.indexOf(v), 1); its.forEach(function (l) { hist(l, "Supplier invoice " + v.no + " deleted"); syncStatus(l); });
  var back = d.back; siDraft = null; doneTo(back); toast("Supplier invoice deleted.");
}
/* a payment to a supplier: what they got in the invoice's currency, and for a foreign invoice the home money that left the bank */
function supPayForm(vid, pid, back) {
  var v = supInvById(vid), isNew = pid === "new", fx = isForeign(v.cur), left = r2(v.total - invPaid(v)), p0 = isNew ? { date: TODAY(), amt: left, home: null, who: state.who, ref: "", file: "" } : v.pays.filter(function (x) { return x.id === pid; })[0]; if (!p0) return;
  if (!isNew) left = r2(left + p0.amt);
  var f = [{ k: "amt", label: "Amount paid (" + (v.cur || HC()) + ")", value: Number(p0.amt).toFixed(2), req: true, hint: curTxt(left, v.cur) + " to pay. Part payments are fine.", grp: "a" }];
  if (fx) f.push({ k: "home", label: HC() + " that left the bank", value: typeof p0.home === "number" ? p0.home.toFixed(2) : "", req: true, ph: "about " + money(p0.amt * v.rate), grp: "a" });
  f.push({ k: "date", label: "Paid on", type: "date", value: p0.date, req: true, grp: "a" });
  if (fx) f.push({ k: "fx", label: "Exchange difference", type: "out", value: "", grp: "s", box: 1 });
  f.push({ k: "ref", label: "Bank reference", value: p0.ref, ph: "Transfer reference", grp: "b" }, { k: "who", label: "Recorded by", type: "out", value: esc(PL(p0.who)), grp: "b" });
  f.push({ k: "file", label: "Payment advice", type: "file", hint: p0.file ? "Now: " + baseName(p0.file) : "" });
  formDlg(isNew ? "Record payment: " + esc(v.no) : "Edit payment on " + esc(v.no), esc(supNm(v)) + " &middot; invoice of " + esc(curTxt(v.total, v.cur)) + (v.gst ? " with GST" : ""), f, "Save", function (x) {
    var e = needNum(x, "amt", "Amount") || (fx ? needNum(x, "home", HC() + " that left the bank") : null); if (e) return e; if (!(num(x.amt) > 0) || (fx && !(num(x.home) > 0))) return "The amount must be above 0."; if (x.date > TODAY()) return "Paid on cannot be after today.";
    if (num(x.amt) > left + 0.005) return "Only " + curTxt(left, v.cur) + " is left to pay on this invoice. If the bank took a charge, leave it out; if the bill is higher, edit the invoice first.";
    var was = {}; invItems(v).forEach(function (l) { was[l.id] = costParts(l).from; });
    save(); var rec = Object.assign({}, isNew ? null : p0, { id: isNew ? nid("y") : p0.id, amt: r2(num(x.amt)), home: fx ? r2(num(x.home)) : r2(num(x.amt)), date: x.date, who: p0.who, ref: x.ref, file: x.file ? x.file + " (uploaded " + dShort(TODAY()) + ")" : p0.file || "" });
    if (isNew) v.pays.push(rec); else v.pays[v.pays.indexOf(p0)] = rec;
    var say = curTxt(rec.amt, v.cur) + (fx ? " (" + HC() + " " + money(rec.home) + ")" : "") + " on " + v.no + (rec.ref ? ", ref " + rec.ref : "");
    clog(v, (isNew ? "Paid " : "Payment changed: ") + say); invItems(v).forEach(function (l) { hist(l, (isNew ? "Paid " : "Payment changed: ") + say); if (was[l.id] !== "invoices") offerInvoiceCost(l); syncStatus(l); openLines[l.id] = true; });
    syncPayCard(v); doneTo(back); toast(invOpen(v) ? "Part payment saved. " + curTxt(r2(v.total - invPaid(v)), v.cur) + " still to pay." : "Paid in full. The Payment card moved to " + DONE + ".");
  }, isNew ? [] : [["Delete payment", function () {
    if (!ask("Delete this payment of " + curTxt(p0.amt, v.cur) + "?")) return;
    save(); v.pays.splice(v.pays.indexOf(p0), 1); clog(v, "Payment of " + curTxt(p0.amt, v.cur) + ", " + dShort(p0.date) + ", deleted"); invItems(v).forEach(function (l) { hist(l, "Payment of " + curTxt(p0.amt, v.cur) + " on " + v.no + " deleted"); syncStatus(l); }); syncPayCard(v); doneTo(back); toast("Payment deleted.");
  }]]);
  if (fx) { document.getElementById("f_amt").dataset.payfx = v.id; payFx(v); }
  if (back) backTo(back);
}
function payFx(v) {
  var a = num(document.getElementById("f_amt").value), h = num(document.getElementById("f_home").value), o = document.getElementById("o_fx"); if (!o) return;
  if (!(a > 0) || !(h > 0)) { o.innerHTML = '<span class="small">worked out once you type both amounts</span>'; return; }
  var est = r2(a * v.rate), df = r2(h - est);
  o.innerHTML = (Math.abs(df) < 0.005 ? "None" : (df > 0 ? '<span class="bad-text">' + money(df) + " more</span>" : '<span class="good-text">' + money(-df) + " less</span>")) + ' <span class="small">than ' + money(est) + " at " + Number(v.rate.toPrecision(6)) + ". The bank's rate is " + (h / a).toPrecision(5) + '</span> <span class="small">The bank\'s sum becomes our cost</span>';
}
/* 1 line for each payment: date, amount, bank reference, who */
function payLines(v) {
  var c = '<span class="w3-c">, </span>';
  return v.pays.map(function (p) { return '<div class="w3-pl"><span>Paid ' + dShort(p.date) + c + "</span><b>" + esc(curTxt(p.amt, v.cur)) + (isForeign(v.cur) ? " (" + esc(HC()) + " " + money(p.home) + ")" : "") + c + '</b><span class="small">' + (p.ref ? "ref " + esc(p.ref) : "no bank reference") + ", recorded by " + esc(PL(p.who)) + '</span><span class="w3-pa">' + (p.file ? '<button class="btn btn-ico" type="button" data-openfile="' + esc(p.file) + '" title="Payment advice" aria-label="Payment advice"><i class=i-file></i></button>' : "") + '<button class="btn btn-ico" type="button" data-editpay="' + v.id + ":" + p.id + '" title="Edit this payment" aria-label="Edit the payment of ' + dShort(p.date) + '"><i class=i-edit></i></button></span></div>'; }).join("") +
    (fxDiff(v) ? '<div class="w3-pl"><span>Exchange difference</span><b>' + money(Math.abs(fxDiff(v))) + (fxDiff(v) > 0 ? " more" : " less") + '</b><span class="small">than the rate on the invoice</span><span class="w3-pa"></span></div>' : "");
}
function supInvState(v) { var pd = invPaid(v); return !invOpen(v) && v.pays.length ? ["paid", "badge-good"] : v.due && v.due < TODAY() ? ["late", "badge-bad"] : pd > 0 ? ["part paid", "badge-warn"] : ["not paid", "badge-muted"]; }
/* a supplier invoice as a row: in the item, in the item's open row, and in the Our cost pop-up */
function supInvRow(v, l) {
  var st = supInvState(v), ln = l ? v.lines.filter(function (x) { return x.item === l.id; })[0] : null, fx = isForeign(v.cur), n = v.lines.length, S = function (x) { return '<span class="small">' + x + "</span>"; };
  return '<div class="sub-row w3-iv"><div class="w3-i1"><div class="w3-it"><b>' + esc(v.no) + '</b> <span class="badge ' + st[1] + '">' + cap(st[0]) + "</span>" + (v.last ? ' <span class="badge badge-muted">Final</span>' : "") + "</div>" + S([esc(supNm(v)), dShort(v.date), v.due ? "pay by " + dShort(v.due) : invOpen(v) ? '<span class="miss">no pay-by date</span>' : ""].filter(Boolean).join(" &middot; ")) +
    (l ? "" : S("For " + invItems(v).map(function (z) { return esc(z.n); }).join("; "))) + (v.note ? S(esc(v.note)) : "") + "</div>" +
    '<div class="w3-ia"><b>' + esc(curTxt(v.total, v.cur)) + "</b>" + S(v.gst ? money(v.net) + " + GST " + money(v.gst) : "no GST") + (fx ? S(esc(v.cur) + " 1 = " + esc(HC()) + " " + rtx(v.rate)) : "") + (ln && n > 1 ? S("this item " + esc(curTxt(ln.amt, v.cur))) : "") + "</div>" +
    '<div class="w3-ib">' + (invOpen(v) ? '<button class="btn btn-sm" type="button" data-payinv="' + v.id + '" aria-label="Record payment for invoice ' + esc(v.no) + '">Record payment</button>' : "") + (v.file ? '<button class="btn btn-ico" type="button" data-openfile="' + esc(v.file) + '" title="Invoice file" aria-label="Invoice file"><i class=i-file></i></button>' : "") + '<button class="btn btn-ico" type="button" data-editinvl="' + v.id + '" title="Edit invoice" aria-label="Edit invoice ' + esc(v.no) + '"><i class=i-edit></i></button></div>' +
    (v.pays.length ? '<div class="w3-ip">' + payLines(v) + (invOpen(v) ? '<div class="w3-pl w3-due"><span>Still to pay</span><b>' + esc(curTxt(r2(v.total - invPaid(v)), v.cur)) + '</b><span class="w3-pa"></span></div>' : "") + "</div>" : "") + "</div>";
}
/* ---------- our cost: the pop-up and the bar ---------- */
function dotsHtml(l) {
  var s = costState(l), st = [["Booked", !!l.booked, 0], ["Invoiced", s.full, s.inv], ["Paid", s.paidFull, s.paid]], nx = st.findIndex(function (x) { return !x[1]; });
  var say = s.paidFull ? "Paid" : s.paid > 0.005 ? "Part paid" : s.full ? "Invoiced" : s.inv > 0.005 ? "Part invoiced" : l.booked ? "Booked" : "Not booked";
  var all = st.map(function (x) { return x[0] + ": " + (x[1] ? "yes" : x[2] > 0.005 ? money(x[2]) + " of " + money(s.c) : "not yet"); });
  return '<div class="c8-track" role="img" aria-label="How far the cost of ' + esc(sn(l)) + " has got. " + all.join(". ") + '" title="' + all.join("\n") + '"><span class="c8-ds">' + st.map(function (x, i) { return '<i class="c8-d' + (x[1] ? " d" : x[2] > 0.005 ? " h" : "") + (i === nx ? " n" : "") + '"></i>'; }).join("") + "</span><span>" + say + "</span></div>";
}
function costRow(l) {
  var s = costState(l), q = picked(l), subs = [];
  if (ovLow(l)) subs.push('<span class="bad-text">cost from its invoices: the typed cost of ' + money(l.ov) + " is lower</span>"); else if (l.ov !== null && l.ov !== undefined) subs.push("typed cost"); else if (costFrom(l) === "invoices") subs.push("cost from its invoices" + (quotedCost(l) !== null && Math.abs(quotedCost(l) - s.c) > 0.005 ? ", quote was " + money(quotedCost(l)) : "")); else if (l.est) subs.push("estimate");
  if (l.nc) subs.push("not charged to the client"); if (s.c !== null && s.inv > s.c + 0.005) subs.push('<span class="bad-text">the invoices are above this cost</span>');
  var N = function (lab, x) { return '<span class="num' + (x === "0.00" ? " z" : "") + '"><span class="plabel">' + lab + " </span>" + x + "</span>"; };
  return '<div class="w3-cr"><span class="w3-cn"><b>' + esc(l.n) + '</b><span class="small">' + [esc(q ? supName(q) : "No supplier picked")].concat(subs).join(" &middot; ") + "</span></span>" + N("Expected", s.c === null ? '<span class="miss">missing</span>' : money(s.c)) + N("Invoiced", money(s.inv)) + N("Paid", money(s.paid)) + dotsHtml(l) +
    '<button class="btn btn-ico" type="button" data-openline="' + l.id + '" title="Show item" aria-label="Show ' + esc(sn(l)) + '"><i class=i-arrow-right></i></button></div>';
}
function costTot(label, ls, cls) { var S = function (k) { return r2(sum(ls, function (l) { return costState(l)[k] || 0; })); }; return '<div class="w3-cr w3-ct' + (cls || "") + '"><span class="w3-cn"><b>' + label + '</b></span>' + [["Expected", "c"], ["Invoiced", "inv"], ["Paid", "paid"]].map(function (x) { var n = S(x[1]); return '<span class="num' + (n ? "" : " z") + '"><span class="plabel">' + x[0] + " </span>" + money(n) + "</span>"; }).join("") + "<span></span><span></span></div>"; }
function costDetail() {
  var t = totals(), all = jl().filter(function (l) { return !noSup(l) && !takesOff(l) && !handsBack(l); }), yes = all.filter(isYes), cost = function (l) { return lineCost(l) !== null; };
  var main = yes.filter(cost), none = yes.filter(function (l) { return !cost(l) && !isCredit(l); }), wait = all.filter(function (l) { return l.st === "quoted" && cost(l); }), drop = all.filter(function (l) { return l.st === "dropped" && invs(l).length; }), iv = supInvs(state.job);
  return head("Our cost", "Confirmed items, before GST, in " + esc(HC()), 'data-wide="1" data-costpop="1"') +
    '<div class="w3-tb"><div class="w3-cr w3-ch small"><span>Item and supplier</span><span class="num">Expected</span><span class="num">Invoiced</span><span class="num">Paid</span><span>Progress</span><span></span></div>' +
    (main.length ? main.map(costRow).join("") + costTot("Total", main) : '<div class="empty"><i class=i-receipt></i>No cost on a confirmed item yet.</div>') +
    (none.length ? '<div class="small w3-out"><b>Left out, no cost yet</b> ' + none.map(function (l) { return esc(l.n); }).join(" &middot; ") + "</div>" : "") +
    (wait.length ? '<div class="w1-part">Waiting for the client\'s yes <span class="small">not in the total above</span></div>' + wait.map(costRow).join("") + costTot("Subtotal", wait) : "") +
    (drop.length ? '<div class="w1-part">Dropped, but the supplier sent an invoice <span class="small">not in the total above</span></div>' + drop.map(costRow).join("") : "") + "</div>" +
    '<div class="w1-part">Supplier invoices <span class="cnt">' + iv.length + '</span></div><div class="sub-rows">' + (iv.length ? iv.map(function (v) { return supInvRow(v, null); }).join("") : '<div class="small">No supplier invoice yet.</div>') + "</div>" +
    '<div class="row-actions"><button class="btn btn-sm btn-primary" type="button" data-sinew="1"><i class=i-plus></i>Add a supplier invoice</button></div>';
}
/* 1 bar drawn from its parts: [amount, class, words, text] */
function barHtml(pieces, ext, label) {
  pieces = pieces.filter(function (p) { return p[0] > 0.005; }); if (!pieces.length && !ext) return "";
  var W = function (n) { return ' style="flex-grow:' + Math.max(1, Math.round(n)) + '"'; }, L = function (cls, w, n) { return '<div class="v9b-lr"><i class="v9b-key ' + cls + '"></i><span class="v9b-lw">' + w + "</span><b>" + n + "</b></div>"; };
  return '<div class="c7-bud"><div class="v9b-bar" role="img" aria-label="' + esc(label) + ": " + pieces.map(function (p) { return esc(p[3]) + " " + p[2]; }).join(", ") + (ext ? ", plus " + esc(ext[3]) + " " + ext[2] : "") + '">' +
    pieces.map(function (p) { return '<span class="c7-bs ' + p[1] + '"' + W(p[0]) + "></span>"; }).join("") + (ext ? '<span class="c7-bs b-extra"' + W(ext[0]) + "></span>" : "") + "</div>" +
    '<div class="v9b-leg">' + pieces.map(function (p) { return L(p[1], p[2], esc(p[3])); }).join("") + (ext ? L("b-extra", ext[2], "+" + esc(ext[3])) : "") + "</div></div>";
}
function costBar(t) {
  return '<div class="v9b-bx"><div class="k-lab">Our cost ' + itip("What confirmed items cost us, before GST.") + '</div><div class="k-big">' + money(t.costYes) + "</div>" +
    (t.costYes > 0.005 ? barHtml([[t.paid, "b-good", "paid", money(t.paid)], [t.toPay, "b-wait", "invoiced, not paid", money(t.toPay)], [t.booked, "w3-book", "booked, not invoiced", money(t.booked)], [t.notBooked, "b-free", "not booked yet", money(t.notBooked)]], null, "Our cost " + money(t.costYes)) : "") +
    (t.missingYes ? '<div class="v9b-lr bad-text"><i class=i-warn></i><span class="v9b-lw">no cost yet, left out</span><b>' + t.missingYes + " item" + (t.missingYes === 1 ? "" : "s") + "</b></div>" : "") + "</div>";
}
/* ---------- the margin, item by item ---------- */
function marginDetail() {
  var t = totals(), k = state.job, fx = isForeign(PC(k)), all = jl(k).filter(function (l) { return isYes(l) && !l.direct && !takesOff(l) && !handsBack(l); });
  var inc = all.filter(function (l) { return l.own || isCredit(l) || (lineCost(l) !== null && (l.nc || typeof linePrice(l) === "number")); }), out = all.filter(function (l) { return inc.indexOf(l) < 0; });
  var R = function (name, sub, p, c, cls) { var m = r2(p - c); return '<div class="w3-mr' + (cls || "") + '"><span class="w3-cn"><b>' + name + "</b>" + (sub ? '<span class="small">' + sub + "</span>" : "") + '</span><span class="num"><span class="plabel">Price </span>' + money(p) + '</span><span class="num' + (Math.abs(c) < 0.005 ? " z" : "") + '"><span class="plabel">Cost </span>' + money(c) + '</span><span class="num"><span class="plabel">Margin </span><b class="' + (m < -0.005 ? "bad-text" : "") + '">' + money(m) + '</b></span><span class="num"><span class="plabel">% </span>' + (p > 0 ? pct(m, p) : "") + "</span></div>"; };
  return head("Margin", "Confirmed items, before GST, in " + esc(HC()) + (fx ? " &middot; " + esc(PC(k)) + " 1 = " + J(k).rate : ""), 'data-wide="1"') +
    '<div class="w3-mr w3-ch small"><span>Item</span><span class="num">Price</span><span class="num">Cost</span><span class="num">Margin</span><span class="num">%</span></div>' +
    inc.map(function (l) { return R(esc(l.n), l.own ? "our fee" : l.nc ? "not charged to the client" : l.est ? "estimated cost" : "", inHome(linePrice(l) || 0, k), l.own ? 0 : lineCost(l) || 0); }).join("") +
    R("Total", "", t.priceYesCosted, t.costPriced, " w3-ct") + (t.ownP ? R("Supplier lines alone", "without our fee", t.supP, t.costPriced, " w3-al") : "") +
    (out.length ? '<div class="small w3-out"><b>Left out, no cost or no price yet</b> ' + out.map(function (l) { return esc(l.n) + (typeof linePrice(l) === "number" ? " (price " + esc(cp(linePrice(l), k)) + ")" : " (no price)"); }).join(" &middot; ") + "</div>" : "") +
    (t.extraWaitCosted || t.allowWaitCosted ? '<div class="w1-part">Waiting for the client\'s yes <span class="small">not in the total above</span>' + itip("Only items that have a cost are counted here.") + "</div>" + (t.extraWaitCosted ? R("Changes that would add to the price", "", r2(t.extraWaitCosted), r2(t.extraWaitC)) : "") + (t.allowWaitCosted ? R("Drawn from a provisional sum", "", r2(t.allowWaitCosted), r2(t.allowWaitC)) : "") : "");
}
/* ---------- client invoices and credit notes. Each one holds its own currency, rate and GST rate, saved when it is billed.
   net is before GST; total is net, GST and any amount brought forward from another invoice (which has its GST already). ---------- */
function isLive(v) { return !v.planned && !v.cancelled; }
function isCN(v) { return v.kind === "credit"; }
function ivRate(v) { return isForeign(v.cur) ? v.rate || 0 : 1; }
function ivHome(v, x) { return r2(x * ivRate(v)); }
function ivTxt(v, x) { return esc(curTxt(x, v.cur)); }
/* a foreign amount with its home value beside it */
function ivBoth(v, x) { return ivTxt(v, x) + (isForeign(v.cur) ? ' <span class="small">(' + money(ivHome(v, x)) + ")</span>" : ""); }
function ivById(k, id) { return CM(k).invoices.filter(function (v) { return v.id === id; })[0]; }
function jobOfInv(v) { return Object.keys(D.clientMoney).filter(function (k) { return (D.clientMoney[k].invoices || []).indexOf(v) >= 0; })[0]; }
function sibs(v) { var k = jobOfInv(v); return k ? CM(k).invoices : []; }
function credited(v) { return r2(sum(sibs(v), function (x) { return isCN(x) && isLive(x) && x.of === v.id ? x.total : 0; })); }
function owed(v) { return r2((v.total || 0) - credited(v)); }
/* what 1 record of money settles: the client's own currency when it is known, else what landed plus the bank's charge */
function recVal(v, r) { if (isForeign(v.cur)) return typeof r.cur === "number" ? r.cur : v.rate > 0 ? r2((r.amt + (r.charge || 0)) / v.rate) : 0; return r2(r.amt + (r.charge || 0)); }
function got(v) { return r2(sum(v.rec, function (r) { return recVal(v, r); })); }
/* the same day, amount and bank reference as a record above it: most likely 1 payment that 2 people wrote down. Both count until a person takes 1 off */
function sameMoney(a, b) { var f = function (r) { return String(r.ref || "").replace(/\s+/g, "").toLowerCase(); }; return !a.refund === !b.refund && a.date === b.date && r2(a.amt) === r2(b.amt) && !!f(a) && f(a) === f(b); }
function twiceIn(rec, x) { return rec.slice(0, rec.indexOf(x)).filter(function (y) { return sameMoney(y, x); })[0] || null; }
/* what a later invoice has already taken over from this one */
function movedOut(v) { return r2(sum(sibs(v), function (x) { return x === v || !isLive(x) ? 0 : sum(x.bf || [], function (b) { return b.from === v.id ? b.src : 0; }); })); }
function openGap(v) { return r2(gapOf(v) - movedOut(v)); }
function toMove(v) { var g = openGap(v); return g > 0.005 && restOf(v) === "final" ? g : 0; }
function offs(v) { var g = openGap(v); return g > 0.005 && restOf(v) === "none" ? g : 0; }
/* above 0 is still to come on this invoice; below 0 is paid over */
function bal(v) { return r2(openGap(v) - toMove(v) - offs(v)); }
function inPC(k, v, x) { return (v.cur || HC()) === PC(k) ? x : r2(ivHome(v, x) / PR(k)); }
/* the money of a job in 1 place: the tile, the pop-up, the quotes table foot and the check all read this.
   billed and left are in the job's price currency, before GST; the rest is in the home currency. */
function moneyIn(k) {
  var iv = CM(k).invoices.filter(isLive), inv = iv.filter(function (v) { return !isCN(v); }), budget = totals(k).budget, mixed = iv.some(function (v) { return (v.cur || HC()) !== PC(k); });
  var billed = r2(sum(iv, function (v) { return (isCN(v) ? -1 : 1) * inPC(k, v, v.net || 0); })), left = r2(budget - billed); if (mixed && Math.abs(left) <= 0.02) left = 0;
  var H = function (f) { return r2(sum(inv, function (v) { return ivHome(v, f(v)); })); };
  return { n: inv.length, billed: billed, left: left, budget: budget, landed: r2(sum(iv, received)), toCome: H(function (v) { return Math.max(0, bal(v)); }), toMove: H(toMove), over: H(function (v) { return Math.max(0, -bal(v)); }), off: H(offs) };
}
/* the 3 checks that tick themselves */
function autoCheck(k, c) {
  var last = function (vs) { return vs.reduce(function (a, v) { return a.concat(v.rec.filter(function (r) { return !r.refund; }).map(function (r) { return r.date; })); }, []).concat(CM(k).invoices.filter(function (x) { return isCN(x) && isLive(x) && vs.some(function (v) { return v.id === x.of; }); }).map(function (x) { return x.date; })).sort().pop() || ""; };
  if (c.role === "booked") { var b = itemsBookedCount(k), dn = b.all > 0 && b.done === b.all; return { done: dn, date: dn ? jl(k).filter(function (l) { return isYes(l) && !noSup(l) && l.booked; }).map(function (l) { return l.booked.date; }).sort().pop() || "" : "" }; }
  if (!canMoney()) return LIVE.known(c); /* the client's payments are hidden from this person */
  var inv = CM(k).invoices.filter(function (v) { return isLive(v) && !isCN(v); });
  if (c.role === "deposit") { var dep = inv.filter(function (v) { return v.deposit; }), dd = dep.length > 0 && !depPlan(k) && dep.every(function (v) { return bal(v) <= 0.005; }); return { done: dd, date: dd ? last(dep) : "" }; }
  if (c.role === "paid") { var m = moneyIn(k), pd = m.n > 0 && m.budget > 0 && m.left <= 0.005 && m.toCome <= 0.005 && m.toMove <= 0.005; return { done: pd, date: pd ? last(inv) : "" }; }
  return { done: !!c.done, date: c.date || "" };
}
function depPlan(k) { return CM(k).invoices.some(function (v) { return v.planned && v.deposit; }); }
/* a job has a deposit when its payment terms, or an invoice already sent, say so */
function hasDeposit(j) { var k = Object.keys(D.jobs).filter(function (x) { return D.jobs[x] === j; })[0]; return (j.terms || []).some(function (t) { return t.deposit; }) || (!!k && CM(k).invoices.some(function (v) { return v.deposit && isLive(v); })); }
function ckOff(j, c) { return !!c.off || (c.role === "deposit" && !hasDeposit(j)); }
/* what a check that ticks itself says about where it stands */
function autoSay(k, c) {
  if (c.role !== "booked" && !canMoney()) return "It ticks itself from the client's payments.";
  if (c.role === "booked") { var b = itemsBookedCount(k); return "Worked out from the quotes table: " + b.done + " of " + b.all + " confirmed items are booked. It ticks itself when all are, dated the last booking."; }
  var m = moneyIn(k);
  if (c.role === "deposit") { var ds = CM(k).invoices.filter(function (v) { return v.deposit && !v.cancelled; }); return "Worked out from Money in: " + ds.map(function (v) { return v.planned ? "the deposit is not billed yet" : esc(v.no) + " has " + money(received(v)) + " in" + (bal(v) > 0.005 ? ", " + ivTxt(v, bal(v)) + " still to come" : ""); }).join("; ") + ". It ticks itself when the deposit is settled, dated the payment that settled it."; }
  return "Worked out from Money in: " + esc(cp(Math.max(0, m.left), k)) + " still to bill and " + money(r2(m.toCome + m.toMove)) + " still to come. It ticks itself when both are 0.00, dated the last payment.";
}

/* approved changes that count in the client price but are on no variation order yet */
function noPaper(k) { return jl(k).filter(isBare); }

/* ---------- payment terms: each row is 1 invoice, planned until it is billed ---------- */
var TWHEN = { signing: "after signing", before: "before the first event day", after: "after the last event day" };
function signedOn(k) { var a = CM(k).signed.filter(function (p) { return !isVO(p); }).map(function (p) { return p.date; }).filter(Boolean).sort(); return a[0] || J(k).won || ""; }
function termDue(k, t) { var j = J(k), b = t.when === "signing" ? signedOn(k) : t.when === "before" ? jS(j) : jE(j), n = t.days || 0; return b ? addDays(b, t.when === "before" ? -n : n) : ""; }
function termWords(t) { var n = t.days || 0; return n === 0 ? (t.when === "signing" ? "on signing" : t.when === "before" ? "on the first event day" : "on the last event day") : n + " day" + (n === 1 ? "" : "s") + " " + TWHEN[t.when]; }
function termShare(t, k) { return typeof t.pct === "number" ? t.pct + "%" : cp(t.amt || 0, k); }
function termWhat(t, k) { return t.name + ", " + termShare(t, k); }
function termById(k, id) { return (J(k).terms || []).filter(function (t) { return t.id === id; })[0] || null; }
function plans(k) { return CM(k).invoices.filter(function (v) { return v.planned && !v.cancelled; }); }
/* the amount of a planned invoice, before GST, in the job's price currency. The last one takes whatever is left to bill. */
function planNet(k, v, m) {
  m = m || moneyIn(k); var ps = plans(k), T = function (x) { var t = termById(k, x.term); return !t ? 0 : typeof t.pct === "number" ? r2(m.budget * t.pct / 100) : t.amt || 0; };
  if (v !== ps[ps.length - 1]) return T(v);
  return Math.max(0, r2(m.left - sum(ps, function (x) { return x === v ? 0 : T(x); })));
}
function newIv(o) { var v = { id: nid("ci"), kind: "invoice", no: "", what: "", date: "", due: "", sent: "", po: "", billTo: "", cur: "", rate: null, gstRate: null, net: null, gst: null, total: null, bf: [], planned: false, cancelled: null, of: "", reason: "", deposit: false, term: "", file: "", rec: [], log: [] }; Object.keys(o || {}).forEach(function (k) { v[k] = o[k]; }); return v; }
/* planned invoices always follow the payment terms */
function syncPlans(k) {
  var cm = CM(k), keep = cm.invoices.filter(function (v) { return !v.planned; }), loose = cm.invoices.filter(function (v) { return v.planned && !termById(k, v.term); });
  var out = (J(k).terms || []).filter(function (t) { return !keep.some(function (v) { return v.term === t.id && isLive(v) && !isCN(v); }); }).map(function (t) {
    var v = cm.invoices.filter(function (x) { return x.planned && x.term === t.id; })[0] || newIv({ planned: true, term: t.id, what: termWhat(t, k) }); v.deposit = !!t.deposit; return v;
  });
  cm.invoices = keep.concat(loose.filter(function (v) { return !v.term; }), out);
}
var tmDraft = null;
function termLocked(k, id) { return CM(k).invoices.some(function (v) { return v.term === id && isLive(v) && !isCN(v); }); }
function termsForm() {
  var k = state.job, ts = J(k).terms || [], back = cameFrom(null);
  tmDraft = { k: k, back: back, rows: ts.map(function (t) { return { id: t.id, name: t.name, share: String(typeof t.pct === "number" ? t.pct : t.amt === null || t.amt === undefined ? "" : t.amt), unit: typeof t.pct === "number" ? "pct" : "amt", when: t.when, days: String(t.days || 0), deposit: !!t.deposit, lock: termLocked(k, t.id) }; }) };
  if (!tmDraft.rows.length) tmDraft.rows.push(tmRow("Full payment", 100));
  renderTerms("#tm_name0");
}
function tmRow(name, pctv) { return { id: "", name: name, share: pctv === null ? "" : String(pctv), unit: "pct", when: "after", days: String(D.settings.invoiceDueDays), deposit: false, lock: false }; }
function tmNet(d, r) { var x = num(r.share); return x === null ? null : r.unit === "pct" ? r2(totals(d.k).budget * x / 100) : x; }
/* what 1 row comes to: the sum with GST and the day it is due */
function tmOut(d, r) {
  var g = J(d.k).gstRate, gr = typeof g === "number" ? g : 0, n = tmNet(d, r), due = dShort(termDue(d.k, { when: r.when, days: num(r.days) || 0 }));
  return r.lock ? '<span class="badge badge-muted">Billed</span>' : n === null ? "" : "<b>" + esc(cp(r2(n * (1 + gr / 100)), d.k)) + "</b>" + (gr ? "with GST" : "") + (due ? (gr ? ", " : "") + "due " + due : "");
}
function tmSay(d) {
  var p = 0, all = true; d.rows.forEach(function (r) { if (r.unit === "pct") p = r2(p + (num(r.share) || 0)); else all = false; });
  return all ? "Shares add up to " + p + "%" : "";
}
function renderTerms(focus) {
  var d = tmDraft, k = d.k;
  var html = head("Payment terms " + jobLabel(k) + itip("1 row for each invoice. The planned invoices come from these rows. The last invoice not billed yet takes whatever is left to bill, so a change in the client price lands there. A job with no deposit row has no deposit check."), "", 'data-wide="1"') + '<div class="form" data-tmform="1">' +
    '<div class="w3-tms"><div class="w3-tm w3-tmh small" aria-hidden="true"><span>Invoice</span><span>Share</span><span>When it is due</span><span>Deposit</span><span class="num">Comes to</span><span></span></div>' + d.rows.map(function (r, i) {
      var dis = r.lock ? " disabled" : "", F = function (key, label, val, cls, extra) { return '<div class="field ' + cls + '"><label for="tm_' + key + i + '">' + label + '</label><input class="inp" id="tm_' + key + i + '" data-tm="' + key + '" data-tmi="' + i + '" value="' + esc(val) + '"' + dis + (extra || "") + "></div>"; };
      return '<div class="w3-tm">' + F("name", "Invoice", r.name, "w3-tn", ' placeholder="Deposit"') + '<div class="w3-jn">' + F("share", "Share", r.share, "", ' inputmode="decimal"') +
        '<div class="field"><label for="tm_unit' + i + '">Of what</label><select class="inp" id="tm_unit' + i + '" data-tm="unit" data-tmi="' + i + '"' + dis + ">" + optsHtml([["pct", "% of the price"], ["amt", PC(k) + ", before GST"]], r.unit) + '</select></div></div><div class="w3-jn">' + F("days", "Days", r.days, "", ' inputmode="numeric"') +
        '<div class="field w3-tw"><label for="tm_when' + i + '">Due</label><select class="inp" id="tm_when' + i + '" data-tm="when" data-tmi="' + i + '"' + dis + ">" + optsHtml(Object.keys(TWHEN).map(function (w) { return [w, "days " + TWHEN[w].replace("the ", "")]; }), r.when) + "</select></div></div>" +
        '<label class="tick small w3-td"><input type="checkbox" data-tm="deposit" data-tmi="' + i + '"' + (r.deposit ? " checked" : "") + dis + "> <span>Deposit</span></label>" +
        '<span class="small w3-tt" data-tmt="' + i + '">' + tmOut(d, r) + "</span>" +
        '<button class="btn btn-ico" type="button" data-tmdel="' + i + '" aria-label="Remove row ' + (i + 1) + '" title="' + (r.lock ? "Its invoice is billed, so the row stays" : "Remove this row") + '"' + dis + "><i class=i-x></i></button></div>";
    }).join("") + '</div><div class="k-row w3-tma"><button class="btn btn-sm" type="button" data-tmadd="1"><i class=i-plus></i>Add a row</button><span class="small" id="tm_say">' + esc(tmSay(d)) + "</span></div>" +
    '<div class="err" id="formErr" role="alert"></div><div class="form-foot sticky-foot"><button class="btn" type="button" data-close="1">Cancel</button><button class="btn btn-primary" type="button" data-tmsave="1">Save</button></div></div>';
  openDlg(html); tmDraft = d; formSave = saveTerms; if (d.back) backTo(d.back); var el = focus ? dlg.querySelector(focus) : null; if (el) el.focus();
}
function tmRead() { var d = tmDraft; dlg.querySelectorAll("[data-tm]").forEach(function (el) { d.rows[+el.dataset.tmi][el.dataset.tm] = el.type === "checkbox" ? el.checked : el.value.trim(); }); }
function tmLive() { tmRead(); var d = tmDraft; dlg.querySelectorAll("[data-tmt]").forEach(function (b) { var r = d.rows[+b.dataset.tmt]; if (!r.lock) b.innerHTML = tmOut(d, r); }); document.getElementById("tm_say").textContent = tmSay(d); }
function saveTerms() {
  tmRead(); var d = tmDraft, j = J(d.k), p = 0;
  for (var i = 0; i < d.rows.length; i++) {
    var r = d.rows[i]; if (!r.name) return err("Row " + (i + 1) + ": name the invoice, such as Deposit.");
    if (!(num(r.share) > 0)) return err(r.name + ": the share must be a number above 0."); if (num(r.days) === null || num(r.days) < 0 || num(r.days) !== Math.floor(num(r.days))) return err(r.name + ": Days must be a whole number of 0 or more.");
    if (r.unit === "pct") p = r2(p + num(r.share));
  }
  if (p > 100) return err("The shares add up to " + p + "%, more than the whole price.");
  save(); var old = clone(j.terms || []);
  /* a field that this page does not know stays on the entry; so it does on the dates of a job and on a payment */
  j.terms = d.rows.map(function (r) { return Object.assign({}, old.filter(function (x) { return r.id && x.id === r.id; })[0], { id: r.id || nid("tm"), name: r.name, pct: r.unit === "pct" ? num(r.share) : null, amt: r.unit === "pct" ? null : r2(num(r.share)), when: r.when, days: num(r.days), deposit: !!r.deposit }); });
  j.terms.forEach(function (t) { var o = old.filter(function (x) { return x.id === t.id; })[0]; if (o && termWhat(o, d.k) !== termWhat(t, d.k)) CM(d.k).invoices.forEach(function (v) { if (v.planned && v.term === t.id) v.what = termWhat(t, d.k); }); });
  CM(d.k).invoices = CM(d.k).invoices.filter(function (v) { return !(v.planned && v.term && !termById(d.k, v.term)); }); syncPlans(d.k);
  jlog(j, "Payment terms set: " + j.terms.map(function (t) { return t.name + ", " + (typeof t.pct === "number" ? t.pct + "%" : "a set amount") + ", " + termWords(t); }).join("; ")); var back = d.back; tmDraft = null; doneTo(back); toast("Payment terms saved: " + j.terms.length + " invoice" + (j.terms.length === 1 ? "" : "s") + ".");
}

/* ---------- a client invoice: bill a planned one, add one, or edit one ---------- */
var ciDraft = null;
function gstOpts(k, now) { var a = [], add = function (x) { if (typeof x === "number" && !a.some(function (o) { return o[0] === String(x); })) a.push([String(x), x ? "GST " + x + "%" : "GST 0%, zero-rated"]); }; add(J(k).gstRate); add(D.settings.gstRate); add(now); add(0); return a.concat([["", "No GST"]]); }
function clientInvForm(cid, from) {
  var k = state.job, j = J(k), isNew = cid === "new", x = isNew ? newIvDraft() : ivById(k, cid); if (!x) return; if (isCN(x)) return creditForm(cid);
  var bill = x.planned, live = !isNew && !bill, m = moneyIn(k), back = from || cameFrom(null), ps = plans(k);
  var cur = live ? x.cur || HC() : j.cur || HC(), rate = live ? x.rate : isForeign(cur) ? j.rate : null, gstR = live ? x.gstRate : j.gstRate;
  var pcNet = bill ? planNet(k, x, m) : null, net = live ? x.net : pcNet === null ? null : cur === PC(k) ? pcNet : r2(pcNet * PR(k) / (isForeign(cur) ? rate || 1 : 1));
  var tm = bill ? termById(k, x.term) : null, due = live ? x.due : tm && termDue(k, tm) >= TODAY() ? termDue(k, tm) : addDays(TODAY(), D.settings.invoiceDueDays);
  /* amounts other invoices left for the final one */
  var had = x.bf || [], bfs = CM(k).invoices.filter(function (v) { return v !== x && (toMove(v) > 0.005 || had.some(function (b) { return b.from === v.id; })); }).map(function (v) { var h = had.filter(function (b) { return b.from === v.id; })[0]; return { from: v.id, no: v.no, src: h ? h.src : toMove(v), home: ivHome(v, h ? h.src : toMove(v)), on: live ? !!h : bill ? x === ps[ps.length - 1] : !ps.length }; });
  ciDraft = { k: k, x: x, bfs: bfs, netTyped: live || net === null, pcNet: pcNet, home: net === null ? null : r2(net * (isForeign(cur) ? rate || 1 : 1)) };
  var f = [{ k: "no", label: "Invoice number", value: x.no, req: true, ph: "As printed", grp: "a" }, { k: "po", label: "Client PO number", value: x.po, grp: "a" },
    { k: "date", label: "Invoice date", type: "date", value: x.date || TODAY(), req: true, grp: "b" }, { k: "due", label: "Due", type: "date", value: due, req: true, grp: "b" }, { k: "sent", label: "Sent on", type: "date", value: x.sent, grp: "b" },
    { k: "cur", label: "Billed in", type: "select", value: cur, options: optOn("currencies", cur).map(function (c) { return [c, c]; }), grp: "c", flow: 1 }, { k: "rate", label: "Exchange rate to " + HC(), value: rate === null || rate === undefined ? "" : String(rate), grp: "c" },
    { k: "net", label: "Amount before GST", value: net === null ? "" : net.toFixed(2), req: true, grp: "c" }, { k: "gstR", label: "GST", type: "select", value: gstR === null || gstR === undefined ? "" : String(gstR), options: gstOpts(k, gstR), grp: "c" }, { k: "gst", label: "GST", type: "out", value: "", grp: "s", box: 1 }];
  if (bfs.length) f.push({ k: "bf", label: "Brought forward, GST already in it", type: "checks", grp: "s", options: bfs.map(function (b) { return [b.from, "From " + b.no, b.on, (isForeign(cur) ? HC() + " " : "") + money(b.home)]; }) });
  f.push({ k: "total", label: "Total", type: "out", value: "", cls: "keyf", grp: "s" }, { k: "what", label: "What it bills", value: x.what, ph: "Balance, 50%" }, { k: "billTo", label: "Bill to", value: x.billTo || (live ? "" : clientName(k)), more: true }, { k: "file", label: "Invoice file", type: "file", hint: x.file ? "Now: " + baseName(x.file) : "", more: true });
  formDlg(isNew ? "Add a client invoice" : bill ? "Bill it: " + esc(x.what) : "Edit client invoice " + esc(x.no), bill && x === ps[ps.length - 1] ? "The last planned invoice: the amount is all that is left to bill" : isNew ? esc(cp(Math.max(0, m.left), k)) + " of the client price is not billed yet" : "", f, "Save", saveClientInv,
    isNew ? [] : bill ? (x.rec.length ? [] : [["Delete planned invoice", function () { delPlan(k, x); }]]) : [["Cancel invoice", function () { cancelIv(k, x, back); }]]);
  ciDraft.back = back; if (back) backTo(back); ciLive(null);
}
function newIvDraft() { return { id: "", isNew: true, no: "", what: "", po: "", sent: "", billTo: "", bf: [], rec: [], log: [], kind: "invoice", planned: false, cancelled: null, deposit: false, term: "" }; }
function ciNums() {
  var d = ciDraft, g = function (id) { var el = document.getElementById("f_" + id); return el ? el.value.trim() : ""; }, fx = isForeign(g("cur")), rate = fx ? num(g("rate")) : 1, net = num(g("net")), gr = g("gstR") === "" ? null : num(g("gstR"));
  var gst = net === null ? null : r2(net * (gr || 0) / 100 + (net < 0 ? -1e-9 : 1e-9)), bf = d.bfs.filter(function (b, i) { var el = document.getElementById("f_bf_" + i); return el && el.checked; }).map(function (b) { return { from: b.from, src: b.src, amt: rate > 0 ? r2(b.home / rate) : 0 }; });
  return { fx: fx, cur: g("cur") || HC(), rate: rate, net: net, gr: gr, gst: gst, bf: bf, total: net === null ? null : r2(net + gst + sum(bf, function (b) { return b.amt; })) };
}
function ciLive(t) {
  var d = ciDraft; if (!d || !document.getElementById("o_total")) return; var ne = document.getElementById("f_net"), re = document.getElementById("f_rate");
  if (t && t.id === "f_net") d.netTyped = t.value.trim() !== "";
  var fx0 = isForeign(document.getElementById("f_cur").value); re.closest(".field").hidden = !fx0; if (fx0 && !re.value && J(d.k).cur === document.getElementById("f_cur").value) re.value = J(d.k).rate || "";
  if (t && (t.id === "f_cur" || t.id === "f_rate") && !d.netTyped && d.home !== null) { var rt = fx0 ? num(re.value) : 1; if (document.getElementById("f_cur").value === PC(d.k)) ne.value = d.pcNet.toFixed(2); else if (rt > 0) ne.value = r2(d.home / rt).toFixed(2); }
  var n = ciNums(); document.getElementById("o_gst").textContent = n.gst === null ? "" : money(n.gst);
  document.getElementById("o_total").innerHTML = n.total === null ? '<span class="small">type the amount before GST</span>' : esc(curTxt(n.total, n.cur)) + (n.fx && n.rate > 0 ? ' <span class="small">' + esc(HC()) + " " + money(r2(n.total * n.rate)) + " at " + rtx(n.rate) + "</span>" : "") + (!d.x.isNew && !d.x.planned && (d.x.cur || HC()) !== n.cur ? ' <span class="small bad-text">The figure stays ' + money(n.net) + ", now in " + esc(n.cur) + ". Check it against the paper.</span>" : "");
}
function saveClientInv(v) {
  var d = ciDraft, k = d.k, x = d.x, n = ciNums(), was = { live: !x.isNew && !x.planned, total: x.total, cur: x.cur, no: x.no, net: x.net, due: x.due, sent: x.sent, po: x.po }; if (n.net === null || n.net < 0) return "Amount before GST must be a number of 0 or more, such as 1200.50. To bill less, add a credit note.";
  if (n.fx && !(n.rate > 0)) return "Type the exchange rate: " + n.cur + " 1 = " + HC() + " how much.";
  if (v.due < v.date) return "Due cannot be before the invoice date.";
  var dup = Object.keys(D.clientMoney).some(function (z) { return CM(z).invoices.some(function (o) { return o !== x && o.no && o.no.toLowerCase() === v.no.toLowerCase(); }); }); if (dup) return "Invoice number " + v.no + " is already used.";
  if (x.rec.length && (x.cur || HC()) !== n.cur) return "Money is recorded on this invoice, so its currency stays " + (x.cur || HC()) + ".";
  if (credited(x) > n.total + 0.005) return "Credit notes of " + curTxt(credited(x), x.cur) + " reduce this invoice, so its total cannot be less.";
  var m = moneyIn(k), more = r2(inPC(k, { cur: n.cur, rate: n.rate }, n.net) - (was.live ? inPC(k, x, x.net) : 0) - m.left);
  if (more > 0.02 && !ask("This bills " + cp(more, k) + " more than the client price of " + cp(m.budget, k) + ", before GST. Save it?")) return "Change the amount, or add the approved change to the quotes table first.";
  save(); if (x.isNew) { x = newIv({}); CM(k).invoices.push(x); }
  Object.assign(x, { no: v.no, po: v.po, date: v.date, due: v.due, sent: v.sent, cur: n.cur, rate: n.fx ? n.rate : 1, gstRate: n.gr, net: r2(n.net), gst: n.gst, total: n.total, bf: n.bf, what: v.what, billTo: v.billTo, file: v.file ? v.file + " (uploaded " + dShort(TODAY()) + ")" : x.file || "", planned: false });
  if (!was.live) clog(x, "Billed, " + curTxt(x.total, x.cur) + (n.fx ? " at " + n.rate : "") + (x.sent ? ", sent " + dShort(x.sent) : ""));
  else { var ch = []; if (was.no !== x.no) ch.push("number from " + was.no + " to " + x.no); if (was.total !== x.total || (was.cur || HC()) !== x.cur) ch.push("total from " + curTxt(was.total, was.cur) + " to " + curTxt(x.total, x.cur)); if (was.due !== x.due) ch.push("due date from " + dShort(was.due) + " to " + dShort(x.due)); if ((was.sent || "") !== (x.sent || "")) ch.push(x.sent ? "sent on " + dShort(x.sent) : "sent date taken off"); if ((was.po || "") !== (x.po || "")) ch.push("PO number " + (x.po || "taken off")); clog(x, "Changed: " + (ch.join("; ") || "details")); }
  syncPlans(k); moneyFirst(k); doneTo(d.back); toast("Invoice " + x.no + " saved: " + curTxt(x.net, x.cur) + " before GST, " + curTxt(x.total, x.cur) + " to pay.");
}
/* billed invoices first, then the planned ones */
function moneyFirst(k) { var cm = CM(k); cm.invoices = cm.invoices.filter(function (v) { return !v.planned; }).concat(cm.invoices.filter(function (v) { return v.planned; })); }
function delPlan(k, x) {
  if (!ask("Delete the planned invoice \"" + x.what + "\"? Its row leaves the payment terms.")) return;
  save(); var cm = CM(k), j = J(k), b = ciDraft.back; cm.invoices.splice(cm.invoices.indexOf(x), 1); j.terms = (j.terms || []).filter(function (t) { return t.id !== x.term; }); jlog(j, "Planned invoice deleted: " + x.what); doneTo(b); toast("Planned invoice deleted.");
}
/* an invoice that was billed is cancelled, never deleted: greyed, with the reason, and it can be restored */
function cancelIv(k, x, back) {
  if (Math.abs(received(x)) > 0.005 || got(x) > 0.005) return err("Money is recorded on this invoice. Add a credit note instead, or delete the record first if it was typed by mistake.");
  if (!isCN(x) && CM(k).invoices.some(function (v) { return isCN(v) && isLive(v) && v.of === x.id; })) return err("A credit note reduces this invoice. Cancel the credit note first.");
  if (movedOut(x) > 0.005) return err("A later invoice brings an amount forward from this one. Cancel that one first.");
  formDlg("Cancel " + (isCN(x) ? "credit note " : "invoice ") + esc(x.no), "It stays on file, greyed, and counts for nothing. It can be restored.", [{ k: "why", label: "Reason", req: true, ph: "Sent to the wrong company" }], isCN(x) ? "Cancel the credit note" : "Cancel the invoice", function (v) {
    save(); if (isCN(x)) x.hadLine = !!(cnLine(x) && cnLine(x).st !== "dropped"); x.cancelled = { why: v.why, who: P(state.who), date: TODAY() }; clog(x, "Cancelled: " + v.why); if (isCN(x)) syncCN(k, x, false); syncPlans(k); moneyFirst(k); doneTo(back); toast(x.no + " is cancelled.");
  });
  if (back) backTo(back);
}
function restoreIv(k, id) {
  var x = ivById(k, id), of = isCN(x) ? ivById(k, x.of) : null; if (of && !isLive(of)) { toast("Invoice " + of.no + " is cancelled. Restore it first.", true); return; }
  if (of) { var room = r2((of.net || 0) - sum(CM(k).invoices, function (z) { return z !== x && isCN(z) && isLive(z) && z.of === of.id ? z.net : 0; })); if (x.net > room + 0.005) { toast("Invoice " + of.no + " has only " + curTxt(room, of.cur) + " before GST left to credit, so credit note " + x.no + " stays cancelled.", true); return; } }
  if (x.term && termLocked(k, x.term)) { toast("Another invoice was billed in its place, so it stays cancelled.", true); return; }
  if ((x.bf || []).some(function (b) { return toMove(ivById(k, b.from)) < b.src - 0.005; })) { toast("The amount it brought forward was since settled another way, so it stays cancelled.", true); return; }
  save(); x.cancelled = null; clog(x, "Restored"); if (isCN(x) && x.hadLine) syncCN(k, x, true); syncPlans(k); moneyFirst(k); renderAll(); moneyPop(); toast(x.no + " is restored.");
}
/* a credit note that lowers the client price carries a minus change line, so the price, the margin and what is left to bill all move with it.
   The line's paper is the credit note itself. It follows the note when the note is edited, cancelled or restored. */
function cnGo(id) {
  var l = itemById(id), x = l && l.cn ? ivById(l.job, l.cn) : null; if (!x) return false;
  if (!canMoney()) toast("This line follows credit note " + x.no + ". It is changed there.", true);
  else if (x.cancelled) toast("Credit note " + x.no + " is cancelled. Restore it under Money in, and this line comes back.", true);
  else { if (state.job !== l.job) go("job", { job: l.job }); creditForm(x.id); }
  return true;
}
function cnLine(x) { return D.items.filter(function (l) { return l.cn === x.id; })[0] || null; }
function syncCN(k, x, drop) {
  var l = cnLine(x), amt = r2(inPC(k, x, x.net || 0));
  if (!drop) { if (l && l.st !== "dropped") { l.prevSt = l.st; l.st = "dropped"; l.why = x.cancelled ? "Credit note " + x.no + " was cancelled" : "Credit note " + x.no + " no longer lowers the client price"; hist(l, l.why); } return; }
  if (!l) { l = newItem(k, { cn: x.id, basis: "price" }); D.items.push(l); hist(l, "Added by credit note " + x.no); }
  l.n = "Credit note " + x.no + ": " + x.reason; l.price = -amt; l.vo = x.no; l.st = "confirmed"; l.why = "";
  l.yes = { how: "Credit note " + x.no, date: x.date, file: x.file || "" }; l.approved = { price: -amt, q: "", sup: "", w: "", date: x.date };
}
/* a credit note reduces 1 invoice, in that invoice's currency and at its GST rate */
function creditForm(cid) {
  var k = state.job, x = cid === "new" ? null : ivById(k, cid), back = cameFrom(null), ivs = CM(k).invoices.filter(function (v) { return isLive(v) && !isCN(v); });
  if (!ivs.length) { toast("Bill an invoice first. A credit note reduces an invoice.", true); return; }
  formDlg(x ? "Edit credit note " + esc(x.no) : "Add a credit note", "It reduces what the client owes on 1 invoice" + itip("Money sent back is recorded with Record a refund."), [
    { k: "of", label: "Reduces invoice", type: "select", value: x ? x.of : ivs[ivs.length - 1].id, options: ivs.map(function (v) { return [v.id, v.no + ", " + curTxt(v.total, v.cur)]; }), ro: !!x }, { k: "no", label: "Credit note number", value: x ? x.no : "", req: true, grp: "a" }, { k: "date", label: "Date", type: "date", value: x ? x.date : TODAY(), req: true, grp: "a" },
    { k: "cnet", label: "Amount before GST", value: x ? x.net.toFixed(2) : "", req: true, grp: "a" }, { k: "cg", label: "GST", type: "out", value: "", grp: "s", box: 1 }, { k: "ct", label: "Total off the invoice", type: "out", value: "", cls: "keyf", grp: "s" },
    { k: "reason", label: "Reason", value: x ? x.reason : "", req: true, ph: "2 fewer guests on the night" }, { k: "drop", label: "The client price", type: "select", value: x && !(cnLine(x) && cnLine(x).st !== "dropped") ? "no" : "yes", options: [["yes", "Drops by this amount"], ["no", "Stays as it is: the amount is billed again later"]] }, { k: "file", label: "Credit note file", type: "file", hint: x && x.file ? "Now: " + baseName(x.file) : "" }], "Save", function (v) {
      var n = num(v.cnet), o = ivById(k, x ? x.of : v.of); if (!(n > 0)) return "Amount before GST must be a number above 0."; var free = r2((o.net || 0) - sum(CM(k).invoices, function (z) { return z !== x && isCN(z) && isLive(z) && z.of === o.id ? z.net : 0; }));
      if (n > free + 0.005) return "Invoice " + o.no + " has only " + curTxt(free, o.cur) + " before GST left to credit.";
      if (Object.keys(D.clientMoney).some(function (z) { return CM(z).invoices.some(function (y) { return y !== x && y.no && y.no.toLowerCase() === v.no.toLowerCase(); }); })) return "Number " + v.no + " is already used.";
      save(); var isN = !x, was = x ? x.total : 0; if (isN) { x = newIv({ kind: "credit", of: o.id }); CM(k).invoices.push(x); }
      var g = r2(n * (o.gstRate || 0) / 100 + 1e-9); Object.assign(x, { no: v.no, date: v.date, net: r2(n), gst: g, total: r2(n + g), cur: o.cur || HC(), rate: o.rate, gstRate: o.gstRate, reason: v.reason, what: "Credit note on " + o.no, file: v.file ? v.file + " (uploaded " + dShort(TODAY()) + ")" : x.file || "" });
      clog(x, isN ? "Added, " + curTxt(x.total, x.cur) + " off " + o.no + ": " + v.reason : was !== x.total ? "Total changed from " + curTxt(was, x.cur) + " to " + curTxt(x.total, x.cur) : "Details changed"); if (isN) clog(o, "Credit note " + x.no + " takes " + curTxt(x.total, x.cur) + " off");
      syncCN(k, x, v.drop === "yes"); moneyFirst(k); doneTo(back); toast("Credit note " + x.no + " saved: " + o.no + " is now " + curTxt(owed(o), o.cur) + (bal(o) < -0.005 ? ". It is overpaid by " + curTxt(-bal(o), o.cur) + ": record a refund if the money goes back." : "."));
    }, x ? [["Cancel credit note", function () { cancelIv(k, x, back); }]] : []);
  document.getElementById("f_cnet").dataset.cnk = k; cnLive(); if (back) backTo(back);
}
function cnLive() { var k = document.getElementById("f_cnet").dataset.cnk, o = ivById(k, document.getElementById("f_of").value), n = num(document.getElementById("f_cnet").value) || 0, g = r2(n * (o.gstRate || 0) / 100 + 1e-9); document.getElementById("o_cg").textContent = money(g); document.getElementById("o_ct").textContent = curTxt(r2(n + g), o.cur); }

/* ---------- money in, and money sent back ---------- */
var rcDraft = null;
function recvForm(cid, rid) {
  var k = state.job, v = ivById(k, cid); if (!v) return; var isNew = rid === undefined, fx = isForeign(v.cur), r = isNew ? { date: TODAY(), amt: null, cur: null, charge: 0, ref: "", note: "", file: "", rest: "due" } : v.rec.filter(function (z) { return z.id === rid; })[0]; if (!r) return;
  if (r.refund) return refundForm(cid, rid);
  /* what should still come in here; an amount already taken over by a later invoice is not asked for again */
  var due = r2(owed(v) - got(v) + (isNew ? 0 : recVal(v, r)) - movedOut(v)), back = cameFrom(null), canMove = plans(k).length > 0 || r.rest === "final";
  if (isNew && !fx && due > 0) r = Object.assign({}, r, { amt: due }); if (isNew && fx && due > 0) r = Object.assign({}, r, { cur: due });
  rcDraft = { k: k, v: v, due: due, back: back };
  var f = [{ k: "should", label: "Should receive", type: "out", value: "<b>" + ivTxt(v, Math.max(0, due)) + '</b> <button class="crumb small" type="button" data-editinv="' + v.id + '">Edit invoice</button>', cls: "keyf", grp: "a", box: 1 }, { k: "date", label: "Received on", type: "date", value: r.date, req: true, grp: fx ? "c" : "b" }];
  if (fx) f.push({ k: "rcur", label: "What they paid (" + v.cur + ")", value: typeof r.cur === "number" ? r.cur.toFixed(2) : "", grp: "c" });
  f.push({ k: "amt", label: fx ? HC() + " that landed in our bank" : "Amount received", value: r.amt === null ? "" : r.amt.toFixed(2), req: true, grp: "b" }, { k: "charge", label: "Bank charges (" + HC() + ")", value: r.charge ? r.charge.toFixed(2) : "", ph: "0.00", grp: "b" }, { k: "diff", label: "Difference", type: "out", value: "", cls: "keyf", grp: "s", box: 1 });
  if (fx) f.push({ k: "fx", label: "Exchange difference", type: "out", value: "", grp: "s" });
  f.push({ k: "rest", label: "The rest is", type: "select", value: r.rest || "due", options: [["due", "Still to come on this invoice"]].concat(canMove ? [["final", "Added to the final invoice"]] : [], [["none", "Not to be collected: a bank charge or an exchange difference"]]) },
    { k: "note", label: "Note", value: r.note || "", ph: "Why it came in short" }, { k: "ref", label: "Bank reference", value: r.ref, more: true, short: "bank reference" }, { k: "file", label: "Bank advice or screenshot", short: "bank advice", type: "file", hint: r.file ? "Now: " + baseName(r.file) : "", more: true });
  formDlg(isNew ? "Record money" : "Edit money received", esc(v.no) + (v.what ? " &middot; " + esc(v.what) : ""), f, "Save", function (x) {
    var e = needNum(x, "amt", fx ? HC() + " that landed" : "Amount received"); if (e) return e; if (!(num(x.amt) > 0)) return "The amount must be above 0. Money sent back is recorded with Record a refund.";
    if (x.charge && !(num(x.charge) >= 0)) return "Bank charges must be a number of 0 or more."; if (fx && x.rcur && !(num(x.rcur) > 0)) return "What they paid must be a number above 0, or blank if it is not known.";
    if (x.date > TODAY()) return "Received on cannot be after today."; var n = rcNums();
    if (n.d > 0.005 && !ask("This is " + curTxt(n.d, v.cur) + " more than should come in on " + v.no + ". Save it? The invoice will show as overpaid.")) return "Change the amount.";
    save(); var o = { id: isNew ? nid("r") : r.id, date: x.date, amt: r2(num(x.amt)), cur: fx && x.rcur ? r2(num(x.rcur)) : null, charge: r2(num(x.charge) || 0), ref: x.ref, note: x.note, file: x.file ? x.file + " (uploaded " + dShort(TODAY()) + ")" : r.file || "", rest: n.d < -0.005 ? x.rest : "due" };
    if (isNew) v.rec.push(o); else v.rec = v.rec.map(function (z) { return z.id === o.id ? o : z; });
    clog(v, (isNew ? "Money in: " : "Record changed: ") + (o.cur !== null ? curTxt(o.cur, v.cur) + ", " : "") + money(o.amt) + " landed on " + dShort(o.date) + (n.d < -0.005 ? "; " + curTxt(-n.d, v.cur) + " " + REST[o.rest] : "")); doneTo(back); toast("Money received saved: " + money(o.amt) + ".");
  }, isNew ? [] : [["Delete this record", function () { if (!ask("Delete this record of " + money(r.amt) + "?")) return; save(); v.rec = v.rec.filter(function (z) { return z.id !== r.id; }); clog(v, "Record deleted: " + money(r.amt) + " of " + dShort(r.date)); doneTo(back); toast("Money received record deleted."); }]]);
  if (back) backTo(back); rcLive();
}
var REST = { due: "still to come on this invoice", final: "goes on the final invoice", none: "not to be collected" };
function rcNums() {
  var d = rcDraft, g = function (id) { var el = document.getElementById("f_" + id); return el ? num(el.value) : null; }, fx = isForeign(d.v.cur), a = g("amt"), c = g("charge") || 0, rc = g("rcur");
  var val = fx ? (rc !== null ? rc : a === null ? null : recVal(d.v, { amt: a, charge: c })) : a === null ? null : r2(a + c); return { a: a, c: c, rc: rc, fx: fx, val: val, d: val === null ? 0 : r2(val - Math.max(0, d.due)) };
}
function rcLive() {
  var d = rcDraft, n = rcNums(), o = document.getElementById("o_diff"), re = document.getElementById("f_rest"), fe = document.getElementById("o_fx"); if (!o) return;
  o.innerHTML = n.val === null ? '<span class="small">worked out once you type the amount</span>' : Math.abs(n.d) < 0.005 ? "None" : n.d < 0 ? '<span class="bad-text">\u2212' + ivTxt(d.v, -n.d) + '</span> <span class="small">' + REST[re.value] + "</span>" : "+" + ivTxt(d.v, n.d) + ' <span class="small">more than should come in</span>';
  re.closest(".field").hidden = !(n.d < -0.005);
  if (fe) { var ok = n.rc > 0 && n.a > 0, df = ok ? r2(n.a + n.c - n.rc * d.v.rate) : 0; fe.innerHTML = ok ? (df < 0 ? "\u2212" : "") + money(Math.abs(df)) + ' <span class="small">The bank\'s rate is ' + ((n.a + n.c) / n.rc).toPrecision(5) + ", the invoice is at " + d.v.rate + "</span>" : '<span class="small">worked out once both amounts are typed' + (n.a > 0 ? "; until then the " + esc(HC()) + " is turned back at " + d.v.rate : "") + "</span>"; }
}
/* money sent back to the client: a minus line on the invoice it was paid on */
function refundForm(cid, rid) {
  var k = state.job, v = ivById(k, cid), back = cameFrom(null); if (isCN(v)) v = ivById(k, v.of); var r = rid ? v.rec.filter(function (z) { return z.id === rid; })[0] : null, fx = isForeign(v.cur), over = r2(-bal(v) + (r ? -recVal(v, r) : 0));
  if (over <= 0.005) { toast("Nothing is paid over on " + v.no + ", so there is nothing to refund.", true); return; }
  var f = []; if (fx) f.push({ k: "rcur", label: "Sent back (" + v.cur + ")", value: (r ? -r.cur : over).toFixed(2), req: true, grp: "a" });
  f.push({ k: "amt", label: fx ? HC() + " that left the bank" : "Amount sent back", value: r ? (-r.amt).toFixed(2) : fx ? "" : over.toFixed(2), req: true, grp: "a" }, { k: "date", label: "Paid back on", type: "date", value: r ? r.date : TODAY(), req: true, grp: "a" }, { k: "ref", label: "Bank reference", value: r ? r.ref : "", req: true, ph: "Transfer reference" }, { k: "note", label: "Note", value: r ? r.note : "" });
  formDlg(r ? "Edit refund" : "Record a refund", esc(v.no) + " is overpaid by " + ivTxt(v, over), f, "Save", function (x) {
    var a = num(x.amt), c = fx ? num(x.rcur) : a; if (!(a > 0) || !(c > 0)) return "The amount must be a number above 0."; if (c > over + 0.005) return "Only " + curTxt(over, v.cur) + " is paid over on this invoice."; if (x.date > TODAY()) return "Paid back on cannot be after today.";
    save(); var o = { id: r ? r.id : nid("r"), refund: true, date: x.date, amt: -r2(a), cur: fx ? -r2(c) : null, charge: 0, ref: x.ref, note: x.note, file: "", rest: "due" }; if (r) v.rec = v.rec.map(function (z) { return z.id === o.id ? o : z; }); else v.rec.push(o);
    clog(v, (r ? "Refund changed: " : "Refund sent back: ") + curTxt(c, v.cur) + ", ref " + x.ref); doneTo(back); toast("Refund saved: " + curTxt(c, v.cur) + ".");
  }, r ? [["Delete this refund", function () { save(); v.rec = v.rec.filter(function (z) { return z.id !== r.id; }); clog(v, "Refund deleted: " + money(-r.amt)); doneTo(back); toast("Refund deleted."); }]] : []);
  if (back) backTo(back);
}
/* 1 state on each card */
function ivState(v) {
  if (v.cancelled) return ["cancelled", "badge-muted"]; if (v.planned) return ["planned", "badge-muted"]; if (isCN(v)) return ["credit note", "badge-line"];
  var g = got(v) > 0.005; if (toMove(v) > 0.005) return ["part paid", "badge-warn"]; if (bal(v) <= 0.005) return g ? ["paid", "badge-good"] : credited(v) > 0 ? ["credited", "badge-muted"] : ["paid", "badge-good"];
  if (v.due && v.due < TODAY()) return ["late", "badge-bad"]; return g ? ["part paid", "badge-warn"] : v.sent ? ["sent", "badge-line"] : ["not sent yet", "badge-muted"];
}
function ivLog(v) { var n = (v.log || []).length, on = state.ivLog === v.id; return !n ? "" : '<button class="btn btn-sm btn-ghost" type="button" data-ivlog="' + v.id + '" aria-expanded="' + on + '">Change log (' + n + ")</button>"; }
function ivLogBox(v) { return state.ivLog !== v.id ? "" : '<div class="w3-log">' + v.log.slice().reverse().map(function (x) { return '<div class="small"><span>' + dtShort(x.at) + "</span> <span>" + esc(x.t) + " (" + esc(PL(x.who)) + ")</span></div>"; }).join("") + "</div>"; }
function ivCard(k, v, m, act) {
  var st = ivState(v), main = "btn btn-sm" + (act === v ? " btn-primary" : ""), top = function (nm) { return '<div class="c7-ih"><b>' + esc(nm) + '</b><span class="k-row"><span class="badge ' + (isLive(v) && !isCN(v) && bal(v) < -0.005 ? "badge-muted" : st[1]) + '">' + cap(st[0]) + "</span>" + (isLive(v) && !isCN(v) && bal(v) < -0.005 ? '<span class="badge badge-bad">Overpaid ' + ivTxt(v, -bal(v)) + "</span>" : "") + "</span></div>"; };
  var L = function (a, b, cls) { return '<div class="w3-l' + (cls ? " " + cls : "") + '"><span>' + a + "</span><span>" + b + "</span></div>"; }, F = function (b, a) { return '<div class="w3-l w3-rv"><span>' + b + "</span> <span>" + a + "</span></div>"; }, dots = function (a) { return a.filter(Boolean).join(" &middot; "); };
  if (v.planned) {
    var ps = plans(k), last = v === ps[ps.length - 1], t = termById(k, v.term), n = planNet(k, v, m), gr = J(k).gstRate, g = typeof gr === "number" ? r2(n * gr / 100 + 1e-9) : 0, mv = last ? CM(k).invoices.filter(function (x) { return toMove(x) > 0.005; }) : [], tt = totals(k), un = r2(sum(tt.sums, function (s) { return Math.max(0, s.left); }));
    var add = r2(sum(mv, function (x) { return ivHome(x, toMove(x)); }) / PR(k)), td = t && termDue(k, t);
    return '<div class="c7-inv planned">' + top(v.what || "Not billed yet") + (t ? '<div class="small">' + cap(dots([td ? "due " + dShort(td) : "", termWords(t)])) + "</div>" : "") + '<div class="w3-ls">' + L("Before GST" + (last ? itip("The last planned invoice: the amount is all that is left to bill.") : ""), money(n)) + L(typeof gr === "number" ? "GST " + gr + "%" : "No GST", money(g)) + mv.map(function (x) { return L("Brought forward from " + esc(x.no), money(r2(ivHome(x, toMove(x)) / PR(k)))); }).join("") + L("Total", esc(cp(r2(n + g + add), k)), "tot") + "</div>" +
      (last && un > 0.005 ? '<div class="small">Includes ' + esc(cp(un, k)) + " of a provisional sum nobody has drawn yet</div>" : "") + '<div class="c7-iact"><button class="' + main + '" type="button" data-editinv="' + v.id + '">Bill it</button></div></div>';
  }
  var body = '<div class="w3-ls">' + L("Before GST", ivTxt(v, v.net)) + L(v.gstRate === null || v.gstRate === undefined ? "No GST" : "GST " + v.gstRate + "%", ivTxt(v, v.gst)) + (v.bf || []).map(function (b) { var o = ivById(k, b.from); return L("Brought forward from " + esc(o ? o.no : "another invoice"), money(b.amt)); }).join("") + L("Total", ivTxt(v, v.total), "tot") + (isForeign(v.cur) ? L("In " + esc(HC()) + " at " + v.rate, money(ivHome(v, v.total)), "small") : "");
  if (v.cancelled) return '<div class="c7-inv w3-cx">' + top(v.no) + '<div class="small">' + esc(v.what) + "</div>" + body + '</div><div class="small">Cancelled ' + dShort(v.cancelled.date) + " by " + esc(v.cancelled.who) + ": " + esc(v.cancelled.why) + '</div><div class="c7-iact"><button class="btn btn-sm" type="button" data-ivrestore="' + v.id + '">Restore</button>' + ivLog(v) + "</div>" + ivLogBox(v) + "</div>";
  if (isCN(v)) { var o = ivById(k, v.of); return '<div class="c7-inv">' + top(v.no) + '<div class="small"><span class="w3-wh">' + esc(v.reason) + "</span>" + dots(["Reduces " + esc(o ? o.no : ""), dShort(v.date)]) + "</div>" + body + '</div><div class="c7-iact">' + (o && bal(o) < -0.005 ? '<button class="btn btn-sm" type="button" data-refund="' + o.id + '">Record a refund</button>' : "") + '<button class="btn btn-sm" type="button" data-editinv="' + v.id + '">Edit credit note</button>' + ivLog(v) + "</div>" + ivLogBox(v) + "</div>"; }
  var r = received(v), ow = owed(v), cr = credited(v), b = bal(v), mo = movedOut(v), tm = toMove(v), of = offs(v), pctR = ow > 0 ? Math.max(0, Math.min(100, got(v) / ow * 100)) : 100, fx = isForeign(v.cur);
  var sub = '<span class="w3-wh">' + esc(v.what) + "</span>" + dots([v.sent ? "Sent " + dShort(v.sent) : "Dated " + dShort(v.date), v.due ? "Due " + dShort(v.due) : "", v.po ? "PO " + esc(v.po) : "", v.billTo ? "Bill to " + esc(v.billTo) : ""]);
  body += (cr ? L("Credit notes", "\u2212" + money(cr)) + L("Should receive", ivTxt(v, ow), "tot") : "") + "</div>";
  var notes = v.rec.map(function (x) { return x.note; }).filter(Boolean).map(esc).join("; "), to = CM(k).invoices.filter(function (x) { return isLive(x) && (x.bf || []).some(function (z) { return z.from === v.id; }); })[0];
  var rows = v.rec.map(function (x) { return '<div class="c7-ipay"><span class="w3-rd">' + (x.refund ? "Sent back " : "Received ") + dShort(x.date) + '<button class="btn btn-ico" type="button" data-editrec="' + v.id + ":" + x.id + '" title="Edit this record" aria-label="Edit the ' + dShort(x.date) + ' record"><i class=i-edit></i></button></span><b>' + (fx ? '<span class="w3-cu">' + esc(HC()) + "</span> " : "") + (x.refund ? "\u2212" + money(-x.amt) : money(x.amt)) + "</b>" + (function (d) { return d ? '<span class="small">' + d + "</span>" : ""; })(dots([typeof x.cur === "number" ? esc(curTxt(Math.abs(x.cur), v.cur)) + " paid" : "", x.charge ? "Bank charge " + money(x.charge) : "", x.ref ? "Ref " + esc(x.ref) : ""])) + (twiceIn(v.rec, x) ? '<span class="small bad-text" data-twice="' + x.id + '">Same day, amount and reference as the record above. If it is 1 payment, open this one and delete it.</span>' : "") + "</div>"; }).join("") + (v.rec.length > 1 ? L("Received in all", (fx ? '<span class="w3-cu">' + esc(HC()) + "</span> " : "") + money(r)) : "") +
    (b > 0.005 ? L("Still to come", ivBoth(v, b), "w3-due") : "") + (tm > 0.005 ? F(ivBoth(v, tm), "Short, goes on the final invoice") : "") + (mo > 0.005 && to ? F(ivBoth(v, mo), "Moved to " + esc(to.no)) : "") + (of > 0.005 ? F(ivBoth(v, of), "Not to be collected") : "");
  return '<div class="c7-inv">' + top(v.no) + '<div class="small">' + sub + "</div>" + body + '<div class="c7-ibar" role="img" title="' + pctR.toFixed(0) + '% received" aria-label="Received ' + pctR.toFixed(0) + '% of it"><span style="width:' + pctR.toFixed(1) + '%"></span></div>' + (rows ? '<div class="c7-ipays">' + rows + "</div>" : "") + (notes ? '<div class="small">' + notes + "</div>" : "") +
    '<div class="c7-iact">' + (b > 0.005 ? '<button class="' + main + '" type="button" data-recv="' + v.id + '" aria-label="Record money received on ' + esc(v.no) + '">Record money</button>' : "") + (b < -0.005 ? '<button class="' + main + '" type="button" data-refund="' + v.id + '">Record a refund</button>' : "") + '<button class="btn btn-sm" type="button" data-editinv="' + v.id + '" aria-label="Edit invoice ' + esc(v.no) + '">Edit invoice</button>' + ivLog(v) + "</div>" + ivLogBox(v) + "</div>";
}
/* the words under the Money in number */
function moneySay(k, m) {
  if (!m.n) return "Nothing billed yet." + (m.budget > 0.005 ? " Still to bill " + esc(cp(m.left, k)) + "." : "");
  return "Billed " + esc(cp(m.billed, k)) + " of " + esc(cp(m.budget, k)) + " before GST." + (m.toCome > 0.005 ? " Still to come " + money(m.toCome) + "." : "") + (m.toMove > 0.005 ? ' <span class="bad-text">Short ' + money(m.toMove) + "</span>, goes on the final invoice." : "") + (m.off > 0.005 ? " Not collected " + money(m.off) + "." : "") + (m.over > 0.005 ? ' <span class="bad-text">Overpaid ' + money(m.over) + ".</span>" : "") + (m.left > 0.005 ? " Still to bill " + esc(cp(m.left, k)) + "." : m.left < -0.005 ? ' <span class="bad-text">Billed ' + esc(cp(-m.left, k)) + " over the client price.</span>" : m.toCome + m.toMove <= 0.005 ? " All billed and paid." : " All billed.");
}
function moneyDetail() {
  var k = state.job, j = J(k), m = moneyIn(k), ts = j.terms || [], cm = CM(k), C = function (x) { return esc(cp(x, k)); };
  var F = function (a, b, c, bad) { return '<div class="w3-fig"><span>' + a + '</span><b class="' + (bad ? "bad-text" : "") + '">' + b + "</b><span>" + c + "</span></div>"; };
  /* the 1 invoice to act on now: money is late or still to come, or a refund is due; else the next one to bill */
  var live = cm.invoices.filter(function (v) { return isLive(v) && !isCN(v); }), act = live.filter(function (v) { return ivState(v)[0] === "late"; })[0] || live.filter(function (v) { return Math.abs(bal(v)) > 0.005; })[0] || plans(k)[0] || null;
  return head("Money in " + jobLabel(k), "", 'data-wide="1" data-moneypop="1"') +
    '<div class="w3-figs">' + F("Billed", C(m.billed), "of " + C(m.budget) + " before GST") + F("Received", (isForeign(PC(k)) ? esc(HC()) + " " : "") + money(m.landed), "with GST, in " + esc(HC())) + (m.toCome > 0.005 ? F("Still to come", money(m.toCome), "with GST") : "") + (m.toMove > 0.005 ? F("Short", money(m.toMove), "goes on the final invoice", true) : "") + (m.over > 0.005 ? F("Overpaid", money(m.over), "with GST", true) : "") + (m.off > 0.005 ? F("Not collected", money(m.off), "with GST") : "") + (m.left > 0.005 ? F("Still to bill", C(m.left), "before GST") : m.left < -0.005 ? F("Billed too much", C(-m.left), "over the client price", true) : "") + "</div>" +
    '<div class="w3-tline"><div><b>Payment terms</b>' + (ts.length ? '<ul>' + ts.map(function (t) { return "<li><span>" + esc(t.name) + " " + esc(termShare(t, k)) + "</span> " + termWords(t) + (t.deposit && !/deposit/i.test(t.name) ? ", deposit" : "") + "</li>"; }).join("") + "</ul>" : '<div class="small">None set yet. The planned invoices come from them.</div>') + '</div><button class="btn btn-sm" type="button" data-terms="1">' + (ts.length ? "Edit payment terms" : "Set the payment terms") + "</button></div>" +
    (cm.invoices.length ? '<div class="c7-invs">' + cm.invoices.map(function (v) { return ivCard(k, v, m, act); }).join("") + "</div>" : '<div class="empty"><i class=i-receipt></i>No invoice yet.</div>') +
    '<div class="row-actions"><button class="btn btn-sm" type="button" data-clientinv="new"><i class=i-plus></i>Add an invoice</button><button class="btn btn-sm" type="button" data-credit="new"><i class=i-plus></i>Add a credit note</button></div>';
}
/* ---------- clicks and typing of the money forms ---------- */
function w3Click(t) {
  var x, busy = function () { if (itemDraft && draftDirty()) { err("Save or cancel your changes to this item first."); return true; } return false; };
  if ((x = t.closest("[data-openinv]"))) { var ov = supInvById(x.dataset.openinv); if (!ov) return true; closeSearch(true); if (state.view !== "job" || state.job !== ov.job) { if (!x.dataset.fromcard) { closeDlg(); go("job", { job: ov.job, tab: "quotes" }); } } supInvForm(ov.id, { back: cameFrom(t) }); return true; }
  if ((x = t.closest("[data-editinvl]"))) { if (busy()) return true; supInvForm(x.dataset.editinvl, { back: cameFrom(t) }); return true; }
  if ((x = t.closest("[data-payinv]"))) { if (busy()) return true; supPayForm(x.dataset.payinv, "new", cameFrom(t)); return true; }
  if ((x = t.closest("[data-editpay]"))) { if (busy()) return true; var ep = x.dataset.editpay.split(":"); supPayForm(ep[0], ep[1], siDraft && dlg.querySelector("[data-siform]") ? siDraft.back : cameFrom(t)); return true; }
  if ((x = t.closest("[data-iadd]"))) { if (!itemDraft || itemDraft.id === "new") { err("Add the item first, then its supplier invoice."); return true; } if (busy()) return true; supInvForm("new", { item: itemDraft.id, back: cameFrom(t) }); return true; }
  if (t.closest("[data-sinew]")) { supInvForm("new", { job: state.job, back: cameFrom(t) }); return true; }
  if (t.closest("[data-sisave]")) { saveSupInv(); return true; }
  if (t.closest("[data-sidel]")) { delSupInv(); return true; }
  if (t.closest("[data-terms]")) { termsForm(); return true; }
  if (t.closest("[data-tmadd]")) { tmRead(); tmDraft.rows.push(tmRow("", null)); renderTerms("#tm_name" + (tmDraft.rows.length - 1)); return true; }
  if ((x = t.closest("[data-tmdel]"))) { tmRead(); tmDraft.rows.splice(+x.dataset.tmdel, 1); renderTerms(""); return true; }
  if (t.closest("[data-tmsave]")) { saveTerms(); return true; }
  if ((x = t.closest("[data-clientinv]"))) { clientInvForm("new"); return true; }
  if ((x = t.closest("[data-editinv]"))) { clientInvForm(x.dataset.editinv, rcDraft && inForm("#o_should") ? rcDraft.back : null); return true; }
  if ((x = t.closest("[data-credit]"))) { creditForm(x.dataset.credit); return true; }
  if ((x = t.closest("[data-refund]"))) { refundForm(x.dataset.refund); return true; }
  if ((x = t.closest("[data-ivrestore]"))) { restoreIv(state.job, x.dataset.ivrestore); return true; }
  if ((x = t.closest("[data-ivlog]"))) { state.ivLog = state.ivLog === x.dataset.ivlog ? "" : x.dataset.ivlog; moneyPop(); return true; }
  if (itemDraft && (x = t.closest('[data-flag="nc"]'))) { readDraft(); itemDraft.v.nc = !itemDraft.v.nc; if (itemDraft.v.nc) { itemDraft.v.own = false; itemDraft.v.prov = ""; } renderItemDlg({ tab: 0 }); var nb = dlg.querySelector('[data-flag="nc"]'); if (nb) nb.focus(); return true; }
  return false;
}
function w3Input(t) {
  if (!dlg.contains(t)) return false;
  if (siDraft && inForm("[data-siform]") && (t.dataset.siamt || t.dataset.sion || t.id === "si_gst" || t.id === "si_rate")) { siLive(t); return true; }
  if (tmDraft && inForm("[data-tmform]") && t.dataset.tm) { tmLive(); return true; }
  if (t.id === "f_net" || t.id === "f_rate" || (t.id === "f_gstR") || /^f_bf_/.test(t.id)) { ciLive(t); return true; }
  if (document.getElementById("f_cnet") && (t.id === "f_cnet" || t.id === "f_of")) { cnLive(); return true; }
  if (rcDraft && document.getElementById("f_rest") && ["f_amt", "f_rcur", "f_charge", "f_rest"].indexOf(t.id) >= 0) { rcLive(); return true; }
  var fa = document.getElementById("f_amt"); if (fa && fa.dataset.payfx && (t.id === "f_amt" || t.id === "f_home")) { payFx(supInvById(fa.dataset.payfx)); return true; }
  return false;
}
function w3Change(t) {
  if (!dlg.contains(t)) return false;
  if (siDraft && inForm("[data-siform]")) {
    if (t.id === "si_sup") { siRead(); siDraft.sup = t.value; siStart(siDraft); renderSupInv("#si_no"); return true; }
    if (t.id === "si_cur") { siRead(); siDraft.cur = t.value; siDraft.rate = ""; siDraft.gstTyped = false; var qz = siCands(siDraft).map(picked).filter(function (q) { return q && q.cur === t.value; })[0]; if (qz && qz.rate > 0) siDraft.rate = String(qz.rate); siDraft.rows = siDraft.rows.map(function (r) { return siRow(siDraft, itemById(r.item), r.on); }); renderSupInv("#si_cur"); return true; }
    if (t.id === "si_gr") { siRead(); siDraft.gstRate = t.value === "r" ? (typeof siDraft.gstRate === "number" ? siDraft.gstRate : D.settings.gstRate) : null; siDraft.gstTyped = false; siDraft.gst = ""; renderSupInv("#si_gr"); return true; }
    if (t.id === "si_more" && t.value) { siRead(); siDraft.rows.push(siRow(siDraft, itemById(t.value), true)); renderSupInv("#si_a" + (siDraft.rows.length - 1)); return true; }
    if (t.dataset.sion || t.dataset.siamt) { siLive(t); return true; }
    return false;
  }
  if (t.id === "f_cur" && document.getElementById("o_total")) { ciLive(t); return true; }
  return w3Input(t);
}
/* ---------- data from version 6: supplier invoices leave the items, client invoices split out their GST, 2 more checks tick themselves ---------- */
function upgradeData(o) {
  if (!o || !Array.isArray(o.items) || !o.settings) return o;
  var H = o.settings.homeCur || "", N = function (p) { return p + (o.nextId++); }, R2 = function (x) { return Math.round(x * 100) / 100; }, fx = function (c) { return !!c && c !== H; };
  if (!Array.isArray(o.supInv)) o.supInv = [];
  /* files saved before 23 Dec 2026 hold a "Jobs at a glance" list. All jobs does that work now, so the list and its job cards go; a card a person wrote on moves to Do */
  var og = (o.lists || []).filter(function (L) { return L && L.role === "glance"; })[0];
  if (og) {
    var odo = (o.lists.filter(function (L) { return L.role === "do"; })[0] || {}).name;
    o.lists = o.lists.filter(function (L) { return L !== og; });
    o.cards = (o.cards || []).filter(function (c) { if (c.list !== og.name) return true; if (!odo || !["steps", "comments", "files", "members", "desc"].some(function (k) { return (c[k] || []).length; })) return false; c.list = odo; return true; });
    o.cards.forEach(function (c) { if (c.prev === og.name) c.prev = odo || ""; });
  }
  if (o.template && Array.isArray(o.template.baseLists)) o.template.baseLists = o.template.baseLists.filter(function (L) { return !L || L.role !== "glance"; });
  o.items.forEach(function (l) {
    (l.inv || []).forEach(function (v) {
      var a = typeof v.amt === "number" ? v.amt : 0, q = (l.costs || []).filter(function (x) { return x.id === l.pick; })[0];
      o.supInv.push({ id: v.id, job: l.job, sup: v.sup || (q ? q.sup : "") || "", no: v.no || "", date: v.date || "", due: v.due || "", cur: H, rate: 1, gstRate: null, net: a, gst: 0, total: a, last: !!v.last, note: v.note || "", file: v.file || "", payCard: v.payCard || "", lines: [{ id: N("vl"), item: l.id, amt: a }], pays: (v.pays || []).map(function (p) { return { id: p.id || N("y"), date: p.date, amt: p.amt, home: p.amt, who: p.who || "", ref: p.ref || "", file: p.file || "" }; }), log: [] });
    });
    delete l.inv; l.nc = !!l.nc;
  });
  Object.keys(o.jobs || {}).forEach(function (k) {
    var j = o.jobs[k], old = j.priceCur === undefined && !(o.version >= 7); if (j.priceCur === undefined) j.priceCur = ""; if (!Array.isArray(j.terms)) j.terms = [];
    /* before version 7 every client price was typed in the home currency */
    if (old) j.priceCur = fx(j.cur) ? "home" : "";
    var cm = (o.clientMoney || {})[k], ivs = cm && cm.invoices ? cm.invoices : [], fresh = ivs.filter(function (v) { return v.total === undefined; });
    fresh.forEach(function (v) {
      var amt = typeof v.amt === "number" ? v.amt : null, foreign = fx(v.cur) && v.rate > 0, tot = amt === null ? null : foreign ? (typeof v.curAmt === "number" ? v.curAmt : R2(amt / v.rate)) : amt, g = typeof v.gstRate === "number" ? v.gstRate : null;
      v.kind = "invoice"; v.planned = !!v.planned; v.rec = (v.rec || []).map(function (r) { return { id: r.id || N("r"), date: r.date, amt: r.amt, cur: null, charge: 0, ref: r.ref || "", note: r.note || "", file: r.file || "", rest: v.final ? "due" : r.rest === "writeoff" ? "none" : r.rest || "final" }; });
      v.bf = []; v.sent = v.sent || ""; v.po = v.po || ""; v.billTo = v.billTo || ""; v.cancelled = null; v.of = ""; v.reason = ""; v.log = []; v.term = v.term || ""; v.file = v.file || ""; v.deposit = !!v.deposit;
      if (v.planned) { v.net = v.gst = v.total = null; v.cur = ""; v.rate = null; v.gstRate = null; }
      else { v.cur = foreign ? v.cur : H; v.rate = foreign ? v.rate : 1; v.gstRate = g; v.total = tot || 0; v.net = R2(v.total / (1 + (g || 0) / 100)); v.gst = R2(v.total - v.net); }
      delete v.amt; delete v.curAmt;
    });
    /* a final invoice already billed keeps the amounts that moved to it, now written down as lines */
    fresh.forEach(function (v) { if (v.final && !v.planned) fresh.forEach(function (x) { if (x === v || x.planned) return; var rt = fx(x.cur) ? x.rate : 1, lr = x.rec[x.rec.length - 1], gap = R2(x.total - x.rec.reduce(function (t, r) { return t + r.amt; }, 0) / rt); if (lr && lr.rest === "final" && gap > 0.005) { var b = { from: x.id, src: gap, amt: R2(gap * rt / (fx(v.cur) ? v.rate : 1)) }; v.bf.push(b); v.total = R2(v.total + b.amt); } }); });
    fresh.forEach(function (v) { delete v.final; });
    (j.checks || []).forEach(function (c) {
      if (c.t === "Client paid in full" && !c.role) c.role = "paid";
      if ((c.role === "deposit" || c.role === "paid") && !c.auto) {
        c.auto = true; var dep = ivs.filter(function (v) { return v.deposit && !v.planned; });
        /* a tick the money already explains is worked out from now on; any other tick stays, as set by hand */
        if (c.done && !c.manual && !(c.role === "deposit" && dep.length && dep.every(function (v) { return v.rec.length; }))) c.manual = { done: true, date: c.date || "", why: c.note || "Ticked before the app worked this out", who: c.who || "" };
        c.done = false; c.date = ""; c.who = "";
      }
    });
  });
  ((o.template || {}).checks || []).forEach(function (c) { if (c.t === "Client paid in full" && !c.role) c.role = "paid"; });
  o.version = 7; return o;
}
/* end of wave 3 */

/* ---------- cards ---------- */
function cardById(id) { return D.cards.filter(function (x) { return x.id === id; })[0]; }
function live(c) { return c.list !== ARCH && (!c.job || (J(c.job) && !J(c.job).archived && shownJob(c.job))); }
function isDone(c) { return c.list === DONE; }
function nextDue(c) {
  var open = c.steps.filter(function (s) { return !stepOff(s) && s.due; }).map(function (s) { return s.due; }).sort();
  if (!c.due) return open[0] || "";
  return open.length && open[0] < c.due ? open[0] : c.due;
}
function isLate(c) { var d = nextDue(c); return live(c) && !isDone(c) && !!d && d < TODAY(); }
function jobCards(job) { return D.cards.filter(function (c) { return c.job === job && live(c); }); }
/* a Payment card always follows its invoice: made if missing, title and date kept in step, Pay while money is owed (syncPayCard) */
/* its title: the kind may be changed on the card like on any other; the words after it follow the invoice */
function payTitle(v, pc) {
  var was = pc ? kindOf(pc) || (/^Payment:/.test(pc.title) ? "Payment" : "") : autoKind("pay");
  return (was ? was + ": " : "") + (/^pay\b/i.test(was) ? "" : was ? "pay " : "Pay ") + supNm(v) + " invoice " + v.no + " | " + (v.due ? dShort(v.due) : "no pay-by date");
}
function syncPayCard(v) {
  var pc = v.payCard && cardById(v.payCard), sn = supNm(v), title = payTitle(v, pc);
  if (!pc) { if (!invOpen(v)) return; pc = makeCard({ job: v.job, list: LR("pay"), title: title, due: v.due || "", asked: sn + ", invoice " + v.no + ", " + dShort(v.date), owner: state.who }); v.payCard = pc.id; }
  pc.title = title; pc.due = v.due || ""; pc.job = v.job;
  if (pc.list !== ARCH) { if (invOpen(v)) { if (pc.list === DONE) cardTo(pc, LR("pay"), "money is owed again"); } else cardTo(pc, DONE, "its invoice is paid"); }
}
/* overdue: a late card counts once; a late step counts only when its card is not already late */
function overdue(job) {
  var out = [], t = TODAY();
  jobCards(job).forEach(function (c) {
    if (isDone(c)) return;
    if (isLate(c)) { out.push(nextDue(c)); return; }
    c.steps.forEach(function (s) { if (!stepOff(s) && s.due && s.due < t) out.push(s.due); });
  });
  return out.sort();
}

/* ---------- money totals ---------- */

/* ---------- state, navigation ---------- */
var state = { view: "jobs", job: "", tab: "quotes", filter: "all", who: "", showAllWarn: false, supQ: "" };
var openLines = {}, openLog = {};
function go(view, opts) {
  if (!canView(view === "job" ? "jobs" : view)) view = "mine"; closeSearch(true);
  state.view = view; if (opts) Object.assign(state, opts);
  if (view === "job" && (!J(state.job) || J(state.job).archived)) { state.view = view = "jobs"; }
  document.querySelectorAll(".view").forEach(function (v) { v.classList.toggle("is-active", v.id === "v-" + view); });
  document.querySelectorAll(".nav-btn").forEach(function (b) { b.classList.toggle("is-active", b.dataset.go === view); });
  if (view === "suppliers" && !(opts && opts.sup)) state.sup = "";
  renderAll(); window.scrollTo(0, 0);
}
function crumbs() {
  var names = VIEWS;
  var el = document.getElementById("crumbs");
  if (state.view === "job" && J(state.job)) el.innerHTML = '<button class="crumb" type="button" data-go="jobs">All jobs</button><i class=i-right></i><h1>' + jobLabel(state.job, "", true) + "</h1>";
  else if (state.view === "suppliers" && state.sup && shownSup(state.sup)) el.innerHTML = '<button class="crumb" type="button" data-supback="1"><i class="i-left s-bk"></i>Suppliers</button><i class=i-right></i><h1>' + esc(D.suppliers[state.sup].name) + "</h1>";
  else el.innerHTML = "<h1>" + names[state.view] + "</h1>";
}

/* ---------- undo (last 20 changes) and toast ---------- */
var undoStack = [], toastTimer = null;
/* undo takes back your own last change only: each step remembers who made it */
function save() { undoStack.push(LIVE.mark({ who: state.who })); if (undoStack.length > 20) undoStack.shift(); var u = document.getElementById("undoTop"); if (u) u.disabled = false; }
function undo() {
  if (!undoStack.length) return;
  if (!myUndo()) { toast("The last change was " + P(undoStack[undoStack.length - 1].who) + "'s. Undo takes back only your own last change.", true); return; }
  LIVE.scan(); var ue = undoStack.pop(), kept = LIVE.takeBack(ue);
  document.getElementById("toast").classList.remove("show"); closeDlg();
  if (state.view === "job" && !(J(state.job) && !J(state.job).archived)) go("jobs"); else renderAll();
  toast(kept || "Undone.", true);
}
function toast(msg, noUndo, draft) {
  document.getElementById("toastText").textContent = msg;
  document.getElementById("undoBtn").hidden = !!noUndo || !myUndo();
  var db = document.getElementById("draftBtn"); if (db) db.hidden = !draft;
  var t = document.getElementById("toast"); t.classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.remove("show"); }, 6000);
}
/* a file's own name, without its folder or the upload stamp */
function baseName(p) { return String(p || "").replace(/ \(uploaded [^)]*\)$/, "").split("/").pop(); }

/* ---------- Needs attention: every rule, written out ---------- */
var RULES = [
  ["Client paid less than billed", "Less money came in than the invoice asks for. It turns grey once someone writes why."],
  ["Client invoice overdue", "A billed invoice is past its due date and money is still owed on it."],
  ["Supplier quote runs out", "The picked quote's valid-until date has passed, or is within {quoteWarnDays} days, and the item is not booked."],
  ["Supplier invoice before the client's yes", "A supplier invoice is dated before the client said yes."],
  ["Supplier invoice due", "An unpaid invoice is due within {payWarnDays} days or late, or has no pay-by date or no Payment card."],
  ["Cost missing or not final", "No cost on file, or the cost is an estimate."],
  ["Order or book by", "The item's order-by date is within {orderWarnDays} days or passed, and it is not booked."],
  ["Late cards", "A card, or a step on it, is past its date."],
  ["Late dates on the job", "A check is past its date, or the job's current stage or a later one is past its date."],
  ["Deposit not cleared", "We booked or paid a supplier before the deposit came in, or the deposit check is ticked with no money recorded."],
  ["No written yes", "A change is marked confirmed with no written yes on file."],
  ["No client price", "An item that is not dropped has no client price."],
  ["The client price needs a look", "A provisional sum is overdrawn, a dropped item is still in the price, or an approved change is not on a variation order."],
  ["Negative margin", "An item costs us more than we charge."],
  ["Quote date differs", "The date a quote covers differs from the date the item is needed."],
  ["Proof waiting", "No answer to a proof for {proofHours} hours. It counts as approved, so check it."],
  ["Nobody owns it", "An item still needs work but has no open task card."],
  ["Added by a person", "Someone added the warning by hand."],
  ["Pick differs from the client's yes", "The client said yes to one option or quote, and a different one is picked now."],
  ["Quote quantity differs", "The number a quote covers differs from the item's How many."],
  ["Client billed or paid too much", "We billed more than the client price, or more came in than an invoice asks for."],
  ["Low margin", "An item earns less than {marginWarn}% of its price. Hotel lines and our own staff are left out."],
  ["Planned invoice not sent", "An invoice in the payment terms is past its date and has not gone out."],
  ["No booking confirmation", "An item is booked and not paid yet, and no confirmation file is on it."]];
/* a person without the client-price tick does not get the warnings that read out client money */
var MONEY_RULES = [0, 1, 11, 12, 13, 20, 21, 22];
function ruleText(i) { return RULES[i][1].replace(/\{(\w+)\}/g, function (m, k) { var x = D.settings[k]; return x === undefined || x === null ? "(not set)" : x; }); }
function problems(k) {
  var out = [], t = TODAY(), j = J(k), s = D.settings;
  /* name: the words for a card made from it, when the row itself holds client money */
  function add(rule, key, text, fix, grey, name) { out.push({ rule: rule, key: key, t: text, fix: fix, grey: !!grey, name: name || "" }); }
  var depInv = CM(k).invoices.filter(function (v) { return v.deposit && !v.planned; })[0];
  CM(k).invoices.forEach(function (v) {
    if (!isLive(v) || isCN(v)) return;
    var r = received(v), gap = openGap(v), b = bal(v), rest = restOf(v), last = lastRec(v), late = v.due && v.due < t && b > 0.005;
    if (r > 0.005 && gap > 0.005 && !late) {
      var why = v.rec.map(function (x) { return x.note; }).filter(Boolean).join("; "), hg = ivHome(v, gap), part = rest === "due";
      add(0, (part ? "partdue:" : "short:") + v.id + ":" + hg + ":" + rest + ":" + (why ? "n" : ""), esc(v.no) + (part ? " is part paid: " + money(hg) + " is still to come" : " is short by " + money(hg)) + ". " + (why ? "Note: " + esc(why) + ". " : "") + (part ? (v.due ? "It is due by " + dShort(v.due) + "." : "") : rest === "none" ? "The rest is not to be collected." : "It moves to the final invoice.") + (why ? "" : " No reason noted yet."), { rec: v.id + ":" + last.id, label: "Edit record" }, !!why);
    }
    if (late) add(1, "late:" + v.id + ":" + v.due, esc(v.no) + " was due " + dShort(v.due) + "; " + money(ivHome(v, b)) + " still to come.", { recNew: v.id });
    if (b < -0.005) add(20, "over:" + v.id + ":" + ivHome(v, -b), esc(v.no) + " is overpaid by " + ivTxt(v, -b) + ". Record a refund when it goes back.", { refund: v.id });
  });
  var mi = moneyIn(k); if (mi.n && mi.left < -0.02) add(20, "overbill:" + mi.left, "The client invoices add up to " + esc(cp(mi.billed, k)) + ", " + esc(cp(-mi.left, k)) + " more than the client price of " + esc(cp(mi.budget, k)) + ", before GST.", { kpi: "money", label: "Open Money in" });
  var dep = depCheck(k), depIdx = dep ? j.checks.indexOf(dep) : -1, depLbl = dep ? "Open \"" + esc(dep.t) + "\"" : "";
  if (canMoney() && dep && checkDone(k, dep) && depInv && received(depInv) <= 0 && bal(depInv) > 0.005) add(9, "depnomoney:" + depInv.id, '"' + esc(dep.t) + '" is ticked, but no money is recorded on the deposit invoice ' + esc(depInv.no) + ".", { check: depIdx, label: depLbl });
  var depOk = !!dep && checkDone(k, dep), depOn = dep ? checkDate(k, dep) : "", before = function (d) { return dep && !ckUnknown(k, dep) && (!depOk || (depOn && d && d < depOn)); };
  /* 1 supplier invoice can cover several items, so it is checked once; money owed to suppliers counts even on a dropped item */
  supInvs(k).forEach(function (v) {
    var its = invItems(v), nm = its.map(function (l) { return esc(l.n); }).join(" and "), early = its.filter(function (l) { return !l.nc && !l.own && (!l.yes || v.date < l.yes.date); }), who = esc(supNm(v)), eb = { inv: v.id, label: "Edit invoice" };
    if (early.length) add(3, "invyes:" + v.id, who + " invoice " + esc(v.no) + " (" + esc(curTxt(v.total, v.cur)) + ", " + dShort(v.date) + ") came before the client's yes to " + early.map(function (l) { return esc(l.n) + (l.st === "dropped" ? " (the item is now dropped)" : ""); }).join(" and ") + ".", eb);
    if (invOpen(v)) {
      if (!v.due) add(4, "nodue:" + v.id, "Supplier invoice " + esc(v.no) + " for " + nm + " has no pay-by date.", eb);
      else if (days(t, v.due) <= s.payWarnDays) add(4, "due:" + v.id + ":" + v.due, "Supplier invoice " + esc(v.no) + " for " + nm + (v.due < t ? " was due " : " is due ") + dShort(v.due) + ".", { payinv: v.id });
      var pc = v.payCard && cardById(v.payCard); if (!pc || pc.list === ARCH) add(4, "nopaycard:" + v.id, "Supplier invoice " + esc(v.no) + " for " + nm + " has no Payment card. Save the invoice to make one.", eb);
    }
    if (dep) v.pays.forEach(function (py) { if (before(py.date)) add(9, "deppay:" + py.id, who + " was paid " + esc(curTxt(py.amt, v.cur)) + " on " + esc(v.no) + " (" + dShort(py.date) + ") before the deposit cleared" + (depOk ? " (" + dShort(depOn) + ")" : "") + ".", { check: depIdx, label: depLbl }); });
  });
  jl(k).forEach(function (l) {
    var q = picked(l), m = q ? qMain(q) : null, c = lineCost(l), p = linePrice(l);
    if (l.st === "dropped") return;
    if (m && m.valid && !l.booked) { var dv = days(t, m.valid); if (dv <= s.quoteWarnDays) add(2, "valid:" + m.id + ":" + m.valid, esc(supName(q)) + " quote for " + esc(l.n) + (dv < 0 ? " ran out on " : " runs out on ") + dShort(m.valid) + ".", { item: l.id, focus: "valid", q: m.id, label: "Edit quote date" }); }
    if (l.est && !noSup(l)) add(5, "recheck:" + l.id + ":" + (l.recheck || ""), "The cost of " + esc(l.n) + " is an estimate" + (l.recheck ? ": " + esc(l.recheck) : "."), { item: l.id, focus: "est", label: "Edit cost" });
    if (l.orderBy && !l.booked) { var od = days(t, l.orderBy); if (od <= s.orderWarnDays) add(6, "order:" + l.id + ":" + l.orderBy, esc(l.n) + (od < 0 ? " should have been ordered by " : " must be ordered by ") + dShort(l.orderBy) + ".", { item: l.id, focus: "orderBy", label: "Edit order date" }); }
    if (dep && l.booked && before(l.booked.date)) add(9, "depbook:" + l.id + ":" + l.booked.date, esc(l.n) + " was booked " + dShort(l.booked.date) + ", before the deposit cleared" + (depOk ? " (" + dShort(depOn) + ")" : "") + (l.booked.exception ? ". Why: " + esc(l.booked.exception) : ". No reason written") + ".", { check: depIdx, label: depLbl }, !!l.booked.exception);
    if (l.g === "change" && isYes(l) && !l.nc && (!l.yes || !l.yes.how)) add(10, "noyes:" + l.id, esc(l.n) + " is marked confirmed with no written yes.", { item: l.id, focus: "yhow", label: "Write the client's yes" });
    if (p === null || p === undefined) add(11, "noprice:" + l.id, esc(l.n) + (hasOpts(l) && !optOf(l) ? ": pick the option the client wants, to set its price." : " has no client price."), { item: l.id, focus: "price", label: "Set price" });
    if (c !== null && p !== null && p !== undefined && inHome(p, k) - c < -0.005 && !noSup(l) && !l.nc && !takesOff(l) && typeof l.full !== "number") add(13, "neg:" + l.id + ":" + p + ":" + c, esc(l.n) + " costs " + money(c) + " but we charge " + esc(cp(p, k)) + (isForeign(PC(k)) ? " (" + money(inHome(p, k)) + ")" : "") + ".", { item: l.id, focus: "price", label: "Edit price" });
    if (m && m.covers && l.needBy && m.covers !== l.needBy) add(14, "covers:" + m.id + ":" + m.covers + ":" + l.needBy, esc(supName(q)) + " quoted " + esc(l.n) + " for " + dShort(m.covers) + "; it is needed on " + dShort(l.needBy) + ".", { item: l.id, focus: "covers", q: m.id, label: "Edit quote date" });
    if (l.proofSent && !l.proofOk) { var ps = new Date(l.proofSent.length > 10 ? l.proofSent : l.proofSent + "T00:00:00"), hrs = (NOW() - ps) / 3600000; if (hrs >= s.proofHours) add(15, "proof:" + l.id + ":" + l.proofSent, "Proof for " + esc(l.n) + " sent " + dtShort(l.proofSent) + " has had no answer for " + Math.floor(hrs) + " hours: it counts as approved. Check it.", { item: l.id, focus: "proofOk", label: "Edit proof" }); }
    if (isYes(l) && l.approved && l.approved.q && l.pick && l.pick !== l.approved.q) add(18, "pickyes:" + l.id + ":" + l.pick, "The client said yes to " + esc(l.approved.sup || "another quote") + (l.approved.w ? " (" + esc(l.approved.w) + ")" : "") + " for " + esc(l.n) + "; " + esc(q ? supName(q) : "another quote") + " is picked now.", { item: l.id, focus: "price", label: "Edit pick" });
    if (m && typeof m.qty === "number" && m.unit !== "lot" && typeof l.qn === "number" && m.qty !== l.qn) add(19, "qty:" + m.id + ":" + m.qty + ":" + l.qty, esc(supName(q)) + " quoted " + esc(qtyTxt(m)) + " for " + esc(l.n) + "; the item needs " + esc(l.qty) + ".", { item: l.id, focus: "qty", q: m.id, label: "Edit quantity" });
  });
  var noCost = jl(k).filter(function (l) { return l.st !== "dropped" && !noSup(l) && !(isCredit(l) && !l.nc) && lineCost(l) === null; });
  if (noCost.length) add(5, "nocost:" + noCost.map(function (l) { return l.id; }).join(","), noCost.length + " item" + (noCost.length === 1 ? " has" : "s have") + " no cost on file: " + noCost.map(function (l) { var pq = picked(l); return '<button class="crumb" type="button" data-item="' + l.id + '"' + (pq ? ' data-q="' + pq.id + '" data-focus="c"' : ' data-focus="cost"') + ">" + esc(l.n) + "</button>"; }).join(", ") + ".", null);
  var thin = jl(k).filter(isThin); if (thin.length) add(21, "lowmargin:" + thin.map(function (l) { return l.id + "@" + marginOf(l); }).join(","), thin.length + " item" + (thin.length === 1 ? " earns" : "s earn") + " under " + s.marginWarn + "%: " + thin.map(function (l) { return '<button class="crumb" type="button" data-item="' + l.id + '" data-focus="price">' + esc(l.n) + "</button> " + marginOf(l).toFixed(Math.round(marginOf(l) * 100) % 10 ? 2 : 1) + "%"; }).join(", ") + ".", null, false, "Low margin on " + thin.length + " item" + (thin.length === 1 ? "" : "s"));
  var lateCards = jobCards(k).filter(isLate);
  if (lateCards.length) add(7, "cards:" + lateCards.map(function (c) { return c.id + "@" + nextDue(c); }).join(","), lateCards.length + " card" + (lateCards.length === 1 ? " is" : "s are") + " late.", { tab: "tasks" });
  lateChecks(k).forEach(function (c) { add(8, "check:" + c.t + ":" + c.due, '"' + esc(c.t) + '" was due ' + dShort(c.due) + ", " + days(c.due, t) + " days ago.", { check: j.checks.indexOf(c), label: "Open \"" + esc(c.t) + "\"" }); });
  var sl = stageLate(k); if (sl) { var si = j.stages.indexOf(sl); add(8, "stage:" + j.stage + ":" + si + ":" + sl.due, si === j.stage ? "The job is still at \"" + esc(sl.t) + "\", due " + dShort(sl.due) + "." : "\"" + esc(sl.t) + "\" was due " + dShort(sl.due) + "; the job is still at \"" + esc(j.stages[j.stage].t) + "\".", { stage: si }); }
  var tt = totals(k);
  /* each provisional sum is checked on its own; the old "gap" warning is gone because a quotation's amount is the sum of its lines */
  tt.sums.forEach(function (s) { if (s.left < -0.005) add(12, "sum:" + s.id + ":" + r2(s.drawn + s.wait) + ":" + s.amt, "Items drawn from the provisional sum \"" + esc(s.d) + "\" add up to " + esc(cp(r2(s.drawn + s.wait), k)) + ", " + esc(cp(-s.left, k)) + " more than the " + esc(cp(s.amt, k)) + " set aside.", { signed: s.paper, label: "Open the signed quotation" }); });
  jl(k).forEach(function (l) { if (onSigned(l) && !l.nc && l.st === "dropped" && !takerOf(l.id)) add(12, "dropsigned:" + l.id, esc(l.n) + " is dropped but still " + (l.direct ? "on the signed " + (l.g === "signed" ? "quotation" : "variation order") : "in the client price") + " (" + esc(cp(linePrice(l) || 0, k)) + "). Add a change line to take it off, for the variation order.", { item: l.id, label: "Open the item" }); });
  var np = noPaper(k); if (np.length) add(12, "nopaper:" + np.map(function (l) { return l.id; }).join(","), np.length + " approved " + (hasQuo(k) ? "change" : "item") + (np.length === 1 ? " is" : "s are") + " not on a " + (hasQuo(k) ? "variation order" : "signed quotation") + " yet: " + np.map(function (l) { return esc(l.n) + " (" + esc(cp(linePrice(l) || 0, k)) + ")"; }).join(", ") + "." + (np.every(function (l) { return !l.prov || handsBack(l); }) ? " " + (np.length === 1 ? "It counts" : "They count") + " in the client price already." : ""), { vo: hasQuo(k) ? "vo" : "new" });
  var plate = plans(k).map(function (v) { var tm = termById(k, v.term); return { v: v, due: tm ? termDue(k, tm) : "" }; }).filter(function (x) { return x.due && x.due < t; });
  if (plate.length) add(22, "latebill:" + plate.map(function (x) { return x.v.id + "@" + x.due; }).join(","), plate.length + " planned invoice" + (plate.length === 1 ? " is" : "s are") + " past the date and not sent: " + plate.map(function (x) { return esc(x.v.what || "Invoice") + " (" + dShort(x.due) + ")"; }).join(", ") + ".", { kpi: "money", label: "Open Money in" }, false, plate.length + " planned invoice" + (plate.length === 1 ? "" : "s") + " to send");
  var noProof = jl(k).filter(function (l) { return l.booked && !l.booked.file && l.st !== "dropped" && l.st !== "paid" && !noSup(l); });
  if (noProof.length) add(23, "noproof:" + noProof.map(function (l) { return l.id; }).join(","), noProof.length + " booked item" + (noProof.length === 1 ? " has" : "s have") + " no confirmation file: " + noProof.map(function (l) { return '<button class="crumb" type="button" data-item="' + l.id + '" data-focus="proof">' + esc(l.n) + "</button>"; }).join(", ") + ".", null);
  var mv = movedLines(k); if (mv.length) add(12, "moved:lines:" + mv.map(function (x) { return x.l.id + "@" + x.d; }).join(","), mv.length + " signed line" + (mv.length === 1 ? " has" : "s have") + " a new sum since the paper was signed: " + mv.map(function (x) { return esc(x.l.n) + " (" + (x.d > 0 ? "+" : "") + esc(cp(x.d, k)) + ")"; }).join(", ") + ".", { moved: true }, false, mv.length + " signed line" + (mv.length === 1 ? " has" : "s have") + " a new sum");
  if (canMoney()) CM(k).signed.forEach(function (p) { var c = copyOf(k, p.id), a = c && copySums(k, copyNow(c)).sum, b = c && paperAmt(k, p); if (c && Math.abs(a - b) > 0.005) add(12, "moved:" + c.id + ":" + b, esc(p.no) + " adds up to " + esc(cp(b, k)) + " now, but the client signed " + esc(cp(a, k)) + ".", { signed: p.id, label: "Open the paper" }, false, "Check " + p.no + " against its signed copy"); });
  var needsWork = function (l) { return l.st !== "dropped" && l.st !== "paid" && !noSup(l) && !(isCredit(l) && !l.nc); };
  var orphan = jl(k).filter(function (l) { var c = l.card && cardById(l.card); return needsWork(l) && (!c || c.list === ARCH); });
  if (orphan.length) add(16, "orphan:" + orphan.map(function (l) { return l.id; }).join(","), orphan.length + " item" + (orphan.length === 1 ? " has" : "s have") + " no task, so nobody owns the work: " + orphan.map(function (l) { return esc(l.n); }).join(", ") + ".", { make: orphan.map(function (l) { return l.id; }) });
  jl(k).forEach(function (l) { var c = l.card && cardById(l.card); if (needsWork(l) && c && isDone(c)) add(16, "donecard:" + l.id + ":" + c.id + ":" + l.st, esc(l.n) + " is at \"" + ST[l.st] + "\", but its card sits in " + DONE + ". Reopen it so someone owns the rest.", { reopen: c.id }); });
  (D.warnings[k] || []).forEach(function (w) { if (w.open) add(17, "w:" + w.id, esc(w.t) + ' <span class="small">(' + esc(w.by) + ")</span>", { w: w.id }); });
  if (!canMoney()) out = out.filter(function (o) { return MONEY_RULES.indexOf(o.rule) < 0; });
  return warnWrap(k, out);
}

/* ---------- All jobs ---------- */
function cv(main, sub) { return '<span class="cv">' + main + (sub ? '<span class="tcell-sub" style="display:block">' + sub + "</span>" : "") + "</span>"; }

/* ---------- Job page ---------- */
function kpi(key, label, val, lines, tag) {
  return '<button class="card kpi" type="button" data-kpi="' + key + '"><span class="kpi-label"><span>' + label + '</span><i class=i-right></i></span><span class="kpi-value">' + val + '</span><span class="kpi-sub">' + lines.map(function (x) { return '<span class="a-kl"' + (x[2] ? ' title="' + x[2] + '"' : "") + "><span>" + x[0] + '</span><span class="num">' + x[1] + "</span></span>"; }).join("") + "</span>" + (tag ? '<span class="badge badge-' + tag[0] + '"' + (tag[2] ? ' title="' + tag[2] + '"' : "") + ">" + tag[1] + "</span>" : "") + "</button>";
}
/* the lines and the 1 tag under Money in */
function moneyTile(k, m) {
  var C = function (x) { return esc(cp(x, k)); }, L = [], T = [];
  if (!m.n) return { l: m.budget > 0.005 ? [["Still to bill", C(m.left)]] : [], t: ["muted", "Nothing billed yet"] };
  L.push(["Billed before GST", C(m.billed), "Of a client price of " + C(m.budget)]);
  if (m.left < -0.005) T.push(["Over the client price", C(-m.left), "bad", "Billed " + C(-m.left) + " over the price"]);
  if (m.over > 0.005) T.push(["Overpaid", money(m.over), "bad", "Overpaid " + money(m.over)]);
  if (m.toMove > 0.005) T.push(["Short", money(m.toMove), "bad", "Short " + money(m.toMove), "It goes on the final invoice"]);
  T.slice(1).forEach(function (x) { L.push([x[0], x[1], x[4]]); });
  if (m.left > 0.005) L.push(["Still to bill", C(m.left)]);
  if (m.toCome > 0.005) L.push(["Still to come", money(m.toCome)]);
  if (m.off > 0.005) L.push(["Not collected", money(m.off)]);
  return { l: L, t: T.length ? [T[0][2], T[0][3], T[0][4]] : Math.abs(m.left) <= 0.005 ? ["good", m.toCome + m.toMove <= 0.005 ? "All billed and paid" : "All billed"] : null };
}
var WKINDS = ["Money", "Quotes", "Costs", "Tasks", "Dates", "Notes"];
var WKIND_OF = [0, 0, 1, 0, 0, 2, 4, 3, 4, 0, 1, 1, 0, 2, 1, 3, 3, 5, 1, 1, 0, 2, 0, 1];
function warnKind(p) { return WKINDS[WKIND_OF[p.rule]]; }
/* red: already wrong. amber: coming up, or a note on why is written */
function warnSoon(p) { return p.grey || /^(nodue|nopaycard|recheck|w|partdue|noproof):/.test(p.key) || / (runs out on|is due|must be ordered by) /.test(p.t); }
function warnHtml(p) {
  var f = p.fix || {}, btn = function (attr, label) { return '<button class="btn-warn" type="button" ' + attr + ">" + label + "</button>"; };
  var b = [];
  var ico = "";
  if (f.w) { b.push(btn('data-wdone="' + f.w + '"', "Resolved")); ico = warnIco('data-wedit="' + f.w + '"', "edit", "Edit") + warnAct(p); }
  else {
    if (f.rec) b.push(btn('data-editrec2="' + f.rec + '"', f.label || "Edit the record"));
    if (f.recNew) b.push(btn('data-recv2="' + f.recNew + '"', "Record money in"));
    if (f.signed) b.push(btn('data-editsigned="' + f.signed + '"', f.label || "Open the signed quotation"));
    if (f.item) b.push(btn('data-item="' + f.item + '" data-focus="' + (f.focus || "") + '" data-q="' + (f.q || "") + '"', f.label || "Open the item"));
    if (f.inv) b.push(btn('data-editinvl="' + f.inv + '"', f.label || "Edit the invoice"));
    if (f.payinv) b.push(btn('data-payinv="' + f.payinv + '"', "Record payment"));
    if (f.refund) b.push(btn('data-refund="' + f.refund + '"', "Record a refund"));
    if (f.moved) b.push(btn('data-moved="1"', "Add the difference"));
    if (f.kpi) b.push(btn('data-kpi="' + f.kpi + '"', f.label));
    if (f.vo) b.push(btn('data-signed="' + f.vo + '"', f.vo === "vo" ? "Add the variation order" : "Add the signed quotation"));
    if (f.tab) b.push(btn('data-t-go="' + f.tab + '"', "See them"));
    if (f.check !== undefined) b.push(btn('data-check="' + f.check + '"', "Open the check"));
    if (f.stage !== undefined) b.push(btn('data-stage="' + f.stage + '"', "Move stage"));
    if (f.job) b.push(btn('data-act="editjob" data-focus="' + (f.focus || "") + '"', f.label || "Edit the job"));
    if (f.make) b.push(btn('data-makecards="' + f.make.join(",") + '"', "Make cards"));
    if (f.reopen) b.push(btn('data-reopencard="' + f.reopen + '"', "Reopen card"));
    ico = warnAct(p);
  }
  var soon = warnSoon(p);
  return '<div class="warn-row c7-row' + (p.grey ? " grey" : "") + (soon ? " soon" : "") + '"><span class="k-dot ' + (soon ? "wait" : "no") + '" title="' + (soon ? "Coming up" : "Already wrong") + '"></span><div class="wtxt"><div>' + p.t + '</div><div class="a-wm small"><span>' + esc(warnKind(p)) + " &middot; " + esc(RULES[p.rule][0]) + "</span>" + warnCardTag(p) + warnBack(p) + '</div></div><div class="wbtns">' + b.join("") + '</div><div class="a-wi">' + ico + "</div></div>";
}
/* a small button that shows its icon and keeps its words for the tip and for a screen reader */
function warnIco(attr, icon, label) { return '<button class="btn btn-ico" type="button" ' + attr + ' title="' + label + '"><i class=i-' + icon + '></i><span class="sr">' + label + "</span></button>"; }
/* the card made from a warning: who has it, the list it is in and its date; a press opens it */
function warnCardTag(p) { var f = p.fix || {}, c = f.make ? null : warnCard(state.job, p); return c ? '<button class="a-wc" type="button" data-card="' + c.id + '">' + face(c.owner) + "Card in " + esc(c.list) + (c.due ? ", " + dShort(c.due) : "") + '<span class="sr"> Open card</span></button>' : ""; }
/* the button that moves an item on names the item */
function nextLabel(act, nm) { return ({ yes: "Client said yes to " + nm, book: "Mark " + nm + " booked", invoice: "Add " + nm + " supplier invoice", paid: "Record " + nm + " payment" })[act] || act; }
/* the task tag: which card does the work on this item, where it is, who, when */
function taskShort(c) { var t = c.title.split("|")[0].replace(/^[^:]+:\s*/, "").trim(); return t.length > 48 ? t.slice(0, 46).replace(/[ ,]+\S*$/, "") + "..." : t; }
function taskTag(l, attrs) {
  var c = l.card && cardById(l.card);
  if (!c || c.list === ARCH) return "";
  var n = needed(c).length, dn = needed(c).filter(stepOff).length;
  return '<button class="tchip v9b-task" type="button" data-card="' + c.id + '"' + (attrs || "") + ' title="Open the task: ' + esc(c.title) + '"><b>' + esc(cap(taskShort(c))) + '</b><span class="v9b-fs"><span class="badge badge-muted">' + esc(c.list) + "</span><span>" + esc(P(c.owner)) + "</span>" + (c.due ? '<span><i class=i-cal></i>' + dShort(c.due) + "</span>" : "") + (n ? '<span><i class=i-steps></i>' + dn + " of " + n + "</span>" : "") + "</span></button>";
}
function taskLink(l) {
  var c = l.card && cardById(l.card);
  if (!c || c.list === ARCH) return "";
  return '<button class="tlink v9b-f" type="button" data-card="' + c.id + '" title="Open the task: ' + esc(c.title) + ". It is in " + esc(c.list) + (c.due ? ", due " + dShort(c.due) : "") + '"><i class=i-check-circle></i>Task in ' + esc(c.list) + ", " + esc(P(c.owner)) + (c.due ? ", " + dShort(c.due) : "") + "</button>";
}
function noTask(l) { return '<button class="tlink v9b-f" type="button" data-makecards="' + l.id + '" title="No task yet" aria-label="Make a task for ' + esc(sn(l)) + '"><i class=i-plus></i>Make a task</button>'; }
/* a small i: the guide shows on pointing at it or on focus */
function itip(t) { return t ? '<span class="itip" tabindex="0" role="note" aria-label="' + String(t).replace(/<[^>]*>/g, "").replace(/"/g, "&quot;") + '"><i class=i-info></i></span>' : ""; }
var TRACK = [["yes", "Client yes"], ["book", "Booked"], ["invoice", "Invoiced"], ["paid", "Paid"]];
var TRACK_DONE = { quoted: 0, confirmed: 1, booked: 2, invoiced: 3, paid: 4, dropped: 0 };

/* wave 4 */
/* ---------- the ops board, tasks, warnings, files and notes ---------- */
/* the fields of this wave are filled in wherever data is loaded, so a data file without them still opens */
var FILE_KINDS = [["Signed papers", "signed"], ["Quote", "quote"], ["Invoice", "invoice"], ["Artwork", ""], ["Floor plan", ""], ["Programme", ""], ["Guest list", ""], ["Permit", ""], ["Other", "other"]];
function w4Fill() {
  if (!D.options) D.options = {};
  if (!D.options.fileKinds) D.options.fileKinds = FILE_KINDS.map(function (x) { return { n: x[0], off: false, role: x[1] }; });
  typesFill();
  D.cards.forEach(function (c) {
    delete c.wait; delete c.sample; if (!c.job) c.job = "";
    if (!c.comments) c.comments = []; if (!c.log) c.log = []; if (!c.given) c.given = {}; if (!c.done) c.done = null; if (!c.warn) c.warn = "";
    c.files = (c.files || []).map(function (f) { return typeof f === "string" ? { id: nid("f"), label: baseName(f), path: f, url: "", kind: "", by: "", date: "", removed: null } : f; });
    c.steps.forEach(function (s) { delete s.sample; });
  });
  Object.keys(D.jobs).forEach(function (k) {
    var j = D.jobs[k]; if (!j.seen) j.seen = {}; if (!j.ruleOff) j.ruleOff = {};
    if (!D.files[k]) D.files[k] = []; if (!D.notes[k]) D.notes[k] = [];
    D.files[k].forEach(function (f) { if (!f.id) f.id = nid("f"); if (!f.url) f.url = ""; if (!f.kind) f.kind = ""; if (!f.removed) f.removed = null; });
    /* a warning typed by hand is a note with its Needs attention tick on */
    (D.warnings[k] || []).forEach(function (w) {
      var m = /^(.*), (\d{1,2} [A-Za-z]{3})$/.exec(w.by || ""), y = +TODAY().slice(0, 4), d = m ? iso(new Date(m[2] + " " + y)) : "";
      if (d > TODAY()) d = (y - 1) + d.slice(4);
      D.notes[k].push({ id: w.id, t: w.t, d: d, who: m ? m[1] : w.by || "", attn: true, resolved: w.open ? null : w.resolved || { who: "", date: "", why: "" } });
    });
    D.warnings[k] = [];
    D.notes[k].forEach(function (n) { if (!n.id) n.id = nid("nt"); if (n.attn === undefined) n.attn = false; if (!n.resolved) n.resolved = null; if (!n.ed) n.ed = null; if (!n.removed) n.removed = null; });
  });
}
function FK(role) { var a = (D.options.fileKinds || []), x = a.filter(function (o) { return o.role === role; })[0] || a.filter(function (o) { return o.role === "other"; })[0]; return x ? x.n : ""; }
/* What a person may not see is taken out by the database, which leaves "(hidden)" in its place. Nothing is hidden a second time here, so a time such as 10.30 and a count such
   as 1,200 stay. Only when the page shows the view of someone else than the person who signed in does it blank the amounts itself: the database gave the texts for the other person */
function hideAmt(s) { s = String(s === null || s === undefined ? "" : s); return canCost() || LIVE.hid() ? s : maskAmt(s, "(amount hidden)"); }
/* A typed amount, as SPEC.md has it: a currency and a number, a number with thousands commas, or one with exactly 2 decimals. A size, a percentage, a time or a date is none */
function maskAmt(s, by) {
  var std = ["SGD", "USD", "EUR", "GBP", "MYR", "RM"], own = ((D.options || {}).currencies || []).map(function (o) { return String(o.n); }).filter(Boolean).concat(std, std.map(function (c) { return c.toLowerCase(); })), cur = own.filter(function (c) { return /^[A-Za-z]+$/.test(c); }).join("|"), any = own.map(function (c) { return c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }).join("|"), n = "\\d[\\d,]*(?:\\.\\d+)?";
  s = String(s).replace(new RegExp("(?:(?<![A-Za-z])(?:" + any + ")|(?<![A-Za-z])(?:S|US|A|HK)?\\$)\\s*" + n + "|(?<![\\d.,])" + n + "\\s?(?:" + cur + ")(?![A-Za-z])", "g"), by);
  /* 09.15 is a time, unless the text is about money */
  var paid = s.indexOf(by || "\u0000") >= 0 || /price|cost|fee|budget|paid|pay|each|\bper\b|quote|deposit|yes at/i.test(s);
  return s.replace(/(?<![\d.,])(?:\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+\.\d{2})(?![\d,.]*\d)(?!\s?(?:mm|cm|km|m|kg|g|x|hours?|hrs?|h|am|pm)\b|\s?%)/g, function (x) { return !paid && /^(?:[01]\d|2[0-3])\.[0-5]\d$/.test(x) ? x : by; });
}
function tx(s) { return esc(hideAmt(s)); }
/* only web links are kept: a bare address gets https, anything else but http and https is refused */
function safeUrl(u) {
  u = String(u || "").trim(); if (!u) return "";
  if (!/^[a-z][a-z0-9+.-]*:/i.test(u) && /^[\w-]+(\.[\w-]+)+([\/?#].*)?$/.test(u)) u = "https://" + u;
  if (!/^https?:\/\/[^\s\/]+\S*$/i.test(u)) return "";
  try { var x = new URL(u); return x.protocol === "http:" || x.protocol === "https:" ? x.href : ""; } catch (e) { return ""; }
}
/* a client paper (signed, or our invoice) as a person without the client price tick has it, their own too: a name, no way to open it, and nothing to change */
function lockFile(f) { return !!f && !canMoney() && (!!f._h || f.lock === true || (!!f.id && (f.kind === FK("signed") || f.kind === FK("invoice")))); } /* a row of a job's file list has no id: a supplier's invoice in it is no client paper */
function fileOpenHtml(f, cls) {
  if (lockFile(f)) return "<span>" + tx(f.label) + ' <span class="small">(client paper, opens with the client price tick)</span></span>';
  var u = f.url ? safeUrl(f.url) : "";
  if (f.url) return u ? '<a class="' + (cls || "crumb") + '" href="' + esc(u) + '" target="_blank" rel="noopener noreferrer" title="' + esc(u) + '">' + tx(f.label) + "</a>" : "<span>" + tx(f.label) + ' <span class="small">(not a web link)</span></span>';
  return '<button class="' + (cls || "crumb") + '" type="button" data-openfile="' + esc(f.path) + '" title="' + esc(baseName(f.path)) + '">' + tx(f.label) + "</button>";
}
/* the job a card belongs to, as a named label; a card may have no job */
/* the 1 way a job is shown, on every screen: its short name in its own colour. big: beside a page or job name */
function jobLabel(k, inner, big) { var j = J(k); return '<span class="w4-job' + (big ? " lg" : "") + (j ? "" : " none") + '"' + (j ? ' style="--jc:' + esc(j.colour) + '"' : "") + ">" + "<span>" + (j ? esc(j.short) : "No job") + "</span>" + (inner || "") + "</span>"; }

/* ---------- a card: its log, its moves, who it was given to ---------- */
function clog(c, text) { (c.log = c.log || []).push({ at: nowStamp(), who: state.who, t: text }); }
function cardTo(c, to, why) {
  var from = c.list; if (from === to) return;
  c.list = to;
  if (to === DONE) c.done = { at: TODAY(), by: state.who, from: from }; else if (from === DONE) c.done = null;
  clog(c, "Moved from " + from + " to " + to + (why ? ": " + why : ""));
}
/* a card keeps the place it is dropped at: the order of the cards in the data is their order in a list */
function moveCard(id, to, beforeId, afterId) {
  var c = cardById(id), i = D.cards.indexOf(c); if (!c || beforeId === id || afterId === id) return;
  D.cards.splice(i, 1);
  var b = beforeId ? D.cards.indexOf(cardById(beforeId)) : -1, a = afterId ? D.cards.indexOf(cardById(afterId)) : -1;
  if (b >= 0) D.cards.splice(b, 0, c); else if (a >= 0) D.cards.splice(a + 1, 0, c); else D.cards.push(c);
  cardTo(c, to);
}
/* work given by someone else waits under New for you until the person presses Got it */
function giveCard(c, p) { if (!c.given) c.given = {}; if (p && p !== state.who) c.given[p] = { by: state.who, at: TODAY() }; Object.keys(c.given).forEach(function (x) { if (x !== c.owner && c.members.indexOf(x) < 0) delete c.given[x]; }); }
function giveStep(s) { s.given = s.who && s.who !== state.who && !s.done ? { by: state.who, at: TODAY() } : null; }
function stampStep(s) { if (canCost() && s.done) delete s.na; if (s.done) { s.doneAt = TODAY(); s.doneBy = state.who; s.given = null; } else { delete s.doneAt; delete s.doneBy; } }
function cardHead(c) { return c.title.split("|")[0].trim(); }
/* ---------- the steps that come with a kind of work ----------
   A kind (Settings, Lists, Kinds of work) can hold steps. It is data: nothing here knows a kind by its name.
   Of a kind: g the heading it sits under, w what it is, words that suggest it, due the usual deadline (a rule as in the job standard), steps, auto the cards the app makes with it: item (from the quotes table) or pay (from a supplier invoice).
   Of a step of a kind: does: quote (it gets the suppliers' quotes) or price (it sets the client price); id, t the words, p its part of the work (1 know what is needed, 2 plan, 3 make or find, 4 we check, 5 the client's yes, 6 send or order, 7 check it), r whose it is (lead: the job's lead;
   money: someone who sees client prices; else the owner of the card), y a yes (us or client), again it can repeat, act what it ticks on a linked item (yes or book).
   act "no" on a card: a person chose that it ticks no item. A step on a card keeps k, the id it has in its kind. Its own id is made from the card and k, so 2 people who bring the same steps at the same moment bring them once. A step with
   another id was written by hand and taken over by the kind: it is never removed.
   ka: the act its kind gave it. na: not needed. round: how often the work up to a yes is being done, on that yes and on the step the work starts from. rb: who asked for which round, such as "2:mai". */
function kindRec(n) { return ((D.options || {}).kinds || []).filter(function (o) { return o.n === n; })[0] || null; }
/* the kind of a card the app makes itself, for an item or for a supplier invoice: the kind says so in auto. Without one it is the topic as before */
function autoKind(w) { var o = ((D.options || {}).kinds || []).filter(function (x) { return x.auto === w && !x.off; })[0]; return o ? o.n : w === "item" ? D.template.itemKind : "Payment"; }
function stepOff(s) { return !!(s.done || s.na); }
function needed(c) { return c.steps.filter(function (s) { return !s.na || s.done; }); }
/* the kind brought this step, and nobody wrote it by hand. ~2 behind the number: a step that was kept from before has the plain one */
function stepBorn(c, s) { return !!s.k && String(s.id).replace(/~\d+$/, "") === c.id + "-" + s.k; }
function bornId(c, k) { var id = c.id + "-" + k, x = id, n = 1, has = function (s) { return s.id === x; }; while (c.steps.some(has)) x = id + "~" + (++n); return x; }
/* someone worked on it: it is not taken away when the kind changes */
function stepKept(c, s) { return !stepBorn(c, s) || !!(s.done || s.ed || s.due || s.item || s.round); }
/* the steps of a kind, each with its id. One that came without an id gets it from its kind and its place, the same on every page */
function kindIds(o) { var pre = o.n.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""), had = {}; return (o.steps || []).map(function (s, i) { var id = s.id || pre + "-" + (i + 1); while (had[id]) id += "x"; had[id] = 1; return Object.assign({}, s, { id: id }); }); }
function kindSteps(n) { var o = kindRec(n); return o ? kindIds(o).filter(function (s) { return s.t; }) : []; }
/* nothing of this shows until a kind has steps */
function kindsOn() { return ((D.options || {}).kinds || []).some(function (o) { return !o.off && (o.steps || []).length; }); }
/* the kind of a card stands in its title: "Kind: words | date" */
function kindOf(c) { var b = ""; ((D.options || {}).kinds || []).forEach(function (o) { if (c.title.indexOf(o.n + ":") === 0 && o.n.length > b.length) b = o.n; }); return b; }
/* words that suggest a kind: a list, or 1 text. In a text, commas part whole phrases; without a comma every word counts by itself */
function kindHints(o) { var w = o.words || ""; return (Array.isArray(w) ? w : w.split(/[,;\n]/.test(w) ? /[,;\n]/ : /\s+/)).map(function (x) { return String(x).trim(); }).filter(Boolean); }
/* the kinds that typed words point to: the 1 that fits most of them, or 2 that fit them equally. It is only offered, never set. A word of its own name counts double. Words that stand in every second task say nothing by themselves */
var WEAK = "new day over after up of or to a the and last final before plan own someone something from for in on client job".split(" ");
function kindGuess(t) {
  var bare = function (w) { return w.length > 3 ? w.replace(/(s|x|ch|sh)es$/, "$1").replace(/([^s])s$/, "$1") : w; }, cut = function (x) { return String(x || "").toLowerCase().split(/[^a-z0-9&'-]+/).filter(Boolean).map(bare); };
  var typed = cut(t), line = " " + typed.join(" ") + " ", best = [], top = 0;
  ((D.options || {}).kinds || []).forEach(function (o) {
    if (o.off || !(o.steps || []).length) return; var n = 0, had = {};
    var hit = function (w, k) { w = cut(w).join(" "); if (!w || had[w] || WEAK.indexOf(w) >= 0 || line.indexOf(" " + w + " ") < 0) return; had[w] = 1; n += k; };
    hit(o.n, 3); cut(o.n).forEach(function (w) { hit(w, 2); }); kindHints(o).forEach(function (w) { hit(w, 1); }); if (n > top) { top = n; best = []; } if (n && n === top) best.push(o.n);
  });
  return best.slice(0, 2);
}
/* the pick list: every kind under its heading, and a search box that also knows the words of a kind */
function kindList(on) {
  var l = D.options.kinds.filter(function (o) { return !o.off || o.n === on; }), gs = []; l.forEach(function (o) { if (gs.indexOf(o.g || "") < 0) gs.push(o.g || ""); });
  return '<input class="inp" type="search" data-kq="1" placeholder="Search: badge, venue, invoice" aria-label="Search kinds of work" autocomplete="off"><div class="w4-plist st-pl">' + gs.map(function (g) {
    return '<div role="group" aria-label="' + esc(g || "Other") + '"><span class="k-lab">' + esc(g || "Other") + "</span>" + l.filter(function (o) { return (o.g || "") === g; }).map(function (o) { return '<button class="w1-mi' + (o.n === on ? " on" : "") + '" type="button" data-kpick="' + esc(o.n) + '"' + (o.w ? ' title="' + esc(o.w) + '"' : "") + ' data-kws="' + esc((" " + o.n + " " + kindHints(o).join(" ")).toLowerCase()) + '">' + esc(o.n) + "</button>"; }).join("") + "</div>";
  }).join("") + '<span class="small" data-knone="1" hidden>No kind has these words.</span></div>' + (on ? '<button class="btn btn-sm btn-ghost" type="button" data-kpick="">Take the kind off</button>' : "");
}
function kindSearch(inp) {
  var q = inp.value.toLowerCase().split(/\s+/).filter(Boolean), box = inp.parentNode, n = 0;
  box.querySelectorAll("[data-kws]").forEach(function (b) { b.hidden = !q.every(function (w) { return b.dataset.kws.indexOf(" " + w) >= 0; }); if (!b.hidden) n++; });
  box.querySelectorAll("[role=group]").forEach(function (g) { g.hidden = !g.querySelector("[data-kws]:not([hidden])"); }); box.querySelector("[data-knone]").hidden = n > 0;
}
/* the cursor goes into the search box at once; on a phone the keyboard would cover the list, so there a tap opens it */
function kindFocus(root) { var q = root && root.querySelector("[data-kq]"); if (q && !matchMedia("(pointer: coarse)").matches) q.focus(); }
function stepsWord(n) { return n + (n === 1 ? " step" : " steps"); }
/* the usual deadline of a kind on this job. A day that has gone by is not filled in */
function kindDue(n, job) { var o = kindRec(n), d = o && o.due && J(job) ? ruleDue(J(job), o.due) : ""; return d >= TODAY() ? d : ""; }
/* whose a step is. money: the job's lead when they see client prices, else the owner of the card when that is an Admin, else an Admin */
function stepWho(c, r) {
  var ld = (J(c.job) && J(c.job).lead) || "", adm = function (p) { return !!D.people[p] && D.people[p].role === "admin" && !D.people[p].left; }; if (r === "lead") return ld || c.owner; if (r !== "money") return c.owner;
  return ld && !D.people[ld].left && (adm(ld) || (D.people[ld].role === "staff" && D.people[ld].money)) ? ld : adm(c.owner) ? c.owner : activePeople().filter(adm)[0] || c.owner;
}
/* another owner or another job: the open steps go with it when they were with the person the kind gives them to. A step that is not needed holds nobody on the card */
function stepsFollow(c, f) {
  var was = c.owner, l = c.steps.filter(function (s) { return s.k && !s.done && s.who === stepWho(c, s.r); }); f(); l.forEach(function (s) { s.who = stepWho(c, s.r); });
  if (c.owner !== was) c.steps.forEach(function (s) { if (s.na && s.who === was) s.who = s.k ? stepWho(c, s.r) : c.owner; });
}
/* a small job needs 1 or 2 of the steps: the others that came with the kind are not needed. One that ticks an item stays, and so does one typed by hand */
function onlySteps(c, ids) { var n = 0; c.steps.forEach(function (s) { if (!s.k || stepOff(s) || (s.item && (s.act === "yes" || s.act === "book")) || ids.indexOf(s.id) >= 0) return; s.na = true; n++; }); if (n) clog(c, stepsWord(n) + " not needed. Left: " + c.steps.filter(function (s) { return !stepOff(s); }).map(function (s) { return s.t; }).join(", ")); return n; }
/* the words the app gives a step that ticks an item, when nobody typed others */
function linkWords(s, l) { var t = STEP_TEXT[s.act]; return !!t && !!l && !s.ed && (s.t === t || s.t === t + ", " + l.n || s.t === t + ", " + sn(l)); }
/* a link made by hand goes with the item. What the kind says it ticks stays, for the next item */
function stepUnlink(s) { delete s.item; if (s.ka) s.act = s.ka; else delete s.act; }
/* "Ticking it changes no item", chosen by hand: the app does not link the step again by itself */
function stepNoItem(s) { stepUnlink(s); if (s.ka) s.act = "no"; }
/* the usual date of a step that ticks an item */
function linkDue(l, act) { var sd = D.template.stepDays; return addDays(TODAY(), act === "yes" ? sd.yes : isYes(l) ? sd.book : sd.bookBeforeYes); }
/* an open step of a kind that can tick an item takes the item, so the card does not get a second step for the same thing. It gets the date that step would have had */
function kindTakes(c, l, act) { var s = c.steps.filter(function (x) { return x.k && x.act === act && !x.item && !stepOff(x); })[0]; if (s) { s.item = l.id; if (!s.due) s.due = linkDue(l, act); } return s; }
/* Brings the steps of a kind that the card does not have yet, in the order of the kind, and says how many. What is there stays. A step of the card with the same
   words, or 1 that does the same thing for an item, becomes the kind's step and is not brought again */
var MARKS = ["k", "r", "p", "y", "again", "ka"];
function plainWords(t) { return String(t || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(); }
function stepMark(s, d) { s.k = d.id; ["r", "p", "y", "again"].forEach(function (f) { if (d[f]) s[f] = d[f]; else delete s[f]; }); if (d.act) { s.ka = d.act; if (!s.act) s.act = d.act; } else delete s.ka; return s; }
function kindIn(c, n) {
  var defs = kindSteps(n), add = 0, at = -1, own = [], had = {}; if (!defs.length) return 0;
  c.steps.forEach(function (s) { if (s.k && defs.some(function (d) { return d.id === s.k; }) && !had[s.k]) { had[s.k] = s; if (at < 0) at = own.length; } else own.push(s); });
  var take = function (f) { for (var i = 0; i < own.length; i++) if (!own[i].k && f(own[i])) { if (i < at) at--; return own.splice(i, 1)[0]; } return null; };
  /* the steps for an item before its yes: the kind says itself which of its steps gets the quotes and which sets the price (does). The app's own words follow the kind, typed ones stay */
  var first = defs.map(function (d) { return !!d.act; }).indexOf(true), own1 = function (s, a) { return a === "quote" || a === "price" ? ITEM_TEXT[a].indexOf(s.t) >= 0 : linkWords(s, itemById(s.item)); };
  var list = defs.map(function (d) {
    if (had[d.id]) return had[d.id];
    var s = take(function (x) { return plainWords(x.orig || x.t) === plainWords(d.t); }), act = d.act || d.does || "";
    if (!s && act && (s = take(function (x) { return x.item && x.act === act; })) && !s.done && !s.ed && own1(s, act)) s.t = d.t;
    if (s) return stepMark(s, d);
    add++; return stepMark({ id: bornId(c, d.id), t: d.t, done: false, who: stepWho(c, d.r), due: "", given: null }, d);
  });
  /* a kind without a step for the price: that step stays, before the yes */
  if (first >= 0) for (var s1; (s1 = take(function (x) { return x.item && x.act === "price" && !x.done; }));) list.splice(list.map(function (s) { return s.k; }).indexOf(defs[first].id), 0, s1);
  c.steps = at < 0 ? own.concat(list) : own.slice(0, at).concat(list, own.slice(at));
  var its = D.items.filter(function (l) { return l.card === c.id && l.st !== "dropped"; });
  ["yes", "book"].forEach(function (a) { var l = its.filter(function (x) { return !(a === "yes" ? isYes(x) : x.booked || noSup(x)) && !c.steps.some(function (s) { return s.item === x.id && s.act === a; }); }); if (l.length === 1) kindTakes(c, l[0], a); });
  return add;
}
/* the step is no longer one of a kind */
function stepPlain(s) { if (!s.item) delete s.act; MARKS.forEach(function (f) { delete s[f]; }); return s; }
/* the steps of other kinds make room for kind n: what nobody worked on goes, the rest becomes a plain step above the new ones, so Changes asked never reaches it. Says how many went */
function kindShed(c, n, open) {
  var ids = kindSteps(n).map(function (d) { return d.id; }), k = c.steps.length, old = [], rest = [];
  c.steps.forEach(function (s) {
    if (!s.k || ids.indexOf(s.k) >= 0) { rest.push(s); return; } if (!stepKept(c, s) && !(open && open(s))) return;
    var l = s.item && itemById(s.item), d = null; D.options.kinds.forEach(function (o) { kindIds(o).forEach(function (x) { if (x.id === s.k) d = x; }); });
    if (l && d && !s.ed && !s.done && s.t === d.t && STEP_TEXT[s.act]) s.t = STEP_TEXT[s.act] + ", " + sn(l);
    old.push(stepPlain(s));
  });
  var at = rest.map(function (s) { return !!s.k; }).indexOf(true); c.steps = at < 0 ? rest.concat(old).sort(function (a, b) { return c.steps.indexOf(a) - c.steps.indexOf(b); }) : rest.slice(0, at).concat(old, rest.slice(at)); return k - c.steps.length;
}
/* steps of a kind that is not the one in the title, or 1 step 2 times */
function kindMixed(c) { var n = kindOf(c); if (!c.steps.some(function (s) { return s.k; })) return false; var has = function (o, s) { return kindIds(o).some(function (d) { return d.id === s.k; }); }, me = kindRec(n), ks = c.steps.map(function (s) { return s.k; }).filter(Boolean); return ks.some(function (k, i) { return ks.indexOf(k) < i; }) || !!n && c.steps.some(function (s) { return s.k && !has(me, s) && D.options.kinds.some(function (o) { return o !== me && has(o, s); }); }); }
/* 2 people changed the card at the same moment and 1 of them its kind: the kind in the title counts, with its own steps only. One that was worked on under the old kind takes the place of the new one with the same words */
function kindSettle(c) {
  var n = kindOf(c); if (n) kindShed(c, n);
  (n ? kindSteps(n).map(function (d) { return d.id; }) : Array.from(new Set(c.steps.map(function (s) { return s.k; }).filter(Boolean)))).forEach(function (k) {
    var l = c.steps.filter(function (x) { return x.k === k; }), keep = l.filter(function (x) { return stepKept(c, x); })[0] || l[0]; l.forEach(function (x) { if (x === keep) return; if (stepKept(c, x)) stepPlain(x); else c.steps.splice(c.steps.indexOf(x), 1); });
  }); if (!n) return;
  kindSteps(n).forEach(function (d) { var s = c.steps.filter(function (x) { return !x.k && plainWords(x.orig || x.t) === plainWords(d.t); })[0], e = c.steps.filter(function (x) { return x.k === d.id; })[0]; if (!s || !e || stepKept(c, e)) return; c.steps.splice(c.steps.indexOf(s), 1); c.steps[c.steps.indexOf(e)] = stepMark(s, d); });
}
/* another kind on a card: the title says it, the missing steps come in, and the steps of the old kind that nobody ticked, changed or dated go */
function setKind(c, n) {
  var old = kindOf(c); c.title = (n ? n + ": " : "") + (old ? c.title.slice(old.length + 1).trim() : c.title);
  var o = kindRec(n), txt = state.cv && state.cv.id === c.id ? state.cv.txt : {};
  /* a step with words typed in it that are not saved yet stays. A kind that is switched off brings nothing */
  var out = n && old !== n ? kindShed(c, n, function (s) { var t = txt["s:" + s.id]; return t !== undefined && t.trim() !== s.t; }) : 0, add = o && o.off && old !== n ? 0 : kindIn(c, n); clog(c, (n ? "Kind of work set to " + n : "Kind of work taken off") + (old && old !== n ? " (was " + old + ")" : "") + (add ? ": " + stepsWord(add) + " came in" : "") + (out ? ", " + out + " untouched went" : ""));
  return { add: add, out: out };
}
/* a typed title: another kind in it does the same as the pick list */
function kindTitle(c, v) { var n = kindOf({ title: v }); if (n && n !== kindOf(c)) setKind(c, n); c.title = v; }
/* ---------- where a card with such steps stands ---------- */
function guided(c) { return c.steps.some(function (s) { return s.k; }); }
/* where the work for a yes starts: the nearest step before it that can repeat and is itself no check and no yes. Our own check never takes back a yes of the client.
   all: also a step that is not needed, because the round is kept there. With no such step it is the yes itself */
function loopFrom(c, i, all) {
  for (var j = i - 1; j >= 0; j--) { var s = c.steps[j]; if (s.na && !all) continue; if (s.y === "client" && c.steps[i].y !== "client") return i; if (s.again && !s.y && s.p !== 4 && s.p !== 5) return j; }
  return i;
}
/* the step the work goes back to when a yes is not given */
function loopTo(c, i) { var j = loopFrom(c, i); if (j === i) j = loopFrom(c, i, true); while (j < i && c.steps[j].na) j++; return j; }
function maxRound(c, a, b) { return c.steps.slice(a, b + 1).reduce(function (m, s) { return s.k && s.round > m ? s.round : m; }, 1); }
function roundOf(c, i) { return maxRound(c, loopFrom(c, i, true), i); }
/* the steps that repeat, side by side, around step i */
function runOf(c, i) { var ok = function (s) { return !!s && !!s.k && !!s.again; }, a = i, b = i; if (!ok(c.steps[i])) return null; while (ok(c.steps[a - 1])) a--; while (ok(c.steps[b + 1])) b++; return [a, b]; }
function noYes(c) { return !c.steps.some(function (s) { return s.k && s.y; }); }
function stepNow(c) { for (var i = 0; i < c.steps.length; i++) if (!stepOff(c.steps[i])) return i; return -1; }
/* the round counts from the step the work goes back to up to the yes that is still open; without a yes, for the steps that repeat */
function roundNow(c, i) {
  for (var y = i; y < c.steps.length; y++) if (c.steps[y].y && !stepOff(c.steps[y])) return loopTo(c, y) <= i ? roundOf(c, y) : 1;
  var r = noYes(c) && runOf(c, i); return r ? maxRound(c, r[0], r[1]) : 1;
}
/* a yes that is still open although a later step is ticked */
function yesLeft(c) { var on = c.steps.map(function (s) { return s.k && s.done; }).lastIndexOf(true); return c.steps.filter(function (s, i) { return s.y && i < on && !stepOff(s); }); }
function yesLeftSay(c) { var l = yesLeft(c), us = l.some(function (s) { return s.y === "us"; }), cl = l.some(function (s) { return s.y === "client"; }); return us && cl ? "Our yes and the client's yes are still open." : us ? "Our yes is still open." : cl ? "The client's yes is still open." : ""; }
/* the line above the steps: which step it is at, and 1 mark for each step that is needed */
function stepTrack(c, at) {
  var l = needed(c), n = at < 0 ? 0 : l.indexOf(c.steps[at]) + 1, rn = at < 0 ? 1 : roundNow(c, at), say = at < 0 ? "Every step is dealt with" : "Step " + n + " of " + l.length + (rn > 1 ? ". Round " + rn : ""), left = yesLeftSay(c);
  return '<div class="st-now"><b>' + say + '</b><span class="st-tr" aria-hidden="true">' + l.map(function (s, i) { return '<span' + (i === n - 1 ? ' class="on"' : s.done ? ' class="full"' : "") + "></span>"; }).join("") + "</span>" + (left ? '<span class="st-left small">' + left + "</span>" : "") + "</div>";
}
function nextStep(c) { var i = guided(c) && !isDone(c) ? stepNow(c) : -1; return i < 0 ? "" : c.steps[i].t; }
/* a tick that is taken off because the work starts again. One that stands for a yes or a booking on an item stays: that is taken back on the item */
function stepReopen(c, s) { if (!s.done || (s.item && (s.act === "yes" || s.act === "book"))) return; clog(c, "Step unticked: " + s.t + (s.doneBy ? " (ticked by " + P(s.doneBy) + (s.doneAt ? ", " + dShort(s.doneAt) : "") + ")" : "")); s.done = false; stampStep(s); if (s.orig) s.t = s.orig; }
/* round n from step j to step i, asked by me. a: the step the round is kept on besides i */
function newRound(c, a, j, i, n) { c.steps[a].round = c.steps[i].round = n; for (; j <= i; j++) stepReopen(c, c.steps[j]); }
function askedBy(s, n) { var x = n + ":" + state.who; s.rb = s.rb || []; if (s.rb.indexOf(x) < 0) s.rb.push(x); }
/* Changes asked: 1 line in the comments, the work goes back, 1 more round. from: the round that was on the screen when the person started, so 2 people who ask at the same moment make 1 round */
function askAgain(c, id, v, from) {
  var i = c.steps.map(function (s) { return s.id; }).indexOf(id), s = c.steps[i], n = roundOf(c, i), next = !from || from === n; if (next) n++;
  c.comments.push({ id: nid("cm"), t: "Changes asked, round " + n + ": " + v, who: state.who, at: nowStamp(), ed: null }); askedBy(s, n);
  if (next) { clog(c, "Changes asked on \"" + s.t + "\", round " + n); newRound(c, loopFrom(c, i, true), loopTo(c, i), i, n); }
}
/* a kind without a yes: the steps that repeat are done once more */
function againAt(c) { if (!noYes(c)) return -1; var i = c.steps.map(function (s) { return !!(s.k && s.again && s.done); }).lastIndexOf(true), r = i < 0 ? null : runOf(c, i); return r && c.steps.slice(r[0], r[1] + 1).every(stepOff) ? i : -1; }
function doAgain(c, id) { var i = c.steps.map(function (s) { return s.id; }).indexOf(id), r = runOf(c, i), n = maxRound(c, r[0], r[1]) + 1; clog(c, "Round " + n + " started"); askedBy(c.steps[i], n); newRound(c, r[0], r[0], i, n); return n; }
function payOfCard(id) { return D.supInv.filter(function (v) { return v.payCard === id; })[0] || null; }
/* an item is linked to a card from either side: the card, or the item on the quotes table */
function linkItem(l, cid) {
  var old = l.card && cardById(l.card); if ((l.card || "") === (cid || "")) return;
  if (old) { old.steps.forEach(function (s) { if (s.item === l.id) stepUnlink(s); }); clog(old, "Item unlinked: " + sn(l)); }
  l.card = cid || "";
  if (l.card) { itemStepsOn(cardById(l.card), l); clog(cardById(l.card), "Item linked: " + sn(l)); }
  hist(l, l.card ? "Linked to the task \"" + cardHead(cardById(l.card)) + "\"" : "Unlinked from its task");
}
/* the yes and the booking that an item on this card still waits for: each has a step */
function itemStepsOn(nc, l) {
  var has = function (a) { return nc.steps.some(function (s) { return s.item === l.id && s.act === a; }); }, add = function (t, n, a) { var s = { t: t + ", " + sn(l), done: false, who: nc.owner, due: addDays(TODAY(), n), item: l.id, act: a }; giveStep(s); nc.steps.push(s); };
  if (!isYes(l) && l.st !== "dropped" && !has("yes") && !kindTakes(nc, l, "yes")) add("Client says yes in writing", D.template.stepDays.yes, "yes");
  if (!l.booked && !noSup(l) && l.st !== "dropped" && !has("book") && !kindTakes(nc, l, "book")) add("Book in writing", D.template.stepDays.bookBeforeYes, "book");
}
/* changing the job takes off the items of the old job; no job at all is fine */
function cardJob(c, k) {
  if (c.job === k) return 0;
  var off = D.items.filter(function (l) { return l.card === c.id && l.job !== k; }); off.forEach(function (l) { linkItem(l, ""); });
  clog(c, k ? "Job set to " + J(k).short + (J(c.job) ? " (was " + J(c.job).short + ")" : "") : "Taken off the job " + (J(c.job) ? J(c.job).short : ""));
  stepsFollow(c, function () { c.job = k; }); return off.length;
}
/* the jobs a person may pick on a card: a freelancer sees only the jobs of their own cards */
function pickJobs() { var ks = liveJobs(); return canCost() ? ks : ks.filter(function (k) { return D.cards.some(function (c) { return c.job === k && live(c) && mineCard(c, state.who); }); }); }
function mineCard(c, p) { return c.owner === p || c.members.indexOf(p) >= 0 || c.steps.some(function (s) { return s.who === p; }); }

/* ---------- the add-card box: 1 box for the board, the job's Tasks tab, My tasks and a warning ----------
   Nothing exists before Add card (or Enter) is pressed. The x or Escape closes it and keeps nothing. */
function addBoxHtml(where, fixedJob) {
  var b = state.addBox, sel = function (k, lab, opts, v) { return '<label class="w4-pick"><span class="small">' + lab + '</span><select class="sel" data-ac="' + k + '" aria-label="' + lab + '">' + optsHtml(opts, v) + "</select></label>"; };
  var picks = "";
  if (where === "mine" || where === "warn") picks += sel("list", "List", LN().map(function (n) { return [n, n]; }), b.list);
  if (fixedJob === undefined) picks += sel("job", "Job", [["", "No job"]].concat(pickJobs().map(function (k) { return [k, J(k).short]; })), b.job);
  if (where === "warn" || b.owner !== state.who) picks += sel("owner", "Owner", peopleList(b.owner), b.owner);
  if (where === "warn") picks += '<label class="w4-pick"><span class="small">Final deadline</span><input class="dt" type="date" data-ac="due" value="' + esc(b.due || "") + '"></label>';
  return '<div class="w4-add' + (kindsOn() ? " st-box" : "") + '" data-addbox="' + where + '"><textarea class="inp" id="acTitle" rows="2" placeholder="Type the task" aria-label="Title of the new card">' + esc(b.title) + '</textarea>' + (picks ? '<div class="w4-addp">' + picks + "</div>" : "") + (kindsOn() ? '<div class="w4-addp" id="acKind">' + boxKindHtml() + "</div>" : "") + '<div class="err" id="acErr"></div><div class="w4-addr"><button class="btn btn-sm btn-primary" type="button" data-acadd="1">Add card</button><button class="x" type="button" data-acx="1" aria-label="Close, add nothing" title="Close"><i class=i-x></i></button></div></div>';
}
/* the kind of work in the add box: the pick, what it is, its steps, and its deadline when the job gives one */
function boxJob(b) { return b.where === "job" ? state.job : b.where === "board" && state.filter !== "all" ? state.filter : b.job; }
function boxKindHtml() {
  var b = state.addBox, o = b.kind && kindRec(b.kind), st = o ? kindSteps(b.kind) : [], keep = b.keep || [];
  return '<span id="acGuess">' + boxGuess() + '</span><span class="w4-pick"><span class="small">Kind of work</span><button class="sel st-pick" type="button" data-ackopen="1" aria-expanded="' + !!b.kOpen + '" aria-label="Kind of work: ' + esc(b.kind || "not picked") + '">' + esc(b.kind || "Not picked") + "</button></span>" + (b.kOpen ? '<div class="st-kp">' + kindList(b.kind || "") + "</div>" : "") +
    (b.where !== "warn" && o && (b.due || b.dueOwn || kindDue(b.kind, boxJob(b))) ? '<label class="w4-pick"><span class="small">Final deadline</span><input class="dt" type="date" data-ac="due" value="' + esc(b.due || "") + '" aria-label="Final deadline"></label>' : "") +
    (o ? '<div class="st-list small">' + (o.w ? "<span>" + esc(o.w) + "</span>" : "") + (st.length > 1 ? "<span>" + (keep.length ? "Only " + stepsWord(keep.length) + " needed. Press more, or press again to take it off." : "Need only 1 or 2? Press them.") + "</span>" : "") + (st.length ? "<ol>" + st.map(function (s) { var on = keep.indexOf(s.id) >= 0; return '<li><button type="button" data-ackeep="' + esc(s.id) + '" aria-pressed="' + on + '"' + (keep.length && !on ? ' class="off"' : "") + ">" + esc(s.t) + "</button></li>"; }).join("") + "</ol>" : "") + "</div>" : "");
}
function boxGuess() { var b = state.addBox, g = b.kind ? [] : kindGuess(b.title); return g.map(function (n) { return '<button class="btn btn-sm btn-ghost" type="button" data-ackind="' + esc(n) + '">' + esc(n) + "?</button>"; }).join(""); }
/* a pick in the box: the deadline follows the kind and the job until the person types one */
function boxPick(k, v) {
  var b = state.addBox; b[k] = v; if (k === "due") b.dueOwn = true; if (k === "job" || k === "kind") { if (!b.dueOwn && (b.kind || k === "kind")) { if (b.where !== "warn" || kindDue(b.kind, boxJob(b))) b.due = kindDue(b.kind, boxJob(b)); } }
  var e = document.getElementById("acKind"); if (!e || k === "due" || k === "list" || k === "owner") return; if (k === "kind") { b.kOpen = false; b.keep = []; } e.innerHTML = boxKindHtml(); var d = document.querySelector('.w4-add [data-ac="due"]'); if (d) d.value = b.due || ""; if (k === "kind" && (d = e.querySelector(".st-pick"))) d.focus();
}
function boxOpen(where, list) { return !!state.addBox && state.addBox.where === where && state.addBox.by === state.who && (where !== "job" || state.addBox.at === state.job) && (list === undefined || state.addBox.list === list); }
function openBox(o) {
  var old = state.addBox; state.addBox = Object.assign({ list: LR("do"), job: "", owner: state.who, title: old && !o.title && old.where === o.where ? old.title : "", due: "", asked: "", warn: "", kind: "", kOpen: false, by: state.who, at: state.job }, o);
  if (o.where !== "warn") { renderAll(); var ti = document.getElementById("acTitle"); if (ti) { ti.focus(); if (ti.scrollIntoView) ti.scrollIntoView({ block: "nearest", inline: "nearest" }); } }
}
function closeBox() { var w = state.addBox && state.addBox.where; state.addBox = null; if (w === "warn") closeDlg(); else renderAll(); }
function boxAdd(open) {
  var b = state.addBox; if (!b) return; var t = b.title.replace(/\s+/g, " ").trim();
  if (!t) { var e = document.getElementById("acErr"); if (e) e.textContent = "Type the task first."; return; }
  if (LN().indexOf(b.list) < 0) b.list = LR("do");
  var job = boxJob(b); if (b.kind) t = b.kind + ": " + (t.indexOf(b.kind + ":") === 0 ? t.slice(b.kind.length + 1).trim() : t);
  save();
  var c = makeCard({ job: job, list: b.list, title: t + (b.due ? " | " + dShort(b.due) : ""), owner: b.owner, due: b.due || "", asked: b.asked, warn: b.warn });
  if (b.kind && (b.keep || []).length) onlySteps(c, b.keep.map(function (x) { return c.id + "-" + x; }));
  if (b.where === "warn") { state.addBox = null; closeDlg(); renderAll(); toast("Card added to " + c.list + " for " + P(c.owner) + "."); if (open) openDlg(cardDetail(c.id)); return; }
  if (b.where === "mine") mineFold().later = false;
  b.title = ""; if (b.kind) { b.kind = b.due = ""; b.dueOwn = false; b.keep = []; } renderAll(); toast("Card added to " + c.list + (b.where === "mine" ? (J(c.job) ? ", " + J(c.job).short : ", no job") + (c.due ? "." : ". It has no date yet.") : "."));
  if (open) { state.addBox = null; renderAll(); openDlg(cardDetail(c.id)); return; }
  var ti = document.getElementById("acTitle"); if (ti) ti.focus();
}

/* ---------- Files and notes: every file on the job, in one table ---------- */
function jobFiles(k) {
  var out = [], seen = {}, hid = 0, see = canMoney();
  /* 2 rows are joined only when they are the same stored file: the same full address, or the same file of the same quote. Never because the names match. */
  function push(o) {
    if (!o.url && (!o.path || /no file/i.test(o.path))) return;
    if (o.client && !see) { hid++; return; }
    var key = o.url ? "" : o.same ? o.same + "|" + o.path : /\//.test(o.path) ? o.path : "";
    if (key && seen[key]) { seen[key].more = (seen[key].more || 0) + 1; return; }
    if (key) seen[key] = o;
    o.kind = o.kind || FK("other"); out.push(o);
  }
  (D.files[k] || []).forEach(function (f) { if (f.removed) return; push({ label: f.label, path: f.path, url: f.url, by: f.by, date: f.date, kind: f.kind, lock: lockFile(f), own: f.id, from: "the job", client: (f.kind === FK("signed") || f.kind === FK("invoice")) && f.by !== state.who }); });
  jl(k).forEach(function (l) {
    liveQuotes(l).forEach(function (q) { var r = q.src && quoteRec(q.src.q); ((r && r.files) || []).concat(q.f && ((r && r.files) || []).indexOf(q.f) < 0 ? [q.f] : []).forEach(function (qf) { push({ label: "Quote from " + supName(q), path: qf, item: l.id, q: q.id, kind: FK("quote"), from: "item: " + sn(l), same: q.src ? q.src.q : "", by: r ? r.by : "", date: r ? r.at || r.date : "" }); }); });
    if (l.yes && l.yes.file) push({ label: "Client's yes", path: l.yes.file, item: l.id, from: "item: " + sn(l), date: l.yes.date, client: true });
    if (l.booked && l.booked.file) push({ label: "Booking", path: l.booked.file, item: l.id, from: "item: " + sn(l), date: l.booked.date });
  });
  supInvs(k).forEach(function (v) { if (v.file) push({ label: "Supplier invoice " + v.no, path: v.file, inv: v.id, kind: FK("invoice"), from: "supplier: " + supNm(v), date: v.date }); v.pays.forEach(function (p) { if (p.file) push({ label: "Payment advice, " + v.no, path: p.file, inv: v.id, from: "supplier: " + supNm(v), date: p.date }); }); });
  CM(k).signed.forEach(function (x) { if (x.file) push({ label: "Signed: " + x.no, path: x.file, signed: x.id, kind: FK("signed"), from: "signed paper", date: x.date, client: true }); });
  CM(k).invoices.forEach(function (v) { if (v.file) push({ label: "Client invoice " + v.no, path: v.file, kind: FK("invoice"), from: "client invoice", date: v.date, client: true }); v.rec.forEach(function (r) { if (r.file) push({ label: "Money in, " + v.no, path: r.file, from: "money in", date: r.date, client: true }); }); });
  D.cards.filter(function (c) { return c.job === k; }).forEach(function (c) { c.files.forEach(function (f) { if (!f.removed) push({ label: f.label, path: f.path, url: f.url, by: f.by, date: f.date, kind: f.kind, lock: lockFile(f), card: c.id, from: "card: " + cardHead(c), client: (f.kind === FK("signed") || f.kind === FK("invoice")) && f.by !== state.who }); }); });
  out.forEach(function (f, i) { f.i = i; });
  out.sort(function (a, b) { var x = a.date || "", y = b.date || ""; return x < y ? 1 : x > y ? -1 : a.i - b.i; });
  out.hidden = hid; return out;
}
function dYear(d) { return d ? dShort(d) + " " + String(d).slice(0, 4) : ""; }
function byWhen(f) { return [f.by ? esc(PL(f.by)) : "", dYear(f.date)].filter(Boolean).join(", ") || "not recorded"; }
function fileF() { return state.fileF && state.fileF.job === state.job ? state.fileF : (state.fileF = { job: state.job, q: "", kind: "" }); }
function hidFile(f) { return !canMoney() && (f.kind === FK("signed") || f.kind === FK("invoice")) && f.by !== state.who; }
function removedOf(k) { return { files: (D.files[k] || []).filter(function (f) { return f.removed && !hidFile(f); }), notes: (D.notes[k] || []).filter(function (n) { return n.removed; }), cards: D.cards.filter(function (c) { return c.job === k; }).reduce(function (a, c) { return a.concat(c.files.filter(function (f) { return f.removed && !hidFile(f); }).map(function (f) { return { c: c, f: f }; })); }, []) }; }
function fileRowsHtml(all) {
  var F = fileF(), q = F.q.trim().toLowerCase();
  var rows = all.filter(function (f) { return (!F.kind || (F.kind === "@link" ? !!f.url : f.kind === F.kind)) && (!q || [f.label, f.url || baseName(f.path), f.kind, f.from, f.by ? PL(f.by) : ""].join(" ").toLowerCase().indexOf(q) >= 0); });
  var edit = function (f) {
    var lab = f.own ? "Rename, replace or remove" : f.item ? "Change it on the item" : f.inv ? "Change it on the invoice" : f.card ? "Change it on the card" : f.signed ? "Change it on the signed paper" : "Change it under Money in";
    var at = f.own ? 'data-fedit="' + f.own + '"' : f.item ? 'data-item="' + f.item + '"' + (f.q ? ' data-q="' + f.q + '" data-focus="f"' : "") : f.inv ? 'data-editinvl="' + f.inv + '"' : f.card ? 'data-card="' + f.card + '"' : f.signed ? 'data-kpi="price"' : 'data-kpi="money"';
    return f.lock && (f.own || f.card) ? "" : icoBtn("edit", at, lab, f.label);
  };
  var ico = function (f) { return f.url ? "link" : f.kind === FK("signed") ? "signed" : f.kind === FK("invoice") ? "receipt" : f.kind === FK("quote") ? "file" : "clip"; };
  return (rows.length ? '<div class="w4-fr w4-fhd e-fr"><span>Name</span><span>Kind</span><span>Added from</span><span>Added by</span><span></span></div>' + rows.map(function (f) {
    return '<div class="w4-fr e-fr"><span class="w4-fn"><i class=i-' + ico(f) + "></i>" + fileOpenHtml(f, "e-fl") + '</span><span class="w4-fk"><span class="badge badge-muted">' + esc(f.kind) + "</span>" + (f.url ? '<span class="badge badge-line">Link</span>' : "") + '</span><span class="small w4-ff" title="' + tx(f.from) + '"><span>' + tx(f.from) + "</span>" + (f.more ? '<span class="e-fm">+' + f.more + " more</span>" : "") + '</span><span class="small w4-fb">' + byWhen(f) + '</span><span class="w4-fe">' + edit(f) + "</span></div>";
  }).join("") : '<div class="empty"><i class=i-' + (all.length ? "search" : "file") + "></i><span>" + (all.length ? "No file matches." : "No files yet.") + "</span>" + (all.length ? "" : '<button class="btn btn-sm" type="button" data-w4="addfile"><i class=i-plus></i>Add a link or a file</button>') + "</div>") + (all.hidden ? '<div class="small e-fh"><i class=i-lock></i>Client money papers are not shown: they need the client price tick.</div>' : "");
}
function noteDraft() { return state.noteD && state.noteD.job === state.job ? state.noteD : (state.noteD = { job: state.job, t: "", attn: false }); }
function noteHtml(n) {
  return '<div class="w4-note e-note">' + (n.who ? face(n.who) : '<span class="face e-nof"><i class=i-note></i></span>') + '<div class="e-nb"><div class="e-nh"><b>' + (n.who ? esc(PL(n.who)) : "Note") + "</b>" + (n.who ? '<span class="sr">, </span>' : "") + '<span class="small">' + dYear(n.d) + (n.ed ? " &middot; edited " + dShort(n.ed.date) + " by " + esc(PL(n.ed.who)) : "") + "</span>" + icoBtn("edit", 'data-nedit="' + n.id + '"', "Edit or delete this note", "") + '</div><div class="w4-pre">' + esc(n.t) + "</div>" + (n.attn && !n.resolved ? '<span class="badge badge-warn">Needs attention</span>' : "") +
    (n.resolved ? '<div class="small e-nr"><i class=i-check></i><span>Resolved' + (n.resolved.date ? " " + dShort(n.resolved.date) : "") + (n.resolved.who ? " by " + esc(PL(n.resolved.who)) : "") + (n.resolved.why ? ": " + esc(n.resolved.why) : "") + "</span></div>" : "") + "</div></div>";
}
function renderFiles() {
  var k = state.job, all = jobFiles(k), F = fileF(), N = noteDraft(), rm = removedOf(k), nRm = rm.files.length + rm.notes.length + rm.cards.length;
  var kinds = []; all.forEach(function (f) { if (kinds.indexOf(f.kind) < 0) kinds.push(f.kind); }); if (F.kind && F.kind !== "@link" && kinds.indexOf(F.kind) < 0) F.kind = "";
  var left = '<div class="c8-col"><div class="e-fh1"><b>Files</b><span class="cnt">' + all.length + "</span>" + itip("Every file and link on this job, wherever it was added, newest first.") + '<button class="btn btn-sm btn-primary" type="button" data-w4="addfile"><i class=i-plus></i>Add a link or a file</button></div>' +
    '<div class="e-ff"><label class="fi"><i class=i-search></i><input class="inp" id="fileQ" type="search" placeholder="Search files" aria-label="Search files" value="' + esc(F.q) + '"></label><select class="sel" id="fileKind" aria-label="Kind of file">' + optsHtml([["", "Kind: all"]].concat(kinds.sort().map(function (x) { return [x, x]; }), all.some(function (f) { return f.url; }) ? [["@link", "Links only"]] : []), F.kind) + '</select><button class="btn btn-ghost" type="button" data-w4="removed">Removed (' + nRm + ')</button></div><div id="fileRows">' + fileRowsHtml(all) + "</div></div>";
  var ns = (D.notes[k] || []).filter(function (n) { return !n.removed; });
  var right = '<div class="c8-col"><div class="e-fh1"><b>Notes</b><span class="cnt">' + ns.length + '</span></div><textarea class="inp c8-nb" id="noteBox" rows="2" placeholder="Write a note" aria-label="New note">' + esc(N.t) + '</textarea><div class="w4-nadd"><button class="btn btn-sm" type="button" data-w4="addnote">Add note</button><label class="tick small"><input type="checkbox" id="noteAttn"' + (N.attn ? " checked" : "") + '> Needs attention</label></div><div class="err" id="noteErr"></div><div class="e-notes">' + (ns.slice().reverse().map(noteHtml).join("") || '<div class="empty"><i class=i-note></i><span>No notes yet.</span></div>') + "</div></div>";
  document.getElementById("t-files").innerHTML = '<div class="card"><div class="c8-two w4-two e-two">' + left + right + "</div></div>";
}
/* one form for a card and for a job: paste a link, or choose a file */
function fileTarget(tg) { return tg.card ? cardById(tg.card).files : (D.files[tg.job] = D.files[tg.job] || []); }
function fileBack(tg) { return tg.card ? function () { openDlg(cardDetail(tg.card)); } : null; }
function kindOpts(keep) { return optOn("fileKinds", keep).filter(function (n) { return canMoney() || n === keep || !LIVE.moneyKind(n); }).map(function (n) { return [n, n]; }); }
function doneBack(back) { w1Back = null; if (back) { renderAll(); back(); } else { closeDlg(); renderAll(); } }
function attachForm(tg) {
  var back = fileBack(tg);
  formDlg("Add a link or a file", "Paste a link, or choose a file from this computer.", [
    { k: "url", label: "Link", ph: "https://" }, { k: "file", label: "Or a file", type: "file" },
    { k: "label", label: "What it is", ph: "Venue floor plan", grp: "a" }, { k: "kind", label: "Kind", type: "select", value: FK("other"), options: kindOpts(), grp: "a" }], "Add", function (v) {
      var u = v.url ? safeUrl(v.url) : "", bad = !v.url && !v.file ? "Paste a link or choose a file." : v.url && v.file ? "Add 1 at a time: the link or the file." : v.url && !u ? "That is not a web link. A link starts with http or https." : "";
      if (bad) { if (v.file) delete BLOBS[v.file]; return bad; }
      save(); var lab = v.label || (v.file ? baseName(v.file) : u.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, ""));
      fileTarget(tg).push({ id: nid("f"), label: lab, path: v.file || "", url: u, kind: v.kind, by: state.who, date: TODAY(), removed: null });
      if (tg.card) clog(cardById(tg.card), (u ? "Link" : "File") + " added: " + lab);
      doneBack(back); toast((u ? "Link" : "File") + " added.");
    });
  if (back) backTo(back);
}
function fileEditForm(tg, id) {
  var arr = fileTarget(tg), f = arr.filter(function (x) { return x.id === id; })[0], back = fileBack(tg); if (!f || !canCost() || lockFile(f)) return;
  var fields = [{ k: "label", label: "What it is", value: f.label, req: true, grp: "a" }, { k: "kind", label: "Kind", type: "select", value: f.kind || FK("other"), options: kindOpts(f.kind), grp: "a" }];
  fields.push(f.url ? { k: "url", label: "Link", value: f.url, req: true, hint: "A new link moves the old one to Removed." } : { k: "file", label: "Replace it with", type: "file", hint: "The old file moves to Removed." });
  formDlg(f.url ? "Edit link" : "Edit file", f.url ? "" : esc(baseName(f.path)), fields, "Save", function (v) {
    var u = f.url ? safeUrl(v.url) : ""; if (f.url && !u) return "That is not a web link. A link starts with http or https.";
    var swap = f.url ? u !== f.url : !!v.file, wasNm = baseName(f.path || ""), np = swap || f.url ? "" : LIVE.rekind(f.path, v.kind); save();
    if (swap && !f.url && v.label === f.label && (f.label === wasNm || f.label === f.path)) v.label = baseName(v.file);
    if (swap) { arr.push(Object.assign({}, f, { id: nid("f"), removed: { who: state.who, date: TODAY(), why: "Replaced" } })); f.url = u; f.path = f.url ? "" : v.file; f.by = state.who; f.date = TODAY(); }
    if (np) f.path = np; /* now a client paper: it was stored again where only people with the client price tick can open it */
    f.label = v.label; f.kind = v.kind; if (tg.card) clog(cardById(tg.card), "Attachment " + (swap ? "replaced: " : "edited: ") + f.label);
    doneBack(back); toast(swap ? "Replaced. The old one is under Removed." : "Saved.");
  }, [["Remove", function () { save(); f.removed = { who: state.who, date: TODAY(), why: "Removed" }; if (tg.card) clog(cardById(tg.card), "Attachment removed: " + f.label); doneBack(back); toast("Removed. Find it under Removed."); }]]);
  if (back) backTo(back);
}
function removedDlg(tg) {
  var rows = [], add = function (name, what, r, ref, lock) { rows.push('<div class="e-rm"><span class="e-wn"><b>' + name + '</b><span class="small">' + what + ". " + esc(r.why || "Removed") + " " + dShort(r.date) + " by " + esc(PL(r.who)) + '</span></span><button class="btn btn-sm" type="button" data-w4back="' + ref + '"' + (canCost() && !lock ? "" : " hidden") + ">Restore</button></div>"); };
  if (tg.card) cardById(tg.card).files.forEach(function (f) { if (f.removed && !hidFile(f)) add(tx(f.label), f.url ? "Link" : "File", f.removed, "card|" + tg.card + "|" + f.id, lockFile(f)); });
  else {
    var r = removedOf(tg.job);
    r.files.forEach(function (f) { add(esc(f.label), (f.url ? "Link" : "File") + (f.url || lockFile(f) ? "" : ", " + esc(baseName(f.path))), f.removed, "file|" + tg.job + "|" + f.id, lockFile(f)); });
    r.cards.forEach(function (x) { add(esc(x.f.label), "On the card " + esc(cardHead(x.c)), x.f.removed, "card|" + x.c.id + "|" + x.f.id, lockFile(x.f)); });
    r.notes.forEach(function (n) { add('<span class="w4-pre">' + esc(n.t) + "</span>", "Note", { why: "Deleted", who: n.removed.who, date: n.removed.date }, "note|" + tg.job + "|" + n.id); });
  }
  openDlg(head("Removed", "Files, links and notes taken off this " + (tg.card ? "card" : "job") + ".") + (rows.length ? '<div class="e-list">' + rows.join("") + "</div>" : '<div class="empty"><i class=i-archive></i><span>Nothing removed.</span></div>'));
  state.rmFrom = tg; if (tg.card) backTo(fileBack(tg));
}
/* a note, and a warning typed by hand, are 1 record: a note with a Needs attention tick */
function noteById(k, id) { return (D.notes[k] || []).filter(function (n) { return n.id === id; })[0]; }
function addNote(k, t, attn) { (D.notes[k] = D.notes[k] || []).push({ id: nid("nt"), t: t, d: TODAY(), who: state.who, attn: !!attn, resolved: null, ed: null, removed: null }); }
function noteForm(id) {
  var k = state.job, n = id ? noteById(k, id) : null;
  formDlg(n ? "Edit note" : "New note", n ? "" : "With the tick on, it shows under Needs attention until someone resolves it.", [{ k: "t", label: "Note", type: "textarea", value: n ? n.t : "", req: true }, { k: "attn", label: "Needs attention", type: "checkbox", value: n ? n.attn && !n.resolved : true }], n ? "Save" : "Add note", function (v) {
    save();
    if (!n) addNote(k, v.t, v.attn);
    else { if (n.t !== v.t) { n.t = v.t; n.ed = { who: state.who, date: TODAY() }; } if (v.attn) { n.attn = true; n.resolved = null; } else if (n.attn && !n.resolved) n.attn = false; }
    closeDlg(); renderAll(); toast(n ? "Note saved." : "Note added.");
  }, n ? [["Delete note", function () { save(); n.removed = { who: state.who, date: TODAY() }; closeDlg(); renderAll(); toast("Note deleted. Find it under Removed."); }]] : null);
}

/* ---------- Needs attention: what a person did with a row ----------
   The checks themselves stay in problems(). Here a row is hidden, brought back, switched off for a job, or tied to a card. */
function ruleNo(name) { for (var i = 0; i < RULES.length; i++) if (RULES[i][0] === name) return i; return -1; }
function canRuleOff(k) { return isAdmin() || (J(k) && J(k).lead === state.who); }
/* a row's steady name: what it is about, without the dates and amounts that move */
function warnStem(key) { var a = String(key).split(":"); return /^(cards|nocost|orphan|stage|lowmargin|latebill|noproof)$/.test(a[0]) ? a[0] : a[0] + ":" + a[1]; }
function warnDate(key) { var m = /:(\d{4}-\d\d-\d\d)$/.exec(key); return m ? m[1] : ""; }
/* an older record does not say if the row was red when it was marked: a row with a date was amber up to that date */
function seenRed(key, s) { if (typeof s.red === "boolean") return s.red; var d = /^(valid|due|order):/.test(key) ? warnDate(key) : ""; return d ? s.date > d : true; }
function warnWrap(k, out) {
  var j = J(k), t = TODAY(), off = j.ruleOff || {}, nr = ruleNo("Added by a person");
  (D.notes[k] || []).forEach(function (n) { if (n.attn && !n.resolved && !n.removed) out.push({ rule: nr, key: "w:" + n.id, t: '<span class="w4-pre">' + esc(n.t) + '</span> <span class="small">(' + [n.who ? esc(PL(n.who)) : "", dShort(n.d)].filter(Boolean).join(", ") + ")</span>", fix: { w: n.id }, grey: false }); });
  return out.filter(function (o) { return !off[RULES[o.rule][0]]; }).map(function (o) {
    var s = j.seen[o.key], red = !warnSoon(o); o.seen = null; o.back = null;
    if (s) { if (s.until ? !red && t < s.until : !red || seenRed(o.key, s)) o.seen = s; else o.back = s; }
    return o;
  });
}
function warnCard(k, p) { var st = warnStem(p.key); return D.cards.filter(function (c) { return c.job === k && c.warn === st && c.list !== ARCH; }).pop() || null; }
/* a card title everyone on the board can read: the first sentence of the warning, cut before the first amount */
function warnTitle(p) {
  if (p.name) return p.name;
  var d = document.createElement("div"); d.innerHTML = p.t; d.querySelectorAll(".small").forEach(function (x) { x.remove(); });
  var s = d.textContent.replace(/\s+/g, " ").trim(), m = s.search(/\s\(?(received )?-?\d{1,3}(,\d{3})*\.\d{2}\b/), cut = m >= 0;
  if (cut) s = s.slice(0, m).replace(/(\s+(by|of|at|to|up to|add up to|is|costs|was paid|for))+$/i, "").trim();
  s = s.replace(/([^.]{12,}?[^\d.])\.\s.*$/, "$1").replace(/[.;:,]+$/, "");
  if (s.length > 110) s = s.slice(0, 108).replace(/\s+\S*$/, "") + "...";
  return (cut ? "Check: " : "") + s;
}
function warnCardDlg(key) {
  var k = state.job, p = problems(k).filter(function (x) { return x.key === key; })[0]; if (!p) return;
  openBox({ where: "warn", job: k, title: warnTitle(p), asked: "Needs attention, " + J(k).short + ", " + dShort(TODAY()), warn: warnStem(key), due: /^(valid|due|order):/.test(key) && warnDate(key) > TODAY() ? warnDate(key) : "" });
  openDlg(head("Make a card", "For " + jobLabel(k) + ". The whole board can read the title, so amounts are left out.") + addBoxHtml("warn", k));
  var ti = document.getElementById("acTitle"); if (ti) ti.focus();
}
function hideForm(key) {
  var k = state.job, p = problems(k).filter(function (x) { return x.key === key; })[0]; if (!p) return; var red = !warnSoon(p), later = !red && !p.grey;
  var d = warnDate(key), tm = addDays(TODAY(), 1), txt = '<span class="w4-wq">' + p.t + "</span>";
  if (later) formDlg("Remind me later", txt, [{ k: "until", label: "Bring it back on", type: "date", value: d ? (d > tm ? d : tm) : addDays(TODAY(), 7), req: true, hint: "It also comes back the day it turns red." }, { k: "note", label: "Why it can wait", req: true, ph: "The supplier holds the price" }], "Remind me", function (v) {
    if (v.until <= TODAY()) return "Pick a day after today.";
    save(); J(k).seen[key] = { note: v.note, who: P(state.who), date: TODAY(), until: v.until, red: false }; closeDlg(); renderAll(); toast("It comes back on " + dShort(v.until) + ".");
  });
  else formDlg("Mark seen", txt, [{ k: "note", label: "Why it is fine for now", req: true, ph: "Agreed with the client; settled in the final invoice" }], "Mark seen", function (v) {
    save(); J(k).seen[key] = { note: v.note, who: P(state.who), date: TODAY(), red: red }; closeDlg(); renderAll(); toast("Marked seen.");
  });
}
function ruleOffForm(key) {
  var k = state.job, ps = problems(k), p = ps.filter(function (x) { return x.key === key; })[0]; if (!p || !canRuleOff(k)) return;
  var name = RULES[p.rule][0], n = ps.filter(function (x) { return x.rule === p.rule; }).length;
  formDlg("Does not apply to this job", "This switches off <b>" + esc(name) + "</b> for " + jobLabel(k) + " and takes away " + n + " row" + (n === 1 ? "" : "s") + ". Other jobs keep it. Switch it on again under Seen and resolved.", [{ k: "why", label: "Reason", req: true, ph: "The client pays after the event" }], "Switch it off", function (v) {
    save(); J(k).ruleOff[name] = { why: v.why, who: state.who, date: TODAY() }; jlog(J(k), "Warning switched off for this job, \"" + name + "\": " + v.why); closeDlg(); renderAll(); toast("Switched off for this job.");
  });
}
function seenCount(k, all) { return all.filter(function (p) { return p.seen; }).length + (D.notes[k] || []).filter(function (n) { return n.attn && n.resolved && !n.removed; }).length + Object.keys(J(k).ruleOff || {}).length; }
/* the buttons every row carries: a card, later or seen, and not for this job */
function warnAct(p) {
  var k = state.job, f = p.fix || {}, b = "";
  if (!f.make && !warnCard(k, p)) b += warnIco('data-warncard="' + esc(p.key) + '"', "a-card", "Make a card");
  if (f.w) return b;
  b += p.grey || !warnSoon(p) ? warnIco('data-seen="' + esc(p.key) + '"', "eye", "Seen") : warnIco('data-seen="' + esc(p.key) + '"', "clock", "Remind me later");
  if (canRuleOff(k)) b += warnIco('data-ruleoff="' + esc(p.key) + '"', "off", "Does not apply to this job");
  return b;
}
function warnBack(p) { return p.back ? '<span class="w4-pre">' + (p.back.until ? "Back from Remind me later: " : "Back from Seen: ") + esc(p.back.who) + ", " + dShort(p.back.date) + ", \"" + esc(p.back.note) + "\"</span>" : ""; }
/* every file and link a person added to a job or a card */
function allFiles() { return Object.keys(D.files).reduce(function (a, k) { return a.concat(D.files[k]); }, []).concat(D.cards.reduce(function (a, c) { return a.concat(c.files); }, [])); }

/* ---------- Ops board ---------- */
function faces(c) { return '<span class="faces">' + [c.owner].concat(c.members.filter(function (p) { return p !== c.owner; })).map(function (p) { return face(p); }).join("") + "</span>"; }
function doneTick(c, off) { var dn = isDone(c); return '<input type="checkbox" class="rtick" data-mtdone="' + c.id + '"' + (dn ? " checked" : "") + (off ? " disabled" : "") + ' aria-label="' + (dn ? "Not done: put it back: " : "Done: move to " + esc(DONE) + ": ") + tx(cardHead(c)) + '" title="' + (dn ? "Put it back" : "Done") + '">'; }
function cardHtml(c) {
  var nd = nextDue(c), dnc = isDone(c), late = isLate(c);
  var h = cardHead(c), m = /^([^:]{2,40}):\s*(.+)$/.exec(h);
  var kind = m ? m[1] : "", title = m ? m[2] : h;
  /* a badge is an icon and a number; its full words are in the tip */
  var bd = function (ic, t, tip, cls) { return '<span class="cb' + (cls ? " " + cls : "") + '" title="' + tip + '"><i class=' + ic + "></i>" + t + "</span>"; };
  var stp = nd && nd !== c.due ? "The next step is" : "It is", due = !nd ? '<span class="cb">No date</span>' :
    bd("i-clock", dShort(nd) + (late ? '<span class="sr">, late</span>' : ""), dnc ? "Done. The date was " + dShort(nd) : late ? "Late. " + stp + " due on " + dShort(nd) : stp + " due on " + dShort(nd), dnc ? "good" : late ? "bad" : nd <= addDays(TODAY(), 1) ? "warn" : "");
  var n = needed(c).length, dn = needed(c).filter(stepOff).length;
  var st = n ? bd("i-steps", dn + "/" + n, dn + " of " + n + " steps done" + (c.starter ? ". These are the starter steps" : ""), dn === n ? "good" : "") : "";
  var nf = c.files.filter(function (f) { return !f.removed; }).length, nc = c.comments.length;
  var fl = (nf ? bd("i-clip", nf, nf + (nf === 1 ? " attachment" : " attachments")) : "") + (nc ? bd("i-comment", nc, nc + (nc === 1 ? " comment" : " comments")) : "");
  var its = D.items.filter(function (l) { return l.card === c.id; }), itl = "";
  if (its.length) {
    var sts = its.map(function (l) { return l.st; }), same = sts.every(function (x) { return x === sts[0]; });
    itl = '<span class="ilink" data-openline="' + its[0].id + '" title="' + esc(its.map(function (l) { return sn(l) + ": " + ST[l.st]; }).join("\n")) + '"><i class=i-link></i><span>' + (its.length === 1 ? esc(sn(its[0])) + " &middot; " + esc(ST[its[0].st]) : its.length + " items &middot; " + (same ? "all " + esc(ST[sts[0]]).toLowerCase() : esc(its.map(sn).join(", ")))) + "</span></span>";
  }
  return '<div class="tcard c1' + (dnc ? " w4-dn" : "") + '" draggable="true" data-card="' + c.id + '" tabindex="0"><div class="k-row">' + jobLabel(c.job) + (kind ? '<span class="c1-kind">' + tx(kind) + "</span>" : "") + trainTag(c.job) + '</div><div class="w4-ct">' + doneTick(c) + '<div class="tcard-title c1-title' + (kind ? " up" : "") + '">' + tx(title) + "</div></div>" + (nextStep(c) ? '<div class="st-next">Next: ' + tx(nextStep(c)) + "</div>" : "") + itl + '<div class="tcard-meta"><span class="cbs">' + due + st + fl + "</span>" + faces(c) + "</div></div>";
}
/* where: "board" for the Ops board, "job" for a job's Tasks tab. On the job, a list with no card starts folded to a strip. */
function boardHtml(filter, where) {
  where = where || "board"; var late = where === "job" && state.lateOnly === filter, opened = state.laneOpen || (state.laneOpen = {});
  return D.lists.map(function (Lo, li) { var L = Lo.name, key = where + "|" + L;
    var cs = D.cards.filter(function (c) { return c.list === L && live(c) && (filter === "all" || c.job === filter) && (!late || isLate(c)); });
    var box = boxOpen(where, L);
    if (where === "job" && !cs.length && !box && !opened[filter + "|" + L]) return '<button type="button" class="lane w4-fold" data-list="' + esc(L) + '" data-laneopen="' + esc(filter + "|" + L) + '" title="Open this list" aria-label="Open the list ' + esc(L) + ', 0 cards"><span class="small">0</span><span class="w4-fname">' + esc(L) + "</span></button>";
    var on = state.laneMenu === key, mi = function (at, t, ic) { return '<button class="w1-mi" type="button" role="menuitem" ' + at + "><i class=" + ic + "></i>" + t + "</button>"; };
    var menu = !on ? "" : '<span class="w1-pmenu w4-lmenu" role="menu">' + (canCost() ? mi('data-addcard="' + esc(L) + '"', "Add a card", "i-plus") : "") + (Lo.role ? '<span class="small w2-mnote">A standard list: its name and place stay.</span>' : (li > 0 ? mi('data-lmove="' + li + ':-1"', "Move left", "i-arrow-left") : "") + (li < D.lists.length - 1 ? mi('data-lmove="' + li + ':1"', "Move right", "i-arrow-right") : "") + mi('data-lrename="' + li + '"', "Rename", "i-edit") + mi('data-ldel="' + li + '"', "Delete", "i-trash")) + (where === "job" && !cs.length ? mi('data-lanefold="' + esc(filter + "|" + L) + '"', "Fold", "i-left") : "") + "</span>";
    return '<div class="lane" data-list="' + esc(L) + '"><div class="lane-head"><span>' + esc(L) + ' <span class="small">' + cs.length + '</span></span><span class="w1-pmw"><button class="w4-dots" type="button" data-lanemenu="' + esc(key) + '" aria-haspopup="true" aria-expanded="' + on + '" aria-label="Menu of the list ' + esc(L) + '"><i class=i-dots></i></button>' + menu + "</span></div>" + '<div class="ln-b">' + cs.map(cardHtml).join("") + "</div>" + (box ? addBoxHtml(where, where === "job" || filter !== "all" ? filter : undefined) : '<button class="addcard" type="button" data-addcard="' + esc(L) + '"><i class=i-plus></i>Add a card</button>') + "</div>";
  }).join("") + '<div class="lane addlist"><button class="addcard" type="button" data-act="addlist"><i class=i-plus></i>Add a list</button></div>';
}
function renderBoard() {
  if (state.filter !== "all" && (!J(state.filter) || J(state.filter).archived)) state.filter = "all";
  var ch = function (k, inner) { return '<button class="tab bf' + (state.filter === k ? " is-active" : "") + '" data-f="' + k + '" type="button" aria-pressed="' + (state.filter === k) + '">' + inner + "</button>"; }, all = state.filter === "all";
  document.getElementById("boardFilter").innerHTML = ch("all", "All jobs") + liveJobs().map(function (k) { return ch(k, jobLabel(k, "", true)); }).join("");
  if (all) document.getElementById("v-board").style.removeProperty("--bd"); else document.getElementById("v-board").style.setProperty("--bd", J(state.filter).colour);
  boardPut(document.getElementById("boardAll"), boardHtml(state.filter, "board"));
  document.getElementById("boardCount").textContent = D.lists.length + " lists. Scroll sideways to see them all \u2192";
  document.getElementById("archBtn").innerHTML = '<i class=i-archive></i><span class="ar-w">Archived </span>(' + D.cards.filter(function (c) { return c.list === ARCH; }).length + ")";
}
/* each list scrolls by itself: it keeps its place when the board is drawn again, and shows its end when the add box opens or a card joins it */
function boardPut(el, html) {
  var at = {}, each = function (f) { el.querySelectorAll(".lane > .ln-b").forEach(function (b) { f(b, b.parentNode.dataset.list, !!b.parentNode.querySelector(".w4-add")); }); };
  each(function (b, L, box) { at[L] = { y: b.scrollTop, n: b.children.length, box: box }; });
  el.innerHTML = html;
  each(function (b, L, box) { var o = at[L]; b.scrollTop = box && (!o || !o.box || b.children.length > o.n) ? b.scrollHeight : o ? o.y : 0; });
}
function renderJobTasks() {
  var k = state.job, el = document.getElementById("t-tasks"), was = el.querySelector(".board"), x = was ? was.scrollLeft : 0;
  var cs = jobCards(k), nl = cs.filter(isLate).length, on = state.lateOnly === k;
  boardPut(el, '<div class="w4-tbar">' + (on ? '<span class="c7-fchip w4-late">Late only<button type="button" class="r-cx" data-w4="lateoff" aria-label="Show every card" title="Show every card"><i class=i-x></i></button></span><span class="small">' + nl + " of " + cs.length + " cards</span>" : (nl ? '<button class="btn btn-sm" type="button" data-w4="lateon"><i class=i-filter></i>Late only</button>' : "") + '<span class="small">' + cs.length + " card" + (cs.length === 1 ? "" : "s") + ", " + nl + " late</span>") + itip("The same cards as on the Ops board. A list with no card is folded: press it to open.") + '</div><div class="board" style="--bd:' + esc(J(k).colour) + '">' + boardHtml(k, "job") + "</div>");
  if (x) el.querySelector(".board").scrollLeft = x;
}

/* ---------- My tasks ---------- */
function mineFold() { return state.mineFold || (state.mineFold = { given: false, late: false, week: false, later: true, done: true }); }
/* whose list is on screen: your own, or a teammate's to read. A freelancer sees only their own. */
function mineWho() { var p = state.mineOf && state.mineOf.by === state.who ? state.mineOf.p : ""; return canCost() && p && D.people[p] && !D.people[p].left ? p : state.who; }
function mineRows(who) {
  var rows = [], t = TODAY();
  D.cards.forEach(function (c) {
    if (isDone(c) || !live(c)) return;
    var h = cardHead(c); stepIds(c);
    var on = c.owner === who || c.members.indexOf(who) >= 0, now = guided(c) ? c.steps[stepNow(c)] : null;
    if (on) rows.push({ next: nextStep(c), due: nextDue(c), what: h, job: c.job, late: isLate(c), card: c.id, list: c.list, kind: c.owner === who ? "" : "you are on it", given: (c.given || {})[who] || null });
    /* a step that came with the kind of work and has no date shows when it is its turn, and not beside its own card, or 1 card would fill the list */
    c.steps.forEach(function (s, si) { if (s.who === who && !stepOff(s) && (!s.k || s.due || s.given || (!on && (s === now || (D.people[who] || {}).role === "freelancer")))) rows.push({ due: s.due, what: s.t, on: h, job: c.job, late: !!s.due && s.due < t, card: c.id, step: c.id + ":" + si, sid: s.id, list: c.list, kind: "step", given: s.given || null }); });
  });
  return rows.sort(function (a, b) { return (a.due || "9") < (b.due || "9") ? -1 : (a.due || "9") > (b.due || "9") ? 1 : 0; });
}
/* what a person finished in the last 14 days: their cards in Done, and the steps they ticked */
function mineDone(who) {
  var from = addDays(TODAY(), -14), rows = [];
  D.cards.forEach(function (c) {
    if (c.list === ARCH || (c.job && !live(c))) return; var h = cardHead(c);
    if (isDone(c) && c.done && c.done.at >= from && (c.owner === who || c.members.indexOf(who) >= 0 || c.done.by === who)) rows.push({ due: c.done.at, what: h, job: c.job, card: c.id, list: c.list, kind: c.done.by === who ? "" : "ticked by " + P(c.done.by), back: c.done.from });
    c.steps.forEach(function (s, si) { if (s.done && s.doneAt && s.doneAt >= from && s.doneBy === who) rows.push({ due: s.doneAt, what: s.t, on: h, job: c.job, card: c.id, step: c.id + ":" + si, sid: s.id, list: c.list, kind: "step" }); });
  });
  return rows.sort(function (a, b) { return a.due < b.due ? 1 : a.due > b.due ? -1 : 0; });
}
function spanTxt(a, b) { return (a.slice(0, 7) === b.slice(0, 7) ? String(+a.slice(8, 10)) : dShort(a)) + " to " + dShort(b); }
/* jobs sit under their client; a job named like its client, or with no client, stands alone; closed jobs and jobs with no row are left out */
function jobOpts(rows) {
  var ks = liveJobs().filter(function (k) { return rows.some(function (r) { return r.job === k; }); }), by = {}, out = [];
  ks.forEach(function (k) { var c = J(k).client && D.clients[J(k).client] ? J(k).client : ""; (by[c || "@" + k] = by[c || "@" + k] || []).push(k); });
  Object.keys(by).forEach(function (c) {
    var name = function (k) { return J(k).short + (J(k).real === false ? " (sample)" : ""); };
    if (c.charAt(0) === "@" || (by[c].length === 1 && D.clients[c].name === J(by[c][0]).short)) { out.push(["j:" + by[c][0], name(by[c][0])]); return; }
    out.push(["c:" + c, D.clients[c].name]); by[c].forEach(function (k) { out.push(["j:" + k, name(k), "c:" + c]); });
  });
  if (rows.some(function (r) { return !r.job; })) out.push(["none", "No job"]);
  return out;
}
/* ticking a client ticks its jobs; unticking one of its jobs unticks the client and leaves the others ticked */
function mineTick(v, on) {
  var F = state.fp.mine.job, kids = function (c) { return liveJobs().filter(function (k) { return "c:" + J(k).client === c; }); };
  F[v] = on;
  if (v.slice(0, 2) === "c:") kids(v).forEach(function (k) { F["j:" + k] = on; });
  if (v.slice(0, 2) === "j:" && !on) { var c = "c:" + J(v.slice(2)).client; F[c] = false; }
}
function renderMine() {
  var who = mineWho(), mine = who === state.who, all = mineRows(who), done = mineDone(who), t = TODAY(), wk = addDays(t, 7), fold = mineFold();
  var jobVals = function (r) { return !r.job ? ["none"] : ["j:" + r.job].concat(J(r.job) && J(r.job).client ? ["c:" + J(r.job).client] : []); };
  var fp = fpBuild("mine", [
    { k: "job", label: "Client and job", opts: jobOpts(all).map(function (o) { var jk = o[0].slice(0, 2) === "j:" ? o[0].slice(2) : ""; return jk ? [o[0], o[1], o[2], jobLabel(jk) + esc(o[1].slice(J(jk).short.length))] : o; }), of: jobVals, few: 14 },
    { k: "list", label: "List", opts: LN().map(function (n) { return [n, n]; }), of: function (r) { return [r.list]; }, few: 14 }], all);
  var grp = { given: [], late: [], week: [], later: [] };
  fp.rows.forEach(function (r) { grp[r.given ? "given" : r.late ? "late" : r.due && r.due <= wk ? "week" : "later"].push(r); });
  var row = function (r) {
    var off = mine ? "" : ' disabled title="Ticks are off while you read this list"', km = r.step ? null : /^([^:]{2,40}:)(\s*.+)$/.exec(r.what), jb = J(r.job), sub = [];
    var tick = r.step ? '<input type="checkbox" class="rtick" data-step="' + r.step + '" data-sid="' + esc(r.sid) + '"' + (r.back !== undefined || r.isDone ? " checked" : "") + off + ' aria-label="' + (r.isDone ? "Untick" : "Tick") + " this step: " + tx(r.what) + '">' : doneTick(cardById(r.card), !mine);
    if (r.on) sub.push("Step on " + tx(r.on)); else if (r.kind) sub.push(esc(mine ? cap(r.kind) : cap(r.kind.replace("you are", P(who) + " is"))));
    if (r.next) sub.push("Next: " + tx(r.next));
    if (jb && jb.real === false) sub.push("Sample job");
    if (r.given && !r.isDone) sub.push("from " + esc(PL(r.given.by)) + ", " + (r.given.at === t ? "today" : dShort(r.given.at)));
    return '<div class="c3-row' + (r.isDone ? " w4-drow" : "") + '">' + tick + '<div class="c3-t"><span class="linky" role="button" tabindex="0" data-card="' + r.card + '">' + (km ? '<span class="c3-k">' + tx(km[1]) + "</span>" + tx(km[2]) : tx(r.what)) + "</span>" + (sub.length ? '<span class="small">' + sub.join(" &middot; ") + "</span>" : "") + "</div>" +
      (r.given && !r.isDone && mine ? '<button class="btn btn-sm w4-got" type="button" data-gotit="' + (r.step || r.card) + (r.sid ? '" data-sid="' + esc(r.sid) : "") + '" aria-label="Got it: ' + tx(r.what) + '">Got it</button>' : "") +
      '<div class="c3-g">' + jobLabel(r.job) + '<span class="badge badge-muted"' + (r.isDone && r.back ? ' title="Untick it and it goes back to ' + esc(r.back) + '"' : "") + ">" + esc(r.isDone && r.back ? r.back : r.list) + "</span></div>" +
      '<span class="c3-date' + (r.late && r.given ? " bad-text" : "") + '">' + (r.due ? dShort(r.due) + (r.late ? '<span class="sr">, late</span>' : "") : '<span class="c3-nd">No date</span>') + "</span></div>";
  };
  var sec = function (key, name, g, cls, note) {
    if (!g.length) return ""; var shut = !!fold[key];
    return '<button type="button" class="c3-grp w4-grp' + (cls || "") + '" data-minefold="' + key + '" aria-expanded="' + !shut + '"><span class="c8-chev' + (shut ? "" : " open") + '" aria-hidden="true"></span>' + name + ' <span class="small">' + (note || g.length) + "</span></button>" + (shut ? "" : '<div class="c3-rows">' + g.map(row).join("") + "</div>");
  };
  var months = {}; grp.later.forEach(function (r) { var m = r.due ? new Date(r.due + "T00:00:00").toLocaleDateString("en-GB", { month: "long" }) : "no date"; months[m] = (months[m] || 0) + 1; });
  done.forEach(function (r) { r.isDone = true; });
  var list = sec("given", mine ? "New for you" : "New for " + esc(P(who)), grp.given, " w4-new") + sec("late", "Late", grp.late, " bad-text") + sec("week", "This week, " + spanTxt(t, wk), grp.week) +
    sec("later", "Later", grp.later, " c3-mut", (Object.keys(months).length > 1 ? grp.later.length + ": " : "") + Object.keys(months).map(function (m) { return months[m] + (m === "no date" ? " with no date" : " in " + m); }).join(", "));
  if (!fp.rows.length && all.length) list = '<div class="empty"><i class=i-filter></i>Nothing matches these filters.</div>';
  var dn = sec("done", "Done lately", done, " c3-mut", done.length + ", last 14 days");
  var pick = document.getElementById("mineWhoBox"); pick.hidden = !canCost(); document.querySelector("#v-mine [data-addcard]").hidden = !canCost(); /* the database takes no new card from a freelancer */
  pick.innerHTML = '<label class="sr" for="mineWho">Whose tasks to show</label>' + face(who) + '<select class="sel" id="mineWho">' + optsHtml(activePeople().sort(function (a, b) { return (a === state.who ? -1 : b === state.who ? 1 : 0); }).map(function (p) { return [p, p === state.who ? "My own tasks" : "Tasks of " + P(p)]; }), who) + "</select>";
  var box = boxOpen("mine") ? addBoxHtml("mine") : "";
  var read = mine ? "" : '<div class="w4-read"><i class=i-eye></i><span>You are reading ' + esc(P(who)) + "'s list. Ticks are off." + '</span><button class="btn btn-sm" type="button" data-w4="mineback">Back to mine</button></div>';
  document.getElementById("mineRows").innerHTML = box + read + (all.length ? '<div class="c7-mine">' + fp.panel + '<div class="c7-mm">' + fp.bar + list + dn + "</div></div>" :
    '<div class="empty w4-none"><i class=i-check-circle></i><span><b>Nothing is assigned to ' + (mine ? "you" : esc(P(who))) + " yet.</b>" + (mine ? " Cards and steps given to you show here." : "") + "</span></div>" + (dn ? '<div class="c7-mm">' + dn + "</div>" : ""));
  var cPp = sum(liveJobs(), function (k) { return noPaper(k).length; }), cPe = document.getElementById("cPaper"); cPe.textContent = cPp || ""; cPe.title = cPp ? cPp + " confirmed item" + (cPp === 1 ? "" : "s") + " with nothing signed" : "";
  document.getElementById("cMine").textContent = (mine ? all.length : mineRows(state.who).length) || "";
}

/* ---------- an opened card, in Trello's order ----------
   A pick (date, member, job, list) saves at once. Typed text has its own Save beside it and is kept in state.cv until it is saved or discarded. */
function cv4(id) { if (!state.cv || state.cv.id !== id) state.cv = { id: id, txt: {}, was: {}, pop: "", log: false, ns: null }; return state.cv; }
function stepIds(c) { c.steps.forEach(function (s) { if (!s.id) s.id = nid("s"); }); }
/* a step is found by its own number, so a change by someone else never moves a tick or a text to another step */
function stepById(c, id) { stepIds(c); return c.steps.filter(function (s) { return s.id === id; })[0]; }
function txtBase(c, k) { return k === "title" ? c.title : k === "desc" ? c.desc || "" : k === "asked" ? c.asked || "" : k.slice(0, 2) === "s:" ? (stepById(c, k.slice(2)) || { t: "" }).t : k.slice(0, 2) === "c:" ? (c.comments.filter(function (x) { return x.id === k.slice(2); })[0] || { t: "" }).t : ""; } /* "ch:" is the line of Changes asked */
/* what each opened text stood on when it was opened. A text that was not touched follows the card; one that was typed keeps its old ground, so saving it can tell that someone else was first */
function cvWas(c, v) { Object.keys(v.was).forEach(function (k) { if (v.txt[k] === undefined) delete v.was[k]; }); Object.keys(v.txt).forEach(function (k) { var b = txtBase(c, k); if (v.was[k] === undefined) v.was[k] = b; else if (v.was[k] !== b && v.txt[k] === v.was[k]) v.txt[k] = v.was[k] = b; }); }
function cardDirty() {
  if (!state.cv || !dlg.open || !dlg.querySelector("[data-cardform]")) return []; var c = cardById(state.cv.id); if (!c) return [];
  return Object.keys(state.cv.txt).filter(function (k) { return state.cv.txt[k].trim() !== String(txtBase(c, k)).trim() && !(txtBase(c, k) && state.cv.txt[k] === state.cv.was[k]); });
}
/* writes 1 typed text to the card; returns what is wrong, or "" */
function putText(c, k, v) {
  v = v.trim(); var x;
  if (k === "title") { v = v.replace(/\s+/g, " "); if (!v) return "Type a title."; if (v !== c.title) { clog(c, "Title changed from \"" + c.title + "\""); kindTitle(c, v); } }
  else if (k === "desc") { if (v !== (c.desc || "")) { c.desc = v; clog(c, "Description changed"); } }
  else if (k === "asked") { if (v !== (c.asked || "")) { c.asked = v; clog(c, "Asked by changed"); } }
  else if (k === "comment") { if (!v) return "Write the comment first."; c.comments.push({ id: nid("cm"), t: v, who: state.who, at: nowStamp(), ed: null }); }
  else if (k === "newstep") { if (!v) return "Type the step first."; var ns = state.cv.ns || {}; x = { t: v, done: false, who: ns.who === undefined ? state.who : ns.who, due: ns.due || "" }; giveStep(x); c.steps.push(x); clog(c, "Step added: " + v); }
  else if (k.slice(0, 2) === "s:") { if (!v) return "Type the step first."; x = stepById(c, k.slice(2)); if (!x) return "Someone deleted this step. Copy your text if you need it, then press Cancel."; if (x.t !== v) { clog(c, "Step changed from \"" + x.t + "\""); x.t = v; delete x.orig; if (x.k) x.ed = true; } }
  else if (k.slice(0, 3) === "ch:") { if (!v) return "Type what to change."; x = stepById(c, k.slice(3)); if (!x) return "Someone deleted this step. Copy your text if you need it, then press Cancel."; askAgain(c, x.id, v, (state.cv.rnd || {})[x.id]); }
  else if (k.slice(0, 2) === "c:") { if (!v) return "Write the comment first."; x = c.comments.filter(function (z) { return z.id === k.slice(2); })[0]; if (!x) return "This comment was deleted. Copy your text if you need it, then press Cancel."; if (x.t !== v) { x.t = v; x.ed = { who: state.who, at: nowStamp() }; } }
  return "";
}
function saveText(keys) {
  var c = cardById(state.cv.id), bad = "", put = [];
  keys.forEach(function (k) { if (!bad && !state.cv.txt[k].trim() && k !== "desc" && k !== "asked") bad = k === "title" ? "Type a title." : k === "comment" || k.slice(0, 2) === "c:" ? "Write the comment first." : k.slice(0, 3) === "ch:" ? "Type what to change." : "Type the step first."; else put.push(k); });
  var e; if (bad) { e = document.getElementById("cvErr"); if (e) { e.textContent = bad; if (e.scrollIntoView) e.scrollIntoView({ block: "nearest" }); } return false; }
  if (!canCost()) put = put.filter(function (k) { return k === "comment" || k.slice(0, 2) === "c:"; });
  put.forEach(function (k) { if (!bad && (k.slice(0, 2) === "s:" && !stepById(c, k.slice(2)) || k.slice(0, 3) === "ch:" && !stepById(c, k.slice(3)) || k.slice(0, 2) === "c:" && txtBase(c, k) === "")) bad = putText(c, k, state.cv.txt[k]); });
  /* someone else changed the same text while this one was typed: it is shown first, and the next Save writes over it */
  put.forEach(function (k) { var b = txtBase(c, k), w = state.cv.was[k]; if (w === undefined || String(w).trim() === String(b).trim() || String(b).trim() === state.cv.txt[k].trim()) return; state.cv.was[k] = b; bad = (bad ? bad + " " : "") + (k === "title" ? "The title" : k === "desc" ? "The description" : k === "asked" ? "Asked by" : k.slice(0, 2) === "s:" ? "The step" : "The comment") + " was changed by someone else while you were typing. It now says: \u201c" + (b || "nothing") + "\u201d. Press Save again to put yours in its place, or Cancel to keep theirs."; });
  if (bad) { e = document.getElementById("cvErr"); if (e) { e.textContent = bad; if (e.scrollIntoView) e.scrollIntoView({ block: "nearest" }); } return false; }
  /* the steps before the title: another kind in the title takes away the steps nobody worked on. What could not be written keeps its text, and is said */
  var rank = function (k) { return /^(s|ch):/.test(k) ? 0 : 1; }; put.sort(function (a, b) { return rank(a) - rank(b); });
  save(); put.forEach(function (k) { var no = putText(c, k, state.cv.txt[k]); if (no) bad = no; else delete state.cv.txt[k]; });
  if (bad) { cardAgain(); e = document.getElementById("cvErr"); if (e) { e.textContent = bad; if (e.scrollIntoView) e.scrollIntoView({ block: "nearest" }); } return false; }
  return true;
}
/* leaving a card with text typed and not saved: save, discard, or keep editing. next is what to do after. */
function cardGuard(next) {
  if (!cardDirty().length) { if (dlg.open && dlg.querySelector("[data-cardform]") && !next) { state.cv = null; } return false; }
  state.cv.next = next || null; var a = document.getElementById("cardAsk"); if (a) { a.hidden = false; if (a.scrollIntoView) a.scrollIntoView({ block: "nearest" }); var b = a.querySelector("button"); if (b) b.focus(); }
  return true;
}
function cardAskGo(how) {
  var nx = state.cv && state.cv.next, id = state.cv && state.cv.id;
  if (how === "stay") { document.getElementById("cardAsk").hidden = true; return; }
  if (how === "save" && !saveText(cardDirty())) { document.getElementById("cardAsk").hidden = true; return; }
  state.cv.txt = {}; state.cv.next = null; renderAll();
  if (nx) { openDlg(cardDetail(id)); var el = dlg.querySelector(nx); if (el) el.click(); } else { closeDlg(); if (how === "save") toast("Saved."); }
}
function saveBtns(k, label, sid) { var s = sid ? '" data-sid="' + esc(sid) : ""; return '<div class="w4-sv"><button class="btn btn-sm btn-primary" type="button" data-ctxsave="' + k + s + '">' + (label || "Save") + '</button><button class="btn btn-sm btn-ghost" type="button" data-ctxcancel="' + k + s + '">Cancel</button></div>'; }
/* what a text of a card is kept under: a step under its number, not under its place */
function ctxKey(el, k) { return k.slice(0, 2) === "s:" && el.dataset.sid ? "s:" + el.dataset.sid : k; }
function popHtml(c) {
  var pop = state.cv.pop, id = c.id, x = '<button class="x" type="button" data-cpop="" aria-label="Close"><i class=i-x></i></button>', wrap = function (t, body) { return '<div class="w4-pop" role="group" aria-label="' + t + '"><div class="w4-poph"><b>' + t + "</b>" + x + "</div>" + body + "</div>"; };
  if (pop === "job") return wrap("Job", '<input class="inp" id="cpJobQ" type="search" placeholder="Search jobs" aria-label="Search jobs"><div class="w4-plist">' + pickJobs().map(function (k) { return '<label class="w4-pr" data-cpname="' + esc((J(k).short + " " + J(k).name + " " + clientName(k)).toLowerCase()) + '"><input type="checkbox" data-cpjob="' + k + '"' + (k === c.job ? " checked" : "") + ">" + jobLabel(k) + "</label>"; }).join("") + '</div><span class="small">A card holds 1 job. Untick it to take the card off.</span>');
  if (pop === "dates") return wrap("Dates", '<label class="small" for="cpDue">Final deadline</label><div class="k-row"><input class="dt" id="cpDue" type="date" data-cf="due" value="' + esc(c.due) + '">' + (c.due ? '<button class="btn btn-sm btn-ghost" type="button" data-cpnodue="1">Remove the date</button>' : "") + '</div><span class="small">Each step has its own date, under Steps.</span>');
  if (pop === "members") return wrap("Members", '<div class="w4-plist">' + peopleList(c.owner).map(function (o) { var own = o[0] === c.owner; return '<label class="w4-pr"><input type="checkbox" data-cpmem="' + o[0] + '"' + (own || c.members.indexOf(o[0]) >= 0 ? " checked" : "") + (own ? " disabled" : "") + ">" + face(o[0]) + "<span>" + esc(o[1]) + (own ? ' <span class="small">owner</span>' : "") + "</span></label>"; }).join("") + "</div>");
  if (pop === "kind") return wrap("Kind of work", kindList(kindOf(c)));
  if (pop === "item") {
    var fr = c.job ? jl(c.job).filter(function (l) { var k = l.card && cardById(l.card); return l.card !== id && (!k || k.list === ARCH) && l.st !== "dropped"; }) : [];
    return wrap("Link an item", !c.job ? '<span class="small">An item belongs to a job, so pick the job of this card first.</span>' : fr.length ? '<div class="w4-plist">' + fr.map(function (l) { return '<button class="w1-mi" type="button" data-ilink="' + l.id + '"><span>' + esc(l.n) + '</span><span class="small">' + esc(ST[l.st]) + "</span></button>"; }).join("") + '</div><span class="small">Items of ' + esc(J(c.job).short) + " with no card yet.</span>" : '<span class="small">Every item of ' + esc(J(c.job).short) + " has a card already.</span>");
  }
  if (pop === "add") return wrap("Add to this card", '<div class="w4-plist">' + [["job", "Job", "i-brief"], ["dates", "Dates", "i-clock"], ["steps", "Steps", "i-steps"], ["members", "Members", "i-users"], ["attach", "Attachment", "i-clip"], ["item", "Item on the quotes table", "i-receipt"]].filter(function (o) { return canCost() || o[0] === "attach"; }).map(function (o) { return '<button class="w1-mi" type="button" data-cpop="' + o[0] + '"><i class=' + o[2] + "></i>" + o[1] + "</button>"; }).join("") + "</div>");
  return "";
}
function cardDetail(id) {
  var c = cardById(id), v = cv4(id), T = v.txt, free = !canCost(); stepIds(c); cvWas(c, v);
  var lines = D.items.filter(function (l) { return l.card === id; }), payOf = payOfCard(id), fixedJob = !!payOf || free;
  var linkable = lines.slice(); c.steps.forEach(function (s) { var x = s.item && itemById(s.item); if (x && linkable.indexOf(x) < 0) linkable.push(x); });
  var linkSel = function (s, i) { if (!linkable.length || free) return ""; var cur = s.item && (s.act === "yes" || s.act === "book") ? s.item + ":" + s.act : ""; return '<div class="lnk"><select class="sel slink' + (cur ? "" : " slink-none") + '" data-slink="' + id + ":" + i + '" data-sid="' + esc(s.id) + '" aria-label="What ticking this step does"><option value="">Ticking it changes no item</option>' + linkable.map(function (x) { return [["yes", "Client said yes"], ["book", "Booked"]].map(function (a) { var vv = x.id + ":" + a[0]; return '<option value="' + vv + '"' + (vv === cur ? " selected" : "") + ">Ticks " + a[1] + " on " + esc(sn(x)) + "</option>"; }).join(""); }).join("") + "</select></div>"; };
  /* text a freelancer reads with an amount blanked out cannot be edited by them, or the amount would be lost */
  var may = function (t) { return hideAmt(t) === String(t === null || t === undefined ? "" : t) && (canMoney() || String(t || "").indexOf("(hidden)") < 0); }; /* a text with a hidden part cannot be changed by the person it is hidden from */
  var more = c.steps.filter(function (s) { return s.k && !stepOff(s) && !s.item; }).length > 1, gd = guided(c) && !isDone(c), at = gd ? stepNow(c) : -1, atK = gd ? c.steps.map(function (s) { return s.k && !stepOff(s); }).indexOf(true) : -1, ag = gd && !free ? againAt(c) : -1, first = c.steps.map(function (s) { return !!s.k; }).indexOf(true), left0 = gd ? yesLeft(c) : [];
  var stepRows = c.steps.map(function (s, i) {
    var born = stepBorn(c, s), tags = (s.y && !s.na ? '<span class="badge badge-muted">' + (s.y === "client" ? "Client's yes" : "Our yes") + "</span>" : "") + "";
    /* the open yes: said, or not yet */
    var ck = "ch:" + s.id, yes = free || !s.y || !(i === at || i === atK || left0.indexOf(s) >= 0) ? "" : T[ck] !== undefined ? '<div class="w4-se"><textarea class="inp" rows="2" data-ctx="' + esc(ck) + '" placeholder="What to change, in 1 line" aria-label="What to change">' + esc(T[ck]) + "</textarea>" + saveBtns(esc(ck)) + "</div>" :
      '<div class="st-yes"><button class="btn btn-sm" type="button" data-styes="' + esc(s.id) + '">Yes</button><button class="btn btn-sm btn-ghost" type="button" data-stno="' + esc(s.id) + '">Changes asked</button></div>';
    if (i === ag) yes = '<div class="st-yes"><button class="btn btn-sm btn-ghost" type="button" data-stagain="' + esc(s.id) + '"><i class=i-undo></i>Do again</button></div>';
    var late = !stepOff(s) && s.due && s.due < TODAY() && !isDone(c), key = id + ":" + i, k = "s:" + i, sk = "s:" + s.id, sid = '" data-sid="' + esc(s.id);
    var li = s.item && (s.act === "yes" || s.act === "book") ? itemById(s.item) : null;
    if (T[sk] === undefined || free) {
      var lt = li ? '<span class="r-slink"><i class=i-link></i>Also ticks ' + (s.act === "yes" ? "Client said yes" : "Booked") + " on " + esc(sn(li)) + "</span>" : "";
      return (gd && first > 0 && i === first && kindOf(c) ? '<div class="small st-sep">' + esc(kindOf(c)) + "</div>" : "") + '<div class="r-step' + (s.done ? " done" : s.na ? " na" : "") + (i === at ? " now" : "") + (late ? " late" : "") + '"><input type="checkbox" data-step="' + key + sid + '"' + (s.done ? " checked" : "") + (free && s.who !== state.who ? " disabled" : "") + ' aria-label="Done: ' + tx(s.t) + '"><button class="r-st" type="button"' + (may(s.t) && !free ? ' data-ctxedit="' + k + sid + '" aria-label="Edit step: ' + tx(s.t) + '"' : " disabled") + '>' + (tags ? '<span class="st-tx">' : "") + '<span class="r-stt">' + (s.t ? tx(s.t) : '<span class="miss">empty step</span>') + "</span>" + (tags ? tags + "</span>" : "") + lt + '</button><span class="r-sd small' + (late ? " bad-text" : "") + '"' + (late ? ' title="This step is late"' : "") + ">" + (s.na && !s.done ? (free ? "Not needed" : '<button class="btn btn-sm btn-ghost" type="button" data-stna="' + esc(s.id) + '" title="Needed again" aria-label="Not needed. Press if it is needed again: ' + tx(s.t) + '"><i class=i-undo></i>Not needed</button>') : s.due ? dShort(s.due) + (late ? '<span class="sr">, late</span>' : "") : "") + "</span>" + (gd && more && !free && s.k && !stepOff(s) ? '<button class="btn btn-sm st-only" type="button" data-stonly="' + esc(s.id) + '" aria-label="Only this step is needed: ' + tx(s.t) + '">Only this</button>' : "") + (s.who ? face(s.who) : '<span class="face r-nof" title="Nobody"><i class=i-user></i></span>') + (free ? "" : born && stepOff(s) ? '<span class="r-sx"></span>' : born ? '<button class="x r-sx" type="button" data-stna="' + esc(s.id) + '" aria-label="Not needed: ' + tx(s.t) + '" title="Not needed"><i class=i-x></i></button>' : '<button class="x r-sx" type="button" data-sdel="' + key + sid + '" aria-label="Delete step" title="Delete step"><i class=i-x></i></button>') + "</div>" + yes;
    }
    return '<div class="w4-se"><textarea class="inp" rows="2" data-ctx="' + k + sid + '" aria-label="Step">' + esc(T[sk]) + '</textarea><div class="w4-ser"><input class="dt" type="date" value="' + esc(s.due) + '" data-sdue="' + key + sid + '" aria-label="Step date"><select class="sel" data-swho="' + key + sid + '" aria-label="Step person">' + peopleOpts(s.who, true) + "</select>" + (guided(c) && !s.done ? '<button class="btn btn-sm" type="button" data-stna="' + esc(s.id) + '">' + (s.na ? "Needed again" : "Not needed") + "</button>" + (more && s.k && !s.na ? '<button class="btn btn-sm" type="button" data-stonly="' + esc(s.id) + '">Only this step</button>' : "") : "") + '<button class="btn btn-sm btn-danger" type="button" data-sdel="' + key + sid + '">Delete step</button></div>' + linkSel(s, i) + saveBtns(k, "", s.id) + "</div>";
  }).join("");
  var ns = v.ns || (v.ns = { due: "", who: state.who }), need = needed(c), nDone = need.filter(stepOff).length, kn = kindOf(c), kd = free || isDone(c) ? [] : kindSteps(kn), bring = kd.length && !c.steps.some(function (s) { return kd.some(function (d) { return d.id === s.k; }); }) ? '<div><button class="btn btn-sm btn-ghost" type="button" data-stadd="1">Add the ' + stepsWord(kd.length) + " of " + esc(kn) + "</button></div>" : "";
  var newStep = free ? "" : T.newstep === undefined ? '<div><button class="btn btn-sm" type="button" data-cpop="steps"><i class=i-plus></i>Add a step</button></div>' : '<div class="w4-se"><textarea class="inp" rows="2" data-ctx="newstep" placeholder="What has to be done" aria-label="New step">' + esc(T.newstep) + '</textarea><div class="w4-ser"><input class="dt" type="date" data-ns="due" value="' + esc(ns.due) + '" aria-label="Step date"><select class="sel" data-ns="who" aria-label="Step person">' + peopleOpts(ns.who, true) + "</select></div>" + saveBtns("newstep", "Add step") + "</div>";
  /* every section: an icon in the left column, its name, its small button at the right edge, then what it holds */
  var sec = function (ic, name, act, body, cls) { return '<div class="dlg-sec cs' + (cls ? " " + cls : "") + '"><i class=' + ic + "></i><h4>" + name + "</h4>" + (act ? '<span class="cs-a">' + act + "</span>" : "") + '<div class="cs-b">' + body + "</div></div>"; };
  /* the head: the list on top, the menu and the close button */
  var menu = v.pop !== "menu" ? "" : '<span class="w1-pmenu" role="menu"><button class="w1-mi" type="button" role="menuitem" data-cmove="1"><i class=i-arrow-right></i>Move</button>' + (canCost() ? '<button class="w1-mi" type="button" role="menuitem" data-ccopy="1"><i class=i-copy></i>Copy card</button><button class="w1-mi" type="button" role="menuitem" data-archive="' + id + '"><i class=i-archive></i>Archive</button>' : "") + "</span>";
  var top = '<div class="w4-ch" data-cardform="' + id + '" data-wide="1">' + ('<select class="sel w4-lsel" data-cf="list" data-id="' + id + '" aria-label="List">' + optsHtml(LN().map(function (L) { return [L, L]; }), c.list) + "</select>") + '<span class="w4-chr">' + ('<span class="w1-pmw"><button class="w4-dots" type="button" data-cpop="menu" aria-haspopup="true" aria-expanded="' + (v.pop === "menu") + '" aria-label="Menu of this card"><i class=i-dots></i></button>' + menu + "</span>") + '<button class="x" type="button" data-close="1" aria-label="Close"><i class=i-x></i></button></span></div>' +
    '<div class="w1-ask" id="cardAsk" role="alert" hidden><b>You typed text that is not saved.</b><div class="row-actions"><button class="btn btn-sm btn-primary" type="button" data-cardask="save">Save</button><button class="btn btn-sm" type="button" data-cardask="discard">Discard</button><button class="btn btn-sm" type="button" data-cardask="stay">Keep editing</button></div></div><div class="err" id="cvErr"></div>';
  /* the name: the kind of work small on top; the date is left out, as it stands under Final deadline */
  var tl = / \| ([^|]+)$/.exec(c.title), tb = tl && (tl[1] === dShort(c.due) || /^no .*date$/.test(tl[1])) ? c.title.slice(0, tl.index) : c.title, tk = /^([^:]{2,40}):\s*(.+)$/.exec(tb);
  var title = T.title !== undefined && !free ? '<div class="w4-se cs-in"><textarea class="inp ctitle" rows="2" data-ctx="title" aria-label="Card title">' + esc(T.title) + '</textarea><span class="small">Kind of work: task | final deadline</span>' + saveBtns("title") + "</div>" :
    '<div class="w4-tt">' + doneTick(c) + '<button class="w4-tb" type="button"' + (may(c.title) && !free ? ' data-ctxedit="title" title="Edit the title"' : " disabled") + ">" + (tk ? '<span class="c1-kind">' + tx(tk[1]) + '</span><span class="w4-tx up">' + tx(tk[2]) + "</span>" : '<span class="w4-tx">' + tx(tb) + "</span>") + "</button></div>";
  /* a small window opens under the button it belongs to */
  var addB = function (p, t, ic) { return '<span class="w4-ab"><button class="btn btn-sm" type="button" data-cpop="' + p + '" aria-expanded="' + (v.pop === p) + '"><i class=' + ic + "></i>" + t + "</button>" + (v.pop === p ? popHtml(c) : "") + "</span>"; };
  var adds = '<div class="w4-adds cs-in">' + (addB("add", "Add", "i-plus") + (fixedJob ? "" : addB("job", "Job", "i-brief")) + (free ? "" : addB("dates", "Dates", "i-clock"))) + (free ? "" : addB("steps", "Steps", "i-steps") + addB("members", "Members", "i-users")) + addB("attach", "Attachment", "i-clip") + "</div>";
  var nd = nextDue(c), mem = c.members.filter(function (p) { return p !== c.owner; }), dl = isLate(c) && nd === c.due, plus = function (p, t, ic) { return '<button class="w4-plus" type="button" data-cpop="' + p + '" aria-label="' + t + '" title="' + t + '"><i class=' + ic + "></i></button>"; };
  var facts = '<div class="w4-facts cs-in"><div><span class="k-lab">Job</span><span class="k-row">' + jobLabel(c.job, fixedJob || !c.job ? "" : '<button type="button" data-cjobx="1" aria-label="Take this card off the job" title="Take off the job"><i class=i-x></i></button>', true) + (fixedJob ? "" : plus("job", "Pick a job", c.job ? "i-edit" : "i-plus")) + trainTag(c.job) + (payOf ? '<span class="small">Follows its supplier invoice</span>' : "") + "</span></div>" +
    '<div><span class="k-lab">Owner</span><span class="k-row">' + face(c.owner) + '<select class="sel" data-cf="owner" data-id="' + id + '" aria-label="Owner"' + (free ? " disabled" : "") + ">" + peopleOpts(c.owner) + "</select></span></div>" +
    ('<div><span class="k-lab">Final deadline</span><span class="k-row"><button class="badge ' + (isDone(c) ? "badge-good" : dl ? "badge-bad" : "badge-muted") + ' w4-due" type="button"' + (free ? " disabled" : ' data-cpop="dates"') + (dl ? ' title="Late"' : "") + "><i class=i-clock></i>" + (c.due ? dShort(c.due) : "No date") + (dl ? '<span class="sr">, late</span>' : "") + "</button>" + (nd && nd !== c.due ? '<span class="small' + (isLate(c) ? " bad-text" : "") + '">Next step ' + dShort(nd) + (isLate(c) ? '<span class="sr">, late</span>' : "") + "</span>" : "") + "</span></div>") +
    '<div><span class="k-lab">Members</span><span class="k-row">' + mem.map(function (p) { return '<span class="mem">' + face(p) + esc(PL(p)) + (free ? "" : '<button type="button" data-rmmem="' + id + ":" + p + '" aria-label="Take ' + esc(P(p)) + ' off" title="Take off"><i class=i-x></i></button>') + "</span>"; }).join("") + (free ? (mem.length ? "" : '<span class="small">nobody</span>') : plus("members", "Add a member", "i-plus")) + "</span></div>" +
    (kindsOn() && (kn || !free) ? '<div><span class="k-lab">Kind of work</span><span class="k-row w4-ab"><button class="sel st-pick" type="button" data-cpop="kind" aria-expanded="' + (v.pop === "kind") + '" aria-label="Kind of work: ' + esc(kn || "not picked") + '"' + (free || !may(c.title) ? " disabled" : "") + ">" + esc(kn || "Not picked") + "</button>" + (v.pop === "kind" ? popHtml(c) : "") + "</span></div>" : "") + "</div>";
  var text = function (k, lab, val, ph, rows, ic, cls) {
    if (free) return val ? sec(ic, lab, "", '<div class="w4-pre">' + tx(val) + "</div>", cls) : "";
    return sec(ic, lab, T[k] === undefined && val && may(val) ? '<button class="btn btn-ico" type="button" data-ctxedit="' + k + '" aria-label="Edit: ' + lab + '" title="Edit"><i class=i-edit></i></button>' : "",
      T[k] !== undefined ? '<textarea class="inp" rows="' + rows + '" data-ctx="' + k + '" placeholder="' + ph + '" aria-label="' + lab + '">' + esc(T[k]) + "</textarea>" + saveBtns(k) : val ? '<div class="w4-pre">' + tx(val) + "</div>" : '<button class="w4-ph" type="button" data-ctxedit="' + k + '">' + ph + "</button>", T[k] === undefined ? cls : "");
  };
  var items = lines.map(function (l) { return itemBox(l, id); }).join("") + (payOf ? payBox(payOf, id) : "");
  var itemSec = (free && !items) ? "" : sec("i-receipt", "Items on the quotes table" + (payOf ? itip("The link to the invoice is fixed: the card follows it.") : ""), "", items + (payOf || free ? "" : '<div class="w4-ab"><button class="btn btn-sm" type="button" data-cpop="item"><i class=i-plus></i>Link an item</button>' + (v.pop === "item" ? popHtml(c) : "") + "</div>"));
  var stepSec = sec("i-steps", "Steps" + (c.starter ? ' <span class="badge badge-muted" title="Change them freely">starter steps</span>' : ""), "", (gd ? stepTrack(c, at) : need.length ? '<div class="pb' + (nDone === need.length ? " all" : "") + '"><span class="small">' + nDone + " of " + need.length + '</span><span class="pb-t"><span style="width:' + Math.round(nDone / need.length * 100) + '%"></span></span></div>' : "") + stepRows + bring + newStep);
  var fs = c.files.filter(function (f) { return !f.removed && !hidFile(f); }), nr = c.files.filter(function (f) { return f.removed && !hidFile(f); }).length, nh = c.files.filter(function (f) { return !f.removed && hidFile(f); }).length;
  var att = sec("i-clip", "Attachments", "", fs.map(function (f) { return '<div class="w4-att"><i class=' + (f.url ? "i-link" : "i-file") + '></i><span class="w4-attn">' + fileOpenHtml(f) + '<span class="small">' + [esc(f.kind || (f.url ? "Link" : "")), byWhen(f)].filter(Boolean).join(", ") + "</span></span>" + (free || lockFile(f) ? "" : '<button class="btn btn-ico" type="button" data-cfedit="' + f.id + '" aria-label="Edit ' + tx(f.label) + '" title="Edit"><i class=i-edit></i></button><button class="x" type="button" data-cfdel="' + f.id + '" aria-label="Remove ' + tx(f.label) + '" title="Remove"><i class=i-x></i></button>') + "</div>"; }).join("") +
    (nh ? '<div class="small">' + nh + " file" + (nh === 1 ? " is" : "s are") + " not shown: client papers are for people who may see client prices.</div>" : "") +
    '<div class="k-row"><button class="btn btn-sm" type="button" data-cpop="attach"><i class=i-plus></i>Add a link or a file</button>' + (nr ? '<button class="btn btn-sm btn-ghost" type="button" data-w4="cremoved">Removed (' + nr + ")</button>" : "") + "</div>");
  var left = title + adds + facts + text("asked", "Asked by", c.asked, "Who, where, when", 2, "i-user", "one") + text("desc", "Description", c.desc, "What done looks like, in 40 words or fewer", 4, "i-list") + itemSec + stepSec + att;
  var log = c.log || [], logHtml = !v.log ? "" : '<div class="w4-log" id="cardLog">' + (log.length ? log.slice().reverse().map(function (e) { return '<div class="w4-lr"><span>' + tx(e.t) + '</span><span class="small">' + dtShort(e.at) + ", " + esc(PL(e.who)) + "</span></div>"; }).join("") : '<span class="small">Nothing has changed on this card yet.</span>') + "</div>";
  var right = '<div class="cm-w"><div class="w4-sh"><i class=i-comment></i><b>Comments</b><button class="btn btn-sm btn-ghost" type="button" data-w4="cardlog" aria-expanded="' + !!v.log + '">Change log (' + log.length + ")</button></div>" + logHtml +
    '<div class="cm-n">' + face(state.who) + '<textarea class="inp" rows="1" data-ctx="comment" placeholder="Write a comment" aria-label="Write a comment">' + esc(T.comment || "") + '</textarea><button class="btn btn-sm btn-primary" type="button" data-ctxsave="comment">Save</button></div>' +
    c.comments.slice().reverse().map(function (m) {
      var k = "c:" + m.id, mine = m.who === state.who, own = mine && may(m.t);
      return '<div class="w4-cm">' + face(m.who) + '<div class="cm-c"><div class="cm-h"><b>' + esc(PL(m.who)) + '</b> <span class="small">' + dtShort(m.at) + (m.ed ? ' &middot; <span title="Edited ' + dtShort(m.ed.at) + (m.ed.who !== m.who ? " by " + esc(PL(m.ed.who)) : "") + '">edited</span>' : "") + "</span></div>" + (T[k] !== undefined ? '<textarea class="inp" rows="2" data-ctx="' + k + '" aria-label="Edit the comment">' + esc(T[k]) + "</textarea>" + saveBtns(k) : '<div class="w4-pre cm-t">' + tx(m.t) + "</div>" + (mine || isAdmin() ? '<div class="cm-a">' + (own ? '<button class="crumb small" type="button" data-ctxedit="' + k + '">Edit</button>' : "") + '<button class="crumb small" type="button" data-cmdel="' + m.id + '">Delete</button></div>' : "")) + "</div></div>";
    }).join("") + "</div>";
  return top + '<div class="c4-two w4-card"><div class="c4-l">' + left + '</div><div class="c4-r">' + right + "</div></div>";
}
/* draws the card again after a pick, and puts the cursor back where the person was */
function cardAgain(sel) { var id = state.cv.id; renderAll(); if (!cardById(id)) return; openDlg(cardDetail(id)); var el = sel && dlg.querySelector(sel); if (el) { el.focus(); if (el.tagName === "TEXTAREA" && el.setSelectionRange) el.setSelectionRange(el.value.length, el.value.length); } }
function setDue(c, d) {
  if (c.due === d) return; clog(c, "Final deadline changed from " + (dShort(c.due) || "none") + " to " + (dShort(d) || "none"));
  c.due = d; if (/ \| [^|]+$/.test(c.title)) c.title = c.title.replace(/ \| [^|]+$/, " | " + (d ? dShort(d) : "no date"));
  if (state.cv && state.cv.id === c.id && state.cv.was.title !== undefined && state.cv.txt.title !== state.cv.was.title) state.cv.was.title = state.cv.was.title.replace(/ \| [^|]+$/, " | " + (d ? dShort(d) : "no date")); /* only my own pick; what someone else changed in the title still shows */
}
function moveForm(id) {
  var c = cardById(id), back = function () { openDlg(cardDetail(id)); };
  formDlg("Move", "", [{ k: "list", label: "List", type: "select", value: c.list, options: LN().map(function (L) { return [L, L]; }), grp: "a" }, { k: "pos", label: "Place in the list", type: "select", value: "", options: [["", "At the bottom"], ["top", "At the top"]], grp: "a" }], "Move", function (v) {
    save(); var ls = D.cards.filter(function (x) { return x.list === v.list && x.id !== id && live(x); });
    moveCard(id, v.list, v.pos === "top" && ls.length ? ls[0].id : "", v.pos !== "top" && ls.length ? ls[ls.length - 1].id : ""); doneBack(back); toast("Moved to " + v.list + ".");
  }); backTo(back);
}
function copyForm(id) {
  var c = cardById(id), back = function () { openDlg(cardDetail(id)); };
  formDlg("Copy card", "The copy takes the job, the description and the steps, unticked. Comments, attachments and items stay on the first card.", [{ k: "title", label: "Title", value: hideAmt(c.title), req: true }, { k: "list", label: "List", type: "select", value: c.list, options: LN().map(function (L) { return [L, L]; }) }], "Add card", function (v) {
    save(); var n = makeCard({ job: c.job, list: v.list, title: v.title === hideAmt(c.title) ? c.title : v.title, owner: c.owner, due: c.due, asked: c.asked, desc: c.desc, asIs: true, steps: c.steps.map(function (s) { var n = { t: s.orig || s.t, done: false, who: s.who, due: s.due }; ["k", "r", "p", "y", "again", "ed", "ka", "na"].forEach(function (f) { if (s[f]) n[f] = s[f]; }); if (s.ka) n.act = s.ka; return n; }) });
    c.steps.forEach(function (s, i) { if (stepBorn(c, s)) n.steps[i].id = n.id + "-" + s.k; });
    n.log[0].t = "Copied from \"" + cardHead(c) + "\""; w1Back = null; closeDlg(); renderAll(); openDlg(cardDetail(n.id)); toast("Card copied.");
  }); backTo(back);
}
/* wave 4: clicks, typing, picks and drags. These run before the older handlers; what they take, the older ones do not see. */
/* what a freelancer may do on a card: comments, tick their own steps, move it, add a file. The rest is not shown to them; if a press still gets here, it is stopped */
var NOT_FREE = '[data-addcard],[data-acadd],[data-ctxedit]:not([data-ctxedit^="c:"]),[data-ctxsave]:not([data-ctxsave="comment"]):not([data-ctxsave^="c:"]),[data-sdel],[data-sdue],[data-swho],[data-slink],[data-cjobx],[data-ilink],[data-iunlink],[data-styes],[data-stno],[data-stna],[data-stonly],[data-stagain],[data-stadd],[data-rmmem],[data-cfdel],[data-cfedit],[data-w4back],[data-cpnodue],[data-ccopy],[data-archive],[data-unarch],[data-cf]:not([data-cf="list"]),[data-cpjob],[data-cpmem],[data-cpop="steps"],[data-cpop="dates"],[data-cpop="members"],[data-cpop="job"],[data-cpop="item"],[data-cpop="kind"],[data-kpick]';
function notFree(t) { if (!D.people || canCost() || !t.closest(NOT_FREE)) return false; toast("Your role does not allow this. Ask " + (state.cv && dlg.open && cardById(state.cv.id) ? P(cardById(state.cv.id).owner) : "an Admin") + ".", true); return true; }
function w4Click(e, t) {
  var x, a, c, k, m; if (notFree(t)) return true;
  if (state.laneMenu && !t.closest("[data-lanemenu]")) { state.laneMenu = ""; document.querySelectorAll(".w4-lmenu").forEach(function (m0) { m0.hidden = true; m0.previousElementSibling.setAttribute("aria-expanded", "false"); }); }
  if (t.closest("[data-mtdone]") || t.closest(".w4-add textarea,.w4-add select,.w4-add input")) return "keep";
  if ((x = t.closest("[data-cardask]"))) { cardAskGo(x.dataset.cardask); return true; }
  /* leaving a card with text typed: ask first */
  if (cardDirty().length && (x = t.closest("#dlg [data-item],#dlg [data-openinv],#dlg [data-act],#dlg [data-stage],#dlg [data-check],#dlg [data-archive],#dlg [data-ccopy]"))) { a = ["item", "openinv", "act", "stage", "check", "archive", "ccopy"].filter(function (n) { return x.dataset[n] !== undefined; })[0]; cardGuard('[data-' + a + '="' + x.dataset[a] + '"]'); return true; }
  if ((x = t.closest("[data-addcard]"))) { var jb = !!x.closest("#t-tasks"), L = x.dataset.addcard; if (L.charAt(0) === "@") { openBox({ where: "mine", list: LR(L.slice(1)) || LR("do"), owner: mineWho() }); } else openBox({ where: jb ? "job" : "board", list: L }); return true; }
  if (t.closest("[data-acadd]")) { boxAdd(false); return true; }
  if (t.closest("[data-ackopen]") && state.addBox) { state.addBox.kOpen = !state.addBox.kOpen; m = document.getElementById("acKind"); m.innerHTML = boxKindHtml(); if (state.addBox.kOpen) kindFocus(m); else m.querySelector(".st-pick").focus(); return true; }
  if ((x = t.closest("#acKind [data-kpick]"))) { boxPick("kind", x.dataset.kpick); return true; }
  if ((x = t.closest("[data-ackeep]")) && state.addBox) { k = x.dataset.ackeep; m = state.addBox.keep || []; state.addBox.keep = m.indexOf(k) >= 0 ? m.filter(function (z) { return z !== k; }) : m.concat(k); m = document.getElementById("acKind"); m.innerHTML = boxKindHtml(); Array.prototype.forEach.call(m.querySelectorAll("[data-ackeep]"), function (z) { if (z.dataset.ackeep === k) z.focus(); }); return true; }
  if ((x = t.closest("[data-ackind]"))) { boxPick("kind", x.dataset.ackind); return true; }
  if (t.closest("[data-acx]")) { closeBox(); return true; }
  if ((x = t.closest("[data-lanemenu]"))) { state.laneMenu = state.laneMenu === x.dataset.lanemenu ? "" : x.dataset.lanemenu; k = x.dataset.lanemenu; if (k.indexOf("job|") === 0) renderJobTasks(); else renderBoard(); var lb = Array.prototype.filter.call(document.querySelectorAll("[data-lanemenu]"), function (z) { return z.dataset.lanemenu === k; })[0]; if (lb) lb.focus(); return true; }
  if ((x = t.closest("[data-laneopen]"))) { state.laneOpen[x.dataset.laneopen] = true; renderJobTasks(); return true; }
  if ((x = t.closest("[data-lanefold]"))) { state.laneOpen[x.dataset.lanefold] = false; renderJobTasks(); return true; }
  if ((x = t.closest("[data-minefold]"))) { k = x.dataset.minefold; mineFold()[k] = !mineFold()[k]; renderMine(); m = document.querySelector('[data-minefold="' + k + '"]'); if (m) m.focus(); return true; }
  if ((x = t.closest("[data-gotit]"))) { a = x.dataset.gotit.split(":"); c = cardById(a[0]); m = a.length > 1 && stepOf(a, x.dataset.sid); if (!c || (a.length > 1 && !m)) { renderAll(); return true; } save(); if (m) m.given = null; else delete c.given[state.who]; renderAll(); return true; }
  if ((x = t.closest("[data-t-go]"))) { state.tab = x.dataset.tGo; state.lateOnly = state.tab === "tasks" ? state.job : ""; renderJob(); m = document.getElementById("jobTabs"); if (m && m.scrollIntoView) m.scrollIntoView({ block: "start" }); return true; }
  if ((x = t.closest("[data-act]")) && x.dataset.act === "addwarn") { noteForm(""); return true; }
  if ((x = t.closest("[data-w4]"))) {
    a = x.dataset.w4;
    if (a === "addfile") attachForm({ job: state.job });
    if (a === "removed") removedDlg({ job: state.job });
    if (a === "cremoved") removedDlg({ card: state.cv.id });
    if (a === "lateon" || a === "lateoff") { state.lateOnly = a === "lateon" ? state.job : ""; renderJobTasks(); }
    if (a === "mineback") { state.mineOf = null; renderMine(); }
    if (a === "cardlog") { state.cv.log = !state.cv.log; cardAgain('[data-w4="cardlog"]'); }
    if (a === "addnote") { var nd = noteDraft(); if (!nd.t.trim()) { document.getElementById("noteErr").textContent = "Write the note first."; return true; } save(); addNote(state.job, nd.t.trim(), nd.attn); state.noteD = null; renderAll(); m = document.getElementById("noteBox"); if (m) m.focus(); toast("Note added."); }
    return true;
  }
  if ((x = t.closest("[data-w4back]"))) {
    a = x.dataset.w4back.split("|"); save();
    if (a[0] === "note") noteById(a[1], a[2]).removed = null;
    else { (a[0] === "card" ? cardById(a[1]).files : D.files[a[1]]).forEach(function (f) { if (f.id === a[2]) f.removed = null; }); if (a[0] === "card") clog(cardById(a[1]), "Attachment restored"); }
    renderAll(); removedDlg(state.rmFrom); toast("Restored."); return true;
  }
  /* files and notes, warnings */
  if ((x = t.closest("[data-fedit]"))) { fileEditForm({ job: state.job }, x.dataset.fedit); return true; }
  if ((x = t.closest("[data-nedit]"))) { noteForm(x.dataset.nedit); return true; }
  if ((x = t.closest("[data-wedit]"))) { noteForm(x.dataset.wedit); return true; }
  if ((x = t.closest("[data-seen]"))) { hideForm(x.dataset.seen); return true; }
  if ((x = t.closest("[data-ruleoff]"))) { ruleOffForm(x.dataset.ruleoff); return true; }
  if ((x = t.closest("[data-ruleon]"))) { k = x.dataset.ruleon; if (!canRuleOff(state.job)) return true; save(); delete J(state.job).ruleOff[k]; jlog(J(state.job), "Warning switched on again for this job, \"" + k + "\""); renderAll(); seenDlg(); toast("Switched on again."); return true; }
  if ((x = t.closest("[data-warncard]"))) { warnCardDlg(x.dataset.warncard); return true; }
  if ((x = t.closest("[data-wdone]"))) { k = x.dataset.wdone; formDlg("Resolve warning", "It stays in Notes with your reason.", [{ k: "why", label: "How it was resolved", req: true }], "Resolved", function (v) { save(); noteById(state.job, k).resolved = { who: state.who, date: TODAY(), why: v.why }; closeDlg(); renderAll(); toast("Warning resolved."); }); return true; }
  if ((x = t.closest("[data-wreopen]"))) { save(); noteById(state.job, x.dataset.wreopen).resolved = null; renderAll(); seenDlg(); toast("Reopened."); return true; }
  if ((x = t.closest("[data-reopencard]"))) { save(); c = cardById(x.dataset.reopencard); cardTo(c, LR("do"), "reopened from Needs attention"); renderAll(); toast("Card moved back to " + c.list + "."); return true; }
  if ((x = t.closest("[data-fpx]")) && x.dataset.fpx.indexOf("mine|job|c:") === 0) { mineTick(x.dataset.fpx.slice(9), false); renderMine(); return true; }
  /* the archive and the lists */
  if ((x = t.closest("[data-unarch]"))) { save(); c = cardById(x.dataset.unarch); c.list = c.prev && c.prev !== ARCH && LN().indexOf(c.prev) >= 0 ? c.prev : LR("do"); clog(c, "Restored to " + c.list); renderAll(); closeDlg(); toast("Card restored to " + c.list + "."); return true; }
  if ((x = t.closest("[data-lmove]"))) { a = x.dataset.lmove.split(":"); var i0 = +a[0], i1 = i0 + (+a[1]); if (i1 >= 0 && i1 < D.lists.length) { save(); m = D.lists[i0]; D.lists[i0] = D.lists[i1]; D.lists[i1] = m; } renderAll(); return true; }
  if ((x = t.closest("[data-ldel]"))) {
    var li = +x.dataset.ldel, nm = D.lists[li].name, cs = D.cards.filter(function (z) { return z.list === nm; });
    if (!ask("Delete the list \"" + nm + "\"?" + (cs.length ? " Its " + cs.length + " card" + (cs.length === 1 ? " moves" : "s move") + " to " + LR("do") + "." : ""))) { renderAll(); return true; }
    save(); cs.forEach(function (z) { cardTo(z, LR("do"), "its list was deleted"); }); D.lists.splice(li, 1); if (state.addBox && state.addBox.list === nm) state.addBox = null; renderAll(); toast("List deleted."); return true;
  }
  /* the opened card */
  c = state.cv && dlg.open && dlg.querySelector("[data-cardform]") ? cardById(state.cv.id) : null; if (!c) return false;
  var cv = state.cv;
  if ((x = t.closest("[data-openfile]"))) { openFile(x.dataset.openfile); if (!dlg.querySelector("[data-cardform]")) backTo(function () { openDlg(cardDetail(c.id)); }); return true; }
  if ((x = t.closest("[data-cpop]"))) {
    a = x.dataset.cpop;
    if (a === "steps") { cv.pop = ""; if (cv.txt.newstep === undefined) cv.txt.newstep = ""; cardAgain('[data-ctx="newstep"]'); return true; }
    if (a === "attach") { cv.pop = ""; attachForm({ card: c.id }); return true; }
    cv.pop = cv.pop === a ? "" : a; cardAgain(cv.pop === "kind" ? "[data-cpop=kind]" : cv.pop === "job" ? "#cpJobQ" : cv.pop === "dates" ? "#cpDue" : cv.pop === "menu" ? "[data-cmove]" : cv.pop ? ".w4-pop button:not(.x),.w4-pop input:not(:disabled)" : ""); if (cv.pop === "kind") kindFocus(dlg.querySelector(".w4-pop")); return true;
  }
  if (cv.pop && cv.pop !== "menu" && !t.closest(".w4-pop")) { cv.pop = ""; var wp = dlg.querySelector(".w4-pop"); if (wp) { wp.previousElementSibling.setAttribute("aria-expanded", "false"); wp.remove(); } }
  if (cv.pop === "menu" && !t.closest(".w1-pmenu")) { cv.pop = ""; var pm0 = dlg.querySelector(".w4-ch .w1-pmenu"); if (pm0) pm0.remove(); }
  if ((x = t.closest("[data-ctxedit]"))) { a = x.dataset.ctxedit; k = ctxKey(x, a); if (cv.txt[k] === undefined) cv.txt[k] = txtBase(c, k); cardAgain('[data-ctx="' + a + '"]'); return true; }
  if ((x = t.closest("[data-ctxcancel]"))) { a = x.dataset.ctxcancel; k = ctxKey(x, a); delete cv.txt[k]; if (k === "newstep") cv.ns = null; cardAgain('[data-ctxedit="' + a + '"]'); return true; }
  if ((x = t.closest("[data-ctxsave]"))) { a = x.dataset.ctxsave; k = ctxKey(x, a); if (cv.txt[k] === undefined) cv.txt[k] = ""; if (saveText([k])) { if (k === "newstep") cv.txt.newstep = ""; cardAgain(k === "newstep" || k === "comment" ? '[data-ctx="' + k + '"]' : '[data-ctxedit="' + a + '"]'); } return true; }
  if (t.closest("[data-cjobx]")) { save(); k = cardJob(c, ""); cardAgain('[data-cpop="job"]'); toast("Taken off the job." + (k ? " " + k + " item" + (k === 1 ? " was" : "s were") + " unlinked." : "")); return true; }
  if ((x = t.closest("[data-ilink]"))) { save(); m = itemById(x.dataset.ilink); linkItem(m, c.id); cv.pop = ""; cardAgain('[data-cpop="item"]'); toast(sn(m) + " linked."); return true; }
  if ((x = t.closest("[data-iunlink]"))) { save(); m = itemById(x.dataset.iunlink); linkItem(m, ""); cardAgain('[data-cpop="item"]'); toast(sn(m) + " unlinked. It has no card now."); return true; }
  if ((x = t.closest("[data-sdel]"))) { m = stepOf(x.dataset.sdel.split(":"), x.dataset.sid); if (!m) { cardAgain(); return true; } save(); c.steps.splice(c.steps.indexOf(m), 1); clog(c, "Step deleted: " + m.t); delete cv.txt["s:" + m.id]; cardAgain(); toast("Step deleted."); return true; }
  if ((x = t.closest("[data-styes]"))) {
    k = x.dataset.styes; m = stepById(c, k); if (!m) { cardAgain(); return true; }
    a = Array.prototype.filter.call(dlg.querySelectorAll("input[data-step]"), function (z) { return z.dataset.sid === k; })[0]; if (a) { a.checked = true; a.dispatchEvent(new Event("change", { bubbles: true })); } return true;
  }
  if ((x = t.closest("[data-stno]"))) { k = x.dataset.stno; m = stepById(c, k); if (!m) { cardAgain(); return true; } (cv.rnd = cv.rnd || {})[k] = roundOf(c, c.steps.indexOf(m)); if (cv.txt["ch:" + k] === undefined) cv.txt["ch:" + k] = ""; cardAgain('[data-ctx="ch:' + k + '"]'); return true; }
  if ((x = t.closest("[data-stagain]"))) { m = stepById(c, x.dataset.stagain); if (!m || !m.done) { cardAgain(); return true; } save(); a = doAgain(c, m.id); cardAgain(); toast("Round " + a + " started."); return true; }
  if ((x = t.closest("[data-stonly]"))) { m = stepById(c, x.dataset.stonly); if (!m) { cardAgain(); return true; } save(); a = onlySteps(c, [m.id]); if (cv.txt["s:" + m.id] === m.t) delete cv.txt["s:" + m.id]; cardAgain(); toast(stepsWord(a) + " not needed. Press Not needed on a step to bring it back."); return true; }
  if ((x = t.closest("[data-stna]"))) { m = stepById(c, x.dataset.stna); if (!m) { cardAgain(); return true; } save(); if (m.na) delete m.na; else m.na = true; clog(c, (m.na ? "Step not needed: " : "Step needed again: ") + m.t); if (cv.txt["s:" + m.id] === m.t) delete cv.txt["s:" + m.id]; cardAgain(); return true; }
  if ((x = t.closest(".w4-pop [data-kpick]"))) {
    a = x.dataset.kpick; cv.pop = ""; if (a === kindOf(c) && !kindSteps(a).some(function (d) { return !c.steps.some(function (s) { return s.k === d.id; }); })) { cardAgain('[data-cpop="kind"]'); return true; }
    save(); m = setKind(c, a); if ((k = payOfCard(c.id))) syncPayCard(k); cardAgain('[data-cpop="kind"]'); toast(m.add ? stepsWord(m.add) + " came in" + (m.out ? ", " + m.out + " unused went." : ".") : a && kindSteps(a).length ? "Every step of this kind is here already." : a ? "Kind of work changed. It has no steps of its own." : "Kind of work taken off. The steps stay."); return true;
  }
  if (t.closest("[data-stadd]")) { save(); a = kindIn(c, kindOf(c)); clog(c, stepsWord(a) + " of " + kindOf(c) + " came in"); cardAgain(); toast(stepsWord(a) + " added."); return true; }
  if ((x = t.closest("[data-rmmem]"))) { a = x.dataset.rmmem.split(":")[1]; save(); c.members = c.members.filter(function (z) { return z !== a; }); giveCard(c); clog(c, P(a) + " taken off"); cardAgain('.w4-plus[data-cpop="members"]'); return true; }
  if ((x = t.closest("[data-cfdel]"))) { k = x.dataset.cfdel; save(); c.files.forEach(function (f) { if (f.id === k) { f.removed = { who: state.who, date: TODAY(), why: "Removed" }; clog(c, "Attachment removed: " + f.label); } }); cardAgain(); toast("Removed. Find it under Removed."); return true; }
  if ((x = t.closest("[data-cfedit]"))) { fileEditForm({ card: c.id }, x.dataset.cfedit); return true; }
  if ((x = t.closest("[data-cmdel]"))) { k = x.dataset.cmdel; save(); m = c.comments.filter(function (z) { return z.id === k; })[0]; c.comments = c.comments.filter(function (z) { return z !== m; }); clog(c, "Comment by " + P(m.who) + " deleted" + (!canMoney() && m.t.indexOf("(hidden)") >= 0 ? "" : ": \"" + m.t + "\"")); delete cv.txt["c:" + k]; cardAgain(); toast("Comment deleted. Its words stay in the Change log."); return true; }
  if (t.closest("[data-cpnodue]")) { save(); setDue(c, ""); cardAgain("#cpDue"); return true; }
  if (t.closest("[data-cmove]")) { cv.pop = ""; moveForm(c.id); return true; }
  if (t.closest("[data-ccopy]")) { cv.pop = ""; copyForm(c.id); return true; }
  if (t.closest("[data-archive]")) { save(); c.prev = c.list; clog(c, "Archived from " + c.list); c.list = ARCH; state.cv = null; closeDlg(); renderAll(); toast("Card archived. Find it under Archived on the Ops board."); return true; }
  return false;
}
function w4Input(t) {
  if (t.id === "acTitle" && state.addBox) { state.addBox.title = t.value; var g = document.getElementById("acGuess"); if (g) g.innerHTML = boxGuess(); return true; }
  if (t.dataset.ctx && state.cv) { state.cv.txt[ctxKey(t, t.dataset.ctx)] = t.value; var e = document.getElementById("cvErr"); if (e) e.textContent = ""; return true; }
  if (t.dataset.kq) { kindSearch(t); return true; }
  if (t.id === "noteBox") { noteDraft().t = t.value; return true; }
  if (t.id === "fileQ") { fileF().q = t.value; document.getElementById("fileRows").innerHTML = fileRowsHtml(jobFiles(state.job)); return true; }
  if (t.id === "cpJobQ") { var q = t.value.trim().toLowerCase(); dlg.querySelectorAll("[data-cpname]").forEach(function (r) { r.hidden = !!q && r.dataset.cpname.indexOf(q) < 0; }); return true; }
  return false;
}
function w4Change(t) {
  var c, s, p, li; if (notFree(t)) { if (dlg.open && dlg.querySelector("[data-cardform]")) cardAgain(); return true; }
  if (kindChange(t)) return true;
  if (t.dataset.ctx || t.id === "acTitle" || t.dataset.kq || t.id === "noteBox" || t.id === "fileQ" || t.id === "cpJobQ") return true;
  if (t.dataset.ac && state.addBox) { boxPick(t.dataset.ac, t.value); return true; }
  if (t.id === "noteAttn") { noteDraft().attn = t.checked; return true; }
  if (t.id === "fileKind") { fileF().kind = t.value; document.getElementById("fileRows").innerHTML = fileRowsHtml(jobFiles(state.job)); return true; }
  if (t.id === "mineWho") { state.mineOf = t.value === state.who ? null : { by: state.who, p: t.value }; if (state.addBox && state.addBox.where === "mine") state.addBox.owner = t.value; renderMine(); t = document.getElementById("mineWho"); if (t) t.focus(); return true; }
  if (t.dataset.fp && t.dataset.fp.indexOf("mine|job|") === 0) { p = t.dataset.fp; mineTick(p.slice(9), t.checked); renderMine(); s = Array.prototype.filter.call(document.querySelectorAll("[data-fp]"), function (b) { return b.dataset.fp === p; })[0]; if (s) s.focus(); return true; }
  if (t.dataset.mtdone) {
    c = cardById(t.dataset.mtdone); if (!c) return true; p = payOfCard(c.id);
    if (p && invOpen(p) && !isDone(c)) { t.checked = false; toast("Invoice " + p.no + " is not paid in full yet. Record the payment and this card closes itself.", true); return true; }
    save();
    if (isDone(c)) { p = c.done && LN().indexOf(c.done.from) >= 0 && c.done.from !== DONE ? c.done.from : LR("do"); cardTo(c, p); toast("Put back in " + p + "."); } else { cardTo(c, DONE); toast("Card moved to " + DONE + "."); }
    if (dlg.open && dlg.querySelector("[data-cardform]")) cardAgain("[data-mtdone]"); else renderAll(); return true;
  }
  if (t.dataset.step) {
    s = t.dataset.step.split(":"); c = cardById(s[0]); p = stepOf(s, t.dataset.sid); if (!p) { reCard(s[0]); return true; } if (!canCost() && p.who !== state.who) { t.checked = !t.checked; toast("This step is for " + (p.who ? P(p.who) : "someone else") + ". You can tick your own steps.", true); return true; } li = p.item && (p.act === "yes" || p.act === "book") ? itemById(p.item) : null;
    if (li && !canCost()) { t.checked = !t.checked; toast("This step moves an item on the quotes table. Ask " + P(J(c.job) ? J(c.job).lead : c.owner) + " to tick it.", true); return true; }
    if (li && (p.act === "yes" ? isYes(li) : !!li.booked) !== t.checked) return false;
    save(); p.done = t.checked; stampStep(p); clog(c, (p.done ? "Step ticked: " : "Step unticked: ") + p.t); if (dlg.open && dlg.querySelector("[data-cardform]")) cardAgain('[data-step="' + t.dataset.step + '"]'); else renderAll(); return true;
  }
  c = state.cv && dlg.open && dlg.querySelector("[data-cardform]") ? cardById(state.cv.id) : null; if (!c) return false;
  if (t.dataset.ns) { state.cv.ns = state.cv.ns || { due: "", who: state.who }; state.cv.ns[t.dataset.ns] = t.value; return true; }
  if (t.dataset.cf === "list") { save(); moveCard(c.id, t.value); cardAgain('[data-cf="list"]'); return true; }
  if (t.dataset.cf === "owner") { save(); clog(c, "Owner changed from " + P(c.owner) + " to " + P(t.value)); stepsFollow(c, function () { c.owner = t.value; }); c.members = c.members.filter(function (z) { return z !== t.value; }); giveCard(c, t.value); cardAgain('[data-cf="owner"]'); return true; }
  if (t.dataset.cf === "due") { if (t.value === c.due) return true; save(); setDue(c, t.value); cardAgain("#cpDue"); return true; }
  if (t.dataset.cpjob) { save(); p = cardJob(c, t.checked ? t.dataset.cpjob : ""); cardAgain('[data-cpjob="' + t.dataset.cpjob + '"]'); toast((c.job ? "Linked to " + J(c.job).short + "." : "Taken off the job.") + (p ? " " + p + " item" + (p === 1 ? " was" : "s were") + " unlinked, as they belong to the other job." : "")); return true; }
  if (t.dataset.cpmem) { p = t.dataset.cpmem; save(); if (t.checked) { c.members.push(p); giveCard(c, p); clog(c, P(p) + " added"); } else { c.members = c.members.filter(function (z) { return z !== p; }); giveCard(c); clog(c, P(p) + " taken off"); } cardAgain('[data-cpmem="' + p + '"]'); return true; }
  if (t.dataset.sdue) { s = stepOf(t.dataset.sdue.split(":"), t.dataset.sid); if (!s) { cardAgain(); return true; } save(); if (s.k) s.ed = true; clog(c, "Step \"" + s.t + "\": date changed from " + (dShort(s.due) || "none") + " to " + (dShort(t.value) || "none")); s.due = t.value; cardAgain('[data-sdue="' + t.dataset.sdue + '"]'); return true; }
  if (t.dataset.swho) { s = stepOf(t.dataset.swho.split(":"), t.dataset.sid); if (!s) { cardAgain(); return true; } save(); if (s.k) s.ed = true; clog(c, "Step \"" + s.t + "\": person changed from " + P(s.who) + " to " + P(t.value)); s.who = t.value; giveStep(s); cardAgain('[data-swho="' + t.dataset.swho + '"]'); return true; }
  return false;
}
document.addEventListener("click", function (e) {
  var t = e.target; if (!t || !t.closest) return; var r = w4Click(e, t); if (!r) return;
  e.stopImmediatePropagation(); if (r === "keep") return;
  var mm = document.getElementById("meMenu"); if (mm && !mm.hidden) { mm.hidden = true; document.getElementById("meBtn").setAttribute("aria-expanded", "false"); } closeSearch(false);
});
document.addEventListener("input", function (e) { if (e.target.dataset && w4Input(e.target)) e.stopImmediatePropagation(); });
document.addEventListener("change", function (e) {
  var t = e.target; if (!t.dataset) return; if (w4Change(t)) { e.stopImmediatePropagation(); return; }
  /* a step that moves an item opens a form: closing that form goes back to the card, with any typed text still there */
  if (t.dataset.step && dlg.open && dlg.querySelector("[data-cardform]")) { var id = t.dataset.step.split(":")[0]; setTimeout(function () { if (dlg.open && dlg.querySelector("[data-formsave]") && !dlg.querySelector("[data-back]")) backTo(function () { openDlg(cardDetail(id)); }); }, 0); }
});
document.addEventListener("keydown", function (e) {
  var t = e.target, stop = function () { e.preventDefault(); e.stopPropagation(); };
  if (e.isComposing) return;
  if (t && t.id === "acTitle") { if (e.key === "Enter") { stop(); boxAdd(e.shiftKey); } else if (e.key === "Escape") { stop(); closeBox(); } return; }
  if (t && t.dataset && t.dataset.kq && (e.key === "Enter" || (e.key === "Escape" && t.closest("#acKind")))) { stop(); var kb = t.parentNode.querySelector("[data-kws]:not([hidden])"); if (e.key === "Escape") kb = document.querySelector("[data-ackopen]"); if (kb && (t.value.trim() || e.key === "Escape")) kb.click(); return; }
  if (e.key === "Escape" && state.addBox && state.addBox.where === "warn" && dlg.open) { stop(); closeBox(); return; }
  if (e.key === "Escape" && state.laneMenu) { stop(); var k = state.laneMenu; state.laneMenu = ""; renderAll(); return; }
  if (e.key === "Escape" && dlg.open && state.cv && state.cv.pop && dlg.querySelector("[data-cardform]")) { stop(); var p = state.cv.pop; state.cv.pop = ""; cardAgain('[data-cpop="' + p + '"]'); return; }
  if (e.key === "Enter" && !e.shiftKey && t && t.dataset && t.dataset.ctx && /^(title|asked|newstep|s:|ch:)/.test(t.dataset.ctx)) { stop(); var b = dlg.querySelector('[data-ctxsave="' + t.dataset.ctx + '"]'); if (b) b.click(); }
}, true);
/* a card is dropped above or below the card under the pointer, and stays there; a folded list takes a drop too */
function dropSpot(e) {
  var l = e.target.closest && e.target.closest(".lane[data-list]"); if (!l) return null;
  var cs = Array.prototype.filter.call(l.querySelectorAll(".tcard"), function (x) { return x.dataset.card !== dragId; }), before = null;
  var lb = l.querySelector(".ln-b"); if (lb && e.clientY > lb.getBoundingClientRect().bottom) return { lane: l, before: null, last: cs[cs.length - 1] || null };
  cs.some(function (x) { var r = x.getBoundingClientRect(); if (e.clientY < r.top + r.height / 2) { before = x; return true; } return false; });
  return { lane: l, before: before, last: cs[cs.length - 1] || null };
}
function dropClear() { document.querySelectorAll(".w4-above,.w4-below,.lane.over").forEach(function (x) { x.classList.remove("w4-above", "w4-below", "over"); }); }

/* ---------- the shared filter panel ----------
   Tick boxes at the side, chips on top; an empty group means all. One routine for every screen that filters a list:
   Suppliers uses it here. A screen calls fpBuild(id, groups, rows) and prints the panel, the bar and the rows it gets back.
   groups: [{ k, label, opts: [[value, text]], of: function (row) { return [values]; }, few: 8 }] */
function fpBuild(id, groups, all) {
  state.fp = state.fp || {}; state.fpOpen = state.fpOpen || {}; state.fpMore = state.fpMore || {};
  var F = state.fp[id] || (state.fp[id] = {});
  groups.forEach(function (g) { if (!F[g.k]) F[g.k] = {}; });
  if (id === "sup") groups.forEach(function (g) { Object.keys(F[g.k]).forEach(function (v) { if (F[g.k][v] && !g.opts.some(function (o) { return String(o[0]) === v; })) delete F[g.k][v]; }); });
  var keep = function (r, skip) { return groups.every(function (g) { if (g.k === skip) return true; var on = Object.keys(F[g.k]).filter(function (v) { return F[g.k][v]; }); return !on.length || g.of(r).some(function (v) { return on.indexOf(v) >= 0; }); }); };
  var rows = all.filter(function (r) { return keep(r); }), onN = 0, chips = "";
  var panel = groups.map(function (g) {
    var opts = g.opts.map(function (o) { return { v: o[0], t: o[1], p: o[2] || "", h: o[3] || "", n: all.filter(function (r) { return keep(r, g.k) && g.of(r).indexOf(o[0]) >= 0; }).length, on: !!F[g.k][o[0]] }; }).filter(function (o) { return o.n || o.on; });
    if (!opts.length) return "";
    opts.forEach(function (o) { if (o.on && !(o.p && F[g.k][o.p])) { onN++; chips += '<span class="c7-fchip" title="' + esc(g.label) + '">' + esc(o.t) + '<button type="button" class="r-cx" data-fpx="' + id + "|" + g.k + "|" + esc(o.v) + '" aria-label="Take off the filter ' + esc(g.label) + " " + esc(o.t) + '"><i class=i-x></i></button></span>'; } });
    var few = g.few || 8, more = !!state.fpMore[id + "|" + g.k], show = more ? opts : opts.filter(function (o, i) { return i < few || o.on; });
    return '<div class="c7-fg"><div class="k-lab">' + esc(g.label) + "</div>" + show.map(function (o) {
      return '<label class="c7-ft' + (o.p ? " w4-sub" : "") + (o.on ? " on" : "") + '"><input type="checkbox" data-fp="' + id + "|" + g.k + "|" + esc(o.v) + '"' + (o.on ? " checked" : "") + '><span class="c7-fo">' + (o.h || esc(o.t)) + '</span><span class="c7-fn">' + o.n + "</span></label>";
    }).join("") + (opts.length > show.length || more ? '<button class="crumb small k-link" type="button" data-fpmore="' + id + "|" + g.k + '">' + (more ? "Show fewer" : "Show all " + opts.length) + "</button>" : "") + "</div>";
  }).join("");
  var bar = '<div class="c7-fbar' + (onN ? "" : " idle") + '"><button class="btn btn-sm c7-fbtn" type="button" data-fpopen="' + id + '" aria-expanded="' + !!state.fpOpen[id] + '"><i class=i-filter></i>Filters' + (onN ? ' <span class="cnt">' + onN + '<span class="sr"> on</span></span>' : "") + "</button>" + chips + (onN ? '<button class="crumb small" type="button" data-fpx="' + id + '|all">Clear all</button>' : "") + '<span class="small c7-fshow">' + (onN ? "Showing " + rows.length + " of " + all.length : all.length + " " + (id === "mine" ? "task" : "supplier") + (all.length === 1 ? "" : "s")) + "</span></div>";
  return { rows: rows, bar: bar, panel: '<aside class="c7-fp' + (state.fpOpen[id] ? " open" : "") + '" aria-label="Filters">' + panel + "</aside>", on: onN };
}
function optsHtml(opts, val) { var v = val === null || val === undefined ? "" : String(val); return opts.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (String(o[0]) === v ? " selected" : "") + ">" + esc(o[1]) + "</option>"; }).join(""); }

/* ---------- Suppliers: suppliers, their contacts, and their quotes ----------
   A quote is its own record under a supplier: a header and lines. A job item points to a quote line through its cost line. */
var QKINDS = { quotation: "Quotation", invoice: "Invoice", pricelist: "Price list", told: "Told to us" };
var QPRICES = [["nett", "Nett: nothing is added"], ["before", "Before GST"], ["with", "With GST in the price"], ["pp", "++ (service charge and tax on top)"], ["unknown", "Not stated"]];
var QRESULT = { won: "Job confirmed", lost: "Job not confirmed", unknown: "Result not recorded", none: "Not for a job" };
function quoteRec(id) { return D.quotes.filter(function (q) { return q.id === id; })[0] || null; }
function pastJob(id) { return D.pastJobs.filter(function (p) { return p.id === id; })[0] || null; }
function qJobName(q) { if (q.job && J(q.job)) return J(q.job).short; var p = pastJob(q.past); return p ? p.name : ""; }
function qResult(q) { if (q.job && J(q.job)) return "won"; var p = pastJob(q.past); return !p ? "none" : p.won === true ? "won" : p.won === false ? "lost" : "unknown"; }
function qContact(q) { var s = D.suppliers[q.sup], c = s ? s.contacts.filter(function (x) { return x.id === q.contact; })[0] : null; return c ? c.name : q.contact || ""; }
function qSupName(q) { var s = D.suppliers[q.sup]; return s ? s.name : q.supText || "Supplier to confirm"; }
function qName(q) { return qSupName(q) + ", " + (QKINDS[q.kind] || "quote").toLowerCase() + (q.date ? (q.kind === "told" ? " on " : " of ") + dShort(q.date) + " " + q.date.slice(0, 4) : ""); }
/* an option line stays out of the total until it is picked; a picked option replaces the line it is an option of */
function qCounted(q) { var pk = {}; q.lines.forEach(function (l) { if (l.optOf && l.picked) pk[l.optOf] = 1; }); return q.lines.filter(function (l) { return l.type === "percent" ? true : l.optOf ? !!l.picked : !pk[l.id]; }); }
/* a line total is worked out, never typed: how many x times x unit price. A price with no quantity is a rate, and adds nothing yet. */
function qlAmt(l) { return typeof l.price !== "number" || typeof l.qty !== "number" ? null : l.qty * (typeof l.times === "number" ? l.times : 1) * l.price; }
/* a percent line works on the lines above it. A picked option stands where the line it replaces stands. */
function pctBase(q, pl) {
  var at = function (l) { var p = l.optOf ? q.lines.filter(function (z) { return z.id === l.optOf; })[0] : null; return q.lines.indexOf(p || l); }, me = q.lines.indexOf(pl);
  return sum(qCounted(q), function (l) { return l.type === "percent" || at(l) > me ? 0 : qlAmt(l) || 0; });
}
function qTotals(q) {
  var c = qCounted(q), sub = 0, pc = 0, rates = 0;
  c.forEach(function (l) { if (l.type === "percent") return; var a = qlAmt(l); if (a === null) rates++; else sub += a; });
  c.forEach(function (l) { if (l.type === "percent" && typeof l.price === "number") pc += pctBase(q, l) * l.price / 100; });
  var total = r2(sub + pc), net = beforeGst(total, q), fx = isForeign(q.cur);
  return { sub: r2(sub), pc: r2(pc), total: total, net: r2(net), home: fx ? (q.rate > 0 ? r2(net * q.rate) : null) : r2(net), rates: rates };
}
function lineUses(qid, lid) { return allQuotes().filter(function (o) { return !o.q.deleted && shownJob(o.l.job) && o.q.src && o.q.src.q === qid && (lid === undefined || o.q.src.l === lid); }).concat(exUses(qid, lid)); }
/* fix run A: "Used" means a job uses the price now. A price kept beside the one in use, or on a dropped item, is not used. */
function exUses(qid, lid) { var out = []; D.items.forEach(function (l) { if (!shownJob(l.job)) return; (l.extras || []).forEach(function (x) { if (x.src && x.src.q === qid && (lid === undefined || x.src.l === lid)) out.push({ l: l, q: x, ex: true }); }); }); return out; }
function nowUse(o) { return o.l.st !== "dropped" && (!!o.ex || o.l.pick === o.q.id); }
function usedNow(qid, lid) { return lineUses(qid, lid).filter(nowUse); }
function qExpired(q) { return !!q.valid && q.valid < TODAY(); }
function qMarks(q) { var u = usedNow(q.id).length, x = qExpired(q); return (u ? '<span class="badge badge-good">Used</span>' : "") + (x ? '<span class="badge ' + (u ? "badge-bad" : "badge-muted") + '" title="It was valid until ' + dYear(q.valid) + '">Expired</span>' : "") + (!u && !x ? '<span class="badge badge-muted">Not used</span>' : ""); }
/* a job in the app shows its tag; a job from before the app has no tag, so it is a quiet label */
function qJobTag(q) { return q.job && J(q.job) ? jobLabel(q.job) : qJobName(q) ? '<span class="badge badge-muted e-past" title="A past job: ' + esc(qJobName(q)) + '">' + esc(qJobName(q)) + "</span>" : ""; }
/* a small action on a row: the icon, its words in the tip, the record's name for a screen reader */
function icoBtn(ic, at, say, who, cls) { return '<button class="btn btn-ico' + (cls ? " " + cls : "") + '" type="button" ' + at + ' title="' + esc(say) + '" aria-label="' + esc(say + (who ? ": " + who : "")) + '"><i class=i-' + ic + "></i></button>"; }
/* a part of a long form: its name at the left, its boxes at the right */
function formPart(name, tip, inner, cls) { return '<section class="e-grp' + (cls ? " " + cls : "") + '"><div class="e-gh">' + name + itip(tip) + '</div><div class="e-gb">' + inner + "</div></section>"; }
function supQuotesOf(sid) { return D.quotes.filter(function (q) { return q.sup === sid && !q.deleted; }).sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; }); }
function supNames() { return Object.keys(D.suppliers).map(function (k) { return D.suppliers[k].name; }).sort(); }
function mainContact(s) { var c = (s.contacts || []); return c.filter(function (x) { return x.main; })[0] || c[0] || null; }
function qlQty(l) { return (typeof l.qty === "number" ? String(l.qty) : "") + (l.unit ? (typeof l.qty === "number" ? " " + unitN(l.qty, l.unit) : "a " + l.unit) : "") + (typeof l.times === "number" ? " \u00d7 " + l.times + (l.tw ? " " + timesN(l.times, l.tw) : "") : ""); }
function usedInHtml(uses) {
  if (!uses.length) return "";
  return '<div class="small w1-used e-used"><span>Used in</span>' + uses.map(function (o) { return '<span class="e-use"><button class="e-ub" type="button" data-item="' + o.l.id + '"' + (o.ex ? "" : ' data-q="' + o.q.id + '" data-focus="c"') + ">" + (J(o.l.job) ? jobLabel(o.l.job) : "a job") + "<span>" + esc(sn(o.l)) + "</span></button>" + (nowUse(o) ? (o.ex ? "extra cost" : "") : o.l.st === "dropped" ? "item dropped" : "not the price in use") + "</span>"; }).join("") + "</div>";
}
/* fix run A: a quote with nothing to add up says so, never 0.00 */
function qBare(q) { return !qCounted(q).some(function (l) { return l.type !== "percent" && qlAmt(l) !== null; }); }
function qTotTxt(q, t) { return !qBare(q) ? esc(curTxt(t.total, q.cur)) : q.lines.some(function (l) { return typeof l.price === "number"; }) ? "rates only" : "no price yet"; }
/* ---- the sample: 1 made-up job and its made-up suppliers. Hidden everywhere until a person shows it in Settings, Data file. ---- */
function sampleOn() { return !!jobF().training; }
function shownJob(k) { return !k || !J(k) || J(k).real !== false || sampleOn(); }
function shownSup(k) { var s = D.suppliers[k]; return !!s && (!s.madeUp || sampleOn()); }
function supIds() { return Object.keys(D.suppliers).filter(shownSup).sort(function (a, b) { return D.suppliers[a].name.localeCompare(D.suppliers[b].name); }); }
function sampleJobs() { return Object.keys(D.jobs).filter(function (k) { return J(k).real === false; }); }
function sampleN() { return { jobs: sampleJobs().length, sups: Object.keys(D.suppliers).filter(function (k) { return D.suppliers[k].madeUp; }).length }; }
/* ---- Suppliers: a list, and 1 page for each supplier with every paper in a box ---- */
function openSup(sid, opts) { opts = opts || {}; state.supP = { q: opts.q || "", kind: "", job: "", view: opts.view || "", yrs: {}, more: 1 }; state.supNew = opts.fresh || ""; if (state.view === "suppliers" && !state.sup) state.supY = window.scrollY; go("suppliers", { sup: sid }); }
function supP() { return state.supP || (state.supP = { q: "", kind: "", job: "", view: "", yrs: {}, more: 1 }); }
/* every paper of 1 supplier, newest first: quotes on file, and the invoices sitting on jobs. An invoice kept in both places, with the same number, is 1 paper and counts once. */
function supPapers(sid) {
  var ps = supQuotesOf(sid).map(function (q) { var t = qTotals(q); return { id: q.id, q: q, date: q.date, kind: q.kind, ref: q.ref, home: qBare(q) ? null : t.home, t: t, job: q.job && J(q.job) ? "job:" + q.job : q.past ? "past:" + q.past : "" }; });
  D.supInv.forEach(function (v) { if (v.sup === sid && shownJob(v.job)) { var no = String(v.no || "").trim().toLowerCase(), same = no ? ps.filter(function (p) { return p.q && p.kind === "invoice" && !p.pay && String(p.ref || "").trim().toLowerCase() === no; })[0] : null; if (same) { same.pay = v; return; } ps.push({ id: v.id, v: v, date: v.date, kind: "invoice", ref: v.no, home: r2(v.net * (v.rate || 1)), job: v.job && J(v.job) ? "job:" + v.job : "" }); } });
  return ps.sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });
}
function supPaperText(p) { return (p.q ? [QKINDS[p.kind], p.ref, dYear(p.date), p.q.note, qContact(p.q), qJobName(p.q)].concat(p.q.lines.map(function (l) { return l.d + " " + l.optLabel; })) : ["Invoice", p.ref, dYear(p.date), p.v.note, J(p.v.job) ? J(p.v.job).short : ""].concat(invItems(p.v).map(sn))).join(" ").toLowerCase(); }
/* a search of 2 words finds a paper that has both, in any order */
function hasWords(text, qy) { return qy.split(/\s+/).every(function (w) { return text.indexOf(w) >= 0; }); }
function qPriceTxt(l) { return l.type === "percent" ? l.price + "%" : typeof l.price !== "number" ? "no price" : (l.from ? "from " : "") + price4(l.price); }
/* a unit price can have 4 decimals: 0.625 stays 0.625 */
function price4(x) { return typeof x !== "number" ? "" : x.toLocaleString("en-SG", { minimumFractionDigits: 2, maximumFractionDigits: 4 }); }
/* 1 line of a paper in words: 400 pieces at 0.60 */
function qtySay(l) { return qlQty(l).replace(/^\d{4,}/, function (x) { return Number(x).toLocaleString("en-SG"); }); }
function qLineSay(l, cur) { var fc = cur && isForeign(cur) ? cur + " " : "", mn = typeof l.min === "number" ? ", minimum " + l.min.toLocaleString("en-SG") : ""; if (l.type !== "percent" && typeof l.price === "number") return qLineTxt(l, fc) + mn; return qLineTxt(l, ""); }
function qLineTxt(l, fc) { if (l.type === "percent") return (typeof l.price === "number" ? l.price + "%" : "Percent") + " of the lines above"; var q = qtySay(l); if (typeof l.price !== "number") return q ? q + ", no price" : "no price"; if (l.qty === 1 && l.unit === "lot" && !l.times) return fc + qPriceTxt(l); return typeof l.qty === "number" ? q + " at " + fc + qPriceTxt(l) : fc + qPriceTxt(l) + (l.unit ? " " + q : ""); }
function basisTxt(q) { return q.prices === "before" ? "before GST" : q.prices === "with" ? "with GST" : q.prices === "pp" ? "++" : q.prices === "nett" ? "nett" : "GST not stated"; }
var KINDCLS = { invoice: "k-iv", quotation: "k-qt", pricelist: "k-pl", told: "k-td" };
function kindTag(k) { return '<span class="s-kind ' + (KINDCLS[k] || "") + '">' + esc(QKINDS[k] || k) + "</span>"; }
/* 1 paper as a box: the date, the total, what was on it */
function paperBox(p, qy) {
  if (p.v) return invBox(p.v);
  var q = p.q, t = p.t, fx = isForeign(q.cur), ls = q.lines, hit = qy ? ls.filter(function (l) { return hasWords(l.d.toLowerCase(), qy); }) : [], show = (hit.length ? hit : ls).slice(0, (hit.length || ls.length) <= 3 && ls.length <= 3 ? 3 : 2), rest = ls.length - show.length, used = usedNow(q.id), nm = esc(qName(q)), sName = "";
  var job = qJobTag(q), foot = [];
  if (p.pay) { var ps0 = supInvState(p.pay); foot.push('<span class="s-used s-pay"><span class="badge ' + ps0[1] + '">' + cap(ps0[0]) + '</span><button class="crumb small k-link" type="button" data-openinv="' + p.pay.id + '">Payment' + (J(p.pay.job) ? " on " + esc(J(p.pay.job).short) : "") + "</button></span>"); }
  if (used.length) foot.push('<span class="s-used"><i class=i-check></i>In use on ' + used.slice(0, 1).map(function (o) { return '<button class="crumb small k-link" type="button" data-item="' + o.l.id + '"' + (o.ex ? "" : ' data-q="' + o.q.id + '" data-focus="c"') + ">" + esc(sn(o.l)) + "</button>"; }).join("") + (used.length > 1 ? " and " + (used.length - 1) + " more" : "") + "</span>");
  return '<article class="quote c9-qc s-box' + (state.supNew === q.id ? " fresh" : "") + (q.check ? " tochk" : "") + '" data-pbox="' + q.id + '"><div class="s-top"><button class="s-date" type="button" data-openquote="' + q.id + '" aria-label="Open ' + nm + '">' + (dYear(q.date) || "No date") + "</button>" + kindTag(q.kind) + "</div>" +
    '<div class="v9b-qn"><span class="' + (qBare(q) ? "s-bare" : "k-big") + '">' + qTotTxt(q, t) + '</span><span class="small">' + (fx && !qBare(q) ? (t.home === null ? "no rate" : esc(HC()) + " " + money(t.home) + " at " + rtx(q.rate)) : esc(basisTxt(q))) + "</span></div>" +
    '<ul class="s-lines">' + show.map(function (l) { return "<li><span>" + markHit(l.d, hit.length && qy.indexOf(" ") < 0 ? qy : "") + (l.optOf ? ' <span class="small">(option' + (l.picked ? ", picked" : "") + ")</span>" : "") + '</span><span class="small">' + esc(qLineSay(l, q.cur)) + "</span></li>"; }).join("") + "</ul>" +
    (rest > 0 ? '<button class="crumb small k-link s-more" type="button" data-openquote="' + q.id + '">' + rest + " more line" + (rest === 1 ? "" : "s") + "</button>" : "") +
    (job || q.note ? '<div class="s-for">' + job + (q.note ? '<span class="small">' + esc(q.note) + "</span>" : "") + "</div>" : "") + foot.join("") +
    (qExpired(q) || q.madeUp ? '<div class="s-marks">' + (qExpired(q) ? '<span class="badge ' + (used.length ? "badge-bad" : "badge-muted") + '" title="It was valid until ' + dYear(q.valid) + '">Expired ' + dShort(q.valid) + "</span>" : "") + (q.madeUp ? '<span class="badge badge-muted">Sample</span>' : "") + "</div>" : "") +
    '<div class="q-acts">' + (q.check ? '<button class="btn btn-sm s-chkb" type="button" data-openquote="' + q.id + '" aria-label="Check ' + nm + '"><i class=i-warn></i>To check</button>' : '<button class="btn btn-sm btn-ghost s-e1" type="button" data-openquote="' + q.id + '" aria-label="Open and edit ' + nm + '"><i class=i-edit></i>Edit</button>') +
    '<button class="btn btn-sm btn-ghost" type="button" data-qcopy="' + q.id + '" title="Start a new quote with the same lines" aria-label="Copy ' + nm + ' into a new quote"><i class=i-copy></i>Copy</button>' +
    '<span class="s-ref small">' + markHit(q.ref, qy) + "</span>" + (q.files && q.files[0] ? '<button class="btn btn-ico" type="button" data-openfile="' + esc(q.files[0]) + '" title="Open the file" aria-label="Open the file of ' + nm + '"><i class=i-clip></i></button>' : "") + "</div></article>";
}
function invBox(v) {
  var st = supInvState(v), due = invOpen(v) && v.pays.length ? r2(v.total - invPaid(v)) : null, ls = v.lines, nm = "invoice " + esc(v.no), can = J(v.job) && !J(v.job).archived;
  return '<article class="quote c9-qc s-box" data-pbox="' + v.id + '"><div class="s-top">' + (can ? '<button class="s-date" type="button" data-openinv="' + v.id + '" aria-label="Open ' + nm + '">' + dYear(v.date) + "</button>" : '<b class="s-date">' + dYear(v.date) + "</b>") + kindTag("invoice") + "</div>" +
    '<div class="v9b-qn"><span class="k-big">' + esc(curTxt(v.total, v.cur)) + '</span><span class="badge ' + st[1] + '">' + cap(st[0]) + "</span>" + (due !== null ? '<span class="small">' + esc(curTxt(due, v.cur)) + " to pay</span>" : "") + "</div>" +
    '<ul class="s-lines">' + ls.slice(0, 3).map(function (x) { var l = itemById(x.item); return "<li><span>" + esc(l ? sn(l) : "Item") + '</span><span class="small">' + money(x.amt) + "</span></li>"; }).join("") + "</ul>" + (ls.length > 3 ? '<span class="small">' + (ls.length - 3) + " more</span>" : "") +
    '<div class="s-for">' + (J(v.job) ? jobLabel(v.job) : "") + (v.note ? '<span class="small">' + esc(v.note) + "</span>" : "") + "</div>" +
    '<div class="q-acts">' + (can ? '<button class="btn btn-sm btn-ghost s-e1" type="button" data-openinv="' + v.id + '" aria-label="Open and edit ' + nm + '"><i class=i-edit></i>Edit</button>' : "") + '<span class="s-ref small">' + esc(v.no) + "</span></div></article>";
}
/* the same papers as a list of prices: what did we pay for this last time */
function priceRows(ps, qy) {
  var rows = [], ws = qy ? qy.split(/\s+/) : [];
  ps.forEach(function (p) {
    var ls = p.q ? p.q.lines : p.v.lines.map(function (x) { var it = itemById(x.item); return { d: it ? sn(it) : "Item", type: "item", qty: null, unit: "", price: x.amt, inv: 1 }; });
    var hd = (p.q ? [QKINDS[p.kind], p.ref, dYear(p.date), p.q.note, qContact(p.q), qJobName(p.q)] : ["Invoice", p.ref, dYear(p.date), p.v.note, J(p.v.job) ? J(p.v.job).short : ""]).join(" ").toLowerCase();
    /* a line is a match when it has a word of the search, and the paper's heading has the rest */
    ls.forEach(function (l) { var d = (l.d + " " + (l.optLabel || "")).toLowerCase(), hit = 0, all = ws.every(function (w) { if (d.indexOf(w) >= 0) { hit = 1; return true; } return hd.indexOf(w) >= 0; }); rows.push({ p: p, l: l, own: !qy || !!(all && hit) }); });
  });
  return qy ? rows.filter(function (r) { return r.own; }).concat(rows.filter(function (r) { return !r.own; })) : rows;
}
function priceTable(ps, qy, cap0) {
  var rows = priceRows(ps, qy); if (!rows.length) return '<div class="empty"><i class=i-search></i><span>No price matches.</span></div>';
  var nOwn = rows.filter(function (r) { return r.own; }).length; return '<div class="small s-pc">' + (qy && nOwn < rows.length ? nOwn + " match, " + (rows.length - nOwn) + " more on the same papers" : rows.length + " price" + (rows.length === 1 ? "" : "s")) + '</div><div class="s-pt" role="table" aria-label="Every price"><div class="s-pr s-ph" role="row"><span role="columnheader">Item</span><span class="num" role="columnheader">Quantity</span><span class="num" role="columnheader">Unit price</span><span role="columnheader">Paper</span></div>' + rows.slice(0, cap0).map(function (r, i) {
    var v = r.p.v, q = r.p.q || { id: v.id, note: v.note, cur: v.cur, date: v.date, kind: "invoice" }, l = r.l;
    return (qy && !r.own && (!i || rows[i - 1].own) ? '<div class="s-psub small">Not in the item, but on the same paper</div>' : "") + '<button class="s-pr" type="button" role="row" data-open' + (v ? "inv" : "quote") + '="' + q.id + '" aria-label="Open ' + esc(v ? "invoice " + v.no : qName(q)) + '"><span role="cell">' + markHit(l.d, qy.indexOf(" ") < 0 ? qy : "") + (l.optOf ? ' <span class="small">(option)</span>' : "") + (q.note ? '<span class="small s-pn">' + esc(q.note) + "</span>" : "") + '</span><span class="num" role="cell">' + (l.type === "percent" ? "" : esc(qtySay(l))) + '</span><span class="num" role="cell"><b>' + (isForeign(q.cur) && l.type !== "percent" ? esc(q.cur) + " " : "") + qPriceTxt(l) + "</b>" + '<span class="small s-pn">' + (l.type === "percent" ? "of the lines above" : l.inv ? "total, before GST" : esc(basisTxt(q)) + (typeof l.min === "number" ? ", minimum " + l.min.toLocaleString("en-SG") : "")) + "</span>" + '</span><span role="cell" class="s-pd">' + dYear(q.date) + '<span class="small">' + esc(QKINDS[q.kind]) + (r.p.ref ? " " + markHit(r.p.ref, qy) : "") + "</span>" + (r.p.job.indexOf("job:") === 0 ? jobLabel(r.p.job.slice(4)) : "") + (q.check ? '<span class="badge badge-warn">To check</span>' : "") + "</span></button>";
  }).join("") + "</div>" + (rows.length > cap0 ? '<button class="btn s-all" type="button" data-supmore="1">Show ' + Math.min(60, rows.length - cap0) + " more of " + rows.length + "</button>" : "");
}
/* deleted papers, each with its way back */
function goneHtml(gone) { return '<div class="small e-gone"><span>Deleted</span>' + gone.map(function (q) { return "<span>" + (q.sup || !q.lines[0] ? "" : esc(q.lines[0].d) + ", ") + dYear(q.date) + " " + esc(QKINDS[q.kind]) + (q.ref ? " " + esc(q.ref) : "") + '<button class="crumb small" type="button" data-qundel="' + q.id + '">Restore</button></span>'; }).join("") + "</div>"; }
/* how many papers each tab holds for what is typed and the job picked */
function supTabN(sid, all) {
  var F = supP(), qy = F.q.trim().toLowerCase(), n = { "": 0 };
  (all || supPapers(sid)).forEach(function (p) { if ((F.job && (F.job === "none" ? p.job : p.job !== F.job)) || (qy && !hasWords(supPaperText(p), qy))) return; n[""]++; n[p.kind] = (n[p.kind] || 0) + 1; if (p.q && p.q.check) n.check = (n.check || 0) + 1; });
  return n;
}
function supPage(sid) {
  var s = D.suppliers[sid], F = supP(), all = supPapers(sid), qy = F.q.trim().toLowerCase(), cts = s.contacts || [];
  var bg = function (a, cls) { return a.length ? '<span class="e-bs">' + a.map(function (c) { return '<span class="badge ' + cls + '">' + esc(c) + "</span>"; }).join("") + "</span>" : ""; };
  var ivs = all.filter(function (p) { return p.kind === "invoice"; }), tot = r2(sum(ivs, function (p) { return p.home || 0; })), yr = addDays(TODAY(), -365), l12 = r2(sum(ivs.filter(function (p) { return p.date >= yr; }), function (p) { return p.home || 0; })), chk = all.filter(function (p) { return p.q && p.q.check; });
  var facts = [["Invoiced so far" + itip("Every invoice on file, before GST where the paper shows GST."), ivs.length ? '<b class="s-big">' + esc(HC()) + " " + money(tot) + "</b>" : ""], ["Last 12 months", ivs.length ? '<b class="s-big">' + esc(HC()) + " " + money(l12) + "</b>" : ""], ["Payment terms", esc(s.terms)], ["GST", s.gstReg === "yes" ? "Registered" : s.gstReg === "no" ? "Not registered" : ""], ["Quotes in", s.cur && s.cur !== HC() ? esc(s.cur) : ""], ["Note", esc(s.note)], ["Tags", bg(s.tags, "badge-line")]].filter(function (f) { return f[1]; }).map(function (f) { return '<div' + (/^(Invoiced|Last 12)/.test(f[0]) ? "" : ' class="s-x"') + "><dt>" + f[0] + "</dt><dd>" + f[1] + "</dd></div>"; }).join("");
  var people = cts.map(function (c) { return '<div class="s-ct"><b>' + esc(c.name || c.email || c.phone) + "</b>" + (c.role || (c.main && cts.length > 1) ? '<span class="small">' + esc([c.role, c.main && cts.length > 1 ? "main contact" : ""].filter(Boolean).join(", ")) + "</span>" : "") + (c.phone ? '<a class="s-cl" href="tel:' + esc(String(c.phone).replace(/[^+\d]/g, "")) + '"><i class=i-phone></i>' + esc(c.phone) + "</a>" : "") + (c.email ? '<a class="s-cl" href="mailto:' + esc(c.email) + '"><i class=i-mail></i>' + esc(c.email) + "</a>" : "") + (c.note ? '<span class="small">' + esc(c.note) + "</span>" : "") + "</div>"; }).join("");
  var html = '<div class="card s-head' + (state.supHead ? " all" : "") + '"><div class="s-h1">' + mono(s.name) + '<div class="s-hn"><h2>' + esc(s.name) + "</h2>" + (s.state === "off" ? '<span class="badge badge-bad">Do not use</span>' : "") + (s.madeUp ? '<span class="badge badge-muted">Sample</span>' : "") + '<span class="small s-hc">' + [s.cats.map(esc).join(", "), esc(s.legal), esc(s.country), s.kind === "person" ? "Freelancer" : ""].filter(Boolean).map(function (x) { return "<span>" + x + "</span>"; }).join("") + '</span></div><div class="s-hb"><button class="btn s-edit" type="button" data-supedit="' + sid + '"><i class=i-edit></i>Edit supplier</button><button class="btn btn-primary" type="button" data-newquote="sup|' + sid + '" aria-label="Add a quote from ' + esc(s.name) + '"><i class=i-plus></i>Add a quote</button></div></div>' +
    '<div class="s-h2"><div class="s-cts">' + (people || '<span class="small">No contact yet.</span>') + (s.web ? '<a class="s-cl" target="_blank" rel="noopener" href="' + (/^https?:/i.test(s.web) ? "" : "https://") + esc(s.web) + '"><i class=i-globe></i>' + esc(s.web) + "</a>" : "") + "</div>" + (facts ? '<dl class="s-fx">' + facts + '</dl>' : "") + '<button class="crumb small k-link s-xb" type="button" data-suphead="1">' + (state.supHead ? "Show less" : "More about this supplier") + "</button></div></div>";
  /* the bar over the boxes */
  var cnt = {}; all.forEach(function (p) { cnt[p.kind] = (cnt[p.kind] || 0) + 1; }); if (F.kind === "check" ? !chk.length : F.kind && !cnt[F.kind]) F.kind = "";
  var jobs = {}; all.forEach(function (p) { if (p.job) jobs[p.job] = p.q ? qJobName(p.q) : J(p.v.job).short; }); if (F.job && (F.job === "none" ? !all.some(function (p) { return !p.job; }) || !Object.keys(jobs).length : !jobs[F.job])) F.job = ""; var now = supTabN(sid, all);
  var plural = { quotation: "Quotations", invoice: "Invoices", pricelist: "Price lists", told: "Told to us" }, tab = function (k, t, n) { return '<button type="button" data-supkind="' + k + '" aria-pressed="' + (F.kind === k) + '">' + t + '<span class="e-pn">' + n + "</span></button>"; };
  var bar = !all.length ? "" : '<div class="s-bar"><div class="seg" role="group" aria-label="Kind of paper">' + tab("", "All", now[""]) + (chk.length ? tab("check", "To check", now.check || 0) : "") + ["quotation", "invoice", "told", "pricelist"].filter(function (k) { return cnt[k]; }).map(function (k) { return tab(k, plural[k], now[k] || 0); }).join("") + "</div>" +
    '<label class="fi s-find"><i class=i-search></i><input class="inp" id="supFind" type="search" value="' + esc(F.q) + '" placeholder="Find an item, job or number" aria-label="Find in the papers of ' + esc(s.name) + '"></label>' +
    (Object.keys(jobs).length > 1 || (Object.keys(jobs).length && all.some(function (p) { return !p.job; })) ? '<select class="sel s-job" id="supJob" aria-label="Job">' + optsHtml([["", "Job: any"]].concat(Object.keys(jobs).map(function (k) { return [k, jobs[k]]; }), all.some(function (p) { return !p.job; }) ? [["none", "No job"]] : []), F.job) + "</select>" : "") +
    '<div class="seg s-view" role="group" aria-label="Show as"><button type="button" data-supview="" aria-pressed="' + !F.view + '">Boxes</button><button type="button" data-supview="prices" aria-pressed="' + (F.view === "prices") + '" title="Every line of every paper, to find a past price">Every price</button></div></div>';
  html += bar + '<div id="supPapers">' + supPapersHtml(sid, all) + "</div>";
  var gone = D.quotes.filter(function (q) { return q.sup === sid && q.deleted; });
  if (gone.length) html += goneHtml(gone);
  return html;
}
function supPapersHtml(sid, all) {
  var F = supP(), qy = F.q.trim().toLowerCase(); all = all || supPapers(sid);
  if (!all.length) return '<div class="empty card"><i class=i-file></i><b>No papers yet</b><span>Add the first quote, or paste it from an email.</span></div>';
  var ps = all.filter(function (p) { return (!F.kind || (F.kind === "check" ? p.q && p.q.check : p.kind === F.kind)) && (!F.job || (F.job === "none" ? !p.job : p.job === F.job)) && (!qy || hasWords(supPaperText(p), qy)); });
  if (!ps.length) return '<div class="empty card"><i class=i-search></i><b>No paper matches</b><button class="crumb k-link" type="button" data-supclear="1">Clear the search and filters</button></div>';
  if (F.view === "prices") return priceTable(ps, qy, 60 * F.more);
  var by = {}, ys = []; ps.forEach(function (p) { var y = (p.date || "").slice(0, 4) || "No date"; if (!by[y]) { by[y] = []; ys.push(y); } by[y].push(p); });
  /* years open from the newest until 12 boxes show; a search or a filter opens every year it finds */
  var seen = 0, auto = {}; ys.forEach(function (y) { auto[y] = !!(qy || F.kind || F.job) || seen < 12 || by[y].some(function (p) { return p.id === state.supNew; }); if (auto[y]) seen += by[y].length; });
  return ys.map(function (y) {
    var g = by[y], open = F.yrs[y] === undefined ? auto[y] : F.yrs[y], iv = g.filter(function (p) { return p.kind === "invoice"; }), sm = r2(sum(iv, function (p) { return p.home || 0; }));
    return '<section class="s-yr"><button class="s-yh" type="button" data-supyr="' + y + '" aria-expanded="' + open + '"><span class="c8-chev' + (open ? " open" : "") + '" aria-hidden="true"></span><b>' + y + '</b><span class="small">' + g.length + " paper" + (g.length === 1 ? "" : "s") + (iv.length ? ", " + esc(HC()) + " " + money(sm) + " invoiced" : "") + "</span></button>" + (open ? '<div class="c9-cards s-boxes">' + g.map(function (p) { return paperBox(p, qy); }).join("") + "</div>" : "") + "</section>";
  }).join("");
}
var supMemo = null;
function renderSuppliers(keep) {
  if (!keep) supMemo = null;
  var box = document.getElementById("supRows"); if (!box) return;
  var ids = supIds(), view = document.getElementById("v-suppliers"); document.getElementById("cSup").textContent = ids.length;
  if (state.sup && !shownSup(state.sup)) state.sup = "";
  view.classList.toggle("one", !!state.sup);
  if (state.sup) { box.innerHTML = supPage(state.sup); return; }
  var qy = (state.supQ || "").trim().toLowerCase(), t = TODAY(), O = state.supSort || (state.supSort = "name");
  var all = supMemo || ids.map(function (sid) {
    var s = D.suppliers[sid], ps = supPapers(sid), qs = ps.filter(function (p) { return p.q; });
    return { sid: sid, s: s, ps: ps, used: qs.filter(function (p) { return usedNow(p.q.id).length; }).length, last: ps.length ? ps[0].date : "", inv: ps.filter(function (p) { return p.kind === "invoice"; }).length };
  }); supMemo = all;
  /* search reads the supplier, its contacts, categories and tags, and every line of every paper */
  all.forEach(function (r) {
    var s = r.s;
    r.nameHit = !qy || hasWords([s.name, s.legal, s.country, s.note].concat(s.cats, s.tags, (s.contacts || []).map(function (c) { return [c.name, c.role, c.email, c.phone].join(" "); })).join(" ").toLowerCase(), qy);
    r.pHits = qy ? r.ps.filter(function (p) { return hasWords(p.tx || (p.tx = supPaperText(p)), qy); }) : [];
  });
  var found = all.filter(function (r) { return r.nameHit || r.pHits.length; });
  var ageOf = function (r) { if (!r.last) return "none"; var d = days(r.last, t); return d <= 365 ? "y1" : d <= 730 ? "y2" : "old"; };
  var catList = optOn("categories"), tags = allTags(), countries = {};
  all.forEach(function (r) { r.s.cats.forEach(function (c) { if (catList.indexOf(c) < 0) catList.push(c); }); countries[r.s.country || "Not set"] = 1; });
  var fp = fpBuild("sup", [
    { k: "cat", label: "Category", opts: catList.map(function (c) { return [c, c]; }), of: function (r) { return r.s.cats; }, few: 14 },
    { k: "tag", label: "Tag", opts: Object.keys(tags).sort().map(function (c) { return [c, c]; }), of: function (r) { return r.s.tags; }, few: 6 },
    { k: "quotes", label: "Quotes", opts: [["used", "Used on a job"], ["never", "Quoted, not used"], ["none", "No quotes"]], of: function (r) { return [r.used ? "used" : r.ps.length ? "never" : "none"]; } },
    { k: "country", label: "Country", opts: Object.keys(countries).sort().map(function (c) { return [c, c]; }), of: function (r) { return [r.s.country || "Not set"]; } },
    { k: "last", label: "Last paper", opts: [["y1", "In the last 12 months"], ["y2", "1 to 2 years ago"], ["old", "Older"], ["none", "No paper"]], of: function (r) { return [ageOf(r)]; } }], found);
  var rows = fp.rows.slice(); if (O === "last") rows.sort(function (a, b) { return a.last < b.last ? 1 : a.last > b.last ? -1 : 0; }); if (O === "n") rows.sort(function (a, b) { return b.ps.length - a.ps.length || (a.last < b.last ? 1 : -1); });
  var lim = 100 * (state.supLim || 1), html = rows.slice(0, lim).map(function (r) {
    var sid = r.sid, s = r.s, mc = mainContact(s), c2 = s.cats.length > 1 && (s.cats[0] + s.cats[1]).length < 25 ? 2 : 1, rest = s.cats.slice(c2), n = r.ps.length, inner = !r.nameHit, hit = "";
    if (r.pHits.length && qy) { var p = r.pHits[0], l = p.q ? p.q.lines.filter(function (x) { return hasWords(x.d.toLowerCase(), qy); })[0] : null; hit = '<span class="s-hit">' + (l ? markHit(l.d, qy) + ", " + esc(qLineSay(l, p.q.cur)) : p.ref && p.ref.toLowerCase().indexOf(qy) >= 0 ? esc(QKINDS[p.kind]) + " " + markHit(p.ref, qy) : markHit((p.q && (qJobName(p.q) || p.q.note)) || QKINDS[p.kind], qy)) + ", " + dYear(p.date) + (r.pHits.length > 1 ? " and " + (r.pHits.length - 1) + " more" : "") + "</span>"; }
    return '<div class="c8-sl e-sl' + (s.state === "off" ? " off" : "") + '"><button class="c8-slb e-sg" type="button" data-supopen="' + sid + '"' + (inner ? ' data-supfind="1"' : "") + ">" + mono(s.name) +
      '<span class="e-nm"><b class="c8-sn">' + markHit(s.name, qy) + "</b>" + (s.state === "off" ? '<span class="badge badge-bad">Do not use</span>' : "") + (s.madeUp ? '<span class="badge badge-muted">Sample</span>' : "") + "</span>" +
      '<span class="e-cat"' + (rest.length ? ' title="' + esc(s.cats.join(", ")) + '"' : "") + ">" + s.cats.slice(0, c2).map(function (c) { return esc(c); }).join(", ") + (rest.length ? " +" + rest.length : "") + "</span>" +
      '<span class="e-mc">' + (mc ? markHit(mc.name, qy) : "") + '</span><span class="num e-nq">' + (n || "") + '<span class="e-ph">' + (n ? " paper" + (n === 1 ? "" : "s") : "No papers") + '</span></span><span class="e-ld">' + dYear(r.last) + "</span><span></span><i class=i-right></i>" + hit + "</button>" + icoBtn("edit", 'data-supedit="' + sid + '"', "Edit supplier", s.name, "e-se") + "</div>";
  }).join("");
  /* quotes that name no supplier on the list wait here until a person picks one */
  var tray = D.quotes.filter(function (q) { return !q.sup && !q.deleted && (!q.madeUp || sampleOn()); });
  var trayOn = state.trayOn === undefined || (qy && state.trayOn !== qy) ? !qy && !fp.on && tray.length <= 3 && innerWidth > 640 : !!state.trayOn;
  var trayHtml = tray.length ? '<section class="e-tray" aria-label="Supplier to confirm"><div class="e-th"><i class=i-warn></i><b>Supplier to confirm</b><span class="cnt">' + tray.length + '</span><span class="small">On file, with no supplier picked from the list</span><button class="crumb small k-link e-tb" type="button" data-suptray="1" aria-expanded="' + trayOn + '">' + (trayOn ? "Hide" : "Show") + "</button></div>" + (trayOn ? tray : []).map(function (q) {
    var tt = qTotals(q), nm = q.lines.map(function (l) { return l.d; }).slice(0, 2).join("; ");
    return '<div class="e-tr"><span class="e-tn"><span title="' + esc(nm) + '">' + esc(nm) + "</span>" + (q.supText ? '<span class="small">Written as \u201c' + esc(q.supText) + "\u201d</span>" : "") + '</span><span class="e-tj">' + qJobTag(q) + (usedNow(q.id).length || qExpired(q) ? qMarks(q) : "") + '</span><span class="small e-td">' + dYear(q.date) + '</span><span class="num e-ta">' + qTotTxt(q, tt) + '</span><button class="btn btn-sm" type="button" data-openquote="' + q.id + '" data-qfocus="qh_sup">Pick the supplier</button></div>';
  }).join("") + "</section>" : "", lost = D.quotes.filter(function (q) { return q.deleted && !D.suppliers[q.sup] && (!q.madeUp || sampleOn()); });
  if (lost.length) trayHtml += goneHtml(lost);
  var bar = document.getElementById("supBar"); if (bar) bar.innerHTML = fp.bar;
  var hd = function (k, t, cls) { return '<button type="button" class="s-so' + (cls ? " " + cls : "") + (O === k ? " on" : "") + '" data-supsort="' + k + '" aria-pressed="' + (O === k) + '" title="Sort by ' + (k === "name" ? "name" : k === "n" ? "most papers" : "newest paper") + '">' + t + (O === k ? "<i class=i-" + (k === "name" ? "up" : "down") + "></i>" : "") + "</button>"; };
  box.innerHTML = trayHtml + '<div class="c7-mine">' + fp.panel + '<div class="c7-mm">' + (html ? '<div class="c8-slist"><div class="e-slh e-sg"><span class="e-hs">' + hd("name", "Supplier") + '</span><span>Supplies</span><span>Main contact</span><span class="num">' + hd("n", "Papers") + "</span><span>" + hd("last", "Last paper") + "</span><span></span><span></span></div>" + html + "</div>" + (rows.length > lim ? '<button class="btn s-all" type="button" data-suplim="1">Show ' + Math.min(100, rows.length - lim) + " more of " + rows.length + "</button>" : "") : '<div class="empty"><i class=i-' + (all.length ? "search" : "users") + "></i><span>" + (all.length ? "No supplier matches. Clear the search or a filter." : "No suppliers yet.") + "</span></div>") + "</div></div>";
}
/* only the boxes are drawn again while a person types, so the cursor stays in the search box */
function supFindLive() { var b = document.getElementById("supPapers"); if (!b || !state.sup) return; b.innerHTML = supPapersHtml(state.sup); var n = supTabN(state.sup); document.querySelectorAll("#v-suppliers [data-supkind]").forEach(function (x) { x.querySelector(".e-pn").textContent = n[x.dataset.supkind] || 0; }); }
function supClick(t) {
  var x, F = supP();
  if ((x = t.closest("[data-supopen]"))) { openSup(x.dataset.supopen, { q: x.dataset.supfind ? state.supQ.trim() : "" }); return true; }
  if ((x = t.closest("[data-supsort]"))) { state.supSort = x.dataset.supsort; state.supLim = 1; renderSuppliers(); var h = document.querySelector('[data-supsort="' + state.supSort + '"]'); if (h) h.focus(); return true; }
  if ((x = t.closest("[data-suptray]"))) { state.trayOn = x.getAttribute("aria-expanded") === "true" ? "" : (state.supQ || "").trim().toLowerCase() || "on"; renderSuppliers(); return true; }
  if (t.closest("[data-suplim]")) { state.supLim = (state.supLim || 1) + 1; renderSuppliers(); return true; }
  if ((x = t.closest("[data-supkind]"))) { F.kind = x.dataset.supkind; F.yrs = {}; F.more = 1; renderSuppliers(); var k = document.querySelector('[data-supkind="' + F.kind + '"]'); if (k) k.focus(); return true; }
  if ((x = t.closest("[data-supview]"))) { F.view = x.dataset.supview; F.more = 1; renderSuppliers(); var v = document.querySelector('[data-supview="' + F.view + '"]'); if (v) v.focus(); return true; }
  if ((x = t.closest("[data-supyr]"))) { F.yrs[x.dataset.supyr] = x.getAttribute("aria-expanded") !== "true"; supFindLive(); var y = document.querySelector('[data-supyr="' + x.dataset.supyr + '"]'); if (y) y.focus(); return true; }
  if (t.closest("[data-suphead]")) { state.supHead = !state.supHead; renderSuppliers(); return true; }
  if (t.closest("[data-supmore]")) { F.more++; supFindLive(); return true; }
  if (t.closest("[data-supclear]")) { F.q = ""; F.kind = ""; F.job = ""; F.yrs = {}; renderSuppliers(); return true; }
  if ((x = t.closest("[data-qcopy]"))) { var c = quoteRec(x.dataset.qcopy); quoteDlg("new", { sup: c.sup, copy: c.id, focus: "qh_date" }); return true; }
  /* a press anywhere on a box opens its paper; its own buttons keep their own job */
  if ((x = t.closest(".s-box")) && !t.closest("button,a,.itip") && !String(window.getSelection && window.getSelection()).length) { var b = x.querySelector("button.s-date"); if (b) { b.click(); return true; } }
  return false;
}
/* ---- end of the supplier pages ---- */

/* ---------- the supplier form: 1 form in 3 parts ---------- */
var supDraft = null;
function nameKey(n) { return String(n || "").toLowerCase().replace(/\b(pte|ltd|llp|inc|sdn|bhd|co|company|the)\b/g, "").replace(/[^a-z0-9]/g, "").replace(/s$/, ""); }
function lev(a, b) { var m = a.length, n = b.length, d = [], i, j; for (i = 0; i <= m; i++) d[i] = [i]; for (j = 0; j <= n; j++) d[0][j] = j; for (i = 1; i <= m; i++) for (j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1)); return d[m][n]; }
function lookAlikes(name, skip) {
  var k = nameKey(name); if (k.length < 3) return [];
  return Object.keys(D.suppliers).filter(function (x) { if (x === skip) return false; var o = nameKey(D.suppliers[x].name); if (o === k) return true; if (Math.min(o.length, k.length) >= 5 && (o.indexOf(k) === 0 || k.indexOf(o) === 0)) return true; return Math.max(o.length, k.length) >= 6 && lev(o, k) <= 2; });
}
function supDlg(sid, opts) {
  opts = opts || {};
  var s = sid === "new" ? { name: opts.name || "", legal: "", kind: "company", cats: [], tags: [], country: "", cur: HC(), gstReg: "unknown", terms: "", web: "", note: "", state: "active", contacts: [] } : D.suppliers[sid];
  supDraft = { id: sid, s: JSON.parse(JSON.stringify(s)), ret: opts.ret || null, like: null };
  if (sid === "new" && !supDraft.s.contacts.length) supDraft.s.contacts.push({ id: nid("ct"), name: "", role: "", email: "", phone: "", main: true, note: "" });
  renderSupDlg(); keepSnap("sup");
}
function renderSupDlg(focus) {
  var sd = supDraft, s = sd.s, isNew = sd.id === "new", cur = optOn("currencies", s.cur), cats = optOn("categories"); s.cats.forEach(function (c) { if (cats.indexOf(c) < 0) cats.push(c); });
  var FI2 = function (k, label, val, o) { o = o || {}; return '<div class="field' + (o.cls ? " " + o.cls : "") + '"><label for="sp_' + k + '">' + label + '</label><input class="inp" id="sp_' + k + '" value="' + esc(val) + '"' + (o.ph ? ' placeholder="' + esc(o.ph) + '"' : "") + "></div>"; };
  var FS2 = function (k, label, val, options) { return '<div class="field"><label for="sp_' + k + '">' + label + '</label><select class="inp" id="sp_' + k + '">' + optsHtml(options, val) + "</select></div>"; };
  var like = sd.like ? '<div class="w1-ask" role="alert"><b>Same supplier?</b> ' + sd.like.map(function (x) { return esc(D.suppliers[x].name); }).join(", ") + (sd.like.length === 1 ? " is" : " are") + ' already on the list.<div class="row-actions">' + sd.like.map(function (x) { return '<button class="btn btn-sm" type="button" data-suplike="' + x + '">Yes, open ' + esc(D.suppliers[x].name) + "</button>"; }).join("") + '<button class="btn btn-sm" type="button" data-suplike="">No, it is a different supplier</button></div></div>' : "";
  var others = Object.keys(D.suppliers).filter(function (x) { return x !== sd.id && shownSup(x); }).sort(function (a, b) { return D.suppliers[a].name.localeCompare(D.suppliers[b].name); });
  var html = head(isNew ? "Add a supplier" : "Edit supplier") + '<div class="form e-form" data-supform="1">' + like +
    formPart("Company details", "", '<div class="g" style="--c:4">' +
    FI2("name", "Name *", s.name, { cls: "w2", ph: "The name the team uses" }) + FI2("legal", "Legal name", s.legal, { cls: "w2", ph: "As on their invoice" }) +
    FS2("kind", "Company or freelancer", s.kind, [["company", "Company"], ["person", "Freelancer"]]) + FI2("country", "Country", s.country, { ph: "Singapore" }) +
    FS2("cur", "They quote in", s.cur, cur.map(function (c) { return [c, c]; })) + FS2("gst", "GST registered", s.gstReg, [["unknown", "Not known"], ["yes", "Yes"], ["no", "No"]]) +
    FI2("terms", "Payment terms", s.terms, { cls: "w2", ph: "50% deposit, balance in 30 days" }) + FI2("web", "Website", s.web, { cls: "w2" }) +
    FI2("note", "Note", s.note, { cls: "w3" }) + FS2("state", "Use this supplier?", s.state, [["active", "Yes"], ["off", "Do not use"]]) + "</div>") +
    formPart("Contacts", "1 of them is the main contact.", '<div class="w1-crows">' + (s.contacts.length ? '<div class="e-ch" aria-hidden="true"><span>Name</span><span>Role</span><span>Email</span><span>Phone</span><span>Main</span><span></span></div>' : "") + s.contacts.map(function (c, i) {
      var CI = function (k, ph) { return '<input class="inp" data-ck="' + k + '" data-ci="' + i + '" value="' + esc(c[k]) + '" placeholder="' + ph + '" aria-label="Contact ' + (i + 1) + ": " + ph + '">'; };
      return '<div class="w1-crow">' + CI("name", "Name") + CI("role", "Role") + CI("email", "Email") + CI("phone", "Phone") + '<label class="tick small"><input type="radio" name="cmain" value="' + i + '"' + (c.main ? " checked" : "") + '><span>Main</span></label><button class="x" type="button" data-cdel="' + i + '" aria-label="Remove contact ' + (i + 1) + '" title="Remove this contact"><i class=i-x></i></button></div>';
    }).join("") + '</div><div><button class="btn btn-sm" type="button" data-cadd="1"><i class=i-plus></i>Add a contact</button></div>') +
    formPart("Categories and tags", "A tag narrows the list inside a category. The categories are set under Settings, Lists.", '<div class="w1-cats" role="group" aria-label="Categories">' + cats.map(function (c) { return '<label class="w1-cat"><input type="checkbox" data-spcat="' + esc(c) + '"' + (s.cats.indexOf(c) >= 0 ? " checked" : "") + "> " + esc(c) + "</label>"; }).join("") + "</div>" +
    '<div class="field"><label for="sp_tags">Tags <span class="e-opt">with commas between them</span></label><input class="inp" id="sp_tags" value="' + esc(s.tags.join(", ")) + '" placeholder="stage, lighting" list="tagList"><datalist id="tagList">' + Object.keys(allTags()).sort().map(function (t) { return '<option value="' + esc(t) + '">'; }).join("") + '</datalist></div>') +
    (isNew || !others.length ? "" : '<div class="more"><button class="crumb" type="button" data-more="1" aria-expanded="false">More: merge with another supplier</button><div class="form" data-morebox="1" hidden><div class="field"><label for="sp_merge">Same supplier as</label><select class="inp" id="sp_merge"><option value="">No, keep it separate</option>' + others.map(function (x) { return '<option value="' + x + '">' + esc(D.suppliers[x].name) + "</option>"; }).join("") + '</select><span class="hint">Its quotes, job costs, extra costs, invoices and contacts move there, and this name goes.</span></div></div></div>') +
    '<div class="sticky-foot"><div class="err" id="formErr"></div><div class="form-foot">' + (isNew ? "" : '<button class="btn btn-danger" type="button" data-supdel="1" style="margin-right:auto">Delete supplier</button>') + '<button class="btn" type="button" data-close="1">Cancel</button><button class="btn btn-primary" type="button" data-supsave="1">' + (isNew ? "Add the supplier" : "Save") + "</button></div></div></div>";
  var keep = supDraft; openDlg(html); supDraft = keep; dlg.classList.add("wide");
  var el = focus ? dlg.querySelector(focus) : document.getElementById("sp_name"); if (el && el.focus) el.focus();
}
function readSupDraft() {
  var s = supDraft.s, g = function (k) { var el = document.getElementById("sp_" + k); return el ? el.value.trim() : ""; };
  if (!dlg.querySelector("[data-supform]")) return;
  s.name = g("name"); s.legal = g("legal"); s.kind = g("kind"); s.country = g("country"); s.cur = g("cur"); s.gstReg = g("gst"); s.terms = g("terms"); s.web = g("web"); s.note = g("note"); s.state = g("state");
  s.contacts.forEach(function (c, i) { ["name", "role", "email", "phone"].forEach(function (k) { var el = dlg.querySelector('[data-ck="' + k + '"][data-ci="' + i + '"]'); if (el) c[k] = el.value.trim(); }); var r = dlg.querySelector('input[name="cmain"][value="' + i + '"]'); c.main = !!(r && r.checked); });
  s.cats = []; dlg.querySelectorAll("[data-spcat]").forEach(function (b) { if (b.checked) s.cats.push(b.dataset.spcat); });
  var seen = {}, have = allTags(); s.tags = g("tags").split(",").map(function (t) { t = t.trim(); var same = Object.keys(have).filter(function (h) { return h.toLowerCase() === t.toLowerCase(); })[0]; return same || t; }).filter(function (t) { if (!t || seen[t.toLowerCase()]) return false; seen[t.toLowerCase()] = 1; return true; });
  supDraft.merge = g("merge");
}
function mergeSupplier(from, to) {
  var a = D.suppliers[from], b = D.suppliers[to], join = function (x, y) { x = x || ""; y = y || ""; return !x ? y : !y || x.indexOf(y) >= 0 ? x : x + "; " + y; };
  D.quotes.forEach(function (q) { if (q.sup === from) q.sup = to; });
  allQuotes().forEach(function (o) { if (o.q.sup === from) { o.q.sup = to; hist(o.l, "Supplier " + a.name + " merged into " + b.name); } });
  D.supInv.forEach(function (x) { if (x.sup === from) x.sup = to; });
  D.items.forEach(function (l) { (l.extras || []).forEach(function (x) { if (x.sup === from) { x.sup = to; hist(l, "Supplier of the extra cost \"" + x.w + "\": " + a.name + " merged into " + b.name); } }); });
  a.contacts.forEach(function (c) { c.main = c.main && !b.contacts.some(function (z) { return z.main; }); b.contacts.push(c); });
  a.cats.forEach(function (c) { if (b.cats.indexOf(c) < 0) b.cats.push(c); }); a.tags.forEach(function (c) { if (b.tags.indexOf(c) < 0) b.tags.push(c); });
  b.note = join(b.note, a.note); b.terms = b.terms || a.terms; b.legal = b.legal || a.legal;
  delete D.suppliers[from];
}
function saveSup() {
  readSupDraft(); var sd = supDraft, s = sd.s, isNew = sd.id === "new";
  if (!s.name) return err("Fill in: Name.");
  if (sd.merge) { var to = D.suppliers[sd.merge], was = D.suppliers[sd.id].name; save(); Object.assign(D.suppliers[sd.id], s); mergeSupplier(sd.id, sd.merge); supDraft = null; closeDlg(); openSup(sd.merge); toast(was + " merged into " + to.name + ". Its quotes and contacts moved with it."); return; }
  if (Object.keys(D.suppliers).some(function (k) { return k !== sd.id && D.suppliers[k].name.toLowerCase() === s.name.toLowerCase(); })) return err("A supplier with that name is already on the list. Open that one, or merge the two under More.");
  if (sd.okName !== s.name) { var la = lookAlikes(s.name, sd.id); if (isNew || nameKey(s.name) !== nameKey(D.suppliers[sd.id].name)) { if (la.length) { sd.like = la; renderSupDlg(".w1-ask .btn"); return; } } }
  s.contacts = s.contacts.filter(function (c) { return c.name || c.email || c.phone; });
  if (s.contacts.length && !s.contacts.some(function (c) { return c.main; })) s.contacts[0].main = true;
  save(); var key = isNew ? nid("s") : sd.id;
  if (isNew) D.suppliers[key] = s; else Object.assign(D.suppliers[key], s);
  var ret = sd.ret; supDraft = null; closeDlg();
  if (ret) { ret(key); toast("Supplier added."); return; }
  if (isNew) openSup(key); else renderAll(); toast(isNew ? s.name + " added, with " + s.contacts.length + " contact" + (s.contacts.length === 1 ? "" : "s") + "." : "Supplier saved.");
}
function deleteSup() {
  var sid = supDraft.id, s = D.suppliers[sid], n = D.quotes.filter(function (q) { return q.sup === sid; }).length, u = allQuotes().filter(function (o) { return o.q.sup === sid; }).length + D.supInv.filter(function (v) { return v.sup === sid; }).length + sum(D.items, function (l) { return (l.extras || []).filter(function (x) { return x.sup === sid; }).length; });
  if (n || u) return err("This supplier has " + n + " quote" + (n === 1 ? "" : "s") + " and is on " + u + " job cost line" + (u === 1 ? "" : "s") + ", extra costs or invoices, so it stays. Set \u201cUse this supplier?\u201d to Do not use, or merge it under More.");
  if (!ask("Delete " + s.name + " for good?")) return;
  save(); delete D.suppliers[sid]; supDraft = null; closeDlg(); if (state.sup === sid) go("suppliers"); else renderAll(); toast("Supplier deleted.");
}
/* a past job: a job from before the app, kept so a quote can say which job it was for and whether we won it */
function pastJobForm(id, back) {
  var p = id === "new" ? { name: "", client: "", year: +TODAY().slice(0, 4), won: null } : pastJob(id), n = id === "new" ? 0 : D.quotes.filter(function (q) { return q.past === id; }).length;
  formDlg(id === "new" ? "Add a past job" : "Edit past job", "A job from before the app, so an old quote can say what it was for.", [
    { k: "name", label: "Job name", value: p.name, req: true, ph: "Client: event, year" }, { k: "client", label: "Client", value: p.client, grp: "a" }, { k: "year", label: "Year", value: p.year, grp: "a" },
    { k: "won", label: "Was the job confirmed?", type: "select", value: p.won === true ? "yes" : p.won === false ? "no" : "", options: [["", "Not recorded"], ["yes", "Yes, confirmed"], ["no", "No, not confirmed"]] }], "Save", function (v) {
      if (v.year && (num(v.year) === null || num(v.year) < 1990 || num(v.year) > 2100)) return "Year must be a year, such as 2024.";
      save(); var o = { name: v.name, client: v.client, year: v.year ? num(v.year) : null, won: v.won === "yes" ? true : v.won === "no" ? false : null };
      if (id === "new") { o.id = nid("pj"); D.pastJobs.push(o); } else Object.assign(p, o);
      closeDlg(); renderAll(); if (back) back(id === "new" ? o.id : id); toast("Past job saved.");
    }, id === "new" ? [] : [["Delete past job", function () { if (n) return err(n + " quote" + (n === 1 ? " points" : "s point") + " to this past job. Point them elsewhere first."); save(); D.pastJobs.splice(D.pastJobs.indexOf(p), 1); closeDlg(); renderAll(); if (back) back(""); toast("Past job deleted."); }]]);
}

/* ---------- the quote pop-up: a header and lines ---------- */
var quoteDraft = null;
function blankLine() { return { id: nid("ln"), d: "", type: "item", optOf: "", optLabel: "", picked: false, qty: null, times: null, tw: "", unit: "", price: null, from: false, min: null, minNote: "" }; }
function quoteDlg(id, opts) {
  opts = opts || {};
  var q = id === "new" ? null : quoteRec(id), s = D.suppliers[opts.sup || ""], mc = s ? mainContact(s) : null;
  quoteDraft = { id: id, ret: opts.ret || null, q: q ? JSON.parse(JSON.stringify(q)) : { id: "", sup: opts.sup || "", supText: "", date: TODAY(), kind: "quotation", ref: "", contact: mc ? mc.id : "", job: opts.job || "", past: "", cur: s && s.cur ? s.cur : HC(), rate: s && s.cur && isForeign(s.cur) ? null : 1, rateDate: "", prices: "before", svc: null, tax: null, gstRate: D.settings.gstRate, valid: "", lead: "", terms: s ? s.terms || "" : "", files: [], note: "", origin: "", by: P(state.who), at: TODAY(), deleted: null, lines: [blankLine()] } };
  if (!q) { quoteStart(quoteDraft.q); if (opts.copy && quoteRec(opts.copy)) quoteCopy(quoteDraft.q, quoteRec(opts.copy)); }
  renderQuoteDlg(opts.focus ? "#" + opts.focus : id === "new" ? (opts.sup ? "#qh_date" : "#qh_sup") : "");
  quoteDraft.taxTyped = !!q && q.prices === "with"; keepSnap("quote");
}
function quoteTotalsHtml() {
  var q = quoteDraft.q, t = qTotals(q), fx = isForeign(q.cur), cur = q.cur || HC();
  var rows = [];
  if (qCounted(q).some(function (l) { return l.type === "percent"; })) rows.push(["Lines", curTxt(t.sub, cur)], ["Percent lines", curTxt(t.pc, cur)]);
  rows.push(["Total as written", "<b id=\"qtTotal\">" + esc(cur) + " " + money(t.total) + "</b>"]);
  var noTax = q.prices === "with" && typeof q.gstRate !== "number";
  if (q.prices === "with") rows.push(noTax ? ["Tax taken out", "type the tax rate"] : ["Tax " + esc(q.gstRate) + "% taken out", curTxt(r2(t.net - t.total), cur)]);
  if (q.prices === "pp") rows.push([esc(q.svc || 0) + "% service charge put on", curTxt(r2(t.net - t.total), cur)]);
  rows.push(["Our cost before GST" + itip(q.prices === "unknown" ? "The quote does not say if GST is in the price, so nothing is taken out." : q.prices === "pp" && q.tax ? "The " + esc(q.tax) + "% tax on top is not part of our cost here." : ""), '<b id="qtHome">' + (noTax ? "type the tax rate" : t.home === null ? "type the exchange rate" : esc(HC()) + " " + money(t.home)) + "</b>"]);
  var rt = qCounted(q).filter(function (l) { return l.type !== "percent" && typeof l.price === "number" && typeof l.qty !== "number"; }).length;
  return rows.map(function (r, i) { return '<div class="w1-tr' + (i === rows.length - 1 ? " e-last" : "") + '"><span>' + r[0] + '</span><span class="num">' + r[1] + "</span></div>"; }).join("") +
    (rt ? '<div class="small e-rates">' + rt + " rate" + (rt === 1 ? "" : "s") + " not added" + itip("A line with a price and no quantity is a rate. It adds nothing until a job uses it.") + "</div>" : "");
}
/* fix run A: a second count only means something on a line priced by the day, night or hour, or on one that already has it */
function hasTimes(l) { return l.type !== "percent" && (/day|night|hour/i.test(l.unit || "") || (l.times !== null && l.times !== undefined)); }
var QNAME = { invoice: "invoice", pricelist: "price list" }; Object.keys(QKINDS).forEach(function (k) { QNAME[k] = QNAME[k] || "quote"; });
/* a new quote starts with what this supplier's last paper said: how its prices read, its terms and its lead time */
function quoteStart(q) {
  var s = D.suppliers[q.sup], last = s ? supQuotesOf(q.sup).filter(function (x) { return x.prices !== "unknown" && x.kind !== "told"; })[0] : null, mc = s ? mainContact(s) : null; if (!s) return q;
  if (s.cur && s.cur !== q.cur && !(quoteDraft && quoteDraft.curSet)) q.cur = s.cur; if (isForeign(q.cur) && (q.rate === 1 || !q.rate)) { q.rate = null; q.rateDate = q.rateDate || TODAY(); } if (!isForeign(q.cur)) { q.rate = 1; q.rateDate = ""; }
  q.contact = mc ? mc.id : ""; q.terms = q.terms || s.terms || (last && last.terms) || "";
  if (last) { q.lead = q.lead || last.lead || ""; if (last.cur === q.cur && last.prices !== "pp") { q.prices = last.prices; if (last.prices === "with") q.gstRate = last.gstRate; } }
  if (quoteDraft) quoteDraft.auto = { terms: q.terms, lead: q.lead };
  return q;
}
/* the lines of a past paper, as new lines */
function copyLines(from) { var id = {}; return from.lines.map(function (l) { var n = JSON.parse(JSON.stringify(l)); n.id = nid("ln"); id[l.id] = n.id; n.optOf = l.optOf ? id[l.optOf] || "" : ""; return n; }); }
/* lines a person typed stay: the copied ones go under them. A second pick swaps only the lines the first one brought. */
function lineSame(l) { var z = function (x) { return x === undefined || x === "" ? null : x; }; return JSON.stringify([l.d, l.type, z(l.qty), z(l.times), z(l.tw), z(l.unit), z(l.price), !!l.from, z(l.min), z(l.minNote), z(l.optLabel), !!l.picked, !!l.optOf]); }
function quoteCopy(q, from) {
  var had = (quoteDraft && quoteDraft.copied) || {}, kept = q.lines.filter(function (l) { return (l.d || l.price !== null || l.qty !== null) && had[l.id] !== lineSame(l); }), add = copyLines(from), typed = quoteDraft && kept.length, au = (quoteDraft && quoteDraft.auto) || {}, own = { terms: q.terms, lead: q.lead };
  if (typed && (from.cur !== q.cur || (quoteDraft.priced && from.prices !== q.prices)) && !ask("The lines you typed are in " + q.cur + ", " + basisTxt(q) + ". This paper is in " + from.cur + ", " + basisTxt(from) + ". Change the whole quote to " + from.cur + ", " + basisTxt(from) + "?")) return false;
  if (quoteDraft) { quoteDraft.copied = {}; add.forEach(function (l) { quoteDraft.copied[l.id] = lineSame(l); }); }
  kept.forEach(function (l) { if (l.optOf && !kept.some(function (k) { return k.id === l.optOf; })) { l.optOf = ""; l.picked = false; l.optLabel = ""; } }); q.lines = kept.concat(add); if (!q.kind) q.kind = from.kind; ["cur", "rate", "rateDate", "prices", "svc", "tax", "gstRate", "lead", "terms"].forEach(function (k) { q[k] = from[k]; }); ["terms", "lead"].forEach(function (k) { if (own[k] && own[k] !== au[k]) q[k] = own[k]; }); if (quoteDraft) quoteDraft.auto = { terms: q.terms, lead: q.lead }; if (isForeign(q.cur)) q.rateDate = q.rateDate || TODAY(); q.contact = from.contact || q.contact; q.origin = "copied from " + (QKINDS[from.kind] || "quote").toLowerCase() + (from.ref ? " " + from.ref : "") + " of " + dYear(from.date); }
/* text pasted from an email, a chat or Excel becomes lines, 1 for each row. What it is not sure of gets a "Check this line"; it never guesses in silence.
   Rows that hold only a total, a tax or a heading are left out, and counted in out.left. */
var PUNIT = { pc: "piece", pcs: "piece", piece: "piece", pieces: "piece", no: "piece", nos: "piece", unit: "piece", units: "piece", ea: "piece", each: "piece", pax: "person", person: "person", persons: "person", people: "person", crew: "person", set: "set", sets: "set", lot: "lot", lots: "lot", job: "lot", trip: "trip", trips: "trip", show: "show", shows: "show", day: "day", days: "day", night: "night", nights: "night", hour: "hour", hours: "hour", hr: "hour", hrs: "hour" },
  PCUR = { "$": "", "s$": "SGD", "us$": "USD", "a$": "AUD", "hk$": "HKD", rm: "MYR", rp: "IDR", "rp.": "IDR", "\u20ac": "EUR", "\u00a3": "GBP", "\u0e3f": "THB" };
function pasteLines(txt, cur) {
  var out = [], units = optOn("units"), codes = optOn("currencies").concat(["SGD", "USD", "MYR", "IDR", "THB", "EUR", "GBP", "AUD", "HKD", "JPY", "CNY", "PHP", "VND", "INR"]); out.left = 0;
  var U = "(" + Object.keys(PUNIT).sort(function (a, b) { return b.length - a.length; }).join("|") + ")", C = "(S\\$|US\\$|A\\$|HK\\$|\\$|\u20ac|\u00a3|\u0e3f|RM|Rp\\.?|" + codes.join("|") + ")", N = "(-?\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|\\d{1,3}(?:\\.\\d{3}){2,}|-?\\d+(?:\\.\\d+)?|-?\\.\\d+)";
  var val = function (s) { s = String(s); return /^\d{1,3}(\.\d{3}){2,}$/.test(s) ? +s.replace(/\./g, "") : num(s); }, un = function (w) { var u = PUNIT[String(w || "").toLowerCase()] || ""; return u && units.indexOf(u) < 0 && u !== "lot" ? "" : u; }, code = function (c) { c = String(c || ""); var k = PCUR[c.toLowerCase()]; return k === undefined ? c.toUpperCase() : k; };
  var TIME = { day: 1, night: 1, hour: 1 }, rx = function (s) { return new RegExp(s, "i"); };
  var rCell = rx("^" + C + "?\\s*" + N + "\\s*(?:/?\\s*(?:per\\s+)?" + U + "\\.?)?$"), rTot = rx("\\s*=\\s*" + C + "?\\s*" + N + "$"), rEach = rx("\\s*(?:\\b(?:each|ea|nett?|per\\s*(?:pc|piece|pax|person|unit|set|day|night|hour|hr|trip|show))|/\\s*(?:pc|pcs|piece|pax|person|unit|set|day|night|hour|hr|trip|show|ea))\\.?$"), rPrice = rx("(^|[\\s:;,=@\u00d7x(-])\\s*" + C + "?\\s*" + N + "$"), rQty = rx("(^|[\\s:;,(x\u00d7-])(\\d[\\d,]*(?:\\.\\d+)?)\\s*" + U + "?\\.?$"), rLead = rx("^(\\d[\\d,]*)\\s*(?:" + U + "\\b\\.?|([x\u00d7])(?=\\s))?\\s*(?:of\\s+)?(\\D.*)$"), rUnitIn = rx("(?:^|[\\s(,-])(\\d[\\d,]*)\\s*" + U + "\\b");
  String(txt).split(/\r?\n/).forEach(function (row) {
    row = row.replace(/[\u00a0\u2007\u202f]/g, " ").replace(/[\u2013\u2014\u2212]/g, "-").replace(/(^|\s)-((?:S|US|A|HK)?\$|RM|Rp\.?)\s*(?=\d)/gi, "$1$2-").replace(/((?:S|US|A|HK)?\$|RM|Rp\.?)?\(((?:S|US|A|HK)?\$|RM|Rp\.?)?\s*(\d[\d,]*\.\d{2})\)$/i, function (z, a, b, n) { return (a || b || "") + "-" + n; }).replace(/^\s*[-*\u2022\u25cf\u00b7]\s+/, "").replace(/^\s*(?:\d{1,2}[.)]|\(\d{1,2}\)|[a-z][.)])\s+/i, "").replace(/\s+$/, ""); if (!row.trim()) return;
    /* totals, tax and headings: a row with no other word in it */
    var ws = row.replace(new RegExp("\\b(" + codes.join("|") + ")\\b", "g"), " ").toLowerCase().split(/[^a-z/]+/).filter(function (w) { return w && w !== "s" && w !== "us" && w !== "rm" && w !== "rp"; });
    if (ws.length && ((ws.every(function (w) { return /^(sub|subtotal|total|totals|grand|nett?|amount|due|payable|balance|gst|vat|tax|add|plus|less|incl|inclusive|including|excl|excluding|exclusive|before|after|with|without|of|the|and|at|inc)$/.test(w); }) && ws.some(function (w) { return /total|due|payable|gst|vat|tax/.test(w); })) ||
      (ws.length > 1 && !/\d/.test(row) && ws.every(function (w) { return /^(item|items|description|details|particulars|qty|quantity|unit|units|uom|price|rate|amount|total|cost|s\/n|sn|no|per|discount|remarks)$/.test(w); })))) { out.left++; return; }
    var l = blankLine(), look = [], vals = [], each = false, d = "", total = null, cc = "", m, unit = "", times = null, tw = "";
    var cells = row.split(/\t| {3,}|\s*\|\s*/).map(function (c) { return c.trim(); }).filter(Boolean), ser = null, tab = cells.length > 1;
    if (!tab && /\s-\s/.test(row)) { var dc = row.split(/\s+-\s+/), k = 0; for (var z = dc.length - 1; z > 0 && rCell.test(dc[z].trim()); z--) k++; if (k > 1) { cells = dc.map(function (c) { return c.trim(); }); tab = true; } }
    if (!tab && / {2}/.test(row)) { var d2 = row.trim().split(/ {2,}/), k2 = 0; for (var y = d2.length - 1; y > 0 && rCell.test(d2[y]); y--) k2++; if (k2 > 1) { cells = d2; tab = true; } }
    if (tab) {
      if (/^\d{1,5}$/.test(cells[0]) && cells.length > 2 && !rCell.test(cells[1])) ser = val(cells.shift());
      for (var i = cells.length - 1; i > 0; i--) {
        if (un(cells[i].replace(/[/.]|^per /gi, "")) && PUNIT[cells[i].replace(/[/.]|^per /gi, "").toLowerCase()]) { var cu = un(cells[i].replace(/[/.]|^per /gi, "")); unit = unit || cu; cells[i] = ""; continue; }
        if (!(m = rCell.exec(cells[i]))) break; cc = cc || code(m[1]); var u1 = un(m[3]); if (u1 && TIME[u1] && !/\/|per/i.test(cells[i]) && !m[1]) { times = val(m[2]); tw = u1; } else { vals.unshift(val(m[2])); if (u1 && !/\/|per/i.test(cells[i])) unit = u1; } cells[i] = "";
      }
      d = cells.filter(Boolean).join(", "); if (!vals.length) tab = false;
      if (vals.length === 1 && times !== null) { vals.unshift(times); unit = tw; times = null; }
      if (ser !== null) { var x2 = vals.length; if (x2 && Math.abs(ser * vals[0] - vals[x2 - 1]) < 0.02 && x2 === 2) vals.unshift(ser); else if (x2 === 1) look.push(ser + " may be the quantity"); }
    }
    if (!tab) {
      d = row.trim().replace(/\)$/, function (c) { return /\([^)]*\d\)$/.test(row) && /\(\s*(S?\$|[A-Z]{3})/.test(row) ? "" : c; });
      if ((m = rTot.exec(d))) { cc = cc || code(m[1]); total = val(m[2]); d = d.slice(0, m.index); }
      while ((m = rEach.exec(d)) && new RegExp("[\\d.]\\s*(?:each|ea|nett?|per|/)", "i").test(d.slice(Math.max(0, m.index - 2)))) { if (!/^\s*nett?/i.test(m[0])) { each = true; var ew = un((m[0].match(/[a-z]+\.?$/i) || [""])[0]); if (ew && !/each|ea\b/i.test(m[0])) unit = unit || ew; } d = d.slice(0, m.index); }
      /* item, quantity, price and total with only spaces between them */
      var tr = new RegExp("^(.*\\S)\\s+(\\d[\\d,]*)\\s*" + U + "?\\s+" + C + "?\\s*" + N + "\\s+" + C + "?\\s*" + N + "$", "i").exec(d);
      if (tr && (Math.abs(val(tr[2]) * val(tr[5]) - val(tr[7])) < 0.02 || (/\.\d\d$/.test(tr[5]) && /\.\d\d$/.test(tr[7])))) { total = val(tr[7]); d = tr[1]; vals = [val(tr[2]), val(tr[5])]; unit = un(tr[3]); cc = code(tr[4]) || code(tr[6]); }
      else if ((m = rPrice.exec(d))) {
        var before = d.slice(0, m.index), all = /(?:^|\s)for$/i.test(before.trim()), op = /[@x\u00d7=]/i.test(m[1]) || /(?:^|\s)(?:at|for)$/i.test(before), qm = rQty.exec(before.trim().replace(/\s*(?:@|x|\u00d7|at|for|,|:|-|=)\s*$/i, "")), money1 = !!m[2] || /\.\d/.test(m[3]) || op || each || (qm && un(qm[3])) || total !== null;
        if (money1) {
          cc = cc || code(m[2]); var price = val(m[3]), body = before.trim().replace(/\s*(?:@|\u00d7|:|=|,|-|\()\s*$/, "").replace(/\s+(?:x|at|for)\s*$/i, "").trim().replace(/\(\s*(\d[\d,]*\s*[a-z]*)\s*\)$/i, " $1"), qty = null;
          qm = rQty.exec(body);
          if (qm && (un(qm[3]) || op) && /\S/.test(body.slice(0, qm.index) + qm[1])) {
            var u2 = un(qm[3]), n2 = val(qm[2]), pre = (body.slice(0, qm.index) + (qm[1] === "(" ? "" : qm[1])).trim().replace(/\s*(?:x|\u00d7|@|,|:|-|\()\s*$/i, ""); if (!u2 && /[x\u00d7]/i.test(qm[1]) && /\d\s*(?:mm|cm|m)?$/i.test(pre)) { look.push("is " + n2 + " the quantity, or a size?"); }
            if (TIME[u2]) { var q3 = rQty.exec(pre), q4 = rLead.exec(pre); if (q3 && un(q3[3]) && !TIME[un(q3[3])] && pre.slice(0, q3.index).trim()) { qty = val(q3[2]); unit = un(q3[3]); times = n2; tw = u2; pre = pre.slice(0, q3.index); } else if (q4) { qty = val(q4[1]); unit = un(q4[2]); times = n2; tw = u2; pre = q4[4]; } else { qty = n2; unit = u2; } }
            else { qty = n2; unit = u2 || (TIME[unit] ? "" : unit); }
            body = pre;
          } else if ((qm = rLead.exec(body)) && (un(qm[2]) || qm[3] || op || each)) { qty = val(qm[1]); unit = un(qm[2]) || (TIME[unit] ? "" : unit); body = qm[4]; }
          d = body; if (all && !each && qty !== null) { look.push("is " + money(price) + " for all " + qty + ", or for each one?"); qty = null; } if (qty !== null) vals = [qty, price]; else if (each) { l.price = price; } else vals = [price];
        }
      }
    }
    d = d.trim().replace(/^[\s,:;-]+|[\s,:;(@-]+$/g, "").replace(/\s{2,}/g, " "); if (!d && !vals.length) return; l.d = d || row.trim();
    if (vals.length === 1) { if (vals[0] < 0) l.type = "charge"; l.qty = 1; l.unit = "lot"; l.price = vals[0]; if ((m = /(?:^|\s)(\d[\d,]*)$/.exec(l.d) || /^(\d[\d,]*)\s+(?=[a-z])/i.exec(l.d)) && !look.length) look.push(m[1] + " may be the quantity"); }
    else if (vals.length) { l.qty = vals[0]; l.price = vals[1]; l.unit = unit; if (times !== null) { l.times = times; l.tw = tw + "s"; } if (vals[0] < 0 || vals[0] % 1) look.push("the quantity is not a whole number"); if (vals.length > 3) look.push("more numbers than expected"); if (vals.length > 2) total = vals[vals.length - 1]; } else if (each) l.unit = unit;
    if (typeof l.price === "number" && total !== null && typeof l.qty === "number" && Math.abs(l.qty * (l.times || 1) * l.price - total) > 0.02) look.push("the paper says " + money(total));
    if (typeof l.price !== "number") look.push("no price found");
    if (typeof l.qty === "number" && l.unit === "lot" && (m = rUnitIn.exec(l.d)) && vals.length === 1) look.push("is " + m[1] + " the quantity?");
    if (cc && cc !== (cur || HC())) look.push("the price is in " + cc + ", this paper is in " + (cur || HC()));
    if (!l.unit && (typeof l.qty === "number" || each)) l.unit = /\b(pax|people|persons?|crew|ushers?|managers?|hosts?|hostess(es)?)\b/i.test(l.d) && units.indexOf("person") >= 0 ? "person" : units.indexOf("piece") >= 0 ? "piece" : "";
    if (total !== null) l.tot = total; if (look.length) l.look = look.filter(function (x, i) { return look.indexOf(x) === i; }).join("; "); out.push(l);
  });
  return out;
}
/* what this supplier asked for the same item before this paper */
function lastPrice(q, l) {
  if (!q.sup || !l.d || l.type === "percent") return ""; var k = l.d.trim().toLowerCase(), hit = null;
  supQuotesOf(q.sup).some(function (x) { if (x.id === q.id || x.date >= q.date) return false; var y = x.lines.filter(function (z) { return z.type !== "percent" && typeof z.price === "number" && z.d.trim().toLowerCase() === k; })[0]; if (y) hit = { q: x, l: y }; return !!y; });
  return hit ? "Last time: " + esc(qLineSay(hit.l, hit.q.cur)) + ", " + dYear(hit.q.date) + (hit.q.ref ? ", " + esc(hit.q.ref) : "") : "";
}
function moreSay(q) {
  var s = D.suppliers[q.sup];
  return [q.contact ? "From " + esc(qContact(q)) : "", q.valid ? "valid until " + dYear(q.valid) : "", q.lead ? "lead time " + esc(q.lead) : "", q.terms ? "terms: " + esc(q.terms) : "", isForeign(q.cur) || (s && s.cur !== q.cur) ? esc(q.cur) : ""].filter(Boolean).join(" &middot; ");
}
function lineExtra(l) { return !!(l.optOf || l.picked || typeof l.min === "number" || l.minNote || l.from || l.type === "percent" || l.tw); }
function renderQuoteDlg(focus) {
  var qd = quoteDraft, q = qd.q, isNew = qd.id === "new", s = D.suppliers[q.sup], fx = isForeign(q.cur), cur = q.cur || HC(); qd.lx = qd.lx || {};
  var supOpts = [["", "Supplier to confirm"]].concat(Object.keys(D.suppliers).filter(function (k) { return (D.suppliers[k].state !== "off" && shownSup(k)) || k === q.sup; }).sort(function (a, b) { return D.suppliers[a].name.localeCompare(D.suppliers[b].name); }).map(function (k) { return [k, D.suppliers[k].name]; }));
  var jobOpts = [["", "Not for a job"]].concat(Object.keys(D.jobs).filter(function (k) { return shownJob(k) || k === q.job; }).map(function (k) { return ["job:" + k, J(k).short + (J(k).archived ? " (closed job)" : " (job)")]; })).concat(D.pastJobs.filter(function (p) { return !p.madeUp || sampleOn() || p.id === q.past; }).map(function (p) { return ["past:" + p.id, p.name + " (past job" + (p.won === true ? ", confirmed" : p.won === false ? ", not confirmed" : "") + ")"]; }));
  var jobVal = q.job ? "job:" + q.job : q.past ? "past:" + q.past : "";
  var H = function (k, label, val, o) { o = o || {}; return '<div class="field' + (o.cls ? " " + o.cls : "") + '"><span class="e-lab"><label for="qh_' + k + '">' + label + "</label>" + (o.act || "") + "</span>" + (o.options ? '<select class="inp" id="qh_' + k + '">' + optsHtml(o.options, val) + "</select>" : '<input class="inp" id="qh_' + k + '" type="' + (o.type || "text") + '" value="' + esc(val === null || val === undefined ? "" : val) + '"' + (o.ph ? ' placeholder="' + esc(o.ph) + '"' : "") + ">") + (o.after || "") + "</div>"; };
  var cts = s ? s.contacts.filter(function (c) { return c.name; }).map(function (c) { return [c.id, c.name + (c.role ? ", " + c.role : "")]; }) : [];
  if (q.contact && !cts.some(function (c) { return c[0] === q.contact; })) cts.push([q.contact, q.contact]);
  var units = optOn("units"), past = isNew && q.sup ? supQuotesOf(q.sup) : [], moreOn = !!qd.more, say = moreSay(q);
  /* 1. how a new quote starts */
  var start = !isNew ? "" : '<div class="q-start"><button class="btn btn-sm" type="button" data-qpaste="1" aria-expanded="' + !!qd.paste + '"><i class=i-list></i>Paste the lines</button><label class="btn btn-sm q-att"><i class=i-clip></i>' + (q.files.length ? "Attach another file" : "Attach the paper") + '<input type="file" id="qh_file" hidden></label>' + (past.length ? '<select class="sel q-copy" id="qs_copy" aria-label="Copy the lines of a past paper">' + optsHtml([["", "Copy a past paper\u2026"]].concat(past.map(function (x) { return [x.id, dYear(x.date) + ", " + (QKINDS[x.kind] || "") + (x.note ? ", " + x.note : ", " + x.lines[0].d) + ", " + qTotTxt(x, qTotals(x))]; })), "") + "</select>" : "") + "</div>" +
    (qd.paste ? '<div class="q-paste"><label class="small" for="qs_paste">Copy the rows from the email, WhatsApp or Excel and paste them here, 1 item on each row. Totals and GST rows are left out.</label><textarea class="inp" id="qs_paste" rows="4" placeholder="Name badge, 100mm x 150mm, 400 pcs @ 0.60&#10;Foamboard A0  14  35.00  490.00&#10;Delivery $40.00">' + esc(qd.pasteTxt || "") + '</textarea><div class="row-actions"><button class="btn btn-sm btn-primary" type="button" data-qpastego="1">Read the lines</button><button class="btn btn-sm btn-ghost" type="button" data-qpaste="1">Cancel</button></div></div>' : "");
  /* 2. the paper: what it is, when, for which job */
  var head1 = '<div class="g q-main" style="--c:4">' +
    H("sup", "Supplier", q.sup, { options: supOpts, cls: "w2", act: '<button class="crumb small" type="button" data-qnewsup="1"><i class=i-plus></i>Add a new supplier</button>' }) +
    (q.sup ? "" : H("supText", "Supplier name on the quote", q.supText, { cls: "w2", ph: "Until the supplier is picked" })) +
    H("job", "For which job", jobVal, { options: jobOpts, cls: "w2", act: '<button class="crumb small" type="button" data-qpast="new"><i class=i-plus></i>Add a past job</button>' + (q.past ? '<button class="crumb small" type="button" data-qpast="' + esc(q.past) + '">Edit this past job</button>' : "") }) +
    H("kind", "Kind of paper", q.kind, { options: Object.keys(QKINDS).map(function (k) { return [k, QKINDS[k]]; }) }) + H("date", "Date *", q.date, { type: "date" }) + H("ref", "Number on it", q.ref, { ph: "INV-0123" }) +
    H("prices", "Prices are", q.prices, { options: QPRICES }) +
    (q.kind === "invoice" && q.job && J(q.job) && !J(q.job).archived ? '<div class="small e-say w4"><i class=i-info></i>To track what is paid, also add it on the item, under Invoices and payments. With the same number it counts once.</div>' : "") +
    (q.prices === "with" ? H("gstRate", "Tax rate in the price %", q.gstRate, { ph: "such as 7", act: itip((fx ? "The rate of their country. It is" : "It is") + " taken out to give our cost.") }) : "") +
    (q.prices === "pp" ? H("svc", "Service charge %", q.svc === null ? D.settings.svcRate : q.svc) + H("tax", "Tax %", q.tax === null ? D.settings.gstRate : q.tax) : "") +
    (fx ? H("rate", "Rate: " + esc(cur) + " 1 = " + esc(HC()), q.rate, { ph: "0.74" }) + H("rateDate", "Rate typed on", q.rateDate || TODAY(), { type: "date" }) : "") + "</div>";
  var more = '<div class="q-more' + (moreOn ? " on" : "") + '"><button class="q-mb" type="button" data-qmoreon="1" aria-expanded="' + moreOn + '"><span class="c8-chev' + (moreOn ? " open" : "") + '" aria-hidden="true"></span><b>More details</b><span class="small" id="qMoreSay">' + (moreOn ? "" : say || "who sent it, valid until, lead time, terms, currency") + '</span></button><div class="g" style="--c:4">' +
    (q.sup ? (cts.length ? H("contact", "Who sent it", q.contact, { options: [["", "Not recorded"]].concat(cts), cls: "w2" }) : H("contact", "Who sent it", q.contact, { cls: "w2", ph: "Add contacts on the supplier" })) : "") +
    H("valid", "Valid until", q.valid, { type: "date" }) + H("cur", "Currency", cur, { options: optOn("currencies", cur).map(function (c) { return [c, c]; }) }) + H("lead", "Lead time", q.lead, { ph: "10 working days", cls: "w2" }) + H("terms", "Payment terms", q.terms, { ph: "50% deposit", cls: "w2" }) + "</div></div>";
  var anyT = q.lines.some(hasTimes), names = {};
  if (q.sup) supQuotesOf(q.sup).forEach(function (x) { x.lines.forEach(function (l) { if (l.type !== "percent" && !names[l.d]) names[l.d] = 1; }); });
  var lines = q.lines.map(function (l, i) {
    var a = qlAmt(l), pct = l.type === "percent", tmOn = hasTimes(l), counted = qCounted(q).indexOf(l) >= 0, xon = qd.lx[l.id] === undefined ? lineExtra(l) : qd.lx[l.id], lp = lastPrice(q, l);
    var I = function (k, val, ph, extra) { return '<input class="inp" data-ql="' + k + '" data-qli="' + i + '" value="' + esc(val === null || val === undefined ? "" : val) + '" placeholder="' + ph + '" aria-label="Line ' + (i + 1) + ": " + ph + '"' + (extra || "") + ">"; };
    var us = units.slice(); if (l.unit && us.indexOf(l.unit) < 0) us.push(l.unit);
    return '<div class="w1-ql' + (l.optOf ? " isopt" : "") + (counted ? "" : " out") + '" data-qlrow="' + i + '">' +
      '<div class="w1-qlm"><span class="w1-c-d">' + I("d", l.d, pct ? "What the percent is for" : "What it is", ' list="qNames" autocomplete="off"') + "</span>" +
      (pct ? '<span class="w1-c-q small">of the lines above</span><span class="w1-c-x"></span><span class="w1-c-u"></span>' :
        '<span class="w1-c-q">' + I("qty", l.qty, "How many", ' inputmode="decimal"') + '</span><span class="w1-c-x">' + (tmOn ? I("times", l.times, "Times", ' inputmode="decimal" title="Days, nights or hours: 6 crew for 2 days is 6 and 2"') : "") + '</span><span class="w1-c-u"><select class="inp" data-ql="unit" data-qli="' + i + '" aria-label="Line ' + (i + 1) + ': unit">' + optsHtml([["", "unit"]].concat(us.map(function (u) { return [u, u]; })), l.unit) + "</select></span>") +
      '<span class="w1-c-p">' + I("price", !pct && typeof l.price === "number" && Math.abs(l.price * 100 - Math.round(l.price * 100)) < 1e-6 ? l.price.toFixed(2) : l.price, pct ? "Percent, such as 10 or -5" : "Unit price", ' inputmode="decimal"') + "</span>" +
      '<span class="num w1-c-a" data-qlt="' + i + '">' + (pct ? money(r2(pctBase(q, l) * (typeof l.price === "number" ? l.price : 0) / 100)) : a === null ? "" : money(a)) + "</span>" +
      '<button class="x q-dots' + (xon || lineExtra(l) || l.type !== "item" ? " on" : "") + '" type="button" data-qlx="' + i + '" aria-expanded="' + xon + '" aria-label="Line ' + (i + 1) + ': option, minimum order, type" title="Option, minimum order, type"><i class=i-dots></i></button><button class="x" type="button" data-qldel="' + i + '" aria-label="Delete line ' + (i + 1) + '" title="Delete this line"><i class=i-x></i></button></div>' +
      '<div class="q-hint small" data-qlh="' + i + '">' + (!l.look && l.type === "charge" && !xon ? (lp ? "One-off charge. " + lp : "One-off charge") : l.look ? '<span class="warn-text"><i class=i-warn></i>Check this line: ' + esc(l.look) + "</span> " + '<button class="crumb small k-link" type="button" data-qlok="' + i + '">It is right</button>' : lp) + "</div>" +
      '<div class="w1-qls"' + (xon ? "" : " hidden") + '><span class="e-mo">Type<select class="inp q-ty" data-ql="type" data-qli="' + i + '" aria-label="Line ' + (i + 1) + ': type">' + optsHtml([["item", "Item"], ["charge", "One-off charge"], ["percent", "Percent"]], l.type) + "</select></span>" + (pct ? "" : (i ? '<label class="tick small"><input type="checkbox" data-ql="opt" data-qli="' + i + '"' + (l.optOf ? " checked" : "") + "> Option of the line above</label>" : "") +
        (l.optOf ? '<input class="inp w1-sm" data-ql="optLabel" data-qli="' + i + '" value="' + esc(l.optLabel) + '" placeholder="Option name, such as Large" aria-label="Line ' + (i + 1) + ': option name"><label class="tick small"><input type="checkbox" data-ql="picked" data-qli="' + i + '"' + (l.picked ? " checked" : "") + "> Picked, so it counts</label>" : "") +
        '<span class="e-mo">Minimum order<input class="inp w1-xs" data-ql="min" data-qli="' + i + '" value="' + esc(l.min === null || l.min === undefined ? l.minNote || "" : l.min) + '" placeholder="none" aria-label="Line ' + (i + 1) + ': minimum order, a number or a note"></span>' +
        (l.type === "item" && tmOn ? '<span class="e-mo">Times counts<input class="inp w1-xs" data-ql="tw" data-qli="' + i + '" value="' + esc(l.tw) + '" placeholder="days" aria-label="Line ' + (i + 1) + ': what Times counts, such as days"></span>' : "") +
        '<label class="tick small"><input type="checkbox" data-ql="from" data-qli="' + i + '"' + (l.from ? " checked" : "") + '> \u201cFrom\u201d price</label>') + "</div></div>";
  }).join("");
  var files = (q.files || []).map(function (f, fi) { return '<span class="mem"><i class=i-clip></i><button class="crumb" type="button" data-openfile="' + esc(f) + '">' + esc(baseName(f)) + '</button><button type="button" data-qfdel="' + fi + '" aria-label="Remove file"><i class=i-x></i></button></span>'; }).join("");
  var uses = isNew ? [] : lineUses(q.id), chk = !isNew && q.check;
  var html = '<div class="dlg-head"><div><div class="dlg-title">' + (isNew ? "Add a quote or invoice" : esc(qName(q))) + '</div><div class="small">' + (isNew ? (q.origin ? esc(cap(q.origin)) + ". Change what is new, then add it." : "") : "Entered " + dYear(q.at) + " by " + esc(q.by) + (q.origin ? " &middot; " + esc(q.origin) : "") + " &middot; " + (q.prices === "with" ? "GST " + esc(q.gstRate) + "% in the price" : esc(q.prices === "before" ? "prices before GST" : q.prices === "nett" ? "prices nett" : q.prices === "pp" ? "prices ++" : "GST not stated")) + (q.checked ? " &middot; checked by " + esc(q.checked.who) + ", " + dShort(q.checked.date) : "")) + '</div></div><button class="x" type="button" data-close="1" aria-label="Close"><i class=i-x></i></button></div>' +
    (chk ? '<div class="q-chk"><i class=i-warn></i><span><b>Check this one.</b> ' + (typeof q.check === "string" ? esc(q.check) + " Compare the lines with the paper" : q.files.length ? esc(q.by) + " typed it from the paper. Compare the lines with it" : esc(q.by) + " typed it from a message, and no copy is here. Compare it with the chat or email of that day") + ', fix what is wrong, then press \u201cChecked, save\u201d.'+'</span></div>' : "") +
    '<div class="form e-form q-form" data-quoteform="1">' + start + head1 + more +
    '<section class="e-lines' + (anyT ? "" : " e-not") + '"><datalist id="qNames">' + Object.keys(names).slice(0, 200).map(function (n) { return '<option value="' + esc(n) + '">'; }).join("") + "</datalist>" +
    '<div class="w1-qlh"><span>What it is' + itip("The total of a line is worked out: how many \u00d7 times \u00d7 unit price. Times shows on a line priced by the day, night or hour.") + '</span><span>How many</span><span>' + (anyT ? "Times" : "") + '</span><span>Unit</span><span class="num">Unit price (' + esc(cur) + ')</span><span class="num">Total</span><span></span><span></span></div>' +
    '<div class="w1-qll">' + lines + '</div><div><button class="btn btn-sm" type="button" data-qladd="1"><i class=i-plus></i>Add a line</button></div></section>' +
    '<div class="w1-two"><div class="form" style="margin-top:0"><div class="field"><label for="qh_note">Note</label><textarea class="inp" id="qh_note" rows="2" placeholder="What it was for, or anything the lines do not say">' + esc(q.note) + '</textarea>' + (chk ? "" : '<label class="tick small q-later"><input type="checkbox" id="qh_later"' + (qd.later ? " checked" : "") + "> Mark it To check, for later</label>") + "</div>" +
    (files || !isNew ? '<div class="field"><label' + (isNew ? "" : ' for="qh_file"') + '>Paper on file</label><div class="members">' + files + (isNew ? "" : '<label class="btn btn-sm q-att"><i class=i-clip></i>' + (files ? "Attach another file" : "Attach the paper") + '<input type="file" id="qh_file" hidden></label>') + "</div></div>" : "") + "</div>" +
    '<div class="w1-tot e-tot" id="qtBox">' + quoteTotalsHtml() + "</div></div>" +
    (uses.length ? usedInHtml(uses) + '<div class="small e-say"><i class=i-info></i>A job keeps its own copy: a change here leaves the job\'s numbers as they are.</div>' : "") +
    '<div class="sticky-foot"><div class="err" id="formErr"></div><div class="form-foot">' + (isNew ? "" : '<button class="btn btn-danger" type="button" data-qtdel="1" style="margin-right:auto">Delete ' + QNAME[q.kind] + '</button>') + '<button class="btn" type="button" data-close="1">Cancel</button>' + (chk ? '<button class="btn" type="button" data-qtsave="later">Save, check later</button>' : "") + '<button class="btn btn-primary" type="button" data-qtsave="1">' + (isNew ? "Add it" : chk ? "Checked, save" : "Save") + "</button></div></div></div>";
  var keep = quoteDraft; openDlg(html); quoteDraft = keep; dlg.classList.add("wide"); dlg.classList.add("w1-xl");
  var el = focus ? dlg.querySelector(focus) : null; if (el && el.closest && el.closest("[hidden],.q-more:not(.on) .g")) el = null; if (el && el.focus) el.focus();
}
function quoteFormClick(t) {
  var x, q = quoteDraft && quoteDraft.q; if (!q || !t.closest("[data-quoteform]")) return false;
  if (t.closest("[data-qpastego]")) { var bx = document.getElementById("qs_paste"), got = pasteLines(bx.value, q.cur), left = got.left; if (!got.length) return err(left ? "Only totals or headings there. Paste the item rows." : "Paste at least 1 row first."), true; readQuoteDraft(); q.lines = q.lines.filter(function (l) { return l.d || l.price !== null || l.qty !== null; }).concat(got); quoteDraft.paste = false; quoteDraft.pasteTxt = ""; var bad = got.filter(function (l) { return l.look; }).length; renderQuoteDlg('[data-ql="d"]'); toast(got.length + " line" + (got.length === 1 ? "" : "s") + " read." + (left ? " " + left + " row" + (left === 1 ? "" : "s") + " left out: totals, GST or headings." : "") + (bad ? " Check the " + bad + " marked." : " Check them against the paper."), true); return true; }
  if (t.closest("[data-qpaste]")) { readQuoteDraft(); quoteDraft.paste = !quoteDraft.paste; renderQuoteDlg(quoteDraft.paste ? "#qs_paste" : "[data-qpaste]"); return true; }
  if ((x = t.closest("[data-qlok]"))) { readQuoteDraft(); var lk = q.lines[+x.dataset.qlok]; delete lk.look; delete lk.tot; renderQuoteDlg('[data-ql="price"][data-qli="' + x.dataset.qlok + '"]'); return true; }
  if (t.closest("[data-qmoreon]")) { readQuoteDraft(); quoteDraft.more = !quoteDraft.more; renderQuoteDlg("[data-qmoreon]"); return true; }
  if ((x = t.closest("[data-qlx]"))) { readQuoteDraft(); var l = q.lines[+x.dataset.qlx]; quoteDraft.lx[l.id] = x.getAttribute("aria-expanded") !== "true"; renderQuoteDlg('[data-qlx="' + x.dataset.qlx + '"]'); return true; }
  if (t.closest("[data-qanyway]")) { (quoteDraft.okd = quoteDraft.okd || {})[t.closest("[data-qanyway]").dataset.qanyway] = 1; saveQuote(quoteDraft.how); return true; }
  return false;
}
/* 2 things a person is asked about once before a paper is saved: the same number twice, and a date that has not come yet */
function quoteAsk(q, was) {
  var ok = quoteDraft.okd || {}, no = String(q.ref || "").trim().toLowerCase(), msg = "", k = "";
  if (no && q.sup && !(was && was.ref === q.ref && was.sup === q.sup)) {
    var a = D.quotes.filter(function (x) { return x.id !== q.id && !x.deleted && x.sup === q.sup && String(x.ref || "").trim().toLowerCase() === no && x.kind === q.kind; })[0];
    if (a && !ok["no:" + no]) { k = "no:" + no; msg = q.ref + " is already on file for " + qSupName(q) + ", " + dYear(a.date) + ". Adding it again counts it twice."; }
  }
  if (!msg && q.date > TODAY() && !(was && was.date === q.date) && !ok["d:" + q.date]) { k = "d:" + q.date; msg = "The date, " + dYear(q.date) + ", is after today."; }
  if (!msg) return false;
  err(msg); var e = document.getElementById("formErr"); if (e) e.insertAdjacentHTML("beforeend", ' <button class="btn btn-sm" type="button" data-qanyway="' + esc(k) + '">Save it anyway</button>');
  return true;
}
/* a typed change to a marked line: the mark goes when the numbers agree with the paper, or when a missing price is there */
function lineRecheck(l) {
  if (!l.look) return; if (typeof l.price !== "number") return;
  if (typeof l.tot === "number") { if (typeof l.qty === "number" && Math.abs(l.qty * (l.times || 1) * l.price - l.tot) < 0.021) { delete l.look; delete l.tot; } else l.look = "the paper says " + money(l.tot); }
  else delete l.look;
}
function readQuoteDraft() {
  if (!quoteDraft || !dlg.querySelector("[data-quoteform]")) return;
  var q = quoteDraft.q, g = function (k) { var el = document.getElementById("qh_" + k); return el ? el.value.trim() : undefined; };
  var set = function (k, f) { var v = g(k); if (v !== undefined) q[k] = f ? f(v) : v; };
  set("sup"); set("supText"); set("contact"); set("kind"); set("date"); set("ref"); set("valid"); set("lead"); set("terms"); set("cur"); set("prices"); set("note");
  if (q.sup) q.supText = "";
  var jv = g("job"); if (jv !== undefined) { q.job = jv.indexOf("job:") === 0 ? jv.slice(4) : ""; q.past = jv.indexOf("past:") === 0 ? jv.slice(5) : ""; }
  if (isForeign(q.cur)) { set("rate", numOrRaw); set("rateDate"); } else { q.rate = 1; q.rateDate = ""; }
  if (q.prices === "with") set("gstRate", numOrRaw);
  if (q.prices === "pp") { set("svc", numOrRaw); set("tax", numOrRaw); if (q.svc === null || q.svc === undefined) q.svc = D.settings.svcRate; if (q.tax === null || q.tax === undefined) q.tax = D.settings.gstRate; }
  var pt = document.getElementById("qs_paste"); if (pt) quoteDraft.pasteTxt = pt.value; var lt = document.getElementById("qh_later"); if (lt) quoteDraft.later = lt.checked;
  var fe = document.getElementById("qh_file"), fn = fileName(fe); if (fn) { q.files.push(fn + " (uploaded " + dShort(TODAY()) + ")"); fe.value = ""; }
  q.lines.forEach(function (l, i) {
    var e = function (k) { return dlg.querySelector('[data-ql="' + k + '"][data-qli="' + i + '"]'); }, v = function (k) { var el = e(k); return el ? el.value.trim() : undefined; };
    if (!e("d")) return;
    l.d = v("d"); l.type = v("type"); l.price = numOrRaw(v("price"));
    if (l.type === "percent") { l.qty = null; l.times = null; l.unit = ""; l.optOf = ""; l.picked = false; l.optLabel = ""; return; }
    if (e("qty")) { l.qty = numOrRaw(v("qty")); l.times = numOrRaw(v("times")); l.unit = v("unit"); }
    if (e("min")) { var mv = v("min"); l.min = num(mv); l.minNote = l.min === null ? mv : ""; l.from = e("from").checked; }
    if (e("tw")) l.tw = v("tw");
    if (e("optLabel")) { l.optLabel = v("optLabel"); l.picked = e("picked").checked; }
  });
}
/* typing moves the totals; the boxes are not drawn again, so the cursor stays where it is */
function quoteLive() {
  readQuoteDraft(); var q = quoteDraft.q;
  q.lines.forEach(function (l, i) { var el = dlg.querySelector('[data-qlt="' + i + '"]'); if (!el) return; var a = qlAmt(l); el.textContent = l.type === "percent" ? money(r2(pctBase(q, l) * (typeof l.price === "number" ? l.price : 0) / 100)) : a === null ? "" : money(a); });
  q.lines.forEach(function (l, i) { var hx = dlg.querySelector('[data-qlh="' + i + '"]'), hl = !!l.look; if (l.tot !== undefined || hl) lineRecheck(l); if (hx && l.look && hx.querySelector(".warn-text")) hx.querySelector(".warn-text").innerHTML = "<i class=i-warn></i>Check this line: " + esc(l.look); if (hx && !l.look) { var lp = lastPrice(q, l); hx.innerHTML = l.type === "charge" ? "One-off charge" + (lp ? ". " + lp : "") : lp; } });
  var b = document.getElementById("qtBox"); if (b) b.innerHTML = quoteTotalsHtml();
}
/* fix run A: the tax rate box starts at the rate last used on a quote from the same country, else at the house GST rate; a foreign quote with no rate on file starts blank */
function taxStart(q) {
  var s = D.suppliers[q.sup], fx = isForeign(q.cur), ct = String((s && s.country) || "").trim().toLowerCase();
  var old = !ct ? [] : D.quotes.filter(function (x) { var o = D.suppliers[x.sup]; return x.id !== q.id && !x.deleted && x.prices === "with" && typeof x.gstRate === "number" && o && String(o.country || "").trim().toLowerCase() === ct && (fx || isForeign(x.cur)); }).sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });
  return old.length ? old[0].gstRate : fx ? null : D.settings.gstRate;
}
/* a quote that waited for its supplier now has one: the job lines copied from it take the name too */
function namedNow(q) {
  D.items.forEach(function (l) {
    var n = 0; l.costs.concat(l.extras || []).forEach(function (c) { if (!c.sup && c.src && c.src.q === q.id) { c.sup = q.sup; n++; } });
    if (n) hist(l, "The supplier of its price was confirmed: " + D.suppliers[q.sup].name);
  });
}
/* end of fix run A */
function saveQuote(how) {
  readQuoteDraft(); quoteDraft.how = how; var qd = quoteDraft, q = qd.q, isNew = qd.id === "new";
  var okN = function (x) { return x === null || x === undefined || typeof x === "number"; };
  /* the rows on screen and the rows in hand stay side by side until everything is right */
  var full = q.lines.filter(function (l) { return l.d || l.price !== null || l.qty !== null; });
  if (!q.date) return err("Fill in: Date.");
  if (!full.length) return err("Fill in at least 1 line.");
  for (var i = 0; i < q.lines.length; i++) {
    var l = q.lines[i], n = "Line " + (i + 1); if (full.indexOf(l) < 0) continue;
    if (!l.d) return err(n + " needs a description.");
    if (!okN(l.qty) || !okN(l.times) || !okN(l.price) || !okN(l.min)) return err(n + ": how many, times, unit price and minimum order must be numbers, such as 12 or 1200.50.");
    if ((typeof l.qty === "number" && l.qty < 0) || (typeof l.times === "number" && l.times <= 0)) return err(n + ": how many cannot be below 0, and times must be above 0.");
    if (l.type === "percent" && typeof l.price !== "number") return err(n + " is a percent line: type the percent, such as 10 or -5.");
    if (l.times === undefined) l.times = null; if (l.min === undefined) l.min = null;
  }
  if (isForeign(q.cur) && !(typeof q.rate === "number" && q.rate > 0)) return err("Type the exchange rate: " + q.cur + " 1 = " + HC() + " how much.");
  if (q.prices === "with" && (typeof q.gstRate !== "number" || q.gstRate < 0 || q.gstRate > 100)) return err("Type the tax rate in the price, a percent from 0 to 100, such as 7.");
  if (q.prices === "pp" && [q.svc, q.tax].some(function (x) { return typeof x !== "number" || x < 0 || x > 100; })) return err("Service charge and tax are percents from 0 to 100.");
  if (q.prices !== "pp") { q.svc = null; if (!isForeign(q.cur)) q.tax = null; }
  var was = isNew ? null : quoteRec(q.id);
  if (q.prices !== "with") q.gstRate = was && was.prices !== "with" ? was.gstRate : D.settings.gstRate;
  if (qd.paste && (qd.pasteTxt || "").trim()) return err("The pasted rows are not read yet. Press Read the lines, or Cancel under them.");
  if (q.lines.some(function (l) { return l.optOf && l.picked && q.lines.some(function (z) { return z !== l && z.optOf === l.optOf && z.picked; }); })) return err("Only 1 option of a line can be picked.");
  if (quoteAsk(q, was)) return;
  q.lines = full; var open = full.filter(function (l) { return l.look; }).length;
  if (q.check && how !== "later") { full.forEach(function (l) { delete l.look; delete l.tot; }); open = 0; }
  if (open && !q.check) q.check = open + " pasted line" + (open === 1 ? " is" : "s are") + " not settled.";
  else if (how === "later" && q.check) q.check = q.check;
  else if (qd.later) q.check = q.check || "Marked by " + P(state.who) + ", " + dShort(TODAY()) + ".";
  else if (q.check) { delete q.check; q.checked = { who: P(state.who), date: TODAY() }; }
  if (q.check) delete q.checked;
  save(); if (was && !was.sup && q.sup) namedNow(q);
  if (isNew) { q.id = nid("qt"); q.by = P(state.who); q.at = TODAY(); D.quotes.push(q); }
  else D.quotes[D.quotes.indexOf(quoteRec(q.id))] = q;
  var ret = qd.ret, used = lineUses(q.id).length; quoteDraft = null; closeDlg();
  if (ret) { renderAll(); ret(q.id); }
  else if (isNew && q.sup && state.view === "suppliers") { openSup(q.sup, { fresh: q.id }); var nb = document.querySelector('[data-pbox="' + q.id + '"]'); if (nb && nb.scrollIntoView) nb.scrollIntoView({ block: "center" }); }
  else renderAll();
  toast(cap(QNAME[q.kind]) + (isNew ? " added: " : " saved: ") + q.lines.length + " line" + (q.lines.length === 1 ? "" : "s") + ", " + curTxt(qTotals(q).total, q.cur) + "." + (open ? " It is under To check: " + open + " line" + (open === 1 ? "" : "s") + " not settled." : "") + (used && !isNew ? " Job cost lines copied from it keep their own numbers." : ""));
}
/* ---------- the top bar: the profile menu, the search box, who is looking ---------- */
function renderMenu() {
  var m = me(), mb = document.getElementById("meBtn"), box = document.getElementById("meMenu");
  if (mb) { mb.textContent = state.who ? initials(state.who) : "?"; mb.style.background = m.colour || ""; mb.style.color = m.colour ? "#fff" : ""; mb.title = (m.full || m.name || "Nobody") + ", " + (ROLES[m.role] || ""); mb.setAttribute("aria-label", "Your menu: " + mb.title); }
  if (box) box.innerHTML = '<div class="w1-me"><b>' + esc(m.full || m.name || "") + '</b><span class="small">' + esc(ROLES[m.role] || "") + (m.role === "staff" ? (m.money ? ", sees client prices and margin" : ", no client prices or margin") : "") + "</span></div>" +
    '<div class="look"><span class="k-lab">Look</span><div class="seg" role="group" aria-label="Look">' + [["", "screen", "Auto"], ["light", "sun", "Light"], ["dark", "moon", "Dark"]].map(function (x) { return '<button type="button" data-look="' + x[0] + '" aria-pressed="' + (lookNow() === x[0]) + '"><i class=i-' + x[1] + "></i>" + x[2] + "</button>"; }).join("") + '</div></div><button class="w1-mi" type="button" data-act="profile"><i class=i-user></i>My profile</button>' + (isAdmin() ? '<button class="w1-mi" type="button" data-act="data"><i class=i-gear></i>Settings</button>' : "") + '<button class="w1-mi" type="button" data-act="signout"><i class=i-out></i>Sign out</button>';
  document.querySelectorAll(".brand-mark").forEach(function (b) { b.textContent = (D.settings.companyName || "?").charAt(0).toUpperCase(); b.title = D.settings.companyName || ""; });
  document.querySelectorAll(".nav-btn").forEach(function (b) { b.hidden = !canView(b.dataset.go); });
  document.body.classList.toggle("nomoney", !canMoney());
  var qtab = document.querySelector('#jobTabs [data-t="quotes"]'); if (qtab) qtab.textContent = canMoney() ? "Quotes and margin" : "Quotes and costs";
  document.title = (D.settings.companyName || "") + " app";
}
/* 1 search box for the whole app: jobs, cards, suppliers and paper numbers */
function searchHits(qy) {
  qy = qy.trim().toLowerCase(); if (qy.length < 2) return [];
  var has = function () { return Array.prototype.slice.call(arguments).join(" ").toLowerCase().indexOf(qy) >= 0; }, out = [], free = me().role === "freelancer";
  var mineCard = function (c) { return c.owner === state.who || c.members.indexOf(state.who) >= 0 || c.steps.some(function (s) { return s.who === state.who; }); };
  if (!free) liveJobs().forEach(function (k) { var j = J(k); if (has(j.name, j.short, clientName(k), (j.dates || []).map(function (d) { return d.city + " " + d.venue; }).join(" "))) out.push({ g: "Jobs", t: j.short, s: jWhen(j), at: 'data-job="' + k + '"' }); });
  D.cards.forEach(function (c) { if (!live(c)) return; if (free && !mineCard(c)) return; if (has(hideAmt(c.title), hideAmt(c.desc))) out.push({ g: "Cards", t: hideAmt(cardHead(c)), s: (J(c.job) ? J(c.job).short + ", " : "") + c.list, at: 'data-card="' + c.id + '"' }); });
  if (!free) {
    supIds().forEach(function (k) { var s = D.suppliers[k]; if (has(s.name, s.legal, s.tags.join(" "), s.contacts.map(function (c) { return c.name + " " + c.email; }).join(" "))) out.push({ g: "Suppliers", t: s.name, s: s.cats.join(", "), at: 'data-supgo="' + k + '"' }); });
    D.items.forEach(function (l) { if (!J(l.job) || J(l.job).archived || !shownJob(l.job)) return; if (has(l.n)) out.push({ g: "Items", t: l.n, s: J(l.job).short + ", " + ST[l.st], at: 'data-openline="' + l.id + '"' }); });
    D.supInv.forEach(function (v) { if (J(v.job) && !J(v.job).archived && shownJob(v.job) && has(v.no)) out.push({ g: "Paper numbers", t: "Supplier invoice " + v.no, s: J(v.job).short + ", " + supNm(v), at: 'data-openinv="' + v.id + '"' }); });
    D.quotes.forEach(function (q) { if (!q.deleted && q.ref && (!q.madeUp || sampleOn()) && has(q.ref)) out.push({ g: "Paper numbers", t: QKINDS[q.kind] + " " + q.ref, s: qSupName(q), at: 'data-openquote="' + q.id + '"' }); });
    if (canMoney()) liveJobs().forEach(function (k) { CM(k).signed.forEach(function (x) { if (has(x.no)) out.push({ g: "Paper numbers", t: x.no, s: J(k).short + ", signed paper", at: 'data-paper="' + k + '|price"' }); }); CM(k).invoices.forEach(function (v) { if (v.no && has(v.no)) out.push({ g: "Paper numbers", t: v.no, s: J(k).short + ", client invoice", at: 'data-paper="' + k + '|money"' }); }); });
  }
  return out;
}
function renderSearch() {
  var box = document.getElementById("gResults"), inp = document.getElementById("gSearch"); if (!box || !inp) return;
  var qy = inp.value, hits = searchHits(qy), groups = {};
  if (qy.trim().length < 2) { box.hidden = true; box.innerHTML = ""; return; }
  hits.forEach(function (h) { (groups[h.g] = groups[h.g] || []).push(h); });
  box.innerHTML = hits.length ? Object.keys(groups).map(function (g) {
    return '<div class="k-lab e-hg">' + g + '<span class="cnt">' + groups[g].length + "</span></div>" + groups[g].slice(0, 6).map(function (h) {
      /* a hit that names a job shows the job's tag, so its short name leaves the grey line */
      var k = hitJob(h), s = k && h.s.indexOf(J(k).short + ", ") === 0 ? h.s.slice(J(k).short.length + 2) : h.s;
      return '<button class="w1-hit e-hit" type="button" data-hit="1" ' + h.at + "><i class=i-" + (HITICO[h.g] || "file") + '></i><span class="e-hb">' + (h.g === "Jobs" && k ? jobLabel(k) : "<b>" + markHit(h.t, qy) + "</b>") + '<span class="small">' + markHit(s, qy) + "</span></span>" + (k && h.g !== "Jobs" ? jobLabel(k) : "") + "</button>";
    }).join("") + (groups[g].length > 6 ? '<div class="small e-hm">' + (groups[g].length - 6) + " more. Type more letters.</div>" : "");
  }).join("") : '<div class="empty"><i class=i-search></i><span>Nothing found for \u201c' + esc(qy.trim()) + "\u201d.</span></div>";
  box.hidden = false;
}
var HITICO = { Jobs: "brief", Cards: "board", Suppliers: "users", Items: "box", "Paper numbers": "file" };
function hitJob(h) {
  var m = /data-(\w+)="([^"|]*)/.exec(h.at) || [], id = m[2], r = m[1] === "job" || m[1] === "paper" ? { job: id } : m[1] === "card" ? cardById(id) : m[1] === "openline" ? itemById(id) : m[1] === "openinv" ? D.supInv.filter(function (v) { return v.id === id; })[0] : m[1] === "openquote" ? quoteRec(id) : null;
  return r && r.job && J(r.job) ? r.job : "";
}
/* the typed word, marked where it is found */
function markHit(s, qy) { s = String(s || ""); qy = String(qy || "").trim(); var i = qy ? s.toLowerCase().indexOf(qy.toLowerCase()) : -1; return i < 0 ? esc(s) : esc(s.slice(0, i)) + "<mark>" + esc(s.slice(i, i + qy.length)) + "</mark>" + esc(s.slice(i + qy.length)); }
function closeSearch(clear) { var box = document.getElementById("gResults"), inp = document.getElementById("gSearch"); if (box) box.hidden = true; if (clear && inp) inp.value = ""; var w = document.getElementById("gWrap"); if (w && clear) w.classList.remove("open"); }
function profileDlg() {
  var p = state.who, x = me(), views = [["", "The usual for " + (ROLES[x.role] || "").toLowerCase() + ": " + VIEWS[ROLE_OPENS[x.role]]]].concat(Object.keys(VIEWS).filter(canView).map(function (v) { return [v, VIEWS[v]]; }));
  formDlg("My profile", "Your role: " + esc(ROLES[x.role] || "") + ". An Admin changes it under Settings, People.", [
    { k: "full", label: "Full name", value: x.full, req: true, grp: "a" }, { k: "name", label: "Short name", value: x.name, req: true, grp: "a" },
    { k: "email", label: "Email", value: x.email, grp: "b" }, { k: "mobile", label: "Mobile", value: x.mobile, grp: "b" },
    { k: "opens", label: "Start screen", type: "select", value: x.opens || "", options: views }], "Save", function (v) {
      save(); Object.assign(D.people[p], { full: v.full, name: v.name, email: v.email, mobile: v.mobile, opens: x.role === "freelancer" ? "" : v.opens }); closeDlg(); renderAll(); toast("Profile saved.");
    });
}
function renderAll() {
  crumbs(); renderMenu(); renderJobs(); if (state.view === "job") renderJob(); renderBoard(); renderMine(); renderSuppliers();
  var u = document.getElementById("undoTop"), top = undoStack[undoStack.length - 1]; u.disabled = !top || top.who !== state.who; u.title = top && top.who !== state.who ? "The last change was " + P(top.who) + "'s. Undo takes back only your own." : "Take back your last change";
}

/* ---------- dialogs and forms ---------- */
var dlg = document.getElementById("dlg");
var formSave = null, formExtra = [], itemDraft = null;
function head(title, sub, attrs) { return '<div class="dlg-head"' + (attrs ? " " + attrs : "") + '><div><div class="dlg-title">' + title + "</div>" + (sub ? '<div class="small">' + sub + "</div>" : "") + '</div><button class="x" type="button" data-close="1" aria-label="Close"><i class=i-x></i></button></div>'; }
function openDlg(html) { lostDraft = null; lostForm = null; lostKeep = null; formSave = null; formExtra = []; itemDraft = null; swapState = null; dlg.classList.remove("w1-xl"); dlg.classList.toggle("wide", html.indexOf('data-wide="1"') >= 0); document.getElementById("dlgBody").innerHTML = html; if (!dlg.open) { if (dlg.showModal) { dlg.showModal(); dlg.focus(); } else dlg.setAttribute("open", ""); } }
var lostDraft = null;
/* fix run A: a half-typed supplier, quote or signed paper closed by a click outside is kept and offered back, as the item and job forms do */
var lostKeep = null, KEEP = {
  sup: { sel: "[data-supform]", w: "supplier", get: function () { return supDraft; }, read: function () { readSupDraft(); }, isNew: function (d) { return d.id === "new"; }, has: function (d) { return !!D.suppliers[d.id]; }, show: function (d) { supDraft = d; renderSupDlg(); },
    key: function (d) { return [Object.assign({}, d.s, { contacts: d.s.contacts.filter(function (c) { return c.name || c.role || c.email || c.phone; }) }), d.merge || ""]; } },
  quote: { sel: "[data-quoteform]", w: "quote", get: function () { return quoteDraft; }, read: function () { readQuoteDraft(); }, isNew: function (d) { return d.id === "new"; }, has: function (d) { return !!quoteRec(d.id); }, show: function (d) { quoteDraft = d; renderQuoteDlg(); },
    key: function (d) { return Object.assign({}, d.q, { pasted: d.paste ? (d.pasteTxt || "").trim() : "", later: !!d.later, lines: d.q.lines.filter(function (l) { return l.d || l.price !== null || l.qty !== null || l.min !== null || l.minNote; }) }); } },
  sig: { sel: "[data-sigform]", w: "signed paper", get: function () { return sigDraft; }, read: function () { readSigned(); }, isNew: function (d) { return d.isNew; }, has: function (d) { return !!paperOf(state.job, d.id); }, show: function (d) { sigDraft = d; renderSigned(); },
    key: function (d) { return [d.kind, d.no, d.what, d.date, d.file, d.paste, d.covers, d.lines.filter(function (x) { return x.d || x.price !== "" || x.qty !== "" || x.item; })]; } } };
function keepSnap(k) { var F = KEEP[k], d = F.get(); if (!d || !dlg.querySelector(F.sel)) return; F.read(); d.snap = JSON.stringify(F.key(d)); }
function keepTyped() {
  var k = Object.keys(KEEP).filter(function (x) { return !!dlg.querySelector(KEEP[x].sel); })[0], F = KEEP[k], d = F && F.get(); if (!d || d.snap === undefined) return null;
  F.read(); return JSON.stringify(F.key(d)) === d.snap ? null : { k: k, d: d, job: state.job, back: dlg.querySelector("[data-back]") ? w1Back : null };
}
function keepOffer(a) {
  var F = KEEP[a.k], say = (F.isNew(a.d) ? "Your new " + F.w + " was" : "Your changes to the " + F.w + " were") + " not saved."; lostKeep = a;
  /* closing it went back to another pop-up: the offer sits there, because a message under a pop-up cannot be clicked */
  if (dlg.open) document.getElementById("dlgBody").insertAdjacentHTML("afterbegin", '<div class="w1-ask fa-lost" role="alert"><span>' + say + '</span><button class="btn btn-sm" type="button" data-keepback="1">Restore what I typed</button></div>'); else toast(say, true, true);
}
function keepBack() {
  var a = lostKeep, F = KEEP[a.k]; lostKeep = null; document.getElementById("toast").classList.remove("show");
  if (a.k === "sig" && !canMoney()) { toast(NO_PAPER, true); return; }
  if (a.k === "sig" && J(a.job) && (state.view !== "job" || state.job !== a.job)) go("job", { job: a.job, tab: "quotes" });
  if (!F.isNew(a.d) && !F.has(a.d)) { toast("That " + F.w + " is no longer on file, so the changes cannot come back.", true); return; }
  if (dlg.querySelector(KEEP.quote.sel)) readQuoteDraft();
  F.show(a.d); if (a.back) backTo(a.back);
}
/* end of fix run A */
function closeDlg(outside) {
  if (rulesGuard("close") || cardGuard()) return;
  var typed = outside && dlg.open ? keepTyped() : null; lostKeep = null;
  var bk = w1Back; w1Back = null; if (bk && dlg.open && dlg.querySelector("[data-back]")) { bk(); if (typed) keepOffer(typed); return; }
  var keep = null;
  if (outside && itemDraft && itemDraft.snap !== undefined && dlg.querySelector("[data-ipanel]")) { try { if (draftDirty()) { readDraft(); keep = JSON.parse(JSON.stringify(itemDraft)); } } catch (e) { keep = null; } }
  var keepJ = null; if (outside && jobDraft && dlg.querySelector("[data-jobform]")) { readJobDraft(); if (JSON.stringify([jobDraft.v, jobDraft.dates]) !== jobDraft.snap) keepJ = jobDraft; }
  exPick = null;
  formSave = null; itemDraft = null; if (dlg.open) { if (dlg.close) dlg.close(); else dlg.removeAttribute("open"); }
  if (typed) keepOffer(typed);
  if (keepJ) { lostForm = keepJ; toast(keepJ.isNew ? "Your new job was not saved." : "Your changes to the job were not saved.", true, true); }
  if (keep) { lostDraft = keep; var l = keep.id === "new" ? null : itemById(keep.id); toast("Your changes to " + (l ? sn(l) : "the new item") + " were not saved.", true, true); }
}
function bringBackDraft() { if (!lostDraft) return; var d = lostDraft; lostDraft = null; document.getElementById("toast").classList.remove("show"); itemDraft = d; renderItemDlg({ tab: d.tab }); itemDraft.snap = d.snap; }
function peopleOpts(sel, blank) { return (blank ? '<option value="">nobody</option>' : "") + peopleList(sel).map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === sel ? " selected" : "") + ">" + esc(o[1]) + "</option>"; }).join(""); }
/* a file picked in a form: LIVE uploads it and gives the place it is kept */
function fileName(el) { return LIVE.fileName(el); }
/* field: {k,label,type,value,options:[[v,t]],req,hint,ph,spock,ro} */
function fieldHtml(f, pre) {
  var id = (pre || "f_") + f.k, v = f.value === undefined || f.value === null ? "" : f.value, inp, cls = f.cls ? " " + f.cls : "", hint = f.hint ? '<span class="hint">' + esc(f.hint) + "</span>" : "";
  if (f.type === "out") return '<div class="field f-out' + cls + '"><label>' + esc(f.label) + '</label><div class="outv" id="o_' + f.k + '">' + v + "</div></div>";
  if (f.type === "select") inp = '<select class="inp" id="' + id + '"' + (f.ro ? " disabled" : "") + ">" + f.options.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(v) ? " selected" : "") + ">" + esc(o[1]) + "</option>"; }).join("") + "</select>";
  else if (f.type === "textarea") inp = '<textarea class="inp" id="' + id + '"' + (f.ph ? ' placeholder="' + esc(f.ph) + '"' : "") + ">" + esc(v) + "</textarea>";
  else if (f.type === "checkbox") return '<div class="field f-tick' + cls + '"><label><input type="checkbox" id="' + id + '"' + (v ? " checked" : "") + "> <span>" + esc(f.label) + "</span></label>" + hint + "</div>";
  else if (f.type === "checks") return '<div class="field f-ticks"><span class="f-lab">' + esc(f.label) + "</span>" + (f.options.length ? f.options.map(function (o, oi) { return '<label><input type="checkbox" id="' + id + "_" + oi + '"' + (o[2] ? " checked" : "") + "> <span>" + esc(o[1]) + (o[3] ? '<span class="w3-c">: </span></span><b>' + esc(o[3]) + "</b>" : "</span>") + "</label>"; }).join("") : '<span class="hint">None.</span>') + hint + "</div>";
  else if (f.type === "file") inp = '<input class="inp" id="' + id + '" type="file">';
  else inp = '<input class="inp" id="' + id + '" type="' + (f.type || "text") + '" value="' + esc(v) + '"' + (f.ph ? ' placeholder="' + esc(f.ph) + '"' : "") + (f.ro ? " readonly" : "") + ">";
  return '<div class="field' + cls + '"><label for="' + id + '">' + esc(f.label) + (f.req ? ' <span class="f-req">*</span>' : "") + "</label>" + inp + hint + "</div>";
}
function readField(f, pre) {
  if (f.type === "checks") return f.options.filter(function (o, oi) { var el = document.getElementById((pre || "f_") + f.k + "_" + oi); return el && el.checked; }).map(function (o) { return o[0]; });
  var el = document.getElementById((pre || "f_") + f.k); if (!el) return undefined;
  return f.type === "checkbox" ? el.checked : f.type === "file" ? fileName(el) : el.value.trim();
}
/* extra: [[label, handler]] buttons at the left of the form foot, such as Delete */
function formDlg(title, intro, fields, saveLabel, onSave, extra) {
  var body = "", more = [], i0 = 0;
  while (i0 < fields.length) {
    var f0 = fields[i0];
    if (f0.more) { more.push(f0); i0++; continue; }
    if (f0.grp) { var grp = []; while (i0 < fields.length && fields[i0].grp === f0.grp && !fields[i0].more) grp.push(fields[i0++]); body += '<div class="' + (f0.box ? "f-sum" : "g" + (f0.flow ? " f-flow" : "")) + '" style="--c:' + grp.length + '">' + grp.map(function (x) { return fieldHtml(x); }).join("") + "</div>"; continue; }
    body += fieldHtml(f0); i0++;
  }
  if (more.length) body += '<div class="more"><button class="crumb" type="button" data-more="1" aria-expanded="false"><i class=i-right></i>More: ' + esc(more.filter(function (x) { return x.short !== ""; }).map(function (x) { return x.short || x.label; }).join(", ")) + '</button><div class="form" data-morebox="1" hidden>' + more.map(function (x) { return fieldHtml(x); }).join("") + "</div></div>";
  openDlg(head(title, intro, 'data-formdlg="' + (fields.length < 5 && !fields.some(function (x) { return x.grp; }) ? "s" : "m") + '"') + '<div class="form">' + body + '<div class="err" id="formErr" role="alert"></div><div class="form-foot sticky-foot">' + (extra || []).map(function (x, xi) { return '<button class="btn btn-danger" type="button" data-fextra="' + xi + '">' + esc(x[0]) + "</button>"; }).join("") + '<button class="btn" type="button" data-close="1">Cancel</button><button class="btn btn-primary" type="button" data-formsave="1">' + esc(saveLabel) + "</button></div></div>");
  formExtra = (extra || []).map(function (x) { return x[1]; });
  formSave = function () {
    var v = {}, miss = [];
    fields.forEach(function (f) { if (f.type === "out") return; v[f.k] = readField(f); var el = document.getElementById("f_" + f.k); if (el) el.classList.toggle("edit-miss", !!f.req && !v[f.k]); if (f.req && !v[f.k]) miss.push(f.label); });
    if (miss.length) { document.getElementById("formErr").textContent = "Fill in: " + miss.join(", ") + "."; return; }
    var err = onSave(v);
    if (err && document.getElementById("formErr")) document.getElementById("formErr").textContent = err;
  };
  var first = dlg.querySelector(".inp:not([readonly])"); if (first && first.focus) first.focus();
}
function err(msg) { var e = document.getElementById("formErr"); if (e) { e.textContent = msg; if (msg && e.scrollIntoView) e.scrollIntoView({ block: "center" }); } }
function needNum(v, k, label, neg) { var n = num(v[k]); return n === null ? label + " must be a number, such as 1200.50." : n < 0 && !neg ? label + " cannot be below 0." : null; }
/* each step can belong to one item and one action, so a shared card ticks the right step, and undoing the action unticks it.
   A step is linked only by a person or by the item's own routines, never by its wording. */
var STEP_TEXT = { yes: "Client says yes in writing", book: "Book in writing", quote: "Get quotes" }, ITEM_TEXT = { quote: ["Get quotes", "Check the quote and the cost"], price: ["Set the client price"] };
function tickOrAdd(c, re, text, itemId, act) {
  if (!c) return; var l = itemById(itemId);
  var s = c.steps.filter(function (x) { return x.item === itemId && x.act === act; })[0] || (l && kindTakes(c, l, act));
  /* a quote came in on a card with the steps of a kind: only the step that gets quotes is ticked. A kind without one: nothing */
  if (!s && act === "quote" && guided(c)) { var d = kindSteps(kindOf(c)).filter(function (x) { return x.does === act; })[0]; if (!d) return; s = c.steps.filter(function (x) { return x.k === d.id && !x.item && !stepOff(x); })[0]; if (s) { s.item = itemId; s.act = act; } }
  if (s) { if (!s.done) { s.orig = s.orig || s.t; s.t = s.orig + " (" + text + ")"; s.done = true; stampStep(s); clog(c, "Step ticked: " + s.orig); } }
  else c.steps.push({ t: (STEP_TEXT[act] || text) + (l ? ", " + l.n : "") + " (" + text + ")", orig: (STEP_TEXT[act] || text) + (l ? ", " + l.n : ""), done: true, who: state.who, due: TODAY(), item: itemId, act: act, doneAt: TODAY(), doneBy: state.who });
}
function untick(l, act) { D.cards.forEach(function (c) { c.steps.forEach(function (s) { if (s.item === l.id && s.act === act && s.done) { s.done = false; stampStep(s); if (s.orig) s.t = s.orig; clog(c, "Step unticked: " + s.t); } }); }); }
/* one routine for every way an item moves, so cards, steps and history always follow */
function markYes(l, how, date, file) {
  var q = picked(l), p = linePrice(l);
  l.price = p; l.priceAuto = false; l.st = "confirmed"; l.yes = { how: how, date: date, file: file || "" };
  l.approved = { price: canMoney() ? p : null, q: q ? q.id : "", sup: q ? supName(q) : "", w: q ? (qMain(q) || {}).w || "" : "", date: date };
  hist(l, "Client said yes" + (q ? " to " + supName(q) : "") + (canMoney() ? " at " + cp(p, l.job) : "") + ": " + how);
  var c = l.card && cardById(l.card);
  if (c && c.list !== ARCH) { tickOrAdd(c, /yes/i, "Client said yes: " + how, l.id, "yes"); cardTo(c, LR("do"), "client said yes"); }
  /* a yes to a line that takes a signed line off drops that signed line. A yes to a line "instead of" another drops the other */
  takeOff(l);
  syncStatus(l); return c;
}
function markBooked(l, date, terms, file, exc) {
  var q = picked(l), sn = q ? supName(q) : "the typed cost";
  l.booked = { date: date, terms: terms || "", file: file || "", exception: exc || "" };
  hist(l, "Booked with " + sn + (terms ? ": " + terms : "") + (exc ? " (before the deposit cleared: " + exc + ")" : ""));
  var c = l.card && cardById(l.card); if (c && c.list !== ARCH) tickOrAdd(c, /book|order/i, "Booked with " + sn + ", " + dShort(date), l.id, "book");
  syncStatus(l);
}
function unBook(l) { l.booked = null; untick(l, "book"); syncStatus(l); }
function unYes(l) { var a = l.yes && l.yes.after; if (l.basis === "markup" && !hasOpts(l) && !isPct(l) && isLocked(l)) l.priceAuto = true; /* the mark-up counts again, as before the yes */ l.st = "quoted"; l.yes = null; l.booked = null; l.approved = null; untick(l, "yes"); untick(l, "book"); putBack(l, a); }
/* several lines may stand in for 1 line: only 1 of them counts. The one that has the yes now, or null */
function rivalOf(l) { return l.ck === "instead" && l.of ? jl(l.job).filter(function (x) { return x !== l && x.ck === "instead" && x.of === l.of && holds(x); })[0] || null : null; }
function rivalHeld(l) { var x = rivalOf(l); return !x || !(inPaper(x) || papOf(x) || x.booked || invs(x).length) ? "" : '"' + x.n + '" has the client\'s yes already and is ' + (inPaper(x) ? "on signed paper " + (papOf(x) || { no: x.vo }).no + ". It counts until the client agrees to take it off." : papOf(x) ? "on signed paper " + papOf(x).no + ". Drop it there first." : "booked or invoiced. Undo that first."); }
function rivalSay(l) { var x = rivalOf(l); return x ? " " + sn(x) + " goes back to waiting: only 1 of them counts." : ""; }
/* the yes of the first one is kept behind the new yes, so undo brings it back. after: the yeses before this one, the last one first */
function rivalBack(l) {
  var x = rivalOf(l); if (!l.yes || !x) return; var y = x.yes || {};
  l.yes.after = [{ id: x.id, how: y.how || "", date: y.date || "" }].concat((y.after || []).filter(function (z) { return z.id !== l.id; })); if (y.file) x.yesFile = y.file;
  x.st = "quoted"; x.yes = null; x.approved = null; untick(x, "yes"); syncStatus(x); hist(x, "Back to waiting: the client said yes to \"" + l.n + "\" since");
}
/* the price of a line that waits again was changed: the yes from before was for another price, so undo does not bring it back */
function yesFacts(l) { return JSON.stringify([linePrice(l), !!l.direct]); }
function choiceMoved(l, was) { if (l.ck !== "instead" || isYes(l) || yesFacts(l) === was) return; delete l.yesFile; jl(l.job).forEach(function (x) { if (x.ck === "instead" && x.of === l.of && x.yes && x.yes.after) { x.yes.after = x.yes.after.filter(function (y) { return y.id !== l.id; }); if (!x.yes.after.length) delete x.yes.after; } }); }
/* fix run A: a signed line and the change line that takes it off move together */
function takerOf(id, skip, yesOnly) { return D.items.filter(function (x) { return x.of === id && x !== skip && takesOff(x) && (holds(x) || (!yesOnly && x.st === "quoted")); })[0] || null; }
function takerSay(id, skip) { var x = takerOf(id, skip), o = itemById(id); return x ? '"' + (o ? o.n : "That line") + '" already has a change line that takes it off: "' + x.n + '", ' + (holds(x) ? "client said yes" : "waiting for the client's yes") + ". A signed line comes off once." + (holds(x) ? "" : " To start again, drop that change line first.") : ""; }
/* the change line no longer counts: the signed line it took off comes back. A line a person had dropped before the yes stays dropped. */
function putBack(l, after) {
  if (holds(l)) return; var tg = clearsOff(l) && l.of ? itemById(l.of) : null; if (!tg || tg.removedBy !== l.id) return; after = after || (l.yes && l.yes.after) || []; if (l.yes) delete l.yes.after;
  /* the choice before this one counts again, when it still waits */
  for (var i = 0; i < after.length; i++) { var x = itemById(after[i].id); if (!x || x.st !== "quoted" || x.ck !== "instead" || x.of !== l.of) continue; var yf = x.yesFile; markYes(x, after[i].how, after[i].date, yf || ""); if (yf) delete x.yesFile; if (after.length > i + 1) x.yes.after = after.slice(i + 1); return; }
  var y = jl(l.job).filter(function (x) { return x !== l && x.of === tg.id && clearsOff(x) && holds(x); })[0]; if (y) { tg.removedBy = y.id; if (wasOff(tg)) tg.why = offWords(y); return; }   /* another change keeps it off */
  tg.removedBy = ""; if (tg.st === "dropped" && wasOff(tg)) { restoreItem(tg); hist(tg, "The change that took it off no longer counts: " + l.n); }
  if (clearsOff(tg) && holds(tg)) takeOff(tg);
}
/* a line that came off a paper may not count any more: what it had taken off comes back */
function settleOff(job) { jl(job).forEach(function (l) { if (clearsOff(l) && l.st === "dropped") putBack(l); }); }
function takeOff(l) { var tg = clearsOff(l) && l.of ? itemById(l.of) : null; if (!tg) return; rivalBack(l); if (tg.st !== "dropped") dropItem(tg, offWords(l)); else if (wasOff(tg)) tg.why = offWords(l); tg.removedBy = l.id; if (clearsOff(tg)) putBack(tg); }
/* what comes back when this line no longer counts, in words */
function backSay(l) { var a = (l.yes && l.yes.after || []).map(function (y) { return itemById(y.id); }).filter(function (x) { return x && x.st === "quoted" && x.ck === "instead" && x.of === l.of; })[0]; return clearsOff(l) && takesBack(l) ? " " + sn(a || itemById(l.of)) + (a ? " counts again." : " comes back with its price.") : ""; }
function offSay(l) { var tg = takesOff(l) && l.of ? itemById(l.of) : null; return tg ? backSay(tg) : ""; }
function takesBack(l) { var tg = itemById(l.of); return !!tg && tg.removedBy === l.id && tg.st === "dropped" && wasOff(tg); }
/* why a dropped line cannot be brought back, or "" */
function noRestore(l) {
  if (takesOff(l) && l.of && takerSay(l.of, l)) return takerSay(l.of, l);
  var y = D.items.filter(function (z) { return z.ck === "instead" && z.of === l.id && holds(z); })[0]; if (y) return 'The client chose "' + y.n + '" instead. ' + (inPaper(y) ? "Take that off its signed paper first" : "Undo that yes first") + ", and this line comes back with it.";
  var o = insteadOf(l); if (o && isYes(l) === false && l.prevSt && l.prevSt !== "quoted" && isYes(o)) return 'The client said yes to "' + o.n + '" since. Undo that yes first.';
  if (l.prevSt && l.prevSt !== "quoted" && rivalHeld(l)) return rivalHeld(l);
  var x = takerOf(l.id, null, true); return x ? 'The client agreed to take this line off, in the change line "' + x.n + '". ' + (inPaper(x) ? "Take that change off its signed paper first" : "Undo the client\'s yes on that change first") + ", and this line comes back with it." : "";
}
/* end of fix run A */
function dropItem(l, why) {
  l.prevSt = l.st; l.st = "dropped"; l.why = why; hist(l, "Dropped: " + why);
  var c = l.card && cardById(l.card);
  var shared = c && D.items.some(function (x) { return x !== l && x.card === c.id && x.st !== "dropped" && x.st !== "paid"; });
  if (c && !isDone(c) && c.list !== ARCH) { if (shared) c.steps.push({ t: l.n + " dropped: " + why, done: true, who: state.who, due: TODAY() }); else { l.closedCard = c.list; c.steps.push({ t: "Dropped: " + why, done: true, who: state.who, due: TODAY() }); cardTo(c, DONE, "its item was dropped"); } }
  return shared;
}
function restoreItem(l) {
  var back = l.prevSt && l.prevSt !== "dropped" ? l.prevSt : (l.g === "signed" || l.approved ? "confirmed" : "quoted");
  if (back === "quoted" && (l.g === "signed" || l.approved)) back = "confirmed";
  l.st = back; syncStatus(l); hist(l, "Brought back");
  var c = l.card && cardById(l.card); if (c && l.closedCard && isDone(c)) cardTo(c, l.closedCard, "its item was brought back"); l.closedCard = "";
}
function makeCard(o) {
  var c = { id: nid("n"), job: o.job === undefined ? state.job : o.job, list: o.list, title: o.title, owner: o.owner || state.who, due: o.due || "", asked: o.asked || "", desc: o.desc || "", steps: o.steps || [], members: [], files: [], starter: !!o.starter, prev: "", comments: [], log: [], given: {}, done: null, warn: o.warn || "" };
  giveCard(c, c.owner); c.steps.forEach(giveStep); var kr = o.asIs ? null : kindRec(kindOf(c)); if (kr && !kr.off) kindIn(c, kr.n); /* a kind that is switched off brings nothing */ clog(c, "Card added to " + c.list); if (c.list === DONE) c.done = { at: TODAY(), by: state.who, from: LR("do") };
  D.cards.push(c); return c;
}
/* the starter steps of an item's task: the day counts sit in the job standard in the data */
function itemSteps(l, owner, lead, withPrice) {
  var sd = D.template.stepDays;
  var st = [{ t: liveQuotes(l).length ? "Check the quote and the cost" : "Get quotes", done: false, who: owner, due: addDays(TODAY(), sd.quote), item: l.id, act: "quote" }];
  if (withPrice) st.push({ t: "Set the client price", done: false, who: lead, due: addDays(TODAY(), sd.price), item: l.id, act: "price" });
  if (!isYes(l)) st.push({ t: "Client says yes in writing", done: false, who: lead, due: addDays(TODAY(), sd.yes), item: l.id, act: "yes" });
  if (!l.booked && !noSup(l)) st.push({ t: "Book in writing", done: false, who: owner, due: addDays(TODAY(), isYes(l) ? sd.book : sd.bookBeforeYes), item: l.id, act: "book" });
  return st;
}
function makeCardsFor(ids) {
  ids.forEach(function (id) {
    var l = itemById(id); if (!l) return; var lead = J(l.job).lead;
    var c = makeCard({ job: l.job, list: LR("do"), title: autoKind("item") + ": " + l.n + " | " + dShort(l.needBy || jS(J(l.job))), due: l.needBy || jS(J(l.job)), owner: lead, asked: l.yes ? l.yes.how : "From the quotes table", starter: true, steps: itemSteps(l, lead, lead, false) });
    l.card = c.id; hist(l, "Card made on the Ops board");
  });
}
/* fix run A: a correction on a locked line corrects its line on the signed paper too, so the tile, the foot, the section and the paper read the same */
var NO_PAPER = "Signed papers hold client prices. They open only for people who see client prices.";
function factsMoved(l, v) { return (v.times === "" ? null : num(v.times)) !== (typeof l.times === "number" ? l.times : null) || !!v.pp !== !!l.pp || (v.qunit || "") !== (l.unit || ""); }
function paperLinesOf(l) { var out = []; CM(l.job).signed.forEach(function (p) { if (!isVO(p)) (p.lines || []).forEach(function (x) { if (x.item === l.id && x.kind !== "prov") out.push({ p: p, x: x }); }); }); return out; }
/* the unit price that gives this total: to the cent when it can, with more decimals when it must */
function unitFor(o, total) { var one = Object.assign({}, o, { price: 1 }), m = (typeof o.qty === "number" ? o.qty : 1) * (typeof o.times === "number" ? o.times : 1) * (1 + (o.pp ? (typeof o.svc === "number" ? o.svc : D.settings.svcRate) : 0) / 100), u = m ? total / m : total; for (var dp = 2; dp <= 6; dp += 2) { var y = +u.toFixed(dp); if (plTotal(Object.assign(one, { price: y })) === total) return y; } return u; }
/* a line that takes another off follows it until it is signed itself: its sum, its number, and who pays. was: the sum before. A credit a person typed at another sum stays. anew: the line is on a new paper */
function offMoves(l, was, anew) {
  var p = linePrice(l); jl(l.job).forEach(function (c) {
    if (c.of !== l.id || !takesOff(c) || inPaper(c)) return;
    if (typeof p === "number" && (anew || (typeof was === "number" && c.price === (was ? -was : 0)))) { c.price = p ? -p : 0; if (c.approved) c.approved.price = c.price; c.qn = typeof l.qn === "number" ? -l.qn : null; c.unit = c.qn === null ? "" : l.unit || ""; c.times = l.times; c.qty = qtyText(c); }
    if (!!c.direct !== !!l.direct) c.direct = !!l.direct;
  });
}
/* a line that leaves its paper while the change that took it off is signed on another one: that paper goes first */
function offHeld(job, ls, no) { var x = jl(job).filter(function (c) { return takesOff(c) && inPaper(c) && c.vo !== no && ls.some(function (l) { return l && l.id === c.of; }); })[0]; return x ? '"' + x.n + '" on ' + x.vo + " takes off a line of this paper. Take it off that paper first." : ""; }
/* a price that reaches the full price is no waiver and no discount any more */
function fullGone(l) { var p = linePrice(l); if (typeof l.full === "number" && typeof p === "number" && !(l.full > p)) { l.full = null; hist(l, "No full price is shown any more"); } }
/* a corrected price is a fixed price: it follows no cost, no mark-up and no other line any more */
function fixedNow(l) {
  if (l.follow) hist(l, "No longer follows cost: the corrected price is a fixed price"); if (isPct(l)) { l.pct = null; l.pctOf = []; hist(l, "No longer a percentage of other lines: the corrected price is a fixed price"); }
  if (l.follow || l.basis === "markup") { l.follow = false; l.markup = null; l.basis = "price"; }
}
function fixPaperLine(l, on) {
  var p = linePrice(l), said = "", f = { qty: typeof l.qn === "number" ? l.qn : null, times: typeof l.times === "number" ? l.times : null, unit: l.unit || "", pp: !!l.pp, svc: l.pp ? svcOf(l) : null };
  if (p === null || p === undefined) return "";
  var up = unitFor(f, p); if (typeof l.unitPrice === "number" || on.length) l.unitPrice = f.qty === null ? null : up;
  on.forEach(function (o) {
    var was = cp(o.x.amt || 0, l.job); Object.assign(o.x, f, { price: up, amt: p });
    o.p.amt = r2(sum(o.p.lines, function (x) { return x.kind === "opt" ? 0 : x.amt || 0; }));
    hist(l, "Its line on " + o.p.no + " was corrected too", was, cp(p, l.job)); said = o.p.no;
  });
  return said;
}
/* end of fix run A */
/* ---------- the item pop-up: 3 tabs (the item, its quotes, its invoices and payments) ---------- */
function supNames() { return Object.keys(D.suppliers).map(function (k) { return D.suppliers[k].name; }).sort(); }
var ISTEPS = [["quoted", "Waiting for yes"], ["confirmed", "Client said yes"], ["booked", "Booked"], ["invoiced", "Invoiced"], ["paid", "Paid"]];
/* the job's long name without the short name in front, for use beside its tag */
function jobTitle(k) { var j = J(k), n = String(j.name || ""), p = j.short + ":"; return n.toLowerCase().indexOf(p.toLowerCase()) === 0 ? n.slice(p.length).trim() : n; }
/* 2 letters for a company, on a colour that stays the same for that name */
var MONO = ["#2a78d6", "#8a5cd6", "#1f7a5a", "#b0611a", "#a4487e", "#2a7f8f", "#7a6a2a", "#b3443f"];
function mono(n) { var w = String(n || "?").replace(/[^A-Za-z0-9 ]/g, "").trim().split(/\s+/), h = 0; String(n).split("").forEach(function (c) { h = (h * 31 + c.charCodeAt(0)) % 997; }); return '<span class="mono" aria-hidden="true" style="--jc:' + MONO[h % 8] + '">' + esc(((w[0] || "?").charAt(0) + (w.length > 1 ? w[1].charAt(0) : (w[0] || "").charAt(1))).toUpperCase()) + "</span>"; }
function cap(s) { s = String(s || ""); return s.charAt(0).toUpperCase() + s.slice(1); }
/* the tag that says which paper an item is on; a person changes it by clicking it */
function stripHtml(l) {
  if (l.st === "dropped") return '<div class="istrip-note small">Dropped: ' + esc(l.why) + '. Use "Bring back" at the bottom.</div>';
  var i = ISTEPS.map(function (s) { return s[0]; }).indexOf(l.st);
  return '<div class="istrip" role="group" aria-label="Where the item is">' + ISTEPS.map(function (s, j) { return '<button type="button" class="' + (j < i ? "done" : j === i ? "now" : "") + '" data-ststep="' + s[0] + '">' + (j < i ? "\u2713 " : "") + s[1] + "</button>"; }).join("") + "</div>";
}
function markText(x) { return x === null ? "" : String(x); }
/* Own staff or the mark-up rule changed in the form: the mark-up box follows only while it still holds the rule's own number */
function houseMove() {
  var d = itemDraft, l = d.id === "new" ? null : itemById(d.id), me = document.getElementById("f_markup"); if (!me || isLocked(l)) return;
  var was = markText(houseMark(d.job, !l && d.v.own, d.v.mkRule)); readDraft(); var now = markText(houseMark(d.job, !l && d.v.own, d.v.mkRule));
  if (was !== now && (d.v.by === "markup" || me.value.trim() === "") && me.value.trim() === was) { me.value = now; liveCalc("markup"); } else liveCalc("");
}
/* a new line takes the rule of its category, and more of a line takes over what that line is: client pays direct, its mark-up rule. A rule or a mark-up the person chose stays */
function startKind(was) {
  var d = itemDraft, v = d.v, o = v.ck === "more" && v.of ? itemById(v.of) : null, mk = function () { return markText(houseMark(d.job, v.own, v.mkRule)); }, m0 = mk();
  if (o) { v.direct = !!o.direct; v.opt = !!o.opt && !isLocked(o); v.mkRule = o.mkRule || catRule(o.cat); d.took = true; }
  else { if (d.took) { v.direct = v.opt = d.took = false; v.mkRule = catRule(v.cat); } else if (v.mkRule === catRule(was)) v.mkRule = catRule(v.cat); }
  if (v.ck) v.opt = false;   /* optional is a choice before the yes: a change of an agreed line is never optional */
  if (v.by === "markup" && v.markup === m0) { v.markup = v.direct ? "" : mk(); if (v.direct) v.by = "price"; }
}
function initVals(l, job) {
  var p = l ? linePrice(l) : null, typed = !!l && l.ov !== null && l.ov !== undefined, lk = isLocked(l);
  return { n: l ? l.n : "", qn: l && typeof l.qn === "number" ? String(l.qn) : "", qunit: l ? l.unit || "" : "", cost: typed ? l.ov.toFixed(2) : "", costTyped: typed,
    markup: !l ? markText(houseMark(job, false, "")) : l.priceAuto && !lk && l.markup !== null && l.markup !== undefined ? String(l.markup) : "",
    unitPrice: l && l.basis === "unit" && typeof l.unitPrice === "number" ? unitBox(l.unitPrice) : "",
    price: p === null || p === undefined ? "" : p.toFixed(2), by: !l ? "markup" : lk ? "price" : l.priceAuto ? "markup" : l.basis === "unit" ? "unit" : "price",
    est: l ? !!l.est : false, recheck: l ? l.recheck || "" : "", needBy: l ? l.needBy || "" : jS(J(job)), orderBy: l ? l.orderBy || "" : "",
    proofSent: l ? l.proofSent || "" : "", proofOk: l ? l.proofOk || "" : "",
    own: l ? !!l.own : false, nc: l ? !!l.nc : false, from: l ? !!l.from : false, sec: l ? l.sec || "" : "", cat: l ? l.cat || "" : "", desc: l ? l.desc || "" : "", times: l && typeof l.times === "number" ? String(l.times) : "", tw: l ? l.tw || "" : "", pp: l ? !!l.pp : false, prov: l ? l.prov || "" : "", follow: l ? !!l.follow : false, mkRule: l ? l.mkRule || "" : "", how: isPct(l) ? "pct" : l && l.guestsOf ? "guest" : "one", pct: l && typeof l.pct === "number" ? String(l.pct) : "", pctOf: l ? (l.pctOf || []).slice() : [], guestsOf: l ? l.guestsOf || "job" : "job", instead: l && l.ck === "instead" ? l.of : "", opt: l ? !!l.opt : false, direct: l ? !!l.direct : false, full: l && typeof l.full === "number" ? l.full.toFixed(2) : "", ck: "", of: "", task: "",
    unlock: "", swapwhy: "", paper: "", kind: autoKind("item"), asked: "", owner: J(job).lead };
}
function itemDlg(id, opts) {
  if (id !== "new" && cnGo(id)) return;
  opts = opts || {};
  var l = id === "new" ? null : itemById(id), job = l ? l.job : state.job;
  itemDraft = { id: id, job: job, pick: l ? l.pick : "", tab: 0, showDel: false, fixing: false, openQ: {}, v: initVals(l, job),
    extras: (l ? l.extras || [] : []).map(function (x) { return { id: x.id, w: x.w, amt: x.amt, sup: x.sup || "", src: x.src || null }; }),
    opts: (l ? l.opts || [] : []).map(function (o) { return { id: o.id, label: o.label, price: o.price, cost: o.cost || "" }; }), optPick: l ? l.optPick || "" : "",
    quotes: (l ? l.costs : []).map(function (q) { var o = JSON.parse(JSON.stringify(q)); o.supName = supName(q); return o; }) };
  renderItemDlg(opts);
  itemDraft.snap = draftKey();
}
function draftKey() { var d = itemDraft; readDraft(); var v = Object.assign({}, d.v); delete v.by; return JSON.stringify([v, d.pick, d.extras, d.opts, d.optPick, d.quotes.map(function (q) { var o = Object.assign({}, q); delete o.open; return o; })]); }
function draftDirty() { return !!itemDraft && itemDraft.snap !== undefined && draftKey() !== itemDraft.snap; }
function supIdByName(n) { n = String(n || "").toLowerCase(); return Object.keys(D.suppliers).filter(function (k) { return D.suppliers[k].name.toLowerCase() === n; })[0] || ""; }
function draftPickSup(d) { var q = d.quotes.filter(function (x) { return x.id === d.pick && !x.deleted; })[0]; return q ? q.sup || "" : ""; }
/* a new supplier invoice starts at what is left of the picked supplier's quote, never the whole quote again (7) */
/* the cost the draft works out: the picked quote plus extra costs, or the supplier invoices once they reach the quote */
function draftQuoteCost(d, l, q) { return q ? clCost(q) : null; }
function draftWorked(d, l) {
  var q = d.quotes.filter(function (x) { return x.id === d.pick && !x.deleted; })[0];
  var qc = draftQuoteCost(d, l, q), ex = r2(sum(d.extras, function (x) { return typeof x.amt === "number" ? x.amt : 0; }));
  var quoted = qc === null ? null : r2(qc + ex);
  var pt = costPartsOf(quoted, d.extras, draftPickSup(d), l ? shares(l, q) : []);
  var sup = q ? q.supName || supName(q) : "";
  return { c: pt.total, cur: pt.cur, old: pt.old, oldN: pt.oldN, from: pt.from, n: pt.n, last: pt.last, quoted: quoted, sup: sup, ex: ex, q: q };
}
function FI(k, label, val, o) {
  o = o || {};
  return '<div class="field' + (o.cls ? " " + o.cls : "") + '"' + (o.box ? ' id="' + o.box + '"' : "") + (o.hide ? " hidden" : "") + '><label for="f_' + k + '">' + label + '</label><input class="inp" id="f_' + k + '" type="' + (o.type || "text") + '" value="' + esc(val === null || val === undefined ? "" : val) + '"' + (o.ph ? ' placeholder="' + esc(o.ph) + '"' : "") + (o.ro ? " readonly" : "") + (o.attrs || "") + "></div>";
}
function FS(k, label, val, options, o) {
  o = o || {};
  return '<div class="field' + (o.cls ? " " + o.cls : "") + '"><label for="f_' + k + '">' + label + '</label><select class="inp" id="f_' + k + '">' + options.map(function (x) { return '<option value="' + esc(x[0]) + '"' + (String(x[0]) === String(val) ? " selected" : "") + ">" + esc(x[1]) + "</option>"; }).join("") + "</select></div>";
}
function stampText(s) { return s ? dtShort(s) : ""; }
function tickField(k, label, on, stamp) {
  return '<div class="field tickf tickp"><label class="tick"><input type="checkbox" id="f_' + k + 'T" data-stamp="' + k + '"' + (on ? " checked" : "") + "> " + label + "</label>" +
    '<input type="hidden" id="f_' + k + '" value="' + esc(stamp) + '"><button class="stamp" type="button" data-stampedit="' + k + '" id="s_' + k + '"' + (on ? "" : " hidden") + '>' + esc(stampText(stamp)) + '</button><input class="inp" type="datetime-local" id="f_' + k + 'At" aria-label="' + label + ': date and time" hidden value="' + esc(stamp && stamp.length > 10 ? stamp.slice(0, 16) : stamp ? stamp + "T09:00" : "") + '"></div>';
}
/* the summary beside the form: price, cost, margin, where it is, the next step, the task */
var NEXT_WORD = { quoted: ["confirmed", "Client said yes"], confirmed: ["booked", "Mark booked"], booked: ["invoiced", "Add the supplier invoice"], invoiced: ["paid", "Record the payment"] };
/* one supplier price on the item: a copy of a quote line. The supplier and the source are read only; the numbers can be changed here. */
function srcHtml(q) {
  if (!q.src) return "<i class=i-edit></i><span>Typed by hand" + (q.origin ? ": " + esc(q.origin) : "") + "</span>";
  var qt = quoteRec(q.src.q); if (!qt) return "<i class=i-file></i><span>Its quote is no longer on file</span>";
  var ln = qt.lines.filter(function (x) { return x.id === q.src.l; })[0];
  return '<i class=i-file></i><button class="crumb small" type="button" data-openquote="' + qt.id + '" title="Open ' + esc(qName(qt)) + '">' + esc(QKINDS[qt.kind] || "Quote") + (qt.date ? ", " + dShort(qt.date) + " " + qt.date.slice(0, 4) : "") + "</button>" + itip("Copied from " + (ln ? 'the line "' + esc(ln.d) + '"' : "the whole quote") + ". It keeps this source, and the quote on file never changes.");
}
function qRowHtml(qd, i, l, job, either) {
  var dis = qd.deleted ? " hidden" : "", pk = itemDraft.pick === qd.id, selc = itemDraft.selQ === qd.id ? " c7-sel" : " c7-hide";
  var radio = '<label class="tick"><input type="radio" name="qpick" value="' + qd.id + '"' + (pk ? " checked" : "") + "> Use this price</label>";
  var F = function (k, label, val, type, cls, ph) { return '<div class="field' + (cls ? " " + cls : "") + '"><label>' + label + '</label><input class="inp" data-qk="' + k + '" data-qid="' + qd.id + '" type="' + (type || "text") + '" value="' + esc(val === null || val === undefined ? "" : val) + '"' + (ph ? ' placeholder="' + esc(ph) + '"' : "") + "></div>"; };
  var TA = function (k, label, val, cls, ph) { var t = String(val || ""); return '<div class="field' + (cls ? " " + cls : "") + '"><label>' + label + '</label><textarea class="inp grow" rows="' + Math.max(1, Math.ceil(t.length / 60)) + '" data-qk="' + k + '" data-qid="' + qd.id + '"' + (ph ? ' placeholder="' + esc(ph) + '"' : "") + ">" + esc(t) + "</textarea></div>"; };
  var who = qd.supName || "this supplier", cc = clCost(qd), cur = qd.cur || HC();
  var mode = qd.prices === "with" ? "GST " + (qd.gstRate || 0) + "% taken out" : qd.prices === "pp" ? (qd.svc || 0) + "% service charge put on" : qd.prices === "unknown" ? "GST not stated on the quote" : "";
  var rest = '<div class="full small w1-src">' + srcHtml(qd) + "</div>" +
    TA("w", "What it covers", qd.w, "full") +
    F("qty", "How many", qd.qty, "text", "", l && typeof l.qn === "number" ? "Item needs " + l.qty : "") +
    F("times", "Times" , qd.times, "text", "", "days, nights") +
    '<div class="field"><label>Unit</label><select class="inp" data-qk="unit" data-qid="' + qd.id + '">' + [""].concat(optOn("units", qd.unit)).map(function (u) { return '<option value="' + esc(u) + '"' + (u === (qd.unit || "") ? " selected" : "") + ">" + esc(u || "no unit") + "</option>"; }).join("") + "</select></div>" +
    F("c", "Unit price (" + esc(cur) + ")", typeof qd.price === "number" ? qd.price : qd.price === null || qd.price === undefined ? "" : qd.price) +
    (isForeign(qd.cur) ? F("rate", "Exchange rate: " + esc(cur) + " 1 = " + esc(HC()), qd.rate) : "") +
    '<div class="field wide"><label>Our cost before GST (' + esc(HC()) + ')</label><div class="outv"><b data-qout="' + qd.id + '">' + (cc === null ? "missing" : money(cc)) + "</b>" + (mode ? ' <span class="small">' + mode + "</span>" : "") + "</div></div>" +
    F("valid", "Valid until", qd.valid, "date") + F("covers", "For the date", qd.covers, "date") +
    (qd.min ? '<div class="full small">Minimum order ' + esc(qd.min) + ".</div>" : "") +
    TA("note", "Notes", qd.note, "full", "Delivery, set-up, anything left out") +
    '<div class="field full"><label>File</label><input class="inp" type="file" data-qk="file" data-qid="' + qd.id + '" style="padding-top:5px">' + (qd.f ? '<span class="hint">Now: ' + esc(baseName(qd.f)) + "</span>" : "") + "</div>";
  return '<div class="qed' + (pk ? " is-picked" : "") + selc + '" data-qi="' + i + '"' + dis + ">" +
    '<div class="qed-head">' + mono(who) + "<b>" + esc(who) + "</b>" + radio + "</div>" +
    rest + '<div class="full c7-qfoot">' + (qd.f ? '<button class="btn btn-sm" type="button" data-openfile="' + esc(qd.f) + '" aria-label="Open ' + esc(who) + '\'s file"><i class=i-clip></i>Open file</button>' : "") + '<button class="btn btn-sm btn-danger" type="button" data-qdel="' + i + '" aria-label="Delete ' + esc(who) + '\'s price">Delete this price</button>' + "</div></div>";
}
function renderItemDlg(opts) {
  opts = opts || {};
  if (opts.q && itemDraft) itemDraft.openQ[opts.q] = true;
  if (opts.focus === "price" && itemDraft && itemDraft.id !== "new" && canMoney() && isLocked(itemById(itemDraft.id))) itemDraft.fixing = true;
  var d = itemDraft, l = d.id === "new" ? null : itemById(d.id), job = d.job, nm = l ? sn(l) : "this item";
  var f = opts.focus || "";
  if (opts.tab !== undefined) d.tab = opts.tab;
  else if (/^(c|valid|covers|qty|w|f|file|p|rate)$/.test(f) && opts.q) d.tab = 1;
  else if (f === "cost" && !d.quotes.some(function (q) { return !q.deleted; })) d.tab = 1;
  else if (f) d.tab = 0;
  if (opts.q) d.selQ = opts.q;
  if (!d.quotes.some(function (q) { return q.id === d.selQ && !q.deleted; })) { var lq = d.quotes.filter(function (q) { return !q.deleted; }); d.selQ = lq.some(function (q) { return q.id === d.pick; }) ? d.pick : lq.length ? lq[0].id : ""; }
  var liveQ = d.quotes.filter(function (q) { return !q.deleted; }), delQ = d.quotes.filter(function (q) { return q.deleted; }), liveV = l ? invs(l) : [];
  var tags = l ? '<div class="itags"><span class="badge badge-muted">' + esc(paperText(l)) + "</span>" + (l.g === "signed" && canMoney() ? ' <button class="crumb small" type="button" data-editsigned="' + l.paper + '">Open the signed quotation</button>' : "") + "</div>" : "";
  var html = '<div class="dlg-head"><div style="min-width:0"><div class="dlg-title">' + (l ? "Edit " + esc(l.n) : "Add an item") + "</div>" + (l ? tags : '<div class="small">It waits for the client\'s yes. ' + itip("A line of the signed quotation is added on the quotation itself, not here.") + '</div>') + '</div><button class="x" type="button" data-close="1" aria-label="Close"><i class=i-x></i></button></div>' +
    '<div class="tabs dlg-tabs" role="tablist">' + ["The item", '<span><span class="tx-l">Supplier p</span><span class="tx-s">P</span>rices</span> <span class="cnt">' + liveQ.length + "</span>", '<span>Invoices<span class="tx-l"> and payments</span></span> <span class="cnt">' + liveV.length + "</span>"].map(function (t, j) { return '<button class="tab' + (j === d.tab ? " is-active" : "") + '" type="button" role="tab" aria-selected="' + (j === d.tab) + '" data-itab="' + j + '">' + t + "</button>"; }).join("") + "</div>" +
    '<div class="form">' +
    '<div data-ipanel="0"' + (d.tab === 0 ? "" : " hidden") + ">" + tab1Html(l, d) + "</div>" +
    '<div data-ipanel="1"' + (d.tab === 1 ? "" : " hidden") + ">" + '<div class="small v9b-lead">Copies of supplier quotes. Changing one never changes the quote on file.</div>' +
      '<div class="c7-qsplit"><div class="c7-qlist" role="list">' + liveQ.slice().sort(function (a, b) { return (b.id === d.pick) - (a.id === d.pick) || (!!a.off - !!b.off); }).map(function (q) {
        var nmq = q.supName || supName(q), cq = clCost(q), on = q.id === d.selQ;
        return '<button class="c7-qr' + (on ? " on" : "") + '" type="button" role="listitem" data-qsel="' + q.id + '" aria-pressed="' + on + '"><span class="c7-qn">' + esc(nmq) + (q.w ? '<span class="small w1-qw">' + esc(q.w) + "</span>" : "") + '</span><span class="c7-qc">' + (cq === null ? "no cost" : money(cq)) + "</span>" + (q.id === d.pick ? '<span class="badge badge-good"><i class=i-check></i>In use</span>' : "") + "</button>";
      }).join("") + (liveQ.length ? "" : '<div class="v9b-none">No supplier price yet. Pick a line from the quotes on file, or add a new quote.</div>') +
      '<div class="c7-qadd"><button class="btn btn-sm" type="button" data-qadd="1" aria-label="Add another supplier for ' + esc(nm) + '">' + (liveQ.length ? "<i class=i-plus></i>Add another supplier" : "<i class=i-plus></i>Add a supplier") + "</button>" + (delQ.length ? '<button class="btn btn-sm" type="button" data-qshowdel="1">Deleted prices (' + delQ.length + ")</button>" : "") + '</div></div>' +
      '<div class="qeds c7-qform">' + d.quotes.map(function (q, i) { return qRowHtml(q, i, l, job, false); }).join("") + "</div></div>" +
      (d.showDel && delQ.length ? '<div class="sub-rows">' + d.quotes.map(function (q, i) { return q.deleted ? '<div class="sub-row"><span class="grow">' + esc(q.supName) + ": " + esc(q.w || "") + ' <span class="small">deleted ' + dShort(q.deleted.date) + " by " + esc(q.deleted.who) + '</span></span><button class="btn btn-sm" type="button" data-qrestore="' + i + '" aria-label="Restore ' + esc(q.supName) + '\'s price">Restore</button></div>' : ""; }).join("") + "</div>" : "") + "</div>" +
    '<div data-ipanel="2"' + (d.tab === 2 ? "" : " hidden") + '><div class="sub-rows">' + liveV.map(function (v) { return supInvRow(v, l); }).join("") + (liveV.length ? "" : '<div class="v9b-none">No supplier invoice yet. ' + itip("1 invoice can cover several items, and gets 1 Payment card in " + esc(LR("pay")) + ".") + "</div>") + "</div>" +
      '<div class="row-actions"><button class="btn btn-sm" type="button" data-iadd="1" aria-label="Add a supplier invoice for ' + esc(nm) + '"><i class=i-plus></i>Add a supplier invoice</button></div></div>' +
    '<div class="c7-log" id="w2Log" role="region" aria-label="Change log" hidden></div><div class="w1-ask" id="w2Ask" hidden></div><div class="err" id="formErr"></div><div class="form-foot sticky-foot">' +
    (l ? '<span class="foot-left"><button class="btn btn-ghost" type="button" data-ilog="1" aria-label="Change log of ' + esc(nm) + '"><i class=i-log></i>Change log (' + l.hist.length + ')</button>' + (canDeleteItem(l) ? '<button class="btn btn-danger" type="button" data-itemdel="1" aria-label="Delete ' + esc(nm) + '">Delete item</button>' : "") + (l.st !== "dropped" ? '<button class="btn btn-ghost" type="button" data-step-line="' + l.id + ':drop" aria-label="Drop ' + esc(nm) + '">Drop item</button>' : l.st === "dropped" ? '<button class="btn" type="button" data-step-line="' + l.id + ':restore" aria-label="Bring ' + esc(nm) + ' back">Bring back</button>' : "") + "</span>" : "") +
    '<button class="btn" type="button" data-close="1">Cancel</button><button class="btn btn-primary" type="button" data-itemsave="1">' + (l ? "Save" : "Add the item") + "</button></div></div>";
  document.getElementById("dlgBody").innerHTML = html; formSave = saveItem;
  dlg.classList.add("wide");
  if (!dlg.open) { if (dlg.showModal) { dlg.showModal(); dlg.focus(); } else dlg.setAttribute("open", ""); }
  liveCalc("init");
  var el = null;
  var fk = f === "f" ? "file" : f;
  if (opts.q && fk) el = dlg.querySelector('[data-qid="' + opts.q + '"][data-qk="' + fk + '"]');
  else if (opts.ex) el = dlg.querySelector('[data-exid="' + opts.ex + '"][data-exk="w"]');
  else if (fk) el = document.getElementById("f_" + fk) || document.getElementById("f_" + fk + "T") || document.getElementById("o_" + fk);
  if (!el) el = dlg.querySelector('[data-ipanel="' + d.tab + '"] .inp');
  if (el && el.focus) { el.focus(); if (fk && el.scrollIntoView) el.scrollIntoView({ block: "center" }); }
}
function showItemTab(j) {
  if (!itemDraft) return; itemDraft.tab = j;
  dlg.querySelectorAll("[data-ipanel]").forEach(function (p) { p.hidden = +p.dataset.ipanel !== j; });
  dlg.querySelectorAll("[data-itab]").forEach(function (t) { var on = +t.dataset.itab === j; t.classList.toggle("is-active", on); t.setAttribute("aria-selected", String(on)); });
}
/* works the numbers out as a person types: cost from the quote, price from the mark-up (or the mark-up from the price), unit price, margin */
function liveCalc(src) {
  var d = itemDraft; if (!d) return; var l = d.id === "new" ? null : itemById(d.id), g = function (id) { return document.getElementById(id); };
  var ce = g("f_cost"), me = g("f_markup"), pe = g("f_price"), ue = g("f_unit"); if (!ce || !pe) return;
  if (src === "cost") { ce.dataset.typed = ce.value.trim() !== "" ? "1" : ""; }
  readDraft();
  d.quotes.forEach(function (q) { var qo = dlg.querySelector('[data-qout="' + q.id + '"]'); if (qo) { var qc = clCost(q); qo.textContent = qc === null ? "missing" : money(qc); } });
  var pr = PR(d.job), PT = function (x) { return cp(x, d.job); };
  var v = d.v, w = draftWorked(d, l), locked = isLocked(l), oldPrice = l ? linePrice(l) : null, fp = g("fixPrice"), fixing = locked && !!fp && !fp.hidden;
  if (!v.costTyped && src !== "cost") ce.value = w.c === null ? "" : w.c.toFixed(2);
  var cost = v.costTyped ? num(ce.value) : w.c, qn = num(v.qn), tmv = v.times === "" || v.times === undefined ? 1 : num(v.times), mult = (tmv === null ? 1 : tmv) * (v.pp ? 1 + (l && typeof l.svc === "number" ? l.svc : D.settings.svcRate) / 100 : 1);
  if (src === "markup") v.by = me && me.value.trim() !== "" ? "markup" : "price";
  if (src === "price") v.by = "price";
  if (src === "unit") v.by = ue.value.trim() !== "" ? "unit" : "price";
  var mk = me ? num(me.value) : null, up = ue ? num(ue.value) : null;
  if (d.opts.length && !locked) { var po = d.opts.filter(function (x) { return x.id === d.optPick; })[0]; var opt = po && typeof po.price === "number" ? po.price : null; pe.value = opt === null ? "" : opt.toFixed(2); }
  else if (!locked && v.how === "pct") { var ps = num(v.pct) === null ? null : pctSum({ id: l ? l.id : "", pct: num(v.pct), pctOf: v.pctOf }), pn = pctOn({ id: l ? l.id : "", pctOf: v.pctOf }); pe.value = ps === null ? "" : ps.toFixed(2); }
  else if (!locked && v.by === "markup" && mk !== null && cost !== null) pe.value = withMarkup(cost / pr, mk).toFixed(2);
  else if (!locked && v.by === "unit" && up !== null && qn !== null) pe.value = r2(up * qn * mult + 1e-9).toFixed(2);
  var price = num(pe.value), hpr = price === null ? null : inHome(price, d.job);
  var worked = cost && price !== null ? r2((hpr / cost - 1) * 100) : null;
  var hm = houseMark(d.job, !l && v.own, v.mkRule); if (hm === null) hm = D.settings.markup;
  if (me && v.by !== "markup") { me.value = worked === null ? "" : String(worked); me.placeholder = worked === null ? (cost === 0 ? "zero cost" : String(hm)) : ""; }
  if (ue && (v.by !== "unit" || locked)) ue.value = locked && !fixing && l && typeof l.unitPrice === "number" ? money(l.unitPrice) : price !== null && qn ? (ue.readOnly ? money(r2(price / (qn * mult))) : r2(price / (qn * mult)).toFixed(2)) : "";
  if (ue) ue.placeholder = qn ? "worked out" : "needs one number";
  var hs = g("h_sup"), pq2 = w.q;
  if (hs) hs.textContent = !pq2 ? (d.quotes.some(function (q) { return !q.deleted; }) ? "No supplier price picked." : "No supplier prices yet: add one on the Supplier prices tab.") : draftQuoteCost(d, l, pq2) === null ? "" : pq2.valid ? "Quote valid until " + dShort(pq2.valid) + "." : "";
  var hc = g("h_cost"), oldTxt = w.oldN ? ", plus " + money(w.old) + " invoiced by an earlier supplier" : "";
  if (hc) hc.textContent = v.costTyped ? "Typed by you. Clear the box to go back to the worked-out cost" + (w.c === null ? "." : " (" + money(w.c) + ").") :
    w.from === "invoices" ? "From " + (w.sup || "the supplier") + "'s invoices (" + w.n + ")" + (w.last ? ", the final one in" : "") + oldTxt + ", before GST." :
    w.from === "quote" ? "From " + w.sup + "'s quote" + (w.ex ? ", plus extra costs " + money(w.ex) : "") + oldTxt + ", before GST." :
    w.from === "old" ? "Only an earlier supplier's invoices so far: " + money(w.old) + "." : "No cost yet: pick a supplier's quote, or type the cost.";
  var om = g("o_margin");
  if (om) { var m = v.nc ? (cost === null ? null : -cost) : cost !== null && price !== null ? r2(hpr - cost) : null; om.innerHTML = v.nc && m !== null ? '<span class="bad-text">' + money(m) + "</span>" : v.direct ? '<span class="small">not ours to bill</span>' : v.own ? (price === null ? "our fee" : money(hpr) + " (our fee)") : m === null ? '<span class="small">needs a cost and a price</span>' : '<span class="' + (m < 0 ? "bad-text" : "") + '">' + money(m) + "</span> (" + pct(m, hpr) + ")"; }
  var sp = g("s_price"); if (sp) sp.textContent = v.nc ? "Not charged" : price === null ? "not set" : (v.from ? "from " : "") + PT(price);
  var sc = g("s_cost"); if (sc) sc.textContent = v.direct ? "client pays" : v.own ? "0.00, our fee" : cost === null ? "missing" : money(cost);
  var smt = g("s_meter"); if (smt) { var cs = v.nc ? 0 : cost !== null && price ? Math.max(0, Math.min(100, cost / hpr * 100)) : 0, ms = !v.nc && cost !== null && price ? Math.max(0, 100 - cs) : 0; smt.children[0].style.width = cs.toFixed(1) + "%"; smt.children[1].style.width = ms.toFixed(1) + "%"; }
  var omk = g("o_markup"); if (omk) omk.textContent = worked === null ? (cost === 0 ? "zero cost" : "needs a cost") : "works out to " + worked + "%";
  var op = g("o_price"); if (op) op.innerHTML = esc(PT(fixing ? oldPrice : price)) + ' <span class="lock">locked</span>';
  var hp = g("h_price"), t = "";
  if (locked) t = fixing ? "It was " + PT(oldPrice) + ". Type the corrected price and the reason." + (l.g === "signed" ? " Its line on the signed paper is corrected too." : "") + (l.follow ? " This line follows our cost: a corrected price is a fixed price and no longer follows cost." : "") : (l.g === "signed" ? "The price on the signed quotation." : "Locked since the client's yes.");
  else if (v.how === "pct") t = !v.pctOf.length ? "Tick the lines it counts on." : num(v.pct) === null ? "Type the percentage." : pn === null ? "These lines have no price yet." : num(v.pct) + "% of " + PT(pn) + " = " + PT(price) + ". It follows these lines until the paper is signed.";
  else if (d.opts.length) t = d.optPick ? "The price is the option marked Picked." : "The client picks 1 of the options below. Mark the one picked to set the price.";
  else if (v.direct && !(v.by === "unit" && up !== null && qn !== null)) t = "The client pays the supplier this price. We do not bill it.";
  else if (cost === null && !(v.by === "unit" && price !== null)) t = "Type a mark-up % or a client price. The margin shows once there is a cost.";
  else if (cost === 0 && v.by !== "unit") t = "There is no mark-up on a zero cost. Type the client price.";
  else if (v.by === "markup" && mk !== null) t = "Cost " + money(cost) + " + " + mk + "% = " + (pr !== 1 ? money(hpr) + ", at " + pr + " is " : "") + PT(price) + ". Type a client price instead to set it by hand.";
  else if (v.by === "unit" && up !== null && qn !== null) t = "Unit price " + PT(up) + " \u00d7 " + qn + (tmv !== null && tmv !== 1 ? " \u00d7 " + tmv : "") + (v.pp ? ", plus the service charge," : "") + " = " + PT(price) + ". If the quantity changes, the unit price stays.";
  else if (price !== null) t = "You typed the client price, so the mark-up works out to " + worked + "%. If the quantity changes, the total stays. Type " + hm + " in Mark-up % and the price becomes " + PT(withMarkup(cost / pr, hm)) + ".";
  else t = "Type " + hm + " in Mark-up % and the price becomes " + PT(withMarkup(cost / pr, hm)) + ", or type a client price.";
  if (hp) hp.textContent = t;
}
function numOrRaw(x) { x = String(x === null || x === undefined ? "" : x).trim(); return x === "" ? null : (num(x) === null ? x : num(x)); }
function readDraft() {
  var d = itemDraft; if (!d || !dlg.querySelector("[data-ipanel]")) return;
  var v = d.v, g = function (id) { return document.getElementById(id); };
  ["n", "markup", "mkRule", "how", "pct", "guestsOf", "instead", "full", "price", "recheck", "needBy", "orderBy", "unlock", "asked", "paper", "kind", "owner", "swapwhy", "sec", "cat", "desc", "times", "tw", "prov", "ck", "of", "task"].forEach(function (k) { var el = g("f_" + k); if (el) v[k] = el.value.trim(); });
  var qe = g("f_qty"); if (qe) v.qn = qe.value.trim(); var qu = g("f_qunit"); if (qu) v.qunit = qu.value.trim(); var ue = g("f_unit"); if (ue && !ue.readOnly) v.unitPrice = ue.value.trim();
  var ce = g("f_cost"); if (ce) { v.costTyped = ce.dataset.typed === "1" && ce.value.trim() !== ""; v.cost = v.costTyped ? ce.value.trim() : ""; }
  var es = g("f_est"); if (es) v.est = es.checked;
  ["proofSent", "proofOk"].forEach(function (k) { var el = g("f_" + k); if (el) v[k] = el.value; });
  dlg.querySelectorAll("[data-flag]").forEach(function (b) { v[b.dataset.flag] = b.getAttribute("aria-pressed") === "true"; });
  var ppe = g("f_pp"); if (ppe) v.pp = ppe.value === "pp"; var fe = g("f_follow"); if (fe) v.follow = fe.checked;
  ["opt", "direct"].forEach(function (k) { var el = g("f_" + k); if (el) v[k] = el.checked; }); if (g("f_how") && dlg.querySelector("[data-pctof]")) v.pctOf = Array.prototype.filter.call(dlg.querySelectorAll("[data-pctof]"), function (b) { return b.checked; }).map(function (b) { return b.dataset.pctof; });
  var orr = dlg.querySelector('input[name="optpick"]:checked'); if (dlg.querySelector('input[name="optpick"]')) d.optPick = orr ? orr.value : "";
  d.opts.forEach(function (o) { var go = function (k) { return dlg.querySelector('[data-opid="' + o.id + '"][data-opk="' + k + '"]'); }; if (!go("label")) return; o.label = go("label").value.trim(); o.price = numOrRaw(go("price").value); o.cost = go("cost").value; });
  var sp = g("f_sup"); if (sp) d.pick = sp.value;
  var fp = g("fixPrice"); if (fp) d.fixing = !fp.hidden;
  d.extras.forEach(function (x) { var w = dlg.querySelector('[data-exid="' + x.id + '"][data-exk="w"]'), a = dlg.querySelector('[data-exid="' + x.id + '"][data-exk="amt"]'); if (w) { x.w = w.value.trim(); x.amt = numOrRaw(a.value); var sx = dlg.querySelector('[data-exid="' + x.id + '"][data-exk="sup"]'); if (sx) x.sup = sx.value; } });
  d.quotes.forEach(function (q) {
    var gq = function (k) { return dlg.querySelector('[data-qid="' + q.id + '"][data-qk="' + k + '"]'); };
    if (q.deleted || !gq("w")) return;
    q.w = gq("w").value.trim(); q.qty = numOrRaw(gq("qty").value); q.times = numOrRaw(gq("times").value); q.unit = gq("unit").value; q.price = numOrRaw(gq("c").value);
    if (gq("rate")) q.rate = numOrRaw(gq("rate").value);
    q.valid = gq("valid").value; q.covers = gq("covers").value; q.note = gq("note").value.trim();
    var fn = fileName(gq("file")); if (fn) q.f = fn + " (uploaded " + dShort(TODAY()) + ")";
  });
}
var lastSavedItem = "";
function saveItem() {
  if (!itemDraft) return;
  readDraft(); var d = itemDraft, v = d.v, l = d.id === "new" ? null : itemById(d.id), job = d.job;
  var fail = function (msg, tab) { if (tab !== undefined) showItemTab(tab); return err(msg); };
  var rmv = !l && v.ck === "remove";
  if (!v.n && !rmv) return fail("Fill in: Item name.", 0);
  if (!l && !v.asked && !rmv && !v.nc) return fail("Fill in: Asked by.", 0);
  var bad = [["price", "Client price"], ["markup", "Mark-up %"], ["cost", "Our cost"], ["unitPrice", "Unit price"], ["qn", "Quantity"]].filter(function (x) { return v[x[0]] && (num(v[x[0]]) === null || (x[0] === "qn" && num(v.qn) < 0 && !!l && l.g === "signed") || (x[0] === "cost" && num(v[x[0]]) < 0)); });
  if (bad.length) return fail(bad[0][1] + " must be a number, such as 1200.50." + (bad[0][0] === "qn" ? " Put a mixed count, such as 5 sofas, 4 tables, in the unit box." : ""), 0);
  var exs = d.extras.filter(function (x) { return x.w || x.amt !== null; });
  for (var e0 = 0; e0 < exs.length; e0++) if (typeof exs[e0].amt !== "number" || exs[e0].amt < 0) return fail("Each extra cost needs an amount of 0 or more" + (exs[e0].w ? " (" + exs[e0].w + ")" : "") + ".", 0);
  var qs = d.quotes.filter(function (q) { return !q.deleted; });
  for (var i = 0; i < qs.length; i++) {
    var qv = qs[i], okN = function (x, zero) { return x === null || (typeof x === "number" && (zero ? x >= 0 : x > 0)); };
    if (!okN(qv.price, true)) return fail("A unit price must be a number of 0 or more (" + qv.supName + ").", 1);
    if (!okN(qv.qty) || !okN(qv.times)) return fail("How many and Times must be numbers above 0 (" + qv.supName + ").", 1);
    if (isForeign(qv.cur) && !(typeof qv.rate === "number" && qv.rate > 0)) return fail("Type the exchange rate, " + qv.cur + " 1 = " + HC() + " (" + qv.supName + ").", 1);
  }
  var locked = isLocked(l), oldPrice = l ? linePrice(l) : null, newPrice = v.price === "" ? null : num(v.price);
  if (locked && !d.fixing) newPrice = oldPrice;
  if (locked && d.fixing && !v.unlock && (newPrice !== oldPrice || (v.qn === "" ? null : num(v.qn)) !== (typeof l.qn === "number" ? l.qn : null) || factsMoved(l, v))) { return fail("Write the reason for the correction.", 0); }
  /* the words of a line on a signed paper are part of what was signed */
  var words = locked && canMoney() && onSigned(l) && (v.n !== l.n || (v.sec || "") !== (l.sec || ""));
  if (words && !v.unlock) { d.fixing = true; var fp2 = document.getElementById("fixPrice"); if (fp2) fp2.hidden = false; return fail("Its name and section are on a signed paper. Write the reason for the correction.", 0); }
  if (locked && newPrice !== oldPrice && !v.unlock) { d.fixing = true; var fp = document.getElementById("fixPrice"); if (fp) fp.hidden = false; return fail("The price is locked. Write the reason for the correction, or put it back to " + cp(oldPrice, job) + ".", 0); }
  var kb = v.nc ? "" : kindBad(l, d); if (kb) { d.more = true; var mb0 = dlg.querySelector("[data-morebox]"); if (mb0) mb0.hidden = false; return fail(kb, 0); }
  if (locked && canMoney() && !v.unlock && (!!v.direct !== !!l.direct || (v.full === "" ? null : num(v.full)) !== (typeof l.full === "number" ? l.full : null))) { d.fixing = true; var fp1 = document.getElementById("fixPrice"); if (fp1) fp1.hidden = false; return fail("The client agreed to this line as it is. Write the reason for the correction.", 0); }
  if (!locked && v.how === "pct") d.opts = [];
  if (!locked && v.how === "guest") {
    /* a line that is there keeps its number: a new one is accepted in the list of new sums */
    if (!l || l.guestsOf !== v.guestsOf || typeof l.qn !== "number") v.qn = String(guestN(job, v.guestsOf)); v.qunit = "guests";
    if (v.by === "price" && newPrice !== null && !d.opts.length) { var um = num(v.qn) * (v.times === "" ? 1 : num(v.times) || 1) * (v.pp ? 1 + D.settings.svcRate / 100 : 1), u1 = r2(newPrice / um); if (Math.abs(r2(u1 * um + 1e-9) - newPrice) > 0.005) return fail("Type the price for each guest, or a mark-up. This total does not divide by " + v.qn + " guests to the cent.", 0); v.by = "unit"; v.unitPrice = String(u1); }
  }
  var fixing = !!locked && !!d.fixing && !!l, onPaper = fixing ? paperLinesOf(l) : [], fixed = fixing && (newPrice !== oldPrice || factsMoved(l, v) || (v.qn === "" ? null : num(v.qn)) !== (typeof l.qn === "number" ? l.qn : null)), unfollow = fixed && !!l.follow && newPrice !== oldPrice, fixedOn = "";
  if (fixing && newPrice === null && oldPrice !== null) return fail("Type the corrected client price.", 0);
  if (fixed && onPaper.length && ((v.qn !== "" && !(num(v.qn) > 0)) || (v.times !== "" && !(num(v.times) > 0)))) return fail("On a signed line, Quantity and Times are numbers above 0, or blank.", 0);
  var swapping = l && d.swapFrom !== undefined && d.pick && d.pick !== d.swapFrom;
  if (swapping && !v.swapwhy) return fail("Write why the supplier changes.", 1);
  var pre = w2PreSave(d, v, l); if (pre === true) return; if (pre) return fail(pre, 0);
  if (l && v.own && !v.nc && !l.own && (invs(l).length || l.booked)) return fail(invs(l).length ? "A supplier invoice is recorded on this item, so it cannot be own staff. Delete or move the invoice first." : "A supplier is booked for this item, so it cannot be own staff. Undo the booking first.", 0);
  var oldFacts = l ? yesFacts(l) : "", oldFrom = l ? costParts(l).from : "none"; if (v.nc) v.own = false;
  var oldSup = l && picked(l) ? supName(picked(l)) : "no supplier";
  save(); if (locked && v.unlock) CM(job).signed.forEach(function (p) { if (isVO(p) ? l.vo === p.no : (p.lines || []).some(function (x) { return x.item === l.id; })) keepCopy(job, p); });
  if (!l) {
    l = newItem(job, { n: v.n, ck: v.ck === "swap" ? "swapin" : v.ck, of: v.ck ? v.of : "" });
    if (v.ck === "swap") creditLineFor(itemById(v.of), "swapout");
    if (v.nc) { l.nc = true; l.st = "confirmed"; }
    hist(l, v.nc ? "Added. Not charged to the client" + (v.asked ? ". Asked by " + v.asked : "") : "Added. Asked by " + v.asked);
    var firstDropped = D.items.filter(function (x) { return x.st === "dropped"; })[0];
    D.items.splice(firstDropped ? D.items.indexOf(firstDropped) : D.items.length, 0, l);
    /* the Task pick: no task yet, a new task, or an open task */
    if (v.task === "new" && !v.own) { var c = makeCard({ job: job, list: LR("do"), title: v.kind + ": " + v.n + " | " + dShort(v.needBy || jS(J(job))), due: v.needBy || jS(J(job)), asked: v.asked, owner: v.owner, starter: true, steps: itemSteps(l, v.owner, J(job).lead, true) }); l.card = c.id; }
    else if (v.task && cardById(v.task)) { l.card = v.task; var tc = cardById(v.task); if (!v.nc && !kindTakes(tc, l, "yes")) tc.steps.push({ t: "Client says yes in writing, " + v.n, done: false, who: tc.owner, due: addDays(TODAY(), D.template.stepDays.yes), item: l.id, act: "yes" }); if (!noSup(l) && !v.direct && !kindTakes(tc, l, "book")) tc.steps.push({ t: "Book in writing, " + v.n, done: false, who: tc.owner, due: addDays(TODAY(), D.template.stepDays.bookBeforeYes), item: l.id, act: "book" }); hist(l, "Linked to the task \"" + tc.title.split("|")[0].trim() + "\""); }
  }
  if (l.n !== v.n) hist(l, "Renamed from \"" + l.n + "\"");
  var nq = v.qn === "" ? null : num(v.qn), ntm = v.times === "" ? null : num(v.times), oq = l.qty;
  if (!(isLocked(l) && d.id !== "new" && !d.fixing)) { l.qn = nq; l.unit = v.qunit || ""; l.times = ntm; l.tw = ntm === null ? "" : v.tw || ""; l.qty = qtyText(l); if (d.id !== "new" && oq !== l.qty) hist(l, isLocked(l) ? "Quantity corrected: " + v.unlock : "Quantity changed", oq || "none", l.qty || "none"); }
  nq = typeof l.qn === "number" ? l.qn : null;
  l.n = v.n; l.own = !!v.own; l.from = !!v.from; if (v.mkRule !== (l.mkRule || "")) { if (d.id !== "new") hist(l, "Mark-up rule changed", MKR[l.mkRule || ""], MKR[v.mkRule]); l.mkRule = v.mkRule; } l.needBy = v.needBy; l.orderBy = v.orderBy; w2SaveFacts(l, v, d);
  if (!!l.nc !== !!v.nc) { l.nc = !!v.nc; hist(l, l.nc ? "Marked as not charged to the client: it counts in our cost and margin only" : "Now charged to the client, waiting for their yes"); if (l.nc && l.st === "quoted") l.st = "confirmed"; else if (!l.nc && !l.yes && l.g !== "signed" && l.st !== "dropped") l.st = "quoted"; }
  if (!!l.est !== !!v.est) hist(l, v.est ? "Cost marked as an estimate" : "Cost marked as final");
  l.est = !!v.est; l.recheck = v.est ? v.recheck : "";
  [["proofSent", "Proof sent"], ["proofOk", "Proof approved"]].forEach(function (p) { if ((l[p[0]] || "") !== (v[p[0]] || "")) hist(l, v[p[0]] ? p[1] + " ticked, " + dtShort(v[p[0]]) : p[1] + " unticked"); l[p[0]] = v[p[0]] || ""; });
  var newEx = exs.map(function (x) { return { id: x.id, w: x.w || "extra cost", amt: x.amt, sup: x.sup || "", src: x.src || null }; });
  if (JSON.stringify(newEx) !== JSON.stringify(l.extras || [])) hist(l, newEx.length ? "Extra costs: " + newEx.map(function (x) { return x.w + " " + money(x.amt); }).join(", ") : "Extra costs removed");
  l.extras = newEx;
  var typed = v.costTyped ? num(v.cost) : null, oldTyped = l.ov === undefined ? null : l.ov;
  if (typed !== oldTyped) hist(l, typed === null ? "Typed cost cleared; the cost is worked out again" : "Cost typed by hand: " + money(typed));
  l.ov = typed;
  w2SaveOpts(l, d); saveKind(l, v, d);
  /* the price: locked (a correction needs a reason), by option, by mark-up, by unit price, or typed */
  if (l.nc) { l.priceAuto = false; l.follow = false; l.basis = "price"; l.markup = null; l.unitPrice = null; l.price = 0; l.opts = []; l.optPick = ""; l.prov = ""; }
  else if (locked) { if (newPrice !== oldPrice) { fixedNow(l); hist(l, "Locked price corrected from " + cp(oldPrice, job) + " to " + cp(newPrice, job) + ": " + v.unlock); l.price = newPrice; if (l.approved) l.approved.price = newPrice; } l.priceAuto = false; }
  else if (v.how === "pct" && isPct(l)) { l.priceAuto = false; l.markup = null; l.basis = "price"; l.price = canMoney() ? linePrice(l) : null; }
  else if (hasOpts(l)) { l.priceAuto = false; l.basis = "price"; l.markup = null; var pk0 = optOf(l); l.price = pk0 ? pk0.price : null; }
  else if (v.by === "markup" && num(v.markup) !== null) { l.priceAuto = true; l.markup = num(v.markup); l.basis = "markup"; }
  else if (v.by === "unit" && num(v.unitPrice) !== null && nq !== null) { l.priceAuto = false; l.markup = null; l.basis = "unit"; l.unitPrice = num(v.unitPrice); l.price = unitTotal(l); }
  else { l.priceAuto = false; l.markup = null; l.basis = "price"; l.price = newPrice; }
  /* supplier prices: each one is a copy of a quote line, saved with the item */
  var before = {}; l.costs.forEach(function (q) { before[q.id] = q; });
  var oldPick = l.pick;
  l.costs = d.quotes.map(function (q) {
    var o = JSON.parse(JSON.stringify(q)), b = before[q.id]; delete o.supName; delete o.isNew; delete o.open;
    if (q.deleted && b && !b.deleted) hist(l, "Price from " + q.supName + " deleted");
    else if (b && !q.deleted && clCost(b) !== clCost(o)) hist(l, "Price from " + q.supName + " changed from " + money(clCost(b)) + " to " + money(clCost(o)) + "; the quote on file stays as it was");
    return o;
  });
  l.pick = d.pick && l.costs.some(function (q) { return q.id === d.pick && !q.deleted; }) ? d.pick : "";
  if (d.qtyAns === "yes" && d.qtyOld !== null && nq !== null) { var nUp = 0; l.costs.forEach(function (q) { if (!q.deleted && q.qty === d.qtyOld && q.unit !== "lot") { q.qty = nq; nUp++; } }); if (nUp) hist(l, nUp + " matching cost line" + (nUp === 1 ? "" : "s") + " updated with the quantity", String(d.qtyOld), String(nq)); }
  else if (d.qtyAns === "no") hist(l, "The cost lines were left at their own quantity when the item's quantity changed");
  if (d.supWhy && l.pick !== oldPick) { hist(l, "Reason for the supplier change: " + d.supWhy); var wc = l.card && cardById(l.card); if (wc && wc.list !== ARCH) wc.steps.push({ t: "Supplier changed to " + (picked(l) ? supName(picked(l)) : "none") + " (was " + oldSup + "): " + d.supWhy, done: true, who: state.who, due: TODAY(), item: l.id, act: "swap" }); }
  if (l.pick !== oldPick && !swapping) { var pq = picked(l); hist(l, pq ? "Picked " + supName(pq) + ", " + money(qCost(l, pq)) : "No quote picked"); }
  /* a supplier change from Change supplier: the client price stays, the change is written to the item and its task */
  if (swapping && l.pick !== oldPick) {
    var ns = supName(picked(l));
    if (!locked && l.priceAuto) { l.price = oldPrice === undefined ? null : oldPrice; l.priceAuto = false; l.basis = "price"; }
    hist(l, "Supplier changed from " + oldSup + " to " + ns + ": " + v.swapwhy + ". Our cost now " + money(lineCost(l)) + "; the client price stays " + cp(linePrice(l), job));
    var sc = l.card && cardById(l.card); if (sc && sc.list !== ARCH) sc.steps.push({ t: "Supplier changed to " + ns + " (was " + oldSup + "): " + v.swapwhy, done: true, who: state.who, due: TODAY(), item: l.id, act: "swap" });
  }
  /* a new line on signed paper takes the price it works out to before the lock, from the option, the mark-up or the unit price (13) */
  if (isLocked(l) && (l.price === null || l.price === undefined)) { var tmp = Object.assign({}, l, { g: "change", st: "quoted", approved: null }); var p2 = linePrice(tmp); if (p2 !== null && p2 !== undefined) l.price = p2; }
  if (isLocked(l)) l.priceAuto = false;
  if (d.id === "new" && l.g === "signed" && !l.approved) { var sq = picked(l); l.approved = { price: canMoney() ? l.price : null, q: sq ? sq.id : "", sup: sq ? supName(sq) : "", w: sq ? (qMain(sq) || {}).w || "" : "", date: l.yes.date }; }
  if (fixed) fixedOn = fixPaperLine(l, onPaper); if (locked) offMoves(l, oldPrice); if (d.id !== "new") choiceMoved(l, oldFacts);
  if (words) paperLinesOf(l).forEach(function (o) { o.x.d = l.n; o.x.sec = l.sec || ""; hist(l, "Its words on " + o.p.no + " were corrected too"); fixedOn = o.p.no; });
  if (locked && v.unlock) copySync(job, v.unlock, l.id);
  if (oldFrom !== "invoices") offerInvoiceCost(l);
  syncStatus(l);
  var keepOpen = l.id; lastSavedItem = l.id; itemDraft = null; closeDlg(); openLines[keepOpen] = true; state.tab = "quotes"; if (state.view !== "job") go("job", { job: l.job }); else renderAll();
  toast(d.id === "new" ? "Item added, " + (l.nc ? "not charged to the client." : "waiting for the client's yes.") + (v.task === "new" && l.card ? " Its task is in " + LR("do") + " on the Ops board." : l.card ? " It is linked to the task you picked." : " It has no task yet.") : "Item saved." + (fixedOn ? " Its line on " + fixedOn + " was corrected too." : "") + (unfollow ? " Its price is now fixed and no longer follows cost." : ""));
}
/* a typed cost stays until a person says so: when the supplier's invoices become the cost, ask whether to use them (6) */
function offerInvoiceCost(l) {
  if (l.ov === null || l.ov === undefined) return; var cp1 = costParts(l); if (cp1.from !== "invoices" || Math.abs(cp1.total - l.ov) < 0.005) return;
  if (ask("You typed the cost of " + l.n + " (" + money(l.ov) + "). The supplier's invoices now give " + money(cp1.total) + ". Use the invoices as the cost?")) { hist(l, "Typed cost " + money(l.ov) + " replaced by the supplier invoices, " + money(cp1.total)); l.ov = null; }
}

/* ---------- from the item pop-up: the paper tag, the task tag, the status strip ---------- */
function movePaper(l, to, why) {
  var np = CM(l.job).signed.filter(function (s) { return s.id === to; })[0], p0 = linePrice(l);
  hist(l, (np ? "Moved to signed quotation " + np.no : "Moved off its signed quotation; now an extra") + ": " + why);
  if (np) {
    l.g = "signed"; l.paper = np.id;
    if (!isYes(l) && l.st !== "dropped") { l.st = "confirmed"; l.yes = { how: "Signed quotation " + np.no, date: np.date, file: "" }; }
    l.price = p0 === undefined ? null : p0; l.priceAuto = false;
    if (!l.approved) l.approved = { price: canMoney() ? l.price : null, q: l.pick, sup: picked(l) ? supName(picked(l)) : "", w: "", date: np.date };
  } else { l.g = "change"; l.paper = ""; }
}
function paperForm(id) {
  var l = itemById(id), cur = l.g === "signed" ? l.paper : "";
  formDlg("Which paper " + esc(sn(l)) + " is on", "On a signed quotation, its price is part of what the client signed. An extra needs the client's yes.", [
    { k: "paper", label: "Paper", type: "select", value: cur, options: [["", "An extra the client asked for"]].concat(CM(l.job).signed.map(function (s) { return [s.id, "On signed quotation " + s.no]; })) },
    { k: "why", label: "Reason for the change", req: true, ph: "Typing mistake: this line is on the signed quotation" }], "Save", function (x) {
      if (x.paper === cur) { closeDlg(); itemDlg(id); return; }
      save(); movePaper(l, x.paper, x.why); syncStatus(l); renderAll(); itemDlg(id); toast(sn(l) + ": now " + paperText(l) + ".");
    });
}
function taskLinkForm(id) {
  var l = itemById(id);
  formDlg("Link " + esc(sn(l)) + " to a task", "Ticking a linked step on the task moves the item. Steps on the old task stop being linked.", [
    { k: "card", label: "Task", type: "select", value: l.card || "", options: [["", "No task"]].concat(D.cards.filter(function (c) { return c.job === l.job && c.list !== ARCH; }).map(function (c) { return [c.id, c.title.split("|")[0].trim() + (isDone(c) ? " (in Done)" : "")]; })) }], "Save", function (x) {
      if ((l.card || "") !== x.card) {
        save(); linkItem(l, x.card); renderAll();
      }
      itemDlg(id);
    });
}
function yesEditForm(id) {
  if (cnGo(id)) return;
  var l = itemById(id), y = l.yes || { how: "", date: TODAY(), file: "" };
  var f = [{ k: "how", label: "How the client said yes", value: y.how, req: true, ph: "Name, email, date and time" }, { k: "date", label: "Date of the yes", type: "date", value: y.date, req: true }, { k: "file", label: "Proof of the yes (email or screenshot)", type: "file", hint: y.file ? "Now: " + baseName(y.file) + ". Choose a file to replace it." : "" }];
  if (y.file) f.push({ k: "del", label: "Remove the proof file", type: "checkbox", value: false });
  formDlg("The client's yes: " + esc(sn(l)), "", f, "Save", function (x) {
    save(); l.yes = { how: x.how, date: x.date, file: x.file || (x.del ? "" : y.file || "") }; if (y.after) l.yes.after = y.after; hist(l, "Details of the client's yes changed: " + x.how); renderAll(); itemDlg(id); toast("Saved.");
  });
}
function bookEditForm(id) {
  var l = itemById(id), b = l.booked;
  var f = [{ k: "date", label: "Booked on", type: "date", value: b.date, req: true }, { k: "terms", label: "Booking terms", type: "textarea", value: b.terms }, { k: "exc", label: "Reason it was booked before the deposit cleared", value: b.exception || "" }, { k: "file", label: "Booking confirmation", type: "file", hint: b.file ? "Now: " + baseName(b.file) + ". Choose a file to replace it." : "" }];
  if (b.file) f.push({ k: "del", label: "Remove the booking file", type: "checkbox", value: false });
  formDlg("The booking: " + esc(sn(l)), "", f, "Save", function (x) {
    save(); Object.assign(b, { date: x.date, terms: x.terms, exception: x.exc || "", file: x.file || (x.del ? "" : b.file || "") }); hist(l, "Booking details changed"); renderAll(); itemDlg(id); toast("Saved.");
  });
}
/* moving an item back always asks why, and runs the same routines as the buttons */
function backForm(l, to, after) {
  var label = ISTEPS.filter(function (s) { return s[0] === to; })[0][1];
  if (to === "quoted" && l.nc) return "It is not charged to the client, so it needs no yes. To charge it, open the item and take the mark off.";
  if (to === "quoted" && l.g === "signed") return "It is on the signed quotation, so it cannot go back to waiting. To take it off, drop it and add a change line.";
  if (to === "quoted" && inPaper(l)) return "It is on a signed variation order, so it cannot go back to waiting. To take it off, drop it and add a change line.";
  var bt = to === "quoted" && takesOff(l) && l.of ? itemById(l.of) : null; if (bt && rivalHeld(bt)) return rivalHeld(bt);
  if (to === "booked" || to === "invoiced") return "Invoiced and Paid follow the supplier invoices: change them on the Invoices and payments tab.";
  formDlg("Move " + esc(sn(l)) + " back to " + label, (to === "quoted" ? "The client's yes comes off, the price unlocks, and the linked task steps untick." + esc(backSay(l)) : "The booking comes off, and the linked task step unticks.") + (invs(l).length ? " Its supplier invoices stay on file." : ""), [{ k: "why", label: "Reason", req: true, ph: "Marked by mistake" }], "Move it back", function (x) {
    save(); hist(l, "Moved back from " + ST[l.st] + " to " + label + ": " + x.why);
    if (to === "quoted") unYes(l); else unBook(l);
    syncStatus(l);
    var c = l.card && cardById(l.card); if (c && c.list !== ARCH) c.steps.push({ t: sn(l) + " moved back to " + label + ": " + x.why, done: true, who: state.who, due: TODAY() });
    renderAll(); after(); toast(sn(l) + ": back to " + label + ".");
  });
  return "";
}
function stripStep(id, to) {
  var l = itemById(id), order = ISTEPS.map(function (s) { return s[0]; }), i = order.indexOf(l.st), j = order.indexOf(to);
  var back = function () { itemDlg(id); }, tab2 = function () { itemDlg(id, { tab: 2 }); };
  if (to === "invoiced" && i >= 2) return lineAction(id, "invoice", tab2);
  if (to === "paid" && i >= 2 && invs(l).some(invOpen)) return lineAction(id, "paid", tab2);
  if (j === i) { if (to === "confirmed" && l.yes) return yesEditForm(id); if (to === "booked" && l.booked) return bookEditForm(id); if (to === "quoted") return err("It is waiting for the client's yes. Click Client said yes when it comes."); return showItemTab(2); }
  if (j > i) {
    if (j <= 2 && j > i + 1) return err("One step at a time: first " + ISTEPS[i + 1][1] + ".");
    if (to === "confirmed") return lineAction(id, "yes", back);
    if (to === "booked") return lineAction(id, "book", back);
    if (i < 2) return err("Book the item first.");
    return lineAction(id, "invoice", tab2);
  }
  var msg = backForm(l, to, back); if (msg) err(msg);
}

/* ---------- change supplier: any time, signed items too; the client price stays, cost and margin move ---------- */
var swapState = null;
var STOP = ["with", "from", "that", "this", "each", "only", "plus", "per", "item", "items", "pieces", "piece", "days", "full", "half"];
function kindWords(s) { return String(s || "").toLowerCase().split(/[^a-z]+/).filter(function (w) { return w.length >= 4 && STOP.indexOf(w) < 0; }).map(function (w) { return w.replace(/(es|s)$/, ""); }); }
function monthYear(iso) { if (!iso) return ""; var d = new Date(iso + "T00:00:00"); return isNaN(d) ? "" : d.toLocaleDateString("en-GB", { month: "short", year: "numeric" }); }
function supByName(n) { var k = supIdByName(n); return k ? D.suppliers[k] : null; }
function allCats() { var c = {}; supIds().forEach(function (k) { (D.suppliers[k].cats || []).forEach(function (x) { c[x] = (c[x] || 0) + 1; }); }); return c; }
function allTags() { var c = {}; supIds().forEach(function (k) { (D.suppliers[k].tags || []).forEach(function (x) { c[x] = (c[x] || 0) + 1; }); }); return c; }
/* a job cost line is a copy of a quote line (ln), or of the whole quote as 1 lot (no ln). It keeps its source: the quote and the line. */
function costFromLine(q, ln, qty, dry) {
  var whole = !ln;
  return { id: dry ? "" : nid("q"), src: { q: q.id, l: whole ? "" : ln.id }, sup: q.sup, w: whole ? "The whole quote: " + q.lines.map(function (x) { return x.d; }).slice(0, 3).join("; ") + (q.lines.length > 3 ? "; and " + (q.lines.length - 3) + " more" : "") : ln.d + (ln.optLabel ? " (" + ln.optLabel + ")" : ""),
    qty: whole ? 1 : qty, times: whole ? null : (typeof ln.times === "number" ? ln.times : null), tw: whole ? "" : ln.tw || "", unit: whole ? "lot" : ln.unit || "", price: whole ? qTotals(q).total : ln.price,
    cur: q.cur, rate: q.rate, prices: q.prices, svc: q.svc, tax: q.tax, gstRate: q.gstRate, min: whole ? null : ln.min, valid: q.valid || "", covers: "", note: "", origin: "", f: (q.files || [])[0] || "", deleted: null, added: dry ? "" : dShort(TODAY()) + " by " + P(state.who) };
}
/* the tags of 1 quote line: those its words name. A supplier with only 1 tag lends it to its items when no word names it. */
function lineTags(s, txt, sole) {
  var all = s ? s.tags : [], own = all.filter(function (t) { return new RegExp("(^|[^a-z0-9])" + t.toLowerCase().replace(/[^a-z0-9]+/g, "[^a-z0-9]*") + "(s|es)?([^a-z0-9]|$)").test(txt.toLowerCase()); });
  return own.length || all.length > 1 || !sole ? own : all;
}
/* every line of every quote on file, as a price that can be copied into a job; a quote of several lines can also go in whole */
function lineRows(l, ownQty) {
  var out = [], qn = l && !ownQty && typeof l.qn === "number" ? l.qn : null, price = l ? linePrice(l) : null, mine = l ? kindWords(sn(l)) : [], cur = l ? picked(l) : null;
  D.quotes.forEach(function (q) {
    if (q.deleted || (q.madeUp && !sampleOn())) return; var s = D.suppliers[q.sup] || null; if (s && s.state === "off") return;
    var push = function (ln) {
      var whole = !ln, lid = whole ? "" : ln.id, up = whole ? qTotals(q).total : ln.price; if (typeof up !== "number") return;
      var qty = whole ? 1 : qn !== null && ln.type === "item" && ln.unit !== "lot" ? qn : typeof ln.qty === "number" ? ln.qty : 1;
      var c = costFromLine(q, ln, qty, true), cost = clCost(c), what = whole ? "The whole quote, " + q.lines.length + " lines" : c.w, tags = lineTags(s, whole ? q.lines.map(function (x) { return x.d; }).join("; ") : c.w, whole || ln.type !== "charge");
      out.push({ key: q.id + ":" + lid, tags: tags, q: q, ln: ln, s: s, sup: qSupName(q), what: what, up: up, unit: c.unit, qty: qty, times: c.times, tw: c.tw, cost: cost, margin: cost === null || price === null || price === undefined ? null : r2(inHome(price, l.job) - cost),
        now: !!(cur && cur.src && cur.src.q === q.id && cur.src.l === lid), used: usedNow(q.id, lid).length, expired: qExpired(q), result: qResult(q), min: !whole && typeof ln.min === "number" && qty < ln.min ? ln.min : null,
        match: kindWords(what + " " + tags.join(" ")).some(function (w) { return mine.indexOf(w) >= 0; }) ? (kindWords(c.w).some(function (w) { return mine.indexOf(w) >= 0; }) ? 2 : 1) : 0 });
    };
    q.lines.forEach(function (ln) { if (ln.type !== "percent") push(ln); });
    if (q.lines.length > 1) push(null);
  });
  return out.sort(function (a, b) { if (a.now !== b.now) return a.now ? -1 : 1; if (l && a.match !== b.match) return b.match - a.match; if (l && a.match && a.cost !== null && b.cost !== null && a.cost !== b.cost) return a.cost - b.cost; return a.q.date < b.q.date ? 1 : a.q.date > b.q.date ? -1 : 0; });
}
/* 1 pop-up, 3 uses: change the supplier of an item, add another price to an item, or build items from past quotes */
function swapDlg(id, mode, o) {
  o = o || {}; mode = mode || "swap";
  var l = id ? itemById(id) : null, p = l ? linePrice(l) : null, past = mode === "past", add = mode === "add", job = l ? l.job : state.job;
  var cur = l ? picked(l) : null, cs = cur ? D.suppliers[cur.sup] : null;
  var sub = past ? "Tick the lines this job needs and type how many. " + itip("Each becomes an item waiting for the client's yes, with its cost copied from the quote.")
    : "<b>" + esc(sn(l)) + "</b>" + (l.qty ? ", " + esc(l.qty) : "") + (canMoney() ? ". Client price " + (l.nc ? "not charged" : p === null || p === undefined ? "not set" : esc(cp(p, l.job)) + (isLocked(l) ? ", " + (l.g === "signed" ? "signed" : "client said yes") : "")) : "") + ". " + itip((add ? "Pick a quote line to add its price. You check the copy before saving." : "The client price stays. Only our cost" + (canMoney() ? " and margin change." : " changes.") + " The line is copied to the item, the old price stays on file, and the quote itself never changes. A reason is asked only when the item is booked.") + (typeof l.qn === "number" ? "" : " The quantity is not one number, so each line keeps the quantity on its quote."));
  openDlg('<div class="dlg-head"><div><div class="dlg-title">' + (past ? "Add from past quotes: " + esc(J(job).short) : add ? "Add another supplier" : "Change supplier") + '</div><div class="small">' + sub + "</div></div><button class=\"x\" type=\"button\" data-close=\"1\" aria-label=\"Close\"><i class=i-x></i></button></div>" +
    '<div class="r-browse v9b-shop"><div class="r-side" id="swapCats" role="group" aria-label="Categories"></div><div class="r-main"><div class="v9b-find"><label class="fi"><i class=i-search></i><input class="inp" id="swapQ" placeholder="Search" aria-label="Search quote lines"></label><button class="btn" type="button" data-newquote="' + (past ? "past|" + job : "item|" + id + "|" + mode) + '" title="Not in the list? Add the quote, and its lines show here"><i class=i-plus></i>Add a new quote</button></div><div class="r-chips" id="swapTags" role="group" aria-label="Tags"></div><div class="small" id="swapNote"></div><div class="r-list" id="swapRows"></div>' +
    "</div></div>" + (past ? '<div class="form-foot sticky-foot"><button class="btn btn-primary" type="button" data-pastadd="1" id="pastBtn">Add the ticked lines</button></div>' : ""));
  swapState = { id: id || "", job: job, q: "", mode: mode, cat: !o.onlyQ && cs && cs.cats[0] ? cs.cats[0] : "", tags: [], rows: lineRows(l), onlyQ: o.onlyQ || "", sel: {} };
  dlg.classList.add("wide"); dlg.classList.add("w1-xl"); renderSwapRows();
}
function renderSwapRows() {
  var s = swapState, l = s.id ? itemById(s.id) : null, q = s.q.toLowerCase(), past = s.mode === "past", add = s.mode === "add";
  var base = s.rows.filter(function (r) { return !s.onlyQ || r.q.id === s.onlyQ; });
  var inCat = function (r) { return !s.cat || (r.s && r.s.cats.indexOf(s.cat) >= 0); };
  var cats = {}; base.forEach(function (r) { (r.s ? r.s.cats : []).forEach(function (c) { cats[c] = (cats[c] || 0) + 1; }); });
  var cs = document.getElementById("swapCats");
  if (cs) cs.innerHTML = '<button type="button" class="r-si' + (s.cat ? "" : " on") + '" data-swapcat=""><span>All quote lines</span><span class="n">' + base.length + "</span></button>" + Object.keys(cats).sort().map(function (c) { return '<button type="button" class="r-si' + (s.cat === c ? " on" : "") + '" data-swapcat="' + esc(c) + '"><span>' + esc(c) + '</span><span class="n">' + cats[c] + "</span></button>"; }).join(""); var onC = cs && cs.querySelector(".r-si.on"); if (onC && cs.scrollWidth > cs.clientWidth + 4) cs.scrollLeft = Math.max(0, onC.offsetLeft - cs.offsetLeft - 24);
  var tg = {}; base.filter(inCat).forEach(function (r) { r.tags.forEach(function (t) { tg[t] = (tg[t] || 0) + 1; }); });
  s.tags = s.tags.filter(function (t) { return tg[t]; });
  var te = document.getElementById("swapTags"); if (te) te.innerHTML = Object.keys(tg).sort().map(function (t) { var on = s.tags.indexOf(t) >= 0; return '<button type="button" class="r-chip tag' + (on ? " on" : "") + '" data-swaptag="' + esc(t) + '" aria-pressed="' + on + '">' + esc(t) + ' <span class="n">' + tg[t] + "</span>" + (on ? "<i class=i-x></i>" : "") + "</button>"; }).join("");
  var qe = document.getElementById("swapQ"); if (qe) qe.placeholder = "Search " + (s.cat || "all quote lines");
  var rows = base.filter(function (r) { return inCat(r) && s.tags.every(function (t) { return r.tags.indexOf(t) >= 0; }) && (!q.trim() || hasWords((r.sup + " " + r.what + " " + r.q.ref + " " + qJobName(r.q) + " " + r.tags.join(" ") + " " + (r.s ? r.s.cats.join(" ") : "")).toLowerCase(), q.trim())); });
  var note = document.getElementById("swapNote"); if (note) note.innerHTML = s.onlyQ ? 'Showing the quote just added. <button class="crumb small" type="button" data-swapall="1">Show every quote line</button>' : rows.length + " quote line" + (rows.length === 1 ? "" : "s") + (l && rows.some(function (r) { return r.match; }) ? ", nearest to this item first" : ", newest first");
  var tb = document.getElementById("swapRows"); if (!tb) return;
  var shown = rows.slice(0, s.all ? rows.length : 40);
  tb.innerHTML = (shown.length ? '<div class="v9b-rh"><span></span><span>Supplier and line</span><span class="num">Unit price</span><span class="num">' + (past ? "How many" : "Cost for this item") + "</span><span></span></div>" : "") + shown.map(function (r) {
    var i = s.rows.indexOf(r), fx = isForeign(r.q.cur), sel = s.sel[r.key] || {};
    var act = r.now ? "" : past ? '<label class="tick"><input type="checkbox" data-pastsel="' + r.key + '"' + (sel.on ? " checked" : "") + ' aria-label="Add ' + esc(r.what) + '"> Add</label>' : add ? '<button class="btn btn-sm" type="button" data-swapadd="' + i + '" aria-label="Add the price from ' + esc(r.sup) + '">Add</button>' : r.cost === null ? "" : '<button class="btn btn-sm" type="button" data-swapuse="' + i + '" aria-label="Use ' + esc(r.sup) + '">Use</button>', J2 = r.q.job && J(r.q.job), F2 = function (x) { return "<span>" + x + "</span>"; };
    var col3 = past ? (r.ln ? '<span class="plabel">How many </span><input class="inp w1-xs" data-pastqty="' + r.key + '" value="' + esc(sel.qty === undefined ? (typeof r.ln.qty === "number" ? r.ln.qty : "") : sel.qty) + '" placeholder="How many" inputmode="decimal" aria-label="How many of ' + esc(r.what) + '">' : '<span class="small">as 1 lot</span>')
      : '<span class="plabel">Cost for this item </span>' + (r.cost === null ? '<span class="small">no rate</span>' : "<b>" + money(r.cost) + "</b>") + (canMoney() && r.margin !== null ? '<span class="small v9b-n2' + (r.margin < 0 ? " bad-text" : "") + '">margin ' + money(r.margin) + "</span>" : "");
    var ix = shown.indexOf(r), dv = l && ix > 0 && !r.match && shown[ix - 1].match ? '<div class="r-div small">Other prices, not for this item</div>' : ""; return dv + '<div class="r-row' + (r.now ? " on" : "") + '">' + mono(r.sup) + '<div class="w"><div class="k-row"><b class="r-name">' + esc(r.sup) + "</b>" + (r.now ? '<span class="badge badge-good"><i class=i-check></i>In use</span>' : "") + (r.used && !r.now ? '<span class="badge badge-muted">Used</span>' : "") + (r.q.check ? '<span class="badge badge-warn">To check</span>' : "") + (r.expired ? '<span class="badge badge-bad">Expired</span>' : "") + ((r.s && r.s.madeUp) || r.q.madeUp ? '<span class="badge badge-muted">Sample</span>' : "") + "</div>" +
      '<div class="v9b-rw">' + esc(cap(r.what)) + '</div><div class="small v9b-fs">' + F2(esc(QKINDS[r.q.kind] || "Quote") + (r.q.date ? ", " + esc(monthYear(r.q.date)) : "")) + (J2 ? jobLabel(r.q.job) : qJobName(r.q) ? F2(esc(qJobName(r.q))) : "") + F2(QRESULT[r.result]) + "</div>" +
      (r.min !== null ? '<div class="small bad-text">Minimum order ' + r.min + ", this is for " + r.qty + "</div>" : "") + "</div>" +
      '<span class="num r-rate"><span class="plabel">Unit price </span>' + (r.q.cur !== HC() ? esc(r.q.cur) + " " : "") + price4(r.up) + (r.unit ? '<span class="small v9b-n2">a ' + esc(r.unit) + (r.times ? " \u00d7 " + r.times + (r.tw ? " " + esc(r.tw) : "") : "") + "</span>" : r.times ? '<span class="small v9b-n2">\u00d7 ' + r.times + (r.tw ? " " + esc(r.tw) : "") + "</span>" : "") + (fx ? '<span class="small v9b-n2">' + esc(r.q.cur) + " 1 = " + esc(HC()) + " " + r.q.rate + "</span>" : "") + "</span>" +
      '<span class="num r-mar">' + col3 + '</span><span class="r-act">' + act + "</span></div>";
  }).join("") || '<div class="empty"><i class=i-search></i><b>No quote line matches</b><span>Pick All quote lines, take a tag off, or add a new quote.</span></div>';
  if (rows.length > shown.length) tb.insertAdjacentHTML("beforeend", '<button class="crumb small k-link" type="button" data-swapmore="1" style="padding:8px 12px">Show all ' + rows.length + "</button>");
  pastCount();
}
function pastCount() { var b = document.getElementById("pastBtn"); if (!b || !swapState) return; var n = Object.keys(swapState.sel).filter(function (k) { return swapState.sel[k].on; }).length; b.textContent = n ? "Add " + n + " line" + (n === 1 ? "" : "s") + " to the job" : "Add the ticked lines"; }
function pushCost(l, c) { l.costs.push(c); tickOrAdd(l.card && cardById(l.card), /quote/i, "Price in from " + supName(c), l.id, "quote"); }
function swapAdd(i) {
  var r = swapState.rows[i], id = swapState.id, l = itemById(id); swapState = null;
  save(); var c = costFromLine(r.q, r.ln, r.qty); pushCost(l, c);
  hist(l, "Price added from " + qName(r.q) + ": " + c.w + ", " + money(clCost(c)));
  if (!picked(l)) { l.pick = c.id; hist(l, "Picked " + supName(c) + ", " + money(clCost(c))); }
  renderAll(); itemDlg(id, { q: c.id, focus: "qty" });
  toast(r.sup + "'s price was copied to " + sn(l) + ". Check the copy; the quote on file stays as it is.");
}
function swapUse(i) {
  var r = swapState.rows[i], l = itemById(swapState.id), keep = linePrice(l), old = picked(l), oldSup = old ? supName(old) : "no supplier";
  var go2 = function (why) {
    save(); var c = costFromLine(r.q, r.ln, r.qty); if (why) c.note = why;
    pushCost(l, c); l.pick = c.id;
    if (old && !isLocked(l) && !hasOpts(l)) { l.price = keep === undefined ? null : keep; l.priceAuto = false; l.basis = "price"; }
    if (l.ov !== null && l.ov !== undefined) { hist(l, "Typed cost " + money(l.ov) + " cleared, so the new supplier's cost counts"); l.ov = null; }
    hist(l, (old ? "Supplier changed from " + oldSup + " to " + r.sup + (why ? ": " + why : "") : "Picked " + r.sup) + ". Our cost now " + money(lineCost(l)) + ", copied from " + qName(r.q));
    var c2 = l.card && cardById(l.card); if (old && c2 && c2.list !== ARCH) c2.steps.push({ t: "Supplier changed to " + r.sup + " (was " + oldSup + ")" + (why ? ": " + why : ""), done: true, who: state.who, due: TODAY(), item: l.id, act: "swap" });
    closeDlg(); openLines[l.id] = true; renderAll(); toast(sn(l) + ": now " + r.sup + ". Cost " + money(lineCost(l)) + ", copied from the quote; it keeps that source.");
  };
  if (!old || !l.booked) { go2(""); return; }
  formDlg("Use " + esc(r.sup) + " for " + esc(sn(l)), (canMoney() ? "The client price stays at " + (keep === null || keep === undefined ? "not set" : esc(cp(keep, l.job))) + ". " : "") + "Our cost becomes " + money(r.cost) + (canMoney() && r.margin !== null ? ", margin " + money(r.margin) : "") + ". " + esc(oldSup) + "'s price stays on file.", [
    { k: "why", label: "Reason for the change", req: true, ph: "The first supplier is not free that day" }], "Use " + r.sup, function (x) { go2(x.why); });
}
/* Add from past quotes: each ticked line becomes an item on the job, with its cost line copied from the quote */
function pastAdd() {
  var s = swapState, keys = Object.keys(s.sel).filter(function (k) { return s.sel[k].on; });
  if (!keys.length) { toast("Tick at least 1 line first.", true); return; }
  var picks = [];
  for (var i = 0; i < keys.length; i++) {
    var r = s.rows.filter(function (x) { return x.key === keys[i]; })[0], qty = r.ln ? num(s.sel[keys[i]].qty === undefined ? (typeof r.ln.qty === "number" ? r.ln.qty : "") : s.sel[keys[i]].qty) : 1;
    if (qty === null || qty <= 0) { toast("Type how many for: " + r.what + ".", true); return; }
    picks.push({ r: r, qty: qty });
  }
  save(); var mks = [];
  picks.forEach(function (pk) {
    var r = pk.r, c = costFromLine(r.q, r.ln, pk.qty), cat = r.s && r.s.cats[0] ? r.s.cats[0] : guessCat(r.ln ? r.ln.d : ""), rule = catRule(cat), mk = houseMark(s.job, false, rule); if (mks.indexOf(mk + "%") < 0) mks.push(mk + "%");
    var l = newItem(s.job, { n: r.ln ? r.ln.d : qName(r.q), qn: pk.qty, unit: c.unit, times: c.times, tw: c.tw || "", basis: "markup", markup: mk, priceAuto: true, pick: c.id, costs: [c], cat: cat }); if (rule) l.mkRule = rule;
    hist(l, "Added from past quotes: " + qName(r.q));
    var fd = D.items.filter(function (x) { return x.st === "dropped"; })[0];
    D.items.splice(fd ? D.items.indexOf(fd) : D.items.length, 0, l);
  });
  var job = s.job; closeDlg(); state.tab = "quotes"; if (state.view !== "job" || state.job !== job) go("job", { job: job }); else renderAll();
  toast(picks.length + " item" + (picks.length === 1 ? "" : "s") + " added, waiting for the client's yes, each with its cost line" + (canMoney() ? " and a mark-up of " + mks.join(" or ") : "") + ". None has a task yet.");
}
/* unticking a linked step on a task asks why, then moves the item back the same way the item pop-up does */
function untickForm(l, act, cid) {
  var msg = backForm(l, act === "yes" ? "quoted" : "confirmed", function () { openDlg(cardDetail(cid)); });
  if (msg) toast(msg, true);
}

/* ---------- moving an item on ---------- */
/* the deposit question is asked only on a job whose payment terms hold a deposit */
function depCleared(job) { var c = depCheck(job); return !c || checkDone(job, c) || ckUnknown(job, c); }
/* the answer comes from the client's payments, and this person's page was not told it: not known is not the same as not paid */
function ckUnknown(k, c) { return !!c.auto && !c.manual && !!autoCheck(k, c).unknown; }
function lineAction(id, act, after) {
  if (cnGo(id)) return;
  var l = itemById(id), q = picked(l);
  if (act === "yes") {
    if (l.st === "dropped") { toast(l.n + " is dropped. Bring it back first.", true); return; }
    var p = linePrice(l), io = insteadOf(l);
    if (io && holds(io)) { toast('The client said yes to "' + io.n + '" already. Undo that yes first, or add this item as a swap.', true); return; }
    if (rivalHeld(l)) { toast(rivalHeld(l), true); return; }
    if (hasOpts(l) && !optOf(l)) { toast("Pick the option the client chose first: open the item and mark it Picked.", true); openLines[id] = true; renderJob(); return; }
    if (p === null || p === undefined) { itemDlg(id, { focus: "price" }); err("Set the client price before the client's yes."); return; }
    formDlg("Client said yes: " + esc(l.n), (canMoney() ? (isPct(l) ? "The price is " + esc(cp(p, l.job)) + " now and follows its lines until the paper is signed. " : "The price locks at " + esc(cp(p, l.job)) + ". ") : "") + "Its card moves to " + esc(LR("do")) + (noSup(l) ? "." : " so it gets booked.") + (io ? " " + esc(sn(io)) + " is dropped, as this one takes its place." : "") + esc(offSay(l)) + esc(rivalSay(l)) + (l.g === "change" && !l.direct && !l.nc && !l.cn && (!l.prov || handsBack(l)) ? " The item stays red until the client signs for it." : ""), [
      { k: "how", label: "How did the client say yes?", req: true, ph: "Name, email, date and time" },
      { k: "date", label: "Date", type: "date", value: TODAY(), req: true },
      { k: "file", label: "Proof (email or screenshot)", type: "file" }], "Save: client said yes", function (v) {
        save(); var rs = rivalSay(l), c = markYes(l, v.how, v.date, v.file);
        closeDlg(); openLines[id] = true; renderAll(); if (after) after(); toast(l.n + ": confirmed." + (c ? " Its task is in " + LR("do") + "." : " It has no task: make one from the item.") + rs);
      });
  } else if (act === "book") {
    if (l.st === "dropped") { toast(l.n + " is dropped. Bring it back first.", true); return; }
    if (lineCost(l) === null) { itemDlg(id, { focus: "cost" }); err("Type the cost, or add a supplier's quote on the Supplier prices tab."); return; }
    var fields = [{ k: "sup", label: "Supplier", value: q ? supName(q) : "Typed cost", ro: true }, { k: "date", label: "Booked on", type: "date", value: TODAY(), req: true },
      { k: "terms", label: "Deposit, due date and cancellation terms", type: "textarea", ph: "50% deposit due 30 Dec; free cancellation until 4 Jan" }, { k: "file", label: "Booking confirmation", type: "file" }];
    if (!depCleared(l.job)) fields.push({ k: "exc", label: "The client's deposit has not cleared. Why book now?", req: true, ph: "Supplier holds the date only until Friday" });
    formDlg("Mark " + esc(sn(l)) + " booked", (hasDeposit(J(l.job)) ? "Book in writing after the client's deposit has cleared." : "Book in writing.") + (isBare(l) ? '<span class="x-bk"><i class=i-warn></i><span>The client has not signed for this item. If you book it now and they do not pay, we pay.</span></span>' : papState(l) === "unknown" ? '<span class="x-bk"><i class=i-warn></i><span>It is not known if a signed paper covers this item. Ask someone who sees client prices before you book it.</span></span>' : ""), fields, "Save: booked", function (v) {
      save(); markBooked(l, v.date, v.terms, v.file, v.exc);
      closeDlg(); openLines[id] = true; renderAll(); if (after) after(); toast(l.n + ": booked.");
    });
  } else if (act === "invoice") supInvForm("new", { item: id, back: after });
  else if (act === "paid") { var v0 = invs(l).filter(invOpen)[0]; if (!v0) { toast("Every invoice on this item is paid.", true); return; } supPayForm(v0.id, "new", after); }
  else if (act === "drop") {
    var pw = l.g === "signed" ? "quotation" : "variation order";
    formDlg("Drop: " + esc(l.n), "It moves to Dropped and stays on the page for the record. You can bring it back." + esc(onSigned(l) ? "" : backSay(l)), [{ k: "why", label: "Why", req: true, ph: "Client: not needed, email 22 Dec" }].concat(onSigned(l) && !l.nc ? [{ k: "credit", label: "Also add a change line that takes it off the signed " + pw, type: "checkbox", value: true, hint: "It is on the signed " + pw + ", so it stays on the client's bill until the client agrees to a change. The change line waits for the client's yes and goes on the " + (l.g === "signed" ? "" : "next ") + "variation order." }] : []), "Save: drop it", function (v) {
      save(); var shared = dropItem(l, v.why); putBack(l); if (onSigned(l) && v.credit && !takerOf(l.id)) creditLineFor(l, "remove");
      closeDlg(); renderAll(); toast(l.n + ": dropped." + (shared ? " Its card stays open for the other items on it." : ""));
    });
  } else if (act === "restore") {
    var noR = noRestore(l); if (noR) { toast(noR, true); return; }
    save(); restoreItem(l); l.removedBy = ""; if (clearsOff(l) && isYes(l)) takeOff(l);
    openLines[id] = true; renderAll(); toast(l.n + ": brought back to " + ST[l.st] + ".");
  }
}

/* ---------- client money ---------- */
/* the difference between what should come in and what came in, worked out, never typed */
/* ---------- KPI detail pop-ups ---------- */
function kpiDetail(k) {
  if (!canMoney() && k !== "cost") return head("Not shown for your sign-in") + '<div class="empty"><i class=i-lock></i>Client prices, margin and client money are shown to Admins, and to Staff who have the tick under Settings, People.</div>';
  if (k === "price") return priceDetail(); if (k === "cost") return costDetail(); if (k === "margin") return marginDetail(); if (k === "money") return moneyDetail();
}

/* ---------- jobs: add, edit, stages, checks ---------- */
/* ---------- warnings: seen, resolved, rules ---------- */
function seenDlg() {
  var k = state.job, seen = problems(k).filter(function (p) { return p.seen; }), res = (D.notes[k] || []).filter(function (n) { return n.attn && n.resolved && !n.removed; }), off = Object.keys(J(k).ruleOff || {});
  var row = function (a, b, btn) { return '<div class="sub-row a-row"><span class="grow"><span>' + a + '</span><span class="small">' + b + "</span></span>" + btn + "</div>"; };
  openDlg(head("Seen and resolved " + jobLabel(k)) + (seen.length + res.length + off.length ? '<div class="sub-rows">' +
    off.map(function (n) { var o = J(k).ruleOff[n]; return row("<b>" + esc(n) + "</b>: does not apply to this job", "Switched off " + dShort(o.date) + " by " + esc(PL(o.who)) + ": " + esc(o.why), canRuleOff(k) ? '<button class="btn btn-sm" type="button" data-ruleon="' + esc(n) + '">Switch on again</button>' : ""); }).join("") +
    seen.map(function (p) { return row(p.t, (p.seen.until ? "Remind on " + dShort(p.seen.until) + ", set " : "Seen ") + dShort(p.seen.date) + " by " + esc(p.seen.who) + ": " + esc(p.seen.note), '<button class="btn btn-sm" type="button" data-unseen="' + esc(p.key) + '">' + (p.seen.until ? "Bring back now" : "Reopen") + "</button>"); }).join("") +
    res.map(function (n) { return row('<span class="w4-pre">' + esc(n.t) + "</span>", "Resolved" + (n.resolved.date ? " " + dShort(n.resolved.date) : "") + (n.resolved.who ? " by " + esc(PL(n.resolved.who)) : "") + (n.resolved.why ? ": " + esc(n.resolved.why) : ""), '<button class="btn btn-sm" type="button" data-wreopen="' + n.id + '">Reopen</button>'); }).join("") + "</div>" : '<div class="empty"><i class=i-eye></i>Nothing is marked seen or resolved yet.</div>'));
}
function rulesDlg() {
  var off = (J(state.job) || {}).ruleOff || {};
  openDlg(head("How Needs attention is picked", "The day counts are under Settings, Rules.") + '<div class="table-wrap"><table class="a-rules"><tr><th>Rule</th><th>Shows when</th></tr>' + RULES.map(function (r, i) { return i === ruleNo("Low margin") && (!canMoney() || houseRate("marginWarn") === null) ? "" : "<tr><td>" + esc(r[0]) + (off[r[0]] ? ' <span class="badge badge-muted">off for this job</span>' : "") + "</td><td>" + esc(ruleText(i)) + "</td></tr>"; }).join("") + "</table></div>");
}

/* ---------- people, suppliers, data, closed jobs ---------- */
/* ---------- Settings: Rules, Lists, People, Data file ----------
   Rules is a form with 1 Save. Lists, People and Data file save each action as it is made. Admins only. */
function setTabs(on) {
  return '<div class="tabs dlg-tabs c8-stabs" role="tablist">' + [["rules", "Rules"], ["lists", "Lists"], ["people", "People"], ["data", "Data file"]].map(function (t) { return '<button class="tab' + (t[0] === on ? " is-active" : "") + '" type="button" role="tab" aria-selected="' + (t[0] === on) + '" data-settab="' + t[0] + '">' + t[1] + "</button>"; }).join("") + "</div>";
}
var RULE_KEYS = ["companyName", "homeCur", "gstRate", "svcRate", "markup", "markupHotel", "markupChange", "marginWarn", "priceRoundTo", "noFrom", "noFromVo", "quoteWarnDays", "payWarnDays", "orderWarnDays", "nearEventDays", "proofHours", "invoiceDueDays"];
var RULE_PCT = { gstRate: "GST rate", svcRate: "Usual service charge", markup: "Usual mark-up" };
/* these 3 count only once a number is saved */
var RULE_OPT = { markupHotel: "Mark-up on hotel lines", markupChange: "Mark-up after signing", marginWarn: "Warn when a margin is under" };
/* the last number of ours that was used outside the app: the app goes on from there */
var RULE_NO = { noFrom: "Last quotation number", noFromVo: "Last variation order number" };
var RULE_DAYS = { quoteWarnDays: "Days before a quote runs out", payWarnDays: "Days before a supplier invoice is due", orderWarnDays: "Days before an order-by date", nearEventDays: "Days before the event", proofHours: "Hours for a proof", invoiceDueDays: "Default invoice payment terms" };
var setBypass = false;
function rulesVals() { var v = {}; RULE_KEYS.forEach(function (k) { var el = document.getElementById("d_" + k); if (el) v[k] = el.value.trim(); }); return v; }
function rulesDirty() { if (!dlg.open || !dlg.querySelector("[data-rulesform]")) return false; var v = rulesVals(); return RULE_KEYS.some(function (k) { return k in v && v[k] !== (D.settings[k] === undefined || D.settings[k] === null ? "" : String(D.settings[k])); }); }
/* leaving the Rules tab with changes typed: save, discard or stay */
function rulesGuard(next) {
  if (setBypass || !rulesDirty()) return false;
  state.setNext = next; var bar = document.getElementById("setAsk"); if (bar) { bar.hidden = false; var b = bar.querySelector("button"); if (b) b.focus(); }
  return true;
}
/* fix run A: once a job, a quote or an invoice exists, its amounts are in the home currency, so the currency stays */
function homeHeld() { return !!(Object.keys(D.jobs).length || D.quotes.length || D.supInv.length || Object.keys(D.clientMoney).some(function (k) { return D.clientMoney[k].invoices.length; })); }
function saveRules() {
  var v = rulesVals(), st = D.settings, k, n;
  if (!v.companyName) return err("Fill in: Company name."), false;
  for (k in RULE_PCT) { n = num(v[k]); if (n === null || n < 0 || n > 100) return err(RULE_PCT[k] + " is a percent from 0 to 100, such as 9."), false; }
  for (k in RULE_OPT) { n = num(v[k]); if (v[k] !== "" && (n === null || n < 0 || n > 100)) return err(RULE_OPT[k] + " is a percent from 0 to 100, or blank."), false; }
  for (k in RULE_NO) { v[k] = v[k].replace(/^BC(Q|VO)-/i, ""); if (v[k] !== "" && !/^\d{2}00(1[0-2]|[1-9])([0-4]\d|50)$/.test(v[k])) return err(RULE_NO[k] + " is year, 00, month and a number up to 50, such as 26001204."), false; }
  for (k in RULE_DAYS) { n = num(v[k]); if (n === null || n < 0 || n !== Math.floor(n)) return err(RULE_DAYS[k] + " takes a whole number of 0 or more."), false; }
  if (v.homeCur !== st.homeCur && homeHeld()) return err("The home currency is locked: jobs, quotes or invoices are already saved in " + st.homeCur + "."), false;
  save();
  var oldGst = st.gstRate;
  st.companyName = v.companyName; st.homeCur = v.homeCur; st.priceRoundTo = num(v.priceRoundTo);
  Object.keys(RULE_PCT).concat(Object.keys(RULE_DAYS)).forEach(function (x) { st[x] = num(v[x]); });
  Object.keys(RULE_OPT).forEach(function (x) { if (v[x] === "") delete st[x]; else st[x] = num(v[x]); });
  Object.keys(RULE_NO).forEach(function (x) { if (v[x] === "") delete st[x]; else st[x] = v[x]; });
  err(""); renderAll(); toast("Rules saved." + (st.gstRate !== oldGst ? " Quotes and invoices already saved keep " + oldGst + "%; new ones take " + st.gstRate + "%." : "")); return true;
}
var LISTS = [["groups", "Types of job", "The headings of the quotes table on every job, in this order."], ["categories", "Categories", "What an item or a supplier is. Each one sits under a type of job."], ["units", "Units", "What a quantity counts."], ["currencies", "Currencies", "Every currency box picks from this list."], ["kinds", "Kinds of work", "The first words of a task title, and the steps that a card of that kind gets."], ["eventKinds", "Kinds of event", "What kind of event a job is."], ["fileKinds", "Kinds of file", "What a file or a link is."]];
/* fix run A */
function paperLinesAll() { var out = []; Object.keys(D.clientMoney).forEach(function (k) { (D.clientMoney[k].signed || []).forEach(function (p) { out = out.concat(p.lines || []); }); }); return out; }
function listPills(on) {
  var pill = function (k, label, n) { return '<button type="button" class="wkind' + (k === on ? " on" : "") + '" data-setlist="' + k + '" aria-pressed="' + (k === on) + '">' + label + '<span class="e-pn">' + n + "</span></button>"; };
  return '<div class="w1-pills" role="group" aria-label="Which list">' + LISTS.map(function (x) { return pill(x[0], x[1], D.options[x[0]].filter(function (o) { return !o.off; }).length); }).join("") + pill("clients", "Clients", Object.keys(D.clients).filter(function (c) { return !D.clients[c].madeUp || sampleOn(); }).length) + "</div>";
}
function clientJobs(c) { return Object.keys(D.jobs).filter(function (k) { return D.jobs[k].client === c; }).length; }
function clientNamed(n, skip) { return Object.keys(D.clients).some(function (c) { return c !== skip && D.clients[c].name.toLowerCase() === n.toLowerCase(); }); }
/* clients are records, not names on a list: a rename shows on every job at once, and one with a job cannot be deleted */
function clientsList(top) {
  var ids = Object.keys(D.clients).filter(function (c) { return !D.clients[c].madeUp || sampleOn(); }).sort(function (a, b) { return D.clients[a].name.localeCompare(D.clients[b].name); });
  openDlg(top + listPills("clients") + '<div class="small e-say">The companies we work for.' + itip("Each change here is saved as you make it. A client can be deleted only when no job uses it.") + "</div>" +
    (ids.length ? '<div class="e-list">' + ids.map(function (c) {
      var x = D.clients[c], n = clientJobs(c);
      return '<div class="w1-lrow e-lr"><span class="w1-ln1"><b>' + esc(x.name) + "</b>" + (x.madeUp ? '<span class="badge badge-muted">Sample</span>' : "") + '</span><span class="small e-lu">' + (n ? n + " job" + (n === 1 ? "" : "s") : "Not used") + '</span><span class="w1-lacts">' + icoBtn("edit", 'data-clren="' + c + '"', "Rename", x.name) + icoBtn("trash", 'data-cldel="' + c + '"' + (n ? " disabled" : ""), n ? "A job uses it, so it stays" : "Delete", x.name, "e-del") + "</span></div>";
    }).join("") + "</div>" : '<div class="empty"><i class=i-brief></i><span>No clients yet.</span></div>') +
    '<div class="inrow w1-ladd"><input class="inp" id="clientNew" placeholder="Add to clients" aria-label="New client"><button class="btn" type="button" data-cladd="1"><i class=i-plus></i>Add</button></div><div class="err" id="formErr"></div>');
  dlg.classList.add("wide");
}
function clientClick(t) {
  var x;
  if (t.closest("[data-cladd]")) {
    var nm = document.getElementById("clientNew").value.trim(); if (!nm) return err("Type a name first."), true;
    if (clientNamed(nm)) return err(nm + " is already on this list."), true;
    save(); D.clients[nid("cl")] = { name: nm, note: "" }; renderAll(); dataDlg("lists"); document.getElementById("clientNew").focus(); toast(nm + " added."); return true;
  }
  if ((x = t.closest("[data-cldel]"))) { var c = x.dataset.cldel, gone = D.clients[c]; if (!gone || clientJobs(c)) return true; save(); delete D.clients[c]; renderAll(); dataDlg("lists"); toast(gone.name + " deleted."); return true; }
  if ((x = t.closest("[data-clren]"))) {
    var id = x.dataset.clren, r = D.clients[id], n = clientJobs(id);
    formDlg("Rename " + esc(r.name), n ? "The " + n + " job" + (n === 1 ? "" : "s") + " of this client show" + (n === 1 ? "s" : "") + " the new name." : "", [{ k: "name", label: "Name", value: r.name, req: true }], "Save", function (v) {
      if (clientNamed(v.name, id)) return v.name + " is already on this list.";
      save(); r.name = v.name; renderAll(); dataDlg("lists"); toast("Renamed.");
    });
    backTo(function () { dataDlg("lists"); }); return true;
  }
  return false;
}
/* end of fix run A */
function listUses(k, n) {
  if (k === "groups") return D.options.categories.filter(function (c) { return c.g === n; }).length;
  if (k === "categories") return Object.keys(D.suppliers).filter(function (x) { return D.suppliers[x].cats.indexOf(n) >= 0; }).length + D.items.filter(function (l) { return l.cat === n; }).length;
  if (k === "units") return sum(D.quotes, function (q) { return q.lines.filter(function (l) { return l.unit === n; }).length; }) + allQuotes().filter(function (o) { return o.q.unit === n; }).length + D.items.filter(function (l) { return l.unit === n; }).length + paperLinesAll().filter(function (x) { return x.unit === n; }).length;
  if (k === "currencies") return (D.settings.homeCur === n ? 1 : 0) + D.quotes.filter(function (q) { return q.cur === n; }).length + allQuotes().filter(function (o) { return o.q.cur === n; }).length + Object.keys(D.jobs).filter(function (x) { return D.jobs[x].cur === n; }).length + Object.keys(D.suppliers).filter(function (x) { return D.suppliers[x].cur === n; }).length + D.supInv.filter(function (v) { return v.cur === n; }).length + sum(Object.keys(D.clientMoney), function (x) { return D.clientMoney[x].invoices.filter(function (v) { return v.cur === n; }).length; });
  if (k === "kinds") return D.cards.filter(function (c) { return c.title.indexOf(n + ":") === 0; }).length + (D.template.itemKind === n ? 1 : 0) + ((kindRec(n) || {}).auto ? 1 : 0) + (D.template.starters || []).filter(function (x) { return x.kind === n; }).length;
  if (k === "fileKinds") return allFiles().filter(function (f) { return f.kind === n; }).length;
  return Object.keys(D.jobs).filter(function (x) { return D.jobs[x].kind === n; }).length;
}
function listRename(k, a, b) {
  if (k === "groups") D.options.categories.forEach(function (c) { if (c.g === a) c.g = b; });
  if (k === "categories") { Object.keys(D.suppliers).forEach(function (x) { var c = D.suppliers[x].cats, i = c.indexOf(a); if (i >= 0) c[i] = b; }); D.items.forEach(function (l) { if (l.cat === a) l.cat = b; }); }
  if (k === "units") { D.quotes.forEach(function (q) { q.lines.forEach(function (l) { if (l.unit === a) l.unit = b; }); }); allQuotes().forEach(function (o) { if (o.q.unit === a) o.q.unit = b; }); D.items.forEach(function (l) { if (l.unit === a) { l.unit = b; l.qty = qtyText(l); } }); paperLinesAll().forEach(function (x) { if (x.unit === a) x.unit = b; }); }
  if (k === "currencies") { if (D.settings.homeCur === a) D.settings.homeCur = b; D.quotes.forEach(function (q) { if (q.cur === a) q.cur = b; }); allQuotes().forEach(function (o) { if (o.q.cur === a) o.q.cur = b; }); Object.keys(D.jobs).forEach(function (x) { if (D.jobs[x].cur === a) D.jobs[x].cur = b; }); Object.keys(D.suppliers).forEach(function (x) { if (D.suppliers[x].cur === a) D.suppliers[x].cur = b; }); D.supInv.forEach(function (v) { if (v.cur === a) v.cur = b; }); Object.keys(D.clientMoney).forEach(function (x) { D.clientMoney[x].invoices.forEach(function (v) { if (v.cur === a) v.cur = b; }); }); }
  if (k === "kinds") { var kr = kindRec(a); if (kr && kr.steps) kr.steps = kindIds(kr); D.cards.forEach(function (c) { if (c.title.indexOf(a + ":") === 0) c.title = b + c.title.slice(a.length); }); if (D.template.itemKind === a) D.template.itemKind = b; (D.template.starters || []).forEach(function (x) { if (x.kind === a) x.kind = b; }); }
  if (k === "fileKinds") allFiles().forEach(function (f) { if (f.kind === a) f.kind = b; });
  if (k === "eventKinds") Object.keys(D.jobs).forEach(function (x) { if (D.jobs[x].kind === a) D.jobs[x].kind = b; });
}
/* ---------- Settings, Lists, Kinds of work: 1 kind opened ----------
   Every change is saved as it is made. A text box is not drawn again after a change, so a press on the next button is never lost. */
var DUE_WORDS = [["", "No usual deadline"], ["first-", "days before the event starts"], ["last+", "days after the event ends"], ["won+", "days after the job is won"], ["first+", "days after the event starts"], ["last-", "days before the event ends"], ["won-", "days before the job is won"]];
function dueKind(r) { return r ? r.from + (r.days < 0 || (!r.days && r.from === "first") ? "-" : "+") : ""; }
function kindEdit(top, o) {
  var due = dueKind(o.due), st = kindIds(o), f = function (k, lab, val, ph, more) { return '<label class="st-f' + (more || "") + '"><span class="k-lab">' + lab + '</span><input class="inp" data-kf="' + k + '" value="' + esc(val || "") + '" placeholder="' + ph + '"' + (k === "g" ? ' list="stHeads"' : "") + "></label>"; };
  var heads = []; D.options.kinds.forEach(function (x) { if (x.g && heads.indexOf(x.g) < 0) heads.push(x.g); });
  openDlg(top + '<div class="st-kind" data-kind="' + esc(o.n) + '"><button class="crumb" type="button" data-kback="1"><i class=i-left></i>Kinds of work</button><h3>' + esc(o.n) + '</h3>' +
    '<div class="st-fs">' + f("w", "What it is", o.w, "Anything a designer makes and a client approves") + f("g", "Heading in the pick list", o.g, "Design and print") + f("words", "Words that suggest it", kindHints(o).join(", "), "banner, badge, backdrop") +
    '<div class="st-f"><span class="k-lab">Usual deadline</span><span class="k-row st-due"><input class="inp" data-kf="days" inputmode="numeric" aria-label="Number of days" value="' + (o.due ? Math.abs(o.due.days || 0) : "") + '"' + (due ? "" : " hidden") + '><select class="sel" data-kf="from" aria-label="Usual deadline">' + optsHtml(DUE_WORDS.filter(function (d, i) { return i < 4 || d[0] === due; }), due) + "</select></span></div></div>" +
    '<datalist id="stHeads">' + heads.map(function (h) { return '<option value="' + esc(h) + '">'; }).join("") + "</datalist>" +
    '<div class="st-h"><b>Steps</b><span class="small">Cards already open do not change.</span></div>' +
    (st.length ? '<div class="st-steps">' + st.map(function (s, i) {
      var at = ' data-kid="' + esc(s.id) + '"', nm = esc(s.t || "step " + (i + 1));
      return '<div class="st-row"><span class="small st-n">' + (i + 1) + '</span><input class="inp" data-ks="t"' + at + ' value="' + esc(s.t || "") + '" aria-label="Words of step ' + (i + 1) + '"><span class="w1-lacts">' +
        icoBtn("arrow-up", 'data-kmv="' + esc(s.id) + ':-1"' + (i ? "" : " disabled"), "Move up", s.t) + icoBtn("arrow-down", 'data-kmv="' + esc(s.id) + ':1"' + (i < st.length - 1 ? "" : " disabled"), "Move down", s.t) + icoBtn("trash", 'data-kdel="' + esc(s.id) + '"', "Delete", s.t, "e-del") + '</span><div class="st-opts">' +
        '<select class="sel" data-ks="r"' + at + ' aria-label="Who does it: ' + nm + '">' + optsHtml([["", "Owner"], ["lead", "Job's lead"], ["money", "Sees prices"]], s.r === "lead" || s.r === "money" ? s.r : "") + "</select>" +
        '<select class="sel" data-ks="y"' + at + ' aria-label="Is it a yes: ' + nm + '">' + optsHtml([["", "Not a yes"], ["us", "Our yes"], ["client", "Client's yes"]], s.y || "") + "</select>" +
        '<select class="sel" data-ks="act"' + at + ' aria-label="What it ticks on a linked item: ' + nm + '">' + optsHtml([["", "Ticks no item"], ["yes", "Ticks the client's yes"], ["book", "Ticks Booked"]], s.act || "") + "</select>" +
        '<label class="tick small"><input type="checkbox" data-ks="again"' + at + (s.again ? " checked" : "") + ">Can repeat</label></div></div>";
    }).join("") + "</div>" : '<div class="empty"><i class=i-steps></i><span>No steps yet. A card of this kind starts empty.</span></div>') +
    '<div class="inrow w1-ladd"><input class="inp" id="kindNew" placeholder="Add a step" aria-label="New step"><button class="btn" type="button" data-kadd="1"><i class=i-plus></i>Add</button></div><div class="err" id="formErr"></div></div>');
  dlg.classList.add("wide");
}
/* the part of the work of a step made or changed here, from what it is; before: the steps above it. A yes and a booking have their own part, any other goes with the step above */
function stepPart(s, before) { var b = before.filter(function (x) { return x.p; }).pop(), p = b ? b.p : 1; s.p = s.y === "client" || s.act === "yes" ? 5 : s.y === "us" ? 4 : s.act === "book" ? 6 : p === 4 || p === 5 ? 6 : before.length && p < 3 ? 3 : p; return s; }
function kindNowOpen() { return state.setTab === "lists" && state.setList === "kinds" && dlg.open && dlg.querySelector("[data-kind]") ? kindRec(dlg.querySelector("[data-kind]").dataset.kind) : null; }
function kindAgain(sel) { renderAll(); dataDlg("lists"); var e = sel && dlg.querySelector(sel); if (e && !e.disabled) e.focus(); }
function kindClick(t) {
  var x, o, i, j, m;
  if ((x = t.closest("[data-kopen]"))) { state.setKind = x.dataset.kopen; dataDlg("lists"); return true; }
  if (t.closest("[data-kback]")) { state.setKind = ""; dataDlg("lists"); return true; }
  if (!(o = kindNowOpen())) return false;
  if (t.closest("[data-kadd]")) { m = document.getElementById("kindNew").value.trim(); if (!m) return err("Type the step first."), true; save(); o.steps = kindIds(o); o.steps.push(stepPart({ id: nid("ks"), t: m }, o.steps)); kindAgain("#kindNew"); return true; }
  if ((x = t.closest("[data-kmv]") || t.closest("[data-kdel]"))) {
    m = (x.dataset.kmv || x.dataset.kdel + ":").split(":"); var l = kindIds(o); i = l.map(function (s) { return s.id; }).indexOf(m[0]); if (i < 0) { kindAgain(); return true; }
    if (x.dataset.kdel) { save(); l.splice(i, 1); o.steps = l; kindAgain(); toast("Step deleted."); return true; }
    j = i + (+m[1]); if (j < 0 || j >= l.length) return true; save(); x = l[i]; l[i] = l[j]; l[j] = x; o.steps = l; kindAgain('[data-kmv="' + m[0] + ":" + m[1] + '"]'); return true;
  }
  return false;
}
function kindChange(t) {
  var o = (t.dataset.kf || t.dataset.ks) && kindNowOpen(), k, v, s, n; if (!o) return false; if (!isAdmin()) return true; err("");
  if ((k = t.dataset.kf)) {
    if (k === "w" || k === "g") { v = t.value.trim(); if (v === (o[k] || "")) return true; save(); if (v) o[k] = v; else delete o[k]; }
    else if (k === "words") { v = t.value.split(/[,;\n]/).map(function (w) { return w.trim(); }).filter(Boolean); if (v.join() === kindHints(o).join()) return true; save(); if (v.length) o.words = v; else delete o.words; }
    else {
      var d = dlg.querySelector('[data-kf="days"]'), f = dlg.querySelector('[data-kf="from"]').value; if (f && d.value.trim() === "") d.value = "7"; n = num(d.value); if (f && (n === null || n < 0 || n !== Math.floor(n))) { err("The number of days takes a whole number of 0 or more."); return true; }
      save(); if (f) o.due = { from: f.slice(0, -1), days: f.slice(-1) === "-" && n ? -n : n }; else delete o.due; d.hidden = !f; if (!f) d.value = "";
    }
  } else {
    var l = kindIds(o); s = l.filter(function (x) { return x.id === t.dataset.kid; })[0]; if (!s) { kindAgain(); return true; } k = t.dataset.ks; v = k === "again" ? t.checked : t.value.trim();
    if (k === "t" && !v) { t.value = s.t || ""; err("A step needs words. Press the bin to delete it."); return true; } if (v === (s[k] || (k === "again" ? false : ""))) return true;
    save(); if (v) s[k] = v; else delete s[k]; if (k === "y" || k === "act") stepPart(s, l.slice(0, l.indexOf(s))); o.steps = l;
  }
  renderAll(); return true;
}
function personHolds(p) {
  var jobs = Object.keys(D.jobs).filter(function (k) { return D.jobs[k].lead === p; }), cards = D.cards.filter(function (c) { return c.owner === p && c.list !== ARCH && !isDone(c); });
  var steps = 0, member = 0; D.cards.forEach(function (c) { if (c.list === ARCH || isDone(c)) return; if (c.members.indexOf(p) >= 0) member++; c.steps.forEach(function (s) { if (s.who === p && !stepOff(s)) steps++; }); });
  return { jobs: jobs, cards: cards, steps: steps, member: member };
}
function admins() { return activePeople().filter(function (p) { return D.people[p].role === "admin"; }); }
function dataCounts(o) { return [["Jobs", Object.keys(o.jobs || {}).length], ["Items on jobs", (o.items || []).length], ["Cards", (o.cards || []).length], ["Suppliers", Object.keys(o.suppliers || {}).length], ["Supplier quotes", (o.quotes || []).length], ["People", Object.keys(o.people || {}).length]]; }
function dataDlg(tab) {
  if (!isAdmin()) { toast("Settings are for Admins.", true); return; }
  tab = tab || "rules"; state.setTab = tab;
  var st = D.settings, top = head("Settings") + setTabs(tab), F = function (k, label, o) { o = o || {}; return '<div class="e-rule"' + (o.unit ? ' data-u="' + o.unit + '"' : "") + ">" + fieldHtml({ k: k, label: label, value: st[k], type: o.options ? "select" : "text", options: o.options, hint: o.hint, cls: o.cls, ro: o.ro, ph: o.ph }, "d_") + "</div>"; };
  if (tab === "rules") {
    var rounds = [[0.01, "0.01, to the cent"], [0.1, "0.10"], [1, "1.00"], [10, "10.00"]]; if (!rounds.some(function (r) { return r[0] === st.priceRoundTo; })) rounds.push([st.priceRoundTo, String(st.priceRoundTo)]);
    openDlg(top + '<div class="w1-ask" id="setAsk" role="alert" hidden><b>You changed Rules and have not saved.</b><div class="row-actions"><button class="btn btn-sm btn-primary" type="button" data-setask="save">Save</button><button class="btn btn-sm" type="button" data-setask="discard">Discard the changes</button><button class="btn btn-sm" type="button" data-setask="stay">Keep editing</button></div></div>' +
      '<div class="form e-form" data-rulesform="1">' + formPart("The company", "", F("companyName", "Company name") + F("homeCur", "Home currency", { options: optOn("currencies", st.homeCur).map(function (c) { return [c, c]; }), ro: homeHeld(), hint: homeHeld() ? "Locked: jobs, quotes or invoices are already saved in it." : "Costs, prices and margin are shown in it." })) +
      formPart("Money", "", F("gstRate", "GST rate", { unit: "%", hint: "Saved quotes and invoices keep the rate they have." }) + F("svcRate", "Usual service charge on a ++ quote", { unit: "%" }) + F("markup", "Usual mark-up", { unit: "%", hint: "Fills the mark-up box of a new item." }) + F("markupHotel", RULE_OPT.markupHotel, { unit: "%", ph: "not set" }) + F("markupChange", RULE_OPT.markupChange, { unit: "%", ph: "not set", hint: "For a new item once the job has a signed quotation." }) + F("marginWarn", RULE_OPT.marginWarn, { unit: "%", ph: "not set", hint: "Hotel lines and our own staff are left out." }) + F("priceRoundTo", "Round client prices up to", { options: rounds })) +
      formPart("Our numbers", "The last number used before the app gives them out. Each run goes on from the highest one it finds, up to 50 a month.", F("noFrom", RULE_NO.noFrom, { ph: "26001204" }) + F("noFromVo", RULE_NO.noFromVo, { ph: "26001204" })) +
      formPart("Needs attention", "The 8 stages, the 8 checks and their day counts are the company standard. They are fixed in the app; a job\u2019s own dates are changed on the job.", F("quoteWarnDays", "Warn before a quote runs out", { unit: "days" }) + F("payWarnDays", "Warn before a supplier invoice is due", { unit: "days" }) + F("orderWarnDays", "Warn before an order-by date", { unit: "days" }) + F("nearEventDays", "Overdue work makes a job Late from", { unit: "days before the event" }) + F("proofHours", "An unanswered proof counts as approved after", { unit: "hours" })) +
      formPart("Client invoices", "", F("invoiceDueDays", "Default invoice payment terms", { unit: "days", hint: "Used when a job's payment terms give no date." })) +
      '<div class="sticky-foot"><div class="err" id="formErr"></div><div class="form-foot"><button class="btn" type="button" data-close="1">Close</button><button class="btn btn-primary" type="button" data-datasave="1">Save</button></div></div></div>');
    dlg.classList.add("wide"); return;
  }
  if (tab === "lists") {
    if (state.setList === "clients") { clientsList(top); return; }
    if (state.setList === "kinds" && state.setKind) { var kr = kindRec(state.setKind); if (kr) { kindEdit(top, kr); return; } state.setKind = ""; }
    var lk = state.setList || "categories", L0 = LISTS.filter(function (x) { return x[0] === lk; })[0], arr = D.options[lk];
    openDlg(top + listPills(lk) +
      '<div class="small e-say">' + L0[2] + itip("Each change here is saved as you make it. A name switched off stays on old records and leaves the pickers. A name in use cannot be deleted.") + "</div>" +
      '<div class="e-list">' + arr.map(function (o, i) {
        var n = listUses(lk, o.n), home = lk === "currencies" && o.n === st.homeCur;
        return '<div class="w1-lrow e-lr' + (o.off ? " off" : "") + '"><span class="w1-ln1"><b>' + esc(o.n) + "</b>" + (o.off ? '<span class="badge badge-muted">Switched off</span>' : "") + (home ? '<span class="badge badge-muted">Home currency</span>' : "") + '</span><span class="small e-lu">' + (n ? "Used " + n + " time" + (n === 1 ? "" : "s") : "Not used") + "</span>" +
          '<span class="w1-lacts">' + (lk === "categories" ? '<select class="sel x-gsel' + (catType(o.n) ? "" : " miss") + '" data-catg="' + i + '" aria-label="' + esc(o.n) + ' sits under">' + optsHtml([["", "Pick a type of job"]].concat(D.options.groups.map(function (g) { return [g.n, g.n]; })), catType(o.n)) + "</select>" + '<button class="btn btn-sm e-pf" type="button" data-listproofs="' + i + '" aria-pressed="' + !!o.proofs + '" aria-label="' + esc(o.n) + ' has proofs" title="Items in this category show Proof sent and Proof approved">' + (o.proofs ? "<i class=i-check></i>Has proofs" : "No proofs") + "</button>" : "") + (lk === "kinds" ? '<button class="btn btn-sm st-open" type="button" data-kopen="' + esc(o.n) + '" aria-label="Open ' + esc(o.n) + '">' + ((o.steps || []).length ? stepsWord(o.steps.length) : "No steps") + "</button>" : "") +
          icoBtn("arrow-up", 'data-listmv="' + i + ':-1"' + (i ? "" : " disabled"), "Move up", o.n) + icoBtn("arrow-down", 'data-listmv="' + i + ':1"' + (i < arr.length - 1 ? "" : " disabled"), "Move down", o.n) + icoBtn("edit", 'data-listren="' + i + '"', "Rename", o.n) +
          icoBtn(o.off ? "eye" : "off", 'data-listoff="' + i + '"' + (home ? " disabled" : ""), o.off ? "Switch on" : "Switch off", o.n) + icoBtn("trash", 'data-listdel="' + i + '"' + (n ? " disabled" : ""), n ? "In use, so it can only be switched off" : "Delete", o.n, "e-del") + "</span></div>";
      }).join("") + "</div>" +
      '<div class="inrow w1-ladd"><input class="inp" id="listNew" placeholder="Add to ' + esc(L0[1].toLowerCase()) + '" aria-label="New name"><button class="btn" type="button" data-listadd="1"><i class=i-plus></i>Add</button></div><div class="err" id="formErr"></div>');
    dlg.classList.add("wide"); return;
  }
  if (tab === "people") {
    var show = state.pplShow || "active", ids = Object.keys(D.people), act = ids.filter(function (p) { return !D.people[p].left; }), left = ids.filter(function (p) { return D.people[p].left; });
    if (show === "left" && !left.length) show = "active";
    openDlg(top + '<div class="e-ph2"><div class="seg" role="group" aria-label="Show"><button type="button" data-pplshow="active" aria-pressed="' + (show === "active") + '">Active<span class="e-pn">' + act.length + '</span></button><button type="button" data-pplshow="left" aria-pressed="' + (show === "left") + '"' + (left.length ? "" : " disabled") + '>Left<span class="e-pn">' + left.length + "</span></button></div>" + itip("Admin: everything. Staff: the board, suppliers, quotes and costs; client prices and margin only with the tick. Freelancer: their own tasks, no money.") + '<button class="btn btn-primary btn-sm" type="button" data-person="new"><i class=i-plus></i>Add a person</button></div>' +
      '<div class="e-list">' + (show === "active" ? act : left).map(function (p) {
        var x = D.people[p], menu = state.pMenu === p, info = [x.full && x.full !== x.name ? x.full : "", x.email, x.mobile, x.left ? "left " + dYear(x.left) : x.start ? "since " + dYear(x.start) : ""].filter(Boolean);
        return '<div class="w1-lrow w1-prow e-pr">' + face(p) + '<span class="w1-ln1"><span><b>' + esc(x.name) + "</b>" + (p === state.who ? ' <span class="small">you</span>' : "") + "</span>" + (info.length ? '<span class="small">' + esc(info.join(" \u00b7 ")) + "</span>" : "") + "</span>" +
          '<span class="e-prl"><span class="badge badge-muted">' + ROLES[x.role] + '</span></span><span class="small e-prs">' + (x.role === "admin" || (x.role === "staff" && x.money) ? "Sees client prices" : x.role === "freelancer" ? "Own tasks, no money" : "No client prices") + "</span>" +
          '<span class="w1-pmw"><button class="btn btn-ico" type="button" data-pmenu="' + p + '" aria-haspopup="true" aria-expanded="' + menu + '" title="Actions" aria-label="Actions for ' + esc(x.name) + '"><i class=i-dots></i></button>' + (menu ? '<span class="w1-pmenu"><button class="w1-mi" type="button" data-person="' + p + '">Edit</button>' + (x.left ? '<button class="w1-mi" type="button" data-preact="' + p + '">Reactivate</button>' : '<button class="w1-mi" type="button" data-pdeact="' + p + '">Deactivate</button>') + "</span>" : "") + "</span></div>";
      }).join("") + "</div>");
    dlg.classList.add("wide"); return;
  }
  var ba = st.backupAt;
  openDlg(top + '<div class="form e-form">' +
    formPart("Backup", "Everything is saved as you work, and the company keeps its own backups. This is an extra copy of the records for you. The files themselves are not in it.", '<div class="e-do"><span class="small" id="backupAt">' + (ba ? "Last company backup " + dtShort(ba) + "." : "A copy of every record, in 1 file.") + '</span><button class="btn btn-primary" type="button" data-dataact="out">Download a backup</button></div>') + "</div>");
  dlg.classList.add("wide");
}
function personForm(p) {
  var isNew = p === "new", x = isNew ? { name: "", full: "", email: "", mobile: "", role: "staff", money: false, start: TODAY(), left: "", colour: FACE_COLOURS[Object.keys(D.people).length % FACE_COLOURS.length], opens: "" } : D.people[p], tried = "";
  formDlg(isNew ? "Add a person" : "Edit " + esc(x.name), "", [
    { k: "full", label: "Full name", value: x.full, req: true, grp: "a" }, { k: "name", label: "Short name", value: x.name, req: true, grp: "a" },
    { k: "email", label: "Email", value: x.email, grp: "b" }, { k: "mobile", label: "Mobile", value: x.mobile, grp: "b" },
    { k: "role", label: "Role", type: "select", value: x.role, options: Object.keys(ROLES).map(function (r) { return [r, ROLES[r]]; }), grp: "c" }, { k: "start", label: "Started", type: "date", value: x.start, grp: "c" },
    { k: "money", label: "Can see client prices and margin", type: "checkbox", value: !!x.money, hint: "For Staff. An Admin always can; a freelancer never does." },
    { k: "colour", label: "Face colour", type: "color", value: x.colour || "#3f6fb5", grp: "d" },
    { k: "opens", label: "Start screen", type: "select", value: x.opens || "", options: [["", "The usual for the role"]].concat(Object.keys(VIEWS).map(function (v) { return [v, VIEWS[v]]; })), grp: "d" }], isNew ? "Add the person" : "Save", function (v) {
      var same = Object.keys(D.people).filter(function (k) { return k !== p && D.people[k].name.toLowerCase() === v.name.toLowerCase(); })[0];
      if (same && tried !== v.name) { tried = v.name; return "There is already a " + D.people[same].name + (D.people[same].left ? " (left)" : "") + ". Change the short name, or press " + (isNew ? "Add the person" : "Save") + " again to keep 2 people with this name."; }
      if (!isNew && x.role === "admin" && v.role !== "admin" && !x.left && admins().length < 2) return "Keep at least 1 Admin. Make someone else an Admin first.";
      save(); var o = { name: v.name, full: v.full, email: v.email, mobile: v.mobile, role: v.role, money: v.role === "admin" ? true : v.role === "freelancer" ? false : !!v.money, start: v.start, colour: v.colour, opens: v.role === "freelancer" ? "" : v.opens };
      if (isNew) D.people[nid("u")] = Object.assign({ left: "" }, o); else Object.assign(x, o);
      renderAll(); if (isAdmin()) dataDlg("people"); else closeDlg(); toast(isNew ? v.name + " added as " + ROLES[v.role] + "." : "Saved.");
    });
}
/* deactivating a person shows what they hold and asks who takes it; nothing moves without a name picked */
function deactivateDlg(p) {
  var x = D.people[p], h = personHolds(p), others = activePeople().filter(function (o) { return o !== p; }).map(function (o) { return [o, P(o) + ", " + ROLES[D.people[o].role]]; });
  if (p === state.who) { toast("You cannot deactivate yourself. Ask another Admin.", true); return; }
  if (x.role === "admin" && admins().length < 2) { toast("Keep at least 1 Admin.", true); return; }
  if (!others.length) { toast("Keep at least 1 person.", true); return; }
  var f = [{ k: "left", label: "Left on", type: "date", value: TODAY(), req: true }];
  if (h.jobs.length) f.push({ k: "jobsTo", label: "Who takes the " + h.jobs.length + " job" + (h.jobs.length === 1 ? "" : "s") + " they lead", type: "select", value: "", options: [["", "Pick a person"]].concat(others.filter(function (o) { return D.people[o[0]].role !== "freelancer"; })), hint: h.jobs.map(function (k) { return J(k).short; }).join(", ") });
  if (h.cards.length || h.steps) f.push({ k: "cardsTo", label: "Who takes their " + h.cards.length + " open card" + (h.cards.length === 1 ? "" : "s") + " and " + h.steps + " open step" + (h.steps === 1 ? "" : "s"), type: "select", value: "", options: [["", "Pick a person"]].concat(others) });
  formDlg("Deactivate " + esc(x.name), [[h.jobs.length, "job", "led"], [h.cards.length, "open card", "owned"], [h.steps, "open step", ""], [h.member, "open card", "joined"]].filter(function (z) { return z[0]; }).map(function (z) { return z[0] + " " + z[1] + (z[0] === 1 ? "" : "s") + (z[2] ? " " + z[2] : ""); }).join(", ").replace(/$/, ". ").replace(/^\. $/, "") + "The name stays on past records, marked (left). You can reactivate them later.", f, "Deactivate", function (v) {
    if (h.jobs.length && !v.jobsTo) return "Pick who takes the jobs.";
    if ((h.cards.length || h.steps) && !v.cardsTo) return "Pick who takes the cards and steps.";
    save();
    h.jobs.forEach(function (k) { D.jobs[k].lead = v.jobsTo; });
    D.cards.forEach(function (c) { if (c.list === ARCH || isDone(c)) return; if (c.owner === p) { c.owner = v.cardsTo; clog(c, "Owner changed from " + P(p) + " to " + P(v.cardsTo)); giveCard(c, v.cardsTo); } c.members = c.members.filter(function (m) { return m !== p; }); giveCard(c); c.steps.forEach(function (s) { if (s.who === p && !s.done) { s.who = v.cardsTo; giveStep(s); } }); });
    x.left = v.left; state.pMenu = "";
    renderAll(); dataDlg("people");
    toast(x.name + " is marked as left." + (h.jobs.length ? " " + h.jobs.length + " job" + (h.jobs.length === 1 ? "" : "s") + " went to " + P(v.jobsTo) + "." : "") + (h.cards.length || h.steps ? " " + h.cards.length + " card" + (h.cards.length === 1 ? "" : "s") + " and " + h.steps + " step" + (h.steps === 1 ? "" : "s") + " went to " + P(v.cardsTo) + "." : ""));
  });
}
function downloadData() {
  var txt = JSON.stringify(D, null, 1);
  try { var a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([txt], { type: "application/json" })); a.download = (D.settings.companyName || "app").toLowerCase().replace(/[^a-z0-9]+/g, "-") + "-data-" + TODAY() + ".json"; document.body.appendChild(a); a.click(); a.remove(); toast("Backup downloaded as " + a.download + ".", true); return true; }
  catch (e) { toast("This browser could not save the file.", true); return false; }
}
/* ---------- clicks, typing and changes of the Suppliers screens, Settings, the search box and the profile menu ---------- */
/* a pop-up opened from inside another one goes back to it when it is closed without saving */
var w1Back = null;
function backTo(fn) { w1Back = fn; document.getElementById("dlgBody").insertAdjacentHTML("beforeend", '<span hidden data-back="1"></span>'); }
var FP_DRAW = { sup: function () { renderSuppliers(); }, mine: function () { renderMine(); } };
function fpDraw(id) { (FP_DRAW[id] || renderAll)(); }
function myUndo() { var top = undoStack[undoStack.length - 1]; return !!top && top.who === state.who; }
function setGo(next) { setBypass = true; try { if (next === "close") closeDlg(); else dataDlg(String(next || "tab:rules").slice(4)); } finally { setBypass = false; } }
function quoteBack(keep, focus) { return function () { quoteDraft = keep; renderQuoteDlg(focus); }; }
function w1Click(e, t) {
  var x, a, i;
  /* the search box */
  if (t.closest("#gBtn")) { var gw = document.getElementById("gWrap"); gw.classList.toggle("open"); if (gw.classList.contains("open")) document.getElementById("gSearch").focus(); else closeSearch(true); return true; }
  if (!t.closest("#gWrap")) { var gr = document.getElementById("gResults"); if (gr && !gr.hidden) closeSearch(false); }
  if ((x = t.closest("[data-hit]"))) {
    closeSearch(true);
    if (x.dataset.supgo) { openSup(x.dataset.supgo); return true; }
    if (x.dataset.paper) { var pp = x.dataset.paper.split("|"); go("job", { job: pp[0], tab: "quotes" }); openDlg(kpiDetail(pp[1])); return true; }
    if (x.dataset.job) { go("job", { job: x.dataset.job, tab: "quotes" }); return true; }
    if (x.dataset.card) { openDlg(cardDetail(x.dataset.card)); return true; }
  }
  if (t.closest("#meMenu .w1-mi")) { var mm = document.getElementById("meMenu"); mm.hidden = true; document.getElementById("meBtn").setAttribute("aria-expanded", "false"); }
  if ((x = t.closest("[data-act]"))) {
    a = x.dataset.act;
    if (a === "profile") { profileDlg(); return true; }
    if (a === "signout") { LIVE.signOut(); return true; }
    if (a === "pastq") { swapDlg("", "past"); return true; }
  }
  /* the filter panel */
  if ((x = t.closest("[data-fpx]"))) { var fx = x.dataset.fpx.split("|"); if (fx[1] === "all") state.fp[fx[0]] = {}; else state.fp[fx[0]][fx[1]][fx[2]] = false; fpDraw(fx[0]); return true; }
  if ((x = t.closest("[data-fpopen]"))) { var fo = x.dataset.fpopen; state.fpOpen[fo] = !state.fpOpen[fo]; fpDraw(fo); var fb = document.querySelector('[data-fpopen="' + fo + '"]'); if (fb) fb.focus(); return true; }
  if ((x = t.closest("[data-fpmore]"))) { var fm = x.dataset.fpmore; state.fpMore[fm] = !state.fpMore[fm]; fpDraw(fm.split("|")[0]); return true; }
  /* suppliers */
  if (t.closest("[data-supback]")) { var yy = state.supY || 0; go("suppliers"); window.scrollTo(0, yy); return true; }
  if (supClick(t)) return true;
  if ((x = t.closest("[data-supedit]"))) { supDlg(x.dataset.supedit); return true; }
  if ((x = t.closest("[data-qundel]"))) { save(); quoteRec(x.dataset.qundel).deleted = null; renderAll(); toast("Quote restored."); return true; }
  if ((x = t.closest("[data-openquote]"))) {
    if (itemDraft && draftDirty()) { err("Save or cancel your changes to this item first."); return true; }
    if (!quoteRec(x.dataset.openquote)) { toast("That quote is no longer on file.", true); return true; }
    quoteDlg(x.dataset.openquote, { focus: x.dataset.qfocus || "" }); return true;
  }
  if ((x = t.closest("[data-newquote]"))) {
    var nq = x.dataset.newquote.split("|");
    if (nq[0] === "sup") quoteDlg("new", { sup: nq[1] || "" });
    else if (nq[0] === "item") { var nl = itemById(nq[1]); quoteDlg("new", { job: nl.job, ret: function (qid) { swapDlg(nq[1], nq[2], { onlyQ: qid }); } }); backTo(function () { swapDlg(nq[1], nq[2]); }); }
    else { quoteDlg("new", { job: nq[1], ret: function (qid) { swapDlg("", "past", { onlyQ: qid }); } }); backTo(function () { swapDlg("", "past"); }); }
    return true;
  }
  if (t.closest("[data-supsave]")) { saveSup(); return true; }
  if (t.closest("[data-supdel]")) { deleteSup(); return true; }
  if ((x = t.closest("[data-suplike]"))) {
    var lk = x.dataset.suplike;
    if (!lk) { readSupDraft(); supDraft.okName = supDraft.s.name; supDraft.like = null; saveSup(); return true; }
    if (supDraft.ret) { var rt = supDraft.ret; supDraft = null; w1Back = null; rt(lk); toast("Using " + D.suppliers[lk].name + ", already on the list.", true); return true; }
    supDlg(lk); return true;
  }
  if (t.closest("[data-cadd]")) { readSupDraft(); var cs = supDraft.s.contacts; cs.push({ id: nid("ct"), name: "", role: "", email: "", phone: "", main: !cs.some(function (c) { return c.main; }), note: "" }); renderSupDlg('[data-ck="name"][data-ci="' + (cs.length - 1) + '"]'); return true; }
  if ((x = t.closest("[data-cdel]"))) { readSupDraft(); var c2 = supDraft.s.contacts; c2.splice(+x.dataset.cdel, 1); if (c2.length && !c2.some(function (c) { return c.main; })) c2[0].main = true; renderSupDlg("[data-cadd]"); return true; }
  /* the quote pop-up */
  if (quoteFormClick(t)) return true;
  if (t.closest("[data-qtsave]")) { saveQuote(t.closest("[data-qtsave]").dataset.qtsave); return true; }
  if (t.closest("[data-qtdel]")) {
    var dq = quoteRec(quoteDraft.id), un = lineUses(dq.id).length;
    if (!ask("Delete this " + QNAME[dq.kind] + "?" + (un ? " " + un + " job cost line" + (un === 1 ? " was" : "s were") + " copied from it; they keep their numbers." : "") + " It can be restored " + (dq.sup ? "on the supplier's page." : "under Supplier to confirm."))) return true;
    save(); dq.deleted = { who: P(state.who), date: TODAY() }; quoteDraft = null; closeDlg(); renderAll(); toast(cap(QNAME[dq.kind]) + " deleted."); return true;
  }
  if (t.closest("[data-qladd]")) { readQuoteDraft(); quoteDraft.q.lines.push(blankLine()); renderQuoteDlg('[data-ql="d"][data-qli="' + (quoteDraft.q.lines.length - 1) + '"]'); return true; }
  if ((x = t.closest("[data-qldel]"))) {
    readQuoteDraft(); var ls = quoteDraft.q.lines, gone = ls[+x.dataset.qldel];
    ls.forEach(function (l) { if (l.optOf === gone.id) { l.optOf = ""; l.picked = false; l.optLabel = ""; } });
    ls.splice(+x.dataset.qldel, 1); if (!ls.length) ls.push(blankLine()); renderQuoteDlg("[data-qladd]"); return true;
  }
  if (t.closest("[data-qnewsup]")) {
    readQuoteDraft(); var kq = quoteDraft;
    supDlg("new", { name: kq.q.supText || "", ret: function (key) { var s = D.suppliers[key], mc = mainContact(s); kq.q.sup = key; kq.q.supText = ""; kq.q.contact = mc ? mc.id : ""; if (s.cur && kq.q.cur !== s.cur && kq.id === "new") { kq.q.cur = s.cur; if (isForeign(s.cur)) { kq.q.rate = null; kq.q.rateDate = TODAY(); } } if (kq.q.prices === "with" && !kq.taxTyped) kq.q.gstRate = taxStart(kq.q); quoteDraft = kq; renderQuoteDlg("#qh_date"); } });
    backTo(quoteBack(kq, "#qh_sup")); return true;
  }
  if ((x = t.closest("[data-qpast]"))) {
    readQuoteDraft(); var kp = quoteDraft;
    pastJobForm(x.dataset.qpast, function (pid) { kp.q.past = pid; if (pid) kp.q.job = ""; quoteDraft = kp; renderQuoteDlg("#qh_job"); });
    backTo(quoteBack(kp, "#qh_job")); return true;
  }
  if ((x = t.closest("[data-qfdel]"))) { readQuoteDraft(); quoteDraft.q.files.splice(+x.dataset.qfdel, 1); renderQuoteDlg("#qh_file"); return true; }
  /* prices from quotes on file */
  if (swapState && t.closest("[data-swapall]")) { swapState.onlyQ = ""; renderSwapRows(); return true; }
  if (swapState && t.closest("[data-swapmore]")) { swapState.all = true; renderSwapRows(); return true; }
  if (swapState && t.closest("[data-pastadd]")) { pastAdd(); return true; }
  /* Settings */
  if ((x = t.closest("[data-settab]"))) { var tb = x.dataset.settab; if (rulesGuard("tab:" + tb)) return true; state.pMenu = ""; dataDlg(tb); var stb = dlg.querySelector('[data-settab="' + tb + '"]'); if (stb) stb.focus(); return true; }
  if ((x = t.closest("[data-setask]"))) {
    a = x.dataset.setask;
    if (a === "stay") { document.getElementById("setAsk").hidden = true; var f1 = document.getElementById("d_companyName"); if (f1) f1.focus(); }
    else if (a === "discard") setGo(state.setNext);
    else if (saveRules()) setGo(state.setNext); else document.getElementById("setAsk").hidden = true;
    return true;
  }
  if (t.closest("[data-datasave]")) { if (saveRules()) dataDlg("rules"); return true; }
  if (kindClick(t)) return true;
  if ((x = t.closest("[data-setlist]"))) { state.setKind = ""; state.setList = x.dataset.setlist; dataDlg("lists"); var sl = dlg.querySelector('[data-setlist="' + state.setList + '"]'); if (sl) sl.focus(); return true; }
  if (clientClick(t)) return true;
  var lk0 = state.setList || "categories", arr = D.options ? D.options[lk0] : [];
  if (t.closest("[data-listadd]")) {
    var nm = document.getElementById("listNew").value.trim(); if (!nm) return err("Type a name first."), true;
    if (lk0 === "groups" && ownName(nm)) return err("The app uses the name " + nm + " itself. Pick another name."), true;
    if (arr.some(function (o) { return o.n.toLowerCase() === nm.toLowerCase(); })) return err(nm + " is already on this list."), true;
    save(); arr.push({ n: nm, off: false }); renderAll(); dataDlg("lists"); document.getElementById("listNew").focus(); toast(nm + " added."); return true;
  }
  if ((x = t.closest("[data-listmv]"))) { var mv = x.dataset.listmv.split(":"), a0 = +mv[0], b0 = a0 + (+mv[1]); if (b0 < 0 || b0 >= arr.length) return true; save(); var tmp = arr[a0]; arr[a0] = arr[b0]; arr[b0] = tmp; renderAll(); dataDlg("lists"); var mb = dlg.querySelector('[data-listmv="' + b0 + ":" + mv[1] + '"]'); if (mb && !mb.disabled) mb.focus(); return true; }
  if ((x = t.closest("[data-listoff]"))) {
    var oo = arr[+x.dataset.listoff];
    if (!oo.off && arr.filter(function (o) { return !o.off; }).length < 2) { err("Keep at least 1 name switched on."); return true; }
    save(); oo.off = !oo.off; renderAll(); dataDlg("lists"); toast(oo.n + (oo.off ? " switched off. It stays on old records and leaves the pickers." : " switched on.")); return true;
  }
  if ((x = t.closest("[data-listdel]"))) { i = +x.dataset.listdel; if (listUses(lk0, arr[i].n)) return true; save(); var gn = arr.splice(i, 1)[0]; renderAll(); dataDlg("lists"); toast(gn.n + " deleted."); return true; }
  if ((x = t.closest("[data-listren]"))) {
    var ro = arr[+x.dataset.listren], n0 = listUses(lk0, ro.n);
    formDlg("Rename " + esc(ro.n), n0 ? "The " + n0 + " record" + (n0 === 1 ? "" : "s") + " that use it take the new name." : "", [{ k: "name", label: "Name", value: ro.n, req: true }], "Save", function (v) {
      if (lk0 === "groups" && ownName(v.name)) return "The app uses the name " + v.name + " itself. Pick another name.";
      if (arr.some(function (o) { return o !== ro && o.n.toLowerCase() === v.name.toLowerCase(); })) return v.name + " is already on this list.";
      save(); listRename(lk0, ro.n, v.name); ro.n = v.name; renderAll(); dataDlg("lists"); toast("Renamed.");
    });
    backTo(function () { dataDlg("lists"); }); return true;
  }
  if ((x = t.closest("[data-pplshow]"))) { state.pplShow = x.dataset.pplshow; state.pMenu = ""; dataDlg("people"); return true; }
  if ((x = t.closest("[data-pmenu]"))) { state.pMenu = state.pMenu === x.dataset.pmenu ? "" : x.dataset.pmenu; dataDlg("people"); var pb = dlg.querySelector('[data-pmenu="' + x.dataset.pmenu + '"]'); if (pb) pb.focus(); return true; }
  if ((x = t.closest("[data-person]"))) { state.pMenu = ""; personForm(x.dataset.person); backTo(function () { dataDlg("people"); }); return true; }
  if ((x = t.closest("[data-pdeact]"))) { state.pMenu = ""; deactivateDlg(x.dataset.pdeact); if (dlg.querySelector("[data-formsave]")) backTo(function () { dataDlg("people"); }); else dataDlg("people"); return true; }
  if ((x = t.closest("[data-preact]"))) { save(); D.people[x.dataset.preact].left = ""; state.pMenu = ""; state.pplShow = "active"; renderAll(); dataDlg("people"); toast(P(x.dataset.preact) + " is active again."); return true; }
  if (state.pMenu && dlg.open && dlg.querySelector(".w1-pmenu") && !t.closest(".w1-pmw")) { state.pMenu = ""; dataDlg("people"); }
  if ((x = t.closest("[data-dataact]"))) {
    a = x.dataset.dataact;
    if (!isAdmin()) return true;
    if (a === "out") { downloadData(); if (dlg.open && document.getElementById("backupAt")) dataDlg("data"); }
    return true;
  }
  return false;
}
function w1Input(t) {
  if (t.id === "gSearch") { renderSearch(); return true; }
  if (quoteDraft && t.closest && t.closest("[data-quoteform]")) { if (t.id === "qh_gstRate") quoteDraft.taxTyped = true;  if (t.tagName !== "SELECT" && t.type !== "checkbox" && t.type !== "file") quoteLive(); return true; }
  if (swapState && t.dataset.pastqty) { var k = t.dataset.pastqty, s = swapState.sel[k] || (swapState.sel[k] = {}); s.qty = t.value; if (t.value.trim() && !s.on) { s.on = true; var cb = dlg.querySelector('[data-pastsel="' + k + '"]'); if (cb) cb.checked = true; } pastCount(); return true; }
  return false;
}
function w1Change(t) {
  if (t.id === "supJob") { supP().job = t.value; supP().yrs = {}; renderSuppliers(); var sj = document.getElementById("supJob"); if (sj) sj.focus(); return true; }
  if (t.dataset.fp) { var f = t.dataset.fp.split("|"); state.fp[f[0]][f[1]][f[2]] = t.checked; fpDraw(f[0]); var b = document.querySelector('[data-fp="' + t.dataset.fp.replace(/"/g, '\\"') + '"]'); if (b) b.focus(); return true; }
  if (swapState && t.dataset.pastsel) { var k = t.dataset.pastsel, s = swapState.sel[k] || (swapState.sel[k] = {}); s.on = t.checked; pastCount(); return true; }
  if (quoteDraft && t.closest && t.closest("[data-quoteform]")) {
    var q = quoteDraft.q, ql = t.dataset.ql, i = +t.dataset.qli, struct = ["qh_sup", "qh_cur", "qh_prices", "qh_job", "qh_file", "qh_kind", "qh_later"].indexOf(t.id) >= 0 || ["type", "opt", "picked", "unit"].indexOf(ql) >= 0;
    if (t.id === "qs_copy") { var qf = quoteRec(t.value); if (!qf) return true; readQuoteDraft(); if (quoteCopy(q, qf) === false) { t.value = ""; return true; } renderQuoteDlg("#qh_date"); toast(q.lines.length + " line" + (q.lines.length === 1 ? "" : "s") + " copied. Change the date and what is new.", true); return true; }
    if (!struct) { quoteLive(); return true; }
    var wasCur = q.cur, wasSup = q.sup; readQuoteDraft();
    if (t.id === "qh_sup" && q.sup !== wasSup) { var sp = D.suppliers[q.sup], mc = sp ? mainContact(sp) : null; q.contact = mc ? mc.id : ""; var au = quoteDraft.auto; if (au) { if (q.terms === au.terms) q.terms = ""; if (q.lead === au.lead) q.lead = ""; quoteDraft.auto = null; } if (sp && !q.terms) q.terms = sp.terms || ""; if (sp && quoteDraft.id === "new" && !quoteDraft.priced) quoteStart(q); }
    if (t.id === "qh_prices") quoteDraft.priced = true; if (t.id === "qh_cur") quoteDraft.curSet = true;
    if (ql === "picked" && t.checked) q.lines.forEach(function (z, zi) { if (zi !== i && z.optOf && z.optOf === q.lines[i].optOf) z.picked = false; });
    if (q.cur !== wasCur && !isForeign(q.cur)) { q.rate = 1; q.rateDate = ""; } if (q.cur !== wasCur && isForeign(q.cur)) { q.rate = null; q.rateDate = TODAY(); }
    if (q.prices === "with" && (t.id === "qh_prices" || (["qh_cur", "qh_sup"].indexOf(t.id) >= 0 && !quoteDraft.taxTyped))) { quoteDraft.taxTyped = false; q.gstRate = taxStart(q); }
    if (ql === "opt") {
      var l = q.lines[i], base = null;
      if (t.checked) { for (var j = i - 1; j >= 0 && !base; j--) { var p = q.lines[j]; if (p.type === "percent") continue; base = p.optOf ? p.optOf : p.id; } l.optOf = base || ""; }
      else { l.optOf = ""; l.picked = false; l.optLabel = ""; }
    }
    renderQuoteDlg(t.id ? "#" + t.id : '[data-ql="' + ql + '"][data-qli="' + i + '"]'); return true;
  }
  return false;
}
window.addEventListener("beforeunload", function (e) { if (LIVE.unsaved()) { e.preventDefault(); e.returnValue = ""; } });
function openFile(path) { LIVE.openFile(path); }

/* the supplier invoice a Payment card pays, with a way back to it (10) */
function payBox(v, cid) {
  var F = function (a, b) { return "<span>" + a + " <b>" + b + "</b></span>"; };
  return '<div class="linkbox w3-px"><div class="w3-pxl"><div class="small">Supplier invoice this card pays</div><div><b>' + esc(v.no) + "</b> " + esc(supNm(v)) + '</div><div class="small">' + esc(invItems(v).map(sn).join(", ")) + '</div><div class="w3-pxf small">' + (canCost() ? F("To pay", esc(curTxt(v.total, v.cur))) + F("Paid so far", esc(curTxt(invPaid(v), v.cur))) : "") + (v.due ? F("Pay by", dShort(v.due)) : "") + '</div></div>' + (!canCost() ? "</div>" : '<span class="row-actions w3-pb" data-fromcard="' + cid + '"><button class="btn btn-sm" type="button" data-openinv="' + v.id + '" data-fromcard="' + cid + '" aria-label="Open invoice ' + esc(v.no) + '">Open invoice</button>' + (invOpen(v) ? '<button class="btn btn-sm btn-primary" type="button" data-payinv="' + v.id + '" aria-label="Record payment on ' + esc(v.no) + '">Record payment</button>' : "") + "</span></div>");
}
/* the item a task covers, at the top of the task: price, cost, margin, where it is */
function itemBox(l, cid) {
  if (!canCost()) return '<div class="linkbox ib"><div class="ib-t"><span class="ib-n"><b>' + esc(l.n) + '</b><span class="badge badge-muted">' + esc(ST[l.st]) + "</span></span></div></div>";
  var c = noSup(l) ? 0 : lineCost(l), p = linePrice(l), hp = inHome(p, l.job), m = l.direct ? null : c !== null && hp !== null ? r2(hp - c) : null, f = function (lab, v) { return "<span><span>" + lab + "</span> " + v + "</span>"; };
  return '<div class="linkbox ib"><div class="ib-t"><span class="ib-n"><b>' + esc(l.n) + '</b><span class="badge badge-muted">' + esc(ST[l.st]) + '</span></span><span class="ib-f">' + (canMoney() ? (l.nc ? "<span>Not charged to the client</span>" : f("Price", p === null || p === undefined ? "not set" : esc(cp(p, l.job)))) : "") + (l.direct ? "<span>Client pays direct</span>" : f("Cost", c === null ? "missing" : money(c))) + (canMoney() && !l.direct ? f("Margin", m === null ? "not known" : money(m) + (l.nc ? "" : " (" + pct(m, hp) + ")")) : "") + '</span></div><span class="w4-lk"><button class="btn btn-sm" type="button" data-item="' + l.id + '">Open the item</button><button class="x" type="button" data-iunlink="' + l.id + '" aria-label="Unlink ' + esc(sn(l)) + ' from this card" title="Unlink from this card"><i class=i-x></i></button></span></div>';
}
function reCard(id) { renderAll(); if (dlg.open && cardById(id)) openDlg(cardDetail(id)); }
/* p: the card and the place; sid: the number of the step, which wins, as the place may have changed since the screen was drawn */
function stepOf(p, sid) { var c = cardById(p[0]); return c ? (sid ? stepById(c, sid) : c.steps[+p[1]]) : undefined; }

/* ---------- the job line: quantity x times x unit price, options, change lines, signed papers with lines ---------- */
function qtyText(l) { return l.qn !== null && l.qn !== undefined ? String(l.qn) + (l.unit ? " " + l.unit : "") + (typeof l.times === "number" ? " \u00d7 " + l.times + (l.tw ? " " + l.tw : "") : "") : (l.unit || ""); }
function hist(l, text, o, n) { var e = { t: text, d: TODAY(), at: nowStamp().slice(11), who: P(state.who) }; if (o !== undefined) { e.o = o; e.n = n; } l.hist.push(e); }
/* a price quoted "++" has the service charge put on the line total, at the rate saved on the line */
function svcOf(l) { return l && l.pp ? (typeof l.svc === "number" ? l.svc : D.settings.svcRate) : 0; }
/* how many times a price, with its service charge, to the cent. The sign of both counts: 10 fewer of a discount is a plus */
function qtySum(price, qty, times, svc) { return r2(price * qty * (typeof times === "number" ? times : 1) * (1 + (svc || 0) / 100) + 1e-9); }
function unitTotal(l) { return qtySum(l.unitPrice, l.qn, l.times, svcOf(l)); }
/* options for the client are rows under the item; the one picked sets the price */
function hasOpts(l) { return !!l && (l.opts || []).length > 0; }
function optOf(l) { return hasOpts(l) ? l.opts.filter(function (o) { return o.id === l.optPick; })[0] || null : null; }
/* a change after signing is its own line: a new line, more or fewer of a signed line, a signed line removed, or a swap */
var CKINDS = { "": "New line", more: "More or fewer of a signed line", remove: "Remove a signed line", swap: "Swap a signed line for something else" };
function ckText(l) { var o = l.of && itemById(l.of), nm = o ? sn(o) : "a signed line"; return l.ck === "more" ? "more or fewer of " + nm : l.ck === "remove" ? "removes " + nm : l.ck === "swapout" ? "swap: takes off " + nm : l.ck === "swapin" ? "swap: replaces " + nm : l.ck === "instead" ? "instead of " + (o ? nm : "a line that is gone") : ""; }
/* a yes to it takes another line off the page: a minus line, or a line in place of one that waits */
function clearsOff(l) { return takesOff(l) || (!!l && l.ck === "instead"); }
function offWords(l) { return l.ck === "instead" ? "The client chose \"" + l.n + "\" instead" : "Taken off by the change line \"" + l.n + "\""; }
function wasOff(tg) { return /^(Taken off by the change line|The client chose ".*" instead$)/.test(String(tg.why || "")); }
function takesOff(l) { return !!l && (l.ck === "remove" || l.ck === "swapout"); }
/* a minus line that points at a provisional sum hands that much of the sum back; it was never in the margin */
function handsBack(l) { if (!l || !l.prov || takesOff(l)) return false; var p = linePrice(l); return typeof p === "number" && p < 0; }
function isCredit(l) { if (!l) return false; if (takesOff(l)) return true; var p = linePrice(l); return typeof p === "number" && p < 0; }
function isLocked(l) { return !!l && !l.nc && (isYes(l) || l.g === "signed" || !!l.approved); }
/* ---------- the kinds of line: a percentage of other lines, for each guest, paid by the client direct, optional, instead of another line, below its full price ---------- */
function isPct(l) { return !!l && (l.pctOf || []).length > 0; }
/* a supplier we do not book or pay: our own staff, or a line the client pays direct */
function noSup(l) { return !!l && (!!l.own || !!l.direct || priceOnly(l)); }
/* a difference in price only: its cost is on the signed line it belongs to, so there is nothing to book or pay */
function priceOnly(l) { return !!l && l.ck === "more" && !!l.of && l.ov === 0 && typeof l.qn !== "number"; }
/* on a signed paper that is on file: from then on its price stands still */
function inPaper(l) { return l.g === "signed" ? !!paperOf(l.job, l.paper) : !!l.vo && CM(l.job).signed.some(function (p) { return isVO(p) && p.no === l.vo; }); }
function onSigned(l) { return !!l && (l.g === "signed" || inPaper(l)); }
/* where a line stands in the client price. "in": agreed. "kept": signed and dropped, and no change took it off yet. "wait": it waits for a yes. "opt": optional, in no total until the yes. "": not in it */
function priceState(l, all) {
  if (l.st === "dropped") return onSigned(l) && !(all || jl(l.job)).some(function (y) { return y.of === l.id && takesOff(y) && holds(y, all); }) ? "kept" : "";
  return isYes(l) ? "in" : l.opt ? "opt" : "wait";
}
/* agreed, or signed and not taken off yet: from the yes until the client agrees to something else, also when we dropped it */
function holds(l, all) { var s = priceState(l, all); return s === "in" || s === "kept"; }
function isCounted(l) { return ["in", "kept", "wait"].indexOf(priceState(l)) >= 0; }
/* a change that goes with another line: more or fewer of it, or what came in its place */
function goesWith(y) { return !!y.of && (y.ck === "more" || y.ck === "swapin" || y.ck === "instead"); }
/* what the client pays for a line, with the changes of it the client agreed to, and their changes. null: nothing of it counts.
   skip: lines that are counted by themselves. wait: a change that waits counts too. plus: what a line would cost more, by its id */
function billedFor(x, skip, wait, plus, seen) {
  if (takesOff(x) || isPct(x)) return null; seen = (seen || []).concat(x.id);
  var n = null, p = isCounted(x) ? linePrice(x) : null; if (typeof p === "number") n = p + ((plus || {})[x.id] || 0);
  jl(x.job).forEach(function (y) { if (y.of !== x.id || !goesWith(y) || skip.indexOf(y.id) >= 0 || seen.indexOf(y.id) >= 0 || !(["in", "kept"].indexOf(priceState(y)) >= 0 || (wait && y.ck === "more" && y.st === "quoted"))) return; var v = billedFor(y, skip, wait, plus, seen); if (v !== null) n = (n || 0) + v; });
  return n;
}
/* o: a line, or a draft of one, with id, pct and pctOf. The sum it counts on, or null when none of its lines has a price */
function pctOn(o, wait, plus) { var n = null; (o.pctOf || []).forEach(function (id) { var x = itemById(id), v = x && x.id !== o.id ? billedFor(x, o.pctOf, wait, plus) : null; if (v !== null) n = r2((n || 0) + v); }); return n; }
function pctCut(n, pct) { var x = n * pct / 100; return (x < 0 ? -1 : 1) * r2(Math.abs(x) + 1e-9); }
function pctSum(o, wait) { var n = pctOn(o, wait); return n === null ? null : pctCut(n, o.pct); }
/* the lines a percentage can count on: each one that counts in the client price, once. What goes with a line in the list is in the sum of that line. A line that is ticked stays in the list */
function pctLines(job, self, on) {
  var T = function (x) { return on.indexOf(x.id) >= 0; }, all = jl(job).filter(function (x) { return x.id !== self && (T(x) || (!x.nc && !isPct(x) && !takesOff(x) && isCounted(x))); });
  var ls = all.filter(function (x) { return T(x) || !goesWith(x) || !(all.some(function (z) { return z.id === x.of; }) || isPct(itemById(x.of))); }), ids = ls.map(function (x) { return x.id; });
  return ls.map(function (x) { var now = x.st === "dropped" ? jl(job).filter(function (y) { return y.of === x.id && isYes(y) && (y.ck === "instead" || y.ck === "swapin"); })[0] : null; return { id: x.id, n: x.n + (now ? ", now " + now.n : ""), p: billedFor(x, ids) }; });
}
/* the guest number a line follows: of 1 date of the job, or of the whole job. The number a venue has guaranteed is the least it counts */
function guestN(job, of) { var j = J(job), d = of === "job" ? j : ((j || {}).dates || []).filter(function (x) { return x.id === of; })[0]; if (!d) return null; var n = Math.max(+d.guests || 0, of === "job" ? 0 : +d.gmin || 0); return n > 0 ? n : null; }
function guestWord(job, of) { if (of === "job") return "all guests"; var d = ((J(job) || {}).dates || []).filter(function (x) { return x.id === of; })[0]; return d ? [dShort(d.start), d.city].filter(Boolean).join(" ") || "a date" : "a date that is gone"; }
function insteadOf(l) { return l.ck === "instead" && l.of ? itemById(l.of) : null; }
/* the words of a line's kind, for its tags */
function kindWord(l) {
  var out = [], cm = canMoney(), p = linePrice(l), o = insteadOf(l), PT = function (x) { return cp(x, l.job); }, n = (l.pctOf || []).length;
  if (n) out.push((cm && typeof l.pct === "number" ? l.pct + "% of " : "Percentage of ") + n + " line" + (n === 1 ? "" : "s"));
  if (l.guestsOf) out.push("For each guest" + (l.guestsOf === "job" ? "" : ", " + guestWord(l.job, l.guestsOf)));
  if (l.ck === "instead") { var op = o ? linePrice(o) : null, df = cm && typeof p === "number" && typeof op === "number" ? r2(p - op) : null; out.push(o ? "Instead of " + sn(o) + (df === null ? "" : df === 0 ? ", same price" : ", " + PT(Math.abs(df)) + (df < 0 ? " less" : " more")) : "The line it replaces is gone"); }
  else if (l.opt) out.push("Optional");
  if (l.direct) out.push("Client pays direct");
  if (cm && typeof l.full === "number" && typeof p === "number" && l.full > p) out.push((Math.abs(p) < 0.005 ? "Waived from " : "Discounted from ") + PT(l.full));
  return out;
}
/* a client price is held in 1 currency for the whole job, PC(job). Our cost is held in the home currency, so a mark-up turns the cost into the job's currency first. */
function linePrice(l) {
  if (l.nc) return 0;
  var pr = PR(l.job);
  /* on a signed paper the price is the signed one. Until then a line set to cost plus % follows our cost, and a percentage follows its lines */
  if (typeof l.price === "number" && inPaper(l)) return l.price;
  /* it takes a signed line off. While that line is on no paper, there is nothing to take off */
  if (takesOff(l) && l.of && !onSigned(itemById(l.of))) return 0;
  if (isPct(l) && typeof l.pct === "number") return pctSum(l);
  if (l.follow && l.markup !== null && l.markup !== undefined) { var fc = lineCost(l); if (fc !== null) return withMarkup(fc / pr, l.markup); }
  if (isLocked(l)) return l.price;
  if (hasOpts(l)) { var o = optOf(l); return o && typeof o.price === "number" ? o.price : null; }
  if (l.priceAuto && l.markup !== null && l.markup !== undefined) { var c = lineCost(l); return c === null ? null : withMarkup(c / pr, l.markup); }
  if (l.basis === "unit" && typeof l.unitPrice === "number" && typeof l.qn === "number") return unitTotal(l);
  return l.price;
}
function itemsBookedCount(k) { var ls = jl(k).filter(function (l) { return isYes(l) && !noSup(l) && !takesOff(l) && !(isCredit(l) && !l.nc); }); return { done: ls.filter(function (l) { return !!l.booked; }).length, all: ls.length }; }
/* a check marked "not needed on this job" is greyed and left out of every count */
function liveChecks(j) { return j.checks.filter(function (c) { return !ckOff(j, c); }); }
function depCheck(k) { return J(k).checks.filter(function (c) { return c.role === "deposit" && !ckOff(J(k), c); })[0] || null; }
function lateChecks(k) { var t = TODAY(); return liveChecks(J(k)).filter(function (c) { return !checkDone(k, c) && !ckUnknown(k, c) && c.due && c.due < t; }); }
function checksDoneCount(k) { return liveChecks(J(k)).filter(function (c) { return checkDone(k, c); }).length; }
function cardTitle(c) { return c.title; }
/* a standard date that falls on or before the day the job was won is left blank, so a job is never late the moment it is saved */
/* a starter card has the usual deadline of its kind, unless it has a rule of its own */
function startRule(s) { return s.rule || (kindRec(s.kind) || {}).due || null; }
function stdDue(j, rule) { var x = ruleDue(j, rule); return x && j.won && x <= j.won ? "" : x; }
function ruleWords(r) { if (!r) return "no standard date"; var n = Math.abs(r.days || 0), w = { won: "the day won", first: "the first event day", last: "the last event day" }[r.from]; return n === 0 ? w : n + " day" + (n === 1 ? "" : "s") + (r.days < 0 ? " before " : " after ") + w; }
function jlog(j, text) { (j.log = j.log || []).push({ at: nowStamp(), who: P(state.who), t: text }); }

/* signed papers: a signed quotation holds lines, and its amount is their sum. A variation order holds the approved change lines ticked on it. */
function isVO(p) { return !!p && p.kind === "vo"; }
function paperOf(job, id) { return CM(job).signed.filter(function (s) { return s.id === id; })[0] || null; }
function plTotal(x) {
  if (typeof x.price !== "number") return null;
  return qtySum(x.price, typeof x.qty === "number" ? x.qty : 1, x.times, svcOf(x));
}
function voItems(job, p) { return jl(job).filter(function (l) { return l.vo && l.vo === p.no; }); }
function paperAmt(job, p) {
  if (isVO(p)) return r2(sum(voItems(job, p), function (l) { return linePrice(l) || 0; }));
  if (!p.lines || !p.lines.length) return p.amt || 0;
  return r2(sum(p.lines, function (x) { if (x.kind === "opt") return 0; return x.amt || 0; }));
}
/* a provisional sum is a line on the signed quotation: set aside, drawn by confirmed items, waiting on items not yet confirmed, and what is left */
function provSums(job) {
  job = job === undefined ? state.job : job; var out = [];
  CM(job).signed.forEach(function (p) {
    (p.lines || []).forEach(function (x) {
      if (x.kind !== "prov") return;
      var on = jl(job).filter(function (l) { return l.prov === x.id && (l.st !== "dropped" || handsBack(l)) && priceState(l) !== "opt"; }), ls = on.filter(function (l) { return !handsBack(l); }), back = r2(-sum(on.filter(function (l) { return handsBack(l) && ["in", "kept"].indexOf(priceState(l)) >= 0; }), linePrice));
      var drawn = r2(sum(ls.filter(isYes), function (l) { return linePrice(l) || 0; })), wait = r2(sum(ls.filter(function (l) { return !isYes(l); }), function (l) { return linePrice(l) || 0; }));
      out.push({ id: x.id, paper: p.id, no: p.no, d: x.d, amt: x.amt || 0, drawn: drawn, wait: wait, back: back, left: r2((x.amt || 0) - drawn - wait - back), n: ls.length });
    });
  });
  return out;
}
function provName(job, id) { var s = provSums(job).filter(function (x) { return x.id === id; })[0]; return s ? s.d : "a provisional sum"; }
function jobSections(job) { var out = []; jl(job).forEach(function (l) { if (l.sec && out.indexOf(l.sec) < 0) out.push(l.sec); }); CM(job).signed.forEach(function (p) { (p.lines || []).forEach(function (x) { if (x.sec && out.indexOf(x.sec) < 0) out.push(x.sec); }); }); return out; }
function catProofs(cat) { return ((D.options || {}).categories || []).some(function (c) { return c.n === cat && c.proofs; }); }
function newItem(job, o) {
  var l = { id: nid("i"), job: job, g: "change", paper: "", n: "", sec: "", desc: "", cat: "", qty: "", qn: null, unit: "", times: null, tw: "", basis: "price", unitPrice: null, pp: false, svc: null, price: null, markup: null, priceAuto: false, follow: false, prov: "", opt: false, own: false, from: false, ck: "", of: "", removedBy: "", opts: [], optPick: "", st: "quoted", prevSt: "", yes: null, booked: null, why: "", ov: null, extras: [], est: false, vo: "", card: "", needBy: "", orderBy: "", recheck: "", proofSent: "", proofOk: "", closedCard: "", pick: "", costs: [], nc: false, hist: [], approved: null };
  Object.keys(o || {}).forEach(function (k) { l[k] = o[k]; }); l.qty = qtyText(l); return l;
}
/* the change line that takes a signed line off the client price: a minus line waiting for the client's yes */
function creditLineFor(l, kind) {
  var p = linePrice(l) || 0, c = newItem(l.job, { n: (kind === "swapout" ? "Swap out: " : "Remove: ") + l.n, sec: l.sec, cat: l.cat, qn: typeof l.qn === "number" ? -l.qn : null, unit: typeof l.qn === "number" ? l.unit : "", times: l.times, ck: kind || "remove", of: l.id, price: p ? -p : 0, basis: "price" }); if (l.direct) c.direct = true;
  hist(c, "Added as a change line: takes " + l.n + " off the client price"); D.items.push(c); return c;
}

/* ---------- money totals ---------- */
/* 2 currencies are never added. Client prices (fixed, allowYes, extraWait, budget ...) are in the job's price currency.
   Our cost and every price that a margin is worked out from (costYes, priceYesCosted, ownP, ...Costed) are in the home currency. */
function totals(job) {
  job = job === undefined ? state.job : job;
  var t = { fixed: 0, allowYes: 0, allowWait: 0, extraYes: 0, extraWait: 0, costYes: 0, priceYesCosted: 0, costNoPrice: 0, ownP: 0, missingYes: 0, missing: 0, extraWaitC: 0, extraWaitCosted: 0, allowWaitC: 0, allowWaitCosted: 0, voYes: 0, costRecheck: 0, unusedDropped: 0, direct: 0, directPap: 0, optWait: 0, paid: 0, toPay: 0, booked: 0, notBooked: 0 };
  var all = jl(job);
  all.forEach(function (l) {
    var c = lineCost(l), p = linePrice(l) || 0, hp = inHome(p, job), cr = isCredit(l), at = priceState(l, all);
    /* the client pays the supplier: it is on the paper, and in none of our sums */
    if (l.direct) { if (l.g !== "signed" && (isYes(l) || (l.st === "dropped" && inPaper(l)))) { t.direct += p; if (inPaper(l)) t.directPap += p; } return; }
    /* an optional line counts once the client says yes to it */
    if (at === "opt") { t.optWait += p; if (!l.own && !cr && c === null) t.missing++; return; }
    /* a signed line that was dropped stays in the client price until a change line takes it off */
    if (l.st === "dropped" && l.g !== "signed" && inPaper(l) && !l.nc) t.voYes += p;
    if (l.st === "dropped") { if (at === "kept" && !takesOff(l)) t.unusedDropped += p; return; }
    if (l.g === "signed") t.fixed += p;
    else if (l.prov && !handsBack(l)) { if (isYes(l)) t.allowYes += p; else { t.allowWait += p; if (c !== null) { t.allowWaitC += c; t.allowWaitCosted += hp; } } }
    else { if (isYes(l)) { if (l.vo) t.voYes += p; else t.extraYes += p; } else { t.extraWait += p; if (l.own || c !== null) { t.extraWaitC += l.own ? 0 : c; t.extraWaitCosted += hp; } } }
    /* margin: our own fee counts, at no cost. A line that takes a signed line off is left out with the line it removes; a minus line for fewer counts with no cost */
    if (isYes(l) && !takesOff(l) && !handsBack(l)) {
      if (l.own) { t.ownP += hp; t.priceYesCosted += hp; }
      else if (c !== null || cr) {
        var s = costState(l), bare = !l.nc && typeof linePrice(l) !== "number"; t.costYes += c || 0; if (bare) t.costNoPrice += c || 0; else t.priceYesCosted += hp; if (l.est) t.costRecheck += c || 0;
        t.paid += s.paid; t.toPay += r2(s.inv - s.paid); if (l.booked) t.booked += s.rest; else t.notBooked += s.rest;
      } else t.missingYes++;
    }
    if (!l.own && !cr && c === null) t.missing++;
  });
  ["costYes", "priceYesCosted", "costNoPrice", "ownP", "paid", "toPay", "booked", "notBooked"].forEach(function (k) { t[k] = r2(t[k]); });
  t.costPriced = r2(t.costYes - t.costNoPrice); t.margin = r2(t.priceYesCosted - t.costPriced); t.supP = r2(t.priceYesCosted - t.ownP); t.supM = r2(t.supP - t.costPriced);
  t.sums = provSums(job);
  t.signed = r2(sum(CM(job).signed.filter(function (p) { return !isVO(p); }), function (p) { return paperAmt(job, p); }));
  var dq = sum(CM(job).signed, function (p) { return isVO(p) ? 0 : sum(p.lines || [], function (x) { var it = x.kind === "line" && x.item ? itemById(x.item) : null; return it && it.direct ? x.amt || 0 : 0; }); });
  t.direct = r2(t.direct + dq); t.directPap = r2(t.directPap + dq);
  t.allow = r2(sum(t.sums, function (s) { return s.amt; }));
  t.budget = r2(t.signed - dq + t.extraYes + t.voYes);
  t.allowBack = r2(sum(t.sums, function (s) { return s.back; })); t.allowLeft = r2(t.allow - t.allowYes - t.allowWait - t.allowBack);
  t.allowOver = r2(sum(t.sums, function (s) { return s.left < -0.005 ? -s.left : 0; }));
  t.barWait = r2(sum(t.sums, function (s) { return Math.min(s.wait, Math.max(0, s.amt - s.drawn - s.back)); }));
  t.left = r2(sum(t.sums, function (s) { return Math.max(0, s.left); }) + Math.max(0, t.unusedDropped));
  t.used = r2(t.budget - t.left - t.barWait);
  t.signedGap = 0;
  return t;
}
/* ---------- All jobs ---------- */
var JSTAT = { late: "Late", risk: "At risk", ok: "On track" }, JBADGE = { late: "badge-bad", risk: "badge-warn", ok: "badge-good" };
/* the countdown runs to the next date row that is not over. While a row runs it reads "Event day 2 of 4"; "Event +N" starts after the last day. */
function jobCount(j) {
  var t = TODAY(), rows = (j.dates || []).filter(function (d) { return d.start; }).slice().sort(function (a, b) { return a.start < b.start ? -1 : 1; });
  if (!rows.length) return { big: "No date", toGo: null, row: null };
  var cur = rows.filter(function (d) { return d.start <= t && (d.end || d.start) >= t; })[0];
  if (cur) { var n = days(cur.start, cur.end || cur.start) + 1; return { big: n > 1 ? "Event day " + (days(cur.start, t) + 1) + " of " + n : "Event day", toGo: 0, row: cur, on: true }; }
  var next = rows.filter(function (d) { return d.start > t; })[0];
  if (next) return { big: "T-" + days(t, next.start), toGo: days(t, next.start), row: next };
  return { big: "Event +" + days(jE(j), t), toGo: -days(jE(j), t), row: null };
}
function jobStatus(k) {
  var j = J(k), od = overdue(k), toGo = jobCount(j).toGo, lc = lateChecks(k), sl = stageLate(k);
  if (lc.length) return { s: "late", r: 0, why: '"' + lc[0].t + '" was due ' + dShort(lc[0].due) };
  if (sl) return { s: "late", r: 0, why: 'still at "' + sl.t + '", due ' + dShort(sl.due) };
  if (od.length && toGo !== null && toGo <= D.settings.nearEventDays) return { s: "late", r: 0, why: "overdue work inside the last " + D.settings.nearEventDays + " days" };
  if (od.length) return { s: "risk", r: 1, why: od.length + " overdue" };
  if (problems(k).some(function (p) { return p.rule === 9 && !p.seen; })) return { s: "risk", r: 1, why: "booked or paid before the deposit cleared" };
  return { s: "ok", r: 2, why: "nothing overdue" };
}
function countHtml(j) { var cn = jobCount(j); return '<span class="c10-t29' + (cn.big.length > 9 ? " w2-t18" : "") + '">' + cn.big + "</span>"; }
function jobRow(k) {
  var j = J(k), open = jobCards(k).filter(function (c) { return !isDone(c); });
  var od = overdue(k), st = jobStatus(k), lc = lateChecks(k), t = TODAY(), cn = jobCount(j), lcs = liveChecks(j);
  var ho = lcs.filter(function (c) { return c.role === "handover"; })[0], hoDone = !ho || checkDone(k, ho), nSt = j.stages.length;
  var hoLate = !hoDone && ho.due && ho.due < t, nCk = checksDoneCount(k);
  var ckTip = nCk + " of " + lcs.length + " checks done" + (lc.length ? ", " + lc.length + " late" : "") + (hoLate ? ". Not handed over: it was due " + dShort(ho.due) + ", " + days(ho.due, t) + " days ago" : "");
  var nextC = open.filter(function (c) { return nextDue(c); }).sort(function (a, b) { return nextDue(a) < nextDue(b) ? -1 : 1; })[0];
  var fact = function (label, main, sub, none) { return '<div class="a-f"><span class="k-lab" data-fact="' + label + '">' + label + '</span><span class="a-fv' + (none ? " none" : "") + '" data-fv="1">' + main + "</span>" + (sub ? '<span class="small">' + sub + "</span>" : "") + "</div>"; };
  var nextF = nextC ? fact("Next deadline", '<span class="linky" data-card="' + nextC.id + '" title="' + esc(nextC.title.split("|")[0].trim()) + '">' + esc(nextC.title.split("|")[0].trim()) + "</span>", dShort(nextDue(nextC)) + (isLate(nextC) ? ", late" : "") + " &middot; " + esc(P(nextC.owner))) : fact("Next deadline", "Nothing open", "", true);
  var oldest = od.length ? days(od[0], t) : 0;
  var overF = od.length ? fact("Overdue", od.length + " task" + (od.length === 1 ? "" : "s"), "oldest " + oldest + " day" + (oldest === 1 ? "" : "s")) : fact("Overdue", "None", "", true);
  var chN = open.filter(function (c) { return c.list === LR("chase"); }).length;
  var dec = {}; open.filter(function (c) { return c.list === LR("decide"); }).forEach(function (c) { dec[c.owner] = (dec[c.owner] || 0) + 1; });
  var wait = [chN ? esc(LR("chase")) + " " + chN : ""].concat(Object.keys(dec).map(function (p) { return esc(P(p)) + " " + dec[p] + " in " + esc(LR("decide")); })).filter(Boolean);
  var cl = clientName(k);
  var ds = (j.dates || []).filter(function (d) { return d.start; }), many = ds.length > 1;
  var when = !ds.length ? "" : many ? (cn.row ? (cn.on ? "now " : "next ") + dShort(cn.row.start) : "last day " + dShort(jE(j))) : dSpan(ds[0].start, ds[0].end);
  var place = many ? jWhen(j) : ds.length ? [ds[0].venue, ds[0].city].filter(Boolean).join(", ") : "";
  var meta = [cl && j.name.toLowerCase().indexOf(cl.toLowerCase()) < 0 ? cl : "", place].filter(Boolean).map(esc).join(" &middot; ");
  var segs = j.stages.map(function (s, i) { return "<i" + (i <= j.stage ? ' class="k-mgain' + (i === j.stage ? " now" : "") + " w2-m-" + st.s + '"' : "") + "></i>"; }).join("");
  return '<div class="c10-jc linky" data-job="' + k + '" role="link" tabindex="0" aria-label="Open ' + esc(j.short) + '">' + jobStrip(k) +
    '<div class="c10-top"><div class="c10-name" data-fact="Job"><div class="k-row">' + jobLabel(k, "", true) + trainTag(k) + '</div><div class="a-jn">' + esc(jobTitle(k) || j.name) + "</div>" + (meta ? '<div class="small">' + meta + "</div>" : "") + "</div>" +
    '<div class="c10-ev" data-fact="Event day">' + countHtml(j) + (when ? '<span class="small">' + esc(when) + "</span>" : "") + "</div></div>" +
    '<div class="c10-st"><span class="badge ' + JBADGE[st.s] + '" data-fact="Status">' + JSTAT[st.s] + '</span><span class="c10-why">' + esc(cap(st.why)) + "</span>" + jobFaces(j) + "</div>" +
    '<div class="a-stage"><span class="c10-stage" data-fact="Stage" data-fv="1"><b>' + esc(j.stages[j.stage].t) + "</b> stage " + (j.stage + 1) + " of " + nSt + '</span><span class="a-ck" title="' + ckTip + '"><i class=i-check-circle></i>' + nCk + " of " + lcs.length + '<span class="sr"> checks done</span></span></div>' +
    '<div class="k-meter a-seg" role="img" aria-label="Stage ' + (j.stage + 1) + " of " + nSt + '">' + segs + "</div>" +
    '<div class="c10-kv">' + nextF + overF + (wait.length ? fact("Waiting on", wait[0], wait.slice(1).join(", ")) : fact("Waiting on", "Nobody", "", true)) + "</div></div>";
}
/* who is on a job: the lead first, then the team; names in the tip */
function jobFaces(j) {
  var team = (j.team || []).filter(function (p) { return D.people[p] && p !== j.lead; });
  return '<span class="faces a-faces">' + face(j.lead).replace(' title="', ' title="Lead: ') + team.map(function (p) { return face(p); }).join("") + "</span>";
}
/* search and 3 compact filters. The sample job shows only while Settings says so. */
function jobF() { return state.jobF || (state.jobF = { q: "", status: "", lead: "", stage: "", training: false }); }
function jobFilterRows() {
  var F = jobF(), all = liveJobs(), base = all.filter(function (k) { return F.training || J(k).real !== false; }), q = F.q.trim().toLowerCase();
  var rows = base.filter(function (k) {
    var j = J(k);
    if (F.status && jobStatus(k).s !== F.status) return false;
    if (F.lead === "@me" ? !(j.lead === state.who || (j.team || []).indexOf(state.who) >= 0) : F.lead && j.lead !== F.lead) return false;
    if (F.stage !== "" && j.stage !== +F.stage) return false;
    if (q && [j.name, j.short, clientName(k), (j.contact || {}).name, j.kind].concat((j.dates || []).map(function (d) { return d.city + " " + d.venue; })).join(" ").toLowerCase().indexOf(q) < 0) return false;
    return true;
  });
  rows.sort(function (a, b) { var x = jobStatus(a).r - jobStatus(b).r; return x || (jS(J(a)) < jS(J(b)) ? -1 : 1); });
  return { all: all, base: base, rows: rows };
}
function renderJobRows() {
  var F = jobF(), r = jobFilterRows(), on = F.q.trim() || F.status || F.lead || F.stage !== "";
  document.getElementById("jobRows").innerHTML = r.rows.map(jobRow).join("") || '<div class="empty"><i class=i-brief></i>' + (!r.all.length ? '<b>No live jobs</b>Press "Add a job" to start one.' : on ? "<b>No job matches</b>Change the search or clear the filters." : '<b>No live jobs</b>Press "Add a job" to start one.') + "</div>";
  var sh = document.getElementById("jobShow"); if (sh) sh.innerHTML = (on ? r.rows.length + " of " : "") + r.base.length + " job" + (r.base.length === 1 ? "" : "s") + (on ? ' <button class="crumb small" type="button" data-jobfx="1">Clear the filters</button>' : "");
  return r;
}
function renderJobs() {
  var F = jobF(), all = liveJobs();
  var leads = {}; all.forEach(function (k) { leads[J(k).lead] = 1; });
  var sel = function (id, label, val, opts) { return '<select class="sel w2-jsel" id="' + id + '" aria-label="' + label + '">' + optsHtml(opts, val) + "</select>"; };
  var bar = document.getElementById("jobFilter");
  if (bar) bar.innerHTML = '<label class="fi w2-jq"><i class=i-search></i><input class="inp" id="jobQ" type="search" placeholder="Job, client, city or venue" aria-label="Search jobs" value="' + esc(F.q) + '"></label>' +
    sel("jobFS", "Status", F.status, [["", "Status: any"], ["late", "Late"], ["risk", "At risk"], ["ok", "On track"]]) +
    sel("jobFL", "Lead", F.lead, [["", "Lead: any"], ["@me", "Jobs I am on"]].concat(Object.keys(leads).map(function (p) { return [p, PL(p)]; }))) +
    sel("jobFG", "Stage", F.stage, [["", "Stage: any"]].concat(D.template.stages.map(function (s, i) { return [String(i), (i + 1) + ". " + s.t]; }))) +
    (F.training && sampleJobs().length ? '<label class="tick small w2-jt"><input type="checkbox" id="jobFT" checked> Show the sample job</label>' : "");
  var r = renderJobRows();
  document.getElementById("jobsRule").innerHTML = "How status is worked out " + itip("Late: a check or the job's stage is past its date, or work is overdue in the last " + D.settings.nearEventDays + " days before the event.\nAt risk: a card or step is overdue, or something was booked or paid before the deposit cleared.\nOn track: none of these.\nA date left blank is never late.");
  document.getElementById("cJobs").textContent = r.base.length;
  var closed = Object.keys(D.jobs).filter(shownJob).length - all.length;
  document.getElementById("closedBtn").textContent = "Closed jobs (" + closed + ")";
}

/* ---------- the job page: header, stage and checks ---------- */
function jobCanDelete(k) { var cm = CM(k); return !cm.signed.length && !copiesOf(k).length && !jl(k).length && !cm.invoices.some(function (v) { return !v.planned || v.rec.length; }); }
function dateGuests(d) { return (hasN(d.guests) ? " &middot; " + d.guests + " guests" : "") + (hasN(d.gmin) ? " &middot; " + d.gmin + " guaranteed" : ""); }
function jobHeadHtml(k) {
  var j = J(k), st = jobStatus(k), cn = jobCount(j), cl = clientName(k), ct = j.contact || {};
  var team = (j.team || []).filter(function (p) { return D.people[p] && p !== j.lead; });
  var facts = [cl ? esc(cl) : '<span class="miss">no client picked</span>', j.kind ? esc(j.kind) : "", typeof j.guests === "number" ? j.guests + " guests" : ""].filter(Boolean).join(" &middot; ");
  var who = [["user", ct.name, "Client contact"], ["mail", ct.email, "Contact email"], ["phone", ct.phone, "Contact phone"]].filter(function (x) { return x[1]; }).map(function (x) { return '<span title="' + x[2] + '"><i class=i-' + x[0] + "></i>" + (x[0] === "user" ? "Contact " : "") + esc(x[1]) + "</span>"; }).join("");
  var rows = (j.dates || []).filter(function (d) { return d.start; }), d1 = rows.length === 1 ? rows[0] : null;
  var when = d1 ? [d1.venue, d1.city].filter(Boolean).map(esc).join(", ") + (dateGuests(d1).replace(d1.venue || d1.city ? "" : " &middot; ", "")) : rows.length ? '<span class="w2-drs">' + rows.map(function (d) { var over = (d.end || d.start) < TODAY(); return '<span class="w2-dr' + (over ? " over" : "") + (cn.row === d ? " next" : "") + '">' + esc(dSpan(d.start, d.end)) + (d.city ? " &middot; " + esc(d.city) : "") + (d.venue ? " &middot; " + esc(d.venue) : "") + dateGuests(d) + (over ? " (over)" : "") + "</span>"; }).join("") + "</span>" : "";
  var bill = [isForeign(j.cur) ? (j.rate > 0 ? esc(j.cur) + " 1 = " + esc(HC()) + " " + j.rate : '<span class="miss">no rate yet</span>') : "", isForeign(j.cur) && !isForeign(PC(k)) ? "quotation in " + esc(HC()) : "", j.gstRate === null || j.gstRate === undefined ? "no GST" : "GST\u00a0" + j.gstRate + "%"].filter(Boolean).join(" &middot; ");
  var menu = state.jobMenu ? '<span class="w1-pmenu" role="menu"><button class="w1-mi" type="button" role="menuitem" data-act="editdates"><i class=i-cal></i>Edit dates</button><button class="w1-mi" type="button" role="menuitem" data-act="joblog"><i class=i-log></i>Change log</button><button class="w1-mi" type="button" role="menuitem" data-act="closejob"><i class=i-archive></i>Close job</button>' +
    (jobCanDelete(k) ? '<button class="w1-mi bad-text" type="button" role="menuitem" data-act="deljob"><i class=i-trash></i>Delete job</button>' : '<span class="small w2-mnote">A job with a paper, an item or a money record cannot be deleted.</span>') + "</span>" : "";
  var f4 = function (label, main, sub, cls) { return '<div class="a-hf' + (cls || "") + '"><span class="k-lab">' + label + '</span><span class="a-hv">' + main + "</span>" + (sub ? '<span class="small">' + sub + "</span>" : "") + "</div>"; };
  return '<div class="w2-jh1"><div class="w2-jhn"><h2 class="w2-jht">' + esc(jobTitle(k) || j.name) + trainTag(k) + '</h2><div class="small a-hm"><span>' + facts + "</span>" + who + "</div></div>" +
    '<div class="row-actions w2-jha" style="margin-top:0"><button class="btn" type="button" data-act="editjob">Edit job</button><span class="w1-pmw"><button class="btn btn-ico" type="button" data-jmenu="1" aria-haspopup="true" aria-expanded="' + !!state.jobMenu + '"' + (state.jobMenu ? "" : ' title="More"') + ' aria-label="More for this job"><i class=i-dots></i></button>' + menu + "</span></div></div>" +
    '<div class="w2-jh2">' + f4("Event", '<b class="w2-cnt">' + cn.big + "</b>" + (d1 ? "<span>" + esc(dSpan(d1.start, d1.end)) + "</span>" : ""), when) +
    f4("Status", '<span class="badge ' + JBADGE[st.s] + '">' + JSTAT[st.s] + "</span>", esc(cap(st.why))) +
    f4("Team", jobFaces(j), esc(PL(j.lead)) + " leads" + (team.length ? ", with " + team.map(function (p) { return esc(P(p)); }).join(", ") : "")) +
    f4("Billing", "<b>" + esc(j.cur || HC()) + "</b>", bill, " mny") + "</div>" +
    (j.note ? '<div class="small w2-jnote"><i class=i-note></i><span>' + esc(j.note) + "</span></div>" : "");
}
function jobLogRows(j) {
  var out = (j.stageLog || []).map(function (e) { return { at: e.date, who: e.who, t: "Stage: " + (j.stages[e.i] ? j.stages[e.i].t : "") + (e.note ? ". " + e.note : "") }; }).concat((j.log || []).map(function (e) { return { at: e.at, who: e.who, t: e.t }; }));
  out.forEach(function (e, i) { e.i = i; });
  return out.sort(function (a, b) { return a.at < b.at ? 1 : a.at > b.at ? -1 : b.i - a.i; });
}
function jobLogDlg() {
  var j = J(state.job), rows = jobLogRows(j);
  openDlg(head("Change log " + jobLabel(state.job), "Newest first.") + (rows.length ? '<div class="rows">' + rows.map(function (e) { return '<div class="a-log"><span>' + esc(e.t) + '</span><span class="small">' + dtShort(e.at) + (e.at.length <= 10 ? " " + e.at.slice(0, 4) : "") + " &middot; " + esc(e.who) + "</span></div>"; }).join("") + "</div>" : '<div class="empty"><i class=i-log></i>Nothing has changed on this job yet.</div>'));
}
function renderJob() {
  var job = state.job; if (!J(job)) return;
  var j = J(job), t = totals(), m = t.margin, mi = moneyIn(job), C = function (x) { return esc(cp(x, job)); }, drawn = r2(sum(t.sums, function (s) { return s.drawn; })), mt = moneyTile(job, mi);
  document.getElementById("jobAlarm").innerHTML = alarmHtml(job); document.getElementById("jobHead").innerHTML = jobHeadHtml(job);
  var nPap = CM().signed.length, nProv = t.sums.length, cnOff = r2(-sum(jl(job).filter(function (l) { return l.cn && isYes(l); }), function (l) { return linePrice(l) || 0; }));
  document.getElementById("kpis").innerHTML =
    (!canMoney() ? "" : kpi("price", "Client price", C(t.budget), [isForeign(PC(job)) && t.budget ? ["In " + esc(HC()) + " at " + PR(job), money(inHome(t.budget, job))] : null, nPap ? ["Signed papers", nPap] : null, t.extraYes ? ["Changes not on a paper", C(t.extraYes)] : null, cnOff ? ["Credit notes", C(-cnOff)] : null, nProv ? ["Provisional sum" + (nProv === 1 ? "" : "s"), C(t.allow), "Set aside inside the client price"] : null, nProv && (drawn || !t.allowBack) ? ["Already drawn", C(drawn)] : null, t.allowBack ? ["Handed back", C(t.allowBack), "Taken off by a variation order"] : null, Math.abs(t.direct) > 0.005 ? ["Client pays direct", C(t.direct), "On the paper, and not in our price"] : null].filter(Boolean), !nPap ? [noPaper(job).length ? "bad" : "warn", "No signed quotation"] : noPaper(job).length ? ["bad", "Needs a variation order"] : null)) +
    kpi("cost", "Our cost", money(t.costYes), [["Paid", t.paid], ["Invoiced, not paid", t.toPay], ["Not invoiced yet", r2(t.booked + t.notBooked)]].filter(function (x) { return x[1]; }).map(function (x) { return [x[0], money(x[1])]; }), t.missingYes ? ["bad", t.missingYes + " item" + (t.missingYes === 1 ? "" : "s") + " with no cost", "Confirmed by the client, no cost typed yet"] : null) +
    (!canMoney() ? "" : kpi("margin", "Margin", (t.priceYesCosted || m ? money(m) : '<span class="kpi-none">No cost yet</span>') + (t.priceYesCosted ? ' <span class="kpi-pct">' + pct(m, t.priceYesCosted) + "</span>" : ""), [t.priceYesCosted ? ["Costed items", money(t.priceYesCosted), "The client price of confirmed items that have a cost"] : null, t.ownP ? ["Supplier lines (" + pct(t.supM, t.supP) + ")", money(t.supM), "The margin on supplier lines alone"] : null].filter(Boolean), t.costRecheck ? ["warn", money(t.costRecheck) + " is an estimate", "That much of the cost is not final"] : null)) +
    (!canMoney() ? "" : kpi("money", 'Money in' + (mi.landed ? '<span class="kpi-w">, with GST</span>' : ""), money(mi.landed), mt.l, mt.t));
  var all = problems(job), pr = all.filter(function (p) { return !p.seen; }).sort(function (a, b) { return (a.grey - b.grey) || (warnSoon(a) - warnSoon(b)) || 0; });
  var cnt = { All: pr.length }; WKINDS.forEach(function (k) { cnt[k] = 0; }); pr.forEach(function (p) { cnt[warnKind(p)]++; });
  if (!state.wkind || (state.wkind !== "All" && !cnt[state.wkind])) state.wkind = "All";
  var kd = state.wkind, inK = pr.filter(function (p) { return kd === "All" || warnKind(p) === kd; });
  document.getElementById("warnCount").textContent = pr.length;
  document.getElementById("warnKinds").innerHTML = pr.length ? ["All"].concat(WKINDS).filter(function (k) { return k === "All" || cnt[k]; }).map(function (k) {
    var red = pr.filter(function (p) { return (k === "All" || warnKind(p) === k) && !warnSoon(p); }).length;
    return '<button type="button" class="wkind' + (k === kd ? " on" : "") + '" data-wkind="' + k + '" aria-pressed="' + (k === kd) + '" title="' + red + " already wrong, " + (cnt[k] - red) + ' coming up">' + k + " <span>" + cnt[k] + "</span></button>";
  }).join("") : "";
  document.getElementById("warnShowing").innerHTML = pr.length ? itip("Red is already wrong. Amber is coming up. The number on each kind is how many it has.") : "";
  var nFirst = window.matchMedia && window.matchMedia("(max-width:560px)").matches ? 1 : 3;
  var show = state.showAllWarn ? inK : inK.slice(0, nFirst);
  document.getElementById("jobWarns").innerHTML = (inK.length ? show.map(warnHtml).join("") : '<div class="a-none"><i class=i-check-circle></i>Nothing needs attention.</div>') +
    (inK.length > nFirst ? '<button class="btn btn-sm btn-ghost more-warn" type="button" data-act="morewarn">' + (state.showAllWarn ? "Show the first " + nFirst : "Show all " + inK.length + (kd === "All" ? "" : " " + kd)) + "</button>" : "");
  var nSeen = seenCount(job, all);
  document.getElementById("seenBtn").textContent = "Seen and resolved (" + nSeen + ")";
  /* stage and checks: the short answer first, the strip of dots, and every stage by name in the Change stage list */
  var td = TODAY(), nS = j.stages.length, cur = j.stages[j.stage], nx = j.stages[j.stage + 1], lastMove = j.stageLog[j.stageLog.length - 1];
  var dots = j.stages.map(function (s, i) {
    var cls = (i < j.stage ? " done" : i === j.stage ? " cur" : "") + (stageIsLate(j, i) ? " late" : "");
    return '<button type="button" class="step c8-dot' + cls + '" data-stage="' + i + '" title="' + (i + 1) + ". " + esc(s.t) + (s.due ? ", " + dShort(s.due) : "") + '"><i></i><span class="sr">' + (i + 1) + ". " + esc(s.t) + (s.due ? " " + dShort(s.due) : "") + "</span></button>";
  }).join("");
  var nxt = nx ? "Next: <b>" + esc(nx.t) + "</b>" + (nx.due ? ", " + dShort(nx.due) + ", " + (nx.due < td ? '<span class="bad-text">' + days(nx.due, td) + " days late</span>" : "in " + days(td, nx.due) + " day" + (days(td, nx.due) === 1 ? "" : "s")) : ", no date set") : "This is the last stage.";
  var stageSel = '<select class="sel w2-ssel" id="stageSel" aria-label="Change stage"><option value="">Change stage</option>' + j.stages.map(function (s, i) { return '<option value="' + i + '">' + (i + 1) + ". " + esc(s.t) + (s.due ? ", " + dShort(s.due) : ", no date") + (i === j.stage ? " (now)" : i < j.stage ? " (done)" : stageIsLate(j, i) ? " (late)" : "") + "</option>"; }).join("") + "</select>";
  document.getElementById("stageBox").innerHTML = '<div class="a-sh"><span class="k-lab">Stage ' + (j.stage + 1) + " of " + nS + "</span>" + (lastMove ? '<span class="small a-set">Set ' + dShort(lastMove.date) + " by " + esc(lastMove.who) + itip(lastMove.note) + "</span>" : "") + "</div>" +
    '<div class="a-sn"><span class="k-big">' + esc(cur.t) + "</span>" + (cur.due ? '<span class="small' + (stageIsLate(j, j.stage) ? " bad-text" : "") + '">' + (stageIsLate(j, j.stage) ? "was due " : "by ") + dShort(cur.due) + "</span>" : "") + "</div>" +
    '<div class="c8-dots" id="stageTrack" role="group" aria-label="The ' + nS + ' stages">' + dots + "</div>" +
    '<span class="c8-next">' + nxt + "</span>" +
    '<div class="a-sc">' + (nx ? '<button class="btn" type="button" data-stage="' + (j.stage + 1) + '">Move to the next stage</button>' : "") + stageSel + "</div>";
  var ck = j.checks.map(function (c, i) { var done = checkDone(job, c); var nk = !done && ckUnknown(job, c); return { c: c, i: i, done: done, nk: nk, late: !ckOff(j, c) && !done && !nk && c.due && c.due < td }; });
  var offC = ck.filter(function (x) { return ckOff(j, x.c); }), liveC = ck.filter(function (x) { return !ckOff(j, x.c); });
  var openC = liveC.filter(function (x) { return !x.done; }).sort(function (a, b) { return (b.late - a.late) || ((a.c.due || "9") < (b.c.due || "9") ? -1 : 1); });
  var doneC = liveC.filter(function (x) { return x.done; }), nLate = openC.filter(function (x) { return x.late; }).length;
  var ckRow = function (x) {
    var c = x.c, b = c.role === "booked" ? itemsBookedCount(job) : null, cd = checkDate(job, c);
    var when = x.done ? (cd ? dShort(cd) : "done") : x.nk ? "not known" : c.due ? dShort(c.due) + (x.late ? ", " + days(c.due, td) + " days late" : "") : "no date";
    return '<button type="button" class="ck c8-tick' + (x.done ? " done" : "") + (x.late ? " late" : "") + '" data-check="' + x.i + '" aria-label="' + (x.done ? "Done: " : x.nk ? "Not known: " : "Tick: ") + esc(c.t) + '"' + (x.nk ? ' title="The page has not been told if this is done. Ask someone who sees client prices."' : "") + '><i></i></button>' +
      '<span class="a-cn' + (x.done ? " c8-done" : "") + '">' + esc(c.t) + (b && !c.manual ? ' <span class="small">' + b.done + " of " + b.all + "</span>" : c.manual ? ' <span class="small">set by hand</span>' : "") + "</span>" +
      '<span class="small c8-when' + (x.late ? " bad-text" : "") + '">' + when + "</span>";
  };
  var nLog = jobLogRows(j).length;
  document.getElementById("checkRow").innerHTML = '<div class="k-row a-ch"><b>Checks</b><span class="small">' + doneC.length + " of " + liveC.length + " done" + (nLate ? ", " + nLate + " late" : "") + "</span>" + itip("Tick a check in any order.") + '<button class="btn btn-sm btn-ghost" type="button" data-act="addcheck"><i class=i-plus></i>Add a check</button></div>' +
    (openC.length ? '<div class="c8-cl">' + openC.map(ckRow).join("") + "</div>" : '<div class="a-none"><i class=i-check-circle></i>Every check is done.</div>') +
    (doneC.length ? (state.showDoneChecks ? '<div class="c8-cl">' + doneC.map(ckRow).join("") + '</div><button class="crumb small a-fold" type="button" data-act="donechecks">Fold the done checks</button>' :
      '<div class="small a-dn"><span>Done</span>' + doneC.map(function (x) { var cd = checkDate(job, x.c); return '<button class="a-dc" type="button" data-check="' + x.i + '"><i class=i-check></i>' + esc(x.c.t) + (cd ? " <span>" + dShort(cd) + "</span>" : "") + "</button>"; }).join("") + '<button class="crumb small" type="button" data-act="donechecks">Show</button></div>') : "") +
    (offC.length ? '<div class="small w2-off a-dn"><span>Not needed on this job</span>' + offC.map(function (x) { return '<button class="a-dc" type="button" data-check="' + x.i + '">' + esc(x.c.t) + "</button>"; }).join("") + "</div>" : "");
  var lb = document.getElementById("jobLogBtn"); if (lb) lb.textContent = "Change log (" + nLog + ")";
  renderQuotes(); renderFiles(); renderJobTasks();
  document.querySelectorAll("#jobTabs .tab").forEach(function (b) { b.classList.toggle("is-active", b.dataset.t === state.tab); });
  ["quotes", "tasks", "files"].forEach(function (k) { document.getElementById("t-" + k).hidden = k !== state.tab; });
}

/* ---------- jobs: add and edit. The form holds the job's facts; stage and check dates sit under Edit dates. ---------- */
var jobDraft = null, datesDraft = null, lostForm = null;
function clone(x) { return JSON.parse(JSON.stringify(x)); }
function nextColour() { var cs = D.template.jobColours || ["#2a78d6"], used = {}; Object.keys(D.jobs).forEach(function (k) { used[String(D.jobs[k].colour).toLowerCase()] = 1; }); return cs.filter(function (c) { return !used[c.toLowerCase()]; })[0] || cs[Object.keys(D.jobs).length % cs.length]; }
function shortTaken(s, skip) { s = String(s || "").trim().toLowerCase(); return Object.keys(D.jobs).filter(function (k) { return k !== skip && String(D.jobs[k].short).trim().toLowerCase() === s; })[0] || ""; }
/* the short name fills from the client's name, and stays open to change */
function shortFrom(name, skip, year) { var w = String(name || "").split(/[:,(]/)[0].trim().split(/\s+/); if (!w[0]) return ""; var s = w[0]; if (shortTaken(s, skip) && w[1]) s = w[0] + " " + w[1]; if (shortTaken(s, skip) && year) s = w[0] + " " + year; return s; }
function dateRowsHtml(rows, pre) {
  /* the guest numbers stay out of sight until a person asks for them, or 1 is there */
  var gs = rows.gs || rows.some(function (d) { return hasN(d.guests) || hasN(d.gmin); });
  return '<div class="w2-drows">' + rows.map(function (d, i) {
    var I = function (k, label, val, type, more) { return '<div class="field"><label for="' + pre + k + i + '">' + label + '</label><input class="inp" id="' + pre + k + i + '" data-dr="' + k + '" data-dri="' + i + '" type="' + (type || "text") + '" value="' + esc(val === 0 ? "0" : val || "") + '"' + (more || "") + "></div>"; };
    return '<div class="w2-drow">' + I("start", "First day" + (rows.length > 1 ? ", row " + (i + 1) : "") + " *", d.start, "date") + I("end", "Last day", d.end, "date") + I("city", "City", d.city) + I("venue", "Venue", d.venue) +
      (gs ? I("guests", "Guests", d.guests, "", ' inputmode="numeric"') + I("gmin", "Guaranteed to the venue", d.gmin, "", ' inputmode="numeric" placeholder="if any"') : "") +
      '<button class="x" type="button" data-drdel="' + i + '" aria-label="Remove date row ' + (i + 1) + '" title="Remove this date row"' + (rows.length > 1 ? "" : " disabled") + "><i class=i-x></i></button></div>";
  }).join("") + '</div><div class="k-row"><button class="btn btn-sm" type="button" data-dradd="1"><i class=i-plus></i>Add another date</button>' + itip("A roadshow is 1 job: add a row for each city or night.") + (gs ? "" : '<button class="crumb small" type="button" data-drguests="1">Guests for each date</button>') + "</div>";
}
function hasN(x) { return x !== undefined && x !== null && x !== ""; }
function readDateRows(rows) { rows.forEach(function (d, i) { ["start", "end", "city", "venue", "guests", "gmin"].forEach(function (k) { var el = dlg.querySelector('[data-dr="' + k + '"][data-dri="' + i + '"]'), g = k === "guests" || k === "gmin"; if (el && !(g && el.value.trim() === (hasN(d[k]) ? String(d[k]) : ""))) d[k] = el.value.trim(); }); }); }
function dateRowsErr(rows) {
  for (var g = 0; g < rows.length; g++) for (var x = 0; x < 2; x++) { var v = rows[g][["guests", "gmin"][x]], n0 = hasN(v) ? num(v) : 0; if (n0 === null || n0 < 0 || n0 !== Math.floor(n0)) return ["Guests", "Guaranteed to the venue"][x] + " takes a whole number, such as 250" + (rows.length > 1 ? " (date row " + (g + 1) + ")" : "") + "."; }
  for (var i = 0; i < rows.length; i++) { var d = rows[i], n = rows.length > 1 ? " (date row " + (i + 1) + ")" : ""; if (!d.start) return "Fill in: First day" + n + "."; if (!d.end) d.end = d.start; if (d.end < d.start) return "The last day cannot be before the first" + n + "."; }
  return "";
}
/* a date row as it is saved. A guest number that nobody typed leaves no trace on the record */
function dateRow(r) { var o = Object.assign({}, r, { id: r.id || nid("dr"), end: r.end || r.start }); ["guests", "gmin"].forEach(function (k) { if (k in o) o[k] = hasN(o[k]) ? num(o[k]) : null; }); return o; }
function jobForm(k, focus) {
  var isNew = !k, j = k ? J(k) : null, d0 = addDays(TODAY(), 30), ct = j ? j.contact || {} : {};
  jobDraft = { k: k || "", isNew: isNew, shortTyped: !isNew, okPast: false, okWon: false,
    v: j ? { client: j.client || "", newClient: "", name: j.name, short: j.short, kind: j.kind || "", guests: typeof j.guests === "number" ? String(j.guests) : "", cname: ct.name || "", cemail: ct.email || "", cphone: ct.phone || "", won: j.won, lead: j.lead, team: (j.team || []).slice(), colour: j.colour, cur: j.cur || HC(), pcur: j.priceCur || "", rate: j.rate === null || j.rate === undefined ? "" : String(j.rate), rateDate: j.rateDate || "", gst: j.gstRate === null || j.gstRate === undefined ? "" : String(j.gstRate), note: j.note || "", training: j.real === false }
      : { client: "", newClient: "", name: "", short: "", kind: "", guests: "", cname: "", cemail: "", cphone: "", won: TODAY(), lead: activePeople().indexOf(state.who) >= 0 ? state.who : activePeople()[0], team: [], colour: nextColour(), cur: HC(), pcur: "", rate: "", rateDate: TODAY(), gst: String(D.settings.gstRate), note: "", training: false, starters: (D.template.starters || []).map(function (s) { return s.id; }), qno: "", qdate: TODAY(), qfile: "" },
    dates: j ? clone(j.dates || []) : [{ id: "", start: d0, end: d0, city: "", venue: "" }] };
  if (!jobDraft.dates.length) jobDraft.dates.push({ id: "", start: "", end: "", city: "", venue: "" });
  renderJobForm(focus ? "#jf_" + focus : "#jf_client"); jobDraft.snap = JSON.stringify([jobDraft.v, jobDraft.dates]);
}
function renderJobForm(focus) {
  var d = jobDraft, v = d.v, isNew = d.isNew, fx = isForeign(v.cur), pcFix = !isNew && hasPrices(d.k);
  /* a job whose client prices are already typed in the home currency keeps them in it when its billing currency changes */
  if (pcFix && fx && !isForeign(PC(d.k))) v.pcur = "home";
  var I = function (k, label, o) { o = o || {}; return '<div class="field' + (o.cls ? " " + o.cls : "") + '"><div class="a-lab"><label for="jf_' + k + '">' + label + "</label>" + itip(o.hint) + "</div>" + (o.options ? '<select class="inp" id="jf_' + k + '">' + optsHtml(o.options, v[k]) + "</select>" : '<input class="inp" id="jf_' + k + '" type="' + (o.type || "text") + '" value="' + esc(v[k] === null || v[k] === undefined ? "" : v[k]) + '"' + (o.ph ? ' placeholder="' + esc(o.ph) + '"' : "") + (o.attrs || "") + ">") + "</div>"; };
  var clients = Object.keys(D.clients).filter(function (c) { return !D.clients[c].madeUp || sampleOn(); }).sort(function (a, b) { return D.clients[a].name.localeCompare(D.clients[b].name); }).map(function (c) { return [c, D.clients[c].name]; });
  /* a freelancer sees only their own tasks, so cannot lead a job */
  var people = peopleList(v.lead).filter(function (p) { return p[0] === v.lead || D.people[p[0]].role !== "freelancer"; }), kinds = optOn("eventKinds", v.kind).map(function (x) { return [x, x]; });
  var html = '<div class="dlg-head"><div><div class="dlg-title">' + (isNew ? "Add a job" : "Edit job") + '</div><div class="small">' + (isNew ? "Stages and checks get their dates from the company standard." + (canMoney() ? " The signed quotation comes after Save." : "") : "Stage and check dates sit under Edit dates. " + itip("If the win or event dates change, dates still on the standard move with them.")) + '</div></div><button class="x" type="button" data-close="1" aria-label="Close"><i class=i-x></i></button></div>' +
    '<div class="form" data-jobform="1">' +
    '<div class="w1-part">Client and event</div><div class="g" style="--c:4">' +
    I("client", "Client", { options: [["", "Pick the client"]].concat(clients).concat([["@new", "+ New client"]]), cls: "w2" }) +
    (v.client === "@new" ? I("newClient", "New client's name *", { cls: "w2", ph: "The company that signs" }) : "") +
    I("name", "Job name *", { cls: "w2", ph: "Client: event name" }) + I("short", "Short name *", { hint: "The label of the job. It fills from the client, and every card shows it." }) + I("colour", "Label colour", { type: "color" }) +
    I("kind", "Kind of event", { options: [["", "Not picked"]].concat(kinds) }) + I("guests", "Guests", { ph: "250", attrs: ' inputmode="numeric"' }) +
    I("cname", "Client contact", { ph: "Name" }) + I("cemail", "Contact email", { type: "email", cls: "w2" }) + I("cphone", "Contact phone", {}) + "</div>" +
    '<div class="w1-part">Dates</div><div class="g" style="--c:4">' + I("won", "Won on *", { type: "date" }) + "</div>" + dateRowsHtml(d.dates, "jf_d") +
    '<div class="w1-part">Team</div><div class="g" style="--c:4">' + I("lead", "Job lead", { options: people }) + '<div class="field w3"><span class="w2-lab">Team members</span><div class="w2-team">' + activePeople().filter(function (p) { return p !== v.lead; }).map(function (p) { return '<label class="tick small"><input type="checkbox" data-jteam="' + p + '"' + (v.team.indexOf(p) >= 0 ? " checked" : "") + "> " + esc(P(p)) + "</label>"; }).join("") + "</div></div></div>" +
    '<div class="w1-part mny">Billing</div><div class="g mny" style="--c:4">' + I("cur", "Billing currency", { options: optOn("currencies", v.cur).map(function (c) { return [c, c]; }), hint: "The currency the client is invoiced in." }) +
    (fx ? I("rate", "Rate: " + esc(v.cur) + " 1 = " + esc(HC()), { ph: "1.35", hint: "The usual rate for this job. An invoice may use its own." }) + I("rateDate", "Rate typed on", { type: "date" }) + I("pcur", "Quotation priced in", { options: pcFix ? [v.pcur === "home" ? ["home", HC()] : ["", v.cur]] : [["", v.cur + ", the billing currency"], ["home", HC()]], hint: pcFix ? "Fixed: client prices are typed in it already." : "The currency of the signed quotation and every client price on this job." }) : "") +
    I("gst", "GST rate %", { ph: "blank = no GST", hint: "Blank means no GST on this job." }) + "</div>" +
    '<div class="w1-part">Note</div><div class="g" style="--c:4">' + I("note", "Shown at the top of the job", { cls: "w3" }) + '' + (v.training ? '<div class="field tickf"><label class="tick"><input type="checkbox" id="jf_training" checked> Sample job</label></div>' : "") + "</div>";
  if (isNew) {
    var sts = D.template.starters || [];
    html += '<div class="w1-part">Starter cards' + itip("Made when you press Save. Untick any this job does not need.") + '</div>' + (sts.length ? '<div class="a-starts">' + sts.map(function (s) { return '<label class="tick small"><input type="checkbox" data-jstart="' + s.id + '"' + (v.starters.indexOf(s.id) >= 0 ? " checked" : "") + "><span>" + esc(s.kind + ": " + s.t) + '</span><span class="small">' + esc(LR(s.list)) + '</span><span class="small">' + esc(ruleWords(startRule(s))) + "</span></label>"; }).join("") + "</div>" : '<div class="small">The standard has no starter cards.</div>') +
      '<div class="w1-part mny">Signed quotation' + itip("You can leave this blank. The lines go in on the next screen.") + '</div><div class="g mny" style="--c:4">' + I("qno", "Quotation number", { ph: "As printed on the paper" }) + I("qdate", "Signed on", { type: "date" }) + '<div class="field w2"><label for="jf_qfile">Signed file</label><input class="inp" id="jf_qfile" type="file" style="padding-top:5px">' + (v.qfile ? '<span class="hint">Now: ' + esc(baseName(v.qfile)) + "</span>" : "") + "</div></div>";
  }
  html += '<div class="err" id="formErr"></div><div class="form-foot sticky-foot"><button class="btn" type="button" data-close="1">Cancel</button><button class="btn btn-primary" type="button" data-jobsave="1">' + (isNew && canMoney() ? "Save and add the quotation" : "Save") + "</button></div></div>";
  var keep = jobDraft; openDlg(html); jobDraft = keep; dlg.classList.add("wide");
  var el = focus ? dlg.querySelector(focus) : null; if (el && el.focus) el.focus();
}
function readJobDraft() {
  var d = jobDraft; if (!d || !dlg.querySelector("[data-jobform]")) return;
  var v = d.v, g = function (k) { var el = document.getElementById("jf_" + k); return el ? el.value.trim() : undefined; };
  ["client", "newClient", "name", "short", "colour", "kind", "guests", "cname", "cemail", "cphone", "won", "lead", "cur", "rate", "rateDate", "pcur", "gst", "note", "qno", "qdate"].forEach(function (k) { var x = g(k); if (x !== undefined) v[k] = x; });
  var tr = document.getElementById("jf_training"); if (tr) v.training = tr.checked;
  v.team = []; dlg.querySelectorAll("[data-jteam]").forEach(function (b) { if (b.checked) v.team.push(b.dataset.jteam); });
  if (d.isNew) { v.starters = []; dlg.querySelectorAll("[data-jstart]").forEach(function (b) { if (b.checked) v.starters.push(b.dataset.jstart); }); var fn = fileName(document.getElementById("jf_qfile")); if (fn) v.qfile = fn + " (uploaded " + dShort(TODAY()) + ")"; }
  readDateRows(d.dates);
}
function saveJob() {
  readJobDraft(); var d = jobDraft, v = d.v, isNew = d.isNew, k = d.k, miss = [];
  if (v.client === "@new" && !v.newClient) miss.push("New client's name");
  if (!v.name) miss.push("Job name"); if (!v.short) miss.push("Short name"); if (!v.won) miss.push("Won on");
  if (miss.length) return err("Fill in: " + miss.join(", ") + ".");
  var de = dateRowsErr(d.dates); if (de) return err(de);
  var dup = shortTaken(v.short, k); if (dup) return err('The short name "' + v.short + '" is already used by ' + (D.jobs[dup].archived ? "a closed job" : "another job") + " (" + D.jobs[dup].name + "). Every card shows its job by this name, so type another.");
  var g = v.guests === "" ? null : num(v.guests); if (v.guests !== "" && (g === null || g < 0 || g !== Math.floor(g))) return err("Guests takes a whole number, such as 250.");
  var fx = isForeign(v.cur), rate = fx ? num(v.rate) : 1; if (fx && !(rate > 0)) return err("Type the exchange rate: " + v.cur + " 1 = " + HC() + " how much.");
  var npc = fx && v.pcur !== "home" ? v.cur : HC(); if (k && npc !== PC(k) && hasPrices(k)) return err("This job already has client prices in " + PC(k) + ", so they cannot turn into " + npc + ". Keep the billing currency " + PC(k) + ".");
  var gst = v.gst === "" ? null : num(v.gst); if (v.gst !== "" && (gst === null || gst < 0 || gst > 100)) return err("GST rate is a percent from 0 to 100, or blank for no GST.");
  var first = d.dates.map(function (r) { return r.start; }).sort()[0], j0 = k ? J(k) : null;
  /* an event day in the past, or a win after the event, is asked once */
  if (!d.okPast && first < TODAY() && (!j0 || jS(j0) !== first)) { if (!ask("The first event day, " + dLong(first) + ", is in the past. Is this right?")) return err("Change the event day, or press Save again and answer OK."); d.okPast = true; }
  if (!d.okWon && v.won > first && (!j0 || j0.won !== v.won || jS(j0) !== first)) { if (!ask("Won on " + dLong(v.won) + " is after the first event day, " + dLong(first) + ". Is this right?")) return err("Change the dates, or press Save again and answer OK."); d.okWon = true; }
  save();
  var client = v.client;
  if (client === "@new") { var same = Object.keys(D.clients).filter(function (c) { return D.clients[c].name.toLowerCase() === v.newClient.toLowerCase(); })[0]; client = same || nid("cl"); if (!same) D.clients[client] = { name: v.newClient, note: "" }; }
  var key = k || nid("j"), dates = d.dates.map(dateRow);
  if (isNew) {
    D.jobs[key] = { real: true, stage: 0, stageLog: [], log: [], seen: {}, archived: false, closed: null, dates: [], terms: [], stages: [], checks: [] }; D.clientMoney[key] = { signed: [], invoices: [] }; D.warnings[key] = []; D.files[key] = []; D.notes[key] = [];
    w4Fill();
  }
  var o = D.jobs[key], old = { won: o.won, dates: clone(o.dates || []), guests: o.guests }, blank = 0;
  Object.assign(o, { name: v.name, short: v.short, client: client, contact: { name: v.cname, email: v.cemail, phone: v.cphone }, kind: v.kind, guests: g, dates: dates, won: v.won, lead: v.lead, team: v.team.filter(function (p) { return p !== v.lead; }), colour: v.colour || nextColour(), cur: v.cur, priceCur: fx && v.pcur === "home" ? "home" : "", rate: rate, rateDate: fx ? v.rateDate || TODAY() : "", gstRate: gst, note: v.note, real: !v.training });
  if (isNew) {
    o.stages = D.template.stages.map(function (s) { var due = stdDue(o, s.rule); if (s.rule && !due) blank++; return { t: s.t, due: due }; });
    o.checks = D.template.checks.map(function (c) { var due = stdDue(o, c.rule); if (c.rule && !due) blank++; return { t: c.t, due: due, done: false, date: "", who: "", note: "", role: c.role || "", auto: c.role === "booked" || c.role === "deposit" || c.role === "paid", stage: c.stage === undefined ? null : c.stage, off: null, added: false }; });
    (D.template.starters || []).forEach(function (s) { if (v.starters.indexOf(s.id) < 0) return; var due = stdDue(o, startRule(s)); makeCard({ job: key, list: LR(s.list) || LR("do"), title: s.kind + ": " + v.short + " " + s.t + " | " + (due ? dShort(due) : "no date"), due: due, owner: v.lead, asked: "The job standard: a starter card" }); });
    jlog(o, "Job added");
  } else {
    var moved = old.won !== o.won || jS(old) !== jS(o) || jE(old) !== jE(o);
    var redate = function (cur, rule) { return moved && rule && (cur === ruleDue(old, rule) || cur === stdDue(old, rule)) ? stdDue(o, rule) : cur; };
    o.stages.forEach(function (s, i) { var tr = D.template.stages[i]; s.due = redate(s.due, tr && tr.rule); });
    o.checks.forEach(function (c) { var tr = D.template.checks.filter(function (x) { return x.t === c.t; })[0]; if (!c.added) c.due = redate(c.due, tr && tr.rule); });
    if (moved) jlog(o, "Win or event dates changed; dates still on the standard moved with them");
  }
  var newG = !isNew && guestLog(o, old);
  jobDraft = null; closeDlg();
  if (isNew) {
    go("job", { job: key, tab: "quotes" });
    if (canMoney()) signedForm("new", { no: v.qno, date: v.qdate, file: v.qfile });
    toast("Job added." + (blank ? " " + blank + " standard date" + (blank === 1 ? " falls" : "s fall") + " on or before the day it was won, so " + (blank === 1 ? "it is" : "they are") + " left blank. Fill them under Edit dates if needed." : "") + (canMoney() ? " Now add its signed quotation, or close this and do it later." : ""));
  } else { renderAll(); toast("Job saved." + (newG ? guestAsk(key) : "")); }
}
/* Edit dates: the event's date rows, then 1 row for each stage and each check */
function datesDlg(k) { var j = J(k || state.job); datesDraft = { k: k || state.job, dates: clone(j.dates || []), stages: j.stages.map(function (s) { return s.due; }), checks: j.checks.map(function (c) { return c.due; }) }; renderDatesDlg(); datesDraft.snap = JSON.stringify([datesDraft.dates, datesDraft.stages, datesDraft.checks]); }
function renderDatesDlg(focus) {
  var d = datesDraft, j = J(d.k);
  var row = function (kind, i, name, due, rule, off) { var std = rule ? ruleDue({ won: j.won, dates: d.dates }, rule) : ""; return '<div class="w2-dt' + (off ? " off" : "") + '"><label for="ed_' + kind + i + '">' + name + '</label><input class="inp" id="ed_' + kind + i + '" type="date" data-ed="' + kind + '" data-edi="' + i + '" value="' + esc(due || "") + '"><span class="small">' + (off ? "Not needed on this job" : rule ? (std ? "<b>" + dShort(std) + "</b> " : "") + esc(ruleWords(rule)) + (std && std <= j.won ? ", on or before the day won" : "") : "No standard date") + "</span></div>"; };
  var html = head("Edit dates " + jobLabel(d.k), "A date left blank is never late. " + itip("The company standard sets these from the day won (" + dShort(j.won) + ") and the event days. Change any of them for this job.")) +
    '<div class="form" data-datesform="1"><div class="w1-part">Event dates</div>' + dateRowsHtml(d.dates, "ed_d") +
    '<div class="w1-part">Stages <button class="btn btn-sm btn-ghost" type="button" data-edstd="1">Set every date to the standard</button></div><div class="w2-dt a-dth small"><span></span><span>Date</span><span>Standard</span></div><div class="w2-dts">' + j.stages.map(function (s, i) { var tr = D.template.stages[i]; return row("s", i, (i + 1) + ". " + esc(s.t), d.stages[i], tr && tr.rule); }).join("") + "</div>" +
    '<div class="w1-part">Checks</div><div class="w2-dt a-dth small"><span></span><span>Due</span><span>Standard</span></div><div class="w2-dts">' + j.checks.map(function (c, i) { var tr = c.added ? null : D.template.checks.filter(function (x) { return x.t === c.t; })[0]; return row("c", i, esc(c.t), d.checks[i], tr && tr.rule, ckOff(j, c)); }).join("") + "</div>" +
    '<div class="err" id="formErr"></div><div class="form-foot sticky-foot"><button class="btn" type="button" data-close="1">Cancel</button><button class="btn btn-primary" type="button" data-datessave="1">Save</button></div></div>';
  var keep = datesDraft; openDlg(html); datesDraft = keep; dlg.classList.add("wide");
  var el = focus ? dlg.querySelector(focus) : null; if (el && el.focus) el.focus();
}
function readDatesDraft() { var d = datesDraft; if (!d || !dlg.querySelector("[data-datesform]")) return; readDateRows(d.dates); dlg.querySelectorAll("[data-ed]").forEach(function (el) { (el.dataset.ed === "s" ? d.stages : d.checks)[+el.dataset.edi] = el.value; }); }
function saveDates() {
  readDatesDraft(); var d = datesDraft, j = J(d.k), de = dateRowsErr(d.dates); if (de) return err(de);
  save(); var n = 0;
  var oldWhen = jWhen(j), old = { dates: clone(j.dates || []), guests: j.guests }; j.dates = d.dates.map(dateRow);
  if (jWhen(j) !== oldWhen) { jlog(j, "Event dates changed from " + oldWhen + " to " + jWhen(j)); n++; }
  j.stages.forEach(function (s, i) { if ((s.due || "") !== (d.stages[i] || "")) { jlog(j, "Stage \"" + s.t + "\": date changed from " + (dShort(s.due) || "none") + " to " + (dShort(d.stages[i]) || "none")); s.due = d.stages[i] || ""; n++; } });
  j.checks.forEach(function (c, i) { if ((c.due || "") !== (d.checks[i] || "")) { jlog(j, "Check \"" + c.t + "\": due date changed from " + (dShort(c.due) || "none") + " to " + (dShort(d.checks[i]) || "none")); c.due = d.checks[i] || ""; n++; } });
  var newG = guestLog(j, old); n += newG;
  datesDraft = null; closeDlg(); renderAll(); toast(n ? "Dates saved: " + n + " change" + (n === 1 ? "" : "s") + ", written to the Change log." + (newG ? guestAsk(d.k) : "") : "Nothing changed.");
}
/* closing a job asks how it ended, and says what is still open */
function closeJobForm(k) {
  var j = J(k), open = jobCards(k).filter(function (c) { return !isDone(c); }).length, ck = liveChecks(j).filter(function (c) { return !checkDone(k, c) && !ckUnknown(k, c); }).length;
  var mi = moneyIn(k), toCome = r2(mi.toCome + mi.toMove), unpaid = supInvs(k).filter(invOpen).length;
  var still = [open ? open + " open card" + (open === 1 ? "" : "s") : "", ck ? ck + " check" + (ck === 1 ? "" : "s") + " not done" : "", canMoney() && toCome > 0.005 ? money(toCome) + " still to come from the client" : "", canMoney() && mi.left > 0.005 ? esc(cp(mi.left, k)) + " of the client price not billed yet" : "", unpaid ? unpaid + " supplier invoice" + (unpaid === 1 ? "" : "s") + " not paid" : "", noPaper(k).length ? noPaper(k).length + " confirmed item" + (noPaper(k).length === 1 ? "" : "s") + " with nothing signed" : ""].filter(Boolean);
  formDlg("Close job " + jobLabel(k), (still.length ? '<span class="a-open"><b><i class=i-warn></i>Still open</b>' + still.map(function (x) { return "<span>" + x + "</span>"; }).join("") + "</span>" : "Nothing is open on this job. ") + "It leaves All jobs and the board. You can reopen it from Closed jobs.", [
    { k: "how", label: "How it ended", type: "select", value: "finished", options: [["finished", "Finished: the event ran and the work is done"], ["cancelled", "Cancelled"]] },
    { k: "date", label: "Closed on", type: "date", value: TODAY(), req: true, cls: "a-half" },
    { k: "note", label: "Note", type: "textarea", ph: "Anything the next person should know" }], "Close the job", function (v) {
      if (v.how === "cancelled" && !v.note) return "Write why the job was cancelled.";
      if (noPaper(k).length && v.how !== "cancelled") return noPaper(k).length + " confirmed item" + (noPaper(k).length === 1 ? " has" : "s have") + " nothing signed. Get a signed paper, or take the yes back, then close the job.";
      save(); j.archived = true; j.closed = { how: v.how, date: v.date, note: v.note, by: P(state.who) }; jlog(j, "Job closed: " + v.how + (v.note ? ". " + v.note : ""));
      closeDlg(); state.job = liveJobs()[0]; go("jobs"); toast("Job closed. Find it under Closed jobs.");
    });
}
function deleteJobForm(k) {
  var j = J(k); if (!jobCanDelete(k)) { toast("This job has a signed paper, an item or a money record, so it can only be closed.", true); return; }
  if ((D.files[k] || []).some(lockFile) || D.cards.some(function (c) { return c.job === k && c.files.some(lockFile); })) { toast("This job holds a client paper, so a person with the client price tick deletes it.", true); return; }
  formDlg("Delete job " + jobLabel(k), "For a job added by mistake. It goes for good, with its cards, files and notes. Type the short name to confirm.", [{ k: "short", label: 'Type "' + j.short + '"', req: true }], "Delete the job", function (v) {
    if (v.short.toLowerCase() !== String(j.short).toLowerCase()) return "That is not the short name. Type " + j.short + ".";
    save(); delete D.jobs[k]; delete D.clientMoney[k]; delete D.warnings[k]; delete D.files[k]; delete D.notes[k]; if (D.copies) delete D.copies[k];
    D.cards = D.cards.filter(function (c) { return c.job !== k; }); D.quotes.forEach(function (q) { if (q.job === k) q.job = ""; });
    closeDlg(); state.job = liveJobs()[0]; go("jobs"); toast("Job deleted.");
  });
  dlg.querySelector("[data-formsave]").classList.add("a-del");
}
function closedJobsDlg() {
  var ks = Object.keys(D.jobs).filter(function (k) { return D.jobs[k].archived && shownJob(k); });
  openDlg(head("Closed jobs") + (ks.length ? '<div class="sub-rows">' + ks.map(function (k) { var j = J(k), c = j.closed; return '<div class="sub-row a-row">' + '<span class="grow"><span class="a-rt">' + lbl(k) + "<b>" + esc(jobTitle(k) || j.name) + '</b></span><span class="small">' + esc(jWhen(j)) + "</span>" + '<span class="small">' + (c ? (c.how === "cancelled" ? "Cancelled" : "Finished") + ", closed " + dShort(c.date) + " " + String(c.date).slice(0, 4) + " by " + esc(c.by) + (c.note ? ": " + esc(c.note) : "") : "Closed, no reason recorded") + '</span></span><button class="btn btn-sm" type="button" data-reopenjob="' + k + '">Reopen</button></div>'; }).join("") + "</div>" : '<div class="empty"><i class=i-archive></i>No closed jobs.</div>'));
}
/* the stage form: "Moved on" is the day the job moved, "This stage is due by" is the stage's own date */
function stageForm(i, jobKey) {
  var k = jobKey || state.job, j = J(k), s = j.stages[i], same = i === j.stage;
  var skipped = i > j.stage + 1 ? j.stages.slice(j.stage + 1, i).map(function (x) { return x.t; }) : [];
  var openCk = i > j.stage ? liveChecks(j).filter(function (c) { return typeof c.stage === "number" && c.stage < i && !checkDone(k, c) && !ckUnknown(k, c); }).map(function (c) { return c.t; }) : [];
  var need = skipped.length || openCk.length;
  var intro = same ? "The job is at this stage." : "Now at stage " + (j.stage + 1) + ", " + esc(j.stages[j.stage].t) + "." + (i < j.stage ? " Moving back is fine: it is written to the Change log." : "") +
    (need ? '<span class="a-open">' + (skipped.length ? "<b><i class=i-warn></i>This skips</b>" + skipped.map(function (x) { return "<span>" + esc(x) + "</span>"; }).join("") : "") + (openCk.length ? "<b><i class=i-warn></i>Checks still open</b>" + openCk.map(function (x) { return "<span>" + esc(x) + "</span>"; }).join("") : "") + "</span>You can still move it. Write why in the note." : "");
  var f = same ? [] : [{ k: "date", label: "Moved on", type: "date", value: TODAY(), req: true, grp: "a" }];
  f.push({ k: "due", label: "This stage is due by", type: "date", value: s.due, grp: same ? "" : "a", cls: same ? "a-half" : "" }, { k: "note", label: need ? "Why it moves on" : "Note", ph: "What happened" });
  formDlg(same ? "Edit this stage's date: " + esc(s.t) : "Move the job to: " + esc(s.t), intro, f, same ? "Save" : "Move the job", function (v) {
    if (!same && v.date > TODAY()) return "Moved on cannot be after today (" + dShort(TODAY()) + "). A job moves when it has happened.";
    if (!same && need && !v.note) return "Write a note: why the job moves on with " + (skipped.length ? "a stage skipped" : "checks still open") + ".";
    save(); var oldDue = s.due; s.due = v.due;
    if (!same) j.stageLog.push({ i: i, date: v.date, who: P(state.who), note: (i < j.stage ? "Moved back. " : skipped.length ? "Skipped " + skipped.join(", ") + ". " : "") + (v.note || "") });
    else if (v.note) jlog(j, "Stage \"" + s.t + "\": " + v.note);
    if (oldDue !== v.due) jlog(j, "Stage \"" + s.t + "\": date changed from " + (dShort(oldDue) || "none") + " to " + (dShort(v.due) || "none"));
    j.stage = i;
    closeDlg(); renderAll(); toast(same ? "Saved." : "Stage: " + s.t + ".");
  });
}
function checkOffForm(i, k) {
  var j = J(k), c = j.checks[i];
  formDlg("Not needed on this job", esc(c.t) + ". It is greyed, never deleted, and left out of the count. It can be made needed again.", [{ k: "why", label: "Reason", req: true, ph: "Why this job does not need it" }], "Mark not needed", function (v) {
    save(); c.off = { why: v.why, who: P(state.who), date: TODAY() }; jlog(j, "Check \"" + c.t + "\" marked not needed on this job: " + v.why); closeDlg(); renderAll(); toast(c.t + ": not needed on this job.");
  });
}
function addCheckForm(k) {
  var j = J(k);
  formDlg("Add a check", "A check for this job only. The company's 8 checks stay as they are.", [{ k: "t", label: "What must be done", req: true, ph: "Site visit done" }, { k: "due", label: "Due", type: "date", value: "", cls: "a-half" }], "Add the check", function (v) {
    if (j.checks.some(function (c) { return c.t.toLowerCase() === v.t.toLowerCase(); })) return "This job already has a check with that name.";
    save(); j.checks.push({ t: v.t, due: v.due, done: false, date: "", who: "", note: "", role: "", auto: false, stage: null, off: null, added: true }); jlog(j, "Check \"" + v.t + "\" added for this job"); closeDlg(); renderAll(); toast("Check added.");
  });
}
function checkForm(i, jobKey) {
  var k = jobKey || state.job, j = J(k), c = j.checks[i];
  if (c.off) {
    formDlg("Not needed on this job", esc(c.t) + ". Marked not needed on " + dShort(c.off.date) + " by " + esc(c.off.who) + ": " + esc(c.off.why), [], "Make it needed again", function () { save(); c.off = null; jlog(j, "Check \"" + c.t + "\" is needed again"); closeDlg(); renderAll(); toast(c.t + ": needed again."); });
    return;
  }
  if (ckOff(j, c)) {
    if (canMoney()) formDlg("Not needed on this job", esc(c.t) + ". The payment terms of this job hold no deposit, so there is nothing to clear. Mark 1 of the terms as the deposit and this check comes back.", [], "Payment terms", function () { if (state.job !== k || state.view !== "job") go("job", { job: k }); termsForm(); });
    else openDlg(head("Not needed on this job", esc(c.t) + ". The payment terms of this job hold no deposit."));
    return;
  }
  var tail = function () {
    var ff = dlg.querySelector(".form-foot"); if (!ff) return;
    ff.insertAdjacentHTML("afterbegin", '<span class="foot-left"><button class="btn btn-ghost" type="button" data-ckoff="' + i + '" data-ckjob="' + k + '">Not needed on this job</button>' + (c.added ? '<button class="btn btn-danger" type="button" data-ckdel="' + i + '" data-ckjob="' + k + '">Delete this check</button>' : "") + "</span>");
  };
  if (c.auto) {
    var b = c.role === "booked" ? itemsBookedCount(k) : null, m = c.manual || null, wd = m ? "" : checkDate(k, c);
    formDlg(esc(c.t) + (b ? " (" + b.done + " of " + b.all + ")" : ""), autoSay(k, c) + (wd ? " Done " + dShort(wd) + "." : "") + (c.note && canMoney() ? " Note: " + esc(c.note) + "." : "") + " If that is wrong, set it by hand and say why.", [
      { k: "due", label: "Due", type: "date", value: c.due, cls: "a-half" },
      { k: "manual", label: "Set it by hand", type: "checkbox", value: !!m },
      { k: "mdone", label: "Done (set by hand)", type: "checkbox", value: m ? !!m.done : checkDone(k, c) },
      { k: "mdate", label: "Done on", type: "date", value: m ? m.date : (wd || TODAY()), grp: "b" },
      { k: "why", label: "Why set by hand", value: m ? m.why : "", ph: "The client booked the venue directly", grp: "b" }], "Save", function (v) {
        if (v.manual && !v.why) return "Fill in: Why set by hand.";
        if (v.manual && v.mdone && !v.mdate) return "Fill in: Done on.";
        save(); if ((c.due || "") !== (v.due || "")) jlog(j, "Check \"" + c.t + "\": due date changed from " + (dShort(c.due) || "none") + " to " + (dShort(v.due) || "none"));
        if (!!c.manual !== !!v.manual || (v.manual && (!m || !!m.done !== !!v.mdone))) jlog(j, "Check \"" + c.t + "\" " + (v.manual ? "set by hand to " + (v.mdone ? "done" : "not done") + ": " + v.why : "ticks itself again"));
        c.due = v.due; c.manual = v.manual ? { done: !!v.mdone, date: v.mdone ? v.mdate : "", why: v.why, who: state.who } : null;
        closeDlg(); renderAll(); toast(c.t + (v.manual ? ": set by hand." : ": it ticks itself."));
      });
    tail(); return;
  }
  /* a check that shares its fact with a stage offers to move the job there too */
  var link = typeof c.stage === "number" && j.stages[c.stage] && j.stage < c.stage && !c.done ? c.stage : null;
  var f = [
    { k: "done", label: "Done", type: "checkbox", value: c.done },
    { k: "date", label: "Done on", type: "date", value: c.date || TODAY(), grp: "a" },
    { k: "who", label: "By", type: "select", value: c.who || state.who, options: peopleList(c.who), grp: "a" },
    { k: "note", label: "Note", value: c.note, ph: "Who confirmed it, and how" }];
  if (link !== null) f.push({ k: "move", label: "Also move the job to " + j.stages[link].t + " (stage " + (link + 1) + ")", type: "checkbox", value: true, hint: "The stage and this check record the same fact. It moves only if you tick Done." });
  f.push({ k: "due", label: "Due", type: "date", value: c.due, cls: "a-half" });
  formDlg("Tick a check", "", f, "Save", function (v) {
    if (v.done && !v.date) return "Fill in: Done on.";
    if (v.done && v.date > TODAY()) return "Done on cannot be after today.";
    save();
    if (v.done && !c.done) jlog(j, "Ticked \"" + c.t + "\": done on " + dShort(v.date) + " by " + P(v.who) + (v.note ? ". " + v.note : ""));
    else if (!v.done && c.done) jlog(j, "Unticked \"" + c.t + "\". It had been ticked as done on " + (dShort(c.date) || "no date") + " by " + P(c.who));
    else if (v.done && (c.date !== v.date || c.who !== v.who)) jlog(j, "\"" + c.t + "\" corrected: done on " + dShort(v.date) + " by " + P(v.who) + " (was " + (dShort(c.date) || "no date") + " by " + P(c.who) + ")");
    if ((c.due || "") !== (v.due || "")) jlog(j, "Check \"" + c.t + "\": due date changed from " + (dShort(c.due) || "none") + " to " + (dShort(v.due) || "none"));
    var mv = link !== null && v.move && v.done;
    Object.assign(c, { done: v.done, date: v.done ? v.date : "", who: v.done ? v.who : "", note: v.note, due: v.due });
    if (mv) { j.stageLog.push({ i: link, date: v.date, who: P(state.who), note: "Moved with the check \"" + c.t + "\"" }); j.stage = link; }
    closeDlg(); renderAll(); toast(c.t + (c.done ? ": done." : ": not done.") + (mv ? " The job moved to " + j.stages[link].t + "." : ""));
  });
  var ct = dlg.querySelector(".dlg-head .dlg-title"); if (ct) ct.insertAdjacentHTML("afterend", '<div class="a-ckn">' + esc(c.t) + "</div>");
  var dt = document.getElementById("f_done"), duef = document.getElementById("f_due");
  if (dt && duef) {
    var late = !c.done && c.due && c.due < TODAY(), dueBox = duef.closest(".field");
    dueBox.style.display = "none"; dueBox.setAttribute("data-duebox", "1");
    dt.closest(".field").classList.add("c8-donef");
    dt.closest(".field").insertAdjacentHTML("beforeend", '<span class="small c8-due' + (late ? " bad-text" : "") + '">' + (c.due ? (late ? "Was due " : "Due ") + dShort(c.due) : "No due date") + ' &middot; <button class="crumb small" type="button" data-showdue="1">change the due date</button></span>');
  }
  tail();
}
/* ---------- v11: types of job, the signed paper behind each line, and the alarm ---------- */
/* the 11 headings come from the priced lines of 9 won jobs. Each category sits under 1 heading; both lists are edited in Settings, Lists */
var TYPES0 = ["Event management", "Manpower", "Design and marketing", "Registration and website", "Venue, food and rooms", "Venue set-up and decor", "AV, photo and video", "Print and collaterals", "Gifts and swag", "Talent and entertainment", "Transport, travel and logistics"];
var CATG0 = { "Event management": 0, "Manpower": 1, "Design": 2, "Marketing": 2, "Registration and website": 3, "Software and data": 3, "Venue": 4, "Hotel rooms": 4, "Food and drink": 4, "Booths, backdrops and builds": 5, "Decor and flowers": 5, "Furniture and equipment": 5, "AV and stage": 6, "Photo and video": 6, "Print and signage": 7, "Gifts and swag": 8, "Performances and talent": 9, "Transport": 10, "Delivery and logistics": 10 };
var T_NONE = "Not sorted yet", T_CRED = "Sums set aside and credits";
/* a data file saved before v11 has no headings: they are added, with the categories they need */
function ownName(n) { return [T_NONE, T_CRED].some(function (z) { return z.toLowerCase() === String(n).toLowerCase(); }); }
function typesFill() {
  /* a signed item whose paper is not in the file has nothing signed behind it */
  D.items.forEach(function (l) { if (l.g === "signed" && !(((D.clientMoney || {})[l.job] || {}).signed || []).some(function (p) { return p.id === l.paper; })) { l.g = "change"; l.paper = ""; } });
  if (Array.isArray(D.options.groups)) D.options.groups.forEach(function (g) { if (!ownName(g.n)) return; var was = g.n; g.n = was + " (heading)"; D.options.categories.forEach(function (c) { if (c.g === was) c.g = g.n; }); });
  if (Array.isArray(D.options.groups) && D.options.groups.length) return;
  D.options.groups = TYPES0.map(function (n) { return { n: n, off: false }; });
  var cs = D.options.categories, has = function (n) { return cs.some(function (c) { return c.n.toLowerCase() === n.toLowerCase(); }); };
  ["Event management", "Design", "Marketing", "Registration and website", "Booths, backdrops and builds", "Delivery and logistics"].forEach(function (n) { if (!has(n)) cs.push({ n: n, off: false, proofs: n.indexOf("Booths") === 0 }); });
  cs.forEach(function (c) { if (!c.g && CATG0[c.n] !== undefined) c.g = TYPES0[CATG0[c.n]]; });
}
function catType(cat) { var c = cat && D.options.categories.filter(function (x) { return x.n === cat; })[0]; return c && c.g && D.options.groups.some(function (g) { return g.n === c.g; }) ? c.g : ""; }
function typeOf(l) {
  var t = catType(l.cat); if (!t && takesOff(l) && l.of && itemById(l.of)) t = catType(itemById(l.of).cat);
  return handsBack(l) ? T_CRED : t || (isCredit(l) ? T_CRED : T_NONE);
}
function typeOrder() { return D.options.groups.map(function (g) { return g.n; }).concat([T_NONE, T_CRED]); }
/* the categories in a select, under their headings */
function catOpts(val, blank) {
  var on = optOn("categories", val), one = function (c) { return '<option value="' + esc(c) + '"' + (c === val ? " selected" : "") + ">" + esc(c) + "</option>"; };
  return '<option value="">' + blank + "</option>" + D.options.groups.map(function (g) { return g.n; }).concat([""]).map(function (g) {
    var cs = on.filter(function (c) { return catType(c) === g; }); return !cs.length ? "" : '<optgroup label="' + esc(g || T_NONE) + '">' + cs.map(one).join("") + "</optgroup>";
  }).join("");
}
/* a first guess at the category from the words of a line, so a pasted quotation lands sorted. A person can change it */
var CGUESS = [[/table ?tent|badge|poster|signage|wayfinding|flyer|booklet|sticker|decal|printing|\bprint(s|ed)?\b/i, "Print and signage"], [/registration (form|page|system|website|platform)|microsite|website|rsvp/i, "Registration and website"], [/lanyard|t-?shirt|notebook|\bpens?\b|\bpins?\b|coaster|giveaways?$|gift|swag|tote|tumbler/i, "Gifts and swag"], [/deliver|packing|logistic|courier|storage/i, "Delivery and logistics"], [/backdrop|\bbooths?\b|3d (logo|letter)|fabricat|panel|photo ?wall/i, "Booths, backdrops and builds"], [/\bcrew\b|usher|manpower|helper|on-?site staff|extra staff|stagehand/i, "Manpower"], [/(event|project|overall) manage|coordination|on-?site management|management fee/i, "Event management"], [/sofa|chair|stool|\btables?\b|counter|furniture|rostrum/i, "Furniture and equipment"], [/dance|\bband\b|emcee|\bmc\b|performer|magician|violin|\bdj\b|musician/i, "Performances and talent"], [/photograph|videograph|filming|video edit|recording/i, "Photo and video"], [/\bav\b|audio|sound system|led (wall|screen)|projector|microphone|lighting|staging|livestream/i, "AV and stage"], [/transfer|coach|\bbus\b|private car|\bcars?\b|airfare|flight|transport/i, "Transport"], [/hotel room|room night|accommodation/i, "Hotel rooms"], [/lunch|dinner|canap|coffee|tea break|buffet|catering|beverage|drinks/i, "Food and drink"], [/ballroom|venue|meeting (room|space|package)/i, "Venue"], [/flower|floral|orchid|greenery|balloon|plants?\b/i, "Decor and flowers"], [/marketing|campaign|\bads?\b|\bedm\b/i, "Marketing"], [/design|artwork|key visual/i, "Design"]];
function guessCat(text) { var on = optOn("categories"), g = CGUESS.filter(function (x) { return x[0].test(String(text || "")) && on.indexOf(x[1]) >= 0; })[0]; return g ? g[1] : ""; }

/* every signed paper of a job has its own colour. Red is kept for "nothing signed" */
var PAPC = ["#2b5fd9", "#7a3fd1", "#0b7f86", "#b0418a", "#7d5a10", "#51627d"];
function papClr(job, p) { return PAPC[Math.max(0, CM(job).signed.indexOf(p)) % PAPC.length]; }
function papName(job, p) { var vo = isVO(p), same = CM(job).signed.filter(function (x) { return isVO(x) === vo; }); return vo ? "VO " + (same.indexOf(p) + 1) : "Quotation" + (same.length > 1 ? " " + (same.indexOf(p) + 1) : ""); }
function papOf(l) {
  var S = CM(l.job).signed;
  if (l.g === "signed") return paperOf(l.job, l.paper);
  if (l.vo) return S.filter(function (p) { return isVO(p) && p.no === l.vo; })[0] || null;
  if (l.prov && !handsBack(l) && isYes(l) && sumLeft(l) === true) return S.filter(function (p) { return (p.lines || []).some(function (x) { return x.id === l.prov; }); })[0] || null;
  return null;
}
/* an item drawn from a provisional sum is signed for only while there is money left in the sum: what was handed back or already drawn covers nothing */
function overSum(l) { return sumLeft(l) === false; }
/* is this item still inside its provisional sum: true, false, or null when this page cannot know. A person without the client price tick gets the answer from the database, not the amounts */
function sumLeft(l) {
  if (!l.prov || handsBack(l) || !isYes(l)) return true;
  if (!canMoney()) { var pl = null; CM(l.job).signed.forEach(function (p) { (p.lines || []).forEach(function (x) { if (x.id === l.prov) pl = x; }); }); return !pl ? false : pl._h && pl._h.items && LIVE.stands("items", l.id) ? pl._h.items.indexOf(l.id) < 0 : null; }
  var s = provSums(l.job).filter(function (x) { return x.id === l.prov; })[0]; if (!s) return false;
  var room = s.amt - s.back, on = jl(l.job).filter(function (x) { return x.prov === l.prov && isYes(x) && !handsBack(x); }).sort(function (a, b) { var x = a.yes && a.yes.date || "", y = b.yes && b.yes.date || ""; return x < y ? -1 : x > y ? 1 : (+String(a.id).replace(/\D/g, "") || 0) - (+String(b.id).replace(/\D/g, "") || 0); }); /* first yes, first served: moving a row changes nothing */
  for (var i = 0; i < on.length; i++) { room -= linePrice(on[i]) || 0; if (on[i] === l) return room >= -0.005; }
  return true;
}
/* what can go on a new signed paper: a yes that no paper holds yet */
function canPut(l) { return l.g === "change" && isYes(l) && !l.nc && !l.cn && !papOf(l) && (!l.prov || handsBack(l) || overSum(l)); }
/* a minus line that hands a sum back goes on a variation order only: on a quotation it would free the sum again */
function canQuo(l) { return canPut(l) && !handsBack(l); }
/* unknown = this page cannot tell if the provisional sum still covers it. paper = on a signed paper. none = the client said yes and nothing is signed. wait = no yes yet. free = nothing to sign for */
function papState(l) {
  if (papOf(l)) return "paper"; if (l.nc || l.cn || (l.direct && isYes(l))) return "free"; if (l.st === "dropped") return "gone"; if (!isYes(l)) return "wait"; if (l.g === "change" && sumLeft(l) === null) return "unknown";
  return isBare(l) ? "none" : "free";
}
function isBare(l) { var p = linePrice(l); return l.g === "change" && !l.cn && !l.direct && isYes(l) && (!l.prov || handsBack(l) || overSum(l)) && !papOf(l) && !l.nc && (p === null || p === undefined || Math.abs(p) > 0.005); }
function hasQuo(k) { return CM(k).signed.some(function (p) { return !isVO(p); }); }
function yesAgo(l) { var d = l.yes && l.yes.date ? days(l.yes.date, TODAY()) : null; return d === null ? "" : d <= 0 ? "today" : d + " day" + (d === 1 ? "" : "s"); }
function papCell(l) {
  var s = papState(l), p = papOf(l), cm = canMoney(), h = "";
  if (s === "paper") {
    var tip = (isVO(p) ? "Variation order " : "Signed quotation ") + p.no + (p.date ? ", signed " + dShort(p.date) : "") + (l.g === "signed" && l.sec ? ", " + l.sec : "") + (l.yes && l.yes.date && l.g !== "signed" ? ". The client said yes on " + dShort(l.yes.date) : ""), inn = "<i class=i-file></i>" + papName(l.job, p), at = ' style="--jc:' + papClr(l.job, p) + '" title="' + esc(tip) + '"';
    h = (cm ? '<button class="p-tag" type="button" data-editsigned="' + p.id + '"' + at + ' aria-label="' + esc(tip) + '. Open it">' + inn + "</button>" : '<span class="p-tag"' + at + ">" + inn + "</span>") + '<span class="small">' + esc(p.no) + "</span>";
  } else if (s === "none") {
    var out = l.voOut;
    h = '<span class="p-tag none"><i class=i-warn></i>Nothing signed</span><span class="small bad-text">' + (out ? esc(out.no) + " sent " + dShort(out.date) : "Yes " + (l.yes && l.yes.date ? dShort(l.yes.date) + ", " + yesAgo(l) : "with no date")) + "</span>" + (cm ? '<button class="crumb small" type="button" data-signed="' + (hasQuo(l.job) ? "vo" : "new") + '" data-for="' + l.id + '">Add the signed ' + (hasQuo(l.job) ? "VO" : "quotation") + "</button>" : "");
  } else if (s === "wait") h = '<span class="p-tag wait">Waiting for yes</span>';
  else if (s === "unknown") h = '<span class="p-tag wait">Not known</span><span class="small">if a signed paper covers it</span>';
  else if (s === "free") h = '<span class="p-tag free">' + (l.cn ? "Credit note" : l.nc ? "Not charged" : l.direct ? "Client pays direct" : "No charge") + "</span>";
  return '<span class="c-pap">' + h + "</span>";
}
/* the chips above the table are the colour key and the filter in 1 */
function papKey(job, all) {
  var F = state.qf && state.qf.job === job ? state.qf.k : "", n = function (f) { return all.filter(f).length; }, none = n(function (l) { return papState(l) === "none"; }), wait = n(function (l) { return papState(l) === "wait"; });
  var chip = function (k, cls, inn, c, tip) { return '<button type="button" class="wkind' + cls + (F === k ? " on" : "") + '" data-qf="' + esc(k) + '" aria-pressed="' + (F === k) + '"' + (tip ? ' title="' + esc(tip) + '"' : "") + ">" + inn + "<span>" + c + "</span></button>"; };
  return '<div class="x-key" role="group" aria-label="Show the lines of 1 paper">' + chip("", "", "All", n(function (l) { return l.st !== "dropped"; })) +
    (none ? chip("none", " bad", "<b>Nothing signed</b>", none, "The client said yes, and no signed paper shows it") : "") +
    CM(job).signed.map(function (p) { return chip("p:" + p.id, "", '<i class="x-dot" style="--jc:' + papClr(job, p) + '"></i><b>' + papName(job, p) + "</b>" + esc(p.no), n(function (l) { return papOf(l) === p; }), (p.date ? "Signed " + dShort(p.date) : "No date") + (canMoney() ? ", " + cp(paperAmt(job, p), job) : "")); }).join("") +
    (wait ? chip("wait", "", '<i class="x-dot w"></i>Waiting for yes', wait) : "") + "</div>";
}
function papShow(l, F) { return !F || (F.indexOf("p:") === 0 ? (papOf(l) || {}).id === F.slice(2) : papState(l) === F); }

/* the alarm: a yes that nothing signed backs up is money we may never be paid. It has no close button. It goes when the item is on a signed paper, or the yes is taken back */
function bareSay(k) {
  var ls = noPaper(k); if (!ls.length) return null;
  var amt = r2(sum(ls, function (l) { return linePrice(l) || 0; })), first = ls.map(function (l) { return l.yes && l.yes.date || ""; }).filter(Boolean).sort()[0] || "", d = first ? Math.max(0, days(first, TODAY())) : null;
  var outs = []; ls.forEach(function (l) { if (l.voOut && outs.indexOf(l.voOut) < 0 && !outs.some(function (o) { return o.no === l.voOut.no; })) outs.push(l.voOut); });
  return { ls: ls, amt: amt, d: d, n: ls.length + " item" + (ls.length === 1 ? "" : "s"), age: d === null ? "" : d === 0 ? "since today" : d + " day" + (d === 1 ? "" : "s"), outs: outs, unsent: ls.filter(function (l) { return !l.voOut; }).length, quo: hasQuo(k) };
}
function alarmHtml(k) {
  var a = bareSay(k); if (!a) return ""; var cm = canMoney();
  var names = a.ls.slice(0, 3).map(function (l) { return '<button type="button" data-openline="' + l.id + '">' + esc(sn(l)) + "</button>" + (l.yes && l.yes.date ? " (yes " + dShort(l.yes.date) + ")" : ""); }).join(", ") + (a.ls.length > 3 ? " and " + (a.ls.length - 3) + " more" : "");
  var step = a.outs.map(function (o) { var n = days(o.date, TODAY()); return esc(o.no) + " went to the client " + dShort(o.date) + " and is not signed" + (n > 0 ? " after " + n + " day" + (n === 1 ? "" : "s") : " yet") + "."; }).join(" ") + (a.unsent ? (a.outs.length ? " " + a.unsent + " more to put on a variation order." : a.quo ? " Send the client a variation order and get it signed." : " Get the quotation signed.") : "");
  return '<div class="x-al" role="alert"><i class=i-warn></i><div class="x-alt"><b>' + (cm && Math.abs(a.amt) > 0.005 ? esc(cp(a.amt, k)) : a.n) + " <em>confirmed, </em>nothing signed" + (a.d > 0 ? " for " + a.age : "") + "</b><span>" + names + ". " + step + "</span></div>" +
    (cm ? '<div class="x-ala">' + (a.unsent && a.quo ? '<button class="btn" type="button" data-vosent="1">VO sent</button>' : "") + '<button class="btn x-go" type="button" data-signed="' + (a.quo ? "vo" : "new") + '">Add the signed ' + (a.quo ? "VO" : "quotation") + "</button></div>" : "") + "</div>";
}
function jobStrip(k) { var a = bareSay(k); return !a ? "" : '<div class="x-js"><i class=i-warn></i>' + (canMoney() && Math.abs(a.amt) > 0.005 ? esc(cp(a.amt, k)) + " confirmed, nothing signed" : a.n + " confirmed, nothing signed") + (canMoney() || a.d ? "<span>" + (canMoney() ? a.n + (a.d ? ", " : "") : "") + (a.d ? a.age : "") + "</span>" : "") + "</div>"; }
/* once the page scrolls past it, the alarm becomes 1 slim line, so it stays in view and hides little */
function alarmSlim() {
  var a = document.querySelector("#jobAlarm .x-al"), k = document.getElementById("kpis"); if (!a || !k || !a.offsetHeight) return;
  var full = +a.dataset.h || 0, slim = a.classList.contains("x-slim"); if (!slim) { full = a.offsetHeight; a.dataset.h = full; }
  var stuck = k.getBoundingClientRect().top - full - 16 < 48; if (stuck === slim) return;
  a.classList.toggle("x-slim", stuck); a.style.marginBottom = stuck ? full - a.offsetHeight + "px" : "";
}
window.addEventListener("scroll", alarmSlim, { passive: true }); window.addEventListener("resize", function () { var a = document.querySelector("#jobAlarm .x-al"); if (a) { a.classList.remove("x-slim"); a.style.marginBottom = ""; } alarmSlim(); });
/* open the table at 1 line: no filter, its heading open */
function showLine(l) { state.qf = null; var f = state.foldGrp || (state.foldGrp = {}); if (l.st === "dropped") f.dropped = false; else f["t" + typeOrder().indexOf(typeOf(l))] = false; }
/* the paper is with the client: the alarm stays, and says which paper to chase */
function voSentForm() {
  var k = state.job, ls = noPaper(k).filter(function (l) { return !l.voOut; }); if (!canMoney() || !ls.length) return;
  formDlg("Variation order sent to the client", "The red bar stays until the client signs. From now on it says which paper to chase.", [{ k: "no", label: "Number", req: true, ph: "As printed on the paper", grp: "a" }, { k: "date", label: "Sent on", type: "date", value: TODAY(), req: true, grp: "a" },
    { k: "vofile", label: "Sent file", type: "file" }, { k: "ids", label: "Items on it", type: "checks", options: ls.map(function (l) { return [l.id, l.n, true, cp(linePrice(l) || 0, k)]; }) }], "Save", function (v) {
      if (v.date > TODAY()) return "Sent on cannot be after today.";
      if (!v.ids.length) return "Tick at least 1 item."; var used = noUsed(k, v.no, true); if (used) return used;
      save(); makeCopy(k, { kind: "vo", how: "sent", no: v.no, date: v.date, file: v.vofile ? v.vofile + " (uploaded " + dShort(TODAY()) + ")" : "" }, v.ids.map(function (id) { return copyItem(itemById(id)); })); v.ids.forEach(function (id) { var l = itemById(id); l.voOut = { no: v.no, date: v.date }; hist(l, "Sent to the client on variation order " + v.no + ", not signed yet"); });
      closeDlg(); renderAll(); toast(v.no + " is with the client. The red bar goes when it is signed.");
    });
  var nb = document.getElementById("f_no"); if (nb) nb.insertAdjacentHTML("afterend", nextNoBtn("vo", "f_no"));
}
/* the totals of a set of lines: only lines with both a price and a cost count; our own fee costs 0. The margin is in the home currency */
function lineSums(ls, job) {
  var s = { gp: 0, gpp: 0, gc: 0, nc: 0, noCost: 0, noPrice: 0, off: 0, hb: 0, dir: 0, opt: 0 };
  ls.forEach(function (l) {
    if (l.direct) { s.dir++; return; } if (priceState(l) === "opt") { s.opt++; return; }
    if (takesOff(l)) { s.off++; return; } if (handsBack(l)) { s.hb++; return; }
    var c = lineCost(l), p = linePrice(l); if (l.own || (c === null && isCredit(l))) c = 0;
    if (p === null || p === undefined) { s.noPrice++; return; } if (c === null) { s.noCost++; return; }
    s.gpp += p; s.gp += inHome(p, job); s.gc += c; s.nc++;
  });
  return s;
}
function totRow(title, ls, job, cls, full) {
  if (!ls.length) return ""; var s = lineSums(ls, job), gm = s.gp - s.gc, fxp = isForeign(PC(job));
  var left = [s.noCost ? s.noCost + " with no cost yet" : "", s.noPrice ? s.noPrice + " with no client price" : "", s.off ? s.off + " taking a signed line off" : "", s.hb ? s.hb + " handing a sum back" : "", s.opt ? s.opt + " optional" : "", s.dir ? s.dir + " the client pays direct" : ""].filter(Boolean);
  if (!s.nc) return left.length ? '<div class="small c8-totn">' + title + ": no total yet, " + left.join(", ") + ".</div>" : "";
  return '<div class="qsum c2-b c8-tot' + cls + '"><span class="c-name c2-wide"><b>' + title + '</b><span class="c2-sub small">' + s.nc + " line" + (s.nc === 1 ? "" : "s") + " with a price and a cost" + (left.length ? ". Left out: " + left.join(", ") : "") + '</span></span><span class="c-pap"></span><span class="c-qty"></span><span class="num c-price"><span class="plabel">Client price </span><b>' + esc(cp(s.gpp, job)) + "</b>" + (typeof full === "number" && full - s.gpp > 0.005 ? '<span class="small v9b-n2" title="The client price of the whole job, with the lines left out here">of ' + esc(cp(full, job)) + "</span>" : "") + (fxp ? '<span class="small v9b-n2">' + esc(HC()) + " " + money(s.gp) + "</span>" : "") + '</span><span class="num c-sup"><span class="plabel">Our cost </span><b>' + money(s.gc) + '</b></span><span class="num c-margin"><span class="plabel">Margin </span><b class="' + (gm < 0 ? "bad-text" : "") + '">' + money(gm) + '</b><span class="small v9b-n2">' + pct(gm, s.gp) + '</span></span><span class="c-st c2-wide"></span></div>';
}
/* a signed line that was dropped is still in the client price until a change takes it off */
function goneAmt(t, job, F, kept) { return r2(sum(jl(job).filter(function (l) { return (!kept || priceState(l) === "kept") && l.st === "dropped" && onSigned(l) && !l.direct && typeOf(l) === t && papShow(l, F); }), function (l) { return linePrice(l) || 0; })); }
function setAside(job, F) { return provSums(job).filter(function (s) { return !F || F === "p:" + s.paper; }); }
function sumRow(s, job) {
  var p = paperOf(job, s.paper), cm = canMoney(), f = [["set aside", s.amt], ["drawn", s.drawn], ["handed back", s.back]].filter(function (x) { return x[1] > 0.005; });
  return '<div class="qline c2-line x-paper x-sum" style="--pc:' + papClr(job, p) + '"><div class="qsum c2-b"><span class="c-name c2-wide"><span class="v9b-nm"><b>' + esc(s.d) + '</b></span><span class="c2-sub small">A sum set aside inside the signed price' + (cm ? ": " + f.map(function (x) { return esc(cp(x[1], job)) + " " + x[0]; }).join(", ") : "") + '</span></span><span class="c-pap"><span class="p-tag" style="--jc:' + papClr(job, p) + '"><i class=i-file></i>' + papName(job, p) + '</span><span class="small">' + esc(p.no) + '</span></span><span class="c-qty"></span><span class="num c-price"><span class="plabel">Not drawn </span>' + (cm ? esc(cp(r2(s.amt - s.drawn), job)) : "") + '</span><span class="num c-sup"></span><span class="num c-margin"></span><span class="c-st c2-wide"></span></div></div>';
}
function typeHead(t, i, ls, job, open, more, kept) {
  more = more || 0; kept = kept || 0; var cm = canMoney(), ys = ls.filter(isYes), ws = ls.filter(function (l) { return !isYes(l); }), bare = ls.filter(isBare).length, P = function (a) { return sum(a, function (l) { return l.direct || priceState(l) === "opt" ? 0 : linePrice(l) || 0; }); };
  var cost = 0, noC = 0; ys.forEach(function (l) { if (noSup(l) || takesOff(l) || handsBack(l)) return; var c = lineCost(l); if (c === null) { if (!isCredit(l)) noC++; } else cost += c; });
  return '<div class="w2-sec c2-b x-ty" data-type="' + esc(t) + '"><span class="v9b-sn"><button class="c8-chev' + (open ? " open" : "") + '" type="button" data-foldgrp="t' + i + '" aria-expanded="' + open + '" aria-label="' + (open ? "Fold " : "Open ") + esc(t) + '"></button><b>' + esc(t) + '</b><span class="small">' + (ls.length ? ls.length + " line" + (ls.length === 1 ? "" : "s") : "") + (ws.length ? ", " + ws.length + " waiting" : "") + "</span>" + (bare ? '<span class="p-tag none">' + bare + " with nothing signed</span>" : "") + "</span>" +
    (cm ? '<span class="num w2-secp" title="Confirmed client price under this heading">' + (ys.length || Math.abs(more) > 0.005 ? '<span class="plabel">Confirmed </span>' + esc(cp(r2(P(ys) + more), job)) : "") + (Math.abs(kept) > 0.005 ? '<span class="small">' + esc(cp(kept, job)) + " on dropped lines</span>" : "") + (ws.length && Math.abs(P(ws)) > 0.005 ? '<span class="small">' + (P(ws) > 0 ? "+" : "") + esc(cp(P(ws), job)) + " waiting</span>" : "") + "</span>" : "") +
    '<span class="num x-tc" title="Our cost of the confirmed lines">' + (cost > 0.005 ? money(cost) : "") + (noC ? '<span class="small bad-text">' + noC + " to come</span>" : "") + "</span></div>";
}
document.addEventListener("click", function (e) {
  var t = e.target, x; if (!t.closest) return;
  if ((x = t.closest("[data-qf]"))) { var k = x.dataset.qf; state.qf = { job: state.job, k: k }; renderJob(); var b = Array.prototype.filter.call(document.querySelectorAll("[data-qf]"), function (y) { return y.dataset.qf === k; })[0]; if (b) b.focus(); return; }
  if (t.closest("[data-vosent]")) voSentForm();
  if ((x = t.closest("[data-nextno]"))) nextNo(x);
  if ((x = t.closest("[data-copy]"))) copyDlg(x.dataset.copy);
  if (t.closest("[data-moved]")) movedDlg();
});
document.addEventListener("change", function (e) {
  var t = e.target, d = t.dataset || {};
  if (d.setcat) { var l = itemById(d.setcat); if (!l || !t.value) return; save(); hist(l, "Category changed", l.cat || "none", t.value); l.cat = t.value; renderAll(); toast(sn(l) + " is under " + typeOf(l) + "."); return; }
  if (d.catg !== undefined) { var c = D.options.categories[+d.catg]; if (!c) return; save(); c.g = t.value; renderAll(); dataDlg("lists"); var s = dlg.querySelector('[data-catg="' + d.catg + '"]'); if (s) s.focus(); toast(c.n + (c.g ? " sits under " + c.g + "." : " sits under no heading."), true); }
});
/* end of v11 */
/* ---------- the quotes table ---------- */
function budgetCard() {
  var t = totals(), m = t.margin, nPap = CM().signed.length, C = function (x) { return esc(cp(x)); };
  var head2 = function (w) { return '<div class="v9b-bh"><h3 class="sec-title">' + w + '</h3><div class="row-actions">' + (canMoney() ? '<button class="btn" type="button" data-signed="new"><i class=i-plus></i>Add a signed quotation</button>' : "") + '<button class="btn" type="button" data-act="pastq"><i class=i-copy></i>Add from past quotes</button><button class="btn btn-primary" type="button" data-act="additem"><i class=i-plus></i>Add an item</button></div></div>'; };
  if (!canMoney()) return '<div class="card v9b-bud">' + head2("Cost") + '<div class="v9b-b3 one">' + costBar(t) + "</div></div>";
  var pieces = [[t.used, "b-good", "confirmed"], [t.barWait, "b-wait", "waiting for the client's yes"], [t.left, "b-free", "not used"]].filter(function (p) { return p[0] > 0.005; });
  var ext = t.extraWait > 0.005;
  var bar = barHtml(pieces.map(function (p) { return p.concat([cp(p[0])]); }), ext ? [t.extraWait, "", "changes waiting", cp(t.extraWait)] : null, "Client price " + cp(t.budget));
  var sums = t.sums.length ? '<div class="w2-sums"><div class="w2-sum w2-sumh small"><span>Provisional sum ' + itip("Money set aside inside the client price. An item drawn from it does not add to the client price.") + '</span><span class="num">Set aside</span><span class="num">Drawn</span><span class="num">Waiting</span><span class="num">Left</span></div>' + t.sums.map(function (s) {
    return '<div class="w2-sum"><span><b>' + esc(s.d) + '</b> <span class="small">' + esc(s.no) + ", " + s.n + " item" + (s.n === 1 ? "" : "s") + (s.back > 0.005 ? ", " + C(s.back) + " handed back" : "") + '</span></span><span class="num"><span class="plabel">Set aside </span>' + C(s.amt) + '</span><span class="num"><span class="plabel">Drawn </span>' + C(s.drawn) + '</span><span class="num"><span class="plabel">Waiting </span>' + C(s.wait) + '</span><span class="num"><span class="plabel">Left </span><b class="' + (s.left < -0.005 ? "bad-text" : "") + '">' + C(s.left) + "</b></span></div>";
  }).join("") + "</div>" : "";
  return '<div class="card v9b-bud">' + head2("Price, cost and margin") +
    (!nPap ? '<div class="w1-ask">No signed quotation yet. Add one and type or paste its lines: each line becomes an item below, and their sum is the client price.</div>' : "") +
    '<div class="v9b-b3"><div class="v9b-bx"><div class="k-lab">Client price ' + itip("What the client pays us, before GST." + (ext ? " The dotted part is outside it: if the client says yes to every change, the price becomes " + C(t.budget + t.extraWait) + "." + (t.optWait ? " Optional lines are not in it." : "") : "")) + '</div><div class="k-big">' + C(t.budget) + "</div>" + bar +
    (Math.abs(t.unusedDropped) > 0.005 ? '<div class="v9b-lr"><i class=i-info></i><span class="v9b-lw">on dropped lines ' + itip("This part of the signed price is on lines we dropped. It stays in the client price until a change line takes it off.") + "</span><b>" + C(t.unusedDropped) + "</b></div>" : "") +
    (t.optWait > 0.005 ? '<div class="v9b-lr"><i class=i-info></i><span class="v9b-lw">optional, not in the total</span><b>' + C(t.optWait) + "</b></div>" : "") + (Math.abs(t.direct) > 0.005 ? '<div class="v9b-lr"><i class=i-info></i><span class="v9b-lw">client pays direct, not in the total</span><b>' + C(t.direct) + "</b></div>" : "") + "</div>" + costBar(t) +
    '<div class="v9b-bx"><div class="k-lab">Margin ' + itip("On confirmed items with a price and a cost" + (t.ownP ? ", our own fee included." : ".")) + "</div>" + (t.priceYesCosted || m ? '<div class="k-big' + (m < -0.005 ? " bad-text" : "") + '">' + money(m) + "</div>" + (t.priceYesCosted ? '<div class="small">' + pct(m, t.priceYesCosted) + " of " + money(t.priceYesCosted) + "</div>" : "") : '<div class="small">Shows once a confirmed line has a price and a cost.</div>') + "</div></div>" + sums + "</div>";
}
function renderQuotes() {
  var html = budgetCard(), job = state.job, cm = canMoney(), all = jl(), F = state.qf && state.qf.job === job ? state.qf.k : "", fold = state.foldGrp || (state.foldGrp = {});
  if (F && !all.some(function (l) { return papShow(l, F); })) { state.qf = null; F = ""; }
  var shown = all.filter(function (l) { return papShow(l, F); }), live = shown.filter(function (l) { return l.st !== "dropped"; }), gone = shown.filter(function (l) { return l.st === "dropped"; });
  var cols = function (d) { return '<div class="v9b-t"><div class="qcols c2-b"><span>Item</span><span class="x-ph">Signed on</span><span class="num">How many</span><span class="num c-price">Client price' + pcLab(job) + '</span><span class="num">Our cost</span><span class="num c-margin">Margin</span><span>' + d + "</span></div>"; };
  html += '<div class="qgroup" data-grp="live"><div class="qhead c8-gh"><h3>Items by type of job</h3><span class="cnt" title="' + live.length + " item" + (live.length === 1 ? "" : "s") + '">' + live.length + "</span></div>" + (all.length ? papKey(job, all) : "") + guestBar(job);
  if (!live.length) html += '<div class="v9b-none">' + (all.length ? "Nothing here." : "Nothing here yet.") + "</div>";
  else {
    html += cols("Next step");
    typeOrder().forEach(function (t, i) {
      var ls = live.filter(function (l) { return typeOf(l) === t; }); var kept = goneAmt(t, job, F), aside = t === T_CRED ? setAside(job, F) : [], more = r2(kept + sum(aside, function (s) { return s.amt - s.drawn; })); if (!F) kept = goneAmt(t, job, F, true); if (!ls.length && !aside.length && Math.abs(more) < 0.005) return;
      var open = !fold["t" + i]; html += typeHead(t, i, ls, job, open, more, kept);
      if (open && t === T_CRED) aside.forEach(function (s) { html += sumRow(s, job); });
      if (open) ls.filter(isYes).concat(ls.filter(function (l) { return !isYes(l); })).forEach(function (l) { html += lineHtml(l); });
    });
    var ys = live.filter(isYes), ws = live.filter(function (l) { return !isYes(l); }), part = F ? ", lines shown" : "";
    html += totRow("Confirmed" + part, ys, job, ws.length ? " x-m" : "", F ? null : totals(job).budget) + totRow("Waiting for the client's yes" + part, ws, job, " x-w") + "</div>";
  }
  html += "</div>";
  if (gone.length) {
    var go1 = !fold.dropped;
    html += '<div class="qgroup" data-grp="dropped"><div class="qhead c8-gh"><button class="c8-chev' + (go1 ? " open" : "") + '" type="button" data-foldgrp="dropped" aria-expanded="' + go1 + '" aria-label="' + (go1 ? "Fold " : "Open ") + 'Dropped"></button><h3>Dropped</h3><span class="cnt" title="' + gone.length + " item" + (gone.length === 1 ? "" : "s") + '">' + gone.length + "</span></div>" + (go1 ? cols("") + gone.map(lineHtml).join("") + "</div>" : "") + "</div>";
  }
  if (cm) {
    var t = totals(), j = J(job), gr = j.gstRate, hasG = typeof gr === "number", gst = hasG ? r2(t.budget * gr / 100 + 1e-9) : 0, mi = moneyIn(job), C = function (x) { return esc(cp(x, job)); }, all = r2(t.budget + gst), fx = isForeign(j.cur) && j.rate > 0;
    var FR = function (w, v, cls) { return '<div class="w2-fr' + (cls || "") + '"><span>' + w + "</span><span>" + v + "</span></div>"; };
    html += '<div class="card w2-foot">' + FR("Client price before GST", C(t.budget)) + FR((hasG ? "GST " + gr + "%" : "No GST on this job") + " " + itip("The GST rate is set under Edit job. Unit prices marked ++ have the service charge put on the line."), hasG ? C(gst) : "") + FR(hasG ? "With GST" : "The client pays", "<b>" + C(all) + "</b>", " w2-frt") + (fx ? FR("In " + esc(isForeign(PC(job)) ? HC() : j.cur) + " at " + j.rate, isForeign(PC(job)) ? money(inHome(all, job)) : esc(curTxt(r2(all / j.rate), j.cur)), " v9b-q") : "") +
      (Math.abs(t.direct) > 0.005 ? FR("Client pays direct, before GST", C(t.direct), " v9b-q v9b-top") : "") + FR("Billed so far, before GST", C(mi.billed), Math.abs(t.direct) > 0.005 ? " v9b-q" : " v9b-q v9b-top") + (mi.left > 0.005 ? FR("Still to bill", C(mi.left), " v9b-q") : mi.left < -0.005 ? FR("Billed above the client price", C(-mi.left), " v9b-q bad-text") : "") + "</div>";
  }
  document.getElementById("t-quotes").innerHTML = html; alarmSlim();
  var ei = document.querySelector("[data-ednin]"); if (ei) { ei.focus(); ei.select(); }
}
function histHtml(l) {
  var cm = canMoney() || LIVE.hid();
  return l.hist.slice().reverse().map(function (x) {
    var amtIn = function (z) { return /\d\.\d\d\b/.test(String(z === undefined ? "" : z)); }, priceLine = /price|offered|split:|quotation|option|said yes|variation order|follows our cost|cost plus|its line on|credit note/i.test(x.t) || ((amtIn(x.o) || amtIn(x.n)) && !/supplier|cost/i.test(x.t)), t = cm || !priceLine ? x.t : x.t.replace(/ at -?[\d,]+\.\d\d/g, "").replace(/-?[\d,]+\.\d\d/g, "(hidden)");
    return '<div class="c7-log-r">' + dShort(x.d) + (x.at ? " " + esc(x.at) : "") + ": " + esc(t) + (x.o !== undefined && (cm || !priceLine) ? ' <span class="small">(was ' + esc(String(x.o)) + ", now " + esc(String(x.n)) + ")</span>" : "") + (x.who ? " (" + esc(x.who) + ")" : "") + "</div>";
  }).join("");
}
function lineHtml(l) {
  var c = lineCost(l), p = linePrice(l), q = picked(l), id = l.id, nm = esc(sn(l)), cm = canMoney(), lk = isLocked(l), hb = handsBack(l), off = hb || takesOff(l);
  var hasP = p !== null && p !== undefined, hp = hasP ? inHome(p, l.job) : null, m = l.direct ? null : l.own ? hp : c === null || !hasP ? null : r2(hp - c), PT = function (x) { return esc(cp(x, l.job)); };
  var waiting = l.st === "quoted", costEditable = !noSup(l) && !off && l.st !== "dropped" && l.st !== "paid";
  var auto = l.priceAuto && l.markup !== null && l.markup !== undefined, pin = inPaper(l), fol = !pin && !!l.follow && l.markup !== null && l.markup !== undefined, pcL = !pin && isPct(l), ed = state.edn && state.edn.id === id ? state.edn.k : "";
  var edBox = function (k, val, label) { return '<span class="w2-ed"><input class="edit" data-ednin="' + id + ":" + k + '" value="' + (val === null || val === undefined ? "" : val.toFixed(2)) + '" inputmode="decimal" aria-label="' + label + " for " + nm + '. Enter saves, Escape cancels"><button class="btn btn-sm btn-primary" type="button" data-ednsave="1">Save</button></span>'; }, N2 = function (t) { return '<span class="small v9b-n2">' + t + "</span>"; };
  var priceCell;
  if (!cm) priceCell = "";
  else if (l.nc) priceCell = '<span class="small">not charged</span>';
  else if (ed === "price") priceCell = edBox("price", p, "Client price");
  else if (waiting && !lk && !hasOpts(l) && !auto && !pcL && !l.guestsOf) priceCell = '<button class="w2-num' + (hasP ? "" : " miss") + '" type="button" data-edn="' + id + ':price" title="Change the client price" aria-label="Client price of ' + nm + ": " + (hasP ? PT(p) : "not set") + '. Change it">' + (l.from && hasP ? "from " : "") + (hasP ? PT(p) : "Set price") + "</button>";
  else priceCell = (l.st === "dropped" || fol || pcL || (waiting && !lk) ? "" : '<span class="lock" title="Locked: ' + (l.g === "signed" ? "on the signed quotation" : "the client said yes") + '"><i class=i-lock></i><span class="sr">locked</span></span>') + '<button class="w2-num w2-trail" type="button" data-ptrail="' + id + '" title="Show where this price comes from" aria-label="Client price of ' + nm + ': where it comes from">' + (l.from ? "from " : "") + (hasP ? PT(p) : '<span class="' + (l.st === "dropped" ? "small" : "miss") + '">' + (hasOpts(l) ? "Pick an option" : "no price") + "</span>") + "</button>" + (l.st === "dropped" ? "" : fol ? N2("follows cost") : pcL ? N2("follows its lines") : waiting && auto && !lk ? N2("cost + " + l.markup + "%") : waiting && hasOpts(l) && !lk ? N2("by option") : "");
  var from = costFrom(l), subs = [], facts = [];
  if (l.own) subs.push(isPct(l) ? "Our own fee" : "Our own staff time");
  else if (l.st === "dropped") subs.push(esc(l.why));
  else if (hb) subs.push(cm ? "Takes the provisional sum off the client price" : "Takes a provisional sum off"); else if (off) subs.push(cm ? "Takes a signed line off the client price" : "Takes a signed line off");
  else subs.push(esc(q ? supName(q) : "No supplier picked"));
  if (l.cat) subs.push(esc(l.cat));
  if (l.st !== "dropped" && !hb && typeOf(l) === T_NONE) subs.push('<select class="sel x-sc" data-setcat="' + id + '" aria-label="Category of ' + nm + '">' + catOpts(l.cat, "Pick a category") + "</select>");
  if (l.st !== "dropped" && !noSup(l) && !off) facts.push(taskLink(l) || noTask(l));
  if (l.needBy) facts.push('<span class="v9b-f"><i class=i-cal></i>Needed ' + dShort(l.needBy) + "</span>");
  if (l.orderBy) facts.push('<span class="v9b-f"><i class=i-clock></i>Order by ' + dShort(l.orderBy) + "</span>");
  var costCell = l.direct ? '<span class="small">client pays</span>' : l.own ? "0.00" + N2("our fee") : off ? '<span class="small">none</span>' : ed === "cost" ? edBox("cost", c, "Our cost") : costEditable ? '<button class="w2-num' + (c === null ? " miss" : "") + '" type="button" data-edn="' + id + ':cost" title="' + (c === null ? "No cost yet: type it here" : "Change the cost") + '" aria-label="Our cost for ' + nm + ": " + (c === null ? "missing" : money(c)) + '. Change it">' + (c === null ? "Type cost" : money(c)) + "</button>" : c === null ? '<span class="small">no cost</span>' : money(c);
  var notes = [], cp0 = costParts(l), xs = l.extras || [];
  if (ovLow(l)) notes.push('<span class="small bad-text">The typed cost of ' + money(l.ov) + ' is below its invoices, so the invoices count.</span> <button class="crumb small" type="button" data-resetcost="' + id + '">Take the typed cost off</button>');
  if (!noSup(l) && !off && ed !== "cost") {
    if (from === "typed") costCell += '<span class="small v9b-n2">typed <button class="btn-ico btn v9b-rs" type="button" data-resetcost="' + id + '" title="Go back to the worked-out cost" aria-label="Go back to the worked-out cost of ' + nm + '"><i class=i-undo></i></button></span>';
    if (from === "invoices") costCell += N2(cp0.last ? "final invoice" : "from invoices");
    if (l.est && l.st !== "dropped") costCell += N2("estimate");
  }
  if (cp0.oldN && from !== "typed") notes.push('<span class="small">Cost includes ' + money(cp0.old) + " invoiced by an earlier supplier</span>");
  if (xs.length && from === "quote") notes.push('<span class="small">Cost includes ' + xs.map(function (x) { return esc(x.w) + " " + money(x.amt) + (x.sup && D.suppliers[x.sup] && String(x.w).indexOf(D.suppliers[x.sup].name) < 0 ? " (" + esc(D.suppliers[x.sup].name) + ")" : ""); }).join(", ") + "</span>");
  var optL = !hasOpts(l) ? "" : '<span class="c2-sub w2-opts">' + l.opts.map(function (o) { var on = o.id === l.optPick; return '<span class="w2-opt' + (on ? " on" : "") + '"><i' + (on ? " class=i-check" : "") + '></i><span>' + esc(cap(o.label)) + '</span><span class="num">' + (cm && typeof o.price === "number" ? PT(o.price) : "") + '</span><span class="sr">' + (on ? "picked" : l.optPick ? "not picked" : "not picked yet") + "</span></span>"; }).join("") + "</span>";
  var mc = l.st === "dropped" || !cm ? "" : hb ? "" : off ? '<span class="small" style="white-space:normal">with the line it takes off</span>' : m === null ? '<span class="v9b-no"></span>' : '<b class="' + (m < 0 ? "bad-text" : "") + '">' + money(m) + "</b>" + (l.nc ? "" : N2(pct(m, hp)));
  var stCell, yesBtn = function (c) { return '<div class="c2-track' + c + '" role="group" aria-label="Where ' + nm + ' is"><button class="c2-st n" type="button" data-step-line="' + id + ':yes" aria-label="' + nextLabel("yes", nm) + '"><i></i>Client yes</button></div>'; };
  if (l.st === "dropped") stCell = '<button class="btn btn-act btn-ghost" type="button" data-step-line="' + id + ':restore" aria-label="Bring ' + nm + ' back"><i class=i-undo></i>Bring back</button>';
  else if (l.own || (l.direct && isYes(l))) stCell = '<span class="badge badge-muted">' + ST[l.st] + "</span>" + (l.st === "quoted" && !l.nc ? yesBtn(" own-yes") : "");
  else if ((isCredit(l) || l.direct) && !l.nc) stCell = isYes(l) ? '<span class="badge badge-muted">Client said yes</span>' : yesBtn("");
  else stCell = trackHtml(l, nm);
  var tipTxt = "Press Use on a quote to make it the one we use." + (isYes(l) ? " The client price stays locked; the cost and margin move." : "") + (l.approved && l.approved.sup ? " The client said yes to " + esc(l.approved.sup) + (cm ? " at " + PT(l.approved.price) : "") + " on " + dShort(l.approved.date) + "." : "");
  var qs = liveQuotes(l).slice().sort(function (a, b) { if ((a.id === l.pick) !== (b.id === l.pick)) return a.id === l.pick ? -1 : 1; var ca = qCost(l, a), cb = qCost(l, b); if (ca === null) return 1; if (cb === null) return -1; return ca - cb; }).map(function (qq, qi) {
    var mm = qMain(qq) || {}, cc = qCost(l, qq), can = l.st !== "dropped", on = qq.id === l.pick, sup = esc(supName(qq));
    var qm = cm && cc !== null && hasP && !l.nc ? r2(hp - cc) : null;
    var qDiff = typeof l.qn === "number" && typeof mm.qty === "number" && mm.unit !== "lot" && mm.qty !== l.qn;
    var what = (mm.w ? "<span>" + esc(cap(mm.w)) + "</span>" : "") + [clSum(mm) + (qDiff ? ' <span class="bad-text">(item needs ' + esc(l.qty) + ")</span>" : "")].concat(mm.valid ? ["valid until " + dShort(mm.valid)] : []).concat(mm.covers ? ["for " + dShort(mm.covers)] : []).filter(Boolean).map(function (x) { return '<span class="small">' + cap(x) + "</span>"; }).join("");
    return '<div class="quote c9-qc' + (on ? " picked on" : "") + '"><div class="k-row k-nw"><b class="k-sp">' + sup + "</b>" + (on ? '<span class="badge badge-good"><i class=i-check></i>In use</span>' : "") + (qi === 0 ? itip(tipTxt) : "") + "</div>" +
      '<div class="v9b-qn"><span class="k-big">' + (cc === null ? '<span class="miss">No cost</span>' : money(cc)) + "</span>" +
      (qm === null ? "" : '<span class="small' + (qm < 0 ? " bad-text" : "") + '">Margin ' + money(qm) + ", " + pct(qm, hp) + "</span>") + "</div>" +
      '<div class="v9b-qw">' + what + (mm.note ? '<span class="small">' + esc(cap(mm.note)) + "</span>" : "") + (mm.prices === "unknown" ? '<span><span class="badge badge-warn">GST not stated</span></span>' : "") + "</div>" +
      '<div class="small w1-src">' + srcHtml(mm) + "</div>" +
      '<div class="q-acts">' + (on ? "" : '<button class="btn btn-sm pickbtn" type="button" data-pick="' + id + ":" + qq.id + '"' + (can ? "" : " disabled") + ' aria-label="Use ' + sup + '">Use</button>') +
      '<button class="btn btn-sm' + (on ? "" : " btn-ghost") + '" type="button" data-item="' + id + '" data-q="' + qq.id + '" data-focus="c" aria-label="Edit ' + sup + '\'s quote">Edit quote</button>' +
      (mm.f ? '<button class="btn btn-ico" type="button" data-openfile="' + esc(mm.f) + '" title="Open file" aria-label="Open ' + sup + '\'s file"><i class=i-clip></i></button>' : "") + "</div></div>";
  }).join("");
  var ivs = invs(l).map(function (v) { return supInvRow(v, l); }).join("");
  var h = l.hist.length ? '<span class="c7-logw"><button class="btn btn-sm btn-ghost c7-logbtn" type="button" data-log="' + id + '" aria-expanded="' + !!openLog[id] + '" aria-label="Change log of ' + nm + '">Change log (' + l.hist.length + ")</button>" + (openLog[id] ? '<div class="c7-log" role="dialog" aria-label="Change log"><div class="c7-log-h"><b>Change log</b><button class="x" type="button" data-log="' + id + '" aria-label="Close the change log"><i class=i-x></i></button></div>' + histHtml(l) + "</div>" : "") + "</span>" : "";
  var cd = l.card && cardById(l.card), hasCard = cd && cd.list !== ARCH, sib = moveSibs(l);
  var acts = '<div class="row-actions v9b-acts"><button class="btn btn-sm" type="button" data-item="' + id + '" aria-label="Edit ' + nm + '"><i class=i-edit></i>Edit</button>' + (l.st !== "dropped" && !noSup(l) && !off ? '<button class="btn btn-sm" type="button" data-swap="' + id + '" aria-label="Change supplier for ' + nm + '"><i class=i-swap></i>Change supplier</button><button class="btn btn-sm" type="button" data-addsup="' + id + '" aria-label="Add another supplier for ' + nm + '"><i class=i-plus></i>' + (liveQuotes(l).length ? "Add another supplier" : "Add a supplier") + "</button>" : "") +
    (hasCard ? '<button class="btn btn-sm" type="button" data-card="' + cd.id + '" aria-label="Open the ' + nm + ' task"><i class=i-check-circle></i>Open task</button>' : "") + '<span class="v9b-ar">' +
    (sib.length > 1 ? '<button class="btn btn-ico" type="button" data-mvline="' + id + ':-1" title="Move up" aria-label="Move ' + nm + ' up"' + (sib[0] === l ? " disabled" : "") + '><i class=i-arrow-up></i></button><button class="btn btn-ico" type="button" data-mvline="' + id + ':1" title="Move down" aria-label="Move ' + nm + ' down"' + (sib[sib.length - 1] === l ? " disabled" : "") + "><i class=i-arrow-down></i></button>" : "") +
    (l.st !== "dropped" ? '<button class="btn btn-sm btn-ghost" type="button" data-step-line="' + id + ':drop" aria-label="Drop ' + nm + '">Drop item</button>' : "") + h + "</span></div>";
  var open = openLines[id] ? " open" : "";
  var B = function (t) { return ' <span class="badge badge-muted">' + t + "</span>"; };
  var badges = (l.prov ? B((handsBack(l) ? "hands back " : "from ") + esc(provName(l.job, l.prov))) : "") + (l.nc ? B("not charged to the client") : "") + kindWord(l).map(function (w) { return B(esc(w)).replace("badge-muted", "badge-muted k-apart"); }).join("") + (hasOpts(l) && waiting ? B("client picks 1 option") : "") + (l.ck && l.ck !== "instead" ? B(esc(ckText(l))) : "") + (fol ? B("follows cost") : "") + (l.removedBy ? B("taken off by a change") : "");
  var up = cm && typeof l.unitPrice === "number" && typeof l.qn === "number" && (l.basis === "unit" || l.g === "signed") ? '<span class="small w2-up v9b-n2">\u00d7 ' + PT(l.unitPrice) + (l.pp ? " ++" : "") + "</span>" : "";
  var ps = papState(l), pp0 = papOf(l);
  return '<div class="qline c2-line x-' + ps + (l.st === "dropped" ? " dropped" : "") + open + '"' + (pp0 ? ' style="--pc:' + papClr(l.job, pp0) + '"' : "") + ' data-line="' + id + '" draggable="' + (sib.length > 1 && !ed ? "true" : "false") + '"><div class="qsum c2-b" role="button" tabindex="0" aria-expanded="' + !!open + '">' +
    '<span class="c-name c2-wide"><span class="tw"><i class=i-right></i></span><span class="v9b-nm"><b>' + esc(l.n) + "</b>" + badges + "</span>" + (l.desc ? '<span class="c2-sub small v9b-desc">' + esc(l.desc) + "</span>" : "") + '<span class="c2-sub small v9b-who">' + subs.map(function (x) { return "<span>" + x + "</span>"; }).join("") + "</span>" + (facts.length ? '<span class="c2-sub small v9b-fs">' + facts.join("") + "</span>" : "") + optL + (notes.length ? '<span class="c2-sub">' + notes.join(" ") + "</span>" : "") + "</span>" +
    papCell(l) + '<span class="c-qty num"><span class="plabel">How many </span>' + esc(l.qty) + up + '</span><span class="num c-price"><span class="plabel">Client price </span>' + priceCell + '</span><span class="num c-sup"><span class="plabel">Our cost </span>' + costCell + '</span><span class="num c-margin"><span class="plabel">Margin </span>' + mc + '</span><span class="c-st c2-wide">' + stCell + "</span></div>" +
    '<div class="qbody">' + (off ? '<div class="small">This line takes ' + esc((itemById(l.of) || {}).n || "a signed line") + (cm ? " off the client price" : " off the job") + " once the client says yes. It has no cost of its own.</div>" : qs ? '<div class="c9-cards">' + qs + "</div>" : noSup(l) ? "" : '<div class="small">No supplier price yet. Add a supplier: pick a line from the quotes on file, or add a new quote.</div>') +
    (ivs ? '<div class="sub-rows"><div class="k-lab">Supplier invoices</div>' + ivs + "</div>" : "") + acts + "</div></div>";
}
/* the 4 dots: the same on the row and in the item pop-up */
/* the 4 dots: the same on the row and in the item pop-up. Invoiced and Paid are full only when the sum reaches the cost; before that they are half filled and say how much of it. */
function trackHtml(l, nm, inDlg) {
  var cs = costState(l), full = [isYes(l), !!l.booked, cs.full, cs.paidFull], half = [false, false, !cs.full && cs.inv > 0.005, !cs.paidFull && cs.paid > 0.005];
  var nxt = nextOf(l), at = nxt ? { yes: 0, book: 1, invoice: 2, paid: 3 }[nxt[0]] : -1;
  return '<div class="c2-track" role="group" aria-label="Where ' + nm + ' is">' + TRACK.map(function (s, i) {
    var act = i === at ? nxt[0] : i === 2 && half[2] && l.booked ? "invoice" : "", amt = half[i] ? '<span class="w3-of">' + money(i === 2 ? cs.inv : cs.paid) + " of " + money(cs.c) + "</span>" : "";
    var attr = inDlg ? 'data-ststep="' + ISTEPS[i + 1][0] + '"' : 'data-step-line="' + l.id + ":" + act + '"', cls = full[i] ? " d" : half[i] ? " h" : "", word = i === 0 && l.nc ? "No yes needed" : s[1];
    if (full[i]) return inDlg && ((i === 0 && l.yes) || (i === 1 && l.booked)) ? '<button class="c2-st d" type="button" ' + (i === 0 ? "data-yesedit" : "data-bookedit") + '="' + l.id + '" title="Done: open it"><i></i>' + word + "</button>" : '<span class="c2-st d" title="Done"><i></i>' + word + "</span>";
    if (act) { var lab = i === 2 && half[2] ? "Add another " + nm + " supplier invoice" : nextLabel(act, nm); return '<button class="c2-st' + cls + (i === at ? " n" : "") + '" type="button" ' + attr + ' aria-label="' + lab + (half[i] ? ". So far " + money(i === 2 ? cs.inv : cs.paid) + " of " + money(cs.c) : "") + '" title="' + lab + '"><i></i>' + word + amt + "</button>"; }
    return '<span class="c2-st' + cls + '"><i></i>' + word + amt + "</span>";
  }).join("") + "</div>";
}
/* lines keep the quotation's order; a line moves only among the lines of its own group and section */
function lineGrp(l) { return l.st === "dropped" ? "dropped" : isYes(l) ? "yes" : "quoted"; }
function moveSibs(l) { var g = lineGrp(l); return jl(l.job).filter(function (x) { return lineGrp(x) === g && (g === "dropped" || typeOf(x) === typeOf(l)); }); }
function moveLine(id, dir, beforeId) {
  var l = itemById(id), sib = moveSibs(l), i = sib.indexOf(l), other = beforeId ? itemById(beforeId) : sib[i + dir];
  if (!other || other === l || sib.indexOf(other) < 0) return false;
  save(); var a = D.items.indexOf(l); D.items.splice(a, 1); var b = D.items.indexOf(other);
  D.items.splice(beforeId ? b : dir > 0 ? b + 1 : b, 0, l); renderJob(); return true;
}
/* numbers in the table are text. Click one to edit it: Enter saves, Escape cancels, and every save is logged with the old and the new value. */
function ednSave() {
  var el = document.querySelector("[data-ednin]"); if (!el) { state.edn = null; return; }
  var pr = el.dataset.ednin.split(":"), l = itemById(pr[0]), k = pr[1], raw = el.value.trim(), v = raw === "" ? null : num(raw);
  if (raw !== "" && (v === null || (v < 0 && !(k === "price" && l.g !== "signed")))) { toast((k === "price" ? "Client price" : "Our cost") + " must be a number, such as 1200.50. Nothing changed.", true); return; }
  state.edn = null;
  if (k === "price") { var op = linePrice(l); if ((op === undefined ? null : op) !== v) { save(); var fcts = yesFacts(l); l.price = v; l.priceAuto = false; l.basis = "price"; choiceMoved(l, fcts); fullGone(l); hist(l, "Client price changed in the table", op === null || op === undefined ? "not set" : cp(op, l.job), v === null ? "not set" : cp(v, l.job)); } }
  else { var oc = l.ov === undefined ? null : l.ov, was = lineCost(l); if (oc !== v) { save(); l.ov = v; hist(l, v === null ? "Typed cost cleared in the table; the cost is worked out again" : "Cost typed in the table", was === null ? "missing" : money(was), v === null ? (lineCost(l) === null ? "missing" : money(lineCost(l))) : money(v)); } }
  renderJob();
}
function ednCancel() { if (!state.edn) return; state.edn = null; renderJob(); }
/* tapping a line's price shows its signed line, each change, and the price now */
function priceTrail(id) {
  var l = itemById(id), rows = [], p = linePrice(l), R = function (a, b, c2) { rows.push('<div class="v9b-tr"><span class="grow">' + a + '</span><span class="small">' + (b || "") + '</span><b class="w2-tr-n">' + (c2 === null || c2 === undefined ? "" : esc(cp(c2, l.job))) + "</b></div>"); };
  if (l.g === "signed") { var pap = paperOf(l.job, l.paper), pln = pap ? (pap.lines || []).filter(function (x) { return x.item === l.id; })[0] : null; R("Signed line" + (pap ? " on " + esc(pap.no) : "") + (pln ? ": " + esc(pln.d) + (typeof pln.qty === "number" ? ", " + pln.qty + (pln.unit ? " " + esc(pln.unit) : "") + (typeof pln.times === "number" ? " \u00d7 " + pln.times : "") + " \u00d7 " + cp(pln.price, l.job) + (pln.pp ? " ++" : "") : "") : ""), pap ? dShort(pap.date) : "", pln ? pln.amt : l.price); }
  else if (l.yes) R("The client's yes: " + esc(l.yes.how), dShort(l.yes.date), l.approved ? l.approved.price : l.price);
  else R("Not signed yet: the price can still change", "", null);
  l.hist.filter(function (x) { return /price|corrected/i.test(x.t) && !/^Client said yes/.test(x.t); }).forEach(function (x) { R(esc(x.t) + (x.o !== undefined ? " (was " + esc(String(x.o)) + ", now " + esc(String(x.n)) + ")" : ""), dShort(x.d) + (x.at ? " " + esc(x.at) : "") + (x.who ? ", " + esc(x.who) : ""), null); });
  var ch = jl(l.job).filter(function (x) { return x.of === l.id; }), net = l.st === "dropped" && !onSigned(l) ? 0 : p || 0;
  ch.forEach(function (x) { var xp = linePrice(x) || 0; if (holds(x)) net += xp; R("Change line: " + esc(x.n) + " (" + esc(ckText(x)) + ")", x.st === "dropped" ? "dropped" : isYes(x) ? "client said yes " + dShort(x.yes.date) : "waiting for the client's yes", xp); });
  var pin = inPaper(l);
  if (l.follow && l.markup !== null) R("This line is cost plus " + l.markup + "%: " + (pin ? "its price was fixed when the paper was signed" : "its price follows our cost until the paper is signed"), "", null);
  if (isPct(l)) { var on = pctOn(l); R(esc(l.pct + "% of: " + l.pctOf.map(function (z) { return itemById(z) ? sn(itemById(z)) : "a line that is gone"; }).join(", ")), "", on); R(pin ? "It was fixed when the paper was signed" : "It follows these lines until the paper is signed", "", null); }
  if (l.guestsOf) R("For each guest: " + esc(guestWord(l.job, l.guestsOf)), "", null);
  if (typeof l.full === "number") R("Full price shown to the client", "", l.full);
  if (l.direct) R("The client pays the supplier direct: we do not bill it", "", null);
  R("<b>Price of this line now</b>" + (l.st === "dropped" ? " (dropped)" : ""), "", p);
  if (ch.length) R("<b>With its approved change lines</b>", "", net);
  openDlg(head("Client price: " + esc(l.n), "") + '<div class="sub-rows mny v9b-trs">' + rows.join("") + '</div><div class="row-actions"><button class="btn btn-sm" type="button" data-item="' + l.id + '" data-focus="price"><i class=i-edit></i>Open the item</button></div>');
}
/* the paper an item is on: text, not a control. A line moves on or off a signed paper only through the paper itself. */
function paperText(l) {
  var p = l.g === "signed" ? paperOf(l.job, l.paper) : null;
  if (p) return "Signed quotation " + p.no;
  var base = l.ck ? cap(ckText(l)) : l.opt ? "Optional line" : "Change";
  if (l.prov) return (handsBack(l) ? "Hands back " : "From ") + provName(l.job, l.prov) + (isYes(l) ? ", client said yes" : ", waiting for the client's yes");
  if (l.st === "dropped") return base + ", dropped"; if (l.direct && isYes(l) && !l.vo) return base + ", client said yes, client pays direct";
  return base + (isYes(l) ? ", client said yes" + (l.vo ? ", in " + l.vo : "") : ", waiting for the client's yes");
}

/* ---------- client price: where it comes from ---------- */
function priceDetail() {
  var t = totals(), job = state.job, rows = "", C = money, cn = jl().filter(function (l) { return l.cn && isYes(l); });
  var W = function (cls, a, date, amt) { return '<tr class="' + cls + '"><td>' + a + "</td><td>" + date + '</td><td class="num">' + amt + "</td><td></td></tr>"; };
  CM().signed.forEach(function (x) {
    var vo = isVO(x), n = vo ? voItems(job, x).length : (x.lines || []).length, sums = t.sums.filter(function (s) { return s.paper === x.id; });
    rows += '<tr class="' + (sums.length ? "pr-j" : "") + '"><td><b>' + esc(x.no) + '</b> <span class="small">' + (vo ? "Variation order, " + n + " approved change" + (n === 1 ? "" : "s") : "Signed quotation, " + n + " line" + (n === 1 ? "" : "s")) + "</span>" + (x.what ? '<div class="small">' + esc(x.what) + "</div>" : "") + (x.file ? '<button class="crumb pr-f" type="button" data-openfile="' + esc(x.file) + '" title="' + esc(baseName(x.file)) + '"><i class=i-file></i><span>' + esc(baseName(x.file)) + "</span></button>" : "") + (copyOf(job, x.id) ? " " + copyBtn(copyOf(job, x.id)) : "") + "</td><td>" + dShort(x.date) + '</td><td class="num">' + C(paperAmt(job, x)) + '</td><td><button class="btn btn-ico" type="button" data-editsigned="' + x.id + '" title="Open, edit or delete" aria-label="Open, edit or delete ' + esc(x.no) + '"><i class=i-edit></i></button></td></tr>';
    sums.forEach(function (s, i) { rows += W("pr-s" + (i < sums.length - 1 ? " pr-j" : ""), '<div class="pr-pv"><span>Includes the provisional sum "' + esc(s.d) + '"</span><b>' + C(s.amt) + "</b>" + [["Drawn", s.drawn], ["Handed back", s.back], ["Waiting for the client's yes", s.wait], [s.left < -0.005 ? "Over" : "Left", Math.abs(s.left), s.left < -0.005]].filter(function (p) { return p[1] > 0.005; }).map(function (p) { return "<span>" + p[0] + "</span><span" + (p[2] ? ' class="bad-text"' : "") + ">" + C(p[1]) + "</span>"; }).join("") + "</div>", "", ""); });
  });
  var loose = jl().filter(function (l) { return l.g === "change" && isYes(l) && (!l.prov || handsBack(l)) && !l.vo && !l.nc && !l.direct; });
  rows += loose.map(function (l) { return W("", "<b>" + esc(l.n) + '</b><div class="small">Approved change, not on a paper yet' + (l.yes && l.yes.how ? " &middot; " + esc(l.yes.how) : "") + "</div>", l.yes ? dShort(l.yes.date) : "", C(linePrice(l))); }).join("");
  rows += cn.map(function (l) { return W("", "<b>" + esc(l.n) + "</b>", l.yes ? dShort(l.yes.date) : "", C(linePrice(l))); }).join("");
  if (Math.abs(t.directPap) > 0.005) rows += W("", "<b>Client pays direct</b>" + '<div class="small">On the papers above. The client pays the supplier, so we do not bill it.</div>', "", C(-t.directPap));
  return head("Client price", "Where it comes from, before GST, in " + esc(PC(job))) + (CM().signed.length ? "" : '<div class="w1-ask">No signed paper yet. Add the signed quotation: its lines are typed or pasted, and the amount is their sum.</div>') + '<div class="table-wrap"><table class="pr-t"><tr><th>Source</th><th>Date</th><th class="num">Amount</th><th></th></tr>' + rows +
    W("pr-tot", "Client price now", "", C(t.budget)) + (isForeign(PC(job)) ? W("pr-q", "In " + esc(HC()) + " at " + J(job).rate, "", money(inHome(t.budget, job))) : "") +
    (t.extraWait || t.optWait || (t.allow && t.allowWait) ? W("pr-h", 'Waiting for the client\'s yes <span class="small">not in the price above</span>', "", "") : "") +
    (t.extraWait ? W("pr-q", "Changes that would add to the price", "", C(t.extraWait)) : "") + (t.optWait ? W("pr-q", "Optional lines", "", C(t.optWait)) : "") + (t.allow && t.allowWait ? W("pr-q", "Drawn from a provisional sum, no change to the price", "", C(t.allowWait)) : "") + "</table></div>" + copyRest(job) +
    '<div class="row-actions"><button class="btn btn-sm' + (loose.length ? "" : " btn-primary") + '" type="button" data-signed="new"><i class=i-plus></i>Add a signed quotation</button><button class="btn btn-sm' + (loose.length ? " btn-primary" : "") + '" type="button" data-signed="vo"><i class=i-plus></i>Add a variation order</button></div>';
}

/* ---------- fixed copies: a paper as it was sent or signed that day ----------
   The paper on this page is the working record. Its copy keeps the lines, the sum, the PDF, and our cost and margin of that day. A copy never moves:
   a correction with a reason is added behind it, and when lines come or go the copy is cancelled and a new one is made. */
function copiesOf(k) { return (D.copies || {})[k] || []; }
function copyOf(k, pid) { return copiesOf(k).filter(function (c) { return c.how === "signed" && c.paper === pid && !c.cancelled; }).pop() || null; }
/* our cost of a line on that day: null when it is not known, or not ours */
function copyCost(l) {
  if (!l || l.direct) return null; if (l.own) return 0; var o = takesOff(l) && l.of ? itemById(l.of) : null, c = o ? copyCost(o) : lineCost(l);
  return o ? (c === null ? null : c ? -c : 0) : c === null && isCredit(l) ? 0 : c;
}
function copyItem(l) { var N = function (x) { return typeof x === "number" ? x : null; }, p = linePrice(l); return { id: l.id, item: l.id, kind: l.ck || "line", sec: l.sec || "", d: l.n, desc: l.desc || "", qty: N(l.qn), unit: l.unit || "", times: N(l.times), pp: !!l.pp, svc: l.pp ? svcOf(l) : null, price: N(l.unitPrice), amt: typeof p === "number" ? p : 0, full: N(l.full), pct: isPct(l) ? N(l.pct) : null, direct: !!l.direct, of: l.of || "", cost: copyCost(l) }; }
function cyLines(k, p) {
  if (isVO(p)) return voItems(k, p).map(copyItem);
  if (!(p.lines || []).length) return p.amt ? [{ id: p.id + "-all", item: "", kind: "line", sec: "", d: p.what || "The whole paper", desc: "", qty: null, unit: "", times: null, pp: false, svc: null, price: null, amt: p.amt, full: null, pct: null, direct: false, of: "", cost: null }] : [];
  return p.lines.map(function (x) { var l = x.item ? itemById(x.item) : null, N = function (y) { return typeof y === "number" ? y : null; }; return { id: x.id, item: x.item || "", kind: x.kind || "line", sec: x.sec || "", d: x.d || "", desc: l ? l.desc || "" : "", qty: N(x.qty), unit: x.unit || "", times: N(x.times), pp: !!x.pp, svc: N(x.svc), price: N(x.price), amt: x.amt || 0, full: l ? N(l.full) : null, pct: l && isPct(l) ? N(l.pct) : null, direct: !!(l && l.direct), of: "", cost: copyCost(l) }; });
}
/* the sum of the paper, then our cost and margin on it. A line the client pays direct, an optional line and a sum set aside are in neither; 1 cost that is not known leaves the margin open */
function copySums(k, ls, rate) {
  var on = ls.filter(function (x) { return x.kind !== "opt"; }), ours = on.filter(function (x) { return x.kind !== "prov" && !x.direct; }), had = ours.filter(function (x) { return typeof x.cost === "number"; }), cost = had.length ? r2(sum(had, function (x) { return x.cost; })) : null;
  return { sum: r2(sum(on, function (x) { return x.amt || 0; })), cost: cost, margin: ours.length && had.length === ours.length ? r2(r2(sum(ours, function (x) { return x.amt || 0; }) * (rate || PR(k))) - cost) : null };
}
function copyFile(f) { return /^m\//.test(f || "") ? f : ""; }
function makeCopy(k, o, ls) { if (!canMoney() || !ls.length) return null; var c = Object.assign({ id: nid("cy"), paper: "", cur: PC(k), rate: PR(k), lines: ls, file: "", fix: [], cancelled: null }, o); Object.assign(c, copySums(k, ls, c.rate)); if (!D.copies) D.copies = {}; (D.copies[k] = D.copies[k] || []).push(c); return c; }
/* old: the copy it takes the place of. Our cost, and the rate of exchange, stay those of the day it was signed */
function signCopy(k, p, id, old) {
  var was = old ? copyNow(old) : [], none = was.length > 0 && was.every(function (x) { return typeof x.cost !== "number"; }), ls = cyLines(k, p);
  ls.forEach(function (x) { var w = was.filter(function (y) { return y.id === x.id; })[0]; if (w) x.cost = w.cost; else if (none) x.cost = null; });
  return makeCopy(k, { id: id || nid("cy"), kind: isVO(p) ? "vo" : "quotation", how: "signed", no: p.no, date: p.date, paper: p.id, file: copyFile(p.file), rate: (old && old.rate) || PR(k) }, ls);
}
/* a paper that was signed before there were copies gets one before its first change, as it stands. Our cost of that day is not known. Its id comes from the paper, so 2 pages make the same copy */
function keepCopy(k, p) {
  if (!canMoney() || !p || copyOf(k, p.id)) return; var n = copiesOf(k).filter(function (c) { return c.paper === p.id; }).length + 1;
  makeCopy(k, { id: p.id + "-copy-" + n, kind: isVO(p) ? "vo" : "quotation", how: "signed", no: p.no, date: p.date, paper: p.id, file: copyFile(p.file) }, cyLines(k, p).map(function (x) { x.cost = null; return x; }));
}
/* the copy as it counts today: the last correction of a line stands in its place */
function copyNow(c) { return c.lines.map(function (x) { return (c.fix || []).reduce(function (a, f) { return f.line === x.id ? f.new : a; }, x); }); }
/* the parts of a line that make its sum. The words of a quotation line are its own; a change line keeps the words it was signed with */
var COPYF = ["kind", "qty", "unit", "times", "pp", "svc", "price", "amt", "direct", "full"];
function copyDiff(a, b, vo) { var v = function (x) { return x === undefined || x === "" ? null : x; }; return COPYF.concat(vo ? [] : ["d", "sec"]).some(function (f) { return f !== "svc" || (a.pp && b.pp) ? v(a[f]) !== v(b[f]) : false; }); }
/* does this paper still have the lines of its copy, under the same number, date and file? */
function copyStands(k, c, p, cur) { var ids = function (a) { return a.map(function (x) { return x.id; }).sort().join(); }; return c.no === p.no && c.date === p.date && ids(c.lines) === ids(cur) && (!c.file || c.file === copyFile(p.file)); }
/* brings the copies of a job in line with its papers after a person changed 1 with a reason. only: 1 item, whose line was corrected. mend: after 2 changes were put together, where 2 windows of 1 person may write the same correction: then it has the same id */
function copySync(k, why, only, mend) {
  if (!canMoney()) return; var at = nowStamp();
  copiesOf(k).filter(function (c) { return c.how === "signed" && !c.cancelled; }).forEach(function (c) {
    var p = paperOf(k, c.paper), cur = p ? cyLines(k, p) : []; if (only && !cur.some(function (x) { return x.item === only; })) return;
    /* 1 copy counts for each paper, also when 2 people changed it at once */
    if (!p || (!only && (!copyStands(k, c, p, cur) || copyOf(k, p.id) !== c))) { c.cancelled = { who: state.who, at: at, why: why }; if (p && !copyOf(k, p.id)) signCopy(k, p, "", c); return; }
    if (!c.file) c.file = copyFile(p.file);
    copyNow(c).forEach(function (x) {
      var y = cur.filter(function (z) { return z.id === x.id; })[0]; if (!y || (only && y.item !== only) || !copyDiff(x, y, isVO(p) && !only)) return;
      y.cost = x.cost; /* a correction says nothing about our cost: it stays that of the signing day, or not known */
      var n = copySums(k, copyNow(c).map(function (z) { return z.id === y.id ? y : z; }), c.rate); c.fix = (c.fix || []).concat([Object.assign({ id: mend ? c.id + "-fix-" + ((c.fix || []).length + 1) : nid("cf"), line: y.id, who: state.who, at: at, why: why, new: y }, n)]);
    });
  });
}
/* after Undo: a copy that is stored stays, marked as undone, and a paper that came back has a copy again */
function copyUndo(k) {
  if (!canMoney() || !J(k)) return; copySync(k, "Undone");
  copiesOf(k).forEach(function (c) { if (c.how === "sent" && !c.cancelled && !c.lines.some(function (x) { var l = itemById(x.item); return l && ((l.voOut && l.voOut.no === c.no) || papOf(l)); })) c.cancelled = { who: state.who, at: nowStamp(), why: "Undone" }; });
  copyBack(k);
}
/* a paper that is back has a copy again. Its id comes from the paper, so 2 pages that do this at once make 1 copy */
function copyBack(k) { if (canMoney() && J(k)) CM(k).signed.forEach(function (p) { var cs = copiesOf(k).filter(function (c) { return c.paper === p.id; }), n = cs.length; if (n && !copyOf(k, p.id)) signCopy(k, p, p.id + "-copy-" + (n + 1), cs[n - 1]); }); }
function copyTag(c) { var n = (c.fix || []).length; return "As " + c.how + (n ? ", " + n + " correction" + (n === 1 ? "" : "s") : ""); }
function copyBtn(c, words) { return '<button class="crumb pr-f" type="button" data-copy="' + c.id + '"><i class=i-lock></i><span>' + esc(words || copyTag(c)) + "</span></button>"; }
/* the copies that no signed paper in the table shows: sent and not signed yet, or cancelled */
function copyRest(k) {
  var l = copiesOf(k).filter(function (c) { return !CM(k).signed.some(function (p) { return copyOf(k, p.id) === c; }); }); if (!l.length) return "";
  return '<div class="more cy-m"><button class="crumb" type="button" data-more="1" aria-expanded="false"><i class=i-right></i>Other copies (' + l.length + ')</button><div class="form" data-morebox="1" hidden><div class="k-row">' + l.map(function (c) { return copyBtn(c, c.no + ", " + c.how + " " + dShort(c.date) + (c.cancelled ? ", cancelled" : "")); }).join("") + "</div></div></div>";
}
function copyDlg(id) {
  var k = state.job, c = copiesOf(k).filter(function (x) { return x.id === id; })[0]; if (!c || !canMoney()) return;
  var ls = copyNow(c), s = copySums(k, ls), fx = (c.fix || []).length > 0, last = fx ? c.fix[c.fix.length - 1] : c, C = function (x) { return esc((c.cur && c.cur !== HC() ? c.cur + " " : "") + money(x)); }, F = function (a, b) { return '<div class="cy-f"><span>' + a + "</span><b>" + b + "</b></div>"; };
  var fact = function (x) { return [x.qty !== null && x.qty !== undefined ? x.qty + (x.unit ? " " + x.unit : "") + (typeof x.times === "number" ? " \u00d7 " + x.times : "") : "", x.kind === "opt" ? "optional, not in the total" : x.kind === "prov" ? "sum set aside" : "", x.direct ? "client pays direct" : "", typeof x.full === "number" ? "full price " + C(x.full) : ""].filter(Boolean).join(", "); };
  openDlg(head((c.kind === "vo" ? "Variation order " : "Quotation ") + esc(c.no) + ", as " + c.how, (c.how === "sent" ? "Sent " : "Signed ") + dShort(c.date) + ". This copy never changes. A correction is added to it, with its reason.") +
    (c.cancelled ? '<div class="w1-ask">Cancelled ' + dShort(String(c.cancelled.at).slice(0, 10)) + " by " + esc(PL(c.cancelled.who)) + ": " + esc(c.cancelled.why) + "</div>" : "") +
    '<div class="table-wrap"><table class="pr-t cy-t"><tr><th>Line</th><th></th><th class="num">Amount</th></tr>' + ls.map(function (x) {
      var old = (c.fix || []).filter(function (f) { return f.line === x.id; }), o0 = c.lines.filter(function (y) { return y.id === x.id; })[0], prev = [o0].concat(old.map(function (f) { return f.new; }));
      return "<tr><td><b>" + esc(x.d) + "</b>" + (fact(x) ? '<div class="small">' + fact(x) + "</div>" : "") + old.map(function (f, i) { var w = prev[i]; return '<div class="small cy-o">Was ' + (w.d !== f.new.d ? "\u201c" + esc(w.d) + "\u201d, " : "") + (fact(w) ? fact(w) + ", " : "") + C(w.amt || 0) + ". Corrected " + dShort(String(f.at).slice(0, 10)) + " by " + esc(PL(f.who)) + ": " + esc(f.why) + "</div>"; }).join("") + '</td><td></td><td class="num">' + C(x.amt || 0) + "</td></tr>";
    }).join("") + '<tr class="pr-tot"><td>Total before GST</td><td></td><td class="num">' + C(s.sum) + "</td></tr></table></div>" +
    '<div class="cy-fs">' + F("Our cost that day", typeof last.cost === "number" ? money(last.cost) : "not known") + F("Margin that day", typeof last.margin === "number" ? money(last.margin) : "not known") + "</div>" +
    '<div class="row-actions">' + (c.file ? '<button class="btn btn-sm" type="button" data-openfile="' + esc(c.file) + '"><i class=i-file></i>Open the PDF</button>' : "") + '<button class="btn btn-sm" type="button" data-kpi="price"><i class=i-left></i>Client price</button></div>');
}
/* a percentage of lines that are all gone is 0. One of them with no price yet: not known */
function pctNow(l, wait) { var n = pctSum(l, wait); return n === null && !(l.pctOf || []).some(function (id) { var x = itemById(id); return x && isCounted(x); }) ? 0 : n; }
/* a change line that is proposed, agreed or signed: it is not proposed again */
function stands(y) { return y.st !== "dropped" || holds(y); }
/* a signed line that followed our cost, or a percentage of others: what it would be today, less the difference lines it has already */
function movedLines(k) {
  return jl(k).filter(function (l) { return inPaper(l) && !l.nc && l.st !== "dropped" && typeof l.price === "number" && ((l.follow && typeof l.markup === "number") || (isPct(l) && typeof l.pct === "number")); }).map(function (l) {
    var c = isPct(l) ? null : lineCost(l), now = isPct(l) ? pctNow(l) : c === null ? null : withMarkup(c / PR(k), l.markup); if (now === null) return null;
    var has = l.price + sum(jl(k).filter(function (y) { return y.of === l.id && priceOnly(y) && stands(y); }), function (y) { return linePrice(y) || 0; }), d = r2(now - has);
    /* a change of its lines that still waits: its own difference may wait beside it */
    if (isPct(l)) { var dw = r2(pctNow(l, true) - has); d = d * dw <= 0 ? (d ? dw : 0) : Math.abs(dw) < Math.abs(d) ? dw : d; }
    return { l: l, was: l.price, now: now, d: d };
  }).filter(function (x) { return x && Math.abs(x.d) > 0.005; });
}
/* more of a line is the same kind of line. Optional is not a kind: the client agreed to it */
function sameKind(y, l) { if (l.direct) y.direct = true; if (l.mkRule || catRule(l.cat)) y.mkRule = l.mkRule || catRule(l.cat); return y; }
/* the difference as its own line, for the next variation order. The cost is on the signed line already */
function diffLine(x) {
  var l = x.l, y = newItem(l.job, { n: "Difference: " + l.n, sec: l.sec || "", cat: l.cat || "", ck: "more", of: l.id, price: x.d, basis: "price", own: !!l.own, ov: 0 }); sameKind(y, l);
  hist(y, "Added for the difference on a signed line"); var fd = D.items.filter(function (z) { return z.st === "dropped"; })[0]; D.items.splice(fd ? D.items.indexOf(fd) : D.items.length, 0, y); return y;
}
function movedDlg() {
  var k = state.job, ms = movedLines(k); if (!ms.length || !canMoney()) return;
  formDlg("Signed lines with a new sum", "The signed price stands. Tick a line to put its difference on the next variation order.", [{ k: "ids", label: "Difference", type: "checks", options: ms.map(function (x) { return [x.l.id, x.l.n + ", " + cp(x.was, k) + " when signed", true, (x.d > 0 ? "+" : "") + cp(x.d, k)]; }) }], "Add the lines", function (v) {
    if (!v.ids.length) return "Tick at least 1 line."; save(); ms.filter(function (x) { return v.ids.indexOf(x.l.id) >= 0; }).forEach(diffLine);
    closeDlg(); renderAll(); toast(v.ids.length + " change line" + (v.ids.length === 1 ? "" : "s") + " added, waiting for the client's yes.");
  });
}
/* ---------- a new guest number: the lines that count guests, with their old and new sums. A person accepts; nothing moves by itself ---------- */
function guestLog(j, old) {
  var n = 0, W = function (x) { return hasN(x) ? String(x) : "none"; }, say = function (what, a, b) { if (W(a) !== W(b)) { jlog(j, what + " changed from " + W(a) + " to " + W(b)); n++; } };
  say("Guests", old.guests, j.guests);
  (j.dates || []).forEach(function (d) { var o = old.dates.filter(function (x) { return x.id === d.id; })[0] || {}, nm = [dShort(d.start), d.city].filter(Boolean).join(" "); say("Guests of " + nm, o.guests, d.guests); say("Guests guaranteed to the venue, " + nm + ",", o.gmin, d.gmin); });
  return n;
}
/* each line whose quantity is not the guest number it follows. have: with what its change lines add already. q: its own number then */
function guestGaps(k) {
  var all = jl(k);
  return all.map(function (l) {
    if (!l.guestsOf || l.nc || takesOff(l) || l.st === "dropped" || typeof l.qn !== "number" || !(l.qn > 0) || takerOf(l.id)) return null;
    var n = guestN(k, l.guestsOf), have = r2(l.qn + sum(all.filter(function (y) { return y.of === l.id && y.ck === "more" && stands(y) && typeof y.qn === "number"; }), function (y) { return y.qn; })); if (n === null || n === have) return null;
    var lk = isLocked(l), p = linePrice(l), tm = (typeof l.times === "number" ? l.times : 1) * (1 + svcOf(l) / 100), u = typeof p !== "number" ? null : typeof l.unitPrice === "number" && Math.abs(unitTotal(l) - p) < 0.005 ? l.unitPrice : r2(p / l.qn / tm), S = function (q) { return u === null ? null : qtySum(u, q, l.times, svcOf(l)); };
    /* a line with options has typed prices, and fewer guests inside a sum set aside is a new sum for the whole line: a person types these */
    var g = { l: l, n: n, have: have, lk: lk, u: u, was: lk && typeof p === "number" ? r2(p + sum(all.filter(function (y) { return y.of === l.id && y.ck === "more" && stands(y); }), function (y) { return linePrice(y) || 0; })) : p, d: lk ? S(n - have) : null, q: r2(l.qn + n - have), now: null, hand: hasOpts(l) || (lk && !!l.prov) }; if (!lk) { g.now = S(g.q); if (!(g.q > 0)) g.hand = true; }
    /* our cost with the new number. A line that is agreed gets the share of the extra guests on its change line. typed: a person typed it as 1 sum */
    var c0 = lineCost(l), c1 = noSup(l) || c0 === null ? null : !lk ? guestCost(l, g.q) : n > have ? r2(c0 / l.qn * (n - have)) : null;
    g.cost = c1 === null || (!lk && Math.abs(c1 - c0) < 0.005) || (lk && c1 < 0.005) ? null : { was: c0, now: c1, typed: hasN(l.ov) };
    return guestSet(g, !!g.cost && !g.cost.typed);
  }).filter(Boolean);
}
/* the new sum of a line, with our cost moving along or not */
function guestSet(g, moves) {
  var l = g.l, p = linePrice(l); g = Object.assign({}, g, { moves: moves }); if (g.lk) return g;
  g.auto = !g.hand && (l.priceAuto || l.follow) && typeof l.markup === "number";
  if (g.auto) { var c = moves && g.cost ? g.cost.now : lineCost(l); g.now = c === null ? null : withMarkup(c / PR(l.job), l.markup); }
  g.d = typeof g.now === "number" && typeof p === "number" ? r2(g.now - p) : null; return g;
}
/* our cost with n guests: the cost lines that stood at the old number move along, and so does a typed cost */
function guestCost(l, n) {
  if (hasN(l.ov)) return r2(l.ov / l.qn * n);
  return lineCost(Object.assign({}, l, { costs: l.costs.map(function (q) { return guestLine(l, q) ? Object.assign({}, q, { qty: n }) : q; }) }));
}
function guestLine(l, q) { return !q.deleted && q.qty === l.qn && q.unit !== "lot"; }
/* the percentage lines on these lines: what each one was, and what it is with d more on its lines. One that is not on a signed paper follows what counts now, so not a change line that waits */
function guestPct(k, gs) {
  return jl(k).filter(function (o) { return isPct(o) && typeof o.pct === "number" && o.st !== "dropped"; }).map(function (o) {
    var pap = inPaper(o), plus = {}; gs.forEach(function (g) { if (pap || !g.lk) plus[g.l.id] = g.d || 0; }); var was = pctOn(o), now = pctOn(o, false, plus);
    return was === null || now === was ? null : { l: o, pap: pap, was: !pap ? linePrice(o) : r2(linePrice(o) + sum(jl(k).filter(function (y) { return y.of === o.id && priceOnly(y) && stands(y); }), function (y) { return linePrice(y) || 0; })), d: r2(pctCut(now, o.pct) - pctCut(was, o.pct)) };
  }).filter(Boolean);
}
function guestAsk(k) {
  var gs = guestGaps(k); if (!gs.length) return ""; if (canMoney()) { guestDlg(k); return ""; }
  return " " + gs.length + " line" + (gs.length === 1 ? " counts" : "s count") + " another number of guests: a person who sees client prices accepts the new sums.";
}
function guestBar(k) {
  var gs = guestGaps(k), n = gs.length; if (!n) return "";
  return '<div class="gn-bar small"><span>' + n + " line" + (n === 1 ? " counts" : "s count") + " another number of guests than the job.</span>" + (canMoney() ? '<button class="crumb small" type="button" data-guestsum="1">See the new sums</button>' : "") + "</div>";
}
function guestDlg(k) {
  var gs = guestGaps(k), ok = gs.filter(function (g) { return !g.hand; }), hand = gs.filter(function (g) { return g.hand; }), C = function (x) { return typeof x === "number" ? cp(x, k) : "no price"; }, D1 = function (x) { return typeof x === "number" ? (x > 0 ? "+" : "") + cp(x, k) : "no price"; }; if (!gs.length || !canMoney()) return;
  var cs = ok.filter(function (g) { return g.cost; }), wt = ok.filter(function (g) { return !g.lk; }), ag = ok.filter(function (g) { return g.lk; }), GW = function (g) { return g.l.n + ", " + g.have + " to " + g.n + " guests"; };
  /* the list and the save ask the same 2 routines: the lines that are ticked, with our cost as ticked, and the percentages on them */
  var take = function (ids, cst) { return ok.map(function (g) { return guestSet(g, cst.indexOf(g.l.id) >= 0); }).filter(function (g) { return ids.indexOf(g.l.id) >= 0; }); }, ID = function (g) { return g.l.id; };
  var most = guestPct(k, take(ok.map(ID), cs.map(ID))).concat(guestPct(k, take(ok.map(ID), []))).concat(ok.reduce(function (o, g) { return o.concat(guestPct(k, [g])); }, [])), ps = most.filter(function (p, i) { return most.findIndex(function (q) { return q.l === p.l; }) === i; }), fix = ps.filter(function (p) { return p.pap; }), run = ps.filter(function (p) { return !p.pap; });
  var rows = function (ids, cst) {
    var all = take(ok.map(ID), cst), px = guestPct(k, take(ids, cst)), G = function (g) { return all.filter(function (x) { return x.l === g.l; })[0]; }, dp = function (p) { return (px.filter(function (q) { return q.l === p.l; })[0] || { d: 0 }).d; };
    return { ids: wt.map(function (g) { return C(g.was) + " to " + C(G(g).now); }), chg: ag.map(function (g) { return D1(g.d); }).concat(fix.map(function (p) { return D1(dp(p)); })), run: run.map(function (p) { return esc(p.l.n) + ": " + esc(C(p.was)) + " to " + esc(C(r2(p.was + dp(p)))); }).join("<br>") };
  };
  var F = [], T0 = rows(ok.map(ID), cs.filter(function (g) { return g.moves; }).map(ID));
  if (wt.length) F.push({ k: "ids", label: "New sum", type: "checks", options: wt.map(function (g, i) { return [g.l.id, GW(g), true, T0.ids[i]]; }) });
  if (ag.length || fix.length) F.push({ k: "chg", label: "Agreed already: the difference is a change line, waiting for the client's yes", type: "checks", options: ag.map(function (g) { return [g.l.id, GW(g) + ", now " + C(g.was)]; }).concat(fix.map(function (p) { return [p.l.id, p.l.n + ", now " + C(p.was)]; })).map(function (o, i) { return o.concat(true, T0.chg[i]); }) });
  if (cs.length) F.push({ k: "cst", label: "Our cost moves along, as an estimate", type: "checks", options: cs.map(function (g) { return [g.l.id, g.l.n, g.moves, g.lk ? "+" + money(g.cost.now) : money(g.cost.was) + " to " + money(g.cost.now)]; }) });
  if (run.length) F.push({ k: "run", type: "out", label: "Moves with them", value: T0.run });
  if (hand.length) F.push({ k: "hand", type: "out", label: "Change these by hand", value: hand.map(function (g) { return esc(g.l.n) + ": " + g.have + " to " + g.n + " guests"; }).join("<br>") });
  formDlg("New guest number", "Nothing changes until you accept. Check the venue's minimum first.", F, "Accept the new sums", function (v) {
    var tk = (v.ids || []).concat(v.chg || []), on = take(tk, v.cst || []); if (!on.length) return ok.length ? "Tick at least 1 line, or press Not now." : "Change these lines by hand.";
    save(); var nc = 0, fx = guestPct(k, on);
    on.forEach(function (g) {
      var l = g.l;
      if (g.lk) { nc++; guestChange(g); return; }
      var was = l.qty, fcts = yesFacts(l), moved = 0; if (g.moves) { if (hasN(l.ov)) { l.ov = g.cost.now; l.est = true; moved++; } l.costs.forEach(function (q) { if (guestLine(l, q)) { q.qty = g.q; moved++; } }); }
      l.qn = g.q; l.qty = qtyText(l); hist(l, "New guest number accepted", was, l.qty); if (moved) hist(l, "The cost moved with the number of guests"); if (!g.auto && typeof g.now === "number") { l.basis = "unit"; l.unitPrice = g.u; l.price = unitTotal(l); } choiceMoved(l, fcts);
    });
    fx.forEach(function (p) { if (p.pap && tk.indexOf(p.l.id) >= 0 && Math.abs(p.d) > 0.005) { nc++; diffLine(p); } });
    closeDlg(); renderAll(); toast("New sums saved." + (nc ? " " + nc + " change line" + (nc === 1 ? " waits" : "s wait") + " for the client's yes." : ""));
  });
  /* the sums follow the ticks */
  dlg.querySelector(".form").addEventListener("change", function () {
    var V = function (key) { var f = F.filter(function (x) { return x.k === key; })[0]; return f ? readField(f) : []; }, r = rows(V("ids").concat(V("chg")), V("cst")), o = document.getElementById("o_run");
    ["ids", "chg"].forEach(function (key) { r[key].forEach(function (x, i) { var el = document.getElementById("f_" + key + "_" + i), b = el && el.closest("label").querySelector("b"); if (b) b.textContent = x; }); }); if (o) o.innerHTML = r.run;
  });
  var no = dlg.querySelector(".form-foot [data-close]"); if (no) no.textContent = "Not now"; if (!ok.length) { var sv = dlg.querySelector("[data-formsave]"); if (sv) sv.hidden = true; }
}
/* the change line for more or fewer guests. More guests carry their share of our cost, as an estimate, when that is ticked; with fewer our cost stands until the supplier agrees */
function guestChange(g) {
  var l = g.l, d = r2(g.n - g.have), c = d > 0 && !noSup(l) ? lineCost(l) : null, mv = !!g.moves && !!g.cost;
  var y = newItem(l.job, { n: (d > 0 ? "More guests: " : "Fewer guests: ") + l.n, sec: l.sec || "", cat: l.cat || "", ck: "more", of: l.id, qn: d, unit: l.unit || "guests", times: l.times, tw: l.tw || "", basis: g.u === null ? "price" : "unit", unitPrice: g.u, pp: !!l.pp, svc: l.pp ? svcOf(l) : null, price: g.d, own: !!l.own, ov: d < 0 ? 0 : c === null ? null : mv ? g.cost.now : 0, est: mv });
  sameKind(y, l); hist(y, "Added for the new guest number: " + g.have + " to " + g.n); var fd = D.items.filter(function (z) { return z.st === "dropped"; })[0]; D.items.splice(fd ? D.items.indexOf(fd) : D.items.length, 0, y); return y;
}
/* ---------- the number of a paper: given out by the database, so 2 people never get the same one ---------- */
function noCore(n) { n = String(n || "").trim().toUpperCase(); var m = /^(BC(?:Q|VO)-\d{2}00(?:1[0-2]|[1-9])\d{2})(?!\d)/.exec(n); return m ? m[1] : n.replace(/\s+\(?V\d+\)?$/, ""); }
/* the job that has this number already, or "" */
function noUsed(k, no, vo) {
  var n = noCore(no), hit = "", at = function (j, a) { a.forEach(function (p) { if (!hit && noCore(p.no) === n && (j !== k || isVO(p) !== vo)) hit = j; }); };
  Object.keys(D.clientMoney).forEach(function (j) { at(j, (D.clientMoney[j] || {}).signed || []); }); Object.keys(D.copies || {}).forEach(function (j) { at(j, D.copies[j]); });
  return hit ? no + " is used " + (hit === k ? "for a " + (vo ? "quotation" : "variation order") + " of this job" : "on " + ((J(hit) || {}).short || "another job")) + " already. Type another number." : "";
}
function nextNoBtn(kind, box) { return LIVE.rpc && canMoney() ? '<button class="crumb small nx" type="button" data-nextno="' + kind + '" data-nxbox="' + box + '">Use the next number</button>' : ""; }
var NO_WHY = { no_start: "The app does not know our last number yet. An Admin types it under Settings, Rules.", no_left: "All 50 numbers of this month are used. Type a number by hand.", no_job: "Save the job first.", not_allowed: "Numbers are for people who see client prices." };
function nextNo(b) {
  if (b.disabled) return; var el = document.getElementById(b.dataset.nxbox); b.disabled = true; err("");
  LIVE.rpc("next_no", { kind: b.dataset.nextno, job: state.job }).then(function (r) {
    if (!el || !el.isConnected) { toast(r.no + " was given. It is used up now.", true); return; } el.value = r.no; b.hidden = true; el.focus();
  }).catch(function (e) { b.disabled = false; var m = String((e && e.message) || ""), w = Object.keys(NO_WHY).filter(function (x) { return m.indexOf(x) >= 0; })[0]; err(NO_WHY[w] || "No number came back. Check the internet, or type the number by hand."); });
}

/* ---------- a signed paper: a quotation typed or pasted as lines, or a variation order of approved changes ---------- */
var sigDraft = null, PLK = { line: "Line", prov: "Provisional sum", opt: "Optional line" };
function sigLine(o) { var x = { id: "", sec: "", d: "", kind: "line", qty: "", times: "", unit: "", price: "", pp: false, svc: null, item: "" }; Object.keys(o || {}).forEach(function (k) { x[k] = o[k]; }); return x; }
function sigNum(s) { s = String(s === null || s === undefined ? "" : s).trim(); return s === "" ? null : num(s); }
function sigTotal(x) { var p = sigNum(x.price); if (p === null) return null; return plTotal({ price: p, qty: x.kind === "prov" ? null : sigNum(x.qty), times: x.kind === "prov" ? null : sigNum(x.times), pp: x.kind !== "prov" && x.pp, svc: x.svc }); }
function sigAmt(d) { return d.kind === "vo" ? r2(sum(d.covers, function (id) { var l = itemById(id); return l ? linePrice(l) || 0 : 0; })) : r2(sum(d.lines, function (x) { return x.kind === "opt" ? 0 : sigTotal(x) || 0; }) + (d.isNew ? sum(d.covers, function (id) { var l = itemById(id); return l && canQuo(l) ? linePrice(l) || 0 : 0; }) : 0)); }
/* a new variation order starts from the one that was sent. The first quotation of a job starts with every item the client already said yes to ticked */
function sigStart(d, noSet, forId) {
  var out = noPaper(state.job).filter(function (l) { return l.voOut; });
  var one = forId ? itemById(forId) : null; if (one && !one.voOut) { out = []; if (d.kind === "vo") d.covers = [forId]; } else if (one) out = [one].concat(out);
  if (d.kind === "vo" && out.length && !noSet) { d.no = out[0].voOut.no; d.covers = noPaper(state.job).filter(function (l) { return l.voOut && l.voOut.no === d.no; }).map(function (l) { return l.id; }); }
  if (d.kind !== "vo") d.covers = hasQuo(state.job) ? [] : d.covers.filter(function (id) { return canQuo(itemById(id)); });
}
/* the items the client had said yes to before this quotation was signed */
function sigHeld(d) {
  var ls = d.isNew ? jl().filter(canQuo) : []; if (!ls.length) return "";
  return '<div class="w1-part">Items the client already said yes to ' + itip("Tick the ones that are on this paper. Each one goes on it at its price now, and is not added twice. Do not type them again as lines.") + '</div><div class="w2-team w2-col">' + ls.map(function (l) { return '<label class="tick"><input type="checkbox" data-sgcov="' + l.id + '"' + (d.covers.indexOf(l.id) >= 0 ? " checked" : "") + "> " + esc(l.n) + ' <span class="small">' + esc(cp(linePrice(l) || 0)) + "</span></label>"; }).join("") + "</div>";
}
function sigWords(t) { return String(t || "").toLowerCase().replace(/^[\d.\s)]+/, "").replace(/[^a-z0-9]+/g, " ").trim(); }
/* each ticked item becomes a line of the quotation; the item itself, its price, supplier and history stay */
function sigHold(y, d) {
  d.covers.forEach(function (id) {
    var l = itemById(id); if (!l || !canQuo(l)) return;
    var p = linePrice(l) || 0, ln = { id: nid("pl"), sec: l.sec || "", d: l.n, kind: "line", qty: l.qn, times: typeof l.times === "number" ? l.times : null, unit: l.unit || "", price: l.unitPrice, pp: !!l.pp, svc: l.pp ? (typeof l.svc === "number" ? l.svc : D.settings.svcRate) : null, amt: 0, item: l.id };
    if (l.qn > 0 && (typeof l.unitPrice !== "number" || Math.abs((plTotal(ln) || 0) - p) > 0.005)) ln.price = unitFor(ln, p);   /* the number of guests stays on the paper */
    if (typeof l.qn !== "number" || typeof ln.price !== "number" || Math.abs((plTotal(ln) || 0) - p) > 0.005) { ln.qty = ln.times = ln.svc = null; ln.unit = ""; ln.pp = false; ln.price = p; }
    ln.amt = p; y.lines.push(ln); l.g = "signed"; l.paper = y.id; l.price = p; l.preYes = true; l.prov = ""; delete l.voOut; hist(l, "Put on signed quotation " + y.no);
  });
}
/* an item that was there before the paper goes back to a yes with nothing signed when the paper, or its line, is taken away */
function sigLoose(l) { l.g = "change"; l.paper = ""; delete l.preYes; hist(l, "Taken off its signed quotation: nothing signed now"); }
/* what the client price loses when a paper is deleted: an item that keeps its yes keeps its price */
function sigDrop(job, x, its) { return isVO(x) ? 0 : r2(paperAmt(job, x) - sum(its.filter(function (l) { return l.preYes; }), function (l) { return linePrice(l) || 0; })); }
/* a typed line with the words of an item the client already said yes to would count twice */
function sigTwice(lines, d) {
  return lines.filter(function (x) { return !x.id && jl().some(function (l) { return (canPut(l) || d.covers.indexOf(l.id) >= 0) && sigWords(l.n) === sigWords(x.d); }); })[0];
}
function sigGoes(its) { var b = its.filter(function (l) { return l.preYes; }).length, g = its.length - b; return (g ? ", and its " + g + " line" + (g === 1 ? "" : "s") + " leave the quotes table" : "") + (b ? ", and " + b + " item" + (b === 1 ? " goes" : "s go") + " back to a yes with nothing signed" : ""); }
function signedForm(sid, pre) {
  if (!canMoney()) { toast(NO_PAPER, true); return; }
  var x = sid === "new" ? null : paperOf(state.job, sid); pre = pre || {};
  var S = function (n) { return n === null || n === undefined ? "" : String(n); };
  sigDraft = x ? { id: x.id, isNew: false, wasNo: x.no, kind: x.kind || "quotation", why: "", no: x.no, what: x.what || "", date: x.date, file: x.file || "", paste: "", showPaste: false,
      lines: (x.lines || []).map(function (ln) { return sigLine({ id: ln.id, sec: ln.sec || "", d: ln.d, kind: ln.kind, qty: S(ln.qty), times: S(ln.times), unit: ln.unit || "", price: S(ln.price), pp: !!ln.pp, svc: typeof ln.svc === "number" ? ln.svc : null, item: ln.item || "" }); }),
      covers: voItems(state.job, x).map(function (l) { return l.id; }) }
    : { id: "", isNew: true, kind: pre.kind ? pre.kind : CM().signed.some(function (p) { return !isVO(p); }) && !pre.no ? "vo" : "quotation", no: pre.no || "", what: "", date: pre.date || TODAY(), file: pre.file || "", paste: "", showPaste: false, lines: [sigLine()], covers: jl().filter(canPut).map(function (l) { return l.id; }) };
  if (!x) sigStart(sigDraft, !!pre.no, pre.item);
  renderSigned("#sg_no"); keepSnap("sig"); if (pre.no || pre.file) sigDraft.snap = "";
}
function renderSigned(focus) {
  var d = sigDraft, vo = d.kind === "vo", secs = jobSections(state.job);
  var I = function (k, label, val, type, ph, cls) { return '<div class="field' + (cls ? " " + cls : "") + '"><label for="sg_' + k + '">' + label + '</label><input class="inp" id="sg_' + k + '" type="' + (type || "text") + '" value="' + esc(val || "") + '"' + (ph ? ' placeholder="' + esc(ph) + '"' : "") + "></div>"; };
  var html = head(d.isNew ? (vo ? "Add a variation order" : "Add a signed quotation") : (vo ? "Variation order " : "Signed quotation ") + esc(d.no), vo ? "Tick the changes the client approved after signing." : "Type the lines, or paste them. Each line becomes a confirmed item on the quotes table.") +
    '<div class="form" data-sigform="1"><div class="g" style="--c:4">' +
    '<div class="field"><label for="sg_kind">What it is</label><select class="inp" id="sg_kind"' + (d.isNew ? "" : " disabled") + ">" + optsHtml([["quotation", "Signed quotation"], ["vo", "Variation order"]], d.kind) + "</select></div>" +
    I("no", "Number *", d.no, "text", "As printed on the paper").replace(/<\/div>$/, (d.isNew && !d.no ? nextNoBtn(vo ? "vo" : "quotation", "sg_no") : "") + "</div>") + I("date", "Signed on *", d.date, "date") + '<div class="field"><label for="sg_file">Signed file</label><input class="inp" id="sg_file" type="file" style="padding-top:5px">' + (d.file ? '<span class="hint">Now: ' + esc(baseName(d.file)) + "</span>" : "") + "</div>" +
    I("what", "What it is for, who signed", d.what, "text", "", "w4") + (d.askWhy ? I("why", "Reason for the change *", d.why, "text", "Typing mistake", "w4") : "") + "</div>";
  if (vo) {
    var opts = jl().filter(function (l) { return canPut(l) || d.covers.indexOf(l.id) >= 0; });
    html += '<div class="w1-part">Approved changes on this paper ' + itip("The client price is " + esc(cp(totals().budget)) + " now, with these changes counted already. This paper does not add them again.") + "</div>" + (opts.length ? '<div class="w2-team w2-col">' + opts.map(function (l) { return '<label class="tick"><input type="checkbox" data-sgcov="' + l.id + '"' + (d.covers.indexOf(l.id) >= 0 ? " checked" : "") + "> " + esc(l.n) + ' <span class="small">' + esc(cp(linePrice(l) || 0)) + (l.ck ? ", " + esc(ckText(l)) : "") + "</span></label>"; }).join("") + "</div>" : '<div class="v9b-none">No approved change is waiting for a paper. A change shows here once the client says yes.</div>');
  } else {
    html += sigHeld(d) + '<datalist id="sgSecs">' + secs.map(function (s) { return '<option value="' + esc(s) + '">'; }).join("") + "</datalist>" +
      '<div class="w1-part">Lines ' + itip("A provisional sum is money set aside inside the price. An optional line is not in the price until the client says yes.") + '</div><div class="w2-sgl">' +
      d.lines.map(function (x, i) {
        var F = function (k, label, ph, extra) { return '<div class="field w2-sg-' + k + '"><label for="sg_' + k + i + '">' + label + '</label><input class="inp" id="sg_' + k + i + '" data-sg="' + k + '" data-sgi="' + i + '" value="' + esc(x[k]) + '"' + (ph ? ' placeholder="' + ph + '"' : "") + (extra || "") + "></div>"; };
        var tot = sigTotal(x), prov = x.kind === "prov";
        return '<div class="w2-sgr' + (x.kind !== "line" ? " alt" : "") + '">' + F("sec", "Section", "", ' list="sgSecs"') + F("d", "Line *", prov ? "What the sum is for" : "What the client is buying") +
          '<div class="field w2-sg-kind"><label for="sg_kind' + i + '">Kind</label><select class="inp" id="sg_kind' + i + '" data-sg="kind" data-sgi="' + i + '">' + optsHtml(Object.keys(PLK).map(function (k) { return [k, PLK[k]]; }), x.kind) + "</select></div>" +
          (prov ? "" : F("qty", "Quantity", "1", ' inputmode="decimal"') + F("times", "Times", "days", ' inputmode="decimal"') + '<div class="field w2-sg-unit"><label for="sg_unit' + i + '">Unit</label><select class="inp" id="sg_unit' + i + '" data-sg="unit" data-sgi="' + i + '">' + optsHtml([["", "no unit"]].concat(optOn("units", x.unit).map(function (u) { return [u, u]; })).concat(x.unit && optOn("units", x.unit).indexOf(x.unit) < 0 ? [[x.unit, x.unit]] : []), x.unit) + "</select></div>") +
          F("price", prov ? "Amount set aside *" : "Unit price *", "0.00", ' inputmode="decimal"') +
          (prov ? "" : '<div class="field w2-sg-pp"><label for="sg_pp' + i + '">Price is</label><select class="inp" id="sg_pp' + i + '" data-sg="pp" data-sgi="' + i + '">' + optsHtml([["", "nett"], ["pp", "++ (" + (typeof x.svc === "number" ? x.svc : D.settings.svcRate) + "% service)"]], x.pp ? "pp" : "") + "</select></div>") +
          '<div class="field w2-sg-tot"><span class="w2-lab">Total</span><div class="outv" data-sgtot="' + i + '">' + (tot === null ? "" : money(tot)) + (x.kind === "opt" ? ' <span class="small">not in the amount</span>' : "") + '</div></div><button class="x" type="button" data-sgdel="' + i + '" aria-label="Remove line ' + (i + 1) + '" title="Remove this line"><i class=i-x></i></button></div>';
      }).join("") + '</div><div class="k-row"><button class="btn btn-sm" type="button" data-sgadd="1"><i class=i-plus></i>Add a line</button><button class="btn btn-sm" type="button" data-sgpaste="1">' + (d.showPaste ? "Hide the paste box" : "Paste lines") + "</button></div>" +
      (d.showPaste ? '<div class="field"><label for="sg_paste">Paste rows copied from the quotation</label><textarea class="inp" id="sg_paste" rows="5" placeholder="One row for each line: description, quantity, unit price. A row with only words starts a section.">' + esc(d.paste) + '</textarea><span class="hint">Copy the rows from Excel or the PDF. The first words are the line; the first number after them is the quantity and the second the unit price; 1 number alone is the amount. A row saying "provisional sum" or "optional" is marked so. Check the rows after.</span><div class="k-row"><button class="btn btn-sm btn-primary" type="button" data-sgparse="1">Add the pasted rows</button></div></div>' : "");
  }
  html += '<div class="w2-sgamt"><span>Total before GST (' + esc(PC(state.job)) + ")" + itip(vo ? "The sum of the changes ticked." : "The sum of its lines, without optional lines.") + '</span><b id="sgAmt">' + money(sigAmt(d)) + "</b></div>" +
    '<div class="err" id="formErr"></div><div class="form-foot sticky-foot">' + (d.isNew ? "" : '<span class="foot-left"><button class="btn btn-danger" type="button" data-sgdelp="1">Delete this paper</button></span>') + '<button class="btn" type="button" data-close="1">Cancel</button><button class="btn btn-primary" type="button" data-sgsave="1">Save</button></div></div>';
  var keep = sigDraft; openDlg(html); sigDraft = keep; dlg.classList.add("wide"); dlg.classList.add("w1-xl");
  var el = focus ? dlg.querySelector(focus) : null; if (el && el.focus) el.focus();
}
function readSigned() {
  var d = sigDraft; if (!d || !dlg.querySelector("[data-sigform]")) return;
  var g = function (k) { var el = document.getElementById("sg_" + k); return el ? el.value.trim() : null; };
  ["no", "date", "what", "why"].forEach(function (k) { var x = g(k); if (x !== null) d[k] = x; });
  var kd = g("kind"); if (kd && d.isNew) d.kind = kd;
  var fn = fileName(document.getElementById("sg_file")); if (fn) d.file = fn + " (uploaded " + dShort(TODAY()) + ")";
  var pt = document.getElementById("sg_paste"); if (pt) d.paste = pt.value;
  dlg.querySelectorAll("[data-sg]").forEach(function (el) { var x = d.lines[+el.dataset.sgi]; if (!x) return; var k = el.dataset.sg; x[k] = k === "pp" ? el.value === "pp" : el.value.trim(); });
  if (dlg.querySelector("[data-sgcov]")) { d.covers = []; dlg.querySelectorAll("[data-sgcov]").forEach(function (b) { if (b.checked) d.covers.push(b.dataset.sgcov); }); }
}
function sigLive() {
  readSigned(); var d = sigDraft;
  d.lines.forEach(function (x, i) { var o = dlg.querySelector('[data-sgtot="' + i + '"]'), tot = sigTotal(x); if (o) o.innerHTML = (tot === null ? "" : money(tot)) + (x.kind === "opt" ? ' <span class="small">not in the amount</span>' : ""); });
  var a = document.getElementById("sgAmt"); if (a) a.textContent = money(sigAmt(d));
}
/* pasted rows: tabs, or 2 or more spaces, split the cells */
function sigParse(text) {
  var out = [], sec = "";
  String(text || "").split(/\r?\n/).forEach(function (row) {
    var cells = row.split(/\t| {2,}|\|/).map(function (c) { return c.trim(); }).filter(Boolean); if (!cells.length) return;
    /* fix run A: "S$" and "RM" are money. A number in front is a line number when it reads like one (1.2 or 3)), or when a quantity and a price still follow; 100 at 5.00 = 500.00 is a quantity in front */
    var bare = function (c) { return c.replace(/^(?:[A-Za-z]{0,3}\$|[A-Z]{3}|RM|Rp)\s*/, ""); };
    var isN = function (c) { return /^-?[\d,]*\.?\d+$/.test(bare(c)); }, toN = function (c) { return String(num(bare(c).replace(/,/g, ""))); };
    if (cells.length > 1 && /^\d+(\.\d+)*[.)]?$/.test(cells[0]) && !isN(cells[1])) { var aft = cells.slice(1).filter(isN).map(toN); if (/[.)]/.test(cells[0]) || (aft.length > 1 && r2(+cells[0] * +aft[0]) !== r2(+aft[1]))) cells.shift(); }
    var words = cells.filter(function (c) { return !isN(c); }), nums = cells.filter(isN).map(toN);
    if (!words.length) return;
    if (!nums.length) { sec = words.join(" "); return; }
    var all = words.join(" "), kind = /provisional/i.test(all) ? "prov" : /optional/i.test(all) ? "opt" : "line";
    var d = words[0].replace(/^\s*(provisional sum|optional( line| item)?)\s*[:,-]\s*/i, ""); if (!d) d = words[1] || words[0]; d = d.charAt(0).toUpperCase() + d.slice(1);
    var unit = words.slice(1).filter(function (w) { return optOn("units", "").indexOf(w.toLowerCase()) >= 0; })[0] || "";
    out.push(sigLine(kind === "prov" || nums.length === 1 ? { sec: sec, d: d, kind: kind, price: nums[nums.length - 1] } : { sec: sec, d: d, kind: kind, qty: nums[0], unit: unit.toLowerCase(), price: nums[1] }));
  });
  return out;
}
/* does this save change what was signed: a line, its sum, the number, the date, the changes on it, or a file that was there */
function sigMoved(d, old, lines) {
  if (d.no !== old.no || d.date !== old.date || (copyFile(old.file) && d.file !== old.file)) return true;
  if (isVO(old)) return voItems(state.job, old).map(function (l) { return l.id; }).sort().join() !== d.covers.slice().sort().join();
  var S = function (n) { return n === null || n === undefined ? "" : String(n); };
  return lines.length !== (old.lines || []).length || lines.some(function (x) { var o = (old.lines || []).filter(function (z) { return z.id === x.id; })[0]; return !o || x.d !== o.d || x.sec !== (o.sec || "") || (x.unit || "") !== (o.unit || "") || !!x.pp !== !!o.pp || ["qty", "times", "price"].some(function (f) { return x.kind === "prov" && f !== "price" ? false : sigNum(x[f]) !== sigNum(S(o[f])); }); });
}
function saveSigned() {
  if (!canMoney()) return err(NO_PAPER);
  readSigned(); var d = sigDraft, job = state.job, cm = CM(), vo = d.kind === "vo", old = d.isNew ? null : paperOf(job, d.id);
  if (!d.no) return err("Fill in: Number."); if (!d.date) return err("Fill in: Signed on.");
  if (cm.signed.some(function (p) { return p !== old && String(p.no).toLowerCase() === d.no.toLowerCase(); })) return err("This job already has a signed paper numbered " + d.no + ".");
  var used = !old || noCore(old.no) !== noCore(d.no) ? noUsed(job, d.no, vo) : ""; if (used) return err(used);
  var lines = vo ? [] : d.lines.filter(function (x) { return x.d || x.price !== "" || x.qty !== ""; });
  if (!vo && old) d.covers = [];
  var twice = vo ? null : sigTwice(lines, d); if (twice) return err('"' + twice.d + '" is on the quotes table already, with a yes from the client. ' + (old ? "Take this line away and put the item on a variation order" : "Tick it above and take the typed line away") + ", or it counts twice. If it is a different item, give it another name.");
  if (!vo && !lines.length && !d.covers.length) return err("Add at least 1 line. The amount of the quotation is the sum of its lines.");
  if (vo && !d.covers.length) return err("Tick at least 1 approved change. The amount of a variation order is the sum of the changes on it.");
  for (var i = 0; i < lines.length; i++) {
    var x = lines[i], n = "Line " + (i + 1) + (x.d ? " (" + x.d + ")" : "");
    if (!x.d) return err(n + ": say what the line is.");
    if (sigNum(x.price) === null) return err(n + ": " + (x.kind === "prov" ? "type the amount set aside." : "type the unit price, a number such as 1200.50."));
    if (x.kind !== "prov" && ((x.qty !== "" && !(sigNum(x.qty) > 0)) || (x.times !== "" && !(sigNum(x.times) > 0)))) return err(n + ": Quantity and Times are numbers above 0, or blank.");
  }
  /* a line taken off the paper takes its item with it, unless work has started on the item */
  var gone = old ? (old.lines || []).filter(function (o) { return !lines.some(function (x) { return x.id === o.id; }); }) : [];
  for (var kc = 0; old && kc < lines.length; kc++) {
    var kw = (old.lines || []).filter(function (o) { return o.id === lines[kc].id; })[0];
    if (kw && kw.kind !== lines[kc].kind) return err('"' + kw.d + '" is saved as a ' + PLK[kw.kind].toLowerCase() + ". To change its kind, remove the line and add it again.");
  }
  for (var g = 0; g < gone.length; g++) {
    var gi = gone[g].item ? itemById(gone[g].item) : null;
    if (gi && (gi.booked || invs(gi).length)) return err('"' + gone[g].d + '" is booked or has a supplier invoice, so its line stays on the paper. Drop the item on the quotes table instead.');
    if (gi && gone[g].kind === "opt" && isYes(gi)) return err('The client said yes to the optional line "' + gone[g].d + '", so it stays on the paper. Undo the yes on the item first.');
    if (gone[g].kind === "prov" && jl(job).some(function (l) { return l.prov === gone[g].id; })) return err('Items draw from the provisional sum "' + gone[g].d + '". Point them at another sum first.');
  }
  var off0 = !old ? "" : offHeld(job, vo ? voItems(job, old).filter(function (l) { return d.covers.indexOf(l.id) < 0; }) : gone.map(function (o) { return itemById(o.item); }), vo ? old.no : null); if (off0) return err(off0);
  if (old && !d.why && sigMoved(d, old, lines)) { d.askWhy = true; renderSigned("#sg_why"); err("Write the reason. The copy keeps what was signed."); return; }
  /* signing fixes the price: what follows our cost or other lines stands from here on. What was on this paper keeps the price it was signed at, also under another number or date */
  var onVo = old && vo ? voItems(job, old).map(function (l) { return l.id; }) : [], at = {}; if (vo) d.covers.forEach(function (id) { var l = itemById(id); if (l) at[id] = linePrice(l) || 0; });
  save(); if (old && (d.file !== (old.file || "") || d.what !== (old.what || "") || sigMoved(d, old, lines))) keepCopy(job, old);
  var y = old || { id: nid("p") }; Object.assign(y, { kind: d.kind, no: d.no, what: d.what, date: d.date, file: d.file });
  var made = 0;
  if (vo) {
    jl(job).forEach(function (l) { if (l.vo && (l.vo === d.no || (d.wasNo && l.vo === d.wasNo))) l.vo = ""; });
    var ovs = d.covers.filter(function (id) { return overSum(itemById(id)); }), anew = [];
    d.covers.forEach(function (id) { var l = itemById(id), ov = ovs.indexOf(id) >= 0; if (l) { var isNew = onVo.indexOf(id) < 0; if (l.vo !== d.no) hist(l, "Put on variation order " + d.no + (ov ? ", outside " + provName(l.job, l.prov) : "")); if (ov) l.prov = ""; if (typeof at[id] === "number" && l.price !== at[id]) { hist(l, "Price fixed as signed on " + d.no, l.price === null || l.price === undefined ? "not set" : cp(l.price, job), cp(at[id], job)); l.price = at[id]; } l.vo = d.no; delete l.voOut; if (isNew) anew.push(l); } }); anew.forEach(function (l) { offMoves(l, null, true); });
    y.lines = [];
  } else {
    gone.forEach(function (o) { var it = o.item ? itemById(o.item) : null; if (it && it.preYes) sigLoose(it); else if (it) D.items.splice(D.items.indexOf(it), 1); });
    y.lines = lines.map(function (x) {
      var prov = x.kind === "prov", ln = { id: x.id || nid("pl"), sec: x.sec, d: x.d, kind: x.kind, qty: prov ? null : sigNum(x.qty), times: prov ? null : sigNum(x.times), unit: prov ? "" : x.unit, price: sigNum(x.price), pp: !prov && !!x.pp, svc: !prov && x.pp ? (typeof x.svc === "number" ? x.svc : D.settings.svcRate) : null, amt: 0, item: x.item || "" };
      ln.amt = plTotal(ln);
      if (prov) { ln.item = ""; return ln; }
      var it = ln.item ? itemById(ln.item) : null, facts = { n: ln.d, sec: ln.sec, qn: ln.qty, unit: ln.unit, times: ln.times, unitPrice: ln.qty !== null ? ln.price : null, pp: ln.pp, svc: ln.svc };
      if (!it) {
        facts.cat = guessCat(ln.d); if (catRule(facts.cat)) facts.mkRule = catRule(facts.cat); it = newItem(job, facts); made++;
        if (ln.kind === "opt") { it.opt = true; it.basis = ln.qty !== null ? "unit" : "price"; it.price = ln.amt; hist(it, "Added as an optional line of quotation " + d.no + ": waiting for the client's yes"); }
        else { it.g = "signed"; it.paper = y.id; it.basis = ln.qty !== null ? "unit" : "price"; it.price = ln.amt; it.st = "confirmed"; it.yes = { how: "Signed quotation " + d.no, date: d.date, file: "" }; it.approved = { price: ln.amt, q: "", sup: "", w: "", date: d.date }; hist(it, "Added from signed quotation " + d.no + " at " + cp(ln.amt, job)); }
        var fd = D.items.filter(function (z) { return z.st === "dropped"; })[0]; D.items.splice(fd ? D.items.indexOf(fd) : D.items.length, 0, it); ln.item = it.id;
      } else if (ln.kind === "line" || !isYes(it)) {
        /* the item takes the line's numbers only when the line itself was changed on the paper */
        var ol = old ? (old.lines || []).filter(function (z) { return z.id === ln.id; })[0] : null, same = !!ol && ["qty", "times", "unit", "price", "pp"].every(function (k) { return (ol[k] === undefined ? null : ol[k]) === ln[k]; });
        var op = it.price; if (!ol || ol.d !== ln.d) it.n = ln.d; if (!ol || (ol.sec || "") !== ln.sec) it.sec = ln.sec; delete facts.n; delete facts.sec; if (same) return ln;
        /* a line that is on the paper as 1 sum says nothing about the number on the item */
        if (ol && ln.qty === null && (ol.qty === null || ol.qty === undefined) && typeof it.qn === "number") { ["qn", "unit", "times"].forEach(function (k) { delete facts[k]; }); facts.unitPrice = unitFor({ qty: it.qn, times: it.times, pp: ln.pp, svc: ln.svc }, ln.amt); }
        if (op !== ln.amt && isLocked(it)) fixedNow(it); Object.keys(facts).forEach(function (k) { it[k] = facts[k]; }); it.qty = qtyText(it);
        it.price = ln.amt; fullGone(it); offMoves(it, op); if (it.approved && ln.kind === "line") it.approved.price = ln.amt;
        if (op !== ln.amt) hist(it, "Its line on quotation " + d.no + " was corrected", op === null ? "not set" : cp(op, job), cp(ln.amt, job));
      }
      return ln;
    });
  }
  if (!vo && !old) sigHold(y, d); if (old) settleOff(job);
  y.amt = vo ? r2(sum(d.covers, function (id) { return linePrice(itemById(id)) || 0; })) : r2(sum(y.lines, function (ln) { return ln.kind === "opt" ? 0 : ln.amt || 0; }));
  if (!old) { cm.signed.push(y); signCopy(job, y); } else copySync(job, d.why || "File added");
  sigDraft = null; closeDlg(); state.tab = "quotes"; renderAll();
  toast((vo ? "Variation order" : "Signed quotation") + " " + y.no + " saved" + (made ? ", " + made + " item" + (made === 1 ? "" : "s") + " added to the quotes table" : "") + "." + (canMoney() ? " Client price is now " + cp(totals().budget) + "." : ""));
}
function deleteSigned() {
  if (!canMoney()) return err(NO_PAPER);
  var d = sigDraft, job = state.job, x = paperOf(job, d.id); if (!x) return;
  var its = jl(job).filter(function (l) { return l.g === "signed" && l.paper === x.id; });
  if (its.some(function (l) { return l.booked || invs(l).length; })) return err("Lines of this paper are booked or have supplier invoices. Drop those items first; a paper with work started on it stays.");
  if ((x.lines || []).some(function (ln) { return ln.kind === "prov" && jl(job).some(function (l) { return l.prov === ln.id; }); })) return err("Items draw from a provisional sum on this paper. Point them at another sum first.");
  var off0 = offHeld(job, isVO(x) ? voItems(job, x) : its, isVO(x) ? x.no : null); if (off0) return err(off0);
  if (!ask("Delete " + x.no + (sigDrop(job, x, its) > 0.005 ? "? The client price drops by " + cp(sigDrop(job, x, its), job) : "? The client price stays the same") + sigGoes(its) + ".")) return;
  save(); keepCopy(job, x); jl(job).forEach(function (l) { if (l.vo === x.no) l.vo = ""; }); settleOff(job);
  its.forEach(function (l) { if (l.preYes) sigLoose(l); else D.items.splice(D.items.indexOf(l), 1); });
  (x.lines || []).forEach(function (ln) { var it = ln.kind === "opt" && ln.item ? itemById(ln.item) : null; if (it && !isYes(it)) D.items.splice(D.items.indexOf(it), 1); });
  CM(job).signed.splice(CM(job).signed.indexOf(x), 1); copySync(job, d.why || "Paper deleted"); sigDraft = null; closeDlg(); renderAll(); toast("Signed paper deleted.");
}
/* ---------- the item pop-up, tab 1 ---------- */
/* the lines on signed papers a change can be about. To remove: also one that was dropped and that no change takes off yet */
function signedLines(job, ck) { return jl(job).filter(function (x) { return !x.nc && onSigned(x) && (x.st !== "dropped" || (ck === "remove" && priceState(x) === "kept" && !takerOf(x.id))); }); }
function tab1Html(l, d) {
  var v = d.v, job = d.job, locked = isLocked(l), nm = l ? sn(l) : "this item", roQ = locked && !d.fixing, hasO = d.opts.length > 0, cmn = canMoney(), nc = !!v.nc, pl = pcLab(job), HI = nc ? " hidden" : "";
  /* a percentage has no quantity, our own fee no cost, and a line the client pays direct no cost of ours */
  var pcL = !locked && v.how === "pct", gsL = !locked && v.how === "guest", dirL = !!v.direct, noCo = dirL || (v.how === "pct" && v.own);
  var live = d.quotes.filter(function (q) { return !q.deleted; }), pq = live.filter(function (q) { return q.id === d.pick; })[0];
  var sums = provSums(job), isOff = l && takesOff(l);
  var h = '<div class="v9b-g"><div class="g" style="--c:2">' + FI("n", "Item name", v.n, { cls: "w4", ph: "What the client is buying" }) +
    '<div class="field"><label for="f_sec">Section</label><input class="inp" id="f_sec" list="secList" value="' + esc(v.sec) + '" placeholder="Its section on the paper"><datalist id="secList">' + jobSections(job).map(function (s) { return '<option value="' + esc(s) + '">'; }).join("") + "</datalist></div>" +
    '<div class="field"><label for="f_cat">Category</label><select class="inp" id="f_cat">' + catOpts(v.cat, "Not picked") + "</select></div>" +
    FI("desc", "Description", v.desc, { cls: "w4", ph: "What is included" }) + "</div></div>";
  h += '<div class="v9b-g"><div class="g w2-qg" style="--c:2"' + (pcL ? " hidden" : "") + '><div class="field"><label for="f_qty">Quantity</label><div class="inrow qtyrow"><input class="inp" id="f_qty" inputmode="decimal" value="' + esc(v.qn) + '"' + (roQ || gsL ? " readonly" : ' placeholder="1"') + '><input class="inp" id="f_qunit" value="' + esc(v.qunit) + '" placeholder="unit" aria-label="Unit, or a mixed count"' + (roQ || gsL ? " readonly" : "") + "></div></div>" +
    '<div class="field"><label for="f_times">Times</label><div class="inrow qtyrow"><input class="inp" id="f_times" inputmode="decimal" value="' + esc(v.times) + '" placeholder="once"' + (roQ ? " readonly" : "") + '><input class="inp" id="f_tw" value="' + esc(v.tw) + '" placeholder="days" aria-label="Times of what: days, nights, sessions"' + (roQ ? " readonly" : "") + "></div></div>" +
    FI("unit", (gsL ? "Price for each guest" : "Unit price") + pl, v.unitPrice, { ph: "worked out", ro: locked, cls: "mny", hide: nc }) +
    '<div class="field mny w2-ppf"' + HI + '><label for="f_pp">Unit price is</label><select class="inp" id="f_pp"' + (roQ ? " disabled" : "") + ">" + optsHtml([["", "nett"], ["pp", "++ (" + D.settings.svcRate + "% service charge on top)"]], v.pp ? "pp" : "") + "</select></div></div>";
  if (locked && !isOff && !cmn) h += '<div class="v9b-lock"><i class=i-lock></i><span>Quantity is locked</span><button class="btn btn-sm" type="button" data-changeit="' + l.id + '" title="Start a change line for more or fewer">Change it</button></div>';
  else if (locked && !isOff) h += '<div class="v9b-lock"><i class=i-lock></i><span>Locked with the price ' + itip("Correct it: fix a mistake in what was signed. Change it: start a change line for more or fewer.") + '</span><button class="btn btn-sm" type="button" data-fixprice="1" title="Fix a mistake in what was signed">Correct it</button><button class="btn btn-sm" type="button" data-changeit="' + l.id + '" title="Start a change line for more or fewer">Change it</button></div>';
  if (!l) {
    h += '<div class="g" style="--c:2">' + FS("ck", "What is it?", v.ck, Object.keys(CKINDS).map(function (k) { return [k, CKINDS[k]]; })) +
      (v.ck ? FS("of", "Which signed line", v.of, [["", "Pick the signed line"]].concat(signedLines(job, v.ck).concat(v.of && signedLines(job, v.ck).every(function (x) { return x.id !== v.of; }) && itemById(v.of) ? itemById(v.of) : []).map(function (x) { return [x.id, x.n]; }))) : '<div class="field"><span class="w2-lab">Where it starts</span><div class="outv">Waiting for the client\'s yes</div></div>') +
      FS("task", "Task", v.task, [["", "No task yet"], ["new", "Make a new task"]].concat(D.cards.filter(function (c) { return c.job === job && c.list !== ARCH && !isDone(c); }).map(function (c) { return [c.id, "Open task: " + c.title.split("|")[0].trim()]; }))) +
      FI("asked", l || v.nc ? "Asked by" : "Asked by *", v.asked, { ph: "Name, email, date" }) +
      (v.task === "new" ? FS("kind", "Kind of work (for the task)", v.kind, (optOn("kinds", v.kind).indexOf(v.kind) < 0 ? [v.kind] : []).concat(optOn("kinds", v.kind)).map(function (k) { return [k, k]; })) + FS("owner", "Owner of its task", v.owner, peopleList()) : "") + "</div>";
    if (v.ck === "remove") h += '<div class="w1-ask">This adds a minus line for the whole signed line. Nothing else is needed: press Add the item.</div>';
    if (v.ck === "swap") h += '<div class="w1-ask">This adds 2 lines: a minus line for the signed line, and this item in its place. Both wait for the client\'s yes.</div>';
    if (v.ck === "more") h += '<div class="w1-ask">Type only the difference: 20 for 20 more, -20 for 20 fewer. Keep the same unit price.</div>';
  }
  if (!(l && l.g === "signed") && !isOff && !nc && sums.length) h += '<div class="g" style="--c:2">' + FS("prov", "Draws from", v.prov, [["", "Nothing: it adds to the client price"]].concat(sums.map(function (s) { return [s.id, s.d + (cmn ? " (" + cp(s.left, job) + " left of " + cp(s.amt, job) + ")" : "")]; })), { cls: "w4" }) + "</div>";
  h += "</div>";
  var supTxt = v.own ? "Our own staff" : pq ? mono(pq.supName || supName(pq)) + "<b>" + esc(pq.supName || supName(pq)) + "</b>" + (pq.w ? ' <span class="small">' + esc(pq.w.length > 60 ? pq.w.slice(0, 58) + "..." : pq.w) + "</span>" : "") : '<span class="small">None yet</span>';
  h += '<div class="v9b-g"' + (noCo ? " hidden" : "") + '><div class="g" style="--c:2"><div class="field w4"><span class="w2-lab">Supplier</span><div class="inrow suprow"><div class="outv" id="o_sup">' + supTxt + "</div>" + (l && !v.own && !dirL && l.st !== "dropped" && !isOff ? '<button class="btn" type="button" data-swap="' + l.id + '"><i class=i-swap></i>Change supplier</button>' : "") + '</div><span class="hint" id="h_sup"></span></div>' +
    FI("cost", "Our cost", v.costTyped ? v.cost : "", { cls: "keyf", attrs: ' data-typed="' + (v.costTyped ? "1" : "") + '"', ph: "type the cost" }) +
    (locked ? '<div class="field mny"><span class="w2-lab">Mark-up</span><div class="outv" id="o_markup"></div></div>' : hasO ? '<div class="field mny"><span class="w2-lab">Mark-up</span><div class="outv small">set by the option picked</div></div>' : FI("markup", "Mark-up %", v.markup, { ph: String(D.settings.markup), cls: "mny", hide: nc })) + "</div>";
  h += '<div class="calc"><span id="h_cost"></span></div>';
  if (nc) h += '<div class="w1-ask">Not charged to the client: no client price and no client yes. It counts in Our cost and in the margin.</div>';
  if (!hasO && !nc && !pcL && (!locked || (l && l.follow))) h += '<div class="k-row mny w2-follow"><label class="tick"><input type="checkbox" id="f_follow"' + (v.follow ? " checked" : "") + (locked ? " disabled" : "") + '> Client price follows our cost</label>' + itip("Cost plus %: the client price follows our cost until the paper is signed. Then it stands.") + "</div>";
  if (d.extras.length) h += '<div class="exrows w2-ex">' + d.extras.map(function (x) {
    var so = [["", "No supplier"]].concat(Object.keys(D.suppliers).filter(function (k) { return D.suppliers[k].state !== "off" || k === x.sup; }).map(function (k) { return [k, D.suppliers[k].name]; })), qt = x.src ? quoteRec(x.src.q) : null;
    return '<div class="exrow"><input class="inp" data-exk="w" data-exid="' + x.id + '" value="' + esc(x.w) + '" placeholder="What it is" aria-label="Extra cost: what it is"><input class="inp" data-exk="amt" data-exid="' + x.id + '" value="' + esc(typeof x.amt === "number" ? x.amt.toFixed(2) : x.amt === null || x.amt === undefined ? "" : x.amt) + '" placeholder="Amount (' + esc(HC()) + ')" inputmode="decimal" aria-label="Extra cost: amount"><select class="inp" data-exk="sup" data-exid="' + x.id + '" aria-label="Extra cost: supplier, if any">' + optsHtml(so, x.sup || "") + '</select><button class="x" type="button" data-exdel="' + x.id + '" aria-label="Remove this extra cost" title="Remove this extra cost"><i class=i-x></i></button>' +
      '<span class="small w2-exsrc">' + (x.src ? "Copied from " + (qt ? esc(qName(qt)) : "a quote no longer on file") : "Typed by hand") + "</span></div>";
  }).join("") + "</div>";
  h += '<div class="k-row v9b-xc"><button class="btn btn-sm" type="button" data-exquote="1" aria-label="Copy an extra cost for ' + esc(nm) + ' from a supplier quote"><i class=i-plus></i>Extra cost from a quote</button><button class="btn btn-sm" type="button" data-exadd="1" aria-label="Type an extra cost for ' + esc(nm) + '"><i class=i-plus></i>Extra cost by hand</button></div></div><div class="v9b-g">';
  if (locked) {
    h += '<div class="g mny" style="--c:2"><div class="field keyf w4"><span class="w2-lab">Client price' + pl + '</span><div class="outv" id="o_price"></div></div></div>' +
      '<div class="calc mny"><span id="h_price"></span></div>' +
      '<div class="g mny" id="fixPrice" style="--c:2"' + (d.fixing ? "" : " hidden") + ">" + FI("price", "Corrected client price" + pl, v.price, { cls: "keyf" }) + FI("unlock", "Reason for the correction", v.unlock, { ph: "Typing mistake: the signed quotation says 1,500.00" }) + "</div>";
  } else {
    h += '<div class="g mny" style="--c:2"' + HI + ">" + FI("price", "Client price" + pl, v.price, { cls: "keyf w4", ro: hasO || pcL, ph: "set the price" }) + "</div>" + '<div class="calc mny" id="h_price"' + HI + "></div>";
    if (!nc && !pcL) h += '<div class="v9b-sh">Options for the client ' + itip("For when the client picks 1 of several. The one picked sets the price.") + '</div>' +
      (hasO ? '<div class="w2-ops">' + d.opts.map(function (o) {
        return '<div class="w2-op"><label class="tick small"><input type="radio" name="optpick" value="' + o.id + '"' + (o.id === d.optPick ? " checked" : "") + '> Picked</label><input class="inp" data-opk="label" data-opid="' + o.id + '" value="' + esc(o.label) + '" placeholder="Option name" aria-label="Option name"><input class="inp mny" data-opk="price" data-opid="' + o.id + '" value="' + esc(typeof o.price === "number" ? o.price.toFixed(2) : o.price === null || o.price === undefined ? "" : o.price) + '" placeholder="Client price" inputmode="decimal" aria-label="Client price of this option"><select class="inp" data-opk="cost" data-opid="' + o.id + '" aria-label="Supplier price this option uses">' + optsHtml([["", "No supplier price"]].concat(live.map(function (q) { return [q.id, (q.supName || supName(q)) + (q.w ? ": " + (q.w.length > 30 ? q.w.slice(0, 28) + "..." : q.w) : "")]; })), o.cost || "") + '</select><button class="x" type="button" data-opdel="' + o.id + '" aria-label="Remove this option" title="Remove this option"><i class=i-x></i></button></div>';
      }).join("") + "</div>" : "") + '<div class="k-row"><button class="btn btn-sm" type="button" data-opadd="1"><i class=i-plus></i>Add an option</button>' + (hasO && d.optPick ? '<button class="crumb small" type="button" data-opnone="1">No option picked yet</button>' : "") + "</div>";
  }
  h += '</div><div class="v9b-g"><div class="g" style="--c:2">' + FI("needBy", "Needed on", v.needBy, { type: "date" }) + FI("orderBy", "Order by", v.orderBy, { type: "date" }) + "</div>";
  h += '<div class="c5-ticks">' + (catProofs(v.cat) ? tickField("proofSent", "Proof sent", !!v.proofSent, v.proofSent) + tickField("proofOk", "Proof approved", !!v.proofOk, v.proofOk) : "") +
    '<div class="field tickf tickp"><label class="tick"><input type="checkbox" id="f_est"' + (v.est ? " checked" : "") + "> Cost is an estimate</label></div></div>";
  h += '<div class="g" id="estBox"' + (v.est ? "" : " hidden") + ">" + FI("recheck", "Estimate note: what is not final", v.recheck, { cls: "w4", ph: "Delivery not costed yet" }) + "</div>";
  if (!isOff && !nc && (cmn || !l)) h += kindBox(l, d);
  h += '<div class="flags" role="group" aria-label="Flags">' + [["own", "Own staff"]].concat(isOff || locked || (l && l.yes) || (!l && v.ck) ? [] : [["nc", "Not charged to the client"]], nc ? [] : [["from", 'Price shown as "from"']]).map(function (f) { return '<button type="button" class="flag' + (v[f[0]] ? " on" : "") + '" aria-pressed="' + !!v[f[0]] + '" data-flag="' + f[0] + '">' + (v[f[0]] ? "<i class=i-check></i>" : "") + esc(f[1]) + "</button>"; }).join("") + "</div></div>";
  return '<div class="c5-two"><div class="c5-form">' + h + '</div><div class="c5-sum k-wash">' + sumHtml(l) + "</div></div>";
}
/* what an ordinary item does not need, behind 1 quiet choice */
function kindUsed(l, v) { return v.how !== "one" || !!v.instead || !!v.opt || !!v.direct || v.full !== "" || !!v.mkRule; }
function kindBox(l, d) {
  var v = d.v, job = d.job, cm = canMoney(), locked = isLocked(l), on = d.more || kindUsed(l, v), h = "", self = l ? l.id : "", T = function (k, label) { return '<label class="tick"><input type="checkbox" id="f_' + k + '"' + (v[k] ? " checked" : "") + "> " + label + "</label>"; };
  var ls = jl(job).filter(function (x) { return x.id !== self && !x.nc && !clearsOff(x) && x.ck !== "more" && (x.st !== "dropped" || x.id === v.instead); });
  if (!locked) {
    h += FS("how", "How it is priced", v.how, [["one", "1 price"], ["guest", "For each guest"]].concat(cm ? [["pct", "Percentage of other lines"]] : []));
    if (v.how === "guest") h += FS("guestsOf", "Guests of", v.guestsOf, [["job", "All guests" + gn(guestN(job, "job"))]].concat((J(job).dates || []).filter(function (x) { return x.id && x.start; }).map(function (x) { return [x.id, cap(guestWord(job, x.id)) + gn(guestN(job, x.id))]; })));
    if (v.how === "pct") {
      var base = pctLines(job, self, v.pctOf);
      h += FI("pct", "Percent", v.pct, { ph: "15" }) + '<div class="field w4"><span class="w2-lab">Of these lines' + (base.length > 1 ? ' <button class="crumb small" type="button" data-pctall="1">' + (base.every(function (x) { return v.pctOf.indexOf(x.id) >= 0; }) ? "Tick none" : "Tick all") + "</button>" : "") + '</span><div class="k-of">' + (base.length ? base.map(function (x) { var p = x.p; return '<label class="tick"><input type="checkbox" data-pctof="' + x.id + '"' + (v.pctOf.indexOf(x.id) >= 0 ? " checked" : "") + "> <span>" + esc(x.n) + '</span><span class="num small">' + (typeof p === "number" ? esc(cp(p, job)) : "no price") + "</span></label>"; }).join("") : '<span class="small">No other line on this job yet.</span>') + "</div></div>";
    }
  }
  if (cm) h += '<div class="field"><label for="f_full">Full price to show' + pcLab(job) + " " + itip("For a line you waive or discount. The client sees this price, then the price above.") + '</label><input class="inp" id="f_full" inputmode="decimal" value="' + esc(v.full) + '" placeholder="only when it is higher"></div>';
  if (v.how !== "pct" && !v.direct) h += FS("mkRule", "Mark-up rule", v.mkRule, Object.keys(MKR).map(function (k) { return [k, mkrText(k)]; }));
  if (!locked && !v.ck && (!l || !l.ck || l.ck === "instead")) { var wt = ls.filter(function (x) { return x.id === v.instead || (x.st === "quoted" && !x.ck); }); if (wt.length) h += FS("instead", "Instead of", v.instead, [["", "Nothing, it is an extra"]].concat(wt.map(function (x) { return [x.id, x.n]; }))); }
  var tk = (!locked && !v.instead && (v.opt || !(v.ck || (l && l.ck && l.ck !== "instead"))) ? T("opt", "Optional, not in the total") : "") + (cm ? T("direct", "Client pays the supplier direct") : "");
  return '<div class="more"><button class="crumb" type="button" data-more="1" aria-expanded="' + !!on + '"><i class=i-right></i>More: ' + (locked ? "full price, mark-up rule, client pays direct" : "how it is priced") + '</button><div class="form" data-morebox="1"' + (on ? "" : " hidden") + '><div class="g" style="--c:2">' + h + "</div>" + (tk ? '<div class="k-row k-ot">' + tk + "</div>" : "") + "</div></div>";
}
function gn(n) { return n === null ? ", no number yet" : " (" + n + ")"; }
/* the choice changes which boxes the form needs, so it is drawn again at the same place */
function reKind(id) {
  readDraft(); var d = itemDraft, v = d.v, l = d.id === "new" ? null : itemById(d.id), sc = Array.prototype.filter.call(dlg.querySelectorAll("*"), function (x) { return x.scrollTop > 0; })[0] || dlg, y = sc.scrollTop, c = sc.className;
  if (id === "f_how") { if (v.how === "pct" && !v.own && !(l && (l.booked || invs(l).length))) { v.own = true; d.pctOwn = true; } else if (v.how !== "pct" && d.pctOwn) { v.own = false; d.pctOwn = false; } if (v.how === "pct") v.by = "price"; else if (d.wasHow === "pct") { v.price = ""; v.by = "price"; } }
  if (v.how === "guest" && (id === "f_how" || id === "f_guestsOf")) { var n = l && l.guestsOf === v.guestsOf && typeof l.qn === "number" ? l.qn : guestN(d.job, v.guestsOf); v.qn = n === null ? "" : String(n); v.qunit = "guests"; if (id === "f_how" && v.by === "price" && v.price === "") v.by = "unit"; }
  if (v.direct && v.by === "markup") { v.by = "price"; v.markup = ""; }
  if (v.instead) v.opt = true; else if (id === "f_instead") v.opt = false;
  d.more = true; d.wasHow = v.how; var ot = dlg.querySelector("[data-pctall]") && id === "all"; renderItemDlg({ tab: 0 });
  var s2 = sc === dlg ? dlg : c ? dlg.querySelector("." + c.trim().split(/\s+/).join(".")) : dlg.querySelector(sc.tagName); if (s2) s2.scrollTop = y; var el = document.getElementById(ot ? "" : id); if (el) el.focus({ preventScroll: true });
}
/* what is wrong with the kind of line in the form, or "" */
function kindBad(l, d) {
  var v = d.v, x, fp = v.full === "" ? null : num(v.full);
  if (!isLocked(l) && v.how === "pct" && canMoney()) {   /* without the tick the percentage is not in the form, and it stays as it is */
    if (num(v.pct) === null || num(v.pct) === 0) return "Type the percentage, such as 15."; if (!v.pctOf.length) return "Tick the lines the percentage counts on.";
    x = l && jl(l.job).filter(function (z) { return z !== l && (z.pctOf || []).indexOf(l.id) >= 0; })[0]; if (x) return '"' + x.n + '" is a percentage of this line, so this line cannot be a percentage too.';
  }
  if (!isLocked(l) && v.how === "guest" && guestN(d.job, v.guestsOf) === null) return (v.guestsOf === "job" ? "This job" : "This date") + " has no guest number yet. Type it under Edit job.";
  if (v.instead && !(l && l.ck === "instead" && l.of === v.instead)) { x = itemById(v.instead); if (!x || isYes(x) || x.st === "dropped") return "The line it stands in for is not waiting any more. Pick another one, or Nothing."; if (l && x.ck === "instead" && x.of === l.id) return "That line is already instead of this one."; }
  if (v.direct && v.prov) return "A line the client pays direct cannot draw from a provisional sum.";
  if (l && v.direct && !l.direct && (invs(l).length || l.booked)) return invs(l).length ? "A supplier invoice is recorded on this item, so we pay it. Delete or move the invoice first." : "We booked a supplier for this item. Undo the booking first.";
  if (v.full !== "" && fp === null) return "Full price must be a number, such as 1200.50.";
  if (fp !== null && num(v.price) !== null && !(fp > num(v.price))) return "The full price must be higher than the price the client pays.";
  return "";
}
/* the kind of line from the form onto the item. A field that is not used stays off the record. No sum and no percentage goes into the change log */
function saveKind(l, v, d) {
  var isNew = d.id === "new", cm = canMoney(), lk = isLocked(l), J0 = function (x) { return JSON.stringify(x === undefined ? null : x); };
  var set = function (k, x, none, say) { var was = l[k] === undefined ? none : l[k]; if (J0(was) === J0(x)) return; l[k] = x; if (!isNew && say) hist(l, say); };
  if (v.nc) { ["pct", "full"].forEach(function (k) { if (cm) set(k, null, null); }); set("pctOf", [], []); set("guestsOf", "", ""); set("direct", false, false); return; }
  if (!lk) {
    var p = v.how === "pct", gs = v.how === "guest" ? v.guestsOf : "";
    if (cm) { set("pct", p ? num(v.pct) : null, null); set("pctOf", p ? v.pctOf.slice() : [], [], p ? "Its price is a percentage of " + v.pctOf.length + " line" + (v.pctOf.length === 1 ? "" : "s") : "No longer a percentage of other lines"); }
    set("guestsOf", gs, "", gs ? "Its quantity follows the guest number of " + (gs === "job" ? "the job" : guestWord(l.job, gs)) : "Its quantity no longer follows a guest number");
    if (v.instead !== (l.ck === "instead" ? l.of : "")) { l.ck = v.instead ? "instead" : ""; l.of = v.instead; if (!isNew) hist(l, v.instead ? "Offered instead of " + sn(itemById(v.instead)) : "No longer instead of another line"); }
    var op = !!v.opt || !!v.instead; if (op !== !!l.opt) { l.opt = op; if (!isNew && !v.instead) hist(l, op ? "Marked as optional: not in the total until the client says yes" : "No longer optional"); }
  }
  if (isNew && v.ck === "more" && v.direct) l.direct = true;
  if (cm) { set("direct", !!v.direct, false, v.direct ? "The client pays the supplier direct" : "We bill the client for it again"); set("full", v.full === "" ? null : num(v.full), null, v.full === "" ? "No full price is shown any more" : "Full price to show changed"); }
}
/* the summary beside the form: price, cost, margin, the same 4 dots as the row, the next step, the task */
function sumHtml(l) {
  var h = '<div class="mny"><div class="c5-lab">Client price</div><div class="k-big" id="s_price"></div></div>' +
    '<div class="k-meter mny" id="s_meter"><i class="k-mcost"></i><i class="k-mgain"></i></div>' +
    '<div class="v9b-cm"><div><span><i class="v9b-key k-mcost"></i>Cost</span><b id="s_cost"></b></div><div class="mny"><span><i class="v9b-key k-mgain"></i>Margin</span><span id="o_margin"></span></div></div>';
  if (!l) return h;
  h += '<div class="v9b-ss"><div class="c5-lab">Where it is</div>';
  if (l.st === "dropped") h += '<div class="small">Dropped: ' + esc(l.why) + '. Use "Bring back" at the bottom.</div>';
  else if (noSup(l) || isCredit(l)) h += '<div class="small">' + esc(ST[l.st]) + (isYes(l) ? "" : '. <button class="crumb small" type="button" data-ststep="confirmed">Client said yes</button>') + "</div>";
  else {
    h += trackHtml(l, esc(sn(l)), true);
    var nx = nextOf(l), nw = !nx ? null : l.st === "invoiced" && nx[0] === "invoice" ? ["invoiced", "Add the next supplier invoice"] : NEXT_WORD[l.st];
    if (nw) h += '<button class="btn c5-next" type="button" data-ststep="' + nw[0] + '">' + nw[1] + "</button>";
  }
  if (l.st !== "dropped" && (l.yes || l.booked)) h += '<div class="iedit">' + (l.yes ? '<button class="crumb small" type="button" data-yesedit="' + l.id + '">Edit the client\'s yes</button>' : "") + (l.yes && l.g !== "signed" ? '<button class="crumb small" type="button" data-unstep="quoted">Undo the client\'s yes</button>' : "") + (l.booked ? '<button class="crumb small" type="button" data-bookedit="' + l.id + '">Edit the booking</button><button class="crumb small" type="button" data-unstep="confirmed">Undo the booking</button>' : "") + "</div>";
  h += "</div>";
  if (!takesOff(l)) h += '<div class="v9b-ss"><div class="c5-lab">Task</div><div class="itags">' + (taskTag(l, ' data-intag="1"') || '<button class="btn btn-sm" type="button" data-makecards="' + l.id + '" aria-label="Make a task for ' + esc(sn(l)) + '"><i class=i-plus></i>Make a task</button>') + '<button class="crumb small" type="button" data-tasklink="' + l.id + '">' + (l.card && cardById(l.card) ? "Link to another task" : "Link to a task") + "</button></div></div>";
  return h;
}
/* Delete shows only on a line that never had the client's yes and is on no signed paper. Others are dropped or changed. */
function canDeleteItem(l) { return !!l && l.g !== "signed" && !l.approved && !l.yes && !l.booked && !invs(l).length && !l.hist.some(function (x) { return /^Client said yes/.test(x.t); }); }
function deleteItem() {
  var l = itemById(itemDraft.id); if (!l) return;
  if (!canDeleteItem(l)) return err("This line had the client's yes, or is on a signed paper. Drop it, or add a change line, so the record stays.");
  if (!ask("Delete \"" + l.n + "\" for good? Use Drop if the client only said no.")) return;
  save(); CM(l.job).signed.forEach(function (p) { (p.lines || []).forEach(function (x) { if (x.item === l.id) x.item = ""; }); });
  D.items.splice(D.items.indexOf(l), 1);
  closeDlg(); renderAll(); toast("Item deleted.");
}
/* a question asked inside the pop-up before the save goes through */
function itemAsk(html) { var b = document.getElementById("w2Ask"); if (!b) return; b.innerHTML = html; b.hidden = false; if (b.scrollIntoView) b.scrollIntoView({ block: "nearest" }); var f = b.querySelector("input,button"); if (f) f.focus(); }
/* fix run A: a price typed as a total does not move with the quantity, and the question about our cost says so */
function priceStays(d, v, l) {
  if (v.nc || v.own || v.by !== "price" || v.price === "" || num(v.price) === null) return "";
  return !canMoney() ? " The client price does not change with it." : isLocked(l) ? " The client price is saved as <b>" + esc(cp(num(v.price), d.job)) + "</b>." : " The client price is a total, with no unit price, so it stays at <b>" + esc(cp(num(v.price), d.job)) + "</b>.";
}
/* checks before an item saves. Returns "" to go on, true when it has taken over, or the words of an error. */
function w2PreSave(d, v, l) {
  if (!l && v.ck && !v.of) return "Pick the signed line this change is about.";
  if (!l && v.ck && v.ck !== "remove" && itemById(v.of).st === "dropped") return sn(itemById(v.of)) + " is dropped. Bring it back first, or pick Remove a signed line.";
  if (l && l.vo && v.prov && v.prov !== l.prov && papOf(l)) return "This item is signed on " + l.vo + ", so it cannot draw from a sum too. Take it off that paper first.";
  if (!l && (v.ck === "remove" || v.ck === "swap") && takerOf(v.of)) return takerSay(v.of);
  if (!l && v.ck === "remove") {
    var tg = itemById(v.of); save(); var c = creditLineFor(tg, "remove"); if (v.asked) hist(c, "Asked by " + v.asked);
    itemDraft = null; closeDlg(); openLines[c.id] = true; state.tab = "quotes"; renderAll(); toast("A change line was added: it takes " + sn(tg) + " off the client price once the client says yes."); return true;
  }
  if (v.times !== "" && !(num(v.times) > 0)) return "Times must be a number above 0, or blank for once.";
  var badO = d.opts.filter(function (o) { return !o.label || (o.price !== null && typeof o.price !== "number"); })[0];
  if (badO) return "Each option needs a name, and its client price must be a number.";
  if (l) {
    /* a quantity change never moves the cost lines silently: it asks */
    var oq = typeof l.qn === "number" ? l.qn : null, nq = v.qn === "" ? null : num(v.qn);
    var match = oq !== null && nq !== null && nq !== oq ? d.quotes.filter(function (q) { return !q.deleted && q.qty === oq && q.unit !== "lot"; }) : [];
    if (match.length && d.qtyAns === undefined) {
      itemAsk("<b>The quantity changes from " + oq + " to " + nq + ".</b>" + priceStays(d, v, l) + " " + match.length + " cost line" + (match.length === 1 ? " is" : "s are") + " also for " + oq + ": " + match.map(function (q) { return esc(q.supName || supName(q)); }).join(", ") + '. Should ' + (match.length === 1 ? "it" : "they") + ' change to ' + nq + ' too?<div class="row-actions"><button class="btn btn-sm btn-primary" type="button" data-qtyans="yes">Yes, update the matching cost line' + (match.length === 1 ? "" : "s") + " to " + nq + '</button><button class="btn btn-sm" type="button" data-qtyans="no">No, leave the cost as it is</button></div>');
      return true;
    }
    d.qtyOld = oq;
    /* 1 rule for every way of changing the supplier: a reason only when the item is booked */
    if (l.booked && l.pick && d.pick && d.pick !== l.pick && !d.supWhy) {
      itemAsk("<b>This item is booked with " + esc(supName(picked(l))) + '.</b> Write why the supplier changes.<div class="inrow" style="margin-top:6px"><input class="inp" id="w2Why" placeholder="The reason, in 1 line" aria-label="Reason for the supplier change"><button class="btn btn-sm btn-primary" type="button" data-supwhy="1">Save with this reason</button></div>');
      return true;
    }
  }
  return "";
}
/* the facts added in v8: section, category, description, the sum it draws from, nett or ++, follows cost */
function w2SaveFacts(l, v, d) {
  var isNew = d.id === "new", ch = function (k, label, nv, show) { if ((l[k] || "") !== (nv || "")) { if (!isNew) hist(l, label + " changed", (show ? show(l[k]) : l[k]) || "none", (show ? show(nv) : nv) || "none"); l[k] = nv; } };
  ch("sec", "Section", v.sec); ch("cat", "Category", v.cat); ch("desc", "Description", v.desc);
  if (l.g !== "signed" && !takesOff(l)) ch("prov", "Draws from", v.prov || "", function (id) { return id ? provName(l.job, id) : ""; });
  if (!!l.pp !== !!v.pp && !(isLocked(l) && !d.fixing)) { if (!isNew) hist(l, "Unit price is now " + (v.pp ? "++" : "nett")); l.pp = !!v.pp; l.svc = v.pp ? D.settings.svcRate : null; }
  var fo = !!v.follow && v.by === "markup" && num(v.markup) !== null && !d.opts.length;
  if (!isLocked(l) && !!l.follow !== fo) { if (!isNew) hist(l, fo ? "Set to cost plus %: the price follows our cost" : "No longer follows our cost"); l.follow = fo; }
  if (catProofs(l.cat) === false) { /* proofs stay as recorded; the boxes only show on categories that have proofs */ }
}
function w2SaveOpts(l, d) {
  var nw = d.opts.map(function (o) { return { id: o.id, label: o.label, qn: null, price: typeof o.price === "number" ? o.price : null, cost: o.cost || "", np: false }; });
  if (isLocked(l)) return;
  var oldPick = l.optPick || "";
  if (JSON.stringify(nw) !== JSON.stringify(l.opts || [])) hist(l, nw.length ? "Options for the client: " + nw.map(function (o) { return o.label + (o.price !== null && canMoney() ? " " + money(o.price) : ""); }).join("; ") : "Options for the client removed");
  l.opts = nw; l.optPick = nw.some(function (o) { return o.id === d.optPick; }) ? d.optPick : "";
  if (l.optPick !== oldPick) { var po = optOf(l); hist(l, po ? "The client's pick: " + po.label + "; the other options show as not picked" : "No option picked"); if (po && po.cost && d.quotes.some(function (q) { return q.id === po.cost && !q.deleted; })) d.pick = po.cost; }
}
/* an extra cost copied from a supplier quote line: pick the line, and it lands on the item as one more cost line */
var exPick = null;
function exQuoteDlg() {
  readDraft(); var d = itemDraft, l = d.id === "new" ? null : itemById(d.id), rows = lineRows(l, true).filter(function (r) { return r.cost !== null; });
  exPick = { draft: d, rows: rows, q: "" };
  openDlg(head("Extra cost from a quote", "Pick a line, such as delivery or set-up. It is added to our cost.") + '<label class="fi"><i class=i-search></i><input class="inp" id="exQ" placeholder="Search a supplier or a line" aria-label="Search quote lines"></label><div class="r-list w2-exl" id="exRows"></div><div class="row-actions"><button class="btn" type="button" data-exback="1">Back to the item</button></div>');
  exPick = { draft: d, rows: rows, q: "" }; dlg.classList.add("wide"); renderExRows();
}
function renderExRows() {
  var s = exPick, q = s.q.toLowerCase(), el = document.getElementById("exRows"); if (!el) return;
  var rows = s.rows.filter(function (r) { return !q || (r.sup + " " + r.what).toLowerCase().indexOf(q) >= 0; });
  el.innerHTML = rows.slice(0, 60).map(function (r) { return '<div class="r-row"><div class="w"><b class="r-name">' + esc(r.sup) + '</b><div class="small">' + esc(r.what) + " &middot; " + esc(qtyTxt(r)) + " &middot; " + esc(monthYear(r.q.date)) + '</div></div><span class="num r-rate"><b>' + money(r.cost) + '</b></span><span class="r-act"><button class="btn btn-sm" type="button" data-expick="' + s.rows.indexOf(r) + '" aria-label="Copy ' + esc(r.what) + '">Copy</button></span></div>'; }).join("") || '<div class="small" style="padding:10px 12px">No quote line matches.</div>';
}
function exBack(r) {
  var s = exPick; if (!s) return; exPick = null; var d = s.draft, nx = null;
  if (r) { nx = { id: nid("x"), w: r.what, amt: r.cost, sup: r.q.sup || "", src: { q: r.q.id, l: r.ln ? r.ln.id : "" } }; d.extras.push(nx); }
  itemDraft = d; renderItemDlg({ tab: 0, ex: nx ? nx.id : undefined }); itemDraft.snap = d.snap;
}
/* the Change log sits at the bottom left of the pop-up: newest first, with the time and the old and new value */
function itemLogToggle() { var b = document.getElementById("w2Log"); if (!b) return; var l = itemById(itemDraft.id); b.hidden = !b.hidden; if (!b.hidden) { b.innerHTML = '<div class="c7-log-h"><b>Change log</b><button class="x" type="button" data-ilog="1" aria-label="Close the change log"><i class=i-x></i></button></div>' + (l && l.hist.length ? histHtml(l) : '<div class="small">Nothing has changed yet.</div>'); if (b.scrollIntoView) b.scrollIntoView({ block: "nearest" }); } }
/* "Change it" on a locked line starts a change line for more or fewer of it */
/* a unit price in a box: 2 decimals, or as many as it has */
function unitBox(x) { var a = String(+x.toFixed(6)), n = (a.split(".")[1] || "").length; return n > 2 ? a : x.toFixed(2); }
function changeIt(id) {
  var l = itemById(id); itemDlg("new");
  var v = itemDraft.v; v.ck = "more"; v.of = l.id; v.n = "More or fewer: " + l.n; v.sec = l.sec || ""; v.cat = l.cat || ""; v.qunit = l.unit || ""; v.times = typeof l.times === "number" ? String(l.times) : ""; v.tw = l.tw || "";
  if (typeof l.unitPrice === "number") { v.unitPrice = unitBox(l.unitPrice); v.by = "unit"; v.markup = ""; } v.pp = !!l.pp; startKind("");
  renderItemDlg({ tab: 0, focus: "qty" }); itemDraft.snap = draftKey();
}
/* ---------- wave 2 events: All jobs, the job page, the signed paper, the quotes table, the item pop-up ---------- */
function inForm(sel) { return !!dlg.querySelector(sel); }
function w2Click(e, t) {
  var x, a;
  if (state.jobMenu && !t.closest("[data-jmenu]")) { state.jobMenu = false; var jh0 = document.getElementById("jobHead"); if (jh0 && J(state.job)) jh0.innerHTML = jobHeadHtml(state.job); }
  if (lostKeep && (t.id === "draftBtn" || t.closest("[data-keepback]"))) { keepBack(); return true; }
  if (t.id === "draftBtn" && lostForm) { var lf = lostForm; lostForm = null; document.getElementById("toast").classList.remove("show"); jobDraft = lf; renderJobForm(); return true; }
  if (exPick && inForm("#exRows") && t.closest("[data-close],[data-exback]")) { exBack(null); return true; }
  if ((x = t.closest("[data-expick]"))) { exBack(exPick.rows[+x.dataset.expick]); return true; }
  if (t.closest("[data-jmenu]")) { state.jobMenu = !state.jobMenu; document.getElementById("jobHead").innerHTML = jobHeadHtml(state.job); var mb = document.querySelector("[data-jmenu]"); if (mb) mb.focus(); return true; }
  if (t.closest("[data-jobfx]")) { var tr = jobF().training; state.jobF = { q: "", status: "", lead: "", stage: "", training: tr }; renderJobs(); return true; }
  if ((x = t.closest("[data-act]"))) {
    a = x.dataset.act;
    if (a === "editdates") { datesDlg(state.job); return true; }
    if (a === "joblog") { jobLogDlg(); return true; }
    if (a === "closejob") { closeJobForm(state.job); return true; }
    if (a === "deljob") { deleteJobForm(state.job); return true; }
    if (a === "addcheck") { addCheckForm(state.job); return true; }
  }
  if ((x = t.closest("[data-reopenjob]"))) { save(); var rj = J(x.dataset.reopenjob); rj.archived = false; jlog(rj, "Job reopened" + (rj.closed ? ". It had been closed as " + rj.closed.how + " on " + dShort(rj.closed.date) : "")); rj.closed = null; closeDlg(); renderAll(); toast("Job reopened."); return true; }
  /* date rows, on Add a job, Edit job and Edit dates */
  if (t.closest("[data-dradd]") || (x = t.closest("[data-drdel]"))) {
    var jf = inForm("[data-jobform]"), dd = jf ? jobDraft : datesDraft; if (!dd) return true;
    if (jf) readJobDraft(); else readDatesDraft();
    if (x) dd.dates.splice(+x.dataset.drdel, 1); else dd.dates.push({ id: "", start: "", end: "", city: "", venue: "" });
    var fo = "#" + (jf ? "jf_d" : "ed_d") + (x ? "start0" : "start" + (dd.dates.length - 1));
    if (jf) renderJobForm(fo); else renderDatesDlg(fo); return true;
  }
  if (t.closest("[data-drguests]")) { var jg = inForm("[data-jobform]"), dg = jg ? jobDraft : datesDraft; if (jg) readJobDraft(); else readDatesDraft(); dg.dates.gs = true; if (jg) renderJobForm("#jf_dguests0"); else renderDatesDlg("#ed_dguests0"); return true; }
  if (t.closest("[data-guestsum]")) { guestDlg(state.job); return true; }
  if (t.closest("[data-jobsave]")) { saveJob(); return true; }
  if (t.closest("[data-datessave]")) { saveDates(); return true; }
  if (t.closest("[data-edstd]")) { readDatesDraft(); var dj = J(datesDraft.k), fake = { won: dj.won, dates: datesDraft.dates }; dj.stages.forEach(function (s, i) { var r = D.template.stages[i]; if (r && r.rule) datesDraft.stages[i] = stdDue(fake, r.rule); }); dj.checks.forEach(function (c, i) { var r = c.added ? null : D.template.checks.filter(function (z) { return z.t === c.t; })[0]; if (r && r.rule) datesDraft.checks[i] = stdDue(fake, r.rule); }); renderDatesDlg(); err("Every date is back on the standard. Dates on or before the day won are left blank. Press Save to keep this."); return true; }
  if ((x = t.closest("[data-ckoff]"))) { checkOffForm(+x.dataset.ckoff, x.dataset.ckjob || state.job); return true; }
  if ((x = t.closest("[data-ckdel]"))) { var cj = J(x.dataset.ckjob || state.job), cc = cj.checks[+x.dataset.ckdel]; if (!cc || !cc.added || !ask('Delete the check "' + cc.t + '"?')) return true; save(); cj.checks.splice(+x.dataset.ckdel, 1); jlog(cj, "Check \"" + cc.t + "\" deleted"); closeDlg(); renderAll(); toast("Check deleted."); return true; }
  /* the signed paper */
  if (sigDraft && inForm("[data-sigform]")) {
    if (t.closest("[data-sgadd]")) { readSigned(); var last = sigDraft.lines[sigDraft.lines.length - 1]; sigDraft.lines.push(sigLine({ sec: last ? last.sec : "" })); renderSigned("#sg_d" + (sigDraft.lines.length - 1)); return true; }
    if ((x = t.closest("[data-sgdel]"))) { readSigned(); sigDraft.lines.splice(+x.dataset.sgdel, 1); renderSigned(); return true; }
    if (t.closest("[data-sgpaste]")) { readSigned(); sigDraft.showPaste = !sigDraft.showPaste; renderSigned("#sg_paste"); return true; }
    if (t.closest("[data-sgparse]")) { readSigned(); var got = sigParse(sigDraft.paste); if (!got.length) { err("No row with a description and a number was found. Paste 1 row for each line."); return true; } sigDraft.lines = sigDraft.lines.filter(function (z) { return z.d || z.price !== "" || z.item; }).concat(got); sigDraft.paste = ""; sigDraft.showPaste = false; renderSigned(); err(got.length + " row" + (got.length === 1 ? "" : "s") + " added from the paste. Check each one, then Save."); return true; }
    if (t.closest("[data-sgsave]")) { saveSigned(); return true; }
    if (t.closest("[data-sgdelp]")) { deleteSigned(); return true; }
  }
  /* the quotes table */
  if (t.closest("[data-ednsave]")) { ednSave(); return true; }
  if (t.closest("[data-ednin]")) return true;
  if ((x = t.closest("[data-edn]"))) { var ep = x.dataset.edn.split(":"); state.edn = { id: ep[0], k: ep[1] }; renderJob(); return true; }
  if ((x = t.closest("[data-ptrail]"))) { priceTrail(x.dataset.ptrail); return true; }
  if ((x = t.closest("[data-mvline]"))) { var mp = x.dataset.mvline.split(":"); if (moveLine(mp[0], +mp[1])) { openLines[mp[0]] = true; renderJob(); var nb = document.querySelector('[data-mvline="' + x.dataset.mvline + '"]'); if (nb && !nb.disabled) nb.focus(); } return true; }
  if ((x = t.closest("[data-pick]"))) {
    if (x.disabled) return true; var pk = x.dataset.pick.split(":"), l = itemById(pk[0]), q = l.costs.filter(function (z) { return z.id === pk[1]; })[0], old = picked(l);
    var use = function (why) { save(); l.pick = q.id; if (old) { hist(l, "Supplier changed from " + supName(old) + " to " + supName(q) + (why ? ": " + why : "") + ". Our cost now " + money(lineCost(l))); var c2 = l.card && cardById(l.card); if (why && c2 && c2.list !== ARCH) c2.steps.push({ t: "Supplier changed to " + supName(q) + " (was " + supName(old) + "): " + why, done: true, who: state.who, due: TODAY(), item: l.id, act: "swap" }); } else hist(l, "Picked " + supName(q) + ", " + money(qCost(l, q))); openLines[l.id] = true; renderAll(); toast("Now using " + supName(q) + " for " + sn(l) + "."); };
    /* 1 rule: a reason only when the item is booked */
    if (old && l.booked) formDlg("Use " + esc(supName(q)) + " for " + esc(sn(l)), "This item is booked with " + esc(supName(old)) + ". Write why the supplier changes.", [{ k: "why", label: "Reason for the change", req: true, ph: "The first supplier is not free that day" }], "Use " + supName(q), function (v) { closeDlg(); use(v.why); });
    else use("");
    return true;
  }
  if ((x = t.closest("[data-listproofs]"))) { var po = D.options.categories[+x.dataset.listproofs]; if (po) { save(); po.proofs = !po.proofs; renderAll(); dataDlg("lists"); toast(po.n + (po.proofs ? ": items in this category show Proof sent and Proof approved." : ": no proof boxes on its items.")); } return true; }
  /* the item pop-up */
  if (itemDraft && inForm("[data-ipanel]")) {
    var d = itemDraft;
    if (t.closest("[data-fixprice]")) { if (!canMoney()) return true; readDraft(); d.fixing = true; renderItemDlg({ tab: 0, focus: "price" }); return true; }
    if ((x = t.closest("[data-changeit]"))) { if (draftDirty() && !ask("Leave this item without saving what you changed?")) return true; changeIt(x.dataset.changeit); return true; }
    if (t.closest("[data-exquote]")) { exQuoteDlg(); return true; }
    if (t.closest("[data-exadd]")) { readDraft(); var nx = { id: nid("x"), w: "", amt: null, sup: "", src: null }; d.extras.push(nx); renderItemDlg({ tab: 0, ex: nx.id }); return true; }
    if (t.closest("[data-opadd]")) { readDraft(); var no = { id: nid("op"), label: "", price: null, cost: "" }; d.opts.push(no); renderItemDlg({ tab: 0 }); var oe = dlg.querySelector('[data-opid="' + no.id + '"][data-opk="label"]'); if (oe) oe.focus(); return true; }
    if ((x = t.closest("[data-opdel]"))) { readDraft(); d.opts = d.opts.filter(function (o) { return o.id !== x.dataset.opdel; }); if (d.optPick === x.dataset.opdel) d.optPick = ""; renderItemDlg({ tab: 0 }); return true; }
    if (t.closest("[data-pctall]")) { var pb = dlg.querySelectorAll("[data-pctof]"), al = Array.prototype.every.call(pb, function (b) { return b.checked; }); pb.forEach(function (b) { b.checked = !al; }); t.closest("[data-pctall]").textContent = al ? "Tick all" : "Tick none"; liveCalc(""); return true; }
    if (t.closest("[data-opnone]")) { readDraft(); d.optPick = ""; renderItemDlg({ tab: 0 }); return true; }
    if ((x = t.closest("[data-qtyans]"))) { d.qtyAns = x.dataset.qtyans; saveItem(); return true; }
    if (t.closest("[data-supwhy]")) { var we = document.getElementById("w2Why"); if (!we || !we.value.trim()) { err("Write why the supplier changes."); return true; } d.supWhy = we.value.trim(); saveItem(); return true; }
    if (t.closest("[data-ilog]")) { itemLogToggle(); return true; }
    if ((x = t.closest("[data-unstep]"))) { if (itemDraft && draftDirty()) { err("Save or cancel your changes to this item first."); return true; } var ul = itemById(d.id), uid = d.id, msg = backForm(ul, x.dataset.unstep, function () { itemDlg(uid); }); if (msg) err(msg); return true; }
  }
  return false;
}
function w2Input(t) {
  if (t.id === "jobQ") { jobF().q = t.value; renderJobRows(); return true; }
  if (t.id === "exQ" && exPick) { exPick.q = t.value; renderExRows(); return true; }
  if (jobDraft && inForm("[data-jobform]")) {
    if (t.id === "jf_short") { jobDraft.shortTyped = t.value.trim() !== ""; return true; }
    if (t.id === "jf_newClient" && !jobDraft.shortTyped) { var se = document.getElementById("jf_short"); if (se) se.value = shortFrom(t.value, jobDraft.k, ""); return true; }
    return false;
  }
  if (sigDraft && inForm("[data-sigform]") && (t.dataset.sg || t.dataset.sgcov)) { if (t.tagName !== "SELECT") sigLive(); return true; }
  if (itemDraft && inForm("[data-ipanel]")) {
    if (t.id === "f_times" || t.id === "f_tw" || t.id === "f_pct") { liveCalc(""); return true; }
    if (t.dataset.opk) { liveCalc(""); return true; }
  }
  return false;
}
function w2Change(t) {
  var F = jobF();
  if (t.id === "jobFS") { F.status = t.value; renderJobs(); return true; }
  if (t.id === "jobFL") { F.lead = t.value; renderJobs(); return true; }
  if (t.id === "jobFG") { F.stage = t.value; renderJobs(); return true; }
  if (t.id === "jobFT") { F.training = t.checked; renderAll(); var ft = document.getElementById("jobFT"); if (ft) ft.focus(); return true; }
  if (t.id === "stageSel") { var i = t.value; t.value = ""; if (i !== "") stageForm(+i); return true; }
  if (jobDraft && inForm("[data-jobform]")) {
    if (t.id === "jf_client") {
      readJobDraft(); var v = jobDraft.v, cn = D.clients[v.client] ? D.clients[v.client].name : "";
      if (cn && !jobDraft.shortTyped) v.short = shortFrom(cn, jobDraft.k, String(jobDraft.dates[0].start || "").slice(0, 4));
      if (cn && !v.name) v.name = cn + ": ";
      renderJobForm(v.client === "@new" ? "#jf_newClient" : "#jf_name"); return true;
    }
    if (t.id === "jf_cur" || t.id === "jf_lead") { readJobDraft(); renderJobForm("#" + t.id); return true; }
    return false;
  }
  if (sigDraft && inForm("[data-sigform]")) {
    if (t.id === "sg_kind" || t.dataset.sg === "kind") { readSigned(); renderSigned("#" + t.id); return true; }
    if (t.dataset.sg || t.dataset.sgcov) { sigLive(); return true; }
  }
  if (itemDraft && inForm("[data-ipanel]")) {
    if (t.id === "f_cat" || t.id === "f_ck" || t.id === "f_of" || t.id === "f_task") { var cat0 = itemDraft.v.cat; readDraft(); if (itemDraft.id === "new" && t.id !== "f_task") startKind(cat0); renderItemDlg({ tab: 0, focus: t.id.slice(2) }); return true; }
    if (t.id === "f_mkRule") { houseMove(); return true; }
    if (/^f_(how|guestsOf|instead|direct)$/.test(t.id)) { reKind(t.id); return true; }
    if (t.dataset.pctof) { liveCalc(""); return true; }
    if (t.id === "f_pp" || t.name === "optpick" || t.dataset.opk) { liveCalc(""); return true; }
    if (t.dataset.exk === "sup") return true;
  }
  return false;
}
document.addEventListener("keydown", function (e) {
  var t = e.target; if (!t || !t.dataset || !t.dataset.ednin) return;
  if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); ednSave(); }
  else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); ednCancel(); }
}, true);
document.addEventListener("focusout", function (e) {
  var t = e.target; if (!t || !t.dataset || !t.dataset.ednin) return;
  var to = e.relatedTarget; if (to && to.closest && to.closest("[data-ednsave]")) return;
  setTimeout(function () { var el = document.querySelector("[data-ednin]"); if (el && document.activeElement !== el && !(document.activeElement && document.activeElement.closest && document.activeElement.closest("[data-ednsave]"))) ednCancel(); }, 0);
});
/* a line is dragged only among the lines of its own group and section */
var dragLine = "";
document.addEventListener("dragstart", function (e) { var q = e.target.closest && e.target.closest('.qline[draggable="true"]'); if (!q || (e.target.closest && e.target.closest(".tcard"))) return; dragLine = q.dataset.line; try { e.dataTransfer.setData("text/plain", dragLine); e.dataTransfer.effectAllowed = "move"; } catch (x) { } });
document.addEventListener("dragover", function (e) { if (!dragLine) return; var q = e.target.closest && e.target.closest(".qline"); if (!q || q.dataset.line === dragLine) return; var a = itemById(dragLine), b = itemById(q.dataset.line); if (a && b && moveSibs(a).indexOf(b) >= 0) { e.preventDefault(); q.classList.add("w2-over"); } });
document.addEventListener("dragleave", function (e) { var q = e.target.closest && e.target.closest(".qline"); if (q) q.classList.remove("w2-over"); });
document.addEventListener("drop", function (e) { if (!dragLine) return; var q = e.target.closest && e.target.closest(".qline"), id = dragLine; dragLine = ""; if (!q) return; e.preventDefault(); if (moveLine(id, 0, q.dataset.line)) toast("Line moved."); });
document.addEventListener("dragend", function () { dragLine = ""; });

/* ---------- events ---------- */
document.addEventListener("click", function (e) {
  var t = e.target, a, x;
  if (w3Click(t)) return; if (w2Click(e, t)) return;
  if (t.id === "undoBtn" || t.id === "undoTop") { undo(); return; }
  if (t.id === "draftBtn") { bringBackDraft(); return; }
  if (t.closest("[data-close]")) { closeDlg(); return; }
  /* pick 6: the face in the top bar opens a small menu: who is signed in, People, today */
  var mm = document.getElementById("meMenu");
  if (t.closest("#meBtn")) { mm.hidden = !mm.hidden; document.getElementById("meBtn").setAttribute("aria-expanded", String(!mm.hidden)); return; }
  if (mm && !mm.hidden && !t.closest("#meMenu")) { mm.hidden = true; document.getElementById("meBtn").setAttribute("aria-expanded", "false"); }
  if (w1Click(e, t)) return;
  if ((x = t.closest("[data-wkind]"))) { state.wkind = x.dataset.wkind; state.showAllWarn = false; renderJob(); return; }
  if (t.closest("[data-formsave]")) { if (formSave) formSave(); return; }
  if (t.closest("[data-itemsave]")) { var r = saveItem(); return; }
  if (t.closest("[data-itemdel]")) { deleteItem(); return; }
  if ((x = t.closest("[data-more]"))) { var mb = x.parentNode.querySelector("[data-morebox]"); mb.hidden = !mb.hidden; if (itemDraft) itemDraft.more = !mb.hidden; x.setAttribute("aria-expanded", String(!mb.hidden)); return; }
  if ((x = t.closest("[data-fextra]"))) { formExtra[+x.dataset.fextra](); return; }
  /* item pop-up: tabs, tags, status strip, flags, extra costs, proof stamps */
  var busy = function () { if (itemDraft && draftDirty()) { err("Save or cancel your changes to this item first."); return true; } return false; };
  if ((x = t.closest("[data-itab]"))) { showItemTab(+x.dataset.itab); return; }
  if ((x = t.closest("[data-ststep]"))) { if (busy()) return; stripStep(itemDraft.id, x.dataset.ststep); return; }
  if ((x = t.closest("[data-papertag]"))) { if (busy()) return; paperForm(x.dataset.papertag); return; }
  if ((x = t.closest("[data-tasklink]"))) { if (busy()) return; taskLinkForm(x.dataset.tasklink); return; }
  if ((x = t.closest("[data-swap]"))) { if (busy()) return; swapDlg(x.dataset.swap); return; }
  if ((x = t.closest("[data-swapuse]"))) { swapUse(+x.dataset.swapuse); return; }
  if ((x = t.closest("[data-swapadd]"))) { swapAdd(+x.dataset.swapadd); return; }
  if ((x = t.closest("[data-log]"))) { var lg = x.dataset.log; openLog[lg] = !openLog[lg]; renderAll(); var nb = document.querySelector('[data-line="' + lg + '"] .c7-logbtn'); if (nb) nb.focus(); return; }
  if (t.closest("[data-showdue]")) { var db = dlg.querySelector("[data-duebox]"); if (db) { db.style.display = ""; var di = db.querySelector("input"); if (di) di.focus(); } t.closest("[data-showdue]").parentNode.hidden = true; return; }
  if ((x = t.closest("[data-foldgrp]"))) { var fg = x.dataset.foldgrp; state.foldGrp = state.foldGrp || {}; state.foldGrp[fg] = !state.foldGrp[fg]; renderAll(); var fb2 = document.querySelector('[data-foldgrp="' + fg + '"]'); if (fb2) fb2.focus(); return; }
  if ((x = t.closest("[data-addsup]"))) { if (busy()) return; swapDlg(x.dataset.addsup, "add"); return; }
  if (swapState && (x = t.closest("[data-swapcat]"))) { swapState.cat = x.dataset.swapcat; swapState.tags = []; renderSwapRows(); return; }
  if (swapState && (x = t.closest("[data-swaptag]"))) { var tg0 = x.dataset.swaptag, ix = swapState.tags.indexOf(tg0); if (ix >= 0) swapState.tags.splice(ix, 1); else swapState.tags.push(tg0); renderSwapRows(); return; }
  if ((x = t.closest("[data-flag]"))) { var on = x.getAttribute("aria-pressed") !== "true", lb = x.textContent.replace(/^\u2713 /, ""); x.setAttribute("aria-pressed", String(on)); x.classList.toggle("on", on); x.textContent = (on ? "\u2713 " : "") + lb; if (x.dataset.flag === "own") houseMove(); else liveCalc(""); return; }
  if (t.closest("[data-exadd]")) { readDraft(); var nx = { id: nid("x"), w: "", amt: null }; itemDraft.extras.push(nx); renderItemDlg({ tab: 0, ex: nx.id }); return; }
  if ((x = t.closest("[data-exdel]"))) { readDraft(); itemDraft.extras = itemDraft.extras.filter(function (z) { return z.id !== x.dataset.exdel; }); renderItemDlg({ tab: 0 }); return; }
  if ((x = t.closest("[data-stampedit]"))) { var se = document.getElementById("f_" + x.dataset.stampedit + "At"); if (se) { se.hidden = false; se.focus(); } return; }
  if (itemDraft && (x = t.closest("[data-makecards]"))) { if (busy()) return; save(); makeCardsFor([x.dataset.makecards]); renderAll(); itemDlg(x.dataset.makecards); toast("Task made in " + LR("do") + " on the Ops board."); return; }
  if (itemDraft && (x = t.closest("[data-step-line]"))) { if (busy()) return; var sl = x.dataset.stepLine.split(":"), nr = sl[1] === "restore" ? noRestore(itemById(sl[0])) : ""; if (nr) { err(nr); return; } lineAction(sl[0], sl[1]); if (sl[1] === "restore") itemDlg(sl[0]); return; }
  if (itemDraft && (x = t.closest("[data-card]"))) { if (busy()) return; openDlg(cardDetail(x.dataset.card)); return; }
  if (itemDraft && (x = t.closest("[data-yesedit]"))) { if (busy()) return; yesEditForm(x.dataset.yesedit); return; }
  if (itemDraft && (x = t.closest("[data-bookedit]"))) { if (busy()) return; bookEditForm(x.dataset.bookedit); return; }
  if (itemDraft && t.closest("[data-fixprice]")) { var fpb = document.getElementById("fixPrice"); if (fpb) { fpb.hidden = false; itemDraft.fixing = true; var fpe = document.getElementById("f_price"); if (fpe) fpe.focus(); } return; }
  if (itemDraft && (x = t.closest("[data-qsel]"))) { readDraft(); itemDraft.selQ = x.dataset.qsel; renderItemDlg({ tab: 1 }); var qb = dlg.querySelector('[data-qsel="' + x.dataset.qsel + '"]'); if (qb) qb.focus(); return; }
  if (itemDraft && (x = t.closest("[data-qopen]"))) { readDraft(); itemDraft.openQ = itemDraft.openQ || {}; itemDraft.openQ[x.dataset.qopen] = true; renderItemDlg({ tab: 1, q: x.dataset.qopen }); return; }
  /* item pop-up: quotes */
  if (itemDraft && t.closest("[data-qadd]")) { var qaId = itemDraft.id; if (qaId === "new" || draftDirty()) { lastSavedItem = ""; saveItem(); if (!lastSavedItem) return; qaId = lastSavedItem; } swapDlg(qaId, "add"); return; }
  if ((x = t.closest("[data-qdel]"))) { readDraft(); var qd = itemDraft.quotes[+x.dataset.qdel]; if (qd.isNew) itemDraft.quotes.splice(+x.dataset.qdel, 1); else qd.deleted = { who: P(state.who), date: TODAY() }; if (itemDraft.pick === qd.id) itemDraft.pick = ""; renderItemDlg(); return; }
  if ((x = t.closest("[data-qrestore]"))) { readDraft(); itemDraft.quotes[+x.dataset.qrestore].deleted = null; renderItemDlg(); return; }
  if (t.closest("[data-qshowdel]")) { readDraft(); itemDraft.showDel = !itemDraft.showDel; renderItemDlg(); return; }
  if ((x = t.closest("[data-go]"))) { go(x.dataset.go); return; }
  if ((x = t.closest("[data-act]"))) {
    a = x.dataset.act;
    if (a === "additem") itemDlg("new");
    if (a === "addjob") jobForm(null);
    if (a === "editjob") jobForm(x.dataset.jobId || state.job, x.dataset.focus || "");
    if (a === "closedjobs") closedJobsDlg();
    if (a === "people") dataDlg("people");
    if (a === "data") dataDlg("rules");
    if (a === "rules") rulesDlg();
    if (a === "seenlist") seenDlg();
    if (a === "morewarn") { state.showAllWarn = !state.showAllWarn; renderJob(); }
    if (a === "donechecks") { state.showDoneChecks = !state.showDoneChecks; renderJob(); }
    if (a === "addsup") supDlg("new");
    if (a === "addlist") formDlg("Add a list", "Your team can add lists to the agreed ones.", [{ k: "name", label: "List name", req: true }], "Add the list", function (v) {
      if (D.lists.some(function (L) { return L.name.toLowerCase() === v.name.toLowerCase(); }) || v.name.toLowerCase() === ARCH) return "A list with that name already exists.";
      save(); D.lists.push({ name: v.name, role: "" }); closeDlg(); renderAll(); toast("List \"" + v.name + "\" added.");
    });
    if (a === "archived") {
      var arch = D.cards.filter(function (c) { return c.list === ARCH; });
      openDlg(head("Archived cards") + (arch.length ? '<div class="rows ar-l">' + arch.map(function (c) { return '<div class="ar-r"><span class="ar-t">' + tx(cardHead(c)) + (c.due ? ' <span class="small">' + dShort(c.due) + "</span>" : "") + "</span>" + jobLabel(c.job) + '<button class="btn btn-sm" type="button" data-unarch="' + c.id + '"' + (canCost() ? "" : " hidden") + ">Restore</button></div>"; }).join("") + "</div>" : '<div class="empty"><i class=i-archive></i>Nothing archived.</div>'));
    }
    return;
  }
  /* data */
  if ((x = t.closest("[data-reopenjob]"))) { save(); J(x.dataset.reopenjob).archived = false; closeDlg(); renderAll(); toast("Job reopened."); return; }
  /* warnings */
  if ((x = t.closest("[data-unseen]"))) { save(); delete J(state.job).seen[x.dataset.unseen]; renderAll(); seenDlg(); toast("Reopened."); return; }
  if ((x = t.closest("[data-makecards]"))) { save(); makeCardsFor(x.dataset.makecards.split(",")); renderAll(); toast("Cards made in " + LR("do") + " on the Ops board."); return; }
  if ((x = t.closest("[data-stage]"))) { stageForm(+x.dataset.stage, x.dataset.stagejob); return; }
  if ((x = t.closest("[data-check]"))) { checkForm(+x.dataset.check, x.dataset.checkjob); return; }
  /* items */
  if ((x = t.closest("[data-item]"))) { var it = itemById(x.dataset.item); if (!it) return; if (state.view !== "job" || state.job !== it.job) go("job", { job: it.job, tab: "quotes" }); if (x.dataset.focus === "yhow" && it.yes) { yesEditForm(it.id); return; } if (x.dataset.focus === "proof" && it.booked) { bookEditForm(it.id); return; } itemDlg(it.id, { focus: x.dataset.focus || "", q: x.dataset.q || "", swap: x.dataset.swapnew === "1" }); return; }
  if ((x = t.closest("[data-openline]"))) { var ol = itemById(x.dataset.openline); closeDlg(); openLines[ol.id] = true; showLine(ol); go("job", { job: ol.job, tab: "quotes" }); var el0 = document.querySelector('[data-line="' + ol.id + '"]'); if (el0 && el0.scrollIntoView) el0.scrollIntoView({ block: "center" }); return; }
  if ((x = t.closest("[data-openfile]"))) { openFile(x.dataset.openfile); return; }
  if ((x = t.closest("[data-signed]"))) { signedForm("new", { kind: x.dataset.signed === "vo" ? "vo" : "quotation", item: x.dataset.for || "" }); return; }
  if ((x = t.closest("[data-editsigned]"))) { signedForm(x.dataset.editsigned); return; }
  if ((x = t.closest("[data-recv]"))) { recvForm(x.dataset.recv); return; }
  if ((x = t.closest("[data-recv2]"))) { recvForm(x.dataset.recv2); return; }
  if ((x = t.closest("[data-editrec]")) || (x = t.closest("[data-editrec2]"))) { var pr = (x.dataset.editrec || x.dataset.editrec2).split(":"); recvForm(pr[0], pr[1]); return; }
  if ((x = t.closest("[data-resetcost]"))) { save(); itemById(x.dataset.resetcost).ov = null; renderJob(); toast("Cost is worked out again: " + money(lineCost(itemById(x.dataset.resetcost))) + "."); return; }
  /* board lists */
  if ((x = t.closest("[data-lrename]"))) { var li0 = +x.dataset.lrename, old = D.lists[li0].name; formDlg("Rename list", "", [{ k: "name", label: "List name", value: old, req: true }], "Save", function (v) { if (v.name.toLowerCase() !== old.toLowerCase() && D.lists.some(function (L) { return L.name.toLowerCase() === v.name.toLowerCase(); })) return "A list with that name already exists."; save(); D.lists[li0].name = v.name; D.cards.forEach(function (c) { if (c.list === old) c.list = v.name; if (c.prev === old) c.prev = v.name; }); DONE = LR("done"); closeDlg(); renderAll(); toast("List renamed."); }); return; }
  if ((x = t.closest("[data-step-line]"))) { var p0 = x.dataset.stepLine.split(":"); lineAction(p0[0], p0[1]); return; }
  if ((x = t.closest("[data-card]")) && (!t.closest("dialog") || x.tagName === "BUTTON")) { openDlg(cardDetail(x.dataset.card)); return; }
  if ((x = t.closest("[data-job]")) && !t.closest("dialog")) { go("job", { job: x.dataset.job, tab: "quotes" }); return; }
  if ((x = t.closest("#jobTabs .tab"))) { state.tab = x.dataset.t; renderJob(); return; }
  if ((x = t.closest("#boardFilter .tab"))) { state.filter = x.dataset.f; renderBoard(); return; }
  if ((x = t.closest("[data-kpi]"))) { openDlg(kpiDetail(x.dataset.kpi)); return; }
  if ((x = t.closest("[data-pick]"))) { if (x.disabled) return; var pk = x.dataset.pick.split(":"), l = itemById(pk[0]); var q = l.costs.filter(function (z) { return z.id === pk[1]; })[0]; save(); l.pick = q.id; q.off = false; hist(l, "Picked " + supName(q) + ", " + money(qCost(l, q))); openLines[l.id] = true; renderAll();
    if (l.ov !== null && l.ov !== undefined) toast("Picked. The cost you typed (" + money(l.ov) + ") still applies; press \"back to the worked-out cost\" to use the quote's cost."); else toast("Picked " + supName(q) + "."); return; }
  if ((x = t.closest(".qsum")) && !t.closest("input") && !t.closest("select") && !t.closest("button")) { var lid = x.parentNode.dataset.line; openLines[lid] = !openLines[lid]; renderJob(); return; }
});
/* close a pop-up by clicking outside it, or with Esc */
dlg.addEventListener("click", function (e) {
  if (e.target !== dlg) return;
  var r = dlg.getBoundingClientRect();
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) closeDlg(true);
});
dlg.addEventListener("close", function () { if (dlg.open) return; /* another pop-up is open already: its typed text stays */ formSave = null; itemDraft = null; });
document.addEventListener("keydown", function (e) {
  if (e.key === "Escape" && dlg.open) { e.preventDefault(); closeDlg(true); return; }
  var mm = document.getElementById("meMenu"); if (e.key === "Escape" && mm && !mm.hidden) { mm.hidden = true; document.getElementById("meBtn").focus(); return; }
  if ((e.key === "Enter" || e.key === " ") && e.target.classList && e.target.classList.contains("c10-jc")) { e.preventDefault(); go("job", { job: e.target.dataset.job, tab: "quotes" }); return; }
  if (e.key === "Enter" && formSave && e.target.tagName === "INPUT" && ["checkbox", "file", "radio"].indexOf(e.target.type) < 0) { e.preventDefault(); var sb = dlg.querySelector(".form-foot .btn-primary"); if (sb) sb.click(); else formSave(); }
});
function nowStamp() { var n = NOW(); return iso(n) + "T" + String(n.getHours()).padStart(2, "0") + ":" + String(n.getMinutes()).padStart(2, "0"); }
document.addEventListener("input", function (e) {
  var t = e.target; if (w3Input(t)) return; if (w2Input(t)) return; if (w1Input(t)) return;
  if (t.id === "supSearch") { state.supQ = t.value; state.supLim = 1; renderSuppliers(true); return; }
  if (t.id === "supFind") { supP().q = t.value; supP().yrs = {}; supP().more = 1; supFindLive(); return; }
  if (t.id === "swapQ" && swapState) { swapState.q = t.value; renderSwapRows(); return; }
  if (itemDraft && dlg.contains(t)) {
    if (t.id === "f_cost") return liveCalc("cost");
    if (t.id === "f_markup") return liveCalc("markup");
    if (t.id === "f_price") return liveCalc("price");
    if (t.id === "f_unit") return liveCalc("unit");
    if (t.id === "f_qty" || t.id === "f_qunit" || t.dataset.exk || t.dataset.qk || t.dataset.sk || t.dataset.vk === "amt") return liveCalc("");
  }
});
document.addEventListener("change", function (e) {
  var t = e.target; if (w3Change(t)) return; if (w2Change(t)) return; if (w1Change(t)) return;
  if (itemDraft && t.id === "f_sup") { dlg.querySelectorAll('input[name="qpick"]').forEach(function (r) { r.checked = r.value === t.value; }); dlg.querySelectorAll(".qed").forEach(function (q) { q.classList.toggle("is-picked", !!q.querySelector('input[name="qpick"]:checked')); }); liveCalc(""); return; }
  if (itemDraft && t.id === "f_either") { readDraft(); renderItemDlg({ tab: 1 }); return; }
  if (itemDraft && t.id === "f_est") { var eb = document.getElementById("estBox"); if (eb) eb.hidden = !t.checked; if (t.checked) { var rn = document.getElementById("f_recheck"); if (rn) rn.focus(); } return; }
  if (itemDraft && t.id === "f_cost" && !t.value.trim()) { t.dataset.typed = ""; liveCalc("costclear"); return; }
  if (itemDraft && t.dataset.stamp) { var k0 = t.dataset.stamp, st = t.checked ? nowStamp() : "", hid = document.getElementById("f_" + k0), sb = document.getElementById("s_" + k0), at = document.getElementById("f_" + k0 + "At"); hid.value = st; sb.textContent = stampText(st); sb.hidden = !t.checked; at.value = st; if (!t.checked) at.hidden = true; return; }
  if (itemDraft && /^f_proof(Sent|Ok)At$/.test(t.id)) { var k1 = t.id.slice(2, -2); document.getElementById("f_" + k1).value = t.value; document.getElementById("s_" + k1).textContent = stampText(t.value); return; }
  if (t.name === "qpick" && itemDraft) { readDraft(); itemDraft.pick = t.value; renderItemDlg({ tab: 1 }); return; }
  if (t.dataset.qk === "off" && itemDraft && t.checked && itemDraft.pick === t.dataset.qid) { readDraft(); itemDraft.pick = ""; renderItemDlg({ tab: 1 }); toast("That quote is no longer the one used for our cost.", true); return; }
  if (itemDraft && (t.dataset.qk || t.dataset.sk) && dlg.contains(t)) { liveCalc(""); return; }
  if (t.dataset.slink) {
    var sl0 = t.dataset.slink.split(":"), stl = stepOf(sl0, t.dataset.sid); if (!stl) { reCard(sl0[0]); return; } save();
    if (t.value) { var pv0 = t.value.split(":"); stl.item = pv0[0]; stl.act = pv0[1]; } else stepNoItem(stl);
    reCard(sl0[0]); toast(t.value ? "Step linked: ticking it now moves the item." : "Step unlinked: ticking it changes no item.", true); return;
  }
  if (t.dataset.edit && t.value.trim() !== "" && (num(t.value) === null || num(t.value) < 0)) { toast((t.dataset.edit === "price" ? "Client price" : "Our cost") + " must be a number of 0 or more, such as 1200.50. Nothing changed.", true); renderJob(); return; }
  if (t.dataset.edit) { var l = itemById(t.dataset.id), v = num(t.value); save(); if (t.dataset.edit === "price") { l.price = v; l.priceAuto = false; } else { if ((l.ov === undefined ? null : l.ov) !== v) hist(l, v === null ? "Typed cost cleared; the cost is worked out again" : "Cost typed by hand: " + money(v)); l.ov = v; } renderJob(); return; }
  if (t.dataset.step) {
    var s = t.dataset.step.split(":"), stp = stepOf(s, t.dataset.sid), cid0 = s[0], li = stp && stp.item && (stp.act === "yes" || stp.act === "book") ? itemById(stp.item) : null;
    if (!stp) { reCard(cid0); return; }
    /* a step linked to an item moves the item the same way its buttons do */
    if (li && li.st === "dropped" && t.checked) { t.checked = false; toast(sn(li) + " is dropped. Bring it back first.", true); return; }
    if (li) {
      var back = function () { openDlg(cardDetail(cid0)); };
      if (t.checked && stp.act === "yes" && !isYes(li)) { t.checked = false; lineAction(li.id, "yes", back); return; }
      if (t.checked && stp.act === "book" && !li.booked) { t.checked = false; if (!isYes(li)) { toast("Get the client's yes on " + sn(li) + " first.", true); return; } lineAction(li.id, "book", back); return; }
      if (!t.checked && stp.act === "yes" && isYes(li)) { t.checked = true; untickForm(li, "yes", cid0); return; }
      if (!t.checked && stp.act === "book" && li.booked) { t.checked = true; untickForm(li, "book", cid0); return; }
    }
    save(); stp.done = t.checked; reCard(cid0); return;
  }
});
var dragId = null;
document.addEventListener("dragstart", function (e) { var c = e.target.closest && e.target.closest(".tcard"); if (c) { dragId = c.dataset.card; e.dataTransfer.setData("text/plain", dragId); } });
document.addEventListener("dragover", function (e) { if (!dragId) return; var d = dropSpot(e); if (!d) return; e.preventDefault(); dropClear(); d.lane.classList.add("over"); if (d.before) d.before.classList.add("w4-above"); else if (d.last) d.last.classList.add("w4-below"); });
document.addEventListener("dragend", function () { dragId = null; dropClear(); });
document.addEventListener("drop", function (e) {
  if (!dragId) return; var d = dropSpot(e); if (!d) return; e.preventDefault(); dropClear();
  var id = dragId, c = cardById(id), to = d.lane.dataset.list; dragId = null; if (!c) return;
  save(); moveCard(id, to, d.before ? d.before.dataset.card : "", d.last ? d.last.dataset.card : ""); renderAll();
});

/* v9: 1 tip for the whole app. It reads the title of what is under the pointer or the keyboard, and an i mark reads its own words. */
var tipEl = null, tipFor = null, tipT = null;
function tipHide() { clearTimeout(tipT); tipFor = null; if (tipEl) { try { if (tipEl.hidePopover) tipEl.hidePopover(); } catch (e) {} tipEl.hidden = true; } }
function tipShow(el) {
  var t = el.classList.contains("itip") ? el.getAttribute("aria-label") : el.dataset.tip; if (!t || !el.isConnected) return;
  if (!tipEl) { tipEl = document.createElement("div"); tipEl.id = "tip"; tipEl.setAttribute("popover", "manual"); tipEl.setAttribute("aria-hidden", "true"); document.body.appendChild(tipEl); }
  tipEl.textContent = t; tipEl.hidden = false; try { if (tipEl.showPopover) tipEl.showPopover(); } catch (e) {}
  var r = el.getBoundingClientRect(), b = tipEl.getBoundingClientRect(), x = Math.max(8, Math.min(innerWidth - b.width - 8, r.left + r.width / 2 - b.width / 2)), y = r.bottom + 6;
  if (y + b.height > innerHeight - 8) y = r.top - b.height - 6; tipEl.style.left = x + "px"; tipEl.style.top = Math.max(8, y) + "px"; tipEl.style.right = "auto"; tipEl.style.bottom = "auto";
}
function tipOn(e) {
  var el = e.target.closest && e.target.closest("[title],[data-tip],.itip"); if (el === tipFor) return; tipHide(); if (!el || (e.type === "focusin" && !el.matches(":focus-visible"))) return;
  if (el.title) { el.dataset.tip = el.title; if (!el.getAttribute("aria-label") && !el.textContent.trim()) el.setAttribute("aria-label", el.title); el.removeAttribute("title"); }
  tipFor = el; tipT = setTimeout(function () { tipShow(el); }, el.classList.contains("itip") || e.type === "focusin" ? 60 : 350);
}
document.addEventListener("mouseover", tipOn); document.addEventListener("focusin", tipOn);
document.addEventListener("click", function (e) { var i = e.target.closest && e.target.closest(".itip"); if (i) { tipFor = i; tipShow(i); } else tipHide(); }, true);
document.addEventListener("keydown", function (e) { if (e.key === "Enter" && e.target.matches && e.target.matches(".tcard[data-card],.linky[data-card],.qsum.c2-b")) { e.preventDefault(); e.target.click(); } });
document.addEventListener("scroll", tipHide, true); document.addEventListener("keydown", tipHide, true); document.addEventListener("dragstart", tipHide);
/* the look, kept on this device only: light unless a person picks another; Auto follows the computer */
function lookNow() { try { var v = localStorage.getItem("app-look"); return v === "auto" ? "" : v || "light"; } catch (e) { return "light"; } }
function lookSet(v) { try { localStorage.setItem("app-look", v || "auto"); } catch (e) {} if (v) document.documentElement.setAttribute("data-theme", v); else document.documentElement.removeAttribute("data-theme"); }
lookSet(lookNow());
document.addEventListener("click", function (e) { var b = e.target.closest && e.target.closest("[data-look]"); if (!b) return; lookSet(b.dataset.look); document.querySelectorAll("[data-look]").forEach(function (x) { x.setAttribute("aria-pressed", x === b); }); });

