import test from 'node:test';
import assert from 'node:assert/strict';
import { parseStandardizedDocument } from './pdfParser';
import { SAMPLE_FORMAT_V1_TEXT } from '../data/samplePapers';

test('parses valid FORMAT_VERSION 1.0 document with groups and answer key', () => {
  const result = parseStandardizedDocument(SAMPLE_FORMAT_V1_TEXT, 'sample.txt');
  assert.equal(result.valid, true);
  assert.equal(result.errors.length, 0);
  assert.equal(result.totalParsedQuestions, 6);
  assert.equal(result.totalGroups, 1);
  assert.equal(result.subjectCounts.PHYSICS, 2);
  assert.equal(result.subjectCounts.CHEMISTRY, 2);
  assert.equal(result.subjectCounts.MATHEMATICS, 2);
  assert.equal(result.hasAnswerKey, true);
  assert.equal(result.answerKeyCount, 6);
  assert.ok(result.paper);
  assert.equal(result.paper.questions[0].optionItems.length, 4);
});

test('rejects unsupported FORMAT_VERSION', () => {
  const bad = SAMPLE_FORMAT_V1_TEXT.replace('FORMAT_VERSION: 1.0', 'FORMAT_VERSION: 2.0');
  const result = parseStandardizedDocument(bad, 'bad.txt');
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((e) => e.code === 'UNSUPPORTED_VERSION'));
});

test('rejects question count mismatch', () => {
  const bad = SAMPLE_FORMAT_V1_TEXT.replace('TOTAL_QUESTIONS: 6', 'TOTAL_QUESTIONS: 10');
  const result = parseStandardizedDocument(bad, 'mismatch.txt');
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((e) => e.code === 'QUESTION_COUNT_MISMATCH'));
});

test('rejects missing GROUP_ID reference', () => {
  const bad = SAMPLE_FORMAT_V1_TEXT.replace('GROUP_ID: G101', 'GROUP_ID: G999');
  const result = parseStandardizedDocument(bad, 'badgroup.txt');
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((e) => e.code === 'MISSING_GROUP_REFERENCE' || e.code === 'QUESTION_COUNT_MISMATCH'));
});

test('flags FORMAT: IMAGE questions with backend PyMuPDF warning', () => {
  const doc = `[DOCUMENT_START]
FORMAT_VERSION: 1.0
TITLE: Image Test
TOTAL_QUESTIONS: 1
[DOCUMENT_HEADER_END]

[QUESTION_START]
ID: Q001
SUBJECT: PHYSICS
CHAPTER: Optics
TYPE: SINGLE_CORRECT
FORMAT: IMAGE
OPTIONS: A,B,C,D
SHUFFLE_OPTIONS: NO
GROUP_ID: NONE
[CONTENT_START]
Embedded diagram placeholder
[CONTENT_END]
[QUESTION_END]

[DOCUMENT_END]`;
  const result = parseStandardizedDocument(doc, 'img.txt');
  assert.equal(result.valid, true);
  assert.equal(result.imageQuestionCount, 1);
  assert.ok(result.warnings.some((w) => w.code === 'IMAGE_EXTRACTION_BACKEND_REQUIRED'));
});

test('rejects empty document and reports error', () => {
  const result = parseStandardizedDocument('   ', 'empty.txt');
  assert.equal(result.valid, false);
  assert.equal(result.errors[0].code, 'EMPTY_DOCUMENT');
});
