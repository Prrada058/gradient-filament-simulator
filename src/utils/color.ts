// OKLab color space utilities (Björn Ottosson) for clean, vivid dual-color blending
// without muddy gray midpoints on complementary hues.

interface RGB {
  r: number; // 0..1 linear or sRGB depending on context
  g: number;
  b: number;
}

interface OKLab {
  L: number;
  a: number;
  b: number;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function linearToSrgb(c: number): number {
  const clamped = clamp01(c);
  return clamped <= 0.0031308
    ? 12.92 * clamped
    : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
}

export function hexToRgb(hex: string): RGB {
  const cleaned = hex.trim().replace(/^#/, '');
  let full = cleaned;
  if (full.length === 3) {
    full = full[0] + full[0] + full[1] + full[1] + full[2] + full[2];
  }
  const num = parseInt(full, 16);
  if (Number.isNaN(num) || full.length !== 6) {
    return { r: 1, g: 1, b: 1 };
  }
  return {
    r: ((num >> 16) & 255) / 255,
    g: ((num >> 8) & 255) / 255,
    b: (num & 255) / 255,
  };
}

function rgbToOklab(srgb: RGB): OKLab {
  const r = srgbToLinear(srgb.r);
  const g = srgbToLinear(srgb.g);
  const b = srgbToLinear(srgb.b);

  const l = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b;
  const m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b;
  const s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b;

  const l_ = Math.cbrt(l);
  const m_ = Math.cbrt(m);
  const s_ = Math.cbrt(s);

  return {
    L: 0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_,
    a: 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_,
    b: 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_,
  };
}

function oklabToSrgb(lab: OKLab): [number, number, number] {
  const l_ = lab.L + 0.3963377774 * lab.a + 0.2158037573 * lab.b;
  const m_ = lab.L - 0.1055613458 * lab.a - 0.0638541728 * lab.b;
  const s_ = lab.L - 0.0894841775 * lab.a - 1.291485548 * lab.b;

  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;

  const r = +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const b = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;

  return [
    Math.round(linearToSrgb(r) * 255),
    Math.round(linearToSrgb(g) * 255),
    Math.round(linearToSrgb(b) * 255),
  ];
}

/**
 * Sample dual-color ping-pong cycle (A -> B -> A) at phase u in [0, 1).
 * u = 0 -> colorA, u = 0.5 -> colorB, u = 1 -> colorA.
 */
export function buildGradientLut(
  colorA: string,
  colorB: string,
  size = 256
): Uint8Array {
  const labA = rgbToOklab(hexToRgb(colorA));
  const labB = rgbToOklab(hexToRgb(colorB));
  const data = new Uint8Array(size * 4);

  for (let i = 0; i < size; i++) {
    const u = i / size;
    // Smooth cosine ping-pong A -> B -> A
    const t = 0.5 * (1 - Math.cos(2 * Math.PI * u));
    const [r, g, b] = oklabToSrgb({
      L: labA.L + (labB.L - labA.L) * t,
      a: labA.a + (labB.a - labA.a) * t,
      b: labA.b + (labB.b - labA.b) * t,
    });
    const idx = i * 4;
    data[idx] = r;
    data[idx + 1] = g;
    data[idx + 2] = b;
    data[idx + 3] = 255;
  }

  return data;
}

export function sampleCycleColor(
  lut: Uint8Array,
  meters: number,
  cycleMeters: number,
  offsetMeters: number
): [number, number, number] {
  const size = lut.length / 4;
  const safeCycle = Math.max(0.05, cycleMeters);
  const raw = (meters + offsetMeters) / safeCycle;
  const u = ((raw % 1) + 1) % 1;
  const idx = Math.min(size - 1, Math.floor(u * size)) * 4;
  return [lut[idx], lut[idx + 1], lut[idx + 2]];
}
