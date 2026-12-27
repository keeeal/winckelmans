// Respond immediately, then allow repeats only for sustained scrolling.
export function rotationWheel() {
  let last = 0,
    previous = 0,
    repeatAt = 0;
  return (delta: number, coarse: boolean) => {
    const step = Math.sign(delta) * (coarse ? 15 : 1);
    if (!step) return 0;
    const now = performance.now();
    const fresh = step !== previous || now - last > (coarse ? 240 : 140);
    previous = step;
    last = now;
    if (!fresh && now < repeatAt) return 0;
    const delay = coarse ? (fresh ? 340 : 240) : fresh ? 110 : 32.5;
    repeatAt = now + delay;
    return step;
  };
}

export function arrowStep(e: KeyboardEvent) {
  if (
    e.target instanceof HTMLInputElement ||
    e.ctrlKey ||
    e.metaKey ||
    e.altKey
  )
    return 0;
  const sign = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
  if (sign) e.preventDefault();
  return sign * (e.shiftKey ? 15 : 1);
}
