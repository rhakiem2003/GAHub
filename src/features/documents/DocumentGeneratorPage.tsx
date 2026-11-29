import { useEffect, useMemo, useRef, useState } from "react";
import { renderAsync } from "docx-preview";
import {
  Download, FilePlus2, FileText, Plus, Printer, RefreshCw, Trash2, WandSparkles,
} from "lucide-react";
import { useWorkspace } from "../../app/useWorkspace";
import { formatDate, formatDateTime, todayJakartaISO } from "../../domain/dates";
import { buildSuratPengantarDocx, downloadDocument } from "../../shared/lib/docxTemplate";
import { DOCX_PREVIEW_OPTIONS, hardenDocxPreview } from "../../shared/lib/docxPreview";
import { safeFileName } from "../../shared/lib/fileName";
import { EmptyState } from "../../shared/components/EmptyState";

interface SuratItem {
  name: string;
  unit: string;
  quantity: string;
}

const initialItems: SuratItem[] = [{ name: "", unit: "Unit", quantity: "1" }];

function defaultFileName(date: string, number: string): string {
  const compactDate = (date || todayJakartaISO()).replaceAll("-", "");
  return safeFileName(compactDate + "_" + (number || "DRAFT") + "_SuratPengantar") + ".docx";
}

export function DocumentGeneratorPage({ onToast, onNavigate, searchQuery = "", focusDocumentId, focusRequestId }: { onToast: (message: string) => void; onNavigate: (page: string) => void; searchQuery?: string; focusDocumentId?: string; focusRequestId?: number }) {
  const { data, isLoading, error, createGeneratedDocument, getGeneratedDocumentUrl, getTemplateFile } = useWorkspace();
  const [date, setDate] = useState(todayJakartaISO());
  const [destination, setDestination] = useState("");
  const [sikNumber, setSikNumber] = useState("");
  const [ndNumber, setNdNumber] = useState("");
  const [ndDate, setNdDate] = useState("");
  const [pic, setPic] = useState("");
  const [items, setItems] = useState<SuratItem[]>(initialItems);
  const [fileName, setFileName] = useState("");
  const [templateBlob, setTemplateBlob] = useState<Blob | null>(null);
  const [templateLoading, setTemplateLoading] = useState(true);
  const [templateError, setTemplateError] = useState("");
  const [previewBlob, setPreviewBlob] = useState<Blob | null>(null);
  const [previewSnapshot, setPreviewSnapshot] = useState("");
  const [previewError, setPreviewError] = useState("");
  const [generating, setGenerating] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [downloadingHistoryId, setDownloadingHistoryId] = useState("");
  const [historyExpanded, setHistoryExpanded] = useState(true);
  const focusRequestKey = focusDocumentId ? focusDocumentId + ":" + (focusRequestId ?? "") : "";
  const [appliedFocusRequestKey, setAppliedFocusRequestKey] = useState(focusRequestKey);
  if (focusRequestKey && focusRequestKey !== appliedFocusRequestKey) {
    setAppliedFocusRequestKey(focusRequestKey);
    setHistoryExpanded(true);
  }
  const previewRef = useRef<HTMLDivElement>(null);
  const styleRef = useRef<HTMLDivElement>(null);
  const historyRowRef = useRef<HTMLTableRowElement | null>(null);

  const historyQuery = searchQuery.trim().toLocaleLowerCase("id-ID");
  const matchingHistory = useMemo(() => {
    const documents = data?.generatedDocuments ?? [];
    if (!historyQuery) return documents;
    return documents.filter((item) => [item.templateName, item.fileName]
      .join(" ").toLocaleLowerCase("id-ID").includes(historyQuery));
  }, [data?.generatedDocuments, historyQuery]);
  const visibleHistory = matchingHistory.slice(0, 20);
  const focusedHistoryDocument = focusDocumentId
    ? matchingHistory.find((item) => item.id === focusDocumentId)
    : undefined;
  if (focusedHistoryDocument && !visibleHistory.some((item) => item.id === focusedHistoryDocument.id)) {
    visibleHistory.push(focusedHistoryDocument);
  }

  const computedFileName = fileName.trim() || defaultFileName(date, sikNumber);
  const inputSnapshot = useMemo(() => ({
    tanggal_surat: date,
    tujuan: destination.trim(),
    nomor_sik: sikNumber.trim(),
    nomor_nd: ndNumber.trim(),
    tanggal_nd: ndDate,
    nama_pic_opsional: pic.trim(),
    perusahaan: data?.settings.name || "",
    unit: data?.settings.unitName || "",
    penandatangan: data?.settings.ownerName || "",
    jabatan_penandatangan: data?.settings.signatoryTitle || "",
    template_id: data?.template?.id || "",
    template_version: data?.template?.version || 0,
    items: items.map((item) => ({ ...item })),
  }), [
    date, destination, sikNumber, ndNumber, ndDate, pic,
    data?.settings.name, data?.settings.unitName, data?.settings.ownerName, data?.settings.signatoryTitle,
    data?.template?.id, data?.template?.version, items,
  ]);
  const previewIsCurrent = Boolean(previewBlob && previewSnapshot === JSON.stringify(inputSnapshot));
  const hasMinimumFields = Boolean(destination.trim() && sikNumber.trim() && date && items.length > 0
    && items.every((item) => item.name.trim() && item.unit.trim() && item.quantity.trim()));

  useEffect(() => {
    let active = true;
    void getTemplateFile().then((result) => {
      if (!active) return;
      setTemplateBlob(result?.blob ?? null);
      setTemplateError("");
    }).catch((cause: unknown) => {
      if (!active) return;
      setTemplateBlob(null);
      setTemplateError(cause instanceof Error ? cause.message : "Template privat tidak dapat dimuat.");
    }).finally(() => {
      if (active) setTemplateLoading(false);
    });
    return () => { active = false; };
  }, [getTemplateFile]);

  useEffect(() => {
    if (!previewBlob || !previewRef.current || !styleRef.current) return;
    let active = true;
    previewRef.current.replaceChildren();
    styleRef.current.replaceChildren();
    setPreviewError("");
    void renderAsync(
      previewBlob,
      previewRef.current,
      styleRef.current,
      DOCX_PREVIEW_OPTIONS,
    ).then(() => {
      if (!active || !previewRef.current) return;
      hardenDocxPreview(previewRef.current);
    }).catch((cause: unknown) => {
      if (active) setPreviewError(cause instanceof Error ? cause.message : "Preview DOCX tidak dapat ditampilkan.");
    });
    return () => { active = false; };
  }, [previewBlob]);

  useEffect(() => {
    if (!focusDocumentId || !historyExpanded) return;
    historyRowRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [focusDocumentId, focusRequestId, historyExpanded, matchingHistory]);

  if (isLoading) return <div className="panel"><p>Memuat riwayat dokumen...</p></div>;
  if (!data) return <div className="panel"><div className="inline-error">{error || "Workspace belum tersedia."}</div></div>;

  const updateItem = (index: number, patch: Partial<SuratItem>) => {
    setItems((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, ...patch } : item));
  };

  const preparePreview = async () => {
    if (!templateBlob) {
      onToast(templateLoading ? "Memuat template privat..." : "Upload template DOCX di Pengaturan terlebih dahulu.");
      return;
    }
    if (!hasMinimumFields) {
      onToast("Lengkapi tanggal, tujuan, nomor SIK, dan seluruh baris barang terlebih dahulu.");
      return;
    }
    setGenerating(true);
    try {
      const blob = await buildSuratPengantarDocx({
        companyName: data.settings.name,
        unitName: data.settings.unitName,
        signatoryName: data.settings.ownerName || "Nama penanggung jawab",
        signatoryTitle: data.settings.signatoryTitle,
        date: formatDate(date),
        destination: destination.trim(),
        sikNumber: sikNumber.trim(),
        ndNumber: ndNumber.trim(),
        ndDate: ndDate ? formatDate(ndDate) : "",
        pic: pic.trim(),
        items: items.map((item) => ({ name: item.name, unit: item.unit, quantity: item.quantity })),
      }, templateBlob);
      setFileName((current) => current.trim() || defaultFileName(date, sikNumber));
      setPreviewSnapshot(JSON.stringify(inputSnapshot));
      setPreviewBlob(blob);
      setPreviewError("");
    } catch (cause) {
      onToast(cause instanceof Error ? cause.message : "Dokumen gagal diproses.");
    } finally {
      setGenerating(false);
    }
  };

  const downloadDocx = async () => {
    if (!previewBlob || !previewIsCurrent) {
      onToast("Data berubah. Perbarui pratinjau sebelum mengunduh.");
      return;
    }
    setDownloading(true);
    try {
      const finalName = computedFileName.toLowerCase().endsWith(".docx") ? computedFileName : computedFileName + ".docx";
      await createGeneratedDocument({
        templateId: data.template?.id || "",
        templateName: data.template?.name || "Surat Pengantar SIK",
        templateVersion: data.template?.version || 1,
        inputSnapshot,
        fileName: finalName,
        outputStoragePath: null,
      }, previewBlob);
      downloadDocument(previewBlob, finalName);
      onToast("DOCX berhasil disimpan privat dan diunduh.");
    } catch (cause) {
      onToast(cause instanceof Error ? cause.message : "Riwayat dokumen gagal disimpan.");
    } finally {
      setDownloading(false);
    }
  };

  const downloadHistoryFile = async (documentId: string) => {
    const downloadWindow = window.open("about:blank", "_blank");
    setDownloadingHistoryId(documentId);
    try {
      const url = await getGeneratedDocumentUrl(documentId);
      if (downloadWindow) {
        downloadWindow.opener = null;
        downloadWindow.location.replace(url);
      } else {
        onToast("Browser memblokir tab unduhan. Izinkan pop-up lalu coba lagi.");
      }
    } catch (cause) {
      downloadWindow?.close();
      onToast(cause instanceof Error ? cause.message : "File riwayat tidak dapat diunduh.");
    } finally {
      setDownloadingHistoryId("");
    }
  };

  const printPdf = () => {
    if (!previewBlob || !previewIsCurrent) {
      onToast("Data berubah. Perbarui pratinjau sebelum mencetak.");
      return;
    }
    window.print();
  };

  const resetForm = () => {
    setDate(todayJakartaISO());
    setDestination("");
    setSikNumber("");
    setNdNumber("");
    setNdDate("");
    setPic("");
    setItems([{ name: "", unit: "Unit", quantity: "1" }]);
    setFileName("");
    setPreviewSnapshot("");
    setPreviewBlob(null);
  };

  return (
    <div className="page-stack document-generator-page">
      <div className="page-header">
        <div><span className="eyebrow">DOKUMEN & GENERATOR</span><h1>Surat Pengantar SIK</h1><p>Gunakan template Word yang sudah dipakai di kantor. Struktur tabel, kop, margin, dan blok tanda tangan berasal dari file DOCX sumber.</p></div>
        <span className="local-pill"><WandSparkles size={14} /> {data?.template ? "Template privat v" + data.template.version : "Template belum diunggah"}</span>
      </div>

      <div className="generator-layout">
        <section className="panel generator-form">
          <div className="panel-heading"><div><span className="eyebrow">DATA SURAT</span><h2>Informasi pengantar</h2></div><span className="step-count">01 / 02</span></div>
          {templateLoading && <div className="notice"><FileText size={16} /><span>Memuat template dari bucket privat workspace...</span></div>}
          {!templateLoading && !templateBlob && <div className="notice notice-warning"><FileText size={16} /><span>{templateError || "Belum ada template Word aktif. Unggah template DOCX resmi dari Pengaturan."} <button type="button" className="text-button" onClick={() => onNavigate("settings")}>Buka Pengaturan</button></span></div>}
          <div className="form-grid">
            <label className="field"><span className="field-label">Tanggal surat *</span><input type="date" required value={date} onChange={(event) => setDate(event.target.value)} /></label>
            <label className="field"><span className="field-label">Tujuan / penerima *</span><input required value={destination} onChange={(event) => setDestination(event.target.value)} placeholder="Kepada Yth..." /></label>
            <label className="field"><span className="field-label">Nomor SIK *</span><input required value={sikNumber} onChange={(event) => setSikNumber(event.target.value)} placeholder="Nomor Surat Instruksi Kerja" /></label>
            <label className="field"><span className="field-label">Nomor Nota Dinas</span><input value={ndNumber} onChange={(event) => setNdNumber(event.target.value)} placeholder="Nomor ND" /></label>
            <label className="field"><span className="field-label">Tanggal Nota Dinas</span><input type="date" value={ndDate} onChange={(event) => setNdDate(event.target.value)} /></label>
            <label className="field"><span className="field-label">PIC operasional (opsional)</span><input value={pic} onChange={(event) => setPic(event.target.value)} placeholder="Nama PIC" /></label>
          </div>

          <div className="panel-heading generator-subheading"><div><span className="eyebrow">RINCIAN BARANG</span><h2>Barang yang diserahkan</h2></div><button className="button button-secondary button-small" onClick={() => setItems((current) => [...current, { name: "", unit: "Unit", quantity: "1" }])}><Plus size={14} /> Tambah baris</button></div>
          <div className="document-items">
            {items.map((item, index) => (
              <div className="document-item-row" key={index}>
                <span className="item-number">{index + 1}</span>
                <label className="field"><span className="field-label">Nama barang</span><input value={item.name} onChange={(event) => updateItem(index, { name: event.target.value })} placeholder="Nama barang" /></label>
                <label className="field"><span className="field-label">Satuan</span><input value={item.unit} onChange={(event) => updateItem(index, { unit: event.target.value })} placeholder="Unit" /></label>
                <label className="field"><span className="field-label">Jumlah</span><input value={item.quantity} onChange={(event) => updateItem(index, { quantity: event.target.value })} placeholder="Jumlah" /></label>
                <button className="icon-button icon-danger" aria-label={"Hapus baris " + (index + 1)} disabled={items.length === 1} onClick={() => setItems((current) => current.filter((_, itemIndex) => itemIndex !== index))}><Trash2 size={15} /></button>
              </div>
            ))}
          </div>

          <div className="generator-field">
            <label className="field"><span className="field-label">Nama file output</span><input value={fileName} onChange={(event) => setFileName(event.target.value)} placeholder={defaultFileName(date, sikNumber)} /></label>
          </div>
          <div className="generator-actions">
            <button className="button button-primary" onClick={() => void preparePreview()} disabled={generating || templateLoading || !templateBlob || !hasMinimumFields}><RefreshCw size={16} /> {generating ? "Menyusun..." : "Perbarui pratinjau"}</button>
            <button className="button button-secondary" onClick={resetForm}>Kosongkan form</button>
          </div>
          <p className="page-footnote">Nama perusahaan, unit, penandatangan, dan jabatan diambil dari Pengaturan. File final dibuat dari template DOCX kantor, bukan dari tabel HTML generik.</p>
        </section>

        <section className="preview-column">
          <div className="panel-heading preview-heading"><div><span className="eyebrow">PREVIEW WORD</span><h2>Hasil dari DOCX</h2></div><span className="step-count">02 / 02</span></div>
          <div className="docx-preview-card">
            <div className="docx-preview-toolbar">
              <span className="preview-file-name"><FileText size={14} /> {computedFileName}</span>
              <span className="preview-state">{previewIsCurrent ? "Pratinjau terbaru" : previewBlob ? "Perlu diperbarui" : "Belum dibuat"}</span>
            </div>
            {previewError && <div className="inline-error" role="alert">{previewError}</div>}
            <div className="docx-preview-styles" ref={styleRef} />
            <div className="docx-preview-body" ref={previewRef}>
              {!previewBlob && <EmptyState icon={<FileText size={22} />} title={templateBlob ? "Pratinjau belum dibuat" : "Template Word belum tersedia"} description={templateBlob ? "Isi data surat lalu pilih Perbarui pratinjau. Tata letak ditampilkan dari file DOCX hasil render." : "Unggah template DOCX resmi perusahaan dari Pengaturan. File akan disimpan dalam bucket privat workspace."} />}
            </div>
          </div>
          <div className="preview-actions">
            <button className="button button-primary" onClick={() => void downloadDocx()} disabled={!previewIsCurrent || downloading}><Download size={16} /> {downloading ? "Menyimpan..." : "Unduh DOCX"}</button>
            <button className="button button-secondary" onClick={printPdf} disabled={!previewIsCurrent}><Printer size={16} /> Cetak / Save as PDF</button>
          </div>
          <p className="page-footnote">PDF diperoleh melalui dialog print browser, bukan konversi server. Periksa kembali tata letak hasil render sebelum dokumen resmi dikirim.</p>
        </section>
      </div>

      <section className="panel">
        <div className="panel-heading"><div><span className="eyebrow">RIWAYAT OUTPUT</span><h2>Dokumen yang dibuat</h2></div><button className="text-button" onClick={() => setHistoryExpanded((value) => !value)}>{historyExpanded ? "Sembunyikan" : "Tampilkan"}</button></div>
        {historyExpanded && (visibleHistory.length ? (
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Template</th><th>Nama file</th><th>Waktu dibuat</th><th>Versi template</th><th>Aksi</th></tr></thead>
              <tbody>{visibleHistory.map((item) => (
                <tr key={item.id} className={item.id === focusDocumentId ? "focused-row" : undefined} ref={item.id === focusDocumentId ? historyRowRef : undefined}>
                  <td><strong>{item.templateName}</strong></td>
                  <td className="file-name-cell">{item.fileName}</td>
                  <td>{formatDateTime(item.createdAt)}</td>
                  <td>v{item.templateVersion}</td>
                  <td><button className="text-button" disabled={!item.outputStoragePath || downloadingHistoryId === item.id} onClick={() => void downloadHistoryFile(item.id)}>{downloadingHistoryId === item.id ? "Membuka..." : "Unduh ulang"}</button></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        ) : (
          <EmptyState icon={<FilePlus2 size={22} />} title={historyQuery ? "Tidak ada dokumen yang cocok" : "Belum ada dokumen dibuat"} description={historyQuery ? "Coba kata kunci pencarian global lain." : "File yang sudah diunduh akan dicatat di riwayat ini."} />
        ))}
      </section>
    </div>
  );
}
