/**
 * Genera el icono del panel (sin librerías: PNG con zlib + ICO con PNGs dentro).
 *   node scripts/make-icon.cjs
 * Salidas: assets/panel.ico (acceso directo), public/icon-192.png, public/icon-512.png, app/icon.png (favicon)
 */
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

const root = path.join(__dirname, "..");
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const clamp = (v) => Math.max(0, Math.min(1, v));

const BG_A = hex("#141c33"), BG_B = hex("#05070f");
const CYAN = hex("#22d3ee"), VIOLET = hex("#a78bfa");
const GLOW_V = hex("#7c3aed"), GLOW_C = hex("#0891b2");

/** Color (r,g,b,a 0..1) de un punto (x,y en 0..1) del icono. */
function shade(x, y) {
  // Cuadrado redondeado
  const r = 0.22, m = 0.04;
  const qx = Math.max(Math.abs(x - 0.5) - (0.5 - m - r), 0);
  const qy = Math.max(Math.abs(y - 0.5) - (0.5 - m - r), 0);
  if (Math.hypot(qx, qy) > r) return null;

  let c = mix(BG_A, BG_B, clamp((x + y) / 2));
  // Destellos difuminados (como el fondo del panel)
  const gv = Math.exp(-((x - 0.15) ** 2 + (y - 0.1) ** 2) / 0.08) * 0.55;
  const gc = Math.exp(-((x - 0.9) ** 2 + (y - 0.95) ** 2) / 0.1) * 0.45;
  c = mix(c, GLOW_V, gv);
  c = mix(c, GLOW_C, gc);

  // Borde de cristal
  const edge = Math.hypot(qx, qy);
  if (edge > r - 0.012) c = mix(c, [255, 255, 255], 0.18);

  // Anillo de progreso (75 %, empieza arriba, sentido horario)
  const dx = x - 0.5, dy = y - 0.5;
  const dist = Math.hypot(dx, dy);
  const R = 0.27, W = 0.06;
  if (Math.abs(dist - R) < W / 2) {
    let ang = Math.atan2(dx, -dy); // 0 arriba, horario
    if (ang < 0) ang += Math.PI * 2;
    const t = ang / (Math.PI * 2);
    if (t <= 0.75) c = mix(CYAN, VIOLET, t / 0.75);
    else c = mix(c, [255, 255, 255], 0.12);
  }
  // Cabeza redondeada del arco (al final del 75 %)
  const endA = 0.75 * Math.PI * 2;
  const ex = 0.5 + R * Math.sin(endA), ey = 0.5 - R * Math.cos(endA);
  if (Math.hypot(x - ex, y - ey) < W / 2) c = VIOLET;
  const sx = 0.5, sy = 0.5 - R;
  if (Math.hypot(x - sx, y - sy) < W / 2) c = CYAN;

  // Punto central (brillo)
  if (dist < 0.07) c = mix(c, [226, 232, 240], clamp(1 - dist / 0.07) * 0.9);
  return [...c, 1];
}

function render(size) {
  const SS = 4; // supermuestreo para bordes suaves
  const px = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const c = shade((x + (sx + 0.5) / SS) / size, (y + (sy + 0.5) / SS) / size);
          if (c) { r += c[0]; g += c[1]; b += c[2]; a += 1; }
        }
      }
      const i = (y * size + x) * 4;
      const n = SS * SS;
      px[i] = a ? r / a : 0; px[i + 1] = a ? g / a : 0; px[i + 2] = a ? b / a : 0; px[i + 3] = (a / n) * 255;
    }
  }
  return px;
}

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size) {
  const px = render(size);
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) px.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}
function ico(sizes) {
  const imgs = sizes.map(png);
  const head = Buffer.alloc(6); head.writeUInt16LE(1, 2); head.writeUInt16LE(imgs.length, 4);
  let offset = 6 + 16 * imgs.length;
  const dir = imgs.map((img, i) => {
    const e = Buffer.alloc(16); const s = sizes[i];
    e[0] = s >= 256 ? 0 : s; e[1] = s >= 256 ? 0 : s; e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6);
    e.writeUInt32LE(img.length, 8); e.writeUInt32LE(offset, 12); offset += img.length;
    return e;
  });
  return Buffer.concat([head, ...dir, ...imgs]);
}

fs.mkdirSync(path.join(root, "assets"), { recursive: true });
fs.mkdirSync(path.join(root, "public"), { recursive: true });
fs.writeFileSync(path.join(root, "assets", "panel.ico"), ico([256, 64, 48, 32, 16]));
fs.writeFileSync(path.join(root, "public", "icon-512.png"), png(512));
fs.writeFileSync(path.join(root, "public", "icon-192.png"), png(192));
fs.writeFileSync(path.join(root, "app", "icon.png"), png(64));
console.log("✔ Iconos generados: assets/panel.ico, public/icon-512.png, public/icon-192.png, app/icon.png");
