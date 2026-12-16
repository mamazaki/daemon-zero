import { SAVE_KEY } from './data.js';
import { serializeState, hydrateState, createDefaultState } from './state.js';

export function saveGame(state) {
  state.lastSavedTimestamp = Date.now();
  const payload = JSON.stringify(serializeState(state));
  localStorage.setItem(SAVE_KEY, payload);
}

export function loadGame() {
  const raw = localStorage.getItem(SAVE_KEY);
  if (!raw) return null;
  try {
    return hydrateState(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function exportSaveString(state) {
  state.lastSavedTimestamp = Date.now();
  const json = JSON.stringify(serializeState(state));
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

export function importSaveString(encoded) {
  try {
    const trimmed = String(encoded || '').trim();
    if (!trimmed) throw new Error('Empty save string.');
    const bin = atob(trimmed);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    const json = new TextDecoder().decode(bytes);
    return hydrateState(JSON.parse(json));
  } catch (err) {
    throw new Error(err?.message || 'Invalid Base64 or corrupted save data.');
  }
}

export function resetSave() {
  localStorage.removeItem(SAVE_KEY);
  return createDefaultState();
}
