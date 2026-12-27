// Ne pas nommer ce fichier « analyse » : les bloqueurs de publicité le prennent pour un traqueur.
// Repère montants, dates et mots dans le texte d'un justificatif. Fonctions pures.
export const simplifier = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
// « C.A.R.P. » devient « CARP » ; tout le reste est séparé en mots.
export const mots = s => simplifier(s).replace(/\b([A-Z0-9])\.(?=[A-Z0-9]\b)/g, '$1').split(/[^A-Z0-9]+/).filter(Boolean);

const MOIS = { JANVIER: 1, JANV: 1, FEVRIER: 2, FEVR: 2, FEV: 2, MARS: 3, AVRIL: 4, AVR: 4, MAI: 5, JUIN: 6, JUILLET: 7, JUIL: 7, AOUT: 8, SEPTEMBRE: 9, SEPT: 9, OCTOBRE: 10, OCT: 10, NOVEMBRE: 11, NOV: 11, DECEMBRE: 12, DEC: 12 };
const DATE = new RegExp(`\\b(\\d{4})-(\\d\\d)-(\\d\\d)\\b|\\b(\\d{1,2}) ?[/.-] ?(\\d{1,2}) ?[/.-] ?(\\d{4}|\\d\\d)\\b(?![,.]\\d)|\\b(\\d{1,2})(?:ER)? (${Object.keys(MOIS).join('|')})\\.? (\\d{4})\\b`, 'g');

function enDate(a, m, j) {
  a = Number(a); if (a < 100) a += 2000;
  const d = new Date(Date.UTC(a, m - 1, j));
  if (a < 2015 || a > 2099 || d.getUTCMonth() !== m - 1 || d.getUTCDate() !== Number(j)) return null;
  return d.toISOString().slice(0, 10);
}

// Deux espaces ou plus séparent des colonnes ; un seul peut séparer les milliers.
const MONTANT = /(?<![\d,.])(\d{1,3}(?:[ .]\d{3})+|\d+)[,.] ?(\d\d)(?![\d%]|[,.]\d| ?%)/g;
const TOTAL = /\bTTC\b|\bTOTAL\b|\bNET A PAYER\b|\bA PAYER\b|\bMONTANT (DU|REGLE|PAYE|PRELEVE|DEBITE|VERSE|REEL)\b|\bPRELEVEMENT DE\b|\bNET VERSE\b/;
const PAS_TOTAL = /\bTOTAL (H\.?T|TVA)\b|\bSOUS.?TOTAL\b|\bMONTANT TVA\b/;

export function analyserTexte(texte) {
  const montants = new Set(), totaux = new Set(), dates = [];
  let suite = false;
  for (const brute of simplifier(texte.replace(/[\u00a0\u202f]/g, ' ')).split('\n')) {
    const l = brute.replace(/€|\bEUR(OS?)?\b/g, ' ');
    const trouvees = [];
    const sansDate = l.replace(DATE, (t, a, m, j, j2, m2, a2, j3, m3, a3) => {
      const d = a ? enDate(a, +m, j) : j2 ? enDate(a2, +m2, j2) : enDate(a3, MOIS[m3], j3);
      if (!d) return t;
      trouvees.push(d); return '  |  ';
    });
    for (const d of trouvees) dates.push({ d,
      paiement: /PRELEV|ECHEANCE|A PAYER|REGLEMENT|DEBIT/.test(l),
      emission: /DATE (DE |D.)?(LA )?(FACTURE|EMISSION)|FACTURE.{0,25} DU|EMISE? LE|^\W*DATE\b|\bLE\b/.test(l) });
    const ici = [];
    for (const m of sansDate.matchAll(MONTANT)) {
      ici.push(Number(m[1].replace(/[ .]/g, '') + m[2]));
      // « 3 198,00 » peut aussi vouloir dire « 3 articles à 198,00 ».
      if (m[1].includes(' ')) montants.add(Number(m[1].split(' ').pop() + m[2]));
    }
    ici.filter(Boolean).forEach(c => montants.add(c));
    const annonce = TOTAL.test(l) && !PAS_TOTAL.test(l);
    if (ici.length && (annonce || suite)) totaux.add(Math.max(...ici));
    suite = annonce && !ici.length;
  }
  const emission = dates.find(x => x.emission && !x.paiement) || dates.find(x => !x.paiement);
  return {
    montants: [...montants], totaux: [...totaux],
    date: emission?.d || null,
    paiements: [...new Set(dates.filter(x => x.paiement).map(x => x.d))],
    mots: [...new Set(mots(texte))].slice(0, 5000),
  };
}
// Certains relevés collent le département au nom : « CB75RESTO » devient « CB RESTO ».
export const libelleNet = l => l.replace(/^CB\d{2}(?=[A-Z])/i, 'CB ');
