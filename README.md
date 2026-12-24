# TerraDrift

I built TerraDrift as my 3D sandbox and character toolkit—it runs in React, Vite, TypeScript, and Three.js. It started as a scene explorer, grew a playable game studio, and now also bundles all of my rigged 3D characters into single JavaScript files that I can host on Vercel and drop straight into my own games and websites.

All the step-by-step usage notes live in [`/doc`](./doc/README.md).

## What's Inside

- **3D World Explorer (`/`)** — Describe a scene or upload a photo and walk around it live with `WASD`.
- **Game Studio (`/game`)** — My playable car racing demo (with track chevrons, corner markers, and a minimap) plus a 3D airplane flight mode.
- **Character Studio (`/character`)** — Preview my characters, spin them around, test animations, swap colors/skin tones, toggle the jetpack on or off, and copy ready-to-paste embed snippets.

## My Characters

All 12 characters are bundled into the exact same `.js` files so I don't have to manage separate scripts for each one:

| ID | Name | Role | Default Jetpack | Notes |
| --- | --- | --- | --- | --- |
| `scout-bot` | Scout Bot | Jetpack Robot | On | Rounded visor helmet, chest emblem, twin-thruster jetpack |
| `nova` | Nova | Aero Runner | On | Sculpted human proportions, PBR skin/fabric/hair textures, ponytail |
| `dock-worker` | Dock Worker | Harbor Crew | Off | Hi-vis vest, reflective stripes, yellow hard hat, radio |
| `captain` | Captain | Harbor Officer | Off | Navy coat, gold epaulets, officer peaked cap, badge |
| `chef` | Chef | Street Cook | Off | Chef whites, neckerchief, apron, tall toque, spatula |
| `medic` | Medic | City Paramedic | Off | Teal responder suit, red cross, med bag, clipboard |
| `police` | Officer | Patrol Police | Off | Navy uniform, silver badge, peaked patrol cap, radio |
| `firefighter` | Firefighter | Fire Rescue | Off | Turnout coat, reflective stripes, red rescue helmet |
| `mechanic` | Mechanic | Boat & Auto Tech | Off | Coveralls, apron, backward cap with goggles, wrench |
| `courier` | Courier | Express Delivery | Off | Windbreaker, headphones, cycling cap, delivery box |
| `barista` | Barista | Café Staff | Off | Brown canvas apron, knit beanie, takeaway coffee cup |
| `scientist` | Scientist | Marine Research | Off | White lab coat, glasses, ID badge, glowing tablet |

Animations included on every character: `idle`, `wave`, `walk`, `run`, `jump`, `fly`, and `dance`.

They also blink on their own, follow the cursor with their gaze, react when clicked, keep their arms from clipping into the torso, have articulated hands and bending knees/ankles, and let me hide the jetpack (`showJetpack: false`) so I can reuse them as civilians.

## Running It Locally

```bash
npm install
npm run dev
```

Build both single-file character bundles (`public/character.js` and `public/character-module.js`) and the web app:

```bash
npm run build
```

If I only want to rebuild the character bundles:

```bash
npm run build:character
```

Type-check:

```bash
npm run lint
```

## Quick Game Snippet

```js
import { createCharacter } from 'https://terra-drift-characters-iota.vercel.app/character-module.js';

// Main player (jetpack on)
const player = createCharacter('nova', {
  bodyColor: '#2c3e55',
  accentColor: '#e15b64',
  visorColor: '#3d7a8a', // eye iris color on Nova
  skinColor: '#c68a5f',
  showJetpack: true,
});
scene.add(player.root);

// Civilian NPC (same rig, jetpack hidden + no jump exhaust)
const civilian = createCharacter('scout-bot', {
  showJetpack: false,
});
civilian.root.position.set(4, 0, -3);
civilian.setAction('walk');
scene.add(civilian.root);

// Inside my game loop
player.update(delta, elapsed);
civilian.update(delta, elapsed);
```

## Docs

- [`doc/README.md`](./doc/README.md) — Index of all my guides and notes
- [`doc/game-integration.md`](./doc/game-integration.md) — Using `/character-module.js` inside a Three.js game (player, civilians, jetpack controls)
- [`doc/embed-overlay.md`](./doc/embed-overlay.md) — Dropping `/character.js` onto any normal website
- [`doc/api-and-characters.md`](./doc/api-and-characters.md) — Characters, defaults, animations, options, rig methods, and how I add new characters
- [`doc/hosting-vercel.md`](./doc/hosting-vercel.md) — GitHub + Vercel hosting notes and CORS setup
