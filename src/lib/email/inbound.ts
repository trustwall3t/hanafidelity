import { db } from "@/lib/db";
import { Resend } from "resend";

export function getResendClient() {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) throw new Error("RESEND_API_KEY is not configured");
  return new Resend(apiKey);
}

export async function storeReceivedEmail(emailId: string, resend: Resend) {
  const stored = await db.supportConversationMessage.findUnique({
    where: { providerId: emailId },
    select: { id: true },
  });
  if (stored) return false;

  const { data: email, error } = await resend.emails.receiving.get(emailId);
  if (error) {
    throw new Error(`Could not retrieve received email: ${error.message}`);
  }
  if (!email) throw new Error("Resend returned no received email data");

  const parsedFrom = email.from.match(/^(.*?)\s*<([^<>]+)>$/);
  const senderName = parsedFrom?.[1].replace(/^["']|["']$/g, "").trim();
  const senderEmail = (parsedFrom?.[2] ?? email.from).trim();
  const body =
    email.text?.trim() ||
    (email.html ?? "")
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|li|tr|h[1-6])>/gi, "\n")
      .replace(/<[^>]*>/g, "")
      .replace(/&nbsp;/gi, " ")
      .replace(/&amp;/gi, "&")
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&apos;/gi, "'")
      .trim();

  const references = Object.entries(email.headers ?? {})
    .filter(([name]) =>
      ["in-reply-to", "references"].includes(name.toLowerCase()),
    )
    .flatMap(([, value]) => value.match(/<[^<>]+>/g) ?? []);
  const existingConversation = references.length
    ? await db.supportConversation.findFirst({
        where: { messageId: { in: references } },
      })
    : null;

  if (existingConversation) {
    await db.$transaction([
      db.supportConversationMessage.create({
        data: {
          conversationId: existingConversation.id,
          providerId: emailId,
          direction: "INBOUND",
          senderEmail,
          senderName: senderName || null,
          body: body || "(This email has no text content.)",
          createdAt: new Date(email.created_at),
        },
      }),
      db.supportConversation.update({
        where: { id: existingConversation.id },
        data: { isRead: false },
      }),
    ]);
  } else {
    await db.supportConversation.upsert({
      where: { providerEmailId: emailId },
      create: {
        providerEmailId: emailId,
        messageId: email.message_id,
        senderEmail,
        senderName: senderName || null,
        subject: email.subject || "(no subject)",
        receivedAt: new Date(email.created_at),
        messages: {
          create: {
            providerId: emailId,
            direction: "INBOUND",
            senderEmail,
            senderName: senderName || null,
            body: body || "(This email has no text content.)",
            createdAt: new Date(email.created_at),
          },
        },
      },
      update: {},
    });
  }

  return true;
}
