import { describe, expect, it } from "vitest";
import { authErrorMessage, authLinkError, isNeutralAuthError } from "./authErrors";

const FALLBACK = "Terjadi kendala saat memproses permintaan. Coba lagi beberapa saat lagi.";

describe("authErrorMessage", () => {
  it("menerjemahkan kode Supabase yang dikenal", () => {
    expect(authErrorMessage("invalid_credentials")).toBe("Email atau password salah.");
    expect(authErrorMessage("over_email_send_rate_limit")).toContain("Tunggu beberapa menit");
    expect(authErrorMessage("same_password")).toContain("berbeda dari password sebelumnya");
    expect(authErrorMessage("weak_password")).toContain("minimal 8 karakter");
  });

  it("menerjemahkan kode otp_expired menjadi ajakan minta tautan baru", () => {
    expect(authErrorMessage("otp_expired")).toContain("Minta tautan baru");
  });

  it("mengembalikan pesan umum untuk kode tak dikenal", () => {
    expect(authErrorMessage("something_unexpected")).toBe(FALLBACK);
    expect(authErrorMessage(null)).toBe(FALLBACK);
    expect(authErrorMessage(undefined, "Invalid login credentials")).toBe(FALLBACK);
  });
});

describe("authLinkError", () => {
  it("mendeteksi tautan kedaluwarsa dari fragment URL", () => {
    const hash = "#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired";
    expect(authLinkError(hash)).toContain("kedaluwarsa");
  });

  it("mengembalikan null saat tidak ada galat", () => {
    expect(authLinkError("")).toBeNull();
    expect(authLinkError("#access_token=abc&type=recovery")).toBeNull();
  });

  it("memakai pesan umum untuk galat tautan tak dikenal", () => {
    expect(authLinkError("#error=server_error&error_code=unexpected_failure")).toBe(FALLBACK);
  });
});

describe("isNeutralAuthError", () => {
  it("menandai galat yang tidak boleh membocorkan keberadaan akun", () => {
    expect(isNeutralAuthError({ code: "user_not_found" })).toBe(true);
    expect(isNeutralAuthError({ code: "otp_disabled" })).toBe(true);
  });

  it("tidak menandai galat lain", () => {
    expect(isNeutralAuthError({ code: "over_email_send_rate_limit" })).toBe(false);
    expect(isNeutralAuthError(new Error("network"))).toBe(false);
    expect(isNeutralAuthError(null)).toBe(false);
  });
});