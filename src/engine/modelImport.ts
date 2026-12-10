import * as THREE from 'three';

function flipGeometryWinding(geom: THREE.BufferGeometry): void {
  if (geom.index) {
    const idx = geom.index;
    for (let i = 0; i + 2 < idx.count; i += 3) {
      const b = idx.getX(i + 1);
      const c = idx.getX(i + 2);
      idx.setX(i + 1, c);
      idx.setX(i + 2, b);
    }
    idx.needsUpdate = true;
  } else {
    for (const attr of Object.values(geom.attributes)) {
      if (!attr) continue;
      const itemSize = attr.itemSize;
      const arr = attr.array as Float32Array;
      for (let i = 0; i + 2 < attr.count; i += 3) {
        const i1 = (i + 1) * itemSize;
        const i2 = (i + 2) * itemSize;
        for (let k = 0; k < itemSize; k++) {
          const tmp = arr[i1 + k];
          arr[i1 + k] = arr[i2 + k];
          arr[i2 + k] = tmp;
        }
      }
      attr.needsUpdate = true;
    }
  }
}

function bakeUniformAndLeafScales(node: THREE.Object3D): void {
  const sx = node.scale.x;
  const sy = node.scale.y;
  const sz = node.scale.z;
  const isIdentity =
    Math.abs(sx - 1) <= 1e-4 && Math.abs(sy - 1) <= 1e-4 && Math.abs(sz - 1) <= 1e-4;

  if (!isIdentity) {
    const isUniform = Math.abs(sx - sy) <= 1e-4 && Math.abs(sy - sz) <= 1e-4;
    if (isUniform) {
      if (node instanceof THREE.Mesh && node.geometry) {
        node.geometry = node.geometry.clone();
        node.geometry.scale(sx, sy, sz);
        if (sx < 0) flipGeometryWinding(node.geometry);
        node.geometry.computeVertexNormals();
        node.geometry.computeBoundingBox();
        node.geometry.computeBoundingSphere();
      }
      for (const child of node.children) {
        child.position.multiplyScalar(sx);
        child.scale.multiplyScalar(sx);
      }
      node.scale.set(1, 1, 1);
    } else if (node instanceof THREE.Mesh && node.geometry && node.children.length === 0) {
      node.geometry = node.geometry.clone();
      node.geometry.scale(sx, sy, sz);
      if (sx * sy * sz < 0) flipGeometryWinding(node.geometry);
      node.geometry.computeVertexNormals();
      node.geometry.computeBoundingBox();
      node.geometry.computeBoundingSphere();
      node.scale.set(1, 1, 1);
    }
  } else if (node instanceof THREE.Mesh && node.geometry) {
    node.geometry.computeBoundingBox();
    node.geometry.computeBoundingSphere();
  }

  for (const child of node.children) {
    bakeUniformAndLeafScales(child);
  }
}

export interface NormalizedImportResult {
  root: THREE.Group;
  partCount: number;
  autoScaleFactor: number | null;
}

/**
 * Normalizes an imported FBX/OBJ group so every child partition keeps its exact
 * proportional scale & centering without relying on an intermediate scaled wrapper
 * that can be stripped when sub-parts are registered into the scene hierarchy.
 */
export function normalizeImportedModelRoot(loadedGroup: THREE.Group): NormalizedImportResult {
  loadedGroup.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(loadedGroup);
  const size = new THREE.Vector3();
  box.getSize(size);
  const maxDim = Math.max(size.x, size.y, size.z);

  let autoScaleFactor: number | null = null;
  if (maxDim > 15 || (maxDim > 0 && maxDim < 0.2)) {
    autoScaleFactor = 3.5 / maxDim;
    loadedGroup.scale.multiplyScalar(autoScaleFactor);
    loadedGroup.updateMatrixWorld(true);
  }

  const boxAfter = new THREE.Box3().setFromObject(loadedGroup);
  const center = new THREE.Vector3();
  boxAfter.getCenter(center);
  loadedGroup.position.set(
    loadedGroup.position.x - center.x,
    loadedGroup.position.y - boxAfter.min.y,
    loadedGroup.position.z - center.z
  );
  loadedGroup.updateMatrixWorld(true);

  const root = new THREE.Group();
  root.add(loadedGroup);
  root.updateMatrixWorld(true);

  // Move every direct child directly onto root while baking loadedGroup's matrix
  // into each child's local transform so reparenting sub-parts never loses scale/offset.
  for (const child of [...loadedGroup.children]) {
    root.attach(child);
  }
  root.remove(loadedGroup);
  root.updateMatrixWorld(true);

  // Bake inherited FBX cm/m scales (e.g. 100 or 0.0175) cleanly into mesh geometries
  // so every separated part ends up with scale (1, 1, 1) and valid bounding spheres.
  for (const child of root.children) {
    bakeUniformAndLeafScales(child);
  }
  root.updateMatrixWorld(true);

  let partCount = 0;
  root.traverse((c) => {
    if (c instanceof THREE.Mesh && !c.userData?.editorOnly) {
      partCount++;
    }
  });

  return {
    root,
    partCount,
    autoScaleFactor,
  };
}
