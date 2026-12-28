import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { MAP_DATA_SOURCES, type TileCoord } from '../config/mapConfig';
import { CacheService } from './CacheService';

export interface RawDecodedTile {
  coord: TileCoord;
  key: string;
  tile: VectorTile;
  byteLength: number;
  fetchedAtMs: number;
}

export class MapTileService {
  private readonly cache = new CacheService<RawDecodedTile>(128);
  private tileTemplatePromise: Promise<string> | null = null;
  private resolvedTemplate: string | null = null;

  static tileKey(coord: TileCoord): string {
    return `${coord.z}/${coord.x}/${coord.y}`;
  }

  async resolveTileTemplate(): Promise<string> {
    if (this.resolvedTemplate) return this.resolvedTemplate;
    if (this.tileTemplatePromise) return this.tileTemplatePromise;

    this.tileTemplatePromise = (async () => {
      try {
        const res = await fetch(MAP_DATA_SOURCES.openFreeMapTileJson, {
          headers: { Accept: 'application/json' },
        });
        if (res.ok) {
          const json = (await res.json()) as { tiles?: string[] };
          const first = json.tiles?.[0];
          if (first && first.includes('{z}') && first.includes('{x}') && first.includes('{y}')) {
            this.resolvedTemplate = first;
            return first;
          }
        }
      } catch {
        // Fallback cleanly to latest verified OpenFreeMap planet endpoint
      }
      this.resolvedTemplate = MAP_DATA_SOURCES.fallbackVectorTileTemplate;
      return this.resolvedTemplate;
    })();

    return this.tileTemplatePromise;
  }

  async fetchAndDecodeTile(coord: TileCoord): Promise<RawDecodedTile> {
    const key = MapTileService.tileKey(coord);
    return this.cache.getOrLoad(key, async () => {
      const template = await this.resolveTileTemplate();
      const url = template
        .replace('{z}', String(coord.z))
        .replace('{x}', String(coord.x))
        .replace('{y}', String(coord.y));

      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`OpenFreeMap tile ${key} failed with HTTP ${response.status}`);
      }

      const buffer = await response.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      // Use dynamic property lookup cleanly across ESM/CJS pbf v4 builds
      const reader = new (PbfReader as unknown as new (buf: Uint8Array) => never)(bytes);
      const tile = new VectorTile(reader);

      return {
        coord,
        key,
        tile,
        byteLength: bytes.byteLength,
        fetchedAtMs: Date.now(),
      };
    });
  }

  hasCachedTile(coord: TileCoord): boolean {
    return this.cache.has(MapTileService.tileKey(coord));
  }

  getCachedCount(): number {
    return this.cache.size;
  }
}
