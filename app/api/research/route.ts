import Anthropic from '@anthropic-ai/sdk';
import { NextRequest } from 'next/server';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

export async function POST(request: NextRequest) {
  try {
    const { systemPrompt, userPrompt, maxTokens, apiKey } = await request.json();

    if (!userPrompt?.trim()) {
      return new Response('No prompt provided.', { status: 400, headers: CORS });
    }

    const client = apiKey
      ? new Anthropic({ apiKey })
      : new Anthropic();

    const message = await client.messages.create({
      model: 'claude-sonnet-5',
      max_tokens: maxTokens || 16000,
      system: systemPrompt,
      messages: [{ role: 'user', content: userPrompt }],
    });

    const text = message.content
      .filter((b) => b.type === 'text')
      .map((b) => (b as { type: 'text'; text: string }).text)
      .join('');

    return new Response(JSON.stringify({ text }), {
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
