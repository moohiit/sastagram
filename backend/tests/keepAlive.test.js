import { describe, it, expect } from 'vitest';
import {
  AWAKE_FROM_UTC,
  AWAKE_UNTIL_UTC,
  inKeepAliveWindow,
  startKeepAlive,
} from '../utils/keepAlive.js';

const at = (hhmm) => new Date(`2027-01-15T${hhmm}:00Z`);

describe('Render keep-alive', () => {
  it('runs from 10:00 to 19:00 IST (04:30-13:30 UTC)', () => {
    expect(inKeepAliveWindow(at('04:29'))).toBe(false);
    expect(inKeepAliveWindow(at('04:30'))).toBe(true);
    expect(inKeepAliveWindow(at('09:00'))).toBe(true);
    expect(inKeepAliveWindow(at('13:29'))).toBe(true);
    expect(inKeepAliveWindow(at('13:30'))).toBe(false);
    expect(inKeepAliveWindow(at('00:00'))).toBe(false);
    expect(inKeepAliveWindow(at('20:00'))).toBe(false);
  });

  // Render's 750 free hours a month are shared by every free service in the
  // workspace, and two services run this loop. Each stays up 15 minutes
  // after the last ping. Keep at least 100 hours a month for visitors.
  it('leaves room in the 750 free hours for two services in a 31-day month', () => {
    const hoursPerDay = (AWAKE_UNTIL_UTC - AWAKE_FROM_UTC) / 60 + 0.25;
    expect(2 * hoursPerDay * 31).toBeLessThanOrEqual(650);
  });

  it('does nothing without KEEP_ALIVE_URLS', () => {
    expect(startKeepAlive('')).toBeNull();
    expect(startKeepAlive(' , ')).toBeNull();
  });
});
