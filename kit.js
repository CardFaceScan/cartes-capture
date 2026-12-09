/* Pro kit: what is needed for the Pro scan, why, the specifications, and recommended models with a paid link.
   We sell nothing and ship nothing: the links go to the shop. Fill `modeles` once chosen:
   { nom, prix: 'CHF 29.90', boutique: 'Galaxus', url: 'https://…', image: 'kit/xxx.jpg' (photo from the affiliate programme or our own) } */
(() => {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ICONES = {
    support: '<path d="M12 4v10M7 4h10M12 14l-6 6M12 14l6 6"/><rect x="9" y="2" width="6" height="4" rx="1"/>',
    led: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.5 10.9V16h7v-2.1A6 6 0 0 0 12 3z"/>',
    uv: '<path d="M4 20l7-7"/><rect x="10" y="5" width="9" height="9" rx="2" transform="rotate(45 14.5 9.5)"/><path d="M20 2l-2 2M22 6h-2M16 2v2"/>',
    fond: '<rect x="3" y="5" width="18" height="14" rx="2"/><rect x="9" y="8" width="6" height="8" rx="1"/>'
  };
  const KIT = [
    { id: 'support', nom: 'Phone stand', pourquoi: 'Holds the phone still, flat above the card, so that every Pro view is taken from exactly the same place. Only the light moves.',
      specs: ['Holds the phone flat, camera facing down', '20 to 30 cm above the table', 'Does not wobble when you touch the screen'],
      astuce: 'No stand? A pile of books on each side with a ruler across, or a glass shelf, works too: what matters is that the phone does not move.', modeles: [{ nom: 'Telesin flexible magnetic smartphone tripod', note: 'Bendable legs: fold them to hold the phone flat above the card', prix: 'CHF 26.00', boutique: 'Galaxus', url: 'https://www.galaxus.ch/fr/search?q=Telesin%20flexibles%20magnetisches%20Smartphone%20Tripod' }] },
    { id: 'led', nom: 'LED lamp', pourquoi: 'Lit from 8 positions around the card, it shows the relief: scratches, dents, print lines and wear that the phone light hides.',
      specs: ['Small and easy to move, or on a flexible arm', 'Neutral white light, about 5000 K', 'Good colour rendering (CRI 90 or more)', 'Steady light, no flicker'], modeles: [{ nom: 'Wuben E7 (6 cm, 1800 lm)', note: 'Small and bright; use a low mode to avoid glare', prix: 'CHF 28.90', boutique: 'Galaxus', url: 'https://www.galaxus.ch/fr/search?q=Wuben%20E7' }] },
    { id: 'uv', nom: 'UV lamp (365 nm)', pourquoi: 'Under ultraviolet light, repairs, glue, cleaning products and some re-coloured areas glow differently from the original card.',
      specs: ['Wavelength 365 nm (not 395 nm, which gives mostly violet light and shows less)', 'With a filter (black glass) if possible', 'Small torch type is enough'],
      astuce: 'Never look into the beam and do not point it at anyone. Keep it away from children.', modeles: [{ nom: 'Wuben E19UV penlight', note: '365 nm with a black filter lens, 2 × AAA batteries', prix: 'CHF 25.90', boutique: 'Galaxus', url: 'https://www.galaxus.ch/fr/search?q=Wuben%20E19UV' }, { nom: 'AAA batteries (e.g. Varta Longlife Power, 12 pcs)', note: 'For the UV lamp', prix: 'CHF 7.90', boutique: 'Galaxus', url: 'https://www.galaxus.ch/fr/search?q=Varta%20Longlife%20Power%20AAA' }] },
    { id: 'fond', nom: 'Dark mat background and reference sheet', pourquoi: 'A dark, non-shiny background lets the app find the card edges; the reference sheet calibrates size and colour.',
      specs: ['Matte black or very dark (felt, card, mouse mat)', 'The SpiralGrade reference sheet, printed on A4 or A5'], feuille: true, modeles: [] }
  ];
  const icone = id => `<svg viewBox="0 0 24 24" width="40" height="40" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${ICONES[id]}</svg>`;
  const modele = m => `<a class="modele" href="${esc(m.url)}" target="_blank" rel="noopener sponsored">${m.image ? `<img src="${esc(m.image)}" alt="" loading="lazy">` : '<span class="img"></span>'}<span><b>${esc(m.nom)}</b>${m.note ? `<span class="small">${esc(m.note)}</span>` : ''}<span class="small">${esc(m.prix || '')}${m.boutique ? ' · ' + esc(m.boutique) : ''} · price when we bought it</span><span class="paye">${m.paye ? 'Paid link' : 'Tested by us'}</span></span></a>`;

  function renderKit(el) {
    el.innerHTML = `<div class="tete"><button type="button" class="retour rond" data-retour aria-label="Back"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6"/></svg></button><h1>Pro kit</h1></div>
     <p>The Pro scan sees what the phone alone cannot: fine scratches, surface wear and repairs. For that it needs the phone held still and two lamps moved around the card.</p>
     <p class="small">We do not sell the kit. Below: what each item is for, what to look for, and models we recommend. Links marked “Paid link” earn us a small commission at no extra cost to you; it does not change our choice.</p>
     ${KIT.map(k => `<div class="kitItem"><div class="kitTete">${icone(k.id)}<h2>${esc(k.nom)}</h2></div>
       <p>${esc(k.pourquoi)}</p>
       <ul class="small">${k.specs.map(s => `<li>${esc(s)}</li>`).join('')}</ul>
       ${k.astuce ? `<p class="small astuce">${esc(k.astuce)}</p>` : ''}
       ${k.feuille ? '<p><a href="#" class="lien lienFeuille">Open the reference sheet</a></p>' : ''}
       ${k.modeles.length ? `<p class="small"><b>What we use</b></p><div class="modeles">${k.modeles.map(modele).join('')}</div>` : k.feuille ? '' : '<p class="small"><span class="bientot">Recommended models · coming soon</span></p>'}
     </div>`).join('')}
     <div class="barre"><button type="button" data-va="guidescan">How to scan</button></div>`;
  }
  window.Kit = { KIT, renderKit };
})();
