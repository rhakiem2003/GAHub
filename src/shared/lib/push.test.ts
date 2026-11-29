import { describe, expect, it } from "vitest";
import {
  applicationServerKey,
  createReminderPushPayload,
  mapNotificationPermission,
  mapPushSubscription,
} from "./push";

describe("web push helpers", () => {
  it("converts a base64url VAPID key into the raw uncompressed P-256 bytes", () => {
    const key = applicationServerKey("BAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAI");

    expect(key).toBeInstanceOf(Uint8Array);
    expect(key).toHaveLength(65);
    expect(key[0]).toBe(4);
    expect(key[32]).toBe(1);
    expect(key[64]).toBe(2);
  });

  it.each(["", "not*base64url", "A", "AQID", "BAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"])(
    "rejects malformed VAPID public key %j",
    (value) => {
      expect(() => applicationServerKey(value)).toThrow(/VAPID public key/);
    },
  );

  it("creates a reminder payload with the document and reminder identifiers", () => {
    expect(createReminderPushPayload({
      documentId: "8a31856d-c6dd-4f67-9db5-16cc05d68c9e",
      title: "STNK Kendaraan Operasional",
      message: "Berakhir dalam 7 hari",
      reminderKey: "document-expiry:8a31856d-c6dd-4f67-9db5-16cc05d68c9e:2027-06-30:H-7",
      url: "/?reminder=8a31856d-c6dd-4f67-9db5-16cc05d68c9e&reminderKey=document-expiry%3A8a31856d-c6dd-4f67-9db5-16cc05d68c9e%3A2027-06-30%3AH-7",
    })).toEqual({
      type: "document_expiry",
      documentId: "8a31856d-c6dd-4f67-9db5-16cc05d68c9e",
      title: "STNK Kendaraan Operasional",
      message: "Berakhir dalam 7 hari",
      reminderKey: "document-expiry:8a31856d-c6dd-4f67-9db5-16cc05d68c9e:2027-06-30:H-7",
      url: "/?reminder=8a31856d-c6dd-4f67-9db5-16cc05d68c9e&reminderKey=document-expiry%3A8a31856d-c6dd-4f67-9db5-16cc05d68c9e%3A2027-06-30%3AH-7",
    });
  });

  it("maps missing Notification API support without inventing permission", () => {
    expect(mapNotificationPermission(undefined)).toBe("unsupported");
  });

  it.each(["default", "granted", "denied"] as const)("preserves browser permission %s", (permission) => {
    expect(mapNotificationPermission(permission)).toBe(permission);
  });

  it("maps missing browser APIs to an unsupported subscription", () => {
    expect(mapPushSubscription({ permission: undefined, subscription: null })).toBe("unsupported");
  });

  it.each(["default", "denied"] as const)("does not treat permission %s as subscribed", (permission) => {
    expect(mapPushSubscription({ permission, subscription: { endpoint: "https://push.example.test/subscription" } })).toBe("not-subscribed");
  });

  it("maps granted permission without a browser subscription to not-subscribed", () => {
    expect(mapPushSubscription({ permission: "granted", subscription: null })).toBe("not-subscribed");
  });

  it("maps granted permission with an endpoint to subscribed", () => {
    expect(mapPushSubscription({
      permission: "granted",
      subscription: { endpoint: "https://push.example.test/subscription" },
    })).toBe("subscribed");
  });
});
