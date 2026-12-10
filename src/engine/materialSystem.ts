import * as THREE from 'three';
import type { GameObjectData, MaterialAsset, TextureAsset } from '../types/engine';

export function createDefaultMaterialAsset(name = 'Nouveau matériau'): MaterialAsset {
  return {
    id: `mat_${Math.random().toString(36).slice(2, 11)}`,
    name,
    color: '#ffffff',
    roughness: 0.6,
    metalness: 0,
    textureId: null,
    textureName: null,
    tileX: 1,
    tileY: 1,
    doubleSided: false,
    alphaClip: false,
    alphaCutoff: 0.5,
    folderId: null,
  };
}

function resolveTexture(asset: MaterialAsset, textures: TextureAsset[]): TextureAsset | undefined {
  return asset.textureId
    ? textures.find((item) => item.id === asset.textureId)
    : asset.textureName
      ? textures.find((item) => item.name === asset.textureName)
      : undefined;
}

export function createMaterialInstance(
  asset: MaterialAsset,
  textures: TextureAsset[]
): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    color: asset.color || '#ffffff',
    roughness: THREE.MathUtils.clamp(asset.roughness ?? 0.6, 0, 1),
    metalness: THREE.MathUtils.clamp(asset.metalness ?? 0, 0, 1),
    side: asset.doubleSided ? THREE.DoubleSide : THREE.FrontSide,
    alphaTest: asset.alphaClip ? THREE.MathUtils.clamp(asset.alphaCutoff, 0, 1) : 0,
    transparent: false,
    depthWrite: true,
  });

  const texture = resolveTexture(asset, textures);
  if (texture) {
    const map = texture.texture.clone();
    map.needsUpdate = true;
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(Math.max(0.01, asset.tileX || 1), Math.max(0.01, asset.tileY || 1));
    map.colorSpace = THREE.SRGBColorSpace;
    material.map = map;
    material.userData.textureId = texture.id;
    material.userData.textureName = texture.name;
  }

  material.userData.materialAssetId = asset.id;
  material.userData.materialAssetName = asset.name;
  material.userData.materialTileX = asset.tileX;
  material.userData.materialTileY = asset.tileY;
  material.needsUpdate = true;
  return material;
}

function visitOwnedMeshes(
  root: THREE.Object3D,
  onMesh: (mesh: THREE.Mesh) => void
): void {
  const stopAtChildGameObjects = root instanceof THREE.Mesh;
  const walk = (node: THREE.Object3D) => {
    if (
      node !== root &&
      stopAtChildGameObjects &&
      typeof node.userData?.gameObjectId === 'number'
    ) {
      return;
    }
    if (node instanceof THREE.Mesh && !node.userData.editorOnly && node.geometry) {
      onMesh(node);
    }
    for (const child of node.children) {
      walk(child);
    }
  };
  walk(root);
}

export function applyMaterialAssetToGameObject(
  gameObject: GameObjectData,
  asset: MaterialAsset,
  textures: TextureAsset[]
): number {
  const material = createMaterialInstance(asset, textures);
  let assignedMeshes = 0;

  visitOwnedMeshes(gameObject.object3D, (child) => {
    child.material = material;
    assignedMeshes++;
  });

  if (assignedMeshes > 0) {
    gameObject.meta.materialId = asset.id;
    gameObject.meta.textureId = asset.textureId;
    gameObject.meta.textureName = asset.textureName;
    gameObject.meta.tileX = asset.tileX;
    gameObject.meta.tileY = asset.tileY;
  } else {
    material.dispose();
    material.map?.dispose();
  }

  return assignedMeshes;
}

export function updateMaterialAssetOnAssignedObjects(
  gameObjects: GameObjectData[],
  asset: MaterialAsset,
  textures: TextureAsset[]
): number {
  const texture = resolveTexture(asset, textures);
  let sharedNewMap: THREE.Texture | null | undefined;
  let updated = 0;

  for (const gameObject of gameObjects) {
    if (gameObject.meta.materialId !== asset.id) continue;
    let foundMesh = false;

    visitOwnedMeshes(gameObject.object3D, (child) => {
      foundMesh = true;
      const mats = Array.isArray(child.material) ? child.material : [child.material];

      for (const entry of mats) {
        if (!(entry instanceof THREE.MeshStandardMaterial) ||
            entry.userData.materialAssetId !== asset.id) continue;

        entry.color.set(asset.color || '#ffffff');
        entry.roughness = THREE.MathUtils.clamp(asset.roughness ?? 0.6, 0, 1);
        entry.metalness = THREE.MathUtils.clamp(asset.metalness ?? 0, 0, 1);
        entry.side = asset.doubleSided ? THREE.DoubleSide : THREE.FrontSide;
        entry.alphaTest = asset.alphaClip
          ? THREE.MathUtils.clamp(asset.alphaCutoff, 0, 1)
          : 0;
        entry.transparent = false;
        entry.depthWrite = true;
        entry.userData.materialAssetName = asset.name;

        const targetTextureId = texture?.id ?? null;
        const currentTextureId = (entry.userData.textureId as string | null | undefined) ?? null;
        const tileX = Math.max(0.01, asset.tileX || 1);
        const tileY = Math.max(0.01, asset.tileY || 1);
        const mapNeedsUpdate =
          currentTextureId !== targetTextureId ||
          (targetTextureId !== null &&
            (entry.userData.materialTileX !== tileX || entry.userData.materialTileY !== tileY));

        if (mapNeedsUpdate) {
          if (sharedNewMap === undefined) {
            if (texture) {
              sharedNewMap = texture.texture.clone();
              sharedNewMap.wrapS = THREE.RepeatWrapping;
              sharedNewMap.wrapT = THREE.RepeatWrapping;
              sharedNewMap.repeat.set(tileX, tileY);
              sharedNewMap.colorSpace = THREE.SRGBColorSpace;
              sharedNewMap.needsUpdate = true;
            } else {
              sharedNewMap = null;
            }
          }
          entry.map = sharedNewMap;
        }

        entry.userData.textureId = targetTextureId;
        entry.userData.textureName = texture?.name ?? null;
        entry.userData.materialTileX = tileX;
        entry.userData.materialTileY = tileY;
        entry.needsUpdate = true;
        updated++;
      }
    });

    if (foundMesh) {
      gameObject.meta.textureId = asset.textureId;
      gameObject.meta.textureName = asset.textureName;
      gameObject.meta.tileX = asset.tileX;
      gameObject.meta.tileY = asset.tileY;
    }
  }

  return updated;
}
