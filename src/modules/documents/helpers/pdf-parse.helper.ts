import { PDFParse } from 'pdf-parse';

export interface NativePdfParseResult {
  text: string;
  numpages: number;
}

/**
 * Extrae la capa de texto nativo y la cantidad de páginas de un buffer PDF
 * utilizando `pdf-parse` v2 (`PDFParse`) y liberando recursos en `finally`.
 */
export async function parsePdfBuffer(
  buffer: Buffer,
): Promise<NativePdfParseResult> {
  const parser = new PDFParse({ data: buffer });
  try {
    const res = await parser.getText();
    const pagesText =
      Array.isArray(res.pages) && res.pages.length > 0
        ? res.pages.map((p) => p.text || '').join('\n')
        : res.text || '';

    return {
      text: pagesText,
      numpages: Math.max(1, Number(res.total || res.pages?.length || 1)),
    };
  } finally {
    await parser.destroy().catch(() => undefined);
  }
}
