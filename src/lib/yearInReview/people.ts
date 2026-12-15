import { isSameAuthor, normalizeName, parseName } from '../../utils/authorIdentity';

/** Surname key used to bucket names before the (slower) variant comparison. */
export function surnameKey(name: string): string {
  return parseName(normalizeName(name)).last;
}

/**
 * Distinct people among the names added, merging spelling variants
 * ("M. Okafor" and "Maria Okafor") with the shared author-identity rules. The
 * fullest spelling is kept for display.
 */
export class PersonIndex {
  private readonly buckets = new Map<string, number[]>();
  readonly names: string[] = [];

  find(name: string): number {
    for (const i of this.buckets.get(surnameKey(name)) ?? []) {
      if (isSameAuthor(this.names[i], name)) return i;
    }
    return -1;
  }

  add(name: string): number {
    const found = this.find(name);
    if (found >= 0) {
      if (name.length > this.names[found].length) this.names[found] = name;
      return found;
    }
    const key = surnameKey(name);
    const i = this.names.push(name) - 1;
    this.buckets.set(key, [...(this.buckets.get(key) ?? []), i]);
    return i;
  }
}
