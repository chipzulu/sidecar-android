export function checklistMarker(line){
  const match=String(line).match(/^!(?:[ \t]+|$)(?:\[([ xX])\](?:[ \t]+|$))?(.*)$/);
  return match?{checked:/x/i.test(match[1] || ''),text:match[2]}:null;
}
export function setChecklistState(source,line,checked){
  const parts=source.split(/(\r\n|\r|\n)/),index=line*2,marker=checklistMarker(parts[index]);
  if(!marker)throw new Error('Checklist item changed. Reopen the card before trying again.');
  parts[index]=`! [${checked?'x':' '}] ${marker.text}`;
  return parts.join('');
}

export async function writeCardSource(card,expected,source,project){
  return navigator.locks.request(`story-sidecar-card:${project}:${card.key}`,async()=>{
    if(await (await card.handle.getFile()).text()!==expected)throw new Error('This card changed since it was displayed. Reopen or refresh the card before trying again. Your other changes have not been overwritten.');
    let writer;
    try{
      try{writer=await card.handle.createWritable({mode:'exclusive'});}catch(e){if(e.name!=='TypeError')throw e;writer=await card.handle.createWritable();}
      await writer.write(source);await writer.close();
    }catch(e){try{await writer?.abort();}catch{}throw e;}
  });
}
