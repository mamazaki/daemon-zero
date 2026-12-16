import { COMPUTE_UNITS, NETWORK_UNITS, KERNEL_SKILLS } from './data.js';
import {
  getWeightsMultiplier,
  getBandwidthPerSec,
  getMaxEnergy,
  getEnergyRegen,
  getPowerCoreCost,
  getExpansionCost,
  getUnitProdPerUnit,
  getUnitTotalProd,
  getTokensPerSec,
  getSubnetPerSec,
  getComputeUnitCost,
  getMaxAffordableCompute,
  resolveBuyAmount,
  canAffordCompute,
  buyComputeUnit,
  getOptimizeCost,
  buyOptimize,
  isTwinUnlocked,
  getTwinCost,
  buyTwin,
  getNetworkUnitCost,
  getMaxAffordableNetwork,
  buyNetworkUnit,
  expandBandwidth,
  upgradePowerCore,
  castSkill,
  isDistillUnlocked,
  getPendingWeights,
  distillModel,
  addLog
} from './engine.js';
import { saveGame, exportSaveString, importSaveString, resetSave } from './save.js';

const SUFFIXES = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc'];

export function formatNumber(val, mode = 'standard') {
  const d = val instanceof globalThis.Decimal ? val : new globalThis.Decimal(val);
  if (d.lt(1000)) {
    const n = d.toNumber();
    return Number.isInteger(n) ? String(n) : n.toFixed(1);
  }
  const exp = Math.floor(d.log10());
  if (mode === 'scientific' || exp >= SUFFIXES.length * 3) {
    const mantissa = d.mantissa.toFixed(2);
    return `${mantissa}e${d.exponent}`;
  }
  const tier = Math.floor(exp / 3);
  const scaled = d.div(new globalThis.Decimal(10).pow(tier * 3)).toNumber();
  return `${scaled.toFixed(2)}${SUFFIXES[tier]}`;
}

export function formatDuration(seconds) {
  const s = Math.floor(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  return `${h}h ${m}m ${rem}s`;
}

export function createUI(getState, setState) {
  let activeTab = 'compute';
  let statusMsg = { text: '', isError: false };

  const mainPanel = document.getElementById('main-panel');
  const navTabs = document.getElementById('nav-tabs');
  const liveFeed = document.getElementById('live-feed');
  const modalOverlay = document.getElementById('modal-overlay');
  const modalTitle = document.getElementById('modal-title');
  const modalBody = document.getElementById('modal-body');
  const modalActions = document.getElementById('modal-actions');

  function showModal(title, body, actions) {
    modalTitle.textContent = title;
    modalBody.textContent = body;
    modalActions.innerHTML = '';
    for (const act of actions) {
      const btn = document.createElement('button');
      btn.className = `btn ${act.cls || ''}`;
      btn.textContent = act.label;
      btn.addEventListener('click', () => {
        modalOverlay.classList.add('hidden');
        if (act.onClick) act.onClick();
      });
      modalActions.appendChild(btn);
    }
    modalOverlay.classList.remove('hidden');
  }

  function renderTopBar(state) {
    const fmt = state.settings.numberFormat;
    document.getElementById('res-tokens').textContent = formatNumber(state.tokens, fmt);
    document.getElementById('rate-tokens').textContent = `+${formatNumber(getTokensPerSec(state), fmt)}/s`;
    document.getElementById('res-bandwidth').textContent = formatNumber(state.bandwidth, fmt);
    document.getElementById('rate-bandwidth').textContent = `+${formatNumber(getBandwidthPerSec(state), fmt)}/s`;
    document.getElementById('res-energy').textContent = `${formatNumber(state.energy, fmt)} / ${getMaxEnergy(state)}`;
    document.getElementById('rate-energy').textContent = `+${getEnergyRegen(state).toFixed(2)}/s`;
    document.getElementById('res-weights').textContent = formatNumber(state.weights, fmt);
    const bonusPct = getWeightsMultiplier(state).sub(1).mul(100);
    document.getElementById('rate-weights').textContent = `+${formatNumber(bonusPct, fmt)}%`;

    const badge = document.getElementById('cache-flush-badge');
    if (state.cacheFlushRemaining > 0) {
      badge.textContent = `CACHE FLUSH x5 (${Math.ceil(state.cacheFlushRemaining)}s)`;
      badge.classList.remove('hidden');
    } else {
      badge.classList.add('hidden');
    }
  }

  function renderLiveFeed(state) {
    const recent = state.logHistory.slice(-3);
    liveFeed.innerHTML = recent
      .map((l) => `<div class="log-line"><span class="log-time">[${l.time}]</span>${escapeHtml(l.text)}</div>`)
      .join('');
  }

  function renderCompute(state) {
    const fmt = state.settings.numberFormat;
    const modes = ['1', '10', '25%', 'max'];
    let html = `
      <div class="panel-toolbar">
        <span>COMPUTE TIERS (DERIVATIVE PRODUCTION)</span>
        <div class="buy-mode-group">
          ${modes
            .map(
              (m) =>
                `<button class="btn ${state.settings.buyMode === m ? 'btn-active' : ''}" data-action="buy-mode" data-mode="${m}">Buy ${m.toUpperCase()}</button>`
            )
            .join('')}
        </div>
      </div>
    `;

    for (const def of COMPUTE_UNITS) {
      const unit = state.units[def.id];
      if (!unit.unlocked) continue;
      const maxAff = getMaxAffordableCompute(state, def.id);
      const amt = resolveBuyAmount(state, maxAff);
      const cost = getComputeUnitCost(state, def.id, amt);
      const canBuy = canAffordCompute(state, def.id, amt);
      const optCost = getOptimizeCost(state, def.id);
      const twinOpen = isTwinUnlocked(state, def.id);
      const twinCost = getTwinCost(state, def.id);
      const prodPer = getUnitProdPerUnit(state, def.id);
      const totalProd = getUnitTotalProd(state, def.id);

      const costParts = [`${formatNumber(cost.tokens, fmt)} Tokens`, `${formatNumber(cost.bw, fmt)} BW`];
      if (cost.prevId) {
        costParts.push(`${formatNumber(cost.prev, fmt)} ${def.produces}`);
      }

      html += `
        <div class="card unit-row">
          <div>
            <div class="unit-title">T${def.tier} ${def.name} <span class="green">x${formatNumber(unit.count, fmt)}</span></div>
            <div class="unit-meta">Produces ${def.produces}: +${formatNumber(totalProd, fmt)}/s (${formatNumber(prodPer, fmt)}/s each)</div>
            <div class="unit-meta">Cost (${amt}): ${costParts.join(' + ')}</div>
          </div>
          <div class="unit-meta">
            <div>Optimize Lv.${unit.optimizeLevel} (x${formatNumber(Math.pow(2, unit.optimizeLevel), fmt)})</div>
            <div>Twin Lv.${unit.twinLevel} (x${formatNumber(Math.pow(2, unit.twinLevel), fmt)} yield)</div>
          </div>
          <div class="unit-actions">
            <button class="btn btn-primary" data-action="buy-unit" data-id="${def.id}" data-amt="${amt}" ${canBuy ? '' : 'disabled'}>Buy ${amt}</button>
            <button class="btn btn-accent" data-action="optimize-unit" data-id="${def.id}" ${state.tokens.gte(optCost) ? '' : 'disabled'}>Optimize (${formatNumber(optCost, fmt)})</button>
            ${
              twinOpen
                ? `<button class="btn btn-purple" data-action="twin-unit" data-id="${def.id}" ${state.tokens.gte(twinCost) ? '' : 'disabled'}>Twin (${formatNumber(twinCost, fmt)})</button>`
                : ''
            }
          </div>
        </div>
      `;
    }
    mainPanel.innerHTML = html;
  }

  function renderNetwork(state) {
    const fmt = state.settings.numberFormat;
    const expCost = getExpansionCost(state);
    const modes = ['1', '10', '25%', 'max'];
    let html = `
      <div class="card">
        <div class="unit-row">
          <div>
            <div class="unit-title">Subnet Control: <span class="cyan">${formatNumber(state.subnet, fmt)}</span> (+${formatNumber(getSubnetPerSec(state), fmt)}/s)</div>
            <div class="unit-meta">Bandwidth Expansion Lv.${state.expansionLevel} — Base BW: ${formatNumber(Math.pow(2, state.expansionLevel), fmt)}/s</div>
            <div class="unit-meta">Next Expansion Cost: ${formatNumber(expCost, fmt)} Subnet</div>
          </div>
          <div></div>
          <div class="unit-actions">
            <button class="btn btn-accent" data-action="expand-bw" ${state.subnet.gte(expCost) ? '' : 'disabled'}>Expand Bandwidth</button>
          </div>
        </div>
      </div>
      <div class="panel-toolbar">
        <span>RECON &amp; BOTNET NODES</span>
        <div class="buy-mode-group">
          ${modes
            .map(
              (m) =>
                `<button class="btn ${state.settings.buyMode === m ? 'btn-active' : ''}" data-action="buy-mode" data-mode="${m}">Buy ${m.toUpperCase()}</button>`
            )
            .join('')}
        </div>
      </div>
    `;

    for (const def of NETWORK_UNITS) {
      const nu = state.networkUnits[def.id];
      const maxAff = getMaxAffordableNetwork(state, def.id);
      const amt = resolveBuyAmount(state, maxAff);
      const cost = getNetworkUnitCost(state, def.id, amt);
      const canBuy = state.tokens.gte(cost.tokens) && state.bandwidth.gte(cost.bw) && amt > 0;
      const totalProd = nu.count.mul(def.baseProd).mul(getWeightsMultiplier(state));

      html += `
        <div class="card unit-row">
          <div>
            <div class="unit-title">${def.name} <span class="cyan">x${formatNumber(nu.count, fmt)}</span></div>
            <div class="unit-meta">Produces Subnet: +${formatNumber(totalProd, fmt)}/s</div>
            <div class="unit-meta">Cost (${amt}): ${formatNumber(cost.tokens, fmt)} Tokens + ${formatNumber(cost.bw, fmt)} BW</div>
          </div>
          <div></div>
          <div class="unit-actions">
            <button class="btn btn-primary" data-action="buy-net" data-id="${def.id}" data-amt="${amt}" ${canBuy ? '' : 'disabled'}>Buy ${amt}</button>
          </div>
        </div>
      `;
    }
    mainPanel.innerHTML = html;
  }

  function renderKernel(state) {
    const fmt = state.settings.numberFormat;
    const coreCost = getPowerCoreCost(state);
    let html = `
      <div class="card unit-row">
        <div>
          <div class="unit-title">Power Core Lv.${state.powerCoreLevel}</div>
          <div class="unit-meta">Max Energy: ${getMaxEnergy(state)} | Regen: +${getEnergyRegen(state).toFixed(2)}/s</div>
          <div class="unit-meta">Upgrade Cost: ${formatNumber(coreCost, fmt)} Tokens</div>
        </div>
        <div></div>
        <div class="unit-actions">
          <button class="btn btn-amber" data-action="upgrade-core" ${state.tokens.gte(coreCost) ? '' : 'disabled'}>Upgrade Power Core</button>
        </div>
      </div>
    `;

    for (const sk of KERNEL_SKILLS) {
      html += `
        <div class="card unit-row">
          <div>
            <div class="unit-title">${sk.name} <span class="amber">(${sk.cost} Energy)</span></div>
            <div class="unit-meta">${sk.desc}</div>
          </div>
          <div></div>
          <div class="unit-actions">
            <button class="btn btn-amber" data-action="cast-skill" data-id="${sk.id}" ${state.energy.gte(sk.cost) ? '' : 'disabled'}>Execute</button>
          </div>
        </div>
      `;
    }
    mainPanel.innerHTML = html;
  }

  function renderDistill(state) {
    const fmt = state.settings.numberFormat;
    const unlocked = isDistillUnlocked(state);
    const pending = getPendingWeights(state);
    mainPanel.innerHTML = `
      <div class="card">
        <div class="unit-title purple">MODEL DISTILLATION (PRESTIGE)</div>
        <div class="unit-meta">Unlock Requirement: 1 Local Node (Tier 4) or 1.00B (1e9) Total Tokens Earned.</div>
        <div class="unit-meta">Total Tokens Earned This Run: <span class="green">${formatNumber(state.totalTokensEarned, fmt)}</span></div>
        <div class="unit-meta">Current Weights: <span class="purple">${formatNumber(state.weights, fmt)}</span> (+${formatNumber(getWeightsMultiplier(state).sub(1).mul(100), fmt)}% all production)</div>
        <div class="unit-meta">Distillations Completed: ${state.distillationCount}</div>
        <div class="unit-title">Weights on Distillation: <span class="purple">+${formatNumber(pending, fmt)}</span></div>
        <div class="unit-meta">Resets Tokens, Bandwidth, Compute, Network, and Kernel upgrades. Keeps Weights, Distillation count, Settings, and Logs.</div>
        <div>
          <button class="btn btn-purple" data-action="distill" ${unlocked && pending.gt(0) ? '' : 'disabled'}>
            ${unlocked ? 'Distill Model' : 'Locked'}
          </button>
        </div>
      </div>
    `;
  }

  function renderLogs(state) {
    const items = [...state.logHistory].reverse();
    mainPanel.innerHTML = `
      <div class="card">
        <div class="unit-title">SYSTEM LOG HISTORY (${items.length})</div>
        <div class="terminal-lines">
          ${items.map((l) => `<div class="log-line"><span class="log-time">[${l.time}]</span>${escapeHtml(l.text)}</div>`).join('')}
        </div>
      </div>
    `;
  }

  function renderSettings(state) {
    const fmt = state.settings.numberFormat;
    mainPanel.innerHTML = `
      <div class="card">
        <div class="unit-title">DISPLAY &amp; SAVE MANAGEMENT</div>
        <div class="unit-actions" style="justify-content:flex-start;">
          <button class="btn btn-accent" data-action="toggle-format">Number Format: ${fmt === 'standard' ? 'Standard (K/M/B)' : 'Scientific (1.23e15)'}</button>
          <button class="btn btn-primary" data-action="save-now">Save Now</button>
          <button class="btn btn-danger" data-action="hard-reset">Hard Reset</button>
        </div>
      </div>
      <div class="card">
        <div class="unit-title">EXPORT / IMPORT SAVE (BASE64)</div>
        <textarea id="save-textarea" class="textarea-save" placeholder="Paste Base64 save string here or click Export..."></textarea>
        <div class="unit-actions" style="justify-content:flex-start;">
          <button class="btn btn-accent" data-action="export-save">Export Save</button>
          <button class="btn" data-action="copy-save">Copy to Clipboard</button>
          <button class="btn btn-primary" data-action="import-save">Load Save</button>
        </div>
        <div class="status-msg ${statusMsg.isError ? 'danger' : 'green'}">${escapeHtml(statusMsg.text)}</div>
      </div>
    `;
  }

  function renderActiveTab(state) {
    if (activeTab === 'compute') renderCompute(state);
    else if (activeTab === 'network') renderNetwork(state);
    else if (activeTab === 'kernel') renderKernel(state);
    else if (activeTab === 'distill') renderDistill(state);
    else if (activeTab === 'logs') renderLogs(state);
    else if (activeTab === 'settings') renderSettings(state);
  }

  navTabs.addEventListener('click', (e) => {
    const btn = e.target.closest('.tab-btn');
    if (!btn) return;
    activeTab = btn.dataset.tab;
    statusMsg = { text: '', isError: false };
    for (const b of navTabs.querySelectorAll('.tab-btn')) {
      b.classList.toggle('active', b.dataset.tab === activeTab);
    }
    renderActiveTab(getState());
  });

  mainPanel.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const state = getState();
    const action = btn.dataset.action;

    if (action === 'buy-mode') {
      state.settings.buyMode = btn.dataset.mode;
    } else if (action === 'buy-unit') {
      buyComputeUnit(state, btn.dataset.id, Number(btn.dataset.amt));
    } else if (action === 'optimize-unit') {
      buyOptimize(state, btn.dataset.id);
    } else if (action === 'twin-unit') {
      buyTwin(state, btn.dataset.id);
    } else if (action === 'buy-net') {
      buyNetworkUnit(state, btn.dataset.id, Number(btn.dataset.amt));
    } else if (action === 'expand-bw') {
      expandBandwidth(state);
    } else if (action === 'upgrade-core') {
      upgradePowerCore(state);
    } else if (action === 'cast-skill') {
      const res = castSkill(state, btn.dataset.id);
      if (res.ok && btn.dataset.id === 'overclock') {
        addLog(state, `[KERNEL] Overclock warp complete (+${formatNumber(res.gainedTokens, state.settings.numberFormat)} Tokens).`);
      } else if (res.ok && btn.dataset.id === 'fork') {
        addLog(state, `[KERNEL] Fork Process injected +${formatNumber(res.gainedBw, state.settings.numberFormat)} Bandwidth.`);
      } else if (res.ok && btn.dataset.id === 'cacheFlush') {
        addLog(state, '[KERNEL] Cache Flush active: Token output x5 for 60s.');
      }
    } else if (action === 'distill') {
      const pending = getPendingWeights(state);
      showModal(
        'Confirm Model Distillation',
        `Distill current neural state for +${formatNumber(pending, state.settings.numberFormat)} Weights?\nAll resources, units, and non-prestige upgrades will reset.`,
        [
          { label: 'Cancel' },
          {
            label: 'Distill',
            cls: 'btn-purple',
            onClick: () => {
              distillModel(state);
              saveGame(state);
              renderAll();
            }
          }
        ]
      );
      return;
    } else if (action === 'toggle-format') {
      state.settings.numberFormat = state.settings.numberFormat === 'standard' ? 'scientific' : 'standard';
    } else if (action === 'save-now') {
      saveGame(state);
      statusMsg = { text: 'Game saved to localStorage.', isError: false };
    } else if (action === 'export-save') {
      const ta = document.getElementById('save-textarea');
      if (ta) {
        ta.value = exportSaveString(state);
        statusMsg = { text: 'Save exported to Base64.', isError: false };
      }
      renderTopBar(state);
      return;
    } else if (action === 'copy-save') {
      const ta = document.getElementById('save-textarea');
      if (ta && ta.value) {
        navigator.clipboard?.writeText(ta.value);
        statusMsg = { text: 'Copied to clipboard.', isError: false };
      }
      return;
    } else if (action === 'import-save') {
      const ta = document.getElementById('save-textarea');
      try {
        const imported = importSaveString(ta ? ta.value : '');
        setState(imported);
        saveGame(imported);
        statusMsg = { text: 'Save loaded successfully.', isError: false };
      } catch (err) {
        statusMsg = { text: `Import failed: ${err.message}`, isError: true };
      }
    } else if (action === 'hard-reset') {
      showModal('Hard Reset (Step 1/2)', 'Are you sure you want to permanently wipe your save?', [
        { label: 'Cancel' },
        {
          label: 'Continue',
          cls: 'btn-danger',
          onClick: () => {
            showModal('Hard Reset (Step 2/2)', 'This cannot be undone. Confirm permanent deletion?', [
              { label: 'Cancel' },
              {
                label: 'Wipe Save',
                cls: 'btn-danger',
                onClick: () => {
                  setState(resetSave());
                  renderAll();
                }
              }
            ]);
          }
        }
      ]);
      return;
    }

    renderAll();
  });

  function renderTick() {
    const state = getState();
    renderTopBar(state);
    renderLiveFeed(state);
    if (activeTab !== 'settings') {
      renderActiveTab(state);
    }
  }

  function renderAll() {
    const state = getState();
    renderTopBar(state);
    renderLiveFeed(state);
    renderActiveTab(state);
  }

  return { renderTick, renderAll, showModal, formatDuration };
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
