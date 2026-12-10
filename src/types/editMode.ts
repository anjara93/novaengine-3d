import * as THREE from 'three';

export type EditSelectionMode = 'vertex' | 'edge' | 'face';

export type EditModalToolKind =
  | 'none'
  | 'grab'
  | 'rotate'
  | 'scale'
  | 'extrude'
  | 'extrude_individual'
  | 'inset'
  | 'loop_cut'
  | 'knife'
  | 'bevel'
  | 'box_select';

export type EditAxisLock = 'all' | 'x' | 'y' | 'z' | 'yz' | 'xz' | 'xy';

export type EditMergeMode = 'center' | 'first' | 'last' | 'distance';

export type EditDeleteMode =
  | 'vertices'
  | 'edges'
  | 'faces'
  | 'only_faces'
  | 'dissolve_edges'
  | 'dissolve_vertices';

export type EditPopupMenuKind = 'delete' | 'merge' | 'extrude' | 'uv' | 'normals' | 'mirror' | null;

export type UvUnwrapMethod =
  | 'unwrap'
  | 'smart_project'
  | 'cube_projection'
  | 'cylinder_projection'
  | 'sphere_projection'
  | 'project_from_view'
  | 'project_from_view_bounds'
  | 'reset';

export type EditOperatorKind =
  | 'grab'
  | 'rotate'
  | 'scale'
  | 'extrude'
  | 'extrude_individual'
  | 'inset'
  | 'bevel'
  | 'loop_cut'
  | 'subdivide'
  | 'smooth_verts'
  | 'poke'
  | 'merge_distance'
  | 'uv_unwrap'
  | 'uv_smart_project'
  | 'uv_cube_project'
  | 'uv_cylinder_project'
  | 'uv_sphere_project'
  | 'uv_project_view'
  | 'uv_reset';

export interface EditOperatorParams {
  // grab / scale
  dx?: number;
  dy?: number;
  dz?: number;
  sx?: number;
  sy?: number;
  sz?: number;
  // rotate
  angleDeg?: number;
  rotateAxis?: 'x' | 'y' | 'z' | 'view';
  // extrude
  distance?: number;
  // inset
  thickness?: number;
  depth?: number;
  // bevel
  width?: number;
  segments?: number;
  // loop_cut / subdivide
  cuts?: number;
  slide?: number;
  smooth?: number;
  // smooth_verts
  factor?: number;
  repeat?: number;
  // poke
  pokeOffset?: number;
  // merge_distance
  threshold?: number;
  // UV operators
  uvMethod?: 'angle_based' | 'conformal';
  angleLimit?: number;
  islandMargin?: number;
  areaWeight?: number;
  scaleToBounds?: boolean;
  cubeSize?: number;
  uvAxis?: 'x' | 'y' | 'z';
  selectedOnly?: boolean;
}

export interface UvPreviewPolygon {
  id: number;
  selected: boolean;
  pts: Array<{ u: number; v: number }>;
}

export interface EditOperatorPanelData {
  id: string;
  kind: EditOperatorKind;
  label: string;
  params: EditOperatorParams;
  uvStats?: {
    islandCount: number;
    faceCount: number;
  };
  uvPreview?: UvPreviewPolygon[];
}

export interface PolyVertex {
  id: number;
  pos: THREE.Vector3;
}

export interface PolyFace {
  id: number;
  vertIds: number[];
  uvs: THREE.Vector2[];
  materialIndex: number;
}

export interface PolyEdgeRef {
  key: string;
  a: number;
  b: number;
  faces: Array<{
    faceId: number;
    indexInFace: number;
    dir: 1 | -1;
  }>;
}

export interface PolyMeshData {
  vertices: Map<number, PolyVertex>;
  faces: Map<number, PolyFace>;
  looseEdges: Array<[number, number]>;
  seamEdges: Set<string>;
  hiddenFaces?: Set<number>;
  hiddenVerts?: Set<number>;
  nextVertId: number;
  nextFaceId: number;
}

export interface EditMeshStats {
  vertices: number;
  edges: number;
  faces: number;
  selectedVertices: number;
  selectedEdges: number;
  selectedFaces: number;
  seams?: number;
}

export interface EditModalHudState {
  tool: EditModalToolKind;
  axis: EditAxisLock;
  valueLabel: string;
  subLabel: string;
  hint: string;
  guideLine?: {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  };
  boxRect?: {
    x: number;
    y: number;
    w: number;
    h: number;
  };
  knifePointCount?: number;
  loopCutCount?: number;
  bevelSegments?: number;
}

export interface KnifeCutPoint {
  worldPos: THREE.Vector3;
  localPos: THREE.Vector3;
  snapKind: 'vertex' | 'edge' | 'face';
  vertId?: number;
  edgeKey?: string;
  edgeT?: number;
  faceId?: number;
}
