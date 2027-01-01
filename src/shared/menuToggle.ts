// The VR menu opens only from a deliberate menu-button press.
// A release must be seen first, the press must cross a firm threshold,
// and a second toggle inside the debounce window is ignored.
export const MENU_DEBOUNCE_MS = 120;
export const MENU_PRESS_VALUE = 0.7;

export function menuButtonDown(button: { pressed?: boolean; value?: number } | undefined): boolean {
  if (!button) return false;
  // Quest reports an analog value. A mock that only sets pressed still counts.
  if (typeof button.value === "number" && button.value > 0) return button.value >= MENU_PRESS_VALUE;
  return button.pressed === true;
}

export class MenuToggle {
  private held = false;
  private armed = false;
  private releasedAt = Number.NEGATIVE_INFINITY;
  private lastToggle = Number.NEGATIVE_INFINITY;

  reset() {
    this.held = false;
    this.armed = false;
    this.releasedAt = Number.NEGATIVE_INFINITY;
    this.lastToggle = Number.NEGATIVE_INFINITY;
  }

  // Returns true only on a rising edge after a stable release.
  // A bounce that releases and presses again inside the debounce window is ignored.
  press(down: boolean, now: number): boolean {
    if (!down) {
      if (this.held) this.releasedAt = now;
      this.held = false;
      this.armed = true;
      return false;
    }
    if (!this.armed || this.held) return false;
    this.held = true;
    // Ignore a bounce that releases and presses again before the debounce ends.
    if (now - this.releasedAt < MENU_DEBOUNCE_MS) return false;
    this.lastToggle = now;
    return true;
  }
}

// Snap-back may move an open menu. It must never open a closed one.
export function menuShouldShow(open: boolean): boolean {
  return open;
}
