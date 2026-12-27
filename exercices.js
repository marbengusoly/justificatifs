// Exercices (SCI, BNC, compte personnel…) : règles communes au PC et au téléphone. Aucune dépendance.
// Le PC tient la liste et rattache chaque compte bancaire à un exercice. Un document porte son exercice,
// sinon il suit celui de sa ligne. Réglage enregistré : { id: 'exercices', liste: [{ id, nom }], comptes: { compte: id } }.
export const DEFAUT = [['sci', 'SCI'], ['bnc', 'BNC'], ['perso', 'Compte personnel']].map(([id, nom]) => ({ id, nom }));
export const CLE = 'exercices';

export function lireExercices(reglages, operations = []) {
  const r = reglages.find(x => x.id === CLE), liste = r?.liste || DEFAUT, comptes = r?.comptes || {}, provisoires = r?.provisoires || [];
  const noms = new Map(liste.map(e => [e.id, e.nom])), compteDe = new Map(operations.map(o => [o.id, o.compte]));
  const connu = id => noms.has(id);
  const deCompte = c => connu(comptes[c]) ? comptes[c] : null;
  const deDoc = d => connu(d.exercice) ? d.exercice : d.operation ? deCompte(compteDe.get(d.operation)) : null;
  // regle : faux tant que le PC n'a pas envoyé sa liste.
  return { regle: !!r, liste, comptes, provisoires, connu, deCompte, deDoc, nom: id => noms.get(id) || 'À ranger' };
}
// Le même fichier peut servir dans deux exercices : ce sont alors deux documents différents.
export const compatibles = (a, b) => !a || !b || a === b;
