export const GRAPH_SAMPLE_RATE = 48000;

export function coefficients({ type, freq, gain, q }, sampleRate) {
  const A = 10 ** (gain / 40);
  const w0 = (2 * Math.PI * freq) / sampleRate;
  const c = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * q);
  const shelfAlpha = 2 * Math.sqrt(A) * alpha;

  let b, a;
  if (type === 'lowshelf') {
    b = [
      A * (A + 1 - (A - 1) * c + shelfAlpha),
      2 * A * (A - 1 - (A + 1) * c),
      A * (A + 1 - (A - 1) * c - shelfAlpha),
    ];
    a = [A + 1 + (A - 1) * c + shelfAlpha, -2 * (A - 1 + (A + 1) * c), A + 1 + (A - 1) * c - shelfAlpha];
  } else if (type === 'highshelf') {
    b = [
      A * (A + 1 + (A - 1) * c + shelfAlpha),
      -2 * A * (A - 1 + (A + 1) * c),
      A * (A + 1 + (A - 1) * c - shelfAlpha),
    ];
    a = [A + 1 - (A - 1) * c + shelfAlpha, 2 * (A - 1 - (A + 1) * c), A + 1 - (A - 1) * c - shelfAlpha];
  } else {
    b = [1 + alpha * A, -2 * c, 1 - alpha * A];
    a = [1 + alpha / A, -2 * c, 1 - alpha / A];
  }

  return { feedforward: b.map((x) => x / a[0]), feedback: a.map((x) => x / a[0]) };
}

function polynomialMagnitude([p0, p1, p2], w) {
  const real = p0 + p1 * Math.cos(w) + p2 * Math.cos(2 * w);
  const imaginary = p1 * Math.sin(w) + p2 * Math.sin(2 * w);
  return Math.hypot(real, imaginary);
}

export function magnitudeDb({ feedforward, feedback }, freq, sampleRate) {
  const w = (2 * Math.PI * freq) / sampleRate;
  return 20 * Math.log10(polynomialMagnitude(feedforward, w) / polynomialMagnitude(feedback, w));
}

export function responseDb(filters, freqs, sampleRate = GRAPH_SAMPLE_RATE) {
  const allCoefficients = filters.map((filter) => coefficients(filter, sampleRate));
  return freqs.map((freq) =>
    allCoefficients.reduce((sum, filterCoefficients) => sum + magnitudeDb(filterCoefficients, freq, sampleRate), 0),
  );
}
