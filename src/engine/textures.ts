import * as THREE from 'three';
import type { TextureAsset } from '../types/engine';

export function createProceduralTexture(
  name: string,
  drawFn: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  maxAnisotropy = 4
): TextureAsset {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  drawFn(ctx, 256, 256);
  const dataUrl = c.toDataURL('image/png');
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return {
    id: 'tex_' + Math.random().toString(36).slice(2, 9),
    name,
    url: dataUrl,
    texture: tex,
    folderId: null,
  };
}

export function createBuiltInTextures(maxAnisotropy = 4): TextureAsset[] {
  return [
    createProceduralTexture('Herbe', (ctx, w, h) => {
      ctx.fillStyle = '#3a6b35';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 3500; i++) {
        ctx.fillStyle = Math.random() > 0.5 ? '#4c8545' : '#2c5428';
        ctx.fillRect(Math.random() * w, Math.random() * h, 2, 4);
      }
    }, maxAnisotropy),
    createProceduralTexture('Terre & Roche', (ctx, w, h) => {
      ctx.fillStyle = '#6b5344';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 2200; i++) {
        ctx.fillStyle = Math.random() > 0.5 ? '#7d6352' : '#523e31';
        const s = 2 + Math.random() * 4;
        ctx.fillRect(Math.random() * w, Math.random() * h, s, s);
      }
    }, maxAnisotropy),
    createProceduralTexture('Damier Prototype', (ctx, w, h) => {
      const step = 32;
      for (let y = 0; y < h; y += step) {
        for (let x = 0; x < w; x += step) {
          const even = (x / step + y / step) % 2 === 0;
          ctx.fillStyle = even ? '#d4d4d8' : '#52525b';
          ctx.fillRect(x, y, step, step);
        }
      }
    }, maxAnisotropy),
    createProceduralTexture('Pierre', (ctx, w, h) => {
      ctx.fillStyle = '#71717a';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 1800; i++) {
        ctx.fillStyle = Math.random() > 0.5 ? '#a1a1aa' : '#52525b';
        ctx.fillRect(Math.random() * w, Math.random() * h, 5, 5);
      }
    }, maxAnisotropy),
    createProceduralTexture('Bois', (ctx, w, h) => {
      ctx.fillStyle = '#855836';
      ctx.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 3) {
        ctx.fillStyle = Math.random() > 0.5 ? 'rgba(60,30,10,0.25)' : 'rgba(180,120,70,0.15)';
        ctx.fillRect(0, y, w, 2);
      }
    }, maxAnisotropy),
  ];
}
