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

The signed-in pages are not in the automated suite, because it has no Clerk
session. They were checked by hand, below.

## Checked by hand, signed in

One manual pass in Edge (Chromium) with a real Clerk development session and
real data, against the full local stack. axe-core was injected into the page and
run with the same rule sets as the e2e test.

- **axe, no violations** on `/board` (also with the request form open),
  `/listings` (also with the form showing errors), `/requests`, `/incoming` and
  the four `/admin` tabs (Loans, Lenders, Automation, History). Light and dark at
  1280 px; light and dark at 360, 768 and 640 px in separate windows of that width.
- **Layout at 360, 768 and 640 px:** no horizontal scroll and no element past the
  right edge on any of those pages. This was measured in the page, not judged from
  screenshots. 640 px stands in for 1280 px at 200% zoom.
- **Keyboard only:** a Tab walk through `/board` (order follows the page, every
  control shows the 3px focus ring), adding a tool, form errors (focus goes to the
  first invalid field, the message is tied to it), the delete dialog (focus moves
  in, Escape closes it and focus returns), and Clerk's user menu (Enter opens it
  with focus inside, Escape closes it and focus returns to the button).
- **Focus after an action**, checked after doing it with the mouse: closing the
  tool form returns focus to Add or to the tool's Edit button, deleting moves
  focus to the "My listings" heading, cancelling a request moves it to
  the row, and removing a listing as admin moves it to the page heading.
- **Announcements:** the live region was read in the DOM after each action ("Tool
  added", "Changes saved", "Tool deleted", request results). Not heard with a
  screen reader.

Bugs this pass found and fixed: the account button had no focus ring, focus was
lost when the tool form opened or closed, and the Activity row did not show that
it opens.

## Not tested

- **Screen readers.** No NVDA, JAWS or VoiceOver pass. Labels, live regions and
  dialog markup were read from the DOM, not heard.
- **Real browser zoom** at 200% and 400%, and text-only zoom. A 640 px window was
  used instead.
- **Narrow widths by eye.** Checked with axe and measurements, not screenshots.
- **Windows high-contrast mode.** The CSS handles forced colors, but it was not run.
- **Touch** on a real phone, including target sizes.
- **Firefox and Safari.** Only Chromium (Playwright and Edge).
- **Clerk's sign-in modal and hosted pages** with the keyboard or axe. Clerk owns
  that markup; only its user menu was tried.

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
