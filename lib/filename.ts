// Browser-safe filename helper (no fs). Matches the vault naming convention:
// NN._Book_Chapter_Verses_Type_Session_NN_v1.ext   e.g. 13._1_Peter_2_4-6_Synthesis_Session_13_v1.docx
export function sessionFilename(passage: string, sessionNumber: string, type: string, ext: string): string {
  const m = passage.trim().match(/^(.+?)\s+(\d+):(\d+(?:-\d+)?)$/);
  const passageName = m
    ? `${m[1].replace(/\s+/g, '_')}_${m[2]}_${m[3]}`
    : passage.trim().replace(/[\s:]+/g, '_').replace(/[^a-zA-Z0-9_.-]/g, '');
  return `${sessionNumber}._${passageName}_${type}_Session_${sessionNumber}_v1.${ext}`;
}
