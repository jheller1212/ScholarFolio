import { describe, expect, it } from 'vitest';
import { nameToSlug } from '../profileSlug';

describe('nameToSlug', () => {
  it('keeps plain ASCII names as before', () => {
    expect(nameToSlug('Jonas Heller')).toBe('jonas-heller');
    expect(nameToSlug("  Mary-Jane O'Neil ")).toBe('mary-jane-o-neil');
  });

  it('transliterates accented letters instead of dropping them', () => {
    expect(nameToSlug('Frédéric Dufays')).toBe('frederic-dufays');
    expect(nameToSlug('José Núñez')).toBe('jose-nunez');
    expect(nameToSlug('Zoë Müller')).toBe('zoe-muller');
    expect(nameToSlug('Søren Weiß')).toBe('soren-weiss');
    expect(nameToSlug('Łukasz Wałęsa')).toBe('lukasz-walesa');
  });

  it('falls back to the Scholar id when a name has no Latin letters', () => {
    expect(nameToSlug('王小明')).toBe('');
    expect(nameToSlug('王小明', 'NOSPtp8AAAAJ')).toBe('nosptp8aaaaj');
    expect(nameToSlug('Иван Петров', 'AbCdEf12345_')).toBe('abcdef12345');
    // A usable Latin slug still wins over the id.
    expect(nameToSlug('Jonas Heller', 'NOSPtp8AAAAJ')).toBe('jonas-heller');
  });

  it('never ends in a hyphen after truncation', () => {
    const slug = nameToSlug('Abcdefghij Abcdefghij Abcdefghij Abcdefgh Xyz');
    expect(slug.length).toBeLessThanOrEqual(40);
    expect(slug.endsWith('-')).toBe(false);
  });
});
