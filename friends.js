/* Bourselle — demandes d'amis
 * Discussions privées et anniversaires : seulement entre amis (demande acceptée). Paiements et groupes : ouverts à tous.
 * Ajouter quelqu'un envoie une demande, avec un petit mot pour se présenter. Refuser ne prévient pas l'autre. */
const FR = { friends: new Set(), in: [], out: new Set(), loaded: false };
const frOn = () => typeof socOn === "function" && socOn() && typeof SOC !== "undefined" && !!SOC.tag;
// Tests automatiques (navigateur piloté) : tout le monde est ami, sauf si le test des demandes d'amis l'active
const frTestOpen = () => { try { return !!navigator.webdriver && !localStorage.getItem("bourselle-test-fr"); } catch (e) { return false; } };
const frIs = tag => frTestOpen() || FR.friends.has(String(tag || "").replace(/^@/, ""));
const frOut = tag => FR.out.has(String(tag || "").replace(/^@/, ""));
const frIn = tag => FR.in.find(x => x.tag === String(tag || "").replace(/^@/, ""));
function frSet(j) {
  const sig = JSON.stringify([j.friends, (j.in || []).map(x => x.tag), j.out]), before = FR.sig;
  FR.friends = new Set(j.friends || []); FR.in = j.in || []; FR.out = new Set(j.out || []); FR.loaded = true; FR.sig = sig;
  return sig !== before;
}
async function frLoad() {
  if (!frOn()) return;
  try {
    let j = await socApi("/friends");
    // Passage aux demandes d'amis : on reprend une fois mes contacts actuels
    if (!settings.frSeed) {
      const tags = (typeof socContacts === "function" ? socContacts() : []).map(c => c.tag).filter(Boolean);
      if (tags.length) j = await socApi("/friends/seed", { method: "POST", body: JSON.stringify({ tags }) });
      settings.frSeed = 1; saveSettings();
    }
    if (frSet(j) && typeof render === "function") render();
  } catch (e) {}
}
async function frCall(path, body) {
  const j = await socApi(path, { method: "POST", body: JSON.stringify(body) }); frSet(j);
  if (typeof bdSync === "function") setTimeout(() => bdSync(true), 300);   // anniversaires : seulement ceux de mes amis
  return j;
}
// Groupes en commun (pour savoir qui c'est)
function frCommon(tag) {
  const out = [];
  try { for (const g of Object.values(groups || {})) if (JSON.stringify(g.members || g.people || []).toLowerCase().includes('"' + tag + '"') || JSON.stringify(g).includes("@" + tag) || JSON.stringify(g).includes('"tag":"' + tag + '"')) out.push(g.name); } catch (e) {}
  return out;
}
// Envoyer une demande, avec un petit mot facultatif
function frAsk(tag, name, after) {
  if (!frOn() || !tag || frIs(tag)) { after && after(); return; }
  const me = typeof ensName === "function" ? ensName() : "";
  const f = openForm(`<div class="f2"><h3>👋 Demande d'ami à ${esc(name ? favFirst(name) : "@" + tag)}</h3>
    <p class="hint" style="margin:0 0 8px">Un petit mot pour te présenter ? ${esc(name ? favFirst(name) : "@" + tag)} verra ton nom et ton @${esc(SOC.tag)}.</p>
    <textarea class="field" id="frNote" rows="2" maxlength="200" placeholder="ex. Salut, c'est ${esc(me || "moi")} de la coloc !"></textarea>
    <p class="hint" style="margin:8px 0 0">Une fois amis, vous pourrez discuter en privé et voir vos anniversaires. Les paiements et les groupes marchent déjà sans ça.</p></div>`, () => {
    const note = f.querySelector("#frNote").value.trim();
    frCall("/friends", { tag, note, name: me }).then(() => { toast(frIs(tag) ? `🎉 Vous êtes amis avec ${name ? favFirst(name) : "@" + tag}` : "👋 Demande d'ami envoyée"); render(); after && setTimeout(after, 250); }).catch(e => toast(e.message));
  });
  f.querySelector("button[type=submit]").textContent = "Envoyer la demande";
  f.querySelector("#f2Cancel").textContent = "Plus tard";
}
// Entre proches : les demandes reçues, juste sous « On te doit / Tu dois »
function frReqHTML() {
  if (!frOn() || !FR.in.length) return "";
  return `<div class="ep-cap"><span>Demandes d'amis</span><small>${FR.in.length} à accepter</small></div>${FR.in.map(r => {
    const com = frCommon(r.tag);
    return `<div class="card fr-card"><span class="fav-av" data-avtag="${esc(r.tag)}" style="background:${favColor("@" + r.tag)}">${esc((r.name || r.tag).charAt(0).toUpperCase())}</span><span class="t"><b>${esc(r.name || "@" + r.tag)}</b><small>@${esc(r.tag)} · ${com.length ? `${com.length} groupe${com.length > 1 ? "s" : ""} en commun (${esc(com.slice(0, 2).join(", "))})` : "aucun groupe en commun"}</small>
      ${r.note ? `<span class="fr-note">« ${esc(r.note)} »</span>` : ""}<span class="fr-acts"><button type="button" class="btn primary" data-fracc="${esc(r.tag)}">Accepter</button><button type="button" class="btn" data-frno="${esc(r.tag)}">Refuser</button></span></span></div>`; }).join("")}`;
}
function frReqBind(root) {
  root.querySelectorAll("[data-fracc]").forEach(b => b.onclick = async () => {
    const t = b.dataset.fracc, r = frIn(t); b.disabled = true;
    try { await frCall("/friends/accept", { tag: t });
      if (typeof socContacts === "function" && !socContacts().some(c => c.tag === t)) { settings.contacts = [...(settings.contacts || []), { tag: t, name: (r && r.name) || "" }]; saveSettings(); }
      toast(`🎉 Vous êtes amis avec ${(r && r.name) || "@" + t}`); render(); } catch (e) { toast(e.message); b.disabled = false; }
  });
  root.querySelectorAll("[data-frno]").forEach(b => b.onclick = async () => { b.disabled = true; try { await frCall("/friends/decline", { tag: b.dataset.frno }); render(); } catch (e) { toast(e.message); b.disabled = false; } });
}
// Discussion privée : verrouillée tant que vous n'êtes pas amis (l'historique reste visible, les paiements aussi)
function frDmGate(f, tag, name) {
  if (!frOn() || !FR.loaded || frIs(tag)) return;
  const box = f.querySelector(".dm-sheet") || f; if (box.querySelector(".fr-lock")) return;
  const first = name ? favFirst(name) : "@" + tag, rin = frIn(tag);
  const lock = document.createElement("div"); lock.className = "fr-lock";
  lock.innerHTML = rin ? `<b>👋 ${esc(first)} veut t'ajouter</b>${rin.note ? `« ${esc(rin.note)} »<br>` : ""}Acceptez pour discuter en privé.<div class="fr-acts" style="justify-content:center"><button type="button" class="btn primary" data-fracc="${esc(tag)}">Accepter</button><button type="button" class="btn" data-frno="${esc(tag)}">Refuser</button></div>`
    : frOut(tag) ? `<b>⏳ Demande d'ami envoyée</b>Tu pourras écrire à ${esc(first)} en privé dès qu'il ou elle aura accepté.<br>En attendant, tu peux lui demander de l'argent ou le rembourser.`
    : `<b>🔒 Vous n'êtes pas encore amis</b>Pour discuter en privé avec ${esc(first)}, envoie une demande d'ami. Les paiements restent possibles.<div class="fr-acts" style="justify-content:center"><button type="button" class="btn primary" id="frAskDm">👋 Envoyer une demande d'ami</button></div>`;
  const inp = box.querySelector(".dm-in"); (inp || box).before(lock);
  box.querySelectorAll(".dm-in input, .dm-in textarea, .dm-in button, .dm-tools button").forEach(e => e.disabled = true);
  box.querySelectorAll(".dm-in, .dm-tools").forEach(e => e.classList.add("fr-off"));
  const reopen = () => { closeForm(); setTimeout(() => dmOpen(tag, name), 230); };
  lock.querySelectorAll("[data-fracc]").forEach(b => b.onclick = async () => { try { await frCall("/friends/accept", { tag }); toast(`🎉 Vous êtes amis avec ${first}`); reopen(); } catch (e) { toast(e.message); } });
  lock.querySelectorAll("[data-frno]").forEach(b => b.onclick = async () => { try { await frCall("/friends/decline", { tag }); closeForm(); render(); } catch (e) { toast(e.message); } });
  const a = lock.querySelector("#frAskDm"); if (a) a.onclick = () => { closeForm(); setTimeout(() => frAsk(tag, name, () => dmOpen(tag, name)), 230); };
}
// Fiche d'un proche : badge, « Écrire » grisé, anniversaire masqué tant que vous n'êtes pas amis
function frFavGate(f, p) {
  if (!frOn() || !FR.loaded || !p.tag || frIs(p.tag)) return;
  const head = f.querySelector(".fav-head"), first = favFirst(p.name), rin = frIn(p.tag);
  if (head) head.insertAdjacentHTML("beforeend", `<div class="fr-badge-w">${rin ? `<button type="button" class="btn primary fr-badge-btn" data-fracc="${esc(p.tag)}">👋 Accepter sa demande d'ami</button>` : frOut(p.tag) ? `<span class="fr-pend">⏳ Demande d'ami envoyée</span>` : `<button type="button" class="btn fr-badge-btn" id="frAskFav">👋 Demander en ami</button>`}</div>`);
  const w = f.querySelector('[data-fa="dm"]'); if (w) { w.disabled = true; w.innerHTML = rin || !frOut(p.tag) ? "💬 Écrire (une fois amis)" : `💬 Écrire (dès qu'il ou elle accepte)`; w.classList.add("fr-off"); }
  const bd = f.querySelector("#favBdW"); if (bd) bd.innerHTML = `<p class="hint" style="margin:0">🔒 Son anniversaire sera visible une fois amis.</p>`;
  const ac = f.querySelector("[data-fracc]"); if (ac) ac.onclick = async () => { try { await frCall("/friends/accept", { tag: p.tag }); toast(`🎉 Vous êtes amis avec ${first}`); closeForm(); setTimeout(() => favOpen(p.key), 230); } catch (e) { toast(e.message); } };
  const ak = f.querySelector("#frAskFav"); if (ak) ak.onclick = () => { closeForm(); setTimeout(() => frAsk(p.tag, p.name, () => favOpen(p.key)), 230); };
}

// Branchements
if (typeof socRefresh === "function") { const _r = socRefresh; socRefresh = async function (...a) { const r = await _r.apply(this, a); frLoad(); return r; }; }
// Ajouter un contact = envoyer une demande d'ami (avec un petit mot)
if (typeof socAdded === "function") { socAdded = function (tag) {
  if (tag && settings.prochesHidden) settings.prochesHidden = settings.prochesHidden.filter(k => k !== "@" + tag);
  if (!frOn() || !tag) return;
  const c = (typeof socContacts === "function" ? socContacts() : []).find(x => x.tag === tag);
  if (frTestOpen()) { frCall("/friends", { tag, note: "", name: typeof ensName === "function" ? ensName() : "" }).catch(() => {}); return; }   // tests automatiques : sans la fenêtre du petit mot
  setTimeout(() => frAsk(tag, c && c.name), 450);
}; }
if (typeof chatOpen === "function") { const _c = chatOpen; chatOpen = async function (ref, ...a) { const r = await _c.call(this, ref, ...a); try { if (ref && ref.tag && !ref.gid) { const sh = document.querySelector("#sheet2 .dm-sheet"); if (sh) frDmGate(sh.closest("form") || sh, ref.tag, ref.nameHint || (sh.querySelector(".dm-hd b") || {}).textContent); } } catch (e) {} return r; }; }
if (typeof favOpen === "function") { const _f = favOpen; favOpen = function (key, ...a) { const r = _f.call(this, key, ...a); try { const p = prochesList().find(x => x.key === key); const f = document.querySelector("#sheet2 .fav-sheet")?.closest("form"); if (p && f) frFavGate(f, p); } catch (e) {} return r; }; }
