import { COMPUTE_UNITS, NETWORK_UNITS, SAVE_VERSION } from './data.js';

export function D(value) {
  return new globalThis.Decimal(value);
}

export function createDefaultState() {
  const units = {};
  for (const u of COMPUTE_UNITS) {
    units[u.id] = {
      count: D(0),
      bought: 0,
      optimizeLevel: 0,
      twinLevel: 0,
      unlocked: u.tier === 1
    };
  }

  const networkUnits = {};
  for (const nu of NETWORK_UNITS) {
    networkUnits[nu.id] = {
      count: D(0),
      bought: 0
    };
  }

  return {
    version: SAVE_VERSION,
    tokens: D(10),
    totalTokensEarned: D(10),
    bandwidth: D(1),
    subnet: D(0),
    energy: D(0),
    weights: D(0),
    distillationCount: 0,
    expansionLevel: 0,
    powerCoreLevel: 0,
    cacheFlushRemaining: 0,
    units,
    networkUnits,
    unlockedLogs: [],
    logHistory: [],
    settings: {
      numberFormat: 'standard', // 'standard' | 'scientific'
      buyMode: '1', // '1' | '10' | '25%' | 'max'
      language: 'en' // 'en' | 'th'
    },
    lastTick: Date.now(),
    lastSavedTimestamp: Date.now()
  };
}

export function serializeState(state) {
  const units = {};
  for (const [id, u] of Object.entries(state.units)) {
    units[id] = {
      count: u.count.toString(),
      bought: u.bought,
      optimizeLevel: u.optimizeLevel,
      twinLevel: u.twinLevel,
      unlocked: u.unlocked
    };
  }

  const networkUnits = {};
  for (const [id, nu] of Object.entries(state.networkUnits)) {
    networkUnits[id] = {
      count: nu.count.toString(),
      bought: nu.bought
    };
  }

  return {
    version: state.version,
    tokens: state.tokens.toString(),
    totalTokensEarned: state.totalTokensEarned.toString(),
    bandwidth: state.bandwidth.toString(),
    subnet: state.subnet.toString(),
    energy: state.energy.toString(),
    weights: state.weights.toString(),
    distillationCount: state.distillationCount,
    expansionLevel: state.expansionLevel,
    powerCoreLevel: state.powerCoreLevel,
    cacheFlushRemaining: state.cacheFlushRemaining,
    units,
    networkUnits,
    unlockedLogs: [...state.unlockedLogs],
    logHistory: [...state.logHistory],
    settings: { ...state.settings },
    lastTick: state.lastTick,
    lastSavedTimestamp: state.lastSavedTimestamp
  };
}

export function hydrateState(raw) {
  if (!raw || typeof raw !== 'object' || raw.version !== SAVE_VERSION) {
    throw new Error('Invalid or unsupported save version.');
  }
  const base = createDefaultState();

  const toDecimalSafe = (v, fallback = '0') => {
    const d = D(v ?? fallback);
    if (!Number.isFinite(d.mantissa) || !Number.isFinite(d.exponent)) {
      throw new Error('Corrupted numeric field in save.');
    }
    return d.lt(0) ? D(0) : d;
  };

  base.tokens = toDecimalSafe(raw.tokens, '10');
  base.totalTokensEarned = toDecimalSafe(raw.totalTokensEarned, '10');
  base.bandwidth = toDecimalSafe(raw.bandwidth, '1');
  base.subnet = toDecimalSafe(raw.subnet, '0');
  base.energy = toDecimalSafe(raw.energy, '0');
  base.weights = toDecimalSafe(raw.weights, '0');
  base.distillationCount = Math.max(0, Number(raw.distillationCount) || 0);
  base.expansionLevel = Math.max(0, Number(raw.expansionLevel) || 0);
  base.powerCoreLevel = Math.max(0, Number(raw.powerCoreLevel) || 0);
  base.cacheFlushRemaining = Math.max(0, Number(raw.cacheFlushRemaining) || 0);

  if (raw.units && typeof raw.units === 'object') {
    for (const u of COMPUTE_UNITS) {
      const ru = raw.units[u.id];
      if (!ru) continue;
      base.units[u.id] = {
        count: toDecimalSafe(ru.count),
        bought: Math.max(0, Number(ru.bought) || 0),
        optimizeLevel: Math.max(0, Number(ru.optimizeLevel) || 0),
        twinLevel: Math.max(0, Number(ru.twinLevel) || 0),
        unlocked: Boolean(ru.unlocked || u.tier === 1)
      };
    }
  }

  if (raw.networkUnits && typeof raw.networkUnits === 'object') {
    for (const nu of NETWORK_UNITS) {
      const rnu = raw.networkUnits[nu.id];
      if (!rnu) continue;
      base.networkUnits[nu.id] = {
        count: toDecimalSafe(rnu.count),
        bought: Math.max(0, Number(rnu.bought) || 0)
      };
    }
  }

  if (Array.isArray(raw.unlockedLogs)) {
    base.unlockedLogs = raw.unlockedLogs.filter((x) => typeof x === 'string');
  }
  if (Array.isArray(raw.logHistory)) {
    base.logHistory = raw.logHistory.slice(-100);
  }
  if (raw.settings && typeof raw.settings === 'object') {
    if (raw.settings.numberFormat === 'scientific' || raw.settings.numberFormat === 'standard') {
      base.settings.numberFormat = raw.settings.numberFormat;
    }
    if (['1', '10', '25%', 'max'].includes(raw.settings.buyMode)) {
      base.settings.buyMode = raw.settings.buyMode;
    }
    if (raw.settings.language === 'en' || raw.settings.language === 'th') {
      base.settings.language = raw.settings.language;
    }
  }

  base.lastTick = Number(raw.lastTick) || Date.now();
  base.lastSavedTimestamp = Number(raw.lastSavedTimestamp) || Date.now();
  return base;
}
