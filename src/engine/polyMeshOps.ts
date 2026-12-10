import * as THREE from 'three';
import type {
  EditDeleteMode,
  EditMergeMode,
  EditSelectionMode,
  KnifeCutPoint,
  PolyFace,
  PolyMeshData,
} from '../types/editMode';
import {
  addFace,
  addVertex,
  buildEdgeMap,
  clonePolyMesh,
  computeBoxUV,
  createEmptyPolyMesh,
  edgeKey,
  getFaceCenter,
  getFaceNormal,
  isPolyFaceHidden,
  parseEdgeKey,
  pruneUnusedVertices,
  recalculateBoxUVs,
} from './polyMesh';

export function getSelectedVertexIds(
  mesh: PolyMeshData,
  mode: EditSelectionMode,
  selVerts: Set<number>,
  selEdges: Set<string>,
  selFaces: Set<number>
): Set<number> {
  if (mode === 'vertex') {
    return new Set(Array.from(selVerts).filter((id) => mesh.vertices.has(id)));
  }
  const result = new Set<number>();
  if (mode === 'edge') {
    for (const key of selEdges) {
      const [a, b] = parseEdgeKey(key);
      if (mesh.vertices.has(a)) result.add(a);
      if (mesh.vertices.has(b)) result.add(b);
    }
    return result;
  }
  for (const fid of selFaces) {
    const f = mesh.faces.get(fid);
    if (!f) continue;
    for (const vid of f.vertIds) {
      if (mesh.vertices.has(vid)) result.add(vid);
    }
  }
  return result;
}

export function syncSelectionSetsAfterModeChange(
  mesh: PolyMeshData,
  fromMode: EditSelectionMode,
  toMode: EditSelectionMode,
  selVerts: Set<number>,
  selEdges: Set<string>,
  selFaces: Set<number>
): { verts: Set<number>; edges: Set<string>; faces: Set<number> } {
  const edgeMap = buildEdgeMap(mesh);

  if (fromMode === toMode) {
    return {
      verts: new Set(selVerts),
      edges: new Set(selEdges),
      faces: new Set(selFaces),
    };
  }

  // Convert source selection into vertices first, or expand directly
  let verts = new Set<number>();
  if (fromMode === 'vertex') {
    verts = new Set(Array.from(selVerts).filter((id) => mesh.vertices.has(id)));
  } else if (fromMode === 'edge') {
    for (const key of selEdges) {
      const [a, b] = parseEdgeKey(key);
      if (mesh.vertices.has(a)) verts.add(a);
      if (mesh.vertices.has(b)) verts.add(b);
    }
  } else {
    for (const fid of selFaces) {
      const f = mesh.faces.get(fid);
      if (f) f.vertIds.forEach((v) => verts.add(v));
    }
  }

  const edges = new Set<string>();
  const faces = new Set<number>();

  if (toMode === 'edge') {
    if (fromMode === 'face') {
      for (const fid of selFaces) {
        const f = mesh.faces.get(fid);
        if (!f) continue;
        for (let i = 0; i < f.vertIds.length; i++) {
          edges.add(edgeKey(f.vertIds[i], f.vertIds[(i + 1) % f.vertIds.length]));
        }
      }
    } else {
      for (const [key, e] of edgeMap) {
        if (verts.has(e.a) && verts.has(e.b)) edges.add(key);
      }
    }
  } else if (toMode === 'face') {
    if (fromMode === 'edge') {
      for (const f of mesh.faces.values()) {
        let allEdges = true;
        for (let i = 0; i < f.vertIds.length; i++) {
          if (!selEdges.has(edgeKey(f.vertIds[i], f.vertIds[(i + 1) % f.vertIds.length]))) {
            allEdges = false;
            break;
          }
        }
        if (allEdges) faces.add(f.id);
      }
    } else {
      for (const f of mesh.faces.values()) {
        if (f.vertIds.every((v) => verts.has(v))) faces.add(f.id);
      }
    }
  }

  return { verts, edges, faces };
}

export function findEdgeLoop(mesh: PolyMeshData, startEdgeKey: string): Set<string> {
  const edgeMap = buildEdgeMap(mesh);
  const result = new Set<string>([startEdgeKey]);

  const walkFromVertex = (prevVert: number, currVert: number) => {
    let prev = prevVert;
    let curr = currVert;
    const visitedVerts = new Set<number>([prev]);

    for (let step = 0; step < 500; step++) {
      if (visitedVerts.has(curr)) break;
      visitedVerts.add(curr);

      const incomingKey = edgeKey(prev, curr);
      const incomingRef = edgeMap.get(incomingKey);
      if (!incomingRef || incomingRef.faces.length !== 2) break;

      // Find all edges incident to currVert
      const incidentKeys: string[] = [];
      for (const [k, e] of edgeMap) {
        if (e.a === curr || e.b === curr) incidentKeys.push(k);
      }
      // Standard Blender edge loop continues across 4-valent vertices (not sharing a face with incoming edge)
      if (incidentKeys.length !== 4) break;

      const sharedFaces = new Set(incomingRef.faces.map((f) => f.faceId));
      const oppKey = incidentKeys.find((k) => {
        if (k === incomingKey) return false;
        const ref = edgeMap.get(k);
        if (!ref) return false;
        return !ref.faces.some((f) => sharedFaces.has(f.faceId));
      });
      if (!oppKey) break;

      result.add(oppKey);
      const [oa, ob] = parseEdgeKey(oppKey);
      const nextVert = oa === curr ? ob : oa;
      prev = curr;
      curr = nextVert;
    }
  };

  const [a, b] = parseEdgeKey(startEdgeKey);
  walkFromVertex(a, b);
  walkFromVertex(b, a);
  return result;
}

export function findFaceLoop(mesh: PolyMeshData, startEdgeKey: string): Set<number> {
  const ring = findLoopCutRing(mesh, startEdgeKey);
  return new Set(ring.map((seg) => seg.faceId));
}

export function selectLinked(
  mesh: PolyMeshData,
  mode: EditSelectionMode,
  selVerts: Set<number>,
  selEdges: Set<string>,
  selFaces: Set<number>
): { verts: Set<number>; edges: Set<string>; faces: Set<number> } {
  const vertAdj = new Map<number, Set<number>>();
  const addAdj = (u: number, v: number) => {
    let s = vertAdj.get(u);
    if (!s) {
      s = new Set();
      vertAdj.set(u, s);
    }
    s.add(v);
  };

  for (const f of mesh.faces.values()) {
    for (let i = 0; i < f.vertIds.length; i++) {
      const a = f.vertIds[i];
      const b = f.vertIds[(i + 1) % f.vertIds.length];
      addAdj(a, b);
      addAdj(b, a);
    }
  }
  for (const [a, b] of mesh.looseEdges) {
    addAdj(a, b);
    addAdj(b, a);
  }

  const seedVerts = getSelectedVertexIds(mesh, mode, selVerts, selEdges, selFaces);
  const visited = new Set<number>(seedVerts);
  const queue = Array.from(seedVerts);

  while (queue.length > 0) {
    const cur = queue.pop()!;
    const neighbors = vertAdj.get(cur);
    if (!neighbors) continue;
    for (const nb of neighbors) {
      if (!visited.has(nb)) {
        visited.add(nb);
        queue.push(nb);
      }
    }
  }

  const nextVerts = new Set(visited);
  const nextEdges = new Set<string>();
  const nextFaces = new Set<number>();
  const edgeMap = buildEdgeMap(mesh);
  for (const [k, e] of edgeMap) {
    if (visited.has(e.a) && visited.has(e.b)) nextEdges.add(k);
  }
  for (const f of mesh.faces.values()) {
    if (f.vertIds.some((v) => visited.has(v))) nextFaces.add(f.id);
  }
  return { verts: nextVerts, edges: nextEdges, faces: nextFaces };
}

export function growOrShrinkSelection(
  mesh: PolyMeshData,
  mode: EditSelectionMode,
  selVerts: Set<number>,
  selEdges: Set<string>,
  selFaces: Set<number>,
  grow: boolean
): { verts: Set<number>; edges: Set<string>; faces: Set<number> } {
  const edgeMap = buildEdgeMap(mesh);
  const nextVerts = new Set(selVerts);
  const nextEdges = new Set(selEdges);
  const nextFaces = new Set(selFaces);

  if (mode === 'vertex') {
    if (grow) {
      for (const e of edgeMap.values()) {
        if (selVerts.has(e.a)) nextVerts.add(e.b);
        if (selVerts.has(e.b)) nextVerts.add(e.a);
      }
    } else {
      for (const vid of selVerts) {
        let allNeighborsSelected = true;
        for (const e of edgeMap.values()) {
          if (e.a === vid && !selVerts.has(e.b)) {
            allNeighborsSelected = false;
            break;
          }
          if (e.b === vid && !selVerts.has(e.a)) {
            allNeighborsSelected = false;
            break;
          }
        }
        if (!allNeighborsSelected) nextVerts.delete(vid);
      }
    }
  } else if (mode === 'edge') {
    const touchedVerts = new Set<number>();
    for (const k of selEdges) {
      const [a, b] = parseEdgeKey(k);
      touchedVerts.add(a);
      touchedVerts.add(b);
    }
    if (grow) {
      for (const [k, e] of edgeMap) {
        if (touchedVerts.has(e.a) || touchedVerts.has(e.b)) nextEdges.add(k);
      }
    } else {
      for (const k of selEdges) {
        const [a, b] = parseEdgeKey(k);
        let aHasUnsel = false;
        let bHasUnsel = false;
        for (const [ok, oe] of edgeMap) {
          if (selEdges.has(ok)) continue;
          if (oe.a === a || oe.b === a) aHasUnsel = true;
          if (oe.a === b || oe.b === b) bHasUnsel = true;
        }
        if (aHasUnsel || bHasUnsel) nextEdges.delete(k);
      }
    }
  } else {
    const touchedVerts = new Set<number>();
    for (const fid of selFaces) {
      const f = mesh.faces.get(fid);
      if (f) f.vertIds.forEach((v) => touchedVerts.add(v));
    }
    if (grow) {
      for (const f of mesh.faces.values()) {
        if (f.vertIds.some((v) => touchedVerts.has(v))) nextFaces.add(f.id);
      }
    } else {
      const boundaryVerts = new Set<number>();
      for (const f of mesh.faces.values()) {
        if (!selFaces.has(f.id)) {
          f.vertIds.forEach((v) => boundaryVerts.add(v));
        }
      }
      for (const fid of selFaces) {
        const f = mesh.faces.get(fid);
        if (f && f.vertIds.some((v) => boundaryVerts.has(v))) {
          nextFaces.delete(fid);
        }
      }
    }
  }

  return { verts: nextVerts, edges: nextEdges, faces: nextFaces };
}

/* -------------------------------------------------------------------------- */
/* Extrude                                                                    */
/* -------------------------------------------------------------------------- */

export function extrudeFacesRegion(
  mesh: PolyMeshData,
  selectedFaceIds: Set<number>
): {
  newFaceIds: Set<number>;
  newVertIds: Set<number>;
  avgNormal: THREE.Vector3;
} {
  const validFaces = Array.from(selectedFaceIds)
    .map((id) => mesh.faces.get(id))
    .filter((f): f is PolyFace => Boolean(f));

  if (validFaces.length === 0) {
    return { newFaceIds: new Set(), newVertIds: new Set(), avgNormal: new THREE.Vector3(0, 1, 0) };
  }

  const directedEdges = new Set<string>();
  const avgNormal = new THREE.Vector3();
  const selVertIds = new Set<number>();

  for (const f of validFaces) {
    avgNormal.add(getFaceNormal(mesh, f));
    const n = f.vertIds.length;
    for (let i = 0; i < n; i++) {
      const u = f.vertIds[i];
      const v = f.vertIds[(i + 1) % n];
      directedEdges.add(`${u}->${v}`);
      selVertIds.add(u);
    }
  }
  if (avgNormal.lengthSq() > 1e-10) avgNormal.normalize();
  else avgNormal.set(0, 1, 0);

  // Duplicate vertices of the extruded region
  const oldToNew = new Map<number, number>();
  const newVertIds = new Set<number>();
  for (const vid of selVertIds) {
    const v = mesh.vertices.get(vid);
    if (!v) continue;
    const newId = addVertex(mesh, v.pos);
    oldToNew.set(vid, newId);
    newVertIds.add(newId);
  }

  // Boundary edges (a -> b where b -> a is NOT in selected faces)
  const boundaryEdges: Array<{ a: number; b: number; matIdx: number }> = [];
  for (const f of validFaces) {
    const n = f.vertIds.length;
    for (let i = 0; i < n; i++) {
      const a = f.vertIds[i];
      const b = f.vertIds[(i + 1) % n];
      if (!directedEdges.has(`${b}->${a}`)) {
        boundaryEdges.push({ a, b, matIdx: f.materialIndex });
      }
    }
  }

  // Rebind selected faces to the new extruded vertices
  const newFaceIds = new Set<number>();
  for (const f of validFaces) {
    f.vertIds = f.vertIds.map((vid) => oldToNew.get(vid) ?? vid);
    newFaceIds.add(f.id);
  }

  // Build connecting side quads along boundary
  for (const be of boundaryEdges) {
    const aNew = oldToNew.get(be.a);
    const bNew = oldToNew.get(be.b);
    if (aNew === undefined || bNew === undefined) continue;
    const quadId = addFace(
      mesh,
      [be.a, be.b, bNew, aNew],
      [
        new THREE.Vector2(0, 0),
        new THREE.Vector2(1, 0),
        new THREE.Vector2(1, 1),
        new THREE.Vector2(0, 1),
      ],
      be.matIdx
    );
    if (quadId !== null) {
      const qFace = mesh.faces.get(quadId);
      if (qFace) {
        const qn = getFaceNormal(mesh, qFace);
        qFace.uvs = qFace.vertIds.map((vid) => computeBoxUV(mesh.vertices.get(vid)!.pos, qn));
      }
    }
  }

  pruneUnusedVertices(mesh);
  return { newFaceIds, newVertIds, avgNormal };
}

export function extrudeFacesIndividual(
  mesh: PolyMeshData,
  selectedFaceIds: Set<number>
): {
  newFaceIds: Set<number>;
  groups: Array<{ vertIds: number[]; normal: THREE.Vector3 }>;
} {
  const newFaceIds = new Set<number>();
  const groups: Array<{ vertIds: number[]; normal: THREE.Vector3 }> = [];

  for (const fid of Array.from(selectedFaceIds)) {
    const f = mesh.faces.get(fid);
    if (!f) continue;
    const normal = getFaceNormal(mesh, f);
    const oldVerts = [...f.vertIds];
    const newVerts = oldVerts.map((vid) => {
      const v = mesh.vertices.get(vid)!;
      return addVertex(mesh, v.pos);
    });
    f.vertIds = newVerts;
    newFaceIds.add(f.id);
    groups.push({ vertIds: newVerts, normal });

    for (let i = 0; i < oldVerts.length; i++) {
      const a = oldVerts[i];
      const b = oldVerts[(i + 1) % oldVerts.length];
      const aN = newVerts[i];
      const bN = newVerts[(i + 1) % newVerts.length];
      addFace(
        mesh,
        [a, b, bN, aN],
        [
          new THREE.Vector2(0, 0),
          new THREE.Vector2(1, 0),
          new THREE.Vector2(1, 1),
          new THREE.Vector2(0, 1),
        ],
        f.materialIndex
      );
    }
  }

  pruneUnusedVertices(mesh);
  return { newFaceIds, groups };
}

export function extrudeEdges(
  mesh: PolyMeshData,
  selectedEdgeKeys: Set<string>
): {
  newEdgeKeys: Set<string>;
  newVertIds: Set<number>;
  avgNormal: THREE.Vector3;
} {
  const edgeMap = buildEdgeMap(mesh);
  const vertsToClone = new Set<number>();
  const validEdges: Array<{ a: number; b: number; matIdx: number; faceNormal: THREE.Vector3 }> = [];

  for (const key of selectedEdgeKeys) {
    const ref = edgeMap.get(key);
    if (!ref) continue;
    let a = ref.a;
    let b = ref.b;
    let matIdx = 0;
    const avgN = new THREE.Vector3(0, 1, 0);
    if (ref.faces.length > 0) {
      const f = mesh.faces.get(ref.faces[0].faceId);
      if (f) {
        matIdx = f.materialIndex;
        avgN.copy(getFaceNormal(mesh, f));
        // Flip edge order relative to existing face so new quad shares opposite winding
        if (ref.faces[0].dir === 1) {
          a = ref.b;
          b = ref.a;
        }
      }
    }
    vertsToClone.add(a);
    vertsToClone.add(b);
    validEdges.push({ a, b, matIdx, faceNormal: avgN });
  }

  if (validEdges.length === 0) {
    return { newEdgeKeys: new Set(), newVertIds: new Set(), avgNormal: new THREE.Vector3(0, 1, 0) };
  }

  const oldToNew = new Map<number, number>();
  const newVertIds = new Set<number>();
  for (const vid of vertsToClone) {
    const v = mesh.vertices.get(vid);
    if (!v) continue;
    const nv = addVertex(mesh, v.pos);
    oldToNew.set(vid, nv);
    newVertIds.add(nv);
  }

  const avgNormal = new THREE.Vector3();
  const newEdgeKeys = new Set<string>();

  for (const e of validEdges) {
    avgNormal.add(e.faceNormal);
    const aN = oldToNew.get(e.a);
    const bN = oldToNew.get(e.b);
    if (aN === undefined || bN === undefined) continue;
    addFace(
      mesh,
      [e.a, e.b, bN, aN],
      [
        new THREE.Vector2(0, 0),
        new THREE.Vector2(1, 0),
        new THREE.Vector2(1, 1),
        new THREE.Vector2(0, 1),
      ],
      e.matIdx
    );
    newEdgeKeys.add(edgeKey(aN, bN));
  }

  if (avgNormal.lengthSq() > 1e-10) avgNormal.normalize();
  else avgNormal.set(0, 1, 0);

  return { newEdgeKeys, newVertIds, avgNormal };
}

export function extrudeVertices(
  mesh: PolyMeshData,
  selectedVertIds: Set<number>
): { newVertIds: Set<number> } {
  const newVertIds = new Set<number>();
  for (const vid of Array.from(selectedVertIds)) {
    const v = mesh.vertices.get(vid);
    if (!v) continue;
    const nv = addVertex(mesh, v.pos);
    mesh.looseEdges.push([vid, nv]);
    newVertIds.add(nv);
  }
  return { newVertIds };
}

/* -------------------------------------------------------------------------- */
/* Inset Faces (I)                                                            */
/* -------------------------------------------------------------------------- */

export function insetFaces(
  mesh: PolyMeshData,
  selectedFaceIds: Set<number>,
  insetAmount: number,
  depth = 0
): { newFaceIds: Set<number> } {
  const t = THREE.MathUtils.clamp(insetAmount, 0.01, 0.92);
  const validFaces = Array.from(selectedFaceIds)
    .map((id) => mesh.faces.get(id))
    .filter((f): f is PolyFace => Boolean(f));

  if (validFaces.length === 0) return { newFaceIds: new Set() };

  const directedEdges = new Set<string>();
  const vertNormals = new Map<number, THREE.Vector3>();
  const vertCenters = new Map<number, { sum: THREE.Vector3; count: number }>();

  for (const f of validFaces) {
    const fc = getFaceCenter(mesh, f);
    const fn = getFaceNormal(mesh, f);
    for (let i = 0; i < f.vertIds.length; i++) {
      const a = f.vertIds[i];
      const b = f.vertIds[(i + 1) % f.vertIds.length];
      directedEdges.add(`${a}->${b}`);

      const vn = vertNormals.get(a) ?? new THREE.Vector3();
      vn.add(fn);
      vertNormals.set(a, vn);

      const vc = vertCenters.get(a) ?? { sum: new THREE.Vector3(), count: 0 };
      vc.sum.add(fc);
      vc.count++;
      vertCenters.set(a, vc);
    }
  }

  const boundaryEdges: Array<{ a: number; b: number; matIdx: number }> = [];
  const boundaryVerts = new Set<number>();
  for (const f of validFaces) {
    for (let i = 0; i < f.vertIds.length; i++) {
      const a = f.vertIds[i];
      const b = f.vertIds[(i + 1) % f.vertIds.length];
      if (!directedEdges.has(`${b}->${a}`)) {
        boundaryEdges.push({ a, b, matIdx: f.materialIndex });
        boundaryVerts.add(a);
        boundaryVerts.add(b);
      }
    }
  }

  const oldToNew = new Map<number, number>();
  for (const vid of boundaryVerts) {
    const v = mesh.vertices.get(vid);
    if (!v) continue;
    const vc = vertCenters.get(vid);
    const vn = vertNormals.get(vid);
    const targetCenter = vc && vc.count > 0 ? vc.sum.clone().divideScalar(vc.count) : v.pos.clone();
    const normal = vn && vn.lengthSq() > 1e-10 ? vn.clone().normalize() : new THREE.Vector3(0, 1, 0);
    const newPos = v.pos.clone().lerp(targetCenter, t).addScaledVector(normal, depth);
    oldToNew.set(vid, addVertex(mesh, newPos));
  }

  const newFaceIds = new Set<number>();
  for (const f of validFaces) {
    f.vertIds = f.vertIds.map((vid) => oldToNew.get(vid) ?? vid);
    const fn = getFaceNormal(mesh, f);
    f.uvs = f.vertIds.map((vid) => computeBoxUV(mesh.vertices.get(vid)!.pos, fn));
    newFaceIds.add(f.id);
  }

  for (const be of boundaryEdges) {
    const aN = oldToNew.get(be.a);
    const bN = oldToNew.get(be.b);
    if (aN === undefined || bN === undefined) continue;
    const qId = addFace(
      mesh,
      [be.a, be.b, bN, aN],
      undefined,
      be.matIdx
    );
    if (qId !== null) {
      const qf = mesh.faces.get(qId);
      if (qf) {
        const qn = getFaceNormal(mesh, qf);
        qf.uvs = qf.vertIds.map((vid) => computeBoxUV(mesh.vertices.get(vid)!.pos, qn));
      }
    }
  }

  pruneUnusedVertices(mesh);
  return { newFaceIds };
}

/* -------------------------------------------------------------------------- */
/* Loop Cut (Ctrl+R)                                                          */
/* -------------------------------------------------------------------------- */

export interface LoopCutSegment {
  faceId: number;
  u0: number;
  u1: number;
  w1: number;
  w0: number;
  edgeAKey: string;
  edgeBKey: string;
}

export function findLoopCutRing(mesh: PolyMeshData, startEdgeKey: string): LoopCutSegment[] {
  const edgeMap = buildEdgeMap(mesh);
  const startRef = edgeMap.get(startEdgeKey);
  if (!startRef || startRef.faces.length === 0) return [];

  const visitedFaces = new Set<number>();
  const ring: LoopCutSegment[] = [];

  const getQuadOpp = (face: PolyFace, eKey: string): { u0: number; u1: number; w1: number; w0: number; oppKey: string } | null => {
    if (face.vertIds.length !== 4) return null;
    for (let i = 0; i < 4; i++) {
      const a = face.vertIds[i];
      const b = face.vertIds[(i + 1) % 4];
      if (edgeKey(a, b) === eKey) {
        const u0 = a;
        const u1 = b;
        const w1 = face.vertIds[(i + 2) % 4];
        const w0 = face.vertIds[(i + 3) % 4];
        return { u0, u1, w1, w0, oppKey: edgeKey(w0, w1) };
      }
    }
    return null;
  };

  // Walk in direction of face 0, then in direction of face 1 (if not closed loop)
  const walkDirection = (initialFaceId: number, initialEdgeKey: string, prepend: boolean) => {
    let curFaceId: number | null = initialFaceId;
    let curEdgeKey = initialEdgeKey;

    while (curFaceId !== null) {
      if (visitedFaces.has(curFaceId)) break;
      const face = mesh.faces.get(curFaceId);
      if (!face || face.vertIds.length !== 4 || isPolyFaceHidden(mesh, face)) break;
      const parsed = getQuadOpp(face, curEdgeKey);
      if (!parsed) break;

      visitedFaces.add(curFaceId);
      const seg: LoopCutSegment = {
        faceId: curFaceId,
        u0: parsed.u0,
        u1: parsed.u1,
        w1: parsed.w1,
        w0: parsed.w0,
        edgeAKey: curEdgeKey,
        edgeBKey: parsed.oppKey,
      };
      if (prepend) ring.unshift(seg);
      else ring.push(seg);

      const oppRef = edgeMap.get(parsed.oppKey);
      if (!oppRef) break;
      const nextFaceRef = oppRef.faces.find((fr) => {
        if (fr.faceId === curFaceId || visitedFaces.has(fr.faceId)) return false;
        const nf = mesh.faces.get(fr.faceId);
        return Boolean(nf && !isPolyFaceHidden(mesh, nf));
      });
      curFaceId = nextFaceRef ? nextFaceRef.faceId : null;
      curEdgeKey = parsed.oppKey;
    }
  };

  const firstVisible = startRef.faces.find((fr) => {
    const f = mesh.faces.get(fr.faceId);
    return Boolean(f && f.vertIds.length === 4 && !isPolyFaceHidden(mesh, f));
  });
  if (!firstVisible) return [];

  walkDirection(firstVisible.faceId, startEdgeKey, false);
  const secondVisible = startRef.faces.find((fr) => {
    if (fr.faceId === firstVisible.faceId || visitedFaces.has(fr.faceId)) return false;
    const f = mesh.faces.get(fr.faceId);
    return Boolean(f && f.vertIds.length === 4 && !isPolyFaceHidden(mesh, f));
  });
  if (secondVisible) {
    // Flip u0<->w0 so segments in the reverse walk align cleanly
    const revStartFaceId = secondVisible.faceId;
    let curFaceId: number | null = revStartFaceId;
    let curEdgeKey = startEdgeKey;
    while (curFaceId !== null) {
      if (visitedFaces.has(curFaceId)) break;
      const face = mesh.faces.get(curFaceId);
      if (!face || face.vertIds.length !== 4 || isPolyFaceHidden(mesh, face)) break;
      const parsed = getQuadOpp(face, curEdgeKey);
      if (!parsed) break;
      visitedFaces.add(curFaceId);
      ring.unshift({
        faceId: curFaceId,
        u0: parsed.w0,
        u1: parsed.w1,
        w1: parsed.u1,
        w0: parsed.u0,
        edgeAKey: parsed.oppKey,
        edgeBKey: curEdgeKey,
      });
      const oppRef = edgeMap.get(parsed.oppKey);
      if (!oppRef) break;
      const nextFaceRef = oppRef.faces.find((fr) => {
        if (fr.faceId === curFaceId || visitedFaces.has(fr.faceId)) return false;
        const nf = mesh.faces.get(fr.faceId);
        return Boolean(nf && !isPolyFaceHidden(mesh, nf));
      });
      curFaceId = nextFaceRef ? nextFaceRef.faceId : null;
      curEdgeKey = parsed.oppKey;
    }
  }

  return ring;
}

export function computeLoopCutPreviewLines(
  mesh: PolyMeshData,
  ring: LoopCutSegment[],
  cuts: number,
  slideRatio = 0.5
): THREE.Vector3[] {
  const pts: THREE.Vector3[] = [];
  if (ring.length === 0 || cuts < 1) return pts;

  const slideOffset = (THREE.MathUtils.clamp(slideRatio, 0.02, 0.98) - 0.5) * (2 / (cuts + 1));

  for (let c = 1; c <= cuts; c++) {
    const t = THREE.MathUtils.clamp(c / (cuts + 1) + slideOffset, 0.015, 0.985);
    for (const seg of ring) {
      const pu0 = mesh.vertices.get(seg.u0)?.pos;
      const pu1 = mesh.vertices.get(seg.u1)?.pos;
      const pw0 = mesh.vertices.get(seg.w0)?.pos;
      const pw1 = mesh.vertices.get(seg.w1)?.pos;
      if (!pu0 || !pu1 || !pw0 || !pw1) continue;
      const pA = pu0.clone().lerp(pu1, t);
      const pB = pw0.clone().lerp(pw1, t);
      pts.push(pA, pB);
    }
  }
  return pts;
}

export function applyLoopCut(
  mesh: PolyMeshData,
  ring: LoopCutSegment[],
  cuts: number,
  slideRatio = 0.5
): { newEdgeKeys: Set<string>; newVertIds: Set<number> } {
  const newEdgeKeys = new Set<string>();
  const newVertIds = new Set<number>();
  if (ring.length === 0 || cuts < 1) return { newEdgeKeys, newVertIds };

  // Cache vertex splits per directed edge key so shared edges share exact vertex IDs
  const splitCache = new Map<string, number[]>();

  const getSplitVerts = (a: number, b: number): number[] => {
    const forwardKey = `${a}->${b}`;
    const existingFwd = splitCache.get(forwardKey);
    if (existingFwd) return existingFwd;

    const reverseKey = `${b}->${a}`;
    const existingRev = splitCache.get(reverseKey);
    if (existingRev) return [...existingRev].reverse();

    const pa = mesh.vertices.get(a)!.pos;
    const pb = mesh.vertices.get(b)!.pos;
    const created: number[] = [];
    const slideOffset = (THREE.MathUtils.clamp(slideRatio, 0.02, 0.98) - 0.5) * (2 / (cuts + 1));
    for (let c = 1; c <= cuts; c++) {
      const t = THREE.MathUtils.clamp(c / (cuts + 1) + slideOffset, 0.015, 0.985);
      const vid = addVertex(mesh, pa.clone().lerp(pb, t));
      created.push(vid);
      newVertIds.add(vid);
    }
    splitCache.set(forwardKey, created);
    return created;
  };

  for (const seg of ring) {
    const origFace = mesh.faces.get(seg.faceId);
    if (!origFace) continue;
    const matIdx = origFace.materialIndex;

    const cutsA = getSplitVerts(seg.u0, seg.u1);
    const cutsB = getSplitVerts(seg.w0, seg.w1);

    // Replace origFace with (cuts + 1) strips
    mesh.faces.delete(seg.faceId);

    const colA = [seg.u0, ...cutsA, seg.u1];
    const colB = [seg.w0, ...cutsB, seg.w1];

    for (let i = 0; i < colA.length - 1; i++) {
      const qId = addFace(mesh, [colA[i], colA[i + 1], colB[i + 1], colB[i]], undefined, matIdx);
      if (qId !== null) {
        const qf = mesh.faces.get(qId)!;
        const qn = getFaceNormal(mesh, qf);
        qf.uvs = qf.vertIds.map((vid) => computeBoxUV(mesh.vertices.get(vid)!.pos, qn));
      }
      if (i > 0) {
        newEdgeKeys.add(edgeKey(colA[i], colB[i]));
      }
    }
  }

  // Also insert split vertices into any non-ring faces that happen to border edgeA or edgeB (unlikely for quads, but keeps mesh watertight!)
  for (const face of Array.from(mesh.faces.values())) {
    const nextVerts: number[] = [];
    const nextUvs: THREE.Vector2[] = [];
    let modified = false;
    const n = face.vertIds.length;
    for (let i = 0; i < n; i++) {
      const a = face.vertIds[i];
      const b = face.vertIds[(i + 1) % n];
      const uvA = face.uvs[i] ?? new THREE.Vector2(0, 0);
      const uvB = face.uvs[(i + 1) % n] ?? new THREE.Vector2(0, 0);
      nextVerts.push(a);
      nextUvs.push(uvA.clone());

      const fwd = splitCache.get(`${a}->${b}`);
      const rev = splitCache.get(`${b}->${a}`);
      const ins = fwd ? fwd : rev ? [...rev].reverse() : null;
      if (ins) {
        modified = true;
        for (let k = 0; k < ins.length; k++) {
          const frac = (k + 1) / (ins.length + 1);
          nextVerts.push(ins[k]);
          nextUvs.push(uvA.clone().lerp(uvB, frac));
        }
      }
    }
    if (modified) {
      face.vertIds = nextVerts;
      face.uvs = nextUvs;
    }
  }

  return { newEdgeKeys, newVertIds };
}

/* -------------------------------------------------------------------------- */
/* Knife Cut Tool (K)                                                         */
/* -------------------------------------------------------------------------- */

function splitEdgeGlobally(
  mesh: PolyMeshData,
  u: number,
  v: number,
  t: number
): number {
  const pu = mesh.vertices.get(u)!.pos;
  const pv = mesh.vertices.get(v)!.pos;
  if (t <= 0.005) return u;
  if (t >= 0.995) return v;

  const newPos = pu.clone().lerp(pv, t);
  const newVid = addVertex(mesh, newPos);

  for (const face of mesh.faces.values()) {
    const n = face.vertIds.length;
    for (let i = 0; i < n; i++) {
      const a = face.vertIds[i];
      const b = face.vertIds[(i + 1) % n];
      if ((a === u && b === v) || (a === v && b === u)) {
        const frac = a === u ? t : 1 - t;
        const uvA = face.uvs[i] ?? new THREE.Vector2(0, 0);
        const uvB = face.uvs[(i + 1) % n] ?? new THREE.Vector2(0, 0);
        face.vertIds.splice(i + 1, 0, newVid);
        face.uvs.splice(i + 1, 0, uvA.clone().lerp(uvB, frac));
        break;
      }
    }
  }
  return newVid;
}

function splitFaceAlongChord(
  mesh: PolyMeshData,
  faceId: number,
  vA: number,
  vB: number
): boolean {
  const face = mesh.faces.get(faceId);
  if (!face || vA === vB) return false;
  const idxA = face.vertIds.indexOf(vA);
  const idxB = face.vertIds.indexOf(vB);
  if (idxA === -1 || idxB === -1) return false;

  const n = face.vertIds.length;
  if ((idxA + 1) % n === idxB || (idxB + 1) % n === idxA) {
    // Already adjacent along an existing edge
    return false;
  }

  const loop1Verts: number[] = [];
  const loop1Uvs: THREE.Vector2[] = [];
  for (let i = idxA; ; i = (i + 1) % n) {
    loop1Verts.push(face.vertIds[i]);
    loop1Uvs.push((face.uvs[i] ?? new THREE.Vector2()).clone());
    if (i === idxB) break;
  }

  const loop2Verts: number[] = [];
  const loop2Uvs: THREE.Vector2[] = [];
  for (let i = idxB; ; i = (i + 1) % n) {
    loop2Verts.push(face.vertIds[i]);
    loop2Uvs.push((face.uvs[i] ?? new THREE.Vector2()).clone());
    if (i === idxA) break;
  }

  if (loop1Verts.length < 3 || loop2Verts.length < 3) return false;
  const matIdx = face.materialIndex;
  mesh.faces.delete(faceId);
  addFace(mesh, loop1Verts, loop1Uvs, matIdx);
  addFace(mesh, loop2Verts, loop2Uvs, matIdx);
  return true;
}

export function applyKnifeCut(
  mesh: PolyMeshData,
  points: KnifeCutPoint[],
  cameraLocalPos: THREE.Vector3
): { newEdgeKeys: Set<string>; cutCount: number } {
  const newEdgeKeys = new Set<string>();
  let cutCount = 0;
  if (points.length < 2) return { newEdgeKeys, cutCount };

  const resolveEndpoint = (pt: KnifeCutPoint): number | null => {
    if (pt.snapKind === 'vertex' && pt.vertId !== undefined && mesh.vertices.has(pt.vertId)) {
      return pt.vertId;
    }
    if (pt.snapKind === 'edge' && pt.edgeKey) {
      const [a, b] = parseEdgeKey(pt.edgeKey);
      if (mesh.vertices.has(a) && mesh.vertices.has(b)) {
        // Check if a vertex already exists very close to pt.localPos
        for (const [vid, v] of mesh.vertices) {
          if (v.pos.distanceToSquared(pt.localPos) < 1e-6) return vid;
        }
        return splitEdgeGlobally(mesh, a, b, pt.edgeT ?? 0.5);
      }
    }
    // Check proximity to any existing vertex
    let bestId: number | null = null;
    let bestD2 = 1e-5;
    for (const [vid, v] of mesh.vertices) {
      const d2 = v.pos.distanceToSquared(pt.localPos);
      if (d2 < bestD2) {
        bestD2 = d2;
        bestId = vid;
      }
    }
    return bestId;
  };

  for (let s = 0; s < points.length - 1; s++) {
    const pStart = points[s];
    const pEnd = points[s + 1];
    const pA = pStart.localPos;
    const pB = pEnd.localPos;
    const segVec = new THREE.Vector3().subVectors(pB, pA);
    const segLenSq = segVec.lengthSq();
    if (segLenSq < 1e-8) continue;

    // Cutting plane defined by cameraLocalPos, pA, pB
    const v1 = new THREE.Vector3().subVectors(pA, cameraLocalPos);
    const v2 = new THREE.Vector3().subVectors(pB, cameraLocalPos);
    const planeNormal = new THREE.Vector3().crossVectors(v1, v2);
    if (planeNormal.lengthSq() < 1e-10) continue;
    planeNormal.normalize();
    const cutPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(planeNormal, pA);

    const endVertA = resolveEndpoint(pStart);
    const endVertB = resolveEndpoint(pEnd);

    // Direct single-face chord split if both endpoints lie on same face
    if (endVertA !== null && endVertB !== null) {
      let sharedFaceId: number | null = null;
      for (const face of mesh.faces.values()) {
        if (face.vertIds.includes(endVertA) && face.vertIds.includes(endVertB)) {
          sharedFaceId = face.id;
          break;
        }
      }
      if (sharedFaceId !== null) {
        if (splitFaceAlongChord(mesh, sharedFaceId, endVertA, endVertB)) {
          newEdgeKeys.add(edgeKey(endVertA, endVertB));
          cutCount++;
          continue;
        }
      }
    }

    // Multi-face cut: slice all front-facing faces whose edges intersect the segment's bounding cylinder
    const segDir = segVec.clone().normalize();
    const minCoord = -0.05;
    const maxCoord = Math.sqrt(segLenSq) + 0.05;
    const maxLateralDist = Math.max(0.25, Math.sqrt(segLenSq) * 0.45);

    const candidateFaceIds: number[] = [];
    for (const face of mesh.faces.values()) {
      const fn = getFaceNormal(mesh, face);
      const fc = getFaceCenter(mesh, face);
      const toCam = new THREE.Vector3().subVectors(cameraLocalPos, fc);
      if (fn.dot(toCam) <= 0) continue; // Only cut front-facing faces

      let minD = Infinity;
      let maxD = -Infinity;
      let hitsNearby = false;
      for (const vid of face.vertIds) {
        const vp = mesh.vertices.get(vid)!.pos;
        const d = cutPlane.distanceToPoint(vp);
        if (d < minD) minD = d;
        if (d > maxD) maxD = d;
        const along = new THREE.Vector3().subVectors(vp, pA).dot(segDir);
        const perp = new THREE.Vector3()
          .subVectors(vp, pA)
          .addScaledVector(segDir, -along)
          .length();
        if (along >= minCoord - 1.5 && along <= maxCoord + 1.5 && perp <= maxLateralDist + 1.5) {
          hitsNearby = true;
        }
      }
      if (hitsNearby && minD <= 1e-4 && maxD >= -1e-4) {
        candidateFaceIds.push(face.id);
      }
    }

    for (const fid of candidateFaceIds) {
      const face = mesh.faces.get(fid);
      if (!face) continue;

      const hitVerts: Array<{ vid: number; along: number }> = [];
      const n = face.vertIds.length;

      // Check existing vertices lying on the plane
      for (let i = 0; i < n; i++) {
        const vid = face.vertIds[i];
        const vp = mesh.vertices.get(vid)!.pos;
        const dist = cutPlane.distanceToPoint(vp);
        if (Math.abs(dist) < 1e-4) {
          const along = new THREE.Vector3().subVectors(vp, pA).dot(segDir);
          if (along >= minCoord && along <= maxCoord) {
            hitVerts.push({ vid, along });
          }
        }
      }

      // Check edges crossing the plane
      const edgesToSplit: Array<{ u: number; v: number; t: number; along: number }> = [];
      for (let i = 0; i < n; i++) {
        const u = face.vertIds[i];
        const v = face.vertIds[(i + 1) % n];
        const pu = mesh.vertices.get(u)!.pos;
        const pv = mesh.vertices.get(v)!.pos;
        const du = cutPlane.distanceToPoint(pu);
        const dv = cutPlane.distanceToPoint(pv);
        if ((du > 1e-4 && dv < -1e-4) || (du < -1e-4 && dv > 1e-4)) {
          const t = du / (du - dv);
          const inter = pu.clone().lerp(pv, t);
          const along = new THREE.Vector3().subVectors(inter, pA).dot(segDir);
          if (along >= minCoord && along <= maxCoord) {
            edgesToSplit.push({ u, v, t, along });
          }
        }
      }

      for (const es of edgesToSplit) {
        const nv = splitEdgeGlobally(mesh, es.u, es.v, es.t);
        hitVerts.push({ vid: nv, along: es.along });
      }

      // Deduplicate and sort by along
      const uniq = new Map<number, number>();
      for (const h of hitVerts) {
        if (!uniq.has(h.vid)) uniq.set(h.vid, h.along);
      }
      const sorted = Array.from(uniq.entries()).sort((a, b) => a[1] - b[1]);
      if (sorted.length >= 2) {
        const v1Id = sorted[0][0];
        const v2Id = sorted[sorted.length - 1][0];
        if (splitFaceAlongChord(mesh, fid, v1Id, v2Id)) {
          newEdgeKeys.add(edgeKey(v1Id, v2Id));
          cutCount++;
        }
      }
    }
  }

  return { newEdgeKeys, cutCount };
}

/* -------------------------------------------------------------------------- */
/* Bevel (Ctrl+B)                                                             */
/* -------------------------------------------------------------------------- */

export function bevelEdges(
  mesh: PolyMeshData,
  targetEdgeKeys: Set<string>,
  width: number,
  segments = 1
): { newFaceIds: Set<number> } {
  const newFaceIds = new Set<number>();
  const w = Math.max(0.005, width);
  const segCount = Math.max(1, Math.min(6, Math.round(segments)));
  if (targetEdgeKeys.size === 0) return { newFaceIds };

  const edgeMap = buildEdgeMap(mesh);
  const beveledKeys = new Set<string>();
  for (const k of targetEdgeKeys) {
    const ref = edgeMap.get(k);
    if (ref && ref.faces.length === 2) {
      beveledKeys.add(k);
    }
  }
  if (beveledKeys.size === 0) return { newFaceIds };

  // Build vertex -> ordered incident faces / beveled edges
  // For each (faceId, vertId) touched by at least one beveled edge, compute a replacement vertex position
  const touchedVerts = new Set<number>();
  for (const k of beveledKeys) {
    const [a, b] = parseEdgeKey(k);
    touchedVerts.add(a);
    touchedVerts.add(b);
  }

  // Clamp width against shortest edge touched so we don't invert faces
  let maxSafeWidth = w;
  for (const face of mesh.faces.values()) {
    const n = face.vertIds.length;
    for (let i = 0; i < n; i++) {
      const a = face.vertIds[i];
      const b = face.vertIds[(i + 1) % n];
      if (touchedVerts.has(a) || touchedVerts.has(b)) {
        const len = mesh.vertices.get(a)!.pos.distanceTo(mesh.vertices.get(b)!.pos);
        maxSafeWidth = Math.min(maxSafeWidth, len * 0.42);
      }
    }
  }
  const effW = Math.max(0.002, maxSafeWidth);

  // Map (faceId, vertId) -> new corner vertex IDs (1 vertex if 2 edges of face beveled or 1 edge beveled? Actually each beveled edge shifts the edge inward on that face by effW!)
  // Wait: if 1 edge (a,b) of face F is beveled, then at vertex a, the face corner splits into 1 shifted vertex along the NON-beveled edge of F!
  // Let's handle the general manifold case cleanly:
  // Around each touched vertex V, look at every incident face F. In face F, V has prevEdge (prevV, V) and nextEdge (V, nextV).
  // - If BOTH prevEdge and nextEdge are beveled: F's corner at V becomes a single vertex offset into F along both edge directions by effW.
  // - If ONLY prevEdge is beveled: F's corner at V becomes a single vertex moved along nextEdge by effW.
  // - If ONLY nextEdge is beveled: F's corner at V becomes a single vertex moved along prevEdge by effW.
  // - If NEITHER is beveled: F keeps V (unless V has 2+ beveled edges elsewhere, in which case V splits along the two adjacent beveled edges!).
  // To handle ALL cases uniformly (including 1 edge on a cube where the end-cap faces have NEITHER edge beveled!):
  // Each half-edge corner (faceId, vertId) maps to a vertex! Wait: on an end-cap face where V has 1 beveled edge meeting it (not part of the end-cap), the end-cap keeps V or splits V into two vertices at the two adjacent beveled edges!
  // Let's check: on a cube, beveling 1 vertical edge (top-front-right to bottom-front-right):
  // Top face has NEITHER edge beveled — its vertex V is replaced by TWO vertices (one moved along front-top edge, one moved along right-top edge)!
  // Let's implement this exact per-face-corner loop walk around V!

  const cornerVertMap = new Map<string, number>(); // `${faceId}:${vertId}` -> vertId (or `${faceId}:${vertId}:in` / `:out`)

  // Walk faces around each touched vertex V
  interface FaceCornerRecord {
    faceId: number;
    prevV: number;
    nextV: number;
    prevBeveled: boolean;
    nextBeveled: boolean;
    outVertId?: number;
    inVertId?: number;
  }

  const vertCornerRecords = new Map<number, FaceCornerRecord[]>();

  for (const vid of touchedVerts) {
    const records: FaceCornerRecord[] = [];
    for (const face of mesh.faces.values()) {
      const idx = face.vertIds.indexOf(vid);
      if (idx === -1) continue;
      const n = face.vertIds.length;
      const prevV = face.vertIds[(idx - 1 + n) % n];
      const nextV = face.vertIds[(idx + 1) % n];
      records.push({
        faceId: face.id,
        prevV,
        nextV,
        prevBeveled: beveledKeys.has(edgeKey(prevV, vid)),
        nextBeveled: beveledKeys.has(edgeKey(vid, nextV)),
      });
    }
    vertCornerRecords.set(vid, records);
  }

  // For each touched vertex V, group non-beveled consecutive faces into sectors bounded by beveled edges!
  // Each sector gets ONE vertex if it spans beveled->non-beveled, OR wait:
  // If V is touched by B beveled edges:
  // Case B == 1: Impossible for closed cube if only 1 edge ends at V? No! Beveling 1 edge of a cube means at top vertex V, B = 1 beveled edge!
  // Wait: if B == 1 at V, the 1 beveled edge opens up into a triangle on the cap! Look at a cube when you bevel 1 vertical edge:
  // Top face gets an extra vertex (chamfered corner), front face and right face shrink, and a 4-sided bevel quad goes down the middle!
  // Let's trace the 3 faces around V when B == 1 (front-right vertical edge):
  // - Front face: nextEdge (down vertical) is beveled, prevEdge (top-front) is NOT -> corner moves along prevEdge (top-front) by effW!
  // - Right face: prevEdge (down vertical) is beveled, nextEdge (top-right) is NOT -> corner moves along nextEdge (top-right) by effW!
  // - Top face: NEITHER edge is beveled! Its corner at V is replaced by [movedAlongTopRight, movedAlongTopFront]! (So Top face becomes a pentagon!)
  // Let's verify: Front gets `cFront`, Right gets `cRight`, Top gets `[cRight, cFront]`, and the bevel quad connects `[cFront, cRight, bottomRight, bottomFront]`!
  // Let's check winding of Top face: Top face originally had `topRight -> V -> topFront`. Replacing `V` with `[cRight, cFront]` gives `topRight -> cRight -> cFront -> topFront`!
  // And the new Bevel Quad between Front and Right has `[cFront, cRight, ...]`!
  // Everything fits together like clockwork!

  const edgeSideCorners = new Map<string, { aLeft: number; aRight: number; bLeft: number; bRight: number }>();

  // Helper to get/create sector vertex for (vertId, faceId)
  const faceReplacements = new Map<string, number[]>(); // `${faceId}:${vertId}` -> replacement vertIds

  for (const [vid, records] of vertCornerRecords) {
    const vPos = mesh.vertices.get(vid)!.pos;
    // Order records cyclically around vid using shared edges: rec1.nextV === rec2.prevV
    const ordered: FaceCornerRecord[] = [];
    if (records.length > 0) {
      const remaining = [...records];
      ordered.push(remaining.shift()!);
      let guard = remaining.length * 2 + 2;
      while (remaining.length > 0 && guard-- > 0) {
        const last = ordered[ordered.length - 1];
        const nextIdx = remaining.findIndex((r) => r.prevV === last.nextV);
        if (nextIdx !== -1) {
          ordered.push(remaining.splice(nextIdx, 1)[0]);
        } else {
          const prevIdx = remaining.findIndex((r) => r.nextV === ordered[0].prevV);
          if (prevIdx !== -1) {
            ordered.unshift(remaining.splice(prevIdx, 1)[0]);
          } else {
            ordered.push(remaining.shift()!);
          }
        }
      }
    }

    // Walk ordered fan around V; create a corner vertex at each sector between beveled edges
    // A transition across a beveled edge between ordered[i] (nextV) and ordered[i+1] (prevV) separates sectors.
    const sectors: FaceCornerRecord[][] = [];
    let curSector: FaceCornerRecord[] = [];
    for (const rec of ordered) {
      curSector.push(rec);
      if (rec.nextBeveled) {
        sectors.push(curSector);
        curSector = [];
      }
    }
    if (curSector.length > 0) {
      if (sectors.length > 0 && !ordered[ordered.length - 1].nextBeveled) {
        sectors[0] = [...curSector, ...sectors[0]];
      } else {
        sectors.push(curSector);
      }
    }

    // Create one vertex per sector if the sector has a beveled edge on at least one side
    const sectorVerts: number[] = sectors.map((sec) => {
      const firstRec = sec[0];
      const lastRec = sec[sec.length - 1];
      const hasPrevBev = firstRec.prevBeveled;
      const hasNextBev = lastRec.nextBeveled;

      if (!hasPrevBev && !hasNextBev) {
        return vid;
      }

      const offset = new THREE.Vector3();
      if (sec.length === 1 && hasPrevBev && hasNextBev) {
        // Corner inside a single face where BOTH adjacent edges are beveled
        const dir1 = mesh.vertices.get(firstRec.prevV)!.pos.clone().sub(vPos).normalize();
        const dir2 = mesh.vertices.get(firstRec.nextV)!.pos.clone().sub(vPos).normalize();
        offset.addScaledVector(dir1, effW).addScaledVector(dir2, effW);
      } else {
        // Sector lies between non-beveled internal edges; move along the non-beveled boundary edges or bisector
        const dirs: THREE.Vector3[] = [];
        for (const r of sec) {
          if (!r.prevBeveled) {
            dirs.push(mesh.vertices.get(r.prevV)!.pos.clone().sub(vPos).normalize());
          }
          if (!r.nextBeveled) {
            dirs.push(mesh.vertices.get(r.nextV)!.pos.clone().sub(vPos).normalize());
          }
        }
        if (dirs.length > 0) {
          const avg = new THREE.Vector3();
          dirs.forEach((d) => avg.add(d));
          if (avg.lengthSq() > 1e-8) {
            avg.normalize();
            offset.addScaledVector(avg, effW);
          }
        } else {
          // Fallback: move toward face center
          const f = mesh.faces.get(firstRec.faceId)!;
          offset.copy(getFaceCenter(mesh, f)).sub(vPos).normalize().multiplyScalar(effW);
        }
      }

      return addVertex(mesh, vPos.clone().add(offset));
    });

    // Assign sector verts to each face in sector, and map beveled edge corners
    if (sectors.length === 1 && ordered.length > 1) {
      // Single beveled edge ending at V: sectorVerts has 1 vertex? Wait: if B == 1, sectors.length === 1!
      // Let's handle B == 1 explicitly: split along the 2 non-beveled edges adjacent to the 1 beveled edge!
      const bevRecIdx = ordered.findIndex((r) => r.nextBeveled);
      if (bevRecIdx !== -1) {
        const bevRecNext = ordered[bevRecIdx]; // nextEdge is beveled
        const bevRecPrev = ordered[(bevRecIdx + 1) % ordered.length]; // prevEdge is beveled
        const dirA = mesh.vertices.get(bevRecNext.prevV)!.pos.clone().sub(vPos).normalize();
        const dirB = mesh.vertices.get(bevRecPrev.nextV)!.pos.clone().sub(vPos).normalize();
        const vA = addVertex(mesh, vPos.clone().addScaledVector(dirA, effW));
        const vB = addVertex(mesh, vPos.clone().addScaledVector(dirB, effW));
        faceReplacements.set(`${bevRecNext.faceId}:${vid}`, [vA]);
        faceReplacements.set(`${bevRecPrev.faceId}:${vid}`, [vB]);
        for (const r of ordered) {
          if (r.faceId !== bevRecNext.faceId && r.faceId !== bevRecPrev.faceId) {
            faceReplacements.set(`${r.faceId}:${vid}`, [vB, vA]);
          }
        }
        const ek = edgeKey(vid, bevRecNext.nextV);
        const [ea, eb] = parseEdgeKey(ek);
        const rec = edgeSideCorners.get(ek) ?? { aLeft: 0, aRight: 0, bLeft: 0, bRight: 0 };
        if (vid === ea) {
          rec.aLeft = vA;
          rec.aRight = vB;
        } else {
          rec.bLeft = vB;
          rec.bRight = vA;
        }
        edgeSideCorners.set(ek, rec);
        cornerVertMap.set(`${vid}:cap`, 0);
        continue;
      }
    }

    // Multiple sectors (>= 2 beveled edges meeting at V)
    const capLoopVerts: number[] = [];
    sectors.forEach((sec, sIdx) => {
      const sv = sectorVerts[sIdx];
      capLoopVerts.push(sv);
      for (const r of sec) {
        faceReplacements.set(`${r.faceId}:${vid}`, [sv]);
      }
    });

    // Record corners on each beveled edge leaving V
    sectors.forEach((sec, sIdx) => {
      const lastRec = sec[sec.length - 1];
      if (!lastRec.nextBeveled) return;
      const sv1 = sectorVerts[sIdx];
      const sv2 = sectorVerts[(sIdx + 1) % sectors.length];
      const ek = edgeKey(vid, lastRec.nextV);
      const [ea] = parseEdgeKey(ek);
      const rec = edgeSideCorners.get(ek) ?? { aLeft: 0, aRight: 0, bLeft: 0, bRight: 0 };
      if (vid === ea) {
        rec.aLeft = sv1;
        rec.aRight = sv2;
      } else {
        rec.bLeft = sv2;
        rec.bRight = sv1;
      }
      edgeSideCorners.set(ek, rec);
    });

    // Create corner cap face if >= 3 sectors met at V
    if (capLoopVerts.length >= 3) {
      // Orient corner cap outward (away from mesh interior / matching average vertex normal)
      const avgN = new THREE.Vector3();
      for (const r of ordered) {
        const f = mesh.faces.get(r.faceId);
        if (f) avgN.add(getFaceNormal(mesh, f));
      }
      const capId = addFace(mesh, capLoopVerts, undefined, 0);
      if (capId !== null) {
        const capFace = mesh.faces.get(capId)!;
        const cn = getFaceNormal(mesh, capFace);
        if (cn.dot(avgN) < 0) {
          capFace.vertIds.reverse();
        }
        const finalN = getFaceNormal(mesh, capFace);
        capFace.uvs = capFace.vertIds.map((id) => computeBoxUV(mesh.vertices.get(id)!.pos, finalN));
        newFaceIds.add(capId);
      }
    }
  }

  // Update existing faces using faceReplacements
  for (const face of mesh.faces.values()) {
    const updatedVerts: number[] = [];
    for (const vid of face.vertIds) {
      const rep = faceReplacements.get(`${face.id}:${vid}`);
      if (rep) {
        updatedVerts.push(...rep);
      } else {
        updatedVerts.push(vid);
      }
    }
    face.vertIds = updatedVerts;
    const fn = getFaceNormal(mesh, face);
    face.uvs = face.vertIds.map((id) => computeBoxUV(mesh.vertices.get(id)!.pos, fn));
  }

  // Create bevel strips along every beveled edge
  for (const [ek, corners] of edgeSideCorners) {
    if (!corners.aLeft || !corners.aRight || !corners.bLeft || !corners.bRight) continue;
    const ref = edgeMap.get(ek);
    const matIdx = ref?.faces[0] ? (mesh.faces.get(ref.faces[0].faceId)?.materialIndex ?? 0) : 0;

    // Interpolate segments across the bevel strip with slight outward rounding if segCount > 1
    const [ea, eb] = parseEdgeKey(ek);
    const pA = mesh.vertices.get(ea)?.pos;
    const pB = mesh.vertices.get(eb)?.pos;
    const pAL = mesh.vertices.get(corners.aLeft)!.pos;
    const pAR = mesh.vertices.get(corners.aRight)!.pos;
    const pBL = mesh.vertices.get(corners.bLeft)!.pos;
    const pBR = mesh.vertices.get(corners.bRight)!.pos;

    const stripA: number[] = [corners.aLeft];
    const stripB: number[] = [corners.bLeft];
    for (let s = 1; s < segCount; s++) {
      const t = s / segCount;
      // Quadratic Bezier curve through original edge vertex for smooth rounded profile
      const oneMinus = 1 - t;
      const midA = pAL
        .clone()
        .multiplyScalar(oneMinus * oneMinus)
        .addScaledVector(pA ?? pAL, 2 * oneMinus * t)
        .addScaledVector(pAR, t * t);
      const midB = pBL
        .clone()
        .multiplyScalar(oneMinus * oneMinus)
        .addScaledVector(pB ?? pBL, 2 * oneMinus * t)
        .addScaledVector(pBR, t * t);
      stripA.push(addVertex(mesh, midA));
      stripB.push(addVertex(mesh, midB));
    }
    stripA.push(corners.aRight);
    stripB.push(corners.bRight);

    // Determine outward normal from adjacent faces of original edge
    const expectedNormal = new THREE.Vector3();
    if (ref) {
      for (const fr of ref.faces) {
        const f = mesh.faces.get(fr.faceId);
        if (f) expectedNormal.add(getFaceNormal(mesh, f));
      }
    }

    for (let s = 0; s < stripA.length - 1; s++) {
      const qId = addFace(mesh, [stripA[s], stripA[s + 1], stripB[s + 1], stripB[s]], undefined, matIdx);
      if (qId !== null) {
        const qf = mesh.faces.get(qId)!;
        const qn = getFaceNormal(mesh, qf);
        if (expectedNormal.lengthSq() > 1e-8 && qn.dot(expectedNormal) < 0) {
          qf.vertIds.reverse();
        }
        const fn = getFaceNormal(mesh, qf);
        qf.uvs = qf.vertIds.map((id) => computeBoxUV(mesh.vertices.get(id)!.pos, fn));
        newFaceIds.add(qId);
      }
    }
  }

  pruneUnusedVertices(mesh);
  return { newFaceIds };
}

/* -------------------------------------------------------------------------- */
/* Subdivide                                                                  */
/* -------------------------------------------------------------------------- */

export function subdivideSelection(
  mesh: PolyMeshData,
  mode: EditSelectionMode,
  selVerts: Set<number>,
  selEdges: Set<string>,
  selFaces: Set<number>,
  cuts = 1,
  smooth = 0
): { newFaceIds: Set<number>; newEdgeKeys: Set<string>; newVertIds: Set<number> } {
  const iterCount = Math.max(1, Math.min(4, Math.round(cuts)));
  let curVerts = new Set(selVerts);
  let curEdges = new Set(selEdges);
  let curFaces = new Set(selFaces);
  let lastRes: { newFaceIds: Set<number>; newEdgeKeys: Set<string>; newVertIds: Set<number> } = {
    newFaceIds: new Set(),
    newEdgeKeys: new Set(),
    newVertIds: new Set(),
  };
  for (let iter = 0; iter < iterCount; iter++) {
    lastRes = subdivideSelectionOnce(mesh, mode, curVerts, curEdges, curFaces, smooth);
    if (lastRes.newFaceIds.size > 0) curFaces = lastRes.newFaceIds;
    if (lastRes.newEdgeKeys.size > 0) curEdges = lastRes.newEdgeKeys;
    if (lastRes.newVertIds.size > 0) curVerts = lastRes.newVertIds;
  }
  return lastRes;
}

function subdivideSelectionOnce(
  mesh: PolyMeshData,
  mode: EditSelectionMode,
  selVerts: Set<number>,
  selEdges: Set<string>,
  selFaces: Set<number>,
  smooth = 0
): { newFaceIds: Set<number>; newEdgeKeys: Set<string>; newVertIds: Set<number> } {
  const newFaceIds = new Set<number>();
  const newEdgeKeys = new Set<string>();
  const newVertIds = new Set<number>();

  let targetFaces = new Set<number>();
  if (mode === 'face') {
    targetFaces = new Set(selFaces);
  } else if (mode === 'edge') {
    for (const f of mesh.faces.values()) {
      let all = true;
      for (let i = 0; i < f.vertIds.length; i++) {
        if (!selEdges.has(edgeKey(f.vertIds[i], f.vertIds[(i + 1) % f.vertIds.length]))) {
          all = false;
          break;
        }
      }
      if (all) targetFaces.add(f.id);
    }
  } else {
    for (const f of mesh.faces.values()) {
      if (f.vertIds.every((v) => selVerts.has(v))) targetFaces.add(f.id);
    }
  }

  // Gather edges to split
  const edgesToSplit = new Set<string>();
  if (targetFaces.size > 0) {
    for (const fid of targetFaces) {
      const f = mesh.faces.get(fid);
      if (!f) continue;
      for (let i = 0; i < f.vertIds.length; i++) {
        edgesToSplit.add(edgeKey(f.vertIds[i], f.vertIds[(i + 1) % f.vertIds.length]));
      }
    }
  } else if (mode === 'edge') {
    for (const k of selEdges) edgesToSplit.add(k);
  } else {
    // Subdivide all faces if nothing selected
    for (const f of mesh.faces.values()) {
      targetFaces.add(f.id);
      for (let i = 0; i < f.vertIds.length; i++) {
        edgesToSplit.add(edgeKey(f.vertIds[i], f.vertIds[(i + 1) % f.vertIds.length]));
      }
    }
  }

  const edgeMidpoints = new Map<string, number>();
  for (const ek of edgesToSplit) {
    const [a, b] = parseEdgeKey(ek);
    const pa = mesh.vertices.get(a)?.pos;
    const pb = mesh.vertices.get(b)?.pos;
    if (!pa || !pb) continue;
    const midId = addVertex(mesh, pa.clone().add(pb).multiplyScalar(0.5));
    edgeMidpoints.set(ek, midId);
    newVertIds.add(midId);
    newEdgeKeys.add(edgeKey(a, midId));
    newEdgeKeys.add(edgeKey(midId, b));
  }

  // Subdivide target faces
  for (const fid of Array.from(targetFaces)) {
    const f = mesh.faces.get(fid);
    if (!f) continue;
    const n = f.vertIds.length;
    const matIdx = f.materialIndex;

    if (n === 3) {
      const [v0, v1, v2] = f.vertIds;
      const m01 = edgeMidpoints.get(edgeKey(v0, v1))!;
      const m12 = edgeMidpoints.get(edgeKey(v1, v2))!;
      const m20 = edgeMidpoints.get(edgeKey(v2, v0))!;
      mesh.faces.delete(fid);
      const subTris: Array<[number, number, number]> = [
        [v0, m01, m20],
        [m01, v1, m12],
        [m20, m12, v2],
        [m01, m12, m20],
      ];
      for (const st of subTris) {
        const nf = addFace(mesh, st, undefined, matIdx);
        if (nf !== null) {
          newFaceIds.add(nf);
          const faceObj = mesh.faces.get(nf)!;
          const fn = getFaceNormal(mesh, faceObj);
          faceObj.uvs = faceObj.vertIds.map((id) => computeBoxUV(mesh.vertices.get(id)!.pos, fn));
        }
      }
      newEdgeKeys.add(edgeKey(m01, m12));
      newEdgeKeys.add(edgeKey(m12, m20));
      newEdgeKeys.add(edgeKey(m20, m01));
    } else {
      const center = getFaceCenter(mesh, f);
      const cId = addVertex(mesh, center);
      newVertIds.add(cId);
      const origVerts = [...f.vertIds];
      mesh.faces.delete(fid);

      for (let i = 0; i < n; i++) {
        const vCurr = origVerts[i];
        const vNext = origVerts[(i + 1) % n];
        const vPrev = origVerts[(i - 1 + n) % n];
        const mNext = edgeMidpoints.get(edgeKey(vCurr, vNext))!;
        const mPrev = edgeMidpoints.get(edgeKey(vPrev, vCurr))!;
        const nf = addFace(mesh, [vCurr, mNext, cId, mPrev], undefined, matIdx);
        if (nf !== null) {
          newFaceIds.add(nf);
          const faceObj = mesh.faces.get(nf)!;
          const fn = getFaceNormal(mesh, faceObj);
          faceObj.uvs = faceObj.vertIds.map((id) => computeBoxUV(mesh.vertices.get(id)!.pos, fn));
        }
        newEdgeKeys.add(edgeKey(mNext, cId));
      }
    }
  }

  // Insert edge midpoints into adjacent untouched faces to prevent T-junctions
  for (const face of mesh.faces.values()) {
    if (newFaceIds.has(face.id)) continue;
    const nextVerts: number[] = [];
    const nextUvs: THREE.Vector2[] = [];
    let changed = false;
    const n = face.vertIds.length;
    for (let i = 0; i < n; i++) {
      const a = face.vertIds[i];
      const b = face.vertIds[(i + 1) % n];
      const uvA = face.uvs[i] ?? new THREE.Vector2();
      const uvB = face.uvs[(i + 1) % n] ?? new THREE.Vector2();
      nextVerts.push(a);
      nextUvs.push(uvA.clone());
      const mid = edgeMidpoints.get(edgeKey(a, b));
      if (mid !== undefined) {
        changed = true;
        nextVerts.push(mid);
        nextUvs.push(uvA.clone().lerp(uvB, 0.5));
      }
    }
    if (changed) {
      face.vertIds = nextVerts;
      face.uvs = nextUvs;
    }
  }

  if (smooth > 1e-4 && newVertIds.size > 0) {
    smoothSelectedVertices(mesh, newVertIds, Math.min(1, Math.max(0, smooth)), 1);
  }

  return { newFaceIds, newEdgeKeys, newVertIds };
}

/* -------------------------------------------------------------------------- */
/* Merge Vertices (M)                                                         */
/* -------------------------------------------------------------------------- */

export function mergeVertices(
  mesh: PolyMeshData,
  vertIds: Set<number>,
  mode: EditMergeMode,
  activeVertId: number | null,
  distanceThreshold = 0.01
): { mergedVertId: number | null; removedCount: number } {
  const list = Array.from(vertIds).filter((id) => mesh.vertices.has(id));
  if (list.length < 2) return { mergedVertId: list[0] ?? null, removedCount: 0 };

  if (mode === 'distance') {
    const remap = new Map<number, number>();
    let removedCount = 0;
    const threshSq = distanceThreshold * distanceThreshold;
    for (let i = 0; i < list.length; i++) {
      const vi = list[i];
      if (remap.has(vi)) continue;
      const pi = mesh.vertices.get(vi)!.pos;
      for (let j = i + 1; j < list.length; j++) {
        const vj = list[j];
        if (remap.has(vj)) continue;
        const pj = mesh.vertices.get(vj)!.pos;
        if (pi.distanceToSquared(pj) <= threshSq) {
          remap.set(vj, vi);
          removedCount++;
        }
      }
    }
    if (removedCount === 0) return { mergedVertId: null, removedCount: 0 };
    applyVertexRemap(mesh, remap);
    return { mergedVertId: list[0], removedCount };
  }

  let targetPos: THREE.Vector3;
  let keepId: number;
  if (mode === 'first') {
    keepId = list[0];
    targetPos = mesh.vertices.get(keepId)!.pos.clone();
  } else if (mode === 'last') {
    keepId = activeVertId && vertIds.has(activeVertId) ? activeVertId : list[list.length - 1];
    targetPos = mesh.vertices.get(keepId)!.pos.clone();
  } else {
    keepId = list[0];
    targetPos = new THREE.Vector3();
    for (const id of list) targetPos.add(mesh.vertices.get(id)!.pos);
    targetPos.divideScalar(list.length);
  }

  mesh.vertices.get(keepId)!.pos.copy(targetPos);
  const remap = new Map<number, number>();
  let removedCount = 0;
  for (const id of list) {
    if (id !== keepId) {
      remap.set(id, keepId);
      removedCount++;
    }
  }
  applyVertexRemap(mesh, remap);
  return { mergedVertId: keepId, removedCount };
}

function applyVertexRemap(mesh: PolyMeshData, remap: Map<number, number>): void {
  for (const [fid, face] of Array.from(mesh.faces.entries())) {
    const nextVerts: number[] = [];
    const nextUvs: THREE.Vector2[] = [];
    for (let i = 0; i < face.vertIds.length; i++) {
      const mapped = remap.get(face.vertIds[i]) ?? face.vertIds[i];
      if (nextVerts[nextVerts.length - 1] !== mapped) {
        nextVerts.push(mapped);
        nextUvs.push((face.uvs[i] ?? new THREE.Vector2()).clone());
      }
    }
    if (nextVerts.length > 1 && nextVerts[0] === nextVerts[nextVerts.length - 1]) {
      nextVerts.pop();
      nextUvs.pop();
    }
    const uniqueVerts = new Set(nextVerts);
    if (nextVerts.length < 3 || uniqueVerts.size < 3) {
      mesh.faces.delete(fid);
    } else {
      face.vertIds = nextVerts;
      face.uvs = nextUvs;
    }
  }

  mesh.looseEdges = mesh.looseEdges
    .map(([a, b]): [number, number] => [remap.get(a) ?? a, remap.get(b) ?? b])
    .filter(([a, b]) => a !== b);

  for (const oldId of remap.keys()) {
    mesh.vertices.delete(oldId);
  }
  pruneUnusedVertices(mesh);
}

/* -------------------------------------------------------------------------- */
/* Delete & Dissolve (X / Delete)                                             */
/* -------------------------------------------------------------------------- */

export function deleteOrDissolveSelection(
  mesh: PolyMeshData,
  mode: EditDeleteMode,
  selVerts: Set<number>,
  selEdges: Set<string>,
  selFaces: Set<number>
): void {
  if (mode === 'faces' || mode === 'only_faces') {
    for (const fid of selFaces) {
      mesh.faces.delete(fid);
    }
    if (mode === 'faces') {
      pruneUnusedVertices(mesh);
    }
    return;
  }

  if (mode === 'edges') {
    for (const [fid, face] of Array.from(mesh.faces.entries())) {
      const n = face.vertIds.length;
      let touches = false;
      for (let i = 0; i < n; i++) {
        if (selEdges.has(edgeKey(face.vertIds[i], face.vertIds[(i + 1) % n]))) {
          touches = true;
          break;
        }
      }
      if (touches) mesh.faces.delete(fid);
    }
    mesh.looseEdges = mesh.looseEdges.filter(([a, b]) => !selEdges.has(edgeKey(a, b)));
    pruneUnusedVertices(mesh);
    return;
  }

  if (mode === 'vertices') {
    for (const [fid, face] of Array.from(mesh.faces.entries())) {
      if (face.vertIds.some((v) => selVerts.has(v))) {
        mesh.faces.delete(fid);
      }
    }
    mesh.looseEdges = mesh.looseEdges.filter(([a, b]) => !selVerts.has(a) && !selVerts.has(b));
    for (const v of selVerts) mesh.vertices.delete(v);
    pruneUnusedVertices(mesh);
    return;
  }

  if (mode === 'dissolve_edges') {
    for (const ek of selEdges) {
      const edgeMap = buildEdgeMap(mesh);
      const ref = edgeMap.get(ek);
      if (!ref || ref.faces.length !== 2) continue;
      const f1 = mesh.faces.get(ref.faces[0].faceId);
      const f2 = mesh.faces.get(ref.faces[1].faceId);
      if (!f1 || !f2 || f1.id === f2.id) continue;

      // Merge f1 and f2 along shared edge (ref.a, ref.b)
      const i1 = ref.faces[0].indexInFace;
      const i2 = ref.faces[1].indexInFace;
      const n1 = f1.vertIds.length;
      const n2 = f2.vertIds.length;

      // f1 edge goes u1 -> v1; f2 edge should go v1 -> u1 (opposite winding)
      const mergedVerts: number[] = [];
      const mergedUvs: THREE.Vector2[] = [];

      for (let k = 1; k < n1; k++) {
        const idx = (i1 + k) % n1;
        mergedVerts.push(f1.vertIds[idx]);
        mergedUvs.push((f1.uvs[idx] ?? new THREE.Vector2()).clone());
      }
      for (let k = 1; k < n2; k++) {
        const idx = (i2 + k) % n2;
        if (k === 1 && f2.vertIds[idx] === mergedVerts[mergedVerts.length - 1]) continue;
        if (k === n2 - 1 && f2.vertIds[idx] === mergedVerts[0]) continue;
        mergedVerts.push(f2.vertIds[idx]);
        mergedUvs.push((f2.uvs[idx] ?? new THREE.Vector2()).clone());
      }

      if (mergedVerts.length >= 3) {
        const matIdx = f1.materialIndex;
        mesh.faces.delete(f1.id);
        mesh.faces.delete(f2.id);
        addFace(mesh, mergedVerts, mergedUvs, matIdx);
      }
    }
    pruneUnusedVertices(mesh);
    return;
  }

  if (mode === 'dissolve_vertices') {
    for (const vid of selVerts) {
      const incident = Array.from(mesh.faces.values()).filter((f) => f.vertIds.includes(vid));
      if (incident.length === 1) {
        const f = incident[0];
        if (f.vertIds.length > 3) {
          const idx = f.vertIds.indexOf(vid);
          f.vertIds.splice(idx, 1);
          f.uvs.splice(idx, 1);
        }
      } else if (incident.length === 2) {
        // Merge the 2 faces if they share an edge touching vid, and remove vid
        const f1 = incident[0];
        const f2 = incident[1];
        const idx1 = f1.vertIds.indexOf(vid);
        const next1 = f1.vertIds[(idx1 + 1) % f1.vertIds.length];
        const prev1 = f1.vertIds[(idx1 - 1 + f1.vertIds.length) % f1.vertIds.length];
        if (f2.vertIds.includes(next1) || f2.vertIds.includes(prev1)) {
          const sharedOther = f2.vertIds.includes(next1) ? next1 : prev1;
          deleteOrDissolveSelection(
            mesh,
            'dissolve_edges',
            new Set(),
            new Set([edgeKey(vid, sharedOther)]),
            new Set()
          );
          for (const f of mesh.faces.values()) {
            const idx = f.vertIds.indexOf(vid);
            if (idx !== -1 && f.vertIds.length > 3) {
              f.vertIds.splice(idx, 1);
              f.uvs.splice(idx, 1);
            }
          }
        }
      }
    }
    pruneUnusedVertices(mesh);
  }
}

/* -------------------------------------------------------------------------- */
/* Fill / Create Edge or Face (F)                                             */
/* -------------------------------------------------------------------------- */

export function fillSelection(
  mesh: PolyMeshData,
  mode: EditSelectionMode,
  selVerts: Set<number>,
  selEdges: Set<string>
): { createdFaceId: number | null; createdEdgeKey: string | null } {
  const verts = new Set<number>(selVerts);
  if (mode === 'edge') {
    for (const k of selEdges) {
      const [a, b] = parseEdgeKey(k);
      verts.add(a);
      verts.add(b);
    }
  }

  const vertList = Array.from(verts).filter((id) => mesh.vertices.has(id));
  if (vertList.length === 2) {
    const [a, b] = vertList;
    for (const f of mesh.faces.values()) {
      if (f.vertIds.includes(a) && f.vertIds.includes(b)) {
        if (splitFaceAlongChord(mesh, f.id, a, b)) {
          return { createdFaceId: null, createdEdgeKey: edgeKey(a, b) };
        }
      }
    }
    const ek = edgeKey(a, b);
    const exists = mesh.looseEdges.some(([u, v]) => edgeKey(u, v) === ek);
    if (!exists) mesh.looseEdges.push([a, b]);
    return { createdFaceId: null, createdEdgeKey: ek };
  }

  if (vertList.length < 3) {
    return { createdFaceId: null, createdEdgeKey: null };
  }

  // Try ordering vertices along existing selected/loose edges first
  const adj = new Map<number, number[]>();
  const vertSet = new Set(vertList);
  const edgeMap = buildEdgeMap(mesh);
  for (const e of edgeMap.values()) {
    if (vertSet.has(e.a) && vertSet.has(e.b)) {
      if (!adj.has(e.a)) adj.set(e.a, []);
      if (!adj.has(e.b)) adj.set(e.b, []);
      adj.get(e.a)!.push(e.b);
      adj.get(e.b)!.push(e.a);
    }
  }

  let ordered: number[] = [];
  const canChain = vertList.every((v) => (adj.get(v)?.length ?? 0) >= 2);
  if (canChain) {
    const visited = new Set<number>([vertList[0]]);
    ordered.push(vertList[0]);
    while (ordered.length < vertList.length) {
      const cur = ordered[ordered.length - 1];
      const next = (adj.get(cur) || []).find((nb) => !visited.has(nb));
      if (next === undefined) break;
      visited.add(next);
      ordered.push(next);
    }
  }

  if (ordered.length !== vertList.length) {
    // Fallback: angular sort around centroid in best-fit plane
    const center = new THREE.Vector3();
    vertList.forEach((id) => center.add(mesh.vertices.get(id)!.pos));
    center.divideScalar(vertList.length);

    const p0 = mesh.vertices.get(vertList[0])!.pos.clone().sub(center);
    const p1 = mesh.vertices.get(vertList[1])!.pos.clone().sub(center);
    const n = new THREE.Vector3().crossVectors(p0, p1);
    if (n.lengthSq() < 1e-8) n.set(0, 1, 0);
    else n.normalize();

    const up = Math.abs(n.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    const tU = new THREE.Vector3().crossVectors(up, n).normalize();
    const tV = new THREE.Vector3().crossVectors(n, tU).normalize();

    ordered = [...vertList].sort((a, b) => {
      const pa = mesh.vertices.get(a)!.pos.clone().sub(center);
      const pb = mesh.vertices.get(b)!.pos.clone().sub(center);
      return Math.atan2(pa.dot(tV), pa.dot(tU)) - Math.atan2(pb.dot(tV), pb.dot(tU));
    });
  }

  const faceId = addFace(mesh, ordered);
  if (faceId !== null) {
    const f = mesh.faces.get(faceId)!;
    const fn = getFaceNormal(mesh, f);
    f.uvs = f.vertIds.map((id) => computeBoxUV(mesh.vertices.get(id)!.pos, fn));
  }
  return { createdFaceId: faceId, createdEdgeKey: null };
}

/* -------------------------------------------------------------------------- */
/* Bridge Edge Loops / Two Faces                                              */
/* -------------------------------------------------------------------------- */

export function bridgeSelection(
  mesh: PolyMeshData,
  mode: EditSelectionMode,
  selEdges: Set<string>,
  selFaces: Set<number>
): { newFaceIds: Set<number> } {
  const newFaceIds = new Set<number>();

  if (mode === 'face' && selFaces.size === 2) {
    const [id1, id2] = Array.from(selFaces);
    const f1 = mesh.faces.get(id1);
    const f2 = mesh.faces.get(id2);
    if (!f1 || !f2 || f1.vertIds.length !== f2.vertIds.length) return { newFaceIds };

    const loop1 = [...f1.vertIds];
    const loop2 = [...f2.vertIds].reverse(); // reverse winding so bridged side quads face outward
    const n = loop1.length;

    // Find cyclic shift minimizing total vertex distance
    let bestShift = 0;
    let bestDist = Infinity;
    for (let shift = 0; shift < n; shift++) {
      let d = 0;
      for (let i = 0; i < n; i++) {
        const p1 = mesh.vertices.get(loop1[i])!.pos;
        const p2 = mesh.vertices.get(loop2[(i + shift) % n])!.pos;
        d += p1.distanceToSquared(p2);
      }
      if (d < bestDist) {
        bestDist = d;
        bestShift = shift;
      }
    }

    const matIdx = f1.materialIndex;
    mesh.faces.delete(id1);
    mesh.faces.delete(id2);

    for (let i = 0; i < n; i++) {
      const a1 = loop1[i];
      const b1 = loop1[(i + 1) % n];
      const a2 = loop2[(i + bestShift) % n];
      const b2 = loop2[(i + 1 + bestShift) % n];
      const qId = addFace(mesh, [a1, b1, b2, a2], undefined, matIdx);
      if (qId !== null) {
        const qf = mesh.faces.get(qId)!;
        const qn = getFaceNormal(mesh, qf);
        qf.uvs = qf.vertIds.map((id) => computeBoxUV(mesh.vertices.get(id)!.pos, qn));
        newFaceIds.add(qId);
      }
    }
    return { newFaceIds };
  }

  // Edge loop bridging: partition selected edges into 2 connected components
  const edges = Array.from(selEdges).map(parseEdgeKey);
  if (edges.length < 2) return { newFaceIds };

  const adj = new Map<number, number[]>();
  for (const [a, b] of edges) {
    if (!adj.has(a)) adj.set(a, []);
    if (!adj.has(b)) adj.set(b, []);
    adj.get(a)!.push(b);
    adj.get(b)!.push(a);
  }

  const visited = new Set<number>();
  const loops: number[][] = [];
  for (const v of adj.keys()) {
    if (visited.has(v)) continue;
    const comp: number[] = [];
    const stack = [v];
    visited.add(v);
    while (stack.length > 0) {
      const cur = stack.pop()!;
      comp.push(cur);
      for (const nb of adj.get(cur) || []) {
        if (!visited.has(nb)) {
          visited.add(nb);
          stack.push(nb);
        }
      }
    }
    loops.push(comp);
  }

  if (loops.length !== 2) return { newFaceIds };

  // Order each component linearly or cyclically
  const orderLoop = (comp: number[]): number[] => {
    const start = comp.find((v) => (adj.get(v)?.length ?? 0) === 1) ?? comp[0];
    const ordered: number[] = [start];
    const seen = new Set<number>([start]);
    while (ordered.length < comp.length) {
      const cur = ordered[ordered.length - 1];
      const next = (adj.get(cur) || []).find((nb) => !seen.has(nb));
      if (next === undefined) break;
      seen.add(next);
      ordered.push(next);
    }
    return ordered;
  };

  const l1 = orderLoop(loops[0]);
  const l2 = orderLoop(loops[1]);
  if (l1.length !== l2.length || l1.length < 2) return { newFaceIds };

  const isClosed = (adj.get(l1[0])?.includes(l1[l1.length - 1]) ?? false) && l1.length >= 3;
  // Choose forward vs reversed l2 for minimum distance
  const dFwd = l1.reduce(
    (acc, v, i) => acc + mesh.vertices.get(v)!.pos.distanceToSquared(mesh.vertices.get(l2[i])!.pos),
    0
  );
  const l2Rev = [...l2].reverse();
  const dRev = l1.reduce(
    (acc, v, i) => acc + mesh.vertices.get(v)!.pos.distanceToSquared(mesh.vertices.get(l2Rev[i])!.pos),
    0
  );
  const aligned2 = dRev < dFwd ? l2Rev : l2;

  const limit = isClosed ? l1.length : l1.length - 1;
  for (let i = 0; i < limit; i++) {
    const a1 = l1[i];
    const b1 = l1[(i + 1) % l1.length];
    const a2 = aligned2[i];
    const b2 = aligned2[(i + 1) % aligned2.length];
    const qId = addFace(mesh, [a1, b1, b2, a2]);
    if (qId !== null) {
      const qf = mesh.faces.get(qId)!;
      const qn = getFaceNormal(mesh, qf);
      qf.uvs = qf.vertIds.map((id) => computeBoxUV(mesh.vertices.get(id)!.pos, qn));
      newFaceIds.add(qId);
    }
  }

  return { newFaceIds };
}

/* -------------------------------------------------------------------------- */
/* Duplicate (Shift+D) & Separate (P)                                         */
/* -------------------------------------------------------------------------- */

export function duplicateSelection(
  mesh: PolyMeshData,
  mode: EditSelectionMode,
  selVerts: Set<number>,
  selEdges: Set<string>,
  selFaces: Set<number>
): { newVerts: Set<number>; newEdges: Set<string>; newFaces: Set<number> } {
  const newVerts = new Set<number>();
  const newEdges = new Set<string>();
  const newFaces = new Set<number>();
  const oldToNew = new Map<number, number>();

  const cloneVert = (vid: number): number => {
    const existing = oldToNew.get(vid);
    if (existing !== undefined) return existing;
    const nv = addVertex(mesh, mesh.vertices.get(vid)!.pos);
    oldToNew.set(vid, nv);
    newVerts.add(nv);
    return nv;
  };

  if (mode === 'face' && selFaces.size > 0) {
    for (const fid of selFaces) {
      const f = mesh.faces.get(fid);
      if (!f) continue;
      const clonedVerts = f.vertIds.map(cloneVert);
      const nf = addFace(mesh, clonedVerts, f.uvs, f.materialIndex);
      if (nf !== null) newFaces.add(nf);
    }
  } else if (mode === 'edge' && selEdges.size > 0) {
    for (const ek of selEdges) {
      const [a, b] = parseEdgeKey(ek);
      const na = cloneVert(a);
      const nb = cloneVert(b);
      mesh.looseEdges.push([na, nb]);
      newEdges.add(edgeKey(na, nb));
    }
  } else {
    for (const vid of selVerts) {
      if (mesh.vertices.has(vid)) cloneVert(vid);
    }
  }

  return { newVerts, newEdges, newFaces };
}

export function separateSelectedFaces(
  mesh: PolyMeshData,
  selFaces: Set<number>
): PolyMeshData | null {
  if (selFaces.size === 0 || selFaces.size >= mesh.faces.size) return null;
  const separated = createEmptyPolyMesh();
  const oldToNew = new Map<number, number>();

  for (const fid of Array.from(selFaces)) {
    const f = mesh.faces.get(fid);
    if (!f) continue;
    const newVerts = f.vertIds.map((vid) => {
      const existing = oldToNew.get(vid);
      if (existing !== undefined) return existing;
      const nv = addVertex(separated, mesh.vertices.get(vid)!.pos);
      oldToNew.set(vid, nv);
      return nv;
    });
    addFace(separated, newVerts, f.uvs, f.materialIndex);
    mesh.faces.delete(fid);
  }

  pruneUnusedVertices(mesh);
  return separated;
}

/* -------------------------------------------------------------------------- */
/* Normals, Triangulate, Poke, Smooth, Mirror                                 */
/* -------------------------------------------------------------------------- */

export function flipFaceNormals(mesh: PolyMeshData, faceIds: Set<number>): void {
  const targets = faceIds.size > 0 ? Array.from(faceIds) : Array.from(mesh.faces.keys());
  for (const fid of targets) {
    const f = mesh.faces.get(fid);
    if (!f) continue;
    f.vertIds.reverse();
    f.uvs.reverse();
  }
}

export function recalculateNormalsOutward(mesh: PolyMeshData): void {
  // BFS connected components to unify winding, then ensure positive signed volume
  const edgeMap = buildEdgeMap(mesh);
  const visited = new Set<number>();

  for (const startFace of mesh.faces.values()) {
    if (visited.has(startFace.id)) continue;
    const compFaces: PolyFace[] = [];
    const queue: PolyFace[] = [startFace];
    visited.add(startFace.id);

    while (queue.length > 0) {
      const cur = queue.shift()!;
      compFaces.push(cur);
      const n = cur.vertIds.length;
      for (let i = 0; i < n; i++) {
        const u = cur.vertIds[i];
        const v = cur.vertIds[(i + 1) % n];
        const ref = edgeMap.get(edgeKey(u, v));
        if (!ref) continue;
        for (const fr of ref.faces) {
          if (visited.has(fr.faceId)) continue;
          const nb = mesh.faces.get(fr.faceId);
          if (!nb) continue;
          // Check if nb traverses edge in same direction u -> v (which means opposite winding!)
          const nbIdx = nb.vertIds.indexOf(u);
          if (nbIdx !== -1 && nb.vertIds[(nbIdx + 1) % nb.vertIds.length] === v) {
            nb.vertIds.reverse();
            nb.uvs.reverse();
          }
          visited.add(nb.id);
          queue.push(nb);
        }
      }
    }

    // Signed volume check on component
    let signedVol = 0;
    for (const f of compFaces) {
      if (f.vertIds.length < 3) continue;
      const p0 = mesh.vertices.get(f.vertIds[0])!.pos;
      for (let i = 1; i < f.vertIds.length - 1; i++) {
        const p1 = mesh.vertices.get(f.vertIds[i])!.pos;
        const p2 = mesh.vertices.get(f.vertIds[i + 1])!.pos;
        signedVol += p0.dot(new THREE.Vector3().crossVectors(p1, p2));
      }
    }
    if (signedVol < 0) {
      for (const f of compFaces) {
        f.vertIds.reverse();
        f.uvs.reverse();
      }
    }
  }
}

export function triangulateFaces(mesh: PolyMeshData, faceIds: Set<number>): { newFaceIds: Set<number> } {
  const newFaceIds = new Set<number>();
  const targets = faceIds.size > 0 ? Array.from(faceIds) : Array.from(mesh.faces.keys());

  for (const fid of targets) {
    const f = mesh.faces.get(fid);
    if (!f || f.vertIds.length <= 3) {
      if (f) newFaceIds.add(f.id);
      continue;
    }
    const matIdx = f.materialIndex;
    const verts = [...f.vertIds];
    const uvs = [...f.uvs];
    mesh.faces.delete(fid);
    for (let i = 1; i < verts.length - 1; i++) {
      const nf = addFace(
        mesh,
        [verts[0], verts[i], verts[i + 1]],
        [uvs[0], uvs[i], uvs[i + 1]],
        matIdx
      );
      if (nf !== null) newFaceIds.add(nf);
    }
  }
  return { newFaceIds };
}

export function pokeFaces(
  mesh: PolyMeshData,
  faceIds: Set<number>,
  pokeOffset = 0
): { newFaceIds: Set<number>; newVertIds: Set<number> } {
  const newFaceIds = new Set<number>();
  const newVertIds = new Set<number>();
  const targets = faceIds.size > 0 ? Array.from(faceIds) : Array.from(mesh.faces.keys());

  for (const fid of targets) {
    const f = mesh.faces.get(fid);
    if (!f) continue;
    const fn = getFaceNormal(mesh, f);
    const center = getFaceCenter(mesh, f).addScaledVector(fn, pokeOffset);
    const cId = addVertex(mesh, center);
    newVertIds.add(cId);
    const cUv = new THREE.Vector2(0.5, 0.5);
    const verts = [...f.vertIds];
    const uvs = [...f.uvs];
    const matIdx = f.materialIndex;
    mesh.faces.delete(fid);

    for (let i = 0; i < verts.length; i++) {
      const a = verts[i];
      const b = verts[(i + 1) % verts.length];
      const uvA = uvs[i] ?? new THREE.Vector2();
      const uvB = uvs[(i + 1) % verts.length] ?? new THREE.Vector2();
      const nf = addFace(mesh, [a, b, cId], [uvA, uvB, cUv], matIdx);
      if (nf !== null) newFaceIds.add(nf);
    }
  }
  return { newFaceIds, newVertIds };
}

export function smoothSelectedVertices(
  mesh: PolyMeshData,
  vertIds: Set<number>,
  factor = 0.5,
  repeat = 1
): void {
  const targets = vertIds.size > 0 ? vertIds : new Set(mesh.vertices.keys());
  const neighbors = new Map<number, Set<number>>();
  const edgeMap = buildEdgeMap(mesh);
  for (const e of edgeMap.values()) {
    if (!neighbors.has(e.a)) neighbors.set(e.a, new Set());
    if (!neighbors.has(e.b)) neighbors.set(e.b, new Set());
    neighbors.get(e.a)!.add(e.b);
    neighbors.get(e.b)!.add(e.a);
  }

  const iters = Math.max(1, Math.min(12, Math.round(repeat)));
  for (let step = 0; step < iters; step++) {
    const nextPos = new Map<number, THREE.Vector3>();
    for (const vid of targets) {
      const v = mesh.vertices.get(vid);
      const nbs = neighbors.get(vid);
      if (!v || !nbs || nbs.size === 0) continue;
      const avg = new THREE.Vector3();
      for (const nb of nbs) {
        avg.add(mesh.vertices.get(nb)!.pos);
      }
      avg.divideScalar(nbs.size);
      nextPos.set(vid, v.pos.clone().lerp(avg, factor));
    }
    for (const [vid, pos] of nextPos) {
      mesh.vertices.get(vid)!.pos.copy(pos);
    }
  }
}

export function mirrorSelectedVertices(
  mesh: PolyMeshData,
  vertIds: Set<number>,
  axis: 'x' | 'y' | 'z'
): void {
  const targets = vertIds.size > 0 ? Array.from(vertIds) : Array.from(mesh.vertices.keys());
  if (targets.length === 0) return;

  const center = new THREE.Vector3();
  for (const vid of targets) {
    const v = mesh.vertices.get(vid);
    if (v) center.add(v.pos);
  }
  center.divideScalar(targets.length);

  for (const vid of targets) {
    const v = mesh.vertices.get(vid);
    if (!v) continue;
    v.pos[axis] = center[axis] - (v.pos[axis] - center[axis]);
  }
  // Flip winding on faces whose vertices were all mirrored
  const targetSet = new Set(targets);
  for (const f of mesh.faces.values()) {
    if (f.vertIds.every((v) => targetSet.has(v))) {
      f.vertIds.reverse();
      f.uvs.reverse();
    }
  }
}

export function applyBoxUVsAndRefresh(mesh: PolyMeshData): void {
  recalculateBoxUVs(mesh);
}

export function cloneMeshForEditSnapshot(mesh: PolyMeshData): PolyMeshData {
  return clonePolyMesh(mesh);
}
