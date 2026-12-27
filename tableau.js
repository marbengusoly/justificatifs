// Tableau de bord : calculs puis affichage. Aucun chiffre n'est caché dans une infobulle, tout est aussi dans le tableau.
import { $, h, euros, nomMois, moisCourt, nomCompte, pluriel } from './ui.js';
import { ventiler } from './categories.js';

export const etat = { annee: null, compte: '', personnel: false, par: 'mois', periode: '', categorie: null };

export function calculer(operations, categorieDe, { annee = '', compte = '', personnel = false, periode = '', categorie = null, par = 'mois' }) {
  const taille = par === 'an' ? 4 : 7;
  const lignes = operations.filter(o => o.date.startsWith(annee) && (!compte || o.compte === compte)).map(o => {
    const cat = categorieDe(o), v = ventiler(o, cat, personnel);
    return v && { o, cat, cle: v.sens + ':' + cat.id, ...v };
  }).filter(Boolean);
  const vide = () => ({ recette: 0, depense: 0 });
  const periodes = new Map(), categories = new Map(), total = vide(), croise = new Map();
  for (const l of lignes) {
    const p = l.o.date.slice(0, taille), bonneP = !periode || p === periode, bonneC = !categorie || l.cle === categorie;
    if (!periodes.has(p)) periodes.set(p, vide());
    if (bonneC) periodes.get(p)[l.sens] += l.centimes;
    if (bonneP) {
      const c = categories.get(l.cle) || { cle: l.cle, id: l.cat.id, nom: l.cat.nom, sens: l.sens, centimes: 0, nombre: 0 };
      c.centimes += l.centimes; c.nombre++; categories.set(l.cle, c);
    }
    if (bonneP && bonneC) total[l.sens] += l.centimes;
    const k = croise.get(l.cle) || { nom: l.cat.nom, sens: l.sens, valeurs: new Map(), total: 0 };
    k.valeurs.set(p, (k.valeurs.get(p) || 0) + l.centimes); k.total += l.centimes; croise.set(l.cle, k);
  }
  return {
    periodes, total, croise: [...croise.values()].sort((a, b) => b.sens.localeCompare(a.sens) || b.total - a.total),
    categories: [...categories.values()].sort((a, b) => b.centimes - a.centimes),
    aClasser: lignes.filter(l => !l.cat.id && (!periode || l.o.date.startsWith(periode))).length,
    nombre: lignes.filter(l => (!periode || l.o.date.startsWith(periode)) && (!categorie || l.cle === categorie)).length,
  };
}

export function graduations(max) {
  if (max <= 0) return [0, 10000];
  const brut = max / 4, p = 10 ** Math.floor(Math.log10(brut));
  const pas = [1, 2, 2.5, 5, 10].map(k => k * p).find(k => k >= brut);
  return Array.from({ length: Math.ceil(max / pas) + 1 }, (_, i) => i * pas);
}

const NOMS = { recette: 'Recettes', depense: 'Dépenses' };
const axe = c => (c / 100).toLocaleString('fr-FR', { maximumFractionDigits: 0 }) + ' €';

function infobulle(cible, titre, lignes) {
  const b = $('infobulle');
  const montrer = () => {
    b.replaceChildren(h('strong', {}, titre), ...lignes.map(([t, v, sens]) => h('div', {}, h('i', { className: 'trait ' + (sens || '') }), h('b', {}, v), h('span', {}, t))));
    b.hidden = false;
    const r = cible.getBoundingClientRect(), w = b.offsetWidth, ht = b.offsetHeight;
    b.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px';
    b.style.top = (r.top - ht - 8 > 8 ? r.top - ht - 8 : Math.min(innerHeight - ht - 8, r.bottom + 8)) + 'px';
  };
  const cacher = () => { b.hidden = true; };
  cible.addEventListener('pointerenter', montrer); cible.addEventListener('focus', montrer);
  cible.addEventListener('pointerleave', cacher); cible.addEventListener('blur', cacher);
}

// ctx = { operations, categorieDe, comptes, incomplet(mois, compte), voirLignes({ mois, categorie }) }
export function afficherTableau(vue, ctx) {
  const annees = [...new Set(ctx.operations.map(o => o.date.slice(0, 4)))].sort();
  if (etat.annee === null || (etat.annee && !annees.includes(etat.annee))) { etat.annee = annees.at(-1); etat.periode = ''; }
  if (etat.compte && !ctx.comptes.includes(etat.compte)) etat.compte = '';
  const maj = m => { Object.assign(etat, m); $('infobulle').hidden = true; afficherTableau(vue, ctx); };
  const focus = document.activeElement?.dataset?.f;
  const defilement = vue.querySelector('.defile')?.scrollLeft;
  const par = etat.par, r = calculer(ctx.operations, ctx.categorieDe, etat);
  const nomPeriode = p => p.length === 4 ? p : nomMois(p);
  const cat = etat.categorie && (r.croise.length ? ctx.nomCategorie(etat.categorie.split(':')[1]) : '');

  const choix = (nom, cle, options) => h('select', { 'aria-label': nom, 'data-f': cle, onchange: e => maj({ [cle]: e.target.value, periode: '' }) }, options.map(([v, t]) => h('option', { value: v, selected: v === etat[cle] }, t)));
  const filtres = h('div', { className: 'filtres' },
    h('div', { className: 'bascule', role: 'group', 'aria-label': 'Regrouper' }, [['mois', 'Par mois'], ['an', 'Par an']].map(([v, t]) =>
      h('button', { 'aria-pressed': String(par === v), 'data-f': 'par' + v, onclick: () => maj({ par: v, periode: '', annee: v === 'an' ? '' : annees.at(-1) }) }, t))),
    par === 'mois' ? choix('Année', 'annee', [...annees].reverse().map(a => [a, a]).concat(annees.length > 1 ? [['', 'Toutes les années']] : [])) : null,
    choix('Compte', 'compte', [['', 'Tous les comptes'], ...ctx.comptes.map(c => [c, nomCompte(c)])]),
    h('label', { className: 'case' }, h('input', { type: 'checkbox', 'data-f': 'personnel', checked: etat.personnel, onchange: e => maj({ personnel: e.target.checked, categorie: null }) }), 'Inclure le personnel'));

  const actifs = [etat.periode && [nomPeriode(etat.periode), { periode: '' }], cat && [cat, { categorie: null }]].filter(Boolean);
  const selection = h('div', { className: 'selection' },
    actifs.length ? actifs.map(([t, m]) => h('button', { 'aria-label': `Retirer le filtre ${t}`, onclick: () => maj(m) }, t + ' ×'))
      : h('span', { className: 'aide' }, par === 'an' ? 'Choisissez une année pour voir ses mois, ou une catégorie.' : 'Choisissez un mois ou une catégorie pour filtrer.'),
    h('button', { className: 'discret', onclick: () => ctx.voirLignes({ mois: etat.periode || etat.annee || '', categorie: etat.categorie, compte: etat.compte }) }, `Voir ${pluriel(r.nombre, 'ligne')}`));

  const solde = r.total.recette - r.total.depense;
  const tuiles = h('div', { className: 'tuiles' },
    h('div', { className: 'tuile grande' }, h('span', {}, etat.personnel ? 'Solde de la période' : 'Résultat estimé'), h('strong', {}, euros(solde)), h('small', {}, etat.personnel ? 'Recettes moins dépenses, personnel compris' : 'Recettes moins dépenses, hors personnel')),
    h('div', { className: 'tuile' }, h('span', {}, h('i', { className: 'pastille recette' }), 'Recettes'), h('strong', {}, euros(r.total.recette))),
    h('div', { className: 'tuile' }, h('span', {}, h('i', { className: 'pastille depense' }), 'Dépenses'), h('strong', {}, euros(r.total.depense))));

  // Colonnes par période
  let cles = [...r.periodes.keys()].sort();
  if (par === 'mois' && etat.annee) cles = Array.from({ length: 12 }, (_, i) => `${etat.annee}-${String(i + 1).padStart(2, '0')}`);
  const val = p => r.periodes.get(p) || { recette: 0, depense: 0 };
  const sens = etat.categorie ? [etat.categorie.split(':')[0]] : ['recette', 'depense'];
  const g = graduations(Math.max(...cles.flatMap(p => sens.map(s => val(p)[s])))), max = g.at(-1);
  let partiel = false;
  const colonnes = cles.map(p => {
    const v = val(p), present = r.periodes.has(p), manque = present && p.length === 7 && ctx.incomplet(p, etat.compte);
    partiel ||= manque;
    const b = h('button', { className: 'colonne', disabled: !present, 'data-f': p, 'aria-pressed': String(etat.periode === p),
      'aria-label': `${nomPeriode(p)} : ${sens.map(s => `${NOMS[s]} ${euros(v[s])}`).join(', ')}`,
      onclick: () => maj(par === 'an' ? { par: 'mois', annee: p, periode: '' } : { periode: etat.periode === p ? '' : p }) },
      h('span', { className: 'barres' }, sens.map(s => { const i = h('i', { className: 'barre-v ' + s }); i.style.height = Math.max(0, v[s] / max * 100) + '%'; return i; })),
      h('span', { className: 'etiquette' }, p.length === 4 ? p : moisCourt(p) + (manque ? '*' : ''), p.length === 7 && !etat.annee ? h('small', {}, p.slice(0, 4)) : null));
    if (etat.periode && etat.periode !== p) b.classList.add('attenue');
    if (present) infobulle(b, nomPeriode(p) + (manque ? ' (incomplet)' : ''), [...sens.map(s => [NOMS[s], euros(v[s]), s]), ...(sens.length > 1 ? [['Différence', euros(v.recette - v.depense)]] : [])]);
    return b;
  });
  const quadrillage = h('div', { className: 'quadrillage', 'aria-hidden': 'true' }, g.map(t => { const l = h('span', {}, h('em', {}, axe(t))); l.style.bottom = t / max * 100 + '%'; return l; }));
  const graphique = h('section', { className: 'carte' },
    h('h2', {}, `${cat || 'Recettes et dépenses'} ${par === 'an' ? 'par an' : 'par mois'}`),
    sens.length > 1 ? h('div', { className: 'legende' }, sens.map(s => h('span', {}, h('i', { className: 'pastille ' + s }), NOMS[s]))) : null,
    h('div', { className: 'defile' }, h('div', { className: 'graphe' }, quadrillage, h('div', { className: 'colonnes' }, colonnes))),
    partiel ? h('p', { className: 'aide' }, '* Mois incomplet : il manque un relevé pour couvrir tous les jours.') : null);

  // Barres par catégorie
  const parCategorie = s => {
    const l = r.categories.filter(c => c.sens === s), m = Math.max(1, ...l.map(c => c.centimes)), tot = l.reduce((a, c) => a + c.centimes, 0);
    return h('section', { className: 'carte' }, h('h2', {}, `${NOMS[s]} par catégorie`), l.length ? h('div', { className: 'categories' }, l.map(c => {
      const i = h('i', { className: `barre-h ${c.id ? s : 'neutre'}` }); i.style.width = Math.max(0, c.centimes / m * 100) + '%';
      const b = h('button', { 'data-f': c.cle, 'aria-pressed': String(etat.categorie === c.cle), onclick: () => maj({ categorie: etat.categorie === c.cle ? null : c.cle }) },
        h('span', { className: 'nom' }, c.nom), h('span', { className: 'valeur' }, euros(c.centimes)), h('span', { className: 'piste' }, i));
      if (etat.categorie && etat.categorie !== c.cle) b.classList.add('attenue');
      infobulle(b, c.nom, [['Montant', euros(c.centimes), c.id ? s : 'neutre'], ['Part du total', tot > 0 ? Math.round(c.centimes / tot * 100) + ' %' : '–'], ['Lignes', String(c.nombre)]]);
      return b;
    })) : h('p', { className: 'aide' }, 'Aucune ligne sur cette période.'));
  };

  const cols = cles.filter(p => r.periodes.has(p));
  const tableau = h('details', { className: 'carte', open: etat.ouvert, ontoggle: e => { etat.ouvert = e.target.open; } }, h('summary', {}, 'Tableau des chiffres'),
    h('div', { className: 'defile' }, h('table', {},
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Catégorie'), cols.map(p => h('th', { scope: 'col' }, p.length === 4 ? p : moisCourt(p) + ' ' + p.slice(2, 4))), h('th', { scope: 'col' }, 'Total'))),
      ['recette', 'depense'].map(s => {
        const l = r.croise.filter(k => k.sens === s);
        return h('tbody', {}, h('tr', { className: 'groupe' }, h('th', { scope: 'row' }, NOMS[s]), cols.map(p => h('td', {}, euros(l.reduce((a, k) => a + (k.valeurs.get(p) || 0), 0)))), h('td', {}, euros(l.reduce((a, k) => a + k.total, 0)))),
          l.map(k => h('tr', {}, h('th', { scope: 'row' }, k.nom), cols.map(p => h('td', {}, k.valeurs.has(p) ? euros(k.valeurs.get(p)) : '–')), h('td', {}, euros(k.total)))));
      }))));

  vue.replaceChildren(...[filtres,
    r.aClasser ? h('div', { className: 'bandeau doute' }, h('p', {}, `${pluriel(r.aClasser, 'ligne')} à classer sur cette période`),
      h('button', { onclick: () => ctx.voirLignes({ mois: etat.periode || etat.annee || '', categorie: ':', compte: etat.compte }) }, 'Classer')) : null,
    selection, tuiles, graphique, h('div', { className: 'deux' }, parCategorie('depense'), parCategorie('recette')), tableau].filter(Boolean));
  // Petit écran : garder la position, ou commencer au premier mois qui a des chiffres.
  const zone = vue.querySelector('.defile'), premier = zone.querySelector('.colonne:not(:disabled)');
  zone.scrollLeft = defilement ?? (premier ? premier.offsetLeft : 0);
  if (focus) [...vue.querySelectorAll('[data-f]')].find(e => e.dataset.f === focus)?.focus({ preventScroll: true });
  if (focus) $('infobulle').hidden = true;
}
