import JSZip from 'jszip';
import type { ExamPaperRecord, PaperRole, SubjectQuestionBankJson } from '../types';
import { extractDocxDocument } from './docxParser';
import { resolveDocxAltChunks } from './docxAltChunkResolver';
import { storeRawDocxBuffer } from './docxMemoryStore';
import { extractPdfDocument } from './pdfParser';
import { buildExamPaperRecordFromBlocks } from './questionParser';

export interface FileWithRelativePath {
  file: File;
  relativePath: string;
}

export interface IngestBatchResult {
  papers: ExamPaperRecord[];
  loadedBankMeta?: {
    subject: string;
    schoolName: string;
    baseAcademicYear: string;
  };
  cancelled?: boolean;
  errors: string[];
}

function makePaperId(): string {
  return `paper_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

// Recursively traverse dropped folders via HTML5 FileSystemEntry API
export async function collectFilesFromDataTransfer(
  dataTransfer: DataTransfer
): Promise<FileWithRelativePath[]> {
  const results: FileWithRelativePath[] = [];
  const items = Array.from(dataTransfer.items ?? []);

  type WebkitEntry = {
    isFile: boolean;
    isDirectory: boolean;
    name: string;
    fullPath?: string;
    file?: (cb: (f: File) => void, errCb?: (e: unknown) => void) => void;
    createReader?: () => {
      readEntries: (cb: (entries: WebkitEntry[]) => void, errCb?: (e: unknown) => void) => void;
    };
  };

  const entries: WebkitEntry[] = [];
  for (const item of items) {
    const getter = (item as unknown as { webkitGetAsEntry?: () => WebkitEntry | null })
      .webkitGetAsEntry;
    if (typeof getter === 'function') {
      const entry = getter.call(item);
      if (entry) entries.push(entry);
    }
  }

  async function walkEntry(entry: WebkitEntry, prefix: string): Promise<void> {
    if (entry.isFile && entry.file) {
      const file = await new Promise<File | null>((resolve) => {
        entry.file!(
          (f) => resolve(f),
          () => resolve(null)
        );
      });
      if (file && !file.name.startsWith('~$') && !file.name.startsWith('.')) {
        results.push({
          file,
          relativePath: prefix ? `${prefix}/${file.name}` : file.name,
        });
      }
    } else if (entry.isDirectory && entry.createReader) {
      const reader = entry.createReader();
      const allChildren: WebkitEntry[] = [];
      while (true) {
        const batch = await new Promise<WebkitEntry[]>((resolve) => {
          reader.readEntries(
            (b) => resolve(b),
            () => resolve([])
          );
        });
        if (batch.length === 0) break;
        allChildren.push(...batch);
      }
      const nextPrefix = prefix ? `${prefix}/${entry.name}` : entry.name;
      for (const child of allChildren) {
        await walkEntry(child, nextPrefix);
      }
    }
  }

  if (entries.length > 0) {
    for (const e of entries) {
      await walkEntry(e, '');
    }
    if (results.length > 0) return results;
  }

  for (const f of Array.from(dataTransfer.files ?? [])) {
    if (!f.name.startsWith('~$') && !f.name.startsWith('.')) {
      const rel = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
      results.push({ file: f, relativePath: rel });
    }
  }
  return results;
}

interface IngestItem {
  name: string;
  relativePath: string;
  getBuffer: () => Promise<ArrayBuffer>;
  getText: () => Promise<string>;
}

async function expandZipEntry(
  zipBuffer: ArrayBuffer,
  zipName: string,
  errors: string[]
): Promise<IngestItem[]> {
  const expanded: IngestItem[] = [];
  try {
    const zip = await JSZip.loadAsync(zipBuffer);
    for (const [entryPath, zipObj] of Object.entries(zip.files)) {
      if (zipObj.dir) continue;
      if (entryPath.includes('__MACOSX/')) continue;
      const baseName = entryPath.split('/').pop() ?? entryPath;
      if (baseName.startsWith('~$') || baseName.startsWith('.')) continue;

      const lower = baseName.toLowerCase();
      if (
        lower.endsWith('.docx') ||
        lower.endsWith('.pdf') ||
        lower.endsWith('.json') ||
        lower.endsWith('.doc')
      ) {
        expanded.push({
          name: baseName,
          relativePath: `${zipName}/${entryPath}`,
          getBuffer: () => zipObj.async('arraybuffer'),
          getText: () => zipObj.async('string'),
        });
      }
    }
  } catch {
    errors.push(`無法解壓縮「${zipName}」，請確認為標準 .zip 壓縮檔。`);
  }
  return expanded;
}

export async function ingestExamFiles(
  files: FileWithRelativePath[],
  options: {
    role: PaperRole;
    defaultAcademicYear: string;
    defaultSubject: string;
    onProgress?: (current: number, total: number, fileName: string) => void;
    shouldCancel?: () => boolean;
  }
): Promise<IngestBatchResult> {
  const papers: ExamPaperRecord[] = [];
  const errors: string[] = [];
  let loadedBankMeta: IngestBatchResult['loadedBankMeta'];

  const queue: IngestItem[] = [];

  for (const { file, relativePath } of files) {
    if (file.name.startsWith('~$') || file.name.startsWith('.')) continue;
    const lower = file.name.toLowerCase();

    if (lower.endsWith('.zip')) {
      const buf = await file.arrayBuffer();
      const innerItems = await expandZipEntry(buf, file.name, errors);
      queue.push(...innerItems);
    } else if (
      lower.endsWith('.docx') ||
      lower.endsWith('.pdf') ||
      lower.endsWith('.json') ||
      lower.endsWith('.doc')
    ) {
      queue.push({
        name: file.name,
        relativePath,
        getBuffer: () => file.arrayBuffer(),
        getText: () => file.text(),
      });
    }
  }

  if (queue.length === 0 && files.length > 0 && errors.length === 0) {
    errors.push(
      '未找到支援的試卷格式。請放入 Word (.docx)、電子版 PDF (.pdf)、ZIP 壓縮包 (.zip) 或科目三年題庫檔 (.json)。'
    );
    return { papers, errors };
  }

  for (let i = 0; i < queue.length; i++) {
    if (options.shouldCancel?.()) {
      return {
        papers,
        loadedBankMeta,
        cancelled: true,
        errors,
      };
    }
    const item = queue[i];
    const lower = item.name.toLowerCase();
    options.onProgress?.(i + 1, queue.length, item.name);

    try {
      if (lower.endsWith('.doc') && !lower.endsWith('.docx')) {
        errors.push(
          `「${item.name}」為舊版 Word 97-2003 (.doc) 格式，請先於 Word 另存為 .docx 或 .pdf 後再匯入。`
        );
        continue;
      }

      if (lower.endsWith('.json')) {
        const text = await item.getText();
        const parsed = JSON.parse(text) as Partial<SubjectQuestionBankJson>;
        if (!Array.isArray(parsed.papers)) {
          errors.push(`「${item.name}」並非有效的科目三年題庫檔 (.json)。`);
          continue;
        }
        if (parsed.subject || parsed.schoolName || parsed.baseAcademicYear) {
          loadedBankMeta = {
            subject: parsed.subject ?? options.defaultSubject,
            schoolName: parsed.schoolName ?? '',
            baseAcademicYear: parsed.baseAcademicYear ?? options.defaultAcademicYear,
          };
        }
        for (const p of parsed.papers) {
          papers.push({
            ...p,
            role: options.role,
          });
        }
        continue;
      }

      const buffer = await item.getBuffer();
      const paperId = makePaperId();

      if (lower.endsWith('.docx')) {
        const resolvedBuffer = await resolveDocxAltChunks(buffer);
        storeRawDocxBuffer(paperId, resolvedBuffer);
        const extracted = await extractDocxDocument(resolvedBuffer, paperId);
        const record = buildExamPaperRecordFromBlocks(paperId, item.name, 'docx', extracted, {
          role: options.role,
          defaultAcademicYear: options.defaultAcademicYear,
          defaultSubject: options.defaultSubject,
          relativePath: item.relativePath,
        });
        papers.push(record);
      } else if (lower.endsWith('.pdf')) {
        const extracted = await extractPdfDocument(buffer, paperId);
        const record = buildExamPaperRecordFromBlocks(paperId, item.name, 'pdf', extracted, {
          role: options.role,
          defaultAcademicYear: options.defaultAcademicYear,
          defaultSubject: options.defaultSubject,
          relativePath: item.relativePath,
        });
        papers.push(record);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '檔案讀取失敗';
      errors.push(`讀取「${item.name}」時發生錯誤：${msg}`);
    }
  }

  return {
    papers,
    loadedBankMeta,
    errors,
  };
}
