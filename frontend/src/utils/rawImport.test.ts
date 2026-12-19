import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchKeyEntries } from './rawImport';
import { recommendedDuration } from './examEngine';
import type { Subject, QuestionType } from '../types/exam';
const target=(id:string,number:string,subject:Subject='PHYSICS',type:QuestionType='SINGLE_CORRECT',options=['A','B','C','D'])=>({id,number,subject,type,options});
test('duration follows JEE Main pace and existing validation bounds',()=>{
  assert.deepEqual([1,10,25,50,75,150,200].map(recommendedDuration),[2,24,60,120,180,360,360]);
});
test('key maps original IDs, including leading zeros, without changing printed labels',()=>{
  const result=matchKeyEntries([target('Q001','001'),target('2','2','PHYSICS','SINGLE_CORRECT',['1','2','3','4'])],[{number:'1',subject:null,answer:'B'},{number:'2',subject:null,answer:'3'}]);
  assert.deepEqual(result.proposals,{Q001:'B','2':'3'});
});
test('repeated numbers require explicit subject; mismatched or conflicting keys are not guessed',()=>{
  const targets=[target('P1','1'),target('C1','1','CHEMISTRY'),target('2','2')];
  const result=matchKeyEntries(targets,[{number:'1',subject:null,answer:'A'},{number:'1',subject:'CHEMISTRY',answer:'D'},{number:'2',subject:null,answer:'A'},{number:'2',subject:null,answer:'B'}]);
  assert.deepEqual(result.proposals,{C1:'D'});assert.equal(result.warnings.length,2);
});
