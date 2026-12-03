import {renderMarkdown} from './shared/markdown-renderer.js';
import {tabletTextAllowed} from './shared/book-workflow.js';
import {checklistSource,toggleChecklist} from './checklist-edits.js';
import {workKey} from './storage.js';

export function mountCards(snapshot,columns,preference){
  const choices=snapshot.files.filter(f=>/^Book\/Cards\/.+\.(md|png|jpe?g|webp)$/i.test(f.path)),slots=[];
  function refresh(path){for(const slot of slots)if(slot.select.value===path)slot.show();}
  const prefix=workKey(snapshot,'checklist');
  function stored(event){if(event.key?.startsWith(prefix))refresh(event.key.slice(prefix.length));}
  window.addEventListener('storage',stored);
  for(const [side,host] of Object.entries(columns)){
    host.replaceChildren();
    for(let n=0;n<2;n++){
      const card=document.createElement('section');card.className='reference-card';const select=document.createElement('select');select.setAttribute('aria-label',`${side} card ${n+1}`);
      select.add(new Option('Choose a card…',''));for(const f of choices)select.add(new Option(f.path.slice('Book/Cards/'.length),f.path));
      const content=document.createElement('div');content.className='card-scroll';card.append(select,content);host.append(card);
      const key=`card:${side}:${n}`;select.value=preference(key)||'';
      let url;
      function release(){if(url)URL.revokeObjectURL(url);url=null;}
      function show(){
        const top=content.scrollTop,focused=content.contains(document.activeElement)?document.activeElement.dataset.checklistLine:null;
        release();content.replaceChildren();
        const file=choices.find(f=>f.path===select.value);if(!file)return;
        if(/\.md$/i.test(file.path)){
          let text;
          try{text=checklistSource(snapshot,file);}catch(e){content.textContent=e.message;return;}
          const save=async(line,checked)=>{await toggleChecklist(snapshot,file,line,checked,text);refresh(file.path);};
          renderMarkdown(text,content,()=>{}, {onChecklistChange:tabletTextAllowed(snapshot)?save:null});
          if(!/^#\s+/.test(text)){
            const title=document.createElement('h3');title.textContent=file.path.split('/').at(-1).replace(/\.md$/i,'');content.prepend(title);
          }
          content.scrollTop=top;
          if(focused!=null)content.querySelector('[data-checklist-line="'+focused+'"]')?.focus({preventScroll:true});
        }else{
          const image=document.createElement('img');image.alt=file.path.split('/').at(-1);
          url=URL.createObjectURL(new Blob([file.bytes],{type:/\.png$/i.test(file.path)?'image/png':/\.webp$/i.test(file.path)?'image/webp':'image/jpeg'}));
          image.src=url;content.append(image);
        }
      }
      slots.push({select,show,release});
      select.onchange=()=>{preference(key,select.value);show();};show();
    }
  }
  return ()=>{window.removeEventListener('storage',stored);for(const slot of slots)slot.release();};
}
