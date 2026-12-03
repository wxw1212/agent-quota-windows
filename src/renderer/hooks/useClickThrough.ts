import { useEffect } from 'react';

/**
 * Transparent overlay windows (island, dock, callout, desktop cards) must not swallow
 * clicks in their empty, see-through areas. The window ignores the mouse (with events
 * forwarded so hover still works) until the pointer is over something actually drawn.
 *
 * Anything marked `data-passthrough`, plus html/body/#root, counts as empty.
 */
export function useClickThrough(enabled: boolean): void {
  useEffect(() => {
    if (!enabled || !window.quotabar?.setIgnoreMouse) return;
    let ignoring: boolean | null = null;

    const apply = (ignore: boolean) => {
      if (ignoring === ignore) return;
      ignoring = ignore;
      void window.quotabar.setIgnoreMouse(ignore);
    };

    const isEmpty = (el: Element | null): boolean => {
      if (!el) return true;
      if (el === document.documentElement || el === document.body || (el as HTMLElement).id === 'root') return true;
      return (el as HTMLElement).dataset?.passthrough !== undefined;
    };

    const onMove = (e: MouseEvent) => {
      // Never flip mid-drag: the press started on something drawn.
      if (e.buttons !== 0 && ignoring === false) return;
      apply(isEmpty(e.target as Element));
    };
    const onLeave = () => apply(true);

    apply(true);
    window.addEventListener('mousemove', onMove, true);
    document.addEventListener('mouseleave', onLeave);
    return () => {
      window.removeEventListener('mousemove', onMove, true);
      document.removeEventListener('mouseleave', onLeave);
      void window.quotabar.setIgnoreMouse(false);
    };
  }, [enabled]);
}
