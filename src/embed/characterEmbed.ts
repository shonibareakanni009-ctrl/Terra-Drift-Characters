import * as THREE from 'three';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {CharacterAction, CharacterOptions} from '../lib/browserCharacter';
import {CHARACTER_REGISTRY, getCharacterSpec} from '../lib/characterRegistry';

export interface CharacterMountOptions {
  character?: string;
  container?: HTMLElement | string | null;
  width?: number;
  height?: number;
  floating?: boolean;
  position?: 'bottom-right' | 'bottom-left';
  bodyColor?: string;
  accentColor?: string;
  visorColor?: string;
  skinColor?: string;
  showJetpack?: boolean;
  action?: CharacterAction;
  trackCursor?: boolean;
  onClick?: (controller: CharacterController) => void;
}

export interface CharacterController {
  element: HTMLElement;
  setAction: (action: CharacterAction) => void;
  setJetpack: (active: boolean, thrust?: number) => void;
  setJetpackVisible: (visible: boolean) => void;
  setColors: (colors: {
    bodyColor?: string;
    accentColor?: string;
    visorColor?: string;
    skinColor?: string;
  }) => void;
  setSize: (width: number, height: number) => void;
  lookAt: (nx: number, ny: number) => void;
  wave: () => void;
  destroy: () => void;
}

const VALID_ACTIONS = new Set<CharacterAction>([
  'idle',
  'wave',
  'walk',
  'run',
  'jump',
  'dance',
  'fly',
]);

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

const activeInstances = new Set<CharacterController>();

function mount(options: CharacterMountOptions = {}): CharacterController {
  const width = Math.max(80, options.width ?? 210);
  const height = Math.max(80, options.height ?? 240);
  const position = options.position ?? 'bottom-right';
  const trackCursor = options.trackCursor !== false;

  let targetEl: HTMLElement | null = null;
  if (typeof options.container === 'string') {
    targetEl = document.querySelector<HTMLElement>(options.container);
  } else if (options.container instanceof HTMLElement) {
    targetEl = options.container;
  }

  const isFloating = options.floating ?? !targetEl;

  const wrapper = document.createElement('div');
  wrapper.setAttribute('data-terra-character', 'true');
  wrapper.style.width = `${width}px`;
  wrapper.style.height = `${height}px`;
  wrapper.style.cursor = 'grab';
  wrapper.style.touchAction = 'none';
  wrapper.style.userSelect = 'none';

  if (isFloating) {
    wrapper.style.position = 'fixed';
    wrapper.style.bottom = '16px';
    wrapper.style.zIndex = '2147483000';
    if (position === 'bottom-left') {
      wrapper.style.left = '16px';
    } else {
      wrapper.style.right = '16px';
    }
    wrapper.style.background = 'transparent';
    wrapper.style.pointerEvents = 'auto';
    document.body.appendChild(wrapper);
  } else if (targetEl) {
    wrapper.style.position = 'relative';
    wrapper.style.display = 'inline-block';
    targetEl.appendChild(wrapper);
  }

  const isSoftwareGl = detectSoftwareWebGL();
  const reducedMotionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  let reducedMotion = reducedMotionQuery?.matches ?? false;
  const onMotionChange = (e: MediaQueryListEvent) => {
    reducedMotion = e.matches;
  };
  reducedMotionQuery?.addEventListener?.('change', onMotionChange);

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
  renderer.setSize(width, height);
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  wrapper.appendChild(renderer.domElement);

  const scene = new THREE.Scene();

  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envTarget.texture;
  pmremGenerator.dispose();

  const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 40);
  const frameCamera = (aspect: number) => {
    const zDist = aspect < 1 ? Math.min(8.6, 5.9 / Math.max(aspect, 0.5)) : 6.1;
    camera.position.set(0, 1.4, zDist);
    camera.lookAt(0, 1.18, 0);
  };
  frameCamera(width / height);

  // 3-point warm/cool studio lighting
  const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 1.05);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xfff1d6, 2.2);
  keyLight.position.set(3.2, 4.6, 4.2);
  keyLight.castShadow = !isSoftwareGl;
  keyLight.shadow.mapSize.set(512, 512);
  keyLight.shadow.camera.near = 0.5;
  keyLight.shadow.camera.far = 16;
  const sd = 2.6;
  keyLight.shadow.camera.left = -sd;
  keyLight.shadow.camera.right = sd;
  keyLight.shadow.camera.top = sd;
  keyLight.shadow.camera.bottom = -sd;
  keyLight.shadow.bias = -0.0005;
  keyLight.shadow.normalBias = 0.02;
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0x93c5fd, 1.15);
  rimLight.position.set(-3.2, 2.8, -3.5);
  scene.add(rimLight);

  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const charSpec = getCharacterSpec(options.character);
  const rig = charSpec.factory(
    {
      bodyColor: options.bodyColor ?? charSpec.defaultBodyColor,
      accentColor: options.accentColor ?? charSpec.defaultAccentColor,
      visorColor: options.visorColor ?? charSpec.defaultVisorColor,
      skinColor: options.skinColor ?? charSpec.defaultSkinColor,
      showJetpack: options.showJetpack,
      isSoftwareGl,
    },
    maxAniso,
  );
  const initialAction: CharacterAction =
    options.action && VALID_ACTIONS.has(options.action) ? options.action : 'idle';
  rig.setAction(initialAction);
  scene.add(rig.root);

  if (!isSoftwareGl) {
    renderer.compile(scene, camera);
  }

  let targetRotY = -0.18;
  let currentRotY = -0.18;
  let isDragging = false;
  let didDragMove = false;
  let lastPointerX = 0;
  let lastPointerY = 0;

  const onWindowPointerMove = (e: PointerEvent) => {
    if (isDragging) {
      const dx = e.clientX - lastPointerX;
      const dy = e.clientY - lastPointerY;
      if (Math.abs(dx) + Math.abs(dy) > 3) didDragMove = true;
      targetRotY += dx * 0.012;
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
    }

    if (trackCursor) {
      const rect = wrapper.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.42;
      const nx = (e.clientX - cx) / Math.max(window.innerWidth * 0.45, 220);
      const ny = (e.clientY - cy) / Math.max(window.innerHeight * 0.45, 220);
      rig.setLookTarget(nx, ny);
    }
  };

  const onPointerDown = (e: PointerEvent) => {
    isDragging = true;
    didDragMove = false;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    wrapper.style.cursor = 'grabbing';
  };

  const onPointerUp = () => {
    if (isDragging && !didDragMove) {
      rig.triggerReaction();
      options.onClick?.(controller);
    }
    isDragging = false;
    wrapper.style.cursor = 'grab';
  };

  const onContextLost = (e: Event) => {
    e.preventDefault();
  };

  wrapper.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onWindowPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  renderer.domElement.addEventListener('webglcontextlost', onContextLost);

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

    currentRotY = THREE.MathUtils.damp(currentRotY, targetRotY, 8, delta);
    rig.root.rotation.y = currentRotY;
    rig.update(delta, elapsed, reducedMotion);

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

  const controller: CharacterController = {
    element: wrapper,
    setAction: (action: CharacterAction) => {
      if (VALID_ACTIONS.has(action)) {
        rig.setAction(action);
      }
    },
    setJetpack: (active: boolean, thrust = 1) => {
      rig.setJetpack(active, thrust);
    },
    setJetpackVisible: (visible: boolean) => {
      rig.setJetpackVisible(visible);
    },
    setColors: (colors) => {
      rig.setColors(colors);
    },
    setSize: (w: number, h: number) => {
      const nw = Math.max(80, w);
      const nh = Math.max(80, h);
      wrapper.style.width = `${nw}px`;
      wrapper.style.height = `${nh}px`;
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      frameCamera(nw / nh);
      renderer.setSize(nw, nh);
    },
    lookAt: (nx: number, ny: number) => {
      rig.setLookTarget(nx, ny);
    },
    wave: () => {
      rig.triggerReaction();
    },
    destroy: () => {
      if (disposed) return;
      disposed = true;
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      reducedMotionQuery?.removeEventListener?.('change', onMotionChange);
      wrapper.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onWindowPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      rig.dispose();
      envTarget.dispose();
      renderer.dispose();
      wrapper.remove();
      activeInstances.delete(controller);
    },
  };

  activeInstances.add(controller);
  return controller;
}

function createRig(
  options: CharacterOptions & {character?: string; action?: CharacterAction; maxAnisotropy?: number} = {},
) {
  const spec = getCharacterSpec(options.character);
  const rig = spec.factory(
    {
      bodyColor: options.bodyColor ?? spec.defaultBodyColor,
      accentColor: options.accentColor ?? spec.defaultAccentColor,
      visorColor: options.visorColor ?? spec.defaultVisorColor,
      skinColor: options.skinColor ?? spec.defaultSkinColor,
      showJetpack: options.showJetpack,
      isSoftwareGl: options.isSoftwareGl,
    },
    options.maxAnisotropy ?? 4,
  );
  if (options.action && VALID_ACTIONS.has(options.action)) {
    rig.setAction(options.action);
  }
  return rig;
}

function listCharacters() {
  return CHARACTER_REGISTRY.map((c) => ({
    id: c.id,
    name: c.name,
    role: c.role,
    defaultBodyColor: c.defaultBodyColor,
    defaultAccentColor: c.defaultAccentColor,
    defaultVisorColor: c.defaultVisorColor,
    defaultSkinColor: c.defaultSkinColor,
    defaultAction: c.defaultAction,
  }));
}

function destroyAll() {
  Array.from(activeInstances).forEach((inst) => inst.destroy());
}

const TerraCharacterAPI = {
  mount,
  createRig,
  listCharacters,
  destroyAll,
  THREE,
  version: '1.1.0',
};

declare global {
  interface Window {
    TerraCharacter?: typeof TerraCharacterAPI;
  }
}

window.TerraCharacter = TerraCharacterAPI;

// Auto-mount if script tag does not opt out via data-auto-mount="false"
const currentScript = document.currentScript as HTMLScriptElement | null;
if (currentScript && currentScript.dataset.autoMount !== 'false') {
  const autoMount = () => {
    const mountSelector = currentScript.dataset.mount;
    const rawSize = Number(currentScript.dataset.size);
    const width = Number.isFinite(rawSize) && rawSize > 0 ? rawSize : 210;
    const height = Math.round(width * 1.15);
    const rawAction = currentScript.dataset.action as CharacterAction | undefined;
    const pos =
      currentScript.dataset.position === 'bottom-left'
        ? 'bottom-left'
        : 'bottom-right';

    mount({
      character: currentScript.dataset.character || 'scout-bot',
      container: mountSelector || null,
      width,
      height,
      floating: !mountSelector,
      position: pos,
      bodyColor: currentScript.dataset.body || undefined,
      accentColor: currentScript.dataset.accent || undefined,
      visorColor: currentScript.dataset.visor || undefined,
      skinColor: currentScript.dataset.skin || undefined,
      showJetpack: currentScript.dataset.jetpack !== 'false',
      action: rawAction && VALID_ACTIONS.has(rawAction) ? rawAction : 'idle',
      trackCursor: currentScript.dataset.trackCursor !== 'false',
    });
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', autoMount, {once: true});
  } else {
    autoMount();
  }
}
