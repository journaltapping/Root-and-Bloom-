const Stripe = require('stripe');
const bcrypt = require('bcryptjs');
const nodemailer = require('nodemailer');

async function sendWelcomeEmail(email, name, tempPassword) {
  const transporter = nodemailer.createTransport({
    host: process.env.EMAIL_HOST || 'smtp.ionos.co.uk',
    port: parseInt(process.env.EMAIL_PORT || '587'),
    secure: false,
    auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASS },
  });

  await transporter.sendMail({
    from: `The Journal Tapping Method <${process.env.EMAIL_FROM}>`,
    to: email,
    subject: 'Welcome to The Journal Tapping Method 🌿',
    html: `
<div style="font-family:Georgia,serif;max-width:560px;margin:0 auto;background:#faf7f2;padding:24px;">
  <div style="background:#1e3a5f;border-radius:16px;padding:32px;text-align:center;margin-bottom:24px;">
    <div style="font-size:11px;color:#bda070;letter-spacing:1.4px;text-transform:uppercase;margin-bottom:8px;">The Journal Tapping Method</div>
    <div style="font-family:Georgia,serif;font-size:28px;color:white;margin-bottom:6px;">Welcome, ${name} 🌿</div>
    <div style="font-size:13px;color:rgba(255,255,255,0.45);">Write It. Tap It. Release It.</div>
  </div>
  <p style="font-size:15px;color:#364152;line-height:1.8;margin-bottom:16px;">Your membership is active. Log in to start your first session:</p>
  <div style="background:#1e3a5f;border-radius:12px;padding:22px 26px;margin-bottom:20px;">
    <div style="font-size:10px;color:rgba(255,255,255,0.35);letter-spacing:.5px;text-transform:uppercase;margin-bottom:4px;">Email</div>
    <div style="font-size:16px;color:#bda070;margin-bottom:16px;">${email}</div>
    <div style="font-size:10px;color:rgba(255,255,255,0.35);letter-spacing:.5px;text-transform:uppercase;margin-bottom:4px;">Temporary password</div>
    <div style="font-family:monospace;font-size:22px;color:white;letter-spacing:4px;">${tempPassword}</div>
  </div>
  <div style="text-align:center;margin-bottom:20px;">
    <a href="https://www.thejournaltappingmethod.com/login.html" style="display:inline-block;background:#bda070;color:white;padding:14px 32px;border-radius:100px;font-size:15px;font-weight:700;text-decoration:none;">Log in to start your session →</a>
  </div>
  <p style="font-size:12px;color:#8e9aaa;text-align:center;">Crisis: Childline 0800 1111 · Samaritans 116 123</p>
</div>`,
  });
}

async function supabaseUpsert(data) {
  const res = await fetch(`${process.env.SUPABASE_URL}/rest/v1/rb_members`, {
    method: 'POST',
    headers: {
      'apikey': (process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_ANON_KEY),
      'Authorization': `Bearer ${(process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_ANON_KEY)}`,
      'Content-Type': 'application/json',
      'Prefer': 'resolution=merge-duplicates',
    },
    body: JSON.stringify(data),
  });
  return res;
}

async function supabaseUpdate(email, data) {
  return fetch(`${process.env.SUPABASE_URL}/rest/v1/rb_members?email=eq.${encodeURIComponent(email)}`, {
    method: 'PATCH',
    headers: {
      'apikey': (process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_ANON_KEY),
      'Authorization': `Bearer ${(process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_ANON_KEY)}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(data),
  });
}

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return { statusCode: 405, body: 'Method not allowed' };

  const stripe = Stripe(process.env.STRIPE_SECRET_KEY);
  const sig = event.headers['stripe-signature'];

  let stripeEvent;
  try {
    stripeEvent = stripe.webhooks.constructEvent(event.body, sig, process.env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    return { statusCode: 400, body: `Webhook error: ${err.message}` };
  }

  try {
    if (stripeEvent.type === 'invoice.payment_succeeded') {
      const invoice = stripeEvent.data.object;
      const customer = await stripe.customers.retrieve(invoice.customer);
      const email = customer.email?.toLowerCase().trim();
      const name = customer.name || email.split('@')[0];
      if (!email) return { statusCode: 200, body: JSON.stringify({ received: true }) };

      // Check if member exists
      const checkRes = await fetch(
        `${process.env.SUPABASE_URL}/rest/v1/rb_members?email=eq.${encodeURIComponent(email)}&select=email`,
        { headers: { 'apikey': (process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_ANON_KEY), 'Authorization': `Bearer ${(process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_ANON_KEY)}` } }
      );
      const existing = await checkRes.json();

      if (!existing || existing.length === 0) {
        // New member
        // Hard-to-guess starter password (members can change it in Settings)
        const words = ['Calm', 'Brave', 'Peace', 'Still', 'Safe', 'Bloom', 'Root', 'Kind'];
        const rnd = require('crypto').randomBytes(4).readUInt32BE(0);
        const tempPwd = words[rnd % words.length] + '-' + require('crypto').randomBytes(4).toString('hex') + '-' + (100 + (rnd % 900));
        const hash = await bcrypt.hash(tempPwd, 10);

        await supabaseUpsert({
          email, name,
          password_hash: hash,
          subscription_status: 'active',
          stripe_customer_id: invoice.customer,
        });

        await sendWelcomeEmail(email, name, tempPwd);

        // Notify admin
        const t = nodemailer.createTransport({
          host: process.env.EMAIL_HOST, port: 587, secure: false,
          auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASS },
        });
        await t.sendMail({
          from: `The Journal Tapping Method <${process.env.EMAIL_FROM}>`,
          to: process.env.ADMIN_EMAIL,
          subject: `🎉 New subscriber — ${name}`,
          html: `<p>New subscriber: <strong>${name}</strong> (${email})</p>`,
        });
      } else {
        await supabaseUpdate(email, { subscription_status: 'active' });
      }
    }

    if (stripeEvent.type === 'customer.subscription.deleted') {
      const customer = await stripe.customers.retrieve(stripeEvent.data.object.customer);
      const email = customer.email?.toLowerCase().trim();
      if (email) await supabaseUpdate(email, { subscription_status: 'cancelled' });
    }
  } catch (err) {
    console.error('Webhook error:', err.message);
  }

  return { statusCode: 200, body: JSON.stringify({ received: true }) };
};
