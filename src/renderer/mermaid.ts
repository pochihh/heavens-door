import {ui} from '../text/ui';
export type DiagramTheme='dark'|'default';
export type DiagramPreview={image:string;width:number;height:number;error?:never}|{error:string;image?:never};
type Entry={source:string;theme:DiagramTheme;listeners:Set<(value:DiagramPreview)=>void>;result?:DiagramPreview;bytes:number};
const cache=new Map<string,Entry>(),queue:Entry[]=[];
const maxSource=50_000,maxBytes=8*1024*1024;
let bytes=0,running=false,nextId=0;
const key=(source:string,theme:DiagramTheme)=>theme+'\0'+source;
export function cachedDiagram(source:string,theme:DiagramTheme){return cache.get(key(source,theme))?.result;}
export function requestDiagram(source:string,theme:DiagramTheme,listener:(value:DiagramPreview)=>void){
 if(source.length>maxSource){listener({error:ui.mermaid.tooLarge});return ()=>{};}
 const id=key(source,theme);let entry=cache.get(id);
 if(!entry){entry={source,theme,listeners:new Set(),bytes:0};cache.set(id,entry);queue.push(entry);}
 else {cache.delete(id);cache.set(id,entry);}
 entry.listeners.add(listener);
 if(entry.result)listener(entry.result);else void drain();
 return ()=>{entry.listeners.delete(listener);};
}
async function drain(){
 if(running)return;running=true;
 try{while(queue.length){
  const entry=queue.shift()!,id=key(entry.source,entry.theme);
  if(!entry.listeners.size){cache.delete(id);continue;}
  let result:DiagramPreview;
  try{
   const {default:mermaid}=await import('mermaid');
   // Initialize inside the serial render queue: theme changes cannot race another render.
   mermaid.initialize({startOnLoad:false,theme:entry.theme,securityLevel:'strict',suppressErrorRendering:true,maxTextSize:maxSource,maxEdges:500,htmlLabels:false,fontFamily:'Helvetica, Arial, sans-serif'});
   const container=document.createElement('div');container.style.cssText='position:fixed;left:-100000px;top:0;width:1200px;visibility:hidden;pointer-events:none';container.setAttribute('aria-hidden','true');document.body.append(container);
   try{
    const {svg}=await mermaid.render('door-diagram-'+(++nextId),entry.source,container);
    const root=new DOMParser().parseFromString(svg,'image/svg+xml').documentElement,box=root.getAttribute('viewBox')?.trim().split(/[ ,]+/).map(Number);
    if(root.localName!=='svg'||!box||box.length!==4||!box.every(Number.isFinite)||box[2]<=0||box[3]<=0)throw Error(ui.mermaid.renderFailed);
    root.setAttribute('width',String(box[2]));root.setAttribute('height',String(box[3]));
    // An SVG image isolates diagram styles and disables scripts and external resources.
    const image='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(root));
    result=image.length*2>maxBytes?{error:ui.mermaid.tooLarge}:{image,width:box[2],height:box[3]};
   }finally{container.remove();}
  }catch(error){result={error:(error instanceof Error?error.message:String(error)).slice(0,1200)};}
  entry.result=result;entry.bytes=2*(id.length+(result.image??result.error??'').length);bytes+=entry.bytes;
  for(const listener of entry.listeners)listener(result);
  for(const [oldId,old] of cache){if(cache.size<=64&&bytes<=maxBytes)break;if(!old.result)continue;cache.delete(oldId);bytes-=old.bytes;}
 }}finally{running=false;}
}
