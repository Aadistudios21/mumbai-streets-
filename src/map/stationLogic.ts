export type StationKind =
  | 'terminus_heritage' // CSMT UNESCO Gothic Revival
  | 'terminus_art_deco' // Churchgate Art Deco
  | 'major_junction' // Dadar WR/CR, Mumbai Central, Bandra, Byculla
  | 'suburban';

export interface StationSpec {
  name: string;
  shortCode: string;
  kind: StationKind;
  line: 'Western' | 'Central';
  /** Official Indian Railways total passenger platform count at this station/side. */
  platformCount: number;
  /** Starting platform number (1 normally; 8 on Dadar CR for continuous WR 1–7 / CR 8–14). */
  platformStartNumber: number;
  /** Preferred yard expansion side in station-local X when a major road hugs one side. */
  yardSideBias: 'both' | 'posX' | 'negX';
  platformLengthM: number;
  fullPlatformWidthM: number;
  slimPlatformWidthM: number;
  canopyLengthM: number;
  hasBufferStops: boolean;
  bufferEnd: 'south' | 'none';
  hasVaultedTrainShed: boolean;
  pillarColorHex: number;
  platformLabels: readonly [string, string];
  ledSampleText: readonly [string, string];
  subLabel: string;
}

export interface YardPlatformDeck {
  index: number;
  side: -1 | 1;
  centerX: number;
  widthM: number;
  lengthM: number;
  leftEdgeX: number;
  rightEdgeX: number;
  hasLeftTrack: boolean;
  hasRightTrack: boolean;
  /** Numbered Indian Railways platform faces served by this concrete deck (1 or 2). */
  faceLabels: string[];
  /** True for the two primary decks directly flanking the active animated train tracks. */
  isPrimary: boolean;
  /** True when the deck serves tracks on both left and right edges. */
  isIsland: boolean;
}

export interface StationYardLayout {
  decks: YardPlatformDeck[];
  /** Center X of every extra (static) railway bay track created between/outside decks. */
  extraTrackCentersX: number[];
  /** Total span of all decks in local X. */
  minX: number;
  maxX: number;
}

export interface PlatformSideLayout {
  side: -1 | 1;
  /** Exact inner coping edge X (keeps 0.25m boarding gap outside 3.1m wide coaches on -2.1 / +2.2 track centers) */
  innerEdgeX: number;
  widthM: number;
  centerX: number;
  outerEdgeX: number;
  safetyStripeX: number;
  signX: number;
  isSlimIsland: boolean;
  heightM: number;
  lengthM: number;
}

export const COACH_HALF_WIDTH_M = 1.55;
export const TRACK_CENTER_LEFT_M = -2.15;
export const TRACK_CENTER_RIGHT_M = 2.15;
export const BOARDING_GAP_M = 0.25;
/** Width of a static yard bay track slot between adjacent island platforms. */
export const EXTRA_TRACK_BAY_WIDTH_M = 3.45;
/** Standard double-sided island platform deck width for multi-platform stations. */
export const ISLAND_PLATFORM_WIDTH_M = 3.85;
/** Real Indian Railways high-level suburban platform height above rail top. */
export const PLATFORM_DECK_HEIGHT_M = 0.94;
/** Safe vertical clearance for station Foot-Over-Bridges above 25kV OHE catenary wires. */
export const FOB_DECK_Y_M = 7.55;

const STATION_META: Record<
  string,
  Partial<
    Pick<
      StationSpec,
      | 'shortCode'
      | 'kind'
      | 'subLabel'
      | 'platformCount'
      | 'platformStartNumber'
      | 'yardSideBias'
      | 'platformLabels'
      | 'ledSampleText'
    >
  >
> = {
  Churchgate: {
    shortCode: 'CCG',
    kind: 'terminus_art_deco',
    platformCount: 4,
    platformStartNumber: 1,
    yardSideBias: 'posX', // Expands west into the Churchgate rail yard, away from Maharshi Karve Rd
    subLabel: '4 PLATFORMS · WR HQ',
    platformLabels: ['PF 1', 'PF 2'],
    ledSampleText: ['BORIVALI 12-CAR FAST', 'VIRAR 15-CAR SLOW'],
  },
  'Marine Lines': {
    shortCode: 'MEL',
    kind: 'suburban',
    platformCount: 4,
    subLabel: '4 PLATFORMS · WR',
    platformLabels: ['PF 1', 'PF 2'],
    ledSampleText: ['CHURCHGATE SLOW', 'ANDHERI 12-CAR'],
  },
  'Charni Road': {
    shortCode: 'CYR',
    kind: 'suburban',
    platformCount: 4,
    subLabel: '4 PLATFORMS · WR',
    platformLabels: ['PF 1', 'PF 2'],
    ledSampleText: ['CHURCHGATE 12-CAR', 'BORIVALI SLOW'],
  },
  'Grant Road': {
    shortCode: 'GTR',
    kind: 'suburban',
    platformCount: 4,
    subLabel: '4 PLATFORMS · WR',
    platformLabels: ['PF 1', 'PF 2'],
    ledSampleText: ['CHURCHGATE SLOW', 'MALAD 12-CAR'],
  },
  'Mumbai Central': {
    shortCode: 'MMCT',
    kind: 'major_junction',
    platformCount: 9,
    subLabel: '9 PLATFORMS · WR TERMINUS',
    platformLabels: ['PF 1', 'PF 2'],
    ledSampleText: ['12951 RAJDHANI EXP', 'VIRAR 12-CAR FAST'],
  },
  Mahalaxmi: {
    shortCode: 'MX',
    kind: 'suburban',
    platformCount: 3,
    subLabel: '3 PLATFORMS · WR',
    platformLabels: ['PF 1', 'PF 2'],
    ledSampleText: ['CHURCHGATE SLOW', 'BANDRA 12-CAR'],
  },
  'Lower Parel': {
    shortCode: 'PL',
    kind: 'suburban',
    platformCount: 3,
    subLabel: '3 PLATFORMS · WR',
    platformLabels: ['PF 1', 'PF 2'],
    ledSampleText: ['CHURCHGATE 12-CAR', 'ANDHERI FAST'],
  },
  Prabhadevi: {
    shortCode: 'PBHD',
    kind: 'suburban',
    platformCount: 2,
    subLabel: '2 PLATFORMS · WR',
    platformLabels: ['PF 1', 'PF 2'],
    ledSampleText: ['CHURCHGATE SLOW', 'DADAR 12-CAR'],
  },
  'Dadar (WR)': {
    shortCode: 'DDR',
    kind: 'major_junction',
    platformCount: 7,
    platformStartNumber: 1,
    subLabel: 'PF 1–7 · WESTERN (14 TOTAL)',
    platformLabels: ['PF 1', 'PF 2'],
    ledSampleText: ['CHURCHGATE 12-CAR FAST', 'VIRAR 15-CAR FAST'],
  },
  'Matunga Road': {
    shortCode: 'MRU',
    kind: 'suburban',
    platformCount: 2,
    subLabel: '2 PLATFORMS · WR',
    platformLabels: ['PF 1', 'PF 2'],
    ledSampleText: ['CHURCHGATE SLOW', 'BORIVALI 12-CAR'],
  },
  'Mahim Junction': {
    shortCode: 'MM',
    kind: 'major_junction',
    platformCount: 6,
    subLabel: '6 PLATFORMS · WR & HARBOUR',
    platformLabels: ['PF 1', 'PF 2'],
    ledSampleText: ['CHURCHGATE SLOW', 'BANDRA · ANDHERI'],
  },
  Bandra: {
    shortCode: 'BA',
    kind: 'major_junction',
    platformCount: 7,
    subLabel: '7 PLATFORMS · WR & HARBOUR',
    platformLabels: ['PF 1', 'PF 2'],
    ledSampleText: ['CHURCHGATE 12-CAR FAST', 'BORIVALI 12-CAR AC'],
  },
  'CSMT Terminus': {
    shortCode: 'CSMT',
    kind: 'terminus_heritage',
    platformCount: 18,
    platformStartNumber: 1,
    subLabel: '18 PLATFORMS · UNESCO HERITAGE',
    platformLabels: ['PF 1', 'PF 2'],
    ledSampleText: ['12123 DECCAN QUEEN EXP', 'KALYAN 15-CAR FAST'],
  },
  Masjid: {
    shortCode: 'MSD',
    kind: 'suburban',
    platformCount: 4,
    subLabel: '4 PLATFORMS · CR & HARBOUR',
    platformLabels: ['PF 1', 'PF 2'],
    ledSampleText: ['CSMT 12-CAR SLOW', 'THANE 12-CAR SLOW'],
  },
  'Sandhurst Road': {
    shortCode: 'SNRD',
    kind: 'suburban',
    platformCount: 4,
    subLabel: '4 PLATFORMS · CR & HARBOUR',
    platformLabels: ['PF 1', 'PF 2'],
    ledSampleText: ['CSMT SLOW', 'KURLA 12-CAR'],
  },
  Byculla: {
    shortCode: 'BY',
    kind: 'major_junction',
    platformCount: 4,
    subLabel: '4 PLATFORMS · CR HERITAGE',
    platformLabels: ['PF 1', 'PF 2'],
    ledSampleText: ['CSMT 12-CAR FAST', 'KALYAN 12-CAR FAST'],
  },
  Chinchpokli: {
    shortCode: 'CHG',
    kind: 'suburban',
    platformCount: 2,
    subLabel: '2 PLATFORMS · CR',
    platformLabels: ['PF 1', 'PF 2'],
    ledSampleText: ['CSMT SLOW', 'THANE 12-CAR'],
  },
  'Currey Road': {
    shortCode: 'CRD',
    kind: 'suburban',
    platformCount: 2,
    subLabel: '2 PLATFORMS · CR',
    platformLabels: ['PF 1', 'PF 2'],
    ledSampleText: ['CSMT 12-CAR SLOW', 'GHATKOPAR SLOW'],
  },
  Parel: {
    shortCode: 'PR',
    kind: 'suburban',
    platformCount: 4,
    subLabel: '4 PLATFORMS · CR',
    platformLabels: ['PF 1', 'PF 2'],
    ledSampleText: ['CSMT 12-CAR', 'DOMBIVLI FAST'],
  },
  'Dadar (CR)': {
    shortCode: 'DR',
    kind: 'major_junction',
    platformCount: 7,
    platformStartNumber: 8, // Official 2023+ re-numbering: WR is 1–7, CR is 8–14 (14 total!)
    subLabel: 'PF 8–14 · CENTRAL (14 TOTAL)',
    platformLabels: ['PF 8', 'PF 9'],
    ledSampleText: ['CSMT 12-CAR FAST', 'KALYAN 15-CAR FAST'],
  },
  Matunga: {
    shortCode: 'MTN',
    kind: 'suburban',
    platformCount: 4,
    subLabel: '4 PLATFORMS · CR',
    platformLabels: ['PF 1', 'PF 2'],
    ledSampleText: ['CSMT SLOW', 'THANE 12-CAR'],
  },
  Sion: {
    shortCode: 'SIN',
    kind: 'major_junction',
    platformCount: 4,
    subLabel: '4 PLATFORMS · CR',
    platformLabels: ['PF 1', 'PF 2'],
    ledSampleText: ['CSMT 12-CAR SLOW', 'KURLA · THANE FAST'],
  },
};

export function getStationSpec(name: string, corridorId: string): StationSpec {
  const line: 'Western' | 'Central' = corridorId === 'western' ? 'Western' : 'Central';
  const meta = STATION_META[name];
  const kind: StationKind = meta?.kind ?? 'suburban';
  const isTerminus = kind === 'terminus_heritage' || kind === 'terminus_art_deco';
  const isMajor = isTerminus || kind === 'major_junction';
  const platformCount = meta?.platformCount ?? 2;
  const platformStartNumber = meta?.platformStartNumber ?? 1;

  return {
    name,
    shortCode: meta?.shortCode ?? name.slice(0, 3).toUpperCase(),
    kind,
    line,
    platformCount,
    platformStartNumber,
    yardSideBias: meta?.yardSideBias ?? 'both',
    platformLengthM: isTerminus ? 156 : isMajor ? 136 : 104,
    fullPlatformWidthM: isTerminus ? 4.4 : isMajor ? 4.2 : 4.0,
    slimPlatformWidthM: 2.65,
    canopyLengthM: isTerminus ? 138 : isMajor ? 114 : 84,
    hasBufferStops: isTerminus,
    bufferEnd: isTerminus ? 'south' : 'none',
    hasVaultedTrainShed: isTerminus || name === 'Byculla' || name === 'Bandra',
    pillarColorHex: line === 'Western' ? 0x0f766e : 0x7f1d1d,
    platformLabels: meta?.platformLabels ?? [`PF ${platformStartNumber}`, `PF ${platformStartNumber + 1}`],
    ledSampleText: meta?.ledSampleText ?? [
      line === 'Western' ? 'CHURCHGATE 12-CAR' : 'CSMT 12-CAR',
      line === 'Western' ? 'VIRAR 12-CAR' : 'KALYAN 12-CAR',
    ],
    subLabel: meta?.subLabel ?? (line === 'Western' ? 'WESTERN RAILWAY' : 'CENTRAL RAILWAY'),
  };
}

/**
 * Generates ALL real-world concrete platform decks & static track bays for a Mumbai station
 * so the sum of `faceLabels.length` across all decks equals `spec.platformCount` exactly
 * (e.g., 18 for CSMT, 7 WR + 7 CR = 14 for Dadar, 9 for Mumbai Central, 7 for Bandra, 4 for Churchgate).
 */
export function computeStationYardDecks(spec: StationSpec): StationYardLayout {
  const totalFaces = Math.max(2, spec.platformCount);
  const coreInnerLeftX = TRACK_CENTER_LEFT_M - COACH_HALF_WIDTH_M - BOARDING_GAP_M; // -3.90
  const coreInnerRightX = TRACK_CENTER_RIGHT_M + COACH_HALF_WIDTH_M + BOARDING_GAP_M; // +4.00

  // For stations with a road hugging negX (like Churchgate beside Maharshi Karve Rd),
  // keep the negX primary deck as a single-sided platform (1 face) and push extra platforms to posX!
  const negPrimaryMaxFaces = spec.yardSideBias === 'posX' ? 1 : 2;
  const posPrimaryMaxFaces = spec.yardSideBias === 'negX' ? 1 : 2;

  const extraNeededAfterCore = Math.max(0, totalFaces - (negPrimaryMaxFaces + posPrimaryMaxFaces));
  const extraDeckCount = Math.ceil(extraNeededAfterCore / 2);

  let extraNegCount = 0;
  let extraPosCount = 0;
  if (spec.yardSideBias === 'posX') {
    extraPosCount = extraDeckCount;
  } else if (spec.yardSideBias === 'negX') {
    extraNegCount = extraDeckCount;
  } else {
    extraPosCount = Math.ceil(extraDeckCount / 2);
    extraNegCount = Math.floor(extraDeckCount / 2);
  }

  const orderedSlots: Array<{ side: -1 | 1; orderFromCenter: number; isPrimary: boolean; maxFaces: number }> = [];
  for (let i = extraNegCount; i >= 1; i--) {
    orderedSlots.push({ side: -1, orderFromCenter: i, isPrimary: false, maxFaces: 2 });
  }
  orderedSlots.push({ side: -1, orderFromCenter: 0, isPrimary: true, maxFaces: negPrimaryMaxFaces });
  orderedSlots.push({ side: 1, orderFromCenter: 0, isPrimary: true, maxFaces: posPrimaryMaxFaces });
  for (let i = 1; i <= extraPosCount; i++) {
    orderedSlots.push({ side: 1, orderFromCenter: i, isPrimary: false, maxFaces: 2 });
  }

  // Assign 1 or 2 faces per deck so the sum ALWAYS equals totalFaces exactly
  const baseFaces = new Array<number>(orderedSlots.length).fill(1);
  let remaining = totalFaces - orderedSlots.length;
  const fillPriority = orderedSlots
    .map((s, idx) => ({ idx, order: s.orderFromCenter, maxFaces: s.maxFaces }))
    .sort((a, b) => a.order - b.order);
  for (const item of fillPriority) {
    if (remaining <= 0) break;
    if (item.maxFaces > 1) {
      baseFaces[item.idx] = 2;
      remaining--;
    }
  }

  const computedBySlotIndex = new Map<number, Omit<YardPlatformDeck, 'index' | 'faceLabels'>>();
  let cursorLeftOuterX = coreInnerLeftX;
  let cursorRightOuterX = coreInnerRightX;

  const primaryNegIdx = orderedSlots.findIndex((d) => d.side === -1 && d.isPrimary);
  for (let i = primaryNegIdx; i >= 0; i--) {
    const slot = orderedSlots[i];
    const isIsland = baseFaces[i] === 2;
    const widthM = slot.isPrimary
      ? isIsland
        ? ISLAND_PLATFORM_WIDTH_M
        : spec.fullPlatformWidthM
      : ISLAND_PLATFORM_WIDTH_M;
    const rightEdgeX = cursorLeftOuterX;
    const leftEdgeX = rightEdgeX - widthM;
    const hasLeftTrack = isIsland || i > 0;
    computedBySlotIndex.set(i, {
      side: -1,
      centerX: (leftEdgeX + rightEdgeX) * 0.5,
      widthM,
      lengthM: spec.platformLengthM,
      leftEdgeX,
      rightEdgeX,
      hasLeftTrack,
      hasRightTrack: true,
      isPrimary: slot.isPrimary,
      isIsland,
    });
    cursorLeftOuterX = leftEdgeX - EXTRA_TRACK_BAY_WIDTH_M;
  }

  const primaryPosIdx = orderedSlots.findIndex((d) => d.side === 1 && d.isPrimary);
  for (let i = primaryPosIdx; i < orderedSlots.length; i++) {
    const slot = orderedSlots[i];
    const isIsland = baseFaces[i] === 2;
    const widthM = slot.isPrimary
      ? isIsland
        ? ISLAND_PLATFORM_WIDTH_M
        : spec.fullPlatformWidthM
      : ISLAND_PLATFORM_WIDTH_M;
    const leftEdgeX = cursorRightOuterX;
    const rightEdgeX = leftEdgeX + widthM;
    const hasRightTrack = isIsland || i < orderedSlots.length - 1;
    computedBySlotIndex.set(i, {
      side: 1,
      centerX: (leftEdgeX + rightEdgeX) * 0.5,
      widthM,
      lengthM: spec.platformLengthM,
      leftEdgeX,
      rightEdgeX,
      hasLeftTrack: true,
      hasRightTrack,
      isPrimary: slot.isPrimary,
      isIsland,
    });
    cursorRightOuterX = rightEdgeX + EXTRA_TRACK_BAY_WIDTH_M;
  }

  let nextPf = spec.platformStartNumber;
  let minX = Infinity;
  let maxX = -Infinity;
  const decks: YardPlatformDeck[] = [];
  for (let i = 0; i < orderedSlots.length; i++) {
    const geom = computedBySlotIndex.get(i)!;
    const faceLabels: string[] = [];
    for (let f = 0; f < baseFaces[i]; f++) {
      faceLabels.push(`PF ${nextPf++}`);
    }
    minX = Math.min(minX, geom.leftEdgeX);
    maxX = Math.max(maxX, geom.rightEdgeX);
    decks.push({
      index: i,
      ...geom,
      faceLabels,
    });
  }

  // Place a static bay track cleanly in every gap between adjacent decks (skipping the core live running track pair)
  const extraTrackCentersX: number[] = [];
  for (let i = 0; i < decks.length - 1; i++) {
    const a = decks[i];
    const b = decks[i + 1];
    if (a.isPrimary && b.isPrimary) continue; // Live animated trains run here!
    extraTrackCentersX.push((a.rightEdgeX + b.leftEdgeX) * 0.5);
  }
  // If outermost deck is an island platform, add its outer bay track too
  if (decks[0]?.isIsland) {
    extraTrackCentersX.unshift(decks[0].leftEdgeX - EXTRA_TRACK_BAY_WIDTH_M * 0.5);
  }
  const lastDeck = decks[decks.length - 1];
  if (lastDeck?.isIsland) {
    extraTrackCentersX.push(lastDeck.rightEdgeX + EXTRA_TRACK_BAY_WIDTH_M * 0.5);
  }

  return {
    decks,
    extraTrackCentersX,
    minX,
    maxX,
  };
}

/**
 * Computes exact platform slab geometry aligned flush beside active corridor tracks.
 * When adjacent live OSM tracks run close to the outer side (CSMT/Dadar/Masjid yards),
 * returns an authentic narrow island platform instead of hiding the station!
 */
export function computePlatformSideLayout(
  side: -1 | 1,
  spec: StationSpec,
  hasAdjacentOuterTrack: boolean,
): PlatformSideLayout {
  const widthM = hasAdjacentOuterTrack ? spec.slimPlatformWidthM : spec.fullPlatformWidthM;
  const innerEdgeX =
    side < 0
      ? TRACK_CENTER_LEFT_M - COACH_HALF_WIDTH_M - BOARDING_GAP_M
      : TRACK_CENTER_RIGHT_M + COACH_HALF_WIDTH_M + BOARDING_GAP_M;
  const centerX = innerEdgeX + side * (widthM * 0.5);
  const outerEdgeX = innerEdgeX + side * widthM;
  const safetyStripeX = innerEdgeX + side * 0.22;
  const signX = innerEdgeX + side * Math.min(1.05, widthM * 0.36);

  return {
    side,
    innerEdgeX,
    widthM,
    centerX,
    outerEdgeX,
    safetyStripeX,
    signX,
    isSlimIsland: hasAdjacentOuterTrack,
    heightM: PLATFORM_DECK_HEIGHT_M,
    lengthM: spec.platformLengthM,
  };
}

export type PlatformPlacementMode = 'full' | 'slim' | 'hidden';

/**
 * Resolves whether a platform side renders at full width, narrows to a slim island
 * beside an adjacent track/road, or hides completely so concrete slabs NEVER overlap
 * live drivable roads, kerbs, or footpaths.
 */
export function resolvePlatformPlacementMode(opts: {
  hasAdjacentOuterTrack: boolean;
  fullOuterOverlapsRoad: boolean;
  slimOuterOverlapsRoad: boolean;
  innerOverlapsRoad: boolean;
}): PlatformPlacementMode {
  if (opts.innerOverlapsRoad || opts.slimOuterOverlapsRoad) {
    return 'hidden';
  }
  if (opts.hasAdjacentOuterTrack || opts.fullOuterOverlapsRoad) {
    return 'slim';
  }
  return 'full';
}

/**
 * Clamps a station's center arc position along the corridor so terminus platforms
 * extend cleanly along the tracks where full multi-coach trains actually stop.
 */
export function computeClampedStationCenterArc(
  rawArcDist: number,
  totalCorridorLengthM: number,
  platformLengthM: number,
): number {
  const half = platformLengthM * 0.5;
  const margin = 4;
  if (totalCorridorLengthM <= platformLengthM + margin * 2) {
    return totalCorridorLengthM * 0.5;
  }
  return Math.max(half + margin, Math.min(totalCorridorLengthM - half - margin, rawArcDist));
}

/** Computes longitudinal FOB placement(s) along the platform length. */
export function computeFobOffsetsZ(spec: StationSpec): number[] {
  if (spec.kind === 'terminus_heritage' || spec.kind === 'terminus_art_deco') {
    // Placed strictly north of the barrel-vault train shed so bridge decks never pierce the vault!
    return [spec.platformLengthM * 0.22];
  }
  if (spec.kind === 'major_junction') {
    return [-spec.platformLengthM * 0.24, spec.platformLengthM * 0.24];
  }
  return [0];
}
