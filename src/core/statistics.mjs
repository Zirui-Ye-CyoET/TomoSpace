export function histogram(raw, width, height, l, u, i, j) {
  const bins = new Uint32Array(256);
  let min = Infinity,
    max = -Infinity,
    count = 0;
  for (let pass = 0; pass < 2; pass++) {
    for (let y = height - u[j]; y < height - l[j]; y++) {
      for (let x = l[i], p = y * width + x; x < u[i]; x++, p++) {
        const value = raw[p];
        if (!Number.isFinite(value)) continue;
        if (!pass) {
          min = Math.min(min, value);
          max = Math.max(max, value);
          count++;
        } else bins[Math.round(((value - min) / (max - min || 1)) * 255)]++;
      }
    }
  }

  return { bins, min, max, count };
}
export function levels(sample) {
  sample.sort((a, b) => a - b);
  return {
    lo: sample[Math.floor(sample.length * 0.005)] ?? 0,
    hi: sample[Math.floor(sample.length * 0.995)] ?? 1,
  };
}
