import {
  BoxSelect,
  Copy,
  CornerUpRight,
  Eye,
  GitMerge,
  Grid2x2Plus,
  Layers,
  Link2,
  Maximize2,
  Move,
  PenTool,
  RotateCw,
  Scale,
  Scissors,
  Slice,
  Square,
  SquareDot,
  Trash2,
  Map as MapIcon,
} from 'lucide-react';
import type {
  EditDeleteMode,
  EditMeshStats,
  EditMergeMode,
  EditModalHudState,
  EditModalToolKind,
  EditPopupMenuKind,
  EditSelectionMode,
  UvUnwrapMethod,
} from '../types/editMode';

interface EditModeToolbarProps {
  objectName: string;
  selectionMode: EditSelectionMode;
  xray: boolean;
  stats: EditMeshStats;
  activeModalTool: EditModalToolKind;
  modalHud: EditModalHudState | null;
  popupMenu: EditPopupMenuKind;
  onChangeSelectionMode: (mode: EditSelectionMode) => void;
  onToggleXray: () => void;
  onExitEditMode: () => void;
  onSelectAll: () => void;
  onDeselectAll: () => void;
  onStartBoxSelect: () => void;
  onStartGrab: () => void;
  onStartRotate: () => void;
  onStartScale: () => void;
  onStartExtrude: (individual?: boolean) => void;
  onStartInset: () => void;
  onStartLoopCut: () => void;
  onStartKnife: () => void;
  onStartBevel: () => void;
  onSubdivide: () => void;
  onFill: () => void;
  onBridge: () => void;
  onDuplicate: () => void;
  onOpenPopup: (menu: EditPopupMenuKind) => void;
  onDeleteAction: (mode: EditDeleteMode) => void;
  onMergeAction: (mode: EditMergeMode) => void;
  onUvUnwrapAction: (method: UvUnwrapMethod) => void;
  onMarkSeam: (mark: boolean) => void;
  onConfirmKnife: () => void;
  onCancelModal: () => void;
  onAdjustModalCount: (delta: number) => void;
}

export function EditModeToolbar({
  objectName,
  selectionMode,
  xray,
  stats,
  activeModalTool,
  modalHud,
  popupMenu,
  onChangeSelectionMode,
  onToggleXray,
  onExitEditMode,
  onSelectAll,
  onDeselectAll,
  onStartBoxSelect,
  onStartGrab,
  onStartRotate,
  onStartScale,
  onStartExtrude,
  onStartInset,
  onStartLoopCut,
  onStartKnife,
  onStartBevel,
  onSubdivide,
  onFill,
  onBridge,
  onDuplicate,
  onOpenPopup,
  onDeleteAction,
  onMergeAction,
  onUvUnwrapAction,
  onMarkSeam,
  onConfirmKnife,
  onCancelModal,
  onAdjustModalCount,
}: EditModeToolbarProps) {
  const selectionSummary =
    selectionMode === 'vertex'
      ? `${stats.selectedVertices}/${stats.vertices} sommets`
      : selectionMode === 'edge'
      ? `${stats.selectedEdges}/${stats.edges} arêtes`
      : `${stats.selectedFaces}/${stats.faces} faces`;

  const toolBtn = (
    label: string,
    shortcut: string,
    icon: React.ReactNode,
    onClick: () => void,
    isActive = false,
    accentClass = 'bg-amber-600 border-amber-400 text-white'
  ) => (
    <button
      type="button"
      onClick={onClick}
      title={`${label} (${shortcut})`}
      className={`w-full px-2 py-1.5 rounded border text-[11px] flex items-center justify-between gap-1.5 cursor-pointer transition-colors ${
        isActive
          ? accentClass
          : 'bg-[#22252b] border-[#32363f] text-zinc-200 hover:bg-[#2c3038]'
      }`}
    >
      <span className="flex items-center gap-1.5 min-w-0 truncate">
        {icon}
        <span className="truncate">{label}</span>
      </span>
      <span className="text-[9.5px] font-mono-num text-zinc-400 shrink-0">{shortcut}</span>
    </button>
  );

  return (
    <>
      {/* Top-center Edit Mode Header Bar */}
      <div className="absolute top-2.5 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 bg-[#181a1f]/95 border border-amber-500/60 rounded px-2.5 py-1 shadow-lg">
        <span className="text-[11px] font-bold text-amber-300 tracking-wide whitespace-nowrap">
          MODE ÉDITION
        </span>
        <span className="text-zinc-500">·</span>
        <span className="text-[11px] text-zinc-200 max-w-[120px] truncate" title={objectName}>
          {objectName}
        </span>

        <div className="w-px h-4 bg-[#32363f] mx-0.5" />

        {/* 1 / 2 / 3 Selection Modes */}
        <button
          type="button"
          onClick={() => onChangeSelectionMode('vertex')}
          title="Sélection Sommets (1)"
          className={`px-2 py-0.5 rounded border text-[11px] flex items-center gap-1 cursor-pointer ${
            selectionMode === 'vertex'
              ? 'bg-amber-600 border-amber-400 text-white font-semibold'
              : 'bg-[#22252b] border-[#353942] text-zinc-300 hover:bg-[#2c3038]'
          }`}
        >
          <SquareDot className="w-3 h-3" />
          <span>1</span>
        </button>
        <button
          type="button"
          onClick={() => onChangeSelectionMode('edge')}
          title="Sélection Arêtes (2)"
          className={`px-2 py-0.5 rounded border text-[11px] flex items-center gap-1 cursor-pointer ${
            selectionMode === 'edge'
              ? 'bg-amber-600 border-amber-400 text-white font-semibold'
              : 'bg-[#22252b] border-[#353942] text-zinc-300 hover:bg-[#2c3038]'
          }`}
        >
          <PenTool className="w-3 h-3" />
          <span>2</span>
        </button>
        <button
          type="button"
          onClick={() => onChangeSelectionMode('face')}
          title="Sélection Faces (3)"
          className={`px-2 py-0.5 rounded border text-[11px] flex items-center gap-1 cursor-pointer ${
            selectionMode === 'face'
              ? 'bg-amber-600 border-amber-400 text-white font-semibold'
              : 'bg-[#22252b] border-[#353942] text-zinc-300 hover:bg-[#2c3038]'
          }`}
        >
          <Square className="w-3 h-3" />
          <span>3</span>
        </button>

        <button
          type="button"
          onClick={onToggleXray}
          title="Transparence X-Ray (Alt+Z)"
          className={`px-2 py-0.5 rounded border text-[11px] flex items-center gap-1 cursor-pointer ${
            xray
              ? 'bg-sky-600 border-sky-400 text-white font-semibold'
              : 'bg-[#22252b] border-[#353942] text-zinc-300 hover:bg-[#2c3038]'
          }`}
        >
          <Eye className="w-3 h-3" />
          <span>X-Ray</span>
        </button>

        <div className="w-px h-4 bg-[#32363f] mx-0.5" />

        <span className="text-[10.5px] font-mono-num text-zinc-400 whitespace-nowrap">
          {selectionSummary}
        </span>

        <button
          type="button"
          onClick={onExitEditMode}
          title="Revenir au Mode Objet (Tab)"
          className="ml-1 px-2 py-0.5 rounded border bg-[#292d35] border-[#434956] hover:bg-[#343944] text-zinc-100 text-[10.5px] font-medium cursor-pointer whitespace-nowrap"
        >
          Mode Objet (Tab)
        </button>
      </div>

      {/* Left Blender-style Vertical Modeling Toolbar */}
      <div className="absolute top-12 left-2.5 bottom-3 z-20 w-44 flex flex-col gap-1 overflow-y-auto bg-[#181a1f]/95 border border-[#32363f] rounded p-1.5 shadow-lg">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 px-1 pt-0.5">
          Sélection
        </div>
        <div className="grid grid-cols-2 gap-1">
          <button
            type="button"
            onClick={onSelectAll}
            title="Tout sélectionner (A)"
            className="px-1.5 py-1 rounded border bg-[#22252b] border-[#32363f] hover:bg-[#2c3038] text-[10.5px] text-zinc-200 cursor-pointer"
          >
            Tout (A)
          </button>
          <button
            type="button"
            onClick={onDeselectAll}
            title="Tout désélectionner (Alt+A)"
            className="px-1.5 py-1 rounded border bg-[#22252b] border-[#32363f] hover:bg-[#2c3038] text-[10.5px] text-zinc-200 cursor-pointer"
          >
            Aucun
          </button>
        </div>
        {toolBtn(
          'Boîte Sél.',
          'B',
          <BoxSelect className="w-3.5 h-3.5 text-sky-400 shrink-0" />,
          onStartBoxSelect,
          activeModalTool === 'box_select',
          'bg-sky-600 border-sky-400 text-white'
        )}

        <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 px-1 pt-1 border-t border-[#2b2f38]">
          Transformer
        </div>
        {toolBtn(
          'Déplacer',
          'G',
          <Move className="w-3.5 h-3.5 text-amber-300 shrink-0" />,
          onStartGrab,
          activeModalTool === 'grab'
        )}
        {toolBtn(
          'Rotation',
          'R',
          <RotateCw className="w-3.5 h-3.5 text-amber-300 shrink-0" />,
          onStartRotate,
          activeModalTool === 'rotate'
        )}
        {toolBtn(
          'Échelle',
          'S',
          <Scale className="w-3.5 h-3.5 text-amber-300 shrink-0" />,
          onStartScale,
          activeModalTool === 'scale'
        )}

        <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 px-1 pt-1 border-t border-[#2b2f38]">
          Outils Blender
        </div>
        <div className="flex gap-1">
          <div className="flex-1">
            {toolBtn(
              'Extruder',
              'E',
              <CornerUpRight className="w-3.5 h-3.5 text-emerald-400 shrink-0" />,
              () => onStartExtrude(false),
              activeModalTool === 'extrude',
              'bg-emerald-600 border-emerald-400 text-white'
            )}
          </div>
          <button
            type="button"
            onClick={() => onStartExtrude(true)}
            title="Extruder faces individuellement (Alt+E)"
            className={`px-1.5 py-1 rounded border text-[10px] cursor-pointer ${
              activeModalTool === 'extrude_individual'
                ? 'bg-emerald-600 border-emerald-400 text-white'
                : 'bg-[#22252b] border-[#32363f] text-zinc-300 hover:bg-[#2c3038]'
            }`}
          >
            Ind.
          </button>
        </div>

        {toolBtn(
          'Insérer Face',
          'I',
          <Maximize2 className="w-3.5 h-3.5 text-emerald-300 shrink-0" />,
          onStartInset,
          activeModalTool === 'inset',
          'bg-emerald-600 border-emerald-400 text-white'
        )}
        {toolBtn(
          'Loop Cut',
          'Ctrl+R',
          <Layers className="w-3.5 h-3.5 text-sky-400 shrink-0" />,
          onStartLoopCut,
          activeModalTool === 'loop_cut',
          'bg-sky-600 border-sky-400 text-white'
        )}
        {toolBtn(
          'Couteau (Cut)',
          'K',
          <Scissors className="w-3.5 h-3.5 text-sky-300 shrink-0" />,
          onStartKnife,
          activeModalTool === 'knife',
          'bg-sky-600 border-sky-400 text-white'
        )}
        {toolBtn(
          'Biseau (Bevel)',
          'Ctrl+B',
          <Slice className="w-3.5 h-3.5 text-violet-300 shrink-0" />,
          onStartBevel,
          activeModalTool === 'bevel',
          'bg-violet-600 border-violet-400 text-white'
        )}
        {toolBtn(
          'Subdiviser',
          '',
          <Grid2x2Plus className="w-3.5 h-3.5 text-zinc-300 shrink-0" />,
          onSubdivide
        )}
        {toolBtn(
          'Remplir / Face',
          'F',
          <Square className="w-3.5 h-3.5 text-zinc-300 shrink-0" />,
          onFill
        )}
        {toolBtn(
          'Pont (Bridge)',
          '',
          <Link2 className="w-3.5 h-3.5 text-zinc-300 shrink-0" />,
          onBridge
        )}
        {toolBtn(
          'Fusionner',
          'M',
          <GitMerge className="w-3.5 h-3.5 text-zinc-300 shrink-0" />,
          () => onOpenPopup(popupMenu === 'merge' ? null : 'merge'),
          popupMenu === 'merge'
        )}
        {toolBtn(
          'UV / Déplier',
          'U',
          <MapIcon className="w-3.5 h-3.5 text-sky-400 shrink-0" />,
          () => onOpenPopup(popupMenu === 'uv' ? null : 'uv'),
          popupMenu === 'uv',
          'bg-sky-600 border-sky-400 text-white'
        )}
        {toolBtn(
          'Dupliquer',
          '⇧D',
          <Copy className="w-3.5 h-3.5 text-zinc-300 shrink-0" />,
          onDuplicate
        )}
        {toolBtn(
          'Suppr. / Diss.',
          'X',
          <Trash2 className="w-3.5 h-3.5 text-red-400 shrink-0" />,
          () => onOpenPopup(popupMenu === 'delete' ? null : 'delete'),
          popupMenu === 'delete',
          'bg-red-700 border-red-400 text-white'
        )}
      </div>

      {/* Modal Tool Live HUD (Top-center below mode bar) */}
      {modalHud && (
        <div className="absolute top-12 left-1/2 -translate-x-1/2 z-30 bg-[#14171d]/95 border border-sky-500/80 rounded px-3 py-1.5 flex items-center gap-2.5 text-[11px] shadow-xl">
          <span className="font-semibold text-sky-300">{modalHud.subLabel}</span>
          {modalHud.valueLabel && (
            <span className="font-mono-num font-bold text-amber-300">{modalHud.valueLabel}</span>
          )}
          {modalHud.axis !== 'all' && (
            <span className="px-1.5 py-0.5 rounded bg-[#232730] text-[10px] font-bold uppercase text-white">
              Axe {modalHud.axis}
            </span>
          )}
          {(modalHud.tool === 'loop_cut' || modalHud.tool === 'bevel') && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onAdjustModalCount(-1)}
                className="px-1.5 py-0.5 rounded bg-[#252932] hover:bg-[#313744] text-zinc-200 cursor-pointer"
              >
                -
              </button>
              <span className="font-mono-num text-zinc-100 px-1">
                {modalHud.tool === 'loop_cut'
                  ? `${modalHud.loopCutCount ?? 1} coupe(s)`
                  : `${modalHud.bevelSegments ?? 1} seg.`}
              </span>
              <button
                type="button"
                onClick={() => onAdjustModalCount(1)}
                className="px-1.5 py-0.5 rounded bg-[#252932] hover:bg-[#313744] text-zinc-200 cursor-pointer"
              >
                +
              </button>
            </div>
          )}
          {modalHud.tool === 'knife' && (
            <button
              type="button"
              onClick={onConfirmKnife}
              disabled={(modalHud.knifePointCount ?? 0) < 2}
              className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-semibold cursor-pointer"
            >
              Valider Coupe (Entrée)
            </button>
          )}
          <span className="text-zinc-400 hidden lg:inline">{modalHud.hint}</span>
          <button
            type="button"
            onClick={onCancelModal}
            className="px-1.5 py-0.5 rounded bg-[#2b2023] hover:bg-[#3f282c] text-red-200 text-[10.5px] cursor-pointer"
          >
            Annuler
          </button>
        </div>
      )}

      {/* SVG Guide Line & Box Select Marquee */}
      {modalHud && (modalHud.guideLine || modalHud.boxRect) && (
        <svg className="absolute inset-0 w-full h-full pointer-events-none z-20">
          {modalHud.guideLine && (
            <>
              <line
                x1={modalHud.guideLine.x1}
                y1={modalHud.guideLine.y1}
                x2={modalHud.guideLine.x2}
                y2={modalHud.guideLine.y2}
                stroke={
                  modalHud.axis === 'x'
                    ? '#f87171'
                    : modalHud.axis === 'y'
                    ? '#34d399'
                    : modalHud.axis === 'z'
                    ? '#60a5fa'
                    : '#fbbf24'
                }
                strokeWidth="1.75"
                strokeDasharray="5 4"
              />
              <circle
                cx={modalHud.guideLine.x1}
                cy={modalHud.guideLine.y1}
                r="3.5"
                fill="#fbbf24"
              />
            </>
          )}
          {modalHud.boxRect && (
            <rect
              x={modalHud.boxRect.x}
              y={modalHud.boxRect.y}
              width={modalHud.boxRect.w}
              height={modalHud.boxRect.h}
              fill="rgba(56, 189, 248, 0.14)"
              stroke="#38bdf8"
              strokeWidth="1.5"
              strokeDasharray="4 3"
            />
          )}
        </svg>
      )}

      {/* Blender Delete Menu (X) */}
      {popupMenu === 'delete' && (
        <div className="absolute top-24 left-48 z-30 w-52 bg-[#1a1c22]/95 border border-[#3a3f4b] rounded shadow-xl p-1.5 flex flex-col gap-0.5 text-[11px]">
          <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-red-300 border-b border-[#2c3038] mb-0.5 flex items-center justify-between">
            <span>Supprimer (X)</span>
            <button
              type="button"
              onClick={() => onOpenPopup(null)}
              className="text-zinc-400 hover:text-white cursor-pointer"
            >
              ✕
            </button>
          </div>
          {(
            [
              { id: 'vertices', label: 'Sommets (Vertices)' },
              { id: 'edges', label: 'Arêtes (Edges)' },
              { id: 'faces', label: 'Faces' },
              { id: 'only_faces', label: 'Faces uniquement (garder arêtes)' },
              { id: 'dissolve_edges', label: 'Dissoudre Arêtes' },
              { id: 'dissolve_vertices', label: 'Dissoudre Sommets' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onDeleteAction(item.id)}
              className="w-full text-left px-2 py-1.5 rounded hover:bg-[#2a2e38] text-zinc-200 cursor-pointer"
            >
              {item.label}
            </button>
          ))}
        </div>
      )}

      {/* Blender Merge Menu (M) */}
      {popupMenu === 'merge' && (
        <div className="absolute top-24 left-48 z-30 w-52 bg-[#1a1c22]/95 border border-[#3a3f4b] rounded shadow-xl p-1.5 flex flex-col gap-0.5 text-[11px]">
          <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-sky-300 border-b border-[#2c3038] mb-0.5 flex items-center justify-between">
            <span>Fusionner Sommets (M)</span>
            <button
              type="button"
              onClick={() => onOpenPopup(null)}
              className="text-zinc-400 hover:text-white cursor-pointer"
            >
              ✕
            </button>
          </div>
          {(
            [
              { id: 'center', label: 'Au Centre' },
              { id: 'first', label: 'Au Premier sélectionné' },
              { id: 'last', label: 'Au Dernier sélectionné' },
              { id: 'distance', label: 'Par Distance (Suppr. Doublons)' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onMergeAction(item.id)}
              className="w-full text-left px-2 py-1.5 rounded hover:bg-[#2a2e38] text-zinc-200 cursor-pointer"
            >
              {item.label}
            </button>
          ))}
        </div>
      )}

      {/* Blender Extrude Submenu (Alt+E) */}
      {popupMenu === 'extrude' && (
        <div className="absolute top-24 left-48 z-30 w-56 bg-[#1a1c22]/95 border border-[#3a3f4b] rounded shadow-xl p-1.5 flex flex-col gap-0.5 text-[11px]">
          <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-emerald-300 border-b border-[#2c3038] mb-0.5 flex items-center justify-between">
            <span>Extruder (Alt+E)</span>
            <button
              type="button"
              onClick={() => onOpenPopup(null)}
              className="text-zinc-400 hover:text-white cursor-pointer"
            >
              ✕
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              onOpenPopup(null);
              onStartExtrude(false);
            }}
            className="w-full text-left px-2 py-1.5 rounded hover:bg-[#2a2e38] text-zinc-200 cursor-pointer"
          >
            Extruder Faces (Région)
          </button>
          <button
            type="button"
            onClick={() => {
              onOpenPopup(null);
              onStartExtrude(true);
            }}
            className="w-full text-left px-2 py-1.5 rounded hover:bg-[#2a2e38] text-zinc-200 cursor-pointer"
          >
            Extruder Faces Individuelles
          </button>
        </div>
      )}

      {/* Blender UV Mapping Menu (U) */}
      {popupMenu === 'uv' && (
        <div className="absolute top-24 left-48 z-30 w-60 bg-[#1a1c22]/95 border border-[#3a3f4b] rounded shadow-xl p-1.5 flex flex-col gap-0.5 text-[11px]">
          <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-sky-300 border-b border-[#2c3038] mb-0.5 flex items-center justify-between">
            <span>UV Mapping (U)</span>
            <button
              type="button"
              onClick={() => onOpenPopup(null)}
              className="text-zinc-400 hover:text-white cursor-pointer"
            >
              ✕
            </button>
          </div>
          {(
            [
              { id: 'unwrap', label: 'Unwrap (Dépliage Coutures)', accent: 'text-sky-200 font-semibold' },
              { id: 'smart_project', label: 'Smart UV Project', accent: 'text-amber-300 font-semibold' },
              { id: 'cube_projection', label: 'Cube Projection', accent: 'text-zinc-200' },
              { id: 'cylinder_projection', label: 'Cylinder Projection', accent: 'text-zinc-200' },
              { id: 'sphere_projection', label: 'Sphere Projection', accent: 'text-zinc-200' },
              { id: 'project_from_view', label: 'Project from View', accent: 'text-zinc-200' },
              { id: 'project_from_view_bounds', label: 'Project from View (Bounds)', accent: 'text-zinc-200' },
              { id: 'reset', label: 'Reset UV', accent: 'text-zinc-300' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onUvUnwrapAction(item.id)}
              className={`w-full text-left px-2 py-1.5 rounded hover:bg-[#2a2e38] cursor-pointer ${item.accent}`}
            >
              {item.label}
            </button>
          ))}
          <div className="border-t border-[#2c3038] my-0.5" />
          <button
            type="button"
            onClick={() => onMarkSeam(true)}
            className="w-full text-left px-2 py-1.5 rounded hover:bg-[#2a2e38] text-rose-300 cursor-pointer"
          >
            Marquer Couture (Mark Seam)
          </button>
          <button
            type="button"
            onClick={() => onMarkSeam(false)}
            className="w-full text-left px-2 py-1.5 rounded hover:bg-[#2a2e38] text-zinc-300 cursor-pointer"
          >
            Effacer Couture (Clear Seam)
          </button>
        </div>
      )}
    </>
  );
}
