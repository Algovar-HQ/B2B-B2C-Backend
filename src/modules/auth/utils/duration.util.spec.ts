import { parseDurationToSeconds } from './duration.util';

describe('parseDurationToSeconds', () => {
  it('parses unit expressions and numeric strings', () => {
    expect(parseDurationToSeconds('15m')).toBe(900);
    expect(parseDurationToSeconds('7d')).toBe(604800);
    expect(parseDurationToSeconds('2h')).toBe(7200);
    expect(parseDurationToSeconds('30s')).toBe(30);
    expect(parseDurationToSeconds('1w')).toBe(604800);
    expect(parseDurationToSeconds('120')).toBe(120);
  });

  it('throws on invalid expressions', () => {
    expect(() => parseDurationToSeconds('0m')).toThrow();
    expect(() => parseDurationToSeconds('abc')).toThrow();
    expect(() => parseDurationToSeconds('10y')).toThrow();
  });
});
