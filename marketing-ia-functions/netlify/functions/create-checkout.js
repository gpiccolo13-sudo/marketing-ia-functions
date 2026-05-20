const https = require('https');

exports.handler = async (event) => {
  // Handle CORS preflight
  if (event.httpMethod === 'OPTIONS') {
    return {
      statusCode: 200,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
      },
      body: '',
    };
  }

  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: 'Method Not Allowed' };
  }

  try {
    const body = JSON.parse(event.body);
    const {
      amount_centavos,
      description,
      email,
      mode,
      success_url,
      metadata_json,
      nombre,
      negocio,
    } = body;

    // Parse metadata
    let metadata = {};
    try { metadata = JSON.parse(metadata_json || '{}'); } catch(e) {}

    // Build Stripe params
    const params = new URLSearchParams();
    params.append('mode', mode === 'subscription' ? 'subscription' : 'payment');
    params.append('currency', 'mxn');
    params.append('customer_email', email || '');
    params.append('success_url', success_url || 'https://marketingai.biz/gracias.html?session_id={CHECKOUT_SESSION_ID}');
    params.append('cancel_url', 'https://marketingai.biz/brief.html?cancelado=1');

    if (mode === 'subscription') {
      params.append('line_items[0][price_data][currency]', 'mxn');
      params.append('line_items[0][price_data][product_data][name]', description || 'Plan Marketing IA');
      params.append('line_items[0][price_data][recurring][interval]', 'month');
      params.append('line_items[0][price_data][unit_amount]', String(amount_centavos));
      params.append('line_items[0][quantity]', '1');
    } else {
      params.append('line_items[0][price_data][currency]', 'mxn');
      params.append('line_items[0][price_data][product_data][name]', description || 'Plan Marketing IA');
      params.append('line_items[0][price_data][unit_amount]', String(amount_centavos));
      params.append('line_items[0][quantity]', '1');
    }

    // Metadata para el pipeline
    Object.entries(metadata).forEach(([k, v]) => {
      params.append(`metadata[${k}]`, String(v).substring(0, 500));
    });
    if (nombre) params.append('metadata[nombre]', String(nombre).substring(0, 500));
    if (negocio) params.append('metadata[negocio]', String(negocio).substring(0, 500));

    // Call Stripe API
    const stripeResponse = await callStripe(params.toString());

if (stripeResponse.error) {
  console.log('STRIPE ERROR:', JSON.stringify(stripeResponse.error));
  return {
    statusCode: 400,
        headers: corsHeaders(),
        body: JSON.stringify({ error: stripeResponse.error.message }),
      };
    }

    return {
      statusCode: 200,
      headers: corsHeaders(),
      body: JSON.stringify({
        checkout_url: stripeResponse.url,
        session_id: stripeResponse.id,
      }),
    };

  } catch (err) {
    return {
      statusCode: 500,
      headers: corsHeaders(),
      body: JSON.stringify({ error: err.message }),
    };
  }
};

function corsHeaders() {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Content-Type': 'application/json',
  };
}

function callStripe(body) {
  const STRIPE_SK = process.env.STRIPE_SECRET_KEY;

  return new Promise((resolve, reject) => {
    const req = https.request({
      hostname: 'api.stripe.com',
      path: '/v1/checkout/sessions',
      method: 'POST',
      headers: {
        'Authorization': 'Bearer ' + STRIPE_SK,
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': Buffer.byteLength(body),
      },
    }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try { resolve(JSON.parse(data)); }
        catch(e) { reject(new Error('Invalid Stripe response')); }
      });
    });
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}
