import { en, type MessageKey } from './en';

export type { MessageKey };

const catalogs: Record<string, Partial<Record<MessageKey, string>>> = { en };

let current: Partial<Record<MessageKey, string>> = en;

/** Pick a language by code ("en", "es", …). Missing messages fall back to English. */
export function setLanguage(code: string): void {
  current = catalogs[code] ?? catalogs[code.split('-')[0] ?? ''] ?? en;
}

/** Translate a message key, replacing {placeholders} with values. */
export function t(key: MessageKey, values: Record<string, string | number> = {}): string {
  const template = current[key] ?? en[key];
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in values ? String(values[name]) : match,
  );
}
