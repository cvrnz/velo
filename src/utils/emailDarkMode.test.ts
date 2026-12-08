import { parseRgb, shiftColor, shiftColorsIn, formatRgba, darkenEmailDocument } from "./emailDarkMode";

const luma = ([r, g, b]: number[]) => (0.299 * r! + 0.587 * g! + 0.114 * b!) / 255;

describe("parseRgb", () => {
  it("parses rgb, rgba and space syntax", () => {
    expect(parseRgb("rgb(1, 2, 3)")).toEqual([1, 2, 3, 1]);
    expect(parseRgb("rgba(1, 2, 3, 0.5)")).toEqual([1, 2, 3, 0.5]);
    expect(parseRgb("rgb(1 2 3 / 50%)")).toEqual([1, 2, 3, 0.5]);
  });

  it("rejects anything else", () => {
    expect(parseRgb("transparent")).toBeNull();
    expect(parseRgb("#fff")).toBeNull();
    expect(parseRgb("")).toBeNull();
  });
});

describe("shiftColor", () => {
  it("turns a white background dark", () => {
    expect(luma(shiftColor([255, 255, 255, 1], "bg"))).toBeLessThan(0.3);
  });

  it("keeps a dark background dark", () => {
    expect(luma(shiftColor([20, 20, 30, 1], "bg"))).toBeLessThan(0.3);
  });

  it("turns dark text light, saturated blue links included", () => {
    expect(luma(shiftColor([31, 41, 55, 1], "text"))).toBeGreaterThanOrEqual(0.6);
    expect(luma(shiftColor([26, 13, 171, 1], "text"))).toBeGreaterThanOrEqual(0.6);
  });

  it("keeps the hue", () => {
    const [r, g, b] = shiftColor([255, 230, 230, 1], "bg");
    expect(r).toBeGreaterThan(g);
    expect(r).toBeGreaterThan(b);
  });

  it("keeps alpha", () => {
    expect(shiftColor([255, 255, 255, 0.4], "bg")[3]).toBe(0.4);
  });
});

describe("shiftColorsIn", () => {
  it("shifts every color in a gradient", () => {
    const out = shiftColorsIn("linear-gradient(rgb(255, 255, 255), rgba(240, 240, 240, 0.5))", "bg")!;
    expect(out).toMatch(/^linear-gradient\(rgb\(\d+, \d+, \d+\), rgba\(\d+, \d+, \d+, 0\.5\)\)$/);
    expect(out).not.toContain("255, 255, 255");
  });

  it("returns null when there's no color", () => {
    expect(shiftColorsIn("url(a.png)", "bg")).toBeNull();
  });
});

describe("formatRgba", () => {
  it("drops alpha when opaque", () => {
    expect(formatRgba([1, 2, 3, 1])).toBe("rgb(1, 2, 3)");
    expect(formatRgba([1, 2, 3, 0.25])).toBe("rgba(1, 2, 3, 0.25)");
  });
});

describe("darkenEmailDocument", () => {
  it("recolors inline colors without flipping inherited text twice", () => {
    document.body.innerHTML =
      '<div style="background-color: rgb(255, 255, 255); color: rgb(17, 17, 17)"><p>Hi</p></div>';
    expect(darkenEmailDocument(document)).toBe(true);
    const div = document.querySelector("div")!;
    const p = document.querySelector("p")!;
    expect(luma(parseRgb(div.style.backgroundColor)!)).toBeLessThan(0.3);
    expect(luma(parseRgb(div.style.color)!)).toBeGreaterThanOrEqual(0.6);
    expect(luma(parseRgb(p.style.color)!)).toBeGreaterThanOrEqual(0.6);
  });
});
