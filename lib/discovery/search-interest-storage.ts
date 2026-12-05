/** Browser-only save and load of the owner's Google Trends files. Safe if storage is blocked. */
import { parseSavedInterest, SEARCH_INTEREST_STORAGE_KEY, type SearchInterest } from "./search-interest";

export function loadSavedInterest(): SearchInterest[] {
  try {
    const raw = window.localStorage.getItem(SEARCH_INTEREST_STORAGE_KEY);
    return raw ? parseSavedInterest(JSON.parse(raw)) : [];
  } catch {
    return [];
  }
}

export function saveInterest(list: SearchInterest[]): boolean {
  try {
    window.localStorage.setItem(SEARCH_INTEREST_STORAGE_KEY, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}
