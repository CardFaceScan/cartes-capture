/* Sous-notes de type Beckett (centrage, coins, bords, surface) et note globale indicative.
   Grilles : centrage d'après l'échelle publiée par Beckett ; note globale par une approximation
   calée sur des exemples publiés par Beckett (la formule exacte n'est pas publique). */
(function () {
  const demi = x => Math.round(x * 2) / 2;

  /* Centrage : r = part du côté le plus large (en %), pour l'axe le plus décentré et l'autre axe.
     recto : { pire, autre } ; verso : { pire }. */
  function centrageBeckett(recto, verso) {
    if (!recto) return null;
    const f = recto.pire, o = recto.autre ?? recto.pire, b = verso ? verso.pire : 50;
    // [note, recto pire max, recto autre max, verso max]
    const G = [[10, 51, 51, 55], [9.5, 55, 51, 60], [9, 55, 55, 70], [8.5, 57.5, 57.5, 75], [8, 60, 60, 80],
      [7.5, 62.5, 62.5, 85], [7, 65, 65, 90], [6.5, 67.5, 67.5, 92.5], [6, 70, 70, 95], [5, 75, 75, 97.5], [4, 80, 80, 100], [3, 90, 90, 100]];
    for (const [n, fm, om, bm] of G) if (f <= fm && o <= om && b <= bm) return n;
    return 2;
  }

  /* Note globale : moyenne de la plus basse sous-note et de la moyenne des quatre, arrondie au demi-point
     (vers le bas en cas d'égalité), sans dépasser la plus basse + 1.
     Vérifiée sur les exemples Beckett : 9.5/9.5/9/8 → 8.5 ; 9.5/9.5/8.5/9 → 9 ; 10/6/10/10 → 7 ; 10/9.5/9.5/8.5 → 9 ; 9.5/8.5/8/8 → 8. */
  function globale(s) {
    const v = [s.centrage, s.coins, s.bords, s.surface];
    if (v.some(x => x == null || !isFinite(x))) return null;
    const min = Math.min(...v), moy = v.reduce((a, b) => a + b, 0) / 4, x = (min + moy) / 2;
    let n = Math.floor(x * 2) / 2; if (x * 2 - Math.floor(x * 2) > 0.5) n += 0.5;
    // Beckett: the overall grade is at most half a point above the lowest sub-grade; a full point only when the lowest is
    // edges or surface and the three others are well above it (Beckett FAQ and graders' statements)
    const bas = v.indexOf(min), ecarts = v.reduce((a, y, i) => a + (i === bas ? 0 : y - min), 0);
    return Math.min(n, min + ((bas === 2 || bas === 3) && ecarts > 4 ? 1 : 0.5));
  }
  /* Major defects cap the overall grade whatever the other criteria (PSA standards): one crease → 3 at most ("a crease may be
     visible"), several creases → 2, heavy creasing or a tear → 1.5 (1 if pieces are missing). Centering cannot lift it. */
  function plafondDefauts(nPlis) {
    if (!nPlis) return null;
    return nPlis >= 3 ? { note: 1.5, raison: 'Several creases or a tear running into the card: graders give 1.5 at most (1 if a piece is missing).' }
      : nPlis === 2 ? { note: 2, raison: 'Two creases or tears running into the card: graders give 2 at most.' }
      : { note: 3, raison: 'A crease or tear running into the card: graders give 3 at most.' };
  }
  const libelle = n => n == null ? '—' : n >= 10 ? 'Pristine' : n >= 9.5 ? 'Gem Mint' : n >= 9 ? 'Mint' : n >= 8 ? 'NM-MT' : n >= 7 ? 'Near Mint' : n >= 6 ? 'EX-MT' : n >= 5 ? 'Excellent' : 'VG ou moins';

  /* Note globale provisoire quand un critère manque : même formule sur les critères disponibles. */
  function globalePartielle(s) {
    const v = [s.centrage, s.coins, s.bords, s.surface].filter(x => x != null && isFinite(x));
    if (v.length < 2) return null;
    const min = Math.min(...v), moy = v.reduce((a, b) => a + b, 0) / v.length, x = (min + moy) / 2;
    let n = Math.floor(x * 2) / 2; if (x * 2 - Math.floor(x * 2) > 0.5) n += 0.5;
    return { note: Math.min(n, min + 1), criteres: v.length };
  }
  /* ---------- PSA style (single grade, whole numbers, qualifiers) ----------
     Centering limits from PSA's published grading standards: [grade, front max (wider side %), back max]. */
  const PSA_C = [[10, 55, 75], [9, 60, 90], [8, 70, 90], [7, 75, 90], [6, 80, 90], [5, 85, 90], [4, 85, 90], [3, 90, 90]]; // PSA ranges read at their wide end (8: "65/35 to 70/30", 7: "70/30 to 75/25")
  function centragePSA(recto, verso) {
    if (!recto) return null; const f = recto.pire, b = verso ? verso.pire : 50;
    for (const [n, fm, bm] of PSA_C) if (f <= fm && b <= bm) return n; return 2;
  }
  const versPSA = x => x == null ? null : x >= 9.5 ? 10 : Math.floor(x);
  /* PSA grades the weakest attribute; when centering alone is far below, PSA usually gives the grade the rest deserves with the OC qualifier. */
  function psa(s, recto, verso) {
    const autres = [s.coins, s.bords, s.surface].filter(x => x != null && isFinite(x)).map(versPSA);
    if (autres.length < 2) return null;
    const base = Math.min(...autres), cap = centragePSA(recto, verso), partiel = autres.length < 3 || cap == null;
    if (cap == null || cap >= base) return { note: base, qualif: null, partiel };
    if (base - cap >= 2) return { note: base, qualif: 'OC', partiel };
    return { note: cap, qualif: null, partiel };
  }

  /* ---------- Our own scale ----------
     Half points from 1 to 10, aligned on the two references:
     - sub-grades as BGS (centering, corners, edges, surface), each from measured quantities;
     - overall closer to PSA's weakest-link rule than BGS: 65 % weight on the lowest sub-grade, 35 % on the mean,
       never more than 1 point above the lowest sub-grade; 10 only if every sub-grade is at least 9.5;
     - qualifiers as PSA: OC (off-center), PD (print defect seen), and SIZE (smaller than standard: possible trim,
       a grading company would refuse to grade it). Calibration on cards with known PSA/BGS grades still to do. */
  function notre(s, qualifs = []) {
    const v = [s.centrage, s.coins, s.bords, s.surface], ok = v.filter(x => x != null && isFinite(x));
    if (ok.length < 2) return null;
    const min = Math.min(...ok), moy = ok.reduce((a, b) => a + b, 0) / ok.length, x = 0.65 * min + 0.35 * moy;
    let n = Math.round(x * 2) / 2; n = Math.min(n, min + 1); if (n >= 10 && ok.some(y => y < 9.5)) n = 9.5;
    return { note: n, qualifs, partiel: ok.length < 4 };
  }

  window.Notes = { centrageBeckett, plafondDefauts, globale, globalePartielle, libelle, demi, centragePSA, psa, notre };
})();
