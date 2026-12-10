import type { MaterialAsset } from '../types/engine';

interface MaterialSpherePreviewProps {
  material: MaterialAsset;
  textureUrl?: string | null;
  size?: number;
  className?: string;
}

export function MaterialSpherePreview({
  material,
  textureUrl,
  size = 46,
  className = '',
}: MaterialSpherePreviewProps) {
  const roughness = Math.min(1, Math.max(0, material.roughness ?? 0.6));
  const metalness = Math.min(1, Math.max(0, material.metalness ?? 0));
  const specularOpacity = Math.max(0.08, (1 - roughness) * (0.48 + metalness * 0.42));
  const specularSize = Math.round(14 + roughness * 34);
  const rimOpacity = 0.14 + (1 - roughness) * 0.22 + metalness * 0.15;

  return (
    <div
      className={`relative rounded-full overflow-hidden shrink-0 select-none border border-white/15 shadow-[inset_0_0_6px_rgba(0,0,0,0.65),0_3px_8px_rgba(0,0,0,0.45)] ${className}`}
      style={{
        width: size,
        height: size,
        backgroundColor: material.color || '#ffffff',
        backgroundImage: textureUrl ? `url("${textureUrl}")` : undefined,
        backgroundSize: '135% 135%',
        backgroundPosition: 'center',
        backgroundBlendMode: textureUrl ? 'multiply' : undefined,
      }}
    >
      {/* Spherical diffuse key-light & core shadow */}
      <div
        className="absolute inset-0 rounded-full pointer-events-none"
        style={{
          background:
            'radial-gradient(circle at 33% 28%, rgba(255,255,255,0.22) 0%, rgba(255,255,255,0.03) 34%, rgba(0,0,0,0.34) 68%, rgba(0,0,0,0.78) 100%)',
        }}
      />

      {/* Specular highlight driven by roughness & metalness */}
      <div
        className="absolute inset-0 rounded-full pointer-events-none"
        style={{
          background: `radial-gradient(circle at 31% 24%, rgba(255,255,255,${specularOpacity.toFixed(
            2
          )}) 0%, rgba(255,255,255,0) ${specularSize}%)`,
        }}
      />

      {/* Subtle metallic bounce & Fresnel rim */}
      <div
        className="absolute inset-0 rounded-full pointer-events-none"
        style={{
          background: `radial-gradient(circle at 74% 78%, rgba(190,220,255,${(
            rimOpacity * 0.55
          ).toFixed(2)}) 0%, rgba(255,255,255,0) 42%)`,
          boxShadow: `inset -2px -3px 8px rgba(0,0,0,0.65), inset 1.5px 1.5px 5px rgba(255,255,255,${(
            0.12 +
            (1 - roughness) * 0.16
          ).toFixed(2)})`,
        }}
      />
    </div>
  );
}
