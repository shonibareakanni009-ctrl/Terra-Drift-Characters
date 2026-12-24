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

// Pre-allocated collision math helpers (zero per-frame GC)
const _bodyInvMat = new THREE.Matrix4();
const _probeWorld = new THREE.Vector3();
const _probeBody = new THREE.Vector3();
const _headCenterBody = new THREE.Vector3();

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 10, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.5)');
  grad.addColorStop(0.5, 'rgba(0, 0, 0, 0.2)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  setTextureSRGB(tex);
  return tex;
}

/**
 * Deterministic PRNG so procedural skin pores, fabric weave, and hair fibers look consistent.
 */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createSkinDetailMaps(maxAnisotropy: number) {
  const size = 256;
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  rCtx.fillStyle = '#929292'; // ~0.57 baseline roughness for natural satin skin
  rCtx.fillRect(0, 0, size, size);

  const rand = mulberry32(4219);
  for (let i = 0; i < 6500; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 0.6 + rand() * 1.4;
    const shade = Math.floor(110 + rand() * 38);
    bCtx.fillStyle = `rgb(${shade},${shade},${shade})`;
    bCtx.fillRect(x, y, r, r);

    const rShade = Math.floor(132 + rand() * 44);
    rCtx.fillStyle = `rgb(${rShade},${rShade},${rShade})`;
    rCtx.fillRect(x, y, r + 0.6, r + 0.6);
  }

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(3, 3);
  bumpMap.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(3, 3);
  roughnessMap.anisotropy = maxAnisotropy;

  return {bumpMap, roughnessMap};
}

function createFabricMaps(maxAnisotropy: number) {
  const size = 256;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  aCtx.fillStyle = '#e6e8ec';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Fine woven twill grain
  const step = 4;
  for (let y = 0; y < size; y += step) {
    for (let x = 0; x < size; x += step) {
      const diag = ((x + y) / step) % 2 === 0;
      aCtx.fillStyle = diag ? 'rgba(255,255,255,0.16)' : 'rgba(15,20,30,0.14)';
      aCtx.fillRect(x, y, step, step * 0.6);

      bCtx.fillStyle = diag ? '#9a9a9a' : '#686868';
      bCtx.fillRect(x, y, step, step * 0.6);
    }
  }

  // Subtle stitched seam cross-weave variation
  const rand = mulberry32(9901);
  for (let i = 0; i < 1800; i++) {
    const x = rand() * size;
    const y = rand() * size;
    aCtx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)';
    aCtx.fillRect(x, y, 2, 2);
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  setTextureSRGB(map);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(4, 4);
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(4, 4);
  bumpMap.anisotropy = maxAnisotropy;

  return {map, bumpMap};
}

function createHairMaps(maxAnisotropy: number) {
  const size = 256;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  aCtx.fillStyle = '#261a16';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#787878';
  bCtx.fillRect(0, 0, size, size);

  const rand = mulberry32(3107);
  for (let i = 0; i < 420; i++) {
    const x = rand() * size;
    const w = 1 + rand() * 2.2;
    const bright = rand();
    const r = Math.floor(28 + bright * 46);
    const g = Math.floor(19 + bright * 34);
    const b = Math.floor(16 + bright * 28);
    aCtx.fillStyle = `rgba(${r},${g},${b},0.65)`;
    aCtx.fillRect(x, 0, w, size);

    const bShade = Math.floor(85 + bright * 90);
    bCtx.fillStyle = `rgba(${bShade},${bShade},${bShade},0.55)`;
    bCtx.fillRect(x, 0, w, size);
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  setTextureSRGB(map);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 1);
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2, 1);
  bumpMap.anisotropy = maxAnisotropy;

  return {map, bumpMap};
}

function createIrisTexture(irisHex: string, maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;

  // Soft warm sclera with subtle edge shading (natural human look)
  const scleraGrad = ctx.createRadialGradient(cx, cy, 42, cx, cy, 128);
  scleraGrad.addColorStop(0, '#fbf8f4');
  scleraGrad.addColorStop(0.75, '#f0e7df');
  scleraGrad.addColorStop(1, '#d8c5b8');
  ctx.fillStyle = scleraGrad;
  ctx.fillRect(0, 0, size, size);

  // Dark outer limbal ring
  ctx.fillStyle = '#181414';
  ctx.beginPath();
  ctx.arc(cx, cy, 64, 0, Math.PI * 2);
  ctx.fill();

  // Radial iris color gradient
  const baseIris = new THREE.Color(irisHex);
  const darkerIris = baseIris.clone().multiplyScalar(0.55);
  const lighterIris = baseIris.clone().lerp(new THREE.Color(0xfde68a), 0.28);

  const irisGrad = ctx.createRadialGradient(cx, cy, 16, cx, cy, 60);
  irisGrad.addColorStop(0, `#${darkerIris.getHexString()}`);
  irisGrad.addColorStop(0.42, `#${lighterIris.getHexString()}`);
  irisGrad.addColorStop(0.84, `#${baseIris.getHexString()}`);
  irisGrad.addColorStop(1, `#${darkerIris.getHexString()}`);
  ctx.fillStyle = irisGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, 58, 0, Math.PI * 2);
  ctx.fill();

  // Delicate radial iris fibers
  ctx.save();
  ctx.translate(cx, cy);
  for (let i = 0; i < 42; i++) {
    const angle = (i / 42) * Math.PI * 2;
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(255,255,255,0.22)' : 'rgba(10,12,18,0.28)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(angle) * 26, Math.sin(angle) * 26);
    ctx.lineTo(Math.cos(angle) * 56, Math.sin(angle) * 56);
    ctx.stroke();
  }
  ctx.restore();

  // Deep pupil
  ctx.fillStyle = '#09090d';
  ctx.beginPath();
  ctx.arc(cx, cy, 24, 0, Math.PI * 2);
  ctx.fill();

  // Soft upper eyelid shadow
  const lidShadow = ctx.createLinearGradient(0, 48, 0, 118);
  lidShadow.addColorStop(0, 'rgba(30,18,16,0.52)');
  lidShadow.addColorStop(1, 'rgba(30,18,16,0)');
  ctx.fillStyle = lidShadow;
  ctx.fillRect(0, 48, size, 70);

  // Dual glossy specular catchlights
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.beginPath();
  ctx.arc(cx - 18, cy - 20, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.beginPath();
  ctx.arc(cx + 15, cy + 16, 5.5, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  setTextureSRGB(tex);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Derive a realistic warm lip tint from any skin tone hex so lips always blend naturally.
 */
function deriveLipColor(skinHex: string): THREE.Color {
  const skin = new THREE.Color(skinHex);
  const rosy = new THREE.Color('#9e4b4f');
  return skin.clone().multiplyScalar(0.76).lerp(rosy, 0.42);
}

/**
 * Derive a soft blush color from any skin tone hex.
 */
function deriveBlushColor(skinHex: string): THREE.Color {
  const skin = new THREE.Color(skinHex);
  return skin.clone().lerp(new THREE.Color('#c95f5b'), 0.45);
}

/**
 * Build a sculpted organic human head geometry (tapered jawline, fuller cheeks,
 * flatter temples, rounded cranium back) from a subdivided sphere.
 */
function createSculptedHeadGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.195, 32, 26);
  const pos = geo.attributes.position;

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const ny = y / 0.195; // -1 (chin) to +1 (crown)
    const nz = z / 0.195; // -1 (back) to +1 (face)

    // Slightly elongated human cranial aspect
    y *= 1.18;
    x *= 0.89;
    z *= 0.99;

    // Gentle cranial dome fullness at upper back
    if (ny > 0.1 && nz < 0.2) {
      z -= (0.2 - nz) * ny * 0.028;
      y += ny * 0.01;
    }

    // Taper lower jaw smoothly into a realistic feminine chin
    if (ny < 0.05) {
      const jawT = Math.min(1, (0.05 - ny) / 1.05);
      const widthPinch = 1 - jawT * jawT * 0.34;
      x *= widthPinch;
      if (nz > -0.1) {
        // Bring chin slightly forward, soften under-jaw
        z += Math.sin(jawT * Math.PI) * 0.016 * Math.max(0, nz);
      } else {
        // Tuck back of jaw toward neck
        z *= 1 - jawT * 0.22;
      }
    }

    // Subtle cheekbone contour & soft eye-socket recess
    if (ny > -0.22 && ny < 0.22 && nz > 0.25) {
      const cheekBump = Math.exp(-Math.pow((ny + 0.06) / 0.18, 2));
      const sideFactor = Math.min(1, Math.abs(x) / 0.1);
      z += cheekBump * sideFactor * 0.012;
      x += Math.sign(x) * cheekBump * sideFactor * 0.008;
    }

    // Flatten temples subtly for realistic face silhouette
    if (ny > 0.08 && ny < 0.62 && Math.abs(x) > 0.11) {
      x *= 0.95;
    }

    pos.setXYZ(i, x, y, z);
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Human-like Stylized Female Character ("Nova") with sculpted facial anatomy,
 * painted iris eye textures, layered curved hair & swaying ponytail,
 * procedural skin/fabric/hair PBR maps, selectable skin tones,
 * tapered organic limbs, hands with fingers, and compact twin-pod aero jetpack.
 */
export function createFemaleCharacter(
  options: CharacterOptions = {},
  maxAnisotropy = 4,
): BrowserCharacterRig {
  const outfitHex = options.bodyColor ?? '#2c3e55';
  const accentHex = options.accentColor ?? '#e15b64';
  const irisHex = options.visorColor ?? '#3d7a8a';
  const skinHex = options.skinColor ?? '#c68a5f';
  const isSoftwareGl = Boolean(options.isSoftwareGl);

  const root = new THREE.Group();
  root.name = 'NovaCharacter';

  // Procedural PBR texture sets
  const skinMaps = createSkinDetailMaps(maxAnisotropy);
  const fabricMaps = createFabricMaps(maxAnisotropy);
  const hairMaps = createHairMaps(maxAnisotropy);
  let irisTex = createIrisTexture(irisHex, maxAnisotropy);

  const modernSheen = supportsModernSheen();

  // Materials — soft physical sheen on skin & cloth (r132+; omitted cleanly on r128)
  const skinMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(skinHex),
    bumpMap: skinMaps.bumpMap,
    bumpScale: 0.0028,
    roughnessMap: skinMaps.roughnessMap,
    roughness: 0.54,
    metalness: 0.0,
    ...(modernSheen
      ? {
          sheen: 0.35,
          sheenRoughness: 0.65,
          sheenColor: new THREE.Color(skinHex).lerp(new THREE.Color('#ff9d80'), 0.45),
        }
      : {}),
  });

  const lipMat = new THREE.MeshPhysicalMaterial({
    color: deriveLipColor(skinHex),
    roughness: 0.36,
    metalness: 0.0,
    clearcoat: 0.25,
    clearcoatRoughness: 0.35,
  });

  const blushMat = new THREE.MeshBasicMaterial({
    color: deriveBlushColor(skinHex),
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
  });

  const jacketMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(outfitHex),
    map: fabricMaps.map,
    bumpMap: fabricMaps.bumpMap,
    bumpScale: 0.006,
    roughness: 0.8,
    metalness: 0.06,
    ...(modernSheen
      ? {
          sheen: 0.5,
          sheenRoughness: 0.72,
          sheenColor: new THREE.Color(outfitHex).lerp(new THREE.Color('#ffffff'), 0.35),
        }
      : {}),
  });

  const pantsMat = new THREE.MeshPhysicalMaterial({
    color: 0x1d2330,
    map: fabricMaps.map,
    bumpMap: fabricMaps.bumpMap,
    bumpScale: 0.005,
    roughness: 0.86,
    metalness: 0.04,
    ...(modernSheen
      ? {
          sheen: 0.35,
          sheenRoughness: 0.8,
        }
      : {}),
  });

  const topShirtMat = new THREE.MeshStandardMaterial({
    color: 0xf1ece6,
    bumpMap: fabricMaps.bumpMap,
    bumpScale: 0.003,
    roughness: 0.82,
    metalness: 0.02,
  });

  const hairMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: hairMaps.map,
    bumpMap: hairMaps.bumpMap,
    bumpScale: 0.01,
    roughness: 0.42,
    metalness: 0.08,
    clearcoat: 0.22,
    clearcoatRoughness: 0.45,
  });

  const leatherMat = new THREE.MeshStandardMaterial({
    color: 0x262022,
    roughness: 0.48,
    metalness: 0.12,
  });

  const metalMat = new THREE.MeshStandardMaterial({
    color: 0x8b95a5,
    roughness: 0.24,
    metalness: 0.88,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(accentHex),
    roughness: 0.45,
    metalness: 0.22,
  });

  const glowMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(irisHex),
    emissive: new THREE.Color(irisHex),
    emissiveIntensity: 1.35,
    roughness: 0.18,
    metalness: 0.15,
  });

  const eyeMat = new THREE.MeshPhysicalMaterial({
    map: irisTex,
    roughness: 0.08,
    metalness: 0.02,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
  });

  const lashMat = new THREE.MeshStandardMaterial({
    color: 0x16100e,
    roughness: 0.72,
    metalness: 0.0,
  });

  // Ground contact shadow plane
  const shadowTex = createContactShadowTexture();
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.58,
  });
  const shadowPlane = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), shadowMat);
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.008;
  root.add(shadowPlane);

  // Body pivot at natural human hip height (0.90 - 0.02 - 0.40 - 0.48 = 0.00 ground contact!)
  const bodyPivot = new THREE.Group();
  bodyPivot.position.y = 0.9;
  root.add(bodyPivot);

  // --- PELVIS / HIPS & WAIST (organic elliptical cross-section with soft glute curve) ---
  const pelvisProfile = [
    new THREE.Vector2(0.0, -0.05),
    new THREE.Vector2(0.16, -0.04),
    new THREE.Vector2(0.215, 0.03),
    new THREE.Vector2(0.22, 0.11),
    new THREE.Vector2(0.185, 0.21),
    new THREE.Vector2(0.155, 0.29),
    new THREE.Vector2(0.0, 0.3),
  ];
  const pelvisGeo = new THREE.LatheGeometry(pelvisProfile, 28);
  const pelPos = pelvisGeo.attributes.position;
  for (let i = 0; i < pelPos.count; i++) {
    let x = pelPos.getX(i) * 1.08;
    const y = pelPos.getY(i);
    let z = pelPos.getZ(i) * 0.76;
    // Softly round back of hips for natural human lumbar-to-glute silhouette
    if (z < 0 && y < 0.18 && y > -0.04) {
      const g = Math.sin(((y + 0.04) / 0.22) * Math.PI);
      z -= g * 0.048 * Math.min(1, Math.abs(z) / 0.12);
    }
    pelPos.setXYZ(i, x, y, z);
  }
  pelvisGeo.computeVertexNormals();
  const pelvis = new THREE.Mesh(pelvisGeo, pantsMat);
  pelvis.castShadow = !isSoftwareGl;
  pelvis.receiveShadow = true;
  bodyPivot.add(pelvis);

  // Proud leather utility belt with brushed buckle & hip pouch
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.188, 0.215, 0.064, 28), leatherMat);
  belt.scale.set(1.09, 1.0, 0.79);
  belt.position.set(0, 0.195, -0.004);
  belt.castShadow = !isSoftwareGl;
  bodyPivot.add(belt);

  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.056, 0.028), metalMat);
  buckle.position.set(0, 0.195, 0.168);
  bodyPivot.add(buckle);

  const buckleCenter = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.032, 0.032), accentMat);
  buckleCenter.position.set(0, 0.195, 0.17);
  bodyPivot.add(buckleCenter);

  const hipPouch = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.088, 0.105), leatherMat);
  hipPouch.position.set(0.228, 0.14, 0.02);
  hipPouch.rotation.z = -0.18;
  bodyPivot.add(hipPouch);

  // --- UPPER TORSO (sculpted anatomical ribcage, subtle bust curve, inner shirt, cropped jacket) ---
  const torsoProfile = [
    new THREE.Vector2(0.0, 0.24),
    new THREE.Vector2(0.155, 0.26),
    new THREE.Vector2(0.175, 0.36),
    new THREE.Vector2(0.21, 0.5),
    new THREE.Vector2(0.225, 0.62),
    new THREE.Vector2(0.19, 0.71),
    new THREE.Vector2(0.105, 0.76),
    new THREE.Vector2(0.0, 0.76),
  ];
  const torsoGeo = new THREE.LatheGeometry(torsoProfile, 30);
  const tPos = torsoGeo.attributes.position;
  for (let i = 0; i < tPos.count; i++) {
    const x = tPos.getX(i) * 1.04;
    const y = tPos.getY(i);
    let z = tPos.getZ(i) * 0.76;
    // Natural forward bust & ribcage curve (integrated smoothly into torso geometry)
    if (z > 0.02 && y > 0.38 && y < 0.68) {
      const bustY = Math.exp(-Math.pow((y - 0.54) / 0.1, 2));
      const bustX = Math.exp(-Math.pow((Math.abs(x) - 0.095) / 0.095, 2));
      z += bustY * (0.048 + bustX * 0.036);
    }
    // Slight inward curve at small of lower back (natural spine S-curve)
    if (z < -0.02 && y > 0.24 && y < 0.5) {
      const arch = Math.sin(((y - 0.24) / 0.26) * Math.PI);
      z += arch * 0.026;
    }
    tPos.setXYZ(i, x, y, z);
  }
  torsoGeo.computeVertexNormals();
  const torsoShirt = new THREE.Mesh(torsoGeo, topShirtMat);
  torsoShirt.castShadow = !isSoftwareGl;
  torsoShirt.receiveShadow = true;
  bodyPivot.add(torsoShirt);

  // Fitted cropped matte-twill jacket wrapping smoothly over the left, right & back of the torso
  const jacketGeo = new THREE.LatheGeometry(torsoProfile, 30, Math.PI * 0.22, Math.PI * 1.56);
  const jPos = jacketGeo.attributes.position;
  for (let i = 0; i < jPos.count; i++) {
    const x = jPos.getX(i) * 1.085;
    const y = jPos.getY(i);
    let z = jPos.getZ(i) * 0.805;
    if (z > 0.02 && y > 0.38 && y < 0.68) {
      const bustY = Math.exp(-Math.pow((y - 0.54) / 0.1, 2));
      const bustX = Math.exp(-Math.pow((Math.abs(x) - 0.095) / 0.095, 2));
      z += bustY * (0.052 + bustX * 0.036);
    }
    if (z < -0.02 && y > 0.24 && y < 0.5) {
      const arch = Math.sin(((y - 0.24) / 0.26) * Math.PI);
      z += arch * 0.024;
    }
    jPos.setXYZ(i, x, y, z);
  }
  jacketGeo.computeVertexNormals();
  jacketMat.side = THREE.DoubleSide;
  const jacket = new THREE.Mesh(jacketGeo, jacketMat);
  jacket.castShadow = !isSoftwareGl;
  jacket.receiveShadow = true;
  bodyPivot.add(jacket);

  // Subtle jacket front lapel strips & zipper teeth accents
  for (const side of [-1, 1]) {
    const lapel = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.36, 0.026), accentMat);
    lapel.position.set(side * 0.075, 0.54, 0.185);
    lapel.rotation.z = side * -0.09;
    lapel.rotation.x = -0.14;
    bodyPivot.add(lapel);
  }

  // Stand-up cropped jacket collar rim (open in front to reveal collarbone & neck!)
  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.115, 0.128, 0.058, 24, 1, true, Math.PI * 0.25, Math.PI * 1.5),
    jacketMat,
  );
  collar.position.set(0, 0.765, -0.008);
  bodyPivot.add(collar);

  // Exposed warm skin upper chest / collarbone transition
  const collarbone = new THREE.Mesh(new THREE.SphereGeometry(0.125, 20, 14), skinMat);
  collarbone.scale.set(1.22, 0.48, 0.86);
  collarbone.position.set(0, 0.725, 0.02);
  bodyPivot.add(collarbone);

  // --- COMPACT CONTOURED AERO JETPACK (sleek low-profile flight pack on upper back) ---
  const jetpackGroup = new THREE.Group();
  jetpackGroup.name = 'AeroJetpack';
  jetpackGroup.position.set(0, 0.54, -0.195);
  bodyPivot.add(jetpackGroup);

  const packShape = new THREE.Shape();
  packShape.moveTo(-0.105, -0.13);
  packShape.lineTo(0.105, -0.13);
  packShape.lineTo(0.145, 0.07);
  packShape.lineTo(0.095, 0.155);
  packShape.lineTo(-0.095, 0.155);
  packShape.lineTo(-0.145, 0.07);
  packShape.closePath();

  const packGeo = new THREE.ExtrudeGeometry(packShape, {
    depth: 0.072,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.014,
    bevelSegments: 2,
  });
  packGeo.center();
  const packBody = new THREE.Mesh(packGeo, leatherMat);
  packBody.position.set(0, 0.02, -0.018);
  packBody.castShadow = !isSoftwareGl;
  jetpackGroup.add(packBody);

  const coreRing = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.01, 10, 20), glowMat);
  coreRing.position.set(0, 0.03, -0.074);
  jetpackGroup.add(coreRing);

  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, -0.03);
  wingShape.lineTo(0.24, 0.09);
  wingShape.lineTo(0.21, 0.16);
  wingShape.lineTo(0.02, 0.08);
  wingShape.closePath();

  const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
    depth: 0.014,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.004,
    bevelSegments: 1,
  });
  wingGeo.center();

  const podProfile = [
    new THREE.Vector2(0.032, 0.13),
    new THREE.Vector2(0.052, 0.08),
    new THREE.Vector2(0.054, -0.06),
    new THREE.Vector2(0.036, -0.115),
    new THREE.Vector2(0.05, -0.16),
    new THREE.Vector2(0.042, -0.16),
    new THREE.Vector2(0.026, -0.105),
  ];
  const podGeo = new THREE.LatheGeometry(podProfile, 16);

  const flameOuterMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(accentHex),
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const flameCoreMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(irisHex),
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const flameRingMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const outerFlameGeo = new THREE.ConeGeometry(0.05, 0.48, 14, 1, true);
  outerFlameGeo.translate(0, -0.24, 0);
  outerFlameGeo.rotateX(Math.PI);

  const innerFlameGeo = new THREE.ConeGeometry(0.028, 0.3, 12);
  innerFlameGeo.translate(0, -0.15, 0);
  innerFlameGeo.rotateX(Math.PI);

  const shockRingGeo = new THREE.TorusGeometry(0.044, 0.0085, 8, 16);
  shockRingGeo.rotateX(Math.PI / 2);

  const thrusterPlumes: Array<{
    group: THREE.Group;
    outer: THREE.Mesh;
    inner: THREE.Mesh;
    ring: THREE.Mesh;
  }> = [];

  for (const side of [-1, 1]) {
    // Sleek shoulder strap connecting pack over front shoulders
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.018, 0.16), leatherMat);
    strap.position.set(side * 0.115, 0.175, 0.07);
    strap.rotation.x = 0.28;
    jetpackGroup.add(strap);

    const wing = new THREE.Mesh(wingGeo, metalMat);
    wing.position.set(side * 0.22, 0.1, -0.045);
    if (side === -1) wing.scale.x = -1;
    wing.rotation.y = side * -0.25;
    wing.castShadow = !isSoftwareGl;
    jetpackGroup.add(wing);

    const podGroup = new THREE.Group();
    podGroup.position.set(side * 0.118, -0.02, -0.075);
    podGroup.rotation.z = side * 0.08;
    podGroup.rotation.x = 0.08;
    jetpackGroup.add(podGroup);

    const pod = new THREE.Mesh(podGeo, metalMat);
    pod.castShadow = !isSoftwareGl;
    podGroup.add(pod);

    const band = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.008, 8, 16), accentMat);
    band.rotation.x = Math.PI / 2;
    band.position.y = 0.045;
    podGroup.add(band);

    const plumeGroup = new THREE.Group();
    plumeGroup.position.y = -0.155;
    plumeGroup.visible = false;
    podGroup.add(plumeGroup);

    const outer = new THREE.Mesh(outerFlameGeo, flameOuterMat);
    const inner = new THREE.Mesh(innerFlameGeo, flameCoreMat);
    const ring = new THREE.Mesh(shockRingGeo, flameRingMat);
    ring.position.y = -0.1;
    plumeGroup.add(outer, inner, ring);
    thrusterPlumes.push({group: plumeGroup, outer, inner, ring});
  }

  // --- NECK & SCULPTED HUMAN HEAD ---
  const neckProfile = [
    new THREE.Vector2(0.088, 0.0),
    new THREE.Vector2(0.068, 0.06),
    new THREE.Vector2(0.06, 0.13),
    new THREE.Vector2(0.066, 0.19),
  ];
  const neckGeo = new THREE.LatheGeometry(neckProfile, 20);
  const neck = new THREE.Mesh(neckGeo, skinMat);
  neck.position.set(0, 0.72, 0.004);
  neck.castShadow = !isSoftwareGl;
  bodyPivot.add(neck);

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.88, 0.01);
  bodyPivot.add(headPivot);

  const headGeo = createSculptedHeadGeometry();
  const head = new THREE.Mesh(headGeo, skinMat);
  head.position.set(0, 0.19, 0.01);
  head.castShadow = !isSoftwareGl;
  head.receiveShadow = true;
  headPivot.add(head);

  // Sculpted ears tucked naturally at sides of head with small metallic hoops
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.044, 12, 10), skinMat);
    ear.scale.set(0.42, 0.95, 0.72);
    ear.position.set(side * 0.172, 0.175, -0.012);
    ear.rotation.z = side * -0.12;
    headPivot.add(ear);

    const earring = new THREE.Mesh(new THREE.TorusGeometry(0.018, 0.004, 8, 16), metalMat);
    earring.position.set(side * 0.18, 0.125, -0.005);
    earring.rotation.y = Math.PI / 2;
    headPivot.add(earring);
  }

  // Sculpted nose bridge + soft rounded tip
  const noseBridge = new THREE.Mesh(createCapsuleGeometry(0.014, 0.056, 4, 8), skinMat);
  noseBridge.position.set(0, 0.178, 0.192);
  noseBridge.rotation.x = -0.32;
  headPivot.add(noseBridge);

  const noseTip = new THREE.Mesh(new THREE.SphereGeometry(0.02, 12, 10), skinMat);
  noseTip.scale.set(1.12, 0.78, 1.0);
  noseTip.position.set(0, 0.148, 0.214);
  headPivot.add(noseTip);

  // Soft sculpted cheeks blush patches
  for (const side of [-1, 1]) {
    const blush = new THREE.Mesh(new THREE.CircleGeometry(0.042, 16), blushMat);
    blush.position.set(side * 0.095, 0.145, 0.168);
    blush.rotation.y = side * 0.56;
    blush.rotation.x = 0.08;
    headPivot.add(blush);
  }

  // Sculpted upper & lower lips (warm natural lip color auto-harmonized to skin tone)
  const upperLip = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.011, 8, 16, Math.PI * 0.86), lipMat);
  upperLip.position.set(0, 0.098, 0.174);
  upperLip.rotation.z = Math.PI * 0.07;
  upperLip.rotation.x = 0.22;
  headPivot.add(upperLip);

  const lowerLip = new THREE.Mesh(new THREE.TorusGeometry(0.033, 0.0125, 8, 16, Math.PI * 0.82), lipMat);
  lowerLip.position.set(0, 0.096, 0.174);
  lowerLip.rotation.z = Math.PI + Math.PI * 0.09;
  lowerLip.rotation.x = -0.18;
  headPivot.add(lowerLip);

  // Realistic painted eyeballs with radial iris, sclera, limbal ring, & glossy catchlights
  const eyeGeo = new THREE.SphereGeometry(0.042, 18, 14);
  // Rotate sphere so canvas texture center aligns straight forward along +Z
  eyeGeo.rotateY(-Math.PI / 2);

  const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
  leftEye.scale.set(1.06, 0.94, 0.72);
  leftEye.position.set(-0.068, 0.205, 0.168);
  leftEye.rotation.y = -0.18;
  headPivot.add(leftEye);

  const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
  rightEye.scale.set(1.06, 0.94, 0.72);
  rightEye.position.set(0.068, 0.205, 0.168);
  rightEye.rotation.y = 0.18;
  headPivot.add(rightEye);

  // Curved upper eyelashes & gently arched eyebrows
  for (const side of [-1, 1]) {
    const lashCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.03, 0.224, 0.182),
      new THREE.Vector3(side * 0.068, 0.236, 0.194),
      new THREE.Vector3(side * 0.112, 0.226, 0.172),
    ]);
    const lashGeo = new THREE.TubeGeometry(lashCurve, 12, 0.0058, 6, false);
    const lash = new THREE.Mesh(lashGeo, lashMat);
    headPivot.add(lash);

    const browCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.028, 0.268, 0.184),
      new THREE.Vector3(side * 0.072, 0.28, 0.186),
      new THREE.Vector3(side * 0.118, 0.262, 0.156),
    ]);
    const browGeo = new THREE.TubeGeometry(browCurve, 12, 0.0068, 6, false);
    const brow = new THREE.Mesh(browGeo, lashMat);
    headPivot.add(brow);
  }

  // --- LAYERED ORGANIC HAIR (textured crown + curved framing locks + dynamic ponytail) ---
  const hairCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.208, 28, 22, 0, Math.PI * 2, 0, Math.PI * 0.64),
    hairMat,
  );
  hairCap.scale.set(0.92, 1.15, 1.04);
  hairCap.position.set(0, 0.21, -0.015);
  hairCap.castShadow = !isSoftwareGl;
  headPivot.add(hairCap);

  // Back fullness covering occipital curve smoothly
  const backHair = new THREE.Mesh(new THREE.SphereGeometry(0.185, 22, 18), hairMat);
  backHair.scale.set(0.96, 1.02, 0.85);
  backHair.position.set(0, 0.19, -0.075);
  backHair.castShadow = !isSoftwareGl;
  headPivot.add(backHair);

  // Softly swept curved front bangs & side framing strands
  const lockPaths: Array<[number, number, number][]> = [
    // Swept right side part bangs across forehead
    [
      [0.08, 0.39, 0.08],
      [0.02, 0.36, 0.18],
      [-0.08, 0.30, 0.19],
      [-0.145, 0.23, 0.14],
    ],
    [
      [0.04, 0.40, 0.06],
      [-0.02, 0.35, 0.17],
      [-0.11, 0.27, 0.18],
      [-0.16, 0.18, 0.12],
    ],
    [
      [0.09, 0.38, 0.07],
      [0.14, 0.32, 0.16],
      [0.175, 0.23, 0.12],
      [0.165, 0.14, 0.06],
    ],
    // Soft cheek-framing locks (left & right)
    [
      [-0.14, 0.31, 0.08],
      [-0.185, 0.22, 0.105],
      [-0.175, 0.12, 0.08],
      [-0.155, 0.04, 0.03],
    ],
    [
      [0.14, 0.31, 0.08],
      [0.185, 0.22, 0.105],
      [0.175, 0.12, 0.08],
      [0.155, 0.04, 0.03],
    ],
  ];

  for (let i = 0; i < lockPaths.length; i++) {
    const pts = lockPaths[i].map(([x, y, z]) => new THREE.Vector3(x, y, z));
    const curve = new THREE.CatmullRomCurve3(pts);
    const radius = i < 3 ? 0.034 : 0.024;
    const lockMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 14, radius, 8, false), hairMat);
    lockMesh.castShadow = !isSoftwareGl;
    headPivot.add(lockMesh);
  }

  // Articulated High Flowing Ponytail (clustered curved strands)
  const hairPivot = new THREE.Group();
  hairPivot.position.set(0, 0.31, -0.185);
  headPivot.add(hairPivot);

  const hairTie = new THREE.Mesh(new THREE.TorusGeometry(0.056, 0.016, 10, 18), accentMat);
  hairTie.rotation.x = Math.PI / 3;
  hairPivot.add(hairTie);

  const ponyProfile = [
    new THREE.Vector2(0.0, 0.04),
    new THREE.Vector2(0.052, 0.02),
    new THREE.Vector2(0.092, -0.11),
    new THREE.Vector2(0.082, -0.29),
    new THREE.Vector2(0.042, -0.45),
    new THREE.Vector2(0.0, -0.54),
  ];
  const ponyGeo = new THREE.LatheGeometry(ponyProfile, 18);
  const ponyMain = new THREE.Mesh(ponyGeo, hairMat);
  ponyMain.position.set(0, -0.02, -0.09);
  ponyMain.rotation.x = -0.36;
  ponyMain.castShadow = !isSoftwareGl;
  hairPivot.add(ponyMain);

  // Outer curled side ponytail wisps for organic silhouette
  for (const side of [-1, 1]) {
    const wispCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.022, 0.01, -0.02),
      new THREE.Vector3(side * 0.082, -0.12, -0.13),
      new THREE.Vector3(side * 0.072, -0.3, -0.22),
      new THREE.Vector3(side * 0.028, -0.46, -0.26),
    ]);
    const wisp = new THREE.Mesh(new THREE.TubeGeometry(wispCurve, 14, 0.024, 8, false), hairMat);
    hairPivot.add(wisp);
  }

  // --- ORGANIC ARMS (deltoid shoulder + tapered jacket sleeve + natural forearm + sculpted hand) ---
  const upperArmProfile = [
    new THREE.Vector2(0.058, 0.02),
    new THREE.Vector2(0.054, -0.08),
    new THREE.Vector2(0.048, -0.2),
    new THREE.Vector2(0.043, -0.27),
  ];
  const upperArmGeo = new THREE.LatheGeometry(upperArmProfile, 16);

  const forearmProfile = [
    new THREE.Vector2(0.044, 0.0),
    new THREE.Vector2(0.048, -0.06),
    new THREE.Vector2(0.036, -0.19),
    new THREE.Vector2(0.03, -0.25),
  ];
  const forearmGeo = new THREE.LatheGeometry(forearmProfile, 16);

  const buildArm = (side: -1 | 1) => {
    const armPivot = new THREE.Group();
    armPivot.position.set(side * 0.255, 0.675, 0);
    bodyPivot.add(armPivot);

    // Smooth contoured shoulder deltoid cap (seamless jacket sleeve)
    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.072, 16, 14), jacketMat);
    shoulder.scale.set(1.04, 1.08, 0.94);
    shoulder.castShadow = !isSoftwareGl;
    armPivot.add(shoulder);

    const upperArm = new THREE.Mesh(upperArmGeo, jacketMat);
    upperArm.castShadow = !isSoftwareGl;
    armPivot.add(upperArm);

    // Rolled jacket sleeve cuff halfway down bicep revealing natural skin forearm
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.012, 8, 18), accentMat);
    cuff.rotation.x = Math.PI / 2;
    cuff.position.y = -0.22;
    armPivot.add(cuff);

    const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.044, 12, 10), skinMat);
    elbow.position.y = -0.265;
    armPivot.add(elbow);

    const forearmPivot = new THREE.Group();
    forearmPivot.position.y = -0.265;
    armPivot.add(forearmPivot);

    const forearm = new THREE.Mesh(forearmGeo, skinMat);
    forearm.castShadow = !isSoftwareGl;
    forearmPivot.add(forearm);

    // Sleek fitness wristband on left wrist
    if (side === -1) {
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.035, 0.032, 14), leatherMat);
      band.position.y = -0.21;
      forearmPivot.add(band);

      const bandLed = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.012, 0.012), glowMat);
      bandLed.position.set(0, -0.21, 0.034);
      forearmPivot.add(bandLed);
    }

    const hand = createArticulatedHand({
      side,
      skinOrPalmMat: skinMat,
      knuckleMat: skinMat,
      tipMat: lipMat,
      scale: 1.0,
      isMech: false,
    });
    hand.wristPivot.position.y = -0.245;
    forearmPivot.add(hand.wristPivot);

    return {armPivot, forearmPivot, hand};
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // --- ORGANIC LEGS (sculpted thighs + knees + curved calves + rounded athletic sneakers) ---
  const thighProfile = [
    new THREE.Vector2(0.092, 0.02),
    new THREE.Vector2(0.098, -0.09),
    new THREE.Vector2(0.082, -0.26),
    new THREE.Vector2(0.062, -0.39),
  ];
  const thighGeo = new THREE.LatheGeometry(thighProfile, 18);

  const calfProfile = [
    new THREE.Vector2(0.062, 0.0),
    new THREE.Vector2(0.069, -0.095), // natural gastrocnemius calf swell
    new THREE.Vector2(0.056, -0.21),
    new THREE.Vector2(0.044, -0.33),
  ];
  const calfGeo = new THREE.LatheGeometry(calfProfile, 18);

  const buildLeg = (side: -1 | 1) => {
    const legPivot = new THREE.Group();
    legPivot.position.set(side * 0.118, -0.02, 0);
    bodyPivot.add(legPivot);

    const thigh = new THREE.Mesh(thighGeo, pantsMat);
    thigh.scale.set(1.0, 1.0, 1.06);
    thigh.castShadow = !isSoftwareGl;
    thigh.receiveShadow = true;
    legPivot.add(thigh);

    // Subtle knee cap rounding
    const knee = new THREE.Mesh(new THREE.SphereGeometry(0.062, 14, 12), pantsMat);
    knee.position.set(0, -0.395, 0.008);
    legPivot.add(knee);

    const calfPivot = new THREE.Group();
    calfPivot.position.y = -0.4;
    legPivot.add(calfPivot);

    const calf = new THREE.Mesh(calfGeo, pantsMat);
    calf.castShadow = !isSoftwareGl;
    calf.receiveShadow = true;
    calfPivot.add(calf);

    // Articulated ankle pivot so heel-strike & toe-off move naturally during walk/run/jump/fly
    const anklePivot = new THREE.Group();
    anklePivot.position.set(0, -0.355, 0);
    calfPivot.add(anklePivot);

    // Sculpted athletic sneaker (bottom of sole strictly at y = -0.125 in anklePivot → -0.48 in calfPivot → world y = 0.00!)
    const collarRing = new THREE.Mesh(new THREE.TorusGeometry(0.054, 0.015, 8, 18), topShirtMat);
    collarRing.rotation.x = Math.PI / 2;
    collarRing.position.set(0, 0.0, 0.0);
    anklePivot.add(collarRing);

    const heel = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.064, 0.1, 16), topShirtMat);
    heel.position.set(0, -0.05, 0.0);
    heel.castShadow = !isSoftwareGl;
    anklePivot.add(heel);

    // Rounded organic sneaker toe-box
    const toeBox = new THREE.Mesh(new THREE.SphereGeometry(0.064, 16, 12), topShirtMat);
    toeBox.scale.set(0.95, 0.62, 1.85);
    toeBox.position.set(0, -0.077, 0.065);
    toeBox.castShadow = !isSoftwareGl;
    anklePivot.add(toeBox);

    // Accent side sneaker stripe
    const shoeStripe = new THREE.Mesh(new THREE.BoxGeometry(0.126, 0.02, 0.115), accentMat);
    shoeStripe.position.set(0, -0.067, 0.032);
    anklePivot.add(shoeStripe);

    // Sculpted sneaker rubber sole resting strictly flush on ground
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.128, 0.028, 0.238), leatherMat);
    sole.position.set(0, -0.111, 0.048);
    anklePivot.add(sole);

    return {legPivot, calfPivot, anklePivot};
  };

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  // Real-time torso & head self-collision clearance guard
  const resolveArmClearance = (
    armPivot: THREE.Group,
    forearmPivot: THREE.Group,
    handObj: THREE.Object3D,
    side: -1 | 1,
  ) => {
    const TORSO_CX = 0;
    const TORSO_CY = 0.42;
    const TORSO_CZ = 0.0;
    const TORSO_RX = 0.295;
    const TORSO_RY = 0.4;
    const TORSO_RZ = 0.24;
    const HEAD_R = 0.265;

    _headCenterBody.set(0, headPivot.position.y + 0.19, 0);

    for (let iter = 0; iter < 3; iter++) {
      bodyPivot.updateMatrixWorld(true);
      _bodyInvMat.copy(bodyPivot.matrixWorld).invert();

      let collided = false;
      const probes = [forearmPivot, handObj];
      for (const probe of probes) {
        probe.getWorldPosition(_probeWorld);
        _probeBody.copy(_probeWorld).applyMatrix4(_bodyInvMat);

        const tx = (_probeBody.x - TORSO_CX) / TORSO_RX;
        const ty = (_probeBody.y - TORSO_CY) / TORSO_RY;
        const tz = (_probeBody.z - TORSO_CZ) / TORSO_RZ;
        const tDistSq = tx * tx + ty * ty + tz * tz;
        const hDistSq = _probeBody.distanceToSquared(_headCenterBody);

        if (tDistSq < 1.0 || hDistSq < HEAD_R * HEAD_R) {
          collided = true;
          break;
        }
      }

      if (!collided) break;
      armPivot.rotation.z += side * 0.09;
    }
  };

  // --- Animation & Interaction State ---
  let currentAction: CharacterAction = 'idle';
  let jetpackVisible = options.showJetpack !== false;
  jetpackGroup.visible = jetpackVisible;
  let manualJetpack = false;
  let manualThrust = 1;
  let smoothThrust = 0;
  let lookX = 0;
  let lookY = 0;
  let smoothLookX = 0;
  let smoothLookY = 0;
  let blinkTimer = 2.6;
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
      jacketMat.color.set(colors.bodyColor);
      if (modernSheen && jacketMat.sheenColor) {
        jacketMat.sheenColor.set(colors.bodyColor).lerp(new THREE.Color('#ffffff'), 0.35);
      }
    }
    if (colors.accentColor) {
      accentMat.color.set(colors.accentColor);
      flameOuterMat.color.set(colors.accentColor);
    }
    if (colors.visorColor) {
      glowMat.color.set(colors.visorColor);
      glowMat.emissive.set(colors.visorColor);
      flameCoreMat.color.set(colors.visorColor);
      const nextIris = createIrisTexture(colors.visorColor, maxAnisotropy);
      eyeMat.map = nextIris;
      eyeMat.needsUpdate = true;
      irisTex.dispose();
      irisTex = nextIris;
    }
    if (colors.skinColor) {
      skinMat.color.set(colors.skinColor);
      if (modernSheen && skinMat.sheenColor) {
        skinMat.sheenColor.set(colors.skinColor).lerp(new THREE.Color('#ff9d80'), 0.45);
      }
      lipMat.color.copy(deriveLipColor(colors.skinColor));
      blushMat.color.copy(deriveBlushColor(colors.skinColor));
    }
  };

  const setLookTarget = (nx: number, ny: number) => {
    lookX = THREE.MathUtils.clamp(nx, -1, 1);
    lookY = THREE.MathUtils.clamp(ny, -1, 1);
  };

  const triggerReaction = () => {
    reactionTimer = 1.4;
  };

  const update = (delta: number, elapsed: number, reducedMotion = false) => {
    const dt = Math.min(delta, 0.05);
    const motionScale = reducedMotion ? 0.25 : 1;

    smoothLookX = THREE.MathUtils.damp(smoothLookX, lookX, 8, dt);
    smoothLookY = THREE.MathUtils.damp(smoothLookY, lookY, 8, dt);

    if (reactionTimer > 0) {
      reactionTimer = Math.max(0, reactionTimer - dt);
    }

    // Natural eye blink
    blinkTimer -= dt;
    if (blinkTimer <= 0) {
      blinkProgress += dt * 8.0;
      if (blinkProgress >= Math.PI) {
        blinkProgress = 0;
        blinkTimer = 2.4 + (Math.sin(elapsed * 11.7) * 0.5 + 0.5) * 3.1;
      }
    }
    const eyeScaleY = blinkProgress > 0 ? Math.max(0.1, Math.cos(blinkProgress * 0.5)) : 1;
    leftEye.scale.y = 0.94 * eyeScaleY;
    rightEye.scale.y = 0.94 * eyeScaleY;

    const activeAnim: CharacterAction = reactionTimer > 0.35 ? 'wave' : currentAction;

    // Right-handed Z: left arm outward = -Z, right arm outward = +Z
    let bodyY = 0.9;
    let bodyRotY = 0;
    let bodyRotX = 0;
    let bodyRotZ = 0;

    let headRotY = smoothLookX * 0.38;
    let headRotX = smoothLookY * 0.2;
    let headRotZ = 0;

    let lArmX = 0;
    let lArmZ = -0.18;
    let lForeX = -0.22;
    let lForeZ = 0;

    let rArmX = 0;
    let rArmZ = 0.18;
    let rForeX = -0.22;
    let rForeZ = 0;

    let lLegX = 0;
    let lCalfX = 0;
    let lAnkleX = 0;
    let rLegX = 0;
    let rCalfX = 0;
    let rAnkleX = 0;

    // Articulated shoulder elevation + wrist & finger animation targets
    let lShoulderY = 0.675;
    let rShoulderY = 0.675;
    let lHandCurl = 0.24;
    let lHandSpread = 0.18;
    let lWristX = 0;
    let lWristZ = 0;
    let rHandCurl = 0.24;
    let rHandSpread = 0.18;
    let rWristX = 0;
    let rWristZ = 0;

    let hairLagX = 0;
    let hairLagZ = 0;
    let targetThrust = jetpackVisible && manualJetpack ? manualThrust : 0;

    if (activeAnim === 'idle') {
      const breathe = Math.sin(elapsed * 2.0) * motionScale;
      bodyY = 0.9 + breathe * 0.016;
      bodyRotY = Math.sin(elapsed * 0.72) * 0.065 * motionScale;
      bodyRotZ = Math.sin(elapsed * 0.95) * 0.025 * motionScale;
      lShoulderY = 0.675 + breathe * 0.008;
      rShoulderY = 0.675 + breathe * 0.008;
      lArmZ = -0.18 - Math.abs(breathe) * 0.025;
      rArmZ = 0.18 + Math.abs(breathe) * 0.025;
      lForeX = -0.26;
      rForeX = -0.26;
      lHandCurl = 0.26 + Math.sin(elapsed * 1.8) * 0.06;
      rHandCurl = 0.26 + Math.cos(elapsed * 1.8) * 0.06;
      headRotZ = -Math.sin(elapsed * 0.95) * 0.035 * motionScale;
      hairLagZ = Math.sin(elapsed * 1.6) * 0.075 * motionScale;
    } else if (activeAnim === 'wave') {
      const waveT = elapsed * 8.6;
      bodyY = 0.9 + Math.abs(Math.sin(elapsed * 3.5)) * 0.025 * motionScale;
      bodyRotZ = -0.055 * motionScale;
      bodyRotY = -0.12 * motionScale;

      rShoulderY = 0.692;
      rArmZ = 2.04;
      rArmX = -0.18;
      rForeX = -0.12;
      rForeZ = 0.48 + Math.sin(waveT) * 0.34 * motionScale;
      // Open splayed fingers + friendly wrist flutter!
      rHandCurl = 0.02;
      rHandSpread = 0.95;
      rWristZ = Math.sin(waveT - 0.35) * 0.26 * motionScale;
      rWristX = -0.08;

      lArmZ = -0.24;
      lArmX = 0.06;
      lForeX = -0.32;
      lHandCurl = 0.22;

      headRotZ = 0.08 * motionScale;
      headRotY += 0.08 * motionScale;
      hairLagZ = -0.1 * motionScale + Math.sin(waveT * 0.5) * 0.05;
    } else if (activeAnim === 'walk') {
      const w = elapsed * 5.8;
      // Double-peak realistic walking vertical bob & counter-rotating hip sway
      bodyY = 0.9 + Math.abs(Math.sin(w)) * 0.044 * motionScale;
      bodyRotX = 0.055 * motionScale;
      bodyRotY = Math.sin(w) * 0.12 * motionScale;
      bodyRotZ = Math.sin(w) * 0.052 * motionScale;

      const lStride = computeBiomechStride(w, false);
      const rStride = computeBiomechStride(w + Math.PI, false);
      lLegX = lStride.hipX * motionScale;
      lCalfX = lStride.kneeX * motionScale;
      lAnkleX = lStride.ankleX * motionScale;
      rLegX = rStride.hipX * motionScale;
      rCalfX = rStride.kneeX * motionScale;
      rAnkleX = rStride.ankleX * motionScale;

      lArmX = Math.sin(w) * 0.45 * motionScale;
      rArmX = -Math.sin(w) * 0.45 * motionScale;
      lArmZ = -0.2;
      rArmZ = 0.2;
      lForeX = -0.38 - Math.max(0, -Math.sin(w)) * 0.24 * motionScale;
      rForeX = -0.38 - Math.max(0, Math.sin(w)) * 0.24 * motionScale;
      lHandCurl = 0.36;
      rHandCurl = 0.36;
      lWristX = -Math.sin(w) * 0.12 * motionScale;
      rWristX = Math.sin(w) * 0.12 * motionScale;

      hairLagX = -0.12 * motionScale;
      hairLagZ = Math.sin(w) * 0.12 * motionScale;
    } else if (activeAnim === 'run') {
      const r = elapsed * 10.6;
      bodyY = 0.9 + Math.abs(Math.sin(r)) * 0.125 * motionScale;
      bodyRotX = 0.24 * motionScale;
      bodyRotY = Math.sin(r) * 0.17 * motionScale;
      bodyRotZ = Math.sin(r) * 0.04 * motionScale;

      const lStride = computeBiomechStride(r, true);
      const rStride = computeBiomechStride(r + Math.PI, true);
      lLegX = lStride.hipX * motionScale;
      lCalfX = lStride.kneeX * motionScale;
      lAnkleX = lStride.ankleX * motionScale;
      rLegX = rStride.hipX * motionScale;
      rCalfX = rStride.kneeX * motionScale;
      rAnkleX = rStride.ankleX * motionScale;

      lShoulderY = 0.68 + Math.max(0, -Math.sin(r)) * 0.018 * motionScale;
      rShoulderY = 0.68 + Math.max(0, Math.sin(r)) * 0.018 * motionScale;
      lArmX = Math.sin(r) * 0.9 * motionScale;
      rArmX = -Math.sin(r) * 0.9 * motionScale;
      lArmZ = -0.22;
      rArmZ = 0.22;
      lForeX = -1.16;
      rForeX = -1.16;
      // Athletic curled sprint fists
      lHandCurl = 0.88;
      lHandSpread = 0.0;
      rHandCurl = 0.88;
      rHandSpread = 0.0;

      headRotX -= 0.16 * motionScale;
      hairLagX = -0.46 * motionScale;
      hairLagZ = Math.sin(r) * 0.18 * motionScale;
    } else if (activeAnim === 'jump') {
      const j = (elapsed * 3.0) % (Math.PI * 2);
      const hop = Math.max(0, Math.sin(j));
      const ascending = hop > 0.05 && Math.cos(j) > -0.15;
      bodyY = 0.9 + hop * 0.58 * motionScale;
      bodyRotX = hop * 0.06 * motionScale;

      if (jetpackVisible && ascending) {
        targetThrust = Math.max(targetThrust, 0.7 * hop + 0.18);
      }

      lArmZ = -0.22 - hop * 0.14 * motionScale;
      rArmZ = 0.22 + hop * 0.14 * motionScale;
      lArmX = hop * 0.15 * motionScale;
      rArmX = hop * 0.15 * motionScale;
      lForeX = -0.28 - hop * 0.18 * motionScale;
      rForeX = -0.28 - hop * 0.18 * motionScale;
      lHandCurl = 0.14;
      rHandCurl = 0.14;
      lHandSpread = 0.45;
      rHandSpread = 0.45;

      lLegX = -hop * 0.36 * motionScale;
      lCalfX = hop * 0.62 * motionScale;
      lAnkleX = hop * 0.38 * motionScale;
      rLegX = hop * 0.16 * motionScale;
      rCalfX = hop * 0.38 * motionScale;
      rAnkleX = hop * 0.44 * motionScale;
      hairLagX = -hop * 0.34 * motionScale;
    } else if (activeAnim === 'fly') {
      const hover = Math.sin(elapsed * 3.1) * motionScale;
      const sway = Math.sin(elapsed * 1.9) * motionScale;
      bodyY = 1.38 + hover * 0.12;
      bodyRotX = (0.28 + Math.sin(elapsed * 2.2) * 0.04) * motionScale;
      bodyRotZ = sway * 0.07;
      bodyRotY = sway * 0.06;

      if (jetpackVisible) {
        targetThrust = Math.max(targetThrust, 1.0);
      }

      lArmZ = -0.44 - Math.abs(hover) * 0.05;
      rArmZ = 0.44 + Math.abs(hover) * 0.05;
      lArmX = 0.34;
      rArmX = 0.34;
      lForeX = -0.22;
      rForeX = -0.22;
      lHandCurl = 0.06;
      rHandCurl = 0.06;
      lHandSpread = 0.72;
      rHandSpread = 0.72;
      lWristX = 0.28;
      rWristX = 0.28;

      lLegX = 0.26 + Math.sin(elapsed * 3.8) * 0.08 * motionScale;
      lCalfX = 0.38;
      lAnkleX = 0.52;
      rLegX = 0.16 - Math.sin(elapsed * 3.8) * 0.08 * motionScale;
      rCalfX = 0.52;
      rAnkleX = 0.58;

      headRotX -= 0.2 * motionScale;
      hairLagX = -0.58 * motionScale;
      hairLagZ = Math.sin(elapsed * 4.4) * 0.14 * motionScale;
    } else if (activeAnim === 'dance') {
      const d = elapsed * 5.8;
      bodyY = 0.9 + Math.abs(Math.sin(d)) * 0.095 * motionScale;
      bodyRotY = Math.sin(d * 0.5) * 0.38 * motionScale;
      bodyRotZ = Math.sin(d * 0.5) * 0.12 * motionScale;

      lShoulderY = 0.675 + Math.max(0, Math.sin(d)) * 0.025 * motionScale;
      rShoulderY = 0.675 + Math.max(0, -Math.sin(d)) * 0.025 * motionScale;
      lArmZ = -0.78 - Math.max(0, Math.sin(d)) * 1.1 * motionScale;
      rArmZ = 0.78 + Math.max(0, -Math.sin(d)) * 1.1 * motionScale;
      lArmX = -0.22 * motionScale;
      rArmX = -0.22 * motionScale;
      lForeZ = -0.35 + Math.cos(d) * 0.3 * motionScale;
      rForeZ = 0.35 - Math.cos(d) * 0.3 * motionScale;
      lForeX = -0.28;
      rForeX = -0.28;
      lHandCurl = 0.08 + Math.max(0, -Math.sin(d)) * 0.2;
      rHandCurl = 0.08 + Math.max(0, Math.sin(d)) * 0.2;
      lHandSpread = 0.85;
      rHandSpread = 0.85;
      lWristZ = Math.sin(d * 2) * 0.24 * motionScale;
      rWristZ = -Math.sin(d * 2) * 0.24 * motionScale;

      lLegX = -Math.sin(d) * 0.26 * motionScale;
      lCalfX = Math.max(0, Math.sin(d)) * 0.38 * motionScale;
      lAnkleX = -Math.sin(d) * 0.18 * motionScale;
      rLegX = Math.sin(d) * 0.26 * motionScale;
      rCalfX = Math.max(0, -Math.sin(d)) * 0.38 * motionScale;
      rAnkleX = Math.sin(d) * 0.18 * motionScale;
      headRotZ = -Math.sin(d * 0.5) * 0.12 * motionScale;
      hairLagZ = -Math.sin(d * 0.5) * 0.26 * motionScale;
      hairLagX = -Math.abs(Math.sin(d)) * 0.14 * motionScale;
    }

    if (reactionTimer > 0.9 && !reducedMotion) {
      const t = (reactionTimer - 0.9) / 0.5;
      bodyY += Math.sin(t * Math.PI) * 0.25;
    }

    bodyPivot.position.y = THREE.MathUtils.damp(bodyPivot.position.y, bodyY, 12, dt);
    bodyPivot.rotation.y = THREE.MathUtils.damp(bodyPivot.rotation.y, bodyRotY, 10, dt);
    bodyPivot.rotation.x = THREE.MathUtils.damp(bodyPivot.rotation.x, bodyRotX, 10, dt);
    bodyPivot.rotation.z = THREE.MathUtils.damp(bodyPivot.rotation.z, bodyRotZ, 10, dt);

    headPivot.rotation.y = THREE.MathUtils.damp(headPivot.rotation.y, headRotY, 10, dt);
    headPivot.rotation.x = THREE.MathUtils.damp(headPivot.rotation.x, headRotX, 10, dt);
    headPivot.rotation.z = THREE.MathUtils.damp(headPivot.rotation.z, headRotZ, 10, dt);

    leftArm.armPivot.position.y = THREE.MathUtils.damp(leftArm.armPivot.position.y, lShoulderY, 12, dt);
    leftArm.armPivot.rotation.x = THREE.MathUtils.damp(leftArm.armPivot.rotation.x, lArmX, 12, dt);
    leftArm.armPivot.rotation.z = THREE.MathUtils.damp(leftArm.armPivot.rotation.z, lArmZ, 12, dt);
    leftArm.forearmPivot.rotation.x = THREE.MathUtils.damp(leftArm.forearmPivot.rotation.x, lForeX, 14, dt);
    leftArm.forearmPivot.rotation.z = THREE.MathUtils.damp(leftArm.forearmPivot.rotation.z, lForeZ, 14, dt);

    rightArm.armPivot.position.y = THREE.MathUtils.damp(rightArm.armPivot.position.y, rShoulderY, 12, dt);
    rightArm.armPivot.rotation.x = THREE.MathUtils.damp(rightArm.armPivot.rotation.x, rArmX, 12, dt);
    rightArm.armPivot.rotation.z = THREE.MathUtils.damp(rightArm.armPivot.rotation.z, rArmZ, 12, dt);
    rightArm.forearmPivot.rotation.x = THREE.MathUtils.damp(rightArm.forearmPivot.rotation.x, rForeX, 14, dt);
    rightArm.forearmPivot.rotation.z = THREE.MathUtils.damp(rightArm.forearmPivot.rotation.z, rForeZ, 14, dt);

    updateArticulatedHand(leftArm.hand, lHandCurl, lHandSpread, lWristX, lWristZ, dt);
    updateArticulatedHand(rightArm.hand, rHandCurl, rHandSpread, rWristX, rWristZ, dt);

    leftLeg.legPivot.rotation.x = THREE.MathUtils.damp(leftLeg.legPivot.rotation.x, lLegX, 12, dt);
    leftLeg.calfPivot.rotation.x = THREE.MathUtils.damp(leftLeg.calfPivot.rotation.x, lCalfX, 14, dt);
    leftLeg.anklePivot.rotation.x = THREE.MathUtils.damp(leftLeg.anklePivot.rotation.x, lAnkleX, 14, dt);
    rightLeg.legPivot.rotation.x = THREE.MathUtils.damp(rightLeg.legPivot.rotation.x, rLegX, 12, dt);
    rightLeg.calfPivot.rotation.x = THREE.MathUtils.damp(rightLeg.calfPivot.rotation.x, rCalfX, 14, dt);
    rightLeg.anklePivot.rotation.x = THREE.MathUtils.damp(rightLeg.anklePivot.rotation.x, rAnkleX, 14, dt);

    resolveArmClearance(leftArm.armPivot, leftArm.forearmPivot, leftArm.hand.wristPivot, -1);
    resolveArmClearance(rightArm.armPivot, rightArm.forearmPivot, rightArm.hand.wristPivot, 1);

    hairPivot.rotation.x = THREE.MathUtils.damp(hairPivot.rotation.x, hairLagX, 9, dt);
    hairPivot.rotation.z = THREE.MathUtils.damp(hairPivot.rotation.z, hairLagZ, 9, dt);

    const lift = Math.max(0, bodyPivot.position.y - 0.9);
    const sScale = Math.max(0.48, 1 - lift * 0.42);
    shadowPlane.scale.set(sScale, sScale, 1);
    shadowMat.opacity = Math.max(0.18, 0.58 - lift * 0.4);

    smoothThrust = jetpackVisible ? THREE.MathUtils.damp(smoothThrust, targetThrust, 14, dt) : 0;
    const activeFlame = jetpackVisible && smoothThrust > 0.03;
    flameOuterMat.opacity = activeFlame ? Math.min(0.86, smoothThrust * 0.76) : 0;
    flameCoreMat.opacity = activeFlame ? Math.min(0.92, smoothThrust * 0.9) : 0;
    flameRingMat.opacity = activeFlame ? Math.min(0.88, smoothThrust * 0.78) : 0;
    glowMat.emissiveIntensity = 1.2 + smoothThrust * 1.4;

    for (let i = 0; i < thrusterPlumes.length; i++) {
      const p = thrusterPlumes[i];
      p.group.visible = activeFlame;
      if (!activeFlame) continue;
      const flicker = reducedMotion
        ? 1
        : 0.88 + Math.sin(elapsed * 45 + i * 2.1) * 0.12 + Math.cos(elapsed * 71 + i) * 0.08;
      const len = smoothThrust * flicker;
      p.outer.scale.set(0.85 + smoothThrust * 0.22, Math.max(0.15, len), 0.85 + smoothThrust * 0.22);
      p.inner.scale.set(0.9, Math.max(0.15, len * 1.05), 0.9);
      const pulse = (elapsed * 7.8 + i * 0.5) % 1;
      p.ring.position.y = -0.05 - pulse * 0.34 * smoothThrust;
      const rScale = 0.65 + pulse * 0.8;
      p.ring.scale.set(rScale, rScale, 1);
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
    skinMaps.bumpMap.dispose();
    skinMaps.roughnessMap.dispose();
    fabricMaps.map.dispose();
    fabricMaps.bumpMap.dispose();
    hairMaps.map.dispose();
    hairMaps.bumpMap.dispose();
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
