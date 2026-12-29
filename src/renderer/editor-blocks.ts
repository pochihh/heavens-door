import type {JSONContent} from '@tiptap/core';
import type {Node as PMNode} from '@tiptap/pm/model';
export const isList=(node:{type?:string})=>['bulletList','orderedList','taskList'].includes(node.type??'');
export const isItem=(node:{type?:string})=>node.type==='listItem'||node.type==='taskItem';
export interface EditorBlock {path:number[];from:number;to:number;depth:number;item:boolean}
export function editorDropBoundaries<T extends {target:Pick<EditorBlock,'path'|'depth'|'item'>;r:{top:number;bottom:number}}>(blocks:T[],depth:number){
  const groups=new Map<string,T[]>();
  for(const block of blocks){const key=block.target.path.slice(0,-1).join('/');const group=groups.get(key)??[];group.push(block);groups.set(key,group);}
  const boundaries:(T&{edge:'before'|'after';y:number})[]=[];
  for(const group of groups.values())group.forEach((block,i)=>{
    // A list between two paragraphs belongs to a different group and occupies the gap.
    const index=block.target.path.at(-1)!;
    const previous=group[i-1]?.target.path.at(-1)===index-1?group[i-1]:undefined;
    const next=group[i+1]?.target.path.at(-1)===index+1;
    boundaries.push({...block,edge:'before',y:previous?(previous.r.bottom+block.r.top)/2:block.r.top});
    // An indented drop is a different operation, so keep its own destination.
    if(!next||block.target.item&&depth>block.target.depth)boundaries.push({...block,edge:'after',y:block.r.bottom});
  });
  return boundaries;
}
// Both an editor and a read-only card use viewport pixels for the line and the hit test.
export function editorDropPosition<T extends {path:number[];depth:number;item:boolean}>(rows:{target:T;r:DOMRect}[],y:number,depth:number,scale:number){
  const step=24*scale;
  let best: {target:T;edge:'before'|'after';nest:boolean;left:number;top:number;width:number}|undefined;
  let distance=Infinity;
  for(const {target,r,edge,y:top} of editorDropBoundaries(rows,depth)){
    if(target.depth>depth)continue;
    const nest=target.item&&depth>target.depth&&edge==='after';
    const score=Math.abs(y-top)+Math.abs(target.depth+Number(nest)-depth)*step/2;
    if(score>=distance)continue;
    const offset=nest?step:0;
    best={target,edge,nest,left:r.left+offset,top,width:Math.max(12,r.width-offset)};
    distance=score;
  }
  return best;
}
export function positionDropMarker(marker:HTMLElement,{left,top,width}:{left:number;top:number;width:number}){
  marker.hidden=false;
  Object.assign(marker.style,{left:left+'px',top:top+'px',width:width+'px'});
}
export function editorBlocks(doc:PMNode){
  const blocks:EditorBlock[]=[];
  const walk=(node:PMNode,path:number[],pos:number,depth:number)=>{
    if(isList({type:node.type.name}))node.forEach((child,offset,i)=>walk(child,[...path,i],pos+1+offset,depth));
    else{
      const item=isItem({type:node.type.name});blocks.push({path,from:pos,to:pos+node.nodeSize,depth,item});
      if(item)node.forEach((child,offset,i)=>{if(isList({type:child.type.name}))walk(child,[...path,i],pos+1+offset,depth+1);});
    }
  };
  doc.forEach((node,pos,i)=>{if(i)walk(node,[i],pos,0);});return blocks;
}
const at=(doc:JSONContent,path:number[])=>path.reduce((node,i)=>node.content![i],doc);
const prefix=(a:number[],b:number[])=>a.length<=b.length&&a.every((v,i)=>v===b[i]);
// A selection moves complete blocks. Selecting a parent also carries its descendants.
export function selectedEditorBlocks(doc:PMNode,selection:{from:number;to:number},anchor:EditorBlock){
  if(selection.from===selection.to)return [anchor];
  const selected=editorBlocks(doc).filter(block=>{
    const node=doc.nodeAt(block.from)!;
    let ownEnd=block.to;
    if(block.item)node.forEach((child,offset)=>{if(isList({type:child.type.name}))ownEnd=Math.min(ownEnd,block.from+1+offset);});
    return selection.from<ownEnd-1&&selection.to>block.from+1;
  }).filter((block,_,all)=>!all.some(parent=>parent!==block&&prefix(parent.path,block.path)));
  return selected.some(block=>prefix(block.path,anchor.path))?selected:[anchor];
}
export function moveEditorBlock(document:JSONContent,source:number[],target:number[],edge:'before'|'after',nest=false){
  return moveEditorBlocks(document,[source],target,edge,nest);
}
export function moveEditorBlocks(document:JSONContent,sources:number[][],target:number[],edge:'before'|'after',nest=false):JSONContent|null{
  const paths=sources.filter((path,i)=>!sources.some((parent,j)=>j!==i&&prefix(parent,path)&&(parent.length<path.length||j<i)))
    .sort((a,b)=>{for(let i=0;i<Math.min(a.length,b.length);i++)if(a[i]!==b[i])return a[i]-b[i];return a.length-b.length;});
  if(!paths.length||!target[0]||paths.some(path=>!path[0]||prefix(path,target)||(target.length===1&&prefix(target,path))))return null;
  const doc=structuredClone(document),destination=at(doc,target),rootTarget=doc.content![target[0]],targetParent=at(doc,target.slice(0,-1));
  const moving=paths.map(path=>({node:at(doc,path),parent:at(doc,path.slice(0,-1))}));
  if(!destination||moving.some(m=>!m.node))return null;
  const items=moving.every(m=>isItem(m.node));
  if(items&&isItem(destination)&&moving.some(m=>m.node.type!==destination.type))return null;
  if(nest&&(!items||!isItem(destination)))return null;
  for(const {node,parent} of moving)parent.content!.splice(parent.content!.indexOf(node),1);
  const prune=(node:JSONContent)=>{node.content?.forEach(prune);if(node.content)node.content=node.content.filter(child=>!isList(child)||!!child.content?.length);};prune(doc);
  if(items&&isItem(destination)){
    if(nest){
      for(const {node,parent} of moving){let list=destination.content?.at(-1);if(!list||list.type!==parent.type){list={type:parent.type,attrs:parent.attrs,content:[]};destination.content??=[];destination.content.push(list);}list.content!.push(node);}
    }else targetParent.content!.splice(targetParent.content!.indexOf(destination)+(edge==='after'?1:0),0,...moving.map(m=>m.node));
  }else{
    const index=doc.content!.indexOf(rootTarget);if(index<0)return null;
    const blocks:JSONContent[]=[];let previous:JSONContent|undefined;
    for(const {node,parent} of moving){if(isItem(node)){if(previous===parent)blocks.at(-1)!.content!.push(node);else blocks.push({type:parent.type,attrs:parent.attrs,content:[node]});previous=parent;}else{blocks.push(node);previous=undefined;}}
    doc.content!.splice(index+(edge==='after'?1:0),0,...blocks);
  }
  return JSON.stringify(doc)===JSON.stringify(document)?null:doc;
}
export function changeEditorBlock(document:JSONContent,path:number[],kind:string):JSONContent|null{
  if(!path[0])return null;
  const doc=structuredClone(document),node=at(doc,path),parent=at(doc,path.slice(0,-1)),index=path.at(-1)!;
  if(kind==='delete'){parent.content!.splice(index,1);for(let depth=path.length-1;depth>0;depth--){const p=path.slice(0,depth),value=at(doc,p);if(!isList(value)||value.content?.length)break;at(doc,p.slice(0,-1)).content!.splice(p.at(-1)!,1);}return doc;}
  if(kind==='duplicate'){parent.content!.splice(index+1,0,structuredClone(node));return doc;}
  if(kind==='blockquote'&&!isItem(node)){
    if(node.type!=='blockquote')parent.content![index]={type:'blockquote',content:[node]};
    return doc;
  }
  if(node.type==='blockquote'){
    const children=node.content??[];
    if(kind==='paragraph'){parent.content!.splice(index,1,...children.map(child=>child.type==='heading'?{type:'paragraph',content:child.content}:child));return doc;}
    const converted=changeEditorBlocks({type:'doc',content:[{type:'paragraph'},...children]},children.map((_,i)=>[i+1]),kind);
    if(!converted)return null;
    parent.content!.splice(index,1,...converted.content!.slice(1));return doc;
  }
  const content=isItem(node)?node.content??[]:[node];
  let first=content[0];
  if(first?.type==='mathBlock')first={type:'paragraph',content:first.attrs?.latex?[{type:'text',text:first.attrs.latex}]:[]};
  if(!first||!['paragraph','heading','codeBlock'].includes(first.type??''))return null;
  const inline=first.content,paragraph:JSONContent={type:'paragraph',content:inline};
  if((kind==='mathBlock'||kind==='codeBlock')&&inline?.some(n=>!['text','hardBreak','mathInline'].includes(n.type??'')))return null;
  const literal=()=>inline?.map(n=>n.type==='hardBreak'?'\n':n.type==='mathInline'?n.attrs?.latex:n.text).join('')??'';
  const asList=['bulletList','orderedList','taskList'].includes(kind);
  const convertLists=(value:JSONContent):JSONContent=>isList(value)?{type:kind,content:value.content?.map(child=>({...child,type:kind==='taskList'?'taskItem':'listItem',attrs:kind==='taskList'?{checked:child.attrs?.checked??false}:undefined,content:child.content?.map(convertLists)}))}:value;
  const next:JSONContent[]=kind==='blockquote'?[{type:'blockquote',content}]:
    kind==='mathBlock'?[{type:'mathBlock',attrs:{latex:literal()}},...content.slice(1)]:
    kind==='codeBlock'?[{type:'codeBlock',content:literal()?[{type:'text',text:literal()}]:[]},...content.slice(1)]:
    asList?[{type:kind,content:[{type:kind==='taskList'?'taskItem':'listItem',...(kind==='taskList'?{attrs:{checked:node.attrs?.checked??false}}:{}),content:[paragraph,...content.slice(1).map(convertLists)]}]}]:[{type:kind.startsWith('heading')?'heading':'paragraph',...(kind.startsWith('heading')?{attrs:{level:Number(kind.slice(-1))}}:{}),content:inline},...content.slice(1)];
  if(isItem(node)){
    const grand=at(doc,path.slice(0,-2)),listIndex=path.at(-2)!,before=parent.content!.slice(0,index),after=parent.content!.slice(index+1);
    grand.content!.splice(listIndex,1,...before.length?[{...parent,content:before}]:[],...next,...after.length?[{...parent,content:after}]:[]);
  }else parent.content!.splice(index,1,...next);
  return doc;
}

export function extractEditorBlocks(document:JSONContent,sources:number[][],href?:string,title=''){
  const paths=sources.filter((path,i)=>!sources.some((parent,j)=>j!==i&&prefix(parent,path)&&(parent.length<path.length||j<i))).sort((a,b)=>{for(let i=0;i<Math.min(a.length,b.length);i++)if(a[i]!==b[i])return a[i]-b[i];return a.length-b.length;});
  if(!paths.length||paths.some(path=>!path[0]))return null;
  const doc=structuredClone(document),moving=paths.map(path=>({node:at(doc,path),parent:at(doc,path.slice(0,-1))}));
  if(moving.some(item=>!item.node||!item.parent))return null;
  const content:JSONContent[]=[];let previous:JSONContent|undefined;
  for(const {node,parent} of moving){if(isItem(node)){if(previous===parent)content.at(-1)!.content!.push(node);else content.push({type:parent.type,attrs:parent.attrs,content:[node]});previous=parent;}else{content.push(node);previous=undefined;}}
  const reference:JSONContent={type:'paragraph',content:[{type:'text',text:title,marks:[{type:'link',attrs:{href}}]}]};
  moving.forEach(({node,parent},i)=>{const index=parent.content!.indexOf(node);parent.content!.splice(index,1,...i||!href?[]:isItem(node)?[{type:node.type,attrs:node.attrs,content:[reference]}]:[reference]);});
  const prune=(node:JSONContent)=>{node.content?.forEach(prune);if(node.content)node.content=node.content.filter(child=>!isList(child)||!!child.content?.length);};prune(doc);
  return {document:doc,content:{type:'doc',content}};
}

export function changeEditorBlocks(document:JSONContent,sources:number[][],kind:string):JSONContent|null {
  const paths=sources.filter((path,i)=>!sources.some((parent,j)=>j!==i&&prefix(parent,path)&&(parent.length<path.length||j<i)))
    .sort((a,b)=>{for(let i=0;i<Math.min(a.length,b.length);i++)if(a[i]!==b[i])return b[i]-a[i];return b.length-a.length;});
  if(!paths.length||paths.some(path=>!path[0]))return null;
  let next=document;
  for(const path of paths){const changed=changeEditorBlock(next,path,kind);if(!changed)return null;next=changed;}
  if(['bulletList','orderedList','taskList'].includes(kind)){
    const merge=(node:JSONContent)=>{node.content?.forEach(merge);const children=node.content??[];
      for(let i=children.length-1;i>0;i--){const a=children[i-1],b=children[i];if(isList(a)&&a.type===b.type&&JSON.stringify(a.attrs??{})===JSON.stringify(b.attrs??{})){a.content!.push(...b.content!);children.splice(i,1);}}
    };merge(next);
  }
  return next;
}

// Join adjacent body blocks. Keep list hierarchy and task checkmarks.
export function mergePrevious(document:JSONContent,path:number[]):JSONContent|null{
  if(path.length>2||path.length===2&&path[1]!==0)return null;
  const i=path[0],nodes=document.content??[],a=nodes[i-1],b=nodes[i];
  const prose=(n:JSONContent)=>n.type==='paragraph'||n.type==='heading';
  if(i<2||!a||!b||![a,b].every(n=>prose(n)||isList(n)))return null;
  let merged:JSONContent;
  if(isList(a)||isList(b)){
    const list=[a,b].find(n=>n.type==='taskList')??(isList(a)?a:b);
    const items=(node:JSONContent):JSONContent[]=>{
      const children=isList(node)?node.content??[]:[{type:'listItem',content:[{type:'paragraph',content:node.content}]}];
      return children.map(item=>list.type==='taskList'&&item.type!=='taskItem'?{...item,type:'taskItem',attrs:{checked:false}}:item);
    };
    merged={...list,content:[...items(a),...items(b)]};
  }else merged={...a,content:[...a.content??[],...a.content?.length&&b.content?.length?[{type:'text',text:' '}]:[],...b.content??[]]};
  return {...document,content:[...nodes.slice(0,i-1),merged,...nodes.slice(i+1)]};
}
