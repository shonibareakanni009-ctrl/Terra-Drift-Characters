import * as THREE from 'three';
import type {
  BrowserCharacterRig,
  CharacterAction,
  CharacterOptions,
} from './browserCharacter';
import {
  computeBiomechStride,
  createArticulatedHand,
  createCapsuleGeometry,
  setTextureSRGB,
  supportsModernSheen,
  updateArticulatedHand,
} from './characterKinematics';

export type JobArchetype =
  | 'dock-worker'
  | 'captain'
  | 'chef'
  | 'medic'
  | 'police'
  | 'firefighter'
  | 'mechanic'
  | 'courier'
  | 'barista'
  | 'scientist';

export interface JobCharacterConfig {
  archetype: JobArchetype;
  defaultBodyColor: string;
  defaultAccentColor: string;
  defaultVisorColor: string; // eye iris color
  defaultSkinColor: string;
  hairColor: string;
  pantsColor: string;
  shoeColor: string;
  hairStyle: 'short' | 'bob' | 'bun' | 'crop' | 'fade';
  shoulderWidth: number;
  waistScale: number;
  heightScale: number;
  hasFacialHair?: boolean;
  hasApron?: boolean;
  hasVest?: boolean;
  hasCoat?: boolean;
  hasReflectiveBands?: boolean;
  hasCrossBadge?: boolean;
  hasBadge?: boolean;
  hasEpaulets?: boolean;
  hasNeckerchief?: boolean;
  hat:
    | 'hard-hat'
    | 'captain-cap'
    | 'chef-toque'
    | 'police-cap'
    | 'fire-helmet'
    | 'mechanic-cap'
    | 'courier-cap'
    | 'beanie'
    | 'none';
  prop: 'wrench' | 'spatula' | 'clipboard' | 'radio' | 'cup' | 'none';
  hasDeliveryBox?: boolean;
  hasMedBag?: boolean;
  hasGlasses?: boolean;
  hasHeadphones?: boolean;
}

export const JOB_CONFIGS: Record<JobArchetype, JobCharacterConfig> = {
  'dock-worker': {
    archetype: 'dock-worker',
    defaultBodyColor: '#f59e0b', // hi-vis vest
    defaultAccentColor: '#1e293b', // dark tee/pants
    defaultVisorColor: '#524336',
    defaultSkinColor: '#b97b52',
    hairColor: '#251a14',
    pantsColor: '#1f2937',
    shoeColor: '#3f2e21',
    hairStyle: 'crop',
    shoulderWidth: 1.12,
    waistScale: 1.06,
    heightScale: 1.02,
    hasFacialHair: true,
    hasVest: true,
    hasReflectiveBands: true,
    hat: 'hard-hat',
    prop: 'radio',
  },
  captain: {
    archetype: 'captain',
    defaultBodyColor: '#16243d', // navy coat
    defaultAccentColor: '#eab308', // gold braid
    defaultVisorColor: '#3b6a7c',
    defaultSkinColor: '#dfb190',
    hairColor: '#4c4642',
    pantsColor: '#141e30',
    shoeColor: '#18181b',
    hairStyle: 'short',
    shoulderWidth: 1.08,
    waistScale: 1.02,
    heightScale: 1.04,
    hasFacialHair: true,
    hasCoat: true,
    hasEpaulets: true,
    hasBadge: true,
    hat: 'captain-cap',
    prop: 'none',
  },
  chef: {
    archetype: 'chef',
    defaultBodyColor: '#f4f1ea', // crisp chef whites
    defaultAccentColor: '#dc2626', // neckerchief & trim
    defaultVisorColor: '#4b3b2c',
    defaultSkinColor: '#e5b895',
    hairColor: '#2c1e16',
    pantsColor: '#262930',
    shoeColor: '#1e1e22',
    hairStyle: 'bun',
    shoulderWidth: 0.96,
    waistScale: 1.04,
    heightScale: 0.98,
    hasApron: true,
    hasNeckerchief: true,
    hat: 'chef-toque',
    prop: 'spatula',
  },
  medic: {
    archetype: 'medic',
    defaultBodyColor: '#0f766e', // responder teal
    defaultAccentColor: '#ef4444', // emergency red cross
    defaultVisorColor: '#2f6d7d',
    defaultSkinColor: '#9c623d',
    hairColor: '#1a1412',
    pantsColor: '#1e293b',
    shoeColor: '#22262f',
    hairStyle: 'bun',
    shoulderWidth: 0.95,
    waistScale: 0.95,
    heightScale: 0.99,
    hasCrossBadge: true,
    hasReflectiveBands: true,
    hasMedBag: true,
    hat: 'none',
    prop: 'clipboard',
  },
  police: {
    archetype: 'police',
    defaultBodyColor: '#1e3a5f', // patrol navy
    defaultAccentColor: '#cbd5e1', // silver badge
    defaultVisorColor: '#3f5f73',
    defaultSkinColor: '#c98e64',
    hairColor: '#1f1814',
    pantsColor: '#132238',
    shoeColor: '#14171c',
    hairStyle: 'fade',
    shoulderWidth: 1.06,
    waistScale: 1.0,
    heightScale: 1.03,
    hasBadge: true,
    hasEpaulets: true,
    hat: 'police-cap',
    prop: 'radio',
  },
  firefighter: {
    archetype: 'firefighter',
    defaultBodyColor: '#3f3a34', // turnout coat
    defaultAccentColor: '#e11d48', // red helmet/trim
    defaultVisorColor: '#4c3a2b',
    defaultSkinColor: '#75472b',
    hairColor: '#181311',
    pantsColor: '#2d2a26',
    shoeColor: '#1c1917',
    hairStyle: 'crop',
    shoulderWidth: 1.15,
    waistScale: 1.08,
    heightScale: 1.05,
    hasCoat: true,
    hasReflectiveBands: true,
    hat: 'fire-helmet',
    prop: 'none',
  },
  mechanic: {
    archetype: 'mechanic',
    defaultBodyColor: '#334e68', // coveralls blue
    defaultAccentColor: '#f97316', // accent/goggles
    defaultVisorColor: '#5c4b37',
    defaultSkinColor: '#d7a17b',
    hairColor: '#3d281a',
    pantsColor: '#293e54',
    shoeColor: '#2c221b',
    hairStyle: 'short',
    shoulderWidth: 1.05,
    waistScale: 1.0,
    heightScale: 1.0,
    hasFacialHair: true,
    hasApron: true,
    hat: 'mechanic-cap',
    prop: 'wrench',
  },
  courier: {
    archetype: 'courier',
    defaultBodyColor: '#2563eb', // sporty windbreaker
    defaultAccentColor: '#22d3ee', // trim
    defaultVisorColor: '#43697a',
    defaultSkinColor: '#e7ba98',
    hairColor: '#2b1e17',
    pantsColor: '#1f242e',
    shoeColor: '#e2e8f0',
    hairStyle: 'bob',
    shoulderWidth: 0.92,
    waistScale: 0.92,
    heightScale: 0.97,
    hasHeadphones: true,
    hasDeliveryBox: true,
    hat: 'courier-cap',
    prop: 'none',
  },
  barista: {
    archetype: 'barista',
    defaultBodyColor: '#5c4033', // coffee brown apron
    defaultAccentColor: '#d97706', // warm amber beanie/trim
    defaultVisorColor: '#5c4734',
    defaultSkinColor: '#ba7e55',
    hairColor: '#1e1511',
    pantsColor: '#23262d',
    shoeColor: '#2c2825',
    hairStyle: 'bob',
    shoulderWidth: 0.93,
    waistScale: 0.93,
    heightScale: 0.96,
    hasApron: true,
    hat: 'beanie',
    prop: 'cup',
  },
  scientist: {
    archetype: 'scientist',
    defaultBodyColor: '#eef2f6', // lab coat
    defaultAccentColor: '#06b6d4', // glowing cyan trim
    defaultVisorColor: '#367588',
    defaultSkinColor: '#e9c1a2',
    hairColor: '#4a3225',
    pantsColor: '#24303e',
    shoeColor: '#1f2937',
    hairStyle: 'bun',
    shoulderWidth: 0.94,
    waistScale: 0.94,
    heightScale: 1.0,
    hasCoat: true,
    hasBadge: true,
    hasGlasses: true,
    hat: 'none',
    prop: 'clipboard',
  },
};

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 6, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.48)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.18)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  setTextureSRGB(tex);
  return tex;
}

function createIrisTexture(irisHex: string, maxAnisotropy: number): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#f6f3ee';
  ctx.fillRect(0, 0, size, size);

  const cx = size * 0.5;
  const cy = size * 0.5;
  const irisR = 40;
  const base = new THREE.Color(irisHex);
  const dark = base.clone().multiplyScalar(0.5);

  const grad = ctx.createRadialGradient(cx, cy, 10, cx, cy, irisR);
  grad.addColorStop(0, `#${base.getHexString()}`);
  grad.addColorStop(1, `#${dark.getHexString()}`);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, irisR, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#0e0f12';
  ctx.beginPath();
  ctx.arc(cx, cy, 18, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(cx - 12, cy - 12, 8, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  setTextureSRGB(tex);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function deriveLipColor(skinHex: string): THREE.Color {
  const skin = new THREE.Color(skinHex);
  return skin.lerp(new THREE.Color('#a64f52'), 0.48);
}

/**
 * Modular, Three.js r128-compatible humanoid character builder for city/harbor jobs.
 * Shares articulated hands, biomech stride, blinking, gaze tracking, and optional jetpack.
 */
export function createJobCharacter(
  archetype: JobArchetype,
  options: CharacterOptions = {},
  maxAnisotropy = 4,
): BrowserCharacterRig {
  const cfg = JOB_CONFIGS[archetype];
  const isSoftwareGl = options.isSoftwareGl ?? false;
  const bodyHex = options.bodyColor ?? cfg.defaultBodyColor;
  const accentHex = options.accentColor ?? cfg.defaultAccentColor;
  const visorHex = options.visorColor ?? cfg.defaultVisorColor;
  const skinHex = options.skinColor ?? cfg.defaultSkinColor;

  const modernSheen = supportsModernSheen();

  const skinMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(skinHex),
    roughness: 0.58,
    metalness: 0.0,
    ...(modernSheen
      ? {
          sheen: 0.3,
          sheenRoughness: 0.7,
          sheenColor: new THREE.Color(skinHex).lerp(new THREE.Color('#ff9d80'), 0.4),
        }
      : {}),
  });

  const lipMat = new THREE.MeshStandardMaterial({
    color: deriveLipColor(skinHex),
    roughness: 0.44,
    metalness: 0.0,
  });

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(bodyHex),
    roughness: 0.78,
    metalness: 0.06,
    ...(modernSheen
      ? {
          sheen: 0.38,
          sheenRoughness: 0.75,
        }
      : {}),
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(accentHex),
    roughness: 0.48,
    metalness: 0.25,
  });

  const pantsMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(cfg.pantsColor),
    roughness: 0.86,
    metalness: 0.04,
  });

  const shoeMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(cfg.shoeColor),
    roughness: 0.68,
    metalness: 0.08,
  });

  const hairMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(cfg.hairColor),
    roughness: 0.72,
    metalness: 0.08,
  });

  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x181c22,
    roughness: 0.62,
    metalness: 0.22,
  });

  const metalMat = new THREE.MeshStandardMaterial({
    color: 0xd4d8de,
    roughness: 0.28,
    metalness: 0.86,
  });

  const reflectMat = new THREE.MeshStandardMaterial({
    color: 0xe8f542,
    emissive: 0xb9cc20,
    emissiveIntensity: 0.38,
    roughness: 0.25,
    metalness: 0.45,
  });

  const whiteMat = new THREE.MeshStandardMaterial({
    color: 0xf5f5f4,
    roughness: 0.68,
    metalness: 0.05,
  });

  const glowMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(visorHex),
    emissive: new THREE.Color(visorHex),
    emissiveIntensity: 1.15,
    roughness: 0.2,
    metalness: 0.2,
  });

  let irisTex = createIrisTexture(visorHex, maxAnisotropy);
  const eyeMat = new THREE.MeshPhysicalMaterial({
    map: irisTex,
    roughness: 0.1,
    metalness: 0.0,
    clearcoat: 0.9,
    clearcoatRoughness: 0.06,
  });

  const root = new THREE.Group();
  root.name = `JobCharacter_${archetype}`;

  // Contact shadow disc
  const shadowTex = createContactShadowTexture();
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    opacity: 0.56,
    depthWrite: false,
  });
  const shadowPlane = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 1.15), shadowMat);
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.008;
  root.add(shadowPlane);

  const scaleGroup = new THREE.Group();
  scaleGroup.scale.setScalar(cfg.heightScale);
  root.add(scaleGroup);

  const bodyPivot = new THREE.Group();
  bodyPivot.position.y = 0.88;
  scaleGroup.add(bodyPivot);

  const sw = cfg.shoulderWidth;
  const ws = cfg.waistScale;

  // --- TORSO ---
  const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.165 * ws, 0.155 * ws, 0.18, 16), pantsMat);
  pelvis.scale.set(1.06, 1, 0.78);
  pelvis.position.y = 0.07;
  pelvis.castShadow = !isSoftwareGl;
  bodyPivot.add(pelvis);

  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.168 * ws, 0.168 * ws, 0.048, 16), darkMat);
  belt.scale.set(1.07, 1, 0.8);
  belt.position.y = 0.145;
  bodyPivot.add(belt);

  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.044, 0.025), metalMat);
  buckle.position.set(0, 0.145, 0.142 * ws);
  bodyPivot.add(buckle);

  const torso = new THREE.Mesh(
    new THREE.CylinderGeometry(0.205 * sw, 0.16 * ws, 0.5, 16),
    bodyMat,
  );
  torso.scale.set(1.06, 1, 0.72);
  torso.position.y = 0.42;
  torso.castShadow = !isSoftwareGl;
  bodyPivot.add(torso);

  const chestCap = new THREE.Mesh(new THREE.SphereGeometry(0.205 * sw, 14, 10), bodyMat);
  chestCap.scale.set(1.06, 0.42, 0.72);
  chestCap.position.y = 0.65;
  bodyPivot.add(chestCap);

  // Inner collar shirt / neck
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.068, 0.14, 12), skinMat);
  neck.position.y = 0.745;
  bodyPivot.add(neck);

  // Outfit layers
  if (cfg.hasVest) {
    const vest = new THREE.Mesh(
      new THREE.CylinderGeometry(0.214 * sw, 0.172 * ws, 0.44, 16),
      bodyMat,
    );
    vest.scale.set(1.07, 1, 0.74);
    vest.position.y = 0.415;
    bodyPivot.add(vest);
    const shirtStrip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.42, 0.025), accentMat);
    shirtStrip.position.set(0, 0.42, 0.156 * sw);
    bodyPivot.add(shirtStrip);
  }

  if (cfg.hasCoat) {
    const skirt = new THREE.Mesh(
      new THREE.CylinderGeometry(0.168 * ws, 0.215 * ws, 0.34, 16),
      bodyMat,
    );
    skirt.scale.set(1.08, 1, 0.8);
    skirt.position.y = 0.02;
    skirt.castShadow = !isSoftwareGl;
    bodyPivot.add(skirt);
  }

  if (cfg.hasApron) {
    const apronMat = archetype === 'barista' ? bodyMat : whiteMat;
    const bib = new THREE.Mesh(new THREE.BoxGeometry(0.22 * ws, 0.24, 0.03), apronMat);
    bib.position.set(0, 0.48, 0.145 * sw);
    bodyPivot.add(bib);
    const apronSkirt = new THREE.Mesh(
      new THREE.CylinderGeometry(0.175 * ws, 0.195 * ws, 0.38, 14, 1, true, -Math.PI * 0.42, Math.PI * 0.84),
      apronMat,
    );
    apronSkirt.scale.set(1.08, 1, 0.82);
    apronSkirt.position.y = 0.1;
    apronSkirt.material = apronMat.clone();
    apronSkirt.material.side = THREE.DoubleSide;
    bodyPivot.add(apronSkirt);
  }

  if (cfg.hasReflectiveBands) {
    for (const bandY of [0.28, 0.44]) {
      const band = new THREE.Mesh(
        new THREE.CylinderGeometry(0.185 * sw, 0.18 * sw, 0.038, 16),
        reflectMat,
      );
      band.scale.set(1.09, 1, 0.77);
      band.position.y = bandY;
      bodyPivot.add(band);
    }
  }

  if (cfg.hasNeckerchief) {
    const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.024, 8, 18), accentMat);
    scarf.rotation.x = Math.PI / 2;
    scarf.position.y = 0.69;
    bodyPivot.add(scarf);
    const knot = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.1, 0.03), accentMat);
    knot.position.set(0, 0.625, 0.125);
    knot.rotation.x = -0.35;
    bodyPivot.add(knot);
  }

  if (cfg.hasEpaulets) {
    for (const s of [-1, 1]) {
      const ep = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.024, 0.065), accentMat);
      ep.position.set(s * 0.19 * sw, 0.695, 0);
      ep.rotation.z = s * -0.14;
      bodyPivot.add(ep);
    }
  }

  if (cfg.hasBadge) {
    const badge = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.058, 0.018), accentMat);
    badge.position.set(0.095 * sw, 0.525, 0.148 * sw);
    bodyPivot.add(badge);
  }

  if (cfg.hasCrossBadge) {
    const crossBg = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.095, 0.02), whiteMat);
    crossBg.position.set(0.0, 0.5, 0.15 * sw);
    bodyPivot.add(crossBg);
    const cV = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.072, 0.026), accentMat);
    cV.position.set(0, 0.5, 0.152 * sw);
    bodyPivot.add(cV);
    const cH = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.024, 0.026), accentMat);
    cH.position.set(0, 0.5, 0.152 * sw);
    bodyPivot.add(cH);
  }

  if (cfg.hasMedBag) {
    const bag = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.15, 0.09), accentMat);
    bag.position.set(-0.22 * ws, 0.06, 0.04);
    bag.castShadow = !isSoftwareGl;
    bodyPivot.add(bag);
    const crossM = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.024, 0.096), whiteMat);
    crossM.position.set(-0.22 * ws, 0.06, 0.04);
    bodyPivot.add(crossM);
    const crossM2 = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.075, 0.096), whiteMat);
    crossM2.position.set(-0.22 * ws, 0.06, 0.04);
    bodyPivot.add(crossM2);
  }

  if (cfg.hasDeliveryBox) {
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.34, 0.24), accentMat);
    box.position.set(0, 0.45, -0.25);
    box.castShadow = !isSoftwareGl;
    bodyPivot.add(box);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(0.375, 0.05, 0.255), darkMat);
    lid.position.set(0, 0.625, -0.25);
    bodyPivot.add(lid);
  }

  // --- OPTIONAL JETPACK (defaults OFF on job NPCs, can be toggled ON anytime) ---
  const jetpackGroup = new THREE.Group();
  jetpackGroup.name = 'JobJetpack';
  jetpackGroup.position.set(0, 0.5, -0.195);
  bodyPivot.add(jetpackGroup);

  const packBody = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.28, 0.11), darkMat);
  jetpackGroup.add(packBody);

  const flameOuterMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(accentHex),
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const flameCoreMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const thrusterPlumes: Array<{group: THREE.Group; outer: THREE.Mesh; inner: THREE.Mesh}> = [];
  for (const side of [-1, 1]) {
    const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.046, 0.26, 12), metalMat);
    pod.position.set(side * 0.13, -0.02, -0.02);
    jetpackGroup.add(pod);

    const nozzle = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.075, 10, 1, true), darkMat);
    nozzle.position.set(side * 0.13, -0.175, -0.02);
    nozzle.material = darkMat.clone();
    nozzle.material.side = THREE.DoubleSide;
    jetpackGroup.add(nozzle);

    const plumeGroup = new THREE.Group();
    plumeGroup.position.set(side * 0.13, -0.2, -0.02);
    plumeGroup.visible = false;
    jetpackGroup.add(plumeGroup);

    const outer = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.42, 10), flameOuterMat);
    outer.rotation.x = Math.PI;
    outer.position.y = -0.21;
    plumeGroup.add(outer);

    const inner = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.26, 8), flameCoreMat);
    inner.rotation.x = Math.PI;
    inner.position.y = -0.13;
    plumeGroup.add(inner);

    thrusterPlumes.push({group: plumeGroup, outer, inner});
  }

  // --- HEAD & FACE ---
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.8, 0);
  bodyPivot.add(headPivot);

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.178, 22, 18), skinMat);
  cranium.scale.set(0.95, 1.08, 0.98);
  cranium.position.y = 0.185;
  cranium.castShadow = !isSoftwareGl;
  headPivot.add(cranium);

  const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.132, 16, 12), skinMat);
  jaw.scale.set(0.96, 0.86, 0.95);
  jaw.position.set(0, 0.105, 0.032);
  headPivot.add(jaw);

  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), skinMat);
    ear.scale.set(0.45, 1.0, 0.8);
    ear.position.set(side * 0.17, 0.165, -0.01);
    headPivot.add(ear);
  }

  const nose = new THREE.Mesh(createCapsuleGeometry(0.015, 0.048, 4, 8), skinMat);
  nose.position.set(0, 0.165, 0.178);
  nose.rotation.x = -0.25;
  headPivot.add(nose);

  const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.008, 6, 14, Math.PI), lipMat);
  mouth.position.set(0, 0.112, 0.155);
  mouth.rotation.z = Math.PI;
  mouth.rotation.x = 0.2;
  headPivot.add(mouth);

  if (cfg.hasFacialHair) {
    const beard = new THREE.Mesh(
      new THREE.SphereGeometry(0.132, 14, 10, 0, Math.PI * 2, Math.PI * 0.48, Math.PI * 0.42),
      hairMat,
    );
    beard.scale.set(0.96, 0.9, 0.96);
    beard.position.set(0, 0.115, 0.036);
    headPivot.add(beard);
  }

  // Eyes & eyebrows
  const eyeGeo = new THREE.SphereGeometry(0.03, 12, 10);
  const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
  leftEye.position.set(-0.064, 0.195, 0.155);
  leftEye.rotation.y = -Math.PI / 2;
  headPivot.add(leftEye);

  const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
  rightEye.position.set(0.064, 0.195, 0.155);
  rightEye.rotation.y = -Math.PI / 2;
  headPivot.add(rightEye);

  for (const side of [-1, 1]) {
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.014, 0.016), hairMat);
    brow.position.set(side * 0.064, 0.24, 0.158);
    brow.rotation.z = side * -0.06;
    headPivot.add(brow);
  }

  if (cfg.hasGlasses) {
    for (const side of [-1, 1]) {
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.044, 0.0055, 8, 18), darkMat);
      rim.position.set(side * 0.064, 0.195, 0.184);
      headPivot.add(rim);
    }
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.007, 0.008), darkMat);
    bridge.position.set(0, 0.198, 0.185);
    headPivot.add(bridge);
  }

  // Hair base + ponytail/bun
  const hairPivot = new THREE.Group();
  hairPivot.position.set(0, 0.21, -0.14);
  headPivot.add(hairPivot);

  const hairCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.188, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.56),
    hairMat,
  );
  hairCap.scale.set(0.97, 1.06, 1.0);
  hairCap.position.set(0, 0.198, -0.012);
  headPivot.add(hairCap);

  if (cfg.hairStyle === 'bun') {
    const bun = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 10), hairMat);
    bun.position.set(0, 0.04, -0.06);
    hairPivot.add(bun);
  } else if (cfg.hairStyle === 'bob') {
    const backHair = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.175, 0.2, 14), hairMat);
    backHair.scale.set(1.05, 1, 0.72);
    backHair.position.set(0, -0.06, 0.02);
    hairPivot.add(backHair);
  }

  // --- JOB HEADGEAR ---
  if (cfg.hat === 'hard-hat') {
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.205, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.54),
      bodyMat,
    );
    dome.position.y = 0.245;
    dome.castShadow = !isSoftwareGl;
    headPivot.add(dome);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.24, 0.022, 18), bodyMat);
    brim.position.set(0, 0.255, 0.02);
    headPivot.add(brim);
    const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.045, 0.28), bodyMat);
    ridge.position.set(0, 0.435, 0);
    headPivot.add(ridge);
  } else if (cfg.hat === 'captain-cap' || cfg.hat === 'police-cap') {
    const crown = new THREE.Mesh(
      new THREE.CylinderGeometry(0.21, 0.185, 0.095, 18),
      cfg.hat === 'captain-cap' ? whiteMat : bodyMat,
    );
    crown.position.y = 0.34;
    headPivot.add(crown);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.188, 0.188, 0.042, 18), darkMat);
    band.position.y = 0.285;
    headPivot.add(band);
    const bill = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.014, 16, 1, false, -Math.PI * 0.48, Math.PI * 0.96), darkMat);
    bill.position.set(0, 0.268, 0.08);
    bill.rotation.x = 0.14;
    headPivot.add(bill);
    const emblem = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 8), accentMat);
    emblem.position.set(0, 0.325, 0.19);
    headPivot.add(emblem);
  } else if (cfg.hat === 'chef-toque') {
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.18, 0.12, 18), whiteMat);
    band.position.y = 0.32;
    headPivot.add(band);
    const puff = new THREE.Mesh(new THREE.SphereGeometry(0.19, 16, 12), whiteMat);
    puff.scale.set(1.06, 0.85, 1.06);
    puff.position.y = 0.455;
    headPivot.add(puff);
  } else if (cfg.hat === 'fire-helmet') {
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.215, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.56),
      accentMat,
    );
    dome.position.y = 0.245;
    dome.castShadow = !isSoftwareGl;
    headPivot.add(dome);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.28, 0.025, 18), accentMat);
    brim.position.set(0, 0.245, -0.04);
    brim.rotation.x = -0.08;
    headPivot.add(brim);
    const shield = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.02), reflectMat);
    shield.position.set(0, 0.33, 0.195);
    shield.rotation.x = -0.2;
    headPivot.add(shield);
  } else if (cfg.hat === 'mechanic-cap' || cfg.hat === 'courier-cap') {
    const backward = cfg.hat === 'mechanic-cap';
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.194, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.54),
      backward ? accentMat : bodyMat,
    );
    dome.position.y = 0.245;
    headPivot.add(dome);
    const visor = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.16, 0.014, 14, 1, false, -Math.PI * 0.45, Math.PI * 0.9),
      darkMat,
    );
    visor.position.set(0, 0.258, backward ? -0.1 : 0.1);
    visor.rotation.y = backward ? Math.PI : 0;
    visor.rotation.x = backward ? -0.12 : 0.12;
    headPivot.add(visor);
    if (backward) {
      for (const s of [-1, 1]) {
        const goggle = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.01, 8, 14), glowMat);
        goggle.position.set(s * 0.06, 0.29, 0.175);
        headPivot.add(goggle);
      }
    }
  } else if (cfg.hat === 'beanie') {
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.198, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.6),
      accentMat,
    );
    dome.scale.set(1.0, 1.15, 1.0);
    dome.position.y = 0.24;
    headPivot.add(dome);
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.185, 0.028, 8, 18), accentMat);
    cuff.rotation.x = Math.PI / 2;
    cuff.position.y = 0.265;
    headPivot.add(cuff);
  }

  if (cfg.hasHeadphones) {
    const arc = new THREE.Mesh(new THREE.TorusGeometry(0.205, 0.014, 8, 22, Math.PI), darkMat);
    arc.position.y = 0.22;
    headPivot.add(arc);
    for (const s of [-1, 1]) {
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.036, 12), accentMat);
      cup.rotation.z = Math.PI / 2;
      cup.position.set(s * 0.195, 0.175, 0);
      headPivot.add(cup);
    }
  }

  // --- ARMS (with shared articulated hands & optional job prop in right hand) ---
  const buildArm = (side: -1 | 1) => {
    const armPivot = new THREE.Group();
    armPivot.position.set(side * 0.255 * sw, 0.64, 0);
    bodyPivot.add(armPivot);

    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 8), bodyMat);
    armPivot.add(shoulder);

    const upperArm = new THREE.Mesh(createCapsuleGeometry(0.056, 0.19, 4, 10), bodyMat);
    upperArm.position.y = -0.145;
    upperArm.castShadow = !isSoftwareGl;
    armPivot.add(upperArm);

    const forearmPivot = new THREE.Group();
    forearmPivot.position.y = -0.285;
    armPivot.add(forearmPivot);

    const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), skinMat);
    forearmPivot.add(elbow);

    const forearmMat = cfg.archetype === 'mechanic' || cfg.archetype === 'barista' ? skinMat : bodyMat;
    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.04, 0.25, 10), forearmMat);
    forearm.position.y = -0.13;
    forearm.castShadow = !isSoftwareGl;
    forearmPivot.add(forearm);

    const hand = createArticulatedHand({
      side,
      skinOrPalmMat: skinMat,
      knuckleMat: skinMat,
      tipMat: lipMat,
      scale: 0.94,
      isMech: false,
    });
    hand.wristPivot.position.y = -0.255;
    forearmPivot.add(hand.wristPivot);

    // Job handheld prop attached neatly to right hand
    if (side === 1 && cfg.prop !== 'none') {
      const propGroup = new THREE.Group();
      propGroup.position.set(0, -0.065, 0.03);
      hand.wristPivot.add(propGroup);

      if (cfg.prop === 'wrench') {
        const handle = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.26, 0.015), metalMat);
        handle.rotation.x = Math.PI / 2;
        handle.position.set(0, 0, 0.08);
        propGroup.add(handle);
        const head = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.012, 6, 12, Math.PI * 1.4), metalMat);
        head.position.set(0, 0, 0.21);
        head.rotation.x = Math.PI / 2;
        propGroup.add(head);
      } else if (cfg.prop === 'spatula') {
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.26, 8), metalMat);
        rod.rotation.x = Math.PI / 2;
        rod.position.set(0, 0, 0.09);
        propGroup.add(rod);
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.008, 0.095), metalMat);
        blade.position.set(0, 0, 0.24);
        propGroup.add(blade);
      } else if (cfg.prop === 'clipboard') {
        const board = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.19, 0.014), darkMat);
        board.rotation.x = -0.5;
        board.position.set(0, 0.02, 0.07);
        propGroup.add(board);
        const screen = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.14, 0.018), glowMat);
        screen.rotation.x = -0.5;
        screen.position.set(0, 0.02, 0.072);
        propGroup.add(screen);
      } else if (cfg.prop === 'radio') {
        const bodyR = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.11, 0.032), darkMat);
        bodyR.position.set(0, 0.02, 0.02);
        propGroup.add(bodyR);
        const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.007, 0.09, 6), metalMat);
        ant.position.set(0.018, 0.1, 0.02);
        propGroup.add(ant);
      } else if (cfg.prop === 'cup') {
        const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.026, 0.095, 12), whiteMat);
        cup.position.set(0, 0.015, 0.025);
        propGroup.add(cup);
        const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.033, 0.03, 0.042, 12), accentMat);
        sleeve.position.set(0, 0.012, 0.025);
        propGroup.add(sleeve);
        const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.016, 12), darkMat);
        lid.position.set(0, 0.068, 0.025);
        propGroup.add(lid);
      }
    }

    return {armPivot, forearmPivot, hand};
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // --- LEGS & FOOTWEAR (flush at y = 0) ---
  const buildLeg = (side: -1 | 1) => {
    const legPivot = new THREE.Group();
    legPivot.position.set(side * 0.105 * ws, 0.0, 0);
    bodyPivot.add(legPivot);

    const thigh = new THREE.Mesh(createCapsuleGeometry(0.072, 0.25, 4, 12), pantsMat);
    thigh.position.y = -0.195;
    thigh.castShadow = !isSoftwareGl;
    legPivot.add(thigh);

    const calfPivot = new THREE.Group();
    calfPivot.position.set(0, -0.4, 0);
    legPivot.add(calfPivot);

    const knee = new THREE.Mesh(new THREE.SphereGeometry(0.062, 10, 8), pantsMat);
    calfPivot.add(knee);

    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.048, 0.36, 12), pantsMat);
    shin.position.y = -0.19;
    shin.castShadow = !isSoftwareGl;
    calfPivot.add(shin);

    const anklePivot = new THREE.Group();
    anklePivot.position.set(0, -0.405, 0);
    calfPivot.add(anklePivot);

    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.032, 0.23), darkMat);
    sole.position.set(0, -0.059, 0.048);
    sole.castShadow = !isSoftwareGl;
    anklePivot.add(sole);

    const upper = new THREE.Mesh(new THREE.BoxGeometry(0.104, 0.066, 0.205), shoeMat);
    upper.position.set(0, -0.018, 0.042);
    anklePivot.add(upper);

    return {legPivot, calfPivot, anklePivot};
  };

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  // --- ANIMATION STATE ---
  let currentAction: CharacterAction = 'idle';
  let jetpackVisible = options.showJetpack === true; // defaults OFF for job NPCs
  jetpackGroup.visible = jetpackVisible;
  let manualJetpack = false;
  let manualThrust = 1;
  let smoothThrust = 0;
  let lookX = 0;
  let lookY = 0;
  let smoothLookX = 0;
  let smoothLookY = 0;
  let blinkTimer = 2.2 + Math.random() * 2.5;
  let blinkProgress = 0;
  let reactionTimer = 0;

  const setAction = (action: CharacterAction) => {
    currentAction = action;
  };

  const setJetpack = (active: boolean, thrust = 1) => {
    manualJetpack = active;
    manualThrust = THREE.MathUtils.clamp(thrust, 0, 1.5);
  };

  const setJetpackVisible = (visible: boolean) => {
    jetpackVisible = visible;
    jetpackGroup.visible = visible;
    if (!visible) {
      manualJetpack = false;
      smoothThrust = 0;
    }
  };

  const setColors = (colors: {
    bodyColor?: string;
    accentColor?: string;
    visorColor?: string;
    skinColor?: string;
  }) => {
    if (colors.bodyColor) {
      bodyMat.color.set(colors.bodyColor);
    }
    if (colors.accentColor) {
      accentMat.color.set(colors.accentColor);
      flameOuterMat.color.set(colors.accentColor);
    }
    if (colors.visorColor) {
      glowMat.color.set(colors.visorColor);
      glowMat.emissive.set(colors.visorColor);
      const nextIris = createIrisTexture(colors.visorColor, maxAnisotropy);
      eyeMat.map = nextIris;
      eyeMat.needsUpdate = true;
      irisTex.dispose();
      irisTex = nextIris;
    }
    if (colors.skinColor) {
      skinMat.color.set(colors.skinColor);
      if (modernSheen && skinMat.sheenColor) {
        skinMat.sheenColor.set(colors.skinColor).lerp(new THREE.Color('#ff9d80'), 0.4);
      }
      lipMat.color.copy(deriveLipColor(colors.skinColor));
    }
  };

  const setLookTarget = (nx: number, ny: number) => {
    lookX = THREE.MathUtils.clamp(nx, -1, 1);
    lookY = THREE.MathUtils.clamp(ny, -1, 1);
  };

  const triggerReaction = () => {
    reactionTimer = 1.65;
  };

  const update = (delta: number, elapsed: number, reducedMotion = false) => {
    const dt = Math.min(Math.max(delta, 0.001), 0.05);
    const motionScale = reducedMotion ? 0.2 : 1;

    smoothLookX = THREE.MathUtils.damp(smoothLookX, lookX, 8, dt);
    smoothLookY = THREE.MathUtils.damp(smoothLookY, lookY, 8, dt);

    if (reactionTimer > 0) reactionTimer = Math.max(0, reactionTimer - dt);
    const activeAnim: CharacterAction = reactionTimer > 0 ? 'wave' : currentAction;

    // Blinking
    blinkTimer -= dt;
    if (blinkTimer <= 0) {
      blinkProgress = 1;
      blinkTimer = 2.6 + Math.random() * 2.4;
    }
    if (blinkProgress > 0) blinkProgress = Math.max(0, blinkProgress - dt * 6.5);
    const blinkScaleY = 1 - Math.sin(blinkProgress * Math.PI) * 0.92;
    leftEye.scale.y = blinkScaleY;
    rightEye.scale.y = blinkScaleY;

    let bodyY = 0.88;
    let bodyRotY = 0;
    let bodyRotX = 0;
    let bodyRotZ = 0;
    let headRotY = smoothLookX * 0.45;
    let headRotX = smoothLookY * 0.24;
    let headRotZ = 0;

    let lArmX = 0;
    let lArmZ = -0.14;
    let lForeX = -0.22;
    let lHandCurl = 0.14;
    let lHandSpread = 0.16;

    let rArmX = 0;
    let rArmZ = 0.14;
    let rForeX = -0.22;
    let rHandCurl = cfg.prop !== 'none' ? 0.62 : 0.14;
    let rHandSpread = cfg.prop !== 'none' ? 0.04 : 0.16;

    let lLegX = 0;
    let lCalfX = 0;
    let lAnkleX = 0;
    let rLegX = 0;
    let rCalfX = 0;
    let rAnkleX = 0;

    let targetThrust = jetpackVisible && manualJetpack ? manualThrust : 0;

    if (activeAnim === 'idle') {
      const breathe = Math.sin(elapsed * 2.1) * motionScale;
      bodyY = 0.88 + breathe * 0.015;
      bodyRotY = Math.sin(elapsed * 0.7) * 0.06 * motionScale;
      bodyRotZ = Math.sin(elapsed * 0.9) * 0.02 * motionScale;
      lArmZ = -0.14 - Math.abs(breathe) * 0.03;
      rArmZ = 0.14 + Math.abs(breathe) * 0.03;
      if (cfg.prop !== 'none') {
        rArmX = -0.34;
        rForeX = -0.78;
      }
    } else if (activeAnim === 'wave') {
      const w = Math.sin(elapsed * 8.2) * motionScale;
      bodyY = 0.88 + Math.abs(w) * 0.018;
      bodyRotZ = -0.05 * motionScale;
      rArmZ = 2.45 + w * 0.28;
      rArmX = -0.25;
      rForeX = -0.32;
      rHandCurl = 0.02;
      rHandSpread = 0.78;
      lArmZ = -0.22;
      lForeX = -0.28;
    } else if (activeAnim === 'walk' || activeAnim === 'run') {
      const isRun = activeAnim === 'run';
      const p = elapsed * (isRun ? 9.8 : 5.4);
      const leftStride = computeBiomechStride(p, isRun);
      const rightStride = computeBiomechStride(p + Math.PI, isRun);
      bodyY = 0.88 + Math.abs(Math.sin(p)) * (isRun ? 0.068 : 0.032) * motionScale;
      bodyRotX = (isRun ? 0.16 : 0.04) * motionScale;
      bodyRotY = Math.sin(p) * (isRun ? 0.1 : 0.065) * motionScale;
      bodyRotZ = Math.sin(p) * (isRun ? 0.038 : 0.025) * motionScale;
      headRotY -= bodyRotY * 0.45;
      lLegX = leftStride.hipX * motionScale;
      lCalfX = leftStride.kneeX * motionScale;
      lAnkleX = leftStride.ankleX * motionScale;
      rLegX = rightStride.hipX * motionScale;
      rCalfX = rightStride.kneeX * motionScale;
      rAnkleX = rightStride.ankleX * motionScale;

      const s = Math.sin(p) * (isRun ? 0.82 : 0.48) * motionScale;
      lArmX = s;
      lForeX = isRun ? -0.95 - Math.max(0, -s) * 0.4 : -0.32 - Math.max(0, -s) * 0.25;
      lHandCurl = isRun ? 0.82 : 0.24;
      rArmX = cfg.prop !== 'none' ? -0.36 - s * 0.35 : -s;
      rForeX = cfg.prop !== 'none' ? -0.78 : isRun ? -0.95 - Math.max(0, s) * 0.4 : -0.32;
      if (cfg.prop === 'none') rHandCurl = isRun ? 0.82 : 0.24;
    } else if (activeAnim === 'jump') {
      const j = (elapsed * 3.8) % Math.PI;
      const hop = Math.max(0, Math.sin(j));
      const ascending = hop > 0.05 && Math.cos(j) > -0.15;
      bodyY = 0.88 + hop * 0.56 * motionScale;
      bodyRotX = hop * 0.06 * motionScale;
      if (jetpackVisible && ascending) targetThrust = Math.max(targetThrust, 0.7 * hop + 0.2);
      lArmZ = -0.24 - hop * 0.14 * motionScale;
      rArmZ = 0.24 + hop * 0.14 * motionScale;
      lLegX = -hop * 0.35 * motionScale;
      lCalfX = hop * 0.62 * motionScale;
      lAnkleX = hop * 0.36 * motionScale;
      rLegX = hop * 0.15 * motionScale;
      rCalfX = hop * 0.38 * motionScale;
      rAnkleX = hop * 0.42 * motionScale;
    } else if (activeAnim === 'fly') {
      const hover = Math.sin(elapsed * 3.1) * motionScale;
      bodyY = 1.34 + hover * 0.12;
      bodyRotX = 0.28 * motionScale;
      bodyRotZ = Math.sin(elapsed * 1.9) * 0.07 * motionScale;
      if (jetpackVisible) targetThrust = Math.max(targetThrust, 1.0);
      lArmZ = -0.44;
      rArmZ = 0.44;
      lArmX = 0.3;
      rArmX = 0.3;
      lLegX = 0.18;
      lCalfX = 0.22;
      rLegX = 0.12;
      rCalfX = 0.3;
    } else if (activeAnim === 'dance') {
      const d = elapsed * 6.4;
      bodyY = 0.88 + Math.abs(Math.sin(d)) * 0.09 * motionScale;
      bodyRotY = Math.sin(d * 0.5) * 0.38 * motionScale;
      bodyRotZ = Math.cos(d * 0.5) * 0.09 * motionScale;
      headRotZ = -bodyRotZ * 0.7;
      lArmZ = -0.78 - Math.sin(d) * 0.65 * motionScale;
      rArmZ = 0.78 - Math.sin(d) * 0.65 * motionScale;
      lForeX = -0.68 - Math.abs(Math.cos(d)) * 0.4;
      rForeX = -0.68 - Math.abs(Math.sin(d)) * 0.4;
      lLegX = Math.sin(d * 0.5) * 0.24 * motionScale;
      rLegX = -lLegX;
      lCalfX = Math.max(0, Math.sin(d)) * 0.28 * motionScale;
      rCalfX = Math.max(0, -Math.sin(d)) * 0.28 * motionScale;
    }

    bodyPivot.position.y = THREE.MathUtils.damp(bodyPivot.position.y, bodyY, 12, dt);
    bodyPivot.rotation.y = THREE.MathUtils.damp(bodyPivot.rotation.y, bodyRotY, 10, dt);
    bodyPivot.rotation.x = THREE.MathUtils.damp(bodyPivot.rotation.x, bodyRotX, 10, dt);
    bodyPivot.rotation.z = THREE.MathUtils.damp(bodyPivot.rotation.z, bodyRotZ, 10, dt);

    headPivot.rotation.y = THREE.MathUtils.damp(headPivot.rotation.y, headRotY, 10, dt);
    headPivot.rotation.x = THREE.MathUtils.damp(headPivot.rotation.x, headRotX, 10, dt);
    headPivot.rotation.z = THREE.MathUtils.damp(headPivot.rotation.z, headRotZ, 10, dt);

    leftArm.armPivot.rotation.x = THREE.MathUtils.damp(leftArm.armPivot.rotation.x, lArmX, 12, dt);
    leftArm.armPivot.rotation.z = THREE.MathUtils.damp(leftArm.armPivot.rotation.z, lArmZ, 12, dt);
    leftArm.forearmPivot.rotation.x = THREE.MathUtils.damp(leftArm.forearmPivot.rotation.x, lForeX, 14, dt);

    rightArm.armPivot.rotation.x = THREE.MathUtils.damp(rightArm.armPivot.rotation.x, rArmX, 12, dt);
    rightArm.armPivot.rotation.z = THREE.MathUtils.damp(rightArm.armPivot.rotation.z, rArmZ, 12, dt);
    rightArm.forearmPivot.rotation.x = THREE.MathUtils.damp(rightArm.forearmPivot.rotation.x, rForeX, 14, dt);

    updateArticulatedHand(leftArm.hand, lHandCurl, lHandSpread, 0, 0, dt);
    updateArticulatedHand(rightArm.hand, rHandCurl, rHandSpread, 0, 0, dt);

    leftLeg.legPivot.rotation.x = THREE.MathUtils.damp(leftLeg.legPivot.rotation.x, lLegX, 12, dt);
    leftLeg.calfPivot.rotation.x = THREE.MathUtils.damp(leftLeg.calfPivot.rotation.x, lCalfX, 14, dt);
    leftLeg.anklePivot.rotation.x = THREE.MathUtils.damp(leftLeg.anklePivot.rotation.x, lAnkleX, 14, dt);

    rightLeg.legPivot.rotation.x = THREE.MathUtils.damp(rightLeg.legPivot.rotation.x, rLegX, 12, dt);
    rightLeg.calfPivot.rotation.x = THREE.MathUtils.damp(rightLeg.calfPivot.rotation.x, rCalfX, 14, dt);
    rightLeg.anklePivot.rotation.x = THREE.MathUtils.damp(rightLeg.anklePivot.rotation.x, rAnkleX, 14, dt);

    const lift = Math.max(0, bodyPivot.position.y - 0.88);
    const sScale = Math.max(0.48, 1 - lift * 0.42);
    shadowPlane.scale.set(sScale, sScale, 1);
    shadowMat.opacity = Math.max(0.18, 0.56 - lift * 0.4);

    smoothThrust = jetpackVisible ? THREE.MathUtils.damp(smoothThrust, targetThrust, 14, dt) : 0;
    const activeFlame = jetpackVisible && smoothThrust > 0.03;
    flameOuterMat.opacity = activeFlame ? Math.min(0.86, smoothThrust * 0.76) : 0;
    flameCoreMat.opacity = activeFlame ? Math.min(0.92, smoothThrust * 0.9) : 0;

    for (let i = 0; i < thrusterPlumes.length; i++) {
      const p = thrusterPlumes[i];
      p.group.visible = activeFlame;
      if (!activeFlame) continue;
      const flicker = reducedMotion
        ? 1
        : 0.88 + Math.sin(elapsed * 42 + i * 2.1) * 0.12;
      const len = smoothThrust * flicker;
      p.outer.scale.set(0.9, Math.max(0.15, len), 0.9);
      p.inner.scale.set(0.9, Math.max(0.15, len * 1.05), 0.9);
    }
  };

  const dispose = () => {
    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        mats.forEach((m) => m?.dispose());
      }
    });
    irisTex.dispose();
    shadowTex.dispose();
  };

  return {
    root,
    bodyPivot,
    headPivot,
    jetpackGroup,
    leftArmPivot: leftArm.armPivot,
    leftForearmPivot: leftArm.forearmPivot,
    rightArmPivot: rightArm.armPivot,
    rightForearmPivot: rightArm.forearmPivot,
    leftLegPivot: leftLeg.legPivot,
    leftCalfPivot: leftLeg.calfPivot,
    rightLegPivot: rightLeg.legPivot,
    rightCalfPivot: rightLeg.calfPivot,
    antennaPivot: hairPivot,
    leftEye,
    rightEye,
    shadowPlane,
    setAction,
    getAction: () => currentAction,
    setJetpack,
    setJetpackVisible,
    setColors,
    setLookTarget,
    triggerReaction,
    update,
    dispose,
  };
}
