import * as THREE from 'three';

export type EditorTool = 'hand' | 'translate' | 'rotate' | 'scale';
export type GizmoSpace = 'world' | 'local';
export type SculptTool =
  | 'none'
  | 'raise'
  | 'lower'
  | 'smooth'
  | 'set_height'
  | 'flatten'
  | 'paint'
  | 'neighbor';
export type TerrainNeighborDirection = 'north' | 'south' | 'east' | 'west';
export type TerrainNeighborFillMode = 'continue_relief' | 'match_edge' | 'flat_zero';
export type TerrainBrushShape =
  | 'smooth_circle'
  | 'hard_circle'
  | 'square'
  | 'diamond'
  | 'cone'
  | 'noise';
export type GameObjectType = 'empty' | 'mesh' | 'terrain' | 'camera' | 'light' | 'model';
export type PrimitiveKind = 'cube' | 'sphere' | 'cylinder' | 'capsule' | 'plane' | 'cone';
export type CameraControlMode = 'fps_terrain' | 'free';

export interface Vec3Value {
  x: number;
  y: number;
  z: number;
}

export interface BoxColliderComponent {
  id: string;
  kind: 'box_collider';
  category: 'physics';
  enabled: boolean;
  isTrigger: boolean;
  center: Vec3Value;
  size: Vec3Value;
}

export interface MeshColliderComponent {
  id: string;
  kind: 'mesh_collider';
  category: 'physics';
  enabled: boolean;
  isTrigger: boolean;
  convex: boolean;
  triangleCount: number;
  hasMesh: boolean;
}

export type ColliderComponent = BoxColliderComponent | MeshColliderComponent;

/* ------------------------------------------------------------------ */
/* Volume Profile (équivalent des Volume Overrides HDRP essentiels)    */
/* ------------------------------------------------------------------ */

export type ToneMappingMode = 'none' | 'neutral' | 'aces' | 'agx';

export interface VolumeSkySettings {
  enabled: boolean;
  zenithColor: string;
  horizonColor: string;
  groundColor: string;
  /** Exposant du dégradé (petit = horizon large, grand = zénith dominant) */
  horizonFalloff: number;
  skyIntensity: number;
  /** Intensité de l'éclairage ambiant issu du ciel (IBL) */
  ambientIntensity: number;
  /** Diamètre apparent du disque solaire en degrés (0 = masqué) */
  sunDiscSize: number;
  sunDiscIntensity: number;
  sunGlow: number;
}

export interface VolumeExposureSettings {
  enabled: boolean;
  /** Compensation d'exposition en EV */
  compensation: number;
}

export interface VolumeTonemappingSettings {
  enabled: boolean;
  mode: ToneMappingMode;
}

export interface VolumeWhiteBalanceSettings {
  enabled: boolean;
  /** -100 (froid / bleu) à +100 (chaud / orangé) */
  temperature: number;
  /** -100 (vert) à +100 (magenta) */
  tint: number;
}

export interface VolumeColorAdjustmentsSettings {
  enabled: boolean;
  postExposure: number;
  contrast: number;
  saturation: number;
  hueShift: number;
  colorFilter: string;
}

export interface VolumeBloomSettings {
  enabled: boolean;
  threshold: number;
  intensity: number;
  scatter: number;
}

export interface VolumeAmbientOcclusionSettings {
  enabled: boolean;
  intensity: number;
  radius: number;
}

export interface VolumeDepthOfFieldSettings {
  enabled: boolean;
  focusDistance: number;
  aperture: number;
  maxBlur: number;
}

export interface VolumeVignetteSettings {
  enabled: boolean;
  color: string;
  intensity: number;
  smoothness: number;
  rounded: boolean;
}

export interface VolumeFilmGrainSettings {
  enabled: boolean;
  intensity: number;
}

export interface VolumeChromaticAberrationSettings {
  enabled: boolean;
  intensity: number;
}

export interface VolumeFogSettings {
  enabled: boolean;
  color: string;
  /** Utiliser la couleur d'horizon du ciel comme couleur de brouillard */
  useSkyHorizonColor: boolean;
  density: number;
}

export interface VolumeQualitySettings {
  /** Nombre d'échantillons MSAA (0 = désactivé) */
  msaa: 0 | 2 | 4 | 8;
}

export interface VolumeProfileSettings {
  sky: VolumeSkySettings;
  exposure: VolumeExposureSettings;
  tonemapping: VolumeTonemappingSettings;
  whiteBalance: VolumeWhiteBalanceSettings;
  colorAdjustments: VolumeColorAdjustmentsSettings;
  bloom: VolumeBloomSettings;
  ambientOcclusion: VolumeAmbientOcclusionSettings;
  depthOfField: VolumeDepthOfFieldSettings;
  vignette: VolumeVignetteSettings;
  filmGrain: VolumeFilmGrainSettings;
  chromaticAberration: VolumeChromaticAberrationSettings;
  fog: VolumeFogSettings;
  quality: VolumeQualitySettings;
}

export interface VolumeProfileComponent {
  id: string;
  kind: 'volume_profile';
  category: 'rendering';
  enabled: boolean;
  /** Volume global : s'applique à toute la scène dès qu'il est activé */
  isGlobal: boolean;
  /** En cas de plusieurs volumes actifs, la priorité la plus haute l'emporte */
  priority: number;
  profile: VolumeProfileSettings;
}

export type CarForwardAxis = '+z' | '-z' | '+x' | '-x';
export type CarDriveType = 'awd' | 'fwd' | 'rwd';

export interface WheelColliderSettings {
  radius: number;
  suspensionDistance: number;
  springStrength: number;
  damperStrength: number;
  targetPosition: number;
  forwardFriction: number;
  sidewaysFriction: number;
  wheelMass: number;
}

export interface CarControllerComponent {
  id: string;
  kind: 'car_controller';
  category: 'physics';
  enabled: boolean;
  frontLeftWheelId: number | null;
  frontRightWheelId: number | null;
  rearLeftWheelId: number | null;
  rearRightWheelId: number | null;
  motorTorque: number;
  brakeTorque: number;
  maxSpeedKmh: number;
  maxSteerAngle: number;
  driveType: CarDriveType;
  forwardAxis: CarForwardAxis;
  mass: number;
  downforce: number;
  wheelSettings: WheelColliderSettings;
}

export interface CameraTpsComponent {
  id: string;
  kind: 'camera_tps';
  category: 'camera';
  enabled: boolean;
  targetGoId: number | null;
  distance: number;
  height: number;
  sideOffset: number;
  lookAtHeight: number;
  pitchAngle: number;
  positionDamping: number;
  rotationDamping: number;
  followTargetRotation: boolean;
  allowMouseOrbit: boolean;
  autoRecenter: boolean;
  collisionAvoidance: boolean;
  dynamicFovBoost: number;
}

export type EngineComponent =
  | ColliderComponent
  | VolumeProfileComponent
  | CarControllerComponent
  | CameraTpsComponent;

/* ------------------------------------------------------------------ */
/* Lumière directionnelle (Soleil)                                     */
/* ------------------------------------------------------------------ */

export interface SunSettings {
  color: string;
  intensity: number;
  castShadow: boolean;
  /** 0 = ombres invisibles, 1 = ombres complètes */
  shadowStrength: number;
  shadowResolution: number;
  /** Demi-largeur (m) de la zone couverte par les ombres */
  shadowDistance: number;
  shadowBias: number;
  shadowNormalBias: number;
  shadowSoftness: number;
  /** La zone d'ombre suit la caméra (indispensable sur les grandes scènes) */
  followCamera: boolean;
}

export interface TerrainLayerConfig {
  textureId: string;
  textureName: string;
  tileX: number;
  tileY: number;
}

export interface TerrainSplatRuntime {
  splatSize: number;
  splatData: Uint8Array;
  splatTexture: THREE.DataTexture;
  layers: TerrainLayerConfig[];
  uniforms: {
    uSplatMap: { value: THREE.DataTexture };
    uTex0: { value: THREE.Texture };
    uTex1: { value: THREE.Texture };
    uTex2: { value: THREE.Texture };
    uTex3: { value: THREE.Texture };
    uTile0: { value: THREE.Vector2 };
    uTile1: { value: THREE.Vector2 };
    uTile2: { value: THREE.Vector2 };
    uTile3: { value: THREE.Vector2 };
  };
}

export interface GameObjectMeta {
  primitiveKind?: PrimitiveKind;
  textureId?: string | null;
  textureName?: string | null;
  tileX?: number;
  tileY?: number;
  sourceFile?: string;
  width?: number;
  depth?: number;
  segments?: number;
  hillHeight?: number;
  noiseScale?: number;
  terrainSplat?: TerrainSplatRuntime;
  isMain?: boolean;
  cameraHelper?: THREE.CameraHelper;
  visualGroup?: THREE.Group;
  controlMode?: CameraControlMode;
  moveSpeed?: number;
  sunSettings?: SunSettings;
  materialId?: string | null;
}

export interface GameObjectData {
  id: number;
  name: string;
  type: GameObjectType;
  object3D: THREE.Object3D;
  active: boolean;
  parentId?: number | null;
  meta: GameObjectMeta;
  components: EngineComponent[];
}

export interface AssetFolder {
  id: string;
  name: string;
  parentId: string | null;
}

export interface TextureAsset {
  id: string;
  name: string;
  url: string;
  texture: THREE.Texture;
  folderId: string | null;
}

export interface ModelAsset {
  id: string;
  name: string;
  ext: string;
  template: THREE.Group;
  folderId: string | null;
  partCount?: number;
}

/** Material réutilisable stocké dans la bibliothèque du projet. */
export interface MaterialAsset {
  id: string;
  name: string;
  color: string;
  roughness: number;
  metalness: number;
  textureId: string | null;
  textureName: string | null;
  tileX: number;
  tileY: number;
  doubleSided: boolean;
  alphaClip: boolean;
  alphaCutoff: number;
  folderId: string | null;
}

export type DraggedAssetPayload =
  | { kind: 'model'; id: string; selectedIds?: string[] }
  | { kind: 'texture'; id: string; selectedIds?: string[] }
  | { kind: 'material'; id: string; selectedIds?: string[] }
  | { kind: 'folder'; id: string; selectedIds?: string[] };

export interface ConsoleLogEntry {
  id: number;
  time: string;
  msg: string;
  type: 'info' | 'warn' | 'err' | 'ok';
}

export interface TransformSnapshot {
  id: number;
  pos: THREE.Vector3;
  rot: THREE.Euler;
  scl: THREE.Vector3;
}
