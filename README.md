<p align="center">
  <img src="brand/banner.svg" alt="PLANUM — plan the space you actually have." width="100%" />
</p>

# PLANUM

**Plan the space you actually have.**

A floor planner for real homes — the ones with an attic bedroom whose ceiling
drops to 1.2 m along one wall, a hallway that bends around a corner, and a
wardrobe you need to know will actually fit. Lay rooms out on a 2D canvas,
walk through them in 3D, and furnish them from a catalog that knows its own
real-world dimensions. English and German, everything stored in your own
browser.

## Features

- **Sloped ceilings, described the way you'd measure them** — a slope is
  attached to a _wall_, not modelled as roof geometry: a knee-wall height
  ("Kniestock") and a horizontal run into the room. Two numbers you can take
  with a tape measure. PLANUM then flags every placed item that no longer
  fits under the resulting ceiling — the thing a flat 2D floor plan can
  never tell you. Box dormers ("Gauben") raise the roof over a stretch of a
  sloped wall, with a window in their front, and roof windows
  ("Dachfenster") sit in the slope itself, in Velux sizes.
- **The same room in 2D and 3D** — a top-down canvas for precise placement,
  and a Three.js walkthrough for what it will actually feel like. One
  layout, two views, no separate "3D mode" file.
- **Rooms that aren't rectangles** — rectangle, L, T, U and cut-corner
  templates, plus constrained wall-dragging to match a real floor plan.
  The guided wizard also asks about sloped ceilings: tap a wall, drag where
  the ceiling reaches full height. Hallways get their own straight/L/T shape family for corridors bending
  around a corner.
- **Homes → floors → rooms** — a Home owns any number of floors, a floor owns
  rooms placed relative to each other. A single standalone room with no
  building around it is its own first-class thing, not a one-room floor in
  disguise. Both kinds sit on the dashboard.
- **Adjacent rooms open into each other** — push two rooms flush together in
  the multi-room overview and PLANUM works out which span of wall they share,
  then offers to open exactly that span on both sides. So a complicated
  layout can be composed from several simple rooms instead of one gnarly
  polygon. Openness is per-interval, not per-wall: a short room touching one
  end of a long neighbour only opens the part it actually touches.
- **208 furniture presets across 18 categories** — kitchen, bathroom,
  office, kids, garage, outdoor, pets and more. 114 of them render as real
  low-poly 3D models (Kenney Furniture Kit); most of the rest have
  hand-written procedural geometry so the 3D view isn't a field of plain
  boxes.
- **A built-in IKEA catalog** — 33 common beds, shelving units, tables and
  seats at their real published dimensions, so furniture you already own goes
  in at the right size instead of being eyeballed.
- **My Own Catalog** — recolour and resize a placed item, then save it for
  reuse. Saved items get their own tab, their own JSON export/import, and can
  optionally ride along inside a room or floor export. Re-importing the same
  file twice never duplicates anything.
- **Doors, windows and terrace doors** — each with real heights measured from
  the floor (a window sits on a 90 cm sill, a terrace door is floor-length),
  which is what makes them differ in the 3D view rather than just in name.
- **Item layers** — rugs sit under everything, lamps and laptops settle on
  top of the desk you drop them on, sconces and art mount to a wall at a
  fixed height. Only floor-standing furniture collides; the rest is free.
- **Flooring that renders in both views** — a family × pattern catalog
  (planks, tiles, fibre) drawn as SVG in 2D and as a generated texture in 3D,
  recoloured per room. Hovering a material shows this room in it, and
  "Compare side by side…" lays every floor, or a set of wall paints, out on
  the room's own plan to pick from.
- **English and German throughout** — including the catalog, which carries
  both names for every item.
- **Undo/redo, multi-select marquee, collision checking** — collision is on
  by default and can be switched off per session when you need to cheat.
- **Snapping while you drag** — an item's edges and centre snap to the walls
  and to other items' edges and centres, with a guide line, and rotation eases
  onto right angles. Hold Shift for a 5 cm grid and 15° steps, Alt (⌥) to
  place freely; "Snap to Walls & Items" in the 2D view options turns it off.
- **Warnings for what's in the way** — items that overlap (with collision off),
  stand in a door's swing, or reach above the sill right in front of a window
  get a red outline, and the door or window turns red, on the plan and in the
  Elements list. Rugs, and things sitting on other furniture, don't count.
- **Share a room or a whole home as a link** — File → Share link…, or a plan's
  menu on the dashboard. The plan travels inside the link itself, after the `#`,
  so it never reaches a server; whoever opens it can look around, on a phone too,
  and keep a copy.
- **Back up everything** — one file with every home, room and catalog item, from
  Settings → Your data. Restoring only adds: what's here is never overwritten.
- **A printable blueprint** — File → Print blueprint (PDF)… prints the plan
  with every item numbered, the overall dimensions and a 1 m scale bar, plus
  the numbered furniture list with sizes and the doors and windows; "Save as
  PDF" in the print dialog makes the PDF. Ctrl/⌘+P prints the same.
- **Installs to a home screen, and works without a connection** — a web
  manifest, icons and a service worker. Since the plans live in the browser
  anyway, the whole app (3D view and furniture models included) is cached,
  so it opens full-screen like an app and keeps working offline.

## Getting started

```bash
npm install
npm run dev
```

| Command                                     | What it does                                                                       |
| ------------------------------------------- | ---------------------------------------------------------------------------------- |
| `npm run dev`                               | Vite dev server on port 8080.                                                      |
| `npm run build`                             | Production build.                                                                  |
| `npm start`                                 | Serves the build (`server/server.mjs`).                                            |
| `npm test`                                  | Unit tests, `node:test`, no framework.                                             |
| `npm run test:e2e`                          | Builds, then drives the app in a real browser.                                     |
| `node ../folio/e2e/run.mjs room-play-space` | The checks every app shares: damaged saves, offline, widths, keyboard. Local only. |
| `npm run lint`                              | ESLint and Prettier.                                                               |
| `npm run check`                             | Type-check.                                                                        |

Run `test:e2e` before a push: it covers what unit tests can't reach (dragging,
snapping, undo, the floating inspector, 3D, share links, files, old data, the
phone and offline), and CI doesn't run it. Once: `npx playwright install chromium`.

## How sloped ceilings work

An attic room isn't a box, and that is the entire reason to plan one. A
slope is stored against a wall as `{ kneeHeight, run }`: the ceiling starts
at `kneeHeight` where it meets that wall and rises to the room's full height
over `run` centimetres measured perpendicular into the room.

The floor polygon is never touched by this — footprint, collision and
furniture clamping all stay exactly as they are for a plain rectangular
room. What the slope changes is the _available height_ at a given point,
which is what `checkItemFitsUnderSlopes` uses to tell you that a 200 cm
wardrobe cannot stand where the ceiling is 120 cm.

A dormer belongs to its slope (`WallSlope.dormers`): across its stretch of
the wall the ceiling is flat at the dormer's height out to where the slope
reaches it, so the fit checks and the 2D band count it with no extra wiring.
A knee wall only holds doors and windows inside a dormer. A roof window is an
opening of its own kind on a sloped wall, placed by its lower edge's height
and its length up the slope; in 3D it is cut out of the slanted ceiling and
glazed. `src/lib/roof-windows.ts` holds every rule an opening or dormer has
to keep, and an edit that would break one is refused with the reason.

`src/lib/wall-slopes.ts` has the full reasoning; `docs/LEARNINGS.md` covers
how it interacts with the canvas and the 3D renderer.

## Look

Every colour the app has is a CSS variable at the top of `src/styles.css`, once for light and once for
dark, in the default theme (Teal); the other five are blocks like those in `src/themes.css`, listed in
`src/lib/palettes.ts` and held to their contrast by `tests/palettes.test.ts`. Furniture is drawn in its own colour, thinned
(`src/lib/item-paint.ts`), with a symbol inside (`src/components/planner/ItemSymbol.tsx`). The settings
sheet, typeface and tokens are Folio's (`vendor/ewo`).

## Where your data lives

Everything is in `localStorage` — no account, no server, no sync. The keys:

| Key                         | Holds                                                                          |
| --------------------------- | ------------------------------------------------------------------------------ |
| `planner-homes-v1`          | Homes, each with its floors and rooms.                                         |
| `planner-single-rooms`      | Standalone rooms with no building around them.                                 |
| `planner-custom-catalog-v1` | "My Own Catalog" saved items.                                                  |
| `planner-settings-v1`       | Language (or the system's), start view and zoom, collision, every view option. |
| `planner-theme`             | Light or dark; missing means the system's.                                     |
| `planner-palette`           | The colour theme; missing means Teal.                                          |
| `planner-unreadable-v1`     | Text of a store that couldn't be parsed, kept.                                 |

Two older key generations (`planner-multi-floors`, `planner-multi-rooms`) are
still read as migration sources, so a returning user's old layouts are picked
up rather than lost. Migration is non-destructive — see `src/lib/homes.ts`.

Entries are read one by one (`src/lib/saved-data.ts`): a damaged room doesn't
hide the others, stays in the store through every save, and is reported on the
dashboard, where it can be downloaded or removed. Saves wait for a pause
(`src/lib/pending-save.ts`), and one that fails says so with a copy to download
(`src/lib/storage.ts`).

Every room, floor and home can be exported to JSON and imported back, which
is the intended way to move between browsers or devices.

The offline copy of the app itself sits in the browser's Cache Storage
(`planum-shell-v1`, `planum-assets-v1`), not in `localStorage`: clearing
it costs nothing but the offline start. See `public/sw.js`.

## Tech stack

- **App**: React 19, TanStack Router (file-based routes, in the browser only),
  TypeScript 6, Vite 8.
- **Server**: `server/server.mjs`, plain Node without dependencies. It serves
  the built files and forwards visits to Census; no room ever reaches it.
- **3D**: Three.js, with `.glb` kit models plus procedural geometry.
- **UI**: Tailwind CSS v4, Radix primitives (shadcn-style), lucide-react,
  sonner.
- **Validation**: Zod, on every import path.
- **Tests**: `node:test` via `--experimental-strip-types` — no test framework.
  The test loader compiles `.tsx` with the project's own TypeScript, so a test
  can render a component with `react-dom/server` and check the markup.
  Browser tests with Playwright (`tests/e2e`).

## Project structure

```
room-play-space/
├── index.html              the one page; src/boot.js is written into it by the build
├── brand/                  standalone brand assets (logo, favicon, banner)
├── src/
│   ├── routes/             dashboard, /room/$roomId, /home/$homeId/room/$roomId…
│   │                       (routeTree.gen.ts is generated; rooms.* redirect old links)
│   ├── components/
│   │   ├── dashboard/      Dashboard, PlansGrid (your plans), NewPlan (the ways to start)
│   │   ├── viewer/         PlanViewer: rooms, homes and shared links to look at (every phone)
│   │   ├── planner/
│   │   │   ├── canvas/     the room's plan: CanvasArea, RoomFloor, CanvasItems, CanvasRuler…
│   │   │   ├── home/       the home's plan: RoomCard, RoomThumbnail
│   │   │   ├── stage/      what both plans use: the floating panel, the view options
│   │   │   ├── inspector/  what's selected: an item, a door or window, the room
│   │   │   ├── sidebar/    catalog, My Catalog, openings dialogs
│   │   │   ├── ThreeDView.tsx        the 3D view's canvas and controls
│   │   │   └── MultiRoomCanvas.tsx   the floor overview
│   │   ├── room-creation/  IKEA-style room wizard + shape canvas
│   │   └── ui/             shadcn primitives
│   ├── scene/              the 3D scene, three.js without React: plan-view.ts (camera, sun,
│   │                       drawing only when something changed), scene-content.ts (replaces
│   │                       only what looks different), walls, items, lamps, fade
│   ├── lib/
│   │   ├── item-drag.ts, room-drag.ts   moving and turning, as plain functions
│   │   ├── full-backup.ts        everything in one file, and back
│   │   ├── share.ts, home-share.ts   links that carry a room or a home
│   │   ├── history.ts            undo and redo, for a room and for a floor
│   │   ├── planner-math.ts       collision, clamping, on-top elevation
│   │   ├── wall-slopes.ts        sloped-ceiling geometry + fit checks
│   │   ├── hallway-shapes.ts     N-corner polygon helpers, wall indexing
│   │   ├── room-shapes.ts        L/T/U/cut-corner templates, wall dragging
│   │   ├── room-adjacency.ts     shared-wall detection between rooms
│   │   ├── planner-presets.ts    the 208-item catalog (entries in presets/)
│   │   ├── ikea-catalog.ts       33 real IKEA items
│   │   ├── procedural-models.ts  3D geometry for presets with no .glb (in procedural/)
│   │   ├── homes.ts / floors.ts / single-rooms.ts   persistence + migration
│   │   └── planner-translations.ts  EN/DE strings
│   ├── hooks/              use-room-planner.ts puts the room editor together from use-history,
│   │                       use-item-moving, use-item-editing, use-room-openings and use-stage
│   └── types/planner.ts
├── tests/                  node:test files covering the lib modules (geometry,
│                           persistence, catalogs) and the static drawings
│                           (floor patterns, the room plan)
├── tests/e2e/              the browser tests, and data an earlier version wrote
├── docs/LEARNINGS.md       the geometry/rendering write-up — read before
│                           touching planner-math, hallway-shapes, src/scene
├── docs/*-PROPOSAL.md      the design write-ups for homes and sloped walls
├── public/models/          the .glb models the app loads; the raw Kenney kit
│                           they came from isn't in git (/resources/ is ignored)
├── todo.md, AUDIT.md       changelog + backlog ("Still open" near the end);
│                           the July 2026 codebase audit
├── server/                 the production server and the Census forwarder
└── Dockerfile
```

## Deploying

The image is Node and the built files (`Dockerfile`). The server answers every
address the app has with `index.html`, unknown ones with the same page and a
404, and missing files with a plain 404. Its Content-Security-Policy allows the
app's own origin only.

```bash
docker build -t planum . && docker run -d -p 3000:3000 --name planum planum
```

Work happens on `release`; `main` is parked. Every push to `release` runs
`.github/workflows/ci.yml` first (lint, types, unit tests, build, a smoke test
of the server; pull requests get the same), and only if it passes publishes a
multi-arch image to `ghcr.io/ewolution94/room-play-space:latest`, which the
Portainer stack on the NAS pulls (`deploy/portainer-stack.yml`, kept in sync
with the live one). A push to `release` is a production deploy.

Visits are counted by Census, the self-hosted, cookieless counter: the server
forwards `/_e.js` and `/_e` to it (`server/census.mjs`), and `/_f` for the feedback
button to Dashboard (`server/feedback.mjs`, `DASHBOARD_URL`), when `PLANUM_CENSUS` is
set, and does nothing otherwise. Layouts never leave the browser either way.

## What this deliberately doesn't do

- **No account, no backend, no sync.** Layouts live in your browser.
  Export/import JSON is the migration path, on purpose.
- **L/T/U rooms clamp slightly permissively.** Furniture is kept out of the
  notch, but an item big enough to bridge it corner to corner is accepted. A
  deliberate trade-off; see the comment on `clampPos` in `planner-math.ts`.
- **Phones are view-only; tablets edit.** A viewport under 600px on its short
  side (`lib/viewport.ts`) is a phone, in either orientation: the room editor
  and the floor overview let you look, pan and zoom but not edit, and the
  dashboard's create flows that need precise input (a room from scratch, the
  wizard, a new home, a file import) explain why instead of opening. "From
  example" still works. A tablet, portrait included, gets the full editor
  with the sidebar beside a narrower canvas and finger-sized handles. Editing
  a floor plan on a phone isn't a thing PLANUM pretends to do well.
