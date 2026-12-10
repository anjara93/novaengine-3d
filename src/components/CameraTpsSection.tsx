import { useState } from 'react';
import { ChevronDown, ChevronRight, Crosshair, Trash2, Video, X } from 'lucide-react';
import type { CameraTpsComponent, GameObjectData } from '../types/engine';
import { HIERARCHY_DRAG_MIME, type HierarchyDragPayload } from '../engine/carControllerPhysics';

interface CameraTpsSectionProps {
  cameraObject: GameObjectData;
  component: CameraTpsComponent;
  allObjects: GameObjectData[];
  onUpdate: (updated: CameraTpsComponent) => void;
  onRemove: (componentId: string) => void;
}

function RangeParam({
  label,
  value,
  min,
  max,
  step = 0.1,
  suffix = '',
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  suffix?: string;
  onChange: (val: number) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-2 text-[10.5px]">
      <span className="text-zinc-400 min-w-[105px] truncate" title={label}>
        {label}
      </span>
      <div className="flex items-center gap-1 flex-1">
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={Math.min(max, Math.max(min, value))}
          onChange={(e) => onChange(parseFloat(e.target.value))}
          className="flex-1 accent-cyan-500 min-w-0"
        />
        <div className="flex items-center bg-[#141518] border border-[#353942] rounded px-1 py-0.5 w-16 shrink-0 focus-within:border-cyan-400">
          <input
            type="number"
            aria-label={label}
            min={min}
            max={max}
            step={step}
            value={Number(value.toFixed(2))}
            onChange={(e) => {
              const parsed = parseFloat(e.target.value);
              if (Number.isFinite(parsed)) {
                onChange(Math.max(min, Math.min(max, parsed)));
              }
            }}
            className="w-full bg-transparent text-[10.5px] text-zinc-100 font-mono-num text-right outline-none"
          />
          {suffix && <span className="text-[9.5px] text-zinc-500 ml-0.5">{suffix}</span>}
        </div>
      </div>
    </div>
  );
}

export function CameraTpsSection({
  cameraObject,
  component,
  allObjects,
  onUpdate,
  onRemove,
}: CameraTpsSectionProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);

  const targetGo = component.targetGoId
    ? allObjects.find((g) => g.id === component.targetGoId) || null
    : null;

  const selectableTargets = allObjects.filter(
    (g) => g.id !== cameraObject.id && g.type !== 'terrain' && g.type !== 'light'
  );

  const parseDrop = (e: React.DragEvent): HierarchyDragPayload | null => {
    const raw = e.dataTransfer.getData(HIERARCHY_DRAG_MIME);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as HierarchyDragPayload;
      if (typeof parsed.goId === 'number' && parsed.goId !== cameraObject.id) {
        return parsed;
      }
    } catch {
      return null;
    }
    return null;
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
            title="Activer / Désactiver Camera TPS"
            className="accent-cyan-500 cursor-pointer shrink-0"
          />

          <Video className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
          <span className="text-[11px] font-semibold text-zinc-100 truncate">
            Camera TPS
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <span className="text-[10px] text-cyan-300/80 mr-1">Camera</span>
          <button
            type="button"
            onClick={() => onRemove(component.id)}
            title="Supprimer Camera TPS"
            className="p-1 rounded text-zinc-400 hover:text-red-400 hover:bg-red-500/10 cursor-pointer"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        </div>
      </div>

      {!collapsed && (
        <div className="p-2.5 flex flex-col gap-2 text-[11px]">
          {cameraObject.type !== 'camera' && (
            <div className="text-[10px] text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded px-2 py-1">
              Ajoutez ce composant sur votre Main Camera pour qu&apos;il pilote la vue en jeu.
            </div>
          )}

          {/* Target Drop Field */}
          <div
            onDragOver={(e) => {
              if (e.dataTransfer.types.includes(HIERARCHY_DRAG_MIME)) {
                e.preventDefault();
                e.stopPropagation();
                e.dataTransfer.dropEffect = 'link';
                if (!isDragOver) setIsDragOver(true);
              }
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                setIsDragOver(false);
              }
            }}
            onDrop={(e) => {
              setIsDragOver(false);
              const payload = parseDrop(e);
              if (payload) {
                e.preventDefault();
                e.stopPropagation();
                onUpdate({ ...component, targetGoId: payload.goId });
              }
            }}
            className={`rounded border px-2 py-1.5 transition-colors ${
              isDragOver
                ? 'border-cyan-400 bg-cyan-500/15'
                : 'border-[#353942] bg-[#141518]'
            }`}
          >
            <div className="flex items-center justify-between gap-1.5 mb-1">
              <span className="text-[10.5px] font-semibold text-zinc-300 flex items-center gap-1">
                <Crosshair className="w-3 h-3 text-cyan-400" />
                Cible (Target — Voiture, Perso...)
              </span>
              {targetGo && (
                <button
                  type="button"
                  onClick={() => onUpdate({ ...component, targetGoId: null })}
                  title="Retirer la cible"
                  aria-label="Retirer la cible TPS"
                  className="text-zinc-500 hover:text-red-300 p-0.5 rounded cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            <select
              aria-label="Cible Camera TPS"
              value={component.targetGoId ?? ''}
              onChange={(e) => {
                const v = e.target.value ? Number(e.target.value) : null;
                onUpdate({ ...component, targetGoId: v });
              }}
              className="w-full bg-[#1c1f24] border border-[#2f343e] rounded px-1.5 py-1 text-[10.5px] text-zinc-100 outline-none focus:border-cyan-400 cursor-pointer"
            >
              <option value="">Glisser une cible depuis Hiérarchie ou choisir...</option>
              {selectableTargets.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </div>

          {/* Framing & Smoothness Sliders */}
          <div className="border-t border-[#2f333b] pt-2 flex flex-col gap-1.5">
            <RangeParam
              label="Distance"
              value={component.distance}
              min={1.5}
              max={25}
              step={0.1}
              suffix="m"
              onChange={(v) => onUpdate({ ...component, distance: v })}
            />
            <RangeParam
              label="Hauteur"
              value={component.height}
              min={0.2}
              max={12}
              step={0.1}
              suffix="m"
              onChange={(v) => onUpdate({ ...component, height: v })}
            />
            <RangeParam
              label="Décalage latéral"
              value={component.sideOffset}
              min={-4}
              max={4}
              step={0.1}
              suffix="m"
              onChange={(v) => onUpdate({ ...component, sideOffset: v })}
            />
            <RangeParam
              label="Hauteur visée"
              value={component.lookAtHeight}
              min={-1}
              max={5}
              step={0.1}
              suffix="m"
              onChange={(v) => onUpdate({ ...component, lookAtHeight: v })}
            />
            <RangeParam
              label="Inclinaison (Pitch)"
              value={component.pitchAngle}
              min={-15}
              max={55}
              step={1}
              suffix="°"
              onChange={(v) => onUpdate({ ...component, pitchAngle: v })}
            />
            <RangeParam
              label="Lissage Position"
              value={component.positionDamping}
              min={1}
              max={25}
              step={0.5}
              onChange={(v) => onUpdate({ ...component, positionDamping: v })}
            />
            <RangeParam
              label="Lissage Rotation"
              value={component.rotationDamping}
              min={1}
              max={25}
              step={0.5}
              onChange={(v) => onUpdate({ ...component, rotationDamping: v })}
            />
            <RangeParam
              label="FOV dynamique"
              value={component.dynamicFovBoost}
              min={0}
              max={25}
              step={0.5}
              suffix="°"
              onChange={(v) => onUpdate({ ...component, dynamicFovBoost: v })}
            />
          </div>

          <div className="border-t border-[#2f333b] pt-2 flex flex-col gap-1.5 text-[10.5px]">
            <label className="flex items-center justify-between gap-2 cursor-pointer">
              <span className="text-zinc-300">Suivre orientation cible</span>
              <input
                type="checkbox"
                checked={component.followTargetRotation}
                onChange={(e) =>
                  onUpdate({ ...component, followTargetRotation: e.target.checked })
                }
                className="accent-cyan-500 cursor-pointer"
              />
            </label>
            <label className="flex items-center justify-between gap-2 cursor-pointer">
              <span className="text-zinc-300">Orbite souris en jeu</span>
              <input
                type="checkbox"
                checked={component.allowMouseOrbit}
                onChange={(e) =>
                  onUpdate({ ...component, allowMouseOrbit: e.target.checked })
                }
                className="accent-cyan-500 cursor-pointer"
              />
            </label>
            <label className="flex items-center justify-between gap-2 cursor-pointer">
              <span className="text-zinc-300">Recentrage auto</span>
              <input
                type="checkbox"
                checked={component.autoRecenter}
                onChange={(e) =>
                  onUpdate({ ...component, autoRecenter: e.target.checked })
                }
                className="accent-cyan-500 cursor-pointer"
              />
            </label>
            <label className="flex items-center justify-between gap-2 cursor-pointer">
              <span className="text-zinc-300">Anti-collision décor</span>
              <input
                type="checkbox"
                checked={component.collisionAvoidance}
                onChange={(e) =>
                  onUpdate({ ...component, collisionAvoidance: e.target.checked })
                }
                className="accent-cyan-500 cursor-pointer"
              />
            </label>
          </div>
        </div>
      )}
    </div>
  );
}
