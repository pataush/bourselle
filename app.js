
// ---------- Données de base ----------
const TYPES = [
  { id: "depense", label: "Dépense", sign: -1 },
  { id: "rentree", label: "Rentrée", sign: 1 },
  { id: "epargne", label: "Épargne", sign: -1 },
  { id: "invest", label: "Invest.", sign: -1 },
];
const APP_VERSION = "193";
// Vide le cache de l'app et recharge : utile si le téléphone affiche encore une ancienne version.
async function forceUpdate() {
  try { saveNow(); keepPending(); } catch (e) {}
  try { if (typeof lockMark === "function") lockMark(true); } catch (e) {}
  try { const r = await navigator.serviceWorker?.getRegistration(); if (r) await r.update(); } catch (e) {}
  try { for (const k of await caches.keys()) await caches.delete(k); } catch (e) {}
  setTimeout(() => location.reload(), 400);
}
// Mise à jour automatique : au retour sur l'appli (et au démarrage), on regarde si une version plus récente est en ligne.
// Si oui, et que rien n'est en cours (saisie, fenêtre ouverte, enregistrement), on recharge tout de suite ; sinon au prochain retour.
let autoUpdAt = 0, hiddenAt = 0;
async function autoUpdate(force) {
  if (!force && Date.now() - autoUpdAt < 60000) return; autoUpdAt = Date.now();
  if (navigator.webdriver && !localStorage.getItem("bourselle-test-upd")) return;
  let v = 0; try { const t = await (await fetch("sw.js?v=" + Date.now(), { cache: "no-store" })).text(); v = Number((/bourselle-v(\d+)/.exec(t) || [])[1]) || 0; } catch (e) { return; }
  if (!v || v <= Number(APP_VERSION)) return;
  const busy = (typeof dirty !== "undefined" && dirty) || (typeof saving !== "undefined" && saving) || document.querySelector("#sheetRoot.open, #sheet2Root.open, .ob:not([hidden])")
    || (document.activeElement && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName));
  if (busy) { autoUpdAt = 0; return; }   // on réessaiera au prochain retour
  try { const r = await navigator.serviceWorker?.getRegistration(); if (r) await r.update(); } catch (e) {}
  try { if (typeof lockMark === "function") lockMark(true); } catch (e) {}
  try { localStorage.setItem("bourselle-updated", String(v)); } catch (e) {}
  location.reload();
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") { hiddenAt = Date.now(); return; }
  if (hiddenAt && Date.now() - hiddenAt > 5000) autoUpdate(true);
});
window.addEventListener("pageshow", e => { if (e.persisted) autoUpdate(true); });
setTimeout(() => autoUpdate(true), 8000);
// Après une mise à jour : un message bien visible, une fois l'appli affichée (après la connexion et le déverrouillage)
function updNotice() {
  let u = ""; try { u = localStorage.getItem("bourselle-updated") || ""; } catch (e) {}
  if (!u || !store || document.documentElement.classList.contains("locked")) return;
  try { localStorage.removeItem("bourselle-updated"); } catch (e) {}
  setTimeout(() => toast("✨ Bourselle vient de se mettre à jour (version " + u + ")", 5000), 900);
}
// Catégories proposées : aucun montant par défaut (budget 0). « w » n'est pas un budget : c'est le poids d'un foyer type,
// qui sert seulement à répartir un budget quand la personne le demande (premier lancement, « Estimer mes budgets »).
const DEFAULT_SETTINGS = {
  cats: [
    { id: "logement", name: "Logement", budget: 0, w: 900, color: "#1f6b4b", fixe: true },
    { id: "energie", name: "Énergie & eau", budget: 0, w: 120, color: "#3f8f68", fixe: true },
    { id: "telecom", name: "Télécom & abonnements", budget: 0, w: 60, color: "#86bfa0", fixe: true },
    { id: "assurances", name: "Assurances", budget: 0, w: 80, color: "#2c4a3e", fixe: true },
    { id: "credits", name: "Crédits", budget: 0, w: 0, color: "#8a6d3b", fixe: true },
    { id: "courses", name: "Courses", budget: 0, w: 450, color: "#c9a24a", fixe: false },
    { id: "transport", name: "Transport & carburant", budget: 0, w: 150, color: "#e2c374", fixe: false },
    { id: "sante", name: "Santé", budget: 0, w: 40, color: "#c8553d", fixe: false },
    { id: "enfants", name: "Enfants & éducation", budget: 0, w: 100, color: "#b5838d", fixe: false },
    { id: "loisirs", name: "Loisirs & sorties", budget: 0, w: 120, color: "#d98c5f", fixe: false },
    { id: "shopping", name: "Shopping & habillement", budget: 0, w: 80, color: "#5f7d70", fixe: false },
    { id: "maison", name: "Maison & entretien", budget: 0, w: 50, color: "#a5673f", fixe: false },
    { id: "impots", name: "Impôts & taxes", budget: 0, w: 150, color: "#3d4a44", fixe: true },
    { id: "cadeaux", name: "Cadeaux & dons", budget: 0, w: 30, color: "#e6b9a6", fixe: false },
    { id: "divers", name: "Divers", budget: 0, w: 50, color: "#cbc3b1", fixe: false },
  ],
  rentree: ["Salaire", "Prime", "Allocations / aides", "Revenus locatifs", "Remboursement", "Vente", "Autre"],
  epargne: ["Livret A", "LDDS", "LEP", "PEL", "Autre"],
  invest: ["Actions / ETF", "Assurance-vie", "PER", "Immobilier / SCPI", "Crypto", "Autre"],
  warnDays: 60,
};
const DURS = [[6, "6 mois"], [12, "1 an"], [24, "2 ans"], [36, "3 ans"], [60, "5 ans"], [0, "Date précise"]];
function addMonths(iso, n) {
  const [y, m, d] = iso.split("-").map(Number);
  const t = new Date(y, m - 1 + n, 1); const dim = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate();
  t.setDate(Math.min(d, dim));
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
}
function daysUntil(iso) { const a = new Date(iso + "T12:00:00"), b = new Date(todayISO() + "T12:00:00"); return Math.round((a - b) / 86400000); }
function frDate(iso) { return iso ? iso.split("-").reverse().join("/") : ""; }
function warnDays() { return Number(settings.warnDays) > 0 ? Number(settings.warnDays) : 60; }
function garStatus(w) { const d = daysUntil(w.end); return d < 0 ? "exp" : d <= warnDays() ? "soon" : "ok"; }
function garItems() { return allItems().filter(x => x.warranty && x.warranty.end); }
function leftTxt(d) {
  const a = Math.abs(d);
  const unit = a >= 60 ? `${Math.round(a / 30.4)} mois` : `${a} jour${a > 1 ? "s" : ""}`;
  return d < 0 ? `expirée depuis ${unit}` : d === 0 ? "expire aujourd'hui" : `encore ${unit}`;
}
const MOIS = ["janvier","février","mars","avril","mai","juin","juillet","août","septembre","octobre","novembre","décembre"];
const MOIS_C = ["Jan","Fév","Mar","Avr","Mai","Juin","Juil","Août","Sep","Oct","Nov","Déc"];

// ---------- État ----------
let settings = clone(DEFAULT_SETTINGS);
let months = {};          // "2026-11" -> { items: { id: tx } }
let tab = (() => { try { if (navigator.webdriver) return localStorage.getItem("bourselle-test-tab") || "mois"; } catch (e) {} return "home"; })();   // les tests automatiques démarrent sur Budget
const now = new Date();
let cur = { y: now.getFullYear(), m: now.getMonth() + 1 };
let store = null;         // adaptateur de stockage (voir storage.js)
let assets = null;        // = store quand il accepte les factures
let subs = {};            // abonnements
let debts = {};           // dettes
let recs = {};            // opérations automatiques
let goals = {};           // objectifs d'épargne
let groups = {};          // dépenses partagées
let tontines = {};        // tontines
let trips = {};           // déplacements (indemnités kilométriques) des notes de frais
let patri = {};           // patrimoine : biens et historique du patrimoine net (voir patrimoine.js)
let accounts = {};        // comptes (courant, épargne, espèces…) et leur solde de départ (voir accounts.js)

function clone(o) { return JSON.parse(JSON.stringify(o)); }
function ym(y, m) { return `${y}-${String(m).padStart(2, "0")}`; }
function todayISO() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; }
// Devise du budget (Réglages › Langue et devise) : tous les montants sont affichés dans cette devise.
const APP_CURRENCIES = [["EUR", "Euro (€)"], ["XOF", "Franc CFA BCEAO (Afrique de l'Ouest)"], ["XAF", "Franc CFA BEAC (Afrique centrale)"], ["USD", "Dollar américain ($)"],
  ["GBP", "Livre sterling (£)"], ["CAD", "Dollar canadien"], ["CHF", "Franc suisse"], ["MAD", "Dirham marocain"], ["DZD", "Dinar algérien"], ["TND", "Dinar tunisien"],
  ["GNF", "Franc guinéen"], ["CDF", "Franc congolais"], ["HTG", "Gourde haïtienne"], ["NGN", "Naira"], ["GHS", "Cedi"], ["KMF", "Franc comorien"], ["MGA", "Ariary"],
  ["JPY", "Yen japonais"], ["CNY", "Yuan chinois"], ["INR", "Roupie indienne"], ["AUD", "Dollar australien"], ["NZD", "Dollar néo-zélandais"], ["SEK", "Couronne suédoise"], ["NOK", "Couronne norvégienne"], ["DKK", "Couronne danoise"], ["PLN", "Zloty polonais"], ["CZK", "Couronne tchèque"], ["HUF", "Forint hongrois"], ["RON", "Leu roumain"], ["TRY", "Livre turque"], ["RUB", "Rouble russe"], ["BRL", "Real brésilien"], ["MXN", "Peso mexicain"], ["ARS", "Peso argentin"], ["ZAR", "Rand sud-africain"], ["EGP", "Livre égyptienne"], ["KES", "Shilling kényan"], ["UGX", "Shilling ougandais"], ["TZS", "Shilling tanzanien"], ["RWF", "Franc rwandais"], ["BIF", "Franc burundais"], ["ETB", "Birr éthiopien"], ["CVE", "Escudo cap-verdien"], ["MRU", "Ouguiya mauritanien"], ["MUR", "Roupie mauricienne"], ["AED", "Dirham des Émirats"], ["SAR", "Riyal saoudien"], ["QAR", "Riyal qatari"], ["KWD", "Dinar koweïtien"], ["ILS", "Shekel israélien"], ["LBP", "Livre libanaise"], ["SGD", "Dollar de Singapour"], ["HKD", "Dollar de Hong Kong"], ["KRW", "Won sud-coréen"], ["THB", "Baht thaïlandais"], ["VND", "Dông vietnamien"], ["PHP", "Peso philippin"], ["XPF", "Franc pacifique (CFP)"]];
const NO_CENTS = ["XOF", "XAF", "GNF", "CDF", "KMF", "MGA", "JPY", "UGX", "RWF", "BIF", "LBP", "KRW", "VND", "XPF"];
let fmt, fmt0;
function appLocale() { const c = (typeof settings !== "undefined" && settings && settings.currency) || "EUR"; return window.LANG === "en" ? (c === "USD" ? "en-US" : "en-GB") : "fr-FR"; }
function applyCurrency() {
  const c = (typeof settings !== "undefined" && settings && settings.currency) || "EUR", z = NO_CENTS.includes(c);
  try { fmt = new Intl.NumberFormat(appLocale(), { style: "currency", currency: c, minimumFractionDigits: z ? 0 : 2, maximumFractionDigits: z ? 0 : 2 }); }
  catch (e) { fmt = new Intl.NumberFormat(appLocale(), { style: "currency", currency: "EUR" }); }
  fmt0 = new Intl.NumberFormat(appLocale(), { style: "currency", currency: fmt.resolvedOptions().currency, maximumFractionDigits: 0 });
  const sp = document.querySelector(".amount span"); if (sp) sp.textContent = curSym();
}
function curSym() { try { return (fmt.formatToParts(1).find(p => p.type === "currency") || {}).value || "€"; } catch (e) { return "€"; } }
applyCurrency();
function baseCurrency() { return (typeof settings !== "undefined" && settings && settings.currency) || "EUR"; }
function curSymOf(c) { try { return (new Intl.NumberFormat(appLocale(), { style: "currency", currency: c }).formatToParts(1).find(p => p.type === "currency") || {}).value || c; } catch (e) { return c; } }

// Devise proposée selon la région de l'appareil : fuseau horaire (où l'on est) puis région de la langue (ex. fr-SN).
const CC_CUR = { FR: "EUR", BE: "EUR", LU: "EUR", MC: "EUR", DE: "EUR", AT: "EUR", IT: "EUR", ES: "EUR", PT: "EUR", NL: "EUR", IE: "EUR", FI: "EUR", GR: "EUR", SK: "EUR", SI: "EUR", EE: "EUR", LV: "EUR", LT: "EUR", MT: "EUR", CY: "EUR", HR: "EUR", AD: "EUR", RE: "EUR", GP: "EUR", MQ: "EUR", GF: "EUR", YT: "EUR", PM: "EUR", BL: "EUR", MF: "EUR",
  SN: "XOF", CI: "XOF", ML: "XOF", BF: "XOF", NE: "XOF", TG: "XOF", BJ: "XOF", GW: "XOF", CM: "XAF", GA: "XAF", CG: "XAF", CF: "XAF", TD: "XAF", GQ: "XAF",
  US: "USD", PR: "USD", EC: "USD", SV: "USD", PA: "USD", GB: "GBP", CA: "CAD", CH: "CHF", LI: "CHF", MA: "MAD", DZ: "DZD", TN: "TND", GN: "GNF", CD: "CDF", HT: "HTG", NG: "NGN", GH: "GHS", KM: "KMF", MG: "MGA",
  JP: "JPY", CN: "CNY", IN: "INR", AU: "AUD", NZ: "NZD", SE: "SEK", NO: "NOK", DK: "DKK", PL: "PLN", CZ: "CZK", HU: "HUF", RO: "RON", TR: "TRY", RU: "RUB", BR: "BRL", MX: "MXN", AR: "ARS", ZA: "ZAR", EG: "EGP",
  KE: "KES", UG: "UGX", TZ: "TZS", RW: "RWF", BI: "BIF", ET: "ETB", CV: "CVE", MR: "MRU", MU: "MUR", AE: "AED", SA: "SAR", QA: "QAR", KW: "KWD", IL: "ILS", LB: "LBP", SG: "SGD", HK: "HKD", KR: "KRW", TH: "THB", VN: "VND", PH: "PHP", NC: "XPF", PF: "XPF", WF: "XPF" };
const TZ_CC = { Paris: "FR", Brussels: "BE", Luxembourg: "LU", Monaco: "MC", Berlin: "DE", Vienna: "AT", Rome: "IT", Madrid: "ES", Lisbon: "PT", Amsterdam: "NL", Dublin: "IE", Helsinki: "FI", Athens: "GR", Bratislava: "SK", Ljubljana: "SI", Tallinn: "EE", Riga: "LV", Vilnius: "LT", Malta: "MT", Nicosia: "CY", Zagreb: "HR", Andorra: "AD",
  Reunion: "RE", Guadeloupe: "GP", Martinique: "MQ", Cayenne: "GF", Mayotte: "YT", Miquelon: "PM",
  Dakar: "SN", Abidjan: "CI", Bamako: "ML", Ouagadougou: "BF", Niamey: "NE", Lome: "TG", "Porto-Novo": "BJ", Bissau: "GW", Douala: "CM", Libreville: "GA", Brazzaville: "CG", Bangui: "CF", Ndjamena: "TD", Malabo: "GQ",
  London: "GB", Zurich: "CH", Vaduz: "LI", Casablanca: "MA", "El_Aaiun": "MA", Algiers: "DZ", Tunis: "TN", Conakry: "GN", Kinshasa: "CD", Lubumbashi: "CD", "Port-au-Prince": "HT", Lagos: "NG", Accra: "GH", Comoro: "KM", Antananarivo: "MG",
  Tokyo: "JP", Shanghai: "CN", Kolkata: "IN", Calcutta: "IN", Auckland: "NZ", Stockholm: "SE", Oslo: "NO", Copenhagen: "DK", Warsaw: "PL", Prague: "CZ", Budapest: "HU", Bucharest: "RO", Istanbul: "TR", Moscow: "RU",
  Johannesburg: "ZA", Cairo: "EG", Nairobi: "KE", Kampala: "UG", "Dar_es_Salaam": "TZ", Kigali: "RW", Bujumbura: "BI", "Addis_Ababa": "ET", "Cape_Verde": "CV", Nouakchott: "MR", Mauritius: "MU", Dubai: "AE", Riyadh: "SA", Qatar: "QA", Kuwait: "KW",
  Jerusalem: "IL", "Tel_Aviv": "IL", Beirut: "LB", Singapore: "SG", "Hong_Kong": "HK", Seoul: "KR", Bangkok: "TH", "Ho_Chi_Minh": "VN", Saigon: "VN", Manila: "PH", Noumea: "NC", Tahiti: "PF", Wallis: "WF",
  "Puerto_Rico": "PR", "Mexico_City": "MX", Cancun: "MX", Monterrey: "MX", Tijuana: "MX", "Sao_Paulo": "BR", Bahia: "BR", Fortaleza: "BR", Recife: "BR", Manaus: "BR", Belem: "BR", "Buenos_Aires": "AR", Cordoba: "AR" };
function regionCurrency() {
  const ok = c => c && APP_CURRENCIES.some(x => x[0] === c);
  let tz = ""; try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (e) {}
  const city = tz.split("/").pop();
  let tzCur = CC_CUR[TZ_CC[city]];
  if (!tzCur) {
    if (/^(Australia)\//.test(tz)) tzCur = "AUD";
    else if (/^America\/(Toronto|Vancouver|Montreal|Halifax|Winnipeg|Edmonton|Regina|St_Johns|Moncton|Whitehorse|Yellowknife|Iqaluit)/.test(tz)) tzCur = "CAD";
    else if (/^(America\/(New_York|Chicago|Denver|Los_Angeles|Phoenix|Anchorage|Detroit|Boise|Indiana|Kentucky|North_Dakota|Menominee|Juneau|Sitka|Nome|Adak)|Pacific\/Honolulu|US\/)/.test(tz)) tzCur = "USD";
  }
  let langCur = null;
  for (const l of navigator.languages || [navigator.language || ""]) { const m = /-([A-Za-z]{2})\b/.exec(l || ""); if (m && ok(CC_CUR[m[1].toUpperCase()])) { langCur = CC_CUR[m[1].toUpperCase()]; break; } }
  // Africa/Abidjan et Africa/Lagos servent aussi à plusieurs pays voisins : la région de la langue départage.
  if ((city === "Abidjan" || city === "Lagos") && langCur && !["EUR", "USD", "GBP"].includes(langCur)) return langCur;
  if (ok(tzCur)) return tzCur;
  if (ok(langCur)) return langCur;
  return window.LANG === "en" ? "USD" : "EUR";
}

// ---------- Taux de change ----------
// Taux = nombre d'unités de la devise étrangère pour 1 unité de la devise du budget.
// Parités fixes (franc CFA, franc comorien ↔ euro) ; sinon taux du jour (ExchangeRate-API, Frankfurter en secours),
// gardé sur l'appareil une journée, et le dernier taux utilisé en dernier recours.
const FX_PEG = { XOF: 655.957, XAF: 655.957, KMF: 491.96775, CVE: 110.265, XPF: 119.33174 };
function fxFixed(cur, base) {
  if (cur === base) return 1;
  const pe = c => c === "EUR" ? 1 : FX_PEG[c];
  return pe(cur) && pe(base) ? pe(cur) / pe(base) : 0;
}
const FX_KEY = "bourselle-fx";
function fxCache() { try { return JSON.parse(localStorage.getItem(FX_KEY) || "null"); } catch (e) { return null; } }
let fxLoading = null;
async function fxLoad(force) {
  const base = baseCurrency(), c = fxCache();
  if (!force && c && c.base === base && c.day === todayISO()) return c;
  if (fxLoading) return fxLoading;
  fxLoading = (async () => {
    const sources = [
      async () => { const r = await (await fetch(`https://open.er-api.com/v6/latest/${base}`)).json(); if (r.result !== "success") throw 0; return { rates: r.rates, src: "ExchangeRate-API", url: "https://www.exchangerate-api.com", at: (r.time_last_update_utc || "") }; },
      async () => { const r = await (await fetch(`https://api.frankfurter.dev/v1/latest?from=${base}`)).json(); if (!r.rates) throw 0; return { rates: r.rates, src: "Frankfurter (BCE)", url: "https://frankfurter.dev", at: r.date || "" }; },
    ];
    for (const get of sources) {
      try { const d = await Promise.race([get(), new Promise((_, rej) => setTimeout(() => rej(0), 6000))]); const v = { base, day: todayISO(), ...d }; try { localStorage.setItem(FX_KEY, JSON.stringify(v)); } catch (e) {} return v; }
      catch (e) {}
    }
    return c && c.base === base ? c : null;   // hors ligne : derniers taux connus
  })();
  try { return await fxLoading; } finally { fxLoading = null; }
}
// { rate, src, live } pour une devise, ou null si inconnue
async function fxRate(cur) {
  const base = baseCurrency(), fx = fxFixed(cur, base);
  if (fx) return { rate: fx, src: "fixe" };
  const c = await fxLoad();
  if (c && c.rates && c.rates[cur]) return { rate: c.rates[cur], src: c.src, url: c.url, live: c.day === todayISO() };
  const last = (settings.fxLast || {})[cur];
  return last ? { rate: last, src: "dernier" } : null;
}
// Taux à une date passée (BCE via Frankfurter), pour les notes de frais. { rate, src:"hist", day } ou null
const FXH_KEY = "bourselle-fx-hist";
async function fxRateAt(cur, day) {
  const base = baseCurrency(), fx = fxFixed(cur, base);
  if (fx) return { rate: fx, src: "fixe" };
  const k = `${base}|${cur}|${day}`;
  let m = {}; try { m = JSON.parse(localStorage.getItem(FXH_KEY) || "{}"); } catch (e) {}
  if (m[k]) return { rate: m[k][0], src: "hist", day: m[k][1], url: "https://frankfurter.dev" };
  try {
    const r = await Promise.race([fetch(`https://api.frankfurter.dev/v1/${day}?from=${base}&to=${cur}`).then(x => x.json()), new Promise((_, rej) => setTimeout(() => rej(0), 6000))]);
    const v = r && r.rates && r.rates[cur];
    if (!(v > 0)) return null;
    m[k] = [v, r.date || day]; const ks = Object.keys(m); if (ks.length > 300) delete m[ks[0]];
    try { localStorage.setItem(FXH_KEY, JSON.stringify(m)); } catch (e) {}
    return { rate: v, src: "hist", day: r.date || day, url: "https://frankfurter.dev" };
  } catch (e) { return null; }
}
// Recalcule le taux automatique (note de frais : date du ticket) si l'utilisateur ne l'a pas saisi lui-même
function fxAuto() {
  if (!form || !form.ocur || form.ocur === baseCurrency() || form.orateManual) return;
  form.orate = ""; drawFx(true);
}
function numStr(v) { return window.LANG === "en" ? String(v) : String(v).replace(".", ","); }
function fxRound(r) { return r >= 100 ? Math.round(r * 1000) / 1000 : r >= 1 ? Math.round(r * 10000) / 10000 : Math.round(r * 1e6) / 1e6; }
function eur(v, round) { return (round ? fmt0 : fmt).format(v || 0); }
function esc(s) { return String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
// Suppression d'une catégorie : les opérations, abonnements et opérations automatiques qui l'utilisent passent dans une autre.
function catUses(id) {
  let n = 0;
  for (const d of Object.values(months)) for (const t of Object.values(d.items || {})) if (t.type === "depense" && t.cat === id) n++;
  for (const x of Object.values(subs)) if (x.cat === id) n++;
  for (const r of Object.values(recs)) if (r.type === "depense" && r.cat === id) n++;
  return n;
}
function moveCat(from, to) {
  for (const d of Object.values(months)) for (const t of Object.values(d.items || {})) if (t.type === "depense" && t.cat === from) t.cat = to;
  for (const x of Object.values(subs)) if (x.cat === from) x.cat = to;
  for (const r of Object.values(recs)) if (r.type === "depense" && r.cat === from) r.cat = to;
}
function defCat(id) { return settings.cats.some(c => c.id === id) ? id : (settings.cats[0] || { id }).id; }
function deleteCat(i) {
  const c = settings.cats[i]; if (!c) return;
  if (settings.cats.length < 2) { toast("Garde au moins une catégorie."); return; }
  const n = catUses(c.id), others = settings.cats.filter(x => x.id !== c.id);
  const f = openForm(`<div class="f2"><h3>Supprimer « ${esc(c.name)} » ?</h3>
    ${n ? `<p class="hint" style="margin-top:0">${n} élément${n > 1 ? "s utilisent" : " utilise"} cette catégorie (dépenses, abonnements, opérations automatiques).</p>
      <label class="lbl" for="catTo">Les déplacer vers</label><select class="field" id="catTo">${others.map(o => `<option value="${esc(o.id)}">${esc(o.name)}</option>`).join("")}</select>`
      : `<p class="hint" style="margin-top:0">Aucune opération n'utilise cette catégorie.</p>`}</div>`, () => {
    if (n) { const to = document.getElementById("catTo").value; moveCat(c.id, to); saveMonth(); saveSubs(); saveRecs(); }
    settings.cats = settings.cats.filter(x => x.id !== c.id);
    saveSettings(); render(); toast(`Catégorie « ${c.name} » supprimée`);
  });
  const sb = f.querySelector("button[type=submit]"); sb.textContent = "Supprimer"; sb.classList.remove("primary"); sb.classList.add("danger");
}
// ---------- Budgets : estimer, repartir de zéro, remettre les catégories proposées ----------
// Estimation : moyenne de ce qui a été dépensé par catégorie sur les 3 derniers mois complets (arrondie à 5) ;
// sans historique, le budget proposé par défaut. Ça marche aussi avec des catégories créées soi-même.
function budEstimateValues() {
  const n = new Date(), sums = {}; let months0 = 0;
  for (let i = 1; i <= 3; i++) { const d = new Date(n.getFullYear(), n.getMonth() - i, 1), L = itemsOf(d.getFullYear(), d.getMonth() + 1); if (!L.length) continue; months0++;
    for (const [k, v] of Object.entries(totals(L).byCat)) sums[k] = (sums[k] || 0) + v; }
  return { months: months0, val: c => { if (months0 && sums[c.id]) return Math.max(5, Math.round(sums[c.id] / months0 / 5) * 5); return 0; } };   // sans dépenses enregistrées : aucune somme proposée
}
function budEstimate() {
  if (!budEstimateValues().months) {
    const f = openForm(`<div class="f2"><h3>✨ Estimer mes budgets</h3><p style="margin:0">Enregistre d'abord tes dépenses d'un mois (ou importe un relevé) : Bourselle calculera tes budgets d'après ce que tu dépenses vraiment.</p></div>`, () => true);
    f.querySelector("button[type=submit]").textContent = "OK"; f.querySelector("#f2Cancel").hidden = true; return;
  }
  const E = budEstimateValues(), rows = settings.cats.map(c => ({ c, v: E.val(c) }));
  const f = openForm(`<div class="f2"><h3>✨ Estimer mes budgets</h3><p class="hint" style="margin-top:0">${E.months ? `D'après tes dépenses des ${E.months > 1 ? E.months + " derniers mois" : "dernier mois"} (moyenne par catégorie).` : "Pas encore assez de dépenses : voici des montants de départ, à ajuster."}</p>
    <div class="bud-est">${rows.map((r, i) => `<label><input type="checkbox" data-be="${i}" checked><span>${esc(r.c.name)}</span><b class="num">${esc(eur(r.v, true))}</b><small>${r.c.budget ? "actuel " + esc(eur(r.c.budget, true)) : ""}</small></label>`).join("")}</div>
    <p class="hint">Total : <b class="num">${esc(eur(rows.reduce((a, r) => a + r.v, 0), true))}</b> par mois.</p></div>`, () => {
    f.querySelectorAll("[data-be]").forEach(cb => { if (cb.checked) rows[+cb.dataset.be].c.budget = rows[+cb.dataset.be].v; });
    saveSettings(); render(); toast("Budgets mis à jour");
  });
  f.querySelector("button[type=submit]").textContent = "Appliquer";
}
function budRestore() {
  const miss = DEFAULT_SETTINGS.cats.filter(d => !settings.cats.some(c => c.id === d.id));
  if (!miss.length) { toast("Toutes les catégories proposées sont déjà là."); return; }
  for (const d of miss) settings.cats.push({ ...clone(d), name: window.LANG === "en" && window.TEN ? TEN(d.name) : d.name });
  saveSettings(); render(); toast(`${miss.length} catégorie${miss.length > 1 ? "s" : ""} remise${miss.length > 1 ? "s" : ""}`);
}
function budClear() {
  const used = settings.cats.filter(c => catUses(c.id)), unused = settings.cats.length - used.length;
  const f = openForm(`<div class="f2"><h3>Tout effacer ?</h3><p class="hint" style="margin-top:0">Tous les montants de budget passent à zéro${unused ? ` et les ${unused} catégorie${unused > 1 ? "s" : ""} sans opération ${unused > 1 ? "sont supprimées" : "est supprimée"}` : ""}. Tu pourras ensuite créer tes propres catégories.</p>
    ${used.length ? `<p class="hint">Gardées car déjà utilisées : ${esc(used.map(c => c.name).join(", "))}.</p>` : ""}
    <p class="hint">Tu pourras retrouver des estimations à tout moment avec « ✨ Estimer mes budgets » ou « ↺ Catégories proposées ».</p></div>`, () => {
    let keep = used.length ? used : [{ id: "divers", name: window.LANG === "en" ? "Other" : "Divers", color: "#cbc3b1", fixe: false }];
    settings.cats = keep.map(c => ({ ...c, budget: 0 }));
    saveSettings(); render(); toast("Budgets effacés");
  });
  const sb = f.querySelector("button[type=submit]"); sb.textContent = "Tout effacer"; sb.classList.remove("primary"); sb.classList.add("danger");
}
function homeMoreOpen(v) {
  if (v === undefined) { try { return localStorage.getItem("bourselle-home-more") === "1"; } catch (e) { return false; } }
  try { localStorage.setItem("bourselle-home-more", v ? "1" : "0"); } catch (e) {} return v;
}
// Menu du profil (touche la pastille en haut à gauche) : infos, tag, raccourcis
// Toucher la photo ouvre toujours quelque chose : si le menu plante (réglage ancien, donnée inattendue), on ouvre les Paramètres.
function showProfileMenu() {
  try { showProfileMenu0(); }
  catch (e) { console.warn(e); try { closeForm(); } catch (e2) {} switchTab("reglages"); }
}
function showProfileMenu0() {
  if (!store) { switchTab("reglages"); return; }
  const u = store.user ? store.user() : {}, local = store.id === "local", soc = typeof socOn === "function" && socOn();
  const theme0 = applyTheme.cur || "auto", dark = (theme0 === "auto" ? (window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light") : theme0) === "dark";
  const push = typeof pushOn === "function" && pushOn();
  const I = p => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
  const IC = {
    moon: I('<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>'), bell: I('<path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/>'),
    leaf: I('<path d="M4 20c0-9 6-15 16-16-1 10-7 16-16 16z"/><path d="M4 20l8-8"/>'), user: I('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18.5 14.8c1.6.9 2.6 2.6 3 5.2"/>'),
    card: I('<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M6 15h4"/>'), globe: I('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9s1.3-6.3 3.8-9z"/>'),
    folder: I('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>'), msg: I('<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>'),
    pal: I('<circle cx="13.5" cy="6.5" r="1.5"/><circle cx="17.5" cy="10.5" r="1.5"/><circle cx="8.5" cy="7.5" r="1.5"/><circle cx="6.5" cy="12.5" r="1.5"/><path d="M12 2a10 10 0 0 0 0 20c1.1 0 2-.9 2-2 0-.5-.2-1-.5-1.3-.3-.4-.5-.8-.5-1.3 0-1.1.9-2 2-2h2.4A5.6 5.6 0 0 0 22 10c0-4.4-4.5-8-10-8z"/>'),
    img: I('<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="M21 15l-5-5L5 21"/>'),
    bank: I('<path d="M3 10l9-6 9 6"/><path d="M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18"/>'),
    gear: I('<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>'),
    qr: I('<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3M21 14v7h-7"/>'),
    copy: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>' };
  const sq = (ic, col) => `<span class="pmx-sq" style="background:color-mix(in srgb, ${col} 15%, transparent);color:${col}" aria-hidden="true">${IC[ic] || ""}</span>`;
  const sw = (id, ic, col, label, on, sub) => `<button type="button" class="pmx-r" id="${id}" role="switch" aria-checked="${on}">${sq(ic, col)}<b>${esc(label)}${sub ? `<small>${esc(sub)}</small>` : ""}</b><span class="pmx-sw" aria-hidden="true"></span></button>`;
  const go = (id, ic, col, label, val) => `<button type="button" class="pmx-r" id="${id}">${sq(ic, col)}<b>${esc(label)}</b>${val ? `<span class="pmx-v">${esc(val)}</span>` : ""}<span class="pmx-chev" aria-hidden="true">›</span></button>`;
  const nC = (settings.contacts || []).length;
  const f = openForm(`<div class="f2 pmx">
    <div class="pmx-top"><button type="button" class="pmx-av" id="pmAv" aria-label="Changer mon avatar">${esc((document.getElementById("avatar").dataset.init || "B"))}<span class="pmx-cam" aria-hidden="true">📷</span></button>
      <b>${esc(u.name || "Mon compte")}</b><small>${esc(u.email || (local ? "Données gardées sur cet appareil" : ""))}${!local && store.label ? " · " + esc(store.label) : ""}${typeof isPlus === "function" && isPlus() ? " · Bourselle Plus" : ""}</small>
      ${soc && SOC.tag ? `<div class="pmx-tag"><button type="button" id="pmCopy" title="Toucher pour copier"><span class="num">@${esc(SOC.tag)}</span><small>${IC.copy} <span class="pm-copyhint">Copier</span></small></button><button type="button" id="pmQr" aria-label="Mon QR code">${IC.qr} QR code</button></div>` : ""}</div>
    ${typeof funTierView === "function" ? (() => { const V = funTierView(), on = V.list.filter(b => b.on); return `<button type="button" class="pmx-bdg" id="pmBdg"><span>${on.length ? on.map(b => b.ic).join("") : "🏅"}</span><small>Palier ${V.cur + 1} · ${V.on} / ${V.list.length} badges${V.done ? " · 🎁" : ""} ›</small></button>`; })() : ""}
    ${local ? `<button type="button" class="btn primary pmx-acc" id="pmAccount">Connecter un compte<small>Google ou Microsoft : tes données sont gardées</small></button>` : ""}
    <div class="pmx-cap">Préférences</div>
    <div class="pmx-sec">
      ${sw("pmDark", "moon", "#3b4a6b", "Mode sombre", dark)}
      ${typeof FUN_THEMES !== "undefined" ? go("pmTheme", "pal", "var(--green)", "Thème et fond d'écran", (FUN_THEMES[settings.pal] || FUN_THEMES.vert)[0] + (typeof FUN_BG !== "undefined" ? " · " + String(FUN_BG[settings.homeBg || "auto"] || "Aucun").split(" ")[0] : "")) : ""}
      ${soc ? sw("pmPush", "bell", "#e67e22", "Notifications", push) : ""}
      ${sw("pmFull", "leaf", "#2e8a5b", "Toutes les fonctions", !isSimple(), "Notes de frais, patrimoine, garanties…")}
    </div>
    <div class="pmx-cap">Mon compte</div>
    <div class="pmx-sec">
      ${go("pmImport", "bank", "#1d5f86", "Importer un relevé", "CSV, OFX, PDF")}
      ${soc ? go("pmContacts", "user", "#1f6b4b", "Mes contacts", String(nC)) : ""}
      ${soc ? go("pmPay", "card", "#0070ba", "Moyens de paiement", "IBAN, PayPal…") : ""}
      ${go("pmLang", "globe", "#6b5bd6", window.LANG === "en" ? "Language" : "Langue", window.LANG === "en" ? "English" : "Français")}
    </div>
    <div class="pmx-sec">
      ${go("pmFb", "msg", "#c9a24a", "Une suggestion, un problème ?")}
      ${go("pmSettings", "gear", "#5d6d7e", "Paramètres")}
    </div></div>`, () => true);
  f.querySelector("button[type=submit]").hidden = true; f.querySelector("#f2Cancel").textContent = "Fermer";
  const on = (id, fn) => { const b = f.querySelector("#" + id); if (b) b.onclick = fn; };
  const setSw = (id, v) => { const b = f.querySelector("#" + id); if (b) b.setAttribute("aria-checked", String(!!v)); };
  on("pmDark", () => { const d = f.querySelector("#pmDark").getAttribute("aria-checked") !== "true"; try { localStorage.setItem("bourselle-theme", d ? "dark" : "light"); } catch (e) {} applyTheme.cur = applyTheme(d ? "dark" : "light"); setSw("pmDark", d); render(); });
  on("pmPush", async () => { const want = !pushOn(); setSw("pmPush", want); await (want ? enablePush() : disablePush()); setSw("pmPush", pushOn()); });
  on("pmFull", () => { const full = isSimple(); setMode(full ? "complete" : "simple"); setSw("pmFull", !isSimple()); });
  on("pmPay", () => { closeForm(); setTimeout(() => editPay({ methods: true }), 250); });
  on("pmCopy", () => { const done = () => { toast(`@${SOC.tag} copié`); const h = f.querySelector(".pm-copyhint"); if (h) { h.textContent = "Copié ✓"; setTimeout(() => { h.textContent = "Copier"; }, 1800); } };
    try { navigator.clipboard.writeText("@" + SOC.tag).then(done).catch(() => toast("@" + SOC.tag)); } catch (e) { toast("@" + SOC.tag); } });
  on("pmQr", () => { closeForm(); socShowQr(); });
  // Mes contacts : la carte « Mes contacts Bourselle » des Paramètres, ouverte et en haut de l'écran
  on("pmContacts", () => { closeForm(); setTimeout(() => { if (typeof pfGoto === "function") pfGoto("Mes contacts Bourselle"); else switchTab("reglages"); }, 200); });
  on("pmLang", () => { closeForm(); if (typeof setLang === "function") setLang(window.LANG === "en" ? "fr" : "en"); });
  on("pmFolder", () => { window.open(store.folderUrl(), "_blank", "noopener"); });
  on("pmSettings", () => { closeForm(); switchTab("reglages"); });
  on("pmAccount", () => { closeForm(); switchTab("reglages"); setTimeout(() => document.getElementById("linkGoogle")?.closest(".card")?.scrollIntoView({ block: "start", behavior: "smooth" }), 120); });
  on("pmFb", () => { closeForm(); setTimeout(() => fbOpen(), 250); });
  { const pa = f.querySelector("#pmAv"); if (pa && typeof avPaint === "function") { const cam = pa.querySelector(".pmx-cam"); avPaint(pa); if (cam && !pa.contains(cam)) pa.appendChild(cam); } }
  on("pmAv", () => { closeForm(); setTimeout(() => avPick(), 250); });
  on("pmBdg", () => { closeForm(); setTimeout(() => funBadgesOpen(), 250); });
  on("pmTheme", () => { closeForm(); setTimeout(() => funThemeOpen(), 250); });
  on("pmNotif", () => { closeForm(); setTimeout(() => notifCheck(), 250); });
  on("pmImport", () => { closeForm(); setTimeout(() => { if (tab !== "mois") switchTab("mois"); startImport(); }, 250); });
  on("pmBg", () => { closeForm(); setTimeout(() => funBgOpen(), 250); });
}
// Alertes regroupées derrière la cloche.
// Chaque alerte a une clé stable (k) : « Gérer » emmène à l'endroit concerné ; ✕ la masque (choix gardé dans les réglages,
// donc sur tous les appareils). Une alerte disparaît d'elle-même quand le problème est réglé (dette acceptée, cotisation
// versée, budget revu…). Les alertes masquées qui n'existent plus sont oubliées.
const alertsOff = () => (settings.alertsOff = settings.alertsOff && typeof settings.alertsOff === "object" ? settings.alertsOff : {});
function alertsAll() {
  const L = [], add = (id, tab, label, items, open) => { if (items.length && (subAllowed(tab) || open)) L.push({ id, tab, label, items, open }); };
  try {
    const mk = cur.y + "-" + String(cur.m).padStart(2, "0");
    if (typeof SOC !== "undefined" && (SOC.reminders || []).length) add("rem", "accueil", "Rappels reçus", SOC.reminders.filter(r => !remResolved(r)).map(r => ({ k: "rem:" + r.id, rem: r.id, t: `${r.from || "Quelqu'un"} : ${r.msg || `merci de régler ${fmtCur(r.amt, r.cur)}`}`, s: `${r.title || ""}${r.amt ? " · " + fmtCur(r.amt, r.cur) : ""} · ${agoText(r.at)}`, warn: !!r.warn, g: r.kind === "g" ? r.ref : "", deal: r.kind === "d" ? r.ref : "", chal: r.kind === "chal" ? r.ref : "", act: r.kind === "act" ? r.ref : "", addTag: r.kind === "contact" ? r.ref : "", go: r.kind === "chal" ? "Voir" : r.kind === "contact" ? "Ajouter" : "Régler" })), true);
    if (typeof BPLANS !== "undefined") {
      add("sqinv", "bons", "Invitations bons plans", BPLANS.filter(o => o.squad && o.squad.st === "inv" && !o.squad.expired).map(o => ({ k: `sq:${o.squad.sid}`, offer: o.id, t: `${o.emoji} ${o.partner} · ${o.title}`, s: `${favFirst(o.squad.ownerName)} t'invite · ${o.squad.in} sur ${o.squad.n}`, go: "Voir" })), true);
      if (OFF_ADMIN) add("leads", "bons", "Demandes des marques", OFF_LEADS.map(l => ({ k: `lead:${l.id}`, leads: 1, t: l.company, s: (l.draft ? "📝 Offre à valider · " : "") + l.offer.slice(0, 70), go: "Voir" })), true);
    }
    if (typeof DMS !== "undefined") add("dm", "accueil", "Messages", DMS.filter(t => t.unread).map(t => ({ k: `dm:${chatKey(t)}:${t.last.id}`, dm: t.tag || "", gc: t.gid || "", t: `${chatTitle(t)} · ${t.unread} message${t.unread > 1 ? "s" : ""}`, s: t.last.kind === "idea" ? "💡 " + t.last.idea.title : (t.last.text || "").slice(0, 70), go: "Répondre" })), true);
    if (typeof ACTS !== "undefined") add("act", "accueil", "Activités ensemble", ACTS.filter(a => a.status === "open").flatMap(a => {
      const me = a.members.find(m => m.id === a.me), out = [];
      if (a.invited) out.push({ k: "actinv:" + a.id, act: a.id, t: `${a.emoji} ${a.title}`, s: `${a.ownerName} te propose de participer`, go: "Voir" });
      else if (me && !a.owner && me.st === "due") out.push({ k: "actdue:" + a.id, act: a.id, t: `${a.emoji} ${a.title}`, s: `Ta part : ${fmtCur(me.share, a.cur)} à verser à ${a.ownerName}`, go: "Payer" });
      if (a.owner) for (const m of a.members.filter(m => m.st === "sent")) out.push({ k: `actok:${a.id}:${m.id}`, act: a.id, t: `${a.emoji} ${a.title}`, s: `${m.name} dit avoir versé ${fmtCur(m.share, a.cur)} : confirme à réception`, go: "Confirmer" });
      return out; }), true);
    if (typeof SOC !== "undefined") add("reqin", "dettes", "Demandes de paiement reçues", (SOC.in || []).filter(c => c.kind === "req" && !["settled", "cancelled", "declined"].includes(c.status) && !reqPend(c)).map(c => ({ k: "reqin:" + c.id, t: `${c.fromName || "@" + c.from} te demande ${socMoney({ ...c, amount: reqLeft(c) })}`, s: c.name || "", reqpay: c.id, go: "Payer" })), true);
    if (typeof SOC !== "undefined") add("reqok", "accueil", "Paiements à confirmer", (SOC.out || []).filter(c => reqPend(c)).map(c => ({ k: "reqok:" + c.id, t: `${c.to ? "@" + c.to : c.guest || "Quelqu'un"} dit t'avoir payé ${socMoney({ ...c, amount: reqPend(c).amount })}`, s: (c.name || "Paiement") + " · confirme quand l'argent est arrivé", payme: c.kind === "req", claimout: c.kind !== "req", go: "Confirmer" })), true);
    if (typeof SOC !== "undefined") add("claims", "dettes", "Réclamations de dettes reçues", SOC.in.filter(c => c.status === "pending" && c.kind !== "req").map(c => ({ k: "claim:" + c.id, t: `@${c.from} te réclame ${socMoney(c)}`, s: [c.name, c.due ? "avant le " + frDate(c.due) : ""].filter(Boolean).join(" · "), go: "Répondre", claim: c.id })));
    if (typeof DEALS !== "undefined") add("ton", "accueil", "Cotisations à verser", DEALS.filter(d => d.ton && d.started && d.you && d.you.pid).flatMap(d => (d.rounds || []).filter(r => r.date <= addDays(todayISO(), 3) && r.ben !== d.you.pid && !((d.pays || {})[r.k + "|" + d.you.pid] || {}).st)
      .map(r => ({ k: `ton:${d.id}:${r.k}`, t: `${d.title} · tour ${r.k + 1}`, s: `${dealMoney(d.amount, d.cur)} à verser à ${(d.parts[r.ben] || {}).name || "?"} · ${frDate(r.date)}`, deal: d.id, go: "Payer" }))), true);
    if (typeof DEALS !== "undefined") add("tinv", "accueil", "Invitations à une cagnotte", DEALS.filter(d => d.ton && d.you && d.you.pid && (d.parts[d.you.pid] || {}).inv).map(d => ({ k: "tinv:" + d.id, t: d.title, s: `${d.ownerName || "Quelqu'un"} t'invite`, deal: d.id, go: "Répondre" })), true);
    if (typeof DEALS !== "undefined") add("dpay", "accueil", "Paiements à faire", DEALS.filter(d => !d.ton && d.you && d.you.pid && d.parts[d.you.pid] && !d.parts[d.you.pid].paid && d.status !== "cancelled" && (d.kind === "cagnotte" || d.stats.reached || d.status === "done"))
      .map(d => { const p = d.parts[d.you.pid]; return { k: "deal:" + d.id, t: d.title, s: `${dealMoney(d.kind === "achat" ? p.qty * d.price : p.amount, d.cur)} à payer à ${d.ownerName || "l'organisateur"}`, deal: d.id, go: "Payer" }; }), true);
    if (typeof PROJECTS !== "undefined") {
      const soon = addDays(todayISO(), 3);
      add("pjc", "accueil", "Paiements à confirmer", PROJECTS.filter(p => p.role === "payee").flatMap(p => Object.entries(p.lines).filter(([, l]) => l.status === "sent").map(([lid, l]) => ({ k: `pjc:${p.id}:${lid}`, t: `${p.ownerName || "@" + p.owner} t'a envoyé ${pjMoney(l.amount, p.cur)}`, s: p.title + " · confirme la réception", pj: p.id, go: "Confirmer" }))), true);
      add("pjd", "accueil", "Personnes à payer", PROJECTS.filter(p => p.role === "owner").flatMap(p => Object.entries(p.lines).filter(([, l]) => l.status === "due" && l.due && l.due <= soon).map(([lid, l]) => ({ k: `pjd:${p.id}:${lid}`, t: `${l.name} · ${pjMoney(l.amount, p.cur)}`, s: `${p.title} · ${l.due < todayISO() ? "en retard, prévu le" : "prévu le"} ${frDate(l.due)}`, pj: p.id, go: "Payer" }))), true);
    }
    add("abos", "abos", "Abonnements à surveiller", Object.entries(subs).filter(([, x]) => subStatus(x).st === "soon").map(([id, x]) => ({ k: `abo:${id}:${subStatus(x).why || ""}`, t: x.name, s: subStatus(x).why || "", sub: id, go: "Gérer" })));
    add("gar", "garanties", "Garanties bientôt expirées", garItems().filter(x => garStatus(x.warranty) === "soon").map(x => ({ k: `gar:${x.id}:${x.warranty.end}`, t: x.note || x.warranty.name || "Achat", s: "Garantie jusqu'au " + frDate(x.warranty.end), tx: x, go: "Voir l'achat" })));
    add("ndf", "frais", "Notes de frais à rembourser", allItems().filter(x => x.type === "depense" && x.ndf && x.ndfStatus !== "rembourse").map(x => ({ k: "ndf:" + x.id, t: x.note || "Note de frais", s: `${eur(x.amount)} · ${frDate(x.date)}`, tx: x, go: "Gérer" })));
    const t = totals(itemsOf(cur.y, cur.m));
    add("bud", "mois", "Budgets dépassés ce mois-ci", settings.cats.filter(c => c.budget && (t.byCat[c.id] || 0) > c.budget).map(c => ({ k: `bud:${c.id}:${mk}`, t: c.name, s: `${eur(t.byCat[c.id])} dépensés sur ${eur(c.budget)}`, cat: c.id, go: "Ajuster le budget" })));
  } catch (e) {}
  return L;
}
// Un rappel reçu est réglé quand je ne dois plus rien dans ce groupe, ou que j'ai payé dans cette cagnotte / cet achat
function remResolved(r) {
  try {
    if (r.kind === "contact") return socContacts().some(c => c.tag === r.ref);
    if (r.kind === "act" && typeof ACTS !== "undefined") { const a = ACTS.find(x => x.id === r.ref); if (!a) return false; const me = a.members.find(m => m.id === a.me); return !me || me.st !== "due" || a.status !== "open"; }
    if (r.kind === "g") { const g = groups[r.ref]; return !!g && (groupBalances(g)[g.me] || 0) > -0.005; }
    if (r.kind === "d" && typeof DEALS !== "undefined") {
      const d = DEALS.find(x => x.id === r.ref); if (!d || !d.you || !d.you.pid) return false;
      if (d.status === "cancelled") return true;
      if (d.ton) return !(d.rounds || []).some(x => x.date <= todayISO() && x.ben !== d.you.pid && !((d.pays || {})[x.k + "|" + d.you.pid] || {}).st);
      return !!(d.parts[d.you.pid] || {}).paid;
    }
  } catch (e) {}
  return false;
}
function alertsList() {
  // Les alertes restent tant que ce n'est pas réglé, et disparaissent d'elles-mêmes une fois réglé
  return alertsAll().map(a => ({ ...a, n: a.items.length })).filter(a => a.n);
}
function alertsPrune() {
  // Rappels reçus réglés : effacés tout seuls (aussi sur le serveur)
  if (typeof SOC !== "undefined" && typeof socDelReminder === "function") for (const r of (SOC.reminders || []).filter(remResolved)) socDelReminder(r.id);
  if (settings.alertsOff) { delete settings.alertsOff; saveSettings(); }
}
// « Gérer » : aller à l'endroit concerné
function alertGo(a, x) {
  closeForm();
  setTimeout(() => {
    if (x && x.reqpay) { switchTab("dettes"); return setTimeout(() => reqPay(x.reqpay), 200); }
    if (x && x.payme) return editPay();
    if (x && x.claimout) return switchTab("dettes");
    if (x && x.g) { if (groups[x.g]) { openGroup = x.g; return switchTab("partage"); } return switchTab("partage"); }
    if (x && x.deal) return showDeal(x.deal);
    if (x && x.chal && typeof chalOpen === "function") return chalOpen(x.chal);
    if (x && x.act && typeof actOpen === "function") return actOpen(x.act);
    if (x && x.addTag && typeof socOfferAdd === "function") return socOfferAdd(x.addTag);
    if (x && x.gc && typeof gcOpen === "function") return gcOpen(x.gc);
    if (x && x.offer && typeof offersOpen === "function") return offersOpen(x.offer);
    if (x && x.leads && typeof offAdminOpen === "function") return offAdminOpen();
    if (x && x.dm && typeof dmOpen === "function") return dmOpen(x.dm);
    if (x && x.pj) return showProject(x.pj);
    if (x && x.sub) { switchTab("abos"); return editSub(x.sub); }
    if (x && x.tx) { const { key, ...tx } = x.tx; switchTab(a.tab); return openSheet(tx); }
    if (x && x.cat) return typeof pfGoto === "function" ? pfGoto("Budget mensuel par catégorie") : switchTab("reglages");
    if (x && x.claim) { switchTab("dettes"); return setTimeout(() => { const el = document.querySelector(".soc-in"); if (el) { el.scrollIntoView({ block: "start", behavior: "smooth" }); el.classList.add("pf-flash"); } }, 120); }
    if (a.tab === "mois") homeMoreOpen(true); switchTab(a.tab);
  }, 200);
}
function showAlerts(openIds) {
  alertsPrune();
  const L = alertsList(), act = typeof hubActivity === "function" ? hubActivity().slice(0, 6) : [];
  const open = new Set(openIds || (L[0] ? [L[0].id] : []));
  const f = openForm(`<div class="f2"><h3>Alertes</h3>${L.length ? L.map((a, i) => `<div class="al-box${open.has(a.id) ? " open" : ""}" data-box="${a.id}"><button type="button" class="alert-row" data-al="${i}"><b>${esc(a.label)}</b><span class="n">${a.n}</span><span class="al-chev" aria-hidden="true">⌄</span></button>
      <div class="al-items">${a.items.slice(0, 12).map((x, j) => `<div class="al-it2"><div class="al-tx${x.rem ? "" : " al-keep"}"><b>${esc(x.t)}</b>${x.s ? `<small>${esc(x.s)}</small>` : ""}</div>
        <button type="button" class="btn al-go" data-go="${i}" data-j="${j}">${esc(x.go || "Gérer")} ›</button>${x.rem ? `<button type="button" class="al-x" data-off="${esc(x.k)}" aria-label="Supprimer cette notification" title="Supprimer">🗑</button>` : ""}</div>`).join("")}
      ${a.items.length > 12 ? `<p class="hint">+ ${a.items.length - 12} autres</p>` : ""}
      <div class="al-foot"><button type="button" class="linkbtn" data-go="${i}">Tout voir ›</button>${a.id === "rem" && a.n > 1 ? `<button type="button" class="linkbtn al-alloff" data-alloff="${i}">Tout supprimer</button>` : ""}</div></div></div>`).join("")
    : `<p class="hint">Rien à surveiller pour l'instant.</p>`}
    ${act.length ? `<div class="al-acth"><span class="lbl">Activité récente <small>(30 derniers jours)</small></span><button type="button" class="linkbtn" id="alActClear">Effacer</button></div>${act.map((e, k) => `<button type="button" class="al-it" data-ev="${k}"><b>${esc(e.t)}</b><small>${esc(e.s)} · ${esc(agoText(e.at))}</small></button>`).join("")}` : ""}</div>`, () => true);
  f.querySelector("button[type=submit]").hidden = true; f.querySelector("#f2Cancel").textContent = "Fermer";
  const openNow = () => [...f.querySelectorAll(".al-box.open")].map(b => b.dataset.box);
  const redraw = msg => { saveSettings(); refreshBell(); const o = openNow(); closeForm(); showAlerts(o); if (msg) toast(msg); };
  f.querySelectorAll("[data-al]").forEach(b => b.onclick = () => b.parentElement.classList.toggle("open"));
  f.querySelectorAll("[data-go]").forEach(b => b.onclick = () => { const a = L[Number(b.dataset.go)]; alertGo(a, b.dataset.j != null ? a.items[Number(b.dataset.j)] : null); });
  // Supprimer définitivement : un rappel reçu est effacé du serveur ; une autre alerte ne revient plus (sauf si un nouveau problème apparaît)
  const del = async items => { for (const x of items) if (x.rem) await socDelReminder(x.rem); };
  f.querySelectorAll("[data-off]").forEach(b => b.onclick = async () => { const x = L.flatMap(a => a.items).find(y => y.k === b.dataset.off); if (x) await del([x]); redraw("Notification supprimée"); });
  f.querySelectorAll("[data-alloff]").forEach(b => b.onclick = async () => { const a = L[Number(b.dataset.alloff)]; await del(a.items); redraw(`${a.n} notifications supprimées`); });
  { const c = f.querySelector("#alActClear"); if (c) c.onclick = () => { settings.actCleared = Date.now(); saveSettings(); const o = openNow(); closeForm(); showAlerts(o); toast("Activité récente effacée"); }; }
  f.querySelectorAll("[data-ev]").forEach(b => b.onclick = () => { const e = act[Number(b.dataset.ev)]; closeForm(); if (e.did) showDeal(e.did); else { openGroup = e.gid; switchTab("partage"); } });
}
function refreshBell() { const d = document.getElementById("bellDot"); if (d) d.hidden = !alertsList().reduce((a, x) => a + x.n, 0); }
// Thème : automatique (selon le téléphone), clair ou sombre
function applyTheme(v) {
  v = v || (() => { try { return localStorage.getItem("bourselle-theme") || "auto"; } catch (e) { return "auto"; } })();
  if (v === "auto") document.documentElement.removeAttribute("data-theme"); else document.documentElement.setAttribute("data-theme", v);
  return v;
}
applyTheme.cur = applyTheme();
function catById(id) { return settings.cats.find(c => c.id === id) || { id, name: id || "Sans catégorie", color: "#9aa5ad", budget: 0 }; }
function itemsOf(y, m) { const d = months[ym(y, m)]; return d ? Object.entries(d.items || {}).map(([id, t]) => ({ ...t, id })) : []; }

function totals(list) {
  const t = { rentree: 0, depense: 0, epargne: 0, invest: 0, fixe: 0, variable: 0, byCat: {}, ndf: 0, ndfTodo: 0 };
  for (const x of list) {
    const a = Number(x.amount) || 0;
    if (x.type === "depense" && x.ndf) { t.ndf += a; if (x.ndfStatus !== "rembourse") t.ndfTodo += a; continue; }
    t[x.type] = (t[x.type] || 0) + a;
    if (x.type === "depense") {
      t.byCat[x.cat] = (t.byCat[x.cat] || 0) + a;
      if (x.fixe) t.fixe += a; else t.variable += a;
    }
  }
  t.result = t.rentree - t.depense;
  t.reste = t.rentree - t.depense - t.epargne - t.invest;
  return t;
}

// ---------- Stockage ----------
function setSync(state, txt) {
  document.getElementById("syncDot").className = "dot " + state;
  document.getElementById("syncTxt").textContent = txt;
}
let version = null, saveTimer = null, saving = false, dirty = false, lastError = null;
function snapshot() { return { app: "bourselle", version: 1, savedAt: new Date().toISOString(), months, settings, subs, debts, recs, goals, groups, tontines, trips, accounts, patri }; }
function applyData(d) {
  months = (d && d.months) || {}; trips = (d && d.trips) || {}; accounts = (d && d.accounts) || {}; patri = (d && d.patri) || {}; subs = (d && d.subs) || {}; debts = (d && d.debts) || {}; recs = (d && d.recs) || {}; goals = (d && d.goals) || {}; groups = (d && d.groups) || {}; tontines = (d && d.tontines) || {};
  settings = { ...clone(DEFAULT_SETTINGS), ...((d && d.settings) || {}) };
  if (!(d && d.settings) && window.LANG === "en" && window.T) {   // nouveau compte en anglais : catégories par défaut en anglais
    for (const c of settings.cats) c.name = T(c.name);
    for (const k of ["rentree", "epargne", "invest"]) settings[k] = settings[k].map(x => T(x));
  }
  if (!(d && d.settings) && !settings.currency) settings.currency = regionCurrency();   // nouveau compte : devise de la région
  catLangSync(); catColorsSync(); applyCurrency();
  // Anciens comptes : budgets jamais modifiés (exactement les montants proposés autrefois) → remis à 0, plus aucune somme par défaut
  if (!settings.bud0 && Array.isArray(settings.cats)) {
    const OLD = { logement: 900, energie: 120, telecom: 60, assurances: 80, credits: 0, courses: 450, transport: 150, sante: 40, enfants: 100, loisirs: 120, shopping: 80, maison: 50, impots: 150, cadeaux: 30, divers: 50 };
    const def = settings.cats.filter(c => c.id in OLD);
    if (def.length && def.every(c => (Number(c.budget) || 0) === OLD[c.id]) && def.some(c => c.budget)) for (const c of def) c.budget = 0;
    settings.bud0 = 1;
  }
  // Premier lancement : version simple ; un compte qui a déjà des données garde la version complète qu'il connaissait
  if (!settings.mode) {
    let m = ""; try { m = localStorage.getItem("bourselle-mode") || ""; } catch (e) {}
    settings.mode = m || (Object.values(months || {}).some(x => Object.keys((x && x.items) || {}).length) || Object.keys(groups || {}).length ? "complete" : "simple");
  }
  try { if (!localStorage.getItem("bourselle-mode")) localStorage.setItem("bourselle-mode", settings.mode); } catch (e) {}
}
// Ancienne palette des catégories par défaut → palette vert et or (seulement si la couleur n'a pas été changée)
const OLD_CAT_COLORS = {"logement": "#1f4e79", "energie": "#2e86c1", "telecom": "#48c9b0", "assurances": "#16a085", "credits": "#7d3c98", "courses": "#e6b800", "transport": "#e67e22", "sante": "#e74c3c", "enfants": "#af7ac5", "loisirs": "#ec7063", "shopping": "#5d6d7e", "maison": "#a04000", "impots": "#34495e", "cadeaux": "#f1948a", "divers": "#9aa5ad"};
function catColorsSync() {
  for (const c of (settings && settings.cats) || []) {
    const d = DEFAULT_SETTINGS.cats.find(x => x.id === c.id);
    if (d && OLD_CAT_COLORS[c.id] && String(c.color).toLowerCase() === OLD_CAT_COLORS[c.id]) c.color = d.color;
  }
}
// Catégories par défaut non renommées : on affiche leur nom dans la langue choisie (compte créé en anglais puis app en français, et inversement)
function catLangSync() {
  if (!window.TEN || !settings || !settings.cats) return;
  for (const c of settings.cats) {
    const d = DEFAULT_SETTINGS.cats.find(x => x.id === c.id); if (!d) continue;
    const en = TEN(d.name);
    if (c.name === d.name || c.name === en) c.name = window.LANG === "en" ? en : d.name;
  }
}
// Copie de secours sur l'appareil des modifications pas encore enregistrées dans le Drive :
// si l'enregistrement échoue et que l'app est fermée, rien n'est perdu.
function pendingKey() { if (!store || store.id === "local") return null; const u = store.user ? store.user() : {}; return "bourselle-pending-" + store.id + "-" + ((u && u.email) || ""); }
function keepPending() { const k = pendingKey(); if (!k) return; try { localStorage.setItem(k, JSON.stringify(snapshot())); } catch (e) {} }
function dropPending() { const k = pendingKey(); if (k) try { localStorage.removeItem(k); } catch (e) {} }
function readPending() { const k = pendingKey(); if (!k) return null; try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } }
function syncErrorText(e) {
  if (!e) return "";
  const det = [e.status, e.reason].filter(Boolean).join(" ");
  const m = e.message || "Erreur"; return (window.T ? T(m) : m) + (det ? ` (${det})` : "");
}
// ---------- Plusieurs appareils en même temps ----------
// On garde l'état du Drive tel qu'on l'a vu en dernier (base). Avant d'enregistrer, si un autre appareil a modifié le Drive
// entre-temps, on fusionne : ce qui a changé ici est gardé, ce qui a changé là-bas aussi ; si les deux ont changé la même
// chose, la modification de cet appareil l'emporte. Les suppressions sont respectées des deux côtés.
let syncBase = null;
const jsonEq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const isObj = v => v && typeof v === "object" && !Array.isArray(v);
function merge3(base, local, remote) {
  if (jsonEq(local, base)) return remote === undefined ? undefined : clone(remote);
  if (jsonEq(remote, base) || jsonEq(remote, local)) return local === undefined ? undefined : clone(local);
  if (isObj(base) && isObj(local) && isObj(remote)) {
    const out = {};
    for (const k of new Set([...Object.keys(local), ...Object.keys(remote), ...Object.keys(base)])) { const v = merge3(base[k], local[k], remote[k]); if (v !== undefined) out[k] = v; }
    return out;
  }
  if (isObj(local) && isObj(remote) && base === undefined) return merge3({}, local, remote);
  return local === undefined ? (remote === undefined ? undefined : clone(remote)) : clone(local);
}
function setBase(d) { try { syncBase = d ? JSON.parse(JSON.stringify(d)) : null; } catch (e) { syncBase = null; } }
async function mergeRemoteIfChanged() {
  if (!store || store.id === "local" || !store.remoteVersion) return false;
  let v = null; try { v = await store.remoteVersion(); } catch (e) { return false; }
  if (!v || !version || v === version) return false;
  const r = await store.load(), loc = snapshot(), base = syncBase || {};
  // Fichier du cloud vide ou illisible : on ne fusionne pas (on n'efface jamais les données de cet appareil sur la foi d'un fichier vide)
  if (!r || !r.data || typeof r.data !== "object" || !r.data.months) return false;
  const m = {};
  for (const k of new Set([...Object.keys(loc), ...Object.keys(r.data || {})])) { if (k === "savedAt") continue; const x = merge3(base[k], loc[k], (r.data || {})[k]); if (x !== undefined) m[k] = x; }
  const same = jsonEq(m, Object.fromEntries(Object.entries(loc).filter(([k]) => k !== "savedAt")));
  version = r.version; setBase(r.data);
  if (!same) { applyData(m); applyRecurring(); render(); }
  return !same;
}
function saveNow() { clearTimeout(saveTimer); if (dirty) flush(); }   // suppressions : enregistrer sans attendre
function scheduleSave() {
  if (typeof bkAuto === "function") bkAuto();
  dirty = true; setSync("", "Modifications en attente…"); keepPending();
  clearTimeout(saveTimer); saveTimer = setTimeout(flush, 700);
}
async function flush() {
  if (!store || saving || !dirty) return;
  saving = true; dirty = false; setSync("", "Enregistrement…");
  try {
    // Un autre appareil a enregistré entre-temps ? On fusionne ses modifications avec les nôtres avant d'écrire.
    const merged = await mergeRemoteIfChanged();
    const snap = snapshot();
    version = await store.save(snap); setBase(snap);
    if (merged) toast("Synchronisé avec ton autre appareil");
    lastError = null; hideReconnect(); if (!dirty) dropPending();
    setSync("ok", "Enregistré · " + store.label);
    if (typeof ndfSyncSoon === "function") ndfSyncSoon();
  } catch (e) {
    dirty = true; lastError = e; keepPending();
    try { console.warn("Bourselle : enregistrement impossible", e.code, e.status, e.reason, e.message); } catch (x) {}
    if (e.code === "auth" || e.code === "scope") { setSync("warn", "Reconnexion nécessaire"); showReconnect(); if (e.code === "scope") toast(e.message); }
    else if (e.code === "offline") { setSync("warn", "Hors ligne – enregistré sur l'appareil"); clearTimeout(saveTimer); saveTimer = setTimeout(flush, 8000); }
    else if (e.code === "quota") { setSync("warn", "Drive plein"); toast("Ton Drive est plein : libère de la place pour continuer à enregistrer."); }
    else { setSync("warn", "Non enregistré – nouvel essai…"); clearTimeout(saveTimer); saveTimer = setTimeout(flush, 8000); }
  } finally {
    saving = false;
    if (dirty && !lastError) { clearTimeout(saveTimer); saveTimer = setTimeout(flush, 300); }
  }
}
window.addEventListener("beforeunload", e => { if (dirty || saving) { keepPending(); flush(); e.preventDefault(); e.returnValue = ""; } });
// iPhone : l'app peut être fermée sans « beforeunload » ; on garde la copie de secours et on tente l'enregistrement.
window.addEventListener("pagehide", () => { if (dirty || saving) { keepPending(); flush(); } });
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden" && (dirty || saving)) { keepPending(); flush(); } });
document.getElementById("syncTxt").addEventListener("click", () => { if (lastError) toast(syncErrorText(lastError)); });
// Un autre appareil a-t-il modifié les données ? On vérifie quand l'app revient au premier plan.
document.addEventListener("visibilitychange", async () => {
  if (document.visibilityState === "hidden") { flush(); return; }
  if (!store || dirty || saving || store.id === "local") return;
  try {
    const v = await store.remoteVersion();
    if (v && version && v !== version) {
      const r = await store.load();
      // Seulement si le contenu a vraiment changé (pas pour un simple changement technique du fichier)
      const strip = d => { const o = { ...(d || {}) }; delete o.savedAt; return o; };
      if (!dirty && !saving) { const changed = !jsonEq(strip(r.data), strip(snapshot())); version = r.version; setBase(r.data); if (changed) { applyData(r.data); applyRecurring(); render(); toast("Données mises à jour depuis un autre appareil"); } }
    }
  } catch (e) { if (e.code === "auth") showReconnect(); }
});
setInterval(async () => {
  if (document.visibilityState !== "visible" || !store || store.id === "local" || dirty || saving || document.querySelector("#sheetRoot.open, #sheet2Root.open")) return;
  try { const v = await store.remoteVersion(); if (v && version && v !== version && !dirty && !saving) { const r = await store.load(); if (!dirty && !saving) { applyData(r.data); version = r.version; setBase(r.data); applyRecurring(); render(); } } } catch (e) {}
}, 45000);
// Google : le jeton dure 1 h. On le renouvelle pendant un geste de l'utilisateur (sinon le navigateur bloque la fenêtre).
document.addEventListener("click", () => {
  if (store && store.tokenExpiresSoon && store.tokenExpiresSoon()) store.refresh().then(() => { if (dirty) flush(); }).catch(() => {});
}, true);
function showReconnect() { document.getElementById("reconnect").hidden = false; }
function hideReconnect() { document.getElementById("reconnect").hidden = true; }
document.getElementById("reconnectBtn").onclick = async () => {
  try { await store.signIn(lastError && lastError.code === "scope" ? "consent" : true); hideReconnect(); lastError = null; dirty = true; flush(); }
  catch (e) { toast("Reconnexion impossible : " + (e.message || "réessaie")); }
};

function saveMonth() { scheduleSave(); }
function saveSettings() { scheduleSave(); }
function saveSubs() { scheduleSave(); }
function saveDebts() { scheduleSave(); }
function saveRecs() { scheduleSave(); }
function saveGoals() { scheduleSave(); }
function saveGroups() { scheduleSave(); if (typeof socGroupsChanged === "function") socGroupsChanged(); }
function saveTontines() { scheduleSave(); }

function upsertTx(tx, oldKey) {
  const key = tx.date.slice(0, 7);
  if (oldKey && oldKey !== key && months[oldKey]) { delete months[oldKey].items[tx.id]; saveMonth(oldKey); }
  months[key] = months[key] || { items: {} };
  const { id, ...body } = tx;
  months[key].items[id] = body;
  saveMonth(key);
  render();
}
function deleteTx(id, key) {
  if (!months[key]) return;
  const old = months[key].items[id];
  if (old && old.files) for (const f of old.files) dropAsset(f.id);
  delete months[key].items[id];
  saveMonth(key);
  render();
}
const blobCache = new Map();
function fileURL(id) {
  if (!blobCache.has(id)) blobCache.set(id, store.fileBlob(id).then(b => URL.createObjectURL(b)).catch(e => { blobCache.delete(id); throw e; }));
  return blobCache.get(id);
}
function hydrate(root) {
  root.querySelectorAll("img[data-fid]").forEach(img => {
    fileURL(img.dataset.fid).then(u => { img.src = u; }).catch(() => { img.replaceWith(Object.assign(document.createElement("span"), { className: "hint", textContent: "Indisponible" })); });
  });
}
function dropAsset(id) { if (assets && id) assets.deleteFile(id).catch(() => {}); }
function allItems() { const out = []; for (const [k, d] of Object.entries(months)) for (const [id, t] of Object.entries(d.items || {})) out.push({ ...t, id, key: k }); return out; }
function setItem(x, patch) { const m = months[x.key]; if (!m || !m.items[x.id]) return; m.items[x.id] = { ...m.items[x.id], ...patch }; saveMonth(x.key); render(); }
function newId() { return "t" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

// ---------- Graphiques ----------
function donut(parts, size = 150) {
  const total = parts.reduce((s, p) => s + p.v, 0);
  const r = size / 2 - 10, c = size / 2, w = 22;
  if (!total) return `<svg class="chart" viewBox="0 0 ${size} ${size}" role="img" aria-label="Aucune dépense"><circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="var(--line)" stroke-width="${w}"/><text x="${c}" y="${c + 4}" text-anchor="middle">Aucune dépense</text></svg>`;
  let a0 = -Math.PI / 2, out = "";
  for (const p of parts) {
    if (!p.v) continue;
    const frac = p.v / total;
    if (frac >= 0.9999) { out += `<circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="${p.color}" stroke-width="${w}"/>`; break; }
    const a1 = a0 + frac * Math.PI * 2;
    const x0 = c + r * Math.cos(a0), y0 = c + r * Math.sin(a0), x1 = c + r * Math.cos(a1), y1 = c + r * Math.sin(a1);
    out += `<path d="M${x0.toFixed(2)} ${y0.toFixed(2)} A${r} ${r} 0 ${frac > .5 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}" fill="none" stroke="${p.color}" stroke-width="${w}"/>`;
    a0 = a1;
  }
  return `<svg class="chart" viewBox="0 0 ${size} ${size}" role="img" aria-label="Répartition des dépenses">${out}
    <text x="${c}" y="${c - 4}" text-anchor="middle" style="font-size:10px">Total</text>
    <text x="${c}" y="${c + 13}" text-anchor="middle" style="font-size:14px;font-weight:700;fill:var(--ink)">${esc(eur(total, true))}</text></svg>`;
}

function niceMax(v) { if (v <= 0) return 100; const p = Math.pow(10, Math.floor(Math.log10(v))); for (const k of [1, 2, 2.5, 5, 10]) if (k * p >= v) return k * p; return 10 * p; }

function resultBars(vals) {
  const W = 340, H = 170, L = 44, R = 6, T = 10, B = 22;
  const mx = Math.max(0, ...vals), mn = Math.min(0, ...vals);
  const top = niceMax(mx || (mn ? -mn / 4 : 100)), bot = mn < 0 ? -niceMax(-mn) : 0;
  const y = v => T + (top - v) / (top - bot) * (H - T - B);
  const bw = (W - L - R) / 12;
  let g = "";
  for (const v of [...new Set([top, 0, bot])]) { g += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)" ${v === 0 ? 'stroke-width="1.5"' : 'stroke-dasharray="3 3"'}/><text x="${L - 4}" y="${y(v) + 3}" text-anchor="end">${esc(eur(v, true))}</text>`; }
  vals.forEach((v, i) => {
    const x = L + i * bw + bw * .18, w = bw * .64;
    if (v) { const y0 = y(Math.max(v, 0)), h = Math.abs(y(v) - y(0)); g += `<rect x="${x}" y="${y0}" width="${w}" height="${Math.max(h, 1)}" rx="3" fill="${v >= 0 ? "var(--good)" : "var(--bad)"}"><title>${MOIS_C[i]} : ${eur(v)}</title></rect>`; }
    g += `<text x="${x + w / 2}" y="${H - 6}" text-anchor="middle">${MOIS_C[i].slice(0, 3)}</text>`;
  });
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Résultat mensuel">${g}</svg>`;
}

function pairBars(a, b) {
  const W = 340, H = 170, L = 44, R = 6, T = 10, B = 22;
  const top = niceMax(Math.max(1, ...a, ...b));
  const y = v => T + (top - v) / top * (H - T - B);
  const bw = (W - L - R) / 12;
  let g = "";
  for (const v of [top, top / 2, 0]) g += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)" ${v ? 'stroke-dasharray="3 3"' : ""}/><text x="${L - 4}" y="${y(v) + 3}" text-anchor="end">${esc(eur(v, true))}</text>`;
  for (let i = 0; i < 12; i++) {
    const x = L + i * bw + bw * .12, w = bw * .36;
    if (a[i]) g += `<rect x="${x}" y="${y(a[i])}" width="${w}" height="${y(0) - y(a[i])}" rx="2" fill="#3f8f68"><title>Rentrées ${MOIS_C[i]} : ${eur(a[i])}</title></rect>`;
    if (b[i]) g += `<rect x="${x + w + 1}" y="${y(b[i])}" width="${w}" height="${y(0) - y(b[i])}" rx="2" fill="var(--accent)"><title>Dépenses ${MOIS_C[i]} : ${eur(b[i])}</title></rect>`;
    g += `<text x="${x + w}" y="${H - 6}" text-anchor="middle">${MOIS_C[i].slice(0, 3)}</text>`;
  }
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Rentrées et dépenses par mois">${g}</svg>`;
}

function catParts(byCat) {
  return Object.entries(byCat).filter(([, v]) => v > 0).map(([id, v]) => ({ id, v, color: catById(id).color, name: catById(id).name })).sort((a, b) => b.v - a.v);
}
function legendHTML(parts) {
  const tot = parts.reduce((s, p) => s + p.v, 0);
  return `<div class="legend">${parts.map(p => `<div class="row"><span class="sw" style="background:${p.color}"></span><span>${esc(p.name)}</span><span class="num">${esc(eur(p.v, true))} <span class="p">${Math.round(p.v / tot * 100)}%</span></span></div>`).join("")}</div>`;
}

// ---------- Rendu ----------
function setHeader(label, cap, value, neutral) {
  document.getElementById("periodLabel").textContent = label.charAt(0).toUpperCase() + label.slice(1);
  document.getElementById("resCap").textContent = cap;
  const big = document.getElementById("resBig");
  big.textContent = (value > 0 && !neutral ? "+" : "") + eur(value);
  big.className = "big num " + (neutral ? "" : value > 0 ? "good" : value < 0 ? "bad" : "");
  document.getElementById("resPill").innerHTML = neutral ? "" : value > 0 ? `<span class="pill good">Positif</span>` : value < 0 ? `<span class="pill bad">Négatif</span>` : "";
}

function tilesHTML(t, mini) {
  if (mini) return `<div class="tiles mini">
    <div class="tile ti in"><div><div class="k">Rentrées</div><div class="v num">${eur(t.rentree, true)}</div></div></div>
    <div class="tile ti out"><div><div class="k">Dépenses</div><div class="v num">${eur(t.depense, true)}</div></div></div>
    <div class="tile ti sav"><div><div class="k">Épargne</div><div class="v num">${eur((t.epargne || 0) + (t.invest || 0), true)}</div></div></div></div>`;
  return `<div class="tiles">
    <div class="tile ti in"><span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M12 4v16M5 13l7 7 7-7"/></svg></span><div><div class="k">Rentrées</div><div class="v num">${eur(t.rentree)}</div></div></div>
    <div class="tile ti out"><span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M12 20V4M5 11l7-7 7 7"/></svg></span><div><div class="k">Dépenses</div><div class="v num">${eur(t.depense)}</div></div></div>
    <div class="tile ti sav"><span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 7h-1V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v13a3 3 0 0 0 3 3h13a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2z"/><path d="M3 7h15M16 14h.01"/></svg></span><div><div class="k">Épargne + invest.</div><div class="v num">${eur(t.epargne + t.invest)}</div></div></div>
    <div class="tile ti left"><span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg></span><div><div class="k">Reste disponible</div><div class="v num" style="color:${t.reste < 0 ? "var(--bad)" : "inherit"}">${eur(t.reste)}</div></div></div>
  </div>`;
}

const budSeg = () => `<div class="seg2 bud-seg"><button type="button" data-bv="mois" aria-pressed="${tab === "mois"}">Mois</button><button type="button" data-bv="annee" aria-pressed="${tab === "annee"}">Année</button></div>`;
const budSegBind = () => view.querySelectorAll("[data-bv]").forEach(b => b.onclick = () => { if (b.dataset.bv !== tab) switchTab(b.dataset.bv); });
function renderMois() {
  const list = itemsOf(cur.y, cur.m).sort((a, b) => b.date.localeCompare(a.date) || (b.created || 0) - (a.created || 0));
  const t = totals(list);
  setHeader(`${MOIS[cur.m - 1]} ${cur.y}`, "Résultat du mois (rentrées − dépenses)", t.result);
  if (typeof accHasBalance === "function" && accHasBalance()) {   // le solde réel de tous les comptes en vedette, le résultat du mois en pastille
    const day = accRefDay(), tot = accTotalAt(day);
    setHeader(`${MOIS[cur.m - 1]} ${cur.y}`, day === todayISO() ? "Solde total aujourd'hui" : `Solde total au ${frDate(day)}`, tot, true);
    document.getElementById("resPill").innerHTML = `<span class="pill ${t.result >= 0 ? "good" : "bad"}">${t.result >= 0 ? "+" : ""}${esc(eur(t.result))} ce mois-ci</span>`;
  } else {
    const pm = cur.m === 1 ? { y: cur.y - 1, m: 12 } : { y: cur.y, m: cur.m - 1 }, pl = itemsOf(pm.y, pm.m);
    if (pl.length) { const d = t.result - totals(pl).result; document.getElementById("resPill").innerHTML = `<span class="pill ${d >= 0 ? "good" : "bad"}">${d >= 0 ? "+" : ""}${esc(eur(d))} vs ${esc(MOIS[pm.m - 1])}</span>`; }
  }
  const parts = catParts(t.byCat);
  const budCats = settings.cats.filter(c => (c.budget || 0) > 0 || t.byCat[c.id]);
  const fixPct = t.depense ? t.fixe / t.depense * 100 : 0;

  const isNow = cur.y === now.getFullYear() && cur.m === now.getMonth() + 1;
  if (isNow && typeof todayHTML === "function" && typeof offLoaded !== "undefined" && !offLoaded && !offRefresh.busy) { offRefresh.busy = true; offRefresh(false).then(() => { if (tab === "mois" && !document.querySelector("#sheet2Root.open")) render(); }); }
  // Accueil allégé : l'essentiel en haut ; Mois/Année et la prévision passent dans « Voir les analyses »
  let html = banner + budSeg() + (isNow && typeof todayHTML === "function" ? todayHTML(t) : "") + tilesHTML(t, true) + (typeof accCardHTML === "function" ? accCardHTML(true) : "") + (typeof patriHomeHTML === "function" ? patriHomeHTML() : "") + bilanHTML();
  const todoAll = allItems().filter(x => x.type === "depense" && x.ndf && x.ndfStatus !== "rembourse");
  if (todoAll.length && !isSimple()) {
    const sum = todoAll.reduce((s, x) => s + Number(x.amount), 0);
    html += `<button class="card" id="goFrais" style="text-align:left;width:100%;cursor:pointer"><h2>Notes de frais à rembourser<small>${todoAll.length} en attente</small></h2>
      <div style="display:flex;justify-content:space-between;align-items:center"><span class="num" style="font-family:var(--display);font-size:1.3rem;font-weight:600">${esc(eur(sum))}</span><span class="hint">Voir le détail ›</span></div></button>`;
  }

  const soonG = garItems().filter(x => garStatus(x.warranty) === "soon");
  if (soonG.length) {
    html += `<button class="card" id="goGar" style="text-align:left;width:100%;cursor:pointer;border-left:6px solid var(--w-soon)"><h2>Garanties bientôt expirées<small>${soonG.length}</small></h2>
      <div class="hint">${soonG.slice(0, 3).map(x => `${esc(x.warranty.item)} : ${esc(leftTxt(daysUntil(x.warranty.end)))}`).join("<br>")}</div></button>`;
  }
  const soonA = Object.values(subs).filter(x => subStatus(x).st === "soon");
  if (soonA.length) {
    html += `<button class="card" id="goAbo" style="text-align:left;width:100%;cursor:pointer;border-left:6px solid var(--w-soon)"><h2>Abonnements à surveiller<small>${soonA.length}</small></h2>
      <div class="hint">${soonA.slice(0, 3).map(x => `${esc(x.name)} : ${esc(subStatus(x).why)}`).join("<br>")}</div></button>`;
  }
  // Les tontines deviennent une application à part : elles ne sont plus affichées dans Bourselle.
  const prevM = cur.m === 1 ? { y: cur.y - 1, m: 12 } : { y: cur.y, m: cur.m - 1 };
  const prevFix = itemsOf(prevM.y, prevM.m).filter(x => x.fixe && x.type === "depense" && !x.ndf);
  const hasFix = list.some(x => x.fixe && x.type === "depense");
  if (prevFix.length && !hasFix) {
    html += `<div class="card"><h2>Charges fixes<small>${prevFix.length} en ${MOIS[prevM.m - 1]}</small></h2>
      <p class="hint" style="margin:0 0 10px">Reprendre tes charges fixes de ${MOIS[prevM.m - 1]} (${esc(eur(prevFix.reduce((s, x) => s + Number(x.amount), 0)))}) pour ce mois, aux mêmes jours ?</p>
      <button class="btn primary block" id="copyFix">Reprendre les charges fixes</button></div>`;
  }

  // Analyses du mois : repliées par défaut, un bouton les déroule (choix mémorisé sur l'appareil)
  const moreFrom = html.length;
  html += forecastHTML(t);
  html += `<div class="card"><h2>Dépenses par catégorie<small>${list.filter(x => x.type === "depense").length} dépenses</small></h2>
    ${parts.length ? `<div class="donut-wrap">${donut(parts)}${legendHTML(parts)}</div>` : `<div class="empty">Aucune dépense ce mois-ci. Appuie sur + pour en ajouter une.</div>`}</div>`;

  if (t.depense) html += `<div class="card"><h2>Fixes ou variables</h2>
    <div class="split"><i style="width:${fixPct}%;background:#1f6b4b"></i><i style="width:${100 - fixPct}%;background:var(--accent)"></i></div>
    <div class="split-legend"><span><span class="sw" style="background:#1f6b4b"></span> Fixes ${esc(eur(t.fixe, true))}</span><span>Variables ${esc(eur(t.variable, true))} <span class="sw" style="background:var(--accent)"></span></span></div></div>`;

  html += compareHTML();
  html += `<div class="card"><h2>Budget du mois<small>dépensé / prévu</small><button type="button" class="btn bud-edit" id="budEdit">✏️ Modifier</button></h2><div class="bud">${budCats.map(c => {
    const sp = t.byCat[c.id] || 0, b = c.budget || 0, pct = b ? Math.min(100, sp / b * 100) : 100, over = b ? sp > b : sp > 0;
    return `<div class="row ${over ? "over" : ""}"><div class="t"><span>${esc(c.name)}</span><span class="num">${esc(eur(sp, true))} / ${b ? esc(eur(b, true)) : "pas de budget"}</span></div>
      <div class="bar"><i style="width:${pct}%;background:${over ? "var(--bad)" : c.color}"></i></div></div>`;
  }).join("") || `<div class="empty">Pas encore de budget : appuie sur « Modifier » pour en fixer un.</div>`}</div></div>`;
  {
    const more = html.slice(moreFrom), open = homeMoreOpen();
    const over = budCats.filter(c => c.budget && (t.byCat[c.id] || 0) > c.budget).length;
    html = html.slice(0, moreFrom) + `<button class="more-toggle" id="moreToggle" aria-expanded="${open}"><span>${open ? "Masquer les analyses du mois" : "Voir les analyses du mois"}</span>
      <small>${over ? `${over} budget${over > 1 ? "s" : ""} dépassé${over > 1 ? "s" : ""} · ` : ""}prévision, catégories, budget, année</small><i aria-hidden="true">${open ? "▴" : "▾"}</i></button>
      <div id="moreBox"${open ? "" : " hidden"}>${more}</div>`;
  }

  const OPS_N = 6, showAll = window.__opsAll || list.length <= OPS_N + 2;
  html += `<div class="card"><h2>${showAll ? "Opérations" : "Dernières opérations"}<button class="linkbtn" id="impBtn">📄 Importer un relevé</button></h2>${list.length ? txListHTML(showAll ? list : list.slice(0, OPS_N)) : `<div class="empty">Rien d'enregistré pour ${MOIS[cur.m - 1]}.</div>`}
    ${list.length > OPS_N + 2 ? `<button class="ops-more" id="opsMore">${showAll ? "Voir moins" : `Voir tout (${list.length})`}</button>` : ""}</div>`;
  view.innerHTML = html; budSegBind(); if (typeof todayBind === "function") todayBind(view);
  const om = document.getElementById("opsMore"); if (om) om.onclick = () => { window.__opsAll = !window.__opsAll; render(); };
  if (typeof accBindCard === "function") accBindCard();
  if (typeof patriBindHome === "function") patriBindHome();
  if (typeof pushBind === "function") pushBind();
  { const b = document.getElementById("payEdit"); if (b) b.onclick = editPay; const sh = document.getElementById("payShare"); if (sh) sh.onclick = () => shareText("Pour me payer :", payLinkUrl(0, "")); }
  const mt = document.getElementById("moreToggle"); if (mt) mt.onclick = () => { homeMoreOpen(!homeMoreOpen()); render(); };
  const be = document.getElementById("budEdit"); if (be) be.onclick = () => typeof pfGoto === "function" ? pfGoto("Budget mensuel par catégorie") : switchTab("reglages");
  const ib = document.getElementById("impBtn"); if (ib) ib.onclick = startImport;
  const gf = document.getElementById("goFrais"); if (gf) gf.onclick = () => switchTab("frais");
  const gg = document.getElementById("goGar"); if (gg) gg.onclick = () => switchTab("garanties");
  const gtn = document.getElementById("goTon"); if (gtn) gtn.onclick = () => switchTab("tontines");
  const ga = document.getElementById("goAbo"); if (ga) ga.onclick = () => switchTab("abos");
  const cf = document.getElementById("copyFix");
  if (cf) cf.onclick = () => {
    const key = ym(cur.y, cur.m);
    months[key] = months[key] || { items: {} };
    const dim = new Date(cur.y, cur.m, 0).getDate();
    for (const x of prevFix) {
      const d = Math.min(dim, Number(x.date.slice(8, 10)));
      const { id, ...body } = x;
      const { files, ndf, ndfStatus, ndfPaidOn, warranty, ...rest } = body;
      months[key].items[newId()] = { ...rest, date: `${key}-${String(d).padStart(2, "0")}`, created: Date.now() };
    }
    saveMonth(key); render(); toast(`${prevFix.length} charges fixes ajoutées`);
  };
  view.querySelectorAll(".tx").forEach(b => b.onclick = () => openSheet(list.find(x => x.id === b.dataset.id)));
}

const CLIP = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M21 11l-8.6 8.6a5.5 5.5 0 0 1-7.8-7.8l9.2-9.2a3.7 3.7 0 0 1 5.2 5.2l-9.2 9.2a1.8 1.8 0 0 1-2.6-2.6L15.7 6"/></svg>`;
function txListHTML(list, withYear) {
  let html = "", lastDay = "";
  for (const x of list) {
    if (x.date !== lastDay) {
      lastDay = x.date;
      const d = new Date(x.date + "T12:00:00");
      html += `<div class="day">${esc(d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", ...(withYear && x.date.slice(0, 4) !== String(now.getFullYear()) ? { year: "numeric" } : {}) }))}</div>`;
    }
    let name, color, sub, cls, sign;
    if (x.type === "depense") { const c = catById(x.cat); name = x.note || c.name; color = c.color; sub = c.name + (x.fixe ? " · fixe" : ""); cls = "out"; sign = "−"; }
    else if (x.type === "rentree") { name = x.note || x.cat; color = "#3f8f68"; sub = "Rentrée · " + x.cat; cls = "in"; sign = "+"; }
    else { name = x.note || x.cat; color = x.type === "epargne" ? "#2e8a5b" : "#8a6d3b"; sub = (x.type === "epargne" ? "Épargne · " : "Investissement · ") + x.cat; cls = "save"; sign = "→"; }
    html += `<button class="tx" data-id="${esc(x.id)}"><span class="ic" style="background:${color}">${esc((x.type === "depense" ? catById(x.cat).name : x.cat || "?").slice(0, 2))}</span>
      <span><div class="n">${esc(name)}${x.ndf ? `<span class="badge ${x.ndfStatus === "rembourse" ? "done" : "todo"}">${x.ndfStatus === "rembourse" ? "Remboursée" : "Note de frais"}</span>` : ""}</div><div class="s">${esc(sub)}${x.files && x.files.length ? `<span class="clip">${CLIP}${x.files.length}</span>` : ""}${x.warranty ? ` · garantie jusqu'au ${esc(frDate(x.warranty.end))}` : ""}</div></span><span class="a num ${cls}">${sign} ${esc(eur(x.amount))}${x.orig && x.orig.cur !== baseCurrency() ? `<small class="orig">${esc(fmtCur(x.orig.cur, x.orig.amount))}</small>` : ""}</span></button>`;
  }
  return html;
}

function renderAnnee() {
  const per = [];
  let all = [];
  for (let m = 1; m <= 12; m++) { const l = itemsOf(cur.y, m); per.push(totals(l)); all = all.concat(l); }
  const t = totals(all);
  setHeader(String(cur.y), "Résultat de l'année (rentrées − dépenses)", t.result);
  const parts = catParts(t.byCat);
  const isNow = cur.y === now.getFullYear() && cur.m === now.getMonth() + 1;
  if (isNow && typeof todayHTML === "function" && typeof offLoaded !== "undefined" && !offLoaded && !offRefresh.busy) { offRefresh.busy = true; offRefresh(false).then(() => { if (tab === "mois" && !document.querySelector("#sheet2Root.open")) render(); }); }
  let html = banner + budSeg() + (isNow && typeof todayHTML === "function" ? todayHTML(t) : "") + tilesHTML(t);
  html += `<div class="card"><h2>Résultat mois par mois</h2>${resultBars(per.map(p => p.result))}
    <div class="legend-inline"><span><span class="sw" style="background:var(--good)"></span>Positif</span><span><span class="sw" style="background:var(--bad)"></span>Négatif</span></div></div>`;
  html += `<div class="card"><h2>Rentrées et dépenses</h2>${pairBars(per.map(p => p.rentree), per.map(p => p.depense))}
    <div class="legend-inline"><span><span class="sw" style="background:#3f8f68"></span>Rentrées</span><span><span class="sw" style="background:var(--accent)"></span>Dépenses</span></div></div>`;
  html += `<div class="card"><h2>Dépenses de l'année par catégorie</h2>${parts.length ? `<div class="donut-wrap">${donut(parts)}${legendHTML(parts)}</div>` : `<div class="empty">Aucune dépense en ${cur.y}.</div>`}</div>`;
  html += `<div class="card"><h2>Détail par mois</h2><div style="overflow-x:auto"><table class="yr num"><thead><tr><th>Mois</th><th>Rentrées</th><th>Dépenses</th><th>Épargne/inv.</th><th>Résultat</th></tr></thead><tbody>
    ${per.map((p, i) => `<tr data-m="${i + 1}"><td>${MOIS_C[i]}</td><td>${eur(p.rentree, true)}</td><td>${eur(p.depense, true)}</td><td>${eur(p.epargne + p.invest, true)}</td><td class="${p.result > 0 ? "good" : p.result < 0 ? "bad" : ""}">${eur(p.result, true)}</td></tr>`).join("")}
    <tr class="tot"><td>Total</td><td>${eur(t.rentree, true)}</td><td>${eur(t.depense, true)}</td><td>${eur(t.epargne + t.invest, true)}</td><td class="${t.result > 0 ? "good" : t.result < 0 ? "bad" : ""}">${eur(t.result, true)}</td></tr></tbody></table></div>
    <p class="hint" style="margin:8px 0 0">Touche un mois pour l'ouvrir.</p></div>`;
  view.innerHTML = html; budSegBind();
  view.querySelectorAll("tr[data-m]").forEach(r => r.onclick = () => { cur.m = Number(r.dataset.m); switchTab("mois"); });
}

function renderReglages() {
  setHeader(`${MOIS[cur.m - 1]} ${cur.y}`, "Résultat du mois (rentrées − dépenses)", totals(itemsOf(cur.y, cur.m)).result);   // (hero masqué dans Paramètres)
  const totalBud = settings.cats.reduce((s, c) => s + (Number(c.budget) || 0), 0);
  const u = store ? store.user() : { name: "", email: "" };
  let html = banner + `<div class="card"><h2>Mon compte<small>${esc(store ? store.label : "")}</small></h2>
    ${store && store.id === "local" ? `<div class="acc-name"><div class="two"><div>${fld("accFirst", "Prénom", `maxlength="30" autocomplete="given-name" placeholder="ex. Zoé" value="${esc(settings.firstName || "")}"`)}</div><div>${fld("accLast", "Nom (facultatif)", `maxlength="40" autocomplete="family-name" value="${esc(settings.lastName || "")}"`)}</div></div>
      <button type="button" class="btn" id="accNameSave" style="margin-top:8px">Enregistrer</button>${settings.firstName ? "" : `<p class="hint" style="margin:6px 0 0">Ton prénom donne ton tag et s'affiche chez tes proches.</p>`}</div>`
    : `<div style="font-weight:600">${esc(u.name || "")}</div><div class="hint">${esc(u.email || "")}</div>`}
    ${typeof socTagInlineHTML === "function" ? socTagInlineHTML() : ""}
    <p class="hint">${store && store.id !== "local" ? `Tes données et tes factures sont dans le dossier « Bourselle » de ton ${esc(store.label)}. Personne d'autre n'y a accès.` : "Sur ce téléphone : tes données restent ici. Si tu effaces l'appli ou les données du navigateur, recharge ton fichier de sauvegarde pour tout retrouver."}</p>
    ${store && store.id === "local" ? `<p class="hint" style="margin:0 0 8px"><b>Associe un compte</b> pour retrouver Bourselle sur tous tes appareils : tes données seront transférées dans ton cloud.</p><p class="hint" style="margin:0 0 8px">Ton tag, tes proches, tes discussions et tes cagnottes te suivent aussi.</p>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn primary" id="linkGoogle"${CFG.googleClientId ? "" : " disabled"}>Se connecter avec Google</button><button class="btn primary" id="linkMicrosoft"${CFG.microsoftClientId ? "" : " disabled"}>Se connecter avec Microsoft</button></div>
    <div style="margin-top:8px"><button class="btn danger" id="logout" data-l="Se déconnecter">Se déconnecter</button></div></div>`
    : `<div style="display:flex;gap:8px;flex-wrap:wrap">${store && store.folderUrl() ? `<a class="btn" href="${esc(store.folderUrl())}" target="_blank" rel="noopener">Ouvrir mon dossier</a>` : ""}<button class="btn danger" id="logout" data-l="Se déconnecter">Se déconnecter</button></div>${store && store.id === "google" ? `<button type="button" class="linkbtn" id="revokeDrive" style="margin-top:10px">Retirer à Bourselle l'accès à mon Drive</button>` : ""}</div>`}
  ${typeof accCardHTML === "function" ? accCardHTML(false) : ""}
  ${typeof editPay === "function" && typeof socOn === "function" && socOn() ? `<div class="card"><h2>Me faire payer</h2><p class="hint" style="margin:0 0 10px">${SOC.pay ? `Enregistré : ${[SOC.pay.revolut ? "Revolut" : "", SOC.pay.wero ? "Wero" : "", SOC.pay.paypal ? "PayPal" : "", SOC.pay.link ? "lien de paiement" : "", SOC.pay.iban ? "IBAN " + esc(PAY.ibanFmt(SOC.pay.iban).slice(0, 7)) + "…" : "", SOC.pay.momo ? SOC.pay.momo.op : ""].filter(Boolean).join(", ")}` : "Revolut, Wero, PayPal, ton RIB ou Mobile Money (MoMo, Orange Money, Wave…), pour qu'on te paie en un geste."}</p>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" id="payEdit">${SOC.pay ? "Modifier" : "Ajouter mes moyens de paiement"}</button>${SOC.payToken ? `<button class="btn" id="payShare">Partager mon lien de paiement</button>` : ""}</div></div>` : ""}
  ${typeof pushCardHTML === "function" ? pushCardHTML() : ""}
  ${typeof socContactsCardHTML === "function" ? socContactsCardHTML() : ""}
  ${typeof lockCardHTML === "function" ? lockCardHTML() : ""}
  <div class="card"><h2>Apparence</h2>
    <div class="seg2" id="themeSeg" style="grid-template-columns:repeat(3,1fr)">${[["auto", "Automatique"], ["light", "Clair"], ["dark", "Sombre"]].map(([k, l]) => `<button type="button" data-th="${k}" aria-pressed="${applyTheme.cur === k}">${l}</button>`).join("")}</div>
    <p class="hint" style="margin:8px 0 0">Automatique suit le réglage de ton téléphone.</p></div>
  ${typeof fbCardHTML === "function" ? fbCardHTML() : ""}
  <div class="card"><h2>Fonctions<small>montrer ou cacher</small></h2>
    <p class="hint" style="margin:0 0 6px">Le budget, l'argent entre proches, les dettes, les abonnements et les objectifs sont toujours là. Le reste s'ajoute si tu en as besoin ; tes données ne changent pas.</p>
    <div class="pmx-sec feat-list">${FEATS.map(([k, l, d]) => `<button type="button" class="pmx-r" data-feat="${k}" role="switch" aria-checked="${featOn(k)}"><b>${esc(l)}<small>${esc(d)}</small></b><span class="pmx-sw" aria-hidden="true"></span></button>`).join("")}</div></div>
  <div class="card"><h2>Langue et devise</h2>
    <div class="two"><div><label class="lbl" for="setLang">Langue</label><select class="field" id="setLang"><option value="fr"${window.LANG !== "en" ? " selected" : ""}>Français</option><option value="en"${window.LANG === "en" ? " selected" : ""}>English</option></select></div>
      <div><label class="lbl" for="setCur">Devise</label><select class="field" id="setCur">${APP_CURRENCIES.map(([c, l]) => `<option value="${c}"${c === (settings.currency || "EUR") ? " selected" : ""}>${esc(c)} · ${esc(l)}</option>`).join("")}</select></div></div>
    ${(() => { const rc = regionCurrency(), lb = (APP_CURRENCIES.find(x => x[0] === rc) || [, rc])[1]; return rc !== baseCurrency() ? `<div class="banner" style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-top:10px"><span><span>Devise de ta région :</span> <b>${esc(rc)} · ${esc(lb)}</b></span><button class="btn" type="button" id="useRegionCur" data-c="${esc(rc)}">Utiliser cette devise</button></div>` : ""; })()}
    <p class="hint">En changeant de devise, tu peux convertir tous tes montants au taux du jour.</p>
    <p class="hint">Une opération peut aussi être saisie dans une autre devise (bouton à côté du montant) : elle est convertie au taux du jour, que tu peux corriger. Taux fournis par <a href="https://www.exchangerate-api.com" target="_blank" rel="noopener">Rates By Exchange Rate API</a>${(fxCache() || {}).day ? ` · mis à jour le ${esc(frDate(fxCache().day))}` : ""}.</p></div>
  <div class="card"><h2>Budget mensuel par catégorie<small>total ${esc(eur(totalBud, true))}</small></h2>
    ${settings.cats.map((c, i) => `<div class="set-row cat-row"><input type="color" value="${esc(c.color)}" data-i="${i}" data-f="color" aria-label="Couleur ${esc(c.name)}">
      <input class="field" value="${esc(c.name)}" data-i="${i}" data-f="name" aria-label="Nom de la catégorie">
      <input class="field num" inputmode="decimal" value="${c.budget || ""}" placeholder="0 ${esc(curSym())}" data-i="${i}" data-f="budget" aria-label="Budget ${esc(c.name)}">
      <button type="button" class="hbtn cat-del" data-delcat="${i}" aria-label="Supprimer la catégorie ${esc(c.name)}" title="Supprimer">✕</button></div>`).join("")}
    <div class="bud-tools"><button class="btn" id="addCat">+ Ajouter une catégorie</button><button class="btn" id="budEstim">✨ Estimer mes budgets</button>
      <button class="btn" id="budReset">↺ Catégories proposées</button><button class="btn danger" id="budClear">🗑 Tout effacer</button></div>
    <p class="hint">Les modifications sont enregistrées dès que tu quittes le champ.</p></div>`;
  html += importCardHTML();
  html += recsCardHTML();
  html += `<div class="card"><h2>Rappel des garanties</h2><label class="hint" for="warnDays">Signaler une garantie comme « bientôt expirée » ce nombre de jours avant la fin :</label>
    <input class="field num" id="warnDays" inputmode="numeric" value="${warnDays()}" style="margin-top:8px;max-width:120px"></div>`;
  for (const k of ["rentree", "epargne", "invest"]) {
    const lbl = { rentree: "Sources de rentrées", epargne: "Comptes épargne", invest: "Types d'investissement" }[k];
    html += `<div class="card"><h2>${lbl}</h2><input class="field" id="list-${k}" value="${esc(settings[k].join(", "))}" aria-label="${lbl}"><p class="hint">Sépare les choix par des virgules.</p></div>`;
  }
  html += `<div class="card"><h2>Exporter mes données</h2>
    <p class="hint" style="margin-top:0">Fichier CSV de toutes tes opérations, à ouvrir dans Excel ou à coller dans ton tableau de suivi.</p>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn primary" id="dl">Télécharger le CSV</button><button class="btn" id="cp">Copier le CSV</button></div>
    <p class="hint">Sauvegarde complète (budgets, abonnements, dettes…), sans les factures qui restent dans ton Drive.</p>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" id="dlAll">Sauvegarde complète (JSON)</button>
    <label class="btn" for="importFile" style="cursor:pointer">Importer un fichier</label><input type="file" id="importFile" accept=".json,application/json" hidden></div>
    ${bkFsOK() ? `<p class="hint" style="margin-bottom:0">La sauvegarde réécrit toujours le même fichier, choisi une fois. <button type="button" class="linkbtn" id="bkChange">Choisir un autre fichier</button></p>` : ""}
    <p class="hint">Importer ajoute les données du fichier (par exemple l'export de l'ancienne version) à celles que tu as déjà, sans rien effacer.</p></div>
    <div class="card"><h2>Installer sur ton téléphone</h2><p class="hint" style="margin:0">iPhone : dans Safari, bouton Partager puis « Sur l'écran d'accueil ». Android : dans Chrome, menu ⋮ puis « Ajouter à l'écran d'accueil ».</p>
</div>
  <div class="card about"><h2>À propos</h2>
    <p class="about-lead">Bourselle, c'est ton budget et l'argent que tu partages avec tes proches, au même endroit.</p>
    <ul class="about-ess">
      <li><span>💰</span><span>Fais des économies grâce aux bons plans : des réductions près de chez toi et des codes promo en ligne.</span></li>
      <li><span>📊</span><span>Tu suis tes dépenses et tes budgets du mois.</span></li>
      <li><span>🤝</span><span>Tu partages des frais, tu lances une cagnotte ou un projet entre amis, et chacun paie de banque à banque : l'argent ne passe jamais par Bourselle.</span></li>
      <li><span>🔍</span><span>La loupe répond à tes questions, comme « Puis-je dépenser 200 € ce mois-ci ? ».</span></li>
      <li><span>⚙️</span><span>Et si tu en as besoin, active d'autres fonctions dans Paramètres : notes de frais, garanties, patrimoine ou défis d'épargne entre amis.</span></li>
      <li><span>🔒</span><span>Tes données restent dans ton propre Drive ou OneDrive.</span></li>
    </ul>
    <button type="button" class="btn" id="aboutTour" style="width:100%;margin-top:8px">▶️ Revoir la visite guidée</button>
    <details class="about-more-d"><summary>En savoir plus</summary>
      <ul>
        <li>Pas de connexion à ta banque : tu n'as jamais à donner tes identifiants bancaires.</li>
        <li>Bourselle n'a accès qu'au dossier « Bourselle » de ton Drive ou OneDrive.</li>
        <li>Notre serveur ne garde que ce que tu partages avec d'autres (groupes, demandes de paiement, cagnottes) et ton tag. Jamais ton budget.</li>
        <li>Pas de publicité, pas de revente de données.</li>
        <li>Connexion avec Google ou Microsoft, verrouillage par Face ID, empreinte ou code, et plusieurs appareils en même temps.</li>
        <li>Bourselle est gratuite. Elle peut toucher une commission quand tu profites d'un bon plan.</li>
      </ul></details>
    <div class="ver-row"><span class="hint">Version ${APP_VERSION}</span><button class="btn" id="forceUpdate">Charger la dernière version</button></div>
    <p class="hint" style="margin:10px 0 0"><a href="privacy.html?lang=${window.LANG === "en" ? "en" : "fr"}" target="_blank" rel="noopener">Confidentialité</a> · <a href="conditions.html?lang=${window.LANG === "en" ? "en" : "fr"}" target="_blank" rel="noopener">Conditions d'utilisation</a></p></div>
    ${typeof resetCardHTML === "function" ? resetCardHTML() : ""}`;
  view.innerHTML = html;
  if (typeof socBindTagCard === "function") socBindTagCard();
  if (typeof accBindCard === "function") accBindCard();
  if (typeof lockBind === "function") lockBind(view);
  if (typeof patriBindHome === "function") patriBindHome();
  if (typeof pushBind === "function") pushBind();
  { const b = document.getElementById("payEdit"); if (b) b.onclick = editPay; const sh = document.getElementById("payShare"); if (sh) sh.onclick = () => shareText("Pour me payer :", payLinkUrl(0, "")); }
  document.querySelectorAll("#themeSeg [data-th]").forEach(b => b.onclick = () => { try { localStorage.setItem("bourselle-theme", b.dataset.th); } catch (e) {} applyTheme.cur = applyTheme(b.dataset.th); render(); });
  document.querySelectorAll("[data-feat]").forEach(b => b.onclick = () => { const on = !featOn(b.dataset.feat); featSet(b.dataset.feat, on); toast(on ? "Ajouté à Suivis" : "Caché (rien n'est effacé)"); });
  const fu = document.getElementById("forceUpdate");
  if (fu) fu.onclick = () => forceUpdate();
  if (typeof fbBind === "function") fbBind();
  if (typeof resetBind === "function") resetBind();
  { const ap = document.getElementById("aboutPlus"); if (ap) ap.onclick = () => showPlus(); }
  { const an = document.getElementById("aboutNdf"); if (an) an.onclick = () => { if (!featOn("frais")) featSet("frais", true); switchTab("frais"); }; }
  view.querySelectorAll("[data-f]").forEach(inp => inp.onchange = () => {
    const c = settings.cats[Number(inp.dataset.i)], f = inp.dataset.f;
    if (f === "budget") c.budget = parseAmount(inp.value) || 0;
    else if (f === "name") { if (!inp.value.trim()) { inp.value = c.name; return; } c.name = inp.value.trim(); }
    else c.color = inp.value;
    saveSettings(); render();
  });
  view.querySelectorAll("[data-delcat]").forEach(b => b.onclick = () => deleteCat(Number(b.dataset.delcat)));
  document.getElementById("budEstim").onclick = () => budEstimate();
  document.getElementById("budReset").onclick = () => budRestore();
  document.getElementById("budClear").onclick = () => budClear();
  document.getElementById("addCat").onclick = () => {
    settings.cats.push({ id: "c" + Date.now().toString(36), name: "Nouvelle catégorie", budget: 0, color: "#8e9eab", fixe: false });
    saveSettings(); render();
  };
  for (const k of ["rentree", "epargne", "invest"]) document.getElementById("list-" + k).onchange = e => {
    const v = e.target.value.split(",").map(s => s.trim()).filter(Boolean);
    if (v.length) { settings[k] = v; saveSettings(); }
  };
  bindRecsCard();
  document.getElementById("setCur").onchange = e => changeCurrency(e.target.value);
  const urc = document.getElementById("useRegionCur"); if (urc) urc.onclick = () => { const sel = document.getElementById("setCur"); if (sel) sel.value = urc.dataset.c; changeCurrency(urc.dataset.c); };
  document.getElementById("setLang").onchange = e => { if (typeof setLang === "function") setLang(e.target.value); };
  document.getElementById("impBtn2").onclick = startImport;
  document.getElementById("warnDays").onchange = e => { const v = parseInt(e.target.value, 10); if (v > 0 && v < 1000) { settings.warnDays = v; saveSettings(); render(); } else e.target.value = warnDays(); };
  document.getElementById("dl").onclick = exportCSV;
  document.getElementById("dlAll").onclick = () => backupDownload();
  { const bc = document.getElementById("bkChange"); if (bc) bc.onclick = () => bkWriteSame(true, true); }
  document.getElementById("importFile").onchange = async e => {
    const f = e.target.files && e.target.files[0]; e.target.value = "";
    if (!f) return;
    try {
      const d = JSON.parse(await f.text());
      if (!d || (d.app !== "bourselle" && d.app !== "mon-budget")) throw new Error("format");
      if (!allItems().length && !Object.keys(groups || {}).length && !Object.keys(debts || {}).length) { restoreData(d); return; }   // appli vide : on recharge tout
      if (d.anon && store && store.id === "local" && typeof anonSecret === "function" && !anonSecret(false)) { try { localStorage.setItem("bourselle-anon", d.anon); } catch (e) {} }
      const n = importData(d);
      render(); toast(`${n} élément${n > 1 ? "s" : ""} importé${n > 1 ? "s" : ""}`);
    } catch (err) { toast("Ce fichier n'est pas une sauvegarde de Bourselle."); }
  };
  { const rv = document.getElementById("revokeDrive"); if (rv) rv.onclick = () => {
    if (rv.dataset.c !== "1") { rv.dataset.c = "1"; rv.textContent = "Confirmer : il faudra de nouveau autoriser Bourselle"; return; }
    if (dirty || saving) { toast("Patiente, l'enregistrement est en cours…"); flush(); return; }
    signOut(true);
  }; }
  { const at = document.getElementById("aboutTour"); if (at) at.onclick = () => typeof tourOpen === "function" && tourOpen(true); }
  { const b = document.getElementById("accNameSave"); if (b) b.onclick = () => {
    const f = document.getElementById("accFirst").value.trim().replace(/\s+/g, " ").slice(0, 30), l = document.getElementById("accLast").value.trim().replace(/\s+/g, " ").slice(0, 40);
    if (!f) { toast("Indique au moins ton prénom"); document.getElementById("accFirst").focus(); return; }
    const first = !settings.firstName; settings.firstName = f; settings.lastName = l; saveSettings(); render(); toast("C'est noté ✓");
    if (first && typeof socRefresh === "function") setTimeout(socRefresh, 300);
  }; }
  document.getElementById("logout").onclick = e => {
    const b = e.currentTarget;
    if (dirty || saving) { toast("Patiente, l'enregistrement est en cours…"); flush(); return; }
    if (store && store.id === "local") { leaveTrialAsk(); return; }
    if (b.dataset.c !== "1") { b.dataset.c = "1"; b.textContent = store && store.id === "local" ? "Confirmer (tes données restent sur cet appareil)" : "Confirmer la déconnexion"; setTimeout(() => { b.dataset.c = ""; b.textContent = b.dataset.l; }, 3000); return; }
    signOut();
  };
  for (const [bid, pid] of [["linkGoogle", "google"], ["linkMicrosoft", "microsoft"]]) { const lb = document.getElementById(bid); if (lb) lb.onclick = () => linkAccount(pid); }
  document.getElementById("cp").onclick = async () => { try { await navigator.clipboard.writeText(buildCSV()); toast("CSV copié"); } catch (e) { toast("Copie impossible ici"); } };
}

function buildCSV(filter) {
  const rows = [["Date", "Type", "Catégorie / source", "Note", "Montant", "Fixe", "Note de frais", "Statut", "Justificatifs", "Article garanti", "Fin de garantie", "Magasin", "N° de série", "Infos garantie", "Montant d'origine", "Devise d'origine", "Taux", "Montant HT", "TVA", "Taux de TVA"].map(h => window.T ? T(h) : h)];
  const all = [];
  for (const [k, d] of Object.entries(months)) for (const [id, t] of Object.entries(d.items || {})) if (!filter || filter(t)) all.push(t);
  all.sort((a, b) => a.date.localeCompare(b.date));
  for (const t of all) rows.push([t.date.split("-").reverse().join("/"), TYPES.find(x => x.id === t.type)?.label || t.type,
    t.type === "depense" ? catById(t.cat).name : t.cat, t.note || "", String(t.amount).replace(".", ","), t.fixe ? "Fixe" : "Variable",
    t.ndf ? "Oui" : "", t.ndf ? (t.ndfStatus === "rembourse" ? "Remboursée" + (t.ndfPaidOn ? " le " + t.ndfPaidOn.split("-").reverse().join("/") : "") : "À rembourser") : "",
    String((t.files || []).length || ""), t.warranty ? t.warranty.item : "", t.warranty ? frDate(t.warranty.end) : "",
    t.warranty ? t.warranty.shop || "" : "", t.warranty ? t.warranty.serial || "" : "", t.warranty ? t.warranty.info || "" : "",
    t.orig ? String(t.orig.amount).replace(".", ",") : "", t.orig ? t.orig.cur : "", t.orig ? String(t.orig.rate).replace(".", ",") : "",
    ...(() => { if (!t.vat) return ["", "", ""]; const k = t.orig && t.vat.cur === t.orig.cur && t.orig.rate ? 1 / t.orig.rate : 1, v = Math.round(t.vat.amount * k * 100) / 100;
      return [String(Math.round((t.amount - v) * 100) / 100).replace(".", ","), String(v).replace(".", ","), t.vat.rate != null ? String(t.vat.rate).replace(".", ",") + " %" : (t.vat.rates || []).map(e => String(e.rate).replace(".", ",") + " %").join(" + ")]; })()]);
  return "﻿" + rows.map(r => r.map(v => /[;"\n]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : v).join(";")).join("\r\n");
}
function downloadURL(url, filename) {
  const a = document.createElement("a"); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
}
function saveFile(filename, data) {
  const type = filename.endsWith(".csv") ? "text/csv;charset=utf-8" : filename.endsWith(".json") ? "application/json" : "application/octet-stream";
  const u = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type }));
  downloadURL(u, filename); setTimeout(() => URL.revokeObjectURL(u), 60000);
  return true;
}
function importData(d) {
  let n = 0;
  for (const [k, m] of Object.entries(d.months || {})) {
    months[k] = months[k] || { items: {} };
    for (const [id, t] of Object.entries((m && m.items) || {})) {
      if (months[k].items[id]) continue;
      const { files, ...rest } = t; months[k].items[id] = rest; n++;
    }
  }
  for (const [id, x] of Object.entries(d.subs || {})) if (!subs[id]) { subs[id] = x; n++; }
  for (const [id, x] of Object.entries(d.debts || {})) if (!debts[id]) { debts[id] = x; n++; }
  for (const [id, x] of Object.entries(d.recs || {})) if (!recs[id]) { recs[id] = x; n++; }
  for (const [id, x] of Object.entries(d.goals || {})) if (!goals[id]) { goals[id] = x; n++; }
  for (const [id, x] of Object.entries(d.groups || {})) if (!groups[id]) { groups[id] = x; n++; }
  for (const [id, x] of Object.entries(d.tontines || {})) if (!tontines[id]) { tontines[id] = x; n++; }
  for (const [id, x] of Object.entries(d.trips || {})) if (!trips[id]) { trips[id] = x; n++; }
  for (const [id, x] of Object.entries(d.accounts || {})) if (!accounts[id]) { accounts[id] = x; n++; }
  if (d.patri && d.patri.items) { if (!patri.items) patri.items = {}; if (!patri.hist) patri.hist = {}; for (const [id, x] of Object.entries(d.patri.items)) if (!patri.items[id]) { patri.items[id] = x; n++; } }
  if (d.settings && Array.isArray(d.settings.cats)) {
    for (const c of d.settings.cats) {
      const mine = settings.cats.find(x => x.id === c.id);
      if (!mine) settings.cats.push(c); else if (!mine.budget && c.budget) mine.budget = c.budget;
    }
    for (const k of ["rentree", "epargne", "invest"]) if (Array.isArray(d.settings[k])) settings[k] = Array.from(new Set([...settings[k], ...d.settings[k]]));
    if (d.settings.warnDays) settings.warnDays = d.settings.warnDays;
  }
  scheduleSave();
  return n;
}
function exportCSV() { saveFile(`bourselle-${todayISO()}.csv`, buildCSV()); }

let banner = "";
function showBanner(t) { banner = `<div class="banner">${esc(t)}</div>`; }
const view = document.getElementById("view");
// Ordre des suivis : d'abord un ordre par défaut (du plus courant au plus rare), puis il s'adapte à
// ce que chaque personne ouvre le plus souvent sur son appareil. Recalculé à l'ouverture de l'app
// seulement, pour que les onglets ne bougent pas pendant qu'on s'en sert.
const SUBS_DEF = [["dettes", "Dettes"], ["economies", "Économies"], ["objectifs", "Objectifs"], ["abos", "Abonnements"], ["garanties", "Garanties"], ["frais", "Frais"], ["patrimoine", "Patrimoine"]];
const SUB_IC = { dettes: icI("trend"), economies: icI("sprout"), objectifs: icI("target"), abos: icI("repeat"), garanties: icI("shield"), frais: icI("receipt"), patrimoine: icI("bank") };
const SUB_KEY = "bourselle-suivis";
function subUse() { try { return JSON.parse(localStorage.getItem(SUB_KEY) || "{}") || {}; } catch (e) { return {}; } }
function bumpSub(k) { try { const u = subUse(); u[k] = (u[k] || 0) + 1; localStorage.setItem(SUB_KEY, JSON.stringify(u)); } catch (e) {} }
const SUBS = SUBS_DEF;   // ordre fixe : abonnements, tontines, objectifs, économies, partage, dettes, frais, garanties
let lastSub = SUBS[0][0];
function isSub(t) { return SUBS.some(([k]) => k === t); }
// ---------- Deux versions : simple et complète ----------
// Simple : le budget du mois, l'année, puis dans Suivis le partage des frais, les dettes (je dois / on me doit),
// le plan d'économies et les objectifs. Complète : tout.
// Le choix est gardé dans les réglages (donc sur tous les appareils du compte) ; un lien « ?version=simple » le propose aux nouveaux.
const SIMPLE_SUBS = ["dettes", "economies", "objectifs", "abos", "garanties"];   // dans cet ordre
{
  const v = new URLSearchParams(location.search).get("version");
  if (v === "simple" || v === "complete") { try { localStorage.setItem("bourselle-mode", v); sessionStorage.setItem("bourselle-mode-url", v); } catch (e) {} history.replaceState(null, "", location.pathname + location.hash); }
}
// Le dernier choix fait sur cet appareil l'emporte (il est enregistré tout de suite, même si l'app est fermée aussitôt) ;
// sinon celui du compte ; sinon, pour un premier lancement, la version simple.
function isSimple() {
  let m = ""; try { m = localStorage.getItem("bourselle-mode") || ""; } catch (e) {}
  if (!m && typeof settings !== "undefined" && settings && settings.mode) m = settings.mode;
  return (m || "simple") === "simple";
}
// Fonctions qu'on peut montrer ou cacher (Paramètres › Fonctions). Par défaut : visibles en version complète, cachées en
// version simple ; une fonction déjà utilisée reste toujours visible tant qu'on ne la coupe pas soi-même.
const FEATS = [["economies", "Plan d'économies", "des pistes pour dépenser moins, catégorie par catégorie"], ["garanties", "Garanties", "la date de fin de garantie de tes achats"],
  ["frais", "Notes de frais", "tickets photographiés, classeur à envoyer"], ["patrimoine", "Patrimoine et comptes", "tes biens, tes comptes et leur solde"], ["defis", "Défis d'épargne entre amis", "épargner à plusieurs, chacun à son rythme"]];
const FEAT_CORE = ["dettes", "objectifs", "abos"];
function featUsed(k) {
  try {
    if (k === "economies") return !!(settings.eco && Object.keys(settings.eco).length);
    if (k === "garanties") return garItems().length > 0;
    if (k === "frais") return allItems().some(t => t.ndf) || Object.keys(trips || {}).length > 0;
    if (k === "patrimoine") return Object.values(accounts || {}).some(a => a && a.anchor) || Object.keys(accounts || {}).length > 1 || Object.keys((patri && patri.items) || {}).length > 0;   // sans créer de compte par défaut
    if (k === "defis") return typeof CHALS !== "undefined" && CHALS.length > 0;
  } catch (e) {}
  return false;
}
function featOn(k) {
  if (FEAT_CORE.includes(k)) return true;
  const f = settings && settings.feat; if (f && k in f) return !!f[k];
  return !isSimple() || featUsed(k);
}
function featSet(k, on) { settings.feat = { ...(settings.feat || {}), [k]: !!on }; saveSettings(); render(); }
const visibleSubs = () => SUBS.filter(([k]) => featOn(k));
const subAllowed = t => !isSub(t) || featOn(t);
function setMode(m) {
  settings.mode = m; delete settings.feat; try { localStorage.setItem("bourselle-mode", m); } catch (e) {}
  if (!subAllowed(tab)) tab = "mois";
  if (!subAllowed(lastSub)) lastSub = SIMPLE_SUBS[0];
  saveSettings(); render(); toast(m === "simple" ? "Version simple activée" : "Version complète activée");
}
function render() {
  if (typeof bonsNavSync === "function") bonsNavSync();
  if (!subAllowed(tab) || tab === "tontines") tab = "mois";
  document.body.classList.toggle("mode-simple", isSimple());
  document.body.classList.toggle("tab-reglages", tab === "reglages");
  document.body.classList.toggle("ep-nohero", ((tab === "partage" || tab === "accueil") && !openGroup) || tab === "home" || (typeof SV_HEAD !== "undefined" && SV_HEAD.includes(tab)));
  if (tab !== "bons") document.body.classList.remove("bp-nohero");
  { const sb = document.querySelector("header .nm .sub"); if (sb) sb.textContent = ""; }
  {
    const u = store && store.user ? store.user() : {}, first = settings.firstName || (store && store.id === "local" ? "" : String((u && u.name) || "").trim().split(/[\s@]/)[0]);
    const nm = first ? first.charAt(0).toUpperCase() + first.slice(1) : "";
    document.getElementById("helloName").textContent = nm; { const av = document.getElementById("avatar"); av.dataset.init = (nm || "B").charAt(0).toUpperCase(); av.textContent = av.dataset.init; if (typeof avPaint === "function") avPaint(av); }
    { const h = document.querySelector("header .nm .hello"); if (h) h.textContent = typeof funHello === "function" ? (nm ? funHello() : funHello().replace(/,$/, " !")) : (nm ? "Bonjour," : "Bonjour !"); }
    const n = alertsList().reduce((a, x) => a + x.n, 0); document.getElementById("bellDot").hidden = !n;
    if (typeof chatBtnSync === "function") chatBtnSync();
  }
  const arrows = !["home", "accueil", "bons", "garanties", "abos", "dettes", "recherche", "objectifs", "economies", "partage", "tontines", "patrimoine"].includes(tab);
  if (!document.getElementById("app").hidden) document.getElementById("fab").hidden = tab === "economies" || tab === "bons" || (tab === "accueil" && (!!openDeal || (typeof openProject !== "undefined" && !!openProject)));
  document.getElementById("prev").style.visibility = arrows ? "visible" : "hidden";
  document.getElementById("next").style.visibility = arrows ? "visible" : "hidden";
  if (tab === "accueil" && !(typeof openDeal !== "undefined" && openDeal) && !(typeof openProject !== "undefined" && openProject)) tab = "partage";
  if (tab === "home") { if (typeof renderHome === "function") renderHome(); else { tab = "mois"; renderMois(); } }
  else if (tab === "bons" && typeof renderBons === "function") renderBons(); else if (tab === "accueil") renderAccueil(); else if (tab === "mois") renderMois(); else if (tab === "annee") renderAnnee(); else if (tab === "frais") renderFrais();
  else if (tab === "garanties") renderGaranties(); else if (tab === "abos") renderAbos(); else if (tab === "dettes") renderDettes(); else if (tab === "recherche") renderRecherche(); else if (tab === "objectifs") renderObjectifs(); else if (tab === "economies" && typeof renderEconomies === "function") renderEconomies(); else if (tab === "partage") renderPartage(); else if (tab === "tontines") renderTontines(); else if (tab === "patrimoine") renderPatrimoine(); else renderReglages();
  if (typeof svApply === "function") svApply(tab);
  const nGar = garItems().filter(x => garStatus(x.warranty) === "soon").length;
  const nAbo = Object.values(subs).filter(x => subStatus(x).st === "soon").length;
  const nFrais = allItems().filter(x => x.type === "depense" && x.ndf && x.ndfStatus !== "rembourse").length;
  const nTon = 0;
  const cnt = document.getElementById("garCnt"); cnt.hidden = !(nGar + nAbo + nTon); cnt.textContent = nGar + nAbo + nTon;
  const sn = document.getElementById("subnav");
  sn.hidden = !isSub(tab);
  if (isSub(tab)) {
    const c = { patrimoine: 0, frais: nFrais, garanties: nGar, abos: nAbo, dettes: 0, objectifs: 0, economies: 0, partage: 0, tontines: nTon };
    // Rubriques en bulles (comme les proches et les catégories de bons plans) ; un rond orange = quelque chose à voir
    sn.innerHTML = `<div class="seg sub-bub" role="tablist">${visibleSubs().map(([k, l]) => `<button type="button" role="tab" aria-pressed="${k === tab}" data-sub="${k}"><span class="sb-ic" aria-hidden="true">${SUB_IC[k] || "•"}${c[k] ? `<i class="cnt">${c[k]}</i>` : ""}</span><span class="sb-l">${l}</span></button>`).join("")}</div>`;
    sn.querySelectorAll("[data-sub]").forEach(b => b.onclick = () => switchTab(b.dataset.sub));
    // On centre l'onglet actif en faisant défiler seulement la rangée d'onglets : scrollIntoView ferait aussi bouger la page
    // (sur iPhone, la barre du bas remontait).
    const act = sn.querySelector('[aria-pressed="true"]'), seg = sn.querySelector(".seg");
    if (act && seg) seg.scrollLeft = Math.max(0, act.offsetLeft - seg.offsetLeft - (seg.clientWidth - act.offsetWidth) / 2);
  }
  if (typeof epFeedRefresh === "function") epFeedRefresh();
  document.body.classList.toggle("tab-home", tab === "home");
  { const hb = settings.homeBg || "auto", on = tab === "home" || settings.homeBgAll;
    if (on && hb !== "auto" && hb !== "none" && hb) document.body.dataset.hbg = hb; else delete document.body.dataset.hbg;
    if (on && hb === "auto" && typeof dynSkyNow === "function" && dynSkyNow()) document.body.dataset.sky = dynSkyNow(); else delete document.body.dataset.sky; }
  if (typeof funApplyTheme === "function") funApplyTheme();
  if (typeof funCheck === "function" && store && !document.getElementById("app").hidden) { try { funCheck(); } catch (e) { console.error(e); } if (!funStoryAuto.done) { funStoryAuto.done = 1; try { funStoryAuto(); } catch (e) {} } }
}
function switchTab(t) {
  // « Partage » est réuni dans « Entre proches » : l'ancien onglet ne sert plus qu'à afficher un achat groupé, une cagnotte ou un paiement ouvert
  if (t === "accueil" && !(typeof openDeal !== "undefined" && openDeal) && !(typeof openProject !== "undefined" && openProject)) t = "partage";
  if (t === "suivis") t = lastSub;
  if (!subAllowed(t)) t = SIMPLE_SUBS.includes(lastSub) ? lastSub : SIMPLE_SUBS[0];
  if (isSub(t)) { if (t !== tab) bumpSub(t); lastSub = t; }
  tab = t;
  if (t !== "accueil" && typeof openDeal !== "undefined") { openDeal = null; dealState = null; if (typeof openProject !== "undefined") openProject = null; }
  document.querySelectorAll("nav.tabs button").forEach(b => b.setAttribute("aria-selected", String(b.dataset.tab === t || (b.dataset.tab === "suivis" && isSub(t)) || (b.dataset.tab === "partage" && t === "accueil") || (b.dataset.tab === "mois" && (t === "annee" || t === "recherche")))));
  // iPhone : un champ encore actif (clavier ouvert) en changeant d'onglet laissait la barre du bas décalée.
  const ae = document.activeElement; if (ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)) ae.blur();
  render(); window.scrollTo(0, 0); if (typeof iosFixBar === "function") iosFixBar();
}
// iPhone / iPad : la barre du bas doit rester collée en bas dans tous les onglets.
const IS_IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
if (IS_IOS) {
  document.documentElement.classList.add("ios");
  // Pas de zoom automatique en touchant un champ (le zoom restait après et décalait la barre) ; le zoom avec deux doigts reste possible.
  const vp = document.querySelector('meta[name="viewport"]');
  if (vp && !/maximum-scale/.test(vp.content)) vp.content += ", maximum-scale=1";
  // Après la fermeture du clavier, iOS laisse parfois les éléments fixes décalés : on force un recalcul.
  document.addEventListener("focusout", () => setTimeout(iosFixBar, 60));
  if (window.visualViewport) visualViewport.addEventListener("resize", () => setTimeout(iosFixBar, 60));
}
function iosFixBar() {
  if (!IS_IOS) return;
  requestAnimationFrame(() => { window.scrollTo(window.scrollX, window.scrollY); const n = document.querySelector("nav.tabs"); if (n) { n.style.transform = "translate3d(0,0,0.1px)"; void n.offsetHeight; n.style.transform = ""; } });
}
document.querySelectorAll("nav.tabs button").forEach(b => b.onclick = () => { if (b.dataset.tab === "accueil" && typeof openDeal !== "undefined") { openDeal = null; dealState = null; if (typeof openProject !== "undefined") openProject = null; } switchTab(b.dataset.tab); });
function step(d) {
  if (tab === "annee" || tab === "frais") cur.y += d;
  else { cur.m += d; if (cur.m < 1) { cur.m = 12; cur.y--; } if (cur.m > 12) { cur.m = 1; cur.y++; } }
  render();
}
document.getElementById("searchBtn").onclick = () => { if (typeof smFocusNext !== "undefined") { smFocusNext = true; if (typeof Q !== "undefined" && tab !== "recherche") Q.text = ""; } switchTab("recherche"); const t = document.getElementById("qText"); if (t && !t.value) t.focus(); };
document.getElementById("bellBtn").onclick = () => showAlerts();
// Œil : cacher / afficher les montants (pratique en public ; gardé sur cet appareil)
function applyHideAmounts(on) {
  document.documentElement.classList.toggle("hide-amounts", on);
  const b = document.getElementById("eyeBtn"); if (b) { b.setAttribute("aria-pressed", String(on)); b.setAttribute("aria-label", on ? "Afficher les montants" : "Cacher les montants"); }
}
// Tous les montants écrits dans un texte (« +120 € ce mois-ci », légendes, comparaisons, totaux des graphiques…) sont repérés
// et entourés d'un <span class="mmask"> : l'œil les floute aussi.
const MONEY_RE = /(?:[-+−]\s?)?(?:\d[\d\u00a0\u202f\s.,']*\d|\d)\s?(?:€|\$US|US\$|\$|£|CHF|FCFA|F\s?CFA|XOF|XAF|CFA|MAD|DH|GNF|CDF|KMF)|(?:€|\$|£)\s?\d[\d\u00a0\u202f\s.,]*/g;
function maskMoney(root) {
  if (!root) return;
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: n => {
    const p = n.parentNode; if (!p || !n.nodeValue || !/\d/.test(n.nodeValue)) return NodeFilter.FILTER_REJECT;
    if (p.closest && p.closest(".mmask, script, style, textarea, input, select, option, [contenteditable], .num, .big, .amt")) return NodeFilter.FILTER_REJECT;
    MONEY_RE.lastIndex = 0; return MONEY_RE.test(n.nodeValue) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT; } });
  const list = []; while (w.nextNode()) list.push(w.currentNode);
  for (const n of list) {
    const p = n.parentNode;
    if (p.namespaceURI === "http://www.w3.org/2000/svg") { p.classList.add("mmask"); continue; }   // texte d'un graphique
    const txt = n.nodeValue, frag = document.createDocumentFragment(); let last = 0; MONEY_RE.lastIndex = 0; let m;
    while ((m = MONEY_RE.exec(txt))) {
      if (m.index > last) frag.appendChild(document.createTextNode(txt.slice(last, m.index)));
      const sp = document.createElement("span"); sp.className = "mmask"; sp.textContent = m[0]; frag.appendChild(sp); last = m.index + m[0].length;
    }
    if (last < txt.length) frag.appendChild(document.createTextNode(txt.slice(last)));
    p.replaceChild(frag, n);
  }
}
{ let pend = false; new MutationObserver(() => { if (pend || !document.documentElement.classList.contains("hide-amounts")) return; pend = true; requestAnimationFrame(() => { pend = false; maskMoney(document.body); }); })
    .observe(document.body, { childList: true, subtree: true, characterData: true }); }
applyHideAmounts((() => { try { return localStorage.getItem("bourselle-hide") === "1"; } catch (e) { return false; } })());
document.getElementById("eyeBtn").onclick = () => {
  const on = !document.documentElement.classList.contains("hide-amounts");
  try { localStorage.setItem("bourselle-hide", on ? "1" : "0"); } catch (e) {}
  applyHideAmounts(on); if (on) maskMoney(document.body); toast(on ? "Montants cachés" : "Montants affichés");
};
document.getElementById("askFab").onclick = () => typeof showAssistant === "function" && showAssistant();
{ const av = document.getElementById("avatar"); av.onclick = () => showProfileMenu(); av.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); showProfileMenu(); } }; }
document.getElementById("prev").onclick = () => step(-1);
document.getElementById("next").onclick = () => step(1);

let toastT;
function toast(t, ms) { const el = document.getElementById("toast"); el.textContent = t; el.style.display = "block"; clearTimeout(toastT); toastT = setTimeout(() => el.style.display = "none", ms || 3200); }

// ---------- Formulaire ----------
let form = null;
const MAX_FILE = 20 * 1024 * 1024;
function parseNum(s) { const v = parseFloat(String(s).replace(/\s/g, "").replace(",", ".")); return isFinite(v) ? v : NaN; }
function parseAmount(s) { const v = parseFloat(String(s).replace(/\s/g, "").replace(",", ".")); return isFinite(v) ? Math.round(v * 100) / 100 : NaN; }
function openSheet(tx) {
  const editing = !!tx;
  { const il = document.getElementById("impLink"); if (il) { il.hidden = editing || tab === "frais"; il.onclick = () => { closeSheet(); setTimeout(startImport, 250); }; } }
  const base = cur.y === now.getFullYear() && cur.m === now.getMonth() + 1 ? todayISO() : `${ym(cur.y, cur.m)}-01`;
  form = editing ? { ...clone(tx), oldKey: tx.date.slice(0, 7) }
    : { id: newId(), type: "depense", amount: "", cat: defCat("courses"), date: tab === "frais" ? todayISO() : base, note: "", fixe: false, ndf: tab === "frais", ndfStatus: "a_rembourser" };
  form.files = form.files || []; form.uploaded = []; form.removed = []; form.busy = 0; form.repeat = ""; hideGarAsk();
  form.vat = form.vat ? clone(form.vat) : null; form.ndfType = form.ndfType || ""; form.ndfMotif = form.ndfMotif || ""; form.ndfClient = form.ndfClient || "";
  const w = form.warranty || null;
  form.gar = { on: !!w, months: w ? (w.months ?? 0) : 24, end: w ? w.end : "" };
  document.getElementById("gItem").value = w ? w.item || "" : "";
  document.getElementById("gShop").value = w ? w.shop || "" : "";
  document.getElementById("gSerial").value = w ? w.serial || "" : "";
  document.getElementById("gInfo").value = w ? w.info || "" : "";
  document.getElementById("gEnd").value = w ? w.end : "";
  form.ocur = form.orig && form.orig.cur ? form.orig.cur : baseCurrency();
  form.orate = form.orig && form.orig.rate ? form.orig.rate : "";
  form.orateManual = !!(form.orig && form.orig.manual);
  form.orateSrc = form.orig && form.orig.rateDay ? { src: "hist", day: form.orig.rateDay } : null;
  const amt0 = form.orig && form.orig.amount != null ? form.orig.amount : form.amount;
  document.getElementById("fAmount").value = amt0 === "" ? "" : String(amt0).replace(".", ",");
  const cs = document.getElementById("fCur");
  if (cs) {
    cs.innerHTML = APP_CURRENCIES.map(([c]) => `<option value="${c}">${esc(curSymOf(c) === c ? c : curSymOf(c) + " " + c)}</option>`).join("");
    cs.value = form.ocur;
    cs.onchange = () => { form.ocur = cs.value; form.orate = ""; form.orateManual = false; drawFx(true); };
  }
  drawFx(false);
  document.getElementById("fDate").value = form.date;
  document.getElementById("fNote").value = form.note || "";
  document.getElementById("fDelete").hidden = !editing;
  { const sh = document.getElementById("fShare"); if (sh) sh.hidden = !(editing && form.type === "depense" && typeof shareExpenseWith === "function"); }
  drawForm();
  document.getElementById("sheetRoot").classList.add("open");
  if (!editing) setTimeout(() => document.getElementById("fAmount").focus(), 60);
}
function drawFx(fetchRate) {
  const line = document.getElementById("fxLine"); if (!line || !form) return;
  const base = baseCurrency(), cur = form.ocur || base;
  line.hidden = cur === base;
  if (cur === base) return;
  const show = info => {
    if (!form || form.ocur !== cur) return;
    const ri = document.getElementById("fRate");
    if (!form.orate && info) form.orate = fxRound(info.rate);
    if (ri && document.activeElement !== ri) ri.value = form.orate ? numStr(form.orate) : "";
    const src = document.getElementById("fxSrc");
    form.orateSrc = info && info.src === "hist" ? { src: "hist", day: info.day } : null;
    if (src) src.innerHTML = !info ? "Indique le taux de change." : info.src === "fixe" ? "Parité fixe." : info.src === "hist" ? `Taux BCE du ${esc(frDate(info.day))} (date du ticket) : <a href="${esc(info.url)}" target="_blank" rel="noopener">Frankfurter</a>. Tu peux le corriger.` : info.src === "manuel" ? "Taux saisi à la main." : info.src === "enregistre" ? "Taux enregistré avec l'opération. Tu peux le corriger." : info.src === "dernier" ? "Dernier taux utilisé (taux du jour indisponible hors connexion)." : `Taux du jour : <a href="${esc(info.url)}" target="_blank" rel="noopener">${esc(info.src)}</a>. Tu peux le corriger (taux de ta banque ou de ton transfert).`;
    fxPreview();
  };
  document.getElementById("fxBase").textContent = `1 ${curSymOf(base)} =`;
  document.getElementById("fxCur").textContent = curSymOf(cur);
  if (form.orate && !fetchRate) { show(form.orig && form.orig.rateDay && !form.orateManual ? { rate: form.orate, src: "hist", day: form.orig.rateDay, url: "https://frankfurter.dev" } : { rate: form.orate, src: form.orig ? (form.orateManual ? "manuel" : "enregistre") : "dernier" }); return; }
  const d = document.getElementById("fDate").value;
  const hist = form.ndf && form.type === "depense" && /^\d{4}-\d{2}-\d{2}$/.test(d) && d < todayISO();
  document.getElementById("fxSrc").textContent = hist ? "Recherche du taux à la date du ticket…" : "Recherche du taux du jour…";
  (hist ? fxRateAt(cur, d).then(i => i || fxRate(cur)) : fxRate(cur)).then(show);
}
function fxPreview() {
  const el = document.getElementById("fxEq"); if (!el || !form) return;
  const a = parseAmount(document.getElementById("fAmount").value), r = parseNum(document.getElementById("fRate").value);
  el.textContent = a > 0 && r > 0 ? `≈ ${eur(Math.round(a / r * 100) / 100)}` : "";
}
document.getElementById("fAmount").addEventListener("input", () => { if (form && form.ocur && form.ocur !== baseCurrency()) fxPreview(); });
document.getElementById("fRate").addEventListener("input", e => { if (!form) return; form.orate = parseNum(e.target.value) || ""; form.orateManual = true; fxPreview(); });
// ---------- TVA (notes de frais) ----------
const VAT_CHOICES = [0, 2.1, 5.5, 10, 20, 8.5, 18, 19.25];
const money = (v, c) => c && c !== baseCurrency() ? fmtCur(c, v) : eur(v);
const vatTxt = r => window.LANG === "en" ? String(r) + "%" : String(r).replace(".", ",") + " %";
const vatNum = (v, c) => NO_CENTS.includes(c) ? String(Math.round(v)) : numStr((Math.round(v * 100) / 100).toFixed(2));
function vatTtc() { const a = parseAmount(document.getElementById("fAmount").value); return a > 0 ? a : 0; }
function drawNdfType() {
  const ts = document.getElementById("fNdfType"); if (!ts || !form || typeof NDF_TYPES === "undefined") return;
  if (!ts.options.length) ts.innerHTML = NDF_TYPES.map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join("");
  ts.value = ndfTypeNorm(form.ndfType) || ndfTypeOf({ note: document.getElementById("fNote").value, cat: form.cat, vat: form.vat });
  const m = document.getElementById("fNdfMotif"), c = document.getElementById("fNdfClient");
  if (document.activeElement !== m) m.value = form.ndfMotif || ""; if (document.activeElement !== c) c.value = form.ndfClient || "";
}
function drawVat() {
  drawNdfType();
  const sel = document.getElementById("fVatRate"), inp = document.getElementById("fVat"), sum = document.getElementById("vatSum");
  if (!sel || !form) return;
  const v = form.vat, multi = v && v.rates && v.rates.length > 1;
  const rates = [...VAT_CHOICES]; if (v && v.rate != null && !rates.includes(v.rate)) rates.push(v.rate);
  sel.innerHTML = `<option value="">Sans TVA</option>` + rates.map(r => `<option value="${r}">${esc(vatTxt(r))}</option>`).join("") + (multi ? `<option value="multi">Plusieurs taux</option>` : "");
  sel.value = !v ? "" : multi ? "multi" : v.rate != null ? String(v.rate) : "";
  if (document.activeElement !== inp) inp.value = v && v.amount != null ? vatNum(v.amount, form.ocur || baseCurrency()) : "";
  inp.disabled = !v;
  const ttc = vatTtc(), c = form.ocur || baseCurrency();
  if (v && ttc > 0 && v.amount >= 0) {
    const detail = multi ? v.rates.map(e => `${vatTxt(e.rate)} : ${money(e.vat, c)}`).join(" · ") : "";
    sum.innerHTML = `<span><span>HT</span> <b class="num">${esc(money(ttc - v.amount, c))}</b></span><span><span>TVA</span> <b class="num">${esc(money(v.amount, c))}</b></span><span><span>TTC</span> <b class="num">${esc(money(ttc, c))}</b></span>${detail ? `<small>${esc(detail)}</small>` : ""}${v.estimated ? `<small>TVA calculée à partir du taux : vérifie sur le ticket.</small>` : ""}`;
  } else sum.innerHTML = v ? "" : `<small>Indique le taux de TVA du ticket pour la récupérer en comptabilité.</small>`;
}
document.getElementById("fNdfType").onchange = e => { form.ndfType = e.target.value; };
document.getElementById("fNdfMotif").addEventListener("input", e => { if (form) form.ndfMotif = e.target.value; });
document.getElementById("fNdfClient").addEventListener("input", e => { if (form) form.ndfClient = e.target.value; });
document.getElementById("fNote").addEventListener("input", () => { if (form && form.ndf) drawNdfType(); });
document.getElementById("fVatRate").onchange = e => {
  const val = e.target.value;
  if (!val) form.vat = null;
  else if (val !== "multi") { const r = parseFloat(val), ttc = vatTtc(); form.vat = { rate: r, amount: Math.round(ttc * r / (100 + r) * 100) / 100 }; }
  drawVat();
};
document.getElementById("fVat").addEventListener("input", e => { if (!form || !form.vat) return; const v = parseNum(e.target.value); form.vat.amount = v >= 0 ? v : 0; form.vat.manual = true; delete form.vat.estimated; drawVat(); });
document.getElementById("fAmount").addEventListener("input", () => {
  if (!form || !form.vat) return;
  if (form.vat.rate != null && !form.vat.manual && !(form.vat.rates && form.vat.rates.length > 1)) { const r = form.vat.rate; form.vat.amount = Math.round(vatTtc() * r / (100 + r) * 100) / 100; }
  drawVat();
});
// ---------- Changer la devise du budget ----------
// R = nombre d'unités de la nouvelle devise pour 1 unité de l'ancienne.
function convertAll(R, to) {
  const r2 = v => Math.round((Number(v) || 0) * R * 100) / 100;
  for (const d of Object.values(months)) for (const t of Object.values(d.items || {})) {
    if (t.orig && t.orig.cur === to) { t.amount = t.orig.amount; t.orig.rate = 1; }
    else { t.amount = r2(t.amount); if (t.orig && t.amount > 0) t.orig.rate = Math.round(t.orig.amount / t.amount * 1e6) / 1e6; }
  }
  for (const c of settings.cats) if (c.budget) c.budget = r2(c.budget);
  for (const x of Object.values(subs)) x.amount = r2(x.amount);
  for (const x of Object.values(recs)) x.amount = r2(x.amount);
  for (const x of Object.values(goals)) { x.target = r2(x.target); if (x.initial) x.initial = r2(x.initial); }
  for (const x of Object.values(debts)) { x.amount = r2(x.amount); if (x.monthly) x.monthly = r2(x.monthly); for (const p of x.payments || []) p.amount = r2(p.amount); }
  // Groupes : un groupe partagé ou dans sa propre devise garde ses montants (ils sont aussi ceux des autres membres) ;
  // les autres groupes sont convertis, parts comprises
  const from = baseCurrency();
  for (const g of Object.values(groups)) {
    if (g.cur && g.cur !== from) continue;
    if (g.shared || (g.members || []).some(m => m.tag)) { g.cur = from; continue; }
    for (const e of Object.values(g.expenses || {})) if (!e.deleted) {
      e.amount = r2(e.amount);
      if (e.owed) for (const k in e.owed) e.owed[k] = r2(e.owed[k]);
      if (e.mode === "amounts" && e.weights) for (const k in e.weights) e.weights[k] = r2(e.weights[k]);
      e.updated = Date.now();
    }
  }
  for (const t of Object.values(tontines)) if (t.rate) t.rate = Math.round(Number(t.rate) / R * 1e6) / 1e6;   // taux = devise de la tontine pour 1 unité du budget
  for (const a of Object.values(accounts)) if (a.anchor) a.anchor.amount = r2(a.anchor.amount);
  for (const a of Object.values((patri && patri.items) || {})) for (const p of a.hist || []) p.v = r2(p.v);
  if (patri && patri.hist) for (const k of Object.keys(patri.hist)) patri.hist[k] = r2(patri.hist[k]);
  for (const t of Object.values(trips)) { if (t.rate) t.rate = Math.round(t.rate * R * 1e4) / 1e4; if (t.amount) t.amount = r2(t.amount); }
  const fl = settings.fxLast || {}; for (const k of Object.keys(fl)) fl[k] = Math.round(fl[k] / R * 1e6) / 1e6;
}
function changeCurrency(to) {
  const from = baseCurrency(), sel = document.getElementById("setCur");
  if (to === from) return;
  const hasData = Object.values(months).some(d => Object.keys(d.items || {}).length) || Object.keys(subs).length || Object.keys(debts).length || Object.keys(goals).length || Object.keys(recs).length
    || Object.values(groups).some(g => Object.keys(liveExp(g)).length) || Object.keys(tontines || {}).length || Object.values(accounts || {}).some(a => a && a.anchor);
  if (!hasData) { settings.currency = to; applyCurrency(); saveSettings(); render(); toast(`Devise : ${to}`); return; }
  let mode = "convert";
  const f = openForm(`<div class="f2"><h3>Passer de ${esc(from)} à ${esc(to)}</h3>
    <div class="chips" id="ccMode"></div>
    <div id="ccRateWrap"><div class="fx-rate" style="margin-top:12px"><span>1 ${esc(curSymOf(from))} =</span><input id="ccRate" class="field num" inputmode="decimal" aria-label="Taux de change"><span>${esc(curSymOf(to))}</span></div>
      <p class="hint" id="ccSrc" style="margin:6px 0 0">Recherche du taux du jour…</p>
      <p class="hint" id="ccEx" style="margin:6px 0 0"></p></div>
    <p class="hint" id="ccHelp" style="margin:10px 0 0"></p></div>`, () => {
    if (mode === "convert") {
      const R = parseNum(val("ccRate"));
      if (!(R > 0)) { toast("Indique le taux de change"); return false; }
      convertAll(R, to);
    }
    settings.currency = to; applyCurrency(); localStorage.removeItem(FX_KEY);
    saveSettings(); saveMonth(); saveSubs(); saveDebts(); saveRecs(); saveGoals(); saveGroups(); saveTontines();
    render(); toast(mode === "convert" ? `Tous les montants sont convertis en ${to}` : `Devise : ${to}`);
  });
  f.querySelector("button[type=submit]").textContent = "Changer la devise";
  document.getElementById("f2Cancel").addEventListener("click", () => { if (sel) sel.value = from; });
  document.getElementById("s2bg").addEventListener("click", () => { if (sel) sel.value = from; }, { once: true });
  const help = () => {
    document.getElementById("ccRateWrap").hidden = mode !== "convert";
    document.getElementById("ccHelp").textContent = mode === "convert"
      ? "Tous tes montants (opérations, budgets, abonnements, dettes, objectifs, groupes) sont convertis à ce taux. Les opérations saisies dans la nouvelle devise retrouvent leur montant exact."
      : "Les montants ne changent pas : seul le symbole de la devise change. À choisir si tes montants étaient déjà dans la nouvelle devise.";
  };
  chipsPick("ccMode", [["convert", "Convertir mes montants"], ["label", "Changer seulement l'affichage"]], mode, v => { mode = v; help(); });
  help();
  const ex = () => { const R = parseNum(val("ccRate")); document.getElementById("ccEx").textContent = R > 0 ? `Exemple : ${fmtCur(from, 100)} → ${fmtCur(to, Math.round(100 * R * 100) / 100)}` : ""; };
  document.getElementById("ccRate").addEventListener("input", ex);
  const fx = fxFixed(to, from);
  const fill = (rate, txt) => { const el = document.getElementById("ccRate"); if (el && !el.value) el.value = numStr(fxRound(rate)); document.getElementById("ccSrc").innerHTML = txt; ex(); };
  if (fx) fill(fx, "Parité fixe.");
  else fetch(`https://open.er-api.com/v6/latest/${from}`).then(r => r.json()).then(d => {
    if (d.result === "success" && d.rates[to]) fill(d.rates[to], `Taux du jour : <a href="https://www.exchangerate-api.com" target="_blank" rel="noopener">ExchangeRate-API</a>. Tu peux le corriger.`); else throw 0;
  }).catch(() => { const c = fxCache(); const r = c && c.base === from && c.rates && c.rates[to]; if (r) fill(r, "Dernier taux connu (hors connexion)."); else document.getElementById("ccSrc").textContent = "Indique le taux de change."; });
}
function closeSheet(saved) {
  if (form && !saved) for (const id of form.uploaded) dropAsset(id);   // annulé : on retire les fichiers ajoutés
  document.getElementById("sheetRoot").classList.remove("open"); form = null;
}
function drawForm() {
  document.getElementById("typeSeg").innerHTML = TYPES.map(t => `<button type="button" aria-pressed="${t.id === form.type}" data-t="${t.id}">${t.label}</button>`).join("");
  document.querySelectorAll("#typeSeg button").forEach(b => b.onclick = () => {
    form.type = b.dataset.t;
    form.cat = form.type === "depense" ? defCat("courses") : settings[form.type][0];
    form.fixe = form.type === "depense" ? catById(form.cat).fixe : false;
    if (form.type !== "depense") form.ndf = false;
    drawForm();
  });
  const opts = form.type === "depense" ? settings.cats.map(c => ({ id: c.id, name: c.name, color: c.color })) : settings[form.type].map(s => ({ id: s, name: s }));
  if (form.type !== "depense" && !opts.some(o => o.id === form.cat)) opts.push({ id: form.cat, name: form.cat });
  document.getElementById("catLbl").textContent = { depense: "Catégorie", rentree: "Source", epargne: "Compte", invest: "Type d'investissement" }[form.type];
  document.getElementById("fCats").innerHTML = opts.map(o => `<button type="button" class="chip" aria-pressed="${o.id === form.cat}" data-c="${esc(o.id)}">${o.color ? `<span class="sw" style="background:${o.color}"></span>` : ""}${esc(o.name)}</button>`).join("");
  document.querySelectorAll("#fCats .chip").forEach(b => b.onclick = () => {
    form.cat = b.dataset.c;
    if (form.type === "depense" && !form.ndf) form.fixe = !!catById(form.cat).fixe;
    drawForm();
  });
  const isDep = form.type === "depense";
  const fx = document.getElementById("fFixe");
  fx.checked = !!form.fixe && !form.ndf; fx.disabled = !isDep || form.ndf;
  fx.closest(".toggle").style.opacity = isDep && !form.ndf ? 1 : .45;
  fx.onchange = () => form.fixe = fx.checked;
  // note de frais
  document.getElementById("ndfWrap").hidden = !isDep;
  const nd = document.getElementById("fNdf");
  nd.checked = !!form.ndf;
  nd.onchange = () => { form.ndf = nd.checked; if (form.ndf) { form.fixe = false; form.ndfStatus = form.ndfStatus || "a_rembourser"; } drawForm(); fxAuto(); };
  const st = document.getElementById("fNdfStatus");
  st.hidden = !form.ndf;
  st.querySelectorAll("button").forEach(b => { b.setAttribute("aria-pressed", String(b.dataset.s === (form.ndfStatus || "a_rembourser"))); b.onclick = () => { form.ndfStatus = b.dataset.s; drawForm(); }; });
  document.getElementById("vatBox").hidden = !(isDep && form.ndf);
  drawVat();
  drawGar();
  drawGoalPick();
  drawRep();
  document.getElementById("scanBtn").hidden = !!form.oldKey || form.type !== "depense";
  drawFiles();
  if (typeof accFormDraw === "function") accFormDraw();
}
function garEnd() {
  if (!form) return "";
  if (form.gar.months > 0) { const d = document.getElementById("fDate").value; return /^\d{4}-\d{2}-\d{2}$/.test(d) ? addMonths(d, form.gar.months) : ""; }
  return document.getElementById("gEnd").value;
}
function drawGar() {
  const isDep = form.type === "depense";
  document.getElementById("garWrap").hidden = !isDep;
  const cb = document.getElementById("fGar");
  cb.checked = form.gar.on;
  cb.onchange = () => { form.gar.on = cb.checked; drawGar(); if (cb.checked) document.getElementById("gItem").focus(); };
  document.getElementById("garFields").hidden = !form.gar.on;
  document.getElementById("gDur").innerHTML = DURS.map(([m, l]) => `<button type="button" class="chip" aria-pressed="${form.gar.months === m}" data-m="${m}">${l}</button>`).join("");
  document.querySelectorAll("#gDur .chip").forEach(b => b.onclick = () => {
    form.gar.months = Number(b.dataset.m);
    if (!form.gar.months && !document.getElementById("gEnd").value) document.getElementById("gEnd").value = addMonths(document.getElementById("fDate").value || todayISO(), 24);
    drawGar();
  });
  document.getElementById("gEnd").hidden = form.gar.months > 0;
  const end = garEnd();
  document.getElementById("gEndTxt").textContent = end ? `Garantie jusqu'au ${frDate(end)} (${leftTxt(daysUntil(end))})` : "";
}
document.getElementById("fDate").addEventListener("change", () => { if (form) { drawGar(); if (form.ndf) fxAuto(); } });
document.getElementById("gEnd").addEventListener("change", () => { if (form) drawGar(); });
// La facture d'un achat garanti vient d'être retirée : proposer de supprimer aussi la garantie.
function askDropWarranty() {
  let box = document.getElementById("garAsk");
  if (!box) { box = document.createElement("div"); box.id = "garAsk"; box.className = "banner"; document.getElementById("filesHint").after(box); }
  const item = (document.getElementById("gItem").value || "").trim() || (document.getElementById("fNote").value || "").trim();
  box.hidden = false;
  box.innerHTML = `<div style="margin-bottom:8px"><span>Cette facture servait de preuve pour la garantie</span>${item ? ` <b>« ${esc(item)} »</b>` : ""}. <span>Supprimer aussi la garantie ?</span></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn" id="garKeep">Garder la garantie</button><button type="button" class="btn danger" id="garDrop">Supprimer la garantie</button></div>`;
  document.getElementById("garKeep").onclick = () => { box.hidden = true; };
  document.getElementById("garDrop").onclick = () => { form.gar.on = false; drawGar(); box.hidden = true; toast("Garantie retirée : enregistre pour confirmer"); };
}
function hideGarAsk() { const b = document.getElementById("garAsk"); if (b) b.hidden = true; }
function drawFiles() {
  const box = document.getElementById("fFiles"), hint = document.getElementById("filesHint");
  let html = form.files.map((f, i) => `<button type="button" class="file" data-i="${i}" aria-label="Voir ${esc(f.name)}">
      ${String(f.type).startsWith("image/") ? `<img data-fid="${esc(f.id)}" alt="">` : `<span class="pdf">PDF</span>`}
      <span class="x" data-x="${i}" role="button" aria-label="Retirer ${esc(f.name)}">✕</span></button>`).join("");
  for (let k = 0; k < form.busy; k++) html += `<div class="file busy"><span class="hint">Envoi…</span></div>`;
  if (assets) html += `<label class="file add" for="fFileInput">+ Photo<br>ou PDF</label>`;
  box.innerHTML = html; hydrate(box);
  hint.textContent = assets ? (form.files.length ? "Touche un justificatif pour le voir ou le télécharger." : "Prends la facture en photo ou choisis un PDF (20 Mo max).")
    : "Les factures demandent un compte Google ou Microsoft (pas disponible sur ce téléphone sans compte).";
  box.querySelectorAll(".file[data-i]").forEach(b => b.onclick = ev => {
    const x = ev.target.closest("[data-x]");
    const f = form.files[Number(b.dataset.i)];
    if (x) {
      form.files.splice(Number(b.dataset.i), 1);
      if (form.uploaded.includes(f.id)) { dropAsset(f.id); form.uploaded = form.uploaded.filter(id => id !== f.id); }
      else form.removed.push(f.id);
      drawFiles();
      if (!form.files.length && form.gar.on) askDropWarranty();
      return;
    }
    openViewer(f);
  });
}
document.getElementById("fFileInput").onchange = e => { const picked = Array.from(e.target.files || []); e.target.value = ""; uploadPicked(picked); };
async function uploadPicked(picked) {
  if (!assets || !form) return;
  const f0 = form;
  for (const file of picked) {
    if (file.size > MAX_FILE) { toast(`« ${file.name} » dépasse 20 Mo.`); continue; }
    const ext = (file.name.split(".").pop() || "").toLowerCase();
    let type = file.type;
    if (!type) type = ext === "pdf" ? "application/pdf" : ext === "png" ? "image/png" : ["jpg", "jpeg"].includes(ext) ? "image/jpeg" : "";
    if (!["image/jpeg", "image/png", "image/webp", "image/gif", "application/pdf"].includes(type)) { toast("Format non accepté : utilise une photo JPG/PNG ou un PDF."); continue; }
    f0.busy++; if (form === f0) drawFiles();
    try {
      const res = await assets.uploadFile(file, type);
      f0.files.push({ id: res.id, name: res.name || ("facture." + (type === "application/pdf" ? "pdf" : "jpg")), type: res.type });
      f0.uploaded.push(res.id);
      if (form !== f0) dropAsset(res.id);   // formulaire fermé entre-temps
    } catch (err) {
      const c = err && err.code;
      if (c === "auth") showReconnect();
      toast(c === "quota" ? "Ton Drive est plein." : c === "auth" ? "Reconnecte-toi puis réessaie." : "Envoi impossible. Vérifie ta connexion et réessaie.");
    }
    f0.busy--; if (form === f0) drawFiles();
  }
}
document.getElementById("fab").onclick = () => tab === "accueil" || (tab === "partage" && !openGroup) ? showAddMenu() : tab === "abos" ? editSub(null) : tab === "dettes" ? editDebt(null) : tab === "patrimoine" ? editAsset(null) : tab === "objectifs" ? editGoal(null) : tab === "partage" ? editGroupExpense(openGroup, null) : tab === "tontines" ? editTontine(null) : openSheet(null);
document.getElementById("sheetBg").onclick = () => closeSheet(false);
document.getElementById("fCancel").onclick = () => closeSheet(false);
document.getElementById("fShare").onclick = () => { const t = { amount: Number(form.amount) || 0, label: form.note || catById(form.cat).name, date: form.date }; closeSheet(); setTimeout(() => shareExpenseWith(t), 260); };
document.getElementById("fDelete").onclick = () => {
  if (!form) return;
  const btn = document.getElementById("fDelete");
  const gar = form.gar && form.gar.on, nf = (form.files || []).length;
  if (btn.dataset.confirm !== "1") {
    btn.dataset.confirm = "1"; btn.textContent = "Confirmer ?";
    if (gar || nf) toast(gar ? "La garantie et la facture de cet achat seront aussi supprimées." : "La facture jointe sera aussi supprimée.");
    setTimeout(() => { btn.dataset.confirm = ""; btn.textContent = "Supprimer"; }, 4000); return;
  }
  btn.dataset.confirm = ""; btn.textContent = "Supprimer";
  for (const id of form.uploaded) dropAsset(id);
  deleteTx(form.id, form.oldKey); closeSheet(true); toast(gar ? "Opération et garantie supprimées" : "Opération supprimée");
  saveNow();
};
document.getElementById("sheet").onsubmit = e => {
  e.preventDefault();
  if (form.busy) { toast("Patiente, la facture est en cours d'envoi…"); return; }
  const amountIn = parseAmount(document.getElementById("fAmount").value);
  const date = document.getElementById("fDate").value;
  if (!(amountIn > 0)) { toast("Indique un montant supérieur à 0"); document.getElementById("fAmount").focus(); return; }
  const ocur = form.ocur || baseCurrency(), foreign = ocur !== baseCurrency();
  const orate = foreign ? parseNum(document.getElementById("fRate").value) : 1;
  if (foreign && !(orate > 0)) { toast("Indique le taux de change"); document.getElementById("fRate").focus(); return; }
  const amount = foreign ? Math.round(amountIn / orate * 100) / 100 : amountIn;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { toast("Choisis une date"); return; }
  const isNdf = form.type === "depense" && !!form.ndf;
  if (isNdf && typeof ndfAllowed === "function" && !ndfAllowed(form.id, date)) { showPlus("ndf"); return; }
  if (isNdf && !settings.ndfTrial) { settings.ndfTrial = todayISO(); saveSettings(); }   // début du mois d'essai des notes de frais
  const tx = { id: form.id, type: form.type, amount, cat: form.cat, date, note: document.getElementById("fNote").value.trim().slice(0, 80),
    fixe: form.type === "depense" && !isNdf ? !!form.fixe : false, created: form.created || Date.now(), files: form.files };
  if (typeof accFormApply === "function") accFormApply(tx);
  if (form.type === "depense" && form.gar.on) {
    const end = garEnd();
    const item = document.getElementById("gItem").value.trim() || tx.note;
    if (!item) { toast("Indique le nom de l'article garanti"); document.getElementById("gItem").focus(); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(end)) { toast("Choisis la date de fin de garantie"); return; }
    tx.warranty = { item: item.slice(0, 80), months: form.gar.months, end,
      shop: document.getElementById("gShop").value.trim().slice(0, 60), serial: document.getElementById("gSerial").value.trim().slice(0, 60),
      info: document.getElementById("gInfo").value.trim().slice(0, 200) };
  }
  if (isNdf) { tx.ndf = true; tx.ndfStatus = form.ndfStatus || "a_rembourser"; if (tx.ndfStatus === "rembourse") tx.ndfPaidOn = form.ndfPaidOn || todayISO(); }
  if (isNdf) {
    tx.ndfType = document.getElementById("fNdfType").value || ndfTypeOf({ note: tx.note, cat: tx.cat, vat: form.vat });
    const mo = document.getElementById("fNdfMotif").value.trim(), cl = document.getElementById("fNdfClient").value.trim();
    if (mo) tx.ndfMotif = mo.slice(0, 120); if (cl) tx.ndfClient = cl.slice(0, 80);
  }
  if (form.type === "depense" && form.vat && form.vat.amount >= 0 && form.vat.amount < amountIn) {
    const v = form.vat; tx.vat = { rate: v.rate ?? null, amount: Math.round(v.amount * 100) / 100, ht: Math.round((amountIn - v.amount) * 100) / 100, cur: ocur };
    if (v.rates && v.rates.length > 1) tx.vat.rates = v.rates;
  }
  if (foreign) {
    tx.orig = { cur: ocur, amount: amountIn, rate: orate };
    if (form.orateManual) tx.orig.manual = true;
    else if (form.orateSrc && form.orateSrc.day) tx.orig.rateDay = form.orateSrc.day;
    settings.fxLast = { ...(settings.fxLast || {}), [ocur]: orate }; saveSettings();
  }
  if (form.rec) tx.rec = form.rec;
  if ((tx.type === "epargne" || tx.type === "invest") && form.goal && goals[form.goal]) tx.goal = form.goal;
  const old = form.oldKey, removed = form.removed, repeat = !form.oldKey && !isNdf ? form.repeat : "";
  closeSheet(true);
  for (const id of removed) dropAsset(id);
  const k = date.slice(0, 7).split("-");
  if (tab === "mois" || tab === "reglages") { cur.y = Number(k[0]); cur.m = Number(k[1]); }
  upsertTx(tx, old);
  if (!isNdf) fileFolderSync(tx);   // fichiers rangés dans le dossier de la catégorie
  if (repeat) {
    const rid = newId();
    recs[rid] = { type: tx.type, amount: tx.amount, cat: tx.cat, note: tx.note, freq: repeat, next: advance(date, repeat), until: "", active: true, created: Date.now() };
    months[date.slice(0, 7)].items[tx.id].rec = rid; saveMonth(date.slice(0, 7));
    saveRecs(); applyRecurring(); render();
  }
  toast(old ? "Opération modifiée" : isNdf ? "Note de frais ajoutée" : "Opération ajoutée");
};

// ---------- Rangement des fichiers dans le Drive : un dossier par catégorie ----------
// Bourselle @tag / Logement, Courses… (dépenses) · Rentrées · Épargne · Investissements. Les notes de frais ont leur propre rangement.
const TYPE_DIR = { rentree: "Rentrées", epargne: "Épargne", invest: "Investissements" };
const fileDir = tx => tx.type === "depense" ? catById(tx.cat).name : TYPE_DIR[tx.type] || "Autres";
async function fileFolderSync(tx) {
  if (!assets || !store || !store.placeFile || tx.ndf || !(tx.files || []).length) return;
  const dir = fileDir(tx); let ch = false;
  for (const f of tx.files) {
    if (f.dir === dir) continue;
    try {
      const ext = (String(f.name).split(".").pop() || "").toLowerCase(), base = String(f.name).replace(/\.[^.]+$/, "");
      await store.placeFile(f.id, [dir], `${tx.date} ${(tx.note || base || dir).slice(0, 60)}${ext && ext.length <= 4 ? "." + ext : ""}`);
      f.dir = dir; ch = true;
    } catch (e) {}
  }
  if (ch) { const k = tx.date.slice(0, 7); if (months[k] && months[k].items[tx.id]) { months[k].items[tx.id].files = tx.files; saveMonth(k); } }
}
// Crée d'avance les dossiers des catégories (une fois par liste de catégories)
async function driveFoldersInit() {
  if (!assets || !store || !store.ensureFolder || store.id === "local") return;
  const dirs = [...settings.cats.map(c => c.name), ...Object.values(TYPE_DIR)];
  const sig = store.id + ":" + dirs.join("|");
  try { if (localStorage.getItem("bourselle-dirs") === sig) return; } catch (e) {}
  for (const d of dirs) { try { await store.ensureFolder([d]); } catch (e) { return; } }
  try { localStorage.setItem("bourselle-dirs", sig); } catch (e) {}
}
// Dossier racine au nom de l'utilisateur : « Bourselle @tag » (Google Drive ; dans OneDrive, c'est le dossier d'app Bourselle)
async function driveRootName(tag) {
  if (!tag || !store || !store.renameRoot) return;
  const name = "Bourselle @" + tag, k = "bourselle-root:" + store.id;
  try { if (localStorage.getItem(k) === name) return; } catch (e) {}
  try { await store.renameRoot(name); localStorage.setItem(k, name); } catch (e) {}
}

// ---------- Visionneuse de justificatifs ----------
let vFile = null;
function extFor(f) {
  const n = String(f.name || ""); const e = n.includes(".") ? n.split(".").pop().toLowerCase() : "";
  if (["jpg", "jpeg", "png", "webp", "gif", "pdf"].includes(e)) return n;
  const map = { "application/pdf": "pdf", "image/png": "png", "image/webp": "webp", "image/gif": "gif" };
  return (n || "facture") + "." + (map[f.type] || "jpg");
}
async function openViewer(f) {
  vFile = f;
  document.getElementById("vName").textContent = f.name || "Justificatif";
  const body = document.getElementById("vBody");
  body.innerHTML = `<span class="hint" style="color:#fff">Chargement…</span>`;
  document.getElementById("viewer").classList.add("on");
  try {
    const u = await fileURL(f.id);
    if (vFile !== f) return;
    body.innerHTML = String(f.type).startsWith("image/")
      ? `<img src="${u}" alt="${esc(f.name)}">`
      : `<iframe src="${u}" title="${esc(f.name)}"></iframe>`;
  } catch (e) {
    body.innerHTML = `<span class="hint" style="color:#fff">Ce justificatif n'a pas pu être chargé${e.code === "not_found" ? " : il a été supprimé du Drive" : ""}.</span>`;
  }
}
document.getElementById("vClose").onclick = () => { document.getElementById("viewer").classList.remove("on"); document.getElementById("vBody").innerHTML = ""; vFile = null; };
document.getElementById("vDl").onclick = async () => {
  if (!vFile) return;
  try { const u = await fileURL(vFile.id); downloadURL(u, extFor(vFile)); }
  catch (e) { toast("Ce justificatif n'est plus disponible."); }
};
document.getElementById("vOpen").onclick = async () => {
  if (!vFile) return;
  try { const u = await fileURL(vFile.id); window.open(u, "_blank"); } catch (e) { toast("Ouverture impossible."); }
};

// ---------- Garanties ----------
function renderGaranties() {
  const items = garItems().map(x => ({ ...x, st: garStatus(x.warranty), d: daysUntil(x.warranty.end) }));
  const by = st => items.filter(x => x.st === st).sort((a, b) => st === "exp" ? b.d - a.d : a.d - b.d);
  const soon = by("soon"), ok = by("ok"), exp = by("exp");
  document.getElementById("periodLabel").textContent = "Garanties";
  document.getElementById("resCap").textContent = "Articles encore sous garantie";
  const big = document.getElementById("resBig"); big.textContent = String(soon.length + ok.length); big.className = "big num";
  document.getElementById("resPill").innerHTML = soon.length ? `<span class="pill" style="background:var(--w-soon);color:#fff">${soon.length} bientôt expirée${soon.length > 1 ? "s" : ""}</span>` : "";
  const tile = (n, lbl, col) => `<div class="tile"><div class="k"><span class="sw" style="background:${col}"></span>${lbl}</div><div class="v num">${n}</div></div>`;
  let html = banner + `<div class="tiles" style="grid-template-columns:repeat(3,1fr)">${tile(ok.length, "Sous garantie", "var(--w-ok)")}${tile(soon.length, "Bientôt", "var(--w-soon)")}${tile(exp.length, "Expirées", "var(--w-exp)")}</div>`;
  const label = { ok: "Sous garantie", soon: "Bientôt expirée", exp: "Expirée" };
  const card = x => {
    const w = x.warranty, start = new Date(x.date + "T12:00:00"), end = new Date(w.end + "T12:00:00");
    const pct = Math.max(0, Math.min(100, (Date.now() - start) / Math.max(1, end - start) * 100));
    const n = x.files ? x.files.length : 0;
    return `<div class="gar ${x.st}"><div class="top"><span class="n">${esc(w.item)}</span><span class="st">${label[x.st]}</span></div>
      <div class="s">Jusqu'au <b>${esc(frDate(w.end))}</b> · ${esc(leftTxt(x.d))}<br>
      Acheté le ${esc(frDate(x.date))} · ${esc(eur(x.amount))}${w.shop ? " · " + esc(w.shop) : ""}${w.serial ? "<br>N° de série : " + esc(w.serial) : ""}${w.info ? "<br>" + esc(w.info) : ""}</div>
      <div class="bar"><i style="width:${pct}%"></i></div>
      <div class="acts">${n ? `<button class="btn" data-act="view" data-id="${esc(x.id)}">Voir la facture</button>` : `<span class="hint" style="color:var(--bad)">Pas de facture jointe</span>`}
        <button class="btn" data-act="edit" data-id="${esc(x.id)}">${n ? "Modifier" : "Ajouter la facture"}</button>
        <button class="btn danger" data-act="drop" data-id="${esc(x.id)}" aria-label="Supprimer la garantie de ${esc(w.item)}">Supprimer la garantie</button></div></div>`;
  };
  const section = (list, title, col, empty) => `<div class="sec-h"><span class="sw" style="background:${col}"></span>${title} <small class="hint">(${list.length})</small></div>
    ${list.length ? `<div class="gar-list">${list.map(card).join("")}</div>` : `<div class="empty">${empty}</div>`}`;
  if (!items.length) html += `<div class="card"><div class="empty">Aucun article sous garantie pour l'instant.<br>Quand tu ajoutes une dépense, coche « Cet achat est sous garantie ».</div></div>`;
  else {
    html += section(soon, `Expirent dans moins de ${warnDays()} jours`, "var(--w-soon)", "Aucune garantie n'expire bientôt.");
    html += section(ok, "Sous garantie", "var(--w-ok)", "Aucune.");
    html += section(exp, "Expirées", "var(--w-exp)", "Aucune.");
  }
  html += `<p class="hint" style="text-align:center;margin:4px 0 0">Les garanties qui arrivent à terme s'affichent aussi en tête de l'onglet Mois. Délai d'alerte réglable dans Réglages.</p>`;
  view.innerHTML = html;
  view.querySelectorAll("[data-act]").forEach(b => b.onclick = () => {
    const x = items.find(i => i.id === b.dataset.id); if (!x) return;
    if (b.dataset.act === "drop") {   // retire la garantie, garde la dépense et sa facture
      if (b.dataset.c !== "1") { b.dataset.c = "1"; b.textContent = "Confirmer ?"; toast("La dépense et sa facture sont conservées."); setTimeout(() => { if (b.isConnected) { b.dataset.c = ""; b.textContent = "Supprimer la garantie"; } }, 4000); return; }
      const t = months[x.key] && months[x.key].items[x.id]; if (t) { delete t.warranty; saveMonth(x.key); render(); saveNow(); toast("Garantie supprimée"); }
      return;
    }
    if (b.dataset.act === "view") openViewer(x.files[0]);
    else { const { key, st, d, ...tx } = x; openSheet(tx); }
  });
}

// ---------- Formulaire générique (abonnements, dettes) ----------
let form2 = null;
function openForm(html, onSave, onDelete) {
  const f = document.getElementById("sheet2");
  f.innerHTML = `<div class="grab"></div>${html}<div class="actions">
    ${onDelete ? `<button type="button" class="btn danger" id="f2Del">Supprimer</button>` : ""}
    <button type="button" class="btn" id="f2Cancel">Annuler</button><button type="submit" class="btn primary">Enregistrer</button></div>`;
  form2 = { onSave };
  document.getElementById("sheet2Root").classList.add("open");
  document.getElementById("f2Cancel").onclick = closeForm;
  const del = document.getElementById("f2Del");
  if (del) del.onclick = () => {
    if (del.dataset.c !== "1") { del.dataset.c = "1"; del.textContent = "Confirmer ?"; setTimeout(() => { del.dataset.c = ""; del.textContent = "Supprimer"; }, 3000); return; }
    onDelete(); closeForm();
  };
  const first = f.querySelector("input"); if (first) setTimeout(() => first.focus(), 60);
  return f;
}
function closeForm() { document.getElementById("sheet2Root").classList.remove("open"); form2 = null; }
document.getElementById("s2bg").onclick = closeForm;
document.getElementById("sheet2").onsubmit = e => { e.preventDefault(); if (form2 && form2.onSave() !== false) closeForm(); };
const val = id => (document.getElementById(id)?.value || "").trim();
const fld = (id, label, attrs = "") => `<label class="lbl" for="${id}">${label}</label><input class="field" id="${id}" ${attrs}>`;
function chipsPick(containerId, options, current, onPick) {
  const el = document.getElementById(containerId);
  const draw = cur => {
    el.innerHTML = options.map(([v, l]) => `<button type="button" class="chip" aria-pressed="${v === cur}" data-v="${esc(v)}">${esc(l)}</button>`).join("");
    el.querySelectorAll(".chip").forEach(b => b.onclick = () => { onPick(b.dataset.v); draw(b.dataset.v); });
  };
  draw(current);
}
function addDays(iso, n) { const d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; }
function addTx(tx) {
  const key = tx.date.slice(0, 7);
  months[key] = months[key] || { items: {} };
  months[key].items[newId()] = { ...tx, created: Date.now() };
  saveMonth(key);
}

// ---------- Abonnements ----------
const FREQS = [["semaine", "Chaque semaine"], ["mois", "Chaque mois"], ["trimestre", "Chaque trimestre"], ["semestre", "Chaque semestre"], ["an", "Chaque année"]];
const FREQ_M = { semaine: 12 / 52, mois: 1, trimestre: 3, semestre: 6, an: 12 };
const FREQ_SHORT = { semaine: "/ sem.", mois: "/ mois", trimestre: "/ trim.", semestre: "/ sem.", an: "/ an" };
function advance(iso, freq) { return freq === "semaine" ? addDays(iso, 7) : addMonths(iso, FREQ_M[freq] || 1); }
function nextOcc(sub) {
  let d = sub.next; if (!/^\d{4}-\d{2}-\d{2}$/.test(d || "")) return "";
  for (let k = 0; k < 800 && daysUntil(d) < 0; k++) d = advance(d, sub.freq);
  return d;
}
function monthlyCost(sub) { return (Number(sub.amount) || 0) / (FREQ_M[sub.freq] || 1); }
function subStatus(sub) {
  if (sub.status === "resilie") return { st: "off", label: "Résilié", why: sub.endedOn ? `Résilié le ${frDate(sub.endedOn)}` : "Résilié" };
  const nx = nextOcc(sub);
  if (sub.engEnd) {
    const dE = daysUntil(sub.engEnd);
    if (dE >= 0 && dE <= warnDays()) {
      const lim = sub.preavis ? addDays(sub.engEnd, -Number(sub.preavis)) : "";
      return { st: "soon", label: "Fin d'engagement", why: `Engagement jusqu'au ${frDate(sub.engEnd)}${lim ? ` · à résilier avant le ${frDate(lim)}` : ""}` };
    }
  }
  if (nx && (sub.freq === "an" || sub.freq === "semestre") && daysUntil(nx) <= 30)
    return { st: "soon", label: "Renouvellement", why: `Se renouvelle le ${frDate(nx)} (${leftTxt(daysUntil(nx))})` };
  return { st: "ok", label: "Actif", why: sub.engEnd && daysUntil(sub.engEnd) >= 0 ? `Engagé jusqu'au ${frDate(sub.engEnd)}` : "Sans engagement" };
}
function renderAbos() {
  const list = Object.entries(subs).map(([id, x]) => ({ ...x, id, s: subStatus(x), nx: nextOcc(x) }));
  const active = list.filter(x => x.s.st !== "off");
  const perMonth = active.reduce((a, x) => a + monthlyCost(x), 0);
  document.getElementById("periodLabel").textContent = "Abonnements";
  document.getElementById("resCap").textContent = "Coût de tes abonnements par mois";
  const big = document.getElementById("resBig"); big.textContent = eur(perMonth); big.className = "big num";
  document.getElementById("resPill").innerHTML = `<span class="pill" style="background:rgba(255,255,255,.15);color:#fff">${esc(eur(perMonth * 12, true))} par an</span>`;
  const soon = list.filter(x => x.s.st === "soon"), ok = list.filter(x => x.s.st === "ok"), off = list.filter(x => x.s.st === "off");
  const byNext = (a, b) => (a.nx || "9").localeCompare(b.nx || "9");
  soon.sort(byNext); ok.sort(byNext);
  const tile = (n, lbl, col) => `<div class="tile"><div class="k"><span class="sw" style="background:${col}"></span>${lbl}</div><div class="v num">${n}</div></div>`;
  let html = banner + `<div class="tiles" style="grid-template-columns:repeat(3,1fr)">${tile(ok.length + soon.length, "Actifs", "var(--w-ok)")}${tile(soon.length, "À surveiller", "var(--w-soon)")}${tile(off.length, "Résiliés", "var(--muted)")}</div>`;
  const card = x => {
    const c = catById(x.cat), cls = x.s.st === "off" ? "off" : x.s.st;
    return `<div class="gar ${cls}"><div class="top"><span class="n">${esc(x.name)}</span><span class="st">${esc(x.s.label)}</span></div>
      <div class="top"><span class="amt num">${esc(eur(x.amount))} <small class="hint">${FREQ_SHORT[x.freq] || ""}</small></span>${x.freq !== "mois" ? `<span class="hint num">≈ ${esc(eur(monthlyCost(x)))} / mois</span>` : ""}</div>
      <div class="s">${x.s.st !== "off" && x.nx ? `Prochain prélèvement le <b>${esc(frDate(x.nx))}</b> · ` : ""}${esc(x.s.why)}<br>${esc(c.name)}${x.preavis ? ` · préavis ${esc(x.preavis)} jours` : ""}${x.note ? "<br>" + esc(x.note) : ""}</div>
      <div class="acts">${x.s.st !== "off" ? `<button class="btn primary" data-a="pay" data-id="${esc(x.id)}">Ajouter le prélèvement</button>` : ""}
        <button class="btn" data-a="edit" data-id="${esc(x.id)}">Modifier</button>
        <button class="btn" data-a="toggle" data-id="${esc(x.id)}">${x.s.st === "off" ? "Réactiver" : "Marquer résilié"}</button></div></div>`;
  };
  const section = (l, title, col, empty) => `<div class="sec-h"><span class="sw" style="background:${col}"></span>${title} <small class="hint">(${l.length})</small></div>
    ${l.length ? `<div class="gar-list">${l.map(card).join("")}</div>` : `<div class="empty">${empty}</div>`}`;
  if (!list.length) html += `<div class="card"><div class="empty">Aucun abonnement enregistré.<br>Appuie sur + pour ajouter Netflix, ton forfait mobile, la salle de sport…</div></div>`;
  else {
    html += section(soon, "À surveiller", "var(--w-soon)", "Rien à surveiller pour l'instant.");
    html += section(ok, "Actifs", "var(--w-ok)", "Aucun.");
    if (off.length) html += section(off, "Résiliés", "var(--muted)", "");
  }
  html += `<p class="hint" style="text-align:center;margin:4px 0 0">En orange : fin d'engagement dans moins de ${warnDays()} jours, ou renouvellement annuel dans moins de 30 jours.</p>`;
  view.innerHTML = html;
  view.querySelectorAll("[data-a]").forEach(b => b.onclick = () => {
    const x = list.find(i => i.id === b.dataset.id); if (!x) return;
    if (b.dataset.a === "edit") editSub(x.id);
    else if (b.dataset.a === "toggle") {
      if (x.s.st === "off") { subs[x.id].status = "actif"; delete subs[x.id].endedOn; }
      else { subs[x.id].status = "resilie"; subs[x.id].endedOn = todayISO(); }
      saveSubs(); render();
    } else if (b.dataset.a === "pay") {
      const d = x.nx || todayISO();
      addTx({ type: "depense", amount: Number(x.amount), cat: x.cat, date: d, note: x.name, fixe: true });
      subs[x.id].next = advance(d, x.freq); saveSubs(); render();
      toast(`Prélèvement du ${frDate(d)} ajouté aux dépenses`);
    }
  });
}
function editSub(id) {
  const x = id ? clone(subs[id]) : { name: "", cat: defCat("telecom"), amount: "", freq: "mois", next: todayISO(), engEnd: "", preavis: "", status: "actif", note: "" };
  let freq = x.freq, cat = x.cat;
  openForm(`<div class="f2"><h3>${id ? "Modifier l'abonnement" : "Nouvel abonnement"}</h3>
    ${fld("sName", "Nom", `placeholder="ex. Netflix, Free Mobile, Basic-Fit" value="${esc(x.name)}"`)}
    <div class="two"><div>${fld("sAmount", `Montant (${esc(curSym())})`, `inputmode="decimal" placeholder="0,00" value="${x.amount === "" ? "" : esc(String(x.amount).replace(".", ","))}"`)}</div>
      <div>${fld("sNext", "Prochain prélèvement", `type="date" value="${esc(x.next || "")}"`)}</div></div>
    <span class="lbl">Fréquence</span><div class="chips" id="sFreq"></div>
    <span class="lbl">Catégorie de dépense</span><div class="chips" id="sCat"></div>
    <div class="two"><div>${fld("sEng", "Fin d'engagement (si engagé)", `type="date" value="${esc(x.engEnd || "")}"`)}</div>
      <div>${fld("sPre", "Préavis de résiliation (jours)", `inputmode="numeric" placeholder="ex. 30" value="${esc(x.preavis || "")}"`)}</div></div>
    ${fld("sNote", "Infos", `placeholder="Identifiant client, comment résilier…" value="${esc(x.note || "")}"`)}</div>`,
    () => {
      const amount = parseAmount(val("sAmount")), name = val("sName"), next = val("sNext");
      if (!name) { toast("Indique le nom de l'abonnement"); return false; }
      if (!(amount > 0)) { toast("Indique un montant supérieur à 0"); return false; }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(next)) { toast("Indique la date du prochain prélèvement"); return false; }
      const pre = parseInt(val("sPre"), 10);
      subs[id || newId()] = { ...x, name: name.slice(0, 60), amount, next, freq, cat, engEnd: val("sEng"), preavis: pre > 0 ? pre : "", note: val("sNote").slice(0, 200), created: x.created || Date.now() };
      saveSubs(); render(); toast(id ? "Abonnement modifié" : "Abonnement ajouté");
    },
    id ? () => { delete subs[id]; saveSubs(); render(); toast("Abonnement supprimé"); } : null);
  chipsPick("sFreq", FREQS, freq, v => freq = v);
  chipsPick("sCat", settings.cats.map(c => [c.id, c.name]), cat, v => cat = v);
}

// ---------- Dettes ----------
const DEBT_KINDS = [["credit", "Crédit / prêt"], ["dois", "Je dois à quelqu'un"], ["medoit", "On me doit"]];
// Dette gardée dans une autre devise (réclamation venue de l'étranger) : affichage dans sa devise, totaux convertis
// au taux retenu à l'acceptation (xr = unités de la devise pour 1 unité de la devise du budget).
const debtForeign = x => !!(x && x.cur && x.cur !== baseCurrency() && Number(x.xr) > 0);
const debtBase = (x, v) => debtForeign(x) ? Math.round(v / Number(x.xr) * 100) / 100 : v;
// Accepte les deux ordres (montant, devise) ou (devise, montant) : deux anciennes versions de cette fonction cohabitaient
function fmtCur(v, cur) { if (typeof v === "string" && /^[A-Z]{3}$/.test(v)) [v, cur] = [cur, v]; if (!cur || cur === baseCurrency()) return eur(v); const z = NO_CENTS.includes(cur); try { return new Intl.NumberFormat(appLocale(), { style: "currency", currency: cur, minimumFractionDigits: z ? 0 : 2, maximumFractionDigits: z ? 0 : 2 }).format(v); } catch (e) { return v + " " + cur; } }
function debtFmt(x, v, short) {
  if (!debtForeign(x)) return eur(v, short);
  let f; try { f = new Intl.NumberFormat(appLocale(), { style: "currency", currency: x.cur }).format(v); } catch (e) { f = v + " " + x.cur; }
  return f + (short ? "" : ` (≈ ${eur(debtBase(x, v), true)})`);
}
function debtCalc(x) {
  const amount = Number(x.amount) || 0, paid = (x.payments || []).reduce((a, p) => a + (Number(p.amount) || 0), 0);
  let remaining, end = "", nPaid = 0;
  if (x.kind === "credit" && Number(x.monthly) > 0 && Number(x.months) > 0 && x.start) {
    const n = Number(x.months), m = Number(x.monthly), r = (Number(x.rate) || 0) / 100 / 12;
    const s0 = new Date(x.start + "T12:00:00"), t = new Date();
    nPaid = Math.max(0, Math.min(n, (t.getFullYear() - s0.getFullYear()) * 12 + t.getMonth() - s0.getMonth() + (t.getDate() >= s0.getDate() ? 1 : 0)));
    const k = n - nPaid;
    remaining = k <= 0 ? 0 : r > 0 ? m * (1 - Math.pow(1 + r, -k)) / r : amount - amount / n * nPaid;
    remaining = Math.max(0, Math.min(amount, remaining) - paid);
    end = addMonths(x.start, n - 1);
  } else remaining = Math.max(0, amount - paid);
  remaining = Math.round(remaining * 100) / 100;
  const done = x.closed || remaining <= 0.005;
  return { remaining: done ? 0 : remaining, paid, end, nPaid, done, pct: amount ? Math.min(100, (1 - (done ? 0 : remaining) / amount) * 100) : 0 };
}
function renderDettes() {
  const list = Object.entries(debts).map(([id, x]) => ({ ...x, id, c: debtCalc(x) }));
  const open = list.filter(x => !x.c.done);
  const pjT = typeof projDebtTotals === "function" ? projDebtTotals() : { owe: 0, owed: 0 };   // « Payer » compté aussi
  if (typeof SOC !== "undefined" && typeof reqLeft === "function") {   // demandes de paiement (sans dette liée)
    const linked = new Set(Object.values(debts).map(d => d.claim).filter(Boolean));
    for (const c of SOC.in || []) if (c.kind === "req" && !["settled", "cancelled", "declined"].includes(c.status) && !reqPend(c) && c.cur === baseCurrency()) pjT.owe += reqLeft(c);
    for (const c of SOC.out || []) if (c.kind === "req" && !linked.has(c.id) && !["settled", "cancelled", "declined"].includes(c.status) && c.cur === baseCurrency()) pjT.owed += reqLeft(c);
  }
  const iOwe = open.filter(x => x.kind !== "medoit").reduce((a, x) => a + debtBase(x, x.c.remaining), 0) + pjT.owe;
  const owed = open.filter(x => x.kind === "medoit").reduce((a, x) => a + debtBase(x, x.c.remaining), 0) + pjT.owed;
  const monthly = open.filter(x => x.kind === "credit").reduce((a, x) => a + (Number(x.monthly) || 0), 0);
  document.getElementById("periodLabel").textContent = "Dettes";
  document.getElementById("resCap").textContent = "Ce qu'il te reste à rembourser";
  if (typeof svDet !== "undefined") svDet = { iOwe, owed, monthly };
  const big = document.getElementById("resBig"); big.textContent = eur(iOwe); big.className = "big num";
  document.getElementById("resPill").innerHTML = owed ? `<span class="pill" style="background:rgba(255,255,255,.15);color:#fff">On te doit ${esc(eur(owed))}</span>` : "";
  let html = banner + `<div class="tiles" style="grid-template-columns:repeat(3,1fr)">
    <div class="tile"><div class="k"><span class="sw" style="background:var(--bad)"></span>Je dois</div><div class="v num">${eur(iOwe, true)}</div></div>
    <div class="tile"><div class="k"><span class="sw" style="background:#3f8f68"></span>On me doit</div><div class="v num">${eur(owed, true)}</div></div>
    <div class="tile"><div class="k"><span class="sw" style="background:var(--accent)"></span>Mensualités</div><div class="v num">${eur(monthly, true)}</div></div></div>`;
  if (typeof pushNudgeHTML === "function") html += pushNudgeHTML("pour être prévenu tout de suite quand on te rembourse ou qu'on te demande de l'argent.");
  if (typeof socInboxHTML === "function") html += socInboxHTML();
  if (typeof projDebtsHTML === "function") html += projDebtsHTML();
  const card = x => {
    const c = x.c, cls = c.done ? "done" : x.kind === "medoit" ? "owed" : "debt";
    const lab = c.done ? "Soldée" : DEBT_KINDS.find(k => k[0] === x.kind)[1];
    const pays = (x.payments || []).slice().sort((a, b) => b.date.localeCompare(a.date));
    const refused = x.kind === "medoit" && x.claimStatus === "declined";
    return `<div class="gar ${cls}${refused ? " refused" : ""}"><div class="top"><span class="n">${esc(x.name)}</span><span class="st">${esc(refused ? "Refusée" : lab)}</span></div>
      <div class="top"><span class="amt num">${c.done ? "Remboursée" : "Reste " + esc(debtFmt(x, c.remaining, true))}</span><span class="hint num">sur ${esc(debtFmt(x, Number(x.amount), true))}</span></div>
      <div class="bar"><i style="width:${c.pct}%"></i></div>${debtForeign(x) && !c.done ? `<div class="hint debt-fx">≈ ${esc(eur(debtBase(x, c.remaining)))} · ${esc(x.cur)} gardé (1 ${esc(baseCurrency())} = ${esc(numStr(fxRound(Number(x.xr))))} ${esc(x.cur)})</div>` : x.ccur ? `<div class="hint debt-fx">Réclamé en ${esc(x.ccur)}, converti en ${esc(baseCurrency())} (1 ${esc(baseCurrency())} = ${esc(numStr(fxRound(Number(x.xr))))} ${esc(x.ccur)})</div>` : ""}${typeof socDebtLine === "function" ? socDebtLine(x) : ""}
      <div class="s">${x.who ? esc(x.who) + " · " : ""}${Math.round(c.pct)} % remboursé${x.kind === "credit" && x.monthly ? `<br>Mensualité ${esc(eur(x.monthly))}${x.rate ? ` · taux ${esc(String(x.rate).replace(".", ","))} %` : ""}${c.end ? ` · dernière échéance le ${esc(frDate(c.end))}` : ""}${x.months ? ` · ${c.nPaid}/${esc(x.months)} échéances passées` : ""}` : ""}${x.due ? `<br>À rembourser avant le ${esc(frDate(x.due))}${!c.done && daysUntil(x.due) < 0 ? ` <b style="color:var(--bad)">(en retard)</b>` : ""}` : ""}${x.note ? "<br>" + esc(x.note) : ""}</div>
      ${pays.slice(0, 3).map(p => `<div class="pay"><span>${esc(frDate(p.date))}</span><span class="num">${x.kind === "medoit" ? "reçu" : "versé"} ${esc(debtFmt(x, Number(p.amount), true))}</span></div>`).join("")}${pays.length > 3 ? `<div class="pay"><span>+ ${pays.length - 3} autres remboursements</span><span></span></div>` : ""}
      <div class="acts">${!c.done ? `<button class="btn primary" data-a="pay" data-id="${esc(x.id)}">${x.kind === "medoit" ? "J'ai reçu un remboursement" : x.kind === "credit" ? "Remboursement anticipé" : "J'ai remboursé"}</button>` : ""}
        <button class="btn" data-a="edit" data-id="${esc(x.id)}">Modifier</button>
        <button class="btn" data-a="close" data-id="${esc(x.id)}">${x.closed ? "Rouvrir" : "Marquer soldée"}</button>${x.claim && typeof hideDebt === "function" ? `<button class="linkbtn" data-a="hide" data-id="${esc(x.id)}">🙈 Retirer de mon budget</button>` : ""}</div></div>`;
  };
  const section = (l, title, col) => l.length ? `<div class="sec-h"><span class="sw" style="background:${col}"></span>${title} <small class="hint">(${l.length})</small></div><div class="gar-list">${l.map(card).join("")}</div>` : "";
  if (!list.length && !(typeof PROJECTS !== "undefined" && PROJECTS.length)) html += `<div class="card"><div class="empty">Aucune dette enregistrée.<br>Appuie sur + pour ajouter un crédit, de l'argent que tu dois ou qu'on te doit.</div></div>`;
  else {
    html += section(open.filter(x => x.kind === "credit"), "Crédits et prêts", "var(--bad)");
    html += section(open.filter(x => x.kind === "dois"), "Je dois", "var(--bad)");
    html += section(open.filter(x => x.kind === "medoit"), "On me doit", "#3f8f68");
    html += section(list.filter(x => x.c.done), "Soldées", "var(--good)");
  }
  html += `<p class="hint" style="text-align:center;margin:4px 0 0">Pour un crédit, le reste dû est estimé à partir de la mensualité, du taux et des échéances passées. Le tableau d'amortissement de ta banque fait foi.</p>`;
  if (typeof hideLinkHTML === "function") html += hideLinkHTML();
  view.innerHTML = html;
  if (typeof socBindInbox === "function") socBindInbox();
  if (typeof pushNudgeBind === "function") pushNudgeBind(view);
  view.querySelectorAll("[data-pjopen]").forEach(b => b.onclick = () => showProject(b.dataset.pjopen));
  view.querySelectorAll("[data-a]").forEach(b => b.onclick = () => {
    const x = list.find(i => i.id === b.dataset.id); if (!x) return;
    if (b.dataset.a === "edit") editDebt(x.id);
    else if (b.dataset.a === "close") { debts[x.id].closed = !x.closed; saveDebts(); render(); }
    else if (b.dataset.a === "hide") hideDebt(x.id);
    else addPayment(x);
  });
}
function editDebt(id, preset) {
  const x = id ? clone(debts[id]) : { kind: "credit", name: "", who: "", amount: "", rate: "", monthly: "", start: "", months: "", due: "", note: "", payments: [], ...(preset || {}) };
  let kind = x.kind;
  const f = openForm(`<div class="f2"><h3>${id ? "Modifier la dette" : "Nouvelle dette"}</h3>
    <span class="lbl">Type</span><div class="chips" id="dKind"></div>
    ${fld("dName", "Nom", `placeholder="ex. Prêt auto, Avance de Paul" value="${esc(x.name)}"`)}
    <div class="two"><div>${fld("dWho", "Organisme ou personne", `value="${esc(x.who || "")}"`)}</div>
      <div>${fld("dAmount", `Montant emprunté / prêté (${esc(curSym())})`, `inputmode="decimal" value="${x.amount === "" ? "" : esc(String(x.amount).replace(".", ","))}"`)}</div></div>
    <div id="dCredit"><div class="two"><div>${fld("dMonthly", `Mensualité (${esc(curSym())})`, `inputmode="decimal" value="${x.monthly ? esc(String(x.monthly).replace(".", ",")) : ""}"`)}</div>
      <div>${fld("dRate", "Taux annuel (%)", `inputmode="decimal" placeholder="ex. 4,5" value="${x.rate ? esc(String(x.rate).replace(".", ",")) : ""}"`)}</div></div>
      <div class="two"><div>${fld("dStart", "1re échéance", `type="date" value="${esc(x.start || "")}"`)}</div>
      <div>${fld("dMonths", "Nombre de mensualités", `inputmode="numeric" value="${esc(x.months || "")}"`)}</div></div></div>
    <div id="dPerso">${fld("dDue", "À rembourser avant le (facultatif)", `type="date" value="${esc(x.due || "")}"`)}</div>
    <div id="dSoc">${typeof socOn === "function" && socOn() ? (x.claim ? `<p class="hint">Réclamée à <b>@${esc(x.claimTo || "")}</b> dans Bourselle.</p>`
      : `${fld("dTag", "Réclamer via Bourselle : tag de la personne (facultatif)", `placeholder="@paul-3f9k" autocapitalize="off" spellcheck="false" list="socContactsList" value="${esc(x.claimTo ? "@" + x.claimTo : "")}"`)}${typeof socContactsDatalist === "function" ? socContactsDatalist() : ""}<p class="hint" style="margin:4px 0 0">La dette apparaîtra dans son app. Réservé à Bourselle Plus.</p>`) : ""}</div>
    ${fld("dNote", "Infos", `placeholder="N° de contrat, conditions…" value="${esc(x.note || "")}"`)}</div>`,
    () => {
      const name = val("dName"), amount = parseAmount(val("dAmount"));
      if (!name) { toast("Indique un nom"); return false; }
      if (!(amount > 0)) { toast("Indique le montant"); return false; }
      const o = { ...x, kind, name: name.slice(0, 60), who: val("dWho").slice(0, 60), amount, note: val("dNote").slice(0, 200), created: x.created || Date.now() };
      if (kind === "credit") { o.monthly = parseAmount(val("dMonthly")) || ""; o.rate = parseAmount(val("dRate")) || ""; o.start = val("dStart"); o.months = parseInt(val("dMonths"), 10) || ""; o.due = ""; }
      else { o.due = val("dDue"); o.monthly = ""; o.rate = ""; o.start = ""; o.months = ""; }
      const tagEl = document.getElementById("dTag"), tg = tagEl ? tagEl.value.trim().toLowerCase().replace(/^@/, "") : "";
      if (kind === "medoit" && tg && !o.claim) {
        if (!/^[a-z0-9][a-z0-9_-]{2,23}$/.test(tg)) { toast("Ce tag n'est pas valide"); return false; }
        o.claimTo = tg;
      }
      const key = id || newId();
      debts[key] = o; saveDebts(); render(); toast(id ? "Dette modifiée" : "Dette ajoutée");
      if (o.claimTo && !o.claim && typeof socSendClaim === "function") setTimeout(() => socSendClaim(key), 50);
    },
    id ? () => { if (typeof socCancel === "function") socCancel(debts[id]); delete debts[id]; saveDebts(); render(); toast("Dette supprimée"); } : null);
  const sync = () => { f.querySelector("#dCredit").hidden = kind !== "credit"; f.querySelector("#dPerso").hidden = kind === "credit"; f.querySelector("#dSoc").hidden = kind !== "medoit"; };
  chipsPick("dKind", DEBT_KINDS, kind, v => { kind = v; sync(); });
  sync();
}
function addPayment(x) {
  const out = x.kind !== "medoit";
  openForm(`<div class="f2"><h3>${x.kind === "medoit" ? "Remboursement reçu" : "Remboursement"} · ${esc(x.name)}</h3>
    <div class="two"><div>${fld("pAmount", `Montant (${esc(debtForeign(x) ? x.cur : curSym())})`, `inputmode="decimal" placeholder="0,00"`)}</div><div>${fld("pDate", "Date", `type="date" value="${todayISO()}"`)}</div></div>
    <label class="toggle" for="pAlso" style="margin-top:12px"><span>${out ? "L'ajouter aussi à mes dépenses (Crédits)" : "L'ajouter aussi à mes rentrées"}</span><input type="checkbox" id="pAlso" ${x.kind === "credit" ? "" : "checked"}></label></div>`,
    () => {
      const amount = parseAmount(val("pAmount")), date = val("pDate");
      if (!(amount > 0)) { toast("Indique le montant"); return false; }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { toast("Choisis une date"); return false; }
      const d = debts[x.id], pay = { date, amount, pid: Math.random().toString(36).slice(2, 10) }; d.payments = (d.payments || []).concat([pay]);
      saveDebts(); if (typeof socPay === "function") socPay(x.id, pay);
      if (document.getElementById("pAlso").checked)
        addTx(out ? { type: "depense", amount: debtBase(x, amount), cat: "credits", date, note: x.name, fixe: false } : { type: "rentree", amount: debtBase(x, amount), cat: "Remboursement", date, note: x.name });
      render(); toast("Remboursement enregistré");
    }, null);
}

// ---------- Opérations automatiques ----------
const REPEAT = [["", "Non"], ["mois", "Chaque mois"], ["trimestre", "Chaque trimestre"], ["an", "Chaque année"]];
const TYPE_LABEL = { depense: "Dépense", rentree: "Rentrée", epargne: "Épargne", invest: "Investissement" };
function recName(r) { return r.note || (r.type === "depense" ? catById(r.cat).name : r.cat) || "Opération"; }
// Ajoute les opérations automatiques arrivées à échéance. Les identifiants sont fixes (r-<id>-<date>) :
// relancer cette fonction, ou l'ouvrir sur deux appareils, ne crée jamais de doublon.
function applyRecurring() {
  const today = todayISO(); let added = 0, changed = false;
  for (const [rid, r] of Object.entries(recs)) {
    if (r.active === false || !/^\d{4}-\d{2}-\d{2}$/.test(r.next || "")) continue;
    for (let g = 0; g < 120 && r.next <= today; g++) {
      if (r.until && r.next > r.until) { r.active = false; changed = true; break; }
      const key = r.next.slice(0, 7), tid = "r-" + rid + "-" + r.next;
      months[key] = months[key] || { items: {} };
      if (!months[key].items[tid]) {
        months[key].items[tid] = { type: r.type, amount: Number(r.amount), cat: r.cat, date: r.next, note: r.note || "", fixe: r.type === "depense", rec: rid, created: Date.now() };
        added++; saveMonth(key);
      }
      r.next = advance(r.next, r.freq); changed = true;
    }
  }
  // (tontines : application à part, plus d'opérations automatiques ici)
  if (changed) saveRecs();
  if (added) toast(`${added} opération${added > 1 ? "s" : ""} automatique${added > 1 ? "s" : ""} ajoutée${added > 1 ? "s" : ""}`);
  return added;
}
function drawRep() {
  const wrap = document.getElementById("repWrap"), box = document.getElementById("fRep"), hint = document.getElementById("repHint");
  if (form.rec) {
    const r = recs[form.rec];
    wrap.hidden = false; box.innerHTML = "";
    hint.textContent = r ? `Opération automatique (${REPEAT.find(x => x[0] === r.freq)?.[1].toLowerCase() || r.freq}). Pour la modifier ou l'arrêter : Réglages › Opérations automatiques.` : "Ajoutée automatiquement.";
    return;
  }
  wrap.hidden = !!form.oldKey || (form.type === "depense" && form.ndf);
  hint.textContent = form.repeat ? `Elle sera ajoutée toute seule, ${REPEAT.find(x => x[0] === form.repeat)[1].toLowerCase()}, à la même date.` : "";
  box.innerHTML = REPEAT.map(([v, l]) => `<button type="button" class="chip" aria-pressed="${v === (form.repeat || "")}" data-v="${v}">${l}</button>`).join("");
  box.querySelectorAll(".chip").forEach(b => b.onclick = () => { form.repeat = b.dataset.v; drawRep(); });
}
function recsCardHTML() {
  const list = Object.entries(recs).map(([id, r]) => ({ ...r, id })).sort((a, b) => (a.active === false) - (b.active === false) || (a.next || "").localeCompare(b.next || ""));
  return `<div class="card"><h2>Opérations automatiques<small>${list.filter(r => r.active !== false).length} active${list.length > 1 ? "s" : ""}</small></h2>
    <p class="hint" style="margin-top:0">Salaire, loyer, mensualités… ajoutés tout seuls à la bonne date. Tu peux aussi en créer une en cochant « Répéter » quand tu ajoutes une opération.</p>
    ${list.map(r => `<div class="ndf-item"><div><div class="n">${esc(recName(r))}${r.active === false ? ` <span class="badge" style="background:var(--line);color:var(--muted)">Arrêtée</span>` : ""}</div>
      <div class="s">${esc(TYPE_LABEL[r.type] || "")} · ${esc(REPEAT.find(x => x[0] === r.freq)?.[1] || r.freq)}${r.active !== false ? ` · prochaine le ${esc(frDate(r.next))}` : ""}</div></div>
      <div class="num" style="font-weight:700">${r.type === "rentree" ? "+" : "−"} ${esc(eur(r.amount))}</div>
      <div class="acts"><button class="btn" data-rec="${esc(r.id)}">Modifier</button></div></div>`).join("")}
    <button class="btn" id="addRec" style="margin-top:8px">+ Ajouter une opération automatique</button></div>`;
}
function bindRecsCard() {
  view.querySelectorAll("[data-rec]").forEach(b => b.onclick = () => editRec(b.dataset.rec));
  const a = document.getElementById("addRec"); if (a) a.onclick = () => editRec(null);
}
function editRec(id) {
  const r = id ? clone(recs[id]) : { type: "depense", amount: "", cat: defCat("logement"), note: "", freq: "mois", next: todayISO(), until: "", active: true };
  let type = r.type, cat = r.cat, freq = r.freq;
  const catOpts = () => type === "depense" ? settings.cats.map(c => [c.id, c.name]) : settings[type].map(s => [s, s]);
  openForm(`<div class="f2"><h3>${id ? "Modifier l'opération automatique" : "Nouvelle opération automatique"}</h3>
    <span class="lbl">Type</span><div class="chips" id="rType"></div>
    ${fld("rNote", "Nom", `placeholder="ex. Loyer, Salaire, Prêt auto" value="${esc(r.note || "")}"`)}
    <div class="two"><div>${fld("rAmount", `Montant (${esc(curSym())})`, `inputmode="decimal" value="${r.amount === "" ? "" : esc(String(r.amount).replace(".", ","))}"`)}</div>
      <div>${fld("rNext", "Prochaine fois le", `type="date" value="${esc(r.next || "")}"`)}</div></div>
    <span class="lbl">Fréquence</span><div class="chips" id="rFreq"></div>
    <span class="lbl" id="rCatLbl">Catégorie</span><div class="chips" id="rCat"></div>
    ${fld("rUntil", "Jusqu'au (facultatif)", `type="date" value="${esc(r.until || "")}"`)}
    ${id ? `<label class="toggle" for="rActive" style="margin-top:12px"><span>Active</span><input type="checkbox" id="rActive" ${r.active !== false ? "checked" : ""}></label>` : ""}</div>`,
    () => {
      const amount = parseAmount(val("rAmount")), next = val("rNext");
      if (!(amount > 0)) { toast("Indique un montant supérieur à 0"); return false; }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(next)) { toast("Indique la date de la prochaine fois"); return false; }
      const act = document.getElementById("rActive");
      recs[id || newId()] = { ...r, type, cat, freq, amount, next, note: val("rNote").slice(0, 60), until: val("rUntil"), active: act ? act.checked : true, created: r.created || Date.now() };
      saveRecs(); applyRecurring(); render(); toast(id ? "Opération automatique modifiée" : "Opération automatique créée");
    },
    id ? () => { delete recs[id]; saveRecs(); render(); toast("Opération automatique supprimée (les opérations déjà ajoutées restent)"); } : null);
  const drawCats = () => { document.getElementById("rCatLbl").textContent = type === "depense" ? "Catégorie" : type === "rentree" ? "Source" : "Compte / support"; chipsPick("rCat", catOpts(), cat, v => cat = v); };
  chipsPick("rType", Object.entries(TYPE_LABEL), type, v => { type = v; cat = catOpts()[0][0]; drawCats(); });
  chipsPick("rFreq", REPEAT.slice(1), freq, v => freq = v);
  drawCats();
}

// ---------- Prévision de fin de mois ----------
// Croise : opérations automatiques, abonnements, mensualités de crédit, dettes à rembourser,
// soldes des groupes partagés, notes de frais et objectifs d'épargne.
function upcomingThisMonth() {
  const today = todayISO(), key = ym(cur.y, cur.m), dim = new Date(cur.y, cur.m, 0).getDate(), eom = `${key}-${String(dim).padStart(2, "0")}`;
  const up = [];
  for (const r of Object.values(recs)) {
    if (r.active === false) continue;
    let d = r.next;
    for (let g = 0; g < 60 && d && d <= eom; g++) { if (d > today && (!r.until || d <= r.until)) up.push({ date: d, name: recName(r), amount: Number(r.amount), type: r.type, src: "Automatique" }); d = advance(d, r.freq); }
  }
  for (const s of Object.values(subs)) {
    if (s.status === "resilie") continue;
    let d = nextOcc(s);
    for (let g = 0; g < 60 && d && d <= eom; g++) { if (d > today) up.push({ date: d, name: s.name, amount: Number(s.amount), type: "depense", src: "Abonnement" }); d = advance(d, s.freq); }
  }
  // Mensualités de crédit pas encore saisies ce mois-ci (ni couvertes par une opération automatique)
  const monthItems = itemsOf(cur.y, cur.m);
  for (const [id, x] of Object.entries(debts)) {
    if (x.kind !== "credit" || x.closed || !(Number(x.monthly) > 0) || !x.start || !(Number(x.months) > 0)) continue;
    const c = debtCalc(x); if (c.done) continue;
    const day = Math.min(Number(x.start.slice(8, 10)), dim), due = `${key}-${String(day).padStart(2, "0")}`;
    if (due < x.start || due > addMonths(x.start, Number(x.months) - 1)) continue;
    const n = norm(x.name), m = Number(x.monthly);
    const covered = Object.values(recs).some(r => r.active !== false && r.type === "depense" && (r.debt === id || norm(r.note) === n || (r.cat === "credits" && Math.abs(Number(r.amount) - m) < 0.01)));
    const paid = monthItems.some(t => t.type === "depense" && (t.debt === id || (n && norm(t.note).includes(n)) || (t.cat === "credits" && Math.abs(Number(t.amount) - m) < 0.01)));
    if (!covered && !paid) up.push({ date: due, name: x.name, amount: m, type: "depense", src: due <= today ? "Crédit · pas encore saisi" : "Crédit" });
  }
  // Dettes personnelles à rembourser avant la fin du mois (ou en retard)
  for (const x of Object.values(debts)) {
    if (x.kind !== "dois" || x.closed || !x.due || x.due > eom) continue;
    const c = debtCalc(x); if (c.done) continue;
    up.push({ date: x.due, name: `${x.name}${x.who ? " (" + x.who + ")" : ""}`, amount: debtBase(x, c.remaining), type: "depense", src: x.due < today ? "Dette en retard" : "Dette" });
  }
  // Ce que je dois dans mes groupes partagés
  for (const g of Object.values(groups)) {
    const b = groupBalances(g)[g.me] || 0;
    if (b < -0.004) up.push({ date: "", name: `Partage « ${g.name} »`, amount: -b, type: "depense", src: "À rembourser" });
  }
  // Personnes à payer (« Payer plusieurs personnes ») à une date convenue d'ici la fin du mois
  if (typeof PROJECTS !== "undefined") for (const pj of PROJECTS) if (pj.role === "owner") for (const l of Object.values(pj.lines || {}))
    if (l.status === "due" && l.due && l.due <= eom) up.push({ date: l.due, name: `${l.name} · ${pj.title}`, amount: l.amount, type: "depense", src: l.due < today ? "Paiement en retard" : "Paiement prévu" });
  // (tontines : application à part)
  return up.sort((a, b) => (a.date || "9").localeCompare(b.date || "9"));
}
function forecastExtras() {
  // Argent qu'on te doit : notes de frais, prêts, groupes (pas compté dans la prévision principale)
  const ndf = allItems().filter(x => x.type === "depense" && x.ndf && x.ndfStatus !== "rembourse").reduce((a, x) => a + Number(x.amount), 0);
  const owed = Object.values(debts).filter(x => x.kind === "medoit" && !x.closed).reduce((a, x) => a + debtBase(x, debtCalc(x).remaining), 0);
  const grp = Object.values(groups).reduce((a, g) => a + Math.max(0, groupBalances(g)[g.me] || 0), 0);
  const noDue = Object.values(debts).filter(x => x.kind === "dois" && !x.closed && !x.due).reduce((a, x) => a + debtBase(x, debtCalc(x).remaining), 0);
  // Objectifs : ce qu'il faudrait encore verser ce mois-ci pour rester dans les temps
  const key = ym(cur.y, cur.m);
  let goalsNeed = 0;
  for (const [gid, gl] of Object.entries(goals)) {
    if (!gl.deadline) continue;
    const left = gl.target - goalSaved(gid); if (left <= 0) continue;
    const m = Math.max(1, monthsBetween(`${key}-01`, gl.deadline) + 1);
    const thisMonth = itemsOf(cur.y, cur.m).filter(x => x.goal === gid).reduce((a, x) => a + Number(x.amount), 0);
    goalsNeed += Math.max(0, (left + thisMonth) / m - thisMonth);
  }
  return { ndf, owed, grp, noDue, goalsNeed };
}
function forecastHTML(t) {
  if (!(cur.y === now.getFullYear() && cur.m === now.getMonth() + 1)) return "";
  const up = upcomingThisMonth(), ex = forecastExtras();
  const s = ty => up.filter(u => u.type === ty).reduce((a, u) => a + u.amount, 0);
  const reste = t.reste + s("rentree") - s("depense") - s("epargne") - s("invest");
  const day = new Date().getDate(), dim = new Date(cur.y, cur.m, 0).getDate();
  const hist = prevMonths(cur.y, cur.m, 3).map(q => totals(itemsOf(q.y, q.m))).filter(x => x.depense > 0);
  const avgVar = hist.length ? hist.reduce((a, x) => a + x.variable, 0) / hist.length : 0;
  const rythme = avgVar > 0 ? Math.max(0, avgVar - t.variable) : day >= 10 && t.variable > 0 ? t.variable / day * (dim - day) : 0;
  const color = v => v < 0 ? "var(--bad)" : "var(--good)";
  const row = (label, v, sign) => `<div class="fc-row"><span>${label}</span><b class="num" style="color:${color(v)}">${sign && v > 0 ? "+" : ""}${esc(eur(v))}</b></div>`;
  const due = ex.ndf + ex.owed + ex.grp;
  let after = reste - rythme;
  let html = `<div class="card fc"><h2>Prévision au ${dim} ${MOIS[cur.m - 1]}<small>${up.length ? up.length + " à prévoir" : ""}</small></h2>
    <div class="fc-big num" style="color:${color(reste)}">${reste > 0 ? "+" : ""}${esc(eur(reste))}</div>
    <div class="hint">Ce qu'il te restera après les prélèvements, mensualités, dettes à rembourser et rentrées prévus ce mois-ci.</div>`;
  if (rythme) html += row(`${avgVar > 0 ? "Si tes dépenses variables restent dans ta moyenne" : "Si tes dépenses variables continuent au même rythme"} (≈ ${esc(eur(rythme, true))} de plus)`, after, true);
  if (ex.goalsNeed > 0.5) { after -= ex.goalsNeed; html += row(`Et si tu verses ce qu'il faut pour tes objectifs (≈ ${esc(eur(ex.goalsNeed, true))})`, after, true); }
  if (due > 0.004) html += `<div class="fc-row"><span>On te doit aussi ${[ex.ndf && "notes de frais", ex.owed && "prêts", ex.grp && "partage"].filter(Boolean).join(", ")} : non compté, en attente</span><b class="num" style="color:#3f8f68">+ ${esc(eur(due))}</b></div>`;
  if (ex.noDue > 0.004) html += `<div class="fc-row"><span>Dettes sans date de remboursement (non comptées)</span><b class="num" style="color:var(--bad)">− ${esc(eur(ex.noDue))}</b></div>`;
  html += up.length ? `<div class="fc-list">${up.slice(0, 8).map(u => `<div class="fc-it"><span class="num">${u.date ? esc(frDate(u.date).slice(0, 5)) : "—"}</span><span>${esc(u.name)} <small class="hint" style="${/retard|pas encore/.test(u.src) ? "color:var(--bad)" : ""}">· ${esc(u.src)}</small></span><b class="num ${u.type === "rentree" ? "a in" : ""}">${u.type === "rentree" ? "+" : "−"} ${esc(eur(u.amount))}</b></div>`).join("")}${up.length > 8 ? `<div class="hint">+ ${up.length - 8} autres</div>` : ""}</div>`
    : `<p class="hint" style="margin-bottom:0">Ajoute ton salaire, ton loyer et tes mensualités en opérations automatiques (Réglages) pour une prévision plus juste.</p>`;
  return html + `</div>`;
}

// ---------- Recherche ----------
const Q = { text: "", type: "", cat: "", period: "all", facture: false, ndf: false, gar: false };
const norm = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
function searchItems() {
  const today = todayISO(), y = String(now.getFullYear());
  const from = { all: "", mois: ym(now.getFullYear(), now.getMonth() + 1) + "-01", "3m": addDays(today, -90), annee: y + "-01-01", anprec: (y - 1) + "-01-01" }[Q.period];
  const to = Q.period === "anprec" ? (y - 1) + "-12-31" : "9999";
  const words = norm(Q.text).split(/\s+/).filter(Boolean);
  const numQ = parseAmount(Q.text);
  return allItems().filter(x => {
    if (Q.type && x.type !== Q.type) return false;
    if (Q.cat && x.cat !== Q.cat) return false;
    if (from && x.date < from) return false;
    if (x.date > to) return false;
    if (Q.facture && !(x.files && x.files.length)) return false;
    if (Q.ndf && !x.ndf) return false;
    if (Q.gar && !x.warranty) return false;
    if (!words.length) return true;
    if (isFinite(numQ) && Math.abs(Number(x.amount) - numQ) < 0.005) return true;
    const hay = norm([x.note, x.type === "depense" ? catById(x.cat).name : x.cat, TYPE_LABEL[x.type], x.warranty && x.warranty.item, x.warranty && x.warranty.shop,
      String(x.amount).replace(".", ","), frDate(x.date), x.ndf ? "note de frais" : ""].join(" "));
    return words.every(w => hay.includes(w));
  }).sort((a, b) => b.date.localeCompare(a.date) || (b.created || 0) - (a.created || 0));
}
function renderRecherche() {
  document.getElementById("periodLabel").textContent = "Recherche";
  const cats = [...settings.cats.map(c => [c.id, c.name]), ...settings.rentree.map(s => [s, s + " (rentrée)"]), ...settings.epargne.map(s => [s, s + " (épargne)"]), ...settings.invest.map(s => [s, s + " (invest.)"])];
  const opt = (v, l, cur) => `<option value="${esc(v)}" ${v === cur ? "selected" : ""}>${esc(l)}</option>`;
  view.innerHTML = banner + `<div class="card"><input class="field" id="qText" type="search" placeholder="Carrefour, loyer, 42,50, garantie…" value="${esc(Q.text)}" aria-label="Rechercher" autocomplete="off">
    <div class="two" style="margin-top:8px">
      <select class="field" id="qType" aria-label="Type">${[["", "Tous les types"], ...Object.entries(TYPE_LABEL)].map(([v, l]) => opt(v, l, Q.type)).join("")}</select>
      <select class="field" id="qPeriod" aria-label="Période">${[["all", "Toutes les dates"], ["mois", "Ce mois-ci"], ["3m", "3 derniers mois"], ["annee", "Cette année"], ["anprec", "L'an dernier"]].map(([v, l]) => opt(v, l, Q.period)).join("")}</select></div>
    <select class="field" id="qCat" style="margin-top:8px" aria-label="Catégorie">${[["", "Toutes les catégories"], ...cats].map(([v, l]) => opt(v, l, Q.cat)).join("")}</select>
    <div class="chips" style="margin-top:8px">${[["facture", "Avec facture"], ["ndf", "Notes de frais"], ["gar", "Sous garantie"]].map(([k, l]) => `<button type="button" class="chip" data-q="${k}" aria-pressed="${!!Q[k]}">${l}</button>`).join("")}</div>
  </div><div id="qRes" style="display:flex;flex-direction:column;gap:14px"></div>`;
  const t = document.getElementById("qText");
  t.oninput = () => { Q.text = t.value; drawResults(); };
  for (const [id, k] of [["qType", "type"], ["qPeriod", "period"], ["qCat", "cat"]]) document.getElementById(id).onchange = e => { Q[k] = e.target.value; drawResults(); };
  view.querySelectorAll("[data-q]").forEach(b => b.onclick = () => { Q[b.dataset.q] = !Q[b.dataset.q]; b.setAttribute("aria-pressed", String(Q[b.dataset.q])); drawResults(); });
  drawResults();
}
function drawResults() {
  const res = searchItems();
  const tot = ty => res.filter(x => x.type === ty && !(ty === "depense" && x.ndf)).reduce((a, x) => a + Number(x.amount), 0);
  const dep = tot("depense"), ren = tot("rentree");
  document.getElementById("resCap").textContent = `${res.length} opération${res.length > 1 ? "s" : ""} trouvée${res.length > 1 ? "s" : ""} · total des dépenses`;
  const big = document.getElementById("resBig"); big.textContent = eur(dep); big.className = "big num";
  document.getElementById("resPill").innerHTML = ren ? `<span class="pill" style="background:rgba(255,255,255,.15);color:#fff">Rentrées : ${esc(eur(ren))}</span>` : "";
  const shown = res.slice(0, 200);
  document.getElementById("qRes").innerHTML = res.length
    ? `<div class="card"><h2>Résultats<small>${res.length > 200 ? "200 premiers sur " + res.length : res.length}</small></h2>${txListHTML(shown, true)}</div>`
    : `<div class="card"><div class="empty">Aucune opération ne correspond.</div></div>`;
  document.querySelectorAll("#qRes .tx").forEach(b => b.onclick = () => { const x = shown.find(i => i.id === b.dataset.id); if (x) { const { key, ...tx } = x; openSheet(tx); } });
}

// ---------- Objectifs d'épargne ----------
const GOAL_COLORS = ["#2e8b57", "#3f8f68", "#e67e22", "#7d3c98", "#c0392b", "#16a085"];
function goalSaved(gid) {
  const g = goals[gid]; if (!g) return 0;
  return (Number(g.initial) || 0) + allItems().filter(x => x.goal === gid && (x.type === "epargne" || x.type === "invest")).reduce((a, x) => a + Number(x.amount), 0);
}
function monthsBetween(fromIso, toIso) {
  const a = new Date(fromIso + "T12:00:00"), b = new Date(toIso + "T12:00:00");
  return (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth() + (b.getDate() >= a.getDate() ? 0 : -1);
}
function renderObjectifs() {
  const list = Object.entries(goals).map(([id, g]) => ({ ...g, id, saved: goalSaved(id) }));
  const total = list.reduce((a, g) => a + g.saved, 0);
  document.getElementById("periodLabel").textContent = "Objectifs";
  document.getElementById("resCap").textContent = "Mis de côté pour tes objectifs";
  const big = document.getElementById("resBig"); big.textContent = eur(total); big.className = "big num";
  document.getElementById("resPill").innerHTML = "";
  let html = banner;
  if (!list.length) html += `<div class="card"><div class="empty">Aucun objectif pour l'instant.<br>Appuie sur + pour en créer un : vacances, voiture, épargne de précaution…</div></div>`;
  const today = todayISO();
  for (const g of list.sort((a, b) => (a.saved >= a.target) - (b.saved >= b.target) || (a.deadline || "9").localeCompare(b.deadline || "9"))) {
    const pct = g.target ? Math.min(100, g.saved / g.target * 100) : 0, left = Math.max(0, g.target - g.saved), done = left <= 0;
    let plan = "";
    if (!done && g.deadline) {
      const m = monthsBetween(today, g.deadline);
      plan = m >= 1 ? `≈ <b>${esc(eur(left / m, true))} par mois</b> pendant ${m} mois pour y arriver le ${esc(frDate(g.deadline))}` : daysUntil(g.deadline) >= 0 ? `Plus que ${esc(eur(left))} à mettre de côté avant le ${esc(frDate(g.deadline))}` : `Échéance du ${esc(frDate(g.deadline))} dépassée`;
    } else if (!done) {
      const last3 = allItems().filter(x => x.goal === g.id && x.date >= addDays(today, -92)).reduce((a, x) => a + Number(x.amount), 0) / 3;
      plan = last3 > 0 ? `À ton rythme actuel (≈ ${esc(eur(last3, true))}/mois), objectif atteint dans environ ${Math.ceil(left / last3)} mois` : "Ajoute une date pour savoir combien mettre de côté chaque mois.";
    }
    html += `<div class="gar ${done ? "done" : ""}" style="border-left-color:${done ? "var(--good)" : esc(g.color || GOAL_COLORS[0])}">
      <div class="top"><span class="n">${esc(g.name)}</span>${done ? `<span class="st">Atteint</span>` : `<span class="hint num">${Math.round(pct)} %</span>`}</div>
      <div class="top"><span class="amt num">${esc(eur(g.saved))}</span><span class="hint num">sur ${esc(eur(g.target))}</span></div>
      <div class="bar"><i style="width:${pct}%;background:${done ? "var(--good)" : esc(g.color || GOAL_COLORS[0])}"></i></div>
      <div class="s">${done ? "Bravo, objectif atteint !" : `Reste ${esc(eur(left))}${plan ? "<br>" + plan : ""}`}</div>
      <div class="acts">${!done ? `<button class="btn primary" data-g="add" data-id="${esc(g.id)}">Ajouter un versement</button>` : ""}<button class="btn" data-g="edit" data-id="${esc(g.id)}">Modifier</button></div></div>`;
  }
  html += `<p class="hint" style="text-align:center;margin:4px 0 0">Chaque versement est une opération « Épargne » rattachée à l'objectif : elle apparaît aussi dans ton budget du mois.</p>`;
  view.innerHTML = html;
  view.querySelectorAll("[data-g]").forEach(b => b.onclick = () => {
    if (b.dataset.g === "edit") return editGoal(b.dataset.id);
    openSheet(null); form.type = "epargne"; form.cat = settings.epargne[0]; form.goal = b.dataset.id; drawForm();
  });
}
function editGoal(id) {
  const g = id ? clone(goals[id]) : { name: "", target: "", deadline: "", initial: "", color: GOAL_COLORS[Object.keys(goals).length % GOAL_COLORS.length] };
  let color = g.color;
  openForm(`<div class="f2"><h3>${id ? "Modifier l'objectif" : "Nouvel objectif"}</h3>
    ${fld("gName", "Nom", `placeholder="ex. Vacances en Grèce, Voiture, Épargne de précaution" value="${esc(g.name)}"`)}
    <div class="two"><div>${fld("gTarget", `Montant à atteindre (${esc(curSym())})`, `inputmode="decimal" value="${g.target === "" ? "" : esc(String(g.target).replace(".", ","))}"`)}</div>
      <div>${fld("gDeadline", "Pour le (facultatif)", `type="date" value="${esc(g.deadline || "")}"`)}</div></div>
    ${fld("gInitial", `Déjà mis de côté (${esc(curSym())})`, `inputmode="decimal" placeholder="0" value="${g.initial ? esc(String(g.initial).replace(".", ",")) : ""}"`)}
    <span class="lbl">Couleur</span><div class="chips" id="gColor"></div></div>`,
    () => {
      const name = val("gName"), target = parseAmount(val("gTarget"));
      if (!name) { toast("Donne un nom à l'objectif"); return false; }
      if (!(target > 0)) { toast("Indique le montant à atteindre"); return false; }
      goals[id || newId()] = { ...g, name: name.slice(0, 60), target, deadline: val("gDeadline"), initial: parseAmount(val("gInitial")) || 0, color, created: g.created || Date.now() };
      saveGoals(); render(); toast(id ? "Objectif modifié" : "Objectif créé");
    },
    id ? () => {
      for (const x of allItems()) if (x.goal === id) { delete months[x.key].items[x.id].goal; saveMonth(x.key); }
      delete goals[id]; saveGoals(); render(); toast("Objectif supprimé (les versements restent dans ton budget)");
    } : null);
  const el = document.getElementById("gColor");
  const draw = () => {
    el.innerHTML = GOAL_COLORS.map(c => `<button type="button" class="chip" aria-pressed="${c === color}" data-c="${c}" aria-label="Couleur"><span class="sw" style="background:${c};width:16px;height:16px"></span></button>`).join("");
    el.querySelectorAll(".chip").forEach(b => b.onclick = () => { color = b.dataset.c; draw(); });
  };
  draw();
}
function drawGoalPick() {
  const wrap = document.getElementById("goalWrap"), box = document.getElementById("fGoal");
  const list = Object.entries(goals);
  wrap.hidden = !(form.type === "epargne" || form.type === "invest") || !list.length;
  if (wrap.hidden) return;
  box.innerHTML = [["", "Aucun"], ...list.map(([id, g]) => [id, g.name])].map(([v, l]) => `<button type="button" class="chip" aria-pressed="${v === (form.goal || "")}" data-v="${esc(v)}">${esc(l)}</button>`).join("");
  box.querySelectorAll(".chip").forEach(b => b.onclick = () => { form.goal = b.dataset.v; drawGoalPick(); });
}

// ---------- Comparaisons, alertes et bilan ----------
function depByCat(list) { const o = {}; let tot = 0; for (const x of list) if (x.type === "depense" && !x.ndf) { o[x.cat] = (o[x.cat] || 0) + Number(x.amount); tot += Number(x.amount); } return { o, tot }; }
function prevMonths(y, m, n) { const out = []; for (let k = 1; k <= n; k++) { let mm = m - k, yy = y; while (mm < 1) { mm += 12; yy--; } out.push({ y: yy, m: mm }); } return out; }
function compareHTML() {
  const isCur = cur.y === now.getFullYear() && cur.m === now.getMonth() + 1;
  const dayLimit = isCur ? now.getDate() : 31;
  const prev = prevMonths(cur.y, cur.m, 3).map(p => itemsOf(p.y, p.m)).filter(l => l.some(x => x.type === "depense"));
  if (!prev.length) return `<div class="card"><h2>Comparé à d'habitude</h2><p class="hint" style="margin:0">La comparaison avec tes mois précédents apparaîtra après un premier mois complet.</p></div>`;
  const cut = l => l.filter(x => Number(x.date.slice(8, 10)) <= dayLimit);
  const curD = depByCat(cut(itemsOf(cur.y, cur.m)));
  const avg = { o: {}, tot: 0 };
  for (const l of prev) { const d = depByCat(cut(l)); avg.tot += d.tot / prev.length; for (const [k, v] of Object.entries(d.o)) avg.o[k] = (avg.o[k] || 0) + v / prev.length; }
  const pct = (a, b) => b ? Math.round((a - b) / b * 100) : null;
  const tp = pct(curD.tot, avg.tot);
  const cats = new Set([...Object.keys(curD.o), ...Object.keys(avg.o)]);
  const alerts = [...cats].map(c => ({ c, now: curD.o[c] || 0, usual: avg.o[c] || 0 }))
    .map(a => ({ ...a, diff: a.now - a.usual, p: pct(a.now, a.usual) }))
    .filter(a => Math.abs(a.diff) >= 20 && (a.p === null || Math.abs(a.p) >= 25))
    .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff)).slice(0, 4);
  const arrow = d => d > 0 ? `<span style="color:var(--bad)">▲</span>` : `<span style="color:var(--good)">▼</span>`;
  return `<div class="card"><h2>Comparé à d'habitude<small>moyenne des ${prev.length} mois précédents${isCur ? ", à la même date" : ""}</small></h2>
    <div class="fc-row" style="border-top:0;margin-top:0;padding-top:0"><span>Dépenses ${isCur ? "à ce jour" : "du mois"} : <b class="num" style="color:var(--ink)">${esc(eur(curD.tot, true))}</b> au lieu de ${esc(eur(avg.tot, true))}</span>
      ${tp !== null ? `<b class="num" style="color:${tp > 0 ? "var(--bad)" : "var(--good)"}">${tp > 0 ? "+" : ""}${tp} %</b>` : ""}</div>
    ${alerts.length ? `<div class="fc-list">${alerts.map(a => `<div class="fc-it" style="grid-template-columns:18px 1fr auto"><span>${arrow(a.diff)}</span><span>${esc(catById(a.c).name)} <small class="hint">· ${esc(eur(a.now, true))} au lieu de ${esc(eur(a.usual, true))}</small></span><b class="num" style="color:${a.diff > 0 ? "var(--bad)" : "var(--good)"}">${a.p === null ? "nouveau" : (a.p > 0 ? "+" : "") + a.p + " %"}</b></div>`).join("")}</div>`
      : `<p class="hint" style="margin:8px 0 0">Rien d'inhabituel : tes dépenses sont dans tes habitudes.</p>`}</div>`;
}
function bilanHTML() {
  if (!(cur.y === now.getFullYear() && cur.m === now.getMonth() + 1) || now.getDate() > 10) return "";
  const p = prevMonths(cur.y, cur.m, 1)[0], l = itemsOf(p.y, p.m);
  if (!l.length) return "";
  const t = totals(l), top = Object.entries(t.byCat).sort((a, b) => b[1] - a[1])[0];
  const prev3 = prevMonths(p.y, p.m, 3).map(q => totals(itemsOf(q.y, q.m))).filter(x => x.depense > 0);
  const avgDep = prev3.length ? prev3.reduce((a, x) => a + x.depense, 0) / prev3.length : 0;
  const d = avgDep ? Math.round((t.depense - avgDep) / avgDep * 100) : null;
  return `<div class="card" style="border-left:6px solid var(--accent)"><h2>Bilan ${/^[aeiouyâàéèêô]/i.test(MOIS[p.m - 1]) ? "d'" : "de "}${MOIS[p.m - 1]}</h2>
    <div class="fc-it" style="grid-template-columns:1fr auto"><span>Résultat (rentrées − dépenses)</span><b class="num" style="color:${t.result >= 0 ? "var(--good)" : "var(--bad)"}">${t.result > 0 ? "+" : ""}${esc(eur(t.result))}</b></div>
    <div class="fc-it" style="grid-template-columns:1fr auto"><span>Mis de côté (épargne + invest.)</span><b class="num">${esc(eur(t.epargne + t.invest))}</b></div>
    ${top ? `<div class="fc-it" style="grid-template-columns:1fr auto"><span>Plus gros poste : ${esc(catById(top[0]).name)}</span><b class="num">${esc(eur(top[1]))}</b></div>` : ""}
    ${d !== null ? `<div class="fc-it" style="grid-template-columns:1fr auto"><span>Dépenses par rapport à ta moyenne</span><b class="num" style="color:${d > 0 ? "var(--bad)" : "var(--good)"}">${d > 0 ? "+" : ""}${d} %</b></div>` : ""}</div>`;
}

// ---------- Dépenses partagées (groupes) ----------
let openGroup = null;
// Répartition d'une dépense de groupe : parts égales, montants, pourcentages ou nombre de parts.
// owed : { membre: montant } calculé à l'enregistrement ; les anciennes dépenses (sans owed) restent à parts égales.
const SPLIT_MODES = [["equal", "Égales"], ["amounts", "Montants"], ["percent", "%"], ["shares", "Parts"]];
function computeOwed(amount, ids, mode, w) {
  const r = x => Math.round(x * 100) / 100, out = {};
  if (!ids.length) return out;
  let raw;
  if (mode === "amounts") raw = ids.map(id => Number(w[id]) || 0);
  else if (mode === "percent") raw = ids.map(id => amount * (Number(w[id]) || 0) / 100);
  else if (mode === "shares") { const tot = ids.reduce((a, id) => a + (Number(w[id]) || 0), 0) || 1; raw = ids.map(id => amount * (Number(w[id]) || 0) / tot); }
  else raw = ids.map(() => amount / ids.length);
  const vals = raw.map(r); const diff = r(amount - vals.reduce((a, b) => a + b, 0));
  if (mode !== "amounts" && Math.abs(diff) > 0) { const k = vals.indexOf(Math.max(...vals)); vals[k] = r(vals[k] + diff); }   // les centimes d'arrondi vont à la plus grosse part
  ids.forEach((id, i) => { out[id] = vals[i]; });
  return out;
}
function expShares(e) {
  if (e.owed && Object.keys(e.owed).length) return e.owed;
  return computeOwed(Number(e.amount) || 0, e.split || [], "equal", {});
}
// Petits repères sous une dépense de groupe : ticket joint, nombre de commentaires
function geBadges(g, e) {
  const n = Object.values(g.comments || {}).filter(c => c && !c.deleted && c.eid === e.id).length;
  return e.photo || n ? `<div class="ge-badges">${e.photo ? `<span class="ge-badge">📎 <span>ticket</span></span>` : ""}${n ? `<span class="ge-badge">💬 ${n}</span>` : ""}</div>` : "";
}
// Devise d'un groupe : celle de son créateur (groupe partagé) ou une devise choisie (voyage) ; sinon celle du budget
const gCur = g => (g && g.cur) || baseCurrency();
const gForeign = g => gCur(g) !== baseCurrency();
function gMoney(g, v, short) { return gForeign(g) ? fmtCur(v, gCur(g)) : eur(v, short); }
// Taux connu sans attendre (1 unité du budget = r unités de la devise), ou 0
function fxQuick(cur) {
  const base = baseCurrency(), fx = fxFixed(cur, base); if (fx) return fx;
  const c = typeof fxCache === "function" ? fxCache() : null; if (c && c.base === base && c.rates && c.rates[cur]) return c.rates[cur];
  return (settings.fxLast || {})[cur] || 0;
}
// Montant d'un groupe ramené dans la devise du budget (null si le taux est inconnu)
function gToBase(g, v) { if (!gForeign(g)) return v; const r = fxQuick(gCur(g)); return r ? Math.round(v / r * 100) / 100 : null; }
// Après « Recommencer à zéro » sans reprendre les partages : seules les dépenses de groupe ajoutées depuis comptent chez moi
function gCut(g) {
  const c = settings.shareCutoff; if (!c) return g;
  const ex = {}; for (const [k, e] of Object.entries(g.expenses || {})) if (e && (Number(e.created) || Number(e.updated) || 0) >= c) ex[k] = e;
  return { ...g, expenses: ex };
}
function liveExp(g) { const o = {}; for (const [k, e] of Object.entries(g.expenses || {})) if (e && !e.deleted) o[k] = e; return o; }
// Supprimer une dépense : dans un groupe partagé on garde une trace datée, pour que la suppression arrive chez les autres membres
function dropExp(g, eid) { if (g.shared || (g.members || []).some(m => m.tag)) g.expenses[eid] = { deleted: true, updated: Date.now() }; else delete g.expenses[eid]; }
function groupBalances(g) {
  const bal = {}; for (const m of g.members) bal[m.id] = 0;
  for (const e of Object.values(liveExp(g))) {
    const amt = Number(e.amount) || 0;
    if (e.kind === "transfer") { bal[e.from] = (bal[e.from] || 0) + amt; bal[e.to] = (bal[e.to] || 0) - amt; continue; }
    const split = (e.split || []).filter(id => id in bal); if (!split.length) continue;
    bal[e.paidBy] = (bal[e.paidBy] || 0) + amt;
    const sh = e.owed && Object.keys(e.owed).length ? e.owed : null;
    for (const id of split) bal[id] -= sh ? (Number(sh[id]) || 0) : amt / split.length;
  }
  for (const k in bal) bal[k] = Math.round(bal[k] * 100) / 100;
  return bal;
}
function settle(bal) {
  const deb = Object.entries(bal).filter(([, v]) => v < -0.004).map(([id, v]) => ({ id, v: -v })).sort((a, b) => b.v - a.v);
  const cre = Object.entries(bal).filter(([, v]) => v > 0.004).map(([id, v]) => ({ id, v })).sort((a, b) => b.v - a.v);
  const out = []; let i = 0, j = 0;
  while (i < deb.length && j < cre.length) {
    const x = Math.min(deb[i].v, cre[j].v);
    out.push({ from: deb[i].id, to: cre[j].id, amount: Math.round(x * 100) / 100 });
    deb[i].v -= x; cre[j].v -= x;
    if (deb[i].v < 0.005) i++; if (cre[j].v < 0.005) j++;
  }
  return out;
}
const mName = (g, id) => (g.members.find(m => m.id === id) || { name: "?" }).name + (id === g.me ? " (moi)" : "");
// Entre proches : ce qu'on me doit, les 4 boutons d'argent, mes proches, puis trois onglets (Discussions, Projets, Groupes)
let epSub = (() => { try { return localStorage.getItem("bourselle-ep") || "discussions"; } catch (e) { return "discussions"; } })();
function renderPartage() {
  if (openGroup && !groups[openGroup]) openGroup = null;
  if (openGroup) return renderGroup(openGroup);
  const list = Object.entries(groups).map(([id, g]) => ({ ...g, id, bal: groupBalances(gCut(g)) }));
  const mineG = list.reduce((a, g) => a + (gToBase(g, g.bal[g.me] || 0) || 0), 0);
  const hb = typeof hubBalances === "function" ? hubBalances() : { owed: 0, owe: 0 };
  const owed = Math.max(0, mineG) + hb.owed, owe = Math.max(0, -mineG) + hb.owe, mine = Math.round((owed - owe) * 100) / 100;
  document.getElementById("periodLabel").textContent = "Entre proches";
  document.getElementById("resCap").textContent = mine > 0.004 ? "Au total, on te doit" : mine < -0.004 ? "Au total, tu dois" : "Tout le monde est quitte";
  const big = document.getElementById("resBig"); big.textContent = eur(Math.abs(mine)); big.className = "big num " + (mine > 0.004 ? "good" : mine < -0.004 ? "bad" : "");
  document.getElementById("resPill").innerHTML = owed > 0.004 && owe > 0.004 ? `<span class="pill" style="background:rgba(255,255,255,.15);color:#fff">On te doit ${esc(eur(owed, true))} · tu dois ${esc(eur(owe, true))}</span>` : "";
  const soc = typeof socOn === "function" && socOn();
  const unread = typeof DMS !== "undefined" ? DMS.reduce((a, t) => a + (t.unread || 0), 0) : 0;
  // En-tête : deux cartes « On te doit » (Relancer) et « Tu dois » (Régler), à la place du grand bandeau
  document.body.classList.toggle("ep-nohero", true);
  // Par personne : ce qu'on me doit et ce que je dois, sans compenser entre proches différents
  { const pl = typeof prochesList === "function" ? prochesList() : [];
    const r2 = v => Math.round(v * 100) / 100;
    var epIn = r2(pl.reduce((a, p) => a + Math.max(0, p.owe - p.due), 0) + hb.owed), epOut = r2(pl.reduce((a, p) => a + Math.max(0, p.due - p.owe), 0) + hb.owe); }
  let html = banner + `<div class="ep-sum">
    <div class="ep-card"><small>On te doit</small><b class="num ${epIn > 0.004 ? "good" : ""}">${esc(eur(epIn))}</b>${epIn > 0.004 ? `<button type="button" class="ep-btn good" id="epRemind">🔔 Relancer</button>` : `<span class="ep-none">Personne</span>`}</div>
    <div class="ep-card"><small>Tu dois</small><b class="num ${epOut > 0.004 ? "bad" : ""}">${esc(eur(epOut))}</b>${epOut > 0.004 ? `<button type="button" class="ep-btn bad" id="epSettle">💸 Régler</button>` : `<span class="ep-none">Rien à régler</span>`}</div></div>
    ${typeof frReqHTML === "function" ? frReqHTML() : ""}${typeof favRowHTML === "function" ? favRowHTML() : ""}${typeof bdayCardHTML === "function" ? bdayCardHTML() : ""}${typeof bdAskCardHTML === "function" ? bdAskCardHTML() : ""}
    <div class="hub-acts">
    <button type="button" data-hub="proj">${hubIcon("bill")}<span>Payer</span></button>
    <button type="button" data-hub="pay">${hubIcon("pay")}<span>Me faire payer</span></button>
    <button type="button" data-hub="note">${hubIcon("note")}<span>Partager une note</span></button>
    <button type="button" data-hub="cagnotte">${hubIcon("cagnotte")}<span>Cagnotte</span></button></div>`;   // achat groupé masqué pour l'instant
  if (typeof offTeaserHTML === "function") html += offTeaserHTML();
  // Les projets et cagnottes vivent avec les discussions (rangée « Argent en cours ») : deux onglets seulement
  const SUBT = [["discussions", "Discussions"], ["groupes", "Groupes"]];
  if (!SUBT.some(([k]) => k === epSub)) epSub = "discussions";
  html += `<div class="ep-tabs" role="tablist">${SUBT.map(([k, l]) => `<button type="button" role="tab" data-ep="${k}" aria-selected="${epSub === k}">${l}${k === "discussions" && unread ? ` <i class="ep-badge">${unread}</i>` : ""}</button>`).join("")}</div>`;
  // Une invitation à une cagnotte ne doit pas rester cachée dans « Projets » : on la montre en premier, où qu'on soit
  { const invD = (typeof DEALS !== "undefined" ? DEALS : []).filter(d => d.kind !== "achat" && d.status === "open" && d.you && d.you.pid && (d.parts[d.you.pid] || {}).inv);
    // Défis d'épargne auxquels on m'invite : visibles ici même si la fonction « défis » n'est pas activée
    const invC = (typeof CHALS !== "undefined" ? CHALS : []).filter(c => c.invited);
    if ((invD.length || invC.length) && epSub === "discussions") html += `<div class="ep-cap"><span>Invitations</span><small>${invD.length + invC.length} à accepter</small></div>`
      + (invD.length ? `<div class="hub-deals">${invD.map(d => DEALUI.card(d, dealCtxBase())).join("")}</div>` : "")
      + invC.map(c => `<button type="button" class="card chal-invc" data-chal="${esc(c.id)}"><span>🏁</span><span><b>${esc(c.title)}</b><small>@${esc(c.ownerTag)} te lance le défi</small></span><i>›</i></button>`).join(""); }
  if (epSub === "discussions") html += (typeof chalStripHTML === "function" ? chalStripHTML() : "") + (typeof ensThreadsHTML === "function" ? ensThreadsHTML() : "");
  else if (epSub === "projets") {
    html += typeof ensActsHTML === "function" ? ensActsHTML() : "";
    if (typeof projHubHTML === "function") html += projHubHTML();
    // Cagnottes (les achats groupés sont masqués pour l'instant)
    const ds = (typeof DEALS !== "undefined" ? DEALS : []).filter(d => d.kind !== "achat").slice().sort((a, b) => (a.status !== "open") - (b.status !== "open") || (b.updated || 0) - (a.updated || 0));
    if (ds.length) html += `<div class="ep-cap"><span>Cagnottes</span><small>${ds.filter(d => d.status === "open").length} en cours</small></div><div class="hub-deals">${ds.slice(0, 8).map(d => DEALUI.card(d, dealCtxBase())).join("")}</div>`;
    if (!soc) html += `<div class="card hub-intro"><p class="hint" style="margin:0">Connecte-toi avec Google ou Microsoft pour cotiser avec tes proches : chacun paie de banque à banque, l'argent ne passe jamais par Bourselle.</p></div>`;
  } else {
    const GT = [["🏠", "Coloc"], ["💑", "Couple"], ["🧳", "Voyage"], ["👨‍👩‍👧", "Famille"]];
    html += `<div class="ep-cap"><span>Nouveau groupe</span></div><div class="ep-tpl">${GT.map(([e, l], i) => `<button type="button" data-gtpl="${i}"><span>${e}</span>${l}</button>`).join("")}</div>`;
    if (list.length) html += `<div class="ep-cap"><span>Mes groupes · ${list.length}</span><button class="linkbtn" id="grNew">+ Autre</button></div>`;
    else html += `<p class="hint ep-empty">Couple, colocation, voyage, famille : chacun ajoute ses dépenses, Bourselle calcule qui doit combien à qui.</p>`;
    const nm = (g, id) => id === g.me ? "Tu" : ((g.members.find(m => m.id === id) || {}).name || "?");
    const lastAt = g => Math.max(0, ...Object.values(liveExp(g)).map(e => e.created || 0));
    for (const g of list.slice().sort((a, b) => lastAt(b) - lastAt(a))) {
      const b = g.bal[g.me] || 0, exps = Object.values(liveExp(g)), n = exps.filter(e => e.kind !== "transfer").length;
      const last = exps.slice().sort((x, y) => (y.created || 0) - (x.created || 0))[0];
      const lastTxt = !last ? "" : last.kind === "transfer" ? `${nm(g, last.from)} a remboursé ${nm(g, last.to) === "Tu" ? "toi" : nm(g, last.to)} · ${gMoney(g, last.amount)}`
        : `${nm(g, last.paidBy)} ${last.paidBy === g.me ? "as" : "a"} payé « ${last.label} » · ${gMoney(g, last.amount, true)}${gForeign(g) && gToBase(g, Number(last.amount)) != null ? ` ≈ ${eur(gToBase(g, Number(last.amount)), true)}` : ""}`;
      const owers = settle(g.bal).filter(x => x.to === g.me);
      html += `<div class="card ep-gr" data-open="${esc(g.id)}" role="button" tabindex="0"><div class="act-top"><span class="act-emo">${esc(g.emoji || "👥")}</span><span class="act-tt"><b>${esc(g.name)}${gForeign(g) ? ` <em class="ep-tag">${esc(curSymOf(gCur(g)))}</em>` : ""}</b><small>${g.members.length} pers. · ${n} dépense${n > 1 ? "s" : ""}${g.shared && g.owner && typeof SOC !== "undefined" && g.owner !== SOC.tag ? ` · par @${esc(g.owner)}` : ""}</small></span>
        <span class="ep-pill ${b > 0.004 ? "good" : b < -0.004 ? "bad" : ""}">${b > 0.004 ? "On te doit " + esc(gMoney(g, b, true)) : b < -0.004 ? "Tu dois " + esc(gMoney(g, -b, true)) : "Équilibré"}</span></div>
        ${lastTxt ? `<div class="ep-last">🧾 <span>${esc(lastTxt)}</span><small>${esc(agoText(last.created || last.updated || Date.now()))}</small></div>` : ""}
        <div class="ep-foot"><span class="ep-avs">${g.members.slice(0, 6).map(m => `<span${m.tag ? ` data-avtag="${esc(m.tag)}"` : ""} style="background:${favColor(m.tag ? "@" + m.tag : "n:" + String(m.name || "").toLowerCase())}">${esc(String(m.name || "?").charAt(0).toUpperCase())}</span>`).join("")}</span>
          ${owers.length ? `<button type="button" class="btn ep-b" data-grem="${esc(g.id)}">🔔 Relancer</button>` : b < -0.004 ? `<button type="button" class="btn ep-b" data-gpay2="${esc(g.id)}">💸 Régler</button>` : ""}<button type="button" class="btn primary ep-b" data-gexp="${esc(g.id)}">＋ Dépense</button></div></div>`;
    }
    html += `<button type="button" class="ep-feedlink" id="epFeed"><span>📰 ${featOn("defis") ? "Le fil et les défis d'épargne" : "Le fil de tes proches"}</span><i>›</i></button>`;
  }
  if (typeof hideLinkHTML === "function") html += hideLinkHTML();
  view.innerHTML = html;
  { const r = document.getElementById("epRemind"); if (r) r.onclick = () => epWho("in"); const g = document.getElementById("epSettle"); if (g) g.onclick = () => epWho("out"); }
  view.querySelectorAll("[data-ep]").forEach(b => b.onclick = () => { epSub = b.dataset.ep; try { localStorage.setItem("bourselle-ep", epSub); } catch (e) {} render(); });
  view.querySelectorAll("[data-hub]").forEach(b => b.onclick = () => ({ proj: () => editProject(), achat: () => editDeal(null, "achat"), cagnotte: () => editDeal(null, "cagnotte"), pay: () => editPay(), note: () => noteShare() })[b.dataset.hub]());
  view.querySelectorAll("[data-deal]").forEach(b => b.onclick = () => showDeal(b.dataset.deal));
  view.querySelectorAll("[data-open]").forEach(b => b.onclick = e => { if (e.target.closest("[data-grem],[data-gexp],[data-gpay2]")) return; openGroup = b.dataset.open; render(); window.scrollTo(0, 0); });
  view.querySelectorAll("[data-gexp]").forEach(b => b.onclick = e => { e.stopPropagation(); editGroupExpense(b.dataset.gexp, null); });
  view.querySelectorAll("[data-gpay2]").forEach(b => b.onclick = e => { e.stopPropagation(); openGroup = b.dataset.gpay2; render(); window.scrollTo(0, 0); });
  view.querySelectorAll("[data-gtpl]").forEach(b => b.onclick = () => { const t = [["🏠", "Coloc"], ["💑", "Couple"], ["🧳", "Voyage"], ["👨‍👩‍👧", "Famille"]][+b.dataset.gtpl]; editGroup(null, { emoji: t[0], name: t[1] === "Voyage" ? "" : t[1], trip: t[1] === "Voyage" }); });
  { const fd = document.getElementById("epFeed"); if (fd) fd.onclick = () => epFeedOpen(); }
  view.querySelectorAll(".chal-invc[data-chal]").forEach(b => b.onclick = () => chalOpen(b.dataset.chal));
  { const n = document.getElementById("grNew"); if (n) n.onclick = () => editGroup(null); }
  actBind(view); if (typeof projBindHub === "function") projBindHub();
  if (typeof bdayBind === "function") bdayBind(view); if (typeof frReqBind === "function") frReqBind(view); if (typeof bdAskBind === "function") bdAskBind(view);
  if (typeof favBind === "function") { favBind(view); feedBind(view); chalBind(view); if (typeof ensBind === "function") ensBind(view); }
  if (typeof offHubBind === "function") offHubBind(view);
  view.querySelectorAll("[data-grem]").forEach(b => b.onclick = e => { e.stopPropagation(); const g = groups[b.dataset.grem]; groupRemind(b.dataset.grem, settle(groupBalances(g)).filter(x => x.to === g.me)); });
}
// « Partager une note » : l'addition du resto, les courses, le plein… On indique le montant (ou on scanne le ticket),
// puis on choisit avec qui partager : la part de chacun leur est envoyée.
function noteShare() {
  const f = openForm(`<div class="f2"><h3>🧾 Partager une note</h3>
    <p class="hint" style="margin:0 0 8px">L'addition du resto, les courses, le plein… Tu choisis ensuite avec qui partager, et chacun reçoit sa part.</p>
    ${fld("nsLabel", "Quoi ?", `maxlength="60" placeholder="ex. Resto vendredi, courses, plein d'essence"`)}
    <div class="two"><div>${fld("nsAmount", `Montant (${esc(curSym())})`, `inputmode="decimal" placeholder="ex. 84,50"`)}</div><div>${fld("nsDate", "Date", `type="date" value="${todayISO()}"`)}</div></div>
    <label class="btn" style="display:inline-flex;align-items:center;gap:6px;margin-top:10px;cursor:pointer">📷 Scanner le ticket<input type="file" accept="image/*" capture="environment" id="nsScan" hidden></label>
    <span class="hint" id="nsScanHint" style="margin-left:8px"></span></div>`, () => {
    const amount = parseAmount(val("nsAmount")), label = val("nsLabel") || "Note", date = val("nsDate") || todayISO();
    if (!(amount > 0)) { toast("Indique le montant de la note"); return false; }
    setTimeout(() => shareExpenseWith({ label: label.slice(0, 60), amount, date }), 250);
  });
  f.querySelector("button[type=submit]").textContent = "Choisir avec qui";
  f.querySelector("#nsScan").onchange = async e => {
    const file = e.target.files && e.target.files[0]; if (!file) return;
    const h = f.querySelector("#nsScanHint"); h.textContent = "Lecture du ticket…";
    try {
      const r = await scanReceipt(file);
      if (r && r.amount) f.querySelector("#nsAmount").value = String(r.amount).replace(".", ",");
      if (r && r.shop && !f.querySelector("#nsLabel").value) f.querySelector("#nsLabel").value = r.shop;
      if (r && r.date) f.querySelector("#nsDate").value = r.date;
      h.textContent = r && r.amount ? "Ticket lu ✓ vérifie le montant" : "Montant non trouvé : saisis-le";
    } catch (err) { h.textContent = err.message || "Lecture impossible"; }
  };
  setTimeout(() => f.querySelector("#nsLabel").focus(), 80);
}
// Le fil des proches et les défis d'épargne, dans une feuille à part
const epFeedInner = () => `<h3>📰 ${featOn("defis") ? "Le fil et les défis" : "Le fil"}</h3>${typeof chalHTML === "function" && featOn("defis") ? chalHTML() : ""}${typeof feedHTML === "function" ? feedHTML() : ""}`;
function epFeedBind(box) { if (typeof actBind === "function") actBind(box); if (typeof feedBind === "function") feedBind(box); if (typeof chalBind === "function") chalBind(box); }
function epFeedOpen() {
  const f = openForm(`<div class="f2 ep-feedsheet">${epFeedInner()}</div>`, () => true);
  f.querySelector("button[type=submit]").hidden = true; f.querySelector("#f2Cancel").textContent = "Fermer";
  epFeedBind(f.querySelector(".ep-feedsheet"));
}
// La feuille reste à jour quand l'appli se redessine (réaction, commentaire, défi…)
function epFeedRefresh() {
  const box = document.querySelector("#sheet2Root.open .ep-feedsheet"); if (!box) return;
  box.innerHTML = epFeedInner(); epFeedBind(box);
}
// « Relancer » / « Régler » : les proches concernés, puis leur fiche (relance, paiement)
function epWho(dir) {
  const list = prochesList().filter(p => dir === "in" ? p.owe - p.due > 0.004 : p.due - p.owe > 0.004);
  if (list.length === 1) return favOpen(list[0].key);
  const f = openForm(`<div class="f2"><h3>${dir === "in" ? "Qui te doit ?" : "À qui tu dois ?"}</h3><div class="pm-list">${list.map(p => { const v = Math.abs(p.owe - p.due);
    return `<button type="button" class="pm-row" data-ew="${esc(p.key)}"><span class="fav-av" style="background:${favColor(p.key)};width:38px;height:38px;font-size:1rem">${esc(favFirst(p.name).charAt(0))}</span><span class="pm-t"><b>${esc(p.name)}</b><small>${dir === "in" ? "Te doit" : "Tu lui dois"} ${esc(eur(v))}</small></span><span class="ep-btn ${dir === "in" ? "good" : "bad"}">${dir === "in" ? "Relancer" : "Payer"}</span></button>`; }).join("") || `<p class="hint">Personne pour l'instant.</p>`}</div></div>`, () => true);
  f.querySelector("button[type=submit]").hidden = true; f.querySelector("#f2Cancel").textContent = "Fermer";
  f.querySelectorAll("[data-ew]").forEach(b => b.onclick = () => { closeForm(); setTimeout(() => favOpen(b.dataset.ew), 220); });
}
// Relancer : on choisit le message (régler la somme, ou un autre message). Résout avec le texte, ou null si annulé.
function remindPick(who, amountTxt, context, opts) {
  opts = opts || {};
  return new Promise(res => {
    const pay = opts.preset || `Petit rappel : merci de me régler ${amountTxt}${context ? ` pour « ${context} »` : ""} 🙂`;
    let done = false, kind = "pay";
    const f = openForm(`<div class="f2"><h3>${esc(opts.title || "Relancer")} ${esc(who)}</h3>
      <span class="lbl">Motif du rappel</span><div class="chips" id="rmKind"></div>
      <label class="lbl" for="rmMsg">Message envoyé</label><textarea class="field" id="rmMsg" rows="3" maxlength="240">${esc(pay)}</textarea>
      <p class="hint" style="margin:6px 0 0">${esc(opts.hint || "Ceux qui ont l'appli le reçoivent en notification et le retrouvent dans « Rappels reçus ». Pour les autres, un message prêt à envoyer s'ouvre.")}</p></div>`, () => {
      const m = val("rmMsg").trim(); if (!m) { toast("Écris un message"); return false; }
      done = true; res(m);
    });
    f.querySelector("button[type=submit]").textContent = "Envoyer le rappel";
    chipsPick("rmKind", [["pay", opts.payLabel || "Régler la somme"], ["other", "Autre message"]], kind, v => {
      kind = v; const t = f.querySelector("#rmMsg");
      if (v === "pay") t.value = pay; else { t.value = ""; t.placeholder = "ex. On en parle ce week-end ?"; setTimeout(() => t.focus(), 50); }
    });
    const cancel = f.querySelector("#f2Cancel"), c0 = cancel.onclick; cancel.onclick = e => { if (!done) res(null); c0 && c0(e); };
    const root = document.getElementById("sheet2Root"), obs = new MutationObserver(() => { if (!root.classList.contains("open")) { obs.disconnect(); if (!done) { done = true; res(null); } } });
    obs.observe(root, { attributes: true, attributeFilter: ["class"] });
  });
}
// Relancer ceux qui me doivent dans un groupe : notification à ceux qui ont l'appli (groupe partagé),
// message prêt à envoyer (avec le lien du groupe ou mon lien de paiement) pour les autres
async function groupRemind(gid, list) {
  const g = groups[gid]; if (!g || !list.length) return;
  const eur = v => gMoney(g, v);
  const nm = id => (g.members.find(m => m.id === id) || {}).name || "";
  const msg = await remindPick(list.length === 1 ? nm(list[0].from) : `${list.length} personnes`, list.length === 1 ? eur(list[0].amount) : "ce que tu me dois", g.name);
  if (!msg) return;
  let notified = [], recent = [], share = list.slice();
  if (g.shared && typeof socOn === "function" && socOn() && list.some(s => (g.members.find(m => m.id === s.from) || {}).tag)) {
    try {
      const r = await socApi("/groups/" + gid + "/remind", { method: "POST", body: JSON.stringify({ cur: g.cur || baseCurrency(), msg, to: list.map(s => ({ id: s.from, amount: s.amount })) }) });
      share = []; for (const s of list) { const v = (r.res || {})[s.from]; (v === "notified" ? notified : v === "recent" ? recent : share).push(s); }
    } catch (e) { share = list.slice(); }
  }
  if (notified.length) toast(`Rappel envoyé à ${notified.map(s => nm(s.from)).join(", ")} dans son appli`);
  if (recent.length && !share.length) setTimeout(() => toast(`${recent.map(s => nm(s.from)).join(", ")} : déjà relancé il y a moins de 6 h`), notified.length ? 1800 : 0);
  if (!share.length) return;
  if (typeof socLoadPay === "function") await socLoadPay();
  const total = share.reduce((a, s) => a + s.amount, 0);
  const url = g.link ? groupLinkUrl(g.link) : typeof payLinkUrl === "function" ? payLinkUrl(share.length === 1 ? share[0].amount : 0, g.name) : "";
  const lc = m => /^[A-ZÀ-Ý][a-zà-ÿ]/.test(m) ? m[0].toLowerCase() + m.slice(1) : m;
  const txt = share.length === 1 ? `${nm(share[0].from)}, ${lc(msg)}${url ? " Pour payer :" : ""}`
    : `${msg} (${share.map(s => `${nm(s.from)} : ${eur(s.amount)}`).join(", ")}, ${eur(total)} en tout).${url ? " Pour payer :" : ""}`;
  setTimeout(() => shareText(txt, url || undefined), notified.length ? 1200 : 0);
}
function groupRecapText(g) {
  const eur = v => gMoney(g, v);
  const bal = groupBalances(g), st = settle(bal);
  const total = Object.values(liveExp(g)).filter(e => e.kind !== "transfer").reduce((a, e) => a + Number(e.amount), 0);
  return [`${g.name} — récap Bourselle`, `Dépenses du groupe : ${eur(total)}`, "",
    ...g.members.map(m => `${m.name} : ${bal[m.id] >= 0 ? "+" : ""}${eur(bal[m.id])}`), "",
    st.length ? "Pour équilibrer :" : "Tout est équilibré.",
    ...st.map(s => `• ${(g.members.find(m => m.id === s.from) || {}).name} doit ${eur(s.amount)} à ${(g.members.find(m => m.id === s.to) || {}).name}`)].join("\n");
}
function renderGroup(gid) {
  const g = groups[gid], bal = groupBalances(g), st = settle(bal), me = bal[g.me] || 0;
  const eur = (v, s) => gMoney(g, v, s);   // montants du groupe dans sa devise
  document.getElementById("periodLabel").textContent = g.name;
  document.getElementById("resCap").textContent = me >= 0 ? "Dans ce groupe, on te doit" : "Dans ce groupe, tu dois";
  const big = document.getElementById("resBig"); big.textContent = eur(Math.abs(me)); big.className = "big num " + (me > 0.004 ? "good" : me < -0.004 ? "bad" : "");
  const total = Object.values(liveExp(g)).filter(e => e.kind !== "transfer").reduce((a, e) => a + Number(e.amount), 0);
  document.getElementById("resPill").innerHTML = `<span class="pill" style="background:rgba(255,255,255,.15);color:#fff">Total du groupe ${esc(eur(total, true))}</span>`;
  const exps = Object.entries(liveExp(g)).map(([id, e]) => ({ ...e, id })).sort((a, b) => b.date.localeCompare(a.date) || (b.created || 0) - (a.created || 0));
  let html = banner + `<button class="btn" id="gBack" style="align-self:flex-start">‹ Entre proches</button>
    <div class="card"><h2>Soldes</h2>${g.members.map(m => `<div class="fc-it" style="grid-template-columns:1fr auto"><span>${esc(mName(g, m.id))}</span><b class="num" style="color:${bal[m.id] > 0.004 ? "var(--good)" : bal[m.id] < -0.004 ? "var(--bad)" : "var(--muted)"}">${bal[m.id] > 0 ? "+" : ""}${esc(eur(bal[m.id]))}</b></div>`).join("")}</div>
    <div class="card"><h2>Qui doit à qui</h2>${st.length ? st.map((s, i) => `<div class="ndf-item"><div><div class="n">${esc(mName(g, s.from))} → ${esc(mName(g, s.to))}</div></div><div class="num" style="font-weight:700">${esc(eur(s.amount))}</div>
        <div class="acts">${s.from === g.me && g.pays && g.pays[s.to] ? `<button class="btn primary" data-gpay="${i}">Payer</button>` : ""}${s.to === g.me ? `<button class="btn" data-gask="${i}">🔔 Relancer</button>` : ""}<button class="btn ${s.from === g.me && g.pays && g.pays[s.to] ? "" : "primary"}" data-settle="${i}">Marquer comme remboursé</button></div></div>`).join("") : `<div class="empty">Tout le monde est quitte.</div>`}
      ${st.filter(s => s.to === g.me).length > 1 ? `<button class="btn gr-remall" id="gRemAll">🔔 Relancer tous ceux qui me doivent (${st.filter(s => s.to === g.me).length})</button>` : ""}
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><button class="btn" id="gShare">Copier le récap</button><button class="btn" id="gEdit">Modifier le groupe</button></div></div>
    ${typeof socGroupLink === "function" ? `<div class="card"><h2>Inviter par lien</h2><p class="hint" style="margin:0 0 10px">${g.link ? "Toute personne qui a le lien voit le groupe, peut ajouter une dépense ou dire qu'elle a remboursé, sans compte Bourselle." : "Envoie un lien : tes amis voient le groupe et qui doit quoi, ajoutent leurs dépenses et paient, sans créer de compte."}</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn primary" id="gLink">${g.link ? "Partager le lien" : "Créer le lien d'invitation"}</button>${g.link && (!g.owner || typeof SOC === "undefined" || g.owner === SOC.tag) ? `<button class="btn" id="gLinkOff">Désactiver le lien</button>` : ""}</div></div>` : ""}
    <div class="card"><h2>Dépenses<small>${exps.length}</small></h2>${exps.length ? exps.map(e => e.kind === "transfer"
      ? `<div class="pay" style="padding:8px 0"><span>${esc(frDate(e.date))} · ${esc(mName(g, e.from))} a remboursé ${esc(mName(g, e.to))}</span><span class="num">${esc(eur(e.amount))} <button class="btn" data-del="${esc(e.id)}" style="padding:2px 8px;font-size:.72rem">✕</button></span></div>`
      : `<button class="tx" data-exp="${esc(e.id)}"><span class="ic" style="background:#3f8f68">${esc((e.label || "?").slice(0, 2))}</span><span><div class="n">${esc(e.label)}</div><div class="s">${esc(frDate(e.date))} · payé par ${esc(mName(g, e.paidBy))}${e.via === "lien" ? " · via le lien" : ""} · pour ${e.split.length === g.members.length && (!e.mode || e.mode === "equal") ? "tout le monde" : esc(e.split.map(id => e.mode && e.mode !== "equal" ? `${mName(g, id)} ${eur(expShares(e)[id] || 0)}` : mName(g, id)).join(", "))}</div>${geBadges(g, e)}</span><span class="a num out">${esc(eur(e.amount))}</span></button>`).join("")
      : `<div class="empty">Aucune dépense. Appuie sur + pour en ajouter une.</div>`}</div>`;
  const canHide = typeof hideBarHTML === "function" && typeof socIsShared === "function" && socIsShared(g) && socOn();
  if (canHide) html += hideBarHTML("g", false);
  view.innerHTML = html;
  { const b = view.querySelector("[data-hide]"); if (b) b.onclick = () => hideGroup(gid); }
  document.getElementById("gBack").onclick = () => { openGroup = null; render(); };
  document.getElementById("gEdit").onclick = () => editGroup(gid);
  document.getElementById("gShare").onclick = async () => {
    const txt = groupRecapText(g);
    try { await navigator.clipboard.writeText(txt); toast("Récap copié : colle-le dans un message"); } catch (e) { toast("Copie impossible ici"); }
  };
  view.querySelectorAll("[data-settle]").forEach(b => b.onclick = () => {
    const s = st[Number(b.dataset.settle)];
    g.expenses = g.expenses || {}; g.expenses[newId()] = { kind: "transfer", from: s.from, to: s.to, amount: s.amount, date: todayISO(), created: Date.now(), updated: Date.now() };
    saveGroups(); render(); toast("Remboursement enregistré");
  });
  view.querySelectorAll("[data-del]").forEach(b => b.onclick = () => { dropExp(g, b.dataset.del); saveGroups(); render(); });
  view.querySelectorAll("[data-gpay]").forEach(b => b.onclick = () => {
    const s = st[Number(b.dataset.gpay)];
    showPay(g.pays[s.to], s.amount, g.name, mName(g, s.to), () => {
      g.expenses = g.expenses || {}; g.expenses[newId()] = { kind: "transfer", from: s.from, to: s.to, amount: s.amount, date: todayISO(), created: Date.now(), updated: Date.now() };
      saveGroups(); render(); toast("Remboursement enregistré");
    });
  });
  view.querySelectorAll("[data-gask]").forEach(b => b.onclick = () => groupRemind(gid, [st[Number(b.dataset.gask)]]));
  { const r = document.getElementById("gRemAll"); if (r) r.onclick = () => groupRemind(gid, st.filter(s => s.to === g.me)); }
  { const l = document.getElementById("gLink"); if (l) l.onclick = () => g.link && !(g.owner && typeof SOC !== "undefined" && g.owner !== SOC.tag) ? shareText(`Rejoins le groupe « ${g.name} » sur Bourselle :`, groupLinkUrl(g.link)) : socGroupLink(gid); }
  { const l = document.getElementById("gLinkOff"); if (l) l.onclick = () => { if (l.dataset.c !== "1") { l.dataset.c = "1"; l.textContent = "Confirmer ?"; return; } socGroupLink(gid, true); }; }
  view.querySelectorAll("[data-exp]").forEach(b => b.onclick = () => editGroupExpense(gid, b.dataset.exp));
}
function editGroup(id, pre) {
  pre = pre || {};
  if (pre.trip) setTimeout(() => { const c = document.getElementById("grCur"), n = document.getElementById("grName"); if (n) n.placeholder = "ex. New York, Lisbonne, Japon"; if (c) c.style.boxShadow = "0 0 0 2px var(--gold)"; }, 60);
  if (id && groups[id] && groups[id].shared && groups[id].owner && typeof SOC !== "undefined" && groups[id].owner !== SOC.tag) { toast(`Seul @${groups[id].owner} peut modifier ce groupe`); return; }
  const g = id ? clone(groups[id]) : { name: pre.name || "", members: [], me: "", expenses: {}, ...(pre.emoji ? { emoji: pre.emoji } : {}) };
  // Mon profil proposé d'office (à cocher), ou un autre nom pour moi dans ce groupe
  const profName = (() => { const u = store && store.id !== "local" && store.user ? store.user() : {}; const f = String((u && u.name) || "").trim().split(/[\s@._]/)[0]; return f ? f.charAt(0).toUpperCase() + f.slice(1) : ""; })();
  openForm(`<div class="f2"><h3>${id ? "Modifier le groupe" : "Nouveau groupe"}</h3>
    ${fld("grName", "Nom du groupe", `placeholder="ex. Maison, Vacances Bretagne, Coloc" value="${esc(g.name)}"`)}
    ${(() => { const has = Object.keys(liveExp(g)).length, cur = gCur(g); return `<label class="lbl" for="grCur">Devise des dépenses</label><select class="field" id="grCur"${has ? " disabled" : ""}>${APP_CURRENCIES.map(([c, l]) => `<option value="${c}"${c === cur ? " selected" : ""}>${esc(l)}</option>`).join("")}</select>
      <p class="hint" style="margin:4px 0 0">${has ? "La devise ne change plus une fois des dépenses ajoutées." : `Pour un voyage à l'étranger, choisis la devise locale : chaque dépense est aussi convertie en ${esc(baseCurrency())} au taux du jour.`}</p>`; })()}
    ${!id && profName ? `<label class="toggle gr-me" for="grMeUse"><span><span>Moi :</span> <b>${esc(profName)}</b>${typeof SOC !== "undefined" && SOC.tag ? ` <small class="hint">@${esc(SOC.tag)}</small>` : ""}</span><input type="checkbox" id="grMeUse" checked></label>` : ""}
    <div id="grMeWrap" ${!id && profName ? "hidden" : ""}>${fld("grMe", !id && profName ? "Autre nom pour moi dans ce groupe" : "Ton prénom", `placeholder="ex. Marie" value="${esc(id ? (g.members.find(m => m.id === g.me) || {}).name || "" : "")}"`)}</div>
    ${fld("grOthers", "Les autres membres (séparés par des virgules)", `placeholder="ex. Paul, Léa, Hugo" value="${esc(id ? g.members.filter(m => m.id !== g.me && !m.tag).map(m => m.name).join(", ") : "")}"`)}
    ${typeof socOn === "function" && socOn() ? `<span class="lbl">Membres avec Bourselle (facultatif)</span>
      <div class="chips" id="grTags"></div>
      <input class="field" id="grTagFind" placeholder="Chercher un @tag ou un contact" autocapitalize="off" spellcheck="false" autocomplete="off" style="margin-top:6px">
      <div id="grTagRes"></div>
      <p class="hint" style="margin:6px 0 0">Quand tu paies une dépense du groupe, leur part leur est envoyée : elle arrive dans leurs dettes${typeof PLUS_HIDDEN !== "undefined" && PLUS_HIDDEN ? "" : " (Bourselle Plus)"}.</p>` : ""}</div>`,
    () => {
      const useMe = document.getElementById("grMeUse"), name = val("grName"), meName = useMe && useMe.checked ? profName : val("grMe").trim();
      const others = val("grOthers").split(",").map(s => s.trim()).filter(Boolean).filter(n => !tagged.some(t => t.name.toLowerCase() === n.toLowerCase()));
      if (!name) { toast("Donne un nom au groupe"); return false; }
      if (!meName || !(others.length + tagged.length)) { toast("Indique ton prénom et au moins un autre membre"); return false; }
      const old = g.members; const members = [];
      const reuse = n => (old.find(m => m.name.toLowerCase() === n.toLowerCase() && !members.includes(m)) || { id: "m" + Math.random().toString(36).slice(2, 8), name: n });
      const meM = g.me && old.find(m => m.id === g.me) ? { ...old.find(m => m.id === g.me), name: meName } : reuse(meName);
      members.push(meM); for (const n of others) { const m = reuse(n); m.name = n; delete m.tag; if (!members.some(x => x.id === m.id)) members.push(m); }
      for (const t of tagged) { const m = old.find(x => x.tag === t.tag) || reuse(t.name); m.name = t.name; m.tag = t.tag; if (!members.some(x => x.id === m.id)) members.push(m); }
      const used = new Set(Object.values(liveExp(g)).flatMap(e => e.kind === "transfer" ? [e.from, e.to] : [e.paidBy, ...(e.split || [])]));
      const lost = old.filter(m => used.has(m.id) && !members.some(x => x.id === m.id));
      if (lost.length) { toast(`${lost.map(m => m.name).join(", ")} a des dépenses dans le groupe : garde ce nom.`); return false; }
      const nid = id || newId();
      const curSel = document.getElementById("grCur"), cur = curSel && !curSel.disabled ? curSel.value : g.cur;
      groups[nid] = { ...g, name: name.slice(0, 60), members, me: meM.id, created: g.created || Date.now(), cur: cur && (cur !== baseCurrency() || g.shared) ? cur : undefined };
      saveGroups(); openGroup = nid; render(); toast(id ? "Groupe modifié" : "Groupe créé");
    },
    id ? () => { if (typeof socDeleteGroup === "function") socDeleteGroup(id, groups[id]); delete groups[id]; openGroup = null; saveGroups(); render(); toast("Groupe supprimé"); } : null);
  // Membres Bourselle : choisis parmi les contacts ou par recherche de tag
  const tagged = g.members.filter(m => m.id !== g.me && m.tag).map(m => ({ tag: m.tag, name: m.name }));
  { const c = document.getElementById("grMeUse"); if (c) c.onchange = () => { const w = document.getElementById("grMeWrap"); w.hidden = c.checked; if (!c.checked) setTimeout(() => document.getElementById("grMe").focus(), 50); }; }
  const box = document.getElementById("grTags"), find = document.getElementById("grTagFind"), res = document.getElementById("grTagRes");
  if (!box) return;
  const drawTags = () => {
    box.innerHTML = tagged.length ? tagged.map((t, i) => `<button type="button" class="chip" aria-pressed="true" data-rm="${i}">${esc(t.name)} <small>@${esc(t.tag)}</small> ✕</button>`).join("") : `<span class="hint">Aucun pour l'instant.</span>`;
    box.querySelectorAll("[data-rm]").forEach(b => b.onclick = () => { tagged.splice(Number(b.dataset.rm), 1); drawTags(); });
  };
  const addT = (tag, nm) => { if (!tagged.some(t => t.tag === tag) && tag !== SOC.tag) tagged.push({ tag, name: (nm || "@" + tag).slice(0, 40) }); find.value = ""; res.innerHTML = ""; drawTags(); };
  const list = items => res.innerHTML = items.length ? `<div class="soc-contacts">${items.map(u => `<div class="soc-contact"><div><b>@${esc(u.tag)}</b>${u.name ? ` <span class="hint">${esc(u.name)}</span>` : ""}</div><button type="button" class="btn" data-add="${esc(u.tag)}" data-n="${esc(u.name || "")}">Ajouter</button></div>`).join("")}</div>` : "";
  const bindRes = () => res.querySelectorAll("[data-add]").forEach(b => b.onclick = () => addT(b.dataset.add, b.dataset.n));
  let tmr = null;
  const showContacts = q => { const c = (settings.contacts || []).filter(x => !q || x.tag.includes(q) || (x.name || "").toLowerCase().includes(q)).slice(0, 6); list(c); bindRes(); return c.length; };
  find.onfocus = () => { if (!find.value) showContacts(""); };
  find.oninput = () => {
    clearTimeout(tmr); const q = find.value.trim().toLowerCase().replace(/^@/, "");
    const n = showContacts(q);
    if (q.length >= 3) tmr = setTimeout(async () => {
      try { const j = await socApi("/search?q=" + encodeURIComponent(q)); const have = new Set((settings.contacts || []).filter(x => x.tag.includes(q) || (x.name || "").toLowerCase().includes(q)).map(x => x.tag));
        const extra = (j.users || []).filter(u => !have.has(u.tag)); if (find.value.trim().toLowerCase().replace(/^@/, "") === q) { list((settings.contacts || []).filter(x => have.has(x.tag)).concat(extra).slice(0, 8)); bindRes(); } } catch (e) {}
    }, 450);
    else if (!n && q) res.innerHTML = `<p class="hint">Tape au moins 3 caractères pour chercher un tag.</p>`;
  };
  drawTags();
}
function editGroupExpense(gid, eid, pre) {
  pre = pre || {};
  const g0 = groups[gid];
  if (!eid && gForeign(g0) && pre.orig && pre.orig.cur === gCur(g0)) pre = { ...pre, amount: pre.orig.amount };   // dépense payée dans la devise du groupe
  else if (!eid && gForeign(g0) && pre.amount) { const r = fxQuick(gCur(g0)); pre = { ...pre, amount: r ? Math.round(pre.amount * r * 100) / 100 : pre.amount }; }
  const g = g0, e = eid ? clone(g.expenses[eid]) : { label: pre.label || "", amount: pre.amount ?? "", date: pre.date || todayISO(), paidBy: g.me, split: g.members.map(m => m.id) };
  const eur = (v, s) => gMoney(g, v, s);
  let paidBy = e.paidBy, split = new Set(e.split), cat = "loisirs", mode = e.mode || "equal", photo = e.photo || "";
  const w = { ...(e.weights || {}) };
  openForm(`<div class="f2"><h3>${eid ? "Modifier la dépense" : "Dépense du groupe"} · ${esc(g.name)}</h3>
    ${fld("geLabel", "Quoi ?", `placeholder="ex. Courses, Location, Restaurant" value="${esc(e.label)}"`)}
    <div class="two"><div>${fld("geAmount", `Montant (${esc(gForeign(g) ? curSymOf(gCur(g)) : curSym())})`, `inputmode="decimal" value="${e.amount === "" ? "" : esc(String(e.amount).replace(".", ","))}"`)}</div><div>${fld("geDate", "Date", `type="date" value="${esc(e.date)}"`)}</div></div>
    ${gForeign(g) ? `<p class="hint" id="geFx" style="margin:4px 0 0"></p>` : ""}
    <span class="lbl">Payé par</span><div class="chips" id="gePaid"></div>
    <span class="lbl">Pour qui</span><div class="chips" id="geSplit"></div>
    <span class="lbl">Répartition</span><div class="seg2" id="geMode" style="grid-template-columns:repeat(4,1fr)">${SPLIT_MODES.map(([k, l]) => `<button type="button" data-mode="${k}">${l}</button>`).join("")}</div>
    <div id="geDetail" class="ge-detail"></div>
    <div class="hint" id="geShare" style="margin:6px 0 0"></div>
    <span class="lbl">Ticket</span><div id="gePhoto" class="ge-photo"></div>
    ${eid ? `<span class="lbl">Commentaires</span><div id="geCom" class="ge-com"></div>` : ""}
    ${eid ? "" : `<label class="toggle" for="geMine" style="margin-top:12px"><span>Ajouter ma part à mes dépenses</span><input type="checkbox" id="geMine" checked></label>
    <div id="geCatWrap"><span class="lbl">Catégorie de ma part</span><div class="chips" id="geCat"></div></div>`}</div>`,
    () => {
      const amount = parseAmount(val("geAmount")), label = val("geLabel"), date = val("geDate");
      if (!label) { toast("Indique ce qui a été payé"); return false; }
      if (!(amount > 0)) { toast("Indique le montant"); return false; }
      if (!split.size) { toast("Choisis au moins une personne"); return false; }
      const ids0 = g.members.map(m => m.id).filter(id => split.has(id));
      if (mode === "amounts") { const t = ids0.reduce((a, id) => a + (Number(w[id]) || 0), 0); if (Math.abs(t - amount) > 0.009) { toast(`Les montants font ${eur(t)} au lieu de ${eur(amount)}`); return false; } }
      if (mode === "percent") { const t = ids0.reduce((a, id) => a + (Number(w[id]) || 0), 0); if (Math.abs(t - 100) > 0.01) { toast(`Les pourcentages font ${String(Math.round(t * 100) / 100).replace(".", ",")} % au lieu de 100 %`); return false; } }
      if (mode === "shares" && !ids0.some(id => Number(w[id]) > 0)) { toast("Indique au moins une part"); return false; }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { toast("Choisis une date"); return false; }
      g.expenses = g.expenses || {};
      const order = g.members.map(m => m.id).filter(id => split.has(id));
      const owed = computeOwed(amount, order, mode, w), weights = {}; if (mode !== "equal") order.forEach(id => { weights[id] = Number(w[id]) || 0; });
      g.expenses[eid || newId()] = { ...e, label: label.slice(0, 60), amount, date, paidBy, split: order, mode, weights: mode === "equal" ? undefined : weights, owed, photo: photo || undefined, created: e.created || Date.now(), updated: Date.now() };
      if (!eid && paidBy === g.me && typeof socSendShares === "function") setTimeout(() => socSendShares(gid, label.slice(0, 60), amount, order, date, owed), 50);
      const mine = document.getElementById("geMine");
      if (mine && mine.checked && split.has(g.me)) {
        const part = owed[g.me] || 0, conv = gToBase(g, part);
        addTx({ type: "depense", amount: conv != null ? conv : part, cat, date, note: `${g.name} : ${label}`.slice(0, 80), fixe: false, ...(gForeign(g) && conv ? { orig: { amount: part, cur: gCur(g), rate: Math.round(part / conv * 1e6) / 1e6 } } : {}) });
      }
      saveGroups(); render(); toast(eid ? "Dépense modifiée" : "Dépense ajoutée au groupe");
    },
    eid ? () => { dropExp(g, eid); saveGroups(); render(); toast("Dépense supprimée"); } : null);
  // Ticket photo
  const drawPhoto = () => {
    const box = document.getElementById("gePhoto"); if (!box) return;
    if (photo) {
      box.innerHTML = `<button type="button" class="ge-thumb" id="gePhView"><span class="hint">Chargement…</span></button><button type="button" class="linkbtn" id="gePhDel">Retirer le ticket</button>`;
      const src = typeof socPhotoGet === "function" ? socPhotoGet(gid, photo) : Promise.reject(new Error(""));
      src.then(d => { const b = document.getElementById("gePhView"); if (!b) return; b.innerHTML = `<img alt="Ticket">`; b.firstChild.src = d; b.onclick = () => showPhoto(d); })
        .catch(() => { const b = document.getElementById("gePhView"); if (b) b.innerHTML = `<span class="hint">Ticket indisponible hors connexion</span>`; });
      document.getElementById("gePhDel").onclick = () => { photo = ""; drawPhoto(); };
    } else {
      box.innerHTML = `<label class="btn" style="display:inline-flex;align-items:center;gap:6px;cursor:pointer"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg><span>Ajouter le ticket</span><input type="file" accept="image/*" id="gePhIn" hidden></label>`;
      document.getElementById("gePhIn").onchange = async ev => {
        const file = ev.target.files && ev.target.files[0]; if (!file) return;
        if (typeof socOn !== "function" || !socOn()) { toast("Connecte-toi avec Google ou Microsoft pour joindre un ticket"); return; }
        box.innerHTML = `<span class="hint">Envoi du ticket…</span>`;
        try { const d = await shrinkPhoto(file); photo = await socPhotoUpload(gid, d); toast("Ticket ajouté"); }
        catch (err) { toast(err.message || "Envoi impossible"); }
        drawPhoto();
      };
    }
  };
  drawPhoto();
  // Commentaires (chaque membre peut commenter ; ils arrivent chez les autres membres et sur le lien d'invitation)
  const drawCom = () => {
    const box = document.getElementById("geCom"); if (!box) return;
    const t = dealT(window.LANG === "en" ? "en" : "fr");
    const items = Object.entries(g.comments || {}).filter(([, c]) => c && !c.deleted && c.eid === eid).sort((a, b) => a[1].at - b[1].at)
      .map(([id, c]) => ({ id, name: (g.members.find(m => m.id === c.by) || { name: "?" }).name, text: c.text, at: c.at, re: c.re, mine: c.by === g.me }));
    box.innerHTML = COMUI.html(items, g.reacts || {}, g.me, t, at => frDate(new Date(at).toISOString().slice(0, 10)), { canDelete: true });
    COMUI.bind(box, items, g.reacts || {}, g.me, {
      onSend: (text, re) => { g.comments = g.comments || {}; g.comments[newId()] = { eid, by: g.me, text: text.slice(0, 500), at: Date.now(), ...(re ? { re } : {}) }; saveGroups(); drawCom(); },
      onReact: (cid, e) => { g.reacts = g.reacts || {}; g.reacts[cid + "|" + g.me] = { e, at: Date.now() }; saveGroups(); drawCom(); },
      onDelete: cid => { g.comments[cid] = { deleted: true, at: Date.now() }; saveGroups(); drawCom(); },
    }, t);
  };
  drawCom();
  const share = () => {
    const a = parseAmount(val("geAmount")) || 0, ids = g.members.map(m => m.id).filter(id => split.has(id)), hint = document.getElementById("geShare");
    hint.className = "hint"; hint.innerHTML = "";
    if (!ids.length) { hint.textContent = ""; return; }
    if (mode === "equal") { hint.textContent = a > 0 ? `Soit ${eur(a / ids.length)} par personne.` : ""; return; }
    const t = ids.reduce((s2, id) => s2 + (Number(w[id]) || 0), 0);
    // Montants ou % saisis à la main : on montre tout de suite si ça tombe juste
    const sumBox = (st, main, sub, pct) => { hint.className = "ge-sum " + st; hint.innerHTML = `<span class="ge-sum-i">${st === "ok" ? "✓" : st === "over" ? "!" : "…"}</span><span><b>${esc(main)}</b><small>${esc(sub)}</small></span><i style="width:${Math.max(0, Math.min(100, pct)).toFixed(1)}%"></i>`; };
    if (mode === "amounts") {
      const rest = Math.round((a - t) * 100) / 100, tot = `Total saisi : ${eur(t)} sur ${eur(a)}`;
      if (!(a > 0)) sumBox("under", `Total saisi : ${eur(t)}`, "Indique le montant de la dépense pour vérifier", 0);
      else sumBox(Math.abs(rest) < 0.01 ? "ok" : rest > 0 ? "under" : "over", tot, Math.abs(rest) < 0.01 ? "Le compte est bon : ça correspond au total." : rest > 0 ? `Reste ${eur(rest)} à répartir.` : `${eur(-rest)} de trop : corrige un montant.`, t / a * 100);
    }
    else if (mode === "percent") { const rest = Math.round((100 - t) * 100) / 100, tp = String(Math.round(t * 100) / 100).replace(".", ","); sumBox(Math.abs(rest) < 0.01 ? "ok" : rest > 0 ? "under" : "over", `Total : ${tp} % sur 100 %`, Math.abs(rest) < 0.01 ? "Le compte est bon." : rest > 0 ? `Il manque ${String(rest).replace(".", ",")} %.` : `${String(-rest).replace(".", ",")} % de trop.`, t); }
    else hint.textContent = `${String(t).replace(".", ",")} part${t > 1 ? "s" : ""} au total.`;
    const o = computeOwed(a, ids, mode, w);
    document.querySelectorAll("#geDetail [data-owed]").forEach(el => { el.textContent = a > 0 ? eur(o[el.dataset.owed] || 0) : ""; });
  };
  const detail = () => {
    const box = document.getElementById("geDetail"), ids = g.members.map(m => m.id).filter(id => split.has(id));
    document.querySelectorAll("#geMode [data-mode]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.mode === mode)));
    if (mode === "equal") { box.innerHTML = ""; share(); return; }
    if (mode === "shares") ids.forEach(id => { if (w[id] == null || w[id] === "") w[id] = 1; });
    const unit = mode === "amounts" ? curSym() : mode === "percent" ? "%" : "part(s)";
    box.innerHTML = ids.map(id => `<label class="ge-row"><span>${esc(mName(g, id))}</span><input class="field num" inputmode="decimal" data-w="${esc(id)}" value="${w[id] == null || w[id] === "" ? "" : esc(String(w[id]).replace(".", ","))}" placeholder="0"><small>${esc(unit)}</small>${mode !== "amounts" ? `<b class="num" data-owed="${esc(id)}"></b>` : ""}</label>`).join("");
    box.querySelectorAll("[data-w]").forEach(inp => inp.oninput = () => { w[inp.dataset.w] = parseNum(inp.value); share(); });
    share();
  };
  document.querySelectorAll("#geMode [data-mode]").forEach(b => b.onclick = () => {
    const prev = mode; mode = b.dataset.mode;
    if (mode !== prev) { for (const k in w) delete w[k];
      const a = parseAmount(val("geAmount")) || 0, ids = g.members.map(m => m.id).filter(id => split.has(id));
      if (mode === "percent" && ids.length) ids.forEach((id, i) => { w[id] = Math.round(100 / ids.length * 100) / 100 + (i === 0 ? Math.round((100 - Math.round(100 / ids.length * 100) / 100 * ids.length) * 100) / 100 : 0); });
      if (mode === "amounts" && a > 0) { const o = computeOwed(a, ids, "equal", {}); ids.forEach(id => { w[id] = o[id]; }); } }
    detail();
  });
  chipsPick("gePaid", g.members.map(m => [m.id, mName(g, m.id)]), paidBy, v => paidBy = v);
  const el = document.getElementById("geSplit");
  const draw = () => {
    el.innerHTML = g.members.map(m => `<button type="button" class="chip" aria-pressed="${split.has(m.id)}" data-v="${esc(m.id)}">${esc(mName(g, m.id))}</button>`).join("");
    el.querySelectorAll(".chip").forEach(b => b.onclick = () => { split.has(b.dataset.v) ? split.delete(b.dataset.v) : split.add(b.dataset.v); draw(); detail(); });
  };
  draw(); detail();
  document.getElementById("geAmount").addEventListener("input", share);
  // Groupe dans une autre devise : la conversion dans la devise du budget, au taux du jour
  if (gForeign(g)) {
    const fxBox = document.getElementById("geFx"), cur = gCur(g);
    const drawFx = () => { if (!fxBox) return; const a = parseAmount(val("geAmount")) || 0, r = fxQuick(cur);
      fxBox.textContent = r ? `${a > 0 ? `≈ ${eur0(a / r)} · ` : ""}1 ${curSymOf(baseCurrency())} = ${String(Math.round(r * 10000) / 10000).replace(".", ",")} ${curSymOf(cur)} (taux du jour)` : "Taux de change indisponible hors ligne : la conversion se fera plus tard."; };
    const eur0 = v => fmtCur(Math.round(v * 100) / 100, baseCurrency());
    drawFx(); document.getElementById("geAmount").addEventListener("input", drawFx);
    fxRate(cur).then(x => { if (x && x.rate) { settings.fxLast = settings.fxLast || {}; settings.fxLast[cur] = x.rate; } drawFx(); }).catch(() => {});
  }
  if (!eid) {
    chipsPick("geCat", settings.cats.map(c => [c.id, c.name]), cat, v => cat = v);
    const mine = document.getElementById("geMine");
    mine.onchange = () => document.getElementById("geCatWrap").hidden = !mine.checked;
  }
}

// ---------- Scan de ticket ----------
// Lit le texte d'un ticket (OCR) et en tire : montant total (ligne « Total » en priorité), devise, date,
// magasin, catégorie probable et TVA (taux, montant, hors taxe) pour les notes de frais.
const RC_CUR = [
  ["EUR", /€|\beur(?:os?)?\b/i], ["XAF", /\bxaf\b|\bfcfa\b(?=.*\b(cameroun|gabon|congo|tchad|centrafri|guin[ée]e [ée]quatoriale)\b)/i], ["XOF", /\bxof\b|\bf\.?\s?cfa\b|\bcfa\b/i],
  ["GBP", /£|\bgbp\b/i], ["CHF", /\bchf\b/i], ["CAD", /\bcad\b|\bca\$|\$\s?ca\b/i], ["USD", /\$|\busd\b/i], ["MAD", /\bmad\b|\bdhs?\b/i],
  ["DZD", /\bdzd\b|\bda\b(?=\s*$)/i], ["TND", /\btnd\b|\bdt\b/i], ["NGN", /₦|\bngn\b/i], ["GHS", /₵|\bghs\b|\bgh¢/i], ["KES", /\bkes\b|\bksh/i],
  ["GNF", /\bgnf\b/i], ["CDF", /\bcdf\b/i], ["XPF", /\bxpf\b|\bf\s?cfp\b/i], ["ZAR", /\bzar\b/i], ["MGA", /\bmga\b|\bariary\b/i], ["KMF", /\bkmf\b/i]];
const RC_RATES = [0, 2.1, 5.5, 10, 20, 8.5, 13, 18, 19.25, 19.6, 7, 6, 12, 21, 16, 15, 7.5, 7.7, 8.1, 2.6, 3.8, 17, 19, 9, 14, 5, 8];
function parseReceipt(text) {
  const fix = l => l.replace(/\bt[o0]ta[l1i]\b/gi, "TOTAL").replace(/(\d)[oO](?=\d|\b)/g, "$10").replace(/([.,])[oO](\d)/g, "$10$2").replace(/([.,]\d)[oO]\b/g, "$10")
    .replace(/(\d)\s*([.,])\s+(\d{2})(?!\d)/g, "$1$2$3").replace(/\s+/g, " ").trim();
  const lines = String(text || "").split(/\r?\n/).map(fix).filter(Boolean), L = lines.map(l => l.toLowerCase());
  // devise : celle de la ligne du total, sinon la plus fréquente
  const curOf = l => { for (const [c, re] of RC_CUR) if (re.test(l)) return c; return null; };
  const curCount = {}; for (const l of lines) { const c = curOf(l); if (c) curCount[c] = (curCount[c] || 0) + 1; }
  const curMain = Object.keys(curCount).sort((a, b) => curCount[b] - curCount[a])[0] || null;
  const noCents = c => NO_CENTS.includes(c);
  // nombres d'une ligne (avec ou sans centimes selon la devise)
  const nums = (s, ints) => {
    const re = ints ? /(?<![\d.,])\d{1,3}(?:[  .]\d{3})+(?:[.,]\d{1,2})?(?![\d])|(?<![\d.,])\d+(?:[.,]\d{1,2})?(?![\d.,]*\d)/g
                    : /(?<![\d.,])\d{1,3}(?:[  .]\d{3})*[.,]\d{2}(?!\d)|(?<![\d.,])\d+[.,]\d{2}(?!\d)/g;
    const out = []; let m;
    while ((m = re.exec(s))) {
      let v = m[0].replace(/[  ](?=\d{3})/g, "");
      if (/^\d{1,3}(\.\d{3})+([.,]\d{1,2})?$/.test(v) && (ints || /,\d{2}$/.test(v))) v = v.replace(/\.(?=\d{3})/g, "");
      const n = parseFloat(v.replace(",", "."));
      if (n > 0 && n < 1e7) out.push({ v: n, i: m.index, end: m.index + m[0].length });
    }
    return out;
  };
  const near = (l, list) => {   // le nombre collé au symbole de devise, sinon le dernier
    for (const n of list) { const a = l.slice(Math.max(0, n.i - 5), n.i), b = l.slice(n.end, n.end + 6); if (curOf(a) || curOf(b)) return n.v; }
    return list.length ? list[list.length - 1].v : null;
  };
  const ints = noCents(curMain);
  const EXCL = /sous[ -]?total|s\/total|subtotal|total\s*h\.?t|\bh\.?t\.?\b|t\.?v\.?a|\btax\b|remise|r[ée]duc|economi|[ée]conomi|fid[ée]lit|cagnotte|avoir|rendu|monnaie|points?\b|nb\.?\s*art|articles?\b|qt[ée]|quantit|poids|\bkg\b|litres?\b|\bl\b\s*$/i;
  const TOT = /\btotal\b|net\s*[àa]\s*payer|[àa]\s*payer|montant\s*(ttc|d[uû]|total)|\bttc\b|amount\s*due|grand\s*total|\bsomme\b/i;
  const PAY = /carte|\bcb\b|visa|mastercard|\bcarte bancaire|esp[eè]ces|paiement|pay[ée]|r[eè]glement|\bmontant\b|sans contact|mobile money|orange money|wave\b/i;
  const cands = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]; if (EXCL.test(l) && !/\bttc\b|total\s*ttc/i.test(l)) continue;
    const isTot = TOT.test(l), isPay = !isTot && PAY.test(l);
    let list = nums(l, ints || !!curOf(l)), src = l;
    if (!list.length && (isTot || isPay) && lines[i + 1] && !EXCL.test(lines[i + 1])) { src = lines[i + 1]; list = nums(src, ints || !!curOf(src)); }
    if (!list.length) continue;
    const v = near(src, list); if (v == null) continue;
    let score = isTot ? 100 + (/ttc|payer|grand|due/i.test(l) ? 20 : 0) : isPay ? 55 : curOf(src) ? 25 : 0;
    if (!score) continue;
    if (curOf(src)) score += 15;
    score += 10 * i / lines.length;
    cands.push({ v, score, cur: curOf(src) });
  }
  for (const c of cands) c.score += 25 * (cands.filter(o => o !== c && Math.abs(o.v - c.v) < 0.005).length ? 1 : 0);   // même montant sur « Total » et « CB » : très probable
  cands.sort((a, b) => b.score - a.score);
  let amount = cands.length ? cands[0].v : null;
  if (amount == null) { const all = lines.flatMap(l => nums(l, ints)).map(n => n.v); amount = all.length ? Math.max(...all) : null; }
  const cur = (cands[0] && cands[0].cur) || curMain;
  // date
  let date = null;
  for (const l of lines) {
    const m = l.match(/\b(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4}|\d{2})\b/);
    if (!m) continue;
    let [, d, mo, y] = m; d = +d; mo = +mo; y = +y; if (y < 100) y += 2000;
    if (d >= 1 && d <= 31 && mo >= 1 && mo <= 12 && y >= 2000 && y <= 2100) { date = `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`; break; }
  }
  // TVA
  const vat = amount ? receiptVat(lines, amount, nums, ints) : null;
  // magasin et catégorie
  const skip = /ticket|facture|bienvenue|merci|\bt[eé]l\b|t[ée]l[ée]phone|siret|siren|www|http|caisse|client|n°|tva|date|heure|^\d/i;
  const shopLine = lines.slice(0, 8).find(l => /[a-zà-ü]{3,}/i.test(l) && !skip.test(l)) || "";
  const shop = shopLine.replace(/[^\p{L}\p{N}&' .-]/gu, "").trim().toLowerCase().replace(/(^|[\s-])\p{L}/gu, s => s.toUpperCase()).slice(0, 40);
  const hay = (shop + " " + lines.slice(0, 12).join(" ")).toLowerCase();
  const rules = [
    ["courses", /carrefour|leclerc|auchan|lidl|intermarch|monoprix|casino|franprix|super ?u\b|hyper ?u\b|aldi|netto|picard|biocoop|grand frais|boulangerie|boucherie|march[eé]|supermarch/],
    ["transport", /total ?energies|esso|\bbp\b|shell|avia|station|carburant|gazole|sp ?95|sncf|ratp|uber|p[eé]age|parking|autoroute|taxi|vtc/],
    ["sante", /pharmacie|parapharmacie|m[eé]decin|docteur|dentiste|opticien|laboratoire/],
    ["loisirs", /restaurant|brasserie|caf[eé]|bistro|mcdonald|mc do|burger|kfc|pizza|sushi|cin[eé]ma|bowling|th[eé][aâ]tre|bar /],
    ["maison", /leroy merlin|castorama|bricorama|brico|ikea|conforama|but\b|maisons du monde|jardiland/],
    ["shopping", /fnac|darty|boulanger|decathlon|zara|h ?& ?m|kiabi|primark|uniqlo|sephora|amazon|action\b|gifi/],
    ["telecom", /orange|sfr|bouygues|free mobile|\bfree\b/],
  ];
  const r = rules.find(([, re]) => re.test(hay));
  const dec = noCents(cur) ? 1 : 100;
  return { amount: amount != null ? Math.round(amount * dec) / dec : null, cur: cur || null, date, shop, cat: r ? r[0] : null, vat };
}
// TVA du ticket : lignes « TVA 20 % … », tableau « Taux HT TVA TTC », « Total HT », « dont TVA ».
function receiptVat(lines, ttc, nums, ints) {
  const tol = v => Math.max(0.03, Math.abs(v) * 0.012);
  const isRate = v => RC_RATES.some(r => Math.abs(r - v) < 0.001);
  const entries = []; let vatTotal = null, htTotal = null, table = 0, pctOnly = null;
  const add = (rate, ht, tva) => { if (!(tva >= 0) || tva > ttc * 0.3) return; const k = entries.find(e => Math.abs(e.rate - rate) < 0.001 && Math.abs(e.vat - tva) < 0.005); if (!k) entries.push({ rate, base: Math.round(ht * 100) / 100, vat: Math.round(tva * 100) / 100 }); };
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i], low = l.toLowerCase();
    if (/(taux|code|tx).*(h\.?t|base|net).*(t\.?v\.?a|tax)/i.test(l)) { table = 6; continue; }
    const isVat = /t\.?v\.?a|\btax\b|\bvat\b|\bmwst|\biva\b/i.test(l);
    const pm = l.match(/(\d{1,2}(?:[.,]\d{1,2})?)\s*%/);
    let rate = pm ? parseFloat(pm[1].replace(",", ".")) : null;
    const rest = pm ? l.slice(0, pm.index) + " " + l.slice(pm.index + pm[0].length) : l;
    let ns = nums(rest, ints).map(n => n.v);
    if (rate == null && table > 0 && ns.length >= 2 && isRate(ns[0])) { rate = ns[0]; ns = ns.slice(1); }
    if (table > 0) table--;
    if (/total\s*h\.?t|\bh\.?t\.?\s*total|montant\s*h\.?t|net\s*h\.?t/i.test(l) && !pm && ns.length) { htTotal = ns[ns.length - 1]; continue; }
    if (isVat && /total|montant|dont/i.test(low) && !pm && ns.length) { vatTotal = ns[ns.length - 1]; continue; }
    if (rate == null || !(rate >= 0 && rate <= 30) || !(isVat || table > 0 || /\bht\b|\bttc\b/i.test(low))) continue;
    if (!ns.length) { if (isVat) pctOnly = rate; continue; }
    const p = rate / 100; let done = false;
    for (let a = 0; a < ns.length && !done; a++) for (let b = 0; b < ns.length && !done; b++) for (let c = 0; c < ns.length && !done; c++) {
      if (a === b || b === c || a === c) continue;
      if (Math.abs(ns[a] + ns[b] - ns[c]) <= 0.02 && Math.abs(ns[a] * p - ns[b]) <= tol(ns[b])) { add(rate, ns[a], ns[b]); done = true; }
    }
    for (let a = 0; a < ns.length && !done; a++) for (let b = 0; b < ns.length && !done; b++) {
      if (a === b) continue;
      if (Math.abs(ns[a] * p - ns[b]) <= tol(ns[b])) { add(rate, ns[a], ns[b]); done = true; }
      else if (Math.abs(ns[a] * p / (1 + p) - ns[b]) <= tol(ns[b])) { add(rate, ns[a] - ns[b], ns[b]); done = true; }
    }
    if (!done && isVat && ns.length === 1) { const v = ns[0]; if (v < ttc * 0.3) add(rate, v / p || 0, v); }
  }
  const r2 = v => Math.round(v * 100) / 100;
  const nearRate = x => RC_RATES.reduce((b, r) => Math.abs(r - x) < Math.abs(b - x) ? r : b, 20);
  let total, rate = null, estimated = false;
  if (entries.length) { total = r2(entries.reduce((s, e) => s + e.vat, 0)); if (vatTotal != null && Math.abs(vatTotal - total) > 0.05 && vatTotal < ttc * 0.3) total = vatTotal; rate = entries.length === 1 ? entries[0].rate : null; }
  else if (htTotal != null && htTotal < ttc && ttc - htTotal < ttc * 0.3) { total = r2(ttc - htTotal); rate = nearRate(total / htTotal * 100); }
  else if (vatTotal != null && vatTotal < ttc * 0.3) { total = vatTotal; rate = nearRate(vatTotal / (ttc - vatTotal) * 100); }
  else if (pctOnly != null) { total = r2(ttc * pctOnly / (100 + pctOnly)); rate = pctOnly; estimated = true; }
  else return null;
  if (!(total >= 0)) return null;
  const out = { amount: total, rate, ht: r2(ttc - total) };
  if (entries.length > 1) out.rates = entries;
  if (estimated) out.estimated = true;
  return out;
}
async function runScan(file) {
  const btn = document.getElementById("scanBtn"), f0 = form, label = btn.innerHTML;
  btn.disabled = true; btn.innerHTML = `<span class="spin"></span> Lecture du ticket…`;
  try {
    const r = await scanReceipt(file);
    if (form !== f0) return;
    form.type = "depense";
    if (r.cur && APP_CURRENCIES.some(([c]) => c === r.cur) && r.cur !== (form.ocur || baseCurrency())) {
      form.ocur = r.cur; form.orate = ""; form.orateManual = false; const cs = document.getElementById("fCur"); if (cs) cs.value = r.cur;
    }
    if (r.amount) document.getElementById("fAmount").value = NO_CENTS.includes(r.cur) ? String(Math.round(r.amount)) : String(r.amount.toFixed(2)).replace(".", ",");
    if (r.vat) form.vat = { ...r.vat };
    if (r.date && /^\d{4}-\d{2}-\d{2}$/.test(r.date)) document.getElementById("fDate").value = r.date;
    if (r.cur && (form.ocur || baseCurrency()) !== baseCurrency() && !form.orateManual) { form.orate = ""; drawFx(true); }
    if (r.shop && !document.getElementById("fNote").value) document.getElementById("fNote").value = r.shop.slice(0, 80);
    if (r.cat && settings.cats.some(c => c.id === r.cat)) { form.cat = r.cat; form.fixe = !!catById(r.cat).fixe; }
    drawForm();
    if (assets) uploadPicked([file]);
    if (r.cur && r.cur !== baseCurrency()) fxPreview();
    const found = [r.amount && "montant", r.cur && r.cur !== baseCurrency() && "devise", r.date && "date", r.shop && "magasin", r.vat && "TVA"].filter(Boolean);
    toast(found.length ? `Ticket lu (${found.join(", ")}) : vérifie avant d'enregistrer.` : "Je n'ai pas réussi à lire ce ticket : complète à la main.");
  } catch (e) {
    toast(e && e.message ? e.message : "Lecture impossible : complète à la main.");
  } finally { btn.disabled = false; btn.innerHTML = label; }
}
document.getElementById("scanBtn").onclick = () => document.getElementById("scanInput").click();
document.getElementById("scanInput").onchange = e => { const f = e.target.files && e.target.files[0]; e.target.value = ""; if (f && form) runScan(f); };

// App autonome : reconnaissance du texte sur le téléphone (Tesseract.js, chargé à la première utilisation).
function loadScript(src) {
  return new Promise((res, rej) => { const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = () => rej(new Error("Lecture de ticket indisponible : vérifie ta connexion internet.")); document.head.appendChild(s); });
}
async function scanReceipt(file) {
  if (!window.Tesseract) await loadScript("https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js");
  const { data } = await window.Tesseract.recognize(file, "fra");
  return parseReceipt(data && data.text);
}

// ---------- Tontines ----------
// Chaque membre verse la même cotisation à chaque tour ; à chaque tour, un membre reçoit tout le pot.
const TON_FREQ = [["semaine", "Chaque semaine"], ["mois", "Chaque mois"], ["an", "Chaque année"]];
const TON_UNIT = { semaine: "semaine", mois: "mois", an: "an" };
let tonOpen = {};
function tonRounds(t) {
  const out = []; let d = t.start;
  for (let k = 0; k < t.order.length; k++) { out.push({ k, date: d, who: t.order[k] }); d = advance(d, t.freq); }
  return out;
}
function tonPot(t) { return (Number(t.amount) || 0) * t.members.length; }
function tonPaid(id, k) { return allItems().some(x => x.tontine === id && x.round === k && x.type === "epargne"); }
function tonReceived(id, k) { return allItems().some(x => x.tontine === id && x.round === k && x.type === "rentree"); }
function tonMember(t, mid) { return (t.members.find(m => m.id === mid) || { name: "?" }).name; }
function tonAddTx(id, t, r, kind) {
  const date = r.date, key = date.slice(0, 7), tid = (kind === "pay" ? "tn-" : "tp-") + id + "-" + r.k;
  months[key] = months[key] || { items: {} };
  if (months[key].items[tid]) return false;
  months[key].items[tid] = kind === "pay"
    ? { type: "epargne", amount: Number(t.amount), cat: "Tontine", date, note: `Tontine ${t.name} – cotisation tour ${r.k + 1}`, tontine: id, round: r.k, created: Date.now() }
    : { type: "rentree", amount: tonPot(t), cat: "Tontine", date, note: `Tontine ${t.name} – pot reçu (tour ${r.k + 1})`, tontine: id, round: r.k, created: Date.now() };
  saveMonth(key); return true;
}
function tonRemoveTx(id, k, type) {
  for (const x of allItems()) if (x.tontine === id && x.round === k && x.type === type) { delete months[x.key].items[x.id]; saveMonth(x.key); }
}
// Avec l'option automatique : cotisations et pot ajoutés tout seuls à leur date (identifiants fixes : jamais de doublon).
function applyTontines() {
  let n = 0; const today = todayISO();
  for (const [id, t] of Object.entries(tontines)) {
    if (!t.auto || t.closed) continue;
    for (const r of tonRounds(t)) {
      if (r.date > today) break;
      if (!tonPaid(id, r.k) && !(t.skipped || []).includes(r.k)) n += tonAddTx(id, t, r, "pay") ? 1 : 0;
      if (r.who === t.me && !tonReceived(id, r.k)) n += tonAddTx(id, t, r, "pot") ? 1 : 0;
    }
  }
  return n;
}
function tonState(id, t) {
  const today = todayISO(), rounds = tonRounds(t);
  const cur = rounds.find(r => r.date >= today) || null;            // prochain tour (ou aujourd'hui)
  const last = rounds[rounds.length - 1];
  const done = t.closed || (last && last.date < today && rounds.every(r => tonPaid(id, r.k)));
  const unpaid = rounds.filter(r => r.date <= today && !tonPaid(id, r.k));
  const mine = rounds.find(r => r.who === t.me);
  const paidN = rounds.filter(r => tonPaid(id, r.k)).length;
  const received = mine && tonReceived(id, mine.k) ? tonPot(t) : 0;
  return { rounds, cur, done, unpaid, mine, paidN, contributed: paidN * Number(t.amount), received };
}
function tontineAlerts() {
  let n = 0;
  for (const [id, t] of Object.entries(tontines)) { if (t.closed) continue; const s = tonState(id, t); if (s.unpaid.length || (s.mine && !s.received && daysUntil(s.mine.date) <= 7 && daysUntil(s.mine.date) >= -30)) n++; }
  return n;
}
function renderTontines() {
  const list = Object.entries(tontines).map(([id, t]) => ({ id, t, s: tonState(id, t) }));
  const next = list.filter(x => !x.t.closed && x.s.mine && !x.s.received && x.s.mine.date >= todayISO()).sort((a, b) => a.s.mine.date.localeCompare(b.s.mine.date))[0];
  document.getElementById("periodLabel").textContent = "Tontines";
  document.getElementById("resCap").textContent = next ? `Ton prochain pot · ${next.t.name}` : "Tontines en cours";
  const big = document.getElementById("resBig"); big.className = "big num";
  big.textContent = next ? eur(tonPot(next.t)) : String(list.filter(x => !x.s.done).length);
  document.getElementById("resPill").innerHTML = next ? `<span class="pill" style="background:rgba(255,255,255,.15);color:#fff">le ${esc(frDate(next.s.mine.date))} · ${esc(leftTxt(daysUntil(next.s.mine.date)))}</span>` : "";
  let html = banner;
  if (!list.length) html += `<div class="card"><div class="empty">Aucune tontine.<br>Appuie sur + pour suivre une tontine (aussi appelée Drewo ou Hagbad) : cotisations, ordre des tours et date à laquelle tu reçois le pot.</div></div>`;
  for (const { id, t, s } of list.sort((a, b) => a.s.done - b.s.done)) {
    const pot = tonPot(t), N = t.order.length;
    const cls = s.done ? "off" : s.unpaid.length ? "soon" : "";
    const curR = s.cur, mineR = s.mine;
    const bal = s.received - s.contributed;
    html += `<div class="gar ${cls}" style="${cls ? "" : "border-left-color:#3f8f68"}">
      <div class="top"><span class="n">${esc(t.name)}</span><span class="st" style="${cls ? "" : "background:#3f8f68"}">${s.done ? "Terminée" : s.unpaid.length ? "Cotisation à payer" : "En cours"}</span></div>
      <div class="top"><span class="amt num">${esc(eur(t.amount))} <small class="hint">/ ${TON_UNIT[t.freq]}</small></span><span class="hint num">pot de ${esc(eur(pot))}</span></div>
      <div class="bar"><i style="width:${s.paidN / N * 100}%;background:#3f8f68"></i></div>
      <div class="s">${N} membres · ${s.paidN}/${N} cotisations versées
        ${curR && !s.done ? `<br>Prochain tour (${curR.k + 1}/${N}) : <b>${esc(tonMember(t, curR.who))}${curR.who === t.me ? " (toi)" : ""}</b> reçoit le pot le ${esc(frDate(curR.date))}` : ""}
        ${mineR ? `<br>${s.received ? `Tu as reçu le pot (${esc(eur(pot))}) le ${esc(frDate(mineR.date))}` : `<b>Ton tour : n°${mineR.k + 1}, le ${esc(frDate(mineR.date))}</b> (${esc(leftTxt(daysUntil(mineR.date)))})`}` : ""}
        <br>Versé ${esc(eur(s.contributed))} · reçu ${esc(eur(s.received))} → ${bal > 0.004 ? `tu as reçu ${esc(eur(bal))} d'avance, à rembourser par tes prochaines cotisations` : bal < -0.004 ? `${esc(eur(-bal))} t'attendent dans le pot` : "équilibré"}
        ${s.unpaid.length ? `<br><b style="color:var(--bad)">${s.unpaid.length} cotisation${s.unpaid.length > 1 ? "s" : ""} en retard</b>` : ""}</div>
      <div class="acts">
        ${!s.done && (s.unpaid[0] || (curR && !tonPaid(id, curR.k))) ? `<button class="btn primary" data-ta="pay" data-id="${esc(id)}">Payer ma cotisation</button>` : ""}
        ${mineR && !s.received && daysUntil(mineR.date) <= 7 ? `<button class="btn primary" data-ta="pot" data-id="${esc(id)}">J'ai reçu le pot</button>` : ""}
        <button class="btn" data-ta="cal" data-id="${esc(id)}">${tonOpen[id] ? "Masquer le calendrier" : "Calendrier"}</button>
        <button class="btn" data-ta="edit" data-id="${esc(id)}">Modifier</button></div>
      ${tonOpen[id] ? `<div class="fc-list">${s.rounds.map(r => `<div class="fc-it" style="grid-template-columns:22px 86px 1fr auto"><span>${r.k + 1}</span><span class="num">${esc(frDate(r.date))}</span>
        <span style="${r.who === t.me ? "font-weight:700" : ""}">${esc(tonMember(t, r.who))}${r.who === t.me ? " (toi)" : ""}${r.who === t.me && tonReceived(id, r.k) ? " ✓ reçu" : ""}</span>
        <button class="chip" data-tp="${esc(id)}:${r.k}" aria-pressed="${tonPaid(id, r.k)}" style="padding:4px 9px;font-size:.74rem">${tonPaid(id, r.k) ? "Cotisé ✓" : r.date <= todayISO() ? "À payer" : "À venir"}</button></div>`).join("")}</div>` : ""}
    </div>`;
  }
  html += `<p class="hint" style="text-align:center;margin:4px 0 0">Tes cotisations comptent comme de l'épargne et le pot reçu comme une rentrée : la tontine apparaît dans ton budget et dans ta prévision de fin de mois.</p>`;
  view.innerHTML = html;
  view.querySelectorAll("[data-ta]").forEach(b => b.onclick = () => {
    const id = b.dataset.id, t = tontines[id], s = tonState(id, t), a = b.dataset.ta;
    if (a === "edit") return editTontine(id);
    if (a === "cal") { tonOpen[id] = !tonOpen[id]; return render(); }
    if (a === "pay") { const r = s.unpaid[0] || s.cur; tonAddTx(id, t, r, "pay"); render(); toast(`Cotisation du tour ${r.k + 1} enregistrée (${eur(t.amount)})`); }
    if (a === "pot") { tonAddTx(id, t, s.mine, "pot"); render(); toast(`Pot de ${eur(tonPot(t))} ajouté à tes rentrées`); }
  });
  view.querySelectorAll("[data-tp]").forEach(b => b.onclick = () => {
    const [id, ks] = b.dataset.tp.split(":"), k = Number(ks), t = tontines[id], r = tonRounds(t)[k];
    if (tonPaid(id, k)) { tonRemoveTx(id, k, "epargne"); t.skipped = Array.from(new Set([...(t.skipped || []), k])); saveTontines(); }
    else { tonAddTx(id, t, r, "pay"); t.skipped = (t.skipped || []).filter(x => x !== k); saveTontines(); }
    render();
  });
}
function editTontine(id) {
  const t = id ? clone(tontines[id]) : { name: "", amount: "", freq: "mois", start: todayISO(), members: [], me: "", order: [], auto: true };
  let freq = t.freq, order = t.order.map(mid => tonMember(t, mid));
  const meName0 = id ? tonMember(t, t.me) : "";
  openForm(`<div class="f2"><h3>${id ? "Modifier la tontine" : "Nouvelle tontine"}</h3>
    ${fld("tnName", "Nom", `placeholder="ex. Tontine famille, Drewo du quartier" value="${esc(t.name)}"`)}
    <div class="two"><div>${fld("tnAmount", `Cotisation par personne (${esc(curSym())})`, `inputmode="decimal" value="${t.amount === "" ? "" : esc(String(t.amount).replace(".", ","))}"`)}</div>
      <div>${fld("tnStart", "Date du 1er tour", `type="date" value="${esc(t.start)}"`)}</div></div>
    <span class="lbl">Versement</span><div class="chips" id="tnFreq"></div>
    ${fld("tnMe", "Ton prénom", `placeholder="ex. Awa" value="${esc(meName0)}"`)}
    ${fld("tnOthers", "Les autres membres, dans l'ordre des tours (séparés par des virgules)", `placeholder="ex. Fatou, Moussa, Aïcha" value="${esc(order.filter(n => n !== meName0).join(", "))}"`)}
    <span class="lbl">Ordre des tours (qui reçoit le pot, et quand)</span>
    <div id="tnOrder" class="fc-list" style="margin-top:0"></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px"><button type="button" class="btn" id="tnDraw">Tirer au sort</button><button type="button" class="btn" id="tnReset">Ordre de la liste</button></div>
    <p class="hint" id="tnPot" style="margin:8px 0 0"></p>
    <label class="toggle" for="tnAuto" style="margin-top:12px"><span>Ajouter tout seul mes cotisations et mon pot dans mon budget, à leur date</span><input type="checkbox" id="tnAuto" ${t.auto ? "checked" : ""}></label>
    ${id ? `<label class="toggle" for="tnClosed" style="margin-top:8px"><span>Tontine terminée</span><input type="checkbox" id="tnClosed" ${t.closed ? "checked" : ""}></label>` : ""}</div>`,
    () => {
      const name = val("tnName"), amount = parseAmount(val("tnAmount")), start = val("tnStart"), me = val("tnMe");
      const names = currentNames();
      if (!name) { toast("Donne un nom à la tontine"); return false; }
      if (!(amount > 0)) { toast("Indique le montant de la cotisation"); return false; }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) { toast("Indique la date du premier tour"); return false; }
      if (!me || names.length < 2) { toast("Indique ton prénom et au moins un autre membre"); return false; }
      if (new Set(names.map(n => n.toLowerCase())).size !== names.length) { toast("Deux membres ont le même prénom : ajoute une initiale"); return false; }
      const seq = order.length === names.length && order.every(n => names.includes(n)) ? order : names;
      const members = seq.map(n => t.members.find(m => m.name.toLowerCase() === n.toLowerCase()) || { id: "m" + Math.random().toString(36).slice(2, 8), name: n });
      members.forEach((m, i) => m.name = seq[i]);
      const meM = members.find(m => m.name.toLowerCase() === me.toLowerCase());
      const nid = id || newId(), closed = document.getElementById("tnClosed");
      tontines[nid] = { ...t, name: name.slice(0, 60), amount, start, freq, members, me: meM.id, order: members.map(m => m.id),
        auto: document.getElementById("tnAuto").checked, closed: closed ? closed.checked : false, created: t.created || Date.now() };
      saveTontines(); applyRecurring(); render(); toast(id ? "Tontine modifiée" : "Tontine créée");
    },
    id ? () => {
      for (const x of allItems()) if (x.tontine === id) { delete months[x.key].items[x.id].tontine; delete months[x.key].items[x.id].round; saveMonth(x.key); }
      delete tontines[id]; saveTontines(); render(); toast("Tontine supprimée (les opérations déjà enregistrées restent dans ton budget)");
    } : null);
  function currentNames() {
    const me = val("tnMe"), others = val("tnOthers").split(",").map(x => x.trim()).filter(Boolean);
    return me ? [me, ...others.filter(n => n.toLowerCase() !== me.toLowerCase())] : others;
  }
  function draw() {
    const names = currentNames();
    if (!(order.length === names.length && order.every(n => names.includes(n)))) {
      // par défaut : l'ordre de la liste des autres membres, et toi à la place choisie précédemment ou en premier
      order = names;
    }
    let d = val("tnStart") || todayISO(); const me = val("tnMe").toLowerCase();
    document.getElementById("tnOrder").innerHTML = order.length ? order.map((n, i) => { const row = `<div class="fc-it" style="grid-template-columns:22px 80px 1fr auto"><span>${i + 1}</span><span class="num">${esc(frDate(d))}</span><span style="${n.toLowerCase() === me ? "font-weight:700" : ""}">${esc(n)}${n.toLowerCase() === me ? " (toi)" : ""}</span>
      <span>${i > 0 ? `<button type="button" class="chip" data-up="${i}" style="padding:2px 8px" aria-label="Monter">↑</button>` : ""}</span></div>`; d = advance(d, freq); return row; }).join("") : `<p class="hint">Indique les membres pour voir l'ordre des tours.</p>`;
    document.querySelectorAll("#tnOrder [data-up]").forEach(b => b.onclick = () => { const i = Number(b.dataset.up); [order[i - 1], order[i]] = [order[i], order[i - 1]]; draw(); });
    const a = parseAmount(val("tnAmount"));
    document.getElementById("tnPot").textContent = a > 0 && names.length > 1 ? `Pot à chaque tour : ${eur(a * names.length)} (${names.length} × ${eur(a)}). Durée : ${names.length} tours.` : "";
  }
  chipsPick("tnFreq", TON_FREQ, freq, v => { freq = v; draw(); });
  for (const fid of ["tnMe", "tnOthers", "tnAmount", "tnStart"]) document.getElementById(fid).addEventListener("input", draw);
  document.getElementById("tnDraw").onclick = () => { const a = currentNames().slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } order = a; draw(); toast("Ordre tiré au sort"); };
  document.getElementById("tnReset").onclick = () => { order = currentNames(); draw(); };
  draw();
}
function tontineUpcoming(today, key, eom) {
  const up = [];
  for (const [id, t] of Object.entries(tontines)) {
    if (t.closed) continue;
    for (const r of tonRounds(t)) {
      if (r.date.slice(0, 7) !== key) continue;
      if (!tonPaid(id, r.k) && !(t.skipped || []).includes(r.k)) up.push({ date: r.date, name: `Tontine ${t.name}`, amount: Number(t.amount), type: "epargne", src: r.date <= today ? "Cotisation à payer" : "Cotisation" });
      if (r.who === t.me && !tonReceived(id, r.k)) up.push({ date: r.date, name: `Pot de la tontine ${t.name}`, amount: tonPot(t), type: "rentree", src: "Ton tour" });
    }
  }
  return up;
}
function tontineMoisHTML() {
  const items = [];
  for (const [id, t] of Object.entries(tontines)) {
    if (t.closed) continue; const s = tonState(id, t);
    if (s.unpaid.length) items.push(`${esc(t.name)} : ${s.unpaid.length} cotisation${s.unpaid.length > 1 ? "s" : ""} à payer`);
    if (s.mine && !s.received && daysUntil(s.mine.date) >= -30 && daysUntil(s.mine.date) <= warnDays()) items.push(`${esc(t.name)} : tu reçois le pot de ${esc(eur(tonPot(t)))} le ${esc(frDate(s.mine.date))}`);
  }
  return items.length ? `<button class="card" id="goTon" style="text-align:left;width:100%;cursor:pointer;border-left:6px solid #3f8f68"><h2>Tontines<small>${items.length}</small></h2><div class="hint">${items.slice(0, 3).join("<br>")}</div></button>` : "";
}

// ---------- Import du relevé bancaire (CSV ou OFX) ----------
function decodeBank(buf) {
  let txt = new TextDecoder("utf-8").decode(buf);
  if (txt.includes("\uFFFD")) { try { txt = new TextDecoder("windows-1252").decode(buf); } catch (e) {} }
  return txt.replace(/^\uFEFF/, "");
}
function bankNum(s) {
  let v = String(s == null ? "" : s).replace(/[\s\u00a0\u202f€]|EUR/gi, "").replace(/[−–]/g, "-");
  if (!v || !/\d/.test(v)) return null;
  let neg = false;
  if (/^\(.*\)$/.test(v)) { neg = true; v = v.slice(1, -1); }
  if (v.endsWith("-")) { neg = true; v = v.slice(0, -1); }
  if (v.startsWith("+")) v = v.slice(1);
  if (v.startsWith("-")) { neg = !neg; v = v.slice(1); }
  const lc = v.lastIndexOf(","), ld = v.lastIndexOf(".");
  if (lc > ld) v = v.replace(/\./g, "").replace(",", ".");          // 1.234,56
  else if (ld > lc && lc >= 0) v = v.replace(/,/g, "");             // 1,234.56
  else if (lc >= 0 && ld < 0) v = v.replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(v)) return null;
  const n = parseFloat(v);
  return isFinite(n) ? (neg ? -n : n) : null;
}
function bankDate(s) {
  s = String(s || "").trim();
  let m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2}|\d{4})\b/);
  if (m) { let y = +m[3]; if (y < 100) y += 2000; const d = +m[1], mo = +m[2]; if (d >= 1 && d <= 31 && mo >= 1 && mo <= 12) return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`; }
  m = s.match(/^(\d{4})[\/.\-]?(\d{2})[\/.\-]?(\d{2})/);
  if (m && +m[2] >= 1 && +m[2] <= 12 && +m[3] >= 1 && +m[3] <= 31) return `${m[1]}-${m[2]}-${m[3]}`;
  return null;
}
function splitCSV(text, sep) {
  const rows = []; let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; continue; }
    if (c === '"') q = true;
    else if (c === sep) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.map(r => r.map(x => x.trim())).filter(r => r.some(x => x));
}
function parseOFX(text) {
  const out = [];
  for (const blk of text.split(/<STMTTRN>/i).slice(1)) {
    const g = tag => { const m = blk.match(new RegExp("<" + tag + ">([^<\\r\\n]*)", "i")); return m ? m[1].trim() : ""; };
    const date = bankDate(g("DTPOSTED").slice(0, 8)), amount = bankNum(g("TRNAMT").replace(".", ","));
    const label = [g("NAME"), g("MEMO")].filter(Boolean).join(" ");
    if (date && amount) out.push({ date, label, amount });
  }
  return out;
}
function parseBankFile(text) {
  if (/<OFX>|<STMTTRN>/i.test(text)) return { rows: parseOFX(text), format: "OFX" };
  if (/^!Type:/im.test(text)) {   // QIF (Quicken) : D date, T montant, P bénéficiaire, M mémo, ^ fin
    const rows = []; let r = {};
    for (const l of text.split(/\r?\n/)) {
      const k = l.charAt(0), v = l.slice(1).trim();
      if (k === "D") r.date = bankDate(v.replace(/'/g, "/").replace(/\s/g, "")); else if (k === "T" || k === "U") r.amount = bankNum(v); else if (k === "P") r.p = v; else if (k === "M") r.m = v;
      else if (k === "^") { if (r.date && r.amount) rows.push({ date: r.date, label: [r.p, r.m].filter(Boolean).join(" "), amount: Math.round(r.amount * 100) / 100 }); r = {}; }
    }
    return { rows, format: "QIF" };
  }
  const lines = text.split(/\r?\n/).filter(l => l.trim()).slice(0, 40);
  const sep = [";", ",", "\t", "|"].map(s => [s, lines.reduce((a, l) => a + (l.split(s).length - 1), 0)]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = splitCSV(text, sep);
  const nrm = x => norm(x).replace(/[^a-z]/g, "");
  // Ligne d'en-tête : la première qui nomme une date et un montant (ou débit/crédit)
  let hi = rows.findIndex(r => r.some(c => /date/.test(nrm(c))) && r.some(c => /montant|amount|debit|credit|somme|valeur/.test(nrm(c))));
  let col = {};
  if (hi >= 0) {
    const h = rows[hi].map(nrm);
    const find = (re, not) => h.findIndex(x => re.test(x) && !(not && not.test(x)));
    col.date = find(/^dateop|dateoperation|^date$|^dateope|^datedecomptabilisation|^datecompta/);
    if (col.date < 0) col.date = find(/date/, /valeur/);
    if (col.date < 0) col.date = find(/date/);
    col.label = find(/libelle|label|description|intitule|detail|nature|operation|beneficiaire|tiers/, /date|montant|categorie|category/);
    col.label2 = h.findIndex((x, i) => i !== col.label && /detail|complement|comment|memo|reference/.test(x));
    col.debit = find(/debit/); col.credit = find(/credit/);
    col.amount = find(/montant|amount|somme/, /solde|balance/);
    // Revolut (et autres néobanques) : état de l'opération, frais, produit (compte courant ou épargne)
    col.state = find(/^(state|etat|statut|status)$/); col.fee = find(/^(fee|fees|frais)$/); col.product = find(/^(product|produit)$/);
  } else {
    // Pas d'en-tête : on devine les colonnes à partir des valeurs
    const sample = rows.filter(r => r.some(c => bankDate(c))).slice(0, 10); if (!sample.length) return { rows: [], format: "CSV" };
    const n = Math.max(...sample.map(r => r.length));
    const score = f => [...Array(n).keys()].map(i => sample.filter(r => f(r[i])).length);
    const ds = score(bankDate), ns = score(c => bankNum(c) !== null && !bankDate(c)), ts = score(c => c && /[a-z]{3}/i.test(c) && !bankDate(c));
    col.date = ds.indexOf(Math.max(...ds)); col.amount = ns.lastIndexOf(Math.max(...ns)); col.label = ts.indexOf(Math.max(...ts)); hi = -1;
  }
  const out = [];
  for (const r of rows.slice(hi + 1)) {
    const date = bankDate(r[col.date]); if (!date) continue;
    let amount = null;
    if (col.debit >= 0 || col.credit >= 0) {
      const d = col.debit >= 0 ? bankNum(r[col.debit]) : null, c = col.credit >= 0 ? bankNum(r[col.credit]) : null;
      if (d) amount = -Math.abs(d); else if (c) amount = Math.abs(c);
    }
    if (amount === null && col.amount >= 0) amount = bankNum(r[col.amount]);
    if (!amount) continue;
    // Opérations annulées, refusées ou rétablies : rien n'a été payé
    if (col.state >= 0 && /revert|declin|fail|cancel|annul|refus|retabli|rejet|echou/.test(nrm(r[col.state]))) continue;
    // Mouvements à l'intérieur d'un coffre / compte d'épargne Revolut : déjà comptés par le virement depuis le compte courant
    if (col.product >= 0 && /^(savings|epargne|deposit|depot|coffre)/.test(nrm(r[col.product]))) continue;
    if (col.fee >= 0) { const fee = Math.abs(bankNum(r[col.fee]) || 0); if (fee) amount -= fee; }
    const label = [r[col.label], col.label2 >= 0 ? r[col.label2] : ""].filter(Boolean).join(" ").trim();
    out.push({ date, label, amount: Math.round(amount * 100) / 100 });
  }
  return { rows: out, format: "CSV" };
}
function cleanBankLabel(s) {
  let t = String(s || "").replace(/\s+/g, " ").trim();
  t = t.replace(/^(paiement par carte|paiement carte|carte|cb|achat cb|prlv sepa|prelevement sepa|prlv|prelevement|vir sepa recu|vir sepa emis|vir sepa|virement sepa recu|virement sepa emis|virement recu|virement emis|virement de|virement a|virement|vir inst re|vir inst|vir|retrait dab|retrait|avoir|remise)\b[\s:/-]*/i, "");
  t = t.replace(/\b(en votre faveur|de votre part|vir permanent vers|vir permanent|permanent vers|virement permanent)\b/gi, " ").replace(/\/(frm|motif|lib|de|to|bnf|ref)\b\s*/gi, " ").replace(/\bcb\s*\*?\d*\b/gi, " ").replace(/^\s*(frm|de|bnf)\b\s*/i, "");
  t = t.replace(/\bX\d{3,4}\b/gi, "").replace(/\b\d{2}[\/.]\d{2}([\/.]\d{2,4})?\b/g, "").replace(/\b(fact|facture|ref|refe?rence|mandat|ics|rum|id|n°|no)\b[\s:]*[\w-]*/gi, "")
    .replace(/\b\d{5,}\b/g, "").replace(/[*#]+/g, " ").replace(/\s{2,}/g, " ").trim();
  return t.toLowerCase().replace(/(^|[\s-])\p{L}/gu, x => x.toUpperCase()).slice(0, 60) || String(s || "").slice(0, 60);
}
function merchantKey(label) { return norm(cleanBankLabel(label)).replace(/[^a-z0-9 ]/g, "").split(" ").filter(w => w.length > 1).slice(0, 2).join(" "); }
const BANK_RULES = [
  ["rentree:Salaire", /salaire|paie\b|remuneration|traitement/],
  ["rentree:Allocations / aides", /\bcaf\b|allocation|pole emploi|france travail|prime activite|apl\b/],
  ["rentree:Remboursement", /remb|cpam|ameli|mutuelle.*remb|avoir/],
  ["epargne:Livret A", /livret a\b/], ["epargne:LDDS", /ldds|ldd\b/], ["epargne:LEP", /\blep\b/], ["epargne:PEL", /\bpel\b/],
  ["depense:logement", /loyer|syndic|charges copro|foncia|nexity|bailleur/],
  ["depense:energie", /\bedf\b|engie|total ?energies elec|veolia|eau de|suez|gaz|ekwateur|enercoop/],
  ["depense:telecom", /orange|sfr|bouygues|free mobile|free telecom|\bfree\b|netflix|spotify|deezer|disney|canal|amazon prime|youtube|apple\.com|icloud/],
  ["depense:assurances", /assurance|maif|macif|matmut|axa|allianz|groupama|gmf|mma\b|mutuelle|alan\b/],
  ["depense:credits", /echeance pret|pret immo|remboursement pret|credit|cofidis|cetelem|sofinco|franfinance/],
  ["depense:impots", /dgfip|impot|tresor public|taxe|amende/],
  ["depense:courses", /carrefour|leclerc|auchan|lidl|intermarch|monoprix|casino|franprix|super u|hyper u|\bu express|aldi|netto|picard|biocoop|grand frais|boulang|boucherie|naturalia/],
  ["depense:transport", /total|esso|\bbp\b|shell|avia|station|sncf|ratp|navigo|uber|bolt|blablacar|peage|sanef|aprr|vinci autoroute|parking|indigo|essence/],
  ["depense:sante", /pharmacie|medecin|docteur|dentiste|opticien|laboratoire|hopital|clinique|doctolib/],
  ["depense:loisirs", /restaurant|brasserie|cafe|bistro|mcdonald|burger|kfc|pizza|sushi|deliveroo|uber eats|just eat|cinema|ugc|pathe|fnac spectacles|bar\b/],
  ["depense:maison", /leroy merlin|castorama|brico|ikea|conforama|maisons du monde|jardiland|but\b/],
  ["depense:shopping", /fnac|darty|boulanger|decathlon|zara|h ?& ?m|kiabi|primark|uniqlo|sephora|amazon|cdiscount|action\b|gifi|vinted|zalando/],
  ["depense:cadeaux", /don\b|unicef|croix rouge|secours|restos du coeur|cagnotte|leetchi|lydia/],
];
function guessBank(label, amount) {
  const key = merchantKey(label), rules = settings.importRules || {};
  if (key && rules[key]) return rules[key];
  // Ce que tu as déjà saisi : même commerçant → même catégorie
  if (key) for (const x of allItems()) if (x.note && merchantKey(x.note) === key && (amount < 0) === (x.type !== "rentree")) return `${x.type}:${x.cat}`;
  const hay = norm(label);
  for (const [v, re] of BANK_RULES) {
    const [ty] = v.split(":");
    if ((ty === "rentree") !== (amount > 0)) continue;
    if (re.test(hay)) return v;
  }
  return amount > 0 ? "rentree:Autre" : "depense:divers";
}
function bankId(r, i) {
  let h = 0; const s = `${r.date}|${r.amount}|${norm(r.label)}|${i}`;
  for (let k = 0; k < s.length; k++) h = (h * 31 + s.charCodeAt(k)) | 0;
  return "b" + (h >>> 0).toString(36) + r.date.replace(/-/g, "");
}
function isDuplicate(r, id) {
  if (months[r.date.slice(0, 7)]?.items?.[id]) return "déjà importée";
  const a = Math.abs(r.amount), type = r.amount > 0 ? "rentree" : null;
  const near = allItems().find(x => Math.abs(Number(x.amount) - a) < 0.005 && Math.abs(daysUntil(x.date) - daysUntil(r.date)) <= 3 && (type ? x.type === "rentree" : x.type !== "rentree"));
  return near ? `déjà saisie (${near.note || catById(near.cat).name}, ${frDate(near.date)})` : "";
}
function startImport() {
  let inp = document.getElementById("bankFile");
  if (!inp) { inp = Object.assign(document.createElement("input"), { type: "file", id: "bankFile", accept: ".csv,.txt,.ofx,.qfx,.qif,.pdf,.xls,.xlsx,text/csv,application/pdf", hidden: true }); document.body.appendChild(inp); }
  inp.onchange = async () => {
    const f = inp.files && inp.files[0]; inp.value = ""; if (!f) return;
    const ext = (f.name.split(".").pop() || "").toLowerCase();
    try {
      const buf = await f.arrayBuffer(), u = new Uint8Array(buf.slice(0, 8));
      let rows, format;
      if (ext === "pdf" || (u[0] === 0x25 && u[1] === 0x50 && u[2] === 0x44 && u[3] === 0x46)) { toast("Lecture du relevé PDF…", 8000); rows = await parseBankPdf(buf); format = "PDF"; }
      else if (u[0] === 0x50 && u[1] === 0x4b) { ({ rows } = parseBankFile(await xlsxToText(buf))); format = "Excel"; }
      else if (u[0] === 0xd0 && u[1] === 0xcf) { toast("Ce fichier Excel ancien format (.xls) ne peut pas être lu. Choisis plutôt le relevé PDF, ou l'export CSV dans l'espace en ligne de ta banque.", 9000); return; }
      else ({ rows, format } = parseBankFile(decodeBank(buf)));
      if (!rows.length) { toast(format === "PDF" ? "Aucune opération reconnue dans ce PDF. Essaie l'export CSV depuis l'espace en ligne de ta banque, ou envoie-moi le souci." : "Aucune opération reconnue dans ce fichier. Exporte le relevé au format CSV ou OFX depuis ta banque.", 9000); return; }
      { const tt = document.getElementById("toast"); if (tt) tt.style.display = "none"; }
      reviewImport(rows, format, f.name);
    } catch (e) { console.warn(e); toast(`Ce fichier n'a pas pu être lu${e && e.message ? ` (détail : ${String(e.message).slice(0, 120)})` : ""}.`, 12000); }
  };
  inp.click();
}
function reviewImport(rows, format, fname, savIn, livIn) {
  const seen = {};
  // Relevé d'un compte d'épargne (Livret A, LDDS, LEP, PEL…) : les versements vont en épargne, les retraits sortent de l'épargne.
  // Détecté d'après le nom du fichier et les libellés ; on peut changer en haut de la fenêtre.
  const hay = norm(fname + " " + rows.slice(0, 40).map(r => r.label).join(" "));
  const livGuess = /ldds|developpement durable/.test(hay) ? "LDDS" : /\blep\b|epargne populaire/.test(hay) ? "LEP" : /\bpel\b|epargne logement/.test(hay) ? "PEL" : "Livret A";
  const sav = savIn !== undefined ? savIn : /livret|ldds|\blep\b|\bpel\b|epargne/.test(hay);
  const liv = livIn || (settings.epargne.includes(livGuess) ? livGuess : settings.epargne[0] || "Livret A");
  const savPick = r => /interet|interets/.test(norm(r.label)) && r.amount > 0 ? "rentree:" + (settings.rentree.find(x => /int[ée]r[êe]t/i.test(x)) || "Autre") : r.amount > 0 ? "epargne:" + liv : "rentree:" + liv;
  const items = rows.map(r => { const k = `${r.date}|${r.amount}|${norm(r.label)}`; seen[k] = (seen[k] || 0) + 1; const id = bankId(r, seen[k]); const dup = isDuplicate(r, id); return { ...r, id, dup, on: !dup, pick: sav ? savPick(r) : guessBank(r.label, r.amount), name: cleanBankLabel(r.label) }; })
    .sort((a, b) => b.date.localeCompare(a.date));
  const opts = (sign) => {
    const g = (label, list) => `<optgroup label="${label}">${list.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join("")}</optgroup>`;
    return sign > 0 ? (sav ? g("Épargne (versement)", settings.epargne.map(s => ["epargne:" + s, s])) : "") + g("Rentrées", settings.rentree.map(s => ["rentree:" + s, s])) + g("Épargne (retrait)", settings.epargne.map(s => ["rentree:" + s, s]))
      : (sav ? g("Retrait d'épargne", settings.epargne.map(s => ["rentree:" + s, s])) : "") + g("Dépenses", settings.cats.map(c => ["depense:" + c.id, c.name])) + g("Épargne", settings.epargne.map(s => ["epargne:" + s, s])) + g("Investissement", settings.invest.map(s => ["invest:" + s, s]));
  };
  const nNew = items.filter(x => x.on).length, nDup = items.length - nNew;
  const fixable = sav ? items.filter(x => { const e = months[x.date.slice(0, 7)]?.items?.[x.id]; return e && (e.type + ":" + e.cat) !== x.pick; }) : [];
  const f = openForm(`<div class="f2"><h3>Relevé bancaire · ${esc(fname)}</h3>
    <div class="seg2 imp-kind" style="margin:4px 0 8px"><button type="button" data-ik="0" aria-pressed="${!sav}">Compte courant</button><button type="button" data-ik="1" aria-pressed="${sav}">Compte d'épargne</button></div>
    ${sav ? `<div class="imp-liv"><label class="lbl" for="impLiv">Quel compte d'épargne ?</label><select class="field" id="impLiv">${settings.epargne.map(x => `<option${x === liv ? " selected" : ""}>${esc(x)}</option>`).join("")}</select>
      <p class="hint" style="margin:6px 0 0">Les versements vont dans ton épargne, les retraits en sortent (ils reviennent sur ton compte courant).</p>
      ${fixable.length ? `<label class="chk" style="margin-top:8px"><input type="checkbox" id="impFix" checked> Corriger aussi les ${fixable.length} opération${fixable.length > 1 ? "s" : ""} de ce relevé déjà importée${fixable.length > 1 ? "s" : ""} comme dépenses ou rentrées</label>` : ""}</div>` : ""}
    <p class="hint" style="margin:0">${items.length} opérations lues (${format}). ${nDup ? `${nDup} semblent déjà présentes : décochées.` : ""} Vérifie les catégories proposées, décoche ce que tu ne veux pas importer.</p>
    <div class="imp-list">${items.map((x, i) => `<div class="imp-row ${x.dup ? "dup" : ""}">
      <input type="checkbox" data-i="${i}" ${x.on ? "checked" : ""} aria-label="Importer ${esc(x.name)}">
      <div class="imp-main"><div class="imp-top"><span class="imp-name">${esc(x.name)}</span><b class="num ${x.amount > 0 ? "a in" : ""}">${x.amount > 0 ? "+" : "−"} ${esc(eur(Math.abs(x.amount)))}</b></div>
        <div class="imp-sub"><span class="num">${esc(frDate(x.date))}</span><select class="field" data-s="${i}" aria-label="Catégorie">${opts(x.amount)}</select></div>
        ${x.dup ? `<div class="hint" style="color:var(--w-soon)">${esc(x.dup)}</div>` : ""}</div></div>`).join("")}</div>
    <p class="hint" id="impSum" style="margin:8px 0 0"></p></div>`,
    () => {
      const chosen = items.filter(x => x.on);
      const fixIt = fixable.length && f.querySelector("#impFix") && f.querySelector("#impFix").checked;
      if (fixIt) { const tk = new Set(); for (const x of fixable) { const k = x.date.slice(0, 7), e = months[k].items[x.id], [type, cat] = x.pick.split(/:(.*)/s); months[k].items[x.id] = { ...e, type, cat, fixe: false }; tk.add(k); } tk.forEach(k => saveMonth(k)); }
      if (!chosen.length) { if (fixIt) { render(); toast(`${fixable.length} opération${fixable.length > 1 ? "s" : ""} corrigée${fixable.length > 1 ? "s" : ""} : rangée${fixable.length > 1 ? "s" : ""} en épargne ✓`); return true; } toast("Aucune opération cochée"); return false; }
      const learned = settings.importRules || {};
      const touched = new Set();
      for (const x of chosen) {
        const [type, cat] = x.pick.split(/:(.*)/s), key = x.date.slice(0, 7);
        months[key] = months[key] || { items: {} };
        months[key].items[x.id] = { type, amount: Math.abs(x.amount), cat, date: x.date, note: x.name, fixe: type === "depense" && !!catById(cat).fixe, bank: true, created: Date.now() };
        touched.add(key);
        if (x.changed && !sav) { const mk = merchantKey(x.label); if (mk) learned[mk] = x.pick; }
      }
      settings.importRules = learned; saveSettings();
      touched.forEach(k => saveMonth(k));
      render(); toast(`${chosen.length} opération${chosen.length > 1 ? "s" : ""} importée${chosen.length > 1 ? "s" : ""}${fixIt ? ` · ${fixable.length} corrigée${fixable.length > 1 ? "s" : ""}` : ""}`);
    }, null);
  f.querySelector('button[type="submit"]').textContent = "Importer";
  if (!items.some(x => x.on) && fixable.length) f.querySelector('button[type="submit"]').textContent = "Corriger";
  f.querySelectorAll("[data-ik]").forEach(b => b.onclick = () => { closeForm(); setTimeout(() => reviewImport(rows, format, fname, b.dataset.ik === "1", liv), 120); });
  { const lv = f.querySelector("#impLiv"); if (lv) lv.onchange = () => { closeForm(); setTimeout(() => reviewImport(rows, format, fname, true, lv.value), 120); }; }
  f.querySelectorAll("select[data-s]").forEach(s => { const x = items[Number(s.dataset.s)]; s.value = x.pick; if (s.value !== x.pick) { s.selectedIndex = 0; x.pick = s.value; } s.onchange = () => { x.pick = s.value; x.changed = true; sum(); }; });
  f.querySelectorAll("input[data-i]").forEach(c => c.onchange = () => { items[Number(c.dataset.i)].on = c.checked; sum(); });
  const sum = () => {
    const on = items.filter(x => x.on), dep = on.filter(x => x.amount < 0).reduce((a, x) => a - x.amount, 0), ren = on.filter(x => x.amount > 0).reduce((a, x) => a + x.amount, 0);
    document.getElementById("impSum").textContent = sav ? `${on.length} à importer · versements ${eur(ren)} · retraits ${eur(dep)}.` : `${on.length} à importer · dépenses ${eur(dep)} · rentrées ${eur(ren)}. Les catégories que tu corriges seront retenues pour les prochains imports.`;
  };
  sum();
}
function importCardHTML() {
  return `<div class="card"><h2>Importer un relevé bancaire</h2>
    <p class="hint" style="margin-top:0">Télécharge le relevé depuis l'espace client de ta banque (format CSV ou OFX), puis importe-le ici. Les catégories sont proposées automatiquement, les doublons sont repérés.</p>
    <button class="btn primary" id="impBtn2">Choisir le fichier du relevé</button></div>`;
}

// ---------- Notes de frais ----------
function renderFrais() {
  const all = allItems().filter(x => x.type === "depense" && x.ndf);
  const todo = all.filter(x => x.ndfStatus !== "rembourse").sort((a, b) => a.date.localeCompare(b.date));
  const done = all.filter(x => x.ndfStatus === "rembourse" && (x.ndfPaidOn || x.date).startsWith(String(cur.y))).sort((a, b) => (b.ndfPaidOn || b.date).localeCompare(a.ndfPaidOn || a.date));
  const sum = l => l.reduce((s, x) => s + Number(x.amount), 0);
  const vatBase = x => !x.vat ? 0 : x.orig && x.vat.cur === x.orig.cur && x.orig.rate ? x.vat.amount / x.orig.rate : x.vat.amount;
  const vatSum = l => l.reduce((s, x) => s + vatBase(x), 0);
  const noFile = todo.filter(x => !(x.files && x.files.length)).length;
  setHeader("Notes de frais", "Total à te faire rembourser", sum(todo), true);
  document.getElementById("periodLabel").textContent = `Notes de frais · ${cur.y}`;
  let html = banner + `<div class="tiles">
    <div class="tile"><div class="k"><span class="sw" style="background:var(--accent)"></span>À rembourser</div><div class="v num">${eur(sum(todo))}</div></div>
    <div class="tile"><div class="k"><span class="sw" style="background:var(--good)"></span>Remboursé en ${cur.y}</div><div class="v num">${eur(sum(done))}</div></div>
  </div>`;
  if (typeof ndfDocHTML === "function") html += ndfDocHTML();
  if (noFile) html += `<div class="banner">${noFile} note${noFile > 1 ? "s" : ""} de frais sans justificatif : ajoute la facture pour la faire rembourser.</div>`;
  const item = (x, isTodo) => {
    const c = catById(x.cat), n = x.files ? x.files.length : 0;
    return `<div class="ndf-item"><div><div class="n">${esc(x.note || c.name)}</div>
      <div class="s">${esc(new Date(x.date + "T12:00:00").toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" }))} · ${esc(typeof ndfTypeOf === "function" ? T(NDF_TYPES.find(t => t[0] === ndfTypeOf(x))[1]) : c.name)}${x.ndfMotif ? " · " + esc(x.ndfMotif) : ""}${x.ndfClient ? " · " + esc(x.ndfClient) : ""}${!isTodo && x.ndfPaidOn ? " · remboursée le " + esc(x.ndfPaidOn.split("-").reverse().join("/")) : ""}${n ? `<span class="clip">${CLIP}${n}</span>` : ` · <span style="color:var(--bad)">sans facture</span>`}</div></div>
      <div class="num" style="font-weight:700">${esc(eur(x.amount))}</div>
      ${x.vat ? `<div class="vat-line num"><span>HT ${esc(money(x.vat.ht ?? (x.orig ? x.orig.amount : x.amount) - x.vat.amount, x.vat.cur))}</span><span>TVA ${esc(money(x.vat.amount, x.vat.cur))}${x.vat.rate != null ? ` (${esc(vatTxt(x.vat.rate))})` : x.vat.rates ? ` (${esc(x.vat.rates.map(e => vatTxt(e.rate)).join(" + "))})` : ""}</span><span>TTC ${esc(money(x.orig && x.vat.cur === x.orig.cur ? x.orig.amount : x.amount, x.vat.cur))}</span></div>` : ""}
      <div class="acts">
        ${isTodo ? `<button class="btn primary" data-act="paid" data-id="${esc(x.id)}">Marquer remboursée</button>` : `<button class="btn" data-act="unpaid" data-id="${esc(x.id)}">Remettre à rembourser</button>`}
        ${n ? `<button class="btn" data-act="view" data-id="${esc(x.id)}">Voir la facture${n > 1 ? "s" : ""}</button>` : ""}
        <button class="btn" data-act="edit" data-id="${esc(x.id)}">${n ? "Modifier" : "Ajouter la facture"}</button>
      </div></div>`;
  };
  html += `<div class="card"><h2>À rembourser<small>${todo.length}</small></h2>${todo.length ? todo.map(x => item(x, true)).join("") : `<div class="empty">Aucune note de frais en attente. Appuie sur + pour en ajouter une.</div>`}</div>`;
  html += `<div class="card"><h2>Remboursées en ${cur.y}<small>${done.length}</small></h2>${done.length ? done.map(x => item(x, false)).join("") : `<div class="empty">Rien de remboursé en ${cur.y}.</div>`}</div>`;
  html += (typeof ndfCardHTML === "function" ? ndfCardHTML(cur.y) : `<div class="card"><h2>Exporter</h2><button class="btn" id="ndfCsv">Télécharger les notes de frais</button></div>`) + `
    <p class="hint" style="text-align:center;margin:0">Les notes de frais ne sont pas comptées dans tes dépenses personnelles.</p>`;
  view.innerHTML = html;
  const byId = id => all.find(x => x.id === id);
  view.querySelectorAll("[data-act]").forEach(b => b.onclick = () => {
    const x = byId(b.dataset.id); if (!x) return;
    const a = b.dataset.act;
    if (a === "paid") { setItem(x, { ndfStatus: "rembourse", ndfPaidOn: todayISO() }); toast("Marquée remboursée"); }
    else if (a === "unpaid") { setItem(x, { ndfStatus: "a_rembourser", ndfPaidOn: null }); }
    else if (a === "view") openViewer(x.files[0]);
    else if (a === "edit") { const { key, ...tx } = x; openSheet(tx); }
  });
  document.getElementById("ndfCsv").onclick = () => saveFile(`notes-de-frais-${todayISO()}.csv`, buildCSV(t => t.type === "depense" && t.ndf));
  if (typeof ndfBind === "function") ndfBind(cur.y);
}

// ---------- Connexion ----------
const CFG = window.APP_CONFIG || {};
function makeStore(id) {
  if (id === "google") return MBStorage.GoogleStore(CFG.googleClientId);
  if (id === "microsoft") return MBStorage.MicrosoftStore(CFG.microsoftClientId);
  return MBStorage.LocalStore();
}
// Écran de connexion : quelques cartes qui montrent l'appli (une discussion, un projet entre amis, un remboursement, un bon plan),
// dessinées dans une scène qui rétrécit pour que tout tienne sur un écran, sans défiler.
function nlStage() {
  const st = document.getElementById("nlStage"); if (!st) return;
  if (!st.firstChild) {
    const A = o => typeof avChar === "function" ? avChar(o) : "";
    st.innerHTML = `<div class="nl-card nl-chat"><span class="av">${A({ hs: "afro", skin: "#6b4429", hair: "#2a1d16", bg: "#fbe0d2", shirt: "#c8553d" })}</span><span><small>Awa · Les copains</small><b>On se fait un resto samedi ? 🍕</b><span class="re">👍 3 · ❤️ 2</span></span></div>
      <div class="nl-card nl-pj"><small>Projet entre amis</small><b>✈️ Week-end à Lisbonne</b><div class="avs"><span>${A({ hs: "long", skin: "#f1c7a5", hair: "#a5673f", bg: "#e6ddf6", shirt: "#3b3f73" })}</span><span>${A({ hs: "rasta", skin: "#9c6644", hair: "#2a1d16", bg: "#cfe8d9", shirt: "#1f6b4b", beard: true })}</span><span>${A({ hs: "chignon", skin: "#dba47a", hair: "#2a1d16", bg: "#f6e7b8", shirt: "#e0a84a", glasses: true })}</span><span>${A({ hs: "court", skin: "#c98e62", hair: "#2a1d16", bg: "#d9e8fb", shirt: "#1d5f86" })}</span></div><small>340 € sur 600 €</small><div class="bar2"><i></i></div></div>
      <div class="nl-card nl-promo"><span class="tk">🛒</span><span><small>Code promo en ligne</small><b>BOURSE10 · −10 %</b></span></div>
      <div class="nl-card nl-paid">✅ Karim t'a remboursé 25 €</div>
      <div class="nl-card nl-deal"><span class="pct">−20 %</span><span><b>Café Lumière</b><small>à 300 m</small></span></div>
      <div class="nl-card nl-ndf">🧾 Note de frais · <b>TVA lue ✓</b></div>`;
    addEventListener("resize", nlFit);
  }
  nlFit(); requestAnimationFrame(nlFit);
}
function nlFit() {
  const L = document.getElementById("login"); if (!L || L.hidden) return;
  const b = L.querySelector(".nl-body"), h = L.querySelector(".nl-hero"), st = document.getElementById("nlStage"), br = L.querySelector(".nl-brand");
  if (!b || !h || !st || !br) return;
  // Sous le logo (qui tient compte de l'encoche de l'iPhone), la place qui reste au-dessus du texte et des boutons
  const top = br.offsetTop + br.offsetHeight + 10, H = window.innerHeight, need = b.offsetHeight;
  const room = H - need - top - 12;
  const sc = Math.max(.5, Math.min(1.15, window.innerWidth / 390, room / 236));
  const heroH = Math.max(top + 236 * sc + 12, H - need);   // la place en trop agrandit la partie verte : rien n'est perdu en bas
  st.style.top = Math.round(top + Math.max(0, (heroH - top - 236 * sc - 12) / 2)) + "px";
  h.style.setProperty("--sc", sc.toFixed(3)); h.style.height = Math.round(heroH) + "px";
}
function showLogin(msg) {
  document.getElementById("login").hidden = false; setTimeout(nlStage, 0);
  document.getElementById("app").hidden = true;
  document.getElementById("fab").hidden = true; document.getElementById("askFab").hidden = true;
  document.querySelector("nav.tabs").hidden = true;
  const hint = localStorage.getItem("mb-google-hint"), last = localStorage.getItem("mb-provider");
  const g = document.getElementById("loginGoogle"), m = document.getElementById("loginMicrosoft");
  g.disabled = !CFG.googleClientId; m.disabled = !CFG.microsoftClientId;
  g.querySelector("small").textContent = !CFG.googleClientId ? "Pas encore configuré (voir le guide)" : last === "google" && hint ? "Continuer en tant que " + hint : "Gmail, Google Workspace";
  m.querySelector("small").textContent = !CFG.microsoftClientId ? "Pas encore configuré (voir le guide)" : "Hotmail, Outlook, Live, compte pro";
  document.getElementById("loginMsg").textContent = msg || "";
}
function hideLogin() {
  document.getElementById("login").hidden = true;
  document.getElementById("app").hidden = false;
  document.getElementById("fab").hidden = false; document.getElementById("askFab").hidden = false;
  document.querySelector("nav.tabs").hidden = false;
}
// Mode essai → compte Google / Microsoft : les données d'essai sont transférées dans le cloud.
const MIGRATE_KEY = "bourselle-migrate", DEMO_KEY = "bourselle-demo";
// Sauvegarde complète dans un fichier (budgets, opérations, abonnements, dettes…, sans les factures)
function backupJSON() {
  const m = clone(months);
  for (const d of Object.values(m)) for (const t of Object.values(d.items || {})) delete t.files;
  const anon = store && store.id === "local" && typeof anonSecret === "function" ? anonSecret(false) : "";
  return JSON.stringify({ app: "bourselle", version: 1, exportedAt: new Date().toISOString(), months: m, settings, subs, debts, recs, goals, groups, tontines, trips, accounts, patri, ...(anon ? { anon } : {}) }, null, 1);
}
function backupDownload() {
  // Android et ordinateur (Chrome, Edge) : on réécrit toujours le même fichier, choisi une seule fois
  if (bkFsOK()) { bkWriteSame(true).then(ok => { if (!ok) { saveFile(`bourselle-sauvegarde-${todayISO()}.json`, backupJSON()); bkMark(); } }); return; }
  saveFile(`bourselle-sauvegarde-${todayISO()}.json`, backupJSON()); bkMark();
}
const BK_WARN = "💾 Sauvegardé ✓ Garde ce fichier : si tu effaces l'appli ou les données du navigateur, recharge-le pour tout retrouver.";
// Sur ce téléphone, appli vide au démarrage : peut-être que les données ont été effacées. On propose de recharger la sauvegarde.
function restoreAsk(then) {
  let test = false; try { test = navigator.webdriver && localStorage.getItem("bourselle-test-restore") !== "1"; } catch (e) {}
  if (test) return then && then();
  const f = openForm(`<div class="f2"><h3>📂 Tu avais déjà utilisé Bourselle ici ?</h3>
    <p style="margin:0 0 8px">Si tu as effacé l'appli ou les données du navigateur, recharge ton fichier de sauvegarde (« bourselle-sauvegarde… ») pour tout retrouver : budget, opérations, tag et proches.</p>
    <label class="btn primary" for="rsFile" style="cursor:pointer;display:block;text-align:center">Recharger ma sauvegarde</label><input type="file" id="rsFile" accept=".json,application/json" hidden></div>`, () => true);
  f.querySelector("button[type=submit]").hidden = true; f.querySelector("#f2Cancel").textContent = "Non, je commence";
  let done = false; const go = () => { if (!done) { done = true; if (then) then(); } };
  f.querySelector("#f2Cancel").addEventListener("click", () => setTimeout(go, 250));
  f.querySelector("#rsFile").onchange = async e => {
    const file = e.target.files && e.target.files[0]; e.target.value = ""; if (!file) return;
    try { const d = JSON.parse(await file.text()); if (!d || (d.app !== "bourselle" && d.app !== "mon-budget")) throw 0; done = true; restoreData(d); closeForm(); }
    catch (err) { toast("Ce fichier n'est pas une sauvegarde de Bourselle."); }
  };
}
// Recharge une sauvegarde complète (appli vide) : tout, réglages et budgets compris, et l'identité du téléphone (tag)
function restoreData(d) {
  if (d.anon && /^[A-Za-z0-9_-]{32,64}$/.test(d.anon)) { try { localStorage.setItem("bourselle-anon", d.anon); } catch (e) {} }
  const { anon, exportedAt, ...rest } = d;
  applyData(rest); dirty = true; flush(); render();
  toast("📂 Sauvegarde rechargée ✓ Tout est revenu.", 5000);
  if (typeof socRefresh === "function") setTimeout(socRefresh, 800);
}
function bkMark() { try { localStorage.setItem("bourselle-backup-at", String(Date.now())); } catch (e) {} }
// --- Sauvegarde dans le même fichier (File System Access) : le « lien » vers le fichier est gardé dans IndexedDB ---
function bkFsOK() { return "showSaveFilePicker" in window && !navigator.webdriver && window.self === window.top; }
function bkDB(mode, fn) {
  return new Promise(res => { try { const r = indexedDB.open("bourselle-bk", 1); r.onupgradeneeded = () => r.result.createObjectStore("h");
    r.onsuccess = () => { try { const tx = r.result.transaction("h", mode), st = tx.objectStore("h"), q = fn(st); tx.oncomplete = () => res(q && q.result); tx.onerror = () => res(null); } catch (e) { res(null); } };
    r.onerror = () => res(null); } catch (e) { res(null); } });
}
function bkGet() { return bkDB("readonly", st => st.get("file")); }
function bkSet(h) { return bkDB("readwrite", st => h ? st.put(h, "file") : st.delete("file")); }
// ask : vient d'un toucher (on peut ouvrir le sélecteur ou demander l'autorisation). Sinon : écriture silencieuse si déjà autorisée.
async function bkWriteSame(ask, change) {
  try {
    let h = change ? null : await bkGet();
    if (h && (await h.queryPermission({ mode: "readwrite" })) !== "granted") {
      if (!ask) return false;
      if ((await h.requestPermission({ mode: "readwrite" })) !== "granted") h = null;
    }
    if (!h) {
      if (!ask) return false;
      h = await window.showSaveFilePicker({ suggestedName: "bourselle-sauvegarde.json", types: [{ description: "Sauvegarde Bourselle", accept: { "application/json": [".json"] } }] });
      await bkSet(h);
    }
    const w = await h.createWritable(); await w.write(backupJSON()); await w.close();
    bkMark(); if (ask) toast(`💾 Sauvegardé dans « ${h.name} »`);
    return true;
  } catch (e) {
    if (e && e.name === "AbortError") return true;   // sélecteur fermé : on ne télécharge rien
    return false;
  }
}
// Mode essai : si le fichier est déjà autorisé, on le met à jour tout seul après les modifications et en quittant l'appli
let bkT = null;
function bkAuto() { if (!store || store.id !== "local" || !bkFsOK()) return; clearTimeout(bkT); bkT = setTimeout(() => bkWriteSame(false), 8000); }
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden" && store && store.id === "local" && bkFsOK()) bkWriteSame(false); });
// Mode essai : bouton « Sauvegarder » toujours visible dans le bandeau du haut
document.addEventListener("click", e => {
  const sv = e.target.closest("[data-trsave]"), ac = e.target.closest("[data-tracc]");
  if (sv) { backupDownload(); toast(BK_WARN, 7000); if (tab === "home") render(); }
  else if (ac) { if (typeof pfGoto === "function") pfGoto("Mon compte"); else switchTab("reglages"); }
});
// Mode essai : les données ne sont que sur ce téléphone. Avant de quitter, on propose de les garder.
function leaveTrialAsk() {
  const has = allItems().length || Object.keys(groups || {}).length || Object.keys(debts || {}).length;
  if (!has) { signOut(); return; }
  const f = openForm(`<div class="f2"><h3>💾 Avant de partir</h3><p class="hint" style="margin:0 0 12px">Tes données ne sont que sur ce téléphone. Garde-les avant de te déconnecter :</p>
    <button type="button" class="btn primary" id="lvAcc" style="width:100%">Connecter un compte (Google ou Microsoft)<small style="display:block;font-weight:500;opacity:.85">tout est transféré dans ton cloud</small></button>
    <button type="button" class="btn" id="lvFile" style="width:100%;margin-top:8px">📄 Télécharger une sauvegarde (fichier)</button>
    <button type="button" class="linkbtn" id="lvGo" style="display:block;margin:14px auto 0;color:var(--bad)">Se déconnecter sans sauvegarder</button></div>`, () => true);
  f.querySelector("button[type=submit]").hidden = true; f.querySelector("#f2Cancel").textContent = "Rester";
  f.querySelector("#lvAcc").onclick = () => { closeForm(); setTimeout(() => { if (typeof pfGoto === "function") pfGoto("Mon compte"); else switchTab("reglages"); }, 220); };
  f.querySelector("#lvFile").onclick = () => { backupDownload(); toast(BK_WARN, 7000); const g = f.querySelector("#lvGo"); g.textContent = "Se déconnecter"; g.style.color = ""; };
  f.querySelector("#lvGo").onclick = () => { closeForm(); setTimeout(() => signOut(), 220); };
}
// Mode essai : un rappel par semaine pour sauvegarder (si quelque chose a été noté depuis)
function trialBackupHTML() {
  if (!store || store.id !== "local" || !allItems().length) return "";
  let at = 0, off = 0; try { at = Number(localStorage.getItem("bourselle-backup-at") || 0); off = Number(localStorage.getItem("bourselle-backup-off") || 0); } catch (e) {}
  const wk = 7 * 864e5; if (Date.now() - Math.max(at, off) < wk) return "";
  return `<div class="card tb-card"><b>💾 Sauvegarde tes données</b><small class="hint">Elles ne sont que sur ce téléphone. Si tu effaces l'appli ou les données du navigateur, recharge ce fichier pour tout retrouver. Ou connecte un compte pour ne rien perdre.</small>
    <div class="dm-cta"><button type="button" class="btn primary" id="tbFile">Télécharger</button><button type="button" class="btn" id="tbAcc">Connecter un compte</button><button type="button" class="linkbtn" id="tbLater">Plus tard</button></div></div>`;
}
function trialBackupBind(root) {
  const c = root.querySelector(".tb-card"); if (!c) return;
  c.querySelector("#tbFile").onclick = () => { backupDownload(); toast(BK_WARN, 7000); render(); };
  c.querySelector("#tbAcc").onclick = () => { if (typeof pfGoto === "function") pfGoto("Mon compte"); else switchTab("reglages"); };
  c.querySelector("#tbLater").onclick = () => { try { localStorage.setItem("bourselle-backup-off", String(Date.now())); } catch (e) {} render(); };
}
async function linkAccount(id) {
  if (dirty) { clearTimeout(saveTimer); await flush(); }
  localStorage.setItem(MIGRATE_KEY, "1");
  connect(id, id === "google" ? "choose" : true);   // Microsoft : la page part vers la connexion puis revient
}
function demoToMigrate() {
  if (!localStorage.getItem(MIGRATE_KEY)) return null;
  try { const d = JSON.parse(localStorage.getItem(DEMO_KEY) || "null"); return d && typeof d === "object" ? d : null; } catch (e) { return null; }
}
async function connect(id, interactive, existing, claim) {
  const msg = document.getElementById("loginMsg"), prev = store;
  msg.textContent = "Connexion…";
  try {
    const st = existing || makeStore(id);
    await st.signIn(interactive);
    store = st; assets = st.canFiles ? st : null;
    localStorage.setItem("mb-provider", id);
    // Un seul appareil à la fois : se connecter ici déconnecte les autres ; une reprise automatique vérifie qu'on est toujours l'appareil actif.
    // Plusieurs appareils peuvent être connectés en même temps : les enregistrements sont fusionnés (voir merge3).
    banner = id === "local" ? `<div class="banner trial-bn"><span>Sur ce téléphone : tes données restent ici. Connecte un compte pour les retrouver partout.</span><span class="trial-acts"><button type="button" class="btn primary" data-trsave="1">💾 Sauvegarder</button><button type="button" class="btn" data-tracc="1">Connecter un compte</button></span></div>` : "";
    setSync("", "Chargement…");
    const r = await st.load();
    version = r.version; setBase(r.data);
    const demo = id !== "local" ? demoToMigrate() : null;
    applyData(r.data);
    const pend = readPending();
    let recovered = false;
    if (pend && pend.savedAt && (!r.data || !r.data.savedAt || pend.savedAt > r.data.savedAt)) { applyData(pend); recovered = true; }
    else if (pend) dropPending();
    let moved = -1;
    if (demo) {
      moved = importData(demo);
      for (const k of ["importRules", "remindDays", "notif"]) if (demo.settings && demo.settings[k] != null && settings[k] == null) settings[k] = demo.settings[k];
      localStorage.setItem(DEMO_KEY + "-sauvegarde", localStorage.getItem(DEMO_KEY));
      localStorage.removeItem(DEMO_KEY); localStorage.removeItem(MIGRATE_KEY);
    }
    hideLogin(); applyRecurring(); render();
    if (typeof accDeleteFromUrl === "function" && sessionStorage.getItem("bourselle-del")) setTimeout(accDeleteFromUrl, 300);
    else if (id === "local" && !r.data && !recovered) setTimeout(() => restoreAsk(() => typeof obMaybe === "function" && obMaybe()), 300);
    else if (typeof obMaybe === "function") setTimeout(obMaybe, 300);
    if (typeof statHit === "function") setTimeout(() => statHit("actif"), 2000);
    setTimeout(updNotice, 600);
    if (id !== "local") setTimeout(() => driveFoldersInit(), 4000);
    if (moved >= 0) toast(moved ? `Tes données (${moved} élément${moved > 1 ? "s" : ""}) sont maintenant dans ton ${st.label}.` : `Connecté à ton ${st.label}.`);
    if (recovered) toast("Tes dernières saisies, pas encore enregistrées dans le Drive, ont été récupérées.");
    if ((!r.data || moved > 0 || recovered) && id !== "local") { dirty = true; flush(); }
    else setSync("ok", id === "local" ? "Sur cet appareil" : "Enregistré · " + st.label);
  } catch (e) {
    if (prev && prev.id === "local" && id !== "local") {   // échec depuis le mode essai : on y reste
      store = prev; assets = null; localStorage.setItem("mb-provider", "local");
      if (e.code !== "cancelled") toast((e.message || "Connexion impossible") + ". Tes données sont intactes.");
      return;
    }
    store = null;
    if (e.code === "cancelled") msg.textContent = "";
    else msg.textContent = (e.message || "Connexion impossible") + (e.code === "auth" || e.code === "script" ? "" : " Réessaie.");
  }
}
function signOut(revoke) {
  if (typeof sessEnd === "function") sessEnd();
  const s0 = store; store = null; assets = null;
  localStorage.removeItem("mb-provider");
  applyData(null); blobCache.clear(); version = null;
  if (s0) s0.signOut(revoke);   // se déconnecter garde l'autorisation du Drive sur cet appareil ; « Retirer l'accès » la supprime
  showLogin("Tu es déconnecté.");
}
document.getElementById("loginGoogle").onclick = () => connect("google", localStorage.getItem("mb-provider") === "google" ? true : "choose");
document.getElementById("loginMicrosoft").onclick = () => connect("microsoft", true);
document.getElementById("loginDemo").onclick = () => connect("local", true);

async function boot() {
  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
  const last = localStorage.getItem("mb-provider");
  // Retour de la page de connexion Microsoft, ou session Microsoft déjà ouverte : on reprend sans clic.
  if (CFG.microsoftClientId && (last === "microsoft" || /[#&?](code|error)=/.test(location.hash + location.search))) {
    try {
      const ms = makeStore("microsoft");
      const fromLogin = /[#&?]code=/.test(location.hash + location.search);   // retour de la page de connexion = nouvelle connexion
      if (await ms.resume()) { history.replaceState(null, "", location.pathname); localStorage.setItem("mb-provider", "microsoft"); showLogin(""); return connect("microsoft", false, ms, fromLogin); }
    } catch (e) {}
  }
  if (last === "local") return connect("local", true);
  // Session Google encore valable dans cet onglet (après un rechargement) : on reprend sans clic.
  if (last === "google" && CFG.googleClientId) {
    let ok = false; try { ok = !!JSON.parse(sessionStorage.getItem("bourselle-google-session") || "null"); } catch (e) {}
    if (ok) { showLogin(""); await connect("google", "resume"); if (store) return; }
  }
  showLogin("");   // Google demande un clic pour ouvrir sa fenêtre de connexion
}
// Démarrage une fois tous les scripts chargés (l'accueil vient de deals.js, chargé après ce fichier)
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
// Langue changée dans Réglages ou sur l'écran de connexion : on redessine sans recharger (la session reste ouverte).
window.addEventListener("bourselle-lang", () => { try { catLangSync(); if (typeof applyCurrency === "function") applyCurrency(); if (typeof store !== "undefined" && store) render(); } catch (e) {} });
