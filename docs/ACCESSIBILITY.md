# Accessibility

Target: WCAG 2.2 AA. This page says what was checked, how, and what was not.
Automated tools find only some problems, so passing them is the minimum.

## Checked automatically

Run with `npm run check` (unit tests) and `npm run test:e2e` (builds the app,
then runs Chromium against it).

| Check | Where | Covers |
|---|---|---|
| Contrast of every text and control color pair, both themes | `src/styles/contrast.test.ts` | Reads the real variables in `globals.css`. Text 4.5:1, control borders, focus ring and icons 3:1. Also checks that the two copies of the dark palette match. |
| axe-core (WCAG 2 A and AA, 2.1 A and AA, 2.2 AA) | `e2e/public-page.spec.ts` | Public page `/`, light and dark, at 360 and 1280 px. No violations. |
| No Content-Security-Policy errors | same file | Page errors and console on `/`. |
| Theme switch | same file | Saved choice is applied before the first paint, System follows the device, arrow keys work. |

## Checked by hand

Done in a browser during the build, with throwaway mock data (the signed-in
screens need a Clerk session, and there is no shared test account):

- Board cards, category filter, listing form (with errors) and skeleton placeholders
  at 360, 768 and 1280 px, in light and dark: no horizontal scroll, layout holds,
  long names wrap. The same mock page also passed axe at all six combinations.
  The mock page was deleted afterwards.
- The delete dialog (native `<dialog>`): opens and shows a server error in place;
  closing it was not tested.
- Form errors: focus moves to the first invalid field, the message is tied to the
  field and visible.

## Not tested

- **The real signed-in screens** (`/board`, `/listings`) against a live Clerk
  session. Their parts were checked as above, but not the assembled pages with
  real data and Clerk's own header button. Please run axe and a keyboard pass
  on them with real keys.
- **Clerk's sign-in and account pop-ups.** The placeholder keys cannot load
  Clerk, so the sign-in modal, its focus handling and its theme match
  (set through Clerk's `appearance` variables) were not seen.
- **Screen readers.** No NVDA, JAWS or VoiceOver pass. The live region, focus
  return after deleting and dialog behaviour rely on standard markup and
  were not heard.
- **Windows high-contrast mode** and **200% zoom** were not run. The CSS handles
  forced colors (solid and outline shapes still differ), and layout uses
  relative units, but this is unverified.
- **Focus return after a delete** is implemented (focus goes to the "My listings"
  heading) but was not exercised end to end.
- Keyboard-only use of the signed-in screens, and touch target sizes on a real phone.
- Firefox and Safari: Playwright runs Chromium only.

- **Specs 003 and 004 screens** (request form on the board, `/requests`, `/incoming`,
  `/admin` with Loans, Lenders and History): built to spec 009 but never opened in a
  browser or run through axe, because they need a signed-in Clerk session. This includes
  the date fields, the decline, cancel and remove dialogs, and the focus moves after an
  action (to the row, the result text, or the page heading). Please run a keyboard and
  axe pass on them at 360, 768 and 1280 px in both themes.

## Decisions that help

- Status is always written ("Available", "On loan"), next to a filled or hollow dot.
  Tool shapes are hidden from screen readers.
- Buttons in repeated cards include the tool name for screen readers ("Delete
  Cordless drill").
- One polite live region announces "Tool added", "Changes saved", "Tool deleted".
- Loan buttons name the request: "Approve request from Sam for Cordless drill", "Cancel
  request for Cordless drill". Loan status is words ("Waiting for a decision", "Overdue,
  not returned yet"), never color alone. Results are announced in the same live region.
- Date fields are native `<input type="date">` with `min` and `max`; the server checks again.
- Reduced motion is respected; the only motion is a short button color change.
