// Checks the mailbox in backend/.env. Usage: npm run test:email -- you@example.com
// Without an address it only checks the login and sends nothing.
import 'dotenv/config';
import { sendPasswordResetOtpEmail, verifyEmailConnection } from '../src/services/emailService.js';

const to = process.argv[2];

try {
  await verifyEmailConnection();
  console.log('SMTP login OK');
  if (to) {
    await sendPasswordResetOtpEmail({ to, name: 'Test', otp: '000000' });
    console.log('Test email sent. Check the inbox and the spam folder.');
  }
} catch (err) {
  console.error(`Email check failed: ${err.message}`);
  if (err.code === 'EAUTH') console.error('Check SMTP_USER (full email address) and SMTP_PASS (mailbox password).');
  process.exitCode = 1;
}
