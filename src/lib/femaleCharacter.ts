import * as THREE from 'three';
import type {
  BrowserCharacterRig,
  CharacterAction,
  CharacterOptions,
} from './browserCharacter';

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
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.52)');
  grad.addColorStop(0.5, 'rgba(0, 0, 0, 0.2)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createJacketStripeTexture(accentHex: string, maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#141923';
  ctx.fillRect(0, 0, 256, 128);

  // Subtle diagonal technical weave
  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.lineWidth = 4;
  for (let i = -128; i < 384; i += 16) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 96, 128);
    ctx.stroke();
  }

  // Twin accent chevron stripes
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 42, 256, 16);
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillRect(0, 72, 256, 6);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Stylized Female Character ("Nova") with articulated hair ponytail,
 * sleek cropped tech-jacket, flared utility skirt trim, high-top wedge boots,
 * and a compact twin-pod aero jetpack with animated exhaust plumes.
 */
export function createFemaleCharacter(
  options: CharacterOptions = {},
  maxAnisotropy = 4,
): BrowserCharacterRig {
  const outfitHex = options.bodyColor ?? '#f1f5f9';
  const accentHex = options.accentColor ?? '#f43f5e';
  const glowHex = options.visorColor ?? '#38bdf8';
  const isSoftwareGl = Boolean(options.isSoftwareGl);

  const root = new THREE.Group();
  root.name = 'NovaCharacter';

  // PBR Material Library with crisp roughness/metalness contrast
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xe6baa4,
    roughness: 0.62,
    metalness: 0.02,
  });

  const outfitMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(outfitHex),
    roughness: 0.34,
    metalness: 0.16,
    clearcoat: 0.45,
    clearcoatRoughness: 0.25,
  });

  const suitDarkMat = new THREE.MeshStandardMaterial({
    color: 0x1a2230,
    roughness: 0.7,
    metalness: 0.28,
  });

  const hairMat = new THREE.MeshStandardMaterial({
    color: 0x251b2e,
    roughness: 0.46,
    metalness: 0.18,
  });

  const jointMetalMat = new THREE.MeshStandardMaterial({
    color: 0x7c8aa0,
    roughness: 0.22,
    metalness: 0.88,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(accentHex),
    emissive: new THREE.Color(accentHex),
    emissiveIntensity: 0.26,
    roughness: 0.3,
    metalness: 0.5,
  });

  const glowMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(glowHex),
    emissive: new THREE.Color(glowHex),
    emissiveIntensity: 1.85,
    roughness: 0.14,
    metalness: 0.15,
  });

  const eyeDarkMat = new THREE.MeshPhysicalMaterial({
    color: 0x101726,
    roughness: 0.08,
    metalness: 0.1,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
  });

  const eyeCatchMat = new THREE.MeshBasicMaterial({color: 0xffffff});

  const visorBandMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(glowHex),
    transparent: true,
    opacity: 0.58,
    roughness: 0.08,
    metalness: 0.2,
    clearcoat: 1.0,
    depthWrite: false,
  });

  let stripeTex = createJacketStripeTexture(accentHex, maxAnisotropy);
  const chestBandMat = new THREE.MeshStandardMaterial({
    map: stripeTex,
    roughness: 0.42,
    metalness: 0.45,
  });

  // Ground contact shadow plane
  const shadowTex = createContactShadowTexture();
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.6,
  });
  const shadowPlane = new THREE.Mesh(new THREE.PlaneGeometry(1.65, 1.65), shadowMat);
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.008;
  root.add(shadowPlane);

  // Body pivot at hip height so boots sit strictly flush at y = 0
  const bodyPivot = new THREE.Group();
  bodyPivot.position.y = 0.78;
  root.add(bodyPivot);

  // --- TORSO (Sculpted hourglass profile + cropped tech jacket + flared waist trim) ---
  const lowerTorsoProfile = [
    new THREE.Vector2(0.0, -0.02),
    new THREE.Vector2(0.24, 0.02),
    new THREE.Vector2(0.26, 0.1),
    new THREE.Vector2(0.21, 0.24),
    new THREE.Vector2(0.18, 0.34),
    new THREE.Vector2(0.0, 0.36),
  ];
  const lowerTorsoGeo = new THREE.LatheGeometry(lowerTorsoProfile, 26);
  lowerTorsoGeo.scale(1.06, 1.0, 0.78);
  const lowerTorso = new THREE.Mesh(lowerTorsoGeo, suitDarkMat);
  lowerTorso.castShadow = !isSoftwareGl;
  lowerTorso.receiveShadow = true;
  bodyPivot.add(lowerTorso);

  // Flared pleated utility skirt/peplum trim seated proud of pelvis (zero Z-fighting)
  const skirtProfile = [
    new THREE.Vector2(0.26, 0.11),
    new THREE.Vector2(0.31, 0.04),
    new THREE.Vector2(0.34, -0.05),
    new THREE.Vector2(0.28, -0.05),
  ];
  const skirtGeo = new THREE.LatheGeometry(skirtProfile, 24);
  skirtGeo.scale(1.08, 1.0, 0.84);
  const skirt = new THREE.Mesh(skirtGeo, outfitMat);
  skirt.castShadow = !isSoftwareGl;
  skirt.receiveShadow = true;
  bodyPivot.add(skirt);

  // Skirt hem accent trim ring
  const hemRing = new THREE.Mesh(new THREE.TorusGeometry(0.335, 0.015, 8, 28), accentMat);
  hemRing.rotation.x = Math.PI / 2;
  hemRing.scale.set(1.08, 0.84, 1);
  hemRing.position.y = -0.045;
  bodyPivot.add(hemRing);

  // Proud cinched utility belt with buckle & side hip pouch
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.235, 0.265, 0.095, 24), suitDarkMat);
  belt.scale.set(1.07, 1.0, 0.84);
  belt.position.y = 0.155;
  belt.castShadow = !isSoftwareGl;
  bodyPivot.add(belt);

  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.072, 0.048), accentMat);
  buckle.position.set(0, 0.155, 0.228);
  bodyPivot.add(buckle);

  const pouch = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 0.12), jointMetalMat);
  pouch.position.set(0.265, 0.11, 0.04);
  pouch.rotation.z = -0.15;
  bodyPivot.add(pouch);

  // Cropped sculpted upper jacket shell
  const upperTorsoProfile = [
    new THREE.Vector2(0.0, 0.3),
    new THREE.Vector2(0.21, 0.32),
    new THREE.Vector2(0.285, 0.48),
    new THREE.Vector2(0.31, 0.64),
    new THREE.Vector2(0.24, 0.78),
    new THREE.Vector2(0.13, 0.82),
    new THREE.Vector2(0.0, 0.82),
  ];
  const upperTorsoGeo = new THREE.LatheGeometry(upperTorsoProfile, 26);
  upperTorsoGeo.scale(1.04, 1.0, 0.82);
  const upperTorso = new THREE.Mesh(upperTorsoGeo, outfitMat);
  upperTorso.castShadow = !isSoftwareGl;
  upperTorso.receiveShadow = true;
  bodyPivot.add(upperTorso);

  // Subtle front contoured jacket panel & glowing zipper core
  const chestContour = new THREE.Mesh(new THREE.SphereGeometry(0.185, 18, 16), outfitMat);
  chestContour.scale.set(1.22, 0.86, 0.84);
  chestContour.position.set(0, 0.54, 0.155);
  bodyPivot.add(chestContour);

  const chestStripe = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.11, 0.04), chestBandMat);
  chestStripe.position.set(0, 0.43, 0.27);
  chestStripe.rotation.x = 0.08;
  bodyPivot.add(chestStripe);

  // High tech jacket collar with accent piping
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.18, 0.09, 20), suitDarkMat);
  collar.position.y = 0.82;
  bodyPivot.add(collar);

  const collarRim = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.018, 8, 24), accentMat);
  collarRim.rotation.x = Math.PI / 2;
  collarRim.position.y = 0.86;
  bodyPivot.add(collarRim);

  // --- SLEEK TWIN-POD AERO JETPACK (contoured wing-pack + animated plasma exhaust) ---
  const jetpackGroup = new THREE.Group();
  jetpackGroup.name = 'AeroJetpack';
  jetpackGroup.position.set(0, 0.54, -0.26);
  bodyPivot.add(jetpackGroup);

  const packCoreShape = new THREE.Shape();
  packCoreShape.moveTo(-0.13, -0.15);
  packCoreShape.lineTo(0.13, -0.15);
  packCoreShape.lineTo(0.18, 0.08);
  packCoreShape.lineTo(0.11, 0.18);
  packCoreShape.lineTo(-0.11, 0.18);
  packCoreShape.lineTo(-0.18, 0.08);
  packCoreShape.closePath();

  const packCoreGeo = new THREE.ExtrudeGeometry(packCoreShape, {
    depth: 0.09,
    bevelEnabled: true,
    bevelThickness: 0.022,
    bevelSize: 0.018,
    bevelSegments: 2,
  });
  packCoreGeo.center();
  const packCore = new THREE.Mesh(packCoreGeo, suitDarkMat);
  packCore.position.set(0, 0.02, -0.02);
  packCore.castShadow = !isSoftwareGl;
  jetpackGroup.add(packCore);

  // Glowing center reactor ring
  const coreRing = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.014, 10, 22), glowMat);
  coreRing.position.set(0, 0.03, -0.092);
  jetpackGroup.add(coreRing);

  const coreDisc = new THREE.Mesh(new THREE.CircleGeometry(0.056, 20), jointMetalMat);
  coreDisc.rotation.y = Math.PI;
  coreDisc.position.set(0, 0.03, -0.088);
  jetpackGroup.add(coreDisc);

  // Swept wing blade shape
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, -0.04);
  wingShape.lineTo(0.32, 0.12);
  wingShape.lineTo(0.28, 0.21);
  wingShape.lineTo(0.02, 0.1);
  wingShape.closePath();

  const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
    depth: 0.018,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.005,
    bevelSegments: 1,
  });
  wingGeo.center();

  const podProfile = [
    new THREE.Vector2(0.042, 0.16),
    new THREE.Vector2(0.064, 0.1),
    new THREE.Vector2(0.066, -0.08),
    new THREE.Vector2(0.044, -0.14),
    new THREE.Vector2(0.062, -0.19),
    new THREE.Vector2(0.052, -0.19),
    new THREE.Vector2(0.032, -0.13),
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
    color: new THREE.Color(glowHex),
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

  const outerFlameGeo = new THREE.ConeGeometry(0.06, 0.56, 14, 1, true);
  outerFlameGeo.translate(0, -0.28, 0);
  outerFlameGeo.rotateX(Math.PI);

  const innerFlameGeo = new THREE.ConeGeometry(0.034, 0.36, 12);
  innerFlameGeo.translate(0, -0.18, 0);
  innerFlameGeo.rotateX(Math.PI);

  const shockRingGeo = new THREE.TorusGeometry(0.054, 0.01, 8, 16);
  shockRingGeo.rotateX(Math.PI / 2);

  const thrusterPlumes: Array<{
    group: THREE.Group;
    outer: THREE.Mesh;
    inner: THREE.Mesh;
    ring: THREE.Mesh;
  }> = [];

  for (const side of [-1, 1]) {
    // Upper swept winglet
    const wing = new THREE.Mesh(wingGeo, outfitMat);
    wing.position.set(side * 0.28, 0.12, -0.05);
    if (side === -1) wing.scale.x = -1;
    wing.rotation.y = side * -0.28;
    wing.castShadow = !isSoftwareGl;
    jetpackGroup.add(wing);

    const wingEdge = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.022, 0.032), accentMat);
    wingEdge.position.set(side * 0.28, 0.17, -0.08);
    wingEdge.rotation.z = side * 0.38;
    jetpackGroup.add(wingEdge);

    // Compact twin thruster pod
    const podGroup = new THREE.Group();
    podGroup.position.set(side * 0.145, -0.02, -0.09);
    podGroup.rotation.z = side * 0.1;
    podGroup.rotation.x = 0.08;
    jetpackGroup.add(podGroup);

    const pod = new THREE.Mesh(podGeo, jointMetalMat);
    pod.castShadow = !isSoftwareGl;
    podGroup.add(pod);

    const podBand = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.01, 8, 16), accentMat);
    podBand.rotation.x = Math.PI / 2;
    podBand.position.y = 0.06;
    podGroup.add(podBand);

    const plumeGroup = new THREE.Group();
    plumeGroup.position.y = -0.185;
    plumeGroup.visible = false;
    podGroup.add(plumeGroup);

    const outer = new THREE.Mesh(outerFlameGeo, flameOuterMat);
    const inner = new THREE.Mesh(innerFlameGeo, flameCoreMat);
    const ring = new THREE.Mesh(shockRingGeo, flameRingMat);
    ring.position.y = -0.12;
    plumeGroup.add(outer, inner, ring);
    thrusterPlumes.push({group: plumeGroup, outer, inner, ring});
  }

  // --- NECK & HEAD ---
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.092, 0.16, 16), skinMat);
  neck.position.y = 0.89;
  bodyPivot.add(neck);

  const headPivot = new THREE.Group();
  headPivot.position.y = 0.96;
  bodyPivot.add(headPivot);

  // Smooth sculpted head
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.285, 26, 22), skinMat);
  head.scale.set(0.95, 1.04, 0.96);
  head.position.y = 0.28;
  head.castShadow = !isSoftwareGl;
  head.receiveShadow = true;
  headPivot.add(head);

  // Expressive eyes with iris highlight & catchlight
  const eyeGeo = new THREE.SphereGeometry(0.044, 14, 12);
  const catchGeo = new THREE.SphereGeometry(0.016, 10, 8);
  const leftEye = new THREE.Mesh(eyeGeo, eyeDarkMat);
  leftEye.scale.set(0.95, 1.25, 0.55);
  leftEye.position.set(-0.095, 0.295, 0.252);
  headPivot.add(leftEye);

  const leftCatch = new THREE.Mesh(catchGeo, eyeCatchMat);
  leftCatch.position.set(0.012, 0.015, 0.036);
  leftEye.add(leftCatch);

  const rightEye = new THREE.Mesh(eyeGeo, eyeDarkMat);
  rightEye.scale.set(0.95, 1.25, 0.55);
  rightEye.position.set(0.095, 0.295, 0.252);
  headPivot.add(rightEye);

  const rightCatch = new THREE.Mesh(catchGeo, eyeCatchMat);
  rightCatch.position.set(0.012, 0.015, 0.036);
  rightEye.add(rightCatch);

  // Subtle curved eyelashes / brows
  for (const side of [-1, 1]) {
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.016, 0.02), hairMat);
    brow.position.set(side * 0.098, 0.375, 0.242);
    brow.rotation.z = side * -0.14;
    headPivot.add(brow);
  }

  // Friendly warm smile arc
  const smile = new THREE.Mesh(
    new THREE.TorusGeometry(0.048, 0.0085, 8, 16, Math.PI * 0.78),
    accentMat,
  );
  smile.position.set(0, 0.215, 0.258);
  smile.rotation.z = Math.PI + Math.PI * 0.11;
  headPivot.add(smile);

  // Sleek hair crown & swept bangs
  const hairCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.305, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.62),
    hairMat,
  );
  hairCap.scale.set(0.98, 1.06, 1.02);
  hairCap.position.set(0, 0.29, -0.02);
  hairCap.castShadow = !isSoftwareGl;
  headPivot.add(hairCap);

  // Side framing bangs
  for (const side of [-1, 1]) {
    const bang = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.16, 6, 12), hairMat);
    bang.position.set(side * 0.215, 0.33, 0.12);
    bang.rotation.z = side * 0.22;
    bang.rotation.x = 0.24;
    headPivot.add(bang);
  }

  // Swept front fringe across upper forehead
  const fringe = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.11, 0.14), hairMat);
  fringe.position.set(0.03, 0.485, 0.19);
  fringe.rotation.z = -0.16;
  fringe.rotation.x = -0.25;
  headPivot.add(fringe);

  // Translucent cyber visor headband tucked onto forehead
  const visorBand = new THREE.Mesh(
    new THREE.CylinderGeometry(0.302, 0.296, 0.068, 28, 1, true, -Math.PI * 0.42, Math.PI * 0.84),
    visorBandMat,
  );
  visorBand.position.set(0, 0.42, 0.015);
  headPivot.add(visorBand);

  // Tech comm-headset ear pods with glowing rings
  for (const side of [-1, 1]) {
    const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.048, 16), suitDarkMat);
    pod.rotation.z = Math.PI / 2;
    pod.position.set(side * 0.285, 0.29, 0.0);
    headPivot.add(pod);

    const earGlow = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.011, 8, 18), glowMat);
    earGlow.rotation.y = Math.PI / 2;
    earGlow.position.set(side * 0.31, 0.29, 0.0);
    headPivot.add(earGlow);
  }

  // Articulated High Ponytail (reuses antennaPivot slot for dynamic secondary motion!)
  const hairPivot = new THREE.Group();
  hairPivot.position.set(0, 0.48, -0.22);
  headPivot.add(hairPivot);

  const hairTie = new THREE.Mesh(new THREE.TorusGeometry(0.072, 0.02, 8, 18), accentMat);
  hairTie.rotation.x = Math.PI / 3;
  hairPivot.add(hairTie);

  const ponyProfile = [
    new THREE.Vector2(0.0, 0.04),
    new THREE.Vector2(0.068, 0.02),
    new THREE.Vector2(0.11, -0.14),
    new THREE.Vector2(0.095, -0.34),
    new THREE.Vector2(0.048, -0.52),
    new THREE.Vector2(0.0, -0.62),
  ];
  const ponyGeo = new THREE.LatheGeometry(ponyProfile, 16);
  const ponyMain = new THREE.Mesh(ponyGeo, hairMat);
  ponyMain.position.set(0, -0.02, -0.11);
  ponyMain.rotation.x = -0.38;
  ponyMain.castShadow = !isSoftwareGl;
  hairPivot.add(ponyMain);

  // Subtle glowing accent hair strand woven into ponytail
  const ponyHighlight = new THREE.Mesh(new THREE.CapsuleGeometry(0.02, 0.34, 4, 8), glowMat);
  ponyHighlight.position.set(0.055, -0.23, -0.2);
  ponyHighlight.rotation.x = -0.38;
  ponyHighlight.rotation.z = 0.08;
  hairPivot.add(ponyHighlight);

  // --- ARMS (Slender shoulder sleeves + elbow cuffs + fingerless wrist bracers + hands) ---
  const buildArm = (side: -1 | 1) => {
    const armPivot = new THREE.Group();
    armPivot.position.set(side * 0.345, 0.72, 0);
    bodyPivot.add(armPivot);

    const shoulderCap = new THREE.Mesh(new THREE.SphereGeometry(0.095, 16, 14), outfitMat);
    shoulderCap.castShadow = !isSoftwareGl;
    armPivot.add(shoulderCap);

    const upperArm = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.056, 0.25, 14), suitDarkMat);
    upperArm.position.y = -0.145;
    upperArm.castShadow = !isSoftwareGl;
    armPivot.add(upperArm);

    const sleeveTrim = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.014, 8, 16), accentMat);
    sleeveTrim.rotation.x = Math.PI / 2;
    sleeveTrim.position.y = -0.075;
    armPivot.add(sleeveTrim);

    const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 10), skinMat);
    elbow.position.y = -0.275;
    armPivot.add(elbow);

    const forearmPivot = new THREE.Group();
    forearmPivot.position.y = -0.275;
    armPivot.add(forearmPivot);

    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.044, 0.24, 14), skinMat);
    forearm.position.y = -0.125;
    forearm.castShadow = !isSoftwareGl;
    forearmPivot.add(forearm);

    // Stylish tech wrist bracer
    const bracer = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.05, 0.095, 14), outfitMat);
    bracer.position.y = -0.19;
    forearmPivot.add(bracer);

    const wristGlow = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.009, 8, 16), glowMat);
    wristGlow.rotation.x = Math.PI / 2;
    wristGlow.position.y = -0.23;
    forearmPivot.add(wristGlow);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.058, 12, 10), suitDarkMat);
    hand.scale.set(0.88, 1.08, 0.72);
    hand.position.y = -0.28;
    forearmPivot.add(hand);

    return {armPivot, forearmPivot, hand};
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // --- LEGS (Articulated thighs + knee guards + sporty wedge hover-boots flush at y = 0) ---
  const buildLeg = (side: -1 | 1) => {
    const legPivot = new THREE.Group();
    legPivot.position.set(side * 0.145, -0.02, 0);
    bodyPivot.add(legPivot);

    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.072, 0.34, 16), suitDarkMat);
    thigh.position.y = -0.17;
    thigh.castShadow = !isSoftwareGl;
    legPivot.add(thigh);

    const thighStrap = new THREE.Mesh(new THREE.TorusGeometry(0.082, 0.012, 8, 16), accentMat);
    thighStrap.rotation.x = Math.PI / 2;
    thighStrap.position.y = -0.13;
    legPivot.add(thighStrap);

    const knee = new THREE.Mesh(new THREE.SphereGeometry(0.072, 12, 10), jointMetalMat);
    knee.position.y = -0.35;
    legPivot.add(knee);

    const calfPivot = new THREE.Group();
    calfPivot.position.y = -0.35;
    legPivot.add(calfPivot);

    const calf = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.056, 0.24, 14), suitDarkMat);
    calf.position.y = -0.12;
    calf.castShadow = !isSoftwareGl;
    calfPivot.add(calf);

    // Sporty high-top wedge boot (sole bottom strictly at y = -0.41 → world y = 0.78 - 0.02 - 0.35 - 0.41 = 0.0)
    const bootShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.084, 0.18, 16), outfitMat);
    bootShaft.position.y = -0.255;
    bootShaft.castShadow = !isSoftwareGl;
    calfPivot.add(bootShaft);

    const bootCuff = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.016, 8, 18), accentMat);
    bootCuff.rotation.x = Math.PI / 2;
    bootCuff.position.y = -0.17;
    calfPivot.add(bootCuff);

    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.148, 0.095, 0.265), outfitMat);
    foot.position.set(0, -0.35, 0.05);
    foot.castShadow = !isSoftwareGl;
    calfPivot.add(foot);

    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.156, 0.024, 0.278), suitDarkMat);
    sole.position.set(0, -0.398, 0.052);
    calfPivot.add(sole);

    const soleGlow = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.012, 0.22), glowMat);
    soleGlow.position.set(0, -0.382, 0.048);
    calfPivot.add(soleGlow);

    return {legPivot, calfPivot};
  };

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  // Real-time torso & head self-collision clearance guard
  const resolveArmClearance = (
    armPivot: THREE.Group,
    forearmPivot: THREE.Group,
    handMesh: THREE.Mesh,
    side: -1 | 1,
  ) => {
    const TORSO_CX = 0;
    const TORSO_CY = 0.42;
    const TORSO_CZ = 0.0;
    const TORSO_RX = 0.39;
    const TORSO_RY = 0.44;
    const TORSO_RZ = 0.32;
    const HEAD_R = 0.37;

    _headCenterBody.set(0, headPivot.position.y + 0.28, 0);

    for (let iter = 0; iter < 3; iter++) {
      bodyPivot.updateMatrixWorld(true);
      _bodyInvMat.copy(bodyPivot.matrixWorld).invert();

      let collided = false;
      const probes = [forearmPivot, handMesh];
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
      armPivot.rotation.z += side * 0.1;
    }
  };

  // --- Animation & Interaction State ---
  let currentAction: CharacterAction = 'idle';
  let manualJetpack = false;
  let manualThrust = 1;
  let smoothThrust = 0;
  let lookX = 0;
  let lookY = 0;
  let smoothLookX = 0;
  let smoothLookY = 0;
  let blinkTimer = 2.4;
  let blinkProgress = 0;
  let reactionTimer = 0;

  const setAction = (action: CharacterAction) => {
    currentAction = action;
  };

  const setJetpack = (active: boolean, thrust = 1) => {
    manualJetpack = active;
    manualThrust = THREE.MathUtils.clamp(thrust, 0, 1.5);
  };

  const setColors = (colors: {
    bodyColor?: string;
    accentColor?: string;
    visorColor?: string;
  }) => {
    if (colors.bodyColor) {
      outfitMat.color.set(colors.bodyColor);
    }
    if (colors.accentColor) {
      accentMat.color.set(colors.accentColor);
      accentMat.emissive.set(colors.accentColor);
      flameOuterMat.color.set(colors.accentColor);
      const nextTex = createJacketStripeTexture(colors.accentColor, maxAnisotropy);
      chestBandMat.map = nextTex;
      chestBandMat.needsUpdate = true;
      stripeTex.dispose();
      stripeTex = nextTex;
    }
    if (colors.visorColor) {
      glowMat.color.set(colors.visorColor);
      glowMat.emissive.set(colors.visorColor);
      visorBandMat.color.set(colors.visorColor);
      flameCoreMat.color.set(colors.visorColor);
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
      blinkProgress += dt * 7.5;
      if (blinkProgress >= Math.PI) {
        blinkProgress = 0;
        blinkTimer = 2.2 + (Math.sin(elapsed * 11.3) * 0.5 + 0.5) * 3.0;
      }
    }
    const eyeScaleY = blinkProgress > 0 ? Math.max(0.12, Math.cos(blinkProgress * 0.5)) : 1;
    leftEye.scale.y = 1.25 * eyeScaleY;
    rightEye.scale.y = 1.25 * eyeScaleY;

    const activeAnim: CharacterAction = reactionTimer > 0.35 ? 'wave' : currentAction;

    // Right-handed Z convention: left arm outward = -Z, right arm outward = +Z
    let bodyY = 0.78;
    let bodyRotY = 0;
    let bodyRotX = 0;
    let bodyRotZ = 0;

    let headRotY = smoothLookX * 0.42;
    let headRotX = smoothLookY * 0.22;
    let headRotZ = 0;

    let lArmX = 0;
    let lArmZ = -0.2;
    let lForeX = -0.22;
    let lForeZ = 0;

    let rArmX = 0;
    let rArmZ = 0.2;
    let rForeX = -0.22;
    let rForeZ = 0;

    let lLegX = 0;
    let lCalfX = 0;
    let rLegX = 0;
    let rCalfX = 0;

    let hairLagX = 0;
    let hairLagZ = 0;
    let targetThrust = manualJetpack ? manualThrust : 0;

    if (activeAnim === 'idle') {
      const breathe = Math.sin(elapsed * 2.1) * motionScale;
      bodyY = 0.78 + breathe * 0.02;
      bodyRotY = Math.sin(elapsed * 0.8) * 0.08 * motionScale;
      bodyRotZ = Math.sin(elapsed * 1.05) * 0.03 * motionScale;
      lArmZ = -0.2 - Math.abs(breathe) * 0.03;
      rArmZ = 0.2 + Math.abs(breathe) * 0.03;
      lForeX = -0.28;
      rForeX = -0.28;
      headRotZ = -Math.sin(elapsed * 1.05) * 0.045 * motionScale;
      hairLagZ = Math.sin(elapsed * 1.8) * 0.09 * motionScale;
    } else if (activeAnim === 'wave') {
      const waveT = elapsed * 8.8;
      bodyY = 0.78 + Math.abs(Math.sin(elapsed * 3.6)) * 0.03 * motionScale;
      bodyRotZ = -0.06 * motionScale;
      bodyRotY = -0.1 * motionScale;

      rArmZ = 2.02;
      rArmX = -0.16;
      rForeX = -0.12;
      rForeZ = 0.5 + Math.sin(waveT) * 0.42 * motionScale;

      lArmZ = -0.28;
      lArmX = 0.08;
      lForeX = -0.32;

      headRotZ = 0.1 * motionScale;
      headRotY += 0.08 * motionScale;
      hairLagZ = -0.12 * motionScale + Math.sin(waveT * 0.5) * 0.06;
    } else if (activeAnim === 'walk') {
      const w = elapsed * 6.0;
      bodyY = 0.78 + Math.abs(Math.sin(w)) * 0.048 * motionScale;
      bodyRotX = 0.06 * motionScale;
      bodyRotY = Math.sin(w) * 0.11 * motionScale;
      bodyRotZ = Math.sin(w) * 0.05 * motionScale;

      lLegX = -Math.sin(w) * 0.5 * motionScale;
      rLegX = Math.sin(w) * 0.5 * motionScale;
      lCalfX = Math.max(0, Math.sin(w + 0.5)) * 0.44 * motionScale;
      rCalfX = Math.max(0, -Math.sin(w + 0.5)) * 0.44 * motionScale;

      lArmX = Math.sin(w) * 0.45 * motionScale;
      rArmX = -Math.sin(w) * 0.45 * motionScale;
      lArmZ = -0.22;
      rArmZ = 0.22;
      lForeX = -0.45 - Math.max(0, -Math.sin(w)) * 0.22 * motionScale;
      rForeX = -0.45 - Math.max(0, Math.sin(w)) * 0.22 * motionScale;

      hairLagX = -0.14 * motionScale;
      hairLagZ = Math.sin(w) * 0.14 * motionScale;
    } else if (activeAnim === 'run') {
      const r = elapsed * 10.8;
      bodyY = 0.78 + Math.abs(Math.sin(r)) * 0.13 * motionScale;
      bodyRotX = 0.24 * motionScale;
      bodyRotY = Math.sin(r) * 0.15 * motionScale;

      lLegX = -Math.sin(r) * 0.88 * motionScale;
      rLegX = Math.sin(r) * 0.88 * motionScale;
      lCalfX = Math.max(0, Math.sin(r + 0.65)) * 0.96 * motionScale;
      rCalfX = Math.max(0, -Math.sin(r + 0.65)) * 0.96 * motionScale;

      lArmX = Math.sin(r) * 0.9 * motionScale;
      rArmX = -Math.sin(r) * 0.9 * motionScale;
      lArmZ = -0.26;
      rArmZ = 0.26;
      lForeX = -1.18;
      rForeX = -1.18;

      headRotX -= 0.16 * motionScale;
      hairLagX = -0.48 * motionScale;
      hairLagZ = Math.sin(r) * 0.2 * motionScale;
    } else if (activeAnim === 'jump') {
      const j = (elapsed * 3.0) % (Math.PI * 2);
      const hop = Math.max(0, Math.sin(j));
      const ascending = hop > 0.05 && Math.cos(j) > -0.15;
      bodyY = 0.78 + hop * 0.62 * motionScale;
      bodyRotX = hop * 0.06 * motionScale;

      if (ascending) {
        targetThrust = Math.max(targetThrust, 0.72 * hop + 0.2);
      }

      lArmZ = -0.24 - hop * 0.15 * motionScale;
      rArmZ = 0.24 + hop * 0.15 * motionScale;
      lArmX = hop * 0.16 * motionScale;
      rArmX = hop * 0.16 * motionScale;
      lForeX = -0.28 - hop * 0.18 * motionScale;
      rForeX = -0.28 - hop * 0.18 * motionScale;

      lLegX = -hop * 0.34 * motionScale;
      lCalfX = hop * 0.56 * motionScale;
      rLegX = hop * 0.16 * motionScale;
      rCalfX = hop * 0.32 * motionScale;
      hairLagX = -hop * 0.35 * motionScale;
    } else if (activeAnim === 'fly') {
      const hover = Math.sin(elapsed * 3.2) * motionScale;
      const sway = Math.sin(elapsed * 2.0) * motionScale;
      bodyY = 1.28 + hover * 0.14;
      bodyRotX = (0.3 + Math.sin(elapsed * 2.3) * 0.04) * motionScale;
      bodyRotZ = sway * 0.08;
      bodyRotY = sway * 0.06;

      targetThrust = Math.max(targetThrust, 1.0);

      lArmZ = -0.46 - Math.abs(hover) * 0.05;
      rArmZ = 0.46 + Math.abs(hover) * 0.05;
      lArmX = 0.34;
      rArmX = 0.34;
      lForeX = -0.22;
      rForeX = -0.22;

      lLegX = 0.26 + Math.sin(elapsed * 3.9) * 0.08 * motionScale;
      lCalfX = 0.38;
      rLegX = 0.16 - Math.sin(elapsed * 3.9) * 0.08 * motionScale;
      rCalfX = 0.54;

      headRotX -= 0.22 * motionScale;
      hairLagX = -0.62 * motionScale;
      hairLagZ = Math.sin(elapsed * 4.5) * 0.16 * motionScale;
    } else if (activeAnim === 'dance') {
      const d = elapsed * 5.8;
      bodyY = 0.78 + Math.abs(Math.sin(d)) * 0.1 * motionScale;
      bodyRotY = Math.sin(d * 0.5) * 0.4 * motionScale;
      bodyRotZ = Math.sin(d * 0.5) * 0.12 * motionScale;

      lArmZ = -0.78 - Math.max(0, Math.sin(d)) * 1.12 * motionScale;
      rArmZ = 0.78 + Math.max(0, -Math.sin(d)) * 1.12 * motionScale;
      lArmX = -0.22 * motionScale;
      rArmX = -0.22 * motionScale;
      lForeZ = -0.35 + Math.cos(d) * 0.3 * motionScale;
      rForeZ = 0.35 - Math.cos(d) * 0.3 * motionScale;
      lForeX = -0.28;
      rForeX = -0.28;

      lLegX = -Math.sin(d) * 0.24 * motionScale;
      lCalfX = Math.max(0, Math.sin(d)) * 0.34 * motionScale;
      rLegX = Math.sin(d) * 0.24 * motionScale;
      rCalfX = Math.max(0, -Math.sin(d)) * 0.34 * motionScale;
      headRotZ = -Math.sin(d * 0.5) * 0.14 * motionScale;
      hairLagZ = -Math.sin(d * 0.5) * 0.28 * motionScale;
      hairLagX = -Math.abs(Math.sin(d)) * 0.16 * motionScale;
    }

    if (reactionTimer > 0.9 && !reducedMotion) {
      const t = (reactionTimer - 0.9) / 0.5;
      bodyY += Math.sin(t * Math.PI) * 0.28;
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
    leftArm.forearmPivot.rotation.z = THREE.MathUtils.damp(leftArm.forearmPivot.rotation.z, lForeZ, 14, dt);

    rightArm.armPivot.rotation.x = THREE.MathUtils.damp(rightArm.armPivot.rotation.x, rArmX, 12, dt);
    rightArm.armPivot.rotation.z = THREE.MathUtils.damp(rightArm.armPivot.rotation.z, rArmZ, 12, dt);
    rightArm.forearmPivot.rotation.x = THREE.MathUtils.damp(rightArm.forearmPivot.rotation.x, rForeX, 14, dt);
    rightArm.forearmPivot.rotation.z = THREE.MathUtils.damp(rightArm.forearmPivot.rotation.z, rForeZ, 14, dt);

    leftLeg.legPivot.rotation.x = THREE.MathUtils.damp(leftLeg.legPivot.rotation.x, lLegX, 12, dt);
    leftLeg.calfPivot.rotation.x = THREE.MathUtils.damp(leftLeg.calfPivot.rotation.x, lCalfX, 14, dt);
    rightLeg.legPivot.rotation.x = THREE.MathUtils.damp(rightLeg.legPivot.rotation.x, rLegX, 12, dt);
    rightLeg.calfPivot.rotation.x = THREE.MathUtils.damp(rightLeg.calfPivot.rotation.x, rCalfX, 14, dt);

    resolveArmClearance(leftArm.armPivot, leftArm.forearmPivot, leftArm.hand, -1);
    resolveArmClearance(rightArm.armPivot, rightArm.forearmPivot, rightArm.hand, 1);

    // Ponytail secondary lag/bounce
    hairPivot.rotation.x = THREE.MathUtils.damp(hairPivot.rotation.x, hairLagX, 9, dt);
    hairPivot.rotation.z = THREE.MathUtils.damp(hairPivot.rotation.z, hairLagZ, 9, dt);

    // Ground shadow tracks lift smoothly
    const lift = Math.max(0, bodyPivot.position.y - 0.78);
    const sScale = Math.max(0.48, 1 - lift * 0.42);
    shadowPlane.scale.set(sScale, sScale, 1);
    shadowMat.opacity = Math.max(0.18, 0.6 - lift * 0.4);

    // Smooth jetpack exhaust flame & core response
    smoothThrust = THREE.MathUtils.damp(smoothThrust, targetThrust, 14, dt);
    const activeFlame = smoothThrust > 0.03;
    flameOuterMat.opacity = activeFlame ? Math.min(0.88, smoothThrust * 0.78) : 0;
    flameCoreMat.opacity = activeFlame ? Math.min(0.95, smoothThrust * 0.92) : 0;
    flameRingMat.opacity = activeFlame ? Math.min(0.9, smoothThrust * 0.8) : 0;
    glowMat.emissiveIntensity = 1.65 + smoothThrust * 1.4;

    for (let i = 0; i < thrusterPlumes.length; i++) {
      const p = thrusterPlumes[i];
      p.group.visible = activeFlame;
      if (!activeFlame) continue;
      const flicker = reducedMotion
        ? 1
        : 0.88 + Math.sin(elapsed * 45 + i * 2.1) * 0.12 + Math.cos(elapsed * 71 + i) * 0.08;
      const len = smoothThrust * flicker;
      p.outer.scale.set(0.85 + smoothThrust * 0.25, Math.max(0.15, len), 0.85 + smoothThrust * 0.25);
      p.inner.scale.set(0.9, Math.max(0.15, len * 1.05), 0.9);
      const pulse = (elapsed * 7.8 + i * 0.5) % 1;
      p.ring.position.y = -0.06 - pulse * 0.38 * smoothThrust;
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
    stripeTex.dispose();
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
    setColors,
    setLookTarget,
    triggerReaction,
    update,
    dispose,
  };
}
