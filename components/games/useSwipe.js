import { useCallback, useEffect, useRef, useState } from "react";
function useSwipe(target, onSwipe, onMove, enabled = true) {
  const [state, setState] = useState({ active: false, dx: 0, dy: 0, nx: 0, ny: 0 });
  const start = useRef(null);
  const cb = useRef({ onSwipe, onMove, enabled });
  cb.current = { onSwipe, onMove, enabled };
  useEffect(() => {
    const el = target.current;
    if (!el) return;
    const measure = () => ({ w: el.clientWidth || 1, h: el.clientHeight || 1 });
    const down = (e) => {
      if (!cb.current.enabled) return;
      if (start.current) return;
      start.current = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId };
      el.setPointerCapture?.(e.pointerId);
      const { w, h } = measure();
      setState({ active: true, dx: 0, dy: 0, nx: 0, ny: 0 });
      void w;
      void h;
    };
    const move = (e) => {
      if (!cb.current.enabled || !start.current) return;
      const dx = e.clientX - start.current.x;
      const dy = e.clientY - start.current.y;
      const { w, h } = measure();
      setState({ active: true, dx, dy, nx: dx / w, ny: dy / h });
      cb.current.onMove?.(dx, dy);
      if (e.cancelable && e.pointerType !== "mouse") e.preventDefault();
    };
    const up = (e) => {
      const s = start.current;
      if (!s) return;
      start.current = null;
      el.releasePointerCapture?.(s.id);
      const dx = e.clientX - s.x;
      const dy = e.clientY - s.y;
      const durationMs = Math.max(16, performance.now() - s.t);
      setState({ active: false, dx: 0, dy: 0, nx: 0, ny: 0 });
      if (Math.hypot(dx, dy) < 18) return;
      cb.current.onSwipe({ dx, dy, durationMs }, measure());
    };
    const cancel = () => {
      start.current = null;
      setState({ active: false, dx: 0, dy: 0, nx: 0, ny: 0 });
    };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move, { passive: false });
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", cancel);
    el.addEventListener("pointerleave", cancel);
    return () => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", cancel);
      el.removeEventListener("pointerleave", cancel);
    };
  }, [target]);
  const reset = useCallback(() => setState({ active: false, dx: 0, dy: 0, nx: 0, ny: 0 }), []);
  return { ...state, reset };
}
export {
  useSwipe
};
