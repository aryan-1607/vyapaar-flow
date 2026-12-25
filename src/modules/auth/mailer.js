const nodemailer = require('nodemailer');
const env = require('../../config/env');
const ApiError = require('../../utils/ApiError');

// Test-only in-memory capture so Jest tests can inspect OTP / reset / invite emails without SMTP.
let lastTestEmail = null;
exports.getLastTestEmail = () => lastTestEmail;
exports.clearLastTestEmail = () => { lastTestEmail = null; };

exports.isEmailConfigured = () => {
  if (env.nodeEnv === 'test') return true;
  return Boolean(process.env.BREVO_API_KEY || (env.smtpUser && env.smtpPass) || env.resendApiKey);
};

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function deliverEmail({ to, subject, text, html, meta = {} }) {
  if (env.nodeEnv === 'test') {
    lastTestEmail = { email: to, subject, text, ...meta };
    return { provider: 'test' };
  }

  // 1. Brevo HTTP API (free 300 emails/day to ANY recipient over HTTPS — no custom domain required)
  if (process.env.BREVO_API_KEY) {
    try {
      const senderEmail = process.env.BREVO_SENDER_EMAIL || env.smtpUser || 'aryanshonak16@gmail.com';
      const senderName = process.env.BREVO_SENDER_NAME || 'VyaparFlow';
      const res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'api-key': process.env.BREVO_API_KEY,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          sender: { name: senderName, email: senderEmail },
          to: [{ email: to }],
          subject,
          textContent: text,
          htmlContent: html,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || `Brevo HTTP ${res.status}`);
      }
      return { provider: 'brevo', messageId: data.messageId };
    } catch (err) {
      console.error('[Mailer] Brevo error:', err?.message || err);
      throw new ApiError(
        502,
        'Unable to send email right now. Please try again later.',
        'EMAIL_DELIVERY_FAILED'
      );
    }
  }

  // 2. Resend HTTP API (preferred — works over HTTPS on Render/cloud hosts where SMTP ports are blocked)
  if (env.resendApiKey) {
    try {
      const fromAddress =
        env.smtpFrom && !env.smtpFrom.toLowerCase().includes('@gmail.com')
          ? env.smtpFrom
          : 'VyaparFlow <onboarding@resend.dev>';
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.resendApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromAddress,
          to: [to],
          subject,
          text,
          html,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || 'Resend error');
      }
      return { provider: 'resend', id: data.id };
    } catch (err) {
      console.error('[Mailer] Resend error:', err?.message || err);
      throw new ApiError(
        502,
        'Unable to send email right now. Please try again later.',
        'EMAIL_DELIVERY_FAILED'
      );
    }
  }

  // 2. SMTP fallback (Gmail App Password, Outlook, Brevo, Mailtrap, etc.)
  if (env.smtpUser && env.smtpPass) {
    const transporter = nodemailer.createTransport({
      host: env.smtpHost,
      port: env.smtpPort,
      secure: env.smtpSecure,
      auth: {
        user: env.smtpUser,
        pass: env.smtpPass,
      },
    });

    try {
      const info = await transporter.sendMail({
        from: env.smtpFrom || env.smtpUser,
        to,
        subject,
        text,
        html,
      });
      return { provider: 'smtp', messageId: info.messageId };
    } catch (err) {
      throw new ApiError(
        502,
        'Unable to send email right now. Please try again later.',
        'EMAIL_DELIVERY_FAILED'
      );
    }
  }

  throw new ApiError(
    503,
    'Email service is not configured on the server yet. Please try again later.',
    'EMAIL_NOT_CONFIGURED'
  );
}

exports.sendOtpEmail = async (toEmail, otp, userName = '') => {
  const safeName = escapeHtml(userName || 'there');
  const subject = 'Your VyaparFlow 8-digit verification code';
  const text = `Hi ${userName || 'there'},\n\nYour VyaparFlow verification code is: ${otp}\n\nThis code is valid for 10 minutes. Do not share it with anyone.`;
  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background: #ffffff;">
      <p style="font-size: 12px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: #4f46e5; margin: 0 0 8px;">VyaparFlow Security</p>
      <h2 style="font-size: 20px; color: #0f172a; margin: 0 0 12px;">Verify your email address</h2>
      <p style="font-size: 14px; color: #475569; margin: 0 0 20px;">Hi ${safeName}, enter the following 8-digit verification code to verify your email:</p>
      <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 16px; text-align: center; margin-bottom: 20px;">
        <span style="font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 28px; font-weight: 700; letter-spacing: 6px; color: #0f172a;">${escapeHtml(otp)}</span>
      </div>
      <p style="font-size: 12px; color: #64748b; margin: 0;">This code expires in 10 minutes. If you didn&apos;t request this, you can safely ignore this email.</p>
    </div>
  `;
  return deliverEmail({ to: toEmail, subject, text, html, meta: { otp } });
};

exports.sendPasswordResetEmail = async (toEmail, resetUrl, userName = '') => {
  const safeName = escapeHtml(userName || 'there');
  const subject = 'Reset your VyaparFlow password';
  const text = `Hi ${userName || 'there'},\n\nReset your password using this link (valid for 30 minutes):\n${resetUrl}\n\nIf you did not request this, you can ignore this email.`;
  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background: #ffffff;">
      <p style="font-size: 12px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: #4f46e5; margin: 0 0 8px;">VyaparFlow Security</p>
      <h2 style="font-size: 20px; color: #0f172a; margin: 0 0 12px;">Reset your password</h2>
      <p style="font-size: 14px; color: #475569; margin: 0 0 20px;">Hi ${safeName}, click the button below to choose a new password. This link expires in 30 minutes and can be used only once.</p>
      <div style="text-align: center; margin: 24px 0;">
        <a href="${escapeHtml(resetUrl)}" style="display: inline-block; background: #4f46e5; color: #ffffff; text-decoration: none; font-weight: 600; font-size: 14px; padding: 12px 24px; border-radius: 8px;">Reset Password</a>
      </div>
      <p style="font-size: 12px; color: #64748b; margin: 0;">If you didn&apos;t request a password reset, you can safely ignore this email.</p>
    </div>
  `;
  return deliverEmail({ to: toEmail, subject, text, html, meta: { resetUrl } });
};

exports.sendTeamInviteEmail = async (toEmail, { inviteUrl, orgName, role, inviterName }) => {
  const safeOrg = escapeHtml(orgName || 'a workspace');
  const safeInviter = escapeHtml(inviterName || 'An admin');
  const safeRole = escapeHtml(role || 'staff');
  const subject = `You're invited to join ${orgName || 'VyaparFlow'}`;
  const text = `${inviterName || 'An admin'} invited you to join ${orgName || 'VyaparFlow'} as ${role}.\n\nAccept invite (valid for 7 days):\n${inviteUrl}`;
  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background: #ffffff;">
      <p style="font-size: 12px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: #4f46e5; margin: 0 0 8px;">VyaparFlow Team Invite</p>
      <h2 style="font-size: 20px; color: #0f172a; margin: 0 0 12px;">Join ${safeOrg}</h2>
      <p style="font-size: 14px; color: #475569; margin: 0 0 20px;">${safeInviter} invited you to join <strong>${safeOrg}</strong> with the role <strong>${safeRole}</strong>. Click below to create your password and get started.</p>
      <div style="text-align: center; margin: 24px 0;">
        <a href="${escapeHtml(inviteUrl)}" style="display: inline-block; background: #4f46e5; color: #ffffff; text-decoration: none; font-weight: 600; font-size: 14px; padding: 12px 24px; border-radius: 8px;">Accept Invitation</a>
      </div>
      <p style="font-size: 12px; color: #64748b; margin: 0;">This invitation link expires in 7 days.</p>
    </div>
  `;
  return deliverEmail({ to: toEmail, subject, text, html, meta: { inviteUrl } });
};
