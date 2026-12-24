import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
  BookOpen,
  Check,
  Code2,
  Copy,
  ExternalLink,
  Gamepad2,
  Globe,
  Rocket,
  Sparkles,
} from 'lucide-react';

type DocSectionId =
  | 'overview'
  | 'game-integration'
  | 'embed-overlay'
  | 'api-and-characters'
  | 'hosting-vercel';

interface DocsViewProps {
  onOpenCharacterStudio: () => void;
  copyAllSignal?: number;
  onCopyAllDone?: (copied: boolean) => void;
}

const SECTIONS: Array<{
  id: DocSectionId;
  label: string;
  icon: React.FC<{className?: string}>;
}> = [
  {id: 'overview', label: 'Overview', icon: BookOpen},
  {id: 'game-integration', label: 'Game Integration', icon: Gamepad2},
  {id: 'embed-overlay', label: 'Website Overlay', icon: Globe},
  {id: 'api-and-characters', label: 'Characters & API', icon: Sparkles},
  {id: 'hosting-vercel', label: 'GitHub & Vercel', icon: Rocket},
];

function getInitialSection(): DocSectionId {
  const path = window.location.pathname;
  if (path.includes('/doc/game')) return 'game-integration';
  if (path.includes('/doc/embed') || path.includes('/doc/overlay')) return 'embed-overlay';
  if (path.includes('/doc/api') || path.includes('/doc/characters')) return 'api-and-characters';
  if (path.includes('/doc/hosting') || path.includes('/doc/vercel')) return 'hosting-vercel';
  return 'overview';
}

export function DocsView({
  onOpenCharacterStudio,
  copyAllSignal = 0,
  onCopyAllDone,
}: DocsViewProps) {
  const [active, setActive] = useState<DocSectionId>(() => getInitialSection());
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const origin = 'https://terra-drift-characters-iota.vercel.app';

  const handleSelect = useCallback((id: DocSectionId) => {
    setActive(id);
    const nextPath = id === 'overview' ? '/doc' : `/doc/${id}`;
    if (window.location.pathname !== nextPath) {
      window.history.pushState(null, '', nextPath);
    }
    window.scrollTo({top: 0, behavior: 'smooth'});
  }, []);

  const copyToClipboard = useCallback(async (text: string): Promise<boolean> => {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', 'true');
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        ta.style.top = '0';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(ta);
        return ok;
      } catch {
        return false;
      }
    }
  }, []);

  const handleCopy = useCallback(
    async (key: string, value: string) => {
      const ok = await copyToClipboard(value);
      if (!ok) return;
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1800);
    },
    [copyToClipboard],
  );

  const CodeBlock = ({
    id,
    title,
    code,
  }: {
    id: string;
    title: string;
    code: string;
  }) => (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300">
          <Code2 className="h-3.5 w-3.5 text-amber-400" />
          {title}
        </span>
        <button
          type="button"
          onClick={() => void handleCopy(id, code)}
          className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[#11151B] px-2.5 py-1 text-[11px] font-medium text-slate-300 transition-colors hover:border-white/25 hover:text-white whitespace-nowrap shrink-0"
        >
          {copiedKey === id ? (
            <>
              <Check className="h-3 w-3 text-emerald-400" />
              Copied
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" />
              Copy
            </>
          )}
        </button>
      </div>
      <pre className="overflow-x-auto rounded-xl border border-white/10 bg-[#0d1117] p-4 font-mono text-xs leading-relaxed text-slate-200">
        {code}
      </pre>
    </div>
  );

  const gameImportSnippet = `import { createCharacter } from '${origin}/character-module.js';

// Match my renderer anisotropy (optional, defaults to 4)
const maxAniso = renderer.capabilities.getMaxAnisotropy();`;

  const playerSnippet = `// Main player (jetpack enabled)
const player = createCharacter(
  'nova',
  {
    bodyColor: '#2c3e55',  // jacket on Nova, armor on Scout Bot
    accentColor: '#e15b64', // trim on Nova, accents on Scout Bot
    visorColor: '#3d7a8a',  // eye iris color on Nova, visor glow on Scout Bot
    skinColor: '#c68a5f',   // skin tone (human characters like Nova)
    showJetpack: true,      // default is true
  },
  maxAniso,
);

player.root.position.set(0, 0, 0);
scene.add(player.root);`;

  const civilianSnippet = `// Duplicate the same characters as civilian NPCs (jetpack hidden)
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
    showJetpack: false, // hides jetpack & disables jump/fly exhaust flames
  });
  npc.root.position.set(s.x, 0, s.z);
  npc.setAction(s.action);
  scene.add(npc.root);
  civilians.push(npc);
}

// Toggle anytime mid-game (e.g. player picks up a jetpack)
player.setJetpackVisible(false);
player.setJetpackVisible(true);`;

  const loopSnippet = `let jetpackOn = false;
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space') jetpackOn = true;
});
window.addEventListener('keyup', (e) => {
  if (e.code === 'Space') jetpackOn = false;
});

let elapsed = 0;
function animate() {
  requestAnimationFrame(animate);
  const delta = Math.min(clock.getDelta(), 0.05);
  elapsed += delta;

  if (jetpackOn) {
    player.setAction('fly');
    player.setJetpack(true, 1.0); // thrust range: 0..1.5
    player.root.position.y += 4.2 * delta;
  } else {
    player.setAction(isMoving ? (isSprinting ? 'run' : 'walk') : 'idle');
    player.setJetpack(false);
  }

  player.update(delta, elapsed);
  for (const npc of civilians) {
    npc.update(delta, elapsed);
  }

  renderer.render(scene, camera);
}`;

  const overlayTagSnippet = `<script
  src="${origin}/character.js"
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
></script>`;

  const overlayApiSnippet = `<div id="my-character"></div>

<script
  src="${origin}/character.js"
  data-auto-mount="false"
  defer
></script>

<script>
  window.addEventListener('DOMContentLoaded', () => {
    const hero = window.TerraCharacter.mount({
      character: 'nova',
      container: '#my-character', // omit or set floating: true for a corner pin
      width: 220,
      height: 253,
      bodyColor: '#2c3e55',
      accentColor: '#e15b64',
      visorColor: '#3d7a8a',
      skinColor: '#c68a5f',
      showJetpack: true,
      action: 'idle',
      trackCursor: true,
    });

    hero.setAction('dance');
    hero.setJetpack(true, 1.0);
    hero.setJetpackVisible(false);
    hero.setColors({ bodyColor: '#6f8f82', accentColor: '#f59e0b' });
    hero.lookAt(0.4, 0.1);
    hero.wave();
  });
</script>`;

  const sectionMarkdown = useMemo<Record<DocSectionId, string>>(
    () => ({
      overview: `# How I Use TerraDrift

I built TerraDrift as my 3D sandbox and character toolkit in React, Vite, TypeScript, and Three.js.

## The Two Bundles

- **\`/character-module.js\`** — ES Module (\`three\` external). I use this inside my own Three.js game so characters share my existing scene and lighting with zero extra WebGL canvases.
- **\`/character.js\`** — Self-contained script (\`window.TerraCharacter\`). I use this on any normal webpage as a floating widget or mounted inside a \`<div>\`.

Both files bundle every character registered in \`src/lib/characterRegistry.ts\` (\`scout-bot\` and \`nova\`), so I never have to manage separate scripts per character.`,

      'game-integration': `# Using My Characters Inside a Three.js Game

## 1. Import the Module

\`\`\`js
${gameImportSnippet}
\`\`\`

## 2. Spawn the Main Player (With Jetpack)

\`\`\`js
${playerSnippet}
\`\`\`

## 3. Duplicate Characters as Civilian NPCs (Jetpack Hidden)

\`\`\`js
${civilianSnippet}
\`\`\`

## 4. Controls & Game Loop Update

\`\`\`js
${loopSnippet}
\`\`\`

## Extra Notes

- \`setJetpack(true, thrust)\` fires the thrusters during any pose as long as the character's jetpack is visible. On civilians with \`showJetpack: false\`, no flames ever appear.
- Characters stand flush at \`y = 0\` and face forward along \`+Z\`. If my game casts real shadows, I can hide the built-in ground disc with \`rig.shadowPlane.visible = false\`.
- Call \`npc.setLookTarget(nx, ny)\` for gaze tracking, \`npc.triggerReaction()\` for a friendly wave, and \`npc.dispose()\` when despawning.`,

      'embed-overlay': `# Embedding on Any Website

For a regular webpage with no Three.js setup, I drop in \`/character.js\`. Users can drag to spin the character and click it to trigger a wave.

## One-line Floating Overlay Script Tag

\`\`\`html
${overlayTagSnippet}
\`\`\`

### Supported Attributes

- \`data-character\` (default \`"scout-bot"\`) — Any of the 12 bundled IDs (\`scout-bot\`, \`nova\`, \`dock-worker\`, \`captain\`, \`chef\`, \`medic\`, \`police\`, \`firefighter\`, \`mechanic\`, \`courier\`, \`barista\`, \`scientist\`).
- \`data-jetpack\` (default \`"true"\`) — Set \`"false"\` to hide the jetpack and exhaust.
- \`data-skin\` (default \`"#c68a5f"\`) — Skin tone hex for human characters like Nova.
- \`data-action\` (default \`"idle"\`) — \`idle\`, \`wave\`, \`walk\`, \`run\`, \`jump\`, \`fly\`, or \`dance\`.
- \`data-position\` / \`data-size\` (default \`bottom-right\` / \`210\`) — Corner and width in pixels.
- \`data-auto-mount\` (default \`"true"\`) — Set \`"false"\` to mount manually with JS.

## Programmatic Control (window.TerraCharacter)

\`\`\`html
${overlayApiSnippet}
\`\`\``,

      'api-and-characters': `# Characters, API & My Rig Notes

## Bundled Characters (12 Total in One File)

### scout-bot · Scout Bot
- Defaults: \`#e2e8f0\` armor · \`#f59e0b\` accent · \`#38bdf8\` visor
- Rounded visor helmet, antenna, chest compass emblem, twin-thruster jetpack with plasma plumes, articulated mech hands, double-peak knee stride, and ankle roll. Arms stay relaxed down at his sides during jumps.

### nova · Nova
- Defaults: \`#2c3e55\` jacket · \`#e15b64\` trim · \`#3d7a8a\` eyes · \`#c68a5f\` skin
- Human proportions with procedural skin/fabric/hair textures and sheen, painted radial iris eyes, earrings, curved hair cap with swaying ponytail, articulated hands with nails, sneakers flush at \`y = 0\`, and a compact aero jetpack.

### City & Harbor Job Characters (default \`showJetpack: false\`)
- \`dock-worker\` — Harbor Crew (hard hat, hi-vis vest, radio)
- \`captain\` — Harbor Officer (white peaked cap, navy coat, epaulets, badge)
- \`chef\` — Street Cook (toque, neckerchief, apron, spatula)
- \`medic\` — City Paramedic (teal suit, red cross, med bag, clipboard)
- \`police\` — Patrol Police (patrol cap, silver badge, radio)
- \`firefighter\` — Fire Rescue (turnout coat, reflective stripes, red rescue helmet)
- \`mechanic\` — Boat & Auto Tech (coveralls, backward cap with goggles, wrench)
- \`courier\` — Express Delivery (windbreaker, headphones, cycling cap, delivery box)
- \`barista\` — Café Staff (knit beanie, canvas apron, coffee cup)
- \`scientist\` — Marine Research (white lab coat, glasses, glowing tablet)

## Nova Skin Tone Swatches

- Porcelain: \`#f0cab2\`
- Warm Beige: \`#e0ae8b\`
- Honey Tan (default): \`#c68a5f\`
- Caramel: \`#a56942\`
- Deep Espresso: \`#6e4128\`

## Supported Animations

\`idle\`, \`wave\`, \`walk\`, \`run\`, \`jump\`, \`fly\`, \`dance\`

## My Rig & Axis Rules

- Characters face \`+Z\` in right-handed Three.js space.
- Left arm (\`side = -1\`) raises outward along \`-Z\`; right arm (\`+1\`) along \`+Z\`.
- Forward arm swing, elbow bend, and finger curl use negative \`X\`; backward knee bend uses positive \`X\`.
- Fingernails / dorsal tips sit at \`-Z\` so they stay on the outside when curling toward the palm (\`+Z\`).
- Heel-strike ankle pitch is negative \`X\` (toes up); toe-off is positive \`X\` (toes down).`,

      'hosting-vercel': `# Hosting on GitHub & Vercel

## Where the Built JS Files Live

Running \`npm run build\` compiles both \`public/character.js\` and \`public/character-module.js\` with esbuild, then builds the web app into \`dist/\` (copying both scripts across). The \`public/\` folder isn't gitignored, so pushing to GitHub already includes both files—and Vercel also rebuilds them automatically on every deploy.

## Local Check Before Pushing to GitHub

\`\`\`bash
npm run lint
npm run build
\`\`\`

## What vercel.json Sets Up

- Sets \`Access-Control-Allow-Origin: *\` and \`Content-Type: application/javascript; charset=utf-8\` on both scripts.
- Uses a 5-minute cache (\`max-age=300, must-revalidate\`) so updates propagate quickly after redeploys.
- Rewrites app routes (\`/\`, \`/game\`, \`/character\`, \`/doc\`) to \`/index.html\` while leaving the JS files untouched.`,
    }),
    [
      civilianSnippet,
      gameImportSnippet,
      loopSnippet,
      overlayApiSnippet,
      overlayTagSnippet,
      playerSnippet,
    ],
  );

  const allDocsMarkdown = useMemo(
    () =>
      [
        sectionMarkdown.overview,
        sectionMarkdown['game-integration'],
        sectionMarkdown['embed-overlay'],
        sectionMarkdown['api-and-characters'],
        sectionMarkdown['hosting-vercel'],
      ].join('\n\n---\n\n'),
    [sectionMarkdown],
  );

  useEffect(() => {
    if (copyAllSignal <= 0) return;
    void copyToClipboard(allDocsMarkdown).then((ok) => {
      if (ok) {
        setCopiedKey('copy-all');
        window.setTimeout(() => {
          setCopiedKey((prev) => (prev === 'copy-all' ? null : prev));
        }, 1800);
      }
      onCopyAllDone?.(ok);
    });
  }, [copyAllSignal, copyToClipboard, allDocsMarkdown, onCopyAllDone]);

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-start">
      {/* Left Sidebar Navigation */}
      <aside className="lg:col-span-3 flex flex-col gap-4 rounded-xl border border-white/10 bg-[#11151B] p-4 lg:sticky lg:top-6">
        <div>
          <h1 className="font-display text-lg font-semibold text-white">
            My Docs &amp; Notes
          </h1>
          <p className="mt-1 text-xs text-slate-400 leading-relaxed">
            How I use, customize, and host TerraDrift and my 3D characters.
          </p>
        </div>

        <nav className="flex flex-col gap-1" aria-label="Documentation sections">
          {SECTIONS.map(({id, label, icon: Icon}) => (
            <button
              key={id}
              type="button"
              onClick={() => handleSelect(id)}
              className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors whitespace-nowrap ${
                active === id
                  ? 'bg-amber-500 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:bg-white/5 hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              {label}
            </button>
          ))}
        </nav>

        <div className="border-t border-white/10 pt-3 flex flex-col gap-2">
          <button
            type="button"
            onClick={() => void handleCopy('copy-all', allDocsMarkdown)}
            className={`w-full inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              copiedKey === 'copy-all'
                ? 'bg-emerald-500 text-slate-950'
                : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
            }`}
          >
            {copiedKey === 'copy-all' ? (
              <>
                <Check className="h-3.5 w-3.5" />
                Copied All Docs
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Copy All Info
              </>
            )}
          </button>
          <button
            type="button"
            onClick={onOpenCharacterStudio}
            className="w-full rounded-lg border border-white/15 bg-[#090B0E] px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-amber-500/50 hover:text-white"
          >
            Open Character Studio
          </button>
          <a
            href="/character-module.js"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center justify-between rounded-lg px-3 py-1.5 text-[11px] text-amber-400 hover:bg-white/5 hover:text-amber-300"
          >
            <span className="font-mono">/character-module.js</span>
            <ExternalLink className="h-3 w-3" />
          </a>
          <a
            href="/character.js"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center justify-between rounded-lg px-3 py-1.5 text-[11px] text-amber-400 hover:bg-white/5 hover:text-amber-300"
          >
            <span className="font-mono">/character.js</span>
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </aside>

      {/* Main Content */}
      <article className="lg:col-span-9 flex flex-col gap-6 rounded-xl border border-white/10 bg-[#11151B] p-6 md:p-8 select-text">
        <div className="flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => void handleCopy(`section-${active}`, sectionMarkdown[active])}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#090B0E] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-amber-500/50 hover:text-white whitespace-nowrap"
          >
            {copiedKey === `section-${active}` ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-400" />
                Copied Section
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Copy This Section
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => void handleCopy('copy-all-top', allDocsMarkdown)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-300 transition-colors hover:bg-amber-500/20 whitespace-nowrap"
          >
            {copiedKey === 'copy-all-top' ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-400" />
                Copied All Docs
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Copy Everything
              </>
            )}
          </button>
        </div>

        {active === 'overview' && (
          <>
            <header className="border-b border-white/10 pb-5">
              <h2 className="font-display text-2xl font-bold text-white">
                How I Use TerraDrift
              </h2>
              <p className="mt-2 text-sm text-slate-300 leading-relaxed">
                I built TerraDrift as my 3D sandbox and character toolkit in React, Vite, TypeScript, and Three.js. I put all my usage notes right here so everything is easy to copy and paste whenever I&apos;m hooking characters into a game or dropping them onto a site.
              </p>
            </header>

            <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-white/10 bg-[#090B0E] p-4">
                <div className="font-mono text-xs text-amber-400">/character-module.js</div>
                <h3 className="mt-1 font-display text-base font-semibold text-white">
                  ES Module (for my Three.js game)
                </h3>
                <p className="mt-1.5 text-xs text-slate-400 leading-relaxed">
                  Keeps <code className="font-mono text-slate-200">three</code> external so characters drop straight into my existing scene and lighting with zero extra WebGL canvases.
                </p>
              </div>
              <div className="rounded-xl border border-white/10 bg-[#090B0E] p-4">
                <div className="font-mono text-xs text-amber-400">/character.js</div>
                <h3 className="mt-1 font-display text-base font-semibold text-white">
                  Self-contained script (for any site)
                </h3>
                <p className="mt-1.5 text-xs text-slate-400 leading-relaxed">
                  Everything bundled together. Lets me pin a character in a corner or mount it in a <code className="font-mono text-slate-200">&lt;div&gt;</code> with one HTML tag.
                </p>
              </div>
            </section>

            <p className="text-sm text-slate-300 leading-relaxed">
              Both files bundle <strong className="text-white">every</strong> character registered in{' '}
              <code className="font-mono text-xs text-amber-300">src/lib/characterRegistry.ts</code>{' '}
              (<code className="font-mono text-xs text-slate-200">scout-bot</code> and{' '}
              <code className="font-mono text-xs text-slate-200">nova</code>), so I never have to manage separate scripts per character.
            </p>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {SECTIONS.slice(1).map(({id, label, icon: Icon}) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleSelect(id)}
                  className="flex items-center justify-between rounded-xl border border-white/10 bg-[#090B0E] px-4 py-3 text-left transition-colors hover:border-amber-500/50"
                >
                  <span className="flex items-center gap-2.5 text-sm font-medium text-white">
                    <Icon className="h-4 w-4 text-amber-400" />
                    {label}
                  </span>
                  <span className="text-xs text-slate-400">Open →</span>
                </button>
              ))}
            </div>
          </>
        )}

        {active === 'game-integration' && (
          <>
            <header className="border-b border-white/10 pb-5">
              <h2 className="font-display text-2xl font-bold text-white">
                Using My Characters Inside a Three.js Game
              </h2>
              <p className="mt-2 text-sm text-slate-300 leading-relaxed">
                When I want characters inside my actual 3D world—sharing the same scene, camera, and lighting—I import <code className="font-mono text-xs text-amber-300">/character-module.js</code> directly.
              </p>
            </header>

            <CodeBlock id="game-import" title="1. Import the module" code={gameImportSnippet} />
            <CodeBlock
              id="game-player"
              title="2. Spawn the main player (with jetpack)"
              code={playerSnippet}
            />
            <CodeBlock
              id="game-civilians"
              title="3. Duplicate characters as civilian NPCs (jetpack hidden)"
              code={civilianSnippet}
            />
            <CodeBlock
              id="game-loop"
              title="4. Controls & game loop update"
              code={loopSnippet}
            />

            <section className="rounded-xl border border-white/10 bg-[#090B0E] p-4 flex flex-col gap-2">
              <h3 className="font-display text-sm font-semibold text-white">
                A few extra things I keep in mind
              </h3>
              <ul className="list-disc pl-5 text-xs text-slate-300 leading-relaxed space-y-1.5">
                <li>
                  <code className="font-mono text-slate-100">setJetpack(true, thrust)</code> fires the thrusters during any pose as long as the character&apos;s jetpack is visible. On civilians with <code className="font-mono text-slate-100">showJetpack: false</code>, no flames ever appear.
                </li>
                <li>
                  Characters stand flush at <code className="font-mono text-slate-100">y = 0</code> and face forward along <code className="font-mono text-slate-100">+Z</code>. If my game casts real shadows, I can hide the built-in ground disc with <code className="font-mono text-slate-100">rig.shadowPlane.visible = false</code>.
                </li>
                <li>
                  Call <code className="font-mono text-slate-100">npc.setLookTarget(nx, ny)</code> for gaze tracking, <code className="font-mono text-slate-100">npc.triggerReaction()</code> for a friendly wave, and <code className="font-mono text-slate-100">npc.dispose()</code> when despawning.
                </li>
              </ul>
            </section>
          </>
        )}

        {active === 'embed-overlay' && (
          <>
            <header className="border-b border-white/10 pb-5">
              <h2 className="font-display text-2xl font-bold text-white">
                Embedding on Any Website
              </h2>
              <p className="mt-2 text-sm text-slate-300 leading-relaxed">
                For a regular webpage with no Three.js setup, I drop in <code className="font-mono text-xs text-amber-300">/character.js</code>. Users can drag to spin the character and click it to trigger a wave.
              </p>
            </header>

            <CodeBlock
              id="overlay-tag"
              title="One-line floating overlay script tag"
              code={overlayTagSnippet}
            />

            <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#090B0E]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/10 text-slate-400">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Attribute</th>
                    <th className="px-4 py-2.5 font-medium">Default</th>
                    <th className="px-4 py-2.5 font-medium">What it does</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 text-slate-300">
                  <tr>
                    <td className="px-4 py-2 font-mono text-amber-300">data-character</td>
                    <td className="px-4 py-2 font-mono">&quot;scout-bot&quot;</td>
                    <td className="px-4 py-2">Any of the 12 bundled character IDs (see Characters &amp; API).</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2 font-mono text-amber-300">data-jetpack</td>
                    <td className="px-4 py-2 font-mono">&quot;true&quot;</td>
                    <td className="px-4 py-2">Set &quot;false&quot; to hide the jetpack and exhaust.</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2 font-mono text-amber-300">data-skin</td>
                    <td className="px-4 py-2 font-mono">&quot;#c68a5f&quot;</td>
                    <td className="px-4 py-2">Skin tone hex for human characters like Nova.</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2 font-mono text-amber-300">data-action</td>
                    <td className="px-4 py-2 font-mono">&quot;idle&quot;</td>
                    <td className="px-4 py-2">idle, wave, walk, run, jump, fly, or dance.</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2 font-mono text-amber-300">data-position / data-size</td>
                    <td className="px-4 py-2 font-mono">bottom-right / 210</td>
                    <td className="px-4 py-2">Corner and width in pixels.</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2 font-mono text-amber-300">data-auto-mount</td>
                    <td className="px-4 py-2 font-mono">&quot;true&quot;</td>
                    <td className="px-4 py-2">Set &quot;false&quot; to mount manually with JS.</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <CodeBlock
              id="overlay-api"
              title="Programmatic control with window.TerraCharacter"
              code={overlayApiSnippet}
            />
          </>
        )}

        {active === 'api-and-characters' && (
          <>
            <header className="border-b border-white/10 pb-5">
              <h2 className="font-display text-2xl font-bold text-white">
                Characters, API &amp; My Rig Notes
              </h2>
              <p className="mt-2 text-sm text-slate-300 leading-relaxed">
                Quick reference for both bundled characters, every option and method, and the axis rules I follow when adding new characters or tweaking poses.
              </p>
            </header>

            <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-white/10 bg-[#090B0E] p-4">
                <h3 className="font-display text-base font-semibold text-white">
                  scout-bot · Scout Bot
                </h3>
                <p className="mt-1 text-xs text-slate-400">
                  Defaults: <code className="font-mono text-slate-200">#e2e8f0</code> armor ·{' '}
                  <code className="font-mono text-slate-200">#f59e0b</code> accent ·{' '}
                  <code className="font-mono text-slate-200">#38bdf8</code> visor
                </p>
                <p className="mt-2 text-xs text-slate-300 leading-relaxed">
                  Rounded visor helmet, antenna, chest compass emblem, twin-thruster jetpack with plasma plumes, articulated mech hands, double-peak knee stride, and ankle roll. Arms stay relaxed down at his sides during jumps.
                </p>
              </div>
              <div className="rounded-xl border border-white/10 bg-[#090B0E] p-4">
                <h3 className="font-display text-base font-semibold text-white">
                  nova · Nova
                </h3>
                <p className="mt-1 text-xs text-slate-400">
                  Defaults: <code className="font-mono text-slate-200">#2c3e55</code> jacket ·{' '}
                  <code className="font-mono text-slate-200">#e15b64</code> trim ·{' '}
                  <code className="font-mono text-slate-200">#3d7a8a</code> eyes ·{' '}
                  <code className="font-mono text-slate-200">#c68a5f</code> skin
                </p>
                <p className="mt-2 text-xs text-slate-300 leading-relaxed">
                  Human proportions with procedural skin/fabric/hair textures and sheen, painted radial iris eyes, earrings, curved hair cap with swaying ponytail, articulated hands with nails, sneakers flush at <code className="font-mono text-slate-200">y = 0</code>, and a compact aero jetpack.
                </p>
              </div>
            </section>

            <section className="flex flex-col gap-2">
              <h3 className="font-display text-sm font-semibold text-white">
                City &amp; Harbor Job Characters (default jetpack off)
              </h3>
              <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#090B0E]">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-white/10 text-slate-400">
                    <tr>
                      <th className="px-4 py-2 font-medium">ID</th>
                      <th className="px-4 py-2 font-medium">Role</th>
                      <th className="px-4 py-2 font-medium">Outfit &amp; Prop</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5 text-slate-300">
                    {[
                      ['dock-worker', 'Harbor Crew', 'Hard hat, hi-vis vest, reflective stripes, radio'],
                      ['captain', 'Harbor Officer', 'White peaked cap, navy coat, epaulets, badge'],
                      ['chef', 'Street Cook', 'Tall toque, neckerchief, apron, spatula'],
                      ['medic', 'City Paramedic', 'Teal suit, red cross badge, med bag, clipboard'],
                      ['police', 'Patrol Police', 'Patrol cap, silver badge, epaulets, radio'],
                      ['firefighter', 'Fire Rescue', 'Turnout coat, reflective stripes, red helmet'],
                      ['mechanic', 'Boat & Auto Tech', 'Coveralls, backward cap with goggles, wrench'],
                      ['courier', 'Express Delivery', 'Windbreaker, headphones, cycling cap, delivery box'],
                      ['barista', 'Café Staff', 'Knit beanie, canvas apron, coffee cup'],
                      ['scientist', 'Marine Research', 'White lab coat, glasses, glowing tablet'],
                    ].map(([id, role, details]) => (
                      <tr key={id}>
                        <td className="px-4 py-2 font-mono text-amber-300 whitespace-nowrap">{id}</td>
                        <td className="px-4 py-2 whitespace-nowrap">{role}</td>
                        <td className="px-4 py-2 text-slate-400">{details}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="flex flex-col gap-2">
              <h3 className="font-display text-sm font-semibold text-white">
                Nova Skin Tone Swatches
              </h3>
              <div className="flex flex-wrap gap-2">
                {[
                  {name: 'Porcelain', hex: '#f0cab2'},
                  {name: 'Warm Beige', hex: '#e0ae8b'},
                  {name: 'Honey Tan', hex: '#c68a5f'},
                  {name: 'Caramel', hex: '#a56942'},
                  {name: 'Deep Espresso', hex: '#6e4128'},
                ].map((s) => (
                  <div
                    key={s.hex}
                    className="flex items-center gap-2 rounded-lg border border-white/10 bg-[#090B0E] px-3 py-1.5 text-xs text-slate-200"
                  >
                    <span
                      className="h-3.5 w-3.5 rounded-full border border-white/20"
                      style={{backgroundColor: s.hex}}
                    />
                    <span>{s.name}</span>
                    <span className="font-mono text-[11px] text-slate-400">{s.hex}</span>
                  </div>
                ))}
              </div>
            </section>

            <section className="flex flex-col gap-2">
              <h3 className="font-display text-sm font-semibold text-white">
                Supported Animations
              </h3>
              <div className="flex flex-wrap gap-2">
                {['idle', 'wave', 'walk', 'run', 'jump', 'fly', 'dance'].map((anim) => (
                  <code
                    key={anim}
                    className="rounded-lg border border-white/10 bg-[#090B0E] px-3 py-1 font-mono text-xs text-amber-300"
                  >
                    {anim}
                  </code>
                ))}
              </div>
            </section>

            <section className="rounded-xl border border-white/10 bg-[#090B0E] p-4 flex flex-col gap-2">
              <h3 className="font-display text-sm font-semibold text-white">
                My Rig &amp; Axis Rules (so poses never break)
              </h3>
              <ul className="list-disc pl-5 text-xs text-slate-300 leading-relaxed space-y-1">
                <li>Characters face <code className="font-mono text-slate-100">+Z</code> in right-handed Three.js space.</li>
                <li>Left arm (<code className="font-mono text-slate-100">side = -1</code>) raises outward along <code className="font-mono text-slate-100">-Z</code>; right arm (<code className="font-mono text-slate-100">+1</code>) along <code className="font-mono text-slate-100">+Z</code>.</li>
                <li>Forward arm swing, elbow bend, and finger curl use negative <code className="font-mono text-slate-100">X</code>; backward knee bend uses positive <code className="font-mono text-slate-100">X</code>.</li>
                <li>Fingernails / dorsal tips sit at <code className="font-mono text-slate-100">-Z</code> so they stay on the outside when curling toward the palm (<code className="font-mono text-slate-100">+Z</code>).</li>
                <li>Heel-strike ankle pitch is negative <code className="font-mono text-slate-100">X</code> (toes up); toe-off is positive <code className="font-mono text-slate-100">X</code> (toes down).</li>
              </ul>
            </section>
          </>
        )}

        {active === 'hosting-vercel' && (
          <>
            <header className="border-b border-white/10 pb-5">
              <h2 className="font-display text-2xl font-bold text-white">
                Hosting on GitHub &amp; Vercel
              </h2>
              <p className="mt-2 text-sm text-slate-300 leading-relaxed">
                I host this repo on Vercel so my game and other websites can load both character scripts cleanly over HTTPS with proper CORS headers.
              </p>
            </header>

            <section className="flex flex-col gap-2 text-sm text-slate-300 leading-relaxed">
              <h3 className="font-display text-sm font-semibold text-white">
                Where the built JS files live
              </h3>
              <p className="text-xs text-slate-300 leading-relaxed">
                Running <code className="font-mono text-amber-300">npm run build</code> first compiles both{' '}
                <code className="font-mono text-slate-100">public/character.js</code> and{' '}
                <code className="font-mono text-slate-100">public/character-module.js</code> with esbuild, then builds the web app into <code className="font-mono text-slate-100">dist/</code> (copying both scripts across). The <code className="font-mono text-slate-100">public/</code> folder isn&apos;t gitignored, so pushing to GitHub already includes both files—and Vercel also rebuilds them automatically on every deploy.
              </p>
            </section>

            <CodeBlock
              id="vercel-cmds"
              title="Local check before pushing to GitHub"
              code={`npm run lint\nnpm run build`}
            />

            <section className="rounded-xl border border-white/10 bg-[#090B0E] p-4 flex flex-col gap-2">
              <h3 className="font-display text-sm font-semibold text-white">
                What vercel.json already sets up for me
              </h3>
              <ul className="list-disc pl-5 text-xs text-slate-300 leading-relaxed space-y-1">
                <li>Sets <code className="font-mono text-slate-100">Access-Control-Allow-Origin: *</code> and <code className="font-mono text-slate-100">Content-Type: application/javascript; charset=utf-8</code> on both scripts.</li>
                <li>Uses a 5-minute cache (<code className="font-mono text-slate-100">max-age=300, must-revalidate</code>) so updates propagate quickly after redeploys.</li>
                <li>Rewrites app routes (<code className="font-mono text-slate-100">/</code>, <code className="font-mono text-slate-100">/game</code>, <code className="font-mono text-slate-100">/character</code>, <code className="font-mono text-slate-100">/doc</code>) to <code className="font-mono text-slate-100">/index.html</code> while leaving the JS files untouched.</li>
              </ul>
            </section>
          </>
        )}
      </article>
    </div>
  );
}
