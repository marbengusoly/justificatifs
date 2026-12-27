// Catégories et classement automatique. Fonctions pures.
// Ordre de priorité : choix sur la ligne, choix mémorisé pour ce libellé, règles ci-dessous.
import { mots, libelleNet } from './lecture.js';

export const CATEGORIES = [
  ['achats', 'Achats et fournitures', 'depense'],
  ['laboratoire', 'Laboratoire de prothèse', 'depense'],
  ['scm', 'Frais partagés (SCM)', 'depense'],
  ['loyer', 'Loyer et charges du local', 'depense'],
  ['energie', 'Eau et énergie', 'depense'],
  ['telecom', 'Téléphone et internet', 'depense'],
  ['logiciel', 'Logiciels et informatique', 'depense'],
  ['assurance', 'Assurances et prévoyance', 'depense'],
  ['urssaf', 'Cotisations URSSAF', 'depense'],
  ['retraite', 'Caisse de retraite', 'depense'],
  ['salaires', 'Salaires', 'depense'],
  ['retro_versee', 'Rétrocessions versées', 'depense'],
  ['deplacement', 'Véhicule et déplacements', 'depense'],
  ['repas', 'Repas et réceptions', 'depense'],
  ['honoraires', 'Comptable et honoraires', 'depense'],
  ['formation', 'Formation', 'depense'],
  ['banque', 'Banque et emprunts', 'depense'],
  ['impots', 'Impôts et taxes', 'depense'],
  ['autre_depense', 'Autres dépenses', 'depense'],
  ['assurance_maladie', 'Assurance maladie', 'recette'],
  ['mutuelles', 'Mutuelles et tiers payant', 'recette'],
  ['patients', 'Paiements des patients', 'recette'],
  ['retro_recue', 'Rétrocessions reçues', 'recette'],
  ['autre_recette', 'Autres recettes', 'recette'],
  ['personnel', 'Personnel (hors activité)', 'personnel'],
].map(([id, nom, sens]) => ({ id, nom, sens }));
export const A_CLASSER = { id: '', nom: 'À classer', sens: null };

const D = [
  ['retraite', /\b(CARPIMKO|CARCDSF|CARMF|CIPAV|CARPV|CAVP|CARSAF)\b/],
  ['urssaf', /\bURSSAF\b/],
  ['retro_versee', /\bRETRO(CESSIONS?)?\b/],
  ['salaires', /\b(SALAIRES?|PAIE)\b/],
  ['impots', /\b(DGFIP|IMPOTS?|TRESOR PUBLIC|FINANCES PUBLIQUES|CFE)\b/],
  ['honoraires', /\b(RYDGE|KPMG|FIDUCIAL|COMPTAB\w*|EXPERTISE|AVOCATS?|AGA)\b/],
  ['assurance', /\b(ASSURANCES?|PREVOYANCE|AGMF|GPM|MACSF|MAIF|MACIF|MAAF|MATMUT|AXA|ALLIANZ|GROUPAMA|SWISSLIFE|MUTUELLES?)\b/],
  ['telecom', /\b(TELECOM|ORANGE|SFR|SOSH|FREE|FREE MOBILE)\b/],
  ['energie', /\b(EDF|ENGIE|ENEDIS|TOTALENERGIES|EAU|EAUX|VEOLIA|SAUR|GAZ)\b/],
  ['logiciel', /\b(EPSILOG|LOGICIELS?|MICROSOFT|ADOBE|GOOGLE|DOCTOLIB|OVH|IONOS)\b/],
  ['loyer', /\b(LOYERS?|SCI|FONCIA|IMMOBILIERE?)\b/],
  ['banque', /\b(COTISATION CARTE|COTIS CARTE|FRAIS|COMMISSIONS?|INTERETS|AGIOS|PRET|EMPRUNT)\b/],
  ['formation', /\b(FORMATIONS?|CONGRES|DPC)\b/],
  ['repas', /\b(RESTAURANT|RESTO|PATISSERIE|BOULANGERIE|BRASSERIE|PIZZERIA|TRAITEUR)\b/],
  ['deplacement', /\b(SNCF|PEAGE|AUTOROUTES?|PARKING|TAXI|UBER|GARAGE|CARBURANT|STATION|ESSO|SHELL)\b/],
  ['scm', /\bSCM\b/],
  ['laboratoire', /\b(LABORATOIRE|LABO|LAB|PROTHESES?|PROTHESISTE)\b/],
  ['achats', /\b(PAPETERIE|DENTAL|DENTAIRE|MEDICAL|PHARMACIE|AMAZON)\b/],
];
const R = [
  ['retro_recue', /\bRETRO(CESSIONS?)?\b/],
  ['assurance_maladie', /\b(CPAM|CNAM|MSA|CAMIEG|CNMSS|CGSS|ASSURANCE MALADIE|SECURITE SOCIALE)\b/],
  ['mutuelles', /\b(HENNER|VIAMEDIS|ALMERYS|CETIP|ISANTE|SPSANTE?|MGEN|MNH|HARMONIE|MUTUELLES?|MUT|AG2R|MALAKOFF|TP \d{4,})\b/],
  ['patients', /\b(REMISE|REM|CHEQUES?|CHQ|VERSEMENT ESPECES|VRST)\b/],
  ['personnel', /\bCAF\b/],
];

// Un même fournisseur garde la même clé d'un mois à l'autre.
export const cle = o => (o.montant < 0 ? '-' : '+') + libelleNet(o.libelle).replace(/\d{2}\/\d{2}(\/\d{2})?/g, '')
  .replace(/\S*\d{4,}\S*/g, '').replace(/ (NO|DU)(?= |$)/g, '').replace(/ +/g, ' ').trim();

export function deviner(op, titulaires = []) {
  const libelle = mots(libelleNet(op.libelle));
  const texte = [...libelle, ...op.details.filter(d => !/^(REF\.|ID\.|CREANCIER)/.test(d)).flatMap(d => mots(d.replace(/^LIBELLE:/, '')))].join(' ');
  const regle = (op.montant < 0 ? D : R).find(([, r]) => r.test(texte));
  if (regle?.[0].startsWith('retro')) return regle[0];
  // Un virement vers ou depuis le titulaire lui-même n'est ni une charge ni une recette.
  if (/^VIR/i.test(op.libelle) && titulaires.some(t => {
    const nom = mots(t).at(-1);
    return nom?.length >= 4 && libelle.some(m => m.length >= Math.min(5, nom.length) && nom.startsWith(m));
  })) return 'personnel';
  return regle?.[0] || '';
}

export function classeur({ regles, titulaires, categories }) {
  const connues = new Map(categories.map(c => [c.id, c]));
  return op => {
    const memo = regles.get(cle(op));
    const id = connues.has(op.categorie) ? op.categorie : connues.has(memo) ? memo : deviner(op, titulaires);
    return connues.get(id) || A_CLASSER;
  };
}

// Un remboursement classé en dépense diminue les dépenses. Renvoie { sens, centimes }.
export function ventiler(op, cat, avecPersonnel) {
  if (cat.sens === 'depense') return { sens: 'depense', centimes: -op.montant };
  if (cat.sens === 'recette') return { sens: 'recette', centimes: op.montant };
  if (cat.sens === 'personnel' && !avecPersonnel) return null;
  return { sens: op.montant < 0 ? 'depense' : 'recette', centimes: Math.abs(op.montant) };
}

// Groupes d'un menu de choix : les recettes d'abord pour une rentrée d'argent.
export function groupes(categories, entree) {
  const g = [['depense', 'Dépenses'], ['recette', 'Recettes'], ['personnel', 'Hors activité']];
  if (entree) g.unshift(...g.splice(1, 1));
  return g.map(([sens, nom]) => [nom, categories.filter(c => c.sens === sens)]);
}
