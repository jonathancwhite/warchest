/** Email goes out through Resend. Used only for password resets. */
export const canSendMail = () => Boolean(process.env.RESEND_API_KEY && process.env.MAIL_FROM);

export async function sendMail({ to, subject, text }: { to: string; subject: string; text: string }) {
  if (!canSendMail()) {
    // Never log the message: it holds a reset link.
    console.warn("Password reset asked for, but RESEND_API_KEY and MAIL_FROM are not set");
    return;
  }
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({ from: process.env.MAIL_FROM, to, subject, text }),
  });
  if (!response.ok) console.error(`Resend refused the email: ${response.status}`);
}
