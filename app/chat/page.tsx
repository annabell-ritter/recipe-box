import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Chat } from "@/components/chat";
import { HeadingIcon } from "@/components/heading-icon";
import { AI_MODEL_LABEL, TRANSCRIPTION_LABEL } from "@/lib/ai";
import { MESSAGE_MAX_LENGTH } from "@/lib/chat-limits";
import { getConversation } from "@/lib/chats";
import { NotSignedInError } from "@/lib/recipes";

type ChatPageProps = {
  // ?c=<conversation id> opens that conversation. Without it, the user's
  // most recent conversation opens.
  // ?ask=<text> (the recipe search's "Ask the chat" link) opens a new, empty
  // conversation with the text in the message box. It is never sent
  // automatically: the user presses Send.
  searchParams: Promise<{ c?: string | string[]; ask?: string | string[] }>;
};

async function SavedChat({ searchParams }: ChatPageProps) {
  const { c, ask } = await searchParams;
  const draft = typeof ask === "string" ? ask.trim().slice(0, MESSAGE_MAX_LENGTH) : "";

  let conversation;
  try {
    // A fresh id has no messages yet, so the question starts a new conversation.
    conversation = await getConversation(
      draft ? crypto.randomUUID() : typeof c === "string" ? c : undefined,
    );
  } catch (error) {
    if (error instanceof NotSignedInError) redirect("/auth/signout");
    throw error;
  }

  return (
    <Chat
      // A new key resets the chat state when another conversation loads.
      key={conversation.conversationId}
      initialConversationId={conversation.conversationId}
      initialMessages={conversation.messages}
      initialDraft={draft}
      // Only the display name reaches the browser, never the API key.
      modelLabel={AI_MODEL_LABEL}
      voiceLabel={TRANSCRIPTION_LABEL}
    />
  );
}

export default function ChatPage(props: ChatPageProps) {
  return (
    // The heading lives inside <Chat> (next to "New conversation"), so the
    // loading state shows the same heading while the conversation loads.
    <Suspense
      fallback={
        <div className="flex flex-col gap-4">
          <div className="group flex items-center gap-3">
            <HeadingIcon variant="chat" />
            <div>
              <h1 className="text-2xl leading-tight sm:text-3xl">Chat</h1>
              <p className="mt-1 hidden text-sm text-muted-foreground sm:block">
                Your cooking assistant.
              </p>
            </div>
          </div>
          <p className="text-sm text-muted-foreground">Loading chat…</p>
        </div>
      }
    >
      <SavedChat {...props} />
    </Suspense>
  );
}
