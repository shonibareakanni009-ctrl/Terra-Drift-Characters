import * as THREE from 'three';
import {fbm2D, mulberry32, ridged2D} from './noise';
import {PhotoWorldData} from './photoRelief';
import {WorldSpec} from './worldBlueprint';

export type HeightSampler = (x: number, z: number) => number;
export type TerrainModifier = (
  x: number,
  z: number,
  rawH: number,
) => {height: number; flattenFactor: number; excludeProps: boolean};

export interface BuiltWorldAssets {
  worldGroup: THREE.Group;
  heightAt: HeightSampler;
  skyUniforms: {
    uTopColor: {value: THREE.Color};
    uHorizonColor: {value: THREE.Color};
    uSunDir: {value: THREE.Vector3};
    uSunColor: {value: THREE.Color};
    uNightFactor: {value: number};
  };
  starMat: THREE.PointsMaterial;
  cloudGroup: THREE.Group;
  birdGroup: THREE.Group | null;
  animatedRings: THREE.Mesh[];
  grassUniforms: {uTime: {value: number}} | null;
  waterUniforms: {uTime: {value: number}} | null;
  particles: THREE.Points;
  particleMat: THREE.PointsMaterial;
  particleVelocities: Float32Array;
  particleAreaRadius: number;
  spawnPosition: THREE.Vector3;
  spawnYaw: number;
  maxRadius: number;
}

export function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (
      obj instanceof THREE.Mesh ||
      obj instanceof THREE.Points ||
      obj instanceof THREE.InstancedMesh
    ) {
      obj.geometry?.dispose();
      const mat = obj.material;
      if (Array.isArray(mat)) {
        mat.forEach((m) => {
          disposeMaterialTextures(m);
          m.dispose();
        });
      } else if (mat) {
        disposeMaterialTextures(mat);
        mat.dispose();
      }
    }
  });
}

function disposeMaterialTextures(mat: THREE.Material): void {
  const anyMat = mat as unknown as Record<string, unknown>;
  for (const key of [
    'map',
    'normalMap',
    'roughnessMap',
    'metalnessMap',
    'aoMap',
    'emissiveMap',
  ]) {
    const tex = anyMat[key];
    if (tex instanceof THREE.Texture) {
      tex.dispose();
    }
  }
}

export function createTerrainDetailTexture(
  primaryHex: string,
  secondaryHex: string,
  seed: number,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(seed);

  ctx.fillStyle = primaryHex;
  ctx.fillRect(0, 0, size, size);

  const c2 = new THREE.Color(secondaryHex);
  for (let i = 0; i < 2000; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 1 + rand() * 4.5;
    const alpha = 0.07 + rand() * 0.2;
    ctx.fillStyle = `rgba(${Math.round(c2.r * 255)}, ${Math.round(c2.g * 255)}, ${Math.round(c2.b * 255)}, ${alpha})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(24, 24);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function computeSunDirection(elevDeg: number, azimDeg: number): THREE.Vector3 {
  const elev = THREE.MathUtils.degToRad(elevDeg);
  const azim = THREE.MathUtils.degToRad(azimDeg);
  return new THREE.Vector3(
    Math.cos(elev) * Math.sin(azim),
    Math.sin(elev),
    -Math.cos(elev) * Math.cos(azim),
  ).normalize();
}

export function createSkyDome(spec: WorldSpec, topHex: string, horizonHex: string): {
  mesh: THREE.Mesh;
  uniforms: BuiltWorldAssets['skyUniforms'];
} {
  const uniforms: BuiltWorldAssets['skyUniforms'] = {
    uTopColor: {value: new THREE.Color(topHex)},
    uHorizonColor: {value: new THREE.Color(horizonHex)},
    uSunDir: {value: computeSunDirection(spec.sunElevationDeg, spec.sunAzimuthDeg)},
    uSunColor: {value: new THREE.Color(spec.sunHex)},
    uNightFactor: {
      value: spec.timeOfDay === 'night' ? 1 : spec.timeOfDay === 'twilight' ? 0.55 : 0,
    },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uTopColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform float uNightFactor;
      varying vec3 vWorldDir;
      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, 0.0, 1.0);
        float grad = pow(h, 0.52);
        vec3 col = mix(uHorizonColor, uTopColor, grad);

        // Solar / lunar disc & atmospheric scatter halo
        float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
        float halo = pow(sunDot, 10.0) * (0.45 - 0.2 * uNightFactor);
        float disc = smoothstep(0.9982, 0.9994, sunDot);
        col += uSunColor * halo;
        col = mix(col, uSunColor * (1.25 - 0.35 * uNightFactor), disc);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(new THREE.SphereGeometry(290, 36, 24), mat);
  mesh.frustumCulled = false;
  return {mesh, uniforms};
}

function createStarfield(seed: number, nightFactor: number): {
  points: THREE.Points;
  material: THREE.PointsMaterial;
} {
  const count = 420;
  const positions = new Float32Array(count * 3);
  const rand = mulberry32(seed + 409);

  for (let i = 0; i < count; i++) {
    const theta = rand() * Math.PI * 2;
    const phi = Math.acos(0.1 + rand() * 0.9);
    const r = 245;
    positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = r * Math.cos(phi);
    positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    color: 0xeaf2ff,
    size: 1.45,
    sizeAttenuation: false,
    transparent: true,
    opacity: nightFactor,
    fog: false,
    depthWrite: false,
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  return {points, material: mat};
}

function createDriftingClouds(seed: number, isSoftwareGl: boolean): THREE.Group {
  const group = new THREE.Group();
  const count = isSoftwareGl ? 16 : 26;
  const puffGeo = new THREE.DodecahedronGeometry(1, 1);
  const puffMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.95,
    metalness: 0,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
    flatShading: true,
  });

  // 3 puffs per cloud cluster = count * 3 instances
  const clouds = new THREE.InstancedMesh(puffGeo, puffMat, count * 3);
  const rand = mulberry32(seed + 888);
  const dummy = new THREE.Object3D();

  for (let i = 0; i < count; i++) {
    const cx = (rand() - 0.5) * 240;
    const cy = 44 + rand() * 26;
    const cz = (rand() - 0.5) * 240;
    const baseScale = 5 + rand() * 6;

    for (let p = 0; p < 3; p++) {
      const idx = i * 3 + p;
      const offsetX = (p - 1) * baseScale * 0.95;
      const offsetY = p === 1 ? baseScale * 0.25 : 0;
      const puffScale = p === 1 ? baseScale : baseScale * 0.72;
      dummy.position.set(cx + offsetX, cy + offsetY, cz + (rand() - 0.5) * 2);
      dummy.rotation.set(rand() * 0.2, rand() * Math.PI, 0);
      dummy.scale.set(puffScale * 1.45, puffScale * 0.58, puffScale);
      dummy.updateMatrix();
      clouds.setMatrixAt(idx, dummy.matrix);
    }
  }
  clouds.instanceMatrix.needsUpdate = true;
  clouds.computeBoundingSphere();
  group.add(clouds);
  return group;
}

function createGlidingBirds(seed: number): THREE.Group {
  const group = new THREE.Group();
  const rand = mulberry32(seed + 515);
  const birdMat = new THREE.MeshBasicMaterial({color: 0x1e2530, side: THREE.DoubleSide});

  const wingGeo = new THREE.BufferGeometry();
  const verts = new Float32Array([
    0, 0, 0.22, -0.7, 0.14, -0.18, 0, 0, -0.15,
    0, 0, 0.22, 0, 0, -0.15, 0.7, 0.14, -0.18,
  ]);
  wingGeo.setAttribute('position', new THREE.BufferAttribute(verts, 3));

  for (let i = 0; i < 7; i++) {
    const bird = new THREE.Mesh(wingGeo, birdMat);
    const angle = (i / 7) * Math.PI * 2;
    const radius = 28 + rand() * 24;
    bird.position.set(
      Math.cos(angle) * radius,
      24 + rand() * 14,
      Math.sin(angle) * radius,
    );
    bird.rotation.y = -angle;
    bird.userData = {
      radius,
      speed: 0.12 + rand() * 0.08,
      phase: angle,
      baseY: bird.position.y,
    };
    group.add(bird);
  }
  return group;
}

function trailCenterX(z: number): number {
  return Math.sin(z * 0.045) * 9;
}

function createProceduralHeightSampler(
  spec: WorldSpec,
  terrainModifier?: TerrainModifier,
): HeightSampler {
  const {seed, biome, terrainHeight, terrainFrequency} = spec;

  return (x: number, z: number) => {
    const distFromOrigin = Math.hypot(x, z);
    const spawnFlatten = terrainModifier ? 1 : THREE.MathUtils.smoothstep(distFromOrigin, 4, 24);
    const perimeterRise = THREE.MathUtils.smoothstep(distFromOrigin, 95, 138) * 14;

    let h = 0;
    if (biome === 'alpine') {
      const ridge = ridged2D(x * terrainFrequency, z * terrainFrequency, seed, 4);
      const undulation = fbm2D(x * 0.008, z * 0.008, seed + 17, 3);
      h =
        (ridge * terrainHeight + undulation * 4 - 3) * (0.25 + 0.75 * spawnFlatten) +
        perimeterRise;
    } else if (biome === 'coastal') {
      const shoreTransition = THREE.MathUtils.smoothstep(x, -18, 22);
      const cliffNoise = ridged2D(x * terrainFrequency, z * terrainFrequency, seed, 4);
      h = -3.8 + shoreTransition * (4.5 + cliffNoise * terrainHeight) + fbm2D(x * 0.04, z * 0.04, seed + 5, 2) * 0.9;
    } else if (biome === 'desert') {
      const dune =
        Math.sin(x * 0.045 + fbm2D(x * 0.012, z * 0.012, seed, 3) * 3.5) * 0.5 + 0.5;
      const mesa = Math.max(0, ridged2D(x * 0.01, z * 0.01, seed + 41, 3) - 0.62) * 28;
      h =
        (dune * terrainHeight * 0.48 + mesa) * (0.3 + 0.7 * spawnFlatten) +
        perimeterRise * 0.6;
    } else if (biome === 'bamboo' || biome === 'monolith') {
      const gentle = fbm2D(x * terrainFrequency, z * terrainFrequency, seed, 3) * terrainHeight;
      h = gentle * (0.2 + 0.8 * spawnFlatten) + perimeterRise * 0.4;
    } else {
      const hills = fbm2D(x * terrainFrequency, z * terrainFrequency, seed, 4) * terrainHeight;
      h = hills * (0.25 + 0.75 * spawnFlatten) + perimeterRise * 0.7;
    }

    // Subtle trail flattening along the winding exploration corridor (skipped when race track modifier carves terrain)
    if (!terrainModifier && biome !== 'coastal' && z < 25 && z > -85) {
      const tx = trailCenterX(z);
      const distTrail = Math.abs(x - tx);
      if (distTrail < 3.4) {
        const smoothTrail = 1 - THREE.MathUtils.smoothstep(distTrail, 0.9, 3.4);
        const gentlePathH = fbm2D(tx * 0.012, z * 0.012, seed + 9, 2) * 3.2;
        h = THREE.MathUtils.lerp(h, gentlePathH, smoothTrail * 0.75);
      }
    }

    if (terrainModifier) {
      return terrainModifier(x, z, h).height;
    }

    return h;
  };
}

function createStoneLanternGroup(accentHex: string): THREE.Group {
  const group = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0x67706d,
    roughness: 0.88,
    metalness: 0.05,
  });
  const darkStoneMat = new THREE.MeshStandardMaterial({
    color: 0x454d4a,
    roughness: 0.92,
    metalness: 0.08,
  });
  const glowMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: accentHex,
    emissiveIntensity: 2.2,
    roughness: 0.2,
    metalness: 0.1,
  });

  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.52, 0.24, 6), darkStoneMat);
  plinth.position.y = 0.12;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  group.add(plinth);

  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 1.1, 8), stoneMat);
  shaft.position.y = 0.79;
  shaft.castShadow = true;
  group.add(shaft);

  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.24, 0.18, 6), darkStoneMat);
  collar.position.y = 1.42;
  group.add(collar);

  const chamber = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.34, 6), glowMat);
  chamber.position.y = 1.68;
  group.add(chamber);

  const roof = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.32, 6), darkStoneMat);
  roof.position.y = 2.01;
  roof.castShadow = true;
  group.add(roof);

  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), stoneMat);
  finial.position.y = 2.22;
  group.add(finial);

  return group;
}

function createMonolithGroup(accentHex: string): {group: THREE.Group; ring: THREE.Mesh} {
  const group = new THREE.Group();
  const basaltMat = new THREE.MeshStandardMaterial({
    color: 0x202734,
    roughness: 0.35,
    metalness: 0.72,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: accentHex,
    emissiveIntensity: 1.9,
    roughness: 0.15,
    metalness: 0.8,
  });

  const base = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.5, 2.8), basaltMat);
  base.position.y = 0.25;
  base.castShadow = true;
  base.receiveShadow = true;
  group.add(base);

  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 1.15, 7.5, 4), basaltMat);
  shaft.rotation.y = Math.PI / 4;
  shaft.position.y = 4.25;
  shaft.castShadow = true;
  group.add(shaft);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.22, 0.06, 10, 24), trimMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 6.2;
  group.add(ring);

  const apex = new THREE.Mesh(new THREE.ConeGeometry(0.75, 1.4, 4), trimMat);
  apex.rotation.y = Math.PI / 4;
  apex.position.y = 8.7;
  group.add(apex);

  return {group, ring};
}

function createSandstoneArchGroup(): THREE.Group {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color: 0xb05737,
    roughness: 0.88,
    metalness: 0.04,
    flatShading: true,
  });

  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-4.5, -0.4, 0),
    new THREE.Vector3(-3.8, 4.2, 0.3),
    new THREE.Vector3(0, 6.4, 0),
    new THREE.Vector3(3.8, 4.1, -0.2),
    new THREE.Vector3(4.5, -0.4, 0),
  ]);
  const archGeo = new THREE.TubeGeometry(curve, 24, 1.05, 7, false);
  const arch = new THREE.Mesh(archGeo, mat);
  arch.castShadow = true;
  arch.receiveShadow = true;
  group.add(arch);

  for (const side of [-1, 1]) {
    const buttress = new THREE.Mesh(new THREE.DodecahedronGeometry(1.75, 1), mat);
    buttress.scale.set(1.2, 0.9, 1.1);
    buttress.position.set(side * 4.4, 0.6, 0);
    buttress.castShadow = true;
    group.add(buttress);
  }
  return group;
}

function createCairnMarkerGroup(): THREE.Group {
  const group = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0x7c7469,
    roughness: 0.86,
    metalness: 0.04,
    flatShading: true,
  });
  const sizes = [0.55, 0.42, 0.3, 0.19];
  let y = 0;
  for (const r of sizes) {
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), stoneMat);
    rock.scale.set(1.2, 0.65, 1.1);
    rock.position.y = y + r * 0.35;
    rock.castShadow = true;
    group.add(rock);
    y += r * 0.68;
  }
  return group;
}

function addSwayingGrassTufts(
  worldGroup: THREE.Group,
  spec: WorldSpec,
  heightAt: HeightSampler,
  isSoftwareGl: boolean,
  terrainModifier?: TerrainModifier,
): {uTime: {value: number}} | null {
  if (spec.biome === 'desert' || spec.biome === 'monolith') return null;

  const count = isSoftwareGl ? 320 : 650;
  const bladeGeo = new THREE.ConeGeometry(0.11, 0.72, 3);
  bladeGeo.translate(0, 0.36, 0);

  const uniforms = {uTime: {value: 0}};
  const bladeColor =
    spec.biome === 'alpine'
      ? 0x4f6b43
      : spec.biome === 'coastal'
        ? 0x4b6344
        : 0x3b693c;

  const grassMat = new THREE.MeshStandardMaterial({
    color: bladeColor,
    roughness: 0.85,
    metalness: 0.02,
  });

  grassMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.vertexShader =
      `uniform float uTime;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        float sway = sin(uTime * 1.9 + position.y * 2.0) * 0.14 * clamp(position.y, 0.0, 1.0);
        transformed.x += sway;
        `,
      );
  };

  const grass = new THREE.InstancedMesh(bladeGeo, grassMat, count);
  const rand = mulberry32(spec.seed + 612);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  let idx = 0;
  for (let attempt = 0; attempt < count * 3 && idx < count; attempt++) {
    const angle = rand() * Math.PI * 2;
    const dist = 2 + rand() * 88;
    const x = Math.cos(angle) * dist;
    const z = Math.sin(angle) * dist;

    // Keep off the immediate dirt trail or carved race track
    if (!terrainModifier && z < 25 && z > -80 && Math.abs(x - trailCenterX(z)) < 1.6) continue;
    if (terrainModifier && terrainModifier(x, z, 0).excludeProps) continue;

    const y = heightAt(x, z);
    if (spec.waterEnabled && y < spec.waterLevel + 0.35) continue;
    if (spec.biome === 'alpine' && y > 12) continue;

    const s = 0.7 + rand() * 0.7;
    dummy.position.set(x, y - 0.05, z);
    dummy.rotation.set((rand() - 0.5) * 0.25, rand() * Math.PI * 2, (rand() - 0.5) * 0.25);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    grass.setMatrixAt(idx, dummy.matrix);

    const shade = 0.8 + rand() * 0.38;
    color.setRGB(shade, shade * 1.04, shade * 0.92);
    grass.setColorAt(idx, color);
    idx++;
  }

  grass.count = idx;
  grass.instanceMatrix.needsUpdate = true;
  if (grass.instanceColor) grass.instanceColor.needsUpdate = true;
  grass.computeBoundingSphere();
  worldGroup.add(grass);

  return uniforms;
}

function addInstancedFoliageAndRocks(
  worldGroup: THREE.Group,
  spec: WorldSpec,
  heightAt: HeightSampler,
  isSoftwareGl: boolean,
  animatedRings: THREE.Mesh[],
  terrainModifier?: TerrainModifier,
): void {
  const rand = mulberry32(spec.seed + 777);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  const rockCount = Math.min(95, Math.floor(spec.propCount * 0.45));
  const rockGeo = new THREE.DodecahedronGeometry(1, 1);
  const rockMat = new THREE.MeshStandardMaterial({
    color: spec.biome === 'desert' ? 0xa25338 : 0x5c636b,
    roughness: 0.88,
    metalness: 0.06,
    flatShading: true,
  });
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
  rocks.castShadow = !isSoftwareGl;
  rocks.receiveShadow = true;

  let rockIdx = 0;
  for (let attempt = 0; attempt < rockCount * 3 && rockIdx < rockCount; attempt++) {
    const angle = rand() * Math.PI * 2;
    const dist = 7 + rand() * 98;
    const x = Math.cos(angle) * dist;
    const z = Math.sin(angle) * dist;
    if (!terrainModifier && z < 25 && z > -80 && Math.abs(x - trailCenterX(z)) < 2.2) continue;
    if (terrainModifier && terrainModifier(x, z, 0).excludeProps) continue;

    const y = heightAt(x, z);
    if (spec.waterEnabled && y < spec.waterLevel + 0.1) continue;

    const s = 0.65 + rand() * 1.95;
    dummy.position.set(x, y + s * 0.3, z);
    dummy.rotation.set(rand() * 0.5, rand() * Math.PI * 2, rand() * 0.5);
    dummy.scale.set(s * (0.9 + rand() * 0.3), s * (0.6 + rand() * 0.4), s);
    dummy.updateMatrix();
    rocks.setMatrixAt(rockIdx, dummy.matrix);

    const shade = 0.78 + rand() * 0.38;
    color.setRGB(shade, shade, shade);
    rocks.setColorAt(rockIdx, color);
    rockIdx++;
  }
  rocks.count = rockIdx;
  rocks.instanceMatrix.needsUpdate = true;
  if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
  rocks.computeBoundingSphere();
  worldGroup.add(rocks);

  if (spec.biome === 'alpine' || spec.biome === 'forest') {
    const treeCount = Math.min(140, spec.propCount);
    const trunkGeo = new THREE.CylinderGeometry(0.16, 0.28, 2.4, 7);
    const trunkMat = new THREE.MeshStandardMaterial({
      color: 0x4b3626,
      roughness: 0.92,
      metalness: 0.02,
    });
    const tier1Geo = new THREE.ConeGeometry(1.55, 2.8, 7);
    const tier2Geo = new THREE.ConeGeometry(1.2, 2.3, 7);
    const tier3Geo = new THREE.ConeGeometry(0.8, 1.8, 7);
    const foliageMat = new THREE.MeshStandardMaterial({
      color: spec.biome === 'alpine' ? 0x2c4e36 : 0x264c2e,
      roughness: 0.8,
      metalness: 0.03,
      flatShading: true,
    });

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
    const tiers1 = new THREE.InstancedMesh(tier1Geo, foliageMat, treeCount);
    const tiers2 = new THREE.InstancedMesh(tier2Geo, foliageMat, treeCount);
    const tiers3 = new THREE.InstancedMesh(tier3Geo, foliageMat, treeCount);

    trunks.castShadow = !isSoftwareGl;
    tiers1.castShadow = !isSoftwareGl;
    tiers2.castShadow = !isSoftwareGl;
    tiers1.receiveShadow = true;

    let idx = 0;
    for (let attempt = 0; attempt < treeCount * 3 && idx < treeCount; attempt++) {
      const angle = rand() * Math.PI * 2;
      const dist = 8 + rand() * 96;
      const x = Math.cos(angle) * dist;
      const z = Math.sin(angle) * dist;
      if (!terrainModifier && z < 25 && z > -80 && Math.abs(x - trailCenterX(z)) < 3.0) continue;
      if (terrainModifier && terrainModifier(x, z, 0).excludeProps) continue;

      const y = heightAt(x, z);
      if (spec.waterEnabled && y < spec.waterLevel + 0.5) continue;
      if (spec.biome === 'alpine' && y > 13.5) continue;

      const s = 0.85 + rand() * 0.55;
      const rotY = rand() * Math.PI * 2;
      const leanX = (rand() - 0.5) * 0.06;

      dummy.rotation.set(leanX, rotY, 0);
      dummy.scale.set(s, s, s);
      dummy.position.set(x, y + 1.2 * s, z);
      dummy.updateMatrix();
      trunks.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(x, y + 3.0 * s, z);
      dummy.updateMatrix();
      tiers1.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(x, y + 4.4 * s, z);
      dummy.updateMatrix();
      tiers2.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(x, y + 5.6 * s, z);
      dummy.updateMatrix();
      tiers3.setMatrixAt(idx, dummy.matrix);

      color.setHSL(0.36 + (rand() - 0.5) * 0.05, 0.38, 0.25 + rand() * 0.14);
      tiers1.setColorAt(idx, color);
      tiers2.setColorAt(idx, color);
      tiers3.setColorAt(idx, color);
      idx++;
    }

    for (const im of [trunks, tiers1, tiers2, tiers3]) {
      im.count = idx;
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.computeBoundingSphere();
      worldGroup.add(im);
    }
  } else if (spec.biome === 'bamboo') {
    const stalkCount = 220;
    const stalkGeo = new THREE.CylinderGeometry(0.11, 0.14, 13, 7);
    const stalkMat = new THREE.MeshStandardMaterial({
      color: 0x3b6e3f,
      roughness: 0.45,
      metalness: 0.05,
    });
    const canopyGeo = new THREE.ConeGeometry(1.1, 2.2, 5);
    const canopyMat = new THREE.MeshStandardMaterial({
      color: 0x4b8749,
      roughness: 0.78,
      metalness: 0.02,
      flatShading: true,
    });

    const stalks = new THREE.InstancedMesh(stalkGeo, stalkMat, stalkCount);
    const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, stalkCount);
    stalks.castShadow = !isSoftwareGl;

    let idx = 0;
    for (let attempt = 0; attempt < stalkCount * 3 && idx < stalkCount; attempt++) {
      const angle = rand() * Math.PI * 2;
      const dist = 5 + rand() * 88;
      const x = Math.cos(angle) * dist;
      const z = Math.sin(angle) * dist;
      if (!terrainModifier && z < 25 && z > -80 && Math.abs(x - trailCenterX(z)) < 2.8) continue;
      if (terrainModifier && terrainModifier(x, z, 0).excludeProps) continue;

      const y = heightAt(x, z);
      const s = 0.8 + rand() * 0.45;
      const leanX = (rand() - 0.5) * 0.09;
      const leanZ = (rand() - 0.5) * 0.09;

      dummy.rotation.set(leanX, rand() * Math.PI * 2, leanZ);
      dummy.scale.set(s, s, s);
      dummy.position.set(x, y + 6.4 * s, z);
      dummy.updateMatrix();
      stalks.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(x, y + 12.2 * s, z);
      dummy.updateMatrix();
      canopies.setMatrixAt(idx, dummy.matrix);

      color.setHSL(0.32 + (rand() - 0.5) * 0.04, 0.42, 0.32 + rand() * 0.14);
      stalks.setColorAt(idx, color);
      canopies.setColorAt(idx, color);
      idx++;
    }
    for (const im of [stalks, canopies]) {
      im.count = idx;
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.computeBoundingSphere();
      worldGroup.add(im);
    }
  } else if (spec.biome === 'desert') {
    const cactusCount = 45;
    const stemGeo = new THREE.CapsuleGeometry(0.24, 2.4, 4, 8);
    const cactusMat = new THREE.MeshStandardMaterial({
      color: 0x4b6e42,
      roughness: 0.78,
      metalness: 0.02,
    });
    const stems = new THREE.InstancedMesh(stemGeo, cactusMat, cactusCount);
    stems.castShadow = !isSoftwareGl;
    for (let i = 0; i < cactusCount; i++) {
      const angle = rand() * Math.PI * 2;
      const dist = 10 + rand() * 88;
      const x = Math.cos(angle) * dist;
      const z = Math.sin(angle) * dist;
      const y = heightAt(x, z);
      const s = 0.75 + rand() * 0.65;
      dummy.position.set(x, y + 1.2 * s, z);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      stems.setMatrixAt(i, dummy.matrix);
    }
    stems.instanceMatrix.needsUpdate = true;
    stems.computeBoundingSphere();
    worldGroup.add(stems);
  }

  // Hero composite landmarks placed along the exploration corridor (skip in carved circuit mode so road stays clear)
  if (!terrainModifier && spec.biome === 'bamboo') {
    for (const zPos of [-10, -24, -40, -58, 12]) {
      const lantern = createStoneLanternGroup(spec.accentGlowHex);
      const xPos = trailCenterX(zPos) + (zPos % 20 === 0 ? -2.7 : 2.7);
      const yPos = heightAt(xPos, zPos);
      lantern.position.set(xPos, yPos, zPos);
      worldGroup.add(lantern);

      const light = new THREE.PointLight(spec.accentGlowHex, 3.4, 18, 1.8);
      light.position.set(xPos, yPos + 1.8, zPos);
      worldGroup.add(light);
    }
  } else if (spec.biome === 'monolith') {
    const coords: Array<[number, number]> = [
      [0, -24],
      [-22, -40],
      [24, -36],
      [-18, 18],
      [20, 22],
    ];
    for (const [x, z] of coords) {
      if (terrainModifier && terrainModifier(x, z, 0).excludeProps) continue;
      const {group, ring} = createMonolithGroup(spec.accentGlowHex);
      group.position.set(x, heightAt(x, z), z);
      worldGroup.add(group);
      animatedRings.push(ring);
    }
  } else if (spec.biome === 'desert') {
    const archCoords: Array<[number, number, number]> = [
      [0, -32, 0.2],
      [-30, -52, 0.9],
      [34, -20, -0.6],
    ];
    for (const [x, z, rot] of archCoords) {
      if (terrainModifier && terrainModifier(x, z, 0).excludeProps) continue;
      const arch = createSandstoneArchGroup();
      arch.position.set(x, heightAt(x, z), z);
      arch.rotation.y = rot;
      worldGroup.add(arch);
    }
  } else if (!terrainModifier && (spec.biome === 'alpine' || spec.biome === 'coastal')) {
    for (const zPos of [-12, -28, -46]) {
      const xPos = trailCenterX(zPos) + 2.4;
      const cairn = createCairnMarkerGroup();
      cairn.position.set(xPos, heightAt(xPos, zPos), zPos);
      worldGroup.add(cairn);
    }
  }
}

export function getWeatherParticleStyle(weather: WorldSpec['weather']): {
  color: number;
  size: number;
  opacity: number;
} {
  const colorMap: Record<string, number> = {
    rain: 0xbad5f5,
    snow: 0xf8fafc,
    fireflies: 0xfbbf24,
    dust: 0xf4b078,
    mist: 0xdbe7f0,
    clear: 0xe2e8f0,
  };
  return {
    color: colorMap[weather] ?? 0xffffff,
    size: weather === 'rain' ? 0.16 : weather === 'fireflies' ? 0.26 : 0.19,
    opacity: weather === 'clear' ? 0.22 : 0.74,
  };
}

function createWeatherParticles(spec: WorldSpec): {
  points: THREE.Points;
  material: THREE.PointsMaterial;
  velocities: Float32Array;
  radius: number;
} {
  const count = 650;
  const radius = 55;
  const positions = new Float32Array(count * 3);
  const velocities = new Float32Array(count * 3);
  const rand = mulberry32(spec.seed + 99);

  for (let i = 0; i < count; i++) {
    positions[i * 3] = (rand() - 0.5) * radius * 2;
    positions[i * 3 + 1] = rand() * 24;
    positions[i * 3 + 2] = (rand() - 0.5) * radius * 2;

    if (spec.weather === 'rain') {
      velocities[i * 3] = -0.8;
      velocities[i * 3 + 1] = -18 - rand() * 8;
      velocities[i * 3 + 2] = 0.4;
    } else if (spec.weather === 'snow') {
      velocities[i * 3] = (rand() - 0.5) * 1.2;
      velocities[i * 3 + 1] = -1.6 - rand() * 1.2;
      velocities[i * 3 + 2] = (rand() - 0.5) * 1.2;
    } else {
      velocities[i * 3] = (rand() - 0.5) * 0.9;
      velocities[i * 3 + 1] = (rand() - 0.5) * 0.45;
      velocities[i * 3 + 2] = (rand() - 0.5) * 0.9;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

  const style = getWeatherParticleStyle(spec.weather);
  const mat = new THREE.PointsMaterial({
    color: style.color,
    size: style.size,
    transparent: true,
    opacity: style.opacity,
    depthWrite: false,
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  return {points, material: mat, velocities, radius};
}

function createAnimatedWaterPlane(
  waterHex: string,
  waterLevel: number,
): {mesh: THREE.Mesh; uniforms: {uTime: {value: number}}} {
  const uniforms = {uTime: {value: 0}};
  const geo = new THREE.PlaneGeometry(320, 320, 72, 72);
  geo.rotateX(-Math.PI / 2);

  const mat = new THREE.MeshStandardMaterial({
    color: waterHex,
    roughness: 0.16,
    metalness: 0.46,
    transparent: true,
    opacity: 0.88,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.vertexShader =
      `uniform float uTime;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        float waveA = sin(transformed.x * 0.22 + uTime * 1.4) * 0.18;
        float waveB = cos(transformed.z * 0.19 - uTime * 1.15) * 0.16;
        transformed.y += waveA + waveB;
        `,
      );
  };

  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = waterLevel;
  mesh.receiveShadow = true;
  return {mesh, uniforms};
}

export function buildProceduralWorld(
  spec: WorldSpec,
  maxAnisotropy: number,
  isSoftwareGl: boolean,
  terrainModifier?: TerrainModifier,
): BuiltWorldAssets {
  const worldGroup = new THREE.Group();
  const heightAt = createProceduralHeightSampler(spec, terrainModifier);
  const animatedRings: THREE.Mesh[] = [];

  const sky = createSkyDome(spec, spec.skyTopHex, spec.skyHorizonHex);
  worldGroup.add(sky.mesh);

  const nightFactor = spec.timeOfDay === 'night' ? 0.9 : spec.timeOfDay === 'twilight' ? 0.45 : 0;
  const stars = createStarfield(spec.seed, nightFactor);
  worldGroup.add(stars.points);

  const cloudGroup = createDriftingClouds(spec.seed, isSoftwareGl);
  worldGroup.add(cloudGroup);

  const birdGroup =
    spec.biome === 'alpine' || spec.biome === 'coastal' || spec.biome === 'desert'
      ? createGlidingBirds(spec.seed)
      : null;
  if (birdGroup) worldGroup.add(birdGroup);

  const size = 280;
  const segments = terrainModifier ? 184 : 152;
  const terrainGeo = new THREE.PlaneGeometry(size, size, segments, segments);
  terrainGeo.rotateX(-Math.PI / 2);

  const posAttr = terrainGeo.attributes.position;
  const colors = new Float32Array(posAttr.count * 3);
  const cLow = new THREE.Color(spec.groundPrimaryHex);
  const cMid = new THREE.Color(spec.groundSecondaryHex);
  const cHigh = new THREE.Color(spec.groundPeakHex);
  const cTrail = new THREE.Color(spec.biome === 'bamboo' ? 0x5c6356 : 0x7d6b58);
  const cGravel = new THREE.Color(spec.biome === 'monolith' ? 0x262f3d : 0x56544f);
  const tmpColor = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const y = heightAt(x, z);
    posAttr.setY(i, y);

    if (y < 3) {
      const t = THREE.MathUtils.clamp((y + 3) / 6, 0, 1);
      tmpColor.copy(cLow).lerp(cMid, t);
    } else {
      const t = THREE.MathUtils.clamp((y - 3) / 14, 0, 1);
      tmpColor.copy(cMid).lerp(cHigh, t);
    }

    if (terrainModifier) {
      const mod = terrainModifier(x, z, y);
      if (mod.flattenFactor > 0.05) {
        tmpColor.lerp(cGravel, mod.flattenFactor * 0.72);
      }
    } else if (spec.biome !== 'coastal' && z < 25 && z > -85) {
      const distTrail = Math.abs(x - trailCenterX(z));
      if (distTrail < 2.2) {
        const blend = 1 - THREE.MathUtils.smoothstep(distTrail, 0.7, 2.2);
        tmpColor.lerp(cTrail, blend * 0.65);
      }
    }

    colors[i * 3] = tmpColor.r;
    colors[i * 3 + 1] = tmpColor.g;
    colors[i * 3 + 2] = tmpColor.b;
  }

  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();

  const detailTex = createTerrainDetailTexture('#ffffff', '#b8b8b8', spec.seed, maxAnisotropy);
  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: detailTex,
    roughness: 0.9,
    metalness: 0.04,
  });

  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  worldGroup.add(terrainMesh);

  let waterUniforms: {uTime: {value: number}} | null = null;
  if (spec.waterEnabled) {
    const water = createAnimatedWaterPlane(spec.waterHex, spec.waterLevel);
    waterUniforms = water.uniforms;
    worldGroup.add(water.mesh);
  }

  addInstancedFoliageAndRocks(
    worldGroup,
    spec,
    heightAt,
    isSoftwareGl,
    animatedRings,
    terrainModifier,
  );
  const grassUniforms = addSwayingGrassTufts(
    worldGroup,
    spec,
    heightAt,
    isSoftwareGl,
    terrainModifier,
  );

  const weather = createWeatherParticles(spec);
  worldGroup.add(weather.points);

  const spawnX = spec.biome === 'coastal' ? 8 : trailCenterX(10);
  const spawnZ = 10;
  const spawnY = heightAt(spawnX, spawnZ) + 1.78;

  return {
    worldGroup,
    heightAt,
    skyUniforms: sky.uniforms,
    starMat: stars.material,
    cloudGroup,
    birdGroup,
    animatedRings,
    grassUniforms,
    waterUniforms,
    particles: weather.points,
    particleMat: weather.material,
    particleVelocities: weather.velocities,
    particleAreaRadius: weather.radius,
    spawnPosition: new THREE.Vector3(spawnX, spawnY, spawnZ),
    spawnYaw: 0,
    maxRadius: 108,
  };
}

export function buildPhotoReliefWorld(
  photo: PhotoWorldData,
  spec: WorldSpec,
  maxAnisotropy: number,
  isSoftwareGl: boolean,
  reliefScale = 22,
): BuiltWorldAssets {
  const worldGroup = new THREE.Group();
  const size = 148;
  const half = size / 2;
  const segs = photo.gridSize - 1;

  const heightAt: HeightSampler = (x: number, z: number) => {
    const u = THREE.MathUtils.clamp((x + half) / size, 0, 1);
    const v = THREE.MathUtils.clamp((z + half) / size, 0, 1);
    const gx = u * segs;
    const gz = v * segs;
    const x0 = Math.floor(gx);
    const z0 = Math.floor(gz);
    const x1 = Math.min(segs, x0 + 1);
    const z1 = Math.min(segs, z0 + 1);
    const fx = gx - x0;
    const fz = gz - z0;

    const h00 = photo.heightGrid[z0 * photo.gridSize + x0];
    const h10 = photo.heightGrid[z0 * photo.gridSize + x1];
    const h01 = photo.heightGrid[z1 * photo.gridSize + x0];
    const h11 = photo.heightGrid[z1 * photo.gridSize + x1];

    const h0 = h00 + (h10 - h00) * fx;
    const h1 = h01 + (h11 - h01) * fx;
    return (h0 + (h1 - h0) * fz) * reliefScale;
  };

  const sky = createSkyDome(spec, photo.skyTopHex, photo.skyHorizonHex);
  worldGroup.add(sky.mesh);

  const stars = createStarfield(spec.seed, 0);
  worldGroup.add(stars.points);

  const cloudGroup = createDriftingClouds(spec.seed, isSoftwareGl);
  worldGroup.add(cloudGroup);

  const planeGeo = new THREE.PlaneGeometry(size, size, segs, segs);
  planeGeo.rotateX(-Math.PI / 2);

  const posAttr = planeGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    posAttr.setY(i, heightAt(x, z));
  }
  planeGeo.computeVertexNormals();

  const imgTex = new THREE.TextureLoader().load(photo.previewDataUrl);
  imgTex.colorSpace = THREE.SRGBColorSpace;
  imgTex.anisotropy = maxAnisotropy;

  const planeMat = new THREE.MeshStandardMaterial({
    map: imgTex,
    roughness: 0.78,
    metalness: 0.05,
  });

  const reliefMesh = new THREE.Mesh(planeGeo, planeMat);
  reliefMesh.receiveShadow = true;
  worldGroup.add(reliefMesh);

  // Seamless outer ground apron matching the photo foreground tint
  const apronGeo = new THREE.RingGeometry(half * 0.96, 230, 56);
  apronGeo.rotateX(-Math.PI / 2);
  const apronMat = new THREE.MeshStandardMaterial({
    color: photo.groundTintHex,
    roughness: 0.92,
    metalness: 0.02,
  });
  const apron = new THREE.Mesh(apronGeo, apronMat);
  apron.position.y = heightAt(0, half) - 0.12;
  worldGroup.add(apron);

  // Grounded 3D rocks & flora tinted from the photo's palette
  const rand = mulberry32(spec.seed + 303);
  const rockCount = 56;
  const rockGeo = new THREE.DodecahedronGeometry(1, 1);
  const rockMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.86,
    metalness: 0.05,
    flatShading: true,
  });
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
  rocks.castShadow = !isSoftwareGl;
  const dummy = new THREE.Object3D();
  const c = new THREE.Color();

  for (let i = 0; i < rockCount; i++) {
    const angle = (i / rockCount) * Math.PI * 2 + rand() * 0.15;
    const dist = 26 + rand() * 34;
    const x = Math.cos(angle) * dist;
    const z = Math.sin(angle) * dist;
    const y = heightAt(x, z);
    const s = 0.7 + rand() * 1.4;
    dummy.position.set(x, y + s * 0.25, z);
    dummy.rotation.set(rand(), rand() * Math.PI * 2, rand());
    dummy.scale.set(s, s * 0.68, s);
    dummy.updateMatrix();
    rocks.setMatrixAt(i, dummy.matrix);

    const hex = photo.propColorsHex[i % photo.propColorsHex.length] ?? photo.groundTintHex;
    c.set(hex);
    rocks.setColorAt(i, c);
  }
  rocks.instanceMatrix.needsUpdate = true;
  if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
  rocks.computeBoundingSphere();
  worldGroup.add(rocks);

  const weather = createWeatherParticles({
    ...spec,
    weather: spec.weather === 'clear' ? 'mist' : spec.weather,
  });
  worldGroup.add(weather.points);

  const spawnX = 0;
  const spawnZ = 34;
  const spawnY = heightAt(spawnX, spawnZ) + 2.1;

  return {
    worldGroup,
    heightAt,
    skyUniforms: sky.uniforms,
    starMat: stars.material,
    cloudGroup,
    birdGroup: null,
    animatedRings: [],
    grassUniforms: null,
    waterUniforms: null,
    particles: weather.points,
    particleMat: weather.material,
    particleVelocities: weather.velocities,
    particleAreaRadius: weather.radius,
    spawnPosition: new THREE.Vector3(spawnX, spawnY, spawnZ),
    spawnYaw: 0,
    maxRadius: 62,
  };
}
