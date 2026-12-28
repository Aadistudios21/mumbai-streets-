import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ArrowBigUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CarFront,
  ChevronDown,
  ChevronUp,
  Eye,
  Flame,
  Footprints,
  LogOut,
  Octagon,
  Plane,
  RotateCcw,
  RotateCw,
  Shield,
  Siren,
  Volume2,
  Zap,
} from 'lucide-react';
import type { EngineTelemetry } from '../../engine/GameEngine';
import {
  clampJoystickVector,
  computeJoystickKeyDiff,
  mapJoystickToKeys,
  type JoystickKeysState,
} from '../../gameplay/touchInputMath';

interface MobileControlsProps {
  controlMode: EngineTelemetry['controlMode'];
  viewMode: EngineTelemetry['viewMode'];
  hasSiren: boolean;
  sirenActive: boolean;
  nearbyPrompt: string | null;
  onVirtualKey: (code: string, down: boolean) => void;
  onInteract: () => void;
  onToggleFly: () => void;
  onCycleCamera: () => void;
  onToggleSiren: () => void;
  onHonkHorn: () => void;
}

const EMPTY_STICK_KEYS: JoystickKeysState = {
  KeyW: false,
  KeyS: false,
  KeyA: false,
  KeyD: false,
  ShiftLeft: false,
};

const JOYSTICK_RADIUS_PX = 44;

interface HoldButtonProps {
  sourceId: string;
  keyCode: string;
  label: string;
  ariaLabel: string;
  className: string;
  activeClassName: string;
  children: ReactNode;
  setSourceKey: (sourceId: string, code: string, down: boolean) => void;
}

function HoldButton({
  sourceId,
  keyCode,
  label,
  ariaLabel,
  className,
  activeClassName,
  children,
  setSourceKey,
}: HoldButtonProps) {
  const pointerIdRef = useRef<number | null>(null);
  const [active, setActive] = useState(false);

  const release = useCallback(() => {
    if (pointerIdRef.current !== null || active) {
      pointerIdRef.current = null;
      setActive(false);
      setSourceKey(sourceId, keyCode, false);
    }
  }, [active, keyCode, setSourceKey, sourceId]);

  useEffect(() => {
    return () => {
      setSourceKey(sourceId, keyCode, false);
    };
  }, [keyCode, setSourceKey, sourceId]);

  return (
    <button
      type="button"
      aria-label={ariaLabel}
      aria-pressed={active}
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (pointerIdRef.current !== null) return;
        pointerIdRef.current = e.pointerId;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Synthetic events may not support pointer capture
        }
        setActive(true);
        setSourceKey(sourceId, keyCode, true);
      }}
      onPointerUp={(e) => {
        if (pointerIdRef.current === e.pointerId) {
          e.preventDefault();
          e.stopPropagation();
          pointerIdRef.current = null;
          setActive(false);
          setSourceKey(sourceId, keyCode, false);
        }
      }}
      onPointerCancel={(e) => {
        if (pointerIdRef.current === e.pointerId) {
          pointerIdRef.current = null;
          setActive(false);
          setSourceKey(sourceId, keyCode, false);
        }
      }}
      onLostPointerCapture={() => release()}
      onContextMenu={(e) => e.preventDefault()}
      className={`touch-none select-none flex flex-col items-center justify-center rounded-2xl border shadow-lg transition-transform active:scale-95 ${
        active ? activeClassName : className
      }`}
    >
      {children}
      <span className="mt-0.5 text-[10px] font-semibold tracking-wide uppercase leading-none">
        {label}
      </span>
    </button>
  );
}

interface ActionButtonProps {
  label: string;
  ariaLabel: string;
  className: string;
  onPress: () => void;
  children: ReactNode;
}

function ActionButton({
  label,
  ariaLabel,
  className,
  onPress,
  children,
}: ActionButtonProps) {
  return (
    <button
      type="button"
      aria-label={ariaLabel}
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onPress();
      }}
      onContextMenu={(e) => e.preventDefault()}
      className={`touch-none select-none flex flex-col items-center justify-center rounded-2xl border shadow-lg transition-transform active:scale-95 cursor-pointer ${className}`}
    >
      {children}
      <span className="mt-0.5 text-[9px] font-semibold tracking-wide uppercase leading-none">
        {label}
      </span>
    </button>
  );
}

interface VirtualJoystickProps {
  enableAutoSprint: boolean;
  setSourceKey: (sourceId: string, code: string, down: boolean) => void;
}

function VirtualJoystick({ enableAutoSprint, setSourceKey }: VirtualJoystickProps) {
  const baseRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const centerRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const prevKeysRef = useRef<JoystickKeysState>(EMPTY_STICK_KEYS);
  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [sprinting, setSprinting] = useState(false);

  const applyStickKeys = useCallback(
    (next: JoystickKeysState) => {
      const diffs = computeJoystickKeyDiff(prevKeysRef.current, next);
      prevKeysRef.current = next;
      for (const change of diffs) {
        setSourceKey('joystick', change.code, change.pressed);
      }
      setSprinting(next.ShiftLeft);
    },
    [setSourceKey],
  );

  const resetStick = useCallback(() => {
    pointerIdRef.current = null;
    setKnobOffset({ x: 0, y: 0 });
    applyStickKeys(EMPTY_STICK_KEYS);
  }, [applyStickKeys]);

  const updateFromPointer = useCallback(
    (clientX: number, clientY: number) => {
      const dx = clientX - centerRef.current.x;
      const dy = clientY - centerRef.current.y;
      const clamped = clampJoystickVector(dx, dy, JOYSTICK_RADIUS_PX);
      setKnobOffset({
        x: clamped.nx * JOYSTICK_RADIUS_PX,
        y: clamped.ny * JOYSTICK_RADIUS_PX,
      });
      applyStickKeys(mapJoystickToKeys(clamped.nx, clamped.ny, 0.22, 0.84, enableAutoSprint));
    },
    [applyStickKeys, enableAutoSprint],
  );

  useEffect(() => {
    const clear = () => resetStick();
    window.addEventListener('blur', clear);
    document.addEventListener('visibilitychange', clear);
    return () => {
      window.removeEventListener('blur', clear);
      document.removeEventListener('visibilitychange', clear);
      resetStick();
    };
  }, [resetStick]);

  return (
    <div
      ref={baseRef}
      role="application"
      aria-label="Movement Joystick"
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (pointerIdRef.current !== null) return;
        const rect = e.currentTarget.getBoundingClientRect();
        centerRef.current = {
          x: rect.left + rect.width * 0.5,
          y: rect.top + rect.height * 0.5,
        };
        pointerIdRef.current = e.pointerId;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Synthetic events may not support pointer capture
        }
        updateFromPointer(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        e.preventDefault();
        e.stopPropagation();
        updateFromPointer(e.clientX, e.clientY);
      }}
      onPointerUp={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        e.preventDefault();
        e.stopPropagation();
        resetStick();
      }}
      onPointerCancel={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        resetStick();
      }}
      onLostPointerCapture={() => resetStick()}
      onContextMenu={(e) => e.preventDefault()}
      className={`touch-none select-none relative flex h-[126px] w-[126px] sm:h-[136px] sm:w-[136px] items-center justify-center rounded-full border-2 shadow-2xl backdrop-blur-sm transition-colors ${
        sprinting
          ? 'border-amber-400/80 bg-[#0f172a]/72'
          : 'border-white/20 bg-[#0f172a]/60'
      }`}
    >
      {/* Direction guides */}
      <span className="pointer-events-none absolute top-2 text-[9px] font-bold text-slate-400/70">
        {enableAutoSprint ? 'RUN' : 'W'}
      </span>
      <span className="pointer-events-none absolute bottom-2 text-[9px] font-bold text-slate-400/70">
        S
      </span>
      <span className="pointer-events-none absolute left-2.5 text-[9px] font-bold text-slate-400/70">
        A
      </span>
      <span className="pointer-events-none absolute right-2.5 text-[9px] font-bold text-slate-400/70">
        D
      </span>
      {/* Outer sprint ring */}
      <div className="pointer-events-none absolute h-[96px] w-[96px] rounded-full border border-dashed border-white/15" />
      {/* Analog thumb knob */}
      <div
        className={`pointer-events-none h-[52px] w-[52px] rounded-full border-2 shadow-lg transition-colors ${
          sprinting
            ? 'border-amber-200 bg-amber-400/90'
            : 'border-white/60 bg-slate-200/80'
        }`}
        style={{
          transform: `translate3d(${knobOffset.x}px, ${knobOffset.y}px, 0)`,
        }}
      />
    </div>
  );
}

interface SteerPadProps {
  setSourceKey: (sourceId: string, code: string, down: boolean) => void;
}

function SteerPad({ setSourceKey }: SteerPadProps) {
  const pointerIdRef = useRef<number | null>(null);
  const [dir, setDir] = useState<'left' | 'right' | null>(null);

  const applyDir = useCallback(
    (next: 'left' | 'right' | null) => {
      setDir(next);
      setSourceKey('steer', 'KeyA', next === 'left');
      setSourceKey('steer', 'KeyD', next === 'right');
    },
    [setSourceKey],
  );

  const updateFromClientX = useCallback(
    (el: HTMLDivElement, clientX: number) => {
      const rect = el.getBoundingClientRect();
      const rel = (clientX - rect.left) / Math.max(1, rect.width);
      if (rel < 0.44) applyDir('left');
      else if (rel > 0.56) applyDir('right');
      else applyDir(null);
    },
    [applyDir],
  );

  const reset = useCallback(() => {
    pointerIdRef.current = null;
    applyDir(null);
  }, [applyDir]);

  useEffect(() => {
    window.addEventListener('blur', reset);
    document.addEventListener('visibilitychange', reset);
    return () => {
      window.removeEventListener('blur', reset);
      document.removeEventListener('visibilitychange', reset);
      reset();
    };
  }, [reset]);

  return (
    <div
      role="group"
      aria-label="Vehicle Steering Pad"
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (pointerIdRef.current !== null) return;
        pointerIdRef.current = e.pointerId;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Ignore if unsupported
        }
        updateFromClientX(e.currentTarget, e.clientX);
      }}
      onPointerMove={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        e.preventDefault();
        e.stopPropagation();
        updateFromClientX(e.currentTarget, e.clientX);
      }}
      onPointerUp={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        e.preventDefault();
        e.stopPropagation();
        reset();
      }}
      onPointerCancel={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        reset();
      }}
      onLostPointerCapture={() => reset()}
      onContextMenu={(e) => e.preventDefault()}
      className="touch-none select-none flex h-[86px] w-[166px] sm:h-[92px] sm:w-[186px] overflow-hidden rounded-2xl border border-white/20 bg-[#0f172a]/72 shadow-2xl backdrop-blur-sm"
    >
      <div
        aria-label="Steer Left"
        className={`flex flex-1 flex-col items-center justify-center border-r border-white/10 transition-colors ${
          dir === 'left' ? 'bg-amber-400 text-slate-950' : 'text-slate-100'
        }`}
      >
        <ArrowLeft className="h-8 w-8" />
        <span className="text-[9px] font-bold uppercase tracking-wider">Left</span>
      </div>
      <div
        aria-label="Steer Right"
        className={`flex flex-1 flex-col items-center justify-center transition-colors ${
          dir === 'right' ? 'bg-amber-400 text-slate-950' : 'text-slate-100'
        }`}
      >
        <ArrowRight className="h-8 w-8" />
        <span className="text-[9px] font-bold uppercase tracking-wider">Right</span>
      </div>
    </div>
  );
}

export function MobileControls({
  controlMode,
  viewMode,
  hasSiren,
  sirenActive,
  nearbyPrompt,
  onVirtualKey,
  onInteract,
  onToggleFly,
  onCycleCamera,
  onToggleSiren,
  onHonkHorn,
}: MobileControlsProps) {
  // Ref-count each virtual key across sources (joystick auto-sprint + Sprint button, etc.)
  const heldByKeyRef = useRef<Map<string, Set<string>>>(new Map());

  const setSourceKey = useCallback(
    (sourceId: string, code: string, down: boolean) => {
      let sources = heldByKeyRef.current.get(code);
      if (!sources) {
        sources = new Set<string>();
        heldByKeyRef.current.set(code, sources);
      }
      const hadAny = sources.size > 0;
      if (down) sources.add(sourceId);
      else sources.delete(sourceId);
      const hasAny = sources.size > 0;
      if (hadAny !== hasAny) {
        onVirtualKey(code, hasAny);
      }
    },
    [onVirtualKey],
  );

  const releaseAll = useCallback(() => {
    heldByKeyRef.current.forEach((sources, code) => {
      if (sources.size > 0) {
        sources.clear();
        onVirtualKey(code, false);
      }
    });
  }, [onVirtualKey]);

  // Clear stuck virtual keys whenever mode changes or controls unmount
  useEffect(() => {
    releaseAll();
  }, [controlMode, releaseAll]);

  useEffect(() => {
    window.addEventListener('blur', releaseAll);
    document.addEventListener('visibilitychange', releaseAll);
    return () => {
      window.removeEventListener('blur', releaseAll);
      document.removeEventListener('visibilitychange', releaseAll);
      releaseAll();
    };
  }, [releaseAll]);

  const camLabel = viewMode === 'first_person' ? '1st' : '3rd';

  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex items-end justify-between gap-2 px-3 pb-3 sm:px-4 sm:pb-4"
      style={{
        paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))',
        paddingLeft: 'max(0.75rem, env(safe-area-inset-left))',
        paddingRight: 'max(0.75rem, env(safe-area-inset-right))',
      }}
    >
      {/* Left Thumb Zone */}
      <div className="pointer-events-auto flex flex-col items-start gap-2">
        {controlMode === 'walk' && (
          <VirtualJoystick enableAutoSprint={true} setSourceKey={setSourceKey} />
        )}

        {controlMode === 'fly' && (
          <VirtualJoystick enableAutoSprint={false} setSourceKey={setSourceKey} />
        )}

        {controlMode === 'drive' && (
          <div className="flex flex-col items-start gap-2">
            <div className="flex items-center gap-1.5">
              <ActionButton
                label="Horn"
                ariaLabel="Honk Horn"
                onPress={onHonkHorn}
                className="h-12 w-12 border-white/20 bg-[#0f172a]/78 text-amber-300 backdrop-blur-sm"
              >
                <Volume2 className="h-5 w-5" />
              </ActionButton>
              {hasSiren && (
                <ActionButton
                  label="Siren"
                  ariaLabel="Toggle Emergency Siren"
                  onPress={onToggleSiren}
                  className={
                    sirenActive
                      ? 'h-12 w-12 border-rose-300 bg-rose-600/95 text-white'
                      : 'h-12 w-12 border-white/20 bg-[#0f172a]/78 text-rose-300 backdrop-blur-sm'
                  }
                >
                  <Siren className="h-5 w-5" />
                </ActionButton>
              )}
              <ActionButton
                label={camLabel}
                ariaLabel="Switch Camera View"
                onPress={onCycleCamera}
                className="h-12 w-12 border-white/20 bg-[#0f172a]/78 text-sky-300 backdrop-blur-sm"
              >
                <Eye className="h-4 w-4" />
              </ActionButton>
            </div>
            <SteerPad setSourceKey={setSourceKey} />
          </div>
        )}

        {controlMode === 'train' && (
          <div className="rounded-xl border border-purple-400/40 bg-[#0f172a]/80 px-3 py-2 text-[11px] font-medium text-purple-200 backdrop-blur-sm shadow-lg">
            Drag screen to look around
          </div>
        )}
      </div>

      {/* Right Thumb Zone */}
      <div className="pointer-events-auto flex flex-col items-end gap-2">
        {controlMode === 'walk' && (
          <>
            <div className="flex items-center gap-1.5">
              <HoldButton
                sourceId="btn-guard"
                keyCode="KeyK"
                label="Guard"
                ariaLabel="Hold to Guard"
                setSourceKey={setSourceKey}
                className="h-11 w-11 border-white/20 bg-[#0f172a]/78 text-emerald-300 backdrop-blur-sm"
                activeClassName="h-11 w-11 border-emerald-300 bg-emerald-500 text-slate-950"
              >
                <Shield className="h-4 w-4" />
              </HoldButton>
              <HoldButton
                sourceId="btn-fight"
                keyCode="KeyJ"
                label="Fight"
                ariaLabel="Punch or Kick Combo"
                setSourceKey={setSourceKey}
                className="h-11 w-11 border-rose-400/55 bg-rose-600/82 text-white backdrop-blur-sm"
                activeClassName="h-11 w-11 border-rose-100 bg-rose-400 text-slate-950"
              >
                <Zap className="h-4 w-4" />
              </HoldButton>
              <ActionButton
                label={camLabel}
                ariaLabel="Switch Camera View"
                onPress={onCycleCamera}
                className="h-11 w-11 border-white/20 bg-[#0f172a]/78 text-sky-300 backdrop-blur-sm"
              >
                <Eye className="h-4 w-4" />
              </ActionButton>
              <ActionButton
                label="Fly"
                ariaLabel="Toggle Free Fly Mode"
                onPress={onToggleFly}
                className="h-11 w-11 border-white/20 bg-[#0f172a]/78 text-slate-200 backdrop-blur-sm"
              >
                <Plane className="h-4 w-4" />
              </ActionButton>
            </div>
            <div className="flex items-end gap-2">
              <div className="flex flex-col gap-2">
                <ActionButton
                  label={nearbyPrompt ? 'Ride' : 'Steal'}
                  ariaLabel="Ride or Steal Vehicle or Board Train"
                  onPress={onInteract}
                  className={
                    nearbyPrompt
                      ? 'h-[56px] w-[56px] border-amber-300 bg-amber-500 text-slate-950 animate-pulse'
                      : 'h-[50px] w-[50px] border-white/20 bg-[#0f172a]/78 text-amber-300 backdrop-blur-sm'
                  }
                >
                  <CarFront className="h-5 w-5" />
                </ActionButton>
                <HoldButton
                  sourceId="btn-sprint"
                  keyCode="ShiftLeft"
                  label="Run"
                  ariaLabel="Hold to Sprint"
                  setSourceKey={setSourceKey}
                  className="h-[52px] w-[52px] border-white/20 bg-[#0f172a]/78 text-slate-100 backdrop-blur-sm"
                  activeClassName="h-[52px] w-[52px] border-amber-300 bg-amber-400 text-slate-950"
                >
                  <Footprints className="h-5 w-5" />
                </HoldButton>
              </div>
              <HoldButton
                sourceId="btn-jump"
                keyCode="Space"
                label="Jump"
                ariaLabel="Jump"
                setSourceKey={setSourceKey}
                className="h-[68px] w-[68px] border-sky-300/60 bg-sky-600/80 text-white backdrop-blur-sm"
                activeClassName="h-[68px] w-[68px] border-white bg-sky-400 text-slate-950"
              >
                <ArrowBigUp className="h-7 w-7" />
              </HoldButton>
            </div>
          </>
        )}

        {controlMode === 'drive' && (
          <>
            <div className="flex items-center gap-1.5">
              <ActionButton
                label="Exit"
                ariaLabel="Exit Vehicle"
                onPress={onInteract}
                className="h-12 w-12 border-amber-400/50 bg-[#0f172a]/82 text-amber-300 backdrop-blur-sm"
              >
                <LogOut className="h-5 w-5" />
              </ActionButton>
              <HoldButton
                sourceId="btn-boost"
                keyCode="ShiftLeft"
                label="Boost"
                ariaLabel="Turbo Boost"
                setSourceKey={setSourceKey}
                className="h-12 w-14 border-amber-300/60 bg-amber-600/75 text-white backdrop-blur-sm"
                activeClassName="h-12 w-14 border-amber-200 bg-amber-400 text-slate-950"
              >
                <Flame className="h-5 w-5" />
              </HoldButton>
            </div>
            <div className="flex items-end gap-2">
              <div className="flex flex-col gap-1.5">
                <HoldButton
                  sourceId="btn-brake"
                  keyCode="Space"
                  label="Brake"
                  ariaLabel="Handbrake"
                  setSourceKey={setSourceKey}
                  className="h-[46px] w-[62px] border-rose-400/60 bg-rose-700/80 text-white backdrop-blur-sm"
                  activeClassName="h-[46px] w-[62px] border-rose-200 bg-rose-500 text-white"
                >
                  <Octagon className="h-4 w-4" />
                </HoldButton>
                <HoldButton
                  sourceId="btn-rev"
                  keyCode="KeyS"
                  label="Rev"
                  ariaLabel="Reverse"
                  setSourceKey={setSourceKey}
                  className="h-[52px] w-[62px] border-white/25 bg-[#0f172a]/82 text-slate-100 backdrop-blur-sm"
                  activeClassName="h-[52px] w-[62px] border-rose-300 bg-rose-500/90 text-white"
                >
                  <ArrowDown className="h-5 w-5" />
                </HoldButton>
              </div>
              <HoldButton
                sourceId="btn-gas"
                keyCode="KeyW"
                label="Gas"
                ariaLabel="Accelerate"
                setSourceKey={setSourceKey}
                className="h-[104px] w-[68px] border-emerald-300/70 bg-emerald-600/82 text-white backdrop-blur-sm"
                activeClassName="h-[104px] w-[68px] border-emerald-100 bg-emerald-400 text-slate-950"
              >
                <ArrowUp className="h-8 w-8" />
              </HoldButton>
            </div>
          </>
        )}

        {controlMode === 'train' && (
          <div className="flex items-end gap-2">
            <ActionButton
              label={camLabel}
              ariaLabel="Switch Camera View"
              onPress={onCycleCamera}
              className="h-[56px] w-[56px] border-white/20 bg-[#0f172a]/82 text-sky-300 backdrop-blur-sm"
            >
              <Eye className="h-5 w-5" />
            </ActionButton>
            <ActionButton
              label="Exit"
              ariaLabel="Exit Train"
              onPress={onInteract}
              className="h-[68px] w-[68px] border-amber-300 bg-amber-500 text-slate-950"
            >
              <LogOut className="h-6 w-6" />
            </ActionButton>
          </div>
        )}

        {controlMode === 'fly' && (
          <>
            <div className="flex items-center gap-1.5">
              <HoldButton
                sourceId="btn-turn-l"
                keyCode="KeyQ"
                label="Turn L"
                ariaLabel="Rotate Left"
                setSourceKey={setSourceKey}
                className="h-11 w-12 border-white/20 bg-[#0f172a]/78 text-slate-200 backdrop-blur-sm"
                activeClassName="h-11 w-12 border-sky-300 bg-sky-400 text-slate-950"
              >
                <RotateCcw className="h-4 w-4" />
              </HoldButton>
              <HoldButton
                sourceId="btn-turn-r"
                keyCode="KeyE"
                label="Turn R"
                ariaLabel="Rotate Right"
                setSourceKey={setSourceKey}
                className="h-11 w-12 border-white/20 bg-[#0f172a]/78 text-slate-200 backdrop-blur-sm"
                activeClassName="h-11 w-12 border-sky-300 bg-sky-400 text-slate-950"
              >
                <RotateCw className="h-4 w-4" />
              </HoldButton>
              <ActionButton
                label="Street"
                ariaLabel="Return to Street Mode"
                onPress={onToggleFly}
                className="h-11 w-12 border-sky-300 bg-sky-500 text-slate-950"
              >
                <Plane className="h-4 w-4" />
              </ActionButton>
            </div>
            <div className="flex items-end gap-1.5">
              <HoldButton
                sourceId="btn-fly-boost"
                keyCode="ShiftLeft"
                label="Fast"
                ariaLabel="Fast Fly"
                setSourceKey={setSourceKey}
                className="h-[52px] w-[50px] border-amber-300/60 bg-amber-600/75 text-white backdrop-blur-sm"
                activeClassName="h-[52px] w-[50px] border-amber-200 bg-amber-400 text-slate-950"
              >
                <Flame className="h-4 w-4" />
              </HoldButton>
              <div className="flex flex-col gap-1.5">
                <HoldButton
                  sourceId="btn-fly-up"
                  keyCode="Space"
                  label="Up"
                  ariaLabel="Fly Up"
                  setSourceKey={setSourceKey}
                  className="h-[54px] w-[62px] border-sky-300/60 bg-sky-600/80 text-white backdrop-blur-sm"
                  activeClassName="h-[54px] w-[62px] border-white bg-sky-400 text-slate-950"
                >
                  <ChevronUp className="h-5 w-5" />
                </HoldButton>
                <HoldButton
                  sourceId="btn-fly-down"
                  keyCode="KeyC"
                  label="Down"
                  ariaLabel="Fly Down"
                  setSourceKey={setSourceKey}
                  className="h-[54px] w-[62px] border-white/25 bg-[#0f172a]/82 text-slate-100 backdrop-blur-sm"
                  activeClassName="h-[54px] w-[62px] border-sky-300 bg-sky-400 text-slate-950"
                >
                  <ChevronDown className="h-5 w-5" />
                </HoldButton>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
