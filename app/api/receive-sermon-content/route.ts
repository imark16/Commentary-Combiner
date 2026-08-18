import fs from 'fs';
import { NextRequest } from 'next/server';
import { normalizePassage, buildVaultPath } from '../../../lib/passage';

// Holds the most recently received blog/social content so the UI can poll for it
let latest: { passage: string; sessionNumber: string; receivedAt: string } | null = null;

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

function getVaultRoot(): string {
  const v = process.env.OBSIDIAN_VAULT;
  if (!v) return '';
  return v.replace(/^~/, process.env.HOME || '');
}

// Preflight request handler
export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

// GET — UI polls this to auto-populate passage/session fields
export async function GET() {
  return Response.json(latest ?? { passage: '', sessionNumber: '', receivedAt: '' }, { headers: CORS_HEADERS });
}

// POST { passage, sessionNumber, blog?, social? } — called by the Sermon Content Writer
export async function POST(request: NextRequest) {
  const { passage, sessionNumber, blog, social } = await request.json();

  if (!passage?.trim() || !sessionNumber?.trim() || (!blog?.trim() && !social?.trim())) {
    return Response.json(
      { error: 'passage, sessionNumber, and at least one of blog or social are required.' },
      { status: 400, headers: CORS_HEADERS },
    );
  }

  const vaultRoot = getVaultRoot();
  if (!vaultRoot || !fs.existsSync(vaultRoot)) {
    return Response.json({ error: 'Obsidian vault not configured or not found.' }, { status: 500, headers: CORS_HEADERS });
  }

  let info;
  try {
    info = normalizePassage(passage);
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 400, headers: CORS_HEADERS });
  }

  const savedPaths: string[] = [];

  if (blog?.trim()) {
    const { folder, fullPath } = buildVaultPath(
      vaultRoot, info.bookName, sessionNumber, info.passageCode, info.passageName, 'Blog_Post',
    );
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(fullPath, blog, 'utf-8');
    savedPaths.push(fullPath);
  }

  if (social?.trim()) {
    const { folder, fullPath } = buildVaultPath(
      vaultRoot, info.bookName, sessionNumber, info.passageCode, info.passageName, 'Social_Posts',
    );
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(fullPath, social, 'utf-8');
    savedPaths.push(fullPath);
  }

  latest = { passage, sessionNumber, receivedAt: new Date().toISOString() };

  return Response.json({ success: true, savedPaths }, { headers: CORS_HEADERS });
}
