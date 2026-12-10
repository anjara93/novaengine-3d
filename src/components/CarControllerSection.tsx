import { useState } from 'react';
import {
  Car,
  ChevronDown,
  ChevronRight,
  CircleDot,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CarControllerComponent,
  CarDriveType,
  CarForwardAxis,
  GameObjectData,
  WheelColliderSettings,
} from '../types/engine';
import {
  autoDetectCarWheels,
  estimateWheelRadiusFromObject,
  HIERARCHY_DRAG_MIME,
  type HierarchyDragPayload,
} from '../engine/carControllerPhysics';

interface CarControllerSectionProps {
  carObject: GameObjectData;
  component: CarControllerComponent;
  allObjects: GameObjectData[];
  onUpdate: (updated: CarControllerComponent) => void;
  onRemove: (componentId: string) => void;
  onWheelChanged?: () => void;
}

type WheelSlotKey =
  | 'frontLeftWheelId'
  | 'frontRightWheelId'
  | 'rearLeftWheelId'
  | 'rearRightWheelId';

const WHEEL_SLOTS: Array<{ key: WheelSlotKey; label: string; short: string }> = [
  { key: 'frontLeftWheelId', label: 'Avant Gauche (FL)', short: 'FL' },
  { key: 'frontRightWheelId', label: 'Avant Droit (FR)', short: 'FR' },
  { key: 'rearLeftWheelId', label: 'Arrière Gauche (RL)', short: 'RL' },
  { key: 'rearRightWheelId', label: 'Arrière Droit (RR)', short: 'RR' },
];

function WheelDropField({
  label,
  short,
  valueId,
  allObjects,
  carId,
  onAssign,
}: {
  label: string;
  short: string;
  valueId: number | null;
  allObjects: GameObjectData[];
  carId: number;
  onAssign: (goId: number | null) => void;
}) {
  const [isDragOver, setIsDragOver] = useState(false);
  const assignedGo = valueId ? allObjects.find((g) => g.id === valueId) || null : null;
  const selectableObjects = allObjects.filter(
    (g) => g.id !== carId && g.type !== 'terrain' && g.type !== 'light' && g.type !== 'camera'
  );

  const parseHierarchyDrop = (e: React.DragEvent): HierarchyDragPayload | null => {
    const raw = e.dataTransfer.getData(HIERARCHY_DRAG_MIME);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as HierarchyDragPayload;
      if (typeof parsed.goId === 'number' && parsed.goId !== carId) {
        return parsed;
      }
    } catch {
      return null;
    }
    return null;
  };

  return (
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
        const payload = parseHierarchyDrop(e);
        if (payload) {
          e.preventDefault();
          e.stopPropagation();
          onAssign(payload.goId);
        }
      }}
      className={`rounded border px-2 py-1.5 transition-colors ${
        isDragOver
          ? 'border-amber-400 bg-amber-500/15'
          : 'border-[#353942] bg-[#141518]'
      }`}
    >
      <div className="flex items-center justify-between gap-1.5 mb-1">
        <span className="text-[10.5px] font-medium text-zinc-300 flex items-center gap-1.5">
          <span className="px-1 py-0.2 rounded bg-[#252830] text-[9.5px] font-mono-num text-amber-300">
            {short}
          </span>
          {label}
        </span>
        {assignedGo && (
          <button
            type="button"
            onClick={() => onAssign(null)}
            title={`Retirer ${assignedGo.name}`}
            aria-label={`Retirer ${label}`}
            className="text-zinc-500 hover:text-red-300 p-0.5 rounded cursor-pointer"
          >
            <X className="w-3 h-3" />
          </button>
        )}
      </div>

      <div className="flex items-center gap-1.5">
        <CircleDot
          className={`w-3.5 h-3.5 shrink-0 ${
            assignedGo ? 'text-emerald-400' : 'text-zinc-500'
          }`}
        />
        <select
          aria-label={label}
          value={valueId ?? ''}
          onChange={(e) => {
            const v = e.target.value ? Number(e.target.value) : null;
            onAssign(v);
          }}
          className="w-full bg-[#1c1f24] border border-[#2f343e] rounded px-1.5 py-0.5 text-[10.5px] text-zinc-100 outline-none focus:border-amber-400 cursor-pointer"
        >
          <option value="">Glisser un pneu ici ou choisir...</option>
          {selectableObjects.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

function NumberParam({
  label,
  value,
  min,
  max,
  step = 1,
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
          className="flex-1 accent-amber-500 min-w-0"
        />
        <div className="flex items-center bg-[#141518] border border-[#353942] rounded px-1 py-0.5 w-16 shrink-0 focus-within:border-amber-400">
          <input
            type="number"
            aria-label={label}
            min={min}
            max={max}
            step={step}
            value={Number(value.toFixed(3))}
            onChange={(e) => {
              const parsed = parseFloat(e.target.value);
              if (Number.isFinite(parsed)) {
                onChange(Math.max(min, parsed));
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

export function CarControllerSection({
  carObject,
  component,
  allObjects,
  onUpdate,
  onRemove,
  onWheelChanged,
}: CarControllerSectionProps) {
  const [collapsed, setCollapsed] = useState(false);

  const assignedCount = [
    component.frontLeftWheelId,
    component.frontRightWheelId,
    component.rearLeftWheelId,
    component.rearRightWheelId,
  ].filter(Boolean).length;

  const updateWheel = (key: WheelSlotKey, goId: number | null) => {
    const next: CarControllerComponent = { ...component, [key]: goId };
    if (goId) {
      const wheelGo = allObjects.find((g) => g.id === goId);
      if (wheelGo && assignedCount === 0) {
        const autoRadius = estimateWheelRadiusFromObject(wheelGo.object3D);
        if (autoRadius) {
          next.wheelSettings = { ...next.wheelSettings, radius: autoRadius };
        }
      }
    }
    onUpdate(next);
    onWheelChanged?.();
  };

  const updateWheelSettings = (patch: Partial<WheelColliderSettings>) => {
    onUpdate({
      ...component,
      wheelSettings: {
        ...component.wheelSettings,
        ...patch,
      },
    });
    onWheelChanged?.();
  };

  const handleAutoDetect = () => {
    const detected = autoDetectCarWheels(carObject, allObjects);
    const next: CarControllerComponent = {
      ...component,
      ...detected,
    };
    const firstId =
      next.frontLeftWheelId ??
      next.frontRightWheelId ??
      next.rearLeftWheelId ??
      next.rearRightWheelId;
    if (firstId) {
      const wGo = allObjects.find((g) => g.id === firstId);
      const r = wGo ? estimateWheelRadiusFromObject(wGo.object3D) : null;
      if (r) {
        next.wheelSettings = { ...next.wheelSettings, radius: r };
      }
    }
    onUpdate(next);
    onWheelChanged?.();
  };

  const handleAutoFitRadius = () => {
    const ids = [
      component.frontLeftWheelId,
      component.frontRightWheelId,
      component.rearLeftWheelId,
      component.rearRightWheelId,
    ].filter((x): x is number => typeof x === 'number');
    for (const wid of ids) {
      const wGo = allObjects.find((g) => g.id === wid);
      if (wGo) {
        const r = estimateWheelRadiusFromObject(wGo.object3D);
        if (r) {
          updateWheelSettings({ radius: r });
          return;
        }
      }
    }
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
            title="Activer / Désactiver Car Controller"
            className="accent-amber-500 cursor-pointer shrink-0"
          />

          <Car className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span className="text-[11px] font-semibold text-zinc-100 truncate">
            Car Controller
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <span className="text-[10px] text-amber-300/80 font-mono-num mr-1">
            {assignedCount}/4
          </span>
          <button
            type="button"
            onClick={() => onRemove(component.id)}
            title="Supprimer Car Controller"
            className="p-1 rounded text-zinc-400 hover:text-red-400 hover:bg-red-500/10 cursor-pointer"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        </div>
      </div>

      {!collapsed && (
        <div className="p-2.5 flex flex-col gap-2.5 text-[11px]">
          {/* 4 Wheel Drop Slots */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <span className="text-[10.5px] font-semibold text-zinc-300 uppercase tracking-wide">
                Roues (Glisser depuis Hiérarchie)
              </span>
              <button
                type="button"
                onClick={handleAutoDetect}
                title="Détecter automatiquement les 4 roues enfants"
                className="px-1.5 py-0.5 rounded bg-[#272b34] hover:bg-[#323845] border border-[#3d4452] text-[10px] text-amber-300 flex items-center gap-1 cursor-pointer"
              >
                <Sparkles className="w-3 h-3" />
                Auto
              </button>
            </div>
            <div className="flex flex-col gap-1.5">
              {WHEEL_SLOTS.map((slot) => (
                <WheelDropField
                  key={slot.key}
                  label={slot.label}
                  short={slot.short}
                  valueId={component[slot.key]}
                  allObjects={allObjects}
                  carId={carObject.id}
                  onAssign={(goId) => updateWheel(slot.key, goId)}
                />
              ))}
            </div>
          </div>

          {/* Motor & Steering */}
          <div className="border-t border-[#2f333b] pt-2 flex flex-col gap-1.5">
            <span className="text-[10.5px] font-semibold text-zinc-300 uppercase tracking-wide">
              Moteur & Conduite (WASD / Flèches)
            </span>

            <div className="grid grid-cols-2 gap-1.5 text-[10.5px]">
              <label className="flex flex-col gap-0.5 text-zinc-400">
                <span>Transmission</span>
                <select
                  aria-label="Transmission"
                  value={component.driveType}
                  onChange={(e) =>
                    onUpdate({ ...component, driveType: e.target.value as CarDriveType })
                  }
                  className="bg-[#141518] border border-[#353942] rounded px-1.5 py-1 text-zinc-100 outline-none"
                >
                  <option value="awd">4x4 (AWD)</option>
                  <option value="rwd">Propulsion (RWD)</option>
                  <option value="fwd">Traction (FWD)</option>
                </select>
              </label>

              <label className="flex flex-col gap-0.5 text-zinc-400">
                <span>Axe avant</span>
                <select
                  aria-label="Axe avant"
                  value={component.forwardAxis}
                  onChange={(e) =>
                    onUpdate({ ...component, forwardAxis: e.target.value as CarForwardAxis })
                  }
                  className="bg-[#141518] border border-[#353942] rounded px-1.5 py-1 text-zinc-100 outline-none"
                >
                  <option value="+z">+Z (Avant)</option>
                  <option value="-z">-Z (Blender / OBJ)</option>
                  <option value="+x">+X (Droite)</option>
                  <option value="-x">-X (Gauche)</option>
                </select>
              </label>
            </div>

            <NumberParam
              label="Motor Torque"
              value={component.motorTorque}
              min={200}
              max={6000}
              step={50}
              suffix="N"
              onChange={(v) => onUpdate({ ...component, motorTorque: v })}
            />
            <NumberParam
              label="Brake Torque"
              value={component.brakeTorque}
              min={400}
              max={8000}
              step={100}
              suffix="N"
              onChange={(v) => onUpdate({ ...component, brakeTorque: v })}
            />
            <NumberParam
              label="Max Speed"
              value={component.maxSpeedKmh}
              min={15}
              max={300}
              step={5}
              suffix="km/h"
              onChange={(v) => onUpdate({ ...component, maxSpeedKmh: v })}
            />
            <NumberParam
              label="Max Steer Angle"
              value={component.maxSteerAngle}
              min={10}
              max={55}
              step={1}
              suffix="°"
              onChange={(v) => onUpdate({ ...component, maxSteerAngle: v })}
            />
            <NumberParam
              label="Vehicle Mass"
              value={component.mass}
              min={400}
              max={4000}
              step={50}
              suffix="kg"
              onChange={(v) => onUpdate({ ...component, mass: v })}
            />
          </div>

          {/* Integrated Wheel Collider Settings (Unity Essentials) */}
          <div className="border-t border-[#2f333b] pt-2 flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10.5px] font-semibold text-emerald-300 uppercase tracking-wide">
                Wheel Collider (Intégré)
              </span>
              {assignedCount > 0 && (
                <button
                  type="button"
                  onClick={handleAutoFitRadius}
                  title="Calculer le rayon depuis le maillage des pneus"
                  className="px-1.5 py-0.5 rounded bg-[#222826] hover:bg-[#2a332f] border border-emerald-500/40 text-[9.5px] text-emerald-300 cursor-pointer"
                >
                  Auto-Rayon
                </button>
              )}
            </div>

            <NumberParam
              label="Radius"
              value={component.wheelSettings.radius}
              min={0.12}
              max={1.5}
              step={0.01}
              suffix="m"
              onChange={(v) => updateWheelSettings({ radius: v })}
            />
            <NumberParam
              label="Suspension Distance"
              value={component.wheelSettings.suspensionDistance}
              min={0.05}
              max={0.9}
              step={0.01}
              suffix="m"
              onChange={(v) => updateWheelSettings({ suspensionDistance: v })}
            />
            <NumberParam
              label="Suspension Spring"
              value={component.wheelSettings.springStrength}
              min={5000}
              max={100000}
              step={1000}
              onChange={(v) => updateWheelSettings({ springStrength: v })}
            />
            <NumberParam
              label="Suspension Damper"
              value={component.wheelSettings.damperStrength}
              min={500}
              max={15000}
              step={250}
              onChange={(v) => updateWheelSettings({ damperStrength: v })}
            />
            <NumberParam
              label="Target Position"
              value={component.wheelSettings.targetPosition}
              min={0.05}
              max={0.95}
              step={0.05}
              onChange={(v) => updateWheelSettings({ targetPosition: v })}
            />
            <NumberParam
              label="Forward Friction"
              value={component.wheelSettings.forwardFriction}
              min={0.2}
              max={2.5}
              step={0.05}
              onChange={(v) => updateWheelSettings({ forwardFriction: v })}
            />
            <NumberParam
              label="Sideways Friction"
              value={component.wheelSettings.sidewaysFriction}
              min={0.2}
              max={2.5}
              step={0.05}
              onChange={(v) => updateWheelSettings({ sidewaysFriction: v })}
            />
            <NumberParam
              label="Wheel Mass"
              value={component.wheelSettings.wheelMass}
              min={5}
              max={100}
              step={1}
              suffix="kg"
              onChange={(v) => updateWheelSettings({ wheelMass: v })}
            />
          </div>
        </div>
      )}
    </div>
  );
}
