import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Compass,
  Crosshair,
  MapPin,
  Minus,
  Navigation,
  Plus,
  X,
} from 'lucide-react';
import {
  MUMBAI_LANDMARKS,
  MUMBAI_RAIL_CORRIDORS,
  type MumbaiLandmark,
} from '../../config/mapConfig';
import type { MinimapSnapshot } from '../../engine/GameEngine';
import { CHAI_REPAIR_STOPS } from '../../gameplay/MissionManager';
import { latLonToLocal, localToLatLon } from '../../map/CoordinateSystem';

interface WorldMapModalProps {
  getSnapshot: () => MinimapSnapshot | null;
  areaName: string;
  streetName: string;
  onTeleportToLandmark: (lm: MumbaiLandmark) => void;
  onTeleportToLatLon: (lat: number, lon: number) => void;
  onSetDestination: (lat: number, lon: number, label: string) => void;
  onClearDestination: () => void;
  activeRouteLabel: string | null;
  onClose: () => void;
}

interface SelectedPin {
  x: number;
  z: number;
  lat: number;
  lon: number;
  label: string;
  landmark?: MumbaiLandmark;
}

const LANDMARK_POINTS = MUMBAI_LANDMARKS.map((lm) => {
  const local = latLonToLocal(lm.lat, lm.lon);
  return { ...lm, wx: local.x, wz: local.z };
});

const CORRIDOR_PATHS = MUMBAI_RAIL_CORRIDORS.map((c) => ({
  id: c.id,
  name: c.name,
  pts: c.waypoints.map(([lat, lon]) => latLonToLocal(lat, lon)),
}));

const STATION_POINTS = MUMBAI_RAIL_CORRIDORS.flatMap((c) =>
  c.stations.map((s) => {
    const local = latLonToLocal(s.lat, s.lon);
    return {
      name: s.name,
      line: c.id,
      lat: s.lat,
      lon: s.lon,
      wx: local.x,
      wz: local.z,
    };
  }),
);

const REPAIR_POINTS = CHAI_REPAIR_STOPS.map((rs) => {
  const local = latLonToLocal(rs.lat, rs.lon);
  return { ...rs, wx: local.x, wz: local.z };
});

export function WorldMapModal({
  getSnapshot,
  areaName,
  streetName,
  onTeleportToLandmark,
  onTeleportToLatLon,
  onSetDestination,
  onClearDestination,
  activeRouteLabel,
  onClose,
}: WorldMapModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const initialSnap = getSnapshot();
  const viewRef = useRef({
    centerX: initialSnap?.playerX ?? 0,
    centerZ: initialSnap?.playerZ ?? 0,
    pxPerM: 0.24,
  });

  const dragRef = useRef<{
    active: boolean;
    movedPx: number;
    lastX: number;
    lastY: number;
  }>({ active: false, movedPx: 0, lastX: 0, lastY: 0 });
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchDistRef = useRef<number | null>(null);

  const [zoomPct, setZoomPct] = useState(24);
  const [cursorGps, setCursorGps] = useState<{ lat: number; lon: number } | null>(null);
  const [selectedPin, setSelectedPin] = useState<SelectedPin | null>(null);
  const [canvasSize, setCanvasSize] = useState({ w: 960, h: 600 });

  const selectedRef = useRef<SelectedPin | null>(null);
  selectedRef.current = selectedPin;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setCanvasSize({ w: Math.floor(rect.width), h: Math.floor(rect.height) });
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const screenToWorld = useCallback(
    (px: number, py: number) => {
      const { centerX, centerZ, pxPerM } = viewRef.current;
      return {
        wx: centerX + (px - canvasSize.w * 0.5) / pxPerM,
        wz: centerZ + (py - canvasSize.h * 0.5) / pxPerM,
      };
    },
    [canvasSize.w, canvasSize.h],
  );

  const zoomBy = useCallback((factor: number, anchorPx?: number, anchorPy?: number) => {
    const v = viewRef.current;
    const nextPxPerM = Math.max(0.032, Math.min(2.6, v.pxPerM * factor));
    if (anchorPx !== undefined && anchorPy !== undefined) {
      const beforeX = v.centerX + (anchorPx - canvasSize.w * 0.5) / v.pxPerM;
      const beforeZ = v.centerZ + (anchorPy - canvasSize.h * 0.5) / v.pxPerM;
      v.pxPerM = nextPxPerM;
      v.centerX = beforeX - (anchorPx - canvasSize.w * 0.5) / nextPxPerM;
      v.centerZ = beforeZ - (anchorPy - canvasSize.h * 0.5) / nextPxPerM;
    } else {
      v.pxPerM = nextPxPerM;
    }
    setZoomPct(Math.round(v.pxPerM * 100));
  }, [canvasSize.w, canvasSize.h]);

  const centerOnPlayer = useCallback(() => {
    const snap = getSnapshot();
    if (!snap) return;
    viewRef.current.centerX = snap.playerX;
    viewRef.current.centerZ = snap.playerZ;
    viewRef.current.pxPerM = Math.max(0.24, viewRef.current.pxPerM);
    setZoomPct(Math.round(viewRef.current.pxPerM * 100));
  }, [getSnapshot]);

  const drawMap = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvasSize.w;
    const h = canvasSize.h;
    if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
    }

    ctx.save();
    ctx.scale(dpr, dpr);

    // Base sea-chart background
    ctx.fillStyle = '#09111e';
    ctx.fillRect(0, 0, w, h);

    const { centerX, centerZ, pxPerM } = viewRef.current;
    const halfW = w * 0.5;
    const halfH = h * 0.5;
    const toScreen = (wx: number, wz: number) => ({
      sx: halfW + (wx - centerX) * pxPerM,
      sy: halfH + (wz - centerZ) * pxPerM,
    });

    // Subtle 1 km GIS grid
    const gridStepM = pxPerM < 0.08 ? 2000 : pxPerM < 0.35 ? 1000 : 250;
    const minWx = centerX - halfW / pxPerM;
    const maxWx = centerX + halfW / pxPerM;
    const minWz = centerZ - halfH / pxPerM;
    const maxWz = centerZ + halfH / pxPerM;

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.lineWidth = 1;
    const startGx = Math.floor(minWx / gridStepM) * gridStepM;
    for (let gx = startGx; gx <= maxWx; gx += gridStepM) {
      const sx = halfW + (gx - centerX) * pxPerM;
      ctx.beginPath();
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, h);
      ctx.stroke();
    }
    const startGz = Math.floor(minWz / gridStepM) * gridStepM;
    for (let gz = startGz; gz <= maxWz; gz += gridStepM) {
      const sy = halfH + (gz - centerZ) * pxPerM;
      ctx.beginPath();
      ctx.moveTo(0, sy);
      ctx.lineTo(w, sy);
      ctx.stroke();
    }

    const snap = getSnapshot();
    if (snap) {
      // Water polygons
      ctx.fillStyle = '#12496b';
      for (const water of snap.waterPolygons) {
        if (water.outer.length < 3) continue;
        ctx.beginPath();
        for (let i = 0; i < water.outer.length; i++) {
          const pt = toScreen(water.outer[i].x, water.outer[i].z);
          if (i === 0) ctx.moveTo(pt.sx, pt.sy);
          else ctx.lineTo(pt.sx, pt.sy);
        }
        ctx.closePath();
        ctx.fill();
      }

      // Parks & Maidans
      ctx.fillStyle = '#234f35';
      for (const pk of snap.parkPolygons) {
        if (pk.outer.length < 3) continue;
        ctx.beginPath();
        for (let i = 0; i < pk.outer.length; i++) {
          const pt = toScreen(pk.outer[i].x, pk.outer[i].z);
          if (i === 0) ctx.moveTo(pt.sx, pt.sy);
          else ctx.lineTo(pt.sx, pt.sy);
        }
        ctx.closePath();
        ctx.fill();
      }

      // Real OSM roads
      for (const r of snap.roads) {
        if (r.points.length < 2) continue;
        if (r.roadClass === 'minor' && pxPerM < 0.08) continue;
        if ((r.roadClass === 'service' || r.roadClass === 'path' || r.roadClass === 'track') && pxPerM < 0.16) {
          continue;
        }
        ctx.beginPath();
        for (let i = 0; i < r.points.length; i++) {
          const pt = toScreen(r.points[i].x, r.points[i].z);
          if (i === 0) ctx.moveTo(pt.sx, pt.sy);
          else ctx.lineTo(pt.sx, pt.sy);
        }
        if (r.roadClass === 'rail') {
          ctx.strokeStyle = '#a855f7';
          ctx.lineWidth = Math.max(1.4, Math.min(3.5, 2.5 * pxPerM + 1));
        } else if (r.roadClass === 'motorway' || r.roadClass === 'trunk') {
          ctx.strokeStyle = '#cbd5e1';
          ctx.lineWidth = Math.max(1.8, Math.min(6, 10 * pxPerM));
        } else if (r.roadClass === 'primary' || r.roadClass === 'secondary') {
          ctx.strokeStyle = '#94a3b8';
          ctx.lineWidth = Math.max(1.2, Math.min(4.5, 7 * pxPerM));
        } else {
          ctx.strokeStyle = '#475569';
          ctx.lineWidth = Math.max(0.8, Math.min(3, 4.5 * pxPerM));
        }
        ctx.stroke();
      }

      // Live Road Traffic Signals
      if (snap.trafficSignals && snap.trafficSignals.length > 0 && pxPerM >= 0.1) {
        for (const sig of snap.trafficSignals) {
          const pt = toScreen(sig.x, sig.z);
          if (pt.sx < -10 || pt.sx > w + 10 || pt.sy < -10 || pt.sy > h + 10) continue;
          ctx.fillStyle =
            sig.axisA === 'green' ? '#22c55e' : sig.axisA === 'yellow' ? '#facc15' : '#ef4444';
          ctx.strokeStyle = '#09111e';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(pt.sx, pt.sy, 3.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }

      // Active Google-Maps Navigation Route Polyline
      if (snap.routePoints && snap.routePoints.length >= 2) {
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        for (let i = 0; i < snap.routePoints.length; i++) {
          const pt = toScreen(snap.routePoints[i].x, snap.routePoints[i].z);
          if (i === 0) ctx.moveTo(pt.sx, pt.sy);
          else ctx.lineTo(pt.sx, pt.sy);
        }
        ctx.strokeStyle = '#0c4a6e';
        ctx.lineWidth = 7.5;
        ctx.stroke();
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 4.2;
        ctx.stroke();
        ctx.restore();

        const destPt = snap.routePoints[snap.routePoints.length - 1];
        const dp = toScreen(destPt.x, destPt.z);
        ctx.fillStyle = '#0ea5e9';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(dp.sx, dp.sy, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    // Mumbai Western & Central Railway Corridors (citywide overlay)
    for (const c of CORRIDOR_PATHS) {
      ctx.save();
      ctx.beginPath();
      for (let i = 0; i < c.pts.length; i++) {
        const pt = toScreen(c.pts[i].x, c.pts[i].z);
        if (i === 0) ctx.moveTo(pt.sx, pt.sy);
        else ctx.lineTo(pt.sx, pt.sy);
      }
      ctx.strokeStyle = c.id === 'western' ? 'rgba(192, 132, 252, 0.72)' : 'rgba(244, 114, 182, 0.72)';
      ctx.lineWidth = 2.2;
      ctx.setLineDash([6, 4]);
      ctx.stroke();
      ctx.restore();
    }

    // Screen-space label box registry so landmark, station & train names never pile on top of each other
    const placedLabels: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
    const canPlaceLabel = (x1: number, y1: number, x2: number, y2: number): boolean => {
      for (const b of placedLabels) {
        if (x1 < b.x2 && x2 > b.x1 && y1 < b.y2 && y2 > b.y1) return false;
      }
      placedLabels.push({ x1: x1 - 3, y1: y1 - 2, x2: x2 + 3, y2: y2 + 2 });
      return true;
    };

    const landmarkNamesLower = new Set(
      LANDMARK_POINTS.map((lm) => lm.name.toLowerCase().replace(/\s+station$/i, '').trim()),
    );

    // Draw all 22 real Western & Central Railway station pins now; labels are drawn after landmarks
    // to prioritize hubs and avoid double-labelling CSMT Terminus / Churchgate / overlapping names.
    const stationPins: Array<{ name: string; line: string; sx: number; sy: number }> = [];
    for (const st of STATION_POINTS) {
      const pt = toScreen(st.wx, st.wz);
      if (pt.sx < -40 || pt.sx > w + 40 || pt.sy < -20 || pt.sy > h + 20) continue;
      ctx.fillStyle = st.line === 'western' ? '#d8b4fe' : '#f9a8d4';
      ctx.beginPath();
      ctx.arc(pt.sx, pt.sy, pxPerM >= 0.14 ? 3.5 : 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#09111e';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      stationPins.push({ name: st.name, line: st.line, sx: pt.sx, sy: pt.sy });
    }

    // Chai & Repair Pit Stops
    for (const rs of REPAIR_POINTS) {
      const pt = toScreen(rs.wx, rs.wz);
      if (pt.sx < -20 || pt.sx > w + 20 || pt.sy < -20 || pt.sy > h + 20) continue;
      ctx.fillStyle = '#10b981';
      ctx.strokeStyle = '#09111e';
      ctx.lineWidth = 1.2;
      ctx.fillRect(pt.sx - 3.5, pt.sy - 3.5, 7, 7);
      ctx.strokeRect(pt.sx - 3.5, pt.sy - 3.5, 7, 7);
    }

    if (snap) {
      // Parked fleet cars
      ctx.fillStyle = '#38bdf8';
      for (const v of snap.parkedVehicles) {
        const pt = toScreen(v.x, v.z);
        if (pt.sx < -10 || pt.sx > w + 10 || pt.sy < -10 || pt.sy > h + 10) continue;
        ctx.fillRect(pt.sx - 2.5, pt.sy - 2.5, 5, 5);
      }

      // Live Road Traffic (highlight Police Patrols & Politician Convoys)
      for (const t of snap.trafficVehicles) {
        const pt = toScreen(t.x, t.z);
        if (pt.sx < -10 || pt.sx > w + 10 || pt.sy < -10 || pt.sy > h + 10) continue;
        if (t.isConvoy) {
          ctx.fillStyle = '#fbbf24';
          ctx.beginPath();
          ctx.arc(pt.sx, pt.sy, 4.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 1.2;
          ctx.stroke();
        } else if (t.isPolice) {
          ctx.fillStyle = '#ef4444';
          ctx.beginPath();
          ctx.arc(pt.sx - 1.5, pt.sy, 3.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#3b82f6';
          ctx.beginPath();
          ctx.arc(pt.sx + 1.5, pt.sy, 3.2, 0, Math.PI * 2);
          ctx.fill();
        } else if (pxPerM >= 0.14) {
          ctx.fillStyle = 'rgba(226, 232, 240, 0.7)';
          ctx.fillRect(pt.sx - 1.5, pt.sy - 1.5, 3, 3);
        }
      }

      // Active Mumbai Local & Express Trains
      ctx.font = '600 10px ui-sans-serif, system-ui, sans-serif';
      for (const tr of snap.trains) {
        const pt = toScreen(tr.x, tr.z);
        if (pt.sx < -40 || pt.sx > w + 40 || pt.sy < -40 || pt.sy > h + 40) continue;
        ctx.fillStyle = tr.trainKind === 'local' ? '#c084fc' : '#ef4444';
        ctx.beginPath();
        ctx.arc(pt.sx, pt.sy, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        if (pxPerM >= 0.1) {
          ctx.fillStyle = '#f8fafc';
          ctx.fillText(tr.name, pt.sx + 8, pt.sy + 3);
        }
      }

      // Mission Destination Waypoint
      const mt = toScreen(snap.missionTargetX, snap.missionTargetZ);
      ctx.fillStyle = '#fbbf24';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(mt.sx, mt.sy - 9);
      ctx.lineTo(mt.sx + 7, mt.sy);
      ctx.lineTo(mt.sx, mt.sy + 9);
      ctx.lineTo(mt.sx - 7, mt.sy);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Mumbai Landmarks (pins always visible, labels collision-culled so Flora Fountain / Horniman stay crisp)
    ctx.font = '600 11px ui-sans-serif, system-ui, sans-serif';
    for (const lm of LANDMARK_POINTS) {
      const pt = toScreen(lm.wx, lm.wz);
      if (pt.sx < -60 || pt.sx > w + 60 || pt.sy < -40 || pt.sy > h + 40) continue;
      const pinColor =
        lm.category === 'station'
          ? '#c084fc'
          : lm.category === 'airport'
            ? '#38bdf8'
            : lm.category === 'neighbourhood'
              ? '#34d399'
              : '#fbbf24';
      ctx.fillStyle = pinColor;
      ctx.beginPath();
      ctx.arc(pt.sx, pt.sy, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#09111e';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      const textW = ctx.measureText(lm.name).width;
      const lx1 = pt.sx + 7;
      const ly1 = pt.sy - 8;
      if (canPlaceLabel(lx1, ly1, lx1 + textW + 8, ly1 + 16)) {
        ctx.fillStyle = 'rgba(9, 17, 30, 0.85)';
        ctx.fillRect(lx1, ly1, textW + 8, 16);
        ctx.fillStyle = '#f8fafc';
        ctx.fillText(lm.name, pt.sx + 11, pt.sy + 3);
      }
    }

    // Secondary rail station labels (skip duplicates matching landmark hub names & cull overlaps)
    if (pxPerM >= 0.18) {
      ctx.font = '600 10px ui-sans-serif, system-ui, sans-serif';
      for (const st of stationPins) {
        const cleanSt = st.name.toLowerCase().replace(/\s+station$/i, '').trim();
        if (landmarkNamesLower.has(cleanSt)) continue;
        const tw = ctx.measureText(st.name).width;
        const sx1 = st.sx + 5;
        const sy1 = st.sy - 6;
        if (canPlaceLabel(sx1, sy1, sx1 + tw + 6, sy1 + 12)) {
          ctx.fillStyle = 'rgba(9, 17, 30, 0.78)';
          ctx.fillRect(sx1, sy1, tw + 6, 12);
          ctx.fillStyle = st.line === 'western' ? '#e9d5ff' : '#fbcfe8';
          ctx.fillText(st.name, st.sx + 8, st.sy + 3);
        }
      }
    }

    // User-clicked pin
    const sel = selectedRef.current;
    if (sel) {
      const pt = toScreen(sel.x, sel.z);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(pt.sx, pt.sy, 11, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(pt.sx, pt.sy, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Player Heading Marker
    if (snap) {
      const pl = toScreen(snap.playerX, snap.playerZ);
      ctx.save();
      ctx.translate(pl.sx, pl.sy);
      ctx.rotate(-snap.playerYawRad + Math.PI);
      ctx.fillStyle = '#f59e0b';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(0, -10);
      ctx.lineTo(7, 8);
      ctx.lineTo(0, 4);
      ctx.lineTo(-7, 8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }, [canvasSize.w, canvasSize.h, getSnapshot]);

  useEffect(() => {
    drawMap();
    const id = window.setInterval(drawMap, 160);
    return () => clearInterval(id);
  }, [drawMap]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events
    }
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 1) {
      pinchDistRef.current = null;
      dragRef.current = {
        active: true,
        movedPx: 0,
        lastX: e.clientX,
        lastY: e.clientY,
      };
    } else if (pointersRef.current.size === 2) {
      dragRef.current.active = false;
      const pts = Array.from(pointersRef.current.values());
      pinchDistRef.current = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const wPos = screenToWorld(px, py);
    setCursorGps(localToLatLon(wPos.wx, wPos.wz));

    if (pointersRef.current.has(e.pointerId)) {
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (pointersRef.current.size === 2) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const midX = (pts[0].x + pts[1].x) * 0.5 - rect.left;
      const midY = (pts[0].y + pts[1].y) * 0.5 - rect.top;
      if (pinchDistRef.current !== null && pinchDistRef.current > 10 && dist > 10) {
        zoomBy(dist / pinchDistRef.current, midX, midY);
        drawMap();
      }
      pinchDistRef.current = dist;
      return;
    }

    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.lastX;
    const dy = e.clientY - dragRef.current.lastY;
    dragRef.current.movedPx += Math.hypot(dx, dy);
    dragRef.current.lastX = e.clientX;
    dragRef.current.lastY = e.clientY;

    viewRef.current.centerX -= dx / viewRef.current.pxPerM;
    viewRef.current.centerZ -= dy / viewRef.current.pxPerM;
    drawMap();
  };

  const selectAtScreenPoint = (px: number, py: number, instantTeleport: boolean) => {
    const { centerX, centerZ, pxPerM } = viewRef.current;
    const halfW = canvasSize.w * 0.5;
    const halfH = canvasSize.h * 0.5;

    // Snap to nearby Mumbai landmark within 16px if clicked directly on pin
    let matchedLm: (typeof LANDMARK_POINTS)[number] | undefined;
    let bestPx = 16;
    for (const lm of LANDMARK_POINTS) {
      const sx = halfW + (lm.wx - centerX) * pxPerM;
      const sy = halfH + (lm.wz - centerZ) * pxPerM;
      const d = Math.hypot(sx - px, sy - py);
      if (d < bestPx) {
        bestPx = d;
        matchedLm = lm;
      }
    }

    if (matchedLm) {
      if (instantTeleport) {
        onTeleportToLandmark(matchedLm);
        onClose();
        return;
      }
      setSelectedPin({
        x: matchedLm.wx,
        z: matchedLm.wz,
        lat: matchedLm.lat,
        lon: matchedLm.lon,
        label: matchedLm.name,
        landmark: matchedLm,
      });
    } else {
      // Check clickable railway stations (all 22 Western & Central stops)
      let matchedStation: (typeof STATION_POINTS)[number] | undefined;
      let bestStPx = 14;
      for (const st of STATION_POINTS) {
        const sx = halfW + (st.wx - centerX) * pxPerM;
        const sy = halfH + (st.wz - centerZ) * pxPerM;
        const d = Math.hypot(sx - px, sy - py);
        if (d < bestStPx) {
          bestStPx = d;
          matchedStation = st;
        }
      }
      if (matchedStation) {
        if (instantTeleport) {
          onTeleportToLatLon(matchedStation.lat, matchedStation.lon);
          onClose();
          return;
        }
        setSelectedPin({
          x: matchedStation.wx,
          z: matchedStation.wz,
          lat: matchedStation.lat,
          lon: matchedStation.lon,
          label: `${matchedStation.name} (${matchedStation.line === 'western' ? 'WR' : 'CR'})`,
        });
        drawMap();
        return;
      }

      const { wx, wz } = screenToWorld(px, py);
      const gps = localToLatLon(wx, wz);
      if (instantTeleport) {
        onTeleportToLatLon(gps.lat, gps.lon);
        onClose();
        return;
      }
      setSelectedPin({
        x: wx,
        z: wz,
        lat: gps.lat,
        lon: gps.lon,
        label: 'Custom Map Waypoint',
      });
    }
    drawMap();
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) {
      pinchDistRef.current = null;
    }
    if (!dragRef.current.active) return;
    const moved = dragRef.current.movedPx;
    dragRef.current.active = false;
    if (moved < 6) {
      const rect = e.currentTarget.getBoundingClientRect();
      selectAtScreenPoint(e.clientX - rect.left, e.clientY - rect.top, false);
    }
  };

  const handlePointerCancel = (e: React.PointerEvent<HTMLCanvasElement>) => {
    pointersRef.current.delete(e.pointerId);
    pinchDistRef.current = null;
    dragRef.current.active = false;
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    selectAtScreenPoint(e.clientX - rect.left, e.clientY - rect.top, true);
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const factor = e.deltaY < 0 ? 1.22 : 1 / 1.22;
    zoomBy(factor, e.clientX - rect.left, e.clientY - rect.top);
    drawMap();
  };

  const triggerSelectedTeleport = () => {
    if (!selectedPin) return;
    if (selectedPin.landmark) {
      onTeleportToLandmark(selectedPin.landmark);
    } else {
      onTeleportToLatLon(selectedPin.lat, selectedPin.lon);
    }
    onClose();
  };

  const triggerSelectedNavigate = () => {
    if (!selectedPin) return;
    onSetDestination(selectedPin.lat, selectedPin.lon, selectedPin.label);
    onClose();
  };

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-black/85 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Mumbai Interactive Map"
    >
      <div className="flex h-full w-full max-w-[1400px] flex-col overflow-hidden rounded-none sm:rounded-xl border-0 sm:border border-white/15 bg-[#0a111f] text-slate-100 shadow-2xl">
        {/* Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3 border-b border-white/10 bg-[#0f172a] px-3 sm:px-4 py-2 sm:py-3">
          <div className="flex items-center gap-3">
            <Compass className="h-5 w-5 text-amber-400" />
            <div>
              <h2 className="font-display text-lg font-bold tracking-wide text-amber-400 leading-none">
                MUMBAI INTERACTIVE MAP
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                {areaName} · {streetName}
                {cursorGps
                  ? ` · Cursor ${cursorGps.lat.toFixed(4)}° N, ${cursorGps.lon.toFixed(4)}° E`
                  : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-slate-900 px-1.5 py-1 text-xs font-mono-num">
              <button
                type="button"
                onClick={() => {
                  zoomBy(1 / 1.35);
                  drawMap();
                }}
                className="rounded p-1 text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
                title="Zoom Out"
                aria-label="Zoom Out"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <span className="min-w-[48px] text-center text-slate-200">{zoomPct}%</span>
              <button
                type="button"
                onClick={() => {
                  zoomBy(1.35);
                  drawMap();
                }}
                className="rounded p-1 text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
                title="Zoom In"
                aria-label="Zoom In"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                centerOnPlayer();
                drawMap();
              }}
              className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 cursor-pointer"
            >
              <Crosshair className="h-3.5 w-3.5 text-amber-400" />
              <span>Player</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-600 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
              <span>Close [M]</span>
            </button>
          </div>
        </div>

        {/* Mobile Horizontal Landmark Strip */}
        <div className="flex md:hidden items-center gap-1.5 overflow-x-auto border-b border-white/10 bg-[#0f172a]/95 px-2.5 py-2">
          {LANDMARK_POINTS.map((lm) => (
            <button
              key={lm.id}
              type="button"
              onClick={() => {
                viewRef.current.centerX = lm.wx;
                viewRef.current.centerZ = lm.wz;
                viewRef.current.pxPerM = Math.max(0.26, viewRef.current.pxPerM);
                setZoomPct(Math.round(viewRef.current.pxPerM * 100));
                setSelectedPin({
                  x: lm.wx,
                  z: lm.wz,
                  lat: lm.lat,
                  lon: lm.lon,
                  label: lm.name,
                  landmark: lm,
                });
                drawMap();
              }}
              className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-medium whitespace-nowrap border transition-colors ${
                selectedPin?.landmark?.id === lm.id
                  ? 'border-amber-400 bg-amber-500 text-slate-950 font-semibold'
                  : 'border-white/10 bg-slate-800 text-slate-200'
              }`}
            >
              {lm.name}
            </button>
          ))}
        </div>

        {/* Body: Interactive Canvas + Quick Landmark Index */}
        <div className="flex min-h-0 flex-1">
          <div ref={containerRef} className="relative flex-1 bg-[#09111e]">
            <canvas
              ref={canvasRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerCancel}
              onDoubleClick={handleDoubleClick}
              onWheel={handleWheel}
              className="touch-none block h-full w-full cursor-grab active:cursor-grabbing"
            />
            <div className="pointer-events-none absolute left-2 top-2 sm:left-3 sm:top-3 rounded-md border border-white/10 bg-[#0f172a]/92 px-2.5 py-1 text-[10px] sm:text-[11px] text-slate-300 shadow">
              <span className="hidden sm:inline">
                Drag to pan · Scroll to zoom · Click to mark · Double-click to fast travel
              </span>
              <span className="sm:hidden">
                Drag · Pinch zoom · Tap mark · Double-tap travel
              </span>
            </div>
          </div>

          <aside className="hidden w-64 shrink-0 flex-col border-l border-white/10 bg-[#0f172a] md:flex">
            <div className="border-b border-white/10 px-3 py-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
              Mumbai Hubs ({MUMBAI_LANDMARKS.length})
            </div>
            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {LANDMARK_POINTS.map((lm) => (
                <button
                  key={lm.id}
                  type="button"
                  onClick={() => {
                    viewRef.current.centerX = lm.wx;
                    viewRef.current.centerZ = lm.wz;
                    viewRef.current.pxPerM = Math.max(0.26, viewRef.current.pxPerM);
                    setZoomPct(Math.round(viewRef.current.pxPerM * 100));
                    setSelectedPin({
                      x: lm.wx,
                      z: lm.wz,
                      lat: lm.lat,
                      lon: lm.lon,
                      label: lm.name,
                      landmark: lm,
                    });
                    drawMap();
                  }}
                  onDoubleClick={() => {
                    onTeleportToLandmark(lm);
                    onClose();
                  }}
                  className={`flex w-full items-start gap-2 rounded-md px-2.5 py-2 text-left text-xs transition-colors cursor-pointer ${
                    selectedPin?.landmark?.id === lm.id
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-400/40'
                      : 'text-slate-200 hover:bg-slate-800'
                  }`}
                >
                  <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                  <div className="min-w-0">
                    <div className="truncate font-medium">{lm.name}</div>
                    <div className="truncate text-[10px] text-slate-400">{lm.district}</div>
                  </div>
                </button>
              ))}
            </div>
          </aside>
        </div>

        {/* Footer: Legend + Fast Travel Action */}
        <div
          className="flex flex-wrap items-center justify-between gap-2 sm:gap-3 border-t border-white/10 bg-[#0f172a] px-3 sm:px-4 py-2 sm:py-2.5 text-xs"
          style={{ paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))' }}
        >
          <div className="hidden sm:flex flex-wrap items-center gap-4 text-[11px] text-slate-300">
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-full bg-amber-400" />
              Player & Landmarks
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-full bg-purple-400" />
              22 Rail Stations & Trains
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-sm bg-emerald-500" />
              Chai & Repair
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-full bg-rose-500" />
              Police Patrol
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-full bg-yellow-400" />
              VIP Convoy & Mission
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-full bg-green-500" />
              Traffic Signals
            </span>
          </div>

          <div className="flex w-full sm:w-auto items-center justify-between sm:justify-end gap-2 sm:gap-2.5">
            {activeRouteLabel && !selectedPin && (
              <button
                type="button"
                onClick={() => {
                  onClearDestination();
                  drawMap();
                }}
                className="flex items-center gap-1.5 rounded-lg border border-sky-400/50 bg-sky-950/70 px-3 py-1.5 text-xs font-medium text-sky-200 hover:bg-sky-900 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
                <span>Clear Route ({activeRouteLabel})</span>
              </button>
            )}
            {selectedPin ? (
              <>
                <span className="truncate font-mono-num text-[11px] sm:text-xs text-slate-300">
                  <strong className="text-sky-300 font-sans mr-1.5">{selectedPin.label}</strong>
                  <span className="hidden sm:inline">
                    {selectedPin.lat.toFixed(4)}° N · {selectedPin.lon.toFixed(4)}° E
                  </span>
                </span>
                <button
                  type="button"
                  onClick={triggerSelectedNavigate}
                  className="shrink-0 flex items-center gap-1.5 rounded-lg bg-sky-500 px-3.5 sm:px-4 py-1.5 font-semibold text-slate-950 hover:bg-sky-400 cursor-pointer"
                >
                  <Navigation className="h-3.5 w-3.5" />
                  <span>Navigate</span>
                </button>
                <button
                  type="button"
                  onClick={triggerSelectedTeleport}
                  className="shrink-0 flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 sm:px-3.5 py-1.5 font-semibold text-slate-950 hover:bg-amber-400 cursor-pointer"
                >
                  <span>Fast Travel</span>
                </button>
              </>
            ) : (
              <span className="text-[11px] sm:text-xs text-slate-400">
                Click any street, station, or landmark to Navigate or Fast Travel
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
