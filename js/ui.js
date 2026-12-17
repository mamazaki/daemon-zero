import { APP_VERSION, COMPUTE_UNITS, NETWORK_UNITS, KERNEL_SKILLS, I18N } from './data.js';
import { D } from './state.js';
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
  getMaxAffordableOptimize,
  buyOptimize,
  isTwinUnlocked,
  getTwinCost,
  getMaxAffordableTwin,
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
  addLog,
  simulateTime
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

function renderCostPills(label, items) {
  const pills = items
    .map((it) => `<span class="cost-pill ${it.ok ? 'ok' : 'short'}">${it.icon} ${escapeHtml(it.text)}</span>`)
    .join('');
  return `<span class="cost-label">${escapeHtml(label)}:</span>${pills}`;
}

export function createUI(getState, setState) {
  let activeTab = 'compute';
  let statusMsg = { text: '', isError: false };
  let lastStructSig = '';
  let lastFeedKey = '';
  let lastLogsKey = '';

  const mainPanel = document.getElementById('main-panel');
  const navTabs = document.getElementById('nav-tabs');
  const liveFeed = document.getElementById('live-feed');
  const langToggle = document.getElementById('lang-toggle');
  const footerCredit = document.getElementById('footer-credit');
  const footerVersion = document.getElementById('footer-version');
  const modalOverlay = document.getElementById('modal-overlay');
  const modalTitle = document.getElementById('modal-title');
  const modalBody = document.getElementById('modal-body');
  const modalActions = document.getElementById('modal-actions');

  const unitIconMap = Object.fromEntries(COMPUTE_UNITS.map((u) => [u.id, u.icon]));

  function t(state) {
    return I18N[state.settings.language] || I18N.en;
  }

  function showModal(title, body, actions) {
    modalTitle.textContent = title;
    modalBody.textContent = body;
    modalActions.innerHTML = '';
    for (const act of actions) {
      const btn = document.createElement('button');
      btn.className = `btn ${act.cls || ''}`;
      btn.textContent = act.label;
      btn.addEventListener('click', () => {
        if (!act.keepOpen) modalOverlay.classList.add('hidden');
        if (act.onClick) act.onClick();
      });
      modalActions.appendChild(btn);
    }
    modalOverlay.classList.remove('hidden');
  }

  function renderChrome(state) {
    const dict = t(state);
    const labels = document.querySelectorAll('#resources-bar .res-label');
    if (labels.length === 4) {
      labels[0].textContent = dict.tokens;
      labels[1].textContent = dict.bandwidth;
      labels[2].textContent = dict.energy;
      labels[3].textContent = dict.weights;
    }
    for (const b of navTabs.querySelectorAll('.tab-btn')) {
      b.textContent = dict.tabs[b.dataset.tab] || b.textContent;
    }
    const termHdr = document.querySelector('.terminal-header');
    if (termHdr) termHdr.textContent = dict.liveFeed;
    if (langToggle) {
      langToggle.textContent = state.settings.language === 'th' ? '🇹🇭 TH | EN' : '🇬🇧 EN | TH';
    }
    if (footerVersion) {
      footerVersion.textContent = `daemon-zero ${APP_VERSION}`;
    }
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
      badge.textContent = `🔥 CACHE FLUSH x5 (${Math.ceil(state.cacheFlushRemaining)}s)`;
      badge.classList.remove('hidden');
    } else {
      badge.classList.add('hidden');
    }
  }

  function renderLiveFeed(state) {
    const recent = state.logHistory.slice(-3);
    const key = recent.map((l) => `${l.time}|${l.text}`).join('\n');
    if (key === lastFeedKey) return;
    lastFeedKey = key;
    liveFeed.innerHTML = recent
      .map((l) => `<div class="log-line"><span class="log-time">[${l.time}]</span>${escapeHtml(l.text)}</div>`)
      .join('');
  }

  function getStructSig(state) {
    if (activeTab === 'compute') {
      const unlocked = COMPUTE_UNITS.map((u) => (state.units[u.id].unlocked ? '1' : '0')).join('');
      const twins = COMPUTE_UNITS.map((u) => (isTwinUnlocked(state, u.id) ? '1' : '0')).join('');
      return `compute|${state.settings.language}|${state.settings.buyMode}|${unlocked}|${twins}`;
    }
    if (activeTab === 'network') {
      return `network|${state.settings.language}|${state.settings.buyMode}`;
    }
    if (activeTab === 'distill') {
      return `distill|${state.settings.language}|${isDistillUnlocked(state) ? '1' : '0'}`;
    }
    return `${activeTab}|${state.settings.language}`;
  }

  function renderCompute(state) {
    const dict = t(state);
    const modes = ['1', '10', '25%', 'max'];
    let html = `
      <div class="panel-toolbar">
        <span>${dict.computeHeader}</span>
        <div class="buy-mode-group">
          ${modes
            .map(
              (m) =>
                `<button class="btn ${state.settings.buyMode === m ? 'btn-active' : ''}" data-action="buy-mode" data-mode="${m}">${dict.buy} ${m.toUpperCase()}</button>`
            )
            .join('')}
        </div>
      </div>
    `;

    for (const def of [...COMPUTE_UNITS].reverse()) {
      const unit = state.units[def.id];
      if (!unit.unlocked) continue;
      const twinOpen = isTwinUnlocked(state, def.id);
      html += `
        <div class="card unit-row" data-unit-row="${def.id}">
          <div>
            <div class="unit-title">${def.icon} T${def.tier} ${def.name} <span class="green" data-u-count="${def.id}"></span></div>
            <div class="unit-meta" data-u-prod="${def.id}"></div>
            <div class="cost-row" data-u-cost="${def.id}"></div>
          </div>
          <div class="unit-meta">
            <div data-u-opt-lvl="${def.id}"></div>
            <div data-u-twin-lvl="${def.id}"></div>
          </div>
          <div class="unit-actions">
            <button class="btn btn-primary" data-action="buy-unit" data-id="${def.id}"></button>
            <button class="btn btn-accent" data-action="optimize-unit" data-id="${def.id}"></button>
            ${
              twinOpen
                ? `<button class="btn btn-purple" data-action="twin-unit" data-id="${def.id}"></button>`
                : ''
            }
          </div>
        </div>
      `;
    }
    mainPanel.innerHTML = html;
    updateComputeInPlace(state);
  }

  function updateComputeInPlace(state) {
    const fmt = state.settings.numberFormat;
    const dict = t(state);
    for (const def of [...COMPUTE_UNITS].reverse()) {
      const unit = state.units[def.id];
      if (!unit.unlocked) continue;
      const maxAff = getMaxAffordableCompute(state, def.id);
      const amt = resolveBuyAmount(state, maxAff);
      const cost = getComputeUnitCost(state, def.id, amt);
      const canBuy = canAffordCompute(state, def.id, amt);
      const optAmt = resolveBuyAmount(state, getMaxAffordableOptimize(state, def.id));
      const optCost = getOptimizeCost(state, def.id, optAmt);
      const twinAmt = resolveBuyAmount(state, getMaxAffordableTwin(state, def.id));
      const twinCost = getTwinCost(state, def.id, twinAmt);
      const prodPer = getUnitProdPerUnit(state, def.id);
      const totalProd = getUnitTotalProd(state, def.id);

      const costItems = [
        { icon: '🪙', text: `${formatNumber(cost.tokens, fmt)} Tokens`, ok: state.tokens.gte(cost.tokens) },
        { icon: '📡', text: `${formatNumber(cost.bw, fmt)} BW`, ok: state.bandwidth.gte(cost.bw) }
      ];
      if (cost.prevId) {
        costItems.push({
          icon: unitIconMap[cost.prevId] || '⚙️',
          text: `${formatNumber(cost.prev, fmt)} ${def.produces}`,
          ok: state.units[cost.prevId].count.gte(cost.prev)
        });
      }

      const row = mainPanel.querySelector(`[data-unit-row="${def.id}"]`);
      if (!row) continue;
      row.querySelector(`[data-u-count="${def.id}"]`).textContent = `x${formatNumber(unit.count, fmt)}`;
      row.querySelector(`[data-u-prod="${def.id}"]`).textContent = `${dict.produces} ${def.produces}: +${formatNumber(totalProd, fmt)}/s (${formatNumber(prodPer, fmt)}/s ${dict.each})`;
      row.querySelector(`[data-u-cost="${def.id}"]`).innerHTML = renderCostPills(`${dict.cost} (${amt})`, costItems);
      row.querySelector(`[data-u-opt-lvl="${def.id}"]`).textContent = `${dict.optimize} Lv.${unit.optimizeLevel} (x${formatNumber(Math.pow(2, unit.optimizeLevel), fmt)})`;
      row.querySelector(`[data-u-twin-lvl="${def.id}"]`).textContent = `${dict.twin} Lv.${unit.twinLevel} (x${formatNumber(Math.pow(2, unit.twinLevel), fmt)} ${dict.yield})`;

      const buyBtn = row.querySelector(`[data-action="buy-unit"][data-id="${def.id}"]`);
      buyBtn.textContent = `${dict.buy} ${amt}`;
      buyBtn.dataset.amt = String(amt);
      buyBtn.disabled = !canBuy;

      const optBtn = row.querySelector(`[data-action="optimize-unit"][data-id="${def.id}"]`);
      optBtn.textContent = `${dict.optimize} x${optAmt} (🪙 ${formatNumber(optCost, fmt)})`;
      optBtn.dataset.amt = String(optAmt);
      optBtn.disabled = state.tokens.lt(optCost) || optAmt <= 0;

      const twinBtn = row.querySelector(`[data-action="twin-unit"][data-id="${def.id}"]`);
      if (twinBtn) {
        twinBtn.textContent = `${dict.twin} x${twinAmt} (🪙 ${formatNumber(twinCost, fmt)})`;
        twinBtn.dataset.amt = String(twinAmt);
        twinBtn.disabled = state.tokens.lt(twinCost) || twinAmt <= 0;
      }
    }
  }

  function renderNetwork(state) {
    const dict = t(state);
    const modes = ['1', '10', '25%', 'max'];
    let html = `
      <div class="card">
        <div class="unit-row">
          <div>
            <div class="unit-title">${dict.subnetControl}: <span class="cyan" id="net-subnet-val"></span></div>
            <div class="unit-meta" id="net-exp-meta"></div>
            <div class="cost-row" id="net-exp-cost"></div>
          </div>
          <div></div>
          <div class="unit-actions">
            <button class="btn btn-accent" data-action="expand-bw" id="btn-expand-bw">${dict.expandBw}</button>
          </div>
        </div>
      </div>
      <div class="panel-toolbar">
        <span>${dict.reconNodes}</span>
        <div class="buy-mode-group">
          ${modes
            .map(
              (m) =>
                `<button class="btn ${state.settings.buyMode === m ? 'btn-active' : ''}" data-action="buy-mode" data-mode="${m}">${dict.buy} ${m.toUpperCase()}</button>`
            )
            .join('')}
        </div>
      </div>
    `;

    for (const def of NETWORK_UNITS) {
      html += `
        <div class="card unit-row" data-net-row="${def.id}">
          <div>
            <div class="unit-title">${def.icon} ${def.name} <span class="cyan" data-n-count="${def.id}"></span></div>
            <div class="unit-meta" data-n-prod="${def.id}"></div>
            <div class="cost-row" data-n-cost="${def.id}"></div>
          </div>
          <div></div>
          <div class="unit-actions">
            <button class="btn btn-primary" data-action="buy-net" data-id="${def.id}"></button>
          </div>
        </div>
      `;
    }
    mainPanel.innerHTML = html;
    updateNetworkInPlace(state);
  }

  function updateNetworkInPlace(state) {
    const fmt = state.settings.numberFormat;
    const dict = t(state);
    const expCost = getExpansionCost(state);
    const subEl = document.getElementById('net-subnet-val');
    if (subEl) {
      subEl.textContent = `${formatNumber(state.subnet, fmt)} (+${formatNumber(getSubnetPerSec(state), fmt)}/s)`;
      document.getElementById('net-exp-meta').textContent = `${dict.bwExpansion} Lv.${state.expansionLevel} — ${dict.baseBw}: ${formatNumber(Math.pow(2, state.expansionLevel), fmt)}/s`;
      document.getElementById('net-exp-cost').innerHTML = renderCostPills(dict.nextExpCost, [
        { icon: '🌐', text: `${formatNumber(expCost, fmt)} Subnet`, ok: state.subnet.gte(expCost) }
      ]);
      document.getElementById('btn-expand-bw').disabled = state.subnet.lt(expCost);
    }

    for (const def of NETWORK_UNITS) {
      const nu = state.networkUnits[def.id];
      const maxAff = getMaxAffordableNetwork(state, def.id);
      const amt = resolveBuyAmount(state, maxAff);
      const cost = getNetworkUnitCost(state, def.id, amt);
      const canBuy = state.tokens.gte(cost.tokens) && state.bandwidth.gte(cost.bw) && amt > 0;
      const totalProd = nu.count.mul(def.baseProd).mul(getWeightsMultiplier(state));

      const row = mainPanel.querySelector(`[data-net-row="${def.id}"]`);
      if (!row) continue;
      row.querySelector(`[data-n-count="${def.id}"]`).textContent = `x${formatNumber(nu.count, fmt)}`;
      row.querySelector(`[data-n-prod="${def.id}"]`).textContent = `${dict.produces} Subnet: +${formatNumber(totalProd, fmt)}/s`;
      row.querySelector(`[data-n-cost="${def.id}"]`).innerHTML = renderCostPills(`${dict.cost} (${amt})`, [
        { icon: '🪙', text: `${formatNumber(cost.tokens, fmt)} Tokens`, ok: state.tokens.gte(cost.tokens) },
        { icon: '📡', text: `${formatNumber(cost.bw, fmt)} BW`, ok: state.bandwidth.gte(cost.bw) }
      ]);
      const btn = row.querySelector(`[data-action="buy-net"][data-id="${def.id}"]`);
      btn.textContent = `${dict.buy} ${amt}`;
      btn.dataset.amt = String(amt);
      btn.disabled = !canBuy;
    }
  }

  function renderKernel(state) {
    const dict = t(state);
    let html = `
      <div class="card unit-row">
        <div>
          <div class="unit-title" id="kernel-core-title"></div>
          <div class="unit-meta" id="kernel-core-meta"></div>
          <div class="cost-row" id="kernel-core-cost"></div>
        </div>
        <div></div>
        <div class="unit-actions">
          <button class="btn btn-amber" data-action="upgrade-core" id="btn-upgrade-core">${dict.upgradePowerCore}</button>
        </div>
      </div>
    `;

    for (const sk of KERNEL_SKILLS) {
      const skText = dict.skills[sk.id] || sk;
      html += `
        <div class="card unit-row">
          <div>
            <div class="unit-title">${sk.icon} ${skText.name}</div>
            <div class="unit-meta">${skText.desc}</div>
            <div class="cost-row" data-skill-cost-row="${sk.id}" data-skill-cost="${sk.cost}"></div>
          </div>
          <div></div>
          <div class="unit-actions">
            <button class="btn btn-amber" data-action="cast-skill" data-id="${sk.id}" data-skill-cost="${sk.cost}">${dict.execute}</button>
          </div>
        </div>
      `;
    }
    mainPanel.innerHTML = html;
    updateKernelInPlace(state);
  }

  function updateKernelInPlace(state) {
    const fmt = state.settings.numberFormat;
    const dict = t(state);
    const coreCost = getPowerCoreCost(state);
    const titleEl = document.getElementById('kernel-core-title');
    if (!titleEl) return;
    titleEl.textContent = `${dict.powerCore} Lv.${state.powerCoreLevel}`;
    document.getElementById('kernel-core-meta').textContent = `${dict.maxEnergy}: ${getMaxEnergy(state)} | ${dict.regen}: +${getEnergyRegen(state).toFixed(2)}/s`;
    document.getElementById('kernel-core-cost').innerHTML = renderCostPills(dict.upgradeCost, [
      { icon: '🪙', text: `${formatNumber(coreCost, fmt)} Tokens`, ok: state.tokens.gte(coreCost) }
    ]);
    document.getElementById('btn-upgrade-core').disabled = state.tokens.lt(coreCost);

    for (const row of mainPanel.querySelectorAll('[data-skill-cost-row]')) {
      const cost = Number(row.dataset.skillCost);
      row.innerHTML = renderCostPills(dict.cost, [
        { icon: '⚡', text: `${cost} Energy`, ok: state.energy.gte(cost) }
      ]);
    }
    for (const btn of mainPanel.querySelectorAll('[data-action="cast-skill"]')) {
      btn.disabled = state.energy.lt(Number(btn.dataset.skillCost));
    }
  }

  function renderDistill(state) {
    const dict = t(state);
    const unlocked = isDistillUnlocked(state);
    mainPanel.innerHTML = `
      <div class="card">
        <div class="unit-title purple">${dict.distillTitle}</div>
        <div class="unit-meta">${dict.distillReq}</div>
        <div class="unit-meta">${dict.totalTokensRun}: <span class="green" id="dist-total-tokens"></span></div>
        <div class="unit-meta">${dict.currentWeights}: <span class="purple" id="dist-curr-weights"></span></div>
        <div class="unit-meta">${dict.distillCount}: <span id="dist-count"></span></div>
        <div class="unit-title">${dict.weightsOnDistill}: <span class="purple" id="dist-pending"></span></div>
        <div class="unit-meta">${dict.distillDesc}</div>
        <div>
          <button class="btn btn-purple" data-action="distill" id="btn-distill">
            ${unlocked ? dict.distillBtn : dict.locked}
          </button>
        </div>
      </div>
    `;
    updateDistillInPlace(state);
  }

  function updateDistillInPlace(state) {
    const fmt = state.settings.numberFormat;
    const dict = t(state);
    const unlocked = isDistillUnlocked(state);
    const pending = getPendingWeights(state);
    const el = document.getElementById('dist-total-tokens');
    if (!el) return;
    el.textContent = formatNumber(state.totalTokensEarned, fmt);
    document.getElementById('dist-curr-weights').textContent = `${formatNumber(state.weights, fmt)} (+${formatNumber(getWeightsMultiplier(state).sub(1).mul(100), fmt)}% ${dict.allProd})`;
    document.getElementById('dist-count').textContent = String(state.distillationCount);
    document.getElementById('dist-pending').textContent = `+${formatNumber(pending, fmt)}`;
    document.getElementById('btn-distill').disabled = !(unlocked && pending.gt(0));
  }

  function getLogsKey(state) {
    const last = state.logHistory[state.logHistory.length - 1];
    return `${state.logHistory.length}|${last ? `${last.time}|${last.text}` : ''}`;
  }

  function renderLogs(state) {
    const dict = t(state);
    lastLogsKey = getLogsKey(state);
    const items = [...state.logHistory].reverse();
    mainPanel.innerHTML = `
      <div class="card">
        <div class="unit-title">${dict.logHistory} (${items.length})</div>
        <div class="terminal-lines">
          ${items.map((l) => `<div class="log-line"><span class="log-time">[${l.time}]</span>${escapeHtml(l.text)}</div>`).join('')}
        </div>
      </div>
    `;
  }

  function renderSettings(state) {
    const fmt = state.settings.numberFormat;
    const dict = t(state);
    mainPanel.innerHTML = `
      <div class="card">
        <div class="unit-title">${dict.displaySave}</div>
        <div class="unit-actions" style="justify-content:flex-start;">
          <button class="btn btn-accent" data-action="toggle-format">${dict.numFormat}: ${fmt === 'standard' ? dict.fmtStandard : dict.fmtScientific}</button>
          <button class="btn btn-accent" data-action="toggle-lang">${dict.langLabel}: ${state.settings.language === 'th' ? '🇹🇭 ไทย (TH)' : '🇬🇧 English (EN)'}</button>
          <button class="btn btn-primary" data-action="save-now">${dict.saveNow}</button>
          <button class="btn btn-danger" data-action="hard-reset">${dict.hardReset}</button>
        </div>
      </div>
      <div class="card">
        <div class="unit-title">${dict.exportImport}</div>
        <textarea id="save-textarea" class="textarea-save" placeholder="${dict.savePlaceholder}"></textarea>
        <div class="unit-actions" style="justify-content:flex-start;">
          <button class="btn btn-accent" data-action="export-save">${dict.exportSave}</button>
          <button class="btn" data-action="copy-save">${dict.copySave}</button>
          <button class="btn btn-primary" data-action="import-save">${dict.importSave}</button>
        </div>
        <div class="status-msg ${statusMsg.isError ? 'danger' : 'green'}">${escapeHtml(statusMsg.text)}</div>
      </div>
    `;
  }

  function renderActiveTab(state) {
    lastStructSig = getStructSig(state);
    if (activeTab === 'compute') renderCompute(state);
    else if (activeTab === 'network') renderNetwork(state);
    else if (activeTab === 'kernel') renderKernel(state);
    else if (activeTab === 'distill') renderDistill(state);
    else if (activeTab === 'logs') renderLogs(state);
    else if (activeTab === 'settings') renderSettings(state);
  }

  if (langToggle) {
    langToggle.addEventListener('click', () => {
      const state = getState();
      state.settings.language = state.settings.language === 'en' ? 'th' : 'en';
      renderAll();
    });
  }

  if (footerCredit) {
    let clickCount = 0;
    let resetTimer = null;
    footerCredit.addEventListener('click', () => {
      clickCount += 1;
      clearTimeout(resetTimer);
      resetTimer = setTimeout(() => { clickCount = 0; }, 2500);
      if (clickCount < 5) return;
      clickCount = 0;
      const runCheat = (fn, logText) => {
        const s = getState();
        fn(s);
        addLog(s, `[DEBUG] ${logText}`);
        renderAll();
      };
      showModal('🛠️ DEBUG / CHEAT MODE', 'Select a debug action (unlocked via @mamazaki):', [
        { label: '+1K Tokens', cls: 'btn-primary', keepOpen: true, onClick: () => runCheat((s) => { s.tokens = s.tokens.add(1000); s.totalTokensEarned = s.totalTokensEarned.add(1000); }, '+1K Tokens') },
        { label: '+1e9 Tokens', cls: 'btn-primary', keepOpen: true, onClick: () => runCheat((s) => { s.tokens = s.tokens.add('1e9'); s.totalTokensEarned = s.totalTokensEarned.add('1e9'); }, '+1e9 Tokens') },
        { label: '×10 Tokens', cls: 'btn-primary', keepOpen: true, onClick: () => runCheat((s) => { const gain = s.tokens.mul(9); s.tokens = s.tokens.add(gain); s.totalTokensEarned = s.totalTokensEarned.add(gain); }, '×10 Tokens') },
        { label: '+1K BW', cls: 'btn-accent', keepOpen: true, onClick: () => runCheat((s) => { s.bandwidth = s.bandwidth.add(1000); }, '+1K Bandwidth') },
        { label: 'Full Energy', cls: 'btn-amber', keepOpen: true, onClick: () => runCheat((s) => { s.energy = D(getMaxEnergy(s)); }, 'Energy refilled') },
        { label: '+10 Weights', cls: 'btn-purple', keepOpen: true, onClick: () => runCheat((s) => { s.weights = s.weights.add(10); }, '+10 Weights') },
        { label: 'Warp +1h', cls: 'btn-accent', keepOpen: true, onClick: () => runCheat((s) => { simulateTime(s, 3600); }, 'Time warped +1 hour') },
        { label: 'Unlock All Tiers', cls: 'btn-purple', keepOpen: true, onClick: () => runCheat((s) => { for (const u of COMPUTE_UNITS) s.units[u.id].unlocked = true; }, 'All tiers unlocked') },
        { label: 'Close' }
      ]);
    });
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
    const dict = t(state);
    const action = btn.dataset.action;

    if (action === 'buy-mode') {
      state.settings.buyMode = btn.dataset.mode;
    } else if (action === 'buy-unit') {
      buyComputeUnit(state, btn.dataset.id, Number(btn.dataset.amt));
    } else if (action === 'optimize-unit') {
      buyOptimize(state, btn.dataset.id, Number(btn.dataset.amt) || 1);
    } else if (action === 'twin-unit') {
      buyTwin(state, btn.dataset.id, Number(btn.dataset.amt) || 1);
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
        dict.confirmDistillTitle,
        dict.confirmDistillBody.replace('{0}', formatNumber(pending, state.settings.numberFormat)),
        [
          { label: dict.cancel },
          {
            label: dict.distillBtn,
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
    } else if (action === 'toggle-lang') {
      state.settings.language = state.settings.language === 'en' ? 'th' : 'en';
    } else if (action === 'save-now') {
      saveGame(state);
      statusMsg = { text: dict.savedMsg, isError: false };
    } else if (action === 'export-save') {
      const ta = document.getElementById('save-textarea');
      if (ta) {
        ta.value = exportSaveString(state);
        statusMsg = { text: dict.exportedMsg, isError: false };
      }
      renderTopBar(state);
      const msgEl = mainPanel.querySelector('.status-msg');
      if (msgEl) {
        msgEl.className = 'status-msg green';
        msgEl.textContent = statusMsg.text;
      }
      return;
    } else if (action === 'copy-save') {
      const ta = document.getElementById('save-textarea');
      if (ta) {
        if (!ta.value.trim()) ta.value = exportSaveString(state);
        const msgEl = mainPanel.querySelector('.status-msg');
        if (navigator.clipboard?.writeText) {
          navigator.clipboard.writeText(ta.value).then(
            () => {
              statusMsg = { text: dict.copiedMsg, isError: false };
              if (msgEl) { msgEl.className = 'status-msg green'; msgEl.textContent = statusMsg.text; }
            },
            () => {
              ta.select();
              statusMsg = { text: dict.exportedMsg, isError: false };
              if (msgEl) { msgEl.className = 'status-msg green'; msgEl.textContent = statusMsg.text; }
            }
          );
        } else {
          ta.select();
          statusMsg = { text: dict.exportedMsg, isError: false };
          if (msgEl) { msgEl.className = 'status-msg green'; msgEl.textContent = statusMsg.text; }
        }
      }
      return;
    } else if (action === 'import-save') {
      const ta = document.getElementById('save-textarea');
      try {
        const imported = importSaveString(ta ? ta.value : '');
        setState(imported);
        saveGame(imported);
        statusMsg = { text: dict.loadedMsg, isError: false };
      } catch (err) {
        statusMsg = { text: `${dict.importFail}: ${err.message}`, isError: true };
      }
    } else if (action === 'hard-reset') {
      showModal(dict.reset1Title, dict.reset1Body, [
        { label: dict.cancel },
        {
          label: dict.continue,
          cls: 'btn-danger',
          onClick: () => {
            showModal(dict.reset2Title, dict.reset2Body, [
              { label: dict.cancel },
              {
                label: dict.wipeSave,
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
    if (activeTab === 'settings') return;

    const sig = getStructSig(state);
    if (sig !== lastStructSig) {
      renderActiveTab(state);
      return;
    }

    if (activeTab === 'compute') updateComputeInPlace(state);
    else if (activeTab === 'network') updateNetworkInPlace(state);
    else if (activeTab === 'kernel') updateKernelInPlace(state);
    else if (activeTab === 'distill') updateDistillInPlace(state);
    else if (activeTab === 'logs' && getLogsKey(state) !== lastLogsKey) renderLogs(state);
  }

  function renderAll() {
    const state = getState();
    renderChrome(state);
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
