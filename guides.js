/* Step instructions with a sketch for each view of the scan.
   Shown before each step (setting "Step instructions") and listed in Learn → How the scan works.
   Sketch colours: card white/blue, phone grey outline, light amber, arrows amber. */
(() => {
  const A = '#FFB224', P = '#9AA3B5', T = '#3A4560';
  const carte = (x, y, w, h, extra = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="4" fill="#FFFFFF" ${extra}/><rect x="${x + w * 0.12}" y="${y + h * 0.1}" width="${w * 0.76}" height="${h * 0.8}" rx="2" fill="${T}"/>`;
  const tel = (x, y, w, h, rot = 0) => `<g transform="rotate(${rot} ${x + w / 2} ${y + h / 2})"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="9" fill="none" stroke="${P}" stroke-width="3"/><circle cx="${x + w / 2}" cy="${y + 8}" r="2.5" fill="${P}"/></g>`;
  const fleche = (d, w = 4) => `<path d="${d}" fill="none" stroke="${A}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const table = y => `<path d="M10 ${y}H290" stroke="${P}" stroke-width="2" stroke-dasharray="6 5"/><text x="286" y="${y + 16}" fill="${P}" font-size="11" text-anchor="end">table</text>`;
  const telProfil = (x, y, ang) => `<g transform="rotate(${ang} ${x} ${y})"><rect x="${x - 4}" y="${y - 38}" width="8" height="76" rx="3" fill="${P}"/></g>`;
  const lampe = (x, y, rot = 0) => `<g transform="rotate(${rot} ${x} ${y})"><rect x="${x - 7}" y="${y - 14}" width="14" height="22" rx="3" fill="${P}"/><path d="M${x - 9} ${y + 8}h18l-3 6h-12z" fill="${A}"/></g>`;
  const svg = inner => `<svg viewBox="0 0 300 190" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" font-family="Inter,system-ui,sans-serif">${inner}</svg>`;
  const legende = (x, y, t, anchor = 'middle') => `<text x="${x}" y="${y}" fill="#FFFFFF" font-size="12" text-anchor="${anchor}">${t}</text>`;

  const G = {
    cadre: { niveau: 'Standard', titre: 'Overview',
      texte: 'The phone looks straight down at the card, which fills the white frame on the screen.',
      points: ['Card out of its sleeve, flat on the reference sheet or a plain dark cloth', 'Phone parallel to the table, about 15–20 cm above', 'Hold still: the photo is taken by itself'],
      croquis: svg(`${tel(95, 12, 110, 168)}<rect x="113" y="38" width="74" height="104" rx="3" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-dasharray="5 4"/>${carte(118, 43, 64, 94)}${legende(60, 98, 'phone flat')}${legende(240, 98, 'card fills')}${legende(240, 113, 'the frame')}`) },
    coins: { niveau: 'Standard', titre: 'The 4 corners',
      texte: 'Come close to each corner in turn. The small sketch on the screen shows which corner is next.',
      points: ['About 10 cm from the card, phone still flat', 'Put the corner shown inside the large bracket', 'Wait for the tick, then move to the next corner'],
      croquis: svg(`${carte(30, 40, 80, 112)}<circle cx="36" cy="46" r="20" fill="none" stroke="${A}" stroke-width="3"/>${fleche('M60 60 L150 80')}<rect x="160" y="22" width="120" height="148" rx="12" fill="none" stroke="${P}" stroke-width="3"/><path d="M190 60h60M190 60v80" stroke="#FFFFFF" stroke-width="6" stroke-linecap="round"/><path d="M184 52h30M184 52v30" stroke="${A}" stroke-width="3"/>${legende(220, 185, 'corner in the bracket')}`) },
    bords: { niveau: 'Standard', titre: 'The 4 edges',
      texte: 'Come close to the middle of each edge in turn, as for the corners.',
      points: ['About 10 cm from the card, phone flat', 'Lay the middle of the edge shown on the white line', 'Wait for the tick, then the next edge'],
      croquis: svg(`${carte(30, 40, 80, 112)}<path d="M110 78v36" stroke="${A}" stroke-width="5" stroke-linecap="round"/>${fleche('M118 96 L160 96')}<rect x="170" y="22" width="110" height="148" rx="12" fill="none" stroke="${P}" stroke-width="3"/><rect x="196" y="40" width="34" height="112" fill="#FFFFFF"/><path d="M230 40v112" stroke="${A}" stroke-width="3" stroke-dasharray="6 4"/>${legende(225, 185, 'edge on the line')}`) },
    cercle: { niveau: 'Standard', titre: 'Circle with the light',
      texte: 'The phone light turns on. Tilt the phone a little and go all the way round the card, following the arrow.',
      points: ['Whole card in view, phone tilted about 15°', 'Move slowly round the card, like the hand of a clock', 'Light reflections show scratches and dents'],
      croquis: svg(`${carte(118, 48, 64, 94)}<ellipse cx="150" cy="95" rx="105" ry="78" fill="none" stroke="${A}" stroke-width="3" stroke-dasharray="8 6"/>${fleche('M243 60 l12 4 l-3 -13', 3)}${tel(232, 104, 34, 56, 20)}<path d="M240 118 L184 104" stroke="${A}" stroke-width="2" opacity=".6"/>${legende(150, 186, 'go all the way round')}`) },
    rasant: { niveau: 'Standard', titre: 'Low-angle light',
      texte: 'Tilt the phone much more, about 30°, toward each side shown by the arrow. The light then skims the card and shows creases and dents.',
      points: ['Light stays on', 'One view per side: 4 views', 'Card stays flat; only the phone tilts'],
      croquis: svg(`${table(150)}<rect x="110" y="144" width="90" height="6" fill="#FFFFFF"/>${telProfil(70, 92, -58)}<path d="M84 112 L170 146" stroke="${A}" stroke-width="3" stroke-dasharray="4 4"/><path d="M84 112 L120 146" stroke="${A}" stroke-width="2" opacity=".6"/><path d="M60 140 A40 40 0 0 1 72 112" fill="none" stroke="#FFFFFF" stroke-width="2"/>${legende(48, 132, '30°')}${legende(155, 175, 'light skims the card')}`) },
    balayage: { niveau: 'Deep', titre: 'Side sweep (Deep)',
      texte: 'For each edge of the card: start above the card, then lower the phone slowly toward the table. Then turn the card a quarter turn.',
      points: ['The card stays flat on the table', 'Lower slowly, nearly down to the table', '4 times: one per edge, a quarter turn between each'],
      croquis: svg(`${table(150)}<rect x="170" y="143" width="90" height="6" fill="#FFFFFF"/><path d="M172 29 L190 144" stroke="#FFB224" stroke-width="1.5" stroke-dasharray="3 4" opacity=".45"/><g opacity=".45" transform="rotate(70 172 29)"><rect x="168" y="7" width="8" height="44" rx="3" fill="#9AA3B5"/></g><path d="M124 61 L190 144" stroke="#FFB224" stroke-width="1.5" stroke-dasharray="3 4" opacity=".7"/><g opacity=".7" transform="rotate(43 124 61)"><rect x="120" y="39" width="8" height="44" rx="3" fill="#9AA3B5"/></g><path d="M94 116 L190 144" stroke="#FFB224" stroke-width="1.5" stroke-dasharray="3 4" opacity="1"/><g opacity="1" transform="rotate(14 94 116)"><rect x="90" y="94" width="8" height="44" rx="3" fill="#9AA3B5"/></g>${fleche('M150 12 Q72 30 60 110')}<path d="M52 98 l8 14 l10 -12" fill="none" stroke="#FFB224" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>${legende(240, 50, 'camera aimed')}${legende(240, 66, 'at the card,')}${legende(240, 82, 'lower slowly')}`) },
    lumext: { niveau: 'Deep', titre: 'Side lamp (Deep)',
      texte: 'Phone light off. A desk lamp or a second phone light shines across the card from one side; the phone stays flat above.',
      points: ['Lamp on the table, 20–30 cm from the card, shining across it', 'Phone flat above the card', '4 views: turn the card a quarter turn between each'],
      croquis: svg(`${carte(130, 50, 64, 94)}${tel(112, 22, 100, 150)}${lampe(48, 97, 90)}<path d="M62 97 L128 80M62 97 L128 97M62 97 L128 114" stroke="${A}" stroke-width="2" stroke-dasharray="4 4"/>${legende(48, 140, 'lamp at')}${legende(48, 155, 'the side')}${legende(262, 97, 'phone')}${legende(262, 112, 'flat')}`) },
    pro: { niveau: 'Pro', titre: 'Pro: stand, LED lamp and UV',
      texte: 'The phone stays still on a stand above the card. You move the LED lamp around the card (8 places shown in orange), then shine light through the card, then the UV lamp.',
      points: ['Phone on a stand or a pile of books, card fully in view', 'Room light down; each photo is taken by itself when everything is still', 'No UV lamp or no clear support: tap Skip'],
      croquis: svg(`${carte(126, 72, 48, 70)}<rect x="108" y="14" width="84" height="14" rx="4" fill="${P}"/><path d="M114 28v10M186 28v10" stroke="${P}" stroke-width="3"/>${legende(150, 10, 'phone on a stand')}${[0, 1, 2, 3, 4, 5, 6, 7].map(i => { const a = i * Math.PI / 4 - Math.PI / 2, x = 150 + Math.cos(a) * 92, y = 107 + Math.sin(a) * 56; return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="9" fill="${i === 1 ? A : 'none'}" stroke="${A}" stroke-width="2"/><text x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}" font-size="10" text-anchor="middle" fill="${i === 1 ? '#05070D' : A}">${i + 1}</text>`; }).join('')}${legende(150, 186, 'LED lamp at each place, one after the other')}`) },
    signature: { niveau: 'Autograph', titre: 'Autograph',
      texte: 'A few photos of the signature: the whole card, then close up, then with the light at an angle.',
      points: ['Signature side up, card flat', 'Close-up: the signature fills most of the screen', 'Follow the line on the screen for each photo'],
      croquis: svg(`${carte(40, 40, 76, 110)}<path d="M54 118 q10 -22 18 -4 t16 -6 t14 2" fill="none" stroke="#FFFFFF" stroke-width="3"/>${fleche('M124 95 L160 95')}<rect x="168" y="22" width="112" height="148" rx="12" fill="none" stroke="${P}" stroke-width="3"/><path d="M184 110 q22 -50 40 -8 t34 -14 t20 6" fill="none" stroke="${T}" stroke-width="6"/><rect x="176" y="40" width="96" height="112" fill="none" stroke="#FFFFFF" stroke-width="1" opacity=".3"/>${legende(224, 185, 'signature close up')}`) }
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
