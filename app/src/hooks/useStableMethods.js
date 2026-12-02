// app/src/hooks/useStableMethods.js
// The functions a context hands out, each with one identity for the provider's lifetime that always calls the
// latest version (like useStableCallback, for a whole object). With them, a context value can be memoized on its
// data alone: consumers re-render when the data changes, not on every provider render (fix/app-batch1).
// The keys must stay the same between renders.
import { useMemo, useRef } from "react";

export function useStableMethods(methods) {
  const ref = useRef(methods);
  ref.current = methods;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => Object.fromEntries(Object.keys(methods).map((k) => [k, (...args) => ref.current[k]?.(...args)])), []);
}

export default useStableMethods;
