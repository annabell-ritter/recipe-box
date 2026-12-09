import { randomUUID } from 'node:crypto';
import type { BrowserContext } from '@playwright/test';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { testEmail, testPassword } from './helpers';

/** Must match TEST_SUBSTITUTE_COOKIE in lib/ai-test-substitute.ts. */
const TEST_SUBSTITUTE_COOKIE = 'e2e-fake-ai';

/**
 * Turns on the server's fixed test replies for this browser, so no live
 * OpenRouter call is made. (The server honours it only on `npm run dev`.)
 */
export async function useFixedAiReplies(context: BrowserContext) {
  await context.addCookies([
    { name: TEST_SUBSTITUTE_COOKIE, value: '1', url: 'http://localhost:3000' },
  ]);
}

/** A conversation id no real chat uses; open it with /chat?c=<id>. */
export function newTestConversationId() {
  return randomUUID();
}

// Chat messages can only be deleted once they are older than 24 hours (RLS
// policy, so the chat's sending limits cannot be reset). The cleanup uses a
// one-hour margin on top, so clock differences never make it try to delete
// a message the policy still protects.
const CLEANUP_AGE_MS = 25 * 60 * 60 * 1000;

/**
 * Runs `work` with a Supabase client signed in as the test user. RLS applies
 * to everything it does. The sign-out is local: it ends only this client's
 * session, not the browser session a test may still be using.
 */
async function asTestUser<T>(work: (supabase: SupabaseClient) => Promise<T>): Promise<T> {
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );

  const { error: signInError } = await supabase.auth.signInWithPassword({
    email: testEmail!,
    password: testPassword!,
  });
  if (signInError) throw new Error(`Cleanup sign-in failed: ${signInError.message}`);

  try {
    return await work(supabase);
  } finally {
    await supabase.auth.signOut({ scope: 'local' });
  }
}

/**
 * Deletes the test user's chat messages that are older than a day (earlier
 * test runs; the test user holds only test data), then confirms none of them
 * are left. Messages from the last day stay until a later run removes them.
 * Returns how many messages were removed.
 */
export async function deleteExpiredTestMessages(): Promise<number> {
  const cutoff = new Date(Date.now() - CLEANUP_AGE_MS).toISOString();

  return asTestUser(async (supabase) => {
    const { data, error } = await supabase
      .from('chat_messages')
      .delete()
      .lt('created_at', cutoff)
      .select('id');
    if (error) throw new Error(`Cleanup delete failed: ${error.message}`);

    const { count, error: countError } = await supabase
      .from('chat_messages')
      .select('id', { count: 'exact', head: true })
      .lt('created_at', cutoff);
    if (countError) throw new Error(`Cleanup check failed: ${countError.message}`);
    if (count !== 0) throw new Error(`Cleanup left ${count} old test messages behind`);

    return data.length;
  });
}

/**
 * Tries to delete these test conversations right away, as a user calling the
 * API directly could. Returns how many messages were deleted and how many
 * are still there. The 24-hour rule should make the first 0.
 */
export async function tryDeletingRecentConversations(
  conversationIds: string[],
): Promise<{ deleted: number; remaining: number }> {
  return asTestUser(async (supabase) => {
    const { data, error } = await supabase
      .from('chat_messages')
      .delete()
      .in('conversation_id', conversationIds)
      .select('id');
    if (error) throw new Error(`Delete attempt failed: ${error.message}`);

    const { count, error: countError } = await supabase
      .from('chat_messages')
      .select('id', { count: 'exact', head: true })
      .in('conversation_id', conversationIds);
    if (countError) throw new Error(`Delete check failed: ${countError.message}`);

    return { deleted: data.length, remaining: count ?? 0 };
  });
}
