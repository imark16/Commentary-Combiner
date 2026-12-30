import Anthropic from '@anthropic-ai/sdk';
import { NextRequest } from 'next/server';
import { mayUseServerKey, passcodeOk, saveLatestReport } from '../../../lib/reports';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

// Claude Sonnet 5 supports up to 128K output tokens on the standard Messages
// API (no beta header needed). 32K is a generous default for a single pass;
// the continuation loop below is what actually guarantees a complete report
// regardless of how long it runs.
const DEFAULT_MAX_TOKENS = 32000;
// Safety cap on how many times we'll ask the model to keep going before we
// give up and tell the caller the report is still incomplete.
const MAX_CONTINUATIONS = 6;

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

// Long reports take minutes; 300s is the Vercel Hobby limit.
export const maxDuration = 300;

export async function POST(request: NextRequest) {
  try {
    const { systemPrompt, userPrompt, maxTokens, apiKey, title, passcode } = await request.json();

    if (!userPrompt?.trim()) {
      return new Response('No prompt provided.', { status: 400, headers: CORS });
    }

    // A caller with their own key pays for it; otherwise require the passcode.
    if (!apiKey && !mayUseServerKey(passcode)) {
      return new Response(JSON.stringify({ error: 'Enter your API key or passcode.' }), {
        status: 401,
        headers: { ...CORS, 'Content-Type': 'application/json' },
      });
    }

    const client = apiKey
      ? new Anthropic({ apiKey })
      : new Anthropic();

    const tokenBudget = maxTokens || DEFAULT_MAX_TOKENS;

    // Anthropic's Messages API caps output at `max_tokens` per call. When a
    // report runs long (this tool's reports routinely do -- dense Greek text
    // and heavy markdown/HTML formatting both burn tokens faster than plain
    // English), the model can hit that cap mid-sentence. The API reports this
    // via `stop_reason: "max_tokens"`. The old version of this route ignored
    // that signal entirely and just shipped back whatever partial text came
    // back, which is how sermon research reports were silently cutting off
    // mid-sentence.
    //
    // Fix: if we see stop_reason === "max_tokens", resend the conversation
    // with the partial output as an assistant turn followed by a user turn
    // asking it to continue where it stopped, and keep
    // doing this until the model finishes on its own or we hit the safety
    // cap below.
    //
    // Also: at this token budget, the Anthropic SDK refuses a plain
    // (non-streaming) request outright -- it estimates the call could run
    // past 10 minutes and throws "Streaming is required for operations that
    // may take longer than 10 minutes" rather than let it hang. Streaming
    // has no such ceiling, and .finalMessage() still waits for and returns
    // the complete assembled response, so nothing else here needs to change
    // for that.
    const messages: Anthropic.MessageParam[] = [{ role: 'user', content: userPrompt }];
    let fullText = '';
    let stopReason: string | null = null;
    let rounds = 0;

    do {
      const stream = client.messages.stream({
        model: 'claude-sonnet-5',
        max_tokens: tokenBudget,
        system: systemPrompt,
        messages,
      });

      const message = await stream.finalMessage();

      const chunk = message.content
        .filter((b) => b.type === 'text')
        .map((b) => (b as { type: 'text'; text: string }).text)
        .join('');

      fullText += chunk;
      stopReason = message.stop_reason;
      rounds += 1;

      if (!chunk.trim()) break;

      if (stopReason === 'max_tokens' && rounds < MAX_CONTINUATIONS) {
        // Newer models reject a request that ends on an assistant turn, so hand
        // back this round's text and ask for the rest in a new user turn.
        messages.push(
          { role: 'assistant', content: chunk },
          { role: 'user', content: 'Your last response was cut off at the length limit. Continue exactly where it stopped, even if that is mid-word or mid-sentence. Do not repeat anything, apologize, or add any preamble.' },
        );
      }
    } while (stopReason === 'max_tokens' && rounds < MAX_CONTINUATIONS);

    // True only if we exhausted every continuation attempt and the model was
    // still mid-sentence -- should be rare (6 rounds * 32K tokens is a lot of
    // headroom), but the tool should say so plainly rather than exporting a
    // report that quietly stops mid-thought.
    const truncated = stopReason === 'max_tokens';

    // Save here, not in the browser, so the report is kept even if the phone
    // locks before the response arrives.
    let saved: boolean | undefined;
    if (passcode) {
      saved = false;
      if (passcodeOk(passcode) && fullText.trim()) {
        try {
          await saveLatestReport(title || 'Sermon Research', fullText);
          saved = true;
        } catch (err) {
          console.error('Save report error:', err);
        }
      }
    }

    return new Response(JSON.stringify({ text: fullText, truncated, saved }), {
      headers: { ...CORS, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unknown error.';
    console.error('Research proxy error:', msg);
    return new Response(JSON.stringify({ error: msg }), {
      status: 500,
      headers: { ...CORS, 'Content-Type': 'application/json' },
    });
  }
}
