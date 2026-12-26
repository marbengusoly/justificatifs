// Stockage propre à l'application : ces images n'apparaissent pas dans la galerie du téléphone.
// documents : { id, nom, cree, pages: [id], partage } ; pages : réglages + vignette ; images : { id, original, jpeg }
let base;
const MAGASINS = ['documents', 'pages', 'images'];
export const ouvrir = () => new Promise((ok, ko) => {
  const r = indexedDB.open('compta-scanner', 1);
  r.onupgradeneeded = () => MAGASINS.forEach(m => r.result.createObjectStore(m, { keyPath: 'id' }));
  r.onsuccess = () => { base = r.result; ok(); };
  r.onerror = () => ko(r.error);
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
