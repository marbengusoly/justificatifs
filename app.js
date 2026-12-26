import * as db from './db.js';
import { PLEIN, detecterCoins, convexe, lirePhoto, pixels, reduire, versJpeg, produire } from './image.js';
import { creerPDF } from './pdf.js';

const $ = id => document.getElementById(id);
function h(balise, props = {}, ...enfants) {
  const e = document.createElement(balise);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k in e) e[k] = v; else e.setAttribute(k, v);
  }
  e.append(...enfants.flat(Infinity).filter(n => n !== null && n !== undefined && n !== false));
  return e;
}
const pluriel = (n, s) => `${n} ${s}${n > 1 ? 's' : ''}`;
const id = () => crypto.randomUUID();
const jour = d => new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
const mois = d => { const s = new Date(d).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }); return s[0].toUpperCase() + s.slice(1); };

let pret = false; // vrai une fois le stockage ouvert
let docs = [], pages = new Map(), filtre = 'tous', recherche = '', selection = null, urls = [];
const image = (octets, props) => { const u = URL.createObjectURL(new Blob([octets], { type: 'image/jpeg' })); urls.push(u); return h('img', { src: u, ...props }); };

let minuterie;
function dire(t) { clearTimeout(minuterie); $('message').textContent = t; minuterie = setTimeout(() => { $('message').textContent = ''; }, 5000); }
const tenter = f => async (...a) => {
  try { return await f(...a); }
  catch (e) { console.error(e); dire(e.name === 'QuotaExceededError' ? 'Il n’y a plus assez de place sur le téléphone.' : e.message || 'Une erreur est survenue.'); }
  finally { $('attente').hidden = true; }
};
const patienter = t => { $('attente').textContent = t; $('attente').hidden = false; return new Promise(r => setTimeout(r, 30)); };
function confirmer(titre, texte, action) {
  const d = $('dialogue');
  return new Promise(ok => {
    const finir = v => { d.close(); ok(v); };
    d.oncancel = e => { e.preventDefault(); finir(false); };
    d.replaceChildren(h('h2', {}, titre), h('p', {}, texte), h('div', { className: 'pied' }, h('button', { onclick: () => finir(false) }, 'Annuler'), h('button', { className: 'danger', onclick: () => finir(true) }, action)));
    d.showModal();
  });
}

async function charger() {
  const [d, p] = await Promise.all([db.tout('documents'), db.tout('pages')]);
  docs = d.sort((a, b) => b.cree.localeCompare(a.cree)); pages = new Map(p.map(x => [x.id, x]));
}

// ---------- Navigation : l'adresse suit l'écran, le bouton Retour d'Android fonctionne ----------
const aller = (r, remplacer) => { if (remplacer) { history.replaceState(null, '', '#' + r); afficher(); } else location.hash = r; };
const afficher = tenter(async () => {
  await charger();
  urls.forEach(URL.revokeObjectURL); urls = [];
  const [, ecran, cle] = location.hash.slice(1).split('/');
  if (ecran !== '' && ecran !== undefined) selection = null;
  const doc = ecran === 'doc' && docs.find(d => d.id === cle), page = ecran === 'page' && pages.get(cle);
  if (page) await ecranPage(page); else if (doc) ecranDocument(doc); else ecranListe();
  scrollTo(0, 0);
});
addEventListener('hashchange', () => { if (pret) afficher(); });
const retour = (vers, titre) => h('header', {}, h('button', { className: 'lien', onclick: () => aller(vers) }, '‹ Retour'), h('h1', {}, titre));

// ---------- Prise de photo ----------
let cible = null; // document à compléter, sinon nouveau document
const prendre = doc => { cible = doc || null; $('photo').click(); };
const importer = doc => { cible = doc || null; $('galerie').click(); };
const ajouter = tenter(async fichiers => {
  if (!fichiers.length) return;
  let doc = cible, derniere;
  for (const [i, f] of fichiers.entries()) {
    await patienter(fichiers.length > 1 ? `Préparation ${i + 1} sur ${fichiers.length}…` : 'Préparation…');
    const c = await lirePhoto(f, 2600), original = await versJpeg(c, 0.9);
    const reglages = { coins: detecterCoins(pixels(reduire(c, 400))) || PLEIN, filtre: 'document', rotation: 0 };
    const p = await produire(original, reglages), pid = id();
    doc = doc ? { ...doc, pages: [...doc.pages, pid], partage: null } : { id: id(), nom: '', cree: new Date().toISOString(), pages: [pid], partage: null };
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
      const doc = docs.find(d => d.id === page.document);
      await db.ecrire(s => {
        s.pages.put({ ...page, coins, filtre: mode, rotation, vignette: p.vignette, largeur: p.largeur, hauteur: p.hauteur });
        s.images.put({ id: page.id, original, jpeg: p.jpeg });
        if (doc?.partage) s.documents.put({ ...doc, partage: null });
      });
      aller(`/doc/${page.document}`, true);
    }) }, 'Valider')));
}

// ---------- Partage ----------
const nomDe = d => d.nom || 'Justificatif du ' + jour(d.cree);
const nomFichier = d => {
  const t = new Date(d.cree), n = x => String(x).padStart(2, '0');
  const nom = d.nom.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'justificatif';
  return `${t.getFullYear()}-${n(t.getMonth() + 1)}-${n(t.getDate())}_${n(t.getHours())}h${n(t.getMinutes())}_${nom}_${d.id.slice(0, 4)}`;
};
async function fichiersPour(liste, format) {
  const sortie = [];
  for (const d of liste) {
    const p = await Promise.all(d.pages.map(async i => ({ ...pages.get(i), jpeg: (await db.un('images', i)).jpeg })));
    if (format === 'pdf') { const pdf = creerPDF(p); sortie.push(() => new File([pdf], nomFichier(d) + '.pdf', { type: 'application/pdf' })); }
    else p.forEach((x, i) => sortie.push(() => new File([x.jpeg], `${nomFichier(d)}${p.length > 1 ? '_p' + (i + 1) : ''}.jpg`, { type: 'image/jpeg' })));
  }
  return sortie;
}
const LOT = 10; // au-delà, certains téléphones refusent le partage
// Les fichiers sont préparés à l'avance : le menu de partage doit s'ouvrir juste après l'appui.
function boutonPartage(liste, format, texte, principal) {
  const lots = [];
  if (format === 'pdf') for (let i = 0; i < liste.length; i += LOT) lots.push(liste.slice(i, i + LOT));
  else { let lot = [], n = 0; for (const d of liste) { if (n && n + d.pages.length > LOT) { lots.push(lot); lot = []; n = 0; } lot.push(d); n += d.pages.length; } if (lot.length) lots.push(lot); }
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
    await db.ecrire(s => lot.forEach(d => s.documents.put({ ...d, partage: quand })));
    if (selection) { lot.forEach(d => selection.delete(d.id)); if (!selection.size) selection = null; }
    await afficher();
  });
  return b;
}
const supprimer = async (liste, vers) => {
  if (!await confirmer(liste.length > 1 ? `Supprimer ${liste.length} documents ?` : 'Supprimer ce document ?', 'Les images seront effacées de l’application. Cette action est définitive.', 'Supprimer')) return;
  await db.ecrire(s => liste.forEach(d => { s.documents.delete(d.id); d.pages.forEach(p => { s.pages.delete(p); s.images.delete(p); }); }));
  selection = null;
  if (vers) aller(vers, true); else await afficher();
};

// ---------- Écran d'un document ----------
function ecranDocument(doc) {
  const nom = h('input', { type: 'text', value: doc.nom, placeholder: 'Ex. : pharmacie, repas, facture labo', maxLength: 60, onchange: tenter(async () => {
    doc.nom = nom.value.trim(); document.querySelector('h1').textContent = nomDe(doc); await db.ecrire(s => s.documents.put(doc));
  }) });
  const deplacer = (i, s) => tenter(async () => { const p = [...doc.pages]; [p[i], p[i + s]] = [p[i + s], p[i]]; await db.ecrire(m => m.documents.put({ ...doc, pages: p })); await afficher(); });
  $('vue').replaceChildren(retour('/', nomDe(doc)),
    h('p', { className: 'aide' }, `${jour(doc.cree)} · ${pluriel(doc.pages.length, 'page')}${doc.partage ? ` · partagé le ${jour(doc.partage)}` : ''}`),
    h('label', {}, 'Nom du document', nom),
    h('ol', { className: 'pages' }, doc.pages.map((p, i) => h('li', {},
      h('button', { className: 'vignette', 'aria-label': `Régler la page ${i + 1}`, onclick: () => aller(`/page/${p}`) }, image(pages.get(p).vignette, { alt: `Page ${i + 1}` })),
      h('div', { className: 'ligne' },
        i ? h('button', { 'aria-label': `Avancer la page ${i + 1}`, onclick: deplacer(i, -1) }, '←') : null,
        i < doc.pages.length - 1 ? h('button', { 'aria-label': `Reculer la page ${i + 1}`, onclick: deplacer(i, 1) }, '→') : null,
        doc.pages.length > 1 ? h('button', { className: 'danger', onclick: tenter(async () => {
          if (!await confirmer(`Supprimer la page ${i + 1} ?`, 'Cette action est définitive.', 'Supprimer')) return;
          await db.ecrire(s => { s.documents.put({ ...doc, pages: doc.pages.filter(x => x !== p) }); s.pages.delete(p); s.images.delete(p); }); await afficher();
        }) }, 'Supprimer') : null)))),
    h('div', { className: 'ligne' }, h('button', { onclick: () => prendre(doc) }, 'Ajouter une page'), h('button', { className: 'danger', onclick: tenter(() => supprimer([doc], '/')) }, 'Supprimer le document')),
    h('div', { className: 'barre' }, boutonPartage([doc], 'jpg', 'En photos'), boutonPartage([doc], 'pdf', 'Partager en PDF', true)));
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
  const filtres = h('div', { className: 'choix', role: 'group', 'aria-label': 'Afficher' }, [['tous', 'Tous'], ['a', 'À partager'], ['p', 'Partagés']].map(([v, t]) =>
    h('button', { 'aria-pressed': String(filtre === v), onclick: () => { filtre = v; ecranListe(); } }, `${t} (${docs.filter(d => v === 'tous' || !!d.partage === (v === 'p')).length})`)));
  const zone = h('div', {}), barre = h('div', { className: 'barre' });
  const visibles = () => docs.filter(d => (filtre === 'tous' || !!d.partage === (filtre === 'p')) && nomDe(d).toLowerCase().includes(recherche.toLowerCase()));
  function liste() {
    const v = visibles(), groupes = new Map();
    v.forEach(d => groupes.set(mois(d.cree), [...(groupes.get(mois(d.cree)) || []), d]));
    zone.replaceChildren(...[...groupes].map(([m, l]) => h('section', {}, h('h2', {}, m), h('ul', { className: 'documents' }, l.map(d => {
      const choisi = selection?.has(d.id);
      return h('li', {}, h('button', { className: 'document', ...(selection ? { 'aria-pressed': String(!!choisi) } : {}), onclick: () => {
        if (!selection) return aller(`/doc/${d.id}`);
        if (choisi) selection.delete(d.id); else selection.add(d.id);
        liste(); actions();
      } }, image(pages.get(d.pages[0]).vignette, { alt: '' }), h('span', {}, h('strong', {}, nomDe(d)), h('small', {}, `${pluriel(d.pages.length, 'page')} · ${d.partage ? 'partagé' : 'à partager'}`)), selection ? h('i', { className: 'coche' }, choisi ? '✓' : '') : null));
    })))), ...(v.length ? [] : [h('p', { className: 'rien' }, docs.length ? 'Aucun document ici.' : 'Photographiez un ticket ou une facture : la feuille est recadrée, puis rangée ici.')]));
  }
  function actions() {
    if (!selection) return barre.replaceChildren(h('button', { onclick: () => importer() }, 'Importer'), h('button', { className: 'principal', onclick: () => prendre() }, 'Scanner'));
    const l = docs.filter(d => selection.has(d.id));
    barre.replaceChildren(h('button', { className: 'danger', disabled: !l.length, onclick: tenter(() => supprimer(l)) }, 'Supprimer'), boutonPartage(l, 'jpg', 'Photos'), boutonPartage(l, 'pdf', 'PDF', true));
  }
  $('vue').replaceChildren(...[
    h('header', {}, h('h1', {}, selection ? 'Choisir des documents' : 'Mes justificatifs'), docs.length ? h('button', { className: 'lien', onclick: () => { selection = selection ? null : new Set(visibles().filter(d => !d.partage).map(d => d.id)); ecranListe(); } }, selection ? 'Terminer' : 'Sélectionner') : null),
    installer(), docs.length ? filtres : null,
    docs.length > 5 ? h('input', { type: 'search', placeholder: 'Rechercher un nom', 'aria-label': 'Rechercher', value: recherche, oninput: e => { recherche = e.target.value; liste(); } }) : null,
    zone, barre].filter(Boolean));
  liste(); actions();
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(e => console.error(e));
try { await db.ouvrir(); pret = true; await afficher(); }
catch (e) { console.error(e); $('vue').replaceChildren(h('p', { className: 'rien' }, 'Le stockage du téléphone est inaccessible. Quittez la navigation privée, puis rouvrez l’application.')); }
