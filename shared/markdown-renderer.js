import {checklistMarker} from './card-checklist.js';
function appendInline(parent, text, configureLink) {
  const tokenPattern = /(\[([^\]]+)\]\(([^)]+)\)|\*\*([^*]+)\*\*|__([^_]+)__|\*([^*]+)\*|_([^_]+)_|`([^`]+)`)/g;
  let cursor = 0;
  let match;

  while ((match = tokenPattern.exec(text))) {
    if (match.index > cursor) parent.append(document.createTextNode(text.slice(cursor, match.index)));

    if (match[2] != null) {
      const anchor = document.createElement("a");
      anchor.textContent = match[2];
      configureLink(anchor, match[3]);
      parent.append(anchor);
    } else if (match[4] != null || match[5] != null) {
      const strong = document.createElement("strong");
      strong.textContent = match[4] ?? match[5];
      parent.append(strong);
    } else if (match[6] != null || match[7] != null) {
      const emphasis = document.createElement("em");
      emphasis.textContent = match[6] ?? match[7];
      parent.append(emphasis);
    } else {
      const code = document.createElement("code");
      code.textContent = match[8];
      parent.append(code);
    }
    cursor = tokenPattern.lastIndex;
  }

  if (cursor < text.length) parent.append(document.createTextNode(text.slice(cursor)));
}

function isBlockStart(line) {
  return /^\s*(#{1,6})\s+/.test(line)
    || /^\s*([-*_])(?:\s*\1){2,}\s*$/.test(line)
    || /^\s*>/.test(line)
    || /^\s*[-*+]\s+/.test(line)
    || /^\s*\d+[.)]\s+/.test(line)
    || /^\s*```/.test(line);
}

export function renderMarkdown(source, container, configureLink, options={}) {
  container.replaceChildren();
  const lines = String(source || "").replace(/\r\n?/g, "\n").split("\n");
  let index = 0;

  while (index < lines.length) {
    const line = lines[index];
    if (!line.trim()) {
      index += 1;
      continue;
    }

    const fence = line.match(/^\s*```\s*([\w-]*)\s*$/);
    if (fence) {
      const codeLines = [];
      index += 1;
      while (index < lines.length && !/^\s*```\s*$/.test(lines[index])) {
        codeLines.push(lines[index]);
        index += 1;
      }
      if (index < lines.length) index += 1;
      const pre = document.createElement("pre");
      const code = document.createElement("code");
      code.textContent = codeLines.join("\n");
      pre.append(code);
      container.append(pre);
      continue;
    }

    const checklist=checklistMarker(line);
    if(checklist){
      const lineIndex=index,paragraphLines=[checklist.text];index++;
      while(index<lines.length && lines[index].trim()){paragraphLines.push(lines[index]);index++;}
      const row=document.createElement('div');row.className='card-checklist-item';
      const label=document.createElement('div'),input=document.createElement('input'),text=document.createElement('span');
      label.className='card-checklist-row';text.id=`checklist-text-${crypto.randomUUID()}`;
      input.type='checkbox';input.checked=checklist.checked;input.disabled=!options.onChecklistChange;input.dataset.checklistLine=String(lineIndex);
      appendInline(text,paragraphLines.join(' '),configureLink);label.append(input,text);row.append(label);container.append(row);
      input.setAttribute('aria-labelledby',text.id);
      input.onchange=async()=>{
        const checked=input.checked;const boxes=[...container.querySelectorAll('input[data-checklist-line]')];boxes.forEach(b=>b.disabled=true);
        row.querySelector('[role=alert]')?.remove();
        try{await options.onChecklistChange(lineIndex,checked);}
        catch(e){input.checked=checklist.checked;const message=document.createElement('small');message.setAttribute('role','alert');message.textContent=e.message;row.append(message);}
        finally{boxes.forEach(b=>b.disabled=false);}
      };
      continue;
    }

    const heading = line.match(/^\s*(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (heading) {
      const element = document.createElement(`h${heading[1].length}`);
      appendInline(element, heading[2], configureLink);
      container.append(element);
      index += 1;
      continue;
    }

    if (/^\s*([-*_])(?:\s*\1){2,}\s*$/.test(line)) {
      container.append(document.createElement("hr"));
      index += 1;
      continue;
    }

    if (/^\s*>/.test(line)) {
      const quoteLines = [];
      while (index < lines.length && /^\s*>/.test(lines[index])) {
        quoteLines.push(lines[index].replace(/^\s*>\s?/, ""));
        index += 1;
      }
      const quote = document.createElement("blockquote");
      appendInline(quote, quoteLines.join(" "), configureLink);
      container.append(quote);
      continue;
    }

    const unordered = line.match(/^\s*[-*+]\s+(.+)/);
    const ordered = line.match(/^\s*\d+[.)]\s+(.+)/);
    if (unordered || ordered) {
      const list = document.createElement(ordered ? "ol" : "ul");
      const itemPattern = ordered ? /^\s*\d+[.)]\s+(.+)/ : /^\s*[-*+]\s+(.+)/;
      while (index < lines.length) {
        const item = lines[index].match(itemPattern);
        if (!item) break;
        const listItem = document.createElement("li");
        appendInline(listItem, item[1], configureLink);
        list.append(listItem);
        index += 1;
      }
      container.append(list);
      continue;
    }

    const paragraphLines = [line.trim()];
    index += 1;
    while (index < lines.length && lines[index].trim() && !isBlockStart(lines[index])) {
      paragraphLines.push(lines[index].trim());
      index += 1;
    }
    const paragraph = document.createElement("p");
    appendInline(paragraph, paragraphLines.join(" "), configureLink);
    container.append(paragraph);
  }

  if (!container.childNodes.length) {
    const empty = document.createElement("p");
    empty.className = "card-empty";
    empty.textContent = "This card is empty.";
    container.append(empty);
  }
}
