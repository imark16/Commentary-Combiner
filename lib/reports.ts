import { get, put } from '@vercel/blob';

// The latest phone report, kept in a private Vercel Blob store so the Mac can
// open it. Only the hosted copy has REPORTS_PASSCODE and the store configured.
const PATHNAME = 'reports/latest.json';

export type SavedReport = { title: string; report: string; createdAt: string };

export function passcodeOk(passcode: unknown): boolean {
  const expected = process.env.REPORTS_PASSCODE;
  return Boolean(expected) && passcode === expected;
}

// Guards routes that spend the server's API key. The Mac has no passcode set,
// so it stays open there; the hosted copy requires it.
export function mayUseServerKey(passcode: unknown): boolean {
  return !process.env.REPORTS_PASSCODE || passcodeOk(passcode);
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
