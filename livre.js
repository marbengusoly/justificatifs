// Lignes de compte, catégories et associations : règles communes au PC et au téléphone.
// Le PC lit les relevés et fait autorité sur la liste des lignes. Chaque choix porte la date de sa modification
// (categorieA, noteA, nonRequisA, a) : le plus récent l'emporte. Sans date, c'est la valeur du PC.
import { CATEGORIES, cle, classeur } from './categories.js';
import { maintenant } from './fusion.js';
import { CLE, lireExercices } from './exercices.js';

const CHAMPS = ['categorie', 'note', 'nonRequis'];
// Toujours après la date connue, même si l'horloge de cet appareil retarde.
export const suivant = avant => { const n = maintenant(); return avant && avant >= n ? new Date(Date.parse(avant) + 1).toISOString() : n; };
const poser = (o, champ, v) => ({ ...o, [champ]: v, [champ + 'A']: suivant(o[champ + 'A']) });
const relire = (s, id, f) => { s.get(id).onsuccess = e => { if (e.target.result) s.put(f(e.target.result)); }; };

export const modifierLignes = (db, ids, champ, v) => db.ecrire(s => ids.forEach(id => relire(s.operations, id, o => poser(o, champ, v))));
// Le choix est mémorisé pour ce libellé dans cet exercice, y compris dans les prochains relevés. seulement() le limite à cette ligne.
// Les choix faits avant les exercices (« regle: » sans exercice) servent tant qu'un exercice n'a pas le sien.
export async function choisirCategorie(db, o, id, exercice = null) {
  const ancienne = 'regle:' + cle(o), regle = exercice ? `regle:${exercice}:${cle(o)}` : ancienne;
  let avant;
  await db.ecrire(s => {
    relire(s.operations, o.id, a => poser(a, 'categorie', null));
    s.reglages.get(ancienne).onsuccess = a => { s.reglages.get(regle).onsuccess = e => { avant = e.target.result || a.target.result; s.reglages.put({ id: regle, categorie: id, a: suivant(avant?.a) }); }; };
  });
  return { seulement: () => db.ecrire(s => {
    relire(s.operations, o.id, a => poser(a, 'categorie', id));
    relire(s.reglages, regle, r => ({ id: regle, categorie: avant?.categorie ?? null, a: suivant(r.a) }));
  }) };
}
export async function creerCategorie(db, categories, nom, sens) {
  if (categories.some(c => c.nom.toLowerCase() === nom.toLowerCase())) throw new Error('Cette catégorie existe déjà.');
  const id = 'cat:' + crypto.randomUUID();
  await db.ecrire(s => s.reglages.put({ id, nom, sens, a: maintenant() }));
  return id;
}
export function classement(releves, reglages) {
  const categories = [...CATEGORIES, ...reglages.filter(r => r.id.startsWith('cat:'))].sort((a, b) => a.sens.localeCompare(b.sens));
  const ex = lireExercices(reglages), parExercice = new Map(), regles = reglages.filter(r => r.id.startsWith('regle:'));
  const propre = r => r.id.match(/^regle:([^+:-][^:]*):([^]*)$/);
  // Chaque exercice a ses titulaires et ses choix : un loyer versé à sa propre SCI n'est pas un virement personnel.
  const pour = e => classeur({ categories, titulaires: [...new Set(releves.filter(r => ex.deCompte(r.compte) === e).map(r => r.titulaire).filter(Boolean))],
    regles: new Map([...regles.filter(r => !propre(r)).map(r => [r.id.slice(6), r.categorie]), ...regles.map(r => [propre(r), r.categorie]).filter(([p]) => p?.[1] === e).map(([p, c]) => [p[2], c])]) });
  return { categories, categorieDe: o => {
    const e = ex.deCompte(o.compte);
    if (!parExercice.has(e)) parExercice.set(e, pour(e));
    return parExercice.get(e)(o);
  } };
}
export const trier = operations => operations.sort((a, b) => a.date.localeCompare(b.date) || a.compte.localeCompare(b.compte) || a.ordre - b.ordre);
// Les relevés LCL sont à cheval sur deux mois : vrai si un jour du mois n'est couvert par aucun relevé.
export function moisIncomplet(releves, mois, compte) {
  const [a, m] = mois.split('-').map(Number), jours = new Date(a, m, 0).getDate();
  return (compte ? [compte] : [...new Set(releves.map(r => r.compte))]).some(c => {
    const rs = releves.filter(r => r.compte === c);
    for (let j = 1; j <= jours; j++) {
      const d = `${mois}-${String(j).padStart(2, '0')}`;
      if (!rs.some(r => r.debut <= d && d <= r.fin)) return true;
    }
    return false;
  });
}

// ---------- Échange ----------
const texte = (v, max) => typeof v === 'string' && v.length <= max;
const date = v => v === '' || (texte(v, 30) && /^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(v));
const jour = v => texte(v, 10) && /^\d{4}-\d\d-\d\d$/.test(v);
const choix = o => ({ categorie: o.categorie ?? null, categorieA: o.categorieA ?? '', note: o.note ?? '', noteA: o.noteA ?? '', nonRequis: !!o.nonRequis, nonRequisA: o.nonRequisA ?? '' });
const edite = o => CHAMPS.some(c => o[c + 'A']);
const reglage = r => r.id.startsWith('cat:') ? { id: r.id, nom: r.nom, sens: r.sens, a: r.a ?? '' } : { id: r.id, categorie: r.categorie ?? null, a: r.a ?? '' };
const partage = r => /^(cat|regle):/.test(r.id);

// complet : vrai pour le PC, qui envoie toutes les lignes. Le téléphone n'envoie que ce qui a été modifié.
export async function exporter(db, complet) {
  const [releves, operations, reglages] = await Promise.all(['releves', 'operations', 'reglages'].map(db.tout));
  const ex = lireExercices(reglages);
  return {
    complet,
    ...(complet ? { exercices: ex.liste.map(({ id, nom }) => ({ id, nom })), comptes: Object.entries(ex.comptes) } : {}),
    releves: complet ? releves.map(({ id, compte, titulaire = null, debut, fin }) => ({ id, compte, titulaire, debut, fin })) : [],
    operations: complet ? operations.map(o => ({ id: o.id, compte: o.compte, date: o.date, libelle: o.libelle, montant: o.montant, details: o.details, ordre: o.ordre, ...choix(o) }))
      : operations.filter(edite).map(o => ({ id: o.id, ...choix(o) })),
    reglages: reglages.filter(r => partage(r) && (complet || r.a)).map(reglage),
  };
}

const choixValide = o => texte(o?.id, 200) && (o.categorie === null || texte(o.categorie, 60)) && texte(o.note, 20000) && typeof o.nonRequis === 'boolean' && CHAMPS.every(c => date(o[c + 'A']));
const ligneValide = o => texte(o.compte, 60) && jour(o.date) && texte(o.libelle, 500) && Number.isSafeInteger(o.montant) && Array.isArray(o.details) && o.details.length <= 60 && o.details.every(d => texte(d, 1000)) && Number.isFinite(o.ordre);
const releveValide = r => texte(r?.id, 200) && texte(r.compte, 60) && (r.titulaire === null || texte(r.titulaire, 200)) && jour(r.debut) && jour(r.fin);
const reglageValide = r => texte(r?.id, 600) && date(r.a) && (r.id.startsWith('cat:') ? texte(r.nom, 40) && r.nom && ['depense', 'recette', 'personnel'].includes(r.sens)
  : r.id.startsWith('regle:') && (r.categorie === null || texte(r.categorie, 60)));
// Une ligne mal formée arrête l'échange : l'ignorer la ferait disparaître du téléphone sans prévenir.
export function livreValide(l) {
  if (!l) return null; // ancienne version sur l'autre appareil
  if (![l.releves, l.operations, l.reglages].every(Array.isArray) || !l.releves.every(releveValide) || !l.reglages.every(reglageValide)
    || (l.exercices !== undefined && !(Array.isArray(l.exercices) && l.exercices.length && l.exercices.every(e => texte(e?.id, 40) && texte(e.nom, 40)) && Array.isArray(l.comptes) && l.comptes.every(c => Array.isArray(c) && texte(c[0], 60) && texte(c[1], 40))))
    || !l.operations.every(o => choixValide(o) && (!l.complet || ligneValide(o)))) throw new Error('Les lignes reçues ne sont pas lisibles.');
  return l;
}

// Garde, champ par champ, le choix le plus récent. À date égale, celui du PC (autorite).
function fusionnerChoix(mien, sien, autorite) {
  let r = null;
  for (const c of CHAMPS) {
    const a = mien[c + 'A'] ?? '', b = sien[c + 'A'];
    if (b > a || (autorite && b === a)) { r ??= { ...mien }; r[c] = sien[c]; r[c + 'A'] = b; }
  }
  return r;
}
// À appeler dans une transaction. suite(lignes connues, changé) reçoit les lignes, par identifiant.
export function integrerLivre(s, livre, telephone, suite) {
  s.operations.getAll().onsuccess = e => {
    const ici = new Map(e.target.result.map(o => [o.id, o])), l = livre || { releves: [], operations: [], reglages: [] };
    let change = false;
    const autorite = telephone && !!l.complet;
    if (autorite) {
      const venues = new Set(l.operations.map(o => o.id));
      for (const id of ici.keys()) if (!venues.has(id)) { s.operations.delete(id); ici.delete(id); }
      if (l.exercices) s.reglages.put({ id: CLE, liste: l.exercices.map(({ id, nom }) => ({ id, nom })), comptes: Object.fromEntries(l.comptes) });
      s.releves.clear(); l.releves.forEach(({ id, compte, titulaire, debut, fin }) => s.releves.put({ id, compte, titulaire, debut, fin }));
    }
    for (const o of l.operations) {
      const mien = ici.get(o.id);
      if (autorite) {
        const base = { id: o.id, compte: o.compte, date: o.date, libelle: o.libelle, montant: o.montant, details: o.details, ordre: o.ordre };
        s.operations.put(fusionnerChoix({ ...choix(mien || {}), ...base }, o, true) || { ...choix(mien), ...base });
        ici.set(o.id, o);
      } else if (mien) { const n = fusionnerChoix(mien, o, false); if (n) { s.operations.put(n); change = true; } }
    }
    s.reglages.getAll().onsuccess = r => {
      const miens = new Map(r.target.result.map(x => [x.id, x]));
      for (const x of l.reglages) {
        const m = miens.get(x.id);
        if (!m || x.a > (m.a ?? '') || (autorite && x.a === (m.a ?? ''))) { s.reglages.put(reglage(x)); if (!autorite) change = true; }
      }
      suite(ici, change);
    };
  };
}
// Un téléphone qui n'est plus relié ne garde pas les lignes du compte.
export const oublierLignes = db => db.ecrire(s => {
  s.operations.clear(); s.releves.clear();
  s.reglages.getAll().onsuccess = e => e.target.result.filter(r => partage(r) || r.id === CLE).forEach(r => s.reglages.delete(r.id));
  s.documents.getAll().onsuccess = e => e.target.result.filter(d => d.operation || d.operationA).forEach(({ operation, operationA, ...d }) => s.documents.put(d));
});
