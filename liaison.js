// Liaison directe entre deux appareils du même réseau.
// Les relais publics ne servent qu'à se trouver : ils ne reçoivent qu'un message chiffré avec le code d'association.
// Sans serveur d'adresses (iceServers vide), les documents ne peuvent passer que par le réseau local.
import { joinRoom } from './vendor/trystero/nostr/index.js';
import { empreinte, ficheValide } from './fusion.js';
import { livreValide } from './livre.js';

// Mêmes adresses dans la règle connect-src des deux pages index.html.
export const RELAIS = ['relay.angor.io', 'relay.dwadziesciajeden.pl', 'nostr.hifish.org', 'nostr.azzamo.net', 'nostr.sathoarder.com', 'relay.guggero.org'].map(r => 'wss://' + r);
const VERSION = 1, ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

// Code de 26 caractères (128 bits), sans lettres qui se confondent.
export function nouveauCode() {
  let n = crypto.getRandomValues(new Uint8Array(16)).reduce((s, o) => s * 256n + BigInt(o), 0n), c = '';
  for (let i = 0; i < 26; i++) { c = ALPHABET[Number(n % 32n)] + c; n /= 32n; }
  return c;
}
export function lireCode(t) {
  const c = String(t).toUpperCase().replace(/^\s*COMPTA:/, '').replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  return c.length === 26 && [...c].every(l => ALPHABET.includes(l)) ? c : null;
}
export const codeLisible = c => c.match(/.{1,4}/g).join(' ');

/* magasin : {
     manifeste() -> fiches, livre() -> lignes et catégories, integrer(fiches, livre) -> [{ id, contenu }] à demander,
     fournir(id, contenu) -> { octets, vignette } ou null, recevoir(id, contenu, octets, vignette), fini(nombre), envoyes() }
   dire({ phase, … }) : recherche | connecte | seul | transfert | fini | erreur */
export async function brancher(code, magasin, dire) {
  const salle = (await empreinte(new TextEncoder().encode('salle:' + code))).slice(0, 32);
  const room = joinRoom({ appId: 'compta-cabinet-justificatifs', password: code, relayConfig: { urls: RELAIS, warnOnRelayFailure: false }, rtcConfig: { iceServers: [] } }, salle);
  const etat = room.makeAction('etat', { kind: 'request' }), fichier = room.makeAction('fichier', { kind: 'request' });
  const vignette = room.makeAction('vignette', { kind: 'request' }), fin = room.makeAction('fin', { kind: 'request' });
  const pairs = new Set(), attentes = new Set(), tirages = new Map(), enCours = new Set();
  const VIDE = new ArrayBuffer(0);
  let active = null, envoyes = 0;

  room.onPeerJoin(({ peerId }) => { pairs.add(peerId); attentes.forEach(f => f(peerId)); attentes.clear(); if (!active) dire({ phase: 'connecte' }); });
  room.onPeerLeave(({ peerId }) => { pairs.delete(peerId); tirages.delete(peerId); if (!pairs.size && !active) dire({ phase: 'seul' }); });

  const verifier = m => {
    if (m?.v !== VERSION || !Array.isArray(m.fiches)) throw new Error('Les deux applications n’ont pas la même version. Fermez-les puis rouvrez-les.');
    return { fiches: m.fiches.filter(ficheValide), livre: livreValide(m.livre) };
  };
  const message = async () => ({ v: VERSION, fiches: await magasin.manifeste(), livre: await magasin.livre() });
  async function tirer({ fiches, livre }, pair) {
    const besoin = await magasin.integrer(fiches, livre);
    let recus = 0, i = 0;
    for (const b of besoin) {
      i++;
      if (enCours.has(b.id)) continue;
      enCours.add(b.id);
      try {
        dire({ phase: 'transfert', sens: 'recu', i, total: besoin.length });
        const octets = await fichier.request(b, { target: pair, timeoutMs: 180000 });
        if (!octets?.byteLength) continue; // l'autre appareil ne l'a pas : nouvel essai la prochaine fois
        const v = await vignette.request(b, { target: pair, timeoutMs: 60000 });
        await magasin.recevoir(b.id, b.contenu, octets, v?.byteLength ? v : null);
        recus++;
      } finally { enCours.delete(b.id); }
    }
    await magasin.fini(recus);
    return recus;
  }
  // Une demande de l'autre appareil : répondre, puis récupérer ce qui manque ici.
  etat.onRequest(async (m, { peerId }) => {
    if (!active) envoyes = 0;
    const leur = verifier(m), reponse = await message();
    const t = tirer(leur, peerId);
    t.then(n => { if (!active) dire({ phase: 'fini', recus: n, envoyes: 0 }); }, e => { if (!active) dire({ phase: 'erreur', message: traduire(e) }); });
    tirages.set(peerId, t);
    return reponse;
  });
  const fournir = async b => typeof b?.id === 'string' && typeof b.contenu === 'string' ? magasin.fournir(b.id, b.contenu) : null;
  fichier.onRequest(async b => {
    const f = await fournir(b);
    if (!f) return VIDE;
    envoyes++; dire({ phase: 'transfert', sens: 'envoye', i: envoyes });
    return f.octets;
  });
  vignette.onRequest(async b => (await fournir(b))?.vignette || VIDE);
  // L'autre appareil a fini de recevoir : nos documents sont bien chez lui.
  fin.onRequest(async (_, { peerId }) => { const recus = await (tirages.get(peerId) || 0); await magasin.envoyes(); return { recus }; });

  const traduire = e => ({ timeout: 'L’autre appareil ne répond plus. Gardez les deux applications ouvertes et recommencez.', disconnected: 'La connexion a été coupée. Recommencez : seuls les documents manquants seront envoyés.' })[e.kind] || e.message || 'La synchronisation a échoué.';
  const attendre = () => new Promise((ok, ko) => {
    if (pairs.size) return ok([...pairs].at(-1));
    dire({ phase: 'recherche' });
    const t = setTimeout(() => { attentes.delete(f); ko(new Error('Autre appareil introuvable. Vérifiez que les deux applications sont ouvertes et sur le même Wi-Fi.')); }, 45000);
    const f = p => { clearTimeout(t); ok(p); };
    attentes.add(f);
  });
  function synchroniser() {
    return active ??= (async () => {
      try {
        envoyes = 0;
        const pair = await attendre();
        dire({ phase: 'transfert' });
        const leur = verifier(await etat.request(await message(), { target: pair, timeoutMs: 60000 }));
        const recus = await tirer(leur, pair);
        // Attendre que l'autre appareil ait tout reçu avant d'annoncer la fin.
        const autre = await fin.request(null, { target: pair, timeoutMs: 1800000 });
        await magasin.envoyes();
        const r = { phase: 'fini', recus, envoyes: autre.recus };
        dire(r); return r;
      } catch (e) { console.error(e); dire({ phase: 'erreur', message: traduire(e) }); return null; }
      finally { active = null; }
    })();
  }
  return { synchroniser, connecte: () => pairs.size > 0, quitter: () => room.leave() };
}
export const phrase = e => ({
  recherche: 'Recherche de l’autre appareil…', connecte: 'Autre appareil connecté.', seul: 'Autre appareil non connecté.', erreur: e.message,
  transfert: e.sens ? `${e.sens === 'recu' ? 'Réception' : 'Envoi'} : document ${e.i}${e.total ? ' sur ' + e.total : ''}` : 'Comparaison des documents…',
  fini: e.recus || e.envoyes ? `Synchronisé : ${[e.recus && `${e.recus} reçu${e.recus > 1 ? 's' : ''}`, e.envoyes && `${e.envoyes} envoyé${e.envoyes > 1 ? 's' : ''}`].filter(Boolean).join(', ')}.` : 'Tout est à jour.',
})[e.phase] || '';
