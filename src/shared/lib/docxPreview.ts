import type { Options } from "docx-preview";

export const DOCX_PREVIEW_OPTIONS = {
  inWrapper: true,
  breakPages: true,
  ignoreWidth: false,
  ignoreHeight: false,
  renderHeaders: true,
  renderFooters: true,
  renderAltChunks: false,
} satisfies Partial<Options>;

export function sanitizePreviewUrl(value: string | null, baseUrl: string): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed, baseUrl);
    if (!["http:", "https:", "mailto:"].includes(url.protocol)) return null;
    return url.href;
  } catch {
    return null;
  }
}

export function hardenDocxPreview(root: ParentNode, baseUrl = "https://gahub.local"): void {
  const activeTags = new Set(["IFRAME", "OBJECT", "EMBED", "SCRIPT"]);
  for (const element of root.querySelectorAll("a[href], iframe, object, embed, script")) {
    if (activeTags.has(element.tagName)) {
      element.remove();
      continue;
    }
    const href = sanitizePreviewUrl(element.getAttribute("href"), baseUrl);
    if (!href) {
      element.removeAttribute("href");
      continue;
    }
    element.setAttribute("href", href);
    element.setAttribute("target", "_blank");
    element.setAttribute("rel", "noopener noreferrer");
  }
}
