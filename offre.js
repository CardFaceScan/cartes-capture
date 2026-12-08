/* Plans and pay-per-scan (interface only: no real payment yet).
   Standard is free. Deep and Pro are paid per card, or included in a plan.
   A paid result is kept "pending payment": the card shows its overall grade only, the details and the certificate are locked
   until the pending scans are paid, all together in one payment. No credit, no stored balance.
   "Billing preview" (Account → Settings) turns this on to try the screens; payments are simulated, nothing is charged. */
(() => {
  const lire = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } };
  const ecrire = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* Prices: null = not decided yet (shown "CHF –"). Monthly quotas are placeholders until the prices are set. */
  const PRIX = { deep: null, pro: null };
  const PLANS = [
    { id: 'free', nom: 'Free', mois: 0, pour: 'Everyone', quota: { deep: 0, pro: 0 } },
    { id: 'collector', nom: 'Collector', mois: null, pour: 'Regular collectors', quota: { deep: 10, pro: 0 } },
    { id: 'dealer', nom: 'Dealer', mois: null, pour: 'Fairs, shops, sellers', quota: { deep: 50, pro: 10 } },
    { id: 'pro', nom: 'Pro', mois: null, pour: 'Heavy use', quota: { deep: Infinity, pro: Infinity } }
  ];
  const NIVEAUX = {
    standard: { nom: 'Standard', quoi: 'Overview, corners, edges, light circle, low light. Overall grade and sub-grades.' },
    deep: { nom: 'Deep', quoi: 'Standard + low-angle views and a side lamp: creases, dents and edge damage. Detailed report and certificate.' },
    pro: { nom: 'Pro', quoi: 'Deep + phone on a stand, 8 LED positions and UV light: surface, scratches, restorations. Most detailed report and certificate.' }
  };
  const chf = v => v == null ? 'CHF\u00a0–' : 'CHF\u00a0' + Number(v).toFixed(2);
  const apercu = () => lire('billingPreview', '0') === '1';
  const plan = () => PLANS.find(p => p.id === lire('plan', 'free')) || PLANS[0];
  const moisCle = () => new Date().toISOString().slice(0, 7);
  const utilise = niv => +lire(`quota:${moisCle()}:${niv}`, '0') || 0;

  /* Payment status of a scan that just finished. null = nothing to pay. */
  function statutNouveau(niv, test) {
    if (!apercu() || test || !(niv === 'deep' || niv === 'pro')) return null;
    const q = plan().quota[niv] || 0;
    if (utilise(niv) < q) { ecrire(`quota:${moisCle()}:${niv}`, String(utilise(niv) + 1)); return { statut: 'inclus', niveau: niv, plan: plan().id }; }
    return { statut: 'attente', niveau: niv, prix: PRIX[niv], cree: new Date().toISOString() };
  }
  const enAttente = s => !!(s && s.paiement && s.paiement.statut === 'attente');

  function inclusTexte(p, niv) {
    if (niv === 'standard') return 'Unlimited';
    const q = p.quota[niv];
    return q === Infinity ? 'Unlimited*' : q ? `${q} per month, then ${chf(PRIX[niv])} per card` : `${chf(PRIX[niv])} per card`;
  }

  /* Small line under the scan level buttons (Scan page). */
  function prixNiveau(niv) {
    if (niv === 'standard') return 'Free.';
    const p = plan(), q = p.quota[niv];
    if (q === Infinity) return `Included in your ${p.nom} plan.`;
    if (q) { const r = Math.max(0, q - utilise(niv)); return r ? `Included in your ${p.nom} plan (${r} left this month).` : `${chf(PRIX[niv])} for this card (this month's ${p.nom} scans are used).`; }
    return `${chf(PRIX[niv])} per card, paid after the scan, once you have seen it worked. Or included in a plan.`;
  }

  /* Page "Plans": what each plan includes. */
  function renderPlans(el) {
    const p0 = plan(), ap = apercu();
    const lignes = [
      ['Standard scans', p => inclusTexte(p, 'standard')],
      ['Deep scans', p => inclusTexte(p, 'deep')],
      ['Pro scans', p => inclusTexte(p, 'pro')],
      ['Library, Market, games', () => 'Included'],
      ['Certificate', p => p.quota.deep || p.quota.pro ? 'Deep and Pro' : 'Deep and Pro, once paid']
    ];
    el.innerHTML = `<div class="tete"><button type="button" class="retour rond" data-retour aria-label="Back"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6"/></svg></button><h1>Plans</h1></div>
     <p class="vert" style="display:block"><b>Everything is free during the beta.</b> <span class="small">Plans and prices are being finalised. You will never be charged without choosing a plan or confirming a payment.</span></p>
     <h2 class="titreGroupe">Pay per card</h2>
     <div class="lignes">${['standard', 'deep', 'pro'].map(n => `<div class="ligne"><div><b>${NIVEAUX[n].nom} <span class="prixTag">${n === 'standard' ? 'Free' : chf(PRIX[n])}</span></b><span>${NIVEAUX[n].quoi}</span></div></div>`).join('')}</div>
     <p class="small">A Deep or Pro result is paid after the scan, once you have seen that it worked. Until then the card shows its overall grade; the detailed report and the certificate unlock with the payment. Several pending cards are paid together, in one payment.</p>
     <h2 class="titreGroupe">Monthly plans</h2>
     <div class="plans">${PLANS.map(p => `<div class="plan${p.id === p0.id ? ' actuel' : ''}"><div class="planTete"><b>${p.nom}</b><span class="prixTag">${p.mois === 0 ? 'Free' : (p.mois == null ? 'CHF –' : chf(p.mois)) + ' / month'}</span></div><span class="small">${p.pour}</span>
       <dl>${lignes.map(([l, f]) => `<dt>${l}</dt><dd>${esc(f(p))}</dd>`).join('')}</dl>
       ${p.id === p0.id ? '<span class="pill">Your plan</span>' : `<button type="button" class="petit" data-plan="${p.id}"${ap ? '' : ' disabled'}>${ap ? 'Choose (preview, no payment)' : 'Coming soon'}</button>`}</div>`).join('')}</div>
     <p class="small">* Unlimited within normal use (fair use): one person scanning their own cards or stock. Plans renew each month and can be cancelled at any time; unused scans do not carry over.</p>
     <h2 class="titreGroupe">How reliable is each level?</h2>
     <div class="lignes">${['standard', 'deep', 'pro'].map(n => `<div class="ligne"><div><b>${NIVEAUX[n].nom}</b><span>Agreement with official grades: being measured</span></div></div>`).join('')}</div>
     <p class="small">We will publish it once enough cards scanned here have come back from PSA, BGS or SGC. Enter the official grade of your graded cards in the Library to help.</p>`;
  }

  /* Account → Plan & billing. */
  async function renderFacturation(el) {
    const p = plan(), ap = apercu();
    let sc = []; try { sc = await DB.tout('cartes'); } catch (e) {}
    const att = sc.filter(enAttente), payes = sc.filter(s => s.paiement && s.paiement.statut === 'payee');
    const nom = s => (s.champs && (s.champs.joueur || [s.champs.serie, s.champs.numero && '#' + s.champs.numero].filter(Boolean).join(' '))) || 'Card scanned ' + String(s.cree).slice(0, 10);
    const total = att.every(s => s.paiement.prix != null) ? att.reduce((t, s) => t + s.paiement.prix, 0) : null;
    el.innerHTML = `<div class="lignes">
      <button type="button" class="ligne" data-va="plans"><div><b>Your plan: ${p.nom}</b><span>${p.id === 'free' ? 'Standard scans free. Deep and Pro paid per card' : 'Deep: ' + inclusTexte(p, 'deep') + ' · Pro: ' + inclusTexte(p, 'pro')}. Compare plans</span></div><svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>
      <div class="ligne" style="display:block"><b>Waiting for payment <span class="pill">${att.length}</span></b>
       <span>${att.length ? 'Paid together, in one payment. Until then these cards show their overall grade only.' : 'Nothing to pay. Deep and Pro results you have not paid yet appear here.'}</span>
       ${att.length ? `<ul class="attente">${att.map(s => `<li><span>${esc(nom(s))} · ${NIVEAUX[s.paiement.niveau].nom}</span><b>${chf(s.paiement.prix)}</b></li>`).join('')}<li class="total"><span>Total</span><b>${total == null ? 'CHF –' : chf(total)}</b></li></ul>
        <div class="barre"><button type="button" class="prim petit" id="btnPayer"${ap ? '' : ' disabled'}>${ap ? 'Simulate payment (preview)' : 'Pay all · opens with the online account'}</button></div>` : ''}</div>
      <div class="ligne"><div><b>Payment history</b><span>${payes.length ? payes.length + ' card(s) unlocked' + (payes.some(s => s.paiement.demo) ? ' (preview, nothing charged)' : '') : 'No payment yet.'} Receipts are sent by e-mail by the payment provider.</span></div></div>
      <div class="ligne"><div><b>Payment method and subscription <span class="bientot">· coming soon</span></b><span>Card, Apple Pay, Google Pay (TWINT for single payments in Switzerland). Change or cancel at any time.</span></div></div>
     </div>`;
    const b = el.querySelector('#btnPayer');
    if (b) b.onclick = async () => {
      if (b.dataset.ok !== '1') { b.dataset.ok = '1'; b.textContent = 'Confirm the simulated payment'; return; }
      for (const s of att) { s.paiement = { ...s.paiement, statut: 'payee', paye: new Date().toISOString(), demo: true }; await DB.put(s); }
      renderFacturation(el);
    };
  }

  /* Locked result: the block shown instead of the details. */
  const cadenas = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
  const bandeau = s => `<div class="paywall">${cadenas}<div><b>${NIVEAUX[s.paiement.niveau].nom} report locked · ${chf(s.paiement.prix)}</b><span>The scan worked. Overall grade below; the detailed report and the certificate unlock once paid. Pending cards are paid together in Account → Plan &amp; billing.</span></div><button type="button" class="prim petit" data-va="facturation">Unlock</button></div>`;

  document.addEventListener('click', e => {
    const b = e.target.closest('[data-plan]'); if (!b || !apercu()) return;
    ecrire('plan', b.dataset.plan); renderPlans(document.getElementById('plans'));
  });

  window.Offre = { PLANS, PRIX, NIVEAUX, plan, apercu, statutNouveau, enAttente, prixNiveau, renderPlans, renderFacturation, bandeau, chf };
})();
