/** Browser-only save and load of the owner's cost settings. Every call is safe if storage is blocked. */
import { COST_SETTINGS_STORAGE_KEY, parseCostSettings, type CostSettings } from "./cost-settings";

export function loadSavedCostSettings(): CostSettings {
  try {
    const raw = window.localStorage.getItem(COST_SETTINGS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = parseCostSettings(JSON.parse(raw));
    return parsed.ok ? parsed.settings : {};
  } catch {
    return {};
  }
}

export function saveCostSettings(settings: CostSettings): boolean {
  try {
    window.localStorage.setItem(COST_SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    return true;
  } catch {
    return false;
  }
}
