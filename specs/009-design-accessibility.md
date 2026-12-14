# 009 Design and accessibility

**Stories:** US-25, US-26. **Applies to every screen in every spec.** A screen is not done until it passes this page.

## Design

- `docs/DESIGN.md` is the source for color, type, spacing and the shadow-board idea. Colors are CSS variables named by role (`surface`, `text`, `accent`, `danger`), never raw values inside components.
- One bold idea, the shadow board. Everything around it is quiet. No gradients for decoration, no card-in-card, no all-caps labels.
- Every screen has designed loading, empty, error and success states. An empty screen says what to do next.
- Loading placeholders keep the final layout, so nothing jumps.
- One main action per screen. A button keeps its name through the flow: "Request tool" leads to "Request sent".
- Every screen is checked at 360, 768 and 1280 px, in light and dark.

## Dark mode

- Three choices in the header: System (default), Light, Dark. The choice is remembered on the device.
- The right theme is set before the first paint, with no flash, and works with the strict Content-Security-Policy (nonce on the inline script).
- Dark is its own palette, not inverted light. The painted outlines must be as readable on a dark board as on a light one.
- `color-scheme` is set, so date pickers, scrollbars and form controls match. Clerk's sign-in matches too.

## Accessibility (WCAG 2.2 AA)

- Everything works with a keyboard alone, in a sensible order, with a focus ring of at least 3:1 contrast. A "Skip to content" link comes first.
- Dialogs use the native `<dialog>`: focus goes in, stays in, Escape closes, focus returns to the button that opened it. When a deleted item held the focus, it moves to the list heading.
- Each field has a visible label. An error is tied to its field, announced, and says how to fix it. On a failed submit, focus goes to the first invalid field.
- Results such as "Request sent" are announced through one polite live region.
- Availability and status always appear in words. Tool shapes are decorative and hidden from screen readers.
- Text contrast at least 4.5:1, control borders and icons 3:1, in both themes.
- Touch targets at least 44 by 44 px for main actions, never under 24 by 24.
- Works at 200% zoom, with reduced motion, and in Windows high-contrast mode, where outline and solid shapes must still differ.
- One `h1` per page, real landmarks, a unique page title, `lang="en"`. Buttons in repeated cards name their tool: "Request Cordless drill".

## How it is checked

1. A unit test reads the color variables and fails if any text or control pair is under its contrast minimum, in either theme.
2. Playwright with axe runs on the public page in both themes, at phone and desktop width, and must report no violations.
3. Signed-in screens are checked by hand in a browser with axe, keyboard only, and at the three widths, because automated sign-in would need a shared test account. The result is recorded in `docs/ACCESSIBILITY.md`, including what was **not** tested.

Automated tools find only some problems, so passing them is the minimum, not proof.
