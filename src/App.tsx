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
  PenTool,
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
import { EditModeToolbar } from './components/EditModeToolbar';
import { EditOperatorPanel } from './components/EditOperatorPanel';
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
import { resolveUnityClickSelectionId } from './engine/scenePicking';
import {
  autoDetectCarWheels,
  CarControllerRuntime,
  createDefaultCarControllerComponent,
  HIERARCHY_DRAG_MIME,
  type HierarchyDragPayload,
} from './engine/carControllerPhysics';
import {
  CameraTpsRuntime,
  createDefaultCameraTpsComponent,
} from './engine/cameraTps';
import {
  applyMaterialAssetToGameObject,
  createDefaultMaterialAsset,
  updateMaterialAssetOnAssignedObjects,
} from './engine/materialSystem';
import { normalizeImportedModelRoot } from './engine/modelImport';
import {
  EditModeVisuals,
  pickEditElement,
  pickLoopCutEdge,
  pickKnifeSnapPoint,
  selectElementsInScreenBox,
} from './engine/editModeVisuals';
import {
  buildBufferGeometryFromPolyMesh,
  buildEdgeMap,
  edgeKey,
  isPolyFaceHidden,
  polyMeshFromBufferGeometry,
  recalculateBoxUVs,
} from './engine/polyMesh';
import {
  applyKnifeCut,
  applyLoopCut,
  bevelEdges,
  bridgeSelection,
  cloneMeshForEditSnapshot,
  computeLoopCutPreviewLines,
  deleteOrDissolveSelection,
  duplicateSelection,
  extrudeEdges,
  extrudeFacesIndividual,
  extrudeFacesRegion,
  extrudeVertices,
  fillSelection,
  findEdgeLoop,
  findFaceLoop,
  findLoopCutRing,
  type LoopCutSegment,
  flipFaceNormals,
  getSelectedVertexIds,
  growOrShrinkSelection,
  insetFaces,
  mergeVertices,
  mirrorSelectedVertices,
  pokeFaces,
  recalculateNormalsOutward,
  selectLinked,
  separateSelectedFaces,
  smoothSelectedVertices,
  subdivideSelection,
  syncSelectionSetsAfterModeChange,
  triangulateFaces,
} from './engine/polyMeshOps';
import {
  buildUvPreviewPolygons,
  cubeUvProjection,
  cylinderUvProjection,
  markSeamEdges,
  projectFromViewUv,
  resetUvFaces,
  resolveUvTargetFaces,
  smartUvProject,
  sphereUvProjection,
  uvUnwrapIslands,
} from './engine/uvUnwrap';
import type {
  EditAxisLock,
  EditDeleteMode,
  EditMeshStats,
  EditMergeMode,
  EditModalHudState,
  EditModalToolKind,
  EditOperatorKind,
  EditOperatorPanelData,
  EditOperatorParams,
  EditPopupMenuKind,
  EditSelectionMode,
  KnifeCutPoint,
  PolyMeshData,
  UvPreviewPolygon,
  UvUnwrapMethod,
} from './types/editMode';

interface LastEditOperatorRecord {
  id: string;
  kind: EditOperatorKind;
  label: string;
  preMesh: PolyMeshData;
  preSelVerts: Set<number>;
  preSelEdges: Set<string>;
  preSelFaces: Set<number>;
  preSelectionMode: EditSelectionMode;
  preActiveVertId: number | null;
  params: EditOperatorParams;
  moveVerts?: Set<number>;
  localPivot?: THREE.Vector3;
  rotateViewLocalAxis?: THREE.Vector3;
  extrudeNormalLocal?: THREE.Vector3;
  targetFaces?: Set<number>;
  bevelEdgeKeys?: Set<string>;
  loopCutStartEdgeKey?: string;
  meshMatrixWorld?: THREE.Matrix4;
  camProjViewMatrix?: THREE.Matrix4;
}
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

function expandWorldBoxForObject(root: THREE.Object3D, targetBox: THREE.Box3): boolean {
  root.updateMatrixWorld(true);
  let hasMesh = false;
  const stack: THREE.Object3D[] = [root];
  const v = new THREE.Vector3();
  const tempBox = new THREE.Box3();

  while (stack.length > 0) {
    const node = stack.pop()!;
    if (node.userData?.editorOnly) continue;

    if (node instanceof THREE.Mesh && node.geometry) {
      const geom = node.geometry as THREE.BufferGeometry;
      const posAttr = geom.attributes?.position;
      if (posAttr && posAttr.count > 0) {
        hasMesh = true;
        if (posAttr.count <= 8000) {
          for (let i = 0; i < posAttr.count; i++) {
            v.fromBufferAttribute(posAttr, i).applyMatrix4(node.matrixWorld);
            targetBox.expandByPoint(v);
          }
        } else {
          if (!geom.boundingBox) geom.computeBoundingBox();
          if (geom.boundingBox) {
            tempBox.copy(geom.boundingBox).applyMatrix4(node.matrixWorld);
            targetBox.union(tempBox);
          }
        }
      }
    }

    for (let i = 0; i < node.children.length; i++) {
      stack.push(node.children[i]);
    }
  }

  return hasMesh;
}

function computeSelectionWorldCenter(targets: GameObjectData[], outCenter: THREE.Vector3): void {
  const combinedBox = new THREE.Box3();
  const objBox = new THREE.Box3();
  const tmpPos = new THREE.Vector3();

  for (const g of targets) {
    objBox.makeEmpty();
    const hasMesh = expandWorldBoxForObject(g.object3D, objBox);
    if (hasMesh && !objBox.isEmpty()) {
      combinedBox.union(objBox);
    } else {
      g.object3D.updateMatrixWorld(true);
      g.object3D.getWorldPosition(tmpPos);
      combinedBox.expandByPoint(tmpPos);
    }
  }

  if (!combinedBox.isEmpty()) {
    combinedBox.getCenter(outCenter);
  } else {
    outCenter.set(0, 0, 0);
  }
}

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
  const [draggingAssetKind, setDraggingAssetKind] = useState<DraggedAssetPayload['kind'] | null>(
    null
  );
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
  const [editModeActive, setEditModeActive] = useState(false);
  const [editTargetGoId, setEditTargetGoId] = useState<number | null>(null);
  const [editSelectionMode, setEditSelectionMode] = useState<EditSelectionMode>('face');
  const [editXray, setEditXray] = useState(false);
  const [editStats, setEditStats] = useState<EditMeshStats>({
    vertices: 0,
    edges: 0,
    faces: 0,
    selectedVertices: 0,
    selectedEdges: 0,
    selectedFaces: 0,
  });
  const [editSelectionCenter, setEditSelectionCenter] = useState<{
    x: number;
    y: number;
    z: number;
  } | null>(null);
  const [editModalTool, setEditModalTool] = useState<EditModalToolKind>('none');
  const [editModalHud, setEditModalHud] = useState<EditModalHudState | null>(null);
  const [editPopupMenu, setEditPopupMenu] = useState<EditPopupMenuKind>(null);
  const [editLastOperator, setEditLastOperator] = useState<EditOperatorPanelData | null>(null);
  const [sceneExpanded, setSceneExpanded] = useState(false);
  const [objectApplyMenuOpen, setObjectApplyMenuOpen] = useState(false);
  const [objectApplyMenuPos, setObjectApplyMenuPos] = useState<{ x: number; y: number } | null>(null);
  const objectApplyMenuOpenRef = useRef(false);
  objectApplyMenuOpenRef.current = objectApplyMenuOpen;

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
    multiSelectPivot: THREE.Group | null;
    multiSelectDrag: {
      pivotStartPos: THREE.Vector3;
      pivotStartQuat: THREE.Quaternion;
      pivotStartQuatInv: THREE.Quaternion;
      items: Array<{
        go: GameObjectData;
        startWorldPos: THREE.Vector3;
        startWorldQuat: THREE.Quaternion;
        startLocalScale: THREE.Vector3;
        parentInvMatrixWorld: THREE.Matrix4;
        parentInvWorldQuat: THREE.Quaternion;
      }>;
    } | null;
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
    carRuntime: CarControllerRuntime;
    cameraTpsRuntime: CameraTpsRuntime;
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
    editMode: {
      active: boolean;
      goId: number | null;
      targetMesh: THREE.Mesh | null;
      polyMesh: PolyMeshData | null;
      selectionMode: EditSelectionMode;
      xray: boolean;
      selVerts: Set<number>;
      selEdges: Set<string>;
      selFaces: Set<number>;
      activeVertId: number | null;
      visuals: EditModeVisuals | null;
      gizmoDrag: {
        startPositions: Map<number, THREE.Vector3>;
        startPivotMatrixWorld: THREE.Matrix4;
        undoSnap: UndoSnapshot;
      } | null;
      modal: {
        tool: EditModalToolKind;
        axis: EditAxisLock;
        startMesh: PolyMeshData;
        startVerts: Set<number>;
        startEdges: Set<string>;
        startFaces: Set<number>;
        startClientX: number;
        startClientY: number;
        lastClientX: number;
        lastClientY: number;
        worldPivot: THREE.Vector3;
        localPivot: THREE.Vector3;
        screenCenter: { x: number; y: number };
        startDist: number;
        moveVerts: Set<number>;
        startVertPositions: Map<number, THREE.Vector3>;
        extrudeNormalLocal: THREE.Vector3;
        extrudeIndividualGroups?: Array<{ vertIds: number[]; normal: THREE.Vector3 }>;
        loopCutCuts: number;
        loopCutSlideT: number;
        loopCutHover: { edgeKey: string; faceId: number; slideT: number } | null;
        loopCutPhase?: 'hover' | 'slide';
        loopCutRing?: LoopCutSegment[];
        loopCutStartEdgeKey?: string;
        loopCutSlideSpan?: { aLocal: THREE.Vector3; bLocal: THREE.Vector3 };
        loopCutSlideAnchorX?: number;
        loopCutSlideAnchorY?: number;
        bevelEdgeKeys: Set<string>;
        bevelSegments: number;
        bevelWidth: number;
        knifePoints: KnifeCutPoint[];
        boxDragging: boolean;
        boxStartX: number;
        boxStartY: number;
        undoSnap: UndoSnapshot;
        lastDeltaLocal: THREE.Vector3;
        lastAngleDeg: number;
        lastRotateAxis: 'x' | 'y' | 'z' | 'view';
        lastRotateLocalAxis: THREE.Vector3;
        lastScaleVec: THREE.Vector3;
        lastExtrudeDist: number;
        lastInsetThickness: number;
      } | null;
      lastOperator: LastEditOperatorRecord | null;
    };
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
    multiSelectPivot: null,
    multiSelectDrag: null,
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
    carRuntime: new CarControllerRuntime(),
    cameraTpsRuntime: new CameraTpsRuntime(),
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
    editMode: {
      active: false,
      goId: null,
      targetMesh: null,
      polyMesh: null,
      selectionMode: 'face',
      xray: false,
      selVerts: new Set(),
      selEdges: new Set(),
      selFaces: new Set(),
      activeVertId: null,
      visuals: null,
      gizmoDrag: null,
      modal: null,
      lastOperator: null,
    },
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
        includeMeshGeometry?: boolean;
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
        includeMeshGeometry: opts?.includeMeshGeometry,
        editModePolyMesh:
          eng.editMode.active && eng.editMode.polyMesh
            ? cloneMeshForEditSnapshot(eng.editMode.polyMesh)
            : undefined,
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
      syncColliderVisualizers(go, show, eng.selectedIds.includes(go.id), editCompId, eng.gameObjects);
    }
  }, []);

  const syncObjectTransformGizmo = useCallback(() => {
    const eng = engineRef.current;
    if (!eng.transformControls || eng.editMode.active) return;

    if (
      eng.isPlaying ||
      eng.editorTool === 'hand' ||
      eng.sculpt.tool !== 'none' ||
      eng.blenderScale !== null ||
      eng.selectedIds.length === 0
    ) {
      eng.transformControls.detach();
      return;
    }

    if (eng.selectedIds.length === 1) {
      const sel = eng.gameObjects.find((g) => g.id === eng.selectedId) || null;
      const isEditingThisCollider = Boolean(
        sel && eng.editingCollider && eng.editingCollider.goId === sel.id
      );
      if (!sel || isEditingThisCollider || !eng.multiSelectPivot) {
        eng.transformControls.detach();
        return;
      }

      const center = new THREE.Vector3();
      computeSelectionWorldCenter([sel], center);
      eng.multiSelectPivot.position.copy(center);
      sel.object3D.updateMatrixWorld(true);
      sel.object3D.getWorldQuaternion(eng.multiSelectPivot.quaternion);
      eng.multiSelectPivot.scale.set(1, 1, 1);
      eng.multiSelectPivot.updateMatrixWorld(true);
      eng.transformControls.attach(eng.multiSelectPivot);
      return;
    }

    const selectedSet = new Set(eng.selectedIds);
    const topSelected = eng.gameObjects.filter((g) => {
      if (!selectedSet.has(g.id)) return false;
      let pid = g.parentId ?? null;
      while (pid) {
        if (selectedSet.has(pid)) return false;
        const p = eng.gameObjects.find((x) => x.id === pid);
        pid = p?.parentId ?? null;
      }
      return true;
    });

    if (topSelected.length === 0 || !eng.multiSelectPivot) {
      eng.transformControls.detach();
      return;
    }

    const center = new THREE.Vector3();
    computeSelectionWorldCenter(topSelected, center);

    eng.multiSelectPivot.position.copy(center);
    eng.multiSelectPivot.quaternion.identity();
    eng.multiSelectPivot.scale.set(1, 1, 1);
    eng.multiSelectPivot.updateMatrixWorld(true);
    eng.transformControls.attach(eng.multiSelectPivot);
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

  const findEditableMeshForGo = useCallback((go: GameObjectData | null | undefined): THREE.Mesh | null => {
    if (!go || (go.type !== 'mesh' && go.type !== 'model')) return null;
    if (go.object3D instanceof THREE.Mesh && !go.object3D.userData.editorOnly && go.object3D.geometry) {
      return go.object3D;
    }
    let found: THREE.Mesh | null = null;
    go.object3D.traverse((c) => {
      if (!found && c instanceof THREE.Mesh && !c.userData.editorOnly && c.geometry) {
        found = c;
      }
    });
    return found;
  }, []);

  const syncEditStatsAndPivot = useCallback((attachGizmo = true) => {
    const eng = engineRef.current;
    const em = eng.editMode;
    if (!em.active || !em.polyMesh || !em.targetMesh || !em.visuals) {
      setEditSelectionCenter(null);
      return;
    }
    const edgeMap = buildEdgeMap(em.polyMesh);
    const selVerts = getSelectedVertexIds(
      em.polyMesh,
      em.selectionMode,
      em.selVerts,
      em.selEdges,
      em.selFaces
    );
    setEditStats({
      vertices: em.polyMesh.vertices.size,
      edges: edgeMap.size,
      faces: em.polyMesh.faces.size,
      selectedVertices: selVerts.size,
      selectedEdges: em.selEdges.size,
      selectedFaces: em.selFaces.size,
      seams: em.polyMesh.seamEdges.size,
    });

    em.visuals.syncTransform(em.targetMesh);
    em.visuals.rebuildOverlays(
      em.polyMesh,
      em.selectionMode,
      em.selVerts,
      em.selEdges,
      em.selFaces,
      em.activeVertId,
      em.xray
    );

    if (selVerts.size === 0) {
      setEditSelectionCenter(null);
      if (attachGizmo) eng.transformControls?.detach();
      return;
    }

    const localCenter = new THREE.Vector3();
    let count = 0;
    for (const vid of selVerts) {
      const v = em.polyMesh.vertices.get(vid);
      if (v) {
        localCenter.add(v.pos);
        count++;
      }
    }
    if (count > 0) localCenter.divideScalar(count);
    setEditSelectionCenter({
      x: Number(localCenter.x.toFixed(4)),
      y: Number(localCenter.y.toFixed(4)),
      z: Number(localCenter.z.toFixed(4)),
    });

    if (attachGizmo && !em.gizmoDrag) {
      em.targetMesh.updateMatrixWorld(true);
      const worldCenter = localCenter.clone().applyMatrix4(em.targetMesh.matrixWorld);
      const meshQuat = new THREE.Quaternion();
      em.targetMesh.getWorldQuaternion(meshQuat);
      em.visuals.editPivot.position.copy(worldCenter);
      em.visuals.editPivot.quaternion.copy(meshQuat);
      em.visuals.editPivot.scale.set(1, 1, 1);
      em.visuals.editPivot.updateMatrixWorld(true);

      if (
        eng.transformControls &&
        !eng.isPlaying &&
        eng.editorTool !== 'hand' &&
        em.modal === null
      ) {
        eng.transformControls.attach(em.visuals.editPivot);
      } else {
        eng.transformControls?.detach();
      }
    }
  }, []);

  const commitPolyMeshToGeometry = useCallback(
    (markCustomGeometry = true, attachGizmo = true) => {
      const eng = engineRef.current;
      const em = eng.editMode;
      if (!em.active || !em.polyMesh || !em.targetMesh) return;

      const built = buildBufferGeometryFromPolyMesh(em.polyMesh);
      em.targetMesh.geometry.dispose();
      em.targetMesh.geometry = built.geometry;

      if (markCustomGeometry && em.goId !== null) {
        const go = eng.gameObjects.find((g) => g.id === em.goId);
        if (go && go.meta.primitiveKind) {
          go.meta.primitiveKind = undefined;
        }
      }

      syncEditStatsAndPivot(attachGizmo);
    },
    [syncEditStatsAndPivot]
  );

  const pruneEditSelectionSets = useCallback(() => {
    const em = engineRef.current.editMode;
    if (!em.polyMesh) return;
    for (const vid of Array.from(em.selVerts)) {
      if (!em.polyMesh.vertices.has(vid)) em.selVerts.delete(vid);
    }
    if (em.activeVertId !== null && !em.polyMesh.vertices.has(em.activeVertId)) {
      em.activeVertId = null;
    }
    const edgeMap = buildEdgeMap(em.polyMesh);
    for (const ek of Array.from(em.selEdges)) {
      if (!edgeMap.has(ek)) em.selEdges.delete(ek);
    }
    for (const fid of Array.from(em.selFaces)) {
      if (!em.polyMesh.faces.has(fid)) em.selFaces.delete(fid);
    }
  }, []);

  const exitEditMode = useCallback(() => {
    const eng = engineRef.current;
    const em = eng.editMode;
    if (!em.active) return;

    if (em.modal) {
      em.polyMesh = em.modal.startMesh;
      em.selVerts = new Set(em.modal.startVerts);
      em.selEdges = new Set(em.modal.startEdges);
      em.selFaces = new Set(em.modal.startFaces);
      if (em.targetMesh) {
        const built = buildBufferGeometryFromPolyMesh(em.polyMesh);
        em.targetMesh.geometry.dispose();
        em.targetMesh.geometry = built.geometry;
      }
      em.modal = null;
    }

    if (
      em.polyMesh &&
      em.targetMesh &&
      ((em.polyMesh.hiddenFaces?.size ?? 0) > 0 || (em.polyMesh.hiddenVerts?.size ?? 0) > 0)
    ) {
      em.polyMesh.hiddenFaces?.clear();
      em.polyMesh.hiddenVerts?.clear();
      const built = buildBufferGeometryFromPolyMesh(em.polyMesh);
      em.targetMesh.geometry.dispose();
      em.targetMesh.geometry = built.geometry;
    }

    em.active = false;
    em.goId = null;
    em.targetMesh = null;
    em.polyMesh = null;
    em.selVerts.clear();
    em.selEdges.clear();
    em.selFaces.clear();
    em.activeVertId = null;
    em.gizmoDrag = null;
    em.lastOperator = null;

    if (em.visuals) {
      em.visuals.setVisible(false);
      em.visuals.setPreviewLines([]);
      em.visuals.setSnapMarker(null);
    }
    if (eng.orbitControls) eng.orbitControls.enabled = true;
    if (eng.renderer) {
      eng.renderer.domElement.style.cursor = eng.editorTool === 'hand' ? 'grab' : 'default';
    }

    setEditModeActive(false);
    setEditTargetGoId(null);
    setEditModalTool('none');
    setEditModalHud(null);
    setEditPopupMenu(null);
    setEditSelectionCenter(null);
    setEditLastOperator(null);

    syncObjectTransformGizmo();
    refreshAllColliderVisualizers();
  }, [refreshAllColliderVisualizers, syncObjectTransformGizmo]);

  const enterEditMode = useCallback(
    (targetGoId?: number) => {
      const eng = engineRef.current;
      if (eng.isPlaying) return;
      const goId = targetGoId ?? eng.selectedId;
      const go = eng.gameObjects.find((g) => g.id === goId);
      const mesh = findEditableMeshForGo(go);
      if (!go || !mesh) {
        logConsole(
          'Sélectionnez un objet Mesh ou Modèle pour activer le Mode Édition.',
          'warn'
        );
        return;
      }
      if (eng.editMode.active && eng.editMode.goId === go.id) return;
      if (eng.editMode.active) exitEditMode();

      if (eng.selectedIds.length !== 1 || eng.selectedId !== go.id) {
        eng.selectedIds = [go.id];
        eng.selectedId = go.id;
        setSelectedIds([go.id]);
        setSelectedId(go.id);
      }

      eng.sculpt.tool = 'none';
      setSculptToolState('none');
      if (eng.terrainBrushGroup) eng.terrainBrushGroup.group.visible = false;
      eng.editingCollider = null;
      eng.colliderDrag = null;
      setEditingCollider(null);

      const polyMesh = polyMeshFromBufferGeometry(mesh.geometry);
      const em = eng.editMode;
      em.active = true;
      em.goId = go.id;
      em.targetMesh = mesh;
      em.polyMesh = polyMesh;
      em.selVerts.clear();
      em.selEdges.clear();
      em.selFaces.clear();
      em.activeVertId = null;
      em.modal = null;
      em.gizmoDrag = null;
      em.lastOperator = null;

      commitPolyMeshToGeometry(false, true);
      if (em.visuals) {
        em.visuals.setVisible(true);
        em.visuals.setPreviewLines([]);
        em.visuals.setSnapMarker(null);
      }

      setEditModeActive(true);
      setEditTargetGoId(go.id);
      setEditSelectionMode(em.selectionMode);
      setEditXray(em.xray);
      setEditModalTool('none');
      setEditModalHud(null);
      setEditPopupMenu(null);
      setEditLastOperator(null);
      refreshAllColliderVisualizers();
      logConsole(
        `Mode Édition activé sur "${go.name}" (${polyMesh.vertices.size} sommets, ${polyMesh.faces.size} faces)`,
        'ok'
      );
    },
    [commitPolyMeshToGeometry, exitEditMode, findEditableMeshForGo, logConsole, refreshAllColliderVisualizers]
  );

  const toggleEditMode = useCallback(() => {
    const eng = engineRef.current;
    if (eng.editMode.active) {
      exitEditMode();
    } else {
      enterEditMode();
    }
  }, [enterEditMode, exitEditMode]);

  const setEditSelectionModeHandler = useCallback(
    (nextMode: EditSelectionMode) => {
      const em = engineRef.current.editMode;
      if (!em.active || !em.polyMesh) return;
      if (em.selectionMode !== nextMode) {
        const converted = syncSelectionSetsAfterModeChange(
          em.polyMesh,
          em.selectionMode,
          nextMode,
          em.selVerts,
          em.selEdges,
          em.selFaces
        );
        em.selVerts = converted.verts;
        em.selEdges = converted.edges;
        em.selFaces = converted.faces;
        em.selectionMode = nextMode;
        setEditSelectionMode(nextMode);
        syncEditStatsAndPivot(true);
      }
    },
    [syncEditStatsAndPivot]
  );

  const toggleEditXray = useCallback(() => {
    const em = engineRef.current.editMode;
    if (!em.active) return;
    em.xray = !em.xray;
    setEditXray(em.xray);
    syncEditStatsAndPivot(false);
  }, [syncEditStatsAndPivot]);

  const executeEditOperatorRecord = useCallback(
    (record: LastEditOperatorRecord): { islandCount: number; faceCount: number } | undefined => {
      const eng = engineRef.current;
      const em = eng.editMode;
      if (!em.active || !em.targetMesh) return undefined;

      const working = cloneMeshForEditSnapshot(record.preMesh);
      em.selectionMode = record.preSelectionMode;
      setEditSelectionMode(record.preSelectionMode);
      em.selVerts = new Set(record.preSelVerts);
      em.selEdges = new Set(record.preSelEdges);
      em.selFaces = new Set(record.preSelFaces);
      em.activeVertId = record.preActiveVertId;

      const p = record.params;
      let uvStats: { islandCount: number; faceCount: number } | undefined;
      let uvPreview: UvPreviewPolygon[] | undefined;

      if (record.kind === 'grab') {
        const dx = p.dx ?? 0;
        const dy = p.dy ?? 0;
        const dz = p.dz ?? 0;
        const verts =
          record.moveVerts ??
          getSelectedVertexIds(
            working,
            record.preSelectionMode,
            record.preSelVerts,
            record.preSelEdges,
            record.preSelFaces
          );
        for (const vid of verts) {
          const v = working.vertices.get(vid);
          if (v) {
            v.pos.x += dx;
            v.pos.y += dy;
            v.pos.z += dz;
          }
        }
      } else if (record.kind === 'rotate') {
        const angleRad = THREE.MathUtils.degToRad(p.angleDeg ?? 0);
        const pivot = record.localPivot ?? new THREE.Vector3();
        let localAxis = (record.rotateViewLocalAxis ?? new THREE.Vector3(0, 0, 1)).clone();
        if (p.rotateAxis === 'x' || p.rotateAxis === 'y' || p.rotateAxis === 'z') {
          const worldAxis =
            p.rotateAxis === 'x'
              ? new THREE.Vector3(1, 0, 0)
              : p.rotateAxis === 'y'
              ? new THREE.Vector3(0, 1, 0)
              : new THREE.Vector3(0, 0, 1);
          if (record.meshMatrixWorld) {
            const invWorld = record.meshMatrixWorld.clone().invert();
            localAxis = worldAxis.transformDirection(invWorld).normalize();
          } else {
            localAxis = worldAxis;
          }
        }
        const rotQuat = new THREE.Quaternion().setFromAxisAngle(localAxis, angleRad);
        const rel = new THREE.Vector3();
        const verts =
          record.moveVerts ??
          getSelectedVertexIds(
            working,
            record.preSelectionMode,
            record.preSelVerts,
            record.preSelEdges,
            record.preSelFaces
          );
        for (const vid of verts) {
          const v = working.vertices.get(vid);
          if (v) {
            rel.copy(v.pos).sub(pivot).applyQuaternion(rotQuat);
            v.pos.copy(pivot).add(rel);
          }
        }
      } else if (record.kind === 'scale') {
        const sx = p.sx ?? 1;
        const sy = p.sy ?? 1;
        const sz = p.sz ?? 1;
        const pivot = record.localPivot ?? new THREE.Vector3();
        const verts =
          record.moveVerts ??
          getSelectedVertexIds(
            working,
            record.preSelectionMode,
            record.preSelVerts,
            record.preSelEdges,
            record.preSelFaces
          );
        for (const vid of verts) {
          const v = working.vertices.get(vid);
          if (v) {
            v.pos.set(
              pivot.x + (v.pos.x - pivot.x) * sx,
              pivot.y + (v.pos.y - pivot.y) * sy,
              pivot.z + (v.pos.z - pivot.z) * sz
            );
          }
        }
      } else if (record.kind === 'extrude') {
        const dist = p.distance ?? 0;
        if (record.preSelectionMode === 'face' || record.preSelFaces.size > 0) {
          const res = extrudeFacesRegion(working, record.preSelFaces);
          em.selFaces = res.newFaceIds;
          for (const vid of res.newVertIds) {
            const v = working.vertices.get(vid);
            if (v) v.pos.addScaledVector(res.avgNormal, dist);
          }
        } else if (record.preSelectionMode === 'edge') {
          const res = extrudeEdges(working, record.preSelEdges);
          em.selEdges = res.newEdgeKeys;
          for (const vid of res.newVertIds) {
            const v = working.vertices.get(vid);
            if (v) v.pos.addScaledVector(res.avgNormal, dist);
          }
        } else {
          const res = extrudeVertices(working, record.preSelVerts);
          em.selVerts = res.newVertIds;
          const n = new THREE.Vector3(0, 1, 0);
          for (const vid of res.newVertIds) {
            const v = working.vertices.get(vid);
            if (v) v.pos.addScaledVector(n, dist);
          }
        }
      } else if (record.kind === 'extrude_individual') {
        const dist = p.distance ?? 0;
        const res = extrudeFacesIndividual(working, record.preSelFaces);
        em.selFaces = res.newFaceIds;
        for (const grp of res.groups) {
          for (const vid of grp.vertIds) {
            const v = working.vertices.get(vid);
            if (v) v.pos.addScaledVector(grp.normal, dist);
          }
        }
      } else if (record.kind === 'inset') {
        const targetFaces = record.targetFaces ?? record.preSelFaces;
        const res = insetFaces(working, targetFaces, p.thickness ?? 0.18, p.depth ?? 0);
        em.selFaces = res.newFaceIds;
      } else if (record.kind === 'bevel') {
        const edgeKeys = record.bevelEdgeKeys ?? record.preSelEdges;
        const res = bevelEdges(working, edgeKeys, p.width ?? 0.06, p.segments ?? 1);
        if (record.preSelectionMode === 'face') {
          em.selFaces = res.newFaceIds;
        }
      } else if (record.kind === 'loop_cut') {
        if (record.loopCutStartEdgeKey) {
          const ring = findLoopCutRing(working, record.loopCutStartEdgeKey);
          if (ring.length > 0) {
            const cuts = p.cuts ?? 1;
            const slide = p.slide ?? 0.5;
            const res = applyLoopCut(working, ring, cuts, slide);
            if (res.newEdgeKeys.size > 0) {
              em.selEdges = res.newEdgeKeys;
              em.selectionMode = 'edge';
              setEditSelectionMode('edge');
            }
          }
        }
      } else if (record.kind === 'subdivide') {
        const res = subdivideSelection(
          working,
          record.preSelectionMode,
          record.preSelVerts,
          record.preSelEdges,
          record.preSelFaces,
          p.cuts ?? 1,
          p.smooth ?? 0
        );
        if (record.preSelectionMode === 'face' && res.newFaceIds.size > 0) {
          em.selFaces = res.newFaceIds;
        } else if (record.preSelectionMode === 'edge' && res.newEdgeKeys.size > 0) {
          em.selEdges = res.newEdgeKeys;
        } else if (record.preSelectionMode === 'vertex' && res.newVertIds.size > 0) {
          em.selVerts = res.newVertIds;
        }
      } else if (record.kind === 'smooth_verts') {
        const verts = getSelectedVertexIds(
          working,
          record.preSelectionMode,
          record.preSelVerts,
          record.preSelEdges,
          record.preSelFaces
        );
        smoothSelectedVertices(working, verts, p.factor ?? 0.5, p.repeat ?? 1);
      } else if (record.kind === 'poke') {
        const res = pokeFaces(working, record.preSelFaces, p.pokeOffset ?? 0);
        if (record.preSelectionMode === 'face' && record.preSelFaces.size > 0) {
          em.selFaces = res.newFaceIds;
        }
      } else if (record.kind === 'merge_distance') {
        const allVerts = new Set(working.vertices.keys());
        mergeVertices(working, allVerts, 'distance', record.preActiveVertId, p.threshold ?? 0.01);
      } else if (
        record.kind === 'uv_unwrap' ||
        record.kind === 'uv_smart_project' ||
        record.kind === 'uv_cube_project' ||
        record.kind === 'uv_cylinder_project' ||
        record.kind === 'uv_sphere_project' ||
        record.kind === 'uv_project_view' ||
        record.kind === 'uv_reset'
      ) {
        const resolved = resolveUvTargetFaces(
          working,
          record.preSelectionMode,
          record.preSelVerts,
          record.preSelEdges,
          record.preSelFaces,
          p.selectedOnly ?? false
        );
        if (record.kind === 'uv_unwrap') {
          uvStats = uvUnwrapIslands(working, resolved.faceIds, {
            method: p.uvMethod ?? 'angle_based',
            margin: p.islandMargin ?? 0.02,
          });
        } else if (record.kind === 'uv_smart_project') {
          uvStats = smartUvProject(working, resolved.faceIds, {
            angleLimitDeg: p.angleLimit ?? 66,
            islandMargin: p.islandMargin ?? 0.02,
            areaWeight: p.areaWeight ?? 0,
            scaleToBounds: p.scaleToBounds ?? true,
          });
        } else if (record.kind === 'uv_cube_project') {
          uvStats = cubeUvProjection(working, resolved.faceIds, {
            cubeSize: p.cubeSize ?? 1,
            scaleToBounds: p.scaleToBounds ?? true,
          });
        } else if (record.kind === 'uv_cylinder_project') {
          uvStats = cylinderUvProjection(working, resolved.faceIds, {
            axis: p.uvAxis ?? 'y',
          });
        } else if (record.kind === 'uv_sphere_project') {
          uvStats = sphereUvProjection(working, resolved.faceIds, {
            axis: p.uvAxis ?? 'y',
          });
        } else if (record.kind === 'uv_project_view') {
          uvStats = projectFromViewUv(
            working,
            resolved.faceIds,
            record.meshMatrixWorld ?? em.targetMesh.matrixWorld,
            record.camProjViewMatrix ?? new THREE.Matrix4(),
            p.scaleToBounds ?? false
          );
        } else {
          uvStats = resetUvFaces(working, resolved.faceIds);
        }
        uvPreview = buildUvPreviewPolygons(working, em.selFaces);
      }

      em.polyMesh = working;
      pruneEditSelectionSets();
      commitPolyMeshToGeometry(true, true);
      refreshAllColliderVisualizers();
      syncReactObjects();

      em.lastOperator = record;
      setEditLastOperator({
        id: record.id,
        kind: record.kind,
        label: record.label,
        params: { ...record.params },
        uvStats,
        uvPreview,
      });

      return uvStats;
    },
    [
      commitPolyMeshToGeometry,
      pruneEditSelectionSets,
      refreshAllColliderVisualizers,
      syncReactObjects,
    ]
  );

  const handleEditOperatorParamsChange = useCallback(
    (nextParams: EditOperatorParams) => {
      const em = engineRef.current.editMode;
      if (!em.active || !em.lastOperator) return;
      const updatedRecord: LastEditOperatorRecord = {
        ...em.lastOperator,
        params: { ...nextParams },
      };
      executeEditOperatorRecord(updatedRecord);
    },
    [executeEditOperatorRecord]
  );

  const dismissEditOperatorPanel = useCallback(() => {
    engineRef.current.editMode.lastOperator = null;
    setEditLastOperator(null);
  }, []);

  const handleEditUvUnwrap = useCallback(
    (method: UvUnwrapMethod) => {
      const eng = engineRef.current;
      const em = eng.editMode;
      if (!em.active || !em.polyMesh || !em.targetMesh) return;
      setEditPopupMenu(null);

      const snap = captureUndoSnapshot({
        label: `UV (${method})`,
        gameObjects: eng.gameObjects,
        nextId: eng.nextId,
        selectedIds: eng.selectedIds,
        selectedId: eng.selectedId,
        includeMeshGeometry: true,
        editModePolyMesh: cloneMeshForEditSnapshot(em.polyMesh),
      });

      const activeCam = eng.activeEditorCamera || eng.editorCamera;
      em.targetMesh.updateMatrixWorld(true);
      const camProjViewMatrix = new THREE.Matrix4();
      if (activeCam) {
        activeCam.updateMatrixWorld(true);
        camProjViewMatrix.multiplyMatrices(
          activeCam.projectionMatrix,
          activeCam.matrixWorldInverse
        );
      }

      const preMesh = cloneMeshForEditSnapshot(em.polyMesh);
      let kind: EditOperatorKind = 'uv_unwrap';
      let label = 'Unwrap UV';
      let params: EditOperatorParams = {
        uvMethod: 'angle_based',
        islandMargin: 0.02,
        selectedOnly: false,
      };

      if (method === 'smart_project') {
        kind = 'uv_smart_project';
        label = 'Smart UV Project';
        params = {
          angleLimit: 66,
          islandMargin: 0.02,
          areaWeight: 0,
          scaleToBounds: true,
          selectedOnly: false,
        };
      } else if (method === 'cube_projection') {
        kind = 'uv_cube_project';
        label = 'Cube Projection';
        params = {
          cubeSize: 1,
          scaleToBounds: true,
          selectedOnly: false,
        };
      } else if (method === 'cylinder_projection') {
        kind = 'uv_cylinder_project';
        label = 'Cylinder Projection';
        params = {
          uvAxis: 'y',
          selectedOnly: false,
        };
      } else if (method === 'sphere_projection') {
        kind = 'uv_sphere_project';
        label = 'Sphere Projection';
        params = {
          uvAxis: 'y',
          selectedOnly: false,
        };
      } else if (method === 'project_from_view' || method === 'project_from_view_bounds') {
        kind = 'uv_project_view';
        label =
          method === 'project_from_view_bounds'
            ? 'Project from View (Bounds)'
            : 'Project from View';
        params = {
          scaleToBounds: method === 'project_from_view_bounds',
          selectedOnly: false,
        };
      } else if (method === 'reset') {
        kind = 'uv_reset';
        label = 'Reset UV';
        params = {
          selectedOnly: false,
        };
      }

      const record: LastEditOperatorRecord = {
        id: `op_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        kind,
        label,
        preMesh,
        preSelVerts: new Set(em.selVerts),
        preSelEdges: new Set(em.selEdges),
        preSelFaces: new Set(em.selFaces),
        preSelectionMode: em.selectionMode,
        preActiveVertId: em.activeVertId,
        params,
        meshMatrixWorld: em.targetMesh.matrixWorld.clone(),
        camProjViewMatrix,
      };

      const res = executeEditOperatorRecord(record);
      pushUndoSnapshot(snap);
      if (res) {
        logConsole(
          `${label} appliqué : ${res.islandCount} îlot(s) sur ${res.faceCount} face(s)`,
          'ok'
        );
      }
    },
    [executeEditOperatorRecord, logConsole, pushUndoSnapshot]
  );

  const handleEditMarkSeam = useCallback(
    (mark: boolean) => {
      const eng = engineRef.current;
      const em = eng.editMode;
      if (!em.active || !em.polyMesh) return;
      setEditPopupMenu(null);

      const snap = captureUndoSnapshot({
        label: mark ? 'Marquer Couture UV' : 'Effacer Couture UV',
        gameObjects: eng.gameObjects,
        nextId: eng.nextId,
        selectedIds: eng.selectedIds,
        selectedId: eng.selectedId,
        includeMeshGeometry: true,
        editModePolyMesh: cloneMeshForEditSnapshot(em.polyMesh),
      });

      const changed = markSeamEdges(
        em.polyMesh,
        em.selectionMode,
        em.selVerts,
        em.selEdges,
        em.selFaces,
        mark
      );

      if (changed === 0) {
        logConsole(
          mark
            ? 'Sélectionnez des arêtes (ou faces) pour marquer une couture UV.'
            : 'Aucune couture UV dans la sélection.',
          'warn'
        );
        return;
      }

      commitPolyMeshToGeometry(true, true);
      pushUndoSnapshot(snap);
      logConsole(
        mark
          ? `${changed} couture(s) UV marquée(s) (rouge)`
          : `${changed} couture(s) UV effacée(s)`,
        'ok'
      );
    },
    [commitPolyMeshToGeometry, logConsole, pushUndoSnapshot]
  );

  const cancelEditModal = useCallback(() => {
    const eng = engineRef.current;
    const em = eng.editMode;
    if (!em.active || !em.modal) return;

    const modal = em.modal;
    const needsGeometryRestore = [
      'grab',
      'rotate',
      'scale',
      'extrude',
      'extrude_individual',
      'inset',
      'bevel',
      'loop_cut',
    ].includes(modal.tool);

    if (needsGeometryRestore && em.targetMesh) {
      em.polyMesh = modal.startMesh;
      em.selVerts = new Set(modal.startVerts);
      em.selEdges = new Set(modal.startEdges);
      em.selFaces = new Set(modal.startFaces);
      const built = buildBufferGeometryFromPolyMesh(em.polyMesh);
      em.targetMesh.geometry.dispose();
      em.targetMesh.geometry = built.geometry;
    }

    em.modal = null;
    if (em.visuals) {
      em.visuals.setPreviewLines([]);
      em.visuals.setSnapMarker(null);
    }
    if (eng.orbitControls) eng.orbitControls.enabled = true;
    if (eng.renderer) {
      eng.renderer.domElement.style.cursor = eng.editorTool === 'hand' ? 'grab' : 'default';
    }
    setEditModalTool('none');
    setEditModalHud(null);
    syncEditStatsAndPivot(true);
  }, [syncEditStatsAndPivot]);

  const confirmEditModal = useCallback(() => {
    const eng = engineRef.current;
    const em = eng.editMode;
    if (!em.active || !em.modal || !em.polyMesh || !em.targetMesh) return;

    const modal = em.modal;

    if (modal.tool === 'knife') {
      if (modal.knifePoints.length < 2) {
        logConsole('Placez au moins 2 points de coupe sur le maillage.', 'warn');
        return;
      }
      const activeCam = eng.activeEditorCamera || eng.editorCamera;
      em.targetMesh.updateMatrixWorld(true);
      const camLocal = activeCam
        ? em.targetMesh.worldToLocal(activeCam.position.clone())
        : new THREE.Vector3(0, 5, 10);
      const res = applyKnifeCut(em.polyMesh, modal.knifePoints, camLocal);
      if (res.newEdgeKeys.size > 0 || res.cutCount > 0) {
        if (em.selectionMode === 'edge') {
          em.selEdges = res.newEdgeKeys;
        }
        commitPolyMeshToGeometry(true, false);
        pushUndoSnapshot(modal.undoSnap);
        refreshAllColliderVisualizers();
        em.lastOperator = null;
        setEditLastOperator(null);
        logConsole(`Coupe Couteau appliquée (${res.cutCount} face(s) coupée(s))`, 'ok');
      }
    } else if (modal.tool === 'loop_cut') {
      if (modal.loopCutPhase === 'slide' && modal.loopCutRing && modal.loopCutRing.length > 0) {
        pushUndoSnapshot(modal.undoSnap);
        refreshAllColliderVisualizers();
        syncReactObjects();
        const opRecord: LastEditOperatorRecord = {
          id: `op_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          kind: 'loop_cut',
          label: 'Loop Cut and Slide',
          preMesh: modal.startMesh,
          preSelVerts: new Set(modal.startVerts),
          preSelEdges: new Set(modal.startEdges),
          preSelFaces: new Set(modal.startFaces),
          preSelectionMode: 'edge',
          preActiveVertId: em.activeVertId,
          loopCutStartEdgeKey: modal.loopCutStartEdgeKey,
          params: {
            cuts: modal.loopCutCuts,
            slide: Number(modal.loopCutSlideT.toFixed(3)),
          },
        };
        em.lastOperator = opRecord;
        setEditLastOperator({
          id: opRecord.id,
          kind: opRecord.kind,
          label: opRecord.label,
          params: { ...opRecord.params },
        });
        logConsole(
          `Loop Cut appliqué (${modal.loopCutCuts} coupe(s), pos ${((modal.loopCutSlideT - 0.5) * 2).toFixed(2)})`,
          'ok'
        );
      }
    } else if (modal.tool !== 'box_select') {
      pushUndoSnapshot(modal.undoSnap);
      refreshAllColliderVisualizers();
      syncReactObjects();

      let opRecord: LastEditOperatorRecord | null = null;
      const opId = `op_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      em.targetMesh.updateMatrixWorld(true);

      if (modal.tool === 'grab') {
        opRecord = {
          id: opId,
          kind: 'grab',
          label: 'Déplacer (Move)',
          preMesh: modal.startMesh,
          preSelVerts: new Set(modal.startVerts),
          preSelEdges: new Set(modal.startEdges),
          preSelFaces: new Set(modal.startFaces),
          preSelectionMode: em.selectionMode,
          preActiveVertId: em.activeVertId,
          moveVerts: new Set(modal.moveVerts),
          params: {
            dx: Number(modal.lastDeltaLocal.x.toFixed(4)),
            dy: Number(modal.lastDeltaLocal.y.toFixed(4)),
            dz: Number(modal.lastDeltaLocal.z.toFixed(4)),
          },
        };
      } else if (modal.tool === 'rotate') {
        opRecord = {
          id: opId,
          kind: 'rotate',
          label: 'Rotation (Rotate)',
          preMesh: modal.startMesh,
          preSelVerts: new Set(modal.startVerts),
          preSelEdges: new Set(modal.startEdges),
          preSelFaces: new Set(modal.startFaces),
          preSelectionMode: em.selectionMode,
          preActiveVertId: em.activeVertId,
          moveVerts: new Set(modal.moveVerts),
          localPivot: modal.localPivot.clone(),
          rotateViewLocalAxis: modal.lastRotateLocalAxis.clone(),
          meshMatrixWorld: em.targetMesh.matrixWorld.clone(),
          params: {
            angleDeg: Number(modal.lastAngleDeg.toFixed(2)),
            rotateAxis: modal.lastRotateAxis,
          },
        };
      } else if (modal.tool === 'scale') {
        opRecord = {
          id: opId,
          kind: 'scale',
          label: 'Échelle (Resize)',
          preMesh: modal.startMesh,
          preSelVerts: new Set(modal.startVerts),
          preSelEdges: new Set(modal.startEdges),
          preSelFaces: new Set(modal.startFaces),
          preSelectionMode: em.selectionMode,
          preActiveVertId: em.activeVertId,
          moveVerts: new Set(modal.moveVerts),
          localPivot: modal.localPivot.clone(),
          params: {
            sx: Number(modal.lastScaleVec.x.toFixed(4)),
            sy: Number(modal.lastScaleVec.y.toFixed(4)),
            sz: Number(modal.lastScaleVec.z.toFixed(4)),
          },
        };
      } else if (modal.tool === 'extrude' || modal.tool === 'extrude_individual') {
        opRecord = {
          id: opId,
          kind: modal.tool,
          label:
            modal.tool === 'extrude_individual'
              ? 'Extrude Individual Faces'
              : 'Extrude Region',
          preMesh: modal.startMesh,
          preSelVerts: new Set(modal.startVerts),
          preSelEdges: new Set(modal.startEdges),
          preSelFaces: new Set(modal.startFaces),
          preSelectionMode: em.selectionMode,
          preActiveVertId: em.activeVertId,
          params: {
            distance: Number(modal.lastExtrudeDist.toFixed(4)),
          },
        };
      } else if (modal.tool === 'inset') {
        opRecord = {
          id: opId,
          kind: 'inset',
          label: 'Inset Faces',
          preMesh: modal.startMesh,
          preSelVerts: new Set(modal.startVerts),
          preSelEdges: new Set(modal.startEdges),
          preSelFaces: new Set(modal.startFaces),
          preSelectionMode: em.selectionMode,
          preActiveVertId: em.activeVertId,
          targetFaces: new Set(modal.startFaces),
          params: {
            thickness: Number(modal.lastInsetThickness.toFixed(3)),
            depth: 0,
          },
        };
      } else if (modal.tool === 'bevel') {
        opRecord = {
          id: opId,
          kind: 'bevel',
          label: 'Bevel',
          preMesh: modal.startMesh,
          preSelVerts: new Set(modal.startVerts),
          preSelEdges: new Set(modal.startEdges),
          preSelFaces: new Set(modal.startFaces),
          preSelectionMode: em.selectionMode,
          preActiveVertId: em.activeVertId,
          bevelEdgeKeys: new Set(modal.bevelEdgeKeys),
          params: {
            width: Number(modal.bevelWidth.toFixed(4)),
            segments: modal.bevelSegments,
          },
        };
      }

      if (opRecord) {
        em.lastOperator = opRecord;
        setEditLastOperator({
          id: opRecord.id,
          kind: opRecord.kind,
          label: opRecord.label,
          params: { ...opRecord.params },
        });
      }
    }

    em.modal = null;
    if (em.visuals) {
      em.visuals.setPreviewLines([]);
      em.visuals.setSnapMarker(null);
    }
    if (eng.orbitControls) eng.orbitControls.enabled = true;
    if (eng.renderer) {
      eng.renderer.domElement.style.cursor = eng.editorTool === 'hand' ? 'grab' : 'default';
    }
    setEditModalTool('none');
    setEditModalHud(null);
    syncEditStatsAndPivot(true);
  }, [commitPolyMeshToGeometry, logConsole, pushUndoSnapshot, refreshAllColliderVisualizers, syncEditStatsAndPivot, syncReactObjects]);

  const updateEditModalTool = useCallback(
    (clientX: number, clientY: number, shiftKey: boolean) => {
      const eng = engineRef.current;
      const em = eng.editMode;
      const activeCam = eng.activeEditorCamera || eng.editorCamera;
      if (!em.active || !em.modal || !em.polyMesh || !em.targetMesh || !eng.renderer || !activeCam) {
        return;
      }
      const modal = em.modal;
      modal.lastClientX = clientX;
      modal.lastClientY = clientY;
      const rect = eng.renderer.domElement.getBoundingClientRect();
      const mx = clientX - rect.left;
      const my = clientY - rect.top;

      if (modal.tool === 'box_select') {
        if (modal.boxDragging) {
          const x = Math.min(modal.boxStartX, mx);
          const y = Math.min(modal.boxStartY, my);
          const w = Math.abs(mx - modal.boxStartX);
          const h = Math.abs(my - modal.boxStartY);
          setEditModalHud({
            tool: 'box_select',
            axis: 'all',
            valueLabel: `${Math.round(w)} × ${Math.round(h)} px`,
            subLabel: 'Boîte de Sélection (B)',
            hint: 'Relâchez · Shift = Ajouter à la sélection',
            boxRect: { x, y, w, h },
          });
        }
        return;
      }

      if (modal.tool === 'loop_cut') {
        if (modal.loopCutPhase === 'slide' && modal.loopCutRing && modal.loopCutSlideSpan) {
          em.targetMesh.updateMatrixWorld(true);
          const worldA = modal.loopCutSlideSpan.aLocal
            .clone()
            .applyMatrix4(em.targetMesh.matrixWorld);
          const worldB = modal.loopCutSlideSpan.bLocal
            .clone()
            .applyMatrix4(em.targetMesh.matrixWorld);
          const pA = worldA.project(activeCam);
          const pB = worldB.project(activeCam);
          const ax = (pA.x * 0.5 + 0.5) * rect.width;
          const ay = (-pA.y * 0.5 + 0.5) * rect.height;
          const bx = (pB.x * 0.5 + 0.5) * rect.width;
          const by = (-pB.y * 0.5 + 0.5) * rect.height;

          const vx = bx - ax;
          const vy = by - ay;
          const lenSq = vx * vx + vy * vy;
          const anchorX = modal.loopCutSlideAnchorX ?? clientX;
          const anchorY = modal.loopCutSlideAnchorY ?? clientY;
          const mdx = clientX - anchorX;
          const mdy = clientY - anchorY;
          const precision = shiftKey ? 0.25 : 1;
          const dt =
            lenSq > 36
              ? ((mdx * vx + mdy * vy) / lenSq) * precision
              : (mdx / 120) * precision;
          const slideT = THREE.MathUtils.clamp(0.5 + dt, 0.02, 0.98);
          modal.loopCutSlideT = slideT;

          const working = cloneMeshForEditSnapshot(modal.startMesh);
          const res = applyLoopCut(working, modal.loopCutRing, modal.loopCutCuts, slideT);
          em.polyMesh = working;
          em.selEdges = res.newEdgeKeys;
          if (em.selectionMode !== 'edge') {
            em.selectionMode = 'edge';
            setEditSelectionMode('edge');
          }
          commitPolyMeshToGeometry(true, false);

          const lines = computeLoopCutPreviewLines(
            modal.startMesh,
            modal.loopCutRing,
            modal.loopCutCuts,
            slideT
          );
          em.visuals?.setPreviewLines(lines, 0x38bdf8);

          const factor = (slideT - 0.5) * 2;
          setEditModalHud({
            tool: 'loop_cut',
            axis: 'all',
            valueLabel: `Gliss. ${factor >= 0 ? '+' : ''}${factor.toFixed(2)}`,
            subLabel: 'Loop Cut & Slide (Ctrl+R)',
            hint: 'Glisser : Positionner · Clic G : Valider · Clic D : Centrer · Échap : Annuler',
            loopCutCount: modal.loopCutCuts,
            guideLine: {
              x1: anchorX - rect.left,
              y1: anchorY - rect.top,
              x2: mx,
              y2: my,
            },
          });
          return;
        }

        const hit = pickLoopCutEdge({
          clientX,
          clientY,
          renderer: eng.renderer,
          camera: activeCam,
          targetMesh: em.targetMesh,
          polyMesh: em.polyMesh,
        });
        modal.loopCutHover = hit;
        modal.loopCutSlideT = 0.5;
        if (hit) {
          const ring = findLoopCutRing(em.polyMesh, hit.edgeKey);
          const lines = computeLoopCutPreviewLines(
            em.polyMesh,
            ring,
            modal.loopCutCuts,
            0.5
          );
          em.visuals?.setPreviewLines(lines, 0x38bdf8);
        } else {
          em.visuals?.setPreviewLines([]);
        }
        setEditModalHud({
          tool: 'loop_cut',
          axis: 'all',
          valueLabel: hit ? `${modal.loopCutCuts} boucle(s) · Centre` : 'Survolez une arête',
          subLabel: 'Loop Cut (Ctrl+R)',
          hint: 'Molette / +/- : Coupes · Clic G : Placer / Glisser · Échap : Annuler',
          loopCutCount: modal.loopCutCuts,
        });
        return;
      }

      if (modal.tool === 'knife') {
        const snap = pickKnifeSnapPoint({
          clientX,
          clientY,
          renderer: eng.renderer,
          camera: activeCam,
          targetMesh: em.targetMesh,
          polyMesh: em.polyMesh,
        });
        const markerColor =
          snap?.snapKind === 'vertex'
            ? 0xfbbf24
            : snap?.snapKind === 'edge'
            ? 0x38bdf8
            : 0x34d399;
        em.visuals?.setSnapMarker(snap ? snap.localPos : null, markerColor);

        const segPts: THREE.Vector3[] = [];
        for (let i = 0; i < modal.knifePoints.length - 1; i++) {
          segPts.push(modal.knifePoints[i].localPos, modal.knifePoints[i + 1].localPos);
        }
        if (modal.knifePoints.length > 0 && snap) {
          segPts.push(modal.knifePoints[modal.knifePoints.length - 1].localPos, snap.localPos);
        }
        em.visuals?.setPreviewLines(segPts, 0x34d399);

        setEditModalHud({
          tool: 'knife',
          axis: 'all',
          valueLabel: `${modal.knifePoints.length} point(s)`,
          subLabel: 'Couteau / Cut Tool (K)',
          hint: 'Clic : Poser point (Sommet/Arête/Face) · Entrée : Couper · Échap : Annuler',
          knifePointCount: modal.knifePoints.length,
        });
        return;
      }

      const precision = shiftKey ? 0.25 : 1;
      em.targetMesh.updateMatrixWorld(true);
      const invWorld = em.targetMesh.matrixWorld.clone().invert();

      if (modal.tool === 'grab') {
        const camForward = new THREE.Vector3(0, 0, -1).applyQuaternion(activeCam.quaternion);
        const dragPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(
          camForward,
          modal.worldPivot
        );

        const getPlanePoint = (cx: number, cy: number): THREE.Vector3 | null => {
          const ndc = new THREE.Vector2(
            ((cx - rect.left) / rect.width) * 2 - 1,
            -((cy - rect.top) / rect.height) * 2 + 1
          );
          const rc = new THREE.Raycaster();
          rc.setFromCamera(ndc, activeCam);
          const out = new THREE.Vector3();
          return rc.ray.intersectPlane(dragPlane, out);
        };

        const p0 = getPlanePoint(modal.startClientX, modal.startClientY);
        const p1 = getPlanePoint(clientX, clientY);
        const worldDelta = new THREE.Vector3();
        if (p0 && p1) {
          worldDelta.subVectors(p1, p0).multiplyScalar(precision);
        }

        if (modal.axis === 'x') {
          worldDelta.y = 0;
          worldDelta.z = 0;
        } else if (modal.axis === 'y') {
          worldDelta.x = 0;
          worldDelta.z = 0;
        } else if (modal.axis === 'z') {
          worldDelta.x = 0;
          worldDelta.y = 0;
        } else if (modal.axis === 'yz') {
          worldDelta.x = 0;
        } else if (modal.axis === 'xz') {
          worldDelta.y = 0;
        } else if (modal.axis === 'xy') {
          worldDelta.z = 0;
        }

        const localDelta = worldDelta.clone().transformDirection(invWorld);
        // Preserve world distance magnitude scaled by targetMesh inverse scale
        const invMat3 = new THREE.Matrix3().setFromMatrix4(invWorld);
        localDelta.copy(worldDelta).applyMatrix3(invMat3);
        modal.lastDeltaLocal.copy(localDelta);

        for (const vid of modal.moveVerts) {
          const orig = modal.startVertPositions.get(vid);
          const v = em.polyMesh.vertices.get(vid);
          if (orig && v) {
            v.pos.copy(orig).add(localDelta);
          }
        }
        commitPolyMeshToGeometry(true, false);
        setEditModalHud({
          tool: 'grab',
          axis: modal.axis,
          valueLabel: `Δ(${worldDelta.x.toFixed(2)}, ${worldDelta.y.toFixed(2)}, ${worldDelta.z.toFixed(2)})`,
          subLabel: 'Déplacer (G)',
          hint: 'X / Y / Z : Axe · Clic / Entrée : Valider · Échap : Annuler',
          guideLine: { x1: modal.screenCenter.x, y1: modal.screenCenter.y, x2: mx, y2: my },
        });
        return;
      }

      if (modal.tool === 'rotate') {
        const a0 = Math.atan2(
          modal.startClientY - modal.screenCenter.y,
          modal.startClientX - modal.screenCenter.x
        );
        const a1 = Math.atan2(my - modal.screenCenter.y, mx - modal.screenCenter.x);
        let dAngle = a1 - a0;
        if (dAngle > Math.PI) dAngle -= Math.PI * 2;
        if (dAngle < -Math.PI) dAngle += Math.PI * 2;
        const angleRad = -dAngle * precision;

        const worldAxis = new THREE.Vector3(0, 0, -1).applyQuaternion(activeCam.quaternion);
        if (modal.axis === 'x') worldAxis.set(1, 0, 0);
        else if (modal.axis === 'y') worldAxis.set(0, 1, 0);
        else if (modal.axis === 'z') worldAxis.set(0, 0, 1);

        const localAxis = worldAxis.clone().transformDirection(invWorld).normalize();
        const rotQuat = new THREE.Quaternion().setFromAxisAngle(localAxis, angleRad);
        modal.lastAngleDeg = Number(THREE.MathUtils.radToDeg(angleRad).toFixed(2));
        modal.lastRotateAxis =
          modal.axis === 'x' || modal.axis === 'y' || modal.axis === 'z' ? modal.axis : 'view';
        modal.lastRotateLocalAxis.copy(localAxis);
        const rel = new THREE.Vector3();

        for (const vid of modal.moveVerts) {
          const orig = modal.startVertPositions.get(vid);
          const v = em.polyMesh.vertices.get(vid);
          if (orig && v) {
            rel.copy(orig).sub(modal.localPivot).applyQuaternion(rotQuat);
            v.pos.copy(modal.localPivot).add(rel);
          }
        }
        commitPolyMeshToGeometry(true, false);
        setEditModalHud({
          tool: 'rotate',
          axis: modal.axis,
          valueLabel: `${THREE.MathUtils.radToDeg(angleRad).toFixed(1)}°`,
          subLabel: 'Rotation (R)',
          hint: 'X / Y / Z : Axe · Clic / Entrée : Valider · Échap : Annuler',
          guideLine: { x1: modal.screenCenter.x, y1: modal.screenCenter.y, x2: mx, y2: my },
        });
        return;
      }

      if (modal.tool === 'scale') {
        const curDist = Math.hypot(mx - modal.screenCenter.x, my - modal.screenCenter.y);
        const rawFactor =
          modal.startDist >= 20
            ? curDist / modal.startDist
            : 1 + (curDist - modal.startDist) * 0.012;
        const factor = THREE.MathUtils.clamp(1 + (rawFactor - 1) * precision, 0.01, 25);

        const sx = modal.axis === 'all' || modal.axis === 'x' || modal.axis === 'xy' || modal.axis === 'xz' ? factor : 1;
        const sy = modal.axis === 'all' || modal.axis === 'y' || modal.axis === 'xy' || modal.axis === 'yz' ? factor : 1;
        const sz = modal.axis === 'all' || modal.axis === 'z' || modal.axis === 'xz' || modal.axis === 'yz' ? factor : 1;
        modal.lastScaleVec.set(sx, sy, sz);

        for (const vid of modal.moveVerts) {
          const orig = modal.startVertPositions.get(vid);
          const v = em.polyMesh.vertices.get(vid);
          if (orig && v) {
            v.pos.set(
              modal.localPivot.x + (orig.x - modal.localPivot.x) * sx,
              modal.localPivot.y + (orig.y - modal.localPivot.y) * sy,
              modal.localPivot.z + (orig.z - modal.localPivot.z) * sz
            );
          }
        }
        commitPolyMeshToGeometry(true, false);
        setEditModalHud({
          tool: 'scale',
          axis: modal.axis,
          valueLabel: `×${factor.toFixed(2)}`,
          subLabel: 'Échelle (S)',
          hint: 'X / Y / Z : Axe · Clic / Entrée : Valider · Échap : Annuler',
          guideLine: { x1: modal.screenCenter.x, y1: modal.screenCenter.y, x2: mx, y2: my },
        });
        return;
      }

      if (modal.tool === 'extrude' || modal.tool === 'extrude_individual') {
        const worldNormal = modal.extrudeNormalLocal
          .clone()
          .transformDirection(em.targetMesh.matrixWorld)
          .normalize();
        const pCenter = modal.worldPivot.clone().project(activeCam);
        const pTip = modal.worldPivot.clone().add(worldNormal).project(activeCam);
        const sdx = (pTip.x - pCenter.x) * 0.5 * rect.width;
        const sdy = -(pTip.y - pCenter.y) * 0.5 * rect.height;
        const sLen = Math.hypot(sdx, sdy);

        const mdx = clientX - modal.startClientX;
        const mdy = clientY - modal.startClientY;
        const camDist = modal.worldPivot.distanceTo(activeCam.position);
        const worldPerPx = Math.max(0.002, camDist * 0.0022);
        const dist =
          sLen > 6
            ? ((mdx * sdx + mdy * sdy) / sLen) * worldPerPx * precision
            : (mdx - mdy) * worldPerPx * precision;
        modal.lastExtrudeDist = Number(dist.toFixed(4));

        if (modal.tool === 'extrude_individual' && modal.extrudeIndividualGroups) {
          for (const grp of modal.extrudeIndividualGroups) {
            for (const vid of grp.vertIds) {
              const orig = modal.startVertPositions.get(vid);
              const v = em.polyMesh.vertices.get(vid);
              if (orig && v) {
                v.pos.copy(orig).addScaledVector(grp.normal, dist);
              }
            }
          }
        } else {
          for (const vid of modal.moveVerts) {
            const orig = modal.startVertPositions.get(vid);
            const v = em.polyMesh.vertices.get(vid);
            if (orig && v) {
              v.pos.copy(orig).addScaledVector(modal.extrudeNormalLocal, dist);
            }
          }
        }
        commitPolyMeshToGeometry(true, false);
        setEditModalHud({
          tool: modal.tool,
          axis: modal.axis,
          valueLabel: `${dist.toFixed(3)} m`,
          subLabel: modal.tool === 'extrude_individual' ? 'Extruder Faces Ind.' : 'Extruder (E)',
          hint: 'X / Y / Z : Axe libre · Clic / Entrée : Valider · Échap : Annuler',
          guideLine: { x1: modal.screenCenter.x, y1: modal.screenCenter.y, x2: mx, y2: my },
        });
        return;
      }

      if (modal.tool === 'inset') {
        const curDist = Math.hypot(mx - modal.screenCenter.x, my - modal.screenCenter.y);
        const base = Math.max(modal.startDist, 45);
        const amount = THREE.MathUtils.clamp(
          (0.18 + (base - curDist) / Math.max(base * 1.4, 90)) * (shiftKey ? 0.5 : 1),
          0.02,
          0.88
        );
        modal.lastInsetThickness = Number(amount.toFixed(3));
        const working = cloneMeshForEditSnapshot(modal.startMesh);
        const res = insetFaces(working, modal.startFaces, amount, 0);
        em.polyMesh = working;
        em.selFaces = res.newFaceIds;
        commitPolyMeshToGeometry(true, false);
        setEditModalHud({
          tool: 'inset',
          axis: 'all',
          valueLabel: `${(amount * 100).toFixed(0)}%`,
          subLabel: 'Insérer Face / Inset (I)',
          hint: 'Souris : Épaisseur · Clic / Entrée : Valider · Échap : Annuler',
          guideLine: { x1: modal.screenCenter.x, y1: modal.screenCenter.y, x2: mx, y2: my },
        });
        return;
      }

      if (modal.tool === 'bevel') {
        const dragPx = Math.hypot(clientX - modal.startClientX, clientY - modal.startClientY);
        const width = THREE.MathUtils.clamp((0.06 + dragPx * 0.0022) * precision, 0.008, 1.5);
        modal.bevelWidth = width;
        const working = cloneMeshForEditSnapshot(modal.startMesh);
        const res = bevelEdges(working, modal.bevelEdgeKeys, width, modal.bevelSegments);
        em.polyMesh = working;
        if (em.selectionMode === 'face') {
          em.selFaces = res.newFaceIds;
        }
        commitPolyMeshToGeometry(true, false);
        setEditModalHud({
          tool: 'bevel',
          axis: 'all',
          valueLabel: `Largeur ${width.toFixed(3)}`,
          subLabel: 'Biseau / Bevel (Ctrl+B)',
          hint: 'Molette / +/- : Segments · Clic / Entrée : Valider · Échap : Annuler',
          bevelSegments: modal.bevelSegments,
          guideLine: { x1: modal.screenCenter.x, y1: modal.screenCenter.y, x2: mx, y2: my },
        });
      }
    },
    [commitPolyMeshToGeometry]
  );

  const startEditModalTool = useCallback(
    (tool: EditModalToolKind, opts?: { individual?: boolean }) => {
      const eng = engineRef.current;
      const em = eng.editMode;
      const activeCam = eng.activeEditorCamera || eng.editorCamera;
      if (!em.active || !em.polyMesh || !em.targetMesh || !eng.renderer || !activeCam) return;

      if (em.modal) {
        if (em.modal.tool === tool) return;
        cancelEditModal();
      }
      setEditPopupMenu(null);

      const undoSnap = captureUndoSnapshot({
        label: `Édition (${tool})`,
        gameObjects: eng.gameObjects,
        nextId: eng.nextId,
        selectedIds: eng.selectedIds,
        selectedId: eng.selectedId,
        includeMeshGeometry: true,
        editModePolyMesh: cloneMeshForEditSnapshot(em.polyMesh),
      });

      const rect = eng.renderer.domElement.getBoundingClientRect();
      const pointerX = eng.lastPointerPos ? eng.lastPointerPos.x : rect.left + rect.width * 0.5;
      const pointerY = eng.lastPointerPos ? eng.lastPointerPos.y : rect.top + rect.height * 0.5;

      const computePivot = (vertIds: Set<number>) => {
        const localPivot = new THREE.Vector3();
        let cnt = 0;
        for (const vid of vertIds) {
          const v = em.polyMesh!.vertices.get(vid);
          if (v) {
            localPivot.add(v.pos);
            cnt++;
          }
        }
        if (cnt > 0) localPivot.divideScalar(cnt);
        em.targetMesh!.updateMatrixWorld(true);
        const worldPivot = localPivot.clone().applyMatrix4(em.targetMesh!.matrixWorld);
        const proj = worldPivot.clone().project(activeCam);
        const centerX = (proj.x * 0.5 + 0.5) * rect.width;
        const centerY = (-proj.y * 0.5 + 0.5) * rect.height;
        const startDist = Math.hypot(pointerX - rect.left - centerX, pointerY - rect.top - centerY);
        return { localPivot, worldPivot, screenCenter: { x: centerX, y: centerY }, startDist };
      };

      if (tool === 'box_select') {
        eng.transformControls?.detach();
        if (eng.orbitControls) eng.orbitControls.enabled = false;
        eng.renderer.domElement.style.cursor = 'crosshair';
        em.modal = {
          tool: 'box_select',
          axis: 'all',
          startMesh: cloneMeshForEditSnapshot(em.polyMesh),
          startVerts: new Set(em.selVerts),
          startEdges: new Set(em.selEdges),
          startFaces: new Set(em.selFaces),
          startClientX: pointerX,
          startClientY: pointerY,
          lastClientX: pointerX,
          lastClientY: pointerY,
          worldPivot: new THREE.Vector3(),
          localPivot: new THREE.Vector3(),
          screenCenter: { x: rect.width * 0.5, y: rect.height * 0.5 },
          startDist: 0,
          moveVerts: new Set(),
          startVertPositions: new Map(),
          extrudeNormalLocal: new THREE.Vector3(0, 1, 0),
          loopCutCuts: 1,
          loopCutSlideT: 0.5,
          loopCutHover: null,
          bevelEdgeKeys: new Set(),
          bevelSegments: 1,
          bevelWidth: 0.06,
          knifePoints: [],
          boxDragging: false,
          boxStartX: 0,
          boxStartY: 0,
          undoSnap,
          lastDeltaLocal: new THREE.Vector3(),
          lastAngleDeg: 0,
          lastRotateAxis: 'view',
          lastRotateLocalAxis: new THREE.Vector3(0, 0, 1),
          lastScaleVec: new THREE.Vector3(1, 1, 1),
          lastExtrudeDist: 0,
          lastInsetThickness: 0.18,
        };
        setEditModalTool('box_select');
        setEditModalHud({
          tool: 'box_select',
          axis: 'all',
          valueLabel: 'Glisser pour tracer',
          subLabel: 'Boîte de Sélection (B)',
          hint: 'Glisser-déposer · Shift = Ajouter · Échap : Annuler',
        });
        return;
      }

      if (tool === 'loop_cut') {
        eng.transformControls?.detach();
        if (eng.orbitControls) eng.orbitControls.enabled = false;
        eng.renderer.domElement.style.cursor = 'crosshair';
        em.modal = {
          tool: 'loop_cut',
          axis: 'all',
          startMesh: cloneMeshForEditSnapshot(em.polyMesh),
          startVerts: new Set(em.selVerts),
          startEdges: new Set(em.selEdges),
          startFaces: new Set(em.selFaces),
          startClientX: pointerX,
          startClientY: pointerY,
          lastClientX: pointerX,
          lastClientY: pointerY,
          worldPivot: new THREE.Vector3(),
          localPivot: new THREE.Vector3(),
          screenCenter: { x: rect.width * 0.5, y: rect.height * 0.5 },
          startDist: 0,
          moveVerts: new Set(),
          startVertPositions: new Map(),
          extrudeNormalLocal: new THREE.Vector3(0, 1, 0),
          loopCutCuts: 1,
          loopCutSlideT: 0.5,
          loopCutHover: null,
          loopCutPhase: 'hover',
          bevelEdgeKeys: new Set(),
          bevelSegments: 1,
          bevelWidth: 0.06,
          knifePoints: [],
          boxDragging: false,
          boxStartX: 0,
          boxStartY: 0,
          undoSnap,
          lastDeltaLocal: new THREE.Vector3(),
          lastAngleDeg: 0,
          lastRotateAxis: 'view',
          lastRotateLocalAxis: new THREE.Vector3(0, 0, 1),
          lastScaleVec: new THREE.Vector3(1, 1, 1),
          lastExtrudeDist: 0,
          lastInsetThickness: 0.18,
        };
        setEditModalTool('loop_cut');
        updateEditModalTool(pointerX, pointerY, false);
        return;
      }

      if (tool === 'knife') {
        eng.transformControls?.detach();
        eng.renderer.domElement.style.cursor = 'crosshair';
        em.modal = {
          tool: 'knife',
          axis: 'all',
          startMesh: cloneMeshForEditSnapshot(em.polyMesh),
          startVerts: new Set(em.selVerts),
          startEdges: new Set(em.selEdges),
          startFaces: new Set(em.selFaces),
          startClientX: pointerX,
          startClientY: pointerY,
          lastClientX: pointerX,
          lastClientY: pointerY,
          worldPivot: new THREE.Vector3(),
          localPivot: new THREE.Vector3(),
          screenCenter: { x: rect.width * 0.5, y: rect.height * 0.5 },
          startDist: 0,
          moveVerts: new Set(),
          startVertPositions: new Map(),
          extrudeNormalLocal: new THREE.Vector3(0, 1, 0),
          loopCutCuts: 1,
          loopCutSlideT: 0.5,
          loopCutHover: null,
          bevelEdgeKeys: new Set(),
          bevelSegments: 1,
          bevelWidth: 0.06,
          knifePoints: [],
          boxDragging: false,
          boxStartX: 0,
          boxStartY: 0,
          undoSnap,
          lastDeltaLocal: new THREE.Vector3(),
          lastAngleDeg: 0,
          lastRotateAxis: 'view',
          lastRotateLocalAxis: new THREE.Vector3(0, 0, 1),
          lastScaleVec: new THREE.Vector3(1, 1, 1),
          lastExtrudeDist: 0,
          lastInsetThickness: 0.18,
        };
        setEditModalTool('knife');
        updateEditModalTool(pointerX, pointerY, false);
        return;
      }

      if (tool === 'extrude' || tool === 'extrude_individual') {
        const startMesh = cloneMeshForEditSnapshot(em.polyMesh);
        const startVerts = new Set(em.selVerts);
        const startEdges = new Set(em.selEdges);
        const startFaces = new Set(em.selFaces);

        let moveVerts = new Set<number>();
        let avgNormal = new THREE.Vector3(0, 1, 0);
        let indivGroups: Array<{ vertIds: number[]; normal: THREE.Vector3 }> | undefined;
        const actualTool: EditModalToolKind = opts?.individual ? 'extrude_individual' : tool;

        if (em.selectionMode === 'face' || em.selFaces.size > 0) {
          if (em.selFaces.size === 0) {
            logConsole('Sélectionnez au moins une face à extruder.', 'warn');
            return;
          }
          if (actualTool === 'extrude_individual') {
            const res = extrudeFacesIndividual(em.polyMesh, em.selFaces);
            em.selFaces = res.newFaceIds;
            indivGroups = res.groups;
            for (const g of res.groups) g.vertIds.forEach((vid) => moveVerts.add(vid));
            if (res.groups.length > 0) avgNormal.copy(res.groups[0].normal);
          } else {
            const res = extrudeFacesRegion(em.polyMesh, em.selFaces);
            em.selFaces = res.newFaceIds;
            moveVerts = res.newVertIds;
            avgNormal.copy(res.avgNormal);
          }
        } else if (em.selectionMode === 'edge') {
          if (em.selEdges.size === 0) {
            logConsole('Sélectionnez au moins une arête à extruder.', 'warn');
            return;
          }
          const res = extrudeEdges(em.polyMesh, em.selEdges);
          em.selEdges = res.newEdgeKeys;
          moveVerts = res.newVertIds;
          avgNormal.copy(res.avgNormal);
        } else {
          if (em.selVerts.size === 0) {
            logConsole('Sélectionnez au moins un sommet à extruder.', 'warn');
            return;
          }
          const res = extrudeVertices(em.polyMesh, em.selVerts);
          em.selVerts = res.newVertIds;
          moveVerts = res.newVertIds;
        }

        if (moveVerts.size === 0) return;

        const startVertPositions = new Map<number, THREE.Vector3>();
        for (const vid of moveVerts) {
          const v = em.polyMesh.vertices.get(vid);
          if (v) startVertPositions.set(vid, v.pos.clone());
        }
        const piv = computePivot(moveVerts);

        eng.transformControls?.detach();
        if (eng.orbitControls) eng.orbitControls.enabled = false;
        commitPolyMeshToGeometry(true, false);

        em.modal = {
          tool: actualTool,
          axis: 'all',
          startMesh,
          startVerts,
          startEdges,
          startFaces,
          startClientX: pointerX,
          startClientY: pointerY,
          lastClientX: pointerX,
          lastClientY: pointerY,
          worldPivot: piv.worldPivot,
          localPivot: piv.localPivot,
          screenCenter: piv.screenCenter,
          startDist: piv.startDist,
          moveVerts,
          startVertPositions,
          extrudeNormalLocal: avgNormal,
          extrudeIndividualGroups: indivGroups,
          loopCutCuts: 1,
          loopCutSlideT: 0.5,
          loopCutHover: null,
          bevelEdgeKeys: new Set(),
          bevelSegments: 1,
          bevelWidth: 0.06,
          knifePoints: [],
          boxDragging: false,
          boxStartX: 0,
          boxStartY: 0,
          undoSnap,
          lastDeltaLocal: new THREE.Vector3(),
          lastAngleDeg: 0,
          lastRotateAxis: 'view',
          lastRotateLocalAxis: new THREE.Vector3(0, 0, 1),
          lastScaleVec: new THREE.Vector3(1, 1, 1),
          lastExtrudeDist: 0,
          lastInsetThickness: 0.18,
        };
        setEditModalTool(actualTool);
        updateEditModalTool(pointerX, pointerY, false);
        return;
      }

      if (tool === 'inset') {
        const targetFaces = new Set<number>(em.selFaces);
        if (targetFaces.size === 0 && em.selectionMode !== 'face') {
          const selV = getSelectedVertexIds(
            em.polyMesh,
            em.selectionMode,
            em.selVerts,
            em.selEdges,
            em.selFaces
          );
          for (const f of em.polyMesh.faces.values()) {
            if (f.vertIds.every((v) => selV.has(v))) targetFaces.add(f.id);
          }
        }
        if (targetFaces.size === 0) {
          logConsole('Sélectionnez au moins une face pour Insérer (I).', 'warn');
          return;
        }
        const vertIds = new Set<number>();
        for (const fid of targetFaces) {
          em.polyMesh.faces.get(fid)?.vertIds.forEach((v) => vertIds.add(v));
        }
        const piv = computePivot(vertIds);
        eng.transformControls?.detach();
        if (eng.orbitControls) eng.orbitControls.enabled = false;

        em.modal = {
          tool: 'inset',
          axis: 'all',
          startMesh: cloneMeshForEditSnapshot(em.polyMesh),
          startVerts: new Set(em.selVerts),
          startEdges: new Set(em.selEdges),
          startFaces: targetFaces,
          startClientX: pointerX,
          startClientY: pointerY,
          lastClientX: pointerX,
          lastClientY: pointerY,
          worldPivot: piv.worldPivot,
          localPivot: piv.localPivot,
          screenCenter: piv.screenCenter,
          startDist: piv.startDist,
          moveVerts: new Set(),
          startVertPositions: new Map(),
          extrudeNormalLocal: new THREE.Vector3(0, 1, 0),
          loopCutCuts: 1,
          loopCutSlideT: 0.5,
          loopCutHover: null,
          bevelEdgeKeys: new Set(),
          bevelSegments: 1,
          bevelWidth: 0.06,
          knifePoints: [],
          boxDragging: false,
          boxStartX: 0,
          boxStartY: 0,
          undoSnap,
          lastDeltaLocal: new THREE.Vector3(),
          lastAngleDeg: 0,
          lastRotateAxis: 'view',
          lastRotateLocalAxis: new THREE.Vector3(0, 0, 1),
          lastScaleVec: new THREE.Vector3(1, 1, 1),
          lastExtrudeDist: 0,
          lastInsetThickness: 0.18,
        };
        setEditModalTool('inset');
        updateEditModalTool(pointerX, pointerY, false);
        return;
      }

      if (tool === 'bevel') {
        const edgeMap = buildEdgeMap(em.polyMesh);
        const bevelEdgeKeys = new Set<string>();
        if (em.selectionMode === 'edge') {
          for (const k of em.selEdges) if (edgeMap.has(k)) bevelEdgeKeys.add(k);
        } else if (em.selectionMode === 'face') {
          for (const fid of em.selFaces) {
            const f = em.polyMesh.faces.get(fid);
            if (!f) continue;
            for (let i = 0; i < f.vertIds.length; i++) {
              bevelEdgeKeys.add(edgeKey(f.vertIds[i], f.vertIds[(i + 1) % f.vertIds.length]));
            }
          }
        } else {
          for (const [k, e] of edgeMap) {
            if (em.selVerts.has(e.a) && em.selVerts.has(e.b)) bevelEdgeKeys.add(k);
          }
        }
        if (bevelEdgeKeys.size === 0) {
          logConsole('Sélectionnez des arêtes ou faces à biseauter (Ctrl+B).', 'warn');
          return;
        }
        const vertIds = getSelectedVertexIds(
          em.polyMesh,
          em.selectionMode,
          em.selVerts,
          em.selEdges,
          em.selFaces
        );
        const piv = computePivot(vertIds);
        eng.transformControls?.detach();
        if (eng.orbitControls) eng.orbitControls.enabled = false;

        em.modal = {
          tool: 'bevel',
          axis: 'all',
          startMesh: cloneMeshForEditSnapshot(em.polyMesh),
          startVerts: new Set(em.selVerts),
          startEdges: new Set(em.selEdges),
          startFaces: new Set(em.selFaces),
          startClientX: pointerX,
          startClientY: pointerY,
          lastClientX: pointerX,
          lastClientY: pointerY,
          worldPivot: piv.worldPivot,
          localPivot: piv.localPivot,
          screenCenter: piv.screenCenter,
          startDist: piv.startDist,
          moveVerts: new Set(),
          startVertPositions: new Map(),
          extrudeNormalLocal: new THREE.Vector3(0, 1, 0),
          loopCutCuts: 1,
          loopCutSlideT: 0.5,
          loopCutHover: null,
          bevelEdgeKeys,
          bevelSegments: 1,
          bevelWidth: 0.06,
          knifePoints: [],
          boxDragging: false,
          boxStartX: 0,
          boxStartY: 0,
          undoSnap,
          lastDeltaLocal: new THREE.Vector3(),
          lastAngleDeg: 0,
          lastRotateAxis: 'view',
          lastRotateLocalAxis: new THREE.Vector3(0, 0, 1),
          lastScaleVec: new THREE.Vector3(1, 1, 1),
          lastExtrudeDist: 0,
          lastInsetThickness: 0.18,
        };
        setEditModalTool('bevel');
        updateEditModalTool(pointerX, pointerY, false);
        return;
      }

      // Grab / Rotate / Scale
      const moveVerts = getSelectedVertexIds(
        em.polyMesh,
        em.selectionMode,
        em.selVerts,
        em.selEdges,
        em.selFaces
      );
      if (moveVerts.size === 0) {
        logConsole('Sélectionnez d\'abord des sommets, arêtes ou faces (A pour tout).', 'warn');
        return;
      }
      const startVertPositions = new Map<number, THREE.Vector3>();
      for (const vid of moveVerts) {
        const v = em.polyMesh.vertices.get(vid);
        if (v) startVertPositions.set(vid, v.pos.clone());
      }
      const piv = computePivot(moveVerts);

      eng.transformControls?.detach();
      if (eng.orbitControls) eng.orbitControls.enabled = false;
      eng.renderer.domElement.style.cursor =
        tool === 'scale' ? 'nesw-resize' : tool === 'rotate' ? 'alias' : 'move';

      em.modal = {
        tool,
        axis: 'all',
        startMesh: cloneMeshForEditSnapshot(em.polyMesh),
        startVerts: new Set(em.selVerts),
        startEdges: new Set(em.selEdges),
        startFaces: new Set(em.selFaces),
        startClientX: pointerX,
        startClientY: pointerY,
        lastClientX: pointerX,
        lastClientY: pointerY,
        worldPivot: piv.worldPivot,
        localPivot: piv.localPivot,
        screenCenter: piv.screenCenter,
        startDist: piv.startDist,
        moveVerts,
        startVertPositions,
        extrudeNormalLocal: new THREE.Vector3(0, 1, 0),
        loopCutCuts: 1,
        loopCutSlideT: 0.5,
        loopCutHover: null,
        bevelEdgeKeys: new Set(),
        bevelSegments: 1,
        bevelWidth: 0.06,
        knifePoints: [],
        boxDragging: false,
        boxStartX: 0,
        boxStartY: 0,
        undoSnap,
        lastDeltaLocal: new THREE.Vector3(),
        lastAngleDeg: 0,
        lastRotateAxis: 'view',
        lastRotateLocalAxis: new THREE.Vector3(0, 0, 1),
        lastScaleVec: new THREE.Vector3(1, 1, 1),
        lastExtrudeDist: 0,
        lastInsetThickness: 0.18,
      };
      setEditModalTool(tool);
      updateEditModalTool(pointerX, pointerY, false);
    },
    [cancelEditModal, commitPolyMeshToGeometry, logConsole, updateEditModalTool]
  );

  const handleEditAdjustModalCount = useCallback(
    (delta: number) => {
      const em = engineRef.current.editMode;
      if (!em.active || !em.modal) return;
      if (em.modal.tool === 'loop_cut') {
        em.modal.loopCutCuts = THREE.MathUtils.clamp(em.modal.loopCutCuts + delta, 1, 12);
        updateEditModalTool(em.modal.lastClientX, em.modal.lastClientY, false);
      } else if (em.modal.tool === 'bevel') {
        em.modal.bevelSegments = THREE.MathUtils.clamp(em.modal.bevelSegments + delta, 1, 6);
        updateEditModalTool(em.modal.lastClientX, em.modal.lastClientY, false);
      }
    },
    [updateEditModalTool]
  );

  const handleEditSelectAll = useCallback(() => {
    const em = engineRef.current.editMode;
    if (!em.active || !em.polyMesh) return;
    const mesh = em.polyMesh;
    const hasHidden = (mesh.hiddenFaces?.size ?? 0) > 0 || (mesh.hiddenVerts?.size ?? 0) > 0;
    const visibleFaces = Array.from(mesh.faces.values()).filter((f) => !isPolyFaceHidden(mesh, f));
    const visibleVertSet = new Set<number>();
    const vertHasFace = new Set<number>();
    for (const f of mesh.faces.values()) {
      for (const v of f.vertIds) vertHasFace.add(v);
      if (!isPolyFaceHidden(mesh, f)) {
        for (const v of f.vertIds) visibleVertSet.add(v);
      }
    }
    for (const v of mesh.vertices.values()) {
      if (!vertHasFace.has(v.id) && !mesh.hiddenVerts?.has(v.id)) {
        visibleVertSet.add(v.id);
      }
    }

    if (em.selectionMode === 'vertex') {
      const allSel = em.selVerts.size === visibleVertSet.size && visibleVertSet.size > 0;
      em.selVerts.clear();
      if (!allSel) for (const vid of visibleVertSet) em.selVerts.add(vid);
    } else if (em.selectionMode === 'edge') {
      const edgeMap = buildEdgeMap(mesh);
      const visibleEdgeKeys: string[] = [];
      for (const [k, e] of edgeMap) {
        if (hasHidden) {
          if (mesh.hiddenVerts?.has(e.a) || mesh.hiddenVerts?.has(e.b)) continue;
          if (
            e.faces.length > 0 &&
            e.faces.every((fr) => {
              const f = mesh.faces.get(fr.faceId);
              return !f || isPolyFaceHidden(mesh, f);
            })
          ) {
            continue;
          }
        }
        visibleEdgeKeys.push(k);
      }
      const allSel = em.selEdges.size === visibleEdgeKeys.length && visibleEdgeKeys.length > 0;
      em.selEdges.clear();
      if (!allSel) for (const k of visibleEdgeKeys) em.selEdges.add(k);
    } else {
      const allSel = em.selFaces.size === visibleFaces.length && visibleFaces.length > 0;
      em.selFaces.clear();
      if (!allSel) for (const f of visibleFaces) em.selFaces.add(f.id);
    }
    syncEditStatsAndPivot(true);
  }, [syncEditStatsAndPivot]);

  const handleEditDeselectAll = useCallback(() => {
    const em = engineRef.current.editMode;
    if (!em.active) return;
    em.selVerts.clear();
    em.selEdges.clear();
    em.selFaces.clear();
    em.activeVertId = null;
    syncEditStatsAndPivot(true);
  }, [syncEditStatsAndPivot]);

  const handleEditHide = useCallback(
    (hideUnselected: boolean) => {
      const eng = engineRef.current;
      const em = eng.editMode;
      if (!em.active || !em.polyMesh) return;
      const mesh = em.polyMesh;
      if (!mesh.hiddenFaces) mesh.hiddenFaces = new Set();
      if (!mesh.hiddenVerts) mesh.hiddenVerts = new Set();

      const snap = captureUndoSnapshot({
        label: hideUnselected ? 'Masquer non-sélectionnés (Shift+H)' : 'Masquer sélection (H)',
        gameObjects: eng.gameObjects,
        nextId: eng.nextId,
        selectedIds: eng.selectedIds,
        selectedId: eng.selectedId,
        includeMeshGeometry: true,
        editModePolyMesh: cloneMeshForEditSnapshot(mesh),
      });

      if (em.selectionMode === 'face') {
        if (hideUnselected) {
          for (const fid of mesh.faces.keys()) {
            if (!em.selFaces.has(fid)) mesh.hiddenFaces.add(fid);
          }
        } else {
          if (em.selFaces.size === 0) return;
          for (const fid of em.selFaces) mesh.hiddenFaces.add(fid);
          em.selFaces.clear();
          em.selEdges.clear();
          em.selVerts.clear();
        }
      } else {
        const selVerts = getSelectedVertexIds(
          mesh,
          em.selectionMode,
          em.selVerts,
          em.selEdges,
          em.selFaces
        );
        if (hideUnselected) {
          for (const vid of mesh.vertices.keys()) {
            if (!selVerts.has(vid)) mesh.hiddenVerts.add(vid);
          }
        } else {
          if (selVerts.size === 0) return;
          for (const vid of selVerts) mesh.hiddenVerts.add(vid);
          em.selVerts.clear();
          em.selEdges.clear();
          em.selFaces.clear();
          em.activeVertId = null;
        }
      }

      commitPolyMeshToGeometry(false, true);
      pushUndoSnapshot(snap);
      logConsole(
        hideUnselected
          ? 'Éléments non sélectionnés masqués (Alt+H pour afficher)'
          : 'Sélection masquée (Alt+H pour afficher)',
        'info'
      );
    },
    [commitPolyMeshToGeometry, logConsole, pushUndoSnapshot]
  );

  const handleEditUnhideAll = useCallback(() => {
    const eng = engineRef.current;
    const em = eng.editMode;
    if (!em.active || !em.polyMesh) return;
    const mesh = em.polyMesh;
    const hiddenFaces = Array.from(mesh.hiddenFaces ?? []);
    const hiddenVerts = Array.from(mesh.hiddenVerts ?? []);
    if (hiddenFaces.length === 0 && hiddenVerts.length === 0) return;

    const snap = captureUndoSnapshot({
      label: 'Réafficher géométrie (Alt+H)',
      gameObjects: eng.gameObjects,
      nextId: eng.nextId,
      selectedIds: eng.selectedIds,
      selectedId: eng.selectedId,
      includeMeshGeometry: true,
      editModePolyMesh: cloneMeshForEditSnapshot(mesh),
    });

    mesh.hiddenFaces?.clear();
    mesh.hiddenVerts?.clear();

    // Select newly revealed elements just like Blender
    if (em.selectionMode === 'face') {
      em.selFaces = new Set(hiddenFaces);
      if (hiddenFaces.length === 0 && hiddenVerts.length > 0) {
        const vSet = new Set(hiddenVerts);
        for (const f of mesh.faces.values()) {
          if (f.vertIds.some((v) => vSet.has(v))) em.selFaces.add(f.id);
        }
      }
    } else if (em.selectionMode === 'vertex') {
      em.selVerts = new Set(hiddenVerts);
      for (const fid of hiddenFaces) {
        const f = mesh.faces.get(fid);
        if (f) f.vertIds.forEach((v) => em.selVerts.add(v));
      }
    } else {
      const vSet = new Set(hiddenVerts);
      for (const fid of hiddenFaces) {
        const f = mesh.faces.get(fid);
        if (f) f.vertIds.forEach((v) => vSet.add(v));
      }
      const edgeMap = buildEdgeMap(mesh);
      em.selEdges.clear();
      for (const [ek, e] of edgeMap) {
        if (vSet.has(e.a) && vSet.has(e.b)) em.selEdges.add(ek);
      }
    }

    commitPolyMeshToGeometry(false, true);
    pushUndoSnapshot(snap);
    logConsole('Éléments cachés réaffichés et sélectionnés', 'ok');
  }, [commitPolyMeshToGeometry, logConsole, pushUndoSnapshot]);

  const handleEditDelete = useCallback(
    (mode: EditDeleteMode) => {
      const eng = engineRef.current;
      const em = eng.editMode;
      if (!em.active || !em.polyMesh) return;
      setEditPopupMenu(null);
      const snap = captureUndoSnapshot({
        label: `Supprimer (${mode})`,
        gameObjects: eng.gameObjects,
        nextId: eng.nextId,
        selectedIds: eng.selectedIds,
        selectedId: eng.selectedId,
        includeMeshGeometry: true,
        editModePolyMesh: cloneMeshForEditSnapshot(em.polyMesh),
      });
      deleteOrDissolveSelection(
        em.polyMesh,
        mode,
        getSelectedVertexIds(em.polyMesh, em.selectionMode, em.selVerts, em.selEdges, em.selFaces),
        em.selEdges,
        em.selFaces
      );
      em.selVerts.clear();
      em.selEdges.clear();
      em.selFaces.clear();
      em.activeVertId = null;
      commitPolyMeshToGeometry(true, true);
      pushUndoSnapshot(snap);
      refreshAllColliderVisualizers();
    },
    [commitPolyMeshToGeometry, pushUndoSnapshot, refreshAllColliderVisualizers]
  );

  const handleEditMerge = useCallback(
    (mode: EditMergeMode) => {
      const eng = engineRef.current;
      const em = eng.editMode;
      if (!em.active || !em.polyMesh) return;
      setEditPopupMenu(null);
      const targetVerts =
        mode === 'distance'
          ? new Set(em.polyMesh.vertices.keys())
          : getSelectedVertexIds(
              em.polyMesh,
              em.selectionMode,
              em.selVerts,
              em.selEdges,
              em.selFaces
            );
      if (targetVerts.size < 2) {
        logConsole('Sélectionnez au moins 2 sommets à fusionner.', 'warn');
        return;
      }
      const snap = captureUndoSnapshot({
        label: 'Fusionner Sommets (M)',
        gameObjects: eng.gameObjects,
        nextId: eng.nextId,
        selectedIds: eng.selectedIds,
        selectedId: eng.selectedId,
        includeMeshGeometry: true,
        editModePolyMesh: cloneMeshForEditSnapshot(em.polyMesh),
      });

      if (mode === 'distance') {
        const record: LastEditOperatorRecord = {
          id: `op_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          kind: 'merge_distance',
          label: 'Merge by Distance',
          preMesh: cloneMeshForEditSnapshot(em.polyMesh),
          preSelVerts: new Set(em.selVerts),
          preSelEdges: new Set(em.selEdges),
          preSelFaces: new Set(em.selFaces),
          preSelectionMode: em.selectionMode,
          preActiveVertId: em.activeVertId,
          params: { threshold: 0.01 },
        };
        executeEditOperatorRecord(record);
        pushUndoSnapshot(snap);
        logConsole('Fusion par distance appliquée (ajustable dans le panneau Opérateur)', 'ok');
        return;
      }

      const res = mergeVertices(em.polyMesh, targetVerts, mode, em.activeVertId, 0.01);
      pruneEditSelectionSets();
      if (res.mergedVertId !== null && em.selectionMode === 'vertex') {
        em.selVerts = new Set([res.mergedVertId]);
        em.activeVertId = res.mergedVertId;
      }
      em.lastOperator = null;
      setEditLastOperator(null);
      commitPolyMeshToGeometry(true, true);
      pushUndoSnapshot(snap);
      refreshAllColliderVisualizers();
      logConsole(`Fusion : ${res.removedCount} sommet(s) fusionné(s)`, 'ok');
    },
    [commitPolyMeshToGeometry, executeEditOperatorRecord, logConsole, pruneEditSelectionSets, pushUndoSnapshot, refreshAllColliderVisualizers]
  );

  const handleEditSubdivide = useCallback(() => {
    const eng = engineRef.current;
    const em = eng.editMode;
    if (!em.active || !em.polyMesh) return;
    const snap = captureUndoSnapshot({
      label: 'Subdiviser Maillage',
      gameObjects: eng.gameObjects,
      nextId: eng.nextId,
      selectedIds: eng.selectedIds,
      selectedId: eng.selectedId,
      includeMeshGeometry: true,
      editModePolyMesh: cloneMeshForEditSnapshot(em.polyMesh),
    });
    const record: LastEditOperatorRecord = {
      id: `op_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      kind: 'subdivide',
      label: 'Subdivide',
      preMesh: cloneMeshForEditSnapshot(em.polyMesh),
      preSelVerts: new Set(em.selVerts),
      preSelEdges: new Set(em.selEdges),
      preSelFaces: new Set(em.selFaces),
      preSelectionMode: em.selectionMode,
      preActiveVertId: em.activeVertId,
      params: { cuts: 1, smooth: 0 },
    };
    executeEditOperatorRecord(record);
    pushUndoSnapshot(snap);
  }, [executeEditOperatorRecord, pushUndoSnapshot]);

  const handleEditFill = useCallback(() => {
    const eng = engineRef.current;
    const em = eng.editMode;
    if (!em.active || !em.polyMesh) return;
    const snap = captureUndoSnapshot({
      label: 'Remplir / Créer Face (F)',
      gameObjects: eng.gameObjects,
      nextId: eng.nextId,
      selectedIds: eng.selectedIds,
      selectedId: eng.selectedId,
      includeMeshGeometry: true,
      editModePolyMesh: cloneMeshForEditSnapshot(em.polyMesh),
    });
    const res = fillSelection(em.polyMesh, em.selectionMode, em.selVerts, em.selEdges);
    if (res.createdFaceId !== null) {
      if (em.selectionMode === 'face') em.selFaces.add(res.createdFaceId);
      commitPolyMeshToGeometry(true, true);
      pushUndoSnapshot(snap);
      refreshAllColliderVisualizers();
      logConsole('Face créée (F)', 'ok');
    } else if (res.createdEdgeKey !== null) {
      if (em.selectionMode === 'edge') em.selEdges.add(res.createdEdgeKey);
      commitPolyMeshToGeometry(true, true);
      pushUndoSnapshot(snap);
      logConsole('Arête créée (F)', 'ok');
    } else {
      logConsole('Sélectionnez au moins 2 sommets ou 2 arêtes pour Remplir (F).', 'warn');
    }
  }, [commitPolyMeshToGeometry, logConsole, pushUndoSnapshot, refreshAllColliderVisualizers]);

  const handleEditBridge = useCallback(() => {
    const eng = engineRef.current;
    const em = eng.editMode;
    if (!em.active || !em.polyMesh) return;
    const snap = captureUndoSnapshot({
      label: 'Pont (Bridge)',
      gameObjects: eng.gameObjects,
      nextId: eng.nextId,
      selectedIds: eng.selectedIds,
      selectedId: eng.selectedId,
      includeMeshGeometry: true,
      editModePolyMesh: cloneMeshForEditSnapshot(em.polyMesh),
    });
    const res = bridgeSelection(em.polyMesh, em.selectionMode, em.selEdges, em.selFaces);
    if (res.newFaceIds.size > 0) {
      commitPolyMeshToGeometry(true, true);
      pushUndoSnapshot(snap);
      refreshAllColliderVisualizers();
      logConsole(`Pont créé (${res.newFaceIds.size} face(s))`, 'ok');
    } else {
      logConsole('Sélectionnez 2 faces ou 2 boucles d’arêtes pour créer un Pont.', 'warn');
    }
  }, [commitPolyMeshToGeometry, logConsole, pushUndoSnapshot, refreshAllColliderVisualizers]);

  const handleEditDuplicate = useCallback(() => {
    const eng = engineRef.current;
    const em = eng.editMode;
    if (!em.active || !em.polyMesh) return;
    const snap = captureUndoSnapshot({
      label: 'Dupliquer (Shift+D)',
      gameObjects: eng.gameObjects,
      nextId: eng.nextId,
      selectedIds: eng.selectedIds,
      selectedId: eng.selectedId,
      includeMeshGeometry: true,
      editModePolyMesh: cloneMeshForEditSnapshot(em.polyMesh),
    });
    const res = duplicateSelection(
      em.polyMesh,
      em.selectionMode,
      em.selVerts,
      em.selEdges,
      em.selFaces
    );
    if (res.newVerts.size === 0) {
      logConsole('Rien à dupliquer.', 'warn');
      return;
    }
    em.selVerts = res.newVerts;
    em.selEdges = res.newEdges;
    em.selFaces = res.newFaces;
    commitPolyMeshToGeometry(true, false);
    pushUndoSnapshot(snap);
    startEditModalTool('grab');
  }, [commitPolyMeshToGeometry, logConsole, pushUndoSnapshot, startEditModalTool]);

  const handleEditSelectionCenterChange = useCallback(
    (axis: 'x' | 'y' | 'z', value: number) => {
      const eng = engineRef.current;
      const em = eng.editMode;
      if (!em.active || !em.polyMesh || !editSelectionCenter) return;
      const selVerts = getSelectedVertexIds(
        em.polyMesh,
        em.selectionMode,
        em.selVerts,
        em.selEdges,
        em.selFaces
      );
      if (selVerts.size === 0) return;

      const delta = value - editSelectionCenter[axis];
      if (Math.abs(delta) < 1e-6) return;

      const snap = captureUndoSnapshot({
        label: `Déplacer sélection (${axis.toUpperCase()})`,
        gameObjects: eng.gameObjects,
        nextId: eng.nextId,
        selectedIds: eng.selectedIds,
        selectedId: eng.selectedId,
        includeMeshGeometry: true,
        editModePolyMesh: cloneMeshForEditSnapshot(em.polyMesh),
      });
      pushUndoSnapshot(snap);

      for (const vid of selVerts) {
        const v = em.polyMesh.vertices.get(vid);
        if (v) v.pos[axis] += delta;
      }
      commitPolyMeshToGeometry(true, true);
    },
    [commitPolyMeshToGeometry, editSelectionCenter, pushUndoSnapshot]
  );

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

      if (
        eng.editMode.active &&
        (validIds.length !== 1 || eng.editMode.goId !== resolvedPrimary)
      ) {
        exitEditMode();
      }

      eng.selectedIds = validIds;
      eng.selectedId = resolvedPrimary;
      setSelectedIds(validIds);
      setSelectedId(resolvedPrimary);
      if (validIds.length > 0) {
        setSelectedMaterialId(null);
      }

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

      if (!eng.editMode.active) {
        syncObjectTransformGizmo();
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
    [
      exitEditMode,
      refreshAllColliderVisualizers,
      syncCameraEditorVisibility,
      syncObjectTransformGizmo,
      syncTerrainNeighborVisuals,
    ]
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

  const hideSelectedObjects = useCallback(() => {
    const eng = engineRef.current;
    if (eng.isPlaying || eng.editMode.active || eng.selectedIds.length === 0) return;
    const targets = eng.selectedIds
      .map((id) => eng.gameObjects.find((g) => g.id === id))
      .filter((g): g is GameObjectData => Boolean(g));
    if (targets.length === 0) return;

    recordUndoBefore('Masquer la sélection (H)');
    for (const go of targets) {
      go.active = false;
      go.object3D.visible = false;
    }
    applySelectionState([], null);
    syncCameraEditorVisibility();
    refreshAllColliderVisualizers();
    syncReactObjects();
    logConsole(`${targets.length} objet(s) masqué(s) (Alt+H pour tout réafficher)`, 'info');
  }, [
    applySelectionState,
    logConsole,
    recordUndoBefore,
    refreshAllColliderVisualizers,
    syncCameraEditorVisibility,
    syncReactObjects,
  ]);

  const hideUnselectedObjects = useCallback(() => {
    const eng = engineRef.current;
    if (eng.isPlaying || eng.editMode.active) return;
    if (eng.selectedIds.length === 0) {
      logConsole('Sélectionnez au moins un objet avant Shift+H.', 'warn');
      return;
    }

    const keepSet = new Set<number>(eng.selectedIds);
    // Keep ancestors visible so selected nested children stay visible in Three.js
    for (const id of eng.selectedIds) {
      let pid = eng.gameObjects.find((g) => g.id === id)?.parentId ?? null;
      while (pid) {
        keepSet.add(pid);
        pid = eng.gameObjects.find((g) => g.id === pid)?.parentId ?? null;
      }
    }

    const toHide = eng.gameObjects.filter((g) => !keepSet.has(g.id) && g.active);
    if (toHide.length === 0) return;

    recordUndoBefore('Isoler sélection (Shift+H)');
    for (const go of toHide) {
      go.active = false;
      go.object3D.visible = false;
    }
    syncCameraEditorVisibility();
    refreshAllColliderVisualizers();
    syncObjectTransformGizmo();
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
      `${toHide.length} objet(s) non-sélectionné(s) masqué(s) (Alt+H pour tout afficher)`,
      'info'
    );
  }, [
    logConsole,
    recordUndoBefore,
    refreshAllColliderVisualizers,
    syncCameraEditorVisibility,
    syncObjectTransformGizmo,
    syncReactObjects,
  ]);

  const unhideAllObjects = useCallback(() => {
    const eng = engineRef.current;
    if (eng.isPlaying || eng.editMode.active) return;
    const hiddenGos = eng.gameObjects.filter((g) => !g.active || !g.object3D.visible);
    if (hiddenGos.length === 0) return;

    recordUndoBefore('Tout afficher (Alt+H)');
    const revealedIds: number[] = [];
    for (const go of hiddenGos) {
      go.active = true;
      go.object3D.visible = true;
      revealedIds.push(go.id);
    }
    applySelectionState(revealedIds, revealedIds[revealedIds.length - 1]);
    syncCameraEditorVisibility();
    refreshAllColliderVisualizers();
    syncReactObjects();
    logConsole(`${revealedIds.length} objet(s) réaffiché(s)`, 'ok');
  }, [
    applySelectionState,
    logConsole,
    recordUndoBefore,
    refreshAllColliderVisualizers,
    syncCameraEditorVisibility,
    syncReactObjects,
  ]);

  const applyTransformToSelected = useCallback(
    (kind: 'scale' | 'rotation' | 'location' | 'all') => {
      const eng = engineRef.current;
      if (eng.isPlaying || eng.editMode.active || eng.selectedIds.length === 0) {
        setObjectApplyMenuOpen(false);
        return;
      }

      const targets = eng.selectedIds
        .map((id) => eng.gameObjects.find((g) => g.id === id))
        .filter((g): g is GameObjectData => Boolean(g));
      if (targets.length === 0) {
        setObjectApplyMenuOpen(false);
        return;
      }

      const labelMap: Record<'scale' | 'rotation' | 'location' | 'all', string> = {
        scale: 'Appliquer Échelle (Ctrl+A)',
        rotation: 'Appliquer Rotation (Ctrl+A)',
        location: 'Appliquer Position (Ctrl+A)',
        all: 'Appliquer Toutes Transformations (Ctrl+A)',
      };
      recordUndoBefore(labelMap[kind], { includeMeshGeometry: true });

      const flipWinding = (geom: THREE.BufferGeometry) => {
        if (geom.index) {
          const idx = geom.index;
          for (let i = 0; i + 2 < idx.count; i += 3) {
            const b = idx.getX(i + 1);
            const c = idx.getX(i + 2);
            idx.setX(i + 1, c);
            idx.setX(i + 2, b);
          }
          idx.needsUpdate = true;
        } else {
          for (const attr of Object.values(geom.attributes)) {
            if (!attr) continue;
            const itemSize = attr.itemSize;
            const arr = attr.array as Float32Array;
            for (let i = 0; i + 2 < attr.count; i += 3) {
              const i1 = (i + 1) * itemSize;
              const i2 = (i + 2) * itemSize;
              for (let k = 0; k < itemSize; k++) {
                const tmp = arr[i1 + k];
                arr[i1 + k] = arr[i2 + k];
                arr[i2 + k] = tmp;
              }
            }
            attr.needsUpdate = true;
          }
        }
      };

      let appliedCount = 0;

      for (const go of targets) {
        const obj = go.object3D;
        let changed = false;

        if (kind === 'scale' || kind === 'all') {
          const sx = obj.scale.x;
          const sy = obj.scale.y;
          const sz = obj.scale.z;
          if (Math.abs(sx - 1) > 1e-5 || Math.abs(sy - 1) > 1e-5 || Math.abs(sz - 1) > 1e-5) {
            changed = true;
            if (obj instanceof THREE.Mesh && !obj.userData.editorOnly && obj.geometry) {
              obj.geometry.scale(sx, sy, sz);
              if (sx * sy * sz < 0) flipWinding(obj.geometry);
              obj.geometry.computeVertexNormals();
              obj.geometry.computeBoundingBox();
              obj.geometry.computeBoundingSphere();
            } else if (go.type === 'model') {
              const bakeSubtree = (node: THREE.Object3D) => {
                for (const child of node.children) {
                  if (child.userData?.editorOnly) continue;
                  if (child.userData?.gameObjectId) {
                    child.position.multiply(obj.scale);
                    child.scale.multiply(obj.scale);
                    continue;
                  }
                  child.position.multiply(obj.scale);
                  if (child instanceof THREE.Mesh && child.geometry) {
                    child.geometry.scale(sx, sy, sz);
                    if (sx * sy * sz < 0) flipWinding(child.geometry);
                    child.geometry.computeVertexNormals();
                    child.geometry.computeBoundingBox();
                    child.geometry.computeBoundingSphere();
                  }
                  bakeSubtree(child);
                }
              };
              bakeSubtree(obj);
            }
            for (const child of obj.children) {
              if (child.userData?.editorOnly) continue;
              if (go.type !== 'model' || child.userData?.gameObjectId) {
                child.position.multiply(obj.scale);
                child.scale.multiply(obj.scale);
              }
            }
            go.components = go.components.map((c) => {
              if (c.kind !== 'box_collider') return c;
              return {
                ...c,
                center: {
                  x: Number((c.center.x * sx).toFixed(4)),
                  y: Number((c.center.y * sy).toFixed(4)),
                  z: Number((c.center.z * sz).toFixed(4)),
                },
                size: {
                  x: Math.max(0.05, Number((c.size.x * Math.abs(sx)).toFixed(4))),
                  y: Math.max(0.05, Number((c.size.y * Math.abs(sy)).toFixed(4))),
                  z: Math.max(0.05, Number((c.size.z * Math.abs(sz)).toFixed(4))),
                },
              };
            });
            obj.scale.set(1, 1, 1);
          }
        }

        if (kind === 'rotation' || kind === 'all') {
          const q = obj.quaternion.clone();
          if (Math.abs(q.w - 1) > 1e-5) {
            changed = true;
            if (obj instanceof THREE.Mesh && !obj.userData.editorOnly && obj.geometry) {
              obj.geometry.applyQuaternion(q);
              obj.geometry.computeVertexNormals();
              obj.geometry.computeBoundingBox();
              obj.geometry.computeBoundingSphere();
            } else if (go.type === 'model') {
              const rotSubtree = (node: THREE.Object3D) => {
                for (const child of node.children) {
                  if (child.userData?.editorOnly) continue;
                  child.position.applyQuaternion(q);
                  child.quaternion.premultiply(q);
                  if (!child.userData?.gameObjectId) {
                    rotSubtree(child);
                  }
                }
              };
              rotSubtree(obj);
            }
            if (go.type !== 'model') {
              for (const child of obj.children) {
                if (child.userData?.editorOnly) continue;
                child.position.applyQuaternion(q);
                child.quaternion.premultiply(q);
              }
            }
            obj.rotation.set(0, 0, 0);
          }
        }

        if (kind === 'location' || kind === 'all') {
          const pos = obj.position.clone();
          if (pos.lengthSq() > 1e-8) {
            changed = true;
            const invRS = new THREE.Matrix4()
              .compose(new THREE.Vector3(), obj.quaternion, obj.scale)
              .invert();
            const localOffset = pos.clone().applyMatrix4(invRS);
            if (obj instanceof THREE.Mesh && !obj.userData.editorOnly && obj.geometry) {
              obj.geometry.translate(localOffset.x, localOffset.y, localOffset.z);
              obj.geometry.computeBoundingBox();
              obj.geometry.computeBoundingSphere();
            }
            for (const child of obj.children) {
              if (child.userData?.editorOnly) continue;
              child.position.add(localOffset);
            }
            go.components = go.components.map((c) => {
              if (c.kind !== 'box_collider') return c;
              return {
                ...c,
                center: {
                  x: Number((c.center.x + localOffset.x).toFixed(4)),
                  y: Number((c.center.y + localOffset.y).toFixed(4)),
                  z: Number((c.center.z + localOffset.z).toFixed(4)),
                },
              };
            });
            obj.position.set(0, 0, 0);
          }
        }

        if (changed) appliedCount++;
      }

      setObjectApplyMenuOpen(false);
      refreshAllColliderVisualizers();
      syncObjectTransformGizmo();
      syncReactObjects();
      setTransformRevision((r) => r + 1);
      logConsole(
        appliedCount > 0
          ? `${labelMap[kind]} appliqué sur ${appliedCount} objet(s)`
          : 'Transformation déjà identitaire (1, 1, 1)',
        appliedCount > 0 ? 'ok' : 'info'
      );
    },
    [
      logConsole,
      recordUndoBefore,
      refreshAllColliderVisualizers,
      syncObjectTransformGizmo,
      syncReactObjects,
    ]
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
            if (params.object3D.parent) {
              parentGo.object3D.updateMatrixWorld(true);
              parentGo.object3D.attach(params.object3D);
            } else {
              parentGo.object3D.add(params.object3D);
            }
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

  const handleEditAction = useCallback(
    (action: string) => {
      const eng = engineRef.current;
      const em = eng.editMode;
      if (!em.active || !em.polyMesh || !em.targetMesh) return;

      if (action === 'select_linked') {
        const res = selectLinked(
          em.polyMesh,
          em.selectionMode,
          em.selVerts,
          em.selEdges,
          em.selFaces
        );
        em.selVerts = res.verts;
        em.selEdges = res.edges;
        em.selFaces = res.faces;
        syncEditStatsAndPivot(true);
        return;
      }

      if (action === 'invert_sel') {
        if (em.selectionMode === 'vertex') {
          const next = new Set<number>();
          for (const vid of em.polyMesh.vertices.keys()) {
            if (!em.selVerts.has(vid)) next.add(vid);
          }
          em.selVerts = next;
        } else if (em.selectionMode === 'edge') {
          const edgeMap = buildEdgeMap(em.polyMesh);
          const next = new Set<string>();
          for (const k of edgeMap.keys()) {
            if (!em.selEdges.has(k)) next.add(k);
          }
          em.selEdges = next;
        } else {
          const next = new Set<number>();
          for (const fid of em.polyMesh.faces.keys()) {
            if (!em.selFaces.has(fid)) next.add(fid);
          }
          em.selFaces = next;
        }
        syncEditStatsAndPivot(true);
        return;
      }

      if (action === 'grow_sel' || action === 'shrink_sel') {
        const res = growOrShrinkSelection(
          em.polyMesh,
          em.selectionMode,
          em.selVerts,
          em.selEdges,
          em.selFaces,
          action === 'grow_sel'
        );
        em.selVerts = res.verts;
        em.selEdges = res.edges;
        em.selFaces = res.faces;
        syncEditStatsAndPivot(true);
        return;
      }

      if (action === 'separate') {
        if (em.selFaces.size === 0 || em.selFaces.size >= em.polyMesh.faces.size) {
          logConsole('Sélectionnez une partie des faces (pas toutes) pour Séparer (P).', 'warn');
          return;
        }
        const sourceGo = eng.gameObjects.find((g) => g.id === em.goId);
        if (!sourceGo) return;
        const snap = captureUndoSnapshot({
          label: 'Séparer Faces (P)',
          gameObjects: eng.gameObjects,
          nextId: eng.nextId,
          selectedIds: eng.selectedIds,
          selectedId: eng.selectedId,
          includeMeshGeometry: true,
          editModePolyMesh: cloneMeshForEditSnapshot(em.polyMesh),
        });
        const newPoly = separateSelectedFaces(em.polyMesh, em.selFaces);
        if (!newPoly) return;
        em.selFaces.clear();
        pruneEditSelectionSets();
        commitPolyMeshToGeometry(true, true);

        const built = buildBufferGeometryFromPolyMesh(newPoly);
        built.geometry.computeBoundingBox();
        built.geometry.computeBoundingSphere();
        const clonedMat = Array.isArray(em.targetMesh.material)
          ? em.targetMesh.material.map((m) => m.clone())
          : em.targetMesh.material.clone();
        const newMesh = new THREE.Mesh(built.geometry, clonedMat);
        newMesh.castShadow = !eng.isSoftwareGl;
        newMesh.receiveShadow = !eng.isSoftwareGl;

        // Place separated part as a direct child of sourceGo with accurate relative transform
        sourceGo.object3D.updateMatrixWorld(true);
        em.targetMesh.updateMatrixWorld(true);
        const relMatrix = sourceGo.object3D.matrixWorld
          .clone()
          .invert()
          .multiply(em.targetMesh.matrixWorld);
        relMatrix.decompose(newMesh.position, newMesh.quaternion, newMesh.scale);

        const existingNames = new Set(eng.gameObjects.map((g) => g.name));
        let partName = `${sourceGo.name}_Part`;
        if (existingNames.has(partName)) {
          let idx = 2;
          while (existingNames.has(`${sourceGo.name}_Part_${idx}`)) idx++;
          partName = `${sourceGo.name}_Part_${idx}`;
        }

        registerGameObject({
          name: partName,
          type: 'mesh',
          object3D: newMesh,
          parentId: sourceGo.id,
          autoSelect: false,
          meta: {
            materialId: sourceGo.meta.materialId ?? null,
            textureId: sourceGo.meta.textureId ?? null,
            textureName: sourceGo.meta.textureName ?? null,
            tileX: sourceGo.meta.tileX ?? 1,
            tileY: sourceGo.meta.tileY ?? 1,
          },
        });
        pushUndoSnapshot(snap);
        logConsole(
          `Faces séparées en enfant "${partName}" de "${sourceGo.name}" (sélectionnable dans la scène)`,
          'ok'
        );
        return;
      }

      const snap = captureUndoSnapshot({
        label: `Outil Maillage (${action})`,
        gameObjects: eng.gameObjects,
        nextId: eng.nextId,
        selectedIds: eng.selectedIds,
        selectedId: eng.selectedId,
        includeMeshGeometry: true,
        editModePolyMesh: cloneMeshForEditSnapshot(em.polyMesh),
      });

      if (action === 'poke') {
        const record: LastEditOperatorRecord = {
          id: `op_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          kind: 'poke',
          label: 'Poke Faces',
          preMesh: cloneMeshForEditSnapshot(em.polyMesh),
          preSelVerts: new Set(em.selVerts),
          preSelEdges: new Set(em.selEdges),
          preSelFaces: new Set(em.selFaces),
          preSelectionMode: em.selectionMode,
          preActiveVertId: em.activeVertId,
          params: { pokeOffset: 0 },
        };
        executeEditOperatorRecord(record);
        pushUndoSnapshot(snap);
        return;
      }

      if (action === 'smooth_verts') {
        const record: LastEditOperatorRecord = {
          id: `op_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          kind: 'smooth_verts',
          label: 'Smooth Vertices',
          preMesh: cloneMeshForEditSnapshot(em.polyMesh),
          preSelVerts: new Set(em.selVerts),
          preSelEdges: new Set(em.selEdges),
          preSelFaces: new Set(em.selFaces),
          preSelectionMode: em.selectionMode,
          preActiveVertId: em.activeVertId,
          params: { factor: 0.5, repeat: 1 },
        };
        executeEditOperatorRecord(record);
        pushUndoSnapshot(snap);
        return;
      }

      if (action === 'recalc_normals') {
        recalculateNormalsOutward(em.polyMesh);
      } else if (action === 'flip_normals') {
        flipFaceNormals(em.polyMesh, em.selFaces);
      } else if (action === 'triangulate') {
        const res = triangulateFaces(em.polyMesh, em.selFaces);
        if (em.selectionMode === 'face' && em.selFaces.size > 0) em.selFaces = res.newFaceIds;
      } else if (action === 'recalc_uv') {
        recalculateBoxUVs(em.polyMesh);
      } else if (action === 'mirror_x' || action === 'mirror_y' || action === 'mirror_z') {
        const axis = action.slice(-1) as 'x' | 'y' | 'z';
        const verts = getSelectedVertexIds(
          em.polyMesh,
          em.selectionMode,
          em.selVerts,
          em.selEdges,
          em.selFaces
        );
        mirrorSelectedVertices(em.polyMesh, verts, axis);
      }

      em.lastOperator = null;
      setEditLastOperator(null);
      commitPolyMeshToGeometry(true, true);
      pushUndoSnapshot(snap);
      refreshAllColliderVisualizers();
    },
    [commitPolyMeshToGeometry, executeEditOperatorRecord, logConsole, pruneEditSelectionSets, pushUndoSnapshot, refreshAllColliderVisualizers, registerGameObject, syncEditStatsAndPivot]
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

        if (eng.editMode.active) {
          syncEditStatsAndPivot(true);
          return;
        }

        syncObjectTransformGizmo();
      }
    },
    [syncEditStatsAndPivot, syncMouseButtonsForControls, syncObjectTransformGizmo]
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

  const handleGizmoOrbitDrag = useCallback(
    (dx: number, dy: number) => {
      const eng = engineRef.current;
      const activeCam = eng.activeEditorCamera || eng.editorCamera;
      const oc = eng.orbitControls;
      if (eng.isPlaying || !activeCam || !oc) return;

      eng.focusAnim.active = false;
      if (eng.activeAxisView !== null || eng.lockedFaceAxis !== null) {
        eng.activeAxisView = null;
        eng.lockedFaceAxis = null;
        setActiveAxisView(null);
        syncMouseButtonsForControls();
      }

      const offset = activeCam.position.clone().sub(oc.target);
      const spherical = new THREE.Spherical().setFromVector3(offset);
      spherical.theta -= dx * 0.012;
      spherical.phi = THREE.MathUtils.clamp(spherical.phi - dy * 0.012, 0.03, Math.PI - 0.03);
      offset.setFromSpherical(spherical);

      activeCam.position.copy(oc.target).add(offset);
      activeCam.lookAt(oc.target);
      oc.update();
      sceneGizmoRef.current?.updateFromCamera(activeCam.quaternion);
    },
    [syncMouseButtonsForControls]
  );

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
      const wrapper = viewportWrapperRef.current;
      const aspect =
        wrapper && wrapper.clientWidth > 0 && wrapper.clientHeight > 0
          ? wrapper.clientWidth / wrapper.clientHeight
          : 16 / 9;
      const cam = new THREE.PerspectiveCamera(60, aspect, 0.1, 1000);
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
      geom.computeVertexNormals();
      geom.computeBoundingBox();
      geom.computeBoundingSphere();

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

      const isDirectMesh = go.object3D instanceof THREE.Mesh;
      const visitTexNode = (node: THREE.Object3D) => {
        if (
          node !== go.object3D &&
          isDirectMesh &&
          typeof node.userData?.gameObjectId === 'number'
        ) {
          return;
        }
        if (node instanceof THREE.Mesh && !node.userData.editorOnly) {
          const mats = Array.isArray(node.material) ? node.material : [node.material];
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
        for (const ch of node.children) {
          visitTexNode(ch);
        }
      };
      visitTexNode(go.object3D);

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
          for (const child of [...container.children]) {
            if (child.userData.editorOnly || !hasMeshDescendant(child)) continue;

            if (child instanceof THREE.Mesh) {
              const partName = child.name?.trim() || `${baseName}_Part_${fallbackCounter.n++}`;
              const subMeshGo = registerGameObject({
                name: partName,
                type: 'model',
                object3D: child,
                parentId,
                autoSelect: false,
                meta: { textureName: null, tileX: 1, tileY: 1, sourceFile: mod.name },
              });
              if (subMeshGo && child.children.some((c) => hasMeshDescendant(c))) {
                expandedIds[subMeshGo.id] = true;
                registerSubParts(child, subMeshGo.id);
              }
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

          loadedGroup.traverse((child) => {
            if (child instanceof THREE.Mesh) {
              child.castShadow = !eng.isSoftwareGl;
              child.receiveShadow = !eng.isSoftwareGl;
              if (Array.isArray(child.material)) {
                child.material = child.material.map((mat) => toStandardMaterial(mat));
              } else {
                child.material = toStandardMaterial(child.material);
              }
            }
          });

          const { root, partCount, autoScaleFactor } = normalizeImportedModelRoot(loadedGroup);
          if (autoScaleFactor !== null) {
            logConsole(
              `Échelle auto-ajustée pour ${file.name} (facteur ${autoScaleFactor.toFixed(3)})`
            );
          }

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
    if (eng.editMode.active) {
      exitEditMode();
    }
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
    eng.carRuntime.reset();
    eng.cameraTpsRuntime.reset(eng.gameObjects);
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

    const wrapper = viewportWrapperRef.current;
    if (
      mainCamGo.object3D instanceof THREE.PerspectiveCamera &&
      wrapper &&
      wrapper.clientWidth > 0 &&
      wrapper.clientHeight > 0
    ) {
      mainCamGo.object3D.aspect = wrapper.clientWidth / wrapper.clientHeight;
      mainCamGo.object3D.updateProjectionMatrix();
    }
    mainCamGo.object3D.updateMatrixWorld(true);

    eng.gameObjects.forEach((g) => {
      g.object3D.traverse((child) => {
        if (child.userData?.editorOnly) child.visible = false;
      });
      if (g.meta.visualGroup) g.meta.visualGroup.visible = false;
      disposeColliderVisualizers(g.object3D);
    });

    logConsole(`Jeu démarré sur la caméra "${mainCamGo.name}"`, 'ok');
  }, [exitEditMode, logConsole]);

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
    eng.carRuntime.reset();
    eng.cameraTpsRuntime.reset(eng.gameObjects);

    if (eng.editorOnlyGroup) eng.editorOnlyGroup.visible = true;
    if (eng.gizmoHelper) eng.gizmoHelper.visible = true;
    if (eng.orbitControls) eng.orbitControls.enabled = true;

    eng.gameObjects.forEach((g) => {
      g.object3D.traverse((child) => {
        if (child.userData?.editorOnly) child.visible = true;
      });
    });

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

    const multiSelectPivot = new THREE.Group();
    multiSelectPivot.userData.editorOnly = true;
    scene.add(multiSelectPivot);
    eng.multiSelectPivot = multiSelectPivot;

    transformControls.addEventListener('dragging-changed', (e) => {
      orbitControls.enabled = !e.value;
      const em = eng.editMode;
      if (em.active && em.polyMesh && em.targetMesh && em.visuals) {
        if (e.value) {
          const selVertIds = getSelectedVertexIds(
            em.polyMesh,
            em.selectionMode,
            em.selVerts,
            em.selEdges,
            em.selFaces
          );
          const startPositions = new Map<number, THREE.Vector3>();
          for (const vid of selVertIds) {
            const v = em.polyMesh.vertices.get(vid);
            if (v) startPositions.set(vid, v.pos.clone());
          }
          em.visuals.editPivot.updateMatrixWorld(true);
          em.gizmoDrag = {
            startPositions,
            startPivotMatrixWorld: em.visuals.editPivot.matrixWorld.clone(),
            undoSnap: captureUndoSnapshot({
              label: 'Édition Maillage (Gizmo)',
              gameObjects: eng.gameObjects,
              nextId: eng.nextId,
              selectedIds: eng.selectedIds,
              selectedId: eng.selectedId,
              includeMeshGeometry: true,
            }),
          };
        } else if (em.gizmoDrag) {
          pushUndoSnapshot(em.gizmoDrag.undoSnap);
          em.gizmoDrag = null;
          syncEditStatsAndPivot(true);
          refreshAllColliderVisualizers();
          syncReactObjects();
        }
        return;
      }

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

        if (
          eng.selectedIds.length >= 1 &&
          transformControls.object === eng.multiSelectPivot &&
          eng.multiSelectPivot
        ) {
          const selectedSet = new Set(eng.selectedIds);
          const topSelected = eng.gameObjects.filter((g) => {
            if (!selectedSet.has(g.id)) return false;
            let pid = g.parentId ?? null;
            while (pid) {
              if (selectedSet.has(pid)) return false;
              const p = eng.gameObjects.find((x) => x.id === pid);
              pid = p?.parentId ?? null;
            }
            return true;
          });
          eng.multiSelectPivot.updateMatrixWorld(true);
          const pivotStartQuat = eng.multiSelectPivot.quaternion.clone();
          const pivotStartQuatInv = pivotStartQuat.clone().invert();
          eng.multiSelectDrag = {
            pivotStartPos: eng.multiSelectPivot.position.clone(),
            pivotStartQuat,
            pivotStartQuatInv,
            items: topSelected.map((go) => {
              go.object3D.updateMatrixWorld(true);
              const startWorldPos = new THREE.Vector3();
              const startWorldQuat = new THREE.Quaternion();
              go.object3D.getWorldPosition(startWorldPos);
              go.object3D.getWorldQuaternion(startWorldQuat);
              const parentInvMatrixWorld = go.object3D.parent
                ? go.object3D.parent.matrixWorld.clone().invert()
                : new THREE.Matrix4();
              const parentInvWorldQuat = new THREE.Quaternion();
              if (go.object3D.parent && go.object3D.parent !== scene) {
                go.object3D.parent.getWorldQuaternion(parentInvWorldQuat);
                parentInvWorldQuat.invert();
              }
              return {
                go,
                startWorldPos,
                startWorldQuat,
                startLocalScale: go.object3D.scale.clone(),
                parentInvMatrixWorld,
                parentInvWorldQuat,
              };
            }),
          };
        } else {
          eng.multiSelectDrag = null;
        }
      } else if (eng.pendingGizmoUndo) {
        if (eng.multiSelectDrag) {
          let stitchedTerrain = false;
          for (const item of eng.multiSelectDrag.items) {
            if (item.go.type !== 'terrain') continue;
            const prevItem = eng.pendingGizmoUndo.items.find((it) => it.id === item.go.id);
            if (
              prevItem &&
              Math.abs(prevItem.position.y - item.go.object3D.position.y) > 1e-4
            ) {
              stitchNeighborsToModifiedTerrain(item.go, eng.gameObjects);
              stitchedTerrain = true;
            }
          }
          if (stitchedTerrain) refreshAllColliderVisualizers();
          syncTerrainNeighborVisuals();
          eng.multiSelectDrag = null;
          syncObjectTransformGizmo();
        } else {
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
        }
        pushUndoSnapshot(eng.pendingGizmoUndo);
        eng.pendingGizmoUndo = null;
      }
    });
    transformControls.addEventListener('objectChange', () => {
      const em = eng.editMode;
      if (em.active && em.gizmoDrag && em.polyMesh && em.targetMesh && em.visuals) {
        em.targetMesh.updateMatrixWorld(true);
        em.visuals.editPivot.updateMatrixWorld(true);
        const invMeshWorld = em.targetMesh.matrixWorld.clone().invert();
        const invStartPivot = em.gizmoDrag.startPivotMatrixWorld.clone().invert();
        const localDelta = invMeshWorld
          .multiply(em.visuals.editPivot.matrixWorld)
          .multiply(invStartPivot)
          .multiply(em.targetMesh.matrixWorld);
        for (const [vid, orig] of em.gizmoDrag.startPositions) {
          const v = em.polyMesh.vertices.get(vid);
          if (v) v.pos.copy(orig).applyMatrix4(localDelta);
        }
        commitPolyMeshToGeometry(true, false);
      } else if (
        eng.multiSelectDrag &&
        eng.multiSelectPivot &&
        transformControls.object === eng.multiSelectPivot
      ) {
        const pivotPos = eng.multiSelectPivot.position;
        const deltaQuat = eng.multiSelectPivot.quaternion
          .clone()
          .multiply(eng.multiSelectDrag.pivotStartQuatInv);
        const sx = eng.multiSelectPivot.scale.x;
        const sy = eng.multiSelectPivot.scale.y;
        const sz = eng.multiSelectPivot.scale.z;
        const offset = new THREE.Vector3();
        const newWorldPos = new THREE.Vector3();
        const newWorldQuat = new THREE.Quaternion();
        for (const item of eng.multiSelectDrag.items) {
          offset.copy(item.startWorldPos).sub(eng.multiSelectDrag.pivotStartPos);
          offset.applyQuaternion(eng.multiSelectDrag.pivotStartQuatInv);
          offset.set(offset.x * sx, offset.y * sy, offset.z * sz);
          offset.applyQuaternion(eng.multiSelectPivot.quaternion);
          newWorldPos.copy(pivotPos).add(offset);

          if (item.go.object3D.parent && item.go.object3D.parent !== scene) {
            newWorldPos.applyMatrix4(item.parentInvMatrixWorld);
          }
          item.go.object3D.position.copy(newWorldPos);

          newWorldQuat.copy(deltaQuat).multiply(item.startWorldQuat);
          if (item.go.object3D.parent && item.go.object3D.parent !== scene) {
            newWorldQuat.premultiply(item.parentInvWorldQuat);
          }
          item.go.object3D.quaternion.copy(newWorldQuat);

          item.go.object3D.scale.set(
            Math.max(0.01, item.startLocalScale.x * sx),
            Math.max(0.01, item.startLocalScale.y * sy),
            Math.max(0.01, item.startLocalScale.z * sz)
          );
          item.go.object3D.updateMatrixWorld(true);
        }
        refreshAllColliderVisualizers();
        syncTerrainNeighborVisuals();
      }
      setTransformRevision((r) => r + 1);
    });

    const editorOnlyGroup = new THREE.Group();
    scene.add(editorOnlyGroup);
    eng.editorOnlyGroup = editorOnlyGroup;

    const editVisuals = new EditModeVisuals(editorOnlyGroup);
    eng.editMode.visuals = editVisuals;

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
      syncObjectTransformGizmo();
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
      computeSelectionWorldCenter(targets, worldPivot);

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
      if (eng.editMode.modal) {
        cancelEditModal();
        return;
      }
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
        includeMeshGeometry: snap.hasMeshGeometry,
        editModePolyMesh:
          eng.editMode.active && eng.editMode.polyMesh
            ? cloneMeshForEditSnapshot(eng.editMode.polyMesh)
            : undefined,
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
      if (eng.editMode.active && eng.editMode.goId !== null) {
        const emGo = eng.gameObjects.find((g) => g.id === eng.editMode.goId);
        const emMesh = findEditableMeshForGo(emGo);
        if (emGo && emMesh) {
          eng.editMode.targetMesh = emMesh;
          eng.editMode.polyMesh = snap.editModePolyMesh
            ? cloneMeshForEditSnapshot(snap.editModePolyMesh as PolyMeshData)
            : polyMeshFromBufferGeometry(emMesh.geometry);
          pruneEditSelectionSets();
          commitPolyMeshToGeometry(false, true);
        } else {
          exitEditMode();
        }
      }
      eng.editMode.lastOperator = null;
      setEditLastOperator(null);
      syncCameraEditorVisibility();
      refreshAllColliderVisualizers();
      setTransformRevision((r) => r + 1);
      syncUndoFlags();
      logConsole(`Annulé (Ctrl+Z) : ${snap.label}`);
    };

    const performRedo = () => {
      if (eng.blenderScale || eng.editMode.modal) return;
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
        includeMeshGeometry: snap.hasMeshGeometry,
        editModePolyMesh:
          eng.editMode.active && eng.editMode.polyMesh
            ? cloneMeshForEditSnapshot(eng.editMode.polyMesh)
            : undefined,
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
      if (eng.editMode.active && eng.editMode.goId !== null) {
        const emGo = eng.gameObjects.find((g) => g.id === eng.editMode.goId);
        const emMesh = findEditableMeshForGo(emGo);
        if (emGo && emMesh) {
          eng.editMode.targetMesh = emMesh;
          eng.editMode.polyMesh = snap.editModePolyMesh
            ? cloneMeshForEditSnapshot(snap.editModePolyMesh as PolyMeshData)
            : polyMeshFromBufferGeometry(emMesh.geometry);
          pruneEditSelectionSets();
          commitPolyMeshToGeometry(false, true);
        } else {
          exitEditMode();
        }
      }
      eng.editMode.lastOperator = null;
      setEditLastOperator(null);
      syncCameraEditorVisibility();
      refreshAllColliderVisualizers();
      setTransformRevision((r) => r + 1);
      syncUndoFlags();
      logConsole(`Rétabli : ${snap.label}`);
    };

    // Pointer Events
    let pointerDownPos = { x: 0, y: 0 };

    const onContextMenu = (e: MouseEvent) => {
      if (eng.suppressNextContextMenu || eng.blenderScale || eng.editMode.modal) {
        e.preventDefault();
        eng.suppressNextContextMenu = false;
      }
    };

    const onWheelEditModal = (e: WheelEvent) => {
      const em = eng.editMode;
      if (em.active && em.modal && (em.modal.tool === 'loop_cut' || em.modal.tool === 'bevel')) {
        e.preventDefault();
        e.stopPropagation();
        handleEditAdjustModalCount(e.deltaY < 0 ? 1 : -1);
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
      eng.lastPointerPos = { x: e.clientX, y: e.clientY };
      if (objectApplyMenuOpenRef.current) {
        setObjectApplyMenuOpen(false);
      }

      if (eng.isPlaying) {
        eng.playState.isLooking = true;
        return;
      }

      if (eng.editMode.active && eng.editMode.modal) {
        const modal = eng.editMode.modal;
        if (modal.tool === 'loop_cut' && modal.loopCutPhase === 'slide') {
          if (e.button === 2) {
            // Blender: right-click during Edge Slide snaps cut to exact center (0.5) and confirms
            eng.suppressNextContextMenu = true;
            if (modal.loopCutRing && modal.loopCutRing.length > 0) {
              const working = cloneMeshForEditSnapshot(modal.startMesh);
              const res = applyLoopCut(working, modal.loopCutRing, modal.loopCutCuts, 0.5);
              eng.editMode.polyMesh = working;
              eng.editMode.selEdges = res.newEdgeKeys;
              modal.loopCutSlideT = 0.5;
              commitPolyMeshToGeometry(true, false);
            }
            confirmEditModal();
            return;
          }
          if (e.button === 0) {
            confirmEditModal();
            return;
          }
        }
        if (e.button === 2) {
          eng.suppressNextContextMenu = true;
          cancelEditModal();
          return;
        }
        if (e.button === 0) {
          if (modal.tool === 'box_select') {
            const rect = renderer.domElement.getBoundingClientRect();
            modal.boxDragging = true;
            modal.boxStartX = e.clientX - rect.left;
            modal.boxStartY = e.clientY - rect.top;
            updateEditModalTool(e.clientX, e.clientY, e.shiftKey);
            return;
          }
          if (modal.tool === 'loop_cut') {
            if (modal.loopCutHover && eng.editMode.polyMesh) {
              const ring = findLoopCutRing(eng.editMode.polyMesh, modal.loopCutHover.edgeKey);
              if (ring.length > 0) {
                const seg0 = ring[0];
                const pu0 = modal.startMesh.vertices.get(seg0.u0)?.pos;
                const pu1 = modal.startMesh.vertices.get(seg0.u1)?.pos;
                const pw0 = modal.startMesh.vertices.get(seg0.w0)?.pos;
                const pw1 = modal.startMesh.vertices.get(seg0.w1)?.pos;
                if (pu0 && pu1 && pw0 && pw1) {
                  modal.loopCutPhase = 'slide';
                  modal.loopCutRing = ring;
                  modal.loopCutStartEdgeKey = modal.loopCutHover.edgeKey;
                  modal.loopCutSlideSpan = {
                    aLocal: pu0.clone().add(pw0).multiplyScalar(0.5),
                    bLocal: pu1.clone().add(pw1).multiplyScalar(0.5),
                  };
                  modal.loopCutSlideAnchorX = e.clientX;
                  modal.loopCutSlideAnchorY = e.clientY;
                  modal.loopCutSlideT = 0.5;
                  updateEditModalTool(e.clientX, e.clientY, e.shiftKey);
                  return;
                }
              }
            }
            cancelEditModal();
            return;
          }
          if (modal.tool === 'knife') {
            return;
          }
          confirmEditModal();
          return;
        }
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
        const activeCamGo = eng.gameObjects.find((g) => g.id === eng.playState.activeCameraId);
        const activeTps = eng.cameraTpsRuntime.getActiveTpsComponent(activeCamGo);
        if (activeCamGo && activeTps && activeTps.targetGoId && activeTps.allowMouseOrbit) {
          eng.cameraTpsRuntime.addOrbitDelta(activeCamGo.id, e.movementX, e.movementY);
        } else {
          eng.playState.yaw -= e.movementX * 0.003;
          eng.playState.pitch = THREE.MathUtils.clamp(
            eng.playState.pitch - e.movementY * 0.003,
            -Math.PI / 2 + 0.05,
            Math.PI / 2 - 0.05
          );
        }
        return;
      }

      if (!eng.isPlaying && eng.editMode.active && eng.editMode.modal) {
        updateEditModalTool(e.clientX, e.clientY, e.shiftKey);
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

      if (eng.editMode.active && eng.editMode.modal) {
        const modal = eng.editMode.modal;
        const movedModal = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
        if (modal.tool === 'box_select' && modal.boxDragging && e.button === 0) {
          modal.boxDragging = false;
          const rect = renderer.domElement.getBoundingClientRect();
          const mx = e.clientX - rect.left;
          const my = e.clientY - rect.top;
          const box = {
            x: Math.min(modal.boxStartX, mx),
            y: Math.min(modal.boxStartY, my),
            w: Math.abs(mx - modal.boxStartX),
            h: Math.abs(my - modal.boxStartY),
          };
          if (eng.editMode.targetMesh && eng.editMode.polyMesh && box.w > 3 && box.h > 3) {
            const res = selectElementsInScreenBox({
              box,
              renderer,
              camera: eng.activeEditorCamera || editorCamera,
              targetMesh: eng.editMode.targetMesh,
              polyMesh: eng.editMode.polyMesh,
              mode: eng.editMode.selectionMode,
              xray: eng.editMode.xray,
            });
            if (!e.shiftKey) {
              eng.editMode.selVerts.clear();
              eng.editMode.selEdges.clear();
              eng.editMode.selFaces.clear();
            }
            res.verts.forEach((v) => eng.editMode.selVerts.add(v));
            res.edges.forEach((ek) => eng.editMode.selEdges.add(ek));
            res.faces.forEach((f) => eng.editMode.selFaces.add(f));
          }
          confirmEditModal();
          return;
        }
        if (modal.tool === 'knife' && e.button === 0 && movedModal < 5 && e.target === renderer.domElement) {
          if (eng.editMode.targetMesh && eng.editMode.polyMesh) {
            const snap = pickKnifeSnapPoint({
              clientX: e.clientX,
              clientY: e.clientY,
              renderer,
              camera: eng.activeEditorCamera || editorCamera,
              targetMesh: eng.editMode.targetMesh,
              polyMesh: eng.editMode.polyMesh,
            });
            if (snap) {
              modal.knifePoints.push(snap);
              updateEditModalTool(e.clientX, e.clientY, e.shiftKey);
            }
          }
          return;
        }
        if (
          modal.tool === 'loop_cut' &&
          modal.loopCutPhase === 'slide' &&
          e.button === 0 &&
          movedModal >= 6
        ) {
          confirmEditModal();
          return;
        }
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
        eng.editMode.active &&
        eng.editMode.targetMesh &&
        eng.editMode.polyMesh &&
        e.button === 0 &&
        moved < 5 &&
        !transformControls.dragging &&
        e.target === renderer.domElement
      ) {
        const em = eng.editMode;
        const activeCam = eng.activeEditorCamera || editorCamera;
        if (e.altKey && (em.selectionMode === 'edge' || em.selectionMode === 'face')) {
          if (em.selectionMode === 'edge') {
            const picked = pickEditElement({
              clientX: e.clientX,
              clientY: e.clientY,
              renderer,
              camera: activeCam,
              targetMesh: em.targetMesh!,
              polyMesh: em.polyMesh!,
              mode: 'edge',
              xray: em.xray,
            });
            if (picked.edgeKey) {
              const loop = findEdgeLoop(em.polyMesh!, picked.edgeKey);
              if (!e.shiftKey) em.selEdges.clear();
              for (const lk of loop) em.selEdges.add(lk);
              syncEditStatsAndPivot(true);
              return;
            }
          } else {
            const loopHit = pickLoopCutEdge({
              clientX: e.clientX,
              clientY: e.clientY,
              renderer,
              camera: activeCam,
              targetMesh: em.targetMesh!,
              polyMesh: em.polyMesh!,
            });
            if (loopHit) {
              const fLoop = findFaceLoop(em.polyMesh!, loopHit.edgeKey);
              if (!e.shiftKey) em.selFaces.clear();
              for (const fid of fLoop) em.selFaces.add(fid);
              syncEditStatsAndPivot(true);
              return;
            }
          }
        }

        const picked = pickEditElement({
          clientX: e.clientX,
          clientY: e.clientY,
          renderer,
          camera: activeCam,
          targetMesh: em.targetMesh!,
          polyMesh: em.polyMesh!,
          mode: em.selectionMode,
          xray: em.xray,
        });

        if (em.selectionMode === 'vertex') {
          if (!e.shiftKey) em.selVerts.clear();
          if (picked.vertId !== undefined) {
            if (e.shiftKey && em.selVerts.has(picked.vertId)) {
              em.selVerts.delete(picked.vertId);
            } else {
              em.selVerts.add(picked.vertId);
              em.activeVertId = picked.vertId;
            }
          } else if (!e.shiftKey) {
            em.activeVertId = null;
          }
        } else if (em.selectionMode === 'edge') {
          if (!e.shiftKey) em.selEdges.clear();
          if (picked.edgeKey) {
            if (e.shiftKey && em.selEdges.has(picked.edgeKey)) {
              em.selEdges.delete(picked.edgeKey);
            } else {
              em.selEdges.add(picked.edgeKey);
            }
          }
        } else {
          if (!e.shiftKey) em.selFaces.clear();
          if (picked.faceId !== undefined) {
            if (e.shiftKey && em.selFaces.has(picked.faceId)) {
              em.selFaces.delete(picked.faceId);
            } else {
              em.selFaces.add(picked.faceId);
            }
          }
        }
        syncEditStatsAndPivot(true);
        return;
      }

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

        const isHitVisible = (obj: THREE.Object3D): boolean => {
          let cur: THREE.Object3D | null = obj;
          while (cur) {
            if (!cur.visible) return false;
            cur = cur.parent;
          }
          return true;
        };

        const validHit =
          hits.find((h) => isHitVisible(h.object) && !h.object.userData.editorOnly) ??
          hits.find((h) => {
            if (!isHitVisible(h.object)) return false;
            let p: THREE.Object3D | null = h.object;
            while (p && !p.userData.gameObjectId) p = p.parent;
            return Boolean(p?.userData.gameObjectId && eng.selectedIds.includes(p.userData.gameObjectId));
          });

        if (validHit) {
          let hitObj: THREE.Object3D | null = validHit.object;
          while (hitObj && !hitObj.userData.gameObjectId) {
            hitObj = hitObj.parent;
          }
          if (hitObj && hitObj.userData.gameObjectId) {
            const toggle = e.ctrlKey || e.metaKey;
            const resolvedGoId = resolveUnityClickSelectionId({
              hitGoId: hitObj.userData.gameObjectId,
              gameObjects: eng.gameObjects,
              selectedIds: eng.selectedIds,
              selectedId: eng.selectedId,
              toggle,
            });
            selectGameObject(resolvedGoId, {
              toggle,
            });
          }
        } else if (!e.ctrlKey && !e.metaKey) {
          selectGameObject(null);
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('contextmenu', onContextMenu);
    renderer.domElement.addEventListener('wheel', onWheelEditModal, { capture: true, passive: false });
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
        if (e.code === 'Space') {
          e.preventDefault();
          setSceneExpanded((prev) => !prev);
          return;
        }
        if (k === 'z' && !e.shiftKey) {
          e.preventDefault();
          performUndo();
          return;
        } else if ((k === 'z' && e.shiftKey) || k === 'y') {
          e.preventDefault();
          performRedo();
          return;
        }
        if (eng.editMode.active) {
          if (k === 'r') {
            e.preventDefault();
            startEditModalTool('loop_cut');
          } else if (k === 'b') {
            e.preventDefault();
            startEditModalTool('bevel');
          } else if (k === 'i') {
            e.preventDefault();
            handleEditAction('invert_sel');
          } else if (k === 't') {
            e.preventDefault();
            handleEditAction('triangulate');
          } else if (k === '+' || k === '=') {
            e.preventDefault();
            handleEditAction('grow_sel');
          } else if (k === '-') {
            e.preventDefault();
            handleEditAction('shrink_sel');
          }
        } else if (k === 'a') {
          e.preventDefault();
          if (eng.selectedIds.length === 0) {
            logConsole('Sélectionnez au moins un objet avant Ctrl+A (Appliquer).', 'warn');
            return;
          }
          const rect = renderer.domElement.getBoundingClientRect();
          const px = eng.lastPointerPos
            ? eng.lastPointerPos.x - rect.left
            : rect.width * 0.5;
          const py = eng.lastPointerPos
            ? eng.lastPointerPos.y - rect.top
            : rect.height * 0.5;
          setObjectApplyMenuPos({
            x: THREE.MathUtils.clamp(px, 12, Math.max(12, rect.width - 236)),
            y: THREE.MathUtils.clamp(py, 12, Math.max(12, rect.height - 190)),
          });
          setObjectApplyMenuOpen((prev) => !prev);
        }
        return;
      }

      if (e.code === 'Tab') {
        e.preventDefault();
        toggleEditMode();
        return;
      }

      if (eng.editMode.active) {
        const modal = eng.editMode.modal;
        if (modal) {
          if (k === 'x' || k === 'y' || k === 'z') {
            e.preventDefault();
            if (modal.tool === 'extrude' || modal.tool === 'extrude_individual') {
              // Convert extrude into free axis-locked grab
              modal.tool = 'grab';
              if (eng.editMode.polyMesh) {
                modal.startMesh = cloneMeshForEditSnapshot(eng.editMode.polyMesh);
              }
              modal.startVerts = new Set(eng.editMode.selVerts);
              modal.startEdges = new Set(eng.editMode.selEdges);
              modal.startFaces = new Set(eng.editMode.selFaces);
              for (const vid of modal.moveVerts) {
                const v = eng.editMode.polyMesh?.vertices.get(vid);
                if (v) modal.startVertPositions.set(vid, v.pos.clone());
              }
              modal.startClientX = modal.lastClientX;
              modal.startClientY = modal.lastClientY;
              setEditModalTool('grab');
            }
            const nextAxis: EditAxisLock = e.shiftKey
              ? k === 'x'
                ? 'yz'
                : k === 'y'
                ? 'xz'
                : 'xy'
              : (k as EditAxisLock);
            modal.axis = modal.axis === nextAxis ? 'all' : nextAxis;
            updateEditModalTool(modal.lastClientX, modal.lastClientY, e.shiftKey);
          } else if (k === '+' || k === '=' || e.code === 'ArrowUp') {
            e.preventDefault();
            handleEditAdjustModalCount(1);
          } else if (k === '-' || k === '_' || e.code === 'ArrowDown') {
            e.preventDefault();
            handleEditAdjustModalCount(-1);
          } else if (e.code === 'Enter' || e.code === 'NumpadEnter' || (modal.tool === 'knife' && e.code === 'Space')) {
            e.preventDefault();
            confirmEditModal();
          } else if (e.code === 'Escape') {
            e.preventDefault();
            cancelEditModal();
          }
          return;
        }

        if (e.altKey) {
          if (k === 'e') {
            e.preventDefault();
            setEditPopupMenu((p) => (p === 'extrude' ? null : 'extrude'));
          } else if (k === 'a') {
            e.preventDefault();
            handleEditDeselectAll();
          } else if (k === 'z') {
            e.preventDefault();
            toggleEditXray();
          } else if (k === 'n') {
            e.preventDefault();
            handleEditAction('recalc_normals');
          } else if (k === 'h') {
            e.preventDefault();
            handleEditUnhideAll();
          }
          return;
        }

        if (e.key === '1') setEditSelectionModeHandler('vertex');
        else if (e.key === '2') setEditSelectionModeHandler('edge');
        else if (e.key === '3') setEditSelectionModeHandler('face');
        else if (k === 'a') {
          e.preventDefault();
          handleEditSelectAll();
        } else if (k === 'b') {
          e.preventDefault();
          startEditModalTool('box_select');
        } else if (k === 'g') {
          e.preventDefault();
          startEditModalTool('grab');
        } else if (k === 'r') {
          e.preventDefault();
          startEditModalTool('rotate');
        } else if (k === 's') {
          e.preventDefault();
          startEditModalTool('scale');
        } else if (k === 'e') {
          e.preventDefault();
          startEditModalTool('extrude');
        } else if (k === 'i') {
          e.preventDefault();
          startEditModalTool('inset');
        } else if (k === 'k') {
          e.preventDefault();
          startEditModalTool('knife');
        } else if (k === 'u') {
          e.preventDefault();
          setEditPopupMenu((p) => (p === 'uv' ? null : 'uv'));
        } else if (k === 'f') {
          e.preventDefault();
          handleEditFill();
        } else if (k === 'm') {
          e.preventDefault();
          setEditPopupMenu((p) => (p === 'merge' ? null : 'merge'));
        } else if (k === 'x' || e.code === 'Delete') {
          e.preventDefault();
          setEditPopupMenu((p) => (p === 'delete' ? null : 'delete'));
        } else if (k === 'd' && e.shiftKey) {
          e.preventDefault();
          handleEditDuplicate();
        } else if (k === 'h') {
          e.preventDefault();
          handleEditHide(e.shiftKey);
        } else if (k === 'l') {
          e.preventDefault();
          handleEditAction('select_linked');
        } else if (k === 'n' && e.shiftKey) {
          e.preventDefault();
          handleEditAction('recalc_normals');
        } else if (k === 'p') {
          e.preventDefault();
          handleEditAction('separate');
        } else if (k === 'q') {
          setEditorTool('hand');
        } else if (k === 'w') {
          setEditorTool('translate');
        } else if (e.code === 'NumpadDecimal') {
          focusSelectedObject();
        } else if (e.code === 'Escape') {
          setEditPopupMenu(null);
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

      if (e.altKey) {
        if (k === 'h') {
          e.preventDefault();
          unhideAllObjects();
        }
        return;
      }

      if (objectApplyMenuOpenRef.current) {
        if (k === 's') {
          e.preventDefault();
          applyTransformToSelected('scale');
        } else if (k === 'r') {
          e.preventDefault();
          applyTransformToSelected('rotation');
        } else if (k === 'l') {
          e.preventDefault();
          applyTransformToSelected('location');
        } else if (k === 'a') {
          e.preventDefault();
          applyTransformToSelected('all');
        } else if (e.code === 'Escape') {
          e.preventDefault();
          setObjectApplyMenuOpen(false);
        }
        return;
      }

      if (k === 'q') setEditorTool('hand');
      else if (k === 'w') setEditorTool('translate');
      else if (k === 'e') setEditorTool('rotate');
      else if (k === 'r') setEditorTool('scale');
      else if (k === 's') {
        e.preventDefault();
        startBlenderScale();
      } else if (k === 'h') {
        e.preventDefault();
        if (e.shiftKey) {
          hideUnselectedObjects();
        } else {
          hideSelectedObjects();
        }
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

      // Step any active Car Controller vehicles
      const hasActiveCar = eng.carRuntime.hasActiveCar(eng.gameObjects);
      if (hasActiveCar) {
        eng.carRuntime.stepAll({
          dt,
          keys,
          gameObjects: eng.gameObjects,
        });
      }

      // Step Camera TPS smooth target tracking if assigned
      const activeTps = eng.cameraTpsRuntime.getActiveTpsComponent(camGo);
      const tpsControlling = Boolean(
        activeTps &&
          activeTps.targetGoId &&
          eng.cameraTpsRuntime.stepCamera({
            dt,
            camGo,
            tps: activeTps,
            gameObjects: eng.gameObjects,
            targetSpeedKmh: eng.carRuntime.getSpeedKmh(activeTps.targetGoId),
            isMouseDragging: eng.playState.isLooking,
          })
      );

      if (!tpsControlling) {
        _camEuler.set(eng.playState.pitch, eng.playState.yaw, 0, 'YXZ');
        cam.quaternion.setFromEuler(_camEuler);

        if (!hasActiveCar) {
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
          if (eng.editMode.active && eng.editMode.targetMesh && eng.editMode.visuals) {
            eng.editMode.visuals.syncTransform(eng.editMode.targetMesh);
          }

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
            const prevCamAspect = sel.object3D.aspect;

            editorOnlyGroup.visible = false;
            gizmoHelper.visible = false;
            if (sel.meta.visualGroup) sel.meta.visualGroup.visible = false;
            eng.gameObjects.forEach((g) => disposeColliderVisualizers(g.object3D));

            sel.object3D.aspect = pipW / pipH;
            sel.object3D.updateProjectionMatrix();
            sel.object3D.updateMatrixWorld(true);
            volumeRuntime.syncCameraFrame(activeVolume, sel.object3D, activeSun);

            renderer.setScissorTest(true);
            renderer.setScissor(w - pipW - pad, pad, pipW, pipH);
            renderer.setViewport(w - pipW - pad, pad, pipW, pipH);
            renderer.clearDepth();
            renderer.render(scene, sel.object3D);
            renderer.setScissorTest(false);

            sel.object3D.aspect = prevCamAspect;
            sel.object3D.updateProjectionMatrix();
            volumeRuntime.syncCameraFrame(activeVolume, activeCam, activeSun);

            editorOnlyGroup.visible = true;
            gizmoHelper.visible = true;
            if (sel.meta.visualGroup) sel.meta.visualGroup.visible = true;
            refreshAllColliderVisualizers();
          }
        } else {
          updatePlayMode(dt);
          const camGo = eng.gameObjects.find((g) => g.id === eng.playState.activeCameraId);
          if (camGo && camGo.object3D instanceof THREE.PerspectiveCamera) {
            const targetAspect = w / h;
            if (Math.abs(camGo.object3D.aspect - targetAspect) > 1e-4) {
              camGo.object3D.aspect = targetAspect;
              camGo.object3D.updateProjectionMatrix();
            }
            camGo.object3D.updateMatrixWorld(true);
            renderer.setScissorTest(false);
            renderer.setViewport(0, 0, w, h);
            const activeVolume = getActiveVolumeProfile(eng.gameObjects, camGo.id);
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
      renderer.domElement.removeEventListener('wheel', onWheelEditModal, true);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('nova-undo', onUndoEvent);
      window.removeEventListener('nova-redo', onRedoEvent);
      editVisuals.dispose();
      eng.editMode.visuals = null;
      eng.multiSelectPivot = null;
      eng.multiSelectDrag = null;
      outlineManager.dispose();
      eng.outlineManager = null;
      volumeRuntime.dispose();
      envTexture.dispose();
      renderer.dispose();
    };
  }, [
    applySelectionState,
    applyTransformToSelected,
    cancelEditModal,
    commitPolyMeshToGeometry,
    confirmEditModal,
    createDirectionalLight,
    createGameCamera,
    createNeighborTerrain,
    createPrimitive,
    createTerrain,
    deleteGameObjects,
    exitEditMode,
    findEditableMeshForGo,
    focusSelectedObject,
    handleEditAction,
    handleEditAdjustModalCount,
    handleEditDeselectAll,
    handleEditDuplicate,
    handleEditFill,
    handleEditHide,
    handleEditSelectAll,
    handleEditUnhideAll,
    hideSelectedObjects,
    hideUnselectedObjects,
    logConsole,
    pruneEditSelectionSets,
    pushUndoSnapshot,
    refreshAllColliderVisualizers,
    selectGameObject,
    setEditSelectionModeHandler,
    setEditorTool,
    startEditModalTool,
    stopGame,
    syncCameraEditorVisibility,
    syncEditStatsAndPivot,
    syncMouseButtonsForControls,
    syncObjectTransformGizmo,
    syncReactObjects,
    syncTerrainNeighborVisuals,
    syncUndoFlags,
    toggleEditMode,
    toggleEditXray,
    toggleGizmoSpace,
    unhideAllObjects,
    updateEditModalTool,
    updateOrthoCameraProjection,
  ]);

  // Inspector & Component Handlers
  const selectedObjects = objects.filter((g) => selectedIds.includes(g.id));
  const selectedObject = objects.find((g) => g.id === selectedId) || null;
  const inspectedMaterial = selectedMaterialId
    ? materialAssets.find((m) => m.id === selectedMaterialId) || null
    : null;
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
    if (eng.selectedIds.length >= 1 && !eng.editMode.active) {
      syncObjectTransformGizmo();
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


  const handleCreateMaterialAsset = (folderId?: string | null) => {
    const eng = engineRef.current;
    const material = createDefaultMaterialAsset(`Matériau ${eng.materials.length + 1}`);
    material.folderId = folderId !== undefined ? folderId : (eng.currentFolderId ?? null);
    eng.materials = [...eng.materials, material];
    setMaterialAssets([...eng.materials]);
    setSelectedAssetIds([material.id]);
    setSelectedMaterialId(material.id);
    setBottomTab('assets');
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
    setSelectedAssetIds((prev) => prev.filter((x) => x !== id));
    setSelectedMaterialId((current) => (current === id ? null : current));
    syncReactObjects();
    logConsole('Matériau retiré des Assets. Les objets gardent leur apparence actuelle.', 'info');
  };

  const handleAssignMaterialAssetToObject = (goId: number, materialId: string) => {
    const eng = engineRef.current;
    const material = eng.materials.find((item) => item.id === materialId);
    const go = eng.gameObjects.find((g) => g.id === goId);
    if (!material || !go || (go.type !== 'mesh' && go.type !== 'model')) {
      logConsole('Sélectionne ou dépose le matériau sur un objet 3D (mesh ou modèle).', 'warn');
      return;
    }
    recordUndoBefore(`Assigner matériau "${material.name}"`);
    const applied = applyMaterialAssetToGameObject(go, material, eng.textures);
    syncReactObjects();
    setTransformRevision((revision) => revision + 1);
    logConsole(
      `Matériau "${material.name}" assigné à "${go.name}" (${applied} maillage(s)).`,
      'ok'
    );
  };

  const handleDetachMaterialAssetFromObject = (goId: number) => {
    const eng = engineRef.current;
    const go = eng.gameObjects.find((g) => g.id === goId);
    if (!go || !go.meta.materialId) return;
    recordUndoBefore('Passer en matériau local');
    go.meta.materialId = null;
    go.object3D.traverse((child) => {
      if (!(child instanceof THREE.Mesh) || child.userData.editorOnly) return;
      if (Array.isArray(child.material)) {
        child.material = child.material.map((m) => {
          const cloned = m.clone();
          delete cloned.userData.materialAssetId;
          delete cloned.userData.materialAssetName;
          return cloned;
        });
      } else if (child.material) {
        const cloned = child.material.clone();
        delete cloned.userData.materialAssetId;
        delete cloned.userData.materialAssetName;
        child.material = cloned;
      }
    });
    syncReactObjects();
    setTransformRevision((revision) => revision + 1);
    logConsole(`"${go.name}" utilise maintenant un matériau local.`, 'info');
  };

  const handleAssignMaterialAssetToSelection = (materialIdOverride?: string) => {
    const eng = engineRef.current;
    const targetMatId = materialIdOverride ?? selectedMaterialId;
    const material = eng.materials.find((item) => item.id === targetMatId);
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
    if (!eng.editMode.active) syncObjectTransformGizmo();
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
    if (!eng.editMode.active) syncObjectTransformGizmo();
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
    if (!eng.editMode.active) syncObjectTransformGizmo();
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
      syncObjectTransformGizmo();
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
    if (
      kind === 'car_controller' &&
      go.components.some((component) => component.kind === 'car_controller')
    ) {
      logConsole(`Cet objet possède déjà un Car Controller.`, 'warn');
      return;
    }
    if (
      kind === 'camera_tps' &&
      go.components.some((component) => component.kind === 'camera_tps')
    ) {
      logConsole(`Cet objet possède déjà une Camera TPS.`, 'warn');
      return;
    }

    const label =
      kind === 'box_collider'
        ? 'Box Collider'
        : kind === 'mesh_collider'
          ? 'Mesh Collider'
          : kind === 'car_controller'
            ? 'Car Controller'
            : kind === 'camera_tps'
              ? 'Camera TPS'
              : 'Volume Profile';
    recordUndoBefore(`Ajouter ${label}`);

    let newComp: EngineComponent;
    if (kind === 'volume_profile') {
      newComp = createDefaultVolumeProfileComponent();
    } else if (kind === 'car_controller') {
      const carComp = createDefaultCarControllerComponent();
      const detected = autoDetectCarWheels(go, eng.gameObjects);
      newComp = { ...carComp, ...detected };
    } else if (kind === 'camera_tps') {
      newComp = createDefaultCameraTpsComponent();
    } else if (kind === 'box_collider') {
      newComp = createBoxColliderComponent(go.object3D);
    } else {
      newComp = createMeshColliderComponent(go.object3D);
    }

    go.components = [...go.components, newComp];
    if (kind !== 'volume_profile' && kind !== 'camera_tps' && !eng.showColliders) {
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
    } else {
      syncObjectTransformGizmo();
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
      syncObjectTransformGizmo();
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
      syncObjectTransformGizmo();
    }
    refreshAllColliderVisualizers();
    syncReactObjects();
    if (target) {
      const targetLabel =
        target.kind === 'volume_profile'
          ? 'Volume Profile'
          : target.kind === 'car_controller'
            ? 'Car Controller'
            : target.kind === 'camera_tps'
              ? 'Camera TPS'
              : target.kind === 'box_collider'
                ? 'Box Collider'
                : 'Mesh Collider';
      logConsole(`Composant supprimé de "${go.name}" : ${targetLabel}`);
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
    eng.materials = eng.materials.map((m) =>
      m.folderId === folderId ? { ...m, folderId: fallbackParent } : m
    );

    if (eng.currentFolderId === folderId) {
      eng.currentFolderId = fallbackParent;
      setCurrentFolderId(fallbackParent);
    }

    setAssetFolders(eng.assetFolders);
    setModels([...eng.models]);
    setTextures([...eng.textures]);
    setMaterialAssets([...eng.materials]);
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
    eng.materials = eng.materials.map((m) =>
      idSet.has(m.id) ? { ...m, folderId: targetFolderId } : m
    );

    setAssetFolders(eng.assetFolders);
    setModels([...eng.models]);
    setTextures([...eng.textures]);
    setMaterialAssets([...eng.materials]);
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
      eng.materials = eng.materials.map((m) =>
        m.folderId && deletedFolderIds.has(m.folderId)
          ? { ...m, folderId: eng.currentFolderId }
          : m
      );
    }

    const removedMatIds = eng.materials.filter((m) => delSet.has(m.id)).map((m) => m.id);
    removedMatIds.forEach((matId) => {
      for (const go of eng.gameObjects) {
        if (go.meta.materialId === matId) {
          go.meta.materialId = null;
        }
      }
    });

    eng.models = eng.models.filter((m) => !delSet.has(m.id));
    eng.textures = eng.textures.filter((t) => !delSet.has(t.id));
    eng.materials = eng.materials.filter((m) => !delSet.has(m.id));

    if (selectedMaterialId && delSet.has(selectedMaterialId)) {
      setSelectedMaterialId(null);
    }

    setAssetFolders(eng.assetFolders);
    setModels([...eng.models]);
    setTextures([...eng.textures]);
    setMaterialAssets([...eng.materials]);
    syncReactObjects();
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
      if (eng.editMode.active) exitEditMode();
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
      setSelectedMaterialId(null);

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
            sgo.meta?.near ?? 0.1,
            sgo.meta?.far ?? 1000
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
    mode: 'model' | 'texture' | 'material'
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
        if (mode === 'material') {
          return g.type === 'mesh' || g.type === 'model';
        }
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
      <header className="h-11 bg-[#22252a] border-b border-[#32363f] flex items-center justify-between px-2.5 gap-1.5 shrink-0 overflow-hidden">
        {/* Left: Brand & Project */}
        <div className="flex items-center gap-1 min-w-0 shrink-0">
          <div className="font-bold text-[12.5px] tracking-wide text-blue-400 mr-1 flex items-center gap-1 whitespace-nowrap">
            <Zap className="w-4 h-4 text-blue-400 shrink-0" />
            <span>NOVA ENGINE</span>
          </div>

          <input
            type="text"
            value={projectName}
            onChange={(e) => setProjectName(e.target.value)}
            title="Nom du projet"
            className="w-20 xl:w-24 bg-[#15171b] border border-[#353942] rounded px-1.5 py-1 text-[11px] text-zinc-100 outline-none focus:border-blue-500"
          />

          <button
            type="button"
            onClick={handleSaveProject}
            disabled={projectBusy !== null}
            title="Sauvegarder le projet complet sur votre disque local (.nova3d)"
            className="px-1.5 2xl:px-2 py-1 rounded border bg-[#263244] border-[#3d5270] hover:bg-[#314158] text-sky-200 text-[11px] font-medium flex items-center gap-1 cursor-pointer whitespace-nowrap disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden 2xl:inline">
              {projectBusy === 'save' ? 'Sauv...' : 'Sauvegarder'}
            </span>
          </button>

          <label
            title="Localiser et ouvrir un projet sauvegardé (.nova3d / .json) depuis votre disque"
            className="px-1.5 2xl:px-2 py-1 rounded border bg-[#2c3037] border-[#3d424d] hover:bg-[#363b44] text-zinc-200 text-[11px] font-medium flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <FolderOpen className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span className="hidden 2xl:inline">
              {projectBusy === 'load' ? 'Charg...' : 'Ouvrir'}
            </span>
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
            className={`px-1.5 2xl:px-2 py-1 rounded border text-[11px] flex items-center gap-1 whitespace-nowrap transition-colors ${
              canUndo
                ? 'bg-[#2c3037] border-[#3d424d] text-zinc-200 hover:bg-[#363b44] cursor-pointer'
                : 'bg-[#212429] border-[#2e323a] text-zinc-500 cursor-not-allowed'
            }`}
          >
            <Undo2 className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden 2xl:inline">Undo</span>
          </button>
        </div>

        {/* Center: Transform Tools + View / Mode */}
        <div className="flex items-center gap-1 min-w-0">
          <div className="flex items-center bg-[#17191d] border border-[#32363f] rounded p-0.5 gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => setEditorTool('hand')}
              title="Navigation Main / Pan (Q)"
              className={`px-1.5 py-0.5 rounded text-[11px] flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors ${
                editorTool === 'hand'
                  ? 'bg-blue-600 text-white font-medium'
                  : 'text-zinc-300 hover:bg-[#2a2e36]'
              }`}
            >
              <Hand className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden xl:inline">Main</span>
            </button>
            <button
              type="button"
              onClick={() => setEditorTool('translate')}
              title="Déplacer (W)"
              className={`px-1.5 py-0.5 rounded text-[11px] flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors ${
                editorTool === 'translate'
                  ? 'bg-blue-600 text-white font-medium'
                  : 'text-zinc-300 hover:bg-[#2a2e36]'
              }`}
            >
              <Move className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden xl:inline 2xl:hidden">Dépl.</span>
              <span className="hidden 2xl:inline">Déplacer</span>
            </button>
            <button
              type="button"
              onClick={() => setEditorTool('rotate')}
              title="Rotation (E)"
              className={`px-1.5 py-0.5 rounded text-[11px] flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors ${
                editorTool === 'rotate'
                  ? 'bg-blue-600 text-white font-medium'
                  : 'text-zinc-300 hover:bg-[#2a2e36]'
              }`}
            >
              <RotateCw className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden xl:inline 2xl:hidden">Rot.</span>
              <span className="hidden 2xl:inline">Rotation</span>
            </button>
            <button
              type="button"
              onClick={() => setEditorTool('scale')}
              title="Échelle (R)"
              className={`px-1.5 py-0.5 rounded text-[11px] flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors ${
                editorTool === 'scale'
                  ? 'bg-blue-600 text-white font-medium'
                  : 'text-zinc-300 hover:bg-[#2a2e36]'
              }`}
            >
              <Scale className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden xl:inline 2xl:hidden">Éch.</span>
              <span className="hidden 2xl:inline">Échelle</span>
            </button>
          </div>

          <button
            type="button"
            onClick={toggleGizmoSpace}
            title="Espace World / Local (X)"
            className="px-1.5 py-1 rounded border bg-[#2c3037] border-[#3d424d] text-zinc-200 hover:bg-[#363b44] text-[11px] flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Globe className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
            <span>{gizmoSpace === 'world' ? 'World' : 'Local'}</span>
          </button>

          <button
            type="button"
            onClick={focusSelectedObject}
            title="Centrer sur la sélection (F)"
            className="px-1.5 py-1 rounded border bg-[#2c3037] border-[#3d424d] text-zinc-200 hover:bg-[#363b44] text-[11px] flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Crosshair className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
            <span className="hidden lg:inline">Focus</span>
          </button>

          <button
            type="button"
            onClick={handleToggleShowColliders}
            title="Afficher / Masquer les Physics Colliders"
            className={`px-1.5 py-1 rounded border text-[11px] flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
              showColliders
                ? 'bg-emerald-950/70 border-emerald-500/60 text-emerald-300'
                : 'bg-[#2c3037] border-[#3d424d] text-zinc-400 hover:bg-[#363b44]'
            }`}
          >
            {showColliders ? (
              <Eye className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <EyeOff className="w-3.5 h-3.5 shrink-0" />
            )}
            <span className="hidden lg:inline">Colliders</span>
          </button>

          <button
            type="button"
            disabled={
              isPlaying ||
              (!editModeActive &&
                (!selectedObject ||
                  (selectedObject.type !== 'mesh' && selectedObject.type !== 'model')))
            }
            onClick={toggleEditMode}
            title="Activer / Quitter le Mode Édition 3D (Tab)"
            className={`px-2 py-1 rounded border text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors ${
              editModeActive
                ? 'bg-amber-600 border-amber-400 text-white cursor-pointer'
                : !selectedObject ||
                    (selectedObject.type !== 'mesh' && selectedObject.type !== 'model')
                  ? 'bg-[#212429] border-[#2e323a] text-zinc-500 cursor-not-allowed'
                  : 'bg-[#2c3037] border-[#3d424d] text-amber-300 hover:bg-[#363b44] cursor-pointer'
            }`}
          >
            <PenTool className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden 2xl:inline">
              {editModeActive ? 'Mode Objet (Tab)' : 'Mode Édition (Tab)'}
            </span>
            <span className="2xl:hidden">{editModeActive ? 'Objet' : 'Édition'}</span>
          </button>

          <label
            title="Agrandir la fenêtre 3D en masquant les panneaux (Ctrl+Espace)"
            className={`px-1.5 py-1 rounded border text-[11px] flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 select-none transition-colors ${
              sceneExpanded
                ? 'bg-sky-700/80 border-sky-400 text-white'
                : 'bg-[#2c3037] border-[#3d424d] text-zinc-200 hover:bg-[#363b44]'
            }`}
          >
            <input
              type="checkbox"
              checked={sceneExpanded}
              onChange={(e) => setSceneExpanded(e.target.checked)}
              className="accent-sky-400 cursor-pointer"
            />
            <span className="hidden 2xl:inline">Agrandir Scène</span>
            <span className="2xl:hidden">Scène</span>
          </label>
        </div>

        {/* Right: Import, Play, Export */}
        <div className="flex items-center gap-1.5 shrink-0">
          <label
            title="Importer des modèles .FBX / .OBJ directement dans les Assets"
            className="px-2 py-1 rounded border bg-blue-600 hover:bg-blue-500 border-blue-500 text-white text-[11px] font-medium flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <Package className="w-3.5 h-3.5 shrink-0" />
            <span>FBX / OBJ</span>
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

          <button
            type="button"
            onClick={toggleRunStop}
            className={`px-3 py-1 rounded border font-semibold text-[11.5px] flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors ${
              isPlaying
                ? 'bg-[#451a1a] border-red-500 text-red-200 hover:bg-[#5c2222]'
                : 'bg-[#1a3324] border-emerald-500 text-emerald-200 hover:bg-[#234731]'
            }`}
          >
            {isPlaying ? (
              <Square className="w-3.5 h-3.5 fill-current" />
            ) : (
              <Play className="w-3.5 h-3.5 fill-current" />
            )}
            <span>{isPlaying ? 'STOP' : 'RUN'}</span>
          </button>

          <button
            type="button"
            onClick={() => setIsExportOpen(true)}
            className="px-2.5 py-1 rounded border bg-[#2a3140] border-[#465166] hover:bg-[#343d50] text-zinc-100 font-semibold text-[11px] flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors"
          >
            <Download className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span>Exporter</span>
          </button>
        </div>
      </header>

      {/* MAIN WORKSPACE */}
      <div className="flex-1 flex min-h-0">
        {/* LEFT: HIERARCHY */}
        {!sceneExpanded && (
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
                  draggable
                  onDragStart={(e) => {
                    e.stopPropagation();
                    const payload: HierarchyDragPayload = {
                      goId: go.id,
                      name: go.name,
                      type: go.type,
                    };
                    e.dataTransfer.setData(HIERARCHY_DRAG_MIME, JSON.stringify(payload));
                    e.dataTransfer.effectAllowed = 'copyLink';
                  }}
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
                  onDragOver={(e) => {
                    if (
                      e.dataTransfer.types.includes(ASSET_DRAG_MIME) &&
                      (draggingAssetKind === 'material' || draggingAssetKind === 'texture') &&
                      ['mesh', 'model', 'terrain'].includes(go.type)
                    ) {
                      if (draggingAssetKind === 'material' && go.type === 'terrain') return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'copy';
                    }
                  }}
                  onDrop={(e) => {
                    const rawInternal = e.dataTransfer.getData(ASSET_DRAG_MIME);
                    if (!rawInternal) return;
                    try {
                      const payload = JSON.parse(rawInternal) as DraggedAssetPayload;
                      if (payload.kind === 'material' && (go.type === 'mesh' || go.type === 'model')) {
                        e.preventDefault();
                        e.stopPropagation();
                        handleAssignMaterialAssetToObject(go.id, payload.id);
                        selectGameObject(go.id);
                      } else if (
                        payload.kind === 'texture' &&
                        ['mesh', 'model', 'terrain'].includes(go.type)
                      ) {
                        const tex = engineRef.current.textures.find((t) => t.id === payload.id);
                        if (tex) {
                          e.preventDefault();
                          e.stopPropagation();
                          assignTextureToGameObject(go, tex);
                          selectGameObject(go.id);
                        }
                      }
                    } catch {
                      // Ignore malformed payload
                    }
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
                        handleToggleActive(go.id, !go.active);
                      }}
                      aria-label={go.active ? `Masquer ${go.name}` : `Afficher ${go.name}`}
                      title={go.active ? 'Masquer (H)' : 'Afficher (Alt+H)'}
                      className={`p-0.5 rounded cursor-pointer ${
                        go.active
                          ? 'text-zinc-400 hover:text-zinc-100 hover:bg-black/20'
                          : 'text-amber-400 hover:text-amber-200 hover:bg-black/20'
                      }`}
                    >
                      {go.active ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteGameObject(go.id);
                      }}
                      aria-label={`Supprimer ${go.name}`}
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
        )}

        {/* CENTER: VIEWPORT & BOTTOM DOCK */}
        <main className="flex-1 flex flex-col min-w-0 min-h-0">
          <div
            ref={viewportWrapperRef}
            onDragOver={(e) => {
              e.preventDefault();
              const eng = engineRef.current;
              const dragged = eng.draggingAsset;
              if (
                dragged &&
                (dragged.kind === 'model' ||
                  dragged.kind === 'texture' ||
                  dragged.kind === 'material')
              ) {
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
                } else if (dragged.kind === 'material') {
                  const mat = eng.materials.find((m) => m.id === dragged.id);
                  setViewportDropHint(
                    hitGameObject
                      ? `Assigner "${mat?.name || 'Matériau'}" à "${hitGameObject.name}"`
                      : 'Survolez un objet 3D pour assigner le matériau'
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
              setDraggingAssetKind(null);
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
                  } else if (payload.kind === 'material') {
                    const { hitGameObject } = raycastViewportTarget(
                      e.clientX,
                      e.clientY,
                      'material'
                    );
                    if (hitGameObject) {
                      handleAssignMaterialAssetToObject(hitGameObject.id, payload.id);
                      selectGameObject(hitGameObject.id);
                    } else {
                      logConsole(
                        'Déposez le matériau directement sur un objet 3D dans la scène.',
                        'warn'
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

            {/* Blender-style Edit Mode Toolbar & HUD */}
            {!isPlaying && editModeActive && (
              <EditModeToolbar
                objectName={selectedObject?.name || 'Maillage'}
                selectionMode={editSelectionMode}
                xray={editXray}
                stats={editStats}
                activeModalTool={editModalTool}
                modalHud={editModalHud}
                popupMenu={editPopupMenu}
                onChangeSelectionMode={setEditSelectionModeHandler}
                onToggleXray={toggleEditXray}
                onExitEditMode={exitEditMode}
                onSelectAll={handleEditSelectAll}
                onDeselectAll={handleEditDeselectAll}
                onStartBoxSelect={() => startEditModalTool('box_select')}
                onStartGrab={() => startEditModalTool('grab')}
                onStartRotate={() => startEditModalTool('rotate')}
                onStartScale={() => startEditModalTool('scale')}
                onStartExtrude={(indiv) =>
                  startEditModalTool(indiv ? 'extrude_individual' : 'extrude', {
                    individual: indiv,
                  })
                }
                onStartInset={() => startEditModalTool('inset')}
                onStartLoopCut={() => startEditModalTool('loop_cut')}
                onStartKnife={() => startEditModalTool('knife')}
                onStartBevel={() => startEditModalTool('bevel')}
                onSubdivide={handleEditSubdivide}
                onFill={handleEditFill}
                onBridge={handleEditBridge}
                onDuplicate={handleEditDuplicate}
                onOpenPopup={setEditPopupMenu}
                onDeleteAction={handleEditDelete}
                onMergeAction={handleEditMerge}
                onUvUnwrapAction={handleEditUvUnwrap}
                onMarkSeam={handleEditMarkSeam}
                onConfirmKnife={confirmEditModal}
                onCancelModal={cancelEditModal}
                onAdjustModalCount={handleEditAdjustModalCount}
              />
            )}

            {/* Blender-style Edit Mode Operator Panel (Adjust Last Operation) */}
            {!isPlaying && editModeActive && !editModalHud && (
              <EditOperatorPanel
                operator={editLastOperator}
                onChangeParams={handleEditOperatorParamsChange}
                onDismiss={dismissEditOperatorPanel}
              />
            )}

            {/* Blender-style Object Mode Apply Menu (Ctrl+A) */}
            {!isPlaying && !editModeActive && objectApplyMenuOpen && (
              <div
                style={{
                  left: objectApplyMenuPos ? `${objectApplyMenuPos.x}px` : '50%',
                  top: objectApplyMenuPos ? `${objectApplyMenuPos.y}px` : '50%',
                }}
                onPointerDown={(e) => e.stopPropagation()}
                className="absolute z-30 w-56 bg-[#1b1e25] border border-[#3a3f4b] rounded shadow-xl py-1 text-[11px] text-zinc-200 select-none"
              >
                <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400 border-b border-[#2e333e] flex items-center justify-between">
                  <span>Appliquer (Ctrl+A)</span>
                  <span className="text-[9px] text-zinc-500">Échap</span>
                </div>
                <button
                  type="button"
                  onClick={() => applyTransformToSelected('scale')}
                  className="w-full px-2.5 py-1.5 text-left hover:bg-[#2a3140] flex items-center justify-between cursor-pointer"
                >
                  <span>Échelle (Scale)</span>
                  <span className="text-[10px] text-zinc-400 font-mono-num">S</span>
                </button>
                <button
                  type="button"
                  onClick={() => applyTransformToSelected('rotation')}
                  className="w-full px-2.5 py-1.5 text-left hover:bg-[#2a3140] flex items-center justify-between cursor-pointer"
                >
                  <span>Rotation</span>
                  <span className="text-[10px] text-zinc-400 font-mono-num">R</span>
                </button>
                <button
                  type="button"
                  onClick={() => applyTransformToSelected('location')}
                  className="w-full px-2.5 py-1.5 text-left hover:bg-[#2a3140] flex items-center justify-between cursor-pointer"
                >
                  <span>Position (Location)</span>
                  <span className="text-[10px] text-zinc-400 font-mono-num">L</span>
                </button>
                <div className="my-0.5 border-t border-[#2e333e]" />
                <button
                  type="button"
                  onClick={() => applyTransformToSelected('all')}
                  className="w-full px-2.5 py-1.5 text-left hover:bg-[#2a3140] flex items-center justify-between font-medium text-sky-300 cursor-pointer"
                >
                  <span>Toutes les transformations</span>
                  <span className="text-[10px] text-zinc-400 font-mono-num">A</span>
                </button>
              </div>
            )}

            {/* Top-right 3D Navigation Gizmo (X / Y / Z) & shortcuts hint */}
            {!isPlaying && (
              <>
                <div className="hidden xl:block absolute top-2.5 right-[162px] bg-[#181a1f]/85 border border-[#32363f] px-2.5 py-1 rounded text-[10.5px] text-zinc-400 pointer-events-none z-10">
                  {editModeActive ? (
                    <>
                      <b className="text-amber-300">Tab</b> Objet · <b className="text-zinc-200">1/2/3</b> Mode ·{' '}
                      <b className="text-zinc-200">G/R/S</b> Transf. · <b className="text-zinc-200">E</b> Extrude ·{' '}
                      <b className="text-zinc-200">Ctrl+R / K</b> Cut · <b className="text-sky-300">U</b> UV
                    </>
                  ) : (
                    <>
                      <b className="text-zinc-200">Q</b> Main · <b className="text-zinc-200">W/E/R</b> Gizmo ·{' '}
                      <b className="text-zinc-200">Tab</b> Éditer · <b className="text-zinc-200">S</b> Échelle ·{' '}
                      <b className="text-zinc-200">Ctrl+Z</b> Undo · <b className="text-zinc-200">F</b> Focus
                    </>
                  )}
                </div>
                <SceneViewGizmo
                  gizmoRef={sceneGizmoRef}
                  activeAxisView={activeAxisView}
                  isPreciseOrtho={isPreciseOrtho}
                  onTogglePreciseOrtho={togglePreciseOrtho}
                  onSelectAxis={snapCameraToAxisView}
                  onToggleAxisPair={handleToggleAxisPair}
                  onReset3D={resetCameraTo3D}
                  onOrbitDrag={handleGizmoOrbitDrag}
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
          {!sceneExpanded && (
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
                  materials={materialAssets}
                  currentFolderId={currentFolderId}
                  selectedAssetIds={selectedAssetIds}
                  inspectedMaterialId={selectedMaterialId}
                  onSelectAssets={setSelectedAssetIds}
                  onDeleteSelectedAssets={handleDeleteSelectedAssets}
                  onNavigateFolder={handleNavigateFolder}
                  onCreateFolder={handleCreateFolder}
                  onRenameFolder={handleRenameFolder}
                  onDeleteFolder={handleDeleteFolder}
                  onMoveAssetToFolder={handleMoveAssetToFolder}
                  onDragAssetStart={(payload) => {
                    engineRef.current.draggingAsset = payload;
                    setDraggingAssetKind(payload.kind);
                  }}
                  onDragAssetEnd={() => {
                    engineRef.current.draggingAsset = null;
                    setDraggingAssetKind(null);
                    setViewportDropHint(null);
                    if (engineRef.current.dropPreviewMesh) {
                      engineRef.current.dropPreviewMesh.visible = false;
                    }
                  }}
                  onImportModels={(files, folderId) => handleModelFiles(files, folderId)}
                  onImportTextures={(files, folderId) => handleTextureFiles(files, folderId)}
                  onCreateMaterial={(folderId) => handleCreateMaterialAsset(folderId)}
                  onSelectMaterial={(id) => setSelectedMaterialId(id)}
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
                  onDeleteMaterialAsset={handleDeleteMaterialAsset}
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
          )}
        </main>

        {/* RIGHT: INSPECTOR */}
        {!sceneExpanded && (
        <aside className="w-80 bg-[#1c1e22] border-l border-[#2f333b] flex flex-col shrink-0 min-h-0">
          <div className="h-7 bg-[#22252a] border-b border-[#2f333b] px-2.5 flex items-center justify-between text-[11px] font-semibold text-zinc-300 shrink-0">
            <span>Inspecteur</span>
            {inspectedMaterial ? (
              <span className="text-[10px] font-normal text-sky-300">Matériau</span>
            ) : selectedObjects.length > 1 ? (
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
            <InspectorPanel
              selectedObject={selectedObject}
              selectedObjects={selectedObjects}
              allObjects={objects}
              textures={textures}
              materials={materialAssets}
              inspectedMaterial={inspectedMaterial}
              assignableSelectionCount={assignableSelectionCount}
              draggingAssetKind={draggingAssetKind}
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
              onSelectMaterialAsset={(id) => setSelectedMaterialId(id)}
              onUpdateMaterialAsset={handleUpdateMaterialAsset}
              onDeleteMaterialAsset={handleDeleteMaterialAsset}
              onAssignMaterialAssetToSelection={(matId) =>
                handleAssignMaterialAssetToSelection(matId)
              }
              onAssignMaterialAssetToObject={handleAssignMaterialAssetToObject}
              onDetachMaterialAssetFromObject={handleDetachMaterialAssetFromObject}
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
              editModeActive={editModeActive}
              editTargetGoId={editTargetGoId}
              editSelectionMode={editSelectionMode}
              editStats={editStats}
              editSelectionCenter={editSelectionCenter}
              onToggleEditMode={toggleEditMode}
              onEditSelectionModeChange={setEditSelectionModeHandler}
              onEditSelectionCenterChange={handleEditSelectionCenterChange}
              onEditAction={handleEditAction}
              onEditUvUnwrap={handleEditUvUnwrap}
              onEditMarkSeam={handleEditMarkSeam}
            />
          </div>
        </aside>
        )}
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
