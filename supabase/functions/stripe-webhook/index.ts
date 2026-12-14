import { createClient } from "npm:@supabase/supabase-js@2.39.3";
import Stripe from "npm:stripe@17.7.0";

const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY') ?? '', {
  apiVersion: '2025-02-24.acacia',
});

const endpointSecret = Deno.env.get('STRIPE_WEBHOOK_SECRET') ?? '';

const supabase = createClient(
  Deno.env.get('SUPABASE_URL') ?? '',
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
);

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 200 });
  }

  try {
    const body = await req.text();
    const sig = req.headers.get('stripe-signature');

    if (!sig) {
      return new Response('Missing signature', { status: 400 });
    }

    let event: Stripe.Event;
    try {
      event = await stripe.webhooks.constructEventAsync(body, sig, endpointSecret);
    } catch (err) {
      console.error('Webhook signature verification failed:', err.message);
      return new Response(`Webhook Error: ${err.message}`, { status: 400 });
    }

    if (event.type === 'checkout.session.completed') {
      const session = event.data.object as Stripe.Checkout.Session;
      const userId = session.metadata?.user_id;
      const packId = session.metadata?.pack_id;
      const credits = parseInt(session.metadata?.credits || '0');

      if (!userId || !credits) {
        console.error('Missing metadata in checkout session');
        return new Response('Missing metadata', { status: 400 });
      }

      console.log(`[Webhook] Adding ${credits} credits for user ${userId} (pack: ${packId})`);

      // record_credit_purchase inserts the purchase row and adds the credits in
      // ONE transaction (service-role only), so a paid session can never end up
      // recorded but uncredited. It returns false when the session was already
      // recorded (Stripe retried a delivery we had processed).
      const { data: recorded, error: rpcError } = await supabase.rpc('record_credit_purchase', {
        p_session_id: session.id,
        p_user_id: userId,
        p_pack: packId ?? 'unknown',
        p_credits: credits,
        p_amount_cents: session.amount_total || 0,
      });

      if (rpcError) {
        // Anything but "already recorded" must be a 500 so Stripe retries the
        // delivery; swallowing it with a 200 lost paid credits for good.
        console.error(`[Webhook] record_credit_purchase failed for session ${session.id}:`, rpcError.message);
        return new Response('Purchase not recorded', { status: 500 });
      }

      if (recorded === false) {
        console.log(`[Webhook] Session ${session.id} already processed, skipping`);
        return new Response(JSON.stringify({ received: true, duplicate: true }), {
          headers: { 'Content-Type': 'application/json' },
        });
      }

      console.log(`[Webhook] Successfully added ${credits} credits for user ${userId}`);
    }

    return new Response(JSON.stringify({ received: true }), {
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (error) {
    console.error('Webhook error:', error);
    return new Response('Internal error', { status: 500 });
  }
});
