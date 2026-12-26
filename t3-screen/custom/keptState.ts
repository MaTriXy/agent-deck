import { useSyncExternalStore } from "react";

/** Page state that has to survive leaving the page, such as what is open. Gone on reload. */
const values = new Map<string, unknown>();
const listeners = new Set<() => void>();

export const readKept = <T>(key: string, initial: T): T =>
  values.has(key) ? (values.get(key) as T) : initial;

export function setKept(key: string, value: unknown) {
  values.set(key, value);
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** `initial` has to be the same value on every render. */
export function useKept<T>(key: string, initial: T): [T, (value: T) => void] {
  const value = useSyncExternalStore(subscribe, () => readKept(key, initial));
  return [value, (next) => setKept(key, next)];
}

/** Where the person was in the pile when they opened a thread from it. */
export interface PileVisit {
  readonly threadKey: string;
  readonly scrollTop: number;
  /** The row they left from, then the ones below it in case that one is gone. */
  readonly rows: ReadonlyArray<string>;
}

let visit: PileVisit | null = null;
export const rememberVisit = (next: PileVisit) => {
  visit = next;
};
export const openedFromPile = (threadKey: string) => visit?.threadKey === threadKey;
let returning = false;
export const returnToPile = () => {
  returning = true;
};
/** The visit to restore, once, and only when the person used the way back. */
export function takeReturn(): PileVisit | null {
  const found = returning ? visit : null;
  returning = false;
  return found;
}
