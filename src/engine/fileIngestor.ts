import type { ExamPaperRecord, PaperRole, SubjectQuestionBankJson } from '../types';
import { extractDocxDocument } from './docxParser';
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
    const getter = (item as unknown as { webkitGetAsEntry?: () => WebkitEntry | null }).webkitGetAsEntry;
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
      // readEntries returns batches up to 100 entries in Chromium; loop until empty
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

  // Fallback to standard dataTransfer.files
  for (const f of Array.from(dataTransfer.files ?? [])) {
    if (!f.name.startsWith('~$') && !f.name.startsWith('.')) {
      const rel = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
      results.push({ file: f, relativePath: rel });
    }
  }
  return results;
}

export async function ingestExamFiles(
  files: FileWithRelativePath[],
  options: {
    role: PaperRole;
    defaultAcademicYear: string;
    defaultSubject: string;
    onProgress?: (current: number, total: number, fileName: string) => void;
  }
): Promise<IngestBatchResult> {
  const papers: ExamPaperRecord[] = [];
  const errors: string[] = [];
  let loadedBankMeta: IngestBatchResult['loadedBankMeta'];

  const supported = files.filter(({ file }) => {
    const lower = file.name.toLowerCase();
    return (
      !file.name.startsWith('~$') &&
      (lower.endsWith('.docx') || lower.endsWith('.pdf') || lower.endsWith('.json') || lower.endsWith('.doc'))
    );
  });

  if (supported.length === 0 && files.length > 0) {
    errors.push('未找到支援的試卷格式。請放入 Word (.docx)、電子版 PDF (.pdf) 或科目三年題庫檔 (.json)。');
    return { papers, errors };
  }

  for (let i = 0; i < supported.length; i++) {
    const { file, relativePath } = supported[i];
    const lower = file.name.toLowerCase();
    options.onProgress?.(i + 1, supported.length, file.name);

    try {
      if (lower.endsWith('.doc') && !lower.endsWith('.docx')) {
        errors.push(`「${file.name}」為舊版 Word 97-2003 (.doc) 格式，請先於 Word 另存為 .docx 或 .pdf 後再匯入。`);
        continue;
      }

      if (lower.endsWith('.json')) {
        const text = await file.text();
        const parsed = JSON.parse(text) as Partial<SubjectQuestionBankJson>;
        if (!Array.isArray(parsed.papers)) {
          errors.push(`「${file.name}」並非有效的科目三年題庫檔 (.json)。`);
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

      const buffer = await file.arrayBuffer();
      const paperId = makePaperId();

      if (lower.endsWith('.docx')) {
        storeRawDocxBuffer(paperId, buffer);
        const extracted = await extractDocxDocument(buffer, paperId);
        const record = buildExamPaperRecordFromBlocks(paperId, file.name, 'docx', extracted, {
          role: options.role,
          defaultAcademicYear: options.defaultAcademicYear,
          defaultSubject: options.defaultSubject,
          relativePath,
        });
        papers.push(record);
      } else if (lower.endsWith('.pdf')) {
        const extracted = await extractPdfDocument(buffer, paperId);
        const record = buildExamPaperRecordFromBlocks(paperId, file.name, 'pdf', extracted, {
          role: options.role,
          defaultAcademicYear: options.defaultAcademicYear,
          defaultSubject: options.defaultSubject,
          relativePath,
        });
        papers.push(record);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '檔案讀取失敗';
      errors.push(`讀取「${file.name}」時發生錯誤：${msg}`);
    }
  }

  return {
    papers,
    loadedBankMeta,
    errors,
  };
}
