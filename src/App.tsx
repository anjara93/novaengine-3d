import { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import {
  Box,
  Camera,
  ChevronDown,
  ChevronRight,
  CircleDot,
  Crosshair,
  Download,
  Eye,
  EyeOff,
  FolderOpen,
  Globe,
  Hand,
  Layers,
  Mountain,
  Move,
  Package,
  Play,
  RotateCw,
  Save,
  Scale,
  Square,
  Sun,
  Trash2,
  Undo2,
  Zap,
} from 'lucide-react';
import { InspectorPanel } from './components/InspectorPanel';
import { MaterialLibraryPanel } from './components/MaterialLibraryPanel';
import { ExportModal } from './components/ExportModal';
import { AssetsBrowser, ASSET_DRAG_MIME } from './components/AssetsBrowser';
import { HierarchyCreateMenu } from './components/HierarchyCreateMenu';
import { SceneViewGizmo, type AxisViewId, type SceneViewGizmoHandle } from './components/SceneViewGizmo';
import type { AddableColliderKind, AddableComponentKind } from './components/AddComponentMenu';
import { createBuiltInTextures } from './engine/textures';
import {
  ColliderHandleData,
  collectColliderHandleMeshes,
  computeLocalMeshBounds,
  createBoxColliderComponent,
  createMeshColliderComponent,
  disposeColliderVisualizers,
  syncColliderVisualizers,
} from './engine/colliderUtils';
import { resolvePlayerCollisions } from './engine/physicsSolver';
import {
  computeMultiTerrainSmoothAverage,
  createNeighborTerrainData,
  createTerrainSplatMaterial,
  flattenTerrainToHeight,
  getConnectedTerrainCluster,
  getOccupiedTerrainNeighbors,
  getTerrainsTouchingBrush,
  getTerrainWorldSpan,
  paintTerrainSplatmap,
  sculptTerrainVertices,
  stitchNeighborsToModifiedTerrain,
  syncSharedTerrainSeams,
  syncSharedTerrainSplatSeams,
  TERRAIN_NEIGHBOR_DIRS,
  updateTerrainLayerTexture,
  updateTerrainLayerTiling,
} from './engine/terrainSystem';
import {
  applyMaterialBindingsToSubtree,
  attachEmptyVisualHelper,
  buildProjectArchiveBlob,
  createPrimitiveGeometry,
  loadTextureAssetFromSaved,
  readProjectFileFromDisk,
  restoreTerrainFromSerialized,
  saveProjectToLocalDisk,
} from './engine/projectStorage';
import {
  captureUndoSnapshot,
  restoreUndoSnapshot,
  type UndoSnapshot,
} from './engine/undoSystem';
import { exportPcZip, exportWebHtml } from './engine/exportGame';
import {
  applySunSettingsToLight,
  createDefaultSunSettings,
  createDefaultVolumeProfileComponent,
  getActiveVolumeProfile,
  restoreFollowingSunLights,
  updateFollowingSunLights,
  VolumeProfileRuntime,
} from './engine/volumeProfile';
import { SelectionOutlineManager } from './engine/selectionOutline';
import {
  applyMaterialAssetToGameObject,
  createDefaultMaterialAsset,
  updateMaterialAssetOnAssignedObjects,
} from './engine/materialSystem';
import type {
  AssetFolder,
  CameraControlMode,
  ConsoleLogEntry,
  DraggedAssetPayload,
  EditorTool,
  EngineComponent,
  GameObjectData,
  GameObjectType,
  GizmoSpace,
  ModelAsset,
  MaterialAsset,
  PrimitiveKind,
  SculptTool,
  SunSettings,
  TerrainBrushShape,
  TerrainNeighborDirection,
  TerrainNeighborFillMode,
  TextureAsset,
  TransformSnapshot,
  Vec3Value,
} from './types/engine';

// Module-scoped math helpers to avoid per-frame GC in render loop
const _raycaster = new THREE.Raycaster();
const _pointerNDC = new THREE.Vector2();
const _downRayOrigin = new THREE.Vector3();
const _downRayDir = new THREE.Vector3(0, -1, 0);
const _camEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _box = new THREE.Box3();
const _boxCenter = new THREE.Vector3();
const _boxSize = new THREE.Vector3();
const _dirVec = new THREE.Vector3();
const _groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _dropHitPoint = new THREE.Vector3();
const _colliderDragHit = new THREE.Vector3();
const _colliderDeltaVec = new THREE.Vector3();
const _animCurOffset = new THREE.Vector3();
const _animEndOffset = new THREE.Vector3();
const _animCurDir = new THREE.Vector3();
const _animEndDir = new THREE.Vector3();

function buildUnitBrushOutlinePoints(shape: TerrainBrushShape): THREE.Vector3[] {
  if (shape === 'square') {
    return [
      new THREE.Vector3(-1, 0, -1),
      new THREE.Vector3(1, 0, -1),
      new THREE.Vector3(1, 0, 1),
      new THREE.Vector3(-1, 0, 1),
    ];
  }
  if (shape === 'diamond') {
    return [
      new THREE.Vector3(0, 0, -1),
      new THREE.Vector3(1, 0, 0),
      new THREE.Vector3(0, 0, 1),
      new THREE.Vector3(-1, 0, 0),
    ];
  }
  const pts: THREE.Vector3[] = [];
  const segs = 48;
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const r =
      shape === 'noise'
        ? 0.86 + 0.14 * Math.sin(a * 5) * Math.cos(a * 3)
        : 1;
    pts.push(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r));
  }
  return pts;
}

const BRUSH_SHAPE_LABELS: Record<TerrainBrushShape, string> = {
  smooth_circle: 'Cercle Doux',
  hard_circle: 'Plateau Dur',
  square: 'Carré',
  diamond: 'Losange',
  cone: 'Cône',
  noise: 'Organique',
};

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function applyProceduralTerrainHeights(
  geometry: THREE.BufferGeometry,
  amplitude: number,
  freq: number,
  seed = 1
) {
  const pos = geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const h =
      Math.sin((x + seed) * freq) * Math.cos((z + seed) * freq) * amplitude +
      Math.sin((x - seed) * freq * 2.1) *
        Math.cos((z + seed) * freq * 1.7) *
        (amplitude * 0.35);
    pos.setY(i, Math.max(-2, h));
  }
  pos.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
}

export default function App() {
  const viewportWrapperRef = useRef<HTMLDivElement>(null);
  const canvasMountRef = useRef<HTMLDivElement>(null);

  // React UI state
  const [objects, setObjects] = useState<GameObjectData[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [selectedAssetIds, setSelectedAssetIds] = useState<string[]>([]);
  const [editorTool, setEditorToolState] = useState<EditorTool>('translate');
  const [gizmoSpace, setGizmoSpace] = useState<GizmoSpace>('world');
  const [isPlaying, setIsPlaying] = useState(false);
  const [playingCameraName, setPlayingCameraName] = useState('');
  const [sculptTool, setSculptToolState] = useState<SculptTool>('none');
  const [sculptRadius, setSculptRadius] = useState(3.5);
  const [sculptStrength, setSculptStrength] = useState(0.35);
  const [sculptTargetHeight, setSculptTargetHeight] = useState(0);
  const [brushShape, setBrushShape] = useState<TerrainBrushShape>('smooth_circle');
  const [brushHardness, setBrushHardness] = useState(0.25);
  const [brushAngle, setBrushAngle] = useState(0);
  const [paintLayerIndex, setPaintLayerIndex] = useState(0);
  const [neighborFillMode, setNeighborFillMode] =
    useState<TerrainNeighborFillMode>('continue_relief');
  const [hoveredNeighborDir, setHoveredNeighborDir] =
    useState<TerrainNeighborDirection | null>(null);
  const [showColliders, setShowColliders] = useState(true);
  const [assetFolders, setAssetFolders] = useState<AssetFolder[]>([]);
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [textures, setTextures] = useState<TextureAsset[]>([]);
  const [models, setModels] = useState<ModelAsset[]>([]);
  const [materialAssets, setMaterialAssets] = useState<MaterialAsset[]>([]);
  const [selectedMaterialId, setSelectedMaterialId] = useState<string | null>(null);
  const [bottomTab, setBottomTab] = useState<'assets' | 'console'>('assets');
  const [consoleLogs, setConsoleLogs] = useState<ConsoleLogEntry[]>([]);
  const [transformRevision, setTransformRevision] = useState(0);
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [viewportDropHint, setViewportDropHint] = useState<string | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [activeTriggerBanner, setActiveTriggerBanner] = useState<string | null>(null);
  const [editingCollider, setEditingCollider] = useState<{
    goId: number;
    componentId: string;
  } | null>(null);
  const [expandedHierarchyIds, setExpandedHierarchyIds] = useState<Record<number, boolean>>({});
  const [activeAxisView, setActiveAxisView] = useState<AxisViewId | null>(null);
  const [isPreciseOrtho, setIsPreciseOrtho] = useState(false);
  const [projectName, setProjectName] = useState('MonProjet3D');
  const [projectBusy, setProjectBusy] = useState<'save' | 'load' | null>(null);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [blenderScaleHud, setBlenderScaleHud] = useState<{
    factor: number;
    axis: 'all' | 'x' | 'y' | 'z';
    centerX: number;
    centerY: number;
    mouseX: number;
    mouseY: number;
  } | null>(null);

  const hierarchyAnchorIdRef = useRef<number | null>(null);
  const sceneGizmoRef = useRef<SceneViewGizmoHandle | null>(null);

  // Mutable 3D engine refs (isolated from React re-renders)
  const engineRef = useRef<{
    renderer: THREE.WebGLRenderer | null;
    scene: THREE.Scene | null;
    editorCamera: THREE.PerspectiveCamera | null;
    orthoCamera: THREE.OrthographicCamera | null;
    activeEditorCamera: THREE.PerspectiveCamera | THREE.OrthographicCamera | null;
    isPreciseOrtho: boolean;
    orthoBaseHalfHeight: number;
    activeAxisView: AxisViewId | null;
    lockedFaceAxis: AxisViewId | null;
    orbitControls: OrbitControls<THREE.PerspectiveCamera | THREE.OrthographicCamera> | null;
    transformControls: TransformControls | null;
    gizmoHelper: THREE.Object3D | null;
    editorOnlyGroup: THREE.Group | null;
    outlineManager: SelectionOutlineManager | null;
    dropPreviewMesh: THREE.Mesh | null;
    terrainBrushGroup: {
      group: THREE.Group;
      outerLine: THREE.LineLoop;
      innerLine: THREE.LineLoop;
      cross: THREE.LineSegments;
      currentShape: TerrainBrushShape;
    } | null;
    terrainNeighborSlots: {
      root: THREE.Group;
      slots: Record<
        TerrainNeighborDirection,
        {
          group: THREE.Group;
          hitPlane: THREE.Mesh;
          border: THREE.LineLoop;
          plusGroup: THREE.Group;
          ring: THREE.LineLoop;
          barH: THREE.Mesh;
          barV: THREE.Mesh;
        }
      >;
      hoveredDir: TerrainNeighborDirection | null;
    } | null;
    neighborFillMode: TerrainNeighborFillMode;
    neighborClickLock: boolean;
    hemiLight: THREE.HemisphereLight | null;
    gameObjects: GameObjectData[];
    nextId: number;
    selectedId: number | null;
    selectedIds: number[];
    isPlaying: boolean;
    editorTool: EditorTool;
    showColliders: boolean;
    editingCollider: { goId: number; componentId: string } | null;
    colliderDrag: {
      goId: number;
      componentId: string;
      axis: 'x' | 'y' | 'z';
      sign: 1 | -1;
      plane: THREE.Plane;
      startPlaneHit: THREE.Vector3;
      startCenter: Vec3Value;
      startSize: Vec3Value;
      worldDir: THREE.Vector3;
      axisWorldScale: number;
    } | null;
    colliderDragOccurred: boolean;
    sculpt: {
      tool: SculptTool;
      radius: number;
      strength: number;
      targetHeight: number;
      brushShape: TerrainBrushShape;
      brushHardness: number;
      brushAngle: number;
      flattenSampleY: number;
      paintLayerIndex: number;
      active: boolean;
    };
    focusAnim: {
      active: boolean;
      orbitArc: boolean;
      endPos: THREE.Vector3;
      endTarget: THREE.Vector3;
    };
    playState: {
      keys: Record<string, boolean>;
      isLooking: boolean;
      yaw: number;
      pitch: number;
      activeCameraId: number | null;
      snapshot: TransformSnapshot[];
      activeTriggers: Set<string>;
    };
    assetFolders: AssetFolder[];
    currentFolderId: string | null;
    draggingAsset: DraggedAssetPayload | null;
    textures: TextureAsset[];
    models: ModelAsset[];
    materials: MaterialAsset[];
    isSoftwareGl: boolean;
    undoStack: UndoSnapshot[];
    redoStack: UndoSnapshot[];
    suppressUndo: boolean;
    pendingGizmoUndo: UndoSnapshot | null;
    pendingColliderUndo: UndoSnapshot | null;
    pendingSculptUndo: UndoSnapshot | null;
    lastDebouncedUndo: { key: string; time: number } | null;
    lastPointerPos: { x: number; y: number } | null;
    suppressNextContextMenu: boolean;
    blenderScale: {
      items: Array<{
        go: GameObjectData;
        startScale: THREE.Vector3;
        startPos: THREE.Vector3;
      }>;
      worldPivot: THREE.Vector3;
      screenCenter: { x: number; y: number };
      startDist: number;
      axis: 'all' | 'x' | 'y' | 'z';
      factor: number;
      undoSnap: UndoSnapshot;
      lastClientX: number;
      lastClientY: number;
    } | null;
  }>({
    renderer: null,
    scene: null,
    editorCamera: null,
    orthoCamera: null,
    activeEditorCamera: null,
    isPreciseOrtho: false,
    orthoBaseHalfHeight: 8,
    activeAxisView: null,
    lockedFaceAxis: null,
    orbitControls: null,
    transformControls: null,
    gizmoHelper: null,
    editorOnlyGroup: null,
    outlineManager: null,
    dropPreviewMesh: null,
    terrainBrushGroup: null,
    terrainNeighborSlots: null,
    neighborFillMode: 'continue_relief',
    neighborClickLock: false,
    hemiLight: null,
    gameObjects: [],
    nextId: 1,
    selectedId: null,
    selectedIds: [],
    isPlaying: false,
    editorTool: 'translate',
    showColliders: true,
    editingCollider: null,
    colliderDrag: null,
    colliderDragOccurred: false,
    sculpt: {
      tool: 'none',
      radius: 3.5,
      strength: 0.35,
      targetHeight: 0,
      brushShape: 'smooth_circle',
      brushHardness: 0.25,
      brushAngle: 0,
      flattenSampleY: 0,
      paintLayerIndex: 0,
      active: false,
    },
    focusAnim: {
      active: false,
      orbitArc: false,
      endPos: new THREE.Vector3(),
      endTarget: new THREE.Vector3(),
    },
    playState: {
      keys: {},
      isLooking: false,
      yaw: 0,
      pitch: 0,
      activeCameraId: null,
      snapshot: [],
      activeTriggers: new Set(),
    },
    assetFolders: [],
    currentFolderId: null,
    draggingAsset: null,
    textures: [],
    models: [],
    materials: [],
    isSoftwareGl: false,
    undoStack: [],
    redoStack: [],
    suppressUndo: false,
    pendingGizmoUndo: null,
    pendingColliderUndo: null,
    pendingSculptUndo: null,
    lastDebouncedUndo: null,
    lastPointerPos: null,
    suppressNextContextMenu: false,
    blenderScale: null,
  });

  const logIdRef = useRef(1);
  const logConsole = useCallback((msg: string, type: ConsoleLogEntry['type'] = 'info') => {
    const time = new Date().toLocaleTimeString('fr-FR', { hour12: false });
    const entry: ConsoleLogEntry = { id: logIdRef.current++, time, msg, type };
    setConsoleLogs((prev) => [entry, ...prev.slice(0, 59)]);
  }, []);

  const syncReactObjects = useCallback(() => {
    setObjects([...engineRef.current.gameObjects]);
  }, []);

  const syncUndoFlags = useCallback(() => {
    const eng = engineRef.current;
    setCanUndo(eng.undoStack.length > 0);
    setCanRedo(eng.redoStack.length > 0);
  }, []);

  const pushUndoSnapshot = useCallback(
    (snap: UndoSnapshot) => {
      const eng = engineRef.current;
      if (eng.suppressUndo) return;
      eng.undoStack.push(snap);
      if (eng.undoStack.length > 25) {
        eng.undoStack.shift();
      }
      eng.redoStack = [];
      syncUndoFlags();
    },
    [syncUndoFlags]
  );

  const recordUndoBefore = useCallback(
    (
      label: string,
      opts?: {
        includeTerrainHeights?: boolean;
        includeTerrainSplat?: boolean;
        debounceKey?: string;
      }
    ) => {
      const eng = engineRef.current;
      if (eng.suppressUndo) return;
      const now = Date.now();
      if (opts?.debounceKey) {
        if (
          eng.lastDebouncedUndo &&
          eng.lastDebouncedUndo.key === opts.debounceKey &&
          now - eng.lastDebouncedUndo.time < 450
        ) {
          eng.lastDebouncedUndo.time = now;
          return;
        }
        eng.lastDebouncedUndo = { key: opts.debounceKey, time: now };
      } else {
        eng.lastDebouncedUndo = null;
      }

      const snap = captureUndoSnapshot({
        label,
        gameObjects: eng.gameObjects,
        nextId: eng.nextId,
        selectedIds: eng.selectedIds,
        selectedId: eng.selectedId,
        includeTerrainHeights: opts?.includeTerrainHeights,
        includeTerrainSplat: opts?.includeTerrainSplat,
      });
      pushUndoSnapshot(snap);
    },
    [pushUndoSnapshot]
  );

  const syncCameraEditorVisibility = useCallback(() => {
    const eng = engineRef.current;
    for (const go of eng.gameObjects) {
      if (go.type === 'camera') {
        const showCam = !eng.isPlaying && go.active && eng.selectedIds.includes(go.id);
        if (go.meta.visualGroup) go.meta.visualGroup.visible = showCam;
        if (go.meta.cameraHelper) go.meta.cameraHelper.visible = showCam;
      }
    }
  }, []);

  const refreshAllColliderVisualizers = useCallback(() => {
    const eng = engineRef.current;
    const show = eng.showColliders && !eng.isPlaying;
    for (const go of eng.gameObjects) {
      const editCompId =
        eng.editingCollider && eng.editingCollider.goId === go.id
          ? eng.editingCollider.componentId
          : null;
      syncColliderVisualizers(go, show, eng.selectedIds.includes(go.id), editCompId);
    }
  }, []);

  const syncTerrainNeighborVisuals = useCallback(() => {
    const eng = engineRef.current;
    const ns = eng.terrainNeighborSlots;
    if (!ns) return;

    const primaryGo =
      eng.selectedIds.length === 1
        ? eng.gameObjects.find((g) => g.id === eng.selectedId) || null
        : null;

    const shouldShow =
      !eng.isPlaying &&
      primaryGo !== null &&
      primaryGo.type === 'terrain' &&
      eng.sculpt.tool === 'neighbor';

    ns.root.visible = shouldShow;
    if (!shouldShow || !primaryGo) return;

    const { widthWorld, depthWorld } = getTerrainWorldSpan(primaryGo);
    const occupied = getOccupiedTerrainNeighbors(primaryGo, eng.gameObjects);
    const origin = new THREE.Vector3();
    primaryGo.object3D.getWorldPosition(origin);
    const plusSize = THREE.MathUtils.clamp(Math.min(widthWorld, depthWorld) * 0.14, 1.4, 8);

    for (const dirInfo of TERRAIN_NEIGHBOR_DIRS) {
      const slot = ns.slots[dirInfo.dir];
      const isFree = occupied[dirInfo.dir] === null;
      slot.group.visible = isFree;
      if (!isFree) continue;

      slot.group.position.set(
        origin.x + dirInfo.dx * widthWorld,
        origin.y + 0.08,
        origin.z + dirInfo.dz * depthWorld
      );
      slot.hitPlane.scale.set(widthWorld * 0.96, 1, depthWorld * 0.96);
      slot.border.scale.set(widthWorld * 0.96, 1, depthWorld * 0.96);
      slot.plusGroup.scale.set(plusSize, 1, plusSize);

      const isHovered = ns.hoveredDir === dirInfo.dir;
      const planeMat = slot.hitPlane.material as THREE.MeshBasicMaterial;
      const borderMat = slot.border.material as THREE.LineBasicMaterial;
      const ringMat = slot.ring.material as THREE.LineBasicMaterial;
      const barHMat = slot.barH.material as THREE.MeshBasicMaterial;
      const barVMat = slot.barV.material as THREE.MeshBasicMaterial;

      planeMat.color.setHex(isHovered ? 0x38bdf8 : 0x10b981);
      planeMat.opacity = isHovered ? 0.32 : 0.14;
      borderMat.color.setHex(isHovered ? 0x7dd3fc : 0x34d399);
      ringMat.color.setHex(isHovered ? 0xbae6fd : 0x6ee7b7);
      barHMat.color.setHex(isHovered ? 0xffffff : 0x6ee7b7);
      barVMat.color.setHex(isHovered ? 0xffffff : 0x6ee7b7);
    }
  }, []);

  const applySelectionState = useCallback(
    (nextIds: number[], primaryId: number | null) => {
      const eng = engineRef.current;
      const validIds = nextIds.filter((x) => eng.gameObjects.some((g) => g.id === x));
      const resolvedPrimary =
        primaryId !== null && validIds.includes(primaryId)
          ? primaryId
          : validIds.length > 0
          ? validIds[validIds.length - 1]
          : null;

      eng.selectedIds = validIds;
      eng.selectedId = resolvedPrimary;
      setSelectedIds(validIds);
      setSelectedId(resolvedPrimary);

      if (
        eng.editingCollider &&
        (validIds.length !== 1 || eng.editingCollider.goId !== resolvedPrimary)
      ) {
        eng.editingCollider = null;
        eng.colliderDrag = null;
        setEditingCollider(null);
      }

      const primaryGo =
        validIds.length === 1
          ? eng.gameObjects.find((g) => g.id === resolvedPrimary) || null
          : null;

      if (!primaryGo || primaryGo.type !== 'terrain') {
        eng.sculpt.tool = 'none';
        setSculptToolState('none');
        if (eng.terrainBrushGroup) eng.terrainBrushGroup.group.visible = false;
      }

      const isEditingSelectedCollider = Boolean(
        primaryGo && eng.editingCollider && eng.editingCollider.goId === primaryGo.id
      );

      if (eng.transformControls) {
        if (
          primaryGo &&
          validIds.length === 1 &&
          !eng.isPlaying &&
          eng.editorTool !== 'hand' &&
          eng.sculpt.tool === 'none' &&
          !isEditingSelectedCollider
        ) {
          eng.transformControls.attach(primaryGo.object3D);
        } else {
          eng.transformControls.detach();
        }
      }

      syncCameraEditorVisibility();
      refreshAllColliderVisualizers();
      syncTerrainNeighborVisuals();
      if (eng.scene) {
        eng.outlineManager?.syncSelectionLayers(
          eng.scene,
          eng.gameObjects,
          validIds,
          resolvedPrimary
        );
      }
    },
    [refreshAllColliderVisualizers, syncCameraEditorVisibility, syncTerrainNeighborVisuals]
  );

  const selectGameObject = useCallback(
    (id: number | null, opts?: { toggle?: boolean; range?: boolean }) => {
      const eng = engineRef.current;
      if (id === null) {
        hierarchyAnchorIdRef.current = null;
        applySelectionState([], null);
        return;
      }

      if (opts?.range && hierarchyAnchorIdRef.current !== null) {
        const order = eng.gameObjects.map((g) => g.id);
        const a = order.indexOf(hierarchyAnchorIdRef.current);
        const b = order.indexOf(id);
        if (a !== -1 && b !== -1) {
          const [from, to] = a <= b ? [a, b] : [b, a];
          const slice = order.slice(from, to + 1);
          const next = opts.toggle
            ? Array.from(new Set([...eng.selectedIds, ...slice]))
            : slice;
          applySelectionState(next, id);
          return;
        }
      }

      if (opts?.toggle) {
        const exists = eng.selectedIds.includes(id);
        const next = exists
          ? eng.selectedIds.filter((x) => x !== id)
          : [...eng.selectedIds, id];
        hierarchyAnchorIdRef.current = id;
        applySelectionState(next, exists ? next[next.length - 1] ?? null : id);
        return;
      }

      hierarchyAnchorIdRef.current = id;
      applySelectionState([id], id);
    },
    [applySelectionState]
  );

  const registerGameObject = useCallback(
    (params: {
      name: string;
      type: GameObjectType;
      object3D: THREE.Object3D;
      parentId?: number | null;
      autoSelect?: boolean;
      meta?: GameObjectData['meta'];
      components?: EngineComponent[];
    }) => {
      const eng = engineRef.current;
      if (!eng.scene) return null;

      const id = eng.nextId++;
      params.object3D.userData.gameObjectId = id;
      if (params.parentId) {
        const parentGo = eng.gameObjects.find((g) => g.id === params.parentId);
        if (parentGo) {
          if (params.object3D.parent !== parentGo.object3D) {
            parentGo.object3D.add(params.object3D);
          }
          setExpandedHierarchyIds((prev) => ({ ...prev, [params.parentId!]: true }));
        } else {
          eng.scene.add(params.object3D);
        }
      } else {
        eng.scene.add(params.object3D);
      }

      const go: GameObjectData = {
        id,
        name: params.name,
        type: params.type,
        object3D: params.object3D,
        parentId: params.parentId ?? null,
        active: true,
        meta: params.meta || {},
        components: params.components || [],
      };

      eng.gameObjects.push(go);
      syncReactObjects();
      if (params.autoSelect !== false) {
        selectGameObject(id);
      }
      return go;
    },
    [selectGameObject, syncReactObjects]
  );

  const syncMouseButtonsForControls = useCallback(() => {
    const eng = engineRef.current;
    if (!eng.orbitControls) return;
    if (eng.editorTool === 'hand' || (eng.isPreciseOrtho && eng.lockedFaceAxis !== null)) {
      eng.orbitControls.mouseButtons = {
        LEFT: THREE.MOUSE.PAN,
        MIDDLE: THREE.MOUSE.DOLLY,
        RIGHT: THREE.MOUSE.ROTATE,
      };
    } else {
      eng.orbitControls.mouseButtons = {
        LEFT: THREE.MOUSE.ROTATE,
        MIDDLE: THREE.MOUSE.PAN,
        RIGHT: THREE.MOUSE.ROTATE,
      };
    }
  }, []);

  const updateOrthoCameraProjection = useCallback(() => {
    const eng = engineRef.current;
    const orthoCam = eng.orthoCamera;
    const wrapperEl = viewportWrapperRef.current;
    if (!orthoCam || !wrapperEl) return;
    const w = wrapperEl.clientWidth;
    const h = wrapperEl.clientHeight;
    const aspect = w > 0 && h > 0 ? w / h : 16 / 9;
    const halfH = Math.max(eng.orthoBaseHalfHeight, 0.2);
    orthoCam.left = -halfH * aspect;
    orthoCam.right = halfH * aspect;
    orthoCam.top = halfH;
    orthoCam.bottom = -halfH;
    orthoCam.updateProjectionMatrix();
  }, []);

  const setEditorTool = useCallback(
    (tool: EditorTool) => {
      const eng = engineRef.current;
      eng.editorTool = tool;
      setEditorToolState(tool);

      const canvas = eng.renderer?.domElement;
      if (!eng.orbitControls || !eng.transformControls) return;

      if (tool === 'hand') {
        eng.sculpt.tool = 'none';
        setSculptToolState('none');
        eng.transformControls.detach();
        syncMouseButtonsForControls();
        if (canvas) canvas.style.cursor = 'grab';
      } else {
        eng.transformControls.setMode(tool);
        syncMouseButtonsForControls();
        if (canvas) canvas.style.cursor = 'default';

        const sel =
          eng.selectedIds.length === 1
            ? eng.gameObjects.find((g) => g.id === eng.selectedId)
            : null;
        const isEditingThisCollider = Boolean(
          sel && eng.editingCollider && eng.editingCollider.goId === sel.id
        );
        if (sel && !eng.isPlaying && eng.sculpt.tool === 'none' && !isEditingThisCollider) {
          eng.transformControls.attach(sel.object3D);
        }
      }
    },
    [syncMouseButtonsForControls]
  );

  const toggleGizmoSpace = useCallback(() => {
    const eng = engineRef.current;
    if (!eng.transformControls) return;
    const next: GizmoSpace = eng.transformControls.space === 'world' ? 'local' : 'world';
    eng.transformControls.setSpace(next);
    setGizmoSpace(next);
  }, []);

  const focusSelectedObject = useCallback(() => {
    const eng = engineRef.current;
    const activeCam = eng.activeEditorCamera || eng.editorCamera;
    if (eng.isPlaying || !activeCam || !eng.editorCamera || !eng.orbitControls) return;
    const go = eng.gameObjects.find((g) => g.id === eng.selectedId);
    if (!go) {
      logConsole('Aucun objet sélectionné pour le Focus (F).', 'warn');
      return;
    }

    _box.makeEmpty();
    let hasGeometry = false;
    go.object3D.traverse((child) => {
      if (child instanceof THREE.Mesh && !child.userData.editorOnly) {
        _box.expandByObject(child);
        hasGeometry = true;
      }
    });

    let radius = 2.5;
    if (hasGeometry && !_box.isEmpty()) {
      _box.getCenter(_boxCenter);
      _box.getSize(_boxSize);
      radius = Math.max(_boxSize.length() * 0.5, 1.0);
    } else {
      go.object3D.getWorldPosition(_boxCenter);
    }

    _dirVec.copy(activeCam.position).sub(eng.orbitControls.target);
    if (_dirVec.lengthSq() < 0.0001) _dirVec.set(0.6, 0.5, 1);
    _dirVec.normalize();

    if (eng.isPreciseOrtho && eng.orthoCamera) {
      eng.orthoBaseHalfHeight = Math.max(radius * 1.3, 1.2);
      eng.orthoCamera.zoom = 1;
      updateOrthoCameraProjection();
      eng.focusAnim.endTarget.copy(_boxCenter);
      eng.focusAnim.endPos.copy(_boxCenter).addScaledVector(_dirVec, 60);
      eng.focusAnim.orbitArc = false;
      eng.focusAnim.active = true;
      return;
    }

    const fovRad = THREE.MathUtils.degToRad(eng.editorCamera.fov);
    const distance = THREE.MathUtils.clamp((radius / Math.sin(fovRad / 2)) * 1.15, 3.2, 120);

    eng.focusAnim.endTarget.copy(_boxCenter);
    eng.focusAnim.endPos.copy(_boxCenter).addScaledVector(_dirVec, distance);
    eng.focusAnim.orbitArc = false;
    eng.focusAnim.active = true;
  }, [logConsole, updateOrthoCameraProjection]);

  const snapCameraToAxisView = useCallback(
    (axis: AxisViewId) => {
      const eng = engineRef.current;
      const activeCam = eng.activeEditorCamera || eng.editorCamera;
      if (eng.isPlaying || !activeCam || !eng.orbitControls) return;

      const target = eng.orbitControls.target;
      const minDist = eng.isPreciseOrtho ? 50 : 4;
      const dist = Math.max(activeCam.position.distanceTo(target), minDist);
      const yEps = eng.isPreciseOrtho ? 0.00001 : 0.001;
      const dir = new THREE.Vector3();
      switch (axis) {
        case '+x':
          dir.set(1, 0, 0);
          break;
        case '-x':
          dir.set(-1, 0, 0);
          break;
        case '+y':
          dir.set(0, 1, yEps).normalize();
          break;
        case '-y':
          dir.set(0, -1, yEps).normalize();
          break;
        case '+z':
          dir.set(0, 0, 1);
          break;
        case '-z':
          dir.set(0, 0, -1);
          break;
      }

      eng.focusAnim.endTarget.copy(target);
      eng.focusAnim.endPos.copy(target).addScaledVector(dir, dist);
      eng.focusAnim.orbitArc = true;
      eng.focusAnim.active = true;
      eng.activeAxisView = axis;
      eng.lockedFaceAxis = eng.isPreciseOrtho ? axis : null;
      setActiveAxisView(axis);
      syncMouseButtonsForControls();
    },
    [syncMouseButtonsForControls]
  );

  const handleToggleAxisPair = useCallback(
    (posAxis: '+x' | '+y' | '+z', negAxis: '-x' | '-y' | '-z') => {
      snapCameraToAxisView(activeAxisView === posAxis ? negAxis : posAxis);
    },
    [activeAxisView, snapCameraToAxisView]
  );

  const resetCameraTo3D = useCallback(() => {
    const eng = engineRef.current;
    const activeCam = eng.activeEditorCamera || eng.editorCamera;
    if (eng.isPlaying || !activeCam || !eng.orbitControls) return;
    const target = eng.orbitControls.target;
    const dist = Math.max(
      activeCam.position.distanceTo(target),
      eng.isPreciseOrtho ? 50 : 12
    );
    const dir = new THREE.Vector3(12, 9, 14).normalize();
    eng.focusAnim.endTarget.copy(target);
    eng.focusAnim.endPos.copy(target).addScaledVector(dir, dist);
    eng.focusAnim.orbitArc = true;
    eng.focusAnim.active = true;
    eng.activeAxisView = null;
    eng.lockedFaceAxis = null;
    setActiveAxisView(null);
    syncMouseButtonsForControls();
  }, [syncMouseButtonsForControls]);

  const togglePreciseOrtho = useCallback(() => {
    const eng = engineRef.current;
    const perspCam = eng.editorCamera;
    const orthoCam = eng.orthoCamera;
    const oc = eng.orbitControls;
    if (!perspCam || !orthoCam || !oc || eng.isPlaying) return;

    const enable = !eng.isPreciseOrtho;
    eng.focusAnim.active = false;
    const target = oc.target;

    if (enable) {
      const offset = perspCam.position.clone().sub(target);
      const dist = Math.max(offset.length(), 0.5);
      const dir = offset.normalize();
      const halfH = Math.max(dist * Math.tan(THREE.MathUtils.degToRad(perspCam.fov) * 0.5), 0.4);

      eng.orthoBaseHalfHeight = halfH;
      orthoCam.zoom = 1;
      orthoCam.position.copy(target).addScaledVector(dir, Math.max(dist, 60));
      orthoCam.up.copy(perspCam.up);
      orthoCam.lookAt(target);
      updateOrthoCameraProjection();

      eng.activeEditorCamera = orthoCam;
      eng.isPreciseOrtho = true;
      eng.lockedFaceAxis = eng.activeAxisView;
      setIsPreciseOrtho(true);

      oc.object = orthoCam;
      if (eng.transformControls) eng.transformControls.camera = orthoCam;
      oc.update();
      sceneGizmoRef.current?.updateFromCamera(orthoCam.quaternion);
    } else {
      const offset = orthoCam.position.clone().sub(target);
      const dir = offset.lengthSq() > 1e-6 ? offset.normalize() : new THREE.Vector3(0.6, 0.5, 1).normalize();
      const effectiveHalfH = eng.orthoBaseHalfHeight / Math.max(orthoCam.zoom, 0.05);
      const perspDist = THREE.MathUtils.clamp(
        effectiveHalfH / Math.tan(THREE.MathUtils.degToRad(perspCam.fov) * 0.5),
        1.5,
        450
      );

      perspCam.position.copy(target).addScaledVector(dir, perspDist);
      perspCam.up.copy(orthoCam.up);
      perspCam.lookAt(target);

      eng.activeEditorCamera = perspCam;
      eng.isPreciseOrtho = false;
      eng.lockedFaceAxis = null;
      setIsPreciseOrtho(false);

      oc.object = perspCam;
      if (eng.transformControls) eng.transformControls.camera = perspCam;
      oc.update();
      sceneGizmoRef.current?.updateFromCamera(perspCam.quaternion);
    }

    syncMouseButtonsForControls();
    logConsole(
      enable
        ? 'Mode Vue Très Précise (Orthographique) activé'
        : 'Mode Vue Perspective normal activé',
      'info'
    );
  }, [logConsole, syncMouseButtonsForControls, updateOrthoCameraProjection]);

  const deleteGameObjects = useCallback(
    (ids: number[]) => {
      const eng = engineRef.current;
      const toRemove = new Set(ids);
      let addedDescendant = true;
      while (addedDescendant) {
        addedDescendant = false;
        for (const g of eng.gameObjects) {
          if (g.parentId && toRemove.has(g.parentId) && !toRemove.has(g.id)) {
            toRemove.add(g.id);
            addedDescendant = true;
          }
        }
      }

      if (toRemove.size > 0) {
        recordUndoBefore(
          toRemove.size === 1 ? 'Supprimer objet' : `Supprimer ${toRemove.size} objets`
        );
      }

      const removedNames: string[] = [];
      for (const id of Array.from(toRemove)) {
        const idx = eng.gameObjects.findIndex((g) => g.id === id);
        if (idx === -1) continue;
        const go = eng.gameObjects[idx];
        if (ids.includes(id)) removedNames.push(go.name);

        disposeColliderVisualizers(go.object3D);
        go.object3D.parent?.remove(go.object3D);
        if (go.meta.cameraHelper && eng.editorOnlyGroup) {
          eng.editorOnlyGroup.remove(go.meta.cameraHelper);
        }
        eng.gameObjects.splice(idx, 1);

        if (go.type === 'camera' && go.meta.isMain) {
          const anotherCam = eng.gameObjects.find((g) => g.type === 'camera');
          if (anotherCam) anotherCam.meta.isMain = true;
        }
      }

      if (removedNames.length === 0) return;

      const remainingSelected = eng.selectedIds.filter((x) => !toRemove.has(x));
      syncReactObjects();
      applySelectionState(
        remainingSelected,
        remainingSelected[remainingSelected.length - 1] ?? null
      );

      if (removedNames.length === 1) {
        logConsole(`Objet supprimé : ${removedNames[0]}`);
      } else {
        logConsole(`${removedNames.length} objets supprimés (${removedNames.join(', ')})`);
      }
    },
    [applySelectionState, logConsole, syncReactObjects]
  );

  const deleteGameObject = useCallback(
    (id: number) => {
      deleteGameObjects([id]);
    },
    [deleteGameObjects]
  );

  // Creation helpers
  const createEmptyGameObject = useCallback(
    (parentId: number | null = null) => {
      recordUndoBefore('Créer Objet Vide');
      const eng = engineRef.current;
      const emptyGroup = new THREE.Group();
      attachEmptyVisualHelper(emptyGroup);
      const go = registerGameObject({
        name: `GameObject (${eng.nextId})`,
        type: 'empty',
        object3D: emptyGroup,
        parentId,
      });
      if (go) logConsole(`Objet vide créé : ${go.name}`, 'ok');
    },
    [logConsole, recordUndoBefore, registerGameObject]
  );

  const createPrimitive = useCallback(
    (kind: PrimitiveKind, parentId: number | null = null) => {
      recordUndoBefore(`Créer ${kind}`);
      const eng = engineRef.current;
      const geom = createPrimitiveGeometry(kind);
      const configMap: Record<
        PrimitiveKind,
        { label: string; color: number; y: number; side?: THREE.Side }
      > = {
        cube: { label: 'Cube', color: 0x60a5fa, y: 1.25 },
        sphere: { label: 'Sphère', color: 0xf472b6, y: 1.25 },
        cylinder: { label: 'Cylindre', color: 0x34d399, y: 1.25 },
        capsule: { label: 'Capsule', color: 0xfbbf24, y: 1.25 },
        plane: { label: 'Plan', color: 0x94a3b8, y: 0.05, side: THREE.DoubleSide },
        cone: { label: 'Cône', color: 0xa78bfa, y: 1.25 },
      };
      const cfg = configMap[kind];
      const mat = new THREE.MeshStandardMaterial({
        color: cfg.color,
        roughness: 0.5,
        metalness: 0.12,
        side: cfg.side ?? THREE.FrontSide,
      });
      const mesh = new THREE.Mesh(geom, mat);
      mesh.castShadow = !eng.isSoftwareGl;
      mesh.receiveShadow = !eng.isSoftwareGl;
      mesh.position.set(0, parentId ? 0 : cfg.y, 0);

      registerGameObject({
        name: `${cfg.label} (${eng.nextId})`,
        type: 'mesh',
        object3D: mesh,
        parentId,
        meta: { primitiveKind: kind, textureName: null, tileX: 1, tileY: 1 },
      });
    },
    [recordUndoBefore, registerGameObject]
  );

  const createDirectionalLight = useCallback(
    (parentId: number | null = null) => {
      recordUndoBefore('Créer Lumière');
      const eng = engineRef.current;
      const sunSettings = createDefaultSunSettings();
      const light = new THREE.DirectionalLight(sunSettings.color, sunSettings.intensity);
      light.position.set(10, 18, 10);
      applySunSettingsToLight(light, sunSettings, eng.isSoftwareGl);

      const bulb = new THREE.Mesh(
        new THREE.SphereGeometry(0.4, 12, 12),
        new THREE.MeshBasicMaterial({ color: 0xfef08a })
      );
      bulb.userData.editorOnly = true;
      light.add(bulb);

      registerGameObject({
        name: 'Lumière Directionnelle',
        type: 'light',
        object3D: light,
        parentId,
        meta: { sunSettings },
      });
    },
    [recordUndoBefore, registerGameObject]
  );

  const createGameCamera = useCallback(
    (
      pos = new THREE.Vector3(0, 3.5, 10),
      isMain = false,
      parentId: number | null = null
    ) => {
      recordUndoBefore('Créer Caméra');
      const eng = engineRef.current;
      const cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.2, 500);
      cam.position.copy(pos);

      const visualGroup = new THREE.Group();
      visualGroup.userData.editorOnly = true;
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(0.7, 0.5, 0.9),
        new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4 })
      );
      body.userData.editorOnly = true;
      const lens = new THREE.Mesh(
        new THREE.ConeGeometry(0.28, 0.45, 16),
        new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.2 })
      );
      lens.rotation.x = Math.PI / 2;
      lens.position.z = -0.6;
      lens.userData.editorOnly = true;
      visualGroup.add(body, lens);
      cam.add(visualGroup);

      const helper = new THREE.CameraHelper(cam);
      eng.editorOnlyGroup?.add(helper);

      const hasMain = eng.gameObjects.some((g) => g.type === 'camera' && g.meta.isMain);
      const makeMain = isMain || !hasMain;

      const go = registerGameObject({
        name: makeMain ? 'Main Camera' : `Caméra (${eng.nextId})`,
        type: 'camera',
        object3D: cam,
        parentId,
        meta: {
          isMain: makeMain,
          cameraHelper: helper,
          visualGroup,
          controlMode: 'fps_terrain',
          moveSpeed: 9,
        },
      });
      if (go) logConsole(`Caméra ajoutée : ${go.name}`, 'ok');
    },
    [logConsole, recordUndoBefore, registerGameObject]
  );

  const createTerrain = useCallback(
    (parentId: number | null = null) => {
      recordUndoBefore('Créer Terrain');
      const eng = engineRef.current;
      const width = 40;
      const depth = 40;
      const segments = 128;

      const geom = new THREE.PlaneGeometry(width, depth, segments, segments);
      geom.rotateX(-Math.PI / 2);
      applyProceduralTerrainHeights(geom, 2.8, 0.12, Math.random() * 100);

      const { material, splatRuntime } = createTerrainSplatMaterial(eng.textures);

      const terrainMesh = new THREE.Mesh(geom, material);
      terrainMesh.receiveShadow = !eng.isSoftwareGl;
      terrainMesh.castShadow = !eng.isSoftwareGl;

      const go = registerGameObject({
        name: `Terrain (${eng.nextId})`,
        type: 'terrain',
        object3D: terrainMesh,
        parentId,
        meta: {
          width,
          depth,
          segments,
          hillHeight: 2.8,
          noiseScale: 0.12,
          textureName: splatRuntime.layers[0]?.textureName || null,
          tileX: 8,
          tileY: 8,
          terrainSplat: splatRuntime,
        },
      });
      if (go) logConsole(`Terrain multi-texture créé (${width}x${depth}m)`, 'ok');
    },
    [logConsole, recordUndoBefore, registerGameObject]
  );

  const createNeighborTerrain = useCallback(
    (sourceId: number, direction: TerrainNeighborDirection) => {
      const eng = engineRef.current;
      const sourceGo = eng.gameObjects.find((g) => g.id === sourceId && g.type === 'terrain');
      if (!sourceGo) return;

      const created = createNeighborTerrainData({
        sourceGo,
        direction,
        allObjects: eng.gameObjects,
        availableTextures: eng.textures,
        isSoftwareGl: eng.isSoftwareGl,
        fillMode: eng.neighborFillMode,
      });

      if (!created) {
        logConsole('Un terrain occupe déjà cet emplacement voisin.', 'warn');
        return;
      }

      const dirLabel =
        TERRAIN_NEIGHBOR_DIRS.find((d) => d.dir === direction)?.label || direction;
      recordUndoBefore(`Agrandir Terrain (${dirLabel})`);

      created.mesh.position.copy(created.position);
      created.mesh.scale.copy(created.scale);

      const newGo = registerGameObject({
        name: `Terrain (${eng.nextId})`,
        type: 'terrain',
        object3D: created.mesh,
        parentId: sourceGo.parentId ?? null,
        meta: {
          width: created.width,
          depth: created.depth,
          segments: created.segments,
          hillHeight: created.hillHeight,
          noiseScale: created.noiseScale,
          textureName: created.splatRuntime.layers[0]?.textureName || null,
          tileX: sourceGo.meta.tileX ?? 8,
          tileY: sourceGo.meta.tileY ?? 8,
          terrainSplat: created.splatRuntime,
        },
      });

      if (eng.terrainNeighborSlots) {
        eng.terrainNeighborSlots.hoveredDir = null;
      }
      setHoveredNeighborDir(null);
      syncTerrainNeighborVisuals();

      if (newGo) {
        syncSharedTerrainSeams(getConnectedTerrainCluster(newGo, eng.gameObjects));
        refreshAllColliderVisualizers();
        logConsole(
          `Terrain voisin ajouté (${dirLabel}) : ${newGo.name} — raccordement sans couture effectué`,
          'ok'
        );
      }
    },
    [
      logConsole,
      recordUndoBefore,
      refreshAllColliderVisualizers,
      registerGameObject,
      syncTerrainNeighborVisuals,
    ]
  );

  // Texture & Model import handlers
  const assignTextureToGameObject = useCallback(
    (go: GameObjectData, texAsset: TextureAsset, slotIndex?: number) => {
      recordUndoBefore(`Appliquer texture "${texAsset.name}"`, {
        includeTerrainSplat: go.type === 'terrain',
      });
      if (go.type === 'terrain' && go.meta.terrainSplat) {
        const layerIdx = engineRef.current.sculpt.paintLayerIndex;
        updateTerrainLayerTexture(go, layerIdx, texAsset);
        syncReactObjects();
        logConsole(
          `Texture "${texAsset.name}" assignée à la Couche ${layerIdx + 1} de "${go.name}"`,
          'ok'
        );
        return;
      }

      const tileX = go.meta.tileX || 1;
      const tileY = go.meta.tileY || 1;

      const clonedTex = texAsset.texture.clone();
      clonedTex.needsUpdate = true;
      clonedTex.wrapS = THREE.RepeatWrapping;
      clonedTex.wrapT = THREE.RepeatWrapping;
      clonedTex.repeat.set(tileX, tileY);
      clonedTex.colorSpace = THREE.SRGBColorSpace;

      if (
        slotIndex !== undefined &&
        go.object3D instanceof THREE.Mesh &&
        Array.isArray(go.object3D.material) &&
        go.object3D.material[slotIndex]
      ) {
        const m = go.object3D.material[slotIndex] as THREE.MeshStandardMaterial;
        m.map = clonedTex;
        if (m.color) m.color.setHex(0xffffff);
        m.userData.textureId = texAsset.id;
        m.userData.textureName = texAsset.name;
        m.needsUpdate = true;
        syncReactObjects();
        setTransformRevision((r) => r + 1);
        logConsole(
          `Texture "${texAsset.name}" assignée au slot ${slotIndex + 1} de "${go.name}"`,
          'ok'
        );
        return;
      }

      go.object3D.traverse((child) => {
        if (child instanceof THREE.Mesh && !child.userData.editorOnly) {
          const mats = Array.isArray(child.material) ? child.material : [child.material];
          mats.forEach((m) => {
            if (m) {
              m.map = clonedTex;
              if ('color' in m && m.color) m.color.setHex(0xffffff);
              m.userData.textureId = texAsset.id;
              m.userData.textureName = texAsset.name;
              m.needsUpdate = true;
            }
          });
        }
      });

      go.meta.textureId = texAsset.id;
      go.meta.textureName = texAsset.name;
      syncReactObjects();
      setTransformRevision((r) => r + 1);
      logConsole(`Texture "${texAsset.name}" assignée à "${go.name}"`, 'ok');
    },
    [logConsole, syncReactObjects]
  );

  const spawnModelIntoScene = useCallback(
    (mod: ModelAsset, position: THREE.Vector3, skipUndo = false): GameObjectData | null => {
      if (!skipUndo) {
        recordUndoBefore(`Placer modèle "${mod.name}"`);
      }
      const instance = mod.template.clone();
      instance.position.copy(position);

      // Deep-clone material(s) per mesh so every part & instance can be textured independently
      instance.traverse((c) => {
        if (c instanceof THREE.Mesh && c.material) {
          if (Array.isArray(c.material)) {
            c.material = c.material.map((m) => m.clone());
          } else {
            c.material = c.material.clone();
          }
        }
      });

      const baseName = mod.name.replace(/\.(fbx|obj)$/i, '');
      const rootGo = registerGameObject({
        name: baseName,
        type: 'model',
        object3D: instance,
        parentId: null,
        autoSelect: false,
        meta: { textureName: null, tileX: 1, tileY: 1, sourceFile: mod.name },
      });
      if (!rootGo) return null;

      // Count meshes inside this instance
      const hasMeshDescendant = (obj: THREE.Object3D): boolean => {
        if (obj instanceof THREE.Mesh && !obj.userData.editorOnly) return true;
        return obj.children.some((ch) => hasMeshDescendant(ch));
      };

      let partCount = 0;
      instance.traverse((c) => {
        if (c instanceof THREE.Mesh && !c.userData.editorOnly) partCount++;
      });

      if (partCount > 1) {
        const expandedIds: Record<number, boolean> = { [rootGo.id]: true };
        const fallbackCounter = { n: 1 };

        const registerSubParts = (container: THREE.Object3D, parentId: number) => {
          for (const child of container.children) {
            if (child.userData.editorOnly || !hasMeshDescendant(child)) continue;

            if (child instanceof THREE.Mesh) {
              const partName = child.name?.trim() || `${baseName}_Part_${fallbackCounter.n++}`;
              registerGameObject({
                name: partName,
                type: 'model',
                object3D: child,
                parentId,
                autoSelect: false,
                meta: { textureName: null, tileX: 1, tileY: 1, sourceFile: mod.name },
              });
            } else {
              // If this group is just the auto-wrapper around loadedGroup, descend cleanly
              if (child.userData.isModelContainer) {
                registerSubParts(child, parentId);
                continue;
              }
              const groupName = child.name?.trim() || `${baseName}_Group_${fallbackCounter.n++}`;
              const childGo = registerGameObject({
                name: groupName,
                type: 'model',
                object3D: child,
                parentId,
                autoSelect: false,
                meta: { textureName: null, tileX: 1, tileY: 1, sourceFile: mod.name },
              });
              if (childGo) {
                expandedIds[childGo.id] = true;
                registerSubParts(child, childGo.id);
              }
            }
          }
        };

        registerSubParts(instance, rootGo.id);
        setExpandedHierarchyIds((prev) => ({ ...prev, ...expandedIds }));
      }

      selectGameObject(rootGo.id);
      return rootGo;
    },
    [registerGameObject, selectGameObject]
  );

  const handleModelFiles = useCallback(
    async (files: FileList | File[], targetFolderId = engineRef.current.currentFolderId) => {
      const eng = engineRef.current;
      const fbxLoader = new FBXLoader();
      const objLoader = new OBJLoader();
      let importedCount = 0;

      const toStandardMaterial = (m: THREE.Material | undefined): THREE.MeshStandardMaterial => {
        if (!m) {
          return new THREE.MeshStandardMaterial({
            color: 0xd4d4d8,
            roughness: 0.6,
            metalness: 0.1,
          });
        }
        if (m instanceof THREE.MeshStandardMaterial) {
          return m;
        }
        const legacy = m as THREE.MeshPhongMaterial;
        return new THREE.MeshStandardMaterial({
          name: m.name || '',
          color: legacy.color ? legacy.color.clone() : new THREE.Color(0xd4d4d8),
          map: legacy.map || null,
          roughness: 0.6,
          metalness: 0.1,
        });
      };

      for (const file of Array.from(files)) {
        const ext = file.name.split('.').pop()?.toLowerCase();
        if (ext !== 'fbx' && ext !== 'obj') continue;

        try {
          let loadedGroup: THREE.Group;
          if (ext === 'fbx') {
            const buffer = await file.arrayBuffer();
            loadedGroup = fbxLoader.parse(buffer, '');
          } else {
            const text = await file.text();
            loadedGroup = objLoader.parse(text);
          }

          let partCount = 0;
          loadedGroup.traverse((child) => {
            if (child instanceof THREE.Mesh) {
              partCount++;
              child.castShadow = !eng.isSoftwareGl;
              child.receiveShadow = !eng.isSoftwareGl;
              if (Array.isArray(child.material)) {
                child.material = child.material.map((mat) => toStandardMaterial(mat));
              } else {
                child.material = toStandardMaterial(child.material);
              }
            }
          });

          const box = new THREE.Box3().setFromObject(loadedGroup);
          const size = new THREE.Vector3();
          box.getSize(size);
          const maxDim = Math.max(size.x, size.y, size.z);
          if (maxDim > 15 || (maxDim > 0 && maxDim < 0.2)) {
            const factor = 3.5 / maxDim;
            loadedGroup.scale.multiplyScalar(factor);
            logConsole(`Échelle auto-ajustée pour ${file.name} (facteur ${factor.toFixed(3)})`);
          }

          const boxAfter = new THREE.Box3().setFromObject(loadedGroup);
          const center = new THREE.Vector3();
          boxAfter.getCenter(center);
          loadedGroup.position.set(-center.x, -boxAfter.min.y, -center.z);
          loadedGroup.userData.isModelContainer = true;

          const root = new THREE.Group();
          root.add(loadedGroup);

          const modAsset: ModelAsset = {
            id: 'mod_' + Math.random().toString(36).slice(2, 9),
            name: file.name,
            ext: ext.toUpperCase(),
            template: root,
            folderId: targetFolderId,
            partCount,
          };
          eng.models.push(modAsset);
          setModels([...eng.models]);
          importedCount++;

          logConsole(
            `Modèle ${ext.toUpperCase()} importé dans les Assets : ${file.name}${
              partCount > 1 ? ` (${partCount} parties séparées)` : ''
            }`,
            'ok'
          );
        } catch (err) {
          logConsole(
            `Erreur import ${file.name} : ${err instanceof Error ? err.message : String(err)}`,
            'err'
          );
        }
      }

      if (importedCount > 0) {
        setBottomTab('assets');
      }
    },
    [logConsole]
  );

  const handleTextureFiles = useCallback(
    (
      files: FileList | File[],
      targetFolderId = engineRef.current.currentFolderId,
      autoAssignToObjectId?: number
    ) => {
      const eng = engineRef.current;
      for (const file of Array.from(files)) {
        if (!file.type.startsWith('image/')) continue;
        const reader = new FileReader();
        reader.onload = (ev) => {
          const url = String(ev.target?.result || '');
          const img = new Image();
          img.onload = () => {
            const tex = new THREE.Texture(img);
            tex.needsUpdate = true;
            tex.wrapS = THREE.RepeatWrapping;
            tex.wrapT = THREE.RepeatWrapping;
            tex.colorSpace = THREE.SRGBColorSpace;
            if (eng.renderer) {
              tex.anisotropy = Math.min(eng.renderer.capabilities.getMaxAnisotropy(), 4);
            }

            const texAsset: TextureAsset = {
              id: 'tex_' + Math.random().toString(36).slice(2, 9),
              name: file.name,
              url,
              texture: tex,
              folderId: targetFolderId,
            };
            eng.textures.push(texAsset);
            setTextures([...eng.textures]);
            setBottomTab('assets');
            logConsole(`Texture importée dans les Assets : ${file.name}`, 'ok');

            if (autoAssignToObjectId !== undefined) {
              const target = eng.gameObjects.find((g) => g.id === autoAssignToObjectId);
              if (target && ['mesh', 'terrain', 'model'].includes(target.type)) {
                assignTextureToGameObject(target, texAsset);
              }
            }
          };
          img.src = url;
        };
        reader.readAsDataURL(file);
      }
    },
    [assignTextureToGameObject, logConsole]
  );

  // Play / Stop
  const startGame = useCallback(() => {
    const eng = engineRef.current;
    const mainCamGo =
      eng.gameObjects.find((g) => g.type === 'camera' && g.meta.isMain && g.active) ||
      eng.gameObjects.find((g) => g.type === 'camera' && g.active);

    if (!mainCamGo) {
      logConsole('Aucune caméra active trouvée ! Ajoutez une caméra avant de lancer le jeu.', 'err');
      return;
    }

    eng.playState.snapshot = eng.gameObjects.map((g) => ({
      id: g.id,
      pos: g.object3D.position.clone(),
      rot: g.object3D.rotation.clone(),
      scl: g.object3D.scale.clone(),
    }));
    eng.playState.activeTriggers.clear();
    setActiveTriggerBanner(null);

    eng.isPlaying = true;
    eng.focusAnim.active = false;
    eng.playState.activeCameraId = mainCamGo.id;
    eng.sculpt.tool = 'none';
    eng.editingCollider = null;
    eng.colliderDrag = null;
    setEditingCollider(null);
    setSculptToolState('none');
    setIsPlaying(true);
    setPlayingCameraName(mainCamGo.name);

    const euler = new THREE.Euler().setFromQuaternion(mainCamGo.object3D.quaternion, 'YXZ');
    eng.playState.yaw = euler.y;
    eng.playState.pitch = euler.x;

    if (eng.editorOnlyGroup) eng.editorOnlyGroup.visible = false;
    if (eng.gizmoHelper) eng.gizmoHelper.visible = false;
    if (eng.terrainNeighborSlots) {
      eng.terrainNeighborSlots.root.visible = false;
      eng.terrainNeighborSlots.hoveredDir = null;
    }
    setHoveredNeighborDir(null);
    eng.transformControls?.detach();
    if (eng.orbitControls) eng.orbitControls.enabled = false;
    if (eng.renderer) eng.renderer.domElement.style.cursor = 'crosshair';

    eng.gameObjects.forEach((g) => {
      if (g.meta.visualGroup) g.meta.visualGroup.visible = false;
      disposeColliderVisualizers(g.object3D);
    });

    logConsole(`Jeu démarré sur la caméra "${mainCamGo.name}"`, 'ok');
  }, [logConsole]);

  const stopGame = useCallback(() => {
    const eng = engineRef.current;
    eng.isPlaying = false;
    eng.playState.keys = {};
    eng.playState.isLooking = false;
    eng.playState.activeTriggers.clear();
    setActiveTriggerBanner(null);
    setIsPlaying(false);

    eng.playState.snapshot.forEach((snap) => {
      const go = eng.gameObjects.find((g) => g.id === snap.id);
      if (go) {
        go.object3D.position.copy(snap.pos);
        go.object3D.rotation.copy(snap.rot);
        go.object3D.scale.copy(snap.scl);
      }
    });
    restoreFollowingSunLights(eng.gameObjects);

    if (eng.editorOnlyGroup) eng.editorOnlyGroup.visible = true;
    if (eng.gizmoHelper) eng.gizmoHelper.visible = true;
    if (eng.orbitControls) eng.orbitControls.enabled = true;

    setEditorTool(eng.editorTool);
    syncCameraEditorVisibility();
    refreshAllColliderVisualizers();
    if (eng.scene) {
      eng.outlineManager?.syncSelectionLayers(
        eng.scene,
        eng.gameObjects,
        eng.selectedIds,
        eng.selectedId
      );
    }
    setTransformRevision((r) => r + 1);
    logConsole('Jeu arrêté — retour en mode Éditeur');
  }, [logConsole, refreshAllColliderVisualizers, setEditorTool, syncCameraEditorVisibility]);

  const toggleRunStop = useCallback(() => {
    if (engineRef.current.isPlaying) stopGame();
    else startGame();
  }, [startGame, stopGame]);

  // Initialize Three.js WebGL Studio Scene once
  useEffect(() => {
    const mountEl = canvasMountRef.current;
    const wrapperEl = viewportWrapperRef.current;
    if (!mountEl || !wrapperEl) return;

    const eng = engineRef.current;
    const isSoftwareGl = detectSoftwareWebGL();
    eng.isSoftwareGl = isSoftwareGl;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch (err) {
      setWebglError(err instanceof Error ? err.message : 'WebGL indisponible');
      return;
    }

    // Keep the render buffer close to the display's CSS resolution to reduce GPU memory and fill-rate costs.
    renderer.setPixelRatio(1);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.outline = 'none';

    mountEl.innerHTML = '';
    mountEl.appendChild(renderer.domElement);
    eng.renderer = renderer;

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError('Contexte WebGL perdu. Restauration en cours...');
    };
    const onContextRestored = () => {
      setWebglError(null);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x181c24);
    scene.fog = new THREE.FogExp2(0x181c24, 0.008);
    eng.scene = scene;

    // Studio Environment Reflection (RoomEnvironment)
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTexture;
    pmrem.dispose();

    const editorCamera = new THREE.PerspectiveCamera(60, 1, 0.1, 1000);
    editorCamera.position.set(12, 9, 14);
    eng.editorCamera = editorCamera;

    const orthoCamera = new THREE.OrthographicCamera(-8, 8, 8, -8, 0.1, 1000);
    orthoCamera.position.set(12, 9, 14);
    eng.orthoCamera = orthoCamera;
    eng.activeEditorCamera = editorCamera;

    const orbitControls = new OrbitControls<THREE.PerspectiveCamera | THREE.OrthographicCamera>(
      editorCamera,
      renderer.domElement
    );
    orbitControls.enableDamping = !isSoftwareGl;
    orbitControls.dampingFactor = 0.08;
    orbitControls.screenSpacePanning = true;
    orbitControls.addEventListener('start', () => {
      eng.focusAnim.active = false;
    });
    orbitControls.addEventListener('change', () => {
      if (eng.focusAnim.active || !eng.activeAxisView) return;
      const cam = eng.activeEditorCamera || editorCamera;
      _dirVec.set(0, 0, -1).applyQuaternion(cam.quaternion);
      let expectedX = 0;
      let expectedY = 0;
      let expectedZ = 0;
      switch (eng.activeAxisView) {
        case '+x':
          expectedX = -1;
          break;
        case '-x':
          expectedX = 1;
          break;
        case '+y':
          expectedY = -1;
          break;
        case '-y':
          expectedY = 1;
          break;
        case '+z':
          expectedZ = -1;
          break;
        case '-z':
          expectedZ = 1;
          break;
      }
      const dot = _dirVec.x * expectedX + _dirVec.y * expectedY + _dirVec.z * expectedZ;
      if (dot < 0.999) {
        eng.activeAxisView = null;
        eng.lockedFaceAxis = null;
        setActiveAxisView(null);
        syncMouseButtonsForControls();
      }
    });
    eng.orbitControls = orbitControls;

    const transformControls = new TransformControls(editorCamera, renderer.domElement);
    const gizmoHelper = transformControls.getHelper();
    scene.add(gizmoHelper);
    eng.transformControls = transformControls;
    eng.gizmoHelper = gizmoHelper;

    transformControls.addEventListener('dragging-changed', (e) => {
      orbitControls.enabled = !e.value;
      if (e.value) {
        const hasTerrainSel = eng.selectedIds.some((sid) =>
          eng.gameObjects.some((g) => g.id === sid && g.type === 'terrain')
        );
        eng.pendingGizmoUndo = captureUndoSnapshot({
          label: 'Transformation Gizmo',
          gameObjects: eng.gameObjects,
          nextId: eng.nextId,
          selectedIds: eng.selectedIds,
          selectedId: eng.selectedId,
          includeTerrainHeights: hasTerrainSel,
        });
      } else if (eng.pendingGizmoUndo) {
        const selTerrain =
          eng.selectedIds.length === 1
            ? eng.gameObjects.find((g) => g.id === eng.selectedId && g.type === 'terrain')
            : null;
        if (selTerrain) {
          const prevItem = eng.pendingGizmoUndo.items.find((it) => it.id === selTerrain.id);
          if (
            prevItem &&
            Math.abs(prevItem.position.y - selTerrain.object3D.position.y) > 1e-4
          ) {
            stitchNeighborsToModifiedTerrain(selTerrain, eng.gameObjects);
            refreshAllColliderVisualizers();
          }
          syncTerrainNeighborVisuals();
        }
        pushUndoSnapshot(eng.pendingGizmoUndo);
        eng.pendingGizmoUndo = null;
      }
    });
    transformControls.addEventListener('objectChange', () => {
      setTransformRevision((r) => r + 1);
    });

    const editorOnlyGroup = new THREE.Group();
    scene.add(editorOnlyGroup);
    eng.editorOnlyGroup = editorOnlyGroup;

    const outlineManager = new SelectionOutlineManager(editorOnlyGroup);
    eng.outlineManager = outlineManager;

    const gridHelper = new THREE.GridHelper(60, 60, 0x4b5563, 0x2c313b);
    editorOnlyGroup.add(gridHelper);

    // 3D Drop placement ring indicator
    const dropRingGeo = new THREE.RingGeometry(0.45, 0.65, 28);
    dropRingGeo.rotateX(-Math.PI / 2);
    const dropRingMat = new THREE.MeshBasicMaterial({
      color: 0x3b82f6,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      depthTest: false,
    });
    const dropPreviewMesh = new THREE.Mesh(dropRingGeo, dropRingMat);
    dropPreviewMesh.visible = false;
    dropPreviewMesh.userData.editorOnly = true;
    editorOnlyGroup.add(dropPreviewMesh);
    eng.dropPreviewMesh = dropPreviewMesh;

    // 3D Precision Multi-Shape Terrain Brush Reticle (outer border, inner hardness falloff, center crosshair)
    const brushGroup = new THREE.Group();
    brushGroup.visible = false;
    brushGroup.userData.editorOnly = true;

    const initialPts = buildUnitBrushOutlinePoints('smooth_circle');
    const outerGeo = new THREE.BufferGeometry().setFromPoints(initialPts);
    const outerMat = new THREE.LineBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.95,
      depthTest: false,
    });
    const outerLine = new THREE.LineLoop(outerGeo, outerMat);
    outerLine.userData.editorOnly = true;
    outerLine.renderOrder = 999;

    const innerGeo = new THREE.BufferGeometry().setFromPoints(initialPts);
    const innerMat = new THREE.LineBasicMaterial({
      color: 0xfde68a,
      transparent: true,
      opacity: 0.55,
      depthTest: false,
    });
    const innerLine = new THREE.LineLoop(innerGeo, innerMat);
    innerLine.userData.editorOnly = true;
    innerLine.renderOrder = 999;

    const crossGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-0.22, 0, 0),
      new THREE.Vector3(0.22, 0, 0),
      new THREE.Vector3(0, 0, -0.22),
      new THREE.Vector3(0, 0, 0.22),
    ]);
    const crossMat = new THREE.LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.9,
      depthTest: false,
    });
    const cross = new THREE.LineSegments(crossGeo, crossMat);
    cross.userData.editorOnly = true;
    cross.renderOrder = 999;

    brushGroup.add(outerLine, innerLine, cross);
    editorOnlyGroup.add(brushGroup);
    eng.terrainBrushGroup = {
      group: brushGroup,
      outerLine,
      innerLine,
      cross,
      currentShape: 'smooth_circle',
    };

    const syncTerrainBrushPreviewShape = (shape: TerrainBrushShape) => {
      const tb = eng.terrainBrushGroup;
      if (!tb || tb.currentShape === shape) return;
      const pts = buildUnitBrushOutlinePoints(shape);
      tb.outerLine.geometry.dispose();
      tb.innerLine.geometry.dispose();
      tb.outerLine.geometry = new THREE.BufferGeometry().setFromPoints(pts);
      tb.innerLine.geometry = new THREE.BufferGeometry().setFromPoints(pts);
      tb.currentShape = shape;
    };

    // Unity-style '+' Neighbor Terrain Expansion Gizmo Slots (North, South, East, West)
    const neighborRoot = new THREE.Group();
    neighborRoot.visible = false;
    neighborRoot.userData.editorOnly = true;
    editorOnlyGroup.add(neighborRoot);

    const makeNeighborSlot = (dir: TerrainNeighborDirection) => {
      const group = new THREE.Group();
      group.userData.editorOnly = true;

      const planeGeo = new THREE.PlaneGeometry(1, 1);
      planeGeo.rotateX(-Math.PI / 2);
      const planeMat = new THREE.MeshBasicMaterial({
        color: 0x10b981,
        transparent: true,
        opacity: 0.14,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const hitPlane = new THREE.Mesh(planeGeo, planeMat);
      hitPlane.userData.editorOnly = true;
      hitPlane.userData.neighborDir = dir;
      hitPlane.renderOrder = 997;

      const borderGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-0.5, 0.02, -0.5),
        new THREE.Vector3(0.5, 0.02, -0.5),
        new THREE.Vector3(0.5, 0.02, 0.5),
        new THREE.Vector3(-0.5, 0.02, 0.5),
      ]);
      const borderMat = new THREE.LineBasicMaterial({
        color: 0x34d399,
        transparent: true,
        opacity: 0.9,
        depthTest: false,
      });
      const border = new THREE.LineLoop(borderGeo, borderMat);
      border.userData.editorOnly = true;
      border.renderOrder = 998;

      const plusGroup = new THREE.Group();
      plusGroup.position.y = 0.08;
      plusGroup.userData.editorOnly = true;

      const ringPts: THREE.Vector3[] = [];
      for (let i = 0; i < 36; i++) {
        const a = (i / 36) * Math.PI * 2;
        ringPts.push(new THREE.Vector3(Math.cos(a) * 0.9, 0, Math.sin(a) * 0.9));
      }
      const ring = new THREE.LineLoop(
        new THREE.BufferGeometry().setFromPoints(ringPts),
        new THREE.LineBasicMaterial({
          color: 0x6ee7b7,
          transparent: true,
          opacity: 0.95,
          depthTest: false,
        })
      );
      ring.userData.editorOnly = true;
      ring.renderOrder = 1000;

      const barHGeo = new THREE.PlaneGeometry(1.15, 0.28);
      barHGeo.rotateX(-Math.PI / 2);
      const barH = new THREE.Mesh(
        barHGeo,
        new THREE.MeshBasicMaterial({
          color: 0x6ee7b7,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.95,
          depthTest: false,
        })
      );
      barH.userData.editorOnly = true;
      barH.userData.neighborDir = dir;
      barH.renderOrder = 1001;

      const barVGeo = new THREE.PlaneGeometry(0.28, 1.15);
      barVGeo.rotateX(-Math.PI / 2);
      const barV = new THREE.Mesh(
        barVGeo,
        new THREE.MeshBasicMaterial({
          color: 0x6ee7b7,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.95,
          depthTest: false,
        })
      );
      barV.userData.editorOnly = true;
      barV.userData.neighborDir = dir;
      barV.renderOrder = 1001;

      plusGroup.add(ring, barH, barV);
      group.add(hitPlane, border, plusGroup);
      neighborRoot.add(group);
      return { group, hitPlane, border, plusGroup, ring, barH, barV };
    };

    eng.terrainNeighborSlots = {
      root: neighborRoot,
      slots: {
        north: makeNeighborSlot('north'),
        south: makeNeighborSlot('south'),
        east: makeNeighborSlot('east'),
        west: makeNeighborSlot('west'),
      },
      hoveredDir: null,
    };

    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x3f3f46, 0.65);
    scene.add(hemiLight);
    eng.hemiLight = hemiLight;
    const volumeRuntime = new VolumeProfileRuntime(renderer, scene, hemiLight);

    // Built-in textures
    const maxAniso = Math.min(renderer.capabilities.getMaxAnisotropy(), 4);
    const initialTex = createBuiltInTextures(maxAniso);
    eng.textures = initialTex;
    setTextures(initialTex);

    // Starter scene (Main Camera created before Cube so Cube is selected and Camera starts hidden in Edit mode)
    eng.suppressUndo = true;
    createDirectionalLight();
    createTerrain();
    createGameCamera(new THREE.Vector3(0, 4, 12), true);
    createPrimitive('cube');
    eng.suppressUndo = false;
    outlineManager.syncSelectionLayers(
      scene,
      eng.gameObjects,
      eng.selectedIds,
      eng.selectedId
    );

    if (!isSoftwareGl) {
      renderer.compile(scene, editorCamera);
    }

    // Resize observer
    const handleResize = () => {
      const w = wrapperEl.clientWidth;
      const h = wrapperEl.clientHeight;
      if (w === 0 || h === 0) return;

      renderer.setSize(w, h, false);
      editorCamera.aspect = w / h;
      editorCamera.updateProjectionMatrix();
      updateOrthoCameraProjection();

      eng.gameObjects.forEach((g) => {
        if (g.type === 'camera' && g.object3D instanceof THREE.PerspectiveCamera) {
          g.object3D.aspect = w / h;
          g.object3D.updateProjectionMatrix();
        }
      });
    };
    handleResize();
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(wrapperEl);

    // Terrain brush raycast helper (sculpt, set_height, flatten, multi-texture paint, live precision reticle)
    const updateTerrainBrushCursor = (
      clientX: number,
      clientY: number
    ): {
      go: GameObjectData;
      hit: THREE.Intersection;
      localHit: THREE.Vector3;
    } | null => {
      const selectedGo = eng.gameObjects.find((g) => g.id === eng.selectedId);
      if (
        !selectedGo ||
        selectedGo.type !== 'terrain' ||
        eng.sculpt.tool === 'none' ||
        eng.sculpt.tool === 'neighbor' ||
        eng.isPlaying
      ) {
        if (eng.terrainBrushGroup) eng.terrainBrushGroup.group.visible = false;
        return null;
      }

      const rect = renderer.domElement.getBoundingClientRect();
      _pointerNDC.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      _pointerNDC.y = -((clientY - rect.top) / rect.height) * 2 + 1;

      _raycaster.setFromCamera(_pointerNDC, eng.activeEditorCamera || editorCamera);
      const cluster = getConnectedTerrainCluster(selectedGo, eng.gameObjects);
      const rayTargets =
        cluster.length > 0
          ? cluster.map((t) => t.object3D)
          : [selectedGo.object3D];
      const hits = _raycaster.intersectObjects(rayTargets, false);
      if (hits.length === 0) {
        if (eng.terrainBrushGroup) eng.terrainBrushGroup.group.visible = false;
        return null;
      }

      const hit = hits[0];
      const go = cluster.find((t) => t.object3D === hit.object) || selectedGo;
      const localHit = go.object3D.worldToLocal(hit.point.clone());

      const tb = eng.terrainBrushGroup;
      if (tb) {
        syncTerrainBrushPreviewShape(eng.sculpt.brushShape);
        tb.group.visible = true;
        tb.group.position.set(hit.point.x, hit.point.y + 0.05, hit.point.z);
        tb.group.scale.set(eng.sculpt.radius, 1, eng.sculpt.radius);
        tb.group.rotation.set(0, THREE.MathUtils.degToRad(-eng.sculpt.brushAngle), 0);

        const effHardness =
          eng.sculpt.brushShape === 'hard_circle'
            ? Math.max(eng.sculpt.brushHardness, 0.88)
            : eng.sculpt.brushHardness;
        const innerScale = THREE.MathUtils.clamp(effHardness, 0.04, 0.98);
        tb.innerLine.scale.set(innerScale, 1, innerScale);
        tb.innerLine.visible = effHardness > 0.03;

        const crossNormScale = THREE.MathUtils.clamp(0.45 / Math.max(0.2, eng.sculpt.radius), 0.08, 1.2);
        tb.cross.scale.set(crossNormScale, 1, crossNormScale);

        const isPrecisionColor =
          eng.sculpt.tool === 'paint' ||
          eng.sculpt.tool === 'set_height' ||
          eng.sculpt.tool === 'flatten';
        (tb.outerLine.material as THREE.LineBasicMaterial).color.setHex(
          isPrecisionColor ? 0x38bdf8 : 0xf59e0b
        );
        (tb.innerLine.material as THREE.LineBasicMaterial).color.setHex(
          isPrecisionColor ? 0xbae6fd : 0xfde68a
        );
      }

      return { go, hit, localHit };
    };

    const applyTerrainBrushAt = (
      clientX: number,
      clientY: number,
      shiftKey: boolean
    ) => {
      const res = updateTerrainBrushCursor(clientX, clientY);
      if (!res) return;
      const { go, hit } = res;
      const {
        radius,
        strength,
        tool,
        targetHeight,
        flattenSampleY,
        brushShape: shape,
        brushHardness: hardness,
        brushAngle: angle,
        paintLayerIndex: layerIdx,
      } = eng.sculpt;

      const cluster = getConnectedTerrainCluster(go, eng.gameObjects);
      const searchPool = cluster.length > 0 ? cluster : eng.gameObjects;
      const affectedTerrains = getTerrainsTouchingBrush(
        go,
        hit.point,
        radius,
        searchPool
      );

      if (tool === 'paint') {
        for (const t of affectedTerrains) {
          const tLocal = t.object3D.worldToLocal(hit.point.clone());
          const w = t.meta.width ?? 40;
          const d = t.meta.depth ?? 40;
          const uv = new THREE.Vector2(tLocal.x / w + 0.5, 0.5 - tLocal.z / d);
          paintTerrainSplatmap(t, uv, radius, strength, layerIdx, shape, hardness, angle);
        }
        if (affectedTerrains.length > 1) {
          syncSharedTerrainSplatSeams(affectedTerrains);
        }
        return;
      }

      let effectiveTool: SculptTool = tool;
      if (shiftKey && (tool === 'raise' || tool === 'lower')) {
        effectiveTool = tool === 'raise' ? 'lower' : 'raise';
      }

      const overrideWorldAvgY =
        effectiveTool === 'smooth' && affectedTerrains.length > 1
          ? computeMultiTerrainSmoothAverage(
              affectedTerrains,
              hit.point,
              radius,
              shape,
              hardness,
              angle
            )
          : null;

      for (const t of affectedTerrains) {
        const tLocalHit = t.object3D.worldToLocal(hit.point.clone());
        const sy = Math.abs(t.object3D.scale.y) > 1e-4 ? t.object3D.scale.y : 1;
        const tDesiredHeight =
          effectiveTool === 'flatten'
            ? (flattenSampleY - t.object3D.position.y) / sy
            : (targetHeight - t.object3D.position.y) / sy;

        sculptTerrainVertices(
          t,
          tLocalHit,
          effectiveTool,
          radius,
          strength,
          tDesiredHeight,
          shape,
          hardness,
          angle,
          overrideWorldAvgY
        );
      }

      if (cluster.length > 1) {
        const seamSet = new Set<GameObjectData>(affectedTerrains);
        for (const t of affectedTerrains) {
          const nbs = getOccupiedTerrainNeighbors(t, searchPool);
          for (const d of TERRAIN_NEIGHBOR_DIRS) {
            const nb = nbs[d.dir];
            if (nb && nb.active) seamSet.add(nb);
          }
        }
        if (seamSet.size > 1) {
          syncSharedTerrainSeams(Array.from(seamSet));
        }
      }
    };

    // Blender-style 'S' Scale helpers
    const updateBlenderScale = (
      clientX: number,
      clientY: number,
      shiftKey: boolean,
      ctrlKey: boolean
    ) => {
      const bs = eng.blenderScale;
      if (!bs) return;
      const rect = renderer.domElement.getBoundingClientRect();
      const mouseX = clientX - rect.left;
      const mouseY = clientY - rect.top;
      bs.lastClientX = clientX;
      bs.lastClientY = clientY;

      const curDist = Math.hypot(mouseX - bs.screenCenter.x, mouseY - bs.screenCenter.y);
      const baseDist = Math.max(bs.startDist, 90);
      const sensitivity = shiftKey ? 0.25 : 1.0;
      let factor = 1 + ((curDist - bs.startDist) / baseDist) * sensitivity;
      if (ctrlKey) {
        factor = Math.round(factor * 10) / 10;
      }
      factor = THREE.MathUtils.clamp(factor, 0.02, 25);
      bs.factor = factor;

      const sx = bs.axis === 'all' || bs.axis === 'x' ? factor : 1;
      const sy = bs.axis === 'all' || bs.axis === 'y' ? factor : 1;
      const sz = bs.axis === 'all' || bs.axis === 'z' ? factor : 1;

      for (const item of bs.items) {
        item.go.object3D.scale.set(
          Math.max(0.01, item.startScale.x * sx),
          Math.max(0.01, item.startScale.y * sy),
          Math.max(0.01, item.startScale.z * sz)
        );
        if (bs.items.length > 1 && !item.go.parentId) {
          const dx = item.startPos.x - bs.worldPivot.x;
          const dy = item.startPos.y - bs.worldPivot.y;
          const dz = item.startPos.z - bs.worldPivot.z;
          item.go.object3D.position.set(
            bs.worldPivot.x + dx * sx,
            bs.worldPivot.y + dy * sy,
            bs.worldPivot.z + dz * sz
          );
        }
      }

      refreshAllColliderVisualizers();
      setTransformRevision((r) => r + 1);
      setBlenderScaleHud({
        factor,
        axis: bs.axis,
        centerX: bs.screenCenter.x,
        centerY: bs.screenCenter.y,
        mouseX,
        mouseY,
      });
    };

    const restoreGizmoAfterBlenderScale = () => {
      orbitControls.enabled = true;
      renderer.domElement.style.cursor = eng.editorTool === 'hand' ? 'grab' : 'default';
      if (
        !eng.isPlaying &&
        eng.editorTool !== 'hand' &&
        eng.sculpt.tool === 'none' &&
        eng.selectedIds.length === 1
      ) {
        const sel = eng.gameObjects.find((g) => g.id === eng.selectedId);
        const isEditingThis = Boolean(
          sel && eng.editingCollider && eng.editingCollider.goId === sel.id
        );
        if (sel && !isEditingThis) {
          transformControls.attach(sel.object3D);
        }
      }
    };

    const confirmBlenderScale = () => {
      const bs = eng.blenderScale;
      if (!bs) return;
      pushUndoSnapshot(bs.undoSnap);
      const finalFactor = bs.factor;
      eng.blenderScale = null;
      setBlenderScaleHud(null);
      restoreGizmoAfterBlenderScale();
      logConsole(`Échelle appliquée (×${finalFactor.toFixed(2)})`, 'ok');
    };

    const cancelBlenderScale = () => {
      const bs = eng.blenderScale;
      if (!bs) return;
      for (const item of bs.items) {
        item.go.object3D.scale.copy(item.startScale);
        item.go.object3D.position.copy(item.startPos);
      }
      eng.blenderScale = null;
      setBlenderScaleHud(null);
      refreshAllColliderVisualizers();
      setTransformRevision((r) => r + 1);
      restoreGizmoAfterBlenderScale();
    };

    const startBlenderScale = () => {
      if (eng.isPlaying || eng.blenderScale || eng.sculpt.tool !== 'none') return;
      if (eng.selectedIds.length === 0) return;

      const selectedSet = new Set(eng.selectedIds);
      const targets = eng.gameObjects.filter((g) => {
        if (!selectedSet.has(g.id)) return false;
        let pid = g.parentId ?? null;
        while (pid) {
          if (selectedSet.has(pid)) return false;
          const p = eng.gameObjects.find((x) => x.id === pid);
          pid = p?.parentId ?? null;
        }
        return true;
      });
      if (targets.length === 0) return;

      const undoSnap = captureUndoSnapshot({
        label: 'Échelle (S)',
        gameObjects: eng.gameObjects,
        nextId: eng.nextId,
        selectedIds: eng.selectedIds,
        selectedId: eng.selectedId,
      });

      const worldPivot = new THREE.Vector3();
      const tmpWorld = new THREE.Vector3();
      targets.forEach((g) => {
        g.object3D.updateMatrixWorld(true);
        g.object3D.getWorldPosition(tmpWorld);
        worldPivot.add(tmpWorld);
      });
      worldPivot.divideScalar(targets.length);

      const rect = renderer.domElement.getBoundingClientRect();
      const activeCam = eng.activeEditorCamera || editorCamera;
      const proj = worldPivot.clone().project(activeCam);
      const centerX = (proj.x + 1) * 0.5 * rect.width;
      const centerY = (-proj.y + 1) * 0.5 * rect.height;

      const clientX = eng.lastPointerPos ? eng.lastPointerPos.x : rect.left + centerX + 120;
      const clientY = eng.lastPointerPos ? eng.lastPointerPos.y : rect.top + centerY;
      const mouseX = clientX - rect.left;
      const mouseY = clientY - rect.top;
      const startDist = Math.hypot(mouseX - centerX, mouseY - centerY);

      transformControls.detach();
      orbitControls.enabled = false;
      renderer.domElement.style.cursor = 'nesw-resize';

      eng.blenderScale = {
        items: targets.map((go) => ({
          go,
          startScale: go.object3D.scale.clone(),
          startPos: go.object3D.position.clone(),
        })),
        worldPivot,
        screenCenter: { x: centerX, y: centerY },
        startDist,
        axis: 'all',
        factor: 1,
        undoSnap,
        lastClientX: clientX,
        lastClientY: clientY,
      };

      updateBlenderScale(clientX, clientY, false, false);
    };

    const performUndo = () => {
      if (eng.blenderScale) {
        cancelBlenderScale();
        return;
      }
      const snap = eng.undoStack.pop();
      if (!snap || !eng.scene) return;
      const redoSnap = captureUndoSnapshot({
        label: snap.label,
        gameObjects: eng.gameObjects,
        nextId: eng.nextId,
        selectedIds: eng.selectedIds,
        selectedId: eng.selectedId,
        includeTerrainHeights: snap.hasTerrainHeights,
        includeTerrainSplat: snap.hasTerrainSplat,
      });
      eng.redoStack.push(redoSnap);

      eng.gameObjects = restoreUndoSnapshot({
        snap,
        scene: eng.scene,
        editorOnlyGroup: eng.editorOnlyGroup,
        currentGameObjects: eng.gameObjects,
        disposeVisualizers: disposeColliderVisualizers,
      });
      eng.nextId = snap.nextId;
      eng.editingCollider = null;
      eng.colliderDrag = null;
      setEditingCollider(null);
      syncReactObjects();
      applySelectionState(snap.selectedIds, snap.selectedId);
      syncCameraEditorVisibility();
      refreshAllColliderVisualizers();
      setTransformRevision((r) => r + 1);
      syncUndoFlags();
      logConsole(`Annulé (Ctrl+Z) : ${snap.label}`);
    };

    const performRedo = () => {
      if (eng.blenderScale) return;
      const snap = eng.redoStack.pop();
      if (!snap || !eng.scene) return;
      const undoSnap = captureUndoSnapshot({
        label: snap.label,
        gameObjects: eng.gameObjects,
        nextId: eng.nextId,
        selectedIds: eng.selectedIds,
        selectedId: eng.selectedId,
        includeTerrainHeights: snap.hasTerrainHeights,
        includeTerrainSplat: snap.hasTerrainSplat,
      });
      eng.undoStack.push(undoSnap);

      eng.gameObjects = restoreUndoSnapshot({
        snap,
        scene: eng.scene,
        editorOnlyGroup: eng.editorOnlyGroup,
        currentGameObjects: eng.gameObjects,
        disposeVisualizers: disposeColliderVisualizers,
      });
      eng.nextId = snap.nextId;
      eng.editingCollider = null;
      eng.colliderDrag = null;
      setEditingCollider(null);
      syncReactObjects();
      applySelectionState(snap.selectedIds, snap.selectedId);
      syncCameraEditorVisibility();
      refreshAllColliderVisualizers();
      setTransformRevision((r) => r + 1);
      syncUndoFlags();
      logConsole(`Rétabli : ${snap.label}`);
    };

    // Pointer Events
    let pointerDownPos = { x: 0, y: 0 };

    const onContextMenu = (e: MouseEvent) => {
      if (eng.suppressNextContextMenu || eng.blenderScale) {
        e.preventDefault();
        eng.suppressNextContextMenu = false;
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
      eng.lastPointerPos = { x: e.clientX, y: e.clientY };

      if (eng.isPlaying) {
        eng.playState.isLooking = true;
        return;
      }

      if (eng.blenderScale) {
        if (e.button === 0) {
          confirmBlenderScale();
        } else if (e.button === 2) {
          eng.suppressNextContextMenu = true;
          cancelBlenderScale();
        }
        return;
      }

      if (e.button === 0 && eng.editingCollider && eng.showColliders) {
        const editGo = eng.gameObjects.find((g) => g.id === eng.editingCollider?.goId);
        if (editGo) {
          const handleMeshes = collectColliderHandleMeshes(editGo.object3D);
          if (handleMeshes.length > 0) {
            const rect = renderer.domElement.getBoundingClientRect();
            _pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
            _pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
            const activeCam = eng.activeEditorCamera || editorCamera;
            _raycaster.setFromCamera(_pointerNDC, activeCam);
            const handleHits = _raycaster.intersectObjects(handleMeshes, false);
            if (handleHits.length > 0) {
              const hitHandle = handleHits[0].object as THREE.Mesh;
              const hData = hitHandle.userData.colliderHandle as ColliderHandleData | undefined;
              const comp = editGo.components.find(
                (c) => c.kind === 'box_collider' && c.id === hData?.componentId
              );
              if (hData && comp && comp.kind === 'box_collider') {
                eng.pendingColliderUndo = captureUndoSnapshot({
                  label: 'Redimensionner Box Collider',
                  gameObjects: eng.gameObjects,
                  nextId: eng.nextId,
                  selectedIds: eng.selectedIds,
                  selectedId: eng.selectedId,
                });
                editGo.object3D.updateMatrixWorld(true);
                const bx = new THREE.Vector3();
                const by = new THREE.Vector3();
                const bz = new THREE.Vector3();
                editGo.object3D.matrixWorld.extractBasis(bx, by, bz);
                const rawAxis = hData.axis === 'x' ? bx : hData.axis === 'y' ? by : bz;
                const axisWorldScale = Math.max(rawAxis.length(), 1e-4);
                const worldDir = rawAxis
                  .clone()
                  .divideScalar(axisWorldScale)
                  .multiplyScalar(hData.sign);

                const handleWorldPos = new THREE.Vector3();
                hitHandle.getWorldPosition(handleWorldPos);
                const toCam = activeCam.position.clone().sub(handleWorldPos);
                const tangent = new THREE.Vector3().crossVectors(worldDir, toCam);
                if (tangent.lengthSq() < 1e-6) {
                  const fallback =
                    Math.abs(worldDir.y) < 0.9
                      ? new THREE.Vector3(0, 1, 0)
                      : new THREE.Vector3(1, 0, 0);
                  tangent.crossVectors(worldDir, fallback);
                }
                const planeNormal = new THREE.Vector3().crossVectors(tangent, worldDir).normalize();
                const dragPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(
                  planeNormal,
                  handleWorldPos
                );
                const startPlaneHit = new THREE.Vector3();
                if (!_raycaster.ray.intersectPlane(dragPlane, startPlaneHit)) {
                  startPlaneHit.copy(handleWorldPos);
                }

                eng.colliderDrag = {
                  goId: editGo.id,
                  componentId: comp.id,
                  axis: hData.axis,
                  sign: hData.sign,
                  plane: dragPlane,
                  startPlaneHit,
                  startCenter: { ...comp.center },
                  startSize: { ...comp.size },
                  worldDir,
                  axisWorldScale,
                };
                eng.colliderDragOccurred = true;
                orbitControls.enabled = false;
                renderer.domElement.style.cursor = 'grabbing';
                return;
              }
            }
          }
        }
      }

      if (eng.editorTool === 'hand' && e.button === 0) {
        renderer.domElement.style.cursor = 'grabbing';
        return;
      }

      if (e.button === 0 && eng.sculpt.tool === 'neighbor') {
        const ns = eng.terrainNeighborSlots;
        const sel = eng.gameObjects.find((g) => g.id === eng.selectedId);
        if (ns && ns.root.visible && sel && sel.type === 'terrain') {
          const hitTargets: THREE.Object3D[] = [];
          for (const d of TERRAIN_NEIGHBOR_DIRS) {
            const slot = ns.slots[d.dir];
            if (slot.group.visible) {
              hitTargets.push(slot.hitPlane, slot.barH, slot.barV);
            }
          }
          if (hitTargets.length > 0) {
            const rect = renderer.domElement.getBoundingClientRect();
            _pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
            _pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
            _raycaster.setFromCamera(_pointerNDC, eng.activeEditorCamera || editorCamera);
            const hits = _raycaster.intersectObjects(hitTargets, false);
            if (hits.length > 0) {
              const dir = hits[0].object.userData.neighborDir as
                | TerrainNeighborDirection
                | undefined;
              if (dir) {
                eng.neighborClickLock = true;
                orbitControls.enabled = false;
                createNeighborTerrain(sel.id, dir);
                return;
              }
            }
          }
        }
      }

      if (e.button === 0 && eng.sculpt.tool !== 'none' && eng.sculpt.tool !== 'neighbor') {
        if (eng.sculpt.tool === 'set_height' && (e.ctrlKey || e.metaKey)) {
          const sampled = updateTerrainBrushCursor(e.clientX, e.clientY);
          if (sampled) {
            const hVal = Number(sampled.hit.point.y.toFixed(2));
            eng.sculpt.targetHeight = hVal;
            setSculptTargetHeight(hVal);
            logConsole(`Hauteur terrain échantillonnée : Y = ${hVal}`, 'ok');
          }
          return;
        }
        if (eng.sculpt.tool === 'flatten') {
          const sampled = updateTerrainBrushCursor(e.clientX, e.clientY);
          if (sampled) {
            eng.sculpt.flattenSampleY = sampled.hit.point.y;
          }
        }
        eng.pendingSculptUndo = captureUndoSnapshot({
          label: eng.sculpt.tool === 'paint' ? 'Peinture Terrain' : 'Sculpture Terrain',
          gameObjects: eng.gameObjects,
          nextId: eng.nextId,
          selectedIds: eng.selectedIds,
          selectedId: eng.selectedId,
          includeTerrainHeights: eng.sculpt.tool !== 'paint',
          includeTerrainSplat: eng.sculpt.tool === 'paint',
        });
        eng.sculpt.active = true;
        orbitControls.enabled = false;
        applyTerrainBrushAt(e.clientX, e.clientY, e.shiftKey);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      eng.lastPointerPos = { x: e.clientX, y: e.clientY };

      if (eng.isPlaying && eng.playState.isLooking) {
        eng.playState.yaw -= e.movementX * 0.003;
        eng.playState.pitch = THREE.MathUtils.clamp(
          eng.playState.pitch - e.movementY * 0.003,
          -Math.PI / 2 + 0.05,
          Math.PI / 2 - 0.05
        );
        return;
      }

      if (!eng.isPlaying && eng.blenderScale) {
        updateBlenderScale(e.clientX, e.clientY, e.shiftKey, e.ctrlKey || e.metaKey);
        return;
      }

      if (!eng.isPlaying && eng.colliderDrag) {
        const drag = eng.colliderDrag;
        const rect = renderer.domElement.getBoundingClientRect();
        _pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        _pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        _raycaster.setFromCamera(_pointerNDC, eng.activeEditorCamera || editorCamera);
        if (_raycaster.ray.intersectPlane(drag.plane, _colliderDragHit)) {
          const deltaWorld = _colliderDeltaVec
            .copy(_colliderDragHit)
            .sub(drag.startPlaneHit)
            .dot(drag.worldDir);
          const localDelta = deltaWorld / drag.axisWorldScale;
          const axisKey = drag.axis;

          const nextSize: Vec3Value = { ...drag.startSize };
          const nextCenter: Vec3Value = { ...drag.startCenter };

          if (e.shiftKey) {
            nextSize[axisKey] = Math.max(
              0.05,
              Number((drag.startSize[axisKey] + localDelta * 2).toFixed(3))
            );
          } else {
            const clampedSize = Math.max(
              0.05,
              Number((drag.startSize[axisKey] + localDelta).toFixed(3))
            );
            const actualDelta = clampedSize - drag.startSize[axisKey];
            nextSize[axisKey] = clampedSize;
            nextCenter[axisKey] = Number(
              (drag.startCenter[axisKey] + drag.sign * actualDelta * 0.5).toFixed(3)
            );
          }

          const editGo = eng.gameObjects.find((g) => g.id === drag.goId);
          if (editGo) {
            editGo.components = editGo.components.map((c) =>
              c.id === drag.componentId && c.kind === 'box_collider'
                ? { ...c, center: nextCenter, size: nextSize }
                : c
            );
            refreshAllColliderVisualizers();
            syncReactObjects();
          }
        }
        return;
      }

      if (!eng.isPlaying && eng.editingCollider && eng.showColliders) {
        const editGo = eng.gameObjects.find((g) => g.id === eng.editingCollider?.goId);
        if (editGo) {
          const handleMeshes = collectColliderHandleMeshes(editGo.object3D);
          if (handleMeshes.length > 0) {
            const rect = renderer.domElement.getBoundingClientRect();
            _pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
            _pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
            _raycaster.setFromCamera(_pointerNDC, eng.activeEditorCamera || editorCamera);
            const hits = _raycaster.intersectObjects(handleMeshes, false);
            const hitObj = hits.length > 0 ? hits[0].object : null;
            handleMeshes.forEach((hm) => {
              const mat = hm.material as THREE.MeshBasicMaterial;
              mat.color.setHex(hm === hitObj ? 0xfde047 : 0xa3e635);
            });
            renderer.domElement.style.cursor = hitObj
              ? 'grab'
              : eng.editorTool === 'hand'
              ? 'grab'
              : 'default';
          }
        }
      }

      if (!eng.isPlaying && eng.sculpt.tool === 'neighbor') {
        if (eng.terrainBrushGroup) eng.terrainBrushGroup.group.visible = false;
        const ns = eng.terrainNeighborSlots;
        if (ns && ns.root.visible) {
          const hitTargets: THREE.Object3D[] = [];
          for (const d of TERRAIN_NEIGHBOR_DIRS) {
            const slot = ns.slots[d.dir];
            if (slot.group.visible) hitTargets.push(slot.hitPlane, slot.barH, slot.barV);
          }
          let nextHover: TerrainNeighborDirection | null = null;
          if (hitTargets.length > 0) {
            const rect = renderer.domElement.getBoundingClientRect();
            _pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
            _pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
            _raycaster.setFromCamera(_pointerNDC, eng.activeEditorCamera || editorCamera);
            const hits = _raycaster.intersectObjects(hitTargets, false);
            if (hits.length > 0) {
              nextHover =
                (hits[0].object.userData.neighborDir as TerrainNeighborDirection | undefined) ??
                null;
            }
          }
          if (ns.hoveredDir !== nextHover) {
            ns.hoveredDir = nextHover;
            setHoveredNeighborDir(nextHover);
            syncTerrainNeighborVisuals();
          }
          renderer.domElement.style.cursor = nextHover
            ? 'pointer'
            : eng.editorTool === 'hand'
            ? 'grab'
            : 'default';
        }
        return;
      }

      if (!eng.isPlaying && eng.sculpt.tool !== 'none') {
        if (eng.sculpt.active) {
          applyTerrainBrushAt(e.clientX, e.clientY, e.shiftKey);
        } else {
          updateTerrainBrushCursor(e.clientX, e.clientY);
        }
      } else if (eng.terrainBrushGroup && eng.terrainBrushGroup.group.visible) {
        eng.terrainBrushGroup.group.visible = false;
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (eng.isPlaying) {
        eng.playState.isLooking = false;
        return;
      }

      if (eng.blenderScale) {
        return;
      }

      if (eng.neighborClickLock) {
        eng.neighborClickLock = false;
        orbitControls.enabled = true;
        return;
      }

      if (eng.colliderDrag) {
        eng.colliderDrag = null;
        if (eng.pendingColliderUndo) {
          pushUndoSnapshot(eng.pendingColliderUndo);
          eng.pendingColliderUndo = null;
        }
        orbitControls.enabled = true;
        renderer.domElement.style.cursor = eng.editorTool === 'hand' ? 'grab' : 'default';
        return;
      }

      if (eng.colliderDragOccurred) {
        eng.colliderDragOccurred = false;
        return;
      }

      if (eng.editorTool === 'hand') {
        renderer.domElement.style.cursor = 'grab';
        return;
      }

      if (eng.sculpt.active) {
        eng.sculpt.active = false;
        if (eng.pendingSculptUndo) {
          pushUndoSnapshot(eng.pendingSculptUndo);
          eng.pendingSculptUndo = null;
        }
        orbitControls.enabled = true;
        refreshAllColliderVisualizers();
        return;
      }

      const moved = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      if (
        e.button === 0 &&
        moved < 5 &&
        !transformControls.dragging &&
        e.target === renderer.domElement
      ) {
        const rect = renderer.domElement.getBoundingClientRect();
        _pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        _pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

        _raycaster.setFromCamera(_pointerNDC, eng.activeEditorCamera || editorCamera);
        const roots = eng.gameObjects
          .filter(
            (g) =>
              !g.parentId &&
              g.active &&
              (g.type !== 'camera' || eng.selectedIds.includes(g.id))
          )
          .map((g) => g.object3D);
        const hits = _raycaster.intersectObjects(roots, true);

        const validHit = hits.find((h) => {
          let cur: THREE.Object3D | null = h.object;
          while (cur) {
            if (!cur.visible) {
              return false;
            }
            cur = cur.parent;
          }
          if (!h.object.userData.editorOnly) return true;
          let p: THREE.Object3D | null = h.object;
          while (p && !p.userData.gameObjectId) p = p.parent;
          return p?.userData.gameObjectId && eng.selectedIds.includes(p.userData.gameObjectId);
        });

        if (validHit) {
          let hitObj: THREE.Object3D | null = validHit.object;
          while (hitObj && !hitObj.userData.gameObjectId) {
            hitObj = hitObj.parent;
          }
          if (hitObj && hitObj.userData.gameObjectId) {
            selectGameObject(hitObj.userData.gameObjectId, {
              toggle: e.ctrlKey || e.metaKey,
            });
          }
        } else if (!e.ctrlKey && !e.metaKey) {
          selectGameObject(null);
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    const onUndoEvent = () => performUndo();
    const onRedoEvent = () => performRedo();
    window.addEventListener('nova-undo', onUndoEvent);
    window.addEventListener('nova-redo', onRedoEvent);

    // Keyboard shortcuts
    const onKeyDown = (e: KeyboardEvent) => {
      if (eng.isPlaying) {
        eng.playState.keys[e.code] = true;
        eng.playState.keys['key_' + e.key.toLowerCase()] = true;
        if (e.code === 'Escape') stopGame();
        return;
      }

      const activeTag = document.activeElement?.tagName;
      if (activeTag && ['INPUT', 'SELECT', 'TEXTAREA'].includes(activeTag)) return;

      const k = e.key.toLowerCase();
      const hasMod = e.ctrlKey || e.metaKey;

      if (hasMod) {
        if (k === 'z' && !e.shiftKey) {
          e.preventDefault();
          performUndo();
        } else if ((k === 'z' && e.shiftKey) || k === 'y') {
          e.preventDefault();
          performRedo();
        }
        return;
      }

      if (eng.blenderScale) {
        if (k === 'x' || k === 'y' || k === 'z') {
          e.preventDefault();
          eng.blenderScale.axis = eng.blenderScale.axis === k ? 'all' : k;
          updateBlenderScale(
            eng.blenderScale.lastClientX,
            eng.blenderScale.lastClientY,
            e.shiftKey,
            e.ctrlKey || e.metaKey
          );
        } else if (e.code === 'Enter' || e.code === 'NumpadEnter') {
          e.preventDefault();
          confirmBlenderScale();
        } else if (e.code === 'Escape') {
          e.preventDefault();
          cancelBlenderScale();
        }
        return;
      }

      if (e.altKey) return;

      if (k === 'q') setEditorTool('hand');
      else if (k === 'w') setEditorTool('translate');
      else if (k === 'e') setEditorTool('rotate');
      else if (k === 'r') setEditorTool('scale');
      else if (k === 's') {
        e.preventDefault();
        startBlenderScale();
      } else if (k === 'f') focusSelectedObject();
      else if (k === 'x') toggleGizmoSpace();
      else if (e.code === 'Delete' && eng.selectedIds.length > 0) {
        deleteGameObjects([...eng.selectedIds]);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      eng.playState.keys[e.code] = false;
      eng.playState.keys['key_' + e.key.toLowerCase()] = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    // Animation loop: cap hardware rendering at 30 FPS on older GPUs.
    // Software WebGL keeps its existing fence-based pacing below.
    let frameId = 0;
    let disposed = false;
    let lastFrameTime = 0;
    const targetFrameInterval = 1000 / 30;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      gl.flush();
      if (!sync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const poll = () => {
        if (disposed) {
          gl.deleteSync(sync);
          return;
        }
        const status = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (status === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const updatePlayMode = (dt: number) => {
      const camGo = eng.gameObjects.find((g) => g.id === eng.playState.activeCameraId);
      if (!camGo) return;
      const cam = camGo.object3D;
      const speed = (camGo.meta.moveSpeed || 9) * dt;
      const keys = eng.playState.keys;

      _camEuler.set(eng.playState.pitch, eng.playState.yaw, 0, 'YXZ');
      cam.quaternion.setFromEuler(_camEuler);

      _forward.set(0, 0, -1).applyQuaternion(cam.quaternion);
      _right.set(1, 0, 0).applyQuaternion(cam.quaternion);

      if (camGo.meta.controlMode === 'fps_terrain') {
        _forward.y = 0;
        if (_forward.lengthSq() > 0) _forward.normalize();
        _right.y = 0;
        if (_right.lengthSq() > 0) _right.normalize();
      }

      if (keys['key_w'] || keys['key_z'] || keys['ArrowUp']) cam.position.addScaledVector(_forward, speed);
      if (keys['key_s'] || keys['ArrowDown']) cam.position.addScaledVector(_forward, -speed);
      if (keys['key_d'] || keys['ArrowRight']) cam.position.addScaledVector(_right, speed);
      if (keys['key_a'] || keys['key_q'] || keys['ArrowLeft']) cam.position.addScaledVector(_right, -speed);

      if (camGo.meta.controlMode === 'free') {
        if (keys['Space']) cam.position.y += speed;
        if (keys['ShiftLeft'] || keys['ShiftRight']) cam.position.y -= speed;
      }

      // Physics Collider resolution (Box Collider & Mesh Collider)
      const phys = resolvePlayerCollisions(
        cam.position,
        0.55,
        eng.gameObjects,
        camGo.id,
        eng.playState.activeTriggers
      );

      for (const entered of phys.enteredTriggers) {
        const msg = `[Trigger] Entré dans "${entered.goName}" (${entered.colliderKind})`;
        logConsole(msg, 'ok');
        setActiveTriggerBanner(msg);
      }
      for (const exited of phys.exitedTriggers) {
        logConsole(`[Trigger] Sorti de "${exited.goName}"`);
        if (eng.playState.activeTriggers.size === 0) {
          setActiveTriggerBanner(null);
        }
      }

      if (camGo.meta.controlMode === 'fps_terrain') {
        let floorY: number | null = phys.supportedY;
        const terrains = eng.gameObjects
          .filter((g) => g.type === 'terrain' && g.active)
          .map((g) => g.object3D);
        if (terrains.length > 0) {
          _downRayOrigin.set(cam.position.x, cam.position.y + 50, cam.position.z);
          _raycaster.set(_downRayOrigin, _downRayDir);
          _raycaster.near = 0;
          _raycaster.far = 200;
          const hits = _raycaster.intersectObjects(terrains, false);
          if (hits.length > 0) {
            const terrainY = hits[0].point.y + 1.8;
            floorY = floorY === null ? terrainY : Math.max(floorY, terrainY);
          }
        }
        if (floorY !== null) {
          cam.position.y = THREE.MathUtils.lerp(cam.position.y, floorY, 0.2);
        }
      }
      updateFollowingSunLights(eng.gameObjects, cam as THREE.Camera);
    };

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      if (!isSoftwareGl && lastFrameTime > 0 && now - lastFrameTime < targetFrameInterval) {
        frameId = requestAnimationFrame(tick);
        return;
      }
      const dt = Math.min(lastFrameTime > 0 ? (now - lastFrameTime) / 1000 : 1 / 30, 0.05);
      lastFrameTime = now;
      const w = wrapperEl.clientWidth;
      const h = wrapperEl.clientHeight;

      if (w > 0 && h > 0) {
        if (!eng.isPlaying) {
          const activeCam = eng.activeEditorCamera || editorCamera;
          if (eng.focusAnim.active) {
            const dampRate = eng.isPreciseOrtho ? 16 : 10;
            orbitControls.target.x = THREE.MathUtils.damp(
              orbitControls.target.x,
              eng.focusAnim.endTarget.x,
              dampRate,
              dt
            );
            orbitControls.target.y = THREE.MathUtils.damp(
              orbitControls.target.y,
              eng.focusAnim.endTarget.y,
              dampRate,
              dt
            );
            orbitControls.target.z = THREE.MathUtils.damp(
              orbitControls.target.z,
              eng.focusAnim.endTarget.z,
              dampRate,
              dt
            );

            if (eng.focusAnim.orbitArc) {
              _animCurOffset.copy(activeCam.position).sub(orbitControls.target);
              _animEndOffset.copy(eng.focusAnim.endPos).sub(eng.focusAnim.endTarget);
              const curLen = Math.max(_animCurOffset.length(), 0.01);
              const endLen = Math.max(_animEndOffset.length(), 0.01);
              _animCurDir.copy(_animCurOffset).divideScalar(curLen);
              _animEndDir.copy(_animEndOffset).divideScalar(endLen);

              // Avoid straight-through-origin flip on 180° opposite axis switches
              if (_animCurDir.dot(_animEndDir) < -0.98) {
                if (Math.abs(_animEndDir.x) < 0.8) {
                  _animCurOffset.x += curLen * 0.25;
                } else {
                  _animCurOffset.z += curLen * 0.25;
                }
              }

              const arcRate = eng.isPreciseOrtho ? 16 : 11;
              _animCurOffset.x = THREE.MathUtils.damp(_animCurOffset.x, _animEndOffset.x, arcRate, dt);
              _animCurOffset.y = THREE.MathUtils.damp(_animCurOffset.y, _animEndOffset.y, arcRate, dt);
              _animCurOffset.z = THREE.MathUtils.damp(_animCurOffset.z, _animEndOffset.z, arcRate, dt);
              const nextLen = THREE.MathUtils.damp(curLen, endLen, arcRate, dt);
              if (_animCurOffset.lengthSq() > 1e-6) {
                _animCurOffset.normalize().multiplyScalar(nextLen);
              }
              activeCam.position.copy(orbitControls.target).add(_animCurOffset);
            } else {
              activeCam.position.x = THREE.MathUtils.damp(
                activeCam.position.x,
                eng.focusAnim.endPos.x,
                9,
                dt
              );
              activeCam.position.y = THREE.MathUtils.damp(
                activeCam.position.y,
                eng.focusAnim.endPos.y,
                9,
                dt
              );
              activeCam.position.z = THREE.MathUtils.damp(
                activeCam.position.z,
                eng.focusAnim.endPos.z,
                9,
                dt
              );
            }

            if (
              activeCam.position.distanceToSquared(eng.focusAnim.endPos) < 0.0005 &&
              orbitControls.target.distanceToSquared(eng.focusAnim.endTarget) < 0.0005
            ) {
              activeCam.position.copy(eng.focusAnim.endPos);
              orbitControls.target.copy(eng.focusAnim.endTarget);
              eng.focusAnim.active = false;
            }
          }

          orbitControls.update();
          sceneGizmoRef.current?.updateFromCamera(activeCam.quaternion);
          eng.gameObjects.forEach((g) => {
            if (g.type === 'camera' && g.meta.cameraHelper) {
              g.meta.cameraHelper.update();
            }
          });

          eng.outlineManager?.updateEmptyMarkers(
            eng.gameObjects,
            eng.selectedIds,
            eng.selectedId
          );

          renderer.setScissorTest(false);
          renderer.setViewport(0, 0, w, h);
          const activeVolume = getActiveVolumeProfile(eng.gameObjects);
          const activeSunObject = eng.gameObjects.find(
            (g) => g.active && g.type === 'light' && g.object3D instanceof THREE.DirectionalLight
          );
          const activeSun = activeSunObject?.object3D instanceof THREE.DirectionalLight
            ? activeSunObject.object3D
            : null;
          if (!volumeRuntime.render(activeVolume, activeCam, w, h, now / 1000, activeSun)) {
            renderer.render(scene, activeCam);
          }
          eng.outlineManager?.renderOverlay(renderer, scene, activeCam, w, h);

          // Picture-in-Picture Camera Preview
          const sel = eng.gameObjects.find((g) => g.id === eng.selectedId);
          if (sel && sel.type === 'camera' && sel.object3D instanceof THREE.PerspectiveCamera) {
            const pipW = 220;
            const pipH = 135;
            const pad = 12;

            editorOnlyGroup.visible = false;
            gizmoHelper.visible = false;
            if (sel.meta.visualGroup) sel.meta.visualGroup.visible = false;
            eng.gameObjects.forEach((g) => disposeColliderVisualizers(g.object3D));

            renderer.setScissorTest(true);
            renderer.setScissor(w - pipW - pad, pad, pipW, pipH);
            renderer.setViewport(w - pipW - pad, pad, pipW, pipH);
            renderer.clearDepth();
            renderer.render(scene, sel.object3D);
            renderer.setScissorTest(false);

            editorOnlyGroup.visible = true;
            gizmoHelper.visible = true;
            if (sel.meta.visualGroup) sel.meta.visualGroup.visible = true;
            refreshAllColliderVisualizers();
          }
        } else {
          updatePlayMode(dt);
          const camGo = eng.gameObjects.find((g) => g.id === eng.playState.activeCameraId);
          if (camGo && camGo.object3D instanceof THREE.PerspectiveCamera) {
            renderer.setScissorTest(false);
            renderer.setViewport(0, 0, w, h);
            const activeVolume = getActiveVolumeProfile(eng.gameObjects);
            const activeSunObject = eng.gameObjects.find(
              (g) => g.active && g.type === 'light' && g.object3D instanceof THREE.DirectionalLight
            );
            const activeSun = activeSunObject?.object3D instanceof THREE.DirectionalLight
              ? activeSunObject.object3D
              : null;
            if (!volumeRuntime.render(activeVolume, camGo.object3D, w, h, now / 1000, activeSun)) {
              renderer.render(scene, camGo.object3D);
            }
          }
        }
      }

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    tick();
    logConsole('NovaEngine 3D initialisé. Ajoutez des Box Collider ou Mesh Collider depuis l\'Inspecteur.', 'ok');

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('contextmenu', onContextMenu);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('nova-undo', onUndoEvent);
      window.removeEventListener('nova-redo', onRedoEvent);
      outlineManager.dispose();
      eng.outlineManager = null;
      volumeRuntime.dispose();
      envTexture.dispose();
      renderer.dispose();
    };
  }, [
    applySelectionState,
    createDirectionalLight,
    createGameCamera,
    createNeighborTerrain,
    createPrimitive,
    createTerrain,
    deleteGameObjects,
    focusSelectedObject,
    logConsole,
    pushUndoSnapshot,
    refreshAllColliderVisualizers,
    selectGameObject,
    setEditorTool,
    stopGame,
    syncCameraEditorVisibility,
    syncMouseButtonsForControls,
    syncReactObjects,
    syncTerrainNeighborVisuals,
    syncUndoFlags,
    toggleGizmoSpace,
    updateOrthoCameraProjection,
  ]);

  // Inspector & Component Handlers
  const selectedObjects = objects.filter((g) => selectedIds.includes(g.id));
  const selectedObject = objects.find((g) => g.id === selectedId) || null;
  const assignableSelectionCount = selectedObjects.filter(
    (gameObject) => gameObject.type === 'mesh' || gameObject.type === 'model'
  ).length;

  const handleRename = (id: number, name: string) => {
    const go = engineRef.current.gameObjects.find((g) => g.id === id);
    if (!go) return;
    recordUndoBefore(`Renommer "${go.name}"`, { debounceKey: `rename_${id}` });
    go.name = name;
    syncReactObjects();
  };

  const handleToggleActive = (id: number, active: boolean) => {
    const go = engineRef.current.gameObjects.find((g) => g.id === id);
    if (!go) return;
    recordUndoBefore(`${active ? 'Activer' : 'Désactiver'} "${go.name}"`);
    go.active = active;
    go.object3D.visible = active;
    syncCameraEditorVisibility();
    refreshAllColliderVisualizers();
    if (engineRef.current.scene) {
      engineRef.current.outlineManager?.syncSelectionLayers(
        engineRef.current.scene,
        engineRef.current.gameObjects,
        engineRef.current.selectedIds,
        engineRef.current.selectedId
      );
    }
    syncReactObjects();
  };

  const handleBatchToggleActive = (active: boolean) => {
    const eng = engineRef.current;
    recordUndoBefore(active ? 'Activer sélection' : 'Désactiver sélection');
    for (const id of eng.selectedIds) {
      const go = eng.gameObjects.find((g) => g.id === id);
      if (go) {
        go.active = active;
        go.object3D.visible = active;
      }
    }
    syncCameraEditorVisibility();
    refreshAllColliderVisualizers();
    if (eng.scene) {
      eng.outlineManager?.syncSelectionLayers(
        eng.scene,
        eng.gameObjects,
        eng.selectedIds,
        eng.selectedId
      );
    }
    syncReactObjects();
    logConsole(
      `${eng.selectedIds.length} objets ${active ? 'activés' : 'désactivés'}`,
      'info'
    );
  };

  const handleBatchAddCollider = (kind: AddableColliderKind) => {
    const eng = engineRef.current;
    recordUndoBefore(`Ajouter ${kind === 'box_collider' ? 'Box' : 'Mesh'} Collider`);
    let added = 0;
    for (const id of eng.selectedIds) {
      const go = eng.gameObjects.find((g) => g.id === id);
      if (!go) continue;
      if (kind === 'mesh_collider') {
        let hasMesh = false;
        go.object3D.traverse((c) => {
          if (c instanceof THREE.Mesh && !c.userData.editorOnly && c.geometry) hasMesh = true;
        });
        if (!hasMesh) continue;
      }
      const newComp: EngineComponent =
        kind === 'box_collider'
          ? createBoxColliderComponent(go.object3D)
          : createMeshColliderComponent(go.object3D);
      go.components = [...go.components, newComp];
      added++;
    }
    if (added > 0) {
      if (!eng.showColliders) {
        eng.showColliders = true;
        setShowColliders(true);
      }
      refreshAllColliderVisualizers();
      syncReactObjects();
      logConsole(
        `${kind === 'box_collider' ? 'Box Collider' : 'Mesh Collider'} ajouté à ${added} objet(s)`,
        'ok'
      );
    }
  };

  const handleBatchDeleteSelected = () => {
    deleteGameObjects([...engineRef.current.selectedIds]);
  };

  const handleTransformChange = (
    id: number,
    prop: 'position' | 'rotation' | 'scale',
    axis: 'x' | 'y' | 'z',
    value: number
  ) => {
    const eng = engineRef.current;
    const go = eng.gameObjects.find((g) => g.id === id);
    if (!go) return;
    const isTerrainYMove =
      go.type === 'terrain' && prop === 'position' && axis === 'y';
    recordUndoBefore(`Modifier ${prop}`, {
      debounceKey: `tf_${id}_${prop}_${axis}`,
      includeTerrainHeights: isTerrainYMove,
    });
    if (prop === 'rotation') {
      go.object3D.rotation[axis] = THREE.MathUtils.degToRad(value);
    } else if (prop === 'scale') {
      go.object3D.scale[axis] = Math.max(0.01, value);
    } else {
      go.object3D.position[axis] = value;
    }
    if (go.type === 'terrain') {
      if (isTerrainYMove) {
        stitchNeighborsToModifiedTerrain(go, eng.gameObjects);
        refreshAllColliderVisualizers();
      }
      syncTerrainNeighborVisuals();
    }
    setTransformRevision((r) => r + 1);
  };

  const handleMaterialColorChange = (id: number, hex: string) => {
    const go = engineRef.current.gameObjects.find((g) => g.id === id);
    if (!go) return;
    recordUndoBefore('Couleur matériau', { debounceKey: `color_${id}` });
    go.object3D.traverse((c) => {
      if (c instanceof THREE.Mesh && !c.userData.editorOnly && c.material) {
        const mats = Array.isArray(c.material) ? c.material : [c.material];
        mats.forEach((m) => m.color && m.color.set(hex));
      }
    });
    setTransformRevision((r) => r + 1);
  };

  const handleMaterialRoughnessChange = (id: number, val: number) => {
    const go = engineRef.current.gameObjects.find((g) => g.id === id);
    if (!go) return;
    recordUndoBefore('Rugosité matériau', { debounceKey: `rough_${id}` });
    go.object3D.traverse((c) => {
      if (c instanceof THREE.Mesh && !c.userData.editorOnly && c.material) {
        const mats = Array.isArray(c.material) ? c.material : [c.material];
        mats.forEach((m) => {
          if ('roughness' in m) m.roughness = val;
        });
      }
    });
    setTransformRevision((r) => r + 1);
  };

  const handleMaterialMetalnessChange = (id: number, val: number) => {
    const go = engineRef.current.gameObjects.find((g) => g.id === id);
    if (!go) return;
    recordUndoBefore('Métallicité matériau', { debounceKey: `metal_${id}` });
    go.object3D.traverse((c) => {
      if (c instanceof THREE.Mesh && !c.userData.editorOnly && c.material) {
        const mats = Array.isArray(c.material) ? c.material : [c.material];
        mats.forEach((m) => {
          if ('metalness' in m) m.metalness = val;
        });
      }
    });
    setTransformRevision((r) => r + 1);
  };

  const handleAssignTextureById = (id: number, texId: string) => {
    const eng = engineRef.current;
    const go = eng.gameObjects.find((g) => g.id === id);
    if (!go) return;
    if (go.type === 'terrain' && go.meta.terrainSplat) {
      const texAsset = eng.textures.find((t) => t.id === texId);
      if (texAsset) {
        recordUndoBefore('Texture Terrain', { includeTerrainSplat: true });
        updateTerrainLayerTexture(go, eng.sculpt.paintLayerIndex, texAsset);
        syncReactObjects();
      }
      return;
    }
    if (!texId) {
      recordUndoBefore('Retirer texture');
      go.object3D.traverse((c) => {
        if (c instanceof THREE.Mesh && !c.userData.editorOnly && c.material) {
          const mats = Array.isArray(c.material) ? c.material : [c.material];
          mats.forEach((m) => {
            m.map = null;
            m.userData.textureId = null;
            m.userData.textureName = null;
            m.needsUpdate = true;
          });
        }
      });
      go.meta.textureId = null;
      go.meta.textureName = null;
      syncReactObjects();
      setTransformRevision((r) => r + 1);
    } else {
      const texAsset = eng.textures.find((t) => t.id === texId);
      if (texAsset) assignTextureToGameObject(go, texAsset);
    }
  };

  const handleAssignMaterialSlotTexture = (id: number, slotIndex: number, texId: string) => {
    const eng = engineRef.current;
    const go = eng.gameObjects.find((g) => g.id === id);
    if (!go || !(go.object3D instanceof THREE.Mesh) || !Array.isArray(go.object3D.material)) {
      return;
    }
    const mat = go.object3D.material[slotIndex] as THREE.MeshStandardMaterial | undefined;
    if (!mat) return;

    if (!texId) {
      recordUndoBefore(`Retirer texture slot ${slotIndex + 1}`);
      mat.map = null;
      mat.userData.textureId = null;
      mat.userData.textureName = null;
      mat.needsUpdate = true;
      setTransformRevision((r) => r + 1);
      syncReactObjects();
      return;
    }
    const texAsset = eng.textures.find((t) => t.id === texId);
    if (texAsset) {
      assignTextureToGameObject(go, texAsset, slotIndex);
    }
  };

  const handleMaterialSlotColorChange = (id: number, slotIndex: number, hex: string) => {
    const go = engineRef.current.gameObjects.find((g) => g.id === id);
    if (!go || !(go.object3D instanceof THREE.Mesh) || !Array.isArray(go.object3D.material)) {
      return;
    }
    const mat = go.object3D.material[slotIndex] as THREE.MeshStandardMaterial | undefined;
    if (mat && mat.color) {
      recordUndoBefore(`Couleur slot ${slotIndex + 1}`, {
        debounceKey: `slotcolor_${id}_${slotIndex}`,
      });
      mat.color.set(hex);
      setTransformRevision((r) => r + 1);
    }
  };


  const handleCreateMaterialAsset = () => {
    const eng = engineRef.current;
    const material = createDefaultMaterialAsset(`Matériau ${eng.materials.length + 1}`);
    eng.materials = [...eng.materials, material];
    setMaterialAssets([...eng.materials]);
    setSelectedMaterialId(material.id);
    logConsole(`Matériau créé : "${material.name}"`, 'ok');
  };

  const handleUpdateMaterialAsset = (updated: MaterialAsset) => {
    const eng = engineRef.current;
    const normalized: MaterialAsset = {
      ...updated,
      name: updated.name.trim() || 'Matériau sans nom',
      roughness: THREE.MathUtils.clamp(updated.roughness, 0, 1),
      metalness: THREE.MathUtils.clamp(updated.metalness, 0, 1),
      tileX: Math.max(0.01, updated.tileX || 1),
      tileY: Math.max(0.01, updated.tileY || 1),
      alphaCutoff: THREE.MathUtils.clamp(updated.alphaCutoff, 0, 1),
    };
    eng.materials = eng.materials.map((item) =>
      item.id === normalized.id ? normalized : item
    );
    updateMaterialAssetOnAssignedObjects(eng.gameObjects, normalized, eng.textures);
    setMaterialAssets([...eng.materials]);
    syncReactObjects();
    setTransformRevision((revision) => revision + 1);
  };

  const handleDeleteMaterialAsset = (id: string) => {
    const eng = engineRef.current;
    eng.materials = eng.materials.filter((material) => material.id !== id);
    for (const gameObject of eng.gameObjects) {
      if (gameObject.meta.materialId !== id) continue;
      gameObject.meta.materialId = null;
      gameObject.object3D.traverse((child) => {
        if (!(child instanceof THREE.Mesh)) return;
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        mats.forEach((material) => {
          if (material.userData.materialAssetId === id) {
            delete material.userData.materialAssetId;
            delete material.userData.materialAssetName;
          }
        });
      });
    }
    setMaterialAssets([...eng.materials]);
    setSelectedMaterialId((current) => current === id ? null : current);
    syncReactObjects();
    logConsole('Matériau retiré de la bibliothèque. Les objets gardent leur apparence actuelle.', 'info');
  };

  const handleAssignMaterialAssetToSelection = () => {
    const eng = engineRef.current;
    const material = eng.materials.find((item) => item.id === selectedMaterialId);
    if (!material) return;

    const targets = eng.gameObjects.filter(
      (gameObject) =>
        eng.selectedIds.includes(gameObject.id) &&
        (gameObject.type === 'mesh' || gameObject.type === 'model')
    );
    if (targets.length === 0) {
      logConsole('Sélectionne un mesh ou un modèle avant d’assigner le matériau.', 'warn');
      return;
    }

    recordUndoBefore('Assigner matériau');
    let applied = 0;
    for (const gameObject of targets) {
      applied += applyMaterialAssetToGameObject(gameObject, material, eng.textures);
    }
    syncReactObjects();
    setTransformRevision((revision) => revision + 1);
    logConsole(
      `Matériau "${material.name}" assigné à ${applied} maillage(s) sur ${targets.length} objet(s).`,
      'ok'
    );
  };

  const handleTilingChange = (id: number, tx: number, ty: number) => {
    const eng = engineRef.current;
    const go = eng.gameObjects.find((g) => g.id === id);
    if (!go) return;
    recordUndoBefore('Tiling texture', {
      debounceKey: `tile_${id}`,
      includeTerrainSplat: go.type === 'terrain',
    });
    go.meta.tileX = tx;
    go.meta.tileY = ty;
    if (go.type === 'terrain' && go.meta.terrainSplat) {
      updateTerrainLayerTiling(go, eng.sculpt.paintLayerIndex, tx, ty);
      syncReactObjects();
      return;
    }
    go.object3D.traverse((child) => {
      if (child instanceof THREE.Mesh && child.material) {
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        mats.forEach((m) => {
          if (m.map) m.map.repeat.set(tx, ty);
        });
      }
    });
    syncReactObjects();
  };

  const handleTerrainGenerate = (id: number, hillHeight: number, noiseScale: number) => {
    const eng = engineRef.current;
    const go = eng.gameObjects.find((g) => g.id === id);
    if (!go || !(go.object3D instanceof THREE.Mesh)) return;
    recordUndoBefore('Générer Relief Terrain', { includeTerrainHeights: true });
    go.meta.hillHeight = hillHeight;
    go.meta.noiseScale = noiseScale;
    applyProceduralTerrainHeights(
      go.object3D.geometry,
      hillHeight,
      noiseScale,
      Math.random() * 200
    );
    stitchNeighborsToModifiedTerrain(go, eng.gameObjects);
    refreshAllColliderVisualizers();
    logConsole('Relief du terrain régénéré (voisins raccordés)', 'ok');
  };

  const handleTerrainFlatten = (id: number) => {
    const eng = engineRef.current;
    const go = eng.gameObjects.find((g) => g.id === id);
    if (!go) return;
    recordUndoBefore('Aplatir Terrain', { includeTerrainHeights: true });
    flattenTerrainToHeight(go, 0);
    stitchNeighborsToModifiedTerrain(go, eng.gameObjects);
    refreshAllColliderVisualizers();
    logConsole('Terrain aplati (Y = 0) et raccordé aux voisins');
  };

  const handleTerrainFlattenToHeight = (id: number, heightY: number) => {
    const eng = engineRef.current;
    const go = eng.gameObjects.find((g) => g.id === id);
    if (!go) return;
    recordUndoBefore(`Aplanir Terrain (Y=${heightY.toFixed(1)})`, {
      includeTerrainHeights: true,
    });
    flattenTerrainToHeight(go, heightY);
    stitchNeighborsToModifiedTerrain(go, eng.gameObjects);
    refreshAllColliderVisualizers();
    logConsole(`Terrain aplati à Y = ${heightY.toFixed(2)} et raccordé aux voisins`, 'ok');
  };

  const handleTerrainLayerTextureChange = (id: number, layerIndex: number, texId: string) => {
    const eng = engineRef.current;
    const go = eng.gameObjects.find((g) => g.id === id);
    const texAsset = eng.textures.find((t) => t.id === texId);
    if (!go || !texAsset) return;
    recordUndoBefore(`Couche ${layerIndex + 1} Terrain`, { includeTerrainSplat: true });
    updateTerrainLayerTexture(go, layerIndex, texAsset);
    syncReactObjects();
    logConsole(`Couche ${layerIndex + 1} du terrain mise à jour : ${texAsset.name}`, 'ok');
  };

  const handleTerrainLayerTilingChange = (
    id: number,
    layerIndex: number,
    tx: number,
    ty: number
  ) => {
    const go = engineRef.current.gameObjects.find((g) => g.id === id);
    if (!go) return;
    recordUndoBefore(`Tiling Couche ${layerIndex + 1}`, {
      debounceKey: `tlayer_${id}_${layerIndex}`,
      includeTerrainSplat: true,
    });
    updateTerrainLayerTiling(go, layerIndex, tx, ty);
    syncReactObjects();
  };

  const handleSculptToolChange = (tool: SculptTool) => {
    const eng = engineRef.current;
    eng.sculpt.tool = tool;
    setSculptToolState(tool);
    if (eng.terrainNeighborSlots) {
      eng.terrainNeighborSlots.hoveredDir = null;
    }
    setHoveredNeighborDir(null);
    if (tool !== 'none') {
      eng.transformControls?.detach();
      if (tool === 'neighbor' && eng.terrainBrushGroup) {
        eng.terrainBrushGroup.group.visible = false;
      }
    } else {
      if (eng.terrainBrushGroup) eng.terrainBrushGroup.group.visible = false;
      if (eng.editorTool !== 'hand' && eng.selectedIds.length === 1) {
        const sel = eng.gameObjects.find((g) => g.id === eng.selectedId);
        if (sel) eng.transformControls?.attach(sel.object3D);
      }
    }
    syncTerrainNeighborVisuals();
  };

  const handleCameraMainChange = (id: number, isMain: boolean) => {
    const eng = engineRef.current;
    recordUndoBefore('Caméra Principale');
    if (isMain) {
      eng.gameObjects.forEach((g) => {
        if (g.type === 'camera') g.meta.isMain = false;
      });
    }
    const go = eng.gameObjects.find((g) => g.id === id);
    if (go) go.meta.isMain = isMain;
    syncReactObjects();
  };

  const handleCameraFovChange = (id: number, fov: number) => {
    const go = engineRef.current.gameObjects.find((g) => g.id === id);
    if (!go || !(go.object3D instanceof THREE.PerspectiveCamera)) return;
    recordUndoBefore('FOV Caméra', { debounceKey: `fov_${id}` });
    go.object3D.fov = Math.min(120, Math.max(20, fov));
    go.object3D.updateProjectionMatrix();
    go.meta.cameraHelper?.update();
    setTransformRevision((r) => r + 1);
  };

  const handleCameraControlModeChange = (id: number, mode: CameraControlMode) => {
    const go = engineRef.current.gameObjects.find((g) => g.id === id);
    if (!go) return;
    recordUndoBefore('Mode Caméra');
    go.meta.controlMode = mode;
    syncReactObjects();
  };

  const handleCameraSpeedChange = (id: number, speed: number) => {
    const go = engineRef.current.gameObjects.find((g) => g.id === id);
    if (!go) return;
    recordUndoBefore('Vitesse Caméra', { debounceKey: `camspeed_${id}` });
    go.meta.moveSpeed = speed;
    syncReactObjects();
  };

  const handleLightColorChange = (id: number, hex: string) => {
    const go = engineRef.current.gameObjects.find((g) => g.id === id);
    if (!go || !(go.object3D instanceof THREE.DirectionalLight)) return;
    recordUndoBefore('Couleur Lumière', { debounceKey: `lcol_${id}` });
    go.object3D.color.set(hex);
    go.meta.sunSettings = { ...(go.meta.sunSettings ?? createDefaultSunSettings()), color: hex };
    setTransformRevision((r) => r + 1);
  };

  const handleLightIntensityChange = (id: number, intensity: number) => {
    const go = engineRef.current.gameObjects.find((g) => g.id === id);
    if (!go || !(go.object3D instanceof THREE.DirectionalLight)) return;
    recordUndoBefore('Intensité Lumière', { debounceKey: `lint_${id}` });
    go.object3D.intensity = intensity;
    go.meta.sunSettings = { ...(go.meta.sunSettings ?? createDefaultSunSettings()), intensity };
    setTransformRevision((r) => r + 1);
  };

  const handleSunSettingsChange = (id: number, settings: SunSettings) => {
    const eng = engineRef.current;
    const go = eng.gameObjects.find((g) => g.id === id);
    if (!go || !(go.object3D instanceof THREE.DirectionalLight)) return;
    recordUndoBefore('Réglages du soleil', { debounceKey: `sun_${id}` });
    go.meta.sunSettings = { ...settings };
    applySunSettingsToLight(go.object3D, settings, eng.isSoftwareGl);
    setTransformRevision((r) => r + 1);
  };

  // Rendering and Physics Component Handlers
  const handleAddComponent = (id: number, kind: AddableComponentKind) => {
    const eng = engineRef.current;
    const go = eng.gameObjects.find((g) => g.id === id);
    if (!go) return;

    if (
      kind === 'volume_profile' &&
      go.components.some((component) => component.kind === 'volume_profile')
    ) {
      logConsole(`Cet objet possède déjà un Volume Profile.`, 'warn');
      return;
    }

    const label =
      kind === 'box_collider'
        ? 'Box Collider'
        : kind === 'mesh_collider'
          ? 'Mesh Collider'
          : 'Volume Profile';
    recordUndoBefore(`Ajouter ${label}`);

    const newComp: EngineComponent =
      kind === 'volume_profile'
        ? createDefaultVolumeProfileComponent()
        : kind === 'box_collider'
          ? createBoxColliderComponent(go.object3D)
          : createMeshColliderComponent(go.object3D);

    go.components = [...go.components, newComp];
    if (kind !== 'volume_profile' && !eng.showColliders) {
      eng.showColliders = true;
      setShowColliders(true);
    }
    refreshAllColliderVisualizers();
    syncReactObjects();

    logConsole(`Composant ajouté à "${go.name}" : ${label}`, 'ok');
  };

  const handleToggleEditCollider = (goId: number, componentId: string, editing: boolean) => {
    const eng = engineRef.current;
    eng.editingCollider = editing ? { goId, componentId } : null;
    eng.colliderDrag = null;
    setEditingCollider(eng.editingCollider);

    if (editing) {
      eng.sculpt.tool = 'none';
      setSculptToolState('none');
      if (eng.terrainBrushGroup) eng.terrainBrushGroup.group.visible = false;
      eng.transformControls?.detach();
      if (!eng.showColliders) {
        eng.showColliders = true;
        setShowColliders(true);
      }
    } else if (
      !eng.isPlaying &&
      eng.editorTool !== 'hand' &&
      eng.selectedIds.length === 1 &&
      eng.selectedId === goId
    ) {
      const sel = eng.gameObjects.find((g) => g.id === goId);
      if (sel) eng.transformControls?.attach(sel.object3D);
    }

    refreshAllColliderVisualizers();
  };

  const handleUpdateComponent = (id: number, updated: EngineComponent) => {
    const eng = engineRef.current;
    const go = eng.gameObjects.find((g) => g.id === id);
    if (!go) return;
    recordUndoBefore('Modifier Composant', { debounceKey: `comp_${id}_${updated.id}` });
    go.components = go.components.map((c) => (c.id === updated.id ? updated : c));
    if (
      !updated.enabled &&
      eng.editingCollider?.goId === id &&
      eng.editingCollider.componentId === updated.id
    ) {
      eng.editingCollider = null;
      eng.colliderDrag = null;
      setEditingCollider(null);
      if (!eng.isPlaying && eng.editorTool !== 'hand' && eng.selectedIds.length === 1) {
        eng.transformControls?.attach(go.object3D);
      }
    }
    refreshAllColliderVisualizers();
    syncReactObjects();
  };

  const handleAutoFitBoxCollider = (id: number, componentId: string) => {
    const go = engineRef.current.gameObjects.find((g) => g.id === id);
    if (!go) return;
    recordUndoBefore('Réajuster Box Collider');
    const bounds = computeLocalMeshBounds(go.object3D);
    go.components = go.components.map((c) =>
      c.id === componentId && c.kind === 'box_collider'
        ? { ...c, center: bounds.center, size: bounds.size }
        : c
    );
    refreshAllColliderVisualizers();
    syncReactObjects();
    logConsole(`Box Collider réajusté aux limites de "${go.name}"`);
  };

  const handleRemoveComponent = (id: number, componentId: string) => {
    const eng = engineRef.current;
    const go = eng.gameObjects.find((g) => g.id === id);
    if (!go) return;
    recordUndoBefore('Supprimer Collider');
    const target = go.components.find((c) => c.id === componentId);
    go.components = go.components.filter((c) => c.id !== componentId);
    if (eng.editingCollider?.goId === id && eng.editingCollider.componentId === componentId) {
      eng.editingCollider = null;
      eng.colliderDrag = null;
      setEditingCollider(null);
      if (!eng.isPlaying && eng.editorTool !== 'hand' && eng.selectedIds.length === 1) {
        eng.transformControls?.attach(go.object3D);
      }
    }
    refreshAllColliderVisualizers();
    syncReactObjects();
    if (target) {
      logConsole(
        `Composant supprimé de "${go.name}" : ${
          target.kind === 'volume_profile'
            ? 'Volume Profile'
            : target.kind === 'box_collider'
              ? 'Box Collider'
              : 'Mesh Collider'
        }`
      );
    }
  };

  const handleToggleShowColliders = () => {
    const eng = engineRef.current;
    eng.showColliders = !eng.showColliders;
    setShowColliders(eng.showColliders);
    refreshAllColliderVisualizers();
  };

  // Asset Folder & Drag-and-Drop Organization Handlers
  const handleNavigateFolder = (folderId: string | null) => {
    engineRef.current.currentFolderId = folderId;
    setCurrentFolderId(folderId);
  };

  const handleCreateFolder = (name: string, parentId: string | null) => {
    const eng = engineRef.current;
    const folder: AssetFolder = {
      id: 'fld_' + Math.random().toString(36).slice(2, 9),
      name,
      parentId,
    };
    eng.assetFolders = [...eng.assetFolders, folder];
    setAssetFolders(eng.assetFolders);
    logConsole(`Dossier créé : ${name}`, 'ok');
  };

  const handleRenameFolder = (folderId: string, name: string) => {
    const eng = engineRef.current;
    eng.assetFolders = eng.assetFolders.map((f) =>
      f.id === folderId ? { ...f, name } : f
    );
    setAssetFolders(eng.assetFolders);
  };

  const handleDeleteFolder = (folderId: string) => {
    const eng = engineRef.current;
    const target = eng.assetFolders.find((f) => f.id === folderId);
    if (!target) return;
    const fallbackParent = target.parentId;

    eng.assetFolders = eng.assetFolders
      .filter((f) => f.id !== folderId)
      .map((f) => (f.parentId === folderId ? { ...f, parentId: fallbackParent } : f));
    eng.models = eng.models.map((m) =>
      m.folderId === folderId ? { ...m, folderId: fallbackParent } : m
    );
    eng.textures = eng.textures.map((t) =>
      t.folderId === folderId ? { ...t, folderId: fallbackParent } : t
    );

    if (eng.currentFolderId === folderId) {
      eng.currentFolderId = fallbackParent;
      setCurrentFolderId(fallbackParent);
    }

    setAssetFolders(eng.assetFolders);
    setModels([...eng.models]);
    setTextures([...eng.textures]);
    logConsole(`Dossier "${target.name}" supprimé (contenu déplacé vers le parent)`);
  };

  const isDescendantFolder = (candidateId: string | null, ancestorId: string): boolean => {
    let cursor = candidateId;
    const guard = new Set<string>();
    while (cursor) {
      if (cursor === ancestorId) return true;
      if (guard.has(cursor)) break;
      guard.add(cursor);
      const found = engineRef.current.assetFolders.find((f) => f.id === cursor);
      cursor = found ? found.parentId : null;
    }
    return false;
  };

  const handleMoveAssetToFolder = (
    payload: DraggedAssetPayload,
    targetFolderId: string | null
  ) => {
    const eng = engineRef.current;
    const idsToMove =
      payload.selectedIds && payload.selectedIds.length > 0 ? payload.selectedIds : [payload.id];
    const idSet = new Set(idsToMove);

    eng.assetFolders = eng.assetFolders.map((f) => {
      if (!idSet.has(f.id)) return f;
      if (f.id === targetFolderId || isDescendantFolder(targetFolderId, f.id)) {
        return f;
      }
      return { ...f, parentId: targetFolderId };
    });

    eng.models = eng.models.map((m) =>
      idSet.has(m.id) ? { ...m, folderId: targetFolderId } : m
    );
    eng.textures = eng.textures.map((t) =>
      idSet.has(t.id) ? { ...t, folderId: targetFolderId } : t
    );

    setAssetFolders(eng.assetFolders);
    setModels([...eng.models]);
    setTextures([...eng.textures]);
  };

  const handleDeleteModelAsset = (id: string) => {
    const eng = engineRef.current;
    eng.models = eng.models.filter((m) => m.id !== id);
    setModels([...eng.models]);
    setSelectedAssetIds((prev) => prev.filter((x) => x !== id));
  };

  const handleDeleteTextureAsset = (id: string) => {
    const eng = engineRef.current;
    eng.textures = eng.textures.filter((t) => t.id !== id);
    setTextures([...eng.textures]);
    setSelectedAssetIds((prev) => prev.filter((x) => x !== id));
  };

  const handleDeleteSelectedAssets = () => {
    if (selectedAssetIds.length === 0) return;
    const eng = engineRef.current;
    const delSet = new Set(selectedAssetIds);

    // Move children of deleted folders to currentFolderId before deleting folders
    const deletedFolderIds = new Set(
      eng.assetFolders.filter((f) => delSet.has(f.id)).map((f) => f.id)
    );
    if (deletedFolderIds.size > 0) {
      eng.assetFolders = eng.assetFolders
        .filter((f) => !deletedFolderIds.has(f.id))
        .map((f) =>
          f.parentId && deletedFolderIds.has(f.parentId)
            ? { ...f, parentId: eng.currentFolderId }
            : f
        );
      eng.models = eng.models.map((m) =>
        m.folderId && deletedFolderIds.has(m.folderId)
          ? { ...m, folderId: eng.currentFolderId }
          : m
      );
      eng.textures = eng.textures.map((t) =>
        t.folderId && deletedFolderIds.has(t.folderId)
          ? { ...t, folderId: eng.currentFolderId }
          : t
      );
    }

    eng.models = eng.models.filter((m) => !delSet.has(m.id));
    eng.textures = eng.textures.filter((t) => !delSet.has(t.id));

    setAssetFolders(eng.assetFolders);
    setModels([...eng.models]);
    setTextures([...eng.textures]);
    logConsole(`${selectedAssetIds.length} élément(s) supprimé(s) des Assets`);
    setSelectedAssetIds([]);
  };

  const handleSaveProject = async () => {
    const eng = engineRef.current;
    if (eng.isPlaying) stopGame();
    setProjectBusy('save');
    try {
      const { blob, filename } = await buildProjectArchiveBlob({
        projectName,
        gameObjects: eng.gameObjects,
        nextId: eng.nextId,
        assetFolders: eng.assetFolders,
        currentFolderId: eng.currentFolderId,
        textures: eng.textures,
        models: eng.models,
        materials: eng.materials,
        editorCamera: eng.editorCamera,
        orbitTarget: eng.orbitControls?.target ?? null,
      });
      const result = await saveProjectToLocalDisk(blob, filename);
      if (result === 'cancelled') {
        logConsole('Sauvegarde annulée.', 'info');
      } else {
        logConsole(`Projet sauvegardé sur disque : ${filename}`, 'ok');
      }
    } catch (err) {
      logConsole(
        `Erreur sauvegarde projet : ${err instanceof Error ? err.message : String(err)}`,
        'err'
      );
    } finally {
      setProjectBusy(null);
    }
  };

  const handleOpenProjectFile = async (file: File) => {
    const eng = engineRef.current;
    if (!eng.scene || !eng.renderer) return;
    if (eng.isPlaying) stopGame();

    setProjectBusy('load');
    try {
      const { project, splatBins } = await readProjectFileFromDisk(file);
      if (project.format !== 'nova3d-project' || !Array.isArray(project.gameObjects)) {
        throw new Error('Format de projet .nova3d invalide.');
      }

      // 1. Clear current editor state & scene GameObjects
      eng.suppressUndo = true;
      eng.undoStack = [];
      eng.redoStack = [];
      syncUndoFlags();
      eng.transformControls?.detach();
      if (eng.terrainBrushGroup) eng.terrainBrushGroup.group.visible = false;
      if (eng.dropPreviewMesh) eng.dropPreviewMesh.visible = false;
      eng.sculpt.tool = 'none';
      eng.sculpt.active = false;
      setSculptToolState('none');
      eng.editingCollider = null;
      eng.colliderDrag = null;
      setEditingCollider(null);

      for (const oldGo of eng.gameObjects) {
        disposeColliderVisualizers(oldGo.object3D);
        oldGo.object3D.parent?.remove(oldGo.object3D);
        if (oldGo.meta.cameraHelper && eng.editorOnlyGroup) {
          eng.editorOnlyGroup.remove(oldGo.meta.cameraHelper);
          oldGo.meta.cameraHelper.dispose();
        }
      }
      eng.gameObjects = [];

      // 2. Restore Textures
      const maxAniso = Math.min(eng.renderer.capabilities.getMaxAnisotropy(), 4);
      const loadedTextures: TextureAsset[] = [];
      for (const st of project.textures || []) {
        try {
          const t = await loadTextureAssetFromSaved(st, maxAniso);
          loadedTextures.push(t);
        } catch {
          // Skip broken texture entry cleanly
        }
      }
      eng.textures = loadedTextures;
      setTextures([...loadedTextures]);
      const textureMap = new Map<string, TextureAsset>(loadedTextures.map((t) => [t.id, t]));

      // Restore reusable material assets (older project files may not contain this field).
      eng.materials = (project.materials || []).map((material) => ({
        ...createDefaultMaterialAsset(material.name || 'Matériau'),
        ...material,
      }));
      setMaterialAssets([...eng.materials]);
      setSelectedMaterialId(eng.materials[0]?.id ?? null);

      // 3. Restore Asset Folders
      eng.assetFolders = (project.assetFolders || []).map((f) => ({ ...f }));
      eng.currentFolderId = project.currentFolderId ?? null;
      setAssetFolders([...eng.assetFolders]);
      setCurrentFolderId(eng.currentFolderId);
      setSelectedAssetIds([]);

      // 4. Restore Models
      const objectLoader = new THREE.ObjectLoader();
      const restoredModels: ModelAsset[] = [];
      for (const sm of project.models || []) {
        try {
          const parsed = objectLoader.parse(sm.templateJson);
          const group =
            parsed instanceof THREE.Group
              ? parsed
              : (() => {
                  const g = new THREE.Group();
                  g.add(parsed);
                  return g;
                })();
          group.traverse((c) => {
            if (c instanceof THREE.Mesh) {
              c.castShadow = !eng.isSoftwareGl;
              c.receiveShadow = !eng.isSoftwareGl;
            }
          });
          restoredModels.push({
            id: sm.id,
            name: sm.name,
            ext: sm.ext,
            template: group,
            folderId: sm.folderId ?? null,
            partCount: sm.partCount,
          });
        } catch {
          // Skip unreadable model template
        }
      }
      eng.models = restoredModels;
      setModels([...restoredModels]);

      // 5. Restore GameObjects & Hierarchy
      const wrapperEl = viewportWrapperRef.current;
      const aspect =
        wrapperEl && wrapperEl.clientHeight > 0
          ? wrapperEl.clientWidth / wrapperEl.clientHeight
          : 16 / 9;

      const restoredGoMap = new Map<number, GameObjectData>();
      const restoredModelNodeMap = new Map<number, THREE.Object3D>();
      const expandedParents: Record<number, boolean> = {};
      let maxId = 0;

      // Pass 1: build Object3D instances (roots before children for models)
      const orderedSgos = [...project.gameObjects].sort((a, b) => {
        const aIsRoot = a.parentId === null ? 0 : 1;
        const bIsRoot = b.parentId === null ? 0 : 1;
        if (aIsRoot !== bIsRoot) return aIsRoot - bIsRoot;
        return a.id - b.id;
      });

      for (const sgo of orderedSgos) {
        if (sgo.id > maxId) maxId = sgo.id;
        let obj3D: THREE.Object3D;
        const meta: GameObjectData['meta'] = {
          primitiveKind: sgo.meta?.primitiveKind,
          textureId: sgo.meta?.textureId ?? null,
          textureName: sgo.meta?.textureName ?? null,
          materialId: sgo.meta?.materialId ?? null,
          tileX: sgo.meta?.tileX,
          tileY: sgo.meta?.tileY,
          sourceFile: sgo.meta?.sourceFile,
        };

        if (sgo.type === 'empty') {
          const g = new THREE.Group();
          attachEmptyVisualHelper(g);
          obj3D = g;
        } else if (sgo.type === 'light') {
          const sunSettings: SunSettings = sgo.meta?.sunSettings
            ? { ...createDefaultSunSettings(), ...sgo.meta.sunSettings }
            : {
                ...createDefaultSunSettings(),
                color: sgo.meta?.lightColor || '#fff4e0',
                intensity: sgo.meta?.lightIntensity ?? 2.0,
                castShadow:
                  sgo.meta?.castShadow !== undefined ? sgo.meta.castShadow : !eng.isSoftwareGl,
              };
          meta.sunSettings = sunSettings;
          const light = new THREE.DirectionalLight(sunSettings.color, sunSettings.intensity);
          applySunSettingsToLight(light, sunSettings, eng.isSoftwareGl);

          const bulb = new THREE.Mesh(
            new THREE.SphereGeometry(0.4, 12, 12),
            new THREE.MeshBasicMaterial({ color: 0xfef08a })
          );
          bulb.userData.editorOnly = true;
          light.add(bulb);
          obj3D = light;
        } else if (sgo.type === 'camera') {
          const cam = new THREE.PerspectiveCamera(
            sgo.meta?.fov ?? 60,
            aspect,
            sgo.meta?.near ?? 0.2,
            sgo.meta?.far ?? 500
          );
          const visualGroup = new THREE.Group();
          visualGroup.userData.editorOnly = true;
          const body = new THREE.Mesh(
            new THREE.BoxGeometry(0.7, 0.5, 0.9),
            new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4 })
          );
          body.userData.editorOnly = true;
          const lens = new THREE.Mesh(
            new THREE.ConeGeometry(0.28, 0.45, 16),
            new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.2 })
          );
          lens.rotation.x = Math.PI / 2;
          lens.position.z = -0.6;
          lens.userData.editorOnly = true;
          visualGroup.add(body, lens);
          cam.add(visualGroup);

          const helper = new THREE.CameraHelper(cam);
          eng.editorOnlyGroup?.add(helper);

          meta.isMain = Boolean(sgo.meta?.isMain);
          meta.controlMode = sgo.meta?.controlMode || 'fps_terrain';
          meta.moveSpeed = sgo.meta?.moveSpeed ?? 9;
          meta.visualGroup = visualGroup;
          meta.cameraHelper = helper;
          obj3D = cam;
        } else if (sgo.type === 'terrain') {
          const terrainMesh = restoreTerrainFromSerialized(
            sgo,
            loadedTextures,
            textureMap,
            splatBins,
            eng.isSoftwareGl
          );
          const restoredSplat = (
            terrainMesh.userData as { _restoredSplat?: GameObjectData['meta']['terrainSplat'] }
          )._restoredSplat;
          delete (terrainMesh.userData as { _restoredSplat?: unknown })._restoredSplat;

          meta.width = sgo.meta?.width ?? 40;
          meta.depth = sgo.meta?.depth ?? 40;
          meta.segments = sgo.meta?.segments ?? 128;
          meta.hillHeight = sgo.meta?.hillHeight ?? 2.8;
          meta.noiseScale = sgo.meta?.noiseScale ?? 0.12;
          meta.terrainSplat = restoredSplat;
          obj3D = terrainMesh;
        } else if (sgo.type === 'mesh') {
          if (sgo.meta?.primitiveKind) {
            const geom = createPrimitiveGeometry(sgo.meta.primitiveKind);
            const mat = new THREE.MeshStandardMaterial({
              side: sgo.meta.primitiveKind === 'plane' ? THREE.DoubleSide : THREE.FrontSide,
            });
            const mesh = new THREE.Mesh(geom, mat);
            mesh.castShadow = !eng.isSoftwareGl;
            mesh.receiveShadow = !eng.isSoftwareGl;
            applyMaterialBindingsToSubtree(
              mesh,
              sgo.materialBindings,
              textureMap,
              sgo.meta?.tileX ?? 1,
              sgo.meta?.tileY ?? 1
            );
            obj3D = mesh;
          } else if (sgo.object3DJson) {
            obj3D = objectLoader.parse(sgo.object3DJson);
            applyMaterialBindingsToSubtree(
              obj3D,
              sgo.materialBindings,
              textureMap,
              sgo.meta?.tileX ?? 1,
              sgo.meta?.tileY ?? 1
            );
          } else {
            obj3D = new THREE.Mesh(
              createPrimitiveGeometry('cube'),
              new THREE.MeshStandardMaterial({ color: 0x60a5fa })
            );
          }
        } else {
          // 'model'
          if (sgo.parentId !== null && restoredModelNodeMap.has(sgo.id)) {
            obj3D = restoredModelNodeMap.get(sgo.id)!;
          } else if (sgo.object3DJson) {
            obj3D = objectLoader.parse(sgo.object3DJson);
            obj3D.traverse((c) => {
              if (c instanceof THREE.Mesh) {
                c.castShadow = !eng.isSoftwareGl;
                c.receiveShadow = !eng.isSoftwareGl;
              }
              const goIdTag = c.userData?._novaGoId;
              if (typeof goIdTag === 'number') {
                restoredModelNodeMap.set(goIdTag, c);
                delete c.userData._novaGoId;
              }
            });
            applyMaterialBindingsToSubtree(
              obj3D,
              sgo.materialBindings,
              textureMap,
              sgo.meta?.tileX ?? 1,
              sgo.meta?.tileY ?? 1
            );
          } else {
            obj3D = new THREE.Group();
          }
        }

        obj3D.position.set(sgo.position[0], sgo.position[1], sgo.position[2]);
        obj3D.rotation.set(sgo.rotation[0], sgo.rotation[1], sgo.rotation[2]);
        obj3D.scale.set(sgo.scale[0], sgo.scale[1], sgo.scale[2]);
        obj3D.visible = sgo.active;
        obj3D.userData.gameObjectId = sgo.id;

        const go: GameObjectData = {
          id: sgo.id,
          name: sgo.name,
          type: sgo.type,
          object3D: obj3D,
          parentId: sgo.parentId ?? null,
          active: sgo.active,
          meta,
          components: Array.isArray(sgo.components) ? sgo.components : [],
        };
        restoredGoMap.set(go.id, go);
        eng.gameObjects.push(go);
      }

      // Pass 2: Attach hierarchy into Three.js scene
      for (const go of eng.gameObjects) {
        if (go.parentId) {
          expandedParents[go.parentId] = true;
          const parentGo = restoredGoMap.get(go.parentId);
          if (parentGo) {
            if (go.object3D.parent !== parentGo.object3D) {
              parentGo.object3D.add(go.object3D);
            }
          } else {
            eng.scene.add(go.object3D);
          }
        } else {
          eng.scene.add(go.object3D);
        }
      }

      // Re-apply reusable material assets after all objects and hierarchy nodes exist.
      const materialById = new Map(eng.materials.map((material) => [material.id, material]));
      for (const gameObject of eng.gameObjects) {
        const material = gameObject.meta.materialId
          ? materialById.get(gameObject.meta.materialId)
          : undefined;
        if (material) applyMaterialAssetToGameObject(gameObject, material, loadedTextures);
      }

      eng.nextId = Math.max(project.nextId || 1, maxId + 1);
      setExpandedHierarchyIds(expandedParents);

      if (project.editorCamera && eng.editorCamera && eng.orbitControls) {
        const [px, py, pz] = project.editorCamera.position;
        const [tx, ty, tz] = project.editorCamera.target;
        eng.editorCamera.position.set(px, py, pz);
        eng.orbitControls.target.set(tx, ty, tz);
        eng.orbitControls.update();
        if (!eng.isPreciseOrtho) {
          sceneGizmoRef.current?.updateFromCamera(eng.editorCamera.quaternion);
        }
      }

      const loadedName =
        project.projectName || file.name.replace(/\.(nova3d|json)$/i, '') || 'MonProjet3D';
      setProjectName(loadedName);

      syncReactObjects();
      const firstSelect =
        eng.gameObjects.find((g) => g.type !== 'camera') || eng.gameObjects[0] || null;
      applySelectionState(firstSelect ? [firstSelect.id] : [], firstSelect?.id ?? null);
      syncCameraEditorVisibility();
      refreshAllColliderVisualizers();
      setTransformRevision((r) => r + 1);
      logConsole(
        `Projet chargé : "${loadedName}" (${eng.gameObjects.length} objets, ${loadedTextures.length} textures, ${restoredModels.length} modèles)`,
        'ok'
      );
    } catch (err) {
      logConsole(
        `Impossible d'ouvrir le projet : ${err instanceof Error ? err.message : String(err)}`,
        'err'
      );
    } finally {
      eng.suppressUndo = false;
      setProjectBusy(null);
    }
  };

  const raycastViewportTarget = (
    clientX: number,
    clientY: number,
    mode: 'model' | 'texture'
  ): {
    point: THREE.Vector3;
    hitGameObject: GameObjectData | null;
    materialIndex?: number;
  } => {
    const eng = engineRef.current;
    const activeCam = eng.activeEditorCamera || eng.editorCamera;
    if (!eng.renderer || !activeCam) {
      return { point: new THREE.Vector3(0, 0, 0), hitGameObject: null };
    }
    const rect = eng.renderer.domElement.getBoundingClientRect();
    _pointerNDC.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    _pointerNDC.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    _raycaster.setFromCamera(_pointerNDC, activeCam);

    const targets = eng.gameObjects
      .filter((g) => {
        if (g.parentId || !g.active) return false;
        if (mode === 'texture') {
          return ['mesh', 'terrain', 'model'].includes(g.type);
        }
        return g.type !== 'camera' && g.type !== 'light';
      })
      .map((g) => g.object3D);

    const hits = _raycaster.intersectObjects(targets, true);
    const validHit = hits.find((h) => {
      if (h.object.userData.editorOnly) return false;
      let cur: THREE.Object3D | null = h.object;
      while (cur) {
        if (!cur.visible) return false;
        cur = cur.parent;
      }
      return true;
    });

    if (validHit) {
      let obj: THREE.Object3D | null = validHit.object;
      while (obj && !obj.userData.gameObjectId) obj = obj.parent;
      const go = obj?.userData.gameObjectId
        ? eng.gameObjects.find((g) => g.id === obj!.userData.gameObjectId) || null
        : null;
      return {
        point: validHit.point.clone(),
        hitGameObject: go,
        materialIndex: validHit.face?.materialIndex,
      };
    }

    const planeHit = _raycaster.ray.intersectPlane(_groundPlane, _dropHitPoint);
    return {
      point: planeHit ? planeHit.clone() : new THREE.Vector3(0, 0, 0),
      hitGameObject: null,
    };
  };

  const hierarchyRows = (() => {
    const rows: Array<{
      go: GameObjectData;
      depth: number;
      hasChildren: boolean;
      isExpanded: boolean;
    }> = [];
    const childrenMap = new Map<number | null, GameObjectData[]>();
    for (const g of objects) {
      const pid = g.parentId ?? null;
      const list = childrenMap.get(pid);
      if (list) list.push(g);
      else childrenMap.set(pid, [g]);
    }
    const visit = (parentId: number | null, depth: number) => {
      const list = childrenMap.get(parentId);
      if (!list) return;
      for (const go of list) {
        const hasChildren = (childrenMap.get(go.id)?.length || 0) > 0;
        const isExpanded = Boolean(expandedHierarchyIds[go.id]);
        rows.push({ go, depth, hasChildren, isExpanded });
        if (hasChildren && isExpanded) {
          visit(go.id, depth + 1);
        }
      }
    };
    visit(null, 0);
    return rows;
  })();

  const DEPTH_PADDING_CLASSES = ['pl-2', 'pl-5', 'pl-8', 'pl-11', 'pl-14', 'pl-16'];

  const getObjectIcon = (type: GameObjectType) => {
    switch (type) {
      case 'empty':
        return <CircleDot className="w-3.5 h-3.5 text-zinc-300 shrink-0" />;
      case 'camera':
        return <Camera className="w-3.5 h-3.5 text-sky-400 shrink-0" />;
      case 'terrain':
        return <Mountain className="w-3.5 h-3.5 text-emerald-400 shrink-0" />;
      case 'light':
        return <Sun className="w-3.5 h-3.5 text-amber-300 shrink-0" />;
      case 'model':
        return <Package className="w-3.5 h-3.5 text-indigo-400 shrink-0" />;
      default:
        return <Box className="w-3.5 h-3.5 text-blue-400 shrink-0" />;
    }
  };

  return (
    <div className="h-screen w-screen flex flex-col bg-[#16171a] text-[#e4e4e7] text-xs overflow-hidden">
      {/* TOP TOOLBAR */}
      <header className="h-11 bg-[#22252a] border-b border-[#32363f] flex items-center justify-between px-3 gap-2 shrink-0 overflow-x-auto">
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="font-bold text-[13px] tracking-wide text-blue-400 mr-1 flex items-center gap-1.5 whitespace-nowrap">
            <Zap className="w-4 h-4 text-blue-400" />
            <span>NOVA ENGINE</span>
          </div>

          <input
            type="text"
            value={projectName}
            onChange={(e) => setProjectName(e.target.value)}
            title="Nom du projet"
            className="w-28 bg-[#15171b] border border-[#353942] rounded px-2 py-1 text-[11px] text-zinc-100 outline-none focus:border-blue-500"
          />

          <button
            type="button"
            onClick={handleSaveProject}
            disabled={projectBusy !== null}
            title="Sauvegarder le projet complet sur votre disque local (.nova3d)"
            className="px-2 py-1 rounded border bg-[#263244] border-[#3d5270] hover:bg-[#314158] text-sky-200 text-[11px] font-medium flex items-center gap-1 cursor-pointer whitespace-nowrap disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{projectBusy === 'save' ? 'Sauvegarde...' : 'Sauvegarder'}</span>
          </button>

          <label
            title="Localiser et ouvrir un projet sauvegardé (.nova3d / .json) depuis votre disque"
            className="px-2 py-1 rounded border bg-[#2c3037] border-[#3d424d] hover:bg-[#363b44] text-zinc-200 text-[11px] font-medium flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <FolderOpen className="w-3.5 h-3.5 text-amber-300" />
            <span>{projectBusy === 'load' ? 'Chargement...' : 'Ouvrir'}</span>
            <input
              type="file"
              accept=".nova3d,.json"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleOpenProjectFile(file);
                e.target.value = '';
              }}
            />
          </label>

          <button
            type="button"
            disabled={!canUndo}
            onClick={() => window.dispatchEvent(new CustomEvent('nova-undo'))}
            title="Annuler la dernière action (Ctrl+Z)"
            className={`px-2 py-1 rounded border text-[11px] flex items-center gap-1 whitespace-nowrap transition-colors ${
              canUndo
                ? 'bg-[#2c3037] border-[#3d424d] text-zinc-200 hover:bg-[#363b44] cursor-pointer'
                : 'bg-[#212429] border-[#2e323a] text-zinc-500 cursor-not-allowed'
            }`}
          >
            <Undo2 className="w-3.5 h-3.5" />
            <span>Undo</span>
          </button>

          <div className="w-px h-5 bg-[#353942] mx-1" />

          <button
            type="button"
            onClick={() => setEditorTool('hand')}
            title="Navigation Main / Pan (Q)"
            className={`px-2 py-1 rounded border text-[11.5px] flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors ${
              editorTool === 'hand'
                ? 'bg-blue-600 border-blue-400 text-white'
                : 'bg-[#2c3037] border-[#3d424d] text-zinc-200 hover:bg-[#363b44]'
            }`}
          >
            <Hand className="w-3.5 h-3.5" />
            <span>Main</span>
          </button>
          <button
            type="button"
            onClick={() => setEditorTool('translate')}
            title="Déplacer (W)"
            className={`px-2 py-1 rounded border text-[11.5px] flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors ${
              editorTool === 'translate'
                ? 'bg-blue-600 border-blue-400 text-white'
                : 'bg-[#2c3037] border-[#3d424d] text-zinc-200 hover:bg-[#363b44]'
            }`}
          >
            <Move className="w-3.5 h-3.5" />
            <span>Déplacer</span>
          </button>
          <button
            type="button"
            onClick={() => setEditorTool('rotate')}
            title="Rotation (E)"
            className={`px-2 py-1 rounded border text-[11.5px] flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors ${
              editorTool === 'rotate'
                ? 'bg-blue-600 border-blue-400 text-white'
                : 'bg-[#2c3037] border-[#3d424d] text-zinc-200 hover:bg-[#363b44]'
            }`}
          >
            <RotateCw className="w-3.5 h-3.5" />
            <span>Rotation</span>
          </button>
          <button
            type="button"
            onClick={() => setEditorTool('scale')}
            title="Échelle (R)"
            className={`px-2 py-1 rounded border text-[11.5px] flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors ${
              editorTool === 'scale'
                ? 'bg-blue-600 border-blue-400 text-white'
                : 'bg-[#2c3037] border-[#3d424d] text-zinc-200 hover:bg-[#363b44]'
            }`}
          >
            <Scale className="w-3.5 h-3.5" />
            <span>Échelle</span>
          </button>
          <button
            type="button"
            onClick={toggleGizmoSpace}
            title="Espace World / Local (X)"
            className="px-2 py-1 rounded border bg-[#2c3037] border-[#3d424d] text-zinc-200 hover:bg-[#363b44] text-[11.5px] flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <Globe className="w-3.5 h-3.5 text-zinc-400" />
            <span>{gizmoSpace === 'world' ? 'World' : 'Local'}</span>
          </button>
          <button
            type="button"
            onClick={focusSelectedObject}
            title="Centrer sur la sélection (F)"
            className="px-2 py-1 rounded border bg-[#2c3037] border-[#3d424d] text-zinc-200 hover:bg-[#363b44] text-[11.5px] flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <Crosshair className="w-3.5 h-3.5 text-zinc-400" />
            <span>Focus</span>
          </button>
          <button
            type="button"
            onClick={handleToggleShowColliders}
            title="Afficher / Masquer les Physics Colliders"
            className={`px-2 py-1 rounded border text-[11.5px] flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors ${
              showColliders
                ? 'bg-emerald-950/70 border-emerald-500/60 text-emerald-300'
                : 'bg-[#2c3037] border-[#3d424d] text-zinc-400 hover:bg-[#363b44]'
            }`}
          >
            {showColliders ? (
              <Eye className="w-3.5 h-3.5" />
            ) : (
              <EyeOff className="w-3.5 h-3.5" />
            )}
            <span>Colliders</span>
          </button>

          <div className="w-px h-5 bg-[#353942] mx-1" />

          <label
            title="Importer des modèles .FBX / .OBJ directement dans les Assets"
            className="px-2.5 py-1 rounded border bg-blue-600 hover:bg-blue-500 border-blue-500 text-white text-[11.5px] font-medium flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <Package className="w-3.5 h-3.5" />
            <span>Importer FBX / OBJ</span>
            <input
              type="file"
              accept=".fbx,.obj"
              multiple
              hidden
              onChange={(e) => {
                if (e.target.files) {
                  handleModelFiles(e.target.files, engineRef.current.currentFolderId);
                }
                e.target.value = '';
              }}
            />
          </label>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={toggleRunStop}
            className={`px-4 py-1.5 rounded border font-semibold text-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
              isPlaying
                ? 'bg-[#451a1a] border-red-500 text-red-200 hover:bg-[#5c2222]'
                : 'bg-[#1a3324] border-emerald-500 text-emerald-200 hover:bg-[#234731]'
            }`}
          >
            {isPlaying ? <Square className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current" />}
            <span>{isPlaying ? 'STOP' : 'RUN'}</span>
          </button>

          <button
            type="button"
            onClick={() => setIsExportOpen(true)}
            className="px-3 py-1.5 rounded border bg-[#2a3140] border-[#465166] hover:bg-[#343d50] text-zinc-100 font-semibold text-[11.5px] flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
          >
            <Download className="w-3.5 h-3.5 text-sky-400" />
            <span>Exporter</span>
          </button>
        </div>
      </header>

      {/* MAIN WORKSPACE */}
      <div className="flex-1 flex min-h-0">
        {/* LEFT: HIERARCHY */}
        <aside className="w-60 bg-[#1c1e22] border-r border-[#2f333b] flex flex-col shrink-0 min-h-0">
          <div className="h-7 bg-[#22252a] border-b border-[#2f333b] px-2 flex items-center justify-between text-[11px] font-semibold text-zinc-300 shrink-0">
            <div className="flex items-center gap-1.5">
              <HierarchyCreateMenu
                selectedParent={
                  selectedObject
                    ? { id: selectedObject.id, name: selectedObject.name }
                    : null
                }
                onCreateEmpty={(parentId) => createEmptyGameObject(parentId)}
                onCreatePrimitive={(kind, parentId) => createPrimitive(kind, parentId)}
                onCreateTerrain={(parentId) => createTerrain(parentId)}
                onCreateLight={(parentId) => createDirectionalLight(parentId)}
                onCreateCamera={(parentId) =>
                  createGameCamera(
                    parentId ? new THREE.Vector3(0, 0, 0) : new THREE.Vector3(0, 3.5, 10),
                    false,
                    parentId
                  )
                }
              />
              <span>Hiérarchie</span>
            </div>
            <div className="flex items-center gap-1.5">
              {selectedIds.length > 1 && (
                <span className="text-[10px] font-mono-num text-blue-300">
                  {selectedIds.length} sél.
                </span>
              )}
              <span className="font-mono-num text-zinc-400">{objects.length}</span>
            </div>
          </div>

          <div
            className="flex-1 overflow-y-auto p-1.5 select-none"
            onClick={(e) => {
              if (e.target === e.currentTarget) selectGameObject(null);
            }}
          >
            {hierarchyRows.map(({ go, depth, hasChildren, isExpanded }) => {
              const isSelected = selectedIds.includes(go.id);
              const isPrimary = go.id === selectedId;
              const colliderCount = go.components.filter((c) => c.enabled).length;
              const padClass =
                DEPTH_PADDING_CLASSES[Math.min(depth, DEPTH_PADDING_CLASSES.length - 1)];
              return (
                <div
                  key={go.id}
                  onClick={(e) => {
                    e.stopPropagation();
                    selectGameObject(go.id, {
                      toggle: e.ctrlKey || e.metaKey,
                      range: e.shiftKey,
                    });
                  }}
                  onDoubleClick={() => {
                    selectGameObject(go.id);
                    focusSelectedObject();
                  }}
                  className={`flex items-center justify-between ${padClass} pr-2 py-1.5 rounded cursor-pointer mb-0.5 gap-1.5 ${
                    isSelected
                      ? isPrimary
                        ? 'bg-[#2c5d87] text-white'
                        : 'bg-[#244869] text-zinc-100'
                      : 'text-zinc-300 hover:bg-[#272a30]'
                  }`}
                >
                  <div className="flex items-center gap-1 min-w-0">
                    {hasChildren ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setExpandedHierarchyIds((prev) => ({
                            ...prev,
                            [go.id]: !prev[go.id],
                          }));
                        }}
                        title={isExpanded ? 'Replier' : 'Déplier'}
                        className="p-0.5 rounded hover:bg-black/25 text-zinc-400 hover:text-white shrink-0 cursor-pointer"
                      >
                        {isExpanded ? (
                          <ChevronDown className="w-3 h-3" />
                        ) : (
                          <ChevronRight className="w-3 h-3" />
                        )}
                      </button>
                    ) : depth > 0 ? (
                      <span className="w-3.5 shrink-0" />
                    ) : null}
                    {getObjectIcon(go.type)}
                    <span className={`truncate text-[11.5px] ${!go.active ? 'opacity-50' : ''}`}>
                      {go.name}
                    </span>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {go.type === 'camera' && go.meta.isMain && (
                      <span className="text-[9.5px] font-semibold text-emerald-300 mr-0.5">
                        Main
                      </span>
                    )}
                    {colliderCount > 0 && (
                      <span
                        title={`${colliderCount} Physics Collider(s)`}
                        className="text-[10px] font-mono-num text-emerald-400 flex items-center gap-0.5"
                      >
                        <Layers className="w-3 h-3" />
                        {colliderCount}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteGameObject(go.id);
                      }}
                      title="Supprimer"
                      className="p-0.5 rounded text-zinc-400 hover:text-red-300 hover:bg-black/20 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </aside>

        {/* CENTER: VIEWPORT & BOTTOM DOCK */}
        <main className="flex-1 flex flex-col min-w-0 min-h-0">
          <div
            ref={viewportWrapperRef}
            onDragOver={(e) => {
              e.preventDefault();
              const eng = engineRef.current;
              const dragged = eng.draggingAsset;
              if (dragged && (dragged.kind === 'model' || dragged.kind === 'texture')) {
                e.dataTransfer.dropEffect = 'copy';
                setIsDragOver(false);
                const { point, hitGameObject } = raycastViewportTarget(
                  e.clientX,
                  e.clientY,
                  dragged.kind
                );
                if (eng.dropPreviewMesh) {
                  eng.dropPreviewMesh.position.set(point.x, point.y + 0.04, point.z);
                  eng.dropPreviewMesh.visible = true;
                }
                if (dragged.kind === 'model') {
                  const selModelCount = dragged.selectedIds
                    ? eng.models.filter((m) => dragged.selectedIds!.includes(m.id)).length
                    : 1;
                  const mod = eng.models.find((m) => m.id === dragged.id);
                  setViewportDropHint(
                    selModelCount > 1
                      ? `Placer ${selModelCount} modèles en (${point.x.toFixed(1)}, ${point.y.toFixed(1)}, ${point.z.toFixed(1)})`
                      : `Placer "${mod?.name || 'Modèle'}" en (${point.x.toFixed(1)}, ${point.y.toFixed(1)}, ${point.z.toFixed(1)})`
                  );
                } else {
                  setViewportDropHint(
                    hitGameObject
                      ? hitGameObject.type === 'terrain'
                        ? `Assigner à la Couche ${eng.sculpt.paintLayerIndex + 1} de "${hitGameObject.name}"`
                        : `Appliquer la texture sur "${hitGameObject.name}"`
                      : 'Survolez un objet 3D pour appliquer la texture'
                  );
                }
              } else if (e.dataTransfer.types.includes('Files')) {
                setIsDragOver(true);
                setViewportDropHint(null);
              }
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                setIsDragOver(false);
                setViewportDropHint(null);
                if (engineRef.current.dropPreviewMesh) {
                  engineRef.current.dropPreviewMesh.visible = false;
                }
              }
            }}
            onDrop={(e) => {
              e.preventDefault();
              const eng = engineRef.current;
              setIsDragOver(false);
              setViewportDropHint(null);
              if (eng.dropPreviewMesh) {
                eng.dropPreviewMesh.visible = false;
              }

              const rawInternal = e.dataTransfer.getData(ASSET_DRAG_MIME);
              if (rawInternal) {
                try {
                  const payload = JSON.parse(rawInternal) as DraggedAssetPayload;
                  if (payload.kind === 'model') {
                    const candidateIds =
                      payload.selectedIds && payload.selectedIds.length > 0
                        ? payload.selectedIds
                        : [payload.id];
                    const selectedMods = eng.models.filter((m) => candidateIds.includes(m.id));
                    if (selectedMods.length > 0) {
                      const { point } = raycastViewportTarget(e.clientX, e.clientY, 'model');
                      recordUndoBefore(
                        selectedMods.length > 1
                          ? `Placer ${selectedMods.length} modèles`
                          : `Placer "${selectedMods[0].name}"`
                      );
                      const spawnedIds: number[] = [];
                      selectedMods.forEach((mod, idx) => {
                        const offsetX = (idx % 3) * 2.4 - (selectedMods.length > 1 ? 1.2 : 0);
                        const offsetZ = Math.floor(idx / 3) * 2.4;
                        const spawnPos = new THREE.Vector3(
                          point.x + offsetX,
                          point.y,
                          point.z + offsetZ
                        );
                        const created = spawnModelIntoScene(mod, spawnPos, true);
                        if (created) spawnedIds.push(created.id);
                      });
                      if (spawnedIds.length > 1) {
                        applySelectionState(spawnedIds, spawnedIds[spawnedIds.length - 1]);
                      }
                      logConsole(
                        selectedMods.length > 1
                          ? `${selectedMods.length} modèles placés dans la scène`
                          : `"${selectedMods[0].name}" placé dans la scène à (${point.x.toFixed(1)}, ${point.y.toFixed(1)}, ${point.z.toFixed(1)})`,
                        'ok'
                      );
                    }
                  } else if (payload.kind === 'texture') {
                    const tex = eng.textures.find((t) => t.id === payload.id);
                    if (tex) {
                      const { hitGameObject, materialIndex } = raycastViewportTarget(
                        e.clientX,
                        e.clientY,
                        'texture'
                      );
                      if (hitGameObject) {
                        const isMultiMatMesh =
                          hitGameObject.object3D instanceof THREE.Mesh &&
                          Array.isArray(hitGameObject.object3D.material) &&
                          hitGameObject.object3D.material.length > 1 &&
                          materialIndex !== undefined;
                        assignTextureToGameObject(
                          hitGameObject,
                          tex,
                          isMultiMatMesh ? materialIndex : undefined
                        );
                        selectGameObject(hitGameObject.id);
                      } else {
                        logConsole(
                          'Déposez la texture directement sur un objet 3D dans la scène.',
                          'warn'
                        );
                      }
                    }
                  }
                } catch {
                  // Ignore malformed internal drag payload
                }
                eng.draggingAsset = null;
                return;
              }

              if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                const files = Array.from(e.dataTransfer.files);
                handleModelFiles(files, eng.currentFolderId);
                handleTextureFiles(files, eng.currentFolderId);
              }
            }}
            className="flex-1 relative bg-[#111317] overflow-hidden min-h-[200px]"
          >
            {/* Isolated WebGL mount container */}
            <div ref={canvasMountRef} className="w-full h-full" />

            {webglError && (
              <div className="absolute inset-0 bg-[#14161a] flex items-center justify-center p-6 z-30">
                <div className="max-w-md text-center bg-[#1e2024] border border-[#32363f] rounded-lg p-5">
                  <div className="text-sm font-semibold text-amber-300 mb-1">
                    Rendu WebGL suspendu
                  </div>
                  <p className="text-xs text-zinc-400">{webglError}</p>
                </div>
              </div>
            )}

            {/* Top-left subtle mode indicator (no backdrop-filter over WebGL) */}
            <div className="absolute top-2.5 left-2.5 flex items-center gap-2 pointer-events-none z-10">
              <div
                className={`px-2.5 py-1 rounded border text-[11px] font-semibold ${
                  isPlaying
                    ? 'bg-[#13261b]/95 border-emerald-500 text-emerald-300'
                    : 'bg-[#181a1f]/90 border-[#32363f] text-zinc-200'
                }`}
              >
                {isPlaying ? `MODE JEU · ${playingCameraName}` : 'MODE ÉDITEUR'}
              </div>

              {!isPlaying && editorTool === 'hand' && (
                <div className="px-2.5 py-1 rounded border bg-[#162235]/90 border-blue-500/70 text-blue-200 text-[11px]">
                  Mode Main (Glisser gauche = Déplacer vue)
                </div>
              )}

              {!isPlaying && isPreciseOrtho && (
                <div className="px-2.5 py-1 rounded border bg-[#0e2233]/95 border-sky-500/80 text-sky-200 text-[11px]">
                  {activeAxisView
                    ? `Vue Très Précise (${activeAxisView.toUpperCase()}) · Glisser gauche : Déplacer · Clic droit : Orbiter`
                    : 'Vue Très Précise (Orthographique)'}
                </div>
              )}

              {!isPlaying && sculptTool === 'neighbor' && (
                <div className="px-2.5 py-1 rounded border bg-[#0f291e]/95 border-emerald-500/80 text-emerald-200 text-[11px] font-medium">
                  {hoveredNeighborDir
                    ? `Cliquer pour ajouter un terrain voisin (${
                        TERRAIN_NEIGHBOR_DIRS.find((d) => d.dir === hoveredNeighborDir)?.label ||
                        hoveredNeighborDir
                      })`
                    : 'Agrandir Terrain (+) · Cliquez sur une tuile + autour du terrain'}
                </div>
              )}

              {!isPlaying && sculptTool !== 'none' && sculptTool !== 'neighbor' && (
                <div className="px-2.5 py-1 rounded border bg-[#2b1f0e]/90 border-amber-500/70 text-amber-200 text-[11px]">
                  {sculptTool === 'paint'
                    ? `Peinture Terrain · Couche ${paintLayerIndex + 1}`
                    : sculptTool === 'set_height'
                    ? `Set Height (Y=${sculptTargetHeight.toFixed(1)}) · Ctrl+Clic échantillonner`
                    : sculptTool === 'flatten'
                    ? 'Terrain : Aplanir Clic'
                    : sculptTool === 'raise'
                    ? 'Terrain : Élever (Shift = Creuser)'
                    : sculptTool === 'lower'
                    ? 'Terrain : Creuser (Shift = Élever)'
                    : 'Terrain : Lisser'}{' '}
                  · {BRUSH_SHAPE_LABELS[brushShape]} ({sculptRadius.toFixed(1)}m)
                </div>
              )}

              {!isPlaying && blenderScaleHud && (
                <div className="px-2.5 py-1 rounded border bg-[#261b0e]/95 border-amber-400 text-amber-100 text-[11px] font-medium">
                  Échelle (S) · <b className="font-mono-num">×{blenderScaleHud.factor.toFixed(2)}</b>{' '}
                  · Axe :{' '}
                  <b className="uppercase">
                    {blenderScaleHud.axis === 'all' ? 'XYZ' : blenderScaleHud.axis}
                  </b>{' '}
                  · Clic gauche / Entrée : Valider · Clic droit / Échap : Annuler
                </div>
              )}
            </div>

            {/* Blender-style dashed scale guide line */}
            {!isPlaying && blenderScaleHud && (
              <svg className="absolute inset-0 w-full h-full pointer-events-none z-20">
                <line
                  x1={blenderScaleHud.centerX}
                  y1={blenderScaleHud.centerY}
                  x2={blenderScaleHud.mouseX}
                  y2={blenderScaleHud.mouseY}
                  stroke={
                    blenderScaleHud.axis === 'x'
                      ? '#f87171'
                      : blenderScaleHud.axis === 'y'
                      ? '#34d399'
                      : blenderScaleHud.axis === 'z'
                      ? '#60a5fa'
                      : '#fbbf24'
                  }
                  strokeWidth="1.75"
                  strokeDasharray="5 4"
                />
                <circle
                  cx={blenderScaleHud.centerX}
                  cy={blenderScaleHud.centerY}
                  r="3.5"
                  fill="#fbbf24"
                />
              </svg>
            )}

            {/* Top-right 3D Navigation Gizmo (X / Y / Z) & shortcuts hint */}
            {!isPlaying && (
              <>
                <div className="hidden xl:block absolute top-2.5 right-[162px] bg-[#181a1f]/85 border border-[#32363f] px-2.5 py-1 rounded text-[10.5px] text-zinc-400 pointer-events-none z-10">
                  <b className="text-zinc-200">Q</b> Main · <b className="text-zinc-200">W/E/R</b> Gizmo ·{' '}
                  <b className="text-zinc-200">S</b> Échelle · <b className="text-zinc-200">Ctrl+Z</b> Undo ·{' '}
                  <b className="text-zinc-200">F</b> Focus · <b className="text-zinc-200">Suppr</b> Effacer
                </div>
                <SceneViewGizmo
                  gizmoRef={sceneGizmoRef}
                  activeAxisView={activeAxisView}
                  isPreciseOrtho={isPreciseOrtho}
                  onTogglePreciseOrtho={togglePreciseOrtho}
                  onSelectAxis={snapCameraToAxisView}
                  onToggleAxisPair={handleToggleAxisPair}
                  onReset3D={resetCameraTo3D}
                />
              </>
            )}

            {/* PiP Camera Preview label */}
            {!isPlaying && selectedObject?.type === 'camera' && (
              <div className="absolute bottom-[148px] right-3 bg-black/80 border border-[#32363f] border-b-0 px-2 py-0.5 text-[10px] text-sky-300 rounded-t pointer-events-none z-10">
                Aperçu Caméra
              </div>
            )}

            {/* Play Mode HUD */}
            {isPlaying && (
              <div className="absolute bottom-3.5 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5 pointer-events-none z-10">
                {activeTriggerBanner && (
                  <div className="bg-[#0e2233]/95 border border-sky-500/70 px-3 py-1 rounded text-[11px] text-sky-200 font-medium">
                    {activeTriggerBanner}
                  </div>
                )}
                <div className="bg-[#12161f]/90 border border-[#32363f] px-3.5 py-1.5 rounded text-[11px] text-zinc-200 flex items-center gap-3 whitespace-nowrap">
                  <span className="font-semibold text-emerald-300">Contrôles Jeu</span>
                  <span className="text-zinc-500">|</span>
                  <span>ZQSD / WASD : Bouger</span>
                  <span>Souris (glisser) : Regarder</span>
                  <span>Espace / Shift : Haut / Bas</span>
                  <span>ESC : Arrêter</span>
                </div>
              </div>
            )}

            {/* Internal Asset Drop Hint */}
            {viewportDropHint && (
              <div className="absolute bottom-3.5 left-1/2 -translate-x-1/2 bg-[#162235]/95 border border-blue-500/80 px-3.5 py-1.5 rounded text-[11px] font-medium text-blue-100 pointer-events-none z-20 whitespace-nowrap">
                {viewportDropHint}
              </div>
            )}

            {/* OS File Drag & Drop Overlay */}
            {isDragOver && (
              <div className="absolute inset-0 bg-blue-600/20 border-2 border-dashed border-blue-400 flex items-center justify-center text-base font-semibold text-white z-20 pointer-events-none">
                Déposez vos fichiers .FBX, .OBJ ou Textures ici pour les ajouter aux Assets
              </div>
            )}
          </div>

          {/* BOTTOM PANEL: ASSETS & CONSOLE */}
          <section className="h-52 bg-[#1c1e22] border-t border-[#2f333b] flex flex-col shrink-0 min-h-0">
            <div className="h-7 bg-[#22252a] border-b border-[#2f333b] px-2.5 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setBottomTab('assets')}
                  className={`px-2.5 py-1 text-[11px] font-semibold border-b-2 cursor-pointer transition-colors ${
                    bottomTab === 'assets'
                      ? 'text-white border-blue-500'
                      : 'text-zinc-400 border-transparent hover:text-zinc-200'
                  }`}
                >
                  Assets & Dossiers
                </button>
                <button
                  type="button"
                  onClick={() => setBottomTab('console')}
                  className={`px-2.5 py-1 text-[11px] font-semibold border-b-2 cursor-pointer transition-colors ${
                    bottomTab === 'console'
                      ? 'text-white border-blue-500'
                      : 'text-zinc-400 border-transparent hover:text-zinc-200'
                  }`}
                >
                  Console ({consoleLogs.length})
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-hidden">
              {bottomTab === 'assets' ? (
                <AssetsBrowser
                  folders={assetFolders}
                  models={models}
                  textures={textures}
                  currentFolderId={currentFolderId}
                  selectedAssetIds={selectedAssetIds}
                  onSelectAssets={setSelectedAssetIds}
                  onDeleteSelectedAssets={handleDeleteSelectedAssets}
                  onNavigateFolder={handleNavigateFolder}
                  onCreateFolder={handleCreateFolder}
                  onRenameFolder={handleRenameFolder}
                  onDeleteFolder={handleDeleteFolder}
                  onMoveAssetToFolder={handleMoveAssetToFolder}
                  onDragAssetStart={(payload) => {
                    engineRef.current.draggingAsset = payload;
                  }}
                  onDragAssetEnd={() => {
                    engineRef.current.draggingAsset = null;
                    setViewportDropHint(null);
                    if (engineRef.current.dropPreviewMesh) {
                      engineRef.current.dropPreviewMesh.visible = false;
                    }
                  }}
                  onImportModels={(files, folderId) => handleModelFiles(files, folderId)}
                  onImportTextures={(files, folderId) => handleTextureFiles(files, folderId)}
                  onTextureClick={(tex) => {
                    const go = engineRef.current.gameObjects.find(
                      (g) => g.id === engineRef.current.selectedId
                    );
                    if (!go || !['mesh', 'terrain', 'model'].includes(go.type)) {
                      logConsole(
                        'Glissez la texture sur un objet 3D ou sélectionnez-le d\'abord.',
                        'warn'
                      );
                      return;
                    }
                    assignTextureToGameObject(go, tex);
                  }}
                  onDeleteModelAsset={handleDeleteModelAsset}
                  onDeleteTextureAsset={handleDeleteTextureAsset}
                />
              ) : (
                <div className="h-full overflow-y-auto p-2 flex flex-col gap-1 font-mono-num text-[11px]">
                  {consoleLogs.map((log) => (
                    <div
                      key={log.id}
                      className={`px-2 py-1 rounded bg-[#17191d] ${
                        log.type === 'warn'
                          ? 'text-amber-300'
                          : log.type === 'err'
                          ? 'text-red-300'
                          : log.type === 'ok'
                          ? 'text-emerald-300'
                          : 'text-zinc-300'
                      }`}
                    >
                      [{log.time}] {log.msg}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        </main>

        {/* RIGHT: INSPECTOR */}
        <aside className="w-80 bg-[#1c1e22] border-l border-[#2f333b] flex flex-col shrink-0 min-h-0">
          <div className="h-7 bg-[#22252a] border-b border-[#2f333b] px-2.5 flex items-center justify-between text-[11px] font-semibold text-zinc-300 shrink-0">
            <span>Inspecteur</span>
            {selectedObjects.length > 1 ? (
              <span className="text-[10px] font-normal text-blue-300">
                {selectedObjects.length} sélectionnés
              </span>
            ) : selectedObject ? (
              <span className="text-[10px] font-normal text-zinc-400">
                {selectedObject.components.length} composant
                {selectedObject.components.length > 1 ? 's' : ''}
              </span>
            ) : null}
          </div>

          <div className="flex-1 overflow-y-auto p-2.5">
            <MaterialLibraryPanel
              materials={materialAssets}
              textures={textures}
              selectedMaterialId={selectedMaterialId}
              assignableSelectionCount={assignableSelectionCount}
              onSelect={setSelectedMaterialId}
              onCreate={handleCreateMaterialAsset}
              onUpdate={handleUpdateMaterialAsset}
              onDelete={handleDeleteMaterialAsset}
              onAssign={handleAssignMaterialAssetToSelection}
            />
            <InspectorPanel
              selectedObject={selectedObject}
              selectedObjects={selectedObjects}
              allObjects={objects}
              textures={textures}
              sculptTool={sculptTool}
              sculptRadius={sculptRadius}
              sculptStrength={sculptStrength}
              sculptTargetHeight={sculptTargetHeight}
              brushShape={brushShape}
              brushHardness={brushHardness}
              brushAngle={brushAngle}
              paintLayerIndex={paintLayerIndex}
              neighborFillMode={neighborFillMode}
              transformRevision={transformRevision}
              editingCollider={editingCollider}
              onRename={handleRename}
              onToggleActive={handleToggleActive}
              onBatchToggleActive={handleBatchToggleActive}
              onBatchAddCollider={handleBatchAddCollider}
              onBatchDeleteSelected={handleBatchDeleteSelected}
              onTransformChange={handleTransformChange}
              onMaterialColorChange={handleMaterialColorChange}
              onMaterialRoughnessChange={handleMaterialRoughnessChange}
              onMaterialMetalnessChange={handleMaterialMetalnessChange}
              onAssignTextureById={handleAssignTextureById}
              onAssignMaterialSlotTexture={handleAssignMaterialSlotTexture}
              onMaterialSlotColorChange={handleMaterialSlotColorChange}
              onTilingChange={handleTilingChange}
              onUploadTextures={(files) =>
                handleTextureFiles(
                  files,
                  engineRef.current.currentFolderId,
                  selectedObject?.id
                )
              }
              onTerrainGenerate={handleTerrainGenerate}
              onTerrainFlatten={handleTerrainFlatten}
              onTerrainFlattenToHeight={handleTerrainFlattenToHeight}
              onSculptToolChange={handleSculptToolChange}
              onSculptRadiusChange={(r) => {
                engineRef.current.sculpt.radius = r;
                setSculptRadius(r);
              }}
              onSculptStrengthChange={(s) => {
                engineRef.current.sculpt.strength = s;
                setSculptStrength(s);
              }}
              onSculptTargetHeightChange={(h) => {
                engineRef.current.sculpt.targetHeight = h;
                setSculptTargetHeight(h);
              }}
              onBrushShapeChange={(shape) => {
                engineRef.current.sculpt.brushShape = shape;
                setBrushShape(shape);
              }}
              onBrushHardnessChange={(hardness) => {
                engineRef.current.sculpt.brushHardness = hardness;
                setBrushHardness(hardness);
              }}
              onBrushAngleChange={(angle) => {
                engineRef.current.sculpt.brushAngle = angle;
                setBrushAngle(angle);
              }}
              onPaintLayerIndexChange={(idx) => {
                engineRef.current.sculpt.paintLayerIndex = idx;
                setPaintLayerIndex(idx);
              }}
              onTerrainLayerTextureChange={handleTerrainLayerTextureChange}
              onTerrainLayerTilingChange={handleTerrainLayerTilingChange}
              onNeighborFillModeChange={(mode) => {
                engineRef.current.neighborFillMode = mode;
                setNeighborFillMode(mode);
              }}
              onCreateNeighborTerrain={createNeighborTerrain}
              onSelectObjectById={(id) => selectGameObject(id)}
              onCameraMainChange={handleCameraMainChange}
              onCameraFovChange={handleCameraFovChange}
              onCameraControlModeChange={handleCameraControlModeChange}
              onCameraSpeedChange={handleCameraSpeedChange}
              onLightColorChange={handleLightColorChange}
              onLightIntensityChange={handleLightIntensityChange}
              onSunSettingsChange={handleSunSettingsChange}
              onAddComponent={handleAddComponent}
              onUpdateComponent={handleUpdateComponent}
              onAutoFitBoxCollider={handleAutoFitBoxCollider}
              onRemoveComponent={handleRemoveComponent}
              onToggleEditCollider={handleToggleEditCollider}
            />
          </div>
        </aside>
      </div>

      {/* EXPORT MODAL */}
      <ExportModal
        isOpen={isExportOpen}
        onClose={() => setIsExportOpen(false)}
        onExportWeb={(name) => {
          const eng = engineRef.current;
          if (!eng.scene || !eng.hemiLight) return;
          const file = exportWebHtml(name, eng.scene, eng.hemiLight, eng.gameObjects);
          setIsExportOpen(false);
          logConsole(`Jeu exporté pour navigateur : ${file}`, 'ok');
        }}
        onExportPc={async (name) => {
          const eng = engineRef.current;
          if (!eng.scene || !eng.hemiLight) return;
          const file = await exportPcZip(name, eng.scene, eng.hemiLight, eng.gameObjects);
          setIsExportOpen(false);
          logConsole(`Package PC exporté : ${file}`, 'ok');
        }}
      />
    </div>
  );
}
