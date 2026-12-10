import * as THREE from 'three';
import type {
  GameObjectData,
  SculptTool,
  TerrainBrushShape,
  TerrainLayerConfig,
  TerrainNeighborDirection,
  TerrainNeighborFillMode,
  TerrainSplatRuntime,
  TextureAsset,
} from '../types/engine';

export function evaluateBrushMask(
  dx: number,
  dz: number,
  radius: number,
  shape: TerrainBrushShape,
  hardness: number,
  angleDeg: number,
  worldX = 0,
  worldZ = 0
): number {
  const safeRadius = Math.max(0.05, radius);
  const rad = THREE.MathUtils.degToRad(-angleDeg);
  const cosA = Math.cos(rad);
  const sinA = Math.sin(rad);
  const rx = dx * cosA - dz * sinA;
  const rz = dx * sinA + dz * cosA;

  const nx = rx / safeRadius;
  const nz = rz / safeRadius;

  let normDist: number;
  if (shape === 'square') {
    normDist = Math.max(Math.abs(nx), Math.abs(nz));
  } else if (shape === 'diamond') {
    normDist = Math.abs(nx) + Math.abs(nz);
  } else {
    normDist = Math.hypot(nx, nz);
  }

  if (normDist >= 1) return 0;

  const effHardness = THREE.MathUtils.clamp(
    shape === 'hard_circle' ? Math.max(hardness, 0.88) : hardness,
    0,
    0.99
  );

  let weight: number;
  if (normDist <= effHardness) {
    weight = 1;
  } else {
    const t = (normDist - effHardness) / Math.max(0.0001, 1 - effHardness);
    if (shape === 'cone' || shape === 'diamond') {
      weight = 1 - t;
    } else {
      weight = 0.5 * (1 + Math.cos(t * Math.PI));
    }
  }

  if (shape === 'noise') {
    const n1 = Math.sin(worldX * 2.3 + worldZ * 1.9) * Math.cos(worldX * 1.7 - worldZ * 2.7);
    const n2 = Math.sin(worldX * 5.7 - worldZ * 4.3) * 0.5;
    const noiseFactor = THREE.MathUtils.clamp(0.55 + 0.45 * (n1 * 0.7 + n2 * 0.3), 0.12, 1.0);
    weight *= noiseFactor;
  }

  return THREE.MathUtils.clamp(weight, 0, 1);
}

const _fallbackTexCache: { tex: THREE.DataTexture | null } = { tex: null };

function getFallbackWhiteTexture(): THREE.DataTexture {
  if (_fallbackTexCache.tex) return _fallbackTexCache.tex;
  const data = new Uint8Array([255, 255, 255, 255]);
  const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  _fallbackTexCache.tex = tex;
  return tex;
}

function cloneLayerTexture(source: THREE.Texture): THREE.Texture {
  const t = source.clone();
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

export function pickDefaultTerrainBaseTexture(
  availableTextures: TextureAsset[]
): TextureAsset | null {
  return (
    availableTextures.find((t) => t.name.trim().toLowerCase() === 'damier prototype') ||
    availableTextures[2] ||
    availableTextures[0] ||
    null
  );
}

export function createTerrainSplatMaterial(availableTextures: TextureAsset[]): {
  material: THREE.MeshStandardMaterial;
  splatRuntime: TerrainSplatRuntime;
} {
  const splatSize = 512;
  const splatData = new Uint8Array(splatSize * splatSize * 4);
  for (let i = 0; i < splatSize * splatSize; i++) {
    splatData[i * 4] = 255;
    splatData[i * 4 + 1] = 0;
    splatData[i * 4 + 2] = 0;
    splatData[i * 4 + 3] = 0;
  }

  const splatTexture = new THREE.DataTexture(
    splatData,
    splatSize,
    splatSize,
    THREE.RGBAFormat,
    THREE.UnsignedByteType
  );
  splatTexture.colorSpace = THREE.NoColorSpace;
  splatTexture.magFilter = THREE.LinearFilter;
  splatTexture.minFilter = THREE.LinearFilter;
  splatTexture.wrapS = THREE.ClampToEdgeWrapping;
  splatTexture.wrapT = THREE.ClampToEdgeWrapping;
  splatTexture.generateMipmaps = false;
  splatTexture.needsUpdate = true;

  const fallback = getFallbackWhiteTexture();
  const wrapAsset = (asset: TextureAsset | null): { asset: TextureAsset | null; tex: THREE.Texture } => ({
    asset,
    tex: asset ? cloneLayerTexture(asset.texture) : fallback,
  });
  const pickTex = (idx: number): { asset: TextureAsset | null; tex: THREE.Texture } => {
    const asset = availableTextures[idx] || availableTextures[0] || null;
    return wrapAsset(asset);
  };

  const l0 = wrapAsset(pickDefaultTerrainBaseTexture(availableTextures));
  const l1 = pickTex(0); // Herbe
  const l2 = pickTex(1); // Terre & Roche
  const l3 = pickTex(3); // Pierre

  const layers: TerrainLayerConfig[] = [
    { textureId: l0.asset?.id || '', textureName: l0.asset?.name || 'Base', tileX: 8, tileY: 8 },
    { textureId: l1.asset?.id || '', textureName: l1.asset?.name || 'Couche 2', tileX: 8, tileY: 8 },
    { textureId: l2.asset?.id || '', textureName: l2.asset?.name || 'Couche 3', tileX: 8, tileY: 8 },
    { textureId: l3.asset?.id || '', textureName: l3.asset?.name || 'Couche 4', tileX: 8, tileY: 8 },
  ];

  const uniforms: TerrainSplatRuntime['uniforms'] = {
    uSplatMap: { value: splatTexture },
    uTex0: { value: l0.tex },
    uTex1: { value: l1.tex },
    uTex2: { value: l2.tex },
    uTex3: { value: l3.tex },
    uTile0: { value: new THREE.Vector2(8, 8) },
    uTile1: { value: new THREE.Vector2(8, 8) },
    uTile2: { value: new THREE.Vector2(8, 8) },
    uTile3: { value: new THREE.Vector2(8, 8) },
  };

  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: splatTexture, // Ensures USE_MAP & vMapUv are generated cleanly
    roughness: 0.9,
    metalness: 0.0,
  });

  material.customProgramCacheKey = () => 'nova_terrain_splat_v1';
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_pars_fragment>',
      `#include <map_pars_fragment>
      uniform sampler2D uSplatMap;
      uniform sampler2D uTex0;
      uniform sampler2D uTex1;
      uniform sampler2D uTex2;
      uniform sampler2D uTex3;
      uniform vec2 uTile0;
      uniform vec2 uTile1;
      uniform vec2 uTile2;
      uniform vec2 uTile3;`
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `#ifdef USE_MAP
        vec4 splat = texture2D( uSplatMap, vMapUv );
        float wSum = max( splat.r + splat.g + splat.b + splat.a, 0.0001 );
        splat /= wSum;
        vec4 c0 = texture2D( uTex0, vMapUv * uTile0 );
        vec4 c1 = texture2D( uTex1, vMapUv * uTile1 );
        vec4 c2 = texture2D( uTex2, vMapUv * uTile2 );
        vec4 c3 = texture2D( uTex3, vMapUv * uTile3 );
        vec4 blendedColor = c0 * splat.r + c1 * splat.g + c2 * splat.b + c3 * splat.a;
        diffuseColor *= blendedColor;
      #endif`
    );
  };

  return {
    material,
    splatRuntime: {
      splatSize,
      splatData,
      splatTexture,
      layers,
      uniforms,
    },
  };
}

export function updateTerrainLayerTexture(
  go: GameObjectData,
  layerIndex: number,
  texAsset: TextureAsset
): void {
  const splat = go.meta.terrainSplat;
  if (!splat || layerIndex < 0 || layerIndex > 3) return;

  const cloned = cloneLayerTexture(texAsset.texture);
  splat.layers[layerIndex] = {
    ...splat.layers[layerIndex],
    textureId: texAsset.id,
    textureName: texAsset.name,
  };

  if (layerIndex === 0) splat.uniforms.uTex0.value = cloned;
  else if (layerIndex === 1) splat.uniforms.uTex1.value = cloned;
  else if (layerIndex === 2) splat.uniforms.uTex2.value = cloned;
  else splat.uniforms.uTex3.value = cloned;
}

export function updateTerrainLayerTiling(
  go: GameObjectData,
  layerIndex: number,
  tileX: number,
  tileY: number
): void {
  const splat = go.meta.terrainSplat;
  if (!splat || layerIndex < 0 || layerIndex > 3) return;

  const safeX = Math.max(0.1, tileX);
  const safeY = Math.max(0.1, tileY);
  splat.layers[layerIndex] = {
    ...splat.layers[layerIndex],
    tileX: safeX,
    tileY: safeY,
  };

  if (layerIndex === 0) splat.uniforms.uTile0.value.set(safeX, safeY);
  else if (layerIndex === 1) splat.uniforms.uTile1.value.set(safeX, safeY);
  else if (layerIndex === 2) splat.uniforms.uTile2.value.set(safeX, safeY);
  else splat.uniforms.uTile3.value.set(safeX, safeY);
}

export function paintTerrainSplatmap(
  go: GameObjectData,
  hitUv: THREE.Vector2,
  worldRadius: number,
  opacity: number,
  layerIndex: number,
  brushShape: TerrainBrushShape = 'smooth_circle',
  hardness = 0.25,
  brushAngle = 0
): void {
  const splat = go.meta.terrainSplat;
  if (!splat || layerIndex < 0 || layerIndex > 3) return;

  const widthWorld = (go.meta.width || 40) * Math.max(0.01, Math.abs(go.object3D.scale.x));
  const depthWorld = (go.meta.depth || 40) * Math.max(0.01, Math.abs(go.object3D.scale.z));

  const size = splat.splatSize;
  const cx = hitUv.x * size;
  const cy = hitUv.y * size;
  // Slightly expand bounding box for rotated square/diamond brushes
  const boundFactor = brushShape === 'square' || brushShape === 'diamond' ? 1.45 : 1.05;
  const rx = ((worldRadius * boundFactor) / widthWorld) * size;
  const ry = ((worldRadius * boundFactor) / depthWorld) * size;

  const minX = Math.max(0, Math.floor(cx - rx));
  const maxX = Math.min(size - 1, Math.ceil(cx + rx));
  const minY = Math.max(0, Math.floor(cy - ry));
  const maxY = Math.min(size - 1, Math.ceil(cy + ry));

  const data = splat.splatData;
  const stepAlpha = THREE.MathUtils.clamp(opacity * 0.55, 0.01, 1.0);

  for (let py = minY; py <= maxY; py++) {
    const dzWorld = -(py / size - hitUv.y) * depthWorld;
    const worldZ = go.object3D.position.z + (0.5 - py / size) * depthWorld;
    for (let px = minX; px <= maxX; px++) {
      const dxWorld = (px / size - hitUv.x) * widthWorld;
      const worldX = go.object3D.position.x + (px / size - 0.5) * widthWorld;

      const falloff = evaluateBrushMask(
        dxWorld,
        dzWorld,
        worldRadius,
        brushShape,
        hardness,
        brushAngle,
        worldX,
        worldZ
      );
      if (falloff <= 0) continue;

      const blend = Math.min(1, stepAlpha * falloff);
      const idx = (py * size + px) * 4;

      const cur = [data[idx], data[idx + 1], data[idx + 2], data[idx + 3]];
      for (let c = 0; c < 4; c++) {
        const targetVal = c === layerIndex ? 255 : 0;
        cur[c] = cur[c] + (targetVal - cur[c]) * blend;
      }

      const sum = cur[0] + cur[1] + cur[2] + cur[3];
      if (sum > 0) {
        const inv = 255 / sum;
        data[idx] = Math.round(cur[0] * inv);
        data[idx + 1] = Math.round(cur[1] * inv);
        data[idx + 2] = Math.round(cur[2] * inv);
        data[idx + 3] = Math.max(0, 255 - data[idx] - data[idx + 1] - data[idx + 2]);
      }
    }
  }

  splat.splatTexture.needsUpdate = true;
}

export function computeMultiTerrainSmoothAverage(
  terrains: GameObjectData[],
  worldHit: THREE.Vector3,
  radius: number,
  brushShape: TerrainBrushShape = 'smooth_circle',
  hardness = 0.25,
  brushAngle = 0
): number | null {
  let avgY = 0;
  let weightSum = 0;
  const boundRadius =
    brushShape === 'square' || brushShape === 'diamond' ? radius * 1.45 : radius;

  for (const go of terrains) {
    if (!(go.object3D instanceof THREE.Mesh)) continue;
    const localHit = go.object3D.worldToLocal(worldHit.clone());
    const sx = Math.max(0.01, Math.abs(go.object3D.scale.x));
    const sz = Math.max(0.01, Math.abs(go.object3D.scale.z));
    const pos = go.object3D.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vz = pos.getZ(i);
      const dx = (vx - localHit.x) * sx;
      const dz = (vz - localHit.z) * sz;
      if (Math.abs(dx) > boundRadius || Math.abs(dz) > boundRadius) continue;
      const wx = go.object3D.position.x + vx * go.object3D.scale.x;
      const wz = go.object3D.position.z + vz * go.object3D.scale.z;
      const w = evaluateBrushMask(dx, dz, radius, brushShape, hardness, brushAngle, wx, wz);
      if (w > 0) {
        const worldY = pos.getY(i) * go.object3D.scale.y + go.object3D.position.y;
        avgY += worldY * w;
        weightSum += w;
      }
    }
  }
  return weightSum > 0 ? avgY / weightSum : null;
}

export function sculptTerrainVertices(
  go: GameObjectData,
  localHit: THREE.Vector3,
  tool: SculptTool,
  radius: number,
  strength: number,
  targetHeight: number,
  brushShape: TerrainBrushShape = 'smooth_circle',
  hardness = 0.25,
  brushAngle = 0,
  overrideWorldAvgY?: number | null
): void {
  if (
    !(go.object3D instanceof THREE.Mesh) ||
    tool === 'none' ||
    tool === 'paint' ||
    tool === 'neighbor'
  ) {
    return;
  }

  const geom = go.object3D.geometry;
  const pos = geom.attributes.position;
  const sx = Math.max(0.01, Math.abs(go.object3D.scale.x));
  const sy = Math.abs(go.object3D.scale.y) > 1e-4 ? go.object3D.scale.y : 1;
  const sz = Math.max(0.01, Math.abs(go.object3D.scale.z));
  const boundRadius =
    brushShape === 'square' || brushShape === 'diamond' ? radius * 1.45 : radius;

  let avgY = 0;
  let weightSum = 0;
  if (tool === 'smooth') {
    if (overrideWorldAvgY !== undefined && overrideWorldAvgY !== null) {
      avgY = (overrideWorldAvgY - go.object3D.position.y) / sy;
      weightSum = 1;
    } else {
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const vz = pos.getZ(i);
        const dx = (vx - localHit.x) * sx;
        const dz = (vz - localHit.z) * sz;
        if (Math.abs(dx) > boundRadius || Math.abs(dz) > boundRadius) continue;
        const wx = go.object3D.position.x + vx * go.object3D.scale.x;
        const wz = go.object3D.position.z + vz * go.object3D.scale.z;
        const w = evaluateBrushMask(
          dx,
          dz,
          radius,
          brushShape,
          hardness,
          brushAngle,
          wx,
          wz
        );
        if (w > 0) {
          avgY += pos.getY(i) * w;
          weightSum += w;
        }
      }
      if (weightSum > 0) avgY /= weightSum;
    }
  }

  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vz = pos.getZ(i);
    const dx = (vx - localHit.x) * sx;
    const dz = (vz - localHit.z) * sz;
    if (Math.abs(dx) > boundRadius || Math.abs(dz) > boundRadius) continue;

    const wx = go.object3D.position.x + vx * go.object3D.scale.x;
    const wz = go.object3D.position.z + vz * go.object3D.scale.z;
    const falloff = evaluateBrushMask(
      dx,
      dz,
      radius,
      brushShape,
      hardness,
      brushAngle,
      wx,
      wz
    );
    if (falloff <= 0) continue;

    const curY = pos.getY(i);
    if (tool === 'raise') {
      pos.setY(i, curY + (strength * falloff) / sy);
    } else if (tool === 'lower') {
      pos.setY(i, curY - (strength * falloff) / sy);
    } else if (tool === 'smooth' && weightSum > 0) {
      pos.setY(i, THREE.MathUtils.lerp(curY, avgY, Math.min(1, strength * 0.75) * falloff));
    } else if (tool === 'set_height' || tool === 'flatten') {
      const lerpAlpha = Math.min(1, Math.max(0.06, strength * 0.75) * falloff);
      pos.setY(i, THREE.MathUtils.lerp(curY, targetHeight, lerpAlpha));
    }
  }

  pos.needsUpdate = true;
  geom.computeVertexNormals();
  geom.computeBoundingBox();
  geom.computeBoundingSphere();
}

export function flattenTerrainToHeight(go: GameObjectData, heightY: number): void {
  if (!(go.object3D instanceof THREE.Mesh)) return;
  const pos = go.object3D.geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    pos.setY(i, heightY);
  }
  pos.needsUpdate = true;
  go.object3D.geometry.computeVertexNormals();
  go.object3D.geometry.computeBoundingBox();
  go.object3D.geometry.computeBoundingSphere();
}

export function bakeTerrainSplatmapToCanvas(splat: TerrainSplatRuntime): THREE.CanvasTexture | null {
  try {
    const outSize = 512;
    const canvas = document.createElement('canvas');
    canvas.width = outSize;
    canvas.height = outSize;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const extractPixels = (tex: THREE.Texture, tileX: number, tileY: number): Uint8ClampedArray | null => {
      const tmp = document.createElement('canvas');
      tmp.width = outSize;
      tmp.height = outSize;
      const tctx = tmp.getContext('2d');
      if (!tctx) return null;
      const img = tex.image as CanvasImageSource | undefined;
      if (!img) return null;
      const pattern = tctx.createPattern(img, 'repeat');
      if (pattern && 'setTransform' in pattern) {
        const imgW = (img as { width?: number }).width || 256;
        const imgH = (img as { height?: number }).height || 256;
        const matrix = new DOMMatrix();
        matrix.scaleSelf(outSize / (imgW * tileX), outSize / (imgH * tileY));
        pattern.setTransform(matrix);
        tctx.fillStyle = pattern;
        tctx.fillRect(0, 0, outSize, outSize);
      } else {
        tctx.drawImage(img, 0, 0, outSize, outSize);
      }
      return tctx.getImageData(0, 0, outSize, outSize).data;
    };

    const p0 = extractPixels(splat.uniforms.uTex0.value, splat.layers[0].tileX, splat.layers[0].tileY);
    const p1 = extractPixels(splat.uniforms.uTex1.value, splat.layers[1].tileX, splat.layers[1].tileY);
    const p2 = extractPixels(splat.uniforms.uTex2.value, splat.layers[2].tileX, splat.layers[2].tileY);
    const p3 = extractPixels(splat.uniforms.uTex3.value, splat.layers[3].tileX, splat.layers[3].tileY);
    if (!p0 || !p1 || !p2 || !p3) return null;

    const outImg = ctx.createImageData(outSize, outSize);
    const out = outImg.data;
    const splatSize = splat.splatSize;
    const sd = splat.splatData;

    for (let y = 0; y < outSize; y++) {
      // Canvas Y=0 is top (v=1), DataTexture Y=0 is bottom (v=0)
      const sy = Math.min(splatSize - 1, Math.floor((1 - y / outSize) * splatSize));
      for (let x = 0; x < outSize; x++) {
        const sx = Math.min(splatSize - 1, Math.floor((x / outSize) * splatSize));
        const si = (sy * splatSize + sx) * 4;
        const sum = Math.max(1, sd[si] + sd[si + 1] + sd[si + 2] + sd[si + 3]);
        const w0 = sd[si] / sum;
        const w1 = sd[si + 1] / sum;
        const w2 = sd[si + 2] / sum;
        const w3 = sd[si + 3] / sum;

        const oi = (y * outSize + x) * 4;
        out[oi] = Math.round(p0[oi] * w0 + p1[oi] * w1 + p2[oi] * w2 + p3[oi] * w3);
        out[oi + 1] = Math.round(p0[oi + 1] * w0 + p1[oi + 1] * w1 + p2[oi + 1] * w2 + p3[oi + 1] * w3);
        out[oi + 2] = Math.round(p0[oi + 2] * w0 + p1[oi + 2] * w1 + p2[oi + 2] * w2 + p3[oi + 2] * w3);
        out[oi + 3] = 255;
      }
    }

    ctx.putImageData(outImg, 0, 0);
    const baked = new THREE.CanvasTexture(canvas);
    baked.colorSpace = THREE.SRGBColorSpace;
    baked.needsUpdate = true;
    return baked;
  } catch {
    return null;
  }
}

export const TERRAIN_NEIGHBOR_DIRS: Array<{
  dir: TerrainNeighborDirection;
  dx: number;
  dz: number;
  label: string;
}> = [
  { dir: 'north', dx: 0, dz: -1, label: 'Nord (-Z)' },
  { dir: 'south', dx: 0, dz: 1, label: 'Sud (+Z)' },
  { dir: 'east', dx: 1, dz: 0, label: 'Est (+X)' },
  { dir: 'west', dx: -1, dz: 0, label: 'Ouest (-X)' },
];

export function getTerrainWorldSpan(go: GameObjectData): {
  width: number;
  depth: number;
  widthWorld: number;
  depthWorld: number;
  segments: number;
} {
  const width = go.meta.width ?? 40;
  const depth = go.meta.depth ?? 40;
  const segments = go.meta.segments ?? 128;
  const sx = Math.max(0.01, Math.abs(go.object3D.scale.x));
  const sz = Math.max(0.01, Math.abs(go.object3D.scale.z));
  return {
    width,
    depth,
    widthWorld: width * sx,
    depthWorld: depth * sz,
    segments,
  };
}

export function findTerrainAtSlot(
  targetX: number,
  targetZ: number,
  widthWorld: number,
  depthWorld: number,
  parentId: number | null,
  allObjects: GameObjectData[],
  excludeId?: number
): GameObjectData | null {
  const tolX = widthWorld * 0.38;
  const tolZ = depthWorld * 0.38;
  for (const g of allObjects) {
    if (g.type !== 'terrain') continue;
    if (excludeId !== undefined && g.id === excludeId) continue;
    if ((g.parentId ?? null) !== parentId) continue;
    const dx = Math.abs(g.object3D.position.x - targetX);
    const dz = Math.abs(g.object3D.position.z - targetZ);
    if (dx <= tolX && dz <= tolZ) {
      return g;
    }
  }
  return null;
}

export function getOccupiedTerrainNeighbors(
  sourceGo: GameObjectData,
  allObjects: GameObjectData[]
): Record<TerrainNeighborDirection, GameObjectData | null> {
  const { widthWorld, depthWorld } = getTerrainWorldSpan(sourceGo);
  const parentId = sourceGo.parentId ?? null;
  const sx = sourceGo.object3D.position.x;
  const sz = sourceGo.object3D.position.z;

  return {
    north: findTerrainAtSlot(sx, sz - depthWorld, widthWorld, depthWorld, parentId, allObjects, sourceGo.id),
    south: findTerrainAtSlot(sx, sz + depthWorld, widthWorld, depthWorld, parentId, allObjects, sourceGo.id),
    east: findTerrainAtSlot(sx + widthWorld, sz, widthWorld, depthWorld, parentId, allObjects, sourceGo.id),
    west: findTerrainAtSlot(sx - widthWorld, sz, widthWorld, depthWorld, parentId, allObjects, sourceGo.id),
  };
}

function sampleNeighborEdgeWorldY(
  neighbor: GameObjectData,
  edge: TerrainNeighborDirection,
  t: number
): number {
  if (!(neighbor.object3D instanceof THREE.Mesh)) return neighbor.object3D.position.y;
  const segs = neighbor.meta.segments ?? 128;
  const cols = segs + 1;
  const pos = neighbor.object3D.geometry.attributes.position;
  if (pos.count < cols * cols) return neighbor.object3D.position.y;

  const clampedT = THREE.MathUtils.clamp(t, 0, 1);
  const idxF = clampedT * segs;
  const i0 = Math.floor(idxF);
  const i1 = Math.min(segs, i0 + 1);
  const alpha = idxF - i0;

  const getLocalY = (ix: number, iz: number) => pos.getY(iz * cols + ix);

  let localY = 0;
  if (edge === 'west') {
    // Neighbor's East edge (ix = segs)
    localY = THREE.MathUtils.lerp(getLocalY(segs, i0), getLocalY(segs, i1), alpha);
  } else if (edge === 'east') {
    // Neighbor's West edge (ix = 0)
    localY = THREE.MathUtils.lerp(getLocalY(0, i0), getLocalY(0, i1), alpha);
  } else if (edge === 'north') {
    // Neighbor's South edge (iz = segs)
    localY = THREE.MathUtils.lerp(getLocalY(i0, segs), getLocalY(i1, segs), alpha);
  } else {
    // Neighbor's North edge (iz = 0)
    localY = THREE.MathUtils.lerp(getLocalY(i0, 0), getLocalY(i1, 0), alpha);
  }

  return neighbor.object3D.position.y + localY * neighbor.object3D.scale.y;
}

function copySplatEdgeToNeighbor(
  sourceSplat: TerrainSplatRuntime,
  targetSplat: TerrainSplatRuntime,
  edge: TerrainNeighborDirection
): void {
  const srcSize = sourceSplat.splatSize;
  const dstSize = targetSplat.splatSize;
  if (srcSize !== dstSize) return;
  const src = sourceSplat.splatData;
  const dst = targetSplat.splatData;
  const blendPixels = Math.min(48, Math.floor(dstSize * 0.12));

  for (let d = 0; d < blendPixels; d++) {
    const fade = Math.pow(1 - d / blendPixels, 1.5);
    for (let k = 0; k < dstSize; k++) {
      let srcIdx = 0;
      let dstIdx = 0;
      if (edge === 'west') {
        srcIdx = (k * srcSize + (srcSize - 1)) * 4;
        dstIdx = (k * dstSize + d) * 4;
      } else if (edge === 'east') {
        srcIdx = (k * srcSize + 0) * 4;
        dstIdx = (k * dstSize + (dstSize - 1 - d)) * 4;
      } else if (edge === 'north') {
        // PlaneGeometry v=1 (North -Z) corresponds to DataTexture row py = size - 1; South (+Z) is py = 0
        srcIdx = (0 * srcSize + k) * 4;
        dstIdx = ((dstSize - 1 - d) * dstSize + k) * 4;
      } else {
        srcIdx = ((srcSize - 1) * srcSize + k) * 4;
        dstIdx = (d * dstSize + k) * 4;
      }

      for (let c = 0; c < 4; c++) {
        dst[dstIdx + c] = Math.round(dst[dstIdx + c] * (1 - fade) + src[srcIdx + c] * fade);
      }
      const sum = dst[dstIdx] + dst[dstIdx + 1] + dst[dstIdx + 2] + dst[dstIdx + 3];
      if (sum > 0) {
        const inv = 255 / sum;
        dst[dstIdx] = Math.round(dst[dstIdx] * inv);
        dst[dstIdx + 1] = Math.round(dst[dstIdx + 1] * inv);
        dst[dstIdx + 2] = Math.round(dst[dstIdx + 2] * inv);
        dst[dstIdx + 3] = Math.max(0, 255 - dst[dstIdx] - dst[dstIdx + 1] - dst[dstIdx + 2]);
      }
    }
  }
}

export function createNeighborTerrainData(params: {
  sourceGo: GameObjectData;
  direction: TerrainNeighborDirection;
  allObjects: GameObjectData[];
  availableTextures: TextureAsset[];
  isSoftwareGl: boolean;
  fillMode?: TerrainNeighborFillMode;
}): {
  mesh: THREE.Mesh;
  position: THREE.Vector3;
  scale: THREE.Vector3;
  width: number;
  depth: number;
  segments: number;
  hillHeight: number;
  noiseScale: number;
  splatRuntime: TerrainSplatRuntime;
} | null {
  const {
    sourceGo,
    direction,
    allObjects,
    availableTextures,
    isSoftwareGl,
    fillMode = 'continue_relief',
  } = params;

  const { width, depth, widthWorld, depthWorld, segments } = getTerrainWorldSpan(sourceGo);
  const offset = TERRAIN_NEIGHBOR_DIRS.find((d) => d.dir === direction);
  if (!offset) return null;

  const parentId = sourceGo.parentId ?? null;
  const targetX = sourceGo.object3D.position.x + offset.dx * widthWorld;
  const targetY = sourceGo.object3D.position.y;
  const targetZ = sourceGo.object3D.position.z + offset.dz * depthWorld;

  const existingAtSlot = findTerrainAtSlot(
    targetX,
    targetZ,
    widthWorld,
    depthWorld,
    parentId,
    allObjects
  );
  if (existingAtSlot) return null;

  // Detect ALL adjacent terrains around the newly added slot so every shared border stitches cleanly
  const adjWest = findTerrainAtSlot(targetX - widthWorld, targetZ, widthWorld, depthWorld, parentId, allObjects);
  const adjEast = findTerrainAtSlot(targetX + widthWorld, targetZ, widthWorld, depthWorld, parentId, allObjects);
  const adjNorth = findTerrainAtSlot(targetX, targetZ - depthWorld, widthWorld, depthWorld, parentId, allObjects);
  const adjSouth = findTerrainAtSlot(targetX, targetZ + depthWorld, widthWorld, depthWorld, parentId, allObjects);

  const geom = new THREE.PlaneGeometry(width, depth, segments, segments);
  geom.rotateX(-Math.PI / 2);

  const cols = segments + 1;
  const pos = geom.attributes.position;
  const sy = Math.abs(sourceGo.object3D.scale.y) > 1e-4 ? sourceGo.object3D.scale.y : 1;
  const hillHeight = sourceGo.meta.hillHeight ?? 2.8;
  const noiseScale = sourceGo.meta.noiseScale ?? 0.12;

  // Pre-sample stitched edges
  const westEdge: number[] | null = adjWest
    ? Array.from({ length: cols }, (_, iz) => sampleNeighborEdgeWorldY(adjWest, 'west', iz / segments))
    : null;
  const eastEdge: number[] | null = adjEast
    ? Array.from({ length: cols }, (_, iz) => sampleNeighborEdgeWorldY(adjEast, 'east', iz / segments))
    : null;
  const northEdge: number[] | null = adjNorth
    ? Array.from({ length: cols }, (_, ix) => sampleNeighborEdgeWorldY(adjNorth, 'north', ix / segments))
    : null;
  const southEdge: number[] | null = adjSouth
    ? Array.from({ length: cols }, (_, ix) => sampleNeighborEdgeWorldY(adjSouth, 'south', ix / segments))
    : null;

  for (let iz = 0; iz < cols; iz++) {
    const v = iz / segments;
    for (let ix = 0; ix < cols; ix++) {
      const u = ix / segments;
      const idx = iz * cols + ix;

      // Exact lock if on a stitched border vertex
      if (ix === 0 && westEdge) {
        pos.setY(idx, (westEdge[iz] - targetY) / sy);
        continue;
      }
      if (ix === segments && eastEdge) {
        pos.setY(idx, (eastEdge[iz] - targetY) / sy);
        continue;
      }
      if (iz === 0 && northEdge) {
        pos.setY(idx, (northEdge[ix] - targetY) / sy);
        continue;
      }
      if (iz === segments && southEdge) {
        pos.setY(idx, (southEdge[ix] - targetY) / sy);
        continue;
      }

      // Interior vertex: inverse-distance weighted blend from all stitched edges
      let wSum = 0;
      let hSum = 0;
      let minEdgeDist = 1;

      if (westEdge) {
        const d = Math.max(1e-4, u);
        minEdgeDist = Math.min(minEdgeDist, d);
        const w = 1 / (d * d);
        wSum += w;
        hSum += westEdge[iz] * w;
      }
      if (eastEdge) {
        const d = Math.max(1e-4, 1 - u);
        minEdgeDist = Math.min(minEdgeDist, d);
        const w = 1 / (d * d);
        wSum += w;
        hSum += eastEdge[iz] * w;
      }
      if (northEdge) {
        const d = Math.max(1e-4, v);
        minEdgeDist = Math.min(minEdgeDist, d);
        const w = 1 / (d * d);
        wSum += w;
        hSum += northEdge[ix] * w;
      }
      if (southEdge) {
        const d = Math.max(1e-4, 1 - v);
        minEdgeDist = Math.min(minEdgeDist, d);
        const w = 1 / (d * d);
        wSum += w;
        hSum += southEdge[ix] * w;
      }

      const borderBaseWorldY = wSum > 0 ? hSum / wSum : targetY;
      // Smoothstep ramp from 0 at stitched border -> 1 toward interior (~32% of tile)
      const edgeRamp = THREE.MathUtils.smoothstep(minEdgeDist, 0, 0.32);

      let worldY = borderBaseWorldY;
      if (fillMode === 'flat_zero') {
        worldY = THREE.MathUtils.lerp(borderBaseWorldY, targetY, edgeRamp);
      } else if (fillMode === 'continue_relief') {
        const wx = targetX + pos.getX(idx) * sourceGo.object3D.scale.x;
        const wz = targetZ + pos.getZ(idx) * sourceGo.object3D.scale.z;
        const hNoise =
          Math.sin(wx * noiseScale) * Math.cos(wz * noiseScale) * (hillHeight * 0.8) +
          Math.sin(wx * noiseScale * 2.1 + 1.3) *
            Math.cos(wz * noiseScale * 1.7 - 0.7) *
            (hillHeight * 0.28);
        const gentleInterior = Math.max(targetY - 2, borderBaseWorldY + hNoise);
        worldY = THREE.MathUtils.lerp(borderBaseWorldY, gentleInterior, edgeRamp);
      }

      pos.setY(idx, (worldY - targetY) / sy);
    }
  }

  pos.needsUpdate = true;
  geom.computeVertexNormals();
  geom.computeBoundingBox();
  geom.computeBoundingSphere();

  const { material, splatRuntime } = createTerrainSplatMaterial(availableTextures);

  // Copy surface material settings & 4 splat layers from source terrain
  if (sourceGo.object3D instanceof THREE.Mesh) {
    const srcMat = sourceGo.object3D.material as THREE.MeshStandardMaterial;
    if (srcMat) {
      if (srcMat.color) material.color.copy(srcMat.color);
      material.roughness = srcMat.roughness;
      material.metalness = srcMat.metalness;
    }
  }

  const srcSplat = sourceGo.meta.terrainSplat;
  if (srcSplat) {
    splatRuntime.layers = srcSplat.layers.map((l) => ({ ...l }));
    splatRuntime.uniforms.uTex0.value = srcSplat.uniforms.uTex0.value;
    splatRuntime.uniforms.uTex1.value = srcSplat.uniforms.uTex1.value;
    splatRuntime.uniforms.uTex2.value = srcSplat.uniforms.uTex2.value;
    splatRuntime.uniforms.uTex3.value = srcSplat.uniforms.uTex3.value;
    splatRuntime.uniforms.uTile0.value.copy(srcSplat.uniforms.uTile0.value);
    splatRuntime.uniforms.uTile1.value.copy(srcSplat.uniforms.uTile1.value);
    splatRuntime.uniforms.uTile2.value.copy(srcSplat.uniforms.uTile2.value);
    splatRuntime.uniforms.uTile3.value.copy(srcSplat.uniforms.uTile3.value);

    // Stitch splatmap borders from all adjacent terrains
    if (adjWest?.meta.terrainSplat) {
      copySplatEdgeToNeighbor(adjWest.meta.terrainSplat, splatRuntime, 'west');
    }
    if (adjEast?.meta.terrainSplat) {
      copySplatEdgeToNeighbor(adjEast.meta.terrainSplat, splatRuntime, 'east');
    }
    if (adjNorth?.meta.terrainSplat) {
      copySplatEdgeToNeighbor(adjNorth.meta.terrainSplat, splatRuntime, 'north');
    }
    if (adjSouth?.meta.terrainSplat) {
      copySplatEdgeToNeighbor(adjSouth.meta.terrainSplat, splatRuntime, 'south');
    }
    splatRuntime.splatTexture.needsUpdate = true;
  }

  const mesh = new THREE.Mesh(geom, material);
  mesh.receiveShadow = !isSoftwareGl;
  mesh.castShadow = !isSoftwareGl;

  return {
    mesh,
    position: new THREE.Vector3(targetX, targetY, targetZ),
    scale: sourceGo.object3D.scale.clone(),
    width,
    depth,
    segments,
    hillHeight,
    noiseScale,
    splatRuntime,
  };
}

export function getConnectedTerrainCluster(
  seedGo: GameObjectData,
  allObjects: GameObjectData[]
): GameObjectData[] {
  if (seedGo.type !== 'terrain') return [];
  const visited = new Set<number>([seedGo.id]);
  const cluster: GameObjectData[] = [seedGo];
  const queue: GameObjectData[] = [seedGo];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    const neighbors = getOccupiedTerrainNeighbors(cur, allObjects);
    for (const d of TERRAIN_NEIGHBOR_DIRS) {
      const nb = neighbors[d.dir];
      if (nb && nb.active && !visited.has(nb.id)) {
        visited.add(nb.id);
        cluster.push(nb);
        queue.push(nb);
      }
    }
  }

  return cluster;
}

export function getTerrainsTouchingBrush(
  primaryGo: GameObjectData,
  worldHit: THREE.Vector3,
  radius: number,
  allObjects: GameObjectData[]
): GameObjectData[] {
  const result: GameObjectData[] = [primaryGo];
  const pad = Math.max(radius * 1.5 + 0.5, radius + 1.0);
  for (const g of allObjects) {
    if (g.id === primaryGo.id || g.type !== 'terrain' || !g.active) continue;
    const { widthWorld, depthWorld } = getTerrainWorldSpan(g);
    const dx = Math.abs(worldHit.x - g.object3D.position.x);
    const dz = Math.abs(worldHit.z - g.object3D.position.z);
    if (dx <= widthWorld * 0.5 + pad && dz <= depthWorld * 0.5 + pad) {
      result.push(g);
    }
  }
  return result;
}

export function syncSharedTerrainSplatSeams(terrains: GameObjectData[]): void {
  if (terrains.length < 2) return;

  for (let i = 0; i < terrains.length; i++) {
    for (let j = i + 1; j < terrains.length; j++) {
      const a = terrains[i];
      const b = terrains[j];
      const splatA = a.meta.terrainSplat;
      const splatB = b.meta.terrainSplat;
      if (!splatA || !splatB || splatA.splatSize !== splatB.splatSize) continue;

      const spanA = getTerrainWorldSpan(a);
      const spanB = getTerrainWorldSpan(b);
      if (
        Math.abs(spanA.widthWorld - spanB.widthWorld) > 0.1 ||
        Math.abs(spanA.depthWorld - spanB.depthWorld) > 0.1
      ) {
        continue;
      }

      const dx = b.object3D.position.x - a.object3D.position.x;
      const dz = b.object3D.position.z - a.object3D.position.z;
      const tol = 0.5;
      const size = splatA.splatSize;
      const dA = splatA.splatData;
      const dB = splatB.splatData;

      let touched = false;
      if (Math.abs(dz) < tol && Math.abs(Math.abs(dx) - spanA.widthWorld) < tol) {
        const bIsEast = dx > 0;
        const pxA = bIsEast ? size - 1 : 0;
        const pxB = bIsEast ? 0 : size - 1;
        for (let py = 0; py < size; py++) {
          const iA = (py * size + pxA) * 4;
          const iB = (py * size + pxB) * 4;
          for (let c = 0; c < 4; c++) {
            const avg = Math.round((dA[iA + c] + dB[iB + c]) * 0.5);
            dA[iA + c] = avg;
            dB[iB + c] = avg;
          }
        }
        touched = true;
      } else if (Math.abs(dx) < tol && Math.abs(Math.abs(dz) - spanA.depthWorld) < tol) {
        // PlaneGeometry North (-Z) is py = size - 1; South (+Z) is py = 0
        const bIsSouth = dz > 0;
        const pyA = bIsSouth ? 0 : size - 1;
        const pyB = bIsSouth ? size - 1 : 0;
        for (let px = 0; px < size; px++) {
          const iA = (pyA * size + px) * 4;
          const iB = (pyB * size + px) * 4;
          for (let c = 0; c < 4; c++) {
            const avg = Math.round((dA[iA + c] + dB[iB + c]) * 0.5);
            dA[iA + c] = avg;
            dB[iB + c] = avg;
          }
        }
        touched = true;
      }

      if (touched) {
        splatA.splatTexture.needsUpdate = true;
        splatB.splatTexture.needsUpdate = true;
      }
    }
  }
}

export function syncSharedTerrainSeams(terrains: GameObjectData[]): void {
  if (terrains.length < 2) return;

  const touchedMeshes = new Set<THREE.Mesh>();

  // Pass 1: Weld shared N/S & E/W edge vertex heights
  for (let i = 0; i < terrains.length; i++) {
    for (let j = i + 1; j < terrains.length; j++) {
      const a = terrains[i];
      const b = terrains[j];
      if (!(a.object3D instanceof THREE.Mesh) || !(b.object3D instanceof THREE.Mesh)) continue;
      const spanA = getTerrainWorldSpan(a);
      const spanB = getTerrainWorldSpan(b);
      if (
        spanA.segments !== spanB.segments ||
        Math.abs(spanA.widthWorld - spanB.widthWorld) > 0.1 ||
        Math.abs(spanA.depthWorld - spanB.depthWorld) > 0.1
      ) {
        continue;
      }

      const segs = spanA.segments;
      const cols = segs + 1;
      const posA = a.object3D.geometry.attributes.position;
      const posB = b.object3D.geometry.attributes.position;
      if (posA.count < cols * cols || posB.count < cols * cols) continue;

      const dx = b.object3D.position.x - a.object3D.position.x;
      const dz = b.object3D.position.z - a.object3D.position.z;
      const tol = 0.5;
      const syA = Math.abs(a.object3D.scale.y) > 1e-4 ? a.object3D.scale.y : 1;
      const syB = Math.abs(b.object3D.scale.y) > 1e-4 ? b.object3D.scale.y : 1;
      const pyA = a.object3D.position.y;
      const pyB = b.object3D.position.y;

      let touched = false;
      if (Math.abs(dz) < tol && Math.abs(Math.abs(dx) - spanA.widthWorld) < tol) {
        const bIsEast = dx > 0;
        const ixA = bIsEast ? segs : 0;
        const ixB = bIsEast ? 0 : segs;
        for (let iz = 0; iz < cols; iz++) {
          const iA = iz * cols + ixA;
          const iB = iz * cols + ixB;
          const wAvg = ((pyA + posA.getY(iA) * syA) + (pyB + posB.getY(iB) * syB)) * 0.5;
          posA.setY(iA, (wAvg - pyA) / syA);
          posB.setY(iB, (wAvg - pyB) / syB);
        }
        touched = true;
      } else if (Math.abs(dx) < tol && Math.abs(Math.abs(dz) - spanA.depthWorld) < tol) {
        const bIsSouth = dz > 0;
        const izA = bIsSouth ? segs : 0;
        const izB = bIsSouth ? 0 : segs;
        for (let ix = 0; ix < cols; ix++) {
          const iA = izA * cols + ix;
          const iB = izB * cols + ix;
          const wAvg = ((pyA + posA.getY(iA) * syA) + (pyB + posB.getY(iB) * syB)) * 0.5;
          posA.setY(iA, (wAvg - pyA) / syA);
          posB.setY(iB, (wAvg - pyB) / syB);
        }
        touched = true;
      }

      if (touched) {
        posA.needsUpdate = true;
        posB.needsUpdate = true;
        touchedMeshes.add(a.object3D);
        touchedMeshes.add(b.object3D);
      }
    }
  }

  // Pass 2: Weld diagonal corner vertices (prevents tiny pinholes at 2x2 intersections)
  for (let i = 0; i < terrains.length; i++) {
    for (let j = i + 1; j < terrains.length; j++) {
      const a = terrains[i];
      const b = terrains[j];
      if (!(a.object3D instanceof THREE.Mesh) || !(b.object3D instanceof THREE.Mesh)) continue;
      const spanA = getTerrainWorldSpan(a);
      const spanB = getTerrainWorldSpan(b);
      if (
        spanA.segments !== spanB.segments ||
        Math.abs(spanA.widthWorld - spanB.widthWorld) > 0.1 ||
        Math.abs(spanA.depthWorld - spanB.depthWorld) > 0.1
      ) {
        continue;
      }
      const dx = b.object3D.position.x - a.object3D.position.x;
      const dz = b.object3D.position.z - a.object3D.position.z;
      const tol = 0.5;
      if (
        Math.abs(Math.abs(dx) - spanA.widthWorld) < tol &&
        Math.abs(Math.abs(dz) - spanA.depthWorld) < tol
      ) {
        const segs = spanA.segments;
        const cols = segs + 1;
        const posA = a.object3D.geometry.attributes.position;
        const posB = b.object3D.geometry.attributes.position;
        const ixA = dx > 0 ? segs : 0;
        const izA = dz > 0 ? segs : 0;
        const ixB = dx > 0 ? 0 : segs;
        const izB = dz > 0 ? 0 : segs;
        const iA = izA * cols + ixA;
        const iB = izB * cols + ixB;
        const syA = Math.abs(a.object3D.scale.y) > 1e-4 ? a.object3D.scale.y : 1;
        const syB = Math.abs(b.object3D.scale.y) > 1e-4 ? b.object3D.scale.y : 1;
        const wAvg =
          (a.object3D.position.y +
            posA.getY(iA) * syA +
            (b.object3D.position.y + posB.getY(iB) * syB)) *
          0.5;
        posA.setY(iA, (wAvg - a.object3D.position.y) / syA);
        posB.setY(iB, (wAvg - b.object3D.position.y) / syB);
        posA.needsUpdate = true;
        posB.needsUpdate = true;
        touchedMeshes.add(a.object3D);
        touchedMeshes.add(b.object3D);
      }
    }
  }

  // Recompute normals & bounds for modified meshes before averaging seam normals
  for (const mesh of touchedMeshes) {
    mesh.geometry.computeVertexNormals();
    mesh.geometry.computeBoundingBox();
    mesh.geometry.computeBoundingSphere();
  }

  // Pass 3: Average vertex normals along all shared edges for invisible lighting seams
  for (let i = 0; i < terrains.length; i++) {
    for (let j = i + 1; j < terrains.length; j++) {
      const a = terrains[i];
      const b = terrains[j];
      if (!(a.object3D instanceof THREE.Mesh) || !(b.object3D instanceof THREE.Mesh)) continue;
      if (!touchedMeshes.has(a.object3D) && !touchedMeshes.has(b.object3D)) continue;

      const spanA = getTerrainWorldSpan(a);
      const spanB = getTerrainWorldSpan(b);
      if (
        spanA.segments !== spanB.segments ||
        Math.abs(spanA.widthWorld - spanB.widthWorld) > 0.1 ||
        Math.abs(spanA.depthWorld - spanB.depthWorld) > 0.1
      ) {
        continue;
      }

      const normA = a.object3D.geometry.attributes.normal;
      const normB = b.object3D.geometry.attributes.normal;
      if (!normA || !normB) continue;

      const segs = spanA.segments;
      const cols = segs + 1;
      const dx = b.object3D.position.x - a.object3D.position.x;
      const dz = b.object3D.position.z - a.object3D.position.z;
      const tol = 0.5;

      const averagePairNormal = (iA: number, iB: number) => {
        const nx = normA.getX(iA) + normB.getX(iB);
        const ny = normA.getY(iA) + normB.getY(iB);
        const nz = normA.getZ(iA) + normB.getZ(iB);
        const len = Math.hypot(nx, ny, nz) || 1;
        normA.setXYZ(iA, nx / len, ny / len, nz / len);
        normB.setXYZ(iB, nx / len, ny / len, nz / len);
      };

      if (Math.abs(dz) < tol && Math.abs(Math.abs(dx) - spanA.widthWorld) < tol) {
        const bIsEast = dx > 0;
        const ixA = bIsEast ? segs : 0;
        const ixB = bIsEast ? 0 : segs;
        for (let iz = 0; iz < cols; iz++) {
          averagePairNormal(iz * cols + ixA, iz * cols + ixB);
        }
        normA.needsUpdate = true;
        normB.needsUpdate = true;
      } else if (Math.abs(dx) < tol && Math.abs(Math.abs(dz) - spanA.depthWorld) < tol) {
        const bIsSouth = dz > 0;
        const izA = bIsSouth ? segs : 0;
        const izB = bIsSouth ? 0 : segs;
        for (let ix = 0; ix < cols; ix++) {
          averagePairNormal(izA * cols + ix, izB * cols + ix);
        }
        normA.needsUpdate = true;
        normB.needsUpdate = true;
      }
    }
  }
}

export function stitchNeighborsToModifiedTerrain(
  modifiedGo: GameObjectData,
  allObjects: GameObjectData[],
  featherFraction = 0.16
): void {
  if (modifiedGo.type !== 'terrain' || !(modifiedGo.object3D instanceof THREE.Mesh)) return;
  const neighbors = getOccupiedTerrainNeighbors(modifiedGo, allObjects);
  const cluster: GameObjectData[] = [modifiedGo];

  const applyEdgeFollow = (
    neighbor: GameObjectData,
    edgeFromNeighborPerspective: TerrainNeighborDirection
  ) => {
    if (!(neighbor.object3D instanceof THREE.Mesh)) return;
    const span = getTerrainWorldSpan(neighbor);
    const segs = span.segments;
    const cols = segs + 1;
    const pos = neighbor.object3D.geometry.attributes.position;
    if (pos.count < cols * cols) return;

    const sy = Math.abs(neighbor.object3D.scale.y) > 1e-4 ? neighbor.object3D.scale.y : 1;
    const py = neighbor.object3D.position.y;

    const edgeSamples = Array.from({ length: cols }, (_, k) =>
      sampleNeighborEdgeWorldY(modifiedGo, edgeFromNeighborPerspective, k / segs)
    );

    for (let iz = 0; iz < cols; iz++) {
      const v = iz / segs;
      for (let ix = 0; ix < cols; ix++) {
        const u = ix / segs;
        let distFromEdge = 1;
        let edgeWorldY = 0;

        if (edgeFromNeighborPerspective === 'west') {
          distFromEdge = u;
          edgeWorldY = edgeSamples[iz];
        } else if (edgeFromNeighborPerspective === 'east') {
          distFromEdge = 1 - u;
          edgeWorldY = edgeSamples[iz];
        } else if (edgeFromNeighborPerspective === 'north') {
          distFromEdge = v;
          edgeWorldY = edgeSamples[ix];
        } else {
          distFromEdge = 1 - v;
          edgeWorldY = edgeSamples[ix];
        }

        if (distFromEdge > featherFraction) continue;
        const idx = iz * cols + ix;
        const curWorldY = py + pos.getY(idx) * sy;
        const ramp = THREE.MathUtils.smoothstep(distFromEdge, 0, featherFraction);
        const newWorldY = THREE.MathUtils.lerp(edgeWorldY, curWorldY, ramp);
        pos.setY(idx, (newWorldY - py) / sy);
      }
    }

    pos.needsUpdate = true;
    neighbor.object3D.geometry.computeVertexNormals();
    neighbor.object3D.geometry.computeBoundingBox();
    neighbor.object3D.geometry.computeBoundingSphere();
    cluster.push(neighbor);
  };

  if (neighbors.north) applyEdgeFollow(neighbors.north, 'south');
  if (neighbors.south) applyEdgeFollow(neighbors.south, 'north');
  if (neighbors.east) applyEdgeFollow(neighbors.east, 'west');
  if (neighbors.west) applyEdgeFollow(neighbors.west, 'east');

  if (cluster.length > 1) {
    syncSharedTerrainSeams(getConnectedTerrainCluster(modifiedGo, allObjects));
  }
}
