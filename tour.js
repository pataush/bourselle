/* Bourselle — la visite guidée du premier lancement : 5 écrans à faire défiler, avant de se connecter.
 * Budget · Proches et cagnottes · Bons plans entre proches · Achats sans les taper · Données chez toi.
 * « Passer » à tout moment ; on la revoit depuis Paramètres › À propos. Ensuite, les « Premiers pas » (accueil) font
 * découvrir les gestes de base et débloquent le badge « Bien parti ». */
const TOUR = [
  { ic: "💰", art: ["🧾", "📊", "✅"], bg: "linear-gradient(150deg,#1f6b4b,#2f8f66)", t: "Ton budget, sans prise de tête",
    d: "Fixe ton budget, puis note une dépense en deux secondes. Bourselle te dit ce qu'il te reste à dépenser ce mois-ci, et te prévient avant que ça déborde." },
  { ic: "👥", art: ["🍕", "🤝", "💸"], bg: "linear-gradient(150deg,#24557d,#3b78a8)", t: "Tes proches et tes cagnottes",
    d: "Partagez les frais d'une sortie ou d'un voyage, faites-vous rembourser en un geste, et lancez une cagnotte ensemble. L'argent va de banque à banque." },
  { ic: "🎁", art: ["🏷️", "👫", "🧾"], bg: "linear-gradient(150deg,#e8553d,#ff9a5a)", t: "Les bons plans, c'est meilleur entre proches",
    d: "Trouve un bon plan près de chez toi, invite tes proches : plus vous êtes nombreux, moins c'est cher. Et la note se partage toute seule après." },
  { ic: "⚡", art: ["📲", "↗️", "📷"], bg: "linear-gradient(150deg,#6a4bc4,#8f6ee0)", t: "Tes achats, sans les taper",
    d: "Un paiement Apple Pay, une commande en ligne partagée vers Bourselle, ou la photo d'un ticket : la dépense se remplit toute seule." },
  { ic: "🔒", art: ["☁️", "📱", "🛡️"], bg: "linear-gradient(150deg,#16324a,#2b5375)", t: "Tes données restent chez toi",
    d: "Ton budget est rangé dans ton Google Drive, ton OneDrive ou ton téléphone, et nulle part ailleurs. Pas de pub, pas de revente." },
];
function tourSeen() { try { return !!localStorage.getItem("bourselle-tour"); } catch (e) { return true; } }
function tourOpen(again) {
  let el = document.getElementById("tourRoot");
  if (!el) { el = document.createElement("div"); el.id = "tourRoot"; el.className = "tour"; el.setAttribute("role", "dialog"); el.setAttribute("aria-label", "Visite guidée"); document.body.appendChild(el); }
  let i = 0;
  const close = () => { try { localStorage.setItem("bourselle-tour", "1"); } catch (e) {} el.classList.remove("on"); setTimeout(() => { el.hidden = true; el.innerHTML = ""; }, 250); };
  const draw = () => {
    const s = TOUR[i], last = i === TOUR.length - 1;
    el.innerHTML = `<div class="tour-card">
      <div class="tour-top"><span class="tour-n">${i + 1} / ${TOUR.length}</span><button type="button" class="tour-skip" id="tourSkip">${last ? "" : "Passer"}</button></div>
      <div class="tour-art" style="background:${s.bg}"><span class="tour-ic">${s.ic}</span>${s.art.map((a, k) => `<span class="tour-f f${k}">${a}</span>`).join("")}</div>
      <h2>${esc(s.t)}</h2><p>${esc(s.d)}</p>
      <div class="tour-dots">${TOUR.map((_, k) => `<button type="button" class="${k === i ? "on" : ""}" data-td="${k}" aria-label="Écran ${k + 1}"></button>`).join("")}</div>
      <div class="tour-acts">${i ? `<button type="button" class="btn" id="tourPrev">‹</button>` : ""}<button type="button" class="btn primary" id="tourNext">${last ? (again ? "J'ai compris" : "C'est parti !") : "Suivant"}</button></div></div>`;
    el.querySelector("#tourSkip").onclick = close;
    el.querySelector("#tourNext").onclick = () => { if (last) return close(); i++; draw(); };
    const pv = el.querySelector("#tourPrev"); if (pv) pv.onclick = () => { i--; draw(); };
    el.querySelectorAll("[data-td]").forEach(b => b.onclick = () => { i = +b.dataset.td; draw(); });
  };
  // Glisser pour passer d'un écran à l'autre
  let x0 = null;
  el.ontouchstart = e => { x0 = e.touches[0].clientX; };
  el.ontouchend = e => { if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) < 50) return; if (dx < 0 && i < TOUR.length - 1) { i++; draw(); } else if (dx > 0 && i > 0) { i--; draw(); } };
  el.hidden = false; draw(); requestAnimationFrame(() => el.classList.add("on"));
}
// Au tout premier lancement (avant la connexion)
{
  let test = false; try { test = navigator.webdriver && localStorage.getItem("bourselle-test-tour") !== "1"; } catch (e) {}
  if (!test && !tourSeen()) {
    const go = () => { const l = document.getElementById("login"); if (l && !l.hidden) tourOpen(); else if (!document.getElementById("app") || document.getElementById("app").hidden) setTimeout(go, 400); else { try { localStorage.setItem("bourselle-tour", "1"); } catch (e) {} } };
    setTimeout(go, 300);
  }
}
