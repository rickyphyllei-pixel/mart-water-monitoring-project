const $ = id => document.getElementById(id);
const tanks = [{ id: "TANK-MAIN", name: "Main Tank", lvl: 84, cap: 10000 }, { id: "TANK-NORTH", name: "North Tank", lvl: 76, cap: 6000 }, { id: "TANK-SOUTH", name: "South Tank", lvl: 72, cap: 6000 }, { id: "TANK-SURGE", name: "Surge Tank", lvl: 68, cap: 3000 }];
const pipes = [{ id: "PIPE-NS", name: "North Supply Pipe", psi: 62, flow: 42, from: "TANK-NORTH", to: "TANK-MAIN" }, { id: "PIPE-SS", name: "South Supply Pipe", psi: 60, flow: 38, from: "TANK-SOUTH", to: "TANK-MAIN" }, { id: "PIPE-XO", name: "Crossover Pipe", psi: 55, flow: 20, from: "TANK-NORTH", to: "TANK-SOUTH" }, { id: "PIPE-MO", name: "Main Outlet Pipe", psi: 58, flow: 65, from: "TANK-MAIN", to: "OUT" }, { id: "PIPE-SO", name: "Surge Outlet Pipe", psi: 52, flow: 15, from: "TANK-SURGE", to: "OUT" }];
const base = { tanks: JSON.parse(JSON.stringify(tanks)), pipes: JSON.parse(JSON.stringify(pipes)) };
tanks.forEach((t, i) => { t.psi = [48, 44, 43, 40][i]; t.flow = [65, 42, 38, 15][i]; t.loss = [.1, .1, .05, .05][i]; t.leak = null; t.upd = new Date() });
pipes.forEach(p => { p.loss = 0; p.leak = null; p.upd = new Date() });
const base2 = { tl: tanks.map(t => t.loss) };
const ago = h => new Date(Date.now() - h * 36e5);
let alerts = [{ id: "AL-003", asset: "Main Outlet Pipe", aid: "PIPE-MO", type: "Pipeline", loc: "Pipe section", sev: "Minor", rate: 3.5, drop: 4, status: "resolved", at: ago(20), res: ago(19.6) }, { id: "AL-002", asset: "South Tank", aid: "TANK-SOUTH", type: "Tank", loc: "Tank body", sev: "Moderate", rate: 9.5, drop: 0, status: "resolved", at: ago(52), res: ago(51.4) }, { id: "AL-001", asset: "North Supply Pipe", aid: "PIPE-NS", type: "Pipeline", loc: "Pipe section", sev: "Major", rate: 20, drop: 24, status: "resolved", at: ago(75), res: ago(74.5) }], aid = 4, hist = [];
const daily = [4, 6, 3, 8, 5, 7, .3], weekly = [210, 185, 240, 160, 198, 172, 140];
const T = d => d.toLocaleTimeString();
async function login() { const r = await api("/api/login", { username: u.value, password: p.value }); const ok = r ? r.ok : (u.value === "admin" && p.value === "demo123"); if (ok) $("login").style.display = "none"; else err.textContent = "Invalid username or password." }
document.querySelectorAll("nav button").forEach(b => b.onclick = () => { document.querySelectorAll("nav button").forEach(x => x.classList.remove("on")); b.classList.add("on"); document.querySelectorAll(".sec").forEach(s => s.classList.toggle("on", s.id === b.dataset.s)); render() });
const asset = (type, id) => (type === "tank" ? tanks : pipes).find(a => a.id === id);
function fillAssets() { const l = cat.value === "tank" ? tanks : pipes; asset_ = l; $("asset").innerHTML = l.map(a => `<option value="${a.id}">${a.name}</option>`).join("") }
let asset_ = tanks;
function rate(v) { rs.value = v; rv.textContent = v }
function sev(r) { return r >= 20 ? "Major" : r >= 9.5 ? "Moderate" : "Minor" }
function startLeak() {
    const type = cat.value, a = asset(type, $("asset").value), r = +rs.value; if (a.leak) return;
    a.leak = { rate: r, at: new Date(), alert: aid }; a.loss = r; a.upd = new Date();
    if (type === "pipe") { a.psi = Math.max(10, Math.round(base.pipes.find(x => x.id === a.id).psi - r * 1.2)); a.flow = Math.max(2, Math.round(base.pipes.find(x => x.id === a.id).flow - r)); }
    alerts.unshift({ id: "AL-" + String(aid++).padStart(3, "0"), asset: a.name, aid: a.id, type: type === "tank" ? "Tank" : "Pipeline", loc: type === "tank" ? "Tank body" : "Pipe section", sev: sev(r), rate: r, drop: type === "pipe" ? base.pipes.find(x => x.id === a.id).psi - a.psi : 0, status: "active", at: new Date(), res: null });
    hist.push(a.id); api("/api/leaks/start", { type, id: a.id, rate: r }); render()
}
function stopLeak() {
    const a = asset(cat.value, $("asset").value); if (!a.leak) return; api("/api/leaks/stop", { id: a.id }); const al = alerts.find(x => x.aid === a.id && x.status !== "resolved"); if (al) { al.status = "resolved"; al.res = new Date() }
    a.leak = null; a.loss = 0; if (cat.value === "pipe") { const b = base.pipes.find(x => x.id === a.id); a.psi = b.psi; a.flow = b.flow } else a.loss = .1; a.upd = new Date(); render()
}
function resetSim() { api("/api/reset", {}); tanks.forEach((t, i) => { t.lvl = base.tanks[i].lvl; t.leak = null; t.loss = base2.tl[i] }); pipes.forEach((p, i) => { Object.assign(p, { psi: base.pipes[i].psi, flow: base.pipes[i].flow, loss: 0, leak: null }) }); alerts.forEach(a => { if (a.status !== "resolved") { a.status = "resolved"; a.res = new Date() } }); render() }
function ack(i) { api("/api/alerts/ack", { id: alerts[i].id.replace("AL-", "") }); alerts[i].status = "ack"; render() }
function cond(a) { return a.leak ? (a.leak.rate >= 20 ? "Critical" : "Leaking") : "Normal" }
function col(a) { return a.leak ? (a.leak.rate >= 20 ? "bad" : "warn") : "ok" }
function lc(a) { return a.leak ? (a.leak.rate >= 20 ? "var(--bad)" : "var(--warn)") : "var(--ok)" }
function renderStats() {
    const tl = tanks.filter(t => t.leak).length, pl = pipes.filter(p => p.leak).length, act = alerts.filter(a => a.status === "active").length;
    const loss = tanks.reduce((s, t) => s + t.loss, 0) + pipes.reduce((s, p) => s + p.loss, 0);
    const items = [["Monitored assets", 9], ["Water tanks", 4], ["Pipelines", 5], ["Tank leaks", tl, tl ? "bad" : "ok"], ["Pipeline leaks", pl, pl ? "bad" : "ok"], ["Active leaks", tl + pl, tl + pl ? "bad" : "ok"], ["Active alerts", act, act ? "bad" : "ok"], ["Water loss L/min", loss.toFixed(1), loss > 1 ? "warn" : "ok"], ["System health", tl + pl ? "Degraded" : "Healthy", tl + pl ? "bad" : "ok"]];
    $("stats").innerHTML = items.map(i => `<div class="card"><div class="mu">${i[0]}</div><div class="big ${i[2] || ""}">${i[1]}</div></div>`).join("")
}
function chart(el, d) { const m = Math.max(...d, 1); el.innerHTML = d.map((v, i) => `<rect x="${14 + i * 40}" y="${95 - v / m * 80}" width="26" height="${v / m * 80}" rx="4" fill="${i === d.length - 1 ? "#1fb5ac" : "#2e5a60"}"/><text x="${27 + i * 40}" y="108" font-size="9" fill="#98a6b1" text-anchor="middle">${v}</text>`).join("") }
function renderOv() {
    $("ov").innerHTML = "<tr><th>Asset</th><th>Type</th><th>Status</th></tr>" + [...tanks.map(t => [t, "Tank"]), ...pipes.map(p => [p, "Pipeline"])].map(([a, ty]) => `<tr><td>${a.name}</td><td>${ty}</td><td class="${col(a)}">${cond(a)}</td></tr>`).join("");
    const r = alerts.slice(0, 4); $("recent").innerHTML = r.length ? r.map(a => `<div style="margin-bottom:6px"><b class="${a.sev === "Major" ? "bad" : "warn"}">${a.sev}</b> ${a.type} leak: ${a.asset} (${a.rate} L/min) <span class="mu">${T(a.at)}</span></div>`).join("") : "No alerts yet."
}
function renderTanks() { $("tankGrid").innerHTML = tanks.map(t => `<div class="card tank ${t.leak ? "leak" : ""}" onclick="tankInfo('${t.id}')"><b>${t.name}</b><div class="mu">${t.id}</div><div class="bar"><div class="fill" style="height:${t.lvl}%"></div></div><div class="big">${t.lvl.toFixed(1)}%</div><div class="${col(t)}">${t.leak ? "LEAK · " + t.leak.rate + " L/min" : "No leak"}</div></div>`).join("") }
function tankInfo(id) { const t = asset("tank", id); $("tankDetail").innerHTML = `<h2>${t.name} (${t.id})</h2>Capacity ${t.cap} L · Volume ${Math.round(t.cap * t.lvl / 100)} L · Pressure ${t.psi} PSI · Flow ${t.flow} L/min · Loss ${t.loss.toFixed(2)} L/min<br>Condition: <b class="${col(t)}">${cond(t)}</b> · Updated ${T(t.upd)}` }
function renderPipes() { $("pipeTbl").innerHTML = "<tr><th>Pipeline</th><th>ID</th><th>PSI</th><th>Flow L/min</th><th>Loss L/min</th><th>Condition</th><th>Leak</th></tr>" + pipes.map(p => `<tr style="cursor:pointer" onclick="pipeInfo('${p.id}')"><td>${p.name}</td><td>${p.id}</td><td>${p.psi}</td><td>${p.flow}</td><td>${p.loss.toFixed(1)}</td><td class="${col(p)}">${cond(p)}</td><td>${p.leak ? "Detected" : "None"}</td></tr>`).join("") }
function pipeInfo(id) { const p = asset("pipe", id); $("pipeDetail").innerHTML = `<h2>${p.name}</h2>Pressure ${p.psi} PSI · Flow ${p.flow} L/min · Loss ${p.loss.toFixed(1)} L/min<br>Severity: ${p.leak ? sev(p.leak.rate) : "None"} · Status: <b class="${col(p)}">${p.leak ? "Active leak" : "Normal"}</b> · Detected: ${p.leak ? p.leak.at.toLocaleString() : "—"}` }
const PATHS = {
    "PIPE-NS": { d: [[140, 100], [235, 100], [235, 180], [330, 180]], lab: [187, 86, "middle"], mk: [235, 140] },
    "PIPE-SS": { d: [[140, 290], [235, 290], [235, 200], [330, 200]], lab: [187, 308, "middle"], mk: [235, 245] },
    "PIPE-XO": { d: [[100, 130], [100, 260]], lab: [112, 192, "start"], mk: [100, 160] },
    "PIPE-MO": { d: [[410, 180], [690, 180]], lab: [550, 164, "middle"], mk: [450, 180] },
    "PIPE-SO": { d: [[410, 340], [550, 340], [550, 210], [690, 210]], lab: [480, 358, "middle"], mk: [550, 275] }
};
const pos = { "TANK-NORTH": [60, 70], "TANK-SOUTH": [60, 260], "TANK-MAIN": [330, 165], "TANK-SURGE": [330, 310] };
function renderNet() {
    let s = "";
    pipes.forEach(p => {
        const P = PATHS[p.id], c = lc(p), pts = P.d.map(q => q.join(",")).join(" ");
        s += `<g style="cursor:pointer" onclick="netInfo('pipe','${p.id}')"><polyline points="${pts}" fill="none" stroke="${c}" stroke-width="9" stroke-linejoin="round" opacity=".3"/><polyline class="flow" points="${pts}" fill="none" stroke="${c}" stroke-width="4" stroke-linejoin="round"/>${p.leak ? `<circle class="leakp" cx="${P.mk[0]}" cy="${P.mk[1]}" r="12" fill="var(--bad)"/><text x="${P.mk[0]}" y="${P.mk[1] + 4}" text-anchor="middle" font-size="12" fill="#fff">!</text>` : ""}<text x="${P.lab[0]}" y="${P.lab[1]}" text-anchor="${P.lab[2]}" font-size="10.5" fill="#f1f4f6">${p.name}</text><text x="${P.lab[0]}" y="${P.lab[1] + 12}" text-anchor="${P.lab[2]}" font-size="10.5" fill="#98a6b1">${p.psi} PSI</text></g>`
    });
    tanks.forEach(t => { const [x, y] = pos[t.id]; s += `<g style="cursor:pointer" onclick="netInfo('tank','${t.id}')"><rect x="${x}" y="${y}" width="80" height="60" rx="10" fill="#1f2830" stroke="${t.leak ? "var(--bad)" : "#1fb5ac"}" stroke-width="2.5"/><rect x="${x + 3}" y="${y + 3 + 54 * (1 - t.lvl / 100)}" width="74" height="${54 * t.lvl / 100}" rx="7" fill="#1fb5ac" opacity=".6"/><text x="${x + 40}" y="${y + 18}" text-anchor="middle" font-size="10.5" fill="#fff" stroke="#14181c" stroke-width="2.5" paint-order="stroke">${t.name}</text><text x="${x + 40}" y="${y + 38}" text-anchor="middle" font-size="14" font-weight="700" fill="#fff" stroke="#14181c" stroke-width="2.5" paint-order="stroke">${t.lvl.toFixed(0)}%</text>${t.leak ? `<text x="${x + 40}" y="${y + 54}" text-anchor="middle" font-size="9" font-weight="700" fill="var(--bad)" stroke="#14181c" stroke-width="2" paint-order="stroke">TANK LEAK</text>` : ""}</g>` });
    const od = pipes.filter(p => p.to === "OUT"), dem = od.reduce((a, p) => a + p.flow, 0), need = base.pipes.filter(p => p.to === "OUT").reduce((a, p) => a + p.flow, 0), pct = Math.round(dem / need * 100);
    s += `<g style="cursor:pointer" onclick="$('netDetail').innerHTML='<h2>Consumers <span class=pill>Demand</span></h2>Receives '+${dem}+' of '+${need}+' L/min needed ('+${pct}+'% of demand met) through the Main and Surge outlet pipes.'"><rect x="690" y="150" width="64" height="90" rx="10" fill="#1f2830" stroke="#5fe0b0" stroke-width="2.5"/><path d="M700 200h44M706 190v18M722 190v18M738 190v18" stroke="#5fe0b0" stroke-width="2" fill="none"/><text x="722" y="170" text-anchor="middle" font-size="11" fill="#f1f4f6">Consumers</text><text x="722" y="224" text-anchor="middle" font-size="16" font-weight="700" fill="${pct < 100 ? '#f2b632' : '#5fe0b0'}">${pct}%</text><text x="722" y="236" text-anchor="middle" font-size="10" fill="#98a6b1">${dem} L/min</text></g>`;
    $("netsvg").innerHTML = s
}
function netInfo(ty, id) { const a = asset(ty, id); $("netDetail").innerHTML = `<h2>${a.name} <span class="pill ${col(a)}">${ty === "tank" ? "Tank" : "Pipeline"}</span></h2>Pressure ${a.psi} PSI · Flow ${a.flow} L/min · Loss ${a.loss.toFixed(1)} L/min<br>Severity: ${a.leak ? sev(a.leak.rate) : "None"} · Status: ${a.leak ? "Leaking" : "Normal"} · Detected: ${a.leak ? a.leak.at.toLocaleString() : "—"}` }
function renderAlerts() {
    const f = $("flt").value; const l = alerts.filter(a => f === "all" || a.status === f || a.type === f);
    $("alTbl").innerHTML = "<tr><th>ID</th><th>Asset</th><th>Type</th><th>Location</th><th>Severity</th><th>Loss</th><th>Pressure drop</th><th>Status</th><th>Detected</th><th>Resolved</th><th></th></tr>" + (l.length ? l.map(a => `<tr><td>${a.id}</td><td>${a.asset}</td><td>${a.type}</td><td>${a.loc}</td><td>${a.sev}</td><td>${a.rate} L/min</td><td>${a.drop} PSI</td><td>${a.status}</td><td>${a.at.toLocaleString()}</td><td>${a.res ? a.res.toLocaleString() : "—"}</td><td>${a.status === "active" ? `<button class="act gray" onclick="ack(${alerts.indexOf(a)})">Acknowledge</button>` : ""}</td></tr>`).join("") : "<tr><td colspan=11 class='mu'>No alerts match. Start a leak in the simulator.</td></tr>")
}
function renderMon() {
    const bar = (l, v, max, c, u) => `<div style="margin-bottom:8px"><div class="mu">${l}: ${v}${u}</div><div style="height:8px;background:var(--line);border-radius:4px"><div style="height:8px;width:${Math.min(100, v / max * 100)}%;background:${c};border-radius:4px"></div></div></div>`;
    $("lv").innerHTML = tanks.map(t => bar(t.name, t.lvl.toFixed(1), 100, lc(t), "%")).join("");
    $("pf").innerHTML = pipes.map(p => bar(p.name + " pressure", p.psi, 80, lc(p), " PSI") + bar(p.name + " flow", p.flow, 80, "var(--teal)", " L/min")).join("");
    const ev = []; alerts.forEach(a => { ev.push([a.at, `<b class="${a.sev === "Major" ? "bad" : "warn"}">${a.sev}</b> ${a.type.toLowerCase()} leak started on ${a.asset} (${a.rate} L/min)`]); if (a.res) ev.push([a.res, `<b class="ok">Resolved</b> ${a.asset} leak`]) });
    ev.sort((x, y) => y[0] - x[0]); $("act").innerHTML = ev.slice(0, 7).map(e => `<div style="margin-bottom:5px">${e[1]} <span class="mu">${e[0].toLocaleString()}</span></div>`).join("")
}
const WK = [["Monday", 109500, 108400, 430], ["Tuesday", 112000, 111200, 410], ["Wednesday", 110600, 109800, 450], ["Thursday", 114300, 113500, 520], ["Friday", 119700, 118900, 480], ["Saturday", 126000, 125300, 390], ["Sunday", 122400, 121700, 360]];
const HW = [2, 1.5, 1.2, 1.2, 1.5, 3, 6, 8, 7, 5, 4.5, 4.5, 5, 4.5, 4, 4, 4.5, 5.5, 7, 7.5, 6.5, 5, 3.5, 2.5];
const fd = x => x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0");
function wkInfo() { const d = new Date(), wd = (d.getDay() + 6) % 7, mon = new Date(d); mon.setDate(d.getDate() - wd); return { wd, mon: fd(mon), today: fd(d), rows: WK.map((r, i) => { const x = new Date(mon); x.setDate(mon.getDate() + i); return [r[0], fd(x), r[1], r[2], r[3], r[1] - r[2] - r[3]] }) } }
function dayRows() { const { wd, rows } = wkInfo(), t = rows[wd], h = new Date().getHours(), HI = HW.map((_, i) => 1 + .25 * Math.sin(i / 24 * 6.283)), sw = HW.reduce((a, b) => a + b), si = HI.reduce((a, b) => a + b), out = []; for (let i = 0; i <= h; i++) { const inn = Math.round(t[2] * HI[i] / si), used = Math.round(t[3] * HW[i] / sw), lost = Math.round(t[4] / 24); out.push([String(i).padStart(2, "0") + ":00", inn, used, lost, inn - used - lost]) } return out }
function csv(rows) { return rows.map(r => r.map(v => /[",\n]/.test(v) ? '"' + String(v).replace(/"/g, '""') + '"' : v).join(",")).join("\r\n") }
async function saveCsv(name, rows) {
    const text = csv(rows);
    try { if (window.claude && claude.use) { const d = await claude.use("downloads"); if (d) { await d.save({ filename: name, data: text }); return } } } catch (e) { if (e && e.code === "declined") return }
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: "text/csv" })); a.download = name; document.body.appendChild(a); a.click(); a.remove()
}
function dlWeek() { const i = wkInfo(), s = (k) => i.rows.reduce((a, r) => a + r[k], 0); saveCsv("weekly-water-record-" + i.mon + ".csv", [["Day", "Date", "Water in (L)", "Water used (L)", "Water lost (L)", "Stored in tanks (L)"], ...i.rows, ["Total", "", s(2), s(3), s(4), s(5)]]) }
function dlDay() { const i = wkInfo(), d = dayRows(), s = k => d.reduce((a, r) => a + r[k], 0); saveCsv("daily-water-record-" + i.today + ".csv", [["Hour", "Water in (L)", "Water used (L)", "Water lost (L)", "Stored in tanks (L)"], ...d, ["Total so far", s(1), s(2), s(3), s(4)]]) }
function renderReports() {
    const w = wkInfo().rows, d = dayRows(), sum = (a, i) => a.reduce((s, r) => s + r[i], 0), f = n => n.toLocaleString(), th = a => "<tr>" + a.map(x => "<th>" + x + "</th>").join("") + "</tr>", tr = r => "<tr>" + r.map((x, i) => "<td>" + (typeof x === "number" ? f(x) : x) + "</td>").join("") + "</tr>";
    $("rptTiles").innerHTML = [["Today: water in (L)", sum(d, 1)], ["Today: water used (L)", sum(d, 2)], ["Today: water lost (L)", sum(d, 3)], ["Week: water in (L)", sum(w, 2)], ["Week: water used (L)", sum(w, 3)], ["Week: water lost (L)", sum(w, 4)]].map(t => `<div class="card"><div class="mu">${t[0]}</div><div class="big">${f(t[1])}</div></div>`).join("");
    $("rptChart").innerHTML = w.map((r, i) => { const x = 24 + i * 56, hi = r[2] / 130000 * 110, hu = r[3] / 130000 * 110; return `<rect x="${x}" y="${125 - hi}" width="16" height="${hi}" rx="3" fill="#1fb5ac"/><rect x="${x + 18}" y="${125 - hu}" width="16" height="${hu}" rx="3" fill="#f2b632"/><text x="${x + 17}" y="140" font-size="10" fill="#98a6b1" text-anchor="middle">${r[0].slice(0, 3)}</text>` }).join("") + `<rect x="24" y="148" width="8" height="8" fill="#1fb5ac"/><text x="36" y="156" font-size="9" fill="#98a6b1">Water in</text><rect x="100" y="148" width="8" height="8" fill="#f2b632"/><text x="112" y="156" font-size="9" fill="#98a6b1">Water used</text>`;
    $("rptWeek").innerHTML = th(["Day", "Date", "Water in (L)", "Water used (L)", "Water lost (L)", "Stored in tanks (L)"]) + w.map(tr).join("") + tr(["Total", "", sum(w, 2), sum(w, 3), sum(w, 4), sum(w, 5)]);
    $("rptDay").innerHTML = th(["Hour", "Water in (L)", "Water used (L)", "Water lost (L)", "Stored in tanks (L)"]) + d.map(tr).join("") + tr(["Total so far", sum(d, 1), sum(d, 2), sum(d, 3), sum(d, 4)])
}

function render() { renderStats(); renderMon(); renderReports(); chart($("daily"), daily); chart($("weekly"), weekly); renderOv(); renderTanks(); renderPipes(); renderNet(); renderAlerts() }
function tick() {
    tanks.forEach(t => { const out = t.loss; t.lvl = Math.max(0, t.lvl - out / t.cap * 100 * 3); if (t.leak) t.upd = new Date() });
    pipes.forEach(p => { if (p.leak && p.from !== "OUT") { const t = asset("tank", p.from); if (t && !t.leak) t.lvl = Math.max(0, t.lvl - p.loss / t.cap * 100 * 3) } });
    if (!tick.n) tick.n = 0; tick.n++; if (tick.n % 2 === 0) { tanks.forEach(t => { if (!t.leak && t.loss <= .1 && t.lvl < base.tanks.find(b => b.id === t.id).lvl) t.lvl += .02 }) }
    renderStats(); renderMon(); renderTanks(); renderNet(); renderPipes()
}
function demo() { resetSim();[["pipe", "PIPE-NS", 9.5], ["tank", "TANK-SOUTH", 20], ["pipe", "PIPE-MO", 3.5]].forEach(([c, id, r], i) => { const go = f => () => { cat.value = c; fillAssets(); $("asset").value = id; rate(r); f() }; setTimeout(go(startLeak), i * 5000); setTimeout(go(stopLeak), i * 5000 + 4000) }) }
fillAssets(); render(); setInterval(tick, 3000);
