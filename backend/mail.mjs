// Email delivery. Resend over HTTPS in production; a console printer for local development only.
export const consoleMailer = { async sendCode(to, code) { console.log(`[dev mail] to=${to} code=${code}`); } };

export const resendMailer = ({ apiKey, from, fetchImpl = fetch }) => ({
  async sendCode(to, code, expiryS) {
    const mins = Math.round(expiryS / 60);
    const text = `Your Cozy K.C Car Wash verification code is ${code}.\n\nIt expires in ${mins} minutes. If you did not ask for it, you can ignore this email.`;
    const html = `<div style="font-family:system-ui,sans-serif;max-width:420px;margin:auto;padding:24px"><h2 style="margin:0 0 8px">Cozy K.C Car Wash</h2><p>Your verification code is</p><p style="font-size:34px;letter-spacing:10px;font-weight:700;margin:8px 0">${code}</p><p style="color:#555">It expires in ${mins} minutes. If you did not ask for it, you can ignore this email.</p></div>`;
    const r = await fetchImpl('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from, to: [to], subject: `Your Cozy K.C verification code: ${code}`, text, html }),
    });
    if (!r.ok) throw new Error(`mail provider answered ${r.status}`);
  },
});
