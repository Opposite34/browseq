import { LIMITS, clamp, makeFilter, sortByFreq } from './eq.js';

const TYPE_BY_CODE = {
  PK: 'peak',
  PEQ: 'peak',
  MODAL: 'peak',
  LS: 'lowshelf',
  LSC: 'lowshelf',
  LSQ: 'lowshelf',
  HS: 'highshelf',
  HSC: 'highshelf',
  HSQ: 'highshelf',
};

const CODE_BY_TYPE = { peak: 'PK', lowshelf: 'LSC', highshelf: 'HSC' };

const NUMBER = '([-+]?\\d*\\.?\\d+)';
const PREAMP_LINE = new RegExp(`^preamp\\s*:\\s*${NUMBER}\\s*db$`, 'i');
const FILTER_LINE = new RegExp(
  `^filter\\s*\\d*\\s*:\\s*(on|off)\\s+(\\w+)\\s+fc\\s+${NUMBER}\\s*hz\\s+gain\\s+${NUMBER}\\s*db(?:\\s+q\\s+${NUMBER})?$`,
  'i',
);

export function parseEq(text) {
  let preamp = 0;
  const filters = [];
  let skipped = 0;

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line === '' || line.startsWith('#')) continue;

    const preampMatch = line.match(PREAMP_LINE);
    if (preampMatch) {
      preamp += Number(preampMatch[1]);
      continue;
    }

    const filterMatch = line.match(FILTER_LINE);
    const type = filterMatch && TYPE_BY_CODE[filterMatch[2].toUpperCase()];
    if (!type) {
      skipped++;
      continue;
    }

    const [, state, , freq, gain, q] = filterMatch;
    filters.push(
      makeFilter({
        enabled: state.toUpperCase() === 'ON',
        type,
        freq: Number(freq),
        gain: Number(gain),
        q: q === undefined ? undefined : Number(q),
      }),
    );
  }

  return { eq: { preamp: clamp(preamp, LIMITS.preamp), filters: sortByFreq(filters) }, skipped };
}

function fixed(value, digits) {
  const rounded = Number(value.toFixed(digits));
  return (rounded === 0 ? 0 : rounded).toFixed(digits);
}

export function serializeEq({ preamp, filters }) {
  const lines = [`Preamp: ${fixed(preamp, 1)} dB`];
  sortByFreq(filters).forEach((filter, index) => {
    const state = filter.enabled ? 'ON' : 'OFF';
    lines.push(
      `Filter ${index + 1}: ${state} ${CODE_BY_TYPE[filter.type]} Fc ${Math.round(filter.freq)} Hz ` +
        `Gain ${fixed(filter.gain, 1)} dB Q ${fixed(filter.q, 2)}`,
    );
  });
  return lines.join('\n') + '\n';
}
