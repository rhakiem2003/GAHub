import {
  AlignmentType,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  TextRun,
} from "docx";

interface DocxInput {
  title: string;
  subtitle?: string;
  companyName?: string;
  lines: string[];
}

export async function buildDocx({ title, subtitle, companyName, lines }: DocxInput): Promise<Blob> {
  const children = [
    new Paragraph({
      text: companyName || "Nama Perusahaan",
      alignment: AlignmentType.CENTER,
      spacing: { after: 120 },
    }),
    new Paragraph({
      text: title.toUpperCase(),
      heading: HeadingLevel.HEADING_1,
      alignment: AlignmentType.CENTER,
      spacing: { before: 160, after: 80 },
    }),
    ...(subtitle ? [new Paragraph({ text: subtitle, alignment: AlignmentType.CENTER, spacing: { after: 260 } })] : []),
    ...lines.map((line) => new Paragraph({
      children: [new TextRun({ text: line, size: 22 })],
      spacing: { after: 140, line: 360 },
    })),
  ];

  const document = new Document({
    creator: "GAHub",
    title,
    description: "Dokumen dibuat menggunakan GAHub",
    sections: [{
      properties: {
        page: {
          size: { width: 11906, height: 16838 },
          margin: { top: 1134, right: 1134, bottom: 1134, left: 1417 },
        },
      },
      children,
    }],
  });

  return Packer.toBlob(document);
}

export function safeFileName(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[^\w.-]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 90) || "Dokumen_GAHub";
}

export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}
