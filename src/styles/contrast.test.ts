// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Reads the real color variables from globals.css, so changing a color there
// is checked straight away, in both themes.
const css = readFileSync(join(__dirname, "../app/globals.css"), "utf8");

function block(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  if (start === -1) throw new Error(`No block for ${selector}`);
  const body = css.slice(start, css.indexOf("}", start));
  const vars: Record<string, string> = {};
  for (const [, name, value] of body.matchAll(/--([a-z-]+):\s*(#[0-9a-f]{6});/gi)) {
    vars[name] = value;
  }
  return vars;
}

const light = block(":root");
const dark = block(':root[data-theme="dark"]');
const systemDark = block(':root:not([data-theme="light"])');

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const channel = parseInt(hex.slice(i, i + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function ratio(a: string, b: string): number {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}

// [foreground, background, minimum, what it is]
const PAIRS: [string, string, number, string][] = [
  ["text", "surface", 4.5, "body text on the page"],
  ["text", "surface-raised", 4.5, "text on cards and fields"],
  ["text-muted", "surface", 4.5, "secondary text on the page"],
  ["text-muted", "surface-raised", 4.5, "secondary text on cards"],
  ["on-accent", "accent", 4.5, "primary button text"],
  ["on-badge", "badge", 4.5, "Trusted lender badge text"],
  ["danger", "surface", 4.5, "error text on the page"],
  ["danger", "surface-raised", 4.5, "error text on cards"],
  ["surface-raised", "danger", 4.5, "delete button text on hover"],
  ["accent", "surface", 3, "focus ring and links on the page"],
  ["accent", "surface-raised", 3, "focus ring on cards"],
  ["control-border", "surface", 3, "control borders on the page"],
  ["control-border", "surface-raised", 3, "control borders on cards"],
  ["text", "surface", 3, "solid tool shapes and the status dot"],
];

describe.each([
  ["light", light],
  ["dark", dark],
])("%s theme contrast", (_name, theme) => {
  it.each(PAIRS)("%s on %s is at least %d:1 (%s)", (foreground, background, minimum) => {
    expect(theme[foreground], `--${foreground} is missing`).toBeDefined();
    expect(theme[background], `--${background} is missing`).toBeDefined();
    expect(ratio(theme[foreground], theme[background])).toBeGreaterThanOrEqual(minimum);
  });
});

describe("theme blocks", () => {
  it("the System dark palette matches the chosen Dark palette", () => {
    expect(systemDark).toEqual(dark);
  });
  it("light and dark define the same variables", () => {
    expect(Object.keys(dark).sort()).toEqual(Object.keys(light).sort());
  });
});
