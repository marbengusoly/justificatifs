// Assemble des pages JPEG dans un PDF. pages = [{ jpeg: ArrayBuffer, largeur, hauteur }]
export function creerPDF(pages) {
  const enc = new TextEncoder(), morceaux = [], positions = [];
  let taille = 0;
  const ajouter = x => { const o = typeof x === 'string' ? enc.encode(x) : new Uint8Array(x); morceaux.push(o); taille += o.length; };
  const objet = (...p) => { positions.push(taille); ajouter(`${positions.length} 0 obj\n`); p.forEach(ajouter); ajouter('\nendobj\n'); };
  ajouter('%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n');
  objet('<< /Type /Catalog /Pages 2 0 R >>');
  objet(`<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}] >>`);
  pages.forEach((p, i) => {
    // La plus grande dimension tient dans un A4 (842 points de haut).
    const e = Math.min(595 / p.largeur, 842 / p.hauteur, 842 / Math.max(p.largeur, p.hauteur)), w = (p.largeur * e).toFixed(2), h = (p.hauteur * e).toFixed(2), n = 3 + i * 3;
    const dessin = `q ${w} 0 0 ${h} 0 0 cm /I Do Q`;
    objet(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /I ${n + 2} 0 R >> >> /Contents ${n + 1} 0 R >>`);
    objet(`<< /Length ${dessin.length} >>\nstream\n${dessin}\nendstream`);
    objet(`<< /Type /XObject /Subtype /Image /Width ${p.largeur} /Height ${p.hauteur} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.byteLength} >>\nstream\n`, p.jpeg, '\nendstream');
  });
  const xref = taille;
  ajouter(`xref\n0 ${positions.length + 1}\n0000000000 65535 f \n${positions.map(p => String(p).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${positions.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(morceaux, { type: 'application/pdf' });
}
