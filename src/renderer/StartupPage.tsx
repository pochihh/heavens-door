import {useEffect,useState} from 'react';
import {ui} from '../text/ui';
import {WorkspaceManager} from './WorkspaceMenu';
import type {Session} from './session';

export function StartupPage({session}:{session:Session}){
 const [version,setVersion]=useState<string>();
 useEffect(()=>{let live=true;void session.bridge.updateState().then(state=>{if(live)setVersion(state.currentVersion);}).catch(error=>{console.error(error);if(live)setVersion(ui.notices.unknownVersion);});return()=>{live=false;};},[session]);
 return <main className="workspace-start-manager" aria-label={ui.workspace.manage}>
  <header className="startup-brand"><span className="startup-logo" role="img" aria-label={ui.common.appName}/><div><h1>{ui.common.appName}</h1><p className="startup-version">{version?ui.updates.version(version):ui.updates.loading}</p></div></header>
  <WorkspaceManager snapshot={null} session={session}/>
 </main>;
}
