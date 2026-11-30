/** Bolivars per dollar and per euro stored on one calendar day. */

export interface DailyRateQuotes {
  usd: number;
  eur: number;
}

export function parseDailyRate(extra?: string | null): DailyRateQuotes | null {
  if (!extra) return null;
  try {
    const data = JSON.parse(extra) as { usd?: unknown; eur?: unknown };
    if (typeof data.usd !== 'number' || typeof data.eur !== 'number') return null;
    if (!Number.isFinite(data.usd) || !Number.isFinite(data.eur)) return null;
    return { usd: data.usd, eur: data.eur };
  } catch {
    return null;
  }
}

export function dateLabel(iso: string): string {
  const [year, month, day] = iso.split('-');
  if (!year || !month || !day) return iso;
  return `${day}/${month}/${year}`;
}

export function formatQuote(value: number): string {
  return new Intl.NumberFormat('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  }).format(value);
}

/** A positive rate with at most four decimals, or null. */
export function readQuote(raw: string): number | null {
  const text = raw.trim().replace(',', '.');
  if (!/^\d+(\.\d{1,4})?$/.test(text)) return null;
  const value = Number(text);
  if (!Number.isFinite(value) || value < 1 || value > 1_000_000) return null;
  return value;
}
