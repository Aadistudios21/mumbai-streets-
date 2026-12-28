import { useEffect, useRef } from 'react';
import type { MinimapSnapshot } from '../../engine/GameEngine';

interface MinimapProps {
  getSnapshot: () => MinimapSnapshot | null;
  areaName: string;
  onOpenMap?: () => void;
}

const MAP_SIZE = 168;
const VIEW_RANGE_M = 460;

export function Minimap({ getSnapshot, areaName, onOpenMap }: MinimapProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let timer = 0;
    const draw = () => {
      const canvas = canvasRef.current;
      const snap = getSnapshot();
      if (canvas && snap) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const half = MAP_SIZE / 2;
          const scale = half / VIEW_RANGE_M;

          ctx.fillStyle = '#0b1322';
          ctx.fillRect(0, 0, MAP_SIZE, MAP_SIZE);

          const toMap = (wx: number, wz: number) => ({
            mx: half + (wx - snap.playerX) * scale,
            my: half + (wz - snap.playerZ) * scale,
          });

          // Water bodies
          ctx.fillStyle = '#134e6f';
          for (const w of snap.waterPolygons) {
            if (w.outer.length < 3) continue;
            let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
            for (let i = 0; i < w.outer.length; i += Math.max(1, Math.floor(w.outer.length / 8))) {
              const pt = w.outer[i];
              if (pt.x < minX) minX = pt.x;
              if (pt.x > maxX) maxX = pt.x;
              if (pt.z < minZ) minZ = pt.z;
              if (pt.z > maxZ) maxZ = pt.z;
            }
            if (
              maxX < snap.playerX - VIEW_RANGE_M * 1.15 ||
              minX > snap.playerX + VIEW_RANGE_M * 1.15 ||
              maxZ < snap.playerZ - VIEW_RANGE_M * 1.15 ||
              minZ > snap.playerZ + VIEW_RANGE_M * 1.15
            ) {
              continue;
            }
            ctx.beginPath();
            for (let i = 0; i < w.outer.length; i++) {
              const p = toMap(w.outer[i].x, w.outer[i].z);
              if (i === 0) ctx.moveTo(p.mx, p.my);
              else ctx.lineTo(p.mx, p.my);
            }
            ctx.closePath();
            ctx.fill();
          }

          // Parks
          ctx.fillStyle = '#2d5a3b';
          for (const pk of snap.parkPolygons) {
            if (pk.outer.length < 3) continue;
            const p0 = pk.outer[0];
            if (
              Math.abs(p0.x - snap.playerX) > VIEW_RANGE_M * 1.5 &&
              Math.abs(p0.z - snap.playerZ) > VIEW_RANGE_M * 1.5
            ) {
              continue;
            }
            ctx.beginPath();
            for (let i = 0; i < pk.outer.length; i++) {
              const p = toMap(pk.outer[i].x, pk.outer[i].z);
              if (i === 0) ctx.moveTo(p.mx, p.my);
              else ctx.lineTo(p.mx, p.my);
            }
            ctx.closePath();
            ctx.fill();
          }

          // Real OSM roads & rails
          for (const r of snap.roads) {
            if (r.points.length < 2) continue;
            const p0 = r.points[0];
            const pLast = r.points[r.points.length - 1];
            const midX = (p0.x + pLast.x) * 0.5;
            const midZ = (p0.z + pLast.z) * 0.5;
            if (
              Math.abs(midX - snap.playerX) > VIEW_RANGE_M * 2 &&
              Math.abs(midZ - snap.playerZ) > VIEW_RANGE_M * 2
            ) {
              continue;
            }

            ctx.beginPath();
            for (let i = 0; i < r.points.length; i++) {
              const pt = toMap(r.points[i].x, r.points[i].z);
              if (i === 0) ctx.moveTo(pt.mx, pt.my);
              else ctx.lineTo(pt.mx, pt.my);
            }
            if (r.roadClass === 'rail') {
              ctx.strokeStyle = '#a855f7';
              ctx.lineWidth = 1.6;
            } else if (r.roadClass === 'primary' || r.roadClass === 'trunk' || r.roadClass === 'motorway') {
              ctx.strokeStyle = '#94a3b8';
              ctx.lineWidth = 2.0;
            } else {
              ctx.strokeStyle = '#475569';
              ctx.lineWidth = 1.0;
            }
            ctx.stroke();
          }

          // Active Google-Maps-style Navigation Route Polyline
          if (snap.routePoints && snap.routePoints.length >= 2) {
            ctx.save();
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.beginPath();
            for (let i = 0; i < snap.routePoints.length; i++) {
              const p = toMap(snap.routePoints[i].x, snap.routePoints[i].z);
              if (i === 0) ctx.moveTo(p.mx, p.my);
              else ctx.lineTo(p.mx, p.my);
            }
            ctx.strokeStyle = '#0c4a6e';
            ctx.lineWidth = 5.5;
            ctx.stroke();
            ctx.strokeStyle = '#38bdf8';
            ctx.lineWidth = 3.2;
            ctx.stroke();
            ctx.restore();
          }

          // Live road traffic signals (green / yellow / red dots)
          if (snap.trafficSignals && snap.trafficSignals.length > 0) {
            for (const sig of snap.trafficSignals) {
              const p = toMap(sig.x, sig.z);
              if (p.mx < -4 || p.mx > MAP_SIZE + 4 || p.my < -4 || p.my > MAP_SIZE + 4) continue;
              ctx.fillStyle =
                sig.axisA === 'green' ? '#22c55e' : sig.axisA === 'yellow' ? '#facc15' : '#ef4444';
              ctx.beginPath();
              ctx.arc(p.mx, p.my, 2.2, 0, Math.PI * 2);
              ctx.fill();
            }
          }

          // Parked drivable vehicles
          ctx.fillStyle = '#38bdf8';
          for (const v of snap.parkedVehicles) {
            const p = toMap(v.x, v.z);
            if (p.mx < -4 || p.mx > MAP_SIZE + 4 || p.my < -4 || p.my > MAP_SIZE + 4) continue;
            ctx.fillRect(p.mx - 2, p.my - 2, 4, 4);
          }

          // Chai / Repair Stops
          ctx.fillStyle = '#10b981';
          for (const rs of snap.repairStops) {
            const p = toMap(rs.x, rs.z);
            if (p.mx < -5 || p.mx > MAP_SIZE + 5 || p.my < -5 || p.my > MAP_SIZE + 5) continue;
            ctx.fillRect(p.mx - 2.5, p.my - 2.5, 5, 5);
          }

          // Nearby Golden Rupee Tokens
          ctx.fillStyle = '#fde047';
          for (const c of snap.coins) {
            const p = toMap(c.x, c.z);
            if (p.mx < -4 || p.mx > MAP_SIZE + 4 || p.my < -4 || p.my > MAP_SIZE + 4) continue;
            ctx.beginPath();
            ctx.arc(p.mx, p.my, 2.2, 0, Math.PI * 2);
            ctx.fill();
          }

          // Live Police Patrols & VIP Convoys
          for (const tv of snap.trafficVehicles) {
            if (!tv.isPolice && !tv.isConvoy) continue;
            const p = toMap(tv.x, tv.z);
            if (p.mx < -5 || p.mx > MAP_SIZE + 5 || p.my < -5 || p.my > MAP_SIZE + 5) continue;
            if (tv.isConvoy) {
              ctx.fillStyle = '#fbbf24';
              ctx.beginPath();
              ctx.arc(p.mx, p.my, 3.0, 0, Math.PI * 2);
              ctx.fill();
            } else {
              ctx.fillStyle = '#ef4444';
              ctx.beginPath();
              ctx.arc(p.mx - 1.2, p.my, 2.2, 0, Math.PI * 2);
              ctx.fill();
              ctx.fillStyle = '#3b82f6';
              ctx.beginPath();
              ctx.arc(p.mx + 1.2, p.my, 2.2, 0, Math.PI * 2);
              ctx.fill();
            }
          }

          // Moving Mumbai Local & Express trains
          for (const tr of snap.trains) {
            const p = toMap(tr.x, tr.z);
            if (p.mx < -6 || p.mx > MAP_SIZE + 6 || p.my < -6 || p.my > MAP_SIZE + 6) continue;
            ctx.fillStyle = tr.trainKind === 'local' ? '#c084fc' : '#ef4444';
            ctx.beginPath();
            ctx.arc(p.mx, p.my, 4.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 1;
            ctx.stroke();
          }

          // Active Mission Destination Waypoint (clamped to edge when beyond range)
          const rawTarget = toMap(snap.missionTargetX, snap.missionTargetZ);
          const dx = rawTarget.mx - half;
          const dy = rawTarget.my - half;
          const maxR = half - 10;
          const distPx = Math.hypot(dx, dy);
          const clampScale = distPx > maxR ? maxR / distPx : 1;
          const tx = half + dx * clampScale;
          const ty = half + dy * clampScale;

          ctx.fillStyle = '#fbbf24';
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(tx, ty - 6);
          ctx.lineTo(tx + 5, ty);
          ctx.lineTo(tx, ty + 6);
          ctx.lineTo(tx - 5, ty);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          // Player directional arrow at center
          ctx.save();
          ctx.translate(half, half);
          ctx.rotate(-snap.playerYawRad + Math.PI);
          ctx.fillStyle = '#f59e0b';
          ctx.beginPath();
          ctx.moveTo(0, -6);
          ctx.lineTo(4.5, 5);
          ctx.lineTo(0, 2.5);
          ctx.lineTo(-4.5, 5);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }
      timer = window.setTimeout(draw, 300);
    };

    draw();
    return () => clearTimeout(timer);
  }, [getSnapshot]);

  return (
    <button
      type="button"
      onClick={onOpenMap}
      title="Open Full Mumbai Map [M]"
      aria-label="Open Full Mumbai Map"
      className="pointer-events-auto block overflow-hidden rounded-lg border border-white/15 bg-[#0f172a]/92 text-left shadow-xl transition-colors hover:border-amber-400/60 cursor-pointer"
    >
      <div className="flex items-center justify-between gap-1 border-b border-white/10 px-1.5 lg:px-2.5 py-0.5 lg:py-1 text-[9px] lg:text-[10px] font-mono-num text-slate-300">
        <span className="truncate max-w-[76px] sm:max-w-[110px] lg:max-w-[100px] font-medium text-amber-300">
          {areaName}
        </span>
        <span className="hidden lg:inline text-slate-400">Map [M]</span>
      </div>
      <canvas
        ref={canvasRef}
        width={MAP_SIZE}
        height={MAP_SIZE}
        className="block h-[80px] w-[80px] sm:h-[112px] sm:w-[112px] [@media(max-height:500px)]:h-[74px] [@media(max-height:500px)]:w-[74px] lg:h-[168px] lg:w-[168px]"
      />
    </button>
  );
}
