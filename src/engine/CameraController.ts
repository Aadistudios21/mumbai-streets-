import * as THREE from 'three';
import { latLonToLocal } from '../map/CoordinateSystem';
import type { PlayerStateSnapshot } from '../gameplay/PlayerController';

export type CameraViewMode = 'third_person' | 'first_person' | 'free_fly';

interface CameraActions {
  onInteract?: () => void;
  onToggleFly?: () => void;
  onToggleView?: () => void;
  onRepair?: () => void;
  onAttack?: () => void;
  onToggleHeadlights?: () => void;
  onToggleCustomize?: () => void;
  isCameraBlocked?: (x: number, y: number, z: number) => boolean;
}

const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();

export class CameraController {
  private readonly camera: THREE.PerspectiveCamera;
  private readonly domElement: HTMLElement;
  private readonly actions: CameraActions;

  readonly pressedKeys = new Set<string>();

  private viewMode: CameraViewMode = 'third_person';
  private yawRad = THREE.MathUtils.degToRad(315);
  private pitchRad = THREE.MathUtils.degToRad(11.5);
  private followDistM = 7.2;
  private flyDistanceM = 115;

  private flyFocusX = 0;
  private flyFocusZ = 0;
  private targetFlyFocusX = 0;
  private targetFlyFocusZ = 0;
  private targetYawRad = THREE.MathUtils.degToRad(315);
  private targetPitchRad = THREE.MathUtils.degToRad(11.5);
  private targetFlyDistanceM = 115;

  private camPosX = 0;
  private camPosY = 12;
  private camPosZ = 18;
  private lookAtX = 0;
  private lookAtY = 2;
  private lookAtZ = 0;

  private dragMode: 'none' | 'orbit' | 'pan' = 'none';
  private lastPointerX = 0;
  private lastPointerY = 0;
  private activePointers = new Map<number, { x: number; y: number }>();
  private lastPinchDist = 0;
  private lastPinchMidX = 0;
  private lastPinchMidY = 0;
  private userOrbitOverrideTimer = 0;
  private shakeIntensity = 0;

  constructor(
    camera: THREE.PerspectiveCamera,
    domElement: HTMLElement,
    actions: CameraActions = {},
  ) {
    this.camera = camera;
    this.domElement = domElement;
    this.actions = actions;
    this.bindEvents();
  }

  private onKeyDown = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    if (!e.repeat) {
      if (e.code === 'KeyE') {
        this.actions.onInteract?.();
        return;
      }
      if (e.code === 'KeyF') {
        this.actions.onToggleFly?.();
        return;
      }
      if (e.code === 'KeyV') {
        this.actions.onToggleView?.();
        return;
      }
      if (e.code === 'KeyP') {
        this.actions.onRepair?.();
        return;
      }
      if (e.code === 'KeyJ' || e.code === 'KeyZ') {
        this.actions.onAttack?.();
        return;
      }
      if (e.code === 'KeyL') {
        this.actions.onToggleHeadlights?.();
        return;
      }
      if (e.code === 'KeyC' && this.viewMode !== 'free_fly') {
        this.actions.onToggleCustomize?.();
        return;
      }
    }
    this.pressedKeys.add(e.code);
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.pressedKeys.delete(e.code);
  };

  private clearStuckInputs = () => {
    this.pressedKeys.clear();
    this.activePointers.clear();
    this.dragMode = 'none';
    this.lastPinchDist = 0;
  };

  private onVisibilityChange = () => {
    if (document.hidden) {
      this.clearStuckInputs();
    }
  };

  private onPointerDown = (e: PointerEvent) => {
    this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    this.domElement.setPointerCapture?.(e.pointerId);

    if (this.activePointers.size === 2) {
      const pts = Array.from(this.activePointers.values());
      this.lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      this.lastPinchMidX = (pts[0].x + pts[1].x) * 0.5;
      this.lastPinchMidY = (pts[0].y + pts[1].y) * 0.5;
      this.dragMode = 'none';
      return;
    }

    if (this.activePointers.size === 1) {
      if (e.button === 2 || e.button === 1 || e.shiftKey) {
        this.dragMode = 'pan';
      } else {
        this.dragMode = 'orbit';
      }
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    }
  };

  private onPointerMove = (e: PointerEvent) => {
    if (!this.activePointers.has(e.pointerId)) return;
    this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // Two-finger pinch zoom (and pan in Free Fly mode) for mobile Chrome
    if (this.activePointers.size >= 2) {
      const pts = Array.from(this.activePointers.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const midX = (pts[0].x + pts[1].x) * 0.5;
      const midY = (pts[0].y + pts[1].y) * 0.5;

      if (this.lastPinchDist > 8 && dist > 8) {
        const factor = this.lastPinchDist / dist;
        if (this.viewMode === 'free_fly') {
          this.targetFlyDistanceM = THREE.MathUtils.clamp(
            this.targetFlyDistanceM * factor,
            18,
            1800,
          );
          const dx = midX - this.lastPinchMidX;
          const dy = midY - this.lastPinchMidY;
          const panSpeed = Math.max(0.35, this.targetFlyDistanceM * 0.0022);
          const sy = Math.sin(this.yawRad);
          const cy = Math.cos(this.yawRad);
          this.targetFlyFocusX -= (cy * dx - sy * dy) * panSpeed;
          this.targetFlyFocusZ -= (-sy * dx - cy * dy) * panSpeed;
        } else {
          this.followDistM = THREE.MathUtils.clamp(this.followDistM * factor, 4.2, 65);
        }
      }

      this.lastPinchDist = dist;
      this.lastPinchMidX = midX;
      this.lastPinchMidY = midY;
      return;
    }

    if (this.dragMode === 'none') return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;

    if (this.dragMode === 'orbit') {
      this.userOrbitOverrideTimer = 2.6;
      const sens = e.pointerType === 'touch' ? 0.0072 : 0.0058;
      this.targetYawRad -= dx * sens;
      this.targetPitchRad = THREE.MathUtils.clamp(
        this.targetPitchRad + dy * (e.pointerType === 'touch' ? 0.0055 : 0.0046),
        THREE.MathUtils.degToRad(3),
        THREE.MathUtils.degToRad(74),
      );
    } else if (this.dragMode === 'pan' && this.viewMode === 'free_fly') {
      const panSpeed = Math.max(0.35, this.targetFlyDistanceM * 0.0022);
      const sy = Math.sin(this.yawRad);
      const cy = Math.cos(this.yawRad);
      this.targetFlyFocusX -= (cy * dx - sy * dy) * panSpeed;
      this.targetFlyFocusZ -= (-sy * dx - cy * dy) * panSpeed;
    }
  };

  private onPointerUp = (e: PointerEvent) => {
    this.activePointers.delete(e.pointerId);
    if (this.domElement.hasPointerCapture?.(e.pointerId)) {
      this.domElement.releasePointerCapture(e.pointerId);
    }
    this.lastPinchDist = 0;

    if (this.activePointers.size === 1) {
      const [remaining] = Array.from(this.activePointers.values());
      this.lastPointerX = remaining.x;
      this.lastPointerY = remaining.y;
      this.dragMode = 'orbit';
    } else if (this.activePointers.size === 0) {
      this.dragMode = 'none';
    }
  };

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const factor = 1 + Math.sign(e.deltaY) * 0.12;
    if (this.viewMode === 'free_fly') {
      this.targetFlyDistanceM = THREE.MathUtils.clamp(
        this.targetFlyDistanceM * factor,
        18,
        1800,
      );
    } else {
      this.followDistM = THREE.MathUtils.clamp(this.followDistM * factor, 4.2, 65);
    }
  };

  private onContextMenu = (e: MouseEvent) => {
    e.preventDefault();
  };

  private bindEvents(): void {
    this.domElement.style.touchAction = 'none';
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.clearStuckInputs);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    this.domElement.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
    this.domElement.addEventListener('wheel', this.onWheel, { passive: false });
    this.domElement.addEventListener('contextmenu', this.onContextMenu);
  }

  setViewMode(mode: CameraViewMode): void {
    this.viewMode = mode;
    if (mode === 'free_fly') {
      this.targetPitchRad = THREE.MathUtils.degToRad(36);
    } else if (mode === 'third_person') {
      this.targetPitchRad = THREE.MathUtils.degToRad(10.5);
    }
  }

  getViewMode(): CameraViewMode {
    return this.viewMode;
  }

  getYawRad(): number {
    return this.yawRad;
  }

  getHeadingDeg(): number {
    const rawDeg = THREE.MathUtils.radToDeg(this.yawRad) % 360;
    return Math.round(((360 - rawDeg) % 360 + 360) % 360);
  }

  addShake(amount: number): void {
    this.shakeIntensity = Math.min(1.6, Math.max(this.shakeIntensity, amount));
  }

  getFocusPosition(player: PlayerStateSnapshot): { focusX: number; focusZ: number } {
    if (this.viewMode === 'free_fly') {
      return { focusX: this.flyFocusX, focusZ: this.flyFocusZ };
    }
    return { focusX: player.x, focusZ: player.z };
  }

  flyToLatLon(lat: number, lon: number, distanceM = 110, headingDeg = 315): void {
    const pos = latLonToLocal(lat, lon);
    const jumpDist = Math.hypot(pos.x - this.flyFocusX, pos.z - this.flyFocusZ);
    this.targetFlyFocusX = pos.x;
    this.targetFlyFocusZ = pos.z;
    this.targetFlyDistanceM = distanceM;
    this.targetYawRad = THREE.MathUtils.degToRad(headingDeg);
    this.targetPitchRad = THREE.MathUtils.degToRad(34);
    if (jumpDist > 350) {
      this.flyFocusX = pos.x;
      this.flyFocusZ = pos.z;
      this.yawRad = this.targetYawRad;
      this.pitchRad = this.targetPitchRad;
      this.flyDistanceM = distanceM;
    }
  }

  snapBehindTarget(
    x: number,
    z: number,
    yawRad: number,
    targetHeight = 1.0,
    followDist = 7.4,
    targetY = 0,
  ): void {
    this.followDistM = followDist;
    this.targetYawRad = yawRad + Math.PI;
    this.yawRad = this.targetYawRad;
    this.userOrbitOverrideTimer = 0;
    this.targetFlyFocusX = x;
    this.targetFlyFocusZ = z;
    this.flyFocusX = x;
    this.flyFocusZ = z;

    const fwdX = Math.sin(yawRad);
    const fwdZ = Math.cos(yawRad);
    const horiz = Math.cos(this.pitchRad) * followDist;
    this.lookAtX = x + fwdX * (followDist > 10 ? 3.5 : 4.8);
    this.lookAtY = targetY + targetHeight - (followDist > 10 ? 0.22 : 0.45);
    this.lookAtZ = z + fwdZ * (followDist > 10 ? 3.5 : 4.8);
    this.camPosX = x + Math.sin(this.yawRad) * horiz;
    this.camPosY = Math.max(targetY + 2.15, targetY + targetHeight + 0.44 + Math.sin(this.pitchRad) * followDist);
    this.camPosZ = z + Math.cos(this.yawRad) * horiz;
  }

  update(
    deltaSec: number,
    player: PlayerStateSnapshot,
  ): { focusX: number; focusZ: number; distanceM: number; headingDeg: number } {
    const dt = Math.min(0.1, Math.max(0.001, deltaSec));
    if (this.userOrbitOverrideTimer > 0) {
      this.userOrbitOverrideTimer = Math.max(0, this.userOrbitOverrideTimer - dt);
    }

    if (this.viewMode === 'free_fly') {
      const boost = this.pressedKeys.has('ShiftLeft') || this.pressedKeys.has('ShiftRight') ? 2.6 : 1.0;
      const baseSpeed = Math.max(55, this.targetFlyDistanceM * 0.9) * boost;

      _forward.set(-Math.sin(this.yawRad), 0, -Math.cos(this.yawRad));
      _right.set(Math.cos(this.yawRad), 0, -Math.sin(this.yawRad));

      let moveFwd = 0;
      let moveRight = 0;
      let yawTurn = 0;
      let altDelta = 0;

      if (this.pressedKeys.has('KeyW') || this.pressedKeys.has('ArrowUp')) moveFwd += 1;
      if (this.pressedKeys.has('KeyS') || this.pressedKeys.has('ArrowDown')) moveFwd -= 1;
      if (this.pressedKeys.has('KeyD') || this.pressedKeys.has('ArrowRight')) moveRight += 1;
      if (this.pressedKeys.has('KeyA') || this.pressedKeys.has('ArrowLeft')) moveRight -= 1;
      if (this.pressedKeys.has('KeyQ')) yawTurn += 1;
      if (this.pressedKeys.has('KeyR')) yawTurn -= 1;
      if (this.pressedKeys.has('Space')) altDelta += 1;
      if (this.pressedKeys.has('KeyC')) altDelta -= 1;

      if (moveFwd !== 0 || moveRight !== 0) {
        const mag = Math.hypot(moveFwd, moveRight);
        const step = (baseSpeed * dt) / mag;
        this.targetFlyFocusX += (_forward.x * moveFwd + _right.x * moveRight) * step;
        this.targetFlyFocusZ += (_forward.z * moveFwd + _right.z * moveRight) * step;
      }
      if (yawTurn !== 0) this.targetYawRad += yawTurn * 1.45 * dt;
      if (altDelta !== 0) {
        this.targetFlyDistanceM = THREE.MathUtils.clamp(
          this.targetFlyDistanceM + altDelta * Math.max(45, this.targetFlyDistanceM * 0.75) * dt,
          18,
          1800,
        );
      }

      const lambda = 9;
      this.flyFocusX = THREE.MathUtils.damp(this.flyFocusX, this.targetFlyFocusX, lambda, dt);
      this.flyFocusZ = THREE.MathUtils.damp(this.flyFocusZ, this.targetFlyFocusZ, lambda, dt);
      this.yawRad = THREE.MathUtils.damp(this.yawRad, this.targetYawRad, lambda, dt);
      this.pitchRad = THREE.MathUtils.damp(this.pitchRad, this.targetPitchRad, lambda, dt);
      this.flyDistanceM = THREE.MathUtils.damp(this.flyDistanceM, this.targetFlyDistanceM, lambda, dt);

      const horiz = Math.cos(this.pitchRad) * this.flyDistanceM;
      const hY = Math.sin(this.pitchRad) * this.flyDistanceM;
      this.camera.position.set(
        this.flyFocusX + Math.sin(this.yawRad) * horiz,
        Math.max(3, hY),
        this.flyFocusZ + Math.cos(this.yawRad) * horiz,
      );
      this.camera.lookAt(this.flyFocusX, 6, this.flyFocusZ);
      if (this.camera.fov !== 58) {
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 58, 6, dt);
        this.camera.updateProjectionMatrix();
      }

      const rawDeg = THREE.MathUtils.radToDeg(this.yawRad) % 360;
      const headingDeg = ((360 - rawDeg) % 360 + 360) % 360;
      return {
        focusX: this.flyFocusX,
        focusZ: this.flyFocusZ,
        distanceM: this.flyDistanceM,
        headingDeg: Math.round(headingDeg),
      };
    }

    // Street Gameplay: Smooth Chase Cam (3rd-Person) or Cockpit/Eye Cam (1st-Person)
    if (this.pressedKeys.has('KeyQ')) this.targetYawRad += 1.6 * dt;
    if (this.pressedKeys.has('KeyR')) this.targetYawRad -= 1.6 * dt;

    // Auto-align chase camera smoothly behind moving car or train unless user recently dragged camera
    if (
      (player.mode === 'drive' || player.mode === 'train') &&
      this.userOrbitOverrideTimer <= 0 &&
      Math.abs(player.speedKmh) > 6
    ) {
      const desiredYaw = player.yawRad + Math.PI;
      let diff = desiredYaw - this.targetYawRad;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.targetYawRad += diff * Math.min(1, 3.2 * dt);
    }

    this.yawRad = THREE.MathUtils.damp(this.yawRad, this.targetYawRad, 10, dt);
    this.pitchRad = THREE.MathUtils.damp(this.pitchRad, this.targetPitchRad, 10, dt);

    // Natural automotive simulator driving FOV opening smoothly with speed + dramatic Nitro boost kick
    const boostFov = player.isBoosting ? 8.5 : 0;
    const targetFov = 48 + Math.min(10, player.speedKmh * 0.11) + boostFov;
    if (Math.abs(this.camera.fov - targetFov) > 0.1) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 6, dt);
      this.camera.updateProjectionMatrix();
    }

    if (this.viewMode === 'first_person') {
      const eyeHeight = player.mode === 'train' ? 3.55 : player.mode === 'drive' ? 1.55 : 1.72;
      const fwdX = Math.sin(player.yawRad);
      const fwdZ = Math.cos(player.yawRad);
      const camX = player.x + fwdX * (player.mode === 'train' ? 6.5 : 0.35);
      const camY = player.y + eyeHeight;
      const camZ = player.z + fwdZ * (player.mode === 'train' ? 6.5 : 0.35);

      this.camera.position.set(camX, camY, camZ);
      this.camera.lookAt(camX + fwdX * 30, camY - 1.2, camZ + fwdZ * 30);

      const deg = ((THREE.MathUtils.radToDeg(player.yawRad) % 360) + 360) % 360;
      return {
        focusX: player.x,
        focusZ: player.z,
        distanceM: Math.round(eyeHeight),
        headingDeg: Math.round(deg),
      };
    }

    // Low close 3rd-person driving follow camera scaled by vehicle size with orbit-centered look target
    const isBus = player.mode === 'drive' && player.activeVehicleKind === 'bus';
    const isVan = player.mode === 'drive' && (player.activeVehicleKind === 'van' || player.activeVehicleKind === 'truck');
    const baseDist =
      player.mode === 'train'
        ? Math.max(20, this.followDistM * 1.9)
        : player.mode === 'walk'
          ? Math.min(this.followDistM, 5.8)
          : isBus
            ? Math.min(Math.max(this.followDistM, 14.5), 22.0)
            : isVan
              ? Math.min(Math.max(this.followDistM, 9.6), 16.5)
              : Math.min(Math.max(this.followDistM, 8.2), 13.5);
    const targetH =
      player.mode === 'train'
        ? 4.2
        : player.mode === 'drive'
          ? isBus
            ? 1.95
            : isVan
              ? 1.28
              : 0.92
          : 1.32;
    // Blend look-ahead smoothly down to 0 while user manually orbits so vehicle stays centered!
    const orbitBlend = this.userOrbitOverrideTimer > 0 ? Math.min(1, this.userOrbitOverrideTimer / 0.8) : 0;
    const rawLookAhead = player.mode === 'train' ? 7.0 : player.mode === 'drive' ? (isBus ? 3.5 : 4.8) : 2.1;
    const lookAheadM = rawLookAhead * (1 - orbitBlend);
    const pFwdX = Math.sin(player.yawRad);
    const pFwdZ = Math.cos(player.yawRad);
    const desiredLookX = player.x + pFwdX * lookAheadM;
    const desiredLookZ = player.z + pFwdZ * lookAheadM;

    const effectivePitch =
      player.mode === 'walk'
        ? Math.min(this.pitchRad, THREE.MathUtils.degToRad(11.5))
        : this.pitchRad;
    const horiz = Math.cos(effectivePitch) * baseDist;
    let desiredX = player.x + Math.sin(this.yawRad) * horiz;
    let desiredY = Math.max(
      isBus ? 3.25 : 2.15,
      player.y + targetH + (isBus ? 0.55 : 0.44) + Math.sin(effectivePitch) * baseDist,
    );
    let desiredZ = player.z + Math.cos(this.yawRad) * horiz;

    const anchorY = player.y + targetH + (player.mode === 'drive' ? (isBus ? -0.22 : -0.45) : 0.2);
    if (this.actions.isCameraBlocked) {
      const steps = 10;
      const minSafeT = player.mode === 'drive' ? Math.min(0.68, 4.0 / baseDist) : 0.36;
      let safeT = 1;
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const sx = THREE.MathUtils.lerp(player.x, desiredX, t);
        const sy = THREE.MathUtils.lerp(anchorY, desiredY, t);
        const sz = THREE.MathUtils.lerp(player.z, desiredZ, t);
        if (this.actions.isCameraBlocked(sx, sy, sz)) {
          safeT = Math.max(minSafeT, (i - 1) / steps);
          break;
        }
      }
      if (safeT < 1) {
        desiredX = THREE.MathUtils.lerp(player.x, desiredX, safeT);
        desiredY = Math.max(anchorY + (player.mode === 'drive' ? 1.8 : 1.1), THREE.MathUtils.lerp(anchorY, desiredY, safeT));
        desiredZ = THREE.MathUtils.lerp(player.z, desiredZ, safeT);
      }
    }

    this.camPosX = THREE.MathUtils.damp(this.camPosX, desiredX, 12, dt);
    this.camPosY = THREE.MathUtils.damp(this.camPosY, Math.max(1.85, desiredY), 12, dt);
    this.camPosZ = THREE.MathUtils.damp(this.camPosZ, desiredZ, 12, dt);

    this.lookAtX = THREE.MathUtils.damp(this.lookAtX, desiredLookX, 14, dt);
    this.lookAtY = THREE.MathUtils.damp(this.lookAtY, anchorY, 14, dt);
    this.lookAtZ = THREE.MathUtils.damp(this.lookAtZ, desiredLookZ, 14, dt);

    let sx = 0;
    let sy = 0;
    if (this.shakeIntensity > 0.01) {
      const t = performance.now() * 0.06;
      sx = Math.sin(t) * this.shakeIntensity;
      sy = Math.cos(t * 1.37) * this.shakeIntensity * 0.7;
      this.shakeIntensity = THREE.MathUtils.damp(this.shakeIntensity, 0, 8.5, dt);
    } else {
      this.shakeIntensity = 0;
    }

    this.camera.position.set(this.camPosX + sx, this.camPosY + sy, this.camPosZ);
    this.camera.lookAt(this.lookAtX + sx * 0.4, this.lookAtY + sy * 0.4, this.lookAtZ);

    const rawDeg = THREE.MathUtils.radToDeg(this.yawRad) % 360;
    const headingDeg = ((360 - rawDeg) % 360 + 360) % 360;
    return {
      focusX: player.x,
      focusZ: player.z,
      distanceM: Math.round(this.camPosY),
      headingDeg: Math.round(headingDeg),
    };
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.clearStuckInputs);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.domElement.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    this.domElement.removeEventListener('wheel', this.onWheel);
    this.domElement.removeEventListener('contextmenu', this.onContextMenu);
  }
}
