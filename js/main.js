import { MAX_OFFLINE_SECONDS, I18N } from './data.js';
import { createDefaultState } from './state.js';
import { checkMilestones, stepTick, simulateTime, addLog } from './engine.js';
import { loadGame, saveGame } from './save.js';
import { createUI, formatNumber, formatDuration } from './ui.js';

let state = loadGame() || createDefaultState();
checkMilestones(state);

const ui = createUI(
  () => state,
  (nextState) => {
    state = nextState;
    checkMilestones(state);
  }
);

// Offline progress calculation
const now = Date.now();
const elapsedSeconds = Math.max(0, (now - (state.lastSavedTimestamp || now)) / 1000);
if (elapsedSeconds > 10) {
  const capped = Math.min(elapsedSeconds, MAX_OFFLINE_SECONDS);
  const tokensBefore = state.tokens;
  simulateTime(state, capped);
  const gained = state.tokens.sub(tokensBefore);
  const msg = `Welcome back. Offline for ${formatDuration(capped)}. Generated +${formatNumber(gained, state.settings.numberFormat)} Tokens.`;
  addLog(state, `[SYS] ${msg}`);
  const dict = I18N[state.settings.language] || I18N.en;
  ui.showModal(dict.offlineTitle, msg, [{ label: dict.ack, cls: 'btn-primary' }]);
}

state.lastTick = Date.now();
ui.renderAll();

// Main loop: 100ms (10 ticks/sec) using deltaTime
setInterval(() => {
  const current = Date.now();
  const dt = Math.max(0, (current - state.lastTick) / 1000);
  state.lastTick = current;
  if (dt > 10) {
    simulateTime(state, dt);
  } else {
    stepTick(state, dt);
  }
  ui.renderTick();
}, 100);

// Auto-save every 10 seconds
setInterval(() => {
  saveGame(state);
}, 10000);
