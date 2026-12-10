import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { normalizeImportedModelRoot } from './modelImport';

test('normalizeImportedModelRoot keeps proportional size across separated Blender FBX parts with 100x node scale', () => {
  const fbxGroup = new THREE.Group();
  // Simulate Blender FBX export: centimeter unit root or 100x child scales with 0.02m geometry
  const partA = new THREE.Mesh(
    new THREE.BoxGeometry(2, 2, 2),
    new THREE.MeshStandardMaterial()
  );
  partA.name = 'Cube';
  partA.scale.set(100, 100, 100);
  partA.position.set(0, 100, 0);

  const partB = new THREE.Mesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial()
  );
  partB.name = 'Cube_Part';
  partB.scale.set(100, 100, 100);
  partB.position.set(300, 50, 0);

  fbxGroup.add(partA, partB);

  const { root, partCount, autoScaleFactor } = normalizeImportedModelRoot(fbxGroup);

  assert.equal(partCount, 2);
  assert.ok(autoScaleFactor !== null && autoScaleFactor < 0.05);
  assert.equal(root.children.length, 2);

  // Every separated part should have clean (1, 1, 1) scale — no giant 100x scale left over
  for (const child of root.children) {
    assert.ok(Math.abs(child.scale.x - 1) < 1e-3);
    assert.ok(Math.abs(child.scale.y - 1) < 1e-3);
    assert.ok(Math.abs(child.scale.z - 1) < 1e-3);
  }

  const totalBox = new THREE.Box3().setFromObject(root);
  const totalSize = new THREE.Vector3();
  totalBox.getSize(totalSize);
  const maxDim = Math.max(totalSize.x, totalSize.y, totalSize.z);
  assert.ok(Math.abs(maxDim - 3.5) < 1e-3, `Expected maxDim 3.5, got ${maxDim}`);
  assert.ok(Math.abs(totalBox.min.y) < 1e-3, `Expected model grounded at y=0, got ${totalBox.min.y}`);

  // Part B should remain half the height of Part A
  const boxA = new THREE.Box3().setFromObject(root.children[0]);
  const boxB = new THREE.Box3().setFromObject(root.children[1]);
  const sizeA = new THREE.Vector3();
  const sizeB = new THREE.Vector3();
  boxA.getSize(sizeA);
  boxB.getSize(sizeB);
  assert.ok(Math.abs(sizeA.y / sizeB.y - 2) < 1e-3);
});

test('normalizeImportedModelRoot handles nested group containers without losing scale when reparenting', () => {
  const fbxGroup = new THREE.Group();
  const subGroup = new THREE.Group();
  subGroup.scale.set(0.01, 0.01, 0.01);

  const mesh1 = new THREE.Mesh(new THREE.BoxGeometry(200, 200, 200));
  const mesh2 = new THREE.Mesh(new THREE.BoxGeometry(200, 100, 200));
  mesh2.position.set(200, 0, 0);
  subGroup.add(mesh1, mesh2);
  fbxGroup.add(subGroup);

  const { root, partCount } = normalizeImportedModelRoot(fbxGroup);
  assert.equal(partCount, 2);

  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  box.getSize(size);
  assert.ok(Math.abs(size.x - 4) < 1e-3);
  assert.ok(Math.abs(size.y - 2) < 1e-3);
});
