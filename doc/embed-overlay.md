# Embedding on Any Website (Overlay or Div)

When I just want to pin a character on a normal HTML page—no Three.js setup needed—I use `/character.js`. It's completely self-contained and exposes `window.TerraCharacter`.

## 1. Easiest Way: One `<script>` Tag

Paste this right before `</body>`:

```html
<script
  src="https://terra-drift-characters-iota.vercel.app/character.js"
  data-character="nova"
  data-position="bottom-right"
  data-size="210"
  data-body="#2c3e55"
  data-accent="#e15b64"
  data-visor="#3d7a8a"
  data-skin="#c68a5f"
  data-action="idle"
  data-jetpack="true"
  defer
></script>
```

### Supported `data-*` Attributes

| Attribute | Default | What It Does |
| --- | --- | --- |
| `data-auto-mount` | `"true"` | Set `"false"` if I want to mount it myself via JavaScript. |
| `data-character` | `"scout-bot"` | Which bundled character to load (`"scout-bot"` or `"nova"`). |
| `data-mount` | none | CSS selector (like `"#hero-box"`) to embed inside an element instead of floating. |
| `data-position` | `"bottom-right"` | Corner when floating: `"bottom-right"` or `"bottom-left"`. |
| `data-size` | `210` | Width in pixels (height scales to `width * 1.15`). |
| `data-body` | character default | Primary color (jacket on Nova, armor on Scout Bot). |
| `data-accent` | character default | Secondary color (trim on Nova, accent/exhaust on Scout Bot). |
| `data-visor` | character default | Eye iris color on Nova, visor color on Scout Bot. |
| `data-skin` | `"#c68a5f"` (Nova) | Skin tone hex for human characters. |
| `data-action` | `"idle"` | Starting animation (`idle`, `wave`, `walk`, `run`, `jump`, `fly`, `dance`). |
| `data-jetpack` | `"true"` | Set `"false"` to hide the jetpack and disable jump/fly exhaust flames. |
| `data-track-cursor` | `"true"` | Set `"false"` to turn off cursor head/eye tracking. |

## 2. Programmatic Control (`window.TerraCharacter`)

If I want full control over where it mounts or want to trigger animations from buttons, I opt out of auto-mounting:

```html
<div id="my-character"></div>

<script
  src="https://terra-drift-characters-iota.vercel.app/character.js"
  data-auto-mount="false"
  defer
></script>

<script>
  window.addEventListener('DOMContentLoaded', () => {
    const hero = window.TerraCharacter.mount({
      character: 'nova',
      container: '#my-character', // omit or set floating: true to pin to a corner
      width: 220,
      height: 253,
      bodyColor: '#2c3e55',
      accentColor: '#e15b64',
      visorColor: '#3d7a8a',
      skinColor: '#c68a5f',
      showJetpack: true,
      action: 'idle',
      trackCursor: true,
      onClick: (ctrl) => {
        console.log('Character clicked!', ctrl);
      },
    });

    // Things I can call later:
    hero.setAction('dance');
    hero.setJetpack(true, 1.0);
    hero.setJetpackVisible(false); // hide pack & exhaust
    hero.setColors({ bodyColor: '#6f8f82', accentColor: '#f59e0b' });
    hero.lookAt(0.4, 0.1);
    hero.setSize(280, 322);
    hero.wave();
    // hero.destroy(); // cleans up the WebGL context & DOM node
  });
</script>
```

### Other Helpers on `window.TerraCharacter`

- `window.TerraCharacter.listCharacters()` — Returns metadata and defaults for every character bundled in the file.
- `window.TerraCharacter.createRig(options)` — Builds a raw rig directly (no wrapper canvas) if I'm already using `window.TerraCharacter.THREE`.
- `window.TerraCharacter.destroyAll()` — Disposes and removes all mounted overlay widgets on the page.
- `window.TerraCharacter.THREE` — Exposes the bundled Three.js namespace if I need it.
- `window.TerraCharacter.version` — Current bundle version string (`"1.1.0"`).

Users can drag the character left/right to spin it and click it to make it greet/wave.
