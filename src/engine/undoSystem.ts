import * as THREE from 'three';
import type {
  EngineComponent,
  GameObjectData,
  GameObjectType,
  TerrainLayerConfig,
} from '../types/engine';

export interface UndoMeshMatSlotState {
  colorHex: number;
  roughness: number;
  metalness: number;
  map: THREE.Texture | null;
  repeatX: number;
  repeatY: number;
  textureId: string | null;
  textureName: string | null;
}

export interface UndoMeshState {
  mesh: THREE.Mesh;
  originalMaterial: THREE.Material | THREE.Material[];
  slots: UndoMeshMatSlotState[];
}

export interface UndoMeshGeomState {
  mesh: THREE.Mesh;
  geometry: THREE.BufferGeometry;
}

export interface UndoTerrainState {
  heights?: Float32Array;
  splatData?: Uint8Array;
  layers?: TerrainLayerConfig[];
  layerTextures?: THREE.Texture[];
  layerTiles?: Array<[number, number]>;
  terrainMat?: { colorHex: number; roughness: number; metalness: number };
}

export interface UndoObjectState {
  id: number;
  name: string;
  type: GameObjectType;
  active: boolean;
  parentId: number | null;
  object3D: THREE.Object3D;
  position: THREE.Vector3;
  rotation: THREE.Euler;
  scale: THREE.Vector3;
  components: EngineComponent[];
  meta: GameObjectData['meta'];
  meshMaterials?: UndoMeshState[];
  meshGeometries?: UndoMeshGeomState[];
  lightProps?: { colorHex: number; intensity: number };
  camProps?: { fov: number };
  terrainState?: UndoTerrainState;
}

export interface UndoSnapshot {
  label: string;
  nextId: number;
  selectedIds: number[];
  selectedId: number | null;
  hasTerrainHeights: boolean;
  hasTerrainSplat: boolean;
  hasMeshGeometry: boolean;
  editModePolyMesh?: unknown;
  items: UndoObjectState[];
}

export function captureUndoSnapshot(params: {
  label: string;
  gameObjects: GameObjectData[];
  nextId: number;
  selectedIds: number[];
  selectedId: number | null;
  includeTerrainHeights?: boolean;
  includeTerrainSplat?: boolean;
  includeMeshGeometry?: boolean;
  editModePolyMesh?: unknown;
}): UndoSnapshot {
  const includeHeights = Boolean(params.includeTerrainHeights);
  const includeSplat = Boolean(params.includeTerrainSplat);
  const includeGeom = Boolean(params.includeMeshGeometry);

  const items: UndoObjectState[] = params.gameObjects.map((go) => {
    const item: UndoObjectState = {
      id: go.id,
      name: go.name,
      type: go.type,
      active: go.active,
      parentId: go.parentId ?? null,
      object3D: go.object3D,
      position: go.object3D.position.clone(),
      rotation: go.object3D.rotation.clone(),
      scale: go.object3D.scale.clone(),
      components: JSON.parse(JSON.stringify(go.components)) as EngineComponent[],
      meta: { ...go.meta },
    };

    if (go.type === 'mesh' || go.type === 'model') {
      const meshMaterials: UndoMeshState[] = [];
      const meshGeometries: UndoMeshGeomState[] = [];
      go.object3D.traverse((c) => {
        if (c instanceof THREE.Mesh && !c.userData?.editorOnly && c.material) {
          const mats = Array.isArray(c.material) ? c.material : [c.material];
          const slots: UndoMeshMatSlotState[] = mats.map((m) => {
            const std = m as THREE.MeshStandardMaterial;
            return {
              colorHex: std.color ? std.color.getHex() : 0xffffff,
              roughness: std.roughness ?? 0.6,
              metalness: std.metalness ?? 0.1,
              map: std.map ?? null,
              repeatX: std.map?.repeat?.x ?? 1,
              repeatY: std.map?.repeat?.y ?? 1,
              textureId: (std.userData?.textureId as string | undefined) ?? null,
              textureName: (std.userData?.textureName as string | undefined) ?? null,
            };
          });
          meshMaterials.push({ mesh: c, originalMaterial: c.material, slots });
          if (includeGeom && c.geometry) {
            meshGeometries.push({ mesh: c, geometry: c.geometry.clone() });
          }
        }
      });
      item.meshMaterials = meshMaterials;
      if (includeGeom && meshGeometries.length > 0) {
        item.meshGeometries = meshGeometries;
      }
    } else if (go.type === 'light' && go.object3D instanceof THREE.DirectionalLight) {
      item.lightProps = {
        colorHex: go.object3D.color.getHex(),
        intensity: go.object3D.intensity,
      };
    } else if (go.type === 'camera' && go.object3D instanceof THREE.PerspectiveCamera) {
      item.camProps = {
        fov: go.object3D.fov,
      };
    } else if (go.type === 'terrain' && go.object3D instanceof THREE.Mesh) {
      const terrainState: UndoTerrainState = {};
      const mat = go.object3D.material as THREE.MeshStandardMaterial;
      if (mat) {
        terrainState.terrainMat = {
          colorHex: mat.color ? mat.color.getHex() : 0xffffff,
          roughness: mat.roughness ?? 0.92,
          metalness: mat.metalness ?? 0.02,
        };
      }
      if (includeHeights) {
        const posAttr = go.object3D.geometry.attributes.position;
        const arr = new Float32Array(posAttr.count);
        for (let i = 0; i < posAttr.count; i++) {
          arr[i] = posAttr.getY(i);
        }
        terrainState.heights = arr;
      }
      if (includeSplat && go.meta.terrainSplat) {
        const splat = go.meta.terrainSplat;
        terrainState.splatData = new Uint8Array(splat.splatData);
        terrainState.layers = splat.layers.map((l) => ({ ...l }));
        terrainState.layerTextures = [
          splat.uniforms.uTex0.value,
          splat.uniforms.uTex1.value,
          splat.uniforms.uTex2.value,
          splat.uniforms.uTex3.value,
        ];
        terrainState.layerTiles = [
          [splat.uniforms.uTile0.value.x, splat.uniforms.uTile0.value.y],
          [splat.uniforms.uTile1.value.x, splat.uniforms.uTile1.value.y],
          [splat.uniforms.uTile2.value.x, splat.uniforms.uTile2.value.y],
          [splat.uniforms.uTile3.value.x, splat.uniforms.uTile3.value.y],
        ];
      }
      item.terrainState = terrainState;
    }

    return item;
  });

  return {
    label: params.label,
    nextId: params.nextId,
    selectedIds: [...params.selectedIds],
    selectedId: params.selectedId,
    hasTerrainHeights: includeHeights,
    hasTerrainSplat: includeSplat,
    hasMeshGeometry: includeGeom,
    editModePolyMesh: params.editModePolyMesh,
    items,
  };
}

export function restoreUndoSnapshot(params: {
  snap: UndoSnapshot;
  scene: THREE.Scene;
  editorOnlyGroup: THREE.Group | null;
  currentGameObjects: GameObjectData[];
  disposeVisualizers: (obj: THREE.Object3D) => void;
}): GameObjectData[] {
  const { snap, scene, editorOnlyGroup, currentGameObjects, disposeVisualizers } = params;
  const restoredIds = new Set(snap.items.map((it) => it.id));

  // Detach any objects created after this snapshot
  for (const curGo of currentGameObjects) {
    disposeVisualizers(curGo.object3D);
    if (!restoredIds.has(curGo.id)) {
      curGo.object3D.parent?.remove(curGo.object3D);
      if (curGo.meta.cameraHelper && editorOnlyGroup) {
        editorOnlyGroup.remove(curGo.meta.cameraHelper);
      }
    }
  }

  const goById = new Map<number, GameObjectData>();
  const restoredList: GameObjectData[] = [];

  for (const item of snap.items) {
    const obj = item.object3D;
    obj.position.copy(item.position);
    obj.rotation.copy(item.rotation);
    obj.scale.copy(item.scale);
    obj.visible = item.active;
    obj.userData.gameObjectId = item.id;

    if (item.meshGeometries) {
      for (const gEntry of item.meshGeometries) {
        gEntry.mesh.geometry = gEntry.geometry.clone();
      }
    }

    if (item.meshMaterials) {
      for (const mEntry of item.meshMaterials) {
        mEntry.mesh.material = mEntry.originalMaterial;
        const curMats = Array.isArray(mEntry.mesh.material)
          ? mEntry.mesh.material
          : [mEntry.mesh.material];
        mEntry.slots.forEach((slot, idx) => {
          const mat = curMats[idx] as THREE.MeshStandardMaterial | undefined;
          if (!mat) return;
          if (mat.color) mat.color.setHex(slot.colorHex);
          mat.roughness = slot.roughness;
          mat.metalness = slot.metalness;
          mat.map = slot.map;
          if (mat.map) {
            mat.map.repeat.set(slot.repeatX, slot.repeatY);
          }
          mat.userData.textureId = slot.textureId;
          mat.userData.textureName = slot.textureName;
          mat.needsUpdate = true;
        });
      }
    }

    if (item.lightProps && obj instanceof THREE.DirectionalLight) {
      obj.color.setHex(item.lightProps.colorHex);
      obj.intensity = item.lightProps.intensity;
    }

    if (item.camProps && obj instanceof THREE.PerspectiveCamera) {
      obj.fov = item.camProps.fov;
      obj.updateProjectionMatrix();
      item.meta.cameraHelper?.update();
    }

    if (item.terrainState && obj instanceof THREE.Mesh) {
      const ts = item.terrainState;
      if (ts.terrainMat) {
        const mat = obj.material as THREE.MeshStandardMaterial;
        if (mat) {
          if (mat.color) mat.color.setHex(ts.terrainMat.colorHex);
          mat.roughness = ts.terrainMat.roughness;
          mat.metalness = ts.terrainMat.metalness;
        }
      }
      if (ts.heights) {
        const pos = obj.geometry.attributes.position;
        const count = Math.min(pos.count, ts.heights.length);
        for (let i = 0; i < count; i++) {
          pos.setY(i, ts.heights[i]);
        }
        pos.needsUpdate = true;
        obj.geometry.computeVertexNormals();
        obj.geometry.computeBoundingBox();
        obj.geometry.computeBoundingSphere();
      }
      if (ts.splatData && item.meta.terrainSplat) {
        const splat = item.meta.terrainSplat;
        splat.splatData.set(ts.splatData);
        splat.splatTexture.needsUpdate = true;
        if (ts.layers) {
          splat.layers = ts.layers.map((l) => ({ ...l }));
        }
        if (ts.layerTextures) {
          splat.uniforms.uTex0.value = ts.layerTextures[0];
          splat.uniforms.uTex1.value = ts.layerTextures[1];
          splat.uniforms.uTex2.value = ts.layerTextures[2];
          splat.uniforms.uTex3.value = ts.layerTextures[3];
        }
        if (ts.layerTiles) {
          splat.uniforms.uTile0.value.set(ts.layerTiles[0][0], ts.layerTiles[0][1]);
          splat.uniforms.uTile1.value.set(ts.layerTiles[1][0], ts.layerTiles[1][1]);
          splat.uniforms.uTile2.value.set(ts.layerTiles[2][0], ts.layerTiles[2][1]);
          splat.uniforms.uTile3.value.set(ts.layerTiles[3][0], ts.layerTiles[3][1]);
        }
      }
    }

    const restoredGo: GameObjectData = {
      id: item.id,
      name: item.name,
      type: item.type,
      object3D: obj,
      active: item.active,
      parentId: item.parentId,
      meta: { ...item.meta },
      components: JSON.parse(JSON.stringify(item.components)) as EngineComponent[],
    };
    goById.set(restoredGo.id, restoredGo);
    restoredList.push(restoredGo);
  }

  // Re-attach scene graph parents & camera helpers cleanly
  for (const go of restoredList) {
    if (go.parentId) {
      const parentGo = goById.get(go.parentId);
      if (parentGo && go.object3D.parent !== parentGo.object3D) {
        parentGo.object3D.add(go.object3D);
      }
    } else if (go.object3D.parent !== scene) {
      scene.add(go.object3D);
    }
    if (go.type === 'camera' && go.meta.cameraHelper && editorOnlyGroup) {
      if (go.meta.cameraHelper.parent !== editorOnlyGroup) {
        editorOnlyGroup.add(go.meta.cameraHelper);
      }
      go.meta.cameraHelper.update();
    }
  }

  return restoredList;
}
