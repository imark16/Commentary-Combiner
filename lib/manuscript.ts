import fs from 'fs';
import path from 'path';
import { normalizePassage } from './passage';

export interface ManuscriptPart {
  part: number;
  version: number;
  filename: string;
  fullPath: string;
}

function getOneDriveRoot(): string {
  const v = process.env.SUNDAY_SCHOOL_ONEDRIVE_FOLDER;
  if (v) return v.replace(/^~/, process.env.HOME || '');
  return `${process.env.HOME}/Library/CloudStorage/OneDrive-CaricaturesbyMark/02_AREAS OF FOCUS/Sunday School`;
}

// Locates the session's OneDrive folder for a given passage + session number
export function findSessionFolder(passage: string, sessionNumber: string): string {
  const info = normalizePassage(passage);
  const root = getOneDriveRoot();
  return `${root}/Session-${sessionNumber}_${info.passageCode}`;
}

// Lists manuscript parts in the session folder, keeping only the highest version per part
// Matches: {session}._{passageName}_Manuscript_Session_{session}_Part_{n}_v{x}.docx
export function listManuscriptParts(passage: string, sessionNumber: string): ManuscriptPart[] {
  const folder = findSessionFolder(passage, sessionNumber);
  if (!fs.existsSync(folder)) return [];

  const info = normalizePassage(passage);
  const escapedPassageName = info.passageName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(
    `^${sessionNumber}\\._${escapedPassageName}_Manuscript_Session_${sessionNumber}_Part_(\\d+)_v(\\d+)\\.docx$`,
  );

  const byPart = new Map<number, ManuscriptPart>();
  for (const filename of fs.readdirSync(folder)) {
    const m = filename.match(re);
    if (!m) continue;
    const part = parseInt(m[1], 10);
    const version = parseInt(m[2], 10);
    const existing = byPart.get(part);
    if (!existing || version > existing.version) {
      byPart.set(part, { part, version, filename, fullPath: path.join(folder, filename) });
    }
  }

  return Array.from(byPart.values()).sort((a, b) => a.part - b.part);
}
