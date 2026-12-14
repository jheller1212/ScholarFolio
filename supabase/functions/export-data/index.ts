import { createClient } from "npm:@supabase/supabase-js@2.39.3";

const ALLOWED_ORIGINS = [
  'https://scholarfolio.org',
  'https://www.scholarfolio.org',
  'https://scholarfolio.netlify.app',
];

function isAllowedOrigin(origin: string): boolean {
  if (ALLOWED_ORIGINS.includes(origin)) return true;
  if (/^https:\/\/[a-z0-9-]+--scholarfolio\.netlify\.app$/.test(origin)) return true;
  return false;
}

function getCorsHeaders(req: Request) {
  const origin = req.headers.get('Origin') || '';
  const allowedOrigin = isAllowedOrigin(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    "Access-Control-Allow-Origin": allowedOrigin,
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
  };
}

const supabase = createClient(
  Deno.env.get('SUPABASE_URL') ?? '',
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
);

Deno.serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);

  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization') || '';
    const jwt = authHeader.replace('Bearer ', '');

    if (!jwt) {
      return new Response(
        JSON.stringify({ error: 'Authentication required' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const { data: { user }, error: authError } = await supabase.auth.getUser(jwt);

    if (authError || !user) {
      return new Response(
        JSON.stringify({ error: 'Invalid or expired session' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const userId = user.id;

    // Fetch all user-related data in parallel
    const [credits, purchases, claimedProfiles, requestLogs, emailPrefs, feedback, reports] = await Promise.all([
      supabase.from('user_credits').select('*').eq('user_id', userId).maybeSingle(),
      supabase.from('credit_purchases').select('pack, credits, amount_cents, created_at').eq('user_id', userId),
      supabase.from('claimed_profiles').select('slug, author_id, display_name, bio, created_at').eq('user_id', userId),
      supabase.from('request_logs').select('created_at, source').eq('user_id', userId).order('created_at', { ascending: false }),
      supabase.from('email_preferences').select('digest_opt_in, marketing_opt_in, consented_at, consent_source, wording_version, created_at, updated_at').eq('user_id', userId).maybeSingle(),
      supabase.from('feedback').select('rating, comment, source, profile_viewed, credits_granted, created_at').eq('user_id', userId).order('created_at', { ascending: false }),
      supabase.from('profile_reports').select('author_id, author_name, message, reporter_email, page_url, reporter_feedback, resolved, created_at').eq('user_id', userId).order('created_at', { ascending: false }),
    ]);

    const exportData = {
      exported_at: new Date().toISOString(),
      account: {
        id: user.id,
        email: user.email,
        created_at: user.created_at,
        last_sign_in_at: user.last_sign_in_at,
      },
      credits: credits.data ? {
        // Column is credits_remaining (extra lookups); `credits` never existed.
        balance: credits.data.credits_remaining,
        total_purchased: credits.data.total_purchased,
        monthly_used: credits.data.monthly_used,
        monthly_period: credits.data.monthly_period,
        updated_at: credits.data.updated_at,
      } : null,
      purchases: purchases.data || [],
      claimed_profiles: claimedProfiles.data || [],
      request_logs: (requestLogs.data || []).map(log => ({
        timestamp: log.created_at,
        type: log.source,
      })),
      email_preferences: emailPrefs.data || null,
      feedback: feedback.data || [],
      profile_reports: reports.data || [],
    };

    return new Response(
      JSON.stringify(exportData, null, 2),
      {
        headers: {
          ...corsHeaders,
          'Content-Type': 'application/json',
          'Content-Disposition': `attachment; filename="scholarfolio-data-export-${new Date().toISOString().slice(0, 10)}.json"`,
        },
      }
    );
  } catch (error) {
    console.error('[ExportData] Unexpected error:', error);
    return new Response(
      JSON.stringify({ error: 'Internal error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
