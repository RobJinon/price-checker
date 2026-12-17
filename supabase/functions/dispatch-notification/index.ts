import { createClient } from 'npm:@supabase/supabase-js@2';
import nodemailer from 'npm:nodemailer@6';

type EventType =
  | 'new_user_signup'
  | 'user_approved'
  | 'user_role_changed'
  | 'user_unapproved'
  | 'user_banned'
  | 'user_unbanned'
  | 'user_deleted'
  | 'note_collaborator_invited';

type NotificationEventMetadata = {
  next_status?: string;
  push_tokens?: unknown;
  note_id?: string;
  note_title?: string;
  owner_id?: string;
  owner_name?: string;
  permission?: string;
};

type NotificationEventRecord = {
  id: string;
  event_type: EventType;
  target_user_id: string | null;
  target_email: string;
  target_name: string | null;
  assigned_role: string | null;
  previous_role?: string | null;
  is_preapproved: boolean;
  metadata?: NotificationEventMetadata | null;
  created_at: string;
};

type DatabaseWebhookPayload = {
  type: 'INSERT' | 'UPDATE' | 'DELETE';
  table: string;
  schema: string;
  record: NotificationEventRecord | null;
  old_record?: NotificationEventRecord | null;
};

type ExpoPushMessage = {
  to: string;
  sound: 'default';
  priority: 'high';
  channelId: string;
  title: string;
  body: string;
  data: Record<string, unknown>;
};

type ExpoPushTicket = {
  status: 'ok' | 'error';
  id?: string;
  message?: string;
  details?: {
    error?: string;
  };
};

type EmailPayload = {
  to: string[];
  bcc?: string[];
  subject: string;
  text: string;
  html: string;
};

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const EXPO_BATCH_SIZE = 100;

function timingSafeEqual(a: string, b: string): boolean {
  const encoder = new TextEncoder();
  const aBytes = encoder.encode(a);
  const bBytes = encoder.encode(b);
  if (aBytes.length !== bBytes.length) return false;
  let diff = 0;
  for (let i = 0; i < aBytes.length; i++) {
    diff |= aBytes[i] ^ bBytes[i];
  }
  return diff === 0;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatRoleLabel(role?: string | null): string {
  switch ((role ?? '').toLowerCase()) {
    case 'owner':
      return 'Owner';
    case 'developer':
      return 'Developer';
    case 'admin':
      return 'Admin';
    case 'editor':
      return 'Editor';
    default:
      return 'Editor';
  }
}

function describeRoleCapabilities(role?: string | null): string {
  switch ((role ?? '').toLowerCase()) {
    case 'owner':
      return 'add, edit, and delete products, stores, and prices, as well as manage all user accounts and roles';
    case 'developer':
      return 'add, edit, and delete products, stores, and prices, as well as manage Admin and Editor accounts';
    case 'admin':
      return 'add, edit, and delete products, stores, and prices, as well as manage Editor accounts';
    default:
      return 'add and edit products, stores, and prices';
  }
}

function formatTimestamp(iso?: string | null): string {
  const date = iso ? new Date(iso) : new Date();
  if (Number.isNaN(date.getTime())) return new Date().toUTCString();
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  });
}

// Isolated email sender helper (Gmail SMTP via App Password).
// To switch providers later (e.g. Resend with a custom domain), only update this function.
async function sendEmail(payload: EmailPayload): Promise<{
  sent: number;
  bccCount?: number;
  skipped?: boolean;
  reason?: string;
}> {
  const recipients = Array.from(
    new Set(payload.to.map((e) => e.trim().toLowerCase()).filter(Boolean))
  );
  if (recipients.length === 0) {
    return { sent: 0, skipped: true, reason: 'No recipients' };
  }

  const recipientSet = new Set(recipients);
  const bccRecipients = Array.from(
    new Set(
      (payload.bcc ?? [])
        .map((e) => e.trim().toLowerCase())
        .filter((e) => Boolean(e) && !recipientSet.has(e))
    )
  );

  const smtpUser = Deno.env.get('SMTP_USER')?.trim();
  const smtpPass = Deno.env.get('SMTP_PASS')?.replace(/\s+/g, '');
  const fromName = Deno.env.get('SMTP_FROM_NAME')?.trim() || 'Price Checker';

  if (!smtpUser || !smtpPass) {
    console.warn('[dispatch-notification] SMTP_USER or SMTP_PASS is not configured; skipping email.');
    return { sent: 0, skipped: true, reason: 'SMTP credentials missing' };
  }

  const transporter = nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: {
      user: smtpUser,
      pass: smtpPass,
    },
  });

  await transporter.sendMail({
    from: `"${fromName.replace(/"/g, '')}" <${smtpUser}>`,
    to: recipients.join(', '),
    ...(bccRecipients.length > 0 ? { bcc: bccRecipients.join(', ') } : {}),
    subject: payload.subject,
    text: payload.text,
    html: payload.html,
  });

  return { sent: recipients.length, bccCount: bccRecipients.length };
}

async function getApprovedManagerEmails(
  supabaseAdmin: ReturnType<typeof createClient>,
  excludeEmail?: string
): Promise<string[]> {
  const normalizedExclude = excludeEmail?.trim().toLowerCase();
  const { data, error } = await supabaseAdmin
    .from('approved_users')
    .select('email')
    .eq('status', 'approved')
    .in('role', ['owner', 'developer', 'admin']);

  if (error) {
    throw error;
  }

  return Array.from(
    new Set(
      (data ?? [])
        .map((row: { email: string }) => row.email.trim().toLowerCase())
        .filter((email: string) => Boolean(email) && email !== normalizedExclude)
    )
  );
}

async function getUserPushTokensByEmail(
  supabaseAdmin: ReturnType<typeof createClient>,
  email: string,
  options?: { onlyEnabled?: boolean }
): Promise<string[]> {
  let query = supabaseAdmin
    .from('user_push_tokens')
    .select('expo_push_token')
    .eq('email', email.trim().toLowerCase());

  if (options?.onlyEnabled) {
    query = query.eq('enabled', true);
  }

  const { data, error } = await query;
  if (error) {
    console.warn('[dispatch-notification] Failed to load user push tokens:', error);
    return [];
  }

  return (data ?? []).map((row: { expo_push_token: string }) => row.expo_push_token);
}

function extractMetadataPushTokens(metadata?: NotificationEventMetadata | null): string[] {
  const raw = metadata?.push_tokens;
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((token): token is string => typeof token === 'string')
    .map((token) => token.trim())
    .filter(Boolean);
}

async function sendExpoPushNotifications(
  supabaseAdmin: ReturnType<typeof createClient>,
  tokens: string[],
  notification: Omit<ExpoPushMessage, 'to'>
): Promise<{ sent: number; deadTokensRemoved: number }> {
  const uniqueTokens = Array.from(new Set(tokens.map((t) => t.trim()).filter(Boolean)));
  if (uniqueTokens.length === 0) {
    return { sent: 0, deadTokensRemoved: 0 };
  }

  const expoAccessToken = Deno.env.get('EXPO_ACCESS_TOKEN')?.trim();
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Accept-Encoding': 'gzip, deflate',
    'Content-Type': 'application/json',
  };
  if (expoAccessToken) {
    headers.Authorization = `Bearer ${expoAccessToken}`;
  }

  const deadTokens: string[] = [];
  let sentCount = 0;

  for (let i = 0; i < uniqueTokens.length; i += EXPO_BATCH_SIZE) {
    const batchTokens = uniqueTokens.slice(i, i + EXPO_BATCH_SIZE);
    const messages: ExpoPushMessage[] = batchTokens.map((token) => ({
      to: token,
      ...notification,
    }));

    const response = await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers,
      body: JSON.stringify(messages),
    });

    if (!response.ok) {
      const errorBody = await response.text();
      console.error(
        `[dispatch-notification] Expo Push API error (${response.status}):`,
        errorBody
      );
      continue;
    }

    const result = (await response.json()) as { data?: ExpoPushTicket[] };
    const tickets = Array.isArray(result.data) ? result.data : [];

    tickets.forEach((ticket, idx) => {
      const token = batchTokens[idx];
      if (ticket.status === 'ok') {
        sentCount += 1;
      } else if (ticket.details?.error === 'DeviceNotRegistered' && token) {
        deadTokens.push(token);
      } else {
        console.warn('[dispatch-notification] Expo Push ticket error:', ticket);
      }
    });
  }

  if (deadTokens.length > 0) {
    const { error: cleanupError } = await supabaseAdmin
      .from('user_push_tokens')
      .delete()
      .in('expo_push_token', deadTokens);
    if (cleanupError) {
      console.warn('[dispatch-notification] Failed to remove dead push tokens:', cleanupError);
    }
  }

  return { sent: sentCount, deadTokensRemoved: deadTokens.length };
}

function buildNewUserEmail(params: {
  targetName: string | null;
  targetEmail: string;
  isPreapproved: boolean;
  assignedRole: string | null;
  pendingCount: number;
  createdAt: string;
}): Omit<EmailPayload, 'to'> {
  const displayName = params.targetName?.trim() || params.targetEmail;
  const roleLabel = formatRoleLabel(params.assignedRole);
  const statusText = params.isPreapproved
    ? `Pre-Approved (${roleLabel})`
    : 'Pending Approval';
  const pendingPhrase =
    params.pendingCount === 1
      ? '1 pending user'
      : `${params.pendingCount} pending users`;
  const timestamp = formatTimestamp(params.createdAt);

  const subject = `[Price Checker] New user signed up: ${displayName} (${params.pendingCount} pending)`;

  const text = [
    'A new user has signed in to Price Checker.',
    '',
    `Name: ${displayName}`,
    `Email: ${params.targetEmail}`,
    `Status: ${statusText}`,
    `Signed up: ${timestamp}`,
    '',
    `Pending users waiting for approval: ${params.pendingCount}`,
    '',
    'Open Price Checker -> Settings -> User Management to review and approve accounts.',
  ].join('\n');

  const statusBadgeBg = params.isPreapproved ? '#ecfdf5' : '#fffbeb';
  const statusBadgeColor = params.isPreapproved ? '#047857' : '#b45309';

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; color: #18181b;">
      <div style="border: 1px solid #e4e4e7; border-radius: 12px; padding: 24px; background: #ffffff;">
        <h2 style="margin: 0 0 8px; font-size: 18px; color: #09090b;">New User Signed Up</h2>
        <p style="margin: 0 0 20px; font-size: 14px; color: #52525b;">
          A new Google account just signed in to <strong>Price Checker</strong>.
        </p>

        <table style="width: 100%; border-collapse: collapse; font-size: 14px; margin-bottom: 20px;">
          <tr>
            <td style="padding: 8px 0; color: #71717a; width: 110px;">Name</td>
            <td style="padding: 8px 0; font-weight: 600; color: #09090b;">${escapeHtml(displayName)}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; color: #71717a;">Email</td>
            <td style="padding: 8px 0; color: #09090b;">${escapeHtml(params.targetEmail)}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; color: #71717a;">Status</td>
            <td style="padding: 8px 0;">
              <span style="display: inline-block; padding: 3px 10px; border-radius: 9999px; font-size: 12px; font-weight: 600; background: ${statusBadgeBg}; color: ${statusBadgeColor};">
                ${escapeHtml(statusText)}
              </span>
            </td>
          </tr>
          <tr>
            <td style="padding: 8px 0; color: #71717a;">Time</td>
            <td style="padding: 8px 0; color: #52525b;">${escapeHtml(timestamp)}</td>
          </tr>
        </table>

        <div style="border-radius: 10px; background: #f4f4f5; padding: 14px 16px; margin-bottom: 18px;">
          <div style="font-size: 12px; text-transform: uppercase; letter-spacing: 0.05em; color: #71717a; font-weight: 600;">
            Approval Queue
          </div>
          <div style="font-size: 16px; font-weight: 700; color: #09090b; margin-top: 4px;">
            ${escapeHtml(pendingPhrase)} waiting for review
          </div>
        </div>

        <p style="margin: 0; font-size: 13px; color: #71717a;">
          Open <strong>Price Checker &rarr; Settings &rarr; User Management</strong> to approve or assign a role.
        </p>
      </div>
    </div>
  `.trim();

  return { subject, text, html };
}

function buildUserApprovedEmail(params: {
  targetName: string | null;
  targetEmail: string;
  assignedRole: string | null;
}): Omit<EmailPayload, 'to' | 'bcc'> {
  const greetingName = params.targetName?.trim() || 'there';
  const roleLabel = formatRoleLabel(params.assignedRole);
  const capabilities = describeRoleCapabilities(params.assignedRole);

  const subject = '[Price Checker] Your account has been approved!';

  const text = [
    `Hi ${greetingName},`,
    '',
    `Your Price Checker account (${params.targetEmail}) has been approved with the ${roleLabel} role.`,
    '',
    `You can now ${capabilities} in the app.`,
    '',
    'Open Price Checker to start using your unlocked features.',
  ].join('\n');

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; color: #18181b;">
      <div style="border: 1px solid #e4e4e7; border-radius: 12px; padding: 24px; background: #ffffff;">
        <div style="display: inline-block; padding: 4px 12px; border-radius: 9999px; background: #ecfdf5; color: #047857; font-size: 12px; font-weight: 700; margin-bottom: 12px;">
          Account Approved
        </div>
        <h2 style="margin: 0 0 10px; font-size: 18px; color: #09090b;">
          Welcome to Price Checker, ${escapeHtml(greetingName)}!
        </h2>
        <p style="margin: 0 0 16px; font-size: 14px; line-height: 1.6; color: #3f3f46;">
          Your account (<strong>${escapeHtml(params.targetEmail)}</strong>) has been approved as
          <strong>${escapeHtml(roleLabel)}</strong>.
        </p>
        <p style="margin: 0 0 20px; font-size: 14px; line-height: 1.6; color: #3f3f46;">
          You can now ${escapeHtml(capabilities)}.
        </p>
        <p style="margin: 0; font-size: 13px; color: #71717a;">
          Open the <strong>Price Checker</strong> app to get started.
        </p>
      </div>
    </div>
  `.trim();

  return { subject, text, html };
}

function buildUserRoleChangedEmail(params: {
  targetName: string | null;
  targetEmail: string;
  previousRole: string | null | undefined;
  assignedRole: string | null;
}): Omit<EmailPayload, 'to' | 'bcc'> {
  const greetingName = params.targetName?.trim() || 'there';
  const previousRoleLabel = formatRoleLabel(params.previousRole);
  const newRoleLabel = formatRoleLabel(params.assignedRole);
  const capabilities = describeRoleCapabilities(params.assignedRole);

  const subject = `[Price Checker] Your role has been updated to ${newRoleLabel}`;

  const text = [
    `Hi ${greetingName},`,
    '',
    `An administrator has updated your role on Price Checker (${params.targetEmail}) from ${previousRoleLabel} to ${newRoleLabel}.`,
    '',
    `With the ${newRoleLabel} role, you can ${capabilities}.`,
    '',
    'Open Price Checker to see your updated permissions.',
  ].join('\n');

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; color: #18181b;">
      <div style="border: 1px solid #e4e4e7; border-radius: 12px; padding: 24px; background: #ffffff;">
        <div style="display: inline-block; padding: 4px 12px; border-radius: 9999px; background: #eff6ff; color: #1d4ed8; font-size: 12px; font-weight: 700; margin-bottom: 12px;">
          Role Updated
        </div>
        <h2 style="margin: 0 0 10px; font-size: 18px; color: #09090b;">
          Your Role Has Changed
        </h2>
        <p style="margin: 0 0 16px; font-size: 14px; line-height: 1.6; color: #3f3f46;">
          Hi ${escapeHtml(greetingName)}, an administrator updated the role for
          <strong>${escapeHtml(params.targetEmail)}</strong>.
        </p>
        <div style="border-radius: 10px; background: #f4f4f5; padding: 14px 16px; margin-bottom: 16px; font-size: 14px;">
          <span style="color: #71717a;">${escapeHtml(previousRoleLabel)}</span>
          <span style="margin: 0 8px; color: #71717a;">&rarr;</span>
          <strong style="color: #09090b;">${escapeHtml(newRoleLabel)}</strong>
        </div>
        <p style="margin: 0 0 20px; font-size: 14px; line-height: 1.6; color: #3f3f46;">
          You can now ${escapeHtml(capabilities)}.
        </p>
        <p style="margin: 0; font-size: 13px; color: #71717a;">
          Open <strong>Price Checker</strong> to view your updated access.
        </p>
      </div>
    </div>
  `.trim();

  return { subject, text, html };
}

function buildUserUnapprovedEmail(params: {
  targetName: string | null;
  targetEmail: string;
}): Omit<EmailPayload, 'to' | 'bcc'> {
  const greetingName = params.targetName?.trim() || 'there';
  const subject = '[Price Checker] Your account has been moved to Pending Approval';

  const text = [
    `Hi ${greetingName},`,
    '',
    `An administrator has moved your Price Checker account (${params.targetEmail}) back to Pending Approval.`,
    '',
    'You can still scan barcodes, browse products and stores, and use your cart. Adding or editing products, stores, and prices will remain paused until your account is re-approved.',
    '',
    'Please contact an administrator if you have any questions.',
  ].join('\n');

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; color: #18181b;">
      <div style="border: 1px solid #e4e4e7; border-radius: 12px; padding: 24px; background: #ffffff;">
        <div style="display: inline-block; padding: 4px 12px; border-radius: 9999px; background: #fffbeb; color: #b45309; font-size: 12px; font-weight: 700; margin-bottom: 12px;">
          Pending Approval
        </div>
        <h2 style="margin: 0 0 10px; font-size: 18px; color: #09090b;">
          Account Approval Paused
        </h2>
        <p style="margin: 0 0 16px; font-size: 14px; line-height: 1.6; color: #3f3f46;">
          Hi ${escapeHtml(greetingName)}, an administrator has moved your account
          (<strong>${escapeHtml(params.targetEmail)}</strong>) back to <strong>Pending Approval</strong>.
        </p>
        <p style="margin: 0 0 20px; font-size: 14px; line-height: 1.6; color: #3f3f46;">
          You can still scan barcodes, browse prices, and use your cart. Editing access will remain paused until an administrator re-approves your account.
        </p>
        <p style="margin: 0; font-size: 13px; color: #71717a;">
          Please reach out to an administrator if you believe this was done in error.
        </p>
      </div>
    </div>
  `.trim();

  return { subject, text, html };
}

function buildUserBannedEmail(params: {
  targetName: string | null;
  targetEmail: string;
}): Omit<EmailPayload, 'to' | 'bcc'> {
  const greetingName = params.targetName?.trim() || 'there';
  const subject = '[Price Checker] Your account has been banned';

  const text = [
    `Hi ${greetingName},`,
    '',
    `Your Price Checker account (${params.targetEmail}) has been banned by an administrator, and your active sessions have been signed out.`,
    '',
    'You can still scan barcodes, browse products and stores, and use the shopping cart as a guest.',
    '',
    'If you believe this was a mistake or would like to request an unban, please contact support.',
  ].join('\n');

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; color: #18181b;">
      <div style="border: 1px solid #e4e4e7; border-radius: 12px; padding: 24px; background: #ffffff;">
        <div style="display: inline-block; padding: 4px 12px; border-radius: 9999px; background: #fef2f2; color: #b91c1c; font-size: 12px; font-weight: 700; margin-bottom: 12px;">
          Account Banned
        </div>
        <h2 style="margin: 0 0 10px; font-size: 18px; color: #09090b;">
          Access Restricted
        </h2>
        <p style="margin: 0 0 16px; font-size: 14px; line-height: 1.6; color: #3f3f46;">
          Hi ${escapeHtml(greetingName)}, your account (<strong>${escapeHtml(params.targetEmail)}</strong>)
          has been banned by an administrator and signed out of active sessions.
        </p>
        <p style="margin: 0 0 20px; font-size: 14px; line-height: 1.6; color: #3f3f46;">
          You can still scan barcodes, browse prices, and use the cart as a guest.
        </p>
        <p style="margin: 0; font-size: 13px; color: #71717a;">
          Please contact support if you would like to request an unban.
        </p>
      </div>
    </div>
  `.trim();

  return { subject, text, html };
}

function buildUserUnbannedEmail(params: {
  targetName: string | null;
  targetEmail: string;
  nextStatus: 'approved' | 'pending';
  assignedRole: string | null;
}): Omit<EmailPayload, 'to' | 'bcc'> {
  const greetingName = params.targetName?.trim() || 'there';
  const isApproved = params.nextStatus === 'approved';
  const roleLabel = formatRoleLabel(params.assignedRole);
  const capabilities = describeRoleCapabilities(params.assignedRole);

  const subject = isApproved
    ? '[Price Checker] Your account has been unbanned and approved'
    : '[Price Checker] Your account has been unbanned';

  const text = isApproved
    ? [
        `Hi ${greetingName},`,
        '',
        `Good news! Your Price Checker account (${params.targetEmail}) has been unbanned and approved with the ${roleLabel} role.`,
        '',
        `You can now sign back in with Google to ${capabilities}.`,
        '',
        'Open Price Checker and sign in to get started.',
      ].join('\n')
    : [
        `Hi ${greetingName},`,
        '',
        `Your Price Checker account (${params.targetEmail}) has been unbanned by an administrator and moved to Pending Approval.`,
        '',
        'You can now sign back in with Google. Editing features will unlock once an administrator approves your account.',
        '',
        'Open Price Checker to sign back in.',
      ].join('\n');

  const badgeBg = isApproved ? '#ecfdf5' : '#fffbeb';
  const badgeColor = isApproved ? '#047857' : '#b45309';
  const badgeText = isApproved ? 'Unbanned & Approved' : 'Account Unbanned';

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; color: #18181b;">
      <div style="border: 1px solid #e4e4e7; border-radius: 12px; padding: 24px; background: #ffffff;">
        <div style="display: inline-block; padding: 4px 12px; border-radius: 9999px; background: ${badgeBg}; color: ${badgeColor}; font-size: 12px; font-weight: 700; margin-bottom: 12px;">
          ${escapeHtml(badgeText)}
        </div>
        <h2 style="margin: 0 0 10px; font-size: 18px; color: #09090b;">
          Your Account Has Been Unbanned
        </h2>
        <p style="margin: 0 0 16px; font-size: 14px; line-height: 1.6; color: #3f3f46;">
          Hi ${escapeHtml(greetingName)}, your account (<strong>${escapeHtml(params.targetEmail)}</strong>)
          ${
            isApproved
              ? `has been unbanned and approved as <strong>${escapeHtml(roleLabel)}</strong>.`
              : 'has been unbanned by an administrator and moved to <strong>Pending Approval</strong>.'
          }
        </p>
        <p style="margin: 0 0 20px; font-size: 14px; line-height: 1.6; color: #3f3f46;">
          ${
            isApproved
              ? `You can now sign back in with Google to ${escapeHtml(capabilities)}.`
              : 'You can now sign back in with Google. Adding and editing prices will unlock once an administrator approves your account.'
          }
        </p>
        <p style="margin: 0; font-size: 13px; color: #71717a;">
          Open <strong>Price Checker</strong> to sign back in on your device.
        </p>
      </div>
    </div>
  `.trim();

  return { subject, text, html };
}

function buildUserDeletedEmail(params: {
  targetName: string | null;
  targetEmail: string;
}): Omit<EmailPayload, 'to' | 'bcc'> {
  const greetingName = params.targetName?.trim() || 'there';
  const subject = '[Price Checker] Your account has been deleted';

  const text = [
    `Hi ${greetingName},`,
    '',
    `Your Price Checker account (${params.targetEmail}) has been permanently deleted by an administrator.`,
    '',
    'You can still use Price Checker as a guest to scan barcodes, compare prices, and manage your shopping cart.',
    '',
    'If you have any questions, please contact support.',
  ].join('\n');

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; color: #18181b;">
      <div style="border: 1px solid #e4e4e7; border-radius: 12px; padding: 24px; background: #ffffff;">
        <div style="display: inline-block; padding: 4px 12px; border-radius: 9999px; background: #fef2f2; color: #b91c1c; font-size: 12px; font-weight: 700; margin-bottom: 12px;">
          Account Deleted
        </div>
        <h2 style="margin: 0 0 10px; font-size: 18px; color: #09090b;">
          Your Account Was Removed
        </h2>
        <p style="margin: 0 0 16px; font-size: 14px; line-height: 1.6; color: #3f3f46;">
          Hi ${escapeHtml(greetingName)}, your Price Checker account
          (<strong>${escapeHtml(params.targetEmail)}</strong>) has been permanently deleted by an administrator.
        </p>
        <p style="margin: 0 0 20px; font-size: 14px; line-height: 1.6; color: #3f3f46;">
          You can still scan barcodes, browse products and stores, and use the shopping cart as a guest.
        </p>
        <p style="margin: 0; font-size: 13px; color: #71717a;">
          Please contact support if you have any questions.
        </p>
      </div>
    </div>
  `.trim();

  return { subject, text, html };
}

async function handleNewUserSignup(
  supabaseAdmin: ReturnType<typeof createClient>,
  record: NotificationEventRecord
) {
  const targetEmail = record.target_email.trim().toLowerCase();

  const [pendingRes, managersRes] = await Promise.all([
    supabaseAdmin.rpc('count_pending_users'),
    supabaseAdmin
      .from('approved_users')
      .select('email')
      .eq('status', 'approved')
      .in('role', ['owner', 'developer', 'admin']),
  ]);

  if (pendingRes.error) {
    console.warn('[dispatch-notification] count_pending_users error:', pendingRes.error);
  }
  if (managersRes.error) {
    throw managersRes.error;
  }

  const pendingCount =
    typeof pendingRes.data === 'number' ? pendingRes.data : Number(pendingRes.data ?? 0);

  const managerEmails = (managersRes.data ?? [])
    .map((row: { email: string }) => row.email.trim().toLowerCase())
    .filter((email: string) => email && email !== targetEmail);

  if (managerEmails.length === 0) {
    return { skipped: true, reason: 'No approved managers to notify', pendingCount };
  }

  const { data: tokenRows, error: tokenError } = await supabaseAdmin
    .from('user_push_tokens')
    .select('expo_push_token')
    .eq('enabled', true)
    .in('email', managerEmails);

  if (tokenError) {
    console.warn('[dispatch-notification] Failed to load manager push tokens:', tokenError);
  }

  const pushTokens = (tokenRows ?? []).map(
    (row: { expo_push_token: string }) => row.expo_push_token
  );

  const displayName = record.target_name?.trim()
    ? `${record.target_name.trim()} (${targetEmail})`
    : targetEmail;
  const pendingLabel =
    pendingCount === 1 ? '1 pending user' : `${pendingCount} pending users`;
  const pushBody = record.is_preapproved
    ? `${displayName} joined (${formatRoleLabel(record.assigned_role)}) • ${pendingLabel}`
    : `${displayName} is waiting for approval • ${pendingLabel}`;

  const emailContent = buildNewUserEmail({
    targetName: record.target_name,
    targetEmail,
    isPreapproved: record.is_preapproved,
    assignedRole: record.assigned_role,
    pendingCount,
    createdAt: record.created_at,
  });

  const [emailResult, pushResult] = await Promise.allSettled([
    sendEmail({ to: managerEmails, ...emailContent }),
    sendExpoPushNotifications(supabaseAdmin, pushTokens, {
      sound: 'default',
      priority: 'high',
      channelId: 'admin-alerts',
      title: 'New User Signed Up',
      body: pushBody,
      data: {
        eventType: 'new_user_signup',
        route: '/(tabs)/settings/users',
        filter: 'pending',
        email: targetEmail,
        pendingCount,
      },
    }),
  ]);

  if (emailResult.status === 'rejected') {
    console.error('[dispatch-notification] Admin email failed:', emailResult.reason);
  }
  if (pushResult.status === 'rejected') {
    console.error('[dispatch-notification] Admin push failed:', pushResult.reason);
  }

  return {
    eventType: 'new_user_signup',
    pendingCount,
    managerCount: managerEmails.length,
    email:
      emailResult.status === 'fulfilled'
        ? emailResult.value
        : { error: String(emailResult.reason) },
    push:
      pushResult.status === 'fulfilled'
        ? pushResult.value
        : { error: String(pushResult.reason) },
  };
}

async function handleUserApproved(
  supabaseAdmin: ReturnType<typeof createClient>,
  record: NotificationEventRecord
) {
  const targetEmail = record.target_email.trim().toLowerCase();
  const roleLabel = formatRoleLabel(record.assigned_role);
  const pushTokens = await getUserPushTokensByEmail(supabaseAdmin, targetEmail);

  const emailContent = buildUserApprovedEmail({
    targetName: record.target_name,
    targetEmail,
    assignedRole: record.assigned_role,
  });

  const [emailResult, pushResult] = await Promise.allSettled([
    sendEmail({ to: [targetEmail], ...emailContent }),
    sendExpoPushNotifications(supabaseAdmin, pushTokens, {
      sound: 'default',
      priority: 'high',
      channelId: 'account-updates',
      title: 'Account Approved!',
      body: `You've been approved as ${roleLabel}. Open Price Checker to start adding and editing prices.`,
      data: {
        eventType: 'user_approved',
        route: '/(tabs)/settings',
        action: 'refresh_approval',
        role: record.assigned_role ?? 'editor',
      },
    }),
  ]);

  if (emailResult.status === 'rejected') {
    console.error('[dispatch-notification] Approval email failed:', emailResult.reason);
  }
  if (pushResult.status === 'rejected') {
    console.error('[dispatch-notification] Approval push failed:', pushResult.reason);
  }

  return {
    eventType: 'user_approved',
    targetEmail,
    email:
      emailResult.status === 'fulfilled'
        ? emailResult.value
        : { error: String(emailResult.reason) },
    push:
      pushResult.status === 'fulfilled'
        ? pushResult.value
        : { error: String(pushResult.reason) },
  };
}

async function handleUserRoleChanged(
  supabaseAdmin: ReturnType<typeof createClient>,
  record: NotificationEventRecord
) {
  const targetEmail = record.target_email.trim().toLowerCase();
  const previousRoleLabel = formatRoleLabel(record.previous_role);
  const newRoleLabel = formatRoleLabel(record.assigned_role);

  const [managerBccEmails, pushTokens] = await Promise.all([
    getApprovedManagerEmails(supabaseAdmin, targetEmail),
    getUserPushTokensByEmail(supabaseAdmin, targetEmail),
  ]);

  const emailContent = buildUserRoleChangedEmail({
    targetName: record.target_name,
    targetEmail,
    previousRole: record.previous_role,
    assignedRole: record.assigned_role,
  });

  const [emailResult, pushResult] = await Promise.allSettled([
    sendEmail({ to: [targetEmail], bcc: managerBccEmails, ...emailContent }),
    sendExpoPushNotifications(supabaseAdmin, pushTokens, {
      sound: 'default',
      priority: 'high',
      channelId: 'account-updates',
      title: 'Role Updated',
      body: `Your role was changed from ${previousRoleLabel} to ${newRoleLabel}.`,
      data: {
        eventType: 'user_role_changed',
        route: '/(tabs)/settings',
        action: 'refresh_approval',
        role: record.assigned_role ?? 'editor',
        previousRole: record.previous_role ?? undefined,
      },
    }),
  ]);

  if (emailResult.status === 'rejected') {
    console.error('[dispatch-notification] Role change email failed:', emailResult.reason);
  }
  if (pushResult.status === 'rejected') {
    console.error('[dispatch-notification] Role change push failed:', pushResult.reason);
  }

  return {
    eventType: 'user_role_changed',
    targetEmail,
    email:
      emailResult.status === 'fulfilled'
        ? emailResult.value
        : { error: String(emailResult.reason) },
    push:
      pushResult.status === 'fulfilled'
        ? pushResult.value
        : { error: String(pushResult.reason) },
  };
}

async function handleUserUnapproved(
  supabaseAdmin: ReturnType<typeof createClient>,
  record: NotificationEventRecord
) {
  const targetEmail = record.target_email.trim().toLowerCase();

  const [managerBccEmails, pushTokens] = await Promise.all([
    getApprovedManagerEmails(supabaseAdmin, targetEmail),
    getUserPushTokensByEmail(supabaseAdmin, targetEmail),
  ]);

  const emailContent = buildUserUnapprovedEmail({
    targetName: record.target_name,
    targetEmail,
  });

  const [emailResult, pushResult] = await Promise.allSettled([
    sendEmail({ to: [targetEmail], bcc: managerBccEmails, ...emailContent }),
    sendExpoPushNotifications(supabaseAdmin, pushTokens, {
      sound: 'default',
      priority: 'high',
      channelId: 'account-updates',
      title: 'Account Moved to Pending',
      body: 'Your account approval was paused and moved back to Pending Approval.',
      data: {
        eventType: 'user_unapproved',
        route: '/(tabs)/settings',
        action: 'refresh_approval',
        previousRole: record.previous_role ?? undefined,
      },
    }),
  ]);

  if (emailResult.status === 'rejected') {
    console.error('[dispatch-notification] Unapprove email failed:', emailResult.reason);
  }
  if (pushResult.status === 'rejected') {
    console.error('[dispatch-notification] Unapprove push failed:', pushResult.reason);
  }

  return {
    eventType: 'user_unapproved',
    targetEmail,
    email:
      emailResult.status === 'fulfilled'
        ? emailResult.value
        : { error: String(emailResult.reason) },
    push:
      pushResult.status === 'fulfilled'
        ? pushResult.value
        : { error: String(pushResult.reason) },
  };
}

async function handleUserBanned(
  supabaseAdmin: ReturnType<typeof createClient>,
  record: NotificationEventRecord
) {
  const targetEmail = record.target_email.trim().toLowerCase();

  const [managerBccEmails, pushTokens] = await Promise.all([
    getApprovedManagerEmails(supabaseAdmin, targetEmail),
    getUserPushTokensByEmail(supabaseAdmin, targetEmail),
  ]);

  const emailContent = buildUserBannedEmail({
    targetName: record.target_name,
    targetEmail,
  });

  const [emailResult, pushResult] = await Promise.allSettled([
    sendEmail({ to: [targetEmail], bcc: managerBccEmails, ...emailContent }),
    sendExpoPushNotifications(supabaseAdmin, pushTokens, {
      sound: 'default',
      priority: 'high',
      channelId: 'account-updates',
      title: 'Account Banned',
      body: 'Your Price Checker account has been banned and signed out. Contact support to request an unban.',
      data: {
        eventType: 'user_banned',
        route: '/(tabs)/settings',
        action: 'revoke_banned',
      },
    }),
  ]);

  // Clear push tokens for the banned account AFTER sending the ban push so the physical
  // device stays clean for guest mode or another account (and re-registers if unbanned later).
  const { error: tokenCleanupError } = await supabaseAdmin
    .from('user_push_tokens')
    .delete()
    .eq('email', targetEmail);

  if (tokenCleanupError) {
    console.warn(
      '[dispatch-notification] Failed to clear push tokens for banned user:',
      tokenCleanupError
    );
  }

  if (emailResult.status === 'rejected') {
    console.error('[dispatch-notification] Ban email failed:', emailResult.reason);
  }
  if (pushResult.status === 'rejected') {
    console.error('[dispatch-notification] Ban push failed:', pushResult.reason);
  }

  return {
    eventType: 'user_banned',
    targetEmail,
    email:
      emailResult.status === 'fulfilled'
        ? emailResult.value
        : { error: String(emailResult.reason) },
    push:
      pushResult.status === 'fulfilled'
        ? pushResult.value
        : { error: String(pushResult.reason) },
  };
}

async function handleUserUnbanned(
  supabaseAdmin: ReturnType<typeof createClient>,
  record: NotificationEventRecord
) {
  const targetEmail = record.target_email.trim().toLowerCase();
  const nextStatus: 'approved' | 'pending' =
    record.metadata?.next_status === 'approved' ? 'approved' : 'pending';
  const roleLabel = formatRoleLabel(record.assigned_role);

  const [managerBccEmails, pushTokens] = await Promise.all([
    getApprovedManagerEmails(supabaseAdmin, targetEmail),
    getUserPushTokensByEmail(supabaseAdmin, targetEmail),
  ]);

  const emailContent = buildUserUnbannedEmail({
    targetName: record.target_name,
    targetEmail,
    nextStatus,
    assignedRole: record.assigned_role,
  });

  const pushBody =
    nextStatus === 'approved'
      ? `Your account has been unbanned and approved as ${roleLabel}. Sign back in to continue.`
      : 'Your account has been unbanned and moved to Pending Approval. You can sign back in now.';

  const [emailResult, pushResult] = await Promise.allSettled([
    sendEmail({ to: [targetEmail], bcc: managerBccEmails, ...emailContent }),
    sendExpoPushNotifications(supabaseAdmin, pushTokens, {
      sound: 'default',
      priority: 'high',
      channelId: 'account-updates',
      title: nextStatus === 'approved' ? 'Account Unbanned & Approved' : 'Account Unbanned',
      body: pushBody,
      data: {
        eventType: 'user_unbanned',
        route: '/(tabs)/settings',
        action: 'refresh_approval',
        nextStatus,
        ...(nextStatus === 'approved' ? { role: record.assigned_role ?? 'editor' } : {}),
      },
    }),
  ]);

  if (emailResult.status === 'rejected') {
    console.error('[dispatch-notification] Unban email failed:', emailResult.reason);
  }
  if (pushResult.status === 'rejected') {
    console.error('[dispatch-notification] Unban push failed:', pushResult.reason);
  }

  return {
    eventType: 'user_unbanned',
    targetEmail,
    nextStatus,
    email:
      emailResult.status === 'fulfilled'
        ? emailResult.value
        : { error: String(emailResult.reason) },
    push:
      pushResult.status === 'fulfilled'
        ? pushResult.value
        : { error: String(pushResult.reason) },
  };
}

async function handleUserDeleted(
  supabaseAdmin: ReturnType<typeof createClient>,
  record: NotificationEventRecord
) {
  const targetEmail = record.target_email.trim().toLowerCase();
  const snapshotTokens = extractMetadataPushTokens(record.metadata);

  const [managerBccEmails, remainingTokens] = await Promise.all([
    getApprovedManagerEmails(supabaseAdmin, targetEmail),
    getUserPushTokensByEmail(supabaseAdmin, targetEmail),
  ]);

  const pushTokens = Array.from(new Set([...snapshotTokens, ...remainingTokens]));

  const emailContent = buildUserDeletedEmail({
    targetName: record.target_name,
    targetEmail,
  });

  const [emailResult, pushResult] = await Promise.allSettled([
    sendEmail({ to: [targetEmail], bcc: managerBccEmails, ...emailContent }),
    sendExpoPushNotifications(supabaseAdmin, pushTokens, {
      sound: 'default',
      priority: 'high',
      channelId: 'account-updates',
      title: 'Account Deleted',
      body: 'Your Price Checker account has been permanently deleted by an administrator.',
      data: {
        eventType: 'user_deleted',
        route: '/(tabs)/settings',
        action: 'revoke_deleted',
      },
    }),
  ]);

  if (emailResult.status === 'rejected') {
    console.error('[dispatch-notification] Delete account email failed:', emailResult.reason);
  }
  if (pushResult.status === 'rejected') {
    console.error('[dispatch-notification] Delete account push failed:', pushResult.reason);
  }

  return {
    eventType: 'user_deleted',
    targetEmail,
    email:
      emailResult.status === 'fulfilled'
        ? emailResult.value
        : { error: String(emailResult.reason) },
    push:
      pushResult.status === 'fulfilled'
        ? pushResult.value
        : { error: String(pushResult.reason) },
  };
}

async function handleNoteCollaboratorInvited(
  supabaseAdmin: ReturnType<typeof createClient>,
  record: NotificationEventRecord
) {
  const targetEmail = record.target_email.trim().toLowerCase();
  const noteId =
    typeof record.metadata?.note_id === 'string' && record.metadata.note_id.trim()
      ? record.metadata.note_id.trim()
      : undefined;
  const noteTitle =
    typeof record.metadata?.note_title === 'string' && record.metadata.note_title.trim()
      ? record.metadata.note_title.trim()
      : 'Untitled list';
  const ownerName =
    typeof record.metadata?.owner_name === 'string' && record.metadata.owner_name.trim()
      ? record.metadata.owner_name.trim()
      : 'Someone';
  const permission = record.metadata?.permission === 'viewer' ? 'viewer' : 'editor';
  const actionVerb = permission === 'viewer' ? 'view' : 'edit';

  const pushTokens = await getUserPushTokensByEmail(supabaseAdmin, targetEmail, {
    onlyEnabled: true,
  });

  let pushResult: { sent: number; deadTokensRemoved: number } | { error: string };
  try {
    pushResult = await sendExpoPushNotifications(supabaseAdmin, pushTokens, {
      sound: 'default',
      priority: 'high',
      channelId: 'list-invites',
      title: 'List Collaboration Invite',
      body: `${ownerName} invited you to ${actionVerb} "${noteTitle}"`,
      data: {
        eventType: 'note_collaborator_invited',
        route: '/(tabs)/notes',
        view: 'invites',
        ...(noteId ? { noteId } : {}),
        permission,
      },
    });
  } catch (error) {
    console.error('[dispatch-notification] Note invite push failed:', error);
    pushResult = { error: String(error) };
  }

  return {
    eventType: 'note_collaborator_invited',
    targetEmail,
    noteId: noteId ?? null,
    permission,
    push: pushResult,
  };
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const expectedSecret = Deno.env.get('WEBHOOK_SECRET')?.trim();
  const providedSecret = req.headers.get('x-webhook-secret')?.trim() ?? '';

  if (!expectedSecret || !timingSafeEqual(providedSecret, expectedSecret)) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

  if (!supabaseUrl || !serviceRoleKey) {
    return new Response(JSON.stringify({ error: 'Supabase environment not configured' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  let payload: DatabaseWebhookPayload;
  try {
    payload = (await req.json()) as DatabaseWebhookPayload;
  } catch {
    return new Response(JSON.stringify({ error: 'Invalid JSON payload' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  if (payload.type !== 'INSERT' || !payload.record) {
    return new Response(JSON.stringify({ skipped: true, reason: 'Ignored non-INSERT event' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  try {
    let summary: Record<string, unknown>;
    switch (payload.record.event_type) {
      case 'new_user_signup':
        summary = await handleNewUserSignup(supabaseAdmin, payload.record);
        break;
      case 'user_approved':
        summary = await handleUserApproved(supabaseAdmin, payload.record);
        break;
      case 'user_role_changed':
        summary = await handleUserRoleChanged(supabaseAdmin, payload.record);
        break;
      case 'user_unapproved':
        summary = await handleUserUnapproved(supabaseAdmin, payload.record);
        break;
      case 'user_banned':
        summary = await handleUserBanned(supabaseAdmin, payload.record);
        break;
      case 'user_unbanned':
        summary = await handleUserUnbanned(supabaseAdmin, payload.record);
        break;
      case 'user_deleted':
        summary = await handleUserDeleted(supabaseAdmin, payload.record);
        break;
      case 'note_collaborator_invited':
        summary = await handleNoteCollaboratorInvited(supabaseAdmin, payload.record);
        break;
      default:
        summary = { skipped: true, reason: `Unknown event_type: ${payload.record.event_type}` };
        break;
    }

    return new Response(JSON.stringify({ ok: true, ...summary }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (error) {
    console.error('[dispatch-notification] Unhandled error:', error);
    return new Response(
      JSON.stringify({
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      }),
      {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  }
});
