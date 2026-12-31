import { useRef, useState } from 'react';
import { ArrowDown, ArrowUp, RotateCcw, Zap } from 'lucide-react';
import type { RoamTelemetry, VirtualRoamInput } from '../scene/rigTypes';

interface RoamHudProps {
  telemetry: RoamTelemetry;
  onVirtualInputChange: (input: VirtualRoamInput) => void;
  onResetOrigin: () => void;
  onExitRoam: () => void;
}

const JOYSTICK_RADIUS = 46;

export function RoamHud({
  telemetry,
  onVirtualInputChange,
  onResetOrigin,
  onExitRoam,
}: RoamHudProps) {
  const inputRef = useRef<VirtualRoamInput>({
    x: 0,
    y: 0,
    up: false,
    down: false,
    sprint: false,
  });
  const baseRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const [held, setHeld] = useState({ up: false, down: false, sprint: false });

  const emit = () => {
    onVirtualInputChange({ ...inputRef.current });
  };

  const updateStickFromEvent = (clientX: number, clientY: number) => {
    const el = baseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > JOYSTICK_RADIUS) {
      dx = (dx / dist) * JOYSTICK_RADIUS;
      dy = (dy / dist) * JOYSTICK_RADIUS;
    }
    setKnob({ x: dx, y: dy });
    inputRef.current.x = dx / JOYSTICK_RADIUS;
    inputRef.current.y = -dy / JOYSTICK_RADIUS;
    emit();
  };

  const handleStickDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    pointerIdRef.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    updateStickFromEvent(e.clientX, e.clientY);
  };

  const handleStickMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    updateStickFromEvent(e.clientX, e.clientY);
  };

  const handleStickEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    pointerIdRef.current = null;
    setKnob({ x: 0, y: 0 });
    inputRef.current.x = 0;
    inputRef.current.y = 0;
    emit();
  };

  const setHoldFlag = (key: 'up' | 'down' | 'sprint', active: boolean) => {
    inputRef.current[key] = active;
    setHeld((prev) => (prev[key] === active ? prev : { ...prev, [key]: active }));
    emit();
  };

  return (
    <>
      {/* Subtle compact telemetry & origin pill-free bar centered low on desktop, top-mid on mobile */}
      <div
        className="pointer-events-auto fixed left-1/2 z-20 -translate-x-1/2 top-[72px] lg:top-auto lg:bottom-5 rounded-xl border border-white/12 px-3.5 py-1.5 text-slate-100"
        style={{ backgroundColor: 'rgba(14, 19, 25, 0.84)' }}
      >
        <div className="flex items-center gap-3 text-[11px] whitespace-nowrap">
          <div className="hidden lg:flex items-center gap-2 text-slate-300 pr-2 border-r border-white/12">
            <span>
              <kbd className="font-mono text-slate-100">WASD</kbd> Move
            </span>
            <span aria-hidden="true" className="text-white/20">·</span>
            <span>
              <kbd className="font-mono text-slate-100">Space</kbd>/<kbd className="font-mono text-slate-100">C</kbd> Altitude
            </span>
            <span aria-hidden="true" className="text-white/20">·</span>
            <span>
              <kbd className="font-mono text-slate-100">Shift</kbd> Boost
            </span>
          </div>
          <div className="flex items-center gap-3 font-mono tabular-nums text-slate-300">
            <span>
              Alt <strong className="text-slate-100">{telemetry.altitude.toFixed(1)}m</strong>
            </span>
            <span>
              Spd <strong className="text-slate-100">{telemetry.speed.toFixed(1)}</strong>
            </span>
          </div>
          <button
            type="button"
            onClick={onResetOrigin}
            aria-label="Reset dragon to origin"
            className="flex items-center gap-1 rounded-md border border-white/12 px-2 py-1 text-[11px] text-slate-200 hover:bg-white/10 cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" />
            <span className="hidden sm:inline">Origin</span>
          </button>
          <button
            type="button"
            onClick={onExitRoam}
            className="hidden lg:inline-flex rounded-md bg-white/12 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-white/20 cursor-pointer"
          >
            Exit Roam
          </button>
        </div>
      </div>

      {/* Bottom-left: Thumb Virtual Joystick (touch-friendly, works on desktop mouse too) */}
      <div
        className="pointer-events-auto fixed left-5 z-20 lg:hidden"
        style={{ bottom: 'max(24px, env(safe-area-inset-bottom))' }}
      >
        <div
          ref={baseRef}
          onPointerDown={handleStickDown}
          onPointerMove={handleStickMove}
          onPointerUp={handleStickEnd}
          onPointerCancel={handleStickEnd}
          role="application"
          aria-label="Movement joystick"
          className="relative flex h-28 w-28 items-center justify-center rounded-full border border-white/20 touch-none select-none"
          style={{ backgroundColor: 'rgba(14, 19, 25, 0.56)' }}
        >
          <div className="h-14 w-14 rounded-full border border-white/10 pointer-events-none" />
          <div
            className="absolute h-12 w-12 rounded-full bg-[#f59e0b]/90 border-2 border-[#0e1319] shadow-lg pointer-events-none"
            style={{
              transform: `translate(${knob.x}px, ${knob.y}px)`,
            }}
          />
        </div>
      </div>

      {/* Bottom-right: Thumb Altitude & Boost Controls */}
      <div
        className="pointer-events-auto fixed right-5 z-20 flex items-end gap-2.5 lg:hidden touch-none select-none"
        style={{ bottom: 'max(24px, env(safe-area-inset-bottom))' }}
      >
        <button
          type="button"
          onPointerDown={(e) => {
            e.stopPropagation();
            e.currentTarget.setPointerCapture(e.pointerId);
            setHoldFlag('sprint', true);
          }}
          onPointerUp={() => setHoldFlag('sprint', false)}
          onPointerCancel={() => setHoldFlag('sprint', false)}
          aria-label="Hold to boost speed"
          className={`flex h-14 w-14 flex-col items-center justify-center rounded-2xl border text-[10px] font-semibold transition-colors ${
            held.sprint
              ? 'border-[#f59e0b] bg-[#f59e0b] text-[#0e1319]'
              : 'border-white/20 text-slate-100'
          }`}
          style={held.sprint ? undefined : { backgroundColor: 'rgba(14, 19, 25, 0.72)' }}
        >
          <Zap className="h-4 w-4" />
          <span className="mt-0.5">Boost</span>
        </button>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.currentTarget.setPointerCapture(e.pointerId);
              setHoldFlag('up', true);
            }}
            onPointerUp={() => setHoldFlag('up', false)}
            onPointerCancel={() => setHoldFlag('up', false)}
            aria-label="Hold to ascend"
            className={`flex h-14 w-14 flex-col items-center justify-center rounded-2xl border text-[10px] font-semibold transition-colors ${
              held.up
                ? 'border-[#f59e0b] bg-[#f59e0b] text-[#0e1319]'
                : 'border-white/20 text-slate-100'
            }`}
            style={held.up ? undefined : { backgroundColor: 'rgba(14, 19, 25, 0.72)' }}
          >
            <ArrowUp className="h-5 w-5" />
          </button>
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.currentTarget.setPointerCapture(e.pointerId);
              setHoldFlag('down', true);
            }}
            onPointerUp={() => setHoldFlag('down', false)}
            onPointerCancel={() => setHoldFlag('down', false)}
            aria-label="Hold to descend"
            className={`flex h-14 w-14 flex-col items-center justify-center rounded-2xl border text-[10px] font-semibold transition-colors ${
              held.down
                ? 'border-[#f59e0b] bg-[#f59e0b] text-[#0e1319]'
                : 'border-white/20 text-slate-100'
            }`}
            style={held.down ? undefined : { backgroundColor: 'rgba(14, 19, 25, 0.72)' }}
          >
            <ArrowDown className="h-5 w-5" />
          </button>
        </div>
      </div>
    </>
  );
}
