import { useCallback, useEffect, useRef, useState } from 'react';

export interface TimelineState {
  timelineIdx: number;
  isPlayingTimeline: boolean;
  pulseTrigger: number;
}

export interface TimelineActions {
  setTimelineIdx: (idx: number) => void;
  setIsPlayingTimeline: (v: boolean) => void;
  scrubTo: (idx: number) => void;
  startReplay: () => void;
  stopReplay: () => void;
  toggleReplay: () => void;
  pulse: () => void;
}

const MIN_IDX = 1;
const MAX_IDX = 10;
const REPLAY_INTERVAL_MS = 650;

/**
 * Manages the temporal replay player (Jan–Oct 2026).
 * Auto-stops when the timeline reaches MAX_IDX.
 */
export function useTimeline(initialIdx = MAX_IDX): TimelineState & TimelineActions {
  const safeInitial = Math.min(MAX_IDX, Math.max(MIN_IDX, initialIdx));
  const [timelineIdx, setTimelineIdx] = useState(safeInitial);
  const [isPlayingTimeline, setIsPlayingTimeline] = useState(false);
  const [pulseTrigger, setPulseTrigger] = useState(0);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (!isPlayingTimeline) {
      if (intervalRef.current) clearInterval(intervalRef.current);
      return;
    }
    intervalRef.current = setInterval(() => {
      setTimelineIdx((prev) => {
        if (prev >= MAX_IDX) {
          setIsPlayingTimeline(false);
          return MAX_IDX;
        }
        return prev + 1;
      });
    }, REPLAY_INTERVAL_MS);
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [isPlayingTimeline]);

  const scrubTo = useCallback((idx: number) => {
    setIsPlayingTimeline(false);
    setTimelineIdx(Math.min(MAX_IDX, Math.max(MIN_IDX, Math.round(idx))));
  }, []);

  const startReplay = useCallback(() => {
    setTimelineIdx(MIN_IDX);
    setIsPlayingTimeline(true);
  }, []);

  const stopReplay = useCallback(() => {
    setIsPlayingTimeline(false);
  }, []);

  const toggleReplay = useCallback(() => {
    if (isPlayingTimeline) {
      setIsPlayingTimeline(false);
    } else {
      setTimelineIdx(MIN_IDX);
      setIsPlayingTimeline(true);
    }
  }, [isPlayingTimeline]);

  const pulse = useCallback(() => setPulseTrigger((p) => p + 1), []);

  return {
    timelineIdx,
    isPlayingTimeline,
    pulseTrigger,
    setTimelineIdx,
    setIsPlayingTimeline,
    scrubTo,
    startReplay,
    stopReplay,
    toggleReplay,
    pulse,
  };
}
