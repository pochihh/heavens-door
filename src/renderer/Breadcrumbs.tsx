import {folderNavigation} from './folder-navigation';
import { ui } from '../text/ui';
import { tooltips } from '../text/tooltips';
import type { NavigationMode } from '../layout';
import { useCallback, useState } from 'react';
import type { Snapshot } from '../shared';
import { documentInfo, parent, portable } from './documents';
import { DocumentIcon } from './Icons';
import { InlineName } from './InlineName';
import { ActionMenu, type MenuState } from './Overlays';

export function Breadcrumbs({layoutIcon,documentKey,snapshot,onNavigate,onRename,onIcon}:{layoutIcon?:'book'|'map';documentKey:string;snapshot:Snapshot;onNavigate:(key:string,mode?:NavigationMode)=>void;onRename:(key:string,name:string)=>Promise<void>;onIcon:()=>void}) {
  const info=documentInfo(documentKey,snapshot),folder=info.kind==='board'?parent(info.id):parent(info.path);
  const [menu,setMenu]=useState<MenuState|null>(null),dismiss=useCallback(()=>setMenu(null),[]);
  const ancestors: {name:string;key?:string;path:string}[]=[];
  if(info.kind!=='graph'&&info.kind!=='system'&&(info.kind!=='board'||info.id)){
    ancestors.push({name:snapshot.name,key:'board:',path:snapshot.root});
    let path='';for(const part of portable(folder).split('/').filter(Boolean)){path=path?path+'/'+part:part;ancestors.push({name:part,path,key:folderNavigation(path,snapshot.preferences)??(snapshot.boards.some(b=>portable(b.folder)===path)?'board:'+path:undefined)});}
  }
  function context(key:string,anchor:HTMLElement,x:number,y:number){setMenu({label:ui.breadcrumbs.breadcrumbActions,anchor,x,y,actions:[{label:ui.common.openInNewTab,icon:'external',run:()=>onNavigate(key,'new')},{label:ui.common.openInAnotherTabGroup,icon:'splitRight',run:()=>onNavigate(key,'other')}]});}
  const editable=info.exists&&(info.kind==='card'||info.kind==='board');
  return <nav className="document-breadcrumb" aria-label={ui.breadcrumbs.fileLocation}>
    {ancestors.map(item=><span className="breadcrumb-part" key={item.path}>{item.key?<button data-tooltip={item.path} onClick={()=>onNavigate(item.key!)} onContextMenu={e=>{e.preventDefault();context(item.key!,e.currentTarget,e.clientX,e.clientY);}} onKeyDown={e=>{if(e.key==='ContextMenu'||e.shiftKey&&e.key==='F10'){e.preventDefault();const r=e.currentTarget.getBoundingClientRect();context(item.key!,e.currentTarget,r.left,r.bottom);}}}><DocumentIcon value={snapshot.preferences?.icons[item.key]} fallback={documentInfo(item.key,snapshot).icon}/><span>{item.name}</span></button>:<span data-tooltip={item.path}>{item.name}</span>}<span className="breadcrumb-divider" aria-hidden="true">/</span></span>)}
    <span className="breadcrumb-current" aria-current="page">
      <button className="document-icon-button" aria-label={ui.icons.changeIcon} data-tooltip={tooltips.icons.changeIcon} onClick={onIcon}><DocumentIcon value={snapshot.preferences?.icons[documentKey]} fallback={layoutIcon??info.icon}/></button>
      {editable?<InlineName name={info.kind==='card'?info.title.replace(/\.md$/,''):info.title} suffix={info.kind==='card'?'.md':''} tooltip={info.path||snapshot.root} onRename={name=>onRename(documentKey,name)}/>:<span data-tooltip={info.path||snapshot.root}>{info.title}</span>}
    </span>
    {menu&&<ActionMenu menu={menu} onClose={dismiss}/>}
  </nav>;
}
