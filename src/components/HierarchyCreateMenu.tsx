import { useEffect, useRef, useState } from 'react';
import {
  Box,
  Camera,
  ChevronDown,
  Circle,
  Cone,
  Cylinder,
  FolderPlus,
  Mountain,
  Pill,
  Plus,
  Square,
  Sun,
} from 'lucide-react';
import type { PrimitiveKind } from '../types/engine';

interface HierarchyCreateMenuProps {
  selectedParent: { id: number; name: string } | null;
  onCreateEmpty: (parentId: number | null) => void;
  onCreatePrimitive: (kind: PrimitiveKind, parentId: number | null) => void;
  onCreateTerrain: (parentId: number | null) => void;
  onCreateLight: (parentId: number | null) => void;
  onCreateCamera: (parentId: number | null) => void;
}

export function HierarchyCreateMenu({
  selectedParent,
  onCreateEmpty,
  onCreatePrimitive,
  onCreateTerrain,
  onCreateLight,
  onCreateCamera,
}: HierarchyCreateMenuProps) {
  const [open, setOpen] = useState(false);
  const [createAsChild, setCreateAsChild] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const effectiveParentId =
    selectedParent && createAsChild ? selectedParent.id : null;

  const primitiveItems: Array<{
    kind: PrimitiveKind;
    label: string;
    icon: typeof Box;
  }> = [
    { kind: 'cube', label: 'Cube', icon: Box },
    { kind: 'sphere', label: 'Sphère', icon: Circle },
    { kind: 'cylinder', label: 'Cylindre', icon: Cylinder },
    { kind: 'capsule', label: 'Capsule', icon: Pill },
    { kind: 'plane', label: 'Plan', icon: Square },
    { kind: 'cone', label: 'Cône', icon: Cone },
  ];

  return (
    <div ref={menuRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title="Créer un GameObject dans la Hiérarchie"
        className={`h-5 px-1.5 rounded border text-[11px] flex items-center gap-0.5 cursor-pointer transition-colors ${
          open
            ? 'bg-blue-600 border-blue-400 text-white'
            : 'bg-[#2a2e36] border-[#3d424d] text-zinc-200 hover:bg-[#353a44]'
        }`}
      >
        <Plus className="w-3 h-3" />
        <ChevronDown className="w-2.5 h-2.5 opacity-80" />
      </button>

      {open && (
        <div className="absolute left-0 top-6 w-56 bg-[#1e2025] border border-[#3a3f4a] rounded shadow-xl z-40 py-1 text-[11px] text-zinc-200">
          {selectedParent && (
            <label className="flex items-center gap-2 px-2.5 py-1.5 border-b border-[#2c3038] bg-[#17191d] cursor-pointer hover:bg-[#23262d]">
              <input
                type="checkbox"
                checked={createAsChild}
                onChange={(e) => setCreateAsChild(e.target.checked)}
                className="accent-blue-500 cursor-pointer"
              />
              <span className="text-[10.5px] text-sky-300 truncate">
                Enfant de « {selectedParent.name} »
              </span>
            </label>
          )}

          <button
            type="button"
            onClick={() => {
              onCreateEmpty(effectiveParentId);
              setOpen(false);
            }}
            className="w-full px-2.5 py-1.5 text-left flex items-center gap-2 hover:bg-[#2c5d87] hover:text-white cursor-pointer"
          >
            <FolderPlus className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
            <span>Create Empty (Objet Vide)</span>
          </button>

          {selectedParent && !createAsChild && (
            <button
              type="button"
              onClick={() => {
                onCreateEmpty(selectedParent.id);
                setOpen(false);
              }}
              className="w-full px-2.5 py-1.5 text-left flex items-center gap-2 hover:bg-[#2c5d87] hover:text-white cursor-pointer text-sky-200"
            >
              <FolderPlus className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span className="truncate">Create Empty Child</span>
            </button>
          )}

          <div className="my-1 border-t border-[#2c3038]" />
          <div className="px-2.5 py-0.5 text-[9.5px] uppercase tracking-wider text-zinc-400 font-semibold">
            3D Object
          </div>
          <div className="grid grid-cols-2 gap-0.5 px-1">
            {primitiveItems.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.kind}
                  type="button"
                  onClick={() => {
                    onCreatePrimitive(item.kind, effectiveParentId);
                    setOpen(false);
                  }}
                  className="px-2 py-1.5 rounded text-left flex items-center gap-1.5 hover:bg-[#2c5d87] hover:text-white cursor-pointer"
                >
                  <Icon className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          <div className="my-1 border-t border-[#2c3038]" />
          <div className="px-2.5 py-0.5 text-[9.5px] uppercase tracking-wider text-zinc-400 font-semibold">
            Scène & Environnement
          </div>
          <button
            type="button"
            onClick={() => {
              onCreateTerrain(effectiveParentId);
              setOpen(false);
            }}
            className="w-full px-2.5 py-1.5 text-left flex items-center gap-2 hover:bg-[#2c5d87] hover:text-white cursor-pointer"
          >
            <Mountain className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>Terrain</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onCreateLight(effectiveParentId);
              setOpen(false);
            }}
            className="w-full px-2.5 py-1.5 text-left flex items-center gap-2 hover:bg-[#2c5d87] hover:text-white cursor-pointer"
          >
            <Sun className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span>Lumière Directionnelle</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onCreateCamera(effectiveParentId);
              setOpen(false);
            }}
            className="w-full px-2.5 py-1.5 text-left flex items-center gap-2 hover:bg-[#2c5d87] hover:text-white cursor-pointer"
          >
            <Camera className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span>Caméra</span>
          </button>
        </div>
      )}
    </div>
  );
}
