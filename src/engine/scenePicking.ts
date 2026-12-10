export interface PickableHierarchyNode {
  id: number;
  parentId?: number | null;
}

/**
 * Walks up parentId links (with a cycle guard) to find the top-level root GameObject ID.
 */
export function getHierarchyRootId(
  goId: number,
  gameObjects: ReadonlyArray<PickableHierarchyNode>
): number {
  const byId = new Map<number, PickableHierarchyNode>();
  for (const g of gameObjects) {
    byId.set(g.id, g);
  }

  let cur = byId.get(goId);
  if (!cur) return goId;

  const visited = new Set<number>([cur.id]);
  while (cur.parentId != null) {
    if (visited.has(cur.parentId)) break;
    const parent = byId.get(cur.parentId);
    if (!parent) break;
    visited.add(parent.id);
    cur = parent;
  }
  return cur.id;
}

/**
 * Resolves viewport click selection with Unity-style hierarchy drill-down:
 * - 1st click on any part of an unselected multi-part / separated object selects the whole root object.
 * - 2nd click (once the root or another partition in the same object is already selected) selects the specific clicked partition.
 */
export function resolveUnityClickSelectionId(params: {
  hitGoId: number;
  gameObjects: ReadonlyArray<PickableHierarchyNode>;
  selectedIds: readonly number[];
  selectedId: number | null;
  toggle?: boolean;
}): number {
  const { hitGoId, gameObjects, selectedIds, selectedId, toggle = false } = params;
  const byId = new Map<number, PickableHierarchyNode>();
  const childrenByParent = new Map<number, number[]>();

  for (const g of gameObjects) {
    byId.set(g.id, g);
    if (g.parentId != null) {
      const list = childrenByParent.get(g.parentId) ?? [];
      list.push(g.id);
      childrenByParent.set(g.parentId, list);
    }
  }

  if (!byId.has(hitGoId)) return hitGoId;

  const rootId = getHierarchyRootId(hitGoId, gameObjects);
  const hasChildren = (childrenByParent.get(rootId)?.length ?? 0) > 0;
  if (!hasChildren) {
    return hitGoId;
  }

  // Collect root + all descendant IDs in this hierarchy
  const subtreeIds = new Set<number>([rootId]);
  const stack = [rootId];
  while (stack.length > 0) {
    const id = stack.pop()!;
    const kids = childrenByParent.get(id);
    if (!kids) continue;
    for (const kid of kids) {
      if (!subtreeIds.has(kid)) {
        subtreeIds.add(kid);
        stack.push(kid);
      }
    }
  }

  const isHierarchySelected =
    selectedIds.some((id) => subtreeIds.has(id)) ||
    (selectedId !== null && subtreeIds.has(selectedId));

  if (toggle) {
    if (selectedIds.includes(hitGoId)) {
      return hitGoId;
    }
    return isHierarchySelected ? hitGoId : rootId;
  }

  if (!isHierarchySelected) {
    return rootId;
  }

  return hitGoId;
}
