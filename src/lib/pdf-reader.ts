import { GlobalWorkerOptions, getDocument } from 'pdfjs-dist';
import type { PdfCell } from './pdf-timetable';

type Segment = PdfCell & { y: number; width: number };

function groupPage(segments: Segment[]) {
  const rows: { y: number; segments: Segment[] }[] = [];
  for (const segment of segments.sort((a, b) => b.y - a.y || a.x - b.x)) {
    const row = rows.at(-1);
    if (row && Math.abs(row.y - segment.y) <= 3) row.segments.push(segment);
    else rows.push({ y: segment.y, segments: [segment] });
  }

  return rows.map(({ segments: line }) => {
    const cells: PdfCell[] = [];
    let right = 0;
    for (const segment of line.sort((a, b) => a.x - b.x)) {
      const current = cells.at(-1);
      if (current && segment.x - right < 12) current.text += ' ' + segment.text;
      else cells.push({ x: segment.x, text: segment.text });
      right = Math.max(segment.x + segment.width, right);
    }
    return cells;
  });
}

export async function readPdfTimetable(file: File): Promise<PdfCell[][]> {
  if (!file.size || file.size > 15 * 1024 * 1024) throw new Error('Choose a PDF file up to 15 MB.');
  GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();
  const task = getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false, useWasm: false });
  try {
    const pdf = await task.promise;
    if (pdf.numPages > 50) throw new Error('Import up to 50 pages at a time.');
    const lines: PdfCell[][] = [];
    for (let index = 1; index <= pdf.numPages; index++) {
      const page = await pdf.getPage(index);
      const content = await page.getTextContent();
      lines.push(...groupPage(content.items.flatMap((item) =>
        'str' in item && item.str.trim() ? [{
          text: item.str.trim(), x: item.transform[4], y: item.transform[5], width: item.width,
        }] : [],
      )));
      page.cleanup();
    }
    return lines;
  } finally {
    await task.destroy();
  }
}
