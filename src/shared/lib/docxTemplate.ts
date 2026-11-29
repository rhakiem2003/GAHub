import Docxtemplater from "docxtemplater";
import PizZip from "pizzip";

const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export interface SuratPengantarInput {
  companyName: string;
  unitName: string;
  signatoryName: string;
  signatoryTitle: string;
  date: string;
  destination: string;
  sikNumber: string;
  ndNumber: string;
  ndDate: string;
  pic?: string;
  items: Array<{ name: string; unit: string; quantity: string | number }>;
}

function xmlText(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function removeParagraphContaining(xml: string, text: string): string {
  const textIndex = xml.indexOf(text);
  if (textIndex < 0) return xml;
  const start = xml.lastIndexOf("<w:p", textIndex);
  const endTag = xml.indexOf("</w:p>", textIndex);
  if (start < 0 || endTag < 0) return xml;
  return xml.slice(0, start) + xml.slice(endTag + "</w:p>".length);
}

function patchTemplateXml(xml: string, input: SuratPengantarInput): string {
  let next = xml;

  next = next.replace("NAMA INSTANSI / PERUSAHAAN", xmlText(input.companyName));
  next = next.replace("NAMA UNIT / DEPARTEMEN", xmlText(input.unitName));
  next = next.replace("Nama dan Jabatan", "{{nama_penanggung_jawab}} - {{jabatan_penanggung_jawab}}");

  // The original letterhead and table styles remain intact. Only the data row receives a repeat loop.
  const itemNameIndex = next.indexOf("{{nama_barang}}");
  const rowStart = itemNameIndex >= 0 ? next.lastIndexOf("<w:tr>", itemNameIndex) : -1;
  const quantityIndex = next.indexOf("{{jumlah}}", itemNameIndex);
  const rowEndTag = quantityIndex >= 0 ? next.indexOf("</w:tr>", quantityIndex) : -1;
  if (rowStart < 0 || itemNameIndex < 0 || quantityIndex < 0 || rowEndTag < 0) {
    throw new Error("Struktur tabel barang pada template SIK tidak dikenali. Gunakan file template sumber yang disediakan.");
  }
  const rowEnd = rowEndTag + "</w:tr>".length;
  let row = next.slice(rowStart, rowEnd);
  const numberCell = row.indexOf("<w:t>1</w:t>");
  if (numberCell < 0) throw new Error("Kolom nomor pada template tidak ditemukan.");
  row = row.replace("<w:t>1</w:t>", "<w:t>{{#items}}{{index}}</w:t>");
  row = row.replace("{{jumlah}}</w:t>", "{{jumlah}}{{/items}}</w:t>");
  next = next.slice(0, rowStart) + row + next.slice(rowEnd);

  if (!input.pic?.trim()) {
    next = removeParagraphContaining(next, "{{nama_pic_opsional}}");
  }
  // The instruction paragraph belongs to the template author, not the issued letter.
  next = removeParagraphContaining(next, "Petunjuk pengisian:");

  return next;
}

export async function buildSuratPengantarDocx(input: SuratPengantarInput, templateBlob: Blob): Promise<Blob> {
  if (!input.items.length || input.items.some((item) => !item.name.trim() || !item.unit.trim() || !String(item.quantity).trim())) {
    throw new Error("Isi minimal satu baris barang dan lengkapi nama, satuan, serta jumlah.");
  }
  if (!templateBlob || templateBlob.size === 0) {
    throw new Error("Upload template Surat Pengantar SIK dari Pengaturan sebelum membuat dokumen.");
  }

  const zip = new PizZip(await templateBlob.arrayBuffer());
  const documentXml = zip.file("word/document.xml");
  if (!documentXml) throw new Error("File template DOCX tidak memiliki dokumen utama yang valid.");
  zip.file("word/document.xml", patchTemplateXml(documentXml.asText(), input));

  const document = new Docxtemplater(zip, {
    delimiters: { start: "{{", end: "}}" },
    paragraphLoop: true,
    linebreaks: true,
    nullGetter: () => "",
  });

  document.render({
    tanggal_surat: input.date,
    tujuan: input.destination,
    nomor_sik: input.sikNumber,
    nomor_nd: input.ndNumber,
    tanggal_nd: input.ndDate,
    nama_pic_opsional: input.pic?.trim() || "",
    nama_penanggung_jawab: input.signatoryName,
    jabatan_penanggung_jawab: input.signatoryTitle,
    items: input.items.map((item, index) => ({
      index: index + 1,
      nama_barang: item.name.trim(),
      satuan: item.unit.trim(),
      jumlah: String(item.quantity).trim(),
    })),
  });

  return document.getZip().generate({
    type: "blob",
    mimeType: DOCX_MIME,
    compression: "DEFLATE",
  });
}

export function downloadDocument(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.rel = "noopener";
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
