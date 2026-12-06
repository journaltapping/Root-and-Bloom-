// netlify/functions/register.js
// Switched off in Root & Bloom: accounts are created only after payment,
// by stripe-webhook.js. Leaving this open would let anyone make a free active account.
exports.handler = async () => ({
  statusCode: 410,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ error: 'Please subscribe to create your Root & Bloom account.' }),
});
