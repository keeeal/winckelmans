// Step to the next absolute tick in the requested direction. The caller
// wraps at 180 or 360 depending on the tool.
export function stepAngle(current: number, step: number) {
  if (!step) return current;
  return step > 0
    ? (Math.floor(current / step) + 1) * step
    : (Math.ceil(current / -step) - 1) * -step;
}
