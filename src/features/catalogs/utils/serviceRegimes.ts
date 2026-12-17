/** Regimes a service type accepts. Stored as JSON in `service_types.extra`. */

export function parseServiceRegimes(extra?: string | null): string[] {
  if (!extra?.trim().startsWith('{')) return [];
  try {
    const data = JSON.parse(extra) as { regimes?: unknown };
    if (!Array.isArray(data.regimes)) return [];
    const seen = new Set<string>();
    const codes: string[] = [];
    for (const item of data.regimes) {
      const code = String(item).trim();
      if (!code || seen.has(code)) continue;
      seen.add(code);
      codes.push(code);
    }
    return codes;
  } catch {
    return [];
  }
}

export function serializeServiceRegimes(codes: string[]): string {
  return JSON.stringify({ regimes: codes });
}

/** Keeps the catalog order so two saves of the same marks write the same JSON. */
export function orderServiceRegimes(selected: string[], optionOrder: string[]): string[] {
  const rank = new Map(optionOrder.map((code, index) => [code, index]));
  return [...new Set(selected.filter((code) => code.trim()))].sort((left, right) => {
    const leftRank = rank.get(left) ?? optionOrder.length;
    const rightRank = rank.get(right) ?? optionOrder.length;
    if (leftRank !== rightRank) return leftRank - rightRank;
    return left.localeCompare(right);
  });
}

export function serviceRegimeLabel(
  extra: string | undefined,
  options: { value: string; label: string }[],
): string {
  const codes = parseServiceRegimes(extra);
  if (codes.length === 0) return '—';
  return codes.map((code) => options.find((option) => option.value === code)?.label ?? code).join(', ');
}
