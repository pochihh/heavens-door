import type {FontSize} from './font-size';
import type {Board,BoardObject,CardInfo,Edge,Placement,Stroke} from './shared';
import {edgeStyle} from './shared';
import {cardFill} from './colors';
export interface CopiedBoardStyle extends Stroke {
 fillColor?:string|null;
 fontSize?:FontSize;
 text?:Pick<Extract<BoardObject,{type:'text'}>,'shape'|'textColor'>;
 edge?:Pick<Edge,'fromArrowhead'|'toArrowhead'>;
}
export function copyBoardStyle(board:Board,placements:string[],edges:string[],cards:CardInfo[]):CopiedBoardStyle|undefined {
 const items=board.cards.filter(p=>placements.includes(p.id)),lines=board.edges.filter(e=>edges.includes(e.id));
 if(items.length+lines.length!==1)return;
 if(lines.length){const {strokeColor,strokeWidth,strokeStyle,fromArrowhead,toArrowhead,labelSize}=edgeStyle(lines[0]);return {strokeColor,strokeWidth,strokeStyle,fontSize:labelSize,edge:{fromArrowhead,toArrowhead}};}
 const p=items[0],object=p.object;
 const stroke={strokeColor:p.strokeColor,strokeWidth:p.strokeWidth??2,strokeStyle:p.strokeStyle??'solid'};
 if(object?.type==='frame')return {...stroke,fontSize:object.fontSize??'s'};
 const fillColor=!object&&!p.folder?cardFill(cards.find(c=>c.id===p.cardId),p)??null:p.fillColor??null;
 return {...stroke,fillColor,...(object?.type==='text'?{fontSize:object.fontSize??'m',text:{shape:object.shape,textColor:object.textColor}}:{})};
}
export function applyBoardStyle(board:Board,placements:string[],edges:string[],style:CopiedBoardStyle):Board {
 const selected=new Set(placements),lines=new Set(edges),stroke:Stroke={strokeColor:style.strokeColor,strokeWidth:style.strokeWidth,strokeStyle:style.strokeStyle};
 const size=style.fontSize!==undefined?{fontSize:style.fontSize}:{};
 const cards=board.cards.map((p):Placement=>{
  if(!selected.has(p.id))return p;
  const next={...p,...stroke,...('fillColor' in style?{fillColor:style.fillColor??undefined}:{})};
  if(p.object?.type==='text')next.object={...p.object,...style.text,...size};
  if(p.object?.type==='frame')next.object={...p.object,...size};
  return next;
 });
 return {...board,cards,edges:board.edges.map(e=>lines.has(e.id)?{...e,...stroke,...style.edge,...(style.fontSize!==undefined?{labelSize:style.fontSize}:{})}:e)};
}
