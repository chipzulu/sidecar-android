import {mountSelectionCopy} from './selection-copy.js';
import {captureManuscriptTarget,pasteManuscriptTarget} from './manuscript-target.js';
import {readingCaret} from './manuscript-position.js';
import {capturePassage,restorePassage,indexPassages,revealMatch,mountPassageFinder} from './passage-navigation.js';
import {targetAtCaret} from './annotation-gestures.js';
import {insertManuscriptDialog,assimilateManuscriptDraft,manuscriptDraft,updateManuscriptDraft} from './manuscript-insert.js';
import {mountWriterInk} from './writer-ink.js';
import {mountWriterWorkspace} from './writer-workspace.js';
import {allBlocks} from './legacy-drafts.js';
import {tabletTextAllowed} from './shared/book-workflow.js';
import {publishPeerChanges,reconcilePublished,receivePeerBook} from './peer-send.js';
import {pressureSensitivity} from './pressure.js';
import {mountLibrary} from './library-view.js';
import {mountReaderToolbar} from './reader-toolbar.js';
import {enableBookInbox,sendPairedReturn} from './book-inbox.js';
import {saveReturnFile} from './save-return.js';
import {zipFiles} from './shared/stored-zip.js';
import {receiveExchange,reviewExchange,exchangeChanges} from './exchange-update.js';
import {annotationPaths} from './shared/annotation-transfer.js';
import {sharedBase} from './shared/peer-state.js';
import {packReturn,unpackBook} from './shared/book-exchange.js';
import {exchangeEntry,recordExchangeReturn} from './storage.js';
import {blobSha,readerClient,repositoryName} from './api.js';
import {bookModel,chapterHeadingParts,sceneHeadingParts} from './model.js';
import {readBook,saveBook,bookIdentity,readBookIdentity,removeBook,clearBookWork,workKey,libraryReady,lastConnection,listConnections,findBook,markBookSent,selectBook,relinkBook,recordRemoteCheck,clearWriterDraft} from './storage.js';
import {inlineFragment,sceneNotes,colourMarks} from './inline-notes.js';
import {convertItalicMarkers} from './shared/italic-markers.js';
import {keepMarker} from './shared/keep-together.js';
import {fitLayout} from './layout.js';
import {paginate} from './pages.js';
import {mountCards} from './cards.js';
import {mountCredentials} from './credentials-ui.js';
import {readDraft} from './writing.js';
import {mountHighlights} from './highlights.js';
try{await libraryReady;}catch(error){document.getElementById("status").textContent=error.message;throw error;}
const $=id=>document.getElementById(id);
mountReaderToolbar(document.querySelector('header'));
let libraryMode=true,libraryView,menuBook=null,configBook=null;
let snapshot=null,model=null,index=-1,coverUrl='',busy=false,credentialBusy=false,client=null,clientKey='',abort=null,disposeCards=()=>{},selectedScene=null,renderRevision=0,rendering=false, replacing=false;
function message(text,error=false){$('updates-status').textContent=text;if(libraryMode){$('library-error').textContent=text;$('library-error').classList.toggle('error',error);}$('status').textContent=text;$('status').classList.toggle('error',error);}
const highlights=mountHighlights({reader:$('reader'),viewport:$('manuscript-scroll'),status:message,beforeMenu:()=>writerInk.pause(),canEditScene:()=>tabletTextAllowed(snapshot),onEditScene:editManuscriptSelection,onKeyboardInput:keyboardInput,onQuickEdit:quickEdit,onDraftAction:draftAction,onFind:openFind,onLocateNote:locateNote,onWriting:()=>{if(!writerInk.pause())return false;if(dock)setOpen(dock,false);}});
function preference(key,value){try{if(value===undefined)return localStorage.getItem('sidecar-reader:'+key);localStorage.setItem('sidecar-reader:'+key,value);}catch{/* Reading remains usable without preferences. */}}
function readingPlace(){
 const scroller=$('manuscript-scroll');
 return {scope:index===-2?'novel':selectedScene?'scene':index===-1?'cover':'chapter',chapter:model.chapters[index]?.key??null,scene:selectedScene,y:scroller.scrollTop,anchor:capturePassage($('reader'),scroller)};
}
function remember(){if(snapshot&&!libraryMode&&!rendering&&!replacing)localStorage.setItem(workKey(snapshot,'position'),JSON.stringify(readingPlace()));}
function restorePlace(saved){
 const scroller=$('manuscript-scroll');
 if(!restorePassage($('reader'),scroller,saved.anchor))scroller.scrollTop=Number(saved.y)||0;
 pageStatus();remember();
}
let pageWidth=Math.max(280,Number(preference('page-width'))||740),pageLines=Math.max(15,Math.min(60,Number(preference('page-lines'))||28)),cardMode=preference('card-layout')||'none',dock='';
let layoutTimer,lastPageWidth=0,writerAnchor=null,writerTransition=false;
const writer=mountWriterWorkspace({container:document.querySelector('.layout'),preference,
 preferredPageWidth:()=>pageWidth,
 canSwitch:()=>!busy&&!credentialBusy&&!writerTransition&&!writerInk.activeStroke()&&!document.querySelector('dialog[open],.ink-note.editing,.paste-destination'),
 parkPen:()=>writerInk.park(),resumePen:tool=>writerInk.resume(tool),
 canChange:()=>!libraryMode&&!busy&&!credentialBusy&&!rendering&&!writerInk.activeStroke()&&highlights.beforeRender(),beforeChange:()=>writerInk.pause(),
 onChange:()=>{if(dock)setOpen(dock,false);else layout();$('ui-mode').value=writer.active()?'writer':'reader';}
});
const writerInk=mountWriterInk({status:message,onSelection:(text,rect)=>selectionCopy.show(text,rect),beforeWriting:()=>highlights.beforeRender(),
 chooseDestination:choosePasteDestination,
 targetChanged:edit=>model.chapters.flatMap(c=>c.scenes).find(s=>s.path===edit.path)?.html!==edit.before,
 onApplyDraft:async edit=>{
 const scene=model.chapters.flatMap(c=>c.scenes).find(s=>s.path===edit.path);
 if(edit.kind==='range')pasteManuscriptTarget(snapshot,scene,edit,edit.text);else updateManuscriptDraft(snapshot,scene,edit,edit.text);
 highlights.sceneEdited(scene);repaginate();
}});
const selectionCopy=mountSelectionCopy({reader:$('reader'),onManuscriptSelection:highlights.selectionMenu,onFind:openFind,status:message});
$('ui-mode').onchange=async()=>{
 const value=$('ui-mode').value==='writer';
 if(writerTransition||libraryMode||busy||credentialBusy||rendering){$('ui-mode').value=writer.active()?'writer':'reader';return;}
 writerTransition=true;controls();
 try{
  if(!value&&!await writerInk.close())return;
  if(!writer.setActive(value))return;
  if(value)await writerInk.open(snapshot);
 }catch(e){message(e.message,true);}
 finally{writerTransition=false;$('ui-mode').value=writer.active()?'writer':'reader';controls();}
};
function captureWriterAnchor(){
 if(writerAnchor||rendering)return;
 writerAnchor=capturePassage($('reader'),$('manuscript-scroll'));
}
function restoreWriterAnchor(){
 if(!writerAnchor)return false;
 const anchor=writerAnchor;writerAnchor=null;
 return restorePassage($('reader'),$('manuscript-scroll'),anchor);
}
function repaginate(){if(!model||index===-1)return;captureWriterAnchor();return render(index,selectedScene,false,true);}
function layout(){
  const headerBottom=document.querySelector('header').getBoundingClientRect().bottom;
  $('connection').style.top=(headerBottom+8)+'px';$('updates-panel').style.top=(headerBottom+8)+'px';
  $('connection').style.maxHeight=Math.max(80,innerHeight-headerBottom-20)+'px';
  if(libraryMode)return;
  const available=document.querySelector('.layout').clientWidth;
  const writing=writer.active(),area=writing?writer.measure():null;
  const fit=writing?{page:Math.max(1,Math.min(pageWidth,area.width-32)),left:0,right:0,dock:0,overlay:Boolean(dock)}:fitLayout(available,pageWidth,cardMode,Boolean(dock));
  if(lastPageWidth&&lastPageWidth!==fit.page)captureWriterAnchor();
  const scroll=$('manuscript-scroll');
  if(writing){scroll.style.left=area.left+'px';scroll.style.width=area.width+'px';}else{scroll.style.removeProperty('left');scroll.style.removeProperty('width');}
  $('page-width').disabled=writing;$('card-layout').disabled=writing;

  document.documentElement.style.setProperty('--page-width',fit.page+'px');
  for(const [id,width] of [['left-cards',fit.left],['right-cards',fit.right]]){$(id).hidden=!width;$(id).style.width=width+'px';}
  const edge=(available-fit.page-32)/2;
  $('left-cards').style.left=Math.max(0,edge-fit.left)+'px';$('right-cards').style.left=(available-edge)+'px';
  $('right-panel').hidden=!dock;$('right-panel').classList.toggle('overlay',fit.overlay);$('right-panel').style.width=(fit.dock||Math.min(280,available))+'px';
  $('page-width').max=Math.floor(Math.max(1,available-32));$('page-width').value=Math.round(fit.page);$('page-width').min=Math.min(280,fit.page);
  $('width-feedback').textContent='Page width: '+Math.round(fit.page)+' px';
  $('width-handle').hidden=writing||dock!=='configuration';
  requestAnimationFrame(()=>{$('width-handle').style.left=(Math.max(0,$('reader').getBoundingClientRect().left-16))+'px';});
  $('layout-note').textContent=writing?'Writer mode: drag the shared panel edges. Normal page width and card settings are kept.':(cardMode!=='none'&&!fit.left?'Cards hidden: there is no usable space beside this page. ':cardMode==='both'&&!fit.right?'Right cards hidden at this width. ':'')+(fit.overlay?'The right panel overlays the page at this width.':'');
  if(lastPageWidth!==fit.page){lastPageWidth=fit.page;clearTimeout(layoutTimer);layoutTimer=setTimeout(repaginate,100);}
}
function setOpen(id,open){if(id==='outline'||id==='configuration'){dock=open?id:'';$('close-panel').hidden=dock==='configuration';for(const name of ['outline','configuration']){$(name).hidden=dock!==name;$(name+'-toggle').setAttribute('aria-expanded',String(dock===name));}layout();return;}$(id).hidden=!open;if(id!=='connection')$(id+'-toggle').setAttribute('aria-expanded',String(open));layout();}
$('connection-toggle').onclick=()=>{if(busy||credentialBusy)return;const panel=$('updates-panel');panel.hidden=!panel.hidden;if(!panel.hidden&&snapshot){const drafts=Object.keys(localStorage).filter(k=>k.startsWith('sidecar-book:'+snapshot.id+':draft:')).length;$('peer-status').textContent=snapshot.exchangeId?returnHint():(snapshot.syncBase?'Shared base: '+snapshot.syncBase.commit.slice(0,8):'Shared base unknown')+' · '+drafts+' local scene draft(s), including inline annotations. '+(tabletTextAllowed(snapshot)?'Scene text, annotations and checklist changes are sent together.':'Annotation-only book. Prose drafts remain local.');}$('connection-toggle').setAttribute('aria-expanded',String(!panel.hidden));};
$('outline-toggle').onclick=()=>setOpen('outline',$('outline').hidden);
$('configuration-toggle').onclick=()=>setOpen('configuration',$('configuration').hidden);$('close-panel').onclick=()=>setOpen(dock,false);
// Closing a panel never consumes the outside action or changes note-edit state.
document.addEventListener('click',event=>{
 const target=event.target;
 if(!target.closest('#updates-panel,#connection-toggle,dialog')){$('updates-panel').hidden=true;$('connection-toggle').setAttribute('aria-expanded','false');}
 if(dock&&!target.closest('#right-panel,#outline-toggle,#configuration-toggle,#width-handle,dialog'))setOpen(dock,false);
 if(!$('connection').hidden&&!target.closest('#connection,#connection-toggle,dialog'))setOpen('connection',false);
},true);
document.addEventListener('keydown',event=>{
 if(event.key==='Escape'&&!document.querySelector('dialog[open]')){$('updates-panel').hidden=true;$('connection-toggle').setAttribute('aria-expanded','false');if(dock)setOpen(dock,false);if(!$('connection').hidden)setOpen('connection',false);}
});

for(const [id,defaultOn] of [['pen-pressure',false],['writing-lift',true],['writing-left',false]]){
  $(id).checked=preference(id)==null?defaultOn:preference(id)==='true';
  $(id).onchange=()=>preference(id,String($(id).checked));
}
const sensitivityControl=$('pressure-sensitivity');sensitivityControl.value=pressureSensitivity(preference('pressure-sensitivity'));
function sensitivityLabel(){const value=Number(sensitivityControl.value);$('pressure-sensitivity-value').textContent=value.toFixed(1)+'×';sensitivityControl.setAttribute('aria-valuetext',value.toFixed(1)+' times sensitivity');}
sensitivityLabel();sensitivityControl.oninput=()=>{preference('pressure-sensitivity',sensitivityControl.value);sensitivityLabel();};
$('pen-width').value=['2.5','4','6'].includes(preference('pen-width'))?preference('pen-width'):'2.5';
$('pen-width').onchange=()=>preference('pen-width',$('pen-width').value);
$('page-lines').value=pageLines;$('card-layout').value=cardMode;
$('page-lines').onchange=()=>{pageLines=Math.max(15,Math.min(60,Number($('page-lines').value)||28));$('page-lines').value=pageLines;preference('page-lines',String(pageLines));repaginate();};
function resizePage(value){pageWidth=Math.max(Math.min(280,document.querySelector('.layout').clientWidth-32),Math.min(value,document.querySelector('.layout').clientWidth-32));preference('page-width',String(pageWidth));layout();}
$('page-width').onchange=()=>resizePage(Number($('page-width').value)||740);
$('card-layout').onchange=()=>{cardMode=$('card-layout').value;preference('card-layout',cardMode);layout();};
$('width-handle').onpointerdown=event=>{
 if(event.button!==0)return;
 event.preventDefault();const x=event.clientX,start=$('reader').clientWidth,handle=event.currentTarget;
 handle.setPointerCapture(event.pointerId);
 document.body.classList.add('resizing-page');$('width-feedback').hidden=false;
 handle.onpointermove=e=>resizePage(start-(e.clientX-x)*2);
 const finish=()=>{handle.onpointermove=null;document.body.classList.remove('resizing-page');$('width-feedback').hidden=true;};
 handle.onpointerup=handle.onpointercancel=handle.onlostpointercapture=finish;
};
$('width-handle').onkeydown=e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();resizePage(Number($('page-width').value)+(e.key==='ArrowLeft'?-10:10));}};
new ResizeObserver(layout).observe(document.querySelector('.layout'));
function element(tag,text,className){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(className)e.className=className;return e;}
function chapterSource(chapter,scenePath){
    const heading=chapterHeadingParts(chapter.key),source=element('div');
    if(!scenePath&&heading.title)source.append(element('h1',heading.title,'chapter-title'));
    if(!scenePath&&heading.subtitle)source.append(element('p',heading.subtitle,'chapter-subtitle'));
    const scenes=scenePath?chapter.scenes.filter(scene=>scene.path===scenePath):chapter.scenes;
    for(const [n,scene] of scenes.entries()){
      if(n)source.append(element('div','* * *','scene-break'));
      const subtitle=sceneHeadingParts(scene.filename).subtitle;if(subtitle){const h=element('h2',subtitle,'scene-subtitle');h.dataset.scene=scene.path;source.append(h);}
      const prose=element('div',undefined,'scene');prose.append(inlineFragment(scene.html));colourMarks(prose,sceneNotes(scene.html));
      [...prose.querySelectorAll('p')].forEach((p,i)=>p.dataset.paragraph=String(i));
      convertItalicMarkers(prose,'decode');let group=null;
      for(const [blockIndex,block] of [...prose.children].entries()){block.dataset.block=String(blockIndex);const marker=keepMarker(block.textContent);if(marker){if(marker==='start'){group=element('div',undefined,'keep-unit');group.dataset.scene=scene.path;source.append(group);}else group=null;continue;}
        block.dataset.scene=scene.path;if(block.tagName==='BLOCKQUOTE'){block.classList.add('quote-unit');for(const p of block.children){p.dataset.block=String(blockIndex);p.classList.add('quote-line');p.dataset.scene=scene.path;}}
        (group||source).append(block);}
    }
    return source;
}
let returnPlace=null;
function openFind(phrase=''){
  if(!snapshot||busy||rendering||!writerInk.pause()||!highlights.beforeRender())return;
  return finder.open(phrase);
}
async function buildFindIndex(current){
  const indexMap=new Map(),labels=new Map(),source=model;
  const chapters=index<0?source.chapters:[source.chapters[index]];
  let lastYield=performance.now();
  for(const chapter of chapters){
    if(!current())break;
    for(const scene of chapter.scenes){
      if(selectedScene&&scene.path!==selectedScene)continue;
      labels.set(scene.path,{chapter:chapter.name,scene:scene.name});
    }
    // Index the same clean, formatted text that pagination displays. Headings,
    // notes, cards and keep markers have no source paragraph in the index.
    for(const [path,blocks] of indexPassages(chapterSource(chapter,selectedScene)))indexMap.set(path,blocks);
    if(performance.now()-lastYield>30){await new Promise(r=>setTimeout(r,0));lastYield=performance.now();}
  }
  return {index:indexMap,labels};
}
async function openPassage(path){
  if(busy||rendering||!writerInk.pause()||!highlights.beforeRender())throw Error('Finish the current action and try again.');
  const chapter=model.chapters.findIndex(c=>c.scenes.some(s=>s.path===path));
  if(chapter<0)throw Error('This scene is no longer in the manuscript.');
  if(!returnPlace)returnPlace={...readingPlace(),book:snapshot.id,writerPane:writer.active()&&document.querySelector('.layout.writer-single:not(.writer-show-manuscript)')!==null};
  writer.showManuscript(true);
  if(dock&&$('right-panel').classList.contains('overlay'))setOpen(dock,false);
  if(index!==-2&&(index!==chapter||selectedScene&&selectedScene!==path)){
    const revision=renderRevision+1;await render(chapter,path);
    if(renderRevision!==revision||selectedScene!==path)return false;
  }
  return true;
}
async function locateNote(note){
  if(!await openPassage(note.path))return false;
  const mark=$('reader').querySelector('mark[data-annotation="'+CSS.escape(note.id)+'"]');
  if(!mark)throw Error('This note has no visible anchor. You can reattach it to another passage.');
  const view=$('manuscript-scroll');view.scrollTop+=mark.getBoundingClientRect().top-view.getBoundingClientRect().top-view.clientHeight*.25;
  finder.showReturn();return true;
}
async function backToPassage(){
  const saved=returnPlace;if(!saved||saved.book!==snapshot?.id||busy||rendering||!writerInk.pause()||!highlights.beforeRender())return;
  const which=saved.scope==='novel'?-2:saved.scope==='cover'?-1:model.chapters.findIndex(c=>c.key===saved.chapter);
  const revision=renderRevision+1;await render(which,saved.scope==='scene'?saved.scene:null);
  if(renderRevision!==revision||returnPlace!==saved)return;
  restorePlace(saved);if(saved.writerPane)writer.showManuscript(false);returnPlace=null;finder.clear();
}
const finder=mountPassageFinder({buildIndex:buildFindIndex,scopeLabel:()=>index<0?'Entire Novel':$('position').textContent,
  jump:async match=>{
    if(!await openPassage(match.path))return false;
    if(!revealMatch($('reader'),$('manuscript-scroll'),match))throw Error('This passage changed. Open Find again to refresh the results.');
    return true;
  },back:backToPassage});
function pageStatus(){
  if(rendering)return;const pages=[...$('reader').querySelectorAll('.reading-page')];if(!pages.length){$('page-count').textContent='';return;}
  const top=$('manuscript-scroll').getBoundingClientRect().top;
  const current=Math.max(0,pages.findIndex(page=>page.getBoundingClientRect().bottom>top+1));
  $('page-count').textContent=`Page ${current+1} / ${pages.length} · estimate`;
  if(index===-2){$('previous').disabled=current===0;$('next').disabled=current===pages.length-1;}
}
async function render(which,scenePath=null,scroll=true,preserve=false){
  if(!highlights.beforeRender())return;
  // This render already uses the latest width. A second render from opening
  // the book would discard a caret or menu the reader has just placed.
  clearTimeout(layoutTimer);
  if((which!==index||scenePath!==selectedScene)&&!document.getElementById("highlight-tools").hidden)document.getElementById("highlight-cancel").click();
  const revision=++renderRevision,scroller=$('manuscript-scroll'),fraction=scroller.scrollTop/Math.max(1,scroller.scrollHeight-scroller.clientHeight);
  index=which===-2?-2:Math.max(-1,Math.min(model.chapters.length-1,which));selectedScene=index>=0&&model.chapters[index].scenes.some(s=>s.path===scenePath)?scenePath:null;
  const reader=$('reader');reader.replaceChildren();rendering=true;reader.setAttribute('aria-busy','true');
  const name=index===-2?'Entire Novel':index===-1?model.title:selectedScene?model.chapters[index].scenes.find(s=>s.path===selectedScene).name:model.chapters[index].name;
  for(const [id,direction] of [['previous','Previous'],['next','Next']]){const label=`${direction} ${index===-2?'page':selectedScene?'scene':'chapter'}`;$(id).title=label;$(id).setAttribute('aria-label',label);}
  $('position').textContent=name;$('position').title=name;$('page-count').textContent=index===-1?'':'Estimating pages…';
  $('previous').disabled=true;$('next').disabled=true;
  const key=index===-2?'novel':index===-1?'cover':selectedScene||`chapter:${model.chapters[index].key}`;
  for(const button of $('outline').querySelectorAll('button')){if(button.dataset.scope===key)button.setAttribute('aria-current','true');else button.removeAttribute('aria-current');}
  try{
    if(index===-1){const cover=element('section',undefined,'cover');if(coverUrl){const img=document.createElement('img');img.src=coverUrl;img.alt=`Cover of ${model.title}`;cover.append(img);}else cover.append(element('h1',model.title));if(model.subtitle)cover.append(element('p',model.subtitle));cover.append(element('p',model.author));reader.append(cover);}
    else{
      const chapters=index===-2?model.chapters:[model.chapters[index]];let count=0;
      for(const chapter of chapters){
        if(revision!==renderRevision)return;
        const host=element('section',undefined,'chapter-pages');host.dataset.chapter=chapter.key;reader.append(host);
        count+=paginate(chapterSource(chapter,selectedScene),host,{lines:pageLines,title:chapter.name,startPage:count});
        if(chapters.length>1){$('page-count').textContent=`Estimating… ${count} pages`;await new Promise(requestAnimationFrame);}
      }
    }
    if(revision!==renderRevision)return;
    highlights.repaint();
    if(preserve){if(!restoreWriterAnchor())scroller.scrollTop=fraction*Math.max(0,scroller.scrollHeight-scroller.clientHeight);}else{writerAnchor=null;if(scroll)scroller.scrollTop=0;}
    $('previous').disabled=index===-1;$('next').disabled=index>=model.chapters.length-1&&!selectedScene;
    if(selectedScene){const all=model.chapters.flatMap(c=>c.scenes);const sceneIndex=all.findIndex(s=>s.path===selectedScene);$('previous').disabled=sceneIndex===0;$('next').disabled=sceneIndex===all.length-1;}
  }catch(error){if(revision===renderRevision){$('page-count').textContent='Page estimate unavailable';message(error.message,true);setOpen('connection',true);}}
  finally{if(revision===renderRevision){rendering=false;reader.setAttribute('aria-busy','false');pageStatus();remember();}}
}
let tappedBlock=null;
$('reader').addEventListener('click',event=>{tappedBlock=event.target.closest('[data-block]');});
function insertText(text='',at=null){
 if(!writerInk.pause())return;
 if(!snapshot||busy||rendering||!highlights.beforeRender())return;
 const target=at?.range?.startContainer;
 const block=(target?.nodeType===3?target.parentElement:target)?.closest('[data-block]')||tappedBlock;
 insertManuscriptDialog(snapshot,model.chapters.flatMap(c=>c.scenes),{text,path:at?.path||block?.dataset.scene,index:Number(block?.dataset.block)||0,onWriter:at?()=>editManuscriptSelection({...at,selection:null}):null},scene=>{highlights.sceneEdited(scene);repaginate();message('Inserted and saved on this tablet. Send changes to share the scene with your PC.');});
}
async function editManuscriptSelection(at){try{
 const scene=model.chapters.flatMap(c=>c.scenes).find(s=>s.path===at.path);if(!scene)return;
 const edit=captureTarget(scene,at);
 if(!tabletTextAllowed(snapshot))throw Error('Manuscript editing is disabled for this book.');
 if(!writer.active()&&!writer.setActive(true))return;
 writer.showManuscript(false);await writerInk.open(snapshot);await writerInk.editDraft(edit);
}catch(e){message(e.message,true);}}
function captureTarget(scene,at){
 const roots=[...$('reader').querySelectorAll('p[data-block]')].filter(p=>p.dataset.scene===scene.path);
 const range=at.selection||at.caret||at.range;
 if(!range?.startContainer.isConnected)throw Error('Tap the manuscript to place the caret again.');
 return captureManuscriptTarget(scene,roots,range,!at.selection);
}
function quickEdit(at,command){
 if(busy||rendering||!snapshot)throw Error('Wait for the manuscript to finish loading.');
 const chapter=model.chapters.find(ch=>ch.scenes.some(s=>s.path===at.path));
 const scene=chapter?.scenes.find(s=>s.path===at.path);
 if(!scene)throw Error('Open the scene again before editing it.');
 const target=captureTarget(scene,at);
 const rect=at.range.getBoundingClientRect(),hosts=[...$('reader').querySelectorAll('.chapter-pages')];
 const host=hosts.find(node=>node.dataset.chapter===chapter.key);
 const position=pasteManuscriptTarget(snapshot,scene,target,command==='space'?' ':command==='newline'?'\n':'',command);
 if(scene.html===target.before)return at;
 highlights.sceneEdited(scene);
 // Keep quick edits local to this chapter, including in the Entire Novel view.
 const startPage=hosts.slice(0,hosts.indexOf(host)).reduce((n,h)=>n+h.childElementCount,0);
 const oldCount=host.childElementCount;
 const count=paginate(chapterSource(chapter,selectedScene),host,{lines:pageLines,title:chapter.name,startPage});
 if(count!==oldCount){
  let page=startPage+count;
  for(const later of hosts.slice(hosts.indexOf(host)+1))for(const heading of later.querySelectorAll('.page-heading')){
   heading.textContent=heading.textContent.replace(/\d+$/,String(++page));
  }
 }
 highlights.repaint();
 const roots=[...host.querySelectorAll('p[data-block]')].filter(p=>p.dataset.scene===scene.path);
 const next=readingCaret(roots,position);
 if(!next)throw Error('Edit saved. Tap the page to place the caret again.');
 const nextRect=next.getBoundingClientRect(),p=(next.startContainer.parentElement?.closest('p')||next.startContainer);
 const scroller=$('manuscript-scroll'),area=scroller.getBoundingClientRect();
 const top=nextRect.height?nextRect.top:p.getBoundingClientRect().top;
 if(rect.height || top<area.top || top>area.bottom)scroller.scrollTop+=top-Math.max(area.top+4,Math.min(area.bottom-30,rect.height?rect.top:area.top+30));
 pageStatus();remember();
 return targetAtCaret(next);
}
function keyboardInput(at){
 const scene=model.chapters.flatMap(c=>c.scenes).find(s=>s.path===at.path);
 const target=captureTarget(scene,at);
 const dialog=document.createElement('dialog');dialog.className='working-draft-dialog';
 dialog.innerHTML='<label>Keyboard Input<textarea rows="5"></textarea></label><button>Save</button><button>Cancel</button><p role="status"></p>';
 const field=dialog.querySelector('textarea');field.value=target.text;
 const [save,cancel]=dialog.querySelectorAll('button');cancel.onclick=()=>dialog.close();
 save.onclick=()=>{try{
  pasteManuscriptTarget(snapshot,scene,target,field.value);dialog.close();
  highlights.sceneEdited(scene);repaginate();
 }catch(e){dialog.querySelector('[role=status]').textContent=e.message;}};
 dialog.onclose=()=>dialog.remove();document.body.append(dialog);dialog.showModal();
 field.focus();field.select();
}
// Paste-back without an origin: tap a caret, then explicitly confirm it.
let cancelPasteDestination=null;
async function choosePasteDestination(text){
 cancelPasteDestination?.();
 const destinationBook=snapshot.id;
 if(!text.trim())throw Error('Write some text before choosing a destination.');
 if(!tabletTextAllowed(snapshot))throw Error('Manuscript editing is disabled for this book.');
 if(!highlights.beforeRender())return false;
 writer.showManuscript(true);
 const box=document.createElement('aside');box.className='paste-destination';box.setAttribute('aria-label','Place Writer text');
 box.innerHTML='<span role="status">Tap the manuscript to place your text.</span><button data-draft disabled>Insert as draft</button><button data-prose disabled>Insert as prose</button><button aria-label="Cancel insertion">Cancel</button>';document.body.append(box);
 const label=box.querySelector('span'),draft=box.querySelector('[data-draft]'),prose=box.querySelector('[data-prose]');
 let target=null,anchor=null,resolve;
 const choice=new Promise(done=>{resolve=done;});
 const finish=accepted=>{
   cancelPasteDestination=null;box.remove();$('reader').removeEventListener('pointerdown',pick,true);
   document.removeEventListener('keydown',escape,true);CSS.highlights?.delete('paste-destination');
   if(!accepted)writer.showManuscript(false);
   resolve(accepted);
 };
 const cancel=()=>finish(false);
 const escape=e=>{if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();cancel();}};
 const invalidate=message=>{label.textContent=message;target=null;anchor=null;draft.disabled=prose.disabled=true;CSS.highlights?.delete('paste-destination');};
 const pick=e=>{const p=e.target.closest('p[data-block]');if(!p||e.pointerType==='touch'&&e.width>30)return;e.preventDefault();e.stopImmediatePropagation();
  const range=document.caretRangeFromPoint(e.clientX,e.clientY);if(!range||!p.contains(range.startContainer))return;
  try{const scene=model.chapters.flatMap(c=>c.scenes).find(s=>s.path===p.dataset.scene);target=captureManuscriptTarget(scene,[...$('reader').querySelectorAll('p[data-block]')].filter(n=>n.dataset.scene===scene.path),range,true);
   const marker=range.cloneRange();if(marker.startContainer.nodeType===3&&marker.startOffset<marker.startContainer.length)marker.setEnd(marker.startContainer,marker.startOffset+1);else if(marker.startOffset>0)marker.setStart(marker.startContainer,marker.startOffset-1);
   anchor=p;if(window.Highlight)CSS.highlights.set('paste-destination',new Highlight(marker));label.textContent='Place text here, or tap another position.';draft.disabled=prose.disabled=false;
  }catch(error){invalidate(error.message);}
 };
 cancelPasteDestination=cancel;
 document.addEventListener('keydown',escape,true);
 $('reader').addEventListener('pointerdown',pick,true);
 box.querySelector('[aria-label="Cancel insertion"]').onclick=cancel;
 function insert(asDraft){
   if(!target)return;
   try{
     if(snapshot.id!==destinationBook)throw Error('The book changed. Cancel and choose a new destination.');
     if(!anchor?.isConnected)throw Error('The displayed page changed. Tap the intended passage again.');
     const scene=model.chapters.flatMap(c=>c.scenes).find(s=>s.path===target.path);
     pasteManuscriptTarget(snapshot,scene,target,text,asDraft?'place-draft':'place-prose');
     finish(true);highlights.sceneEdited(scene);repaginate();message(asDraft?'Working draft inserted and saved.':'Prose inserted and saved.');
   }catch(e){invalidate(e.message);}
 }
 draft.onclick=()=>insert(true);prose.onclick=()=>insert(false);
 return choice;
}

document.addEventListener('insert-recognized-text',event=>{try{insertText(event.detail.text);}catch(e){message(e.message,true);}});
async function draftAction(path,id,kind){
 if(busy||rendering||!tabletTextAllowed(snapshot))throw Error('This book is unavailable for editing.');
 const scene=model.chapters.flatMap(c=>c.scenes).find(s=>s.path===path);
 if(!scene)throw Error('Reopen this scene to edit the draft.');
 const edit=manuscriptDraft(scene,id);
 if(kind==='edit'){
  edit.originalText=edit.text;
  if(!writer.active()&&!writer.setActive(true))throw Error('Finish the current action before opening Writer.');
  writer.showManuscript(false);await writerInk.open(snapshot);await writerInk.editDraft(edit);return;
 }
 if(kind==='delete'){
  if(!confirm('Delete this entire working draft from the manuscript?'))return;
  updateManuscriptDraft(snapshot,scene,edit);
 }else assimilateManuscriptDraft(snapshot,scene,id);
 highlights.sceneEdited(scene);await repaginate();
}
// Read-only recovery of text from the removed experimental companion.
$('about-open').addEventListener('click',()=>{
 document.getElementById('legacy-draft-recovery')?.remove();if(!snapshot)return;
 const rows=Object.values(allBlocks(snapshot)).filter(r=>r.text&&r.state==='pending');if(!rows.length)return;
 const box=document.createElement('details');box.id='legacy-draft-recovery';const title=element('summary','Recover older draft text');box.append(title);
 const field=document.createElement('textarea');field.readOnly=true;field.setAttribute('aria-label','Older saved draft text');field.value=rows.map(r=>(r.notebook||r.path)+'\n'+r.text).join('\n\n');box.append(field);$('about-dialog').append(box);
});
function step(direction){
  if(index===-2){const pages=[...$('reader').querySelectorAll('.reading-page')],scroller=$('manuscript-scroll'),top=scroller.getBoundingClientRect().top;const current=Math.max(0,pages.findIndex(page=>page.getBoundingClientRect().bottom>top+1));const target=pages[Math.max(0,Math.min(pages.length-1,current+direction))];if(target)scroller.scrollTop+=target.getBoundingClientRect().top-top;pageStatus();return;}
  if(selectedScene){const all=model.chapters.flatMap((c,n)=>c.scenes.map(s=>({path:s.path,chapter:n}))),current=all.findIndex(s=>s.path===selectedScene),next=all[current+direction];if(next)navigate(next.chapter,next.path);return;}
  navigate(index+direction);
  }
async function openBook(value,resume=true){
  if(!await writerInk.close())throw Error('Finish saving the writing draft before changing books.');
  writer.showManuscript(false);
  returnPlace=null;finder.clear();
  reconcilePublished(value);
  if(!highlights.beforeRender())throw Error('Save the handwriting before switching books.');
  if(client && clientKey!==JSON.stringify([value.repository,value.branch]))lockGitHub();
  writerAnchor=null;if(coverUrl)URL.revokeObjectURL(coverUrl);coverUrl='';snapshot=value;model=bookModel(value);libraryMode=false;document.body.classList.remove('library-mode');$('library').hidden=true;$('library-toggle').hidden=false;layout();
  for(const chapter of model.chapters)for(const scene of chapter.scenes){
    const draft=readDraft(value,scene);
    if(draft)scene.html=draft.html;
  }
  highlights.load(value,model);
  disposeCards();disposeCards=mountCards(value,{left:$('left-cards'),right:$('right-cards')},(key,value)=>{const k=workKey(snapshot,'card',key);if(value===undefined)return localStorage.getItem(k);localStorage.setItem(k,value);});
  if(model.cover){const type=/\.png$/i.test(model.cover.path)?'image/png':'image/jpeg';coverUrl=URL.createObjectURL(new Blob([model.cover.bytes],{type}));}
  document.title=model.title+' · Sidecar Reader';$('repository').value=value.repository;$('branch').value=value.branch;
  credentials.refresh();$('fresh-copy').hidden=false;
  $('connection-toggle').hidden=false;
  $('return-book').hidden=!value.exchangeId;showReturnActions();
  for(const id of ['send-highlights','receive-updates','fresh-copy'])$(id).hidden=!!value.exchangeId;
  $('updates-panel').querySelector('.hint').hidden=!!value.exchangeId;
  $('book-status').textContent=value.exchangeId?model.title+' · Imported book · '+value.files.length+' files':`${model.title} · ${value.repository} (${value.branch}) · Offline copy downloaded ${new Date(value.downloadedAt).toLocaleString()} · ${value.commit.slice(0,8)} · ${value.files.length} files`;
  $('outline').replaceChildren();
  const tools=element('div',undefined,'outline-passage-tools'),find=element('button','Find in manuscript'),notes=element('button','Annotations');
  find.id='find-manuscript';notes.id='browse-highlights';find.onclick=()=>openFind();notes.onclick=()=>{if(writerInk.pause())highlights.list();};
  tools.append(find,notes);$('outline').append(tools);
  const cover=element('button','Cover');cover.dataset.scope='cover';cover.onclick=()=>navigate(-1);const entire=element('button','Entire Novel');entire.dataset.scope='novel';entire.onclick=()=>navigate(-2);$('outline').append(cover,entire);
  model.chapters.forEach((chapter,n)=>{const details=element('details'),summary=element('summary',chapter.name),children=element('div'),all=element('button','Read chapter');all.dataset.scope=`chapter:${chapter.key}`;all.onclick=()=>navigate(n);children.append(all);
    for(const scene of chapter.scenes){const button=element('button',scene.name);button.dataset.scope=scene.path;button.onclick=()=>navigate(n,scene.path);children.append(button);}details.append(summary,children);$('outline').append(details);});
  $('outline-toggle').disabled=false;setOpen('connection',false);
  let saved=null;try{saved=JSON.parse(localStorage.getItem(workKey(value,'position'))||'null');}catch{}
  const chosen=resume&&saved?.scope==='novel'?-2:resume&&saved?.chapter!==null?model.chapters.findIndex(c=>c.key===saved?.chapter):-1;
  const expectedRevision=renderRevision+1;
  await render(chosen,saved?.scope==='scene'?saved.scene:null,false);
  if(resume&&saved&&renderRevision===expectedRevision)restorePlace(saved);
  if(writer.active())await writerInk.open(value);
}
function navigate(n,path){if(dock==='outline'&&$('right-panel').classList.contains('overlay'))setOpen('outline',false);render(n,path);$('reader').focus({preventScroll:true});}
$('previous').onclick=()=>step(-1);$('next').onclick=()=>step(1);
let scrollTimer;$('manuscript-scroll').addEventListener('scroll',()=>{clearTimeout(scrollTimer);scrollTimer=setTimeout(()=>{remember();pageStatus();},100);},{passive:true});addEventListener('pagehide',remember);
function textSize(value){const size=['18','21','24','28'].includes(value)?value:'21';document.documentElement.style.setProperty('--reading-size',size+'px');$('size').value=size;preference('size',size);}
textSize(preference('size'));$('size').onchange=()=>{textSize($('size').value);repaginate();};
function controls(){writerInk.setBusy(busy||credentialBusy);for(const id of ['ui-mode','repository','branch','token','download','send-highlights','remember-token','save-token','replace-token','cancel-token','forget-saved-token','remove-book','fresh-copy','receive-updates','book-settings','book-refresh','book-check','save-connection','library-toggle','exchange-import','library-add','book-menu-open','saved-connections'])$(id).disabled=busy||credentialBusy||writerTransition;$('cancel').hidden=!busy||!abort;$('progress').hidden=!busy;$('updates-cancel').hidden=!busy||!abort;}
function lockGitHub(){client=null;clientKey='';$('token').value='';}
const rescued=await lastConnection();if(rescued){$('repository').value=rescued.repository;$('branch').value=rescued.branch;}
const profiles=await listConnections();const choices=$('saved-connections');for(const c of profiles)choices.add(new Option(c.repository+' · '+c.branch,c.key));choices.hidden=!profiles.length;choices.onchange=()=>{const c=profiles.find(c=>c.key===choices.value);if(c){$('repository').value=c.repository;$('branch').value=c.branch;credentials.refresh();}};
const credentials=mountCredentials({activate:(repository,branch,token)=>{client=readerClient(repository,branch,token);clientKey=JSON.stringify([repository,branch]);},lock:lockGitHub,message,onBusy:value=>{credentialBusy=value;controls();}});
$('send-highlights').onclick=async()=>{
  if(!writerInk.pause()||!await writerInk.settle())return;
  if(!snapshot){message('Download a book first.',true);return;}
  if(busy||credentialBusy)return;
  busy=true;controls();
  try{
    await targetCredentials(snapshot);
    await credentials.ensure();
    highlights.prepareSend();
    $('reader').inert=true;
    const owner=snapshot;
    await navigator.locks.request('sidecar-peer-send:'+owner.id,async()=>{
      const result=await publishPeerChanges(owner,client.peer,p=>message('Sending changes: '+p.completed+' / '+p.total));
      remember();await openBook(result.book);bookUpdates.postMessage('saved');
      message(result.restricted?(result.uploaded?'Annotations sent. ':'No annotation changes to send. ')+result.retainedDrafts+' prose draft(s) remain on this tablet.':result.uploaded?'Changes sent to GitHub. Choose Receive changes on your other device.':'GitHub already matches your saved changes.');
    });}

  catch(e){message(e.message,true);}finally{$('reader').inert=false;busy=false;controls();}
};
async function targetCredentials(book){
 const different=$('repository').value.trim().toLowerCase()!==book.repository.toLowerCase();
 $('repository').value=book.repository;$('branch').value=book.branch;
 if(different)await credentials.refresh();
}
async function configureFor(book){
 if(book){$('repository').value=book.repository;$('branch').value=book.branch;}
 await credentials.refresh();
}
async function openSettings(book=null){
 if(busy||credentialBusy)return;configBook=book;
 $('connection-title').textContent=book?'GitHub · '+(book.title||book.repository):'Add a book from GitHub';
 $('download').hidden=!!book;$('save-connection').hidden=!book;choices.hidden=!!book||!profiles.length;
 if(book)await configureFor(book);setOpen('connection',true);
}
$('save-connection').onclick=async()=>{
 if(!configBook||busy||credentialBusy)return;
 const book=configBook;
 try{const repository=repositoryName($('repository').value),branch=$('branch').value.trim();if(!branch)throw Error('Enter a branch.');
 if(repository!==book.repository||branch!==book.branch){if(!confirm('Change the GitHub connection for '+book.title+'? The local book and notes stay on this device. Nothing is sent.'))return;configBook=await relinkBook(book,repository,branch);}
 await libraryView.refresh(book.id);message('Connection saved. Token controls above manage its access token.');
 }catch(e){message('Could not save connection. It may already belong to another library book. '+e.message,true);}
};
$('book-menu-close').onclick=()=>$('book-menu').close();
$('book-menu').addEventListener('click',e=>{if(e.target===$('book-menu')){const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)e.target.close();}});
$('book-settings').onclick=async()=>{const book=menuBook;$('book-menu').close();await openSettings(await readBook(book.id));};
$('book-check').onclick=async()=>{
 const selected=menuBook;if(!selected||busy||credentialBusy)return;$('book-menu').close();busy=true;controls();
 try{const book=await readBook(selected.id);if(!book)throw Error('Book is no longer available.');await targetCredentials(book);await credentials.ensure();message('Checking the GitHub backup…');const commit=await client.check();await recordRemoteCheck(book,commit);await libraryView.refresh(book.id);message(commit===book.commit?'The downloaded backup matches GitHub.':'GitHub has a different backup. Open the book and choose Receive changes when ready.');}
 catch(error){message(error.message,true);}finally{busy=false;controls();}
};
$('book-refresh').onclick=async()=>{const book=menuBook;$('book-menu').close();await downloadBook(true,await readBook(book.id));};
$('remove-book').onclick=async()=>{
 const row=menuBook;if(!row||busy||credentialBusy)return;$('book-menu').close();
 if(!confirm('Remove '+row.title+' from this device? Its local drafts and annotations, including unsent work, will be deleted. GitHub and saved tokens are kept.'))return;
 busy=true;controls();try{const book=await readBook(row.id);if(!book)throw Error('Book is no longer available.');await removeBook(book);if(snapshot?.id===book.id)snapshot=null;bookUpdates.postMessage('removed');await libraryView.refresh();message('Removed from this device.');}catch(e){message(e.message,true);}finally{busy=false;controls();}
};
$('cancel').onclick=()=>abort?.abort();
$('download').onclick=()=>downloadBook(false);
$('fresh-copy').onclick=()=>downloadBook(true,snapshot);
$('receive-updates').onclick=()=>downloadBook(false,snapshot);
$('updates-cancel').onclick=()=>abort?.abort();
async function downloadBook(fresh,target=null){
  if(!writerInk.pause()||!await writerInk.settle())return;
  if(busy||credentialBusy)return;
  if(fresh&&!confirm('Replace '+(target?.title||target?.repository||'this book')+' with a fresh copy from GitHub? All local scene edits, annotations, writer handwriting and reading position for this repository will be discarded, including unsent work. GitHub files and your token are kept.'))return;
  if(!highlights.beforeRender())return;
  try{highlights.prepareSend();}catch(error){message(error.message,true);return;}$('reader').inert=true;
  busy=true;controls();abort=new AbortController();$('progress').removeAttribute('value');
  try{
    if(target)await targetCredentials(target);
    const repository=repositoryName($('repository').value),branch=$('branch').value.trim();
    await credentials.ensure();
    if(!target&&snapshot&&(repository.toLowerCase()!==snapshot.repository.toLowerCase()||branch!==snapshot.branch)&&!confirm(`Open ${repository} (${branch}) and keep ${model.title} in the local library?`)){message('Download cancelled.');return;}
    message('Checking private repository and latest backup…');
    // Pass cancellation into the GET-only transport; token stays in its closure.
    const next=await client.download(fresh?null:await findBook(repository,branch),p=>{if(abort.signal.aborted)throw Error('Download cancelled. Previous offline book retained.');$('progress').max=Math.max(1,p.total);$('progress').value=p.completed;message(`Downloading ${p.completed} of ${p.total} files · ${p.path}`);},abort.signal);
    if(abort.signal.aborted)throw Error('Download cancelled. Previous offline book retained.');
    const verified=bookModel(next);if(!verified.chapters.length)throw Error('No readable manuscript found.');
    next.title=verified.title;
    const previous=!fresh?(target||await findBook(repository,branch)):null;
    const received=previous?await receivePeerBook(previous,next):null;
    if(!previous)await saveBook(next);
    if(fresh){if(!await writerInk.close())throw Error('Finish saving the writer draft first.');clearTimeout(scrollTimer);clearBookWork(next);await clearWriterDraft(next);bookUpdates.postMessage('saved');if(libraryMode){if(snapshot?.id===next.id)snapshot=null;await libraryView.refresh(next.id);}else{replacing=true;await openBook(next,false);replacing=false;}message('Fresh copy received. Local work for this book was replaced.');return;}
    bookUpdates.postMessage('saved');remember();await openBook(next);message(received?`Received ${received.applied} changed file(s); ${received.kept} locally changed file(s) kept.`:'Book verified and saved for offline reading. No GitHub files were changed.');
    navigator.storage?.persist?.().catch(()=>{});
  }catch(error){message(error.message,true);if(!target)setOpen('connection',true);}finally{$('reader').inert=false;busy=false;controls();abort=null;void reconcileBook();}
};
// The installed reader and Chrome can share the database while keeping separate pages in memory.
const bookUpdates=new BroadcastChannel('sidecar-reader-book');
let checking=false, checkAgain=false;
function canSwitchBook(){return !writerTransition&&!writerInk.activeStroke()&&!libraryMode&&!replacing&&!busy&&!credentialBusy&&!document.querySelector('dialog[open]');}
async function reconcileBook(){
  if(!canSwitchBook())return;
  if(checking){checkAgain=true;return;}
  checking=true;
  try{
    const identity=await readBookIdentity();
    if(!identity&&snapshot){
      const current=await readBook();
      if(!current&&canSwitchBook()){location.reload();return;}
    }
    if(identity && identity!==bookIdentity(snapshot)){
      const latest=await readBook();
      if(latest&&canSwitchBook()&&bookIdentity(latest)!==bookIdentity(snapshot)){
        remember();await openBook(latest);
      }
    }
  }catch(error){message(error.message,true);}
  finally{checking=false;if(checkAgain){checkAgain=false;void reconcileBook();}}
}
async function returnToPC(id,wifi=false){
 if(busy||credentialBusy||writerTransition)return;
 if(!highlights.beforeRender())return;
 busy=true;
 if(!await writerInk.close().catch(()=>false)){busy=false;message('Finish saving the handwriting first.',true);return;}
 busy=true;controls();
 try{
   const book=await readBook(id);if(!book?.exchangeId)throw Error('Choose a book imported from a file.');
   const entry=await exchangeEntry(book.exchangeId);
   const {captured:capture,changed}=await exchangeChanges(book,entry.returnReceipt);
   const touched=new Set(changed.map(f=>f.path));
   if(!tabletTextAllowed(book)){
     const allowed=annotationPaths(sharedBase('usb','exchange',book.exchangeRevision,book.files),capture.files);
     for(const p of touched)if(!allowed.has(p))touched.delete(p);
   }
   const sent=capture.files.filter(f=>touched.has(f.path));
   const bytes=await packReturn(book,sent,zipFiles);
   const name=book.title.replace(/[<>:"/\\|?*]/g,'_').slice(0,90)+' - tablet changes.sidecar-return';
   const result=wifi?await sendPairedReturn(bytes,book.title,text=>message(text)):null;
   const status=wifi?result.message:await saveReturnFile(name,bytes);
   await recordExchangeReturn(book,{kind:wifi?'wifi':window.SidecarReturnFile?'file':'download',device:result?.device,files:Object.fromEntries(sent.map(f=>[f.path,f.sha]))});
   if(libraryMode)await libraryView.refresh(book.id);
   message(status);if(!libraryMode)$('updates-status').textContent=status;
 }catch(e){message(e.message,true);}
 finally{busy=false;controls();if(!libraryMode&&writer.active())await writerInk.open(snapshot);}
}
function returnHint(){
 return window.pairedReturns ? 'Keep Desktop Sidecar open and tap Send changes to paired PC.' : 'Save a return file to transfer changes by USB.';
}
function showReturnActions(){
 if(snapshot?.exchangeId&&!$('updates-panel').hidden)$('peer-status').textContent=returnHint();
 $('wifi-return-book').hidden=!snapshot?.exchangeId||!window.pairedReturns;
 $('wifi-return-book-menu').hidden=menuBook?.connection?.type!=='file'||!window.pairedReturns;
}
window.addEventListener('paired-return-capability',showReturnActions);
$('wifi-return-book').onclick=()=>returnToPC(snapshot?.id,true);
$('wifi-return-book-menu').onclick=()=>{$('book-menu').close();returnToPC(menuBook?.id,true);};
$('return-book').onclick=()=>returnToPC(snapshot?.id);
$('return-book-menu').onclick=()=>{$('book-menu').close();returnToPC(menuBook?.id);};
function chooseBookSource(){
 if(busy||credentialBusy)return;
 setOpen('connection',false);
 $('add-paired-hint').hidden=$('paired-devices').hidden;
 $('add-book-dialog').showModal();
}
$('add-book-close').onclick=()=>$('add-book-dialog').close();
$('add-from-github').onclick=()=>{$('add-book-dialog').close();void openSettings();};
$('exchange-import').onclick=()=>{$('add-book-dialog').close();$('exchange-file').click();};
$('exchange-file').onchange=async e=>{
 const file=e.target.files[0];e.target.value='';
 if(!file||busy||credentialBusy)return;
 busy=true;controls();message('Checking the book file…');
 try{
   const copy=await unpackBook(file);
   for(const f of copy.files)f.sha=await blobSha(f.bytes);
   copy.title=bookModel(copy).title;
   const result=await receiveExchange(copy,{activate:true,confirmUpdate:()=>confirm('Update “'+copy.title+'” on this tablet? Your reading position and Writer scratchpad are kept. Competing edits will be available for review.')});
   if(result.cancelled){message('Update cancelled.');return;}
   await libraryView.refresh(result.book.id);
   if(result.pending){message('Local edits kept. Choose Review incoming update on this book on the shelf.');return;}
   await openBook(await selectBook(result.book.id));
   bookUpdates.postMessage('saved');
   message(result.duplicate?'Already imported. Opened your existing copy.':result.updated?'Book updated and available offline.':'Book imported and available offline.');
 }catch(err){message(err.message,true);}finally{busy=false;controls();}
};
libraryView=mountLibrary({review:reviewIncomingBook,open:async id=>{if(busy||credentialBusy||!highlights.beforeRender())return;remember();await openBook(await selectBook(id));},add:chooseBookSource,options:row=>{if(busy||credentialBusy)return;menuBook=row;showReturnActions();$('return-book-menu').hidden=row.connection.type!=='file';for(const key of ['book-settings','book-check','book-refresh'])$(key).hidden=row.connection.type==='file';$('book-menu-title').textContent=row.title;$('book-menu').showModal();},error:text=>{$('library-error').textContent=text;}});
async function showLibrary(){
 if(writerTransition||busy||credentialBusy||!highlights.beforeRender()||!await writerInk.close())return;
 remember();clearTimeout(scrollTimer);returnPlace=null;finder.clear();$('updates-panel').hidden=true;libraryMode=true;document.body.classList.add('library-mode');$('library').hidden=false;$('library-toggle').hidden=true;
 if(dock)setOpen(dock,false);setOpen('connection',false);document.title='Your library · Story Sidecar';
 await libraryView.refresh(snapshot?.id);$('library-add').focus({preventScroll:true});
}
$('library-toggle').onclick=()=>{void showLibrary();};$('library-about').onclick=()=>$('about-open').click();
try{await libraryView.refresh((await readBook())?.id);}catch(error){$('library-error').textContent=error.message;}

async function reviewIncomingBook(id){
 if(busy||credentialBusy)return;
 busy=true;controls();
 try{
   const result=await reviewExchange(id);
   if(result){bookUpdates.postMessage('saved');await libraryView.refresh(id);message('Book updated. Your reading position and Writer scratchpad are kept.');}
 }catch(e){message(e.message,true);}finally{busy=false;controls();}
}
enableBookInbox({
 unavailable:()=>busy||credentialBusy||writerTransition||(!libraryMode&&(writer.active()||!!document.querySelector('.ink-note.editing')))||!!document.querySelector('dialog[open]'),
 added:async ({book,pending,updated})=>{
   if(libraryMode)await libraryView.refresh(book.id);
   else if(updated&&snapshot?.id===book.id){remember();await openBook(book);}
   bookUpdates.postMessage('saved');
   message(pending?'Local edits kept. Choose Review incoming update on the shelf.':updated?'Updated '+book.title+'.':'Added '+book.title+' to your library.');
 },
 notice:text=>message(text,true)
});
bookUpdates.onmessage=()=>{if(libraryMode)void libraryView.refresh();else void reconcileBook();};
window.addEventListener('pageshow',reconcileBook);
window.addEventListener('focus',reconcileBook);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)reconcileBook();});
document.addEventListener('close',reconcileBook,true);
void reconcileBook();
if('serviceWorker'in navigator&&isSecureContext){try{await navigator.serviceWorker.register('./sw.js');await navigator.serviceWorker.ready;$('offline').textContent='Reader cached for offline opening. Use Chrome → Install app / Add to Home screen.';}catch{$('offline').textContent='Offline app setup failed. Reopen online and try again.';}}else $('offline').textContent='Open this app from an HTTPS website to enable offline installation.';
