import * as THREE from 'three';
import {createSkyRingGroup} from './flightBuilder';
import {CustomGameConfig} from './gameConfig';
import {mulberry32} from './noise';
import {HeightSampler} from './proceduralAssets';
import {BuiltRaceTrack} from './raceTrackBuilder';
import {WorldSpec} from './worldBlueprint';

export interface GameTargetItem {
  id: number;
  kind: 'relic' | 'gate' | 'skyring';
  group: THREE.Group;
  coreMesh: THREE.Mesh;
  ringMesh: THREE.Mesh;
  beaconMesh?: THREE.Mesh;
  position: THREE.Vector3;
  collected: boolean;
  baseY: number;
}

export interface GameHazardItem {
  id: number;
  group: THREE.Group;
  ringMesh: THREE.Mesh;
  anchor: THREE.Vector3;
  position: THREE.Vector3;
  orbitRadius: number;
  orbitSpeed: number;
  phase: number;
}

export interface BuiltGameEntities {
  gameGroup: THREE.Group;
  targets: GameTargetItem[];
  hazards: GameHazardItem[];
}

function createRelicGroup(accentHex: string, isSoftwareGl: boolean): {
  group: THREE.Group;
  core: THREE.Mesh;
  ring: THREE.Mesh;
} {
  const group = new THREE.Group();

  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0x3b4454,
    roughness: 0.78,
    metalness: 0.25,
  });
  const coreMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: accentHex,
    emissiveIntensity: 2.2,
    roughness: 0.15,
    metalness: 0.65,
  });
  const ringMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    emissive: accentHex,
    emissiveIntensity: 1.1,
    roughness: 0.2,
    metalness: 0.85,
  });

  // 1. Grounded stone plinth
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.78, 0.35, 6), stoneMat);
  plinth.position.y = 0.175;
  plinth.castShadow = !isSoftwareGl;
  plinth.receiveShadow = true;
  group.add(plinth);

  // 2. Floating crystal core
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 0), coreMat);
  core.position.y = 1.65;
  core.castShadow = !isSoftwareGl;
  group.add(core);

  // 3. Orbiting halo ring
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.055, 8, 24), ringMat);
  ring.position.y = 1.65;
  group.add(ring);

  // 4. Vertical light beacon pillar (subtle translucent beam)
  const beamMat = new THREE.MeshBasicMaterial({
    color: accentHex,
    transparent: true,
    opacity: 0.18,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.42, 16, 8, 1, true), beamMat);
  beam.position.y = 8.5;
  group.add(beam);

  return {group, core, ring};
}

function createCheckpointGateGroup(
  active: boolean,
  isSoftwareGl: boolean,
  gateHalfSpan = 2.35,
): {group: THREE.Group; core: THREE.Mesh; ring: THREE.Mesh; beacon: THREE.Mesh} {
  const group = new THREE.Group();
  const pillarMat = new THREE.MeshStandardMaterial({
    color: 0x2a313d,
    roughness: 0.45,
    metalness: 0.65,
  });
  const accentColor = active ? 0x38bdf8 : 0x64748b;
  const glowMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    emissive: accentColor,
    emissiveIntensity: active ? 2.1 : 0.35,
    roughness: 0.2,
    metalness: 0.7,
  });

  // 1 & 2. Left & right gate pillars
  for (const side of [-1, 1]) {
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.45, 0.95), pillarMat);
    base.position.set(side * gateHalfSpan, 0.225, 0);
    base.castShadow = !isSoftwareGl;
    group.add(base);

    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.32, 4.4, 8), pillarMat);
    col.position.set(side * gateHalfSpan, 2.45, 0);
    col.castShadow = !isSoftwareGl;
    group.add(col);
  }

  // 3. Top arch lintel
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(gateHalfSpan * 2 + 0.8, 0.42, 0.7), pillarMat);
  lintel.position.y = 4.75;
  group.add(lintel);

  // 4. Center floating gate ring
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.085, 10, 28), glowMat);
  ring.position.y = 2.45;
  group.add(ring);

  // 5. Center crystal indicator
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.4, 0), glowMat);
  core.position.y = 2.45;
  group.add(core);

  // 6. Long-range vertical sky beacon visible only on the next active checkpoint
  const beaconMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.85, 32, 10, 1, true), beaconMat);
  beacon.position.y = 20.8;
  beacon.visible = active;
  group.add(beacon);

  return {group, core, ring, beacon};
}

function createSentinelGroup(isSoftwareGl: boolean): {
  group: THREE.Group;
  ring: THREE.Mesh;
} {
  const group = new THREE.Group();
  const armorMat = new THREE.MeshStandardMaterial({
    color: 0x1e242e,
    roughness: 0.32,
    metalness: 0.78,
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xef4444,
    emissiveIntensity: 2.5,
    roughness: 0.15,
    metalness: 0.4,
  });

  // 1. Armored hull
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.78, 14, 10), armorMat);
  body.castShadow = !isSoftwareGl;
  group.add(body);

  // 2. Crimson optic core
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.38, 10, 8), eyeMat);
  eye.position.z = 0.62;
  group.add(eye);

  // 3. Orbiting gyro ring
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.18, 0.07, 8, 24), eyeMat);
  ring.rotation.x = Math.PI / 2.4;
  group.add(ring);

  // 4 & 5. Side stabilizer fins
  for (const side of [-1, 1]) {
    const fin = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.9, 4), armorMat);
    fin.rotation.z = side * (Math.PI / 2);
    fin.position.x = side * 1.1;
    group.add(fin);
  }

  return {group, ring};
}

export function buildGameEntities(
  config: CustomGameConfig,
  spec: WorldSpec,
  heightAt: HeightSampler,
  spawnPos: THREE.Vector3,
  maxRadius: number,
  isSoftwareGl: boolean,
  raceTrack?: BuiltRaceTrack | null,
): BuiltGameEntities {
  const gameGroup = new THREE.Group();
  const targets: GameTargetItem[] = [];
  const hazards: GameHazardItem[] = [];
  const rand = mulberry32(spec.seed + config.targetCount * 31 + config.hazardCount * 17);

  const safeMaxR = Math.max(24, maxRadius - 10);

  if (config.genre === 'race' && raceTrack) {
    // Place checkpoint gates evenly around the carved asphalt racing circuit
    // Final gate sits right at the start/finish gantry (t = 0) so completing a lap finishes cleanly
    const count = config.targetCount;
    const sampleCount = raceTrack.samples.length;

    for (let i = 0; i < count; i++) {
      const frac = i === count - 1 ? 0 : (i + 1) / count;
      const sampleIdx = Math.floor(frac * sampleCount) % sampleCount;
      const s = raceTrack.samples[sampleIdx];
      const yaw = Math.atan2(-s.tangent.x, -s.tangent.z);
      const halfSpan = raceTrack.roadHalfWidth + 0.35;

      const {group, core, ring, beacon} = createCheckpointGateGroup(
        i === 0,
        isSoftwareGl,
        halfSpan,
      );
      group.position.copy(s.pos);
      group.rotation.y = yaw;
      gameGroup.add(group);

      targets.push({
        id: i,
        kind: 'gate',
        group,
        coreMesh: core,
        ringMesh: ring,
        beaconMesh: beacon,
        position: new THREE.Vector3(s.pos.x, s.pos.y + 1.8, s.pos.z),
        collected: false,
        baseY: s.pos.y,
      });
    }
  } else if (config.genre === 'race') {
    // Fallback sequential winding checkpoint course (e.g. Photo Terrain Race)
    let curAngle = -Math.PI / 2;
    let curX = spawnPos.x;
    let curZ = spawnPos.z - 14;

    for (let i = 0; i < config.targetCount; i++) {
      const y = Math.max(heightAt(curX, curZ), spec.waterEnabled ? spec.waterLevel + 0.3 : -99);
      const {group, core, ring, beacon} = createCheckpointGateGroup(i === 0, isSoftwareGl);
      group.position.set(curX, y, curZ);
      group.rotation.y = curAngle + Math.PI / 2;
      gameGroup.add(group);

      targets.push({
        id: i,
        kind: 'gate',
        group,
        coreMesh: core,
        ringMesh: ring,
        beaconMesh: beacon,
        position: new THREE.Vector3(curX, y + 1.8, curZ),
        collected: false,
        baseY: y,
      });

      curAngle += (rand() - 0.5) * 0.95;
      const stepDist = 15 + rand() * 8;
      let nextX = curX + Math.cos(curAngle) * stepDist;
      let nextZ = curZ + Math.sin(curAngle) * stepDist;
      const distOrigin = Math.hypot(nextX, nextZ);
      if (distOrigin > safeMaxR) {
        curAngle += Math.PI * 0.65;
        nextX = curX + Math.cos(curAngle) * stepDist;
        nextZ = curZ + Math.sin(curAngle) * stepDist;
      }
      curX = THREE.MathUtils.clamp(nextX, -safeMaxR, safeMaxR);
      curZ = THREE.MathUtils.clamp(nextZ, -safeMaxR, safeMaxR);
    }
  } else if (config.genre === 'flight') {
    // Sweeping aerial sky-ring slalom course across peaks, valleys, and coastal skies
    const count = config.targetCount;
    const baseRadius = Math.min(72, safeMaxR * 0.72);
    const points: THREE.Vector3[] = [];

    for (let i = 0; i < count; i++) {
      const frac = i / count;
      const theta = frac * Math.PI * 2 - Math.PI * 0.5;
      const rMod = baseRadius * (0.72 + 0.28 * Math.sin(theta * 2));
      const x = Math.cos(theta) * rMod;
      const z = Math.sin(theta) * rMod * 0.88;
      const ground = Math.max(heightAt(x, z), spec.waterEnabled ? spec.waterLevel : -5);
      const altitudeOffset = 14 + Math.sin(frac * Math.PI * 4) * 5.5 + (i % 3) * 2.2;
      points.push(new THREE.Vector3(x, ground + altitudeOffset, z));
    }

    for (let i = 0; i < count; i++) {
      const cur = points[i];
      const next = points[(i + 1) % count];
      const dir = new THREE.Vector3().subVectors(next, cur).normalize();
      const yaw = Math.atan2(-dir.x, -dir.z);
      const pitch = Math.asin(THREE.MathUtils.clamp(dir.y, -0.5, 0.5));

      const {group, core, ring} = createSkyRingGroup(i === 0, spec.accentGlowHex);
      group.position.copy(cur);
      group.rotation.order = 'YXZ';
      group.rotation.y = yaw;
      group.rotation.x = pitch;
      gameGroup.add(group);

      targets.push({
        id: i,
        kind: 'skyring',
        group,
        coreMesh: core,
        ringMesh: ring,
        position: cur.clone(),
        collected: false,
        baseY: cur.y,
      });
    }
  } else {
    // Scattered Relic Beacons for 'collect' or 'survival'
    for (let i = 0; i < config.targetCount; i++) {
      let x = 0;
      let z = 0;
      let y = 0;

      for (let attempt = 0; attempt < 25; attempt++) {
        const angle = rand() * Math.PI * 2;
        const dist = 12 + rand() * (safeMaxR - 14);
        x = Math.cos(angle) * dist;
        z = Math.sin(angle) * dist;
        y = heightAt(x, z);
        if (!spec.waterEnabled || y >= spec.waterLevel + 0.35) break;
      }

      const {group, core, ring} = createRelicGroup('#F59E0B', isSoftwareGl);
      group.position.set(x, y, z);
      gameGroup.add(group);

      targets.push({
        id: i,
        kind: 'relic',
        group,
        coreMesh: core,
        ringMesh: ring,
        position: new THREE.Vector3(x, y + 1.65, z),
        collected: false,
        baseY: y,
      });
    }
  }

  // Patrolling Sentinels (ground or airborne in flight mode)
  for (let i = 0; i < config.hazardCount; i++) {
    const angle = (i / Math.max(1, config.hazardCount)) * Math.PI * 2 + rand() * 0.4;
    const dist = 20 + rand() * Math.max(12, safeMaxR - 26);
    const ax = Math.cos(angle) * dist;
    const az = Math.sin(angle) * dist;
    const altOffset = config.genre === 'flight' ? 16 + rand() * 8 : 1.9;
    const ay = heightAt(ax, az) + altOffset;

    const {group, ring} = createSentinelGroup(isSoftwareGl);
    group.position.set(ax, ay, az);
    gameGroup.add(group);

    hazards.push({
      id: i,
      group,
      ringMesh: ring,
      anchor: new THREE.Vector3(ax, ay, az),
      position: new THREE.Vector3(ax, ay, az),
      orbitRadius: 6 + rand() * 9,
      orbitSpeed: (0.45 + rand() * 0.45) * (i % 2 === 0 ? 1 : -1),
      phase: rand() * Math.PI * 2,
    });
  }

  return {gameGroup, targets, hazards};
}
