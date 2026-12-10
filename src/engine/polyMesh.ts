import * as THREE from 'three';
import type { PolyEdgeRef, PolyFace, PolyMeshData, PolyVertex } from '../types/editMode';

export function edgeKey(a: number, b: number): string {
  return a < b ? `${a}_${b}` : `${b}_${a}`;
}

export function parseEdgeKey(key: string): [number, number] {
  const sep = key.indexOf('_');
  return [Number(key.slice(0, sep)), Number(key.slice(sep + 1))];
}

export function createEmptyPolyMesh(): PolyMeshData {
  return {
    vertices: new Map(),
    faces: new Map(),
    looseEdges: [],
    seamEdges: new Set(),
    hiddenFaces: new Set(),
    hiddenVerts: new Set(),
    nextVertId: 1,
    nextFaceId: 1,
  };
}

export function clonePolyMesh(mesh: PolyMeshData): PolyMeshData {
  const vertices = new Map<number, PolyVertex>();
  for (const [id, v] of mesh.vertices) {
    vertices.set(id, { id, pos: v.pos.clone() });
  }
  const faces = new Map<number, PolyFace>();
  for (const [id, f] of mesh.faces) {
    faces.set(id, {
      id,
      vertIds: [...f.vertIds],
      uvs: f.uvs.map((uv) => uv.clone()),
      materialIndex: f.materialIndex,
    });
  }
  return {
    vertices,
    faces,
    looseEdges: mesh.looseEdges.map(([a, b]) => [a, b]),
    seamEdges: new Set(mesh.seamEdges),
    hiddenFaces: new Set(mesh.hiddenFaces ?? []),
    hiddenVerts: new Set(mesh.hiddenVerts ?? []),
    nextVertId: mesh.nextVertId,
    nextFaceId: mesh.nextFaceId,
  };
}

export function isPolyFaceHidden(mesh: PolyMeshData, face: PolyFace): boolean {
  if (mesh.hiddenFaces && mesh.hiddenFaces.has(face.id)) return true;
  if (mesh.hiddenVerts && mesh.hiddenVerts.size > 0) {
    for (const vid of face.vertIds) {
      if (mesh.hiddenVerts.has(vid)) return true;
    }
  }
  return false;
}

export function addVertex(mesh: PolyMeshData, pos: THREE.Vector3): number {
  const id = mesh.nextVertId++;
  mesh.vertices.set(id, { id, pos: pos.clone() });
  return id;
}

export function addFace(
  mesh: PolyMeshData,
  vertIds: number[],
  uvs?: THREE.Vector2[],
  materialIndex = 0
): number | null {
  if (vertIds.length < 3) return null;
  // Deduplicate consecutive identical vertex IDs
  const cleanVerts: number[] = [];
  const cleanUvs: THREE.Vector2[] = [];
  for (let i = 0; i < vertIds.length; i++) {
    const vid = vertIds[i];
    const prev = cleanVerts[cleanVerts.length - 1];
    if (vid !== prev) {
      cleanVerts.push(vid);
      cleanUvs.push(uvs?.[i]?.clone() ?? new THREE.Vector2(0, 0));
    }
  }
  if (cleanVerts.length > 1 && cleanVerts[0] === cleanVerts[cleanVerts.length - 1]) {
    cleanVerts.pop();
    cleanUvs.pop();
  }
  if (cleanVerts.length < 3) return null;

  const id = mesh.nextFaceId++;
  mesh.faces.set(id, {
    id,
    vertIds: cleanVerts,
    uvs: cleanUvs,
    materialIndex,
  });
  return id;
}

export function getFaceNormal(mesh: PolyMeshData, face: PolyFace): THREE.Vector3 {
  const n = new THREE.Vector3();
  const len = face.vertIds.length;
  for (let i = 0; i < len; i++) {
    const a = mesh.vertices.get(face.vertIds[i])?.pos;
    const b = mesh.vertices.get(face.vertIds[(i + 1) % len])?.pos;
    if (!a || !b) continue;
    n.x += (a.y - b.y) * (a.z + b.z);
    n.y += (a.z - b.z) * (a.x + b.x);
    n.z += (a.x - b.x) * (a.y + b.y);
  }
  if (n.lengthSq() > 1e-12) {
    n.normalize();
  } else {
    n.set(0, 1, 0);
  }
  return n;
}

export function getFaceCenter(mesh: PolyMeshData, face: PolyFace): THREE.Vector3 {
  const c = new THREE.Vector3();
  let count = 0;
  for (const vid of face.vertIds) {
    const v = mesh.vertices.get(vid);
    if (v) {
      c.add(v.pos);
      count++;
    }
  }
  if (count > 0) c.divideScalar(count);
  return c;
}

export function buildEdgeMap(mesh: PolyMeshData): Map<string, PolyEdgeRef> {
  const map = new Map<string, PolyEdgeRef>();

  for (const face of mesh.faces.values()) {
    const n = face.vertIds.length;
    for (let i = 0; i < n; i++) {
      const u = face.vertIds[i];
      const v = face.vertIds[(i + 1) % n];
      if (u === v) continue;
      const key = edgeKey(u, v);
      let ref = map.get(key);
      if (!ref) {
        ref = {
          key,
          a: Math.min(u, v),
          b: Math.max(u, v),
          faces: [],
        };
        map.set(key, ref);
      }
      ref.faces.push({
        faceId: face.id,
        indexInFace: i,
        dir: u < v ? 1 : -1,
      });
    }
  }

  for (const [u, v] of mesh.looseEdges) {
    if (u === v || !mesh.vertices.has(u) || !mesh.vertices.has(v)) continue;
    const key = edgeKey(u, v);
    if (!map.has(key)) {
      map.set(key, {
        key,
        a: Math.min(u, v),
        b: Math.max(u, v),
        faces: [],
      });
    }
  }

  return map;
}

export function pruneUnusedVertices(mesh: PolyMeshData): void {
  const used = new Set<number>();
  for (const face of mesh.faces.values()) {
    for (const vid of face.vertIds) used.add(vid);
  }
  mesh.looseEdges = mesh.looseEdges.filter(
    ([a, b]) => a !== b && mesh.vertices.has(a) && mesh.vertices.has(b)
  );
  for (const [a, b] of mesh.looseEdges) {
    used.add(a);
    used.add(b);
  }
  for (const vid of Array.from(mesh.vertices.keys())) {
    if (!used.has(vid)) {
      mesh.vertices.delete(vid);
    }
  }
}

export function computeBoxUV(pos: THREE.Vector3, normal: THREE.Vector3): THREE.Vector2 {
  const ax = Math.abs(normal.x);
  const ay = Math.abs(normal.y);
  const az = Math.abs(normal.z);
  if (ay >= ax && ay >= az) {
    return new THREE.Vector2(pos.x * 0.5 + 0.5, pos.z * 0.5 + 0.5);
  }
  if (ax >= ay && ax >= az) {
    return new THREE.Vector2(pos.z * 0.5 + 0.5, pos.y * 0.5 + 0.5);
  }
  return new THREE.Vector2(pos.x * 0.5 + 0.5, pos.y * 0.5 + 0.5);
}

export function recalculateBoxUVs(mesh: PolyMeshData, faceIds?: Set<number>): void {
  for (const face of mesh.faces.values()) {
    if (faceIds && !faceIds.has(face.id)) continue;
    const n = getFaceNormal(mesh, face);
    face.uvs = face.vertIds.map((vid) => {
      const v = mesh.vertices.get(vid);
      return v ? computeBoxUV(v.pos, n) : new THREE.Vector2(0, 0);
    });
  }
}

interface RawTri {
  verts: [number, number, number];
  uvs: [THREE.Vector2, THREE.Vector2, THREE.Vector2];
  normal: THREE.Vector3;
  materialIndex: number;
  merged: boolean;
}

function isConvexQuad(
  p0: THREE.Vector3,
  p1: THREE.Vector3,
  p2: THREE.Vector3,
  p3: THREE.Vector3,
  refNormal: THREE.Vector3
): boolean {
  const pts = [p0, p1, p2, p3];
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const cross = new THREE.Vector3();
  for (let i = 0; i < 4; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % 4];
    const c = pts[(i + 2) % 4];
    e1.subVectors(b, a);
    e2.subVectors(c, b);
    cross.crossVectors(e1, e2);
    if (cross.lengthSq() < 1e-10 || cross.dot(refNormal) <= 0) {
      return false;
    }
  }
  return true;
}

export function polyMeshFromBufferGeometry(geom: THREE.BufferGeometry): PolyMeshData {
  const mesh = createEmptyPolyMesh();
  const posAttr = geom.attributes.position;
  if (!posAttr || posAttr.count < 3) return mesh;

  const uvAttr = geom.attributes.uv;
  const indexAttr = geom.index;

  const spatialMap = new Map<string, number>();
  const vertIndexToId: number[] = new Array(posAttr.count);

  const getOrCreateVert = (idx: number): number => {
    const x = posAttr.getX(idx);
    const y = posAttr.getY(idx);
    const z = posAttr.getZ(idx);
    const key = `${Math.round(x * 10000)}_${Math.round(y * 10000)}_${Math.round(z * 10000)}`;
    const existing = spatialMap.get(key);
    if (existing !== undefined) return existing;
    const vid = addVertex(mesh, new THREE.Vector3(x, y, z));
    spatialMap.set(key, vid);
    return vid;
  };

  for (let i = 0; i < posAttr.count; i++) {
    vertIndexToId[i] = getOrCreateVert(i);
  }

  const getUvAt = (idx: number): THREE.Vector2 => {
    if (!uvAttr) return new THREE.Vector2(0, 0);
    return new THREE.Vector2(uvAttr.getX(idx), uvAttr.getY(idx));
  };

  const triCount = indexAttr ? Math.floor(indexAttr.count / 3) : Math.floor(posAttr.count / 3);
  const groups = geom.groups && geom.groups.length > 0 ? geom.groups : null;

  const getMatIndexForTri = (triIdx: number): number => {
    if (!groups) return 0;
    const vertStart = triIdx * 3;
    for (const g of groups) {
      if (vertStart >= g.start && vertStart < g.start + g.count) {
        return g.materialIndex ?? 0;
      }
    }
    return 0;
  };

  const tris: RawTri[] = [];
  const eA = new THREE.Vector3();
  const eB = new THREE.Vector3();

  for (let t = 0; t < triCount; t++) {
    const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
    const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;

    const v0 = vertIndexToId[i0];
    const v1 = vertIndexToId[i1];
    const v2 = vertIndexToId[i2];
    if (v0 === v1 || v1 === v2 || v2 === v0) continue;

    const p0 = mesh.vertices.get(v0)!.pos;
    const p1 = mesh.vertices.get(v1)!.pos;
    const p2 = mesh.vertices.get(v2)!.pos;
    eA.subVectors(p1, p0);
    eB.subVectors(p2, p0);
    const normal = new THREE.Vector3().crossVectors(eA, eB);
    if (normal.lengthSq() < 1e-12) continue;
    normal.normalize();

    tris.push({
      verts: [v0, v1, v2],
      uvs: [getUvAt(i0), getUvAt(i1), getUvAt(i2)],
      normal,
      materialIndex: getMatIndexForTri(t),
      merged: false,
    });
  }

  // Reconstruct coplanar quad faces from adjacent triangle pairs
  const directedEdgeToTri = new Map<
    string,
    Array<{ triIdx: number; edgeSlot: number; oppVert: number; oppUv: THREE.Vector2 }>
  >();

  tris.forEach((tri, triIdx) => {
    for (let s = 0; s < 3; s++) {
      const a = tri.verts[s];
      const b = tri.verts[(s + 1) % 3];
      const opp = tri.verts[(s + 2) % 3];
      const oppUv = tri.uvs[(s + 2) % 3];
      const dKey = `${a}->${b}`;
      const list = directedEdgeToTri.get(dKey);
      const entry = { triIdx, edgeSlot: s, oppVert: opp, oppUv };
      if (list) list.push(entry);
      else directedEdgeToTri.set(dKey, [entry]);
    }
  });

  interface QuadCandidate {
    t1: number;
    t2: number;
    quadVerts: [number, number, number, number];
    quadUvs: [THREE.Vector2, THREE.Vector2, THREE.Vector2, THREE.Vector2];
    matIdx: number;
    score: number;
  }

  const candidates: QuadCandidate[] = [];

  tris.forEach((tri1, t1) => {
    for (let s = 0; s < 3; s++) {
      const a = tri1.verts[s];
      const b = tri1.verts[(s + 1) % 3];
      const opp1 = tri1.verts[(s + 2) % 3];
      const opp1Uv = tri1.uvs[(s + 2) % 3];

      const oppEntries = directedEdgeToTri.get(`${b}->${a}`);
      if (!oppEntries) continue;

      for (const entry of oppEntries) {
        const t2 = entry.triIdx;
        if (t2 <= t1) continue;
        const tri2 = tris[t2];
        if (tri1.materialIndex !== tri2.materialIndex) continue;

        const dot = tri1.normal.dot(tri2.normal);
        if (dot < 0.9985) continue;

        const opp2 = entry.oppVert;
        if (opp1 === opp2) continue;

        // Quad winding: opp1 -> a -> opp2 -> b
        const pOpp1 = mesh.vertices.get(opp1)!.pos;
        const pA = mesh.vertices.get(a)!.pos;
        const pOpp2 = mesh.vertices.get(opp2)!.pos;
        const pB = mesh.vertices.get(b)!.pos;

        if (!isConvexQuad(pOpp1, pA, pOpp2, pB, tri1.normal)) continue;

        // Prefer merging along the longer shared diagonal (typical quad split)
        const diagLen = pA.distanceTo(pB);
        candidates.push({
          t1,
          t2,
          quadVerts: [opp1, a, opp2, b],
          quadUvs: [opp1Uv, tri1.uvs[s], entry.oppUv, tri1.uvs[(s + 1) % 3]],
          matIdx: tri1.materialIndex,
          score: dot * 10 + diagLen,
        });
      }
    }
  });

  candidates.sort((c1, c2) => c2.score - c1.score);

  for (const cand of candidates) {
    if (tris[cand.t1].merged || tris[cand.t2].merged) continue;
    tris[cand.t1].merged = true;
    tris[cand.t2].merged = true;
    addFace(mesh, cand.quadVerts, cand.quadUvs, cand.matIdx);
  }

  for (const tri of tris) {
    if (tri.merged) continue;
    addFace(mesh, tri.verts, tri.uvs, tri.materialIndex);
  }

  pruneUnusedVertices(mesh);
  if (Array.isArray(geom.userData?.seamEdges)) {
    const validEdges = new Set<string>(buildEdgeMap(mesh).keys());
    for (const ek of geom.userData.seamEdges) {
      if (typeof ek === 'string' && validEdges.has(ek)) {
        mesh.seamEdges.add(ek);
      }
    }
  }
  return mesh;
}

function projectPolygonTo2D(
  points: THREE.Vector3[],
  normal: THREE.Vector3
): Array<{ x: number; y: number }> {
  const up = Math.abs(normal.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  const tangentU = new THREE.Vector3().crossVectors(up, normal).normalize();
  const tangentV = new THREE.Vector3().crossVectors(normal, tangentU).normalize();
  return points.map((p) => ({
    x: p.dot(tangentU),
    y: p.dot(tangentV),
  }));
}

function cross2D(
  a: { x: number; y: number },
  b: { x: number; y: number },
  c: { x: number; y: number }
): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function pointInTriangle2D(
  p: { x: number; y: number },
  a: { x: number; y: number },
  b: { x: number; y: number },
  c: { x: number; y: number }
): boolean {
  const c1 = cross2D(a, b, p);
  const c2 = cross2D(b, c, p);
  const c3 = cross2D(c, a, p);
  return c1 >= -1e-8 && c2 >= -1e-8 && c3 >= -1e-8;
}

export function triangulatePolygonIndices(
  points: THREE.Vector3[],
  normal: THREE.Vector3
): Array<[number, number, number]> {
  const n = points.length;
  if (n < 3) return [];
  if (n === 3) return [[0, 1, 2]];
  if (n === 4) {
    // Pick diagonal that produces better-shaped triangles (or preserves convexity)
    const d02 = points[0].distanceToSquared(points[2]);
    const d13 = points[1].distanceToSquared(points[3]);
    const e01 = new THREE.Vector3().subVectors(points[1], points[0]);
    const e12 = new THREE.Vector3().subVectors(points[2], points[1]);
    const e23 = new THREE.Vector3().subVectors(points[3], points[2]);
    const e30 = new THREE.Vector3().subVectors(points[0], points[3]);
    const c1 = new THREE.Vector3().crossVectors(e01, e12).dot(normal);
    const c2 = new THREE.Vector3().crossVectors(e12, e23).dot(normal);
    const c3 = new THREE.Vector3().crossVectors(e23, e30).dot(normal);
    const c4 = new THREE.Vector3().crossVectors(e30, e01).dot(normal);
    if (c1 < 0 || c3 < 0) return [[1, 2, 3], [1, 3, 0]];
    if (c2 < 0 || c4 < 0) return [[0, 1, 2], [0, 2, 3]];
    if (d13 < d02) return [[1, 2, 3], [1, 3, 0]];
    return [[0, 1, 2], [0, 2, 3]];
  }

  const pts2d = projectPolygonTo2D(points, normal);
  // Ensure CCW in 2D
  let signedArea = 0;
  for (let i = 0; i < n; i++) {
    const a = pts2d[i];
    const b = pts2d[(i + 1) % n];
    signedArea += a.x * b.y - b.x * a.y;
  }
  const flip2D = signedArea < 0;
  const work2d = flip2D ? pts2d.map((p) => ({ x: -p.x, y: p.y })) : pts2d;

  const remaining = Array.from({ length: n }, (_, i) => i);
  const tris: Array<[number, number, number]> = [];
  let guard = n * n + 10;

  while (remaining.length > 3 && guard-- > 0) {
    let earFound = false;
    for (let i = 0; i < remaining.length; i++) {
      const prevIdx = remaining[(i - 1 + remaining.length) % remaining.length];
      const currIdx = remaining[i];
      const nextIdx = remaining[(i + 1) % remaining.length];

      const a = work2d[prevIdx];
      const b = work2d[currIdx];
      const c = work2d[nextIdx];
      if (cross2D(a, b, c) <= 1e-9) continue;

      let containsOther = false;
      for (let j = 0; j < remaining.length; j++) {
        const testIdx = remaining[j];
        if (testIdx === prevIdx || testIdx === currIdx || testIdx === nextIdx) continue;
        if (pointInTriangle2D(work2d[testIdx], a, b, c)) {
          containsOther = true;
          break;
        }
      }
      if (!containsOther) {
        tris.push([prevIdx, currIdx, nextIdx]);
        remaining.splice(i, 1);
        earFound = true;
        break;
      }
    }
    if (!earFound) break;
  }

  if (remaining.length === 3) {
    tris.push([remaining[0], remaining[1], remaining[2]]);
  } else if (remaining.length > 3) {
    for (let i = 1; i < remaining.length - 1; i++) {
      tris.push([remaining[0], remaining[i], remaining[i + 1]]);
    }
  }
  return tris;
}

export function buildBufferGeometryFromPolyMesh(mesh: PolyMeshData): {
  geometry: THREE.BufferGeometry;
  triToFaceId: number[];
} {
  const facesByMat = new Map<number, PolyFace[]>();
  for (const face of mesh.faces.values()) {
    if (isPolyFaceHidden(mesh, face)) continue;
    const list = facesByMat.get(face.materialIndex);
    if (list) list.push(face);
    else facesByMat.set(face.materialIndex, [face]);
  }

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const triToFaceId: number[] = [];
  const matIndices = Array.from(facesByMat.keys()).sort((a, b) => a - b);
  const groups: Array<{ start: number; count: number; materialIndex: number }> = [];

  for (const matIdx of matIndices) {
    const startVert = positions.length / 3;
    const faceList = facesByMat.get(matIdx)!;

    for (const face of faceList) {
      const pts: THREE.Vector3[] = [];
      const fUvs: THREE.Vector2[] = [];
      let valid = true;
      for (let i = 0; i < face.vertIds.length; i++) {
        const v = mesh.vertices.get(face.vertIds[i]);
        if (!v) {
          valid = false;
          break;
        }
        pts.push(v.pos);
        fUvs.push(face.uvs[i] ?? new THREE.Vector2(0, 0));
      }
      if (!valid || pts.length < 3) continue;

      const normal = getFaceNormal(mesh, face);
      const tris = triangulatePolygonIndices(pts, normal);

      for (const [ia, ib, ic] of tris) {
        const triPts = [pts[ia], pts[ib], pts[ic]];
        const triUvs = [fUvs[ia], fUvs[ib], fUvs[ic]];
        for (let k = 0; k < 3; k++) {
          positions.push(triPts[k].x, triPts[k].y, triPts[k].z);
          normals.push(normal.x, normal.y, normal.z);
          uvs.push(triUvs[k].x, triUvs[k].y);
        }
        triToFaceId.push(face.id);
      }
    }

    const vertCount = positions.length / 3 - startVert;
    if (vertCount > 0) {
      groups.push({ start: startVert, count: vertCount, materialIndex: matIdx });
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));

  if (groups.length > 1 || (groups.length === 1 && groups[0].materialIndex !== 0)) {
    for (const g of groups) {
      geometry.addGroup(g.start, g.count, g.materialIndex);
    }
  }

  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  geometry.userData.triToFaceId = triToFaceId;
  geometry.userData.seamEdges = Array.from(mesh.seamEdges);
  return { geometry, triToFaceId };
}
