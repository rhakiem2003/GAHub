const FALLBACK = "Terjadi kendala saat memproses permintaan. Coba lagi beberapa saat lagi.";

const CODE_MESSAGES: Record<string, string> = {
  invalid_credentials: "Email atau password salah.",
  email_not_confirmed: "Email belum dikonfirmasi. Hubungi pemilik workspace.",
  over_email_send_rate_limit: "Terlalu banyak permintaan email. Tunggu beberapa menit lalu coba lagi.",
  over_request_rate_limit: "Terlalu banyak percobaan. Tunggu beberapa menit lalu coba lagi.",
  same_password: "Password baru harus berbeda dari password sebelumnya.",
  weak_password: "Password terlalu lemah. Gunakan minimal 8 karakter.",
  otp_expired: "Tautan sudah kedaluwarsa atau pernah dipakai. Minta tautan baru.",
  email_address_invalid: "Alamat email tidak valid.",
  email_exists: "Email ini sudah terdaftar.",
  signup_disabled: "Pendaftaran akun baru tidak tersedia.",
};

const NEUTRAL_CODES = new Set(["user_not_found", "otp_disabled", "email_not_found"]);

export function authErrorMessage(code?: string | null, _message?: string | null): string {
  if (code && CODE_MESSAGES[code]) return CODE_MESSAGES[code];
  return FALLBACK;
}

export function authLinkError(hash: string): string | null {
  const raw = hash.startsWith("#") ? hash.slice(1) : hash;
  if (!raw) return null;

  const params = new URLSearchParams(raw);
  const code = params.get("error_code");
  const error = params.get("error");
  if (!code && !error) return null;
  if (code && CODE_MESSAGES[code]) return CODE_MESSAGES[code];
  return FALLBACK;
}

export function isNeutralAuthError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" && NEUTRAL_CODES.has(code);
}