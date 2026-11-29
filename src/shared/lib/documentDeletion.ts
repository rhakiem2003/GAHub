export interface DocumentDeletionResult {
  cleanupErrors: string[];
}

export async function deleteDocumentAndStoredFiles(
  storagePaths: string[],
  deleteRecord: () => Promise<void>,
  removeStoredFile: (paths: string[]) => Promise<unknown>,
): Promise<DocumentDeletionResult> {
  await deleteRecord();
  const cleanupErrors: string[] = [];
  for (const storagePath of storagePaths) {
    try {
      await removeStoredFile([storagePath]);
    } catch (cause) {
      cleanupErrors.push(storagePath + ": " + (cause instanceof Error ? cause.message : "File privat gagal dibersihkan."));
    }
  }
  return { cleanupErrors };
}
