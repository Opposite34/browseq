export const FILTER_TYPES = ['peak', 'lowshelf', 'highshelf'];
export const DEFAULT_Q = 0.707;

export const LIMITS = {
  freq: [20, 20000],
  gain: [-30, 30],
  q: [0.1, 10],
  preamp: [-30, 10],
};

export function clamp(value, [min, max]) {
  return Math.min(max, Math.max(min, value));
}

export function makeFilter({ enabled = true, type = 'peak', freq = 1000, gain = 0, q = DEFAULT_Q } = {}) {
  return {
    enabled,
    type,
    freq: clamp(freq, LIMITS.freq),
    gain: clamp(gain, LIMITS.gain),
    q: clamp(q, LIMITS.q),
  };
}

export function emptyEq() {
  return { preamp: 0, filters: [] };
}

export function sortByFreq(filters) {
  return [...filters].sort((a, b) => a.freq - b.freq);
}
