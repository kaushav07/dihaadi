/** Events passing between the Phaser game and the Preact UI. Add new ones here. */
export type BridgeEvents = {
  /** Game to UI: the Player used the laptop. */
  "laptop:open": undefined;
  /** UI to game: the open panel was closed. */
  "panel:closed": undefined;
};

type Handler<T> = (payload: T) => void;

/** A tiny typed event bus. One instance is created in main.tsx and handed to both sides. */
export type Bridge = {
  on<K extends keyof BridgeEvents>(event: K, handler: Handler<BridgeEvents[K]>): () => void;
  emit<K extends keyof BridgeEvents>(event: K, payload: BridgeEvents[K]): void;
};

export function createBridge(): Bridge {
  const handlers = new Map<keyof BridgeEvents, Set<Handler<never>>>();
  return {
    on(event, handler) {
      const set = handlers.get(event) ?? new Set();
      set.add(handler as Handler<never>);
      handlers.set(event, set);
      return () => {
        set.delete(handler as Handler<never>);
      };
    },
    emit(event, payload) {
      for (const h of [...(handlers.get(event) ?? [])]) (h as Handler<typeof payload>)(payload);
    },
  };
}
