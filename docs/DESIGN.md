# LendLoop design notes

Written before the UI, and kept short. It covers specs 001 and 002.

## The idea: a shadow board

Workshops paint the outline of every tool on the wall, so an empty outline shows
what is missing. LendLoop uses this as its one bold idea.

- Each category has a silhouette (drill, hammer, spade, knife, tent, broom, toolbox).
- An **available** tool is a solid shape, as if it hangs on the board.
- A tool **on loan** is only its dashed outline.
- The words "Available" and "On loan" always appear too, next to a filled or
  hollow dot, so meaning never depends on shape or color alone.
- The page behind the cards is a faint grid of peg holes. Nothing else is decorated.

The silhouettes are hand-written paths on a 64 by 64 grid in
`src/components/ToolShape.tsx`. Each is one closed path, so the same path draws
the solid form (fill) and the outline form (stroke).

## Palette

Colors are CSS variables named by role (`--surface`, `--surface-raised`, `--text`,
`--text-muted`, `--border`, `--control-border`, `--accent`, `--on-accent`, `--badge`,
`--on-badge`, `--danger`). Components never hold a hex value. Dark is its own palette.

| Role | Light | Dark | Use |
|---|---|---|---|
| Surface | `#e7ece8` | `#111a17` | page background |
| Surface raised | `#f8faf8` | `#1a2521` | cards, header, fields |
| Text | `#14211c` | `#e8efea` | text, solid silhouettes |
| Text muted | `#435650` | `#a9b9b1` | secondary text |
| Border | `#9fb0a7` | `#4a5c54` | card borders, peg holes (decorative) |
| Control border | `#62746c` | `#7c8f87` | field and button borders (3:1 or more) |
| Accent | `#0e5a4a` | `#6fd1b5` | primary buttons, focus ring |
| Flag | `#f2c230` | `#f2c230` | Trusted lender badge |
| Danger | `#a4262c` | `#ff9ea3` | errors, delete |

Windows high-contrast mode: the status dot and solid shapes keep their fill, outlines stay
dashed, so the two forms still differ.

Contrast, measured (WCAG ratio): ink on wall 13.9 and 15.2, soft on wall 6.5 and
8.7, button text on accent 8.1 and 10.2, badge text on flag 9.9, danger on panel
6.9 and 8.0. All pass AA for normal text. The page follows the system light or dark
setting.

## Type

System fonts only, so there is nothing to download and nothing shifts while
loading.

- Headings and the wordmark: a slab serif stack (Rockwell, Roboto Slab,
  Cambria, Georgia). It looks like a stenciled sign in a workshop.
- Body and controls: `system-ui`, at 16px or more, line height 1.6.
- Headings use `text-wrap: balance`. Lines stay under about 70 characters.

## Layout

- One centered column, 64rem at most, left aligned. Works from 360px.
- Header: wordmark on the left, main links and the account button on the right.
- Landing: the tagline and one button first, then the board of available tools.
- Board and listings: a grid of cards, one column on a phone, then two, then three.
- Controls are at least 44px tall. Focus is a 3px accent outline on every control.
- Motion: only a short color change on buttons. It is off under
  `prefers-reduced-motion`.
- Copy is plain, friendly, sentence case. Buttons name what they do ("Add tool",
  "Delete tool") and errors say what to fix.

## What I rejected, and why

- **Cream background with a serif and a terracotta accent.** The common default,
  and it says nothing about tools. The cool chalk-green wall and pine accent come
  from a workshop wall instead.
- **A dark grid with one neon accent.** Also a default, and it fails a quiet
  "neighbors sharing things" tone.
- **Photos or stock icons of tools.** LendLoop has no photos (a non-goal), and
  stock icons would look the same as every other app. Silhouettes need no files.
- **Web fonts.** A build that needs the network can fail offline and adds layout
  shift. System fonts are enough with a slab for character.
- **Color-only status** (green and red dots). Fails for color-blind users. Shape,
  a dot style and words carry the status instead.
- **A modal to add or edit tools.** An inline form keeps context and works well
  with a phone keyboard. Only delete uses a modal, because it asks for a decision.
- **Cards for everything, with shadows.** The cards are flat, with a thin border.
  The board grid is the only decoration.

## Theme and security headers (specs 008 and 009)

- **Theme switch:** System (default), Light, Dark, in the header. The choice is saved
  in `localStorage`. A small inline script in `<head>` applies a saved Light or Dark
  before the first paint, so there is no flash. System needs no script: CSS follows
  the device setting.
- **Why every page renders per request:** the strict Content-Security-Policy uses a
  nonce, and a nonce cannot be put into a prerendered page. So the root layout is
  dynamic (`instant = false`) and the static shell is gone. The public tool list is
  still cached for 30 seconds on the server, so Convex is not hit once per visitor.
- **Rejected:** a cookie-based theme (needs a server read on every page),
  and `unsafe-inline` for scripts (defeats the policy).
