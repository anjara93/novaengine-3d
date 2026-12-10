import { useEffect, useRef, useState } from 'react';
import {
  ChevronRight,
  Folder,
  FolderOpen,
  FolderPlus,
  ImagePlus,
  Package,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { MaterialSpherePreview } from './MaterialSpherePreview';
import type {
  AssetFolder,
  DraggedAssetPayload,
  MaterialAsset,
  ModelAsset,
  TextureAsset,
} from '../types/engine';

export const ASSET_DRAG_MIME = 'application/x-nova-asset';

interface AssetsBrowserProps {
  folders: AssetFolder[];
  models: ModelAsset[];
  textures: TextureAsset[];
  materials: MaterialAsset[];
  currentFolderId: string | null;
  selectedAssetIds: string[];
  inspectedMaterialId: string | null;
  onSelectAssets: (ids: string[]) => void;
  onDeleteSelectedAssets: () => void;
  onNavigateFolder: (folderId: string | null) => void;
  onCreateFolder: (name: string, parentId: string | null) => void;
  onRenameFolder: (folderId: string, name: string) => void;
  onDeleteFolder: (folderId: string) => void;
  onMoveAssetToFolder: (payload: DraggedAssetPayload, targetFolderId: string | null) => void;
  onDragAssetStart: (payload: DraggedAssetPayload) => void;
  onDragAssetEnd: () => void;
  onImportModels: (files: FileList | File[], folderId: string | null) => void;
  onImportTextures: (files: FileList | File[], folderId: string | null) => void;
  onCreateMaterial: (folderId: string | null) => void;
  onSelectMaterial: (id: string) => void;
  onTextureClick: (tex: TextureAsset) => void;
  onDeleteModelAsset: (id: string) => void;
  onDeleteTextureAsset: (id: string) => void;
  onDeleteMaterialAsset: (id: string) => void;
}

export function AssetsBrowser({
  folders,
  models,
  textures,
  materials,
  currentFolderId,
  selectedAssetIds,
  inspectedMaterialId,
  onSelectAssets,
  onDeleteSelectedAssets,
  onNavigateFolder,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  onMoveAssetToFolder,
  onDragAssetStart,
  onDragAssetEnd,
  onImportModels,
  onImportTextures,
  onCreateMaterial,
  onSelectMaterial,
  onTextureClick,
  onDeleteModelAsset,
  onDeleteTextureAsset,
  onDeleteMaterialAsset,
}: AssetsBrowserProps) {
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('Nouveau dossier');
  const [editingFolderId, setEditingFolderId] = useState<string | null>(null);
  const [editingFolderName, setEditingFolderName] = useState('');
  const [hoverFolderId, setHoverFolderId] = useState<string | 'root' | null>(null);
  const [isOsDropOver, setIsOsDropOver] = useState(false);

  const newFolderInputRef = useRef<HTMLInputElement>(null);
  const editFolderInputRef = useRef<HTMLInputElement>(null);
  const anchorIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (isCreatingFolder) {
      setTimeout(() => {
        newFolderInputRef.current?.focus();
        newFolderInputRef.current?.select();
      }, 15);
    }
  }, [isCreatingFolder]);

  useEffect(() => {
    if (editingFolderId) {
      setTimeout(() => {
        editFolderInputRef.current?.focus();
        editFolderInputRef.current?.select();
      }, 15);
    }
  }, [editingFolderId]);

  // Build breadcrumb path from root -> currentFolderId
  const breadcrumbs: AssetFolder[] = [];
  let cursorId = currentFolderId;
  const visited = new Set<string>();
  while (cursorId) {
    if (visited.has(cursorId)) break;
    visited.add(cursorId);
    const f = folders.find((item) => item.id === cursorId);
    if (!f) break;
    breadcrumbs.unshift(f);
    cursorId = f.parentId;
  }

  const childFolders = folders.filter((f) => f.parentId === currentFolderId);
  const visibleMaterials = materials.filter((m) => (m.folderId ?? null) === currentFolderId);
  const visibleModels = models.filter((m) => m.folderId === currentFolderId);
  const visibleTextures = textures.filter((t) => t.folderId === currentFolderId);

  const orderedVisibleIds = [
    ...childFolders.map((f) => f.id),
    ...visibleMaterials.map((m) => m.id),
    ...visibleModels.map((m) => m.id),
    ...visibleTextures.map((t) => t.id),
  ];

  const handleItemSelect = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    if (e.shiftKey && anchorIdRef.current) {
      const startIdx = orderedVisibleIds.indexOf(anchorIdRef.current);
      const endIdx = orderedVisibleIds.indexOf(id);
      if (startIdx !== -1 && endIdx !== -1) {
        const [from, to] = startIdx <= endIdx ? [startIdx, endIdx] : [endIdx, startIdx];
        const rangeIds = orderedVisibleIds.slice(from, to + 1);
        const merged =
          e.ctrlKey || e.metaKey
            ? Array.from(new Set([...selectedAssetIds, ...rangeIds]))
            : rangeIds;
        onSelectAssets(merged);
        return;
      }
    }

    if (e.ctrlKey || e.metaKey) {
      const exists = selectedAssetIds.includes(id);
      const next = exists
        ? selectedAssetIds.filter((x) => x !== id)
        : [...selectedAssetIds, id];
      onSelectAssets(next);
      anchorIdRef.current = id;
      return;
    }

    onSelectAssets([id]);
    anchorIdRef.current = id;
  };

  const countFolderItems = (folderId: string): number => {
    const subFolders = folders.filter((f) => f.parentId === folderId).length;
    const subMaterials = materials.filter((m) => (m.folderId ?? null) === folderId).length;
    const subModels = models.filter((m) => m.folderId === folderId).length;
    const subTextures = textures.filter((t) => t.folderId === folderId).length;
    return subFolders + subMaterials + subModels + subTextures;
  };

  const handleConfirmCreateFolder = () => {
    const trimmed = newFolderName.trim();
    if (trimmed) {
      onCreateFolder(trimmed, currentFolderId);
    }
    setIsCreatingFolder(false);
    setNewFolderName('Nouveau dossier');
  };

  const handleConfirmRenameFolder = () => {
    if (editingFolderId) {
      const trimmed = editingFolderName.trim();
      if (trimmed) {
        onRenameFolder(editingFolderId, trimmed);
      }
    }
    setEditingFolderId(null);
  };

  const parseDragPayload = (e: React.DragEvent): DraggedAssetPayload | null => {
    const raw = e.dataTransfer.getData(ASSET_DRAG_MIME);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as DraggedAssetPayload;
    } catch {
      return null;
    }
  };

  const startInternalDrag = (e: React.DragEvent, basePayload: DraggedAssetPayload) => {
    let payload = basePayload;
    if (selectedAssetIds.includes(basePayload.id) && selectedAssetIds.length > 1) {
      payload = { ...basePayload, selectedIds: selectedAssetIds };
    } else if (!selectedAssetIds.includes(basePayload.id)) {
      onSelectAssets([basePayload.id]);
      anchorIdRef.current = basePayload.id;
    }
    e.dataTransfer.setData(ASSET_DRAG_MIME, JSON.stringify(payload));
    e.dataTransfer.effectAllowed = 'copyMove';
    onDragAssetStart(payload);
  };

  const isEmpty =
    childFolders.length === 0 &&
    visibleMaterials.length === 0 &&
    visibleModels.length === 0 &&
    visibleTextures.length === 0;

  return (
    <div
      className={`h-full flex flex-col relative ${
        isOsDropOver ? 'ring-2 ring-inset ring-blue-500/80 bg-blue-500/5' : ''
      }`}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setIsOsDropOver(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          setIsOsDropOver(false);
        }
      }}
      onDrop={(e) => {
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          e.preventDefault();
          e.stopPropagation();
          setIsOsDropOver(false);
          onImportModels(e.dataTransfer.files, currentFolderId);
          onImportTextures(e.dataTransfer.files, currentFolderId);
        } else {
          setIsOsDropOver(false);
        }
      }}
    >
      {/* Breadcrumb & Actions Sub-Bar */}
      <div className="px-2.5 py-1.5 bg-[#191b1f] border-b border-[#2b2f37] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1 min-w-0 overflow-x-auto">
          <button
            type="button"
            onClick={() => {
              onSelectAssets([]);
              onNavigateFolder(null);
            }}
            onDragOver={(e) => {
              if (e.dataTransfer.types.includes(ASSET_DRAG_MIME)) {
                e.preventDefault();
                setHoverFolderId('root');
              }
            }}
            onDragLeave={() => setHoverFolderId(null)}
            onDrop={(e) => {
              const payload = parseDragPayload(e);
              setHoverFolderId(null);
              if (payload) {
                e.preventDefault();
                e.stopPropagation();
                onMoveAssetToFolder(payload, null);
              }
            }}
            className={`px-1.5 py-0.5 rounded text-[11px] font-medium flex items-center gap-1 cursor-pointer shrink-0 transition-colors ${
              currentFolderId === null
                ? 'text-zinc-100 bg-[#262a32]'
                : 'text-zinc-400 hover:text-zinc-100 hover:bg-[#242830]'
            } ${hoverFolderId === 'root' ? 'ring-1 ring-amber-400 bg-amber-500/15' : ''}`}
          >
            <FolderOpen className="w-3.5 h-3.5 text-amber-400" />
            <span>Assets</span>
          </button>

          {breadcrumbs.map((crumb, idx) => {
            const isLast = idx === breadcrumbs.length - 1;
            return (
              <div key={crumb.id} className="flex items-center gap-1 shrink-0">
                <ChevronRight className="w-3 h-3 text-zinc-500" />
                <button
                  type="button"
                  onClick={() => {
                    onSelectAssets([]);
                    onNavigateFolder(crumb.id);
                  }}
                  onDragOver={(e) => {
                    if (e.dataTransfer.types.includes(ASSET_DRAG_MIME)) {
                      e.preventDefault();
                      setHoverFolderId(crumb.id);
                    }
                  }}
                  onDragLeave={() => setHoverFolderId(null)}
                  onDrop={(e) => {
                    const payload = parseDragPayload(e);
                    setHoverFolderId(null);
                    if (payload) {
                      e.preventDefault();
                      e.stopPropagation();
                      onMoveAssetToFolder(payload, crumb.id);
                    }
                  }}
                  className={`px-1.5 py-0.5 rounded text-[11px] font-medium max-w-[140px] truncate cursor-pointer transition-colors ${
                    isLast
                      ? 'text-zinc-100 bg-[#262a32]'
                      : 'text-zinc-400 hover:text-zinc-100 hover:bg-[#242830]'
                  } ${
                    hoverFolderId === crumb.id ? 'ring-1 ring-amber-400 bg-amber-500/15' : ''
                  }`}
                >
                  {crumb.name}
                </button>
              </div>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {selectedAssetIds.length > 0 && (
            <div className="flex items-center gap-1 mr-1 px-1.5 py-0.5 rounded bg-[#232b38] border border-blue-500/50">
              <span className="text-[10.5px] font-medium text-blue-200 font-mono-num">
                {selectedAssetIds.length} sél.
              </span>
              <button
                type="button"
                onClick={onDeleteSelectedAssets}
                title="Supprimer les éléments sélectionnés"
                className="p-0.5 rounded text-red-300 hover:bg-red-500/20 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => onSelectAssets([])}
                title="Désélectionner"
                className="p-0.5 rounded text-zinc-400 hover:text-zinc-100 cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}

          {isCreatingFolder ? (
            <div className="flex items-center gap-1">
              <input
                ref={newFolderInputRef}
                type="text"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleConfirmCreateFolder();
                  else if (e.key === 'Escape') {
                    setIsCreatingFolder(false);
                    setNewFolderName('Nouveau dossier');
                  }
                }}
                onBlur={handleConfirmCreateFolder}
                className="w-32 bg-[#121316] border border-amber-500 rounded px-2 py-0.5 text-[11px] text-zinc-100 outline-none"
                placeholder="Nom du dossier"
              />
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setIsCreatingFolder(true)}
              className="px-2 py-0.5 rounded border bg-[#262a31] border-[#3a3f4a] hover:bg-[#313640] text-[10.5px] text-zinc-200 flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <FolderPlus className="w-3 h-3 text-amber-400" />
              <span>Nouveau dossier</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onCreateMaterial(currentFolderId)}
            title="Créer un nouveau Matériau dans ce dossier"
            className="px-2 py-0.5 rounded border bg-[#212b3a] border-sky-500/45 hover:bg-[#2a384d] text-[10.5px] text-sky-200 flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3 h-3 text-sky-400" />
            <span>Matériau</span>
          </button>

          <label className="px-2 py-0.5 rounded border bg-[#262a31] border-[#3a3f4a] hover:bg-[#313640] text-[10.5px] text-zinc-200 flex items-center gap-1 cursor-pointer whitespace-nowrap">
            <Package className="w-3 h-3 text-indigo-400" />
            <span>FBX / OBJ</span>
            <input
              type="file"
              accept=".fbx,.obj"
              multiple
              hidden
              onChange={(e) => {
                if (e.target.files) onImportModels(e.target.files, currentFolderId);
                e.target.value = '';
              }}
            />
          </label>

          <label className="px-2 py-0.5 rounded border bg-[#262a31] border-[#3a3f4a] hover:bg-[#313640] text-[10.5px] text-zinc-200 flex items-center gap-1 cursor-pointer whitespace-nowrap">
            <ImagePlus className="w-3 h-3 text-blue-400" />
            <span>Texture</span>
            <input
              type="file"
              accept="image/*"
              multiple
              hidden
              onChange={(e) => {
                if (e.target.files) onImportTextures(e.target.files, currentFolderId);
                e.target.value = '';
              }}
            />
          </label>
        </div>
      </div>

      {/* Grid Area */}
      <div
        className="flex-1 overflow-y-auto p-2"
        onClick={() => onSelectAssets([])}
      >
        {isEmpty ? (
          <div className="h-full flex flex-col items-center justify-center text-zinc-500 text-xs gap-1.5">
            <span>Dossier vide</span>
            <span className="text-[11px] text-zinc-600">
              Créez un Matériau ou importez des fichiers .FBX, .OBJ ou Textures ici, puis glissez-les vers la scène 3D.
            </span>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2.5 select-none">
            {/* Folders */}
            {childFolders.map((folder) => {
              const itemCount = countFolderItems(folder.id);
              const isHovered = hoverFolderId === folder.id;
              const isEditing = editingFolderId === folder.id;
              const isSelected = selectedAssetIds.includes(folder.id);
              return (
                <div
                  key={folder.id}
                  draggable={!isEditing}
                  onClick={(e) => handleItemSelect(e, folder.id)}
                  onDragStart={(e) => startInternalDrag(e, { kind: 'folder', id: folder.id })}
                  onDragEnd={onDragAssetEnd}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    onSelectAssets([]);
                    onNavigateFolder(folder.id);
                  }}
                  onDragOver={(e) => {
                    if (e.dataTransfer.types.includes(ASSET_DRAG_MIME)) {
                      e.preventDefault();
                      setHoverFolderId(folder.id);
                    }
                  }}
                  onDragLeave={() => setHoverFolderId(null)}
                  onDrop={(e) => {
                    const payload = parseDragPayload(e);
                    setHoverFolderId(null);
                    if (payload) {
                      e.preventDefault();
                      e.stopPropagation();
                      onMoveAssetToFolder(payload, folder.id);
                    }
                  }}
                  title="Double-cliquer pour ouvrir · Ctrl/Shift pour sélection multiple"
                  className={`group relative w-24 border rounded p-1.5 flex flex-col items-center gap-1 cursor-pointer transition-colors ${
                    isHovered
                      ? 'border-amber-400 bg-amber-500/15'
                      : isSelected
                      ? 'bg-[#21334d] border-blue-400 ring-1 ring-blue-400/60'
                      : 'bg-[#17191d] border-[#2f333b] hover:border-amber-500/70'
                  }`}
                >
                  <div className="absolute top-1 right-1 hidden group-hover:flex items-center gap-0.5 bg-[#121316]/90 rounded px-0.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditingFolderId(folder.id);
                        setEditingFolderName(folder.name);
                      }}
                      title="Renommer"
                      className="p-0.5 text-zinc-400 hover:text-zinc-100 cursor-pointer"
                    >
                      <Pencil className="w-2.5 h-2.5" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteFolder(folder.id);
                      }}
                      title="Supprimer le dossier"
                      className="p-0.5 text-zinc-400 hover:text-red-400 cursor-pointer"
                    >
                      <Trash2 className="w-2.5 h-2.5" />
                    </button>
                  </div>

                  <div className="w-14 h-12 rounded flex items-center justify-center">
                    <Folder className="w-8 h-8 text-amber-400 fill-amber-400/20" />
                  </div>

                  {isEditing ? (
                    <input
                      ref={editFolderInputRef}
                      type="text"
                      value={editingFolderName}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => setEditingFolderName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleConfirmRenameFolder();
                        else if (e.key === 'Escape') setEditingFolderId(null);
                      }}
                      onBlur={handleConfirmRenameFolder}
                      className="w-full bg-[#121316] border border-amber-500 rounded px-1 py-0.5 text-[10px] text-center text-zinc-100 outline-none"
                    />
                  ) : (
                    <div className="text-[10.5px] text-zinc-200 font-medium truncate w-full text-center">
                      {folder.name}
                    </div>
                  )}

                  <div className="text-[9.5px] text-zinc-500 font-mono-num">
                    {itemCount} élément{itemCount > 1 ? 's' : ''}
                  </div>
                </div>
              );
            })}

            {/* Unity-style Spherical Material Assets */}
            {visibleMaterials.map((mat) => {
              const isSelected =
                selectedAssetIds.includes(mat.id) || inspectedMaterialId === mat.id;
              const resolvedTex = mat.textureId
                ? textures.find((t) => t.id === mat.textureId)
                : mat.textureName
                  ? textures.find((t) => t.name === mat.textureName)
                  : undefined;
              return (
                <div
                  key={mat.id}
                  draggable
                  onClick={(e) => {
                    handleItemSelect(e, mat.id);
                    onSelectMaterial(mat.id);
                  }}
                  onDragStart={(e) => startInternalDrag(e, { kind: 'material', id: mat.id })}
                  onDragEnd={onDragAssetEnd}
                  title={`Cliquer pour éditer "${mat.name}" dans l'Inspecteur · Glisser sur un objet 3D pour l'assigner`}
                  className={`group relative w-24 border rounded p-1.5 flex flex-col items-center gap-1 cursor-grab active:cursor-grabbing transition-colors ${
                    isSelected
                      ? 'bg-[#21334d] border-sky-400 ring-1 ring-sky-400/60'
                      : 'bg-[#17191d] border-[#2f333b] hover:border-sky-500'
                  }`}
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteMaterialAsset(mat.id);
                    }}
                    title="Supprimer le matériau"
                    className="hidden group-hover:block absolute top-1 right-1 p-0.5 rounded bg-[#121316]/90 text-zinc-400 hover:text-red-400 cursor-pointer z-10"
                  >
                    <Trash2 className="w-2.5 h-2.5" />
                  </button>

                  <div className="w-14 h-12 rounded bg-[#121316]/70 flex items-center justify-center">
                    <MaterialSpherePreview
                      material={mat}
                      textureUrl={resolvedTex?.url ?? null}
                      size={40}
                    />
                  </div>
                  <div className="text-[10.5px] text-zinc-200 font-medium truncate w-full text-center">
                    {mat.name}
                  </div>
                  <div className="text-[9.5px] text-sky-400/80">Matériau</div>
                </div>
              );
            })}

            {/* Imported 3D Models (FBX / OBJ) */}
            {visibleModels.map((mod) => {
              const isSelected = selectedAssetIds.includes(mod.id);
              return (
                <div
                  key={mod.id}
                  draggable
                  onClick={(e) => handleItemSelect(e, mod.id)}
                  onDragStart={(e) => startInternalDrag(e, { kind: 'model', id: mod.id })}
                  onDragEnd={onDragAssetEnd}
                  title={`Glisser "${mod.name}" vers la scène 3D · Ctrl/Shift pour sélection multiple`}
                  className={`group relative w-24 border rounded p-1.5 flex flex-col items-center gap-1 cursor-grab active:cursor-grabbing transition-colors ${
                    isSelected
                      ? 'bg-[#21334d] border-blue-400 ring-1 ring-blue-400/60'
                      : 'bg-[#17191d] border-[#2f333b] hover:border-blue-500'
                  }`}
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteModelAsset(mod.id);
                    }}
                    title="Supprimer de l'Asset"
                    className="hidden group-hover:block absolute top-1 right-1 p-0.5 rounded bg-[#121316]/90 text-zinc-400 hover:text-red-400 cursor-pointer"
                  >
                    <Trash2 className="w-2.5 h-2.5" />
                  </button>

                  <div className="w-14 h-12 rounded bg-[#121316] flex items-center justify-center relative">
                    <Package className="w-6 h-6 text-indigo-400" />
                    <span className="absolute bottom-0.5 right-1 text-[8.5px] font-mono-num font-semibold text-indigo-300">
                      {mod.ext}
                    </span>
                    {mod.partCount && mod.partCount > 1 && (
                      <span
                        title={`${mod.partCount} parties séparées dans ce fichier`}
                        className="absolute top-0.5 left-1 text-[8.5px] font-mono-num font-semibold text-amber-300"
                      >
                        {mod.partCount}p
                      </span>
                    )}
                  </div>
                  <div className="text-[10.5px] text-zinc-200 truncate w-full text-center">
                    {mod.name}
                  </div>
                  <div className="text-[9.5px] text-zinc-500">
                    {mod.partCount && mod.partCount > 1
                      ? `${mod.partCount} parties`
                      : 'Glisser vers 3D'}
                  </div>
                </div>
              );
            })}

            {/* Textures */}
            {visibleTextures.map((tex) => {
              const isSelected = selectedAssetIds.includes(tex.id);
              return (
                <div
                  key={tex.id}
                  draggable
                  onClick={(e) => handleItemSelect(e, tex.id)}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    onTextureClick(tex);
                  }}
                  onDragStart={(e) => startInternalDrag(e, { kind: 'texture', id: tex.id })}
                  onDragEnd={onDragAssetEnd}
                  title={`Glisser "${tex.name}" sur un objet 3D ou double-cliquer pour l'appliquer · Ctrl/Shift pour sélection multiple`}
                  className={`group relative w-24 border rounded p-1.5 flex flex-col items-center gap-1 cursor-grab active:cursor-grabbing transition-colors ${
                    isSelected
                      ? 'bg-[#21334d] border-blue-400 ring-1 ring-blue-400/60'
                      : 'bg-[#17191d] border-[#2f333b] hover:border-blue-500'
                  }`}
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteTextureAsset(tex.id);
                    }}
                    title="Supprimer de l'Asset"
                    className="hidden group-hover:block absolute top-1 right-1 p-0.5 rounded bg-[#121316]/90 text-zinc-400 hover:text-red-400 cursor-pointer"
                  >
                    <Trash2 className="w-2.5 h-2.5" />
                  </button>

                  <div className="w-14 h-12 rounded bg-[#121316] overflow-hidden">
                    <img
                      src={tex.url}
                      alt={tex.name}
                      draggable={false}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="text-[10.5px] text-zinc-300 truncate w-full text-center">
                    {tex.name}
                  </div>
                  <div className="text-[9.5px] text-zinc-500">Texture</div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
