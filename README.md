# Hostler

**Live site:** https://3d-yard-management.vercel.app/

Interactive scroll-driven 3D truck yard operations website — from highway check-in through overhead gate OCR and yard routing to dock door 15 — paired with a live dispatch board and monthly time-saved calculator.

![Hostler 3D yard preview](public/img/og-hostler.jpg)

## Features

- **Scroll-driven 3D yard film** built procedurally in Three.js with no external model downloads: highway approach, automated gate scan, overhead pull-ahead and reverse-in route, and dock turnaround at Door 15.
- **Projected 3D anchor pins** locked in screen space to the truck's license plate, unit number, rear seal, tandem axle, and assigned dock door.
- **Live dispatch board** with tab filters (`All`, `Inbound`, `Docked`, `Flagged`), row selection drawer, door assignment, seal flagging, OCR review override, dwell alert threshold, and `Spotter auto-route`.
- **Sticky three-state workflow panel**, **interactive ROI calculator**, staggered capabilities grid, accessible FAQ accordion, and demo booking preview.
- **Accessibility & performance tuned:** single local variable `Archivo` font (`33 kB`), shadow map redraw gating, `prefers-reduced-motion` support, WebGL fallback, and Lighthouse 100 Accessibility / Best Practices / SEO.

## Tech Stack

- **Three.js** (`^0.188.0`) — procedural 3D truck, trailers, gate portal, dock building, sky dome, and shadows
- **Vite** (`^8.4.6`) — dev server and chunked production build (`three` split for long-term caching)
- **Vanilla HTML / CSS / ES Modules** — zero framework overhead
- **Playwright Core** — headless smoke verification

## Local Setup

```bash
npm install
npm run dev
```

Open `http://localhost:5173/` (or `npm run dev -- --port 5199 --strictPort` to match `.claude/launch.json`).

### Scripts

- `npm run dev` — start the Vite dev server
- `npm run build` — build production output into `dist/` (with `three` split into its own chunk)
- `npm run preview` — preview the production build locally
- `npm test` — run headless Playwright smoke checks against `http://localhost:5199/` (override with `TEST_URL`)

## Deployment (Vercel)

Configured via [`vercel.json`](vercel.json) with immutable caching for `/assets/`, stale-while-revalidate caching for `/fonts/` and `/img/`, security headers, and no catch-all SPA rewrite so `/robots.txt` and missing paths return true HTTP statuses. Social preview metadata (`og:url`, `og:image`, `twitter:image`, and canonical link) points to `https://3d-yard-management.vercel.app/`.

## Architecture

- [`index.html`](index.html) — semantic layout, Open Graph metadata, inline SVG favicon
- [`src/main.js`](src/main.js) — scroll progress orchestration, projected pin updates, dispatch board state, ROI math, form validation, WebGL fallback
- [`src/styles.css`](src/styles.css) — design tokens, responsive layout, custom easing transitions, reduced-motion handling
- [`src/scene.js`](src/scene.js) — Three.js yard scene, procedural asphalt texture, camera cuts, shadow-map gating, and resource disposal
- [`src/truck.js`](src/truck.js) — procedural tractor, trailer, wheel, and instanced parked-trailer geometry
- [`tests/smoke.mjs`](tests/smoke.mjs) — automated UI and calculation checks
