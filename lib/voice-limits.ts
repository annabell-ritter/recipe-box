/**
 * Chat voice input limits shared by the chat page (browser) and the server
 * action. Plain constants only, so both sides can import them. The server
 * checks are what count; the browser uses them to guide the user.
 */

/** The browser stops a recording after this long. */
export const VOICE_MAX_SECONDS = 60;

/** Shorter recordings are treated as an accidental click and not sent. */
export const VOICE_MIN_SECONDS = 1;

/**
 * Largest recording the server accepts. The server cannot read a
 * recording's length, so this is the real cap: 60 seconds of Safari's AAC
 * (the largest format browsers record) is about 1 MB, WebM/Ogg (Opus) far
 * less. It stays well under Vercel's 4.5 MB request limit.
 */
export const VOICE_MAX_MB = 3;
export const VOICE_MAX_BYTES = VOICE_MAX_MB * 1024 * 1024;

/** Messages shown both by the browser and the server checks. */
export const VOICE_NOTHING_HEARD_MESSAGE = "Didn't catch that. Please try again.";
export const VOICE_TOO_SHORT_MESSAGE = "That was too short. Hold the recording for at least a second.";
export const VOICE_TOO_LARGE_MESSAGE = "This recording is too long. Please keep voice messages under a minute.";
export const VOICE_UNAVAILABLE_MESSAGE = "Voice input isn't available right now. Please type your message.";
