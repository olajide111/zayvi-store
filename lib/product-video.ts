const hosts = ["tiktok.com", "youtube.com", "youtu.be", "instagram.com", "facebook.com", "fb.watch",
  "vimeo.com", "x.com", "twitter.com", "pinterest.com", "pin.it", "linkedin.com", "snapchat.com",
  "twitch.tv", "dailymotion.com", "dai.ly", "threads.net", "threads.com"];

export function parseProductVideoLink(value: unknown): string | null {
  if (typeof value !== "string" || value.trim().length > 500 || /[\s\\]/.test(value.trim())) return null;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" || url.username || url.password || url.port ||
        !hosts.some(host => url.hostname === host || url.hostname.endsWith("." + host)) ||
        (url.pathname === "/" && !url.search)) return null;
    return url.href.length <= 500 ? url.href : null;
  } catch {
    return null;
  }
}
