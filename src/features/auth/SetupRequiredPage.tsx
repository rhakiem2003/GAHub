import { Database, ExternalLink, ShieldCheck } from "lucide-react";

export function SetupRequiredPage() {
  return (
    <main className="auth-screen">
      <section className="auth-card setup-card">
        <div className="brand auth-brand"><div className="brand-mark"><ShieldCheck size={22} /></div><div className="brand-copy"><strong>GAHub</strong><small>PERSONAL-FIRST GA WORKSPACE</small></div></div>
        <span className="eyebrow">PERSIAPAN WORKSPACE</span>
        <h1>Hubungkan database GAHub</h1>
        <p>Versi v1.3 menggunakan Supabase Auth dan PostgreSQL sebagai sumber data utama. Aplikasi belum mengaktifkan akun atau penyimpanan lokal sebagai pengganti database produksi.</p>
        <div className="notice notice-warning"><Database size={18} /><span>Konfigurasi Supabase belum tersedia. Tidak ada data operasional yang dikirim atau disimpan sebelum koneksi diaktifkan.</span></div>
        <div className="setup-steps">
          <div><b>01</b><span><strong>Buat project Supabase Free</strong><small>Aktifkan Auth Email/Password dan matikan public sign-up.</small><a href="https://supabase.com/dashboard" target="_blank" rel="noreferrer">Buka Supabase <ExternalLink size={12} /></a></span></div>
          <div><b>02</b><span><strong>Jalankan seluruh migration</strong><small>Terapkan <code>supabase/migrations</code> berurutan dari SQL Editor sebelum membuat akun owner.</small></span></div>
          <div><b>03</b><span><strong>Isi environment lokal</strong><small>Salin <code>.env.example</code> menjadi <code>.env.local</code>, lalu masukkan Project URL dan anon/publishable key.</small></span></div>
          <div><b>04</b><span><strong>Buat akun owner</strong><small>Buat satu akun owner melalui Supabase Dashboard. Trigger akan menyiapkan workspace personal.</small></span></div>
        </div>
        <p className="page-footnote">Jangan pernah memasukkan service-role key ke frontend. File migration dan dokumentasi tersedia di folder proyek.</p>
      </section>
    </main>
  );
}
