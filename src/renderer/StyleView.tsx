import {PropertyPopover} from './PropertyValue';
import {useAutosave} from './autosave';
import {useBookmarkDrag} from './sortable';
import {FONT_SIZE_PRESETS,type FontSize,type FontSizePreset} from '../font-size';
import {readingText} from '../text/reading';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Arrowhead, Board, BoardObject, CardInfo, Edge, PaletteColor, Placement, Stroke } from '../shared';
import { DEFAULT_PALETTE, cardFill, isHexColor } from '../colors';
import type { Session } from './session';
import { Icon, Tool, type IconName } from './Icons';
import { ui } from '../text/ui';
import { tooltips } from '../text/tooltips';
export interface BoardSelection {path:string;cards:string[];edges:string[]}
const DEFAULT_EDGE_WIDTHS=[1,2,4] as const;
const ARROWHEAD_STYLES=['arrow','triangle','triangle-outline'] as const;
const hasArrow=(value:Arrowhead|undefined):value is Exclude<Arrowhead,'none'>=>!!value&&value!=='none';
const common=<T,>(values:T[])=>values.every(value=>value===values[0])?values[0]:undefined;
function Swatch({color,label,onEdit}:{color?:string;label?:string;onEdit?:(value:string)=>void}){
  return <span className="swatch" style={{background:color}}>
    {onEdit&&<input type="color" aria-label={label} value={color} onChange={e=>onEdit(e.target.value)}/>}
  </span>;
}
export function Color({label,value,palette,onChange,emptyLabel,emptyColor}:{label:string;emptyLabel?:string;emptyColor?:string;value:string|undefined;palette:PaletteColor[];onChange:(color:string|undefined)=>void}) {
  const [custom,setCustom]=useState(value||emptyColor||'#8b929e'),[editing,setEditing]=useState(false);
  const autosave=useAutosave();
  useEffect(()=>{if(!editing)setCustom(value||emptyColor||'#8b929e');},[value,emptyColor,editing]);
  function edit(next:string){setCustom(next);if(isHexColor(next))autosave.schedule(()=>onChange(next));}
  function choose(next?:string){autosave.cancel();setEditing(false);onChange(next);}
  function finish(){autosave.flush();setEditing(false);}
  return <fieldset className="style-color" aria-label={label}><legend>{label}</legend><div className="style-swatches">
    <button type="button" className={'color-swatch'+(emptyColor?'':' theme')} aria-pressed={value===''||!!emptyColor&&value?.toLowerCase()===emptyColor.toLowerCase()} aria-label={emptyLabel??ui.style.theme} data-tooltip={emptyLabel??tooltips.style.theme} onClick={()=>choose()}><Swatch color={emptyColor}/></button>
    {palette.map(color=><button type="button" key={color.id} className="color-swatch" aria-pressed={value?.toLowerCase()===color.color.toLowerCase()} aria-label={color.name} data-tooltip={color.name} onClick={()=>choose(color.color)}><Swatch color={color.color}/></button>)}
    {isHexColor(value)&&value.toLowerCase()!==emptyColor?.toLowerCase()&&!palette.some(color=>color.color.toLowerCase()===value.toLowerCase())&&<button type="button" className="color-swatch" aria-label={ui.style.custom} aria-pressed={true} data-tooltip={value} onClick={()=>editing?finish():setEditing(true)}><Swatch color={value}/></button>}
    <Tool icon="plus" className={editing?'selected':''} label={tooltips.style.custom} aria-expanded={editing} onClick={()=>editing?finish():setEditing(true)}/>
  </div>
    {editing&&<div className="custom-color" onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();finish();}if(e.key==='Enter'&&isHexColor(custom)){e.preventDefault();finish();}}}>
      <Swatch label={ui.style.custom} color={isHexColor(custom)?custom:'#8b929e'} onEdit={edit}/>
      <input aria-label={ui.style.colorValue} value={custom} maxLength={7} aria-invalid={!isHexColor(custom)} onChange={e=>edit(e.target.value)} spellCheck={false}/>
      <Tool icon="check" label={ui.common.done} disabled={!isHexColor(custom)} onClick={()=>{finish();}}/>
    </div>}
  </fieldset>;
}
function Choice({label,value,choices,onChange,sample,tip,disabled=false}:{label:string;value:string|number|boolean|undefined;choices:[string|number|boolean,string][];onChange:(value:string)=>void;sample?:(value:string)=>ReactNode;tip?:(value:string)=>string;disabled?:boolean}) {
  return <fieldset className="style-choice"><legend>{label}</legend><div className="style-buttons" role="group" aria-label={label}>
    {choices.map(([v,name])=><button key={String(v)} type="button" disabled={disabled} aria-label={name} aria-pressed={value!==undefined&&String(value)===String(v)} data-tooltip={tip?.(String(v))??name} onClick={()=>onChange(String(v))}>{sample?sample(String(v)):name}</button>)}
  </div></fieldset>;
}
export function FontSizeButtons({label=readingText.fontSize,values,onChange}:{label?:string;values:FontSize[];onChange:(value:FontSizePreset)=>void}) {
  const value=common(values);
  return <div className="style-buttons" role="group" aria-label={label}>{(Object.keys(FONT_SIZE_PRESETS) as FontSizePreset[]).map(size=><button key={size} type="button" aria-label={size.toUpperCase()} aria-pressed={value===size} data-tooltip={size.toUpperCase()} onClick={()=>onChange(size)}>{size.toUpperCase()}</button>)}</div>;
}
function LineSample({width=2,style='solid',arrow,end='end'}:{width?:number;style?:string;arrow?:Arrowhead;end?:'start'|'end'}) {
  return <svg viewBox="0 0 28 20" width="28" height="20" aria-hidden="true"><g transform={end==='start'?'translate(28 0) scale(-1 1)':undefined}>
    <path d={`M 3 10 H ${hasArrow(arrow)?(arrow==='arrow'?23:17):25}`} stroke="currentColor" strokeWidth={width} strokeDasharray={style==='dashed'?'5 3':style==='dotted'?'0 4':undefined} strokeLinecap={style==='dotted'?'round':'butt'}/>
    {hasArrow(arrow)&&<path d={arrow==='arrow'?'M 17 5 L 24 10 L 17 15':'M 17 5 L 24 10 L 17 15 Z'} fill={arrow==='triangle'?'currentColor':'none'} stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round"/>}
  </g></svg>;
}
function PaletteEditor({palette,onSave,onClose}:{palette:PaletteColor[];onSave:(palette:PaletteColor[])=>Promise<void>;onClose:()=>void}) {
  const [draft,setDraft]=useState(palette),[error,setError]=useState(''),autosave=useAutosave();
  const valid=(colors:PaletteColor[])=>colors.every(c=>c.name.trim()&&isHexColor(c.color));
  function change(next:PaletteColor[]){
    setDraft(next);setError('');
    if(valid(next))autosave.schedule(()=>void onSave(next.map(c=>({...c,name:c.name.trim(),color:c.color.toLowerCase()}))).catch(e=>setError(String(e))));
  }
  const update=(id:string,patch:Partial<PaletteColor>)=>change(draft.map(c=>c.id===id?{...c,...patch}:c));
  const list=useRef<HTMLDivElement>(null),grip=useRef<HTMLButtonElement|null>(null);
  function move(id:string,to:number|null){
    const from=draft.findIndex(c=>c.id===id);
    if(to===null||from<0||from===to||to<0||to>=draft.length)return;
    const next=draft.slice();
    next.splice(to,0,...next.splice(from,1));
    change(next);
  }
  // Hiding the dragged row releases focus to the canvas. Keep Escape in the Popover.
  const drag=useBookmarkDrag(list,move,'vertical',true,active=>{
    if(!active)grip.current?.focus({preventScroll:true});
  });
  function close(){autosave.flush();onClose();}
  return <div className="palette-editor" onKeyDown={e=>{
    if(e.key==='Enter'&&!e.nativeEvent.isComposing&&e.target instanceof HTMLInputElement&&e.target.type==='text'&&valid(draft)){
      e.preventDefault();close();
    }
  }}>
    <header><strong>{ui.style.palette}</strong><Tool icon="close" label={tooltips.common.closeDialog} data-initial-focus onClick={close}/></header>
    <div className="palette-list" ref={list}>
      {draft.map((color,i)=><div className="palette-row" key={color.id} data-file-key={color.id}>
        <Tool icon="grip" label={tooltips.style.reorderColor(color.name)} aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
          onPointerDown={e=>{grip.current=e.currentTarget;drag(e,color.id,true);}} onKeyDown={e=>{
            if(!e.altKey||!['ArrowUp','ArrowDown'].includes(e.key))return;
            e.preventDefault();e.stopPropagation();move(color.id,i+(e.key==='ArrowUp'?-1:1));
          }}/>
        <Swatch label={`${color.name} · ${ui.style.custom}`} color={isHexColor(color.color)?color.color:'#8b929e'} onEdit={value=>update(color.id,{color:value})}/>
        <input aria-label={ui.style.colorName} aria-invalid={!color.name.trim()} value={color.name} maxLength={32} onChange={e=>update(color.id,{name:e.target.value})}/>
        <input className="palette-hex" aria-label={`${color.name} · ${ui.style.colorValue}`} value={color.color} maxLength={7} aria-invalid={!isHexColor(color.color)} spellCheck={false} onChange={e=>update(color.id,{color:e.target.value})}/>
        <Tool icon="close" className="danger" label={tooltips.style.removeColor} onClick={()=>change(draft.filter(c=>c.id!==color.id))}/>
      </div>)}
    </div>
    <div className="palette-actions"><button type="button" data-tooltip={tooltips.style.addColor} disabled={draft.length>=24} onClick={()=>change([...draft,{id:crypto.randomUUID(),name:ui.style.newColor,color:'#8b929e'}])}><Icon name="plus"/>{ui.style.addColor}</button><button type="button" data-tooltip={tooltips.style.resetPalette} onClick={()=>change(DEFAULT_PALETTE.map(c=>({...c})))}>{ui.style.resetPalette}</button></div>
    {valid(draft)?<small>{ui.style.paletteHelp}</small>:<small role="status">{ui.style.invalidColor}</small>}
    {error&&<small role="alert">{error}</small>}
  </div>;
}
function SelectionGroup({name,icon,count,children}:{name:string;icon:IconName;count:number;children:ReactNode}){
  return <section className="style-group" aria-label={ui.style.selected(name,count)}><h3 className="style-selection"><Icon name={icon}/><span>{name}</span><small>{count}</small></h3>{children}</section>;
}
function ShapeSample({shape}:{shape:string}){
  return shape==='none'?<Icon name="text"/>:<svg viewBox="0 0 28 20" width="28" height="20" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">{shape==='ellipse'?<ellipse cx="14" cy="10" rx="11" ry="7"/>:shape==='diamond'?<path d="M 14 2 L 25 10 L 14 18 L 3 10 Z"/>:<rect x="3" y="3" width="22" height="14" rx={shape==='rounded'?4:0}/>}</svg>;
}
export function StyleView({board,card,cardInfos=[],selection,session,palette=DEFAULT_PALETTE,onPalette}:{board?:Board;card?:CardInfo;cardInfos?:CardInfo[];selection?:BoardSelection;session:Pick<Session,'board'|'fillCards'|'pendingBoard'>;palette?:PaletteColor[];onPalette?:(palette:PaletteColor[])=>Promise<void>}) {
  const [paletteAnchor,setPaletteAnchor]=useState<HTMLButtonElement|null>(null);
  const selected=board?.cards.filter(p=>selection?.cards.includes(p.id))??[],edges=board?.edges.filter(e=>selection?.edges.includes(e.id))??[];
  const cards=selected.filter(p=>!p.folder&&!p.object),boards=selected.filter(p=>p.folder),texts=selected.filter(p=>p.object?.type==='text'),images=selected.filter(p=>p.object?.type==='image'),frames=selected.filter(p=>p.object?.type==='frame');
  const textValues=texts.flatMap(p=>p.object?.type==='text'?[p.object]:[]),shapes=texts.filter(p=>p.object?.type==='text'&&p.object.shape!=='none');
  const count=card?1:selected.length+edges.length;
  const update=(change:(b:Board)=>Board,label:string=ui.history.styleSelection)=>{
    if(!board)return;
    const base=session.pendingBoard(board);
    void session.board(change(base),label,base).catch(()=>undefined);
  };
  const apply=(patch:Partial<Edge>|((edge:Edge)=>Partial<Edge>))=>update(b=>({...b,edges:b.edges.map(e=>selection?.edges.includes(e.id)?{...e,...(typeof patch==='function'?patch(e):patch)}:e)}));
  const placements=(items:Placement[],change:(p:Placement)=>Placement)=>{
    const ids=new Set(items.map(p=>p.id));
    update(b=>({...b,cards:b.cards.map(p=>ids.has(p.id)?change(p):p)}));
  };
  const textStyle=(patch:Partial<Extract<BoardObject,{type:'text'}>>)=>placements(texts,p=>p.object?.type==='text'?{...p,object:{...p.object,...patch}}:p);
  const arrowDirections=common(edges.map(e=>(hasArrow(e.fromArrowhead)?1:0)|(hasArrow(e.toArrowhead)?2:0)));
  const arrowheads=edges.flatMap(e=>[e.fromArrowhead,e.toArrowhead].filter(hasArrow));
  const boardStyle=(patch:Partial<Board>)=>{update(b=>({...b,...patch}),ui.history.styleBoard);};
  const color=(label:string,value:string|undefined,onChange:(c:string|undefined)=>void)=><Color label={label} value={value} palette={palette} onChange={onChange}/>;
  const size=(values:FontSize[],onChange:(size:FontSizePreset)=>void)=>
    <fieldset className="style-choice"><legend>{readingText.fontSize}</legend><FontSizeButtons values={values} onChange={onChange}/></fieldset>;
  const stroke=(values:Stroke[],change:(patch:Stroke)=>void)=><>
    <Choice label={ui.style.lineStyle} value={common(values.map(p=>p.strokeStyle==='none'?'solid':p.strokeStyle??'solid'))} choices={(['solid','dashed','dotted'] as const).map(v=>[v,ui.style[v]])} onChange={strokeStyle=>change({strokeStyle:strokeStyle as Stroke['strokeStyle']})} sample={style=><LineSample style={style}/>}/>
    <Choice label={ui.style.lineWidth} value={common(values.map(p=>p.strokeWidth??2))} choices={DEFAULT_EDGE_WIDTHS.map(n=>[n,ui.style.width(n)])} tip={v=>tooltips.style.width(Number(v))} onChange={value=>change({strokeWidth:Number(value)})} sample={v=><LineSample width={Number(v)}/>}/>
  </>;
  const outline=(items:Placement[])=><>
    {color(ui.style.lineColor,common(items.map(p=>p.strokeColor??'')),strokeColor=>placements(items,p=>({...p,strokeColor})))}
    {stroke(items,patch=>placements(items,p=>({...p,...patch})))}
  </>;
  return <div className="style-view">
    {!board&&!card?<p className="empty-label">{ui.style.empty}</p>:<>
    {!count&&board&&<>
      <div className="style-selection">{board.name}</div>
      <p className="empty-label">{ui.style.selectItems}</p>
      <label className="settings-toggle"><span>{ui.style.showMentions}</span><input type="checkbox" role="switch" checked={board.showMentions!==false} onChange={e=>boardStyle({showMentions:e.target.checked})}/></label>
    </>}
    {(card||!!cards.length)&&<SelectionGroup name={ui.style.cards} icon="note" count={card?1:cards.length}>
      {color(ui.style.fill,card?cardFill(card)??'':common(cards.map(p=>cardFill(cardInfos.find(c=>c.id===p.cardId),p)??'')),fillColor=>{void session.fillCards(card?[card.id]:cards.map(p=>p.cardId),fillColor).catch(()=>undefined);})}
      {card&&<small>{ui.style.cardFillHelp}</small>}
    </SelectionGroup>}
    {!!boards.length&&<SelectionGroup name={ui.style.whiteboards} icon="map" count={boards.length}>
      {color(ui.style.color,common(boards.map(p=>p.fillColor??'')),fillColor=>placements(boards,p=>({...p,fillColor})))}
    </SelectionGroup>}
    {!!texts.length&&<SelectionGroup name={readingText.textObjects} icon="text" count={texts.length}>
      {color(ui.style.textColor,common(textValues.map(p=>p.textColor??'')),textColor=>textStyle({textColor}))}
      {size(textValues.map(p=>p.fontSize??'m'),fontSize=>textStyle({fontSize}))}
      <Choice label={readingText.shape} value={common(textValues.map(p=>p.shape==='rectangle'?'rounded':p.shape))} choices={['none','rounded','ellipse','diamond'].map(v=>[v,({none:'Text',rectangle:'Rectangle',rounded:'Rectangle',ellipse:'Ellipse',diamond:'Diamond'} as Record<string,string>)[v]])} sample={shape=><ShapeSample shape={shape}/>} onChange={shape=>textStyle({shape:shape as Extract<BoardObject,{type:'text'}>['shape']})}/>
      {!!shapes.length&&<div className="style-subgroup" role="group" aria-label={ui.style.shapeAppearance}><h4>{ui.style.shapeAppearance}<small>{shapes.length}</small></h4>
        {outline(shapes)}
      </div>}
    </SelectionGroup>}
    {!!frames.length&&<SelectionGroup name={ui.style.frames} icon="frame" count={frames.length}>
      {outline(frames)}
      {size(frames.flatMap(p=>p.object?.type==='frame'?[p.object.fontSize??'s']:[]),fontSize=>
        placements(frames,p=>p.object?.type==='frame'?{...p,object:{...p.object,fontSize}}:p))}
    </SelectionGroup>}
    {!!images.length&&<SelectionGroup name={ui.style.images} icon="image" count={images.length}><p className="style-help">{ui.style.imageHelp}</p></SelectionGroup>}
    {!!edges.length&&<SelectionGroup name={ui.style.edges} icon="branch" count={edges.length}>
        {color(ui.style.lineColor,common(edges.map(e=>e.strokeColor??'')),strokeColor=>apply({strokeColor}))}
        <fieldset className="style-choice"><legend>{ui.style.arrows}</legend><div className="style-buttons" role="group" aria-label={ui.style.arrows}>
          {(['fromArrowhead','toArrowhead'] as const).map((key,index)=>{
            const enabled=arrowDirections!==undefined&&!!(arrowDirections&(1<<index)),other=index?'fromArrowhead':'toArrowhead',shape=common(edges.map(e=>e[key]));
            return <button key={key} type="button" aria-label={index?ui.style.targetArrow:ui.style.sourceArrow} aria-pressed={enabled} data-tooltip={index?tooltips.style.targetArrow:tooltips.style.sourceArrow} onClick={()=>apply(e=>({[key]:enabled?'none':hasArrow(e[key])?e[key]:hasArrow(e[other])?e[other]:'arrow',...(arrowDirections===undefined?{[other]:'none'}:{})}))}><LineSample arrow={hasArrow(shape)?shape:'arrow'} end={index?'end':'start'}/></button>;
          })}
        </div></fieldset>
        <Choice label={ui.style.arrowheadStyle} value={common(arrowheads)} disabled={!arrowheads.length} choices={ARROWHEAD_STYLES.map(v=>[v,ui.style.arrowheads[v]])} tip={v=>tooltips.style.arrowheads[v as typeof ARROWHEAD_STYLES[number]]} onChange={value=>apply(e=>({...(hasArrow(e.fromArrowhead)?{fromArrowhead:value as Arrowhead}:{}),...(hasArrow(e.toArrowhead)?{toArrowhead:value as Arrowhead}:{})}))} sample={v=><LineSample arrow={v as Arrowhead}/>}/>
        {stroke(edges,apply)}
        {size(edges.map(e=>e.labelSize??'s'),labelSize=>apply({labelSize}))}
        {edges.length===1&&<label className="style-label"><span>{ui.style.label}</span><input key={edges[0].id+':'+(edges[0].label??'')} aria-label={ui.style.label} maxLength={2000} defaultValue={edges[0].label??''} onBlur={e=>{if(e.target.value!==(edges[0].label??''))apply({label:e.target.value});}} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}}/></label>}
    </SelectionGroup>}
    </>}
    {onPalette&&<button className="palette-edit" aria-haspopup="dialog" aria-expanded={!!paletteAnchor} data-tooltip={tooltips.style.editPalette} onClick={e=>setPaletteAnchor(paletteAnchor?null:e.currentTarget)}><Icon name="art"/>{ui.style.editPalette}</button>}
    {onPalette&&paletteAnchor&&<PropertyPopover anchor={paletteAnchor} align="end" label={ui.style.palette} className="palette-popover" onClose={()=>setPaletteAnchor(null)}>
      <PaletteEditor palette={palette} onSave={onPalette} onClose={()=>{setPaletteAnchor(null);paletteAnchor.focus({preventScroll:true});}}/>
    </PropertyPopover>}
  </div>;
}
