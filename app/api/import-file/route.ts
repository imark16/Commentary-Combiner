import { NextRequest } from 'next/server';
import mammoth from 'mammoth';

// Shared by all three tools (Commentary Combiner, Sermon Research Tool, Sermon
// Content Writer) to import a .md/.txt/.docx file from disk into a text field.
// CORS-enabled since the two static-HTML tools call this cross-origin.

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

const MAX_FILE_BYTES = 25 * 1024 * 1024; // 25MB — generous for a manuscript, guards against accidents

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function POST(request: NextRequest) {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return Response.json({ error: 'Expected multipart/form-data with a "file" field.' }, { status: 400, headers: CORS_HEADERS });
  }

  const file = form.get('file');
  if (!(file instanceof File)) {
    return Response.json({ error: 'No file provided.' }, { status: 400, headers: CORS_HEADERS });
  }

  if (file.size > MAX_FILE_BYTES) {
    return Response.json({ error: `File is too large (${(file.size / 1024 / 1024).toFixed(1)}MB). Limit is 25MB.` }, { status: 413, headers: CORS_HEADERS });
  }

  const name = file.name || 'import';
  const isDocx = /\.docx$/i.test(name);
  const isText = /\.(md|markdown|txt)$/i.test(name);

  if (!isDocx && !isText) {
    return Response.json({ error: `Unsupported file type: "${name}". Only .md, .txt, and .docx are supported.` }, { status: 400, headers: CORS_HEADERS });
  }

  try {
    if (isDocx) {
      const buffer = Buffer.from(await file.arrayBuffer());
      const { value: text } = await mammoth.extractRawText({ buffer });
      return Response.json({ text, filename: name }, { headers: CORS_HEADERS });
    } else {
      const text = await file.text();
      return Response.json({ text, filename: name }, { headers: CORS_HEADERS });
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unknown error.';
    return Response.json({ error: `Could not read "${name}": ${msg}` }, { status: 500, headers: CORS_HEADERS });
  }
}
