import * as db from './db.js';
import { PLEIN, detecterCoins, convexe, lirePhoto, pixels, reduire, versJpeg, produire } from './image.js';
import { magasin, preparer, contenuNeuf, contenuDe, present, nomFichier, extension } from './magasin.js';
import { maintenant } from './fusion.js';
import { brancher, lireCode, phrase } from './liaison.js';
import { $, h, pluriel } from './ui.js';
import { oublierLignes } from './livre.js';
import { chargerLignes, avecLignes, ligne, texteLigne, lier, ranger, exs, ecrans } from './lignes.js';

const id = () => crypto.randomUUID();
const jour = d => new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
const mois = d => { const s = new Date(d).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }); return s[0].toUpperCase() + s.slice(1); };

let code = null; // code du PC relié
let pret = false; // vrai une fois le stockage ouvert
// filtreEx : exercice affiché dans la liste, « ? » pour les documents à ranger
let docs = [], corbeille = [], pages = new Map(), filtre = 'tous', filtreEx = '', recherche = '', selection = null, urls = [];
const image = (octets, props) => { const u = URL.createObjectURL(new Blob([octets], { type: 'image/jpeg' })); urls.push(u); return h('img', { src: u, ...props }); };

let minuterie;
function dire(t, action) {
  clearTimeout(minuterie);
  $('message').replaceChildren(...[t, action && h('button', { onclick: () => { $('message').textContent = ''; action[1](); } }, action[0])].filter(Boolean));
  minuterie = setTimeout(() => { $('message').textContent = ''; }, action ? 12000 : 5000);
}
const tenter = f => async (...a) => {
  try { return await f(...a); }
  catch (e) { console.error(e); dire(e.name === 'QuotaExceededError' ? 'Il n’y a plus assez de place sur le téléphone.' : e.message || 'Une erreur est survenue.'); }
  finally { $('attente').hidden = true; }
};
const patienter = t => { $('attente').textContent = t; $('attente').hidden = false; return new Promise(r => setTimeout(r, 30)); };
function dialogue(titre, corps, boutons) {
  const d = $('dialogue');
  return new Promise(ok => {
    const finir = v => { d.close(); ok(v); };
    d.oncancel = e => { e.preventDefault(); finir(false); };
    d.replaceChildren(h('h2', {}, titre), h('div', { className: 'corps' }, corps), h('div', { className: 'pied' }, boutons.map(([t, v, classe = '']) => h('button', { className: classe, onclick: () => finir(v) }, t))));
    d.showModal();
  });
}
const confirmer = (titre, texte, action) => dialogue(titre, h('p', {}, texte), [['Annuler', false], [action, true, 'danger']]);

async function charger() {
  const [d, p] = await Promise.all([db.tout('documents'), db.tout('pages')]);
  d.sort((a, b) => b.cree.localeCompare(a.cree));
  docs = d.filter(x => !x.supprime && present(x)); corbeille = d.filter(x => x.supprime && present(x)); pages = new Map(p.map(x => [x.id, x]));
  await chargerLignes(d.filter(x => !x.supprime));
}

// ---------- Navigation : l'adresse suit l'écran, le bouton Retour d'Android fonctionne ----------
const aller = (r, remplacer) => { if (remplacer) { history.replaceState(null, '', '#' + r); afficher(); } else location.hash = r; };
// Revenir à une liste la retrouve au même endroit.
let route = null;
const positions = new Map();
history.scrollRestoration = 'manual';
const afficher = tenter(async () => {
  if (route !== null) positions.set(route, scrollY);
  const memeEcran = route === location.hash;
  route = location.hash;
  await charger();
  urls.forEach(URL.revokeObjectURL); urls = [];
  const [, ecran, cle] = location.hash.slice(1).split('/');
  if (ecran !== '' && ecran !== undefined) selection = null;
  const doc = (ecran === 'doc' || ecran === 'associer') && docs.find(d => d.id === cle), page = ecran === 'page' && pages.get(cle);
  const op = ecran === 'ligne' && ligne(decodeURIComponent(cle));
  $('infobulle').hidden = true;
  if (op) $('vue').replaceChildren(retour('/lignes', op.libelle), ...vues.detail(op));
  else if (ecran === 'associer' && doc) { const z = h('div', { className: 'zone' }); $('vue').replaceChildren(retour('/doc/' + doc.id, 'Choisir la ligne'), z); vues.associer(z, doc); }
  else if (ecran === 'lignes' || ecran === 'ligne') ecranCompte('/lignes', 'Lignes du compte', vues.lignes);
  else if (ecran === 'tableau') ecranCompte('/tableau', 'Tableau de bord', vues.tableau);
  else if (page) await ecranPage(page); else if (doc) ecranDocument(doc); else if (ecran === 'pc') ecranPC(); else if (ecran === 'corbeille') ecranCorbeille(); else ecranListe();
  scrollTo(0, memeEcran || ['', undefined, 'lignes', 'tableau'].includes(ecran) ? positions.get(route) || 0 : 0);
});
addEventListener('hashchange', () => { if (pret) afficher(); });
const retour = (vers, titre) => h('header', {}, h('button', { className: 'lien', onclick: () => aller(vers) }, '‹ Retour'), h('h1', {}, titre));

// ---------- Prise de photo ----------
let cible = null, pourLigne = null, pourExercice = null; // document à compléter, sinon nouveau document, avec sa ligne si elle est donnée et son exercice
const prendre = (doc, operation, exercice) => { cible = doc || null; pourLigne = operation || null; pourExercice = exercice || null; $('photo').click(); };
// Nouveau document : l'exercice est demandé d'abord. L'appui sur sa réponse ouvre directement l'appareil photo.
function nouveau(champ, titre) {
  const ouvrir = id => { cible = null; pourLigne = null; pourExercice = id; $(champ).click(); };
  if (exs.liste.length === 1) return ouvrir(exs.liste[0].id);
  const d = $('dialogue'), fermer = () => { d.close(); d.replaceChildren(); };
  d.oncancel = null;
  d.replaceChildren(h('h2', {}, titre), h('div', { className: 'corps exercices' }, exs.liste.map(e => h('button', { onclick: () => { ouvrir(e.id); fermer(); } }, e.nom))),
    h('div', { className: 'pied' }, h('button', { onclick: fermer }, 'Annuler')));
  d.showModal();
}
const ajouter = tenter(async fichiers => {
  if (!fichiers.length) return;
  let doc = cible, derniere;
  for (const [i, f] of fichiers.entries()) {
    await patienter(fichiers.length > 1 ? `Préparation ${i + 1} sur ${fichiers.length}…` : 'Préparation…');
    const c = await lirePhoto(f, 2600), original = await versJpeg(c, 0.9);
    const reglages = { coins: detecterCoins(pixels(reduire(c, 400))) || PLEIN, filtre: 'document', rotation: 0 };
    const p = await produire(original, reglages), pid = id();
    const cree = maintenant();
    doc = doc ? { ...await db.un('documents', doc.id), pages: [...doc.pages, pid], ...contenuNeuf() } : { id: id(), nom: '', nomA: cree, cree, supprime: false, supprimeA: cree, pages: [pid], ...contenuNeuf(), ...(pourLigne ? { operation: pourLigne, operationA: cree } : {}), ...(pourExercice ? { exercice: pourExercice, exerciceA: cree } : {}) };
    // Enregistré avant tout réglage : une photo prise n'est jamais perdue.
    await db.ecrire(s => {
      s.documents.put(doc);
      s.pages.put({ id: pid, document: doc.id, ...reglages, vignette: p.vignette, largeur: p.largeur, hauteur: p.hauteur });
      s.images.put({ id: pid, original, jpeg: p.jpeg });
    });
    derniere = pid;
  }
  navigator.storage?.persist?.();
  aller(fichiers.length === 1 ? `/page/${derniere}` : `/doc/${doc.id}`);
});
for (const n of ['photo', 'galerie']) $(n).onchange = e => { const l = [...e.target.files]; e.target.value = ''; ajouter(l); };

// ---------- Réglage d'une page ----------
async function ecranPage(page) {
  const { original } = await db.un('images', page.id);
  let coins = page.coins.map(c => [...c]), mode = page.filtre, rotation = page.rotation;
  const photo = image(original, { alt: 'Photo d’origine', draggable: false });
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), poly = document.createElementNS(NS, 'polygon');
  svg.setAttribute('viewBox', '0 0 100 100'); svg.setAttribute('preserveAspectRatio', 'none'); svg.append(poly);
  const noms = ['haut gauche', 'haut droit', 'bas droit', 'bas gauche'];
  const cadre = h('div', { className: 'cadre' }, photo, svg);
  const poignees = coins.map((_, i) => {
    const b = h('button', { className: 'poignee', 'aria-label': `Coin ${noms[i]} (flèches pour déplacer)` });
    const placer = (x, y) => {
      const essai = coins.map(c => [...c]); essai[i] = [Math.min(1, Math.max(0, x)), Math.min(1, Math.max(0, y))];
      if (convexe(essai)) { coins = essai; dessiner(); }
    };
    b.addEventListener('pointerdown', e => { e.preventDefault(); b.setPointerCapture(e.pointerId); });
    b.addEventListener('pointermove', e => { if (!b.hasPointerCapture(e.pointerId)) return; const r = cadre.getBoundingClientRect(); placer((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height); });
    b.addEventListener('keydown', e => { const k = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (k) { e.preventDefault(); placer(coins[i][0] + k[0] / 100, coins[i][1] + k[1] / 100); } });
    return b;
  });
  cadre.append(...poignees);
  function dessiner() {
    poly.setAttribute('points', coins.map(([x, y]) => `${x * 100},${y * 100}`).join(' '));
    poignees.forEach((b, i) => { b.style.left = coins[i][0] * 100 + '%'; b.style.top = coins[i][1] * 100 + '%'; });
  }
  dessiner();
  const modes = h('div', { className: 'choix', role: 'group', 'aria-label': 'Rendu' }, [['document', 'Document'], ['gris', 'Noir et blanc'], ['photo', 'Photo']].map(([v, t]) =>
    h('button', { 'aria-pressed': String(v === mode), onclick: e => { mode = v; for (const b of modes.children) b.setAttribute('aria-pressed', String(b === e.target)); } }, t)));
  const quart = h('button', { onclick: () => { rotation = (rotation + 1) % 4; quart.textContent = `Pivoter (${rotation * 90}°)`; } }, `Pivoter (${rotation * 90}°)`);
  $('vue').replaceChildren(
    h('header', {}, h('button', { className: 'lien', onclick: () => aller(`/doc/${page.document}`, true) }, '‹ Retour'), h('h1', {}, 'Recadrer')),
    h('p', { className: 'aide' }, 'Déplacez les coins si la feuille est mal détectée.'),
    cadre, modes,
    h('div', { className: 'ligne' }, quart, h('button', { onclick: () => { coins = PLEIN.map(c => [...c]); dessiner(); } }, 'Photo entière')),
    h('div', { className: 'barre' }, h('button', { className: 'principal', onclick: tenter(async () => {
      await patienter('Enregistrement…');
      const p = await produire(original, { coins, filtre: mode, rotation });
      await db.ecrire(s => {
        s.pages.put({ ...page, coins, filtre: mode, rotation, vignette: p.vignette, largeur: p.largeur, hauteur: p.hauteur });
        s.images.put({ id: page.id, original, jpeg: p.jpeg });
      });
      await db.modifier(page.document, d => ({ ...d, ...contenuNeuf() }));
      aller(`/doc/${page.document}`, true);
    }) }, 'Valider')));
}

// ---------- Partage ----------
const nomDe = d => d.nom || 'Justificatif du ' + jour(d.cree);
async function fichiersPour(liste, format) {
  const sortie = [];
  for (const d of liste) {
    if (!d.pages.length || format === 'pdf') { // déjà un fichier, ou pages réunies en PDF
      const octets = await contenuDe(d), type = d.type || 'application/octet-stream', ext = d.pages.length ? 'pdf' : extension(d);
      sortie.push(() => new File([octets], nomFichier(d) + '.' + ext, { type }));
      continue;
    }
    const p = await Promise.all(d.pages.map(async i => ({ ...pages.get(i), jpeg: (await db.un('images', i)).jpeg })));
    p.forEach((x, i) => sortie.push(() => new File([x.jpeg], `${nomFichier(d)}${p.length > 1 ? '_p' + (i + 1) : ''}.jpg`, { type: 'image/jpeg' })));
  }
  return sortie;
}
const LOT = 10; // au-delà, certains téléphones refusent le partage
// Les fichiers sont préparés à l'avance : le menu de partage doit s'ouvrir juste après l'appui.
function boutonPartage(liste, format, texte, principal) {
  const lots = [];
  if (format === 'pdf') for (let i = 0; i < liste.length; i += LOT) lots.push(liste.slice(i, i + LOT));
  else { let lot = [], n = 0; for (const d of liste) { const q = d.pages.length || 1; if (n && n + q > LOT) { lots.push(lot); lot = []; n = 0; } lot.push(d); n += q; } if (lot.length) lots.push(lot); }
  const lot = lots[0] || [];
  const b = h('button', { className: principal ? 'principal' : '', disabled: true }, lots.length > 1 ? `${texte} (${lot.length} sur ${liste.length})` : texte);
  let prets; // fonctions : le nom du fichier est celui saisi au moment de l'appui
  if (lot.length) fichiersPour(lot, format).then(f => { prets = f; b.disabled = false; }, e => { console.error(e); dire('Ces documents ne peuvent pas être préparés.'); });
  b.onclick = tenter(async () => {
    const fichiers = prets.map(f => f());
    if (navigator.canShare?.({ files: fichiers })) {
      try { await navigator.share({ files: fichiers }); }
      catch (e) { if (e.name === 'AbortError') return; throw new Error('Le partage a échoué. Essayez avec moins de documents.'); }
    } else {
      for (const f of fichiers) { const u = URL.createObjectURL(f); h('a', { href: u, download: f.name }).click(); setTimeout(() => URL.revokeObjectURL(u), 60000); }
      dire('Partage indisponible ici : fichiers téléchargés.');
    }
    const quand = new Date().toISOString();
    for (const d of lot) await db.modifier(d.id, a => ({ ...a, partage: quand }));
    if (selection) { lot.forEach(d => selection.delete(d.id)); if (!selection.size) selection = null; }
    await afficher();
  });
  return b;
}
const supprimer = async (liste, vers) => {
  if (!await confirmer(liste.length > 1 ? `Supprimer ${liste.length} documents ?` : 'Supprimer ce document ?', 'Vous pourrez le récupérer dans la corbeille pendant 30 jours. La suppression passera aussi sur le PC à la prochaine synchronisation.', 'Supprimer')) return;
  for (const d of liste) await db.modifier(d.id, a => ({ ...a, supprime: true, supprimeA: maintenant() }));
  selection = null;
  if (vers) aller(vers, true); else await afficher();
};

// ---------- Écran d'un document ----------
const taille = d => d.pages.length ? pluriel(d.pages.length, 'page') : extension(d).toUpperCase();
const miniature = (d, alt) => { const v = d.pages.length ? pages.get(d.pages[0]).vignette : d.vignette; return v ? image(v, { alt }) : h('span', { className: 'sans-image', role: 'img', 'aria-label': alt || 'Sans aperçu' }, extension(d).toUpperCase()); };
function ecranDocument(doc) {
  const nom = h('input', { type: 'text', value: doc.nom, placeholder: 'Ex. : pharmacie, repas, facture labo', maxLength: 60, onchange: tenter(async () => {
    doc.nom = nom.value.trim(); document.querySelector('h1').textContent = nomDe(doc); await db.modifier(doc.id, d => ({ ...d, nom: doc.nom, nomA: maintenant() }));
  }) });
  const deplacer = (i, s) => tenter(async () => { const p = [...doc.pages]; [p[i], p[i + s]] = [p[i + s], p[i]]; await db.modifier(doc.id, d => ({ ...d, pages: p, ...contenuNeuf() })); await afficher(); });
  $('vue').replaceChildren(...[retour('/', nomDe(doc)),
    h('p', { className: 'aide' }, `${jour(doc.cree)} · ${taille(doc)}${doc.partage ? ` · envoyé le ${jour(doc.partage)}` : ''}`),
    h('label', {}, 'Nom du document', nom),
    exerciceDuDocument(doc),
    avecLignes() ? ligneDuDocument(doc) : null,
    doc.pages.length ? null : h('div', { className: 'fichier' }, miniature(doc, `Aperçu de ${nomDe(doc)}`), h('p', { className: 'aide' }, 'Fichier venu du PC. Partagez-le pour l’ouvrir en entier.')),
    h('ol', { className: 'pages' }, doc.pages.map((p, i) => h('li', {},
      h('button', { className: 'vignette', 'aria-label': `Régler la page ${i + 1}`, onclick: () => aller(`/page/${p}`) }, image(pages.get(p).vignette, { alt: `Page ${i + 1}` })),
      h('div', { className: 'ligne' },
        i ? h('button', { 'aria-label': `Avancer la page ${i + 1}`, onclick: deplacer(i, -1) }, '←') : null,
        i < doc.pages.length - 1 ? h('button', { 'aria-label': `Reculer la page ${i + 1}`, onclick: deplacer(i, 1) }, '→') : null,
        doc.pages.length > 1 ? h('button', { className: 'danger', onclick: tenter(async () => {
          if (!await confirmer(`Supprimer la page ${i + 1} ?`, 'Cette action est définitive.', 'Supprimer')) return;
          await db.modifier(doc.id, d => ({ ...d, pages: d.pages.filter(x => x !== p), ...contenuNeuf() }), s => { s.pages.delete(p); s.images.delete(p); }); await afficher();
        }) }, 'Supprimer') : null)))),
    h('div', { className: 'ligne' }, doc.pages.length ? h('button', { onclick: () => prendre(doc) }, 'Ajouter une page') : null, h('button', { className: 'danger', onclick: tenter(() => supprimer([doc], '/')) }, 'Supprimer le document')),
    h('div', { className: 'barre' }, ...(doc.pages.length ? [boutonPartage([doc], 'jpg', 'En photos'), boutonPartage([doc], 'pdf', 'Partager en PDF', true)] : [boutonPartage([doc], 'pdf', 'Partager', true)]))].filter(Boolean));
}

function exerciceDuDocument(doc) {
  const sien = exs.deDoc(doc);
  const s = h('select', { className: sien ? '' : 'a-classer', onchange: tenter(async () => {
    const avait = ligne(doc.operation);
    await ranger(doc.id, s.value); await afficher();
    dire(`Rangé dans « ${exs.nom(exs.deDoc(docs.find(d => d.id === doc.id)))} ».${avait ? ' Le document n’est plus associé à son ancienne ligne.' : ''}`);
  }) }, sien ? null : h('option', { value: '' }, 'À choisir'), exs.liste.map(e => h('option', { value: e.id, selected: e.id === sien }, e.nom)));
  return h('label', {}, 'Exercice', s);
}
function ligneDuDocument(doc) {
  const o = ligne(doc.operation);
  return h('div', { className: 'associee' }, h('p', {}, h('small', {}, 'Ligne du compte'), h('span', {}, o ? texteLigne(o) : 'Aucune ligne associée')),
    h('div', { className: 'ligne' }, o ? h('button', { onclick: () => aller('/ligne/' + encodeURIComponent(o.id)) }, 'Voir la ligne') : null,
      h('button', { onclick: () => aller('/associer/' + doc.id) }, o ? 'Changer' : 'Choisir la ligne'),
      o ? h('button', { className: 'danger', onclick: tenter(async () => { await lier(doc.id, null); await afficher(); }) }, 'Dissocier') : null));
}

// ---------- Lignes du compte et tableau de bord ----------
const vues = ecrans({ aller, afficher, dire, tenter, dialogue, prendre, nomDe, miniature, present });
const onglets = actif => code || avecLignes() ? h('nav', { className: 'choix', 'aria-label': 'Écrans' }, [['/', 'Documents'], ['/lignes', 'Lignes'], ['/tableau', 'Tableau']].map(([r, t]) =>
  h('button', { 'aria-current': r === actif ? 'page' : 'false', onclick: () => { if (r !== actif) aller(r); } }, t))) : null;
function ecranCompte(chemin, titre, remplir) {
  const zone = h('div', { className: 'zone' });
  $('vue').replaceChildren(...[h('header', {}, h('h1', {}, titre)), onglets(chemin), ligneSynchro(), vues.choixExercice(), zone].filter(Boolean));
  remplir(zone);
}

// ---------- Liste ----------
const installee = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;
let invitation = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); invitation = e; if (pret && !location.hash.slice(2)) afficher(); });
function installer() {
  if (installee()) return null;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  return h('aside', { className: 'installer' }, h('strong', {}, 'Installez l’application avant de commencer'),
    h('p', {}, ios ? 'Dans Safari : bouton Partager, puis « Sur l’écran d’accueil ». Ouvrez-la ensuite depuis son icône : les documents scannés ici, dans Safari, n’y seront pas repris.'
      : 'Dans Chrome : menu ⋮, puis « Ajouter à l’écran d’accueil ».'),
    invitation ? h('button', { onclick: tenter(async () => { await invitation.prompt(); invitation = null; await afficher(); }) }, 'Installer') : null);
}
function ecranListe() {
  const dansEx = d => !filtreEx || (exs.deDoc(d) || '?') === filtreEx;
  if (filtreEx && filtreEx !== '?' && !exs.connu(filtreEx)) filtreEx = '';
  const menuEx = exs.liste.length > 1 ? h('select', { 'aria-label': 'Exercice affiché', onchange: e => { filtreEx = e.target.value; if (selection) selection = new Set(); ecranListe(); } },
    [['', 'Tous les exercices'], ...exs.liste.map(e => [e.id, e.nom]), ...(filtreEx === '?' || docs.some(d => !exs.deDoc(d)) ? [['?', 'À ranger']] : [])].map(([v, t]) => h('option', { value: v, selected: v === filtreEx }, t))) : null;
  const filtres = h('div', { className: 'choix', role: 'group', 'aria-label': 'Afficher' }, [['tous', 'Tous'], ['a', 'À envoyer'], ['p', 'Envoyés']].map(([v, t]) =>
    h('button', { 'aria-pressed': String(filtre === v), onclick: () => { filtre = v; ecranListe(); } }, `${t} (${docs.filter(d => dansEx(d) && (v === 'tous' || !!d.partage === (v === 'p'))).length})`)));
  const zone = h('div', {}), barre = h('div', { className: 'barre' });
  const visibles = () => docs.filter(d => dansEx(d) && (filtre === 'tous' || !!d.partage === (filtre === 'p')) && nomDe(d).toLowerCase().includes(recherche.toLowerCase()));
  function liste() {
    const v = visibles(), groupes = new Map();
    v.forEach(d => groupes.set(mois(d.cree), [...(groupes.get(mois(d.cree)) || []), d]));
    zone.replaceChildren(...[...groupes].map(([m, l]) => h('section', {}, h('h2', {}, m), h('ul', { className: 'documents' }, l.map(d => {
      const choisi = selection?.has(d.id);
      return h('li', {}, h('button', { className: 'document', ...(selection ? { 'aria-pressed': String(!!choisi) } : {}), onclick: () => {
        if (!selection) return aller(`/doc/${d.id}`);
        if (choisi) selection.delete(d.id); else selection.add(d.id);
        liste(); actions();
      } }, miniature(d, ''), h('span', { className: 'titre' }, h('strong', {}, nomDe(d)), h('small', {}, `${exs.nom(exs.deDoc(d))} · ${taille(d)} · ${d.partage ? 'envoyé' : 'à envoyer'}`)), selection ? h('i', { className: 'coche' }, choisi ? '✓' : '') : null));
    })))), ...(v.length ? [] : [h('p', { className: 'rien' }, docs.length ? 'Aucun document ici.' : 'Photographiez un ticket ou une facture : la feuille est recadrée, puis rangée ici.')]));
  }
  function actions() {
    if (!selection) return barre.replaceChildren(h('button', { onclick: () => nouveau('galerie', 'Importer pour quel exercice ?') }, 'Importer'), h('button', { className: 'principal', onclick: () => nouveau('photo', 'Scanner pour quel exercice ?') }, 'Scanner'));
    const l = docs.filter(d => selection.has(d.id));
    barre.replaceChildren(h('button', { className: 'danger', disabled: !l.length, onclick: tenter(() => supprimer(l)) }, 'Supprimer'), boutonPartage(l, 'jpg', 'Photos'), boutonPartage(l, 'pdf', 'PDF', true));
  }
  $('vue').replaceChildren(...[
    h('header', {}, h('h1', {}, selection ? 'Choisir des documents' : 'Mes justificatifs'), docs.length ? h('button', { className: 'lien', onclick: () => { selection = selection ? null : new Set(visibles().filter(d => !d.partage).map(d => d.id)); ecranListe(); } }, selection ? 'Terminer' : 'Sélectionner') : null),
    installer(), selection ? null : onglets('/'), selection ? null : ligneSynchro(), docs.length ? menuEx : null, docs.length ? filtres : null,
    docs.length > 5 ? h('input', { type: 'search', placeholder: 'Rechercher un nom', 'aria-label': 'Rechercher', value: recherche, oninput: e => { recherche = e.target.value; liste(); } }) : null,
    zone, !selection && corbeille.length ? h('button', { className: 'lien', onclick: () => aller('/corbeille') }, `Corbeille (${corbeille.length})`) : null, barre].filter(Boolean));
  liste(); actions();
}

// ---------- Liaison avec le PC ----------
let liaison = null, etat = null, occupe = false;
// Après un échange : ne pas effacer une saisie, un recadrage ou un partage en préparation.
const rafraichir = async () => {
  await charger();
  const e = location.hash.slice(1), libre = !selection && !$('dialogue').open && !document.activeElement?.matches?.('input, textarea, select');
  if (libre && (!e || /^\/($|corbeille|lignes|ligne\/|tableau)/.test(e))) await afficher();
};
function dit(e) { etat = e; occupe = ['recherche', 'transfert'].includes(e.phase); for (const p of document.querySelectorAll('.etat-pc')) p.textContent = phrase(e); for (const b of document.querySelectorAll('.b-synchro')) b.disabled = occupe; }
async function relier() {
  await liaison?.quitter(); liaison = null; etat = null;
  code = (await db.un('reglages', 'liaison'))?.code || null;
  if (code) liaison = await brancher(code, magasin(rafraichir), dit);
}
const lancer = tenter(async () => {
  if (!liaison) await relier();
  const veille = await navigator.wakeLock?.request('screen').catch(() => null); // l'écran reste allumé pendant l'envoi
  try { await liaison.synchroniser(); } finally { veille?.release(); }
});
const boutonSynchro = () => h('button', { className: 'b-synchro', disabled: occupe, onclick: lancer }, 'Synchroniser');
const texteEtat = () => h('p', { className: 'aide etat-pc', role: 'status' }, etat ? phrase(etat) : '');
function ligneSynchro() {
  if (!code) return h('button', { onclick: () => aller('/pc') }, 'Relier à mon PC');
  return h('div', { className: 'synchro' }, boutonSynchro(), texteEtat(), h('button', { className: 'lien', onclick: () => aller('/pc') }, 'Réglages'));
}
async function associer(c) {
  if (!c) throw new Error('Code non reconnu. Vérifiez les 26 caractères affichés sur le PC.');
  if (c !== code) await oublierLignes(db); // les lignes d'un autre PC ne doivent pas se mélanger
  await db.ecrire(s => s.reglages.put({ id: 'liaison', code: c }));
  await relier(); aller('/', true); lancer();
}
$('qr').onchange = tenter(async e => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  await patienter('Lecture du code…');
  if (!self.jsQR) await import('./vendor/jsQR.js');
  for (const max of [900, 1600, 500]) {
    const p = pixels(await lirePhoto(f, max)), r = self.jsQR(p.data, p.width, p.height), c = r && lireCode(r.data);
    if (c) return associer(c);
  }
  throw new Error('Code non trouvé sur la photo. Rapprochez-vous de l’écran du PC et recommencez.');
});
function ecranPC() {
  const champ = h('input', { type: 'text', autocomplete: 'off', autocapitalize: 'characters', spellcheck: false, placeholder: '26 caractères' });
  $('vue').replaceChildren(...(code ? [retour('/', 'Mon PC'), texteEtat(), boutonSynchro(),
    h('p', { className: 'aide' }, 'Ouvrez le logiciel sur le PC et restez sur le même Wi-Fi. Les documents passent directement d’un appareil à l’autre.'),
    h('button', { className: 'danger', onclick: tenter(async () => {
      if (!await confirmer('Ne plus relier ce téléphone ?', 'Les documents restent sur les deux appareils. Les lignes du compte sont retirées de ce téléphone, avec les modifications pas encore synchronisées.', 'Ne plus relier')) return;
      await oublierLignes(db); await db.ecrire(s => s.reglages.delete('liaison')); await relier(); aller('/', true);
    }) }, 'Ne plus relier')]
    : [retour('/', 'Relier à mon PC'),
      h('p', {}, 'Sur le PC, ouvrez le logiciel et cliquez sur « Téléphone ». Un code carré s’affiche.'),
      h('button', { className: 'principal', onclick: () => $('qr').click() }, 'Photographier le code'),
      h('label', {}, 'Ou recopiez le code écrit dessous', champ),
      h('button', { onclick: tenter(() => associer(lireCode(champ.value))) }, 'Relier')]));
}
function ecranCorbeille() {
  $('vue').replaceChildren(retour('/', 'Corbeille'), h('p', { className: 'aide' }, 'Les documents sont effacés 30 jours après leur suppression.'),
    h('ul', { className: 'documents' }, corbeille.map(d => h('li', { className: 'document' }, miniature(d, ''), h('span', { className: 'titre' }, h('strong', {}, nomDe(d)), h('small', {}, `supprimé le ${jour(d.supprimeA)}`)),
      h('button', { onclick: tenter(async () => { await db.modifier(d.id, a => ({ ...a, supprime: false, supprimeA: maintenant() })); await afficher(); }) }, 'Récupérer')))));
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(e => console.error(e));
try { await db.ouvrir(); await preparer(); pret = true; code = (await db.un('reglages', 'liaison'))?.code || null; await afficher(); }
catch (e) { console.error(e); $('vue').replaceChildren(h('p', { className: 'rien' }, 'Le stockage du téléphone est inaccessible. Quittez la navigation privée, puis rouvrez l’application.')); }
if (code) relier().catch(e => console.error(e)); // sans réseau, le reste de l'application fonctionne
