/** localStorage helpers that never throw (private mode, quota, corrupted JSON). */
export function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function writeJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable: preference lives for this tab only */
  }
}

export function readString(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeString(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* ignore */
  }
}

/** Removes every key the app owns (prefix smp.). */
export function clearAppStorage() {
  try {
    Object.keys(localStorage)
      .filter((k) => k.startsWith('smp.'))
      .forEach((k) => localStorage.removeItem(k));
  } catch {
    /* ignore */
  }
}
