import * as THREE from 'three';
import { latLonToLocal } from '../map/CoordinateSystem';
import type { GeoRoad } from '../map/MapDataProvider';
import {
  buildRoadGraph,
  computeTurnGuidance,
  findRoadRoute,
  type ComputedRoute,
  type RoadGraph,
  type TurnGuidance,
} from './navigationLogic';

export interface ActiveNavigationState {
  active: boolean;
  destLabel: string;
  destLat: number;
  destLon: number;
  destX: number;
  destZ: number;
  isHybridOffTile: boolean;
  guidance: TurnGuidance | null;
}

/**
 * Google-Maps-style in-game navigation manager.
 * Renders a crisp glowing blue 3D road ribbon + animated directional chevrons on the street
 * leading anywhere in Mumbai, plus a destination pin beacon.
 */
export class NavigationManager {
  readonly rootGroup = new THREE.Group();

  private readonly routeGroup = new THREE.Group();
  private readonly pinGroup = new THREE.Group();
  private readonly pinRing: THREE.Mesh;
  private readonly pinPillar: THREE.Mesh;
  private readonly pinDiamond: THREE.Mesh;
  private readonly ribbonMat: THREE.MeshBasicMaterial;
  private readonly ribbonTexture: THREE.CanvasTexture;
  private ribbonMesh: THREE.Mesh | null = null;
  private ribbonBorderMesh: THREE.Mesh | null = null;
  private readonly borderMat: THREE.MeshBasicMaterial;

  private graph: RoadGraph | null = null;
  private cachedRoadCount = -1;
  private activeRoute: ComputedRoute | null = null;
  private destLat = 0;
  private destLon = 0;
  private lastBuildX = Infinity;
  private lastBuildZ = Infinity;
  private animTime = 0;

  constructor() {
    this.rootGroup.name = 'mumbai-google-nav-route';
    this.rootGroup.add(this.routeGroup);

    // Procedural repeating chevron texture for animated Google-Maps route ribbon
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#0ea5e9';
      ctx.fillRect(0, 0, 128, 128);
      // Soft center brightness
      const grad = ctx.createLinearGradient(0, 0, 128, 0);
      grad.addColorStop(0, '#0284c7');
      grad.addColorStop(0.5, '#38bdf8');
      grad.addColorStop(1, '#0284c7');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 128, 128);
      // Crisp white forward chevron arrows
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.lineWidth = 14;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(26, 92);
      ctx.lineTo(64, 38);
      ctx.lineTo(102, 92);
      ctx.stroke();
    }

    this.ribbonTexture = new THREE.CanvasTexture(canvas);
    this.ribbonTexture.colorSpace = THREE.SRGBColorSpace;
    this.ribbonTexture.wrapS = THREE.ClampToEdgeWrapping;
    this.ribbonTexture.wrapT = THREE.RepeatWrapping;

    this.ribbonMat = new THREE.MeshBasicMaterial({
      map: this.ribbonTexture,
      transparent: true,
      opacity: 0.86,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });

    this.borderMat = new THREE.MeshBasicMaterial({
      color: 0x0c4a6e,
      transparent: true,
      opacity: 0.62,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });

    // Destination Google-Maps-style pulsing cyan-blue beacon
    const ringGeo = new THREE.RingGeometry(3.8, 5.4, 32);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.pinRing = new THREE.Mesh(ringGeo, ringMat);
    this.pinRing.position.y = 0.25;

    const pillarGeo = new THREE.CylinderGeometry(1.15, 2.0, 95, 16, 1, true);
    const pillarMat = new THREE.MeshBasicMaterial({
      color: 0x0ea5e9,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.pinPillar = new THREE.Mesh(pillarGeo, pillarMat);
    this.pinPillar.position.y = 47.5;

    const diamondGeo = new THREE.OctahedronGeometry(2.1, 0);
    const diamondMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.75,
      roughness: 0.2,
      metalness: 0.35,
    });
    this.pinDiamond = new THREE.Mesh(diamondGeo, diamondMat);
    this.pinDiamond.position.y = 9.5;

    this.pinGroup.add(this.pinRing, this.pinPillar, this.pinDiamond);
    this.pinGroup.visible = false;
    this.rootGroup.add(this.pinGroup);
  }

  private ensureGraph(roads: GeoRoad[]): RoadGraph {
    if (!this.graph || roads.length !== this.cachedRoadCount) {
      this.graph = buildRoadGraph(roads);
      this.cachedRoadCount = roads.length;
    }
    return this.graph;
  }

  setDestination(
    lat: number,
    lon: number,
    label: string,
    playerX: number,
    playerZ: number,
    roads: GeoRoad[],
  ): ComputedRoute {
    const pos = latLonToLocal(lat, lon);
    this.destLat = lat;
    this.destLon = lon;
    this.lastBuildX = playerX;
    this.lastBuildZ = playerZ;

    const graph = this.ensureGraph(roads);
    this.activeRoute = findRoadRoute(graph, playerX, playerZ, pos.x, pos.z, label);
    this.pinGroup.position.set(pos.x, 0, pos.z);
    this.pinGroup.visible = true;
    this.rebuildRibbonMesh();
    return this.activeRoute;
  }

  clearDestination(): void {
    this.activeRoute = null;
    this.pinGroup.visible = false;
    this.disposeRibbonMeshes();
  }

  hasActiveRoute(): boolean {
    return this.activeRoute !== null;
  }

  getActiveRoute(): ComputedRoute | null {
    return this.activeRoute;
  }

  private disposeRibbonMeshes(): void {
    if (this.ribbonMesh) {
      this.routeGroup.remove(this.ribbonMesh);
      this.ribbonMesh.geometry.dispose();
      this.ribbonMesh = null;
    }
    if (this.ribbonBorderMesh) {
      this.routeGroup.remove(this.ribbonBorderMesh);
      this.ribbonBorderMesh.geometry.dispose();
      this.ribbonBorderMesh = null;
    }
  }

  private buildStripGeometry(halfWidthM: number, yOffsetM: number): THREE.BufferGeometry | null {
    if (!this.activeRoute || this.activeRoute.points.length < 2) return null;

    // Limit rendered 3D ribbon length to ~1400m from route start for crisp visuals & low vertex cost
    const pts = this.activeRoute.points;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    let cumDist = 0;

    const maxDrawPts = Math.min(pts.length, 160);
    for (let i = 0; i < maxDrawPts; i++) {
      const curr = pts[i];
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(pts.length - 1, i + 1)];

      if (i > 0) {
        cumDist += Math.hypot(curr.x - prev.x, curr.z - prev.z);
      }

      let tx = next.x - prev.x;
      let tz = next.z - prev.z;
      const len = Math.hypot(tx, tz) || 1;
      tx /= len;
      tz /= len;
      const nx = -tz * halfWidthM;
      const nz = tx * halfWidthM;

      positions.push(curr.x + nx, yOffsetM, curr.z + nz);
      positions.push(curr.x - nx, yOffsetM, curr.z - nz);

      const vCoord = cumDist / 6.0;
      uvs.push(0, vCoord);
      uvs.push(1, vCoord);

      if (i > 0) {
        const base = (i - 1) * 2;
        indices.push(base, base + 2, base + 1);
        indices.push(base + 1, base + 2, base + 3);
      }
      if (cumDist > 1600) break;
    }

    if (indices.length === 0) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  private rebuildRibbonMesh(): void {
    this.disposeRibbonMeshes();
    const borderGeo = this.buildStripGeometry(1.18, 0.16);
    const coreGeo = this.buildStripGeometry(0.86, 0.19);
    if (borderGeo) {
      this.ribbonBorderMesh = new THREE.Mesh(borderGeo, this.borderMat);
      this.ribbonBorderMesh.renderOrder = 2;
      this.routeGroup.add(this.ribbonBorderMesh);
    }
    if (coreGeo) {
      this.ribbonMesh = new THREE.Mesh(coreGeo, this.ribbonMat);
      this.ribbonMesh.renderOrder = 3;
      this.routeGroup.add(this.ribbonMesh);
    }
  }

  update(
    dt: number,
    playerX: number,
    playerZ: number,
    playerSpeedMs: number,
    roads: GeoRoad[],
    onArrived?: (label: string) => void,
  ): ActiveNavigationState {
    if (!this.activeRoute) {
      return {
        active: false,
        destLabel: '',
        destLat: 0,
        destLon: 0,
        destX: 0,
        destZ: 0,
        isHybridOffTile: false,
        guidance: null,
      };
    }

    this.animTime += dt;
    // Scroll white chevrons smoothly forward toward destination
    this.ribbonTexture.offset.y -= dt * 1.15;

    const pulse = 1 + Math.sin(this.animTime * 3.6) * 0.14;
    this.pinRing.scale.set(pulse, 1, pulse);
    this.pinDiamond.rotation.y += dt * 1.8;
    this.pinDiamond.position.y = 9.5 + Math.sin(this.animTime * 2.5) * 0.9;

    const guidance = computeTurnGuidance(this.activeRoute, playerX, playerZ, Math.max(8, playerSpeedMs));
    if (guidance.arrived) {
      const label = this.activeRoute.destLabel;
      this.clearDestination();
      onArrived?.(label);
      return {
        active: false,
        destLabel: label,
        destLat: this.destLat,
        destLon: this.destLon,
        destX: 0,
        destZ: 0,
        isHybridOffTile: false,
        guidance,
      };
    }

    // Re-route cleanly when new road tiles load or the player drives significantly off-path
    const movedSinceBuild = Math.hypot(playerX - this.lastBuildX, playerZ - this.lastBuildZ);
    const tileChanged = roads.length !== this.cachedRoadCount && movedSinceBuild > 18;
    if (tileChanged || movedSinceBuild > 65) {
      const graph = this.ensureGraph(roads);
      this.activeRoute = findRoadRoute(
        graph,
        playerX,
        playerZ,
        this.activeRoute.destX,
        this.activeRoute.destZ,
        this.activeRoute.destLabel,
      );
      this.lastBuildX = playerX;
      this.lastBuildZ = playerZ;
      this.rebuildRibbonMesh();
    }

    return {
      active: true,
      destLabel: this.activeRoute.destLabel,
      destLat: this.destLat,
      destLon: this.destLon,
      destX: this.activeRoute.destX,
      destZ: this.activeRoute.destZ,
      isHybridOffTile: this.activeRoute.isHybridOffTile,
      guidance,
    };
  }

  dispose(): void {
    this.disposeRibbonMeshes();
    this.ribbonTexture.dispose();
    this.ribbonMat.dispose();
    this.borderMat.dispose();
    this.pinGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        (obj.material as THREE.Material).dispose();
      }
    });
  }
}
