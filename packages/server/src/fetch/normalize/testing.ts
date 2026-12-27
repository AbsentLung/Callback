import { type LocationNode, locationTree } from '../../db/seed/locationTree.js';
import type { LocationRow } from './locations.js';

// The seeded location tree as rows, with ids in depth-first order.
export function seededLocationRows(): LocationRow[] {
  const rows: LocationRow[] = [];
  const walk = (nodes: LocationNode[], parentId: number | null) => {
    for (const n of nodes) {
      const row = { id: rows.length + 1, name: n.name, kind: n.kind, parentId };
      rows.push(row);
      walk(n.children ?? [], row.id);
    }
  };
  walk(locationTree, null);
  return rows;
}

export function idOf(rows: LocationRow[], name: string): number {
  const row = rows.find((r) => r.name === name);
  if (!row) throw new Error(`no seeded location ${name}`);
  return row.id;
}
