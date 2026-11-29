import { describe, expect, it } from "vitest";
import { deleteDocumentAndStoredFiles } from "./documentDeletion";

describe("document deletion ordering", () => {
  it("deletes the database record before touching stored files", async () => {
    const calls: string[] = [];
    const result = await deleteDocumentAndStoredFiles(
      ["workspace/doc/a.pdf", "workspace/doc/b.pdf"],
      async () => { calls.push("database"); },
      async (paths) => { calls.push("storage:" + paths.join(",")); },
    );

    expect(calls).toEqual([
      "database",
      "storage:workspace/doc/a.pdf",
      "storage:workspace/doc/b.pdf",
    ]);
    expect(result.cleanupErrors).toEqual([]);
  });

  it("keeps stored files when the database delete fails", async () => {
    let storageCalled = false;
    await expect(deleteDocumentAndStoredFiles(
      ["workspace/doc/a.pdf"],
      async () => { throw new Error("database unavailable"); },
      async () => { storageCalled = true; },
    )).rejects.toThrow("database unavailable");
    expect(storageCalled).toBe(false);
  });

  it("reports storage cleanup failures without hiding a successful record delete", async () => {
    const result = await deleteDocumentAndStoredFiles(
      ["workspace/doc/a.pdf", "workspace/doc/b.pdf"],
      async () => undefined,
      async (paths) => {
        if (paths[0].endsWith("a.pdf")) throw new Error("storage unavailable");
      },
    );

    expect(result.cleanupErrors).toHaveLength(1);
  });
});
