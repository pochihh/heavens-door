import {useAutosave} from './autosave';
import {ui} from '../text/ui';
import {lazy,Suspense,useRef,useState} from 'react';
import {DEFAULT_HUB,HUB_COMMANDS,hubModule,type HubButton,type HubCommand} from '../action-hub';
import {modules} from './Docks';
import {MenuCheck,DocumentIcon,type IconName} from './Icons';
import {PropertyPopover} from './PropertyValue';
import {CommandSettings,moveCommand} from './CommandSettings';
import {useBookmarkDrag} from './sortable';
const IconPicker=lazy(()=>import('./IconPicker'));
const commands={newCard:{name:'New card',icon:'plus'},newBoard:{name:'New whiteboard',icon:'map'},searchWorkspace:{name:'Search workspace',icon:'search'},views:{name:'Views',icon:'layers'},templates:{name:'New from template',icon:'copy'},save:{name:'Save checkpoint',icon:'sync'},undo:{name:'Undo',icon:'undo'},redo:{name:'Redo',icon:'redo'}} as const;
export function hubInfo(command:HubCommand,bookshelf=false):{name:string;icon:IconName}{if(command==='newBoard'&&bookshelf)return {name:ui.folders.newBookshelf,icon:'book'};const module=hubModule(command);return module?{name:modules[module].title,icon:modules[module].icon}:commands[command as keyof typeof commands];}
export function ActionHub({value,onChange,onRun,enabled,selected,bookshelf}:{bookshelf?:boolean;value?:HubButton[];onChange:(value:HubButton[])=>void;onRun:(command:HubCommand)=>void;enabled:(command:HubCommand)=>boolean;selected:(command:HubCommand)=>boolean}){
  const stored=value??DEFAULT_HUB,items=stored.filter(button=>button.enabled!==false),root=useRef<HTMLDivElement>(null),[anchor,setAnchor]=useState<HTMLElement|null>(null);
  const drag=useBookmarkDrag(root,(command,index)=>{if(index===null)return;const button=items.find(b=>b.command===command);if(!button)return;const next=items.filter(b=>b!==button);next.splice(index,0,button);onChange([...next,...stored.filter(button=>button.enabled===false)]);},'vertical',true);
  return <><div className="activity-items" ref={root}>{items.filter(b=>enabled(b.command)).map(button=>{const info=hubInfo(button.command,bookshelf),active=selected(button.command);return <button type="button" className={'tool '+(active?'selected':'')} key={button.command} data-file-key={button.command} aria-label={button.label??info.name} data-tooltip={button.label??info.name} aria-pressed={active} onPointerDown={e=>drag(e,button.command,true)} onClick={e=>{if(button.command==='views')setAnchor(anchor?null:e.currentTarget);else onRun(button.command);}} onKeyDown={e=>{if(e.altKey&&(e.key==='ArrowUp'||e.key==='ArrowDown')){e.preventDefault();const index=items.indexOf(button),to=index+(e.key==='ArrowUp'?-1:1);if(to>=0&&to<items.length){const next=[...items];next.splice(index,1);next.splice(to,0,button);onChange([...next,...stored.filter(button=>button.enabled===false)]);}}}}><DocumentIcon value={button.icon} fallback={info.icon}/></button>;})}</div>{anchor&&<PropertyPopover anchor={anchor} label={ui.hub.title} onClose={()=>setAnchor(null)}><div className="view-menu-list">{HUB_COMMANDS.filter(command=>hubModule(command)&&enabled(command)).map(command=><button key={command} onClick={()=>{setAnchor(null);onRun(command);}}><MenuCheck checked={selected(command)}/><DocumentIcon fallback={hubInfo(command).icon}/><span>{hubInfo(command).name}</span></button>)}</div></PropertyPopover>}</>;
}
export function ActionHubSettings({value,onChange,bookshelf}:{bookshelf?:boolean;value?:HubButton[];onChange:(value:HubButton[])=>void}){
 const saved=value??DEFAULT_HUB,items:HubButton[]=[...saved,...HUB_COMMANDS.filter(command=>!saved.some(button=>button.command===command)).map(command=>({command,enabled:false}))],entries=items.map(button=>({...button,id:button.command,name:button.label??hubInfo(button.command,bookshelf).name,description:button.label?hubInfo(button.command,bookshelf).name:undefined,enabled:button.enabled!==false}));
 const [editing,setEditing]=useState<HubButton|null>(null),[anchor,setAnchor]=useState<HTMLElement|null>(null),[icon,setIcon]=useState<HTMLElement|null>(null);
 const autosave=useAutosave();
 function update(next:HubButton){
  setEditing(next);
  autosave.schedule(()=>onChange(items.map(button=>button.command===next.command?{...next,enabled:button.enabled,label:next.label?.trim()||undefined}:button)));
 }
 function close(){autosave.flush();setEditing(null);setIcon(null);}
 return <><CommandSettings items={entries} icon={id=>{const item=items.find(button=>button.command===id)!;return <DocumentIcon value={item.icon} fallback={hubInfo(item.command,bookshelf).icon}/>;}} onEdit={(id,anchor)=>{setEditing({...items.find(button=>button.command===id)!});setAnchor(anchor);}} onMove={(id,enabled,index)=>onChange(moveCommand(entries,id,enabled,index).map(({command,label,icon,enabled})=>({command,label,icon,enabled})))}/>
  <button onClick={()=>onChange(DEFAULT_HUB.map(button=>({...button})))}>{ui.hub.reset}</button>
  {editing&&anchor&&<PropertyPopover anchor={anchor} label={ui.hub.edit} className="command-editor-popover" onClose={()=>{if(!icon)close();}}><form className="editor-command-form" aria-label={ui.hub.edit} onSubmit={e=>{e.preventDefault();close();}}><h3>{hubInfo(editing.command,bookshelf).name}</h3><label>{ui.hub.label}<input autoFocus aria-label={ui.hub.labelInput} maxLength={120} value={editing.label??hubInfo(editing.command,bookshelf).name} onChange={e=>update({...editing,label:e.target.value})}/></label><button type="button" onClick={e=>setIcon(e.currentTarget)}><DocumentIcon value={editing.icon} fallback={hubInfo(editing.command,bookshelf).icon}/>{ui.hub.chooseIcon}</button><div className="form-actions"><button className="primary" type="submit">{ui.common.done}</button></div></form></PropertyPopover>}
  {icon&&editing&&<PropertyPopover anchor={icon} label={ui.hub.chooseIcon} className="hub-icon-picker" onClose={()=>setIcon(null)}><button onClick={()=>{update({...editing,icon:undefined});setIcon(null);}}>{ui.hub.defaultIcon}</button><Suspense fallback={<p>{ui.common.loading}</p>}><IconPicker onSelect={value=>{update({...editing,icon:value});setIcon(null);}}/></Suspense></PropertyPopover>}
 </>;
}
