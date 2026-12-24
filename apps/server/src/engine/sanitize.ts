// apps/server/src/engine/sanitize.ts
export function pick<T extends Record<string, unknown>, K extends keyof T>(
  source: T,
  keys: readonly K[]
): Pick<T, K> {
  const output = {} as Pick<T, K>;
  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i];
    output[key] = source[key];
  }
  return output;
}

export function omit<T extends Record<string, unknown>>(
  source: T,
  keys: readonly (keyof T)[]
): Record<string, unknown> {
  const output: Record<string, unknown> = {};
  const banned = new Set<string>();
  for (let i = 0; i < keys.length; i += 1) {
    banned.add(String(keys[i]));
  }
  const allKeys = Object.keys(source);
  for (let i = 0; i < allKeys.length; i += 1) {
    const key = allKeys[i];
    if (!banned.has(key)) output[key] = source[key];
  }
  return output;
}

export function stripInternal<T extends Record<string, unknown>>(
  source: T,
  internalKeys: readonly (keyof T)[]
): Partial<T> {
  const output = Object.assign({}, source);
  for (let i = 0; i < internalKeys.length; i += 1) {
    delete output[internalKeys[i]];
  }
  return output;
}

export function deepRedact(value: unknown, bannedWords: readonly string[], replacement = "[oculto]"): unknown {
  if (typeof value === "string") {
    const lowered = value.toLowerCase();
    for (let i = 0; i < bannedWords.length; i += 1) {
      const word = bannedWords[i].toLowerCase();
      if (word.length > 0 && lowered.includes(word)) return replacement;
    }
    return value;
  }
  if (Array.isArray(value)) {
    const output: unknown[] = [];
    for (let i = 0; i < value.length; i += 1) {
      output.push(deepRedact(value[i], bannedWords, replacement));
    }
    return output;
  }
  if (value !== null && typeof value === "object") {
    const source = value as Record<string, unknown>;
    const output: Record<string, unknown> = {};
    const keys = Object.keys(source);
    for (let i = 0; i < keys.length; i += 1) {
      const key = keys[i];
      output[key] = deepRedact(source[key], bannedWords, replacement);
    }
    return output;
  }
  return value;
}

export function redactSecrets<T extends Record<string, unknown>>(
  state: T,
  secretKeys: readonly (keyof T)[]
): Record<string, unknown> {
  return omit(state, secretKeys);
}

export default { pick, omit, stripInternal, deepRedact, redactSecrets };