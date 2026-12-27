export const $ = id => document.getElementById(id);
// Tous les textes passent par des nœuds texte : un libellé bancaire ne peut pas injecter de code.
export function h(balise, props = {}, ...enfants) {
  const e = document.createElement(balise);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k in e && k !== 'list') e[k] = v;
    else e.setAttribute(k, v);
  }
  e.append(...enfants.flat(Infinity).filter(n => n !== null && n !== undefined && n !== false));
  return e;
}
export const euros = c => (c / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });
export const jour = d => d.split('-').reverse().join('/');
const moisFr = (m, o) => { const s = new Date(m + '-15T12:00:00').toLocaleDateString('fr-FR', o); return s[0].toUpperCase() + s.slice(1); };
export const nomMois = m => moisFr(m, { month: 'long', year: 'numeric' });
export const moisCourt = m => moisFr(m, { month: 'short' });
export const nomCompte = c => 'Compte …' + c.slice(-6);
export const pluriel = (n, s, p = s + 's') => `${n} ${n > 1 ? p : s}`;
