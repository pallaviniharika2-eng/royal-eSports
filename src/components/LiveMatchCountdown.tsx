import React, { useEffect, useState } from 'react';
import { formatMatchCountdown } from '../lib/api';

/**
 * Coarse clock hook (default 30s) for status badges/buckets so large views
 * don't re-render their entire component tree every single second.
 */
export function useCoarseNow(intervalMs = 30_000): number {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const tick = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        setNowMs(Date.now());
      }
    };
    const timer = window.setInterval(tick, intervalMs);
    const onVis = () => {
      if (document.visibilityState === 'visible') {
        setNowMs(Date.now());
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [intervalMs]);

  return nowMs;
}

interface LiveMatchCountdownProps {
  startTime: string;
  status: string;
  roomLocked?: boolean;
  className?: string;
  showDotPrefix?: boolean;
  fallbackLabel?: string | null;
  fallbackClassName?: string;
}

/**
 * Isolated leaf countdown timer that ticks only for itself (1s when < 1h away,
 * 30s when >= 1h away, and 0 timers when finished/live).
 */
export const LiveMatchCountdown: React.FC<LiveMatchCountdownProps> = ({
  startTime,
  status,
  roomLocked = false,
  className = 'text-amber-300 font-semibold',
  showDotPrefix = false,
  fallbackLabel = null,
  fallbackClassName = 'text-amber-300 font-semibold',
}) => {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (status === 'Completed' || status === 'Cancelled' || status === 'Live' || roomLocked) {
      return;
    }
    const startMs = new Date(startTime).getTime();
    if (Number.isNaN(startMs)) return;

    let timerId: number | null = null;
    let cancelled = false;

    const scheduleNext = () => {
      if (cancelled) return;
      const now = Date.now();
      const diff = startMs - now;
      if (diff <= 0) return;
      // Only tick every second when <= 60 minutes remain (when seconds are displayed)
      const delay = diff <= 3_600_000 ? 1000 : 30_000;
      timerId = window.setTimeout(() => {
        setNowMs(Date.now());
        scheduleNext();
      }, delay);
    };

    scheduleNext();
    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [startTime, status, roomLocked]);

  const text = formatMatchCountdown(startTime, status, nowMs, roomLocked);
  if (!text) {
    if (fallbackLabel) {
      return <span className={fallbackClassName}>{fallbackLabel}</span>;
    }
    return null;
  }

  return (
    <>
      {showDotPrefix && <span aria-hidden="true">·</span>}
      <span className={className}>{text}</span>
    </>
  );
};
