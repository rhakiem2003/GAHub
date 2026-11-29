import { useState } from "react";
import { ArrowRight, Eye, EyeOff, LockKeyhole, Mail, ShieldCheck } from "lucide-react";
import { useAuth } from "../../app/useAuth";
import { authErrorMessage } from "./authErrors";

type LoginMode = "password" | "magic" | "forgot";

const NEUTRAL_NOTICE = "Jika email terdaftar, tautan sudah dikirim. Periksa inbox dan spam.";

const modeCopy: Record<LoginMode, { eyebrow: string; title: string; description: string; submit: string }> = {
  password: {
    eyebrow: "SELAMAT DATANG KEMBALI",
    title: "Masuk ke workspace",
    description: "Kelola dokumen, tenggat, tugas, dan arsip General Affair perusahaan Anda.",
    submit: "Masuk",
  },
  magic: {
    eyebrow: "MASUK TANPA PASSWORD",
    title: "Kirim tautan masuk",
    description: "Kami mengirim tautan sekali pakai ke email Anda. Membuka tautan langsung memasukkan Anda ke workspace.",
    submit: "Kirim tautan masuk",
  },
  forgot: {
    eyebrow: "PEMULIHAN AKSES",
    title: "Lupa password?",
    description: "Masukkan email akun Anda. Kami kirim tautan untuk membuat password baru.",
    submit: "Kirim tautan reset",
  },
};

function errorCodeOf(cause: unknown) {
  if (!cause || typeof cause !== "object" || !("code" in cause)) return undefined;
  const code = (cause as { code?: unknown }).code;
  return typeof code === "string" ? code : undefined;
}

export function LoginPage() {
  const { signIn, sendMagicLink, requestPasswordReset } = useAuth();
  const [mode, setMode] = useState<LoginMode>("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const copy = modeCopy[mode];

  const switchMode = (next: LoginMode) => {
    setMode(next);
    setError("");
    setNotice("");
    setPassword("");
    setShowPassword(false);
  };

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setNotice("");
    setSubmitting(true);
    try {
      if (mode === "password") {
        await signIn(email, password);
      } else if (mode === "magic") {
        await sendMagicLink(email);
        setNotice(NEUTRAL_NOTICE);
        setPassword("");
      } else {
        await requestPasswordReset(email);
        setNotice(NEUTRAL_NOTICE);
      }
    } catch (cause) {
      setError(authErrorMessage(errorCodeOf(cause), cause instanceof Error ? cause.message : null));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="auth-screen">
      <section className="auth-card login-card">
        <div className="brand auth-brand"><div className="brand-mark"><ShieldCheck size={22} /></div><div className="brand-copy"><strong>GAHub</strong><small>PERSONAL-FIRST GA WORKSPACE</small></div></div>
        <span className="eyebrow">{copy.eyebrow}</span>
        <h1>{copy.title}</h1>
        <p>{copy.description}</p>
        <form onSubmit={submit} className="form-stack auth-form">
          <label className="field"><span className="field-label">Email</span><span className="auth-input"><Mail size={16} /><input autoComplete={mode === "password" ? "username" : "email"} type="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="nama@example.com" /></span></label>
          {mode === "password" && (
            <label className="field"><span className="field-label">Password</span><span className="auth-input"><LockKeyhole size={16} /><input autoComplete="current-password" type={showPassword ? "text" : "password"} required value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Masukkan password" /><button type="button" className="auth-reveal" aria-label={showPassword ? "Sembunyikan password" : "Tampilkan password"} onClick={() => setShowPassword((value) => !value)}>{showPassword ? <EyeOff size={16} /> : <Eye size={16} />}</button></span></label>
          )}
          {error && <div className="inline-error" role="alert">{error}</div>}
          {notice && <div className="inline-success" role="status">{notice}</div>}
          <button className="button button-primary auth-submit" type="submit" disabled={submitting}>{submitting ? "Memproses..." : copy.submit} <ArrowRight size={16} /></button>
        </form>
        <div className="auth-links">
          {mode === "password" && <button type="button" className="text-button" onClick={() => switchMode("forgot")}>Lupa password?</button>}
          {mode === "password" && <button type="button" className="text-button" onClick={() => switchMode("magic")}>Masuk dengan tautan email</button>}
          {mode !== "password" && <button type="button" className="text-button" onClick={() => switchMode("password")}>Kembali ke masuk dengan password</button>}
        </div>
        <div className="auth-footnote"><LockKeyhole size={14} /><span>Akses hanya untuk akun yang sudah dibuat oleh pemilik workspace. Pendaftaran publik tidak tersedia.</span></div>
      </section>
    </main>
  );
}