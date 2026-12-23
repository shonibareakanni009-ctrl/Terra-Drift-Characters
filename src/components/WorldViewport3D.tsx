import React, {useCallback, useEffect, useRef, useState} from 'react';
import * as THREE from 'three';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Compass,
  Maximize2,
  RotateCcw,
  Send,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {PhotoWorldData} from '../lib/photoRelief';
import {
  BuiltWorldAssets,
  buildPhotoReliefWorld,
  buildProceduralWorld,
  computeSunDirection,
  disposeObject3D,
  getWeatherParticleStyle,
} from '../lib/proceduralAssets';
import {ProceduralSoundscape} from '../lib/soundscape';
import {TimeOfDay, WeatherType, WorldSpec} from '../lib/worldBlueprint';

export type NavInputKey =
  | 'key_w'
  | 'key_a'
  | 'key_s'
  | 'key_d'
  | 'arrow_up'
  | 'arrow_down'
  | 'arrow_left'
  | 'arrow_right'
  | 'space'
  | 'shift';

export interface QuickSteerAction {
  keyLabel: string;
  label: string;
  prompt: string;
}

interface WorldViewport3DProps {
  worldSpec: WorldSpec;
  photoWorld: PhotoWorldData | null;
  renderMode: 'biome' | 'photo';
  photoReliefScale: number;
  worldBuildVersion: number;
  quickSteers: QuickSteerAction[];
  onSteerWorld: (command: string) => void;
  onSelectTimeOfDay: (time: TimeOfDay) => void;
  onSelectWeather: (weather: WeatherType) => void;
  onOpenControls: () => void;
}

// Pre-allocated math helpers (Zero GC in render loop)
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _moveDir = new THREE.Vector3();
const _targetSkyTop = new THREE.Color();
const _targetSkyHorizon = new THREE.Color();
const _targetFog = new THREE.Color();
const _targetSun = new THREE.Color();
const _targetSunDir = new THREE.Vector3();
const _targetParticleColor = new THREE.Color();

const KEY_TO_NAV: Record<string, NavInputKey> = {
  KeyW: 'key_w',
  KeyA: 'key_a',
  KeyS: 'key_s',
  KeyD: 'key_d',
  ArrowUp: 'arrow_up',
  ArrowDown: 'arrow_down',
  ArrowLeft: 'arrow_left',
  ArrowRight: 'arrow_right',
  Space: 'space',
  ShiftLeft: 'shift',
  ShiftRight: 'shift',
};

const TIME_OPTIONS: Array<{id: TimeOfDay; label: string}> = [
  {id: 'dawn', label: 'Dawn'},
  {id: 'day', label: 'Day'},
  {id: 'golden', label: 'Golden'},
  {id: 'night', label: 'Night'},
];

const WEATHER_OPTIONS: Array<{id: WeatherType; label: string}> = [
  {id: 'clear', label: 'Clear'},
  {id: 'mist', label: 'Mist'},
  {id: 'rain', label: 'Rain'},
  {id: 'snow', label: 'Snow'},
  {id: 'fireflies', label: 'Fireflies'},
];

function formatCompass(yawRad: number): string {
  const deg = (((-yawRad * 180) / Math.PI) % 360 + 360) % 360;
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const card = dirs[Math.round(deg / 45) % 8];
  return `${card} ${String(Math.round(deg)).padStart(3, '0')}°`;
}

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

export function WorldViewport3D({
  worldSpec,
  photoWorld,
  renderMode,
  photoReliefScale,
  worldBuildVersion,
  quickSteers,
  onSteerWorld,
  onSelectTimeOfDay,
  onSelectWeather,
  onOpenControls,
}: WorldViewport3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);

  const [isMuted, setIsMuted] = useState(true);
  const [hudCollapsed, setHudCollapsed] = useState(false);
  const [pointerLocked, setPointerLocked] = useState(false);
  const [contextLost, setContextLost] = useState(false);
  const [steerInput, setSteerInput] = useState('');
  const [activeKeys, setActiveKeys] = useState<Set<NavInputKey>>(new Set());
  const [telemetry, setTelemetry] = useState({
    x: 0,
    z: 10,
    alt: 1.8,
    heading: 'N 000°',
  });

  const heldKeysRef = useRef<Set<NavInputKey>>(new Set());
  const soundRef = useRef<ProceduralSoundscape | null>(null);
  const worldSpecRef = useRef<WorldSpec>(worldSpec);
  const isMutedRef = useRef<boolean>(isMuted);

  const engineRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    keyLight: THREE.DirectionalLight;
    hemiLight: THREE.HemisphereLight;
    rimLight: THREE.DirectionalLight;
    fog: THREE.FogExp2;
    built: BuiltWorldAssets | null;
    isSoftwareGl: boolean;
    playerPos: THREE.Vector3;
    velXZ: THREE.Vector2;
    velY: number;
    grounded: boolean;
    yaw: number;
    pitch: number;
    targetYaw: number;
    targetPitch: number;
    bobPhase: number;
    lastWeather: WeatherType;
  } | null>(null);

  // Sync weather particle velocities/style immediately when weather changes mid-session
  useEffect(() => {
    worldSpecRef.current = worldSpec;
    soundRef.current?.configure(worldSpec.biome, worldSpec.weather);

    const eng = engineRef.current;
    if (eng && eng.built && eng.lastWeather !== worldSpec.weather) {
      eng.lastWeather = worldSpec.weather;
      const vel = eng.built.particleVelocities;
      const count = vel.length / 3;
      for (let i = 0; i < count; i++) {
        if (worldSpec.weather === 'rain') {
          vel[i * 3] = -0.8;
          vel[i * 3 + 1] = -18 - (i % 7);
          vel[i * 3 + 2] = 0.4;
        } else if (worldSpec.weather === 'snow') {
          vel[i * 3] = ((i % 5) - 2) * 0.3;
          vel[i * 3 + 1] = -1.6 - (i % 4) * 0.35;
          vel[i * 3 + 2] = (((i + 2) % 5) - 2) * 0.3;
        } else {
          vel[i * 3] = ((i % 7) - 3) * 0.16;
          vel[i * 3 + 1] = (((i + 3) % 5) - 2) * 0.12;
          vel[i * 3 + 2] = (((i + 1) % 7) - 3) * 0.16;
        }
      }
      const style = getWeatherParticleStyle(worldSpec.weather);
      eng.built.particleMat.size = style.size;
      eng.built.particleMat.opacity = style.opacity;
      _targetParticleColor.setHex(style.color);
      eng.built.particleMat.color.copy(_targetParticleColor);
    }
  }, [worldSpec]);

  useEffect(() => {
    isMutedRef.current = isMuted;
    if (!isMuted) {
      soundRef.current?.init();
      soundRef.current?.configure(worldSpecRef.current.biome, worldSpecRef.current.weather);
    }
    soundRef.current?.setMuted(isMuted);
  }, [isMuted]);

  const rebuildActiveWorld = useCallback(
    (
      nextSpec: WorldSpec,
      nextPhoto: PhotoWorldData | null,
      mode: 'biome' | 'photo',
      reliefScale: number,
    ) => {
      const eng = engineRef.current;
      if (!eng) return;

      if (eng.built) {
        eng.scene.remove(eng.built.worldGroup);
        disposeObject3D(eng.built.worldGroup);
        eng.built = null;
      }

      const maxAniso = eng.renderer.capabilities.getMaxAnisotropy();
      const built =
        mode === 'photo' && nextPhoto
          ? buildPhotoReliefWorld(nextPhoto, nextSpec, maxAniso, eng.isSoftwareGl, reliefScale)
          : buildProceduralWorld(nextSpec, maxAniso, eng.isSoftwareGl);

      eng.scene.add(built.worldGroup);
      eng.built = built;
      eng.lastWeather = nextSpec.weather;

      const horizonHex =
        mode === 'photo' && nextPhoto ? nextPhoto.skyHorizonHex : nextSpec.fogHex;
      eng.scene.background = new THREE.Color(horizonHex);
      eng.fog.color.set(horizonHex);
      eng.fog.density = mode === 'photo' ? 0.0085 : nextSpec.fogDensity;

      eng.playerPos.copy(built.spawnPosition);
      eng.velXZ.set(0, 0);
      eng.velY = 0;
      eng.grounded = true;
      eng.yaw = built.spawnYaw;
      eng.targetYaw = built.spawnYaw;
      eng.pitch = -0.04;
      eng.targetPitch = -0.04;

      if (!eng.isSoftwareGl) {
        eng.renderer.compile(eng.scene, eng.camera);
      }

      setTelemetry({
        x: Math.round(built.spawnPosition.x),
        z: Math.round(built.spawnPosition.z),
        alt: Number(built.spawnPosition.y.toFixed(1)),
        heading: formatCompass(built.spawnYaw),
      });
    },
    [],
  );

  // Initialize Three.js renderer + scene once
  useEffect(() => {
    const mountEl = mountRef.current;
    if (!mountEl) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = mountEl.clientWidth || 960;
    const height = mountEl.clientHeight || 540;
    renderer.setSize(width, height);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    mountEl.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const fog = new THREE.FogExp2(worldSpecRef.current.fogHex, worldSpecRef.current.fogDensity);
    scene.fog = fog;
    scene.background = new THREE.Color(worldSpecRef.current.fogHex);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(68, width / height, 0.15, 440);
    camera.rotation.order = 'YXZ';

    const hemiLight = new THREE.HemisphereLight(
      worldSpecRef.current.hemiSkyHex,
      worldSpecRef.current.hemiGroundHex,
      0.85,
    );
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(
      worldSpecRef.current.sunHex,
      worldSpecRef.current.sunIntensity,
    );
    keyLight.position.set(45, 38, -32);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 180;
    const d = 55;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);
    scene.add(keyLight.target);

    const rimLight = new THREE.DirectionalLight(0x9ec5ff, 0.45);
    rimLight.position.set(-40, 22, 45);
    scene.add(rimLight);

    const soundscape = new ProceduralSoundscape();
    soundRef.current = soundscape;

    engineRef.current = {
      renderer,
      scene,
      camera,
      keyLight,
      hemiLight,
      rimLight,
      fog,
      built: null,
      isSoftwareGl,
      playerPos: new THREE.Vector3(0, 2, 10),
      velXZ: new THREE.Vector2(0, 0),
      velY: 0,
      grounded: true,
      yaw: 0,
      pitch: -0.04,
      targetYaw: 0,
      targetPitch: -0.04,
      bobPhase: 0,
      lastWeather: worldSpecRef.current.weather,
    };

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => {
      setContextLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(1, Math.floor(entry.contentRect.width));
        const h = Math.max(1, Math.floor(entry.contentRect.height));
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      }
    });
    resizeObserver.observe(mountEl);

    let dragging = false;
    let lastMouseX = 0;
    let lastMouseY = 0;

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      dragging = true;
      lastMouseX = e.clientX;
      lastMouseY = e.clientY;
      if (!isMutedRef.current) {
        soundRef.current?.init();
      }
    };

    const onDoubleClick = () => {
      if (document.pointerLockElement !== renderer.domElement) {
        renderer.domElement.requestPointerLock?.();
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const eng = engineRef.current;
      if (!eng) return;

      if (document.pointerLockElement === renderer.domElement) {
        eng.targetYaw -= e.movementX * 0.0022;
        eng.targetPitch = THREE.MathUtils.clamp(
          eng.targetPitch - e.movementY * 0.0022,
          -1.25,
          1.25,
        );
      } else if (dragging) {
        const dx = e.clientX - lastMouseX;
        const dy = e.clientY - lastMouseY;
        lastMouseX = e.clientX;
        lastMouseY = e.clientY;
        eng.targetYaw -= dx * 0.0042;
        eng.targetPitch = THREE.MathUtils.clamp(
          eng.targetPitch - dy * 0.0042,
          -1.25,
          1.25,
        );
      }
    };

    const onPointerUp = () => {
      dragging = false;
    };

    const onPointerLockChange = () => {
      setPointerLocked(document.pointerLockElement === renderer.domElement);
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('dblclick', onDoubleClick);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    document.addEventListener('pointerlockchange', onPointerLockChange);

    let frameId = 0;
    let disposed = false;
    let lastTelemetryTime = 0;
    const clock = new THREE.Clock();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      gl.flush();
      if (!sync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const poll = () => {
        if (disposed) {
          gl.deleteSync(sync);
          return;
        }
        const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const eng = engineRef.current;
      if (!eng) return;

      const delta = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.getElapsedTime();
      const held = heldKeysRef.current;
      const spec = worldSpecRef.current;

      const lookSpeed = 1.65;
      if (held.has('arrow_left')) eng.targetYaw += lookSpeed * delta;
      if (held.has('arrow_right')) eng.targetYaw -= lookSpeed * delta;
      if (held.has('arrow_up')) {
        eng.targetPitch = THREE.MathUtils.clamp(eng.targetPitch + 1.15 * delta, -1.25, 1.25);
      }
      if (held.has('arrow_down')) {
        eng.targetPitch = THREE.MathUtils.clamp(eng.targetPitch - 1.15 * delta, -1.25, 1.25);
      }

      eng.yaw = THREE.MathUtils.damp(eng.yaw, eng.targetYaw, 14, delta);
      eng.pitch = THREE.MathUtils.damp(eng.pitch, eng.targetPitch, 14, delta);

      _forward.set(-Math.sin(eng.yaw), 0, -Math.cos(eng.yaw));
      _right.set(Math.cos(eng.yaw), 0, -Math.sin(eng.yaw));
      _moveDir.set(0, 0, 0);

      if (held.has('key_w')) _moveDir.add(_forward);
      if (held.has('key_s')) _moveDir.sub(_forward);
      if (held.has('key_d')) _moveDir.add(_right);
      if (held.has('key_a')) _moveDir.sub(_right);

      const hasMove = _moveDir.lengthSq() > 0;
      if (hasMove) _moveDir.normalize();

      const isSprinting = held.has('shift') && hasMove;
      const maxSpeed = held.has('shift') ? 16.5 : 9.5;
      const targetVx = _moveDir.x * maxSpeed;
      const targetVz = _moveDir.z * maxSpeed;

      eng.velXZ.x = THREE.MathUtils.damp(eng.velXZ.x, targetVx, 9.5, delta);
      eng.velXZ.y = THREE.MathUtils.damp(eng.velXZ.y, targetVz, 9.5, delta);

      eng.playerPos.x += eng.velXZ.x * delta;
      eng.playerPos.z += eng.velXZ.y * delta;

      const maxR = eng.built?.maxRadius ?? 100;
      const dist = Math.hypot(eng.playerPos.x, eng.playerPos.z);
      if (dist > maxR) {
        const s = maxR / dist;
        eng.playerPos.x *= s;
        eng.playerPos.z *= s;
      }

      const groundY = eng.built ? eng.built.heightAt(eng.playerPos.x, eng.playerPos.z) : 0;
      const floorEyeY =
        Math.max(groundY, spec.waterEnabled ? spec.waterLevel - 0.15 : -99) + 1.78;

      if (held.has('space') && eng.grounded) {
        eng.velY = 7.4;
        eng.grounded = false;
      }

      if (!eng.grounded) {
        eng.velY -= 18.5 * delta;
        eng.playerPos.y += eng.velY * delta;
        if (eng.playerPos.y <= floorEyeY) {
          eng.playerPos.y = floorEyeY;
          eng.velY = 0;
          eng.grounded = true;
        }
      } else {
        eng.playerPos.y = THREE.MathUtils.damp(eng.playerPos.y, floorEyeY, 12, delta);
      }

      const speedMag = Math.hypot(eng.velXZ.x, eng.velXZ.y);
      let bobOffset = 0;
      if (eng.grounded && speedMag > 0.6) {
        eng.bobPhase += delta * (held.has('shift') ? 11.5 : 7.8);
        bobOffset = Math.sin(eng.bobPhase) * Math.min(speedMag / 12, 1) * 0.065;
      }

      // Dynamic FOV widening while sprinting
      const targetFov = isSprinting ? 76 : 68;
      if (Math.abs(eng.camera.fov - targetFov) > 0.02) {
        eng.camera.fov = THREE.MathUtils.damp(eng.camera.fov, targetFov, 7, delta);
        eng.camera.updateProjectionMatrix();
      }

      eng.camera.position.set(eng.playerPos.x, eng.playerPos.y + bobOffset, eng.playerPos.z);
      eng.camera.rotation.set(eng.pitch, eng.yaw, 0, 'YXZ');

      // Solar / lunar light direction
      _targetSunDir.copy(computeSunDirection(spec.sunElevationDeg, spec.sunAzimuthDeg));
      if (!eng.isSoftwareGl) {
        const sunDist = 65;
        eng.keyLight.position.set(
          eng.playerPos.x + _targetSunDir.x * sunDist,
          eng.playerPos.y + _targetSunDir.y * sunDist,
          eng.playerPos.z + _targetSunDir.z * sunDist,
        );
        eng.keyLight.target.position.copy(eng.playerPos);
      }

      // Smoothly interpolate live atmosphere uniforms
      _targetSkyTop.set(spec.skyTopHex);
      _targetSkyHorizon.set(spec.skyHorizonHex);
      _targetFog.set(spec.fogHex);
      _targetSun.set(spec.sunHex);
      const targetNight =
        spec.timeOfDay === 'night' ? 1 : spec.timeOfDay === 'twilight' ? 0.55 : 0;

      if (eng.built) {
        eng.built.skyUniforms.uTopColor.value.lerp(_targetSkyTop, delta * 2.6);
        eng.built.skyUniforms.uHorizonColor.value.lerp(_targetSkyHorizon, delta * 2.6);
        eng.built.skyUniforms.uSunColor.value.lerp(_targetSun, delta * 2.6);
        eng.built.skyUniforms.uSunDir.value.lerp(_targetSunDir, delta * 2.6).normalize();
        eng.built.skyUniforms.uNightFactor.value = THREE.MathUtils.damp(
          eng.built.skyUniforms.uNightFactor.value,
          targetNight,
          2.6,
          delta,
        );

        eng.built.starMat.opacity = THREE.MathUtils.damp(
          eng.built.starMat.opacity,
          spec.timeOfDay === 'night' ? 0.92 : spec.timeOfDay === 'twilight' ? 0.45 : 0,
          2.6,
          delta,
        );

        eng.built.cloudGroup.position.x = Math.sin(elapsed * 0.022) * 18;
        eng.built.cloudGroup.position.z = Math.cos(elapsed * 0.015) * 10;

        if (eng.built.birdGroup) {
          for (const child of eng.built.birdGroup.children) {
            const ud = child.userData as {
              radius: number;
              speed: number;
              phase: number;
              baseY: number;
            };
            const ang = ud.phase + elapsed * ud.speed;
            child.position.set(
              Math.cos(ang) * ud.radius,
              ud.baseY + Math.sin(elapsed * 1.8 + ud.phase) * 0.7,
              Math.sin(ang) * ud.radius,
            );
            child.rotation.y = -ang;
            child.rotation.z = Math.sin(elapsed * 5 + ud.phase) * 0.14;
          }
        }

        for (const ring of eng.built.animatedRings) {
          ring.rotation.z = elapsed * 0.75;
        }

        if (eng.built.grassUniforms) {
          eng.built.grassUniforms.uTime.value = elapsed;
        }
        if (eng.built.waterUniforms) {
          eng.built.waterUniforms.uTime.value = elapsed;
        }

        const posAttr = eng.built.particles.geometry.attributes.position as THREE.BufferAttribute;
        const arr = posAttr.array as Float32Array;
        const vel = eng.built.particleVelocities;
        const area = eng.built.particleAreaRadius;

        for (let i = 0; i < posAttr.count; i++) {
          const i3 = i * 3;
          arr[i3] += vel[i3] * delta;
          arr[i3 + 1] += vel[i3 + 1] * delta;
          arr[i3 + 2] += vel[i3 + 2] * delta;

          const dx = arr[i3] - eng.playerPos.x;
          const dz = arr[i3 + 2] - eng.playerPos.z;
          if (dx > area) arr[i3] -= area * 2;
          if (dx < -area) arr[i3] += area * 2;
          if (dz > area) arr[i3 + 2] -= area * 2;
          if (dz < -area) arr[i3 + 2] += area * 2;

          if (arr[i3 + 1] < -2) arr[i3 + 1] = 22;
          if (arr[i3 + 1] > 24) arr[i3 + 1] = 0.5;
        }
        posAttr.needsUpdate = true;
      }

      eng.fog.color.lerp(_targetFog, delta * 2.5);
      eng.fog.density = THREE.MathUtils.damp(eng.fog.density, spec.fogDensity, 2.5, delta);
      if (eng.scene.background instanceof THREE.Color) {
        eng.scene.background.lerp(_targetFog, delta * 2.5);
      }
      eng.keyLight.color.lerp(_targetSun, delta * 2.5);
      eng.keyLight.intensity = THREE.MathUtils.damp(
        eng.keyLight.intensity,
        spec.sunIntensity,
        2.5,
        delta,
      );

      soundRef.current?.updateMovement(speedMag, eng.grounded, delta);

      if (elapsed - lastTelemetryTime > 0.16) {
        lastTelemetryTime = elapsed;
        setTelemetry({
          x: Math.round(eng.playerPos.x),
          z: Math.round(eng.playerPos.z),
          alt: Number(eng.playerPos.y.toFixed(1)),
          heading: formatCompass(eng.yaw),
        });
      }

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    if (isSoftwareGl) {
      afterDraw(tick);
    } else {
      frameId = requestAnimationFrame(tick);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('dblclick', onDoubleClick);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

      if (engineRef.current?.built) {
        disposeObject3D(engineRef.current.built.worldGroup);
      }
      envTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mountEl) {
        mountEl.removeChild(renderer.domElement);
      }
      soundscape.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    rebuildActiveWorld(worldSpec, photoWorld, renderMode, photoReliefScale);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [worldBuildVersion, renderMode, photoReliefScale]);

  useEffect(() => {
    const isEditable = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable;
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (isEditable(e.target)) return;

      if (e.code === 'KeyH' && !e.repeat) {
        setHudCollapsed((v) => !v);
        return;
      }

      const mapped = KEY_TO_NAV[e.code];
      if (mapped) {
        e.preventDefault();
        if (!heldKeysRef.current.has(mapped)) {
          heldKeysRef.current.add(mapped);
          setActiveKeys(new Set(heldKeysRef.current));
        }
        return;
      }

      if (e.repeat) return;
      const steerMap: Record<string, string | undefined> = {
        KeyE: quickSteers[0]?.prompt,
        KeyQ: quickSteers[1]?.prompt,
        KeyR: quickSteers[2]?.prompt,
      };
      const cmd = steerMap[e.code];
      if (cmd) {
        e.preventDefault();
        onSteerWorld(cmd);
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const mapped = KEY_TO_NAV[e.code];
      if (!mapped) return;
      if (heldKeysRef.current.has(mapped)) {
        heldKeysRef.current.delete(mapped);
        setActiveKeys(new Set(heldKeysRef.current));
      }
    };

    const handleBlur = () => {
      if (heldKeysRef.current.size > 0) {
        heldKeysRef.current.clear();
        setActiveKeys(new Set());
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, [quickSteers, onSteerWorld]);

  const setVirtualKey = (key: NavInputKey, down: boolean) => {
    if (down) {
      if (!heldKeysRef.current.has(key)) {
        heldKeysRef.current.add(key);
        setActiveKeys(new Set(heldKeysRef.current));
      }
    } else if (heldKeysRef.current.has(key)) {
      heldKeysRef.current.delete(key);
      setActiveKeys(new Set(heldKeysRef.current));
    }
  };

  const handleResetPosition = () => {
    const eng = engineRef.current;
    if (!eng || !eng.built) return;
    eng.playerPos.copy(eng.built.spawnPosition);
    eng.velXZ.set(0, 0);
    eng.velY = 0;
    eng.yaw = eng.built.spawnYaw;
    eng.targetYaw = eng.built.spawnYaw;
    eng.pitch = -0.04;
    eng.targetPitch = -0.04;
  };

  const handleFullscreen = () => {
    const el = containerRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else {
      void el.requestFullscreen?.();
    }
  };

  const handleSteerSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = steerInput.trim();
    if (!trimmed) return;
    onSteerWorld(trimmed);
    setSteerInput('');
  };

  const renderPadKey = (key: NavInputKey, label: React.ReactNode, ariaLabel: string) => {
    const active = activeKeys.has(key);
    return (
      <button
        type="button"
        aria-label={ariaLabel}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          setVirtualKey(key, true);
        }}
        onPointerUp={() => setVirtualKey(key, false)}
        onPointerCancel={() => setVirtualKey(key, false)}
        className={`flex h-9 w-9 items-center justify-center rounded-md border text-xs font-mono font-semibold transition-transform duration-100 select-none touch-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
          active
            ? 'border-amber-400 bg-amber-500 text-slate-950 scale-95'
            : 'border-white/15 bg-[#090B0E] text-slate-200 hover:border-white/30 hover:text-white'
        }`}
      >
        {label}
      </button>
    );
  };

  return (
    <div
      ref={containerRef}
      className="relative aspect-video w-full overflow-hidden rounded-xl border border-white/10 bg-[#0D1117]"
    >
      {/* Isolated WebGL Mount Container */}
      <div ref={mountRef} className="absolute inset-0 cursor-grab active:cursor-grabbing" />

      {contextLost && (
        <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-[#090B0E]/90 p-6 text-center">
          <Compass className="h-10 w-10 text-amber-400" />
          <p className="mt-3 font-display text-lg font-semibold text-white">
            WebGL Context Interrupted
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Waiting for browser graphics context to restore automatically.
          </p>
        </div>
      )}

      {/* Minimal Top-Left World Spec & Compass Readout */}
      <div className="pointer-events-none absolute top-3 left-3 z-10 flex items-center gap-2.5 rounded-lg border border-white/15 bg-[#090B0E]/85 px-3 py-1.5">
        <span className="text-xs font-semibold text-white truncate max-w-[180px]">
          {renderMode === 'photo' && photoWorld ? photoWorld.fileName : worldSpec.title}
        </span>
        <span className="text-slate-500" aria-hidden="true">
          ·
        </span>
        <span className="font-mono text-[11px] tabular-nums text-amber-400">
          {telemetry.heading}
        </span>
        <span className="text-slate-500 hidden sm:inline" aria-hidden="true">
          ·
        </span>
        <span className="font-mono text-[11px] tabular-nums text-slate-300 hidden sm:inline">
          {telemetry.x}m, {telemetry.z}m · {telemetry.alt}m
        </span>
      </div>

      {/* Top-Right Compact Utility Actions */}
      <div className="absolute top-3 right-3 z-10 flex items-center gap-2">
        <button
          type="button"
          onClick={handleResetPosition}
          title="Reset camera to spawn"
          aria-label="Reset camera to spawn"
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-[#090B0E]/85 text-slate-200 transition-colors hover:border-white/30 hover:text-white"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onOpenControls}
          className="rounded-lg border border-white/15 bg-[#090B0E]/85 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-white/30 hover:text-white whitespace-nowrap shrink-0"
        >
          Controls
        </button>
        <button
          type="button"
          onClick={() => setIsMuted((m) => !m)}
          aria-label={isMuted ? 'Enable ambient audio' : 'Mute ambient audio'}
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-[#090B0E]/85 text-slate-200 transition-colors hover:border-white/30 hover:text-white"
        >
          {isMuted ? (
            <VolumeX className="h-4 w-4" />
          ) : (
            <Volume2 className="h-4 w-4 text-amber-400" />
          )}
        </button>
        <button
          type="button"
          onClick={handleFullscreen}
          aria-label="Toggle fullscreen"
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-[#090B0E]/85 text-slate-200 transition-colors hover:border-white/30 hover:text-white"
        >
          <Maximize2 className="h-4 w-4" />
        </button>
      </div>

      {/* Collapsible Bottom Control Dock (Zero Viewport Center Occlusion) */}
      <div
        className={`pointer-events-none absolute inset-x-0 bottom-3 z-10 flex flex-col items-center px-3 transition-transform duration-200 ease-out ${
          hudCollapsed ? 'translate-y-[calc(100%-26px)]' : 'translate-y-0'
        }`}
      >
        <button
          type="button"
          onClick={() => setHudCollapsed((v) => !v)}
          className="pointer-events-auto mb-1.5 flex items-center gap-1 rounded-t-md border border-b-0 border-white/15 bg-[#090B0E]/90 px-3 py-0.5 text-[11px] font-medium text-slate-300 hover:text-white"
        >
          {hudCollapsed ? (
            <>
              <ChevronUp className="h-3 w-3" />
              Show Controls (H)
            </>
          ) : (
            <>
              <ChevronDown className="h-3 w-3" />
              Hide Controls (H)
            </>
          )}
        </button>

        <div className="pointer-events-auto flex w-full max-w-[940px] flex-wrap items-center justify-between gap-3 rounded-xl border border-white/15 bg-[#090B0E]/92 px-4 py-2.5">
          {/* Tactile WASD + Arrow Pad */}
          <div className="flex items-center gap-3">
            <div className="flex flex-col items-center gap-1">
              {renderPadKey('key_w', 'W', 'Move forward (W)')}
              <div className="flex items-center gap-1">
                {renderPadKey('key_a', 'A', 'Strafe left (A)')}
                {renderPadKey('key_s', 'S', 'Move backward (S)')}
                {renderPadKey('key_d', 'D', 'Strafe right (D)')}
              </div>
            </div>

            <div className="h-12 w-px bg-white/10" aria-hidden="true" />

            <div className="flex flex-col items-center gap-1">
              {renderPadKey('arrow_up', <ArrowUp className="h-3.5 w-3.5" />, 'Look up')}
              <div className="flex items-center gap-1">
                {renderPadKey('arrow_left', <ArrowLeft className="h-3.5 w-3.5" />, 'Turn left')}
                {renderPadKey('arrow_down', <ArrowDown className="h-3.5 w-3.5" />, 'Look down')}
                {renderPadKey('arrow_right', <ArrowRight className="h-3.5 w-3.5" />, 'Turn right')}
              </div>
            </div>
          </div>

          {/* Live Atmosphere Controls & Steering */}
          <div className="flex min-w-[260px] flex-1 flex-col gap-2">
            {/* Segmented Time-of-Day & Weather Selectors */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-0.5 rounded-md border border-white/10 bg-[#141922] p-0.5">
                {TIME_OPTIONS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onSelectTimeOfDay(t.id)}
                    className={`rounded px-2 py-0.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                      worldSpec.timeOfDay === t.id
                        ? 'bg-amber-500 text-slate-950 font-semibold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-0.5 rounded-md border border-white/10 bg-[#141922] p-0.5">
                {WEATHER_OPTIONS.map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => onSelectWeather(w.id)}
                    className={`rounded px-2 py-0.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                      worldSpec.weather === w.id
                        ? 'bg-slate-200 text-slate-950 font-semibold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {w.label}
                  </button>
                ))}
              </div>
            </div>

            <form onSubmit={handleSteerSubmit} className="flex items-center gap-2">
              <input
                type="text"
                value={steerInput}
                onChange={(e) => setSteerInput(e.target.value)}
                placeholder='Type atmosphere shift (e.g. "twilight fireflies", "snow", "dawn")'
                className="h-8 min-w-0 flex-1 rounded-md border border-white/10 bg-[#141922] px-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-500/60 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!steerInput.trim()}
                className="flex h-8 items-center gap-1.5 rounded-md bg-amber-500 px-3 text-xs font-semibold text-slate-950 transition-colors hover:bg-amber-400 disabled:bg-slate-800 disabled:text-slate-500 whitespace-nowrap shrink-0"
              >
                <Send className="h-3 w-3" />
                Apply
              </button>
            </form>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {quickSteers.slice(0, 3).map((action) => (
                  <button
                    key={action.keyLabel}
                    type="button"
                    onClick={() => onSteerWorld(action.prompt)}
                    className="flex items-center gap-1 rounded border border-white/10 bg-[#141922] px-2 py-0.5 text-[11px] text-slate-300 transition-colors hover:border-amber-500/40 hover:text-white whitespace-nowrap shrink-0"
                  >
                    <span className="font-mono font-semibold text-amber-400">
                      {action.keyLabel}
                    </span>
                    <span>{action.label}</span>
                  </button>
                ))}
              </div>
              <span className="text-[11px] text-slate-400 hidden sm:inline">
                {pointerLocked
                  ? 'Mouse locked · Esc to release'
                  : 'Drag or dbl-click to look · Space jump · Shift sprint'}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
