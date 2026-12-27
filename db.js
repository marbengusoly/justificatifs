// Stockage propre à l'application : ces images n'apparaissent pas dans la galerie du téléphone.
// documents : champs de la fiche (fusion.js) + { pages: [id], contenuLocal, vignette, partage }
// operations, releves, reglages (catégories) : copie des lignes du PC, voir livre.js
// pages : réglages + vignette ; images : { id, original, jpeg } pour une page, { id, octets } pour un fichier venu du PC
let base;
const MAGASINS = ['documents', 'pages', 'images', 'reglages', 'operations', 'releves'];
export const ouvrir = (nom = 'compta-scanner') => new Promise((ok, ko) => {
  const r = indexedDB.open(nom, 3);
  r.onupgradeneeded = () => MAGASINS.filter(m => !r.result.objectStoreNames.contains(m)).forEach(m => r.result.createObjectStore(m, { keyPath: 'id' }));
  r.onsuccess = () => { base = r.result; base.onversionchange = () => base.close(); ok(); };
  r.onerror = () => ko(r.error);
  r.onblocked = () => ko(new Error('Fermez l’application dans les autres onglets, puis rouvrez-la.'));
});
const lire = (m, f) => new Promise((ok, ko) => { const r = f(base.transaction(m).objectStore(m)); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
export const tout = m => lire(m, s => s.getAll());
export const un = (m, id) => lire(m, s => s.get(id));
export const ecrire = action => new Promise((ok, ko) => {
  const t = base.transaction(MAGASINS, 'readwrite');
  t.oncomplete = () => ok();
  t.onabort = () => ko(t.error || new Error("L'enregistrement a échoué."));
  action(Object.fromEntries(MAGASINS.map(m => [m, t.objectStore(m)])));
});
// Relit le document juste avant de l'écrire : une synchronisation en cours n'est pas écrasée.
export const modifier = (id, f, suite) => ecrire(s => { s.documents.get(id).onsuccess = e => { const d = e.target.result; if (!d) return; const n = f(d); if (n) s.documents.put(n); suite?.(s, d, n); }; });
