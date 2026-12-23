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
  Heart,
  Maximize2,
  Play,
  RotateCcw,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {BuiltAirplane, createAirplaneModel} from '../lib/flightBuilder';
import {CustomGameConfig} from '../lib/gameConfig';
import {buildGameEntities, BuiltGameEntities} from '../lib/gameWorldBuilder';
import {PhotoWorldData} from '../lib/photoRelief';
import {
  BuiltWorldAssets,
  buildPhotoReliefWorld,
  buildProceduralWorld,
  computeSunDirection,
  disposeObject3D,
} from '../lib/proceduralAssets';
import {buildRaceTrack, BuiltRaceTrack, MinimapPoint} from '../lib/raceTrackBuilder';
import {ProceduralSoundscape} from '../lib/soundscape';
import {WorldSpec} from '../lib/worldBlueprint';
import {NavInputKey} from './WorldViewport3D';

export type GamePhase = 'ready' | 'playing' | 'won' | 'lost';

interface GameViewport3DProps {
  gameConfig: CustomGameConfig;
  worldSpec: WorldSpec;
  photoWorld: PhotoWorldData | null;
  usePhotoTerrain: boolean;
  buildVersion: number;
  onGameComplete: (result: {won: boolean; score: number; elapsedSec: number}) => void;
  onOpenControls: () => void;
}

const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _moveDir = new THREE.Vector3();
const _toTarget = new THREE.Vector3();
const _targetSunDir = new THREE.Vector3();
const _flightDir = new THREE.Vector3();
const _chaseCamPos = new THREE.Vector3();
const _chaseLookAt = new THREE.Vector3();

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

function formatClock(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function GameViewport3D({
  gameConfig,
  worldSpec,
  photoWorld,
  usePhotoTerrain,
  buildVersion,
  onGameComplete,
  onOpenControls,
}: GameViewport3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);

  const [phase, setPhase] = useState<GamePhase>('ready');
  const [score, setScore] = useState(0);
  const [collectedCount, setCollectedCount] = useState(0);
  const [currentLap, setCurrentLap] = useState(1);
  const [bestLapSec, setBestLapSec] = useState<number | null>(null);
  const [speedKmh, setSpeedKmh] = useState(0);
  const [altitudeM, setAltitudeM] = useState(18);
  const [surfaceState, setSurfaceState] = useState<'track' | 'offtrack' | 'boost'>('track');
  const [hearts, setHearts] = useState(3);
  const [timeLeft, setTimeLeft] = useState(gameConfig.timeLimitSec);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [endReason, setEndReason] = useState<'cleared' | 'timeout' | 'defeated'>('cleared');
  const [targetHint, setTargetHint] = useState('--');
  const [hurtFlash, setHurtFlash] = useState(false);

  const [minimapPath, setMinimapPath] = useState<string>('');
  const [playerMapPt, setPlayerMapPt] = useState<MinimapPoint | null>(null);
  const [gateMapPt, setGateMapPt] = useState<MinimapPoint | null>(null);
  const [playerYawDeg, setPlayerYawDeg] = useState<number>(0);
  const [raceNav, setRaceNav] = useState<{
    turnLabel: string;
    upcomingText: string;
    arrowDeg: number;
    distMeters: number;
    wrongWay: boolean;
    gateNum: number;
  }>({
    turnLabel: 'Straight',
    upcomingText: 'Follow road chevrons',
    arrowDeg: 0,
    distMeters: 0,
    wrongWay: false,
    gateNum: 1,
  });

  const [isMuted, setIsMuted] = useState(true);
  const [hudCollapsed, setHudCollapsed] = useState(false);
  const [pointerLocked, setPointerLocked] = useState(false);
  const [contextLost, setContextLost] = useState(false);
  const [activeKeys, setActiveKeys] = useState<Set<NavInputKey>>(new Set());

  const heldKeysRef = useRef<Set<NavInputKey>>(new Set());
  const soundRef = useRef<ProceduralSoundscape | null>(null);
  const phaseRef = useRef<GamePhase>('ready');
  const configRef = useRef<CustomGameConfig>(gameConfig);
  const specRef = useRef<WorldSpec>(worldSpec);
  const isMutedRef = useRef<boolean>(isMuted);
  const onGameCompleteRef = useRef(onGameComplete);

  useEffect(() => {
    onGameCompleteRef.current = onGameComplete;
  }, [onGameComplete]);

  useEffect(() => {
    configRef.current = gameConfig;
    specRef.current = worldSpec;
  }, [gameConfig, worldSpec]);

  useEffect(() => {
    isMutedRef.current = isMuted;
    if (!isMuted) {
      soundRef.current?.init();
      soundRef.current?.configure(specRef.current.biome, specRef.current.weather);
    }
    soundRef.current?.setMuted(isMuted);
  }, [isMuted]);

  const engineRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    keyLight: THREE.DirectionalLight;
    fog: THREE.FogExp2;
    built: BuiltWorldAssets | null;
    raceTrack: BuiltRaceTrack | null;
    airplane: BuiltAirplane | null;
    gameEntities: BuiltGameEntities | null;
    isSoftwareGl: boolean;
    playerPos: THREE.Vector3;
    velXZ: THREE.Vector2;
    velY: number;
    airspeed: number;
    grounded: boolean;
    yaw: number;
    pitch: number;
    roll: number;
    targetYaw: number;
    targetPitch: number;
    bobPhase: number;
    boostTimer: number;
    boostCooldown: number;
    score: number;
    combo: number;
    lastCollectTime: number;
    collectedCount: number;
    nextGateIndex: number;
    currentLap: number;
    totalLaps: number;
    lapStartElapsed: number;
    bestLapSec: number | null;
    hearts: number;
    invulnTimer: number;
    timeRemaining: number;
    elapsed: number;
  } | null>(null);

  const rebuildArena = useCallback(() => {
    const eng = engineRef.current;
    if (!eng) return;

    if (eng.gameEntities) {
      eng.scene.remove(eng.gameEntities.gameGroup);
      disposeObject3D(eng.gameEntities.gameGroup);
      eng.gameEntities = null;
    }
    if (eng.airplane) {
      eng.scene.remove(eng.airplane.group);
      disposeObject3D(eng.airplane.group);
      eng.airplane = null;
    }
    if (eng.raceTrack) {
      eng.scene.remove(eng.raceTrack.trackGroup);
      disposeObject3D(eng.raceTrack.trackGroup);
      eng.raceTrack = null;
    }
    if (eng.built) {
      eng.scene.remove(eng.built.worldGroup);
      disposeObject3D(eng.built.worldGroup);
      eng.built = null;
    }

    const spec = specRef.current;
    const cfg = configRef.current;
    const maxAniso = eng.renderer.capabilities.getMaxAnisotropy();
    const isCircuitRace = cfg.genre === 'race' && !(usePhotoTerrain && photoWorld);

    const raceTrack = isCircuitRace
      ? buildRaceTrack(spec, cfg.trackStyle ?? 'gp_circuit', maxAniso, eng.isSoftwareGl)
      : null;

    const built =
      usePhotoTerrain && photoWorld
        ? buildPhotoReliefWorld(photoWorld, spec, maxAniso, eng.isSoftwareGl, 20)
        : buildProceduralWorld(spec, maxAniso, eng.isSoftwareGl, raceTrack?.terrainModifier);

    eng.scene.add(built.worldGroup);
    eng.built = built;

    if (raceTrack) {
      eng.scene.add(raceTrack.trackGroup);
      eng.raceTrack = raceTrack;
      const poly = raceTrack.minimapPoints
        .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
        .join(' ');
      setMinimapPath(poly);
      setPlayerMapPt(
        raceTrack.toMinimapCoord(raceTrack.spawnPosition.x, raceTrack.spawnPosition.z),
      );
    } else {
      setMinimapPath('');
      setPlayerMapPt(null);
      setGateMapPt(null);
    }

    const entities = buildGameEntities(
      cfg,
      spec,
      built.heightAt,
      raceTrack ? raceTrack.spawnPosition : built.spawnPosition,
      built.maxRadius,
      eng.isSoftwareGl,
      raceTrack,
    );
    eng.scene.add(entities.gameGroup);
    eng.gameEntities = entities;

    if (raceTrack && entities.targets[0]) {
      setGateMapPt(
        raceTrack.toMinimapCoord(
          entities.targets[0].position.x,
          entities.targets[0].position.z,
        ),
      );
    }

    let flightSpawnPos: THREE.Vector3 | null = null;
    let flightSpawnYaw = 0;

    if (cfg.genre === 'flight') {
      const airplane = createAirplaneModel(spec.accentGlowHex, eng.isSoftwareGl);
      eng.airplane = airplane;
      eng.scene.add(airplane.group);

      const firstRing = entities.targets[0];
      const spawnX = 0;
      const spawnZ = 20;
      const spawnGround = Math.max(
        built.heightAt(spawnX, spawnZ),
        spec.waterEnabled ? spec.waterLevel : -5,
      );
      flightSpawnPos = new THREE.Vector3(spawnX, spawnGround + 18, spawnZ);
      if (firstRing) {
        flightSpawnYaw = Math.atan2(
          -(firstRing.position.x - flightSpawnPos.x),
          -(firstRing.position.z - flightSpawnPos.z),
        );
      }
      airplane.group.position.copy(flightSpawnPos);
      airplane.group.rotation.order = 'YXZ';
      airplane.group.rotation.set(0, flightSpawnYaw, 0);
    }

    const horizonHex =
      usePhotoTerrain && photoWorld ? photoWorld.skyHorizonHex : spec.fogHex;
    eng.scene.background = new THREE.Color(horizonHex);
    eng.fog.color.set(horizonHex);
    eng.fog.density = usePhotoTerrain ? 0.0085 : spec.fogDensity;

    const startPos =
      flightSpawnPos ?? (raceTrack ? raceTrack.spawnPosition : built.spawnPosition);
    const startYaw =
      cfg.genre === 'flight'
        ? flightSpawnYaw
        : raceTrack
          ? raceTrack.spawnYaw
          : built.spawnYaw;

    eng.playerPos.copy(startPos);
    eng.velXZ.set(0, 0);
    eng.velY = 0;
    eng.airspeed = cfg.physics === 'arcade' ? 24 : 19;
    eng.grounded = cfg.genre !== 'flight';
    eng.yaw = startYaw;
    eng.targetYaw = startYaw;
    eng.pitch = cfg.genre === 'flight' ? 0.02 : -0.04;
    eng.targetPitch = cfg.genre === 'flight' ? 0.02 : -0.04;
    eng.roll = 0;
    eng.boostTimer = 0;
    eng.boostCooldown = 0;

    eng.score = 0;
    eng.combo = 0;
    eng.lastCollectTime = 0;
    eng.collectedCount = 0;
    eng.nextGateIndex = 0;
    eng.currentLap = 1;
    eng.totalLaps = cfg.genre === 'race' ? Math.max(1, cfg.raceLaps ?? 2) : 1;
    eng.lapStartElapsed = 0;
    eng.bestLapSec = null;
    eng.hearts = 3;
    eng.invulnTimer = 0;
    eng.timeRemaining = cfg.timeLimitSec;
    eng.elapsed = 0;

    if (!eng.isSoftwareGl) {
      eng.renderer.compile(eng.scene, eng.camera);
    }

    phaseRef.current = 'ready';
    setPhase('ready');
    setScore(0);
    setCollectedCount(0);
    setCurrentLap(1);
    setBestLapSec(null);
    setSpeedKmh(cfg.genre === 'flight' ? 140 : 0);
    setAltitudeM(Math.round(startPos.y));
    setSurfaceState('track');
    setHearts(3);
    setTimeLeft(cfg.timeLimitSec);
    setElapsedSec(0);
    setTargetHint('--');
    setPlayerYawDeg((-startYaw * 180) / Math.PI);
    setRaceNav({
      turnLabel: 'Straight',
      upcomingText: 'Follow blue road chevrons',
      arrowDeg: 0,
      distMeters: 0,
      wrongWay: false,
      gateNum: 1,
    });
  }, [photoWorld, usePhotoTerrain]);

  const startGame = useCallback(() => {
    rebuildArena();
    if (!isMutedRef.current) {
      soundRef.current?.init();
    }
    phaseRef.current = 'playing';
    setPhase('playing');
  }, [rebuildArena]);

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
    const fog = new THREE.FogExp2(specRef.current.fogHex, specRef.current.fogDensity);
    scene.fog = fog;
    scene.background = new THREE.Color(specRef.current.fogHex);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(70, width / height, 0.15, 440);
    camera.rotation.order = 'YXZ';

    const hemiLight = new THREE.HemisphereLight(
      specRef.current.hemiSkyHex,
      specRef.current.hemiGroundHex,
      0.85,
    );
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(
      specRef.current.sunHex,
      specRef.current.sunIntensity,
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
      fog,
      built: null,
      raceTrack: null,
      airplane: null,
      gameEntities: null,
      isSoftwareGl,
      playerPos: new THREE.Vector3(0, 2, 10),
      velXZ: new THREE.Vector2(0, 0),
      velY: 0,
      airspeed: 20,
      grounded: true,
      yaw: 0,
      pitch: -0.04,
      roll: 0,
      targetYaw: 0,
      targetPitch: -0.04,
      bobPhase: 0,
      boostTimer: 0,
      boostCooldown: 0,
      score: 0,
      combo: 0,
      lastCollectTime: 0,
      collectedCount: 0,
      nextGateIndex: 0,
      currentLap: 1,
      totalLaps: 2,
      lapStartElapsed: 0,
      bestLapSec: null,
      hearts: 3,
      invulnTimer: 0,
      timeRemaining: configRef.current.timeLimitSec,
      elapsed: 0,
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
      if (phaseRef.current === 'playing' && document.pointerLockElement !== renderer.domElement) {
        renderer.domElement.requestPointerLock?.();
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const eng = engineRef.current;
      if (!eng || phaseRef.current !== 'playing') return;

      if (document.pointerLockElement === renderer.domElement) {
        eng.targetYaw -= e.movementX * 0.0022;
        eng.targetPitch = THREE.MathUtils.clamp(
          eng.targetPitch - e.movementY * 0.0022,
          -1.2,
          1.2,
        );
      } else if (dragging) {
        const dx = e.clientX - lastMouseX;
        const dy = e.clientY - lastMouseY;
        lastMouseX = e.clientX;
        lastMouseY = e.clientY;
        eng.targetYaw -= dx * 0.0042;
        eng.targetPitch = THREE.MathUtils.clamp(
          eng.targetPitch - dy * 0.0042,
          -1.2,
          1.2,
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
    let lastHudSync = 0;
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

    function finishRound(won: boolean, reason: 'cleared' | 'timeout' | 'defeated') {
      const eng = engineRef.current;
      if (!eng || phaseRef.current !== 'playing') return;
      phaseRef.current = won ? 'won' : 'lost';
      if (document.pointerLockElement === renderer.domElement) {
        document.exitPointerLock?.();
      }

      const timeBonus = won ? Math.round(eng.timeRemaining * 15) : 0;
      const finalScore = eng.score + timeBonus;
      eng.score = finalScore;

      if (won) {
        soundRef.current?.triggerVictoryFanfare();
      }
      setScore(finalScore);
      setTimeLeft(eng.timeRemaining);
      setElapsedSec(Math.round(eng.elapsed));
      setEndReason(reason);
      setPhase(won ? 'won' : 'lost');

      onGameCompleteRef.current({
        won,
        score: finalScore,
        elapsedSec: Math.max(1, Math.round(eng.elapsed)),
      });
    }

    function tick() {
      if (disposed) return;
      const eng = engineRef.current;
      if (!eng) return;

      const delta = Math.min(clock.getDelta(), 0.05);
      const totalTime = clock.getElapsedTime();
      const held = heldKeysRef.current;
      const spec = specRef.current;
      const cfg = configRef.current;

      // Animate ambient world layers in all phases
      if (eng.built) {
        eng.built.cloudGroup.position.x = Math.sin(totalTime * 0.022) * 18;
        if (eng.built.grassUniforms) eng.built.grassUniforms.uTime.value = totalTime;
        if (eng.built.waterUniforms) eng.built.waterUniforms.uTime.value = totalTime;
        for (const ring of eng.built.animatedRings) {
          ring.rotation.z = totalTime * 0.75;
        }
      }

      // Spin airplane propeller in all phases
      if (eng.airplane) {
        const propRate = phaseRef.current === 'playing' ? 34 : 14;
        eng.airplane.propeller.rotation.z += delta * propRate;
      }

      // Animate collectibles & patrolling sentinels
      if (eng.gameEntities) {
        for (const t of eng.gameEntities.targets) {
          if (t.collected) continue;
          if (t.kind === 'relic') {
            t.coreMesh.rotation.y += delta * 1.9;
            t.coreMesh.position.y = 1.65 + Math.sin(totalTime * 2.5 + t.id) * 0.18;
            t.ringMesh.rotation.x += delta * 1.4;
            t.ringMesh.rotation.y -= delta * 0.9;
          } else {
            t.coreMesh.rotation.y += delta * 2.2;
            t.ringMesh.rotation.z += delta * 1.2;
          }
        }

        for (const h of eng.gameEntities.hazards) {
          const ang = h.phase + totalTime * h.orbitSpeed;
          const hx = h.anchor.x + Math.cos(ang) * h.orbitRadius;
          const hz = h.anchor.z + Math.sin(ang) * h.orbitRadius;
          const hy =
            cfg.genre === 'flight'
              ? h.anchor.y + Math.sin(totalTime * 2.4 + h.id) * 1.6
              : (eng.built ? eng.built.heightAt(hx, hz) : 0) +
                1.85 +
                Math.sin(totalTime * 2.8 + h.id) * 0.35;
          h.position.set(hx, hy, hz);
          h.group.position.copy(h.position);
          h.group.rotation.y = -ang;
          h.ringMesh.rotation.z += delta * 3.5;
        }
      }

      if (phaseRef.current === 'playing') {
        eng.elapsed += delta;
        eng.timeRemaining = Math.max(0, eng.timeRemaining - delta);
        if (eng.invulnTimer > 0) {
          eng.invulnTimer = Math.max(0, eng.invulnTimer - delta);
        }
        if (eng.boostTimer > 0) {
          eng.boostTimer = Math.max(0, eng.boostTimer - delta);
        }
        if (eng.boostCooldown > 0) {
          eng.boostCooldown = Math.max(0, eng.boostCooldown - delta);
        }

        if (eng.timeRemaining <= 0) {
          finishRound(false, 'timeout');
        }

        const isFlight = cfg.genre === 'flight' && eng.airplane !== null;

        if (isFlight && eng.airplane) {
          // Airplane 3D Flight Physics & Banked Chase Camera
          const lookTurnSpeed = 1.95;
          let bankInput = 0;

          if (held.has('arrow_left') || held.has('key_a')) {
            eng.targetYaw += lookTurnSpeed * delta;
            bankInput += 1;
          }
          if (held.has('arrow_right') || held.has('key_d')) {
            eng.targetYaw -= lookTurnSpeed * delta;
            bankInput -= 1;
          }
          if (held.has('arrow_up')) {
            eng.targetPitch = THREE.MathUtils.clamp(eng.targetPitch + 1.15 * delta, -0.82, 0.82);
          }
          if (held.has('arrow_down')) {
            eng.targetPitch = THREE.MathUtils.clamp(eng.targetPitch - 1.15 * delta, -0.82, 0.82);
          }
          if (held.has('space')) {
            eng.targetPitch = THREE.MathUtils.clamp(eng.targetPitch + 1.05 * delta, -0.82, 0.82);
          }

          const prevYaw = eng.yaw;
          eng.yaw = THREE.MathUtils.damp(eng.yaw, eng.targetYaw, 8.5, delta);
          eng.pitch = THREE.MathUtils.damp(eng.pitch, eng.targetPitch, 8.5, delta);
          const yawRate = (eng.yaw - prevYaw) / Math.max(delta, 0.001);

          const baseCruise = cfg.physics === 'arcade' ? 24 : 19;
          let targetAirspeed = baseCruise;
          if (held.has('key_w')) targetAirspeed = baseCruise + 7.5;
          if (held.has('key_s')) targetAirspeed = Math.max(11, baseCruise - 8);
          if (held.has('shift')) targetAirspeed = baseCruise * 1.55;

          eng.airspeed = THREE.MathUtils.damp(eng.airspeed, targetAirspeed, 4.5, delta);

          _flightDir
            .set(
              -Math.sin(eng.yaw) * Math.cos(eng.pitch),
              Math.sin(eng.pitch),
              -Math.cos(eng.yaw) * Math.cos(eng.pitch),
            )
            .normalize();

          eng.playerPos.addScaledVector(_flightDir, eng.airspeed * delta);

          // Soft aerial perimeter keep-in & terrain collision deflection
          const maxR = (eng.built?.maxRadius ?? 100) - 4;
          const dist = Math.hypot(eng.playerPos.x, eng.playerPos.z);
          if (dist > maxR) {
            const s = maxR / dist;
            eng.playerPos.x *= s;
            eng.playerPos.z *= s;
            eng.targetYaw += 1.4 * delta;
          }

          const groundY = Math.max(
            eng.built ? eng.built.heightAt(eng.playerPos.x, eng.playerPos.z) : 0,
            spec.waterEnabled ? spec.waterLevel : -10,
          );
          const minSafeY = groundY + 2.6;
          const maxCeilY = groundY + 58;
          if (eng.playerPos.y < minSafeY) {
            eng.playerPos.y = minSafeY;
            if (eng.targetPitch < 0.14) eng.targetPitch = 0.14;
          } else if (eng.playerPos.y > maxCeilY) {
            eng.playerPos.y = maxCeilY;
            if (eng.targetPitch > -0.08) eng.targetPitch = -0.08;
          }

          const targetBank = THREE.MathUtils.clamp(
            yawRate * 0.42 + bankInput * 0.32,
            -0.78,
            0.78,
          );
          eng.roll = THREE.MathUtils.damp(eng.roll, targetBank, 8, delta);

          eng.airplane.group.position.copy(eng.playerPos);
          eng.airplane.group.rotation.set(eng.pitch, eng.yaw, eng.roll, 'YXZ');
          eng.airplane.leftAileron.rotation.x = -eng.roll * 0.5;
          eng.airplane.rightAileron.rotation.x = eng.roll * 0.5;

          const targetFov = held.has('shift') ? 82 : 71;
          if (Math.abs(eng.camera.fov - targetFov) > 0.02) {
            eng.camera.fov = THREE.MathUtils.damp(eng.camera.fov, targetFov, 6, delta);
            eng.camera.updateProjectionMatrix();
          }

          // Smooth third-person chase camera trailing behind & slightly above aircraft
          _chaseCamPos
            .copy(eng.playerPos)
            .addScaledVector(_flightDir, -8.2);
          _chaseCamPos.y = Math.max(groundY + 1.6, _chaseCamPos.y + 2.45);

          eng.camera.position.x = THREE.MathUtils.damp(eng.camera.position.x, _chaseCamPos.x, 9, delta);
          eng.camera.position.y = THREE.MathUtils.damp(eng.camera.position.y, _chaseCamPos.y, 9, delta);
          eng.camera.position.z = THREE.MathUtils.damp(eng.camera.position.z, _chaseCamPos.z, 9, delta);

          _chaseLookAt.copy(eng.playerPos).addScaledVector(_flightDir, 15);
          eng.camera.lookAt(_chaseLookAt);

          soundRef.current?.updateMovement(eng.airspeed * 0.65, false, delta);

          // Aerial sky-ring collision detection
          if (eng.gameEntities && phaseRef.current === 'playing') {
            const activeRing = eng.gameEntities.targets[eng.nextGateIndex];
            if (activeRing && !activeRing.collected) {
              const dSq = eng.playerPos.distanceToSquared(activeRing.position);
              if (dSq < 6.4 * 6.4) {
                activeRing.collected = true;
                const mat = activeRing.ringMesh.material as THREE.MeshStandardMaterial;
                mat.color.setHex(0x34d399);
                mat.emissive.setHex(0x34d399);
                mat.emissiveIntensity = 0.85;

                eng.collectedCount += 1;
                eng.combo += 1;
                eng.score += 180 + (held.has('shift') ? 45 : 0);
                soundRef.current?.triggerCollectChime(eng.combo);
                setScore(eng.score);
                setCollectedCount(eng.collectedCount);

                eng.nextGateIndex += 1;
                const nextRing = eng.gameEntities.targets[eng.nextGateIndex];
                if (nextRing) {
                  const nextMat = nextRing.ringMesh.material as THREE.MeshStandardMaterial;
                  nextMat.color.setHex(0x38bdf8);
                  nextMat.emissive.setHex(0x38bdf8);
                  nextMat.emissiveIntensity = 2.2;
                } else {
                  finishRound(true, 'cleared');
                }
              }
            }
          }
        } else {
          const lookSpeed = 1.85;
          let turnInput = 0;
          if (held.has('arrow_left')) {
            eng.targetYaw += lookSpeed * delta;
            turnInput += 1;
          }
          if (held.has('arrow_right')) {
            eng.targetYaw -= lookSpeed * delta;
            turnInput -= 1;
          }
          if (held.has('arrow_up')) {
            eng.targetPitch = THREE.MathUtils.clamp(eng.targetPitch + 1.2 * delta, -1.2, 1.2);
          }
          if (held.has('arrow_down')) {
            eng.targetPitch = THREE.MathUtils.clamp(eng.targetPitch - 1.2 * delta, -1.2, 1.2);
          }

          const prevYaw = eng.yaw;
          eng.yaw = THREE.MathUtils.damp(eng.yaw, eng.targetYaw, 14, delta);
          eng.pitch = THREE.MathUtils.damp(eng.pitch, eng.targetPitch, 14, delta);
          const yawRate = (eng.yaw - prevYaw) / Math.max(delta, 0.001);

          _forward.set(-Math.sin(eng.yaw), 0, -Math.cos(eng.yaw));
          _right.set(Math.cos(eng.yaw), 0, -Math.sin(eng.yaw));
          _moveDir.set(0, 0, 0);

          if (held.has('key_w')) _moveDir.add(_forward);
          if (held.has('key_s')) _moveDir.sub(_forward);
          if (held.has('key_d')) _moveDir.add(_right);
          if (held.has('key_a')) _moveDir.sub(_right);

          const hasMove = _moveDir.lengthSq() > 0;
          if (hasMove) _moveDir.normalize();

          // Check racing circuit surface & boost pads
          const surface = eng.raceTrack
            ? eng.raceTrack.sampleSurface(eng.playerPos.x, eng.playerPos.z)
            : null;

          if (eng.raceTrack && eng.boostCooldown <= 0) {
            for (const pad of eng.raceTrack.boostPads) {
              const dSq =
                (eng.playerPos.x - pad.pos.x) * (eng.playerPos.x - pad.pos.x) +
                (eng.playerPos.z - pad.pos.z) * (eng.playerPos.z - pad.pos.z);
              if (dSq < pad.radius * pad.radius) {
                eng.boostTimer = 2.2;
                eng.boostCooldown = 1.6;
                soundRef.current?.triggerBoostWhoosh();
                break;
              }
            }
          }

          let baseSpeed = cfg.physics === 'arcade' ? 13 : 10.2;
          let sprintBoost = cfg.physics === 'arcade' ? 19.5 : 17;
          if (eng.raceTrack) {
            baseSpeed = cfg.physics === 'arcade' ? 17.5 : 14.5;
            sprintBoost = cfg.physics === 'arcade' ? 27 : 22;
          }

          let maxSpeed = held.has('shift') ? sprintBoost : baseSpeed;
          if (eng.boostTimer > 0) {
            maxSpeed *= 1.42;
          }
          if (surface && !surface.onAsphalt) {
            maxSpeed *= surface.onShoulder ? 0.82 : 0.6;
          }

          const accelLambda = eng.raceTrack ? 7.5 : 10;
          eng.velXZ.x = THREE.MathUtils.damp(eng.velXZ.x, _moveDir.x * maxSpeed, accelLambda, delta);
          eng.velXZ.y = THREE.MathUtils.damp(eng.velXZ.y, _moveDir.z * maxSpeed, accelLambda, delta);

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
          const trackSurfaceY = surface && surface.onAsphalt ? Math.max(groundY, surface.trackY) : groundY;
          const floorEyeY =
            Math.max(trackSurfaceY, spec.waterEnabled ? spec.waterLevel - 0.15 : -99) + 1.78;

          const jumpImpulse = cfg.physics === 'low_g' ? 9.8 : cfg.physics === 'arcade' ? 8.6 : 7.6;
          const gravity = cfg.physics === 'low_g' ? 10.5 : 19.0;

          if (held.has('space') && eng.grounded) {
            eng.velY = jumpImpulse;
            eng.grounded = false;
          }

          if (!eng.grounded) {
            eng.velY -= gravity * delta;
            eng.playerPos.y += eng.velY * delta;
            if (eng.playerPos.y <= floorEyeY) {
              eng.playerPos.y = floorEyeY;
              eng.velY = 0;
              eng.grounded = true;
            }
          } else {
            eng.playerPos.y = THREE.MathUtils.damp(eng.playerPos.y, floorEyeY, 14, delta);
          }

          const speedMag = Math.hypot(eng.velXZ.x, eng.velXZ.y);
          let bobOffset = 0;
          if (eng.grounded && speedMag > 0.6) {
            const bobAmp = eng.raceTrack
              ? surface && !surface.onAsphalt
                ? 0.07
                : 0.032
              : 0.06;
            eng.bobPhase += delta * (held.has('shift') || eng.boostTimer > 0 ? 12.5 : 8.5);
            bobOffset = Math.sin(eng.bobPhase) * Math.min(speedMag / 14, 1) * bobAmp;
          }

          // Dynamic FOV widening with speed/sprint/boost
          const isFast = (held.has('shift') && hasMove) || eng.boostTimer > 0;
          const targetFov = eng.boostTimer > 0 ? 84 : isFast ? 78 : 70;
          if (Math.abs(eng.camera.fov - targetFov) > 0.02) {
            eng.camera.fov = THREE.MathUtils.damp(eng.camera.fov, targetFov, 7, delta);
            eng.camera.updateProjectionMatrix();
          }

          // Subtle racing banking roll on turns and track camber
          const strafeLean = (held.has('key_a') ? 0.018 : 0) - (held.has('key_d') ? 0.018 : 0);
          const turnLean = THREE.MathUtils.clamp((yawRate + turnInput * 0.6) * 0.015, -0.055, 0.055);
          const camberRoll = surface ? surface.bankAngle * 0.35 : 0;
          const targetRoll = eng.raceTrack ? turnLean + strafeLean - camberRoll : 0;
          eng.roll = THREE.MathUtils.damp(eng.roll, targetRoll, 10, delta);

          eng.camera.position.set(eng.playerPos.x, eng.playerPos.y + bobOffset, eng.playerPos.z);
          eng.camera.rotation.set(eng.pitch, eng.yaw, eng.roll, 'YXZ');

          soundRef.current?.updateMovement(speedMag, eng.grounded, delta);

          // Collision checks against relics / checkpoint gates & sentinels
          if (eng.gameEntities && phaseRef.current === 'playing') {
            if (cfg.genre === 'race') {
              const activeGate = eng.gameEntities.targets[eng.nextGateIndex];
              const gateTriggerDistSq = eng.raceTrack
                ? Math.pow(eng.raceTrack.roadHalfWidth + 1.4, 2)
                : 11.5;

              if (activeGate && !activeGate.collected) {
                const dSq =
                  Math.pow(eng.playerPos.x - activeGate.position.x, 2) +
                  Math.pow(eng.playerPos.z - activeGate.position.z, 2);
                if (dSq < gateTriggerDistSq) {
                  activeGate.collected = true;
                  if (activeGate.beaconMesh) {
                    activeGate.beaconMesh.visible = false;
                  }
                  const mat = activeGate.ringMesh.material as THREE.MeshStandardMaterial;
                  mat.color.setHex(0x34d399);
                  mat.emissive.setHex(0x34d399);
                  mat.emissiveIntensity = 0.8;

                  eng.collectedCount += 1;
                  eng.combo += 1;
                  eng.score += 150 + (eng.boostTimer > 0 ? 50 : 0);
                  soundRef.current?.triggerCollectChime(eng.combo);
                  setScore(eng.score);
                  setCollectedCount(eng.collectedCount);

                  eng.nextGateIndex += 1;
                  const nextGate = eng.gameEntities.targets[eng.nextGateIndex];
                  if (nextGate) {
                    const nextMat = nextGate.ringMesh.material as THREE.MeshStandardMaterial;
                    nextMat.color.setHex(0x38bdf8);
                    nextMat.emissive.setHex(0x38bdf8);
                    nextMat.emissiveIntensity = 2.2;
                    if (nextGate.beaconMesh) {
                      nextGate.beaconMesh.visible = true;
                    }
                  } else {
                    const lapTime = eng.elapsed - eng.lapStartElapsed;
                    if (eng.bestLapSec === null || lapTime < eng.bestLapSec) {
                      eng.bestLapSec = Number(lapTime.toFixed(1));
                      setBestLapSec(eng.bestLapSec);
                    }

                    if (eng.currentLap < eng.totalLaps) {
                      eng.currentLap += 1;
                      eng.nextGateIndex = 0;
                      eng.collectedCount = 0;
                      eng.lapStartElapsed = eng.elapsed;
                      setCurrentLap(eng.currentLap);
                      setCollectedCount(0);
                      soundRef.current?.triggerLapChime();

                      eng.gameEntities.targets.forEach((t, idx) => {
                        t.collected = false;
                        const tMat = t.ringMesh.material as THREE.MeshStandardMaterial;
                        const isFirst = idx === 0;
                        tMat.color.setHex(isFirst ? 0x38bdf8 : 0x64748b);
                        tMat.emissive.setHex(isFirst ? 0x38bdf8 : 0x64748b);
                        tMat.emissiveIntensity = isFirst ? 2.2 : 0.35;
                        if (t.beaconMesh) {
                          t.beaconMesh.visible = isFirst;
                        }
                      });
                    } else {
                      finishRound(true, 'cleared');
                    }
                  }
                }
              }
            } else {
            for (const target of eng.gameEntities.targets) {
              if (target.collected) continue;
              const dSq =
                Math.pow(eng.playerPos.x - target.position.x, 2) +
                Math.pow(eng.playerPos.z - target.position.z, 2);
              if (dSq < 9.0) {
                target.collected = true;
                target.group.visible = false;
                eng.collectedCount += 1;
                if (eng.elapsed - eng.lastCollectTime < 7.0) {
                  eng.combo += 1;
                } else {
                  eng.combo = 1;
                }
                eng.lastCollectTime = eng.elapsed;
                eng.score += 100 + (eng.combo - 1) * 25;
                soundRef.current?.triggerCollectChime(eng.combo);
                setScore(eng.score);
                setCollectedCount(eng.collectedCount);

                if (eng.collectedCount >= eng.gameEntities.targets.length) {
                  finishRound(true, 'cleared');
                  break;
                }
              }
            }
          }
          }
        }

        // Sentinel / aerial drone hazard hits (applies to ground, racing, and flight modes)
        if (eng.gameEntities && eng.invulnTimer <= 0 && phaseRef.current === 'playing') {
          const hitDistSq = cfg.genre === 'flight' ? 14.0 : 5.5;
          for (const h of eng.gameEntities.hazards) {
            const dSq =
              cfg.genre === 'flight'
                ? eng.playerPos.distanceToSquared(h.position)
                : Math.pow(eng.playerPos.x - h.position.x, 2) +
                  Math.pow(eng.playerPos.z - h.position.z, 2);
            if (dSq < hitDistSq) {
              eng.hearts = Math.max(0, eng.hearts - 1);
              eng.invulnTimer = 1.6;
              soundRef.current?.triggerHitThud();
              setHearts(eng.hearts);
              setHurtFlash(true);
              window.setTimeout(() => setHurtFlash(false), 260);

              if (cfg.genre === 'flight') {
                eng.airspeed = Math.max(12, eng.airspeed * 0.72);
                eng.roll += 0.35;
              } else {
                // Knockback impulse away from sentinel
                _toTarget
                  .set(eng.playerPos.x - h.position.x, 0, eng.playerPos.z - h.position.z)
                  .normalize();
                eng.velXZ.set(_toTarget.x * 16, _toTarget.z * 16);
              }

              if (eng.hearts <= 0) {
                finishRound(false, 'defeated');
              }
              break;
            }
          }
        }

        // Compute nearest objective distance, relative bearing, speed, and minimap dots
        if (totalTime - lastHudSync > 0.1) {
          lastHudSync = totalTime;
          setTimeLeft(eng.timeRemaining);
          const speedMagNow =
            cfg.genre === 'flight'
              ? eng.airspeed
              : Math.hypot(eng.velXZ.x, eng.velXZ.y);
          setSpeedKmh(Math.round(speedMagNow * (cfg.genre === 'flight' ? 6.2 : 3.8)));
          setAltitudeM(Math.round(eng.playerPos.y));

          const currentSurf = eng.raceTrack
            ? eng.raceTrack.sampleSurface(eng.playerPos.x, eng.playerPos.z)
            : null;

          if (eng.raceTrack && currentSurf) {
            setSurfaceState(
              eng.boostTimer > 0
                ? 'boost'
                : currentSurf.onAsphalt
                  ? 'track'
                  : 'offtrack',
            );
            setPlayerMapPt(
              eng.raceTrack.toMinimapCoord(eng.playerPos.x, eng.playerPos.z),
            );
            setPlayerYawDeg((-eng.yaw * 180) / Math.PI);
          }

          if (eng.gameEntities) {
            let nearest: THREE.Vector3 | null = null;
            let bestDistSq = Infinity;

            if (cfg.genre === 'race' || cfg.genre === 'flight') {
              const gate = eng.gameEntities.targets[eng.nextGateIndex];
              if (gate && !gate.collected) {
                nearest = gate.position;
                bestDistSq =
                  cfg.genre === 'flight'
                    ? eng.playerPos.distanceToSquared(gate.position)
                    : Math.pow(gate.position.x - eng.playerPos.x, 2) +
                      Math.pow(gate.position.z - eng.playerPos.z, 2);
                if (eng.raceTrack) {
                  setGateMapPt(eng.raceTrack.toMinimapCoord(gate.position.x, gate.position.z));
                }
              }
            } else {
              for (const t of eng.gameEntities.targets) {
                if (t.collected) continue;
                const dSq = Math.pow(t.position.x - eng.playerPos.x, 2) + Math.pow(t.position.z - eng.playerPos.z, 2);
                if (dSq < bestDistSq) {
                  bestDistSq = dSq;
                  nearest = t.position;
                }
              }
            }

            if (nearest) {
              const distMeters = Math.round(Math.sqrt(bestDistSq));
              const angleToObj = Math.atan2(
                nearest.x - eng.playerPos.x,
                -(nearest.z - eng.playerPos.z),
              );
              const playerBearing = -eng.yaw;
              let rel = (((angleToObj - playerBearing) * 180) / Math.PI) % 360;
              if (rel > 180) rel -= 360;
              if (rel < -180) rel += 360;
              const arrow =
                Math.abs(rel) < 25 ? 'Ahead' : rel > 0 ? 'Right' : 'Left';
              setTargetHint(`${distMeters}m ${arrow}`);

              if (cfg.genre === 'race') {
                let navTarget = nearest;
                let wrongWay = false;
                let upcomingText = 'Head toward sky beacon';

                if (eng.raceTrack && currentSurf) {
                  _forward.set(-Math.sin(eng.yaw), 0, -Math.cos(eng.yaw));
                  const aligned =
                    _forward.x * currentSurf.tangent.x +
                    _forward.z * currentSurf.tangent.z;
                  wrongWay = currentSurf.distToCenter < 22 && aligned < -0.35;

                  const samples = eng.raceTrack.samples;
                  const sLen = samples.length;
                  // Guide along the road ~16 samples ahead when far from gate & near track
                  if (distMeters > 26 && currentSurf.distToCenter < 20) {
                    navTarget = samples[(currentSurf.sampleIndex + 16) % sLen].pos;
                  }

                  // Look 10..32 samples ahead along the spline to announce upcoming turns
                  let curvSum = 0;
                  let peakSigned = 0;
                  for (let step = 10; step <= 32; step += 2) {
                    const c = samples[(currentSurf.sampleIndex + step) % sLen].curvature;
                    curvSum += c;
                    if (Math.abs(c) > Math.abs(peakSigned)) {
                      peakSigned = c;
                    }
                  }

                  if (
                    eng.nextGateIndex === eng.gameEntities.targets.length - 1 &&
                    distMeters < 60
                  ) {
                    upcomingText =
                      eng.currentLap < eng.totalLaps
                        ? 'Lap Finish ahead'
                        : 'Final Finish ahead';
                  } else if (Math.abs(peakSigned) > 0.1) {
                    upcomingText =
                      peakSigned > 0 ? 'Hairpin Right ahead' : 'Hairpin Left ahead';
                  } else if (Math.abs(peakSigned) > 0.052) {
                    upcomingText =
                      peakSigned > 0 ? 'Sharp Right ahead' : 'Sharp Left ahead';
                  } else if (Math.abs(curvSum) > 0.16) {
                    upcomingText = curvSum > 0 ? 'Curve Right ahead' : 'Curve Left ahead';
                  } else {
                    upcomingText = 'Fast Straight';
                  }
                }

                const angleToNav = Math.atan2(
                  navTarget.x - eng.playerPos.x,
                  -(navTarget.z - eng.playerPos.z),
                );
                let navRel = (((angleToNav - playerBearing) * 180) / Math.PI) % 360;
                if (navRel > 180) navRel -= 360;
                if (navRel < -180) navRel += 360;

                const absRel = Math.abs(navRel);
                const turnLabel = wrongWay
                  ? 'Turn Around'
                  : absRel < 14
                    ? 'Straight'
                    : absRel < 42
                      ? navRel > 0
                        ? 'Bear Right'
                        : 'Bear Left'
                      : absRel < 105
                        ? navRel > 0
                          ? 'Turn Right'
                          : 'Turn Left'
                        : absRel < 145
                          ? navRel > 0
                            ? 'Sharp Right'
                            : 'Sharp Left'
                          : 'U-Turn';

                setRaceNav({
                  turnLabel,
                  upcomingText,
                  arrowDeg: Math.round(navRel),
                  distMeters,
                  wrongWay,
                  gateNum: eng.nextGateIndex + 1,
                });
              }
            } else {
              setTargetHint('--');
            }
          }
        }
      } else {
        // Gentle idle orbit overview when in ready / won / lost states
        if (cfg.genre === 'flight' && eng.airplane) {
          const ap = eng.airplane.group.position;
          const orbitAngle = totalTime * 0.24;
          const r = 11.5;
          const camX = ap.x + Math.sin(orbitAngle) * r;
          const camZ = ap.z + Math.cos(orbitAngle) * r;
          const groundY = eng.built ? eng.built.heightAt(camX, camZ) : 0;
          eng.camera.position.set(camX, Math.max(groundY + 3, ap.y + 3.4), camZ);
          eng.camera.lookAt(ap.x, ap.y + 0.4, ap.z);
        } else {
          const orbitAngle = totalTime * 0.14;
          const r = 18;
          const camX = Math.sin(orbitAngle) * r;
          const camZ = Math.cos(orbitAngle) * r;
          const groundY = eng.built ? eng.built.heightAt(camX, camZ) : 0;
          eng.camera.position.set(camX, Math.max(groundY + 7.5, 8.5), camZ);
          eng.camera.lookAt(0, (eng.built ? eng.built.heightAt(0, 0) : 0) + 2, 0);
        }
      }

      _targetSunDir.copy(computeSunDirection(spec.sunElevationDeg, spec.sunAzimuthDeg));
      if (!eng.isSoftwareGl) {
        eng.keyLight.position.set(
          eng.camera.position.x + _targetSunDir.x * 65,
          eng.camera.position.y + _targetSunDir.y * 65,
          eng.camera.position.z + _targetSunDir.z * 65,
        );
        eng.keyLight.target.position.copy(eng.camera.position);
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

      if (engineRef.current?.gameEntities) {
        disposeObject3D(engineRef.current.gameEntities.gameGroup);
      }
      if (engineRef.current?.airplane) {
        disposeObject3D(engineRef.current.airplane.group);
      }
      if (engineRef.current?.raceTrack) {
        disposeObject3D(engineRef.current.raceTrack.trackGroup);
      }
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
    rebuildArena();
  }, [buildVersion, rebuildArena]);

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
      if (!mapped) return;
      e.preventDefault();
      if (!heldKeysRef.current.has(mapped)) {
        heldKeysRef.current.add(mapped);
        setActiveKeys(new Set(heldKeysRef.current));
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
  }, []);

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

  const handleFullscreen = () => {
    const el = containerRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else {
      void el.requestFullscreen?.();
    }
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
        className={`flex h-9 w-9 items-center justify-center rounded-md border text-xs font-mono font-semibold transition-transform duration-100 select-none touch-none ${
          active
            ? 'border-amber-400 bg-amber-500 text-slate-950 scale-95'
            : 'border-white/15 bg-[#090B0E] text-slate-200 hover:border-white/30 hover:text-white'
        }`}
      >
        {label}
      </button>
    );
  };

  const objectiveLabel =
    gameConfig.genre === 'flight'
      ? 'Rings'
      : gameConfig.genre === 'race'
        ? 'Gates'
        : 'Relics';

  return (
    <div
      ref={containerRef}
      className="relative aspect-video w-full overflow-hidden rounded-xl border border-white/10 bg-[#0D1117]"
    >
      <div ref={mountRef} className="absolute inset-0 cursor-grab active:cursor-grabbing" />

      {/* Damage Flash Vignette */}
      {hurtFlash && (
        <div className="pointer-events-none absolute inset-0 z-20 border-4 border-red-500/80 bg-red-500/20" />
      )}

      {contextLost && (
        <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-[#090B0E]/90 p-6 text-center">
          <Compass className="h-10 w-10 text-amber-400" />
          <p className="mt-3 font-display text-lg font-semibold text-white">
            WebGL Context Interrupted
          </p>
        </div>
      )}

      {/* Top Game HUD */}
      <div className="pointer-events-none absolute top-3 left-3 z-10 flex flex-col items-start gap-2">
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-white/15 bg-[#090B0E]/90 px-3.5 py-1.5">
          <span className="text-xs font-semibold text-white truncate max-w-[160px]">
            {gameConfig.title}
          </span>
          <span className="text-slate-500" aria-hidden="true">
            ·
          </span>
          <span className="font-mono text-xs tabular-nums text-amber-400">
            {formatClock(timeLeft)}
          </span>
          {gameConfig.genre === 'race' && (
            <>
              <span className="text-slate-500" aria-hidden="true">
                ·
              </span>
              <span className="font-mono text-xs tabular-nums text-slate-200">
                Lap {currentLap}/{Math.max(1, gameConfig.raceLaps ?? 2)}
              </span>
            </>
          )}
          <span className="text-slate-500" aria-hidden="true">
            ·
          </span>
          <span className="font-mono text-xs tabular-nums text-slate-200">
            {objectiveLabel} {collectedCount}/{gameConfig.targetCount}
          </span>
          {gameConfig.genre === 'race' && phase === 'playing' && (
            <>
              <span className="text-slate-500 hidden sm:inline" aria-hidden="true">
                ·
              </span>
              <span className="font-mono text-xs tabular-nums text-white hidden sm:inline">
                {speedKmh} km/h
              </span>
              <span className="text-slate-500 hidden md:inline" aria-hidden="true">
                ·
              </span>
              <span
                className={`font-mono text-xs hidden md:inline ${
                  surfaceState === 'boost'
                    ? 'text-sky-400 font-semibold'
                    : surfaceState === 'offtrack'
                      ? 'text-amber-300'
                      : 'text-emerald-400'
                }`}
              >
                {surfaceState === 'boost'
                  ? 'Boost'
                  : surfaceState === 'offtrack'
                    ? 'Off-Track'
                    : 'Asphalt'}
              </span>
            </>
          )}
          {gameConfig.genre === 'flight' && phase === 'playing' && (
            <>
              <span className="text-slate-500 hidden sm:inline" aria-hidden="true">
                ·
              </span>
              <span className="font-mono text-xs tabular-nums text-white hidden sm:inline">
                {speedKmh} kts
              </span>
              <span className="text-slate-500 hidden md:inline" aria-hidden="true">
                ·
              </span>
              <span className="font-mono text-xs tabular-nums text-emerald-400 hidden md:inline">
                ALT {altitudeM}m
              </span>
            </>
          )}
          {gameConfig.genre !== 'race' && (
            <>
              <span className="text-slate-500 hidden sm:inline" aria-hidden="true">
                ·
              </span>
              <span className="font-mono text-xs tabular-nums text-slate-200 hidden sm:inline">
                Score {score}
              </span>
            </>
          )}
          {phase === 'playing' && (
            <>
              <span className="text-slate-500 hidden md:inline" aria-hidden="true">
                ·
              </span>
              <span className="font-mono text-xs tabular-nums text-sky-400 hidden md:inline">
                Next {targetHint}
              </span>
            </>
          )}
          {gameConfig.hazardCount > 0 && (
            <div className="flex items-center gap-1 pl-1">
              {[0, 1, 2].map((idx) => (
                <Heart
                  key={idx}
                  className={`h-3.5 w-3.5 ${
                    idx < hearts ? 'fill-red-500 text-red-500' : 'text-slate-600'
                  }`}
                />
              ))}
            </div>
          )}
        </div>

        {/* Race GPS Turn-by-Turn Directions & Directional Circuit Minimap */}
        {gameConfig.genre === 'race' && phase === 'playing' && (
          <div className="flex flex-col items-start gap-2">
            <div className="flex items-start gap-2">
              {minimapPath && (
                <div className="rounded-lg border border-white/15 bg-[#090B0E]/90 p-2">
                  <svg
                    viewBox="0 0 100 100"
                    className="h-24 w-24"
                    aria-label="Circuit minimap"
                  >
                    <polygon
                      points={minimapPath}
                      fill="none"
                      stroke="#334155"
                      strokeWidth="5.5"
                      strokeLinejoin="round"
                    />
                    <polygon
                      points={minimapPath}
                      fill="none"
                      stroke="#94a3b8"
                      strokeWidth="2.2"
                      strokeLinejoin="round"
                    />
                    {playerMapPt && gateMapPt && (
                      <line
                        x1={playerMapPt.x}
                        y1={playerMapPt.y}
                        x2={gateMapPt.x}
                        y2={gateMapPt.y}
                        stroke="#38bdf8"
                        strokeWidth="1.4"
                        strokeDasharray="2.5 2.5"
                        opacity="0.7"
                      />
                    )}
                    {gateMapPt && (
                      <circle
                        cx={gateMapPt.x}
                        cy={gateMapPt.y}
                        r="4.2"
                        fill="#38bdf8"
                        stroke="#090b0e"
                        strokeWidth="1.2"
                      />
                    )}
                    {playerMapPt && (
                      <g
                        transform={`translate(${playerMapPt.x.toFixed(1)}, ${playerMapPt.y.toFixed(1)}) rotate(${playerYawDeg.toFixed(1)})`}
                      >
                        <polygon
                          points="0,-6.5 4.8,5.2 0,2.4 -4.8,5.2"
                          fill="#f59e0b"
                          stroke="#090b0e"
                          strokeWidth="1.2"
                        />
                      </g>
                    )}
                  </svg>
                </div>
              )}

              <div
                className={`flex items-center gap-3 rounded-lg border px-3 py-2 ${
                  raceNav.wrongWay
                    ? 'border-red-500/80 bg-red-950/90'
                    : 'border-white/15 bg-[#090B0E]/90'
                }`}
              >
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-white/10 bg-[#141922]">
                  <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
                    <g transform={`rotate(${raceNav.arrowDeg} 12 12)`}>
                      <polygon
                        points="12,3 20,20 12,16 4,20"
                        fill={raceNav.wrongWay ? '#f87171' : '#38bdf8'}
                      />
                    </g>
                  </svg>
                </div>
                <div className="flex flex-col">
                  <div className="flex items-baseline gap-2">
                    <span
                      className={`font-display text-sm font-semibold ${
                        raceNav.wrongWay ? 'text-red-300' : 'text-white'
                      }`}
                    >
                      {raceNav.turnLabel}
                    </span>
                    <span className="font-mono text-xs tabular-nums text-sky-400">
                      {raceNav.distMeters}m
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-300">
                    Gate {raceNav.gateNum}/{gameConfig.targetCount} · {raceNav.upcomingText}
                  </span>
                </div>
              </div>
            </div>

            {raceNav.wrongWay && (
              <div className="rounded-md border border-red-500/80 bg-red-950/95 px-3 py-1 font-display text-xs font-semibold text-red-200">
                Wrong Way — Turn Around
              </div>
            )}
          </div>
        )}
      </div>

      {/* Top-Right Actions */}
      <div className="absolute top-3 right-3 z-10 flex items-center gap-2">
        <button
          type="button"
          onClick={startGame}
          title="Restart round"
          aria-label="Restart round"
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-[#090B0E]/90 text-slate-200 transition-colors hover:border-white/30 hover:text-white"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onOpenControls}
          className="rounded-lg border border-white/15 bg-[#090B0E]/90 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-white/30 hover:text-white whitespace-nowrap shrink-0"
        >
          Controls
        </button>
        <button
          type="button"
          onClick={() => setIsMuted((m) => !m)}
          aria-label={isMuted ? 'Enable audio' : 'Mute audio'}
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-[#090B0E]/90 text-slate-200 transition-colors hover:border-white/30 hover:text-white"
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
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-[#090B0E]/90 text-slate-200 transition-colors hover:border-white/30 hover:text-white"
        >
          <Maximize2 className="h-4 w-4" />
        </button>
      </div>

      {/* Ready Overlay */}
      {phase === 'ready' && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/55 p-6">
          <div className="max-w-md rounded-xl border border-white/15 bg-[#11151B]/95 p-6 text-center">
            <h2 className="font-display text-2xl font-semibold text-white">
              {gameConfig.title}
            </h2>
            <p className="mt-2 text-sm text-slate-300 leading-relaxed">
              {gameConfig.genre === 'flight'
                ? `Pilot your aircraft through all ${gameConfig.targetCount} glowing sky rings before ${gameConfig.timeLimitSec}s expires.${gameConfig.hazardCount > 0 ? ` Watch for ${gameConfig.hazardCount} aerial drones.` : ''}`
                : gameConfig.genre === 'race'
                  ? `Race ${Math.max(1, gameConfig.raceLaps ?? 2)} lap${(gameConfig.raceLaps ?? 2) > 1 ? 's' : ''} through ${gameConfig.targetCount} circuit gates before ${gameConfig.timeLimitSec}s expires. Stay on the asphalt and hit boost pads for peak speed.`
                  : gameConfig.genre === 'survival'
                    ? `Collect all ${gameConfig.targetCount} energy relics while evading ${gameConfig.hazardCount} patrolling sentinels.`
                    : `Gather all ${gameConfig.targetCount} glowing relics across the terrain within ${gameConfig.timeLimitSec}s.`}
            </p>
            <div className="mt-5 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={startGame}
                className="flex items-center gap-2 rounded-lg bg-amber-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-amber-400 whitespace-nowrap"
              >
                <Play className="h-4 w-4 fill-current" />
                {gameConfig.genre === 'flight'
                  ? 'Take Off'
                  : gameConfig.genre === 'race'
                    ? 'Start Race'
                    : 'Start Game'}
              </button>
            </div>
            <p className="mt-3 text-xs text-slate-400">
              {pointerLocked
                ? 'Mouse locked · Esc to release'
                : gameConfig.genre === 'flight'
                  ? 'A/D bank & turn · W/S throttle · Arrows/Mouse pitch & steer · Shift afterburner'
                  : 'WASD to drive/move · Shift turbo · Space jump · Dbl-click to lock look'}
            </p>
          </div>
        </div>
      )}

      {/* Win / Loss Summary Overlay */}
      {(phase === 'won' || phase === 'lost') && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/65 p-6">
          <div className="w-full max-w-md rounded-xl border border-white/15 bg-[#11151B] p-6 text-center">
            <Trophy
              className={`mx-auto h-9 w-9 ${
                phase === 'won' ? 'text-amber-400' : 'text-slate-500'
              }`}
            />
            <h2 className="mt-3 font-display text-2xl font-semibold text-white">
              {phase === 'won'
                ? 'Course Cleared'
                : endReason === 'defeated'
                  ? 'Out of Hearts'
                  : 'Time Expired'}
            </h2>
            <p className="mt-1.5 text-sm text-slate-300">
              {gameConfig.genre === 'race'
                ? `Lap ${currentLap}/${Math.max(1, gameConfig.raceLaps ?? 2)} · Time: ${elapsedSec}s${bestLapSec !== null ? ` · Best Lap: ${bestLapSec}s` : ''}`
                : `${objectiveLabel}: ${collectedCount}/${gameConfig.targetCount} · Time: ${elapsedSec}s`}
            </p>
            <p className="mt-3 font-mono text-2xl font-bold tabular-nums text-amber-400">
              {score} pts
            </p>
            <div className="mt-5 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={startGame}
                className="rounded-lg bg-amber-500 px-5 py-2 text-sm font-semibold text-slate-950 transition-colors hover:bg-amber-400 whitespace-nowrap"
              >
                Play Again
              </button>
              <button
                type="button"
                onClick={rebuildArena}
                className="rounded-lg border border-white/15 px-4 py-2 text-sm font-medium text-slate-200 transition-colors hover:bg-white/5 whitespace-nowrap"
              >
                Reset
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Collapsible Bottom Control Dock during Play */}
      {phase === 'playing' && (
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

          <div className="pointer-events-auto flex items-center gap-4 rounded-xl border border-white/15 bg-[#090B0E]/90 px-4 py-2">
            <div className="flex flex-col items-center gap-1">
              {renderPadKey('key_w', 'W', 'Move forward')}
              <div className="flex items-center gap-1">
                {renderPadKey('key_a', 'A', 'Strafe left')}
                {renderPadKey('key_s', 'S', 'Move backward')}
                {renderPadKey('key_d', 'D', 'Strafe right')}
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

            <div className="hidden sm:flex flex-col gap-1.5 pl-2">
              {renderPadKey(
                'space',
                gameConfig.genre === 'flight' ? 'UP' : 'JMP',
                gameConfig.genre === 'flight' ? 'Climb (Space)' : 'Jump (Space)',
              )}
              {renderPadKey(
                'shift',
                gameConfig.genre === 'flight' ? 'BST' : 'RUN',
                gameConfig.genre === 'flight' ? 'Afterburner (Shift)' : 'Sprint (Shift)',
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
