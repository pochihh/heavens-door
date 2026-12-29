import {useAutosave} from './autosave';
import {PropertyPopover} from './PropertyValue';
import {ui} from '../text/ui';
import {useState} from 'react';
import {DEFAULT_EDITOR_SETTINGS,validateEditorSettings,type EditorSettings as Settings,type EditorCommand} from '../editor-settings';
import {CommandSettings,moveCommand} from './CommandSettings';
export function CardEditorSettings({value,onChange}:{value?:Settings;onChange:(value:Settings)=>void}){
 const settings=value??DEFAULT_EDITOR_SETTINGS;
 return <div className="editor-settings">
  <div className="setting-row"><label htmlFor="default-image-width">{ui.editorTools.defaultImageWidth}</label><input id="default-image-width" defaultValue={settings.imageWidth} placeholder={ui.editorTools.value100Or320px} onBlur={e=>onChange({...settings,imageWidth:e.target.value.trim()})}/></div>
  <div className="setting-row"><label htmlFor="default-image-alignment">{ui.editorTools.defaultAlignment}</label><select id="default-image-alignment" value={settings.imageAlignment} onChange={e=>onChange({...settings,imageAlignment:e.target.value as Settings['imageAlignment']})}><option value="left">{ui.editorTools.left}</option><option value="center">{ui.editorTools.center}</option><option value="right">{ui.editorTools.right}</option></select></div>
 </div>;
}
export function SlashCommandSettings({value,onChange}:{value?:Settings;onChange:(value:Settings)=>void}){
 const settings=value??DEFAULT_EDITOR_SETTINGS,[editing,setEditing]=useState<EditorCommand|null>(null),[anchor,setAnchor]=useState<HTMLElement|null>(null);
 const autosave=useAutosave(),[error,setError]=useState('');
 function update(next:EditorCommand){
  setEditing(next);
  const command={...next,name:next.name.trim(),description:next.description?.trim()||undefined,aliases:next.aliases?.map(alias=>alias.trim()).filter(Boolean)};
  const changed={...settings,commands:settings.commands.some(c=>c.id===next.id)?settings.commands.map(c=>c.id===next.id?{...command,enabled:c.enabled}:c):[...settings.commands,command]};
  try{validateEditorSettings(changed);}catch(error){setError(String(error));return;}
  setError('');autosave.schedule(()=>onChange(changed));
 }
 function close(){autosave.flush();setEditing(null);setError('');}
 return <div className="editor-settings"><div className="setting-row"><label htmlFor="enable-slash">{ui.editorTools.slashEnable}</label><label className="settings-toggle"><input id="enable-slash" type="checkbox" role="switch" checked={settings.slashEnabled!==false} onChange={e=>onChange({...settings,slashEnabled:e.target.checked})}/></label></div>
  <CommandSettings items={settings.commands} onMove={(id,enabled,index)=>onChange({...settings,commands:moveCommand(settings.commands,id,enabled,index)})} onEdit={(id,anchor)=>{setEditing({...settings.commands.find(command=>command.id===id)!});setAnchor(anchor);}}/>
  <div className="settings-actions"><button onClick={e=>{setAnchor(e.currentTarget);update({id:crypto.randomUUID(),name:'New template',enabled:true,template:'{{cursor}}'});}}>{ui.editorTools.addCommand}</button><button onClick={()=>{onChange({...settings,commands:DEFAULT_EDITOR_SETTINGS.commands.map(command=>({...command}))});setEditing(null);}}>{ui.editorTools.slashReset}</button></div>
  {editing&&anchor&&<PropertyPopover anchor={anchor} label={ui.editorTools.slashEdit} className="command-editor-popover" onClose={close}><form aria-label={ui.editorTools.slashEdit} className="editor-command-form" onSubmit={e=>{e.preventDefault();close();}}><label>{ui.editorTools.name}<input autoFocus required maxLength={120} value={editing.name} onChange={e=>update({...editing,name:e.target.value})}/></label><label>{ui.editorTools.description}<input maxLength={500} value={editing.description??''} onChange={e=>update({...editing,description:e.target.value})}/></label><label>{ui.editorTools.aliases}<input aria-label={ui.editorTools.aliasesInput} placeholder={ui.editorTools.aliasesHelp} maxLength={1000} value={(editing.aliases??[]).join(',')} onChange={e=>update({...editing,aliases:e.target.value.split(',').slice(0,30)})}/></label><label>{ui.editorTools.action}<select value={editing.action??'template'} onChange={e=>update(e.target.value==='template'?{...editing,action:undefined,template:''}:{...editing,template:undefined,action:e.target.value as EditorCommand['action']})}><option value="template">{ui.editorTools.insertMarkdownHTMLTemplate}</option><option value="math">{ui.math.title}</option><option value="image">{ui.editorTools.imagePlaceholder}</option><option value="view">{ui.editorTools.viewBlock}</option><option value="symbols">{ui.editorTools.symbolsAndEmoji}</option><option value="search">{ui.editorTools.searchWorkspace}</option><option value="checkpoint">{ui.editorTools.saveCheckpoint}</option></select></label>{!editing.action&&<label>{ui.editorTools.template}<textarea aria-label={ui.editorTools.commandTemplate} value={editing.template??''} onChange={e=>update({...editing,template:e.target.value})}/><small>{ui.editorTools.use}{'{{cursor}}'} {ui.editorTools.forTheInsertionPoint}</small></label>}{error&&<small role="alert">{error}</small>}<div className="form-actions"><button type="button" className="danger" onClick={()=>{autosave.cancel();setError('');onChange({...settings,commands:settings.commands.filter(c=>c.id!==editing.id)});setEditing(null);}}>{ui.editorTools.remove}</button><button className="primary" disabled={!!error} type="submit">{ui.common.done}</button></div></form></PropertyPopover>}
 </div>;
}
