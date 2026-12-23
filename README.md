# TerraDrift

Interactive 3D world explorer, playable game studio, and embeddable Three.js character library built with React, Vite, TypeScript, and Three.js.

## Features

- **3D World Explorer (`/`)** — Explore procedural 3D scenes and photo-relief worlds live with WASD navigation.
- **Game Studio (`/game`)** — Playable car racing (with on-track chevrons, corner turn boards, and minimap directions) and 3D airplane flight mode.
- **Character Studio (`/character`)** — Preview, customize, spin, and export rigged 3D characters bundled into single CORS-ready JavaScript files.

## Bundled Characters

All characters live inside a single bundle—no separate `.js` file per character:

| ID | Name | Role | Highlights |
| --- | --- | --- | --- |
| `scout-bot` | Scout Bot | Jetpack Robot | Rounded visor helmet, chest compass emblem, twin-thruster jetpack with plasma plumes |
| `nova` | Nova | Aero Runner | Sculpted human proportions, skin/fabric/hair PBR textures, selectable `skinColor`, painted eyes, flowing ponytail, compact jetpack |

### Supported Animations

`idle` · `wave` · `walk` · `run` · `jump` · `fly` · `dance`

Both characters also include automatic eye blinking, cursor gaze tracking, click-to-greet reactions, real-time arm/torso self-collision clearance, jetpack thruster control via `setJetpack(active, thrust)`, and a visibility toggle (`showJetpack: false` or `setJetpackVisible(false)`) for civilian NPCs.

## Quick Start

```bash
npm install
npm run dev
```

Build both character bundles and the web app:

```bash
npm run build
```

Type-check:

```bash
npm run lint
```

## Using the Characters Externally

### 1. Three.js Game Integration (Player & NPCs)

Use `/character-module.js` to spawn characters directly inside your existing Three.js scene with no extra WebGL canvases:

```js
import { createCharacter } from 'https://<your-domain>/character-module.js';

// Main player avatar (jetpack enabled)
const player = createCharacter('nova', {
  bodyColor: '#2c3e55',
  accentColor: '#e15b64',
  visorColor: '#3d7a8a', // eye iris color on Nova
  skinColor: '#c68a5f',
  showJetpack: true,
});
scene.add(player.root);

// Civilian NPC (jetpack hidden & jump exhaust disabled)
const civilian = createCharacter('scout-bot', {
  showJetpack: false,
});
civilian.root.position.set(4, 0, -3);
civilian.setAction('walk');
scene.add(civilian.root);
// Toggle anytime at runtime: civilian.setJetpackVisible(true / false);

// Jetpack flight (hold Spacebar)
let jetpackOn = false;
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space') jetpackOn = true;
});
window.addEventListener('keyup', (e) => {
  if (e.code === 'Space') jetpackOn = false;
});

// Game loop
player.setAction(jetpackOn ? 'fly' : 'run');
player.setJetpack(jetpackOn, 1.0); // thrust 0..1.5 (works in any pose)
if (jetpackOn) player.root.position.y += 4.2 * delta;

player.update(delta, elapsed);
civilian.update(delta, elapsed);
```

### 2. Floating Website Overlay

Use the self-contained `/character.js` script to pin a character over any HTML page:

```html
<script
  src="https://<your-domain>/character.js"
  data-character="nova"
  data-position="bottom-right"
  data-size="210"
  data-body="#f1f5f9"
  data-accent="#f43f5e"
  data-visor="#38bdf8"
  data-action="idle"
  data-jetpack="true"
  defer
></script>
```

Set `data-jetpack="false"` to hide the jetpack on the floating overlay. For programmatic control, add `data-auto-mount="false"` and call `window.TerraCharacter.mount({ ... })`. Call `window.TerraCharacter.listCharacters()` to inspect all bundled characters.

## Deploying to Vercel

`vercel.json` is pre-configured to run `npm run build`, serve `dist/`, handle SPA routing, and expose `/character.js` and `/character-module.js` with `Access-Control-Allow-Origin: *` and `application/javascript` headers.
