import type { Handler, HandlerEvent } from '@netlify/functions';
import { createClient } from '@supabase/supabase-js';
import { SIGNIN_STATE_TTL_MS, randomToken, sha256, signinCookie } from '../lib/orcidLink.ts';

/**
 * Starts a plain ORCID sign-in (signed-out visitor). Issues the OAuth state
 * server-side, stores its hash with a short TTL and binds it to an HttpOnly
 * browser cookie; orcid-callback consumes it before exchanging the code, so a
 * state the server did not issue to this browser is refused (login CSRF).
 * Mirrors orcid-link-start, minus the JWT: nobody is signed in yet.
 *
 * Client: POST /api/orcid-signin-start with credentials: 'same-origin', then
 * send the returned `state` to ORCID (src/lib/orcidSignIn.ts).
 */

const json = (statusCode: number, body: Record<string, unknown>, headers: Record<string, string> = {}) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers },
  body: JSON.stringify(body),
});

const handler: Handler = async (event: HandlerEvent) => {
  if (event.httpMethod !== 'POST') return json(405, { error: 'Method not allowed' });

  const supabaseUrl = process.env.VITE_SUPABASE_URL || 'https://mixaxkywkojoclgbjjur.supabase.co';
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceRoleKey) return json(500, { error: 'Server misconfigured' });

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const state = randomToken();
  const binding = randomToken();
  const now = Date.now();

  // Abandoned attempts expire on their own; sweep them so the table stays small.
  await supabase.from('orcid_signin_states').delete().lt('expires_at', new Date(now).toISOString());

  const { error: insertError } = await supabase.from('orcid_signin_states').insert({
    state_hash: sha256(state),
    binding_hash: sha256(binding),
    expires_at: new Date(now + SIGNIN_STATE_TTL_MS).toISOString(),
  });
  if (insertError) return json(500, { error: 'Could not start ORCID sign-in' });

  return json(200, { state }, { 'Set-Cookie': signinCookie(binding, SIGNIN_STATE_TTL_MS / 1000) });
};

export { handler };
