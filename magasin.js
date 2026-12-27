// Ce que le téléphone échange avec le PC. Un document de plusieurs pages voyage sous forme d'un seul PDF.
import * as db from './db.js';
import { creerPDF } from './pdf.js';
import { fusionner, maintenant, perime, empreinte } from './fusion.js';
import { exporter, integrerLivre } from './livre.js';
import { compatibles } from './exercices.js';

const jour = d => { const t = new Date(d), n = x => String(x).padStart(2, '0'); return `${t.getFullYear()}-${n(t.getMonth() + 1)}-${n(t.getDate())}_${n(t.getHours())}h${n(t.getMinutes())}`; };
export const nomFichier = d => `${jour(d.cree)}_${d.nom.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'justificatif'}_${d.id.slice(0, 4)}`;
export const extension = d => (d.fichier?.match(/\.([A-Za-z0-9]{1,8})$/)?.[1] || 'bin').toLowerCase();

// Champs de synchronisation d'un document scanné ici. À rappeler dès que ses pages changent.
export const contenuNeuf = () => { const contenu = crypto.randomUUID(); return { contenu, contenuLocal: contenu, contenuA: maintenant(), type: 'application/pdf', fichier: 'scan.pdf', empreinte: null, partage: null }; };
export const completer = d => d.contenu ? d : { ...d, nomA: d.cree, supprime: false, supprimeA: d.cree, contenu: 'v0-' + d.id, contenuLocal: 'v0-' + d.id, contenuA: d.cree, type: 'application/pdf', fichier: 'scan.pdf', empreinte: null };
export const present = d => d.contenuLocal !== null;

export async function contenuDe(d) {
  if (!d.pages.length) return (await db.un('images', d.id))?.octets || null;
  const pages = await Promise.all(d.pages.map(async i => ({ ...await db.un('pages', i), jpeg: (await db.un('images', i)).jpeg })));
  return creerPDF(pages).arrayBuffer();
}
const effacer = (s, d) => { d.pages.forEach(p => { s.pages.delete(p); s.images.delete(p); }); s.images.delete(d.id); };

export async function preparer() {
  const docs = await db.tout('documents');
  // Documents créés avant la synchronisation, puis corbeille de plus de 30 jours : seule la trace reste.
  await db.ecrire(s => docs.forEach(d => {
    if (!d.contenu) s.documents.put(completer(d));
    else if (perime(d) && present(d)) { effacer(s, d); s.documents.put({ ...d, pages: [], vignette: null, contenuLocal: null }); }
  }));
}

export const magasin = change => ({
  async manifeste() {
    for (const d of await db.tout('documents')) {
      if (d.empreinte || d.supprime || d.contenuLocal !== d.contenu) continue;
      const e = await empreinte(await contenuDe(d));
      await db.modifier(d.id, a => a.contenu === d.contenu ? { ...a, empreinte: e } : null);
    }
    return (await db.tout('documents')).map(({ id, cree, nom, nomA, supprime, supprimeA, contenu, contenuA, type, fichier, empreinte: e, operation = null, operationA = '', exercice = null, exerciceA = '' }) =>
      ({ id, cree, operation, operationA, exercice, exerciceA, nom, nomA, supprime, supprimeA, contenu, contenuA, type, fichier: type === 'application/pdf' && fichier === 'scan.pdf' ? nomFichier({ id, cree, nom }) + '.pdf' : fichier, empreinte: e }));
  },
  livre: () => exporter(db, false),
  async integrer(fiches, livre = null) {
    const besoin = [];
    await db.ecrire(s => {
      integrerLivre(s, livre, true, () => {});
      s.documents.getAll().onsuccess = e => {
        const ici = new Map(e.target.result.map(d => [d.id, d])), connus = e.target.result.filter(d => !d.supprime && d.empreinte);
        for (const f of fiches) {
          let d = ici.get(f.id);
          if (d) {
            let n = fusionner(d, f);
            // La ligne associée : le choix le plus récent ; à date égale, le PC, qui associe tout seul.
            const a = d.operationA ?? '';
            if (f.operation !== undefined && (f.operationA > a || (livre?.complet && f.operationA === a && f.operation !== (d.operation ?? null)))) n = { ...(n || d), operation: f.operation, operationA: f.operationA };
            if (n) { d = n; s.documents.put(d); }
          }
          // Le même fichier, déjà déposé à la main sur le PC : le PC reprend notre identifiant.
          else if (f.supprime || connus.some(d => d.empreinte === f.empreinte && compatibles(d.exercice, f.exercice))) continue;
          else { d = { ...f, pages: [], vignette: null, contenuLocal: null, partage: maintenant() }; s.documents.put(d); }
          if (!d.supprime && d.contenuLocal !== d.contenu) besoin.push({ id: d.id, contenu: d.contenu });
        }
      };
    });
    await change();
    return besoin;
  },
  async fournir(id, contenu) {
    const d = await db.un('documents', id);
    if (!d || d.contenuLocal !== contenu) return null;
    const octets = await contenuDe(d);
    return octets && { octets, vignette: d.pages.length ? (await db.un('pages', d.pages[0])).vignette : d.vignette };
  },
  // Appelé quand l'autre appareil a confirmé la fin.
  async envoyes() { const l = await db.tout('documents'), quand = maintenant(); await db.ecrire(s => l.filter(d => !d.supprime && !d.partage && d.contenuLocal === d.contenu).forEach(d => s.documents.put({ ...d, partage: quand }))); await change(); },
  async recevoir(id, contenu, octets, vignette) {
    const recu = octets instanceof ArrayBuffer ? octets : new Uint8Array(octets).buffer, e = await empreinte(recu);
    await db.modifier(id, d => d.contenu !== contenu || (d.empreinte && d.empreinte !== e) ? null : { ...d, pages: [], contenuLocal: contenu, empreinte: e, vignette, partage: maintenant() },
      (s, avant, apres) => { if (apres) { effacer(s, avant); s.images.put({ id, octets: recu }); } });
  },
  async fini() { await change(); },
});
