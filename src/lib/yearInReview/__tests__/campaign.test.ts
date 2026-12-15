import { describe, it, expect } from 'vitest';
import { isCampaignActive } from '../campaign';

describe('isCampaignActive', () => {
  it('runs through December', () => {
    expect(isCampaignActive(new Date(2026, 11, 1, 0, 0))).toBe(true);
    expect(isCampaignActive(new Date(2026, 11, 15, 12, 0))).toBe(true);
    expect(isCampaignActive(new Date(2026, 11, 31, 23, 59))).toBe(true);
  });

  it('is off from 1 January and before December', () => {
    expect(isCampaignActive(new Date(2027, 0, 1, 0, 0))).toBe(false);
    expect(isCampaignActive(new Date(2027, 5, 1))).toBe(false);
    expect(isCampaignActive(new Date(2026, 10, 30, 23, 59))).toBe(false);
  });
});
