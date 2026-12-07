/* Step instructions with a sketch for each view of the scan.
   Shown before each step (setting "Step instructions") and listed in Learn → How the scan works.
   Sketch colours: card white/blue, phone grey outline, light amber, arrows amber. */
(() => {
  const A = '#FFB224', P = '#9AA3B5', T = '#3A4560', W = '#FFFFFF';
  const r1 = n => Math.round(n * 10) / 10, rad = d => d * Math.PI / 180;
  const svg = inner => `<svg viewBox="0 0 300 200" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" font-family="Inter,system-ui,sans-serif">${inner}</svg>`;
  const txt = (x, y, t, o = {}) => `<text x="${x}" y="${y}" fill="${o.c || W}" font-size="${o.s || 11}" text-anchor="${o.a || 'middle'}"${o.b ? ' font-weight="700"' : ''}>${t}</text>`;
  const fl = (d, w = 3, c = A) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
  /* ---- main view: seen from the side. Table at y 168, card 80 wide lying on it. ---- */
  const TY = 168;
  const table = () => `<path d="M4 ${TY}H200" stroke="${P}" stroke-width="2" stroke-dasharray="6 5"/>${txt(198, TY - 6, 'table', { c: P, s: 10, a: 'end' })}${txt(100, 12, 'SEEN FROM THE SIDE', { c: P, s: 9 })}`;
  const carteP = (x1 = 70, x2 = 150) => `<rect x="${x1}" y="${TY - 5}" width="${x2 - x1}" height="5" rx="1" fill="${W}"/>`;
  // phone in profile: centre (x, y), tilt in degrees (0 = flat, camera facing down; positive = camera turned toward the right)
  const tel = (x, y, tilt = 0, l = 48) => `<g transform="rotate(${-tilt} ${x} ${y})"><rect x="${x - l / 2}" y="${y - 4}" width="${l}" height="8" rx="3" fill="${P}"/><circle cx="${x}" cy="${y + 4}" r="2.6" fill="${A}"/></g>`;
  // what the camera sees: from the lens to two points on the table
  const cone = (x, y, tilt, xa, xb) => { const c = [x + 4 * Math.sin(rad(tilt)), y + 4 * Math.cos(rad(tilt))]; return `<path d="M${r1(c[0])} ${r1(c[1])}L${xa} ${TY - 5}L${xb} ${TY - 5}Z" fill="${A}" fill-opacity=".13" stroke="${A}" stroke-opacity=".55" stroke-dasharray="3 3"/>`; };
  const hauteur = (x, y1, y2, t) => `${fl(`M${x} ${y1 + 2}V${y2 - 2}M${x - 4} ${y1 + 7}l4 -5l4 5M${x - 4} ${y2 - 7}l4 5l4 -5`, 1.5, W)}${txt(x + 7, (y1 + y2) / 2 + 4, t, { a: 'start', s: 10 })}`;
  // tilt angle: a horizontal reference and an arc
  const angle = (x, y, tilt, t, bas = false) => { const R = 30, a = rad(tilt), s = bas ? 1 : -1, ex = x + R * Math.cos(a), ey = y + s * R * Math.sin(a);
    return `<path d="M${x} ${y}h${R + 10}" stroke="${W}" stroke-width="1" stroke-dasharray="2 3" opacity=".8"/><path d="M${x + R} ${y}A${R} ${R} 0 0 ${bas ? 1 : 0} ${r1(ex)} ${r1(ey)}" fill="none" stroke="${W}" stroke-width="1.5"/>${txt(x + R + (bas ? 30 : 22), y + (bas ? -6 : -2), t, { b: true })}`; };
  // a lamp resting on the table, head aimed at angle `ang` below horizontal, toward the right
  const lampeTable = (x, ang, haut = 18) => `<rect x="${x - 9}" y="${TY - 4}" width="18" height="4" rx="1" fill="${P}"/><path d="M${x} ${TY - 4}V${TY - haut}" stroke="${P}" stroke-width="3"/><g transform="rotate(${ang} ${x} ${TY - haut})"><rect x="${x - 2}" y="${TY - haut - 6}" width="15" height="12" rx="2" fill="${P}"/><rect x="${x + 12}" y="${TY - haut - 6}" width="3" height="12" fill="${A}"/></g>`;
  const rayons = (x, y, cibles) => cibles.map(([cx, cy], k) => `<path d="M${x} ${y}L${cx} ${cy}" stroke="${A}" stroke-width="${k === 1 ? 2.2 : 1.3}" stroke-dasharray="5 4" opacity="${k === 1 ? 1 : .6}"/>`).join('');
  /* ---- small view: seen from above, in a box on the right ---- */
  const encart = (titre, inner) => `<g transform="translate(208 18)"><rect x="0" y="0" width="88" height="166" rx="10" fill="#FFFFFF" fill-opacity=".05" stroke="${P}" stroke-opacity=".5"/>${txt(44, 14, 'FROM ABOVE', { c: P, s: 9 })}${inner}${txt(44, 158, titre, { s: 10 })}</g>`;
  const carteH = (x, y, w = 34, h = 48) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="${W}"/><rect x="${x + w * .13}" y="${y + h * .1}" width="${w * .74}" height="${h * .8}" rx="1.5" fill="${T}"/>`;
  const num = (x, y, n, plein) => `<circle cx="${x}" cy="${y}" r="7" fill="${plein ? A : '#0B0F1A'}" stroke="${A}" stroke-width="1.5"/>${txt(x, y + 3.5, n, { s: 9, c: plein ? '#0B0F1A' : A, b: true })}`;
  const lampeH = (x, y, rot) => `<g transform="rotate(${rot} ${x} ${y})"><rect x="${x - 6}" y="${y - 4}" width="9" height="8" rx="1.5" fill="${P}"/><path d="M${x + 3} ${y - 5}v10" stroke="${A}" stroke-width="2.5"/></g>`;
  // the card seen from above at the centre of the box: x 27–61, y 54–102
  const CX = 44, CY = 78;

  const G = {
    cadre: { niveau: 'Standard', titre: 'Overview',
      texte: 'Hold the phone flat, screen up, straight above the card. The card fills the white frame on the screen.',
      points: ['Card out of its sleeve, on the reference sheet or a plain dark cloth', 'Phone parallel to the table, 15–20 cm above the card', 'Hold still: the photo is taken by itself'],
      croquis: svg(`${table()}${carteP()}${cone(110, 52, 0, 66, 154)}${tel(110, 52)}${txt(110, 36, 'phone flat, camera down', { s: 10 })}${hauteur(26, 52, TY, '15–20 cm')}` +
        encart('fills the frame', `<rect x="14" y="26" width="60" height="104" rx="9" fill="none" stroke="${P}" stroke-width="2.5"/><rect x="22" y="44" width="44" height="66" rx="2" fill="none" stroke="${W}" stroke-dasharray="3 2"/>${carteH(25, 47, 38, 60)}`)) },
    coins: { niveau: 'Standard', titre: 'The 4 corners',
      texte: 'Phone still flat, closer: one corner at a time fills the screen. The small sketch on the screen shows which corner is next.',
      points: ['About 10 cm above the corner, phone flat', 'Put the corner shown inside the large bracket', 'Wait for the tick, then move to the next corner'],
      croquis: svg(`${table()}${carteP()}${cone(146, 92, 0, 128, 164)}${tel(146, 92)}${txt(146, 76, 'phone flat, close', { s: 10 })}${hauteur(180, 92, TY, '10 cm')}` +
        encart('corner by corner', `${carteH(27, 54)}${num(27, 54, 1, true)}${num(61, 54, 2)}${num(61, 102, 3)}${num(27, 102, 4)}${fl('M36 46Q44 38 52 46', 1.8)}`)) },
    bords: { niveau: 'Standard', titre: 'The 4 edges',
      texte: 'Same as the corners, but over the middle of each edge.',
      points: ['About 10 cm above the middle of the edge, phone flat', 'Lay the edge shown on the white line', 'Wait for the tick, then the next edge'],
      croquis: svg(`${table()}${carteP()}${cone(146, 92, 0, 128, 164)}${tel(146, 92)}${txt(146, 76, 'phone flat, close', { s: 10 })}${hauteur(180, 92, TY, '10 cm')}` +
        encart('edge by edge', `${carteH(27, 54)}${num(CX, 54, 1, true)}${num(61, CY, 2)}${num(CX, 102, 3)}${num(27, CY, 4)}`)) },
    cercle: { niveau: 'Standard', titre: 'Circle with the light',
      texte: 'The phone light turns on. Tilt the phone a little toward the card and go all the way round it.',
      points: ['Whole card in view, phone tilted about 15°', 'Move slowly round the card, like the hand of a clock', 'The moving reflection shows scratches and dents'],
      croquis: svg(`${table()}${carteP()}${cone(40, 70, 15, 70, 150)}${tel(40, 70, 15)}${angle(40, 70, 15, '15°')}${txt(52, 44, 'phone light on', { s: 10, c: A })}${hauteur(170, 70, TY, '20 cm')}` +
        encart('all the way round', `${carteH(27, 54)}<ellipse cx="${CX}" cy="${CY}" rx="36" ry="46" fill="none" stroke="${A}" stroke-width="2" stroke-dasharray="5 4"/>${fl('M74 50l6 3l1 -7', 2)}<rect x="74" y="80" width="11" height="18" rx="3" fill="none" stroke="${P}" stroke-width="2" transform="rotate(-15 79 89)"/>`)) },
    rasant: { niveau: 'Standard', titre: 'Low-angle light',
      texte: 'Tilt the phone much more, about 30°, from one side of the card at a time. The phone light then skims the card and shows creases and dents.',
      points: ['Phone light stays on', 'Lower and further back than for the circle', 'One view from each side: 4 views. The card does not move'],
      croquis: svg(`${table()}${carteP()}${cone(32, 112, 30, 70, 150)}${tel(32, 112, 30)}${angle(32, 112, 30, '30°')}${txt(118, 130, 'light skims the card', { s: 10, c: A })}` +
        encart('4 sides', `${carteH(27, 54)}${fl('M44 24v18M38 36l6 6l6 -6', 2)}${fl('M84 78h-14M76 72l-6 6l6 6', 2)}${fl('M44 134v-18M38 122l6 -6l6 6', 2)}${fl('M4 78h14M12 72l6 6l-6 6', 2)}${num(44, 30, 1, true)}${num(80, 92, 2)}${num(58, 128, 3)}${num(8, 64, 4)}`)) },
    balayage: { niveau: 'Deep', titre: 'Side sweep (Deep)',
      texte: 'Camera aimed at the card, start high and lower the phone slowly toward the table, from the edge facing you. Then turn the card a quarter turn and do the next edge.',
      points: ['The card stays flat on the table', 'Keep the camera aimed at the card while lowering, nearly down to the table', '4 times: one per edge'],
      croquis: svg(`${table()}${carteP(100, 180)}` + [[72, '.4'], [44, '.7'], [14, '1']].map(([a, o]) => { const x = 140 - 112 * Math.cos(rad(a)), y = TY - 3 - 112 * Math.sin(rad(a)); return `<g opacity="${o}">${cone(x, y, 90 - a, 100, 180)}${tel(x, y, 90 - a, 40)}</g>`; }).join('') + `${fl('M118 24Q40 34 24 120', 3)}${fl('M16 108l8 13l9 -11', 3)}${txt(150, 44, 'lower slowly,', { s: 10 })}${txt(150, 58, 'camera on the card', { s: 10 })}` +
        encart('then ¼ turn', `${carteH(27, 54)}<path d="M27 102h34" stroke="${A}" stroke-width="4"/>${txt(44, 120, 'edge facing you', { s: 9, c: A })}${fl('M70 44A30 30 0 0 1 76 72', 2)}${fl('M71 66l5 6l5 -6', 2)}`)) },
    lumext: { niveau: 'Deep', titre: 'Side lamp (Deep)',
      texte: 'Phone light off. A desk lamp on the table, low, shines across the card. The card and the phone stay still: you move the lamp to each of the 4 sides.',
      points: ['Phone flat, 15–20 cm above the card', 'Lamp on the table, 20–30 cm from the card, light skimming the surface', 'Tap the button for each photo, then move the lamp to the next side'],
      croquis: svg(`${table()}${carteP(90, 170)}${cone(130, 52, 0, 86, 174)}${tel(130, 52)}${txt(130, 36, 'phone flat, light off', { s: 10 })}${lampeTable(24, 12)}${rayons(39, 152, [[90, 156], [130, 162], [170, 166]])}${txt(46, 136, 'lamp low', { s: 10, c: A, a: 'start' })}${angle(39, 152, 8, '10–20°', true)}${fl(`M30 ${TY + 10}H88`, 1.5, W)}${txt(60, TY + 24, '20–30 cm', { s: 10 })}` +
        encart('move the lamp', `${carteH(27, 54)}${lampeH(CX, 34, 90)}${lampeH(80, CY, 180)}${lampeH(CX, 122, -90)}${lampeH(8, CY, 0)}${num(58, 32, 1, true)}${num(80, 98, 2)}${num(30, 124, 3)}${num(8, 58, 4)}`)) },
    pro: { niveau: 'Pro', titre: 'Pro: stand, LED lamp and UV',
      texte: 'The phone stays still on a stand above the card. The LED lamp rests on the table and shines across the card from very low (10–20°), at 8 places around it. Then light through the card, then the UV lamp.',
      points: ['Phone on a stand or a pile of books, 15–20 cm above, card fully in view', 'LED lamp on the table, 20–30 cm from the card, tilted down just enough to skim the surface (10–20°)', 'Room light down; each photo is taken by itself when everything is still', 'Light through the card: lamp under a clear case. UV: lamp above, room dark. Missing one: tap Skip'],
      croquis: svg(`${table()}${carteP(100, 172)}<path d="M108 ${TY}V52M164 ${TY}V52" stroke="${P}" stroke-width="3" opacity=".6"/>${cone(136, 48, 0, 96, 176)}${tel(136, 48, 0, 64)}${txt(136, 30, 'phone on a stand', { s: 10 })}${lampeTable(22, 14, 20)}${rayons(37, 148, [[100, 160], [136, 163], [172, 166]])}${angle(37, 148, 14, '10–20°', true)}${fl(`M28 ${TY + 10}H98`, 1.5, W)}${txt(63, TY + 24, '20–30 cm', { s: 10 })}` +
        encart('8 places', `${carteH(30, 60, 28, 40)}` + [0, 1, 2, 3, 4, 5, 6, 7].map(i => { const a = i * Math.PI / 4 - Math.PI / 2; return num(r1(CX + Math.cos(a) * 32), r1(82 + Math.sin(a) * 44), i + 1, i === 0); }).join(''))) },
    signature: { niveau: 'Autograph', titre: 'Autograph',
      texte: 'A few photos of the signature: the whole card, then close up, then with the light at an angle. Follow the line on the screen for each photo.',
      points: ['Signature side up, card flat', 'Close-up: phone flat about 8 cm above, the signature fills most of the screen', 'Then tilt the phone as shown on the screen for the light views'],
      croquis: svg(`${table()}${carteP()}${cone(110, 112, 0, 86, 134)}${tel(110, 112)}${txt(110, 96, 'phone flat, very close', { s: 10 })}${hauteur(160, 112, TY, '8 cm')}` +
        encart('fills the screen', `<rect x="14" y="26" width="60" height="104" rx="9" fill="none" stroke="${P}" stroke-width="2.5"/><path d="M20 92q12 -34 22 -6t18 -10t10 4" fill="none" stroke="${W}" stroke-width="3"/>`)) }
  };
  const ORDRE = ['cadre', 'coins', 'bords', 'cercle', 'rasant', 'balayage', 'lumext', 'pro', 'signature'];
  function remplirApprendre() {
    const z = document.getElementById('t-prises'); if (!z) return;
    z.innerHTML = '<p>Standard views are used for the grade. Deep and Pro add views that help us improve the grading; each one is explained before it starts. The back of the card is scanned the same way after you flip it.</p>' +
      ORDRE.map((k, i) => { const g = G[k]; return `<div class="prise"><div class="niv">${i + 1} · ${g.niveau}</div>${g.croquis}<h3>${g.titre}</h3><p>${g.texte}</p><ul>${g.points.map(p => `<li>${p}</li>`).join('')}</ul></div>`; }).join('');
  }
  window.GUIDES = G; window.Guides = { ORDRE, remplirApprendre };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', remplirApprendre); else remplirApprendre();
})();
