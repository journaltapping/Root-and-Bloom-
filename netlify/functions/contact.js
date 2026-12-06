// netlify/functions/contact.js
const nodemailer = require('nodemailer');

exports.handler = async (event) => {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Content-Type': 'application/json',
  };

  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers, body: '' };
  if (event.httpMethod !== 'POST') return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };

  try {
    const { name, email, subject, message } = JSON.parse(event.body);
    if (!name || !email || !message) {
      return { statusCode: 400, headers, body: JSON.stringify({ error: 'Name, email and message required.' }) };
    }

    const transporter = nodemailer.createTransport({
      host: process.env.EMAIL_HOST || 'smtp.sendgrid.net',
      port: 587, secure: false,
      auth: { user: process.env.EMAIL_USER || 'apikey', pass: process.env.EMAIL_PASS },
    });

    await transporter.sendMail({
      from:    `The Journal Tapping Method <${process.env.EMAIL_FROM}>`,
      to:      process.env.ADMIN_EMAIL,
      replyTo: email,
      subject: `[JTM Contact] ${subject || 'Message'} — ${name}`,
      html:    `<p><strong>From:</strong> ${name} &lt;${email}&gt;</p><p><strong>Subject:</strong> ${subject || 'General'}</p><hr/><p>${message.replace(/\n/g, '<br/>')}</p>`,
    });

    return { statusCode: 200, headers, body: JSON.stringify({ ok: true }) };
  } catch (err) {
    console.error('Contact error:', err.message);
    return { statusCode: 500, headers, body: JSON.stringify({ error: 'Could not send message.' }) };
  }
};
