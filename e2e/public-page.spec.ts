import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const SIZES = [
  { name: "phone", width: 360, height: 800 },
  { name: "desktop", width: 1280, height: 800 },
];
const THEMES = ["light", "dark"] as const;

// Collects Content-Security-Policy problems, from the page and the console.
function watchForCspErrors(page: Page): string[] {
  const problems: string[] = [];
  page.on("console", (message) => {
    if (message.text().includes("Content Security Policy")) {
      problems.push(message.text());
    }
  });
  page.on("pageerror", (error) => {
    if (error.message.includes("Content Security Policy")) problems.push(error.message);
  });
  return problems;
}

for (const theme of THEMES) {
  for (const size of SIZES) {
    test(`public page has no axe violations: ${theme}, ${size.name}`, async ({ page }) => {
      const cspProblems = watchForCspErrors(page);
      await page.setViewportSize({ width: size.width, height: size.height });
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
      await page.goto("/");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      // Wait for the streamed tool list (or its message) to arrive.
      await expect(page.getByText("Loading tools")).toBeHidden();

      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();

      expect(results.violations).toEqual([]);
      expect(cspProblems).toEqual([]);
    });
  }
}

test("the response carries the security headers and a nonce policy", async ({ request }) => {
  for (const path of ["/", "/board"]) {
    const response = await request.get(path, { maxRedirects: 0 });
    const headers = response.headers();
    expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(headers["content-security-policy"]).toContain("object-src 'none'");
    expect(headers["content-security-policy"]).toContain("base-uri 'self'");
    expect(headers["content-security-policy"]).toMatch(/'nonce-[^']+'/);
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(headers["permissions-policy"]).toContain("camera=()");
    expect(headers["strict-transport-security"]).toBeDefined();
    expect(headers["x-powered-by"]).toBeUndefined();
  }
});

test.describe("theme switch", () => {
  test("applies the saved choice before the page is first shown", async ({ page }) => {
    await page.addInitScript(() => {
      document.addEventListener("DOMContentLoaded", () => {
        (window as unknown as { themeAtLoad: string | undefined }).themeAtLoad =
          document.documentElement.dataset.theme;
      });
    });
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/");

    await page.getByLabel("Dark").check({ force: true });
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

    await page.reload();
    const themeAtLoad = await page.evaluate(
      () => (window as unknown as { themeAtLoad?: string }).themeAtLoad,
    );
    expect(themeAtLoad).toBe("dark");
    await expect(page.getByLabel("Dark")).toBeChecked();
  });

  test("System follows the device and forgets the saved choice", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto("/");
    await page.getByLabel("Light").check({ force: true });
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");

    await page.getByLabel("System").check({ force: true });
    await expect(page.locator("html")).not.toHaveAttribute("data-theme");
    const background = await page.evaluate(
      () => getComputedStyle(document.body).backgroundColor,
    );
    expect(background).toBe("rgb(17, 26, 23)");
  });

  test("works with the keyboard", async ({ page }) => {
    await page.goto("/");
    await page.getByLabel("Light").focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  });
});
