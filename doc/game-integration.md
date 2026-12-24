# Using My Characters Inside a Three.js Game

When I want to drop my characters straight into a Three.js game (with no extra WebGL canvases), I import `/character-module.js` from my deployed Vercel URL. It keeps `three` external, so it uses the game's own Three.js instance and scene lighting.

## 1. Import the Module

```js
import { createCharacter } from 'https://terra-drift-characters-iota.vercel.app/character-module.js';
```

I can also pass a `maxAnisotropy` value as the third argument (defaults to `4`) to match my renderer:

```js
const maxAniso = renderer.capabilities.getMaxAnisotropy();
const player = createCharacter('nova', { showJetpack: true }, maxAniso);
```

## 2. Spawn the Main Player (With Jetpack)

Only my main player wears and fires the jetpack:

```js
const player = createCharacter('nova', {
  bodyColor: '#2c3e55',  // jacket on Nova, armor on Scout Bot
  accentColor: '#e15b64', // trim on Nova, accents on Scout Bot
  visorColor: '#3d7a8a',  // eye iris color on Nova, visor glow on Scout Bot
  skinColor: '#c68a5f',   // used on human characters like Nova
  showJetpack: true,      // default is true
});

player.root.position.set(0, 0, 0);
scene.add(player.root);
```

## 3. Duplicate Characters as Civilian NPCs (Jetpack Hidden)

To reuse the exact same characters as civilians walking around without giving them jetpacks, I set `showJetpack: false`. That hides the jetpack mesh **and** disables all automatic jump/fly exhaust flames on that copy.

```js
const civilians = [];

const spots = [
  { id: 'nova', x: 4, z: -3, body: '#6f8f82', accent: '#f59e0b', skin: '#e0ae8b', action: 'walk' },
  { id: 'scout-bot', x: -5, z: 2, body: '#e2e8f0', accent: '#0d9488', action: 'idle' },
  { id: 'nova', x: 2, z: 6, body: '#334155', accent: '#e15b64', skin: '#a56942', action: 'wave' },
];

for (const s of spots) {
  const npc = createCharacter(s.id, {
    bodyColor: s.body,
    accentColor: s.accent,
    skinColor: s.skin,
    showJetpack: false,
  });
  npc.root.position.set(s.x, 0, s.z);
  npc.setAction(s.action);
  scene.add(npc.root);
  civilians.push(npc);
}
```

If I ever want to equip or remove a jetpack mid-game (like when picking up an item), I toggle it directly:

```js
player.setJetpackVisible(false); // hides pack & stops flames immediately
player.setJetpackVisible(true);  // brings it back
```

## 4. Hook Up Jetpack Controls

```js
let jetpackOn = false;

window.addEventListener('keydown', (e) => {
  if (e.code === 'Space') jetpackOn = true;
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'Space') jetpackOn = false;
});
```

## 5. Update Every Frame in My Game Loop

`update(delta, elapsed, reducedMotion?)` expects `delta` in seconds (clamped gently—around `<= 0.05` is ideal) and `elapsed` total seconds.

```js
let elapsed = 0;

function animate(now) {
  requestAnimationFrame(animate);

  const delta = Math.min(clock.getDelta(), 0.05);
  elapsed += delta;

  // Player movement & jetpack
  if (jetpackOn) {
    player.setAction('fly');
    player.setJetpack(true, 1.0); // thrust range: 0 to 1.5
    player.root.position.y += 4.2 * delta;
  } else {
    player.setAction(isMoving ? (isSprinting ? 'run' : 'walk') : 'idle');
    player.setJetpack(false);
  }

  player.update(delta, elapsed);

  // Update all civilians
  for (const npc of civilians) {
    npc.update(delta, elapsed);
  }

  renderer.render(scene, camera);
}
```

A quick thing to remember: `setJetpack(true, thrust)` fires the thrusters during *any* pose (so I can boost while running or idling too), as long as the character's jetpack is visible. On civilians with `showJetpack: false`, calling `setJetpack(true)` won't show any flames.

## 6. Extra Touches I Can Use in-Game

- **Head/eye look target:** `player.setLookTarget(nx, ny)` (roughly `-1` to `1`) makes the character glance toward something.
- **Click/interact reaction:** `npc.triggerReaction()` plays a friendly greet/wave reaction.
- **Live recoloring:** `npc.setColors({ bodyColor, accentColor, visorColor, skinColor })` changes colors without rebuilding the mesh.
- **Cleaning up:** When despawning an NPC or switching levels, remove `npc.root` from the scene and call `npc.dispose()` to free its geometries, materials, and textures.
- **Check what's bundled:** I can inspect `CHARACTER_REGISTRY` or call `getCharacterSpec('nova')` from the same module import if I want default colors or metadata.

## 7. Quick Notes on Lighting & Ground

- The characters stand cleanly at `y = 0` (sneakers/boots flush on the floor) and face forward along `+Z`.
- I include a subtle `shadowPlane` mesh under each character; if my game already casts real ground shadows, I can leave it as-is or hide it with `rig.shadowPlane.visible = false`.
- A hemisphere light plus one warm key light and one cool rim light brings out the skin sheen and armor bevels best.
