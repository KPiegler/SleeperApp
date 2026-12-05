import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { FEATURES } from './registry';
import type { FeatureDefinition, FeatureId, FeatureParam, FeatureParamValue } from './registry';

/**
 * Watchparty-Einstellungen: Standardwerte kommen aus der Registry, pro Gerät gespeichert werden nur
 * Abweichungen davon (localStorage). Bewusst ein Modul-Store statt Context, damit auch Nicht-React-Code
 * (Event-Engine) `isEnabled`/`getParam` lesen kann.
 */

export const SETTINGS_STORAGE_KEY = 'watchparty-settings-v1';
const STORAGE_VERSION = 1;

export interface FeatureState {
  enabled: boolean;
  params: Readonly<Record<string, FeatureParamValue>>;
}

export type SettingsState = Readonly<Record<FeatureId, FeatureState>>;

export interface FeatureOverride {
  enabled?: boolean;
  params?: Record<string, FeatureParamValue>;
}

export type SettingsOverrides = Partial<Record<FeatureId, FeatureOverride>>;

const FEATURE_LIST: readonly FeatureDefinition[] = FEATURES;
const FEATURES_BY_ID = new Map<string, FeatureDefinition>(FEATURE_LIST.map((feature) => [feature.id, feature]));

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function sameValue(left: FeatureParamValue, right: FeatureParamValue): boolean {
  if (Array.isArray(left) && Array.isArray(right)) {
    return left.length === right.length && left.every((entry, index) => entry === right[index]);
  }
  return left === right;
}

/** Bringt einen Rohwert in die für den Parameter gültige Form, sonst `undefined`. */
export function sanitizeParamValue(param: FeatureParam, value: unknown): FeatureParamValue | undefined {
  switch (param.type) {
    case 'number': {
      if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
      const lowerBound = param.min ?? Number.NEGATIVE_INFINITY;
      const upperBound = param.max ?? Number.POSITIVE_INFINITY;
      return Math.min(upperBound, Math.max(lowerBound, value));
    }
    case 'numberList': {
      if (!Array.isArray(value)) return undefined;
      const numbers = value.filter((entry): entry is number => typeof entry === 'number' && Number.isFinite(entry));
      return [...new Set(numbers)].sort((left, right) => left - right);
    }
    case 'boolean':
      return typeof value === 'boolean' ? value : undefined;
    case 'select':
      return typeof value === 'string' && param.options.some((option) => option.value === value) ? value : undefined;
  }
}

/** Filtert beliebige Eingaben auf gültige Abweichungen vom Standard. */
function sanitizeOverrides(raw: unknown): SettingsOverrides {
  const result: SettingsOverrides = {};
  if (!isPlainObject(raw)) return result;
  for (const [id, rawOverride] of Object.entries(raw)) {
    const feature = FEATURES_BY_ID.get(id);
    if (!feature || !isPlainObject(rawOverride)) continue;
    const override: FeatureOverride = {};
    if (typeof rawOverride.enabled === 'boolean' && rawOverride.enabled !== feature.defaultEnabled) {
      override.enabled = rawOverride.enabled;
    }
    if (isPlainObject(rawOverride.params)) {
      const params: Record<string, FeatureParamValue> = {};
      for (const param of feature.params) {
        const value = sanitizeParamValue(param, rawOverride.params[param.key]);
        if (value !== undefined && !sameValue(value, param.default)) params[param.key] = value;
      }
      if (Object.keys(params).length > 0) override.params = params;
    }
    if (override.enabled !== undefined || override.params) result[feature.id as FeatureId] = override;
  }
  return result;
}

/** Unveränderte Features behalten ihr Objekt, damit `useFeature` nur bei eigenen Änderungen neu rendert. */
function buildState(overrides: SettingsOverrides, previous?: SettingsState): SettingsState {
  const state = {} as Record<FeatureId, FeatureState>;
  for (const feature of FEATURE_LIST) {
    const override = overrides[feature.id as FeatureId];
    const params: Record<string, FeatureParamValue> = {};
    for (const param of feature.params) {
      params[param.key] = override?.params?.[param.key] ?? param.default;
    }
    const enabled = override?.enabled ?? feature.defaultEnabled;
    const before = previous?.[feature.id as FeatureId];
    const unchanged =
      before !== undefined &&
      before.enabled === enabled &&
      feature.params.every((param) => sameValue(before.params[param.key], params[param.key]));
    state[feature.id as FeatureId] = unchanged ? before : { enabled, params };
  }
  return state;
}

function readStoredOverrides(): SettingsOverrides {
  try {
    const raw = globalThis.localStorage?.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    return isPlainObject(parsed) ? sanitizeOverrides(parsed.features) : {};
  } catch {
    return {};
  }
}

function writeStoredOverrides(value: SettingsOverrides) {
  try {
    globalThis.localStorage?.setItem(SETTINGS_STORAGE_KEY, JSON.stringify({ version: STORAGE_VERSION, features: value }));
  } catch {
    // Speicher voll oder gesperrt - Einstellungen gelten dann nur bis zum Neuladen
  }
}

let overrides: SettingsOverrides = readStoredOverrides();
let snapshot: SettingsState = buildState(overrides);
const listeners = new Set<() => void>();

function commit(next: SettingsOverrides, persist = true) {
  overrides = next;
  snapshot = buildState(next, snapshot);
  if (persist) writeStoredOverrides(next);
  listeners.forEach((listener) => listener());
}

function requireFeature(id: FeatureId): FeatureDefinition {
  const feature = FEATURES_BY_ID.get(id);
  if (!feature) throw new Error(`Unbekanntes Feature: ${id}`);
  return feature;
}

/** Ersetzt die Abweichung eines Features (bereinigt) und speichert. */
function updateOverride(id: FeatureId, change: (current: FeatureOverride) => FeatureOverride) {
  const next = { ...overrides, [id]: change({ ...overrides[id], params: { ...overrides[id]?.params } }) };
  commit(sanitizeOverrides(next));
}

export function getSettings(): SettingsState {
  return snapshot;
}

export function isEnabled(id: FeatureId): boolean {
  return snapshot[id].enabled;
}

export function getParam<T extends FeatureParamValue = FeatureParamValue>(id: FeatureId, key: string): T {
  const params = snapshot[id].params;
  if (!(key in params)) throw new Error(`Unbekannter Parameter ${id}.${key}`);
  return params[key] as T;
}

export function setEnabled(id: FeatureId, enabled: boolean) {
  requireFeature(id);
  updateOverride(id, (current) => ({ ...current, enabled }));
}

/** Setzt einen Parameter; Zahlen werden auf min/max begrenzt, ungültige Werte ignoriert. */
export function setParam(id: FeatureId, key: string, value: FeatureParamValue) {
  const param = requireFeature(id).params.find((candidate) => candidate.key === key);
  if (!param) throw new Error(`Unbekannter Parameter ${id}.${key}`);
  if (sanitizeParamValue(param, value) === undefined) return;
  updateOverride(id, (current) => ({ ...current, params: { ...current.params, [key]: value } }));
}

export function resetFeature(id: FeatureId) {
  requireFeature(id);
  const next = { ...overrides };
  delete next[id];
  commit(next);
}

export function resetAll() {
  commit({});
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Abweichungen vom Standard, z.B. für das Backup. */
export function exportSettingsOverrides(): SettingsOverrides {
  return structuredClone(overrides);
}

/** Ersetzt alle Abweichungen durch die (bereinigte) Eingabe; liefert die Anzahl übernommener Features. */
export function importSettingsOverrides(raw: unknown): number {
  const next = sanitizeOverrides(raw);
  commit(next);
  return Object.keys(next).length;
}

/** Liest den gespeicherten Stand neu ein (z.B. nach Änderung in einem anderen Tab). */
export function reloadSettingsFromStorage() {
  commit(readStoredOverrides(), false);
}

// Show-Fenster und Einstellungs-Tab bleiben synchron; das Event feuert nur in den jeweils anderen Tabs.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key === SETTINGS_STORAGE_KEY || event.key === null) reloadSettingsFromStorage();
  });
}

export function useFeatureSettings(): SettingsState {
  return useSyncExternalStore(subscribe, getSettings, getSettings);
}

export function useFeature(id: FeatureId) {
  const featureState = useSyncExternalStore(
    subscribe,
    () => getSettings()[id],
    () => getSettings()[id],
  );
  const setFeatureEnabled = useCallback((enabled: boolean) => setEnabled(id, enabled), [id]);
  const setFeatureParam = useCallback((key: string, value: FeatureParamValue) => setParam(id, key, value), [id]);
  return useMemo(
    () => ({ enabled: featureState.enabled, params: featureState.params, setEnabled: setFeatureEnabled, setParam: setFeatureParam }),
    [featureState, setFeatureEnabled, setFeatureParam],
  );
}
