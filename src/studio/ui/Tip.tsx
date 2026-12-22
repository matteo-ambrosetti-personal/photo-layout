import { useEffect, useState } from 'react';

/** Marks a control with a short explanation: a name, and what it does. */
export const tip = (name: string, what?: string) => ({ 'data-tip': what ? `${name}|${what}` : name });

interface Shown {
  name: string;
  what?: string;
  x: number;
  y: number;
  side: 'right' | 'below' | 'above';
}

/** One explanation for the whole page, beside whatever the pointer or the keyboard is on. */
export function Tips() {
  const [shown, setShown] = useState<Shown | null>(null);
  useEffect(() => {
    let timer = 0;
    let on: Element | null = null;
    const hide = () => {
      window.clearTimeout(timer);
      on = null;
      setShown(null);
    };
    const show = (e: Event) => {
      if (e instanceof PointerEvent && (e.pointerType === 'touch' || e.buttons)) return;
      const el = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-tip]') : null;
      if (el === on) return;
      hide();
      if (!el || (e.type === 'focusin' && !(e.target as Element).matches(':focus-visible'))) return;
      on = el;
      timer = window.setTimeout(
        () => {
          const [name, what] = el.dataset.tip!.split('|');
          const b = el.getBoundingClientRect();
          if (!b.width) return;
          if (el.closest('.rail') && window.innerWidth > 760) setShown({ name, what, x: b.right + 10, y: b.top + b.height / 2, side: 'right' });
          else {
            const above = b.bottom + 90 > window.innerHeight;
            setShown({ name, what, x: Math.min(window.innerWidth - 130, Math.max(130, b.left + b.width / 2)), y: above ? b.top - 8 : b.bottom + 8, side: above ? 'above' : 'below' });
          }
        },
        e.type === 'focusin' ? 0 : 200,
      );
    };
    // A finger cannot hover: it sees the name for a moment after the tap.
    const press = (e: PointerEvent) => {
      hide();
      if (e.pointerType !== 'touch') return;
      const el = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-tip]') : null;
      if (!el) return;
      const b = el.getBoundingClientRect();
      const above = b.top > 110;
      setShown({ name: el.dataset.tip!.split('|')[0], x: Math.min(window.innerWidth - 80, Math.max(80, b.left + b.width / 2)), y: above ? b.top - 8 : b.bottom + 8, side: above ? 'above' : 'below' });
      timer = window.setTimeout(hide, 1400);
    };
    const key = (e: KeyboardEvent) => e.key === 'Escape' && hide();
    document.addEventListener('pointerover', show);
    document.addEventListener('focusin', show);
    document.addEventListener('pointerdown', press);
    document.addEventListener('focusout', hide);
    document.addEventListener('keydown', key);
    document.addEventListener('scroll', hide, true);
    return () => {
      hide();
      document.removeEventListener('pointerover', show);
      document.removeEventListener('focusin', show);
      document.removeEventListener('pointerdown', press);
      document.removeEventListener('focusout', hide);
      document.removeEventListener('keydown', key);
      document.removeEventListener('scroll', hide, true);
    };
  }, []);
  if (!shown) return null;
  return (
    <div className={`tip is-${shown.side}`} style={{ left: shown.x, top: shown.y }} aria-hidden>
      <strong>{shown.name}</strong>
      {shown.what && <span>{shown.what}</span>}
    </div>
  );
}
