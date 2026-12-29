import {EditorMermaid} from './EditorMermaid';
import {ProgressBlock} from './ProgressBlock';
import {NodeViewWrapper,NodeViewContent,type NodeViewProps} from '@tiptap/react';
import {CodeBlockContent} from './CodeBlockContent';
import {ViewBlock} from './ViewBlock';
export function ViewBlockNode(props:NodeViewProps&{path?:string}){
  const {node,editor,getPos,deleteNode,updateAttributes,path}=props;
  if(node.attrs.language==='mermaid')return <EditorMermaid {...props}/>;
  if(node.attrs.language==='sp-bar')return <ProgressBlock node={node} editor={editor}/>;
  if(node.attrs.language!=='view-block')return <CodeBlockContent node={node} editor={editor} updateAttributes={updateAttributes}/>;
  let blockIndex=0;const position=getPos();editor.state.doc.forEach((node,pos)=>{if(position!==undefined&&pos<position&&node.type.name==='codeBlock'&&node.attrs.language==='view-block')blockIndex++;});
  return <NodeViewWrapper><NodeViewContent hidden aria-hidden="true" contentEditable={false} style={{display:"none"}}/><ViewBlock path={path} blockIndex={blockIndex} source={node.textContent} onRemove={deleteNode} onDuplicate={source=>{const pos=getPos();if(pos!==undefined)editor.commands.insertContentAt(pos+node.nodeSize,[{type:'codeBlock',attrs:{language:'view-block'},content:[{type:'text',text:source}]}]);}} onChange={source=>{
    const pos=getPos();if(pos===undefined)return;
    editor.view.dispatch(editor.state.tr.replaceWith(pos+1,pos+node.nodeSize-1,source?editor.schema.text(source):[]));
  }}/></NodeViewWrapper>;
}
