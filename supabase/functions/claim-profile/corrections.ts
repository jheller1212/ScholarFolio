import type { SupabaseClient } from "npm:@supabase/supabase-js@2.39.3";
import { sanitizeBio } from "./bio.ts";
import {
  MAX_HIDDEN_WORKS,
  MAX_SELF_NAMES,
  OWNER_FIELDS,
  selfNameKey,
  validateOwnerValue,
  workTitleKey,
  type OwnerField,
} from "./fields.ts";

export { OWNER_FIELDS, selfNameKey, validateOwnerValue, workTitleKey };

/**
 * Owner self-service corrections. Only a user holding a verified (ORCID) claim
 * on the profile reaches this, and only descriptive fields are editable —
 * metrics are never overridable, so a correction can't inflate a number.
 *
 * Every value is validated here, not just in the browser: the override is shown
 * to every visitor of the profile.
 */

type Result = { status: number; body: Record<string, unknown> };

function objectText(value: unknown, prop: "title" | "name"): string {
  if (typeof value === "string") return value;
  if (value && typeof value === "object" && typeof (value as Record<string, unknown>)[prop] === "string") {
    return (value as Record<string, string>)[prop];
  }
  return "";
}

/** Fields that hold a list of values (one active row each) rather than one. */
const LIST_FIELDS = {
  hide_work: { prop: "title", key: workTitleKey, max: MAX_HIDDEN_WORKS, full: `You can hide at most ${MAX_HIDDEN_WORKS} papers. Contact us if more are wrong.` },
  self_name: { prop: "name", key: selfNameKey, max: MAX_SELF_NAMES, full: `You can mark at most ${MAX_SELF_NAMES} names as yours. Contact us if more are wrong.` },
} as const;
type ListField = keyof typeof LIST_FIELDS;
function isListField(f: OwnerField): f is ListField {
  return f in LIST_FIELDS;
}

export async function handleOwnerCorrection(
  supabase: SupabaseClient,
  userId: string,
  authorId: string,
  action: "correct" | "uncorrect",
  field: unknown,
  rawValue: unknown,
): Promise<Result> {
  const { data: claim } = await supabase
    .from("claimed_profiles").select("id")
    .eq("user_id", userId).eq("author_id", authorId).eq("verified", true)
    .maybeSingle();
  if (!claim) return { status: 403, body: { error: "You can only correct a profile you have verified as yours." } };

  if (typeof field !== "string" || !(OWNER_FIELDS as readonly string[]).includes(field)) {
    return { status: 400, body: { error: "Unsupported field" } };
  }
  const f = field as OwnerField;

  // Revert: scalar fields drop every active override for the field; list
  // fields (hide_work, self_name) drop only the one entry named in `value`.
  if (action === "uncorrect") {
    if (!isListField(f)) {
      const { error } = await supabase.from("profile_overrides").update({ active: false })
        .eq("author_id", authorId).eq("field", f).eq("active", true);
      return error ? { status: 400, body: { error: error.message } } : { status: 200, body: { ok: true } };
    }
    const v = validateOwnerValue(f, rawValue);
    if ("error" in v) return { status: 400, body: { error: v.error } };
    const spec = LIST_FIELDS[f];
    const { data: rows } = await supabase.from("profile_overrides").select("id, value")
      .eq("author_id", authorId).eq("field", f).eq("active", true);
    const ids = (rows ?? [])
      .filter((r: { value: unknown }) => spec.key(objectText(r.value, spec.prop)) === spec.key(v.value))
      .map((r: { id: string }) => r.id);
    if (ids.length === 0) return { status: 200, body: { ok: true } };
    const { error } = await supabase.from("profile_overrides").update({ active: false }).in("id", ids);
    return error ? { status: 400, body: { error: error.message } } : { status: 200, body: { ok: true } };
  }

  const v = validateOwnerValue(f, rawValue);
  if ("error" in v) return { status: 400, body: { error: v.error } };

  if (isListField(f)) {
    const spec = LIST_FIELDS[f];
    const { data: rows } = await supabase.from("profile_overrides").select("value")
      .eq("author_id", authorId).eq("field", f).eq("active", true);
    const existing = (rows ?? []).map((r: { value: unknown }) => spec.key(objectText(r.value, spec.prop)));
    if (existing.includes(spec.key(v.value))) return { status: 200, body: { ok: true } };
    if (existing.length >= spec.max) return { status: 400, body: { error: spec.full } };
    const { error } = await supabase.from("profile_overrides").insert({
      author_id: authorId, field: f, value: { [spec.prop]: v.value }, verified_via: "orcid", created_by: userId, active: true,
    });
    return error ? { status: 400, body: { error: error.message } } : { status: 200, body: { ok: true } };
  }

  // One active value per scalar field: the owner's latest word replaces any
  // earlier correction, including an admin one.
  await supabase.from("profile_overrides").update({ active: false })
    .eq("author_id", authorId).eq("field", f).eq("active", true);
  const { error } = await supabase.from("profile_overrides").insert({
    author_id: authorId, field: f, value: v.value, verified_via: "orcid", created_by: userId, active: true,
  });
  return error ? { status: 400, body: { error: error.message } } : { status: 200, body: { ok: true } };
}

/**
 * Replace (or clear) the bio on the owner's verified claim. The bio lives on
 * claimed_profiles rather than profile_overrides: it is the owner's own text,
 * not a correction to sourced data. Written with the service role, so the
 * claim is re-checked here and the update is scoped to this user's row.
 */
export async function updateOwnerBio(
  supabase: SupabaseClient,
  userId: string,
  authorId: string,
  rawBio: unknown,
): Promise<Result> {
  const v = sanitizeBio(rawBio);
  if ("error" in v) return { status: 400, body: { error: v.error } };
  const { data, error } = await supabase.from("claimed_profiles")
    .update({ bio: v.value })
    .eq("user_id", userId).eq("author_id", authorId).eq("verified", true)
    .select("id");
  if (error) return { status: 400, body: { error: error.message } };
  if (!data || data.length === 0) {
    return { status: 403, body: { error: "You can only edit the bio of a profile you have verified as yours." } };
  }
  return { status: 200, body: { ok: true, bio: v.value } };
}
