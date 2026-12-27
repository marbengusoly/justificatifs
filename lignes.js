// Écrans « Lignes » et « Tableau de bord » du téléphone. Les données viennent du PC (livre.js).
import * as db from './db.js';
import { $, h, euros, jour, nomMois, nomCompte, pluriel } from './ui.js';
import { A_CLASSER, cle, groupes } from './categories.js';
import { modifierLignes, choisirCategorie, creerCategorie, classement, trier, moisIncomplet, suivant } from './livre.js';
import { afficherTableau, etat as etatTableau } from './tableau.js';
import { lireExercices } from './exercices.js';

const STATUTS = { manquant: 'Manquant', justifie: 'Justifiée', non_requis: 'Pas nécessaire' };
const f = { mois: null, categorie: '', compte: '', statut: '', texte: '' };
// operations et releves : ceux de l'exercice affiché. toutes : les lignes de tous les exercices.
let toutes = [], courant = localStorage.getItem('exercice');
export let exs = lireExercices([]);
let releves = [], operations = [], documents = [], reglages = [], categories = [], categorieDe = () => A_CLASSER, parOp = new Map();

export async function chargerLignes(docs) { // docs : documents hors corbeille, reçus ou non
  documents = docs;
  [releves, operations, reglages] = await Promise.all(['releves', 'operations', 'reglages'].map(db.tout));
  ({ categories, categorieDe } = classement(releves, reglages));
  trier(operations);
  toutes = operations;
  exs = lireExercices(reglages, toutes);
  if (!exs.connu(courant)) courant = (exs.liste.find(e => releves.some(r => exs.deCompte(r.compte) === e.id)) || exs.liste[0]).id;
  if (exs.regle) { // sinon le PC n'a pas encore envoyé les exercices : tout reste affiché
    operations = toutes.filter(o => exs.deCompte(o.compte) === courant);
    releves = releves.filter(r => exs.deCompte(r.compte) === courant);
  }
  parOp = new Map();
  for (const d of documents) if (d.operation) parOp.set(d.operation, [...(parOp.get(d.operation) || []), d]);
  if (f.mois === null || !operations.some(o => o.date.startsWith(f.mois))) f.mois = listeMois().at(-1) ?? null;
  if (!releves.some(r => r.compte === f.compte)) f.compte = '';
}
export const avecLignes = () => toutes.length > 0;
export const ligne = id => toutes.find(o => o.id === id);
function montrer(id) {
  courant = id; localStorage.setItem('exercice', id);
  Object.assign(f, { mois: null, categorie: '', compte: '', statut: '', texte: '' });
  Object.assign(etatTableau, { annee: null, compte: '', periode: '', categorie: null });
}
export const texteLigne = o => `${o.libelle} · ${jour(o.date)} · ${euros(o.montant)}`;
// operationA : date du choix fait à la main, qui l'emporte sur une association automatique du PC.
// Le document prend l'exercice de la ligne, et le garde s'il est dissocié.
export const lier = (id, operation) => db.modifier(id, d => {
  const o = ligne(operation), e = o ? exs.deCompte(o.compte) : exs.deDoc(d);
  return { ...d, operation, operationA: suivant(d.operationA), ...(e && e !== d.exercice ? { exercice: e, exerciceA: suivant(d.exerciceA) } : {}) };
});
// Changer d'exercice libère la ligne. Sa date n'est pas touchée : le PC peut chercher une ligne dans le nouvel exercice.
export const ranger = (id, exercice) => db.modifier(id, d => exs.deDoc(d) === exercice && d.exercice ? null : { ...d, exercice, exerciceA: suivant(d.exerciceA), operation: null });

const listeMois = () => [...new Set(operations.map(o => o.date.slice(0, 7)))].sort();
const comptes = () => [...new Set(releves.map(r => r.compte))];
const statut = o => parOp.has(o.id) ? 'justifie' : o.nonRequis ? 'non_requis' : 'manquant';
const cherche = o => [o.libelle, ...o.details, o.note, (Math.abs(o.montant) / 100).toFixed(2).replace('.', ',')].join(' ').toLowerCase();
const somme = o => h('span', { className: 'somme' + (o.montant >= 0 ? ' entree' : '') }, (o.montant >= 0 ? '+' : '') + euros(o.montant));
const bouton = (o, onclick) => {
  const c = categorieDe(o), s = statut(o);
  return h('li', {}, h('button', { className: 'operation', onclick },
    h('span', { className: 'nom' }, o.libelle), somme(o),
    h('small', {}, `${jour(o.date).slice(0, 5)} · `, h('span', { className: c.id ? '' : 'alerte' }, c.nom)), h('span', { className: 'statut ' + s }, STATUTS[s])));
};
const vide = (e = courant) => h('p', { className: 'rien' }, toutes.length ? `Aucune ligne pour « ${exs.nom(e)} ». Déposez ses relevés sur le PC, puis touchez « Synchroniser ».` : 'Aucune ligne pour le moment. Déposez vos relevés sur le PC, puis touchez « Synchroniser ». Si rien n’arrive, rechargez le logiciel du PC (touche F5).');

// o = { aller, afficher, dire, tenter, dialogue, prendre, nomDe, miniature, present }
export function ecrans(o_) {
  const { aller, afficher, dire, tenter, dialogue, prendre, nomDe, miniature, present } = o_;

  const choixExercice = () => exs.regle && exs.liste.length > 1 ? h('label', {}, 'Exercice', h('select', { onchange: e => { montrer(e.target.value); afficher(); } }, exs.liste.map(e => h('option', { value: e.id, selected: e.id === courant }, e.nom)))) : null;
  function lignes(zone) {
    if (!operations.length) return zone.replaceChildren(vide());
    const bilan = h('div', { className: 'bilan' }), puces = h('div', { className: 'puces' }), liste = h('div', {});
    const choix = (nom, k, options) => h('select', { 'aria-label': nom, onchange: e => { f[k] = e.target.value; remplir(); } }, options.map(([v, t]) => h('option', { value: v, selected: v === f[k] }, t)));
    function remplir() {
      const ops = operations.filter(o => o.date.startsWith(f.mois) && (!f.compte || o.compte === f.compte) && (!f.categorie || (categorieDe(o).id || ':') === f.categorie));
      const n = { justifie: 0, manquant: 0, non_requis: 0 };
      ops.forEach(o => n[statut(o)]++);
      bilan.replaceChildren(h('strong', {}, n.manquant ? pluriel(n.manquant, 'justificatif manquant', 'justificatifs manquants') : ops.length ? 'Tout est justifié' : 'Aucune ligne'),
        h('progress', { max: ops.length || 1, value: ops.length - n.manquant, 'aria-label': 'Lignes traitées' }));
      puces.replaceChildren(...[['', 'Toutes', ops.length], ['manquant', 'Manquants', n.manquant], ['justifie', 'Justifiées', n.justifie], ['non_requis', 'Pas nécessaire', n.non_requis]]
        .map(([v, t, q]) => h('button', { 'aria-pressed': String(f.statut === v), onclick: () => { f.statut = v; remplir(); } }, `${t} (${q})`)));
      const q = f.texte.trim().toLowerCase(), vues = ops.filter(o => (!f.statut || statut(o) === f.statut) && (!q || cherche(o).includes(q))).reverse();
      liste.replaceChildren(vues.length ? h('ul', { className: 'operations' }, vues.map(o => bouton(o, () => aller('/ligne/' + encodeURIComponent(o.id))))) : h('p', { className: 'rien' }, 'Aucune ligne ne correspond à ces filtres.'));
    }
    const mois = listeMois().reverse(), annees = [...new Set(mois.map(m => m.slice(0, 4)))];
    zone.replaceChildren(h('div', { className: 'menus' },
      choix('Période', 'mois', [...mois.map(m => [m, nomMois(m)]), ...annees.map(a => [a, `Année ${a}`]), ['', 'Toutes les périodes']]),
      choix('Catégorie', 'categorie', [['', 'Toutes les catégories'], [':', 'À classer'], ...categories.map(c => [c.id, c.nom])]),
      comptes().length > 1 ? choix('Compte', 'compte', [['', 'Tous les comptes'], ...comptes().map(c => [c, nomCompte(c)])]) : null,
      h('input', { type: 'search', placeholder: 'Libellé ou montant', 'aria-label': 'Rechercher une ligne', value: f.texte, oninput: e => { f.texte = e.target.value; remplir(); } })),
      bilan, puces, liste);
    remplir();
  }

  async function classer(o, id) {
    if (id === '+') {
      const nom = h('input', { type: 'text', maxLength: 40 });
      const sens = h('select', {}, [['depense', 'Dépense'], ['recette', 'Recette'], ['personnel', 'Hors activité']].map(([v, t]) => h('option', { value: v, selected: v === (o.montant >= 0 ? 'recette' : 'depense') }, t)));
      const ok = await dialogue('Nouvelle catégorie', [h('label', {}, 'Nom', nom), h('label', {}, 'Type', sens)], [['Annuler', false], ['Créer', true, 'principal']]);
      if (!ok || !nom.value.trim()) return afficher();
      try { id = await creerCategorie(db, categories, nom.value.trim(), sens.value); } catch (e) { await afficher(); throw e; }
    }
    const sien = exs.deCompte(o.compte), pareilles = toutes.filter(a => a.id !== o.id && exs.deCompte(a.compte) === sien && cle(a) === cle(o) && !a.categorie && categorieDe(a).id !== id).length;
    const { seulement } = await choisirCategorie(db, o, id, sien);
    await afficher();
    dire(pareilles ? `Appliqué aussi à ${pluriel(pareilles, 'autre ligne', 'autres lignes')} du même libellé.` : 'Catégorie mémorisée pour ce libellé.', ['Seulement cette ligne', tenter(async () => { await seulement(); await afficher(); })]);
  }

  function detail(o) {
    const c = categorieDe(o), docs = parOp.get(o.id) || [], libres = documents.filter(d => !d.operation && present(d) && (!exs.regle || [null, exs.deCompte(o.compte)].includes(exs.deDoc(d))));
    const menu = h('select', { className: c.id ? '' : 'a-classer', onchange: tenter(() => classer(o, menu.value)) }, c.id ? null : h('option', { value: '' }, c.nom),
      groupes(categories, o.montant >= 0).map(([nom, l]) => h('optgroup', { label: nom }, l.map(a => h('option', { value: a.id, selected: a.id === c.id }, a.nom)))), h('option', { value: '+' }, 'Nouvelle catégorie…'));
    const choisir = tenter(async () => {
      let choisi = null;
      await dialogue('Choisir un justificatif', [h('ul', { className: 'documents' }, libres.map(d => h('li', {}, h('button', { className: 'document', onclick: e => { choisi = d.id; e.target.closest('dialog').querySelector('.pied button').click(); } }, miniature(d, ''), h('span', { className: 'titre' }, h('strong', {}, nomDe(d)))))))], [['Annuler', false]]);
      if (choisi) { await lier(choisi, o.id); await afficher(); }
    });
    return [
      h('div', {}, h('p', { className: 'montant' + (o.montant >= 0 ? ' entree' : '') }, euros(o.montant)), h('p', { className: 'aide' }, `${jour(o.date)} · ${nomCompte(o.compte)}${exs.regle ? ` · ${exs.nom(exs.deCompte(o.compte))}` : ''}`)),
      o.details.length ? h('div', { className: 'details' }, o.details.map(d => h('p', {}, d))) : null,
      h('label', {}, 'Catégorie', menu),
      h('section', {}, h('h2', {}, 'Justificatifs'), docs.length ? h('ul', { className: 'documents' }, docs.map(d => h('li', { className: 'document' }, miniature(d, ''),
        h('span', { className: 'titre' }, h('strong', {}, nomDe(d)), present(d) ? h('button', { className: 'lien', onclick: () => aller('/doc/' + d.id) }, 'Ouvrir') : h('small', {}, 'Pas encore reçu du PC')),
        h('button', { className: 'danger', 'aria-label': `Dissocier ${nomDe(d)}`, onclick: tenter(async () => { await lier(d.id, null); await afficher(); dire('Justificatif dissocié. Il reste dans vos documents.'); }) }, 'Dissocier')))) : h('p', { className: 'aide' }, 'Aucun justificatif pour cette ligne.')),
      h('div', { className: 'ligne' }, h('button', { className: docs.length ? '' : 'principal', onclick: () => prendre(null, o.id, exs.deCompte(o.compte)) }, 'Photographier'), libres.length ? h('button', { onclick: choisir }, 'Choisir un document') : null),
      docs.length ? null : h('label', { className: 'case' }, h('input', { type: 'checkbox', checked: !!o.nonRequis, onchange: tenter(async e => { await modifierLignes(db, [o.id], 'nonRequis', e.target.checked); await afficher(); }) }), 'Pas besoin de justificatif'),
      h('label', {}, 'Note pour le comptable', h('textarea', { value: o.note || '', maxLength: 5000, onchange: tenter(e => modifierLignes(db, [o.id], 'note', e.target.value.trim())) })),
    ].filter(Boolean);
  }

  // Choix d'une ligne pour un document : les lignes sans justificatif d'abord.
  function associer(zone, d) {
    const e = exs.regle ? exs.deDoc(d) : null, possibles = e ? toutes.filter(o => exs.deCompte(o.compte) === e) : toutes;
    if (!possibles.length) return zone.replaceChildren(vide(e));
    const liste = h('div', {}), champ = h('input', { type: 'search', placeholder: 'Libellé ou montant', 'aria-label': 'Rechercher une ligne', oninput: () => remplir() });
    function remplir() {
      const q = champ.value.trim().toLowerCase(), vues = [...possibles].reverse().filter(o => (!q || cherche(o).includes(q)) && (q || statut(o) === 'manquant')).sort((a, b) => (statut(a) !== 'manquant') - (statut(b) !== 'manquant')).slice(0, 60);
      liste.replaceChildren(vues.length ? h('ul', { className: 'operations' }, vues.map(o => bouton(o, tenter(async () => { await lier(d.id, o.id); history.back(); dire('Justificatif associé.'); })))) : h('p', { className: 'rien' }, 'Aucune ligne trouvée.'));
    }
    zone.replaceChildren(champ, liste); remplir();
  }

  function tableau(zone) {
    if (!operations.length) return zone.replaceChildren(vide());
    afficherTableau(zone, { operations, categorieDe, comptes: comptes(), incomplet: (mois, compte) => moisIncomplet(releves, mois, compte),
      nomCategorie: id => categories.find(c => c.id === id)?.nom || A_CLASSER.nom,
      voirLignes: ({ mois, categorie, compte }) => { Object.assign(f, { mois, compte, categorie: categorie ? (categorie.endsWith(':') ? ':' : categorie.split(':')[1]) : '', statut: '', texte: '' }); $('infobulle').hidden = true; aller('/lignes'); } });
  }
  return { lignes, detail, associer, tableau, choixExercice };
}
