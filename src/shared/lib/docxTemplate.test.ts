import { describe, expect, it } from "vitest";
import PizZip from "pizzip";
import { buildSuratPengantarDocx } from "./docxTemplate";

const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

function makeTemplateFixture(): Blob {
  const zip = new PizZip();
  zip.file("[Content_Types].xml", [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">',
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
    '<Default Extension="xml" ContentType="application/xml"/>',
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>',
    '</Types>',
  ].join(""));
  zip.file("_rels/.rels", [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">',
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>',
    '</Relationships>',
  ].join(""));
  zip.file("word/document.xml", [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">',
    '<w:body>',
    '<w:p><w:r><w:t>NAMA INSTANSI / PERUSAHAAN</w:t></w:r></w:p>',
    '<w:p><w:r><w:t>NAMA UNIT / DEPARTEMEN</w:t></w:r></w:p>',
    '<w:p><w:r><w:t>{{tanggal_surat}}</w:t></w:r></w:p>',
    '<w:p><w:r><w:t>{{tujuan}}</w:t></w:r></w:p>',
    '<w:p><w:r><w:t>{{nomor_sik}}</w:t></w:r></w:p>',
    '<w:p><w:r><w:t>{{nomor_nd}} {{tanggal_nd}}</w:t></w:r></w:p>',
    '<w:tbl>',
    '<w:tr><w:tc><w:p><w:r><w:t>No</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Nama barang</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Satuan</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Jumlah</w:t></w:r></w:p></w:tc></w:tr>',
    '<w:tr><w:tc><w:p><w:r><w:t>1</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>{{nama_barang}}</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>{{satuan}}</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>{{jumlah}}</w:t></w:r></w:p></w:tc></w:tr>',
    '</w:tbl>',
    '<w:p><w:r><w:t>{{nama_pic_opsional}}</w:t></w:r></w:p>',
    '<w:p><w:r><w:t>Nama dan Jabatan</w:t></w:r></w:p>',
    '<w:p><w:r><w:t>Petunjuk pengisian:</w:t></w:r></w:p>',
    '<w:sectPr/>',
    '</w:body></w:document>',
  ].join(""));
  return zip.generate({ type: "blob", mimeType: DOCX_MIME });
}

const input = {
  companyName: "PT Contoh Perusahaan",
  unitName: "GENERAL AFFAIR",
  signatoryName: "Nama Penanggung Jawab",
  signatoryTitle: "GA Manager",
  date: "27 Nov 2026",
  destination: "Kepala Cabang",
  sikNumber: "SIK-001/GA/XI/2026",
  ndNumber: "ND-008/OPS/XI/2026",
  ndDate: "26 Nov 2026",
  pic: "",
  items: [
    { name: "Kertas A4", unit: "Rim", quantity: "10" },
    { name: "Tinta Printer", unit: "Botol", quantity: "4" },
  ],
};

describe("Surat Pengantar SIK DOCX template", () => {
  it("keeps the Word structure and repeats the goods table rows", async () => {
    const blob = await buildSuratPengantarDocx(input, makeTemplateFixture());
    expect(blob.type).toContain("wordprocessingml.document");
    const zip = new PizZip(await blob.arrayBuffer());
    const xml = zip.file("word/document.xml")?.asText() || "";
    expect(xml).toContain("PT Contoh Perusahaan");
    expect(xml).toContain("SIK-001/GA/XI/2026");
    expect(xml).toContain("ND-008/OPS/XI/2026");
    expect(xml).toContain("Kertas A4");
    expect(xml).toContain("Tinta Printer");
    expect(xml).toContain("Nama Penanggung Jawab");
    expect(xml).toContain("GA Manager");
    expect(xml).not.toContain("nama_pic_opsional");
    expect(xml).not.toContain("Petunjuk pengisian:");
    expect(xml).not.toContain("{{");
    expect((xml.match(/<w:tr>/g) || []).length).toBe(3);
  });

  it("requires completed goods rows", async () => {
    await expect(buildSuratPengantarDocx({
      ...input,
      items: [{ name: "", unit: "Unit", quantity: "1" }],
    }, makeTemplateFixture())).rejects.toThrow("Isi minimal satu baris barang");
  });
});
