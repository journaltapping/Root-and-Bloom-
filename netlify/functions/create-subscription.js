// netlify/functions/create-subscription.js
const Stripe = require('stripe');

exports.handler = async (event) => {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Content-Type': 'application/json',
  };

  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers, body: '' };
  }

  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };
  }

  try {
    const stripe = Stripe(process.env.STRIPE_SECRET_KEY);
    const { email, name } = JSON.parse(event.body);

    if (!email || !name) {
      return { statusCode: 400, headers, body: JSON.stringify({ error: 'Name and email are required.' }) };
    }

    // Find or create customer
    const existing = await stripe.customers.list({ email: email.toLowerCase().trim(), limit: 1 });
    let customer = existing.data[0];
    if (!customer) {
      customer = await stripe.customers.create({
        email: email.toLowerCase().trim(),
        name: name.trim(),
      });
    }

    // Create subscription
    const subscription = await stripe.subscriptions.create({
      customer: customer.id,
      items: [{ price: process.env.STRIPE_PRICE_ID }],
      payment_behavior: 'default_incomplete',
      payment_settings: { save_default_payment_method: 'on_subscription' },
      expand: ['latest_invoice.payment_intent'],
    });

    const clientSecret = subscription.latest_invoice?.payment_intent?.client_secret;
    if (!clientSecret) throw new Error('Could not create payment session.');

    return { statusCode: 200, headers, body: JSON.stringify({ clientSecret }) };

  } catch (err) {
    console.error('create-subscription error:', err.message);
    return { statusCode: 500, headers, body: JSON.stringify({ error: err.message }) };
  }
};
