/**
 * Remembers whether the phone's bottom navigation tabs are tucked away at the side.
 * The choice is stored only in this browser. Storage can be missing or blocked
 * (private windows, blocked site data), so every call is safe to make without it.
 */
export const ADMIN_NAV_COLLAPSED_KEY = "zayvi.admin.mobile-nav.collapsed";

type StorageLike = Pick<Storage, "getItem" | "setItem"> | null | undefined;

/** True only when the saved value is exactly "1". Anything else, or no storage, means expanded. */
export function readNavCollapsed(storage: StorageLike): boolean {
  try {
    return storage?.getItem(ADMIN_NAV_COLLAPSED_KEY) === "1";
  } catch {
    return false;
  }
}

export function writeNavCollapsed(storage: StorageLike, collapsed: boolean): void {
  try {
    storage?.setItem(ADMIN_NAV_COLLAPSED_KEY, collapsed ? "1" : "0");
  } catch {
    /* storage unavailable: the choice just lasts until the page is reloaded */
  }
}

/** window.localStorage, or null where reading it throws or there is no window. */
export function browserStorage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}
