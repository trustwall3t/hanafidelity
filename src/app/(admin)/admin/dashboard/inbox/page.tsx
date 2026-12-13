import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/admin-auth";
import { db } from "@/lib/db";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { PageIcons } from "@/lib/icons/page-icons";
import { SupportInbox } from "./SupportInbox";

export const dynamic = "force-dynamic";

export default async function AdminInboxPage() {
  const admin = await getAdminSession();
  if (!admin) redirect("/admin/login");

  const conversations = await db.supportConversation.findMany({
    orderBy: [{ receivedAt: "desc" }, { createdAt: "desc" }],
    take: 100,
    include: {
      messages: {
        orderBy: { createdAt: "asc" },
        take: 100,
      },
    },
  });

  const rows = conversations.map((conversation) => ({
    id: conversation.id,
    senderEmail: conversation.senderEmail,
    senderName: conversation.senderName,
    subject: conversation.subject,
    receivedAt: conversation.receivedAt.toISOString(),
    isRead: conversation.isRead,
    messages: conversation.messages.map((message) => ({
      id: message.id,
      direction: message.direction,
      senderEmail: message.senderEmail,
      senderName: message.senderName,
      body: message.body,
      createdAt: message.createdAt.toISOString(),
    })),
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        icon={PageIcons.email}
        title="Email inbox"
        description="Read customer emails and reply directly from the admin dashboard."
      />
      <SupportInbox initialConversations={rows} />
    </div>
  );
}
