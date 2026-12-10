import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  autoDetectCarWheels,
  computeWheelSuspensionCompression,
  createDefaultWheelColliderSettings,
  getForwardAxisVector,
  getRollSpinAxisVector,
  stepCarKinematics,
} from './carControllerPhysics';
import type { GameObjectData } from '../types/engine';

test('stepCarKinematics accelerates forward, steers smoothly, and spins wheels proportionally', () => {
  const ws = createDefaultWheelColliderSettings();
  let fwd = 0;
  let steer = 0;
  let spin = 0;

  for (let i = 0; i < 60; i++) {
    const res = stepCarKinematics({
      dt: 1 / 60,
      throttle: 1,
      steerInput: 1, // turn left
      handbrake: false,
      forwardSpeed: fwd,
      lateralSpeed: 0,
      verticalSpeed: 0,
      currentSteerDeg: steer,
      groundedWheelCount: 4,
      averageWheelCompression: 0.5,
      motorTorque: 1500,
      brakeTorque: 2600,
      maxSpeedKmh: 110,
      maxSteerAngle: 32,
      mass: 1200,
      wheelSettings: ws,
      wheelbase: 2.6,
      prevWheelSpinRad: spin,
    });
    fwd = res.nextForwardSpeed;
    steer = res.nextSteerDeg;
    spin = res.nextWheelSpinRad;
  }

  assert.ok(fwd > 3.0, `Expected car to accelerate forward, got ${fwd}`);
  assert.ok(steer > 15 && steer <= 32, `Expected smooth steer toward +32 deg, got ${steer}`);
  assert.ok(spin > 1.0, `Expected wheel spin radians to increase, got ${spin}`);
});

test('stepCarKinematics brakes and reverses cleanly when holding reverse', () => {
  const ws = createDefaultWheelColliderSettings();
  let fwd = 12;
  for (let i = 0; i < 120; i++) {
    const res = stepCarKinematics({
      dt: 1 / 60,
      throttle: -1,
      steerInput: 0,
      handbrake: false,
      forwardSpeed: fwd,
      lateralSpeed: 0,
      verticalSpeed: 0,
      currentSteerDeg: 0,
      groundedWheelCount: 4,
      averageWheelCompression: 0.5,
      motorTorque: 1400,
      brakeTorque: 2800,
      maxSpeedKmh: 100,
      maxSteerAngle: 30,
      mass: 1200,
      wheelSettings: ws,
      wheelbase: 2.6,
      prevWheelSpinRad: 0,
    });
    fwd = res.nextForwardSpeed;
  }

  assert.ok(fwd < -1.0, `Expected car to brake to zero then reverse, got ${fwd}`);
});

test('computeWheelSuspensionCompression distinguishes grounded compression vs airborne droop', () => {
  const grounded = computeWheelSuspensionCompression({
    hitDistance: 0.5, // radius=0.38 + remaining=0.12 (half of 0.24 suspensionDistance)
    wheelRadius: 0.38,
    suspensionDistance: 0.24,
    targetPosition: 0.5,
    verticalSpeed: 0,
    springStrength: 32000,
    damperStrength: 4200,
    mass: 1200,
  });
  assert.equal(grounded.grounded, true);
  assert.ok(Math.abs(grounded.compression - 0.5) < 0.01);
  assert.ok(Math.abs(grounded.wheelTravelOffsetY) < 0.01);

  const airborne = computeWheelSuspensionCompression({
    hitDistance: null,
    wheelRadius: 0.38,
    suspensionDistance: 0.24,
    targetPosition: 0.5,
    verticalSpeed: 0,
    springStrength: 32000,
    damperStrength: 4200,
    mass: 1200,
  });
  assert.equal(airborne.grounded, false);
  assert.equal(airborne.compression, 0);
  assert.ok(airborne.wheelTravelOffsetY < -0.1);
});

test('wheel roll spin axis rotates top of wheel toward forward vector for all 4 forward axes', () => {
  for (const axis of ['+z', '-z', '+x', '-x'] as const) {
    const fwd = getForwardAxisVector(axis);
    const spinAxis = getRollSpinAxisVector(axis);
    const q = new THREE.Quaternion().setFromAxisAngle(spinAxis, 0.2);
    const topDir = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
    assert.ok(
      topDir.dot(fwd) > 0.15,
      `Expected +Y top point to roll toward forward ${axis}, dot=${topDir.dot(fwd)}`
    );
  }
});

test('autoDetectCarWheels detects Wheel_FL/FR/RL/RR with underscore separators', () => {
  const carObj = new THREE.Object3D();
  const mkGo = (id: number, name: string, parentId: number | null): GameObjectData => ({
    id,
    name,
    type: 'mesh',
    object3D: parentId ? new THREE.Object3D() : carObj,
    active: true,
    components: [],
    meta: {},
    parentId,
  });
  const car = mkGo(1, 'Voiture', null);
  const fl = mkGo(2, 'Wheel_FL', 1);
  const fr = mkGo(3, 'Wheel_FR', 1);
  const rl = mkGo(4, 'Wheel_RL', 1);
  const rr = mkGo(5, 'Wheel_RR', 1);

  const detected = autoDetectCarWheels(car, [car, fl, fr, rl, rr]);
  assert.deepEqual(detected, {
    frontLeftWheelId: 2,
    frontRightWheelId: 3,
    rearLeftWheelId: 4,
    rearRightWheelId: 5,
  });
});
