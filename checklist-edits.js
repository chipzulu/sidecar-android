import {checklistMarker,setChecklistState} from './shared/card-checklist.js';
import {tabletTextAllowed} from './shared/book-workflow.js';
import {workKey,readBookIdentity,bookIdentity} from './storage.js';

export function checklistSource(book,file) {
  const saved=JSON.parse(localStorage.getItem(workKey(book,'checklist',file.path))||'null');
  if(saved&&saved.base!==file.sha)throw Error('This card has changed. Review the book update before editing it again.');
  return saved?.text??new TextDecoder().decode(file.bytes);
}
export async function toggleChecklist(book,file,line,checked,expected) {
  if(!tabletTextAllowed(book))throw Error('This book allows annotations only.');
  await navigator.locks.request(workKey(book,'checklist',file.path),async()=>{
    if(await readBookIdentity(book.id)!==bookIdentity(book)||checklistSource(book,file)!==expected)
      throw Error('This card changed. Reopen it before checking this item.');
    const original=new TextDecoder().decode(file.bytes);
    const sourceLine=original.split(/\r\n|\r|\n/)[line];
    const parts=setChecklistState(expected,line,checked).split(/(\r\n|\r|\n)/);
    if(checklistMarker(sourceLine)?.checked===checked)parts[line*2]=sourceLine;
    const text=parts.join('');
    const key=workKey(book,'checklist',file.path);
    if(text===original)localStorage.removeItem(key);
    else localStorage.setItem(key,JSON.stringify({base:file.sha,text}));
  });
}
export function checklistBytes(file,text) {
  const bom=file.bytes[0]===0xef&&file.bytes[1]===0xbb&&file.bytes[2]===0xbf;
  return new TextEncoder().encode((bom?'\uFEFF':'')+text);
}
