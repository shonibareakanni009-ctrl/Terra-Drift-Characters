import * as THREE from 'three';

/**
 * Three.js r128+ safe capsule geometry (THREE.CapsuleGeometry was added in r139).
 */
export function createCapsuleGeometry(
  radius: number,
  length: number,
  capSegments = 4,
  radialSegments = 8,
): THREE.LatheGeometry {
  const halfLen = length * 0.5;
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= capSegments; i++) {
    const t = -Math.PI / 2 + (i / capSegments) * (Math.PI / 2);
    pts.push(new THREE.Vector2(Math.max(0, Math.cos(t) * radius), -halfLen + Math.sin(t) * radius));
  }
  for (let i = 0; i <= capSegments; i++) {
    const t = (i / capSegments) * (Math.PI / 2);
    pts.push(new THREE.Vector2(Math.max(0, Math.cos(t) * radius), halfLen + Math.sin(t) * radius));
  }
  return new THREE.LatheGeometry(pts, radialSegments);
}

/**
 * Sets sRGB color space on modern Three.js (r152+) or sRGBEncoding on older versions (r128).
 */
export function setTextureSRGB(tex: THREE.Texture): void {
  const ns = THREE as unknown as Record<string, unknown>;
  const srgbSpace = ns['SRGBColorSpace'];
  if (typeof srgbSpace === 'string') {
    (tex as unknown as Record<string, unknown>)['colorSpace'] = srgbSpace;
  } else if (typeof ns['sRGBEncoding'] === 'number') {
    (tex as unknown as Record<string, unknown>)['encoding'] = ns['sRGBEncoding'];
  }
}

/**
 * Numeric sheen + sheenColor + sheenRoughness were introduced in Three.js r132.
 * On r128, sheen expected a Color object rather than a number.
 */
export function supportsModernSheen(): boolean {
  const rev = Number((THREE as unknown as {REVISION?: string}).REVISION);
  return Number.isFinite(rev) && rev >= 132;
}

export interface ArticulatedHand {
  wristPivot: THREE.Group;
  palm: THREE.Object3D;
  fingerProximal: THREE.Group[];
  fingerDistal: THREE.Group[];
  thumbPivot: THREE.Group;
  thumbTip: THREE.Group;
  baseSpread: number[];
  side: -1 | 1;
}

export interface ArticulatedHandOptions {
  side: -1 | 1;
  skinOrPalmMat: THREE.Material;
  knuckleMat: THREE.Material;
  tipMat?: THREE.Material;
  scale?: number;
  isMech?: boolean;
}

/**
 * Shared articulated hand builder for ALL characters (human & robot).
 * Features a wrist pivot, sculpted palm, knuckle ridge, opposable thumb,
 * and 4 two-segment fingers that open, relax, splay, and curl smoothly.
 */
export function createArticulatedHand(opts: ArticulatedHandOptions): ArticulatedHand {
  const {side, skinOrPalmMat, knuckleMat, tipMat, scale = 1, isMech = false} = opts;
  const wristPivot = new THREE.Group();
  wristPivot.name = side === -1 ? 'LeftWrist' : 'RightWrist';

  const handScale = new THREE.Group();
  handScale.scale.setScalar(scale);
  wristPivot.add(handScale);

  // Sculpted palm (wider across knuckles, tapered softly at wrist)
  const palmGeo = isMech
    ? new THREE.BoxGeometry(0.088, 0.095, 0.042)
    : new THREE.BoxGeometry(0.058, 0.072, 0.025);
  const palm = new THREE.Mesh(palmGeo, skinOrPalmMat);
  palm.position.set(0, isMech ? -0.048 : -0.036, 0);
  handScale.add(palm);

  if (!isMech) {
    // Organic rounded back/thenar cushion for human hands
    const cushion = new THREE.Mesh(new THREE.SphereGeometry(0.034, 10, 8), skinOrPalmMat);
    cushion.scale.set(0.95, 1.08, 0.45);
    cushion.position.set(0, -0.038, 0.002);
    handScale.add(cushion);

    const thenar = new THREE.Mesh(new THREE.SphereGeometry(0.019, 8, 8), skinOrPalmMat);
    thenar.scale.set(0.85, 1.25, 0.72);
    thenar.position.set(-side * 0.022, -0.028, 0.009);
    handScale.add(thenar);
  } else {
    // Back-of-hand armor plate for mech hands
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.074, 0.068, 0.018), knuckleMat);
    plate.position.set(0, -0.045, -0.026);
    handScale.add(plate);
  }

  // Natural finger placement from pinky side to index side (right hand thumb on -X medial? Wait: palm faces -Z?
  // With character facing +Z, arms hang down: palms naturally face inward toward hips!
  // So left hand (side = -1): thumb points forward (+Z) or medial (+X). Let's keep thumb toward +X for left, -X for right (palms facing -Z/+Z cleanly).
  const fingerSpecs = isMech
    ? [
        {x: -0.03, pLen: 0.038, dLen: 0.034, r: 0.0105, spread: -0.09},
        {x: -0.01, pLen: 0.044, dLen: 0.038, r: 0.0112, spread: -0.03},
        {x: 0.01, pLen: 0.041, dLen: 0.036, r: 0.0108, spread: 0.03},
        {x: 0.03, pLen: 0.034, dLen: 0.03, r: 0.0098, spread: 0.09},
      ]
    : [
        {x: -0.022, pLen: 0.026, dLen: 0.023, r: 0.0068, spread: -0.09},
        {x: -0.0075, pLen: 0.031, dLen: 0.026, r: 0.0074, spread: -0.03},
        {x: 0.0075, pLen: 0.029, dLen: 0.025, r: 0.0071, spread: 0.03},
        {x: 0.022, pLen: 0.023, dLen: 0.02, r: 0.0062, spread: 0.09},
      ];

  // Mirror finger length ordering so index is on the thumb side for each hand
  const orderedSpecs =
    side === 1
      ? fingerSpecs
      : [
          {...fingerSpecs[3], x: -0.022 * (isMech ? 1.36 : 1), spread: -0.09},
          {...fingerSpecs[2], x: -0.0075 * (isMech ? 1.33 : 1), spread: -0.03},
          {...fingerSpecs[1], x: 0.0075 * (isMech ? 1.33 : 1), spread: 0.03},
          {...fingerSpecs[0], x: 0.022 * (isMech ? 1.36 : 1), spread: 0.09},
        ];

  const fingerProximal: THREE.Group[] = [];
  const fingerDistal: THREE.Group[] = [];
  const baseSpread: number[] = [];
  const knuckleY = isMech ? -0.095 : -0.072;

  for (const spec of orderedSpecs) {
    // Knuckle joint bead
    const knuckle = new THREE.Mesh(
      new THREE.SphereGeometry(spec.r * (isMech ? 1.18 : 1.08), 8, 8),
      knuckleMat,
    );
    knuckle.position.set(spec.x, knuckleY, 0);
    handScale.add(knuckle);

    const proxPivot = new THREE.Group();
    proxPivot.position.set(spec.x, knuckleY, 0);
    proxPivot.rotation.z = spec.spread;
    handScale.add(proxPivot);

    const proxSeg = new THREE.Mesh(
      createCapsuleGeometry(spec.r, spec.pLen, 4, 8),
      skinOrPalmMat,
    );
    proxSeg.position.y = -spec.pLen * 0.55;
    proxPivot.add(proxSeg);

    const midJoint = new THREE.Mesh(
      new THREE.SphereGeometry(spec.r * 0.96, 8, 6),
      isMech ? knuckleMat : skinOrPalmMat,
    );
    midJoint.position.y = -spec.pLen * 1.1;
    proxPivot.add(midJoint);

    const distPivot = new THREE.Group();
    distPivot.position.y = -spec.pLen * 1.1;
    proxPivot.add(distPivot);

    const distSeg = new THREE.Mesh(
      createCapsuleGeometry(spec.r * 0.9, spec.dLen, 4, 8),
      skinOrPalmMat,
    );
    distSeg.position.y = -spec.dLen * 0.55;
    distPivot.add(distSeg);

    if (tipMat) {
      const tip = new THREE.Mesh(
        new THREE.BoxGeometry(spec.r * 1.15, spec.dLen * 0.42, spec.r * 0.42),
        tipMat,
      );
      // Dorsal side (-Z) faces outward when fingers curl forward into the palm (+Z)
      tip.position.set(0, -spec.dLen * 0.88, -spec.r * 0.72);
      distPivot.add(tip);
    }

    fingerProximal.push(proxPivot);
    fingerDistal.push(distPivot);
    baseSpread.push(spec.spread);
  }

  // Opposable articulated thumb with base metacarpal & bending tip
  const thumbPivot = new THREE.Group();
  thumbPivot.position.set(
    -side * (isMech ? 0.048 : 0.031),
    isMech ? -0.042 : -0.03,
    isMech ? 0.016 : 0.011,
  );
  thumbPivot.rotation.z = side * -0.58;
  thumbPivot.rotation.x = -0.34;
  handScale.add(thumbPivot);

  const thumbBaseJoint = new THREE.Mesh(
    new THREE.SphereGeometry(isMech ? 0.013 : 0.009, 8, 8),
    knuckleMat,
  );
  thumbPivot.add(thumbBaseJoint);

  const thumbLen1 = isMech ? 0.032 : 0.022;
  const thumbLen2 = isMech ? 0.028 : 0.02;
  const thumbR = isMech ? 0.0115 : 0.0076;

  const thumbSeg1 = new THREE.Mesh(
    createCapsuleGeometry(thumbR, thumbLen1, 4, 8),
    skinOrPalmMat,
  );
  thumbSeg1.position.y = -thumbLen1 * 0.55;
  thumbPivot.add(thumbSeg1);

  const thumbTip = new THREE.Group();
  thumbTip.position.y = -thumbLen1 * 1.08;
  thumbPivot.add(thumbTip);

  const thumbSeg2 = new THREE.Mesh(
    createCapsuleGeometry(thumbR * 0.9, thumbLen2, 4, 8),
    skinOrPalmMat,
  );
  thumbSeg2.position.y = -thumbLen2 * 0.55;
  thumbTip.add(thumbSeg2);

  if (tipMat) {
    const thumbNail = new THREE.Mesh(
      new THREE.BoxGeometry(thumbR * 1.1, thumbLen2 * 0.42, thumbR * 0.4),
      tipMat,
    );
    thumbNail.position.set(0, -thumbLen2 * 0.86, -thumbR * 0.7);
    thumbTip.add(thumbNail);
  }

  return {
    wristPivot,
    palm,
    fingerProximal,
    fingerDistal,
    thumbPivot,
    thumbTip,
    baseSpread,
    side,
  };
}

/**
 * Smoothly animate wrist bend/tilt, finger curl (0 = open, 1 = fist),
 * and finger splay (0 = together, 1 = wide wave/glide).
 */
export function updateArticulatedHand(
  hand: ArticulatedHand,
  curl: number,
  spread: number,
  wristX: number,
  wristZ: number,
  dt: number,
) {
  hand.wristPivot.rotation.x = THREE.MathUtils.damp(hand.wristPivot.rotation.x, wristX, 14, dt);
  hand.wristPivot.rotation.z = THREE.MathUtils.damp(hand.wristPivot.rotation.z, wristZ, 14, dt);

  const proxCurl = -curl * 1.25;
  const distCurl = -curl * 1.05;

  for (let i = 0; i < hand.fingerProximal.length; i++) {
    const cascade = 1 + i * 0.08; // subtle natural pinky-to-index curl progression
    const pTarget = proxCurl * (hand.side === 1 ? cascade : 1.24 - i * 0.08);
    const dTarget = distCurl * (hand.side === 1 ? cascade : 1.24 - i * 0.08);
    const sTarget = hand.baseSpread[i] * (0.4 + spread * 1.55);

    const prox = hand.fingerProximal[i];
    const dist = hand.fingerDistal[i];
    prox.rotation.x = THREE.MathUtils.damp(prox.rotation.x, pTarget, 16, dt);
    prox.rotation.z = THREE.MathUtils.damp(prox.rotation.z, sTarget, 14, dt);
    dist.rotation.x = THREE.MathUtils.damp(dist.rotation.x, dTarget, 16, dt);
  }

  const tBaseZ = hand.side * -(0.52 + spread * 0.22 - curl * 0.24);
  const tBaseX = -0.25 - curl * 0.55;
  hand.thumbPivot.rotation.z = THREE.MathUtils.damp(hand.thumbPivot.rotation.z, tBaseZ, 14, dt);
  hand.thumbPivot.rotation.x = THREE.MathUtils.damp(hand.thumbPivot.rotation.x, tBaseX, 14, dt);
  hand.thumbTip.rotation.x = THREE.MathUtils.damp(hand.thumbTip.rotation.x, -curl * 0.72, 16, dt);
}

/**
 * Biomechanical stride solver with natural double-peak knee flexion
 * (cushion bend on heel strike + deep swing bend when pulling leg forward)
 * and realistic ankle pitch (heel strike toe-up -> flat stance -> toe-off push).
 */
export function computeBiomechStride(phase: number, isRun: boolean) {
  const s = Math.sin(phase);
  const c = Math.cos(phase);

  // Hip swing
  const hipX = isRun ? -s * 0.86 : -s * 0.5;

  // Double-peak knee flexion:
  // 1) Swing peak when bringing leg forward (s < 0, c > 0)
  // 2) Stance cushion bend right after heel strike (subtle shock absorption)
  const swingKnee = Math.max(0, Math.sin(phase + 0.62));
  const stanceCushion = Math.max(0, Math.sin(phase * 2 - 0.65)) * (isRun ? 0.16 : 0.11);
  const kneeX = isRun
    ? swingKnee * 1.02 + stanceCushion + 0.08
    : swingKnee * 0.56 + stanceCushion;

  // Realistic ankle pitch (relative to shin):
  // s > 0 => leg swung forward (+Z): negative X lifts toes up for heel strike
  // s < 0 => leg swung backward (-Z): positive X points toes down for push-off
  const toeLift = Math.max(0, s) * (isRun ? -0.24 : -0.2);
  const pushOff = Math.max(0, -s * Math.max(0, c + 0.28)) * (isRun ? 0.5 : 0.36);
  const ankleX = toeLift + pushOff - kneeX * 0.16;

  return {hipX, kneeX, ankleX};
}
