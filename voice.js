/* Bourselle — notes vocales dans les discussions (à deux et à plusieurs).
 * 🎤 à côté de « Envoyer » : on touche pour enregistrer, 2 minutes au plus, puis on envoie ou on annule.
 * Le son est gardé 24 h sur le serveur puis effacé tout seul ; la bulle indique alors « Note vocale effacée ». */
const VN = { max: 120, a: null, cur: "", url: {}, busy: {}, rec: null };
const vnOK = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && typeof MediaRecorder !== "undefined");
const vnClock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
function vnLeft(exp) {
  const h = Math.ceil((exp - Date.now()) / 3.6e6);
  return h <= 1 ? "s'efface dans moins d'1 h" : `s'efface dans ${h} h`;
}
function vnMsgHTML(m, whoTag) {
  const wrap = inner => `<div class="dm-m ${m.mine ? "me" : ""}" data-from="${esc(m.from || "")}">${whoTag}${inner}</div>`;
  if (m.gone || !m.voice || !m.voice.id) return wrap(`<div class="dm-b del">🎤 Note vocale effacée (24 h)</div><small class="dm-t">${esc(dmTime(m.at))}</small>`);
  const id = m.voice.id, on = VN.cur === id && VN.a && !VN.a.paused;
  return wrap(`<div class="dm-b dm-vn" data-vn="${esc(id)}" data-dur="${+m.voice.dur || 0}"><button type="button" class="vn-play" aria-label="${on ? "Pause" : "Écouter"}">${on ? "⏸" : "▶"}</button><span class="vn-bar"><i></i></span><small class="vn-t">${vnClock(+m.voice.dur || 0)}</small></div><small class="dm-t">${esc(dmTime(m.at))} · ${esc(vnLeft(m.exp))}</small>`);
}
// Les sons sont chargés dès l'affichage, pour que la lecture démarre au premier toucher (l'iPhone l'exige)
async function vnLoad(id) {
  if (VN.url[id] || VN.busy[id]) return VN.busy[id];
  VN.busy[id] = (async () => {
    const j = await socApi("/vn/" + id), bin = atob(j.data), u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    VN.url[id] = URL.createObjectURL(new Blob([u], { type: j.mime || "audio/mp4" }));
  })().catch(e => { delete VN.busy[id]; throw e; });
  return VN.busy[id];
}
function vnPaint() {
  document.querySelectorAll(".dm-vn[data-vn]").forEach(el => {
    const id = el.dataset.vn, on = VN.cur === id && VN.a && !VN.a.paused, b = el.querySelector(".vn-play");
    if (b) { b.textContent = on ? "⏸" : "▶"; b.setAttribute("aria-label", on ? "Pause" : "Écouter"); }
    const playing = VN.cur === id && VN.a, d = playing && isFinite(VN.a.duration) && VN.a.duration > 0 ? VN.a.duration : +el.dataset.dur || 0;
    const t = playing ? VN.a.currentTime : 0;
    el.querySelector(".vn-bar i").style.width = (d && playing ? Math.min(100, t / d * 100) : 0) + "%";
    el.querySelector(".vn-t").textContent = vnClock(playing && t > 0 ? t : d);
  });
}
function vnPlay(id) {
  if (!VN.a) { VN.a = new Audio(); VN.a.preload = "auto"; ["timeupdate", "play", "pause", "ended"].forEach(ev => VN.a.addEventListener(ev, vnPaint)); VN.a.addEventListener("ended", () => { VN.cur = ""; vnPaint(); }); VN.a.addEventListener("error", () => { if (VN.cur) toast("Ce téléphone n'arrive pas à lire cette note vocale"); VN.cur = ""; vnPaint(); }); }
  if (VN.cur === id) { VN.a.paused ? VN.a.play().catch(() => {}) : VN.a.pause(); return; }
  const go = () => { VN.cur = id; VN.a.src = VN.url[id]; VN.a.play().catch(() => toast("Touche encore ▶ pour écouter")); vnPaint(); };
  if (VN.url[id]) return go();
  toast("Chargement…");
  vnLoad(id).then(go, e => toast(e.status === 404 ? "Cette note vocale a été effacée (24 h)" : e.message));
}
function vnBind(box) {
  box.querySelectorAll(".dm-vn[data-vn]").forEach(el => {
    const id = el.dataset.vn;
    el.querySelector(".vn-play").onclick = () => vnPlay(id);
    vnLoad(id).catch(() => {});
  });
  vnPaint();
}
// ---------- Enregistrer ----------
function vnRelease() { clearTimeout(VN.idle); clearInterval(VN.watch); if (VN.stream) VN.stream.getTracks().forEach(t => t.stop()); VN.stream = null; }
function vnKeep() {
  clearTimeout(VN.idle); VN.idle = setTimeout(vnRelease, 120000);
  clearInterval(VN.watch); VN.watch = setInterval(() => { if (!document.querySelector("#sheet2Root.open .dm-sheet") || document.hidden) vnRelease(); }, 1500);
}
document.addEventListener("visibilitychange", () => { if (document.hidden && VN.stream && !VN.rec) vnRelease(); });
function vnMicInit(f, post, ctx) {
  const mic = f.querySelector("#dmMic"); if (!mic) return;
  if (!vnOK()) { mic.hidden = true; return; }
  mic.onclick = () => vnRecord(f, post, ctx);
}
async function vnRecord(f, post, ctx) {
  const sheet = f.querySelector(".dm-sheet"), inp = sheet && sheet.querySelector(".dm-in"); if (!inp || sheet.querySelector(".vn-rec")) return;
  // Le micro accordé reste ouvert tant que la discussion est ouverte (2 min au plus sans note) : pas de nouvelle demande à chaque note
  clearTimeout(VN.idle);
  let stream = VN.stream && VN.stream.getAudioTracks().some(t => t.readyState === "live") ? VN.stream : null;
  if (!stream) {
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
    catch (e) { toast(e && e.name === "NotAllowedError" ? "Autorise le micro pour Bourselle dans les réglages du téléphone" : "Micro indisponible sur cet appareil"); return; }
    VN.stream = stream;
  }
  const type = ["audio/mp4", "audio/mp4;codecs=mp4a.40.2", "audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"].find(t => { try { return MediaRecorder.isTypeSupported(t); } catch (e) { return false; } }) || "";
  let rec; try { rec = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 32000 }); } catch (e) { rec = new MediaRecorder(stream); }
  const parts = [], t0 = Date.now(); let tick, sendIt = false, done = false;
  const bar = document.createElement("div"); bar.className = "vn-rec";
  bar.innerHTML = `<button type="button" class="btn vn-x" aria-label="Annuler">✕</button><span class="vn-dot"></span><b class="vn-c">0:00</b><small class="hint">/ 2:00 · s'efface 24 h après l'envoi</small><button type="button" class="btn primary vn-go" aria-label="Envoyer la note vocale">➤</button>`;
  inp.hidden = true; inp.before(bar);
  const sec = () => Math.min(VN.max, (Date.now() - t0) / 1000);
  const finish = () => { if (done) return; done = true; clearInterval(tick); try { if (rec.state !== "inactive") rec.stop(); } catch (e) {} vnKeep(); };
  const close = () => { bar.remove(); inp.hidden = false; VN.rec = null; };
  rec.ondataavailable = e => { if (e.data && e.data.size) parts.push(e.data); };
  rec.onstop = async () => {
    if (!sendIt) return close();
    const dur = Math.max(1, Math.round(sec())), blob = new Blob(parts, { type: (rec.mimeType || type || "audio/mp4") });
    if (blob.size < 200) { toast("Rien n'a été enregistré"); return close(); }
    bar.querySelector(".vn-c").textContent = "Envoi…"; bar.querySelectorAll("button").forEach(b => b.disabled = true);
    try {
      const data = await new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1] || ""); r.onerror = ko; r.readAsDataURL(blob); });
      const replyTo = ctx && ctx.replyTo || undefined;   // réponse à un message : le rappel suit aussi la note vocale
      await post({ voice: { data, mime: blob.type, dur }, replyTo }); if (ctx && typeof chatReplyStop === "function") chatReplyStop(f, ctx); close(); const b = f.querySelector("#dmBox"); if (b) b.scrollTop = b.scrollHeight;
    } catch (e) { toast(e.message || "Envoi impossible"); close(); }
  };
  bar.querySelector(".vn-x").onclick = () => { sendIt = false; finish(); };
  bar.querySelector(".vn-go").onclick = () => { if (sec() < 1) { toast("Parle un peu plus longtemps 🙂"); return; } sendIt = true; finish(); };
  tick = setInterval(() => {
    if (!document.body.contains(bar)) { sendIt = false; finish(); return; }   // conversation fermée : on abandonne
    const s = sec(); bar.querySelector(".vn-c").textContent = vnClock(s);
    if (s >= VN.max) { clearInterval(tick); try { rec.pause(); } catch (e) {} bar.querySelector(".vn-dot").classList.add("off"); bar.querySelector(".hint").textContent = "2 minutes au maximum · envoie ou annule"; }
  }, 250);
  VN.rec = { finish };
  rec.start(1000);
}
