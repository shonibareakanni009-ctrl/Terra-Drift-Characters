import * as THREE from 'three';

export interface BuiltAirplane {
  group: THREE.Group;
  propeller: THREE.Group;
  leftAileron: THREE.Mesh;
  rightAileron: THREE.Mesh;
}

export function createAirplaneModel(
  accentHex: string,
  isSoftwareGl: boolean,
): BuiltAirplane {
  const group = new THREE.Group();

  const fuselageMat = new THREE.MeshPhysicalMaterial({
    color: 0xf1f5f9,
    roughness: 0.24,
    metalness: 0.35,
    clearcoat: 0.85,
    clearcoatRoughness: 0.14,
  });

  const trimMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    roughness: 0.28,
    metalness: 0.45,
  });

  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.35,
    metalness: 0.8,
  });

  const canopyMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    roughness: 0.08,
    metalness: 0.15,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    transparent: isSoftwareGl,
    opacity: isSoftwareGl ? 0.82 : 0.94,
  });

  const strobeMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x38bdf8,
    emissiveIntensity: 2.2,
    roughness: 0.2,
  });

  // 1. Sleek tapered fuselage via LatheGeometry (aligned along -Z forward)
  const fuseProfile = [
    new THREE.Vector2(0.01, -1.95), // tail tip
    new THREE.Vector2(0.18, -1.45),
    new THREE.Vector2(0.38, -0.45),
    new THREE.Vector2(0.46, 0.35), // cockpit section
    new THREE.Vector2(0.42, 1.15), // engine cowling
    new THREE.Vector2(0.28, 1.48), // nose front
    new THREE.Vector2(0.01, 1.52),
  ];
  const fuseGeo = new THREE.LatheGeometry(fuseProfile, 16);
  fuseGeo.rotateX(-Math.PI / 2); // +Z nose -> rotate so nose faces -Z
  const fuselage = new THREE.Mesh(fuseGeo, fuselageMat);
  fuselage.castShadow = !isSoftwareGl;
  fuselage.receiveShadow = true;
  group.add(fuselage);

  // 2. Engine cowling ring
  const cowl = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32, 0.43, 0.42, 16),
    darkMetalMat,
  );
  cowl.rotation.x = Math.PI / 2;
  cowl.position.z = -1.28;
  cowl.castShadow = !isSoftwareGl;
  group.add(cowl);

  // 3. Tinted bubble cockpit canopy
  const canopyGeo = new THREE.SphereGeometry(0.34, 16, 12);
  canopyGeo.scale(0.88, 0.72, 1.95);
  const canopy = new THREE.Mesh(canopyGeo, canopyMat);
  canopy.position.set(0, 0.34, -0.18);
  group.add(canopy);

  // 4. Swept main wings (composite ExtrudeGeometry airfoil)
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, 0.35);
  wingShape.lineTo(2.45, -0.32);
  wingShape.lineTo(2.45, -0.78);
  wingShape.lineTo(0, -0.52);
  wingShape.lineTo(-2.45, -0.78);
  wingShape.lineTo(-2.45, -0.32);
  wingShape.closePath();

  const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
    depth: 0.08,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.04,
    bevelSegments: 2,
  });
  wingGeo.rotateX(Math.PI / 2);
  const mainWing = new THREE.Mesh(wingGeo, fuselageMat);
  mainWing.position.set(0, -0.02, -0.22);
  mainWing.castShadow = !isSoftwareGl;
  mainWing.receiveShadow = true;
  group.add(mainWing);

  // 5 & 6. Left & right colored wingtip accent panels / ailerons
  const aileronGeo = new THREE.BoxGeometry(0.82, 0.06, 0.24);
  const leftAileron = new THREE.Mesh(aileronGeo, trimMat);
  leftAileron.position.set(-1.65, -0.04, 0.42);
  group.add(leftAileron);

  const rightAileron = new THREE.Mesh(aileronGeo, trimMat);
  rightAileron.position.set(1.65, -0.04, 0.42);
  group.add(rightAileron);

  // 7 & 8. Wingtip pods + navigation strobes
  for (const side of [-1, 1]) {
    const pod = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.08, 0.52, 4, 8),
      darkMetalMat,
    );
    pod.rotation.x = Math.PI / 2;
    pod.position.set(side * 2.48, -0.04, 0.28);
    group.add(pod);

    const light = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 8), strobeMat);
    light.position.set(side * 2.48, -0.04, 0.02);
    group.add(light);
  }

  // 9. Horizontal tail stabilizers
  const tailPlane = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.06, 0.46), trimMat);
  tailPlane.position.set(0, 0.08, 1.56);
  tailPlane.castShadow = !isSoftwareGl;
  group.add(tailPlane);

  // 10. Vertical rudder tail fin
  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0);
  finShape.lineTo(0.68, 0);
  finShape.lineTo(0.28, 0.85);
  finShape.lineTo(-0.08, 0.85);
  finShape.closePath();

  const finGeo = new THREE.ExtrudeGeometry(finShape, {
    depth: 0.06,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.02,
    bevelSegments: 2,
  });
  finGeo.rotateY(Math.PI / 2);
  const tailFin = new THREE.Mesh(finGeo, trimMat);
  tailFin.position.set(-0.03, 0.08, 1.72);
  tailFin.castShadow = !isSoftwareGl;
  group.add(tailFin);

  // 11. Nose spinner + 3-blade propeller assembly
  const propeller = new THREE.Group();
  propeller.position.set(0, 0, -1.55);

  const spinner = new THREE.Mesh(
    new THREE.ConeGeometry(0.18, 0.36, 12),
    trimMat,
  );
  spinner.rotation.x = -Math.PI / 2;
  spinner.position.z = -0.14;
  propeller.add(spinner);

  const bladeGeo = new THREE.BoxGeometry(0.11, 0.72, 0.025);
  for (let b = 0; b < 3; b++) {
    const blade = new THREE.Mesh(bladeGeo, darkMetalMat);
    const angle = (b / 3) * Math.PI * 2;
    blade.position.set(Math.cos(angle) * 0.38, Math.sin(angle) * 0.38, 0);
    blade.rotation.z = angle + Math.PI / 2;
    blade.rotation.y = 0.28;
    propeller.add(blade);
  }
  group.add(propeller);

  return {group, propeller, leftAileron, rightAileron};
}

export function createSkyRingGroup(
  active: boolean,
  accentHex: string,
): {group: THREE.Group; core: THREE.Mesh; ring: THREE.Mesh} {
  const group = new THREE.Group();

  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.35,
    metalness: 0.78,
  });

  const glowHex = active ? 0x38bdf8 : 0x64748b;
  const glowMat = new THREE.MeshStandardMaterial({
    color: glowHex,
    emissive: glowHex,
    emissiveIntensity: active ? 2.2 : 0.32,
    roughness: 0.18,
    metalness: 0.65,
  });

  const beaconMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: accentHex,
    emissiveIntensity: active ? 1.8 : 0.3,
    roughness: 0.25,
  });

  // Outer structural hoop (generous 4.8m flight radius)
  const outerFrame = new THREE.Mesh(new THREE.TorusGeometry(5.1, 0.18, 10, 32), frameMat);
  group.add(outerFrame);

  // Inner luminous target ring
  const ring = new THREE.Mesh(new THREE.TorusGeometry(4.65, 0.14, 10, 32), glowMat);
  group.add(ring);

  // Center holographic diamond marker
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.62, 0), glowMat);
  group.add(core);

  // 4 radial directional fins around the ring
  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.9, 0.35), beaconMat);
    fin.position.set(Math.cos(ang) * 5.25, Math.sin(ang) * 5.25, 0);
    fin.rotation.z = ang + Math.PI / 2;
    group.add(fin);
  }

  return {group, core, ring};
}
