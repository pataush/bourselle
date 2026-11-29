/* Bourselle — ensemble : écrire à un proche, et monter des activités qu'on finance ensemble.
 * Messagerie : une conversation par proche (qui a Bourselle). On peut y proposer « On finance ensemble ? » :
 * chacun dit s'il est partant, puis on crée l'activité d'un geste.
 * Activité : un budget, des participants (avec ou sans l'appli), chacun verse sa part à l'organisateur.
 * C'est l'organisateur, qui reçoit l'argent, qui confirme. Chaque activité a sa discussion. */
let ACTS = [], DMS = [], dmPoll = null, dmSeen = new Set();
try { dmSeen = new Set(JSON.parse(localStorage.getItem("bourselle-dm-seen") || "[]")); } catch (e) {}
const ensMoney = (v, c) => typeof fmtCur === "function" ? fmtCur(v, c || baseCurrency()) : eur(v);
const ensName = () => favFirst((store && store.user ? store.user() : {}).name || "");
const dmUnread = tag => (DMS.find(t => !t.gid && t.tag === tag) || {}).unread || 0;
const dmTime = at => { const d = new Date(at), t = d.toTimeString().slice(0, 5); return Date.now() - at < 864e5 && d.getDate() === new Date().getDate() ? t : `${frDate(d.toISOString().slice(0, 10)).slice(0, 5)} ${t}`; };
const linkify = s => esc(s).replace(/https?:\/\/[^\s<]+/g, u => `<a href="${u}" target="_blank" rel="noopener">${u}</a>`);

async function ensRefresh() {
  if (!(typeof socOn === "function" && socOn())) return;
  if (!ensRefresh.claimed) { ensRefresh.claimed = true; claimPending(); }
  try {
    const [d, a] = await Promise.all([socApi("/dm"), socApi("/acts")]);
    DMS = d.threads || []; ACTS = typeof hideSplit === "function" ? hideSplit("a", a.acts, x => x.hid, x => x.title) : a.acts || [];
    // Nouveaux messages : un petit mot tout de suite (en plus de la notification sur le téléphone)
    const fresh = DMS.filter(t => t.unread && !dmSeen.has(chatKey(t) + ":" + t.last.id) && !document.querySelector(`.dm-sheet[data-chat="${chatKey(t)}"]`));
    if (fresh.length) {
      const t = fresh[0]; toast(fresh.length === 1 ? `💬 ${chatTitle(t)} : ${t.last.kind === "idea" ? "💡 " + t.last.idea.title : t.last.kind === "voice" ? "🎤 Note vocale" : t.last.kind === "gift" ? "🎁 Cadeau : " + ensMoney(t.last.gift.amount, t.last.gift.cur) : t.last.kind === "bill" ? "🧾 Note partagée" : (t.last.text || "").slice(0, 80)}` : `💬 ${fresh.length} nouveaux messages`);
      fresh.forEach(x => dmSeen.add(chatKey(x) + ":" + x.last.id)); try { localStorage.setItem("bourselle-dm-seen", JSON.stringify([...dmSeen].slice(-300))); } catch (e) {}
    }
    if (!ensRefresh.link) {
      ensRefresh.link = true; let dm = "", act = "", gc = "";
      try { dm = sessionStorage.getItem("bourselle-dm") || ""; act = sessionStorage.getItem("bourselle-act") || ""; gc = sessionStorage.getItem("bourselle-gc") || ""; ["dm", "act", "gc"].forEach(k => sessionStorage.removeItem("bourselle-" + k)); } catch (e) {}
      if (dm) setTimeout(() => dmOpen(dm), 400); else if (gc) setTimeout(() => gcOpen(gc), 400); else if (act) setTimeout(() => actOpen(act), 400);
    }
    if (typeof refreshBell === "function") refreshBell(); chatBtnSync();
    if (typeof tab !== "undefined" && tab === "partage" && !openGroup && !document.querySelector("#sheet2Root.open")) render();
  } catch (e) {}
}
// Liens des notifications : « ?dm=tag » et « ?act=id », gardés jusqu'à la connexion
{
  const q = new URLSearchParams(location.search), dm = q.get("dm"), act = q.get("act"), gc = q.get("gc");
  if ((dm && /^[a-z0-9][a-z0-9_-]{2,23}$/.test(dm)) || (act && /^[a-z0-9]{12}$/.test(act)) || (gc && /^[a-z0-9]{12}$/.test(gc))) {
    try { if (dm) sessionStorage.setItem("bourselle-dm", dm); if (act) sessionStorage.setItem("bourselle-act", act); if (gc) sessionStorage.setItem("bourselle-gc", gc); } catch (e) {}
    history.replaceState(null, "", location.pathname);
  }
}

// ---------- Entre proches : onglets « Discussions » et « Projets » ----------
const ensSnip = t => `${t.last.from === "sys" ? "" : t.last.mine ? "Toi : " : t.gid ? favFirst(t.last.name || t.last.from) + " : " : ""}${t.last.kind === "idea" ? "💡 " + t.last.idea.title : t.last.kind === "act" ? "📅 " + (t.last.text || "Projet") : t.last.kind === "place" ? "📍 " + t.last.place.name : t.last.kind === "dates" ? "📅 Dates proposées · vote !" : t.last.kind === "poll" ? "📊 " + t.last.poll.q : t.last.kind === "voice" ? "🎤 Note vocale" : t.last.kind === "gift" ? "🎁 Cadeau : " + ensMoney(t.last.gift.amount, t.last.gift.cur) : t.last.kind === "bill" ? "🧾 Note partagée" : t.last.del ? "Message supprimé" : t.last.text || ""}`;
// Discussions archivées ou supprimées (pour moi seulement, gardé dans mes réglages, donc sur tous mes appareils)
// Supprimée : disparaît de la liste jusqu'au prochain message. Archivée : rangée dans « Archivées ».
const chatHid = () => (settings.chatHid = settings.chatHid && typeof settings.chatHid === "object" ? settings.chatHid : {});
let ensShowArch = false;
function ensThreadsHTML() {
  if (!(typeof socOn === "function" && socOn())) return `<div class="card"><p class="hint" style="margin:0">Connecte-toi avec Google ou Microsoft pour écrire à tes proches et décider ensemble de ce que vous financez.</p></div>`;
  const H = chatHid();
  const all = DMS.slice().sort((a, b) => b.at - a.at).filter(t => { const h = H[chatKey(t)]; return !(h && h.del && t.at <= h.at); });
  const arch = all.filter(t => (H[chatKey(t)] || {}).arch), threads = all.filter(t => !(H[chatKey(t)] || {}).arch);
  const row = (t, isArch) => {
    const act = t.act && typeof ACTS !== "undefined" ? ACTS.find(a => a.id === t.act) : null;
    const av = t.gid ? `<span class="ep-av g" style="background:${act ? "#c9a24a" : "#1f6b4b"}">${esc(act ? act.emoji || "📅" : "👥")}</span>`
      : `<span class="ep-av" data-avtag="${esc(t.tag)}" style="background:${favColor("@" + t.tag)}">${esc(favFirst(chatTitle(t)).charAt(0).toUpperCase())}</span>`;
    const other = t.unread && !t.last.mine && t.last.from !== "sys";
    const q = other ? `<span class="ep-q">${t.last.kind === "dates" ? `<i data-open="1">📅 Voter</i>` : t.last.kind === "poll" ? `<i data-open="1">📊 Répondre</i>` : t.last.kind === "place" ? `<i class="p" data-qr="👍 Ça me va !">👍 Ça me va</i><i data-open="1">Répondre</i>` : `<i class="p" data-qr="👍 Partant !">👍 Partant</i><i data-open="1">Répondre</i>`}</span>` : "";
    const k = esc(chatKey(t));
    return `<div class="ep-sw"><div class="ep-acts"><button type="button" class="ep-a-arch" data-carch="${k}">${isArch ? "📤<span>Sortir</span>" : "📦<span>Archiver</span>"}</button><button type="button" class="ep-a-del" data-cdel="${k}">🗑<span>Supprimer</span></button></div>
      <div class="ep-th${t.unread ? " unread" : ""}" role="button" tabindex="0" ${t.gid ? `data-gc="${esc(t.gid)}"` : `data-dm="${esc(t.tag)}"`}>${av}
      <span class="ep-tx"><b><span>${esc(chatTitle(t))}</span><small>${esc(agoText(t.at))}</small></b><small>${esc(ensSnip(t))}</small>${act && act.status === "open" ? ensMiniHTML(act) : q}</span>
      ${t.unread ? `<i class="ep-badge">${t.unread}</i>` : ""}</div></div>`;
  };
  const nArchUnread = arch.reduce((a, t) => a + (t.unread || 0), 0);
  return `<button type="button" class="ep-write" id="dmNew"><span>✏️ Écrire à un proche, proposer une sortie…</span><b aria-hidden="true">➤</b></button>
    <div class="ep-starters"><button type="button" data-start="place">📍 Un lieu</button><button type="button" data-start="dates">📅 Une date</button><button type="button" data-start="projet">🎁 Un projet</button><button type="button" data-start="cagnotte">🐷 Une cagnotte</button><button type="button" data-start="group">👥 Un groupe</button><button type="button" data-start="invite">🔗 Inviter</button></div>`
    + ensMoneyRunHTML()
    + (threads.length ? `<div class="ep-cap"><span>Récentes</span><small>← glisse pour archiver ou supprimer</small></div><div class="ep-list">${threads.map(t => row(t, false)).join("")}</div>`
      : `<div class="card" style="margin-top:12px"><p class="hint" style="margin:0">Écris à un proche, propose un lieu ou une date : vous décidez ensemble, et vous financez à plusieurs si besoin.</p></div>`)
    + (arch.length ? `<button type="button" class="ep-archbtn" id="epArch">📦 Archivées (${arch.length})${nArchUnread ? ` <i class="ep-badge">${nArchUnread}</i>` : ""}<i>${ensShowArch ? "▴" : "▾"}</i></button>${ensShowArch ? `<div class="ep-list">${arch.map(t => row(t, true)).join("")}</div>` : ""}` : "");
}
// Supprimer une discussion : on confirme, et s'il y a un engagement en cours (sortie prévue, lieu choisi,
// projet, argent entre vous…), on prévient et on propose plutôt d'archiver.
async function ensDelAsk(k) {
  const t = DMS.find(x => chatKey(x) === k); if (!t) return;
  const ref = t.gid ? { gid: t.gid } : { tag: t.tag }, name = chatTitle(t), warn = [];
  let msgs = []; try { const j = await socApi(chatPath(ref)); msgs = (t.gid ? j.gc.msgs : j.msgs) || []; if (t.gid && j.gc.offer) warn.push("🎁 Un bon plan est organisé dans cette discussion"); if (t.gid && (j.gc.rsvp || {})[SOC.tag] === "yes") warn.push("✋ Tu as dit « J'y vais »"); } catch (e) {}
  const today = todayISO();
  for (const m of msgs) {
    if (m.kind === "dates" && m.chosen >= 0 && m.dates && String(m.dates.opts[m.chosen]).slice(0, 10) >= today) warn.push(`📅 Une sortie est prévue : ${m.dates.title || "date choisie"}, ${ddFmt(m.dates.opts[m.chosen])}`);
    if (m.kind === "place" && m.place && Object.keys(m.votes || {}).length && Date.now() - (m.at || 0) < 30 * 864e5) warn.push(`📍 Un lieu est choisi : ${m.place.name}`);
    if (m.kind === "idea" && m.act) warn.push("💡 Un projet à financer est lancé depuis cette discussion");
  }
  const act = t.act && typeof ACTS !== "undefined" ? ACTS.find(x => x.id === t.act && x.status === "open") : null;
  if (act) warn.push(`${act.emoji || "📅"} Le projet « ${act.title} » est en cours`);
  if (!t.gid && typeof prochesList === "function") { const p = prochesList().find(x => x.tag === t.tag), net = p ? Math.round((p.owe - p.due) * 100) / 100 : 0; if (Math.abs(net) > 0.004) warn.push(net > 0 ? `💶 ${favFirst(name)} te doit encore ${eur(net)}` : `💶 Tu dois encore ${eur(-net)} à ${favFirst(name)}`); }
  const uniq = [...new Set(warn)].slice(0, 5);
  const f = openForm(`<div class="f2"><h3>Supprimer la discussion avec ${esc(name)} ?</h3>
    ${uniq.length ? `<div class="ep-warn"><b>⚠️ Il y a un engagement en cours</b><ul>${uniq.map(w => `<li>${esc(w)}</li>`).join("")}</ul><p>En l'archivant, tu la gardes de côté sans rien perdre.</p></div>` : ""}
    <p class="hint" style="margin:${uniq.length ? "10px" : "0"} 0 0">Elle disparaît de ta liste seulement : ${t.gid ? "les autres membres la gardent" : `${esc(favFirst(name))} garde la sienne`}. Elle reviendra si quelqu'un écrit de nouveau.</p>
    <div class="ep-delbtns"><button type="button" class="btn ${uniq.length ? "primary" : ""}" id="edArch">📦 ${uniq.length ? "Archiver plutôt" : "Archiver"}</button><button type="button" class="btn danger" id="edDel">🗑 Supprimer</button></div></div>`, () => true);
  f.querySelector("button[type=submit]").hidden = true;
  f.querySelector("#edArch").onclick = () => { chatHid()[k] = { arch: true, at: Date.now() }; saveSettings(); closeForm(); toast("Discussion archivée 📦"); render(); };
  f.querySelector("#edDel").onclick = () => { chatHid()[k] = { del: true, at: t.at }; saveSettings(); closeForm(); toast("Discussion supprimée de ta liste"); render(); };
}
// Glisser une discussion vers la gauche : Archiver / Supprimer
function ensSwipe(root) {
  root.querySelectorAll(".ep-sw").forEach(sw => {
    const th = sw.querySelector(".ep-th"); let x0 = null, y0 = 0, dx = 0, open = false, drag = false;
    const W = 156, set = (v, anim) => { th.style.transition = anim ? "transform .2s ease" : "none"; th.style.transform = v ? `translateX(${v}px)` : ""; };
    const close = () => { open = false; set(0, true); sw.classList.remove("open"); };
    sw.ensClose = close;
    th.addEventListener("pointerdown", e => { if (e.pointerType === "mouse" && e.button !== 0) return; x0 = e.clientX; y0 = e.clientY; dx = 0; drag = false; });
    th.addEventListener("pointermove", e => {
      if (x0 == null) return; const mx = e.clientX - x0, my = e.clientY - y0;
      if (!drag) { if (Math.abs(mx) > 8 && Math.abs(mx) > Math.abs(my)) { drag = true; try { th.setPointerCapture(e.pointerId); } catch (er) {} root.querySelectorAll(".ep-sw.open").forEach(o => o !== sw && o.ensClose && o.ensClose()); } else if (Math.abs(my) > 8) { x0 = null; return; } else return; }
      dx = Math.max(-W - 30, Math.min(0, mx + (open ? -W : 0))); set(dx, false);
    });
    const end = () => { if (x0 == null) return; x0 = null; if (!drag) return; th.dataset.swiped = "1"; setTimeout(() => { delete th.dataset.swiped; }, 50);
      if (dx < -W / 2.4) { open = true; set(-W, true); sw.classList.add("open"); } else close(); };
    th.addEventListener("pointerup", end); th.addEventListener("pointercancel", end);
    th.addEventListener("click", e => { if (th.dataset.swiped || open) { e.stopImmediatePropagation(); e.preventDefault(); if (open && !th.dataset.swiped) close(); } }, true);
  });
  root.querySelectorAll("[data-carch]").forEach(b => b.onclick = () => {
    const H = chatHid(), k = b.dataset.carch, was = (H[k] || {}).arch;
    if (was) delete H[k]; else H[k] = { arch: true, at: Date.now() };
    saveSettings(); toast(was ? "Discussion sortie des archives" : "Discussion archivée 📦"); render();
  });
  root.querySelectorAll("[data-cdel]").forEach(b => b.onclick = () => ensDelAsk(b.dataset.cdel));
  const ab = root.querySelector("#epArch"); if (ab) ab.onclick = () => { ensShowArch = !ensShowArch; render(); };
}
// Une carte de projet : montant, progression, qui a payé, ta part, et le dernier message de sa discussion
function ensActCard(a) {
  const me = a.members.find(m => m.id === a.me), miss = Math.max(0, Math.round((a.budget - a.got) * 100) / 100), n = a.members.length;
  const right = a.invited ? `<span class="act-chip warn">Invitation</span>`
    : a.owner ? (a.members.some(m => m.st === "sent") ? `<span class="act-chip warn">À confirmer</span>` : `<span class="act-chip">Tu organises</span>`)
    : me && me.st === "ok" ? `<span class="act-chip ok">Ta part payée ✓</span>` : me && me.st === "sent" ? `<span class="act-chip">Versée, à confirmer</span>`
    : me ? `<span class="btn primary act-pay" data-actpay="${esc(a.id)}">Verser ${esc(ensMoney(me.share, a.cur))}</span>` : "";
  const days = a.when ? Math.round((new Date(a.when) - new Date(todayISO())) / 864e5) : null;
  const when = days == null ? "" : days < 0 ? frDate(a.when) : days === 0 ? "aujourd'hui" : days === 1 ? "demain" : days < 15 ? `dans ${days} j` : frDate(a.when).slice(0, 5);
  const last = (a.msgs || []).filter(m => m.from !== "sys" && (m.text || m.kind)).pop();
  const lastTxt = last ? `${last.mine || last.from === SOC.tag ? "Toi" : favFirst(last.name || last.from)} : ${last.kind === "place" && last.place ? "📍 " + last.place.name : last.kind === "dates" ? "📅 Dates proposées" : last.kind === "poll" && last.poll ? "📊 " + last.poll.q : last.kind === "voice" ? "🎤 Note vocale" : last.kind === "gift" && last.gift ? "🎁 Cadeau" : last.kind === "bill" ? "🧾 Note partagée" : last.text || ""}` : "";
  const avs = a.members.slice(0, 6).map(m => `<span class="${m.st === "ok" ? "ok" : ""}" style="background:${favColor("@" + (m.tag || m.name))}" title="${esc(m.name || m.tag)}">${esc(favFirst(m.name || m.tag || "?").charAt(0).toUpperCase())}</span>`).join("");
  return `<div class="card act-card ep-pj" data-act="${esc(a.id)}" role="button" tabindex="0"><div class="act-top"><span class="act-emo">${esc(a.emoji || "📅")}</span><span class="act-tt"><b>${esc(a.title)}</b><small>On cotise ${esc(ensMoney(a.budget, a.cur))} à ${n}${a.place ? " · " + esc(a.place) : ""}</small></span>${when ? `<span class="ep-when">${esc(when)}</span>` : ""}</div>
    <div class="act-bar"><i style="width:${Math.min(100, Math.round(a.got / a.budget * 100))}%"></i></div>
    <div class="ep-meta"><span><b class="num">${esc(ensMoney(a.got, a.cur))}</b> sur ${esc(ensMoney(a.budget, a.cur))}</span><span>${miss > 0 ? `il manque <b class="num">${esc(ensMoney(miss, a.cur))}</b>` : "tout est réuni 🎉"}</span></div>
    <div class="ep-foot"><span class="ep-avs">${avs}</span>${right}</div>
    ${lastTxt ? `<div class="ep-last">💬 <span>${esc(lastTxt)}</span><i>›</i></div>` : ""}</div>`;
}
// ---------- L'argent en cours, au même endroit que les discussions ----------
// Projets (on cotise pour une sortie, un cadeau…), cagnottes et tontines, paiements à plusieurs : une rangée de cartes à faire défiler.
function ensMiniHTML(a) {
  const me = a.members.find(m => m.id === a.me), pct = a.budget ? Math.min(100, Math.round(a.got / a.budget * 100)) : 0;
  const pay = me && !a.owner && me.st !== "ok" && me.st !== "sent" ? `<span class="ep-mpay" data-actpay="${esc(a.id)}">Verser ${esc(ensMoney(me.share, a.cur))}</span>` : "";
  return `<span class="ep-mini"><span class="ep-mbar"><i style="width:${pct}%"></i></span><em>${a.got >= a.budget ? esc(ensMoney(a.got, a.cur)) + " réunis 🎉" : pay ? pct + " %" : `${esc(ensMoney(a.got, a.cur))} / ${esc(ensMoney(a.budget, a.cur))}`}</em>${pay}</span>`;
}
function ensMoneyItems() {
  const out = [], t = s => s;
  for (const a of (typeof ACTS !== "undefined" ? ACTS : []).filter(a => a.status === "open")) {
    const me = a.members.find(m => m.id === a.me), pct = a.budget ? Math.min(100, a.got / a.budget * 100) : 0;
    const right = a.invited ? `<span class="mr-chip warn">Invitation</span>` : a.owner ? `<span class="mr-chip">${a.members.some(m => m.st === "sent") ? "À confirmer" : "Tu organises"}</span>`
      : me && me.st === "ok" ? `<span class="mr-chip ok">Payé ✓</span>` : me && me.st === "sent" ? `<span class="mr-chip">Versé, à confirmer</span>` : me ? `<span class="btn primary mr-btn" data-actpay="${esc(a.id)}">Verser</span>` : "";
    out.push({ at: a.when || "9", html: `<div class="mr-c" data-act="${esc(a.id)}" role="button" tabindex="0"><span class="mr-k">Projet${a.when ? " · " + esc(frDate(a.when).slice(0, 5)) : ""}</span>
      <div class="mr-t"><span class="mr-e">${esc(a.emoji || "📅")}</span><span><b>${esc(a.title)}</b><small>${esc(ensMoney(a.got, a.cur))} sur ${esc(ensMoney(a.budget, a.cur))} · ${a.members.length} personnes</small></span></div>
      <div class="ep-mbar"><i style="width:${pct.toFixed(0)}%"></i></div><div class="mr-f"><span>${me && !a.owner ? `Ta part : <b>${esc(ensMoney(me.share, a.cur))}</b>` : a.got >= a.budget ? "Tout est réuni 🎉" : `Il manque ${esc(ensMoney(Math.max(0, a.budget - a.got), a.cur))}`}</span>${right}</div></div>` });
  }
  for (const d of (typeof DEALS !== "undefined" ? DEALS : []).filter(d => d.kind !== "achat" && d.status === "open")) {
    const st = d.stats || {}, n = (d.order || []).length, inv = d.you && d.you.pid && (d.parts[d.you.pid] || {}).inv;
    const pct = d.ton ? (st.need ? Math.min(100, st.paid / st.need * 100) : 0) : d.target ? Math.min(100, (st.sum || 0) / d.target * 100) : 0;
    const k = d.ton ? `Cagnotte${d.started ? ` · tour ${Math.max(1, (st.round || 0) + 1)}/${n}` : ""}` : "Cagnotte";
    const sub = d.ton ? (st.need ? `${st.paid || 0} sur ${st.need} ont payé` : `${n} membres`) : `${ensMoney(st.sum || 0, d.cur)}${d.target ? " sur " + ensMoney(d.target, d.cur) : ""} réunis`;
    out.push({ at: "5", html: `<div class="mr-c" data-deal="${esc(d.id)}" role="button" tabindex="0"><span class="mr-k">${esc(k)}</span>
      <div class="mr-t"><span class="mr-e">🐷</span><span><b>${esc(d.title)}</b><small>${esc(sub)}</small></span></div>
      <div class="ep-mbar"><i style="width:${pct.toFixed(0)}%"></i></div><div class="mr-f"><span>${d.cotis || d.amount ? `Cotisation : <b>${esc(ensMoney(d.cotis || d.amount, d.cur))}</b>` : ""}</span>${inv ? `<span class="mr-chip warn">Invitation</span>` : `<span class="mr-chip">Ouvrir ›</span>`}</div></div>` });
  }
  for (const pj of (typeof PROJECTS !== "undefined" ? PROJECTS : []).filter(p => p.role === "owner")) {   // ce qu'on me doit est listé juste en dessous
    const st = pjStats(pj); if (st.due + st.sent < 0.005) continue;
    const pct = st.total ? Math.min(100, st.ok / st.total * 100) : 0;
    out.push({ at: "7", html: `<div class="mr-c" data-pj="${esc(pj.id)}" role="button" tabindex="0"><span class="mr-k">${pj.role === "owner" ? "Paiements à faire" : "On te doit"}</span>
      <div class="mr-t"><span class="mr-e">💸</span><span><b>${esc(pj.title)}</b><small>Total ${esc(ensMoney(st.total, pj.cur))} · ${st.n} personne${st.n > 1 ? "s" : ""}</small></span></div>
      <div class="ep-mbar"><i style="width:${pct.toFixed(0)}%"></i></div><div class="mr-f"><span>${esc(ensMoney(st.ok, pj.cur))} réglés</span><span class="mr-chip">Ouvrir ›</span></div></div>` });
  }
  return out.sort((a, b) => a.at.localeCompare(b.at));
}
function ensDoneCount() { return (typeof ACTS !== "undefined" ? ACTS.filter(a => a.status !== "open").length : 0) + (typeof DEALS !== "undefined" ? DEALS.filter(d => d.kind !== "achat" && d.status !== "open").length : 0); }
function ensMoneyRunHTML() {
  const owed = typeof projHubHTML === "function" && typeof PROJECTS !== "undefined" && PROJECTS.some(p => p.role === "payee") ? projHubHTML(true) : "";
  return ensMoneyRunHTML0() + owed;
}
function ensMoneyRunHTML0() {
  const L = ensMoneyItems(), done = ensDoneCount();
  if (!L.length) return done ? `<button type="button" class="linkbtn ep-done-l" id="epDone">Projets et cagnottes terminés (${done}) ›</button>` : "";
  return `<div class="ep-cap"><span>Argent en cours · ${L.length}</span>${done ? `<button type="button" class="linkbtn" id="epDone">Terminés (${done})</button>` : L.length > 1 ? "<small>glisse →</small>" : ""}</div>
    <div class="mr-run${L.length === 1 ? " one" : ""}">${L.map(x => x.html).join("")}</div>`;
}
function ensDoneOpen() {
  const acts = (typeof ACTS !== "undefined" ? ACTS : []).filter(a => a.status !== "open"), ds = (typeof DEALS !== "undefined" ? DEALS : []).filter(d => d.kind !== "achat" && d.status !== "open");
  const f = openForm(`<div class="f2 ep-donesheet"><h3>Terminés</h3>${acts.map(a => `<div class="card act-card ep-pj ep-done" data-act="${esc(a.id)}" role="button" tabindex="0"><div class="act-top"><span class="act-emo">${esc(a.emoji || "📅")}</span><span class="act-tt"><b>${esc(a.title)}</b><small>${esc(ensMoney(a.got, a.cur))} réunis · ${a.members.length} personnes</small></span></div></div>`).join("")}
    ${ds.length ? `<div class="hub-deals">${ds.map(d => DEALUI.card(d, dealCtxBase())).join("")}</div>` : ""}</div>`, () => true);
  f.querySelector("button[type=submit]").hidden = true; f.querySelector("#f2Cancel").textContent = "Fermer";
  f.querySelectorAll("[data-act]").forEach(b => b.onclick = () => { closeForm(); actOpen(b.dataset.act); });
  f.querySelectorAll("[data-deal]").forEach(b => b.onclick = () => { closeForm(); showDeal(b.dataset.deal); });
}
const ACT_TPL = [["🎁", "Cadeau", { emoji: "🎁", title: "Cadeau pour " }], ["✈️", "Voyage", { emoji: "✈️", title: "Week-end à " }], ["🍽️", "Sortie", { emoji: "🍽️", title: "Resto " }], ["🐷", "Cagnotte", null]];
function ensActsHTML() {
  if (!(typeof socOn === "function" && socOn())) return "";
  const open = ACTS.filter(a => a.status === "open").sort((a, b) => b.invited - a.invited || (a.when || "9").localeCompare(b.when || "9"));
  const done = ACTS.filter(a => a.status !== "open").slice(0, 3);
  return `<div class="ep-cap"><span>Lancer un projet</span></div><div class="ep-tpl">${ACT_TPL.map(([e, l], i) => `<button type="button" data-tpl="${i}"><span>${e}</span>${l}</button>`).join("")}</div>`
    + (open.length ? `<div class="ep-cap"><span>En cours · ${open.length}</span></div>${open.map(ensActCard).join("")}` : `<p class="hint ep-empty">Une sortie, un week-end, un cadeau ? Fixez un budget, chacun verse sa part à l'organisateur, de banque à banque, et vous en discutez dans le projet.</p>`)
    + (done.length ? `<div class="ep-cap"><span>Terminés</span></div>${done.map(a => `<div class="card act-card ep-pj ep-done" data-act="${esc(a.id)}" role="button" tabindex="0"><div class="act-top"><span class="act-emo">${esc(a.emoji || "📅")}</span><span class="act-tt"><b>${esc(a.title)}</b><small>${esc(ensMoney(a.budget, a.cur))} · terminé</small></span><span class="ep-when">✓</span></div></div>`).join("")}` : "");
}
function ensHTML() { return ensThreadsHTML() + ensActsHTML(); }
function ensBind(root) {
  root.querySelectorAll("[data-dm]").forEach(b => b.onclick = e => { const q = e.target.closest("[data-qr]"); if (q) return ensQuick({ tag: b.dataset.dm }, q.dataset.qr, e); dmOpen(b.dataset.dm); });
  root.querySelectorAll("[data-gc]").forEach(b => b.onclick = e => { const q = e.target.closest("[data-qr]"); if (q) return ensQuick({ gid: b.dataset.gc }, q.dataset.qr, e); gcOpen(b.dataset.gc); });
  root.querySelectorAll("[data-act]").forEach(b => b.onclick = e => { if (e.target.closest("[data-actpay]")) return; actOpen(b.dataset.act); });
  root.querySelectorAll("[data-actpay]").forEach(b => b.onclick = async e => { e.stopPropagation(); const a = ACTS.find(x => x.id === b.dataset.actpay); if (a) actPay(a); });
  ["#actNew", "#actNew2"].forEach(s => { const b = root.querySelector(s); if (b) b.onclick = () => actNew(); });
  root.querySelectorAll("[data-tpl]").forEach(b => b.onclick = () => { const t = ACT_TPL[+b.dataset.tpl]; if (!t[2]) return editDeal(null, "cagnotte"); actNew({ ...t[2] }); });
  const dn = root.querySelector("#dmNew"); if (dn) dn.onclick = () => chatNew();
  root.querySelectorAll(".mr-c[data-deal]").forEach(b => b.onclick = () => showDeal(b.dataset.deal));
  root.querySelectorAll(".mr-c[data-pj]").forEach(b => b.onclick = () => showProject(b.dataset.pj));
  { const d = root.querySelector("#epDone"); if (d) d.onclick = () => ensDoneOpen(); }
  root.querySelectorAll("[data-start]").forEach(b => b.onclick = () => ensStart(b.dataset.start));
  ensSwipe(root);
}
// Réponse en un toucher depuis la liste (« 👍 Partant ! »)
async function ensQuick(ref, text, e) {
  e.stopPropagation();
  try { await socApi(chatPath(ref), { method: "POST", body: JSON.stringify({ name: ensName(), text }) }); toast("Envoyé ✓"); ensRefresh(); } catch (err) { toast(err.message); }
}
// Raccourcis : choisir avec qui, puis la conversation s'ouvre directement sur le lieu, les dates ou l'invitation
function ensStart(kind) {
  if (kind === "cagnotte") return editDeal(null, "cagnotte");
  if (kind === "projet") {
    const f = openForm(`<div class="f2"><h3>🎁 Un projet à financer ensemble</h3><p class="hint" style="margin:0 0 10px">Fixez un budget, chacun verse sa part à l'organisateur, de banque à banque, et vous en discutez au même endroit.</p>
      <div class="ep-tpl">${ACT_TPL.filter(x => x[2]).map(([e, l], i) => `<button type="button" data-tpl2="${i}"><span>${e}</span>${l}</button>`).join("")}<button type="button" data-tpl2="x"><span>✨</span>Autre</button></div></div>`, () => true);
    f.querySelector("button[type=submit]").hidden = true;
    f.querySelectorAll("[data-tpl2]").forEach(b => b.onclick = () => { closeForm(); const t = b.dataset.tpl2 === "x" ? {} : { ...ACT_TPL.filter(x => x[2])[+b.dataset.tpl2][2] }; setTimeout(() => actNew(t), 200); });
    return;
  }
  if (kind === "invite") {
    (async () => { try { const r = await socApi("/gc", { method: "POST", body: JSON.stringify({ name: ensName(), tags: [], solo: true, title: "Sortie" }) }); chatOpen.intent = "invite"; ensRefresh(); gcOpen(r.gc.id); } catch (e) { toast(e.message); } })();
    return;
  }
  chatOpen.intent = kind === "group" ? null : kind;
  chatNew(kind === "group");
}
// Nouvelle discussion : choisir un ou plusieurs proches
function chatNew(group) {
  const pick = new Set(), people = prochesTagged().slice(0, 16);
  const f = openForm(`<div class="f2"><h3>${group ? "Discussion de groupe : avec qui ?" : chatOpen.intent === "place" ? "📍 Proposer un lieu à…" : chatOpen.intent === "dates" ? "📅 Trouver une date avec…" : "Nouvelle discussion"}</h3>${people.length ? `<div class="chips" id="cnPeople">${people.map(p => `<button type="button" class="chip" data-tag="${esc(p.tag)}" aria-pressed="false">${esc(p.name || "@" + p.tag)}</button>`).join("")}</div>` : ""}
    <input class="field" id="cnFind" placeholder="Chercher un @tag…" autocapitalize="off" spellcheck="false" autocomplete="off" style="margin-top:8px"><div id="cnRes"></div>
    <p class="hint" style="margin:8px 0 0">Une personne : conversation à deux. Plusieurs : discussion de groupe. Pour ceux qui n'ont pas l'appli, tu pourras envoyer un lien d'invitation.</p></div>`, () => {
    if (!pick.size) { toast("Choisis au moins une personne"); return false; }
    const tags = [...pick];
    if (tags.length === 1) { setTimeout(() => dmOpen(tags[0]), 250); return; }
    (async () => { try { const r = await socApi("/gc", { method: "POST", body: JSON.stringify({ name: ensName(), tags }) }); ensRefresh(); setTimeout(() => gcOpen(r.gc.id), 250); } catch (e) { toast(e.message); } })();
  });
  f.querySelector("button[type=submit]").textContent = "Écrire";
  f.querySelector("#f2Cancel").addEventListener("click", () => { chatOpen.intent = null; });
  const tog = b => { const t = b.dataset.tag; pick.has(t) ? pick.delete(t) : pick.add(t); b.setAttribute("aria-pressed", pick.has(t)); };
  f.querySelectorAll("#cnPeople [data-tag]").forEach(b => b.onclick = () => tog(b));
  tagPicker(f.querySelector("#cnFind"), f.querySelector("#cnRes"), (tag, nm) => {
    let b = f.querySelector(`#cnPeople [data-tag="${tag}"]`);
    if (!b) { let c = f.querySelector("#cnPeople"); if (!c) { c = document.createElement("div"); c.className = "chips"; c.id = "cnPeople"; f.querySelector("#cnFind").before(c); } c.insertAdjacentHTML("beforeend", `<button type="button" class="chip" data-tag="${esc(tag)}" aria-pressed="false">${esc(nm || "@" + tag)}</button>`); b = c.lastElementChild; b.onclick = () => tog(b); }
    if (!pick.has(tag)) tog(b); f.querySelector("#cnFind").value = "";
  });
}
// Icône 💬 en haut : la messagerie, avec le nombre de non-lus
function chatBtnSync() {
  const b = document.getElementById("chatBtn"), d = document.getElementById("chatDot"); if (!b) return;
  b.hidden = !(typeof socOn === "function" && socOn());
  const n = DMS.reduce((a, t) => a + (t.unread || 0), 0); if (d) { d.hidden = !n; d.textContent = n > 9 ? "9+" : n || ""; }
  b.onclick = () => { epSub = "discussions"; try { localStorage.setItem("bourselle-ep", "discussions"); } catch (e) {} if (typeof openGroup !== "undefined") openGroup = null; switchTab("partage"); };
}
// ---------- Messagerie (à deux, ou à plusieurs) ----------
// ref = { tag } pour une conversation à deux, { gid } pour une discussion à plusieurs
const chatKey = t => t.gid ? "g:" + t.gid : t.tag;
const chatPath = ref => ref.gid ? "/gc/" + ref.gid : "/dm/" + encodeURIComponent(ref.tag);
const chatTitle = t => t.gid ? (t.title || t.members.map(m => favFirst(m.name || m.tag)).join(", ")) : (t.name || "@" + t.tag);
const chatNorm = (ref, j) => ref.gid ? { msgs: j.gc.msgs, title: j.gc.title, members: j.gc.members, guests: j.gc.guests || [], rsvp: j.gc.rsvp || {}, offer: j.gc.offer || "", readBy: Number(j.gc.readOthers) || 0 } : { msgs: j.msgs, peer: j.peer, readBy: Number(j.readByPeer) || 0 };
const dmOpen = (tag, nameHint) => chatOpen({ tag, nameHint });
const gcOpen = gid => chatOpen({ gid });
async function chatOpen(ref) {
  if (!(typeof socOn === "function" && socOn())) { toast("Connecte-toi avec Google ou Microsoft pour écrire à tes proches"); return; }
  let d; try { d = chatNorm(ref, await socApi(chatPath(ref))); } catch (e) { toast(e.message); return; }
  const th = DMS.find(t => chatKey(t) === chatKey(ref)); if (th) th.unread = 0;
  chatSeenNow(ref);
  const group = !!ref.gid, others = group ? d.members.filter(m => !m.me) : [];
  const name = group ? (d.title || others.map(m => favFirst(m.name || m.tag)).join(", ")) : d.peer.name || ref.nameHint || "@" + ref.tag;
  const av = group ? `<span class="fav-av grp">👥</span>` : `<span class="fav-av" data-avtag="${esc(ref.tag)}" data-avwave="1" style="background:${favColor("@" + ref.tag)}">${esc(favFirst(name).charAt(0))}</span>`;
  const f = openForm(`<div class="f2 dm-sheet" data-chat="${esc(chatKey(ref))}"><div class="dm-head"><button type="button" class="dm-back" id="dmBack" aria-label="Retour">‹</button>${av}<div class="dm-hd"><h3 style="margin:0">${esc(name)}</h3><small class="hint">${group ? `${d.members.length} personnes` : "@" + esc(ref.tag)}</small></div>
      <button type="button" class="btn dm-add" id="dmAdd" title="Ajouter des personnes">👥 +</button></div>
    <div class="dm-bar">${group ? `<button type="button" class="btn" id="dmInvite">🔗 Inviter (WhatsApp, SMS)</button>` : `<button type="button" class="btn" id="dmAsk">🙋 Demander de l'argent</button><button type="button" class="btn" id="dmRepay">💸 Rembourser</button><button type="button" class="btn dm-ic" id="dmInvite" aria-label="Inviter par WhatsApp ou SMS">🔗</button>`}${group ? `<button type="button" class="btn${(d.rsvp || {})[SOC.tag] === "yes" ? " primary" : ""}" id="dmGo">${(d.rsvp || {})[SOC.tag] === "yes" ? "✓ J'y vais" : "J'y vais ?"}<small>${Object.values(d.rsvp || {}).filter(v => v === "yes").length || ""}</small></button>` : ""}</div>
    ${group && d.guests && d.guests.length ? `<p class="hint dm-guests">Sans l'appli : ${d.guests.map(x => esc(x.name)).join(", ")}</p>` : ""}
    <div class="dm-box" id="dmBox"></div>
    <div class="dm-tools"><button type="button" class="btn" id="dmPlace">📍 Lieu</button><button type="button" class="btn" id="dmDates">📅 Dates</button><button type="button" class="btn" id="dmPoll">📊 Sondage</button><button type="button" class="btn" id="dmBill">🧾 Note</button><button type="button" class="btn" id="dmIdea">💡 Financer</button></div>
    <div class="dm-in"><textarea class="field" id="dmText" rows="1" maxlength="1000" placeholder="Écris un message…"></textarea><button type="button" class="btn dm-mic" id="dmMic" aria-label="Note vocale">🎤</button><button type="button" class="btn primary" id="dmSend" aria-label="Envoyer">➤</button></div>
    ${group ? `<button type="button" class="linkbtn" id="dmLeave" style="margin-top:10px;color:var(--bad)">Quitter la discussion</button>` : ""}</div>`, () => true);
  f.querySelector("button[type=submit]").hidden = true; f.querySelector("#f2Cancel").textContent = "Fermer";
  let last = "";
  const ctx = { ref, group, d, name };
  const draw = () => {
    const box = f.querySelector("#dmBox"); if (!box) return;
    const sig = JSON.stringify(ctx.d.msgs); if (sig === last) return; last = sig;
    const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
    box.innerHTML = ctx.d.msgs.some(m => m.from !== "sys") ? ctx.d.msgs.map(m => chatMsgHTML(m, ctx)).join("") : (ctx.d.msgs.map(m => chatMsgHTML(m, ctx)).join("") + `<p class="hint" style="text-align:center;margin:30px 0">${group ? "Dites-vous bonjour 👋" : `Dis bonjour à ${esc(favFirst(name))} 👋`}<br>Vous pouvez aussi décider ici de financer quelque chose ensemble.</p>`);
    chatMsgBind(box, ctx, upd);
    if (atBottom || !draw.once) { box.scrollTop = box.scrollHeight; draw.once = true; }
  };
  const upd = j => { ctx.d = chatNorm(ref, j); draw(); };
  // Un message arrive (notification reçue appli ouverte) : on recharge tout de suite, sans attendre le prochain passage
  chatLive = { key: chatKey(ref), now: async () => { try { upd(await socApi(chatPath(ref))); chatSeenNow(ref); } catch (e) {} } };
  const post = async body => upd(await socApi(chatPath(ref), { method: "POST", body: JSON.stringify({ name: ensName(), ...body }) }));
  ctx.post = post; ctx.raw = body => socApi(chatPath(ref), { method: "POST", body: JSON.stringify({ name: ensName(), ...body }) });
  draw();
  const send = async () => {
    const ta = f.querySelector("#dmText"), text = ta.value.trim(); if (!text) return;
    if (ctx.editing) { const mid = ctx.editing; try { await post({ action: "edit", mid, text }); chatEditStop(f, ctx); } catch (e) { toast(e.message); if (e.status === 409) chatEditStop(f, ctx); } return; }
    ta.value = ""; ta.style.height = ""; const replyTo = ctx.replyTo || undefined; chatReplyStop(f, ctx);
    try { await post({ text, replyTo }); chatSeenNow(ref); const b = f.querySelector("#dmBox"); b.scrollTop = b.scrollHeight; } catch (e) { ta.value = text; toast(e.message); }
  };
  f.querySelector("#dmSend").onclick = send;
  if (typeof vnMicInit === "function") vnMicInit(f, post, ctx);
  chatHold(f, ctx);
  if (!group && typeof bdayDance === "function") setTimeout(() => bdayDance(ref.tag, name, f, ctx), 450);
  const ta = f.querySelector("#dmText");
  ta.addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey && !/Mobi/.test(navigator.userAgent)) { e.preventDefault(); send(); } });
  ta.addEventListener("input", () => { ta.style.height = ""; ta.style.height = Math.min(120, ta.scrollHeight) + "px"; });
  f.querySelector("#dmIdea").onclick = () => chatIdea(f, post);
  f.querySelector("#dmPlace").onclick = () => placeSearch(pl => post({ place: pl }).catch(e => toast(e.message)));
  f.querySelector("#dmDates").onclick = () => datesForm(f, post);
  f.querySelector("#dmInvite").onclick = () => chatInvite(ctx);
  f.querySelector("#dmPoll").onclick = () => pollForm(f, post);
  f.querySelector("#dmBill").onclick = () => billForm(f, ctx);
  { const ask = f.querySelector("#dmAsk"), rp = f.querySelector("#dmRepay"), pr = () => (typeof prochesList === "function" ? prochesList() : []).find(x => x.tag === ref.tag);
    if (ask) ask.onclick = () => { closeForm(); setTimeout(() => editPay({ to: ref.tag }), 220); };
    if (rp) { const p = pr(), due = p && p.items.some(x => x.dir === "out"); if (due) rp.classList.add("primary");
      rp.onclick = () => { const q = pr(); if (!q || !q.items.some(x => x.dir === "out")) { toast(`Tu ne dois rien à ${favFirst(name)} 👍`); return; } closeForm(); setTimeout(() => favPayNow(q), 220); }; }
    // Toucher le nom ou l'avatar : la fiche du proche (ce qu'il y a entre vous, groupes en commun)
    const hd = f.querySelector(".dm-hd"); if (hd && !group) { hd.style.cursor = "pointer"; hd.onclick = () => { const q = pr(); if (q && typeof favOpen === "function") { closeForm(); setTimeout(() => favOpen(q.key), 220); } }; } }
  f.querySelector("#dmBack").onclick = () => closeForm();
  if (chatOpen.intent) { const it = chatOpen.intent; chatOpen.intent = null; setTimeout(() => { const b = f.querySelector({ place: "#dmPlace", dates: "#dmDates", invite: "#dmInvite" }[it]); if (b) b.click(); }, 350); }
  { const g = f.querySelector("#dmGo"); if (g) g.onclick = async () => { const yes = (ctx.d.rsvp || {})[SOC.tag] === "yes"; try { await post({ action: "rsvp", v: yes ? "no" : "yes" }); closeForm(); setTimeout(() => gcOpen(ref.gid), 200); } catch (e) { toast(e.message); } }; }
  f.querySelector("#dmAdd").onclick = () => chatAddPeople(f, ctx);
  const lv = f.querySelector("#dmLeave"); if (lv) lv.onclick = async e => { const q = e.currentTarget; if (!q.dataset.sure) { q.dataset.sure = "1"; q.textContent = "Toucher encore pour quitter la discussion"; return; } try { await socApi(chatPath(ref), { method: "POST", body: JSON.stringify({ action: "leave" }) }); DMS = DMS.filter(t => chatKey(t) !== chatKey(ref)); closeForm(); render(); toast("Tu as quitté la discussion"); } catch (err) { toast(err.message); } };
  // Les nouveaux messages arrivent pendant que la conversation est ouverte
  clearInterval(dmPoll);
  dmPoll = setInterval(async () => {
    if (!document.querySelector(`.dm-sheet[data-chat="${chatKey(ref)}"]`)) { clearInterval(dmPoll); if (chatLive && chatLive.key === chatKey(ref)) chatLive = null; ensRefresh(); return; }
    if (document.hidden) return;
    try { upd(await socApi(chatPath(ref))); } catch (e) {}
  }, 4000);
}
// Discussion ouverte ou message envoyé : le compteur de non-lus et la notification du téléphone disparaissent tout de suite
let chatLive = null;
function chatSeenNow(ref) {
  const k = chatKey(ref), th = DMS.find(t => chatKey(t) === k); if (th) th.unread = 0;
  try { chatBtnSync(); if (typeof refreshBell === "function") refreshBell(); } catch (e) {}
  document.querySelectorAll(`[data-dm="${ref.tag || "-"}"], [data-gc="${ref.gid || "-"}"]`).forEach(e => { e.classList.remove("unread"); e.querySelectorAll(".ep-badge").forEach(x => x.remove()); });
  const tag = ref.gid ? "gc-" + ref.gid : "dm-" + ref.tag;
  if ("serviceWorker" in navigator && navigator.serviceWorker.getRegistration) navigator.serviceWorker.getRegistration().then(r => r && r.getNotifications ? r.getNotifications() : []).then(ns => (ns || []).forEach(n => { if (n.tag === tag || n.tag === "seen") n.close(); })).catch(() => {});
}
// Fermer une discussion : la liste se met à jour aussitôt
{ const root = document.getElementById("sheet2Root");
  if (root && typeof MutationObserver !== "undefined") new MutationObserver(() => {
    if (!chatLive || (root.classList.contains("open") && root.querySelector(`.dm-sheet[data-chat="${chatLive.key}"]`))) return;
    clearInterval(dmPoll); chatLive = null;
    setTimeout(() => { if (!root.classList.contains("open") && typeof render === "function") render(); ensRefresh(); }, 30);
  }).observe(root, { attributes: true, attributeFilter: ["class"], childList: true, subtree: true }); }
// Ajouter des personnes : une conversation à deux devient une discussion à plusieurs (l'idée en cours suit, avec ses votes)
function chatAddPeople(f, ctx) {
  const box = f.querySelector(".dm-sheet"); if (box.querySelector(".dm-addform")) return;
  const inChat = new Set(ctx.group ? ctx.d.members.map(m => m.tag) : [ctx.ref.tag, SOC.tag]), pick = new Set();
  const people = prochesTagged().filter(p => !inChat.has(p.tag)).slice(0, 14);
  const w = document.createElement("div"); w.className = "dm-addform card";
  w.innerHTML = `<b>👥 Ajouter des personnes</b><small class="hint">${ctx.group ? "Elles verront toute la discussion." : `Une discussion à plusieurs s'ouvre avec ${esc(favFirst(ctx.name))} ; votre idée en cours suit.`}</small>
    ${people.length ? `<div class="chips" id="daPeople">${people.map(p => `<button type="button" class="chip" data-tag="${esc(p.tag)}" aria-pressed="false">${esc(p.name || "@" + p.tag)}</button>`).join("")}</div>` : ""}
    <input class="field" id="daFind" placeholder="Chercher un @tag…" autocapitalize="off" spellcheck="false" autocomplete="off"><div id="daRes"></div>
    <div class="dm-cta"><button type="button" class="btn primary" id="daGo">Ajouter</button><button type="button" class="btn" id="daNo">Annuler</button></div>`;
  box.querySelector(".dm-box").before(w);
  const tog = b => { const t = b.dataset.tag; pick.has(t) ? pick.delete(t) : pick.add(t); b.setAttribute("aria-pressed", pick.has(t)); };
  w.querySelectorAll("#daPeople [data-tag]").forEach(b => b.onclick = () => tog(b));
  tagPicker(w.querySelector("#daFind"), w.querySelector("#daRes"), (tag, nm) => {
    if (inChat.has(tag)) { toast(`@${tag} est déjà dans la discussion`); return; }
    let b = w.querySelector(`#daPeople [data-tag="${tag}"]`);
    if (!b) { let c = w.querySelector("#daPeople"); if (!c) { c = document.createElement("div"); c.className = "chips"; c.id = "daPeople"; w.querySelector("#daFind").before(c); } c.insertAdjacentHTML("beforeend", `<button type="button" class="chip" data-tag="${esc(tag)}" aria-pressed="false">${esc(nm || "@" + tag)}</button>`); b = c.lastElementChild; b.onclick = () => tog(b); }
    if (!pick.has(tag)) tog(b); w.querySelector("#daFind").value = "";
  });
  w.querySelector("#daNo").onclick = () => w.remove();
  w.querySelector("#daGo").onclick = async () => {
    if (!pick.size) { toast("Choisis au moins une personne"); return; }
    try {
      if (ctx.group) { await ctx.post({ action: "add", tags: [...pick] }); w.remove(); toast(pick.size > 1 ? `${pick.size} personnes ajoutées` : "Personne ajoutée"); return; }
      const idea = ctx.d.msgs.filter(m => m.kind === "idea").pop();
      const r = await socApi("/gc", { method: "POST", body: JSON.stringify({ name: ensName(), tags: [ctx.ref.tag, ...pick], from: ctx.ref.tag, mid: idea ? idea.id : "" }) });
      closeForm(); toast("Discussion à plusieurs créée 👥"); ensRefresh(); setTimeout(() => gcOpen(r.gc.id), 250);
    } catch (e) { toast(e.message); }
  };
  setTimeout(() => w.scrollIntoView({ block: "nearest" }), 50);
}
// Chaque message : un repère (appui long, glisser pour répondre), « modifié » sous un message corrigé, et le rappel du message auquel il répond
function chatMsgHTML(m, ctx) {
  let h = chatMsgHTML0(m, ctx);
  if (!m.del && m.from !== "sys") h = h.replace('<div class="dm-m', `<div data-id="${esc(m.id)}"${m.mine ? ` data-mid="${esc(m.id)}"` : ""} class="dm-m`);
  if (m.edited && !m.del) h = h.replace(/(<small class="dm-t">[^<]*)(<\/small><\/div>)$/, "$1 · modifié$2");
  if (m.reacts && !m.del) { const i = h.lastIndexOf('<small class="dm-t">'); if (i > 0) h = h.slice(0, i) + chatReactsHTML(m, ctx) + h.slice(i); }
  if (m.re && !m.del) h = h.replace(m.kind === "voice" ? /<div class="dm-b dm-vn"[^>]*>/ : '<div class="dm-b">', x => `${x}<button type="button" class="dm-quote" data-qto="${esc(m.re.id)}"><b>${esc(chatWho(m.re.from, ctx, m.re.name))}</b><span>${m.re.del ? "<i>Message supprimé</i>" : esc(m.re.txt || "")}</span></button>`);
  return h;
}
const CHAT_REACTS = ["👍", "❤️", "😂", "😮", "😢", "🙏"];
function chatReactsHTML(m, ctx) {
  const by = {}; Object.entries(m.reacts || {}).forEach(([tg, e]) => (by[e] = by[e] || []).push(tg));
  const mine = (m.reacts || {})[SOC.tag];
  return `<div class="dm-reacts">${CHAT_REACTS.filter(e => by[e]).map(e => `<button type="button" class="dm-rx${mine === e ? " on" : ""}" data-rx="${esc(m.id)}" data-e="${e}" title="${esc(by[e].map(t => chatWho(t, ctx)).join(", "))}">${e}${by[e].length > 1 ? `<small>${by[e].length}</small>` : ""}</button>`).join("")}</div>`;
}
async function chatReact(ctx, mid, e) { try { await ctx.post({ action: "react", mid, e }); } catch (err) { toast(err.message); } }
const chatWho = (tg, ctx, nm) => { if (tg === SOC.tag) return "Toi"; if (!ctx.group) return favFirst(ctx.name); const x = (ctx.d.members || []).find(y => y.tag === tg); return favFirst(x ? x.name || x.tag : nm || tg); };
const chatSnip = m => m.text || (m.kind === "bill" ? "🧾 Note partagée" : m.kind === "voice" ? "🎤 Note vocale" : m.kind === "poll" ? "📊 " + m.poll.q : m.kind === "place" ? "📍 " + m.place.name : m.kind === "dates" ? "📅 Dates proposées" : m.kind === "gift" ? "🎁 Cadeau" : m.kind === "idea" ? "💡 " + m.idea.title : m.kind === "offer" ? "🎁 Bon plan" : "");
// Appui long : menu (répondre ; modifier / supprimer ses messages tant que personne ne les a lus).
// Glisser un message vers la droite : y répondre.
function chatHold(f, ctx) {
  const box = f.querySelector("#dmBox"); if (!box) return;
  let tm = null, x0 = 0, y0 = 0, el = null, sw = false, dx = 0;
  const stop = () => { clearTimeout(tm); tm = null; };
  const reset = () => { if (el) { el.style.transition = "transform .18s"; el.style.transform = ""; el.classList.remove("sw-on"); const e2 = el; setTimeout(() => { e2.style.transition = ""; }, 200); } el = null; sw = false; dx = 0; };
  box.addEventListener("pointerdown", e => {
    const m = e.target.closest(".dm-m[data-id]"); if (!m || e.target.closest("button, a, input, textarea")) return;
    el = m; x0 = e.clientX; y0 = e.clientY; sw = false; dx = 0; stop();
    tm = setTimeout(() => { tm = null; if (!sw && el) { const t = el; reset(); chatMsgMenu(f, ctx, t); } }, 480);
  });
  box.addEventListener("pointermove", e => {
    if (!el) return; dx = e.clientX - x0; const dy = e.clientY - y0;
    if (!sw && Math.hypot(dx, dy) > 10) stop();
    if (!sw && Math.abs(dy) > 12 && Math.abs(dy) > dx) { el = null; return; }
    if (!sw && dx > 14 && dx > Math.abs(dy) * 1.5) sw = true;
    if (sw) { el.style.transform = `translateX(${Math.min(dx, 90)}px)`; el.classList.toggle("sw-on", dx > 60); }
  });
  const end = () => { stop(); if (sw && dx > 60 && el) { const id = el.dataset.id; try { navigator.vibrate && navigator.vibrate(10); } catch (e) {} reset(); chatReplyStart(f, ctx, id); return; } reset(); };
  box.addEventListener("pointerup", end); box.addEventListener("pointercancel", end);
  box.addEventListener("scroll", () => { stop(); if (!sw) el = null; }, true);
  box.addEventListener("contextmenu", e => { const m = e.target.closest(".dm-m[data-id]"); if (!m) return; e.preventDefault(); stop(); reset(); chatMsgMenu(f, ctx, m); });
  let lastTap = { id: "", at: 0 };
  box.addEventListener("click", e => {
    const rx = e.target.closest("[data-rx]"); if (rx) { chatReact(ctx, rx.dataset.rx, rx.dataset.e); return; }
    const mm = e.target.closest(".dm-m[data-id]");
    if (mm && !e.target.closest("button, a")) {   // double toucher : ❤️ j'aime
      const now = Date.now();
      if (lastTap.id === mm.dataset.id && now - lastTap.at < 350) { lastTap = { id: "", at: 0 }; const m = ctx.d.msgs.find(x => x.id === mm.dataset.id); if (m && (m.reacts || {})[SOC.tag] !== "❤️") { mm.classList.add("liked"); setTimeout(() => mm.classList.remove("liked"), 700); chatReact(ctx, mm.dataset.id, "❤️"); } return; }
      lastTap = { id: mm.dataset.id, at: now };
    }
  });
  box.addEventListener("click", e => { const q = e.target.closest("[data-qto]"); if (!q) return; const o = box.querySelector(`.dm-m[data-id="${q.dataset.qto}"]`); if (!o) { toast("Message trop ancien ou supprimé"); return; } o.scrollIntoView({ block: "center", behavior: "smooth" }); o.classList.add("flash"); setTimeout(() => o.classList.remove("flash"), 1400); });
}
function chatMsgMenu(f, ctx, el) {
  const m = ctx.d.msgs.find(x => x.id === el.dataset.id); if (!m || m.del) return;
  const mine = m.mine, fresh = mine && m.at > (ctx.d.readBy || 0);
  if (navigator.vibrate) try { navigator.vibrate(15); } catch (e) {}
  f.querySelectorAll(".dm-pop").forEach(x => x.remove());
  const pop = document.createElement("div"); pop.className = "dm-pop" + (mine ? "" : " left");
  const myR = (m.reacts || {})[SOC.tag];
  pop.innerHTML = `<div class="dm-rxrow">${CHAT_REACTS.map(e => `<button type="button" data-mre="${e}"${myR === e ? ' class="on"' : ""}>${e}</button>`).join("")}</div><button type="button" data-mm="re">↩️ Répondre</button>${fresh && !m.kind ? `<button type="button" data-mm="edit">✏️ Modifier</button>` : ""}${fresh ? `<button type="button" data-mm="del" class="bad">🗑️ Supprimer</button>` : ""}${mine ? `<small>${fresh ? `Modifiable tant que ${ctx.group ? "personne ne l'a lu" : `${esc(favFirst(ctx.name))} ne l'a pas lu`}` : "Déjà lu : plus modifiable"}</small>` : ""}`;
  el.classList.add("held"); el.appendChild(pop); setTimeout(() => pop.scrollIntoView({ block: "nearest", behavior: "smooth" }), 20);
  const close = () => { pop.remove(); el.classList.remove("held"); document.removeEventListener("pointerdown", out, true); };
  const out = e => { if (!pop.contains(e.target)) close(); };
  setTimeout(() => document.addEventListener("pointerdown", out, true), 0);
  pop.querySelector("[data-mm=re]").onclick = () => { close(); chatReplyStart(f, ctx, m.id); };
  pop.querySelectorAll("[data-mre]").forEach(x => x.onclick = () => { close(); chatReact(ctx, m.id, x.dataset.mre); });
  const dl = pop.querySelector("[data-mm=del]"); if (dl) dl.onclick = async () => { close(); try { await ctx.post({ action: "delete", mid: m.id }); toast("Message supprimé"); } catch (e) { toast(e.message); } };
  const ed = pop.querySelector("[data-mm=edit]"); if (ed) ed.onclick = () => { close(); chatEditStart(f, ctx, m); };
}
function chatReplyStart(f, ctx, id) {
  const m = ctx.d.msgs.find(x => x.id === id), inp = f.querySelector(".dm-in"), ta = f.querySelector("#dmText"); if (!m || m.del || !inp) return;
  if (ctx.editing) chatEditStop(f, ctx);
  chatReplyStop(f, ctx); ctx.replyTo = id;
  const bar = document.createElement("div"); bar.className = "dm-editbar dm-rebar";
  bar.innerHTML = `<span>↩️ <b>${esc(chatWho(m.from, ctx, m.name))}</b> · ${esc(chatSnip(m).slice(0, 70))}</span><button type="button" class="linkbtn" aria-label="Annuler la réponse">✕</button>`;
  inp.before(bar); bar.querySelector("button").onclick = () => chatReplyStop(f, ctx);
  if (ta) ta.focus();
}
function chatReplyStop(f, ctx) { ctx.replyTo = null; f.querySelectorAll(".dm-rebar").forEach(x => x.remove()); }
function chatEditStart(f, ctx, m) {
  const ta = f.querySelector("#dmText"), inp = f.querySelector(".dm-in"); if (!ta || !inp) return;
  chatEditStop(f, ctx);
  chatReplyStop(f, ctx); ctx.editing = m.id;
  const bar = document.createElement("div"); bar.className = "dm-editbar";
  bar.innerHTML = `<span>✏️ Modifier le message</span><button type="button" class="linkbtn" id="dmEdNo">Annuler</button>`;
  inp.before(bar); bar.querySelector("#dmEdNo").onclick = () => chatEditStop(f, ctx);
  ta.value = m.text || ""; ta.dispatchEvent(new Event("input")); ta.focus();
  const mic = f.querySelector("#dmMic"); if (mic) mic.hidden = true;
  f.querySelector("#dmSend").textContent = "✓";
}
function chatEditStop(f, ctx) {
  if (!ctx.editing) return; ctx.editing = null;
  f.querySelectorAll(".dm-editbar:not(.dm-rebar)").forEach(x => x.remove());
  const ta = f.querySelector("#dmText"); if (ta) { ta.value = ""; ta.style.height = ""; }
  const mic = f.querySelector("#dmMic"); if (mic && typeof vnOK === "function" && vnOK()) mic.hidden = false;
  const s = f.querySelector("#dmSend"); if (s) s.textContent = "➤";
}
function chatMsgHTML0(m, ctx) {
  if (m.from === "sys") return `<div class="dm-sys">${esc(m.text)}${m.billAsk ? `<br><button type="button" class="btn primary dm-billask" data-billask>🧾 Partager la note</button>` : ""}</div>`;
  const nameOf = tg => { if (tg === SOC.tag) return "Toi"; if (String(tg).startsWith("g:")) { const gx = (ctx.d.guests || []).find(y => y.id === tg); return (gx ? gx.name : m.name || "Invité") + " (sans l'appli)"; } if (!ctx.group) return favFirst(ctx.name); const x = ctx.d.members.find(y => y.tag === tg); return favFirst(x ? x.name || x.tag : m.name || tg); };
  const who = m.mine ? "Toi" : nameOf(m.from), whoTag = !m.mine && ctx.group ? `<small class="dm-who">${esc(who)}</small>` : "";
  if (m.del) return `<div class="dm-m ${m.mine ? "me" : ""}" data-from="${esc(m.from || "")}"><div class="dm-b del">Message supprimé</div></div>`;
  if (m.kind === "idea") {
    const i = m.idea, v = m.votes || {}, mine = v[SOC.tag];
    const people = ctx.group ? ctx.d.members.map(x => x.tag) : [SOC.tag, ctx.ref.tag];
    const yes = Object.entries(v).filter(([, x]) => x === "yes").map(([t]) => t), can = mine === "yes" && yes.length >= 2;
    const waiting = people.filter(t => !v[t]);
    return `<div class="dm-m ${m.mine ? "me" : ""}" data-from="${esc(m.from || "")}">${whoTag}<div class="dm-card"><small>💡 ${m.mine ? "Tu proposes" : `${esc(who)} propose`} de financer ensemble</small><b>${esc(i.title)}</b>
      <span class="hint">${[i.budget ? ensMoney(i.budget, i.cur) : "", i.when ? `le ${frDate(i.when)}` : ""].filter(Boolean).map(esc).join(" · ")}</span>${i.note ? `<p>${linkify(i.note)}</p>` : ""}
      <div class="dm-votes">${people.map(t => `<span>${esc(nameOf(t))} ${v[t] === "yes" ? "👍" : v[t] === "no" ? "✋" : "…"}</span>`).join("")}</div>
      ${m.act ? `<button type="button" class="btn primary" data-dmact="${esc(m.act)}">Voir l'activité</button>`
        : mine !== "yes" ? `<div class="dm-cta"><button type="button" class="btn primary" data-dmvote="${esc(m.id)}" data-v="yes">👍 Partant</button><button type="button" class="btn" data-dmvote="${esc(m.id)}" data-v="no">Pas pour moi</button></div>`
        : can ? `<button type="button" class="btn primary" data-dmcreate="${esc(m.id)}">📅 Créer l'activité</button>${waiting.length ? `<small class="hint">Pas encore répondu : ${esc(waiting.map(nameOf).join(", "))}</small>` : ""}`
        : `<small class="hint">En attente de la réponse de ${esc(waiting.map(nameOf).join(", ") || "tes proches")}.</small>`}</div><small class="dm-t">${esc(dmTime(m.at))}</small></div>`;
  }
  if (m.kind === "place") {
    const p = m.place, n = Object.keys(m.votes || {}).length, mine = !!(m.votes || {})[SOC.tag], o = p.offer && typeof BPLANS !== "undefined" ? BPLANS.find(x => x.id === p.offer) : null;
    const top = Math.max(0, ...ctx.d.msgs.filter(x => x.kind === "place").map(x => Object.keys(x.votes || {}).length));
    return `<div class="dm-m ${m.mine ? "me" : ""}" data-from="${esc(m.from || "")}">${whoTag}<div class="dm-card dm-place${n && n === top ? " best" : ""}"><small>📍 ${m.mine ? "Tu proposes" : `${esc(who)} propose`}</small><b>${esc(p.name)}</b>${p.addr ? `<span class="hint">${esc(p.addr)}</span>` : ""}
      ${o ? `<button type="button" class="off-teaser" data-dmoffer="${esc(o.id)}">🎁 <span><b>${esc(o.title)}</b> avec Bourselle</span><span class="pm-chev">›</span></button>` : ""}
      <div class="dm-cta"><button type="button" class="btn${mine ? " primary" : ""}" data-pvote="${esc(m.id)}">👍 ${n}</button><a class="btn" href="${esc(mapsUrl(p))}" target="_blank" rel="noopener">🗺️ Maps</a><button type="button" class="btn" data-pproj="${esc(m.id)}">💰 Projet</button></div></div><small class="dm-t">${esc(dmTime(m.at))}</small></div>`;
  }
  if (m.kind === "dates") {
    const D = m.dates, picks = m.picks || {}, myP = new Set(picks[SOC.tag] || []), cnt = D.opts.map((_, i) => Object.values(picks).filter(l => (l || []).includes(i)).length), best = Math.max(...cnt);
    return `<div class="dm-m ${m.mine ? "me" : ""}" data-from="${esc(m.from || "")}">${whoTag}<div class="dm-card dm-dates"><small>📅 ${m.mine ? "Tu proposes des dates" : `${esc(who)} propose des dates`}</small>${D.title ? `<b>${esc(D.title)}</b>` : ""}
      ${D.opts.map((x, i) => `<div class="dd-row${m.chosen === i ? " chosen" : cnt[i] && cnt[i] === best && m.chosen < 0 ? " best" : ""}"><button type="button" class="dd-ck" data-dpick="${esc(m.id)}" data-i="${i}" aria-pressed="${myP.has(i)}">${myP.has(i) ? "☑" : "☐"}</button><span>${esc(ddFmt(x))}${cnt[i] && cnt[i] === best && m.chosen < 0 ? " ⭐" : ""}</span><small>${cnt[i]} ✓</small>${m.mine && m.chosen < 0 ? `<button type="button" class="linkbtn" data-dchoose="${esc(m.id)}" data-i="${i}">Choisir</button>` : ""}</div>`).join("")}
      ${m.chosen >= 0 ? `<div class="dm-cta"><a class="btn primary" href="${esc(gcalUrl(D.title || ctx.name, D.opts[m.chosen], ctx))}" target="_blank" rel="noopener">🗓️ Google Agenda</a><button type="button" class="btn" data-dics="${esc(m.id)}">📲 Mon agenda</button></div><small class="hint">Rappels la veille et 2 h avant.</small>` : ""}</div><small class="dm-t">${esc(dmTime(m.at))}</small></div>`;
  }
  if (m.kind === "poll") {
    const P = m.poll, A = m.answers || {}, mine = new Set(A[SOC.tag] || []), cnt = P.opts.map((_, i) => Object.values(A).filter(l => (l || []).includes(i)).length);
    const voters = Object.keys(A).length, best = Math.max(0, ...cnt);
    return `<div class="dm-m ${m.mine ? "me" : ""}" data-from="${esc(m.from || "")}">${whoTag}<div class="dm-card dm-poll${m.closed ? " closed" : ""}"><small>📊 ${m.mine ? "Ton sondage" : `Sondage de ${esc(who)}`}${P.multi ? " · plusieurs choix" : ""}</small><b>${esc(P.q)}</b>
      ${P.opts.map((x, i) => `<button type="button" class="pl-row${mine.has(i) ? " on" : ""}${m.closed && cnt[i] && cnt[i] === best ? " best" : ""}" data-poll="${esc(m.id)}" data-i="${i}"${m.closed ? " disabled" : ""}><i style="width:${voters ? Math.round(cnt[i] / voters * 100) : 0}%"></i><span>${mine.has(i) ? "✓ " : ""}${esc(x)}</span><small>${cnt[i] || ""}</small></button>`).join("")}
      <small class="hint">${m.closed ? `Sondage terminé · ${voters} réponse${voters > 1 ? "s" : ""}` : voters ? `${voters} réponse${voters > 1 ? "s" : ""}${mine.size ? " · touche pour changer" : ""}` : "Personne n'a encore répondu"}</small>
      ${m.mine && !m.closed && voters ? `<button type="button" class="linkbtn" data-pclose="${esc(m.id)}">Clore le sondage</button>` : ""}</div><small class="dm-t">${esc(dmTime(m.at))}</small></div>`;
  }
  if (m.kind === "voice" && typeof vnMsgHTML === "function") return vnMsgHTML(m, whoTag);
  if (m.kind === "bill") return billMsgHTML(m, ctx, whoTag);
  if (m.kind === "gift") { const g = m.gift || {};
    return `<div class="dm-m ${m.mine ? "me" : ""}" data-from="${esc(m.from || "")}">${whoTag}<div class="dm-card dm-gift"><span class="gf-emo">🎁</span><small>${g.bday ? (m.mine ? "Ton cadeau d'anniversaire" : `Cadeau d'anniversaire de ${esc(who)}`) : (m.mine ? "Ton cadeau" : `Cadeau de ${esc(who)}`)}</small><b class="gf-amt">${esc(ensMoney(g.amount, g.cur))}</b>${g.text ? `<p>${esc(g.text)}</p>` : ""}<small class="hint">${m.mine ? "Envoyé de ta banque à la sienne" : "Envoyé directement sur ton compte : regarde ta banque 😉"}</small>${m.mine ? "" : `<button type="button" class="btn" data-gfthx="${esc(m.id)}">🙏 Dire merci</button>`}</div><small class="dm-t">${esc(dmTime(m.at))}</small></div>`; }
  if (m.kind === "offer") { const o = typeof BPLANS !== "undefined" ? BPLANS.find(x => x.id === m.offer) : null; return `<div class="dm-m ${m.mine ? "me" : ""}" data-from="${esc(m.from || "")}">${whoTag}<button type="button" class="dm-card dm-actlink" data-dmoffer="${esc(m.offer)}"><small>🎁 Bon plan</small><b>${esc(o ? `${o.emoji} ${o.partner}` : "Bon plan")}</b>${o ? `<span class="hint">${esc(o.title)}</span>` : ""}${o && o.code ? `<span class="osh-code">Code <b>${esc(o.code)}</b></span>` : ""}${m.text ? `<span class="dm-otxt">${esc(m.text)}</span>` : ""}<span class="linkbtn">Voir ›</span></button><small class="dm-t">${esc(dmTime(m.at))}</small></div>`; }
  if (m.kind === "act") { const a = ACTS.find(x => x.id === m.act); return `<div class="dm-m ${m.mine ? "me" : ""}" data-from="${esc(m.from || "")}">${whoTag}<button type="button" class="dm-card dm-actlink" data-dmact="${esc(m.act)}"><small>📅 Activité</small><b>${esc(a ? `${a.emoji} ${a.title}` : m.text || "Activité")}</b><span class="linkbtn">Ouvrir ›</span></button><small class="dm-t">${esc(dmTime(m.at))}</small></div>`; }
  return `<div class="dm-m ${m.mine ? "me" : ""}" data-from="${esc(m.from || "")}">${whoTag}<div class="dm-b">${linkify(m.text || "")}</div><small class="dm-t">${esc(dmTime(m.at))}</small></div>`;
}
function chatMsgBind(box, ctx, upd) {
  if (typeof vnBind === "function") vnBind(box);
  billBind(box, ctx);
  box.querySelectorAll("[data-gfthx]").forEach(b => b.onclick = async () => { try { await ctx.post({ text: "Merci beaucoup ! 🙏🥰" }); } catch (e) { toast(e.message); } });
  { const seen = JSON.parse(localStorage.getItem("bourselle-gifts") || "[]"), fresh = ctx.d.msgs.filter(m => m.kind === "gift" && !m.mine && !seen.includes(m.id));
    if (fresh.length) { try { localStorage.setItem("bourselle-gifts", JSON.stringify(seen.concat(fresh.map(m => m.id)).slice(-100))); } catch (e) {} if (typeof funConfetti === "function") setTimeout(funConfetti, 300); } }
  box.querySelectorAll("[data-dmvote]").forEach(b => b.onclick = async () => { try { await ctx.post({ action: "vote", mid: b.dataset.dmvote, v: b.dataset.v }); } catch (e) { toast(e.message); } });
  box.querySelectorAll("[data-pvote]").forEach(b => b.onclick = async () => { try { await ctx.post({ action: "vote", mid: b.dataset.pvote }); } catch (e) { toast(e.message); } });
  box.querySelectorAll("[data-pproj]").forEach(b => b.onclick = () => { const m = ctx.d.msgs.find(x => x.id === b.dataset.pproj); const dm = [...ctx.d.msgs].reverse().find(x => x.kind === "dates" && x.chosen >= 0);
    closeForm(); setTimeout(() => actNew({ title: `Sortie : ${m.place.name}`, place: m.place.name, when: dm ? dm.dates.opts[dm.chosen].slice(0, 10) : "", with: ctx.group ? ctx.d.members.filter(x => !x.me && (ctx.d.rsvp || {})[x.tag] === "yes").map(x => x.tag) : [], invite: ctx.group ? ctx.d.members.filter(x => !x.me && (ctx.d.rsvp || {})[x.tag] !== "yes").map(x => x.tag) : [ctx.ref.tag], fromChat: { ref: ctx.ref, mid: "" } }), 220); });
  box.querySelectorAll("[data-dpick]").forEach(b => b.onclick = async () => { const m = ctx.d.msgs.find(x => x.id === b.dataset.dpick), cur = new Set((m.picks || {})[SOC.tag] || []), i = +b.dataset.i; cur.has(i) ? cur.delete(i) : cur.add(i); try { await ctx.post({ action: "pick", mid: m.id, picks: [...cur] }); } catch (e) { toast(e.message); } });
  box.querySelectorAll("[data-dchoose]").forEach(b => b.onclick = async () => { try { await ctx.post({ action: "choose", mid: b.dataset.dchoose, i: +b.dataset.i, tzOff: new Date().getTimezoneOffset() }); toast("Date choisie : tout le monde est prévenu 📅"); } catch (e) { toast(e.message); } });
  box.querySelectorAll("[data-poll]").forEach(b => b.onclick = async () => { b.disabled = true; try { await ctx.post({ action: "answer", mid: b.dataset.poll, i: +b.dataset.i }); } catch (e) { toast(e.message); b.disabled = false; } });
  box.querySelectorAll("[data-pclose]").forEach(b => b.onclick = async () => { try { await ctx.post({ action: "close", mid: b.dataset.pclose }); toast("Sondage terminé"); } catch (e) { toast(e.message); } });
  box.querySelectorAll("[data-dics]").forEach(b => b.onclick = () => { const m = ctx.d.msgs.find(x => x.id === b.dataset.dics); icsDownload(m.dates.title || ctx.name, m.dates.opts[m.chosen], ctx); });
  box.querySelectorAll("[data-dmoffer]").forEach(b => b.onclick = () => { closeForm(); setTimeout(() => offersOpen(b.dataset.dmoffer), 200); });
  box.querySelectorAll("[data-dmact]").forEach(b => b.onclick = () => { closeForm(); setTimeout(() => actOpen(b.dataset.dmact), 220); });
  box.querySelectorAll("[data-dmcreate]").forEach(b => b.onclick = () => {
    const m = ctx.d.msgs.find(x => x.id === b.dataset.dmcreate); if (!m) return;
    const v = m.votes || {}, people = ctx.group ? ctx.d.members.map(x => x.tag) : [ctx.ref.tag];
    const withT = Object.keys(v).filter(t => v[t] === "yes" && t !== SOC.tag), inv = people.filter(t => t !== SOC.tag && !v[t]);
    closeForm(); setTimeout(() => actNew({ title: m.idea.title, budget: m.idea.budget, when: m.idea.when, desc: m.idea.note, with: withT, invite: inv, fromChat: { ref: ctx.ref, mid: m.id } }), 220);
  });
}
// Sondage : « On mange où samedi ? » avec 2 à 6 réponses
// ---------- La note partagée : qui a payé, la part de chacun, « j'ai payé » / « reçu » / « relancer » ----------
function billPeople(ctx) {
  return ctx.group ? (ctx.d.members || []).map(x => ({ tag: x.tag, name: x.me ? "Moi" : favFirst(x.name || x.tag) }))
    : [{ tag: SOC.tag, name: "Moi" }, { tag: ctx.ref.tag, name: favFirst(ctx.name || ctx.ref.tag) }];
}
function billForm(f, ctx) {
  const box = f.querySelector(".dm-sheet"); if (!box || box.querySelector(".dm-billform")) return;
  const people = billPeople(ctx).filter(p => p.tag); let payer = SOC.tag; const forWho = new Set(people.map(p => p.tag));
  const wrap = document.createElement("div"); wrap.className = "dm-billform card";
  wrap.innerHTML = `<b>🧾 Partager la note</b>
    <input class="field" id="blAmt" inputmode="decimal" placeholder="Montant total (ex. 92,40)">
    <input class="field" id="blTitle" maxlength="60" placeholder="Pour quoi ? (ex. Pizzeria Da Luigi)">
    <span class="lbl">Qui a payé ?</span><div class="chips" id="blPay">${people.map(p => `<button type="button" class="chip" data-p="${esc(p.tag)}" aria-pressed="${p.tag === payer}">${esc(p.name)}</button>`).join("")}</div>
    <span class="lbl">Entre qui ?</span><div class="chips" id="blFor">${people.map(p => `<button type="button" class="chip" data-w="${esc(p.tag)}" aria-pressed="true">${esc(p.name)}</button>`).join("")}</div>
    <p class="hint" id="blPer" style="margin:6px 0 0"></p>
    <div class="dm-cta"><button type="button" class="btn primary" id="blGo">Envoyer</button><button type="button" class="btn" id="blNo">Annuler</button></div>`;
  box.querySelector(".dm-in").before(wrap); box.querySelector(".dm-tools").hidden = true; wrap.querySelector("#blAmt").focus();
  const cur = typeof baseCurrency === "function" ? baseCurrency() : "EUR";
  const per = () => { const v = parseAmount(wrap.querySelector("#blAmt").value), n = new Set([...forWho, payer]).size; wrap.querySelector("#blPer").textContent = v > 0 && n > 1 ? `${n} parts de ${ensMoney(Math.round(v / n * 100) / 100, cur)}` : ""; };
  wrap.querySelector("#blAmt").oninput = per;
  wrap.querySelectorAll("#blPay [data-p]").forEach(b => b.onclick = () => { payer = b.dataset.p; wrap.querySelectorAll("#blPay [data-p]").forEach(x => x.setAttribute("aria-pressed", x === b)); per(); });
  wrap.querySelectorAll("#blFor [data-w]").forEach(b => b.onclick = () => { const t = b.dataset.w; forWho.has(t) ? forWho.delete(t) : forWho.add(t); b.setAttribute("aria-pressed", forWho.has(t)); per(); });
  const close = () => { wrap.remove(); box.querySelector(".dm-tools").hidden = false; };
  wrap.querySelector("#blNo").onclick = close;
  wrap.querySelector("#blGo").onclick = async () => {
    const total = parseAmount(wrap.querySelector("#blAmt").value); if (!(total > 0)) { toast("Indique le montant de la note"); return; }
    if (new Set([...forWho, payer]).size < 2) { toast("Choisis au moins deux personnes"); return; }
    try { await ctx.post({ bill: { total, cur, payer, with: [...forWho], title: wrap.querySelector("#blTitle").value.trim() } }); close(); toast("🧾 Note partagée"); } catch (e) { toast(e.message); }
  };
}
function billMsgHTML(m, ctx, whoTag) {
  const bl = m.bill || {}, me = SOC.tag, parts = Object.entries(bl.parts || {}), iPaid = bl.payer === me, done = parts.filter(([, p]) => p.st === "ok").length;
  const rows = parts.map(([t, p]) => {
    const st = p.st === "ok" ? `<span class="bl-st ok">✓ ${t === bl.payer ? "a payé" : "réglé"}</span>` : p.st === "paid" ? `<span class="bl-st paid">💸 dit avoir payé</span>` : `<span class="bl-st">à régler</span>`;
    const acts = t === bl.payer ? "" : iPaid ? (p.st === "ok" ? `<button type="button" class="linkbtn" data-bl="billok" data-bt="${esc(t)}">Annuler</button>` : `<button type="button" class="btn" data-bl="billok" data-bt="${esc(t)}">Reçu ✓</button><button type="button" class="linkbtn" data-bl="billremind" data-bt="${esc(t)}">Relancer</button>`)
      : t === me && p.st !== "ok" ? `${p.st !== "paid" ? `<button type="button" class="btn primary" data-blpay="${esc(m.id)}">Payer ${esc(bl.payerName)}</button><button type="button" class="btn" data-bl="billpaid" data-bt="${esc(t)}">J'ai payé</button>` : ""}` : "";
    return `<div class="bl-row${t === me ? " me" : ""}"><span><b>${esc(t === me ? "Toi" : p.name)}</b> ${esc(ensMoney(p.amt, bl.cur))}</span>${st}${acts ? `<div class="bl-acts">${acts}</div>` : ""}</div>`;
  }).join("");
  const mine = (bl.parts || {})[me];
  return `<div class="dm-m ${m.mine ? "me" : ""}" data-from="${esc(m.from || "")}">${whoTag}<div class="dm-card dm-bill" data-bill="${esc(m.id)}">
    <div class="bl-h"><b>🧾 ${esc(bl.title || "La note")}</b><span class="bl-tot">${esc(ensMoney(bl.total, bl.cur))}</span></div>
    <small class="hint">Payée par ${esc(iPaid ? "toi" : bl.payerName)} · ${parts.length} parts${mine && !iPaid ? ` · <b>ta part : ${esc(ensMoney(mine.amt, bl.cur))}</b>` : ""}</small>
    <div class="act-bar"><i style="width:${Math.round(done / Math.max(1, parts.length) * 100)}%"></i></div><small class="hint">${done} sur ${parts.length} réglé${done > 1 ? "s" : ""}</small>
    ${rows}</div><small class="dm-t">${esc(dmTime(m.at))}</small></div>`;
}
function billBind(box, ctx) {
  box.querySelectorAll("[data-billask]").forEach(b => b.onclick = () => billForm(box.closest(".dm-sheet").parentNode, ctx));
  box.querySelectorAll(".dm-bill[data-bill]").forEach(card => {
    const mid = card.dataset.bill, m = ctx.d.msgs.find(x => x.id === mid); if (!m) return;
    card.querySelectorAll("[data-bl]").forEach(b => b.onclick = async () => {
      b.disabled = true;
      try { await ctx.post({ action: b.dataset.bl, mid, tag: b.dataset.bt }); if (b.dataset.bl === "billremind") toast("Rappel envoyé"); } catch (e) { toast(e.message); b.disabled = false; }
    });
    card.querySelectorAll("[data-blpay]").forEach(b => b.onclick = async () => {
      const bl = m.bill, pt = bl.parts[SOC.tag]; let pay = null;
      try { pay = (await ctx.raw({ action: "payinfo", tag: bl.payer })).pay; } catch (e) {}
      const back = () => setTimeout(() => ctx.group ? gcOpen(ctx.ref.gid) : dmOpen(ctx.ref.tag, ctx.name), 250);
      const done = async () => { try { await ctx.raw({ action: "billpaid", mid }); toast(`💸 ${bl.payerName} est prévenu·e`); } catch (e) { toast(e.message); } back(); };
      if (pay) showPay(pay, pt.amt, bl.title || "Note partagée", bl.payerName, done); else toast(`${bl.payerName} n'a pas encore indiqué ses moyens de paiement : paie comme d'habitude, puis touche « J'ai payé »`);
    });
  });
}
function pollForm(f, post) {
  const box = f.querySelector(".dm-sheet"); if (!box || box.querySelector(".dm-pollform")) return;
  const wrap = document.createElement("div"); wrap.className = "dm-pollform card";
  const optF = i => `<input class="field pl-opt" maxlength="60" placeholder="Réponse ${i + 1}${i === 0 ? " (ex. Pizza)" : i === 1 ? " (ex. Sushi)" : ""}">`;
  wrap.innerHTML = `<b>📊 Nouveau sondage</b><input class="field" id="plQ" maxlength="120" placeholder="ex. On mange où samedi ?">
    <div id="plOpts">${[0, 1, 2].map(optF).join("")}</div><button type="button" class="linkbtn" id="plMore">+ Ajouter une réponse</button>
    <label class="pl-multi"><input type="checkbox" id="plMulti"> Plusieurs réponses possibles</label>
    <div class="dm-cta"><button type="button" class="btn primary" id="plGo">Envoyer</button><button type="button" class="btn" id="plNo">Annuler</button></div>`;
  box.querySelector(".dm-in").before(wrap); box.querySelector(".dm-tools").hidden = true; wrap.querySelector("#plQ").focus();
  const close = () => { wrap.remove(); box.querySelector(".dm-tools").hidden = false; };
  wrap.querySelector("#plNo").onclick = close;
  wrap.querySelector("#plMore").onclick = e => { const o = wrap.querySelector("#plOpts"), n = o.children.length; if (n >= 6) return; o.insertAdjacentHTML("beforeend", optF(n)); o.lastElementChild.focus(); if (n + 1 >= 6) e.currentTarget.hidden = true; };
  wrap.querySelector("#plGo").onclick = async () => {
    const q = wrap.querySelector("#plQ").value.trim(), opts = [...wrap.querySelectorAll(".pl-opt")].map(x => x.value.trim()).filter(Boolean);
    if (!q) { toast("Pose ta question"); return; }
    if (opts.length < 2) { toast("Propose au moins 2 réponses"); return; }
    try { await post({ poll: { q, opts, multi: wrap.querySelector("#plMulti").checked } }); close(); const b = box.querySelector("#dmBox"); b.scrollTop = b.scrollHeight; }
    catch (e) { toast(e.message); }
  };
}
function chatIdea(f, post) {
  const box = f.querySelector(".dm-sheet"); if (!box || box.querySelector(".dm-ideaform")) return;
  const wrap = document.createElement("div"); wrap.className = "dm-ideaform card";
  wrap.innerHTML = `<b>💡 On finance ensemble…</b><input class="field" id="diTitle" maxlength="80" placeholder="ex. Week-end à la mer, cadeau pour Léa">
    <div class="two"><input class="field" id="diBudget" inputmode="decimal" placeholder="Budget total (${esc(typeof curSym === "function" ? curSym() : "€")})"><input class="field" id="diWhen" type="date" aria-label="Quand"></div>
    <div class="dm-cta"><button type="button" class="btn primary" id="diGo">Proposer</button><button type="button" class="btn" id="diNo">Annuler</button></div>`;
  box.querySelector(".dm-in").before(wrap); box.querySelector("#dmIdea").hidden = true; wrap.querySelector("#diTitle").focus();
  const close = () => { wrap.remove(); box.querySelector("#dmIdea").hidden = false; };
  wrap.querySelector("#diNo").onclick = close;
  wrap.querySelector("#diGo").onclick = async () => {
    const title = wrap.querySelector("#diTitle").value.trim(); if (!title) { toast("Dis ce que vous voulez financer"); return; }
    try { await post({ idea: { title, budget: parseAmount(wrap.querySelector("#diBudget").value) || 0, when: wrap.querySelector("#diWhen").value, cur: baseCurrency() } }); close(); const b = box.querySelector("#dmBox"); b.scrollTop = b.scrollHeight; }
    catch (e) { toast(e.message); }
  };
}

// ---------- Activités ----------
const ACT_EMO = ["🎉", "🍽️", "🏖️", "🎁", "🎬", "🎳", "⚽", "✈️", "🏕️", "🎂"];
function actNew(pre) {
  pre = pre || {};
  if (!(typeof socOn === "function" && socOn())) { toast("Connecte-toi avec Google ou Microsoft pour créer une activité"); return; }
  const pick = new Set(pre.with || []), people = prochesTagged().filter(p => !(pre.exclude || []).includes(p.tag)).slice(0, 14);
  if (pre.preInvite) pick.add(pre.preInvite);
  for (const t of pre.invite || []) pick.add(t);
  for (const t of pick) if (!people.some(p => p.tag === t)) people.unshift({ tag: t, name: "" });
  let emo = pre.emoji || ACT_EMO[0];
  const f = openForm(`<div class="f2"><h3>${esc(pre.head || "Créer une activité ensemble")}</h3>${pre.note ? `<p class="hint act-note">${esc(pre.note)}</p>` : ""}
    <div class="act-emos" id="acEmo">${ACT_EMO.map(e => `<button type="button" data-e="${e}" aria-pressed="${e === emo}">${e}</button>`).join("")}</div>
    ${fld("acTitle", "Quoi ?", `maxlength="80" placeholder="ex. Week-end à la mer, resto d'anniversaire" value="${esc(pre.title || "")}"`)}
    <div class="two"><div>${fld("acWhen", "Quand", `type="date" value="${esc(pre.when || "")}"`)}</div><div>${fld("acPlace", "Où (facultatif)", `maxlength="80" placeholder="ex. Biarritz" value="${esc(pre.place || "")}"`)}</div></div>
    ${fld("acBudget", `Budget total (${esc(typeof curSym === "function" ? curSym() : "€")})`, `inputmode="decimal" placeholder="ex. 400" value="${pre.budget ? esc(String(pre.budget).replace(".", ",")) : ""}"`)}
    <p class="hint" id="acShare" style="margin:4px 0 0"></p>
    <span class="lbl">Avec qui ?</span>${people.length ? `<div class="chips" id="acPeople">${people.map(p => `<button type="button" class="chip" data-tag="${esc(p.tag)}" aria-pressed="${pick.has(p.tag)}">${esc(p.name || "@" + p.tag)}</button>`).join("")}</div>` : ""}
    <input class="field" id="acFind" placeholder="Chercher un @tag…" autocapitalize="off" spellcheck="false" autocomplete="off" style="margin-top:8px"><div id="acRes"></div>
    ${fld("acGuests", "Sans l'appli (prénoms, séparés par des virgules)", `placeholder="ex. Léa, Hugo"`)}
    <p class="hint" style="margin:8px 0 0">Chacun verse sa part à l'organisateur (toi), de banque à banque : c'est toi qui confirmes ce que tu reçois.</p></div>`, () => {
    const title = f.querySelector("#acTitle").value.trim(), budget = parseAmount(f.querySelector("#acBudget").value);
    if (!title) { toast("Dis ce que vous faites"); return false; }
    if (!(budget > 0)) { toast("Indique le budget total"); return false; }
    const guests = f.querySelector("#acGuests").value.split(",").map(s => s.trim()).filter(Boolean);
    const already = new Set(pre.with || []), invite = [...pick].filter(t => !already.has(t)), withT = [...pick].filter(t => already.has(t));
    (async () => {
      try {
        const r = await socApi("/acts", { method: "POST", body: JSON.stringify({ title, emoji: emo, when: f.querySelector("#acWhen").value, place: f.querySelector("#acPlace").value, desc: pre.desc || "", budget, cur: baseCurrency(), invite, with: withT, guests, name: ensName() }) });
        ACTS.unshift(r.act);
        if (pre.fromChat && pre.fromChat.mid) { try { await socApi(chatPath(pre.fromChat.ref), { method: "POST", body: JSON.stringify({ action: "link", mid: pre.fromChat.mid, act: r.act.id }) }); } catch (e) {} }
        render(); toast(`${emo} Activité créée${invite.length ? ` : ${invite.length} invitation${invite.length > 1 ? "s" : ""} envoyée${invite.length > 1 ? "s" : ""}` : ""}`);
        setTimeout(() => actOpen(r.act.id), 300);
      } catch (e) { toast(e.message); }
    })();
  });
  f.querySelector("button[type=submit]").textContent = "Créer l'activité";
  const share = () => {
    const b = parseAmount(f.querySelector("#acBudget").value), n = 1 + pick.size + f.querySelector("#acGuests").value.split(",").filter(s => s.trim()).length;
    f.querySelector("#acShare").textContent = b > 0 && n > 1 ? `Soit ${ensMoney(Math.round(b / n * 100) / 100)} chacun à ${n}` : "";
  };
  ["#acBudget", "#acGuests"].forEach(s => f.querySelector(s).addEventListener("input", share));
  f.querySelectorAll("#acEmo [data-e]").forEach(b => b.onclick = () => { emo = b.dataset.e; f.querySelectorAll("#acEmo [data-e]").forEach(x => x.setAttribute("aria-pressed", x === b)); });
  const tog = b => { const t = b.dataset.tag; pick.has(t) ? pick.delete(t) : pick.add(t); b.setAttribute("aria-pressed", pick.has(t)); share(); };
  f.querySelectorAll("#acPeople [data-tag]").forEach(b => b.onclick = () => tog(b));
  tagPicker(f.querySelector("#acFind"), f.querySelector("#acRes"), (tag, nm) => {
    let b = f.querySelector(`#acPeople [data-tag="${tag}"]`);
    if (!b) { let box = f.querySelector("#acPeople"); if (!box) { box = document.createElement("div"); box.className = "chips"; box.id = "acPeople"; f.querySelector("#acFind").before(box); } box.insertAdjacentHTML("beforeend", `<button type="button" class="chip" data-tag="${esc(tag)}" aria-pressed="false">${esc(nm || "@" + tag)}</button>`); b = box.lastElementChild; b.onclick = () => tog(b); }
    if (!pick.has(tag)) tog(b); f.querySelector("#acFind").value = "";
  });
  share();
  if (!pre.title) setTimeout(() => f.querySelector("#acTitle").focus(), 80);
}
async function actCall(id, body) {
  try { const r = await socApi("/acts/" + id, { method: "POST", body: JSON.stringify({ name: ensName(), ...body }) }); if (r.act) { const i = ACTS.findIndex(x => x.id === id); if (i >= 0) ACTS[i] = r.act; else ACTS.unshift(r.act); } return r; }
  catch (e) { toast(e.message); return null; }
}
async function actOpen(id) {
  let a; try { a = (await socApi("/acts/" + id)).act; } catch (e) { toast("Cette activité n'existe plus"); ACTS = ACTS.filter(x => x.id !== id); return; }
  { const i = ACTS.findIndex(x => x.id === id); if (i >= 0) ACTS[i] = a; }
  const reopen = () => { closeForm(); setTimeout(() => actOpen(id), 220); };
  const st = { ok: "Reçue ✓", sent: "Versée, à confirmer", due: "À verser" };
  const me = a.members.find(m => m.id === a.me), owner = a.members.find(m => m.owner) || {}, pct = Math.min(100, Math.round(a.got / a.budget * 100));
  const head = `<div class="act-head"><span class="act-emo big">${esc(a.emoji || "📅")}</span><div><h3 style="margin:0">${esc(a.title)}</h3><small class="hint">${[a.when ? frDate(a.when) : "", a.place, `organisé par ${a.owner ? "toi" : a.ownerName}`].filter(Boolean).map(esc).join(" · ")}</small></div></div>
    ${a.desc ? `<p style="margin:0 0 8px">${linkify(a.desc)}</p>` : ""}
    <div class="act-bar big"><i style="width:${pct}%"></i></div><div class="act-sub"><span><span>Financé</span> <b class="num">${esc(ensMoney(a.got, a.cur))}</b> <span>sur</span> <span class="num">${esc(ensMoney(a.budget, a.cur))}</span></span><span class="num">${pct} %</span></div>`;
  if (!me) {
    const f = openForm(`<div class="f2 act-sheet">${head}<p>${esc(a.ownerName)} te propose de participer. ${a.members.length + 1} personnes : ta part serait d'environ <b class="num">${esc(ensMoney(Math.round(a.budget / (a.members.length + 1) * 100) / 100, a.cur))}</b>.</p></div>`, () => { (async () => { const r = await actCall(id, { action: "join" }); if (r) { render(); toast("Tu participes 🙌"); setTimeout(() => actOpen(id), 300); } })(); });
    f.querySelector("button[type=submit]").textContent = "Je participe";
    if (a.invited) { const no = document.createElement("button"); no.type = "button"; no.className = "linkbtn"; no.textContent = "Non merci"; no.style.marginTop = "10px"; f.querySelector(".f2").append(no); no.onclick = async () => { await actCall(id, { action: "decline" }); ACTS = ACTS.filter(x => x.id !== id); closeForm(); render(); }; }
    return;
  }
  const myPart = a.owner ? `<div class="act-me ok"><span>Ta part : <b class="num">${esc(ensMoney(me.share, a.cur))}</b></span><small>Tu organises : chacun te verse sa part, et tu confirmes ce que tu reçois.</small></div>`
    : `<div class="act-me ${me.st}"><span>Ta part : <b class="num">${esc(ensMoney(me.share, a.cur))}</b></span>${me.st === "ok" ? `<small>✓ ${esc(a.ownerName)} l'a bien reçue.</small>` : me.st === "sent" ? `<small>Tu l'as versée : ${esc(a.ownerName)} confirmera dès réception.</small>` : `<button type="button" class="btn primary" id="acPay">💸 Verser ma part à ${esc(favFirst(a.ownerName))}</button>`}</div>`;
  const rows = a.members.map(m => `<div class="act-row"><span class="fav-av sm" style="background:${favColor(m.tag ? "@" + m.tag : "n:" + m.name)}">${esc(favFirst(m.name).charAt(0))}</span>
      <span class="act-nm"><b>${esc(m.id === a.me ? "Toi" : m.name)}</b><small>${m.owner ? "organise" : m.guest ? "sans l'appli" : ""}</small></span><span class="num">${esc(ensMoney(m.share, a.cur))}</span>
      <span class="act-chip ${m.st === "ok" ? "ok" : m.st === "sent" ? "" : "warn"}">${m.owner ? "✓" : esc(st[m.st])}</span>
      ${a.owner && !m.owner ? `<span class="act-ops">${m.st !== "ok" ? `<button type="button" class="btn" data-acok="${esc(m.id)}">Reçu</button>` : `<button type="button" class="linkbtn" data-acun="${esc(m.id)}" title="Annuler">↺</button>`}${m.st === "due" && m.tag ? `<button type="button" class="linkbtn" data-acrem="${esc(m.id)}" title="Relancer">🔔</button>` : ""}</span>` : ""}</div>`).join("")
    + (a.pending || []).map(p => `<div class="act-row pend"><span class="fav-av sm">·</span><span class="act-nm"><b>${esc(p.name || "@" + p.tag)}</b><small>invité, pas encore répondu</small></span></div>`).join("");
  const f = openForm(`<div class="f2 act-sheet">${head}${myPart}
    <span class="lbl">Participants</span><div class="act-rows">${rows}</div>
    ${a.owner ? `<div class="fav-btns"><button type="button" class="btn" id="acInv">+ Inviter</button><button type="button" class="btn" id="acGuest">+ Sans l'appli</button></div>` : ""}
    <span class="lbl">Discussion</span><div class="dm-box act-chat" id="acChat">${a.msgs.length ? a.msgs.map(m => `<div class="dm-m ${m.from === SOC.tag ? "me" : ""}">${m.from === SOC.tag ? "" : `<small class="dm-who">${esc(m.name)}</small>`}<div class="dm-b">${linkify(m.text)}</div><small class="dm-t">${esc(dmTime(m.at))}</small></div>`).join("") : `<p class="hint" style="text-align:center;margin:14px 0">Organisez-vous ici : horaires, réservations, idées…</p>`}</div>
    <div class="dm-in"><textarea class="field" id="acText" rows="1" maxlength="1000" placeholder="Écris aux participants…"></textarea><button type="button" class="btn primary" id="acSend" aria-label="Envoyer">➤</button></div>
    <div class="act-foot">${a.owner ? `<button type="button" class="linkbtn" id="acEdit">Modifier</button><button type="button" class="linkbtn" id="acDone">Terminer</button><button type="button" class="linkbtn" id="acDel" style="color:var(--bad)">Annuler l'activité</button>` : me.st !== "ok" ? `<button type="button" class="linkbtn" id="acLeave" style="color:var(--bad)">Ne plus participer</button>` : ""}</div></div>`, () => true);
  f.querySelector("button[type=submit]").hidden = true; f.querySelector("#f2Cancel").textContent = "Fermer";
  { const c = f.querySelector("#acChat"); c.scrollTop = c.scrollHeight; }
  if (typeof hideBarHTML === "function") { const hb = document.createElement("div"); hb.innerHTML = hideBarHTML("a", !!a.hid); f.querySelector(".act-sheet").append(hb);
    { const b = hb.querySelector("[data-hide]"); if (b) b.onclick = () => { closeForm(); setTimeout(() => hideAsk("a", a, { done: () => { ACTS = ACTS.filter(x => x.id !== id); render(); } }), 220); }; }
    { const b = hb.querySelector("[data-unhide]"); if (b) b.onclick = () => { closeForm(); hideUndo("a", id, () => { ensRefresh(); render(); }); }; } }
  const on = (s, fn) => { const b = f.querySelector(s); if (b) b.onclick = fn; };
  on("#acPay", () => { closeForm(); setTimeout(() => actPay(a), 220); });
  f.querySelectorAll("[data-acok]").forEach(b => b.onclick = async () => { const r = await actCall(id, { action: "received", mid: b.dataset.acok }); if (r) { toast("Part reçue ✓"); reopen(); render(); } });
  f.querySelectorAll("[data-acun]").forEach(b => b.onclick = async () => { const r = await actCall(id, { action: "unreceived", mid: b.dataset.acun }); if (r) reopen(); });
  f.querySelectorAll("[data-acrem]").forEach(b => b.onclick = async () => {
    const m = a.members.find(x => x.id === b.dataset.acrem); const msg = await remindPick(m.name, ensMoney(m.share, a.cur), a.title); if (!msg) return reopen();
    const r = await actCall(id, { action: "remind", mid: m.id, msg }); if (r) toast(r.reminded === "recent" ? "Déjà relancé il y a moins de 6 h" : `Rappel envoyé à ${favFirst(m.name)}`); reopen();
  });
  const sendMsg = async () => { const ta = f.querySelector("#acText"), text = ta.value.trim(); if (!text) return; ta.value = ""; const r = await actCall(id, { action: "msg", text }); if (r) reopen(); else ta.value = text; };
  on("#acSend", sendMsg);
  f.querySelector("#acText").addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey && !/Mobi/.test(navigator.userAgent)) { e.preventDefault(); sendMsg(); } });
  on("#acInv", () => { closeForm(); setTimeout(() => {
    const h = openForm(`<div class="f2"><h3>Inviter à « ${esc(a.title)} »</h3><input class="field" id="aiFind" placeholder="@tag…" autocapitalize="off" spellcheck="false" autocomplete="off"><div id="aiRes"></div></div>`, () => true);
    h.querySelector("button[type=submit]").hidden = true;
    tagPicker(h.querySelector("#aiFind"), h.querySelector("#aiRes"), async tag => { const r = await actCall(id, { action: "invite", tags: [tag] }); if (r) { toast(r.invited ? `@${tag} invité` : `@${tag} participe déjà`); reopen(); } });
    setTimeout(() => h.querySelector("#aiFind").focus(), 80); }, 220); });
  on("#acGuest", () => { closeForm(); setTimeout(() => {
    const h = openForm(`<div class="f2"><h3>Ajouter quelqu'un sans l'appli</h3>${fld("agName", "Son prénom", `maxlength="40" placeholder="ex. Léa"`)}<p class="hint" style="margin:6px 0 0">Tu noteras toi-même quand tu reçois sa part.</p></div>`, () => { const n = document.getElementById("agName").value.trim(); if (!n) return false; (async () => { if (await actCall(id, { action: "guest", guest: n })) reopen(); })(); });
    h.querySelector("button[type=submit]").textContent = "Ajouter"; setTimeout(() => h.querySelector("#agName").focus(), 80); }, 220); });
  on("#acEdit", () => { closeForm(); setTimeout(() => {
    const h = openForm(`<div class="f2"><h3>Modifier l'activité</h3>${fld("aeTitle", "Quoi ?", `maxlength="80" value="${esc(a.title)}"`)}
      <div class="two"><div>${fld("aeWhen", "Quand", `type="date" value="${esc(a.when || "")}"`)}</div><div>${fld("aePlace", "Où", `maxlength="80" value="${esc(a.place || "")}"`)}</div></div>
      ${fld("aeBudget", "Budget total", `inputmode="decimal" value="${esc(String(a.budget).replace(".", ","))}"`)}<p class="hint" style="margin:4px 0 0">Les parts sont recalculées à égalité.</p></div>`, () => {
      (async () => { if (await actCall(id, { action: "edit", title: document.getElementById("aeTitle").value, when: document.getElementById("aeWhen").value, place: document.getElementById("aePlace").value, budget: parseAmount(document.getElementById("aeBudget").value), split: "equal" })) { render(); reopen(); } })();
    }); }, 220); });
  const twice = (s, label, fn) => on(s, async e => { const q = e.currentTarget; if (!q.dataset.sure) { q.dataset.sure = "1"; q.textContent = label; return; } await fn(); });
  twice("#acDone", "Toucher encore pour terminer", async () => { if (await actCall(id, { action: "done" })) { closeForm(); render(); toast("Activité terminée 🎉"); } });
  twice("#acDel", "Toucher encore pour annuler pour tout le monde", async () => { if (await actCall(id, { action: "delete" })) { ACTS = ACTS.filter(x => x.id !== id); closeForm(); render(); toast("Activité annulée"); } });
  twice("#acLeave", "Toucher encore pour ne plus participer", async () => { if (await actCall(id, { action: "leave" })) { ACTS = ACTS.filter(x => x.id !== id); closeForm(); render(); toast("Tu ne participes plus"); } });
}

// Verser ma part d'un projet : les moyens de paiement de l'organisateur, puis « J'ai payé » (l'organisateur confirme à réception)
async function actPay(a) {
  if (!a.pay) { try { a = (await socApi("/acts/" + a.id)).act; } catch (e) {} }
  const me = a.members.find(m => m.id === a.me); if (!me) return actOpen(a.id);
  const done = async () => { const r = await actCall(a.id, { action: "paid" }); if (r) { render(); toast(`C'est noté : ${favFirst(a.ownerName)} confirmera dès réception`); } };
  if (a.pay) return showPay(a.pay, me.share, a.title, a.ownerName, done);
  const g = openForm(`<div class="f2"><h3>Verser ma part</h3><p>${esc(a.ownerName)} n'a pas encore indiqué comment le payer dans Bourselle. Verse <b class="num">${esc(ensMoney(me.share, a.cur))}</b> comme d'habitude (virement, espèces…), puis appuie sur « J'ai payé ».</p></div>`, () => { done(); });
  g.querySelector("button[type=submit]").textContent = "J'ai payé";
}

// ---------- Lieux, dates, agenda, invitations ----------
const mapsUrl = p => p.lat && p.lon ? `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lon}` : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.name + " " + (p.addr || ""))}`;
const ddFmt = x => { const d = new Date(x); return d.toLocaleDateString(window.LANG === "en" ? "en-GB" : "fr-FR", { weekday: "short", day: "numeric", month: "short" }) + " · " + hFmt(x.slice(11)); };
function evPlace(ctx) { const p = [...ctx.d.msgs].reverse().find(x => x.kind === "place" && Object.keys(x.votes || {}).length); return p ? p.place : null; }
const chatIcsDt = x => x.replace(/[-:]/g, "").slice(0, 13) + "00";
function gcalUrl(title, x, ctx) { const end = new Date(new Date(x).getTime() + 2 * 36e5); const e = new Date(end.getTime() - end.getTimezoneOffset() * 6e4).toISOString().slice(0, 16); const p = evPlace(ctx);
  return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(title)}&dates=${chatIcsDt(x)}/${chatIcsDt(e)}${p ? `&location=${encodeURIComponent(p.name + (p.addr ? ", " + p.addr : ""))}` : ""}&details=${encodeURIComponent("Organisé avec Bourselle")}`; }
function icsDownload(title, x, ctx) {
  const end = new Date(new Date(x).getTime() + 2 * 36e5), e = new Date(end.getTime() - end.getTimezoneOffset() * 6e4).toISOString().slice(0, 16), p = evPlace(ctx);
  const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Bourselle//FR", "BEGIN:VEVENT", "UID:" + Date.now() + "@bourselle", "DTSTAMP:" + new Date().toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z", "DTSTART:" + chatIcsDt(x), "DTEND:" + chatIcsDt(e), "SUMMARY:" + title, p ? "LOCATION:" + p.name + (p.addr ? ", " + p.addr : "") : "", "BEGIN:VALARM", "TRIGGER:-P1D", "ACTION:DISPLAY", "DESCRIPTION:Demain : " + title, "END:VALARM", "BEGIN:VALARM", "TRIGGER:-PT2H", "ACTION:DISPLAY", "DESCRIPTION:Dans 2 h : " + title, "END:VALARM", "END:VEVENT", "END:VCALENDAR"].filter(Boolean).join("\r\n");
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([ics], { type: "text/calendar" })); a.download = "sortie.ics"; document.body.append(a); a.click(); setTimeout(() => a.remove(), 500);
}
// Chercher un lieu : d'abord nos partenaires avec un bon plan, puis la carte (OpenStreetMap)
// Recherche de lieux : Google (si la clé est posée sur le serveur), sinon Photon (OpenStreetMap), centré sur ta ville
let PLACE_SRC = "";
async function placeCenter() {
  const c = typeof myCity === "function" ? myCity() : ""; if (!c) return null;
  try { const m = JSON.parse(localStorage.getItem("bourselle-citypos") || "null"); if (m && m.c === c) return m; } catch (e) {}
  try { const j = await (await fetch("https://photon.komoot.io/api/?limit=1&q=" + encodeURIComponent(c))).json(); const g = j.features[0].geometry.coordinates; const m = { c, lat: g[1], lon: g[0] }; localStorage.setItem("bourselle-citypos", JSON.stringify(m)); return m; } catch (e) { return null; }
}
async function placeLookup(v, sess) {
  const ctr = await placeCenter();
  if (PLACE_SRC !== "osm" && typeof socOn === "function" && socOn()) {
    try { const j = await socApi("/me/places", { method: "POST", body: JSON.stringify({ q: v, s: sess, lat: ctr && ctr.lat, lon: ctr && ctr.lon, lang: window.LANG === "en" ? "en" : "fr" }) });
      if (j.src === "google") { PLACE_SRC = "google"; return j.res.map(x => ({ name: x.name, addr: x.addr, gid: x.id })); } PLACE_SRC = "osm"; } catch (e) { PLACE_SRC = "osm"; }
  }
  try {
    const j = await (await fetch(`https://photon.komoot.io/api/?limit=6&lang=${window.LANG === "en" ? "en" : "fr"}&q=${encodeURIComponent(v)}${ctr ? `&lat=${ctr.lat}&lon=${ctr.lon}` : ""}`)).json();
    return j.features.map(x => { const p = x.properties, c = x.geometry.coordinates; return { name: p.name || [p.housenumber, p.street].filter(Boolean).join(" ") || p.city, addr: [p.name ? [p.housenumber, p.street].filter(Boolean).join(" ") : "", [p.postcode, p.city].filter(Boolean).join(" ")].filter(Boolean).join(", "), lat: c[1], lon: c[0] }; }).filter(x => x.name);
  } catch (e) { return []; }
}
async function placeDetail(id, sess) { try { const j = await socApi("/me/place", { method: "POST", body: JSON.stringify({ id, s: sess }) }); return { addr: j.addr || "", lat: j.lat, lon: j.lon }; } catch (e) { return {}; } }
function placeSearch(onPick) {
  const f = openForm(`<div class="f2"><h3>📍 Proposer un lieu</h3><input class="field" id="psQ" placeholder="ex. bar Versailles, Le Comptoir…" autocomplete="off"><div id="psRes" class="ps-res"></div>
    <p class="hint" style="margin:8px 0 0" id="psSrc">Les partenaires Bourselle avec un bon plan apparaissent en premier.</p></div>`, () => true);
  f.querySelector("button[type=submit]").hidden = true;
  const q = f.querySelector("#psQ"), res = f.querySelector("#psRes"), sess = Math.random().toString(36).slice(2) + Date.now().toString(36); let timer = null, seq = 0;
  const draw = (partners, places) => {
    res.innerHTML = partners.map((o, i) => `<button type="button" class="pm-row" data-pp="${i}"><span class="pm-ic">${esc(o.emoji || "🎁")}</span><span class="pm-t"><b>${esc(o.partner)}</b><small>🎁 ${esc(o.title)}${o.city ? " · " + esc(o.city) : ""}</small></span></button>`).join("")
      + places.map((p, i) => `<button type="button" class="pm-row" data-pl="${i}"><span class="pm-ic">📍</span><span class="pm-t"><b>${esc(p.name)}</b><small>${esc(p.addr)}</small></span></button>`).join("")
      + (q.value.trim().length > 1 ? `<button type="button" class="pm-row" data-free="1"><span class="pm-ic">✏️</span><span class="pm-t"><b>« ${esc(q.value.trim())} »</b><small>Proposer ce nom tel quel</small></span></button>` : "");
    res.querySelectorAll("[data-pp]").forEach(b => b.onclick = () => { const o = partners[+b.dataset.pp]; closeForm(); onPick({ name: o.partner, addr: o.city || "", offer: o.id }); });
    res.querySelectorAll("[data-pl]").forEach(b => b.onclick = async () => { let p = places[+b.dataset.pl]; if (p.gid) p = { ...p, ...(await placeDetail(p.gid, sess)) }; delete p.gid; const o = typeof BPLANS !== "undefined" ? BPLANS.find(x => cityKey(x.partner) && cityKey(p.name).includes(cityKey(x.partner))) : null; closeForm(); onPick({ ...p, offer: o ? o.id : "" }); });
    const fr = res.querySelector("[data-free]"); if (fr) fr.onclick = () => { closeForm(); onPick({ name: q.value.trim(), addr: "" }); };
  };
  q.addEventListener("input", () => {
    clearTimeout(timer); const v = q.value.trim(), my = ++seq;
    const partners = v.length > 1 && typeof BPLANS !== "undefined" ? BPLANS.filter(o => o.status !== "off" && (cityKey(o.partner + " " + o.title + " " + (o.cat || "")).includes(cityKey(v)) || cityKey(v).split(" ").some(w => w.length > 2 && cityKey(o.partner + " " + (o.city || "") + " " + (o.cat || "")).includes(w)))).slice(0, 4) : [];
    draw(partners, []);
    if (v.length < 3) return;
    timer = setTimeout(async () => {
      const places = await placeLookup(v, sess); if (my !== seq) return;
      draw(partners, places); const h = f.querySelector("#psSrc"); if (h) h.textContent = (PLACE_SRC === "google" ? "Résultats : Google Maps. " : "Résultats : © OpenStreetMap. ") + "Les partenaires Bourselle avec un bon plan apparaissent en premier.";
    }, 350);
  });
  setTimeout(() => q.focus(), 80);
}
function datesForm(f, post) {
  const box = f.querySelector(".dm-sheet"); if (!box || box.querySelector(".dm-datesform")) return;
  const w = document.createElement("div"); w.className = "dm-ideaform card dm-datesform";
  const base = new Date(); base.setDate(base.getDate() + 2); base.setHours(20, 0, 0, 0);
  const v = d => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
  w.innerHTML = `<b>📅 Quelles dates vous arrangent ?</b><input class="field" id="ddT" maxlength="80" placeholder="ex. Verre au Comptoir">
    <div id="ddOpts">${[0, 1, 2].map(i => { const d = new Date(base); d.setDate(d.getDate() + i); return `<input class="field" type="datetime-local" data-dd value="${i < 2 ? v(d) : ""}">`; }).join("")}</div>
    <button type="button" class="linkbtn" id="ddMore">+ Une autre date</button>
    <div class="dm-cta"><button type="button" class="btn primary" id="ddGo">Proposer</button><button type="button" class="btn" id="ddNo">Annuler</button></div>`;
  box.querySelector(".dm-in").before(w);
  w.querySelector("#ddMore").onclick = () => { if (w.querySelectorAll("[data-dd]").length >= 5) return; w.querySelector("#ddOpts").insertAdjacentHTML("beforeend", `<input class="field" type="datetime-local" data-dd>`); };
  w.querySelector("#ddNo").onclick = () => w.remove();
  w.querySelector("#ddGo").onclick = async () => {
    const opts = [...w.querySelectorAll("[data-dd]")].map(x => x.value).filter(Boolean);
    if (opts.length < 2) { toast("Propose au moins 2 dates"); return; }
    try { await post({ dates: { title: w.querySelector("#ddT").value.trim(), opts } }); w.remove(); } catch (e) { toast(e.message); }
  };
}
// Inviter : un lien (aperçu dans WhatsApp), un message déjà écrit, WhatsApp / SMS / partage
async function chatInvite(ctx) {
  let gid = ctx.ref.gid;
  try {
    if (!gid) { const r = await socApi("/gc", { method: "POST", body: JSON.stringify({ name: ensName(), tags: [ctx.ref.tag], from: ctx.ref.tag, mid: (ctx.d.msgs.filter(m => m.kind === "idea").pop() || {}).id || "", solo: 0 }) }); gid = r.gc.id; ensRefresh(); }
    const j = await socApi("/gc/" + gid, { method: "POST", body: JSON.stringify({ action: "link" }) });
    const g = (await socApi("/gc/" + gid)).gc, place = [...g.msgs].reverse().find(m => m.kind === "place"), dm = [...g.msgs].reverse().find(m => m.kind === "dates" && m.chosen >= 0);
    const o = g.offer && typeof BPLANS !== "undefined" ? BPLANS.find(x => x.id === g.offer) : null;
    const what = o ? `${o.title} chez ${o.partner}` : place ? `nous rejoindre au ${place.place.name}` : g.title || "nous rejoindre";
    const txt = `${ensName() || "Je"} t'invite : ${what}${dm ? `, ${ddFmt(dm.dates.opts[dm.chosen])}` : ""}. Réponds en un toucher, sans installer d'appli 👉 ${j.link}`;
    const f = openForm(`<div class="f2"><h3>🔗 Inviter</h3><p class="hint" style="margin:0 0 8px">Ceux qui n'ont pas l'appli répondent « J'y vais » en un toucher, écrivent, proposent un lieu et paient leur part depuis la page web.</p>
      <textarea class="field" id="ivT" rows="3">${esc(txt)}</textarea>
      <div class="iv-btns"><a class="btn iv-wa" id="ivWa" target="_blank" rel="noopener">WhatsApp</a><a class="btn" id="ivSms">SMS</a>${navigator.share ? `<button type="button" class="btn" id="ivSh">Autre…</button>` : ""}<button type="button" class="btn" id="ivCp">Copier</button></div></div>`, () => true);
    f.querySelector("button[type=submit]").hidden = true; f.querySelector("#f2Cancel").textContent = "Fermer";
    const t = () => f.querySelector("#ivT").value, upd = () => { f.querySelector("#ivWa").href = "https://wa.me/?text=" + encodeURIComponent(t()); f.querySelector("#ivSms").href = "sms:?&body=" + encodeURIComponent(t()); };
    upd(); f.querySelector("#ivT").addEventListener("input", upd);
    const sh = f.querySelector("#ivSh"); if (sh) sh.onclick = () => navigator.share({ text: t() }).catch(() => {});
    f.querySelector("#ivCp").onclick = () => { try { navigator.clipboard.writeText(t()); toast("Copié"); } catch (e) {} };
  } catch (e) { toast(e.message); }
}
// « Y aller ensemble » depuis un bon plan : une discussion autour de l'offre (ou un groupe, pour une offre de groupe)
function goTogether(o) {
  if (!(typeof socOn === "function" && socOn())) { toast("Connecte-toi avec Google ou Microsoft pour y aller ensemble"); return; }
  if (o.kind === "group") { if (o.squad && !o.squad.expired) { return o.squad.gc ? gcOpen(o.squad.gc) : null; } return squadNew(o, () => { offersOpen(o.id); if (o.squad && o.squad.gc) setTimeout(() => chatInvite({ ref: { gid: o.squad.gc }, d: { msgs: [] }, name: o.partner }), 600); }); }
  const pick = new Set(), people = prochesTagged().slice(0, 14);
  const f = openForm(`<div class="f2"><h3>👥 Y aller ensemble</h3><p class="hint" style="margin:0 0 8px">${esc(o.emoji)} ${esc(o.partner)} · ${esc(o.title)}</p>
    <span class="lbl">Tes proches (ils reçoivent une notification)</span><div class="chips" id="gtP">${people.map(p => `<button type="button" class="chip" data-tag="${esc(p.tag)}" aria-pressed="false">${esc(p.name || "@" + p.tag)}</button>`).join("")}</div>
    <input class="field" id="gtFind" placeholder="Chercher un @tag…" autocapitalize="off" spellcheck="false" autocomplete="off" style="margin-top:8px"><div id="gtRes"></div>
    <p class="hint" style="margin:8px 0 0">Ensuite, tu pourras inviter les autres par WhatsApp ou SMS : ils répondent « J'y vais » d'un toucher.</p></div>`, () => {
    (async () => {
      try { const r = await socApi("/gc", { method: "POST", body: JSON.stringify({ name: ensName(), tags: [...pick], offer: o.id, solo: true, title: `${o.emoji} ${o.partner}`.slice(0, 60) }) }); ensRefresh(); setTimeout(() => { gcOpen(r.gc.id); if (!pick.size) setTimeout(() => chatInvite({ ref: { gid: r.gc.id }, d: { msgs: [] }, name: o.partner }), 900); }, 250); }   // l'invitation WhatsApp/SMS seulement si personne n'a été choisi
      catch (e) { toast(e.message); }
    })();
  });
  f.querySelector("button[type=submit]").textContent = "Ouvrir la discussion";
  sqPeoplePicker(f, "#gtP", "#gtFind", "#gtRes", pick);
}
// Après connexion : reprendre la place d'invité (lien « ?inv=… ») et ouvrir la discussion
{
  const inv = new URLSearchParams(location.search).get("inv");
  if (inv && /^[a-z0-9]{12}\.[a-z0-9]{8}\.[a-z0-9]{16}$/.test(inv)) { try { localStorage.setItem("bourselle-inv", inv); } catch (e) {} history.replaceState(null, "", location.pathname); }
}
async function claimPending() {
  let c = ""; try { c = localStorage.getItem("bourselle-inv") || ""; } catch (e) {} if (!c || !(typeof socOn === "function" && socOn())) return;
  try { localStorage.removeItem("bourselle-inv"); const r = await socApi("/me/claim", { method: "POST", body: JSON.stringify({ c }) }); toast("Bienvenue ! Tes participations sont reprises 🎉"); ensRefresh(); if (r.gc) setTimeout(() => chatOpen({ gid: r.gc }), 800); } catch (e) {}
}
