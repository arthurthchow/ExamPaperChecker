// In-memory store for raw .docx ArrayBuffers so docx-preview renders 100% original Word layout
const docxBufferStore = new Map<string, ArrayBuffer>();

export function storeRawDocxBuffer(paperId: string, buffer: ArrayBuffer): void {
  docxBufferStore.set(paperId, buffer.slice(0));
}

export function getRawDocxBuffer(paperId: string): ArrayBuffer | undefined {
  return docxBufferStore.get(paperId);
}

export function clearRawDocxBuffers(): void {
  docxBufferStore.clear();
}
