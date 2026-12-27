export type Mail = { to: string; subject: string };

/** Gives what it sent to `onSent`, then its id. */
export async function sendMail(mail: Mail, onSent?: (sent: Mail) => void) {
  onSent?.(mail);
  return `mail to ${mail.to}`;
}
