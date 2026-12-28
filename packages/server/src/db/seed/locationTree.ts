import type { locationKindEnum } from '../schema/enums.js';

export type LocationKind = (typeof locationKindEnum.enumValues)[number];
// geonameId ties a hand-made row to its GeoNames place, so the GeoNames import (geonames.ts) reuses
// it instead of adding a second copy. NYC stays hand-made: GeoNames has its boroughs as separate
// PPLA2 cities and its neighborhoods (PPLX) with no parent city.
export type LocationNode = { name: string; kind: LocationKind; geonameId?: number; children?: LocationNode[] };

export const locationTree: LocationNode[] = [
  {
    name: 'North America',
    kind: 'region',
    children: [
      {
        name: 'United States',
        kind: 'country',
        geonameId: 6252001,
        children: [
          {
            name: 'New York',
            kind: 'state',
            geonameId: 5128638,
            children: [
              {
                name: 'New York City Area',
                kind: 'metro',
                children: [
                  {
                    name: 'New York City',
                    kind: 'city',
                    geonameId: 5128581,
                    children: [
                      {
                        name: 'Manhattan',
                        kind: 'borough',
                        geonameId: 5125771,
                        children: [
                          { name: 'SoHo', kind: 'neighborhood' },
                          { name: 'Chelsea', kind: 'neighborhood' },
                        ],
                      },
                      {
                        name: 'Brooklyn',
                        kind: 'borough',
                        geonameId: 5110302,
                        children: [
                          { name: 'Williamsburg', kind: 'neighborhood', geonameId: 5144580 },
                          { name: 'Park Slope', kind: 'neighborhood', geonameId: 5130561 },
                        ],
                      },
                      { name: 'Queens', kind: 'borough', geonameId: 5133273 },
                      { name: 'The Bronx', kind: 'borough', geonameId: 5110266 },
                      { name: 'Staten Island', kind: 'borough', geonameId: 5139568 },
                    ],
                  },
                ],
              },
            ],
          },
          {
            name: 'California',
            kind: 'state',
            geonameId: 5332921,
            children: [{ name: 'San Francisco', kind: 'city', geonameId: 5391959 }],
          },
        ],
      },
    ],
  },
  {
    name: 'Europe',
    kind: 'region',
    children: [
      { name: 'United Kingdom', kind: 'country', geonameId: 2635167, children: [{ name: 'London', kind: 'city', geonameId: 2643743 }] },
      { name: 'Germany', kind: 'country', geonameId: 2921044, children: [{ name: 'Berlin', kind: 'city', geonameId: 2950159 }] },
      { name: 'France', kind: 'country', geonameId: 3017382, children: [{ name: 'Paris', kind: 'city', geonameId: 2988507 }] },
    ],
  },
  // The other GeoNames continents; their countries come from the GeoNames import.
  { name: 'South America', kind: 'region' },
  { name: 'Asia', kind: 'region' },
  { name: 'Africa', kind: 'region' },
  { name: 'Oceania', kind: 'region' },
  { name: 'Antarctica', kind: 'region' },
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
