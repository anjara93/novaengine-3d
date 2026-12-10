import test from 'node:test';
import assert from 'node:assert/strict';
import { getHierarchyRootId, resolveUnityClickSelectionId } from './scenePicking.ts';

test('getHierarchyRootId resolves top-level root and guards against cycles', () => {
  const nodes = [
    { id: 1, parentId: null },
    { id: 2, parentId: 1 },
    { id: 3, parentId: 2 },
    { id: 10, parentId: 11 },
    { id: 11, parentId: 10 },
  ];

  assert.equal(getHierarchyRootId(1, nodes), 1);
  assert.equal(getHierarchyRootId(3, nodes), 1);
  const cyc = getHierarchyRootId(10, nodes);
  assert.ok(cyc === 10 || cyc === 11);
});

test('resolveUnityClickSelectionId selects standalone objects directly', () => {
  const nodes = [
    { id: 1, parentId: null },
    { id: 2, parentId: null },
  ];

  assert.equal(
    resolveUnityClickSelectionId({
      hitGoId: 2,
      gameObjects: nodes,
      selectedIds: [1],
      selectedId: 1,
    }),
    2
  );
});

test('resolveUnityClickSelectionId uses Unity 1st-click root, 2nd-click partition flow', () => {
  const nodes = [
    { id: 10, parentId: null }, // Separated / multi-part root
    { id: 11, parentId: 10 },  // Partition 1
    { id: 12, parentId: 10 },  // SubGroup
    { id: 13, parentId: 12 },  // Nested Partition 2
    { id: 99, parentId: null }, // Terrain or other object
  ];

  // 1st click on Part 11 when Terrain 99 is selected -> selects whole root 10
  assert.equal(
    resolveUnityClickSelectionId({
      hitGoId: 11,
      gameObjects: nodes,
      selectedIds: [99],
      selectedId: 99,
    }),
    10
  );

  // 2nd click on Part 11 when Root 10 is already selected -> selects Part 11
  assert.equal(
    resolveUnityClickSelectionId({
      hitGoId: 11,
      gameObjects: nodes,
      selectedIds: [10],
      selectedId: 10,
    }),
    11
  );

  // Clicking nested Part 13 when Part 11 is selected -> switches directly to Part 13
  assert.equal(
    resolveUnityClickSelectionId({
      hitGoId: 13,
      gameObjects: nodes,
      selectedIds: [11],
      selectedId: 11,
    }),
    13
  );

  // Clicking nested Part 13 when nothing is selected -> 1st click selects Root 10
  assert.equal(
    resolveUnityClickSelectionId({
      hitGoId: 13,
      gameObjects: nodes,
      selectedIds: [],
      selectedId: null,
    }),
    10
  );

  // Ctrl+click on Part 11 when unselected adds Root 10; Ctrl+click when Part 11 selected toggles Part 11
  assert.equal(
    resolveUnityClickSelectionId({
      hitGoId: 11,
      gameObjects: nodes,
      selectedIds: [99],
      selectedId: 99,
      toggle: true,
    }),
    10
  );
  assert.equal(
    resolveUnityClickSelectionId({
      hitGoId: 11,
      gameObjects: nodes,
      selectedIds: [11],
      selectedId: 11,
      toggle: true,
    }),
    11
  );
});
