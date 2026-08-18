export function load(callback: () => void, duration: number): () => void {
  const start = performance.now();
  let frame = 0;

  const update = (time: number): void => {
    if (time - start >= duration) {
      callback();
      return;
    }

    frame = requestAnimationFrame(update);
  };

  frame = requestAnimationFrame(update);

  return () => cancelAnimationFrame(frame);
}
