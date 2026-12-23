# My TerraDrift Docs & Notes

I put all my instructions and personal notes for TerraDrift here so everything is easy to find whenever I come back to this repo or plug these characters into a game.

## Guides

1. **[Game Integration](./game-integration.md)** — How I load `/character-module.js` directly inside my Three.js game, spawn the main player with a jetpack, duplicate characters as civilians with the jetpack hidden, wire up controls, and update everything in the game loop.
2. **[Website Overlay Embed](./embed-overlay.md)** — How I drop `/character.js` onto any HTML page with a single `<script>` tag, tweak it with `data-*` attributes, or control it from JavaScript with `window.TerraCharacter`.
3. **[Characters, API & Rig Notes](./api-and-characters.md)** — Full list of my bundled characters (`scout-bot` and `nova`), default colors, skin tone swatches, animations, options, rig methods, how I add a new character to the same single bundle, and the axis/kinematics conventions I use so animations don't break.
4. **[Hosting on GitHub & Vercel](./hosting-vercel.md)** — How the single `.js` bundles get built into `public/`, why I keep them committed or rebuilt on Vercel, and how CORS is set up in `vercel.json`.

## Quick Reminder of the Two Bundles

| File | Format | When I Use It |
| --- | --- | --- |
| `/character-module.js` | ES Module (`three` external) | Inside my own Three.js game—shares my existing scene and renderer with zero extra WebGL canvases. |
| `/character.js` | Self-contained IIFE (`window.TerraCharacter`) | On any normal webpage as a floating widget or mounted inside a `<div>`. |

Both files contain **every** character registered in `src/lib/characterRegistry.ts`, so adding a new character never creates extra `.js` files to load.
