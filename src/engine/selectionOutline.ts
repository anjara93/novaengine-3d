import * as THREE from 'three';
import type { GameObjectData } from '../types/engine';

const OUTLINE_LAYER_PRIMARY = 2;
const OUTLINE_LAYER_SECONDARY = 3;

const OUTLINE_VERTEX_SHADER = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const OUTLINE_FRAGMENT_SHADER = `
  uniform sampler2D tMask;
  uniform vec2 uTexelSize;
  uniform float uRadius;
  uniform vec3 uPrimaryColor;
  uniform vec3 uSecondaryColor;
  varying vec2 vUv;

  void main() {
    vec4 center = texture2D(tMask, vUv);
    if (center.r > 0.45 || center.g > 0.45) {
      discard;
    }

    float maxP = 0.0;
    float maxS = 0.0;

    // 12-tap outer ring + 8-tap inner ring for smooth rounded silhouette
    const float TAU = 6.28318530718;
    for (int i = 0; i < 12; i++) {
      float a = (float(i) / 12.0) * TAU;
      vec2 dir = vec2(cos(a), sin(a));
      vec4 sOuter = texture2D(tMask, vUv + dir * uTexelSize * uRadius);
      maxP = max(maxP, sOuter.r);
      maxS = max(maxS, sOuter.g);

      if (i < 8) {
        float aIn = (float(i) / 8.0) * TAU;
        vec2 dirIn = vec2(cos(aIn), sin(aIn));
        vec4 sInner = texture2D(tMask, vUv + dirIn * uTexelSize * (uRadius * 0.52));
        maxP = max(maxP, sInner.r * 1.15);
        maxS = max(maxS, sInner.g * 1.15);
      }
    }

    float edgeP = clamp(maxP, 0.0, 1.0);
    float edgeS = clamp(maxS, 0.0, 1.0);

    if (edgeP > 0.04) {
      gl_FragColor = vec4(uPrimaryColor, clamp(edgeP * 0.96, 0.0, 0.96));
    } else if (edgeS > 0.04) {
      gl_FragColor = vec4(uSecondaryColor, clamp(edgeS * 0.9, 0.0, 0.9));
    } else {
      discard;
    }
  }
`;

const _tmpClearColor = new THREE.Color();
const _tmpWorldPos = new THREE.Vector3();
const _tmpWorldQuat = new THREE.Quaternion();

function createEmptyBracketGeometry(): THREE.BufferGeometry {
  const s = 0.48;
  const b = 0.16;
  const pts: number[] = [];
  const corners = [
    [-1, -1, -1],
    [1, -1, -1],
    [-1, 1, -1],
    [1, 1, -1],
    [-1, -1, 1],
    [1, -1, 1],
    [-1, 1, 1],
    [1, 1, 1],
  ];
  for (const [cx, cy, cz] of corners) {
    const x = cx * s;
    const y = cy * s;
    const z = cz * s;
    pts.push(x, y, z, x - cx * b, y, z);
    pts.push(x, y, z, x, y - cy * b, z);
    pts.push(x, y, z, x, y, z - cz * b);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  return geo;
}

export class SelectionOutlineManager {
  private renderTarget: THREE.WebGLRenderTarget;
  private maskPrimaryMat: THREE.MeshBasicMaterial;
  private maskSecondaryMat: THREE.MeshBasicMaterial;
  private quadScene: THREE.Scene;
  private quadCam: THREE.OrthographicCamera;
  private quadGeo: THREE.PlaneGeometry;
  private quadMat: THREE.ShaderMaterial;
  private emptyMarkersGroup: THREE.Group;
  private emptyBracketGeo: THREE.BufferGeometry;
  private emptyPrimaryMat: THREE.LineBasicMaterial;
  private emptySecondaryMat: THREE.LineBasicMaterial;
  private hasPrimary = false;
  private hasSecondary = false;

  constructor(editorOnlyGroup: THREE.Group) {
    this.renderTarget = new THREE.WebGLRenderTarget(1, 1, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      depthBuffer: true,
      stencilBuffer: false,
    });

    this.maskPrimaryMat = new THREE.MeshBasicMaterial({
      color: 0xff0000,
      side: THREE.DoubleSide,
      toneMapped: false,
    });

    this.maskSecondaryMat = new THREE.MeshBasicMaterial({
      color: 0x00ff00,
      side: THREE.DoubleSide,
      toneMapped: false,
    });

    this.quadGeo = new THREE.PlaneGeometry(2, 2);
    this.quadMat = new THREE.ShaderMaterial({
      uniforms: {
        tMask: { value: this.renderTarget.texture },
        uTexelSize: { value: new THREE.Vector2(1, 1) },
        uRadius: { value: 2.5 },
        uPrimaryColor: { value: new THREE.Color(0xff8c1a) }, // Crisp Unity/Blender orange
        uSecondaryColor: { value: new THREE.Color(0x38bdf8) }, // Crisp sky cyan for multi-select
      },
      vertexShader: OUTLINE_VERTEX_SHADER,
      fragmentShader: OUTLINE_FRAGMENT_SHADER,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });

    const quadMesh = new THREE.Mesh(this.quadGeo, this.quadMat);
    quadMesh.frustumCulled = false;
    this.quadScene = new THREE.Scene();
    this.quadScene.add(quadMesh);
    this.quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    this.emptyMarkersGroup = new THREE.Group();
    this.emptyMarkersGroup.userData.editorOnly = true;
    editorOnlyGroup.add(this.emptyMarkersGroup);

    this.emptyBracketGeo = createEmptyBracketGeometry();
    this.emptyPrimaryMat = new THREE.LineBasicMaterial({
      color: 0xff8c1a,
      depthTest: false,
      transparent: true,
      opacity: 0.95,
    });
    this.emptySecondaryMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      depthTest: false,
      transparent: true,
      opacity: 0.85,
    });
  }

  public syncSelectionLayers(
    scene: THREE.Scene,
    gameObjects: GameObjectData[],
    selectedIds: number[],
    selectedId: number | null
  ): void {
    scene.traverse((obj) => {
      obj.layers.disable(OUTLINE_LAYER_PRIMARY);
      obj.layers.disable(OUTLINE_LAYER_SECONDARY);
    });

    // Rebuild lightweight corner brackets for any selected Empty GameObjects
    while (this.emptyMarkersGroup.children.length > 0) {
      this.emptyMarkersGroup.remove(this.emptyMarkersGroup.children[0]);
    }

    let primaryCount = 0;
    let secondaryCount = 0;

    if (selectedIds.length === 0) {
      this.hasPrimary = false;
      this.hasSecondary = false;
      return;
    }

    const goMap = new Map<number, GameObjectData>();
    for (const g of gameObjects) {
      goMap.set(g.id, g);
    }

    for (const id of selectedIds) {
      const go = goMap.get(id);
      if (!go || !go.active) continue;

      const isPrimary = id === selectedId;
      const layer = isPrimary ? OUTLINE_LAYER_PRIMARY : OUTLINE_LAYER_SECONDARY;

      if (go.type === 'empty') {
        go.object3D.updateMatrixWorld(true);
        go.object3D.getWorldPosition(_tmpWorldPos);
        const bracket = new THREE.LineSegments(
          this.emptyBracketGeo,
          isPrimary ? this.emptyPrimaryMat : this.emptySecondaryMat
        );
        bracket.position.copy(_tmpWorldPos);
        bracket.quaternion.copy(go.object3D.getWorldQuaternion(_tmpWorldQuat));
        bracket.userData.editorOnly = true;
        bracket.renderOrder = 995;
        this.emptyMarkersGroup.add(bracket);
        continue;
      }

      if (go.type === 'camera') {
        const targetGroup = go.meta.visualGroup;
        if (targetGroup) {
          targetGroup.traverse((c) => {
            if (c instanceof THREE.Mesh) {
              c.layers.enable(layer);
              if (isPrimary) primaryCount++;
              else secondaryCount++;
            }
          });
        }
        continue;
      }

      if (go.type === 'light') {
        go.object3D.traverse((c) => {
          if (c instanceof THREE.Mesh) {
            c.layers.enable(layer);
            if (isPrimary) primaryCount++;
            else secondaryCount++;
          }
        });
        continue;
      }

      // Standard Mesh, FBX/OBJ Model or Sub-Part ('partition'), and Terrain
      const visitOutlineNode = (node: THREE.Object3D) => {
        if (
          node instanceof THREE.Mesh &&
          !node.userData?.editorOnly &&
          !node.userData?.isColliderVisualizer &&
          !node.userData?.colliderHandle
        ) {
          node.layers.enable(layer);
          if (isPrimary) primaryCount++;
          else secondaryCount++;
        }
        for (const child of node.children) {
          visitOutlineNode(child);
        }
      };
      visitOutlineNode(go.object3D);
    }

    this.hasPrimary = primaryCount > 0;
    this.hasSecondary = secondaryCount > 0;
  }

  public updateEmptyMarkers(
    gameObjects: GameObjectData[],
    selectedIds: number[],
    selectedId: number | null
  ): void {
    if (this.emptyMarkersGroup.children.length === 0) return;
    let idx = 0;
    for (const id of selectedIds) {
      const go = gameObjects.find((g) => g.id === id);
      if (!go || !go.active || go.type !== 'empty') continue;
      const bracket = this.emptyMarkersGroup.children[idx++];
      if (bracket instanceof THREE.LineSegments) {
        go.object3D.updateMatrixWorld(true);
        go.object3D.getWorldPosition(_tmpWorldPos);
        bracket.position.copy(_tmpWorldPos);
        bracket.quaternion.copy(go.object3D.getWorldQuaternion(_tmpWorldQuat));
        bracket.material =
          id === selectedId ? this.emptyPrimaryMat : this.emptySecondaryMat;
      }
    }
  }

  public renderOverlay(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    cssWidth: number,
    cssHeight: number
  ): void {
    if (!this.hasPrimary && !this.hasSecondary) return;
    if (cssWidth <= 0 || cssHeight <= 0) return;

    const dpr = renderer.getPixelRatio();
    const rtW = Math.max(1, Math.floor(cssWidth * dpr));
    const rtH = Math.max(1, Math.floor(cssHeight * dpr));
    if (this.renderTarget.width !== rtW || this.renderTarget.height !== rtH) {
      this.renderTarget.setSize(rtW, rtH);
    }

    this.quadMat.uniforms.uTexelSize.value.set(1 / rtW, 1 / rtH);
    this.quadMat.uniforms.uRadius.value = 2.4 * dpr;

    const prevTarget = renderer.getRenderTarget();
    const prevBg = scene.background;
    const prevFog = scene.fog;
    const prevEnv = scene.environment;
    const prevOverride = scene.overrideMaterial;
    const prevShadow = renderer.shadowMap.enabled;
    const prevAutoClear = renderer.autoClear;
    const prevClearColor = renderer.getClearColor(_tmpClearColor).clone();
    const prevClearAlpha = renderer.getClearAlpha();
    const prevCamLayersMask = camera.layers.mask;

    try {
      scene.background = null;
      scene.fog = null;
      scene.environment = null;
      renderer.shadowMap.enabled = false;

      renderer.setRenderTarget(this.renderTarget);
      renderer.setViewport(0, 0, rtW, rtH);
      renderer.setClearColor(0x000000, 0);
      renderer.autoClear = true;
      renderer.clear(true, true, false);

      if (this.hasPrimary) {
        camera.layers.set(OUTLINE_LAYER_PRIMARY);
        scene.overrideMaterial = this.maskPrimaryMat;
        renderer.render(scene, camera);
      }

      if (this.hasSecondary) {
        camera.layers.set(OUTLINE_LAYER_SECONDARY);
        scene.overrideMaterial = this.maskSecondaryMat;
        renderer.autoClear = false;
        renderer.render(scene, camera);
      }
    } finally {
      scene.background = prevBg;
      scene.fog = prevFog;
      scene.environment = prevEnv;
      scene.overrideMaterial = prevOverride;
      renderer.shadowMap.enabled = prevShadow;
      camera.layers.mask = prevCamLayersMask;
      renderer.setClearColor(prevClearColor, prevClearAlpha);
      renderer.setRenderTarget(prevTarget);
      renderer.setViewport(0, 0, cssWidth, cssHeight);
      renderer.autoClear = prevAutoClear;
    }

    // Composite crisp silhouette outline over the main scene buffer
    const beforeCompositeAutoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.render(this.quadScene, this.quadCam);
    renderer.autoClear = beforeCompositeAutoClear;
  }

  public dispose(): void {
    this.renderTarget.dispose();
    this.maskPrimaryMat.dispose();
    this.maskSecondaryMat.dispose();
    this.quadGeo.dispose();
    this.quadMat.dispose();
    this.emptyBracketGeo.dispose();
    this.emptyPrimaryMat.dispose();
    this.emptySecondaryMat.dispose();
  }
}
