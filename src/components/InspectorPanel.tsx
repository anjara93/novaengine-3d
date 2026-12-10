import { useState, type ChangeEvent } from 'react';
import * as THREE from 'three';
import { ArrowLeft, Copy, Image as ImageIcon, Layers, Trash2, X } from 'lucide-react';
import type {
  CameraControlMode,
  DraggedAssetPayload,
  EngineComponent,
  GameObjectData,
  MaterialAsset,
  SculptTool,
  SunSettings,
  TerrainBrushShape,
  TerrainNeighborDirection,
  TerrainNeighborFillMode,
  TextureAsset,
} from '../types/engine';
import { getOccupiedTerrainNeighbors } from '../engine/terrainSystem';
import { AddComponentMenu, type AddableColliderKind, type AddableComponentKind } from './AddComponentMenu';
import { ASSET_DRAG_MIME } from './AssetsBrowser';
import { ColliderSection } from './ColliderSection';
import { CarControllerSection } from './CarControllerSection';
import { CameraTpsSection } from './CameraTpsSection';
import { MaterialSpherePreview } from './MaterialSpherePreview';
import { VolumeProfileSection } from './VolumeProfileSection';
import { createDefaultSunSettings } from '../engine/volumeProfile';
import type { EditMeshStats, EditSelectionMode, UvUnwrapMethod } from '../types/editMode';

function parseAssetDragPayload(e: React.DragEvent): DraggedAssetPayload | null {
  const raw = e.dataTransfer.getData(ASSET_DRAG_MIME);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as DraggedAssetPayload;
  } catch {
    return null;
  }
}

function TextureDropSlot({
  label = 'Albedo (Texture)',
  selectedTextureId,
  textures,
  draggingAssetKind,
  onAssignTextureId,
  compact = false,
  emptyOptionLabel = '-- Aucune --',
}: {
  label?: string;
  selectedTextureId: string;
  textures: TextureAsset[];
  draggingAssetKind: DraggedAssetPayload['kind'] | null;
  onAssignTextureId: (texId: string) => void;
  compact?: boolean;
  emptyOptionLabel?: string;
}) {
  const [isDragOver, setIsDragOver] = useState(false);
  const currentTex = textures.find((t) => t.id === selectedTextureId) || null;
  const acceptsTextureDrag = draggingAssetKind === null || draggingAssetKind === 'texture';

  return (
    <div
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes(ASSET_DRAG_MIME) && acceptsTextureDrag) {
          e.preventDefault();
          e.stopPropagation();
          e.dataTransfer.dropEffect = 'copy';
          setIsDragOver(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          setIsDragOver(false);
        }
      }}
      onDrop={(e) => {
        setIsDragOver(false);
        const payload = parseAssetDragPayload(e);
        if (payload?.kind === 'texture') {
          e.preventDefault();
          e.stopPropagation();
          onAssignTextureId(payload.id);
        }
      }}
      className={`rounded border p-1.5 transition-colors ${
        isDragOver
          ? 'bg-[#1a2c44] border-sky-400 ring-1 ring-sky-400/70'
          : draggingAssetKind === 'texture'
            ? 'bg-[#171c24] border-sky-500/50 border-dashed'
            : 'bg-[#15171c] border-[#2d3139]'
      }`}
    >
      {!compact && (
        <div className="flex items-center justify-between mb-1">
          <span className="text-[10.5px] text-zinc-300 font-medium">{label}</span>
          {currentTex && (
            <button
              type="button"
              onClick={() => onAssignTextureId('')}
              title="Retirer la texture"
              className="text-zinc-500 hover:text-red-300 cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      )}
      <div className="flex items-center gap-2">
        <div
          className={`${
            compact ? 'w-6 h-6' : 'w-8 h-8'
          } rounded bg-[#0e1014] border border-[#363b46] overflow-hidden flex items-center justify-center shrink-0`}
        >
          {currentTex ? (
            <img
              src={currentTex.url}
              alt={currentTex.name}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          ) : (
            <ImageIcon className="w-3.5 h-3.5 text-zinc-600" />
          )}
        </div>
        <div className="flex-1 min-w-0 flex flex-col gap-0.5">
          <select
            value={selectedTextureId}
            onChange={(e) => onAssignTextureId(e.target.value)}
            className="w-full bg-[#111317] border border-[#353942] rounded px-1.5 py-0.5 text-[10.5px] text-zinc-100 outline-none focus:border-sky-500"
          >
            <option value="">{emptyOptionLabel}</option>
            {textures.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          {!compact && !currentTex && (
            <span className="text-[9.5px] text-zinc-500 truncate">
              {isDragOver ? 'Relâcher pour assigner la texture' : 'Glisser une image depuis Assets'}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

function UnityMaterialEditorFields({
  material,
  textures,
  draggingAssetKind,
  onUpdate,
}: {
  material: MaterialAsset;
  textures: TextureAsset[];
  draggingAssetKind: DraggedAssetPayload['kind'] | null;
  onUpdate: (updated: MaterialAsset) => void;
}) {
  const patch = (changes: Partial<MaterialAsset>) => onUpdate({ ...material, ...changes });

  return (
    <div className="flex flex-col gap-2 text-[11px]">
      <div className="flex items-center justify-between gap-2">
        <span className="text-zinc-400">Couleur (Albedo)</span>
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] font-mono-num text-zinc-400 uppercase">
            {material.color}
          </span>
          <input
            type="color"
            value={material.color}
            onChange={(e) => patch({ color: e.target.value })}
            className="w-9 h-6 bg-transparent border border-[#3b3f4a] rounded cursor-pointer"
          />
        </div>
      </div>

      <TextureDropSlot
        label="Texture Albedo (Image)"
        selectedTextureId={material.textureId ?? ''}
        textures={textures}
        draggingAssetKind={draggingAssetKind}
        onAssignTextureId={(texId) => {
          const tex = textures.find((item) => item.id === texId);
          patch({
            textureId: tex?.id ?? null,
            textureName: tex?.name ?? null,
          });
        }}
      />

      <RangeRow
        label="Rugosité"
        value={material.roughness}
        min={0}
        max={1}
        step={0.01}
        onChange={(value) => patch({ roughness: value })}
      />
      <RangeRow
        label="Métallicité"
        value={material.metalness}
        min={0}
        max={1}
        step={0.01}
        onChange={(value) => patch({ metalness: value })}
      />

      {material.textureId && (
        <div className="flex items-center justify-between gap-2">
          <span className="text-zinc-400 min-w-[68px]">Tiling (X/Y)</span>
          <div className="grid grid-cols-2 gap-1.5 flex-1">
            <input
              type="number"
              min="0.05"
              step="0.25"
              value={material.tileX}
              onChange={(e) => patch({ tileX: Math.max(0.05, Number(e.target.value) || 1) })}
              className="w-full bg-[#141518] border border-[#353942] rounded px-1.5 py-0.5 text-[10.5px] font-mono-num text-zinc-100 outline-none"
            />
            <input
              type="number"
              min="0.05"
              step="0.25"
              value={material.tileY}
              onChange={(e) => patch({ tileY: Math.max(0.05, Number(e.target.value) || 1) })}
              className="w-full bg-[#141518] border border-[#353942] rounded px-1.5 py-0.5 text-[10.5px] font-mono-num text-zinc-100 outline-none"
            />
          </div>
        </div>
      )}

      <div className="border-t border-[#2c3038] pt-2 flex flex-col gap-1.5">
        <ToggleRow
          label="Double Face"
          checked={material.doubleSided}
          onChange={(value) => patch({ doubleSided: value })}
        />
        <ToggleRow
          label="Alpha Clipping"
          checked={material.alphaClip}
          onChange={(value) => patch({ alphaClip: value })}
        />
        {material.alphaClip && (
          <RangeRow
            label="Seuil Alpha"
            value={material.alphaCutoff}
            min={0}
            max={1}
            step={0.01}
            onChange={(value) => patch({ alphaCutoff: value })}
          />
        )}
      </div>
    </div>
  );
}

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
  materials: MaterialAsset[];
  inspectedMaterial: MaterialAsset | null;
  assignableSelectionCount: number;
  draggingAssetKind: DraggedAssetPayload['kind'] | null;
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
  onSelectMaterialAsset: (id: string | null) => void;
  onUpdateMaterialAsset: (asset: MaterialAsset) => void;
  onDeleteMaterialAsset: (id: string) => void;
  onAssignMaterialAssetToSelection: (materialId: string) => void;
  onAssignMaterialAssetToObject: (goId: number, materialId: string) => void;
  onDetachMaterialAssetFromObject: (goId: number) => void;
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
  editModeActive: boolean;
  editTargetGoId: number | null;
  editSelectionMode: EditSelectionMode;
  editStats: EditMeshStats;
  editSelectionCenter: { x: number; y: number; z: number } | null;
  onToggleEditMode: () => void;
  onEditSelectionModeChange: (mode: EditSelectionMode) => void;
  onEditSelectionCenterChange: (axis: 'x' | 'y' | 'z', value: number) => void;
  onEditAction: (action: string) => void;
  onEditUvUnwrap: (method: UvUnwrapMethod) => void;
  onEditMarkSeam: (mark: boolean) => void;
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
  materials,
  inspectedMaterial,
  assignableSelectionCount,
  draggingAssetKind,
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
  onSelectMaterialAsset,
  onUpdateMaterialAsset,
  onDeleteMaterialAsset,
  onAssignMaterialAssetToSelection,
  onAssignMaterialAssetToObject,
  onDetachMaterialAssetFromObject,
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
  editModeActive,
  editTargetGoId,
  editSelectionMode,
  editStats,
  editSelectionCenter,
  onToggleEditMode,
  onEditSelectionModeChange,
  onEditSelectionCenterChange,
  onEditAction,
  onEditUvUnwrap,
  onEditMarkSeam,
}: InspectorPanelProps) {
  const [isMaterialBoxOver, setIsMaterialBoxOver] = useState(false);

  if (inspectedMaterial) {
    const resolvedTex = inspectedMaterial.textureId
      ? textures.find((t) => t.id === inspectedMaterial.textureId)
      : inspectedMaterial.textureName
        ? textures.find((t) => t.name === inspectedMaterial.textureName)
        : undefined;

    return (
      <div className="flex flex-col gap-2.5 text-[11px]">
        <div className="bg-[#1e2024] border border-[#2f333b] rounded overflow-hidden">
          <div className="bg-[#25282e] px-2.5 py-1.5 border-b border-[#2f333b] flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <Layers className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span className="font-semibold text-zinc-100 truncate">Matériau (Asset)</span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {selectedObject && (
                <button
                  type="button"
                  onClick={() => onSelectMaterialAsset(null)}
                  title="Revenir aux propriétés de l'objet sélectionné"
                  className="px-1.5 py-0.5 rounded bg-[#2c313b] hover:bg-[#373d49] text-[10px] text-zinc-200 flex items-center gap-1 cursor-pointer"
                >
                  <ArrowLeft className="w-3 h-3" />
                  <span>Objet</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onDeleteMaterialAsset(inspectedMaterial.id)}
                title="Supprimer ce matériau"
                className="p-1 rounded text-zinc-400 hover:text-red-400 hover:bg-red-500/10 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="p-2.5 flex items-center gap-3 bg-[#191b20] border-b border-[#2c3038]">
            <MaterialSpherePreview
              material={inspectedMaterial}
              textureUrl={resolvedTex?.url ?? null}
              size={58}
            />
            <div className="flex-1 min-w-0 flex flex-col gap-1.5">
              <input
                type="text"
                value={inspectedMaterial.name}
                onChange={(e) =>
                  onUpdateMaterialAsset({ ...inspectedMaterial, name: e.target.value })
                }
                className="w-full bg-[#121317] border border-[#353942] rounded px-2 py-1 text-[11.5px] font-semibold text-zinc-100 outline-none focus:border-sky-500"
                aria-label="Nom du matériau"
              />
              <div className="text-[9.5px] text-zinc-400">
                Shader : <span className="text-sky-300">Standard PBR</span>
              </div>
            </div>
          </div>

          <div className="p-2.5 flex flex-col gap-2.5">
            <UnityMaterialEditorFields
              material={inspectedMaterial}
              textures={textures}
              draggingAssetKind={draggingAssetKind}
              onUpdate={onUpdateMaterialAsset}
            />

            <div className="border-t border-[#2c3038] pt-2 flex flex-col gap-1.5">
              <button
                type="button"
                disabled={assignableSelectionCount === 0}
                onClick={() => onAssignMaterialAssetToSelection(inspectedMaterial.id)}
                className="w-full py-1.5 px-2 rounded bg-blue-600 hover:bg-blue-500 disabled:bg-[#292d34] disabled:text-zinc-500 text-white text-[10.5px] font-semibold cursor-pointer disabled:cursor-not-allowed flex items-center justify-center gap-1.5"
              >
                <Copy className="w-3 h-3" />
                <span>
                  Assigner à la sélection
                  {assignableSelectionCount > 0 ? ` (${assignableSelectionCount})` : ''}
                </span>
              </button>
              <div className="text-[9.5px] text-zinc-500 text-center">
                Glissez la sphère depuis Assets sur un objet 3D pour l&apos;assigner.
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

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

      {/* Modélisation 3D (Mode Édition Blender) */}
      {(selectedObject.type === 'mesh' || selectedObject.type === 'model') && hasMesh && (
        <div className="bg-[#1e2024] border border-[#2f333b] rounded mb-2.5 overflow-hidden">
          <div className="bg-[#25282e] px-2.5 py-1.5 border-b border-[#2f333b] flex items-center justify-between">
            <span className="text-[11px] font-semibold text-amber-300">
              Modélisation 3D (Edit Mode)
            </span>
            <span className="text-[9.5px] font-mono-num text-zinc-400">Tab</span>
          </div>
          <div className="p-2.5 flex flex-col gap-2 text-[11px]">
            <button
              type="button"
              onClick={onToggleEditMode}
              className={`w-full py-1.5 px-2.5 rounded border font-semibold cursor-pointer transition-colors ${
                editModeActive && editTargetGoId === selectedObject.id
                  ? 'bg-amber-600 border-amber-400 text-white'
                  : 'bg-[#282b33] hover:bg-[#323640] border-amber-500/50 text-amber-200'
              }`}
            >
              {editModeActive && editTargetGoId === selectedObject.id
                ? 'Quitter Mode Édition (Tab)'
                : 'Activer Mode Édition (Tab)'}
            </button>

            {editModeActive && editTargetGoId === selectedObject.id && (
              <div className="flex flex-col gap-2 pt-1 border-t border-[#2c3038]">
                <div className="grid grid-cols-3 gap-1 text-[10px] text-center font-mono-num bg-[#14161a] border border-[#2d3139] rounded p-1.5">
                  <div>
                    <div className="text-zinc-400">Sommets</div>
                    <div className="text-zinc-100 font-semibold">{editStats.vertices}</div>
                  </div>
                  <div>
                    <div className="text-zinc-400">Arêtes</div>
                    <div className="text-zinc-100 font-semibold">{editStats.edges}</div>
                  </div>
                  <div>
                    <div className="text-zinc-400">Faces</div>
                    <div className="text-zinc-100 font-semibold">{editStats.faces}</div>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      { id: 'vertex', label: 'Sommets (1)' },
                      { id: 'edge', label: 'Arêtes (2)' },
                      { id: 'face', label: 'Faces (3)' },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => onEditSelectionModeChange(m.id)}
                      className={`py-1 px-1 rounded border text-[10px] cursor-pointer ${
                        editSelectionMode === m.id
                          ? 'bg-amber-600 border-amber-400 text-white font-semibold'
                          : 'bg-[#242830] border-[#353942] text-zinc-300 hover:bg-[#2d323c]'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>

                {editSelectionCenter && (
                  <div className="bg-[#15171c] border border-[#2d3139] rounded p-1.5 flex flex-col gap-1">
                    <div className="text-[10px] text-zinc-400">Centre Sélection (Local)</div>
                    <div className="grid grid-cols-3 gap-1">
                      {(['x', 'y', 'z'] as const).map((axis) => (
                        <div
                          key={axis}
                          className="flex items-center bg-[#111317] border border-[#353942] rounded overflow-hidden"
                        >
                          <span
                            className={`px-1 py-0.5 text-[9.5px] font-bold bg-[#1d2026] ${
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
                            step="0.05"
                            value={Number(editSelectionCenter[axis].toFixed(3))}
                            onChange={(e) => {
                              const v = parseFloat(e.target.value);
                              if (Number.isFinite(v)) onEditSelectionCenterChange(axis, v);
                            }}
                            className="w-full bg-transparent px-1 py-0.5 text-[10.5px] font-mono-num text-zinc-100 outline-none"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="text-[10px] font-semibold text-zinc-300 pt-0.5">
                  Sélection & Maillage
                </div>
                <div className="grid grid-cols-2 gap-1 text-[10.5px]">
                  <button
                    type="button"
                    onClick={() => onEditAction('select_linked')}
                    className="py-1 px-1.5 rounded bg-[#242830] hover:bg-[#2f343f] border border-[#353942] text-zinc-200 cursor-pointer"
                  >
                    Lier (L)
                  </button>
                  <button
                    type="button"
                    onClick={() => onEditAction('invert_sel')}
                    className="py-1 px-1.5 rounded bg-[#242830] hover:bg-[#2f343f] border border-[#353942] text-zinc-200 cursor-pointer"
                  >
                    Inverser (Ctrl+I)
                  </button>
                  <button
                    type="button"
                    onClick={() => onEditAction('grow_sel')}
                    className="py-1 px-1.5 rounded bg-[#242830] hover:bg-[#2f343f] border border-[#353942] text-zinc-200 cursor-pointer"
                  >
                    + Étendre Sél.
                  </button>
                  <button
                    type="button"
                    onClick={() => onEditAction('shrink_sel')}
                    className="py-1 px-1.5 rounded bg-[#242830] hover:bg-[#2f343f] border border-[#353942] text-zinc-200 cursor-pointer"
                  >
                    - Réduire Sél.
                  </button>
                  <button
                    type="button"
                    onClick={() => onEditAction('recalc_normals')}
                    className="py-1 px-1.5 rounded bg-[#242830] hover:bg-[#2f343f] border border-[#353942] text-zinc-200 cursor-pointer"
                  >
                    Normales (⇧N)
                  </button>
                  <button
                    type="button"
                    onClick={() => onEditAction('flip_normals')}
                    className="py-1 px-1.5 rounded bg-[#242830] hover:bg-[#2f343f] border border-[#353942] text-zinc-200 cursor-pointer"
                  >
                    Inverser Norm.
                  </button>
                  <button
                    type="button"
                    onClick={() => onEditAction('triangulate')}
                    className="py-1 px-1.5 rounded bg-[#242830] hover:bg-[#2f343f] border border-[#353942] text-zinc-200 cursor-pointer"
                  >
                    Trianguler (⌃T)
                  </button>
                  <button
                    type="button"
                    onClick={() => onEditAction('poke')}
                    className="py-1 px-1.5 rounded bg-[#242830] hover:bg-[#2f343f] border border-[#353942] text-zinc-200 cursor-pointer"
                  >
                    Poke Face
                  </button>
                  <button
                    type="button"
                    onClick={() => onEditAction('smooth_verts')}
                    className="py-1 px-1.5 rounded bg-[#242830] hover:bg-[#2f343f] border border-[#353942] text-zinc-200 cursor-pointer"
                  >
                    Lisser Sommets
                  </button>
                  <button
                    type="button"
                    onClick={() => onEditAction('recalc_uv')}
                    className="py-1 px-1.5 rounded bg-[#242830] hover:bg-[#2f343f] border border-[#353942] text-zinc-200 cursor-pointer"
                  >
                    Recalculer UV
                  </button>
                  <button
                    type="button"
                    onClick={() => onEditAction('mirror_x')}
                    className="py-1 px-1.5 rounded bg-[#242830] hover:bg-[#2f343f] border border-[#353942] text-zinc-200 cursor-pointer"
                  >
                    Symétrie X
                  </button>
                  <button
                    type="button"
                    onClick={() => onEditAction('mirror_y')}
                    className="py-1 px-1.5 rounded bg-[#242830] hover:bg-[#2f343f] border border-[#353942] text-zinc-200 cursor-pointer"
                  >
                    Symétrie Y
                  </button>
                  <button
                    type="button"
                    onClick={() => onEditAction('mirror_z')}
                    className="py-1 px-1.5 rounded bg-[#242830] hover:bg-[#2f343f] border border-[#353942] text-zinc-200 cursor-pointer"
                  >
                    Symétrie Z
                  </button>
                  <button
                    type="button"
                    onClick={() => onEditAction('separate')}
                    className="py-1 px-1.5 rounded bg-[#242830] hover:bg-[#2f343f] border border-[#353942] text-amber-200 cursor-pointer"
                  >
                    Séparer (P)
                  </button>
                </div>

                <div className="text-[10px] font-semibold text-sky-300 pt-1 border-t border-[#2d3139]">
                  UV Mapping (U)
                </div>
                <div className="grid grid-cols-2 gap-1 text-[10.5px]">
                  <button
                    type="button"
                    onClick={() => onEditUvUnwrap('unwrap')}
                    className="py-1 px-1.5 rounded bg-[#1d2735] hover:bg-[#253347] border border-sky-500/40 text-sky-200 font-semibold cursor-pointer"
                  >
                    Unwrap (U)
                  </button>
                  <button
                    type="button"
                    onClick={() => onEditUvUnwrap('smart_project')}
                    className="py-1 px-1.5 rounded bg-[#2b2416] hover:bg-[#3a301c] border border-amber-500/50 text-amber-200 font-semibold cursor-pointer"
                  >
                    Smart UV Project
                  </button>
                  <button
                    type="button"
                    onClick={() => onEditMarkSeam(true)}
                    className="py-1 px-1.5 rounded bg-[#242830] hover:bg-[#2f343f] border border-[#353942] text-rose-300 cursor-pointer"
                  >
                    Marquer Couture
                  </button>
                  <button
                    type="button"
                    onClick={() => onEditMarkSeam(false)}
                    className="py-1 px-1.5 rounded bg-[#242830] hover:bg-[#2f343f] border border-[#353942] text-zinc-300 cursor-pointer"
                  >
                    Effacer Couture
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Material & Texture */}
      {isRenderable && (() => {
        const assignedMaterial =
          !isTerrain && selectedObject.meta.materialId
            ? materials.find((m) => m.id === selectedObject.meta.materialId) || null
            : null;
        const assignedMatTex = assignedMaterial?.textureId
          ? textures.find((t) => t.id === assignedMaterial.textureId)
          : assignedMaterial?.textureName
            ? textures.find((t) => t.name === assignedMaterial.textureName)
            : undefined;
        const acceptsMaterialDrop =
          !isTerrain && (draggingAssetKind === null || draggingAssetKind === 'material');

        return (
          <div
            onDragOver={(e) => {
              if (e.dataTransfer.types.includes(ASSET_DRAG_MIME) && acceptsMaterialDrop) {
                e.preventDefault();
                e.stopPropagation();
                e.dataTransfer.dropEffect = 'copy';
                setIsMaterialBoxOver(true);
              }
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                setIsMaterialBoxOver(false);
              }
            }}
            onDrop={(e) => {
              setIsMaterialBoxOver(false);
              const payload = parseAssetDragPayload(e);
              if (!isTerrain && payload?.kind === 'material') {
                e.preventDefault();
                e.stopPropagation();
                onAssignMaterialAssetToObject(selectedObject.id, payload.id);
              }
            }}
            className={`bg-[#1e2024] border rounded mb-2.5 overflow-hidden transition-colors ${
              isMaterialBoxOver
                ? 'border-sky-400 ring-1 ring-sky-400/70'
                : !isTerrain && draggingAssetKind === 'material'
                  ? 'border-sky-500/60 border-dashed'
                  : 'border-[#2f333b]'
            }`}
          >
            <div className="bg-[#25282e] px-2.5 py-1.5 border-b border-[#2f333b] flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-zinc-100">
                {isTerrain ? 'Matériau Surface' : 'Matériau & Texture'}
              </span>
              {assignedMaterial && (
                <span className="text-[9.5px] font-medium text-sky-300 truncate max-w-[135px]">
                  {assignedMaterial.name}
                </span>
              )}
            </div>

            {!isTerrain && (
              <div className="px-2.5 pt-2.5 pb-1 flex flex-col gap-1.5 text-[11px]">
                <div className="flex items-center gap-2 bg-[#15171c] border border-[#2d3139] rounded p-1.5">
                  {assignedMaterial ? (
                    <MaterialSpherePreview
                      material={assignedMaterial}
                      textureUrl={assignedMatTex?.url ?? null}
                      size={28}
                    />
                  ) : (
                    <div className="w-7 h-7 rounded-full bg-[#101216] border border-[#323640] flex items-center justify-center shrink-0">
                      <Layers className="w-3.5 h-3.5 text-zinc-500" />
                    </div>
                  )}
                  <select
                    value={assignedMaterial?.id ?? ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val) onAssignMaterialAssetToObject(selectedObject.id, val);
                      else onDetachMaterialAssetFromObject(selectedObject.id);
                    }}
                    className="flex-1 min-w-0 bg-[#111317] border border-[#353942] rounded px-1.5 py-1 text-[10.5px] text-zinc-100 outline-none focus:border-sky-500"
                    title="Matériau Asset assigné (ou glissez un matériau depuis Assets)"
                  >
                    <option value="">-- Matériau local (Objet) --</option>
                    {materials.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                  {assignedMaterial && (
                    <button
                      type="button"
                      onClick={() => onSelectMaterialAsset(assignedMaterial.id)}
                      title="Ouvrir le matériau dans l'Inspecteur"
                      className="px-1.5 py-1 rounded bg-[#233247] hover:bg-[#2c405b] border border-sky-500/40 text-[10px] text-sky-200 cursor-pointer shrink-0"
                    >
                      Éditer
                    </button>
                  )}
                </div>
                {!assignedMaterial && isMaterialBoxOver && (
                  <div className="text-[10px] text-sky-300 text-center py-0.5">
                    Relâcher pour assigner le matériau à cet objet
                  </div>
                )}
              </div>
            )}

            {assignedMaterial ? (
              <div className="p-2.5 pt-1.5 flex flex-col gap-2">
                <div className="flex items-center justify-between text-[10px] text-zinc-400">
                  <span>Matériau partagé (Unity)</span>
                  <button
                    type="button"
                    onClick={() => onDetachMaterialAssetFromObject(selectedObject.id)}
                    className="text-zinc-400 hover:text-zinc-200 underline cursor-pointer"
                  >
                    Passer en local
                  </button>
                </div>
                <UnityMaterialEditorFields
                  material={assignedMaterial}
                  textures={textures}
                  draggingAssetKind={draggingAssetKind}
                  onUpdate={onUpdateMaterialAsset}
                />
              </div>
            ) : (
              <div className="p-2.5 pt-1.5 flex flex-col gap-2 text-[11px]">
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
                    {obj instanceof THREE.Mesh &&
                    Array.isArray(obj.material) &&
                    obj.material.length > 1 ? (
                      <div className="border-t border-[#2f333b] pt-2 mt-0.5 flex flex-col gap-1.5">
                        <div className="text-[10.5px] font-semibold text-zinc-300">
                          Slots Matériaux ({obj.material.length})
                        </div>
                        {obj.material.map((slotMat, slotIdx) => {
                          const std =
                            slotMat instanceof THREE.MeshStandardMaterial ? slotMat : null;
                          const slotHex = std?.color
                            ? '#' + std.color.getHexString()
                            : '#ffffff';
                          const slotTexName = std?.userData?.textureName as string | undefined;
                          const slotTexId = textures.find((t) => t.name === slotTexName)?.id || '';
                          return (
                            <div key={slotIdx} className="flex items-center gap-1.5">
                              <input
                                type="color"
                                value={slotHex}
                                onChange={(e) =>
                                  onMaterialSlotColorChange(
                                    selectedObject.id,
                                    slotIdx,
                                    e.target.value
                                  )
                                }
                                className="w-6 h-6 bg-transparent border border-[#3b3f4a] rounded cursor-pointer shrink-0"
                                title={`Couleur Slot ${slotIdx + 1}`}
                              />
                              <div className="flex-1 min-w-0">
                                <TextureDropSlot
                                  compact
                                  emptyOptionLabel={`Slot ${slotIdx + 1} (${
                                    slotMat?.name || 'Sans texture'
                                  })`}
                                  selectedTextureId={slotTexId}
                                  textures={textures}
                                  draggingAssetKind={draggingAssetKind}
                                  onAssignTextureId={(texId) =>
                                    onAssignMaterialSlotTexture(
                                      selectedObject.id,
                                      slotIdx,
                                      texId
                                    )
                                  }
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <TextureDropSlot
                        label="Texture (Albedo)"
                        selectedTextureId={
                          textures.find((t) => t.name === selectedObject.meta.textureName)?.id ||
                          ''
                        }
                        textures={textures}
                        draggingAssetKind={draggingAssetKind}
                        onAssignTextureId={(texId) =>
                          onAssignTextureById(selectedObject.id, texId)
                        }
                      />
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
            )}
          </div>
        );
      })()}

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
        ) : comp.kind === 'car_controller' ? (
          <CarControllerSection
            key={comp.id}
            carObject={selectedObject}
            component={comp}
            allObjects={allObjects}
            onUpdate={(updated) => onUpdateComponent(selectedObject.id, updated)}
            onRemove={(componentId) => onRemoveComponent(selectedObject.id, componentId)}
          />
        ) : comp.kind === 'camera_tps' ? (
          <CameraTpsSection
            key={comp.id}
            cameraObject={selectedObject}
            component={comp}
            allObjects={allObjects}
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
