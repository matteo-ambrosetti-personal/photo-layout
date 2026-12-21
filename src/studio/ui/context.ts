import { createContext, useContext, useMemo } from 'react';
import { useStore } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import { planOf } from '../book';
import type { Studio, StudioState } from '../store';

export const StudioContext = createContext<Studio | null>(null);

export function useStudio(): Studio {
  const s = useContext(StudioContext);
  if (!s) throw new Error('No studio');
  return s;
}

export const useStudioState = <T,>(pick: (s: StudioState) => T): T => useStore(useStudio().store, useShallow(pick));

export function usePlan() {
  const { kind } = useStudio();
  const doc = useStudioState((s) => s.doc);
  return useMemo(() => planOf(kind, doc), [kind, doc]);
}

let shared: CanvasRenderingContext2D | null = null;
/** One canvas for measuring text, shared by every page on screen. */
export const measurer = () => (shared ??= document.createElement('canvas').getContext('2d')!);
