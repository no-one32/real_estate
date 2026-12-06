type MailInput = {
  to: string;
  subject: string;
  html: string;
  text: string;
};

/** A setting from Vercel, without stray spaces, quotes or line breaks around it. */
function env(name: string) {
  return (process.env[name] || "").trim().replace(/^["']+|["']+$/g, "").trim();
}

/** Gmail: GMAIL_USER (the address) + GMAIL_APP_PASSWORD (Google account → Security → App passwords). */
function gmailConfigured() {
  return Boolean(env("GMAIL_USER") && env("GMAIL_APP_PASSWORD"));
}

/** An email can be sent: through Gmail when it is set, otherwise through Brevo. */
export function brevoConfigured() {
  return gmailConfigured() || Boolean(env("BREVO_API_KEY") && env("BREVO_FROM_EMAIL"));
}

/** Name shown as the sender (BREVO_FROM_NAME, e.g. "Designscape"). */
function senderName() {
  return env("BREVO_FROM_NAME") || "Designscape";
}

/**
 * Sends one email. Through Gmail when GMAIL_USER + GMAIL_APP_PASSWORD are set: the email really comes
 * from that Gmail account, so Gmail shows its profile photo (the logo) next to it. Otherwise through Brevo.
 */
export async function sendMail(input: MailInput) {
  if (gmailConfigured()) return sendWithGmail(input);
  return sendWithBrevo(input);
}

async function sendWithGmail({ to, subject, html, text }: MailInput) {
  const user = env("GMAIL_USER");
  // Google shows the app password in groups of 4 ("abcd efgh ijkl mnop"): the spaces are not part of it
  const pass = env("GMAIL_APP_PASSWORD").replace(/\s+/g, "");
  try {
    const { createTransport } = await import("nodemailer");
    const transport = createTransport({ service: "gmail", auth: { user, pass } });
    await transport.sendMail({ from: { name: senderName(), address: user }, to, subject, html, text });
    return { ok: true as const };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    // wrong address / app password, or 2-Step Verification is off
    if (/invalid login|username and password not accepted|535/i.test(message)) {
      return { ok: false as const, error: "Gmail refused the login: check GMAIL_USER and GMAIL_APP_PASSWORD in Vercel (app password, not the normal password)" };
    }
    return { ok: false as const, error: message.slice(0, 300) };
  }
}

async function sendWithBrevo({ to, subject, html, text }: MailInput) {
  const key = env("BREVO_API_KEY");
  const from = env("BREVO_FROM_EMAIL");
  if (!key || !from) {
    return { ok: false as const, error: "Brevo is not configured" };
  }
  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      accept: "application/json",
      "content-type": "application/json",
      "api-key": key,
    },
    body: JSON.stringify({
      sender: { email: from, name: senderName() },
      to: [{ email: to }],
      subject,
      htmlContent: html,
      textContent: text,
    }),
  });
  if (!res.ok) {
    const body = await res.text();
    return { ok: false as const, error: body.slice(0, 300) };
  }
  return { ok: true as const };
}

/**
 * The welcome email a client gets when the admin invites them (Designscape, Arabic, RTL).
 * Same layout as the welcome-email design; the pictures and the guide video are served by the site (public/email, public/help).
 */
export function inviteEmail(_name: string, link: string, siteUrl: string) {
  const site = siteUrl.replace(/\/$/, "");
  const logo = `${site}/email/designscape-logo-white.png`;
  // the client guide (YouTube video) played on the site's /guide page, without leaving for YouTube
  const video = `${site}/guide`;
  const thumb = `${site}/email/client-guide-thumb.jpg`;
  const href = escapeAttr(link);
  const text = [
    "مرحباً بك،",
    "",
    "يسعدنا أن نرحّب بك في بوابتك الرقمية الخاصة بمشروعك.",
    "",
    "دليل استخدام البوابة (فيديو):",
    video,
    "",
    "الدخول إلى بوابتك:",
    link,
    "",
    "مع خالص التحية،",
    "فريق Designscape",
  ].join("\n");
  const html = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>body, table, td, p, a { font-family: 'IBM Plex Sans Arabic', Tahoma, Arial, sans-serif; }</style>
<title>مرحباً بك في بوابتك الرقمية</title>
</head>
<body dir="rtl" style="margin:0; padding:0; background-color:#f1f4f8;">
<table dir="rtl" role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f1f4f8;">
<tr>
<td dir="rtl" align="center" style="padding:24px 12px;">

<table dir="rtl" role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%; max-width:600px; background-color:#ffffff; border-radius:16px; overflow:hidden;">

<!-- Hero: the title on the right, the Designscape logo on the left -->
<tr>
<td style="background-color:#0b1424; padding:36px 32px;">
<table dir="ltr" role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
<tr>
<td dir="ltr" width="42%" align="left" valign="middle" style="width:42%; padding:0 16px 0 0; text-align:left;">
<img src="${logo}" width="200" alt="Designscape" style="color:#ffffff; font-size:20px; font-weight:bold; display:block; width:100%; max-width:200px; height:auto; border:0;">
</td>
<td dir="rtl" width="58%" align="right" valign="middle" style="width:58%; font-family:'IBM Plex Sans Arabic', Tahoma, Arial, sans-serif; text-align:right; direction:rtl;">
<p dir="rtl" style="margin:0 0 8px 0; font-size:26px; line-height:1.5; font-weight:bold; color:#ffffff;">مرحباً بك في<br>بوابتك الرقمية</p>
<p dir="rtl" style="margin:0; font-size:15px; line-height:1.8; color:#c9d3e0;">لإدارة ومتابعة مشروعك بكل سهولة</p>
</td>
</tr>
</table>
</td>
</tr>

<!-- Welcome -->
<tr>
<td dir="rtl" align="right" style="padding:36px 32px 8px 32px; font-family:'IBM Plex Sans Arabic', Tahoma, Arial, sans-serif; text-align:right; direction:rtl;">
<table dir="rtl" role="presentation" align="right" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 18px 0;"><tr><td width="48" height="3" bgcolor="#1a6fe0" style="width:48px; height:3px; font-size:0; line-height:0; background-color:#1a6fe0;">&nbsp;</td></tr></table>
<div style="clear:both; height:0; line-height:0; font-size:0;"></div>
<p dir="rtl" style="margin:0 0 12px 0; font-size:22px; font-weight:bold; color:#0b1424;">مرحباً بك،</p>
<p dir="rtl" style="margin:0 0 16px 0; font-size:16px; line-height:1.9; color:#1f2a3a;">يسعدنا أن نرحّب بك في بوابتك الرقمية الخاصة بمشروعك.</p>
<p dir="rtl" style="margin:0 0 16px 0; font-size:16px; line-height:1.9; color:#1f2a3a;">تم إنشاء بوابتك لتمنحك تجربة سهلة ومتكاملة لمتابعة مشروعك، واستعراض الوحدات والتفاصيل والمعلومات الخاصة به، كل ذلك من مكان واحد.</p>
</td>
</tr>

<!-- Guide section -->
<tr>
<td dir="rtl" align="right" style="padding:16px 32px 8px 32px; font-family:'IBM Plex Sans Arabic', Tahoma, Arial, sans-serif; text-align:right; direction:rtl;">
<p dir="rtl" style="margin:0 0 8px 0; font-size:18px; font-weight:bold; color:#0b1424;">دليل استخدام البوابة</p>
<p dir="rtl" style="margin:0 0 20px 0; font-size:15px; line-height:1.9; color:#1f2a3a;">لمساعدتك على البدء، أعددنا لك فيديو توضيحياً يشرح كيفية الدخول إلى البوابة واستعراض أهم ميزاتها واستخدامها.</p>
</td>
</tr>

<!-- Video block -->
<tr>
<td dir="rtl" style="padding:0 32px 8px 32px;">
<table dir="rtl" role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#eef2f7; border-radius:12px;">
<tr>
<td dir="rtl" style="padding:16px;">
<a href="${video}" target="_blank" style="text-decoration:none;">
<img src="${thumb}" width="100%" alt="شاهد فيديو دليل استخدام البوابة" style="display:block; width:100%; max-width:536px; height:auto; border:0; border-radius:8px;">
</a>
</td>
</tr>
<tr>
<td dir="rtl" align="center" style="padding:0 16px 16px 16px; font-family:'IBM Plex Sans Arabic', Tahoma, Arial, sans-serif; font-size:13px; color:#5a6678;">
<a href="${video}" target="_blank" dir="rtl" style="color:#1a6fe0; text-decoration:underline; direction:rtl; unicode-bidi:embed;">&#8207;▶&nbsp;شاهد الفيديو التوضيحي</a>
</td>
</tr>
</table>
</td>
</tr>

<!-- Ready section -->
<tr>
<td dir="rtl" align="right" style="padding:28px 32px 8px 32px; font-family:'IBM Plex Sans Arabic', Tahoma, Arial, sans-serif; text-align:right; direction:rtl;">
<p dir="rtl" style="margin:0 0 8px 0; font-size:18px; font-weight:bold; color:#0b1424;">بوابتك أصبحت جاهزة!</p>
<p dir="rtl" style="margin:0 0 24px 0; font-size:15px; line-height:1.9; color:#1f2a3a;">يمكنك الآن الدخول إلى بوابتك الخاصة والبدء باستكشاف جميع التفاصيل.</p>
</td>
</tr>

<!-- CTA button -->
<tr>
<td dir="rtl" align="center" style="padding:0 32px 28px 32px;">
<table dir="rtl" role="presentation" cellpadding="0" cellspacing="0" border="0">
<tr>
<td dir="rtl" align="center" bgcolor="#1a6fe0" style="border-radius:12px; background-color:#1a6fe0;">
<a href="${href}" target="_blank" style="display:inline-block; padding:15px 48px; font-family:'IBM Plex Sans Arabic', Tahoma, Arial, sans-serif; font-size:17px; font-weight:bold; color:#ffffff; text-decoration:none; border-radius:12px;">الدخول إلى بوابتك</a>
</td>
</tr>
</table>
</td>
</tr>

<!-- Closing -->
<tr>
<td dir="rtl" align="center" style="padding:0 32px 32px 32px; font-family:'IBM Plex Sans Arabic', Tahoma, Arial, sans-serif; text-align:center;">
<p dir="rtl" style="margin:0 0 20px 0; font-size:16px; color:#1f2a3a;">نتمنى لك تجربة ممتعة وسهلة.</p>
<div style="width:120px; height:1px; background-color:#d5dce6; margin:0 auto 20px auto;"></div>
<p dir="rtl" style="margin:0 0 4px 0; font-size:15px; color:#5a6678;">مع خالص التحية،</p>
<p dir="rtl" style="margin:0; font-size:16px; font-weight:bold; color:#0b1424;">فريق Designscape</p>
</td>
</tr>

<!-- Footer -->
<tr>
<td dir="rtl" align="center" style="background-color:#0b1424; padding:22px 32px; font-family:'IBM Plex Sans Arabic', Tahoma, Arial, sans-serif;">
<p dir="rtl" style="margin:0; font-size:12px; letter-spacing:4px; color:#c9d3e0;">BUILD &nbsp;•&nbsp; EXPLORE &nbsp;•&nbsp; MANAGE</p>
</td>
</tr>

</table>

</td>
</tr>
</table>
</body>
</html>
`;
  return { subject: "مرحباً بك في بوابتك الرقمية · Designscape", html, text };
}

function escapeAttr(v: string) {
  return v.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function resetEmail(link: string) {
  const text = `Reset your AXIS password using this link:\n${link}\n\nIf you did not ask for this, ignore the email.`;
  const html = `<p>Reset your AXIS password:</p><p><a href="${link}">Set a new password</a></p><p>If you did not ask for this, ignore the message.</p>`;
  return { subject: "Reset your AXIS password", html, text };
}
