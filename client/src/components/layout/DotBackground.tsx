import { useEffect, useRef } from 'react';

/**
 * Dotted page background whose dots light up around the mouse pointer.
 * One fixed layer behind the app (styles in index.css, `.gw-dots`). The pointer position is written
 * to CSS variables at most once per animation frame. Touch screens get the static dot grid only.
 */
export function DotBackground() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    let frame = 0;
    let x = 0;
    let y = 0;
    const paint = (): void => {
      frame = 0;
      el.style.setProperty('--mx', `${x}px`);
      el.style.setProperty('--my', `${y}px`);
      el.dataset.active = 'true';
    };
    const move = (e: PointerEvent): void => {
      x = e.clientX;
      y = e.clientY;
      if (!frame) frame = requestAnimationFrame(paint);
    };
    const leave = (): void => {
      el.dataset.active = 'false';
    };
    window.addEventListener('pointermove', move, { passive: true });
    document.documentElement.addEventListener('pointerleave', leave);
    window.addEventListener('blur', leave);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', move);
      document.documentElement.removeEventListener('pointerleave', leave);
      window.removeEventListener('blur', leave);
    };
  }, []);

  return <div ref={ref} aria-hidden className="gw-dots" data-active="false" />;
}
