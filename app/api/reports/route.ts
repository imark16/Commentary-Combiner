import { NextRequest } from 'next/server';
import { loadLatestReport, passcodeOk } from '../../../lib/reports';

// The Mac opens the research tool as a file, so this is called cross-origin.
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'x-reports-passcode',
  'Cache-Control': 'no-store',
};

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

export async function GET(request: NextRequest) {
  if (!passcodeOk(request.headers.get('x-reports-passcode'))) {
    return Response.json({ error: 'Wrong passcode, or saving is not set up yet.' }, { status: 401, headers: CORS });
  }
  try {
    const saved = await loadLatestReport();
    if (!saved) return Response.json({ error: 'No saved report yet.' }, { status: 404, headers: CORS });
    return Response.json(saved, { headers: CORS });
  } catch (err) {
    console.error('Load report error:', err);
    return Response.json({ error: 'Could not read the saved report.' }, { status: 500, headers: CORS });
  }
}
