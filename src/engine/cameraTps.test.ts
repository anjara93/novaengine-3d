import test from 'node:test';
import assert from 'node:assert/strict';
import { stepCameraTpsMath } from './cameraTps';

test('stepCameraTpsMath smoothly damps toward behind-target framing without jitter', () => {
  let camPos: { x: number; y: number; z: number } | null = { x: 0, y: 3, z: -12 };
  let lookAt: { x: number; y: number; z: number } | null = { x: 0, y: 1, z: 0 };
  let yaw: number | null = 0;

  // Target advances to z = 20
  for (let i = 0; i < 45; i++) {
    const out = stepCameraTpsMath({
      dt: 1 / 60,
      targetPos: { x: 0, y: 0.5, z: 20 },
      targetYawRad: 0,
      targetSpeedKmh: 72,
      distance: 7,
      height: 2.5,
      sideOffset: 0,
      lookAtHeight: 1.0,
      pitchAngleDeg: 10,
      positionDamping: 8,
      rotationDamping: 6,
      followTargetRotation: true,
      autoRecenter: true,
      orbitYawOffset: 0,
      orbitPitchOffset: 0,
      isOrbitingMouse: false,
      baseFov: 60,
      dynamicFovBoost: 10,
      prevCamPos: camPos,
      prevLookAt: lookAt,
      prevFollowedYaw: yaw,
    });
    camPos = out.smoothedPos;
    lookAt = out.smoothedLookAt;
    yaw = out.followedYaw;
  }

  assert.ok(camPos!.z > 11 && camPos!.z < 14.5, `Expected smooth follow near z~13, got ${camPos!.z}`);
  assert.ok(lookAt!.z > 19, `Expected lookAt near target z=20, got ${lookAt!.z}`);
});

test('stepCameraTpsMath auto-recenters manual mouse orbit when driving and boosts FOV with speed', () => {
  const out = stepCameraTpsMath({
    dt: 0.05,
    targetPos: { x: 0, y: 0, z: 0 },
    targetYawRad: 0,
    targetSpeedKmh: 100,
    distance: 6,
    height: 2.4,
    sideOffset: 0,
    lookAtHeight: 1,
    pitchAngleDeg: 12,
    positionDamping: 8,
    rotationDamping: 6,
    followTargetRotation: true,
    autoRecenter: true,
    orbitYawOffset: 1.0,
    orbitPitchOffset: 0,
    isOrbitingMouse: false,
    baseFov: 60,
    dynamicFovBoost: 10,
    prevCamPos: { x: 0, y: 2.4, z: -6 },
    prevLookAt: { x: 0, y: 1, z: 0 },
    prevFollowedYaw: 0,
  });

  assert.ok(out.nextOrbitYawOffset < 1.0, 'Expected manual orbit yaw to recenter while moving');
  assert.equal(out.nextFov, 70);
});
