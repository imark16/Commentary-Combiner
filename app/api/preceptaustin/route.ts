import { NextRequest } from 'next/server';
import { PRECEPT_BOOKS } from '@/lib/preceptaustin-books';

export interface PreceptItem {
  title: string;
  url: string;
  category: string;
}

export interface PreceptPage {
  title: string;
  url: string;
  text: string;
}

const SITE = 'https://www.preceptaustin.org';
const USER_AGENT = 'CommentaryCombiner/1.0 (personal Bible study tool, non-commercial; +https://github.com/imark16/Commentary-Combiner)';
const FETCH_TIMEOUT_MS = 15000;

const PER_PAGE_CHAR_LIMIT = 20000;
const TOTAL_CHAR_LIMIT = 80000;

const BOOK_INDEX_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours — the by-book link list rarely changes
const PAGE_TEXT_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days — a published commentary page essentially never changes

// Module-level caches — live as long as the dev server runs, and are polite
// to preceptaustin.org by avoiding repeat fetches for the same content.
const bookIndexCache = new Map<number, { items: PreceptItem[]; fetchedAt: number }>();
const pageTextCache = new Map<string, { title: string; text: string; fetchedAt: number }>();

function unescapeHtml(s: string): string {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

function stripHtml(html: string): string {
  return unescapeHtml(
    html
      .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
      .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/\s+/g, ' ')
    .trim();
}

async function fetchHtml(url: string): Promise<string> {
  const res = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  return res.text();
}

// Extracts the site's main content block. Every page template on
// preceptaustin.org wraps the article in <div id="block-newsplus-sub-content">
// followed by a sibling <div id="block-...> for the sidebar/footer blocks —
// verified across the by-book index, chapter-resource, verse commentary, and
// sermon page templates.
function extractMainRegion(html: string): string {
  const markerIdx = html.indexOf('id="block-newsplus-sub-content"');
  if (markerIdx === -1) return '';
  const divStart = html.lastIndexOf('<div', markerIdx);
  const from = divStart === -1 ? markerIdx : divStart;

  const nextBlockIdx = html.indexOf('id="block-', markerIdx + 'id="block-newsplus-sub-content"'.length);
  let to = html.length;
  if (nextBlockIdx !== -1) {
    const nextDivStart = html.lastIndexOf('<div', nextBlockIdx);
    to = nextDivStart === -1 ? nextBlockIdx : nextDivStart;
  }
  return html.slice(from, to);
}

// Parses the "Collections / Devotionals / Resources by Chapter / Verse by
// Verse / Miscellaneous" link list from a /bybook/{id} page.
function parseBookIndex(html: string): PreceptItem[] {
  // The by-book page's content lives inside a <div class="columns2">, with
  // <h4> category headers and <p><a>title</a></p> entries — everything else
  // in the region (e.g. the "Return to book list" <h3>) is naturally
  // excluded since the pattern below only matches those two tag shapes.
  const region = extractMainRegion(html);

  const items: PreceptItem[] = [];
  let category = 'Resources';
  const tagPattern = /<h4>([^<]*)<\/h4>|<p>\s*<a\s+href="([^"]+)"[^>]*>([^<]*)<\/a>\s*<\/p>/gi;
  let m: RegExpExecArray | null;
  while ((m = tagPattern.exec(region)) !== null) {
    if (m[1] !== undefined) {
      category = unescapeHtml(m[1]).trim();
    } else if (m[2] !== undefined) {
      const href = m[2];
      const url = href.startsWith('http') ? href : `${SITE}${href.startsWith('/') ? '' : '/'}${href}`;
      items.push({ title: unescapeHtml(m[3] ?? '').trim(), url, category });
    }
  }
  return items;
}

export async function getBookIndex(bookId: number): Promise<PreceptItem[]> {
  const cached = bookIndexCache.get(bookId);
  if (cached && Date.now() - cached.fetchedAt < BOOK_INDEX_TTL_MS) return cached.items;

  const html = await fetchHtml(`${SITE}/bybook/${bookId}`);
  const items = parseBookIndex(html);
  bookIndexCache.set(bookId, { items, fetchedAt: Date.now() });
  return items;
}

// Loads full text for the selected PreceptAustin pages — used by synthesize.
export async function loadPreceptPages(pages: { url: string; title: string }[]): Promise<PreceptPage[]> {
  const results: PreceptPage[] = [];
  let totalChars = 0;

  for (const { url, title } of pages) {
    if (totalChars >= TOTAL_CHAR_LIMIT) break;
    try {
      const cached = pageTextCache.get(url);
      let text: string;
      if (cached && Date.now() - cached.fetchedAt < PAGE_TEXT_TTL_MS) {
        text = cached.text;
      } else {
        const html = await fetchHtml(url);
        text = stripHtml(extractMainRegion(html)).slice(0, PER_PAGE_CHAR_LIMIT);
        pageTextCache.set(url, { title, text, fetchedAt: Date.now() });
      }
      if (text) {
        const remaining = TOTAL_CHAR_LIMIT - totalChars;
        const trimmed = text.slice(0, remaining);
        results.push({ title, url, text: trimmed });
        totalChars += trimmed.length;
      }
    } catch {
      // skip pages that fail to fetch — one bad page shouldn't sink the synthesis
    }
  }

  return results;
}

export async function GET(request: NextRequest) {
  const bookId = request.nextUrl.searchParams.get('book');
  if (!bookId) {
    return Response.json({ books: PRECEPT_BOOKS });
  }
  const id = Number(bookId);
  const book = PRECEPT_BOOKS.find((b) => b.id === id);
  if (!book) return Response.json({ error: 'Unknown book id.' }, { status: 400 });

  try {
    const items = await getBookIndex(id);
    return Response.json({ book, items });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unknown error.';
    return Response.json({ error: `Could not reach preceptaustin.org: ${msg}` }, { status: 502 });
  }
}
