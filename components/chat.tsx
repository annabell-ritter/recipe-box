"use client";

import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { MessageCircle, Plus, SendHorizontal } from "lucide-react";
import { HeadingIcon } from "@/components/heading-icon";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { VoiceInputButton } from "@/components/voice-input-button";
import { sendChatMessage } from "@/app/chat/actions";
import { HISTORY_LIMIT, MESSAGE_MAX_LENGTH } from "@/lib/chat-limits";
import { linkedRecipeTags, RECIPE_TAG_LINK_PATTERN, recipesHref } from "@/lib/recipe-tags";

type Message = { role: "user" | "assistant"; content: string };

const FAVOURITES_PATH = "/favourites";

// A tag list path, or the plain /favourites path on its own (not as part of
// a longer path or another site's URL, e.g. example.com/favourites).
const CHAT_LINK_PATTERN = new RegExp(
  `${RECIPE_TAG_LINK_PATTERN.source}|(?<![\\w./-])\\/favourites(?![\\w/-])`,
  "g",
);

/**
 * An AI reply as plain text, with two exceptions: the tag-filtered recipe
 * list (/recipes?tag=vegan) and the favourites page (/favourites), see the
 * chat instructions, become links, but only those exact app paths and, for
 * tags, only known tags. The link is rebuilt by the app, so a reply can
 * never link anywhere else.
 */
function withChatLinks(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(CHAT_LINK_PATTERN)) {
    let href: string;
    if (match[0] === FAVOURITES_PATH) {
      href = FAVOURITES_PATH;
    } else {
      const tags = linkedRecipeTags(match[0]);
      if (!tags) continue;
      href = recipesHref({ tags });
    }
    parts.push(text.slice(last, match.index));
    parts.push(
      <Link
        key={match.index}
        href={href}
        className="font-medium underline underline-offset-2 hover:no-underline"
      >
        {match[0]}
      </Link>,
    );
    last = match.index + match[0].length;
  }
  parts.push(text.slice(last));
  return parts;
}

type ChatProps = {
  initialConversationId: string;
  initialMessages: Message[];
  /** Text to put in the message box (from ?ask=). Never sent automatically. */
  initialDraft?: string;
  /** Which AI model answers, shown under the message box for transparency. */
  modelLabel: string;
  /** Who transcribes voice messages, shown under the message box. */
  voiceLabel: string;
};

export function Chat({
  initialConversationId,
  initialMessages,
  initialDraft = "",
  modelLabel,
  voiceLabel,
}: ChatProps) {
  // Each send passes only the new question. The server loads the earlier
  // messages from Supabase itself (so the AI can follow up on them), saves
  // the question and reply, and the page loads them again after a reload.
  const [conversationId, setConversationId] = useState(initialConversationId);
  const [messages, setMessages] = useState<Message[]>(initialMessages);
  const [draft, setDraft] = useState(initialDraft);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const bottomRef = useRef<HTMLDivElement>(null);
  const messageBoxRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!initialDraft) return;
    // Swap ?ask= for the new conversation's id, so a reload shows this
    // conversation instead of filling in the question again.
    window.history.replaceState(null, "", `/chat?c=${initialConversationId}`);
    const box = messageBoxRef.current;
    if (box) {
      box.focus();
      box.setSelectionRange(box.value.length, box.value.length);
    }
  }, [initialDraft, initialConversationId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, isPending]);

  function send() {
    const text = draft.trim();
    if (!text || isPending) return;

    const conversation: Message[] = [...messages, { role: "user", content: text }];
    setMessages(conversation);
    setDraft("");
    setError(null);
    setNotice(null);

    startTransition(async () => {
      const result = await sendChatMessage(conversationId, text);
      if (result.ok) {
        setMessages([...conversation, { role: "assistant", content: result.reply }]);
        if (!result.saved) {
          setNotice(
            "This reply could not be saved. The AI will not remember it in this conversation, and it will be missing after a reload.",
          );
        }
      } else {
        // Undo the unanswered message and give the text back for a retry.
        setMessages(messages);
        setDraft(text);
        setError(result.error);
      }
    });
  }

  /**
   * Puts a voice message's text into the message box, after anything already
   * typed. It is never sent automatically: the user checks it and presses Send.
   */
  function insertTranscript(text: string) {
    setDraft((current) =>
      (current.trim() ? `${current.trimEnd()} ${text}` : text).slice(0, MESSAGE_MAX_LENGTH),
    );
    requestAnimationFrame(() => {
      const box = messageBoxRef.current;
      if (box) {
        box.focus();
        box.setSelectionRange(box.value.length, box.value.length);
      }
    });
  }

  function startNewConversation() {
    if (isPending) return;
    const id = crypto.randomUUID();
    setConversationId(id);
    setMessages([]);
    setDraft("");
    setError(null);
    setNotice(null);
    // Remember the new (still empty) conversation in the URL, so a reload
    // keeps showing it instead of reopening the previous one.
    window.history.replaceState(null, "", `/chat?c=${id}`);
  }

  return (
    <div className="flex h-[calc(100dvh-8rem)] flex-col gap-4 sm:h-[calc(100dvh-9rem)]">
      {/* Phone: the subtitle wraps, so the button sits at the top, level with
          the "Chat" line (mt-1 centres the 36px button on the 44px icon row,
          the same as the recipe list's "Import" button). Wider screens:
          centred on the whole heading block. */}
      <div className="flex items-start justify-between gap-3 sm:items-center sm:gap-4">
        <div className="group flex min-w-0 items-center gap-3">
          <HeadingIcon variant="chat" />
          <div>
            <h1 className="text-2xl leading-tight sm:text-3xl">Chat</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Your AI cooking assistant.
            </p>
          </div>
        </div>
        <Button
          type="button"
          className="mt-1 shrink-0 px-3 sm:mt-0 sm:px-4"
          onClick={startNewConversation}
          disabled={isPending || messages.length === 0}
        >
          <Plus aria-hidden="true" />
          New conversation
        </Button>
      </div>
      <div
        role="log"
        aria-label="Conversation"
        aria-live="polite"
        className="flex-1 overflow-y-auto rounded-xl border bg-card p-4 shadow-sm sm:p-6"
      >
        {messages.length === 0 && !isPending && (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
            <span className="flex size-12 items-center justify-center rounded-full bg-secondary text-secondary-foreground">
              <MessageCircle className="size-6" aria-hidden="true" />
            </span>
            <p className="text-sm text-muted-foreground">
              Ask anything about cooking, recipes or ingredients.
            </p>
          </div>
        )}
        <ul className="flex flex-col gap-3">
          {messages.map((message, index) => (
            <li
              key={index}
              data-role={message.role}
              className={
                message.role === "user"
                  ? "ml-auto max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-primary px-4 py-2.5 text-sm leading-relaxed text-primary-foreground"
                  : "mr-auto max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-bl-md bg-secondary px-4 py-2.5 text-sm leading-relaxed text-secondary-foreground"
              }
            >
              <span className="sr-only">{message.role === "user" ? "You: " : "AI: "}</span>
              {message.role === "assistant" ? withChatLinks(message.content) : message.content}
            </li>
          ))}
          {isPending && (
            <li className="mr-auto flex items-center gap-1 rounded-2xl rounded-bl-md bg-secondary px-4 py-3.5">
              <span className="sr-only">Thinking…</span>
              {[0, 150, 300].map((delay) => (
                <span
                  key={delay}
                  aria-hidden="true"
                  className="size-1.5 animate-bounce rounded-full bg-secondary-foreground/60"
                  style={{ animationDelay: `${delay}ms` }}
                />
              ))}
            </li>
          )}
        </ul>
        <div ref={bottomRef} />
      </div>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="text-sm text-muted-foreground">
          {notice}
        </p>
      )}
      {messages.length > HISTORY_LIMIT && (
        <p className="text-sm text-muted-foreground">
          The AI only remembers the last {HISTORY_LIMIT} messages of a conversation. Start a new
          conversation for a new topic.
        </p>
      )}

      <form
        className="flex items-end gap-2 rounded-2xl border bg-card p-2 shadow-sm transition-colors focus-within:border-ring"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <label htmlFor="chat-message" className="sr-only">
          Message
        </label>
        <Textarea
          id="chat-message"
          ref={messageBoxRef}
          rows={2}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            // Enter sends; Shift+Enter adds a new line.
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send();
            }
          }}
          maxLength={MESSAGE_MAX_LENGTH}
          placeholder="Type a message…"
          aria-describedby="chat-model-info"
          className="min-h-10 flex-1 resize-none border-0 bg-transparent shadow-none focus-visible:border-0 focus-visible:ring-0"
        />
        <VoiceInputButton onTranscript={insertTranscript} onError={setError} />
        <Button
          type="submit"
          size="icon"
          aria-label="Send"
          className="shrink-0 rounded-full"
          disabled={isPending || draft.trim().length === 0}
        >
          <SendHorizontal aria-hidden="true" />
        </Button>
      </form>
      <p id="chat-model-info" className="-mt-2 text-center text-xs text-muted-foreground">
        Answers by {modelLabel} via OpenRouter, using your saved recipes where they fit. AI can
        make mistakes, so check important details. Voice messages are transcribed by {voiceLabel}{" "}
        and never stored.
      </p>
    </div>
  );
}
