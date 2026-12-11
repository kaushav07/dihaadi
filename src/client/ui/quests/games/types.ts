/** What every mini-game component gets. `finish` hands over the 0 to 100 score; `quit` walks away. */
export type GameProps = {
  seed: string;
  finish: (score: number) => void;
  quit: () => void;
};

/** A ref callback that puts the keyboard on a button as it appears, so Enter or Space carries on. */
export function focusOnMount(el: HTMLElement | null) {
  el?.focus();
}
