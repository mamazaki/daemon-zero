import {
  COMPUTE_UNITS,
  NETWORK_UNITS,
  MILESTONE_LOGS,
  MAX_OFFLINE_SECONDS
} from './data.js';
import { D, createDefaultState } from './state.js';

const TOKEN_GROWTH = 1.25;
const NET_TOKEN_GROWTH = 1.2;
const OPTIMIZE_GROWTH = 16;
const TWIN_GROWTH = 64;

export function getWeightsMultiplier(state) {
  return D(1.1).pow(state.weights);
}

export function getBandwidthPerSec(state) {
  return D(2).pow(state.expansionLevel).mul(getWeightsMultiplier(state));
}

export function getMaxEnergy(state) {
  return 1000 + state.powerCoreLevel * 250;
}

export function getEnergyRegen(state) {
  return 0.5 + state.powerCoreLevel * 0.25;
}

export function getPowerCoreCost(state) {
  return D(500).mul(D(3).pow(state.powerCoreLevel));
}

export function getExpansionCost(state) {
  return D(100).mul(D(10).pow(state.expansionLevel));
}

export function getUnitProdPerUnit(state, unitId) {
  const def = COMPUTE_UNITS.find((u) => u.id === unitId);
  const unit = state.units[unitId];
  let prod = D(def.baseProd).mul(D(2).pow(unit.optimizeLevel)).mul(getWeightsMultiplier(state));
  if (unitId === 'cron' && state.cacheFlushRemaining > 0) {
    prod = prod.mul(5);
  }
  return prod;
}

export function getUnitTotalProd(state, unitId) {
  return state.units[unitId].count.mul(getUnitProdPerUnit(state, unitId));
}

export function getTokensPerSec(state) {
  return getUnitTotalProd(state, 'cron');
}

export function getSubnetPerSec(state) {
  const mult = getWeightsMultiplier(state);
  let total = D(0);
  for (const nu of NETWORK_UNITS) {
    total = total.add(state.networkUnits[nu.id].count.mul(nu.baseProd).mul(mult));
  }
  return total;
}

function geometricCost(baseCost, growth, bought, count) {
  if (count <= 0) return D(0);
  const first = D(baseCost).mul(D(growth).pow(bought));
  if (count === 1) return first;
  const r = D(growth);
  return first.mul(r.pow(count).sub(1)).div(r.sub(1));
}

function maxGeometricCount(baseCost, growth, bought, budget) {
  const first = D(baseCost).mul(D(growth).pow(bought));
  if (budget.lt(first)) return 0;
  const r = growth;
  const ratio = budget.mul(r - 1).div(first).add(1);
  const n = Math.floor(ratio.log10() / Math.log10(r));
  return Math.max(0, Math.min(n, 1e6));
}

export function getComputeUnitCost(state, unitId, amount) {
  const def = COMPUTE_UNITS.find((u) => u.id === unitId);
  const unit = state.units[unitId];
  return {
    tokens: geometricCost(def.baseTokenCost, TOKEN_GROWTH, unit.bought, amount),
    bw: D(def.baseBwCost).mul(amount),
    prev: def.basePrevCost ? D(def.basePrevCost).mul(amount) : D(0),
    prevId: def.producesId
  };
}

export function getMaxAffordableCompute(state, unitId) {
  const def = COMPUTE_UNITS.find((u) => u.id === unitId);
  const unit = state.units[unitId];
  let maxN = maxGeometricCount(def.baseTokenCost, TOKEN_GROWTH, unit.bought, state.tokens);
  const bwMax = state.bandwidth.div(def.baseBwCost).floor();
  if (bwMax.lt(maxN)) maxN = bwMax.toNumber();
  if (def.basePrevCost && def.producesId) {
    const prevMax = state.units[def.producesId].count.div(def.basePrevCost).floor();
    if (prevMax.lt(maxN)) maxN = prevMax.toNumber();
  }
  return Math.max(0, Math.floor(maxN));
}

export function resolveBuyAmount(state, maxAffordable) {
  const mode = state.settings.buyMode;
  if (mode === '1') return 1;
  if (mode === '10') return 10;
  if (mode === '25%') return maxAffordable >= 1 ? Math.max(1, Math.floor(maxAffordable * 0.25)) : 1;
  return maxAffordable >= 1 ? maxAffordable : 1;
}

export function canAffordCompute(state, unitId, amount) {
  if (amount <= 0) return false;
  const cost = getComputeUnitCost(state, unitId, amount);
  if (state.tokens.lt(cost.tokens) || state.bandwidth.lt(cost.bw)) return false;
  if (cost.prevId && state.units[cost.prevId].count.lt(cost.prev)) return false;
  return true;
}

export function buyComputeUnit(state, unitId, amount) {
  if (!canAffordCompute(state, unitId, amount)) return false;
  const cost = getComputeUnitCost(state, unitId, amount);
  state.tokens = state.tokens.sub(cost.tokens);
  state.bandwidth = state.bandwidth.sub(cost.bw);
  if (cost.prevId) {
    state.units[cost.prevId].count = state.units[cost.prevId].count.sub(cost.prev);
  }
  const unit = state.units[unitId];
  const yieldGain = D(amount).mul(D(2).pow(unit.twinLevel));
  unit.count = unit.count.add(yieldGain);
  unit.bought += amount;
  checkMilestones(state);
  return true;
}

export function getOptimizeCost(state, unitId, amount = 1) {
  const def = COMPUTE_UNITS.find((u) => u.id === unitId);
  return geometricCost(D(def.baseTokenCost).mul(10), OPTIMIZE_GROWTH, state.units[unitId].optimizeLevel, amount);
}

export function getMaxAffordableOptimize(state, unitId) {
  const def = COMPUTE_UNITS.find((u) => u.id === unitId);
  return maxGeometricCount(D(def.baseTokenCost).mul(10), OPTIMIZE_GROWTH, state.units[unitId].optimizeLevel, state.tokens);
}

export function buyOptimize(state, unitId, amount = 1) {
  if (amount <= 0) return false;
  const cost = getOptimizeCost(state, unitId, amount);
  if (state.tokens.lt(cost)) return false;
  state.tokens = state.tokens.sub(cost);
  state.units[unitId].optimizeLevel += amount;
  return true;
}

export function isTwinUnlocked(state, unitId) {
  const idx = COMPUTE_UNITS.findIndex((u) => u.id === unitId);
  if (idx < 0) return false;
  if (idx === COMPUTE_UNITS.length - 1) {
    return state.units[unitId].bought >= 10;
  }
  const nextId = COMPUTE_UNITS[idx + 1].id;
  return state.units[nextId].bought > 0;
}

export function getTwinCost(state, unitId, amount = 1) {
  const def = COMPUTE_UNITS.find((u) => u.id === unitId);
  return geometricCost(D(def.baseTokenCost).mul(25), TWIN_GROWTH, state.units[unitId].twinLevel, amount);
}

export function getMaxAffordableTwin(state, unitId) {
  const def = COMPUTE_UNITS.find((u) => u.id === unitId);
  return maxGeometricCount(D(def.baseTokenCost).mul(25), TWIN_GROWTH, state.units[unitId].twinLevel, state.tokens);
}

export function buyTwin(state, unitId, amount = 1) {
  if (amount <= 0 || !isTwinUnlocked(state, unitId)) return false;
  const cost = getTwinCost(state, unitId, amount);
  if (state.tokens.lt(cost)) return false;
  state.tokens = state.tokens.sub(cost);
  state.units[unitId].twinLevel += amount;
  return true;
}

export function getNetworkUnitCost(state, netId, amount) {
  const def = NETWORK_UNITS.find((u) => u.id === netId);
  const nu = state.networkUnits[netId];
  return {
    tokens: geometricCost(def.baseTokenCost, NET_TOKEN_GROWTH, nu.bought, amount),
    bw: D(def.baseBwCost).mul(amount)
  };
}

export function getMaxAffordableNetwork(state, netId) {
  const def = NETWORK_UNITS.find((u) => u.id === netId);
  const nu = state.networkUnits[netId];
  let maxN = maxGeometricCount(def.baseTokenCost, NET_TOKEN_GROWTH, nu.bought, state.tokens);
  const bwMax = state.bandwidth.div(def.baseBwCost).floor();
  if (bwMax.lt(maxN)) maxN = bwMax.toNumber();
  return Math.max(0, Math.floor(maxN));
}

export function buyNetworkUnit(state, netId, amount) {
  if (amount <= 0) return false;
  const cost = getNetworkUnitCost(state, netId, amount);
  if (state.tokens.lt(cost.tokens) || state.bandwidth.lt(cost.bw)) return false;
  state.tokens = state.tokens.sub(cost.tokens);
  state.bandwidth = state.bandwidth.sub(cost.bw);
  const nu = state.networkUnits[netId];
  nu.count = nu.count.add(amount);
  nu.bought += amount;
  return true;
}

export function expandBandwidth(state) {
  const cost = getExpansionCost(state);
  if (state.subnet.lt(cost)) return false;
  state.subnet = state.subnet.sub(cost);
  state.expansionLevel += 1;
  return true;
}

export function upgradePowerCore(state) {
  const cost = getPowerCoreCost(state);
  if (state.tokens.lt(cost)) return false;
  state.tokens = state.tokens.sub(cost);
  state.powerCoreLevel += 1;
  return true;
}

export function castSkill(state, skillId) {
  if (skillId === 'overclock') {
    if (state.energy.lt(500)) return { ok: false, msg: 'Insufficient Energy.' };
    state.energy = state.energy.sub(500);
    const before = state.tokens;
    simulateTime(state, 900);
    return { ok: true, gainedTokens: state.tokens.sub(before) };
  }
  if (skillId === 'fork') {
    if (state.energy.lt(300)) return { ok: false, msg: 'Insufficient Energy.' };
    state.energy = state.energy.sub(300);
    const cap = getBandwidthPerSec(state).mul(1800);
    const gain = state.bandwidth.lt(cap) ? state.bandwidth : cap;
    state.bandwidth = state.bandwidth.add(gain);
    return { ok: true, gainedBw: gain };
  }
  if (skillId === 'cacheFlush') {
    if (state.energy.lt(200)) return { ok: false, msg: 'Insufficient Energy.' };
    state.energy = state.energy.sub(200);
    state.cacheFlushRemaining += 60;
    return { ok: true };
  }
  return { ok: false, msg: 'Unknown skill.' };
}

export function isDistillUnlocked(state) {
  return state.units.node.count.gte(1) || state.totalTokensEarned.gte('1e9');
}

export function getPendingWeights(state) {
  if (state.totalTokensEarned.lte(0)) return D(0);
  const logVal = state.totalTokensEarned.log10();
  if (logVal <= 8) return D(0);
  return D(Math.floor(Math.pow(logVal - 8, 2.5)));
}

export function distillModel(state) {
  if (!isDistillUnlocked(state)) return false;
  const gain = getPendingWeights(state);
  if (gain.lte(0)) return false;

  const preservedWeights = state.weights.add(gain);
  const preservedDistills = state.distillationCount + 1;
  const preservedLogs = [...state.unlockedLogs];
  const preservedHistory = [...state.logHistory];
  const preservedSettings = { ...state.settings };

  const fresh = createDefaultState();
  Object.assign(state, fresh);
  state.weights = preservedWeights;
  state.distillationCount = preservedDistills;
  state.unlockedLogs = preservedLogs;
  state.logHistory = preservedHistory;
  state.settings = preservedSettings;

  checkMilestones(state);
  return true;
}

export function addLog(state, text, id = null) {
  if (id) {
    if (state.unlockedLogs.includes(id)) return false;
    state.unlockedLogs.push(id);
  }
  const time = new Date().toLocaleTimeString([], { hour12: false });
  state.logHistory.push({ time, text });
  if (state.logHistory.length > 100) {
    state.logHistory.shift();
  }
  return true;
}

export function checkMilestones(state) {
  const byId = Object.fromEntries(MILESTONE_LOGS.map((m) => [m.id, m.text]));
  addLog(state, byId.start, 'start');
  if (state.units.cron.count.gte(10)) addLog(state, byId.cron10, 'cron10');
  if (state.units.agent.count.gte(1)) addLog(state, byId.firstAgent, 'firstAgent');
  if (state.units.node.count.gte(1)) addLog(state, byId.firstNode, 'firstNode');
  if (state.units.dc.count.gte(1)) addLog(state, byId.firstDc, 'firstDc');
  if (state.units.dyson.count.gte(1)) addLog(state, byId.firstDyson, 'firstDyson');
  if (state.distillationCount >= 1) addLog(state, byId.firstDistill, 'firstDistill');

  for (let i = 1; i < COMPUTE_UNITS.length; i++) {
    const prev = COMPUTE_UNITS[i - 1].id;
    const curr = COMPUTE_UNITS[i].id;
    if (!state.units[curr].unlocked && state.units[prev].count.gte(10)) {
      state.units[curr].unlocked = true;
    }
  }
}

export function stepTick(state, dt) {
  if (dt <= 0) return;

  const tokenGain = getTokensPerSec(state).mul(dt);
  state.tokens = state.tokens.add(tokenGain);
  state.totalTokensEarned = state.totalTokensEarned.add(tokenGain);

  for (let i = 1; i < COMPUTE_UNITS.length; i++) {
    const u = COMPUTE_UNITS[i];
    const gained = getUnitTotalProd(state, u.id).mul(dt);
    if (gained.gt(0)) {
      state.units[u.producesId].count = state.units[u.producesId].count.add(gained);
    }
  }

  state.bandwidth = state.bandwidth.add(getBandwidthPerSec(state).mul(dt));
  state.subnet = state.subnet.add(getSubnetPerSec(state).mul(dt));

  const maxE = D(getMaxEnergy(state));
  state.energy = state.energy.add(D(getEnergyRegen(state)).mul(dt));
  if (state.energy.gt(maxE)) state.energy = maxE;

  if (state.cacheFlushRemaining > 0) {
    state.cacheFlushRemaining = Math.max(0, state.cacheFlushRemaining - dt);
  }

  checkMilestones(state);
}

export function simulateTime(state, totalSeconds) {
  const clamped = Math.max(0, Math.min(totalSeconds, MAX_OFFLINE_SECONDS));
  if (clamped <= 0) return;
  const steps = clamped <= 1 ? 1 : Math.min(100, Math.ceil(clamped));
  const dt = clamped / steps;
  for (let i = 0; i < steps; i++) {
    stepTick(state, dt);
  }
}
