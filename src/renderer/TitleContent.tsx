import {useLayoutEffect,useMemo,useRef,useState,type HTMLAttributes,type ReactNode} from 'react';
import {useDocumentLinks} from './DocumentLink';
import {MermaidDiagram} from './MermaidDiagram';
import {ViewBlock} from './ViewBlock';
import {createPortal} from 'react-dom';
// The metadata slot is UI only: it never becomes Markdown or an editor node.
export function titleSlot(){const slot=document.createElement('div');slot.className='card-metadata';slot.contentEditable='false';return slot;}
export function TitleContent({html,afterTitle,path,...props}:{html:string;path?:string;afterTitle?:ReactNode}&HTMLAttributes<HTMLDivElement>){
  const links=useDocumentLinks(path??'');
  // YAML changes update the existing portals, not the surrounding rendered document.
  const selector='pre:has(> code.language-view-block),pre:has(> code.language-mermaid)';
  const content=useMemo(()=>{const template=document.createElement('template');template.innerHTML=html;
    let blockIndex=0;const sources=[...template.content.querySelectorAll<HTMLPreElement>(selector)].map(pre=>{const mermaid=!!pre.querySelector('code.language-mermaid'),source=mermaid?(pre.textContent??'').replace(/\n$/,''):pre.textContent??'',index=mermaid?-1:blockIndex++;pre.closest('.editor-code-block')?.replaceWith(pre);pre.hidden=true;pre.firstElementChild!.textContent='';return {source,mermaid,index};});
    return {html:template.innerHTML,sources};
  },[html]);
  const ref=useRef<HTMLDivElement>(null),[slot]=useState(titleSlot),[slots,setSlots]=useState<HTMLElement[]>([]);
  useLayoutEffect(()=>{const next=[...(ref.current?.querySelectorAll<HTMLPreElement>(selector)??[])].map((pre,i)=>{
    const target=slots[i]??document.createElement('div');target.className=content.sources[i].mermaid?'mermaid-preview':'view-block-preview';pre.after(target);return target;
  });setSlots(next);},[content.html]);
  useLayoutEffect(()=>{if(afterTitle){const heading=ref.current?.querySelector(':scope > h1');if(heading?.nextElementSibling!==slot)heading?.after(slot);}else slot.remove();},[content.html,afterTitle,slot]);
  return <><div {...props} onClick={e=>{if(!links.click(e))props.onClick?.(e);}} onContextMenu={e=>{if(!links.onContextMenu(e))props.onContextMenu?.(e);}} ref={ref} dangerouslySetInnerHTML={{__html:content.html}}/>{links.picker}{afterTitle&&createPortal(afterTitle,slot)}{slots.map((target,i)=>i<content.sources.length&&createPortal(content.sources[i].mermaid?<MermaidDiagram source={content.sources[i].source}/>:<ViewBlock path={path} blockIndex={content.sources[i].index} source={content.sources[i].source}/>,target,path+'\0'+i))}</>;
}
