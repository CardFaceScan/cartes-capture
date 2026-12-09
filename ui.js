/* SpiralGrade screens: small interface helpers only (chips, selectors, panels).
   The capture and grading logic stays in capture.js, grading.js… The hidden fields they read (#hCat, #approfondi, #scanPro)
   remain the source of each value: this file only sets them and sends the same events as before. */
(function () {
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ---- Category chips (source of the value: #hCat) ---- */
  const FAVORIS = ['Basketball', 'Pokémon', 'Soccer', 'Baseball', 'Magic: The Gathering', 'Yu-Gi-Oh!'];
  function majChips() {
    const sel = $('#hCat'), box = $('#hCatChips'); if (!sel || !box || box.hidden) return;
    const v = sel.value, liste = ['', ...FAVORIS];
    if (v && !liste.includes(v)) liste.splice(1, 0, v); // the chosen type always shows
    const tout = !$('#hCatTout').hidden;
    box.innerHTML = liste.map(c => `<button type="button" data-c="${esc(c)}" aria-pressed="${!tout && c === v}">${c ? esc(c) : 'Detect'}</button>`).join('')
      + `<button type="button" data-c="*" aria-pressed="${tout}">All types</button>`;
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('#hCatChips [data-c]'); if (!b) return;
    const sel = $('#hCat');
    if (b.dataset.c === '*') { $('#hCatTout').hidden = !$('#hCatTout').hidden; majChips(); if (!$('#hCatTout').hidden) sel.focus(); return; }
    sel.value = b.dataset.c; sel.dispatchEvent(new Event('change')); $('#hCatTout').hidden = true; majChips();
  });
  document.addEventListener('change', e => { if (e.target.id === 'hCat') majChips(); });

  /* ---- Scan depth: Standard / Deep / Pro (Pro includes Deep). Source: #approfondi, #scanPro ---- */
  const INFO = { standard: 'Each side: overview, 4 corners, 4 edges, a circle with the light on, low-light views.',
    deep: 'Test: after each side, extra views from low angles to reveal creases and edge damage (about 2 more minutes per side).',
    pro: 'Deep, then the phone held still above the card, an LED lamp moved around it, then a UV lamp (about 5 more minutes per side).' };
  function majProfondeur() {
    const a = $('#approfondi'), p = $('#scanPro'); if (!a || !p) return;
    let t = false; try { t = localStorage.getItem('modeTest') === '1'; } catch (e) {}
    const k = t || p.checked ? 'pro' : a.checked ? 'deep' : 'standard'; $('#profondeur').classList.toggle('verrou', t);
    if (t) { document.querySelectorAll('#profondeur [data-p]').forEach(b => b.setAttribute('aria-pressed', b.dataset.p === 'pro')); $('#profondeurInfo').textContent = 'Test mode is on: every scan takes all the views (Standard, Deep and Pro). Turn it off in Account → Scan settings.'; if ($('#prixNiveau')) $('#prixNiveau').hidden = true; return; }
    document.querySelectorAll('#profondeur [data-p]').forEach(b => b.setAttribute('aria-pressed', b.dataset.p === k));
    $('#profondeurInfo').textContent = INFO[k];
    const pn = $('#prixNiveau'); if (pn) { const on = !!(window.Offre && Offre.apercu()); pn.hidden = !on; if (on) pn.firstElementChild.textContent = Offre.prixNiveau(k); }
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('#profondeur [data-p]'); if (!b) return;
    try { if (localStorage.getItem('modeTest') === '1') return majProfondeur(); } catch (e2) {}
    const a = $('#approfondi'), p = $('#scanPro'), k = b.dataset.p;
    a.checked = k !== 'standard'; p.checked = k === 'pro';
    a.dispatchEvent(new Event('change')); p.dispatchEvent(new Event('change')); majProfondeur();
  });

  /* ---- "Verify a certificate" opens the form ---- */
  document.addEventListener('click', e => {
    const l = e.target.closest('#lienVerif'); if (!l) return;
    const bloc = $('#blocVerif'); bloc.hidden = !bloc.hidden; l.setAttribute('aria-expanded', !bloc.hidden); if (!bloc.hidden) $('#cNum').focus();
  });

  /* ---- Learn: each tile opens its text ---- */
  document.addEventListener('click', e => {
    const t = e.target.closest('[data-ouvre]'); if (!t) return;
    const c = document.getElementById(t.dataset.ouvre); if (!c) return;
    const ouvert = c.hidden; document.querySelectorAll('#learn .texteLearn').forEach(x => { x.hidden = true; });
    document.querySelectorAll('#learn [data-ouvre]').forEach(x => x.setAttribute('aria-expanded', 'false'));
    c.hidden = !ouvert; t.setAttribute('aria-expanded', ouvert);
    if (ouvert) c.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });

  /* ---- Learn: one theme open at a time ---- */
  document.addEventListener('click', e => {
    const t = e.target.closest('[data-theme]'); if (!t) return;
    const c = document.getElementById(t.dataset.theme); if (!c) return; const ouvert = c.hidden;
    document.querySelectorAll('#learn .theme').forEach(x => { x.hidden = true; }); document.querySelectorAll('#learn [data-theme]').forEach(x => x.setAttribute('aria-expanded', 'false'));
    c.hidden = !ouvert; t.setAttribute('aria-expanded', ouvert); if (ouvert) c.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });

  /* ---- links to another tab ---- */
  document.addEventListener('click', e => { const b = e.target.closest('[data-va]'); if (b && window.App) App.onglet(b.dataset.va, true); });

  /* ---- Catalogue: a filter in use is shown as selected ---- */
  const majFiltres = () => document.querySelectorAll('.filtres select').forEach(s => s.classList.toggle('actif', !!s.value));
  document.addEventListener('change', e => { if (e.target.closest('.filtres')) majFiltres(); });
  document.addEventListener('input', e => { if (e.target.closest('.filtres')) majFiltres(); });

  /* ---- Library: filters panel ---- */
  document.addEventListener('click', e => {
    const b = e.target.closest('#bFiltres'); if (!b) return;
    const p = $('#bFiltresBloc'); p.hidden = !p.hidden; b.setAttribute('aria-expanded', !p.hidden);
  });

  /* ---- Grade ring and sub-grade bars (report, card page): drawn from the numbers already shown ---- */
  const LIBS = [[10, 'Gem Mint'], [9.5, 'Gem Mint'], [9, 'Mint'], [8.5, 'Near Mint-Mint+'], [8, 'Near Mint-Mint'], [7, 'Near Mint'], [6, 'Excellent-Mint'], [5, 'Excellent'], [4, 'Very Good-Excellent'], [3, 'Very Good'], [2, 'Good'], [1, 'Poor']];
  function decorer(root) {
    root.querySelectorAll('.globale').forEach(g => {
      const b = g.querySelector('b'), v = parseFloat((b && b.textContent) || '');
      g.style.setProperty('--p', isFinite(v) ? Math.max(0, Math.min(1, v / 10)) : 0);
      g.classList.toggle('sansNote', !isFinite(v));
    });
    // sub-grades: a bar under each, the lowest marked "Limits the grade"
    const groupes = [[...root.querySelectorAll('.crit')].map(c => ({ el: c, n: c.querySelector('.crit-n') })), [...root.querySelectorAll('.notes > div')].slice(0, 4).map(d => ({ el: d, n: d }))];
    for (const G of groupes) {
      const vals = G.map(o => parseFloat((o.n.querySelector('b') || {}).textContent));
      const ok = vals.filter(isFinite), min = ok.length > 1 ? Math.min(...ok) : null, max = ok.length ? Math.max(...ok) : null;
      G.forEach((o, i) => {
        const v = vals[i]; let bar = o.n.querySelector('.barre-note');
        if (!isFinite(v)) { if (bar) bar.remove(); return; }
        if (!bar) { bar = document.createElement('div'); bar.className = 'barre-note'; bar.innerHTML = '<i></i>'; o.n.appendChild(bar); }
        bar.firstChild.style.width = (v * 10) + '%';
        const lim = min != null && v === min && min < max; bar.classList.toggle('limite', lim); o.el.classList.toggle('limite', lim);
        let m = o.n.querySelector('.limiteTxt'); if (lim && !m) { m = document.createElement('em'); m.className = 'limiteTxt'; m.textContent = 'Limits the grade'; o.n.appendChild(m); } else if (!lim && m) m.remove();
      });
    }
  }
  ['#sousNotes', '#copie'].forEach(s => { const el = $(s); if (el) new MutationObserver(() => decorer(el)).observe(el, { childList: true, subtree: true, characterData: true }); });
  window.LIBS_NOTE = LIBS;

  /* refresh when the Scan screen shows again (the category may have been set elsewhere) */
  const acc = $('#accueil');
  if (acc) new MutationObserver(() => { if (!acc.hidden) { majChips(); majProfondeur(); } }).observe(acc, { attributes: true, attributeFilter: ['hidden'] });
  majChips(); majProfondeur();
  /* Pro: a warning window before the scan starts (the kit is needed). Not in test mode, where Pro is always on. */
  let kitOk = false;
  document.addEventListener('click', e => {
    if (!e.target.closest('#btnScan') || kitOk) { kitOk = false; return; }
    let t = false; try { t = localStorage.getItem('modeTest') === '1'; } catch (e2) {}
    if (t || !$('#scanPro').checked) return;
    e.preventDefault(); e.stopImmediatePropagation(); $('#dlgKit').showModal();
  }, true);
  $('#dlgKitRetour').onclick = () => $('#dlgKit').close();
  $('#dlgKitVoir').onclick = () => { $('#dlgKit').close(); if (window.App) App.onglet('kit', true); };
  $('#dlgKitOk').onclick = () => { $('#dlgKit').close(); kitOk = true; $('#btnScan').click(); };
  window.UI = { majChips, majProfondeur };
})();
