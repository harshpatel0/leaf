/**
 * Generated wallpapers: a seed and a style in, a small list of vector shapes out (drawn by WallpaperArt, saved as a PNG).
 * Same seed + style + tone always gives the same picture, so a seed can be typed, shared and shuffled.
 */
export type GeneratorId = 'mesh' | 'waves' | 'facets' | 'topo';
export type Tone = 'dark' | 'light';

export const GENERATORS: { id: GeneratorId; label: string; hint: string }[] = [
  { id: 'mesh', label: 'Aurora', hint: 'Soft blurred colour blobs' },
  { id: 'waves', label: 'Waves', hint: 'Layered rolling dunes' },
  { id: 'facets', label: 'Facets', hint: 'Low-poly triangles' },
  { id: 'topo', label: 'Topographic', hint: 'Contour lines of invented land' },
];

/** The drawing space (phone-shaped); the PNG is this scaled up. */
export const W = 360;
export const H = 780;

/** A colour fading to clear from the middle of whatever it fills. */
export interface Grad {
  id: string;
  color: string;
}

export type Shape =
  | { k: 'path'; d: string; fill?: string; stroke?: string; sw?: number; op?: number }
  | { k: 'circle'; cx: number; cy: number; r: number; fill: string; op?: number };

export interface Wallpaper {
  bg: string;
  grads: Grad[];
  shapes: Shape[];
}

// --- seeded randomness ---------------------------------------------------------------------------------------------

function hashSeed(text: string): number {
  // xmur3-style string hash.
  let h = 1779033703 ^ text.length;
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
}

/** mulberry32: a tiny seeded generator returning [0, 1). */
function rngFor(seed: string): () => number {
  let a = hashSeed(seed.trim().toLowerCase() || 'leaf');
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Rng = () => number;
const between = (r: Rng, a: number, b: number) => a + r() * (b - a);
const pick = <T,>(r: Rng, items: T[]): T => items[Math.floor(r() * items.length)];

/** A short random seed for the Shuffle button. */
export function randomSeed(): string {
  const letters = 'abcdefghjkmnpqrstuvwxyz';
  const digits = '23456789';
  let out = '';
  for (let i = 0; i < 4; i++) out += letters[Math.floor(Math.random() * letters.length)];
  for (let i = 0; i < 2; i++) out += digits[Math.floor(Math.random() * digits.length)];
  return out;
}

// --- colour --------------------------------------------------------------------------------------------------------

type Hsl = [number, number, number];
const css = ([h, s, l]: Hsl) => `hsl(${Math.round(((h % 360) + 360) % 360)}, ${Math.round(s)}%, ${Math.round(l)}%)`;
const mix = (a: Hsl, b: Hsl, t: number): Hsl => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

const SCHEMES = [
  [0, 28, 56, 84], // analogous
  [0, 150, 210, 30], // split complement
  [0, 120, 240, 60], // triadic
  [0, 180, 20, 200], // complement
];

/** A harmonious set of colours from one random hue, with a background that fits the tone. */
function palette(r: Rng, tone: Tone) {
  const base = r() * 360;
  const offsets = pick(r, SCHEMES);
  const colors: Hsl[] = offsets.map((o) =>
    tone === 'dark' ? [base + o, between(r, 50, 85), between(r, 38, 62)] : [base + o, between(r, 55, 90), between(r, 62, 82)],
  );
  const bg: Hsl = tone === 'dark' ? [base + 10, between(r, 30, 55), between(r, 7, 13)] : [base + 10, between(r, 25, 60), between(r, 92, 96)];
  return { colors, bg };
}

// --- generators ----------------------------------------------------------------------------------------------------

function aurora(r: Rng, tone: Tone): Wallpaper {
  const { colors, bg } = palette(r, tone);
  const grads: Grad[] = [];
  const shapes: Shape[] = [];
  const blobs = 7 + Math.floor(r() * 3);
  for (let i = 0; i < blobs; i++) {
    const id = `m${i}`;
    const radius = between(r, 150, 330);
    grads.push({ id, color: css(colors[i % colors.length]) });
    shapes.push({ k: 'circle', cx: between(r, -40, W + 40), cy: between(r, -60, H + 60), r: radius, fill: `url(#${id})`, op: between(r, 0.55, 0.95) });
  }
  return { bg: css(bg), grads, shapes };
}

function waves(r: Rng, tone: Tone): Wallpaper {
  const { colors, bg } = palette(r, tone);
  const layers = 6 + Math.floor(r() * 3);
  const shapes: Shape[] = [];
  const top = colors[0];
  const bottom = colors[1];
  for (let i = 0; i < layers; i++) {
    const t = i / (layers - 1);
    const base = H * (0.22 + 0.72 * t);
    const a1 = between(r, 14, 46);
    const a2 = between(r, 6, 20);
    const f1 = between(r, 0.006, 0.018);
    const f2 = between(r, 0.02, 0.045);
    const p1 = r() * Math.PI * 2;
    const p2 = r() * Math.PI * 2;
    let d = '';
    for (let x = -6; x <= W + 6; x += 6) {
      const y = base + a1 * Math.sin(x * f1 + p1) + a2 * Math.sin(x * f2 + p2);
      d += `${d ? 'L' : 'M'}${x} ${y.toFixed(1)}`;
    }
    d += `L${W + 6} ${H + 6}L-6 ${H + 6}Z`;
    // Darker towards the viewer in dark tone, lighter in light tone.
    const c = mix(top, bottom, t);
    const shade: Hsl = tone === 'dark' ? [c[0], c[1], c[2] * (0.55 + 0.45 * (1 - t))] : [c[0], c[1], Math.min(92, c[2] + 10 * (1 - t))];
    shapes.push({ k: 'path', d, fill: css(shade), op: 0.9 });
  }
  return { bg: css(bg), grads: [], shapes };
}

function facets(r: Rng, tone: Tone): Wallpaper {
  const { colors, bg } = palette(r, tone);
  const cols = 7;
  const rows = 15;
  const cw = W / cols;
  const ch = H / rows;
  const pts: [number, number][][] = [];
  for (let j = 0; j <= rows; j++) {
    const row: [number, number][] = [];
    for (let i = 0; i <= cols; i++) {
      const jx = i === 0 || i === cols ? 0 : between(r, -0.35, 0.35) * cw;
      const jy = j === 0 || j === rows ? 0 : between(r, -0.35, 0.35) * ch;
      row.push([i * cw + jx, j * ch + jy]);
    }
    pts.push(row);
  }
  const a = colors[0];
  const b = colors[1];
  const angle = r() * Math.PI;
  const shapes: Shape[] = [];
  const tri = (p: [number, number], q: [number, number], s: [number, number]) => {
    const cx = (p[0] + q[0] + s[0]) / 3;
    const cy = (p[1] + q[1] + s[1]) / 3;
    const t = Math.max(0, Math.min(1, 0.5 + ((cx / W - 0.5) * Math.cos(angle) + (cy / H - 0.5) * Math.sin(angle)) * 0.9));
    const c = mix(a, b, t);
    const fill = css([c[0], c[1], Math.max(4, Math.min(96, c[2] + between(r, -9, 9)))]);
    shapes.push({ k: 'path', d: `M${p[0].toFixed(1)} ${p[1].toFixed(1)}L${q[0].toFixed(1)} ${q[1].toFixed(1)}L${s[0].toFixed(1)} ${s[1].toFixed(1)}Z`, fill, stroke: fill, sw: 0.6 });
  };
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const p = pts[j][i];
      const q = pts[j][i + 1];
      const s = pts[j + 1][i];
      const u = pts[j + 1][i + 1];
      if (r() < 0.5) {
        tri(p, q, s);
        tri(q, u, s);
      } else {
        tri(p, q, u);
        tri(p, u, s);
      }
    }
  }
  return { bg: css(bg), grads: [], shapes };
}

/** Value noise on a seeded lattice, summed over octaves, normalised to 0-1 over the sampled grid. */
function terrain(r: Rng, nx: number, ny: number): number[] {
  const octaves = 5;
  const lattices = Array.from({ length: octaves }, (_, o) => {
    const freq = 2.2 * 2 ** o;
    const w = Math.ceil(freq) + 2;
    const h = Math.ceil(freq * (H / W)) + 2;
    return { freq, w, vals: Array.from({ length: w * h }, () => r()) };
  });
  const smooth = (t: number) => t * t * (3 - 2 * t);
  const field: number[] = [];
  let lo = Infinity;
  let hi = -Infinity;
  for (let j = 0; j <= ny; j++) {
    for (let i = 0; i <= nx; i++) {
      let v = 0;
      let amp = 1;
      for (let o = 0; o < octaves; o++) {
        const { freq, w, vals } = lattices[o];
        const x = (i / nx) * freq;
        const y = (j / ny) * freq * (H / W);
        const x0 = Math.floor(x);
        const y0 = Math.floor(y);
        const tx = smooth(x - x0);
        const ty = smooth(y - y0);
        const at = (a: number, b: number) => vals[b * w + a];
        const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * tx;
        const bot = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * tx;
        v += (top + (bot - top) * ty) * amp;
        amp *= 0.5;
      }
      field.push(v);
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
  }
  return field.map((v) => (v - lo) / (hi - lo || 1));
}

/** Contour lines (marching squares) of an invented landscape, coloured low to high. */
function topo(r: Rng, tone: Tone): Wallpaper {
  const nx = 70;
  const ny = Math.round(nx * (H / W));
  const cw = W / nx;
  const ch = H / ny;
  const field = terrain(r, nx, ny);
  const at = (i: number, j: number) => field[j * (nx + 1) + i];

  const base = r() * 360;
  const spread = between(r, 40, 110) * (r() < 0.5 ? 1 : -1);
  const bg: Hsl = tone === 'dark' ? [base, between(r, 25, 50), between(r, 8, 13)] : [base + 20, between(r, 20, 45), between(r, 90, 95)];
  const low: Hsl = tone === 'dark' ? [base, 55, 38] : [base, 45, 55];
  const high: Hsl = tone === 'dark' ? [base + spread, 70, 74] : [base + spread, 55, 30];

  const levels = 18;
  const shapes: Shape[] = [];
  for (let n = 1; n < levels; n++) {
    const level = n / levels;
    const index = n % 4 === 0;
    let d = '';
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const v0 = at(i, j); // top-left
        const v1 = at(i + 1, j); // top-right
        const v2 = at(i + 1, j + 1); // bottom-right
        const v3 = at(i, j + 1); // bottom-left
        const code = (v0 > level ? 8 : 0) | (v1 > level ? 4 : 0) | (v2 > level ? 2 : 0) | (v3 > level ? 1 : 0);
        if (code === 0 || code === 15) continue;
        const x = i * cw;
        const y = j * ch;
        const top: [number, number] = [x + cw * ((level - v0) / (v1 - v0)), y];
        const right: [number, number] = [x + cw, y + ch * ((level - v1) / (v2 - v1))];
        const bottom: [number, number] = [x + cw * ((level - v3) / (v2 - v3)), y + ch];
        const left: [number, number] = [x, y + ch * ((level - v0) / (v3 - v0))];
        const seg = (p: [number, number], q: [number, number]) => {
          d += `M${p[0].toFixed(1)} ${p[1].toFixed(1)}L${q[0].toFixed(1)} ${q[1].toFixed(1)}`;
        };
        switch (code) {
          case 1: case 14: seg(left, bottom); break;
          case 2: case 13: seg(bottom, right); break;
          case 3: case 12: seg(left, right); break;
          case 4: case 11: seg(top, right); break;
          case 6: case 9: seg(top, bottom); break;
          case 7: case 8: seg(top, left); break;
          case 5: seg(top, left); seg(bottom, right); break; // saddle
          case 10: seg(top, right); seg(left, bottom); break; // saddle
        }
      }
    }
    if (!d) continue;
    shapes.push({ k: 'path', d, stroke: css(mix(low, high, level)), sw: index ? 1.1 : 0.5, op: index ? 0.95 : 0.6 });
  }
  return { bg: css(bg), grads: [], shapes };
}

const BUILDERS: Record<GeneratorId, (r: Rng, tone: Tone) => Wallpaper> = { mesh: aurora, waves, facets, topo };

export function generateWallpaper(generator: GeneratorId, seed: string, tone: Tone): Wallpaper {
  return BUILDERS[generator](rngFor(`${generator}:${seed}`), tone);
}
