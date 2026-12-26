function median(values) {
  const sorted = values.slice().sort((a, b) => a - b);
  return sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;
}

function detectGrid(image, width, height) {
  if (!image || width < 80 || height < 80) return null;
  const pixels = image.data || image;
  const gray = new Uint8Array(width * height);
  for (let i = 0; i < gray.length; i++) {
    const p = i * 4;
    gray[i] = (pixels[p] * 77 + pixels[p + 1] * 150 + pixels[p + 2] * 29) >> 8;
  }
  function lines(vertical, from, to, threshold) {
    const length = vertical ? width : height;
    const cross = vertical ? height : width;
    const radius = Math.max(2, Math.round(Math.min(width, height) / 350));
    const stride = Math.max(1, Math.floor((to - from) / 100));
    const scores = [];
    const pixel = (a, b) => gray[vertical ? b * width + a : a * width + b];
    for (let a = radius; a < length - radius; a++) {
      let score = 0;
      let samples = 0;
      for (let b = Math.max(0, from); b < Math.min(cross, to); b += stride) {
        const c = pixel(a, b);
        const l = pixel(a - radius, b);
        const r = pixel(a + radius, b);
        const line = Math.min(Math.abs(c - l), Math.abs(c - r));
        const step = Math.abs(l - r);
        if (line >= 5 || step >= 14) score += line >= 5 ? 1 : 0.6;
        samples++;
      }
      if (samples && score / samples >= threshold) scores.push({ pos: a, score: score / samples });
    }
    const result = [];
    scores.forEach(line => {
      const last = result[result.length - 1];
      if (last && line.pos - last.last <= radius * 2) {
        last.last = line.pos;
        if (line.score > last.score) { last.pos = line.pos; last.score = line.score; }
      } else result.push({ ...line, last: line.pos });
    });
    return result;
  }
  const vertical = lines(true, Math.round(height * 0.04), Math.round(height * 0.96), 0.43);
  let best = null;
  for (let i = 0; i < vertical.length; i++) {
    for (let j = i + 1; j < vertical.length; j++) {
      const spacing = vertical[j].pos - vertical[i].pos;
      if (spacing < width * 0.07 || spacing > width * 0.42) continue;
      const run = [vertical[i], vertical[j]];
      const tolerance = Math.max(3, spacing * 0.035);
      for (let k = 2; k <= 7; k++) {
        const target = vertical[i].pos + spacing * k;
        const next = vertical.find(line => Math.abs(line.pos - target) <= tolerance);
        if (!next) break;
        run.push(next);
      }
      if (run.length < 3) continue;
      const score = run.length * 2 + run.reduce((sum, line) => sum + line.score, 0) / run.length;
      if (!best || score > best.score) best = { run, score };
    }
  }
  if (!best) return null;
  const left = best.run[0].pos / width;
  const right = best.run[best.run.length - 1].pos / width;
  const count = best.run.length - 1;
  let edges = [];
  if (left > 0.045) {
    const x0 = Math.round(width * 0.015);
    const x1 = Math.round(width * left * 0.90);
    const horizontal = lines(false, x0, x1, 0.56).map(line => line.pos);
    const gaps = horizontal.slice(1).map((pos, i) => pos - horizontal[i]);
    const typical = median(gaps);
    if (horizontal.length >= 4 && typical >= height * 0.025 && typical <= height * 0.30) {
      // Remove a short header or a clipped row at the image edges.
      while (horizontal.length >= 3 && horizontal[1] - horizontal[0] < typical * 0.7) horizontal.shift();
      while (horizontal.length >= 3 && horizontal[horizontal.length - 1] - horizontal[horizontal.length - 2] < typical * 0.7) horizontal.pop();
      if (horizontal.length >= 3 && horizontal.length <= 21) edges = horizontal.map(pos => pos / height);
    }
  }
  return { left, right, count, edges };
}

module.exports = { detectGrid };
