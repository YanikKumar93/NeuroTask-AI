import React, { useEffect, useRef, useState } from 'react';

interface FlipUnitProps {
  value: string;
  label: string;
  animate: boolean;
}

const FlipUnit: React.FC<FlipUnitProps> = ({ value, label, animate }) => {
  const prevRef = useRef(value);
  const [prevValue, setPrevValue] = useState(value);
  const [flipKey, setFlipKey] = useState(0);

  useEffect(() => {
    if (value !== prevRef.current) {
      setPrevValue(prevRef.current);
      prevRef.current = value;
      if (animate) {
        setFlipKey((k) => k + 1);
      } else {
        setPrevValue(value);
      }
    }
  }, [value, animate]);

  const isFlipping = animate && flipKey > 0 && prevValue !== value;

  return (
    <div className="flex flex-col items-center gap-2">
      <div className="fliqlo-card" aria-label={`${value} ${label}`}>
        {/* Top static half (shows target value) */}
        <div className="fliqlo-half fliqlo-half-top">
          <span className="fliqlo-digit">{value}</span>
        </div>

        {/* Bottom static half (shows previous value while flipping, else current value) */}
        <div className="fliqlo-half fliqlo-half-bottom">
          <span className="fliqlo-digit">{isFlipping ? prevValue : value}</span>
        </div>

        {/* Animated split-flaps */}
        {isFlipping && (
          <React.Fragment key={flipKey}>
            <div className="fliqlo-half fliqlo-flap-top">
              <span className="fliqlo-digit">{prevValue}</span>
            </div>
            <div className="fliqlo-half fliqlo-flap-bottom">
              <span className="fliqlo-digit">{value}</span>
            </div>
          </React.Fragment>
        )}

        {/* Center split seam + hinge pins */}
        <div className="fliqlo-hinge-line" aria-hidden="true" />
        <span className="fliqlo-pin fliqlo-pin-left" aria-hidden="true" />
        <span className="fliqlo-pin fliqlo-pin-right" aria-hidden="true" />
      </div>
      <span className="text-[10px] font-semibold uppercase tracking-[0.22em] text-slate-400">
        {label}
      </span>
    </div>
  );
};

interface FliqloClockProps {
  totalSeconds: number;
  running: boolean;
  modeLabel: string;
  statusLabel: string;
}

export const FliqloClock: React.FC<FliqloClockProps> = ({
  totalSeconds,
  running,
  modeLabel,
  statusLabel,
}) => {
  const safeSeconds = Math.max(0, totalSeconds);
  const mins = Math.floor(safeSeconds / 60);
  const secs = safeSeconds % 60;
  const minStr = String(mins).padStart(2, '0');
  const secStr = String(secs).padStart(2, '0');

  return (
    <div
      role="timer"
      aria-live="off"
      className={`fliqlo-stage mx-auto w-full max-w-xl rounded-2xl px-5 py-7 sm:px-8 sm:py-9 transition-all duration-300 ${
        running ? 'fliqlo-stage-active' : ''
      }`}
    >
      <div className="mb-5 flex items-center justify-between text-[11px] font-semibold uppercase tracking-[0.18em]">
        <span className="text-slate-400">{modeLabel}</span>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 ${
            running
              ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30'
              : 'bg-white/5 text-slate-400 ring-1 ring-white/10'
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              running ? 'bg-emerald-400 animate-pulse' : 'bg-slate-500'
            }`}
          />
          {statusLabel}
        </span>
      </div>

      <div className="flex items-center justify-center gap-3 sm:gap-5">
        <FlipUnit value={minStr} label="MIN" animate={running} />
        <div className="flex flex-col gap-3 pb-6" aria-hidden="true">
          <span className="h-2.5 w-2.5 rounded-full bg-slate-500/80" />
          <span className="h-2.5 w-2.5 rounded-full bg-slate-500/80" />
        </div>
        <FlipUnit value={secStr} label="SEC" animate={running} />
      </div>
    </div>
  );
};
