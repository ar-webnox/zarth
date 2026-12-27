import type { Extent, PlaceKind } from "@/lib/geocoding/types";

/** Shapes of the files in /public/data/geo (see scripts/build-geodata.mjs). */

export type Ring = [number, number][];
export type PolygonRings = Ring[];

export type AreaGeometry =
  | { type: "Polygon"; coordinates: PolygonRings }
  | { type: "MultiPolygon"; coordinates: PolygonRings[] };

export interface CountryShape {
  id: string;
  name: string;
  /** Lower = more prominent (Natural Earth label rank). */
  labelRank: number;
  label: [lat: number, lon: number];
  polygons: PolygonRings[];
  /** Bounding box of each polygon, for fast point tests. */
  boxes: Extent[];
  /** Box of the largest polygon: what the camera should frame. */
  mainExtent: Extent;
}

export interface CountryInfo {
  name: string;
  official?: string;
  iso2?: string;
  iso3: string;
  continent: string;
  subregion?: string;
  population?: number;
  populationYear?: number;
  area?: number;
  capitals?: string[];
  capitalCoords?: [number, number];
  languages?: string[];
  currencies?: { code: string; name: string; symbol?: string }[];
  borders?: string[];
  landlocked?: boolean;
  tld?: string;
  calling?: string;
  flag?: string;
  demonym?: string;
  independent?: boolean;
  unMember?: boolean;
  type?: string;
}

export interface Countries {
  shapes: CountryShape[];
  byId: Map<string, CountryShape>;
  info: Record<string, CountryInfo>;
}

/** Layers that place markers or lines on the globe. */
export type ItemLayer = "capitals" | "cities" | "landmarks" | "mountains" | "rivers" | "lakes" | "islands" | "regions" | "waters";
export type LayerId = "borders" | "labels" | ItemLayer;

/** Any selectable feature on the globe, normalised from the different datasets. */
export interface GeoItem {
  id: string;
  layer: ItemLayer;
  name: string;
  /** Short type description, e.g. "Mountain range". */
  type: string;
  kind: PlaceKind;
  latitude: number;
  longitude: number;
  /** Lower = more important; decides at which altitude it appears. */
  rank: number;
  extent?: Extent;
  /** Ids of the countries it lies in or crosses. */
  countries: string[];
  population?: number;
  elevation?: number;
  description?: string;
  /** River courses or lake outlines, for highlighting. */
  lines?: [number, number][][];
}
