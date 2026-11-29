/* Bourselle — « Retirer de mon budget ».
 * Chacun peut retirer un élément partagé (cagnotte, tontine, achat groupé, paiement à plusieurs, activité, groupe partagé,
 * dette réclamée) de SON budget : il disparaît chez lui seul et n'est plus compté. Les autres ne sont pas prévenus et gardent
 * ce qui leur est dû (ils peuvent toujours relancer). Quand tout le monde l'a retiré, le serveur l'efface.
 * On peut le remettre dans son budget tant qu'il existe. L'organisateur d'une cagnotte (tontine) en cours choisit
 * quelqu'un pour reprendre l'organisation : cette personne est prévenue et doit accepter. */
const HIDE_T = {
  d: { ic: "🐷", one: "cette cagnotte" }, p: { ic: "🧾", one: "ce paiement" }, a: { ic: "📅", one: "cette activité" },
  g: { ic: "👥", one: "ce groupe" }, c: { ic: "💸", one: "cette dette" },
};
let HIDDEN = { d: [], p: [], a: [], g: [], c: [] };
try { const h = JSON.parse(localStorage.getItem("bourselle-hidden") || "null"); if (h) HIDDEN = { ...HIDDEN, ...h }; } catch (e) {}
const hideSave = () => { try { localStorage.setItem("bourselle-hidden", JSON.stringify(HIDDEN)); } catch (e) {} };
const hideCount = () => Object.values(HIDDEN).reduce((a, l) => a + l.length, 0);
// Range un élément dans la liste « retirés » (ou l'en sort) ; les listes et le budget ne gardent que les autres
function hideNote(k, it, on) {
  HIDDEN[k] = (HIDDEN[k] || []).filter(x => x.id !== it.id);
  if (on) HIDDEN[k].unshift({ id: it.id, title: String(it.title || it.name || "").slice(0, 80), at: Date.now(), ...(it.ho ? { ho: it.ho } : {}) });
  hideSave();
}
// Après un chargement du serveur : sépare ce que j'ai retiré du reste
function hideSplit(k, list, isHid, title) {
  const keep = [], hid = [];
  for (const x of list || []) (isHid(x) ? hid : keep).push(x);
  const old = new Map((HIDDEN[k] || []).map(x => [x.id, x]));
  HIDDEN[k] = hid.map(x => ({ id: x.id, title: String(title(x) || "").slice(0, 80), at: (old.get(x.id) || {}).at || Date.now() }));
  hideSave(); return keep;
}
async function hideCall(k, id, on, extra) {
  return socApi("/hide", { method: "POST", body: JSON.stringify({ k, id, on, ...(extra || {}) }) });
}
// Bouton (ou bandeau quand c'est déjà retiré) à mettre en bas d'un élément
function hideBarHTML(k, hid) {
  return hid ? `<div class="hide-bar on"><span>🙈 Retiré de ton budget : plus rien n'est compté chez toi.</span><button type="button" class="btn" data-unhide="${k}">Remettre dans mon budget</button></div>`
    : `<div class="hide-bar"><button type="button" class="linkbtn" data-hide="${k}">🙈 Retirer de mon budget</button></div>`;
}
// Demande confirmation puis retire ; opts.handover = membres (avec l'appli) parmi lesquels choisir un nouvel organisateur
function hideAsk(k, it, opts) {
  opts = opts || {};
  const ho = opts.handover || [];
  const f = openForm(`<div class="f2"><h3>Retirer de mon budget ?</h3>
    <p style="margin:0 0 8px">« ${esc(it.title || it.name || "")} » n'apparaîtra plus chez toi et ne sera plus compté dans ton budget.</p>
    <p class="hint" style="margin:0 0 8px">Les autres ne sont pas prévenus. Ce que tu dois encore reste visible pour eux, et ils peuvent te relancer. Tu pourras le remettre dans ton budget tant qu'il existe.</p>
    ${ho.length ? `<span class="lbl">Tu organises cette cagnotte : qui reprend ?</span><div class="hide-ho">${ho.map((m, i) => `<label class="hide-hor"><input type="radio" name="hideTo" value="${esc(m.pid)}" ${i ? "" : "checked"}><span>${esc(m.name)}</span></label>`).join("")}</div>
      <p class="hint" style="margin:6px 0 0">Cette personne est prévenue et doit accepter. En attendant, tu restes l'organisateur.</p>` : ""}</div>`, () => {
    const to = ho.length ? (document.querySelector('input[name="hideTo"]:checked') || {}).value : "";
    (async () => {
      try {
        const r = await hideCall(k, it.id, true, to ? { to } : {});
        hideNote(k, it, !r.gone);
        if (opts.done) opts.done(r);
        toast(r.gone ? "Retiré : plus personne ne le suivait, il est effacé" : to ? "Retiré de ton budget · on attend que la personne accepte" : "Retiré de ton budget");
      } catch (e) { toast(e.message); }
    })();
  });
  f.querySelector("button[type=submit]").textContent = "Retirer";
}
async function hideUndo(k, id, done) {
  if (k === "g") hideUndo.back = id;
  try { await hideCall(k, id, false); hideNote(k, { id }, false); toast("Remis dans ton budget ✓"); if (done) done(); }
  catch (e) { toast(e.message); }
}
// La liste de tout ce que j'ai retiré, pour le remettre
function hideListOpen() {
  const rows = Object.entries(HIDDEN).flatMap(([k, l]) => l.map(x => ({ k, ...x })));
  const f = openForm(`<div class="f2"><h3>Retirés de mon budget</h3>${rows.length ? `<p class="hint" style="margin:0 0 8px">Ils ne sont plus comptés chez toi. Touche « Remettre » pour les retrouver.</p>
    <div class="hide-list">${rows.map(x => `<div class="hide-row"><span class="hide-ic">${HIDE_T[x.k].ic}</span><span class="hide-t"><b>${esc(x.title || "Sans titre")}</b><small>retiré le ${esc(frDate(new Date(x.at).toISOString().slice(0, 10)))}</small></span>
      <button type="button" class="btn" data-hopen="${x.k}|${esc(x.id)}">Voir</button><button type="button" class="btn primary" data-hback="${x.k}|${esc(x.id)}">Remettre</button></div>`).join("")}</div>`
    : `<div class="empty">Rien de retiré pour l'instant.</div>`}</div>`, () => true);
  f.querySelector("button[type=submit]").hidden = true; f.querySelector("#f2Cancel").textContent = "Fermer";
  f.querySelectorAll("[data-hback]").forEach(b => b.onclick = () => { const [k, id] = b.dataset.hback.split("|"); closeForm(); hideUndo(k, id, () => hideRefresh(k)); });
  f.querySelectorAll("[data-hopen]").forEach(b => b.onclick = () => { const [k, id] = b.dataset.hopen.split("|"); closeForm(); setTimeout(() => hideOpen(k, id), 220); });
}
function hideOpen(k, id) {
  if (k === "d") showDeal(id);
  else if (k === "p") showProject(id);
  else if (k === "a") actOpen(id);
  else if (k === "g" || k === "c") hideUndoAsk(k, id);
}
// Groupe ou dette (rangés dans mes données) : on propose directement de les remettre
function hideUndoAsk(k, id) {
  const x = (HIDDEN[k] || []).find(y => y.id === id) || { id, title: "" };
  const f = openForm(`<div class="f2"><h3>${HIDE_T[k].ic} ${esc(x.title || "")}</h3><p style="margin:0">Retiré de ton budget. Le remettre ?</p></div>`, () => { hideUndo(k, id, () => hideRefresh(k)); });
  f.querySelector("button[type=submit]").textContent = "Remettre dans mon budget";
}
function hideRefresh(k) {
  if (k === "d" && typeof dealsRefresh === "function") dealsRefresh();
  else if (k === "p" && typeof projRefresh === "function") projRefresh();
  else if (k === "a" && typeof ensRefresh === "function") ensRefresh();
  else if (k === "g" && typeof socPullGroups === "function") socPullGroups().catch(() => {});
  else if (k === "c") hideDebtBack(k);
  if (typeof render === "function") render();
}
// Dettes réclamées : elles vivent dans mes données ; retirées, on les garde de côté (settings.hidDebts) pour pouvoir les remettre
function hideDebt(id) {
  const d = debts[id]; if (!d || !d.claim) return;
  hideAsk("c", { id: d.claim, title: d.who || d.name || d.note || "Dette" }, { done: r => {
    if (!r.gone) settings.hidDebts = { ...(settings.hidDebts || {}), [d.claim]: { key: id, debt: d } };
    delete debts[id]; saveDebts(); saveSettings(); render();
  } });
}
function hideDebtBack() {
  const all = settings.hidDebts || {}; let n = 0;
  for (const [cid, v] of Object.entries(all)) if (!(HIDDEN.c || []).some(x => x.id === cid)) { debts[v.key] = v.debt; delete all[cid]; n++; }
  if (!n) return;
  settings.hidDebts = all; saveDebts(); saveSettings();
}
// Groupe partagé : retiré, il quitte mes données (le serveur le garde pour les autres) ; remis, il revient au prochain chargement
function hideGroup(gid) {
  const g = groups[gid]; if (!g) return;
  hideAsk("g", { id: gid, title: g.name }, { done: () => { delete groups[gid]; openGroup = null; saveGroups(); render(); } });
}
// Une petite entrée « Retirés de mon budget (n) » à mettre en bas des listes
function hideLinkHTML() {
  const n = hideCount(); return n ? `<button type="button" class="linkbtn hide-link" data-hidelist>🙈 Retirés de mon budget (${n})</button>` : "";
}
document.addEventListener("click", e => { const b = e.target.closest && e.target.closest("[data-hidelist]"); if (b) hideListOpen(); });
