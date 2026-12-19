import type {
  ComprehensionGroup,
  PaperMetadata,
  ParseSummary,
  Question,
  QuestionFormat,
  QuestionOption,
  QuestionType,
  Subject,
  UploadedPaper,
  ValidationIssue,
} from '../types/exam';

const VALID_SUBJECTS: Subject[] = ['PHYSICS', 'CHEMISTRY', 'MATHEMATICS'];
const VALID_TYPES: QuestionType[] = [
  'SINGLE_CORRECT',
  'MULTIPLE_CORRECT',
  'NUMERICAL',
  'INTEGER',
  'ASSERTION_REASON',
  'MATCH_THE_COLUMN',
  'COMPREHENSION',
  'OTHER',
];
const VALID_FORMATS: QuestionFormat[] = ['TEXT', 'IMAGE'];

function parseKeyValueLines(raw: string): Record<string, string> {
  const map: Record<string, string> = {};
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const colonIdx = trimmed.indexOf(':');
    if (colonIdx === -1) continue;
    const key = trimmed.slice(0, colonIdx).trim().toUpperCase();
    const val = trimmed.slice(colonIdx + 1).trim();
    map[key] = val;
  }
  return map;
}

/**
 * Extracts individual options like (A) Force / (B) Velocity from plain text question content.
 * Preserves the prompt text separately without altering mathematical values, units, or options.
 */
export function extractTextOptions(
  content: string,
  expectedLabels: string[],
): { promptText: string; optionItems: QuestionOption[] } {
  const trimmed = content.trim();
  if (!expectedLabels.length) {
    return { promptText: trimmed, optionItems: [] };
  }

  const normalizedLabels = expectedLabels.map((l) => l.trim().toUpperCase());
  const optionItems: QuestionOption[] = [];

  // Match lines starting with (A), A), A., or (1) corresponding to expected labels
  const escaped = normalizedLabels.map((l) => l.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const pattern = new RegExp(
    `(?:^|\\n)\\s*(?:\\((${escaped.join('|')})\\)|(${escaped.join('|')})[).])\\s+`,
    'g',
  );

  const matches: Array<{ label: string; start: number; contentStart: number }> = [];
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(trimmed)) !== null) {
    const label = (match[1] ?? match[2] ?? '').toUpperCase();
    matches.push({
      label,
      start: match.index,
      contentStart: match.index + match[0].length,
    });
  }

  if (matches.length >= 2) {
    const promptText = trimmed.slice(0, matches[0].start).trim();
    for (let i = 0; i < matches.length; i++) {
      const curr = matches[i];
      const next = matches[i + 1];
      const rawOptionText = next
        ? trimmed.slice(curr.contentStart, next.start)
        : trimmed.slice(curr.contentStart);
      optionItems.push({
        label: curr.label,
        text: rawOptionText.trim(),
      });
    }
    return { promptText, optionItems };
  }

  // Fallback: create interactive option controls with empty text if inline options weren't matched
  return {
    promptText: trimmed,
    optionItems: normalizedLabels.map((label) => ({ label, text: '' })),
  };
}

function emptySubjectCounts(): Record<Subject, number> {
  return { PHYSICS: 0, CHEMISTRY: 0, MATHEMATICS: 0 };
}

/**
 * Deterministic, rule-based parser for standardized FORMAT_VERSION 1.0 question documents.
 * Does not use AI, does not fabricate missing content, and reports all structural issues clearly.
 */
export function parseStandardizedDocument(
  rawText: string,
  fileName = 'uploaded-paper.pdf',
  source: 'demo' | 'upload' = 'upload',
): ParseSummary {
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];

  const text = rawText.replace(/\r\n/g, '\n');

  if (!text.trim()) {
    return {
      valid: false,
      metadata: null,
      totalParsedQuestions: 0,
      totalGroups: 0,
      subjectCounts: emptySubjectCounts(),
      typeCounts: {},
      answerKeyCount: 0,
      unknownAnswerCount: 0,
      hasAnswerKey: false,
      imageQuestionCount: 0,
      errors: [
        {
          severity: 'error',
          code: 'EMPTY_DOCUMENT',
          message: 'The uploaded document contains no readable text.',
        },
      ],
      warnings,
    };
  }

  if (!text.includes('[DOCUMENT_START]')) {
    errors.push({
      severity: 'error',
      code: 'MISSING_DOCUMENT_START',
      message: 'Missing required [DOCUMENT_START] marker.',
    });
  }
  if (!text.includes('[DOCUMENT_HEADER_END]')) {
    errors.push({
      severity: 'error',
      code: 'MISSING_HEADER_END',
      message: 'Missing required [DOCUMENT_HEADER_END] marker.',
    });
  }
  if (!text.includes('[DOCUMENT_END]')) {
    warnings.push({
      severity: 'warning',
      code: 'MISSING_DOCUMENT_END',
      message: 'Missing [DOCUMENT_END] marker at the end of the document.',
    });
  }

  let metadata: PaperMetadata | null = null;
  const headerMatch = text.match(/\[DOCUMENT_START\]([\s\S]*?)\[DOCUMENT_HEADER_END\]/);
  if (headerMatch) {
    const kv = parseKeyValueLines(headerMatch[1]);
    const formatVersion = kv['FORMAT_VERSION'] ?? '';
    const title = kv['TITLE'] ?? '';
    const totalRaw = kv['TOTAL_QUESTIONS'] ?? '';
    const declaredTotal = Number.parseInt(totalRaw, 10);

    if (formatVersion !== '1.0') {
      errors.push({
        severity: 'error',
        code: 'UNSUPPORTED_VERSION',
        message: `Unsupported FORMAT_VERSION "${formatVersion || 'missing'}". Only FORMAT_VERSION 1.0 is supported.`,
      });
    }
    if (!title) {
      warnings.push({
        severity: 'warning',
        code: 'MISSING_TITLE',
        message: 'Document TITLE is missing; filename will be used as fallback.',
      });
    }
    if (Number.isNaN(declaredTotal) || declaredTotal <= 0) {
      errors.push({
        severity: 'error',
        code: 'INVALID_TOTAL_QUESTIONS',
        message: `TOTAL_QUESTIONS must be a positive integer (received "${totalRaw || 'missing'}").`,
      });
    }

    metadata = {
      formatVersion: formatVersion || 'UNKNOWN',
      title: title || fileName.replace(/\.(pdf|txt)$/i, ''),
      declaredTotalQuestions: Number.isNaN(declaredTotal) ? 0 : declaredTotal,
    };
  }

  // Parse comprehension groups
  const groups: ComprehensionGroup[] = [];
  const groupIds = new Set<string>();
  const groupRegex = /\[GROUP_START\]([\s\S]*?)\[GROUP_END\]/g;
  let gMatch: RegExpExecArray | null;
  while ((gMatch = groupRegex.exec(text)) !== null) {
    const block = gMatch[1];
    const contentMatch = block.match(/\[CONTENT_START\]([\s\S]*?)\[CONTENT_END\]/);
    if (!contentMatch) {
      errors.push({
        severity: 'error',
        code: 'INCOMPLETE_GROUP_CONTENT',
        message: 'A [GROUP_START] block is missing [CONTENT_START] or [CONTENT_END].',
      });
      continue;
    }

    const metaSection = block.slice(0, block.indexOf('[CONTENT_START]'));
    const kv = parseKeyValueLines(metaSection);
    const groupId = kv['GROUP_ID']?.trim();
    const subjectRaw = (kv['SUBJECT'] ?? '').toUpperCase() as Subject;
    const chapter = kv['CHAPTER'] ?? 'General';
    const formatRaw = (kv['FORMAT'] ?? 'TEXT').toUpperCase() as QuestionFormat;
    const content = contentMatch[1].trim();

    if (!groupId || groupId === 'NONE') {
      errors.push({
        severity: 'error',
        code: 'INVALID_GROUP_ID',
        message: 'Comprehension group is missing a valid GROUP_ID.',
      });
      continue;
    }
    if (groupIds.has(groupId)) {
      errors.push({
        severity: 'error',
        code: 'DUPLICATE_GROUP_ID',
        message: `Duplicate GROUP_ID "${groupId}" found.`,
      });
      continue;
    }
    if (!VALID_SUBJECTS.includes(subjectRaw)) {
      errors.push({
        severity: 'error',
        code: 'INVALID_GROUP_SUBJECT',
        message: `Group "${groupId}" has invalid SUBJECT "${subjectRaw || 'missing'}".`,
      });
      continue;
    }
    if (!VALID_FORMATS.includes(formatRaw)) {
      errors.push({
        severity: 'error',
        code: 'INVALID_GROUP_FORMAT',
        message: `Group "${groupId}" has invalid FORMAT "${formatRaw}".`,
      });
      continue;
    }

    groupIds.add(groupId);
    groups.push({
      groupId,
      subject: subjectRaw,
      chapter,
      format: formatRaw,
      content,
    });
  }

  // Parse answer key block if present
  const answerKey: Record<string, string> = {};
  let hasAnswerKey = false;
  let unknownAnswerCount = 0;
  const answerKeyMatch = text.match(/\[ANSWER_KEY_START\]([\s\S]*?)\[ANSWER_KEY_END\]/);
  if (answerKeyMatch) {
    hasAnswerKey = true;
    for (const line of answerKeyMatch[1].split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const idx = trimmed.indexOf(':');
      if (idx === -1) {
        warnings.push({
          severity: 'warning',
          code: 'MALFORMED_ANSWER_LINE',
          message: `Ignored malformed answer key line: "${trimmed}".`,
        });
        continue;
      }
      const qId = trimmed.slice(0, idx).trim();
      const val = trimmed.slice(idx + 1).trim();
      if (!qId || !val) {
        warnings.push({
          severity: 'warning',
          code: 'INCOMPLETE_ANSWER_LINE',
          message: `Ignored incomplete answer key entry: "${trimmed}".`,
        });
        continue;
      }
      answerKey[qId] = val;
      if (val.toUpperCase() === 'UNKNOWN') {
        unknownAnswerCount++;
      }
    }
  } else if (text.includes('[ANSWER_KEY_START]')) {
    errors.push({
      severity: 'error',
      code: 'INCOMPLETE_ANSWER_KEY',
      message: 'Found [ANSWER_KEY_START] without matching [ANSWER_KEY_END].',
    });
  }

  // Check for unbalanced question markers
  const qStartCount = (text.match(/\[QUESTION_START\]/g) ?? []).length;
  const qEndCount = (text.match(/\[QUESTION_END\]/g) ?? []).length;
  if (qStartCount !== qEndCount) {
    errors.push({
      severity: 'error',
      code: 'UNBALANCED_QUESTION_MARKERS',
      message: `Unbalanced question markers: ${qStartCount} [QUESTION_START] vs ${qEndCount} [QUESTION_END].`,
    });
  }

  // Parse individual questions
  const questions: Question[] = [];
  const seenQuestionIds = new Set<string>();
  const subjectCounts = emptySubjectCounts();
  const typeCounts: Partial<Record<QuestionType, number>> = {};
  let imageQuestionCount = 0;

  const qRegex = /\[QUESTION_START\]([\s\S]*?)\[QUESTION_END\]/g;
  let qMatch: RegExpExecArray | null;
  while ((qMatch = qRegex.exec(text)) !== null) {
    const block = qMatch[1];
    const contentMatch = block.match(/\[CONTENT_START\]([\s\S]*?)\[CONTENT_END\]/);
    if (!contentMatch) {
      errors.push({
        severity: 'error',
        code: 'INCOMPLETE_QUESTION_CONTENT',
        message: 'A question block is missing [CONTENT_START] or [CONTENT_END].',
      });
      continue;
    }

    const metaSection = block.slice(0, block.indexOf('[CONTENT_START]'));
    const kv = parseKeyValueLines(metaSection);

    const id = kv['ID']?.trim();
    const subjectRaw = (kv['SUBJECT'] ?? '').toUpperCase() as Subject;
    const chapter = kv['CHAPTER']?.trim() || 'General';
    const typeRaw = (kv['TYPE'] ?? '').toUpperCase() as QuestionType;
    const formatRaw = (kv['FORMAT'] ?? '').toUpperCase() as QuestionFormat;
    const optionsRaw = kv['OPTIONS']?.trim() || 'NONE';
    const shuffleRaw = (kv['SHUFFLE_OPTIONS'] ?? 'NO').toUpperCase();
    const groupRaw = kv['GROUP_ID']?.trim() || 'NONE';
    const content = contentMatch[1].trim();

    if (!id) {
      errors.push({
        severity: 'error',
        code: 'MISSING_QUESTION_ID',
        message: 'A question block is missing its required ID field.',
      });
      continue;
    }
    if (seenQuestionIds.has(id)) {
      errors.push({
        severity: 'error',
        code: 'DUPLICATE_QUESTION_ID',
        message: `Duplicate question ID "${id}" detected.`,
        questionId: id,
      });
      continue;
    }
    seenQuestionIds.add(id);

    if (!VALID_SUBJECTS.includes(subjectRaw)) {
      errors.push({
        severity: 'error',
        code: 'INVALID_SUBJECT',
        message: `Question ${id}: unsupported SUBJECT "${subjectRaw || 'missing'}".`,
        questionId: id,
      });
      continue;
    }

    if (!VALID_TYPES.includes(typeRaw) || typeRaw === 'OTHER' || typeRaw === 'COMPREHENSION') {
      if (typeRaw === 'OTHER') {
        errors.push({
          severity: 'error',
          code: 'UNSUPPORTED_QUESTION_TYPE',
          message: `Question ${id}: TYPE "OTHER" cannot be mapped automatically to an interactive control.`,
          questionId: id,
        });
      } else if (typeRaw === 'COMPREHENSION') {
        errors.push({
          severity: 'error',
          code: 'INVALID_COMPREHENSION_TYPE',
          message: `Question ${id}: comprehension questions must retain their actual response TYPE (e.g. SINGLE_CORRECT) and link via GROUP_ID.`,
          questionId: id,
        });
      } else {
        errors.push({
          severity: 'error',
          code: 'INVALID_QUESTION_TYPE',
          message: `Question ${id}: invalid TYPE "${typeRaw || 'missing'}".`,
          questionId: id,
        });
      }
      continue;
    }

    if (!VALID_FORMATS.includes(formatRaw)) {
      errors.push({
        severity: 'error',
        code: 'INVALID_FORMAT',
        message: `Question ${id}: invalid FORMAT "${formatRaw || 'missing'}". Expected TEXT or IMAGE.`,
        questionId: id,
      });
      continue;
    }

    if (!content) {
      errors.push({
        severity: 'error',
        code: 'EMPTY_CONTENT',
        message: `Question ${id}: content between [CONTENT_START] and [CONTENT_END] is empty.`,
        questionId: id,
      });
      continue;
    }

    const groupId = groupRaw && groupRaw.toUpperCase() !== 'NONE' ? groupRaw : null;
    if (groupId && !groupIds.has(groupId)) {
      errors.push({
        severity: 'error',
        code: 'MISSING_GROUP_REFERENCE',
        message: `Question ${id}: references GROUP_ID "${groupId}" which is not defined in this document.`,
        questionId: id,
      });
      continue;
    }

    const options =
      optionsRaw.toUpperCase() === 'NONE'
        ? []
        : optionsRaw
            .split(',')
            .map((o) => o.trim().toUpperCase())
            .filter(Boolean);

    const requiresOptions =
      typeRaw === 'SINGLE_CORRECT' ||
      typeRaw === 'MULTIPLE_CORRECT' ||
      typeRaw === 'ASSERTION_REASON' ||
      typeRaw === 'MATCH_THE_COLUMN';

    if (requiresOptions && options.length < 2) {
      errors.push({
        severity: 'error',
        code: 'MISSING_OPTIONS',
        message: `Question ${id} (${typeRaw}) requires at least 2 options in OPTIONS metadata.`,
        questionId: id,
      });
      continue;
    }

    if (formatRaw === 'IMAGE') {
      imageQuestionCount++;
      warnings.push({
        severity: 'warning',
        code: 'IMAGE_EXTRACTION_BACKEND_REQUIRED',
        message: `Question ${id} is marked FORMAT: IMAGE. Embedded PDF images will be extracted by the FastAPI/PyMuPDF backend once connected.`,
        questionId: id,
      });
    }

    const { promptText, optionItems } =
      formatRaw === 'TEXT' && requiresOptions
        ? extractTextOptions(content, options)
        : {
            promptText: content,
            optionItems: options.map((label) => ({ label, text: '' })),
          };

    const question: Question = {
      id,
      subject: subjectRaw,
      chapter,
      type: typeRaw,
      format: formatRaw,
      options,
      optionItems,
      shuffleOptions: shuffleRaw === 'YES',
      groupId,
      content,
      promptText,
      answerKey: answerKey[id],
    };

    questions.push(question);
    subjectCounts[subjectRaw]++;
    typeCounts[typeRaw] = (typeCounts[typeRaw] ?? 0) + 1;
  }

  // Validate answer key references against parsed question IDs
  for (const qId of Object.keys(answerKey)) {
    if (!seenQuestionIds.has(qId)) {
      warnings.push({
        severity: 'warning',
        code: 'ORPHAN_ANSWER_KEY',
        message: `Answer key references unknown question ID "${qId}".`,
        questionId: qId,
      });
    }
  }

  // Verify declared TOTAL_QUESTIONS
  if (metadata && metadata.declaredTotalQuestions > 0 && questions.length !== metadata.declaredTotalQuestions) {
    errors.push({
      severity: 'error',
      code: 'QUESTION_COUNT_MISMATCH',
      message: `Header declares TOTAL_QUESTIONS: ${metadata.declaredTotalQuestions}, but ${questions.length} valid questions were parsed.`,
    });
  }

  if (questions.length === 0 && errors.length === 0) {
    errors.push({
      severity: 'error',
      code: 'NO_QUESTIONS_FOUND',
      message: 'No valid [QUESTION_START]...[QUESTION_END] blocks were found.',
    });
  }

  const valid = errors.length === 0 && metadata !== null;

  const summary: ParseSummary = {
    valid,
    metadata,
    totalParsedQuestions: questions.length,
    totalGroups: groups.length,
    subjectCounts,
    typeCounts,
    answerKeyCount: Object.keys(answerKey).length,
    unknownAnswerCount,
    hasAnswerKey,
    imageQuestionCount,
    errors,
    warnings,
  };

  if (valid && metadata) {
    summary.paper = {
      id: `paper-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      fileName,
      uploadedAt: new Date().toISOString(),
      metadata,
      questions,
      groups,
      answerKey,
      hasAnswerKey,
      subjectCounts,
      typeCounts,
      source,
    };
  }

  return summary;
}
