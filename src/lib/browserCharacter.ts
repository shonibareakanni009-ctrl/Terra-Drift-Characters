import * as THREE from 'three';
import {
  computeBiomechStride,
  createArticulatedHand,
  updateArticulatedHand,
} from './characterKinematics';

export type CharacterAction = 'idle' | 'wave' | 'walk' | 'run' | 'jump' | 'dance' | 'fly';

export interface CharacterOptions {
  bodyColor?: string;
  accentColor?: string;
  visorColor?: string;
  skinColor?: string;
  showJetpack?: boolean;
  isSoftwareGl?: boolean;
}

export interface BrowserCharacterRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  headPivot: THREE.Group;
  jetpackGroup: THREE.Group;
  leftArmPivot: THREE.Group;
  leftForearmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  rightForearmPivot: THREE.Group;
  leftLegPivot: THREE.Group;
  leftCalfPivot: THREE.Group;
  rightLegPivot: THREE.Group;
  rightCalfPivot: THREE.Group;
  antennaPivot: THREE.Group;
  leftEye: THREE.Mesh;
  rightEye: THREE.Mesh;
  shadowPlane: THREE.Mesh;
  setAction: (action: CharacterAction) => void;
  getAction: () => CharacterAction;
  setJetpack: (active: boolean, thrust?: number) => void;
  setJetpackVisible: (visible: boolean) => void;
  setColors: (colors: {
    bodyColor?: string;
    accentColor?: string;
    visorColor?: string;
    skinColor?: string;
  }) => void;
  setLookTarget: (nx: number, ny: number) => void;
  triggerReaction: () => void;
  update: (delta: number, elapsed: number, reducedMotion?: boolean) => void;
  dispose: () => void;
}

// Pre-allocated collision math helpers (zero per-frame GC)
const _bodyInvMat = new THREE.Matrix4();
const _probeWorld = new THREE.Vector3();
const _probeBody = new THREE.Vector3();
const _headCenterBody = new THREE.Vector3();

function createChestEmblemTexture(accentHex: string, maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#181e28';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle brushed horizontal grain
  for (let y = 0; y < 256; y += 2) {
    const shade = 22 + Math.floor(Math.sin(y * 0.4) * 5);
    ctx.fillStyle = `rgba(${shade + 10}, ${shade + 14}, ${shade + 22}, 0.4)`;
    ctx.fillRect(0, y, 256, 1);
  }

  // Outer technical ring
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(128, 128, 92, 0, Math.PI * 2);
  ctx.stroke();

  // Inner compass diamond emblem
  ctx.fillStyle = accentHex;
  ctx.beginPath();
  ctx.moveTo(128, 56);
  ctx.lineTo(176, 128);
  ctx.lineTo(128, 200);
  ctx.lineTo(80, 128);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#0f141c';
  ctx.beginPath();
  ctx.arc(128, 128, 22, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(128, 128, 8, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 10, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.55)');
  grad.addColorStop(0.5, 'rgba(0, 0, 0, 0.22)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createBrowserCharacter(
  options: CharacterOptions = {},
  maxAnisotropy = 4,
): BrowserCharacterRig {
  const bodyHex = options.bodyColor ?? '#e2e8f0';
  const accentHex = options.accentColor ?? '#f59e0b';
  const visorHex = options.visorColor ?? '#38bdf8';
  const isSoftwareGl = Boolean(options.isSoftwareGl);

  const root = new THREE.Group();
  root.name = 'TerraBrowserCharacter';

  // Materials with clear roughness/metalness contrast between adjacent parts
  const shellMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(bodyHex),
    roughness: 0.28,
    metalness: 0.22,
    clearcoat: 0.65,
    clearcoatRoughness: 0.18,
  });

  const trimDarkMat = new THREE.MeshStandardMaterial({
    color: 0x1e2530,
    roughness: 0.68,
    metalness: 0.35,
  });

  const jointMetalMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    roughness: 0.24,
    metalness: 0.88,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(accentHex),
    emissive: new THREE.Color(accentHex),
    emissiveIntensity: 0.32,
    roughness: 0.3,
    metalness: 0.55,
  });

  const visorMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b1220,
    roughness: 0.14,
    metalness: 0.1,
    clearcoat: 0.9,
    clearcoatRoughness: 0.08,
    ior: 1.48,
  });

  const eyeMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(visorHex),
    emissive: new THREE.Color(visorHex),
    emissiveIntensity: 2.0,
    roughness: 0.12,
    metalness: 0.2,
  });

  let emblemTex = createChestEmblemTexture(accentHex, maxAnisotropy);
  const chestPlateMat = new THREE.MeshStandardMaterial({
    map: emblemTex,
    roughness: 0.42,
    metalness: 0.6,
  });

  // Ground contact shadow plane
  const shadowTex = createContactShadowTexture();
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.65,
  });
  const shadowPlane = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 1.75), shadowMat);
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.008;
  root.add(shadowPlane);

  // Body hierarchy pivot (sits at hip height so boot soles rest flush at y = 0)
  const bodyPivot = new THREE.Group();
  bodyPivot.position.y = 0.72;
  root.add(bodyPivot);

  // --- TORSO (Composite: Lathe chassis + clean proud belt + chest plate + collar + backpack) ---
  const torsoProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.24, 0.02),
    new THREE.Vector2(0.3, 0.14),
    new THREE.Vector2(0.38, 0.42),
    new THREE.Vector2(0.4, 0.68),
    new THREE.Vector2(0.32, 0.84),
    new THREE.Vector2(0.18, 0.88),
    new THREE.Vector2(0.0, 0.88),
  ];
  const torsoGeo = new THREE.LatheGeometry(torsoProfile, 28);
  torsoGeo.scale(1.04, 1.0, 0.8);
  const torso = new THREE.Mesh(torsoGeo, shellMat);
  torso.castShadow = !isSoftwareGl;
  torso.receiveShadow = true;
  bodyPivot.add(torso);

  // Proud waist belt collar (clean radial clearance over torso base — zero Z-fighting)
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.338, 0.305, 0.14, 28), trimDarkMat);
  belt.scale.set(1.06, 1, 0.85);
  belt.position.y = 0.075;
  belt.castShadow = !isSoftwareGl;
  bodyPivot.add(belt);

  // Subtle metallic lower hip trim ring under the belt
  const hipRing = new THREE.Mesh(new THREE.TorusGeometry(0.285, 0.018, 8, 28), jointMetalMat);
  hipRing.rotation.x = Math.PI / 2;
  hipRing.scale.set(1.05, 0.84, 1);
  hipRing.position.y = 0.01;
  bodyPivot.add(hipRing);

  // Belt buckle accent (sits cleanly outside the proud belt front face)
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.095, 0.055), accentMat);
  buckle.position.set(0, 0.078, 0.278);
  bodyPivot.add(buckle);

  // Chest beveled core housing with emblem texture
  const plateShape = new THREE.Shape();
  plateShape.moveTo(-0.18, -0.17);
  plateShape.lineTo(0.18, -0.17);
  plateShape.lineTo(0.22, 0.08);
  plateShape.lineTo(0.13, 0.18);
  plateShape.lineTo(-0.13, 0.18);
  plateShape.lineTo(-0.22, 0.08);
  plateShape.closePath();

  const plateGeo = new THREE.ExtrudeGeometry(plateShape, {
    depth: 0.08,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.02,
    bevelSegments: 2,
  });
  plateGeo.center();
  const chestCore = new THREE.Mesh(plateGeo, trimDarkMat);
  chestCore.position.set(0, 0.52, 0.275);
  chestCore.castShadow = !isSoftwareGl;
  bodyPivot.add(chestCore);

  const emblemDisc = new THREE.Mesh(new THREE.CircleGeometry(0.135, 24), chestPlateMat);
  emblemDisc.position.set(0, 0.52, 0.348);
  bodyPivot.add(emblemDisc);

  const emblemRing = new THREE.Mesh(new THREE.TorusGeometry(0.142, 0.016, 10, 28), jointMetalMat);
  emblemRing.position.set(0, 0.52, 0.344);
  bodyPivot.add(emblemRing);

  // Shoulder collar trim ring
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.032, 10, 24), accentMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.85;
  bodyPivot.add(collar);

  // --- COMPOSITE JETPACK (beveled hull + winglets + twin fuel tanks + bell nozzles + animated plasma plumes) ---
  const jetpackGroup = new THREE.Group();
  jetpackGroup.name = 'Jetpack';
  jetpackGroup.position.set(0, 0.52, -0.32);
  bodyPivot.add(jetpackGroup);

  // Main beveled armor chassis
  const packShape = new THREE.Shape();
  packShape.moveTo(-0.2, -0.22);
  packShape.lineTo(0.2, -0.22);
  packShape.lineTo(0.25, 0.08);
  packShape.lineTo(0.18, 0.23);
  packShape.lineTo(-0.18, 0.23);
  packShape.lineTo(-0.25, 0.08);
  packShape.closePath();

  const packGeo = new THREE.ExtrudeGeometry(packShape, {
    depth: 0.14,
    bevelEnabled: true,
    bevelThickness: 0.028,
    bevelSize: 0.022,
    bevelSegments: 2,
  });
  packGeo.center();
  const packBody = new THREE.Mesh(packGeo, trimDarkMat);
  packBody.position.set(0, 0.02, -0.02);
  packBody.castShadow = !isSoftwareGl;
  packBody.receiveShadow = true;
  jetpackGroup.add(packBody);

  // Top intake shroud cap (accent finish)
  const packCap = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.07, 0.16), accentMat);
  packCap.position.set(0, 0.275, -0.02);
  packCap.castShadow = !isSoftwareGl;
  jetpackGroup.add(packCap);

  // Central power core housing & glowing fuel bar
  const coreHousing = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.26, 0.06), jointMetalMat);
  coreHousing.position.set(0, 0.03, -0.115);
  jetpackGroup.add(coreHousing);

  const jetpackGlowMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(visorHex),
    emissive: new THREE.Color(visorHex),
    emissiveIntensity: 1.6,
    roughness: 0.18,
    metalness: 0.1,
  });
  const fuelStrip = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.19, 0.028), jetpackGlowMat);
  fuelStrip.position.set(0, 0.03, -0.145);
  jetpackGroup.add(fuelStrip);

  // Upper harness brackets tying jetpack cleanly to back shoulders
  for (const side of [-1, 1]) {
    const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.07, 0.16), jointMetalMat);
    bracket.position.set(side * 0.14, 0.22, 0.08);
    jetpackGroup.add(bracket);
  }

  // Swept aerodynamic stabilizer fin geometry (shared by left & right)
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, -0.08);
  wingShape.lineTo(0.24, -0.17);
  wingShape.lineTo(0.28, -0.07);
  wingShape.lineTo(0.04, 0.14);
  wingShape.closePath();

  const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
    depth: 0.022,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.006,
    bevelSegments: 1,
  });
  wingGeo.center();

  // Converging-diverging rocket bell nozzle profile (LatheGeometry)
  const nozzleProfile = [
    new THREE.Vector2(0.056, 0.08),
    new THREE.Vector2(0.05, 0.045),
    new THREE.Vector2(0.042, 0.015),
    new THREE.Vector2(0.068, -0.045),
    new THREE.Vector2(0.084, -0.105),
    new THREE.Vector2(0.072, -0.105),
    new THREE.Vector2(0.036, 0.01),
  ];
  const nozzleGeo = new THREE.LatheGeometry(nozzleProfile, 18);

  // Domed fuel canister profile (LatheGeometry)
  const tankProfile = [
    new THREE.Vector2(0.0, -0.19),
    new THREE.Vector2(0.078, -0.18),
    new THREE.Vector2(0.082, -0.14),
    new THREE.Vector2(0.082, 0.14),
    new THREE.Vector2(0.072, 0.195),
    new THREE.Vector2(0.044, 0.225),
    new THREE.Vector2(0.0, 0.232),
  ];
  const tankGeo = new THREE.LatheGeometry(tankProfile, 18);

  // Exhaust plume materials (outer plasma sheath + bright white-cyan core)
  const flameOuterMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(accentHex),
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const flameCoreMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(visorHex),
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

  // Plume cone geometries pivoted at top (y = 0) so scaling Y extends strictly downward
  const outerFlameGeo = new THREE.ConeGeometry(0.078, 0.62, 16, 1, true);
  outerFlameGeo.translate(0, -0.31, 0);
  outerFlameGeo.rotateX(Math.PI);

  const innerFlameGeo = new THREE.ConeGeometry(0.045, 0.4, 14);
  innerFlameGeo.translate(0, -0.2, 0);
  innerFlameGeo.rotateX(Math.PI);

  const nozzleGlowGeo = new THREE.CircleGeometry(0.06, 16);
  nozzleGlowGeo.rotateX(Math.PI / 2);

  const shockRingGeo = new THREE.TorusGeometry(0.068, 0.012, 8, 18);
  shockRingGeo.rotateX(Math.PI / 2);

  const thrusterPlumes: Array<{
    group: THREE.Group;
    outer: THREE.Mesh;
    inner: THREE.Mesh;
    ring: THREE.Mesh;
    glow: THREE.Mesh;
  }> = [];

  for (const side of [-1, 1]) {
    // Swept stabilizer winglet
    const wing = new THREE.Mesh(wingGeo, shellMat);
    wing.position.set(side * 0.35, 0.06, -0.05);
    if (side === -1) {
      wing.scale.x = -1;
    }
    wing.rotation.y = side * -0.24;
    wing.castShadow = !isSoftwareGl;
    jetpackGroup.add(wing);

    const wingTip = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.14, 0.05), accentMat);
    wingTip.position.set(side * 0.47, 0.01, -0.075);
    wingTip.rotation.z = side * -0.28;
    jetpackGroup.add(wingTip);

    // Side thruster tank assembly
    const tank = new THREE.Mesh(tankGeo, jointMetalMat);
    tank.position.set(side * 0.165, 0.02, -0.145);
    tank.castShadow = !isSoftwareGl;
    jetpackGroup.add(tank);

    // Retaining strap bands around each fuel canister
    for (const bandY of [-0.08, 0.1]) {
      const band = new THREE.Mesh(
        new THREE.TorusGeometry(0.085, 0.012, 8, 18),
        trimDarkMat,
      );
      band.rotation.x = Math.PI / 2;
      band.position.set(side * 0.165, bandY, -0.145);
      jetpackGroup.add(band);
    }

    // Accent nose tip ring on top of each canister
    const capRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.052, 0.011, 8, 16),
      accentMat,
    );
    capRing.rotation.x = Math.PI / 2;
    capRing.position.set(side * 0.165, 0.22, -0.145);
    jetpackGroup.add(capRing);

    // Flared rocket bell nozzle angled slightly outward for iconic silhouette
    const nozzleGroup = new THREE.Group();
    nozzleGroup.position.set(side * 0.165, -0.175, -0.145);
    nozzleGroup.rotation.z = side * 0.09;
    nozzleGroup.rotation.x = 0.08;
    jetpackGroup.add(nozzleGroup);

    const nozzle = new THREE.Mesh(nozzleGeo, trimDarkMat);
    nozzle.castShadow = !isSoftwareGl;
    nozzleGroup.add(nozzle);

    const nozzleRim = new THREE.Mesh(
      new THREE.TorusGeometry(0.082, 0.01, 8, 18),
      accentMat,
    );
    nozzleRim.rotation.x = Math.PI / 2;
    nozzleRim.position.y = -0.1;
    nozzleGroup.add(nozzleRim);

    // Animated thruster flame assembly mounted directly inside the bell rim
    const plumeGroup = new THREE.Group();
    plumeGroup.position.y = -0.095;
    plumeGroup.visible = false;
    nozzleGroup.add(plumeGroup);

    const outer = new THREE.Mesh(outerFlameGeo, flameOuterMat);
    const inner = new THREE.Mesh(innerFlameGeo, flameCoreMat);
    const glow = new THREE.Mesh(nozzleGlowGeo, flameRingMat);
    glow.position.y = 0.01;
    const ring = new THREE.Mesh(shockRingGeo, flameRingMat);
    ring.position.y = -0.14;

    plumeGroup.add(outer, inner, glow, ring);
    thrusterPlumes.push({group: plumeGroup, outer, inner, ring, glow});
  }


  // --- NECK & HEAD ---
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.18, 16), jointMetalMat);
  neck.position.y = 0.94;
  bodyPivot.add(neck);

  const headPivot = new THREE.Group();
  headPivot.position.y = 1.03;
  bodyPivot.add(headPivot);

  // Rounded squircle helmet shell
  const helmetShape = new THREE.BoxGeometry(0.76, 0.58, 0.62, 6, 6, 6);
  const hPos = helmetShape.attributes.position;
  for (let i = 0; i < hPos.count; i++) {
    const vx = hPos.getX(i);
    const vy = hPos.getY(i);
    const vz = hPos.getZ(i);
    const nx = vx / 0.38;
    const ny = vy / 0.29;
    const nz = vz / 0.31;
    const r = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (r > 0.001) {
      const blend = 0.34;
      const targetR = Math.pow(
        Math.pow(Math.abs(nx), 4) + Math.pow(Math.abs(ny), 4) + Math.pow(Math.abs(nz), 4),
        0.25,
      );
      const scale = THREE.MathUtils.lerp(1, 1 / Math.max(0.85, targetR), blend);
      hPos.setXYZ(i, vx * scale, vy * scale, vz * scale);
    }
  }
  helmetShape.computeVertexNormals();
  const helmet = new THREE.Mesh(helmetShape, shellMat);
  helmet.position.y = 0.29;
  helmet.castShadow = !isSoftwareGl;
  helmet.receiveShadow = true;
  headPivot.add(helmet);

  // Top head crest stripe
  const crest = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.045, 0.42), accentMat);
  crest.position.set(0, 0.585, -0.02);
  headPivot.add(crest);

  // Smooth curved glossy visor faceplate
  const visorGeo = new THREE.CylinderGeometry(
    0.345,
    0.335,
    0.34,
    32,
    1,
    false,
    -Math.PI * 0.36,
    Math.PI * 0.72,
  );
  visorGeo.scale(1.06, 1, 0.62);
  const visor = new THREE.Mesh(visorGeo, visorMat);
  visor.position.set(0, 0.29, 0.145);
  headPivot.add(visor);

  // Expressive glowing oval eyes inside visor
  const eyeGeo = new THREE.CapsuleGeometry(0.042, 0.075, 6, 12);
  const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
  leftEye.position.set(-0.125, 0.3, 0.362);
  headPivot.add(leftEye);

  const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
  rightEye.position.set(0.125, 0.3, 0.362);
  headPivot.add(rightEye);

  // Tiny cheerful smile arc below eyes
  const smileCurve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(-0.06, 0.21, 0.368),
    new THREE.Vector3(0, 0.185, 0.375),
    new THREE.Vector3(0.06, 0.21, 0.368),
  );
  const smileMesh = new THREE.Mesh(new THREE.TubeGeometry(smileCurve, 12, 0.0085, 6, false), eyeMat);
  headPivot.add(smileMesh);

  // Ear sensor pods
  for (const side of [-1, 1]) {
    const earRing = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.09, 18), trimDarkMat);
    earRing.rotation.z = Math.PI / 2;
    earRing.position.set(side * 0.4, 0.29, 0);
    earRing.castShadow = !isSoftwareGl;
    headPivot.add(earRing);

    const earGlow = new THREE.Mesh(new THREE.TorusGeometry(0.082, 0.015, 8, 18), accentMat);
    earGlow.rotation.y = Math.PI / 2;
    earGlow.position.set(side * 0.445, 0.29, 0);
    headPivot.add(earGlow);
  }

  // Spring antenna on top-right ear side
  const antennaPivot = new THREE.Group();
  antennaPivot.position.set(0.26, 0.56, -0.06);
  headPivot.add(antennaPivot);

  const antBase = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.044, 0.06, 10), jointMetalMat);
  antBase.position.y = 0.03;
  antennaPivot.add(antBase);

  const antStem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.26, 8), jointMetalMat);
  antStem.position.y = 0.18;
  antennaPivot.add(antStem);

  const antTip = new THREE.Mesh(new THREE.SphereGeometry(0.046, 14, 12), accentMat);
  antTip.position.y = 0.32;
  antennaPivot.add(antTip);

  // --- ARMS (Right-handed Z convention: +Z rotates right arm OUT, -Z rotates left arm OUT) ---
  const buildArm = (side: -1 | 1) => {
    const armPivot = new THREE.Group();
    // Generous shoulder offset so arm clears the torso shell naturally at rest
    armPivot.position.set(side * 0.515, 0.72, 0);
    bodyPivot.add(armPivot);

    const shoulderBall = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 12), jointMetalMat);
    armPivot.add(shoulderBall);

    // Pauldron cap tilted slightly outward over the upper deltoid
    const pauldron = new THREE.Mesh(
      new THREE.SphereGeometry(0.132, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
      shellMat,
    );
    pauldron.position.set(side * 0.018, 0.025, 0);
    pauldron.rotation.z = side * -0.25;
    pauldron.castShadow = !isSoftwareGl;
    armPivot.add(pauldron);

    const upperArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.072, 0.18, 6, 12), trimDarkMat);
    upperArm.position.y = -0.18;
    upperArm.castShadow = !isSoftwareGl;
    armPivot.add(upperArm);

    const forearmPivot = new THREE.Group();
    forearmPivot.position.y = -0.34;
    armPivot.add(forearmPivot);

    const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.074, 12, 10), jointMetalMat);
    forearmPivot.add(elbow);

    const gauntlet = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.074, 0.28, 14), shellMat);
    gauntlet.position.y = -0.15;
    gauntlet.castShadow = !isSoftwareGl;
    forearmPivot.add(gauntlet);

    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.082, 0.014, 8, 18), accentMat);
    cuff.rotation.x = Math.PI / 2;
    cuff.position.y = -0.27;
    forearmPivot.add(cuff);

    const hand = createArticulatedHand({
      side,
      skinOrPalmMat: trimDarkMat,
      knuckleMat: jointMetalMat,
      tipMat: accentMat,
      scale: 1.15,
      isMech: true,
    });
    hand.wristPivot.position.y = -0.295;
    forearmPivot.add(hand.wristPivot);

    return {armPivot, forearmPivot, hand};
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // --- LEGS & BOOTS (Articulated Hip + Thigh + Knee/Calf + Boot resting flush at y = 0) ---
  const buildLeg = (side: -1 | 1) => {
    const legPivot = new THREE.Group();
    legPivot.position.set(side * 0.18, 0.0, 0);
    bodyPivot.add(legPivot);

    const hipJoint = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 10), jointMetalMat);
    legPivot.add(hipJoint);

    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.086, 0.17, 6, 12), trimDarkMat);
    thigh.position.y = -0.185;
    thigh.castShadow = !isSoftwareGl;
    legPivot.add(thigh);

    // Separate calf pivot at knee so running/walking bends knees naturally
    const calfPivot = new THREE.Group();
    calfPivot.position.set(0, -0.355, 0);
    legPivot.add(calfPivot);

    const kneeBall = new THREE.Mesh(new THREE.SphereGeometry(0.076, 10, 8), jointMetalMat);
    calfPivot.add(kneeBall);

    const kneePad = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.088, 0.095), accentMat);
    kneePad.position.set(0, 0, 0.072);
    calfPivot.add(kneePad);

    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.096, 0.11, 0.23, 14), shellMat);
    shin.position.y = -0.115;
    shin.castShadow = !isSoftwareGl;
    calfPivot.add(shin);

    // Articulated ankle pivot so armored boots flex heel-to-toe during walk/run/jump/fly
    const anklePivot = new THREE.Group();
    anklePivot.position.set(0, -0.22, 0);
    calfPivot.add(anklePivot);

    // Boot (sole sits at -0.145 in anklePivot => -0.365 in calfPivot => -0.72 in legPivot => world y = 0.0)
    const bootUpper = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.11, 0.31), shellMat);
    bootUpper.position.set(0, -0.05, 0.055);
    bootUpper.castShadow = !isSoftwareGl;
    anklePivot.add(bootUpper);

    const bootSole = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.055, 0.33), trimDarkMat);
    bootSole.position.set(0, -0.117, 0.055);
    bootSole.receiveShadow = true;
    anklePivot.add(bootSole);

    const toeCap = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.04, 0.07), accentMat);
    toeCap.position.set(0, -0.06, 0.195);
    anklePivot.add(toeCap);

    return {legPivot, calfPivot, anklePivot};
  };

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  /**
   * Self-collision clearance guard:
   * Ensures forearms and hands never penetrate the torso/hip ellipsoid or head sphere.
   * Uses pre-allocated math objects so zero GC occurs in the render loop.
   */
  const resolveArmClearance = (
    armPivot: THREE.Group,
    forearmPivot: THREE.Group,
    handObj: THREE.Object3D,
    side: -1 | 1,
  ) => {
    const TORSO_CX = 0;
    const TORSO_CY = 0.44;
    const TORSO_CZ = 0.0;
    const TORSO_RX = 0.48; // widest torso half-width + hand radius safety margin
    const TORSO_RY = 0.48;
    const TORSO_RZ = 0.4;
    const HEAD_R = 0.5;

    _headCenterBody.set(0, headPivot.position.y + 0.29, 0);

    for (let iter = 0; iter < 3; iter++) {
      bodyPivot.updateMatrixWorld(true);
      _bodyInvMat.copy(bodyPivot.matrixWorld).invert();

      let collided = false;
      const probes = [forearmPivot, handObj];

      for (const probe of probes) {
        probe.getWorldPosition(_probeWorld);
        _probeBody.copy(_probeWorld).applyMatrix4(_bodyInvMat);

        // Check torso ellipsoid clearance
        const tx = (_probeBody.x - TORSO_CX) / TORSO_RX;
        const ty = (_probeBody.y - TORSO_CY) / TORSO_RY;
        const tz = (_probeBody.z - TORSO_CZ) / TORSO_RZ;
        const tDistSq = tx * tx + ty * ty + tz * tz;

        // Check head sphere clearance
        const hDistSq = _probeBody.distanceToSquared(_headCenterBody);

        if (tDistSq < 1.0 || hDistSq < HEAD_R * HEAD_R) {
          collided = true;
          break;
        }
      }

      if (!collided) break;
      // Rotate upper arm outward away from body centerline (+Z for right arm, -Z for left arm)
      armPivot.rotation.z += side * 0.1;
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
  }) => {
    if (colors.bodyColor) {
      shellMat.color.set(colors.bodyColor);
    }
    if (colors.accentColor) {
      accentMat.color.set(colors.accentColor);
      accentMat.emissive.set(colors.accentColor);
      flameOuterMat.color.set(colors.accentColor);
      const nextTex = createChestEmblemTexture(colors.accentColor, maxAnisotropy);
      chestPlateMat.map = nextTex;
      chestPlateMat.needsUpdate = true;
      emblemTex.dispose();
      emblemTex = nextTex;
    }
    if (colors.visorColor) {
      eyeMat.color.set(colors.visorColor);
      eyeMat.emissive.set(colors.visorColor);
      jetpackGlowMat.color.set(colors.visorColor);
      jetpackGlowMat.emissive.set(colors.visorColor);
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

    // Periodic natural eye blink
    blinkTimer -= dt;
    if (blinkTimer <= 0) {
      blinkProgress += dt * 7.5;
      if (blinkProgress >= Math.PI) {
        blinkProgress = 0;
        blinkTimer = 2.4 + (Math.sin(elapsed * 13.7) * 0.5 + 0.5) * 3.0;
      }
    }
    const eyeScaleY = blinkProgress > 0 ? Math.max(0.12, Math.cos(blinkProgress * 0.5)) : 1;
    leftEye.scale.y = eyeScaleY;
    rightEye.scale.y = eyeScaleY;

    const activeAnim: CharacterAction = reactionTimer > 0.35 ? 'wave' : currentAction;

    // Default neutral resting targets (right-handed Z: left arm = -Z outward, right arm = +Z outward)
    let bodyY = 0.72;
    let bodyRotY = 0;
    let bodyRotX = 0;
    let bodyRotZ = 0;

    let headRotY = smoothLookX * 0.42;
    let headRotX = smoothLookY * 0.24;
    let headRotZ = 0;

    let lArmX = 0;
    let lArmZ = -0.22;
    let lForeX = -0.18;
    let lForeZ = 0;

    let rArmX = 0;
    let rArmZ = 0.22;
    let rForeX = -0.18;
    let rForeZ = 0;

    let lLegX = 0;
    let lCalfX = 0;
    let lAnkleX = 0;
    let rLegX = 0;
    let rCalfX = 0;
    let rAnkleX = 0;

    let lShoulderY = 0.72;
    let rShoulderY = 0.72;
    let lHandCurl = 0.25;
    let lHandSpread = 0.18;
    let lWristX = 0;
    let lWristZ = 0;
    let rHandCurl = 0.25;
    let rHandSpread = 0.18;
    let rWristX = 0;
    let rWristZ = 0;

    let targetThrust = jetpackVisible && manualJetpack ? manualThrust : 0;

    if (activeAnim === 'idle') {
      const breathe = Math.sin(elapsed * 2.2) * motionScale;
      bodyY = 0.72 + breathe * 0.025;
      bodyRotY = Math.sin(elapsed * 0.85) * 0.08 * motionScale;
      lShoulderY = 0.72 + breathe * 0.01;
      rShoulderY = 0.72 + breathe * 0.01;
      lArmZ = -0.22 - Math.abs(breathe) * 0.04;
      rArmZ = 0.22 + Math.abs(breathe) * 0.04;
      lArmX = Math.sin(elapsed * 1.4) * 0.05 * motionScale;
      rArmX = -Math.sin(elapsed * 1.4) * 0.05 * motionScale;
      lHandCurl = 0.26 + Math.sin(elapsed * 1.8) * 0.06;
      rHandCurl = 0.26 + Math.cos(elapsed * 1.8) * 0.06;
      headRotZ = Math.sin(elapsed * 1.1) * 0.035 * motionScale;
    } else if (activeAnim === 'wave') {
      // Friendly, unmistakable raised RIGHT-hand side-to-side wave completely clear of helmet
      const waveT = elapsed * 9.0;
      bodyY = 0.72 + Math.abs(Math.sin(elapsed * 3.8)) * 0.035 * motionScale;
      bodyRotZ = -0.05 * motionScale;
      bodyRotY = -0.12 * motionScale;

      rShoulderY = 0.74;
      rArmZ = 2.08;
      rArmX = -0.18;
      rForeX = -0.12;
      rForeZ = 0.5 + Math.sin(waveT) * 0.34 * motionScale;
      rHandCurl = 0.02;
      rHandSpread = 0.96;
      rWristZ = Math.sin(waveT - 0.35) * 0.28 * motionScale;
      rWristX = -0.08;

      lArmZ = -0.28;
      lArmX = 0.06;
      lForeX = -0.24;
      lHandCurl = 0.22;

      headRotZ = 0.08 * motionScale;
      headRotY += 0.1 * motionScale;
    } else if (activeAnim === 'walk') {
      const w = elapsed * 6.2;
      bodyY = 0.72 + Math.abs(Math.sin(w)) * 0.055 * motionScale;
      bodyRotX = 0.07 * motionScale;
      bodyRotY = Math.sin(w) * 0.11 * motionScale;
      bodyRotZ = Math.sin(w) * 0.035 * motionScale;

      const lStride = computeBiomechStride(w, false);
      const rStride = computeBiomechStride(w + Math.PI, false);
      lLegX = lStride.hipX * motionScale;
      lCalfX = lStride.kneeX * motionScale;
      lAnkleX = lStride.ankleX * motionScale;
      rLegX = rStride.hipX * motionScale;
      rCalfX = rStride.kneeX * motionScale;
      rAnkleX = rStride.ankleX * motionScale;

      lArmX = Math.sin(w) * 0.48 * motionScale;
      rArmX = -Math.sin(w) * 0.48 * motionScale;
      lArmZ = -0.24;
      rArmZ = 0.24;
      lForeX = -0.42 - Math.max(0, -Math.sin(w)) * 0.25 * motionScale;
      rForeX = -0.42 - Math.max(0, Math.sin(w)) * 0.25 * motionScale;
      lHandCurl = 0.36;
      rHandCurl = 0.36;
      lWristX = -Math.sin(w) * 0.12 * motionScale;
      rWristX = Math.sin(w) * 0.12 * motionScale;
    } else if (activeAnim === 'run') {
      const r = elapsed * 10.6;
      bodyY = 0.72 + Math.abs(Math.sin(r)) * 0.14 * motionScale;
      bodyRotX = 0.22 * motionScale;
      bodyRotY = Math.sin(r) * 0.16 * motionScale;
      bodyRotZ = Math.sin(r) * 0.035 * motionScale;

      const lStride = computeBiomechStride(r, true);
      const rStride = computeBiomechStride(r + Math.PI, true);
      lLegX = lStride.hipX * motionScale;
      lCalfX = lStride.kneeX * motionScale;
      lAnkleX = lStride.ankleX * motionScale;
      rLegX = rStride.hipX * motionScale;
      rCalfX = rStride.kneeX * motionScale;
      rAnkleX = rStride.ankleX * motionScale;

      lShoulderY = 0.72 + Math.max(0, -Math.sin(r)) * 0.02 * motionScale;
      rShoulderY = 0.72 + Math.max(0, Math.sin(r)) * 0.02 * motionScale;
      lArmX = Math.sin(r) * 0.88 * motionScale;
      rArmX = -Math.sin(r) * 0.88 * motionScale;
      lArmZ = -0.28;
      rArmZ = 0.28;
      lForeX = -1.15;
      rForeX = -1.15;
      lHandCurl = 0.88;
      lHandSpread = 0.0;
      rHandCurl = 0.88;
      rHandSpread = 0.0;

      headRotX -= 0.14 * motionScale;
    } else if (activeAnim === 'jump') {
      const j = (elapsed * 3.0) % (Math.PI * 2);
      const hop = Math.max(0, Math.sin(j));
      const ascending = hop > 0.05 && Math.cos(j) > -0.15;
      bodyY = 0.72 + hop * 0.62 * motionScale;
      bodyRotX = hop * 0.06 * motionScale;

      // Auto-fire a short jetpack boost pulse while lifting off (only when jetpack is equipped)
      if (jetpackVisible && ascending) {
        targetThrust = Math.max(targetThrust, 0.72 * hop + 0.2);
      }

      // Arms stay relaxed down at the sides with slight natural balance sway
      lArmZ = -0.24 - hop * 0.14 * motionScale;
      rArmZ = 0.24 + hop * 0.14 * motionScale;
      lArmX = hop * 0.18 * motionScale;
      rArmX = hop * 0.18 * motionScale;
      lForeX = -0.28 - hop * 0.2 * motionScale;
      rForeX = -0.28 - hop * 0.2 * motionScale;
      lHandCurl = 0.18;
      rHandCurl = 0.18;
      lHandSpread = 0.4;
      rHandSpread = 0.4;

      lLegX = -hop * 0.36 * motionScale;
      lCalfX = hop * 0.62 * motionScale;
      lAnkleX = hop * 0.36 * motionScale;
      rLegX = hop * 0.16 * motionScale;
      rCalfX = hop * 0.38 * motionScale;
      rAnkleX = hop * 0.42 * motionScale;
    } else if (activeAnim === 'fly') {
      const hover = Math.sin(elapsed * 3.1) * motionScale;
      const sway = Math.sin(elapsed * 1.9) * motionScale;
      bodyY = 1.24 + hover * 0.14;
      bodyRotX = (0.28 + Math.sin(elapsed * 2.2) * 0.04) * motionScale;
      bodyRotZ = sway * 0.07;
      bodyRotY = sway * 0.06;

      if (jetpackVisible) {
        targetThrust = Math.max(targetThrust, 1.0);
      }

      lArmZ = -0.44 - Math.abs(hover) * 0.06;
      rArmZ = 0.44 + Math.abs(hover) * 0.06;
      lArmX = 0.32;
      rArmX = 0.32;
      lForeX = -0.24;
      rForeX = -0.24;
      lHandCurl = 0.06;
      rHandCurl = 0.06;
      lHandSpread = 0.72;
      rHandSpread = 0.72;
      lWristX = 0.26;
      rWristX = 0.26;

      lLegX = 0.24 + Math.sin(elapsed * 3.8) * 0.08 * motionScale;
      lCalfX = 0.38;
      lAnkleX = 0.5;
      rLegX = 0.14 - Math.sin(elapsed * 3.8) * 0.08 * motionScale;
      rCalfX = 0.54;
      rAnkleX = 0.56;

      headRotX -= 0.2 * motionScale;
    } else if (activeAnim === 'dance') {
      const d = elapsed * 5.8;
      bodyY = 0.72 + Math.abs(Math.sin(d)) * 0.11 * motionScale;
      bodyRotY = Math.sin(d * 0.5) * 0.38 * motionScale;
      bodyRotZ = Math.sin(d * 0.5) * 0.1 * motionScale;

      lShoulderY = 0.72 + Math.max(0, Math.sin(d)) * 0.025 * motionScale;
      rShoulderY = 0.72 + Math.max(0, -Math.sin(d)) * 0.025 * motionScale;
      lArmZ = -0.78 - Math.max(0, Math.sin(d)) * 1.15 * motionScale;
      rArmZ = 0.78 + Math.max(0, -Math.sin(d)) * 1.15 * motionScale;
      lArmX = -0.25 * motionScale;
      rArmX = -0.25 * motionScale;
      lForeZ = -0.35 + Math.cos(d) * 0.3 * motionScale;
      rForeZ = 0.35 - Math.cos(d) * 0.3 * motionScale;
      lForeX = -0.28;
      rForeX = -0.28;
      lHandCurl = 0.08 + Math.max(0, -Math.sin(d)) * 0.22;
      rHandCurl = 0.08 + Math.max(0, Math.sin(d)) * 0.22;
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
    }

    // Apply click bounce impulse when reaction just started
    if (reactionTimer > 0.9 && !reducedMotion) {
      const t = (reactionTimer - 0.9) / 0.5;
      bodyY += Math.sin(t * Math.PI) * 0.3;
    }

    // Smooth exponential damping across all joints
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

    // Enforce real-time torso & head clearance so hands/forearms NEVER clip inside body
    resolveArmClearance(leftArm.armPivot, leftArm.forearmPivot, leftArm.hand.wristPivot, -1);
    resolveArmClearance(rightArm.armPivot, rightArm.forearmPivot, rightArm.hand.wristPivot, 1);

    // Subtle antenna bob/lag
    antennaPivot.rotation.z =
      Math.sin(elapsed * 3.1) * 0.1 * motionScale - bodyPivot.rotation.z * 0.8;
    antennaPivot.rotation.x =
      Math.cos(elapsed * 2.4) * 0.06 * motionScale - smoothLookY * 0.12 - bodyPivot.rotation.x * 0.6;

    // Ground shadow shrinks and softens slightly as character lifts higher
    const lift = Math.max(0, bodyPivot.position.y - 0.72);
    const sScale = Math.max(0.48, 1 - lift * 0.42);
    shadowPlane.scale.set(sScale, sScale, 1);
    shadowMat.opacity = Math.max(0.18, 0.65 - lift * 0.42);

    // Smooth jetpack exhaust flame & fuel core response
    smoothThrust = jetpackVisible ? THREE.MathUtils.damp(smoothThrust, targetThrust, 14, dt) : 0;
    const activeFlame = jetpackVisible && smoothThrust > 0.03;
    flameOuterMat.opacity = activeFlame ? Math.min(0.88, smoothThrust * 0.78) : 0;
    flameCoreMat.opacity = activeFlame ? Math.min(0.95, smoothThrust * 0.92) : 0;
    flameRingMat.opacity = activeFlame ? Math.min(0.9, smoothThrust * 0.8) : 0;
    jetpackGlowMat.emissiveIntensity = 1.4 + smoothThrust * 1.8;

    for (let i = 0; i < thrusterPlumes.length; i++) {
      const p = thrusterPlumes[i];
      p.group.visible = activeFlame;
      if (!activeFlame) continue;
      const flicker = reducedMotion
        ? 1
        : 0.88 + Math.sin(elapsed * 42 + i * 2.1) * 0.12 + Math.cos(elapsed * 67 + i) * 0.08;
      const len = smoothThrust * flicker;
      p.outer.scale.set(0.85 + smoothThrust * 0.25, Math.max(0.15, len), 0.85 + smoothThrust * 0.25);
      p.inner.scale.set(0.9, Math.max(0.15, len * 1.05), 0.9);
      const pulse = (elapsed * 7.5 + i * 0.5) % 1;
      p.ring.position.y = -0.06 - pulse * 0.42 * smoothThrust;
      const rScale = 0.65 + pulse * 0.85;
      p.ring.scale.set(rScale, rScale, 1);
    }
  };

  const dispose = () => {
    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        mats.forEach((m) => {
          if (m) m.dispose();
        });
      }
    });
    emblemTex.dispose();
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
    antennaPivot,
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
