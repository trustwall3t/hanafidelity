"use server";

import { revalidatePath } from "next/cache";
import { getAdminSession } from "@/lib/admin-auth";
import { db } from "@/lib/db";
import { sendSupportReply } from "@/lib/email/send";
import { getResendClient, storeReceivedEmail } from "@/lib/email/inbound";

const INBOX_PATH = "/admin/dashboard/inbox";

export async function syncSupportInbox() {
  const admin = await getAdminSession();
  if (!admin) return { ok: false as const, error: "Unauthorized" };

  try {
    const resend = getResendClient();
    const { data, error } = await resend.emails.receiving.list({ limit: 100 });
    if (error) throw new Error(`Resend could not list received emails: ${error.message}`);

    const providerIds = data.data.map((email) => email.id);
    const savedMessages = providerIds.length
      ? await db.supportConversationMessage.findMany({
          where: { providerId: { in: providerIds } },
          select: { providerId: true },
        })
      : [];
    const savedIds = new Set(
      savedMessages.map((message) => message.providerId).filter(Boolean),
    );
    const missingIds = providerIds.filter((id) => !savedIds.has(id));
    let imported = 0;

    for (let index = 0; index < missingIds.length; index += 5) {
      const results = await Promise.all(
        missingIds
          .slice(index, index + 5)
          .map((id) => storeReceivedEmail(id, resend)),
      );
      imported += results.filter(Boolean).length;
    }

    revalidatePath(INBOX_PATH);
    return {
      ok: true as const,
      imported,
      checked: providerIds.length,
      moreAvailable: data.has_more,
    };
  } catch (error) {
    console.error("Could not sync support inbox from Resend:", error);
    return {
      ok: false as const,
      error:
        error instanceof Error
          ? error.message
          : "Could not sync messages from Resend.",
    };
  }
}

export async function markSupportConversationRead(id: string) {
  const admin = await getAdminSession();
  if (!admin) return { ok: false as const, error: "Unauthorized" };

  await db.supportConversation.update({
    where: { id },
    data: { isRead: true },
  });
  revalidatePath(INBOX_PATH);
  return { ok: true as const };
}

export async function replyToSupportConversation(id: string, input: string) {
  const admin = await getAdminSession();
  if (!admin) return { ok: false as const, error: "Unauthorized" };

  const body = input.trim();
  if (!id || !body) {
    return { ok: false as const, error: "A reply message is required." };
  }
  if (body.length > 10_000) {
    return { ok: false as const, error: "Replies must be 10,000 characters or fewer." };
  }

  const conversation = await db.supportConversation.findUnique({
    where: { id },
  });
  if (!conversation) {
    return { ok: false as const, error: "This conversation could not be found." };
  }

  try {
    const sent = await sendSupportReply({
      to: conversation.senderEmail,
      subject: conversation.subject,
      body,
      inReplyTo: conversation.messageId,
    });
    const message = await db.supportConversationMessage.create({
      data: {
        conversationId: conversation.id,
        providerId: sent?.id ?? null,
        direction: "OUTBOUND",
        senderEmail: admin.email,
        senderName: "Support",
        body,
      },
    });

    await db.supportConversation.update({
      where: { id: conversation.id },
      data: { isRead: true },
    });
    revalidatePath(INBOX_PATH);

    return {
      ok: true as const,
      message: {
        id: message.id,
        direction: message.direction,
        senderEmail: message.senderEmail,
        senderName: message.senderName,
        body: message.body,
        createdAt: message.createdAt.toISOString(),
      },
    };
  } catch (error) {
    console.error("Could not send admin support reply:", error);
    return {
      ok: false as const,
      error: "Could not send reply. Check your email configuration and try again.",
    };
  }
}
