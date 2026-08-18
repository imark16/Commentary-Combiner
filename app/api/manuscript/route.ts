import { NextRequest } from 'next/server';
import mammoth from 'mammoth';
import { listManuscriptParts } from '../../../lib/manuscript';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

// GET ?passage=...&session=... — lists the manuscript parts found for this session,
// highest version only, in Part order.
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const passage = searchParams.get('passage') || '';
  const session = searchParams.get('session') || '';

  if (!passage.trim() || !session.trim()) {
    return Response.json({ error: 'passage and session are required.' }, { status: 400, headers: CORS_HEADERS });
  }

  try {
    const parts = listManuscriptParts(passage, session);
    return Response.json({ parts: parts.map(p => ({ part: p.part, version: p.version, filename: p.filename })) }, { headers: CORS_HEADERS });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 400, headers: CORS_HEADERS });
  }
}

// POST { passage, session, parts: 'all' | number[] } — extracts and combines the text
// of the selected manuscript part(s), each at its highest saved version.
export async function POST(request: NextRequest) {
  const { passage, session, parts: wantedParts } = await request.json();

  if (!passage?.trim() || !session?.trim()) {
    return Response.json({ error: 'passage and session are required.' }, { status: 400, headers: CORS_HEADERS });
  }

  let available;
  try {
    available = listManuscriptParts(passage, session);
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 400, headers: CORS_HEADERS });
  }

  if (available.length === 0) {
    return Response.json({ error: 'No manuscript parts found for that passage and session.' }, { status: 404, headers: CORS_HEADERS });
  }

  const selected = wantedParts === 'all' || !wantedParts
    ? available
    : available.filter(p => (wantedParts as number[]).includes(p.part));

  if (selected.length === 0) {
    return Response.json({ error: 'None of the requested parts were found.' }, { status: 404, headers: CORS_HEADERS });
  }

  const sections: string[] = [];
  for (const p of selected) {
    const { value: text } = await mammoth.extractRawText({ path: p.fullPath });
    const heading = available.length > 1 ? `--- Part ${p.part} ---\n\n` : '';
    sections.push(heading + text.trim());
  }

  return Response.json({
    text: sections.join('\n\n'),
    partsUsed: selected.map(p => p.part),
  }, { headers: CORS_HEADERS });
}
