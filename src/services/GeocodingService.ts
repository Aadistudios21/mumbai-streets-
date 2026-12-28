import { MUMBAI_LANDMARKS } from '../config/mapConfig';
import { localToLatLon } from '../map/CoordinateSystem';
import type { GeoLabelPoint } from '../map/MapDataProvider';

export interface SearchLocationResult {
  id: string;
  name: string;
  subtitle: string;
  lat: number;
  lon: number;
  kind: 'landmark' | 'station' | 'neighbourhood' | 'airport' | 'road' | 'coordinates';
}

const EXTRA_MUMBAI_PLACES: SearchLocationResult[] = [
  { id: 'colaba', name: 'Colaba Causeway', subtitle: 'Colaba · South Mumbai', lat: 18.9145, lon: 72.8303, kind: 'neighbourhood' },
  { id: 'flora_fountain', name: 'Flora Fountain (Hutatma Chowk)', subtitle: 'Fort · Heritage Core', lat: 18.9333, lon: 72.8318, kind: 'landmark' },
  { id: 'byculla', name: 'Byculla Zoo & Station', subtitle: 'Byculla · Central Mumbai', lat: 18.9765, lon: 72.8345, kind: 'station' },
  { id: 'mumbai_central', name: 'Mumbai Central Terminus', subtitle: 'Tardeo · Western Railway', lat: 18.9711, lon: 72.8191, kind: 'station' },
  { id: 'haji_ali', name: 'Haji Ali Dargah', subtitle: 'Worli · Arabian Sea Causeway', lat: 18.9827, lon: 72.8089, kind: 'landmark' },
  { id: 'lower_parel', name: 'Lower Parel Mill District', subtitle: 'Lower Parel · High-Rise Hub', lat: 18.9958, lon: 72.8300, kind: 'neighbourhood' },
  { id: 'worli_seaface', name: 'Worli Sea Face', subtitle: 'Worli · Coastal Promenade', lat: 19.0095, lon: 72.8147, kind: 'landmark' },
  { id: 'dharavi_bhangar', name: 'Dharavi Bhangar Wala (Scrap Depot)', subtitle: 'Dharavi · Recycling & Scrap Yard', lat: 19.04455, lon: 72.85802, kind: 'landmark' },
  { id: 'dharavi_fish_bazaar', name: 'Dharavi Fish Bazaar (Machhi Market)', subtitle: 'Dharavi · Fresh Fish Stalls', lat: 19.04425, lon: 72.85818, kind: 'landmark' },
  { id: 'dharavi_kirana', name: 'Shree Ganesh Kirana Store', subtitle: 'Dharavi · Provisions & Rations', lat: 19.04452, lon: 72.85838, kind: 'landmark' },
  { id: 'kumbharwada', name: 'Kumbharwada Pottery Yard', subtitle: 'Dharavi · Terracotta Kilns & Matkas', lat: 19.04422, lon: 72.85845, kind: 'neighbourhood' },
  { id: 'dadar_tilak_bridge', name: 'Tilak Bridge (Dadar ROB)', subtitle: 'Dadar · Railway Overbridge', lat: 19.0196, lon: 72.8428, kind: 'landmark' },
  { id: 'princess_street_flyover', name: 'Princess Street Flyover', subtitle: 'Marine Drive · Western Rail ROB', lat: 18.9442, lon: 72.8246, kind: 'landmark' },
  { id: 'carnac_sandhurst_rob', name: 'Carnac · Masjid Bunder ROB', subtitle: 'CSMT · Central Rail Yard Bridge', lat: 18.9487, lon: 72.8380, kind: 'landmark' },
  { id: 'jj_flyover', name: 'J.J. Flyover', subtitle: 'Crawford Market · Bhendi Bazaar', lat: 18.9524, lon: 72.8336, kind: 'landmark' },
  { id: 'kemps_corner_flyover', name: 'Kemps Corner Flyover', subtitle: 'Pedder Road · Junction Overpass', lat: 18.9631, lon: 72.8055, kind: 'landmark' },
  { id: 'bkc', name: 'Bandra Kurla Complex (BKC)', subtitle: 'Bandra East · Financial District', lat: 19.0653, lon: 72.8681, kind: 'neighbourhood' },
  { id: 'powai_lake', name: 'Powai Lake', subtitle: 'Powai · Eastern Suburbs', lat: 19.1246, lon: 72.9052, kind: 'landmark' },
  { id: 'andheri_west', name: 'Andheri Station', subtitle: 'Andheri · Western Suburbs', lat: 19.1197, lon: 72.8464, kind: 'station' },
];

export class GeocodingService {
  search(query: string, liveLabels: GeoLabelPoint[]): SearchLocationResult[] {
    const trimmed = query.trim();
    if (!trimmed) {
      return MUMBAI_LANDMARKS.map((lm) => ({
        id: lm.id,
        name: lm.name,
        subtitle: lm.district,
        lat: lm.lat,
        lon: lm.lon,
        kind: lm.category,
      }));
    }

    // 1. Direct "lat, lon" or "lat lon" coordinate parsing (e.g., "19.0178, 72.8432")
    const coordMatch = trimmed.match(/^(-?\d{1,2}(?:\.\d+)?)\s*[,\s]\s*(-?\d{1,3}(?:\.\d+)?)$/);
    if (coordMatch) {
      const lat = Number(coordMatch[1]);
      const lon = Number(coordMatch[2]);
      if (lat >= -85 && lat <= 85 && lon >= -180 && lon <= 180) {
        return [
          {
            id: `coords_${lat}_${lon}`,
            name: `GPS ${lat.toFixed(4)}° N, ${lon.toFixed(4)}° E`,
            subtitle: 'Teleport to Exact Geographical Coordinates',
            lat,
            lon,
            kind: 'coordinates',
          },
        ];
      }
    }

    const q = trimmed.toLowerCase();
    const results: SearchLocationResult[] = [];
    const seen = new Set<string>();

    for (const lm of MUMBAI_LANDMARKS) {
      if (lm.name.toLowerCase().includes(q) || lm.district.toLowerCase().includes(q)) {
        seen.add(lm.name.toLowerCase());
        results.push({
          id: lm.id,
          name: lm.name,
          subtitle: lm.district,
          lat: lm.lat,
          lon: lm.lon,
          kind: lm.category,
        });
      }
    }

    for (const extra of EXTRA_MUMBAI_PLACES) {
      if (
        !seen.has(extra.name.toLowerCase()) &&
        (extra.name.toLowerCase().includes(q) || extra.subtitle.toLowerCase().includes(q))
      ) {
        seen.add(extra.name.toLowerCase());
        results.push(extra);
      }
    }

    // 2. Search live loaded OpenStreetMap street & neighbourhood names
    for (const lbl of liveLabels) {
      const lower = lbl.name.toLowerCase();
      if (!seen.has(lower) && lower.includes(q)) {
        seen.add(lower);
        const gps = localToLatLon(lbl.position.x, lbl.position.z);
        results.push({
          id: `osm_${lbl.kind}_${lower}`,
          name: lbl.name,
          subtitle: lbl.kind === 'place' ? 'OSM Neighbourhood' : 'OSM Street / Road',
          lat: gps.lat,
          lon: gps.lon,
          kind: lbl.kind === 'place' ? 'neighbourhood' : 'road',
        });
        if (results.length >= 12) break;
      }
    }

    return results.slice(0, 12);
  }
}
