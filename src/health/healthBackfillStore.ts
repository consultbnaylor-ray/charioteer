import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'charioteer.health.backfill.v1';

/** Read-set key last used for a full-window attempt, per HealthKit kind. */
export async function loadHealthBackfillMarkers(): Promise<Record<string, string>> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    const markers: Record<string, string> = {};
    for (const [kind, value] of Object.entries(parsed)) {
      if (typeof value === 'string') markers[kind] = value;
    }
    return markers;
  } catch {
    return {};
  }
}

export async function saveHealthBackfillMarkers(markers: Readonly<Record<string, string>>): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(markers));
  } catch {
    // The next sync can try the year again. Stored readings stay put.
  }
}
