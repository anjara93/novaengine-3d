import * as THREE from 'three';
import type {
  CarControllerComponent,
  CarForwardAxis,
  GameObjectData,
  WheelColliderSettings,
} from '../types/engine';

export const HIERARCHY_DRAG_MIME = 'application/x-nova-hierarchy-go';

export interface HierarchyDragPayload {
  goId: number;
  name: string;
  type: GameObjectData['type'];
}

export function createDefaultWheelColliderSettings(): WheelColliderSettings {
  return {
    radius: 0.38,
    suspensionDistance: 0.24,
    springStrength: 32000,
    damperStrength: 4200,
    targetPosition: 0.5,
    forwardFriction: 1.0,
    sidewaysFriction: 1.0,
    wheelMass: 20,
  };
}

export function createDefaultCarControllerComponent(): CarControllerComponent {
  return {
    id: 'comp_' + Math.random().toString(36).slice(2, 9),
    kind: 'car_controller',
    category: 'physics',
    enabled: true,
    frontLeftWheelId: null,
    frontRightWheelId: null,
    rearLeftWheelId: null,
    rearRightWheelId: null,
    motorTorque: 1400,
    brakeTorque: 2600,
    maxSpeedKmh: 110,
    maxSteerAngle: 32,
    driveType: 'awd',
    forwardAxis: '+z',
    mass: 1200,
    downforce: 80,
    wheelSettings: createDefaultWheelColliderSettings(),
  };
}

export function getForwardAxisVector(axis: CarForwardAxis, out = new THREE.Vector3()): THREE.Vector3 {
  switch (axis) {
    case '-z':
      return out.set(0, 0, -1);
    case '+x':
      return out.set(1, 0, 0);
    case '-x':
      return out.set(-1, 0, 0);
    case '+z':
    default:
      return out.set(0, 0, 1);
  }
}

/**
 * Car-local axle axis (Right) such that forward × up gives right vector:
 * Used for wheel roll direction around axle.
 */
export function getRightAxisVector(axis: CarForwardAxis, out = new THREE.Vector3()): THREE.Vector3 {
  switch (axis) {
    case '-z':
      return out.set(1, 0, 0);
    case '+x':
      return out.set(0, 0, 1);
    case '-x':
      return out.set(0, 0, -1);
    case '+z':
    default:
      return out.set(-1, 0, 0);
  }
}

/**
 * Axis around which a wheel spins when rolling forward (up × forward).
 */
export function getRollSpinAxisVector(axis: CarForwardAxis, out = new THREE.Vector3()): THREE.Vector3 {
  switch (axis) {
    case '-z':
      return out.set(-1, 0, 0);
    case '+x':
      return out.set(0, 0, -1);
    case '-x':
      return out.set(0, 0, 1);
    case '+z':
    default:
      return out.set(1, 0, 0);
  }
}

export function estimateWheelRadiusFromObject(object3D: THREE.Object3D): number | null {
  object3D.updateMatrixWorld(true);
  const box = new THREE.Box3();
  let hasMesh = false;
  object3D.traverse((child) => {
    if (child instanceof THREE.Mesh && !child.userData?.editorOnly && child.geometry) {
      child.geometry.computeBoundingBox();
      if (child.geometry.boundingBox) {
        const b = child.geometry.boundingBox.clone().applyMatrix4(child.matrixWorld);
        box.union(b);
        hasMesh = true;
      }
    }
  });
  if (!hasMesh || box.isEmpty()) return null;
  const size = new THREE.Vector3();
  box.getSize(size);
  const diameter = Math.max(size.y, Math.min(size.x, size.z) <= size.y ? size.y : Math.max(size.x, size.z));
  const r = diameter * 0.5;
  return r > 0.04 ? Number(r.toFixed(3)) : null;
}

export function autoDetectCarWheels(
  carGo: GameObjectData,
  gameObjects: GameObjectData[]
): Partial<Pick<CarControllerComponent, 'frontLeftWheelId' | 'frontRightWheelId' | 'rearLeftWheelId' | 'rearRightWheelId'>> {
  // Collect direct or nested children of carGo (excluding carGo itself)
  const descendants: GameObjectData[] = [];
  const parentMap = new Map<number, GameObjectData>();
  for (const g of gameObjects) parentMap.set(g.id, g);
  const isDescendant = (g: GameObjectData): boolean => {
    let pid = g.parentId ?? null;
    let guard = 0;
    while (pid && guard++ < 64) {
      if (pid === carGo.id) return true;
      pid = parentMap.get(pid)?.parentId ?? null;
    }
    return false;
  };
  for (const g of gameObjects) {
    if (g.id !== carGo.id && g.active && isDescendant(g)) {
      descendants.push(g);
    }
  }
  if (descendants.length === 0) return {};

  const result: Partial<Pick<CarControllerComponent, 'frontLeftWheelId' | 'frontRightWheelId' | 'rearLeftWheelId' | 'rearRightWheelId'>> = {};

  // 1. Try semantic name matching first (FL/FR/RL/RR, Avant/Arrière, Wheel, Roue, Pneu)
  const wheelCandidates = descendants.filter((d) =>
    /wheel|roue|pneu|tire|tyre|fl|fr|rl|rr/i.test(d.name)
  );
  const pool = wheelCandidates.length >= 4 ? wheelCandidates : descendants;

  for (const d of pool) {
    const n = d.name.toLowerCase();
    const hasToken = (tokens: string) => new RegExp(`(?:^|[^a-z0-9])(?:${tokens})(?:$|[^a-z0-9])`).test(n);
    const isFront = hasToken('fl|fr|av') || /front|avant/.test(n);
    const isRear = hasToken('rl|rr|ar') || /rear|back|arriere|arrière/.test(n);
    const isLeft = hasToken('fl|rl|g') || /left|gauche/.test(n);
    const isRight = hasToken('fr|rr|d') || /right|droite|droit/.test(n);
    if (isFront && isLeft && !result.frontLeftWheelId) result.frontLeftWheelId = d.id;
    else if (isFront && isRight && !result.frontRightWheelId) result.frontRightWheelId = d.id;
    else if (isRear && isLeft && !result.rearLeftWheelId) result.rearLeftWheelId = d.id;
    else if (isRear && isRight && !result.rearRightWheelId) result.rearRightWheelId = d.id;
  }

  if (
    result.frontLeftWheelId &&
    result.frontRightWheelId &&
    result.rearLeftWheelId &&
    result.rearRightWheelId
  ) {
    return result;
  }

  // 2. Spatial quadrant fallback relative to carGo
  if (pool.length >= 4) {
    carGo.object3D.updateMatrixWorld(true);
    const invCar = carGo.object3D.matrixWorld.clone().invert();
    const wp = new THREE.Vector3();
    const items = pool.slice(0, 4).map((d) => {
      d.object3D.updateMatrixWorld(true);
      d.object3D.getWorldPosition(wp).applyMatrix4(invCar);
      return { id: d.id, x: wp.x, z: wp.z };
    });
    // Sort front (+z) vs rear (-z), and left (+x) vs right (-x)
    const byZ = [...items].sort((a, b) => b.z - a.z);
    const frontTwo = byZ.slice(0, 2).sort((a, b) => b.x - a.x);
    const rearTwo = byZ.slice(2, 4).sort((a, b) => b.x - a.x);
    if (frontTwo.length === 2 && rearTwo.length === 2) {
      return {
        frontLeftWheelId: result.frontLeftWheelId ?? frontTwo[0].id,
        frontRightWheelId: result.frontRightWheelId ?? frontTwo[1].id,
        rearLeftWheelId: result.rearLeftWheelId ?? rearTwo[0].id,
        rearRightWheelId: result.rearRightWheelId ?? rearTwo[1].id,
      };
    }
  }

  return result;
}

/* ------------------------------------------------------------------ */
/* Pure Deterministic Car Kinematics & Integrated WheelCollider Math  */
/* ------------------------------------------------------------------ */

export interface CarKinematicsInput {
  dt: number;
  throttle: number; // -1..1 (forward positive, reverse negative when moving/stopped)
  steerInput: number; // -1..1 (left = +1, right = -1)
  handbrake: boolean;
  forwardSpeed: number; // m/s along car forward
  lateralSpeed: number; // m/s along car right
  verticalSpeed: number; // m/s along world Y
  currentSteerDeg: number;
  groundedWheelCount: number; // 0..4
  averageWheelCompression: number; // 0..1
  motorTorque: number;
  brakeTorque: number;
  maxSpeedKmh: number;
  maxSteerAngle: number;
  mass: number;
  wheelSettings: WheelColliderSettings;
  wheelbase: number; // meters between front & rear axles
  prevWheelSpinRad: number;
  driveWheelFactor?: number; // 0..1 driven wheel traction scale (AWD/FWD/RWD)
}

export interface CarKinematicsResult {
  nextForwardSpeed: number;
  nextLateralSpeed: number;
  nextVerticalSpeed: number;
  nextSteerDeg: number;
  yawDeltaRad: number;
  forwardStep: number;
  lateralStep: number;
  verticalStep: number;
  nextWheelSpinRad: number;
  speedKmh: number;
  bodyPitchRad: number;
  bodyRollRad: number;
}

export function computeWheelSuspensionCompression(params: {
  hitDistance: number | null;
  wheelRadius: number;
  suspensionDistance: number;
  targetPosition: number;
  verticalSpeed: number;
  springStrength: number;
  damperStrength: number;
  mass: number;
}): {
  grounded: boolean;
  compression: number; // 0..1
  wheelTravelOffsetY: number; // offset from authored rest local Y
  verticalAccel: number;
} {
  const suspDist = Math.max(0.05, params.suspensionDistance);
  const radius = Math.max(0.05, params.wheelRadius);
  const restRatio = THREE.MathUtils.clamp(params.targetPosition, 0.05, 0.95);
  const restTravel = restRatio * suspDist;

  if (params.hitDistance === null || params.hitDistance > suspDist + radius) {
    // Fully drooped wheel in air
    return {
      grounded: false,
      compression: 0,
      wheelTravelOffsetY: -(suspDist - restTravel),
      verticalAccel: 0,
    };
  }

  const springCompressionLength = THREE.MathUtils.clamp(
    suspDist - (params.hitDistance - radius),
    0,
    suspDist
  );
  const compression = springCompressionLength / suspDist;
  const wheelTravelOffsetY = springCompressionLength - restTravel;

  const carMassPerWheel = Math.max(50, params.mass * 0.25);
  // Normalize spring so default ~32000 N/m supports ~300 kg near targetPosition
  const springForce = compression * params.springStrength * 0.16;
  const damperForce = -params.verticalSpeed * params.damperStrength * 0.35;
  const netForce = Math.max(0, springForce + damperForce);
  const verticalAccel = netForce / carMassPerWheel;

  return {
    grounded: true,
    compression,
    wheelTravelOffsetY,
    verticalAccel,
  };
}

export function stepCarKinematics(input: CarKinematicsInput): CarKinematicsResult {
  const dt = Math.min(Math.max(input.dt, 0), 0.05);
  const mass = Math.max(250, input.mass);
  const radius = Math.max(0.12, input.wheelSettings.radius);
  const maxSpeedMs = Math.max(1, input.maxSpeedKmh / 3.6);
  const fwdFriction = THREE.MathUtils.clamp(input.wheelSettings.forwardFriction, 0.1, 3.0);
  const sideFriction = THREE.MathUtils.clamp(input.wheelSettings.sidewaysFriction, 0.1, 3.0);
  const wheelbase = Math.max(1.2, input.wheelbase);

  // Smooth steering response (faster turn-in, gentler high-speed lock)
  const targetSteerDeg = input.steerInput * input.maxSteerAngle;
  const speedRatio = Math.min(1, Math.abs(input.forwardSpeed) / maxSpeedMs);
  const speedSteerScale = 1 - 0.35 * speedRatio;
  const clampedTargetSteer = targetSteerDeg * speedSteerScale;
  const steerLerp = 1 - Math.exp(-11 * dt);
  const nextSteerDeg = THREE.MathUtils.lerp(input.currentSteerDeg, clampedTargetSteer, steerLerp);

  let fwd = input.forwardSpeed;
  let lat = input.lateralSpeed;
  let vert = input.verticalSpeed;

  const isGrounded = input.groundedWheelCount > 0;
  const tractionRatio = isGrounded ? Math.max(0.35, input.groundedWheelCount / 4) : 0;

  if (isGrounded) {
    // Convert motor torque -> linear longitudinal acceleration scaled by forward friction
    const driveWheelFactor = input.driveWheelFactor ?? 1.0;
    const driveAccel =
      (input.motorTorque / (radius * mass)) * 2.2 * fwdFriction * tractionRatio * driveWheelFactor;
    const brakeDecel =
      (input.brakeTorque / (radius * mass)) * 2.4 * fwdFriction * tractionRatio;

    if (input.handbrake) {
      const drop = brakeDecel * 1.15 * dt;
      if (Math.abs(fwd) <= drop) fwd = 0;
      else fwd -= Math.sign(fwd) * drop;
    } else if (input.throttle > 0.05) {
      if (fwd < -0.5) {
        // Braking from reverse
        fwd = Math.min(0, fwd + brakeDecel * dt);
      } else {
        fwd += input.throttle * driveAccel * dt;
      }
    } else if (input.throttle < -0.05) {
      if (fwd > 0.5) {
        // Braking from forward
        fwd = Math.max(0, fwd - brakeDecel * dt);
      } else {
        // Reverse gear (~55% max speed)
        fwd += input.throttle * driveAccel * 0.72 * dt;
      }
    } else {
      // Natural rolling resistance + engine braking
      const dragFactor = Math.exp(-(1.2 + 0.45 * fwdFriction) * dt);
      fwd *= dragFactor;
      if (Math.abs(fwd) < 0.03) fwd = 0;
    }

    // Enforce top speed & reverse top speed
    fwd = THREE.MathUtils.clamp(fwd, -maxSpeedMs * 0.5, maxSpeedMs);

    // Sideways tire grip (damps lateral drift velocity)
    const gripRate = (input.handbrake ? 1.8 : 7.5) * sideFriction * tractionRatio;
    lat *= Math.exp(-gripRate * dt);
    if (Math.abs(lat) < 0.01) lat = 0;
  } else {
    // Airborne gentle air drag + gravity
    fwd *= Math.exp(-0.2 * dt);
    lat *= Math.exp(-0.2 * dt);
    vert -= 9.81 * dt;
  }

  // Bicycle steering model: angular velocity = (v / L) * tan(steer)
  let yawDeltaRad = 0;
  if (isGrounded && Math.abs(fwd) > 0.05) {
    const steerRad = THREE.MathUtils.degToRad(nextSteerDeg);
    const angularVel = (fwd / wheelbase) * Math.tan(steerRad);
    yawDeltaRad = angularVel * dt;
  }

  const forwardStep = fwd * dt;
  const lateralStep = lat * dt;
  const verticalStep = vert * dt;

  // Spin wheels proportional to linear ground travel so wheels never visibly skate
  const wheelDeltaRad = forwardStep / radius;
  const nextWheelSpinRad = input.prevWheelSpinRad + wheelDeltaRad;

  // Subtle chassis squat/dive/roll proportional to acceleration & cornering
  const accelNorm = THREE.MathUtils.clamp((fwd - input.forwardSpeed) / Math.max(dt, 0.005) / 14, -1, 1);
  const bodyPitchRad = THREE.MathUtils.clamp(-accelNorm * 0.032, -0.05, 0.05);
  const lateralTurnForce =
    isGrounded && Math.abs(fwd) > 0.5
      ? THREE.MathUtils.clamp((fwd * THREE.MathUtils.degToRad(nextSteerDeg)) / 14, -1, 1)
      : 0;
  const bodyRollRad = THREE.MathUtils.clamp(lateralTurnForce * 0.045, -0.07, 0.07);

  return {
    nextForwardSpeed: fwd,
    nextLateralSpeed: lat,
    nextVerticalSpeed: vert,
    nextSteerDeg,
    yawDeltaRad,
    forwardStep,
    lateralStep,
    verticalStep,
    nextWheelSpinRad,
    speedKmh: Math.abs(fwd) * 3.6,
    bodyPitchRad,
    bodyRollRad,
  };
}

/* ------------------------------------------------------------------ */
/* Live Play-Mode Car Controller Runtime                              */
/* ------------------------------------------------------------------ */

interface WheelBindingState {
  goId: number;
  isFront: boolean;
  restLocalPos: THREE.Vector3; // relative to car object3D
  restLocalQuat: THREE.Quaternion; // relative to car object3D
  isDirectOrNestedChild: boolean;
  currentOffsetY: number;
}

interface CarRuntimeState {
  forwardSpeed: number;
  lateralSpeed: number;
  verticalSpeed: number;
  steerDeg: number;
  wheelSpinRad: number;
  pitchTilt: number;
  rollTilt: number;
  chassisRestHeightAboveWheels: number;
  baseCarQuat: THREE.Quaternion;
  yawRad: number;
  wheels: WheelBindingState[];
}

export class CarControllerRuntime {
  private states = new Map<string, CarRuntimeState>();
  private raycaster = new THREE.Raycaster();
  private tmpForward = new THREE.Vector3();
  private tmpRight = new THREE.Vector3();
  private tmpUp = new THREE.Vector3(0, 1, 0);
  private tmpWorldMount = new THREE.Vector3();
  private tmpRayDir = new THREE.Vector3(0, -1, 0);
  private tmpCarQuat = new THREE.Quaternion();
  private tmpTiltQuat = new THREE.Quaternion();
  private tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private tmpSteerQuat = new THREE.Quaternion();
  private tmpSpinQuat = new THREE.Quaternion();
  private tmpBox = new THREE.Box3();
  private tmpSize = new THREE.Vector3();

  public reset(): void {
    this.states.clear();
  }

  public hasActiveCar(gameObjects: GameObjectData[]): boolean {
    return gameObjects.some(
      (go) =>
        go.active &&
        go.components.some((c) => c.kind === 'car_controller' && c.enabled)
    );
  }

  public getSpeedKmh(carGoId: number): number {
    for (const [key, st] of this.states.entries()) {
      if (key.startsWith(`${carGoId}:`)) {
        return Math.abs(st.forwardSpeed) * 3.6;
      }
    }
    return 0;
  }

  private ensureState(
    carGo: GameObjectData,
    comp: CarControllerComponent,
    gameObjects: GameObjectData[]
  ): CarRuntimeState {
    const key = `${carGo.id}:${comp.id}`;
    const existing = this.states.get(key);
    if (existing) return existing;

    carGo.object3D.updateMatrixWorld(true);
    const invCar = carGo.object3D.matrixWorld.clone().invert();
    const goMap = new Map<number, GameObjectData>();
    for (const g of gameObjects) goMap.set(g.id, g);

    const isChildOfCar = (obj: THREE.Object3D): boolean => {
      let cur: THREE.Object3D | null = obj.parent;
      while (cur) {
        if (cur === carGo.object3D) return true;
        cur = cur.parent;
      }
      return false;
    };

    const wheelSpecs: Array<{ id: number | null; isFront: boolean }> = [
      { id: comp.frontLeftWheelId, isFront: true },
      { id: comp.frontRightWheelId, isFront: true },
      { id: comp.rearLeftWheelId, isFront: false },
      { id: comp.rearRightWheelId, isFront: false },
    ];

    const wheels: WheelBindingState[] = [];
    for (const spec of wheelSpecs) {
      if (!spec.id) continue;
      const wGo = goMap.get(spec.id);
      if (!wGo || !wGo.active) continue;
      wGo.object3D.updateMatrixWorld(true);
      const localMat = invCar.clone().multiply(wGo.object3D.matrixWorld);
      const pos = new THREE.Vector3();
      const quat = new THREE.Quaternion();
      const scl = new THREE.Vector3();
      localMat.decompose(pos, quat, scl);
      wheels.push({
        goId: wGo.id,
        isFront: spec.isFront,
        restLocalPos: pos,
        restLocalQuat: quat,
        isDirectOrNestedChild: isChildOfCar(wGo.object3D),
        currentOffsetY: 0,
      });
    }

    const yawEuler = new THREE.Euler().setFromQuaternion(carGo.object3D.quaternion, 'YXZ');

    const st: CarRuntimeState = {
      forwardSpeed: 0,
      lateralSpeed: 0,
      verticalSpeed: 0,
      steerDeg: 0,
      wheelSpinRad: 0,
      pitchTilt: 0,
      rollTilt: 0,
      chassisRestHeightAboveWheels: 0,
      baseCarQuat: carGo.object3D.quaternion.clone(),
      yawRad: yawEuler.y,
      wheels,
    };
    this.states.set(key, st);
    return st;
  }

  public stepAll(params: {
    dt: number;
    keys: Record<string, boolean>;
    gameObjects: GameObjectData[];
  }): void {
    const { dt, keys, gameObjects } = params;
    const goMap = new Map<number, GameObjectData>();
    for (const g of gameObjects) goMap.set(g.id, g);

    // Collect terrains and static obstacle meshes outside cars
    const groundMeshes: THREE.Object3D[] = [];
    const carExcludedIds = new Set<number>();

    for (const go of gameObjects) {
      if (!go.active) continue;
      const cc = go.components.find((c) => c.kind === 'car_controller' && c.enabled) as
        | CarControllerComponent
        | undefined;
      if (cc) {
        carExcludedIds.add(go.id);
        if (cc.frontLeftWheelId) carExcludedIds.add(cc.frontLeftWheelId);
        if (cc.frontRightWheelId) carExcludedIds.add(cc.frontRightWheelId);
        if (cc.rearLeftWheelId) carExcludedIds.add(cc.rearLeftWheelId);
        if (cc.rearRightWheelId) carExcludedIds.add(cc.rearRightWheelId);
      }
    }

    const isDescendantOfExcluded = (go: GameObjectData): boolean => {
      if (carExcludedIds.has(go.id)) return true;
      let pid = go.parentId ?? null;
      let guard = 0;
      while (pid && guard++ < 64) {
        if (carExcludedIds.has(pid)) return true;
        pid = goMap.get(pid)?.parentId ?? null;
      }
      return false;
    };

    for (const go of gameObjects) {
      if (!go.active) continue;
      if (go.type === 'terrain') {
        groundMeshes.push(go.object3D);
      } else if (
        !isDescendantOfExcluded(go) &&
        go.components.some((c) => (c.kind === 'box_collider' || c.kind === 'mesh_collider') && c.enabled && !c.isTrigger)
      ) {
        go.object3D.traverse((child) => {
          if (child instanceof THREE.Mesh && !child.userData?.editorOnly) {
            groundMeshes.push(child);
          }
        });
      }
    }

    const throttle =
      (keys['key_w'] || keys['key_z'] || keys['ArrowUp'] ? 1 : 0) -
      (keys['key_s'] || keys['ArrowDown'] ? 1 : 0);
    const steerInput =
      (keys['key_a'] || keys['key_q'] || keys['ArrowLeft'] ? 1 : 0) -
      (keys['key_d'] || keys['ArrowRight'] ? 1 : 0);
    const handbrake = Boolean(keys['Space']);

    for (const carGo of gameObjects) {
      if (!carGo.active) continue;
      const comp = carGo.components.find(
        (c) => c.kind === 'car_controller' && c.enabled
      ) as CarControllerComponent | undefined;
      if (!comp) continue;

      const st = this.ensureState(carGo, comp, gameObjects);
      const ws = comp.wheelSettings;
      const suspDist = Math.max(0.05, ws.suspensionDistance);
      const wheelRadius = Math.max(0.05, ws.radius);
      const restRatio = THREE.MathUtils.clamp(ws.targetPosition, 0.05, 0.95);
      const restTravel = restRatio * suspDist;

      // Estimate wheelbase from front/rear wheel anchors if available
      let wheelbase = 2.6;
      const fronts = st.wheels.filter((w) => w.isFront);
      const rears = st.wheels.filter((w) => !w.isFront);
      if (fronts.length > 0 && rears.length > 0) {
        const fAvg = fronts.reduce((acc, w) => acc.add(w.restLocalPos), new THREE.Vector3()).divideScalar(fronts.length);
        const rAvg = rears.reduce((acc, w) => acc.add(w.restLocalPos), new THREE.Vector3()).divideScalar(rears.length);
        const span = fAvg.distanceTo(rAvg);
        if (span > 0.4) wheelbase = span;
      }

      // 1. Evaluate each assigned wheel's integrated WheelCollider suspension raycast
      carGo.object3D.updateMatrixWorld(true);
      let groundedCount = 0;
      let groundedFrontCount = 0;
      let groundedRearCount = 0;
      let compressionSum = 0;
      let totalSuspAccel = 0;
      let groundTargetCarYDelta = 0;
      let groundSamples = 0;

      if (st.wheels.length > 0) {
        for (const w of st.wheels) {
          // Suspension top mount in car local space sits `restTravel` above wheel rest center
          this.tmpWorldMount
            .copy(w.restLocalPos)
            .setY(w.restLocalPos.y + restTravel)
            .applyMatrix4(carGo.object3D.matrixWorld);

          this.raycaster.set(this.tmpWorldMount, this.tmpRayDir);
          this.raycaster.near = 0;
          this.raycaster.far = suspDist + wheelRadius + 0.12;
          const hits = groundMeshes.length > 0 ? this.raycaster.intersectObjects(groundMeshes, false) : [];
          const hitDist = hits.length > 0 ? hits[0].distance : null;

          const res = computeWheelSuspensionCompression({
            hitDistance: hitDist,
            wheelRadius,
            suspensionDistance: suspDist,
            targetPosition: restRatio,
            verticalSpeed: st.verticalSpeed,
            springStrength: ws.springStrength,
            damperStrength: ws.damperStrength,
            mass: comp.mass,
          });

          w.currentOffsetY = THREE.MathUtils.lerp(
            w.currentOffsetY,
            res.wheelTravelOffsetY,
            1 - Math.exp(-20 * dt)
          );

          if (res.grounded && hits.length > 0) {
            groundedCount++;
            if (w.isFront) groundedFrontCount++;
            else groundedRearCount++;
            compressionSum += res.compression;
            totalSuspAccel += res.verticalAccel;
            // Ideal car world Y delta so wheel bottom rests flush at hits[0].point.y
            const wheelWorldY = this.tmpWorldMount.y - restTravel + w.currentOffsetY;
            const desiredWheelWorldY = hits[0].point.y + wheelRadius;
            groundTargetCarYDelta += desiredWheelWorldY - wheelWorldY;
            groundSamples++;
          }
        }
      } else {
        // Fallback if user hasn't dropped 4 wheels yet: single center ray under car so chassis still rests cleanly
        this.tmpBox.setFromObject(carGo.object3D);
        this.tmpBox.getSize(this.tmpSize);
        const halfH = Math.max(0.25, this.tmpSize.y * 0.5);
        this.tmpWorldMount.copy(carGo.object3D.position);
        this.tmpWorldMount.y += halfH;
        this.raycaster.set(this.tmpWorldMount, this.tmpRayDir);
        this.raycaster.near = 0;
        this.raycaster.far = halfH + suspDist + 0.5;
        const hits = groundMeshes.length > 0 ? this.raycaster.intersectObjects(groundMeshes, false) : [];
        if (hits.length > 0) {
          groundedCount = 4;
          compressionSum = 2;
          groundTargetCarYDelta = hits[0].point.y + halfH - carGo.object3D.position.y;
          groundSamples = 1;
        }
      }

      const avgCompression = st.wheels.length > 0 ? compressionSum / Math.max(1, st.wheels.length) : 0.5;
      const driveWheelFactor =
        st.wheels.length === 0
          ? 1.0
          : comp.driveType === 'fwd'
            ? groundedFrontCount / Math.max(1, fronts.length || 2)
            : comp.driveType === 'rwd'
              ? groundedRearCount / Math.max(1, rears.length || 2)
              : 1.0;

      // 2. Step vehicle dynamics
      const stepRes = stepCarKinematics({
        dt,
        throttle,
        steerInput,
        handbrake,
        forwardSpeed: st.forwardSpeed,
        lateralSpeed: st.lateralSpeed,
        verticalSpeed: st.verticalSpeed,
        currentSteerDeg: st.steerDeg,
        groundedWheelCount: groundedCount,
        averageWheelCompression: avgCompression,
        motorTorque: comp.motorTorque,
        brakeTorque: comp.brakeTorque,
        maxSpeedKmh: comp.maxSpeedKmh,
        maxSteerAngle: comp.maxSteerAngle,
        mass: comp.mass,
        wheelSettings: ws,
        wheelbase,
        prevWheelSpinRad: st.wheelSpinRad,
        driveWheelFactor,
      });

      st.forwardSpeed = stepRes.nextForwardSpeed;
      st.lateralSpeed = stepRes.nextLateralSpeed;
      st.verticalSpeed = stepRes.nextVerticalSpeed;
      st.steerDeg = stepRes.nextSteerDeg;
      st.wheelSpinRad = stepRes.nextWheelSpinRad;

      // Update yaw heading
      st.yawRad += stepRes.yawDeltaRad;

      // Downforce + spring-damper vertical settle
      if (groundedCount > 0 && groundSamples > 0) {
        const avgDeltaY = groundTargetCarYDelta / groundSamples;
        const followRate = 1 - Math.exp(-16 * dt);
        carGo.object3D.position.y += avgDeltaY * followRate;
        st.verticalSpeed = 0;
        // Apply downforce effect subtly by keeping grounded when driving fast
        void totalSuspAccel;
      } else {
        carGo.object3D.position.y += stepRes.verticalStep;
      }

      // Smooth suspension squat/dive/roll
      const tiltLerp = 1 - Math.exp(-10 * dt);
      st.pitchTilt = THREE.MathUtils.lerp(st.pitchTilt, stepRes.bodyPitchRad, tiltLerp);
      st.rollTilt = THREE.MathUtils.lerp(st.rollTilt, stepRes.bodyRollRad, tiltLerp);

      // Apply yaw + subtle suspension pitch/roll around forward/right axes
      this.tmpCarQuat.setFromAxisAngle(this.tmpUp, st.yawRad);
      getForwardAxisVector(comp.forwardAxis, this.tmpForward);
      getRightAxisVector(comp.forwardAxis, this.tmpRight);

      // Pitch rotates around right axis, roll rotates around forward axis
      this.tmpTiltQuat.setFromAxisAngle(this.tmpRight, st.pitchTilt);
      this.tmpCarQuat.multiply(this.tmpTiltQuat);
      this.tmpTiltQuat.setFromAxisAngle(this.tmpForward, st.rollTilt);
      this.tmpCarQuat.multiply(this.tmpTiltQuat);
      carGo.object3D.quaternion.copy(this.tmpCarQuat);

      // Advance car chassis along world horizontal forward/right
      this.tmpForward.applyQuaternion(carGo.object3D.quaternion);
      this.tmpForward.y = 0;
      if (this.tmpForward.lengthSq() > 1e-6) this.tmpForward.normalize();
      this.tmpRight.applyQuaternion(carGo.object3D.quaternion);
      this.tmpRight.y = 0;
      if (this.tmpRight.lengthSq() > 1e-6) this.tmpRight.normalize();

      carGo.object3D.position.addScaledVector(this.tmpForward, stepRes.forwardStep);
      carGo.object3D.position.addScaledVector(this.tmpRight, stepRes.lateralStep);
      carGo.object3D.updateMatrixWorld(true);

      // 3. Apply steering, rolling spin, and suspension travel to all 4 wheel visuals
      const axleLocal = getRollSpinAxisVector(comp.forwardAxis, this.tmpRight.set(0, 0, 0));
      const steerRad = THREE.MathUtils.degToRad(st.steerDeg);

      for (const w of st.wheels) {
        const wGo = goMap.get(w.goId);
        if (!wGo || !wGo.active) continue;

        this.tmpSpinQuat.setFromAxisAngle(axleLocal, st.wheelSpinRad);
        if (w.isFront) {
          this.tmpSteerQuat.setFromAxisAngle(this.tmpUp, steerRad);
        } else {
          this.tmpSteerQuat.identity();
        }

        // Combined car-local rotation: Steer * Spin * BaseWheelQuat
        const localTargetQuat = this.tmpSteerQuat
          .clone()
          .multiply(this.tmpSpinQuat)
          .multiply(w.restLocalQuat);

        const localTargetPos = w.restLocalPos.clone();
        localTargetPos.y += w.currentOffsetY;

        if (wGo.object3D.parent === carGo.object3D) {
          wGo.object3D.position.copy(localTargetPos);
          wGo.object3D.quaternion.copy(localTargetQuat);
        } else if (wGo.object3D.parent) {
          // Convert car-local pose to parent space if wheel is a sibling or nested elsewhere
          const carWorldPos = localTargetPos.applyMatrix4(carGo.object3D.matrixWorld);
          const carWorldQuat = carGo.object3D.getWorldQuaternion(new THREE.Quaternion()).multiply(localTargetQuat);
          wGo.object3D.parent.updateMatrixWorld(true);
          wGo.object3D.position.copy(wGo.object3D.parent.worldToLocal(carWorldPos));
          const pWorldQuat = wGo.object3D.parent.getWorldQuaternion(new THREE.Quaternion());
          wGo.object3D.quaternion.copy(pWorldQuat.invert().multiply(carWorldQuat));
        }
        wGo.object3D.updateMatrixWorld(true);
      }

      // Silence unused Euler warning
      void this.tmpEuler;
    }
  }
}
