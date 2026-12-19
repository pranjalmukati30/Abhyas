import type { CropQuestion, ImportDraft, KeyExtraction } from '../types/rawImport';
import axios from 'axios';
import type {
  ExamAttempt,
  ParseSummary,
  TestDraftParams,
  ExamTestConfig,
  UploadedPaper,
} from '../types/exam';
export const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000',
  timeout: 20000,
});

function resolvePaperMedia(paper: UploadedPaper): UploadedPaper {
  const resolve = (url?: string) => url?.startsWith('/api/media/')
    ? new URL(url, apiClient.defaults.baseURL).href : url;
  return {
    ...paper,
    questions: paper.questions.map(q => ({ ...q, imageUrl: resolve(q.imageUrl) })),
    groups: paper.groups.map(g => ({ ...g, imageUrl: resolve(g.imageUrl) })),
  };
}

export function errorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const detail = error.response?.data?.detail;
    if (typeof detail === 'string') return detail;
    if (Array.isArray(detail)) return detail.map(d => d.msg).join('; ');
    if (error.code === 'ECONNABORTED') return 'Processing took too long. Try a smaller PDF or a clearer image.';
    if (!error.response) return 'Cannot reach the Abhyas backend. Check that FastAPI is running and the API URL is correct.';
  }
  return error instanceof Error ? error.message : 'Something went wrong. Try again.';
}

export const candidatePreference = {
  load() {
    try { return localStorage.getItem('abhyas_candidate_name_v1') || 'Dhruv Mukati'; }
    catch { return 'Dhruv Mukati'; }
  },
  save(name: string) {
    try { localStorage.setItem('abhyas_candidate_name_v1', name); } catch {}
  },
};

export const abhyasApi = {
  async inspectPdf(file: File, subject: string) {
    const form = new FormData(); form.append('file', file); form.append('defaultSubject', subject);
    const { data } = await apiClient.post<ImportDraft>('/api/imports', form, { timeout: 600000 });
    return data;
  },
  previewPageUrl(id: string, page: number) {
    return new URL('/api/imports/'+encodeURIComponent(id)+'/pages/'+page, apiClient.defaults.baseURL).href;
  },
  async finishImport(id: string, title: string, questions: CropQuestion[]) {
    const { data } = await apiClient.post<UploadedPaper>('/api/imports/'+encodeURIComponent(id)+'/finish', { title, questions }, { timeout: 600000 });
    return resolvePaperMedia(data);
  },
  async cancelImport(id: string) {
    await apiClient.delete('/api/imports/'+encodeURIComponent(id));
  },
  async extractAnswerKey(file: File) {
    const form = new FormData(); form.append('file', file);
    const { data } = await apiClient.post<KeyExtraction>('/api/answer-key/extract', form, { timeout: 600000 });
    return data;
  },
  async extractOriginalKey(id: string) {
    const { data } = await apiClient.post<KeyExtraction>('/api/papers/'+encodeURIComponent(id)+'/answer-key/extract-original', {}, { timeout: 600000 });
    return data;
  },
  async healthCheck() {
    const { data } = await apiClient.get<{ status: string; defaultCandidate: string }>('/api/health');
    return data;
  },
  async listPapers(): Promise<UploadedPaper[]> {
    const { data } = await apiClient.get<UploadedPaper[]>('/api/papers');
    return data.map(resolvePaperMedia);
  },
  async uploadPaperFile(file: File) {
    const form = new FormData();
    form.append('file', file);
    const { data } = await apiClient.post<ParseSummary>('/api/papers/upload', form, { timeout: 120000 });
    if (data.paper) data.paper = resolvePaperMedia(data.paper);
    return data;
  },
  async parsePaperText(rawText: string, fileName = 'pasted_paper_v1.txt') {
    const { data } = await apiClient.post<ParseSummary>('/api/papers/parse-text', { rawText, fileName });
    if (data.paper) data.paper = resolvePaperMedia(data.paper);
    return data;
  },
  async updateAnswerKey(paperId: string, rawText: string): Promise<UploadedPaper> {
    const { data } = await apiClient.patch<UploadedPaper>(`/api/papers/${encodeURIComponent(paperId)}/answer-key`, { rawText });
    return resolvePaperMedia(data);
  },
  async deletePaper(paperId: string) {
    await apiClient.delete(`/api/papers/${encodeURIComponent(paperId)}`);
  },
  async listTests(): Promise<ExamTestConfig[]> {
    const { data } = await apiClient.get<ExamTestConfig[]>('/api/tests');
    return data;
  },
  async createTest(payload: TestDraftParams): Promise<ExamTestConfig> {
    const { data } = await apiClient.post<ExamTestConfig>('/api/tests', payload);
    return data;
  },
  async deleteTest(testId: string) {
    await apiClient.delete(`/api/tests/${encodeURIComponent(testId)}`);
  },
  async listAttempts(): Promise<ExamAttempt[]> {
    const { data } = await apiClient.get<ExamAttempt[]>('/api/attempts');
    return data;
  },
  async startAttempt(testId: string, candidateName?: string, durationMinutes?: number): Promise<ExamAttempt> {
    const { data } = await apiClient.post<ExamAttempt>('/api/attempts/start', {
      testId,
      candidateName,
      durationMinutes,
    });
    return data;
  },
  async saveAttemptState(
    attemptId: string,
    payload: {
      remainingSeconds: number;
      currentQuestionIndex: number;
      responses: ExamAttempt['responses'];
    },
  ): Promise<ExamAttempt> {
    const { data } = await apiClient.patch<ExamAttempt>(
      `/api/attempts/${encodeURIComponent(attemptId)}/state`,
      payload,
    );
    return data;
  },
  async submitAttempt(
    attemptId: string,
    payload: {
      reason: 'manual' | 'timeout';
      remainingSeconds?: number;
      responses?: ExamAttempt['responses'];
    },
  ): Promise<ExamAttempt> {
    const { data } = await apiClient.post<ExamAttempt>(
      `/api/attempts/${encodeURIComponent(attemptId)}/submit`,
      payload,
    );
    return data;
  },
  async deleteAttempt(attemptId: string) {
    await apiClient.delete(`/api/attempts/${encodeURIComponent(attemptId)}`);
  },
};

