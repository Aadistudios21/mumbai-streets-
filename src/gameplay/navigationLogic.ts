import type { GeoRoad } from '../map/MapDataProvider';

export interface RoutePoint {
  x: number;
  z: number;
  roadName?: string;
}

export interface ComputedRoute {
  points: RoutePoint[];
  totalDistanceM: number;
  isHybridOffTile: boolean;
  destX: number;
  destZ: number;
  destLabel: string;
}

export type TurnManeuver =
  | 'straight'
  | 'slight_left'
  | 'left'
  | 'sharp_left'
  | 'slight_right'
  | 'right'
  | 'sharp_right'
  | 'arrive';

export interface TurnGuidance {
  maneuver: TurnManeuver;
  instruction: string;
  nextRoadName: string;
  distanceToTurnM: number;
  remainingDistanceM: number;
  etaSec: number;
  arrived: boolean;
}

const DRIVABLE_CLASSES = new Set([
  'motorway',
  'trunk',
  'primary',
  'secondary',
  'tertiary',
  'minor',
  'service',
]);

const CLASS_COST_WEIGHT: Record<string, number> = {
  motorway: 0.72,
  trunk: 0.78,
  primary: 0.82,
  secondary: 0.9,
  tertiary: 1.0,
  minor: 1.18,
  service: 1.35,
};

interface GraphEdge {
  to: number;
  distM: number;
  cost: number;
  roadName: string;
}

interface GraphNode {
  id: number;
  x: number;
  z: number;
  edges: GraphEdge[];
}

export interface RoadGraph {
  nodes: GraphNode[];
}

const SNAP_CELL_M = 12;

function nodeCellKey(cx: number, cz: number): string {
  return `${cx}:${cz}`;
}

/**
 * Builds a compact, bidirectional street routing graph from loaded OSM roads.
 * Snaps vertices within ~12m so slightly offset OSM segments form clean connected junctions.
 */
export function buildRoadGraph(roads: GeoRoad[]): RoadGraph {
  const nodes: GraphNode[] = [];
  const buckets = new Map<string, number[]>();

  const getOrCreateNode = (x: number, z: number): number => {
    const cx = Math.round(x / SNAP_CELL_M);
    const cz = Math.round(z / SNAP_CELL_M);
    let bestId = -1;
    let bestDSq = SNAP_CELL_M * SNAP_CELL_M;

    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const list = buckets.get(nodeCellKey(cx + dx, cz + dz));
        if (!list) continue;
        for (const id of list) {
          const n = nodes[id];
          const ddx = n.x - x;
          const ddz = n.z - z;
          const dSq = ddx * ddx + ddz * ddz;
          if (dSq < bestDSq) {
            bestDSq = dSq;
            bestId = id;
          }
        }
      }
    }

    if (bestId >= 0) return bestId;
    const id = nodes.length;
    nodes.push({ id, x, z, edges: [] });
    const k = nodeCellKey(cx, cz);
    const arr = buckets.get(k);
    if (arr) arr.push(id);
    else buckets.set(k, [id]);
    return id;
  };

  for (const road of roads) {
    if (!DRIVABLE_CLASSES.has(road.roadClass) || road.points.length < 2) continue;
    const weight = CLASS_COST_WEIGHT[road.roadClass] ?? 1.0;
    const displayByClass: Record<string, string> = {
      motorway: 'Expressway',
      trunk: 'Highway',
      primary: 'Main Road',
      secondary: 'Avenue',
      tertiary: 'Cross Road',
      minor: 'Street',
      service: 'Side Street',
    };
    const roadName = displayByClass[road.roadClass] ?? 'Road';

    // Sample endpoints and intermediate bends so long roads remain routable and curved
    let prevId = getOrCreateNode(road.points[0].x, road.points[0].z);
    for (let i = 1; i < road.points.length; i++) {
      const p = road.points[i];
      const nextId = getOrCreateNode(p.x, p.z);
      if (nextId === prevId) continue;
      const a = nodes[prevId];
      const b = nodes[nextId];
      const distM = Math.hypot(b.x - a.x, b.z - a.z);
      if (distM < 1) continue;
      const cost = distM * weight;
      a.edges.push({ to: nextId, distM, cost, roadName });
      b.edges.push({ to: prevId, distM, cost, roadName });
      prevId = nextId;
    }
  }

  return { nodes };
}

function findNearestNode(graph: RoadGraph, x: number, z: number, maxDistM = Infinity): number {
  let bestId = -1;
  let bestDSq = maxDistM * maxDistM;
  for (let i = 0; i < graph.nodes.length; i++) {
    const n = graph.nodes[i];
    if (n.edges.length === 0) continue;
    const dx = n.x - x;
    const dz = n.z - z;
    const dSq = dx * dx + dz * dz;
    if (dSq < bestDSq) {
      bestDSq = dSq;
      bestId = i;
    }
  }
  return bestId;
}

/**
 * Finds the shortest Google-Maps-style route along loaded roads from (startX, startZ)
 * to (destX, destZ). If the destination is outside currently loaded road tiles (or in an
 * unlinked island), returns a smooth hybrid route using the best loaded road corridor
 * heading toward the destination plus a direct final leg.
 */
export function findRoadRoute(
  graph: RoadGraph,
  startX: number,
  startZ: number,
  destX: number,
  destZ: number,
  destLabel = 'Destination',
): ComputedRoute {
  const directDist = Math.hypot(destX - startX, destZ - startZ);
  if (directDist < 12 || graph.nodes.length === 0) {
    return {
      points: [
        { x: startX, z: startZ },
        { x: destX, z: destZ, roadName: destLabel },
      ],
      totalDistanceM: directDist,
      isHybridOffTile: directDist >= 12,
      destX,
      destZ,
      destLabel,
    };
  }

  const startId = findNearestNode(graph, startX, startZ, 450);
  const goalId = findNearestNode(graph, destX, destZ, 350);

  if (startId < 0) {
    return {
      points: [
        { x: startX, z: startZ },
        { x: destX, z: destZ, roadName: destLabel },
      ],
      totalDistanceM: directDist,
      isHybridOffTile: true,
      destX,
      destZ,
      destLabel,
    };
  }

  // Run A* search (if goalId is unavailable, track the reachable node closest to destination)
  const nCount = graph.nodes.length;
  const gScore = new Float64Array(nCount);
  gScore.fill(Infinity);
  const cameFrom = new Int32Array(nCount);
  cameFrom.fill(-1);
  const cameRoad = new Array<string>(nCount).fill('');
  const closed = new Uint8Array(nCount);
  const inOpen = new Uint8Array(nCount);

  // Simple binary min-heap for crisp sub-millisecond routing across thousands of nodes
  const heapNode: number[] = [];
  const heapF: number[] = [];
  const pushHeap = (node: number, f: number) => {
    let idx = heapNode.length;
    heapNode.push(node);
    heapF.push(f);
    while (idx > 0) {
      const parent = (idx - 1) >> 1;
      if (heapF[parent] <= heapF[idx]) break;
      const tn = heapNode[parent];
      const tf = heapF[parent];
      heapNode[parent] = heapNode[idx];
      heapF[parent] = heapF[idx];
      heapNode[idx] = tn;
      heapF[idx] = tf;
      idx = parent;
    }
  };
  const popHeap = (): number => {
    const top = heapNode[0];
    const lastN = heapNode.pop()!;
    const lastF = heapF.pop()!;
    if (heapNode.length > 0) {
      heapNode[0] = lastN;
      heapF[0] = lastF;
      let idx = 0;
      const len = heapNode.length;
      while (true) {
        const l = idx * 2 + 1;
        const r = l + 1;
        let smallest = idx;
        if (l < len && heapF[l] < heapF[smallest]) smallest = l;
        if (r < len && heapF[r] < heapF[smallest]) smallest = r;
        if (smallest === idx) break;
        const tn = heapNode[idx];
        const tf = heapF[idx];
        heapNode[idx] = heapNode[smallest];
        heapF[idx] = heapF[smallest];
        heapNode[smallest] = tn;
        heapF[smallest] = tf;
        idx = smallest;
      }
    }
    return top;
  };

  const targetX = goalId >= 0 ? graph.nodes[goalId].x : destX;
  const targetZ = goalId >= 0 ? graph.nodes[goalId].z : destZ;
  const heuristicWeight = 0.72;

  gScore[startId] = 0;
  pushHeap(startId, Math.hypot(targetX - graph.nodes[startId].x, targetZ - graph.nodes[startId].z) * heuristicWeight);
  inOpen[startId] = 1;

  let closestId = startId;
  let closestDestDist = Math.hypot(destX - graph.nodes[startId].x, destZ - graph.nodes[startId].z);
  let reachedGoal = false;
  let iterations = 0;
  const maxIterations = Math.min(8000, nCount + 1200);

  while (heapNode.length > 0 && iterations++ < maxIterations) {
    const cur = popHeap();
    if (closed[cur]) continue;
    closed[cur] = 1;

    const curNode = graph.nodes[cur];
    const dToDest = Math.hypot(destX - curNode.x, destZ - curNode.z);
    if (dToDest < closestDestDist) {
      closestDestDist = dToDest;
      closestId = cur;
    }

    if (goalId >= 0 && cur === goalId) {
      reachedGoal = true;
      break;
    }

    for (const edge of curNode.edges) {
      if (closed[edge.to]) continue;
      const tentative = gScore[cur] + edge.cost;
      if (tentative < gScore[edge.to]) {
        gScore[edge.to] = tentative;
        cameFrom[edge.to] = cur;
        cameRoad[edge.to] = edge.roadName;
        const nb = graph.nodes[edge.to];
        const h = Math.hypot(targetX - nb.x, targetZ - nb.z) * heuristicWeight;
        pushHeap(edge.to, tentative + h);
        inOpen[edge.to] = 1;
      }
    }
  }

  const endNodeId = reachedGoal ? goalId : closestId;
  const chain: RoutePoint[] = [];
  let cursor = endNodeId;
  while (cursor >= 0) {
    const n = graph.nodes[cursor];
    chain.push({ x: n.x, z: n.z, roadName: cameRoad[cursor] || undefined });
    cursor = cameFrom[cursor];
  }
  chain.reverse();

  // Combine start -> road chain -> destination
  const points: RoutePoint[] = [];
  if (chain.length > 0) {
    if (Math.hypot(chain[0].x - startX, chain[0].z - startZ) > 3) {
      points.push({ x: startX, z: startZ, roadName: chain[0].roadName });
    }
    for (const pt of chain) {
      points.push(pt);
    }
  } else {
    points.push({ x: startX, z: startZ });
  }

  const last = points[points.length - 1];
  const tailDist = Math.hypot(destX - last.x, destZ - last.z);
  const isHybridOffTile = !reachedGoal && tailDist > 35;
  if (tailDist > 3) {
    points.push({ x: destX, z: destZ, roadName: destLabel });
  }

  let totalDistanceM = 0;
  for (let i = 1; i < points.length; i++) {
    totalDistanceM += Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z);
  }

  return {
    points,
    totalDistanceM,
    isHybridOffTile,
    destX,
    destZ,
    destLabel,
  };
}

/**
 * Computes Google-Maps-style turn-by-turn guidance from the player's current position along the route.
 */
export function computeTurnGuidance(
  route: ComputedRoute,
  playerX: number,
  playerZ: number,
  speedMs = 11,
): TurnGuidance {
  const distToDest = Math.hypot(route.destX - playerX, route.destZ - playerZ);
  if (distToDest <= 26 || route.points.length < 2) {
    return {
      maneuver: 'arrive',
      instruction: `Arrive at ${route.destLabel}`,
      nextRoadName: route.destLabel,
      distanceToTurnM: Math.round(distToDest),
      remainingDistanceM: Math.round(distToDest),
      etaSec: 0,
      arrived: true,
    };
  }

  // Find closest point along route polyline
  let bestSeg = 0;
  let bestT = 0;
  let bestDSq = Infinity;
  for (let i = 0; i < route.points.length - 1; i++) {
    const a = route.points[i];
    const b = route.points[i + 1];
    const vx = b.x - a.x;
    const vz = b.z - a.z;
    const lenSq = vx * vx + vz * vz;
    if (lenSq < 0.1) continue;
    const t = Math.max(0, Math.min(1, ((playerX - a.x) * vx + (playerZ - a.z) * vz) / lenSq));
    const px = a.x + vx * t;
    const pz = a.z + vz * t;
    const dSq = (playerX - px) * (playerX - px) + (playerZ - pz) * (playerZ - pz);
    if (dSq < bestDSq) {
      bestDSq = dSq;
      bestSeg = i;
      bestT = t;
    }
  }

  const segA = route.points[bestSeg];
  const segB = route.points[bestSeg + 1];
  const projX = segA.x + (segB.x - segA.x) * bestT;
  const projZ = segA.z + (segB.z - segA.z) * bestT;

  let remainingDistanceM = Math.hypot(segB.x - projX, segB.z - projZ);
  for (let i = bestSeg + 1; i < route.points.length - 1; i++) {
    remainingDistanceM += Math.hypot(
      route.points[i + 1].x - route.points[i].x,
      route.points[i + 1].z - route.points[i].z,
    );
  }

  // Look ahead for the next meaningful bend (> 28°)
  let distAlong = Math.hypot(segB.x - projX, segB.z - projZ);
  let maneuver: TurnManeuver = 'straight';
  let nextRoadName = segB.roadName || route.destLabel;
  let distanceToTurnM = remainingDistanceM;

  for (let i = bestSeg + 1; i < route.points.length - 1; i++) {
    const pPrev = route.points[i - 1];
    const pMid = route.points[i];
    const pNext = route.points[i + 1];

    const v1x = pMid.x - pPrev.x;
    const v1z = pMid.z - pPrev.z;
    const v2x = pNext.x - pMid.x;
    const v2z = pNext.z - pMid.z;
    const l1 = Math.hypot(v1x, v1z);
    const l2 = Math.hypot(v2x, v2z);
    if (l1 > 4 && l2 > 4) {
      const n1x = v1x / l1;
      const n1z = v1z / l1;
      const n2x = v2x / l2;
      const n2z = v2z / l2;
      const dot = Math.max(-1, Math.min(1, n1x * n2x + n1z * n2z));
      const angleDeg = (Math.acos(dot) * 180) / Math.PI;
      // Right-handed screen/world XZ cross product: y-up cross(v1, v2).y = v1.z * v2.x - v1.x * v2.z
      // Positive = turning LEFT (counter-clockwise looking down from +Y)
      const crossY = n1z * n2x - n1x * n2z;
      if (angleDeg >= 28) {
        if (angleDeg >= 115) {
          maneuver = crossY > 0 ? 'sharp_left' : 'sharp_right';
        } else if (angleDeg >= 52) {
          maneuver = crossY > 0 ? 'left' : 'right';
        } else {
          maneuver = crossY > 0 ? 'slight_left' : 'slight_right';
        }
        distanceToTurnM = distAlong;
        nextRoadName = pNext.roadName || pMid.roadName || route.destLabel;
        break;
      }
    }
    distAlong += Math.hypot(pNext.x - pMid.x, pNext.z - pMid.z);
  }

  const labelMap: Record<TurnManeuver, string> = {
    straight: `Continue toward ${nextRoadName}`,
    slight_left: `Keep left onto ${nextRoadName}`,
    left: `Turn left onto ${nextRoadName}`,
    sharp_left: `Sharp left onto ${nextRoadName}`,
    slight_right: `Keep right onto ${nextRoadName}`,
    right: `Turn right onto ${nextRoadName}`,
    sharp_right: `Sharp right onto ${nextRoadName}`,
    arrive: `Arrive at ${route.destLabel}`,
  };

  const effectiveSpeed = Math.max(4.5, Math.min(24, speedMs));
  return {
    maneuver,
    instruction: labelMap[maneuver],
    nextRoadName,
    distanceToTurnM: Math.round(distanceToTurnM),
    remainingDistanceM: Math.round(remainingDistanceM),
    etaSec: Math.max(1, Math.round(remainingDistanceM / effectiveSpeed)),
    arrived: false,
  };
}

export function formatEta(seconds: number): string {
  if (seconds <= 0) return 'Now';
  if (seconds < 60) return `${Math.max(5, Math.round(seconds / 5) * 5)} sec`;
  const mins = Math.round(seconds / 60);
  if (mins < 60) return `${mins} min`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${hrs} hr ${rem} min` : `${hrs} hr`;
}
