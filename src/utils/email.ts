import { env } from '../config/env.js';
import { mailer } from '../config/mailer.js';

export async function sendVerificationEmail(
   email: string,
   name: string,
   token: string
): Promise<void> {
   const link = `${env.CLIENT_URL}/verify-email?token=${encodeURIComponent(token)}`;
   await mailer.sendMail({
      from: 'hello@demomailtrap.co',
      to: email,
      subject: 'Verify your email address',
      text: `Hi ${name}, verify your email address using this link: ${link}`,
      html: `<p>Hi ${escapeHtml(name)},</p><p><a href="${link}">Verify your email address</a></p>`,
   });
}

export async function sendPasswordResetEmail(
   email: string,
   name: string,
   token: string
): Promise<void> {
   const link = `${env.CLIENT_URL}/reset-password?token=${encodeURIComponent(token)}`;
   await mailer.sendMail({
      from: env.EMAIL_FROM,
      to: email,
      subject: 'Reset your password',
      text: `Hi ${name}, reset your password using this link: ${link}`,
      html: `<p>Hi ${escapeHtml(name)},</p><p><a href="${link}">Reset your password</a></p>`,
   });
}

function escapeHtml(value: string): string {
   return value.replace(
      /[&<>"']/g,
      (character) =>
         ({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#39;',
         })[character] ?? character
   );
}
