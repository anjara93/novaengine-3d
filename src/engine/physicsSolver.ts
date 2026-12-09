import * as THREE from 'three';
import type { GameObjectData } from '../types/engine';
import { collectCollisionMeshes } from './colliderUtils';

const _invMatrix = new THREE.Matrix4();
const _worldMatrix = new THREE.Matrix4();
const _localPos = new THREE.Vector3();
const _clampedLocal = new THREE.Vector3();
const _closestWorld = new THREE.Vector3();
const _pushDir = new THREE.Vector3();
const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _box3 = new THREE.Box3();
const _scale = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();

const HORIZONTAL_DIRS = [
  new THREE.Vector3(1, 0, 0),
  new THREE.Vector3(-1, 0, 0),
  new THREE.Vector3(0, 0, 1),
  new THREE.Vector3(0, 0, -1),
  new THREE.Vector3(0.7071, 0, 0.7071),
  new THREE.Vector3(-0.7071, 0, 0.7071),
  new THREE.Vector3(0.7071, 0, -0.7071),
  new THREE.Vector3(-0.7071, 0, -0.7071),
  new THREE.Vector3(0, 1, 0),
  new THREE.Vector3(0, -1, 0),
];

export interface PhysicsStepResult {
  enteredTriggers: { goId: number; goName: string; colliderKind: string }[];
  exitedTriggers: { goId: number; goName: string; colliderKind: string }[];
  supportedY: number | null;
}

export function resolvePlayerCollisions(
  playerPos: THREE.Vector3,
  playerRadius: number,
  gameObjects: GameObjectData[],
  activeCameraId: number | null,
  activeTriggers: Set<string>
): PhysicsStepResult {
  const newTriggers = new Set<string>();
  const enteredTriggers: PhysicsStepResult['enteredTriggers'] = [];
  const exitedTriggers: PhysicsStepResult['exitedTriggers'] = [];
  let supportedY: number | null = null;

  for (const go of gameObjects) {
    if (!go.active || go.id === activeCameraId || go.components.length === 0) continue;

    go.object3D.updateMatrixWorld(true);

    for (const comp of go.components) {
      if (!comp.enabled) continue;
      const triggerKey = `${go.id}:${comp.id}`;

      if (comp.kind === 'box_collider') {
        _worldMatrix.copy(go.object3D.matrixWorld);
        _invMatrix.copy(_worldMatrix).invert();

        _localPos.copy(playerPos).applyMatrix4(_invMatrix);
        const halfX = Math.max(0.01, comp.size.x * 0.5);
        const halfY = Math.max(0.01, comp.size.y * 0.5);
        const halfZ = Math.max(0.01, comp.size.z * 0.5);

        _clampedLocal.set(
          THREE.MathUtils.clamp(_localPos.x, comp.center.x - halfX, comp.center.x + halfX),
          THREE.MathUtils.clamp(_localPos.y, comp.center.y - halfY, comp.center.y + halfY),
          THREE.MathUtils.clamp(_localPos.z, comp.center.z - halfZ, comp.center.z + halfZ)
        );

        _closestWorld.copy(_clampedLocal).applyMatrix4(_worldMatrix);
        _pushDir.subVectors(playerPos, _closestWorld);
        const dist = _pushDir.length();

        const isInsideBox =
          Math.abs(_localPos.x - comp.center.x) < halfX &&
          Math.abs(_localPos.y - comp.center.y) < halfY &&
          Math.abs(_localPos.z - comp.center.z) < halfZ;

        if (dist < playerRadius || isInsideBox) {
          if (comp.isTrigger) {
            newTriggers.add(triggerKey);
            if (!activeTriggers.has(triggerKey)) {
              enteredTriggers.push({ goId: go.id, goName: go.name, colliderKind: 'Box Collider' });
            }
          } else {
            if (dist > 0.0001) {
              _pushDir.normalize();
              // If player is above the top of the box, track floor support instead of horizontal push
              if (_pushDir.y > 0.65) {
                const topY = _closestWorld.y + 1.8;
                supportedY = supportedY === null ? topY : Math.max(supportedY, topY);
              }
              playerPos.addScaledVector(_pushDir, playerRadius - dist);
            } else {
              // Player center is inside the box; push along shallowest local axis
              go.object3D.getWorldScale(_scale);
              const dx = (halfX - Math.abs(_localPos.x - comp.center.x)) * Math.abs(_scale.x);
              const dy = (halfY - Math.abs(_localPos.y - comp.center.y)) * Math.abs(_scale.y);
              const dz = (halfZ - Math.abs(_localPos.z - comp.center.z)) * Math.abs(_scale.z);
              const minD = Math.min(dx, dy, dz);
              if (minD === dx) {
                _localPos.x = _localPos.x >= comp.center.x ? comp.center.x + halfX + playerRadius / Math.max(0.01, Math.abs(_scale.x)) : comp.center.x - halfX - playerRadius / Math.max(0.01, Math.abs(_scale.x));
              } else if (minD === dy) {
                _localPos.y = _localPos.y >= comp.center.y ? comp.center.y + halfY + playerRadius / Math.max(0.01, Math.abs(_scale.y)) : comp.center.y - halfY - playerRadius / Math.max(0.01, Math.abs(_scale.y));
              } else {
                _localPos.z = _localPos.z >= comp.center.z ? comp.center.z + halfZ + playerRadius / Math.max(0.01, Math.abs(_scale.z)) : comp.center.z - halfZ - playerRadius / Math.max(0.01, Math.abs(_scale.z));
              }
              playerPos.copy(_localPos).applyMatrix4(_worldMatrix);
            }
          }
        }
      } else if (comp.kind === 'mesh_collider') {
        const meshes = collectCollisionMeshes(go.object3D);
        if (meshes.length === 0) continue;

        _box3.setFromObject(go.object3D);
        _box3.expandByScalar(playerRadius + 0.1);
        if (!_box3.containsPoint(playerPos)) continue;

        if (comp.isTrigger) {
          // Raycast check from center
          let hitTrigger = false;
          for (const dir of HORIZONTAL_DIRS) {
            _raycaster.set(playerPos, dir);
            _raycaster.near = 0;
            _raycaster.far = playerRadius;
            const hits = _raycaster.intersectObjects(meshes, false);
            if (hits.length > 0) {
              hitTrigger = true;
              break;
            }
          }
          if (hitTrigger) {
            newTriggers.add(triggerKey);
            if (!activeTriggers.has(triggerKey)) {
              enteredTriggers.push({ goId: go.id, goName: go.name, colliderKind: 'Mesh Collider' });
            }
          }
        } else {
          // Solid Mesh Collider resolution via multi-ray sphere pushback
          for (const dir of HORIZONTAL_DIRS) {
            _raycaster.set(playerPos, dir);
            _raycaster.near = 0;
            _raycaster.far = playerRadius;
            const hits = _raycaster.intersectObjects(meshes, false);
            if (hits.length > 0) {
              const hit = hits[0];
              const penetration = playerRadius - hit.distance;
              if (penetration > 0) {
                if (dir.y < -0.5) {
                  const floorY = hit.point.y + 1.8;
                  supportedY = supportedY === null ? floorY : Math.max(supportedY, floorY);
                }
                playerPos.addScaledVector(dir, -penetration);
              }
            }
          }

          // Extra downward ray for standing on Mesh Collider surfaces
          _rayOrigin.set(playerPos.x, playerPos.y + 1.2, playerPos.z);
          _rayDir.set(0, -1, 0);
          _raycaster.set(_rayOrigin, _rayDir);
          _raycaster.near = 0;
          _raycaster.far = 3.2;
          const downHits = _raycaster.intersectObjects(meshes, false);
          if (downHits.length > 0) {
            const standY = downHits[0].point.y + 1.8;
            supportedY = supportedY === null ? standY : Math.max(supportedY, standY);
          }
        }
      }
    }
  }

  for (const prevKey of activeTriggers) {
    if (!newTriggers.has(prevKey)) {
      const [idStr] = prevKey.split(':');
      const go = gameObjects.find((g) => g.id === Number(idStr));
      if (go) {
        exitedTriggers.push({ goId: go.id, goName: go.name, colliderKind: 'Collider' });
      }
    }
  }

  activeTriggers.clear();
  for (const k of newTriggers) activeTriggers.add(k);

  return { enteredTriggers, exitedTriggers, supportedY };
}
