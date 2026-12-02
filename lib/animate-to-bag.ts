/** Confirm a successful add without opening the bag or moving focus. */
export function animateToBag(image: string, from: Element | null, bag: Element | null) {
  if (!image || !from || !bag || typeof from.animate !== "function" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const start = from.getBoundingClientRect();
  const target = bag.getBoundingClientRect();
  if (!start.width || !target.width || target.bottom < 0 || target.top > window.innerHeight) return;

  const thumbnail = document.createElement("img");
  thumbnail.src = image;
  thumbnail.alt = "";
  thumbnail.setAttribute("aria-hidden", "true");
  const size = 52;
  const x = start.left + (start.width - size) / 2;
  const y = start.top + (start.height - size) / 2;
  Object.assign(thumbnail.style, {
    position: "fixed", left: `${x}px`, top: `${y}px`, width: `${size}px`, height: `${size}px`,
    objectFit: "cover", borderRadius: "10px", pointerEvents: "none", zIndex: "1500",
  });
  document.body.append(thumbnail);
  const dx = target.left + (target.width - size) / 2 - x;
  const dy = target.top + (target.height - size) / 2 - y;
  const flight = thumbnail.animate([
    { transform: "translate(0, 0) scale(1)", opacity: 1 },
    { transform: `translate(${dx}px, ${dy}px) scale(.32)`, opacity: .25 },
  ], { duration: 420, easing: "cubic-bezier(.25,.65,.25,1)" });
  void flight.finished.then(() => thumbnail.remove(), () => thumbnail.remove());
}
