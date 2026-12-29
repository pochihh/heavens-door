import type {Board,BlockInsertion} from '../shared';
import {editorDropPosition,positionDropMarker} from './editor-blocks';
import {overlayContainer} from './Overlays';

export interface DocumentDrag {fragment?:import('../shared').BlockTransfer['fragment'];imagePlacement?:string;copy?:boolean;blocks?:import('../shared').ExtractedBlocks;note?:{id:string;expected:string};key:string;path?:string;source?:string;placement?:string;selection?:{ids:string[];folders:string[];board:Board;offset:{x:number;y:number}}}

export interface DocumentDrop extends DocumentDrag {insertion?:BlockInsertion;targetCard?:string;folder:string;kind:'board'|'folder';intoBoard?:boolean;atPointer?:boolean;x:number;y:number;screenX:number;screenY:number}
let highlighted:HTMLElement|null=null;
let hoverTab:HTMLElement|null=null,hoverTimer:ReturnType<typeof setTimeout>|undefined,navigated=false;
export function documentDragNavigated(){return navigated;}
export function clearDocumentNavigation(){clearTimeout(hoverTimer);hoverTimer=undefined;hoverTab=null;navigated=false;}
function hoverDocumentTab(hits:Element[]){
  const tab=hits.map(el=>el.closest<HTMLElement>('[data-tab-family="main"] [data-tab-key]')).find(Boolean)??null;
  if(tab===hoverTab)return;clearTimeout(hoverTimer);hoverTimer=undefined;hoverTab=tab;
  if(tab&&!tab.classList.contains('active-tab'))hoverTimer=setTimeout(()=>{
    if(!tab.isConnected)return;navigated=true;
    window.dispatchEvent(new CustomEvent('door:document-hover-tab',{detail:{group:tab.closest<HTMLElement>('[data-tab-group]')?.dataset.tabGroup,key:tab.dataset.tabKey}}));
  },650);
}
type CardRow={path:number[];index:number;depth:number;item:boolean};
function cardPosition(card:HTMLElement,x:number,y:number){
  const body=card.querySelector<HTMLElement>('.card-preview,.document-preview,.editor-body .tiptap');
  if(!body||body.dataset.ready==='false'||card.matches('.collapsed,[data-overview]'))return;
  const title=body.querySelector<HTMLElement>(':scope > .card-title');
  if(!title)return;
  const scale=body.offsetWidth?body.getBoundingClientRect().width/body.offsetWidth:1;
  const rows:{target:CardRow;r:DOMRect}[]=[];
  function collect(parent:HTMLElement,path:number[]){
    // Metadata, decoration widgets and the hidden source behind diagrams aren't blocks.
    const children=[...parent.children].filter((el):el is HTMLElement=>el instanceof HTMLElement&&!el.hidden&&el!==title&&!el.matches('.card-metadata,.ProseMirror-widget,.ProseMirror-gapcursor'));
    for(const [i,el] of children.entries()){
      if(el.matches('ul,ol'))collect(el,[...path,i]);
      else if(el.matches('li')||!path.length){
        const item=el.matches('li'),depth=item?(path.length-1)/2:0;
        const target={path:[...path,i],item,index:rows.length,depth};
        rows.push({target,r:el.getBoundingClientRect()});
        if(item)collect(el.querySelector<HTMLElement>(':scope > label + div')??el,target.path);
      }
    }
  }
  collect(body,[]);
  const clip=body.closest<HTMLElement>('.editor-body')??body,box=clip.getBoundingClientRect(),heading=title.getBoundingClientRect();
  const base=rows.find(row=>row.target.item)?.r.left??heading.left;
  // Measure horizontal movement from the receiving list, independent of the source card's zoom.
  const depth=Math.max(0,Math.round((x-base)/(24*scale)));
  const choice=editorDropPosition(rows,y,depth,scale);
  const insertion=choice?{index:choice.target.index,count:rows.length,edge:choice.edge,depth:choice.target.depth,nest:choice.nest,revision:card.dataset.dropRevision??''}:undefined;
  const line=choice??{left:heading.left,top:heading.bottom,width:heading.width};
  return {insertion,clip,line:{...line,top:Math.max(box.top,Math.min(box.bottom-3,line.top))}};
}

let marker:HTMLElement|undefined,scrollFrame=0;
function clearCardMarker(){
  if(scrollFrame)cancelAnimationFrame(scrollFrame);
  scrollFrame=0;marker?.remove();marker=undefined;
}
function showCardMarker(card:HTMLElement,x:number,y:number){
  if(scrollFrame)cancelAnimationFrame(scrollFrame);
  scrollFrame=0;
  const position=cardPosition(card,x,y);
  if(!position){clearCardMarker();return;}
  if(!marker){
    marker=document.createElement('div');marker.className='editor-block-drop';marker.setAttribute('aria-hidden','true');
    overlayContainer(card).append(marker);
  }
  positionDropMarker(marker,position.line);
  const {clip}=position,box=clip.getBoundingClientRect(),margin=Math.min(28,box.height/4);
  const dy=y<box.top+margin?-8:y>box.bottom-margin?8:0;
  if(dy&&clip.scrollHeight>clip.clientHeight)scrollFrame=requestAnimationFrame(()=>{
    const before=clip.scrollTop;clip.scrollTop+=dy;
    if(clip.scrollTop!==before&&card.isConnected)showCardMarker(card,x,y);
  });
}
export function clearDocumentDrop(){clearCardMarker();highlighted?.classList.remove('document-drop-target');highlighted=null;}
const dropKind=(target:HTMLElement,drag:DocumentDrag)=>drag.selection&&drag.selection.ids.length>1&&target.dataset.dropBoard==='true'?'board':target.dataset.dropKind;
export function documentDrag(source:HTMLElement,key=source.dataset.fileKey):DocumentDrag|null {
  const value=source.dataset.dragKey??key;
  return value&&/^(card:|board:|file:)/.test(value)?{key:value,path:source.dataset.dragPath,source:source.dataset.sourceBoard,placement:source.dataset.placement}:null;
}
export function documentDropTarget(drag:DocumentDrag,x:number,y:number,exclude?:HTMLElement,hits?:Element[]):HTMLElement|null {
  if(!document.elementsFromPoint)return null;
  const board=drag.key.startsWith('board:'),path=board?drag.key.slice(6):drag.path??(drag.key.startsWith('file:')?drag.key.slice(5):undefined);
  if(board&&!path)return null;
  const visible=(hits??document.elementsFromPoint(x,y)).filter(hit=>!hit.closest('.drag-phantom,.board-placement.dragging,.editor-block-phantom'));
  if(drag.fragment||drag.imagePlacement){
    const top=visible[0]?.closest<HTMLElement>('[data-drop-card],.board-placement,.canvas');
    if(top?.dataset.dropCard)return top.dataset.dropCard===drag.path?null:top;
  }
  const targets=[...new Set(visible.filter(hit=>!exclude?.contains(hit)).map(hit=>hit.closest<HTMLElement>('[data-drop-folder]')).filter((target):target is HTMLElement=>!!target&&!exclude?.contains(target)))];
  // A modal asset reader covers the board during note extraction; hit-test the board beneath it.
  if(drag.note)for(const target of document.querySelectorAll<HTMLElement>('.canvas[data-drop-folder],.board-tile[data-drop-folder]')){const r=target.getBoundingClientRect(),clip=target.closest('.canvas')?.getBoundingClientRect();if(clip&&(x<clip.left||x>clip.right||y<clip.top||y>clip.bottom))continue;if(r.width&&r.height&&x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom&&!targets.includes(target))targets.push(target);}
  // The containing canvas must not win over a child board underneath the dragged item.
  targets.sort((a,b)=>Number(a.classList.contains('canvas'))-Number(b.classList.contains('canvas')));
  for(const target of targets){
    const folder=target.dataset.dropFolder!,kind=dropKind(target,drag);
    if((drag.note||drag.blocks||drag.fragment)&&kind!=='board')continue;
    if(kind!=='board'&&kind!=='folder'||folder===drag.source&&kind==='board'&&(!!drag.placement||!board||!target.classList.contains('canvas')))continue;
    if(drag.selection&&(kind!=='board'&&drag.selection.ids.length>1||folder===drag.source||drag.selection.folders.some(p=>folder===p||folder.startsWith(p+'/'))))continue;
    if(path&&(folder===path||folder.startsWith(path+'/')||kind==='folder'&&folder===path.split('/').slice(0,-1).join('/')))continue;
    if(folder.split('/').some(part=>part.startsWith('.')||part==='node_modules'))continue;
    // Row middles mean “put inside”; the gaps keep their reorder behavior.
    if(target.classList.contains('tree-row')){const r=target.getBoundingClientRect();if(y<r.top+r.height*.25||y>r.bottom-r.height*.25)continue;}
    return target;
  }
  return null;
}
export function previewDocumentDrop(drag:DocumentDrag,x:number,y:number,exclude?:HTMLElement){
  const hits=document.elementsFromPoint?.(x,y)??[];hoverDocumentTab(hits);
  const target=documentDropTarget(drag,x,y,exclude,hits);
  if(target!==highlighted){clearDocumentDrop();highlighted=target;target?.classList.add('document-drop-target');}
  if(target?.dataset.dropCard)showCardMarker(target,x,y);
  return !!target;
}
export function dropDocumentAt(drag:DocumentDrag,x:number,y:number,exclude?:HTMLElement){
  const target=documentDropTarget(drag,x,y,exclude),intoBoard=!!target&&target.matches('.board-tile,.canvas');
  const insertion=target?.dataset.dropCard?cardPosition(target,x,y)?.insertion:undefined;
  clearDocumentDrop();clearDocumentNavigation();if(!target)return false;
  let point={x:80,y:80};
  if(target.classList.contains('canvas')){
    const world=target.querySelector<HTMLElement>('.board-world'),r=target.getBoundingClientRect();
    if(world){const m=new DOMMatrix(getComputedStyle(world).transform);point={x:(x-r.left-m.e)/m.a,y:(y-r.top-m.f)/m.d};}
  }
  window.dispatchEvent(new CustomEvent<DocumentDrop>('door:document-drop',{detail:{...drag,insertion,targetCard:target.dataset.dropCard,folder:target.dataset.dropFolder??'',kind:target.dataset.dropCard?'board':dropKind(target,drag) as DocumentDrop['kind'],intoBoard,atPointer:target.classList.contains('canvas'),...point,screenX:x,screenY:y}}));return true;
}
