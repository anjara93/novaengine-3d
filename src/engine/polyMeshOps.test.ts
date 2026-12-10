import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  buildBufferGeometryFromPolyMesh,
  isPolyFaceHidden,
  polyMeshFromBufferGeometry,
} from './polyMesh';
import {
  applyLoopCut,
  findLoopCutRing,
  separateSelectedFaces,
} from './polyMeshOps';

test('applyLoopCut slides cleanly at 0.5 and off-center ratios for 1 and multiple cuts', () => {
  const boxGeo = new THREE.BoxGeometry(2, 2, 2);
  const poly = polyMeshFromBufferGeometry(boxGeo);
  assert.equal(poly.faces.size, 6);

  const firstEdge = Array.from(poly.faces.values())[0].vertIds;
  const startKey = `${Math.min(firstEdge[0], firstEdge[1])}_${Math.max(firstEdge[0], firstEdge[1])}`;
  const ring = findLoopCutRing(poly, startKey);
  assert.ok(ring.length >= 4);

  const polyCenter = polyMeshFromBufferGeometry(boxGeo);
  const resCenter = applyLoopCut(polyCenter, findLoopCutRing(polyCenter, startKey), 1, 0.5);
  assert.equal(resCenter.newEdgeKeys.size, 4);
  assert.equal(polyCenter.faces.size, 10);

  const polyMulti = polyMeshFromBufferGeometry(boxGeo);
  const resMulti = applyLoopCut(polyMulti, findLoopCutRing(polyMulti, startKey), 2, 0.3);
  assert.equal(resMulti.newEdgeKeys.size, 8);
  assert.equal(polyMulti.faces.size, 14);
});

test('separateSelectedFaces splits faces cleanly and hidden faces are skipped from built geometry', () => {
  const boxGeo = new THREE.BoxGeometry(2, 2, 2);
  const poly = polyMeshFromBufferGeometry(boxGeo);
  const firstFaceId = Array.from(poly.faces.keys())[0];

  const sep = separateSelectedFaces(poly, new Set([firstFaceId]));
  assert.ok(sep !== null);
  assert.equal(poly.faces.size, 5);
  assert.equal(sep.faces.size, 1);

  const remainingFaceId = Array.from(poly.faces.keys())[0];
  poly.hiddenFaces = new Set([remainingFaceId]);
  const remainingFace = poly.faces.get(remainingFaceId)!;
  assert.equal(isPolyFaceHidden(poly, remainingFace), true);

  const built = buildBufferGeometryFromPolyMesh(poly);
  const triCount = built.geometry.index
    ? built.geometry.index.count / 3
    : built.geometry.attributes.position.count / 3;
  // 4 visible quad faces = 8 triangles
  assert.equal(triCount, 8);
});
