import { useEffect, useLayoutEffect, useRef } from 'react';

/** The raised patch behind the chosen option of a segmented row. It slides when the choice changes. */
export function Thumb() {
  const thumb = useRef<HTMLElement>(null);

  const place = (slide: boolean) => {
    const element = thumb.current;
    const row = element?.parentElement;
    const on = row?.querySelector<HTMLElement>('[aria-current]') ?? row?.querySelector(':checked')?.parentElement;
    if (!element || !on) return;
    element.style.transition = slide ? '' : 'none';
    element.style.width = `${on.offsetWidth}px`;
    element.style.transform = `translateX(${on.offsetLeft}px)`;
  };

  const placed = useRef(false);
  useLayoutEffect(() => {
    place(placed.current);
    placed.current = true;
  });
  // Another width, language or font moves the options without a choice, so the patch follows at once.
  useEffect(() => {
    const row = thumb.current?.parentElement;
    if (!row || typeof ResizeObserver === 'undefined') return;
    let width = row.offsetWidth;
    const observer = new ResizeObserver(() => {
      if (row.offsetWidth === width) return;
      width = row.offsetWidth;
      place(false);
    });
    observer.observe(row);
    return () => observer.disconnect();
  }, []);

  return <i className="thumb" ref={thumb} aria-hidden />;
}
