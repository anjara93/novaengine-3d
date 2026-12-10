import * as THREE from 'three';
import type {
  EditSelectionMode,
  KnifeCutPoint,
  PolyMeshData,
} from '../types/editMode';
import {
  buildEdgeMap,
  edgeKey,
  getFaceCenter,
  getFaceNormal,
  isPolyFaceHidden,
  triangulatePolygonIndices,
} from './polyMesh';

function createSquareDotTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 16;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, 16, 16);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(2, 2, 12, 12);
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return tex;
}

const _raycaster = new THREE.Raycaster();
const _ndc = new THREE.Vector2();
const _worldPos = new THREE.Vector3();
const _worldQuat = new THREE.Quaternion();
const _worldScale = new THREE.Vector3();
const _tmpA = new THREE.Vector3();
const _tmpB = new THREE.Vector3();
const _projA = new THREE.Vector3();
const _projB = new THREE.Vector3();
const _camLocal = new THREE.Vector3();

function distPointToSegment2D(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): { dist: number; t: number } {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) {
    return { dist: Math.hypot(px - x1, py - y1), t: 0 };
  }
  const t = THREE.MathUtils.clamp(((px - x1) * dx + (py - y1) * dy) / lenSq, 0, 1);
  const cx = x1 + dx * t;
  const cy = y1 + dy * t;
  return { dist: Math.hypot(px - cx, py - cy), t };
}

export class EditModeVisuals {
  public root: THREE.Group;
  public editPivot: THREE.Group;

  private dotTexture: THREE.CanvasTexture;
  private unselectedEdges: THREE.LineSegments;
  private seamEdgesLines: THREE.LineSegments;
  private selectedEdges: THREE.LineSegments;
  private selectedFacesMesh: THREE.Mesh;
  private faceCenterDots: THREE.Points;
  private vertexPoints: THREE.Points;
  private previewLines: THREE.LineSegments;
  private snapMarker: THREE.Mesh;

  constructor(editorOnlyGroup: THREE.Group) {
    this.root = new THREE.Group();
    this.root.visible = false;
    this.root.userData.editorOnly = true;
    editorOnlyGroup.add(this.root);

    this.editPivot = new THREE.Group();
    this.editPivot.userData.editorOnly = true;
    editorOnlyGroup.add(this.editPivot);

    this.dotTexture = createSquareDotTexture();

    this.unselectedEdges = new THREE.LineSegments(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({
        color: 0x0f172a,
        transparent: true,
        opacity: 0.72,
        depthTest: true,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
    );
    this.unselectedEdges.userData.editorOnly = true;
    this.unselectedEdges.renderOrder = 950;
    this.unselectedEdges.frustumCulled = false;

    this.seamEdgesLines = new THREE.LineSegments(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({
        color: 0xff3355,
        transparent: true,
        opacity: 0.96,
        depthTest: true,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      })
    );
    this.seamEdgesLines.userData.editorOnly = true;
    this.seamEdgesLines.renderOrder = 958;
    this.seamEdgesLines.frustumCulled = false;

    this.selectedEdges = new THREE.LineSegments(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({
        color: 0xff8c1a,
        transparent: true,
        opacity: 0.98,
        depthTest: true,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      })
    );
    this.selectedEdges.userData.editorOnly = true;
    this.selectedEdges.renderOrder = 960;
    this.selectedEdges.frustumCulled = false;

    this.selectedFacesMesh = new THREE.Mesh(
      new THREE.BufferGeometry(),
      new THREE.MeshBasicMaterial({
        color: 0xff8c1a,
        transparent: true,
        opacity: 0.34,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      })
    );
    this.selectedFacesMesh.userData.editorOnly = true;
    this.selectedFacesMesh.renderOrder = 955;
    this.selectedFacesMesh.frustumCulled = false;

    this.faceCenterDots = new THREE.Points(
      new THREE.BufferGeometry(),
      new THREE.PointsMaterial({
        size: 7,
        sizeAttenuation: false,
        map: this.dotTexture,
        vertexColors: true,
        transparent: true,
        alphaTest: 0.2,
        depthTest: true,
      })
    );
    this.faceCenterDots.userData.editorOnly = true;
    this.faceCenterDots.renderOrder = 965;
    this.faceCenterDots.frustumCulled = false;

    this.vertexPoints = new THREE.Points(
      new THREE.BufferGeometry(),
      new THREE.PointsMaterial({
        size: 9,
        sizeAttenuation: false,
        map: this.dotTexture,
        vertexColors: true,
        transparent: true,
        alphaTest: 0.2,
        depthTest: true,
      })
    );
    this.vertexPoints.userData.editorOnly = true;
    this.vertexPoints.renderOrder = 970;
    this.vertexPoints.frustumCulled = false;

    this.previewLines = new THREE.LineSegments(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.98,
        depthTest: false,
      })
    );
    this.previewLines.userData.editorOnly = true;
    this.previewLines.renderOrder = 985;
    this.previewLines.frustumCulled = false;
    this.previewLines.visible = false;

    this.snapMarker = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.055, 0),
      new THREE.MeshBasicMaterial({
        color: 0x34d399,
        depthTest: false,
        transparent: true,
        opacity: 0.95,
      })
    );
    this.snapMarker.userData.editorOnly = true;
    this.snapMarker.renderOrder = 990;
    this.snapMarker.visible = false;

    this.root.add(
      this.selectedFacesMesh,
      this.unselectedEdges,
      this.seamEdgesLines,
      this.selectedEdges,
      this.faceCenterDots,
      this.vertexPoints,
      this.previewLines,
      this.snapMarker
    );
  }

  public syncTransform(targetMesh: THREE.Mesh): void {
    targetMesh.updateMatrixWorld(true);
    targetMesh.matrixWorld.decompose(_worldPos, _worldQuat, _worldScale);
    this.root.position.copy(_worldPos);
    this.root.quaternion.copy(_worldQuat);
    this.root.scale.copy(_worldScale);
    this.root.updateMatrixWorld(true);
  }

  public setVisible(visible: boolean): void {
    this.root.visible = visible;
    if (!visible) {
      this.previewLines.visible = false;
      this.snapMarker.visible = false;
    }
  }

  public rebuildOverlays(
    polyMesh: PolyMeshData,
    mode: EditSelectionMode,
    selVerts: Set<number>,
    selEdges: Set<string>,
    selFaces: Set<number>,
    activeVertId: number | null,
    xray: boolean
  ): void {
    // Update depthTest for X-Ray mode
    (this.unselectedEdges.material as THREE.LineBasicMaterial).depthTest = !xray;
    (this.seamEdgesLines.material as THREE.LineBasicMaterial).depthTest = !xray;
    (this.selectedEdges.material as THREE.LineBasicMaterial).depthTest = !xray;
    (this.selectedFacesMesh.material as THREE.MeshBasicMaterial).depthTest = !xray;
    (this.faceCenterDots.material as THREE.PointsMaterial).depthTest = !xray;
    (this.vertexPoints.material as THREE.PointsMaterial).depthTest = !xray;

    // 1. Visibility helper for hidden faces / vertices
    const visibleVerts = new Set<number>();
    const hasHidden =
      (polyMesh.hiddenFaces?.size ?? 0) > 0 || (polyMesh.hiddenVerts?.size ?? 0) > 0;
    const vertHasAnyFace = new Set<number>();
    for (const face of polyMesh.faces.values()) {
      for (const vid of face.vertIds) vertHasAnyFace.add(vid);
      if (!isPolyFaceHidden(polyMesh, face)) {
        for (const vid of face.vertIds) visibleVerts.add(vid);
      }
    }
    for (const v of polyMesh.vertices.values()) {
      if (!vertHasAnyFace.has(v.id) && !polyMesh.hiddenVerts?.has(v.id)) {
        visibleVerts.add(v.id);
      }
    }

    // 2. Edges
    const edgeMap = buildEdgeMap(polyMesh);
    const unselEdgePos: number[] = [];
    const seamEdgePos: number[] = [];
    const selEdgePos: number[] = [];

    for (const [key, e] of edgeMap) {
      if (hasHidden) {
        if (polyMesh.hiddenVerts?.has(e.a) || polyMesh.hiddenVerts?.has(e.b)) continue;
        if (e.faces.length > 0 && e.faces.every((fr) => {
          const f = polyMesh.faces.get(fr.faceId);
          return !f || isPolyFaceHidden(polyMesh, f);
        })) {
          continue;
        }
      }
      const pa = polyMesh.vertices.get(e.a)?.pos;
      const pb = polyMesh.vertices.get(e.b)?.pos;
      if (!pa || !pb) continue;

      let isSel = false;
      if (mode === 'edge') {
        isSel = selEdges.has(key);
      } else if (mode === 'vertex') {
        isSel = selVerts.has(e.a) && selVerts.has(e.b);
      } else {
        isSel = e.faces.some((fr) => {
          const f = polyMesh.faces.get(fr.faceId);
          return Boolean(f && !isPolyFaceHidden(polyMesh, f) && selFaces.has(fr.faceId));
        });
      }

      if (polyMesh.seamEdges.has(key)) {
        seamEdgePos.push(pa.x, pa.y, pa.z, pb.x, pb.y, pb.z);
      }
      const targetArr = isSel ? selEdgePos : unselEdgePos;
      targetArr.push(pa.x, pa.y, pa.z, pb.x, pb.y, pb.z);
    }

    this.unselectedEdges.geometry.dispose();
    this.unselectedEdges.geometry = new THREE.BufferGeometry();
    this.unselectedEdges.geometry.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(unselEdgePos, 3)
    );

    this.seamEdgesLines.geometry.dispose();
    this.seamEdgesLines.geometry = new THREE.BufferGeometry();
    this.seamEdgesLines.geometry.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(seamEdgePos, 3)
    );

    this.selectedEdges.geometry.dispose();
    this.selectedEdges.geometry = new THREE.BufferGeometry();
    this.selectedEdges.geometry.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(selEdgePos, 3)
    );

    // 3. Selected Faces Overlay
    const facePos: number[] = [];
    const faceDotPos: number[] = [];
    const faceDotCol: number[] = [];

    for (const face of polyMesh.faces.values()) {
      if (isPolyFaceHidden(polyMesh, face)) continue;
      const isFaceSel =
        mode === 'face'
          ? selFaces.has(face.id)
          : mode === 'edge'
          ? (() => {
              for (let i = 0; i < face.vertIds.length; i++) {
                if (!selEdges.has(edgeKey(face.vertIds[i], face.vertIds[(i + 1) % face.vertIds.length]))) {
                  return false;
                }
              }
              return true;
            })()
          : face.vertIds.every((v) => selVerts.has(v));

      const normal = getFaceNormal(polyMesh, face);
      if (isFaceSel) {
        const pts = face.vertIds
          .map((vid) => polyMesh.vertices.get(vid)?.pos)
          .filter((p): p is THREE.Vector3 => Boolean(p));
        if (pts.length >= 3) {
          const tris = triangulatePolygonIndices(pts, normal);
          for (const [ia, ib, ic] of tris) {
            const p0 = pts[ia];
            const p1 = pts[ib];
            const p2 = pts[ic];
            facePos.push(
              p0.x + normal.x * 0.002,
              p0.y + normal.y * 0.002,
              p0.z + normal.z * 0.002,
              p1.x + normal.x * 0.002,
              p1.y + normal.y * 0.002,
              p1.z + normal.z * 0.002,
              p2.x + normal.x * 0.002,
              p2.y + normal.y * 0.002,
              p2.z + normal.z * 0.002
            );
          }
        }
      }

      if (mode === 'face') {
        const center = getFaceCenter(polyMesh, face);
        faceDotPos.push(
          center.x + normal.x * 0.004,
          center.y + normal.y * 0.004,
          center.z + normal.z * 0.004
        );
        if (isFaceSel) {
          faceDotCol.push(1.0, 0.58, 0.12);
        } else {
          faceDotCol.push(0.55, 0.6, 0.68);
        }
      }
    }

    this.selectedFacesMesh.geometry.dispose();
    this.selectedFacesMesh.geometry = new THREE.BufferGeometry();
    this.selectedFacesMesh.geometry.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(facePos, 3)
    );

    this.faceCenterDots.visible = mode === 'face';
    this.faceCenterDots.geometry.dispose();
    this.faceCenterDots.geometry = new THREE.BufferGeometry();
    this.faceCenterDots.geometry.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(faceDotPos, 3)
    );
    this.faceCenterDots.geometry.setAttribute(
      'color',
      new THREE.Float32BufferAttribute(faceDotCol, 3)
    );

    // 4. Vertices (always visible in Vertex mode; hidden if in hiddenVerts or only on hidden faces)
    this.vertexPoints.visible = mode === 'vertex';
    if (mode === 'vertex') {
      const vPos: number[] = [];
      const vCol: number[] = [];
      for (const v of polyMesh.vertices.values()) {
        if (hasHidden && !visibleVerts.has(v.id)) continue;
        vPos.push(v.pos.x, v.pos.y, v.pos.z);
        if (v.id === activeVertId && selVerts.has(v.id)) {
          vCol.push(1.0, 1.0, 1.0);
        } else if (selVerts.has(v.id)) {
          vCol.push(1.0, 0.55, 0.1);
        } else {
          vCol.push(0.52, 0.56, 0.64);
        }
      }
      this.vertexPoints.geometry.dispose();
      this.vertexPoints.geometry = new THREE.BufferGeometry();
      this.vertexPoints.geometry.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(vPos, 3)
      );
      this.vertexPoints.geometry.setAttribute(
        'color',
        new THREE.Float32BufferAttribute(vCol, 3)
      );
    }
  }

  public setPreviewLines(localSegmentPoints: THREE.Vector3[], colorHex = 0x38bdf8): void {
    if (localSegmentPoints.length < 2) {
      this.previewLines.visible = false;
      return;
    }
    this.previewLines.visible = true;
    (this.previewLines.material as THREE.LineBasicMaterial).color.setHex(colorHex);
    this.previewLines.geometry.dispose();
    this.previewLines.geometry = new THREE.BufferGeometry().setFromPoints(localSegmentPoints);
  }

  public setSnapMarker(localPos: THREE.Vector3 | null, colorHex = 0x34d399): void {
    if (!localPos) {
      this.snapMarker.visible = false;
      return;
    }
    this.snapMarker.visible = true;
    this.snapMarker.position.copy(localPos);
    (this.snapMarker.material as THREE.MeshBasicMaterial).color.setHex(colorHex);
  }

  public dispose(): void {
    this.dotTexture.dispose();
    this.unselectedEdges.geometry.dispose();
    (this.unselectedEdges.material as THREE.Material).dispose();
    this.seamEdgesLines.geometry.dispose();
    (this.seamEdgesLines.material as THREE.Material).dispose();
    this.selectedEdges.geometry.dispose();
    (this.selectedEdges.material as THREE.Material).dispose();
    this.selectedFacesMesh.geometry.dispose();
    (this.selectedFacesMesh.material as THREE.Material).dispose();
    this.faceCenterDots.geometry.dispose();
    (this.faceCenterDots.material as THREE.Material).dispose();
    this.vertexPoints.geometry.dispose();
    (this.vertexPoints.material as THREE.Material).dispose();
    this.previewLines.geometry.dispose();
    (this.previewLines.material as THREE.Material).dispose();
    this.snapMarker.geometry.dispose();
    (this.snapMarker.material as THREE.Material).dispose();
    this.root.parent?.remove(this.root);
    this.editPivot.parent?.remove(this.editPivot);
  }
}

/* -------------------------------------------------------------------------- */
/* Raycasting & Picking for Vertices, Edges, Faces, Loop Cut, Knife           */
/* -------------------------------------------------------------------------- */

export function pickEditElement(params: {
  clientX: number;
  clientY: number;
  renderer: THREE.WebGLRenderer;
  camera: THREE.Camera;
  targetMesh: THREE.Mesh;
  polyMesh: PolyMeshData;
  mode: EditSelectionMode;
  xray: boolean;
}): { vertId?: number; edgeKey?: string; faceId?: number } {
  const { clientX, clientY, renderer, camera, targetMesh, polyMesh, mode, xray } = params;
  const rect = renderer.domElement.getBoundingClientRect();
  const mx = clientX - rect.left;
  const my = clientY - rect.top;
  _ndc.x = (mx / rect.width) * 2 - 1;
  _ndc.y = -(my / rect.height) * 2 + 1;

  targetMesh.updateMatrixWorld(true);
  _raycaster.setFromCamera(_ndc, camera);
  const hits = _raycaster.intersectObject(targetMesh, false);
  const firstHit = hits[0] ?? null;
  const maxSurfaceDist = firstHit ? firstHit.distance + 0.08 : Infinity;

  const hasHidden =
    (polyMesh.hiddenFaces?.size ?? 0) > 0 || (polyMesh.hiddenVerts?.size ?? 0) > 0;
  const isVertVisible = (vid: number): boolean => {
    if (!hasHidden) return true;
    if (polyMesh.hiddenVerts?.has(vid)) return false;
    let hasFace = false;
    for (const face of polyMesh.faces.values()) {
      if (face.vertIds.includes(vid)) {
        hasFace = true;
        if (!isPolyFaceHidden(polyMesh, face)) return true;
      }
    }
    return !hasFace;
  };

  if (mode === 'face') {
    if (firstHit && firstHit.faceIndex !== undefined && firstHit.faceIndex !== null) {
      const triToFaceId = targetMesh.geometry.userData.triToFaceId as number[] | undefined;
      const fid = triToFaceId?.[firstHit.faceIndex];
      const f = fid !== undefined ? polyMesh.faces.get(fid) : undefined;
      if (f && !isPolyFaceHidden(polyMesh, f)) {
        return { faceId: fid };
      }
    }
    if (xray) {
      let bestFid: number | undefined;
      let bestDist = 28;
      for (const face of polyMesh.faces.values()) {
        if (isPolyFaceHidden(polyMesh, face)) continue;
        const c = getFaceCenter(polyMesh, face).applyMatrix4(targetMesh.matrixWorld);
        _projA.copy(c).project(camera);
        if (_projA.z < -1 || _projA.z > 1) continue;
        const sx = (_projA.x * 0.5 + 0.5) * rect.width;
        const sy = (-_projA.y * 0.5 + 0.5) * rect.height;
        const d = Math.hypot(mx - sx, my - sy);
        if (d < bestDist) {
          bestDist = d;
          bestFid = face.id;
        }
      }
      return { faceId: bestFid };
    }
    return {};
  }

  if (mode === 'vertex') {
    let bestVid: number | undefined;
    let bestScore = Infinity;
    const hitRadiusPx = 15;

    for (const v of polyMesh.vertices.values()) {
      if (!isVertVisible(v.id)) continue;
      _tmpA.copy(v.pos).applyMatrix4(targetMesh.matrixWorld);
      const camDist = _tmpA.distanceTo(camera.position);
      if (!xray && camDist > maxSurfaceDist) continue;
      _projA.copy(_tmpA).project(camera);
      if (_projA.z < -1 || _projA.z > 1) continue;
      const sx = (_projA.x * 0.5 + 0.5) * rect.width;
      const sy = (-_projA.y * 0.5 + 0.5) * rect.height;
      const pxDist = Math.hypot(mx - sx, my - sy);
      if (pxDist <= hitRadiusPx) {
        const score = pxDist + camDist * 0.01;
        if (score < bestScore) {
          bestScore = score;
          bestVid = v.id;
        }
      }
    }
    return { vertId: bestVid };
  }

  // Edge mode
  const edgeMap = buildEdgeMap(polyMesh);
  let bestKey: string | undefined;
  let bestScore = Infinity;
  const hitRadiusPx = 13;

  for (const [key, e] of edgeMap) {
    if (hasHidden) {
      if (polyMesh.hiddenVerts?.has(e.a) || polyMesh.hiddenVerts?.has(e.b)) continue;
      if (
        e.faces.length > 0 &&
        e.faces.every((fr) => {
          const f = polyMesh.faces.get(fr.faceId);
          return !f || isPolyFaceHidden(polyMesh, f);
        })
      ) {
        continue;
      }
    }
    const va = polyMesh.vertices.get(e.a);
    const vb = polyMesh.vertices.get(e.b);
    if (!va || !vb) continue;

    _tmpA.copy(va.pos).applyMatrix4(targetMesh.matrixWorld);
    _tmpB.copy(vb.pos).applyMatrix4(targetMesh.matrixWorld);

    _projA.copy(_tmpA).project(camera);
    _projB.copy(_tmpB).project(camera);
    if (_projA.z > 1 && _projB.z > 1) continue;

    const ax = (_projA.x * 0.5 + 0.5) * rect.width;
    const ay = (-_projA.y * 0.5 + 0.5) * rect.height;
    const bx = (_projB.x * 0.5 + 0.5) * rect.width;
    const by = (-_projB.y * 0.5 + 0.5) * rect.height;

    const { dist, t } = distPointToSegment2D(mx, my, ax, ay, bx, by);
    if (dist <= hitRadiusPx) {
      const worldMid = _tmpA.clone().lerp(_tmpB, t);
      const camDist = worldMid.distanceTo(camera.position);
      if (!xray && camDist > maxSurfaceDist + 0.08) continue;
      const score = dist + camDist * 0.01;
      if (score < bestScore) {
        bestScore = score;
        bestKey = key;
      }
    }
  }

  return { edgeKey: bestKey };
}

export function pickLoopCutEdge(params: {
  clientX: number;
  clientY: number;
  renderer: THREE.WebGLRenderer;
  camera: THREE.Camera;
  targetMesh: THREE.Mesh;
  polyMesh: PolyMeshData;
}): { edgeKey: string; faceId: number; slideT: number } | null {
  const { clientX, clientY, renderer, camera, targetMesh, polyMesh } = params;
  const rect = renderer.domElement.getBoundingClientRect();
  const mx = clientX - rect.left;
  const my = clientY - rect.top;
  _ndc.x = (mx / rect.width) * 2 - 1;
  _ndc.y = -(my / rect.height) * 2 + 1;

  targetMesh.updateMatrixWorld(true);
  _raycaster.setFromCamera(_ndc, camera);
  const hits = _raycaster.intersectObject(targetMesh, false);
  const firstHit = hits[0] ?? null;

  if (firstHit && firstHit.faceIndex !== undefined && firstHit.faceIndex !== null) {
    const triToFaceId = targetMesh.geometry.userData.triToFaceId as number[] | undefined;
    const fid = triToFaceId?.[firstHit.faceIndex];
    const face = fid !== undefined ? polyMesh.faces.get(fid) : undefined;
    if (face && face.vertIds.length === 4 && !isPolyFaceHidden(polyMesh, face)) {
      const localHit = targetMesh.worldToLocal(firstHit.point.clone());
      let bestKey: string | null = null;
      let bestDist = Infinity;

      for (let i = 0; i < 4; i++) {
        const a = face.vertIds[i];
        const b = face.vertIds[(i + 1) % 4];
        const pa = polyMesh.vertices.get(a)?.pos;
        const pb = polyMesh.vertices.get(b)?.pos;
        if (!pa || !pb) continue;
        const line = new THREE.Line3(pa, pb);
        const closest = new THREE.Vector3();
        line.closestPointToPoint(localHit, true, closest);
        const d = closest.distanceTo(localHit);
        if (d < bestDist) {
          bestDist = d;
          bestKey = edgeKey(a, b);
        }
      }

      if (bestKey) {
        return { edgeKey: bestKey, faceId: face.id, slideT: 0.5 };
      }
    }
  }

  // Screen-space fallback near silhouette / edges of visible quad faces
  const edgeMap = buildEdgeMap(polyMesh);
  const maxSurfaceDist = firstHit ? firstHit.distance + 0.12 : Infinity;
  let bestKey: string | null = null;
  let bestFaceId: number | null = null;
  let bestScore = Infinity;

  for (const [key, e] of edgeMap) {
    const quadFaceRef = e.faces.find((fr) => {
      const f = polyMesh.faces.get(fr.faceId);
      return Boolean(f && f.vertIds.length === 4 && !isPolyFaceHidden(polyMesh, f));
    });
    if (!quadFaceRef) continue;
    const va = polyMesh.vertices.get(e.a);
    const vb = polyMesh.vertices.get(e.b);
    if (!va || !vb) continue;

    _tmpA.copy(va.pos).applyMatrix4(targetMesh.matrixWorld);
    _tmpB.copy(vb.pos).applyMatrix4(targetMesh.matrixWorld);
    _projA.copy(_tmpA).project(camera);
    _projB.copy(_tmpB).project(camera);
    if (_projA.z > 1 && _projB.z > 1) continue;

    const ax = (_projA.x * 0.5 + 0.5) * rect.width;
    const ay = (-_projA.y * 0.5 + 0.5) * rect.height;
    const bx = (_projB.x * 0.5 + 0.5) * rect.width;
    const by = (-_projB.y * 0.5 + 0.5) * rect.height;

    const { dist, t } = distPointToSegment2D(mx, my, ax, ay, bx, by);
    if (dist <= 18) {
      const worldMid = _tmpA.clone().lerp(_tmpB, t);
      const camDist = worldMid.distanceTo(camera.position);
      if (firstHit && camDist > maxSurfaceDist) continue;
      const score = dist + camDist * 0.01;
      if (score < bestScore) {
        bestScore = score;
        bestKey = key;
        bestFaceId = quadFaceRef.faceId;
      }
    }
  }

  return bestKey && bestFaceId !== null ? { edgeKey: bestKey, faceId: bestFaceId, slideT: 0.5 } : null;
}

export function pickKnifeSnapPoint(params: {
  clientX: number;
  clientY: number;
  renderer: THREE.WebGLRenderer;
  camera: THREE.Camera;
  targetMesh: THREE.Mesh;
  polyMesh: PolyMeshData;
}): KnifeCutPoint | null {
  const { clientX, clientY, renderer, camera, targetMesh, polyMesh } = params;
  const rect = renderer.domElement.getBoundingClientRect();
  const mx = clientX - rect.left;
  const my = clientY - rect.top;
  _ndc.x = (mx / rect.width) * 2 - 1;
  _ndc.y = -(my / rect.height) * 2 + 1;

  targetMesh.updateMatrixWorld(true);
  _raycaster.setFromCamera(_ndc, camera);
  const hits = _raycaster.intersectObject(targetMesh, false);
  if (hits.length === 0) return null;

  const hit = hits[0];
  const worldHit = hit.point.clone();
  const localHit = targetMesh.worldToLocal(worldHit.clone());
  const triToFaceId = targetMesh.geometry.userData.triToFaceId as number[] | undefined;
  const fid =
    hit.faceIndex !== undefined && hit.faceIndex !== null
      ? triToFaceId?.[hit.faceIndex]
      : undefined;

  // Check snap to vertices of hit face (or nearby vertices)
  let bestVertId: number | undefined;
  let bestVertDist = 14;
  for (const v of polyMesh.vertices.values()) {
    _tmpA.copy(v.pos).applyMatrix4(targetMesh.matrixWorld);
    if (_tmpA.distanceTo(worldHit) > 0.8 && _tmpA.distanceTo(camera.position) > hit.distance + 0.1) continue;
    _projA.copy(_tmpA).project(camera);
    const sx = (_projA.x * 0.5 + 0.5) * rect.width;
    const sy = (-_projA.y * 0.5 + 0.5) * rect.height;
    const d = Math.hypot(mx - sx, my - sy);
    if (d < bestVertDist) {
      bestVertDist = d;
      bestVertId = v.id;
    }
  }
  if (bestVertId !== undefined) {
    const lp = polyMesh.vertices.get(bestVertId)!.pos.clone();
    return {
      localPos: lp,
      worldPos: lp.clone().applyMatrix4(targetMesh.matrixWorld),
      snapKind: 'vertex',
      vertId: bestVertId,
      faceId: fid,
    };
  }

  // Check snap to edges of hit face (or all front edges)
  const edgeMap = buildEdgeMap(polyMesh);
  let bestEdgeKey: string | undefined;
  let bestEdgeT = 0.5;
  let bestEdgeDist = 12;
  let bestEdgeLocalPos: THREE.Vector3 | undefined;

  for (const [key, e] of edgeMap) {
    const va = polyMesh.vertices.get(e.a);
    const vb = polyMesh.vertices.get(e.b);
    if (!va || !vb) continue;
    _tmpA.copy(va.pos).applyMatrix4(targetMesh.matrixWorld);
    _tmpB.copy(vb.pos).applyMatrix4(targetMesh.matrixWorld);
    _projA.copy(_tmpA).project(camera);
    _projB.copy(_tmpB).project(camera);
    const ax = (_projA.x * 0.5 + 0.5) * rect.width;
    const ay = (-_projA.y * 0.5 + 0.5) * rect.height;
    const bx = (_projB.x * 0.5 + 0.5) * rect.width;
    const by = (-_projB.y * 0.5 + 0.5) * rect.height;
    const { dist, t } = distPointToSegment2D(mx, my, ax, ay, bx, by);
    if (dist < bestEdgeDist) {
      const worldEdgePt = _tmpA.clone().lerp(_tmpB, t);
      if (worldEdgePt.distanceTo(camera.position) > hit.distance + 0.12) continue;
      bestEdgeDist = dist;
      bestEdgeKey = key;
      bestEdgeT = t;
      bestEdgeLocalPos = va.pos.clone().lerp(vb.pos, t);
    }
  }

  if (bestEdgeKey && bestEdgeLocalPos) {
    return {
      localPos: bestEdgeLocalPos,
      worldPos: bestEdgeLocalPos.clone().applyMatrix4(targetMesh.matrixWorld),
      snapKind: 'edge',
      edgeKey: bestEdgeKey,
      edgeT: bestEdgeT,
      faceId: fid,
    };
  }

  return {
    localPos: localHit,
    worldPos: worldHit,
    snapKind: 'face',
    faceId: fid,
  };
}

export function selectElementsInScreenBox(params: {
  box: { x: number; y: number; w: number; h: number };
  renderer: THREE.WebGLRenderer;
  camera: THREE.Camera;
  targetMesh: THREE.Mesh;
  polyMesh: PolyMeshData;
  mode: EditSelectionMode;
  xray: boolean;
}): { verts: Set<number>; edges: Set<string>; faces: Set<number> } {
  const { box, renderer, camera, targetMesh, polyMesh, mode, xray } = params;
  const rect = renderer.domElement.getBoundingClientRect();
  const minX = box.x;
  const maxX = box.x + box.w;
  const minY = box.y;
  const maxY = box.y + box.h;

  targetMesh.updateMatrixWorld(true);
  const invWorld = targetMesh.matrixWorld.clone().invert();
  _camLocal.copy(camera.position).applyMatrix4(invWorld);

  const verts = new Set<number>();
  const edges = new Set<string>();
  const faces = new Set<number>();

  // Helper to determine front-facing vertices when xray is false
  const frontVerts = new Set<number>();
  const visibleVerts = new Set<number>();
  const hasHidden =
    (polyMesh.hiddenFaces?.size ?? 0) > 0 || (polyMesh.hiddenVerts?.size ?? 0) > 0;
  const vertHasAnyFace = new Set<number>();

  for (const face of polyMesh.faces.values()) {
    for (const v of face.vertIds) vertHasAnyFace.add(v);
    if (isPolyFaceHidden(polyMesh, face)) continue;
    face.vertIds.forEach((v) => visibleVerts.add(v));
    if (!xray) {
      const fn = getFaceNormal(polyMesh, face);
      const fc = getFaceCenter(polyMesh, face);
      if (fn.dot(_tmpA.subVectors(_camLocal, fc)) > -0.05) {
        face.vertIds.forEach((v) => frontVerts.add(v));
      }
    }
  }
  for (const v of polyMesh.vertices.values()) {
    if (!vertHasAnyFace.has(v.id) && !polyMesh.hiddenVerts?.has(v.id)) {
      visibleVerts.add(v.id);
    }
  }

  if (mode === 'vertex') {
    for (const v of polyMesh.vertices.values()) {
      if (hasHidden && !visibleVerts.has(v.id)) continue;
      if (!xray && !frontVerts.has(v.id)) continue;
      _tmpA.copy(v.pos).applyMatrix4(targetMesh.matrixWorld).project(camera);
      if (_tmpA.z < -1 || _tmpA.z > 1) continue;
      const sx = (_tmpA.x * 0.5 + 0.5) * rect.width;
      const sy = (-_tmpA.y * 0.5 + 0.5) * rect.height;
      if (sx >= minX && sx <= maxX && sy >= minY && sy <= maxY) {
        verts.add(v.id);
      }
    }
  } else if (mode === 'edge') {
    const edgeMap = buildEdgeMap(polyMesh);
    for (const [key, e] of edgeMap) {
      if (hasHidden) {
        if (polyMesh.hiddenVerts?.has(e.a) || polyMesh.hiddenVerts?.has(e.b)) continue;
        if (
          e.faces.length > 0 &&
          e.faces.every((fr) => {
            const f = polyMesh.faces.get(fr.faceId);
            return !f || isPolyFaceHidden(polyMesh, f);
          })
        ) {
          continue;
        }
      }
      if (!xray && (!frontVerts.has(e.a) || !frontVerts.has(e.b))) continue;
      const va = polyMesh.vertices.get(e.a);
      const vb = polyMesh.vertices.get(e.b);
      if (!va || !vb) continue;
      _tmpA.copy(va.pos).add(vb.pos).multiplyScalar(0.5).applyMatrix4(targetMesh.matrixWorld).project(camera);
      if (_tmpA.z < -1 || _tmpA.z > 1) continue;
      const sx = (_tmpA.x * 0.5 + 0.5) * rect.width;
      const sy = (-_tmpA.y * 0.5 + 0.5) * rect.height;
      if (sx >= minX && sx <= maxX && sy >= minY && sy <= maxY) {
        edges.add(key);
      }
    }
  } else {
    for (const face of polyMesh.faces.values()) {
      if (isPolyFaceHidden(polyMesh, face)) continue;
      if (!xray) {
        const fn = getFaceNormal(polyMesh, face);
        const fc = getFaceCenter(polyMesh, face);
        if (fn.dot(_tmpA.subVectors(_camLocal, fc)) <= -0.05) continue;
      }
      const center = getFaceCenter(polyMesh, face).applyMatrix4(targetMesh.matrixWorld);
      _tmpA.copy(center).project(camera);
      if (_tmpA.z < -1 || _tmpA.z > 1) continue;
      const sx = (_tmpA.x * 0.5 + 0.5) * rect.width;
      const sy = (-_tmpA.y * 0.5 + 0.5) * rect.height;
      if (sx >= minX && sx <= maxX && sy >= minY && sy <= maxY) {
        faces.add(face.id);
      }
    }
  }

  return { verts, edges, faces };
}
