import * as THREE from 'three';
import JSZip from 'jszip';
import type { EngineComponent, GameObjectData, SunSettings, VolumeProfileComponent } from '../types/engine';
import { DEFAULT_SUN_SETTINGS } from './volumeProfile';
import { bakeTerrainSplatmapToCanvas } from './terrainSystem';

function cloneWithoutEditorHelpers(
  obj: THREE.Object3D,
  uuidMap?: Map<string, THREE.Object3D>
): THREE.Object3D | null {
  if (obj.userData && obj.userData.editorOnly) return null;
  const cloned = obj.clone(false);
  if (uuidMap) uuidMap.set(obj.uuid, cloned);
  for (const child of obj.children) {
    const childClone = cloneWithoutEditorHelpers(child, uuidMap);
    if (childClone) cloned.add(childClone);
  }
  return cloned;
}

interface SerializedColliderEntry {
  uuid: string;
  name: string;
  components: EngineComponent[];
}

interface SerializedVolumeProfileEntry {
  uuid: string;
  component: VolumeProfileComponent;
}

interface SerializedSunEntry {
  uuid: string;
  targetUuid: string;
  settings: SunSettings;
}

export function serializeProjectForExport(
  scene: THREE.Scene,
  hemiLight: THREE.HemisphereLight,
  gameObjects: GameObjectData[]
) {
  const exportScene = new THREE.Scene();
  exportScene.background = scene.background instanceof THREE.Color ? scene.background.clone() : new THREE.Color(0x1b222c);
  exportScene.fog = scene.fog ? scene.fog.clone() : null;

  exportScene.add(hemiLight.clone());

  const cameras: {
    uuid: string;
    name: string;
    isMain: boolean;
    controlMode: string;
    moveSpeed: number;
  }[] = [];
  const terrainUuids: string[] = [];
  const colliders: SerializedColliderEntry[] = [];
  const volumeProfiles: SerializedVolumeProfileEntry[] = [];
  const sunLights: SerializedSunEntry[] = [];
  const origUuidToClone = new Map<string, THREE.Object3D>();

  gameObjects.forEach((go) => {
    if (!go.active || go.parentId) return;
    const cleanClone = cloneWithoutEditorHelpers(go.object3D, origUuidToClone);
    if (!cleanClone) return;

    if (go.type === 'terrain' && go.meta.terrainSplat && cleanClone instanceof THREE.Mesh) {
      const bakedTex = bakeTerrainSplatmapToCanvas(go.meta.terrainSplat);
      if (bakedTex) {
        const srcMat = cleanClone.material as THREE.MeshStandardMaterial;
        cleanClone.material = new THREE.MeshStandardMaterial({
          color: srcMat.color ? srcMat.color.clone() : new THREE.Color(0xffffff),
          map: bakedTex,
          roughness: srcMat.roughness ?? 0.9,
          metalness: srcMat.metalness ?? 0.0,
        });
      }
    }

    exportScene.add(cleanClone);

    if (go.type === 'terrain') {
      terrainUuids.push(cleanClone.uuid);
    }
  });

  gameObjects.forEach((go) => {
    if (!go.active) return;
    const cloned = origUuidToClone.get(go.object3D.uuid);
    if (!cloned) return;

    if (go.type === 'camera') {
      cameras.push({
        uuid: cloned.uuid,
        name: go.name,
        isMain: Boolean(go.meta.isMain),
        controlMode: go.meta.controlMode || 'fps_terrain',
        moveSpeed: go.meta.moveSpeed || 9,
      });
    }
    if (go.components.some((component) => component.kind !== 'volume_profile')) {
      colliders.push({
        uuid: cloned.uuid,
        name: go.name,
        components: go.components.filter((component) => component.kind !== 'volume_profile'),
      });
    }
    for (const component of go.components) {
      if (component.kind === 'volume_profile') {
        volumeProfiles.push({ uuid: cloned.uuid, component });
      }
    }
    if (go.type === 'light' && cloned instanceof THREE.DirectionalLight) {
      exportScene.add(cloned.target);
      const settings: SunSettings = {
        ...DEFAULT_SUN_SETTINGS,
        color: '#' + cloned.color.getHexString(),
        intensity: cloned.intensity,
        castShadow: cloned.castShadow,
        ...(go.meta.sunSettings ?? {}),
      };
      sunLights.push({
        uuid: cloned.uuid,
        targetUuid: cloned.target.uuid,
        settings,
      });
    }
  });

  const sceneJson = exportScene.toJSON();
  return {
    sceneJson,
    cameras,
    terrainUuids,
    colliders,
    volumeProfiles,
    sunLights,
  };
}

export function buildPlayableHtml(
  gameTitle: string,
  scene: THREE.Scene,
  hemiLight: THREE.HemisphereLight,
  gameObjects: GameObjectData[]
): string {
  const payload = serializeProjectForExport(scene, hemiLight, gameObjects);
  const safeTitle = (gameTitle || 'MonJeu3D').replace(/[<>]/g, '');
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');

  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeTitle}</title>
  <script type="importmap">
  {
    "imports": {
      "three": "https://cdn.jsdelivr.net/npm/three@0.187.0/build/three.module.js",
      "three/addons/": "https://cdn.jsdelivr.net/npm/three@0.187.0/examples/jsm/"
    }
  }
  </script>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { background: #09090b; color: #f4f4f5; font-family: system-ui, Segoe UI, sans-serif; overflow: hidden; height: 100vh; }
    canvas { display: block; width: 100vw; height: 100vh; }
    #overlay {
      position: fixed; inset: 0; background: rgba(9, 9, 11, 0.82);
      display: flex; flex-direction: column; align-items: center; justify-content: center;
      gap: 16px; z-index: 10; text-align: center; padding: 20px;
    }
    #overlay.hidden { display: none; }
    h1 { font-size: 32px; letter-spacing: 1px; color: #60a5fa; }
    .controls-box {
      background: rgba(39, 39, 42, 0.9); border: 1px solid #3f3f46; border-radius: 10px;
      padding: 14px 22px; font-size: 13px; line-height: 1.8; color: #d4d4d8;
    }
    .btn {
      background: #22c55e; color: #052e16; border: none; border-radius: 8px;
      padding: 12px 28px; font-size: 15px; font-weight: 700; cursor: pointer;
    }
    .btn:hover { background: #4ade80; }
    #hud {
      position: fixed; top: 12px; left: 12px; right: 12px; display: flex;
      justify-content: space-between; align-items: center; pointer-events: none; z-index: 5;
    }
    .hud-pill {
      background: rgba(15, 23, 42, 0.8); border: 1px solid rgba(255,255,255,0.15);
      padding: 6px 12px; border-radius: 8px; font-size: 12px; pointer-events: auto;
    }
    button.hud-pill { color: #fff; cursor: pointer; }
  </style>
</head>
<body>
  <div id="hud">
    <div class="hud-pill" id="cam-label">Caméra</div>
    <div style="display:flex; gap:8px;">
      <button class="hud-pill" id="btn-switch-cam" style="display:none;">Changer Caméra (C)</button>
      <button class="hud-pill" id="btn-fullscreen">Plein écran</button>
    </div>
  </div>

  <div id="overlay">
    <h1>${safeTitle}</h1>
    <div class="controls-box">
      <div><b>ZQSD / WASD / Flèches</b> : Se déplacer</div>
      <div><b>Souris</b> : Regarder autour (Cliquer pour verrouiller ou glisser)</div>
      <div><b>Espace / Shift</b> : Monter / Descendre (Caméra libre)</div>
      <div><b>ESC</b> : Pause</div>
    </div>
    <button class="btn" id="btn-play">▶ JOUER</button>
  </div>

  <canvas id="game-canvas"></canvas>

  <script id="game-data" type="application/json">${safeJson}</script>
  <script type="module">
    import * as THREE from 'three';
    import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
    import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
    import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
    import { SSAOPass } from 'three/addons/postprocessing/SSAOPass.js';
    import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
    import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
    import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

    const data = JSON.parse(document.getElementById('game-data').textContent);
    const canvas = document.getElementById('game-canvas');
    // Prefer the discrete/high-performance GPU on hybrid-graphics laptops.
    // The browser/Windows graphics preference still decides the actual adapter.
    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: 'high-performance',
    });
    // Avoid 2x/4x pixel-count growth on high-DPI screens and 2 GB GPUs.
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;

    // Show the adapter selected by the browser in DevTools (F12 > Console).
    const gl = renderer.getContext();
    const gpuInfo = gl.getExtension('WEBGL_debug_renderer_info');
    console.info('[NovaEngine] GPU WebGL:', gpuInfo
      ? gl.getParameter(gpuInfo.UNMASKED_RENDERER_WEBGL)
      : gl.getParameter(gl.RENDERER));

    const loader = new THREE.ObjectLoader();
    const scene = loader.parse(data.sceneJson);

    const terrains = [];
    const camMap = new Map();
    const colliderObjects = [];

    scene.traverse((obj) => {
      if (data.terrainUuids.includes(obj.uuid)) terrains.push(obj);
      const camCfg = data.cameras.find(c => c.uuid === obj.uuid);
      if (camCfg) camMap.set(obj.uuid, { obj, cfg: camCfg });
      const colCfg = (data.colliders || []).find(c => c.uuid === obj.uuid);
      if (colCfg) colliderObjects.push({ obj, components: colCfg.components });
    });

    let activeCamIndex = Math.max(0, data.cameras.findIndex(c => c.isMain));
    let activeCamera = null;
    let activeCfg = { controlMode: 'free', moveSpeed: 9, name: 'Caméra par défaut' };

    if (data.cameras.length > 0) {
      const entry = camMap.get(data.cameras[activeCamIndex].uuid);
      activeCamera = entry.obj;
      activeCfg = entry.cfg;
    } else {
      activeCamera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 1000);
      activeCamera.position.set(0, 4, 12);
    }

    let yaw = 0, pitch = 0;
    function syncAnglesFromCam() {
      const euler = new THREE.Euler().setFromQuaternion(activeCamera.quaternion, 'YXZ');
      yaw = euler.y;
      pitch = euler.x;
      activeCamera.aspect = window.innerWidth / window.innerHeight;
      activeCamera.updateProjectionMatrix();
      document.getElementById('cam-label').textContent = activeCfg.name;
    }
    syncAnglesFromCam();

    const baseBackground = scene.background?.clone?.() ?? null;
    const baseFog = scene.fog?.clone?.() ?? null;
    let hemiLight = null;
    scene.traverse((obj) => {
      if (obj.isHemisphereLight && !hemiLight) hemiLight = obj;
    });
    const baseHemiIntensity = hemiLight?.intensity ?? 1;

    const activeVolumeEntry = (data.volumeProfiles || [])
      .filter((entry) => entry.component.enabled && entry.component.isGlobal)
      .sort((a, b) => b.component.priority - a.component.priority)[0];
    const volumeProfile = activeVolumeEntry?.component.profile ?? null;

    const sunRuntime = [];
    for (const entry of data.sunLights || []) {
      const light = scene.getObjectByProperty('uuid', entry.uuid);
      let target = scene.getObjectByProperty('uuid', entry.targetUuid);
      if (!light || !light.isDirectionalLight) continue;
      if (!target) {
        target = new THREE.Object3D();
        target.uuid = entry.targetUuid;
        scene.add(target);
      }
      light.target = target;
      const settings = entry.settings;
      light.color.set(settings.color);
      light.intensity = settings.intensity;
      light.castShadow = Boolean(settings.castShadow);
      light.shadow.intensity = settings.shadowStrength;
      light.shadow.mapSize.set(settings.shadowResolution, settings.shadowResolution);
      light.shadow.bias = settings.shadowBias;
      light.shadow.normalBias = settings.shadowNormalBias;
      light.shadow.radius = settings.shadowSoftness;
      const shadowDistance = settings.shadowDistance;
      light.shadow.camera.left = -shadowDistance;
      light.shadow.camera.right = shadowDistance;
      light.shadow.camera.top = shadowDistance;
      light.shadow.camera.bottom = -shadowDistance;
      light.shadow.camera.near = 0.1;
      light.shadow.camera.far = Math.max(100, shadowDistance * 4);
      light.shadow.camera.updateProjectionMatrix();
      light.shadow.needsUpdate = true;
      const lightPosition = light.getWorldPosition(new THREE.Vector3());
      const targetPosition = target.getWorldPosition(new THREE.Vector3());
      sunRuntime.push({
        light,
        target,
        settings,
        offset: lightPosition.sub(targetPosition),
      });
    }

    let sky = null;
    if (volumeProfile) {
      const mode = volumeProfile.tonemapping?.enabled ? volumeProfile.tonemapping.mode : 'aces';
      renderer.toneMapping = mode === 'none'
        ? THREE.NoToneMapping
        : mode === 'neutral'
          ? THREE.NeutralToneMapping
          : mode === 'agx'
            ? THREE.AgXToneMapping
            : THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = Math.pow(
        2,
        volumeProfile.exposure?.enabled ? volumeProfile.exposure.compensation : 0
      );

      if (volumeProfile.sky?.enabled) {
        scene.background = null;
        const skyMaterial = new THREE.ShaderMaterial({
          uniforms: {
            zenithColor: { value: new THREE.Color(volumeProfile.sky.zenithColor) },
            horizonColor: { value: new THREE.Color(volumeProfile.sky.horizonColor) },
            groundColor: { value: new THREE.Color(volumeProfile.sky.groundColor) },
            sunDirection: { value: sunRuntime[0]
              ? sunRuntime[0].offset.clone().normalize()
              : new THREE.Vector3(0.35, 0.82, 0.45).normalize() },
            horizonFalloff: { value: volumeProfile.sky.horizonFalloff },
            skyIntensity: { value: volumeProfile.sky.skyIntensity },
            sunDiscSize: { value: volumeProfile.sky.sunDiscSize },
            sunDiscIntensity: { value: volumeProfile.sky.sunDiscIntensity },
            sunGlow: { value: volumeProfile.sky.sunGlow },
          },
          vertexShader: [
            'varying vec3 vDirection;',
            'void main(){',
            'vec4 worldPosition=modelMatrix*vec4(position,1.0);',
            'vDirection=normalize(worldPosition.xyz-cameraPosition);',
            'gl_Position=projectionMatrix*viewMatrix*worldPosition;',
            '}',
          ].join('\\n'),
          fragmentShader: [
            'uniform vec3 zenithColor;',
            'uniform vec3 horizonColor;',
            'uniform vec3 groundColor;',
            'uniform vec3 sunDirection;',
            'uniform float horizonFalloff;',
            'uniform float skyIntensity;',
            'uniform float sunDiscSize;',
            'uniform float sunDiscIntensity;',
            'uniform float sunGlow;',
            'varying vec3 vDirection;',
            'void main(){',
            'vec3 dir=normalize(vDirection);',
            'float y=dir.y;',
            'float f=max(0.2,horizonFalloff);',
            'float up=pow(clamp(y,0.0,1.0),f);',
            'float down=pow(clamp(-y,0.0,1.0),f);',
            'vec3 color=y>=0.0?mix(horizonColor,zenithColor,up):mix(horizonColor,groundColor,down);',
            'float sunDot=max(dot(dir,normalize(sunDirection)),0.0);',
            'float disc=pow(sunDot,clamp(24.0/max(sunDiscSize,0.04),8.0,1800.0));',
            'float glow=pow(sunDot,18.0)*sunGlow;',
            'color+=vec3(1.0,0.88,0.68)*(disc*sunDiscIntensity+glow*0.35);',
            'gl_FragColor=vec4(color*skyIntensity,1.0);',
            '}',
          ].join('\\n'),
          side: THREE.BackSide,
          depthWrite: false,
          depthTest: false,
          toneMapped: false,
        });
        sky = new THREE.Mesh(new THREE.SphereGeometry(800, 32, 20), skyMaterial);
        sky.frustumCulled = false;
        sky.renderOrder = -1000;
        scene.add(sky);
        if (hemiLight) {
          hemiLight.intensity = baseHemiIntensity * Math.max(0, volumeProfile.sky.ambientIntensity);
        }
      }

      if (volumeProfile.fog?.enabled) {
        const fogColor = volumeProfile.fog.useSkyHorizonColor && volumeProfile.sky?.enabled
          ? volumeProfile.sky.horizonColor
          : volumeProfile.fog.color;
        scene.fog = new THREE.FogExp2(fogColor, THREE.MathUtils.clamp(volumeProfile.fog.density, 0, 0.08));
      } else {
        scene.fog = baseFog;
      }
    }

    const post = volumeProfile && (
      volumeProfile.bloom?.enabled ||
      volumeProfile.ambientOcclusion?.enabled ||
      volumeProfile.depthOfField?.enabled ||
      volumeProfile.whiteBalance?.enabled ||
      volumeProfile.colorAdjustments?.enabled ||
      volumeProfile.vignette?.enabled ||
      volumeProfile.filmGrain?.enabled ||
      volumeProfile.chromaticAberration?.enabled ||
      volumeProfile.quality?.msaa > 0
    );
    let composer = null;
    let renderPass = null;
    let bloomPass = null;
    let ssaoPass = null;
    let bokehPass = null;
    let colorPass = null;

    if (post) {
      composer = new EffectComposer(renderer);
      composer.setPixelRatio(renderer.getPixelRatio());
      composer.setSize(window.innerWidth, window.innerHeight);
      renderPass = new RenderPass(scene, activeCamera);
      ssaoPass = new SSAOPass(scene, activeCamera, window.innerWidth, window.innerHeight);
      ssaoPass.output = SSAOPass.OUTPUT.Default;
      bloomPass = new UnrealBloomPass(
        new THREE.Vector2(window.innerWidth, window.innerHeight),
        volumeProfile.bloom.intensity,
        volumeProfile.bloom.scatter,
        volumeProfile.bloom.threshold
      );
      bokehPass = new BokehPass(scene, activeCamera, {
        focus: volumeProfile.depthOfField.focusDistance,
        aperture: volumeProfile.depthOfField.aperture,
        maxblur: volumeProfile.depthOfField.maxBlur,
      });
      const colorShader = {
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
        vertexShader: 'varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
        fragmentShader: [
          'uniform sampler2D tDiffuse;',
          'uniform float time,postExposure,contrast,saturation,hueShift,temperature,tint;',
          'uniform vec3 colorFilter,vignetteColor;',
          'uniform float vignetteEnabled,vignetteIntensity,vignetteSmoothness,vignetteRounded,grainIntensity,chromaticIntensity;',
          'varying vec2 vUv;',
          'float rnd(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233))+time*17.0)*43758.5453);}',
          'void main(){',
          'vec2 center=vUv-0.5;',
          'vec2 offset=normalize(center+vec2(0.00001))*chromaticIntensity*0.0025*length(center);',
          'vec3 c;',
          'c.r=texture2D(tDiffuse,clamp(vUv+offset,0.0,1.0)).r;',
          'c.g=texture2D(tDiffuse,vUv).g;',
          'c.b=texture2D(tDiffuse,clamp(vUv-offset,0.0,1.0)).b;',
          'c*=exp2(postExposure);',
          'c.r*=1.0+temperature*0.0018;',
          'c.b*=1.0-temperature*0.0018;',
          'c.g*=1.0+tint*0.0009;',
          'c*=colorFilter;',
          'float l=dot(c,vec3(0.2126,0.7152,0.0722));',
          'c=mix(vec3(l),c,max(0.0,1.0+saturation/100.0));',
          'c=(c-0.5)*max(0.0,1.0+contrast/100.0)+0.5;',
          'float a=radians(hueShift),cs=cos(a),sn=sin(a);',
          'mat3 h=mat3(0.299+0.701*cs+0.168*sn,0.587-0.587*cs+0.330*sn,0.114-0.114*cs-0.497*sn,0.299-0.299*cs-0.328*sn,0.587+0.413*cs+0.035*sn,0.114-0.114*cs+0.292*sn,0.299-0.300*cs+1.250*sn,0.587-0.588*cs-1.050*sn,0.114+0.886*cs-0.203*sn);',
          'c=h*c;',
          'if(vignetteEnabled>0.5){vec2 v=center;if(vignetteRounded<0.5)v*=vec2(1.0,0.72);float edge=smoothstep(0.18,0.72+vignetteSmoothness*0.25,length(v));c=mix(c,vignetteColor,edge*vignetteIntensity);}',
          'c+=(rnd(vUv*800.0)-0.5)*grainIntensity;',
          'gl_FragColor=vec4(max(c,0.0),1.0);',
          '}',
        ].join('\\n'),
      };
      colorPass = new ShaderPass(colorShader);
      composer.addPass(renderPass);
      composer.addPass(ssaoPass);
      composer.addPass(bloomPass);
      composer.addPass(bokehPass);
      composer.addPass(colorPass);
      composer.addPass(new OutputPass());
      const samples = volumeProfile.quality?.msaa || 0;
      composer.renderTarget1.samples = renderer.capabilities.isWebGL2 ? samples : 0;
      composer.renderTarget2.samples = renderer.capabilities.isWebGL2 ? samples : 0;
      bloomPass.enabled = Boolean(volumeProfile.bloom?.enabled);
      ssaoPass.enabled = Boolean(volumeProfile.ambientOcclusion?.enabled);
      bokehPass.enabled = Boolean(volumeProfile.depthOfField?.enabled);
      colorPass.enabled = Boolean(
        volumeProfile.whiteBalance?.enabled ||
        volumeProfile.colorAdjustments?.enabled ||
        volumeProfile.vignette?.enabled ||
        volumeProfile.filmGrain?.enabled ||
        volumeProfile.chromaticAberration?.enabled
      );
    }

    function renderWithVolumeProfile(timeSeconds) {
      if (sky && volumeProfile?.sky?.enabled) sky.position.copy(activeCamera.position);
      const cameraWorld = activeCamera.getWorldPosition(new THREE.Vector3());
      for (const sun of sunRuntime) {
        if (!sun.settings.followCamera || !sun.settings.castShadow) continue;
        const targetWorld = cameraWorld.clone();
        sun.target.position.copy(targetWorld);
        const nextLightWorld = targetWorld.clone().add(sun.offset);
        if (sun.light.parent) {
          sun.light.parent.updateMatrixWorld(true);
          sun.light.position.copy(sun.light.parent.worldToLocal(nextLightWorld));
        } else {
          sun.light.position.copy(nextLightWorld);
        }
        sun.light.updateMatrixWorld(true);
        sun.target.updateMatrixWorld(true);
        sun.light.shadow.needsUpdate = true;
      }
      if (sky && sunRuntime[0]) {
        sky.material.uniforms.sunDirection.value.copy(sunRuntime[0].offset).normalize();
      }

      if (composer && renderPass && ssaoPass && bokehPass && bloomPass && colorPass) {
        renderPass.camera = activeCamera;
        ssaoPass.camera = activeCamera;
        bokehPass.camera = activeCamera;
        bokehPass.scene = scene;
        ssaoPass.kernelRadius = THREE.MathUtils.clamp(
          (volumeProfile.ambientOcclusion?.radius || 2) * 3 *
          THREE.MathUtils.clamp(volumeProfile.ambientOcclusion?.intensity || 1, 0, 4),
          1,
          32
        );
        ssaoPass.minDistance = 0.001;
        ssaoPass.maxDistance = Math.max(0.01, (volumeProfile.ambientOcclusion?.radius || 2) * 2);
        bloomPass.threshold = THREE.MathUtils.clamp(volumeProfile.bloom?.threshold ?? 0.85, 0, 1);
        bloomPass.strength = THREE.MathUtils.clamp(volumeProfile.bloom?.intensity ?? 0.35, 0, 3);
        bloomPass.radius = THREE.MathUtils.clamp(volumeProfile.bloom?.scatter ?? 0.35, 0, 1);
        const uniforms = colorPass.uniforms;
        uniforms.time.value = timeSeconds;
        uniforms.postExposure.value = volumeProfile.colorAdjustments?.enabled ? volumeProfile.colorAdjustments.postExposure : 0;
        uniforms.contrast.value = volumeProfile.colorAdjustments?.enabled ? volumeProfile.colorAdjustments.contrast : 0;
        uniforms.saturation.value = volumeProfile.colorAdjustments?.enabled ? volumeProfile.colorAdjustments.saturation : 0;
        uniforms.hueShift.value = volumeProfile.colorAdjustments?.enabled ? volumeProfile.colorAdjustments.hueShift : 0;
        uniforms.colorFilter.value.set(volumeProfile.colorAdjustments?.enabled ? volumeProfile.colorAdjustments.colorFilter : '#ffffff');
        uniforms.temperature.value = volumeProfile.whiteBalance?.enabled ? volumeProfile.whiteBalance.temperature : 0;
        uniforms.tint.value = volumeProfile.whiteBalance?.enabled ? volumeProfile.whiteBalance.tint : 0;
        uniforms.vignetteEnabled.value = volumeProfile.vignette?.enabled ? 1 : 0;
        uniforms.vignetteColor.value.set(volumeProfile.vignette?.color || '#000000');
        uniforms.vignetteIntensity.value = volumeProfile.vignette?.enabled ? volumeProfile.vignette.intensity : 0;
        uniforms.vignetteSmoothness.value = volumeProfile.vignette?.smoothness ?? 0.5;
        uniforms.vignetteRounded.value = volumeProfile.vignette?.rounded ? 1 : 0;
        uniforms.grainIntensity.value = volumeProfile.filmGrain?.enabled ? volumeProfile.filmGrain.intensity : 0;
        uniforms.chromaticIntensity.value = volumeProfile.chromaticAberration?.enabled ? volumeProfile.chromaticAberration.intensity : 0;
        const bokehUniforms = bokehPass.uniforms;
        bokehUniforms.focus.value = Math.max(0.1, volumeProfile.depthOfField?.focusDistance ?? 12);
        bokehUniforms.aperture.value = THREE.MathUtils.clamp(volumeProfile.depthOfField?.aperture ?? 0.025, 0.001, 0.1);
        bokehUniforms.maxblur.value = THREE.MathUtils.clamp(volumeProfile.depthOfField?.maxBlur ?? 0.012, 0, 0.05);
        bokehUniforms.nearClip.value = activeCamera.near;
        bokehUniforms.farClip.value = activeCamera.far;
        composer.render();
      } else {
        renderer.render(scene, activeCamera);
      }
    }

    if (data.cameras.length > 1) {
      const btnSwitch = document.getElementById('btn-switch-cam');
      btnSwitch.style.display = 'inline-block';
      btnSwitch.onclick = switchCamera;
    }

    function switchCamera() {
      if (data.cameras.length <= 1) return;
      activeCamIndex = (activeCamIndex + 1) % data.cameras.length;
      const entry = camMap.get(data.cameras[activeCamIndex].uuid);
      activeCamera = entry.obj;
      activeCfg = entry.cfg;
      syncAnglesFromCam();
    }

    const keys = {};
    let isDraggingLook = false;
    const overlay = document.getElementById('overlay');

    document.getElementById('btn-play').onclick = () => {
      overlay.classList.add('hidden');
      if (canvas.requestPointerLock) {
        try { canvas.requestPointerLock(); } catch {}
      }
    };

    document.getElementById('btn-fullscreen').onclick = () => {
      if (!document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {});
      else document.exitFullscreen().catch(() => {});
    };

    canvas.addEventListener('pointerdown', () => { isDraggingLook = true; });
    window.addEventListener('pointerup', () => { isDraggingLook = false; });
    window.addEventListener('pointermove', (e) => {
      if (!overlay.classList.contains('hidden')) return;
      if (document.pointerLockElement === canvas || isDraggingLook) {
        yaw -= e.movementX * 0.0028;
        pitch = THREE.MathUtils.clamp(pitch - e.movementY * 0.0028, -Math.PI / 2 + 0.05, Math.PI / 2 - 0.05);
      }
    });

    window.addEventListener('keydown', (e) => {
      keys[e.code] = true;
      keys['key_' + e.key.toLowerCase()] = true;
      if (e.key.toLowerCase() === 'c') switchCamera();
      if (e.code === 'Escape' && document.pointerLockElement !== canvas) {
        overlay.classList.toggle('hidden');
      }
    });
    window.addEventListener('keyup', (e) => {
      keys[e.code] = false;
      keys['key_' + e.key.toLowerCase()] = false;
    });

    window.addEventListener('resize', () => {
      renderer.setSize(window.innerWidth, window.innerHeight);
      composer?.setSize(window.innerWidth, window.innerHeight);
      activeCamera.aspect = window.innerWidth / window.innerHeight;
      activeCamera.updateProjectionMatrix();
    });

    const clock = new THREE.Clock();
    const targetFrameInterval = 1000 / 60;
    let lastFrameTime = 0;
    const downRay = new THREE.Raycaster();
    const colRay = new THREE.Raycaster();
    const invMat = new THREE.Matrix4();
    const localPos = new THREE.Vector3();
    const clampedLocal = new THREE.Vector3();
    const closestWorld = new THREE.Vector3();
    const pushDir = new THREE.Vector3();
    const box3 = new THREE.Box3();
    const dirs = [
      new THREE.Vector3(1,0,0), new THREE.Vector3(-1,0,0),
      new THREE.Vector3(0,0,1), new THREE.Vector3(0,0,-1),
      new THREE.Vector3(0.7071,0,0.7071), new THREE.Vector3(-0.7071,0,0.7071),
      new THREE.Vector3(0.7071,0,-0.7071), new THREE.Vector3(-0.7071,0,-0.7071),
      new THREE.Vector3(0,1,0), new THREE.Vector3(0,-1,0)
    ];

    function resolveCollisions(pos) {
      const r = 0.55;
      let supportedY = null;
      for (const entry of colliderObjects) {
        if (entry.obj === activeCamera) continue;
        entry.obj.updateMatrixWorld(true);
        for (const comp of entry.components) {
          if (!comp.enabled || comp.isTrigger) continue;
          if (comp.kind === 'box_collider') {
            invMat.copy(entry.obj.matrixWorld).invert();
            localPos.copy(pos).applyMatrix4(invMat);
            const hx = comp.size.x * 0.5, hy = comp.size.y * 0.5, hz = comp.size.z * 0.5;
            clampedLocal.set(
              THREE.MathUtils.clamp(localPos.x, comp.center.x - hx, comp.center.x + hx),
              THREE.MathUtils.clamp(localPos.y, comp.center.y - hy, comp.center.y + hy),
              THREE.MathUtils.clamp(localPos.z, comp.center.z - hz, comp.center.z + hz)
            );
            closestWorld.copy(clampedLocal).applyMatrix4(entry.obj.matrixWorld);
            pushDir.subVectors(pos, closestWorld);
            const dist = pushDir.length();
            if (dist < r && dist > 0.0001) {
              pushDir.normalize();
              if (pushDir.y > 0.65) {
                const topY = closestWorld.y + 1.8;
                supportedY = supportedY === null ? topY : Math.max(supportedY, topY);
              }
              pos.addScaledVector(pushDir, r - dist);
            }
          } else if (comp.kind === 'mesh_collider') {
            const meshes = [];
            entry.obj.traverse(c => { if (c.isMesh) meshes.push(c); });
            if (meshes.length === 0) continue;
            box3.setFromObject(entry.obj).expandByScalar(r + 0.1);
            if (!box3.containsPoint(pos)) continue;
            for (const d of dirs) {
              colRay.set(pos, d);
              colRay.near = 0;
              colRay.far = r;
              const hits = colRay.intersectObjects(meshes, false);
              if (hits.length > 0 && hits[0].distance < r) {
                pos.addScaledVector(d, -(r - hits[0].distance));
              }
            }
          }
        }
      }
      return supportedY;
    }

    function animate(now = performance.now()) {
      requestAnimationFrame(animate);
      if (now - lastFrameTime < targetFrameInterval) return;
      lastFrameTime = now;
      const dt = Math.min(clock.getDelta(), 0.05);

      if (overlay.classList.contains('hidden')) {
        const euler = new THREE.Euler(pitch, yaw, 0, 'YXZ');
        activeCamera.quaternion.setFromEuler(euler);

        const speed = (activeCfg.moveSpeed || 9) * dt;
        const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(activeCamera.quaternion);
        const right = new THREE.Vector3(1, 0, 0).applyQuaternion(activeCamera.quaternion);

        if (activeCfg.controlMode === 'fps_terrain') {
          forward.y = 0; forward.normalize();
          right.y = 0; right.normalize();
        }

        if (keys['key_z'] || keys['key_w'] || keys['ArrowUp']) activeCamera.position.addScaledVector(forward, speed);
        if (keys['key_s'] || keys['ArrowDown']) activeCamera.position.addScaledVector(forward, -speed);
        if (keys['key_d'] || keys['ArrowRight']) activeCamera.position.addScaledVector(right, speed);
        if (keys['key_q'] || keys['key_a'] || keys['ArrowLeft']) activeCamera.position.addScaledVector(right, -speed);

        if (activeCfg.controlMode === 'free') {
          if (keys['Space']) activeCamera.position.y += speed;
          if (keys['ShiftLeft'] || keys['ShiftRight']) activeCamera.position.y -= speed;
        }

        const colliderFloorY = resolveCollisions(activeCamera.position);

        if (activeCfg.controlMode === 'fps_terrain') {
          let floorY = colliderFloorY;
          if (terrains.length > 0) {
            downRay.set(new THREE.Vector3(activeCamera.position.x, activeCamera.position.y + 50, activeCamera.position.z), new THREE.Vector3(0, -1, 0));
            const hits = downRay.intersectObjects(terrains, false);
            if (hits.length > 0) {
              const terrainY = hits[0].point.y + 1.8;
              floorY = floorY === null ? terrainY : Math.max(floorY, terrainY);
            }
          }
          if (floorY !== null) {
            activeCamera.position.y = THREE.MathUtils.lerp(activeCamera.position.y, floorY, 0.2);
          }
        }
      }

      renderWithVolumeProfile(now / 1000);
    }
    animate();
  </script>
</body>
</html>`;
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function exportWebHtml(
  rawName: string,
  scene: THREE.Scene,
  hemiLight: THREE.HemisphereLight,
  gameObjects: GameObjectData[]
): string {
  const cleanName = rawName.trim() || 'MonJeu3D';
  const safeFile = cleanName.replace(/[^a-zA-Z0-9_-]/g, '_');
  const html = buildPlayableHtml(cleanName, scene, hemiLight, gameObjects);
  downloadBlob(new Blob([html], { type: 'text/html;charset=utf-8' }), `${safeFile}.html`);
  return `${safeFile}.html`;
}

export async function exportPcZip(
  rawName: string,
  scene: THREE.Scene,
  hemiLight: THREE.HemisphereLight,
  gameObjects: GameObjectData[]
): Promise<string> {
  const cleanName = rawName.trim() || 'MonJeu3D';
  const safeFile = cleanName.replace(/[^a-zA-Z0-9_-]/g, '_');
  const html = buildPlayableHtml(cleanName, scene, hemiLight, gameObjects);

  const zip = new JSZip();
  zip.file('game.html', html);

  const batScript = `@echo off
title ${cleanName}
cd /d "%~dp0"
where msedge >nul 2>nul
if %errorlevel%==0 (
  start "" msedge --app="%~dp0game.html" --start-maximized
  exit /b
)
where chrome >nul 2>nul
if %errorlevel%==0 (
  start "" chrome --app="%~dp0game.html" --start-maximized
  exit /b
)
start "" "%~dp0game.html"
`;
  zip.file('Jouer_sur_PC.bat', batScript.replace(/\n/g, '\r\n'));

  const shScript = `#!/bin/bash
DIR="$(cd "$(dirname "$0")" && pwd)"
if command -v google-chrome >/dev/null 2>&1; then
  google-chrome --app="file://$DIR/game.html" --start-maximized &
elif command -v chromium >/dev/null 2>&1; then
  chromium --app="file://$DIR/game.html" --start-maximized &
elif [ "$(uname)" = "Darwin" ]; then
  open "$DIR/game.html"
else
  xdg-open "$DIR/game.html"
fi
`;
  zip.file('Jouer_Mac_Linux.sh', shScript);

  const elecFolder = zip.folder('projet-exe-electron')!;
  elecFolder.file('game.html', html);
  elecFolder.file(
    'package.json',
    JSON.stringify(
      {
        name: safeFile.toLowerCase(),
        version: '1.0.0',
        main: 'main.js',
        scripts: {
          start: 'electron .',
          build: 'electron-builder --win',
        },
        devDependencies: {
          electron: '^33.0.0',
          'electron-builder': '^25.1.8',
        },
      },
      null,
      2
    )
  );

  elecFolder.file(
    'main.js',
    `const { app, BrowserWindow } = require('electron');
function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 720,
    autoHideMenuBar: true,
    title: ${JSON.stringify(cleanName)}
  });
  win.loadFile('game.html');
}
app.whenReady().then(createWindow);
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
`
  );

  elecFolder.file(
    'LISEZMOI.txt',
    `=== COMMENT JOUER SUR PC OU CREER UN .EXE ===

1. LANCEMENT DIRECT SUR PC (Sans installation) :
   Double-cliquez sur "Jouer_sur_PC.bat" (Windows) ou "Jouer_Mac_Linux.sh" (Mac/Linux).
   Le jeu s'ouvrira dans une fenêtre d'application dédiée sans barre d'adresse.

2. CREER UN VERITABLE FICHIER .EXE DISTRIBUABLE (avec Node.js) :
   Ouvrez un terminal dans le dossier "projet-exe-electron" puis tapez :
     npm install
     npm start        (pour tester)
     npm run build    (génère le .exe dans le dossier dist/)

3. UTILISER LE GPU NVIDIA SUR WINDOWS :
   Ouvrez Paramètres Windows > Système > Affichage > Paramètres graphiques.
   Ajoutez msedge.exe ou chrome.exe (pour le lancement par navigateur),
   ou le fichier .exe généré (pour la version Electron).
   Ouvrez Options, choisissez "Haute performance (NVIDIA)" puis Enregistrer.
   Fermez complètement le navigateur/le jeu et relancez-le.
   Le jeu demande aussi WebGL high-performance, mais Windows choisit l'adaptateur final.
`
  );

  const content = await zip.generateAsync({ type: 'blob' });
  downloadBlob(content, `${safeFile}-PC.zip`);
  return `${safeFile}-PC.zip`;
}
