import {readingCaret} from './manuscript-position.js';

const selector='p[data-scene][data-paragraph]';
function paragraphText(p){
  if(!p.querySelector('br'))return p.textContent;
  if(!p.textContent&&p.querySelectorAll('br').length===1)return '';
  const copy=p.cloneNode(true);
  for(const br of copy.querySelectorAll('br'))br.replaceWith('\n');
  return copy.textContent;
}
function paragraphNodes(reader,path,paragraph){
  return [...reader.querySelectorAll(selector+'[data-scene="'+CSS.escape(path)+'"][data-paragraph="'+paragraph+'"]')];
}
function rangeRect(range){return range?.getClientRects()[0]||range?.getBoundingClientRect();}
export function capturePassage(reader,scroller){
  if(!scroller.scrollTop)return null;
  const view=scroller.getBoundingClientRect(),nodes=reader.querySelectorAll(selector);
  // Paragraphs are laid out in manuscript order, including each continued page fragment.
  let low=0,high=nodes.length;
  while(low<high){const mid=(low+high)>>>1;if(nodes[mid].getBoundingClientRect().bottom<=view.top)low=mid+1;else high=mid;}
  const p=nodes[low];if(!p||p.getBoundingClientRect().top>=view.bottom)return null;
  const path=p.dataset.scene,paragraph=Number(p.dataset.paragraph);
  const parts=paragraphNodes(reader,path,paragraph),pieces=parts.map(paragraphText);
  const index=parts.indexOf(p),base=pieces.slice(0,index).join('').length;
  let start=0,end=pieces[index].length;
  if(p.getBoundingClientRect().top<view.top){
    while(start<end){
      const mid=(start+end)>>>1,rect=rangeRect(readingCaret(parts,{paragraph,offset:base+mid}));
      if(rect&&rect.bottom<=view.top)start=mid+1;else end=mid;
    }
  }
  const offset=base+start,text=pieces.join('');
  const rect=rangeRect(readingCaret(parts,{paragraph,offset}))||p.getBoundingClientRect();
  return {path,paragraph,offset,quote:text.slice(offset,offset+60),prefix:text.slice(Math.max(0,offset-35),offset),top:Math.round(rect.top-view.top)};
}
export function restorePassage(reader,scroller,anchor){
  if(!anchor||!Number.isInteger(anchor.paragraph))return false;
  const {path,paragraph,quote,prefix}=anchor;
  let parts=paragraphNodes(reader,path,paragraph),number=paragraph,offset=anchor.offset;
  const current=parts.map(paragraphText).join('');
  if(!parts.length||offset>current.length||(quote&&current.slice(offset,offset+quote.length)!==quote)||(prefix&&!current.slice(0,offset).endsWith(prefix))){
    const groups=new Map();
    for(const node of reader.querySelectorAll(selector+'[data-scene="'+CSS.escape(path)+'"]')){
      const n=Number(node.dataset.paragraph);
      if(!groups.has(n))groups.set(n,[]);
      groups.get(n).push(node);
    }
    let best=null,score=-Infinity;
    if(quote)for(const [n,nodes] of groups){
      const text=nodes.map(paragraphText).join('');
      for(let at=text.indexOf(quote);at!==-1;at=text.indexOf(quote,at+1)){
        const weight=(prefix&&text.slice(0,at).endsWith(prefix)?100000:0)-Math.abs(n-paragraph)*100-Math.abs(at-anchor.offset)/100;
        if(weight>score){best={n,nodes,at};score=weight;}
      }
    }
    if(best){parts=best.nodes;number=best.n;offset=best.at;}
    else if(parts.length)offset=Math.max(0,Math.min(current.length,offset));else return false;
  }
  const rect=rangeRect(readingCaret(parts,{paragraph:number,offset}))||parts[0]?.getBoundingClientRect();
  if(!rect)return false;
  scroller.scrollTop+=rect.top-scroller.getBoundingClientRect().top-anchor.top;
  return true;
}
export function indexPassages(root){
  const scenes=new Map();
  for(const p of root.querySelectorAll(selector)){
    const path=p.dataset.scene,paragraph=Number(p.dataset.paragraph);
    if(!scenes.has(path))scenes.set(path,[]);
    const blocks=scenes.get(path);
    if(blocks.at(-1)?.paragraph!==paragraph)blocks.push({paragraph,text:''});
    blocks.at(-1).text+=paragraphText(p);
  }
  return scenes;
}
export function findPassages(index,phrase){
  const words=phrase.trim().split(/\s+/);
  if(!words[0])return [];
  const escape=word=>word.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  const pattern=new RegExp(words.map(escape).join('\\s+'),'giu'),results=[];
  for(const [path,blocks] of index){
    let length=0;
    const starts=blocks.map(b=>{const start=length;length+=b.text.length+1;return start;});
    const text=blocks.map(b=>b.text).join('\n');
    let i=0;
    for(const match of text.matchAll(pattern)){
      const start=match.index,end=start+match[0].length;
      while(i+1<blocks.length&&starts[i+1]<=start)i++;
      let j=i;while(j+1<blocks.length&&starts[j+1]<end)j++;
      results.push({path,from:{paragraph:blocks[i].paragraph,offset:start-starts[i]},
        to:{paragraph:blocks[j].paragraph,offset:end-starts[j],preferEnd:true},match:match[0],
        before:(start>40?'…':'')+text.slice(Math.max(0,start-40),start),after:text.slice(end,end+50)+(end+50<text.length?'…':'')});
    }
  }
  return results;
}
export function revealMatch(reader,scroller,match){
  const roots=[...reader.querySelectorAll(selector+'[data-scene="'+CSS.escape(match.path)+'"]')];
  const start=readingCaret(roots,match.from),end=readingCaret(roots,match.to);
  if(!start||!end)return false;
  const range=start.cloneRange();range.setEnd(end.startContainer,end.startOffset);
  const pieces=[];let text='',paragraph=null;
  for(const p of roots){
    if(!range.intersectsNode(p))continue;
    const piece=document.createRange();piece.selectNodeContents(p);
    if(p.contains(start.startContainer))piece.setStart(start.startContainer,start.startOffset);
    if(p.contains(end.startContainer))piece.setEnd(end.startContainer,end.startOffset);
    if(piece.collapsed)continue;
    if(paragraph!==null&&p.dataset.paragraph!==paragraph)text+='\n';
    const contents=document.createElement('p');contents.append(piece.cloneContents());
    text+=paragraphText(contents);paragraph=p.dataset.paragraph;pieces.push(piece);
  }
  if(text!==match.match)return false;
  const rect=rangeRect(pieces[0]);if(!rect)return false;
  scroller.scrollTop+=rect.top-scroller.getBoundingClientRect().top-scroller.clientHeight*.35;
  if(window.Highlight&&CSS.highlights)CSS.highlights.set('reader-found',new Highlight(...pieces));
  return true;
}

function button(text){const b=document.createElement('button');b.type='button';b.textContent=text;return b;}
export function mountPassageFinder({buildIndex,jump,back,scopeLabel}){
  const dialog=document.createElement('dialog');dialog.id='passage-find';dialog.setAttribute('aria-label','Find in manuscript');
  dialog.innerHTML='<h2>Find in manuscript</h2><p data-scope></p><label>Search phrase<input type="search" autocapitalize="off"></label><p role="status"></p><div class="passage-results"></div>';
  const input=dialog.querySelector('input'),status=dialog.querySelector('[role=status]'),results=dialog.querySelector('.passage-results');
  const close=button('Close');close.onclick=()=>dialog.close();dialog.append(close);
  const bar=document.createElement('aside');bar.id='passage-return';bar.hidden=true;bar.setAttribute('aria-label','Passage navigation');
  const returnButton=button('Back to my place'),again=button('Results');again.hidden=true;
  returnButton.onclick=back;again.onclick=()=>{dialog.showModal();input.focus();};
  bar.append(returnButton,again);document.body.append(dialog,bar);
  let index=new Map(),labels=new Map(),matches=[],limit=0,revision=0;
  function draw(){
    results.replaceChildren();let chapter='',scene='';
    for(const match of matches.slice(0,limit)){
      const label=labels.get(match.path);if(!label)continue;
      if(label.chapter!==chapter){chapter=label.chapter;scene='';const h=document.createElement('h3');h.textContent=chapter;results.append(h);}
      if(match.path!==scene){scene=match.path;const h=document.createElement('h4');h.textContent=label.scene;results.append(h);}
      const b=button(''),highlight=document.createElement('mark');highlight.textContent=match.match;
      b.append(match.before,highlight,match.after);
      b.onclick=async()=>{b.disabled=true;try{if(await jump(match)){dialog.close();bar.hidden=false;again.hidden=false;}}
        catch(e){status.textContent=e.message;}finally{b.disabled=false;}};
      results.append(b);
    }
    if(matches.length>limit){const more=button('Show more results');more.onclick=()=>{limit+=40;draw();};results.append(more);}
  }
  function search(){
    matches=findPassages(index,input.value);limit=40;
    status.textContent=!input.value.trim()?'':matches.length?matches.length+(matches.length===1?' match':' matches'):'No matches in this selection.';
    draw();results.scrollTop=0;
  }
  input.oninput=search;
  input.onkeydown=e=>{if(e.key==='ArrowDown'||e.key==='Enter'){e.preventDefault();results.querySelector('button')?.focus();}};
  results.onkeydown=e=>{
    if(!['ArrowDown','ArrowUp'].includes(e.key))return;e.preventDefault();
    const buttons=[...results.querySelectorAll('button')],i=buttons.indexOf(document.activeElement);
    buttons[Math.max(0,Math.min(buttons.length-1,i+(e.key==='ArrowDown'?1:-1)))]?.focus();
  };
  dialog.onclose=()=>{revision++;};
  return {
    async open(phrase=''){
      const ticket=++revision;
      input.value=phrase;index=new Map();results.replaceChildren();status.textContent='Reading manuscript…';
      dialog.querySelector('[data-scope]').textContent=scopeLabel();if(!dialog.open)dialog.showModal();input.focus();
      try{const source=await buildIndex(()=>ticket===revision);
        if(ticket!==revision||!dialog.open)return;index=source.index;labels=source.labels;search();
      }catch(e){if(ticket===revision)status.textContent=e.message;}
    },
    showReturn(){bar.hidden=false;again.hidden=true;},
    clear(){revision++;if(dialog.open)dialog.close();bar.hidden=true;again.hidden=true;CSS.highlights?.delete('reader-found');}
  };
}
