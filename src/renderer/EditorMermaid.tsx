import {useEffect,useRef,useState} from 'react';
import {NodeViewContent,NodeViewWrapper,type NodeViewProps} from '@tiptap/react';
import {SourcePopover} from './SourcePopover';
import {MermaidDiagram} from './MermaidDiagram';
import {ui} from '../text/ui';
export function EditorMermaid({node,editor,getPos}:NodeViewProps){
 const [anchor,setAnchor]=useState<HTMLElement|null>(null),trigger=useRef<HTMLDivElement>(null),source=node.textContent;
 useEffect(()=>{const pos=getPos();if(!source&&pos!==undefined&&editor.state.selection.from===pos+1)setAnchor(trigger.current);},[source,editor,getPos]);
 const change=(value:string)=>{const pos=getPos();if(pos===undefined||editor.isDestroyed)return;const current=editor.state.doc.nodeAt(pos);if(!current||current.textContent===value)return;editor.view.dispatch(editor.state.tr.replaceWith(pos+1,pos+current.nodeSize-1,value?editor.schema.text(value):[]));};
 const done=()=>{setAnchor(null);const pos=getPos();if(pos===undefined||editor.isDestroyed)return;const after=pos+editor.state.doc.nodeAt(pos)!.nodeSize;if(!editor.state.doc.nodeAt(after)?.isTextblock)editor.commands.insertContentAt(after,{type:'paragraph'});editor.commands.focus(after+1,{scrollIntoView:false});};
 return <NodeViewWrapper className={'editor-mermaid'+(anchor?' is-editing':'')} contentEditable={false}>
  <NodeViewContent hidden aria-hidden="true" contentEditable={false} style={{display:'none'}}/>
  <div ref={trigger} className="math-render" role="button" tabIndex={0} aria-label={ui.mermaid.edit} aria-haspopup="dialog" aria-expanded={!!anchor} data-tooltip={anchor?undefined:ui.mermaid.edit} onClick={e=>setAnchor(e.currentTarget)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setAnchor(e.currentTarget);}}}><MermaidDiagram source={source}/></div>
  {anchor&&<SourcePopover anchor={anchor} label={ui.mermaid.title} inputLabel={ui.mermaid.input} value={source} onChange={change} onDone={done} onClose={()=>setAnchor(null)} wide/>}
 </NodeViewWrapper>;
}
