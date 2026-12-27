// Règles communes au téléphone et au PC. Aucune dépendance.
// Fiche échangée : { id, cree, nom, nomA, supprime, supprimeA, contenu, contenuA, type, fichier, empreinte, exercice, exerciceA }.
// Chaque champ porte la date de sa dernière modification (…A) : la plus récente l'emporte, champ par champ.
export const maintenant = () => new Date().toISOString();
const GROUPES = [['nomA', 'nom'], ['supprimeA', 'supprime'], ['contenuA', 'contenu', 'type', 'fichier', 'empreinte'], ['exerciceA', 'exercice']];

// Renvoie la fiche fusionnée, ou null si « sien » n'apporte rien. L'ordre des appareils ne change pas le résultat.
export function fusionner(mien, sien) {
  let r = null;
  for (const [date, ...champs] of GROUPES) {
    if (!sien[date]) continue; // exercice : absent avec une version plus ancienne, ou jamais choisi
    const egal = sien[date] === mien[date], plus = String(sien[champs[0]]) > String(mien[champs[0]]);
    if (sien[date] > (mien[date] ?? '') || (egal && plus)) { r ??= { ...mien }; for (const c of [date, ...champs]) r[c] = sien[c]; }
  }
  return r;
}

const texte = (v, max) => typeof v === 'string' && v.length <= max;
const date = v => texte(v, 30) && /^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(v);
export const ficheValide = f => !!f && typeof f === 'object' && texte(f.id, 60) && /^[\w-]+$/.test(f.id) && date(f.cree) && texte(f.nom, 300) && date(f.nomA)
  && typeof f.supprime === 'boolean' && date(f.supprimeA) && texte(f.contenu, 80) && date(f.contenuA) && texte(f.type, 100) && texte(f.fichier, 300)
  && (f.empreinte === null || /^[0-9a-f]{64}$/.test(f.empreinte))
  // Ligne du compte associée : absente avec une version plus ancienne.
  && (f.exercice === undefined || ((f.exercice === null || texte(f.exercice, 40)) && (f.exerciceA === '' || date(f.exerciceA))))
  && (f.operation === undefined || ((f.operation === null || texte(f.operation, 200)) && (f.operationA === '' || date(f.operationA))));

export const JOURS_CORBEILLE = 30;
export const perime = f => f.supprime && Date.now() - Date.parse(f.supprimeA) > JOURS_CORBEILLE * 86400000;
export async function empreinte(octets) {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', octets))].map(o => o.toString(16).padStart(2, '0')).join('');
}
