import sgMail from '@sendgrid/mail';
import { config } from '../config';

const sendgridConfigured = Boolean(config.email.sendgridApiKey?.startsWith('SG.'));
if (sendgridConfigured) {
  sgMail.setApiKey(config.email.sendgridApiKey!);
}

interface EmailOptions {
  to: string;
  subject: string;
  template?: string;
  html?: string;
  text?: string;
  data?: Record<string, any>;
}

const HTML_ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Escape every interpolated value so guest-supplied text cannot inject markup. */
const escapeData = (data: Record<string, any>): Record<string, string> =>
  Object.fromEntries(
    Object.entries(data).map(([k, v]) => [k, String(v ?? '').replace(/[&<>"']/g, c => HTML_ESCAPES[c])])
  );

const templates: Record<string, (data: any) => { html: string; text: string }> = {
  'password-reset': (data) => ({
    html: `
      <h1>Password Reset Request</h1>
      <p>Hi ${data.firstName},</p>
      <p>You requested a password reset. Click the link below to reset your password:</p>
      <p><a href="${config.frontendUrl}/reset-password?token=${data.resetToken}">Reset Password</a></p>
      <p>This link expires in 1 hour.</p>
      <p>If you didn't request this, please ignore this email.</p>
    `,
    text: `Password reset requested. Use this link: ${config.frontendUrl}/reset-password?token=${data.resetToken}`,
  }),
  'inquiry-received': (data) => ({
    html: `
      <h1>New Inquiry Received</h1>
      <p>Reference: ${data.reference}</p>
      <p>Guest: ${data.guestName}</p>
      <p>Email: ${data.guestEmail}</p>
      <p>Check-in: ${data.checkInDate}</p>
      <p>Check-out: ${data.checkOutDate}</p>
      <p>Rooms: ${data.rooms}</p>
    `,
    text: `New inquiry ${data.reference} from ${data.guestName}`,
  }),
  'quotation-sent': (data) => ({
    html: `
      <h1>Your Quotation from ${data.propertyName}</h1>
      <p>Dear ${data.guestName},</p>
      <p>Thank you for your inquiry. Please find your quotation below:</p>
      <p>Reference: ${data.reference}</p>
      <p>Check-in: ${data.checkInDate}</p>
      <p>Check-out: ${data.checkOutDate}</p>
      <p>Total: ${data.currency} ${data.total}</p>
      <p>Valid until: ${data.validUntil}</p>
      <p><a href="${config.frontendUrl}/quotations/${data.reference}">View Quotation</a></p>
    `,
    text: `Quotation ${data.reference} for ${data.currency} ${data.total}. Valid until ${data.validUntil}`,
  }),
  'reservation-confirmed': (data) => ({
    html: `
      <h1>Reservation Confirmed</h1>
      <p>Dear ${data.guestName},</p>
      <p>Your reservation has been confirmed.</p>
      <p>Booking Reference: ${data.reference}</p>
      <p>Check-in: ${data.checkInDate}</p>
      <p>Check-out: ${data.checkOutDate}</p>
      <p>Total: ${data.currency} ${data.total}</p>
    `,
    text: `Reservation ${data.reference} confirmed for ${data.checkInDate} to ${data.checkOutDate}`,
  }),
  'payment-received': (data) => ({
    html: `
      <h1>Payment Received</h1>
      <p>Dear ${data.guestName},</p>
      <p>We have received your payment of ${data.currency} ${data.amount} for reservation ${data.reservationReference}.</p>
      <p>Payment Reference: ${data.paymentReference}</p>
    `,
    text: `Payment of ${data.currency} ${data.amount} received for reservation ${data.reservationReference}`,
  }),
  'check-in-reminder': (data) => ({
    html: `
      <h1>Upcoming Check-in Reminder</h1>
      <p>Dear ${data.guestName},</p>
      <p>Your check-in is scheduled for ${data.checkInDate}.</p>
      <p>Booking Reference: ${data.reference}</p>
      <p>We look forward to welcoming you!</p>
    `,
    text: `Reminder: Check-in on ${data.checkInDate} for reservation ${data.reference}`,
  }),
};

export const sendEmail = async (options: EmailOptions): Promise<boolean> => {
  let html = options.html;
  let text = options.text;

  if (options.template && templates[options.template]) {
    const rendered = templates[options.template](escapeData(options.data || {}));
    html = html || rendered.html;
    text = text || rendered.text;
  }

  if (!sendgridConfigured) {
    console.log(`[email:not-configured] to=${options.to} subject="${options.subject}"`);
    if (config.env !== 'production' && text) console.log(`[email:not-configured] ${text}`);
    return false;
  }

  try {
    await sgMail.send({
      to: options.to,
      from: {
        email: config.email.fromEmail,
        name: config.email.fromName,
      },
      subject: options.subject,
      html: html || text || options.subject,
      text: text || options.subject,
    });
    return true;
  } catch (error) {
    console.error('Email send failed:', error);
    return false;
  }
};

export const sendBulkEmail = async (
  recipients: string[],
  options: Omit<EmailOptions, 'to'>
): Promise<number> => {
  let sent = 0;
  for (const to of recipients) {
    const success = await sendEmail({ ...options, to });
    if (success) sent++;
  }
  return sent;
};