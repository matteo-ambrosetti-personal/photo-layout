import { useEffect, useState } from 'react';

/* Load pictures only once an element comes near the screen: folders and albums can hold thousands of photos. */
const seenCallbacks = new WeakMap<Element, () => void>();
let seenObserver: IntersectionObserver | null = null;

export function useSeen(ref: React.RefObject<HTMLElement | null>): boolean {
  const [seen, setSeen] = useState(typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    const el = ref.current;
    if (!el || seen) return;
    seenObserver ??= new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) seenCallbacks.get(e.target)?.();
      },
      { rootMargin: '300px' },
    );
    const obs = seenObserver;
    seenCallbacks.set(el, () => {
      obs.unobserve(el);
      setSeen(true);
    });
    obs.observe(el);
    return () => {
      obs.unobserve(el);
      seenCallbacks.delete(el);
    };
  }, [ref, seen]);
  return seen;
}
