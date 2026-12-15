import { createClient } from "npm:@supabase/supabase-js@2.39.3";
import { sanitizeBio } from "./bio.ts";
import { handleOwnerCorrection, updateOwnerBio } from "./corrections.ts";
import { approveMerge, proposeMerge } from "./merge.ts";

/**
 * ORCID-verified profile claiming.
 *
 * Replaces the previous unverified claim path (any logged-in user could claim
 * any profile). To claim a profile a signed-in user must prove, via their linked
 * ORCID iD, that the profile is theirs:
 *   - OpenAlex profiles carry an ORCID directly → compare to the user's ORCID.
 *   - Google Scholar profiles have no ORCID → resolve the user's ORCID to its
 *     OpenAlex author record and require it to match the profile as cached
 *     server-side in scholar_cache (name and publication titles). The name the
 *     client sends is never used as evidence: it is attacker-controlled.
 * Profiles that cannot be matched this way are NOT self-claimable here; they fall
 * back to admin review (unchanged). Only users with an account + a linked ORCID
 * can reach this path.
 *
 * Deploy with: supabase functions deploy claim-profile --no-verify-jwt
 */

const OPENALEX_BASE = "https://api.openalex.org";
const OA_MAILTO = "info@scholarfolio.org";
const ADMIN_EMAIL = "jonasheller89@gmail.com";

const ALLOWED_ORIGINS = [
  "https://scholarfolio.org",
  "https://www.scholarfolio.org",
  "https://scholarfolio.netlify.app",
  "http://localhost:5173",
];

function isAllowedOrigin(origin: string): boolean {
  if (ALLOWED_ORIGINS.includes(origin)) return true;
  if (/^https:\/\/[a-z0-9-]+--scholarfolio\.netlify\.app$/.test(origin)) return true;
  return false;
}

function corsHeaders(req: Request) {
  const origin = req.headers.get("Origin") || "";
  const allowed = isAllowedOrigin(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    "Access-Control-Allow-Origin": allowed,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
  };
}

const supabase = createClient(
  Deno.env.get("SUPABASE_URL") ?? "",
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
);

// OpenAlex API key: env secret first, then the RLS-locked app_config table
// (same resolution as the scholar function).
let _oaKeyCache: string | null = null;
async function getOpenAlexKey(): Promise<string> {
  const envKey = Deno.env.get("OPENALEX_API_KEY");
  if (envKey) return envKey;
  if (_oaKeyCache !== null) return _oaKeyCache;
  try {
    const { data } = await supabase.from("app_config").select("value").eq("key", "openalex_api_key").maybeSingle();
    _oaKeyCache = data?.value ?? "";
  } catch {
    _oaKeyCache = "";
  }
  return _oaKeyCache ?? "";
}

async function oaFetch(path: string): Promise<any | null> {
  const key = await getOpenAlexKey();
  const url = new URL(OPENALEX_BASE + path);
  if (key) url.searchParams.set("api_key", key);
  else url.searchParams.set("mailto", OA_MAILTO);
  const res = await fetch(url.toString(), { signal: AbortSignal.timeout(12000) });
  if (!res.ok) return null;
  return await res.json();
}

/** Extract the bare 16-digit ORCID (0000-0000-0000-0000) from any ORCID form. */
function normalizeOrcid(raw: string | null | undefined): string {
  if (!raw) return "";
  const m = String(raw).match(/(\d{4}-\d{4}-\d{4}-\d{3}[\dX])/i);
  return m ? m[1].toUpperCase() : "";
}

// Vanity slugs share the URL space with site pages, so the server enforces the
// same rule as ClaimProfileModal — the browser check alone can be bypassed.
const RESERVED_SLUGS = new Set([
  "scholar", "about", "institutions", "terms", "privacy", "changelog", "trending",
  "admin", "api", "sitemap", "unsubscribe", "badge", "embed", "guides",
]);
function isValidSlug(slug: string): boolean {
  return /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(slug) && !RESERVED_SLUGS.has(slug);
}

const normName = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[.,]/g, "").trim().split(/\s+/).filter(Boolean);

/**
 * Person-name match strength.
 *   "full"    — last names equal and the full first name is equal on both sides.
 *   "initial" — last names equal but at least one side only has a first initial
 *               (e.g. "J Heller" vs "Jonas Heller"): weak, see isVerifiedOwner.
 *   "none"    — last names differ or first initials differ.
 */
function nameMatchStrength(a: string, b: string): "full" | "initial" | "none" {
  const an = normName(a), bn = normName(b);
  if (an.length === 0 || bn.length === 0) return "none";
  if (an[an.length - 1] !== bn[bn.length - 1]) return "none"; // last names must match
  if (an[0][0] !== bn[0][0]) return "none"; // first initials must match
  if (an[0].length > 1 && bn[0].length > 1) return an[0] === bn[0] ? "full" : "none";
  return "initial";
}

/** Publication title normalised for overlap matching (case, punctuation, spacing). */
function normTitle(t: unknown): string {
  return String(t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, " ").trim();
}

/** Number of distinct cached-profile titles that also appear among the ORCID's OpenAlex works. */
function titleOverlap(oaTitles: unknown[], cachedTitles: unknown[]): number {
  const oa = new Set(oaTitles.map(normTitle).filter((t) => t.length >= 10));
  const seen = new Set<string>();
  for (const t of cachedTitles.map(normTitle)) if (t.length >= 10 && oa.has(t)) seen.add(t);
  return seen.size;
}

/**
 * Ownership rule for a Google Scholar profile (which carries no ORCID):
 * the ORCID's OpenAlex author must match the SERVER-SIDE cached profile by
 *   (a) full first name + last name, or
 *   (b) first initial + last name AND at least 2 publication titles shared
 *       between the ORCID's OpenAlex works and the cached profile.
 * A last-name + first-initial match alone is never enough ("J Smith" would
 * otherwise let any J. Smith claim every other J. Smith's profile).
 */
function isVerifiedOwner(oaName: string, cachedName: string, oaTitles: unknown[], cachedTitles: unknown[]): boolean {
  const strength = nameMatchStrength(oaName, cachedName);
  if (strength === "none") return false;
  if (strength === "full") return true;
  return titleOverlap(oaTitles, cachedTitles) >= 2;
}

const SCHOLAR_ID_RE = /^[A-Za-z0-9_-]{12}$/;

/** The profile as the scholar edge function cached it; null when never fetched or expired away. */
async function loadCachedScholarProfile(authorId: string): Promise<{ name: string; titles: unknown[] } | null> {
  const { data } = await supabase
    .from("scholar_cache")
    .select("data")
    .eq("url", `https://scholar.google.com/citations?user=${authorId}`)
    .maybeSingle();
  const name = typeof data?.data?.name === "string" ? data.data.name.trim() : "";
  if (!name) return null;
  const pubs = Array.isArray(data.data.publications) ? data.data.publications : [];
  return { name, titles: pubs.map((p: { title?: unknown }) => p?.title) };
}

Deno.serve(async (req) => {
  const cors = corsHeaders(req);
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

  try {
    // Authenticate — an account is required.
    const jwt = (req.headers.get("Authorization") || "").replace("Bearer ", "");
    const { data: { user }, error: authErr } = await supabase.auth.getUser(jwt);
    if (authErr || !user) return json({ error: "Sign in to claim a profile." }, 401);

    const body = await req.json();
    // profileName (client display name) is accepted but deliberately ignored: ownership
    // is checked against the server-side cached profile only.
    const { action, authorId, slug, displayName, bio, field, value } = body as {
      action?: string; authorId?: string; slug?: string;
      displayName?: string; bio?: unknown; field?: string; value?: string;
    };

    // --- Admin: approve a pending "this record is also me" request ---------
    // Checked before the ORCID gate: the admin's own account needs no ORCID.
    if (action === "approve-merge") {
      if (user.email !== ADMIN_EMAIL) return json({ error: "Unauthorized" }, 403);
      const r = await approveMerge(supabase, user, body.reportId, body.aliasId, body.canonicalId);
      return json(r.body, r.status);
    }

    // app_metadata is written only by the ORCID callback (service role); user_metadata
    // is editable by the user and must never count as proof of an ORCID iD.
    const userOrcid = normalizeOrcid(user.app_metadata?.orcid_id);
    if (!userOrcid) {
      return json({ verified: false, reason: "no-orcid", message: "Connect your ORCID iD to claim your profile." });
    }

    // --- Owner: "this other OpenAlex record is also me" ----------------------
    if (action === "propose-merge") {
      const r = await proposeMerge(supabase, oaFetch, user, userOrcid, body.otherId);
      return json(r.body, r.status);
    }

    if (!authorId) return json({ error: "authorId is required" }, 400);

    // --- Owner self-service correction (requires an existing verified claim) ---
    if (action === "correct" || action === "uncorrect") {
      const r = await handleOwnerCorrection(supabase, user.id, authorId, action, field, value);
      return json(r.body, r.status);
    }

    // --- Owner edits their own bio (requires an existing verified claim) ------
    if (action === "set-bio") {
      const r = await updateOwnerBio(supabase, user.id, authorId, bio);
      return json(r.body, r.status);
    }

    // --- Verify ownership via ORCID -------------------------------------------
    let verified = false;
    if (authorId.startsWith("openalex:")) {
      const shortId = authorId.replace("openalex:", "").replace("https://openalex.org/", "").trim();
      if (!/^A\d+$/.test(shortId)) return json({ error: "Invalid OpenAlex id" }, 400);
      const author = await oaFetch(`/authors/${shortId}?select=orcid`);
      verified = normalizeOrcid(author?.orcid) === userOrcid;
    } else {
      // Google Scholar profile: resolve the user's ORCID to its OpenAlex author
      // and compare it with the profile as WE cached it. The client-supplied
      // profileName is display-only and carries no weight (see isVerifiedOwner).
      if (!SCHOLAR_ID_RE.test(authorId)) return json({ error: "Invalid Scholar id" }, 400);
      const cached = await loadCachedScholarProfile(authorId);
      if (!cached) {
        return json({ verified: false, reason: "no-cache", message: "Open this profile on ScholarFolio first so we can verify it, then try again." });
      }
      const [found, works] = await Promise.all([
        oaFetch(`/authors?filter=orcid:${userOrcid}&select=display_name&per_page=1`),
        oaFetch(`/works?filter=author.orcid:${userOrcid}&select=title&per_page=200`),
      ]);
      const oaName = found?.results?.[0]?.display_name;
      const oaTitles = (works?.results ?? []).map((w: { title?: unknown }) => w?.title);
      verified = typeof oaName === "string" && isVerifiedOwner(oaName, cached.name, oaTitles, cached.titles);
    }

    if (action === "verify") {
      return json({ verified });
    }

    if (action === "claim") {
      if (!verified) {
        return json({ verified: false, reason: "not-owner", message: "We couldn't verify that this profile belongs to your ORCID iD." });
      }
      // Enforce one claim per account and unique slug at the app layer already;
      // here we upsert a verified claim owned by this user.
      const row: Record<string, unknown> = {
        user_id: user.id,
        author_id: authorId,
        verified: true,
        orcid: `https://orcid.org/${userOrcid}`,
        verified_via: "orcid",
      };
      if (slug) {
        if (!isValidSlug(slug)) return json({ error: "That URL is reserved or not allowed. Use 3-40 lowercase letters, digits or dashes." }, 400);
        row.slug = slug;
      }
      if (displayName) row.display_name = displayName;
      const cleanBio = sanitizeBio(bio);
      if ("error" in cleanBio) return json({ error: cleanBio.error }, 400);
      if (cleanBio.value) row.bio = cleanBio.value;
      const { error: upErr } = await supabase.from("claimed_profiles").upsert(row, { onConflict: "user_id" });
      if (upErr) return json({ error: upErr.message }, 400);
      return json({ verified: true, claimed: true });
    }

    return json({ error: 'Invalid action. Use "verify" or "claim".' }, 400);
  } catch (e) {
    console.error("claim-profile error:", e);
    return json({ error: "Internal server error" }, 500);
  }
});
