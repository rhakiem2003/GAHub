import { describe, expect, it } from "vitest";
import { DOCX_PREVIEW_OPTIONS, hardenDocxPreview, sanitizePreviewUrl } from "./docxPreview";

describe("DOCX preview hardening", () => {
  it("disables active alternate chunks", () => {
    expect(DOCX_PREVIEW_OPTIONS.renderAltChunks).toBe(false);
  });

  it("allows only safe document hyperlinks", () => {
    expect(sanitizePreviewUrl("javascript:alert(1)", "https://gahub.test")).toBeNull();
    expect(sanitizePreviewUrl("data:text/html,<script>alert(1)</script>", "https://gahub.test")).toBeNull();
    expect(sanitizePreviewUrl("mailto:ga@example.test", "https://gahub.test")).toBe("mailto:ga@example.test");
    expect(sanitizePreviewUrl("/legal", "https://gahub.test")).toBe("https://gahub.test/legal");
    expect(sanitizePreviewUrl("https://example.test/doc", "https://gahub.test")).toBe("https://example.test/doc");
  });

  it("removes unsafe links and active embedded elements", () => {
    const removed: string[] = [];
    const unsafeLink = {
      tagName: "A",
      getAttribute: () => "javascript:alert(1)",
      removeAttribute: (name: string) => removed.push(name),
      setAttribute: () => undefined,
      remove: () => removed.push("unsafe-link"),
    };
    const safeLink = {
      tagName: "A",
      getAttribute: () => "https://example.test",
      removeAttribute: () => undefined,
      setAttribute: (name: string, value: string) => removed.push(name + "=" + value),
      remove: () => undefined,
    };
    const iframe = {
      tagName: "IFRAME",
      getAttribute: () => null,
      removeAttribute: () => undefined,
      setAttribute: () => undefined,
      remove: () => removed.push("iframe"),
    };
    const root = { querySelectorAll: () => [unsafeLink, safeLink, iframe] } as unknown as ParentNode;

    hardenDocxPreview(root);

    expect(removed).toContain("href");
    expect(removed).toContain("target=_blank");
    expect(removed).toContain("rel=noopener noreferrer");
    expect(removed).toContain("iframe");
  });
});
