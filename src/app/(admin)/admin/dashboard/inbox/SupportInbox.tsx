"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { useRouter } from "next/navigation";
import {
  markSupportConversationRead,
  replyToSupportConversation,
  syncSupportInbox,
} from "@/actions/admin/supportInbox";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { LoaderCircle, Mail, RefreshCw, Send } from "lucide-react";

type InboxMessage = {
  id: string;
  direction: string;
  senderEmail: string;
  senderName: string | null;
  body: string;
  createdAt: string;
};

type InboxConversation = {
  id: string;
  senderEmail: string;
  senderName: string | null;
  subject: string;
  receivedAt: string;
  isRead: boolean;
  messages: InboxMessage[];
};

function formatDate(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export function SupportInbox({
  initialConversations,
}: {
  initialConversations: InboxConversation[];
}) {
  const router = useRouter();
  const initialSyncStarted = useRef(false);
  const [conversations, setConversations] = useState(initialConversations);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [reply, setReply] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState("");
  const selected = conversations.find((item) => item.id === selectedId) ?? null;

  const syncInbox = useCallback(async () => {
    if (syncing) return;
    setSyncing(true);
    setSyncMessage("");
    try {
      const result = await syncSupportInbox();
      if (!result.ok) {
        setSyncMessage(result.error);
        return;
      }
      setSyncMessage(
        result.imported > 0
          ? `Imported ${result.imported} new email${result.imported === 1 ? "" : "s"}.`
          : `Inbox is up to date (${result.checked} recent Resend emails checked).`,
      );
      if (result.moreAvailable) {
        setSyncMessage(
          `${result.imported} new emails imported. Resend has older messages; sync again to check the next page.`,
        );
      }
      router.refresh();
    } catch (syncError) {
      console.error("Could not sync admin inbox:", syncError);
      setSyncMessage("Could not sync from Resend. Please try again.");
    } finally {
      setSyncing(false);
    }
  }, [router, syncing]);

  useEffect(() => {
    if (initialSyncStarted.current) return;
    initialSyncStarted.current = true;
    void syncInbox();
  }, [syncInbox]);

  async function selectConversation(conversation: InboxConversation) {
    setSelectedId(conversation.id);
    setError("");
    setReply("");
    if (conversation.isRead) return;

    setConversations((items) =>
      items.map((item) =>
        item.id === conversation.id ? { ...item, isRead: true } : item,
      ),
    );
    const result = await markSupportConversationRead(conversation.id);
    if (!result.ok) setError(result.error);
  }

  async function submitReply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || !reply.trim() || sending) return;

    setSending(true);
    setError("");
    let result: Awaited<ReturnType<typeof replyToSupportConversation>>;
    try {
      result = await replyToSupportConversation(selected.id, reply);
    } catch (sendError) {
      console.error("Could not complete admin support reply:", sendError);
      setError("The reply could not be completed. Check the thread before retrying.");
      setSending(false);
      return;
    }
    setSending(false);

    if (!result.ok) {
      setError(result.error);
      return;
    }

    setConversations((items) =>
      items.map((item) =>
        item.id === selected.id
          ? {
              ...item,
              isRead: true,
              messages: [...item.messages, result.message],
            }
          : item,
      ),
    );
    setReply("");
  }

  return (
    <div className="grid min-h-[620px] overflow-hidden rounded-xl border border-border bg-card md:grid-cols-[320px_minmax(0,1fr)]">
      <aside className="border-b border-border md:border-b-0 md:border-r">
        <div className="border-b border-border px-4 py-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-semibold">Messages</h2>
              <p className="text-xs text-muted-foreground">
                {conversations.length} most recent conversations
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={syncing}
              onClick={() => void syncInbox()}
            >
              {syncing ? (
                <LoaderCircle className="animate-spin" />
              ) : (
                <RefreshCw />
              )}
              Sync
            </Button>
          </div>
          {syncMessage && (
            <p role="status" className="mt-2 text-xs text-muted-foreground">
              {syncMessage}
            </p>
          )}
        </div>
        <div className="max-h-[720px] overflow-y-auto">
          {conversations.length === 0 ? (
            <div className="p-6 text-center text-sm text-muted-foreground">
              No emails received yet.
            </div>
          ) : (
            conversations.map((conversation) => (
              <button
                type="button"
                key={conversation.id}
                onClick={() => void selectConversation(conversation)}
                className={cn(
                  "block w-full border-b border-border px-4 py-3 text-left transition-colors hover:bg-muted/50",
                  selectedId === conversation.id && "bg-muted",
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="truncate text-sm font-medium">
                    {conversation.senderName || conversation.senderEmail}
                  </span>
                  {!conversation.isRead && (
                    <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-primary" />
                  )}
                </div>
                <p className="truncate text-xs text-muted-foreground">
                  {conversation.subject}
                </p>
                <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                  {conversation.messages.at(-1)?.body ?? ""}
                </p>
                <p className="mt-2 text-[11px] text-muted-foreground">
                  {formatDate(conversation.receivedAt)}
                </p>
              </button>
            ))
          )}
        </div>
      </aside>

      <section className="flex min-h-[520px] min-w-0 flex-col">
        {!selected ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center text-muted-foreground">
            <Mail className="h-8 w-8" />
            <p className="text-sm">Select a message to read it.</p>
          </div>
        ) : (
          <>
            <header className="border-b border-border px-4 py-4 sm:px-6">
              <h2 className="break-words text-lg font-semibold">
                {selected.subject}
              </h2>
              <p className="mt-1 break-all text-sm text-muted-foreground">
                {selected.senderName ? `${selected.senderName} · ` : ""}
                {selected.senderEmail}
              </p>
            </header>
            <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-6">
              {selected.messages.map((message) => {
                const outgoing = message.direction === "OUTBOUND";
                return (
                  <article
                    key={message.id}
                    className={cn(
                      "max-w-3xl rounded-xl border border-border p-4",
                      outgoing ? "ml-auto bg-primary/5" : "bg-muted/40",
                    )}
                  >
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span>
                        {outgoing
                          ? "Support"
                          : message.senderName || message.senderEmail}
                      </span>
                      <time dateTime={message.createdAt}>
                        {formatDate(message.createdAt)}
                      </time>
                    </div>
                    <p className="whitespace-pre-wrap break-words text-sm leading-6">
                      {message.body}
                    </p>
                  </article>
                );
              })}
            </div>
            <form
              onSubmit={submitReply}
              className="border-t border-border p-4 sm:p-6"
            >
              {error && (
                <p role="alert" className="mb-3 text-sm text-destructive">
                  {error}
                </p>
              )}
              <label htmlFor="support-reply" className="sr-only">
                Write a reply
              </label>
              <textarea
                id="support-reply"
                value={reply}
                onChange={(event) => setReply(event.target.value)}
                maxLength={10_000}
                rows={4}
                placeholder="Write your reply..."
                className="w-full resize-y rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
              />
              <div className="mt-3 flex items-center justify-between gap-3">
                <p className="text-xs text-muted-foreground">
                  Replying to {selected.senderEmail}
                </p>
                <Button type="submit" disabled={sending || !reply.trim()}>
                  {sending ? (
                    <LoaderCircle className="animate-spin" />
                  ) : (
                    <Send />
                  )}
                  {sending ? "Sending..." : "Send reply"}
                </Button>
              </div>
            </form>
          </>
        )}
      </section>
    </div>
  );
}
