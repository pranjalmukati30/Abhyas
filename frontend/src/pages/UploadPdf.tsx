import React, { useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { FileUp, FileText, Trash2, ChevronLeft, ChevronRight, Plus, ScanLine, CheckCircle2, Crop, X } from 'lucide-react';
import { useAbhyas } from '../context/AbhyasContext';
import { abhyasApi, errorMessage } from '../services/api';
import { SUBJECT_LABELS, SUBJECT_ORDER, QUESTION_TYPE_LABELS } from '../utils/examEngine';
import { matchKeyEntries, originalNumber } from '../utils/rawImport';
import type { CropQuestion, CropRegion, ImportDraft, KeyExtraction } from '../types/rawImport';
import type { QuestionType, Subject, UploadedPaper } from '../types/exam';

const input = 'w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111722] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500';
const btn = 'inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed';
const primary = 'inline-flex items-center justify-center gap-2 rounded-lg bg-[#345691] hover:bg-[#254375] px-4 py-2.5 text-white font-semibold text-sm disabled:opacity-50 disabled:cursor-not-allowed';
const box = 'abhyas-card rounded-2xl p-5 space-y-4';
const kinds: QuestionType[] = ['SINGLE_CORRECT','MULTIPLE_CORRECT','NUMERICAL','INTEGER','ASSERTION_REASON','MATCH_THE_COLUMN'];
const numeric = (type: QuestionType) => type === 'NUMERICAL' || type === 'INTEGER';
type Editable = CropQuestion & { id: string; answer: string };
let nextId = 0;
const newId = () => 'crop-' + (++nextId);
function subjectSelect(value: Subject, onChange: (s: Subject) => void) {
  return <select className={input} value={value} onChange={e => onChange(e.target.value as Subject)}>{SUBJECT_ORDER.map(s => <option key={s} value={s}>{SUBJECT_LABELS[s]}</option>)}</select>;
}
function FileButton({ children, accept, disabled, onFile }: {children: React.ReactNode; accept: string; disabled?: boolean; onFile: (file: File) => void}) {
  return <label className={btn + (disabled ? ' opacity-50 pointer-events-none' : ' cursor-pointer')}>{children}<input className="sr-only" type="file" accept={accept} disabled={disabled} onChange={e => {const f=e.target.files?.[0]; e.target.value=''; if(f) onFile(f);}} /></label>;
}
function Messages({messages}: {messages: string[]}) {
  return messages.length ? <div className="rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 px-3 py-3 text-xs max-h-40 overflow-y-auto space-y-1" role="status">{messages.map((m,i) => <p key={i}>{m}</p>)}</div> : null;
}
function applyKey(questions: Editable[], extraction: KeyExtraction) {
  const {proposals,warnings}=matchKeyEntries(questions,extraction.entries);
  const existing: string[]=[];
  const next=questions.map(q => {
    const answer=proposals[q.id];
    if (!answer) return q;
    if(q.answer && q.answer!==answer) {existing.push('Question '+q.number+': existing answer kept; review the difference ('+answer+').');return q;}
    return {...q,answer};
  });
  return {next, messages:[...extraction.warnings,...warnings,...existing]};
}

function ImportEditor({draft,defaultSubject,onSaved,onCancel}: {draft:ImportDraft;defaultSubject:Subject;onSaved:(paper:UploadedPaper)=>void;onCancel:()=>void}) {
  const [initial] = useState(() => applyKey(draft.questions.map(q=>({...q,id:newId(),answer:''})),draft));
  const [questions,setQuestions]=useState<Editable[]>(initial.next);
  const [messages,setMessages]=useState(initial.messages);
  const [title,setTitle]=useState(draft.fileName.replace(/\.pdf$/i,'').replace(/^[a-f0-9]{20,}[_#\s-]+/i,'').replace(/_/g,' ').trim() || 'Question paper');
  const [selected,setSelected]=useState(initial.next[0]?.id ?? '');
  const [page,setPage]=useState(initial.next[0]?.regions[0]?.page ?? 0);
  const [regionIndex,setRegionIndex]=useState(0);
  const [mode,setMode]=useState<'new'|'replace'|'append'|null>(null);
  const [draw,setDraw]=useState<CropRegion|null>(null);
  const start=useRef<{x:number;y:number}|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [showEditor,setShowEditor]=useState(initial.next.length===0);
  const [pageReady,setPageReady]=useState(false);
  const q=questions.find(x=>x.id===selected);
  const update=(changes:Partial<Editable>)=>{setQuestions(xs=>xs.map(x=>x.id===selected?{...x,...changes}:x));};
  const go=(p:number)=>{if(p!==page){setPageReady(false);setPage(p);}setDraw(null);};
  const select=(item:Editable)=>{setSelected(item.id);setMode(null);setRegionIndex(0);go(item.regions[0].page);};
  const point=(e:React.PointerEvent<HTMLDivElement>)=>{const r=e.currentTarget.getBoundingClientRect();return {x:Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),y:Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))};};
  const rectangle=(a:{x:number;y:number},b:{x:number;y:number}):CropRegion=>({page,x0:Math.min(a.x,b.x),y0:Math.min(a.y,b.y),x1:Math.max(a.x,b.x),y1:Math.max(a.y,b.y)});
  const complete=(e:React.PointerEvent<HTMLDivElement>)=>{
    if(!start.current||!mode)return;
    const r=rectangle(start.current,point(e));start.current=null;setDraw(null);
    if(r.x1-r.x0<.004||r.y1-r.y0<.004) return;
    if(mode==='new'){
      const nextNumber=1+Math.max(0,...questions.filter(x=>x.subject===defaultSubject).map(x=>Number.parseInt(x.number,10)||0));
      const item:Editable={id:newId(),number:String(nextNumber),subject:defaultSubject,type:'SINGLE_CORRECT',options:['A','B','C','D'],regions:[r],answer:''};
      setQuestions(xs=>[...xs,item]);setSelected(item.id);setRegionIndex(0);
    } else if(q && mode==='replace') {update({regions:q.regions.map((old,i)=>i===regionIndex?r:old)});}
    else if(q && mode==='append' && q.regions.length<6){update({regions:[...q.regions,r]});setRegionIndex(q.regions.length);}
    setMode(null);
  };
  const scan=async(file:File)=>{setBusy(true);setError('');try{const result=await abhyasApi.extractAnswerKey(file);const applied=applyKey(questions,result);setQuestions(applied.next);setMessages(applied.messages);}catch(e){setError(errorMessage(e));}finally{setBusy(false);}};
  const save=async()=>{if (!questions.length||!title.trim()||busy)return;setError('');setBusy(true);try{const paper=await abhyasApi.finishImport(draft.importId,title.trim(),questions.map(({id,...rest})=>rest));onSaved(paper);}catch(e){setError(errorMessage(e));}finally{setBusy(false);}};
  const rectStyle=(r:CropRegion)=>({left:r.x0*100+'%',top:r.y0*100+'%',width:(r.x1-r.x0)*100+'%',height:(r.y1-r.y0)*100+'%'});
  return <section className={box}>
    <div className="flex flex-wrap justify-between items-start gap-3"><div><h2 className="text-xl font-bold">PDF imported</h2><p className="text-xs text-slate-500 mt-1">All detected questions will be included in your test.</p></div><button className={btn} disabled={busy} onClick={onCancel}><X size={16}/> Cancel import</button></div>
    <label className="block space-y-1 text-sm font-medium">Paper title<input className={input} value={title} onChange={e=>setTitle(e.target.value)} maxLength={255}/></label>
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-4 space-y-3">
      <div className="flex flex-wrap gap-x-8 gap-y-2">
        <div><p className="text-xs text-slate-500">Questions detected</p><p className="text-2xl font-bold">{questions.length}</p></div>
        <div><p className="text-xs text-slate-500">Answers found</p><p className="text-2xl font-bold">{questions.filter(q=>q.answer.trim()&&q.answer!=='UNKNOWN').length} / {questions.length}</p></div>
      </div>
      {questions.some(q=>!q.answer.trim()||q.answer==='UNKNOWN')&&<div className="flex flex-wrap items-center gap-2"><FileButton accept="image/*,.pdf" disabled={busy} onFile={scan}><ScanLine size={16}/> Upload answer key image / PDF</FileButton><span className="text-xs text-slate-500">Optional — add missing answers now or later.</span></div>}
      {messages.length>0&&<details className="text-xs text-slate-500"><summary className="cursor-pointer">Import notes</summary><Messages messages={messages}/></details>}
    </div>
    {busy&&<p role="status" className="text-sm text-blue-600">Processing original PDF or answer-key file. Please wait…</p>}{error&&<p role="alert" className="text-sm text-red-600">{error}</p>}
    <div className="flex flex-wrap items-center gap-3">
      <button className={primary} disabled={busy||!questions.length||!title.trim()} onClick={save}>{busy?'Processing…':'Create test'}</button>
      <button className={btn} disabled={busy} onClick={()=>setShowEditor(x=>!x)}>{showEditor?'Hide adjustments':'Adjust questions (optional)'}</button>
    </div>
    {showEditor&&<fieldset disabled={busy} className="grid lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] gap-4 min-w-0 disabled:opacity-70">
      <div className="space-y-2 min-w-0">
        <div className="flex flex-wrap items-center gap-2"><button className={btn} onClick={()=>go(page-1)} disabled={page===0}><ChevronLeft size={16}/></button><span className="text-xs font-medium">Page {page+1} / {draft.pageCount}</span><button className={btn} onClick={()=>go(page+1)} disabled={page+1>=draft.pageCount}><ChevronRight size={16}/></button><input aria-label="Go to PDF page" type="number" min={1} max={draft.pageCount} value={page+1} onChange={e=>{const n=Number(e.target.value);if(n>=1&&n<=draft.pageCount)go(n-1);}} className="w-16 border rounded-lg px-1 py-2 text-sm bg-transparent"/><button className={btn} onClick={()=>setMode(mode==='new'?null:'new')}><Plus size={16}/> Add question</button></div>
        <div className="flex flex-wrap gap-2"><button className={btn} disabled={!q} onClick={()=>setMode('replace')}><Crop size={16}/> Redraw selected crop</button><button className={btn} disabled={!q||q.regions.length>=6} onClick={()=>setMode('append')}>Add continuation</button>{mode&&<button className={btn} onClick={()=>setMode(null)}>Cancel drawing</button>}</div>
        <p className="text-xs text-slate-500">{mode?'Drag a rectangle on the page to '+(mode==='new'?'add a question':mode==='replace'?'replace the selected crop':'append its continuation')+'.': 'Select a question from the list, or choose Add question to draw a new crop.'}</p>
        <div className="rounded-lg bg-slate-100 border border-slate-300 overflow-auto max-h-[760px]">
          <div className={`relative w-full ${mode?'cursor-crosshair touch-none':''}`} onPointerDown={e=>{if(!mode||!pageReady||e.button!==0)return; e.currentTarget.setPointerCapture(e.pointerId);start.current=point(e);setDraw(rectangle(start.current,start.current));}} onPointerMove={e=>{if(start.current)setDraw(rectangle(start.current,point(e)));}} onPointerUp={complete} onPointerCancel={()=>{start.current=null;setDraw(null);}}>
            <img key={page} src={abhyasApi.previewPageUrl(draft.importId,page)} alt={'PDF page '+(page+1)} draggable={false} onLoad={()=>setPageReady(true)} onError={()=>setError('Could not load PDF preview. Reload the import.')} className="w-full block select-none" />
            {pageReady&&questions.flatMap(item=>item.regions.map((r,i)=>r.page===page?<div key={item.id+'-'+i} style={rectStyle(r)} onClick={()=>{if(!mode){setSelected(item.id);setRegionIndex(i);}}} className={`absolute border-2 ${item.id===selected?'border-blue-600 bg-blue-500/10':'border-emerald-500 bg-emerald-500/5'} ${mode?'pointer-events-none':'cursor-pointer'}`}><span className="absolute top-0 left-0 bg-slate-900 text-white text-[10px] px-1">{item.number}</span></div>:null))}
            {draw&&<div style={rectStyle(draw)} className="absolute border-2 border-blue-600 bg-blue-500/15 pointer-events-none"/>}
          </div>
        </div>
      </div>
      <div className="space-y-3 min-w-0">
        <div className="max-h-52 overflow-y-auto border border-slate-200 dark:border-slate-700 rounded-lg divide-y divide-slate-200 dark:divide-slate-800">
          {questions.length===0&&<p className="p-3 text-sm text-slate-500">No crops yet. Use Add question.</p>}
          {questions.map(item=><button type="button" key={item.id} onClick={()=>select(item)} className={`w-full text-left px-3 py-2 flex justify-between gap-2 text-xs ${item.id===selected?'bg-blue-100 text-blue-900 dark:bg-blue-900/50 dark:text-blue-100':'hover:bg-slate-100 dark:hover:bg-slate-800'}`}><span className="font-semibold">Q{item.number} · {SUBJECT_LABELS[item.subject]}</span><span>{item.answer?'Key: '+item.answer:'No key'}</span></button>)}
        </div>
        {q&&<div className="space-y-3 rounded-xl border border-slate-200 dark:border-slate-700 p-3">
          <div className="flex justify-between items-center"><strong className="text-sm">Selected question</strong><button className="text-red-600 text-xs underline" onClick={()=>{const remaining=questions.filter(x=>x.id!==q.id);setQuestions(remaining);setSelected('');setMode(null);}}>Delete question</button></div>
          <div className="grid grid-cols-2 gap-2"><label className="text-xs font-medium">Original number<input className={input} value={q.number} onChange={e=>update({number:e.target.value,answer: e.target.value===q.number?q.answer:''})}/></label><label className="text-xs font-medium">Subject{subjectSelect(q.subject,subject=>{update({subject,answer:subject===q.subject?q.answer:''});})}</label></div>
          <label className="block text-xs font-medium">Question type<select className={input} value={q.type} onChange={e=>{const type=e.target.value as QuestionType;update({type,options:numeric(type)?[]:q.options.length?q.options:['A','B','C','D'],answer:''});}}>{kinds.map(k=><option key={k} value={k}>{QUESTION_TYPE_LABELS[k]}</option>)}</select></label>
          {!numeric(q.type)&&<label className="block text-xs font-medium">Printed option labels<select className={input} value={q.options.join(',')} onChange={e=>update({options:e.target.value.split(','),answer:''})}>{[['A','B','C','D'],['1','2','3','4'],['A','B'],['A','B','C'],['A','B','C','D','E'],['1','2','3','4','5'],...(q.options.length&&!['A,B,C,D','1,2,3,4','A,B','A,B,C','A,B,C,D,E','1,2,3,4,5'].includes(q.options.join(','))?[q.options]:[])].map(o=><option key={o.join(',')} value={o.join(',')}>{o.join(', ')}</option>)}</select></label>}
          <label className="block text-xs font-medium">Chapter (optional)<input className={input} value={q.chapter??''} onChange={e=>update({chapter:e.target.value})} placeholder="General"/></label>
          <label className="block text-xs font-medium">Passage group (optional)<input className={input} value={q.groupId??''} onChange={e=>update({groupId:e.target.value})} maxLength={40} placeholder="Same tag for related questions"/></label><label className="block text-xs font-medium">Correct answer (optional)<input className={input} value={q.answer} onChange={e=>update({answer:e.target.value})} placeholder={numeric(q.type)?'e.g. 12.5':q.type==='MULTIPLE_CORRECT'?'e.g. A,C':'e.g. '+q.options[0]}/></label>
          <div className="flex flex-wrap gap-2">{q.regions.map((r,i)=><div key={i} className={`flex items-center border rounded-lg text-xs ${regionIndex===i?'border-blue-600':''}`}><button className="p-2" onClick={()=>{setRegionIndex(i);go(r.page);setMode(null);}}>Crop {i+1} · P{r.page+1}</button>{q.regions.length>1&&<button aria-label={'Remove crop '+(i+1)} className="p-1 text-red-500" onClick={()=>{update({regions:q.regions.filter((_,j)=>i!==j)});setRegionIndex(0);}}><X size={14}/></button>}</div>)}</div>
          <p className="text-xs text-slate-500">For passage-based questions, add the passage as a crop and use the same group tag to keep related questions together. The printed answers remain in their original order.</p>
        </div>}
      </div>
    </fieldset>}
  </section>;
}
function SavedKeyEditor({paper,onClose}: {paper:UploadedPaper;onClose:()=>void}) {
  const {updateAnswerKey}=useAbhyas();
  const [values,setValues]=useState<Record<string,string>>({...paper.answerKey});
  const [messages,setMessages]=useState<string[]>([]);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const scan=async(request:()=>Promise<KeyExtraction>)=>{
    setBusy(true);setError('');
    try{
      const result=await request();
      const {proposals,warnings}=matchKeyEntries(paper.questions.map(q=>({...q,number:originalNumber(q.id)})),result.entries);
      const conflicts=Object.keys(proposals).filter(id=>values[id]&&values[id]!=='UNKNOWN'&&values[id]!==proposals[id]);
      setValues(v=>({...v,...Object.fromEntries(Object.entries(proposals).filter(([id])=>!conflicts.includes(id)))}));
      setMessages([Object.keys(proposals).length+' answer entries matched. Review and save.',...result.warnings,...warnings,...conflicts.map(id=>'Question '+id+': existing answer kept; extracted '+proposals[id]+'.')]);
    }catch(e){setError(errorMessage(e));}finally{setBusy(false);}
  };
  const save=async()=>{setBusy(true);setError('');try{const raw=paper.questions.filter(q=>(values[q.id]??'')!==(paper.answerKey[q.id]??'')).map(q=>q.id+': '+(values[q.id]?.trim()||'UNKNOWN')).join('\n');if(raw)await updateAnswerKey(paper.id,raw);onClose();}catch(e){setError(errorMessage(e));}finally{setBusy(false);}};
  return <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-4 space-y-3">
    <h3 className="font-semibold">Answer key</h3><p className="text-xs text-slate-500">Match the original printed question numbers, not the shuffled exam numbers. Blank means unknown; answers can be saved later.</p>
    <div className="flex flex-wrap gap-2"><button className={btn} disabled={busy} onClick={()=>scan(()=>abhyasApi.extractOriginalKey(paper.id))}><ScanLine size={16}/> Extract from original PDF</button><FileButton accept="image/*,.pdf" disabled={busy} onFile={f=>scan(()=>abhyasApi.extractAnswerKey(f))}><FileUp size={16}/> Upload key image / PDF</FileButton></div>
    <Messages messages={messages}/>{error&&<p className="text-red-600 text-sm" role="alert">{error}</p>}
    <div className="max-h-80 overflow-auto divide-y divide-slate-200 dark:divide-slate-700">
      {paper.questions.map(q=><label key={q.id} className="grid grid-cols-[1fr_110px] gap-3 items-center py-2 text-xs"><span><strong>{q.id}</strong> · {SUBJECT_LABELS[q.subject]}<span className="block text-slate-500">{QUESTION_TYPE_LABELS[q.type]} {q.options.join(', ')}</span></span><input disabled={busy} className={input} value={values[q.id]??''} onChange={e=>setValues(v=>({...v,[q.id]:e.target.value}))} placeholder="Unknown"/></label>)}
    </div><div className="flex gap-2"><button className={primary} disabled={busy} onClick={save}>{busy?'Processing…':'Save answer key'}</button><button className={btn} disabled={busy} onClick={onClose}>Cancel</button></div>
  </div>;
}

export const UploadPdf:React.FC=()=>{
  const {papers,addPaper,deletePaper}=useAbhyas();
  const navigate=useNavigate();
  const [subject,setSubject]=useState<Subject>('PHYSICS');
  const [draft,setDraft]=useState<ImportDraft|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [editing,setEditing]=useState<string|null>(null);
  const [legacy,setLegacy]=useState(false);
  const [legacyText,setLegacyText]=useState('');
  const fileRef=useRef<HTMLInputElement>(null);
  const process=async(file:File)=>{if(busy||draft)return;setBusy(true);setError('');setNotice('');try{setDraft(await abhyasApi.inspectPdf(file,subject));}catch(e){setError(errorMessage(e));}finally{setBusy(false);}};
  const legacyImport=async(file?:File)=>{setBusy(true);setError('');try{const result=await(file?abhyasApi.uploadPaperFile(file):abhyasApi.parsePaperText(legacyText));if(!result.valid||!result.paper)throw new Error(result.errors.map(x=>x.message).join('; ')||'Invalid structured document.');addPaper(result.paper);setNotice('Paper saved.');setLegacy(false);}catch(e){setError(errorMessage(e));}finally{setBusy(false);}};
  const cancel=async()=>{if(!draft)return;try{await abhyasApi.cancelImport(draft.importId);}catch{}setDraft(null);};
  return <div className="max-w-7xl mx-auto space-y-5">
    <div><h1 className="text-2xl font-bold">Upload question paper</h1><p className="text-sm text-slate-500 mt-1">Turn a regular coaching PDF into a practice test. No special PDF format required.</p></div>
    {error&&<p role="alert" className="text-sm text-red-600">{error}</p>}{notice&&<p role="status" className="text-sm text-emerald-600 flex gap-2"><CheckCircle2 size={18}/>{notice}</p>}
    {draft?<ImportEditor draft={draft} defaultSubject={subject} onCancel={cancel} onSaved={p=>{addPaper(p);setDraft(null);navigate('/create?paperId='+encodeURIComponent(p.id));}}/>:<section className={box}>
      <div className="max-w-xs"><label className="block text-sm font-medium mb-1">Default subject (if no subject heading is detected)</label>{subjectSelect(subject,setSubject)}</div>
      <div onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();const f=e.dataTransfer.files[0];if(f)void process(f);}} className="border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-xl p-8 text-center space-y-3">
        <FileUp size={36} className="mx-auto text-[#345691] dark:text-blue-300"/><h2 className="font-semibold">{busy?'Reading your PDF…':'Drop your question PDF here'}</h2><p className="text-xs text-slate-500">PDF up to 25 MB · 150 pages. Scanned pages may take longer.</p><input ref={fileRef} type="file" accept=".pdf,application/pdf" className="sr-only" onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void process(f);}}/><button disabled={busy} className={primary} onClick={()=>fileRef.current?.click()}>Choose PDF</button>
      </div>
      <button className="text-xs text-blue-600 dark:text-blue-300 hover:underline" onClick={()=>setLegacy(!legacy)}>Have an older Abhyas structured PDF or text file?</button>
      {legacy&&<div className="space-y-2"><FileButton accept=".pdf,.txt" disabled={busy} onFile={legacyImport}><FileText size={16}/> Import legacy file</FileButton><textarea className={input} rows={4} value={legacyText} onChange={e=>setLegacyText(e.target.value)} placeholder="Paste existing Abhyas FORMAT_VERSION 1.0 text…"/><button className={btn} disabled={busy||!legacyText.trim()} onClick={()=>legacyImport()}>Import structured text</button></div>}
    </section>}
    <section className={box}><h2 className="font-bold text-lg">Saved papers</h2>{papers.length===0&&<p className="text-sm text-slate-500">No papers uploaded yet.</p>}
      {papers.map(p=><article key={p.id} className="border border-slate-200 dark:border-slate-700 rounded-xl p-4 space-y-3"><div className="flex flex-wrap justify-between items-center gap-3"><div className="min-w-0"><h3 className="font-semibold break-words">{p.metadata.title}</h3><p className="text-xs text-slate-500">{p.questions.length} questions · {p.questions.filter(q=>q.answerKey&&q.answerKey!=='UNKNOWN').length} answers · {p.fileName}</p></div><div className="flex flex-wrap gap-2"><button className={btn} onClick={()=>setEditing(editing===p.id?null:p.id)}>Add / update answer key</button><button className={primary} onClick={()=>navigate('/create?paperId='+encodeURIComponent(p.id))}>Create test</button><button className={btn} aria-label={'Delete '+p.metadata.title} onClick={()=>deletePaper(p.id)}><Trash2 size={16}/></button></div></div>{editing===p.id&&<SavedKeyEditor key={p.id} paper={p} onClose={()=>setEditing(null)}/>}</article>)}
    </section>
  </div>;
};
