import { useImperativeHandle, useRef } from 'react';
import * as THREE from 'three';

export type AxisViewId = '+x' | '-x' | '+y' | '-y' | '+z' | '-z';

export interface SceneViewGizmoHandle {
  updateFromCamera: (cameraQuaternion: THREE.Quaternion) => void;
}

interface SceneViewGizmoProps {
  gizmoRef: React.MutableRefObject<SceneViewGizmoHandle | null>;
  activeAxisView: AxisViewId | null;
  isPreciseOrtho: boolean;
  onTogglePreciseOrtho: () => void;
  onSelectAxis: (axis: AxisViewId) => void;
  onToggleAxisPair: (posAxis: '+x' | '+y' | '+z', negAxis: '-x' | '-y' | '-z') => void;
  onReset3D: () => void;
  onOrbitDrag?: (deltaX: number, deltaY: number) => void;
  onOrbitStart?: () => void;
  onOrbitEnd?: () => void;
}

interface AxisSpec {
  id: AxisViewId;
  label: string;
  positive: boolean;
  vec: THREE.Vector3;
  color: string;
  textColor: string;
  title: string;
}

const CX = 44;
const CY = 44;
const RADIUS = 28;

const AXES: AxisSpec[] = [
  {
    id: '+x',
    label: 'X',
    positive: true,
    vec: new THREE.Vector3(1, 0, 0),
    color: '#ef4444',
    textColor: '#ffffff',
    title: 'Vue +X (Droite)',
  },
  {
    id: '-x',
    label: '-X',
    positive: false,
    vec: new THREE.Vector3(-1, 0, 0),
    color: '#991b1b',
    textColor: '#fca5a5',
    title: 'Vue -X (Gauche)',
  },
  {
    id: '+y',
    label: 'Y',
    positive: true,
    vec: new THREE.Vector3(0, 1, 0),
    color: '#22c55e',
    textColor: '#ffffff',
    title: 'Vue +Y (Dessus)',
  },
  {
    id: '-y',
    label: '-Y',
    positive: false,
    vec: new THREE.Vector3(0, -1, 0),
    color: '#166534',
    textColor: '#86efac',
    title: 'Vue -Y (Dessous)',
  },
  {
    id: '+z',
    label: 'Z',
    positive: true,
    vec: new THREE.Vector3(0, 0, 1),
    color: '#3b82f6',
    textColor: '#ffffff',
    title: 'Vue +Z (Face)',
  },
  {
    id: '-z',
    label: '-Z',
    positive: false,
    vec: new THREE.Vector3(0, 0, -1),
    color: '#1e40af',
    textColor: '#93c5fd',
    title: 'Vue -Z (Arrière)',
  },
];

const _invQuat = new THREE.Quaternion();
const _projVec = new THREE.Vector3();

export function SceneViewGizmo({
  gizmoRef,
  activeAxisView,
  isPreciseOrtho,
  onTogglePreciseOrtho,
  onSelectAxis,
  onToggleAxisPair,
  onReset3D,
  onOrbitDrag,
  onOrbitStart,
  onOrbitEnd,
}: SceneViewGizmoProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const groupRefs = useRef<Record<string, SVGGElement | null>>({});
  const lineRefs = useRef<Record<string, SVGLineElement | null>>({});
  const circleRefs = useRef<Record<string, SVGCircleElement | null>>({});
  const textRefs = useRef<Record<string, SVGTextElement | null>>({});
  const centerGroupRef = useRef<SVGGElement | null>(null);
  const lastQuatRef = useRef(new THREE.Quaternion(NaN, NaN, NaN, NaN));
  const suppressClickRef = useRef(false);

  const handleCirclePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (e.button !== 0 || !onOrbitDrag) return;
    const startX = e.clientX;
    const startY = e.clientY;
    let lastX = startX;
    let lastY = startY;
    let dragging = false;

    const onWinMove = (ev: PointerEvent) => {
      const dist = Math.hypot(ev.clientX - startX, ev.clientY - startY);
      if (!dragging && dist >= 3) {
        dragging = true;
        suppressClickRef.current = true;
        onOrbitStart?.();
      }
      if (dragging) {
        const dx = ev.clientX - lastX;
        const dy = ev.clientY - lastY;
        lastX = ev.clientX;
        lastY = ev.clientY;
        if (dx !== 0 || dy !== 0) {
          onOrbitDrag(dx, dy);
        }
      }
    };

    const onWinUp = () => {
      window.removeEventListener('pointermove', onWinMove);
      window.removeEventListener('pointerup', onWinUp);
      window.removeEventListener('pointercancel', onWinUp);
      if (dragging) {
        onOrbitEnd?.();
        window.setTimeout(() => {
          suppressClickRef.current = false;
        }, 0);
      }
    };

    window.addEventListener('pointermove', onWinMove);
    window.addEventListener('pointerup', onWinUp);
    window.addEventListener('pointercancel', onWinUp);
  };

  useImperativeHandle(
    gizmoRef,
    () => ({
      updateFromCamera(cameraQuaternion: THREE.Quaternion) {
        const last = lastQuatRef.current;
        if (
          Math.abs(last.x - cameraQuaternion.x) < 1e-4 &&
          Math.abs(last.y - cameraQuaternion.y) < 1e-4 &&
          Math.abs(last.z - cameraQuaternion.z) < 1e-4 &&
          Math.abs(last.w - cameraQuaternion.w) < 1e-4
        ) {
          return;
        }
        last.copy(cameraQuaternion);

        _invQuat.copy(cameraQuaternion).invert();

        const sorted: Array<{ key: string; depth: number }> = [{ key: 'center', depth: 0 }];

        for (const axis of AXES) {
          _projVec.copy(axis.vec).applyQuaternion(_invQuat);
          const sx = CX + _projVec.x * RADIUS;
          const sy = CY - _projVec.y * RADIUS;
          const depth = _projVec.z;

          const lineEl = lineRefs.current[axis.id];
          if (lineEl) {
            lineEl.setAttribute('x2', sx.toFixed(2));
            lineEl.setAttribute('y2', sy.toFixed(2));
            lineEl.setAttribute('stroke-opacity', depth >= -0.15 ? '0.95' : '0.4');
          }

          const circleEl = circleRefs.current[axis.id];
          if (circleEl) {
            circleEl.setAttribute('cx', sx.toFixed(2));
            circleEl.setAttribute('cy', sy.toFixed(2));
            const baseR = axis.positive ? 9 : 6.8;
            const scaledR = baseR + depth * 1.1;
            circleEl.setAttribute('r', Math.max(5.2, scaledR).toFixed(2));
            circleEl.setAttribute('fill-opacity', depth >= -0.15 ? '1' : '0.58');
          }

          const textEl = textRefs.current[axis.id];
          if (textEl) {
            textEl.setAttribute('x', sx.toFixed(2));
            textEl.setAttribute('y', (sy + 0.5).toFixed(2));
            textEl.setAttribute('opacity', depth >= -0.25 ? '1' : '0.65');
          }

          sorted.push({ key: axis.id, depth });
        }

        const svgEl = svgRef.current;
        if (svgEl) {
          sorted.sort((a, b) => a.depth - b.depth);
          for (const item of sorted) {
            const node =
              item.key === 'center' ? centerGroupRef.current : groupRefs.current[item.key];
            if (node) svgEl.appendChild(node);
          }
        }
      },
    }),
    []
  );

  const viewBadgeLabel =
    activeAxisView === '+x'
      ? isPreciseOrtho
        ? '+X Précis'
        : '+X Droite'
      : activeAxisView === '-x'
      ? isPreciseOrtho
        ? '-X Précis'
        : '-X Gauche'
      : activeAxisView === '+y'
      ? isPreciseOrtho
        ? '+Y Précis'
        : '+Y Dessus'
      : activeAxisView === '-y'
      ? isPreciseOrtho
        ? '-Y Précis'
        : '-Y Dessous'
      : activeAxisView === '+z'
      ? isPreciseOrtho
        ? '+Z Précis'
        : '+Z Face'
      : activeAxisView === '-z'
      ? isPreciseOrtho
        ? '-Z Précis'
        : '-Z Arrière'
      : isPreciseOrtho
      ? 'Ortho 3D'
      : '3D Libre';

  return (
    <div
      className="absolute top-2.5 right-2.5 z-10 flex flex-col items-end gap-1 select-none"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div
        onPointerDown={handleCirclePointerDown}
        title="Cliquer-glisser pour orienter la vue · Cliquer un axe pour aligner"
        className={`relative w-[88px] h-[88px] rounded-full bg-[#181a1f]/85 border shadow-lg transition-colors cursor-grab active:cursor-grabbing ${
          isPreciseOrtho ? 'border-sky-500/80' : 'border-[#32363f]'
        }`}
      >
        <svg
          ref={svgRef}
          viewBox="0 0 88 88"
          className="w-full h-full overflow-visible"
          aria-label="Navigation 3D X Y Z"
        >
          <g
            ref={centerGroupRef}
            onClick={(e) => {
              e.stopPropagation();
              if (suppressClickRef.current) return;
              onReset3D();
            }}
            className="cursor-pointer"
          >
            <title>Réinitialiser la vue 3D</title>
            <circle
              cx={CX}
              cy={CY}
              r={5.5}
              fill="#525866"
              stroke="#9ca3af"
              strokeWidth={1}
            />
          </g>

          {AXES.map((axis) => {
            const isActive = activeAxisView === axis.id;
            return (
              <g
                key={axis.id}
                ref={(el) => {
                  groupRefs.current[axis.id] = el;
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  if (suppressClickRef.current) return;
                  onSelectAxis(axis.id);
                }}
                className="cursor-pointer group"
              >
                <title>{axis.title}</title>
                <line
                  ref={(el) => {
                    lineRefs.current[axis.id] = el;
                  }}
                  x1={CX}
                  y1={CY}
                  x2={CX}
                  y2={CY}
                  stroke={axis.color}
                  strokeWidth={axis.positive ? 2.2 : 1.4}
                  strokeLinecap="round"
                />
                <circle
                  ref={(el) => {
                    circleRefs.current[axis.id] = el;
                  }}
                  cx={CX}
                  cy={CY}
                  r={axis.positive ? 9 : 6.8}
                  fill={axis.color}
                  stroke={isActive ? '#ffffff' : '#181a1f'}
                  strokeWidth={isActive ? 1.8 : 1}
                  className="transition-[stroke] group-hover:stroke-white"
                />
                <text
                  ref={(el) => {
                    textRefs.current[axis.id] = el;
                  }}
                  x={CX}
                  y={CY}
                  fill={axis.textColor}
                  fontSize={axis.positive ? '9.5' : '7.2'}
                  fontWeight="700"
                  textAnchor="middle"
                  dominantBaseline="central"
                  className="pointer-events-none font-mono-num"
                >
                  {axis.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Quick X / Y / Z Axis Pills & Active View Reset */}
      <div
        className={`flex items-center gap-0.5 bg-[#181a1f]/90 border rounded p-0.5 ${
          isPreciseOrtho ? 'border-sky-500/70' : 'border-[#32363f]'
        }`}
      >
        <button
          type="button"
          onClick={() => onToggleAxisPair('+x', '-x')}
          title={isPreciseOrtho ? 'Vue +X / -X Très Précise (Ortho)' : 'Basculer vue +X / -X'}
          className={`px-1.5 py-0.5 rounded text-[10px] font-bold cursor-pointer transition-colors ${
            activeAxisView === '+x' || activeAxisView === '-x'
              ? 'bg-red-600 text-white'
              : 'text-red-400 hover:bg-red-500/20'
          }`}
        >
          X
        </button>
        <button
          type="button"
          onClick={() => onToggleAxisPair('+y', '-y')}
          title={isPreciseOrtho ? 'Vue +Y / -Y Très Précise (Ortho)' : 'Basculer vue +Y / -Y'}
          className={`px-1.5 py-0.5 rounded text-[10px] font-bold cursor-pointer transition-colors ${
            activeAxisView === '+y' || activeAxisView === '-y'
              ? 'bg-emerald-600 text-white'
              : 'text-emerald-400 hover:bg-emerald-500/20'
          }`}
        >
          Y
        </button>
        <button
          type="button"
          onClick={() => onToggleAxisPair('+z', '-z')}
          title={isPreciseOrtho ? 'Vue +Z / -Z Très Précise (Ortho)' : 'Basculer vue +Z / -Z'}
          className={`px-1.5 py-0.5 rounded text-[10px] font-bold cursor-pointer transition-colors ${
            activeAxisView === '+z' || activeAxisView === '-z'
              ? 'bg-blue-600 text-white'
              : 'text-blue-400 hover:bg-blue-500/20'
          }`}
        >
          Z
        </button>
        <button
          type="button"
          onClick={onReset3D}
          title="Réinitialiser l'angle 3D"
          className={`px-1.5 py-0.5 rounded text-[9.5px] font-medium cursor-pointer transition-colors ${
            activeAxisView === null
              ? 'bg-[#2a2e38] text-zinc-200'
              : 'text-zinc-400 hover:text-zinc-100 hover:bg-[#2a2e38]'
          }`}
        >
          {viewBadgeLabel}
        </button>
      </div>

      {/* Mode Très Précis (Orthographique) Toggle */}
      <button
        type="button"
        onClick={onTogglePreciseOrtho}
        title="Activer / Désactiver la vue très précise (Orthographique sans perspective)"
        className={`flex items-center gap-1.5 px-2 py-1 rounded border text-[10px] font-semibold cursor-pointer transition-colors ${
          isPreciseOrtho
            ? 'bg-sky-600 border-sky-400 text-white shadow-sm'
            : 'bg-[#181a1f]/90 border-[#32363f] text-zinc-300 hover:bg-[#242832] hover:text-white'
        }`}
      >
        <span
          className={`w-2 h-2 rounded-xs border ${
            isPreciseOrtho
              ? 'bg-white border-white'
              : 'bg-transparent border-zinc-400'
          }`}
        />
        <span>{isPreciseOrtho ? 'Vue Très Précise : OUI' : 'Vue Très Précise : NON'}</span>
      </button>
    </div>
  );
}
