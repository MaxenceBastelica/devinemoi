"use strict";
const $ = (id) => document.getElementById(id);

// ---------- Dictionnaire ----------
let MOTS = [], INDEX = new Map(), SANS_ACCENT = new Map(), VEC = null, DIMS = 0, SECRETS = [];
const retirerAccents = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "");

async function charger() {
  const [txt, bin, sec] = await Promise.all([
    fetch("data/mots.txt").then((r) => r.text()),
    fetch("data/vecteurs.bin").then((r) => r.arrayBuffer()),
    fetch("data/secrets.txt").then((r) => r.text()),
  ]);
  MOTS = txt.split(/\r?\n/).filter(Boolean);
  MOTS.forEach((m, i) => {
    INDEX.set(m, i);
    const s = retirerAccents(m);
    if (!SANS_ACCENT.has(s)) SANS_ACCENT.set(s, i);
  });
  const brut = new Int8Array(bin);
  DIMS = brut.length / MOTS.length;
  VEC = new Float32Array(brut.length);
  for (let i = 0; i < MOTS.length; i++) {
    let n = 0;
    for (let d = 0; d < DIMS; d++) n += brut[i * DIMS + d] ** 2;
    n = Math.sqrt(n) || 1;
    for (let d = 0; d < DIMS; d++) VEC[i * DIMS + d] = brut[i * DIMS + d] / n;
  }
  SECRETS = sec.split(/\r?\n/).map((m) => INDEX.get(m)).filter((i) => i !== undefined);
  NB = MOTS.length;
}

// Mots rares : chargés en arrière-plan, reconnus et notés, mais classés par rapport aux mots courants.
// Ils sont gardés en int8 (+ une norme par mot) pour ne pas occuper des centaines de Mo en mémoire.
let NB = 0, RARES = null, raresCharges = false, raresPret = Promise.resolve();
function chargerRares() {
  raresPret = Promise.all([
    fetch("data/mots_rares.txt").then((r) => (r.ok ? r.text() : "")),
    fetch("data/vecteurs_rares.bin").then((r) => (r.ok ? r.arrayBuffer() : new ArrayBuffer(0))),
  ])
    .then(([txt, bin]) => {
      const mots = txt.split(/\r?\n/).filter(Boolean);
      const brut = new Int8Array(bin);
      if (!mots.length || brut.length !== mots.length * DIMS) return;
      const normes = new Float32Array(mots.length);
      for (let i = 0; i < mots.length; i++) {
        let n = 0;
        for (let d = 0; d < DIMS; d++) n += brut[i * DIMS + d] ** 2;
        normes[i] = Math.sqrt(n) || 1;
      }
      mots.forEach((m, i) => {
        const idx = NB + i;
        MOTS.push(m);
        if (!INDEX.has(m)) INDEX.set(m, idx);
        const s = retirerAccents(m);
        if (!SANS_ACCENT.has(s)) SANS_ACCENT.set(s, idx);
      });
      RARES = { brut, normes };
    })
    .catch(() => {})
    .finally(() => (raresCharges = true));
  return raresPret;
}

function simRang(idx) {
  if (idx < NB) return { sim: partie.sims[idx], rang: partie.rangs[idx] };
  const j = idx - NB, b = j * DIMS, o = partie.secret * DIMS;
  let s = 0;
  for (let d = 0; d < DIMS; d++) s += RARES.brut[b + d] * VEC[o + d];
  s /= RARES.normes[j];
  // rang = nombre de mots courants plus proches que lui (recherche dichotomique, tri décroissant)
  let lo = 0, hi = partie.triees.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (partie.triees[m] > s) lo = m + 1;
    else hi = m;
  }
  return { sim: s, rang: Math.max(lo, 1) };
}

function trouverMot(saisie) {
  const m = saisie.trim().toLowerCase().replace(/[’']/g, "");
  if (INDEX.has(m)) return INDEX.get(m);
  return SANS_ACCENT.get(retirerAccents(m));
}

// ---------- Partie ----------
let partie = null; // { secret, sims, rangs, essais: Map, dernier, fini, abandon }

function demarrer(secret) {
  const sims = new Float32Array(NB);
  const o = secret * DIMS;
  for (let i = 0; i < NB; i++) {
    let s = 0;
    const b = i * DIMS;
    for (let d = 0; d < DIMS; d++) s += VEC[b + d] * VEC[o + d];
    sims[i] = s;
  }
  const ordre = Array.from(sims.keys()).sort((a, b) => sims[b] - sims[a]);
  const rangs = new Int32Array(NB);
  ordre.forEach((idx, r) => (rangs[idx] = r)); // 0 = le secret
  const triees = Float32Array.from(ordre, (i) => sims[i]);
  partie = { secret, sims, rangs, ordre, triees, essais: new Map(), dernier: null, fini: false, abandon: false };
  $("victoire").hidden = true;
  $("message").textContent = "";
  afficher();
  $("saisie").focus();
}

function secretAuHasard() {
  return SECRETS[Math.floor(Math.random() * SECRETS.length)];
}

function ajouterEssai(idx, joueur) {
  if (!partie) return;
  if (idx >= NB && !RARES) {
    // Mot rare reçu d'un autre joueur avant la fin de notre chargement : on attend.
    const p = partie;
    if (!raresCharges) raresPret.then(() => RARES && partie === p && ajouterEssai(idx, joueur));
    return;
  }
  const mot = MOTS[idx];
  if (partie.essais.has(mot)) {
    partie.dernier = mot;
    afficher();
    return;
  }
  partie.essais.set(mot, { mot, idx, ...simRang(idx), joueur, n: partie.essais.size + 1 });
  partie.dernier = mot;
  if (idx === partie.secret && !partie.fini) {
    partie.fini = true;
    montrerFin(joueur);
  }
  afficher();
}

function emoji(rang, sim) {
  if (rang === 0) return "🥳";
  if (rang <= 10) return "😱";
  if (rang <= 100) return "🔥";
  if (rang <= 1000) return "🥵";
  if (sim > 0.15) return "😎";
  if (sim > 0) return "🥶";
  return "🧊";
}

function ligne(e) {
  const tr = document.createElement("tr");
  if (e.rang === 0) tr.className = "trouve";
  const prog = e.rang <= 1000 ? 1000 - e.rang : null;
  tr.innerHTML = `<td>${e.n}</td><td class="mot"></td><td>${(e.sim * 100).toFixed(2)}</td><td>${emoji(e.rang, e.sim)}</td>
    <td>${prog !== null ? `<div class="jauge"><div style="width:${prog / 10}%"></div><span>${prog}‰</span></div>` : ""}</td>
    <td class="col-joueur"></td>`;
  tr.querySelector(".mot").textContent = e.mot;
  tr.querySelector(".col-joueur").textContent = e.joueur || "";
  return tr;
}

function afficher() {
  const n = partie ? partie.essais.size : 0;
  $("nb-essais").textContent = `${n} essai${n > 1 ? "s" : ""}`;
  $("dernier").replaceChildren();
  $("essais").replaceChildren();
  if (!partie) return;
  if (partie.dernier) $("dernier").append(ligne(partie.essais.get(partie.dernier)));
  [...partie.essais.values()].sort((a, b) => b.sim - a.sim).forEach((e) => $("essais").append(ligne(e)));
}

function montrerFin(joueur, abandon = false) {
  const proches = partie.ordre.slice(1, 11).map((i) => MOTS[i]).join(", ");
  const v = $("victoire");
  v.hidden = false;
  v.innerHTML = `<h2></h2><p></p><p class="petit">Mots les plus proches : <span></span></p>
    <button onclick="nouvellePartie()">Rejouer</button>`;
  v.querySelector("h2").textContent = abandon
    ? `Le mot était « ${MOTS[partie.secret]} »`
    : `🎉 Trouvé : « ${MOTS[partie.secret]} » !`;
  v.querySelector("p").textContent = abandon
    ? `Après ${partie.essais.size} essais.`
    : `${joueur ? joueur + " l'a trouvé" : "Trouvé"} en ${partie.essais.size} essai${partie.essais.size > 1 ? "s" : ""}.`;
  v.querySelector("span").textContent = proches;
}

// ---------- Multijoueur (Firebase) ----------
let db = null, salonRef = null, salonCode = null, partieSalon = -1;
const pseudo = () => $("pseudo").value.trim() || "Anonyme";

function initFirebase() {
  if (!window.FIREBASE_CONFIG || !window.firebase) return false;
  if (!db) {
    firebase.initializeApp(window.FIREBASE_CONFIG);
    db = firebase.database();
  }
  return true;
}

function codeAleatoire() {
  const c = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from({ length: 5 }, () => c[Math.floor(Math.random() * c.length)]).join("");
}

async function creerSalon() {
  if (!initFirebase()) return ($("msg-salon").textContent = "Firebase n'est pas encore configuré (firebase-config.js).");
  const code = codeAleatoire();
  await db.ref("salons/" + code).set({ secret: secretAuHasard(), partie: 1, cree: Date.now() });
  rejoindreSalon(code);
}

async function rejoindreSalon(code) {
  if (!initFirebase()) return ($("msg-salon").textContent = "Firebase n'est pas encore configuré (firebase-config.js).");
  code = code.trim().toUpperCase();
  const snap = await db.ref("salons/" + code).get();
  if (!snap.exists()) return ($("msg-salon").textContent = "Salon introuvable.");
  localStorage.setItem("pseudo", pseudo());
  quitterSalon(false);
  salonCode = code;
  salonRef = db.ref("salons/" + code);
  history.replaceState(null, "", "?salon=" + code);
  partieSalon = snap.val().partie;
  demarrer(snap.val().secret);

  const moi = salonRef.child("joueurs").push(pseudo());
  moi.onDisconnect().remove();
  salonRef._moi = moi;

  salonRef.child("joueurs").on("value", (s) => {
    $("joueurs").textContent = "👥 " + Object.values(s.val() || {}).join(", ");
  });
  salonRef.on("value", (s) => {
    const d = s.val();
    if (!d) return;
    if (d.partie !== partieSalon) {
      partieSalon = d.partie;
      demarrer(d.secret);
    }
    if (d.abandon && !partie.fini) {
      partie.fini = true;
      montrerFin(null, true);
    }
  });
  salonRef.child("essais").on("child_added", (s) => {
    const e = s.val();
    if (e.partie === partieSalon) ajouterEssai(e.idx, e.joueur);
  });

  document.body.classList.add("multi");
  $("mode").textContent = "Multijoueur";
  $("panneau-salon").hidden = true;
  $("bandeau-salon").hidden = false;
  $("code-affiche").textContent = code;
}

function quitterSalon(retourSolo = true) {
  if (salonRef) {
    salonRef.off();
    salonRef.child("essais").off();
    salonRef.child("joueurs").off();
    salonRef._moi?.remove();
  }
  salonRef = null;
  salonCode = null;
  partieSalon = -1;
  if (retourSolo) {
    document.body.classList.remove("multi");
    $("mode").textContent = "Solo";
    $("bandeau-salon").hidden = true;
    history.replaceState(null, "", location.pathname);
    demarrer(secretAuHasard());
  }
}

// ---------- Actions ----------
function nouvellePartie() {
  if (salonRef) {
    salonRef.update({ secret: secretAuHasard(), partie: partieSalon + 1, abandon: null });
    salonRef.child("essais").remove();
  } else {
    demarrer(secretAuHasard());
  }
}
window.nouvellePartie = nouvellePartie;

$("form-essai").addEventListener("submit", (ev) => {
  ev.preventDefault();
  const saisie = $("saisie").value;
  if (!saisie.trim() || !partie) return;
  const idx = trouverMot(saisie);
  $("saisie").value = "";
  if (idx === undefined) {
    $("message").textContent = raresCharges
      ? `Je ne connais pas « ${saisie.trim()} ».`
      : `Je ne connais pas encore « ${saisie.trim()} » : le dictionnaire complet finit de charger, réessaie dans un instant.`;
    return;
  }
  $("message").textContent = "";
  if (salonRef) {
    salonRef.child("essais").push({ idx, joueur: pseudo(), partie: partieSalon, t: Date.now() });
  } else {
    ajouterEssai(idx);
  }
});

$("btn-nouvelle").onclick = nouvellePartie;
$("btn-abandon").onclick = () => {
  if (!partie || partie.fini) return;
  if (!confirm("Abandonner et révéler le mot ?")) return;
  if (salonRef) salonRef.update({ abandon: true });
  else { partie.fini = true; montrerFin(null, true); }
};
if (!window.FIREBASE_CONFIG) $("btn-salon").hidden = true; // solo uniquement tant que Firebase n'est pas configuré
$("btn-salon").onclick = () => ($("panneau-salon").hidden = !$("panneau-salon").hidden);
$("btn-creer").onclick = creerSalon;
$("btn-rejoindre").onclick = () => rejoindreSalon($("code-salon").value);
$("btn-quitter").onclick = () => quitterSalon(true);
$("btn-copier").onclick = () => {
  navigator.clipboard.writeText(location.href);
  $("btn-copier").textContent = "Lien copié ✓";
  setTimeout(() => ($("btn-copier").textContent = "Copier le lien"), 1500);
};
$("pseudo").value = localStorage.getItem("pseudo") || "";

// ---------- Démarrage ----------
charger().then(() => {
  $("saisie").disabled = false;
  $("btn-envoyer").disabled = false;
  $("saisie").placeholder = "Propose un mot…";
  const code = new URLSearchParams(location.search).get("salon");
  if (code) {
    $("panneau-salon").hidden = false;
    $("code-salon").value = code;
    if ($("pseudo").value) rejoindreSalon(code);
    else $("msg-salon").textContent = "Choisis un pseudo puis clique sur Rejoindre.";
  } else {
    demarrer(secretAuHasard());
  }
  chargerRares();
});
