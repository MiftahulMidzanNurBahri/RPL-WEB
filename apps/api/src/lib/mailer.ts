export interface MailDeliveryResult {
  delivered: boolean;
  mode: "resend" | "local_preview" | "unconfigured";
  previewUrl?: string;
}

export function resolveWebAppOrigin(requestOrigin?: string): string {
  const configured = process.env.WEB_ORIGIN?.split(",")[0]?.trim();
  const candidate = requestOrigin?.trim() || configured || "http://127.0.0.1:5173";
  return candidate.replace(/\/$/, "");
}

export function isMailProviderConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim());
}

export async function deliverAuthEmail(options: {
  to: string;
  subject: string;
  html: string;
  text: string;
  actionUrl: string;
}): Promise<MailDeliveryResult> {
  const resendApiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim() || "Lost & Found Pradita <onboarding@resend.dev>";

  if (!resendApiKey) {
    if (process.env.NODE_ENV === "production") {
      return { delivered: false, mode: "unconfigured" };
    }
    console.info(`[AUTH MAIL LOCAL PREVIEW] To: ${options.to} | Subject: ${options.subject} | Link: ${options.actionUrl}`);
    return { delivered: true, mode: "local_preview", previewUrl: options.actionUrl };
  }

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${resendApiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      from,
      to: [options.to],
      subject: options.subject,
      html: options.html,
      text: options.text
    })
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => "");
    throw new Error(`Email delivery failed (${response.status}): ${errorText}`);
  }

  return { delivered: true, mode: "resend" };
}
