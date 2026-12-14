import { useEffect } from 'react';

/** Runs `draw` once, and with every frame while `running`. */
export function useFrames(draw: () => void, running: boolean) {
  useEffect(() => {
    draw();
    if (!running) return;
    let frame = requestAnimationFrame(function tick() {
      draw();
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [draw, running]);
}
