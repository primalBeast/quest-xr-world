import { describe, expect, it } from "vitest";
import { MENU_DEBOUNCE_MS, MenuToggle, menuButtonDown, menuShouldShow } from "../src/shared/menuToggle.ts";

describe("VR menu button", () => {
  it("opens only on a released rising edge and ignores chatter inside the debounce", () => {
    const toggle = new MenuToggle();
    expect(toggle.press(true, 0)).toBe(false);
    expect(toggle.press(false, 10)).toBe(false);
    expect(toggle.press(true, 20)).toBe(true);
    expect(toggle.press(true, 40)).toBe(false);
    expect(toggle.press(false, 60)).toBe(false);
    expect(toggle.press(true, 80)).toBe(false);
    expect(toggle.press(false, 200)).toBe(false);
    expect(toggle.press(true, 200 + MENU_DEBOUNCE_MS)).toBe(true);
  });

  it("does not treat a light touch, squeeze noise, or a closed-menu snap as an open", () => {
    expect(menuButtonDown({ pressed: true, value: 0.2 })).toBe(false);
    expect(menuButtonDown({ pressed: true, value: 0.95 })).toBe(true);
    expect(menuButtonDown({ pressed: true })).toBe(true);
    expect(menuButtonDown(undefined)).toBe(false);
    expect(menuShouldShow(false)).toBe(false);
    expect(menuShouldShow(true)).toBe(true);
  });

  it("stays closed after a reset until the button is released and pressed again", () => {
    const toggle = new MenuToggle();
    toggle.press(false, 0);
    expect(toggle.press(true, 10)).toBe(true);
    toggle.reset();
    expect(toggle.press(true, 20)).toBe(false);
    toggle.press(false, 30);
    expect(toggle.press(true, 30 + MENU_DEBOUNCE_MS)).toBe(true);
  });
});
