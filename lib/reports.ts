import { get, put } from '@vercel/blob';

// The latest phone report, kept in a private Vercel Blob store so the Mac can
// open it. Only the hosted copy has REPORTS_PASSCODE and the store configured.
const PATHNAME = 'reports/latest.json';

export type SavedReport = { title: string; report: string; createdAt: string };

export function passcodeOk(passcode: unknown): boolean {
  const expected = process.env.REPORTS_PASSCODE;
  return Boolean(expected) && passcode === expected;
}

export async function saveLatestReport(title: string, report: string) {
  const data: SavedReport = { title, report, createdAt: new Date().toISOString() };
  await put(PATHNAME, JSON.stringify(data), {
    access: 'private',
    allowOverwrite: true,
    contentType: 'application/json',
  });
}

export async function loadLatestReport(): Promise<SavedReport | null> {
  const result = await get(PATHNAME, { access: 'private', useCache: false });
  if (!result || result.statusCode !== 200) return null;
  return new Response(result.stream).json();
}
