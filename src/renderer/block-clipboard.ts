import {moveCardLinks} from '../card-links';

// Only trust the source path and Markdown from our own still-current clipboard entry.
let copied:{id:string;root:string;path:string;source:string}|undefined;
export function copyBlocks(root:string,path:string,source:string,data?:DataTransfer,html?:string){
  const id=crypto.randomUUID();
  copied={id,root,path,source};
  const pre=document.createElement('pre');pre.textContent=source;
  const rich='<div data-door-blocks="'+id+'">'+(html||pre.outerHTML)+'</div>';
  if(data){data.setData('text/plain',source);data.setData('text/html',rich);return;}
  return navigator.clipboard.write([new ClipboardItem({'text/plain':new Blob([source],{type:'text/plain'}),'text/html':new Blob([rich],{type:'text/html'})})]);
}
export function pastedBlocks(root:string,path:string,data:DataTransfer|null){
  if(copied&&root===copied.root&&data?.getData('text/html').includes('data-door-blocks="'+copied.id+'"'))return moveCardLinks(copied.source,copied.path,path,p=>p);
}
