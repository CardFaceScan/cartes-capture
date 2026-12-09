/* PDF documents made on the phone (jsPDF, MIT, vendor/): the detailed condition report and the certificate.
   Nothing is sent anywhere: the PDF is built from the scan kept on the phone, then shared or downloaded.
   Exposed as window.Rapport: rapport(scan, card) and certificat(scan, card) return a Blob; partager(blob, name) shares or downloads it. */
(() => {
  const MARQUE = { nuit: [11, 16, 32], orange: [255, 178, 36], orangeF: [232, 128, 0], rouge: [224, 82, 64], encre: [24, 28, 40], gris: [96, 104, 122], clair: [244, 245, 248], ligne: [222, 225, 232], vert: [46, 160, 110], bleu: [43, 80, 232] };
  const A4 = { l: 210, h: 297, m: 14 };
  const LOGO = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="240" height="240"><circle cx="60" cy="60" r="46" fill="none" stroke="#C9CED8" stroke-width="9" pathLength="12" stroke-dasharray="0.7 0.3" transform="rotate(-90 60 60)"/><circle cx="60" cy="60" r="46" fill="none" stroke="#FFB224" stroke-width="9" pathLength="12" stroke-dasharray="0.7 0.3 0.7 0.3 0.7 0.3 0.7 0.3 0.7 0.3 0.7 0.3 0.7 0.3 0.7 4.3" transform="rotate(-90 60 60)"/><circle cx="24.2" cy="89" r="7.5" fill="#FFB224"/><rect x="46" y="40" width="28" height="40" rx="3.5" fill="#FFFFFF"/><path d="M40 43V34H49M71 34H80V43M80 77V86H71M49 86H40V77" fill="none" stroke="#2B50E8" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const LIB = n => n == null ? '' : n >= 10 ? 'Pristine' : n >= 9.5 ? 'Gem Mint' : n >= 9 ? 'Mint' : n >= 8 ? 'Near Mint-Mint' : n >= 7 ? 'Near Mint' : n >= 6 ? 'Excellent-Mint' : n >= 5 ? 'Excellent' : n >= 4 ? 'Very Good-Excellent' : n >= 3 ? 'Very Good' : n >= 2 ? 'Good' : 'Poor';
  const NIV = { standard: 'Standard scan', deep: 'Deep scan', pro: 'Pro scan' };
  const FACE = f => f === 'recto' || f === 'face' || f === 0 ? 'Front' : 'Back';
  const COTES = ['top', 'right', 'bottom', 'left'], COINS = ['top left', 'top right', 'bottom right', 'bottom left'];
  const fmt = v => v == null ? '—' : String(+(+v).toFixed(1));

  /* ---------- loading what the PDF needs ---------- */
  let polices = null, logoPng = null;
  const enB64 = buf => { let s = ''; const b = new Uint8Array(buf); for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s); };
  async function charger() {
    if (!window.jspdf) await new Promise((ok, ko) => { const sc = document.createElement('script'); sc.src = 'vendor/jspdf.umd.min.js'; sc.onload = ok; sc.onerror = ko; document.head.appendChild(sc); });
    if (!polices) { polices = {}; for (const [k, f] of [['i4', 'inter-latin-400-normal'], ['i6', 'inter-latin-600-normal'], ['sg', 'space-grotesk-latin-700-normal']]) { try { polices[k] = enB64(await (await fetch(`polices/${f}.ttf`)).arrayBuffer()); } catch (e) { polices[k] = null; } } }
    if (!logoPng) logoPng = await svgPng(LOGO, 240);
  }
  async function svgPng(svg, px) { const im = new Image(); im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); await im.decode(); const c = document.createElement('canvas'); c.width = c.height = px; c.getContext('2d').drawImage(im, 0, 0, px, px); return c.toDataURL('image/png'); }
  /* a picture (Blob) as a JPEG data URL of at most `max` px, with its size */
  async function image(b, max = 1100, recad = null) {
    if (!b) return null;
    let bmp; try { bmp = await createImageBitmap(b); } catch (e) { try { const im = new Image(); im.src = URL.createObjectURL(b); await im.decode(); bmp = im; } catch (e2) { return null; } }
    const W = bmp.width, H = bmp.height; let sx = 0, sy = 0, sw = W, sh = H;
    if (recad) { sw = Math.round(recad.w * W); sh = Math.round(recad.h * H); sx = Math.round(Math.min(W - sw, Math.max(0, recad.x * W - sw / 2))); sy = Math.round(Math.min(H - sh, Math.max(0, recad.y * H - sh / 2))); }
    const k = Math.min(1, max / Math.max(sw, sh)), c = document.createElement('canvas'); c.width = Math.round(sw * k); c.height = Math.round(sh * k);
    c.getContext('2d').drawImage(bmp, sx, sy, sw, sh, 0, 0, c.width, c.height); if (bmp.close) bmp.close();
    const url = c.toDataURL('image/jpeg', 0.86), r = { url, w: c.width, h: c.height }; c.width = c.height = 0; return r;
  }

  /* ---------- drawing helpers ---------- */
  function doc0() {
    const D = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4', compress: true });
    const aj = (k, fic, nom, st) => { if (!polices[k]) return false; D.addFileToVFS(fic, polices[k]); D.addFont(fic, nom, st); return true; };
    const okI = aj('i4', 'Inter-400.ttf', 'Inter', 'normal') && aj('i6', 'Inter-600.ttf', 'Inter', 'bold'), okS = aj('sg', 'SG-700.ttf', 'SG', 'bold');
    D.f = (st = 'normal', taille = 10, coul = MARQUE.encre) => { D.setFont(okI ? 'Inter' : 'helvetica', st); D.setFontSize(taille); D.setTextColor(...coul); };
    D.titre = (taille, coul = MARQUE.encre) => { D.setFont(okS ? 'SG' : 'helvetica', 'bold'); D.setFontSize(taille); D.setTextColor(...coul); };
    D.rempl = c => D.setFillColor(...c); D.trait = (c, l = 0.3) => { D.setDrawColor(...c); D.setLineWidth(l); };
    return D;
  }
  function entete(D, info, titre) {
    D.rempl(MARQUE.nuit); D.rect(0, 0, A4.l, 24, 'F');
    D.rempl(MARQUE.orange); D.rect(0, 24, A4.l, 1.2, 'F');
    D.addImage(logoPng, 'PNG', A4.m, 5, 14, 14);
    D.titre(15, [255, 255, 255]); D.text('Spiral', A4.m + 17, 14.5); const w = D.getTextWidth('Spiral'); D.setTextColor(...MARQUE.orange); D.text('Grade', A4.m + 17 + w, 14.5);
    D.f('normal', 7.5, [190, 196, 210]); D.text('Card condition from photos', A4.m + 17, 19);
    D.f('bold', 9.5, [255, 255, 255]); D.text(titre, A4.l - A4.m, 11.5, { align: 'right' });
    D.f('normal', 8, [190, 196, 210]); D.text(`No. ${info.num} · ${info.date}`, A4.l - A4.m, 17, { align: 'right' });
  }
  function pied(D, info, p, n) {
    D.trait(MARQUE.ligne); D.line(A4.m, A4.h - 13, A4.l - A4.m, A4.h - 13);
    D.f('normal', 7, MARQUE.gris);
    D.text('Estimate made from photos on the SpiralGrade scale, aligned with PSA and BGS. Not an official grade.', A4.m, A4.h - 8.5);
    D.text(`${info.num} · page ${p} of ${n}`, A4.l - A4.m, A4.h - 8.5, { align: 'right' });
  }
  function rubrique(D, y, t, sous) {
    D.rempl(MARQUE.orange); D.rect(A4.m, y - 4.2, 1.4, 5.6, 'F');
    D.titre(13); D.text(t, A4.m + 4, y);
    if (sous) { D.f('normal', 8.5, MARQUE.gris); const L = D.splitTextToSize(sous, A4.l - 2 * A4.m - 4); D.text(L, A4.m + 4, y + 5); return y + 5 + L.length * 3.8 + 3; }
    return y + 6;
  }
  function anneau(D, cx, cy, r, note) {
    D.trait(MARQUE.ligne, 2.4); D.circle(cx, cy, r, 'S');
    const p = note == null ? 0 : Math.max(0, Math.min(1, note / 10)), N = 80;
    D.trait(MARQUE.orange, 2.4); D.setLineCap('round');
    let px = cx, py = cy - r; for (let i = 1; i <= Math.round(N * p); i++) { const a = -Math.PI / 2 + i / N * 2 * Math.PI, x = cx + r * Math.cos(a), y = cy + r * Math.sin(a); D.line(px, py, x, y); px = x; py = y; }
    D.setLineCap('butt');
    D.titre(note != null && String(fmt(note)).length > 2 ? 20 : 24); D.text(fmt(note), cx, cy + 3, { align: 'center' });
  }
  function barre(D, x, y, w, v) { D.rempl(MARQUE.ligne); D.roundedRect(x, y, w, 2, 1, 1, 'F'); if (v != null) { D.rempl(v >= 8 ? MARQUE.vert : v >= 5 ? MARQUE.orange : MARQUE.rouge); D.roundedRect(x, y, Math.max(2, w * v / 10), 2, 1, 1, 'F'); } }
  function pastille(D, x, y, n, d) {
    const c = d.grave ? MARQUE.rouge : MARQUE.orange; D.rempl(c); D.circle(x, y, 2.6, 'F');
    if (d.deduit) { D.rempl([255, 255, 255]); D.circle(x, y, 1.9, 'F'); D.f('bold', 7, c); } else D.f('bold', 7, [0, 0, 0]);
    D.text(String(n), x, y + 0.9, { align: 'center' });
  }
  function legende(D, x, y, w) {
    D.rempl(MARQUE.clair); D.roundedRect(x, y, w, 17, 2, 2, 'F');
    D.f('bold', 8, MARQUE.encre); D.text('How to read the circles', x + 3, y + 5);
    const it = [[{ grave: true }, 'Serious: lowers the grade a lot (tear, crease, whitening)'], [{ grave: false }, 'Minor: small wear, soft corner, light nick'], [{ grave: true, deduit: true }, 'Dashed: seen on the other side, check this spot by eye']];
    it.forEach(([d, t], i) => { const xx = x + 3 + (i % 2) * (w / 2), yy = y + 10 + Math.floor(i / 2) * 5; pastille(D, xx + 2, yy - 1, i + 1, d); D.f('normal', 7.2, MARQUE.gris); D.text(D.splitTextToSize(t, w / 2 - 12)[0], xx + 6, yy); });
  }
  function qr(D, texte, x, y, taille) {
    try { const q = qrcode(0, 'M'); q.addData(texte); q.make(); const n = q.getModuleCount(), c = taille / n; D.rempl([255, 255, 255]); D.rect(x - 1, y - 1, taille + 2, taille + 2, 'F'); D.rempl(MARQUE.encre);
      for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (q.isDark(r, k)) D.rect(x + k * c, y + r * c, c + 0.02, c + 0.02, 'F'); } catch (e) {}
  }
  /* picture fitted in a box, centred; returns the drawn rectangle */
  function placer(D, im, x, y, w, h) { if (!im) { D.rempl(MARQUE.clair); D.rect(x, y, w, h, 'F'); D.f('normal', 7, MARQUE.gris); D.text('no photo', x + w / 2, y + h / 2, { align: 'center' }); return { x, y, w, h }; }
    const k = Math.min(w / im.w, h / im.h), ww = im.w * k, hh = im.h * k, xx = x + (w - ww) / 2, yy = y + (h - hh) / 2; D.addImage(im.url, 'JPEG', xx, yy, ww, hh); return { x: xx, y: yy, w: ww, h: hh }; }

  /* ---------- what the documents say about the card ---------- */
  function infos(s, x) {
    const ch = (x && x.champs) || s.champs || {}, N = s.notes || {};
    const note = N.notre ? N.notre.note : (N.finale ?? N.globale ?? (N.provisoire && N.provisoire.note) ?? null);
    const num = 'SG-' + String(s.id).replace(/[^a-z0-9]/gi, '').slice(-8).toUpperCase();
    return { ch, N, note, num, nom: ch.joueur || 'Card', sous: [ch.saison, [ch.marque && !String(ch.serie || '').toLowerCase().startsWith(String(ch.marque).toLowerCase()) ? ch.marque : '', ch.serie].filter(Boolean).join(' '), ch.insert, ch.numero && '#' + ch.numero, ch.variante, ch.langue, ch.tirage && '/' + String(ch.tirage).replace(/^.*\//, '')].filter(Boolean).join(' · '),
      date: new Date(s.cree).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }), niveau: NIV[s.niveau_scan] || '360 scan',
      lien: location.origin + location.pathname + '?verif=' + encodeURIComponent(num) };
  }
  const brutDe = (s, re) => (s.brut || []).filter(b => b && b.blob && re.test(b.nom)).sort((a, b) => a.nom.localeCompare(b.nom, undefined, { numeric: true }));

  /* ---------- the detailed report ---------- */
  async function rapport(s, x) {
    await charger();
    const D = doc0(), I = infos(s, x), N = I.N, faces = s.faces || ['recto', 'verso'], C = N.confiance || {}, rs = N.raisons || {};
    const imgs = await Promise.all(faces.map((f, i) => image((s.annotes || {})[f] || s.images[i], 1200)));
    const nets = await Promise.all(faces.map((f, i) => image(s.images[i], 1600)));
    const defauts = (N.defauts || []).slice();
    const pages = [];

    /* page 1: the result at a glance */
    pages.push(async () => {
      let y = 36; D.titre(20); D.text(D.splitTextToSize(I.nom, 120)[0], A4.m, y);
      D.f('normal', 9.5, MARQUE.gris); D.text(D.splitTextToSize(I.sous || 'Card details not filled in', 125), A4.m, y + 6);
      D.rempl(MARQUE.nuit); D.roundedRect(A4.m, y + 10, D.getTextWidth(I.niveau) * 0.95 + 8, 6, 3, 3, 'F'); D.f('bold', 7.5, [255, 255, 255]); D.text(I.niveau, A4.m + 4, y + 14.2);
      // grade
      const gx = A4.l - A4.m - 24; anneau(D, gx, y + 2, 15, I.note);
      D.f('bold', 9, MARQUE.encre); D.text(LIB(I.note), gx, y + 24, { align: 'center' });
      D.f('normal', 7.5, MARQUE.gris); D.text(`PSA style ≈ ${N.psa ? N.psa.note : '—'} · BGS style ≈ ${N.bgs != null ? fmt(N.bgs) : '—'}`, gx, y + 28.5, { align: 'center' });
      y = 70;
      // sub-grades
      const crit = [['Centering', N.centrage, 'centrage'], ['Corners', N.coins, 'coins'], ['Edges', N.bords, 'bords'], ['Surface', N.surface, 'surface']], tw = (A4.l - 2 * A4.m - 9) / 4;
      crit.forEach(([n, v, k], i) => { const xx = A4.m + i * (tw + 3); D.rempl(MARQUE.clair); D.roundedRect(xx, y, tw, 22, 2.5, 2.5, 'F');
        D.titre(17); D.text(fmt(v), xx + 4, y + 10); D.f('bold', 8, MARQUE.encre); D.text(n, xx + 4, y + 15); barre(D, xx + 4, y + 17.5, tw - 8, v);
        if (C[k]) { D.f('normal', 6.5, MARQUE.gris); D.text(`${C[k]} confidence`, xx + tw - 3, y + 6, { align: 'right' }); } });
      y += 30;
      // what limits the grade
      const lim = N.plafond ? N.plafond.raison : (() => { const v = crit.filter(c => c[1] != null).sort((a, b) => a[1] - b[1])[0]; return v ? `The weakest criterion is ${v[0].toLowerCase()} (${fmt(v[1])}): like the grading companies, the overall grade cannot be far above the weakest criterion.` : ''; })();
      if (lim) { D.rempl([255, 243, 222]); const L = D.splitTextToSize(lim, A4.l - 2 * A4.m - 10); D.roundedRect(A4.m, y, A4.l - 2 * A4.m, 7 + L.length * 4, 2.5, 2.5, 'F');
        D.f('bold', 8.5, MARQUE.orangeF); D.text('What sets the grade', A4.m + 5, y + 5.5); D.f('normal', 8.5, MARQUE.encre); D.text(L, A4.m + 5, y + 10); y += 10 + L.length * 4 + 4; }
      // the two faces, circled
      const hh = A4.h - 13 - 24 - y - 8, ww = (A4.l - 2 * A4.m - 6) / 2;
      imgs.forEach((im, i) => { placer(D, im, A4.m + i * (ww + 6), y, ww, hh); D.f('bold', 8, MARQUE.encre); D.text(`${FACE(faces[i])} · ${defauts.filter(d => d.face === faces[i]).length || 'no'} defect${defauts.filter(d => d.face === faces[i]).length === 1 ? '' : 's'} circled`, A4.m + i * (ww + 6) + ww / 2, y + hh + 4.5, { align: 'center' }); });
      legende(D, A4.m, A4.h - 13 - 20, A4.l - 2 * A4.m);
    });

    /* page 2: every defect, with a close-up */
    if (defauts.length) pages.push(async () => {
      let y = rubrique(D, 36, 'Defects found', 'Each defect is numbered as on the circled pictures, one numbering per side. The close-up is taken from the photo of that side, at the place found.');
      const cw = (A4.l - 2 * A4.m - 6) / 2, chh = 30;
      for (const [j, d] of defauts.entries()) {
        const col = j % 2, xx = A4.m + col * (cw + 6); if (col === 0 && j) y += chh + 5; if (y + chh > A4.h - 18) { D.addPage(); entete(D, I, 'Detailed condition report'); y = 36; }
        const fi = faces.indexOf(d.face), zoom = fi >= 0 ? await image(s.images[fi], 420, { x: d.x, y: d.y, w: 0.3, h: 0.3 * 0.714 * (nets[fi] ? nets[fi].w / nets[fi].h : 1) / 0.714 }) : null;
        D.trait(MARQUE.ligne); D.roundedRect(xx, y, cw, chh, 2.5, 2.5, 'S');
        placer(D, zoom, xx + 1.5, y + 1.5, chh - 3, chh - 3);
        if (zoom) { D.trait(d.grave ? MARQUE.rouge : MARQUE.orange, 0.6); if (d.deduit) D.setLineDashPattern([1, 1], 0); D.circle(xx + 1.5 + (chh - 3) / 2, y + 1.5 + (chh - 3) / 2, 7, 'S'); D.setLineDashPattern([], 0); }
        pastille(D, xx + chh + 3, y + 5, d.numero, d);
        D.f('bold', 8.5, MARQUE.encre); D.text(`${FACE(d.face)} · ${{ corner: 'Corner', edge: 'Edge', surface: 'Surface', print: 'Print' }[d.type] || 'Defect'}`, xx + chh + 7, y + 6);
        D.f('normal', 7.8, MARQUE.encre); const L = D.splitTextToSize(d.texte.replace(/^(front|back)\s/i, '').replace(/^./, c => c.toUpperCase()), cw - chh - 6); D.text(L.slice(0, 3), xx + chh + 3, y + 11.5);
        D.f('bold', 7, d.grave ? MARQUE.rouge : MARQUE.orangeF); D.text(d.deduit ? 'To check: seen on the other side' : d.grave ? 'Serious' : 'Minor', xx + chh + 3, y + chh - 6.5);
        if (d.autre) { D.f('normal', 7, MARQUE.gris); D.text(`Same knock: ${FACE(d.autre.face).toLowerCase()} no. ${d.autre.numero}`, xx + chh + 3, y + chh - 2.8); }
      }
      if (!defauts.length) { D.f('normal', 9); D.text('No defect found.', A4.m, y); }
    });

    /* page 3: how each grade was set */
    pages.push(async () => {
      let y = rubrique(D, 36, 'How each grade was set', 'The four criteria used by the grading companies, each measured on the photos. A criterion with low confidence could not be measured well: scanning again as advised raises it.');
      const c = s.centrage || {}, t = z => z && !z.incomplet ? `left/right ${z.gd != null ? z.gd + '/' + (100 - z.gd) : 'not measurable'}, top/bottom ${z.hb != null ? z.hb + '/' + (100 - z.hb) : 'not measurable'}` : z && z.sansBordure ? 'not measurable (no printed border)' : 'not measured';
      const blocs = [['Centering', N.centrage, 'centrage', [...(rs.centrage || []), `Front: ${t(c.recto)}.`, `Back: ${t(c.verso)}.`], 'How evenly the picture sits inside the border. 50/50 is perfect; PSA allows about 55/45 on the front for a 10.'],
        ['Corners', N.coins, 'coins', rs.coins || [], 'Each corner photographed close up: whitening (paper showing through) and rounded or bent tips.'],
        ['Edges', N.bords, 'bords', rs.bords || [], 'The outline of the card all round: nicks, chips, whitening and tears running into the card.'],
        ['Surface', N.surface, 'surface', rs.surface || [], 'Scratches, creases and dents, seen by comparing photos lit from different directions (beta).']];
      for (const [n, v, k, L, quoi] of blocs) {
        const txt = L.map(l => '• ' + l).flatMap(l => D.splitTextToSize(l, A4.l - 2 * A4.m - 40)), q = D.splitTextToSize(quoi, A4.l - 2 * A4.m - 68), h = Math.max(24, 10 + (q.length + txt.length) * 3.9);
        if (y + h > A4.h - 18) break;
        D.rempl(MARQUE.clair); D.roundedRect(A4.m, y, A4.l - 2 * A4.m, h, 2.5, 2.5, 'F');
        D.titre(18); D.text(fmt(v), A4.m + 5, y + 11); D.f('bold', 9, MARQUE.encre); D.text(n, A4.m + 5, y + 16.5); barre(D, A4.m + 5, y + 19, 24, v);
        D.f('normal', 7.8, MARQUE.gris); D.text(q, A4.m + 36, y + 6.5); D.f('normal', 8.2, MARQUE.encre); D.text(txt, A4.m + 36, y + 7.5 + q.length * 3.9);
        if (C[k]) { D.f('bold', 7, C[k] === 'high' ? MARQUE.vert : C[k] === 'low' ? MARQUE.rouge : MARQUE.orangeF); D.text(`${C[k]} confidence`, A4.l - A4.m - 4, y + 6, { align: 'right' }); }
        y += h + 4;
      }
      if (C.refaire && C.refaire.length && y < A4.h - 40) { D.f('bold', 8.5, MARQUE.encre); D.text('To make it more reliable', A4.m, y + 2); D.f('normal', 8, MARQUE.encre); const L = C.refaire.flatMap(r => D.splitTextToSize('• ' + r, A4.l - 2 * A4.m)); D.text(L, A4.m, y + 7); }
    });

    /* page 4: close-ups */
    const zc = Object.entries(s.coins || {}), zb = Object.entries(s.bords || {}), sf = Object.entries(s.surfaces || {});
    if (zc.length || zb.length || sf.length) pages.push(async () => {
      let y = rubrique(D, 36, 'Close-up views', 'The photos taken close to each corner and each edge, and the surface map: on the map, dark lines are marks that change with the light (scratches, creases), printed lines are left out.');
      const grille = async (L, lib, n, hh) => { const w = (A4.l - 2 * A4.m - (n - 1) * 3) / n; for (const [j, [k, b]] of L.entries()) { const col = j % n; if (col === 0 && j) y += hh + 7; const im = await image(b, 500); placer(D, im, A4.m + col * (w + 3), y, w, hh); D.f('normal', 6.8, MARQUE.gris); D.text(lib(k), A4.m + col * (w + 3) + w / 2, y + hh + 3.5, { align: 'center' }); } y += hh + 9; };
      if (zc.length) { D.f('bold', 9, MARQUE.encre); D.text('Corners', A4.m, y); y += 3; await grille(zc, k => k.replace(/coin-(recto|verso)-(\d)/, (m, f, d) => `${FACE(f)} ${COINS[d - 1]}`), 4, 28); }
      if (zb.length) { D.f('bold', 9, MARQUE.encre); D.text('Edges', A4.m, y); y += 3; await grille(zb, k => k.replace(/bord-(recto|verso)-(\d)/, (m, f, d) => `${FACE(f)} ${COTES[d - 1]}`), 4, 22); }
      if (sf.length && y < A4.h - 80) { D.f('bold', 9, MARQUE.encre); D.text('Surface maps', A4.m, y); y += 3; await grille(sf, k => `${FACE(k)} surface`, 3, Math.min(60, A4.h - 22 - y)); }
    });

    /* page 5: the lighting views (low angle, side sweep, LED, UV) */
    const vuesLum = [['Low light', brutDe(s, /-rasant-\d/), 'The phone light skims across the card: dents and creases cast a shadow.'],
      ['Side sweep', brutDe(s, /-balayage-\d+-\d+-lampe/).filter((b, i, a) => !a.some(o => o !== b && o.nom.replace(/-\d+-lampe.*/, '') === b.nom.replace(/-\d+-lampe.*/, '') && +o.nom.match(/-(\d+)-lampe/)[1] > +b.nom.match(/-(\d+)-lampe/)[1])), 'The phone goes down toward the table along each edge: the lowest view of each side.'],
      ['LED lamp (Pro)', brutDe(s, /-pro-(led|ambiant)/), 'The lamp moved around the card, phone on a stand: relief, scratches and print lines show up from one direction or another.'],
      ['UV lamp (Pro)', brutDe(s, /-pro-uv/), 'Under ultraviolet light, repairs, glue and cleaning products glow differently from the original card.']].filter(v => v[1].length);
    if (vuesLum.length) pages.push(async () => {
      let y = rubrique(D, 36, 'Views under different lights', 'Each light shows other defects. These are the photos the grade was measured on, as taken.');
      for (const [t, L, quoi] of vuesLum) {
        const n = 4, w = (A4.l - 2 * A4.m - 9) / n, hh = w * 1.25, lignes = Math.ceil(Math.min(L.length, 8) / n);
        if (y + 9 + lignes * (hh + 6) > A4.h - 18) { D.addPage(); entete(D, I, 'Detailed condition report'); y = 36; }
        D.f('bold', 9, MARQUE.encre); D.text(t, A4.m, y); D.f('normal', 7.5, MARQUE.gris); D.text(D.splitTextToSize(quoi, A4.l - 2 * A4.m - 40)[0], A4.m + 38, y); y += 3;
        for (const [j, b] of L.slice(0, 8).entries()) { const col = j % n; if (col === 0 && j) y += hh + 6; const im = await image(b.blob, 600); placer(D, im, A4.m + col * (w + 3), y, w, hh); D.f('normal', 6.5, MARQUE.gris); D.text(FACE(b.nom.startsWith('verso') ? 'verso' : 'recto') + ' · ' + b.nom.replace(/^(recto|verso)-/, '').replace(/\.jpg$/, '').replace(/-/g, ' '), A4.m + col * (w + 3) + w / 2, y + hh + 3.2, { align: 'center' }); }
        y += hh + 10;
      }
    });

    /* last page: method, scale and verification */
    pages.push(async () => {
      let y = rubrique(D, 36, 'How this report is made');
      const pts = [['1. Guided photos', 'The card is photographed flat, then each corner and edge close up, around a circle of light and at low angles. Deep and Pro scans add more lights (side sweep, LED lamp, UV).'],
        ['2. Measured on the phone', 'The photos are straightened and lined up. Corners, edges, surface and centering are measured by the app on the phone; nothing is sent anywhere.'],
        ['3. Graded like the grading companies', 'Each criterion gets a grade from 1 to 10 on our scale, aligned with PSA and BGS. The overall grade cannot be far above the weakest criterion; a tear or crease caps it at 3.'],
        ['4. Shown openly', 'Every defect found is listed with its place and a close-up, and every photo used is in this report, so that you can check the result yourself.']];
      for (const [t, d] of pts) { D.f('bold', 9, MARQUE.encre); D.text(t, A4.m, y); D.f('normal', 8.3, MARQUE.encre); const L = D.splitTextToSize(d, A4.l - 2 * A4.m); D.text(L, A4.m, y + 4.5); y += 6 + L.length * 3.9 + 3; }
      y += 2; D.f('bold', 9, MARQUE.encre); D.text('Our scale', A4.m, y); y += 3;
      const ech = [['10', 'Pristine / Gem Mint'], ['9', 'Mint'], ['8', 'Near Mint-Mint'], ['7', 'Near Mint'], ['6', 'Excellent-Mint'], ['5', 'Excellent'], ['4', 'Very Good-Excellent'], ['3', 'Very Good'], ['2', 'Good'], ['1', 'Poor']], cw = (A4.l - 2 * A4.m) / 5;
      ech.forEach(([n, l], i) => { const xx = A4.m + (i % 5) * cw, yy = y + Math.floor(i / 5) * 9; const actif = I.note != null && Math.floor(I.note) === +n || (n === '10' && I.note >= 9.5); D.rempl(actif ? MARQUE.orange : MARQUE.clair); D.roundedRect(xx, yy, cw - 2, 7.5, 1.5, 1.5, 'F'); D.f('bold', 8, MARQUE.encre); D.text(n, xx + 3, yy + 5); D.f('normal', 7, MARQUE.encre); D.text(l, xx + 9, yy + 5); });
      y += 24;
      D.f('bold', 9, MARQUE.encre); D.text('Limits', A4.m, y); D.f('normal', 8.3, MARQUE.encre);
      const lim = D.splitTextToSize('Photos can hide what only a hand and a loupe see: very fine scratches, a slight warp, a trimmed edge on a card without the reference sheet. Surface reading is in beta. This estimate is not an official grade: only a grading company (PSA, BGS, SGC, CGC…) grades a card after inspecting it in hand.', A4.l - 2 * A4.m);
      D.text(lim, A4.m, y + 4.5); y += 8 + lim.length * 3.9;
      D.rempl(MARQUE.nuit); D.roundedRect(A4.m, y, A4.l - 2 * A4.m, 34, 3, 3, 'F'); qr(D, I.lien, A4.m + 5, y + 5, 24);
      D.titre(12, [255, 255, 255]); D.text('Verify this report', A4.m + 36, y + 11); D.f('normal', 8.3, [210, 214, 224]);
      D.text(D.splitTextToSize(`Scan the code, or enter No. ${I.num} in SpiralGrade → Verify a certificate. Scan of ${I.date}, ${I.niveau.toLowerCase()}, app ${s.version_app || ''}.`, A4.l - 2 * A4.m - 42), A4.m + 36, y + 17);
    });

    for (const [i, f] of pages.entries()) { if (i) D.addPage(); entete(D, I, 'Detailed condition report'); await f(); }
    const n = D.getNumberOfPages(); for (let p = 1; p <= n; p++) { D.setPage(p); pied(D, I, p, n); }
    return D.output('blob');
  }

  /* ---------- the certificate (one page) ---------- */
  async function certificat(s, x) {
    await charger();
    const D = doc0(), I = infos(s, x), N = I.N, faces = s.faces || ['recto', 'verso'];
    const nets = await Promise.all(faces.map((f, i) => image(s.images[i], 1200)));
    entete(D, I, 'Certificate of condition');
    D.trait(MARQUE.orange, 0.8); D.roundedRect(A4.m - 2, 30, A4.l - 2 * A4.m + 4, A4.h - 30 - 18, 4, 4, 'S');
    D.titre(24); D.text('Certificate of condition', A4.l / 2, 46, { align: 'center' });
    D.f('normal', 9, MARQUE.gris); D.text(`No. ${I.num} · ${I.date} · ${I.niveau}`, A4.l / 2, 52, { align: 'center' });
    D.titre(17); D.text(D.splitTextToSize(I.nom, 170)[0], A4.l / 2, 66, { align: 'center' });
    D.f('normal', 9.5, MARQUE.gris); D.text(D.splitTextToSize(I.sous || '', 170)[0] || '', A4.l / 2, 72, { align: 'center' });
    const ww = 62, hh = 88; nets.forEach((im, i) => placer(D, im, A4.l / 2 - ww - 4 + i * (ww + 8), 80, ww, hh));
    D.f('normal', 7.5, MARQUE.gris); ['Front', 'Back'].forEach((t, i) => D.text(t, A4.l / 2 - ww / 2 - 4 + i * (ww + 8), 80 + hh + 4, { align: 'center' }));
    anneau(D, A4.l / 2, 196, 17, I.note); D.f('bold', 10, MARQUE.encre); D.text(LIB(I.note), A4.l / 2, 220, { align: 'center' });
    D.f('normal', 8, MARQUE.gris); D.text(`PSA style ≈ ${N.psa ? N.psa.note : '—'} · BGS style ≈ ${N.bgs != null ? fmt(N.bgs) : '—'}`, A4.l / 2, 225, { align: 'center' });
    const crit = [['Centering', N.centrage], ['Corners', N.coins], ['Edges', N.bords], ['Surface', N.surface]], tw = 38;
    crit.forEach(([n, v], i) => { const xx = A4.l / 2 - 2 * tw - 4.5 + i * (tw + 3); D.rempl(MARQUE.clair); D.roundedRect(xx, 230, tw, 17, 2, 2, 'F'); D.titre(14); D.text(fmt(v), xx + tw / 2, 238.5, { align: 'center' }); D.f('normal', 7.5, MARQUE.gris); D.text(n, xx + tw / 2, 243.5, { align: 'center' }); });
    qr(D, I.lien, A4.m + 4, 252, 22); D.f('bold', 8.5, MARQUE.encre); D.text('Verify', A4.m + 31, 258);
    D.f('normal', 7.5, MARQUE.gris); D.text(D.splitTextToSize(`Scan the code or enter No. ${I.num} in SpiralGrade → Verify a certificate. The detailed report lists every defect found and every photo used.`, A4.l - 2 * A4.m - 36), A4.m + 31, 262.5);
    pied(D, I, 1, 1);
    return D.output('blob');
  }

  /* Show the PDF: a window opened at the tap (before the PDF is made, so the phone does not block it), then filled with
     the document; the phone's PDF viewer has its own share / save button. Without a window: share sheet or download. */
  const fenetre = () => { try { const w = window.open('', '_blank'); if (w) { try { w.document.write('<!doctype html><title>SpiralGrade</title><body style="background:#0B1020;color:#fff;font:16px system-ui;display:grid;place-items:center;height:100vh;margin:0">Making the PDF…</body>'); } catch (e) {} } return w; } catch (e) { return null; } };
  async function montrer(blob, nom, w) {
    const url = URL.createObjectURL(new File([blob], nom, { type: 'application/pdf' }));
    if (w && !w.closed) { try { w.location.href = url; return; } catch (e) {} }
    return partager(blob, nom);
  }
  /* share (phone) or download (computer) */
  async function partager(blob, nom) {
    try { const f = new File([blob], nom, { type: 'application/pdf' }); if (navigator.canShare && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f], title: nom }); return; } } catch (e) { if (e.name === 'AbortError') return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nom; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }
  const nomFichier = (s, x, quoi) => { const I = infos(s, x); return `SpiralGrade-${quoi}-${(I.nom || 'card').replace(/[^\w\-]+/g, '-').replace(/-+/g, '-').slice(0, 40)}-${I.num}.pdf`; };
  window.Rapport = { rapport, certificat, partager, montrer, fenetre, nomFichier };
})();
