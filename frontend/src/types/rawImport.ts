import type { QuestionType, Subject } from './exam';
export type CropRegion = { page: number; x0: number; y0: number; x1: number; y1: number };
export type CropQuestion = { number: string; subject: Subject; type: QuestionType; options: string[]; regions: CropRegion[]; answer?: string; chapter?: string; groupId?: string };
export type KeyEntry = { number: string; subject: Subject | null; answer: string };
export type KeyExtraction = { entries: KeyEntry[]; warnings: string[] };
export type ImportDraft = KeyExtraction & { importId: string; fileName: string; questions: CropQuestion[]; pageCount: number; ocrAvailable: boolean };
