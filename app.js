(function () {
"use strict";
const CFG = window.HOME_BILLS_CONFIG || {};
const CATS = [
  { id: "housing", label: "Housing", color: "var(--c1)" },
  { id: "utilities", label: "Utilities", color: "var(--c2)" },
  { id: "subscriptions", label: "Subscriptions", color: "var(--c3)" },
  { id: "insurance", label: "Insurance", color: "var(--c4)" },
  { id: "phone", label: "Phone & internet", color: "var(--c5)" },
  { id: "other", label: "Other", color: "var(--c6)" }
];
const CYCLE_LABEL = { weekly: "/ week", monthly: "/ month", bimonthly: "/ 2 months", quarterly: "/ quarter", yearly: "/ year", once: "one-off" };
const PER_MONTH = { weekly: 52 / 12, monthly: 1, bimonthly: 1 / 2, quarterly: 1 / 3, yearly: 1 / 12, once: 0 };
const fmt = new Intl.NumberFormat(CFG.locale || "en-IE", { style: "currency", currency: CFG.currency || "EUR" });
const fmt0 = new Intl.NumberFormat(CFG.locale || "en-IE", { style: "currency", currency: CFG.currency || "EUR", maximumFractionDigits: 0 });
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const catOf = id => CATS.find(c => c.id === id) || CATS[CATS.length - 1];

// ---------- dates (local, YYYY-MM-DD) ----------
const iso = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
const todayISO = () => iso(new Date());
const parse = s => { const [y, m, d] = String(s).split("-").map(Number); return new Date(y, (m || 1) - 1, d || 1); };
function addMonths(s, n) { const d = parse(s), day = d.getDate(); const t = new Date(d.getFullYear(), d.getMonth() + n, 1); const last = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate(); t.setDate(Math.min(day, last)); return iso(t); }
function addDays(s, n) { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); }
function advance(s, cycle) {
  switch (cycle) {
    case "weekly": return addDays(s, 7);
    case "monthly": return addMonths(s, 1);
    case "bimonthly": return addMonths(s, 2);
    case "quarterly": return addMonths(s, 3);
    case "yearly": return addMonths(s, 12);
    default: return null;
  }
}
const daysBetween = (a, b) => Math.round((parse(b) - parse(a)) / 86400000);
const nice = s => parse(s).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
function rel(n) { if (n === 0) return "today"; if (n === 1) return "tomorrow"; if (n === -1) return "1 day late"; if (n < 0) return (-n) + " days late"; return "in " + n + " days"; }
const monthly = b => (Number(b.amount) || 0) * (PER_MONTH[b.cycle] ?? 1);

// ---------- state ----------
let sb = null, user = null, bills = [], filter = "all", editingId = null, channel = null;

function show(view) { for (const v of ["loginView", "setupView", "appView"]) $(v).hidden = v !== view; }
function setStatus(text, warn) { const el = $("status"); el.textContent = text || ""; el.hidden = !text; el.className = "notice" + (warn ? " warn" : ""); }

async function load() {
  const { data, error } = await sb.from("bills").select("*").order("next_due", { ascending: true });
  if (error) { setStatus("Couldn't load bills: " + error.message, true); return; }
  bills = data || [];
  setStatus(navigator.onLine === false ? "You're offline. Showing the last bills loaded." : "");
  render();
}

function subscribe() {
  if (channel) return;
  channel = sb.channel("bills-sync")
    .on("postgres_changes", { event: "*", schema: "public", table: "bills" }, () => load())
    .subscribe();
}

// ---------- render ----------
function render() {
  const today = todayISO();
  $("today").textContent = parse(today).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
  const t = parse(today);
  const monthEnd = iso(new Date(t.getFullYear(), t.getMonth() + 1, 0));
  const week = addDays(today, 7);
  const active = bills.filter(b => b.next_due);

  const mTotal = active.reduce((s, b) => s + monthly(b), 0);
  $("sMonthly").textContent = fmt.format(mTotal);
  $("sYear").textContent = fmt0.format(mTotal * 12);
  $("sCount").textContent = active.length + (active.length === 1 ? " bill tracked" : " bills tracked");
  let thisMonth = 0, thisMonthN = 0, wk = 0, wkN = 0;
  for (const b of active) {
    let d = b.next_due, g = 0;
    while (d && d <= monthEnd && g < 60) {
      const amt = Number(b.amount) || 0; thisMonth += amt; thisMonthN++;
      if (d <= week) { wk += amt; wkN++; }
      if (b.cycle === "once") break; d = advance(d, b.cycle); g++;
    }
  }
  $("sThisMonth").textContent = fmt.format(thisMonth);
  $("sThisMonthHint").textContent = thisMonthN ? thisMonthN + " payment" + (thisMonthN > 1 ? "s" : "") + " incl. overdue" : "Nothing left this month";
  $("sWeek").textContent = fmt.format(wk);
  $("sWeekHint").textContent = wkN ? wkN + " payment" + (wkN > 1 ? "s" : "") + " due" : "Nothing due";

  // alerts
  const al = [];
  for (const b of active) {
    const n = daysBetween(today, b.next_due), amt = esc(fmt.format(Number(b.amount) || 0)), nm = esc(b.name);
    if (n < 0 && !b.autopay) al.push({ k: "bad", o: n, html: `<b>${nm}</b> was due ${esc(nice(b.next_due))} (${esc(rel(n))}), ${amt}`, id: b.id, paid: true });
    else if (n >= 0 && n <= 3 && !b.autopay) al.push({ k: "warn", o: n, html: `<b>${nm}</b> is due ${esc(rel(n))}, ${amt}. Pay it manually.`, id: b.id, paid: true });
    else if (b.cycle === "yearly" && n >= 0 && n <= 30) al.push({ k: "info", o: n, html: `<b>${nm}</b> renews ${esc(rel(n))} (${esc(nice(b.next_due))}) for ${amt}. Cancel before then if you don't need it.`, id: b.id });
    else if (n < 0 && b.autopay) al.push({ k: "info", o: n, html: `<b>${nm}</b> was taken by direct debit on ${esc(nice(b.next_due))}. Confirm it went through.`, id: b.id, paid: true, label: "Confirm" });
  }
  al.sort((a, b) => a.o - b.o);
  $("alerts").innerHTML = al.map(a => `<div class="alert ${a.k}"><span class="what">${a.html}</span>${a.paid ? `<button data-paid="${esc(a.id)}">${esc(a.label || "Mark paid")}</button>` : `<button data-edit="${esc(a.id)}">Open</button>`}</div>`).join("");

  // filters
  const used = CATS.filter(c => active.some(b => b.category === c.id));
  if (filter !== "all" && !used.some(c => c.id === filter)) filter = "all";
  $("filters").innerHTML = [{ id: "all", label: "All" }].concat(used).map(c => `<button class="chipbtn" data-filter="${c.id}" aria-pressed="${filter === c.id}">${esc(c.label)}</button>`).join("");

  // rows
  const list = active.filter(b => filter === "all" || b.category === filter)
    .sort((a, b) => a.next_due < b.next_due ? -1 : a.next_due > b.next_due ? 1 : String(a.name).localeCompare(b.name));
  if (!list.length) {
    $("rows").innerHTML = `<div class="empty">${bills.length ? "No bills in this category." : "No bills yet. Tap “+ Add bill” to add rent, utilities and subscriptions."}</div>`;
  } else {
    $("rows").innerHTML = list.map(b => {
      const n = daysBetween(today, b.next_due), c = catOf(b.category);
      const st = n < 0 && !b.autopay ? "bad" : (n <= 3 && !b.autopay ? "warn" : "");
      const notes = String(b.notes || "");
      return `<div class="row">
        <div class="due ${st}"><span class="d">${esc(nice(b.next_due))}</span><span class="rel">${esc(rel(n))}</span></div>
        <div class="name"><div class="n">${esc(b.name)}</div>
          <div class="meta"><span class="dot" style="background:${c.color}"></span>${esc(c.label)}${b.autopay ? ' <span class="pill auto">AUTO</span>' : ""}${notes ? ` · ${esc(notes.slice(0, 40))}${notes.length > 40 ? "…" : ""}` : ""}</div></div>
        <div class="amt"><div class="a">${esc(fmt.format(Number(b.amount) || 0))}</div><div class="per">${esc(CYCLE_LABEL[b.cycle] || "")}</div></div>
        <div class="actions"><button data-paid="${esc(b.id)}">Paid</button><button class="ghost" data-edit="${esc(b.id)}">Edit</button></div>
      </div>`;
    }).join("");
  }

  // categories
  const byCat = CATS.map(c => ({ c, v: active.filter(b => b.category === c.id).reduce((s, b) => s + monthly(b), 0) })).filter(x => x.v > 0).sort((a, b) => b.v - a.v);
  const maxC = Math.max(1, ...byCat.map(x => x.v));
  $("cats").innerHTML = byCat.length ? byCat.map(x => `<div class="catrow"><span>${esc(x.c.label)}</span><span class="bar"><span style="width:${(x.v / maxC * 100).toFixed(1)}%;background:${x.c.color}"></span></span><span class="v">${esc(fmt0.format(x.v))}</span></div>`).join("") : '<p class="notice">Categories appear once you add bills.</p>';

  // next 6 months
  const months = [];
  for (let i = 0; i < 6; i++) { const s = new Date(t.getFullYear(), t.getMonth() + i, 1), e = new Date(t.getFullYear(), t.getMonth() + i + 1, 0); months.push({ start: iso(s), end: iso(e), label: s.toLocaleDateString("en-GB", { month: "short" }), v: 0 }); }
  months[0].start = "0000-01-01"; // overdue counts toward this month
  for (const b of active) {
    let d = b.next_due, g = 0;
    while (d && d <= months[5].end && g < 400) { const m = months.find(m => d >= m.start && d <= m.end); if (m) m.v += Number(b.amount) || 0; if (b.cycle === "once") break; d = advance(d, b.cycle); g++; }
  }
  const maxM = Math.max(1, ...months.map(m => m.v));
  $("months").innerHTML = months.map(m => `<div class="mcol"><span class="mv">${esc(fmt0.format(m.v))}</span><div class="track"><div class="fill" style="height:${(m.v / maxM * 100).toFixed(1)}%"></div></div><span class="ml">${esc(m.label)}</span></div>`).join("");
}

// ---------- edit form ----------
const dlg = $("dlg");
$("fCat").innerHTML = CATS.map(c => `<option value="${c.id}">${esc(c.label)}</option>`).join("");
function openForm(b) {
  editingId = b ? b.id : null;
  $("formTitle").textContent = b ? "Edit bill" : "Add bill";
  $("fName").value = b ? b.name : ""; $("fAmount").value = b ? b.amount : ""; $("fCycle").value = b ? b.cycle : "monthly";
  $("fDue").value = b ? b.next_due : todayISO(); $("fCat").value = b ? b.category : "subscriptions";
  $("fAuto").checked = b ? !!b.autopay : false; $("fNotes").value = b ? (b.notes || "") : "";
  $("formErr").textContent = ""; $("delBtn").hidden = !b; $("delBtn").textContent = "Delete"; $("delBtn").dataset.armed = "";
  dlg.showModal();
}
$("addBtn").onclick = () => openForm(null);
$("cancelBtn").onclick = () => dlg.close();
$("form").addEventListener("submit", async e => {
  e.preventDefault();
  const name = $("fName").value.trim(), amount = Math.round(parseFloat($("fAmount").value) * 100) / 100, due = $("fDue").value;
  if (!name) { $("formErr").textContent = "Give the bill a name."; return; }
  if (!(amount >= 0)) { $("formErr").textContent = "Enter the amount in euros, for example 12.99."; return; }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(due)) { $("formErr").textContent = "Pick the next date this bill is due."; return; }
  const row = { name, amount, cycle: $("fCycle").value, next_due: due, category: $("fCat").value, autopay: $("fAuto").checked,
    notes: $("fNotes").value.trim(), updated_at: new Date().toISOString(), updated_by: user && user.email };
  $("saveBtn").disabled = true;
  const q = editingId ? sb.from("bills").update(row).eq("id", editingId) : sb.from("bills").insert(row);
  const { error } = await q;
  $("saveBtn").disabled = false;
  if (error) { $("formErr").textContent = "Couldn't save: " + error.message; return; }
  dlg.close(); load();
});
$("delBtn").onclick = async () => {
  const btn = $("delBtn");
  if (!btn.dataset.armed) { btn.dataset.armed = "1"; btn.textContent = "Tap again to delete"; return; }
  const { error } = await sb.from("bills").delete().eq("id", editingId);
  if (error) { $("formErr").textContent = "Couldn't delete: " + error.message; return; }
  dlg.close(); load();
};

document.addEventListener("click", async e => {
  const t = e.target.closest("button"); if (!t) return;
  if (t.dataset.filter) { filter = t.dataset.filter; render(); return; }
  if (t.dataset.edit) { const b = bills.find(x => x.id === t.dataset.edit); if (b) openForm(b); return; }
  if (t.dataset.paid) {
    const b = bills.find(x => x.id === t.dataset.paid); if (!b) return;
    t.disabled = true;
    const next = b.cycle === "once" ? null : advance(b.next_due, b.cycle);
    const { error } = await sb.from("bills").update({ next_due: next, last_paid: todayISO(), updated_at: new Date().toISOString(), updated_by: user && user.email }).eq("id", b.id);
    if (error) { t.disabled = false; setStatus("Couldn't mark that as paid: " + error.message, true); return; }
    load();
  }
});

// ---------- auth ----------
$("loginForm").addEventListener("submit", async e => {
  e.preventDefault();
  $("loginErr").textContent = ""; $("loginBtn").disabled = true;
  const { error } = await sb.auth.signInWithPassword({ email: $("lEmail").value.trim(), password: $("lPass").value });
  $("loginBtn").disabled = false;
  if (error) $("loginErr").textContent = error.message === "Invalid login credentials" ? "That email and password don't match. Check both and try again." : error.message;
});
$("signOut").onclick = async () => { await sb.auth.signOut(); };

function onSession(session) {
  user = session ? session.user : null;
  if (!user) { if (channel) { sb.removeChannel(channel); channel = null; } bills = []; show("loginView"); return; }
  show("appView"); render(); load(); subscribe();
}

function installHint() {
  const standalone = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  if (standalone) return;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  $("installHint").textContent = ios
    ? "Tip: tap the Share button in Safari, then “Add to Home Screen”, to use this like an app."
    : "Tip: open your browser menu and choose “Add to Home screen” or “Install app”, to use this like an app.";
  $("installHint").hidden = false;
}

function start() {
  if (!CFG.supabaseUrl || /YOUR-/.test(CFG.supabaseUrl + CFG.supabaseAnonKey) || !window.supabase) { show("setupView"); return; }
  sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, { auth: { persistSession: true, autoRefreshToken: true } });
  sb.auth.getSession().then(({ data }) => onSession(data.session));
  sb.auth.onAuthStateChange((evt, session) => { if (evt === "SIGNED_IN" || evt === "SIGNED_OUT") onSession(session); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden && user) load(); });
  window.addEventListener("online", () => { if (user) load(); });
  installHint();
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
}

start();
})();
