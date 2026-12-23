import * as THREE from 'three';
import {RaceTrackStyle} from './gameConfig';
import {mulberry32} from './noise';
import {WorldSpec} from './worldBlueprint';

export interface TrackSample {
  t: number;
  pos: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  bankAngle: number;
  curvature: number;
}

export interface BoostPadZone {
  id: number;
  pos: THREE.Vector3;
  radius: number;
}

export interface TrackSurfaceSample {
  distToCenter: number;
  lateralOffset: number;
  onAsphalt: boolean;
  onShoulder: boolean;
  trackY: number;
  bankAngle: number;
  t: number;
  sampleIndex: number;
  tangent: THREE.Vector3;
}

export interface MinimapPoint {
  x: number;
  y: number;
}

export interface BuiltRaceTrack {
  trackGroup: THREE.Group;
  curve: THREE.CatmullRomCurve3;
  samples: TrackSample[];
  roadHalfWidth: number;
  shoulderWidth: number;
  spawnPosition: THREE.Vector3;
  spawnYaw: number;
  boostPads: BoostPadZone[];
  minimapPoints: MinimapPoint[];
  toMinimapCoord: (worldX: number, worldZ: number) => MinimapPoint;
  sampleSurface: (x: number, z: number) => TrackSurfaceSample;
  terrainModifier: (
    x: number,
    z: number,
    rawH: number,
  ) => {height: number; flattenFactor: number; excludeProps: boolean};
}

function createAsphaltTextures(
  seed: number,
  isWetNight: boolean,
  maxAnisotropy: number,
): {map: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture} {
  const width = 512;
  const height = 512;
  const rand = mulberry32(seed + 1301);

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = width;
  colorCanvas.height = height;
  const ctx = colorCanvas.getContext('2d')!;

  // Base dark tarmac
  ctx.fillStyle = isWetNight ? '#1b2028' : '#262a31';
  ctx.fillRect(0, 0, width, height);

  // Subtle tire wear grooves along left and right wheel paths
  const leftLaneGrad = ctx.createLinearGradient(width * 0.18, 0, width * 0.42, 0);
  leftLaneGrad.addColorStop(0, 'rgba(12,14,18,0)');
  leftLaneGrad.addColorStop(0.5, 'rgba(10,12,16,0.34)');
  leftLaneGrad.addColorStop(1, 'rgba(12,14,18,0)');
  ctx.fillStyle = leftLaneGrad;
  ctx.fillRect(0, 0, width, height);

  const rightLaneGrad = ctx.createLinearGradient(width * 0.58, 0, width * 0.82, 0);
  rightLaneGrad.addColorStop(0, 'rgba(12,14,18,0)');
  rightLaneGrad.addColorStop(0.5, 'rgba(10,12,16,0.34)');
  rightLaneGrad.addColorStop(1, 'rgba(12,14,18,0)');
  ctx.fillStyle = rightLaneGrad;
  ctx.fillRect(0, 0, width, height);

  // Fine stone aggregate speckle
  for (let i = 0; i < 6500; i++) {
    const x = rand() * width;
    const y = rand() * height;
    const v = 24 + Math.floor(rand() * 44);
    const a = 0.08 + rand() * 0.18;
    ctx.fillStyle = `rgba(${v}, ${v + 2}, ${v + 5}, ${a})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Solid crisp outer white lane lines
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(18, 0, 12, height);
  ctx.fillRect(width - 30, 0, 12, height);

  // Center dashed yellow/amber racing stripe
  ctx.fillStyle = isWetNight ? '#38bdf8' : '#f59e0b';
  for (let y = 16; y < height; y += 128) {
    ctx.fillRect(width / 2 - 6, y, 12, 72);
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.ClampToEdgeWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = maxAnisotropy;

  // Matching roughness map (wet puddles/tire grooves are glossier)
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = 256;
  roughCanvas.height = 256;
  const rctx = roughCanvas.getContext('2d')!;
  rctx.fillStyle = isWetNight ? '#7a7a7a' : '#d2d2d2';
  rctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 1600; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const shade = isWetNight ? 70 + Math.floor(rand() * 110) : 165 + Math.floor(rand() * 75);
    rctx.fillStyle = `rgb(${shade},${shade},${shade})`;
    rctx.fillRect(x, y, 3, 3);
  }

  if (isWetNight) {
    // Glossy rain sheen patches along racing line
    for (let i = 0; i < 28; i++) {
      const px = 45 + rand() * 166;
      const py = rand() * 256;
      const rx = 14 + rand() * 24;
      const ry = 20 + rand() * 36;
      const g = rctx.createRadialGradient(px, py, 2, px, py, Math.max(rx, ry));
      g.addColorStop(0, 'rgba(35,35,35,0.75)');
      g.addColorStop(1, 'rgba(122,122,122,0)');
      rctx.fillStyle = g;
      rctx.beginPath();
      rctx.ellipse(px, py, rx, ry, 0, 0, Math.PI * 2);
      rctx.fill();
    }
  }

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.ClampToEdgeWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = maxAnisotropy;

  return {map, roughnessMap};
}

function createCurbTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#dc2626';
  ctx.fillRect(0, 0, 64, 128);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 128, 64, 128);

  // Subtle weathered edge shading
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.fillRect(0, 0, 8, 256);
  ctx.fillRect(56, 0, 8, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createCheckeredTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const cell = 32;
  for (let y = 0; y < 128; y += cell) {
    for (let x = 0; x < 256; x += cell) {
      const dark = ((x / cell) + (y / cell)) % 2 === 0;
      ctx.fillStyle = dark ? '#0f172a' : '#f8fafc';
      ctx.fillRect(x, y, cell, cell);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createBoostPadTexture(accentHex: string, maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0b1220';
  ctx.fillRect(0, 0, 128, 256);

  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 14;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const baseY of [70, 145, 220]) {
    ctx.beginPath();
    ctx.moveTo(22, baseY);
    ctx.lineTo(64, baseY - 36);
    ctx.lineTo(106, baseY);
    ctx.stroke();
  }

  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 4;
  ctx.strokeRect(6, 6, 116, 244);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createRoadArrowTexture(accentHex: string, maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, 128, 128);
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 14;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const baseY of [66, 108]) {
    ctx.beginPath();
    ctx.moveTo(22, baseY);
    ctx.lineTo(64, baseY - 36);
    ctx.lineTo(106, baseY);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createTurnSignTexture(
  turnLeft: boolean,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 128, 96);

  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 5;
  ctx.strokeRect(4, 4, 120, 88);

  // Double chevron pointing left or right
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 11;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const dir = turnLeft ? -1 : 1;
  for (const cx of [44, 84]) {
    ctx.beginPath();
    ctx.moveTo(cx - dir * 16, 22);
    ctx.lineTo(cx + dir * 14, 48);
    ctx.lineTo(cx - dir * 16, 74);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createStartGantryGroup(
  roadWidth: number,
  accentHex: string,
  checkeredTex: THREE.CanvasTexture,
  isSoftwareGl: boolean,
): THREE.Group {
  const group = new THREE.Group();

  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x2a3240,
    roughness: 0.36,
    metalness: 0.78,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: accentHex,
    emissiveIntensity: 1.5,
    roughness: 0.25,
    metalness: 0.6,
  });
  const bannerMat = new THREE.MeshStandardMaterial({
    map: checkeredTex,
    roughness: 0.45,
    metalness: 0.1,
  });
  const signalMat = new THREE.MeshStandardMaterial({
    color: 0x10b981,
    emissive: 0x10b981,
    emissiveIntensity: 2.3,
    roughness: 0.2,
    metalness: 0.3,
  });

  const halfSpan = roadWidth / 2 + 1.4;

  // 1 & 2. Left & right concrete plinths + steel support columns
  for (const side of [-1, 1]) {
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.7, 1.8), steelMat);
    plinth.position.set(side * halfSpan, 0.35, 0);
    plinth.castShadow = !isSoftwareGl;
    plinth.receiveShadow = true;
    group.add(plinth);

    const post = new THREE.Mesh(new THREE.BoxGeometry(0.65, 6.8, 0.75), steelMat);
    post.position.set(side * halfSpan, 3.7, 0);
    post.castShadow = !isSoftwareGl;
    group.add(post);

    const brace = new THREE.Mesh(new THREE.BoxGeometry(0.28, 2.2, 0.35), trimMat);
    brace.position.set(side * (halfSpan - 0.5), 5.6, 0);
    brace.rotation.z = side * 0.65;
    group.add(brace);
  }

  // 3. Overhead steel truss span
  const totalWidth = halfSpan * 2 + 1.1;
  const topBeam = new THREE.Mesh(new THREE.BoxGeometry(totalWidth, 0.48, 0.9), steelMat);
  topBeam.position.y = 7.1;
  topBeam.castShadow = !isSoftwareGl;
  group.add(topBeam);

  // 4. Checkered banner fascia
  const banner = new THREE.Mesh(new THREE.BoxGeometry(roadWidth + 1.0, 1.35, 0.98), bannerMat);
  banner.position.y = 6.15;
  banner.castShadow = !isSoftwareGl;
  group.add(banner);

  // 5. Overhead racing signal pods (5 green timing lights)
  for (let i = -2; i <= 2; i++) {
    const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.3, 12), signalMat);
    pod.rotation.x = Math.PI / 2;
    pod.position.set(i * 1.15, 5.25, 0);
    group.add(pod);
  }

  return group;
}

function createGrandstandGroup(accentHex: string, isSoftwareGl: boolean): THREE.Group {
  const group = new THREE.Group();
  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0x3b424d,
    roughness: 0.85,
    metalness: 0.08,
  });
  const seatMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    roughness: 0.55,
    metalness: 0.15,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: 0xdbe2ea,
    roughness: 0.42,
    metalness: 0.55,
  });

  // Stepped concrete foundation & 4 seating tiers
  const base = new THREE.Mesh(new THREE.BoxGeometry(20, 1.0, 7.2), concreteMat);
  base.position.set(0, 0.5, 0);
  base.castShadow = !isSoftwareGl;
  base.receiveShadow = true;
  group.add(base);

  for (let tier = 0; tier < 4; tier++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(19.2, 0.65, 1.45), concreteMat);
    step.position.set(0, 1.2 + tier * 0.72, -2.1 + tier * 1.4);
    step.castShadow = !isSoftwareGl;
    step.receiveShadow = true;
    group.add(step);

    const bench = new THREE.Mesh(new THREE.BoxGeometry(18.6, 0.22, 0.65), seatMat);
    bench.position.set(0, 1.62 + tier * 0.72, -2.1 + tier * 1.4);
    group.add(bench);
  }

  // Rear pillars + cantilevered roof canopy
  for (const xPos of [-8.8, 0, 8.8]) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 6.2, 8), concreteMat);
    col.position.set(xPos, 3.3, 3.0);
    col.castShadow = !isSoftwareGl;
    group.add(col);
  }

  const canopy = new THREE.Mesh(new THREE.BoxGeometry(20.6, 0.28, 8.2), roofMat);
  canopy.position.set(0, 6.5, -0.2);
  canopy.rotation.x = -0.14;
  canopy.castShadow = !isSoftwareGl;
  group.add(canopy);

  return group;
}

function buildCircuitControlPoints(
  style: RaceTrackStyle,
  spec: WorldSpec,
): THREE.Vector3[] {
  const rand = mulberry32(spec.seed + 9021);
  const elevAmp =
    spec.biome === 'monolith'
      ? 2.2
      : spec.biome === 'coastal'
        ? 4.2
        : Math.min(8.5, spec.terrainHeight * 0.36);

  const baseY = spec.biome === 'coastal' ? 4.2 : 1.4;
  let pts2D: Array<[number, number, number]> = [];

  if (style === 'mountain_switchback') {
    // Technical alpine GP with fast straight, sweeping hairpin, and S-chicanes
    pts2D = [
      [0, 56, 0.0],
      [0, 14, 0.12],
      [12, -24, 0.45],
      [44, -54, 0.88],
      [76, -34, 1.0],
      [68, 8, 0.65],
      [38, 16, 0.4],
      [56, 52, 0.72],
      [34, 78, 0.45],
      [-16, 76, 0.2],
      [-56, 52, 0.55],
      [-72, 10, 0.85],
      [-48, -28, 0.6],
      [-64, -62, 0.92],
      [-26, -72, 0.5],
      [-16, -26, 0.25],
      [-14, 24, 0.05],
    ];
  } else if (style === 'coastal_sprint') {
    // Flowing coastal headland circuit with ocean-edge straights
    pts2D = [
      [22, 54, 0.15],
      [22, 12, 0.1],
      [34, -34, 0.35],
      [68, -58, 0.82],
      [78, -16, 0.65],
      [54, 16, 0.4],
      [72, 52, 0.7],
      [42, 76, 0.45],
      [-4, 68, 0.25],
      [-22, 34, 0.3],
      [-18, -12, 0.45],
      [-44, -48, 0.8],
      [-8, -72, 0.5],
      [4, -30, 0.22],
      [8, 22, 0.1],
    ];
  } else {
    // Classic fast Grand Prix circuit with long DRS straight & high-speed sweepers
    pts2D = [
      [-18, 52, 0.0],
      [-18, 0, 0.08],
      [-14, -52, 0.35],
      [24, -76, 0.68],
      [66, -56, 0.92],
      [72, -12, 0.58],
      [36, 4, 0.38],
      [64, 38, 0.75],
      [52, 74, 0.55],
      [10, 74, 0.2],
      [-48, 72, 0.45],
      [-74, 36, 0.85],
      [-58, -12, 0.5],
      [-72, -50, 0.72],
      [-42, -70, 0.35],
      [-32, -22, 0.15],
      [-28, 24, 0.04],
    ];
  }

  return pts2D.map(([x, z, hWeight], idx) => {
    // Keep start/finish straight (first 2 and last point) clean and level
    const isStartZone = idx <= 1 || idx === pts2D.length - 1;
    const jitterX = isStartZone ? 0 : (rand() - 0.5) * 4.5;
    const jitterZ = isStartZone ? 0 : (rand() - 0.5) * 4.5;
    const y = baseY + hWeight * elevAmp;
    return new THREE.Vector3(x + jitterX, y, z + jitterZ);
  });
}

export function buildRaceTrack(
  spec: WorldSpec,
  style: RaceTrackStyle,
  maxAnisotropy: number,
  isSoftwareGl: boolean,
): BuiltRaceTrack {
  const trackGroup = new THREE.Group();
  const roadHalfWidth = 5.4; // 10.8m wide 2-lane racing circuit
  const shoulderWidth = 4.2;

  const controlPoints = buildCircuitControlPoints(style, spec);
  const curve = new THREE.CatmullRomCurve3(controlPoints, true, 'centripetal', 0.45);

  const sampleCount = 360;
  const samples: TrackSample[] = [];
  const up = new THREE.Vector3(0, 1, 0);

  for (let i = 0; i < sampleCount; i++) {
    const t = i / sampleCount;
    const pos = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t).normalize();
    const right = new THREE.Vector3().crossVectors(tangent, up).normalize();
    samples.push({
      t,
      pos,
      tangent,
      right,
      bankAngle: 0,
      curvature: 0,
    });
  }

  // Compute curvature and subtle realistic corner banking (camber)
  for (let i = 0; i < sampleCount; i++) {
    const prev = samples[(i - 2 + sampleCount) % sampleCount];
    const next = samples[(i + 2) % sampleCount];
    const dTan = new THREE.Vector3().subVectors(next.tangent, prev.tangent);
    const signedCurv = dTan.dot(samples[i].right);
    samples[i].curvature = signedCurv;
    samples[i].bankAngle = THREE.MathUtils.clamp(signedCurv * 0.42, -0.14, 0.14);
  }
  // Smooth banking values
  for (let pass = 0; pass < 3; pass++) {
    const smoothed = samples.map((_, i) => {
      const a = samples[(i - 1 + sampleCount) % sampleCount].bankAngle;
      const b = samples[i].bankAngle;
      const c = samples[(i + 1) % sampleCount].bankAngle;
      return (a + b * 2 + c) * 0.25;
    });
    smoothed.forEach((v, i) => {
      samples[i].bankAngle = v;
    });
  }

  // Build main Asphalt Ribbon BufferGeometry
  const totalTrackLength = curve.getLength();
  const roadPositions = new Float32Array((sampleCount + 1) * 2 * 3);
  const roadUVs = new Float32Array((sampleCount + 1) * 2 * 2);
  const roadIndices: number[] = [];

  for (let i = 0; i <= sampleCount; i++) {
    const s = samples[i % sampleCount];
    const bankY = Math.sin(s.bankAngle) * roadHalfWidth;
    const bankX = Math.cos(s.bankAngle) * roadHalfWidth;

    const leftX = s.pos.x - s.right.x * bankX;
    const leftY = s.pos.y - bankY + 0.04;
    const leftZ = s.pos.z - s.right.z * bankX;

    const rightX = s.pos.x + s.right.x * bankX;
    const rightY = s.pos.y + bankY + 0.04;
    const rightZ = s.pos.z + s.right.z * bankX;

    const vi = i * 6;
    roadPositions[vi] = leftX;
    roadPositions[vi + 1] = leftY;
    roadPositions[vi + 2] = leftZ;
    roadPositions[vi + 3] = rightX;
    roadPositions[vi + 4] = rightY;
    roadPositions[vi + 5] = rightZ;

    const vCoord = (i / sampleCount) * (totalTrackLength / 14);
    const ui = i * 4;
    roadUVs[ui] = 0;
    roadUVs[ui + 1] = vCoord;
    roadUVs[ui + 2] = 1;
    roadUVs[ui + 3] = vCoord;

    if (i < sampleCount) {
      const a = i * 2;
      const b = i * 2 + 1;
      const c = (i + 1) * 2;
      const d = (i + 1) * 2 + 1;
      roadIndices.push(a, c, b);
      roadIndices.push(b, c, d);
    }
  }

  const roadGeo = new THREE.BufferGeometry();
  roadGeo.setAttribute('position', new THREE.BufferAttribute(roadPositions, 3));
  roadGeo.setAttribute('uv', new THREE.BufferAttribute(roadUVs, 2));
  roadGeo.setIndex(roadIndices);
  roadGeo.computeVertexNormals();

  const isWetNight = spec.timeOfDay === 'night' || spec.weather === 'rain';
  const asphaltTex = createAsphaltTextures(spec.seed, isWetNight, maxAnisotropy);
  const roadMat = new THREE.MeshStandardMaterial({
    map: asphaltTex.map,
    roughnessMap: asphaltTex.roughnessMap,
    roughness: isWetNight ? 0.42 : 0.84,
    metalness: isWetNight ? 0.16 : 0.05,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  trackGroup.add(roadMesh);

  // Build FIA Red/White Apex Curbs along both sides of the track
  const curbWidth = 0.95;
  const curbTex = createCurbTexture(maxAnisotropy);
  const curbMat = new THREE.MeshStandardMaterial({
    map: curbTex,
    roughness: 0.72,
    metalness: 0.05,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  for (const side of [-1, 1]) {
    const curbPos = new Float32Array((sampleCount + 1) * 2 * 3);
    const curbUV = new Float32Array((sampleCount + 1) * 2 * 2);
    const curbIdx: number[] = [];

    for (let i = 0; i <= sampleCount; i++) {
      const s = samples[i % sampleCount];
      const innerDist = roadHalfWidth - 0.1;
      const outerDist = roadHalfWidth + curbWidth;
      const cosB = Math.cos(s.bankAngle);
      const sinB = Math.sin(s.bankAngle);

      const ix = s.pos.x + side * s.right.x * innerDist * cosB;
      const iy = s.pos.y + side * innerDist * sinB + 0.055;
      const iz = s.pos.z + side * s.right.z * innerDist * cosB;

      const ox = s.pos.x + side * s.right.x * outerDist * cosB;
      const oy = s.pos.y + side * outerDist * sinB + 0.095;
      const oz = s.pos.z + side * s.right.z * outerDist * cosB;

      const vi = i * 6;
      curbPos[vi] = ix;
      curbPos[vi + 1] = iy;
      curbPos[vi + 2] = iz;
      curbPos[vi + 3] = ox;
      curbPos[vi + 4] = oy;
      curbPos[vi + 5] = oz;

      const vCoord = (i / sampleCount) * (totalTrackLength / 4.2);
      const ui = i * 4;
      curbUV[ui] = 0;
      curbUV[ui + 1] = vCoord;
      curbUV[ui + 2] = 1;
      curbUV[ui + 3] = vCoord;

      if (i < sampleCount) {
        const a = i * 2;
        const b = i * 2 + 1;
        const c = (i + 1) * 2;
        const d = (i + 1) * 2 + 1;
        if (side === 1) {
          curbIdx.push(a, c, b, b, c, d);
        } else {
          curbIdx.push(a, b, c, b, d, c);
        }
      }
    }

    const curbGeo = new THREE.BufferGeometry();
    curbGeo.setAttribute('position', new THREE.BufferAttribute(curbPos, 3));
    curbGeo.setAttribute('uv', new THREE.BufferAttribute(curbUV, 2));
    curbGeo.setIndex(curbIdx);
    curbGeo.computeVertexNormals();
    const curbMesh = new THREE.Mesh(curbGeo, curbMat);
    curbMesh.receiveShadow = true;
    trackGroup.add(curbMesh);
  }

  // Painted Start/Finish Checkered Strip + Overhead Timing Gantry at index 0
  const startSample = samples[0];
  const startYaw = Math.atan2(-startSample.tangent.x, -startSample.tangent.z);
  const checkeredTex = createCheckeredTexture(maxAnisotropy);

  const finishStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(roadHalfWidth * 1.92, 2.8),
    new THREE.MeshStandardMaterial({
      map: checkeredTex,
      roughness: 0.65,
      metalness: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    }),
  );
  finishStrip.rotation.x = -Math.PI / 2;
  finishStrip.rotation.z = startYaw;
  finishStrip.position.copy(startSample.pos).add(new THREE.Vector3(0, 0.06, 0));
  finishStrip.receiveShadow = true;
  trackGroup.add(finishStrip);

  const gantry = createStartGantryGroup(
    roadHalfWidth * 2,
    spec.accentGlowHex,
    checkeredTex,
    isSoftwareGl,
  );
  gantry.position.copy(startSample.pos);
  gantry.rotation.y = startYaw;
  trackGroup.add(gantry);

  // Trackside Grandstand beside the main straight
  const gsSample = samples[Math.floor(sampleCount * 0.03)];
  const grandstand = createGrandstandGroup(spec.accentGlowHex, isSoftwareGl);
  const gsYaw = Math.atan2(-gsSample.tangent.x, -gsSample.tangent.z);
  grandstand.position
    .copy(gsSample.pos)
    .addScaledVector(gsSample.right, roadHalfWidth + 8.5);
  grandstand.position.y -= 0.1;
  grandstand.rotation.y = gsYaw + Math.PI / 2;
  trackGroup.add(grandstand);

  // Steel Armco Guardrails & Support Posts along outer sides + curves
  const railPostsPositions: Array<{pos: THREE.Vector3; yaw: number}> = [];
  const railStripCoords: THREE.Vector3[] = [];
  const railSideOffset = roadHalfWidth + curbWidth + 0.75;

  for (const side of [-1, 1]) {
    let segmentStart = -1;
    for (let i = 0; i <= sampleCount; i++) {
      const idx = i % sampleCount;
      const s = samples[idx];
      // Place guardrails on outer corners, coastal drop-offs, or start straight
      const isOuterCurve = s.curvature * side < -0.025;
      const isStartStraight = idx < 18 || idx > sampleCount - 16;
      const needsRail =
        (isOuterCurve || isStartStraight || spec.biome === 'coastal') && i < sampleCount;

      if (needsRail) {
        if (segmentStart < 0) segmentStart = i;
        const p = s.pos
          .clone()
          .addScaledVector(s.right, side * railSideOffset);
        p.y += side * railSideOffset * Math.sin(s.bankAngle) + 0.58;
        railStripCoords.push(p);
        if (i % 3 === 0) {
          railPostsPositions.push({
            pos: p.clone().setY(p.y - 0.25),
            yaw: Math.atan2(-s.tangent.x, -s.tangent.z),
          });
        }
      } else if (segmentStart >= 0 && railStripCoords.length >= 4) {
        const railCurve = new THREE.CatmullRomCurve3(railStripCoords, false);
        const railGeo = new THREE.TubeGeometry(
          railCurve,
          Math.max(8, railStripCoords.length * 2),
          0.14,
          6,
          false,
        );
        const railMat = new THREE.MeshStandardMaterial({
          color: 0xcbd5e1,
          roughness: 0.32,
          metalness: 0.82,
        });
        const railMesh = new THREE.Mesh(railGeo, railMat);
        railMesh.castShadow = !isSoftwareGl;
        trackGroup.add(railMesh);
        railStripCoords.length = 0;
        segmentStart = -1;
      } else {
        railStripCoords.length = 0;
        segmentStart = -1;
      }
    }
    if (railStripCoords.length >= 4) {
      const railCurve = new THREE.CatmullRomCurve3(railStripCoords, false);
      const railGeo = new THREE.TubeGeometry(
        railCurve,
        Math.max(8, railStripCoords.length * 2),
        0.14,
        6,
        false,
      );
      const railMat = new THREE.MeshStandardMaterial({
        color: 0xcbd5e1,
        roughness: 0.32,
        metalness: 0.82,
      });
      const railMesh = new THREE.Mesh(railGeo, railMat);
      trackGroup.add(railMesh);
      railStripCoords.length = 0;
    }
  }

  if (railPostsPositions.length > 0) {
    const postGeo = new THREE.BoxGeometry(0.14, 0.9, 0.14);
    const postMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      roughness: 0.45,
      metalness: 0.75,
    });
    const postsMesh = new THREE.InstancedMesh(postGeo, postMat, railPostsPositions.length);
    const dummy = new THREE.Object3D();
    railPostsPositions.forEach((p, idx) => {
      dummy.position.copy(p.pos);
      dummy.rotation.set(0, p.yaw, 0);
      dummy.updateMatrix();
      postsMesh.setMatrixAt(idx, dummy.matrix);
    });
    postsMesh.instanceMatrix.needsUpdate = true;
    postsMesh.computeBoundingSphere();
    trackGroup.add(postsMesh);
  }

  // Instanced Tire Barriers at sharpest corner apexes
  const tirePositions: Array<{pos: THREE.Vector3; isRed: boolean}> = [];
  for (let i = 0; i < sampleCount; i += 4) {
    const s = samples[i];
    if (Math.abs(s.curvature) > 0.085) {
      const outerSide = s.curvature > 0 ? -1 : 1;
      const basePos = s.pos
        .clone()
        .addScaledVector(s.right, outerSide * (roadHalfWidth + curbWidth + 1.55));
      for (let stack = 0; stack < 2; stack++) {
        tirePositions.push({
          pos: new THREE.Vector3(basePos.x, basePos.y + 0.22 + stack * 0.38, basePos.z),
          isRed: ((i / 4) | 0) % 2 === 0,
        });
      }
    }
  }

  if (tirePositions.length > 0) {
    const tireGeo = new THREE.TorusGeometry(0.36, 0.16, 8, 14);
    tireGeo.rotateX(Math.PI / 2);
    const tireMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.85,
      metalness: 0.08,
    });
    const tiresMesh = new THREE.InstancedMesh(tireGeo, tireMat, tirePositions.length);
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    tirePositions.forEach((t, idx) => {
      dummy.position.copy(t.pos);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      tiresMesh.setMatrixAt(idx, dummy.matrix);
      color.setHex(t.isRed ? 0xdc2626 : 0xf1f5f9);
      tiresMesh.setColorAt(idx, color);
    });
    tiresMesh.instanceMatrix.needsUpdate = true;
    if (tiresMesh.instanceColor) tiresMesh.instanceColor.needsUpdate = true;
    tiresMesh.computeBoundingSphere();
    trackGroup.add(tiresMesh);
  }

  // Trackside Light Poles (instanced masts + emissive lamp heads)
  const poleIndices: number[] = [];
  for (let i = 6; i < sampleCount; i += 18) {
    poleIndices.push(i);
  }
  if (poleIndices.length > 0) {
    const mastGeo = new THREE.CylinderGeometry(0.09, 0.14, 5.4, 7);
    const mastMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.42,
      metalness: 0.78,
    });
    const lampGeo = new THREE.BoxGeometry(1.1, 0.18, 0.45);
    const lampMat = new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      emissive: spec.timeOfDay === 'night' || spec.timeOfDay === 'twilight' ? 0xfbbf24 : 0xfffbeb,
      emissiveIntensity: spec.timeOfDay === 'night' ? 2.6 : 0.7,
      roughness: 0.2,
    });

    const masts = new THREE.InstancedMesh(mastGeo, mastMat, poleIndices.length);
    const lamps = new THREE.InstancedMesh(lampGeo, lampMat, poleIndices.length);
    const dummy = new THREE.Object3D();

    poleIndices.forEach((si, idx) => {
      const s = samples[si];
      const side = idx % 2 === 0 ? 1 : -1;
      const yaw = Math.atan2(-s.tangent.x, -s.tangent.z);
      const px = s.pos.x + side * s.right.x * (roadHalfWidth + curbWidth + 1.4);
      const pz = s.pos.z + side * s.right.z * (roadHalfWidth + curbWidth + 1.4);
      const py = s.pos.y;

      dummy.position.set(px, py + 2.7, pz);
      dummy.rotation.set(0, yaw, 0);
      dummy.updateMatrix();
      masts.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(
        px - side * s.right.x * 0.55,
        py + 5.35,
        pz - side * s.right.z * 0.55,
      );
      dummy.rotation.set(0, yaw + Math.PI / 2, 0);
      dummy.updateMatrix();
      lamps.setMatrixAt(idx, dummy.matrix);
    });

    masts.instanceMatrix.needsUpdate = true;
    lamps.instanceMatrix.needsUpdate = true;
    masts.computeBoundingSphere();
    lamps.computeBoundingSphere();
    trackGroup.add(masts, lamps);
  }

  // Turbo Boost Pads placed on fast straights/exits
  const boostPads: BoostPadZone[] = [];
  const boostTex = createBoostPadTexture(spec.accentGlowHex, maxAnisotropy);
  const boostMat = new THREE.MeshStandardMaterial({
    map: boostTex,
    emissive: spec.accentGlowHex,
    emissiveMap: boostTex,
    emissiveIntensity: 1.45,
    roughness: 0.25,
    metalness: 0.4,
    polygonOffset: true,
    polygonOffsetFactor: -5,
    polygonOffsetUnits: -5,
  });

  const boostFractions = [0.06, 0.34, 0.62, 0.88];
  boostFractions.forEach((frac, idx) => {
    const s = samples[Math.floor(frac * sampleCount) % sampleCount];
    const yaw = Math.atan2(-s.tangent.x, -s.tangent.z);
    const pad = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 5.4), boostMat);
    pad.rotation.x = -Math.PI / 2;
    pad.rotation.z = yaw;
    pad.position.copy(s.pos).add(new THREE.Vector3(0, 0.08, 0));
    trackGroup.add(pad);

    boostPads.push({
      id: idx,
      pos: s.pos.clone(),
      radius: 3.4,
    });
  });

  // Forward Lane Direction Chevrons painted on the asphalt so track flow is always clear
  const roadArrowTex = createRoadArrowTexture('#38bdf8', maxAnisotropy);
  const roadArrowMat = new THREE.MeshStandardMaterial({
    map: roadArrowTex,
    emissive: 0x38bdf8,
    emissiveMap: roadArrowTex,
    emissiveIntensity: 0.75,
    transparent: true,
    roughness: 0.4,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -5,
    polygonOffsetUnits: -5,
  });
  const arrowGeo = new THREE.PlaneGeometry(2.3, 2.3);
  arrowGeo.rotateX(-Math.PI / 2);

  const arrowSamples: number[] = [];
  for (let i = 4; i < sampleCount; i += 10) {
    arrowSamples.push(i);
  }
  const roadArrowsMesh = new THREE.InstancedMesh(arrowGeo, roadArrowMat, arrowSamples.length);
  const arrowDummy = new THREE.Object3D();
  arrowSamples.forEach((si, idx) => {
    const s = samples[si];
    const yaw = Math.atan2(-s.tangent.x, -s.tangent.z);
    arrowDummy.position.set(s.pos.x, s.pos.y + 0.065, s.pos.z);
    arrowDummy.rotation.set(0, yaw, 0);
    arrowDummy.updateMatrix();
    roadArrowsMesh.setMatrixAt(idx, arrowDummy.matrix);
  });
  roadArrowsMesh.instanceMatrix.needsUpdate = true;
  roadArrowsMesh.computeBoundingSphere();
  trackGroup.add(roadArrowsMesh);

  // Outer Corner Turn Warning Chevron Boards (Left & Right) on sharp curves
  const leftTurnSigns: Array<{pos: THREE.Vector3; yaw: number}> = [];
  const rightTurnSigns: Array<{pos: THREE.Vector3; yaw: number}> = [];
  for (let i = 0; i < sampleCount; i += 7) {
    const s = samples[i];
    if (Math.abs(s.curvature) > 0.048) {
      const turnLeft = s.curvature < 0;
      const outerSide = turnLeft ? 1 : -1;
      const signPos = s.pos
        .clone()
        .addScaledVector(s.right, outerSide * (roadHalfWidth + curbWidth + 1.35));
      signPos.y += outerSide * (roadHalfWidth + curbWidth + 1.35) * Math.sin(s.bankAngle) + 1.7;
      // Face oncoming drivers approaching the corner (+Z of sign faces -tangent)
      const yaw = Math.atan2(-s.tangent.x, -s.tangent.z);
      if (turnLeft) {
        leftTurnSigns.push({pos: signPos, yaw});
      } else {
        rightTurnSigns.push({pos: signPos, yaw});
      }
    }
  }

  const buildTurnSigns = (
    list: Array<{pos: THREE.Vector3; yaw: number}>,
    turnLeft: boolean,
  ) => {
    if (list.length === 0) return;
    const signTex = createTurnSignTexture(turnLeft, maxAnisotropy);
    const faceGeo = new THREE.PlaneGeometry(2.04, 1.29);
    const faceMat = new THREE.MeshStandardMaterial({
      map: signTex,
      emissive: 0xf59e0b,
      emissiveMap: signTex,
      emissiveIntensity: 0.65,
      roughness: 0.4,
      metalness: 0.25,
    });
    const backGeo = new THREE.BoxGeometry(2.12, 1.37, 0.12);
    const backMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.5,
      metalness: 0.72,
    });
    const postGeo = new THREE.CylinderGeometry(0.06, 0.08, 1.75, 6);
    const postMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.5,
      metalness: 0.7,
    });

    const faces = new THREE.InstancedMesh(faceGeo, faceMat, list.length);
    const backs = new THREE.InstancedMesh(backGeo, backMat, list.length);
    const posts = new THREE.InstancedMesh(postGeo, postMat, list.length);
    const dummy = new THREE.Object3D();

    list.forEach((item, idx) => {
      dummy.position.copy(item.pos);
      dummy.rotation.set(0, item.yaw, 0);
      dummy.updateMatrix();
      backs.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(
        item.pos.x + Math.sin(item.yaw) * 0.07,
        item.pos.y,
        item.pos.z + Math.cos(item.yaw) * 0.07,
      );
      dummy.rotation.set(0, item.yaw, 0);
      dummy.updateMatrix();
      faces.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(item.pos.x, item.pos.y - 0.95, item.pos.z);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      posts.setMatrixAt(idx, dummy.matrix);
    });
    faces.instanceMatrix.needsUpdate = true;
    backs.instanceMatrix.needsUpdate = true;
    posts.instanceMatrix.needsUpdate = true;
    faces.computeBoundingSphere();
    backs.computeBoundingSphere();
    posts.computeBoundingSphere();
    trackGroup.add(backs, faces, posts);
  };

  buildTurnSigns(leftTurnSigns, true);
  buildTurnSigns(rightTurnSigns, false);

  // Compute bounding box for fast 2D minimap coordinate projection
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const s of samples) {
    if (s.pos.x < minX) minX = s.pos.x;
    if (s.pos.x > maxX) maxX = s.pos.x;
    if (s.pos.z < minZ) minZ = s.pos.z;
    if (s.pos.z > maxZ) maxZ = s.pos.z;
  }
  const span = Math.max(maxX - minX, maxZ - minZ, 1);
  const pad = 10;
  const mapSize = 100 - pad * 2;
  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;

  const toMinimapCoord = (wx: number, wz: number): MinimapPoint => ({
    x: 50 + ((wx - cx) / span) * mapSize,
    y: 50 + ((wz - cz) / span) * mapSize,
  });

  const minimapPoints: MinimapPoint[] = [];
  for (let i = 0; i < sampleCount; i += 4) {
    minimapPoints.push(toMinimapCoord(samples[i].pos.x, samples[i].pos.z));
  }

  // Fast closest-point surface query
  const sampleSurface = (x: number, z: number): TrackSurfaceSample => {
    let bestIdx = 0;
    let bestDistSq = Infinity;
    // Coarse stride of 4, then fine +/- 4 search
    for (let i = 0; i < sampleCount; i += 4) {
      const p = samples[i].pos;
      const dSq = (x - p.x) * (x - p.x) + (z - p.z) * (z - p.z);
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = i;
      }
    }
    const baseIdx = bestIdx;
    for (let off = -4; off <= 4; off++) {
      const idx = (baseIdx + off + sampleCount) % sampleCount;
      const p = samples[idx].pos;
      const dSq = (x - p.x) * (x - p.x) + (z - p.z) * (z - p.z);
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = idx;
      }
    }

    const s = samples[bestIdx];
    const dx = x - s.pos.x;
    const dz = z - s.pos.z;
    const lateralOffset = dx * s.right.x + dz * s.right.z;
    const distToCenter = Math.sqrt(bestDistSq);

    return {
      distToCenter,
      lateralOffset,
      onAsphalt: distToCenter <= roadHalfWidth + 0.4,
      onShoulder: distToCenter <= roadHalfWidth + shoulderWidth,
      trackY: s.pos.y + lateralOffset * Math.sin(s.bankAngle),
      bankAngle: s.bankAngle,
      t: s.t,
      sampleIndex: bestIdx,
      tangent: s.tangent,
    };
  };

  const terrainModifier = (
    x: number,
    z: number,
    rawH: number,
  ): {height: number; flattenFactor: number; excludeProps: boolean} => {
    const info = sampleSurface(x, z);
    const totalBlendWidth = roadHalfWidth + shoulderWidth + 5.5;
    if (info.distToCenter >= totalBlendWidth) {
      return {height: rawH, flattenFactor: 0, excludeProps: false};
    }

    const innerFlat = roadHalfWidth + 1.8;
    const blend =
      info.distToCenter <= innerFlat
        ? 1
        : 1 -
          THREE.MathUtils.smoothstep(
            info.distToCenter,
            innerFlat,
            totalBlendWidth,
          );

    const targetY = info.trackY - 0.04;
    return {
      height: THREE.MathUtils.lerp(rawH, targetY, blend),
      flattenFactor: blend,
      excludeProps: info.distToCenter < roadHalfWidth + shoulderWidth + 1.6,
    };
  };

  // Spawn slightly behind the start/finish gantry looking forward down the main straight
  const gridSample = samples[sampleCount - 5];
  const spawnPosition = gridSample.pos
    .clone()
    .add(new THREE.Vector3(0, 1.78, 0));
  const spawnYaw = Math.atan2(-gridSample.tangent.x, -gridSample.tangent.z);

  return {
    trackGroup,
    curve,
    samples,
    roadHalfWidth,
    shoulderWidth,
    spawnPosition,
    spawnYaw,
    boostPads,
    minimapPoints,
    toMinimapCoord,
    sampleSurface,
    terrainModifier,
  };
}
