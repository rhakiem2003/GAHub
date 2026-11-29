import { useState } from "react";
import { ArrowLeft, ArrowRight, Eye, EyeOff, KeyRound, ShieldCheck } from "lucide-react";
import { useAuth } from "../../app/useAuth";
import { authErrorMessage } from "./authErrors";

function errorCodeOf(cause: unknown) {
  if (!cause || typeof cause !== "object" || !("code" in cause)) return undefined;
  const code = (cause as { code?: unknown }).code;
  return typeof code === "string" ? code : undefined;
}

export function ResetPasswordPage({ linkError }: { linkError?: string | null }) {
  const { updatePassword, dismissRecoveryLinkError } = useAuth();
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (password.length < 8) {
      setError("Password baru minimal 8 karakter.");
      return;
    }
    if (password !== confirmation) {
      setError("Konfirmasi password belum sama.");
      return;
    }
    setError("");
    setSubmitting(true);
    try {
      await updatePassword(password);
    } catch (cause) {
      setError(authErrorMessage(errorCodeOf(cause), cause instanceof Error ? cause.message : null));
    } finally {
      setSubmitting(false);
    }
  };

  if (linkError) {
    return (
      <main className="auth-screen">
        <section className="auth-card login-card">
          <div className="brand auth-brand"><div className="brand-mark"><ShieldCheck size={22} /></div><div className="brand-copy"><strong>GAHub</strong><small>PERSONAL-FIRST GA WORKSPACE</small></div></div>
          <span className="eyebrow">TAUTAN TIDAK BERLAKU</span>
          <h1>Tautan tidak dapat dipakai</h1>
          <p>{linkError}</p>
          <div className="modal-actions">
            <button className="button button-primary auth-submit" type="button" onClick={dismissRecoveryLinkError}><ArrowLeft size={16} /> Minta tautan baru</button>
          </div>
          <div className="auth-footnote"><KeyRound size={14} /><span>Tautan pemulihan hanya berlaku sekali dan punya masa berlaku terbatas.</span></div>
        </section>
      </main>
    );
  }

  return (
    <main className="auth-screen">
      <section className="auth-card login-card">
        <div className="brand auth-brand"><div className="brand-mark"><ShieldCheck size={22} /></div><div className="brand-copy"><strong>GAHub</strong><small>PERSONAL-FIRST GA WORKSPACE</small></div></div>
        <span className="eyebrow">BUAT PASSWORD BARU</span>
        <h1>Amankan akun Anda</h1>
        <p>Masukkan password baru untuk akun ini. Setelah disimpan, Anda langsung masuk ke workspace.</p>
        <form onSubmit={submit} className="form-stack auth-form">
          <label className="field"><span className="field-label">Password baru</span><span className="auth-input"><KeyRound size={16} /><input autoComplete="new-password" type={showPassword ? "text" : "password"} required value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Minimal 8 karakter" /><button type="button" className="auth-reveal" aria-label={showPassword ? "Sembunyikan password" : "Tampilkan password"} onClick={() => setShowPassword((value) => !value)}>{showPassword ? <EyeOff size={16} /> : <Eye size={16} />}</button></span></label>
          <label className="field"><span className="field-label">Ulangi password baru</span><span className="auth-input"><KeyRound size={16} /><input autoComplete="new-password" type={showPassword ? "text" : "password"} required value={confirmation} onChange={(event) => setConfirmation(event.target.value)} placeholder="Ketik ulang password" /></span></label>
          {error && <div className="inline-error" role="alert">{error}</div>}
          <button className="button button-primary auth-submit" type="submit" disabled={submitting}>{submitting ? "Menyimpan..." : "Simpan password baru"} <ArrowRight size={16} /></button>
        </form>
        <div className="auth-footnote"><KeyRound size={14} /><span>Minimal 8 karakter. Gunakan kombinasi yang tidak dipakai di layanan lain.</span></div>
      </section>
    </main>
  );
}