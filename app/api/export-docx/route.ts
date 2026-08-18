import { NextRequest } from 'next/server';
import {
  Document, Packer, Paragraph, TextRun, HeadingLevel,
  Footer, AlignmentType, PageNumber,
} from 'docx';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

function parseInline(text: string): TextRun[] {
  const runs: TextRun[] = [];
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/);
  for (const part of parts) {
    if (!part) continue;
    if (part.startsWith('**') && part.endsWith('**')) {
      runs.push(new TextRun({ text: part.slice(2, -2), bold: true }));
    } else if (part.startsWith('*') && part.endsWith('*')) {
      runs.push(new TextRun({ text: part.slice(1, -1), italics: true }));
    } else {
      runs.push(new TextRun({ text: part }));
    }
  }
  return runs.length ? runs : [new TextRun({ text: '' })];
}

function markdownToParagraphs(markdown: string): Paragraph[] {
  const lines = markdown.split('\n');
  const children: Paragraph[] = [];
  for (const line of lines) {
    if (line.startsWith('#### ')) {
      children.push(new Paragraph({ text: line.slice(5).trim(), heading: HeadingLevel.HEADING_4 }));
    } else if (line.startsWith('### ')) {
      children.push(new Paragraph({ text: line.slice(4).trim(), heading: HeadingLevel.HEADING_3 }));
    } else if (line.startsWith('## ')) {
      children.push(new Paragraph({ text: line.slice(3).trim(), heading: HeadingLevel.HEADING_2 }));
    } else if (line.startsWith('# ')) {
      children.push(new Paragraph({ text: line.slice(2).trim(), heading: HeadingLevel.HEADING_1 }));
    } else if (line.startsWith('> ')) {
      children.push(new Paragraph({ children: parseInline(line.slice(2).trim()), indent: { left: 720 }, italics: true } as never));
    } else if (/^[-*] /.test(line)) {
      children.push(new Paragraph({ children: parseInline(line.slice(2).trim()), bullet: { level: 0 } }));
    } else if (/^\d+\. /.test(line)) {
      children.push(new Paragraph({ children: parseInline(line.replace(/^\d+\.\s/, '')), numbering: { reference: 'ordered-list', level: 0 } }));
    } else if (line.trim()) {
      children.push(new Paragraph({ children: parseInline(line.trim()) }));
    } else {
      children.push(new Paragraph({ text: '' }));
    }
  }
  return children;
}

// POST { title, markdown, filename } — builds a .docx with a centered footer
// (filename + "Page X of Y") and returns it as a binary attachment.
export async function POST(request: NextRequest) {
  const { title, markdown, filename } = await request.json();

  if (!markdown?.trim()) {
    return Response.json({ error: 'No content to export.' }, { status: 400, headers: CORS_HEADERS });
  }

  const docFilename = (filename || 'document').replace(/\.docx$/i, '') + '.docx';

  const footer = new Footer({
    children: [
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [
          new TextRun({ text: docFilename + '   ' }),
          new TextRun({ text: 'Page ' }),
          new TextRun({ children: [PageNumber.CURRENT] }),
          new TextRun({ text: ' of ' }),
          new TextRun({ children: [PageNumber.TOTAL_PAGES] }),
        ],
      }),
    ],
  });

  const children = markdownToParagraphs(markdown);

  const doc = new Document({
    title: title || undefined,
    creator: 'Sermon Content Writer',
    sections: [{
      properties: {},
      footers: { default: footer },
      children,
    }],
    numbering: {
      config: [{
        reference: 'ordered-list',
        levels: [{ level: 0, format: 'decimal', text: '%1.', alignment: AlignmentType.START }],
      }],
    },
  });

  const buf = await Packer.toBuffer(doc);

  return new Response(new Uint8Array(buf), {
    status: 200,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'Content-Disposition': `attachment; filename="${docFilename}"`,
    },
  });
}
