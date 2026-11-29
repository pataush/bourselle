/* Bourselle — ajouter un achat sans le taper, sans passer par la banque :
 *  · « Partager vers Bourselle » : depuis la confirmation de commande, un reçu, un e-mail… (Android : appli installée ;
 *    iPhone : raccourci de partage). Le lien arrive en ?partage=1&title=…&text=…&url=…
 *  · Raccourci Apple Pay (iPhone) : à chaque paiement, ?depense=12,50 €&marchand=Uber
 *  · Vraie appli Android (Play Store) : les notifications de paiement (PayPal, Lydia, Wallet…), lues sur le téléphone
 *    avec l'accord de l'utilisateur (module natif « PaymentNotifications »).
 * Rien ne quitte le téléphone : on lit le texte ici et on propose la dépense, que l'on vérifie avant de l'enregistrer. */
const CAPT_SHOPS = [["amazon", "Amazon"], ["uber eats", "Uber Eats"], ["ubereats", "Uber Eats"], ["uber", "Uber"], ["bolt", "Bolt"], ["deliveroo", "Deliveroo"], ["just eat", "Just Eat"],
  ["cdiscount", "Cdiscount"], ["fnac", "Fnac"], ["darty", "Darty"], ["zalando", "Zalando"], ["vinted", "Vinted"], ["leboncoin", "Leboncoin"], ["sncf", "SNCF Connect"], ["ouigo", "Ouigo"],
  ["airbnb", "Airbnb"], ["booking", "Booking"], ["decathlon", "Decathlon"], ["ikea", "Ikea"], ["shein", "Shein"], ["temu", "Temu"], ["aliexpress", "AliExpress"], ["apple", "Apple"],
  ["netflix", "Netflix"], ["spotify", "Spotify"], ["paypal", "PayPal"], ["lydia", "Lydia"], ["carrefour", "Carrefour"], ["leclerc", "Leclerc"], ["auchan", "Auchan"], ["lidl", "Lidl"],
  ["mcdonald", "McDonald's"], ["burger king", "Burger King"], ["kfc", "KFC"], ["blablacar", "BlaBlaCar"], ["free now", "FreeNow"], ["heetch", "Heetch"], ["sephora", "Sephora"]];
// Les montants d'un texte : « 12,50 € », « €12.50 », « 12.50 EUR », « Total : 1 234,56 » ; le total d'abord, sinon le plus grand
function captAmount(text) {
  const t = String(text || "").replace(/ | /g, " ");
  const re = /(?:(€|eur|euros?|\$|usd|£|gbp|chf|fcfa|xof|cfa)\s*)?(\d{1,3}(?:[ .]\d{3})*(?:[.,]\d{1,2})|\d+(?:[.,]\d{1,2})?)(?:\s*(€|eur\b|euros?\b|\$|usd\b|£|gbp\b|chf\b|fcfa\b|xof\b|cfa\b))?/gi;
  const found = []; let m;
  while ((m = re.exec(t))) {
    const sym = (m[1] || m[3] || "").toLowerCase(); if (!sym && !/total|montant|pay[ée]|débité|debite|amount|prix|tarif/i.test(t.slice(Math.max(0, m.index - 30), m.index))) continue;
    let s = m[2].replace(/ /g, ""); if (/\.\d{3}(?!\d)/.test(s) && !/,/.test(s)) s = s.replace(/\./g, ""); s = s.replace(/\.(?=\d{3}\b)/g, "").replace(",", ".");
    const v = Number(s); if (!(v > 0 && v < 1e6)) continue;
    const cur = /€|eur/.test(sym) ? "EUR" : /\$|usd/.test(sym) ? "USD" : /£|gbp/.test(sym) ? "GBP" : /chf/.test(sym) ? "CHF" : /fcfa|xof|cfa/.test(sym) ? "XOF" : "";
    found.push({ v, cur, total: /total|montant|à payer|a payer|amount|pay[ée]|débité|debite/i.test(t.slice(Math.max(0, m.index - 40), m.index)) });
  }
  if (!found.length) return null;
  return found.filter(x => x.total).pop() || found.sort((a, b) => b.v - a.v)[0];
}
function captShop(...parts) {
  const all = parts.filter(Boolean).join(" ").toLowerCase();
  for (const [k, n] of CAPT_SHOPS) if (all.includes(k)) return n;
  for (const p of parts) { try { const h = new URL(p).hostname.replace(/^www\.|^m\./, "").split(".")[0]; if (h && h.length > 1) return h.charAt(0).toUpperCase() + h.slice(1); } catch (e) {} }
  const title = String(parts[0] || "").trim(); return title && title.length <= 40 && !/https?:/.test(title) ? title : "";
}
// Ce qui est arrivé par un lien (partage, raccourci) : gardé le temps que l'appli soit prête
{
  const q = new URLSearchParams(location.search);
  let c = null;
  if (q.get("depense") != null) c = { src: q.get("src") || "applepay", amountText: q.get("depense"), shop: q.get("marchand") || "" };
  else if (q.get("partage")) c = { src: "share", title: q.get("title") || "", text: q.get("text") || "", url: q.get("url") || "" };
  if (c) { try { sessionStorage.setItem("bourselle-capture", JSON.stringify(c)); } catch (e) {} history.replaceState(null, "", location.pathname); }
}
function captFrom(c) {
  if (c.src === "share") {
    const a = captAmount([c.title, c.text].join("\n")), shop = captShop(c.title, c.text, c.url, (String(c.text).match(/https?:\/\/\S+/) || [""])[0]);
    return { amount: a ? a.v : 0, cur: a && a.cur, shop, note: shop || String(c.title || "").slice(0, 60), src: "share" };
  }
  const a = captAmount(/€|eur|\$|£|chf|cfa/i.test(c.amountText || "") ? c.amountText : (c.amountText || "") + " €");
  const shop = String(c.shop || "").trim().slice(0, 60);
  return { amount: a ? a.v : 0, cur: a && a.cur, shop: captShop(shop) || shop, note: captShop(shop) || shop, src: c.src };
}
// Ouvre le formulaire de dépense déjà rempli : on vérifie et on valide
function captOpen(d) {
  if (typeof openSheet !== "function") return;
  openSheet(null);
  const amt = document.getElementById("fAmount"), note = document.getElementById("fNote");
  if (d.amount && amt) { amt.value = String(d.amount).replace(".", ","); amt.dispatchEvent(new Event("input", { bubbles: true })); }
  if (d.cur && d.cur !== baseCurrency()) { const cs = document.getElementById("fCur"); if (cs && [...cs.options].some(o => o.value === d.cur)) { cs.value = d.cur; cs.onchange && cs.onchange(); } }
  if (note && d.note) { note.value = d.note; note.dispatchEvent(new Event("input", { bubbles: true })); if (typeof form === "object" && form) form.note = d.note; }
  if (d.note && typeof guessBank === "function" && typeof form === "object" && form) {
    const g = guessBank(d.note, -Math.abs(d.amount || 1)); if (g) { const [ty, cat] = g.split(":"); if (ty === "depense" && cat) { form.cat = cat; if (typeof drawForm === "function") drawForm(); } }
  }
  toast(d.amount ? `${d.src === "applepay" ? "📲 Paiement Apple Pay" : d.src === "notif" ? "🔔 Paiement détecté" : "📲 Achat partagé"} : vérifie puis enregistre` : "Montant introuvable : complète-le puis enregistre");
}
function captReady() { const app = document.getElementById("app"); return app && !app.hidden && typeof store !== "undefined" && store && typeof openSheet === "function" && !document.querySelector("#sheet2Root.open, .sheet.open, #lockScreen:not([hidden])"); }
{
  let tries = 0;
  const iv = setInterval(() => {
    let c = null; try { c = JSON.parse(sessionStorage.getItem("bourselle-capture") || "null"); } catch (e) {}
    if (!c || ++tries > 240) { clearInterval(iv); return; }
    if (!captReady()) return;
    try { sessionStorage.removeItem("bourselle-capture"); } catch (e) {}
    clearInterval(iv); setTimeout(() => captOpen(captFrom(c)), 300);
  }, 500);
}
// ---------- Vraie appli Android : les notifications de paiement (module natif) ----------
// Le module garde les notifications des applis de paiement choisies ; à l'ouverture, Bourselle propose les achats trouvés.
const captNative = () => window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.PaymentNotifications;
async function captNotifDrain() {
  const P = captNative(); if (!P || !(settings && settings.notifCapture)) return;
  let items = []; try { items = ((await P.drain()) || {}).items || []; } catch (e) { return; }
  const found = items.map(n => { const a = captAmount([n.title, n.text].join("\n")); return a ? { amount: a.v, cur: a.cur, shop: captShop(n.title, n.text, n.app) || n.appName || "", note: captShop(n.title, n.text) || n.appName || "", src: "notif", at: n.at } : null; }).filter(Boolean);
  if (!found.length) return;
  const f = openForm(`<div class="f2"><h3>🔔 ${found.length > 1 ? `${found.length} paiements détectés` : "Un paiement détecté"}</h3><p class="hint" style="margin:0 0 8px">Dans tes notifications de paiement, sur ce téléphone. Touche pour vérifier et enregistrer.</p>
    ${found.map((d, i) => `<button type="button" class="pm-row" data-cf="${i}"><span>${esc(d.note || "Paiement")}</span><b>${esc(ensMoney ? ensMoney(d.amount, d.cur || baseCurrency()) : d.amount)}</b></button>`).join("")}</div>`, () => true);
  f.querySelector("button[type=submit]").hidden = true; f.querySelector("#f2Cancel").textContent = "Plus tard";
  f.querySelectorAll("[data-cf]").forEach(b => b.onclick = () => { closeForm(); setTimeout(() => captOpen(found[+b.dataset.cf]), 250); });
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) setTimeout(captNotifDrain, 800); });
setTimeout(captNotifDrain, 4000);
// L'appli Android reçoit un partage (« Partager » → Bourselle) : le module natif le transmet ici
window.addEventListener("bourselleShare", e => { const d = e.detail || {}; try { sessionStorage.setItem("bourselle-capture", JSON.stringify({ src: "share", title: d.title || "", text: d.text || "", url: d.url || "" })); } catch (er) {} if (captReady()) { try { sessionStorage.removeItem("bourselle-capture"); } catch (er) {} captOpen(captFrom({ src: "share", ...d })); } });

// ---------- Le guide « Ajouter mes achats automatiquement » ----------
const captIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const captAndroid = () => /android/i.test(navigator.userAgent);
function captGuideOpen() {
  const base = appBase(), SC = (typeof APP_CONFIG !== "undefined" && APP_CONFIG.shortcuts) || {}, P = captNative(), standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  const urlPay = base + "?depense=", urlShare = base + "?partage=1&text=";
  const ios = `<div class="cg-sec"><h4>📲 Apple Pay, automatiquement</h4>
      <p class="hint">À chaque paiement Apple Pay (Uber, un magasin, un site…), l'iPhone ouvre Bourselle avec la dépense déjà remplie. À installer une seule fois.</p>
      ${SC.applePay ? `<a class="btn primary cg-go" href="${esc(SC.applePay)}">⬇️ Ajouter le raccourci en un toucher</a>` : ""}
      <ol class="cg-steps">
        ${SC.applePay ? "" : `<li>Ouvre l'appli <b>Raccourcis</b>, onglet <b>Raccourcis</b>, puis <b>+</b>. Ajoute l'action <b>Ouvrir les URL</b> et colle ce lien : <span class="cg-url">${esc(urlPay)}</span><button type="button" class="linkbtn" data-cgcopy="${esc(urlPay)}">Copier</button>. Juste après « = », insère la variable <b>Montant</b>, puis tape <b>&amp;marchand=</b> et insère <b>Marchand</b>. Nomme-le « Bourselle Apple Pay ».</li>`}
        <li>Onglet <b>Automatisation</b> → <b>Nouvelle automatisation</b> → <b>Transaction</b> (ou <b>Wallet</b>).</li>
        <li>Coche ta carte, puis <b>Exécuter immédiatement</b>.</li>
        <li>Choisis le raccourci « Bourselle Apple Pay ». C'est fini !</li></ol>
      <a class="btn cg-go" href="shortcuts://">Ouvrir l'appli Raccourcis</a></div>
    <div class="cg-sec"><h4>↗️ Partager un achat vers Bourselle</h4>
      <p class="hint">Après un achat en ligne, depuis la confirmation ou l'e-mail : <b>Partager</b> → <b>Bourselle</b>. Le montant et le magasin se remplissent.</p>
      ${SC.share ? `<a class="btn primary cg-go" href="${esc(SC.share)}">⬇️ Ajouter le raccourci de partage</a>` : `<ol class="cg-steps"><li>Dans <b>Raccourcis</b>, crée un raccourci <b>+</b>, ouvre ses réglages ⓘ et active <b>Afficher dans la feuille de partage</b> (texte et URL).</li>
        <li>Ajoute l'action <b>Ouvrir les URL</b> avec : <span class="cg-url">${esc(urlShare)}</span><button type="button" class="linkbtn" data-cgcopy="${esc(urlShare)}">Copier</button> puis insère la variable <b>Entrée du raccourci</b> à la fin. Nomme-le « Bourselle ».</li></ol>`}</div>`;
  const android = P ? `<div class="cg-sec"><h4>🔔 Paiements détectés automatiquement</h4>
      <p class="hint">Bourselle lit, sur ce téléphone seulement, les notifications de tes applis de paiement (PayPal, Lydia, Revolut, Google Wallet, ta banque…) et te propose les achats. Rien n'est envoyé ailleurs.</p>
      <label class="cg-sw"><input type="checkbox" id="cgNotif"${settings.notifCapture ? " checked" : ""}> Proposer les paiements détectés</label>
      <button type="button" class="btn cg-go" id="cgPerm">Autoriser la lecture des notifications</button></div>
    <div class="cg-sec"><h4>↗️ Partager un achat vers Bourselle</h4><p class="hint">Depuis la confirmation de commande ou l'e-mail : <b>Partager</b> → <b>Bourselle</b>.</p></div>`
    : `<div class="cg-sec"><h4>↗️ Partager un achat vers Bourselle</h4>
      <p class="hint">Après un achat, depuis la page de confirmation ou l'e-mail de commande : <b>Partager</b> → <b>Bourselle</b>. Le montant et le magasin se remplissent, tu vérifies et tu valides.</p>
      ${standalone ? `<p class="hint">✓ Bourselle est installée sur ton écran d'accueil : elle apparaît dans la liste de partage.</p>` : `<p class="hint">Pour que Bourselle apparaisse dans la liste, installe-la d'abord : menu ⋮ de Chrome → <b>Installer l'application</b>.</p>`}
      <p class="hint">Bientôt, avec l'appli du Play Store : les paiements de tes applis (PayPal, Lydia, Google Wallet…) détectés tout seuls.</p></div>`;
  const f = openForm(`<div class="f2 cg"><h3>⚡ Ajouter mes achats sans les taper</h3>
    <p class="hint" style="margin:0 0 10px">Sans connexion à ta banque : tout se passe sur ton téléphone, et tu valides chaque dépense.</p>
    ${captIOS() ? ios : captAndroid() ? android : ios + android}</div>`, () => true);
  f.querySelector("button[type=submit]").hidden = true; f.querySelector("#f2Cancel").textContent = "Fermer";
  f.querySelectorAll("[data-cgcopy]").forEach(b => b.onclick = () => { try { navigator.clipboard.writeText(b.dataset.cgcopy); toast("Lien copié"); } catch (e) { toast(b.dataset.cgcopy); } });
  const sw = f.querySelector("#cgNotif"); if (sw) sw.onchange = () => { settings.notifCapture = sw.checked; saveSettings(); };
  const pm = f.querySelector("#cgPerm"); if (pm) pm.onclick = async () => { try { await P.openSettings(); } catch (e) { toast("Réglage indisponible"); } };
}
