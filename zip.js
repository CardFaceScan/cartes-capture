/* Archive .zip minimale (sans compression) : écriture et lecture. Sert au transfert
   des cartes scannées hors ligne vers la bibliothèque. Exposé dans window.Zip. */
(function () {
  const TABLE = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc32 = u8 => { let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = TABLE[(c ^ u8[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  const enc = new TextEncoder(), dec = new TextDecoder();

  /* fichiers : [{ nom, donnees: Uint8Array | string }] → Blob zip */
  async function creer(fichiers) {
    const parts = [], central = []; let offset = 0;
    for (const f of fichiers) {
      /* photos stay as Blobs in the final archive: each one is read once for its checksum, then released (a whole batch in memory made iPhones close the page) */
      const blob = f.donnees instanceof Blob ? f.donnees : null;
      let data = blob ? null : typeof f.donnees === 'string' ? enc.encode(f.donnees) : f.donnees;
      const taille = blob ? blob.size : data.length;
      const crc = crc32(blob ? new Uint8Array(await blob.arrayBuffer()) : data);
      const nom = enc.encode(f.nom);
      const h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
      h.setUint32(14, crc, true); h.setUint32(18, taille, true); h.setUint32(22, taille, true); h.setUint16(26, nom.length, true);
      parts.push(new Uint8Array(h.buffer), nom, blob || data);
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true);
      c.setUint32(16, crc, true); c.setUint32(20, taille, true); c.setUint32(24, taille, true); c.setUint16(28, nom.length, true); c.setUint32(42, offset, true);
      central.push(new Uint8Array(c.buffer), nom);
      data = null;
      offset += 30 + nom.length + taille;
    }
    const tailleC = central.reduce((a, b) => a + b.length, 0), e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, fichiers.length, true); e.setUint16(10, fichiers.length, true);
    e.setUint32(12, tailleC, true); e.setUint32(16, offset, true);
    return new Blob([...parts, ...central, new Uint8Array(e.buffer)], { type: 'application/zip' });
  }

  /* Blob zip (sans compression) → { nom: Uint8Array } */
  async function lire(blob) {
    const u8 = new Uint8Array(await blob.arrayBuffer()), dv = new DataView(u8.buffer);
    let e = u8.length - 22; while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error('Fichier .zip illisible.');
    const n = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true); const out = {};
    for (let i = 0; i < n; i++) {
      if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('Fichier .zip abîmé.');
      const methode = dv.getUint16(p + 10, true), taille = dv.getUint32(p + 20, true), ln = dv.getUint16(p + 28, true), lx = dv.getUint16(p + 30, true), lc = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
      const nom = dec.decode(u8.subarray(p + 46, p + 46 + ln));
      if (methode !== 0) throw new Error('Ce fichier .zip est compressé : utilisez celui produit par la capture guidée.');
      const lnl = dv.getUint16(off + 26, true), lxl = dv.getUint16(off + 28, true), deb = off + 30 + lnl + lxl;
      out[nom] = u8.slice(deb, deb + taille);
      p += 46 + ln + lx + lc;
    }
    return out;
  }
  window.Zip = { creer, lire, texte: u8 => dec.decode(u8) };
})();
