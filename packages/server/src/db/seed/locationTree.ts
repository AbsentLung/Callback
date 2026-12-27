import type { locationKindEnum } from '../schema/enums.js';

export type LocationKind = (typeof locationKindEnum.enumValues)[number];
export type LocationNode = { name: string; kind: LocationKind; children?: LocationNode[] };

export const locationTree: LocationNode[] = [
  {
    name: 'North America',
    kind: 'region',
    children: [
      {
        name: 'United States',
        kind: 'country',
        children: [
          {
            name: 'New York',
            kind: 'state',
            children: [
              {
                name: 'New York City Area',
                kind: 'metro',
                children: [
                  {
                    name: 'New York City',
                    kind: 'city',
                    children: [
                      {
                        name: 'Manhattan',
                        kind: 'borough',
                        children: [
                          { name: 'SoHo', kind: 'neighborhood' },
                          { name: 'Chelsea', kind: 'neighborhood' },
                        ],
                      },
                      {
                        name: 'Brooklyn',
                        kind: 'borough',
                        children: [
                          { name: 'Williamsburg', kind: 'neighborhood' },
                          { name: 'Park Slope', kind: 'neighborhood' },
                        ],
                      },
                      { name: 'Queens', kind: 'borough' },
                    ],
                  },
                ],
              },
            ],
          },
          {
            name: 'California',
            kind: 'state',
            children: [{ name: 'San Francisco', kind: 'city' }],
          },
        ],
      },
    ],
  },
  {
    name: 'Europe',
    kind: 'region',
    children: [
      { name: 'United Kingdom', kind: 'country', children: [{ name: 'London', kind: 'city' }] },
      { name: 'Germany', kind: 'country', children: [{ name: 'Berlin', kind: 'city' }] },
      { name: 'France', kind: 'country', children: [{ name: 'Paris', kind: 'city' }] },
    ],
  },
];

export type AncestorRow = { ancestorId: number; descendantId: number; depth: number };

// Closure rows for one node: itself at depth 0, then each ancestor nearest-first.
export function ancestorRows(nodeId: number, ancestorIdsNearestFirst: number[]): AncestorRow[] {
  return [nodeId, ...ancestorIdsNearestFirst].map((ancestorId, depth) => ({
    ancestorId,
    descendantId: nodeId,
    depth,
  }));
}
