/* Leagues and competitions of sports cards, by sport: only those for which cards are made.
   Used to classify sports cards beyond the sport (scan form, quick add, library and catalogue filters).
   detecter(sport, text) proposes one from the set name or the text read on the card; defaut(sport) is the main league
   used for catalogue sets that name none (e.g. a "Topps Chrome Basketball" set is NBA). */
(() => {
  // [name, group, keywords (regular expressions, case-insensitive)]
  // Order = popularity of the cards (most collected first). Checked by web research in December 2026 (sources in OneDrive: pistes/LIGUES_SOURCES.md).
  const CLUBS_PL = [/manchester united/, /manchester city/, /\bman utd\b/, /\bman city\b/, /liverpool/, /arsenal/, /chelsea/, /tottenham/];
  const CLUBS_LIGA = [/real madrid/, /\bbarcelona\b/, /\bbar[cç]a\b/, /atl[eé]tico/];
  const CLUBS_BUNDES = [/\bFC Bayern\b/, /bayern m[uü]nchen/, /\bBVB\b/, /dortmund/];
  const CLUBS_SERIEA = [/juventus/, /\bAC Milan\b/, /\binter(nazionale)?\b(?! miami)/, /\bnapoli\b/, /\bAS Roma\b/];
  const CLUBS_L1 = [/paris saint.?germain/, /\bPSG\b/, /olympique (de )?marseille/, /olympique lyonnais/];
  const CLUBS_MLS = [/inter miami/, /\bLA Galaxy\b/];
  const L = {
    'Soccer': [
      ['Premier League', 'League', [/premier league/, /\bEPL\b/, /\bP\/L\b/, ...CLUBS_PL]],
      ['Champions League / UEFA clubs', 'Competition', [/champions league/, /\bUCL\b/, /\bUCC\b/, /uefa club comp/, /europa league/, /conference league/, /merlin/]],
      ['FIFA World Cup', 'Competition', [/world cup/, /\bFIFA\b/, /qatar 2022/, /\bWC\b/]],
      ['LaLiga', 'League', [/la ?liga/, /megacracks/, ...CLUBS_LIGA]],
      ['Bundesliga', 'League', [/bundesliga/, ...CLUBS_BUNDES]],
      ['Serie A', 'League', [/serie a\b/, /calcio/, /calciatori/, ...CLUBS_SERIEA]],
      ['Ligue 1', 'League', [/ligue 1/, ...CLUBS_L1]],
      ['UEFA Euro', 'Competition', [/\beuro ?'?\d{2}\b/, /\beuro 20\d\d/, /road to euro/, /uefa euro/]],
      ['MLS', 'League', [/\bMLS\b/, /major league soccer/, ...CLUBS_MLS]],
      ['Club World Cup', 'Competition', [/club world cup/]],
      ["Women's football (NWSL, UWCL)", 'League', [/\bNWSL\b/, /\bUWCL\b/, /women'?s champions league/]],
      ['Copa América', 'Competition', [/copa am[eé]rica/]],
      ['K League', 'League', [/k.?league/]],
    ],
    'Basketball': [
      ['NBA', 'League', [/\bNBA\b/, /national basketball association/]],
      ['College (NCAA)', 'College and youth', [/bowman u(niversity)?\b/, /\bcollege\b/, /\bncaa\b/, /draft picks/, /contenders draft/, /chronicles draft/]],
      ['WNBA', 'League', [/\bWNBA\b/]],
      ['High school and prep', 'College and youth', [/mcdonald'?s all.?american/, /overtime elite/, /\bOTE\b/, /high school/]],
      ['EuroLeague', 'League', [/euro.?league/]],
      ['NBL (Australia)', 'League', [/\bNBL\b/]],
      ['G League', 'League', [/g.?league/]],
      ['FIBA and Olympics', 'International', [/\bfiba\b/, /olympi/]],
    ],
    'American football': [
      ['NFL', 'League', [/\bNFL\b/, /national football league/]],
      ['College (NCAA)', 'College and youth', [/bowman u(niversity)?\b/, /\bcollege\b/, /\bncaa\b/, /draft picks/, /contenders draft/]],
      ['UFL', 'League', [/\bUFL\b/, /\bXFL\b/, /\bUSFL\b/]],
    ],
    'Baseball': [
      ['MLB', 'League', [/\bMLB\b/, /major league baseball/]],
      ['Prospects (Minor leagues)', 'College and youth', [/\bbowman\b/, /prospect/, /pro debut/, /minor league/, /\bMiLB\b/]],
      ['NPB (Japan)', 'League', [/\bNPB\b/, /\bBBM\b/, /nippon/]],
      ['World Baseball Classic and Olympics', 'International', [/samurai japan/, /world baseball classic/, /\bWBC\b/, /olympi/]],
      ['College (NCAA)', 'College and youth', [/bowman u(niversity)?\b/, /\bcollege\b/, /\bncaa\b/]],
    ],
    'Ice hockey': [
      ['NHL', 'League', [/\bNHL\b/, /national hockey league/]],
      ['Junior hockey (CHL)', 'College and youth', [/\bCHL\b/, /\bOHL\b/, /\bWHL\b/, /\bQMJHL\b/, /junior/]],
      ['PWHL (women)', 'League', [/\bPWHL\b/]],
      ['AHL', 'League', [/\bAHL\b/]],
      ['International (Team Canada, USA Hockey, Olympics)', 'International', [/\bIIHF\b/, /olympi/, /world juniors/, /team canada/, /usa hockey/, /4 nations/]],
      ['European leagues and KHL', 'League', [/\bKHL\b/, /national league/, /\bSHL\b/, /\bDEL\b/, /liiga/, /swiss/]],
    ],
    'Racing': [
      ['Formula 1', 'Series', [/formula ?1\b/, /\bF1\b/, /mclaren/, /ferrari/, /red bull racing/, /mercedes.?amg/]],
      ['NASCAR', 'Series', [/nascar/]],
      ['IndyCar', 'Series', [/indy ?car/]],
      ['Formula 2 and 3', 'Series', [/formula ?[23]\b/, /\bF[23]\b/]],
      ['MotoGP', 'Series', [/moto ?gp/]],
    ],
    'MMA / UFC': [
      ['UFC', 'Organisation', [/\bUFC\b/]],
      ['PFL and Bellator', 'Organisation', [/\bPFL\b/, /bellator/, /professional fighters/]],
    ],
    'Wrestling': [
      ['WWE', 'Organisation', [/\bWWE\b/, /\bWWF\b/]],
      ['AEW', 'Organisation', [/\bAEW\b/]],
    ],
    'Golf': [
      ['PGA Tour', 'Tour', [/\bPGA\b/]],
      ['LIV Golf', 'Tour', [/\bLIV\b/]],
    ],
    'Tennis': [
      ['ATP and WTA tours', 'Tour', [/\bATP\b/, /\bWTA\b/, /tennis/]],
    ],
    'Australian rules football': [
      ['AFL', 'League', [/\bAFL\b(?!W)/, /footy stars/, /teamcoach/]],
      ['AFLW (women)', 'League', [/\bAFLW\b/]],
    ],
    'Rugby league': [
      ['NRL', 'League', [/\bNRL\b(?!W)/, /traders/, /rivalry/, /league heroes/]],
      ['NRLW (women)', 'League', [/\bNRLW\b/]],
      ['State of Origin', 'Competition', [/state of origin/]],
    ],
    'Rugby union': [
      ['International (national teams)', 'International', [/springbok/, /all blacks/, /six nations/, /rugby world cup/, /wallabies/, /weet.?bix/, /collectaboks/]],
      ['Premiership (England)', 'League', [/premiership/, /exeter chiefs/, /northampton/, /blindside/]],
      ['Japan Rugby League One', 'League', [/league one/, /japan rugby/]],
    ],
    'Cricket': [
      ['International (national teams)', 'International', [/england cricket/, /cricket australia/, /\bECB\b/, /ashes/, /legends of the game/]],
      ['The Hundred', 'Competition', [/the hundred/]],
      ['IPL', 'League', [/\bIPL\b/, /indian premier league/]],
      ['Big Bash League', 'League', [/big bash/, /\bBBL\b/]],
    ],
    'Darts': [
      ['PDC World Championship', 'Competition', [/world championship/, /world darts championship/]],
      ['PDC Premier League', 'Competition', [/premier league/]],
      ['PDC World Cup', 'Competition', [/world cup/]],
    ],
    'Lacrosse': [
      ['PLL (Premier Lacrosse League)', 'League', [/\bPLL\b/, /premier lacrosse/]],
      ['NLL (National Lacrosse League)', 'League', [/\bNLL\b/, /national lacrosse league/]],
      ['Athletes Unlimited', 'League', [/athletes unlimited/, /\bAU\b/]],
      ['College (NCAA)', 'College and youth', [/college/, /ncaa/, /nittany/]],
    ],
    'Softball': [
      ['AUSL (Athletes Unlimited)', 'League', [/\bAUSL\b/, /athletes unlimited/, /\bAU\b/]],
      ['College (NCAA)', 'College and youth', [/college/, /ncaa/, /wildcats/, /huskies/]],
    ],
    'Volleyball': [
      ['Athletes Unlimited and LOVB', 'League', [/athletes unlimited/, /\bLOVB\b/, /\bAU\b/]],
      ['National teams', 'International', [/national team/, /olympi/]],
    ],
    'Bull riding and rodeo': [
      ['PBR (Professional Bull Riders)', 'Organisation', [/\bPBR\b/, /bull riders/]],
    ],
    'Pickleball': [
      ['PPA Tour', 'Tour', [/\bPPA\b/, /pickleball/]],
    ],
    'Cycling': [
      ['Tour de France', 'Race', [/tour de france/]],
      ["Giro d'Italia", 'Race', [/giro/]],
    ],
    'Disc golf': [
      ['Disc Golf Pro Tour', 'Tour', [/\bDGPT\b/, /disc golf pro tour/]],
    ],
    'Olympic sports': [
      ['Summer Olympics', 'Games', [/summer/, /paris 2024/, /london 2012/, /\bLA ?28\b/]],
      ['Winter Olympics', 'Games', [/winter/, /milano cortina/]],
    ],
  };

  // Combat sports: one sub-menu with the discipline and its organisation
  L['Combat sports'] = [
    ['Boxing', 'Boxing', [/boxing/, /\bboxe\b/, /\bWBC\b/, /\bWBA\b/]],
    ['MMA – UFC', 'MMA', [/\bUFC\b/]],
    ['MMA – PFL and Bellator', 'MMA', [/\bPFL\b/, /bellator/, /professional fighters/]],
    ['Wrestling – WWE', 'Wrestling', [/\bWWE\b/, /\bWWF\b/]],
    ['Wrestling – AEW', 'Wrestling', [/\bAEW\b/]],
    ['Slap fighting', 'Other combat', [/slap/]],
  ];
  delete L['MMA / UFC']; delete L['Wrestling'];
  // Other sports: each sport with its leagues ("Cricket – IPL"), then the sports without a league
  const AUTRES = ['Australian rules football', 'Bull riding and rodeo', 'Cricket', 'Cycling', 'Darts', 'Disc golf', 'Lacrosse', 'Olympic sports', 'Pickleball', 'Rugby league', 'Rugby union', 'Softball', 'Volleyball'];
  L['Other sports'] = [];
  for (const sp of AUTRES) {
    for (const [nom, , mots] of L[sp]) L['Other sports'].push([`${sp} – ${nom}`, sp, [...mots, new RegExp(sp.split(' ')[0], 'i')].filter((m, i, a) => i < a.length - 1 || L[sp].length === 1)]);
    delete L[sp];
  }
  for (const sp of ['Athletics', 'Billiards', 'Bowling', 'Chess', 'Curling', 'eSports', 'Gymnastics', 'Horse racing', 'Poker', 'Table tennis'])
    L['Other sports'].push([sp, 'Other', [new RegExp(sp === 'eSports' ? 'e.?sports' : sp === 'Athletics' ? 'athletics|track and field' : sp, 'i')]]);
  // cards saved with an older category: where they belong now
  const ANCIEN = { 'MMA / UFC': ['Combat sports', 'MMA – UFC'], 'Wrestling': ['Combat sports', 'Wrestling – WWE'], 'Boxing': ['Combat sports', 'Boxing'], 'Other sport': ['Other sports', ''], 'Cycling': ['Other sports', ''] };
  const DEFAUT = { 'Basketball': 'NBA', 'American football': 'NFL', 'Baseball': 'MLB', 'Ice hockey': 'NHL' };
  // detection: the most specific first ("Bowman University" is college, not prospects; a competition set beats the club names in it)
  const ORDRE = { 'Basketball': ['WNBA', 'College (NCAA)', 'High school and prep', 'G League', 'EuroLeague', 'NBL (Australia)', 'NBA', 'FIBA and Olympics'],
    'Baseball': ['College (NCAA)', 'NPB (Japan)', 'World Baseball Classic and Olympics', 'Prospects (Minor leagues)', 'MLB'],
    'Soccer': ["Women's football (NWSL, UWCL)", 'Club World Cup', 'Champions League / UEFA clubs', 'FIFA World Cup', 'UEFA Euro', 'Copa América', 'K League', 'MLS', 'Premier League', 'LaLiga', 'Bundesliga', 'Serie A', 'Ligue 1'],
    'Racing': ['Formula 2 and 3', 'Formula 1'],
    'Other sports': ['Australian rules football – AFLW (women)', 'Rugby league – NRLW (women)', 'Rugby league – State of Origin'],
    'Ice hockey': ['PWHL (women)', 'International (Team Canada, USA Hockey, Olympics)', 'Junior hockey (CHL)', 'AHL', 'European leagues and KHL', 'NHL'] };
  const sports = () => Object.keys(L);
  const de = sport => (L[sport] || []).map(([nom, groupe]) => ({ nom, groupe }));
  /* Words that also appear in a player's biography on the back of a card ("College: Duke", "Olympic gold", "World Cup winner"):
     trusted in a set name, not in the text read on the card (opts.carte). */
  const FAIBLES = /college|ncaa|olympi|world cup|prospect|junior|draft picks|high school|saudi|super league|WC|swiss|national league|team canada|usa hockey|bayern|dortmund|BVB|manchester|man utd|man city|liverpool|arsenal|chelsea|tottenham|real madrid|barcelona|bar\[c|atl\[e|juventus|milan|inter|napoli|roma|paris saint|PSG|marseille|lyonnais|miami|galaxy|mclaren|ferrari|red bull|mercedes|tennis/i;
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
  const migrer = cat => ANCIEN[cat] || null;
  window.Ligues = { sports, de, detecter, defaut, options, migrer };
})();
