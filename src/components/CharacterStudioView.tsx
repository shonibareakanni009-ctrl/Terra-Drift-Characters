import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import * as THREE from 'three';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Hand,
  RotateCcw,
} from 'lucide-react';
import {
  BrowserCharacterRig,
  CharacterAction,
} from '../lib/browserCharacter';
import {CHARACTER_REGISTRY, getCharacterSpec} from '../lib/characterRegistry';

type BackdropMode = 'dark' | 'light' | 'grid';

const ACTION_OPTIONS: Array<{id: CharacterAction; label: string}> = [
  {id: 'idle', label: 'Idle'},
  {id: 'wave', label: 'Wave'},
  {id: 'walk', label: 'Walk'},
  {id: 'run', label: 'Run'},
  {id: 'jump', label: 'Jump'},
  {id: 'fly', label: 'Fly'},
  {id: 'dance', label: 'Dance'},
];

const BODY_SWATCHES = [
  {label: 'Porcelain', hex: '#e2e8f0'},
  {label: 'Navy', hex: '#2c3e55'},
  {label: 'Graphite', hex: '#334155'},
  {label: 'Sage', hex: '#6f8f82'},
];

const ACCENT_SWATCHES = [
  {label: 'Coral', hex: '#e15b64'},
  {label: 'Amber', hex: '#f59e0b'},
  {label: 'Teal', hex: '#0d9488'},
  {label: 'Burgundy', hex: '#9f3a4b'},
];

const VISOR_SWATCHES = [
  {label: 'Blue-Gray', hex: '#3d7a8a'},
  {label: 'Hazel', hex: '#7c6239'},
  {label: 'Sky', hex: '#38bdf8'},
  {label: 'Emerald', hex: '#2f7f67'},
];

const SKIN_SWATCHES = [
  {label: 'Porcelain', hex: '#f0cab2'},
  {label: 'Warm Beige', hex: '#e0ae8b'},
  {label: 'Honey Tan', hex: '#c68a5f'},
  {label: 'Caramel', hex: '#a56942'},
  {label: 'Deep Espresso', hex: '#6e4128'},
];

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

interface FloatingHandle {
  destroy: () => void;
}

export function CharacterStudioView() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const maxAnisoRef = useRef<number>(4);
  const isSoftwareGlRef = useRef<boolean>(false);
  const rigRef = useRef<BrowserCharacterRig | null>(null);
  const targetRotRef = useRef(-0.24);
  const floatingRef = useRef<FloatingHandle | null>(null);

  const [characterId, setCharacterId] = useState<string>('nova');
  const [action, setAction] = useState<CharacterAction>('idle');
  const [bodyColor, setBodyColor] = useState('#2c3e55');
  const [accentColor, setAccentColor] = useState('#e15b64');
  const [visorColor, setVisorColor] = useState('#3d7a8a');
  const [skinColor, setSkinColor] = useState('#c68a5f');
  const [showJetpack, setShowJetpack] = useState(true);
  const [corner, setCorner] = useState<'bottom-right' | 'bottom-left'>('bottom-right');
  const [widgetSize, setWidgetSize] = useState(210);
  const [backdrop, setBackdrop] = useState<BackdropMode>('dark');
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [floatingActive, setFloatingActive] = useState(false);
  const [floatingError, setFloatingError] = useState<string | null>(null);
  const [contextLost, setContextLost] = useState(false);

  const isHumanCharacter = Boolean(getCharacterSpec(characterId).defaultSkinColor);

  const scriptUrl = 'https://terra-drift-characters-iota.vercel.app/character.js';

  const scriptTagSnippet = useMemo(() => {
    const skinAttr = isHumanCharacter ? `\n  data-skin="${skinColor}"` : '';
    const jetpackAttr = showJetpack ? '' : `\n  data-jetpack="false"`;
    return `<script\n  src="${scriptUrl}"\n  data-character="${characterId}"\n  data-position="${corner}"\n  data-size="${widgetSize}"\n  data-body="${bodyColor}"\n  data-accent="${accentColor}"\n  data-visor="${visorColor}"${skinAttr}${jetpackAttr}\n  data-action="${action}"\n  defer\n></script>`;
  }, [scriptUrl, characterId, corner, widgetSize, bodyColor, accentColor, visorColor, skinColor, isHumanCharacter, showJetpack, action]);

  const moduleUrl = 'https://terra-drift-characters-iota.vercel.app/character-module.js';

  const apiSnippet = useMemo(() => {
    const skinLine = isHumanCharacter ? `\n  skinColor: '${skinColor}',` : '';
    const jetpackLine = showJetpack ? '' : `\n  showJetpack: false,`;
    return `const hero = window.TerraCharacter.mount({\n  character: '${characterId}',\n  container: '#my-character',\n  width: ${widgetSize},\n  height: ${Math.round(widgetSize * 1.15)},\n  bodyColor: '${bodyColor}',\n  accentColor: '${accentColor}',\n  visorColor: '${visorColor}',${skinLine}${jetpackLine}\n  action: '${action}',\n});`;
  }, [characterId, widgetSize, bodyColor, accentColor, visorColor, skinColor, isHumanCharacter, showJetpack, action]);

  const gameSnippet = useMemo(() => {
    const skinLine = isHumanCharacter ? `\n  skinColor: '${skinColor}',` : '';
    return `import { createCharacter } from '${moduleUrl}';

// 1. Spawn Main Player (jetpack enabled)
const player = createCharacter('${characterId}', {
  bodyColor: '${bodyColor}',
  accentColor: '${accentColor}',
  visorColor: '${visorColor}',${skinLine}
  showJetpack: true,
});
scene.add(player.root);

// 2. Duplicate characters as Civilian NPCs (jetpack hidden)
const npcId = '${characterId}' === 'nova' ? 'scout-bot' : 'nova';
const civilian = createCharacter(npcId, {
  showJetpack: false, // hides jetpack & disables jump exhaust
});
civilian.root.position.set(4, 0, -3);
civilian.setAction('walk');
scene.add(civilian.root);
// You can also toggle it anytime: civilian.setJetpackVisible(false);

// 3. Jetpack Controls (hold Spacebar to boost)
let jetpackOn = false;
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space') jetpackOn = true;
});
window.addEventListener('keyup', (e) => {
  if (e.code === 'Space') jetpackOn = false;
});

// 4. Inside your game loop (delta in seconds, elapsed total seconds)
player.setAction(jetpackOn ? 'fly' : 'run'); // full jetpack flight pose
player.setJetpack(jetpackOn, 1.0); // or fire thrusters during any pose
if (jetpackOn) player.root.position.y += 4.2 * delta; // apply upward lift
player.update(delta, elapsed);
civilian.update(delta, elapsed);`;
  }, [moduleUrl, characterId, bodyColor, accentColor, visorColor, skinColor, isHumanCharacter]);

  // Clean up any live floating test widget on unmount
  useEffect(() => {
    return () => {
      floatingRef.current?.destroy();
      floatingRef.current = null;
    };
  }, []);

  // Main studio 3D viewport lifecycle
  useEffect(() => {
    const mountEl = mountRef.current;
    if (!mountEl) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = mountEl.clientWidth || 800;
    const height = mountEl.clientHeight || 500;
    renderer.setSize(width, height);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    mountEl.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    sceneRef.current = scene;
    isSoftwareGlRef.current = isSoftwareGl;
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    maxAnisoRef.current = maxAniso;

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 40);
    const frameCamera = (aspect: number) => {
      const zDist = aspect < 1.15 ? Math.min(8.8, 6.2 / Math.max(aspect, 0.55)) : 6.15;
      camera.position.set(0, 1.48, zDist);
      camera.lookAt(0, 1.14, 0);
    };
    frameCamera(width / height);

    // Three-point warm/cool studio rig
    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 1.05);
    scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfff1d6, 2.25);
    key.position.set(3.4, 4.8, 4.2);
    key.castShadow = !isSoftwareGl;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.near = 0.5;
    key.shadow.camera.far = 16;
    const sd = 2.6;
    key.shadow.camera.left = -sd;
    key.shadow.camera.right = sd;
    key.shadow.camera.top = sd;
    key.shadow.camera.bottom = -sd;
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.02;
    scene.add(key);

    const rim = new THREE.DirectionalLight(0x93c5fd, 1.2);
    rim.position.set(-3.4, 2.8, -3.6);
    scene.add(rim);

    // Subtle brushed studio pedestal disc
    const plinth = new THREE.Mesh(
      new THREE.CylinderGeometry(1.08, 1.16, 0.06, 40),
      new THREE.MeshStandardMaterial({
        color: 0x1f2733,
        roughness: 0.45,
        metalness: 0.65,
      }),
    );
    plinth.position.y = -0.03;
    plinth.receiveShadow = true;
    scene.add(plinth);

    const initialSpec = getCharacterSpec(characterId);
    const rig = initialSpec.factory(
      {
        bodyColor,
        accentColor,
        visorColor,
        skinColor: initialSpec.defaultSkinColor ?? skinColor,
        showJetpack,
        isSoftwareGl,
      },
      maxAniso,
    );
    rig.setAction(action);
    rigRef.current = rig;
    scene.add(rig.root);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let currentRotY = targetRotRef.current;
    let isDragging = false;
    let didMove = false;
    let lastX = 0;
    let lastY = 0;

    const onPointerDown = (e: PointerEvent) => {
      isDragging = true;
      didMove = false;
      lastX = e.clientX;
      lastY = e.clientY;
    };

    const onPointerMove = (e: PointerEvent) => {
      if (isDragging) {
        const dx = e.clientX - lastX;
        const dy = e.clientY - lastY;
        if (Math.abs(dx) + Math.abs(dy) > 3) didMove = true;
        targetRotRef.current += dx * 0.01;
        lastX = e.clientX;
        lastY = e.clientY;
      }

      const rect = renderer.domElement.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.42;
      const nx = (e.clientX - cx) / Math.max(rect.width * 0.55, 220);
      const ny = (e.clientY - cy) / Math.max(rect.height * 0.55, 220);
      rigRef.current?.setLookTarget(nx, ny);
    };

    const onPointerUp = () => {
      if (isDragging && !didMove) {
        rigRef.current?.triggerReaction();
      }
      isDragging = false;
    };

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };

    const onContextRestored = () => {
      setContextLost(false);
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.max(200, Math.floor(entry.contentRect.width));
      const h = Math.max(200, Math.floor(entry.contentRect.height));
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      frameCamera(w / h);
      renderer.setSize(w, h);
    });
    resizeObserver.observe(mountEl);

    const reducedMotionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    let reducedMotion = reducedMotionQuery?.matches ?? false;
    const onMotionChange = (e: MediaQueryListEvent) => {
      reducedMotion = e.matches;
    };
    reducedMotionQuery?.addEventListener?.('change', onMotionChange);

    let disposed = false;
    let frameId = 0;
    const clock = new THREE.Clock();
    let elapsed = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const delta = Math.min(clock.getDelta(), 0.05);
      elapsed += delta;

      currentRotY = THREE.MathUtils.damp(currentRotY, targetRotRef.current, 9, delta);
      const activeRig = rigRef.current;
      if (activeRig) {
        activeRig.root.rotation.y = currentRotY;
        activeRig.update(delta, elapsed, reducedMotion);
      }

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = window.requestAnimationFrame(tick);
      }
    }

    if (isSoftwareGl) {
      afterDraw(tick);
    } else {
      frameId = window.requestAnimationFrame(tick);
    }

    return () => {
      disposed = true;
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      resizeObserver.disconnect();
      reducedMotionQuery?.removeEventListener?.('change', onMotionChange);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      plinth.geometry.dispose();
      (plinth.material as THREE.Material).dispose();
      if (rigRef.current) {
        rigRef.current.dispose();
        rigRef.current = null;
      }
      sceneRef.current = null;
      envTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mountEl) {
        mountEl.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Swap character rig live when switching between any registered character
  const handleSelectCharacter = useCallback((nextId: string) => {
    setCharacterId(nextId);
    const spec = getCharacterSpec(nextId);
    const nextJetpack = spec.defaultShowJetpack ?? true;
    setBodyColor(spec.defaultBodyColor);
    setAccentColor(spec.defaultAccentColor);
    setVisorColor(spec.defaultVisorColor);
    setShowJetpack(nextJetpack);
    if (spec.defaultSkinColor) {
      setSkinColor(spec.defaultSkinColor);
    }
    const scene = sceneRef.current;
    if (!scene) return;
    if (rigRef.current) {
      scene.remove(rigRef.current.root);
      rigRef.current.dispose();
    }
    const nextRig = spec.factory(
      {
        bodyColor: spec.defaultBodyColor,
        accentColor: spec.defaultAccentColor,
        visorColor: spec.defaultVisorColor,
        skinColor: spec.defaultSkinColor,
        showJetpack: nextJetpack,
        isSoftwareGl: isSoftwareGlRef.current,
      },
      maxAnisoRef.current,
    );
    nextRig.setAction(action);
    nextRig.root.rotation.y = targetRotRef.current;
    scene.add(nextRig.root);
    rigRef.current = nextRig;
  }, [action]);

  // Sync action, colors & jetpack live without tearing down the WebGL context
  useEffect(() => {
    rigRef.current?.setAction(action);
  }, [action]);

  useEffect(() => {
    rigRef.current?.setColors({bodyColor, accentColor, visorColor, skinColor});
  }, [bodyColor, accentColor, visorColor, skinColor]);

  useEffect(() => {
    rigRef.current?.setJetpackVisible(showJetpack);
  }, [showJetpack]);

  const handleCopy = useCallback(async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1600);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  }, []);

  const handleToggleFloatingWidget = useCallback(() => {
    setFloatingError(null);
    if (floatingRef.current) {
      floatingRef.current.destroy();
      floatingRef.current = null;
      setFloatingActive(false);
      return;
    }

    const mountLive = () => {
      const api = (
        window as unknown as {
          TerraCharacter?: {
            mount: (opts: Record<string, unknown>) => FloatingHandle;
          };
        }
      ).TerraCharacter;
      if (!api) {
        setFloatingError('Could not initialize /character.js.');
        return;
      }
      floatingRef.current = api.mount({
        character: characterId,
        floating: true,
        position: corner,
        width: widgetSize,
        height: Math.round(widgetSize * 1.15),
        bodyColor,
        accentColor,
        visorColor,
        skinColor: isHumanCharacter ? skinColor : undefined,
        showJetpack,
        action,
      });
      setFloatingActive(true);
    };

    const existingApi = (window as unknown as {TerraCharacter?: unknown}).TerraCharacter;
    if (existingApi) {
      mountLive();
      return;
    }

    const script = document.createElement('script');
    script.src = '/character.js';
    script.dataset.autoMount = 'false';
    script.onload = () => mountLive();
    script.onerror = () => {
      setFloatingError('Failed to load /character.js from this server.');
    };
    document.head.appendChild(script);
  }, [characterId, corner, widgetSize, bodyColor, accentColor, visorColor, skinColor, isHumanCharacter, showJetpack, action]);

  const stageBgClass =
    backdrop === 'light'
      ? 'bg-gradient-to-b from-slate-100 to-slate-200'
      : backdrop === 'grid'
        ? 'bg-[#0f141c] bg-[linear-gradient(to_right,rgba(255,255,255,0.06)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.06)_1px,transparent_1px)] bg-[size:28px_28px]'
        : 'bg-gradient-to-b from-[#131922] via-[#0d1117] to-[#090B0E]';

  return (
    <div className="flex flex-col gap-8">
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
        {/* Left 8 Columns: 3D Character Studio Viewport */}
        <div
          className={`lg:col-span-8 relative min-h-[480px] aspect-video w-full overflow-hidden rounded-xl border border-white/10 ${stageBgClass}`}
        >
          <div
            ref={mountRef}
            className="absolute inset-0 cursor-grab active:cursor-grabbing"
          />

          {contextLost && (
            <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#090B0E]/90 p-6 text-center">
              <p className="text-sm font-medium text-slate-200">
                WebGL context interrupted. Reload to restore the 3D character.
              </p>
            </div>
          )}

          {/* Top-Left Title & Hint */}
          <div className="pointer-events-none absolute top-3 left-3 z-10 flex items-center gap-2.5 rounded-lg border border-white/10 bg-[#090B0E]/90 px-3 py-1.5">
            <span className="font-display text-xs font-semibold text-white">
              3D Browser Character
            </span>
            <span className="text-slate-500" aria-hidden="true">
              ·
            </span>
            <span className="text-xs text-slate-300">
              Drag to spin · Click to wave
            </span>
          </div>

          {/* Top-Right Stage Controls */}
          <div className="absolute top-3 right-3 z-10 flex items-center gap-1.5">
            <div className="flex items-center gap-0.5 rounded-lg border border-white/10 bg-[#090B0E]/90 p-0.5">
              {(['dark', 'light', 'grid'] as BackdropMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setBackdrop(mode)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-medium capitalize transition-colors whitespace-nowrap shrink-0 ${
                    backdrop === mode
                      ? 'bg-slate-200 text-slate-950 font-semibold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                targetRotRef.current =
                  Math.abs(Math.sin(targetRotRef.current * 0.5)) > 0.7 ? -0.24 : Math.PI - 0.35;
              }}
              className="rounded-lg border border-white/10 bg-[#090B0E]/90 px-2.5 py-1.5 text-[11px] font-medium text-slate-300 transition-colors hover:border-white/25 hover:text-white whitespace-nowrap shrink-0"
            >
              Flip View
            </button>
            <button
              type="button"
              onClick={() => {
                targetRotRef.current = -0.24;
              }}
              aria-label="Reset camera angle"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-[#090B0E]/90 text-slate-300 transition-colors hover:border-white/25 hover:text-white"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Collapsible Bottom Control Dock */}
          <div
            className={`pointer-events-none absolute inset-x-0 bottom-3 z-10 flex flex-col items-center px-3 transition-transform duration-200 ease-out ${
              dockCollapsed ? 'translate-y-[calc(100%-26px)]' : 'translate-y-0'
            }`}
          >
            <button
              type="button"
              onClick={() => setDockCollapsed((v) => !v)}
              className="pointer-events-auto mb-1.5 flex items-center gap-1 rounded-t-md border border-b-0 border-white/15 bg-[#090B0E]/90 px-3 py-0.5 text-[11px] font-medium text-slate-300 hover:text-white whitespace-nowrap shrink-0"
            >
              {dockCollapsed ? (
                <>
                  <ChevronUp className="h-3 w-3" />
                  Show Actions
                </>
              ) : (
                <>
                  <ChevronDown className="h-3 w-3" />
                  Hide Actions
                </>
              )}
            </button>

            <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-[#090B0E]/90 p-1.5">
              {ACTION_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setAction(opt.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    action === opt.id
                      ? 'bg-amber-500 text-slate-950 font-semibold'
                      : 'text-slate-300 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => rigRef.current?.triggerReaction()}
                className="flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-amber-500/50 hover:text-white whitespace-nowrap shrink-0"
              >
                <Hand className="h-3.5 w-3.5" />
                Greet
              </button>
            </div>
          </div>
        </div>

        {/* Right 4 Columns: Customize & Embed Panel */}
        <aside className="lg:col-span-4 flex h-full flex-col justify-between gap-4 rounded-xl border border-white/10 bg-[#11151B] p-5">
          <div className="flex flex-col gap-4">
            <div>
              <h2 className="font-display text-lg font-semibold text-white">
                Embed on Any Website
              </h2>
              <p className="mt-1 text-xs text-slate-400 leading-relaxed">
                Load the self-contained script directly from your deployed URL with a single HTML tag.
              </p>
            </div>

            {/* Character Selector (all bundled inside the same single JS file) */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-200">Character</span>
                <span className="text-[11px] font-mono text-slate-400">
                  {CHARACTER_REGISTRY.length} in 1 .js
                </span>
              </div>
              <div className="grid max-h-48 grid-cols-2 gap-1.5 overflow-y-auto rounded-lg border border-white/10 bg-[#090B0E] p-1.5 pr-1">
                {CHARACTER_REGISTRY.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => handleSelectCharacter(c.id)}
                    className={`rounded-md px-2.5 py-1.5 text-left transition-colors ${
                      characterId === c.id
                        ? 'bg-amber-500 text-slate-950'
                        : 'text-slate-300 hover:bg-white/5 hover:text-white'
                    }`}
                  >
                    <div className="text-xs font-semibold leading-tight">{c.name}</div>
                    <div
                      className={`text-[10px] leading-tight mt-0.5 ${
                        characterId === c.id ? 'text-slate-900/80' : 'text-slate-400'
                      }`}
                    >
                      {c.role}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Direct .js URL */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-200">
                  Script URL
                </span>
                <a
                  href="/character.js"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] text-amber-400 hover:text-amber-300 whitespace-nowrap shrink-0"
                >
                  Open .js
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
              <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-[#090B0E] px-3 py-2">
                <code className="flex-1 truncate font-mono text-[11px] text-slate-200">
                  {scriptUrl}
                </code>
                <button
                  type="button"
                  onClick={() => void handleCopy('url', scriptUrl)}
                  aria-label="Copy script URL"
                  className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-slate-300 hover:bg-white/10 hover:text-white whitespace-nowrap shrink-0"
                >
                  {copiedKey === 'url' ? (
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
            </div>

            {/* Color Customization */}
            {isHumanCharacter && (
              <div className="flex flex-col gap-1.5">
                <span className="text-[11px] text-slate-400">Skin Tone</span>
                <div className="flex items-center gap-2">
                  {SKIN_SWATCHES.map((s) => (
                    <button
                      key={s.hex}
                      type="button"
                      title={s.label}
                      aria-label={`Skin tone ${s.label}`}
                      onClick={() => setSkinColor(s.hex)}
                      style={{backgroundColor: s.hex}}
                      className={`h-6 w-6 rounded-full border transition-transform ${
                        skinColor === s.hex
                          ? 'border-white scale-110'
                          : 'border-white/20 hover:scale-105'
                      }`}
                    />
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-3 gap-2">
              <div className="flex flex-col gap-1.5">
                <span className="text-[11px] text-slate-400">
                  {isHumanCharacter ? 'Jacket' : 'Armor'}
                </span>
                <div className="flex items-center gap-1.5">
                  {BODY_SWATCHES.map((s) => (
                    <button
                      key={s.hex}
                      type="button"
                      title={s.label}
                      aria-label={`Primary color ${s.label}`}
                      onClick={() => setBodyColor(s.hex)}
                      style={{backgroundColor: s.hex}}
                      className={`h-6 w-6 rounded-full border transition-transform ${
                        bodyColor === s.hex
                          ? 'border-white scale-110'
                          : 'border-white/20 hover:scale-105'
                      }`}
                    />
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="text-[11px] text-slate-400">
                  {isHumanCharacter ? 'Trim' : 'Accent'}
                </span>
                <div className="flex items-center gap-1.5">
                  {ACCENT_SWATCHES.map((s) => (
                    <button
                      key={s.hex}
                      type="button"
                      title={s.label}
                      aria-label={`Accent color ${s.label}`}
                      onClick={() => setAccentColor(s.hex)}
                      style={{backgroundColor: s.hex}}
                      className={`h-6 w-6 rounded-full border transition-transform ${
                        accentColor === s.hex
                          ? 'border-white scale-110'
                          : 'border-white/20 hover:scale-105'
                      }`}
                    />
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="text-[11px] text-slate-400">
                  {isHumanCharacter ? 'Eyes' : 'Visor'}
                </span>
                <div className="flex items-center gap-1.5">
                  {VISOR_SWATCHES.map((s) => (
                    <button
                      key={s.hex}
                      type="button"
                      title={s.label}
                      aria-label={`Visor color ${s.label}`}
                      onClick={() => setVisorColor(s.hex)}
                      style={{backgroundColor: s.hex}}
                      className={`h-6 w-6 rounded-full border transition-transform ${
                        visorColor === s.hex
                          ? 'border-white scale-110'
                          : 'border-white/20 hover:scale-105'
                      }`}
                    />
                  ))}
                </div>
              </div>
            </div>

            {/* Jetpack Visibility (hide on civilians) */}
            <div className="flex items-center justify-between gap-3">
              <div className="flex flex-col">
                <span className="text-xs font-medium text-slate-200">Jetpack</span>
                <span className="text-[11px] text-slate-400">
                  Hide when spawning as a civilian NPC
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1 rounded-lg border border-white/10 bg-[#090B0E] p-1 w-28 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowJetpack(true)}
                  className={`rounded-md py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                    showJetpack
                      ? 'bg-slate-200 text-slate-950 font-semibold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  On
                </button>
                <button
                  type="button"
                  onClick={() => setShowJetpack(false)}
                  className={`rounded-md py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                    !showJetpack
                      ? 'bg-slate-200 text-slate-950 font-semibold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Off
                </button>
              </div>
            </div>

            {/* Floating Corner Position & Size */}
            <div className="flex flex-col gap-1.5">
              <div className="grid grid-cols-2 gap-2.5">
                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-medium text-slate-200">Screen Corner</span>
                  <div className="grid grid-cols-2 gap-1 rounded-lg border border-white/10 bg-[#090B0E] p-1">
                    <button
                      type="button"
                      onClick={() => setCorner('bottom-left')}
                      className={`rounded-md py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                        corner === 'bottom-left'
                          ? 'bg-slate-200 text-slate-950 font-semibold'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Left
                    </button>
                    <button
                      type="button"
                      onClick={() => setCorner('bottom-right')}
                      className={`rounded-md py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                        corner === 'bottom-right'
                          ? 'bg-slate-200 text-slate-950 font-semibold'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Right
                    </button>
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-200">Size</span>
                    <span className="font-mono text-[11px] tabular-nums text-slate-400">
                      {widgetSize}px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={140}
                    max={320}
                    step={10}
                    value={widgetSize}
                    onChange={(e) => setWidgetSize(Number(e.target.value))}
                    className="mt-2 h-1.5 w-full cursor-pointer accent-amber-500"
                  />
                </div>
              </div>
              <p className="text-[11px] text-slate-400">
                Pins a floating overlay on top of a page. To blend inside a Three.js world, use the module snippet below.
              </p>
            </div>

            {/* HTML Embed Snippet */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-200">
                  Floating Overlay Script Tag
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopy('html', scriptTagSnippet)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-300 hover:text-white whitespace-nowrap shrink-0"
                >
                  {copiedKey === 'html' ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-400" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      Copy Tag
                    </>
                  )}
                </button>
              </div>
              <pre className="overflow-x-auto rounded-lg border border-white/10 bg-[#090B0E] p-3 font-mono text-[11px] leading-relaxed text-amber-300/95">
                {scriptTagSnippet}
              </pre>
            </div>
          </div>

          <div className="flex flex-col gap-2 pt-3 border-t border-white/10">
            <button
              type="button"
              onClick={handleToggleFloatingWidget}
              className={`w-full rounded-lg px-4 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                floatingActive
                  ? 'border border-amber-500/60 bg-[#090B0E] text-amber-400 hover:bg-white/5'
                  : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
              }`}
            >
              {floatingActive ? 'Remove Floating Preview' : 'Test Floating Character'}
            </button>
            {floatingError && (
              <p className="text-[11px] text-red-400">{floatingError}</p>
            )}
          </div>
        </aside>
      </section>

      {/* JavaScript API Section */}
      <section className="border-t border-white/10 pt-8 grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <h2 className="font-display text-xl font-semibold text-white">
            JavaScript Control API
          </h2>
          <p className="mt-2 text-sm text-slate-400 leading-relaxed">
            Mount inside any element on your site by setting{' '}
            <code className="font-mono text-xs text-slate-200">
              data-auto-mount=&quot;false&quot;
            </code>{' '}
            on the script tag, then call{' '}
            <code className="font-mono text-xs text-slate-200">
              window.TerraCharacter.mount()
            </code>
            . You can switch animations, update colors, resize, or call{' '}
            <code className="font-mono text-xs text-slate-200">wave()</code> and{' '}
            <code className="font-mono text-xs text-slate-200">destroy()</code> at runtime.
          </p>
        </div>

        <div className="lg:col-span-7 flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-300">
              Programmatic Embed Example
            </span>
            <button
              type="button"
              onClick={() => void handleCopy('api', apiSnippet)}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-300 hover:text-white whitespace-nowrap shrink-0"
            >
              {copiedKey === 'api' ? (
                <>
                  <Check className="h-3 w-3 text-emerald-400" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" />
                  Copy Code
                </>
              )}
            </button>
          </div>
          <pre className="overflow-x-auto rounded-xl border border-white/10 bg-[#11151B] p-4 font-mono text-xs leading-relaxed text-slate-200">
            {apiSnippet}
          </pre>
        </div>
      </section>

      {/* 3D Game Integration Section (Player & Civilians) */}
      <section className="border-t border-white/10 pt-8 grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <h2 className="font-display text-xl font-semibold text-white">
            Use in Your 3D Game
          </h2>
          <p className="mt-2 text-sm text-slate-400 leading-relaxed">
            Import the lightweight ES module directly into a Three.js game (such as your harbor game) to spawn the player avatar and multiple civilian NPCs inside one shared scene—no extra WebGL canvases required. Switch between{' '}
            <code className="font-mono text-xs text-slate-200">idle</code>,{' '}
            <code className="font-mono text-xs text-slate-200">walk</code>,{' '}
            <code className="font-mono text-xs text-slate-200">run</code>,{' '}
            <code className="font-mono text-xs text-slate-200">wave</code>,{' '}
            <code className="font-mono text-xs text-slate-200">jump</code>,{' '}
            <code className="font-mono text-xs text-slate-200">fly</code>, and{' '}
            <code className="font-mono text-xs text-slate-200">dance</code> anytime—or call{' '}
            <code className="font-mono text-xs text-slate-200">setJetpack(true, 1.0)</code> to fire the thruster flames during any pose.
          </p>
          <a
            href="/character-module.js"
            target="_blank"
            rel="noreferrer"
            className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-amber-400 hover:text-amber-300"
          >
            Open /character-module.js
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>

        <div className="lg:col-span-7 flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-300">
              Player &amp; Civilian Spawning Example
            </span>
            <button
              type="button"
              onClick={() => void handleCopy('game', gameSnippet)}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-300 hover:text-white whitespace-nowrap shrink-0"
            >
              {copiedKey === 'game' ? (
                <>
                  <Check className="h-3 w-3 text-emerald-400" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" />
                  Copy Code
                </>
              )}
            </button>
          </div>
          <pre className="overflow-x-auto rounded-xl border border-white/10 bg-[#11151B] p-4 font-mono text-xs leading-relaxed text-slate-200">
            {gameSnippet}
          </pre>
        </div>
      </section>
    </div>
  );
}
