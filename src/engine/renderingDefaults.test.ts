import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  computeSkyDomeRadius,
  createDefaultVolumeProfileComponent,
  getActiveVolumeProfile,
} from './volumeProfile.ts';
import { pickDefaultTerrainBaseTexture } from './terrainSystem.ts';
import type { GameObjectData, TextureAsset } from '../types/engine.ts';

test('computeSkyDomeRadius always fits strictly inside camera near and far clip planes', () => {
  const cam500 = new THREE.PerspectiveCamera(115, 16 / 9, 0.2, 500);
  const r500 = computeSkyDomeRadius(cam500);
  assert.ok(r500 > cam500.near * 2 && r500 < cam500.far * 0.8, `Expected ${r500} inside (0.4, 400)`);

  const cam1000 = new THREE.PerspectiveCamera(120, 16 / 9, 0.1, 1000);
  const r1000 = computeSkyDomeRadius(cam1000);
  assert.ok(r1000 > cam1000.near * 2 && r1000 < cam1000.far * 0.8, `Expected ${r1000} inside (0.2, 800)`);

  const camShort = new THREE.PerspectiveCamera(90, 16 / 9, 0.5, 80);
  const rShort = computeSkyDomeRadius(camShort);
  assert.ok(rShort > camShort.near * 2 && rShort < camShort.far, `Expected ${rShort} inside (1, 80)`);
});

test('getActiveVolumeProfile resolves global and camera-local active profiles by priority', () => {
  const lowGlobal = createDefaultVolumeProfileComponent();
  lowGlobal.priority = 1;
  const highLocalCam = createDefaultVolumeProfileComponent();
  highLocalCam.isGlobal = false;
  highLocalCam.priority = 5;

  const objects: GameObjectData[] = [
    {
      id: 1,
      name: 'World',
      type: 'empty',
      object3D: new THREE.Group(),
      parentId: null,
      active: true,
      meta: {},
      components: [lowGlobal],
    },
    {
      id: 2,
      name: 'Main Camera',
      type: 'camera',
      object3D: new THREE.PerspectiveCamera(),
      parentId: null,
      active: true,
      meta: { isMain: true },
      components: [highLocalCam],
    },
  ];

  // Without camera id -> global wins
  assert.equal(getActiveVolumeProfile(objects)?.id, lowGlobal.id);
  // With active Play camera id -> higher-priority camera volume applies automatically
  assert.equal(getActiveVolumeProfile(objects, 2)?.id, highLocalCam.id);
});

test('pickDefaultTerrainBaseTexture picks Damier Prototype for Layer 0', () => {
  const dummyTex = new THREE.Texture();
  const textures: TextureAsset[] = [
    { id: 't0', name: 'Herbe', url: '', texture: dummyTex, folderId: null },
    { id: 't1', name: 'Terre & Roche', url: '', texture: dummyTex, folderId: null },
    { id: 't2', name: 'Damier Prototype', url: '', texture: dummyTex, folderId: null },
    { id: 't3', name: 'Pierre', url: '', texture: dummyTex, folderId: null },
  ];

  assert.equal(pickDefaultTerrainBaseTexture(textures)?.name, 'Damier Prototype');
});
