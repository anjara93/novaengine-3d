import * as THREE from 'three';
import type { CameraTpsComponent, GameObjectData } from '../types/engine';

export function createDefaultCameraTpsComponent(): CameraTpsComponent {
  return {
    id: 'comp_' + Math.random().toString(36).slice(2, 9),
    kind: 'camera_tps',
    category: 'camera',
    enabled: true,
    targetGoId: null,
    distance: 7.0,
    height: 2.6,
    sideOffset: 0.0,
    lookAtHeight: 1.0,
    pitchAngle: 12,
    positionDamping: 8,
    rotationDamping: 6,
    followTargetRotation: true,
    allowMouseOrbit: true,
    autoRecenter: true,
    collisionAvoidance: true,
    dynamicFovBoost: 8,
  };
}

/* ------------------------------------------------------------------ */
/* Pure Frame-Rate-Independent TPS Camera Math                        */
/* ------------------------------------------------------------------ */

export interface CameraTpsStepInput {
  dt: number;
  targetPos: { x: number; y: number; z: number };
  targetYawRad: number;
  targetSpeedKmh: number;
  distance: number;
  height: number;
  sideOffset: number;
  lookAtHeight: number;
  pitchAngleDeg: number;
  positionDamping: number;
  rotationDamping: number;
  followTargetRotation: boolean;
  autoRecenter: boolean;
  orbitYawOffset: number;
  orbitPitchOffset: number;
  isOrbitingMouse: boolean;
  baseFov: number;
  dynamicFovBoost: number;
  prevCamPos: { x: number; y: number; z: number } | null;
  prevLookAt: { x: number; y: number; z: number } | null;
  prevFollowedYaw: number | null;
}

export interface CameraTpsStepOutput {
  desiredPos: { x: number; y: number; z: number };
  smoothedPos: { x: number; y: number; z: number };
  lookAtPoint: { x: number; y: number; z: number };
  smoothedLookAt: { x: number; y: number; z: number };
  followedYaw: number;
  nextOrbitYawOffset: number;
  nextFov: number;
}

function lerpAngleRad(from: number, to: number, alpha: number): number {
  let diff = (to - from + Math.PI) % (Math.PI * 2);
  if (diff < 0) diff += Math.PI * 2;
  diff -= Math.PI;
  return from + diff * alpha;
}

export function stepCameraTpsMath(input: CameraTpsStepInput): CameraTpsStepOutput {
  const dt = Math.min(Math.max(input.dt, 0), 0.05);
  const posAlpha = input.prevCamPos
    ? 1 - Math.exp(-Math.max(0.5, input.positionDamping) * dt)
    : 1;
  const rotAlpha = input.prevFollowedYaw !== null
    ? 1 - Math.exp(-Math.max(0.5, input.rotationDamping) * dt)
    : 1;

  // Smoothly follow target yaw (or hold fixed world yaw when disabled)
  const desiredBaseYaw = input.followTargetRotation ? input.targetYawRad : 0;
  const followedYaw =
    input.prevFollowedYaw !== null && input.followTargetRotation
      ? lerpAngleRad(input.prevFollowedYaw, desiredBaseYaw, rotAlpha)
      : input.prevFollowedYaw ?? desiredBaseYaw;

  // Gently decay manual orbit yaw back behind target when moving & autoRecenter is enabled
  let nextOrbitYawOffset = input.orbitYawOffset;
  if (!input.isOrbitingMouse && input.autoRecenter && input.followTargetRotation) {
    const recenterRate = input.targetSpeedKmh > 3 ? 2.4 : 0.75;
    nextOrbitYawOffset *= Math.exp(-recenterRate * dt);
    if (Math.abs(nextOrbitYawOffset) < 0.001) nextOrbitYawOffset = 0;
  }

  const effectiveYaw = followedYaw + nextOrbitYawOffset;
  const pitchRad = THREE.MathUtils.clamp(
    THREE.MathUtils.degToRad(input.pitchAngleDeg) + input.orbitPitchOffset,
    THREE.MathUtils.degToRad(-35),
    THREE.MathUtils.degToRad(70)
  );

  // Compute behind-target offset in horizontal plane rotated by effectiveYaw
  // In Three.js standard orientation, object forward is +Z (or -Z): placing camera at -sin(yaw)*dist, -cos(yaw)*dist
  // Wait: if car yaw=0 faces +Z, behind car is -Z; if yaw rotates around +Y, forward=(sin(yaw), 0, cos(yaw))!
  // Let's take exact targetForwardXZ from targetYawRad so behind-car works consistently for +Z heading!
  const sinY = Math.sin(effectiveYaw);
  const cosY = Math.cos(effectiveYaw);
  const horizDist = Math.max(1.2, input.distance) * Math.cos(pitchRad);
  const vertOffset = input.height + Math.max(1.2, input.distance) * Math.sin(pitchRad) * 0.45;

  // Right vector perpendicular to (sinY, 0, cosY) is (-cosY, 0, sinY)
  const desiredPos = {
    x: input.targetPos.x - sinY * horizDist - cosY * input.sideOffset,
    y: input.targetPos.y + vertOffset,
    z: input.targetPos.z - cosY * horizDist + sinY * input.sideOffset,
  };

  const lookAtPoint = {
    x: input.targetPos.x - cosY * input.sideOffset * 0.35,
    y: input.targetPos.y + input.lookAtHeight,
    z: input.targetPos.z + sinY * input.sideOffset * 0.35,
  };

  const smoothedPos = input.prevCamPos
    ? {
        x: THREE.MathUtils.lerp(input.prevCamPos.x, desiredPos.x, posAlpha),
        y: THREE.MathUtils.lerp(input.prevCamPos.y, desiredPos.y, posAlpha),
        z: THREE.MathUtils.lerp(input.prevCamPos.z, desiredPos.z, posAlpha),
      }
    : { ...desiredPos };

  const lookAlpha = input.prevLookAt
    ? 1 - Math.exp(-Math.max(1.5, input.positionDamping * 1.4) * dt)
    : 1;
  const smoothedLookAt = input.prevLookAt
    ? {
        x: THREE.MathUtils.lerp(input.prevLookAt.x, lookAtPoint.x, lookAlpha),
        y: THREE.MathUtils.lerp(input.prevLookAt.y, lookAtPoint.y, lookAlpha),
        z: THREE.MathUtils.lerp(input.prevLookAt.z, lookAtPoint.z, lookAlpha),
      }
    : { ...lookAtPoint };

  const speedFactor = THREE.MathUtils.clamp(input.targetSpeedKmh / 100, 0, 1);
  const nextFov = THREE.MathUtils.clamp(
    input.baseFov + speedFactor * Math.max(0, input.dynamicFovBoost),
    20,
    130
  );

  return {
    desiredPos,
    smoothedPos,
    lookAtPoint,
    smoothedLookAt,
    followedYaw,
    nextOrbitYawOffset,
    nextFov,
  };
}

/* ------------------------------------------------------------------ */
/* Live Play-Mode Camera TPS Runtime                                  */
/* ------------------------------------------------------------------ */

interface CameraTpsState {
  camPos: THREE.Vector3 | null;
  lookAt: THREE.Vector3 | null;
  followedYaw: number | null;
  orbitYawOffset: number;
  orbitPitchOffset: number;
  baseFov: number;
  initialized: boolean;
}

export class CameraTpsRuntime {
  private states = new Map<number, CameraTpsState>();
  private raycaster = new THREE.Raycaster();
  private tmpTargetPos = new THREE.Vector3();
  private tmpForward = new THREE.Vector3();
  private tmpRayOrigin = new THREE.Vector3();
  private tmpRayDir = new THREE.Vector3();

  public reset(gameObjects?: GameObjectData[]): void {
    if (gameObjects) {
      for (const [camId, st] of this.states.entries()) {
        const camGo = gameObjects.find((g) => g.id === camId);
        if (camGo && camGo.object3D instanceof THREE.PerspectiveCamera) {
          camGo.object3D.fov = st.baseFov;
          camGo.object3D.updateProjectionMatrix();
        }
      }
    }
    this.states.clear();
  }

  public addOrbitDelta(camId: number, dx: number, dy: number): void {
    const st = this.states.get(camId);
    if (!st) return;
    st.orbitYawOffset -= dx * 0.0045;
    st.orbitPitchOffset = THREE.MathUtils.clamp(
      st.orbitPitchOffset + dy * 0.0035,
      -0.45,
      0.85
    );
  }

  public getActiveTpsComponent(camGo: GameObjectData | undefined): CameraTpsComponent | null {
    if (!camGo || !camGo.active) return null;
    const comp = camGo.components.find((c) => c.kind === 'camera_tps' && c.enabled);
    return comp && comp.kind === 'camera_tps' ? comp : null;
  }

  public stepCamera(params: {
    dt: number;
    camGo: GameObjectData;
    tps: CameraTpsComponent;
    gameObjects: GameObjectData[];
    targetSpeedKmh: number;
    isMouseDragging: boolean;
  }): boolean {
    const { dt, camGo, tps, gameObjects, targetSpeedKmh, isMouseDragging } = params;
    if (!tps.targetGoId) return false;
    const targetGo = gameObjects.find((g) => g.id === tps.targetGoId && g.active);
    if (!targetGo) return false;

    const cam = camGo.object3D;
    let st = this.states.get(camGo.id);
    if (!st) {
      st = {
        camPos: null,
        lookAt: null,
        followedYaw: null,
        orbitYawOffset: 0,
        orbitPitchOffset: 0,
        baseFov: cam instanceof THREE.PerspectiveCamera ? cam.fov : 60,
        initialized: false,
      };
      this.states.set(camGo.id, st);
    }

    targetGo.object3D.updateMatrixWorld(true);
    targetGo.object3D.getWorldPosition(this.tmpTargetPos);

    // Determine horizontal heading yaw along target's CarController forwardAxis (or +Z default)
    const carComp = targetGo.components.find((c) => c.kind === 'car_controller') as
      | { forwardAxis?: '+z' | '-z' | '+x' | '-x' }
      | undefined;
    const axis = carComp?.forwardAxis ?? '+z';
    switch (axis) {
      case '-z':
        this.tmpForward.set(0, 0, -1);
        break;
      case '+x':
        this.tmpForward.set(1, 0, 0);
        break;
      case '-x':
        this.tmpForward.set(-1, 0, 0);
        break;
      case '+z':
      default:
        this.tmpForward.set(0, 0, 1);
        break;
    }
    this.tmpForward.applyQuaternion(
      targetGo.object3D.getWorldQuaternion(new THREE.Quaternion())
    );
    const targetYawRad = Math.atan2(this.tmpForward.x, this.tmpForward.z);

    const stepOut = stepCameraTpsMath({
      dt,
      targetPos: { x: this.tmpTargetPos.x, y: this.tmpTargetPos.y, z: this.tmpTargetPos.z },
      targetYawRad,
      targetSpeedKmh,
      distance: tps.distance,
      height: tps.height,
      sideOffset: tps.sideOffset,
      lookAtHeight: tps.lookAtHeight,
      pitchAngleDeg: tps.pitchAngle,
      positionDamping: tps.positionDamping,
      rotationDamping: tps.rotationDamping,
      followTargetRotation: tps.followTargetRotation,
      autoRecenter: tps.autoRecenter,
      orbitYawOffset: tps.allowMouseOrbit ? st.orbitYawOffset : 0,
      orbitPitchOffset: tps.allowMouseOrbit ? st.orbitPitchOffset : 0,
      isOrbitingMouse: tps.allowMouseOrbit && isMouseDragging,
      baseFov: st.baseFov,
      dynamicFovBoost: tps.dynamicFovBoost,
      prevCamPos: st.camPos ? { x: st.camPos.x, y: st.camPos.y, z: st.camPos.z } : null,
      prevLookAt: st.lookAt ? { x: st.lookAt.x, y: st.lookAt.y, z: st.lookAt.z } : null,
      prevFollowedYaw: st.followedYaw,
    });

    st.followedYaw = stepOut.followedYaw;
    st.orbitYawOffset = stepOut.nextOrbitYawOffset;

    const finalPos = new THREE.Vector3(
      stepOut.smoothedPos.x,
      stepOut.smoothedPos.y,
      stepOut.smoothedPos.z
    );
    const finalLook = new THREE.Vector3(
      stepOut.smoothedLookAt.x,
      stepOut.smoothedLookAt.y,
      stepOut.smoothedLookAt.z
    );

    // Wall & terrain pull-in avoidance
    if (tps.collisionAvoidance) {
      this.tmpRayOrigin.copy(finalLook);
      this.tmpRayDir.subVectors(finalPos, this.tmpRayOrigin);
      const rayLen = this.tmpRayDir.length();
      if (rayLen > 0.1) {
        this.tmpRayDir.divideScalar(rayLen);
        const targetSubtree = new Set<THREE.Object3D>();
        targetGo.object3D.traverse((c) => targetSubtree.add(c));

        const blockers: THREE.Object3D[] = [];
        for (const go of gameObjects) {
          if (!go.active || go.id === camGo.id || go.id === targetGo.id) continue;
          if (go.type === 'terrain') {
            blockers.push(go.object3D);
          } else if (
            go.components.some(
              (c) => (c.kind === 'box_collider' || c.kind === 'mesh_collider') && c.enabled && !c.isTrigger
            )
          ) {
            go.object3D.traverse((c) => {
              if (c instanceof THREE.Mesh && !c.userData?.editorOnly && !targetSubtree.has(c)) {
                blockers.push(c);
              }
            });
          }
        }
        if (blockers.length > 0) {
          this.raycaster.set(this.tmpRayOrigin, this.tmpRayDir);
          this.raycaster.near = 0.25;
          this.raycaster.far = rayLen;
          const hits = this.raycaster.intersectObjects(blockers, false);
          if (hits.length > 0) {
            const safeDist = Math.max(0.6, hits[0].distance - 0.35);
            finalPos.copy(this.tmpRayOrigin).addScaledVector(this.tmpRayDir, safeDist);
          }
        }
      }
    }

    if (!st.camPos) st.camPos = new THREE.Vector3();
    if (!st.lookAt) st.lookAt = new THREE.Vector3();
    st.camPos.copy(finalPos);
    st.lookAt.copy(finalLook);

    if (cam.parent && !(cam.parent instanceof THREE.Scene)) {
      cam.parent.updateMatrixWorld(true);
      cam.position.copy(cam.parent.worldToLocal(finalPos.clone()));
    } else {
      cam.position.copy(finalPos);
    }
    cam.lookAt(finalLook);

    if (cam instanceof THREE.PerspectiveCamera) {
      const nextFov = THREE.MathUtils.lerp(cam.fov, stepOut.nextFov, 1 - Math.exp(-6 * dt));
      if (Math.abs(cam.fov - nextFov) > 0.02) {
        cam.fov = nextFov;
        cam.updateProjectionMatrix();
      }
    }

    return true;
  }
}
