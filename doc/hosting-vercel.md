# Hosting on GitHub & Vercel

I host this repo on Vercel so my game and other sites can load `/character.js` and `/character-module.js` cleanly over HTTPS with proper CORS headers.

## Where the Built JS Files Live

Running `npm run build` runs two steps:

1. `npm run build:character` — Uses `esbuild` to bundle all registered characters into:
   - `public/character.js` (self-contained IIFE overlay script)
   - `public/character-module.js` (lightweight ESM module for Three.js games, with `three` externalized)
2. `vite build` — Builds the web app into `dist/` and copies everything in `public/` right into `dist/`.

The `public/` folder is **not** gitignored, so the prebuilt `character.js` and `character-module.js` files are already there when I push to GitHub. Vercel also rebuilds them automatically whenever it runs `npm run build`.

## What `vercel.json` Handles

- **Build command:** `npm run build`
- **Output directory:** `dist`
- **CORS & MIME headers** on `/character.js` and `/character-module.js`:
  - `Access-Control-Allow-Origin: *`
  - `Access-Control-Allow-Methods: GET, OPTIONS`
  - `Content-Type: application/javascript; charset=utf-8`
  - `Cache-Control: public, max-age=300, must-revalidate`
- **SPA rewrites:** Routes app pages (`/`, `/game`, `/character`) to `/index.html` while leaving `/character.js`, `/character-module.js`, and asset folders untouched so the scripts always return JavaScript instead of HTML.

## Quick Deploy Checklist

1. Make sure my latest edits look right locally:
   ```bash
   npm run lint
   npm run build
   ```
2. Commit and push to GitHub (this includes `public/character.js` and `public/character-module.js`).
3. Import the GitHub repo in Vercel—it picks up `vercel.json` automatically with no extra settings needed.
4. Once deployed, confirm both files load directly as JavaScript:
   - `https://terra-drift-characters-iota.vercel.app/character.js`
   - `https://terra-drift-characters-iota.vercel.app/character-module.js`
5. Drop that URL into my game or webpage snippets (if I update a character later and redeploy, browsers refresh it after the 5-minute cache window or a hard refresh).

## If Something Doesn't Load in My Game

- Make sure my game is importing **`/character-module.js`** (not `/character.js`) when using `import { createCharacter } from '...'`.
- Check that my game already provides `three` (since `character-module.js` keeps `three` external to avoid duplicate Three.js instances).
- If a newly added file returns HTML locally in dev mode, restart the dev server so Vite picks it up from `public/`.
