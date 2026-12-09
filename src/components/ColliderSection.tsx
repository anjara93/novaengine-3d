import { useState } from 'react';
import { Box, ChevronDown, ChevronRight, Layers, RotateCcw, Trash2 } from 'lucide-react';
import type { ColliderComponent, Vec3Value } from '../types/engine';

interface ColliderSectionProps {
  component: ColliderComponent;
  isEditingInScene?: boolean;
  onToggleEditInScene?: (componentId: string, editing: boolean) => void;
  onUpdate: (updated: ColliderComponent) => void;
  onAutoFitBox?: (componentId: string) => void;
  onRemove: (componentId: string) => void;
}

export function ColliderSection({
  component,
  isEditingInScene = false,
  onToggleEditInScene,
  onUpdate,
  onAutoFitBox,
  onRemove,
}: ColliderSectionProps) {
  const [collapsed, setCollapsed] = useState(false);

  const isBox = component.kind === 'box_collider';

  const handleVecChange = (
    field: 'center' | 'size',
    axis: keyof Vec3Value,
    raw: string
  ) => {
    if (!isBox) return;
    const parsed = parseFloat(raw);
    const val = Number.isFinite(parsed) ? parsed : 0;
    const clamped = field === 'size' ? Math.max(0.01, val) : val;
    onUpdate({
      ...component,
      [field]: {
        ...component[field],
        [axis]: clamped,
      },
    });
  };

  return (
    <div className="bg-[#1e2024] border border-[#2f333b] rounded mb-2.5 overflow-hidden">
      <div className="bg-[#25282e] px-2.5 py-1.5 border-b border-[#2f333b] flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="text-zinc-400 hover:text-zinc-100 cursor-pointer shrink-0"
            title={collapsed ? 'Déplier' : 'Replier'}
          >
            {collapsed ? (
              <ChevronRight className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>

          <input
            type="checkbox"
            checked={component.enabled}
            onChange={(e) => onUpdate({ ...component, enabled: e.target.checked })}
            title="Activer / Désactiver le collider"
            className="accent-emerald-500 cursor-pointer shrink-0"
          />

          {isBox ? (
            <Box className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          ) : (
            <Layers className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          )}

          <span className="text-[11px] font-semibold text-zinc-100 truncate">
            {isBox ? 'Box Collider' : 'Mesh Collider'}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <span className="text-[10px] text-zinc-400 mr-1">Physics</span>
          {isBox && onAutoFitBox && (
            <button
              type="button"
              onClick={() => onAutoFitBox(component.id)}
              title="Réajuster aux dimensions de l'objet"
              className="p-1 rounded text-zinc-400 hover:text-zinc-100 hover:bg-white/10 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          )}
          <button
            type="button"
            onClick={() => onRemove(component.id)}
            title="Supprimer le composant"
            className="p-1 rounded text-zinc-400 hover:text-red-400 hover:bg-red-500/10 cursor-pointer"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        </div>
      </div>

      {!collapsed && (
        <div className="p-2.5 flex flex-col gap-2 text-[11px]">
          {isBox && onToggleEditInScene && (
            <label
              className={`flex items-center justify-between gap-2 px-2 py-1.5 rounded border cursor-pointer transition-colors ${
                isEditingInScene
                  ? 'bg-lime-950/50 border-lime-500/70 text-lime-200'
                  : 'bg-[#17191d] border-[#2e323b] text-zinc-200 hover:border-[#414754]'
              }`}
            >
              <span className="font-medium">Éditer dans la scène (Hauteur / Largeur)</span>
              <input
                type="checkbox"
                checked={isEditingInScene}
                onChange={(e) => onToggleEditInScene(component.id, e.target.checked)}
                className="accent-lime-500 cursor-pointer"
              />
            </label>
          )}

          {isBox && isEditingInScene && (
            <div className="text-[10px] text-lime-300/90 px-1">
              Glissez les poignées vertes sur les faces du collider dans la scène (Shift = symétrique).
            </div>
          )}

          <label className="flex items-center justify-between gap-2 cursor-pointer">
            <span className="text-zinc-400">Is Trigger</span>
            <input
              type="checkbox"
              checked={component.isTrigger}
              onChange={(e) => onUpdate({ ...component, isTrigger: e.target.checked })}
              className="accent-sky-500 cursor-pointer"
            />
          </label>

          {isBox ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="text-zinc-400 min-w-[54px]">Center</span>
                <div className="grid grid-cols-3 gap-1 flex-1">
                  {(['x', 'y', 'z'] as const).map((axis) => (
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
                        step="0.05"
                        value={component.center[axis]}
                        onChange={(e) => handleVecChange('center', axis, e.target.value)}
                        className="w-full bg-transparent px-1 py-0.5 text-[11px] text-zinc-100 font-mono-num outline-none"
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-zinc-400 min-w-[54px]">Size</span>
                <div className="grid grid-cols-3 gap-1 flex-1">
                  {(['x', 'y', 'z'] as const).map((axis) => (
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
                        step="0.05"
                        min="0.01"
                        value={component.size[axis]}
                        onChange={(e) => handleVecChange('size', axis, e.target.value)}
                        className="w-full bg-transparent px-1 py-0.5 text-[11px] text-zinc-100 font-mono-num outline-none"
                      />
                    </div>
                  ))}
                </div>
              </div>

              {onAutoFitBox && (
                <button
                  type="button"
                  onClick={() => onAutoFitBox(component.id)}
                  className="mt-0.5 py-1 px-2 bg-[#25282e] hover:bg-[#2f343d] border border-[#3a3f4a] rounded text-[10.5px] text-zinc-300 cursor-pointer transition-colors"
                >
                  Ajuster aux limites du maillage
                </button>
              )}
            </>
          ) : (
            <>
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span className="text-zinc-400">Convex</span>
                <input
                  type="checkbox"
                  checked={component.convex}
                  onChange={(e) => onUpdate({ ...component, convex: e.target.checked })}
                  className="accent-emerald-500 cursor-pointer"
                />
              </label>

              <div className="flex items-center justify-between text-[10.5px] text-zinc-400 pt-1 border-t border-[#2a2d35]">
                <span>Géométrie</span>
                {component.hasMesh ? (
                  <span className="font-mono-num text-zinc-300">
                    {component.triangleCount.toLocaleString('fr-FR')} triangles
                  </span>
                ) : (
                  <span className="text-amber-400">Aucun maillage détecté</span>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
