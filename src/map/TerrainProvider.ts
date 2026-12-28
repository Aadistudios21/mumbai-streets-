import { MAP_DATA_SOURCES, TERRAIN_TILE_ZOOM } from '../config/mapConfig';
import { CacheService } from '../services/CacheService';
import { latLonToMercatorNorm, latLonToTile } from './CoordinateSystem';

interface ElevationRaster {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

/**
 * Fetches & decodes AWS Mapzen/SRTM Terrarium elevation PNG tiles asynchronously
 * to report true geographical terrain altitude (meters above sea level) at any Mumbai coordinate.
 */
export class TerrainProvider {
  private readonly cache = new CacheService<ElevationRaster | null>(48);

  private decodeTerrariumMeters(r: number, g: number, b: number): number {
    return r * 256 + g + b / 256 - 32768;
  }

  async preloadElevationForLatLon(lat: number, lon: number): Promise<void> {
    const tile = latLonToTile(lat, lon, TERRAIN_TILE_ZOOM);
    const key = `${tile.z}/${tile.x}/${tile.y}`;
    await this.cache.getOrLoad(key, async () => {
      const url = MAP_DATA_SOURCES.elevationTerrariumTemplate
        .replace('{z}', String(tile.z))
        .replace('{x}', String(tile.x))
        .replace('{y}', String(tile.y));

      const res = await fetch(url);
      if (!res.ok) return null;
      const blob = await res.blob();
      const bitmap = await createImageBitmap(blob);
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        bitmap.close();
        return null;
      }
      ctx.drawImage(bitmap, 0, 0);
      bitmap.close();
      const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
      return { width: canvas.width, height: canvas.height, data: img.data };
    });
  }

  sampleElevationMeters(lat: number, lon: number): number {
    const tile = latLonToTile(lat, lon, TERRAIN_TILE_ZOOM);
    const key = `${tile.z}/${tile.x}/${tile.y}`;
    const raster = this.cache.get(key);
    if (!raster) {
      void this.preloadElevationForLatLon(lat, lon);
      return 3;
    }

    const { mx, my } = latLonToMercatorNorm(lat, lon);
    const n = 1 << TERRAIN_TILE_ZOOM;
    const fx = mx * n - tile.x;
    const fy = my * n - tile.y;
    const px = Math.max(0, Math.min(raster.width - 1, Math.floor(fx * raster.width)));
    const py = Math.max(0, Math.min(raster.height - 1, Math.floor(fy * raster.height)));
    const idx = (py * raster.width + px) * 4;
    const meters = this.decodeTerrariumMeters(
      raster.data[idx],
      raster.data[idx + 1],
      raster.data[idx + 2],
    );
    return Math.max(0, Math.round(meters));
  }
}
