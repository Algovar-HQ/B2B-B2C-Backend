const UNIT_SECONDS: Record<string, number> = {
  s: 1,
  m: 60,
  h: 3600,
  d: 86400,
  w: 604800,
};

export function parseDurationToSeconds(expression: string): number {
  const trimmed = expression.trim();
  if (/^\d+$/.test(trimmed)) {
    const seconds = Number(trimmed);
    if (seconds > 0) return seconds;
  }

  const match = /^(\d+)([smhdw])$/i.exec(trimmed);
  if (!match) {
    throw new Error(`Invalid duration format: "${expression}"`);
  }

  const amount = Number(match[1]);
  const unit = match[2].toLowerCase();
  const multiplier = UNIT_SECONDS[unit];

  if (!multiplier || amount <= 0) {
    throw new Error(`Invalid duration value: "${expression}"`);
  }

  return amount * multiplier;
}
