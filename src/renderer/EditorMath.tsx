import {useEffect,useRef,useState} from 'react';
import {NodeViewWrapper,type NodeViewProps} from '@tiptap/react';
import {SourcePopover} from './SourcePopover';
import {TextSelection} from '@tiptap/pm/state';
import {mathHtml} from './math';
import {ui} from '../text/ui';
export function EditorMath({node,editor,selected,getPos}:NodeViewProps){
  const [anchor,setAnchor]=useState<HTMLElement|null>(null),latex=String(node.attrs.latex);
  const block=node.type.name==='mathBlock',trigger=useRef<HTMLSpanElement>(null);
  useEffect(()=>{if(selected&&(!block||!node.attrs.latex)&&trigger.current){setAnchor(trigger.current);}},[block,selected,node.attrs.latex]);
  function change(value:string){
    const pos=getPos();if(pos===undefined||editor.isDestroyed)return;
    const {state,view}=editor;
    if(state.doc.nodeAt(pos)?.type===node.type)view.dispatch(state.tr.setNodeAttribute(pos,'latex',value));
  }
  function plain(){
    const pos=getPos();if(pos===undefined||editor.isDestroyed)return;
    const {state,view,schema}=editor;
    const text=latex?[schema.text(latex)]:[],replacement=block?schema.nodes.paragraph.create(null,text):text;
    const tr=state.tr.replaceWith(pos,pos+node.nodeSize,replacement);
    view.dispatch(tr.setSelection(TextSelection.create(tr.doc,pos+latex.length+Number(block))));view.focus();
  }
  function save(){
    setAnchor(null);
    const pos=getPos();if(pos===undefined){editor.commands.focus(undefined,{scrollIntoView:false});return;}
    const after=pos+node.nodeSize;
    if(block&&!editor.state.doc.nodeAt(after)?.isTextblock)editor.commands.insertContentAt(after,{type:'paragraph'});
    editor.commands.focus(after+(block?1:0),{scrollIntoView:false});
  }
  return <NodeViewWrapper as={block?'div':'span'} className={'editor-math '+(block?'is-block':'is-inline')+(anchor?' is-editing':'')} contentEditable={false}>
    <span ref={trigger} className="math-render" role="button" tabIndex={0} aria-label={ui.math.edit} aria-haspopup="dialog" aria-expanded={!!anchor} data-tooltip={anchor?undefined:ui.math.edit} onClick={e=>{
      if(!block&&e.detail&&e.clientX-e.currentTarget.getBoundingClientRect().left<4){
        const pos=getPos();if(pos!==undefined)editor.chain().setTextSelection(pos).focus(undefined,{scrollIntoView:false}).run();return;
      }
      setAnchor(e.currentTarget);
    }} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setAnchor(e.currentTarget);}}} dangerouslySetInnerHTML={{__html:latex?mathHtml(latex,block):'<span class="muted">'+ui.math.add+'</span>'}}/>
    {anchor&&<SourcePopover anchor={anchor} label={ui.math.title} inputLabel={ui.math.input} value={latex} onChange={change} onPlain={plain} onDone={save} onClose={()=>setAnchor(null)}/>}
  </NodeViewWrapper>;
}
