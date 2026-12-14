(function () {
  "use strict";
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const MOIS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
  const MOIS_LONG = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
  const JOURS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
  const STORE = "andalousie_cle";

  /* ---------- clé de la feuille de données ---------- */
  const params = new URLSearchParams(location.search);
  let KEY = params.get("k");
  try { if (KEY) localStorage.setItem(STORE, KEY); else KEY = localStorage.getItem(STORE); } catch (e) { /* stockage indisponible */ }
  if (!KEY || !/^[\w-]{20,}$/.test(KEY)) { $("#gate").hidden = false; return; }
  $("#app").hidden = false;

  /* ---------- lecture Google Sheets (JSONP gviz) ---------- */
  let n = 0;
  function sheet(name) {
    return new Promise((resolve, reject) => {
      const cb = "__andalousie" + (++n) + "_" + Date.now();
      const s = document.createElement("script");
      const timer = setTimeout(() => { done(); reject(new Error("délai dépassé")); }, 20000);
      function done() { clearTimeout(timer); try { delete window[cb]; } catch (e) { window[cb] = undefined; } s.remove(); }
      window[cb] = r => {
        done();
        if (!r || r.status === "error") return reject(new Error((r && r.errors && r.errors[0] && r.errors[0].detailed_message) || "erreur de lecture"));
        const t = r.table, labels = t.cols.map(c => (c.label || "").trim());
        resolve(t.rows.map(row => {
          const o = {};
          labels.forEach((l, i) => { const c = row.c[i]; o[l] = c == null ? "" : (c.f != null ? String(c.f) : (c.v == null ? "" : String(c.v))); });
          return o;
        }).filter(o => Object.values(o).some(v => String(v).trim() !== "")));
      };
      s.onerror = () => { done(); reject(new Error("réseau")); };
      s.src = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(KEY)}/gviz/tq?tqx=out:json;responseHandler:${cb}&headers=1&sheet=${encodeURIComponent(name)}&_=${Date.now()}`;
      document.head.appendChild(s);
    });
  }
  const opt = name => sheet(name).catch(() => []);

  /* ---------- utilitaires ---------- */
  function parseD(s) {
    if (!s) return null; s = String(s).trim();
    let m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{1,2}):(\d{2}))?/);
    if (m) return new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0));
    m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/);
    if (m) return new Date(+m[3], +m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0));
    return null;
  }
  const fDay = d => d ? `${d.getDate()} ${MOIS[d.getMonth()]}` : "";
  const fTime = d => d ? `${String(d.getHours()).padStart(2, "0")}h${String(d.getMinutes()).padStart(2, "0")}` : "";
  const hasTime = s => /\d{1,2}:\d{2}/.test(String(s || ""));
  function fDayLong(d) {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const x = new Date(d); x.setHours(0, 0, 0, 0);
    const diff = Math.round((today - x) / 864e5);
    if (diff === 0) return "Aujourd'hui"; if (diff === 1) return "Hier";
    const j = JOURS[d.getDay()]; return `${j[0].toUpperCase() + j.slice(1)} ${fDay(d)}`;
  }
  const norm = s => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
  const badge = (code, txt) => `<span class="badge b-${esc(code)}" title="${esc(txt)}">${esc(String(txt || "").replace(/\s*\(.*\)\s*$/, ""))}</span>`;
  const isUrl = u => /^https:\/\//.test(String(u || ""));
  function toast(t) { const el = $("#toast"); el.textContent = t; el.classList.add("on"); setTimeout(() => el.classList.remove("on"), 2200); }

  const STATUS = {
    "choisi": "valide", "reserve": "valide", "devis recu": "devis", "relance": "relance", "en attente": "attente",
    "a contacter": "a_contacter", "decline": "refus", "ecarte": "refus", "contacte": "contacte", "repere": "identifie",
    "recommande": "recommande", "a reserver": "a_lancer", "a planifier": "a_lancer", "apres le logement": "bloque", "si maroc": "reserve"
  };
  const isPast = t => /^(annule|decline|ecarte|abandonne)/.test(norm(t));
  const code = t => isPast(t) ? "refus" : (STATUS[norm(t)] || "attente");
  const isActivite = c => /^(sorties?|activites?)$/.test(norm(c));
  const SRC = { whatsapp: ["W", "WhatsApp"], mail: ["@", "Mail"], drive: ["D", "Drive"], autre: ["•", ""] };
  const PLAN_COLS = [{ k: "À lancer", c: "#B9AC9E" }, { k: "En attente logement", c: "#D98A6A" }, { k: "En cours", c: "#D9A440" }, { k: "Validé", c: "#5E7A3A" }];

  /* ---------- chargement ---------- */
  let D = null, filters = { src: "tout", pays: "tous", cat: "toutes", statut: "En cours" };
  async function load(quiet) {
    if (!quiet) $("#loading").style.display = "";
    try {
      const [infos, fil, dec, todo, heb, pre, plan, part, pts, vols, choix, votes, fiches, prog] = await Promise.all([
        opt("Infos"), opt("Fil"), opt("Décisions"), opt("À faire"), opt("Hébergements"), opt("Prestataires"),
        opt("Plan (fichier de Noé)"), opt("Participants (fichier de Noé)"), opt("Point du jour"), opt("Trajets"), opt("Choix"), opt("Votes"), opt("Fiches"), opt("Programme")
      ]);
      if (!infos.length && !fil.length && !heb.length) throw new Error("vide");
      const I = {}; const liens = [];
      infos.forEach(r => { const k = (r["Clé"] || "").trim(), v = (r["Valeur"] || "").trim(); if (!k) return; if (/^lien/i.test(k)) { if (isUrl(v)) liens.push({ nom: r["Explication"] || k.replace(/^lien\s*:?\s*/i, ""), url: v }); } else I[k] = v; });
      const fm = {}; fiches.forEach(r => { const c = String(r["Code"] || "").trim(); if (c && !fm[c]) fm[c] = r; });
      const ci = {}; let cr = "", cn = "";
      choix.forEach(r => { const n = String(r["Choix"] || "").trim(); if (n !== cn) { cn = n; cr = ""; } cr = String(r["Créneau"] || "").trim() || cr; const c = String(r["Code"] || "").trim(); if (c && (!ci[c] || ci[c].free) ) ci[c] = { nom: r["Nom"], bref: r["En bref"], trajet: r["Trajet"], duree: r["Durée"], cout: r["Coût"], cr, free: /sans limite|facultatif|libre/.test(norm(r["Vote"])) }; });
      D = { I, liens, fil, dec, todo, heb, pre, plan, part, pts, vols, choix, votes, fm, ci, prog };
      $("#error").innerHTML = "";
      render();
      if (ficheWant) openFiche(ficheWant);
    } catch (e) {
      if (!D) $("#error").innerHTML = `<div class="err">Impossible de charger les données pour le moment. Vérifiez votre connexion puis touchez « Actualiser ».</div>`;
    } finally { $("#loading").style.display = "none"; }
  }

  /* ---------- choix du programme et votes (onglets « Choix » et « Votes ») ---------- */
  const QUI = "andalousie_qui", PEND = "andalousie_votes_attente";
  let qui = ""; try { qui = localStorage.getItem(QUI) || ""; } catch (e) { /* stockage indisponible */ }
  let pending = []; try { pending = JSON.parse(localStorage.getItem(PEND) || "[]"); } catch (e) { pending = []; }
  const savePending = () => { try { localStorage.setItem(PEND, JSON.stringify(pending.slice(-50))); } catch (e) { /* rien */ } };
  const same = (a, b) => norm(a.qui) === norm(b.qui) && a.type === b.type && String(a.choix) === String(b.choix) && (a.options || "") === (b.options || "") && (a.texte || "") === (b.texte || "");
  const ini = n => String(n || "?").trim().charAt(0).toUpperCase();
  let CANON = {};
  let VOTE_INTRO = "";

  function voteState() {
    const rows = (D.votes || []).map(r => ({ le: r["Date"], qui: String(r["Qui"] || "").trim(), type: norm(r["Type"]) === "avis" ? "avis" : "vote", choix: String(r["Choix"] || "").trim(), options: String(r["Options"] || "").trim(), texte: String(r["Texte"] || "").trim() })).filter(r => r.qui && r.choix);
    pending = pending.filter(p => !rows.some(r => same(r, p)) && Date.now() - p.t < 864e5); savePending();
    const all = rows.concat(pending.map(p => ({ ...p, attente: true })));
    const last = {}; all.filter(r => r.type === "vote").forEach(r => { last[norm(r.qui) + "|" + r.choix] = r; });
    const votes = Object.values(last).map(r => ({ ...r, opts: r.options.split(/[,;\s]+/).filter(Boolean) })).filter(r => r.opts.length);
    const avis = all.filter(r => r.type === "avis" && r.texte);
    return { votes, avis };
  }

  function drawChoix() {
    if (!VOTE_INTRO) VOTE_INTRO = $("#vote-intro").textContent;
    const rows = D.choix || [];
    const R = rows.map(r => ({ n: String(r["Choix"] || "").trim(), cr: r["Créneau"], q: r["Question"], l: String(r["Option"] || "").trim(), code: String(r["Code"] || r["Option"] || r["Nom"] || "").trim(), nom: r["Nom"], bref: r["En bref"], trajet: r["Trajet"], duree: r["Durée"], tout: r["Tout compris"], cout: r["Coût"], st: (r["Statut"] || "").trim(), vote: norm(r["Vote"]), report: String(r["Report"] || "").trim(), cond: String(r["Si matin"] || "").trim(), incl: String(r["Inclut"] || "").split(/[,;\s]+/).filter(Boolean), grand: /^oui/.test(norm(r["Grande journée"])) || /journee entiere/.test(norm(r["Durée"])) })).filter(r => r.n && r.nom);
    const isOk = st => /^(retenu|choisi|reserve)/.test(norm(st));
    const crOf = {}; R.forEach(r => { if (r.cr && !crOf[r.n]) crOf[r.n] = r.cr; });
    const dayOf = n => String(crOf[n] || "").split(" ")[0].toLowerCase();
    // une activité retenue pour un créneau disparaît des autres
    const takenAt = {}; R.forEach(r => { if (isOk(r.st)) takenAt[r.code] = r.n; });
    CANON = {}; R.forEach(r => { const m = CANON[r.n] = CANON[r.n] || {}; m[r.code] = r.code; if (r.l) m[r.l] = r.code; });
    const groups = []; const by = {};
    R.forEach(r => {
      if (!by[r.n]) { by[r.n] = { n: r.n, cr: "", q: "", max: 0, report: "", own: [] }; groups.push(by[r.n]); }
      const g = by[r.n]; g.cr = g.cr || r.cr; g.q = g.q || r.q; g.report = g.report || r.report; g.cond = g.cond || r.cond;
      const m = parseInt(r.vote, 10); if (m > 0) g.max = m; else if (/sans limite|facultatif|libre/.test(r.vote)) { g.max = 99; g.free = true; } else if (!g.max) g.max = /sans ordre/.test(r.vote) ? 3 : 2;
      if (!isPast(r.st) && !(takenAt[r.code] && takenAt[r.code] !== r.n)) g.own.push(r);
    });
    const G = n => by[n];
    groups.forEach(g => { g.ok = g.own.filter(o => isOk(o.st)); });
    // après-midi facultatif : sans objet si la sortie retenue le matin est une grande journée
    groups.forEach(g => { const m = g.cond && by[g.cond]; g.skip = !!(m && m.ok.some(o => o.grand)); g.grands = m ? m.own.filter(o => o.grand) : []; });
    const st0 = voteState(), avis = st0.avis;
    // codes qu'un créneau peut recevoir : les siens et ceux reportés des créneaux précédents
    const reach = {}; groups.forEach(g => { reach[g.n] = new Set(g.own.map(o => o.code)); });
    groups.forEach(g => { if (g.report && reach[g.report]) reach[g.n].forEach(c => reach[g.report].add(c)); });
    let votes = st0.votes.map(v => { const g = G(v.choix); const opts = [...new Set(v.opts.map(t => (CANON[v.choix] || {})[t] || t))].filter(c => !reach[v.choix] || reach[v.choix].has(c)); return { ...v, opts: g ? opts.slice(0, Math.max(g.max, opts.length > 3 ? opts.length : g.max)) : opts }; }).filter(v => v.opts.length);
    // une activité choisie par une personne ne compte que dans le premier créneau où elle l'a choisie
    const gIdx = {}; groups.forEach((g, i) => { gIdx[g.n] = i; });
    const seenBy = {};
    votes.slice().sort((a, b) => (gIdx[a.choix] ?? 99) - (gIdx[b.choix] ?? 99)).forEach(v => { const s = seenBy[norm(v.qui)] = seenBy[norm(v.qui)] || new Set(); v.opts = v.opts.filter(c => !s.has(c)); v.opts.forEach(c => s.add(c)); });
    votes = votes.filter(v => v.opts.length);
    const canVote = isUrl(D.I.vote);
    const fin = parseD(D.I.vote_fin);
    const adults = (D.part || []).filter(p => norm(p["Catégorie"]) === "adulte").map(p => String(p["Prénom"] || "").trim()).filter(Boolean);
    const voters = [...new Set(votes.map(v => norm(v.qui)))];
    const open = groups.filter(g => !g.ok.length && !g.skip);
    const mineIn = (n, who) => votes.find(v => norm(v.qui) === norm(who) && v.choix === n);
    const mine = g => qui ? mineIn(g.n, qui) : null;
    // pour la personne qui vote : les tuiles non choisies passent au créneau suivant
    const carried = {}; groups.forEach(g => { carried[g.n] = carried[g.n] || []; });
    const myCodes = new Set(qui ? votes.filter(v => norm(v.qui) === norm(qui)).flatMap(v => v.opts) : []);
    // grandes journées qui comprennent d'autres sorties (colonne « Inclut ») : alerte si l'une est déjà choisie
    const nomOf = {}, inBy = {}; R.forEach(r => { if (!nomOf[r.code]) nomOf[r.code] = r.nom; r.incl.forEach(c => { (inBy[c] = inBy[c] || []); if (!inBy[c].includes(r.code)) inBy[c].push(r.code); }); });
    const inclOf = {}; R.forEach(r => { if (r.incl.length && !inclOf[r.code]) inclOf[r.code] = r.incl; });
    const warnOf = (code, sel) => {
      const a = (inBy[code] || []).filter(c => myCodes.has(c) && c !== code), b = (inclOf[code] || []).filter(c => myCodes.has(c) && c !== code);
      if (a.length) return `Déjà comprise dans ${a.map(c => "« " + nomOf[c] + " »").join(" et ")}, que vous avez choisie${sel ? " : vous la comptez deux fois" : ""}.`;
      if (b.length) return `Comprend ${b.map(c => nomOf[c]).join(" et ")}, que vous avez aussi choisie${sel ? " : vous la comptez deux fois" : ""}.`;
      return "";
    };
    groups.forEach(g => {
      const my = mine(g);
      // pour la personne qui vote : une activité qu'elle a choisie dans un autre créneau n'y apparaît plus
      const all = g.own.map(o => ({ ...o, from: "" })).concat((carried[g.n] || []).filter(c => !g.own.some(o => o.code === c.code)));
      g.list = all.filter(o => !(myCodes.has(o.code) && !(my && my.opts.includes(o.code))));
      g.hidden = all.length - g.list.length;
      if (g.report && G(g.report) && qui && !g.ok.length) carried[g.report] = (carried[g.report] || []).concat(g.list.filter(o => !(my && my.opts.includes(o.code)) && !(takenAt[o.code] && takenAt[o.code] !== g.report)).map(o => ({ ...o, from: o.from || dayOf(g.n) })));
      g.list.forEach((o, i) => { o.dl = String.fromCharCode(65 + i); });
    });
    const todoMine = open.filter(g => !g.free && !(qui && mine(g))).length;

    $("#vote-zone").hidden = !groups.length;
    if (!groups.length) return 0;
    const openReq = open.filter(g => !g.free);
    // tout est tranché : l'accueil devient le programme de la semaine, jour par jour
    const prog = !openReq.length;
    $("#vote-eyebrow").textContent = prog ? "C'est décidé" : "Le sujet du moment";
    $("#vote-title").textContent = prog ? "Le programme de la semaine" : "Choisissons ensemble les activités du séjour";
    $("#vote-intro").textContent = prog ? "Les sorties et les soirées retenues, jour par jour. Chaque sortie a sa fiche, avec photos, contraintes et infos pratiques." : VOTE_INTRO;
    $("#vote-stats").style.display = prog ? "none" : ""; $("#vote-who").style.display = prog ? "none" : "";
    $("#vote-h").textContent = prog ? "Jour par jour" : "Les choix";
    $("#vote-aside").textContent = openReq.length ? `${openReq.length} choix ouverts${fin ? " · jusqu'au " + fDay(fin) : ""}` : "";
    $("#vote-stats").innerHTML = [[voters.length, voters.length > 1 ? "votants" : "votant"], [adults.length || 13, "adultes invités à voter"], [avis.length, "avis"], [openReq.length, "choix à trancher"]].map(([k, l]) => `<div class="stat"><b>${k}</b><span>${l}</span></div>`).join("");
    $("#vote-who").innerHTML = !canVote ? `<div class="notice">Les votes ouvrent très bientôt. En attendant, regardez les options et parlez-en dans le groupe.</div>`
      : qui ? `<div class="who-bar"><span class="av">${esc(ini(qui))}</span><div><div>Vous votez en tant que <b>${esc(qui)}</b></div><div class="small muted">${todoMine ? `Il vous reste ${todoMine} choix à voter` : "Vous avez voté pour tous les choix ouverts, merci !"} · on peut changer d'avis jusqu'au bout.</div></div><button type="button" class="btn ghost sm" id="who-change">Changer</button></div>`
      : `<div class="who-bar ask"><div><b>Qui êtes-vous ?</b><div class="small muted">Votre prénom s'affiche à côté de vos votes et de vos avis.</div></div><div class="who-pick">${adults.map(n => `<button type="button" class="chip" data-qui="${esc(n)}">${esc(n)}</button>`).join("")}<button type="button" class="chip" data-qui="">Autre…</button></div></div>`;

    $("#vote-cards").innerHTML = groups.filter(g => !(prog && (g.free || g.skip))).map(g => {
      const gv = votes.filter(v => v.choix === g.n), my = mine(g), n = gv.length;
      const ga = avis.filter(a => a.choix === g.n);
      const cnt = o => gv.filter(v => v.opts.includes(o.code)).length;
      const done = g.ok.length > 0 || g.skip, live = canVote && !done;
      const shown = g.skip ? [] : done ? g.ok : g.list, max = Math.max(1, ...shown.map(cnt)), top = Math.max(0, ...shown.map(cnt));
      const nTop = shown.filter(o => cnt(o) === top).length, nVoted = shown.filter(o => cnt(o) > 0).length, showLead = top > 0 && (nTop === 1 || nTop < nVoted);
      return `<div class="card choix${done ? " done" : ""}" data-n="${esc(g.n)}" data-max="${g.max}">
      <div class="ch-h"><span class="ref">${prog ? esc(g.cr || "") : (g.free ? "Facultatif" : "Choix " + (groups.filter(x => !x.free).indexOf(g) + 1)) + (g.cr ? " · " + esc(g.cr) : "")}</span>${prog ? "" : g.skip ? badge("refus", "Sans objet") : done ? badge("valide", "Tranché") : my ? badge("valide", "A voté") : g.free ? badge("identifie", "À la carte") : badge("a_lancer", `Choisissez ${g.max} options`)}</div>
      <h3>${esc(g.q)}</h3>
      ${g.cond && by[g.cond] ? (() => {
        const mday = dayOf(g.cond), mm = mine(by[g.cond]);
        if (g.skip) return `<div class="notice cond">Pas d'après-midi à prévoir : le ${esc(mday)}, c'est une grande journée (${esc(by[g.cond].ok.filter(o => o.grand).map(o => o.nom).join(", "))}).</div>`;
        if (by[g.cond].ok.length) return "";
        const allG = mm && mm.opts.length && mm.opts.every(c => g.grands.some(o => o.code === c));
        return `<div class="notice cond">Seulement si le ${esc(mday)} matin n'est pas une grande journée${g.grands.length ? ` (${esc(g.grands.map(o => o.nom).join(", "))})` : ""}.${allG ? " Vos choix du matin sont des grandes journées : cet après-midi ne comptera que si une sortie plus courte l'emporte." : ""}</div>`;
      })() : ""}
      <ul class="opts">${shown.map(o => {
        const who = gv.filter(v => v.opts.includes(o.code)).map(v => v.qui), k = who.length, won = g.ok.includes(o);
        const sel = !!(my && my.opts.includes(o.code)), lead = !done && showLead && k === top, warn = done ? "" : warnOf(o.code, sel);
        return `<li class="${won ? "won" : ""}${sel ? " sel" : ""}${lead ? " lead" : ""}${o.from ? " carried" : ""}">
          ${prog ? "" : `<button type="button" class="vote-btn" data-l="${esc(o.code)}"${warn ? ` data-warn="${esc(warn)}"` : ""} ${live ? "" : "disabled"} aria-pressed="${sel ? "true" : "false"}" title="${live ? (sel ? "Retirer mon choix" : "Choisir cette option") : ""}"><span class="ol">${sel ? "✓" : esc(o.dl)}</span></button>`}
          <div class="ob-w">${o.from ? `<div class="from">Reportée de ${esc(o.from)}</div>` : ""}${warn ? `<div class="incl">⚠ ${esc(warn)}</div>` : ""}<div class="on">${esc(o.nom)}${won ? " ✓" : ""}${lead ? ` <span class="lead-tag">En tête</span>` : ""}</div>${o.bref ? `<div class="ob">${esc(o.bref)}</div>` : ""}<div class="om">${[["Trajet", o.trajet], ["Durée", o.duree], ["Tout compris", g.free ? o.tout : ""], ["Coût", o.cout]].filter(x => String(x[1] || "").trim()).map(([kk, vv]) => `<span class="om-i"><b>${kk}</b> ${esc(vv)}</span>`).join("")}</div>${ficheLink(o.code)}
          ${n && !prog ? `<div class="tally"><i style="width:${k / max * 100}%"></i></div><div class="tw">${k ? `<b>${k} voix</b> · ${esc(who.join(", "))}` : (g.free ? "Pas encore de voix" : "Pas encore de voix ce jour-là")}</div>` : ""}</div></li>`;
      }).join("")}</ul>
      ${live && g.hidden ? `<div class="hint small muted">${g.hidden > 1 ? `${g.hidden} sorties que vous avez déjà choisies dans un autre créneau n'apparaissent plus ici.` : "Une sortie que vous avez déjà choisie dans un autre créneau n'apparaît plus ici."}</div>` : ""}
      ${live && g.free ? `<div class="hint small muted">Touchez toutes les sorties que vous aimeriez faire un après-midi, autant que vous voulez, ou aucune. Ce sont les sorties les plus courtes, de 2 h 30 à 4 h environ trajet aller-retour compris : voir « Tout compris » sur chacune.</div>` : ""}
      ${live && !g.free ? `<div class="hint small muted">Touchez les ${g.max} options qui vous plaisent le plus. Touchez à nouveau pour retirer.${g.report && G(g.report) ? ` Celles que vous ne choisissez pas passent au ${esc(dayOf(g.report))} matin.` : ""}</div>` : ""}
      <div class="avis-list">${(prog ? [] : ga).map(a => `<div class="avis-it"><span class="av">${esc(ini(a.qui))}</span><div><div class="small"><b>${esc(a.qui)}</b>${a.attente ? " · envoi en cours" : (parseD(a.le) ? " · " + fDay(parseD(a.le)) : "")}</div><div>${esc(a.texte)}</div></div></div>`).join("")}</div>
      ${live ? `<form class="avis-form"><textarea rows="2" maxlength="800" placeholder="Votre avis sur ce choix (facultatif)"></textarea><button class="btn sm" type="submit">Publier</button></form>` : ""}
    </div>`;
    }).join("");

    // classement général des sorties reportables, tous jours confondus (une voix par personne et par activité)
    const chain = groups.filter(g => g.report || groups.some(x => x.report === g.n));
    const pool = {}; chain.forEach(g => g.own.forEach(o => { if (!pool[o.code]) pool[o.code] = { o, day: dayOf(g.n), who: new Set() }; }));
    votes.filter(v => chain.some(g => g.n === v.choix)).forEach(v => v.opts.forEach(c => { if (pool[c]) pool[c].who.add(v.qui); }));
    const rank = Object.values(pool).map(x => ({ ...x, k: x.who.size })).sort((a, b) => b.k - a.k || a.o.nom.localeCompare(b.o.nom));
    const rmax = Math.max(1, ...rank.map(x => x.k));
    $("#vote-rank").hidden = !chain.length || prog;
    $("#vote-rank").innerHTML = chain.length && !prog ? `<div class="sec-h"><h2>Les sorties qui plaisent le plus</h2><span class="aside">Tous jours confondus</span></div>
      <div class="card"><p class="small muted" style="margin:0 0 8px">À la fin, on retiendra les sorties qui ont le plus de voix, quel que soit le jour où elles ont été choisies.</p><ol class="rank">${rank.map((x, i) => `<li class="${x.k && x.k === rank[0].k ? "top" : ""}"><span class="rn">${i + 1}</span><div class="rb"><div class="rt"><b>${esc(x.o.nom)}</b><span>${x.k} voix</span></div>${ficheLink(x.o.code, "Voir la fiche →")}<div class="tally"><i style="width:${x.k / rmax * 100}%"></i></div>${x.k ? `<div class="tw">${esc([...x.who].join(", "))}</div>` : ""}</div></li>`).join("")}</ol></div>` : "";
    return todoMine;
  }

  /* ---------- programme détaillé (onglet « Programme ») ---------- */
  function drawProgramme(rows) {
    const L = rows.map(r => ({ jour: String(r["Jour"] || "").trim(), h: String(r["Heure"] || "").trim(), quoi: String(r["Quoi"] || "").trim(), det: String(r["Détail"] || "").trim(), qui: String(r["Qui"] || "").trim(), c: String(r["Code"] || "").trim() })).filter(r => r.quoi);
    let j = ""; L.forEach(r => { if (r.jour) j = r.jour; else r.jour = j; });
    const days = [...new Set(L.map(r => r.jour))];
    $("#prog").innerHTML = days.length ? days.map(d => `<div class="card prog-day"><h3>${esc(d)}</h3><ul class="prog-l">${L.filter(r => r.jour === d).map(r => `<li><span class="ph">${esc(r.h)}</span><div><div class="pw">${esc(r.quoi)}</div>${r.det ? `<div class="pd">${esc(r.det)}</div>` : ""}${r.qui ? `<div class="pq">${esc(r.qui)}</div>` : ""}${r.c ? ficheLink(r.c, "Voir la fiche →") : ""}</div></li>`).join("")}</ul></div>`).join("") : `<p class="empty">Le programme détaillé arrive bientôt.</p>`;
  }

  /* ---------- activités de secours : les sorties repérées mais non retenues ---------- */
  function drawSecours(rows) {
    const ok = new Set(), inc = new Set();
    rows.forEach(r => { if (/^(retenu|choisi|reserve)/.test(norm(r["Statut"]))) { ok.add(String(r["Code"] || "").trim()); String(r["Inclut"] || "").split(/[,;\s]+/).filter(Boolean).forEach(c => inc.add(c)); } });
    const CAT = { "4": "Moments spirituels", "5": "Entre adultes", "6": "À la finca" }, order = ["Sorties", "À la finca", "Entre adultes", "Moments spirituels"];
    const seen = new Set(), by = {};
    rows.forEach(r => {
      const c = String(r["Code"] || "").trim();
      if (!c || !r["Nom"] || ok.has(c) || inc.has(c) || seen.has(c) || isPast(r["Statut"]) || /sans limite|facultatif|libre/.test(norm(r["Vote"]))) return;
      seen.add(c); const cat = CAT[String(r["Choix"] || "").trim()] || "Sorties"; (by[cat] = by[cat] || []).push(r);
    });
    const card = r => `<div class="card sec-c"><h3>${esc(r["Nom"])}</h3>${r["En bref"] ? `<p class="small">${esc(r["En bref"])}</p>` : ""}<div class="om">${[["Trajet", r["Trajet"]], ["Durée", r["Durée"]], ["Coût", r["Coût"]]].filter(x => String(x[1] || "").trim()).map(([k, v]) => `<span class="om-i"><b>${k}</b> ${esc(v)}</span>`).join("")}</div>${ficheLink(String(r["Code"]).trim(), "Voir la fiche →")}</div>`;
    $("#secours").innerHTML = order.filter(k => by[k]).map(k => `<div class="sec-h"><h2>${esc(k)}</h2><span class="aside">${by[k].length}</span></div><div class="grid g2">${by[k].map(card).join("")}</div>`).join("") || `<p class="empty">Aucune activité de secours pour le moment.</p>`;
  }

  /* ---------- fiches détaillées (onglet « Fiches ») ---------- */
  function ficheLink(c, txt) {
    return D && D.fm && D.fm[c] ? `<a class="fiche-lk" href="#fiche/${encodeURIComponent(c)}">${esc(txt || "Voir la fiche : photos, atouts, contraintes →")}</a>` : "";
  }
  const commons = u => { let f = String(u).split("?")[0].split("/").pop(); try { f = decodeURIComponent(f); } catch (e) { /* tel quel */ } return "https://commons.wikimedia.org/wiki/File:" + encodeURIComponent(f.replace(/^\d+px-/, "").replace(/ /g, "_")); };
  let ficheOpen = false, ficheNav = false, ficheWant = "";
  const ficheEl = document.createElement("div");
  ficheEl.className = "fiche-bg"; ficheEl.id = "fiche"; ficheEl.hidden = true;
  document.body.appendChild(ficheEl);
  function openFiche(c) {
    ficheWant = c;
    if (!D) return;
    const f = D.fm[c]; if (!f) { ficheWant = ""; closeFiche(); return; }
    ficheWant = "";
    const o = D.ci[c] || {}, nom = String(o.nom || f["Nom"] || c);
    const photos = String(f["Photos"] || "").split(/\s+/).filter(isUrl);
    const lines = t => String(t || "").split(/\n+/).map(x => x.trim()).filter(Boolean);
    const para = t => lines(t).map(x => `<p>${esc(x)}</p>`).join("");
    const list = t => `<ul>${lines(t).map(x => `<li>${esc(x)}</li>`).join("")}</ul>`;
    const lieu = String(f["Lieu"] || nom).trim();
    const sec = (cls, h, body) => body ? `<section class="fi-s ${cls}"><h3>${h}</h3>${body}</section>` : "";
    const links = [["Voir sur la carte", "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(lieu)], ["Plus de photos", "https://www.google.com/search?tbm=isch&q=" + encodeURIComponent(lieu)]];
    if (isUrl(f["Site"])) links.push(["Site officiel", f["Site"]]);
    ficheEl.innerHTML = `<div class="fiche-box" role="dialog" aria-modal="true" aria-labelledby="fiche-t">
      <button type="button" class="fiche-x" aria-label="Fermer la fiche">×</button>
      ${photos.length ? `<div class="fi-gal${photos.length > 1 ? " multi" : ""}">${photos.map((u, i) => `<img src="${esc(u)}" alt="${esc(nom)}, photo ${i + 1}" loading="${i ? "lazy" : "eager"}" referrerpolicy="no-referrer">`).join("")}</div>
      <div class="fi-cred">${photos.length > 1 ? "Faites glisser pour voir les photos · " : ""}Photos : Wikimedia Commons ${photos.map((u, i) => `<a href="${esc(commons(u))}" target="_blank" rel="noopener">${i + 1}</a>`).join(" ")}</div>` : `<div class="fi-gal none"><span>${esc(nom)}</span></div>`}
      <div class="fi-c">
        ${o.cr ? `<div class="ref">${esc(o.cr)}</div>` : ""}
        <h2 id="fiche-t">${esc(nom)}</h2>
        ${f["Accroche"] ? `<p class="fi-acc">${esc(f["Accroche"])}</p>` : ""}
        <div class="om">${[["Trajet", o.trajet], ["Durée", o.duree], ["Coût", o.cout]].filter(x => String(x[1] || "").trim()).map(([k, v]) => `<span class="om-i"><b>${k}</b> ${esc(v)}</span>`).join("")}</div>
        ${sec("why", "Pourquoi c'est bien", para(f["Pourquoi c'est bien"]))}
        ${sec("us", "Pour notre famille", lines(f["Pour notre famille"]).length ? list(f["Pour notre famille"]) : "")}
        ${sec("warn", "Les contraintes", lines(f["Contraintes"]).length ? list(f["Contraintes"]) : "")}
        ${sec("prat", "Infos pratiques", lines(f["Infos pratiques"]).length ? list(f["Infos pratiques"]) : "")}
        <div class="fi-links">${links.map(([t, u]) => `<a class="btn ghost sm" href="${esc(u)}" target="_blank" rel="noopener">${esc(t)} ↗</a>`).join("")}</div>
        <button type="button" class="btn fi-close">Fermer la fiche</button>
      </div></div>`;
    ficheEl.querySelectorAll(".fi-gal img").forEach(im => im.addEventListener("error", () => { const g = im.parentNode; im.remove(); if (g && !g.querySelector("img")) { const cr = ficheEl.querySelector(".fi-cred"); if (cr) cr.remove(); g.classList.add("none"); g.innerHTML = `<span>${esc(nom)}</span>`; } }));
    if (!document.querySelector("section.view.on")) { const a = document.getElementById("v-accueil"); if (a) a.classList.add("on"); }
    ficheEl.hidden = false; ficheOpen = true; document.body.classList.add("noscroll");
    ficheEl.querySelector(".fiche-box").scrollTop = 0;
    ficheEl.querySelector(".fiche-x").focus({ preventScroll: true });
  }
  function hideFiche() { ficheEl.hidden = true; ficheOpen = false; ficheNav = false; document.body.classList.remove("noscroll"); }
  function closeFiche() {
    if (ficheNav) { history.back(); return; }
    history.replaceState(null, "", location.pathname + location.search);
    hideFiche(); route();
  }
  ficheEl.addEventListener("click", e => { if (e.target === ficheEl || e.target.closest(".fiche-x, .fi-close")) closeFiche(); });
  document.addEventListener("click", e => { if (e.target.closest("a.fiche-lk")) ficheNav = true; });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && ficheOpen) closeFiche(); });

  function send(row) {
    if (!isUrl(D.I.vote)) return;
    const p = { ...row, t: Date.now() };
    pending.push(p); savePending(); render();
    const body = new URLSearchParams({ k: KEY, qui: row.qui, type: row.type, choix: row.choix, options: row.options || "", texte: row.texte || "" });
    fetch(D.I.vote, { method: "POST", mode: "no-cors", body }).then(() => { toast(row.type === "avis" ? "Avis publié" : "Vote enregistré"); setTimeout(() => load(true), 5000); }, () => toast("Envoi impossible : vérifiez la connexion"));
  }
  function askName() {
    const n = (prompt("Votre prénom (il s'affichera à côté de vos votes) :") || "").trim().slice(0, 40);
    return n;
  }
  function setQui(n) { qui = n; try { if (n) localStorage.setItem(QUI, n); else localStorage.removeItem(QUI); } catch (e) { /* rien */ } render(); }
  document.addEventListener("click", e => {
    const pick = e.target.closest("[data-qui]");
    if (pick) { const n = pick.dataset.qui || askName(); if (n) setQui(n); return; }
    if (e.target.closest("#who-change")) { setQui(""); document.getElementById("vote-zone").scrollIntoView({ behavior: "smooth" }); return; }
    const b = e.target.closest(".vote-btn"); if (!b || b.disabled) return;
    if (!qui) { toast("Choisissez d'abord votre prénom"); document.getElementById("vote-who").scrollIntoView({ behavior: "smooth", block: "center" }); return; }
    const card = b.closest(".choix"), n = card.dataset.n, l = b.dataset.l;
    const valid = [...card.querySelectorAll(".vote-btn")].map(x => x.dataset.l), mx = +card.dataset.max || 2;
    const cur = [...card.querySelectorAll('.vote-btn[aria-pressed="true"]')].map(x => x.dataset.l).filter(t => valid.includes(t));
    if (!cur.includes(l) && cur.length >= mx) { toast(`${mx} choix au maximum : touchez-en un pour le retirer`); return; }
    const next = cur.includes(l) ? cur.filter(x => x !== l) : cur.concat(l);
    if (!cur.includes(l) && b.dataset.warn) setTimeout(() => toast(b.dataset.warn.replace(/\.$/, "")), 2400);
    send({ qui, type: "vote", choix: n, options: next.join(",") });
  });
  document.addEventListener("submit", e => {
    const f = e.target.closest(".avis-form"); if (!f) return;
    e.preventDefault();
    const t = f.querySelector("textarea").value.trim(); if (!t) return;
    if (!qui) { toast("Choisissez d'abord votre prénom"); document.getElementById("vote-who").scrollIntoView({ behavior: "smooth", block: "center" }); return; }
    send({ qui, type: "avis", choix: f.closest(".choix").dataset.n, texte: t.slice(0, 800) });
  });

  /* ---------- rendu ---------- */
  function render() {
    const { I, fil, dec, todo, heb, pre, plan, part } = D;
    document.title = I.titre || "Andalousie en famille";
    $("#h-title").textContent = I.titre || "Andalousie en famille";
    $("#h-eyebrow").textContent = "Projet famille" + (I.lieu ? " · " + I.lieu : "");
    const start = parseD(I.debut), end = parseD(I.fin);
    if (start) {
      const nights = end ? Math.round((end - start) / 864e5) : null;
      $("#h-dates").textContent = `Du ${JOURS[start.getDay()]} ${start.getDate()}${end ? ` au ${JOURS[end.getDay()]} ${end.getDate()} ${MOIS_LONG[end.getMonth()]} ${end.getFullYear()}` : ""}${nights ? ` · ${nights} nuits` : ""}`;
      const today = new Date(); today.setHours(0, 0, 0, 0);
      const days = Math.ceil((start - today) / 864e5);
      $("#h-days").textContent = days > 0 ? days : (days === 0 ? "J" : "🎉");
    }

    /* participants */
    const people = part.map(p => ({ foyer: p["Foyer"], prenom: p["Prénom"], cat: p["Catégorie"], age: p["Âge (fév. 2027)"] || p["Âge"] || "", ville: p["Ville de départ"], chambre: p["Chambre assignée"] || "" })).filter(p => p.prenom || p.foyer);
    const foyers = []; const byF = {};
    people.forEach(p => { if (!byF[p.foyer]) { byF[p.foyer] = { key: p.foyer, people: [] }; foyers.push(byF[p.foyer]); } byF[p.foyer].people.push(p); });
    foyers.forEach(f => {
      const adults = f.people.filter(p => norm(p.cat) === "adulte").map(p => p.prenom);
      f.nom = adults.length ? adults.join(" & ") : f.key;
      f.a = adults.length; f.e = f.people.filter(p => norm(p.cat) === "enfant").length; f.b = f.people.filter(p => norm(p.cat) === "bebe").length;
      f.depart = (f.people.find(p => p.ville) || {}).ville || "";
    });
    const tot = { a: 0, e: 0, b: 0 }; foyers.forEach(f => { tot.a += f.a; tot.e += f.e; tot.b += f.b; });
    const villes = [...new Set(people.map(p => (p.ville || "").split("/")[0].trim()).filter(Boolean))];
    $("#h-pills").innerHTML = [
      `<b>${people.length}</b> voyageurs`, `<b>${tot.a}</b> adultes`, `<b>${tot.e + tot.b}</b> enfants dont ${tot.b} bébés`, villes.length ? `Départs : ${esc(villes.join(", "))}` : ""
    ].filter(Boolean).map(x => `<span class="pill">${x}</span>`).join("");

    /* progression */
    const acts = plan.map(a => ({ ref: a["Réf"], cat: a["Catégorie"], action: a["Action / Tâche"], resp: a["Responsable"], prio: a["Priorité"], due: a["Échéance"], statut: (a["Statut"] || "").trim(), notes: a["Notes & Prochaines étapes"] })).filter(a => a.ref || a.action);
    acts.splice(0, acts.length, ...acts.filter(a => !isPast(a.statut)));
    const nAct = acts.length || 1;
    $("#h-bar").innerHTML = PLAN_COLS.slice().reverse().map(c => { const k = acts.filter(a => a.statut === c.k).length; return k ? `<i style="width:${k / nAct * 100}%;background:${c.c}" title="${esc(c.k)} : ${k}"></i>` : ""; }).join("");
    $("#h-legend").innerHTML = PLAN_COLS.slice().reverse().map(c => `<span style="--c:${c.c}">${esc(c.k)} · ${acts.filter(a => a.statut === c.k).length}</span>`).join("");

    /* décisions */
    const decs = dec.map(x => ({ q: x["Question"], ctx: x["Contexte"], par: x["Posée par"], le: x["Date"], ok: norm(x["Statut"]) === "tranchee", rep: x["Décision"] })).filter(x => x.q);
    const open = decs.filter(x => !x.ok), closed = decs.filter(x => x.ok);
    $("#decided").innerHTML = closed.map(x => `<div class="card decision ok"><div class="q">${esc(x.q)}</div><div class="rep">${esc(x.rep)}</div></div>`).join("") || `<p class="empty">Rien de décidé pour le moment.</p>`;
    $("#dec-count").textContent = open.length ? `${open.length} question${open.length > 1 ? "s" : ""} ouverte${open.length > 1 ? "s" : ""}` : "";
    $("#decisions").innerHTML = open.map(x => `<div class="card decision"><div class="q">${esc(x.q)}</div><div class="small">${esc(x.ctx)}</div><div class="meta">${x.par ? "Posée par " + esc(x.par) : ""}${x.le ? " · " + fDay(parseD(x.le)) : ""}</div></div>`).join("")
      || `<p class="empty">Rien à trancher pour le moment.</p>`;

    /* point du jour (dernier en date, affiché 36 h) */
    const pt = (D.pts || []).map(r => ({ le: r["Date"], d: parseD(r["Date"]), txt: String(r["Point"] || "").trim() })).filter(r => r.d && r.txt).sort((a, b) => b.d - a.d)[0];
    const fresh = pt && (Date.now() - pt.d.getTime()) < 36 * 36e5;
    $("#point").hidden = !fresh;
    if (fresh) {
      $("#point-date").textContent = fDayLong(pt.d);
      $("#point-txt").innerHTML = esc(pt.txt).replace(/\*([^*\n]+)\*/g, "<b>$1</b>");
      $("#point-wa").href = "https://wa.me/?text=" + encodeURIComponent(pt.txt);
      $("#point-copy").onclick = () => (navigator.clipboard ? navigator.clipboard.writeText(pt.txt) : Promise.reject()).then(() => toast("Copié : à coller dans WhatsApp"), () => toast("Copie impossible"));
    }

    /* à faire */
    const todos = todo.map(t => ({ q: t["Tâche"], qui: t["Qui"], av: t["Avant le"], fait: norm(t["Fait"]) === "oui" })).filter(t => t.q);
    $("#todo").innerHTML = todos.filter(t => !t.fait).map(t => `<li class="${t.fait ? "done" : ""}"><span class="box"></span><div><div class="t">${esc(t.q)}</div><div class="who">${esc(t.qui)}${t.av ? ` · avant le ${fDay(parseD(t.av))}` : ""}</div></div></li>`).join("") || `<li class="empty">Rien en attente.</li>`;

    /* fil */
    const news = fil.map(r => ({ le: r["Date"], src: norm(r["Source"]) || "autre", qui: r["Qui"], titre: r["Quoi"], lien: r["Lien"] })).filter(r => r.titre)
      .map(r => ({ ...r, d: parseD(r.le), src: SRC[r.src] ? r.src : "autre" })).sort((a, b) => (b.d || 0) - (a.d || 0));
    const item = (x, withDay) => { const [ic, lbl] = SRC[x.src]; const when = [withDay ? fDay(x.d) : "", hasTime(x.le) ? fTime(x.d) : ""].filter(Boolean).join(", "); return `<li><span class="ico ${x.src === "mail" ? "gmail" : esc(x.src)}">${ic}</span><div class="when">${[when, lbl, esc(x.qui)].filter(Boolean).join(" · ")}</div><div class="what">${isUrl(x.lien) ? `<a href="${esc(x.lien)}" target="_blank" rel="noopener">${esc(x.titre)}</a>` : esc(x.titre)}</div></li>`; };
    $("#news-short").innerHTML = news.slice(0, 6).map(x => item(x, true)).join("") || `<li class="empty">Pas encore de nouvelles.</li>`;
    function drawNews() {
      let html = "", last = "";
      news.filter(x => filters.src === "tout" || x.src === filters.src).forEach(x => { const k = x.d ? x.d.toDateString() : ""; if (k !== last) { html += `<li class="day">${x.d ? fDayLong(x.d) : ""}</li>`; last = k; } html += item(x, false); });
      $("#news").innerHTML = html || `<li class="empty">Rien pour ce filtre.</li>`;
    }
    chips("#news-filters", [["tout", "Tout"], ["whatsapp", "WhatsApp"], ["mail", "Mails"], ["drive", "Drive"]], "src", drawNews);
    drawNews();

    /* logement */
    const L = heb.map(h => ({ nom: h["Nom"], lieu: h["Lieu"], pays: h["Pays"] || "", st: h["Statut"], c: code(h["Statut"]), cap: h["Le lieu"], prix: h["Prix"], repas: h["Repas"], notes: h["À savoir"], contact: h["Contact"], lien: h["Lien du devis"], site: h["Site"], photo: h["Photo"], avis: h["Avis de Claude"] })).filter(h => h.nom);
    L.splice(0, L.length, ...L.filter(h => !isPast(h.st)));
    const cnt = k => L.filter(x => x.c === k).length;
    const order = { valide: 0, devis: 1, relance: 2, attente: 3, a_contacter: 4, refus: 9 };
    const host = u => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch (e) { return ""; } };
    const photo = h => isUrl(h.photo) ? `<a class="ph" href="${esc(isUrl(h.site) ? h.site : h.photo)}" target="_blank" rel="noopener"><img src="${esc(h.photo)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentNode.remove()"><span>Photo : ${esc(host(isUrl(h.site) ? h.site : h.photo))}</span></a>` : "";
    const links = h => { const a = []; if (isUrl(h.site)) a.push(`<a href="${esc(h.site)}" target="_blank" rel="noopener">Voir le site ↗</a>`); if (isUrl(h.lien)) a.push(`<a href="${esc(h.lien)}" target="_blank" rel="noopener">Voir le devis ↗</a>`); return a.length ? `<div class="lk">${a.join("")}</div>` : ""; };
    function drawLodges() {
      $("#lodges").classList.toggle("solo", L.length === 1);
      $("#lodges").innerHTML = L.slice().sort((a, b) => (order[a.c] ?? 5) - (order[b.c] ?? 5)).map(h => `<div class="card lodge fold ${h.c === "refus" ? "refus" : ""} ${h.c === "devis" || h.c === "valide" ? "devis" : ""}">
        ${photo(h)}<div class="top"><div>${h.pays ? `<div class="flag">${esc(h.pays)}</div>` : ""}<h3>${esc(h.nom)}</h3><div class="where">${esc(h.lieu)}</div></div>${h.st ? badge(h.c, h.st) : ""}</div>
        ${h.avis ? `<div class="avis"><b>L'avis de Claude</b>${esc(h.avis)}</div>` : ""}
        <dl class="kv">${kv("Prix", h.prix, true, false, true)}${kv("Le lieu", h.cap)}${kv("Repas", h.repas)}${kv("À savoir", h.notes)}${kv("Contact", h.contact, false, true)}</dl><span class="more">Voir le détail ▾</span>
        ${links(h)}</div>`).join("") || `<p class="empty">Aucun lieu.</p>`;
    }
    drawLodges();

    /* prestataires */
    const P = pre.map(p => ({ cat: p["Catégorie"] || "Autres", nom: p["Nom"], zone: p["Zone"], st: p["Statut"], c: code(p["Statut"]), offre: p["Offre"], prix: p["Prix"], notes: p["À savoir"], contact: p["Contact"] })).filter(p => p.nom);
    const Pact = P.filter(p => !isPast(p.st) && isActivite(p.cat));
    P.splice(0, P.length, ...P.filter(p => !isPast(p.st) && !isActivite(p.cat)));
    const presCard = p => `<div class="card lodge fold ${p.c === "refus" ? "refus" : ""}">
      <div class="top"><div><h3>${esc(p.nom)}</h3><div class="where">${esc(p.zone)}</div></div>${p.st ? badge(p.c, p.st) : ""}</div>
      <dl class="kv">${kv("Offre", p.offre, false, false, true)}${kv("Prix", p.prix, true, false, true)}${kv("À savoir", p.notes)}${kv("Contact", p.contact, false, true)}</dl><span class="more">Voir le détail ▾</span></div>`;
    const intro = { "Repas": "En plus de la demi-pension de l'hôtel", "Garde d'enfants": "Pour quelques demi-journées entre adultes", "Transport": "Vols et voitures sur place", "Sorties": "Autour de Ronda" };
    $("#presta").innerHTML = [...new Set(P.map(p => p.cat))].map(cat => `<div class="sec-h"><h2>${esc(cat)}</h2><span class="aside">${esc(intro[cat] || "")}</span></div><div class="grid g2">${P.filter(p => p.cat === cat).map(presCard).join("")}</div>`).join("") || `<p class="empty">Aucun prestataire.</p>`;

    /* vols */
    drawVols(D.vols || []);

    /* choix du programme et votes */
    const toVote = drawChoix();
    const tab0 = document.querySelector('[data-v="accueil"]'); tab0.querySelector(".n")?.remove();
    const badgeN = toVote || open.length;
    if (badgeN) tab0.insertAdjacentHTML("beforeend", `<span class="n">${badgeN}</span>`);

    /* programme détaillé */
    drawProgramme(D.prog || []);

    /* activités de secours et prestataires */
    drawSecours(D.choix || []);
    $("#activites").innerHTML = Pact.map(presCard).join("") || `<p class="empty">Aucune activité pour le moment.</p>`;
    const actPlan = acts.filter(a => isActivite(a.cat));
    $("#act-plan").innerHTML = actPlan.length ? `<div class="sec-h"><h2>À organiser</h2><span class="aside">Actions du plan</span></div><div class="grid g2">${actPlan.map(a => `<div class="act"><div class="ref">${esc(a.ref)} · ${esc(a.statut)}${a.prio ? ` · <span class="prio ${esc(a.prio)}">${esc(a.prio)}</span>` : ""}</div><div class="a">${esc(a.action)}</div>${a.notes ? `<div class="n">${esc(a.notes)}</div>` : ""}</div>`).join("")}</div>` : "";

    /* famille */
    $("#fam-aside").textContent = `${foyers.length} foyers`;
    $("#fam-stats").innerHTML = [[people.length, "personnes"], [tot.a, "adultes"], [tot.e, "enfants"], [tot.b, "bébés"]].map(([k, l]) => `<div class="stat"><b>${k}</b><span>${l}</span></div>`).join("");
    $("#foyers").innerHTML = foyers.map(f => `<div class="card foyer">
      <div><h3>${esc(f.nom)}</h3><div class="where small muted">Départ : ${esc(f.depart || "à préciser")}</div></div>
      <div class="counts"><span>${f.a} adulte${f.a > 1 ? "s" : ""}</span>${f.e ? `<span>${f.e} enfant${f.e > 1 ? "s" : ""}</span>` : ""}${f.b ? `<span>${f.b} bébé${f.b > 1 ? "s" : ""}</span>` : ""}</div>
      <div class="people">${f.people.map(p => `<span class="person ${esc(norm(p.cat) === "bebe" ? "Bébé" : norm(p.cat) === "enfant" ? "Enfant" : "")}">${esc(p.prenom && !/^[_\W]+$/.test(p.prenom) ? p.prenom : "Bébé")}<small>${esc(p.age)}</small></span>`).join("")}</div></div>`).join("") || `<p class="empty">Liste des participants indisponible.</p>`;

    /* plan */
    $("#plan-aside").textContent = `${acts.filter(a => a.statut === "Validé").length} validée(s) sur ${acts.length}`;
    function drawPlan() {
      const list = acts.filter(a => filters.cat === "toutes" || a.cat === filters.cat);
      const card = a => `<div class="act"><div class="ref">${esc(a.ref)} · ${esc(a.cat)}${a.prio ? ` · <span class="prio ${esc(a.prio)}">${esc(a.prio)}</span>` : ""}</div><div class="a">${esc(a.action)}</div>${a.notes ? `<div class="n">${esc(a.notes)}</div>` : ""}${a.resp ? `<div class="due">👤 ${esc(a.resp)}</div>` : ""}</div>`;
      $("#plan-status").innerHTML = PLAN_COLS.slice().reverse().map(c => `<button type="button" class="chip ${c.k === filters.statut ? "on" : ""}" data-k="${esc(c.k)}">${esc(c.k)} · ${list.filter(a => a.statut === c.k).length}</button>`).join("");
      $("#plan-status").onclick = e => { const b = e.target.closest(".chip"); if (!b) return; filters.statut = b.dataset.k; drawPlan(); };
      $("#board").innerHTML = PLAN_COLS.map(c => { const items = list.filter(a => a.statut === c.k); return `<div class="col ${c.k === filters.statut ? "sel" : ""}"><h3><span style="border-bottom:3px solid ${c.c}">${esc(c.k)}</span><em>${items.length}</em></h3>${items.map(card).join("") || `<div class="small empty">—</div>`}</div>`; }).join("");
      const other = list.filter(a => !PLAN_COLS.some(c => c.k === a.statut));
      if (other.length) $("#board").insertAdjacentHTML("beforeend", `<div class="col"><h3>Autres<em>${other.length}</em></h3>${other.map(card).join("")}</div>`);
    }
    chips("#plan-filters", [["toutes", "Toutes"], ...[...new Set(acts.map(a => a.cat).filter(Boolean))].map(c => [c, c])], "cat", drawPlan);
    drawPlan();

    /* documents */
    $("#links").innerHTML = D.liens.map(l => `<a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.nom)}</a>`).join("") || `<p class="empty">Les liens sont dans le groupe WhatsApp.</p>`;

    /* copier le point */
    $("#copy-btn").onclick = () => {
      const lines = [`🌞 ${I.titre || "Andalousie"} · point du ${fDay(new Date())} (J-${$("#h-days").textContent})`, ""];
      if (open.length) { lines.push("❓ À décider :"); open.forEach(x => lines.push(`• ${x.q}`)); lines.push(""); }
      const td = todos.filter(t => !t.fait); if (td.length) { lines.push("✅ À faire :"); td.forEach(t => lines.push(`• ${t.q}${t.qui ? ` (${t.qui})` : ""}`)); lines.push(""); }
      const chosen = L.find(h => h.c === "valide");
      if (chosen) lines.push(`🏡 Logement : ${chosen.nom}, réservé en entier pour nous.`);
      if (news.length) { lines.push("", "📰 Dernières nouvelles :"); news.slice(0, 4).forEach(x => lines.push(`• ${x.qui ? x.qui + " : " : ""}${x.titre}`)); }
      lines.push("", location.origin + location.pathname);
      const txt = lines.join("\n"); const ta = $("#copy-area"); ta.value = txt; ta.style.display = "block";
      (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(() => toast("Copié : à coller dans WhatsApp"), () => { ta.select(); toast("Sélectionnez le texte puis copiez-le"); });
    };

    if (isUrl(I.chat) && $("#chat").hidden) $("#chat-fab").hidden = false;

    const m = parseD(I.maj);
    $("#foot").innerHTML = `Données lues en direct dans le Drive du projet${m ? ` · fil mis à jour le ${fDay(m)}${hasTime(I.maj) ? " à " + fTime(m) : ""}` : ""}. Pour corriger une info, modifiez le fichier dans le Drive : l'appli suivra.`;
  }

  /* ---------- vols ---------- */
  const euros = s => { const m = String(s || "").replace(/\s/g, "").match(/\d+/); return m ? +m[0] : 0; };
  function leg(label, txt) {
    const t = String(txt || "").trim(); if (!t) return "";
    const [day, rest] = t.includes("·") ? t.split("·").map(x => x.trim()) : ["", t];
    const ar = (rest || "").split("→").map(x => x.trim());
    const body = ar.length === 2
      ? `<span class="f-t">${esc(ar[0])}</span><span class="f-line"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z"/></svg></span><span class="f-t">${esc(ar[1])}</span>`
      : `<span class="f-txt">${esc(rest)}</span>`;
    return `<div class="f-leg"><span class="f-lbl">${label}</span><span class="f-day">${esc(day)}</span>${body}</div>`;
  }
  function tagFor(r) {
    const t = String(r || "").trim(); if (!t) return "";
    const n = norm(t); const c = /moins cher/.test(n) ? "cheap" : /plus cher/.test(n) ? "dear" : "info";
    return `<span class="f-tag ${c}">${esc(t)}</span>`;
  }
  /* ---------- trajets de chacun (onglet « Trajets ») ---------- */
  function drawVols(rows) {
    const T = rows.map(r => ({ foyer: (r["Foyer"] || "").trim(), qui: r["Voyageurs"], nb: +(r["Nb"] || 0) || 0, st: (r["Statut"] || "").trim(), moyen: r["Moyen"], arr: r["Arrivée"], aller: r["Aller"], va: r["Vol aller"], dep: r["Départ"], retour: r["Retour"], vr: r["Vol retour"], place: r["Sur place"], note: r["À savoir"] })).filter(r => r.foyer);
    const tips = T.filter(r => norm(r.foyer) === "a savoir");
    const F = T.filter(r => norm(r.foyer) !== "a savoir");
    const box = $("#vols-dates"); if (box) box.hidden = true;
    if (!F.length) { $("#vols").innerHTML = `<p class="empty">Les trajets de chacun arrivent bientôt.</p>`; $("#vols-aside").textContent = ""; return; }
    const ok = r => /^(reserve|pris|confirme)/.test(norm(r.st));
    const nOk = F.filter(ok).reduce((t, r) => t + r.nb, 0), nAll = F.reduce((t, r) => t + r.nb, 0);
    $("#vols-aside").textContent = `${nOk} voyageurs sur ${nAll} ont leurs billets`;
    const stCls = r => ok(r) ? "valide" : /prevu/.test(norm(r.st)) ? "attente" : "bloque";
    const head = s => String(s || "").split("·")[0].trim();
    const rest = s => String(s || "").split("·").slice(1).join("·").trim();
    const grp = key => { const g = []; F.forEach(r => { const k = head(r[key]) || "À préciser", w = rest(r[key]); let x = g.find(y => y.k === k && y.when === w); if (!x) { x = { k, when: w, list: [] }; g.push(x); } x.list.push(r); }); return g; };
    const pts = (g, lbl) => g.map(x => `<div class="arr-pt"><div class="ap-h"><span class="ap-lbl">${lbl}</span><b>${esc(x.k)}</b>${x.when ? `<small>${esc(x.when)}</small>` : ""}<span class="ap-n">${x.list.reduce((t, r) => t + r.nb, 0)}</span></div><div class="ap-who">${x.list.map(r => `<span class="${ok(r) ? "" : "pend"}">${esc(r.foyer)} · ${r.nb}${ok(r) ? "" : " ?"}</span>`).join("")}</div></div>`).join("");
    const legT = (label, txt, vol) => {
      const t = String(txt || "").trim(); if (!t) return "";
      const day = t.includes("·") ? t.split("·")[0].trim() : "", body = t.includes("·") ? t.split("·").slice(1).join("·").trim() : t;
      const sides = body.split("→").map(x => x.trim());
      const side = x => { const m = x.match(/^(\d{1,2}h\d{0,2})\s+(.*)$/); return m ? `<span class="tj-t">${esc(m[1])}</span><span class="tj-p">${esc(m[2])}</span>` : `<span class="tj-p">${esc(x)}</span>`; };
      const route = sides.length === 2 ? `<div class="tj-route"><div>${side(sides[0])}</div><span class="tj-arrow">→</span><div>${side(sides[1])}</div></div>` : `<div class="tj-txt">${esc(body)}</div>`;
      return `<div class="tj-leg"><div class="tj-lh"><span class="f-lbl">${label}</span><span class="f-day">${esc(day)}</span>${vol ? `<span class="tj-vol">${esc(vol)}</span>` : ""}</div>${route}</div>`;
    };
    let html = `<div class="card vols-sum"><div class="vs-col"><h3>Arrivées</h3>${pts(grp("arr"), "Arrivée")}</div><div class="vs-col"><h3>Départs</h3>${pts(grp("dep"), "Départ")}</div></div>`;
    html += `<div class="sec-h vols-h"><h2>Foyer par foyer</h2><span class="aside">Billets pris et à prendre</span></div><div class="grid g2">`;
    html += F.map(r => `<div class="card flight tj${ok(r) ? "" : " pend"}">
      <div class="f-top"><div><div class="f-co">${esc(r.moyen)}</div><h3>${esc(r.foyer)} <span class="tj-nb">${r.nb} pers.</span></h3>${r.qui ? `<div class="small muted">${esc(r.qui)}</div>` : ""}</div>${r.st ? badge(stCls(r), r.st) : ""}</div>
      <div class="f-legs">${legT("Aller", r.aller, r.va)}${legT("Retour", r.retour, r.vr)}</div>
      ${r.place ? `<div class="tj-place"><b>Sur place :</b> ${esc(r.place)}</div>` : ""}
      ${r.note ? `<div class="f-note">${esc(r.note)}</div>` : ""}</div>`).join("") + `</div>`;
    if (tips.length) html += `<div class="sec-h vols-h"><h2>Bon à savoir</h2></div><div class="card"><ul class="tips">${tips.map(r => `<li>${esc(r.qui || r.note)}</li>`).join("")}</ul></div>`;
    $("#vols").innerHTML = html;
  }

  function kv(label, val, bold, muted, keep) {
    const v = String(val || "").trim(); if (!v || v === "—") return "";
    const k = keep ? ' class="keep"' : "";
    const body = muted ? linkify(v) : (bold ? `<b>${esc(v)}</b>` : esc(v));
    return `<dt${k}>${label}</dt><dd${k}${muted ? ' style="color:var(--muted)"' : ""}>${body}</dd>`;
  }
  function linkify(v) {
    return esc(v).replace(/([\w.+-]+@[\w-]+\.[\w.-]+)|(\+\d[\d ]{7,}\d)/g, (m, mail, tel) =>
      mail ? `<a class="tap" href="mailto:${mail}">${mail}</a>` : `<a class="tap" href="tel:${tel.replace(/ /g, "")}">${tel}</a>`);
  }
  function chips(sel, items, key, redraw) {
    const el = $(sel);
    if (!items.some(([k]) => k === filters[key])) filters[key] = items[0][0];
    el.innerHTML = items.map(([k, l]) => `<button type="button" class="chip ${k === filters[key] ? "on" : ""}" data-k="${esc(k)}">${esc(l)}</button>`).join("");
    el.onclick = e => { const b = e.target.closest(".chip"); if (!b) return; filters[key] = b.dataset.k; [...el.children].forEach(c => c.classList.toggle("on", c === b)); redraw(); };
  }


  /* ---------- chat avec Claude ---------- */
  const CHAT_STORE = "andalousie_chat";
  let chatLog = [];
  try { chatLog = JSON.parse(sessionStorage.getItem(CHAT_STORE) || "[]"); } catch (e) { chatLog = []; }
  let chatBusy = false;
  const SUGG = ["Compare les hébergements reçus", "Qu'est-ce qui reste à décider en priorité ?", "Propose un programme jour par jour", "Combien ça coûte par famille ?", "Rédige un message de relance pour un hôtel"];

  function md(src) {
    const lines = esc(src).split("\n"); let html = "", list = null, para = [];
    const inline = t => t.replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<i>$2</i>").replace(/`([^`]+)`/g, "<code>$1</code>");
    const flushP = () => { if (para.length) { html += `<p>${inline(para.join("<br>"))}</p>`; para = []; } };
    const flushL = () => { if (list) { html += `</${list}>`; list = null; } };
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (/^\s*\|.*\|\s*$/.test(l) && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1])) {
        flushP(); flushL();
        const cells = r => r.trim().replace(/^\||\|$/g, "").split("|").map(c => inline(c.trim()));
        let t = `<div class="tbl"><table><thead><tr>${cells(l).map(c => `<th>${c}</th>`).join("")}</tr></thead><tbody>`;
        i += 2; while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) { t += `<tr>${cells(lines[i]).map(c => `<td>${c}</td>`).join("")}</tr>`; i++; }
        i--; html += t + "</tbody></table></div>"; continue;
      }
      let m;
      if ((m = l.match(/^\s*#{1,4}\s+(.*)/))) { flushP(); flushL(); html += `<h3>${inline(m[1])}</h3>`; continue; }
      if ((m = l.match(/^\s*[-*•]\s+(.*)/))) { flushP(); if (list !== "ul") { flushL(); html += "<ul>"; list = "ul"; } html += `<li>${inline(m[1])}</li>`; continue; }
      if ((m = l.match(/^\s*\d+[.)]\s+(.*)/))) { flushP(); if (list !== "ol") { flushL(); html += "<ol>"; list = "ol"; } html += `<li>${inline(m[1])}</li>`; continue; }
      if (!l.trim()) { flushP(); flushL(); continue; }
      flushL(); para.push(l);
    }
    flushP(); flushL(); return html;
  }

  function contexte() {
    if (!D) return "";
    const { I, fil, dec, todo, heb, pre, plan, part } = D;
    const row = (o, keys) => keys.map(k => o[k] ? `${k} : ${o[k]}` : "").filter(Boolean).join(" ; ");
    const out = [];
    out.push(`Aujourd'hui : ${new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}`);
    out.push(`Séjour : ${I.titre || ""}, du ${I.debut || "?"} au ${I.fin || "?"}, ${I.lieu || ""}`);
    out.push("\n## Questions à décider\n" + dec.map(x => "- " + row(x, ["Question", "Contexte", "Posée par", "Statut", "Décision"])).join("\n"));
    out.push("\n## À faire\n" + todo.map(x => "- " + row(x, ["Tâche", "Qui", "Avant le", "Fait"])).join("\n"));
    out.push("\n## Hébergements\n" + heb.map(x => "- " + row(x, ["Nom", "Lieu", "Pays", "Statut", "Le lieu", "Prix", "Repas", "À savoir"])).join("\n"));
    out.push("\n## Prestataires\n" + pre.map(x => "- " + row(x, ["Catégorie", "Nom", "Zone", "Statut", "Offre", "Prix", "À savoir"])).join("\n"));
    out.push("\n## Trajets\n" + (D.vols || []).map(x => "- " + row(x, ["Foyer", "Voyageurs", "Nb", "Statut", "Moyen", "Aller", "Vol aller", "Retour", "Vol retour", "Sur place", "À savoir"])).join("\n"));
    out.push("\n## Plan d'action\n" + plan.map(x => "- " + row(x, ["Réf", "Catégorie", "Action / Tâche", "Responsable", "Priorité", "Statut", "Notes & Prochaines étapes"])).join("\n"));
    const foy = {}; part.forEach(p => { const f = p["Foyer"] || "?"; (foy[f] = foy[f] || []).push(`${p["Prénom"] || "?"} (${(p["Catégorie"] || "").toLowerCase()}, ${p["Âge (fév. 2027)"] || p["Âge"] || "?"})${p["Ville de départ"] ? ", départ " + p["Ville de départ"] : ""}${p["Chambre assignée"] ? ", " + p["Chambre assignée"] : ""}`); });
    out.push(`\n## Participants (${part.length})\n` + Object.entries(foy).map(([f, l]) => `- ${f} : ${l.join(" ; ")}`).join("\n"));
    const news = fil.slice().sort((a, b) => String(b["Date"]).localeCompare(String(a["Date"]))).slice(0, 40);
    out.push("\n## Fil des nouvelles (récent d'abord)\n" + news.map(x => `- ${x["Date"]} · ${x["Source"]} · ${x["Qui"]} : ${x["Quoi"]}`).join("\n"));
    return out.join("\n");
  }

  function drawChat() {
    const log = $("#chat-log");
    log.innerHTML = (chatLog.length ? "" : `<div class="chat-intro">Posez une question sur le séjour : comparer les hôtels, estimer un budget par famille, proposer un programme, préparer un message… Claude lit les données de l'appli au moment de la question.</div>`)
      + chatLog.map((m, i) => m.role === "user" ? `<div class="msg user">${esc(m.content)}</div>` : m.role === "error" ? `<div class="msg err">${esc(m.content)}</div>` : `<div class="msg bot${m.pending ? " typing" : ""}">${md(m.content)}${!m.pending && m.content ? `<br><button type="button" class="copy-msg" data-i="${i}">Copier</button>` : ""}</div>`).join("");
    $("#chat-sugg").innerHTML = chatLog.length ? "" : SUGG.map(t => `<button type="button">${esc(t)}</button>`).join("");
    log.scrollTop = log.scrollHeight;
    $("#chat-send").disabled = chatBusy;
  }
  function saveChat() { try { sessionStorage.setItem(CHAT_STORE, JSON.stringify(chatLog.filter(m => !m.pending).slice(-30))); } catch (e) { /* rien */ } }

  async function ask(question) {
    if (chatBusy || !question.trim() || !D || !isUrl(D.I.chat)) return;
    chatBusy = true;
    chatLog = chatLog.filter(m => m.role !== "error");
    chatLog.push({ role: "user", content: question.trim() });
    const bot = { role: "assistant", content: "", pending: true }; chatLog.push(bot); drawChat();
    try {
      const messages = chatLog.filter(m => (m.role === "user" || m.role === "assistant") && !m.pending).map(m => ({ role: m.role, content: m.content }));
      const r = await fetch(D.I.chat, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ k: KEY, messages, contexte: contexte() }) });
      if (!r.ok) throw new Error(await r.text().catch(() => "") || "Erreur " + r.status);
      const reader = r.body.getReader(), dec = new TextDecoder(); let buf = "", last = 0;
      for (;;) {
        const { value, done } = await reader.read(); if (done) break;
        buf += dec.decode(value, { stream: true });
        let cut; while ((cut = buf.indexOf("\n\n")) >= 0) {
          const block = buf.slice(0, cut); buf = buf.slice(cut + 2);
          const data = block.split("\n").filter(l => l.startsWith("data:")).map(l => l.slice(5).trim()).join("");
          if (!data) continue;
          try { const ev = JSON.parse(data); if (ev.type === "content_block_delta" && ev.delta && ev.delta.type === "text_delta") bot.content += ev.delta.text; if (ev.type === "error") throw new Error(ev.error && ev.error.message || "erreur"); } catch (e) { if (e instanceof SyntaxError) continue; throw e; }
        }
        if (Date.now() - last > 120) { drawChat(); last = Date.now(); }
      }
      bot.pending = false;
      if (!bot.content) throw new Error("Réponse vide.");
    } catch (e) {
      chatLog = chatLog.filter(m => m !== bot || bot.content);
      bot.pending = false;
      chatLog.push({ role: "error", content: (e && e.message && e.message.length < 200 ? e.message : "Claude n'a pas pu répondre.") + " Réessayez." });
    }
    chatBusy = false; saveChat(); drawChat();
  }

  function openChat() { $("#chat").hidden = false; $("#chat-fab").hidden = true; document.body.classList.add("chat-open"); drawChat(); if (!matchMedia("(max-width:720px)").matches) $("#chat-input").focus(); }
  function closeChat() { $("#chat").hidden = true; $("#chat-fab").hidden = false; document.body.classList.remove("chat-open"); }
  $("#chat-fab").onclick = openChat;
  $("#chat-close").onclick = closeChat;
  $("#chat-reset").onclick = () => { if (chatBusy) return; chatLog = []; saveChat(); drawChat(); };
  $("#chat-sugg").onclick = e => { const b = e.target.closest("button"); if (b) ask(b.textContent); };
  $("#chat-log").onclick = e => { const b = e.target.closest(".copy-msg"); if (!b) return; const t = chatLog[+b.dataset.i].content; (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => toast("Copié"), () => toast("Copie impossible")); };
  const input = $("#chat-input");
  input.addEventListener("input", () => { input.style.height = "auto"; input.style.height = Math.min(input.scrollHeight, 140) + "px"; });
  input.addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey && !matchMedia("(max-width:720px)").matches) { e.preventDefault(); $("#chat-form").requestSubmit(); } });
  $("#chat-form").onsubmit = e => { e.preventDefault(); const q = input.value; if (!q.trim() || chatBusy) return; input.value = ""; input.style.height = "auto"; ask(q); };
  document.addEventListener("keydown", e => { if (e.key === "Escape" && !$("#chat").hidden) closeChat(); });

  /* ---------- navigation ---------- */
  const morePop = $("#more-pop"), moreBtn = $("#more-btn");
  morePop.innerHTML = [...document.querySelectorAll("#tabs a.more-item")].map(a => `<a href="#${a.dataset.v}" data-v="${a.dataset.v}">${a.querySelector("svg").outerHTML}<span>${a.querySelector(".l-long").innerHTML}</span></a>`).join("");
  const closeMore = () => { morePop.hidden = true; moreBtn.setAttribute("aria-expanded", "false"); };
  moreBtn.onclick = e => { e.stopPropagation(); const open = morePop.hidden; morePop.hidden = !open; moreBtn.setAttribute("aria-expanded", String(open)); };
  morePop.onclick = () => closeMore();
  document.addEventListener("click", e => { if (!morePop.hidden && !e.target.closest("#more-pop, #more-btn")) closeMore(); });

  function route() {
    const v = (location.hash || "#accueil").slice(1);
    if (/^fiche\//.test(v)) { let c = v.slice(6); try { c = decodeURIComponent(c); } catch (e) { /* tel quel */ } openFiche(c); return; }
    if (ficheOpen) hideFiche();
    const ok = document.getElementById("v-" + v) ? v : "accueil";
    document.querySelectorAll("section.view").forEach(s => s.classList.toggle("on", s.id === "v-" + ok));
    document.querySelectorAll("#tabs a, #more-pop a").forEach(a => a.classList.toggle("on", a.dataset.v === ok));
    moreBtn.classList.toggle("on", !!document.querySelector(`#tabs a.more-item[data-v="${ok}"]`));
  }
  window.addEventListener("hashchange", () => {
    const was = ficheOpen;
    route();
    if (was || ficheOpen) return;
    const nav = $("nav.tabs");
    if (getComputedStyle(nav).position === "fixed") { const m = $("main"); if (window.scrollY > m.offsetTop - 10) window.scrollTo({ top: m.offsetTop - 10 }); }
    else if (window.scrollY > nav.offsetTop) window.scrollTo({ top: nav.offsetTop, behavior: "smooth" });
  });
  document.addEventListener("click", e => {
    const n = e.target.closest(".act .n"); if (n) n.classList.toggle("open");
    if (e.target.closest("a")) return;
    const f = e.target.closest(".fold"); if (f) f.classList.toggle("open");
  });
  $("#refresh").onclick = () => load(true).then(() => toast("À jour"));
  document.addEventListener("visibilitychange", () => { if (!document.hidden && D) load(true); });
  setInterval(() => { if (!document.hidden) load(true); }, 5 * 60 * 1000);

  route();
  load(false);
})();
