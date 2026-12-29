import type {Session} from './session';
import {createContext,useContext,useEffect,useState} from 'react';
import type {PluginInfo,PluginRequest} from '../shared';
import {ui} from '../text/ui';
import {SettingsGroup} from './SettingsGroup';
import {useConfirmation} from './Confirmation';
import {NoticeBanner} from './NoticeBanner';

const text=ui.plugins;
export const PluginSession=createContext<Session|null>(null);
export function PluginSettings({root}:{root:string}){
 const session=useContext(PluginSession);
 const confirm=useConfirmation();
 const [items,setItems]=useState<PluginInfo[]>([]),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');
 useEffect(()=>{
  let open=true;
  window.door.plugins(root,{action:'list'}).then(result=>{if(open)setItems(result.plugins);}).catch(e=>{if(open)setError(String(e));});
  return()=>{open=false;};
 },[root]);
 async function apply(request:PluginRequest){
  setBusy(true);setMessage('');setError('');
  try{
   if(request.action==='run'){if(!session)throw Error(text.unavailable);await session.run(()=>session.flush());}
   const result=await window.door.plugins(root,request);
   setItems(result.plugins);setMessage(result.message??'');
  }catch(error){setError(String(error));}finally{setBusy(false);}
 }
 async function toggle(plugin:PluginInfo){
  if(!plugin.enabled&&!await confirm({title:text.enable(plugin.name),message:text.trust(plugin.folder),accept:text.trustButton}))return;
  await apply({action:plugin.enabled?'disable':'enable',id:plugin.id});
 }
 async function remove(plugin:PluginInfo){
  if(await confirm({title:text.removeTitle(plugin.name),message:text.keepFiles,accept:text.remove,danger:true}))await apply({action:'remove',id:plugin.id});
 }
 return <>
  <SettingsGroup title={text.installed}>
   <p className="muted">{text.help}</p>
   <div className="settings-actions"><button type="button" disabled={busy} onClick={()=>void apply({action:'install'})}>{text.install}</button></div>
   {!items.length&&<p className="muted">{text.empty}</p>}
   {items.map(p=><div key={p.id} className="snippet-setting">
    <label className="settings-toggle"><span>{p.name} · {p.version}</span><input type="checkbox" role="switch" aria-label={text.enable(p.name)} checked={p.enabled} disabled={busy} onChange={()=>void toggle(p)}/></label>
    <p className="muted" style={{overflowWrap:'anywhere'}}>{p.folder}</p>
    <div className="settings-actions">
     {p.enabled&&p.commands.map(c=><button type="button" key={c.id} disabled={busy} onClick={()=>void apply({action:'run',id:p.id,command:c.id})}>{c.title}</button>)}
     <button type="button" disabled={busy} onClick={()=>void remove(p)}>{text.remove}</button>
    </div>
   </div>)}
   {(busy||message)&&<p role="status" style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{busy?text.busy:message}</p>}
  </SettingsGroup>
  {error&&<NoticeBanner root={root} message={error} onDismiss={()=>setError('')}/>}
 </>;
}
