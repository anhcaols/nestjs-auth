import { durationToSeconds } from './duration.util';

describe('durationToSeconds', () => {
  it.each([
    ['15m', 900],
    ['7d', 604800],
    ['1h', 3600],
    ['30s', 30],
  ])('converts %s', (value, expected) => {
    expect(durationToSeconds(value)).toBe(expected);
  });
  it('rejects an unsafe format', () =>
    expect(() => durationToSeconds('forever')).toThrow('Invalid duration'));
});
