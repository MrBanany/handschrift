/**
 * For long work in small bites: await it in the loop, and every `ms` it lets taps, scrolling and drawing through.
 * A message, not a timer: setTimeout waits a second in a hidden tab, requestAnimationFrame never fires there.
 */
export function breather(ms = 12) {
  let from = performance.now();
  return async () => {
    if (performance.now() - from < ms) return;
    await new Promise((ok) => { const ch = new MessageChannel(); ch.port1.onmessage = ok; ch.port2.postMessage(0); });
    from = performance.now();
  };
}
