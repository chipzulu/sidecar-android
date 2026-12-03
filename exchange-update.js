import {collectTabletFiles} from './peer-send.js';
import {draftBlockPath} from './legacy-drafts.js';
import {noteFilename,decodeNote} from './shared/annotation-brush.js';
import {inkSvg} from './shared/annotation-ink.js';
import {decodeHtmlBytes} from './shared/file-text.js';
import {workKey,readBook,exchangeEntry,importExchangeBook,stageExchangeUpdate,stagedExchangeUpdate} from './storage.js';

function localState(book){
 const result=new Map();
 for(const kind of ['draft','checklist']){
   const prefix=workKey(book,kind);
   for(const key of Object.keys(localStorage))if(key.startsWith(prefix)){
     const path=key.slice(prefix.length);
     result.set(path,{kind,detail:path,raw:localStorage.getItem(key)});
   }
 }
 for(const [kind,pathFor] of [['highlights',id=>'Book/Notes/'+noteFilename(id)],['converted-drafts',draftBlockPath]]){
   const rows=JSON.parse(localStorage.getItem(workKey(book,kind))||'{}');
   for(const [id,row] of Object.entries(rows)){
     if(kind==='converted-drafts'||row.dirty&&!row.discarded)result.set(pathFor(id),{kind,id,raw:JSON.stringify(row)});
   }
 }
 return result;
}
function sameState(first,second){
 return first.size===second.size&&[...first].every(([path,entry])=>second.get(path)?.raw===entry.raw);
}
const filesByPath=files=>new Map(files.map(file=>[file.path,file]));
async function updatePlan(previous,incoming){
 const entries=localState(previous),captured=await collectTabletFiles(previous);
 const original=filesByPath(previous.files),tablet=filesByPath(captured.files),pc=filesByPath(incoming.files);
 const remove=new Set(),conflicts=new Set();
 for(const path of entries.keys()){
   const local=tablet.get(path)?.sha,remote=pc.get(path)?.sha,base=original.get(path)?.sha;
   if(local===remote||local===base)remove.add(path);
   else if(remote!==base)conflicts.add(path);
 }
 // The inline anchor and its note file must travel together.
 for(const note of captured.notes.values()){
   const file='Book/Notes/'+noteFilename(note.id);
   if(conflicts.has(note.path)||conflicts.has(file))for(const path of [note.path,file]){
     if(entries.has(path)&&tablet.get(path)?.sha!==pc.get(path)?.sha)conflicts.add(path);
   }
 }
 const cleanup=paths=>{
   const result=[],groups=new Map();
   for(const path of paths){
     const entry=entries.get(path);
     if(!entry.id){result.push(entry);continue;}
     if(!groups.has(entry.kind))groups.set(entry.kind,[]);
     groups.get(entry.kind).push([entry.id,entry.raw]);
   }
   // Reload cached note details from an incoming change or deletion.
   const notes=JSON.parse(localStorage.getItem(workKey(previous,'highlights'))||'{}');
   for(const [id,row] of Object.entries(notes)){
     if(row.dirty||row.discarded||!row.note)continue;
     const parents=['Book/Notes/'+noteFilename(id),row.note.path];
     if(parents.some(path=>original.get(path)?.sha!==pc.get(path)?.sha)){
       if(!groups.has('highlights'))groups.set('highlights',[]);
       groups.get('highlights').push([id,JSON.stringify(row)]);
     }
   }
   for(const [kind,items] of groups)result.push({kind,items});
   return result;
 };
 return {conflicts:[...conflicts].sort(),tablet,pc,apply:({includeConflicts=false,activate=false,expectedPending}={})=>importExchangeBook(incoming,{
   previous,activate,source:incoming.receivedFrom,cleanup:cleanup(includeConflicts?new Set([...remove,...conflicts]):remove),
   expectedPending,unchanged:()=>sameState(entries,localState(previous))
 })};
}
export async function receiveExchange(copy,{source='file',activate=false,confirmUpdate}={}){
 const entry=await exchangeEntry(copy.exchangeId);
 if(!entry||entry.exchangeRevision===copy.exchangeRevision)return importExchangeBook(copy,{source,activate});
 if(confirmUpdate&&!confirmUpdate())return {cancelled:true};
 const previous=await readBook(entry.id);copy.receivedFrom=source;
 const plan=await updatePlan(previous,copy);
 if(plan.conflicts.length){
   await stageExchangeUpdate(previous,copy,source);
   return {pending:true,book:previous};
 }
 return plan.apply({activate});
}

function preview(file){
 const section=document.createElement('div');
 if(!file){section.textContent='File removed';return section;}
 if(/\.html?$/i.test(file.path)){
   const template=document.createElement('template');template.innerHTML=decodeHtmlBytes(file.bytes);
   template.content.querySelectorAll('template,style,script').forEach(node=>node.remove());
   for(const p of template.content.querySelectorAll('p'))p.append('\n');
   section.textContent=template.content.textContent;
 }else{
   const text=new TextDecoder().decode(file.bytes);
   const note=file.path.startsWith('Book/Notes/Highlight ')?decodeNote(text):null;
   section.textContent=note?[note.quote,note.body].filter(Boolean).join('\n'):text;
   if(note?.ink)section.append(inkSvg(note.ink));
 }
 return section;
}
function reviewChoices(plan){
 return new Promise(resolve=>{
   const dialog=document.createElement('dialog');dialog.className='annotation-conflict';dialog.setAttribute('aria-label','Review book update');
   const heading=document.createElement('h2');heading.textContent='Review book update';
   const intro=document.createElement('p');intro.textContent='Both the tablet and the incoming book changed these passages. Open a file to compare. You can keep writing on this copy and send your edits to the PC for review.';
   dialog.append(heading,intro);
   for(const path of plan.conflicts){
     const details=document.createElement('details'),summary=document.createElement('summary');summary.textContent=path.slice(5);
     const columns=document.createElement('div');columns.className='conflict-previews';
     for(const [label,file] of [['Tablet',plan.tablet.get(path)],['Incoming book',plan.pc.get(path)]]){
       const section=document.createElement('section'),title=document.createElement('h3');title.textContent=label;
       section.append(title,preview(file));columns.append(section);
     }
     details.append(summary,columns);dialog.append(details);
   }
   const keep=document.createElement('button'),use=document.createElement('button');
   keep.textContent='Keep tablet copy';use.textContent='Use incoming versions…';
   let useIncoming=false;
   keep.onclick=()=>dialog.close();use.onclick=()=>{
     if(confirm('Replace the tablet edits in the listed files with the incoming versions? Other local edits and your Writer scratchpad are kept.')){useIncoming=true;dialog.close();}
   };
   dialog.onclose=()=>{dialog.remove();resolve(useIncoming);};
   dialog.append(keep,use);document.body.append(dialog);dialog.showModal();keep.focus();
 });
}
export async function reviewExchange(id){
 const pending=await stagedExchangeUpdate(id);if(!pending)throw Error('This update is no longer waiting for review.');
 const previous=await readBook(id);if(!previous)throw Error('This book is no longer on the shelf.');
 pending.book.receivedFrom=pending.source;
 const plan=await updatePlan(previous,pending.book);
 if(plan.conflicts.length&&!await reviewChoices(plan))return null;
 const latest=await stagedExchangeUpdate(id);
 if(latest?.book.exchangeRevision!==pending.book.exchangeRevision)throw Error('Another edition arrived. Open Review incoming update again.');
 return plan.apply({includeConflicts:true,expectedPending:pending.book.exchangeRevision});
}

export async function exchangeChanges(book,receipt){
 const captured=await collectTabletFiles(book),base=filesByPath(book.files);
 const previous=receipt?.revision===book.exchangeRevision?receipt.files||{}:{};
 const changed=captured.files.filter(f=>base.get(f.path)?.sha!==f.sha || (Object.hasOwn(previous,f.path)&&previous[f.path]!==f.sha));
 return {captured,changed,since:changed.filter(f=>previous[f.path]!==f.sha)};
}
