import {featureEnabled} from '../features';
import {createContext,useCallback,useContext,useEffect,useMemo,useState,useRef,useId,type ReactNode} from 'react';
import type {NavigationMode} from '../layout';
import {newStatus,StatusOptions,useFieldAutosave} from './StatusOptions';
import type {Snapshot,ViewResults,TagResult,TagValue,TagInfo,TagField} from '../shared';
import {parseViewBlock,writeViewBlock,tableAppearance,newViewBlock,validateRule,validateView,queryFields,queryTagScope,resolveField,sameField,fieldKeys,operators,OPERATORS,DEFAULT_QUERY_PREFERENCES,viewDisplayFields,viewPropertyTargets,moveCardId,viewCreationChoices,type ViewBlock as Definition,type BlockView,type Rule,type FieldRef,type QueryField} from '../view-block';
import {TextSearch} from '../core/search';
import type {Session} from './session';
import {MenuCheck,Icon,Tool} from './Icons';
import {PropertyPopover} from './PropertyValue';
import {ViewResultContent} from './ViewResults';
import {fieldOptions,multipleChoices,tagsFrom,validateFields,validTag,resolveTag} from '../tags';
import {useTabDrag} from './tab-drag';
import {ui} from '../text/ui';
import {tooltips} from '../text/tooltips';
const t=ui.views;
const layouts=['table','kanban','gallery','timeline'] as const;
const layoutIcon={table:'list',list:'list',kanban:'kanban',gallery:'image',timeline:'calendar'} as const;

export const ViewBlockContext=createContext<{snapshot:Snapshot;session:Session;onOpen:(key:string)=>void;onPreview?:(key:string,annotation?:string)=>void;onNavigate?:(key:string,mode:NavigationMode)=>void}|null>(null);
export function ViewBlockProvider({children,...value}:{children:ReactNode;snapshot:Snapshot;session:Session;onOpen:(key:string)=>void;onPreview?:(key:string,annotation?:string)=>void;onNavigate?:(key:string,mode:NavigationMode)=>void}){return <ViewBlockContext.Provider value={value}>{children}</ViewBlockContext.Provider>;}
function SearchChoice({label,value,choices,onChange,inline=false}:{inline?:boolean;label:string;value:string;choices:{id:string;name:string;detail?:string}[];onChange:(id:string)=>void}){
  const [open,setOpen]=useState(false),[search,setSearch]=useState(''),ref=useRef<HTMLDivElement>(null);
  const engine=useMemo(()=>{const engine=new TextSearch();for(const c of choices)engine.update({path:c.id,name:c.name,title:c.name,body:c.detail??''});return engine;},[choices]);
  const hits=search?new Set(engine.search(search).map(hit=>hit.path)):null,options=choices.filter(c=>!hits||hits.has(c.id)).slice(0,60);
  useEffect(()=>{const close=(e:PointerEvent)=>{if(!ref.current?.contains(e.target as Node))setOpen(false);};document.addEventListener('pointerdown',close,true);return()=>document.removeEventListener('pointerdown',close,true);},[]);
  return <div className="view-choice" ref={ref}>{!inline&&<button type="button" aria-label={label} aria-expanded={open} onClick={()=>{setOpen(!open);setSearch('');}}><span>{(choices.find(c=>c.id===value)?.name??value)||label}</span><Icon name="down" size={12}/></button>}{(open||inline)&&<div className="view-choice-options"><input data-initial-focus autoFocus aria-label={label} placeholder={label} value={search} onChange={e=>setSearch(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&options[0]){e.preventDefault();onChange(options[0].id);setOpen(false);}if(e.key==='Escape'&&!inline){e.preventDefault();e.stopPropagation();setOpen(false);}}}/><div role="listbox" aria-label={label}>{options.map(c=><button type="button" role="option" aria-selected={c.id===value} key={c.id} onClick={()=>{onChange(c.id);setOpen(false);}}><span>{c.name}{c.detail&&<small>{c.detail}</small>}</span></button>)}{!options.length&&<small>{t.noChoices}</small>}</div></div>}</div>;
}
function RuleEditor({rule,onChange,onRemove,fields,tags,root=false}:{rule:Rule;onChange:(rule:Rule)=>void;onRemove?:()=>void;fields:QueryField[];tags:string[];root?:boolean}){
  if('not'in rule)return <div className="view-rule-group"><div className="view-group-heading"><span>{t.exclude}</span>{onRemove&&<Tool icon="close" className="danger" label={tooltips.views.removeGroup} onClick={onRemove}/>}</div><RuleEditor rule={rule.not} fields={fields} tags={tags} onChange={next=>onChange({not:next})}/></div>;
  if('all'in rule||'any'in rule){const mode='all'in rule?'all':'any',items='all'in rule?rule.all:rule.any;const set=(next:Rule[])=>onChange(mode==='all'?{all:next}:{any:next});
    return <div className={root?'view-rule-root':'view-rule-group'}><div className="view-group-heading">{(items.length>1||!root)&&<label>{t.match}<select aria-label={t.match} value={mode} onChange={e=>onChange(e.target.value==='all'?{all:items}:{any:items})}><option value="all">{t.all}</option><option value="any">{t.any}</option></select></label>}{onRemove&&<Tool icon="close" className="danger" label={tooltips.views.removeGroup} onClick={onRemove}/>}</div>{items.map((item,i)=><RuleEditor key={i} rule={item} fields={fields} tags={tags} onChange={next=>set(items.map((r,n)=>n===i?next:r))} onRemove={()=>set(items.filter((_,n)=>i!==n))}/>)}<div className="view-rule-actions"><button type="button" onClick={()=>set([...items,{field:'file.text',op:'contains',value:''}])}><Icon name="plus" size={13}/>{t.addCondition}</button><button type="button" onClick={()=>set([...items,{all:[]}])}>{t.addGroup}</button>{root&&!!tags.length&&<button type="button" onClick={()=>set([{field:'tags',op:'contains',value:tags[0]},...items])}>{t.addTag}</button>}</div></div>;
  }
  const current=fields.find(f=>sameField(f.keys,rule.field)),field=current??{keys:typeof rule.field==='string'?[rule.field]:rule.field,name:t.unknown,type:'text' as const,tags:[]};
  const choices=fields.map(f=>({id:JSON.stringify(f.keys),name:f.name,detail:f.tags.map(tag=>'#'+tag).join(', ')}));
  if(!current)choices.push({id:JSON.stringify(field.keys),name:field.keys.join(', '),detail:t.unknown});
  const setField=(id:string)=>{const f=fields.find(f=>JSON.stringify(f.keys)===id);if(!f)return;onChange({field:f.keys.length===1?f.keys[0]:f.keys,op:operators(f)[0],value:f.type==='number'?0:f.type==='boolean'?true:f.type==='tags'?tags[0]??'':''});};
  return <div className="view-condition"><SearchChoice label={t.findProperty} value={JSON.stringify(field.keys)} choices={choices} onChange={setField}/><select aria-label={t.comparison} value={rule.op} onChange={e=>onChange({...rule,op:e.target.value})}>{operators(field).map(op=><option value={op} key={op}>{field.type==='tags'&&op==='contains'?t.tagIs:field.type==='tags'&&op==='notContains'?t.tagNot:OPERATORS[op]}</option>)}</select>
    {!['missing','exists','empty','notEmpty'].includes(rule.op)&&(field.type==='tags'?<SearchChoice label={t.findTag} value={String(rule.value??'')} choices={tags.map(tag=>({id:tag,name:'#'+tag}))} onChange={value=>onChange({...rule,value})}/>:field.type==='boolean'?<input type="checkbox" aria-label={t.value} checked={rule.value===true} onChange={e=>onChange({...rule,value:e.target.checked})}/>:field.definition&&['select','status'].includes(field.type)?<SearchChoice label={t.value} value={String(rule.value??'')} choices={fieldOptions(field.definition).map(value=>({id:value,name:value}))} onChange={value=>onChange({...rule,value})}/>:<input aria-label={t.value} placeholder={t.value} type={field.type==='number'?'number':field.type==='date'?'date':'text'} value={String(rule.value??'')} onChange={e=>onChange({...rule,value:field.type==='number'&&e.target.value!==''?Number(e.target.value):e.target.value})}/>)}
    {onRemove&&<Tool icon="close" className="danger view-remove-condition" label={tooltips.views.removeCondition} onClick={onRemove}/>}</div>;
}
export function ViewBlock({source,bookshelf,onChange,onRemove,onDuplicate,path,blockIndex=0}:{source:string;bookshelf?:import('../shared').Bookshelf;path?:string;blockIndex?:number;onChange?:(source:string)=>void|Promise<void>;onRemove?:()=>void|Promise<void>;onDuplicate?:(source:string)=>void|Promise<void>}){
  const context=useContext(ViewBlockContext),[active,setActive]=useState(()=>context?.session.viewTabs.get(path+'\0'+blockIndex)??''),[popup,setPopup]=useState<{kind:string;anchor:HTMLElement}|null>(null),[draft,setDraft]=useState<Definition|null>(null),[yaml,setYaml]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[saving,setSaving]=useState(false),[editing,setEditing]=useState<string|null>(null);
  const [status,setStatus]=useState<{tag?:TagInfo;field:TagField;write?:ReturnType<Session['tagFieldWriter']>}>(),[name,setName]=useState('');
  const statusSave=useFieldAutosave();
  const [creation,setCreation]=useState<{column?:string;date?:TagValue}>({}),[creationError,setCreationError]=useState('');
  const [search,setSearch]=useState('');
  const parsed=useMemo(()=>{try{return {value:parseViewBlock(source),error:''};}catch(e){return {value:null,error:String(e).replace(/^Error: /,'')};}},[source]);
  const block=parsed.value,candidate=block?.views.find(v=>v.id===active)??block?.views[0],tags=context?.snapshot.tags??[];
  const checked=useMemo(()=>{if(!candidate)return {view:undefined,error:''};try{validateView(candidate);return {view:candidate,error:''};}catch(e){return {view:{id:candidate.id,name:typeof candidate.name==='string'?candidate.name:candidate.id,type:'table' as const,fields:[]} as BlockView,error:String(e).replace(/^Error: /,'')};}},[candidate]);
  const view=checked.view,where=block?.query.where,unconfigured=!!where&&'any'in where&&!where.any.length;
  useEffect(()=>{if(path&&view)context?.session.viewTabs.set(path+'\0'+blockIndex,view.id);},[path,blockIndex,view?.id,context?.session]);
  const scroll=useMemo(()=>{if(!path||!context)return;const key=path+'\0'+blockIndex+'\0'+view?.id;if(!context.session.viewScrolls.has(key))context.session.viewScrolls.set(key,{left:0,top:0});return context.session.viewScrolls.get(key);},[path,blockIndex,view?.id,context?.session]);
  const [compactActions,setCompactActions]=useState(false);
  const container=useCallback((element:HTMLElement|null)=>{if(!element)return;const measure=()=>{const width=element.clientWidth;if(width>0)setCompactActions(width<480);};measure();const observer=new ResizeObserver(measure);observer.observe(element);return()=>observer.disconnect();},[]);
  const nameInput=useRef<HTMLInputElement>(null);
  const generation=useRef(0),identity=useMemo(()=>JSON.stringify([context?.snapshot.root,context?.snapshot.preferences?.features?.views,context?.snapshot.preferences?.query,context?.snapshot.fileErrors,context?.snapshot.cards.map(c=>[c.path,c.revision]),tags.map(t=>[t.tag,t.revision,t.fields,t.inherits,t.overrides])]),[context?.snapshot]);
  const resultKey=useMemo(()=>JSON.stringify([context?.snapshot.root,path,blockIndex,block,view?.id,search]),[context?.snapshot.root,path,blockIndex,block,view?.id,search]);
  const [result,setResult]=useState<ViewResults>(()=>context?.session.viewResults.get(resultKey)??{rows:[],total:0});
  useEffect(()=>{const version=++generation.current;let live=true;setError('');if(!context||!bookshelf&&!featureEnabled(context.snapshot.preferences,'views')||!block||!view||editing||unconfigured){setBusy(false);return;}const cached=context.session.viewResults.get(resultKey,identity);if(cached){setResult(cached);setBusy(false);return;}setBusy(true);const timer=setTimeout(()=>{void context.session.bridge.request<ViewResults>({kind:'viewCards',source,bookshelf:bookshelf?.path,search,view:view.id}).then(rows=>{if(live&&version===generation.current){context.session.viewResults.set(resultKey,identity,rows);setResult(rows);}}).catch(e=>{if(live&&version===generation.current)setError(String(e).replace(/^Error: /,''));}).finally(()=>{if(live&&version===generation.current)setBusy(false);});},80);return()=>{live=false;generation.current++;clearTimeout(timer);};},[source,view?.id,identity,resultKey,context?.session,editing,unconfigured]);
  const shown=draft??block,selected=checked.error?undefined:shown?.views.find(v=>v.id===(view?.id))??shown?.views[0];
  const fields=useMemo(()=>{
    const fields=queryFields(tags,queryTagScope(shown?.query.where,result.scopeTags??result.rows.flatMap(row=>tagsFrom(row.properties.tags))),context?.snapshot.preferences?.query??DEFAULT_QUERY_PREFERENCES);
    const keep=(rule?:Rule)=>{if(!rule)return;if('all'in rule)rule.all.forEach(keep);else if('any'in rule)rule.any.forEach(keep);else if('not'in rule)keep(rule.not);else if(!fields.some(f=>sameField(f.keys,rule.field)))try{fields.push(resolveField(rule.field,tags));}catch{/* The unavailable key remains visible in its condition. */}};
    keep(shown?.query.where);keep(selected?.filter);return fields;
  },[tags,shown,selected,result,context?.snapshot.preferences?.query]);
  const options=useMemo(()=>{
    const scope=queryTagScope(shown?.query.where,result.scopeTags??result.rows.flatMap(row=>tagsFrom(row.properties.tags)));
    const refs:FieldRef[]=[...queryFields(tags,scope.length?scope:[...new Set(result.rows.flatMap(row=>tagsFrom(row.properties.tags)))],context?.snapshot.preferences?.query??DEFAULT_QUERY_PREFERENCES).map(f=>f.keys),...(selected?.fields??[]),...(selected?.groupBy?[selected.groupBy]:[]),...(selected?.dateBy?[selected.dateBy]:[]),...(typeof selected?.sort==='object'?[selected.sort.field]:[])];
    return viewDisplayFields(refs,tags,context?.snapshot.preferences?.query??DEFAULT_QUERY_PREFERENCES);
  },[tags,shown,selected,result.rows,context?.snapshot.preferences?.query]);
  const owner=context?.snapshot.cards.find(c=>c.path===path),change=onChange??(owner?(next:string)=>context!.session.saveViewBlock(owner.path,owner.revision,blockIndex,source,next):undefined);
  const remove=onRemove??(owner?()=>context!.session.saveViewBlock(owner.path,owner.revision,blockIndex,source,null):undefined);
  const duplicate=onDuplicate??(owner?(next:string)=>context!.session.saveViewBlock(owner.path,owner.revision,blockIndex,source,next,true):undefined);
  const tabGroup=useId(),tabs=useTabDrag((source,target)=>reorder(source.key,target.before));
  useEffect(()=>{if(tabs.drag){setPopup(null);setDraft(null);}},[tabs.drag]);
  if(!context||!bookshelf&&!featureEnabled(context.snapshot.preferences,'views'))return <pre><code>{source}</code></pre>;
  function dismiss(back=false){
    if(popup?.kind==='editStatus')statusSave.flush();
    if(popup&&['query','filter','rename'].includes(popup.kind)&&draft&&JSON.stringify(draft)!==JSON.stringify(block)){
      if(!saving)void commit(draft,back).then(ok=>{if(ok&&back)panel('options');});
      return;
    }
    if(popup?.kind==='source'&&yaml!==source){
      if(saving)return;
      try{parseViewBlock(yaml);}catch(e){setError(String(e));return;}
      setSaving(true);void Promise.resolve(change?.(yaml)).then(()=>{setPopup(null);setError('');}).catch(e=>setError(String(e))).finally(()=>setSaving(false));return;
    }
    if(back){panel('options');return;}
    setPopup(null);setDraft(null);setError('');
  }
  function open(kind:string,anchor:HTMLElement){if(popup?.kind===kind&&popup.anchor===anchor){dismiss();return;}setDraft(block?structuredClone(block):null);setYaml(source);setError('');setPopup({kind,anchor});}
  async function commit(next:Definition,keep=false,id=selected?.id,definitions=tags){try{if(next.query.where)validateRule(next.query.where,definitions);const edited=next.views.find(v=>v.id===id)??next.views[0];validateView(edited,definitions);setSaving(true);await change?.(writeViewBlock(source,next));if(keep)setDraft(next);else{setPopup(null);setDraft(null);}setError('');return true;}catch(e){setError(String(e).replace(/^Error: /,''));return false;}finally{setSaving(false);}}
  async function chooseSource(tag?:TagInfo){
    if(!block)return;
    const definitions=tag?[...tags.filter(t=>t.tag!==tag.tag),tag]:tags;
    const statusField=tag&&resolveTag(definitions,tag.tag).fields.find(f=>f.type==='status')?.propertyKey;
    const next=structuredClone(draft??block);
    const filter=newViewBlock(tag?.tag).query.where!;
    next.query.where=unconfigured||!next.query.where?filter:{all:[next.query.where,filter]};
    const activeView=next.views.find(v=>v.id===view?.id)??next.views[0];
    if(statusField){
      activeView.fields??=['file.title'];
      if(!activeView.fields.some(ref=>fieldKeys(ref).includes(statusField)))activeView.fields.push(statusField);
      if(activeView.type==='kanban'&&!activeView.groupBy)activeView.groupBy=statusField;
    }
    return commit(next,false,activeView.id,definitions);
  }
  function statusEditor(anchor:HTMLElement,tag?:TagInfo,field=newStatus()){
    statusSave.clearError();setStatus({tag,field,write:tag&&context!.session.tagFieldWriter(tag)});setName(tag?.tag??'');
    if(popup)panel(tag?'editStatus':'newStatusTag');else open('newStatusTag',anchor);
  }
  async function saveStatus(){
    if(!context||!status||saving)return;
    const {field}=status;
    try{
      validateFields([field]);
      if(status.tag){dismiss();return;}
      const tagName=name.trim().replace(/^#/,'');
      if(!validTag(tagName))throw new Error(ui.tags.invalidTag);
      setSaving(true);
      const created=await context.session.createTag(tagName,[{...field,default:fieldOptions(field)[0]}]);
      await chooseSource(created);
    }catch(e){setError(String(e).replace(/^Error: /,''));}finally{setSaving(false);}
  }
  async function removeBlock(){try{setSaving(true);await remove?.();setPopup(null);setDraft(null);}catch(e){setError(String(e).replace(/^Error: /,''));}finally{setSaving(false);}}
  async function duplicateBlock(){if(!block||!duplicate)return;setSaving(true);try{await duplicate(writeViewBlock(source,{...block,name:t.copyName((block.name??t.blockName).slice(0,95))}));setPopup(null);setDraft(null);}catch(e){setError(String(e).replace(/^Error: /,''));}finally{setSaving(false);}}
  function tabMenu(id:string,anchor:HTMLElement){setActive(id);setEditing(null);if(popup?.anchor===anchor){setPopup(null);setDraft(null);}else if(change)open('options',anchor);else setPopup(null);}
  function reorder(id:string,before?:string){
    if(!block||!change||saving)return;
    const moved=block.views.find(v=>v.id===id);if(!moved)return;
    const views=block.views.filter(v=>v.id!==id),at=views.findIndex(v=>v.id===before);views.splice(at<0?views.length:at,0,moved);
    if(views.every((v,i)=>v.id===block.views[i].id)){setActive(id);setPopup(null);setEditing(null);return;}
    void commit({...block,views},false,id).then(saved=>{if(saved){setActive(id);setEditing(null);}});
  }
  function patchView(patch:Partial<BlockView>){if(draft&&selected)setDraft({...draft,views:draft.views.map(v=>v.id===selected.id?{...v,...patch}:v)});}
  function saveView(patch:Partial<BlockView>){if(draft&&selected)void commit({...draft,views:draft.views.map(v=>v.id===selected.id?{...v,...patch}:v)},true);}
  function panel(kind:string){setError('');if(popup)setPopup({...popup,kind});}
  const prefs=context.snapshot.preferences?.query??DEFAULT_QUERY_PREFERENCES;
  function displayed(refs:FieldRef[]){try{return viewDisplayFields(refs,tags,prefs);}catch{return [];}}
  const columns=displayed(['file.title',...(view?.fields??[])]),groupFields=displayed(view?.groupBy?[view.groupBy]:[]),group=groupFields.length===1?groupFields[0]:undefined,dateFields=displayed(view?.dateBy?[view.dateBy]:[]),dateField=dateFields.length===1?dateFields[0]:undefined;
  const editableFields=options.filter(f=>f.definition),groupChoices=editableFields.filter(f=>f.type==='status'||f.type==='select'&&!multipleChoices(f.definition!));
  const sort=typeof selected?.sort==='object'?selected.sort:selected?.sort==='manual'||selected?.type==='kanban'?undefined:{field:'file.name',direction:'asc' as const};
  const label=(ref?:FieldRef)=>ref?displayed([ref]).map(f=>f.name).join(' / '):t.none;
  async function saveProperty(row:TagResult,key:FieldRef,value:TagValue){
    await context!.session.setViewProperty(row.card.path,row.card.revision,key,value);
    const keys=viewPropertyTargets(key,tags,row.properties,prefs,true).map(t=>t.field.propertyKey),card=context!.session.state.snapshot?.cards.find(c=>c.path===row.card.path)??row.card;
    setResult(old=>({...old,rows:old.rows.map(r=>r.card.path===row.card.path?{card,properties:{...r.properties,...Object.fromEntries(keys.map(k=>[k,value]))}}:r)}));
  }
  async function moveCard(row:TagResult,from:string,to:string,position:{before?:string;after?:string;date?:TagValue}){
    if(!path||!view)return;
    const owner=bookshelf??context!.snapshot.cards.find(c=>c.path===path)??tags.find(t=>t.path===path);if(!owner)return;
    const previous=result,id=row.card.id,key=view.type==='timeline'&&position.date!==undefined?dateField?.keys:from!==to?group?.keys:undefined,value=view.type==='timeline'?position.date:to||null;
    const keys=key?viewPropertyTargets(key,tags,row.properties,prefs,true).map(t=>t.field.propertyKey):[];
    // Keep the dropped slot visible while the file transaction and indexed refresh finish.
    generation.current++;
    const updated=result.rows.map(r=>r.card.id===id?{...r,properties:{...r.properties,...Object.fromEntries(keys.map(key=>[key,value]))}}:r);
    const byId=new Map(updated.map(r=>[r.card.id,r]));
    setResult({...result,rows:['table','list'].includes(view.type)?moveCardId([],updated.map(r=>r.card.id),id,position.before,position.after).map(key=>byId.get(key)!):updated,columns:result.columns&&[...result.columns,...(result.columns.some(c=>c.value===to)?[]:[{value:to,ids:[],total:0}])].map(column=>{
      const had=column.ids.includes(id),ids=column.ids.filter(key=>key!==id),target=column.value===to;
      return {...column,ids:target?moveCardId([],ids,id,position.before,position.after):from===to?column.ids:ids,total:column.total+(target&&!had?1:!target&&had&&from!==to?-1:0)};
    })});
    try{await context!.session.moveViewCard({owner:{path,expected:owner.revision,source,block:blockIndex},view:view.id,card:{path:row.card.path,expected:row.card.revision},from,to,...position});}
    catch(error){setResult(previous);throw error;}
  }
  async function createCard(choice:number,column?:string,date?:TagValue){
    if(!block||!view||!path)return;
    const owner=bookshelf??context!.snapshot.cards.find(c=>c.path===path)??tags.find(t=>t.path===path);if(!owner)return;
    setSaving(true);setCreationError('');setEditing('@create');
    try{const card=await context!.session.createViewCard({path,expected:owner.revision,block:blockIndex,source},view.id,choice,column,date);setPopup(null);setDraft(null);(context!.onPreview??context!.onOpen)('card:'+card.id);}
    catch(e){setCreationError(String(e).replace(/^Error: /,''));}finally{setSaving(false);setEditing(null);}
  }
  function startCreate(anchor:HTMLElement,column?:string,date?:TagValue){
    if(!block||!view)return;setCreationError('');
    try{const choices=viewCreationChoices(block,view);if(!choices.length)throw new Error(t.errors.invalidCondition);if(choices.length===1)void createCard(0,column,date);else{setCreation({column,date});open('create',anchor);}}
    catch(e){setCreationError(String(e).replace(/^Error: /,''));}
  }
  function sortBy(field:FieldRef,direction:'asc'|'desc'){if(block&&view)void commit({...block,views:block.views.map(v=>v.id===view.id?{...v,sort:{field,direction}}:v)});}
  async function more(){
    if(!view)return;const version=generation.current;setBusy(true);
    try{const next=await context!.session.bridge.request<ViewResults>({kind:'viewCards',source,bookshelf:bookshelf?.path,search,view:view.id,offset:result.nextOffset??result.rows.length});if(version===generation.current){
      const combined={...next,rows:[...new Map([...result.rows,...next.rows].map(r=>[r.card.id,r])).values()],...(next.columns?{columns:next.columns.map(c=>({...c,ids:[...new Set([...(result.columns?.find(p=>p.value===c.value)?.ids??[]),...c.ids])]}))}: {})};
      context!.session.viewResults.set(resultKey,identity,combined);setResult(combined);
    }}catch(e){if(version===generation.current)setError(String(e));}finally{if(version===generation.current)setBusy(false);}
  }
  return <section ref={container} className="view-block" contentEditable={false} aria-label={bookshelf?ui.folders.bookshelf:t.addBlock} onPointerDown={e=>e.stopPropagation()} onKeyDown={e=>e.stopPropagation()}>
    {block&&view&&<>{bookshelf?<div className="bookshelf-controls">
      <div className="system-search"><Icon name="search"/><input type="search" aria-label={ui.folders.search} placeholder={ui.folders.search} value={search} onChange={e=>setSearch(e.target.value)}/><small>{result.total}</small></div>
      <label><input type="checkbox" aria-label={ui.folders.includeSubfolders} disabled={saving} checked={!!block.includeSubfolders} onChange={e=>void commit({...block,includeSubfolders:e.target.checked})}/>{ui.folders.includeSubfolders}</label>
    </div>:<div className="view-block-heading"><input ref={nameInput} className="view-block-name" aria-label={t.blockName} key={block.name??''} defaultValue={block.name??t.blockName} readOnly={!change} maxLength={100} onBlur={e=>{const name=e.currentTarget.value.trim();if(name&&name!==(block.name??t.blockName))void commit({...block,name});else e.currentTarget.value=block.name??t.blockName;}} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur();}else if(e.key==='Escape'){e.preventDefault();e.currentTarget.blur();}}}/><button className="view-query-button" disabled={!change} onClick={e=>open('query',e.currentTarget)}><Icon name="database" size={14}/>{t.query}</button><div className="toolbar-spacer"/>{change&&<Tool icon="more" label={tooltips.views.blockOptions} onClick={e=>open('blockOptions',e.currentTarget)}/>}</div>}{unconfigured?<div className="view-setup"><span>{t.chooseSource}</span>
      {change&&<>{!!tags.length&&<button disabled={saving} onClick={e=>open('chooseTag',e.currentTarget)}>{t.chooseTag}</button>}
      <button disabled={saving} onClick={e=>statusEditor(e.currentTarget)}><Icon name="plus" size={14}/>{t.newStatusTag}</button>
      <button disabled={saving} onClick={()=>void chooseSource()}>{t.allCards}</button></>}</div>:<div className="view-toolbar"><div className="view-tabs"><div role="tablist" aria-label={ui.tags.views} data-tab-strip data-tab-family="view" data-tab-group={tabGroup}>{block.views.map((v,i)=><button key={v.id} className="view-tab" data-tab-key={v.id} role="tab" aria-haspopup={change?"dialog":undefined} aria-expanded={change?popup?.anchor.dataset.tabKey===v.id:undefined} tabIndex={v.id===view.id?0:-1} aria-selected={v.id===view.id} onPointerDown={e=>{if(change&&!saving)tabs.begin(e,{family:'view',group:tabGroup,key:v.id});}} onKeyDown={e=>{
      if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();
      const next=e.key==='Home'?0:e.key==='End'?block.views.length-1:Math.max(0,Math.min(block.views.length-1,i+(e.key==='ArrowRight'?1:-1)));
      if(e.altKey&&change){if(next!==i)reorder(v.id,block.views[next+(next>i?1:0)]?.id);}
      else{setActive(block.views[next].id);setPopup(null);setEditing(null);(e.currentTarget.parentElement?.children[next] as HTMLElement)?.focus();}
    }} onContextMenu={e=>{e.preventDefault();tabMenu(v.id,e.currentTarget);}} onClick={()=>{setActive(v.id);setEditing(null);setPopup(null);setDraft(null);}}><Icon name={layoutIcon[v.type]} size={14}/>{typeof v.name==='string'?v.name:v.id}</button>)}</div>{change&&!checked.error&&<Tool icon="plus" label={tooltips.views.addView} onClick={e=>open('add',e.currentTarget)}/>}</div>{change&&!checked.error&&<><div className="toolbar-spacer"/><div className="view-actions">{(view.type==='table'||view.type==='list')&&<Tool icon="compact" label={tooltips.views.compact} aria-pressed={tableAppearance(view)==='compact'} disabled={saving} onClick={()=>void commit({...block,views:block.views.map(v=>v.id===view.id?{...v,type:'table',appearance:tableAppearance(view)==='compact'?'grid':'compact'}:v)})}/>}{!compactActions&&<><Tool icon="filter" className={view.filter&&(!('all'in view.filter)||view.filter.all.length>0)?'is-active':''} label={tooltips.views.filter} onClick={e=>open('filter',e.currentTarget)}/><Tool icon="arrowDown" label={tooltips.views.sort} onClick={e=>open('sort',e.currentTarget)}/></>}<Tool icon="more" label={tooltips.views.options} onClick={e=>open('options',e.currentTarget)}/>{path&&<button className="view-create" disabled={saving} onClick={e=>startCreate(e.currentTarget)}><Icon name="plus" size={14}/>{t.newCard}</button>}</div></>}</div>}</>}
    {(parsed.error||checked.error||error&&!popup)&&<div className="view-error" role="alert"><strong>{t.error}</strong><p>{parsed.error||checked.error||error}</p>{change&&<button onClick={e=>open('source',e.currentTarget)}>{t.editSource}</button>}</div>}
    {block&&view&&!unconfigured&&!parsed.error&&!checked.error&&!error&&<div className="view-results" aria-busy={busy}>
      <ViewResultContent scroll={scroll} view={view} result={result} columns={columns} group={group} dateField={dateField} onSort={change?sortBy:undefined} onCreate={path&&!saving?startCreate:undefined} onViewChange={patch=>{if(block&&view)return commit({...block,views:block.views.map(v=>v.id===view.id?{...v,...patch}:v)}).then(saved=>{if(!saved)throw new Error(t.errors.viewChanged);});}} snapshot={context.snapshot} editing={editing} onEditing={setEditing} onSave={saveProperty} onMove={path?moveCard:undefined} onOpen={context.onOpen} onPreview={context.onPreview} onNavigate={context.onNavigate}/>
      <div className="view-result-footer"><span role="status">{busy&&!result.total?t.loading:!result.total?t.empty:t.count(result.rows.length,result.total)}</span>{(result.nextOffset!==undefined||!result.columns&&result.rows.length<result.total)&&<button disabled={busy} onClick={()=>void more()}>{t.more}</button>}</div>
    </div>}
    {creationError&&<p role="alert" className="change-removed">{creationError}</p>}
    {popup&&<PropertyPopover anchor={popup.anchor} align={popup.kind==='query'||popup.anchor.dataset.tabKey?'start':'end'} className="view-setup-popover" label={popup.kind==='source'?t.source:t[popup.kind as 'query']??t.options} onClose={()=>dismiss()}><div className="view-popup" data-kind={popup.kind} key={popup.kind}>
      <div className="view-popup-heading">{['layout','properties','group','dateBy','rename',...(compactActions?['filter','sort']:[])].includes(popup.kind)&&<Tool className="view-back" icon="chevron" label={tooltips.views.back} onClick={()=>dismiss(true)}/>}<strong>{popup.kind==='filter'?t.filter+' · '+view?.name:popup.kind==='source'?t.source:popup.kind==='add'?t.addView:t[popup.kind as 'options']??t.options}</strong><Tool icon="close" label={tooltips.common.closeDialog} onClick={()=>dismiss()}/></div>
      {popup.kind==='source'?<><textarea aria-label={t.source} value={yaml} spellCheck={false} onChange={e=>setYaml(e.target.value)}/><button disabled={saving} onClick={()=>dismiss()}>{t.done}</button></>:draft&&selected&&<>
      {popup.kind==='chooseTag'&&<SearchChoice inline label={t.findTag} value="" choices={tags.map(tag=>({id:tag.tag,name:'#'+tag.tag}))} onChange={id=>void chooseSource(tags.find(tag=>tag.tag===id))}/>}
      {['newStatusTag','editStatus'].includes(popup.kind)&&status&&<form className="view-status-editor" onSubmit={e=>{e.preventDefault();e.stopPropagation();void saveStatus();}}>
        {status.tag?<strong>#{status.tag.tag} · {status.field.key}</strong>:<input data-initial-focus placeholder={ui.tags.name} aria-label={ui.tags.name} value={name} onChange={e=>setName(e.target.value)}/>}
        <StatusOptions field={status.field} onChange={field=>{setStatus({...status,field});if(status.write)statusSave.update(field,status.write);}}/>
        <button className="primary" disabled={saving||!name.trim()} type="submit">{status.tag?t.done:ui.tags.createTag}</button>
        {status.tag&&statusSave.error&&<small role="alert">{statusSave.error}</small>}
      </form>}
      {popup.kind==='query'&&<div className="view-tag-actions"><button disabled={saving} onClick={e=>statusEditor(e.currentTarget)}><Icon name="plus" size={13}/>{t.newStatusTag}</button>
        {tags.flatMap(tag=>tag.fields.filter(f=>f.type==='status'&&fields.some(option=>option.keys.includes(tag.tag+'/'+f.key))).map(f=><button key={tag.path+f.key} onClick={e=>statusEditor(e.currentTarget,tag,f)}>{t.editStatus} · #{tag.tag} · {f.key}</button>))}
      </div>}
      {(popup.kind==='query'||popup.kind==='filter')&&<RuleEditor root rule={(popup.kind==='query'?draft.query.where:selected.filter)??{all:[]}} fields={fields} tags={tags.map(tag=>tag.tag)} onChange={rule=>popup.kind==='query'?setDraft({...draft,query:{...draft.query,where:rule}}):patchView({filter:rule})}/>}
      {popup.kind==='blockOptions'&&<div className="view-menu-list"><button onClick={()=>{setPopup(null);setDraft(null);nameInput.current?.focus();nameInput.current?.select();}}><Icon name="edit"/><span>{t.renameBlock}</span></button>{duplicate&&<button disabled={saving} onClick={()=>void duplicateBlock()}><Icon name="copy"/><span>{t.duplicateBlock}</span></button>}<button onClick={()=>{setYaml(source);panel('source');}}><Icon name="code"/><span>{t.editSource}</span></button>{remove&&<><hr/><button className="danger" disabled={saving} onClick={()=>void removeBlock()}><Icon name="trash"/><span>{t.removeBlock}</span></button></>}</div>}
      {popup.kind==='options'&&<div className="view-menu-list">
        {compactActions&&<><button onClick={()=>panel('filter')}><Icon name="filter"/><span>{t.filter}</span></button><button onClick={()=>panel('sort')}><Icon name="arrowDown"/><span>{t.sort}</span></button><hr/></>}
        <button onClick={()=>panel('layout')}><Icon name={layoutIcon[selected.type]}/><span>{t.layout}</span><small>{t[selected.type==='list'?'table':selected.type]}</small><Icon name="chevron"/></button>
        <button onClick={()=>panel('properties')}><Icon name="table"/><span>{t.properties}</span><small>{columns.length}</small><Icon name="chevron"/></button>
        {selected.type==='kanban'&&<button onClick={()=>panel('group')}><Icon name="kanban"/><span>{t.group}</span><small>{label(selected.groupBy)}</small><Icon name="chevron"/></button>}
        {selected.type==='timeline'&&<button onClick={()=>panel('dateBy')}><Icon name="calendar"/><span>{t.dateBy}</span><small>{label(selected.dateBy)}</small><Icon name="chevron"/></button>}
        <hr/><button onClick={()=>panel('rename')}><Icon name="edit"/><span>{t.rename}</span></button><button disabled={saving} onClick={()=>{const copy={...selected,id:crypto.randomUUID(),name:t.copyName(selected.name)};void commit({...draft,views:[...draft.views,copy]},false,copy.id);setActive(copy.id);}}><Icon name="copy"/><span>{t.duplicate}</span></button>
        {draft.views.length>1&&<><hr/><button disabled={saving} className="danger" onClick={()=>void commit({...draft,views:draft.views.filter(v=>v.id!==selected.id)})}><Icon name="trash"/><span>{t.removeView}</span></button></>}
      </div>}
      {popup.kind==='layout'&&<div className="view-layout-choices">{layouts.map(type=><button disabled={saving} key={type} aria-pressed={(selected.type==='list'?'table':selected.type)===type} onClick={()=>saveView({type,...(type==='table'?{appearance:tableAppearance(selected)}:{}),...(type==='kanban'&&!selected.groupBy&&groupChoices[0]?{groupBy:groupChoices[0].keys}: {}),...(type==='timeline'&&!selected.dateBy&&editableFields.some(f=>f.type==='date')?{dateBy:editableFields.find(f=>f.type==='date')!.keys}: {})})}><Icon name={layoutIcon[type]} size={22}/><span>{t[type]}</span></button>)}</div>}
      {popup.kind==='properties'&&<div className="view-menu-properties">{options.filter(f=>!['tags','file.text'].includes(f.keys[0])).map(f=>{const refs=selected.fields??['file.title'],visible=displayed(['file.title',...refs]).some(c=>c.keys.some(key=>f.keys.includes(key)));return <label className="settings-toggle" key={f.keys.join('\0')}><span>{f.name}{!prefs.mergeProperties&&!!f.tags.length&&<small>{f.tags.map(t=>'#'+t).join(', ')}</small>}</span><input type="checkbox" role="switch" disabled={saving||f.keys[0]==='file.title'} checked={visible} onChange={e=>saveView({fields:e.target.checked?[...refs,f.keys]:displayed(refs).filter(c=>!c.keys.some(key=>f.keys.includes(key))).map(c=>c.keys)})}/></label>;})}</div>}
      {popup.kind==='group'&&<SearchChoice inline label={t.findProperty} value={JSON.stringify(group?.keys??[])} choices={groupChoices.map(f=>({id:JSON.stringify(f.keys),name:f.name,detail:!prefs.mergeProperties?f.tags.map(t=>'#'+t).join(', '):undefined}))} onChange={id=>saveView({groupBy:JSON.parse(id) as FieldRef})}/>}
      {popup.kind==='dateBy'&&<SearchChoice inline label={t.findProperty} value={JSON.stringify(dateField?.keys??[])} choices={editableFields.filter(f=>f.type==='date').map(f=>({id:JSON.stringify(f.keys),name:f.name,detail:!prefs.mergeProperties?f.tags.join(', '):undefined}))} onChange={id=>saveView({dateBy:JSON.parse(id) as FieldRef})}/>}
      {popup.kind==='create'&&<div className="view-menu-list"><small>{t.chooseContext}</small>{viewCreationChoices(draft,selected).map((rules,i)=><button key={i} disabled={saving} onClick={()=>void createCard(i,creation.column,creation.date)}>{rules.map(rule=>rule.field==='tags'?'#'+rule.value:label(rule.field)+': '+rule.value).join(' · ')||t.allCards}</button>)}</div>}
      {popup.kind==='rename'&&<form onSubmit={e=>{e.preventDefault();dismiss();}}><input autoFocus aria-label={t.name} value={selected.name} maxLength={100} onChange={e=>patchView({name:e.target.value})}/><button disabled={saving} type="submit">{t.done}</button></form>}
      {popup.kind==='sort'&&<div className="view-menu-list">{[{field:'file.name',name:t.fields.fileName},{field:'tags',name:t.fields.tags},...(['table','list','kanban','timeline'].includes(selected.type)?[{field:'manual',name:t.manual}]:[]),...(selected.type==='timeline'&&selected.dateBy?[{field:selected.dateBy,name:t.startSort,part:'start' as const},{field:selected.dateBy,name:t.endSort,part:'end' as const}]:[]),...((selected.type==='table'||selected.type==='list')?columns.filter(f=>!['file.name','tags'].includes(f.keys[0])).map(f=>({field:f.keys,name:f.name})):[]),...(sort&&selected.type!=='timeline'&&!['file.name','tags'].includes(fieldKeys(sort.field)[0])&&!((selected.type==='table'||selected.type==='list')&&columns.some(f=>sameField(f.keys,sort.field)))?[{field:sort.field,name:label(sort.field)}]:[])].map(option=>{const checked=option.field==='manual'?!sort:!!sort&&sameField(sort.field,option.field)&&(!('part'in option)||(sort.part??'start')===option.part);return <button key={JSON.stringify(option)} disabled={saving} onClick={()=>saveView({sort:option.field==='manual'?'manual':{field:option.field,direction:'asc',...('part'in option?{part:option.part}:{})}})}><MenuCheck checked={checked}/><span>{option.name}</span></button>;})}{sort&&<><hr/>{(['asc','desc'] as const).map(direction=><button key={direction} disabled={saving} onClick={()=>saveView({sort:{...sort,direction}})}><MenuCheck checked={sort.direction===direction}/><Icon name={direction==='asc'?'up':'arrowDown'}/><span>{direction==='asc'?t.ascending:t.descending}</span></button>)}</>}</div>}


      {popup.kind==='add'&&<form onSubmit={e=>{e.preventDefault();const data=new FormData(e.currentTarget),v={id:crypto.randomUUID(),name:String(data.get('name')),type:String(data.get('type')) as BlockView['type'],fields:['file.title'],...(data.get('type')==='timeline'?{dateBy:editableFields.find(f=>f.type==='date')?.keys}:{}),...(data.get('type')==='kanban'?{groupBy:groupChoices[0]?.keys}:{})};void commit({...draft,views:[...draft.views,v]},false,v.id);setActive(v.id);}}><label>{t.name}<input name="name" aria-label={t.name} required maxLength={100}/></label><label>{t.layout}<select name="type" aria-label={t.layout}>{layouts.map(type=><option key={type} value={type}>{t[type]}</option>)}</select></label><button type="submit" disabled={saving}>{t.addView}</button></form>}
      {['query','filter'].includes(popup.kind)&&<div className="view-popup-footer"><button disabled={saving} onClick={()=>dismiss()}>{t.done}</button></div>}
      </>}{error&&<p role="alert" className="change-removed">{error}</p>}
    </div></PropertyPopover>}
  </section>;
}
export function defaultViewSource(tag?:string){
  const block=newViewBlock(tag);
  if(!tag)block.query.where={any:[]};
  return writeViewBlock('',block);
}
