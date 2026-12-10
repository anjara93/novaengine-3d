import * as THREE from 'three';
import JSZip from 'jszip';
import type {
  AssetFolder,
  CameraControlMode,
  EngineComponent,
  GameObjectData,
  GameObjectType,
  ModelAsset,
  MaterialAsset,
  PrimitiveKind,
  TerrainLayerConfig,
  SunSettings,
  TextureAsset,
} from '../types/engine';
import {
  createTerrainSplatMaterial,
  updateTerrainLayerTexture,
  updateTerrainLayerTiling,
} from './terrainSystem';

export function createPrimitiveGeometry(kind: PrimitiveKind): THREE.BufferGeometry {
  switch (kind) {
    case 'sphere':
      return new THREE.SphereGeometry(0.9, 32, 24);
    case 'cylinder':
      return new THREE.CylinderGeometry(0.7, 0.7, 1.8, 28);
    case 'capsule':
      return new THREE.CapsuleGeometry(0.55, 0.9, 12, 24);
    case 'plane': {
      const g = new THREE.PlaneGeometry(4, 4, 1, 1);
      g.rotateX(-Math.PI / 2);
      return g;
    }
    case 'cone':
      return new THREE.ConeGeometry(0.85, 1.8, 28);
    case 'cube':
    default:
      return new THREE.BoxGeometry(1.5, 1.5, 1.5);
  }
}

export function attachEmptyVisualHelper(group: THREE.Group): void {
  const axes = new THREE.AxesHelper(0.45);
  axes.userData.editorOnly = true;
  group.add(axes);
}

interface SerializedMaterialSlot {
  color: string;
  roughness: number;
  metalness: number;
  side?: THREE.Side;
  alphaTest?: number;
  textureId: string | null;
  textureName: string | null;
}

interface SerializedNodeMaterialEntry {
  nodeGoId: number | null;
  nodeName: string;
  meshIndex: number;
  slots: SerializedMaterialSlot[];
}

interface SerializedGameObject {
  id: number;
  name: string;
  type: GameObjectType;
  active: boolean;
  parentId: number | null;
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
  components: EngineComponent[];
  meta: {
    primitiveKind?: PrimitiveKind;
    textureId?: string | null;
    textureName?: string | null;
    tileX?: number;
    tileY?: number;
    sourceFile?: string;
    isMain?: boolean;
    controlMode?: CameraControlMode;
    moveSpeed?: number;
    fov?: number;
    near?: number;
    far?: number;
    lightColor?: string;
    lightIntensity?: number;
    castShadow?: boolean;
    sunSettings?: SunSettings;
    materialId?: string | null;
    width?: number;
    depth?: number;
    segments?: number;
    hillHeight?: number;
    noiseScale?: number;
    heights?: number[];
    splatSize?: number;
    splatBinPath?: string;
    splatBase64?: string;
    layers?: TerrainLayerConfig[];
    terrainColor?: string;
    terrainRoughness?: number;
    terrainMetalness?: number;
  };
  object3DJson?: Record<string, unknown>;
  materialBindings?: SerializedNodeMaterialEntry[];
}

interface SerializedTextureAsset {
  id: string;
  name: string;
  url: string;
  folderId: string | null;
}

interface SerializedModelAsset {
  id: string;
  name: string;
  ext: string;
  folderId: string | null;
  partCount?: number;
  templateJson: Record<string, unknown>;
}

export interface NovaProjectFile {
  format: 'nova3d-project';
  version: 1;
  projectName: string;
  savedAt: string;
  nextId: number;
  currentFolderId: string | null;
  assetFolders: AssetFolder[];
  textures: SerializedTextureAsset[];
  models: SerializedModelAsset[];
  materials?: MaterialAsset[];
  gameObjects: SerializedGameObject[];
  editorCamera?: {
    position: [number, number, number];
    target: [number, number, number];
  };
}

function base64ToUint8(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function cloneWithoutEditorHelpersForSave(
  obj: THREE.Object3D,
  objToGoId: Map<THREE.Object3D, number>,
  texturesByName: Map<string, string>,
  stopAtChildGameObjects = false
): { clone: THREE.Object3D | null; materialBindings: SerializedNodeMaterialEntry[] } {
  const bindings: SerializedNodeMaterialEntry[] = [];
  let meshCounter = 0;

  const walk = (src: THREE.Object3D): THREE.Object3D | null => {
    if (src.userData?.editorOnly) return null;
    if (stopAtChildGameObjects && src !== obj && objToGoId.has(src)) return null;
    const cloned = src.clone(false);
    const goId = objToGoId.get(src) ?? null;
    if (goId !== null) {
      cloned.userData = { ...cloned.userData, _novaGoId: goId };
    }

    if (cloned instanceof THREE.Mesh && src instanceof THREE.Mesh) {
      const origMats = Array.isArray(src.material) ? src.material : [src.material];
      const slots: SerializedMaterialSlot[] = [];
      const clonedMats: THREE.Material[] = [];

      origMats.forEach((m) => {
        const std = m as THREE.MeshStandardMaterial;
        const texName = (std?.userData?.textureName as string | undefined) || null;
        const resolvedTexId =
          (std?.userData?.textureId as string | undefined) ||
          (texName ? texturesByName.get(texName) || null : null);

        slots.push({
          color: std?.color ? '#' + std.color.getHexString() : '#ffffff',
          roughness: std?.roughness ?? 0.6,
          metalness: std?.metalness ?? 0.1,
          side: std?.side,
          alphaTest: std?.alphaTest ?? 0,
          textureId: resolvedTexId,
          textureName: texName,
        });

        const mc = std ? std.clone() : new THREE.MeshStandardMaterial();
        // Strip map when we can re-link from project textures to keep file compact
        if (resolvedTexId && mc.map) {
          mc.map = null;
        }
        clonedMats.push(mc);
      });

      cloned.material = Array.isArray(src.material) ? clonedMats : clonedMats[0];
      bindings.push({
        nodeGoId: goId,
        nodeName: src.name || '',
        meshIndex: meshCounter++,
        slots,
      });
    }

    for (const child of src.children) {
      const cc = walk(child);
      if (cc) cloned.add(cc);
    }
    return cloned;
  };

  const clone = walk(obj);
  return { clone, materialBindings: bindings };
}

export async function buildProjectArchiveBlob(params: {
  projectName: string;
  gameObjects: GameObjectData[];
  nextId: number;
  assetFolders: AssetFolder[];
  currentFolderId: string | null;
  textures: TextureAsset[];
  models: ModelAsset[];
  materials: MaterialAsset[];
  editorCamera?: THREE.PerspectiveCamera | null;
  orbitTarget?: THREE.Vector3 | null;
}): Promise<{ blob: Blob; filename: string; project: NovaProjectFile }> {
  const zip = new JSZip();
  const safeName = (params.projectName.trim() || 'MonProjet3D').replace(/[\\/:*?"<>|]/g, '_');

  const objToGoId = new Map<THREE.Object3D, number>();
  params.gameObjects.forEach((g) => {
    objToGoId.set(g.object3D, g.id);
  });

  const texturesByName = new Map<string, string>();
  params.textures.forEach((t) => {
    if (!texturesByName.has(t.name)) texturesByName.set(t.name, t.id);
  });

  const serializedTextures: SerializedTextureAsset[] = params.textures.map((t) => ({
    id: t.id,
    name: t.name,
    url: t.url,
    folderId: t.folderId,
  }));

  const serializedModels: SerializedModelAsset[] = params.models.map((m) => {
    const { clone } = cloneWithoutEditorHelpersForSave(
      m.template,
      new Map(),
      texturesByName
    );
    return {
      id: m.id,
      name: m.name,
      ext: m.ext,
      folderId: m.folderId,
      partCount: m.partCount,
      templateJson: ((clone || m.template).toJSON() as unknown) as Record<string, unknown>,
    };
  });

  const serializedObjects: SerializedGameObject[] = [];

  for (const go of params.gameObjects) {
    const base: SerializedGameObject = {
      id: go.id,
      name: go.name,
      type: go.type,
      active: go.active,
      parentId: go.parentId ?? null,
      position: [go.object3D.position.x, go.object3D.position.y, go.object3D.position.z],
      rotation: [go.object3D.rotation.x, go.object3D.rotation.y, go.object3D.rotation.z],
      scale: [go.object3D.scale.x, go.object3D.scale.y, go.object3D.scale.z],
      components: JSON.parse(JSON.stringify(go.components)) as EngineComponent[],
      meta: {
        primitiveKind: go.meta.primitiveKind,
        textureId:
          go.meta.textureId ??
          (go.meta.textureName ? texturesByName.get(go.meta.textureName) ?? null : null),
        textureName: go.meta.textureName ?? null,
        tileX: go.meta.tileX,
        tileY: go.meta.tileY,
        sourceFile: go.meta.sourceFile,
        materialId: go.meta.materialId ?? null,
      },
    };

    if (go.type === 'camera' && go.object3D instanceof THREE.PerspectiveCamera) {
      base.meta.isMain = Boolean(go.meta.isMain);
      base.meta.controlMode = go.meta.controlMode || 'fps_terrain';
      base.meta.moveSpeed = go.meta.moveSpeed ?? 9;
      base.meta.fov = go.object3D.fov;
      base.meta.near = go.object3D.near;
      base.meta.far = go.object3D.far;
    } else if (go.type === 'light' && go.object3D instanceof THREE.DirectionalLight) {
      base.meta.lightColor = '#' + go.object3D.color.getHexString();
      base.meta.lightIntensity = go.object3D.intensity;
      base.meta.castShadow = go.object3D.castShadow;
      base.meta.sunSettings = go.meta.sunSettings ? { ...go.meta.sunSettings } : undefined;
    } else if (go.type === 'terrain' && go.object3D instanceof THREE.Mesh) {
      const posAttr = go.object3D.geometry.attributes.position;
      const heights: number[] = [];
      for (let i = 0; i < posAttr.count; i++) {
        heights.push(Number(posAttr.getY(i).toFixed(4)));
      }
      const mat = go.object3D.material as THREE.MeshStandardMaterial;
      base.meta.width = go.meta.width ?? 40;
      base.meta.depth = go.meta.depth ?? 40;
      base.meta.segments = go.meta.segments ?? 128;
      base.meta.hillHeight = go.meta.hillHeight ?? 2.8;
      base.meta.noiseScale = go.meta.noiseScale ?? 0.12;
      base.meta.heights = heights;
      base.meta.terrainColor = mat?.color ? '#' + mat.color.getHexString() : '#ffffff';
      base.meta.terrainRoughness = mat?.roughness ?? 0.92;
      base.meta.terrainMetalness = mat?.metalness ?? 0.02;

      if (go.meta.terrainSplat) {
        const splatPath = `splats/terrain_${go.id}.bin`;
        zip.file(splatPath, go.meta.terrainSplat.splatData);
        base.meta.splatSize = go.meta.terrainSplat.splatSize;
        base.meta.splatBinPath = splatPath;
        base.meta.layers = go.meta.terrainSplat.layers.map((l) => ({ ...l }));
      }
    } else if (go.type === 'mesh') {
      const { clone, materialBindings } = cloneWithoutEditorHelpersForSave(
        go.object3D,
        objToGoId,
        texturesByName,
        true
      );
      base.materialBindings = materialBindings;
      if (!go.meta.primitiveKind && clone) {
        base.object3DJson = (clone.toJSON() as unknown) as Record<string, unknown>;
      }
    } else if (go.type === 'model') {
      if (!go.parentId) {
        const { clone, materialBindings } = cloneWithoutEditorHelpersForSave(
          go.object3D,
          objToGoId,
          texturesByName
        );
        base.materialBindings = materialBindings;
        if (clone) {
          base.object3DJson = (clone.toJSON() as unknown) as Record<string, unknown>;
        }
      }
    }

    serializedObjects.push(base);
  }

  const project: NovaProjectFile = {
    format: 'nova3d-project',
    version: 1,
    projectName: safeName,
    savedAt: new Date().toISOString(),
    nextId: params.nextId,
    currentFolderId: params.currentFolderId,
    assetFolders: params.assetFolders.map((f) => ({ ...f })),
    textures: serializedTextures,
    models: serializedModels,
    materials: params.materials.map((material) => ({ ...material })),
    gameObjects: serializedObjects,
    editorCamera:
      params.editorCamera && params.orbitTarget
        ? {
            position: [
              params.editorCamera.position.x,
              params.editorCamera.position.y,
              params.editorCamera.position.z,
            ],
            target: [
              params.orbitTarget.x,
              params.orbitTarget.y,
              params.orbitTarget.z,
            ],
          }
        : undefined,
  };

  zip.file('project.json', JSON.stringify(project));
  const blob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  return {
    blob,
    filename: `${safeName}.nova3d`,
    project,
  };
}

export async function saveProjectToLocalDisk(
  blob: Blob,
  filename: string
): Promise<'saved_picker' | 'downloaded' | 'cancelled'> {
  type PickerWindow = Window & {
    showSaveFilePicker?: (options?: {
      suggestedName?: string;
      types?: Array<{ description?: string; accept: Record<string, string[]> }>;
    }) => Promise<{
      createWritable: () => Promise<{
        write: (data: Blob) => Promise<void>;
        close: () => Promise<void>;
      }>;
    }>;
  };

  const w = window as PickerWindow;
  if (typeof w.showSaveFilePicker === 'function') {
    try {
      const handle = await w.showSaveFilePicker({
        suggestedName: filename,
        types: [
          {
            description: 'Projet NovaEngine 3D',
            accept: { 'application/octet-stream': ['.nova3d'] },
          },
        ],
      });
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return 'saved_picker';
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return 'cancelled';
      }
      // SecurityError inside cross-origin iframe -> gracefully fall back to browser download
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return 'downloaded';
}

export async function readProjectFileFromDisk(
  file: File
): Promise<{ project: NovaProjectFile; splatBins: Map<string, Uint8Array> }> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const splatBins = new Map<string, Uint8Array>();

  const isZip = bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b;
  if (isZip) {
    const zip = await JSZip.loadAsync(buffer);
    const jsonEntry = zip.file('project.json');
    if (!jsonEntry) {
      throw new Error('Fichier project.json introuvable dans cette archive .nova3d');
    }
    const jsonStr = await jsonEntry.async('string');
    const project = JSON.parse(jsonStr) as NovaProjectFile;

    for (const entryPath of Object.keys(zip.files)) {
      if (entryPath.startsWith('splats/') && !zip.files[entryPath].dir) {
        const bin = await zip.files[entryPath].async('uint8array');
        splatBins.set(entryPath, bin);
      }
    }
    return { project, splatBins };
  }

  const text = new TextDecoder().decode(bytes);
  const project = JSON.parse(text) as NovaProjectFile;
  for (const g of project.gameObjects || []) {
    if (g.meta?.splatBase64 && g.meta?.splatBinPath) {
      splatBins.set(g.meta.splatBinPath, base64ToUint8(g.meta.splatBase64));
    }
  }
  return { project, splatBins };
}

export function loadTextureAssetFromSaved(
  saved: SerializedTextureAsset,
  maxAnisotropy: number
): Promise<TextureAsset> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const tex = new THREE.Texture(img);
      tex.needsUpdate = true;
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = maxAnisotropy;
      resolve({
        id: saved.id,
        name: saved.name,
        url: saved.url,
        texture: tex,
        folderId: saved.folderId ?? null,
      });
    };
    img.onerror = () => reject(new Error(`Impossible de charger la texture ${saved.name}`));
    img.src = saved.url;
  });
}

export function applyMaterialBindingsToSubtree(
  root: THREE.Object3D,
  bindings: SerializedNodeMaterialEntry[] | undefined,
  textureMap: Map<string, TextureAsset>,
  tileX = 1,
  tileY = 1
): void {
  if (!bindings || bindings.length === 0) return;

  const meshes: THREE.Mesh[] = [];
  root.traverse((c) => {
    if (c instanceof THREE.Mesh && !c.userData?.editorOnly) {
      meshes.push(c);
    }
  });

  bindings.forEach((entry) => {
    const targetMesh = meshes[entry.meshIndex];
    if (!targetMesh) return;

    const currentMats = Array.isArray(targetMesh.material)
      ? targetMesh.material
      : [targetMesh.material];

    const updatedMats = entry.slots.map((slot, slotIdx) => {
      const existing = currentMats[slotIdx] as THREE.MeshStandardMaterial | undefined;
      const mat =
        existing instanceof THREE.MeshStandardMaterial
          ? existing
          : new THREE.MeshStandardMaterial();

      mat.color.set(slot.color || '#ffffff');
      mat.roughness = slot.roughness ?? 0.6;
      mat.metalness = slot.metalness ?? 0.1;
      mat.alphaTest = slot.alphaTest ?? 0;
      if (slot.side !== undefined) mat.side = slot.side;

      const texAsset = slot.textureId ? textureMap.get(slot.textureId) : undefined;
      if (texAsset) {
        const cloned = texAsset.texture.clone();
        cloned.needsUpdate = true;
        cloned.wrapS = THREE.RepeatWrapping;
        cloned.wrapT = THREE.RepeatWrapping;
        cloned.repeat.set(tileX, tileY);
        cloned.colorSpace = THREE.SRGBColorSpace;
        mat.map = cloned;
        mat.userData.textureId = texAsset.id;
        mat.userData.textureName = texAsset.name;
      } else if (slot.textureName) {
        mat.userData.textureName = slot.textureName;
      }
      mat.needsUpdate = true;
      return mat;
    });

    targetMesh.material = Array.isArray(targetMesh.material)
      ? updatedMats
      : updatedMats[0];
  });
}

export function restoreTerrainFromSerialized(
  sgo: SerializedGameObject,
  textures: TextureAsset[],
  textureMap: Map<string, TextureAsset>,
  splatBins: Map<string, Uint8Array>,
  isSoftwareGl: boolean
): THREE.Mesh {
  const width = sgo.meta.width ?? 40;
  const depth = sgo.meta.depth ?? 40;
  const segments = sgo.meta.segments ?? 128;

  const geom = new THREE.PlaneGeometry(width, depth, segments, segments);
  geom.rotateX(-Math.PI / 2);

  if (Array.isArray(sgo.meta.heights) && sgo.meta.heights.length > 0) {
    const pos = geom.attributes.position;
    const count = Math.min(pos.count, sgo.meta.heights.length);
    for (let i = 0; i < count; i++) {
      pos.setY(i, sgo.meta.heights[i]);
    }
    pos.needsUpdate = true;
    geom.computeVertexNormals();
    geom.computeBoundingBox();
    geom.computeBoundingSphere();
  }

  const { material, splatRuntime } = createTerrainSplatMaterial(textures);
  if (sgo.meta.terrainColor) material.color.set(sgo.meta.terrainColor);
  if (sgo.meta.terrainRoughness !== undefined) material.roughness = sgo.meta.terrainRoughness;
  if (sgo.meta.terrainMetalness !== undefined) material.metalness = sgo.meta.terrainMetalness;

  const mesh = new THREE.Mesh(geom, material);
  mesh.receiveShadow = !isSoftwareGl;
  mesh.castShadow = !isSoftwareGl;

  // Restore binary splatmap
  const bin = sgo.meta.splatBinPath ? splatBins.get(sgo.meta.splatBinPath) : undefined;
  if (bin && bin.length === splatRuntime.splatData.length) {
    splatRuntime.splatData.set(bin);
    splatRuntime.splatTexture.needsUpdate = true;
  }

  const dummyGo: GameObjectData = {
    id: sgo.id,
    name: sgo.name,
    type: 'terrain',
    object3D: mesh,
    active: sgo.active,
    meta: {
      width,
      depth,
      segments,
      hillHeight: sgo.meta.hillHeight ?? 2.8,
      noiseScale: sgo.meta.noiseScale ?? 0.12,
      terrainSplat: splatRuntime,
    },
    components: [],
  };

  if (Array.isArray(sgo.meta.layers)) {
    sgo.meta.layers.forEach((layer, idx) => {
      if (idx < 0 || idx > 3) return;
      const texAsset =
        textureMap.get(layer.textureId) ||
        textures.find((t) => t.name === layer.textureName);
      if (texAsset) {
        updateTerrainLayerTexture(dummyGo, idx, texAsset);
      }
      updateTerrainLayerTiling(dummyGo, idx, layer.tileX ?? 8, layer.tileY ?? 8);
    });
  }

  (mesh.userData as { _restoredSplat?: typeof splatRuntime })._restoredSplat = splatRuntime;
  return mesh;
}
