import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAP_TILE_ZOOM,
  MUMBAI_LANDMARKS,
  MUMBAI_ORIGIN,
  MUMBAI_RAIL_CORRIDORS,
} from '../config/mapConfig';
import { GeocodingService } from '../services/GeocodingService';
import { MapTileService } from '../services/MapTileService';
import {
  latLonToLocal,
  latLonToTile,
  localToLatLon,
  tileExtentToLocal,
} from './CoordinateSystem';
import { MapDataProvider } from './MapDataProvider';

test('WGS84 to local Cartesian projection preserves true Mumbai bearings, scale, and tile seams', () => {
  const originLocal = latLonToLocal(MUMBAI_ORIGIN.lat, MUMBAI_ORIGIN.lon);
  assert.ok(Math.abs(originLocal.x) < 1e-6 && Math.abs(originLocal.z) < 1e-6);

  for (const lm of MUMBAI_LANDMARKS) {
    const local = latLonToLocal(lm.lat, lm.lon);
    const back = localToLatLon(local.x, local.z);
    assert.ok(
      Math.abs(back.lat - lm.lat) < 1e-7 && Math.abs(back.lon - lm.lon) < 1e-7,
      `Round-trip precision failed for ${lm.name}`,
    );
  }

  const gateway = MUMBAI_LANDMARKS.find((l) => l.id === 'gateway_of_india')!;
  const gwPos = latLonToLocal(gateway.lat, gateway.lon);
  assert.ok(gwPos.z > 1050 && gwPos.z < 1220);
  assert.ok(gwPos.x > 180 && gwPos.x < 280);

  const csmt = MUMBAI_LANDMARKS.find((l) => l.id === 'csmt')!;
  const csmtPos = latLonToLocal(csmt.lat, csmt.lon);
  assert.ok(csmtPos.z < -750);

  const tile = latLonToTile(MUMBAI_ORIGIN.lat, MUMBAI_ORIGIN.lon, MAP_TILE_ZOOM);
  assert.equal(tile.x, 11506);
  assert.equal(tile.y, 7314);

  const seCornerPrev = tileExtentToLocal(MAP_TILE_ZOOM, 11505, 7313, 4096, 4096, 4096);
  const nwCornerNext = tileExtentToLocal(MAP_TILE_ZOOM, 11506, 7314, 0, 0, 4096);
  assert.ok(
    Math.hypot(seCornerPrev.x - nwCornerNext.x, seCornerPrev.z - nwCornerNext.z) < 1e-6,
  );
});

test('Railway corridors & GeocodingService cover real Greater Mumbai geography', () => {
  assert.equal(MUMBAI_RAIL_CORRIDORS.length, 2);
  for (const corridor of MUMBAI_RAIL_CORRIDORS) {
    assert.ok(corridor.waypoints.length >= 20);
    assert.ok(corridor.stations.length >= 5);
  }

  const geo = new GeocodingService();
  const dadar = geo.search('Dadar', []);
  assert.ok(dadar.some((r) => r.name.includes('Dadar')));

  const gpsRes = geo.search('19.0368, 72.8172', []);
  assert.equal(gpsRes.length, 1);
  assert.equal(gpsRes[0].kind, 'coordinates');
});

test('MapTileService + MapDataProvider decode live OpenStreetMap footprints and roads for Fort Mumbai', async () => {
  const service = new MapTileService();
  const provider = new MapDataProvider();

  const raw = await service.fetchAndDecodeTile({ z: 14, x: 11506, y: 7314 });
  assert.ok(raw.byteLength > 10000);
  assert.equal(service.hasCachedTile({ z: 14, x: 11506, y: 7314 }), true);

  const parsed = provider.parseVectorTile(raw.coord, raw.tile);
  assert.ok(parsed.buildings.length > 500);
  assert.ok(parsed.roads.length > 200);
  assert.ok(parsed.waterPolygons.length > 0);
  assert.ok(parsed.stats.osmHeightCount > 0 && parsed.stats.estimatedHeightCount >= 0);
});
