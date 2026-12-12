import type { ComponentType, FunctionComponent } from "preact";
import { useEffect, useState } from "preact/hooks";

/**
 * A component whose code loads on first use (a dynamic `import()`), so it stays out of the
 * boot bundle. Renders nothing until the chunk arrives, then the real component; once loaded,
 * later mounts render it straight away.
 */
export function lazy<P extends object>(load: () => Promise<ComponentType<P>>): FunctionComponent<P> {
  let loaded: ComponentType<P> | null = null;
  let pending: Promise<ComponentType<P>> | null = null;
  const fetchOnce = () => {
    pending ??= load().then(
      (c) => {
        loaded = c;
        return c;
      },
      (err: unknown) => {
        // A failed fetch (offline, a new deploy) is retried on the next mount.
        pending = null;
        throw err;
      },
    );
    return pending;
  };
  return function Lazy(props: P) {
    const [Component, setComponent] = useState<ComponentType<P> | null>(() => loaded);
    useEffect(() => {
      if (Component) return;
      let live = true;
      fetchOnce().then(
        (c) => {
          if (live) setComponent(() => c);
        },
        (err: unknown) => console.error(err),
      );
      return () => {
        live = false;
      };
    }, [Component]);
    return Component ? <Component {...props} /> : null;
  };
}
