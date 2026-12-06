/* SpiralGrade games (first draft): Guess the grade, Name the card (fast reveal), Card quiz.
   Pictures: only the user's own scans and photos, from the library on this phone. Wrong answers come from the catalogues (names, years, sets).
   Scores stay on this phone; rankings between players will need the online library. */
(function () {
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const melange = L => { L = [...L]; for (let i = L.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [L[i], L[j]] = [L[j], L[i]]; } return L; };
  const MANCHES = 10, NIVEAUX = ['easy', 'easy', 'easy', 'easy', 'medium', 'medium', 'medium', 'medium', 'hard', 'hard'];
  const JEUX = {
    grading: { court: 'Grade', titre: 'Guess the grade', etiq: 'Grading game', aide: '10 cards. Look at the front and back (tap to zoom), then give your grade. The closer you are, the more points: 100 for the exact grade.' },
    reveal: { court: 'Reveal', titre: 'Name the card', etiq: 'Fast reveal', aide: '10 cards. The card uncovers bit by bit. Pick the right name as fast as you can: up to 100 points per card.' },
    signature: { court: 'Signature', titre: 'Whose signature?', etiq: 'Autographs', aide: '10 signatures of athletes, shown alone. Pick the right name among 4 within 15 s. A right answer is worth up to 100 points: the faster, the more (at least 20). Signatures from Wikimedia Commons.' },
    quiz: { court: 'Quiz', titre: 'Know your cards', etiq: 'Card quiz', aide: '10 cards, name hidden: 4 easy questions (up to 50 points, 15 s), 4 medium (up to 100, 20 s), 2 hard (up to 150, 25 s). The faster the right answer, the more points (at least a fifth). A wrong answer comes with the explanation.' },
  };
  let J = null, urls = [], minuterie = null;
  const url = b => { if (typeof b === 'string') return b; const u = URL.createObjectURL(b); urls.push(u); return u; };
  const liberer = () => { urls.forEach(u => URL.revokeObjectURL(u)); urls = []; clearInterval(minuterie); minuterie = null; };

  /* ---------- scores on this phone ---------- */
  const lireScores = () => { try { return JSON.parse(localStorage.getItem('jeuScores') || '{}'); } catch (e) { return {}; } };
  function noterScore(jeu, pts, type) { const S = lireScores(); (S[jeu] = S[jeu] || []).push({ pts, type: type || '', date: new Date().toISOString() }); try { localStorage.setItem('jeuScores', JSON.stringify(S)); } catch (e) {} }
  /* Ranking: one line per player (best score of the period), shown with the player's nickname.
     Top 10, then the player's own line if it is further down. For now only this phone's scores: the shared ranking comes with the online accounts. */
  const pseudo = () => { try { return localStorage.getItem('pseudo') || ''; } catch (e) { return ''; } };
  function participants(jeu, periode, type) {
    const now = new Date(), debut = periode === 'week' ? new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7)) : periode === 'month' ? new Date(now.getFullYear(), now.getMonth(), 1) : new Date(0);
    const L = (lireScores()[jeu] || []).filter(s => (s.type || '') === (type || '') && new Date(s.date) >= debut);
    if (!L.length) return [];
    const best = L.reduce((m, s) => s.pts > m.pts ? s : m);
    return [{ nom: pseudo() || 'You', pts: best.pts, parties: L.length, moi: true }];
  }
  function classement(jeu, periode, type = J.type) {
    const P = participants(jeu, periode, type).sort((a, b) => b.pts - a.pts);
    if (!P.length) return '<p class="small">No game yet in this period.</p>';
    const ligne = (p, r) => `<li${p.moi ? ' class="moi"' : ''}><b>${r}</b><span>${esc(p.nom)}${p.moi && p.parties ? ` <small>· best of ${p.parties} game${p.parties > 1 ? 's' : ''}</small>` : ''}</span><em>${p.pts} pts</em></li>`;
    const top = P.slice(0, 10), i = P.findIndex(p => p.moi);
    let h = top.map((p, k) => ligne(p, k + 1)).join('');
    if (i >= 10) h += `<li class="ellipse" aria-hidden="true">…</li>` + ligne(P[i], i + 1);
    return `<ol class="classement">${h}</ol>` + (pseudo() ? '' : '<p class="small">Choose a nickname in Account to appear in the rankings.</p>');
  }
  const blocClassement = jeu => `<h2>Ranking · ${esc(libType(J.type))}</h2><div class="seg" id="jClPer" role="group" aria-label="Period"><button type="button" data-per="week" aria-pressed="true">This week</button><button type="button" data-per="month" aria-pressed="false">This month</button><button type="button" data-per="all" aria-pressed="false">All time</button></div><div id="jCl">${classement(jeu, 'week')}</div>`;

  /* ---------- which cards can be used ----------
     Guess the grade: cards graded by our app (or with an official grade). Name the card and the quiz: also the game catalogues
     whose official pictures may be shown (Pokémon, Magic). */
  function pool(jeu, type) {
    if (jeu === 'signature') return (J.sigs || []).filter(x => dansType(x.sport, type)).map(x => ({ id: 'sig-' + x.id, nom: x.nom, cat: x.sport, lg: x.ligue || '', sig: x.url }));
    const C = J.data.cartes.filter(c => dansType(c.cat, type));
    return jeu === 'grading' ? C.filter(c => c.note != null) : C.filter(c => c.nom);
  }
  const catsCatalogue = () => Object.keys(App.JEUX_IMAGES || {});
  /* card types: '' = mixed, 'g:<group>' = a group of the category list (Sports…), 'c:<category>' */
  function groupes() { const G = {}; document.querySelectorAll('#hCat optgroup').forEach(g => { G[g.label] = [...g.querySelectorAll('option')].map(o => o.value || o.textContent); }); return G; }
  const dansType = (cat, type) => !type || (type.startsWith('g:') ? (groupes()[type.slice(2)] || []).includes(cat) : cat === type.slice(2));
  const libType = t => !t ? 'Mixed' : t.slice(2);
  const avecCatalogue = jeu => jeu !== 'grading' && jeu !== 'signature';
  let SIGS = null;
  const ECRAN = () => $('#jeu');
  const RETOUR = '<button type="button" class="retour rond" data-jsortie aria-label="Back"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6"/></svg></button>';

  async function ouvrir(jeu) {
    liberer();
    J = { jeu, type: (J && J.type) || '', data: await App.jeuxDonnees() };
    if (jeu === 'signature') {
      if (!SIGS) { try { SIGS = (await (await fetch('donnees/signatures.json')).json()).signatures; } catch (e) { SIGS = []; } }
      // sports with enough signatures for a game; the best known athletes first (the list is sorted by fame)
      const n = {}; J.sigs = SIGS.filter(x => (n[x.sport] = (n[x.sport] || 0) + 1) <= 60); const tot = {}; SIGS.forEach(x => { tot[x.sport] = (tot[x.sport] || 0) + 1; }); J.sigs = J.sigs.filter(x => tot[x.sport] >= 10);
    }
    App.onglet('jeu', true); intro();
  }
  function intro() {
    liberer(); ECRAN().classList.remove('enJeu');
    const { jeu } = J, dispo = [...new Set([...pool(jeu, '').map(c => c.cat), ...(avecCatalogue(jeu) ? catsCatalogue() : [])].filter(Boolean))];
    const G = groupes(), grp = Object.keys(G).filter(g => G[g].some(c => dispo.includes(c)));
    if (J.type && !(J.type.startsWith('g:') ? grp.includes(J.type.slice(2)) : dispo.includes(J.type.slice(2)))) J.type = '';
    const catImg = catsCatalogue().filter(c => dansType(c, J.type)), n = avecCatalogue(jeu) && catImg.length ? MANCHES : Math.min(MANCHES, pool(jeu, J.type).length);
    const manque = jeu === 'grading' ? 'cards graded by the app (a certified 360 Scan) or with an official grade' : jeu === 'signature' ? 'signatures of this sport' : 'identified cards with a photo';
    ECRAN().innerHTML = `<div class="tete">${RETOUR}<h1>${esc(JEUX[jeu].titre)}</h1></div>
      <p class="small" style="margin:0 0 10px">${esc(JEUX[jeu].aide)}</p>
      <label for="jType">Cards</label><select id="jType"><option value="">Mixed</option>
       <optgroup label="Categories">${grp.map(g => `<option value="g:${esc(g)}"${J.type === 'g:' + g ? ' selected' : ''}>${esc(g)}</option>`).join('')}</optgroup>
       ${grp.map(g => `<optgroup label="${esc(g)}">${G[g].filter(c => dispo.includes(c)).sort().map(c => `<option value="c:${esc(c)}"${J.type === 'c:' + c ? ' selected' : ''}>${esc(c)}</option>`).join('')}</optgroup>`).join('')}</select>
      <div class="barre" style="display:grid;margin-top:16px">${n ? `<button type="button" class="prim" id="jGo">Play · ${n} card${n > 1 ? 's' : ''}</button>` : `<p class="alerte">Not enough cards of this type yet: the game uses the ${manque}. Pick another type or add cards.</p>`}</div>
      ${avecCatalogue(jeu) ? '<p class="small" style="margin-top:10px">Pokémon and Magic cards come from the official catalogues (pictures loaded when online). Other types come from the scanned cards.</p>' : ''}
      ${blocClassement(jeu)}`;
  }

  /* ---------- Rankings screen: every game, one card type at a time (or mixed), never mixed together ---------- */
  function rankings(jeu, type) {
    liberer(); const S = lireScores();
    jeu = jeu || (J && J.jeu) || 'grading';
    const types = [...new Set((S[jeu] || []).map(x => x.type || ''))].filter(Boolean).sort((a, b) => libType(a).localeCompare(libType(b)));
    if (type && !types.includes(type)) type = '';
    J = { ...(J || {}), jeu, type: type || '', rk: true };
    ECRAN().classList.remove('enJeu');
    ECRAN().innerHTML = `<div class="tete">${RETOUR}<h1>Rankings</h1></div>
      <div class="seg rkJeux" id="rkJeu" role="group" aria-label="Game">${['grading', 'reveal', 'quiz', 'signature'].map(k => `<button type="button" data-rkjeu="${k}" aria-pressed="${k === jeu}">${esc(JEUX[k].court)}</button>`).join('')}</div>
      <label for="rkType">Cards</label><select id="rkType"><option value="">Mixed</option>${types.map(t => `<option value="${esc(t)}"${t === type ? ' selected' : ''}>${esc(libType(t))}</option>`).join('')}</select>
      ${blocClassement(jeu)}
      <p class="small" style="margin-top:14px">One line per player: the best score of the period. Scores stay on this phone for now; rankings between players come with the online accounts.</p>`;
    App.onglet('jeu', true);
  }

  /* ---------- a game: 10 cards; in the quiz 4 easy, 4 medium, 2 hard questions ---------- */
  async function demarrer() {
    const go = $('#jGo'); if (go) { go.disabled = true; go.textContent = 'Getting the cards…'; }
    let L = melange(pool(J.jeu, J.type));
    const catImg = avecCatalogue(J.jeu) ? catsCatalogue().filter(c => dansType(c, J.type)) : [];
    if (catImg.length) {
      const propres = J.type ? L : L.slice(0, 3); // mixed: a few scanned cards among catalogue cards
      L = melange([...propres, ...(await App.jeuxCatalogue(catImg, MANCHES * 2 + 4))]);
    }
    J.manches = L; J.i = 0; J.n = 0; J.score = 0; J.detail = []; J.total = Math.min(MANCHES, L.length);
    ECRAN().classList.add('enJeu'); manche();
  }
  /* picture of a card: the user's photo, or the official picture of the catalogue (resolved online) */
  const IMG_CACHE = {};
  async function image(c, k = 0) {
    if (c.imgs) return c.imgs[k] ? url(c.imgs[k]) : null;
    if (c.sig && IMG_CACHE[c.id] === undefined) IMG_CACHE[c.id] = imageSignature(c);
    if (c.sig) return IMG_CACHE[c.id];
    if (IMG_CACHE[c.id] !== undefined) return IMG_CACHE[c.id];
    let u = null;
    try {
      if (c.source === 'magic') u = `https://api.scryfall.com/cards/${encodeURIComponent(c.code.toLowerCase())}/${encodeURIComponent(c.numero)}?format=image&version=normal`;
      if (c.source === 'pokemon') { const r = await fetch(`https://api.tcgdex.net/v2/en/cards/${encodeURIComponent(c.setId + '-' + c.numero)}`); if (r.ok) { const d = await r.json(); if (d.image) u = d.image + '/high.webp'; } }
      if (u) await new Promise((ok, ko) => { const im = new Image(); im.onload = ok; im.onerror = ko; im.src = u; });
    } catch (e) { u = null; }
    return (IMG_CACHE[c.id] = u);
  }
  function entete() {
    return `<div class="tete">${RETOUR}<h1 style="font-size:24px">${esc(JEUX[J.jeu].titre)}</h1><span class="pts">${J.score} pts</span></div><p class="small" style="margin:0">Card ${J.n + 1} of ${J.total}</p>`;
  }
  async function manche() {
    liberer(); if (J.n >= J.total || J.i >= J.manches.length) return fin();
    const c = J.manches[J.i];
    ECRAN().innerHTML = `${entete()}<div class="jeuZone"><p class="small" style="margin:0">Loading the card…</p></div>`;
    const u = await image(c); if (!u) { J.i++; return manche(); } // no picture (offline?): next card
    J.img = u; J.manches.slice(J.i + 1, J.i + 2).forEach(x => image(x)); // the next picture loads meanwhile
    if (J.jeu === 'grading') return mancheGrading(c);
    if (J.jeu === 'signature') return mancheSignature(c);
    if (J.jeu === 'reveal') return mancheReveal(c);
    return mancheQuiz(c);
  }
  function suivant(pts, txt) {
    J.score += pts; J.detail.push(txt);
    // only the right answer (and the wrong pick) stay, so that the explanation and "Next" fit on the screen
    document.querySelectorAll('#jChoix button').forEach(b => { if (!b.classList.contains('bon') && !b.classList.contains('faux')) b.hidden = true; });
    const h = document.querySelector('#jeu .jQuestion'); if (h) h.hidden = true;
    const b = document.createElement('div'); b.className = 'barre'; b.style.display = 'grid';
    b.innerHTML = `<button type="button" class="prim" id="jSuite">${J.n + 1 < J.total ? 'Next card' : 'See the result'}</button>`;
    ECRAN().appendChild(b); $('#jSuite').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    const p = document.querySelector('#jeu .pts'); if (p) p.textContent = `${J.score} pts`;
  }
  /* Timer for the multiple-choice rounds: starts once the picture is shown; a right answer earns from all the points (instant) down to a fifth (last second) */
  const BARRE = '<div class="chrono"><div class="minuteur"><i id="jTemps" style="width:100%"></i></div><span id="jSec"></span></div>';
  function chrono(T, finir) {
    J.T = T; J.t0 = 0; J.repondu = false;
    const maj = () => { const t = performance.now() - J.t0, r = Math.min(1, t / T); const e = $('#jTemps'); if (e) e.style.width = ((1 - r) * 100) + '%'; const s = $('#jSec'); if (s) s.textContent = Math.max(0, (T - t) / 1000).toFixed(0) + ' s'; if (r >= 1) finir(null); };
    const go = () => { if (J.t0 || J.repondu) return; J.t0 = performance.now(); maj(); minuterie = setInterval(maj, 100); };
    const im = document.querySelector('#jeu .jeuZone img');
    if (im && !im.complete) { im.addEventListener('load', go); im.addEventListener('error', go); } else go();
  }
  function arreter() { clearInterval(minuterie); minuterie = null; J.repondu = true; return J.t0 ? Math.min(J.T, performance.now() - J.t0) : 0; }
  const ptsVitesse = (max, t) => Math.round(max * (1 - 0.8 * t / J.T));
  const sec = t => (t / 1000).toFixed(1) + ' s';
  function fin() {
    liberer(); ECRAN().classList.remove('enJeu'); noterScore(J.jeu, J.score, J.type);
    ECRAN().innerHTML = `<div class="tete">${RETOUR}<h1 style="font-size:24px">${esc(JEUX[J.jeu].titre)}</h1></div>
      <div class="jeuZone resultat"><p class="small" style="margin:0">Your score</p><div class="gros">${J.score} pts</div><ul class="small" style="text-align:left;margin:8px 0 0;padding-left:18px">${J.detail.map(d => `<li>${d}</li>`).join('')}</ul></div>
      <div class="barre" style="display:grid"><button type="button" class="prim" id="jGo">Play again</button><button type="button" id="jIntro">Change the cards</button></div>
      ${blocClassement(J.jeu)}`;
  }

  /* ---------- explanations ---------- */
  function fiche(c) {
    const bits = [c.numero ? `card #${esc(c.numero)}${c.total ? '/' + esc(c.total) : ''}` : '', c.serie ? `of ${esc(c.serie)}` : '', c.annee ? `(${esc(c.annee)})` : c.saison ? `(${esc(c.saison)})` : ''].filter(Boolean).join(' ');
    return `<b>${esc(c.nom)}</b>${bits ? ', ' + bits : ''}${c.rarete ? `, rarity ${esc(c.rarete)}` : ''}${c.variante ? `, ${esc(c.variante)}` : ''}.`;
  }
  const AIDE_CHAMP = {
    nom: 'The name is printed at the top of the card.',
    serie: 'The set symbol and the card number at the bottom tell the set.',
    annee: 'The copyright line at the bottom gives the year; the set symbol tells which release it is.',
    saison: 'The copyright line on the card gives the year.',
    rarete: 'The rarity symbol next to the card number (circle, diamond, star) or its colour tells the rarity.',
    numero: 'The number is printed at the bottom of the card.',
    variante: 'Variants differ by foil, border colour or a stamp on the card.',
  };
  function explicationNote(c, v) {
    const S = c.sous && Object.entries(c.sous).filter(([, n]) => n != null), min = S && S.length ? S.reduce((a, b) => (b[1] < a[1] ? b : a)) : null;
    const plus = v > c.note ? 'You graded higher than the scan.' : 'You graded lower than the scan.';
    return `${plus} ${S && S.length ? `Sub-grades: ${S.map(([k, n]) => `${k.toLowerCase()} ${esc(n)}`).join(', ')}.` : ''}${min ? ` The ${min[0].toLowerCase()} (${esc(min[1])}) limits the grade: a card is rarely more than one point above its weakest area.` : ''}${c.defauts && c.defauts.length ? ` Seen: ${c.defauts.map(esc).join('; ')}.` : ''}${c.noteSrc && c.noteSrc !== 'SpiralGrade' ? ` Official grade: ${esc(c.noteSrc)}.` : ''}`;
  }

  /* Guess the grade */
  function mancheGrading(c) {
    const notes = []; for (let v = 1; v <= 10; v += 0.5) notes.push(v);
    ECRAN().innerHTML = `${entete()}
      <div class="jeuZone"><div class="jeuFaces">${c.imgs.map((b, k) => `<button type="button" data-zoom="${k}" aria-label="Zoom on the ${k ? 'back' : 'front'}"><img alt="${k ? 'Back' : 'Front'}" src="${url(b)}"></button>`).join('')}</div>
      <p class="small" style="margin:8px 0 0">Tap a side to zoom. ${esc(c.cat || '')}</p></div>
      <h2>Your grade</h2><div class="notesGrille" id="jNotes">${notes.map(v => `<button type="button" data-n="${v}" aria-pressed="false">${v}</button>`).join('')}</div>
      <div class="barre" style="display:grid"><button type="button" class="prim" id="jValider" disabled>Check</button></div><div id="jRep" aria-live="polite"></div>`;
    J.choisi = null;
  }
  function validerGrading() {
    const c = J.manches[J.i], v = J.choisi, e = Math.abs(v - c.note), pts = Math.max(0, Math.round(100 - 25 * e));
    $('#jValider').remove(); document.querySelectorAll('#jNotes button').forEach(b => { b.disabled = true; if (+b.dataset.n === c.note) b.style.borderColor = 'var(--ok)'; });
    $('#jRep').innerHTML = `<div class="jeuZone"><b>${e === 0 ? 'Exact!' : e <= 0.5 ? 'Very close.' : e <= 1 ? 'Close.' : 'Not quite.'}</b> The grade is <b>${esc(c.note)}</b> (${esc(c.noteSrc)}). You said ${v}: <b>+${pts} pts</b>.${e > 0 ? `<p class="small" style="margin:6px 0 0">${explicationNote(c, v)}</p>` : ''}<span class="small">${esc([c.nom, c.saison, c.serie].filter(Boolean).join(' · '))}</span></div>`;
    suivant(pts, `${esc(c.nom || 'Card')}: you ${v}, grade ${esc(c.note)} → ${pts} pts`);
  }

  /* Name the card: the picture uncovers tile by tile over 12 s (no blurring: official pictures stay as they are).
     The top row (where the name is) uncovers last; the bottom row (artist and copyright) always shows on catalogue pictures. */
  const DUREE = 12000, COL = 5, LIG = 7;
  function choixNoms(c) { return melange([c.nom, ...J.data.leurres(c.cat, 'nom', c.nom, 3, J.data.cartes)]); }
  function mancheReveal(c) {
    const ch = choixNoms(c);
    ECRAN().innerHTML = `${entete()}
      <div class="jeuZone"><div class="revele"><canvas id="jCan" width="300" height="419" aria-label="The card, uncovering"></canvas></div><div class="minuteur"><i id="jTemps" style="width:100%"></i></div></div>
      <h2 class="jQuestion">Who is it?</h2><div class="choix" id="jChoix">${ch.map(n => `<button type="button" data-rep="${esc(n)}">${esc(n)}</button>`).join('')}</div><div id="jRep" aria-live="polite"></div>`;
    const tuiles = []; for (let l = 0; l < LIG; l++) for (let k = 0; k < COL; k++) { if (l === LIG - 1 && !c.imgs) continue; tuiles.push([l, k]); }
    const ordre = [...melange(tuiles.filter(t => t[0] > 0)), ...melange(tuiles.filter(t => t[0] === 0))]; // name row last
    const img = new Image(); img.src = J.img;
    const cv = $('#jCan'), x = cv.getContext('2d'), t0 = performance.now(), tw = cv.width / COL, th = cv.height / LIG;
    const dessiner = () => {
      if (!img.complete || !img.naturalWidth) return;
      const r = Math.min(1, (performance.now() - t0) / DUREE), vus = Math.round(ordre.length * Math.min(1, r * 1.05));
      x.drawImage(img, 0, 0, cv.width, cv.height);
      x.fillStyle = '#121829'; x.strokeStyle = '#232B40';
      ordre.slice(vus).forEach(([l, k]) => { x.fillRect(k * tw, l * th, tw + 1, th + 1); x.strokeRect(k * tw + .5, l * th + .5, tw - 1, th - 1); });
      $('#jTemps').style.width = ((1 - r) * 100) + '%';
      if (r >= 1) repondreReveal(null);
    };
    J.t0 = t0; minuterie = setInterval(dessiner, 150); img.onload = dessiner;
  }
  function repondreReveal(n) {
    if (!minuterie) return; const c = J.manches[J.i], r = Math.min(1, (performance.now() - J.t0) / DUREE);
    clearInterval(minuterie); minuterie = null;
    const cv = $('#jCan'); const img = new Image(); img.onload = () => cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); img.src = J.img;
    const bon = n === c.nom, pts = bon ? Math.max(10, Math.round(100 * (1 - r))) : 0;
    document.querySelectorAll('#jChoix button').forEach(b => { b.disabled = true; if (b.dataset.rep === c.nom) b.classList.add('bon'); else if (b.dataset.rep === n) b.classList.add('faux'); });
    $('#jRep').innerHTML = `<div class="jeuZone">${n === null ? 'Time is up.' : bon ? `Right, in ${(r * DUREE / 1000).toFixed(1)} s.` : 'Not this one.'} <b>+${pts} pts</b>.
      <p class="small" style="margin:6px 0 0">It is ${fiche(c)}${!bon ? ' ' + esc(AIDE_CHAMP.nom) : ''}</p></div>`;
    suivant(pts, `${esc(c.nom)}: ${bon ? (r * DUREE / 1000).toFixed(1) + ' s' : 'missed'} → ${pts} pts`);
  }

  /* Signature picture from Commons. Some are scans of documents with the name typed next to it: the text is read on the phone
     and such a signature is skipped when the name can be read. */
  async function imageSignature(c) {
    const u = c.sig; // direct file address on upload.wikimedia.org (allows reading the picture on the phone)
    try {
      const im = new Image(); im.crossOrigin = 'anonymous';
      await new Promise((ok, ko) => { im.onload = ok; im.onerror = ko; im.src = u; });
      if (window.Lecture && Lecture.texte) {
        const cv = document.createElement('canvas'); cv.width = im.naturalWidth; cv.height = im.naturalHeight; const x = cv.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, cv.width, cv.height); x.drawImage(im, 0, 0);
        const lu = Lecture._norm(await Lecture.texte(cv)).split(/[^a-z]+/).filter(m => m.length >= 4);
        const mots = Lecture._norm(c.nom).split(/[^a-z]+/).filter(m => m.length >= 4);
        if (mots.some(m => lu.some(t => Lecture._lev(t, m) <= 1))) return null; // the name is printed: too easy
      }
      return u;
    } catch (e) { return null; }
  }

  /* Whose signature? The signature alone, on white, 4 names of the same sport */
  function mancheSignature(c) {
    // same discipline first (a boxer among boxers, not among wrestlers), then the same sport
    const disc = l => String(l || '').split(' – ')[0];
    const memes = c.lg ? melange([...new Set((J.sigs || []).filter(x => x.nom !== c.nom && x.sport === c.cat && disc(x.ligue) === disc(c.lg)).map(x => x.nom))]) : [];
    const autres = [...new Set([...memes, ...melange([...new Set((J.sigs || []).filter(x => x.nom !== c.nom && x.sport === c.cat).map(x => x.nom))])])];
    const plus = autres.length >= 3 ? [] : melange([...new Set((J.sigs || []).filter(x => x.nom !== c.nom && x.sport !== c.cat).map(x => x.nom))]);
    const ch = melange([c.nom, ...[...autres, ...plus].slice(0, 3)]);
    ECRAN().innerHTML = `${entete()}
      <div class="jeuZone"><div class="signature"><img alt="A signature" src="${esc(J.img)}"></div>${BARRE}</div>
      <h2 class="jQuestion">Whose signature is this?</h2><div class="choix" id="jChoix">${ch.map(n => `<button type="button" data-rep="${esc(n)}">${esc(n)}</button>`).join('')}</div><div id="jRep" aria-live="polite"></div>`;
    chrono(15000, repondreSignature);
  }
  function repondreSignature(n) {
    if (J.repondu) return; const t = arreter();
    const c = J.manches[J.i], bon = n === c.nom, pts = bon ? ptsVitesse(100, t) : 0;
    document.querySelectorAll('#jChoix button').forEach(b => { b.disabled = true; if (b.dataset.rep === c.nom) b.classList.add('bon'); else if (b.dataset.rep === n) b.classList.add('faux'); });
    $('#jRep').innerHTML = `<div class="jeuZone">${n === null ? 'Time is up.' : bon ? `Right, in ${sec(t)}.` : 'Not this one.'} It is the signature of <b>${esc(c.nom)}</b> (${esc(c.cat)}): <b>+${pts} pts</b>.</div>`;
    suivant(pts, `${esc(c.nom)}: ${bon ? sec(t) : n === null ? 'time up' : 'wrong'} → ${pts} pts`);
  }

  /* Card quiz: the card is shown with its name hidden; one question per card, easy / medium / hard */
  const ESTJEU = c => /pok|magic|yu-gi|lorcana|tcg|one piece|digimon|dragon|gundam|weiss|union|flesh|riftbound|star wars: unl/i.test(c.cat || '');
  const QUESTIONS = {
    easy: [['nom', c => ESTJEU(c) ? 'Which card is this?' : 'Which player is this?']],
    medium: [['serie', () => 'Which set is this card from?'], ['annee', () => 'In which year did this card come out?']],
    hard: [['rarete', () => 'What is the rarity of this card?'], ['variante', () => 'Which variant or parallel is this (for example Prizm Orange Ice)?']],
  };
  const PTS = { easy: 50, medium: 100, hard: 150 }, DELAI = { easy: 15000, medium: 20000, hard: 25000 };
  /* What must be hidden on the card for each question, and which questions can be fair.
     Magic (Scryfall rules): the artist and copyright line at the bottom must never be covered, so no question whose answer is printed there
     (year, number, and on recent cards set code and rarity letter); the set symbol, which shows the rarity by its colour, can be covered. */
  function jouable(c, champ) {
    if (c.source !== 'magic') return true;
    if (champ === 'annee' || champ === 'saison' || champ === 'numero') return false;
    if (champ === 'rarete' && c.annee >= 2015) return false; // the rarity letter is printed at the bottom (the set code only gives a hint)
    return true;
  }
  function caches(c, champ) {
    const L = ['nom'];
    if (c.source === 'magic') { if (champ === 'rarete' || champ === 'serie') L.push('symbole'); }
    else if (champ !== 'nom') L.push('bas'); // year, number, rarity symbol and set code are at the bottom
    return L;
  }
  function question(c) {
    const v = NIVEAUX[J.n] || 'medium', niveaux = v === 'hard' ? ['hard', 'medium', 'easy'] : v === 'medium' ? ['medium', 'easy', 'hard'] : ['easy', 'medium'];
    for (const niv of niveaux) for (const [champ, q] of melange(QUESTIONS[niv])) {
      if (!c[champ]) continue;
      if (!jouable(c, champ)) continue;
      const faux = J.data.leurres(c.cat, champ, c[champ], 3, J.data.cartes); if (faux.length < 2) continue;
      return { niv, champ, q: q(c), choix: melange([String(c[champ]), ...faux.map(String)]), bon: String(c[champ]) };
    }
    return { niv: 'easy', champ: 'nom', q: 'Which card is this?', choix: choixNoms(c), bon: c.nom };
  }
  function mancheQuiz(c) {
    const Q = question(c); J.q = Q;
    ECRAN().innerHTML = `${entete()}
      <div class="jeuZone"><div class="cache"><img alt="The card, partly hidden" src="${esc(J.img)}">${caches(c, Q.champ).map(k => `<div class="masque m-${k}">${k === 'nom' ? 'name hidden' : k === 'bas' ? 'hidden' : ''}</div>`).join('')}</div>${BARRE}</div>
      <h2 class="jQuestion"><span class="niv niv-${Q.niv}">${{ easy: 'Easy', medium: 'Medium', hard: 'Hard' }[Q.niv]} · up to ${PTS[Q.niv]}</span>${esc(Q.q)}</h2>
      <div class="choix" id="jChoix">${Q.choix.map(n => `<button type="button" data-rep="${esc(n)}">${esc(n)}</button>`).join('')}</div><div id="jRep" aria-live="polite"></div>`;
    chrono(DELAI[Q.niv], repondreQuiz);
  }
  function repondreQuiz(n) {
    if (J.repondu) return; const t = arreter();
    const c = J.manches[J.i], Q = J.q, bon = n === Q.bon, pts = bon ? ptsVitesse(PTS[Q.niv], t) : 0;
    document.querySelectorAll('#jChoix button').forEach(b => { b.disabled = true; if (b.dataset.rep === Q.bon) b.classList.add('bon'); else if (b.dataset.rep === n) b.classList.add('faux'); });
    document.querySelectorAll('.cache .masque').forEach(e => e.remove());
    $('#jRep').innerHTML = `<div class="jeuZone">${bon ? `Right, in ${sec(t)}.` : `${n === null ? 'Time is up' : 'Not this one'}: the answer is <b>${esc(Q.bon)}</b>.`} <b>+${pts} pts</b>.
      <p class="small" style="margin:6px 0 0">It is ${fiche(c)}${!bon ? ' ' + esc(AIDE_CHAMP[Q.champ] || '') : ''}</p></div>`;
    suivant(pts, `${esc(c.nom)} (${Q.niv}): ${bon ? sec(t) : n === null ? 'time up' : 'wrong'} → ${pts} pts`);
  }

  /* ---------- zoom on a side ---------- */
  function zoom(k) {
    const c = J.manches[J.i], v = document.createElement('div'); let z = 1;
    v.className = 'zoomVue'; v.innerHTML = `<div class="zBar"><button type="button" data-z="-1" aria-label="Zoom out">−</button><button type="button" data-z="1" aria-label="Zoom in">+</button><button type="button" data-z="0">Close</button></div><img alt="${k ? 'Back' : 'Front'}, zoomed" src="${url(c.imgs[k])}" style="width:100%">`;
    v.onclick = e => { const b = e.target.closest('[data-z]'); if (!b) return; const d = +b.dataset.z; if (!d) return v.remove(); z = Math.max(1, Math.min(4, z + d)); v.querySelector('img').style.width = (z * 100) + '%'; };
    document.body.appendChild(v);
  }

  /* ---------- clicks ---------- */
  document.addEventListener('click', e => {
    const t = e.target;
    const g = t.closest('[data-jeu]'); if (g) return ouvrir(g.dataset.jeu);
    if (t.closest('#btnRankings')) return rankings();
    const rj = t.closest('[data-rkjeu]'); if (rj) return rankings(rj.dataset.rkjeu, J.type);
    if (!t.closest('#jeu')) return;
    if (t.closest('[data-jsortie]')) { liberer(); return App.onglet('games'); }
    const pe = t.closest('#jClPer [data-per]'); if (pe) { document.querySelectorAll('#jClPer button').forEach(b => b.setAttribute('aria-pressed', b === pe)); $('#jCl').innerHTML = classement(J.jeu, pe.dataset.per); return; }
    if (t.closest('#jGo')) return demarrer();
    if (t.closest('#jIntro')) return intro();
    if (t.closest('#jSuite')) { J.i++; J.n++; return manche(); }
    const zm = t.closest('[data-zoom]'); if (zm) return zoom(+zm.dataset.zoom);
    const no = t.closest('#jNotes [data-n]'); if (no && !no.disabled) { J.choisi = +no.dataset.n; document.querySelectorAll('#jNotes button').forEach(b => b.setAttribute('aria-pressed', b === no)); $('#jValider').disabled = false; return; }
    if (t.closest('#jValider')) return validerGrading();
    const rp = t.closest('#jChoix [data-rep]'); if (rp && !rp.disabled) return J.jeu === 'reveal' ? repondreReveal(rp.dataset.rep) : J.jeu === 'signature' ? repondreSignature(rp.dataset.rep) : repondreQuiz(rp.dataset.rep);
  });
  document.addEventListener('change', e => { if (e.target.id === 'jType') { J.type = e.target.value; intro(); } if (e.target.id === 'rkType') rankings(J.jeu, e.target.value); });
  // leaving the game screen stops the timer
  const ec = document.getElementById('jeu');
  if (ec) new MutationObserver(() => { if (ec.hidden) { clearInterval(minuterie); minuterie = null; document.querySelectorAll('.zoomVue').forEach(v => v.remove()); } }).observe(ec, { attributes: true, attributeFilter: ['hidden'] });
})();
