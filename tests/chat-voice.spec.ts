import { test, expect, type Page } from '@playwright/test';
import { hasTestUser, logIn, missingTestUserMessage } from './helpers';
import { newTestConversationId, useFixedAiReplies } from './chat-helpers';

// Voice input never calls OpenRouter in tests: the server returns a fixed
// transcript (see lib/ai-test-substitute.ts). Chromium's fake microphone
// plays a beep, which is loud enough to count as speech for the browser's
// silence check. Nothing is sent to the chat, so there are no messages to
// clean up.

/** Must match TEST_TRANSCRIPT in lib/ai-test-substitute.ts. */
const TEST_TRANSCRIPT = 'Test transcript: Wie lange backe ich das Banana Bread?';
/** Must match TEST_VOICE_UNAVAILABLE_COOKIE in lib/ai-test-substitute.ts. */
const VOICE_UNAVAILABLE_COOKIE = 'e2e-voice-unavailable';

test.use({
  launchOptions: {
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  },
  permissions: ['microphone'],
});

function voice(page: Page) {
  const log = page.getByRole('log', { name: 'Conversation' });
  return {
    box: page.getByLabel('Message'),
    record: page.getByRole('button', { name: 'Start voice input' }),
    stop: page.getByRole('button', { name: 'Stop recording' }),
    retry: page.getByRole('button', { name: 'Retry voice input' }),
    messages: log.locator('li[data-role]'),
  };
}

/** Records about two seconds from the fake microphone. */
async function recordVoiceMessage(page: Page) {
  const { record, stop } = voice(page);
  await record.click();
  await expect(stop).toBeVisible();
  await page.waitForTimeout(2_000);
  await stop.click();
}

test.describe('chat voice input with a fixed test transcript', () => {
  test.beforeEach(async ({ page, context }) => {
    test.skip(!hasTestUser, missingTestUserMessage);
    await useFixedAiReplies(context);
    await logIn(page);
    await page.goto(`/chat?c=${newTestConversationId()}`);
  });

  test('a voice message fills the message box but is not sent', async ({ page }) => {
    const { box, record, messages } = voice(page);
    await expect(box).toHaveAccessibleDescription(/Voice messages are transcribed by .+ and never stored\./);

    // Text typed before recording is kept; the transcript is added after it.
    await box.fill('Frage:');
    await recordVoiceMessage(page);

    await expect(box).toHaveValue(`Frage: ${TEST_TRANSCRIPT}`);
    await expect(box).toBeFocused();
    await expect(record).toBeEnabled();
    // Nothing was sent: the user reviews the text and presses Send.
    await expect(messages).toHaveCount(0);
  });

  test('when transcription is unavailable, the user sees why and can retry', async ({ page, context }) => {
    const { box, retry, messages } = voice(page);
    await context.addCookies([
      { name: VOICE_UNAVAILABLE_COOKIE, value: '1', url: 'http://localhost:3000' },
    ]);

    await recordVoiceMessage(page);

    const unavailable = page
      .getByRole('alert')
      .filter({ hasText: "Voice input isn't available right now. Please type your message." });
    await expect(unavailable).toBeVisible();
    await expect(box).toHaveValue('');
    await expect(box).toBeEditable();

    // Once the provider is back, the same recording is sent again.
    await context.clearCookies({ name: VOICE_UNAVAILABLE_COOKIE });
    await retry.click();
    await expect(box).toHaveValue(TEST_TRANSCRIPT);
    await expect(unavailable).toHaveCount(0);
    await expect(retry).toHaveCount(0);
    await expect(messages).toHaveCount(0);
  });
});
