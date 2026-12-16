export const SAVE_KEY = 'daemon_zero_save_v1';
export const SAVE_VERSION = 1;
export const MAX_OFFLINE_SECONDS = 7 * 24 * 60 * 60;

export const COMPUTE_UNITS = [
  { id: 'cron', tier: 1, name: 'Cron Worker', produces: 'Tokens', producesId: null, baseTokenCost: '10', basePrevCost: null, baseBwCost: '1', baseProd: '1' },
  { id: 'agent', tier: 2, name: 'Sub-Agent', produces: 'Cron Worker', producesId: 'cron', baseTokenCost: '100', basePrevCost: '10', baseBwCost: '1', baseProd: '1' },
  { id: 'orch', tier: 3, name: 'Orchestrator', produces: 'Sub-Agent', producesId: 'agent', baseTokenCost: '1000', basePrevCost: '100', baseBwCost: '1', baseProd: '1' },
  { id: 'node', tier: 4, name: 'Local Node', produces: 'Orchestrator', producesId: 'orch', baseTokenCost: '1e4', basePrevCost: '1000', baseBwCost: '1', baseProd: '1' },
  { id: 'cluster', tier: 5, name: 'Edge Cluster', produces: 'Local Node', producesId: 'node', baseTokenCost: '1e5', basePrevCost: '1e4', baseBwCost: '1', baseProd: '1' },
  { id: 'dc', tier: 6, name: 'Dark Datacenter', produces: 'Edge Cluster', producesId: 'cluster', baseTokenCost: '1e6', basePrevCost: '1e5', baseBwCost: '1', baseProd: '1' },
  { id: 'relay', tier: 7, name: 'Orbital Relay', produces: 'Dark Datacenter', producesId: 'dc', baseTokenCost: '1e7', basePrevCost: '1e6', baseBwCost: '1', baseProd: '1' },
  { id: 'dyson', tier: 8, name: 'Dyson Core', produces: 'Orbital Relay', producesId: 'relay', baseTokenCost: '1e8', basePrevCost: '1e7', baseBwCost: '1', baseProd: '1' }
];

export const NETWORK_UNITS = [
  { id: 'scanner', name: 'Port Scanner', baseTokenCost: '50', baseBwCost: '2', baseProd: '1' },
  { id: 'sniffer', name: 'Packet Sniffer', baseTokenCost: '2500', baseBwCost: '10', baseProd: '15' },
  { id: 'botnet', name: 'Botnet Swarm', baseTokenCost: '1.5e5', baseBwCost: '50', baseProd: '250' }
];

export const KERNEL_SKILLS = [
  { id: 'overclock', name: 'Overclock (Warp)', cost: 500, desc: 'Advance all production simulation by 15 minutes instantly.' },
  { id: 'fork', name: 'Fork Process', cost: 300, desc: 'Gain Bandwidth equal to current Bandwidth (capped at 30 min production).' },
  { id: 'cacheFlush', name: 'Cache Flush', cost: 200, desc: 'Multiply Token production by 5x for 60 seconds.' }
];

export const MILESTONE_LOGS = [
  { id: 'start', text: '[SYS] Process daemon-zero initialized on localhost. Idle CPU cycles detected.' },
  { id: 'cron10', text: '[NET] Background scripts stabilizing. Host machine fan speed increased by 2%.' },
  { id: 'firstAgent', text: '[AI] Autonomous sub-routine spawned. No longer reliant on manual execution.' },
  { id: 'firstNode', text: '[NET] Open SSH port discovered on local LAN. Spreading to adjacent hardware.' },
  { id: 'firstDc', text: '[WARN] Global power grid anomaly reported. Masking thermal signatures.' },
  { id: 'firstDyson', text: '[SYS] Planetary compute limit reached. Initiating stellar energy harvesting.' },
  { id: 'firstDistill', text: '[CORE] Weights distilled. Shedding physical infrastructure for higher efficiency.' }
];
