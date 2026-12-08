// Dark mode for HTML emails, ported from Umbra (my dark mode extension): every
// color is re-mapped in HSL by its role, so the hue survives. Backgrounds go
// dark, text goes light, borders go mid-tone. Emails that are already dark are
// left alone.
//
// The sanitizer strips <style> tags, so an email's colors all come from inline
// styles, color attributes (bgcolor, <font color>) and browser defaults. That
// means the computed colors of each element are the whole story: read them all
// first, then write the re-mapped ones back as !important inline styles.
// Reading everything before writing matters, because `color` inherits: a child
// read after its parent was rewritten would be flipped a second time.

export type Rgba = [number, number, number, number];
export type ColorRole = "bg" | "text" | "border";

const RGB = /rgba?\(([^()]+)\)/gi;

/** "rgb(1, 2, 3)" / "rgba(1, 2, 3, 0.5)" / "rgb(1 2 3 / 50%)" -> [r, g, b, a]. */
export function parseRgb(value: string): Rgba | null {
  const m = /^rgba?\(([^()]+)\)$/i.exec(value.trim());
  if (!m) return null;
  const parts = m[1]!.split(/[\s,/]+/).filter(Boolean);
  if (parts.length < 3) return null;
  const [r, g, b] = parts.slice(0, 3).map(Number) as [number, number, number];
  const aRaw = parts[3];
  const a = aRaw === undefined ? 1 : aRaw.endsWith("%") ? parseFloat(aRaw) / 100 : Number(aRaw);
  if ([r, g, b, a].some((n) => Number.isNaN(n))) return null;
  return [r, g, b, a];
}

function toHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  let h = 0, s = 0;
  if (d) {
    s = Math.min(1, d / (1 - Math.abs(2 * l - 1)));
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return [h, s, l];
}

function fromHsl(h: number, s: number, l: number): [number, number, number] {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x]
    : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [r + m, g + m, b + m];
}

// Lightness maps per role. Light backgrounds flip into 0.1-0.4 and dark ones
// stay dark; dark text flips into 0.6-0.9 and light text stays light.
const ROLE_L: Record<ColorRole, (l: number) => number> = {
  bg: (l) => (l > 0.5 ? 0.1 + (1 - l) * 0.6 : Math.min(l, 0.4)),
  text: (l) => (l < 0.5 ? 0.9 - l * 0.6 : Math.max(l, 0.6)),
  border: (l) => (l > 0.5 ? 0.15 + (1 - l) * 0.5 : 0.6 - l * 0.4),
};

// Perceived luminance, 0-1 input. HSL lightness isn't what the eye sees (pure
// blue at 0.5 looks dark), so text is pushed until it reads light, and flipped
// backgrounds until they read dark.
const luma = ([r, g, b]: [number, number, number]) => 0.299 * r + 0.587 * g + 0.114 * b;

/** Re-map one color for its role. Alpha is kept. */
export function shiftColor(c: Rgba, role: ColorRole): Rgba {
  const [h, s, l] = toHsl(c[0], c[1], c[2]);
  const flip = role === "bg" && l > 0.5;
  const ns = flip ? s * 0.8 : s;
  let nl = ROLE_L[role](l);
  let rgb = fromHsl(h, ns, nl);
  if (role === "text") {
    while (luma(rgb) < 0.6 && nl < 0.97) rgb = fromHsl(h, ns, (nl += 0.02));
  } else if (flip) {
    while (luma(rgb) > 0.3 && nl > 0.05) rgb = fromHsl(h, ns, (nl -= 0.02));
  }
  const cl = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 255);
  return [cl(rgb[0]), cl(rgb[1]), cl(rgb[2]), c[3]];
}

export function formatRgba([r, g, b, a]: Rgba): string {
  return a >= 1 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${+a.toFixed(3)})`;
}

/** Re-map every rgb()/rgba() color inside a value (gradients). Null if none. */
export function shiftColorsIn(value: string, role: ColorRole): string | null {
  let changed = false;
  const out = value.replace(RGB, (tok) => {
    const c = parseRgb(tok);
    if (!c || c[3] === 0) return tok;
    changed = true;
    return formatRgba(shiftColor(c, role));
  });
  return changed ? out : null;
}

const lum = (c: Rgba) => (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255;

const BORDER_SIDES = ["top", "right", "bottom", "left"] as const;

/**
 * Whether the email is designed dark already: the first element covering most
 * of the width with an opaque background decides.
 */
export function emailIsDark(doc: Document): boolean {
  const body = doc.body;
  if (!body) return false;
  const win = doc.defaultView;
  if (!win) return false;
  const width = body.getBoundingClientRect().width || win.innerWidth;
  for (const el of [body, ...Array.from(body.querySelectorAll<HTMLElement>("*"))]) {
    const bg = parseRgb(win.getComputedStyle(el).backgroundColor);
    if (!bg || bg[3] < 0.5) continue;
    if (el !== body && el.getBoundingClientRect().width < width * 0.6) continue;
    return lum(bg) < 0.35;
  }
  return false;
}

/**
 * Recolor an email document for a dark background. Returns false (and changes
 * nothing) when the email is already dark.
 */
export function darkenEmailDocument(doc: Document): boolean {
  const win = doc.defaultView;
  if (!doc.body || !win || emailIsDark(doc)) return false;

  const writes: [HTMLElement, string, string][] = [];
  for (const el of [doc.body, ...Array.from(doc.body.querySelectorAll<HTMLElement>("*"))]) {
    if (!(el instanceof win.HTMLElement)) continue; // SVG keeps its own colors
    const cs = win.getComputedStyle(el);

    const color = parseRgb(cs.color);
    if (color && color[3] > 0) writes.push([el, "color", formatRgba(shiftColor(color, "text"))]);

    const bg = parseRgb(cs.backgroundColor);
    if (bg && bg[3] > 0) writes.push([el, "background-color", formatRgba(shiftColor(bg, "bg"))]);

    if (cs.backgroundImage.includes("gradient")) {
      const shifted = shiftColorsIn(cs.backgroundImage, "bg");
      if (shifted) writes.push([el, "background-image", shifted]);
    }

    for (const side of BORDER_SIDES) {
      if (cs.getPropertyValue(`border-${side}-style`) === "none") continue;
      if (parseFloat(cs.getPropertyValue(`border-${side}-width`)) === 0) continue;
      const c = parseRgb(cs.getPropertyValue(`border-${side}-color`));
      if (c && c[3] > 0) writes.push([el, `border-${side}-color`, formatRgba(shiftColor(c, "border"))]);
    }
  }

  for (const [el, prop, value] of writes) el.style.setProperty(prop, value, "important");
  return true;
}
