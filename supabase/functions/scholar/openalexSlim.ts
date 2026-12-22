// Pure helpers for the OpenAlex proxy. No imports, so the app's tests can load
// this file directly.

type Json = Record<string, unknown>;

const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);

function pick(source: unknown, keys: readonly string[]): unknown {
  if (!isObject(source)) return source;
  const out: Json = {};
  for (const key of keys) if (key in source) out[key] = source[key];
  return out;
}

const INSTITUTION_KEYS = ['id', 'display_name', 'country_code'] as const;

const slimInstitution = (v: unknown) => pick(v, INSTITUTION_KEYS);

function slimAuthorship(v: unknown): unknown {
  if (!isObject(v)) return v;
  const out = pick(v, ['author_position']) as Json;
  if ('author' in v) out.author = pick(v.author, ['id', 'display_name']);
  if ('institutions' in v) {
    out.institutions = Array.isArray(v.institutions) ? v.institutions.map(slimInstitution) : v.institutions;
  }
  return out;
}

function slimAffiliation(v: unknown): unknown {
  if (!isObject(v)) return v;
  return 'institution' in v ? { ...v, institution: slimInstitution(v.institution) } : v;
}

function slimRecord(v: unknown): unknown {
  if (!isObject(v)) return v;
  const out: Json = { ...v };
  if (Array.isArray(v.authorships)) out.authorships = v.authorships.map(slimAuthorship);
  if (Array.isArray(v.affiliations)) out.affiliations = v.affiliations.map(slimAffiliation);
  if (Array.isArray(v.last_known_institutions)) {
    out.last_known_institutions = v.last_known_institutions.map(slimInstitution);
  }
  return out;
}

/**
 * Drops the parts of an OpenAlex response the site never reads: contributor
 * roles, ORCID history, raw affiliation strings and institution lineage, which
 * repeat for every author of every work. OpenAlex's `select` only reaches
 * top-level fields, so this has to happen here. It cuts the cached work lists
 * to about a quarter, and with them the database's disk and memory load.
 *
 * A client that needs another author or institution field must add it above.
 */
export function slimOpenAlexResponse(body: unknown): unknown {
  if (!isObject(body)) return body;
  if (Array.isArray(body.results)) return { ...body, results: body.results.map(slimRecord) };
  return slimRecord(body);
}

/**
 * Whether a bearer token can belong to a signed-in user. Anonymous visitors
 * send the project's public key, which is not a user JWT (or, for the legacy
 * key, a JWT without a subject), so asking Auth about it always fails. This
 * only skips that lookup: it never accepts a token, Auth still verifies it.
 */
export function mayBeUserToken(token: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const payload: unknown = JSON.parse(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')));
    return isObject(payload) && typeof payload.sub === 'string' && payload.sub.length > 0;
  } catch {
    return false;
  }
}
