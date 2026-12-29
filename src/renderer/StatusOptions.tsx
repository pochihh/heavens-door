import {useRef,useState} from 'react';
import {STATUS_GROUPS,type TagField} from '../shared';
import {useAutosave} from './autosave';
import {fieldOptions,validateFields} from '../tags';
import {DEFAULT_PALETTE} from '../colors';
import {ui} from '../text/ui';
import {Color} from './StyleView';
import {Tool} from './Icons';
import {useBookmarkDrag} from './sortable';

const t=ui.tags;
export const newStatus=(key='Status'):TagField=>({key,type:'status',statusGroups:{todo:[t.statusGroups.todo],inProgress:[t.statusGroups.inProgress],done:[t.statusGroups.done]}});
export function useFieldAutosave(){
  const pending=useAutosave(),[error,setError]=useState('');
  function update(field:TagField,save:(field:TagField)=>Promise<unknown>){
    try{validateFields([{...field,key:field.key||'_'}]);}
    catch(error){setError(String(error));return;}
    setError('');
    pending.schedule(()=>void save(field).catch(error=>setError(String(error))));
  }
  return {update,error,flush:pending.flush,clearError:()=>setError('')};
}
export function StatusOptions({field,onChange}:{field:TagField;onChange:(field:TagField)=>void}){
  const list=useRef<HTMLDivElement>(null),[picker,setPicker]=useState<number>();
  // Keep legacy workflow membership while letting display order span the whole list.
  const [rows,setRows]=useState(()=>fieldOptions(field).map(name=>({name,color:field.statusColors?.[name],group:STATUS_GROUPS.find(g=>field.statusGroups?.[g].includes(name))??'todo'})));
  function update(next:typeof rows){
    const statusGroups:NonNullable<TagField['statusGroups']>={todo:[],inProgress:[],done:[]};
    for(const row of next)statusGroups[row.group].push(row.name.trim());
    const value={...field,statusGroups,options:next.map(r=>r.name.trim()),statusColors:Object.fromEntries(next.filter(r=>r.color).map(r=>[r.name.trim(),r.color!]))};
    const current=rows.findIndex(r=>r.name.trim()===field.default);
    if(current>=0&&!next.includes(rows[current]))value.default=next.length===rows.length?value.options[current]:value.options[0]??null;
    setRows(next);onChange(value);
  }
  const reorder=(from:number,to:number|null)=>{if(to===null||to===from||to<0||to>=rows.length)return;const next=rows.slice();next.splice(to,0,...next.splice(from,1));setPicker(undefined);update(next);};
  const drag=useBookmarkDrag(list,(key,index)=>reorder(Number(key),index),'vertical',true);
  return <div className="status-options"><div ref={list}>{rows.map(({name,group,color},i)=><div data-file-key={i} key={i} className="status-option">
    <Tool icon="grip" label={t.reorderStatus} onPointerDown={e=>drag(e,String(i),true)} onKeyDown={e=>{if(e.altKey&&['ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault();e.stopPropagation();const at=i+(e.key==='ArrowUp'?-1:1);reorder(i,at);list.current?.children[at]?.querySelector('button')?.focus();}}}/>
    <button type="button" aria-label={t.statusColor} data-tooltip={t.statusColor} aria-expanded={picker===i} onClick={()=>setPicker(picker===i?undefined:i)}><span style={{background:color??'var(--status-'+(group==='inProgress'?'in-progress':group)+')'}}/></button>
    <input aria-label={t.statusName} maxLength={200} placeholder={t.statusName} value={name} onChange={e=>update(rows.map((r,n)=>n===i?{...r,name:e.target.value}:r))}/>
    <Tool icon="close" label={t.removeStatus} disabled={rows.length===1} onClick={()=>{setPicker(undefined);update(rows.filter((_,n)=>n!==i));}}/>
    {picker===i&&<Color label={t.statusColor} value={color} palette={DEFAULT_PALETTE} onChange={color=>{update(rows.map((r,n)=>n===i?{...r,color}:r));setPicker(undefined);}}/>}
  </div>)}</div>
  <button type="button" disabled={rows.length>=200} onClick={()=>{update([...rows,{name:'',color:undefined,group:'todo'}]);requestAnimationFrame(()=>list.current?.lastElementChild?.querySelector('input')?.focus());}}>+ {t.addStatus}</button></div>;
}
