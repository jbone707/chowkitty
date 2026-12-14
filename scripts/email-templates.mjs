// Builds the Chowkitty sign-in emails in supabase/templates/.
// Paste each file into Supabase > Authentication > Emails > Templates (subject is the first line comment).
// Run: node scripts/email-templates.mjs
import { mkdirSync, writeFileSync } from "node:fs";

const LOGO = "https://www.chowkitty.com/icon-512.png";
const SITE = "https://www.chowkitty.com";

const emails = {
  "reset-password": {
    subject: "Reset your Chowkitty password",
    heading: "Reset your password",
    body: "Someone asked to reset the password for {{ .Email }}. Tap the button to pick a new one. The link works for 1 hour.",
    button: "Pick a new password",
    after: "Didn't ask for this? You can ignore this email. Your password stays the same.",
  },
  "magic-link": {
    subject: "Your Chowkitty sign-in link",
    heading: "Sign in to Chowkitty",
    body: "Tap the button to sign in as {{ .Email }}. The link works once, for 1 hour.",
    button: "Sign in",
    after: "Didn't ask for this? You can ignore this email.",
  },
  "confirm-signup": {
    subject: "Confirm your Chowkitty account",
    heading: "Welcome to Chowkitty",
    body: "Tap the button to confirm {{ .Email }} and finish setting up your account.",
    button: "Confirm my email",
    after: "Didn't sign up? You can ignore this email.",
  },
  invite: {
    subject: "You're invited to Chowkitty",
    heading: "You're invited",
    body: "Your crew uses Chowkitty to share the cost of meals on shift. Tap the button to set up your account.",
    button: "Join Chowkitty",
    after: "Not expecting this? You can ignore this email.",
  },
  "change-email": {
    subject: "Confirm your new Chowkitty email",
    heading: "Confirm your new email",
    body: "Tap the button to change your Chowkitty email from {{ .Email }} to {{ .NewEmail }}.",
    button: "Confirm new email",
    after: "Didn't ask for this? Ignore this email and nothing changes.",
  },
  reauthentication: {
    subject: "Your Chowkitty code",
    heading: "Your code",
    body: "Enter this code in Chowkitty to confirm it's you:",
    code: true,
    after: "Didn't ask for this? You can ignore this email.",
  },
};

const page = (e) => `<!-- Subject: ${e.subject} -->
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>${e.subject}</title>
</head>
<body style="margin:0;padding:0;background:#f6f4ef;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f6f4ef;">
<tr><td align="center" style="padding:28px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:480px;">
<tr><td align="center" style="padding:0 0 18px;">
<a href="${SITE}" style="text-decoration:none;color:#1b1b1a;">
<img src="${LOGO}" width="72" height="72" alt="Chowkitty" style="display:block;border:0;border-radius:18px;margin:0 auto 8px;">
<span style="font-family:Arial,Helvetica,sans-serif;font-size:22px;font-weight:800;letter-spacing:-0.3px;color:#1b1b1a;">Chowkitty</span>
</a>
</td></tr>
<tr><td style="background:#ffffff;border:1px solid #e4e0d7;border-radius:16px;padding:28px 24px;font-family:Arial,Helvetica,sans-serif;color:#1b1b1a;">
<h1 style="margin:0 0 12px;font-size:24px;line-height:1.2;font-weight:800;color:#1b1b1a;">${e.heading}</h1>
<p style="margin:0 0 22px;font-size:16px;line-height:1.5;color:#1b1b1a;">${e.body}</p>
${
  e.code
    ? `<p style="margin:0 0 22px;font-size:32px;font-weight:800;letter-spacing:6px;color:#1b1b1a;">{{ .Token }}</p>`
    : `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 22px;"><tr><td style="background:#b3261e;border-radius:12px;">
<a href="{{ .ConfirmationURL }}" style="display:inline-block;padding:14px 24px;font-size:16px;font-weight:700;color:#ffffff;text-decoration:none;">${e.button}</a>
</td></tr></table>
<p style="margin:0 0 6px;font-size:13px;line-height:1.5;color:#57534c;">Button not working? Copy this link into your browser:</p>
<p style="margin:0 0 22px;font-size:13px;line-height:1.5;word-break:break-all;"><a href="{{ .ConfirmationURL }}" style="color:#b3261e;">{{ .ConfirmationURL }}</a></p>`
}
<p style="margin:0;font-size:13px;line-height:1.5;color:#57534c;">${e.after}</p>
</td></tr>
<tr><td align="center" style="padding:18px 8px 0;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.5;color:#57534c;">
Chowkitty: one kitty for the whole crew's meals.<br>
Questions? Write to <a href="mailto:support@chowkitty.com" style="color:#57534c;">support@chowkitty.com</a>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>
`;

mkdirSync("supabase/templates", { recursive: true });
for (const [name, e] of Object.entries(emails)) {
  writeFileSync(`supabase/templates/${name}.html`, page(e));
}
console.log(`Wrote ${Object.keys(emails).length} templates to supabase/templates/`);
