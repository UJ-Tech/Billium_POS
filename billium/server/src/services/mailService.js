/* Password-reset mail delivery.
   No SMTP provider is configured by default: messages are written to
   data/outbox.log and logged to the console so the whole flow is testable.
   Replace sendPasswordResetEmail() with your provider (Resend, SES, SMTP...). */
const fs = require('fs/promises');
const path = require('path');

function createConsoleMailer({ dataDir }) {
  const outboxPath = path.join(dataDir, 'outbox.log');

  return {
    async sendPasswordResetEmail({ to, name, resetUrl, createdAt, expiresAt }) {
      const lines = [
        '----------------------------------------',
        `To: ${to}`,
        `Subject: Reset your Billium password`,
        `Created-At: ${createdAt}`,
        `Expires-At: ${expiresAt}`,
        `Reset-Link: ${resetUrl}`,
        '',
        `Hi ${name || 'there'},`,
        'Use the link above to choose a new Billium password.',
        'If you did not request this, you can ignore this email.'
      ].join('\n');

      await fs.mkdir(dataDir, { recursive: true });
      await fs.appendFile(outboxPath, `${lines}\n`, 'utf8');

      if (process.env.NODE_ENV !== 'test') {
        console.log(`\n[mail] password reset for ${to} -> ${resetUrl}\n`);
      }

      return {
        delivered: false,
        transport: 'console+file',
        outbox: outboxPath,
        preview: { to, resetUrl, createdAt, expiresAt }
      };
    }
  };
}

module.exports = { createConsoleMailer };
