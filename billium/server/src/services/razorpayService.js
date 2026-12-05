/* Razorpay Orders API client & HMAC-SHA256 payment signature verifier.
   Keys are read from RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET env vars (never hardcoded). */
const crypto = require('crypto');

function createRazorpayService({ config, fetchImpl } = {}) {
  const fetchFn = fetchImpl || global.fetch;

  function getKeys() {
    const rzp = (config && config.razorpay) || {};
    return {
      keyId: String(rzp.keyId || '').trim(),
      keySecret: String(rzp.keySecret || '').trim(),
      currency: String(rzp.currency || 'INR').trim().toUpperCase() || 'INR'
    };
  }

  function isConfigured() {
    const { keyId, keySecret } = getKeys();
    return Boolean(keyId && keySecret);
  }

  async function createOrder({ amountPaise, currency, receipt, notes } = {}) {
    const { keyId, keySecret, currency: defaultCurrency } = getKeys();
    if (!keyId || !keySecret) {
      const err = new Error('Razorpay keys are not configured.');
      err.code = 'RAZORPAY_NOT_CONFIGURED';
      throw err;
    }

    const authHeader = 'Basic ' + Buffer.from(`${keyId}:${keySecret}`, 'utf8').toString('base64');
    const res = await fetchFn('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: authHeader,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        amount: Math.round(Number(amountPaise)),
        currency: currency || defaultCurrency,
        receipt: String(receipt || `billium_${Date.now()}`).slice(0, 40),
        notes: notes || {}
      })
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data || !data.id) {
      const desc =
        (data && data.error && (data.error.description || data.error.reason)) ||
        `Razorpay order creation failed (HTTP ${res.status})`;
      const err = new Error(desc);
      err.code = 'PAYMENT_GATEWAY_ERROR';
      throw err;
    }

    return data;
  }

  function verifyPaymentSignature({ orderId, paymentId, signature } = {}) {
    const { keySecret } = getKeys();
    if (!keySecret || !orderId || !paymentId || !signature) return false;

    const payload = `${String(orderId).trim()}|${String(paymentId).trim()}`;
    const expectedHex = crypto.createHmac('sha256', keySecret).update(payload).digest('hex');
    const actualHex = String(signature).trim();

    const expectedBuf = Buffer.from(expectedHex, 'utf8');
    const actualBuf = Buffer.from(actualHex, 'utf8');
    if (expectedBuf.length !== actualBuf.length) return false;
    return crypto.timingSafeEqual(expectedBuf, actualBuf);
  }

  return {
    getKeys,
    isConfigured,
    createOrder,
    verifyPaymentSignature
  };
}

module.exports = { createRazorpayService };
