// Traitement des photos, entièrement sur le téléphone. Une image = { width, height, data } (RGBA).
// Coins : [haut-gauche, haut-droit, bas-droit, bas-gauche], en fractions de 0 à 1.
export const PLEIN = [[0, 0], [1, 0], [1, 1], [0, 1]];

function enGris({ width: W, height: H, data: d }) {
  const g = new Uint8Array(W * H);
  for (let i = 0; i < g.length; i++) g[i] = (d[4 * i] * 3 + d[4 * i + 1] * 6 + d[4 * i + 2]) / 10;
  return g;
}

// Cherche la plus grande zone claire (la feuille) sur une petite version de la photo. null si rien de net.
export function detecterCoins(image) {
  const { width: W, height: H } = image, g = enGris(image), N = W * H;
  const histo = new Float64Array(256);
  for (const v of g) histo[v]++;
  let total = 0; for (let i = 0; i < 256; i++) total += i * histo[i];
  let nb = 0, somme = 0, mieux = -1, seuil = 128;
  for (let i = 0; i < 256; i++) {
    nb += histo[i]; somme += i * histo[i];
    if (!nb || nb === N) continue;
    const ecart = nb * (N - nb) * (somme / nb - (total - somme) / (N - nb)) ** 2;
    if (ecart > mieux) { mieux = ecart; seuil = i; }
  }
  const vu = new Uint8Array(N), pile = new Int32Array(N);
  let meilleure = null;
  for (let depart = 0; depart < N; depart++) {
    if (vu[depart] || g[depart] <= seuil) continue;
    let n = 0, sommet = 0;
    const e = [[Infinity], [-Infinity], [-Infinity], [Infinity]]; // extrêmes de x+y et x-y
    pile[sommet++] = depart; vu[depart] = 1;
    while (sommet) {
      const p = pile[--sommet], x = p % W, y = (p - x) / W; n++;
      if (x + y < e[0][0]) e[0] = [x + y, x, y];
      if (x - y > e[1][0]) e[1] = [x - y, x, y];
      if (x + y > e[2][0]) e[2] = [x + y, x, y];
      if (x - y < e[3][0]) e[3] = [x - y, x, y];
      for (const q of [x > 0 ? p - 1 : -1, x < W - 1 ? p + 1 : -1, p - W, p + W]) if (q >= 0 && q < N && !vu[q] && g[q] > seuil) { vu[q] = 1; pile[sommet++] = q; }
    }
    if (!meilleure || n > meilleure.n) meilleure = { n, coins: e.map(([, x, y]) => [x / (W - 1), y / (H - 1)]) };
  }
  if (!meilleure) return null;
  const aire = aireDe(meilleure.coins);
  // Refus si la zone est petite, occupe déjà tout, ou ne ressemble pas à un quadrilatère plein.
  if (aire < 0.12 || aire > 0.97 || meilleure.n / N < aire * 0.7 || !convexe(meilleure.coins)) return null;
  return meilleure.coins;
}
const aireDe = c => Math.abs(c.reduce((s, [x, y], i) => { const [a, b] = c[(i + 1) % 4]; return s + x * b - a * y; }, 0)) / 2;
export function convexe(c) {
  return c.every(([x, y], i) => {
    const [a, b] = c[(i + 1) % 4], [u, v] = c[(i + 2) % 4];
    return (a - x) * (v - b) - (b - y) * (u - a) > 0.0005;
  });
}

// Remet la feuille à plat (perspective).
export function redresser(image, coins, max = 2200) {
  const { width: W, height: H, data: s } = image;
  const p = coins.map(([x, y]) => [x * (W - 1), y * (H - 1)]);
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  let w = Math.max(dist(p[0], p[1]), dist(p[3], p[2])) + 1, h = Math.max(dist(p[0], p[3]), dist(p[1], p[2])) + 1;
  const e = Math.min(1, max / Math.max(w, h)); w = Math.max(1, Math.round(w * e)); h = Math.max(1, Math.round(h * e));
  // Transformation du carré unité vers le quadrilatère.
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = p;
  const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
  const det = dx1 * dy2 - dx2 * dy1, G = (dx3 * dy2 - dx2 * dy3) / det, K = (dx1 * dy3 - dx3 * dy1) / det;
  const A = x1 - x0 + G * x1, B = x3 - x0 + K * x3, D = y1 - y0 + G * y1, E = y3 - y0 + K * y3;
  const out = new Uint8ClampedArray(w * h * 4);
  for (let j = 0, o = 0; j < h; j++) {
    const v = h > 1 ? j / (h - 1) : 0;
    for (let i = 0; i < w; i++, o += 4) {
      const u = w > 1 ? i / (w - 1) : 0, z = G * u + K * v + 1;
      const x = Math.min(W - 1, Math.max(0, (A * u + B * v + x0) / z)), y = Math.min(H - 1, Math.max(0, (D * u + E * v + y0) / z));
      const xi = Math.min(W - 2, x | 0), yi = Math.min(H - 2, y | 0), fx = x - xi, fy = y - yi, a = 4 * (yi * W + xi), b = a + 4 * W;
      for (let c = 0; c < 3; c++) out[o + c] = (s[a + c] * (1 - fx) + s[a + 4 + c] * fx) * (1 - fy) + (s[b + c] * (1 - fx) + s[b + 4 + c] * fx) * fy;
      out[o + 3] = 255;
    }
  }
  return { width: w, height: h, data: out };
}

// « document » : blanchit le papier et garde les couleurs. « gris » : même chose en noir et blanc. « photo » : intact.
export function filtrer(image, mode) {
  if (mode === 'photo') return image;
  const { width: W, height: H, data: d } = image, g = enGris(image), L = W + 1, r = Math.max(8, Math.round(Math.max(W, H) / 40));
  const somme = new Uint32Array(L * (H + 1));
  for (let y = 0; y < H; y++) { let s = 0; for (let x = 0; x < W; x++) { s += g[y * W + x]; somme[(y + 1) * L + x + 1] = somme[y * L + x + 1] + s; } }
  const out = new Uint8ClampedArray(d.length);
  for (let y = 0; y < H; y++) {
    const c = Math.max(0, y - r), e = Math.min(H, y + r + 1);
    for (let x = 0; x < W; x++) {
      const a = Math.max(0, x - r), b = Math.min(W, x + r + 1), i = 4 * (y * W + x);
      const fond = Math.max(24, (somme[e * L + b] - somme[c * L + b] - somme[e * L + a] + somme[c * L + a]) / ((b - a) * (e - c)));
      const t = v => (v / fond - 0.4) / 0.52 * 255;
      if (mode === 'gris') out[i] = out[i + 1] = out[i + 2] = t(g[y * W + x]);
      else { out[i] = t(d[i]); out[i + 1] = t(d[i + 1]); out[i + 2] = t(d[i + 2]); }
      out[i + 3] = 255;
    }
  }
  return { width: W, height: H, data: out };
}

// ---------- Partie navigateur ----------
export function toile(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
export async function lirePhoto(blob, max) {
  let b;
  try { b = await createImageBitmap(blob); } catch { throw new Error('Cette image ne peut pas être lue.'); }
  const e = Math.min(1, max / Math.max(b.width, b.height)), c = toile(Math.max(2, Math.round(b.width * e)), Math.max(2, Math.round(b.height * e)));
  c.getContext('2d', { willReadFrequently: true }).drawImage(b, 0, 0, c.width, c.height);
  b.close();
  return c;
}
export const pixels = c => c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height);
export function versJpeg(c, q = 0.85) {
  return new Promise((ok, ko) => c.toBlob(async b => b ? ok(await b.arrayBuffer()) : ko(new Error("L'image n'a pas pu être enregistrée.")), 'image/jpeg', q));
}
export function reduire(c, max) {
  const e = Math.min(1, max / Math.max(c.width, c.height)), r = toile(Math.max(1, Math.round(c.width * e)), Math.max(1, Math.round(c.height * e)));
  r.getContext('2d', { willReadFrequently: true }).drawImage(c, 0, 0, r.width, r.height);
  return r;
}
// Original + réglages -> page finale { jpeg, vignette, largeur, hauteur }
export async function produire(original, { coins, filtre, rotation }) {
  const source = await lirePhoto(new Blob([original], { type: 'image/jpeg' }), 2600);
  const f = filtrer(redresser(pixels(source), coins), filtre);
  const plat = toile(f.width, f.height);
  plat.getContext('2d').putImageData(new ImageData(f.data, f.width, f.height), 0, 0);
  const tourne = rotation % 2 ? toile(f.height, f.width) : toile(f.width, f.height), g = tourne.getContext('2d');
  g.translate(tourne.width / 2, tourne.height / 2); g.rotate(rotation * Math.PI / 2); g.drawImage(plat, -f.width / 2, -f.height / 2);
  return { jpeg: await versJpeg(tourne), vignette: await versJpeg(reduire(tourne, 360), 0.75), largeur: tourne.width, hauteur: tourne.height };
}
