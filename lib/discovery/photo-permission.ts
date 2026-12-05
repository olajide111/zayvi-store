/**
 * Browser-only saved note recording the supplier's written permission to use its product photos.
 * It is sent as the image evidence when the owner approves with the supplier photo. It is a record
 * of permission the owner actually holds; it never grants permission.
 */
export const PHOTO_PERMISSION_KEY = "zayvi.admin.photoPermission.v1";
export const MIN_PERMISSION_LENGTH = 10;
export const MAX_PERMISSION_LENGTH = 1000;

export function cleanPermissionNote(value: unknown): string {
  return typeof value === "string" ? value.trim().slice(0, MAX_PERMISSION_LENGTH) : "";
}

export function isUsablePermissionNote(value: unknown): boolean {
  return cleanPermissionNote(value).length >= MIN_PERMISSION_LENGTH;
}

export function loadPermissionNote(): string {
  try {
    return cleanPermissionNote(window.localStorage.getItem(PHOTO_PERMISSION_KEY));
  } catch {
    return "";
  }
}

export function savePermissionNote(value: string): boolean {
  try {
    const note = cleanPermissionNote(value);
    if (note) window.localStorage.setItem(PHOTO_PERMISSION_KEY, note);
    else window.localStorage.removeItem(PHOTO_PERMISSION_KEY);
    return true;
  } catch {
    return false;
  }
}
