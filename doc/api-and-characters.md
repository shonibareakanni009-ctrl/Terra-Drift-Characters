# Characters, API Reference & My Rig Notes

Here's the reference I keep for every character option, animation, method, and the coordinate rules I follow when tweaking poses or adding new characters.

## Bundled Characters

Registered inside `src/lib/characterRegistry.ts`:

### `scout-bot` — Scout Bot (Jetpack Robot)
- **Defaults:** `bodyColor: '#e2e8f0'`, `accentColor: '#f59e0b'`, `visorColor: '#38bdf8'`
- **Features:** Rounded visor helmet, antenna, chest compass emblem, beveled twin-thruster jetpack with domed fuel tanks and shock-ring plasma plumes, articulated mech hands, double-peak knee stride, and ankle roll.
- **Jump note:** I kept his arms relaxed down at his sides when jumping (with a small natural balance sway and a short jetpack lift-off burst if the jetpack is visible).

### `nova` — Nova (Aero Runner)
- **Defaults:** `bodyColor: '#2c3e55'`, `accentColor: '#e15b64'`, `visorColor: '#3d7a8a'` (eyes), `skinColor: '#c68a5f'`
- **Features:** Human-proportioned head and body, procedural skin/fabric/hair bump and roughness maps with subtle skin sheen, painted radial iris eyes with catchlights, ears with hoop earrings, curved hair cap + swept bangs + swaying ponytail, articulated human hands with sculpted palms and nails, tapered legs and sneakers flush at `y = 0`, and a compact aero jetpack.

### City & Harbor Job Characters (default `showJetpack: false`)

All 10 share the r128-safe builder in `src/lib/jobCharacters.ts`—so they load cleanly as civilians without jetpacks, and I can still pass `showJetpack: true` or call `setJetpackVisible(true)` anytime:

| ID | Role | Hat / Prop |
| --- | --- | --- |
| `dock-worker` | Harbor Crew | Hard hat, hi-vis vest, radio |
| `captain` | Harbor Officer | White peaked cap, epaulets, badge |
| `chef` | Street Cook | Chef toque, neckerchief, apron, spatula |
| `medic` | City Paramedic | Med bag, red cross badge, clipboard |
| `police` | Patrol Police | Patrol cap, silver badge, radio |
| `firefighter` | Fire Rescue | Wide-brim rescue helmet, turnout coat |
| `mechanic` | Boat & Auto Tech | Backward cap with goggles, apron, wrench |
| `courier` | Express Delivery | Cycling cap, headphones, delivery box |
| `barista` | Café Staff | Knit beanie, canvas apron, coffee cup |
| `scientist` | Marine Research | White lab coat, glasses, glowing tablet |

### Skin Tone Swatches I Use in the Studio (Nova)

| Name | Hex |
| --- | --- |
| Porcelain | `#f0cab2` |
| Warm Beige | `#e0ae8b` |
| Honey Tan (default) | `#c68a5f` |
| Caramel | `#a56942` |
| Deep Espresso | `#6e4128` |

## Animations (`CharacterAction`)

All 7 work on every character:

- `'idle'` — Breathing, subtle sway, relaxed fingers, automatic blinking
- `'wave'` — Friendly raised-hand wave with open splayed fingers
- `'walk'` — Natural double-peak knee stride, heel-strike to toe-off ankle roll, opposite arm swing
- `'run'` — Forward lean, higher knee lift, curled sprint hands, ponytail/antenna lag
- `'jump'` — Hop arc with bent knees and arms low at sides; fires a short jetpack pulse only when `showJetpack` is enabled
- `'fly'` — Hover tilt, arms flared out for balance, steady jetpack plumes when visible
- `'dance'` — Upbeat bounce, hip/torso twist, alternating arm rhythm

## `CharacterOptions`

```ts
interface CharacterOptions {
  bodyColor?: string;    // jacket (Nova) or armor (Scout Bot)
  accentColor?: string;  // trim/plumes (Nova) or accent/plumes (Scout Bot)
  visorColor?: string;   // iris color (Nova) or visor glow (Scout Bot)
  skinColor?: string;    // skin tone (human characters)
  showJetpack?: boolean; // default true; false hides pack & disables plumes
  isSoftwareGl?: boolean;
}
```

## `BrowserCharacterRig` Methods & Key Nodes

Returned by `createCharacter(...)` and `window.TerraCharacter.createRig(...)`:

- `root` — Top-level `THREE.Group` to add to my scene
- `bodyPivot`, `headPivot`, `jetpackGroup`, `antennaPivot` (ponytail pivot on Nova)
- `leftArmPivot`, `leftForearmPivot`, `rightArmPivot`, `rightForearmPivot`
- `leftLegPivot`, `leftCalfPivot`, `rightLegPivot`, `rightCalfPivot`
- `leftEye`, `rightEye`, `shadowPlane`
- `setAction(action)` / `getAction()`
- `setJetpack(active, thrust?)` — `thrust` clamped to `0..1.5`
- `setJetpackVisible(visible)` — shows/hides `jetpackGroup` and zeroes flames immediately when hidden
- `setColors({ bodyColor?, accentColor?, visorColor?, skinColor? })`
- `setLookTarget(nx, ny)` — cursor/point gaze tracking
- `triggerReaction()` — triggers a quick greeting reaction
- `update(delta, elapsed, reducedMotion?)`
- `dispose()` — frees geometries, materials, and canvas textures

## How I Add a New Character (Still One Single `.js` File)

1. Create a new builder in `src/lib/` that returns `BrowserCharacterRig` (I reuse `createArticulatedHand`, `updateArticulatedHand`, and `computeBiomechStride` from `src/lib/characterKinematics.ts`).
2. Add a `showJetpack` check (`options.showJetpack !== false`) and `setJetpackVisible` so civilians can hide its pack too.
3. Register it in `CHARACTER_REGISTRY` inside `src/lib/characterRegistry.ts` with a unique `id`, name, role, default colors, and factory function.
4. Run `npm run build` (or `npm run build:character`)—both `public/character.js` and `public/character-module.js` automatically include it, and the Character Studio picker shows it right away.

## My Rig & Axis Notes (So I Don't Break Poses Later)

Characters face **`+Z`** in right-handed Three.js space:
- **Left arm (`side = -1`):** outward/up rotates negative `Z` (`-Z`).
- **Right arm (`side = +1`):** outward/up rotates positive `Z` (`+Z`).
- **Forward arm swing / elbow bend / finger curl:** negative `X` (`-X`).
- **Backward knee bend:** positive `X` (`+X`).
- **Fingernails / dorsal mech tips:** placed at `-Z` so they face outward when fingers curl inward toward the palm (`+Z`).
- **Ankle pitch:** heel-strike (forward leg) uses negative `X` (toes up); toe-off (trailing leg) uses positive `X` (toes down).
