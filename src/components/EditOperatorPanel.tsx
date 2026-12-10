import { useState } from 'react';
import { ChevronDown, ChevronRight, SlidersHorizontal, X } from 'lucide-react';
import type { EditOperatorPanelData, EditOperatorParams } from '../types/editMode';

interface EditOperatorPanelProps {
  operator: EditOperatorPanelData | null;
  onChangeParams: (nextParams: EditOperatorParams) => void;
  onDismiss: () => void;
}

function OpSlider({
  label,
  value,
  min,
  max,
  step = 0.01,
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
    <div className="flex flex-col gap-0.5">
      <div className="flex items-center justify-between text-[10.5px]">
        <span className="text-zinc-400">{label}</span>
        <input
          type="number"
          step={step}
          value={Number(value.toFixed(4))}
          onChange={(e) => {
            const v = parseFloat(e.target.value);
            if (Number.isFinite(v)) onChange(v);
          }}
          className="w-16 text-right bg-[#111318] border border-[#32363f] rounded px-1 py-0.5 text-[10.5px] font-mono-num text-zinc-100 outline-none focus:border-sky-500"
        />
      </div>
      <div className="flex items-center gap-1.5">
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={Math.min(max, Math.max(min, value))}
          onChange={(e) => onChange(parseFloat(e.target.value))}
          className="flex-1 accent-amber-500 h-1.5 cursor-pointer"
        />
        {suffix && <span className="text-[9.5px] text-zinc-500 w-4 text-right">{suffix}</span>}
      </div>
    </div>
  );
}

function OpIntStepper({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (val: number) => void;
}) {
  return (
    <div className="flex items-center justify-between text-[10.5px] gap-2">
      <span className="text-zinc-400">{label}</span>
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => onChange(Math.max(min, value - 1))}
          className="w-5 h-5 rounded bg-[#232730] hover:bg-[#313643] border border-[#383d4a] text-zinc-200 cursor-pointer flex items-center justify-center"
        >
          -
        </button>
        <span className="w-7 text-center font-mono-num text-zinc-100">{value}</span>
        <button
          type="button"
          onClick={() => onChange(Math.min(max, value + 1))}
          className="w-5 h-5 rounded bg-[#232730] hover:bg-[#313643] border border-[#383d4a] text-zinc-200 cursor-pointer flex items-center justify-center"
        >
          +
        </button>
      </div>
    </div>
  );
}

function OpVec3Row({
  label,
  x,
  y,
  z,
  step = 0.05,
  onChange,
}: {
  label: string;
  x: number;
  y: number;
  z: number;
  step?: number;
  onChange: (axis: 'x' | 'y' | 'z', val: number) => void;
}) {
  const items: Array<{ axis: 'x' | 'y' | 'z'; val: number; color: string }> = [
    { axis: 'x', val: x, color: 'text-red-400' },
    { axis: 'y', val: y, color: 'text-emerald-400' },
    { axis: 'z', val: z, color: 'text-blue-400' },
  ];
  return (
    <div className="flex flex-col gap-1">
      <span className="text-[10px] text-zinc-400">{label}</span>
      <div className="grid grid-cols-3 gap-1">
        {items.map((it) => (
          <div
            key={it.axis}
            className="flex items-center bg-[#111318] border border-[#32363f] rounded overflow-hidden"
          >
            <span className={`px-1 py-0.5 text-[9.5px] font-bold bg-[#1b1e25] ${it.color}`}>
              {it.axis.toUpperCase()}
            </span>
            <input
              type="number"
              step={step}
              value={Number(it.val.toFixed(3))}
              onChange={(e) => {
                const v = parseFloat(e.target.value);
                if (Number.isFinite(v)) onChange(it.axis, v);
              }}
              className="w-full bg-transparent px-1 py-0.5 text-[10px] font-mono-num text-zinc-100 outline-none"
            />
          </div>
        ))}
      </div>
    </div>
  );
}

function OpCheckbox({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-2 text-[10.5px] text-zinc-300 cursor-pointer select-none">
      <span>{label}</span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="accent-amber-500 cursor-pointer"
      />
    </label>
  );
}

export function EditOperatorPanel({
  operator,
  onChangeParams,
  onDismiss,
}: EditOperatorPanelProps) {
  const [collapsed, setCollapsed] = useState(false);

  if (!operator) return null;

  const p = operator.params;
  const patch = (next: Partial<EditOperatorParams>) => {
    onChangeParams({ ...p, ...next });
  };

  return (
    <div className="absolute bottom-3 left-[194px] z-20 w-64 bg-[#181a1f]/95 border border-[#3b404d] rounded shadow-2xl overflow-hidden text-[11px]">
      {/* Blender-style Operator Header */}
      <div className="flex items-center justify-between px-2 py-1.5 bg-[#22252d] border-b border-[#32363f]">
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          className="flex items-center gap-1.5 text-left text-zinc-100 font-semibold cursor-pointer min-w-0 flex-1"
          title="Réduire / Déplier le panneau Opérateur"
        >
          {collapsed ? (
            <ChevronRight className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          )}
          <SlidersHorizontal className="w-3 h-3 text-amber-300 shrink-0" />
          <span className="truncate">{operator.label}</span>
        </button>
        <button
          type="button"
          onClick={onDismiss}
          title="Fermer le panneau Opérateur"
          className="p-0.5 rounded text-zinc-400 hover:text-white hover:bg-[#323642] cursor-pointer shrink-0"
        >
          <X className="w-3 h-3" />
        </button>
      </div>

      {!collapsed && (
        <div className="p-2.5 flex flex-col gap-2 max-h-[340px] overflow-y-auto">
          {operator.kind === 'grab' && (
            <OpVec3Row
              label="Déplacement (Local)"
              x={p.dx ?? 0}
              y={p.dy ?? 0}
              z={p.dz ?? 0}
              step={0.05}
              onChange={(axis, val) =>
                patch(axis === 'x' ? { dx: val } : axis === 'y' ? { dy: val } : { dz: val })
              }
            />
          )}

          {operator.kind === 'rotate' && (
            <>
              <OpSlider
                label="Angle"
                value={p.angleDeg ?? 0}
                min={-360}
                max={360}
                step={1}
                suffix="°"
                onChange={(v) => patch({ angleDeg: v })}
              />
              <div className="flex items-center justify-between gap-2 text-[10.5px]">
                <span className="text-zinc-400">Axe</span>
                <select
                  value={p.rotateAxis ?? 'view'}
                  onChange={(e) =>
                    patch({ rotateAxis: e.target.value as 'x' | 'y' | 'z' | 'view' })
                  }
                  className="bg-[#111318] border border-[#32363f] rounded px-1.5 py-0.5 text-zinc-100 outline-none"
                >
                  <option value="view">Vue Caméra</option>
                  <option value="x">Axe X</option>
                  <option value="y">Axe Y</option>
                  <option value="z">Axe Z</option>
                </select>
              </div>
            </>
          )}

          {operator.kind === 'scale' && (
            <OpVec3Row
              label="Facteur d’échelle"
              x={p.sx ?? 1}
              y={p.sy ?? 1}
              z={p.sz ?? 1}
              step={0.05}
              onChange={(axis, val) =>
                patch(axis === 'x' ? { sx: val } : axis === 'y' ? { sy: val } : { sz: val })
              }
            />
          )}

          {(operator.kind === 'extrude' || operator.kind === 'extrude_individual') && (
            <OpSlider
              label="Décalage (Distance)"
              value={p.distance ?? 0}
              min={-3}
              max={3}
              step={0.02}
              suffix="m"
              onChange={(v) => patch({ distance: v })}
            />
          )}

          {operator.kind === 'inset' && (
            <>
              <OpSlider
                label="Épaisseur (Thickness)"
                value={p.thickness ?? 0.2}
                min={0.01}
                max={0.92}
                step={0.01}
                onChange={(v) => patch({ thickness: v })}
              />
              <OpSlider
                label="Profondeur (Depth)"
                value={p.depth ?? 0}
                min={-1.5}
                max={1.5}
                step={0.02}
                suffix="m"
                onChange={(v) => patch({ depth: v })}
              />
            </>
          )}

          {operator.kind === 'bevel' && (
            <>
              <OpSlider
                label="Largeur (Width)"
                value={p.width ?? 0.06}
                min={0.005}
                max={1.5}
                step={0.005}
                suffix="m"
                onChange={(v) => patch({ width: v })}
              />
              <OpIntStepper
                label="Segments"
                value={p.segments ?? 1}
                min={1}
                max={6}
                onChange={(v) => patch({ segments: v })}
              />
            </>
          )}

          {operator.kind === 'loop_cut' && (
            <>
              <OpIntStepper
                label="Nombre de coupes"
                value={p.cuts ?? 1}
                min={1}
                max={12}
                onChange={(v) => patch({ cuts: v })}
              />
              {(p.cuts ?? 1) === 1 && (
                <OpSlider
                  label="Glissement (Factor)"
                  value={p.slide ?? 0.5}
                  min={0.02}
                  max={0.98}
                  step={0.01}
                  onChange={(v) => patch({ slide: v })}
                />
              )}
            </>
          )}

          {operator.kind === 'subdivide' && (
            <>
              <OpIntStepper
                label="Coupes (Cuts)"
                value={p.cuts ?? 1}
                min={1}
                max={4}
                onChange={(v) => patch({ cuts: v })}
              />
              <OpSlider
                label="Lissage (Smoothness)"
                value={p.smooth ?? 0}
                min={0}
                max={1}
                step={0.05}
                onChange={(v) => patch({ smooth: v })}
              />
            </>
          )}

          {operator.kind === 'smooth_verts' && (
            <>
              <OpSlider
                label="Facteur (Smoothing)"
                value={p.factor ?? 0.5}
                min={0}
                max={1}
                step={0.05}
                onChange={(v) => patch({ factor: v })}
              />
              <OpIntStepper
                label="Répétitions"
                value={p.repeat ?? 1}
                min={1}
                max={10}
                onChange={(v) => patch({ repeat: v })}
              />
            </>
          )}

          {operator.kind === 'poke' && (
            <OpSlider
              label="Décalage Centre (Offset)"
              value={p.pokeOffset ?? 0}
              min={-1}
              max={1}
              step={0.02}
              suffix="m"
              onChange={(v) => patch({ pokeOffset: v })}
            />
          )}

          {operator.kind === 'merge_distance' && (
            <OpSlider
              label="Distance de fusion"
              value={p.threshold ?? 0.01}
              min={0.0005}
              max={0.5}
              step={0.002}
              suffix="m"
              onChange={(v) => patch({ threshold: v })}
            />
          )}

          {operator.kind === 'uv_unwrap' && (
            <>
              <div className="flex items-center justify-between gap-2 text-[10.5px]">
                <span className="text-zinc-400">Méthode</span>
                <select
                  value={p.uvMethod ?? 'angle_based'}
                  onChange={(e) =>
                    patch({ uvMethod: e.target.value as 'angle_based' | 'conformal' })
                  }
                  className="bg-[#111318] border border-[#32363f] rounded px-1.5 py-0.5 text-zinc-100 outline-none"
                >
                  <option value="angle_based">Angle Based</option>
                  <option value="conformal">Conformal</option>
                </select>
              </div>
              <OpSlider
                label="Marge îlots (Margin)"
                value={p.islandMargin ?? 0.02}
                min={0}
                max={0.2}
                step={0.005}
                onChange={(v) => patch({ islandMargin: v })}
              />
              <OpCheckbox
                label="Faces sélectionnées uniquement"
                checked={p.selectedOnly ?? false}
                onChange={(v) => patch({ selectedOnly: v })}
              />
            </>
          )}

          {operator.kind === 'uv_smart_project' && (
            <>
              <OpSlider
                label="Angle Limite"
                value={p.angleLimit ?? 66}
                min={1}
                max={89}
                step={1}
                suffix="°"
                onChange={(v) => patch({ angleLimit: v })}
              />
              <OpSlider
                label="Marge îlots (Margin)"
                value={p.islandMargin ?? 0.02}
                min={0}
                max={0.2}
                step={0.005}
                onChange={(v) => patch({ islandMargin: v })}
              />
              <OpSlider
                label="Poids Surface (Area Weight)"
                value={p.areaWeight ?? 0}
                min={0}
                max={1}
                step={0.05}
                onChange={(v) => patch({ areaWeight: v })}
              />
              <OpCheckbox
                label="Adapter aux bornes [0..1]"
                checked={p.scaleToBounds ?? true}
                onChange={(v) => patch({ scaleToBounds: v })}
              />
              <OpCheckbox
                label="Faces sélectionnées uniquement"
                checked={p.selectedOnly ?? false}
                onChange={(v) => patch({ selectedOnly: v })}
              />
            </>
          )}

          {operator.kind === 'uv_cube_project' && (
            <>
              <OpSlider
                label="Taille Cube"
                value={p.cubeSize ?? 1}
                min={0.1}
                max={8}
                step={0.1}
                onChange={(v) => patch({ cubeSize: v })}
              />
              <OpCheckbox
                label="Adapter aux bornes [0..1]"
                checked={p.scaleToBounds ?? true}
                onChange={(v) => patch({ scaleToBounds: v })}
              />
              <OpCheckbox
                label="Faces sélectionnées uniquement"
                checked={p.selectedOnly ?? false}
                onChange={(v) => patch({ selectedOnly: v })}
              />
            </>
          )}

          {(operator.kind === 'uv_cylinder_project' ||
            operator.kind === 'uv_sphere_project') && (
            <>
              <div className="flex items-center justify-between gap-2 text-[10.5px]">
                <span className="text-zinc-400">Axe</span>
                <select
                  value={p.uvAxis ?? 'y'}
                  onChange={(e) => patch({ uvAxis: e.target.value as 'x' | 'y' | 'z' })}
                  className="bg-[#111318] border border-[#32363f] rounded px-1.5 py-0.5 text-zinc-100 outline-none"
                >
                  <option value="y">Axe Y (Haut)</option>
                  <option value="z">Axe Z</option>
                  <option value="x">Axe X</option>
                </select>
              </div>
              <OpCheckbox
                label="Faces sélectionnées uniquement"
                checked={p.selectedOnly ?? false}
                onChange={(v) => patch({ selectedOnly: v })}
              />
            </>
          )}

          {operator.kind === 'uv_project_view' && (
            <>
              <OpCheckbox
                label="Étendre aux bornes [0..1]"
                checked={p.scaleToBounds ?? false}
                onChange={(v) => patch({ scaleToBounds: v })}
              />
              <OpCheckbox
                label="Faces sélectionnées uniquement"
                checked={p.selectedOnly ?? false}
                onChange={(v) => patch({ selectedOnly: v })}
              />
            </>
          )}

          {operator.kind === 'uv_reset' && (
            <OpCheckbox
              label="Faces sélectionnées uniquement"
              checked={p.selectedOnly ?? false}
              onChange={(v) => patch({ selectedOnly: v })}
            />
          )}

          {/* Compact Live UV Map Layout Preview for UV operations */}
          {operator.uvPreview && operator.uvPreview.length > 0 && (
            <div className="border-t border-[#2b2f38] pt-2 flex flex-col gap-1">
              <div className="flex items-center justify-between text-[10px] text-zinc-400">
                <span className="font-semibold text-sky-300">Aperçu UV Map [0..1]</span>
                {operator.uvStats && (
                  <span className="font-mono-num">
                    {operator.uvStats.islandCount} îlot(s) · {operator.uvStats.faceCount} f.
                  </span>
                )}
              </div>
              <div className="w-full flex justify-center bg-[#101216] border border-[#2d313a] rounded p-1.5">
                <svg
                  viewBox="0 0 1 1"
                  className="w-32 h-32 bg-[#161920] border border-[#303542]"
                >
                  {/* UV 4x4 Reference Grid */}
                  <line x1="0.25" y1="0" x2="0.25" y2="1" stroke="#262a34" strokeWidth="0.005" />
                  <line x1="0.5" y1="0" x2="0.5" y2="1" stroke="#2d3340" strokeWidth="0.006" />
                  <line x1="0.75" y1="0" x2="0.75" y2="1" stroke="#262a34" strokeWidth="0.005" />
                  <line x1="0" y1="0.25" x2="1" y2="0.25" stroke="#262a34" strokeWidth="0.005" />
                  <line x1="0" y1="0.5" x2="1" y2="0.5" stroke="#2d3340" strokeWidth="0.006" />
                  <line x1="0" y1="0.75" x2="1" y2="0.75" stroke="#262a34" strokeWidth="0.005" />
                  {operator.uvPreview.map((poly) => {
                    const ptsStr = poly.pts
                      .map((pt) => `${pt.u.toFixed(4)},${(1 - pt.v).toFixed(4)}`)
                      .join(' ');
                    return (
                      <polygon
                        key={poly.id}
                        points={ptsStr}
                        fill={
                          poly.selected
                            ? 'rgba(251, 146, 60, 0.30)'
                            : 'rgba(56, 189, 248, 0.16)'
                        }
                        stroke={poly.selected ? '#fb923c' : '#38bdf8'}
                        strokeWidth="0.01"
                      />
                    );
                  })}
                </svg>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
