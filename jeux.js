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
    quiz: { titre: 'Know your cards', etiq: 'Card quiz', aide: 'The name on the card is hidden. Answer the question: easy 50 points, medium 100, hard 150.' },
  };
  let J = null, urls = [], minuterie = null;
  const url = b => { const u = URL.createObjectURL(b); urls.push(u); return u; };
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

  /* ---------- which cards can be used ---------- */
  function pool(jeu, cat) {
    const C = J.data.cartes.filter(c => !cat || c.cat === cat);
    return jeu === 'grading' ? C.filter(c => c.note != null) : C.filter(c => c.nom);
  }
  const ECRAN = () => $('#jeu');
  const RETOUR = '<button type="button" class="retour rond" data-jsortie aria-label="Back"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6"/></svg></button>';

  async function ouvrir(jeu) {
    liberer();
    J = { jeu, cat: '', diff: 'mixed', data: await App.jeuxDonnees() };
    App.onglet('jeu', true); intro();
  }
  function intro() {
    liberer();
    const { jeu } = J, cats = [...new Set(pool(jeu, '').map(c => c.cat).filter(Boolean))].sort(), n = pool(jeu, J.cat).length;
    if (J.cat && !cats.includes(J.cat)) J.cat = '';
    const manque = jeu === 'grading' ? 'cards with a grade (a certified 360 Scan, or an official grade entered on the card)' : 'identified cards with a photo (player or character filled in)';
    ECRAN().innerHTML = `<div class="tete">${RETOUR}<h1>${esc(JEUX[jeu].titre)}</h1></div>
      <p class="small" style="margin:0 0 10px">${esc(JEUX[jeu].aide)}</p>
      <h2>Cards</h2><div class="chips" id="jCats" role="group" aria-label="Card type"><button type="button" data-cat="" aria-pressed="${!J.cat}">All mixed</button>${cats.map(c => `<button type="button" data-cat="${esc(c)}" aria-pressed="${J.cat === c}">${esc(c)}</button>`).join('')}</div>
      ${jeu === 'quiz' ? `<h2>Level</h2><div class="seg" id="jDiff" role="group" aria-label="Level">${[['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard'], ['mixed', 'Mixed']].map(([k, l]) => `<button type="button" data-diff="${k}" aria-pressed="${J.diff === k}">${l}</button>`).join('')}</div>` : ''}
      <div class="barre" style="display:grid;margin-top:16px">${n ? `<button type="button" class="prim" id="jGo">Play · ${Math.min(MANCHES, n)} card${Math.min(MANCHES, n) > 1 ? 's' : ''}</button>` : `<p class="alerte">Not enough cards to play: the game uses the ${manque} of your library. Add cards, then come back.</p>`}</div>
      ${blocClassement(jeu)}`;
  }

  /* ---------- a game ---------- */
  function demarrer() {
    J.manches = melange(pool(J.jeu, J.cat)).slice(0, MANCHES); J.i = 0; J.score = 0; J.detail = [];
    manche();
  }
  function entete() {
    return `<div class="tete">${RETOUR}<h1 style="font-size:24px">${esc(JEUX[J.jeu].titre)}</h1><span class="pts">${J.score} pts</span></div><p class="small" style="margin:0">Card ${J.i + 1} of ${J.manches.length}</p>`;
  }
  function manche() {
    liberer(); if (J.i >= J.manches.length) return fin();
    const c = J.manches[J.i];
    if (J.jeu === 'grading') return mancheGrading(c);
    if (J.jeu === 'reveal') return mancheReveal(c);
    return mancheQuiz(c);
  }
  function suivant(pts, txt) {
    J.score += pts; J.detail.push(txt);
    const b = document.createElement('div'); b.className = 'barre'; b.style.display = 'grid';
    b.innerHTML = `<button type="button" class="prim" id="jSuite">${J.i + 1 < J.manches.length ? 'Next card' : 'See the result'}</button>`;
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
    $('#jRep').innerHTML = `<div class="jeuZone"><b>${e === 0 ? 'Exact!' : e <= 0.5 ? 'Very close.' : e <= 1 ? 'Close.' : 'Not quite.'}</b> The grade is <b>${esc(c.note)}</b> (${esc(c.noteSrc)}). You said ${v}: <b>+${pts} pts</b>.<br><span class="small">${esc([c.nom, c.saison, c.serie].filter(Boolean).join(' · '))}</span></div>`;
    suivant(pts, `${esc(c.nom || 'Card')}: you ${v}, grade ${esc(c.note)} → ${pts} pts`);
  }

  /* Name the card: the picture sharpens over 12 s */
  const DUREE = 12000;
  function choixNoms(c) { return melange([c.nom, ...J.data.leurres(c.cat, 'nom', c.nom, 3, J.data.cartes)]); }
  function mancheReveal(c) {
    const ch = choixNoms(c);
    ECRAN().innerHTML = `${entete()}
      <div class="jeuZone"><div class="revele"><canvas id="jCan" width="252" height="352" aria-label="The card, uncovering"></canvas></div><div class="minuteur"><i id="jTemps" style="width:100%"></i></div></div>
      <h2>Who is it?</h2><div class="choix" id="jChoix">${ch.map(n => `<button type="button" data-rep="${esc(n)}">${esc(n)}</button>`).join('')}</div><div id="jRep" aria-live="polite"></div>`;
    const img = new Image(); img.src = url(c.imgs[0]); const cv = $('#jCan'), x = cv.getContext('2d'), t0 = performance.now();
    const petit = document.createElement('canvas'), px = petit.getContext('2d');
    const dessiner = () => {
      if (!img.complete || !img.naturalWidth) return;
      const r = Math.min(1, (performance.now() - t0) / DUREE), cote = Math.max(3, Math.round(3 + 70 * r * r)); // blocks get smaller
      petit.width = cote; petit.height = Math.round(cote * 352 / 252); px.drawImage(img, 0, 0, petit.width, petit.height);
      x.imageSmoothingEnabled = r > 0.97; x.drawImage(petit, 0, 0, cv.width, cv.height);
      if (r >= 0.97) x.drawImage(img, 0, 0, cv.width, cv.height);
      $('#jTemps').style.width = ((1 - r) * 100) + '%';
      if (r >= 1) repondreReveal(null);
    };
    J.t0 = t0; minuterie = setInterval(dessiner, 120); img.onload = dessiner;
  }
  function repondreReveal(n) {
    if (!minuterie && n !== null) return; const c = J.manches[J.i], r = Math.min(1, (performance.now() - J.t0) / DUREE);
    clearInterval(minuterie); minuterie = null;
    const cv = $('#jCan'); const img = new Image(); img.onload = () => cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); img.src = url(c.imgs[0]);
    const bon = n === c.nom, pts = bon ? Math.max(10, Math.round(100 * (1 - r))) : 0;
    document.querySelectorAll('#jChoix button').forEach(b => { b.disabled = true; if (b.dataset.rep === c.nom) b.classList.add('bon'); else if (b.dataset.rep === n) b.classList.add('faux'); });
    $('#jRep').innerHTML = `<div class="jeuZone">${n === null ? 'Time is up.' : bon ? `Right, in ${(r * DUREE / 1000).toFixed(1)} s.` : 'Not this one.'} It is <b>${esc(c.nom)}</b>${c.saison || c.serie ? ' · ' + esc([c.saison, c.serie].filter(Boolean).join(' ')) : ''}: <b>+${pts} pts</b>.</div>`;
    suivant(pts, `${esc(c.nom)}: ${bon ? (r * DUREE / 1000).toFixed(1) + ' s' : 'missed'} → ${pts} pts`);
  }

  /* Card quiz: name hidden, one question per card */
  const QUESTIONS = {
    easy: [['nom', c => c.cat === 'Pokémon' || /magic|yu-gi|lorcana|tcg|one piece|digimon|dragon/i.test(c.cat) ? 'Which card is this?' : 'Which player is this?']],
    medium: [['saison', () => 'Which year or season is this card from?'], ['serie', () => 'Which set is this card from?']],
    hard: [['numero', () => 'What is the card number?'], ['variante', () => 'Which variant or insert is this?']],
  };
  const PTS = { easy: 50, medium: 100, hard: 150 };
  function question(c) {
    const niveaux = J.diff === 'mixed' ? melange(['easy', 'medium', 'hard']) : [J.diff, 'medium', 'easy'];
    for (const niv of niveaux) for (const [champ, q] of melange(QUESTIONS[niv])) {
      if (!c[champ]) continue; const faux = J.data.leurres(c.cat, champ, c[champ], 3, J.data.cartes); if (faux.length < 2) continue;
      return { niv, champ, q: q(c), choix: melange([String(c[champ]), ...faux]), bon: String(c[champ]) };
    }
    return { niv: 'easy', champ: 'nom', q: 'Which card is this?', choix: choixNoms(c), bon: c.nom };
  }
  function mancheQuiz(c) {
    const Q = question(c); J.q = Q;
    ECRAN().innerHTML = `${entete()}
      <div class="jeuZone"><div class="cache"><img alt="The card, name hidden" src="${url(c.imgs[0])}"><div class="bandeH">name hidden</div><div class="bandeB">name hidden</div></div></div>
      <p class="small" style="margin:0">${{ easy: 'Easy', medium: 'Medium', hard: 'Hard' }[Q.niv]} · ${PTS[Q.niv]} points</p><h2 style="margin-top:6px">${esc(Q.q)}</h2>
      <div class="choix" id="jChoix">${Q.choix.map(n => `<button type="button" data-rep="${esc(n)}">${esc(n)}</button>`).join('')}</div><div id="jRep" aria-live="polite"></div>`;
  }
  function repondreQuiz(n) {
    const c = J.manches[J.i], Q = J.q, bon = n === Q.bon, pts = bon ? PTS[Q.niv] : 0;
    document.querySelectorAll('#jChoix button').forEach(b => { b.disabled = true; if (b.dataset.rep === Q.bon) b.classList.add('bon'); else if (b.dataset.rep === n) b.classList.add('faux'); });
    document.querySelectorAll('.cache .bandeH,.cache .bandeB').forEach(e => e.remove());
    $('#jRep').innerHTML = `<div class="jeuZone">${bon ? 'Right!' : 'Not this one.'} <b>${esc(Q.bon)}</b> · ${esc([c.nom, c.saison, c.serie].filter(Boolean).join(' · '))}: <b>+${pts} pts</b>.</div>`;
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
    if (t.closest('#jSuite')) { J.i++; return manche(); }
    const zm = t.closest('[data-zoom]'); if (zm) return zoom(+zm.dataset.zoom);
    const no = t.closest('#jNotes [data-n]'); if (no && !no.disabled) { J.choisi = +no.dataset.n; document.querySelectorAll('#jNotes button').forEach(b => b.setAttribute('aria-pressed', b === no)); $('#jValider').disabled = false; return; }
    if (t.closest('#jValider')) return validerGrading();
    const rp = t.closest('#jChoix [data-rep]'); if (rp && !rp.disabled) return J.jeu === 'reveal' ? repondreReveal(rp.dataset.rep) : repondreQuiz(rp.dataset.rep);
  });
  // leaving the game screen stops the timer
  const ec = document.getElementById('jeu');
  if (ec) new MutationObserver(() => { if (ec.hidden) { clearInterval(minuterie); minuterie = null; document.querySelectorAll('.zoomVue').forEach(v => v.remove()); } }).observe(ec, { attributes: true, attributeFilter: ['hidden'] });
})();
