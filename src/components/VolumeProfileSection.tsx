import type { ReactNode } from 'react';
import type {
  VolumeProfileComponent,
  VolumeProfileSettings,
} from '../types/engine';

interface VolumeProfileSectionProps {
  component: VolumeProfileComponent;
  onUpdate: (updated: VolumeProfileComponent) => void;
  onRemove: (componentId: string) => void;
}

function RangeControl({
  label,
  value,
  min,
  max,
  step = 0.01,
  onChange,
  suffix = '',
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  suffix?: string;
}) {
  return (
    <label className="flex flex-col gap-1 text-[10.5px] text-zinc-400">
      <span className="flex items-center justify-between gap-2">
        <span>{label}</span>
        <span className="font-mono-num text-zinc-200">{Number(value.toFixed(3))}{suffix}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-blue-500"
      />
    </label>
  );
}

function ColorControl({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-2 text-[10.5px] text-zinc-400">
      <span>{label}</span>
      <input
        type="color"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-10 h-6 bg-transparent border border-[#3b3f4a] rounded cursor-pointer"
      />
    </label>
  );
}

function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-2 text-[10.5px] text-zinc-300 cursor-pointer">
      <span>{label}</span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="accent-blue-500"
      />
    </label>
  );
}

function Section({
  title,
  enabled,
  onEnabled,
  children,
}: {
  title: string;
  enabled: boolean;
  onEnabled: (enabled: boolean) => void;
  children: ReactNode;
}) {
  return (
    <div className="border-t border-[#30343d] pt-2.5 mt-2.5">
      <Toggle label={title} checked={enabled} onChange={onEnabled} />
      {enabled && <div className="flex flex-col gap-2 mt-2 pl-1">{children}</div>}
    </div>
  );
}

export function VolumeProfileSection({
  component,
  onUpdate,
  onRemove,
}: VolumeProfileSectionProps) {
  const updateProfile = <K extends keyof VolumeProfileSettings>(
    key: K,
    patch: Partial<VolumeProfileSettings[K]>
  ) => {
    onUpdate({
      ...component,
      profile: {
        ...component.profile,
        [key]: { ...component.profile[key], ...patch },
      },
    });
  };

  const profile = component.profile;

  return (
    <div className="bg-[#1e2024] border border-[#2f333b] rounded mb-2.5 overflow-hidden">
      <div className="bg-[#25282e] px-2.5 py-2 border-b border-[#2f333b] flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11px] font-semibold text-zinc-100">Volume Profile</div>
          <div className="text-[9.5px] text-zinc-500 mt-0.5">Rendu global de la scène</div>
        </div>
        <button
          type="button"
          onClick={() => onRemove(component.id)}
          className="text-[10px] text-red-300 hover:text-red-200 px-2 py-1 rounded border border-red-500/30 hover:bg-red-500/10"
        >
          Supprimer
        </button>
      </div>

      <div className="p-2.5 flex flex-col gap-2 text-[11px]">
        <Toggle
          label="Activer le volume"
          checked={component.enabled}
          onChange={(enabled) => onUpdate({ ...component, enabled })}
        />
        <label className="flex items-center justify-between gap-2 text-[10.5px] text-zinc-400">
          <span>Priorité du volume</span>
          <input
            type="number"
            min="-100"
            max="100"
            value={component.priority}
            onChange={(e) => onUpdate({
              ...component,
              priority: Math.max(-100, Math.min(100, Number(e.target.value) || 0)),
            })}
            className="w-20 bg-[#141518] border border-[#353942] rounded px-1.5 py-1 text-right text-zinc-100 outline-none"
          />
        </label>
        <div className="text-[9.5px] leading-relaxed text-zinc-500">
          Le volume actif de priorité la plus élevée contrôle toute la scène. Les réglages sont appliqués immédiatement.
        </div>

        <Section
          title="Ciel et éclairage ambiant"
          enabled={profile.sky.enabled}
          onEnabled={(enabled) => updateProfile('sky', { enabled })}
        >
          <ColorControl label="Zénith" value={profile.sky.zenithColor} onChange={(v) => updateProfile('sky', { zenithColor: v })} />
          <ColorControl label="Horizon" value={profile.sky.horizonColor} onChange={(v) => updateProfile('sky', { horizonColor: v })} />
          <ColorControl label="Sol" value={profile.sky.groundColor} onChange={(v) => updateProfile('sky', { groundColor: v })} />
          <RangeControl label="Dégradé de l'horizon" value={profile.sky.horizonFalloff} min={0.2} max={4} onChange={(v) => updateProfile('sky', { horizonFalloff: v })} />
          <RangeControl label="Intensité du ciel" value={profile.sky.skyIntensity} min={0} max={3} onChange={(v) => updateProfile('sky', { skyIntensity: v })} />
          <RangeControl label="Lumière ambiante (IBL)" value={profile.sky.ambientIntensity} min={0} max={2} onChange={(v) => updateProfile('sky', { ambientIntensity: v })} />
          <RangeControl label="Taille du soleil" value={profile.sky.sunDiscSize} min={0} max={4} onChange={(v) => updateProfile('sky', { sunDiscSize: v })} suffix="°" />
          <RangeControl label="Intensité du soleil" value={profile.sky.sunDiscIntensity} min={0} max={5} onChange={(v) => updateProfile('sky', { sunDiscIntensity: v })} />
          <RangeControl label="Halo solaire" value={profile.sky.sunGlow} min={0} max={2} onChange={(v) => updateProfile('sky', { sunGlow: v })} />
        </Section>

        <Section
          title="Exposition"
          enabled={profile.exposure.enabled}
          onEnabled={(enabled) => updateProfile('exposure', { enabled })}
        >
          <RangeControl label="Compensation EV" value={profile.exposure.compensation} min={-5} max={5} step={0.1} onChange={(v) => updateProfile('exposure', { compensation: v })} />
        </Section>

        <Section
          title="Tonemapping"
          enabled={profile.tonemapping.enabled}
          onEnabled={(enabled) => updateProfile('tonemapping', { enabled })}
        >
          <label className="flex items-center justify-between gap-2 text-[10.5px] text-zinc-400">
            <span>Opérateur</span>
            <select
              value={profile.tonemapping.mode}
              onChange={(e) => updateProfile('tonemapping', { mode: e.target.value as VolumeProfileSettings['tonemapping']['mode'] })}
              className="bg-[#141518] border border-[#353942] rounded px-2 py-1 text-zinc-100 outline-none"
            >
              <option value="neutral">Neutral</option>
              <option value="aces">ACES</option>
              <option value="agx">AgX</option>
              <option value="none">Aucun</option>
            </select>
          </label>
        </Section>

        <Section
          title="Balance des blancs"
          enabled={profile.whiteBalance.enabled}
          onEnabled={(enabled) => updateProfile('whiteBalance', { enabled })}
        >
          <RangeControl label="Température (froid / chaud)" value={profile.whiteBalance.temperature} min={-100} max={100} step={1} onChange={(v) => updateProfile('whiteBalance', { temperature: v })} />
          <RangeControl label="Teinte (vert / magenta)" value={profile.whiteBalance.tint} min={-100} max={100} step={1} onChange={(v) => updateProfile('whiteBalance', { tint: v })} />
        </Section>

        <Section
          title="Corrections colorimétriques"
          enabled={profile.colorAdjustments.enabled}
          onEnabled={(enabled) => updateProfile('colorAdjustments', { enabled })}
        >
          <ColorControl label="Filtre de couleur" value={profile.colorAdjustments.colorFilter} onChange={(v) => updateProfile('colorAdjustments', { colorFilter: v })} />
          <RangeControl label="Post-exposition" value={profile.colorAdjustments.postExposure} min={-3} max={3} step={0.1} onChange={(v) => updateProfile('colorAdjustments', { postExposure: v })} suffix=" EV" />
          <RangeControl label="Contraste" value={profile.colorAdjustments.contrast} min={-100} max={100} step={1} onChange={(v) => updateProfile('colorAdjustments', { contrast: v })} />
          <RangeControl label="Saturation" value={profile.colorAdjustments.saturation} min={-100} max={100} step={1} onChange={(v) => updateProfile('colorAdjustments', { saturation: v })} />
          <RangeControl label="Décalage de teinte" value={profile.colorAdjustments.hueShift} min={-180} max={180} step={1} onChange={(v) => updateProfile('colorAdjustments', { hueShift: v })} suffix="°" />
        </Section>

        <Section
          title="Bloom"
          enabled={profile.bloom.enabled}
          onEnabled={(enabled) => updateProfile('bloom', { enabled })}
        >
          <RangeControl label="Seuil lumineux" value={profile.bloom.threshold} min={0} max={1} onChange={(v) => updateProfile('bloom', { threshold: v })} />
          <RangeControl label="Intensité" value={profile.bloom.intensity} min={0} max={3} onChange={(v) => updateProfile('bloom', { intensity: v })} />
          <RangeControl label="Diffusion" value={profile.bloom.scatter} min={0} max={1} onChange={(v) => updateProfile('bloom', { scatter: v })} />
        </Section>

        <Section
          title="Ambient Occlusion"
          enabled={profile.ambientOcclusion.enabled}
          onEnabled={(enabled) => updateProfile('ambientOcclusion', { enabled })}
        >
          <RangeControl label="Intensité" value={profile.ambientOcclusion.intensity} min={0} max={4} onChange={(v) => updateProfile('ambientOcclusion', { intensity: v })} />
          <RangeControl label="Rayon" value={profile.ambientOcclusion.radius} min={0.1} max={8} onChange={(v) => updateProfile('ambientOcclusion', { radius: v })} suffix=" m" />
        </Section>

        <Section
          title="Profondeur de champ"
          enabled={profile.depthOfField.enabled}
          onEnabled={(enabled) => updateProfile('depthOfField', { enabled })}
        >
          <RangeControl label="Distance de mise au point" value={profile.depthOfField.focusDistance} min={0.1} max={100} onChange={(v) => updateProfile('depthOfField', { focusDistance: v })} suffix=" m" />
          <RangeControl label="Ouverture" value={profile.depthOfField.aperture} min={0.001} max={0.1} step={0.001} onChange={(v) => updateProfile('depthOfField', { aperture: v })} />
          <RangeControl label="Flou maximal" value={profile.depthOfField.maxBlur} min={0} max={0.05} step={0.001} onChange={(v) => updateProfile('depthOfField', { maxBlur: v })} />
        </Section>

        <Section
          title="Vignettage"
          enabled={profile.vignette.enabled}
          onEnabled={(enabled) => updateProfile('vignette', { enabled })}
        >
          <ColorControl label="Couleur" value={profile.vignette.color} onChange={(v) => updateProfile('vignette', { color: v })} />
          <RangeControl label="Intensité" value={profile.vignette.intensity} min={0} max={1} onChange={(v) => updateProfile('vignette', { intensity: v })} />
          <RangeControl label="Progressivité" value={profile.vignette.smoothness} min={0} max={1} onChange={(v) => updateProfile('vignette', { smoothness: v })} />
          <Toggle label="Vignettage arrondi" checked={profile.vignette.rounded} onChange={(v) => updateProfile('vignette', { rounded: v })} />
        </Section>

        <Section
          title="Grain du film"
          enabled={profile.filmGrain.enabled}
          onEnabled={(enabled) => updateProfile('filmGrain', { enabled })}
        >
          <RangeControl label="Intensité" value={profile.filmGrain.intensity} min={0} max={0.3} step={0.005} onChange={(v) => updateProfile('filmGrain', { intensity: v })} />
        </Section>

        <Section
          title="Aberration chromatique"
          enabled={profile.chromaticAberration.enabled}
          onEnabled={(enabled) => updateProfile('chromaticAberration', { enabled })}
        >
          <RangeControl label="Intensité" value={profile.chromaticAberration.intensity} min={0} max={1} onChange={(v) => updateProfile('chromaticAberration', { intensity: v })} />
        </Section>

        <Section
          title="Brouillard"
          enabled={profile.fog.enabled}
          onEnabled={(enabled) => updateProfile('fog', { enabled })}
        >
          <ColorControl label="Couleur" value={profile.fog.color} onChange={(v) => updateProfile('fog', { color: v })} />
          <Toggle label="Couleur de l'horizon" checked={profile.fog.useSkyHorizonColor} onChange={(v) => updateProfile('fog', { useSkyHorizonColor: v })} />
          <RangeControl label="Densité" value={profile.fog.density} min={0} max={0.04} step={0.0005} onChange={(v) => updateProfile('fog', { density: v })} />
        </Section>

        <div className="border-t border-[#30343d] pt-2.5 mt-2.5 flex flex-col gap-2">
          <div className="text-[10.5px] font-medium text-zinc-300">Qualité d'image</div>
          <label className="flex items-center justify-between gap-2 text-[10.5px] text-zinc-400">
            <span>Anticrénelage MSAA</span>
            <select
              value={profile.quality.msaa}
              onChange={(e) => updateProfile('quality', { msaa: Number(e.target.value) as 0 | 2 | 4 | 8 })}
              className="bg-[#141518] border border-[#353942] rounded px-2 py-1 text-zinc-100 outline-none"
            >
              <option value={0}>Désactivé</option>
              <option value={2}>2x</option>
              <option value={4}>4x</option>
              <option value={8}>8x</option>
            </select>
          </label>
          <div className="text-[9.5px] text-zinc-500">Le MSAA est utilisé avec le pipeline de post-traitement et dépend de WebGL 2.</div>
        </div>
      </div>
    </div>
  );
}
