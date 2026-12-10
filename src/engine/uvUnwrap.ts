import * as THREE from 'three';
import type {
  EditSelectionMode,
  PolyFace,
  PolyMeshData,
  UvPreviewPolygon,
} from '../types/editMode';
import {
  buildEdgeMap,
  edgeKey,
  getFaceCenter,
  getFaceNormal,
  parseEdgeKey,
} from './polyMesh';

export interface UvIslandFace {
  faceId: number;
  pts: THREE.Vector2[];
}

export interface UvUnwrapResult {
  islandCount: number;
  faceCount: number;
}

export function resolveUvTargetFaces(
  mesh: PolyMeshData,
  mode: EditSelectionMode,
  selVerts: Set<number>,
  selEdges: Set<string>,
  selFaces: Set<number>,
  selectedOnly: boolean
): { faceIds: Set<number>; hasSelection: boolean } {
  const selectedFaceIds = new Set<number>();
  if (mode === 'face') {
    for (const fid of selFaces) {
      if (mesh.faces.has(fid)) selectedFaceIds.add(fid);
    }
  } else if (mode === 'edge') {
    for (const f of mesh.faces.values()) {
      let allEdges = true;
      for (let i = 0; i < f.vertIds.length; i++) {
        if (!selEdges.has(edgeKey(f.vertIds[i], f.vertIds[(i + 1) % f.vertIds.length]))) {
          allEdges = false;
          break;
        }
      }
      if (allEdges) selectedFaceIds.add(f.id);
    }
  } else {
    for (const f of mesh.faces.values()) {
      if (f.vertIds.every((vid) => selVerts.has(vid))) selectedFaceIds.add(f.id);
    }
  }

  const hasSelection = selectedFaceIds.size > 0;
  if (selectedOnly && hasSelection) {
    return { faceIds: selectedFaceIds, hasSelection: true };
  }
  return {
    faceIds: new Set(mesh.faces.keys()),
    hasSelection,
  };
}

export function markSeamEdges(
  mesh: PolyMeshData,
  mode: EditSelectionMode,
  selVerts: Set<number>,
  selEdges: Set<string>,
  selFaces: Set<number>,
  mark: boolean
): number {
  const edgeMap = buildEdgeMap(mesh);
  const targets = new Set<string>();

  if (mode === 'edge') {
    for (const k of selEdges) {
      if (edgeMap.has(k)) targets.add(k);
    }
  } else if (mode === 'vertex') {
    for (const [k, e] of edgeMap) {
      if (selVerts.has(e.a) && selVerts.has(e.b)) targets.add(k);
    }
  } else {
    // Face mode: mark/clear boundary edges of the selected face region (or all edges of single face)
    const edgeCountInSel = new Map<string, number>();
    for (const fid of selFaces) {
      const f = mesh.faces.get(fid);
      if (!f) continue;
      for (let i = 0; i < f.vertIds.length; i++) {
        const k = edgeKey(f.vertIds[i], f.vertIds[(i + 1) % f.vertIds.length]);
        edgeCountInSel.set(k, (edgeCountInSel.get(k) ?? 0) + 1);
      }
    }
    for (const [k, count] of edgeCountInSel) {
      if (count === 1) targets.add(k);
    }
    if (targets.size === 0) {
      for (const k of edgeCountInSel.keys()) targets.add(k);
    }
  }

  let changed = 0;
  for (const k of targets) {
    if (mark) {
      if (!mesh.seamEdges.has(k)) {
        mesh.seamEdges.add(k);
        changed++;
      }
    } else if (mesh.seamEdges.delete(k)) {
      changed++;
    }
  }
  return changed;
}

function getFaceArea3D(mesh: PolyMeshData, face: PolyFace): number {
  if (face.vertIds.length < 3) return 0;
  const p0 = mesh.vertices.get(face.vertIds[0])?.pos;
  if (!p0) return 0;
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const cr = new THREE.Vector3();
  let area = 0;
  for (let i = 1; i < face.vertIds.length - 1; i++) {
    const p1 = mesh.vertices.get(face.vertIds[i])?.pos;
    const p2 = mesh.vertices.get(face.vertIds[i + 1])?.pos;
    if (!p1 || !p2) continue;
    e1.subVectors(p1, p0);
    e2.subVectors(p2, p0);
    cr.crossVectors(e1, e2);
    area += cr.length() * 0.5;
  }
  return area;
}

function buildPlaneFrame(normal: THREE.Vector3): { uAxis: THREE.Vector3; vAxis: THREE.Vector3 } {
  const n = normal.clone();
  if (n.lengthSq() < 1e-10) n.set(0, 1, 0);
  else n.normalize();
  const ref = Math.abs(n.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  const uAxis = new THREE.Vector3().crossVectors(ref, n).normalize();
  const vAxis = new THREE.Vector3().crossVectors(n, uAxis).normalize();
  return { uAxis, vAxis };
}

function rotateIslandToMinBox(faces: UvIslandFace[]): void {
  if (faces.length === 0) return;
  const allPts: THREE.Vector2[] = [];
  for (const f of faces) {
    for (const p of f.pts) allPts.push(p);
  }
  if (allPts.length < 3) return;

  let bestAngle = 0;
  let bestScore = Infinity;
  for (let s = 0; s < 18; s++) {
    const a = (s / 18) * (Math.PI * 0.5);
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of allPts) {
      const rx = p.x * cos - p.y * sin;
      const ry = p.x * sin + p.y * cos;
      if (rx < minX) minX = rx;
      if (rx > maxX) maxX = rx;
      if (ry < minY) minY = ry;
      if (ry > maxY) maxY = ry;
    }
    const w = maxX - minX;
    const h = maxY - minY;
    const score = w * h + Math.min(w, h) * 0.05;
    if (score < bestScore) {
      bestScore = score;
      bestAngle = a;
    }
  }

  if (Math.abs(bestAngle) > 1e-4) {
    const cos = Math.cos(bestAngle);
    const sin = Math.sin(bestAngle);
    for (const f of faces) {
      for (const p of f.pts) {
        const rx = p.x * cos - p.y * sin;
        const ry = p.x * sin + p.y * cos;
        p.set(rx, ry);
      }
    }
  }
}

interface PreparedIsland {
  faces: UvIslandFace[];
  w: number;
  h: number;
}

function tryShelfPack(
  items: PreparedIsland[],
  scale: number,
  margin: number,
  limitWidth: number,
  limitHeight: number
): Array<{ x: number; y: number }> | null {
  const placements: Array<{ x: number; y: number }> = new Array(items.length);
  let curX = margin;
  let curY = margin;
  let rowH = 0;

  for (let i = 0; i < items.length; i++) {
    const iw = items[i].w * scale;
    const ih = items[i].h * scale;
    if (iw + margin * 2 > limitWidth + 1e-6 || ih + margin * 2 > limitHeight + 1e-6) {
      return null;
    }
    if (curX + iw + margin > limitWidth + 1e-6) {
      curX = margin;
      curY += rowH + margin;
      rowH = 0;
    }
    if (curY + ih + margin > limitHeight + 1e-6) {
      return null;
    }
    placements[i] = { x: curX, y: curY };
    curX += iw + margin;
    if (ih > rowH) rowH = ih;
  }
  return placements;
}

export function packUvIslands(
  mesh: PolyMeshData,
  rawIslands: UvIslandFace[][],
  margin = 0.02,
  scaleToBounds = true
): number {
  const prepared: PreparedIsland[] = [];
  for (const islandFaces of rawIslands) {
    if (islandFaces.length === 0) continue;
    let minU = Infinity;
    let minV = Infinity;
    let maxU = -Infinity;
    let maxV = -Infinity;
    for (const f of islandFaces) {
      for (const p of f.pts) {
        if (p.x < minU) minU = p.x;
        if (p.y < minV) minV = p.y;
        if (p.x > maxU) maxU = p.x;
        if (p.y > maxV) maxV = p.y;
      }
    }
    for (const f of islandFaces) {
      for (const p of f.pts) {
        p.x -= minU;
        p.y -= minV;
      }
    }
    prepared.push({
      faces: islandFaces,
      w: Math.max(1e-4, maxU - minU),
      h: Math.max(1e-4, maxV - minV),
    });
  }

  if (prepared.length === 0) return 0;

  // Sort tallest first for compact shelf packing
  prepared.sort((a, b) => b.h - a.h || b.w - a.w);

  const safeMargin = THREE.MathUtils.clamp(margin, 0, 0.18);
  const packPad = safeMargin * 0.5;

  let chosenScale = 1;
  let chosenPlacements: Array<{ x: number; y: number }> | null = null;

  if (scaleToBounds) {
    let totalArea = 0;
    let maxDim = 1e-4;
    for (const it of prepared) {
      totalArea += it.w * it.h;
      maxDim = Math.max(maxDim, it.w, it.h);
    }
    const loStart = 1e-5;
    let hi = Math.min((1 - packPad * 2) / maxDim, Math.sqrt(1 / Math.max(totalArea, 1e-6)) * 1.35);
    let lo = loStart;

    for (let iter = 0; iter < 28; iter++) {
      const mid = (lo + hi) * 0.5;
      const attempt = tryShelfPack(prepared, mid, packPad, 1, 1);
      if (attempt) {
        lo = mid;
        chosenScale = mid;
        chosenPlacements = attempt;
      } else {
        hi = mid;
      }
    }

    if (!chosenPlacements) {
      chosenScale = lo;
      chosenPlacements = tryShelfPack(prepared, chosenScale, packPad, 1, 1);
    }
  } else {
    // Keep natural 1:1 scale, pack cleanly in grid/shelves normalized only by width/height if needed
    let curX = packPad;
    let curY = packPad;
    let rowH = 0;
    const maxRowW = Math.max(1, prepared.reduce((acc, p) => Math.max(acc, p.w + packPad * 2), 1) * Math.ceil(Math.sqrt(prepared.length)));
    chosenPlacements = [];
    for (const it of prepared) {
      if (curX + it.w + packPad > maxRowW && curX > packPad) {
        curX = packPad;
        curY += rowH + packPad;
        rowH = 0;
      }
      chosenPlacements.push({ x: curX, y: curY });
      curX += it.w + packPad;
      if (it.h > rowH) rowH = it.h;
    }
  }

  // Write final UVs onto PolyMeshData
  prepared.forEach((island, idx) => {
    const pos = chosenPlacements?.[idx] ?? { x: packPad, y: packPad };
    for (const item of island.faces) {
      const face = mesh.faces.get(item.faceId);
      if (!face) continue;
      face.uvs = item.pts.map((p) => {
        const u = pos.x + p.x * chosenScale;
        const v = pos.y + p.y * chosenScale;
        return scaleToBounds
          ? new THREE.Vector2(THREE.MathUtils.clamp(u, 0, 1), THREE.MathUtils.clamp(v, 0, 1))
          : new THREE.Vector2(u, v);
      });
    }
  });

  return prepared.length;
}

/* -------------------------------------------------------------------------- */
/* 1. Standard Unwrap (respects Seam edges + anti-overlap BFS chart unfold)   */
/* -------------------------------------------------------------------------- */

function trianglesOverlap2D(
  a0: THREE.Vector2,
  a1: THREE.Vector2,
  a2: THREE.Vector2,
  b0: THREE.Vector2,
  b1: THREE.Vector2,
  b2: THREE.Vector2
): boolean {
  const ca = new THREE.Vector2().addVectors(a0, a1).add(a2).multiplyScalar(1 / 3);
  const cb = new THREE.Vector2().addVectors(b0, b1).add(b2).multiplyScalar(1 / 3);
  const ra = Math.max(ca.distanceTo(a0), ca.distanceTo(a1), ca.distanceTo(a2));
  const rb = Math.max(cb.distanceTo(b0), cb.distanceTo(b1), cb.distanceTo(b2));
  return ca.distanceTo(cb) < (ra + rb) * 0.48;
}

export function uvUnwrapIslands(
  mesh: PolyMeshData,
  targetFaceIds: Set<number>,
  options: {
    method?: 'angle_based' | 'conformal';
    margin?: number;
  } = {}
): UvUnwrapResult {
  const margin = options.margin ?? 0.02;
  const edgeMap = buildEdgeMap(mesh);
  const remaining = new Set<number>(
    Array.from(targetFaceIds).filter((fid) => mesh.faces.has(fid))
  );
  if (remaining.size === 0) return { islandCount: 0, faceCount: 0 };

  // Build adjacency across non-seam shared edges
  const adj = new Map<number, Array<{ neighborId: number; a: number; b: number }>>();
  for (const [key, e] of edgeMap) {
    if (mesh.seamEdges.has(key)) continue;
    if (e.faces.length !== 2) continue;
    const f1 = e.faces[0].faceId;
    const f2 = e.faces[1].faceId;
    if (!remaining.has(f1) || !remaining.has(f2)) continue;
    if (!adj.has(f1)) adj.set(f1, []);
    if (!adj.has(f2)) adj.set(f2, []);
    adj.get(f1)!.push({ neighborId: f2, a: e.a, b: e.b });
    adj.get(f2)!.push({ neighborId: f1, a: e.a, b: e.b });
  }

  // Sort seed candidates largest area first
  const seedCandidates = Array.from(remaining).sort((idA, idB) => {
    const fA = mesh.faces.get(idA)!;
    const fB = mesh.faces.get(idB)!;
    return getFaceArea3D(mesh, fB) - getFaceArea3D(mesh, fA);
  });

  const islands: UvIslandFace[][] = [];
  const hasExplicitSeams = mesh.seamEdges.size > 0;

  for (const seedId of seedCandidates) {
    if (!remaining.has(seedId)) continue;

    const seedFace = mesh.faces.get(seedId)!;
    const seedNormal = getFaceNormal(mesh, seedFace);
    const seedOrigin = getFaceCenter(mesh, seedFace);
    const { uAxis, vAxis } = buildPlaneFrame(seedNormal);

    const placed2D = new Map<number, THREE.Vector2[]>();
    const placedCentroids: Array<{ center: THREE.Vector2; radius: number }> = [];

    const seedPts = seedFace.vertIds.map((vid) => {
      const rel = mesh.vertices.get(vid)!.pos.clone().sub(seedOrigin);
      return new THREE.Vector2(rel.dot(uAxis), rel.dot(vAxis));
    });
    placed2D.set(seedId, seedPts);
    remaining.delete(seedId);

    const sc = new THREE.Vector2();
    seedPts.forEach((p) => sc.add(p));
    sc.divideScalar(seedPts.length);
    const sr = seedPts.reduce((acc, p) => Math.max(acc, p.distanceTo(sc)), 0);
    placedCentroids.push({ center: sc, radius: sr });

    const queue: number[] = [seedId];

    while (queue.length > 0) {
      const curId = queue.shift()!;
      const curFace = mesh.faces.get(curId)!;
      const curPts = placed2D.get(curId)!;
      const neighbors = adj.get(curId) || [];

      for (const link of neighbors) {
        if (!remaining.has(link.neighborId)) continue;
        const nbFace = mesh.faces.get(link.neighborId)!;
        const nbNormal = getFaceNormal(mesh, nbFace);
        const nbOrigin = getFaceCenter(mesh, nbFace);
        const nbFrame = buildPlaneFrame(nbNormal);

        const nbLocalPts = nbFace.vertIds.map((vid) => {
          const rel = mesh.vertices.get(vid)!.pos.clone().sub(nbOrigin);
          return new THREE.Vector2(rel.dot(nbFrame.uAxis), rel.dot(nbFrame.vAxis));
        });

        const curIdxA = curFace.vertIds.indexOf(link.a);
        const curIdxB = curFace.vertIds.indexOf(link.b);
        const nbIdxA = nbFace.vertIds.indexOf(link.a);
        const nbIdxB = nbFace.vertIds.indexOf(link.b);
        if (curIdxA === -1 || curIdxB === -1 || nbIdxA === -1 || nbIdxB === -1) continue;

        const targetA = curPts[curIdxA];
        const targetB = curPts[curIdxB];
        const srcA = nbLocalPts[nbIdxA];
        const srcB = nbLocalPts[nbIdxB];

        const tVec = new THREE.Vector2().subVectors(targetB, targetA);
        const sVec = new THREE.Vector2().subVectors(srcB, srcA);
        if (tVec.lengthSq() < 1e-10 || sVec.lengthSq() < 1e-10) continue;

        const rotAngle = Math.atan2(tVec.y, tVec.x) - Math.atan2(sVec.y, sVec.x);
        const scale =
          options.method === 'conformal' ? tVec.length() / sVec.length() : 1;
        const cos = Math.cos(rotAngle) * scale;
        const sin = Math.sin(rotAngle) * scale;

        const transformed = nbLocalPts.map((p) => {
          const dx = p.x - srcA.x;
          const dy = p.y - srcA.y;
          return new THREE.Vector2(
            targetA.x + dx * cos - dy * sin,
            targetA.y + dx * sin + dy * cos
          );
        });

        // Compute new face center and check overlap guard when unfolding automatically without seams
        const nc = new THREE.Vector2();
        transformed.forEach((p) => nc.add(p));
        nc.divideScalar(transformed.length);
        const nr = transformed.reduce((acc, p) => Math.max(acc, p.distanceTo(nc)), 0);

        if (!hasExplicitSeams) {
          let overlaps = false;
          for (const existing of placedCentroids) {
            if (nc.distanceTo(existing.center) < (nr + existing.radius) * 0.52) {
              overlaps = true;
              break;
            }
          }
          // Also double check triangle overlap against nearby placed faces
          if (!overlaps && transformed.length >= 3 && curPts.length >= 3) {
            for (const [pid, pPts] of placed2D) {
              if (pid === curId || pPts.length < 3) continue;
              if (
                trianglesOverlap2D(
                  transformed[0],
                  transformed[1],
                  transformed[2],
                  pPts[0],
                  pPts[1],
                  pPts[2]
                )
              ) {
                overlaps = true;
                break;
              }
            }
          }
          if (overlaps) continue;
        }

        placed2D.set(link.neighborId, transformed);
        placedCentroids.push({ center: nc, radius: nr });
        remaining.delete(link.neighborId);
        queue.push(link.neighborId);
      }
    }

    const islandFaces: UvIslandFace[] = [];
    for (const [faceId, pts] of placed2D) {
      islandFaces.push({ faceId, pts });
    }
    rotateIslandToMinBox(islandFaces);
    islands.push(islandFaces);
  }

  const islandCount = packUvIslands(mesh, islands, margin, true);
  return { islandCount, faceCount: targetFaceIds.size };
}

/* -------------------------------------------------------------------------- */
/* 2. Smart UV Project (Blender-authentic angle limit + area weight + pack)   */
/* -------------------------------------------------------------------------- */

export function smartUvProject(
  mesh: PolyMeshData,
  targetFaceIds: Set<number>,
  options: {
    angleLimitDeg?: number;
    islandMargin?: number;
    areaWeight?: number;
    scaleToBounds?: boolean;
  } = {}
): UvUnwrapResult {
  const angleLimitDeg = THREE.MathUtils.clamp(options.angleLimitDeg ?? 66, 1, 89);
  const cosLimit = Math.cos(THREE.MathUtils.degToRad(angleLimitDeg));
  const margin = options.islandMargin ?? 0.02;
  const areaWeight = THREE.MathUtils.clamp(options.areaWeight ?? 0, 0, 1);
  const scaleToBounds = options.scaleToBounds ?? true;

  const edgeMap = buildEdgeMap(mesh);
  const remaining = new Set<number>(
    Array.from(targetFaceIds).filter((fid) => mesh.faces.has(fid))
  );
  if (remaining.size === 0) return { islandCount: 0, faceCount: 0 };

  const faceNormals = new Map<number, THREE.Vector3>();
  const faceAreas = new Map<number, number>();
  for (const fid of remaining) {
    const f = mesh.faces.get(fid)!;
    faceNormals.set(fid, getFaceNormal(mesh, f));
    faceAreas.set(fid, Math.max(1e-5, getFaceArea3D(mesh, f)));
  }

  // Adjacency across non-seam edges
  const adj = new Map<number, number[]>();
  for (const [key, e] of edgeMap) {
    if (mesh.seamEdges.has(key) || e.faces.length < 2) continue;
    for (let i = 0; i < e.faces.length; i++) {
      for (let j = i + 1; j < e.faces.length; j++) {
        const f1 = e.faces[i].faceId;
        const f2 = e.faces[j].faceId;
        if (!remaining.has(f1) || !remaining.has(f2)) continue;
        if (!adj.has(f1)) adj.set(f1, []);
        if (!adj.has(f2)) adj.set(f2, []);
        adj.get(f1)!.push(f2);
        adj.get(f2)!.push(f1);
      }
    }
  }

  const orderedSeeds = Array.from(remaining).sort(
    (a, b) => (faceAreas.get(b) ?? 0) - (faceAreas.get(a) ?? 0)
  );

  const rawIslands: UvIslandFace[][] = [];

  for (const seedId of orderedSeeds) {
    if (!remaining.has(seedId)) continue;
    remaining.delete(seedId);

    const islandFaceIds: number[] = [seedId];
    const seedNormal = faceNormals.get(seedId)!;
    const seedWeight = (1 - areaWeight) + areaWeight * (faceAreas.get(seedId) ?? 1);
    const accumNormal = seedNormal.clone().multiplyScalar(seedWeight);
    const avgNormal = seedNormal.clone();

    const queue: number[] = [seedId];
    while (queue.length > 0) {
      const curId = queue.shift()!;
      const nbs = adj.get(curId) || [];
      for (const nbId of nbs) {
        if (!remaining.has(nbId)) continue;
        const nbNorm = faceNormals.get(nbId)!;
        if (nbNorm.dot(avgNormal) >= cosLimit && nbNorm.dot(seedNormal) >= cosLimit * 0.85) {
          remaining.delete(nbId);
          islandFaceIds.push(nbId);
          queue.push(nbId);
          const w = (1 - areaWeight) + areaWeight * (faceAreas.get(nbId) ?? 1);
          accumNormal.addScaledVector(nbNorm, w);
          if (accumNormal.lengthSq() > 1e-10) {
            avgNormal.copy(accumNormal).normalize();
          }
        }
      }
    }

    const { uAxis, vAxis } = buildPlaneFrame(avgNormal);
    const islandFaces: UvIslandFace[] = [];
    for (const fid of islandFaceIds) {
      const f = mesh.faces.get(fid)!;
      const pts = f.vertIds.map((vid) => {
        const pos = mesh.vertices.get(vid)!.pos;
        return new THREE.Vector2(pos.dot(uAxis), pos.dot(vAxis));
      });
      islandFaces.push({ faceId: fid, pts });
    }
    rotateIslandToMinBox(islandFaces);
    rawIslands.push(islandFaces);
  }

  const islandCount = packUvIslands(mesh, rawIslands, margin, scaleToBounds);
  return { islandCount, faceCount: targetFaceIds.size };
}

/* -------------------------------------------------------------------------- */
/* 3. Cube / Cylinder / Sphere / View / Reset UV Projections                  */
/* -------------------------------------------------------------------------- */

export function cubeUvProjection(
  mesh: PolyMeshData,
  targetFaceIds: Set<number>,
  options: { cubeSize?: number; scaleToBounds?: boolean } = {}
): UvUnwrapResult {
  const cubeSize = Math.max(0.05, options.cubeSize ?? 1.0);
  const scaleToBounds = options.scaleToBounds ?? true;

  let minU = Infinity;
  let minV = Infinity;
  let maxU = -Infinity;
  let maxV = -Infinity;
  const projected: Array<{ faceId: number; pts: THREE.Vector2[] }> = [];

  for (const fid of targetFaceIds) {
    const face = mesh.faces.get(fid);
    if (!face) continue;
    const n = getFaceNormal(mesh, face);
    const ax = Math.abs(n.x);
    const ay = Math.abs(n.y);
    const az = Math.abs(n.z);

    const pts = face.vertIds.map((vid) => {
      const p = mesh.vertices.get(vid)!.pos;
      let u = 0;
      let v = 0;
      if (ay >= ax && ay >= az) {
        u = p.x / cubeSize + 0.5;
        v = p.z / cubeSize + 0.5;
      } else if (ax >= ay && ax >= az) {
        u = p.z / cubeSize + 0.5;
        v = p.y / cubeSize + 0.5;
      } else {
        u = p.x / cubeSize + 0.5;
        v = p.y / cubeSize + 0.5;
      }
      if (u < minU) minU = u;
      if (v < minV) minV = v;
      if (u > maxU) maxU = u;
      if (v > maxV) maxV = v;
      return new THREE.Vector2(u, v);
    });
    projected.push({ faceId: fid, pts });
  }

  const span = Math.max(1e-4, maxU - minU, maxV - minV);
  for (const item of projected) {
    const face = mesh.faces.get(item.faceId);
    if (!face) continue;
    face.uvs = item.pts.map((p) =>
      scaleToBounds
        ? new THREE.Vector2((p.x - minU) / span, (p.y - minV) / span)
        : p
    );
  }

  return { islandCount: 6, faceCount: projected.length };
}

function fixWrapSeamUvs(pts: THREE.Vector2[]): void {
  let minU = Infinity;
  let maxU = -Infinity;
  for (const p of pts) {
    if (p.x < minU) minU = p.x;
    if (p.x > maxU) maxU = p.x;
  }
  if (maxU - minU > 0.5) {
    for (const p of pts) {
      if (p.x < 0.5) p.x += 1;
    }
  }
}

export function cylinderUvProjection(
  mesh: PolyMeshData,
  targetFaceIds: Set<number>,
  options: { axis?: 'x' | 'y' | 'z' } = {}
): UvUnwrapResult {
  const axis = options.axis ?? 'y';
  const center = new THREE.Vector3();
  let minH = Infinity;
  let maxH = -Infinity;
  let vCount = 0;

  const usedVerts = new Set<number>();
  for (const fid of targetFaceIds) {
    const f = mesh.faces.get(fid);
    if (!f) continue;
    f.vertIds.forEach((v) => usedVerts.add(v));
  }
  for (const vid of usedVerts) {
    const p = mesh.vertices.get(vid)?.pos;
    if (!p) continue;
    center.add(p);
    const h = p[axis];
    if (h < minH) minH = h;
    if (h > maxH) maxH = h;
    vCount++;
  }
  if (vCount === 0) return { islandCount: 0, faceCount: 0 };
  center.divideScalar(vCount);
  const spanH = Math.max(1e-4, maxH - minH);

  let faceCount = 0;
  for (const fid of targetFaceIds) {
    const f = mesh.faces.get(fid);
    if (!f) continue;
    const pts = f.vertIds.map((vid) => {
      const p = mesh.vertices.get(vid)!.pos;
      const dx = p.x - center.x;
      const dy = p.y - center.y;
      const dz = p.z - center.z;
      let a = dx;
      let b = dz;
      let h = p.y;
      if (axis === 'x') {
        a = dz;
        b = dy;
        h = p.x;
      } else if (axis === 'z') {
        a = dx;
        b = dy;
        h = p.z;
      }
      const u = Math.atan2(a, b) / (Math.PI * 2) + 0.5;
      const v = (h - minH) / spanH;
      return new THREE.Vector2(u, v);
    });
    fixWrapSeamUvs(pts);
    f.uvs = pts;
    faceCount++;
  }
  return { islandCount: 1, faceCount };
}

export function sphereUvProjection(
  mesh: PolyMeshData,
  targetFaceIds: Set<number>,
  options: { axis?: 'x' | 'y' | 'z' } = {}
): UvUnwrapResult {
  const axis = options.axis ?? 'y';
  const center = new THREE.Vector3();
  const usedVerts = new Set<number>();
  for (const fid of targetFaceIds) {
    const f = mesh.faces.get(fid);
    if (!f) continue;
    f.vertIds.forEach((v) => usedVerts.add(v));
  }
  if (usedVerts.size === 0) return { islandCount: 0, faceCount: 0 };
  for (const vid of usedVerts) center.add(mesh.vertices.get(vid)!.pos);
  center.divideScalar(usedVerts.size);

  let faceCount = 0;
  const dir = new THREE.Vector3();
  for (const fid of targetFaceIds) {
    const f = mesh.faces.get(fid);
    if (!f) continue;
    const pts = f.vertIds.map((vid) => {
      dir.copy(mesh.vertices.get(vid)!.pos).sub(center);
      if (dir.lengthSq() < 1e-10) return new THREE.Vector2(0.5, 0.5);
      dir.normalize();
      let x = dir.x;
      let y = dir.y;
      let z = dir.z;
      if (axis === 'x') {
        x = dir.z;
        y = dir.x;
        z = dir.y;
      } else if (axis === 'z') {
        x = dir.x;
        y = dir.z;
        z = dir.y;
      }
      const u = Math.atan2(x, z) / (Math.PI * 2) + 0.5;
      const v = Math.asin(THREE.MathUtils.clamp(y, -1, 1)) / Math.PI + 0.5;
      return new THREE.Vector2(u, v);
    });
    fixWrapSeamUvs(pts);
    f.uvs = pts;
    faceCount++;
  }
  return { islandCount: 1, faceCount };
}

export function projectFromViewUv(
  mesh: PolyMeshData,
  targetFaceIds: Set<number>,
  meshMatrixWorld: THREE.Matrix4,
  cameraProjectionViewMatrix: THREE.Matrix4,
  scaleToBounds = false
): UvUnwrapResult {
  const mat = new THREE.Matrix4().multiplyMatrices(cameraProjectionViewMatrix, meshMatrixWorld);
  const tmp = new THREE.Vector3();
  const projected: Array<{ faceId: number; pts: THREE.Vector2[] }> = [];
  let minU = Infinity;
  let minV = Infinity;
  let maxU = -Infinity;
  let maxV = -Infinity;

  for (const fid of targetFaceIds) {
    const f = mesh.faces.get(fid);
    if (!f) continue;
    const pts = f.vertIds.map((vid) => {
      tmp.copy(mesh.vertices.get(vid)!.pos).applyMatrix4(mat);
      const u = tmp.x * 0.5 + 0.5;
      const v = tmp.y * 0.5 + 0.5;
      if (u < minU) minU = u;
      if (v < minV) minV = v;
      if (u > maxU) maxU = u;
      if (v > maxV) maxV = v;
      return new THREE.Vector2(u, v);
    });
    projected.push({ faceId: fid, pts });
  }

  const spanU = Math.max(1e-4, maxU - minU);
  const spanV = Math.max(1e-4, maxV - minV);
  for (const item of projected) {
    const f = mesh.faces.get(item.faceId);
    if (!f) continue;
    f.uvs = item.pts.map((p) =>
      scaleToBounds
        ? new THREE.Vector2((p.x - minU) / spanU, (p.y - minV) / spanV)
        : p
    );
  }
  return { islandCount: 1, faceCount: projected.length };
}

export function resetUvFaces(mesh: PolyMeshData, targetFaceIds: Set<number>): UvUnwrapResult {
  let faceCount = 0;
  for (const fid of targetFaceIds) {
    const f = mesh.faces.get(fid);
    if (!f) continue;
    const n = f.vertIds.length;
    if (n === 4) {
      f.uvs = [
        new THREE.Vector2(0, 0),
        new THREE.Vector2(1, 0),
        new THREE.Vector2(1, 1),
        new THREE.Vector2(0, 1),
      ];
    } else if (n === 3) {
      f.uvs = [
        new THREE.Vector2(0, 0),
        new THREE.Vector2(1, 0),
        new THREE.Vector2(0.5, 1),
      ];
    } else {
      f.uvs = f.vertIds.map((_, i) => {
        const a = (i / n) * Math.PI * 2;
        return new THREE.Vector2(0.5 + 0.5 * Math.cos(a), 0.5 + 0.5 * Math.sin(a));
      });
    }
    faceCount++;
  }
  return { islandCount: faceCount, faceCount };
}

export function buildUvPreviewPolygons(
  mesh: PolyMeshData,
  selectedFaceIds: Set<number>
): UvPreviewPolygon[] {
  const result: UvPreviewPolygon[] = [];
  for (const face of mesh.faces.values()) {
    if (result.length >= 250) break;
    result.push({
      id: face.id,
      selected: selectedFaceIds.has(face.id),
      pts: face.uvs.map((uv) => ({ u: uv.x, v: uv.y })),
    });
  }
  return result;
}
