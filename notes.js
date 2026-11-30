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
    return Math.min(n, min + 1);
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
  window.Notes = { centrageBeckett, globale, globalePartielle, libelle, demi };
})();
