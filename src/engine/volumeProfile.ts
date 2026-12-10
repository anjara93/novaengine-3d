import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { SSAOPass } from 'three/examples/jsm/postprocessing/SSAOPass.js';
import { BokehPass } from 'three/examples/jsm/postprocessing/BokehPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type {
  GameObjectData,
  SunSettings,
  ToneMappingMode,
  VolumeProfileComponent,
  VolumeProfileSettings,
} from '../types/engine';

export const DEFAULT_SUN_SETTINGS: SunSettings = {
  color: '#fff4e0',
  intensity: 2.0,
  castShadow: true,
  shadowStrength: 0.9,
  shadowResolution: 1024,
  shadowDistance: 35,
  shadowBias: -0.0005,
  shadowNormalBias: 0.02,
  shadowSoftness: 2,
  followCamera: true,
};

export function createDefaultSunSettings(): SunSettings {
  return { ...DEFAULT_SUN_SETTINGS };
}

export const DEFAULT_VOLUME_PROFILE_SETTINGS: VolumeProfileSettings = {
  sky: {
    enabled: true,
    zenithColor: '#3975b9',
    horizonColor: '#c4d9ec',
    groundColor: '#75808a',
    horizonFalloff: 1.35,
    skyIntensity: 1,
    ambientIntensity: 0.85,
    sunDiscSize: 0.53,
    sunDiscIntensity: 1.2,
    sunGlow: 0.35,
  },
  exposure: { enabled: true, compensation: 0 },
  tonemapping: { enabled: true, mode: 'aces' },
  whiteBalance: { enabled: false, temperature: 0, tint: 0 },
  colorAdjustments: {
    enabled: false,
    postExposure: 0,
    contrast: 0,
    saturation: 0,
    hueShift: 0,
    colorFilter: '#ffffff',
  },
  bloom: { enabled: false, threshold: 0.85, intensity: 0.35, scatter: 0.35 },
  ambientOcclusion: { enabled: false, intensity: 1, radius: 2 },
  depthOfField: { enabled: false, focusDistance: 12, aperture: 0.025, maxBlur: 0.012 },
  vignette: { enabled: false, color: '#000000', intensity: 0.25, smoothness: 0.5, rounded: true },
  filmGrain: { enabled: false, intensity: 0.08 },
  chromaticAberration: { enabled: false, intensity: 0.15 },
  fog: { enabled: false, color: '#c4d9ec', useSkyHorizonColor: true, density: 0.006 },
  quality: { msaa: 0 },
};

export function createDefaultVolumeProfileComponent(): VolumeProfileComponent {
  return {
    id: `comp_${Math.random().toString(36).slice(2, 11)}`,
    kind: 'volume_profile',
    category: 'rendering',
    enabled: true,
    isGlobal: true,
    priority: 0,
    profile: JSON.parse(JSON.stringify(DEFAULT_VOLUME_PROFILE_SETTINGS)) as VolumeProfileSettings,
  };
}

export function getActiveVolumeProfile(
  objects: GameObjectData[],
  activeCameraId?: number | null
): VolumeProfileComponent | null {
  const candidates: VolumeProfileComponent[] = [];
  for (const object of objects) {
    if (!object.active) continue;
    for (const component of object.components) {
      if (
        component.kind === 'volume_profile' &&
        component.enabled &&
        (component.isGlobal || (activeCameraId != null && object.id === activeCameraId))
      ) {
        candidates.push(component);
      }
    }
  }
  candidates.sort((a, b) => b.priority - a.priority);
  return candidates[0] ?? null;
}

export function computeSkyDomeRadius(camera: THREE.Camera): number {
  if (camera instanceof THREE.PerspectiveCamera || camera instanceof THREE.OrthographicCamera) {
    const near = Math.max(0.05, Number.isFinite(camera.near) ? camera.near : 0.1);
    const far = Math.max(near * 10, Number.isFinite(camera.far) ? camera.far : 500);
    return THREE.MathUtils.clamp(far * 0.65, Math.max(10, near * 4), 800);
  }
  return 325;
}

const COLOR_GRADE_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    time: { value: 0 },
    postExposure: { value: 0 },
    contrast: { value: 0 },
    saturation: { value: 0 },
    hueShift: { value: 0 },
    temperature: { value: 0 },
    tint: { value: 0 },
    colorFilter: { value: new THREE.Color('#ffffff') },
    vignetteEnabled: { value: 0 },
    vignetteColor: { value: new THREE.Color('#000000') },
    vignetteIntensity: { value: 0 },
    vignetteSmoothness: { value: 0.5 },
    vignetteRounded: { value: 1 },
    grainIntensity: { value: 0 },
    chromaticIntensity: { value: 0 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float time;
    uniform float postExposure;
    uniform float contrast;
    uniform float saturation;
    uniform float hueShift;
    uniform float temperature;
    uniform float tint;
    uniform vec3 colorFilter;
    uniform float vignetteEnabled;
    uniform vec3 vignetteColor;
    uniform float vignetteIntensity;
    uniform float vignetteSmoothness;
    uniform float vignetteRounded;
    uniform float grainIntensity;
    uniform float chromaticIntensity;
    varying vec2 vUv;

    float randomNoise(vec2 p) {
      return fract(sin(dot(p, vec2(12.9898, 78.233)) + time * 17.0) * 43758.5453);
    }

    void main() {
      vec2 uv = vUv;
      vec2 center = uv - 0.5;
      float chroma = chromaticIntensity * 0.0025;
      float radial = length(center);
      vec2 chromaOffset = normalize(center + vec2(0.00001)) * chroma * radial;
      vec3 color;
      color.r = texture2D(tDiffuse, clamp(uv + chromaOffset, 0.0, 1.0)).r;
      color.g = texture2D(tDiffuse, uv).g;
      color.b = texture2D(tDiffuse, clamp(uv - chromaOffset, 0.0, 1.0)).b;

      color *= exp2(postExposure);
      color.r *= 1.0 + temperature * 0.0018;
      color.b *= 1.0 - temperature * 0.0018;
      color.g *= 1.0 + tint * 0.0009;
      color *= colorFilter;

      float luminance = dot(color, vec3(0.2126, 0.7152, 0.0722));
      color = mix(vec3(luminance), color, max(0.0, 1.0 + saturation / 100.0));
      color = (color - 0.5) * max(0.0, 1.0 + contrast / 100.0) + 0.5;

      float angle = radians(hueShift);
      float c = cos(angle);
      float s = sin(angle);
      mat3 hueRotation = mat3(
        0.299 + 0.701*c + 0.168*s, 0.587 - 0.587*c + 0.330*s, 0.114 - 0.114*c - 0.497*s,
        0.299 - 0.299*c - 0.328*s, 0.587 + 0.413*c + 0.035*s, 0.114 - 0.114*c + 0.292*s,
        0.299 - 0.300*c + 1.250*s, 0.587 - 0.588*c - 1.050*s, 0.114 + 0.886*c - 0.203*s
      );
      color = hueRotation * color;

      if (vignetteEnabled > 0.5) {
        vec2 vignetteUv = center;
        if (vignetteRounded < 0.5) vignetteUv *= vec2(1.0, 0.72);
        float edge = smoothstep(0.18, 0.72 + vignetteSmoothness * 0.25, length(vignetteUv));
        color = mix(color, vignetteColor, edge * vignetteIntensity);
      }

      float noise = (randomNoise(uv * (800.0 + time)) - 0.5) * grainIntensity;
      color += noise;
      gl_FragColor = vec4(max(color, 0.0), 1.0);
    }
  `,
};

const SKY_VERTEX_SHADER = `
  varying vec3 vDirection;
  void main() {
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vDirection = normalize(worldPosition.xyz - cameraPosition);
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

const SKY_FRAGMENT_SHADER = `
  uniform vec3 zenithColor;
  uniform vec3 horizonColor;
  uniform vec3 groundColor;
  uniform vec3 sunDirection;
  uniform float horizonFalloff;
  uniform float skyIntensity;
  uniform float sunDiscSize;
  uniform float sunDiscIntensity;
  uniform float sunGlow;
  varying vec3 vDirection;

  void main() {
    vec3 dir = normalize(vDirection);
    float y = dir.y;
    float falloff = max(0.2, horizonFalloff);
    float up = pow(clamp(y, 0.0, 1.0), falloff);
    float down = pow(clamp(-y, 0.0, 1.0), falloff);
    vec3 color = y >= 0.0
      ? mix(horizonColor, zenithColor, up)
      : mix(horizonColor, groundColor, down);

    float sunDot = max(dot(dir, normalize(sunDirection)), 0.0);
    float disc = pow(sunDot, clamp(24.0 / max(sunDiscSize, 0.04), 8.0, 1800.0));
    float glow = pow(sunDot, 18.0) * sunGlow;
    color += vec3(1.0, 0.88, 0.68) * (disc * sunDiscIntensity + glow * 0.35);
    gl_FragColor = vec4(color * skyIntensity, 1.0);
  }
`;

export class VolumeProfileRuntime {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly baseBackground: THREE.Color | THREE.Texture | null;
  private readonly baseFog: THREE.Fog | THREE.FogExp2 | null;
  private readonly baseHemiIntensity: number;
  private readonly sky: THREE.Mesh;
  private readonly skyMaterial: THREE.ShaderMaterial;
  private composer: EffectComposer | null = null;
  private renderPass: RenderPass | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private ssaoPass: SSAOPass | null = null;
  private bokehPass: BokehPass | null = null;
  private colorPass: ShaderPass | null = null;
  private outputPass: OutputPass | null = null;
  private lastWidth = 0;
  private lastHeight = 0;
  private lastMsaa = -1;
  private lastFogKey = '__init__';
  private readonly skyHorizonBg = new THREE.Color('#c4d9ec');
  private readonly skyWorldPos = new THREE.Vector3();
  private readonly sunLightPos = new THREE.Vector3();
  private readonly sunTargetPos = new THREE.Vector3();

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    hemiLight: THREE.HemisphereLight
  ) {
    this.renderer = renderer;
    this.scene = scene;
    this.hemiLight = hemiLight;
    this.baseBackground =
      scene.background instanceof THREE.Color || scene.background instanceof THREE.Texture
        ? scene.background.clone()
        : null;
    this.baseFog = scene.fog ? scene.fog.clone() : null;
    this.baseHemiIntensity = hemiLight.intensity;

    this.skyMaterial = new THREE.ShaderMaterial({
      uniforms: {
        zenithColor: { value: new THREE.Color('#3975b9') },
        horizonColor: { value: new THREE.Color('#c4d9ec') },
        groundColor: { value: new THREE.Color('#75808a') },
        sunDirection: { value: new THREE.Vector3(0.35, 0.82, 0.45).normalize() },
        horizonFalloff: { value: 1.35 },
        skyIntensity: { value: 1 },
        sunDiscSize: { value: 0.53 },
        sunDiscIntensity: { value: 1.2 },
        sunGlow: { value: 0.35 },
      },
      vertexShader: SKY_VERTEX_SHADER,
      fragmentShader: SKY_FRAGMENT_SHADER,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 24), this.skyMaterial);
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -1000;
    this.sky.visible = false;
    this.scene.add(this.sky);
  }

  private applySceneSettings(
    profile: VolumeProfileSettings | null,
    camera: THREE.Camera,
    sunLight: THREE.DirectionalLight | null = null
  ): void {
    if (!profile) {
      this.sky.visible = false;
      this.scene.background = this.baseBackground ? this.baseBackground.clone() : new THREE.Color(0x181c24);
      if (this.lastFogKey !== '__base__') {
        this.scene.fog = this.baseFog ? this.baseFog.clone() : null;
        this.lastFogKey = '__base__';
      }
      this.hemiLight.intensity = this.baseHemiIntensity;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.08;
      return;
    }

    const sky = profile.sky;
    this.sky.visible = sky.enabled;
    if (sky.enabled) {
      this.skyHorizonBg.set(sky.horizonColor);
      this.scene.background = this.skyHorizonBg;
      camera.updateMatrixWorld(true);
      camera.getWorldPosition(this.skyWorldPos);
      this.sky.position.copy(this.skyWorldPos);
      this.sky.scale.setScalar(computeSkyDomeRadius(camera));
      this.sky.updateMatrixWorld(true);
      this.skyMaterial.uniforms.zenithColor.value.set(sky.zenithColor);
      this.skyMaterial.uniforms.horizonColor.value.set(sky.horizonColor);
      this.skyMaterial.uniforms.groundColor.value.set(sky.groundColor);
      this.skyMaterial.uniforms.horizonFalloff.value = sky.horizonFalloff;
      this.skyMaterial.uniforms.skyIntensity.value = sky.skyIntensity;
      this.skyMaterial.uniforms.sunDiscSize.value = sky.sunDiscSize;
      this.skyMaterial.uniforms.sunDiscIntensity.value = sky.sunDiscIntensity;
      this.skyMaterial.uniforms.sunGlow.value = sky.sunGlow;
      if (sunLight) {
        sunLight.getWorldPosition(this.sunLightPos);
        sunLight.target.getWorldPosition(this.sunTargetPos);
        this.skyMaterial.uniforms.sunDirection.value
          .subVectors(this.sunLightPos, this.sunTargetPos)
          .normalize();
      }
    } else {
      this.scene.background = this.baseBackground ? this.baseBackground.clone() : new THREE.Color(0x181c24);
    }

    this.hemiLight.intensity = this.baseHemiIntensity * (sky.enabled ? Math.max(0, sky.ambientIntensity) : 1);

    if (profile.fog.enabled) {
      const fogColor = profile.fog.useSkyHorizonColor && sky.enabled ? sky.horizonColor : profile.fog.color;
      const density = THREE.MathUtils.clamp(profile.fog.density, 0, 0.08);
      const nextFogKey = `${fogColor}|${density}`;
      if (this.lastFogKey !== nextFogKey) {
        this.scene.fog = new THREE.FogExp2(fogColor, density);
        this.lastFogKey = nextFogKey;
      }
    } else if (this.lastFogKey !== '__none__') {
      this.scene.fog = this.baseFog ? this.baseFog.clone() : null;
      this.lastFogKey = '__none__';
    }

    const mode: ToneMappingMode = profile.tonemapping.enabled ? profile.tonemapping.mode : 'aces';
    this.renderer.toneMapping = mode === 'none'
      ? THREE.NoToneMapping
      : mode === 'neutral'
        ? THREE.NeutralToneMapping
        : mode === 'agx'
          ? THREE.AgXToneMapping
          : THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure =
      Math.pow(2, profile.exposure.enabled ? profile.exposure.compensation : 0);
  }

  syncCameraFrame(
    profileComponent: VolumeProfileComponent | null,
    camera: THREE.Camera,
    sunLight: THREE.DirectionalLight | null = null
  ): void {
    this.applySceneSettings(profileComponent?.profile ?? null, camera, sunLight);
  }

  private hasPostEffects(profile: VolumeProfileSettings): boolean {
    return (
      profile.bloom.enabled ||
      profile.ambientOcclusion.enabled ||
      profile.depthOfField.enabled ||
      profile.whiteBalance.enabled ||
      profile.colorAdjustments.enabled ||
      profile.vignette.enabled ||
      profile.filmGrain.enabled ||
      profile.chromaticAberration.enabled ||
      profile.quality.msaa > 0
    );
  }

  private ensureComposer(camera: THREE.Camera, width: number, height: number): void {
    if (this.composer) return;
    const target = new THREE.WebGLRenderTarget(width, height, {
      type: THREE.HalfFloatType,
      depthBuffer: true,
      stencilBuffer: false,
    });
    this.composer = new EffectComposer(this.renderer, target);
    this.renderPass = new RenderPass(this.scene, camera);
    this.ssaoPass = new SSAOPass(this.scene, camera, width, height);
    this.ssaoPass.output = SSAOPass.OUTPUT.Default;
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.35, 0.35, 0.85);
    this.bokehPass = new BokehPass(this.scene, camera, {
      focus: 12,
      aperture: 0.025,
      maxblur: 0.012,
    });
    this.colorPass = new ShaderPass(COLOR_GRADE_SHADER);
    this.outputPass = new OutputPass();

    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.ssaoPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.bokehPass);
    this.composer.addPass(this.colorPass);
    this.composer.addPass(this.outputPass);
    this.composer.setPixelRatio(1);
    this.composer.setSize(width, height);
    this.lastWidth = width;
    this.lastHeight = height;
  }

  render(
    profileComponent: VolumeProfileComponent | null,
    camera: THREE.Camera,
    width: number,
    height: number,
    timeSeconds: number,
    sunLight: THREE.DirectionalLight | null = null
  ): boolean {
    const profile = profileComponent?.profile ?? null;
    this.applySceneSettings(profile, camera, sunLight);
    if (!profile || !this.hasPostEffects(profile) || width <= 0 || height <= 0) {
      return false;
    }

    this.ensureComposer(camera, width, height);
    if (!this.composer || !this.renderPass || !this.bloomPass || !this.ssaoPass ||
        !this.bokehPass || !this.colorPass || !this.outputPass) {
      return false;
    }

    this.renderPass.camera = camera;
    this.ssaoPass.camera = camera;
    this.bokehPass.camera = camera;
    this.bokehPass.scene = this.scene;

    if (width !== this.lastWidth || height !== this.lastHeight) {
      this.composer.setSize(width, height);
      this.lastWidth = width;
      this.lastHeight = height;
    }

    if (camera instanceof THREE.PerspectiveCamera || camera instanceof THREE.OrthographicCamera) {
      camera.updateProjectionMatrix();
      const ssaoUniforms = this.ssaoPass.ssaoMaterial.uniforms;
      ssaoUniforms['cameraNear'].value = camera.near;
      ssaoUniforms['cameraFar'].value = camera.far;
      ssaoUniforms['cameraProjectionMatrix'].value.copy(camera.projectionMatrix);
      ssaoUniforms['cameraInverseProjectionMatrix'].value.copy(camera.projectionMatrixInverse);
      const depthUniforms = this.ssaoPass.depthRenderMaterial.uniforms;
      depthUniforms['cameraNear'].value = camera.near;
      depthUniforms['cameraFar'].value = camera.far;
    }

    const q = profile.quality.msaa;
    if (q !== this.lastMsaa) {
      this.composer.renderTarget1.samples = this.renderer.capabilities.isWebGL2 ? q : 0;
      this.composer.renderTarget2.samples = this.renderer.capabilities.isWebGL2 ? q : 0;
      this.lastMsaa = q;
    }

    this.bloomPass.enabled = profile.bloom.enabled;
    this.bloomPass.threshold = THREE.MathUtils.clamp(profile.bloom.threshold, 0, 1);
    this.bloomPass.strength = THREE.MathUtils.clamp(profile.bloom.intensity, 0, 3);
    this.bloomPass.radius = THREE.MathUtils.clamp(profile.bloom.scatter, 0, 1);

    this.ssaoPass.enabled = profile.ambientOcclusion.enabled;
    this.ssaoPass.kernelRadius = THREE.MathUtils.clamp(profile.ambientOcclusion.radius * 3, 1, 24);
    this.ssaoPass.minDistance = 0.001;
    this.ssaoPass.maxDistance = Math.max(0.01, profile.ambientOcclusion.radius * 2);
    this.ssaoPass.kernelRadius = THREE.MathUtils.clamp(
      this.ssaoPass.kernelRadius * THREE.MathUtils.clamp(profile.ambientOcclusion.intensity, 0, 4),
      1,
      32
    );

    this.bokehPass.enabled = profile.depthOfField.enabled && camera instanceof THREE.PerspectiveCamera;
    const bokehUniforms = this.bokehPass.uniforms as Record<string, { value: number }>;
    const perspectiveCamera = camera as THREE.PerspectiveCamera;
    bokehUniforms['focus'].value = Math.max(0.1, profile.depthOfField.focusDistance);
    bokehUniforms['aperture'].value = THREE.MathUtils.clamp(profile.depthOfField.aperture, 0.001, 0.1);
    bokehUniforms['maxblur'].value = THREE.MathUtils.clamp(profile.depthOfField.maxBlur, 0, 0.05);
    if (camera instanceof THREE.PerspectiveCamera) {
      bokehUniforms['aspect'].value = perspectiveCamera.aspect;
      bokehUniforms['nearClip'].value = perspectiveCamera.near;
      bokehUniforms['farClip'].value = perspectiveCamera.far;
    }

    this.colorPass.enabled = (
      profile.whiteBalance.enabled ||
      profile.colorAdjustments.enabled ||
      profile.vignette.enabled ||
      profile.filmGrain.enabled ||
      profile.chromaticAberration.enabled
    );
    const u = this.colorPass.uniforms;
    u['time'].value = timeSeconds;
    u['postExposure'].value = profile.colorAdjustments.enabled ? profile.colorAdjustments.postExposure : 0;
    u['contrast'].value = profile.colorAdjustments.enabled ? profile.colorAdjustments.contrast : 0;
    u['saturation'].value = profile.colorAdjustments.enabled ? profile.colorAdjustments.saturation : 0;
    u['hueShift'].value = profile.colorAdjustments.enabled ? profile.colorAdjustments.hueShift : 0;
    u['colorFilter'].value.set(
      profile.colorAdjustments.enabled ? profile.colorAdjustments.colorFilter : '#ffffff'
    );
    u['temperature'].value = profile.whiteBalance.enabled ? profile.whiteBalance.temperature : 0;
    u['tint'].value = profile.whiteBalance.enabled ? profile.whiteBalance.tint : 0;
    u['vignetteEnabled'].value = profile.vignette.enabled ? 1 : 0;
    u['vignetteColor'].value.set(profile.vignette.color);
    u['vignetteIntensity'].value = profile.vignette.enabled ? profile.vignette.intensity : 0;
    u['vignetteSmoothness'].value = profile.vignette.smoothness;
    u['vignetteRounded'].value = profile.vignette.rounded ? 1 : 0;
    u['grainIntensity'].value = profile.filmGrain.enabled ? profile.filmGrain.intensity : 0;
    u['chromaticIntensity'].value = profile.chromaticAberration.enabled
      ? profile.chromaticAberration.intensity
      : 0;

    this.composer.render();
    return true;
  }

  dispose(): void {
    this.composer?.dispose();
    this.ssaoPass?.dispose();
    this.bokehPass?.dispose();
    this.bloomPass?.dispose();
    this.colorPass?.dispose();
    this.outputPass?.dispose();
    this.sky.geometry.dispose();
    this.skyMaterial.dispose();
    this.scene.remove(this.sky);
    this.composer = null;
  }
}

export function applySunSettingsToLight(
  light: THREE.DirectionalLight,
  settings: SunSettings,
  isSoftwareGl = false
): void {
  light.color.set(settings.color);
  light.intensity = THREE.MathUtils.clamp(settings.intensity, 0, 20);
  light.castShadow = settings.castShadow && !isSoftwareGl;
  const resolution = THREE.MathUtils.clamp(settings.shadowResolution, 256, 4096);
  light.shadow.mapSize.set(resolution, resolution);
  light.shadow.intensity = THREE.MathUtils.clamp(settings.shadowStrength, 0, 1);
  light.shadow.bias = settings.shadowBias;
  light.shadow.normalBias = settings.shadowNormalBias;
  light.shadow.radius = THREE.MathUtils.clamp(settings.shadowSoftness, 0, 10);

  const distance = THREE.MathUtils.clamp(settings.shadowDistance, 5, 250);
  const shadowCamera = light.shadow.camera as THREE.OrthographicCamera;
  shadowCamera.left = -distance;
  shadowCamera.right = distance;
  shadowCamera.top = distance;
  shadowCamera.bottom = -distance;
  shadowCamera.near = 0.1;
  shadowCamera.far = Math.max(100, distance * 4);
  shadowCamera.updateProjectionMatrix();
  light.shadow.needsUpdate = true;
}

interface SunFollowState {
  position: THREE.Vector3;
  targetPosition: THREE.Vector3;
  worldOffset: THREE.Vector3;
}

export function updateFollowingSunLights(objects: GameObjectData[], camera: THREE.Camera): void {
  const cameraWorld = camera.getWorldPosition(new THREE.Vector3());
  for (const object of objects) {
    if (!object.active || object.type !== 'light' || !(object.object3D instanceof THREE.DirectionalLight)) continue;
    const light = object.object3D;
    const settings = object.meta.sunSettings;
    if (!settings?.followCamera || !settings.castShadow) continue;

    let state = light.userData._novaSunFollowState as SunFollowState | undefined;
    if (!state) {
      const lightWorld = light.getWorldPosition(new THREE.Vector3());
      const targetWorld = light.target.getWorldPosition(new THREE.Vector3());
      state = {
        position: light.position.clone(),
        targetPosition: light.target.position.clone(),
        worldOffset: lightWorld.sub(targetWorld),
      };
      light.userData._novaSunFollowState = state;
    }

    const nextWorldPosition = cameraWorld.clone().add(state.worldOffset);
    if (light.parent) {
      light.parent.updateMatrixWorld(true);
      light.position.copy(light.parent.worldToLocal(nextWorldPosition));
    } else {
      light.position.copy(nextWorldPosition);
    }
    light.target.position.copy(cameraWorld);
    light.target.updateMatrixWorld(true);
    light.updateMatrixWorld(true);
    light.shadow.needsUpdate = true;
  }
}

export function restoreFollowingSunLights(objects: GameObjectData[]): void {
  for (const object of objects) {
    if (object.type !== 'light' || !(object.object3D instanceof THREE.DirectionalLight)) continue;
    const light = object.object3D;
    const state = light.userData._novaSunFollowState as SunFollowState | undefined;
    if (!state) continue;
    light.position.copy(state.position);
    light.target.position.copy(state.targetPosition);
    light.updateMatrixWorld(true);
    light.target.updateMatrixWorld(true);
    delete light.userData._novaSunFollowState;
  }
}
