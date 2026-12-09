import {
  Copy,
  Layers,
  Plus,
  Trash2,
} from 'lucide-react';
import type { MaterialAsset, TextureAsset } from '../types/engine';

interface MaterialLibraryPanelProps {
  materials: MaterialAsset[];
  textures: TextureAsset[];
  selectedMaterialId: string | null;
  assignableSelectionCount: number;
  onSelect: (id: string) => void;
  onCreate: () => void;
  onUpdate: (asset: MaterialAsset) => void;
  onDelete: (id: string) => void;
  onAssign: () => void;
}

function RangeField({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="flex flex-col gap-1 text-[10.5px] text-zinc-400">
      <span className="flex items-center justify-between">
        <span>{label}</span>
        <span className="font-mono-num text-zinc-200">{value.toFixed(2)}</span>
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

function CheckField({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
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

export function MaterialLibraryPanel({
  materials,
  textures,
  selectedMaterialId,
  assignableSelectionCount,
  onSelect,
  onCreate,
  onUpdate,
  onDelete,
  onAssign,
}: MaterialLibraryPanelProps) {
  const selected = materials.find((material) => material.id === selectedMaterialId) ?? null;
  const patch = (changes: Partial<MaterialAsset>) => {
    if (selected) onUpdate({ ...selected, ...changes });
  };

  return (
    <section className="bg-[#1e2024] border border-[#2f333b] rounded mb-3 overflow-hidden">
      <div className="bg-[#25282e] px-2.5 py-2 border-b border-[#2f333b] flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Layers className="w-3.5 h-3.5 text-blue-400 shrink-0" />
          <span className="text-[11px] font-semibold text-zinc-100">Bibliothèque de matériaux</span>
          <span className="text-[9.5px] text-zinc-500 font-mono-num">{materials.length}</span>
        </div>
        <button
          type="button"
          onClick={onCreate}
          className="px-2 py-1 rounded border border-blue-500/40 bg-blue-600/15 hover:bg-blue-600/25 text-[10px] text-blue-200 flex items-center gap-1 cursor-pointer shrink-0"
        >
          <Plus className="w-3 h-3" />
          Créer
        </button>
      </div>

      <div className="p-2 flex flex-col gap-2">
        {materials.length > 0 ? (
          <div className="flex flex-col gap-1 max-h-28 overflow-y-auto">
            {materials.map((material) => (
              <button
                type="button"
                key={material.id}
                onClick={() => onSelect(material.id)}
                className={`w-full flex items-center gap-2 px-2 py-1.5 rounded border text-left transition-colors cursor-pointer ${
                  selectedMaterialId === material.id
                    ? 'bg-[#23344b] border-blue-500/70'
                    : 'bg-[#16181c] border-[#2c3038] hover:border-[#4b5563]'
                }`}
              >
                <span
                  className="w-5 h-5 rounded border border-white/15 shrink-0"
                  style={{ backgroundColor: material.color }}
                />
                <span className="text-[10.5px] text-zinc-200 truncate flex-1">{material.name}</span>
                {material.textureId && <span className="text-[9px] text-blue-300">Texture</span>}
                {material.doubleSided && <span className="text-[9px] text-zinc-400">2 faces</span>}
                {material.alphaClip && <span className="text-[9px] text-amber-300">Alpha</span>}
              </button>
            ))}
          </div>
        ) : (
          <div className="py-2 text-[10.5px] text-zinc-500 text-center">
            Aucun matériau. Clique sur Créer pour commencer.
          </div>
        )}

        {selected && (
          <div className="border-t border-[#30343d] pt-2 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <input
                type="text"
                value={selected.name}
                onChange={(e) => patch({ name: e.target.value })}
                className="min-w-0 flex-1 bg-[#141518] border border-[#353942] rounded px-2 py-1 text-[11px] text-zinc-100 outline-none focus:border-blue-500"
                aria-label="Nom du matériau"
              />
              <button
                type="button"
                onClick={() => onDelete(selected.id)}
                title="Supprimer le matériau de la bibliothèque"
                className="p-1 rounded text-zinc-500 hover:text-red-400 hover:bg-red-500/10 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 text-[10.5px] text-zinc-400">
              <span>Couleur</span>
              <input
                type="color"
                value={selected.color}
                onChange={(e) => patch({ color: e.target.value })}
                className="w-10 h-6 bg-transparent border border-[#3b3f4a] rounded cursor-pointer"
              />
            </div>

            <RangeField
              label="Rugosité"
              value={selected.roughness}
              min={0}
              max={1}
              step={0.01}
              onChange={(value) => patch({ roughness: value })}
            />
            <RangeField
              label="Métallicité"
              value={selected.metalness}
              min={0}
              max={1}
              step={0.01}
              onChange={(value) => patch({ metalness: value })}
            />

            <div className="flex flex-col gap-1 text-[10.5px]">
              <span className="text-zinc-400">Texture Albedo / Couleur</span>
              <select
                value={selected.textureId ?? ''}
                onChange={(e) => {
                  const texture = textures.find((item) => item.id === e.target.value);
                  patch({
                    textureId: texture?.id ?? null,
                    textureName: texture?.name ?? null,
                  });
                }}
                className="w-full bg-[#141518] border border-[#353942] rounded px-2 py-1 text-zinc-100 outline-none focus:border-blue-500"
              >
                <option value="">Aucune texture</option>
                {textures.map((texture) => (
                  <option value={texture.id} key={texture.id}>{texture.name}</option>
                ))}
              </select>
              {textures.length === 0 && (
                <span className="text-[9.5px] text-zinc-500">
                  Importe d'abord une image dans le panneau Assets, onglet Textures.
                </span>
              )}
            </div>

            {selected.textureId && (
              <div className="grid grid-cols-2 gap-2">
                <label className="flex flex-col gap-1 text-[10px] text-zinc-400">
                  Tiling X
                  <input
                    type="number"
                    min="0.01"
                    step="0.25"
                    value={selected.tileX}
                    onChange={(e) => patch({ tileX: Math.max(0.01, Number(e.target.value) || 1) })}
                    className="w-full bg-[#141518] border border-[#353942] rounded px-2 py-1 text-zinc-100 outline-none"
                  />
                </label>
                <label className="flex flex-col gap-1 text-[10px] text-zinc-400">
                  Tiling Y
                  <input
                    type="number"
                    min="0.01"
                    step="0.25"
                    value={selected.tileY}
                    onChange={(e) => patch({ tileY: Math.max(0.01, Number(e.target.value) || 1) })}
                    className="w-full bg-[#141518] border border-[#353942] rounded px-2 py-1 text-zinc-100 outline-none"
                  />
                </label>
              </div>
            )}

            <div className="border-t border-[#30343d] pt-2 flex flex-col gap-2">
              <CheckField
                label="Double Face"
                checked={selected.doubleSided}
                onChange={(value) => patch({ doubleSided: value })}
              />
              <CheckField
                label="Alpha Clipping"
                checked={selected.alphaClip}
                onChange={(value) => patch({ alphaClip: value })}
              />
              {selected.alphaClip && (
                <>
                  <RangeField
                    label="Seuil de découpe alpha"
                    value={selected.alphaCutoff}
                    min={0}
                    max={1}
                    step={0.01}
                    onChange={(value) => patch({ alphaCutoff: value })}
                  />
                  <div className="text-[9.5px] leading-relaxed text-zinc-500">
                    Les pixels dont l'alpha est inférieur au seuil sont supprimés. Utilise une texture PNG avec transparence.
                  </div>
                </>
              )}
            </div>

            <button
              type="button"
              disabled={assignableSelectionCount === 0}
              onClick={onAssign}
              className="w-full py-1.5 px-2 rounded bg-blue-600 hover:bg-blue-500 disabled:bg-[#292d34] disabled:text-zinc-500 text-white text-[10.5px] font-semibold cursor-pointer disabled:cursor-not-allowed flex items-center justify-center gap-1.5"
            >
              <Copy className="w-3 h-3" />
              Assigner au(x) objet(s) sélectionné(s)
              {assignableSelectionCount > 0 ? ` (${assignableSelectionCount})` : ''}
            </button>
            {assignableSelectionCount === 0 && (
              <div className="text-[9.5px] text-zinc-500 text-center">
                Sélectionne un mesh ou un modèle dans la scène.
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
