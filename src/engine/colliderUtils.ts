import * as THREE from 'three';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';
import type {
  BoxColliderComponent,
  EngineComponent,
  GameObjectData,
  MeshColliderComponent,
  Vec3Value,
} from '../types/engine';
import { getRollSpinAxisVector } from './carControllerPhysics';

export function computeLocalMeshBounds(object3D: THREE.Object3D): {
  center: Vec3Value;
  size: Vec3Value;
  hasMesh: boolean;
  triangleCount: number;
} {
  object3D.updateMatrixWorld(true);
  const inverseRoot = object3D.matrixWorld.clone().invert();
  const box = new THREE.Box3();
  const tempBox = new THREE.Box3();
  let hasMesh = false;
  let triangleCount = 0;

  object3D.traverse((child) => {
    if (child instanceof THREE.Mesh && !child.userData.editorOnly && child.geometry) {
      hasMesh = true;
      const geom = child.geometry as THREE.BufferGeometry;
      if (geom.index) {
        triangleCount += Math.floor(geom.index.count / 3);
      } else if (geom.attributes.position) {
        triangleCount += Math.floor(geom.attributes.position.count / 3);
      }

      geom.computeBoundingBox();
      if (geom.boundingBox) {
        const localToRoot = inverseRoot.clone().multiply(child.matrixWorld);
        tempBox.copy(geom.boundingBox).applyMatrix4(localToRoot);
        box.union(tempBox);
      }
    }
  });

  if (!hasMesh || box.isEmpty()) {
    return {
      center: { x: 0, y: 0, z: 0 },
      size: { x: 1, y: 1, z: 1 },
      hasMesh: false,
      triangleCount: 0,
    };
  }

  const centerVec = new THREE.Vector3();
  const sizeVec = new THREE.Vector3();
  box.getCenter(centerVec);
  box.getSize(sizeVec);

  return {
    center: {
      x: Number(centerVec.x.toFixed(3)),
      y: Number(centerVec.y.toFixed(3)),
      z: Number(centerVec.z.toFixed(3)),
    },
    size: {
      x: Math.max(0.05, Number(sizeVec.x.toFixed(3))),
      y: Math.max(0.05, Number(sizeVec.y.toFixed(3))),
      z: Math.max(0.05, Number(sizeVec.z.toFixed(3))),
    },
    hasMesh: true,
    triangleCount,
  };
}

export function createBoxColliderComponent(object3D: THREE.Object3D): BoxColliderComponent {
  const bounds = computeLocalMeshBounds(object3D);
  return {
    id: 'comp_' + Math.random().toString(36).slice(2, 9),
    kind: 'box_collider',
    category: 'physics',
    enabled: true,
    isTrigger: false,
    center: bounds.center,
    size: bounds.size,
  };
}

export function createMeshColliderComponent(object3D: THREE.Object3D): MeshColliderComponent {
  const bounds = computeLocalMeshBounds(object3D);
  return {
    id: 'comp_' + Math.random().toString(36).slice(2, 9),
    kind: 'mesh_collider',
    category: 'physics',
    enabled: true,
    isTrigger: false,
    convex: false,
    triangleCount: bounds.triangleCount,
    hasMesh: bounds.hasMesh,
  };
}

const COLLIDER_GROUP_TAG = '__colliderVisualizers';

export interface ColliderHandleData {
  goId: number;
  componentId: string;
  axis: 'x' | 'y' | 'z';
  sign: 1 | -1;
}

export function disposeColliderVisualizers(object3D: THREE.Object3D): void {
  const existing = object3D.children.find((c) => c.userData[COLLIDER_GROUP_TAG]);
  if (!existing) return;

  existing.traverse((node) => {
    if (node instanceof THREE.LineSegments || node instanceof THREE.Mesh) {
      node.geometry?.dispose();
      if (Array.isArray(node.material)) {
        node.material.forEach((m) => m.dispose());
      } else {
        node.material?.dispose();
      }
    }
  });
  object3D.remove(existing);
}

export function collectColliderHandleMeshes(object3D: THREE.Object3D): THREE.Mesh[] {
  const handles: THREE.Mesh[] = [];
  const existing = object3D.children.find((c) => c.userData[COLLIDER_GROUP_TAG]);
  if (!existing) return handles;
  existing.traverse((node) => {
    if (node instanceof THREE.Mesh && node.userData.colliderHandle) {
      handles.push(node);
    }
  });
  return handles;
}

function buildConvexPreviewGeometry(meshes: THREE.Mesh[], rootInverse: THREE.Matrix4): THREE.BufferGeometry | null {
  try {
    const points: THREE.Vector3[] = [];
    const maxSamplePoints = 320;
    for (const m of meshes) {
      const pos = m.geometry.attributes.position;
      if (!pos) continue;
      const toRoot = rootInverse.clone().multiply(m.matrixWorld);
      const step = Math.max(1, Math.floor(pos.count / Math.max(32, Math.floor(maxSamplePoints / meshes.length))));
      for (let i = 0; i < pos.count; i += step) {
        const v = new THREE.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(toRoot);
        points.push(v);
      }
    }
    if (points.length < 4) return null;
    return new ConvexGeometry(points);
  } catch {
    return null;
  }
}

export function syncColliderVisualizers(
  go: GameObjectData,
  show: boolean,
  isSelected: boolean,
  editingColliderId: string | null = null,
  allObjects?: GameObjectData[]
): void {
  disposeColliderVisualizers(go.object3D);

  const hasEditingTarget = Boolean(
    editingColliderId && go.components.some((c) => c.id === editingColliderId && c.enabled)
  );
  if ((!show && !hasEditingTarget) || !go.active || go.components.length === 0) return;

  const group = new THREE.Group();
  group.userData.editorOnly = true;
  group.userData[COLLIDER_GROUP_TAG] = true;

  go.object3D.updateMatrixWorld(true);
  const rootInverse = go.object3D.matrixWorld.clone().invert();
  const worldScale = new THREE.Vector3();
  go.object3D.getWorldScale(worldScale);

  const wireColor = isSelected ? 0x4ade80 : 0x22c55e;
  const triggerColor = isSelected ? 0x38bdf8 : 0x0ea5e9;

  for (const comp of go.components) {
    if (comp.kind === 'volume_profile' || comp.kind === 'camera_tps' || !comp.enabled) continue;
    const isEditingThis = editingColliderId === comp.id;
    if (!show && !isEditingThis) continue;

    if (comp.kind === 'car_controller') {
      const wheelIds = [
        comp.frontLeftWheelId,
        comp.frontRightWheelId,
        comp.rearLeftWheelId,
        comp.rearRightWheelId,
      ];
      const radius = Math.max(0.05, comp.wheelSettings.radius);
      const suspDist = Math.max(0.05, comp.wheelSettings.suspensionDistance);
      const restRatio = THREE.MathUtils.clamp(comp.wheelSettings.targetPosition, 0.05, 0.95);
      const topTravel = (1 - restRatio) * suspDist;
      const bottomTravel = restRatio * suspDist;
      const spinAxis = getRollSpinAxisVector(comp.forwardAxis, new THREE.Vector3()).normalize();
      const upLocal = new THREE.Vector3(0, 1, 0);
      const fwdLocal = new THREE.Vector3().crossVectors(spinAxis, upLocal).normalize();

      const segments = 32;
      const ringPositions: number[] = [];
      for (let i = 0; i < segments; i++) {
        const a0 = (i / segments) * Math.PI * 2;
        const a1 = ((i + 1) / segments) * Math.PI * 2;
        const p0x = fwdLocal.x * Math.cos(a0) * radius + upLocal.x * Math.sin(a0) * radius;
        const p0y = fwdLocal.y * Math.cos(a0) * radius + upLocal.y * Math.sin(a0) * radius;
        const p0z = fwdLocal.z * Math.cos(a0) * radius + upLocal.z * Math.sin(a0) * radius;
        const p1x = fwdLocal.x * Math.cos(a1) * radius + upLocal.x * Math.sin(a1) * radius;
        const p1y = fwdLocal.y * Math.cos(a1) * radius + upLocal.y * Math.sin(a1) * radius;
        const p1z = fwdLocal.z * Math.cos(a1) * radius + upLocal.z * Math.sin(a1) * radius;
        ringPositions.push(p0x, p0y, p0z, p1x, p1y, p1z);
      }
      // Vertical suspension spring travel ray & anchor ticks
      ringPositions.push(
        0, -bottomTravel, 0, 0, topTravel, 0,
        spinAxis.x * -0.1, topTravel, spinAxis.z * -0.1,
        spinAxis.x * 0.1, topTravel, spinAxis.z * 0.1,
        spinAxis.x * -0.1, -bottomTravel, spinAxis.z * -0.1,
        spinAxis.x * 0.1, -bottomTravel, spinAxis.z * 0.1
      );

      for (const wid of wheelIds) {
        if (!wid) continue;
        const wGo = allObjects?.find((g) => g.id === wid && g.active);
        if (!wGo) continue;
        wGo.object3D.updateMatrixWorld(true);
        const relMat = rootInverse.clone().multiply(wGo.object3D.matrixWorld);
        const wCenter = new THREE.Vector3().setFromMatrixPosition(relMat);

        const wheelGeo = new THREE.BufferGeometry();
        wheelGeo.setAttribute('position', new THREE.Float32BufferAttribute(ringPositions, 3));
        const wheelMat = new THREE.LineBasicMaterial({
          color: isSelected ? 0x4ade80 : 0x22c55e,
          transparent: true,
          opacity: isSelected ? 0.95 : 0.65,
        });
        const wheelWire = new THREE.LineSegments(wheelGeo, wheelMat);
        wheelWire.position.copy(wCenter);
        wheelWire.userData.editorOnly = true;
        group.add(wheelWire);
      }
      continue;
    }

    const isTrigger = comp.kind === 'box_collider' || comp.kind === 'mesh_collider' ? comp.isTrigger : false;
    const color = isEditingThis ? 0x84cc16 : isTrigger ? triggerColor : wireColor;

    if (comp.kind === 'box_collider') {
      const sx = Math.max(0.01, comp.size.x);
      const sy = Math.max(0.01, comp.size.y);
      const sz = Math.max(0.01, comp.size.z);

      const boxGeo = new THREE.BoxGeometry(sx, sy, sz);
      const edges = new THREE.EdgesGeometry(boxGeo);
      boxGeo.dispose();

      const lineMat = new THREE.LineBasicMaterial({
        color,
        transparent: true,
        opacity: isEditingThis ? 1.0 : isSelected ? 0.95 : 0.65,
        depthTest: !isEditingThis,
      });

      const wire = new THREE.LineSegments(edges, lineMat);
      wire.position.set(comp.center.x, comp.center.y, comp.center.z);
      wire.userData.editorOnly = true;
      wire.scale.set(1.002, 1.002, 1.002);
      if (isEditingThis) wire.renderOrder = 900;
      group.add(wire);

      if (isSelected || isEditingThis) {
        const fillGeo = new THREE.BoxGeometry(sx, sy, sz);
        const fillMat = new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity: isEditingThis ? 0.11 : 0.07,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        const fillMesh = new THREE.Mesh(fillGeo, fillMat);
        fillMesh.position.copy(wire.position);
        fillMesh.userData.editorOnly = true;
        group.add(fillMesh);
      }

      if (isEditingThis) {
        const hx = sx * 0.5;
        const hy = sy * 0.5;
        const hz = sz * 0.5;
        const handleDefs: { axis: 'x' | 'y' | 'z'; sign: 1 | -1; offset: [number, number, number] }[] = [
          { axis: 'x', sign: 1, offset: [hx, 0, 0] },
          { axis: 'x', sign: -1, offset: [-hx, 0, 0] },
          { axis: 'y', sign: 1, offset: [0, hy, 0] },
          { axis: 'y', sign: -1, offset: [0, -hy, 0] },
          { axis: 'z', sign: 1, offset: [0, 0, hz] },
          { axis: 'z', sign: -1, offset: [0, 0, -hz] },
        ];

        const invScaleX = 1 / Math.max(0.05, Math.abs(worldScale.x));
        const invScaleY = 1 / Math.max(0.05, Math.abs(worldScale.y));
        const invScaleZ = 1 / Math.max(0.05, Math.abs(worldScale.z));

        for (const h of handleDefs) {
          const handleGeo = new THREE.BoxGeometry(0.18, 0.18, 0.18);
          const handleMat = new THREE.MeshBasicMaterial({
            color: 0xa3e635,
            depthTest: false,
            transparent: true,
            opacity: 0.96,
          });
          const handleMesh = new THREE.Mesh(handleGeo, handleMat);
          handleMesh.position.set(
            comp.center.x + h.offset[0],
            comp.center.y + h.offset[1],
            comp.center.z + h.offset[2]
          );
          handleMesh.scale.set(invScaleX, invScaleY, invScaleZ);
          handleMesh.renderOrder = 999;
          handleMesh.userData.editorOnly = true;
          handleMesh.userData.colliderHandle = {
            goId: go.id,
            componentId: comp.id,
            axis: h.axis,
            sign: h.sign,
          } satisfies ColliderHandleData;
          group.add(handleMesh);
        }
      }
    } else if (comp.kind === 'mesh_collider') {
      const childMeshes: THREE.Mesh[] = [];
      go.object3D.traverse((child) => {
        if (child instanceof THREE.Mesh && !child.userData.editorOnly && child.geometry) {
          childMeshes.push(child);
        }
      });

      if (childMeshes.length === 0) continue;

      if (comp.convex) {
        const convexGeo = buildConvexPreviewGeometry(childMeshes, rootInverse);
        if (convexGeo) {
          const edgesGeo = new THREE.EdgesGeometry(convexGeo, 1);
          convexGeo.dispose();
          const lineMat = new THREE.LineBasicMaterial({
            color,
            transparent: true,
            opacity: isSelected ? 0.95 : 0.65,
          });
          const wire = new THREE.LineSegments(edgesGeo, lineMat);
          wire.scale.setScalar(1.003);
          wire.userData.editorOnly = true;
          group.add(wire);
          continue;
        }
      }

      for (const m of childMeshes) {
        const wireGeo = new THREE.WireframeGeometry(m.geometry);
        const lineMat = new THREE.LineBasicMaterial({
          color,
          transparent: true,
          opacity: isSelected ? 0.75 : 0.45,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        });
        const wire = new THREE.LineSegments(wireGeo, lineMat);
        const relMatrix = rootInverse.clone().multiply(m.matrixWorld);
        const pos = new THREE.Vector3();
        const quat = new THREE.Quaternion();
        const scl = new THREE.Vector3();
        relMatrix.decompose(pos, quat, scl);
        wire.position.copy(pos);
        wire.quaternion.copy(quat);
        wire.scale.copy(scl).multiplyScalar(1.002);
        wire.userData.editorOnly = true;
        group.add(wire);
      }
    }
  }

  go.object3D.add(group);
}

export function collectCollisionMeshes(object3D: THREE.Object3D): THREE.Mesh[] {
  const meshes: THREE.Mesh[] = [];
  object3D.traverse((child) => {
    if (child instanceof THREE.Mesh && !child.userData.editorOnly && child.geometry) {
      meshes.push(child);
    }
  });
  return meshes;
}

export function getComponentDisplayName(comp: EngineComponent): string {
  switch (comp.kind) {
    case 'box_collider':
      return 'Box Collider';
    case 'mesh_collider':
      return 'Mesh Collider';
    case 'volume_profile':
      return 'Volume Profile';
    case 'car_controller':
      return 'Car Controller';
    case 'camera_tps':
      return 'Camera TPS';
  }
}
