import {memo,useEffect,useRef,useState,useSyncExternalStore} from 'react';
import {cachedDiagram,requestDiagram,type DiagramPreview,type DiagramTheme} from './mermaid';
import {ui} from '../text/ui';

const themeListeners=new Set<()=>void>();let themes:MutationObserver|undefined;
function subscribeTheme(listener:()=>void){
 if(!themeListeners.size){themes=new MutationObserver(()=>themeListeners.forEach(notify=>notify()));themes.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});}
 themeListeners.add(listener);return ()=>{themeListeners.delete(listener);if(!themeListeners.size)themes?.disconnect();};
}
const currentTheme=():DiagramTheme=>document.documentElement.dataset.theme==='dark'?'dark':'default';
const visibility=new Map<Element,(visible:boolean)=>void>();let observer:IntersectionObserver|undefined;
function observe(element:Element,notify:(visible:boolean)=>void){
 observer??=new IntersectionObserver(entries=>{for(const entry of entries)visibility.get(entry.target)?.(entry.isIntersecting);});
 visibility.set(element,notify);observer.observe(element);return ()=>{visibility.delete(element);observer!.unobserve(element);};
}
export const MermaidDiagram=memo(function MermaidDiagram({source}:{source:string}){
 const ref=useRef<HTMLDivElement>(null),theme=useSyncExternalStore(subscribeTheme,currentTheme),[visible,setVisible]=useState(false),[state,setState]=useState<{source:string;theme:DiagramTheme;value:DiagramPreview}>();
 const value=state?.source===source&&state.theme===theme?state.value:cachedDiagram(source,theme);
 useEffect(()=>observe(ref.current!,setVisible),[]);
 useEffect(()=>{
  if(!visible||!source.trim())return;
  let cancel=()=>{};
  const timer=setTimeout(()=>{cancel=requestDiagram(source,theme,value=>setState({source,theme,value}));},cachedDiagram(source,theme)?0:150);
  return ()=>{clearTimeout(timer);cancel();};
 },[source,theme,visible]);
 return <div ref={ref} className="mermaid-diagram" data-ready={!source.trim()||!!value} aria-busy={!!source.trim()&&!value}>
  {!source.trim()?<span className="muted">{ui.mermaid.add}</span>:value?.image?<img src={value.image} width={value.width} height={value.height} alt={ui.mermaid.diagram} draggable={false}/>:value?.error?<div className="diagram-error" role="alert"><strong>{ui.mermaid.invalid}</strong><pre>{value.error}</pre></div>:<span className="muted">{ui.mermaid.rendering}</span>}
 </div>;
});
