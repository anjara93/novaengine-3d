import type { ChangeEvent } from 'react';
import * as THREE from 'three';
import type {
  CameraControlMode,
  EngineComponent,
  GameObjectData,
  SculptTool,
  SunSettings,
  TerrainBrushShape,
  TerrainNeighborDirection,
  TerrainNeighborFillMode,
  TextureAsset,
} from '../types/engine';
import { getOccupiedTerrainNeighbors } from '../engine/terrainSystem';
import { AddComponentMenu, type AddableColliderKind, type AddableComponentKind } from './AddComponentMenu';
import { ColliderSection } from './ColliderSection';
import { VolumeProfileSection } from './VolumeProfileSection';
import { createDefaultSunSettings } from '../engine/volumeProfile';

function RangeRow({
  label,
  value,
  min,
  max,
  step = 0.01,
  onChange,
  suffix = '',
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  suffix?: string;
}) {
  return (
    <label className="flex flex-col gap-1 text-[10.5px] text-zinc-400">
      <span className="flex items-center justify-between">
        <span>{label}</span>
        <span className="font-mono-num text-zinc-200">{Number(value.toFixed(4))}{suffix}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-blue-500"
      />
    </label>
  );
}

function ToggleRow({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-2 text-[10.5px] text-zinc-300 cursor-pointer">
      <span>{label}</span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="accent-blue-500"
      />
    </label>
  );
}

interface InspectorPanelProps {
  selectedObject: GameObjectData | null;
  selectedObjects: GameObjectData[];
  allObjects: GameObjectData[];
  textures: TextureAsset[];
  sculptTool: SculptTool;
  sculptRadius: number;
  sculptStrength: number;
  sculptTargetHeight: number;
  brushShape: TerrainBrushShape;
  brushHardness: number;
  brushAngle: number;
  paintLayerIndex: number;
  neighborFillMode: TerrainNeighborFillMode;
  transformRevision: number;
  onRename: (id: number, name: string) => void;
  onToggleActive: (id: number, active: boolean) => void;
  onBatchToggleActive: (active: boolean) => void;
  onBatchAddCollider: (kind: AddableColliderKind) => void;
  onBatchDeleteSelected: () => void;
  onTransformChange: (
    id: number,
    prop: 'position' | 'rotation' | 'scale',
    axis: 'x' | 'y' | 'z',
    value: number
  ) => void;
  onMaterialColorChange: (id: number, hex: string) => void;
  onMaterialRoughnessChange: (id: number, val: number) => void;
  onMaterialMetalnessChange: (id: number, val: number) => void;
  onAssignTextureById: (id: number, texId: string) => void;
  onTilingChange: (id: number, tx: number, ty: number) => void;
  onUploadTextures: (files: FileList) => void;
  onTerrainGenerate: (id: number, hillHeight: number, noiseScale: number) => void;
  onTerrainFlatten: (id: number) => void;
  onTerrainFlattenToHeight: (id: number, heightY: number) => void;
  onSculptToolChange: (tool: SculptTool) => void;
  onSculptRadiusChange: (r: number) => void;
  onSculptStrengthChange: (s: number) => void;
  onSculptTargetHeightChange: (h: number) => void;
  onBrushShapeChange: (shape: TerrainBrushShape) => void;
  onBrushHardnessChange: (hardness: number) => void;
  onBrushAngleChange: (angle: number) => void;
  onPaintLayerIndexChange: (layerIndex: number) => void;
  onTerrainLayerTextureChange: (id: number, layerIndex: number, texId: string) => void;
  onTerrainLayerTilingChange: (id: number, layerIndex: number, tx: number, ty: number) => void;
  onNeighborFillModeChange: (mode: TerrainNeighborFillMode) => void;
  onCreateNeighborTerrain: (sourceId: number, direction: TerrainNeighborDirection) => void;
  onSelectObjectById: (id: number) => void;
  onCameraMainChange: (id: number, isMain: boolean) => void;
  onCameraFovChange: (id: number, fov: number) => void;
  onCameraControlModeChange: (id: number, mode: CameraControlMode) => void;
  onCameraSpeedChange: (id: number, speed: number) => void;
  onLightColorChange: (id: number, hex: string) => void;
  onLightIntensityChange: (id: number, intensity: number) => void;
  onSunSettingsChange: (id: number, settings: SunSettings) => void;
  onAddComponent: (id: number, kind: AddableComponentKind) => void;
  onUpdateComponent: (id: number, updated: EngineComponent) => void;
  onAutoFitBoxCollider: (id: number, componentId: string) => void;
  onRemoveComponent: (id: number, componentId: string) => void;
  editingCollider: { goId: number; componentId: string } | null;
  onToggleEditCollider: (goId: number, componentId: string, editing: boolean) => void;
  onAssignMaterialSlotTexture: (id: number, slotIndex: number, texId: string) => void;
  onMaterialSlotColorChange: (id: number, slotIndex: number, hex: string) => void;
}

function getFirstMaterial(object3D: THREE.Object3D): THREE.MeshStandardMaterial | null {
  let found: THREE.MeshStandardMaterial | null = null;
  object3D.traverse((c) => {
    if (!found && c instanceof THREE.Mesh && !c.userData.editorOnly && c.material) {
      const mat = Array.isArray(c.material) ? c.material[0] : c.material;
      if (mat instanceof THREE.MeshStandardMaterial) {
        found = mat;
      }
    }
  });
  return found;
}

function objectHasMesh(object3D: THREE.Object3D): boolean {
  let found = false;
  object3D.traverse((c) => {
    if (c instanceof THREE.Mesh && !c.userData.editorOnly && c.geometry) {
      found = true;
    }
  });
  return found;
}

export function InspectorPanel({
  selectedObject,
  selectedObjects,
  allObjects,
  textures,
  sculptTool,
  sculptRadius,
  sculptStrength,
  sculptTargetHeight,
  brushShape,
  brushHardness,
  brushAngle,
  paintLayerIndex,
  neighborFillMode,
  transformRevision,
  onRename,
  onToggleActive,
  onBatchToggleActive,
  onBatchAddCollider,
  onBatchDeleteSelected,
  onTransformChange,
  onMaterialColorChange,
  onMaterialRoughnessChange,
  onMaterialMetalnessChange,
  onAssignTextureById,
  onTilingChange,
  onUploadTextures,
  onTerrainGenerate,
  onTerrainFlatten,
  onTerrainFlattenToHeight,
  onSculptToolChange,
  onSculptRadiusChange,
  onSculptStrengthChange,
  onSculptTargetHeightChange,
  onBrushShapeChange,
  onBrushHardnessChange,
  onBrushAngleChange,
  onPaintLayerIndexChange,
  onTerrainLayerTextureChange,
  onTerrainLayerTilingChange,
  onNeighborFillModeChange,
  onCreateNeighborTerrain,
  onSelectObjectById,
  onCameraMainChange,
  onCameraFovChange,
  onCameraControlModeChange,
  onCameraSpeedChange,
  onLightColorChange,
  onLightIntensityChange,
  onSunSettingsChange,
  onAddComponent,
  onUpdateComponent,
  onAutoFitBoxCollider,
  onRemoveComponent,
  editingCollider,
  onToggleEditCollider,
  onAssignMaterialSlotTexture,
  onMaterialSlotColorChange,
}: InspectorPanelProps) {
  if (selectedObjects.length > 1) {
    const anyMesh = selectedObjects.some((go) => objectHasMesh(go.object3D));
    const allActive = selectedObjects.every((go) => go.active);
    return (
      <div className="flex flex-col gap-2.5 text-[11px]">
        <div className="bg-[#1e2024] border border-[#2f333b] rounded overflow-hidden">
          <div className="bg-[#25282e] px-2.5 py-1.5 border-b border-[#2f333b] flex items-center justify-between">
            <span className="font-semibold text-zinc-100">Sélection Multiple</span>
            <span className="text-[10px] font-mono-num text-blue-300">
              {selectedObjects.length} objets
            </span>
          </div>
          <div className="p-2.5 flex flex-col gap-2">
            <div className="flex flex-wrap gap-1 max-h-28 overflow-y-auto">
              {selectedObjects.map((go) => (
                <span
                  key={go.id}
                  className="px-1.5 py-0.5 rounded bg-[#141518] border border-[#32363f] text-[10px] text-zinc-200 truncate max-w-[130px]"
                >
                  {go.name}
                </span>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-[#2f333b]">
              <button
                type="button"
                onClick={() => onBatchToggleActive(!allActive)}
                className="py-1.5 px-2 rounded bg-[#262a31] hover:bg-[#313640] border border-[#3a3f4a] text-zinc-200 cursor-pointer transition-colors"
              >
                {allActive ? 'Tout désactiver' : 'Tout activer'}
              </button>
              <button
                type="button"
                onClick={onBatchDeleteSelected}
                className="py-1.5 px-2 rounded bg-[#3a1f23] hover:bg-[#4c262b] border border-red-500/50 text-red-200 cursor-pointer transition-colors"
              >
                Tout supprimer
              </button>
            </div>
          </div>
        </div>

        <div className="bg-[#1e2024] border border-[#2f333b] rounded overflow-hidden">
          <div className="bg-[#25282e] px-2.5 py-1.5 border-b border-[#2f333b]">
            <span className="font-semibold text-zinc-100">Actions Physics Groupées</span>
          </div>
          <div className="p-2.5 flex flex-col gap-1.5">
            <button
              type="button"
              onClick={() => onBatchAddCollider('box_collider')}
              className="py-1.5 px-2.5 rounded bg-[#262a31] hover:bg-[#313640] border border-[#3a3f4a] text-zinc-100 text-left cursor-pointer transition-colors"
            >
              + Ajouter Box Collider ({selectedObjects.length})
            </button>
            <button
              type="button"
              disabled={!anyMesh}
              onClick={() => onBatchAddCollider('mesh_collider')}
              className={`py-1.5 px-2.5 rounded border text-left transition-colors ${
                anyMesh
                  ? 'bg-[#262a31] hover:bg-[#313640] border-[#3a3f4a] text-zinc-100 cursor-pointer'
                  : 'bg-[#1a1c20] border-[#292d35] text-zinc-500 cursor-not-allowed'
              }`}
            >
              + Ajouter Mesh Collider (objets 3D)
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!selectedObject) {
    return (
      <div className="text-zinc-400 text-xs text-center mt-8 px-4 leading-relaxed">
        Sélectionnez un ou plusieurs objets dans la scène ou la hiérarchie (Ctrl / Shift + Clic) pour modifier leurs propriétés.
      </div>
    );
  }

  // Keep transform inputs reactive when gizmo moves
  void transformRevision;

  const obj = selectedObject.object3D;
  const radToDeg = THREE.MathUtils.radToDeg;
  const isRenderable = ['mesh', 'terrain', 'model'].includes(selectedObject.type);
  const isTerrain = selectedObject.type === 'terrain';
  const firstMat = isRenderable ? getFirstMaterial(obj) : null;
  const hexColor = firstMat?.color ? '#' + firstMat.color.getHexString() : '#ffffff';
  const rough = firstMat?.roughness !== undefined ? firstMat.roughness : 0.6;
  const metal = firstMat?.metalness !== undefined ? firstMat.metalness : 0.1;

  const cam = selectedObject.type === 'camera' ? (obj as THREE.PerspectiveCamera) : null;
  const light = selectedObject.type === 'light' ? (obj as THREE.DirectionalLight) : null;
  const sunSettings = selectedObject.meta.sunSettings ?? createDefaultSunSettings();
  const hasMesh = objectHasMesh(obj);
  const splatLayers = selectedObject.meta.terrainSplat?.layers || [];

  return (
    <div className="flex flex-col">
      {/* GameObject Info */}
      <div className="bg-[#1e2024] border border-[#2f333b] rounded mb-2.5 overflow-hidden">
        <div className="bg-[#25282e] px-2.5 py-1.5 border-b border-[#2f333b] flex items-center justify-between">
          <span className="text-[11px] font-semibold text-zinc-100">GameObject</span>
          <span className="text-[10px] text-zinc-400 uppercase">{selectedObject.type}</span>
        </div>
        <div className="p-2.5 flex flex-col gap-2 text-[11px]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-zinc-400 min-w-[68px]">Nom</span>
            <input
              type="text"
              value={selectedObject.name}
              onChange={(e) => onRename(selectedObject.id, e.target.value)}
              className="w-full bg-[#141518] border border-[#353942] rounded px-2 py-1 text-[11px] text-zinc-100 outline-none focus:border-blue-500"
            />
          </div>
          <label className="flex items-center justify-between gap-2 cursor-pointer">
            <span className="text-zinc-400">Actif</span>
            <input
              type="checkbox"
              checked={selectedObject.active}
              onChange={(e) => onToggleActive(selectedObject.id, e.target.checked)}
              className="accent-blue-500 cursor-pointer"
            />
          </label>
        </div>
      </div>

      {/* Transform */}
      <div className="bg-[#1e2024] border border-[#2f333b] rounded mb-2.5 overflow-hidden">
        <div className="bg-[#25282e] px-2.5 py-1.5 border-b border-[#2f333b]">
          <span className="text-[11px] font-semibold text-zinc-100">Transform</span>
        </div>
        <div className="p-2.5 flex flex-col gap-2 text-[11px]">
          {(
            [
              { label: 'Position', prop: 'position', step: 0.1, isRot: false },
              { label: 'Rotation', prop: 'rotation', step: 1, isRot: true },
              { label: 'Échelle', prop: 'scale', step: 0.1, isRot: false },
            ] as const
          ).map((row) => (
            <div key={row.prop} className="flex items-center justify-between gap-2">
              <span className="text-zinc-400 min-w-[54px]">{row.label}</span>
              <div className="grid grid-cols-3 gap-1 flex-1">
                {(['x', 'y', 'z'] as const).map((axis) => {
                  const rawVal = row.isRot
                    ? Number(radToDeg(obj.rotation[axis]).toFixed(1))
                    : Number(obj[row.prop][axis].toFixed(2));
                  return (
                    <div
                      key={axis}
                      className="flex items-center bg-[#141518] border border-[#353942] rounded overflow-hidden focus-within:border-blue-500"
                    >
                      <span
                        className={`px-1.5 py-0.5 text-[10px] font-bold bg-[#202329] ${
                          axis === 'x'
                            ? 'text-red-400'
                            : axis === 'y'
                            ? 'text-emerald-400'
                            : 'text-blue-400'
                        }`}
                      >
                        {axis.toUpperCase()}
                      </span>
                      <input
                        type="number"
                        step={row.step}
                        value={rawVal}
                        onChange={(e) => {
                          const v = parseFloat(e.target.value);
                          onTransformChange(
                            selectedObject.id,
                            row.prop,
                            axis,
                            Number.isFinite(v) ? v : 0
                          );
                        }}
                        className="w-full bg-transparent px-1 py-0.5 text-[11px] text-zinc-100 font-mono-num outline-none"
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Material & Texture */}
      {isRenderable && (
        <div className="bg-[#1e2024] border border-[#2f333b] rounded mb-2.5 overflow-hidden">
          <div className="bg-[#25282e] px-2.5 py-1.5 border-b border-[#2f333b]">
            <span className="text-[11px] font-semibold text-zinc-100">
              {isTerrain ? 'Matériau Surface' : selectedObject.meta.materialId ? 'Matériau assigné' : 'Matériau & Texture'}
            </span>
          </div>
          {selectedObject.meta.materialId && <div className="p-2.5 text-[10.5px] leading-relaxed text-zinc-400">
            Cet objet utilise un matériau partagé de la bibliothèque. Modifie sa couleur, ses textures, le Double Face et l'Alpha Clipping dans le panneau « Bibliothèque de matériaux » ci-dessus.
          </div>}
          <div
            className="p-2.5 flex flex-col gap-2 text-[11px]"
            style={{ display: selectedObject.meta.materialId ? 'none' : undefined }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-zinc-400">Couleur</span>
              <input
                type="color"
                value={hexColor}
                onChange={(e) => onMaterialColorChange(selectedObject.id, e.target.value)}
                className="w-10 h-6 bg-transparent border border-[#3b3f4a] rounded cursor-pointer"
              />
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-zinc-400 min-w-[68px]">Rugosité</span>
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={rough}
                onChange={(e) =>
                  onMaterialRoughnessChange(selectedObject.id, parseFloat(e.target.value))
                }
                className="flex-1 accent-blue-500"
              />
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-zinc-400 min-w-[68px]">Métal</span>
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={metal}
                onChange={(e) =>
                  onMaterialMetalnessChange(selectedObject.id, parseFloat(e.target.value))
                }
                className="flex-1 accent-blue-500"
              />
            </div>
            {!isTerrain && (
              <>
                {obj instanceof THREE.Mesh && Array.isArray(obj.material) && obj.material.length > 1 ? (
                  <div className="border-t border-[#2f333b] pt-2 mt-0.5 flex flex-col gap-1.5">
                    <div className="text-[10.5px] font-semibold text-zinc-300">
                      Slots Matériaux ({obj.material.length})
                    </div>
                    {obj.material.map((slotMat, slotIdx) => {
                      const std = slotMat instanceof THREE.MeshStandardMaterial ? slotMat : null;
                      const slotHex = std?.color ? '#' + std.color.getHexString() : '#ffffff';
                      const slotTexName = std?.userData?.textureName as string | undefined;
                      const slotTexId = textures.find((t) => t.name === slotTexName)?.id || '';
                      return (
                        <div
                          key={slotIdx}
                          className="p-1.5 rounded bg-[#16181c] border border-[#2c3038] flex items-center gap-1.5"
                        >
                          <input
                            type="color"
                            value={slotHex}
                            onChange={(e) =>
                              onMaterialSlotColorChange(selectedObject.id, slotIdx, e.target.value)
                            }
                            className="w-6 h-5 bg-transparent border border-[#3b3f4a] rounded cursor-pointer shrink-0"
                            title={`Couleur Slot ${slotIdx + 1}`}
                          />
                          <select
                            value={slotTexId}
                            onChange={(e) =>
                              onAssignMaterialSlotTexture(selectedObject.id, slotIdx, e.target.value)
                            }
                            className="flex-1 min-w-0 bg-[#111317] border border-[#353942] rounded px-1.5 py-0.5 text-[10.5px] text-zinc-100 outline-none"
                          >
                            <option value="">
                              Slot {slotIdx + 1} ({slotMat?.name || 'Sans texture'})
                            </option>
                            {textures.map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-400 min-w-[68px]">Texture</span>
                    <select
                      value={
                        textures.find((t) => t.name === selectedObject.meta.textureName)?.id || ''
                      }
                      onChange={(e) => onAssignTextureById(selectedObject.id, e.target.value)}
                      className="w-full bg-[#141518] border border-[#353942] rounded px-1.5 py-1 text-[11px] text-zinc-100 outline-none focus:border-blue-500"
                    >
                      <option value="">-- Aucune --</option>
                      {textures.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <div className="flex items-center justify-between gap-2">
                  <span className="text-zinc-400 min-w-[68px]">Tiling (X/Y)</span>
                  <div className="grid grid-cols-2 gap-1.5 flex-1">
                    <input
                      type="number"
                      min="0.1"
                      step="0.5"
                      value={selectedObject.meta.tileX || 1}
                      onChange={(e) =>
                        onTilingChange(
                          selectedObject.id,
                          parseFloat(e.target.value) || 1,
                          selectedObject.meta.tileY || 1
                        )
                      }
                      className="w-full bg-[#141518] border border-[#353942] rounded px-1.5 py-0.5 text-[11px] font-mono-num text-zinc-100 outline-none"
                    />
                    <input
                      type="number"
                      min="0.1"
                      step="0.5"
                      value={selectedObject.meta.tileY || 1}
                      onChange={(e) =>
                        onTilingChange(
                          selectedObject.id,
                          selectedObject.meta.tileX || 1,
                          parseFloat(e.target.value) || 1
                        )
                      }
                      className="w-full bg-[#141518] border border-[#353942] rounded px-1.5 py-0.5 text-[11px] font-mono-num text-zinc-100 outline-none"
                    />
                  </div>
                </div>
                <label className="mt-0.5 py-1.5 px-2.5 bg-[#25282e] hover:bg-[#2f343d] border border-[#3a3f4a] rounded text-[11px] text-zinc-200 text-center cursor-pointer transition-colors">
                  Charger une texture locale...
                  <input
                    type="file"
                    accept="image/*"
                    hidden
                    onChange={(e: ChangeEvent<HTMLInputElement>) => {
                      if (e.target.files) onUploadTextures(e.target.files);
                      e.target.value = '';
                    }}
                  />
                </label>
              </>
            )}
          </div>
        </div>
      )}

      {/* Terrain Tools: Raise/Lower, Set Height, Smooth, Multi-Texture Paint */}
      {isTerrain && (
        <div className="bg-[#1e2024] border border-[#2f333b] rounded mb-2.5 overflow-hidden">
          <div className="bg-[#25282e] px-2.5 py-1.5 border-b border-[#2f333b] flex items-center justify-between">
            <span className="text-[11px] font-semibold text-zinc-100">Outils Terrain</span>
            {sculptTool !== 'none' && (
              <button
                type="button"
                onClick={() => onSculptToolChange('none')}
                className="text-[10px] text-amber-300 hover:text-amber-200 cursor-pointer"
              >
                Quitter pinceau
              </button>
            )}
          </div>

          <div className="p-2.5 flex flex-col gap-2.5 text-[11px]">
            {/* Procedural Relief */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-zinc-400 min-w-[78px]">Hauteur relief</span>
                <input
                  type="number"
                  step="0.5"
                  value={selectedObject.meta.hillHeight ?? 2.8}
                  onChange={(e) => {
                    selectedObject.meta.hillHeight = parseFloat(e.target.value) || 2;
                  }}
                  className="w-full bg-[#141518] border border-[#353942] rounded px-1.5 py-1 text-[11px] font-mono-num text-zinc-100 outline-none"
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-zinc-400 min-w-[78px]">Fréquence</span>
                <input
                  type="number"
                  step="0.02"
                  value={selectedObject.meta.noiseScale ?? 0.12}
                  onChange={(e) => {
                    selectedObject.meta.noiseScale = parseFloat(e.target.value) || 0.12;
                  }}
                  className="w-full bg-[#141518] border border-[#353942] rounded px-1.5 py-1 text-[11px] font-mono-num text-zinc-100 outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onTerrainGenerate(
                      selectedObject.id,
                      selectedObject.meta.hillHeight ?? 2.8,
                      selectedObject.meta.noiseScale ?? 0.12
                    )
                  }
                  className="py-1.5 px-2 bg-blue-600 hover:bg-blue-500 text-white rounded font-medium cursor-pointer transition-colors"
                >
                  Générer Relief
                </button>
                <button
                  type="button"
                  onClick={() => onTerrainFlatten(selectedObject.id)}
                  className="py-1.5 px-2 bg-[#2a2e36] hover:bg-[#343942] border border-[#3f4550] text-zinc-200 rounded cursor-pointer transition-colors"
                >
                  Aplatir (Y=0)
                </button>
              </div>
            </div>

            {/* Brush & Unity Neighbor Tools */}
            <div className="border-t border-[#2f333b] pt-2">
              <div className="font-semibold text-zinc-200 mb-1.5">
                Outils & Pinceau Terrain
              </div>
              <button
                type="button"
                onClick={() =>
                  onSculptToolChange(sculptTool === 'neighbor' ? 'none' : 'neighbor')
                }
                className={`w-full py-1.5 px-2.5 rounded border text-[11px] mb-1.5 flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  sculptTool === 'neighbor'
                    ? 'bg-emerald-600 border-emerald-400 text-white font-semibold'
                    : 'bg-[#1a2b24] border-emerald-500/45 text-emerald-200 hover:bg-[#22392f]'
                }`}
              >
                <span className="text-sm leading-none font-bold">+</span>
                <span>Agrandir Terrain (Voisins Unity)</span>
              </button>

              {sculptTool === 'neighbor' && (() => {
                const neighbors = getOccupiedTerrainNeighbors(selectedObject, allObjects);
                const renderCompassCell = (
                  dir: TerrainNeighborDirection,
                  shortLabel: string
                ) => {
                  const existing = neighbors[dir];
                  if (existing) {
                    return (
                      <button
                        type="button"
                        onClick={() => onSelectObjectById(existing.id)}
                        title={`Sélectionner ${existing.name}`}
                        className="py-1.5 px-1 rounded border bg-[#192838] border-sky-500/50 text-sky-200 hover:bg-[#21354a] text-[9.5px] truncate cursor-pointer transition-colors"
                      >
                        ✓ {shortLabel}
                      </button>
                    );
                  }
                  return (
                    <button
                      type="button"
                      onClick={() => onCreateNeighborTerrain(selectedObject.id, dir)}
                      title={`Ajouter un terrain voisin (${shortLabel})`}
                      className="py-1.5 px-1 rounded border bg-[#162920] border-emerald-500/60 text-emerald-200 hover:bg-emerald-600 hover:text-white text-[10px] font-semibold cursor-pointer transition-colors"
                    >
                      + {shortLabel}
                    </button>
                  );
                };

                return (
                  <div className="bg-[#181a1e] border border-emerald-500/40 rounded p-2 mb-2 flex flex-col gap-2">
                    <div className="text-[10px] text-emerald-200/90 leading-snug">
                      Cliquez sur un <b>+</b> directement dans la scène 3D (ou ci-dessous) pour ajouter une tuile de terrain raccordée sans couture.
                    </div>

                    <div className="grid grid-cols-3 gap-1 items-center">
                      <div />
                      {renderCompassCell('north', 'Nord')}
                      <div />
                      {renderCompassCell('west', 'Ouest')}
                      <div
                        className="py-1.5 px-1 rounded border border-[#3a404c] bg-[#242830] text-center text-[9.5px] font-semibold text-zinc-200 truncate"
                        title={selectedObject.name}
                      >
                        Actuel
                      </div>
                      {renderCompassCell('east', 'Est')}
                      <div />
                      {renderCompassCell('south', 'Sud')}
                      <div />
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#2b2f37]">
                      <span className="text-[10px] text-zinc-400">Raccordement</span>
                      <select
                        value={neighborFillMode}
                        onChange={(e) =>
                          onNeighborFillModeChange(e.target.value as TerrainNeighborFillMode)
                        }
                        className="flex-1 bg-[#111317] border border-[#353942] rounded px-1.5 py-0.5 text-[10px] text-zinc-200 outline-none"
                      >
                        <option value="continue_relief">Continuer relief</option>
                        <option value="match_edge">Lisser depuis le bord</option>
                        <option value="flat_zero">Plat (Y=0)</option>
                      </select>
                    </div>
                  </div>
                );
              })()}

              <div className="grid grid-cols-2 gap-1 mb-1.5">
                {(
                  [
                    { id: 'raise', label: '▲ Élever', activeClass: 'bg-amber-600 border-amber-400 text-white font-semibold' },
                    { id: 'lower', label: '▼ Creuser', activeClass: 'bg-amber-600 border-amber-400 text-white font-semibold' },
                    { id: 'set_height', label: '▬ Set Height', activeClass: 'bg-sky-600 border-sky-400 text-white font-semibold' },
                    { id: 'flatten', label: '⊟ Aplanir Clic', activeClass: 'bg-sky-600 border-sky-400 text-white font-semibold' },
                    { id: 'smooth', label: '≈ Lisser', activeClass: 'bg-amber-600 border-amber-400 text-white font-semibold' },
                    { id: 'paint', label: '◈ Peindre', activeClass: 'bg-sky-600 border-sky-400 text-white font-semibold' },
                  ] as const
                ).map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() =>
                      onSculptToolChange(sculptTool === b.id ? 'none' : b.id)
                    }
                    className={`py-1.5 px-2 rounded border text-[10.5px] cursor-pointer transition-colors ${
                      sculptTool === b.id
                        ? b.activeClass
                        : 'bg-[#25282e] border-[#3a3f4a] text-zinc-300 hover:bg-[#2f343d]'
                    }`}
                  >
                    {b.label}
                  </button>
                ))}
              </div>

              {(sculptTool === 'raise' || sculptTool === 'lower') && (
                <div className="text-[10px] text-amber-300/90 bg-amber-950/30 border border-amber-500/30 rounded px-2 py-1 mb-2">
                  Astuce : Maintenir <b>Shift</b> inverse Élever / Creuser.
                </div>
              )}

              {sculptTool === 'flatten' && (
                <div className="text-[10px] text-sky-300/90 bg-sky-950/30 border border-sky-500/30 rounded px-2 py-1 mb-2">
                  Cliquez et glissez pour niveler le terrain à la hauteur exacte du point de départ.
                </div>
              )}

              {sculptTool === 'set_height' && (
                <div className="bg-[#181a1e] border border-[#2f333b] rounded p-2 mb-2 flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-300 font-medium">Hauteur cible (Y)</span>
                    <input
                      type="number"
                      step="0.25"
                      value={sculptTargetHeight}
                      onChange={(e) => {
                        const v = parseFloat(e.target.value);
                        onSculptTargetHeightChange(Number.isFinite(v) ? v : 0);
                      }}
                      className="w-24 bg-[#121316] border border-[#353942] rounded px-1.5 py-0.5 text-[11px] font-mono-num text-sky-300 outline-none focus:border-sky-500"
                    />
                  </div>
                  <div className="text-[10px] text-zinc-400">
                    <b>Ctrl + Clic</b> sur le terrain pour échantillonner sa hauteur.
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onTerrainFlattenToHeight(selectedObject.id, sculptTargetHeight)
                    }
                    className="py-1 px-2 rounded bg-[#252b34] hover:bg-[#2f3743] border border-sky-500/40 text-sky-200 text-[10.5px] cursor-pointer transition-colors"
                  >
                    Appliquer partout (Y = {sculptTargetHeight.toFixed(2)})
                  </button>
                </div>
              )}

              {sculptTool === 'paint' && (
                <div className="bg-[#181a1e] border border-[#2f333b] rounded p-2 mb-2 flex flex-col gap-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-zinc-200">
                      Couches de Texture (Splatmap)
                    </span>
                    <label className="text-[10px] text-sky-400 hover:text-sky-300 cursor-pointer">
                      + Texture
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        hidden
                        onChange={(e: ChangeEvent<HTMLInputElement>) => {
                          if (e.target.files) onUploadTextures(e.target.files);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    {[0, 1, 2, 3].map((layerIdx) => {
                      const layer = splatLayers[layerIdx];
                      const isActive = paintLayerIndex === layerIdx;
                      const texAsset = textures.find((t) => t.id === layer?.textureId);
                      return (
                        <div
                          key={layerIdx}
                          onClick={() => onPaintLayerIndexChange(layerIdx)}
                          className={`p-1.5 rounded border cursor-pointer transition-colors ${
                            isActive
                              ? 'bg-[#1f2c3d] border-sky-400'
                              : 'bg-[#14161a] border-[#2d3139] hover:border-[#424854]'
                          }`}
                        >
                          <div className="flex items-center gap-2 mb-1">
                            <div className="w-7 h-7 rounded bg-[#101215] border border-[#353942] overflow-hidden shrink-0">
                              {texAsset ? (
                                <img
                                  src={texAsset.url}
                                  alt={texAsset.name}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <div className="w-full h-full bg-zinc-800" />
                              )}
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between">
                                <span className="text-[10px] font-semibold text-zinc-200">
                                  Couche {layerIdx + 1} {layerIdx === 0 ? '(Base)' : ''}
                                </span>
                                {isActive && (
                                  <span className="text-[9.5px] font-semibold text-sky-300">
                                    Active
                                  </span>
                                )}
                              </div>
                              <select
                                value={layer?.textureId || ''}
                                onClick={(e) => e.stopPropagation()}
                                onChange={(e) =>
                                  onTerrainLayerTextureChange(
                                    selectedObject.id,
                                    layerIdx,
                                    e.target.value
                                  )
                                }
                                className="w-full mt-0.5 bg-[#111317] border border-[#353942] rounded px-1 py-0.5 text-[10px] text-zinc-200 outline-none"
                              >
                                {textures.map((t) => (
                                  <option key={t.id} value={t.id}>
                                    {t.name}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>

                          <div
                            className="flex items-center gap-1.5 text-[10px] text-zinc-400"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <span>Tiling</span>
                            <input
                              type="number"
                              min="0.5"
                              step="1"
                              value={layer?.tileX ?? 8}
                              onChange={(e) =>
                                onTerrainLayerTilingChange(
                                  selectedObject.id,
                                  layerIdx,
                                  parseFloat(e.target.value) || 1,
                                  layer?.tileY ?? 8
                                )
                              }
                              className="w-full bg-[#111317] border border-[#353942] rounded px-1 py-0.5 text-[10px] font-mono-num text-zinc-200 outline-none"
                            />
                            <input
                              type="number"
                              min="0.5"
                              step="1"
                              value={layer?.tileY ?? 8}
                              onChange={(e) =>
                                onTerrainLayerTilingChange(
                                  selectedObject.id,
                                  layerIdx,
                                  layer?.tileX ?? 8,
                                  parseFloat(e.target.value) || 1
                                )
                              }
                              className="w-full bg-[#111317] border border-[#353942] rounded px-1 py-0.5 text-[10px] font-mono-num text-zinc-200 outline-none"
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Brush Shape Selector & Sliders (hidden in Neighbor mode) */}
              {sculptTool !== 'neighbor' && (
                <>
                  <div className="bg-[#181a1e] border border-[#2f333b] rounded p-2 mb-2 flex flex-col gap-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10.5px] font-semibold text-zinc-200">
                        Forme du Brush (Précision)
                      </span>
                      <span className="text-[9.5px] text-zinc-400 font-mono-num">
                        {sculptRadius.toFixed(1)}m
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          {
                            id: 'smooth_circle',
                            label: 'Cercle Doux',
                            icon: (
                              <svg viewBox="0 0 24 24" className="w-4 h-4">
                                <circle cx="12" cy="12" r="9" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="1.6" strokeDasharray="2.5 2" />
                                <circle cx="12" cy="12" r="4.2" fill="currentColor" fillOpacity="0.6" />
                              </svg>
                            ),
                          },
                          {
                            id: 'hard_circle',
                            label: 'Plateau Dur',
                            icon: (
                              <svg viewBox="0 0 24 24" className="w-4 h-4">
                                <circle cx="12" cy="12" r="8.5" fill="currentColor" fillOpacity="0.45" stroke="currentColor" strokeWidth="2" />
                              </svg>
                            ),
                          },
                          {
                            id: 'square',
                            label: 'Carré',
                            icon: (
                              <svg viewBox="0 0 24 24" className="w-4 h-4">
                                <rect x="4" y="4" width="16" height="16" fill="currentColor" fillOpacity="0.3" stroke="currentColor" strokeWidth="1.8" />
                              </svg>
                            ),
                          },
                          {
                            id: 'diamond',
                            label: 'Losange',
                            icon: (
                              <svg viewBox="0 0 24 24" className="w-4 h-4">
                                <polygon points="12,3 21,12 12,21 3,12" fill="currentColor" fillOpacity="0.3" stroke="currentColor" strokeWidth="1.8" />
                              </svg>
                            ),
                          },
                          {
                            id: 'cone',
                            label: 'Cône',
                            icon: (
                              <svg viewBox="0 0 24 24" className="w-4 h-4">
                                <polygon points="12,4 20,19 4,19" fill="currentColor" fillOpacity="0.3" stroke="currentColor" strokeWidth="1.8" />
                                <circle cx="12" cy="12" r="1.5" fill="currentColor" />
                              </svg>
                            ),
                          },
                          {
                            id: 'noise',
                            label: 'Organique',
                            icon: (
                              <svg viewBox="0 0 24 24" className="w-4 h-4">
                                <path
                                  d="M12 3.5 L15.5 6 L19.8 6.8 L19.2 11.5 L20.5 16 L16.2 18.8 L12 20.5 L7.5 18.2 L4 15.5 L5.2 10.5 L4.5 6.5 L8.8 5.2 Z"
                                  fill="currentColor"
                                  fillOpacity="0.28"
                                  stroke="currentColor"
                                  strokeWidth="1.5"
                                />
                              </svg>
                            ),
                          },
                        ] as const
                      ).map((shapeItem) => {
                        const active = brushShape === shapeItem.id;
                        return (
                          <button
                            key={shapeItem.id}
                            type="button"
                            onClick={() => onBrushShapeChange(shapeItem.id)}
                            className={`flex flex-col items-center justify-center gap-0.5 py-1.5 px-1 rounded border text-[9.5px] cursor-pointer transition-colors ${
                              active
                                ? 'bg-amber-600/25 border-amber-400 text-amber-200 font-semibold'
                                : 'bg-[#14161a] border-[#2d3139] text-zinc-300 hover:border-[#454b57] hover:bg-[#1f2228]'
                            }`}
                          >
                            {shapeItem.icon}
                            <span className="truncate max-w-full">{shapeItem.label}</span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Quick Radius Presets */}
                    <div className="flex items-center gap-1 pt-0.5">
                      <span className="text-[9.5px] text-zinc-400 mr-0.5">Précision :</span>
                      {[0.4, 1.5, 4, 8].map((presetR) => (
                        <button
                          key={presetR}
                          type="button"
                          onClick={() => onSculptRadiusChange(presetR)}
                          className={`flex-1 py-0.5 rounded border text-[9.5px] font-mono-num cursor-pointer transition-colors ${
                            Math.abs(sculptRadius - presetR) < 0.05
                              ? 'bg-sky-600/30 border-sky-400 text-sky-200 font-semibold'
                              : 'bg-[#14161a] border-[#2d3139] text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          {presetR}m
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Precision Radius, Hardness, Strength & Rotation Sliders */}
                  <div className="flex flex-col gap-1.5 mt-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-zinc-400 min-w-[66px]">Rayon (m)</span>
                      <input
                        type="range"
                        min="0.2"
                        max="16"
                        step="0.1"
                        value={sculptRadius}
                        onChange={(e) => onSculptRadiusChange(parseFloat(e.target.value))}
                        className="flex-1 accent-amber-500"
                      />
                      <input
                        type="number"
                        min="0.2"
                        max="16"
                        step="0.1"
                        value={sculptRadius}
                        onChange={(e) => {
                          const v = parseFloat(e.target.value);
                          if (Number.isFinite(v)) {
                            onSculptRadiusChange(Math.min(16, Math.max(0.2, v)));
                          }
                        }}
                        className="w-12 bg-[#141518] border border-[#353942] rounded px-1 py-0.5 text-[10px] font-mono-num text-zinc-100 text-right outline-none"
                      />
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span className="text-zinc-400 min-w-[66px]">Dureté</span>
                      <input
                        type="range"
                        min="0"
                        max="1"
                        step="0.05"
                        value={brushHardness}
                        onChange={(e) => onBrushHardnessChange(parseFloat(e.target.value))}
                        className="flex-1 accent-sky-500"
                      />
                      <span className="w-12 text-right font-mono-num text-[10px] text-zinc-300">
                        {Math.round(brushHardness * 100)}%
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span className="text-zinc-400 min-w-[66px]">
                        {sculptTool === 'paint' ? 'Opacité' : 'Force'}
                      </span>
                      <input
                        type="range"
                        min="0.01"
                        max={sculptTool === 'paint' ? '1.0' : '1.5'}
                        step="0.01"
                        value={Math.min(sculptTool === 'paint' ? 1.0 : 1.5, sculptStrength)}
                        onChange={(e) => onSculptStrengthChange(parseFloat(e.target.value))}
                        className="flex-1 accent-amber-500"
                      />
                      <span className="w-12 text-right font-mono-num text-[10px] text-zinc-300">
                        {sculptStrength.toFixed(2)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span className="text-zinc-400 min-w-[66px]">Rotation</span>
                      <input
                        type="range"
                        min="0"
                        max="360"
                        step="5"
                        value={brushAngle}
                        onChange={(e) => onBrushAngleChange(parseFloat(e.target.value))}
                        className="flex-1 accent-sky-500"
                      />
                      <span className="w-12 text-right font-mono-num text-[10px] text-zinc-300">
                        {Math.round(brushAngle)}°
                      </span>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Camera */}
      {cam && (
        <div className="bg-[#1e2024] border border-[#2f333b] rounded mb-2.5 overflow-hidden">
          <div className="bg-[#25282e] px-2.5 py-1.5 border-b border-[#2f333b]">
            <span className="text-[11px] font-semibold text-zinc-100">Caméra</span>
          </div>
          <div className="p-2.5 flex flex-col gap-2 text-[11px]">
            <label className="flex items-center justify-between gap-2 cursor-pointer">
              <span className="text-zinc-400">Principale</span>
              <input
                type="checkbox"
                checked={Boolean(selectedObject.meta.isMain)}
                onChange={(e) => onCameraMainChange(selectedObject.id, e.target.checked)}
                className="accent-blue-500 cursor-pointer"
              />
            </label>
            <div className="flex items-center justify-between gap-2">
              <span className="text-zinc-400 min-w-[68px]">FOV</span>
              <input
                type="number"
                min="20"
                max="120"
                value={cam.fov}
                onChange={(e) =>
                  onCameraFovChange(selectedObject.id, parseFloat(e.target.value) || 60)
                }
                className="w-full bg-[#141518] border border-[#353942] rounded px-1.5 py-1 text-[11px] font-mono-num text-zinc-100 outline-none"
              />
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-zinc-400 min-w-[68px]">Mode Jeu</span>
              <select
                value={selectedObject.meta.controlMode || 'fps_terrain'}
                onChange={(e) =>
                  onCameraControlModeChange(
                    selectedObject.id,
                    e.target.value as CameraControlMode
                  )
                }
                className="w-full bg-[#141518] border border-[#353942] rounded px-1.5 py-1 text-[11px] text-zinc-100 outline-none"
              >
                <option value="fps_terrain">FPS (Suit le Terrain)</option>
                <option value="free">Caméra Libre (Fly)</option>
              </select>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-zinc-400 min-w-[68px]">Vitesse</span>
              <input
                type="number"
                min="1"
                max="50"
                value={selectedObject.meta.moveSpeed ?? 9}
                onChange={(e) =>
                  onCameraSpeedChange(selectedObject.id, parseFloat(e.target.value) || 9)
                }
                className="w-full bg-[#141518] border border-[#353942] rounded px-1.5 py-1 text-[11px] font-mono-num text-zinc-100 outline-none"
              />
            </div>
          </div>
        </div>
      )}

      {/* Light */}
      {light && (
        <div className="bg-[#1e2024] border border-[#2f333b] rounded mb-2.5 overflow-hidden">
          <div className="bg-[#25282e] px-2.5 py-1.5 border-b border-[#2f333b]">
            <span className="text-[11px] font-semibold text-zinc-100">Lumière</span>
          </div>
          <div className="p-2.5 flex flex-col gap-2 text-[11px]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-zinc-400">Couleur</span>
              <input
                type="color"
                value={'#' + light.color.getHexString()}
                onChange={(e) => onLightColorChange(selectedObject.id, e.target.value)}
                className="w-10 h-6 bg-transparent border border-[#3b3f4a] rounded cursor-pointer"
              />
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-zinc-400 min-w-[68px]">Intensité</span>
              <input
                type="range"
                min="0"
                max="5"
                step="0.1"
                value={light.intensity}
                onChange={(e) =>
                  onLightIntensityChange(selectedObject.id, parseFloat(e.target.value))
                }
                className="flex-1 accent-blue-500"
              />
            </div>
            <ToggleRow
              label="Projeter des ombres"
              checked={sunSettings.castShadow}
              onChange={(value) => onSunSettingsChange(selectedObject.id, { ...sunSettings, castShadow: value })}
            />
            <RangeRow label="Force des ombres" value={sunSettings.shadowStrength} min={0} max={1} step={0.05}
              onChange={(value) => onSunSettingsChange(selectedObject.id, { ...sunSettings, shadowStrength: value })} />
            <RangeRow label="Distance des ombres" value={sunSettings.shadowDistance} min={5} max={150} step={1}
              onChange={(value) => onSunSettingsChange(selectedObject.id, { ...sunSettings, shadowDistance: value })} suffix=" m" />
            <label className="flex items-center justify-between gap-2 text-[10.5px] text-zinc-400">
              <span>Résolution des ombres</span>
              <select value={sunSettings.shadowResolution}
                onChange={(e) => onSunSettingsChange(selectedObject.id, { ...sunSettings, shadowResolution: Number(e.target.value) })}
                className="bg-[#141518] border border-[#353942] rounded px-2 py-1 text-zinc-100 outline-none">
                <option value={512}>512</option>
                <option value={1024}>1024</option>
                <option value={2048}>2048</option>
                <option value={4096}>4096</option>
              </select>
            </label>
            <RangeRow label="Biais" value={sunSettings.shadowBias} min={-0.005} max={0.005} step={0.0001}
              onChange={(value) => onSunSettingsChange(selectedObject.id, { ...sunSettings, shadowBias: value })} />
            <RangeRow label="Biais normal" value={sunSettings.shadowNormalBias} min={0} max={0.1} step={0.001}
              onChange={(value) => onSunSettingsChange(selectedObject.id, { ...sunSettings, shadowNormalBias: value })} />
            <RangeRow label="Douceur des ombres" value={sunSettings.shadowSoftness} min={0} max={10} step={0.25}
              onChange={(value) => onSunSettingsChange(selectedObject.id, { ...sunSettings, shadowSoftness: value })} />
            <ToggleRow
              label="Suivre la caméra en jeu"
              checked={sunSettings.followCamera}
              onChange={(value) => onSunSettingsChange(selectedObject.id, { ...sunSettings, followCamera: value })}
            />
          </div>
        </div>
      )}

      {/* Attached Components */}
      {selectedObject.components.map((comp) =>
        comp.kind === 'volume_profile' ? (
          <VolumeProfileSection
            key={comp.id}
            component={comp}
            onUpdate={(updated) => onUpdateComponent(selectedObject.id, updated)}
            onRemove={(componentId) => onRemoveComponent(selectedObject.id, componentId)}
          />
        ) : (
          <ColliderSection
            key={comp.id}
            component={comp}
            isEditingInScene={
              editingCollider?.goId === selectedObject.id &&
              editingCollider?.componentId === comp.id
            }
            onToggleEditInScene={(compId, editing) =>
              onToggleEditCollider(selectedObject.id, compId, editing)
            }
            onUpdate={(updated) => onUpdateComponent(selectedObject.id, updated)}
            onAutoFitBox={(compId) => onAutoFitBoxCollider(selectedObject.id, compId)}
            onRemove={(compId) => onRemoveComponent(selectedObject.id, compId)}
          />
        )
      )}

      {/* Add Component Button & Category Menu */}
      <AddComponentMenu
        hasMesh={hasMesh}
        onAddComponent={(kind) => onAddComponent(selectedObject.id, kind)}
      />
    </div>
  );
}
