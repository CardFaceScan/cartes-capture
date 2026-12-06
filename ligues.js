/* Leagues and competitions of sports cards, by sport: only those for which cards are made.
   Used to classify sports cards beyond the sport (scan form, quick add, library and catalogue filters).
   detecter(sport, text) proposes one from the set name or the text read on the card; defaut(sport) is the main league
   used for catalogue sets that name none (e.g. a "Topps Chrome Basketball" set is NBA). */
(() => {
  // [name, group, keywords (regular expressions, case-insensitive)]
  const L = {
    'Basketball': [
      ['NBA', 'League', [/\bNBA\b/, /national basketball association/]],
      ['WNBA', 'League', [/\bWNBA\b/]],
      ['College (NCAA)', 'College and youth', [/bowman u(niversity)?\b/, /\bcollege\b/, /\bncaa\b/, /draft picks/, /contenders draft/, /chronicles draft/]],
      ['High school and prep', 'College and youth', [/mcdonald'?s all.?american/, /overtime elite/, /\bOTE\b/, /high school/]],
      ['G League', 'League', [/g.?league/]],
      ['EuroLeague', 'League', [/euro.?league/]],
      ['NBL (Australia)', 'League', [/\bNBL\b/]],
      ['FIBA and Olympics', 'International', [/\bfiba\b/, /olympi/, /world cup basketball/]],
      ['Other league', 'Other', []],
    ],
    'Soccer': [
      ['Premier League', 'League', [/premier league/, /\bEPL\b/, /\bP\/L\b/]],
      ['LaLiga', 'League', [/la ?liga/]],
      ['Serie A', 'League', [/serie a\b/, /calcio/]],
      ['Bundesliga', 'League', [/bundesliga/]],
      ['Ligue 1', 'League', [/ligue 1/]],
      ['MLS', 'League', [/\bMLS\b/, /major league soccer/]],
      ['Saudi Pro League', 'League', [/saudi/, /roshn/]],
      ['Other national league', 'League', [/eredivisie/, /liga portugal/, /super league/, /scottish premiership/, /\bJ.?League\b/, /liga mx/]],
      ['Champions League / UEFA clubs', 'Competition', [/champions league/, /\bUCL\b/, /\bUCC\b/, /uefa club comp/, /europa league/, /conference league/, /merlin/]],
      ['FIFA World Cup', 'Competition', [/world cup/, /\bFIFA\b/, /qatar 2022/, /\bWC\b/]],
      ['UEFA Euro', 'Competition', [/\beuro ?'?\d{2}\b/, /\beuro 20\d\d/, /road to euro/, /uefa euro/]],
      ['Copa América', 'Competition', [/copa am[eé]rica/]],
      ['Club World Cup', 'Competition', [/club world cup/]],
      ['Club set (single team)', 'Other', [/team set/, /collector tin/, /125th/, /\bFC Bayern\b/, /manchester united/, /real madrid/, /\bbarcelona\b/, /juventus/, /paris saint/, /\bPSG\b/, /\bBVB\b/]],
      ['Other competition', 'Other', []],
    ],
    'American football': [
      ['NFL', 'League', [/\bNFL\b/, /national football league/]],
      ['College (NCAA)', 'College and youth', [/bowman u(niversity)?\b/, /\bcollege\b/, /\bncaa\b/, /draft picks/, /contenders draft/]],
      ['UFL / XFL', 'League', [/\bUFL\b/, /\bXFL\b/]],
      ['CFL (Canada)', 'League', [/\bCFL\b/]],
      ['Other league', 'Other', []],
    ],
    'Baseball': [
      ['MLB', 'League', [/\bMLB\b/, /major league baseball/]],
      ['Prospects (Minor leagues)', 'College and youth', [/\bbowman\b/, /prospect/, /pro debut/, /minor league/, /\bMiLB\b/]],
      ['College (NCAA)', 'College and youth', [/bowman u(niversity)?\b/, /\bcollege\b/, /\bncaa\b/]],
      ['NPB (Japan)', 'League', [/\bNPB\b/, /\bBBM\b/, /nippon/]],
      ['KBO (Korea)', 'League', [/\bKBO\b/]],
      ['World Baseball Classic and Olympics', 'International', [/samurai japan/, /world baseball classic/, /\bWBC\b/, /olympi/]],
      ['Other league', 'Other', []],
    ],
    'Ice hockey': [
      ['NHL', 'League', [/\bNHL\b/, /national hockey league/]],
      ['AHL', 'League', [/\bAHL\b/]],
      ['Junior hockey (CHL)', 'College and youth', [/\bCHL\b/, /\bOHL\b/, /\bWHL\b/, /\bQMJHL\b/, /junior/]],
      ['PWHL (women)', 'League', [/\bPWHL\b/]],
      ['KHL', 'League', [/\bKHL\b/]],
      ['European leagues', 'League', [/national league/, /\bSHL\b/, /\bDEL\b/, /liiga/, /swiss/]],
      ['International (IIHF, Olympics)', 'International', [/\bIIHF\b/, /olympi/, /world juniors/, /4 nations/]],
      ['Other league', 'Other', []],
    ],
    'Racing': [
      ['Formula 1', 'Series', [/formula ?1\b/, /\bF1\b/]],
      ['Formula 2 and 3', 'Series', [/formula ?[23]\b/, /\bF[23]\b/]],
      ['NASCAR', 'Series', [/nascar/]],
      ['IndyCar', 'Series', [/indy ?car/]],
      ['MotoGP', 'Series', [/moto ?gp/]],
      ['Other series', 'Other', []],
    ],
    'MMA / UFC': [
      ['UFC', 'Organisation', [/\bUFC\b/]],
      ['PFL and Bellator', 'Organisation', [/\bPFL\b/, /bellator/]],
      ['Other organisation', 'Other', []],
    ],
    'Wrestling': [
      ['WWE', 'Organisation', [/\bWWE\b/, /\bWWF\b/]],
      ['AEW', 'Organisation', [/\bAEW\b/]],
      ['Other organisation', 'Other', []],
    ],
    'Golf': [
      ['PGA Tour', 'Tour', [/\bPGA\b/]],
      ['LPGA', 'Tour', [/\bLPGA\b/]],
      ['LIV Golf', 'Tour', [/\bLIV\b/]],
      ['Other', 'Other', []],
    ],
    'Tennis': [
      ['ATP', 'Tour', [/\bATP\b/]],
      ['WTA', 'Tour', [/\bWTA\b/]],
      ['Other', 'Other', []],
    ],
  };
  const DEFAUT = { 'Basketball': 'NBA', 'American football': 'NFL', 'Baseball': 'MLB', 'Ice hockey': 'NHL', 'MMA / UFC': 'UFC', 'Wrestling': 'WWE' };
  // the most specific competitions first: a "Bowman University" set is college, not MLB; "WNBA" is not "NBA"
  const ORDRE = { 'Basketball': ['WNBA', 'College (NCAA)', 'High school and prep', 'G League', 'EuroLeague', 'NBL (Australia)', 'NBA', 'FIBA and Olympics'],
    'Baseball': ['College (NCAA)', 'NPB (Japan)', 'KBO (Korea)', 'World Baseball Classic and Olympics', 'Prospects (Minor leagues)', 'MLB'],
    'Soccer': ['Club World Cup', 'Champions League / UEFA clubs', 'FIFA World Cup', 'UEFA Euro', 'Copa América'] };
  const sports = () => Object.keys(L);
  const de = sport => (L[sport] || []).map(([nom, groupe]) => ({ nom, groupe }));
  /* Words that also appear in a player's biography on the back of a card ("College: Duke", "Olympic gold", "World Cup winner"):
     trusted in a set name, not in the text read on the card (opts.carte). */
  const FAIBLES = /college|ncaa|olympi|world cup|prospect|junior|team set|collector tin|125th|bayern|manchester|real madrid|barcelona|juventus|paris saint|PSG|BVB|draft picks|high school|saudi|super league|\\bWC\\b|swiss|national league/i;
  function detecter(sport, texte, opts = {}) {
    const T = String(texte || ''); if (!L[sport] || !T) return null;
    const liste = [...L[sport]].sort((a, b) => { const o = ORDRE[sport] || []; const ia = o.indexOf(a[0]), ib = o.indexOf(b[0]); return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib); });
    for (const [nom, , mots] of liste) if (mots.some(m => !(opts.carte && FAIBLES.test(m.source)) && new RegExp(m.source, 'i').test(T))) return nom;
    return null;
  }
  const defaut = sport => DEFAUT[sport] || null;
  // options of a <select>, grouped
  function options(sport, choisi) {
    const g = {}; for (const { nom, groupe } of de(sport)) (g[groupe] = g[groupe] || []).push(nom);
    const o = n => `<option${n === choisi ? ' selected' : ''}>${n.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</option>`;
    return `<option value="">Not sure</option>` + Object.entries(g).map(([k, v]) => `<optgroup label="${k}">${v.map(o).join('')}</optgroup>`).join('');
  }
  window.Ligues = { sports, de, detecter, defaut, options };
})();
