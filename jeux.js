/* SpiralGrade games (first draft): Guess the grade, Name the card (fast reveal), Card quiz.
   Pictures: only the user's own scans and photos, from the library on this phone. Wrong answers come from the catalogues (names, years, sets).
   Scores stay on this phone; rankings between players will need the online library. */
(function () {
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const melange = L => { L = [...L]; for (let i = L.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [L[i], L[j]] = [L[j], L[i]]; } return L; };
  const MANCHES = 5;
  const JEUX = {
    grading: { titre: 'Guess the grade', etiq: 'Grading game', aide: 'Look at the front and back (tap to zoom), then give your grade. The closer you are, the more points: 100 for the exact grade.' },
    reveal: { titre: 'Name the card', etiq: 'Fast reveal', aide: 'The card uncovers bit by bit. Pick the right name as fast as you can: up to 100 points per card.' },
    quiz: { titre: 'Know your cards', etiq: 'Card quiz', aide: 'A card is shown with its name hidden. Answer the question: easy 50 points, medium 100, hard 150. A wrong answer comes with the explanation.' },
  };
  let J = null, urls = [], minuterie = null;
  const url = b => { if (typeof b === 'string') return b; const u = URL.createObjectURL(b); urls.push(u); return u; };
  const liberer = () => { urls.forEach(u => URL.revokeObjectURL(u)); urls = []; clearInterval(minuterie); minuterie = null; };

  /* ---------- scores on this phone ---------- */
  const lireScores = () => { try { return JSON.parse(localStorage.getItem('jeuScores') || '{}'); } catch (e) { return {}; } };
  function noterScore(jeu, pts, cat) { const S = lireScores(); (S[jeu] = S[jeu] || []).push({ pts, cat: cat || '', date: new Date().toISOString() }); try { localStorage.setItem('jeuScores', JSON.stringify(S)); } catch (e) {} }
  function classement(jeu, periode) {
    const now = new Date(), debut = periode === 'week' ? new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7)) : periode === 'month' ? new Date(now.getFullYear(), now.getMonth(), 1) : new Date(0);
    const L = (lireScores()[jeu] || []).filter(s => new Date(s.date) >= debut).sort((a, b) => b.pts - a.pts).slice(0, 10);
    return L.length ? `<ol class="classement">${L.map((s, i) => `<li><b>${i + 1}</b><span>You · ${esc(new Date(s.date).toLocaleDateString())}${s.cat ? ' · ' + esc(s.cat) : ''}</span><em>${s.pts} pts</em></li>`).join('')}</ol>`
      : '<p class="small">No game yet in this period.</p>';
  }
  const blocClassement = jeu => `<h2>Ranking</h2><div class="seg" id="jClPer" role="group" aria-label="Period"><button type="button" data-per="week" aria-pressed="true">This week</button><button type="button" data-per="month" aria-pressed="false">This month</button><button type="button" data-per="all" aria-pressed="false">All time</button></div><div id="jCl">${classement(jeu, 'week')}</div>`;

  /* ---------- which cards can be used ----------
     Guess the grade: cards graded by our app (or with an official grade). Name the card and the quiz: also the game catalogues
     whose official pictures may be shown (Pokémon, Magic). */
  function pool(jeu, cat) {
    const C = J.data.cartes.filter(c => !cat || c.cat === cat);
    return jeu === 'grading' ? C.filter(c => c.note != null) : C.filter(c => c.nom);
  }
  const catsCatalogue = () => Object.keys(App.JEUX_IMAGES || {});
  const avecCatalogue = jeu => jeu !== 'grading';
  const ECRAN = () => $('#jeu');
  const RETOUR = '<button type="button" class="retour rond" data-jsortie aria-label="Back"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6"/></svg></button>';

  async function ouvrir(jeu) {
    liberer();
    J = { jeu, cat: '', diff: 'mixed', data: await App.jeuxDonnees() };
    App.onglet('jeu', true); intro();
  }
  function intro() {
    liberer();
    const { jeu } = J, cats = [...new Set([...pool(jeu, '').map(c => c.cat), ...(avecCatalogue(jeu) ? catsCatalogue() : [])].filter(Boolean))].sort();
    const n = avecCatalogue(jeu) && (!J.cat || catsCatalogue().includes(J.cat)) ? MANCHES : pool(jeu, J.cat).length;
    if (J.cat && !cats.includes(J.cat)) J.cat = '';
    const manque = jeu === 'grading' ? 'cards with a grade (a certified 360 Scan, or an official grade entered on the card)' : 'identified cards with a photo (player or character filled in)';
    ECRAN().innerHTML = `<div class="tete">${RETOUR}<h1>${esc(JEUX[jeu].titre)}</h1></div>
      <p class="small" style="margin:0 0 10px">${esc(JEUX[jeu].aide)}</p>
      <h2>Cards</h2><div class="chips" id="jCats" role="group" aria-label="Card type"><button type="button" data-cat="" aria-pressed="${!J.cat}">All mixed</button>${cats.map(c => `<button type="button" data-cat="${esc(c)}" aria-pressed="${J.cat === c}">${esc(c)}</button>`).join('')}</div>
      ${jeu === 'quiz' ? `<h2>Level</h2><div class="seg" id="jDiff" role="group" aria-label="Level">${[['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard'], ['mixed', 'Mixed']].map(([k, l]) => `<button type="button" data-diff="${k}" aria-pressed="${J.diff === k}">${l}</button>`).join('')}</div>` : ''}
      <div class="barre" style="display:grid;margin-top:16px">${n ? `<button type="button" class="prim" id="jGo">Play · ${Math.min(MANCHES, n)} card${Math.min(MANCHES, n) > 1 ? 's' : ''}</button>` : `<p class="alerte">Not enough cards to play: the game uses the ${manque} of your library. Add cards, then come back.</p>`}</div>
      ${avecCatalogue(jeu) ? '<p class="small" style="margin-top:10px">Pokémon and Magic cards come from the official catalogues (pictures loaded when online). Other cards come from your library.</p>' : ''}
      ${blocClassement(jeu)}`;
  }

  /* ---------- a game ---------- */
  async function demarrer() {
    const go = $('#jGo'); if (go) { go.disabled = true; go.textContent = 'Getting the cards…'; }
    let L = melange(pool(J.jeu, J.cat));
    if (avecCatalogue(J.jeu) && (!J.cat || catsCatalogue().includes(J.cat))) {
      const k = J.cat ? MANCHES * 2 : MANCHES * 2 - Math.min(L.length, 2);
      const cat = await App.jeuxCatalogue(J.cat ? [J.cat] : null, k + 4);
      L = melange([...(J.cat ? L.filter(c => c.cat === J.cat) : L.slice(0, 2)), ...cat]);
    }
    J.manches = L; J.i = 0; J.n = 0; J.score = 0; J.detail = []; J.total = Math.min(MANCHES, L.length);
    manche();
  }
  /* picture of a card: the user's photo, or the official picture of the catalogue (resolved online) */
  const IMG_CACHE = {};
  async function image(c, k = 0) {
    if (c.imgs) return c.imgs[k] ? url(c.imgs[k]) : null;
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
    if (J.jeu === 'reveal') return mancheReveal(c);
    return mancheQuiz(c);
  }
  function suivant(pts, txt) {
    J.score += pts; J.detail.push(txt);
    const b = document.createElement('div'); b.className = 'barre'; b.style.display = 'grid';
    b.innerHTML = `<button type="button" class="prim" id="jSuite">${J.n + 1 < J.total ? 'Next card' : 'See the result'}</button>`;
    ECRAN().appendChild(b); $('#jSuite').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    const p = document.querySelector('#jeu .pts'); if (p) p.textContent = `${J.score} pts`;
  }
  function fin() {
    liberer(); noterScore(J.jeu, J.score, J.cat);
    ECRAN().innerHTML = `<div class="tete">${RETOUR}<h1 style="font-size:24px">${esc(JEUX[J.jeu].titre)}</h1></div>
      <div class="jeuZone resultat"><p class="small" style="margin:0">Your score</p><div class="gros">${J.score} pts</div><ul class="small" style="text-align:left;margin:8px 0 0;padding-left:18px">${J.detail.map(d => `<li>${d}</li>`).join('')}</ul></div>
      <div class="barre" style="display:grid"><button type="button" class="prim" id="jGo">Play again</button><button type="button" id="jIntro">Change cards or level</button></div>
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
      <h2>Who is it?</h2><div class="choix" id="jChoix">${ch.map(n => `<button type="button" data-rep="${esc(n)}">${esc(n)}</button>`).join('')}</div><div id="jRep" aria-live="polite"></div>`;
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

  /* Card quiz: the card is shown with its name hidden; one question per card, easy / medium / hard */
  const ESTJEU = c => /pok|magic|yu-gi|lorcana|tcg|one piece|digimon|dragon|gundam|weiss|union|flesh|riftbound|star wars: unl/i.test(c.cat || '');
  const QUESTIONS = {
    easy: [['nom', c => ESTJEU(c) ? 'Which card is this?' : 'Which player is this?']],
    medium: [['serie', () => 'Which set is this card from?'], ['annee', () => 'In which year did this card come out?']],
    hard: [['rarete', () => 'What is the rarity of this card?'], ['numero', () => 'What is the card number in its set?'], ['variante', () => 'Which variant or insert is this?']],
  };
  const PTS = { easy: 50, medium: 100, hard: 150 };
  function question(c) {
    const niveaux = J.diff === 'mixed' ? melange(['easy', 'medium', 'hard']) : [J.diff, 'medium', 'easy'];
    for (const niv of niveaux) for (const [champ, q] of melange(QUESTIONS[niv])) {
      if (!c[champ]) continue;
      if (champ === 'numero' && c.source === 'magic' && c.annee < 2008) continue; // old Magic cards have no printed number
      const faux = J.data.leurres(c.cat, champ, c[champ], 3, J.data.cartes); if (faux.length < 2) continue;
      return { niv, champ, q: q(c), choix: melange([String(c[champ]), ...faux.map(String)]), bon: String(c[champ]) };
    }
    return { niv: 'easy', champ: 'nom', q: 'Which card is this?', choix: choixNoms(c), bon: c.nom };
  }
  function mancheQuiz(c) {
    const Q = question(c); J.q = Q;
    ECRAN().innerHTML = `${entete()}
      <div class="jeuZone"><div class="cache"><img alt="The card, name hidden" src="${esc(J.img)}"><div class="bandeH">name hidden</div></div></div>
      <p class="small" style="margin:0">${{ easy: 'Easy', medium: 'Medium', hard: 'Hard' }[Q.niv]} · ${PTS[Q.niv]} points</p><h2 style="margin-top:6px">${esc(Q.q)}</h2>
      <div class="choix" id="jChoix">${Q.choix.map(n => `<button type="button" data-rep="${esc(n)}">${esc(n)}</button>`).join('')}</div><div id="jRep" aria-live="polite"></div>`;
  }
  function repondreQuiz(n) {
    const c = J.manches[J.i], Q = J.q, bon = n === Q.bon, pts = bon ? PTS[Q.niv] : 0;
    document.querySelectorAll('#jChoix button').forEach(b => { b.disabled = true; if (b.dataset.rep === Q.bon) b.classList.add('bon'); else if (b.dataset.rep === n) b.classList.add('faux'); });
    document.querySelectorAll('.cache .bandeH').forEach(e => e.remove());
    $('#jRep').innerHTML = `<div class="jeuZone">${bon ? 'Right!' : `Not this one: the answer is <b>${esc(Q.bon)}</b>.`} <b>+${pts} pts</b>.
      <p class="small" style="margin:6px 0 0">It is ${fiche(c)}${!bon ? ' ' + esc(AIDE_CHAMP[Q.champ] || '') : ''}</p></div>`;
    suivant(pts, `${esc(c.nom)} (${Q.niv}): ${bon ? 'right' : 'wrong'} → ${pts} pts`);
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
    if (!t.closest('#jeu')) return;
    if (t.closest('[data-jsortie]')) { liberer(); return App.onglet('games'); }
    const ca = t.closest('#jCats [data-cat]'); if (ca) { J.cat = ca.dataset.cat; return intro(); }
    const di = t.closest('#jDiff [data-diff]'); if (di) { J.diff = di.dataset.diff; return intro(); }
    const pe = t.closest('#jClPer [data-per]'); if (pe) { document.querySelectorAll('#jClPer button').forEach(b => b.setAttribute('aria-pressed', b === pe)); $('#jCl').innerHTML = classement(J.jeu, pe.dataset.per); return; }
    if (t.closest('#jGo')) return demarrer();
    if (t.closest('#jIntro')) return intro();
    if (t.closest('#jSuite')) { J.i++; J.n++; return manche(); }
    const zm = t.closest('[data-zoom]'); if (zm) return zoom(+zm.dataset.zoom);
    const no = t.closest('#jNotes [data-n]'); if (no && !no.disabled) { J.choisi = +no.dataset.n; document.querySelectorAll('#jNotes button').forEach(b => b.setAttribute('aria-pressed', b === no)); $('#jValider').disabled = false; return; }
    if (t.closest('#jValider')) return validerGrading();
    const rp = t.closest('#jChoix [data-rep]'); if (rp && !rp.disabled) return J.jeu === 'reveal' ? repondreReveal(rp.dataset.rep) : repondreQuiz(rp.dataset.rep);
  });
  // leaving the game screen stops the timer
  const ec = document.getElementById('jeu');
  if (ec) new MutationObserver(() => { if (ec.hidden) { clearInterval(minuterie); minuterie = null; document.querySelectorAll('.zoomVue').forEach(v => v.remove()); } }).observe(ec, { attributes: true, attributeFilter: ['hidden'] });
})();
