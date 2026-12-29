import { test } from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { Workspace } from '../src/core/workspace';
import { Session } from '../src/renderer/session';
import {newViewBlock,writeViewBlock,viewBlockRanges} from '../src/view-block';
import {defaultDocks} from '../src/layout';
import type { Bridge } from '../src/shared';

test('typing during an in-flight save is retained, and conflicting drafts remain recoverable',async t => {
  const folder=await fs.mkdtemp(join(tmpdir(),'heavens-door-session-'));
  const root=join(folder,'notes'); await fs.mkdir(root);
  const w=await Workspace.open(root,join(folder,'cache')); await w.create('','untitled',0,0);
  let release: () => void = () => undefined;
  let saving: () => void = () => undefined;
  let block=true;
  const started=new Promise<void>(resolve => { saving=resolve; });
  const gate=new Promise<void>(resolve => { release=resolve; });
  const bridge={request:async request => {
    if (request.kind === 'card') return w.card(request.path);
    if (request.kind === 'snapshot') return w.snapshot();
    if (request.kind === 'saveCard') {
      if (block) { block=false; saving(); await gate; }
      return w.saveCard(request.path,request.body,request.expected);
    }
    throw new Error('Unexpected request');
  }} as Bridge;
  const session=new Session(bridge); session.update({snapshot:w.snapshot()});
  t.after(async () => { session.dispose(); w.close(); await fs.rm(folder,{recursive:true,force:true}); });
  await session.select('untitled.md'); session.edit('First');
  const flush=session.run(() => session.flush()); await started;
  session.edit('First plus a newer keystroke'); release(); await flush;
  assert.equal((await w.card('untitled.md')).body,'First plus a newer keystroke');
  assert.equal(session.state.draft?.dirty,false);
  assert.equal(session.undoHistory.past.length,1);
  await fs.writeFile(join(root,'untitled.md'),(await w.read('untitled.md'))+'\nAn external edit');
  session.edit('A local draft');
  await assert.rejects(() => session.run(() => session.flush()),/External changes/);
  assert.equal(session.state.draft?.body,'A local draft');
  assert.equal(session.state.draft?.dirty,true);
  assert.match(await w.read('untitled.md'),/An external edit/);
});

test('reload, quit and update flush drafts independently of the UI, and refuse to discard a conflicting draft',async t => {
  const folder=await fs.mkdtemp(join(tmpdir(),'heavens-door-reload-'));
  const root=join(folder,'notes');await fs.mkdir(root);
  const w=await Workspace.open(root,join(folder,'cache'));await w.create('','untitled',0,0);
  let handler:(action:'reload'|'close'|'update')=>void=() => undefined;
  const completed:string[]=[],cancelled:string[]=[];
  const bridge={setWindowTheme:async()=>{},setAutomaticDownloads:async enabled=>({currentVersion:'test',status:'idle',canInstall:false,automaticDownloads:enabled}),cssSnippets:async()=>[],importCssSnippets:async()=>{},revealCssSnippets:async()=>{},onCssSnippetsChange:()=>()=>{},importPdfFile:async()=>{throw new Error('Unexpected PDF attachment');},relinkPdfSource:async()=>null,chooseReadingFiles:async()=>({imports:[],errors:[]}),importReading:async()=>{throw new Error('Unexpected reading import');},capturePage:async()=>{throw new Error('Unexpected capture');},capturePairing:async()=>{throw new Error('Unexpected pairing');},refreshFeed:async()=>({imported:0}),attachmentData:async()=>new Uint8Array(),updateState:async()=>({currentVersion:'0.1.2',status:'idle',canInstall:false}),checkUpdates:async()=>({currentVersion:'0.1.2',status:'up-to-date',canInstall:false}),downloadUpdate:async()=>({currentVersion:'0.1.2',status:'idle',canInstall:false}),installUpdate:async()=>undefined,openDownloadPage:async()=>undefined,openExternal:async()=>undefined,onUpdateChange:()=>()=>undefined,resolveImage:async()=>[],importImageLink:async()=>({src:'',alt:''}),importImage:async()=>({src:"_assets/test.png",alt:"Test"}),imageData:async()=>new Uint8Array(),copyImage:async()=>undefined,appLogo:async()=>({image:'',custom:false}),importAppLogo:async()=>null,applyAppLogo:async()=>({image:'',custom:false}),cancelAppLogo:async()=>undefined,resetAppLogo:async()=>({image:'',custom:false}),revealBranding:async()=>undefined,appSettings:async()=>({hardwareAcceleration:true,restartRequired:false}),setHardwareAcceleration:async enabled=>({hardwareAcceleration:enabled,restartRequired:!enabled}),onAppSettingsChange:()=>()=>undefined,graphicsDiagnostics:async()=>({hardwareAcceleration:true,features:{},electron:'test',chromium:'test'}),reorderWorkspaces:async()=>[],renameWorkspace:async()=>[],relinkWorkspace:async()=>[],unregisterWorkspace:async()=>[],listWorkspaces:async()=>[],openWorkspace:async()=>w.snapshot(),revealFile:async()=>undefined,newWindow:async()=>undefined,platform:'darwin',chooseWorkspace:async () => w.snapshot(),demo:async () => w.snapshot(),onChange:() => () => undefined,reload:() => undefined,assetUrl:path => path,currentWorkspace:async () => w.snapshot(),onClosing:callback => {handler=callback;return () => undefined;},finishClosing:action => completed.push(action),cancelClosing:action => cancelled.push(action),request:async request => {
    if (request.kind === 'card') return w.card(request.path);
    if (request.kind === 'saveCard') return w.saveCard(request.path,request.body,request.expected);
    throw new Error('Unexpected request');
  },plugins:async()=>({plugins:[]})} as Bridge;
  const session=new Session(bridge);session.connectWindow();
  t.after(async () => {session.dispose();w.close();await fs.rm(folder,{recursive:true,force:true});});
  await session.resume();await session.select('untitled.md');session.edit('Save before reload');
  handler('reload');await session.run(async () => undefined);
  assert.deepEqual(completed,['reload']);assert.equal((await w.card('untitled.md')).body,'Save before reload');
  session.edit('Save before updating');handler('update');await session.run(async()=>undefined);assert.deepEqual(completed,['reload','update']);assert.equal((await w.card('untitled.md')).body,'Save before updating');
  await fs.writeFile(join(root,'untitled.md'),(await w.read('untitled.md'))+'\nExternal edit');
  session.edit('Keep my conflicting draft');handler('close');await session.run(async () => undefined);
  assert.deepEqual(cancelled,['close']);assert.deepEqual(completed,['reload','update']);handler('update');await session.run(async()=>undefined);assert.deepEqual(cancelled,['close','update']);
  assert.equal(session.state.draft?.body,'Keep my conflicting draft');assert.equal(session.state.draft?.dirty,true);
});

test('typing in the previous card while the next card loads is saved before switching',async t => {
  const folder=await fs.mkdtemp(join(tmpdir(),'heavens-door-switch-'));
  const root=join(folder,'notes');await fs.mkdir(root);
  const w=await Workspace.open(root,join(folder,'cache'));await w.create('','a',0,0);await w.create('','b',400,0);
  let release:()=>void=() => undefined,loading:()=>void=() => undefined;
  const gate=new Promise<void>(resolve => {release=resolve;});
  const started=new Promise<void>(resolve => {loading=resolve;});
  const bridge={request:async request => {
    if (request.kind === 'card') {if (request.path === 'b.md') {loading();await gate;}return w.card(request.path);}
    if (request.kind === 'saveCard') return w.saveCard(request.path,request.body,request.expected);
    throw new Error('Unexpected request');
  }} as Bridge;
  const session=new Session(bridge);session.update({snapshot:w.snapshot()});
  t.after(async () => {session.dispose();w.close();await fs.rm(folder,{recursive:true,force:true});});
  await session.select('a.md');const switching=session.select('b.md');await started;
  session.edit('A final keystroke in A');release();await switching;
  assert.equal((await w.card('a.md')).body,'A final keystroke in A');assert.equal(session.state.draft?.card.path,'b.md');
});

test('rapid board edits save against their predecessor and remain undoable without overwriting external edits',async t => {
  const folder=await fs.mkdtemp(join(tmpdir(),'heavens-door-drag-'));
  const root=join(folder,'notes');await fs.mkdir(root);
  const w=await Workspace.open(root,join(folder,'cache'));await w.createFolder('','Ideas');await w.create('Ideas','a',0,0);
  const boardNow=()=>w.snapshot().boards.find(b=>b.folder==='Ideas')!;
  let release:()=>void=() => undefined,started:()=>void=() => undefined;
  const gate=new Promise<void>(resolve => {release=resolve;}),saving=new Promise<void>(resolve => {started=resolve;});
  let writes=0;
  const bridge={request:async request => {
    if (request.kind === 'saveBoard') {if (++writes === 1) {started();await gate;}return w.saveBoard(request.board,request.expected);}
    if (request.kind === 'write') return w.write(request.changes);
    if (request.kind === 'snapshot') return w.snapshot();
    throw new Error('Unexpected request');
  }} as Bridge;
  const session=new Session(bridge);session.update({snapshot:w.snapshot()});
  t.after(async () => {session.dispose();w.close();await fs.rm(folder,{recursive:true,force:true});});
  const original=boardNow();
  // Property order may change when the board is serialized and read back.
  const first={...original,cards:original.cards.map(({cardId,...p}) => ({cardId,...p,x:100}))};
  const second={...first,cards:first.cards.map(p => ({...p,x:200}))};
  const a=session.board(first,'Move cards',original);await saving;
  const pending=session.pendingBoard(original);
  assert.equal(pending,first);
  const b=session.board(second,'Move cards',pending);release();await Promise.all([a,b]);
  assert.equal(session.pendingBoard(original),original);
  assert.equal(boardNow().cards[0].x,200);assert.equal(session.state.error,'');
  assert.equal(session.undoHistory.past.length,2);
  await session.undo();assert.equal(boardNow().cards[0].x,100);
  await session.undo();assert.equal(boardNow().cards[0].x,0);
  await session.undo(true);await session.undo(true);assert.equal(boardNow().cards[0].x,200);
  const auto=boardNow(),fixed={...auto,cards:auto.cards.map(p=>({...p,autoHeight:false}))};
  await session.board(fixed,'Use fixed card height',auto);
  assert.equal(boardNow().cards[0].autoHeight,false);
  await assert.rejects(()=>session.board({...auto,cards:auto.cards.map(p=>({...p,x:300}))},'Stale move',auto),/changed/);
  assert.equal(boardNow().cards[0].autoHeight,false,'a stale gesture cannot overwrite a newer height mode');
  await session.undo();assert.equal(boardNow().cards[0].autoHeight,undefined);
  const beforePdf=boardNow();await session.board({...beforePdf,cards:beforePdf.cards.map(p=>({...p,pdf:{expanded:true}}))},'Expand PDF preview',beforePdf);
  await assert.rejects(()=>session.board({...beforePdf,cards:beforePdf.cards.map(p=>({...p,x:300}))},'Stale arrangement',beforePdf),/changed/);
  assert.equal(boardNow().cards[0].pdf?.expanded,true,'arrangement cannot overwrite a newer PDF view setting');await session.undo();
  const before=boardNow(),external={...before,cards:before.cards.map(p => ({...p,y:500}))};
  await w.saveBoard(external,before.revision);await session.refresh();
  await assert.rejects(() => session.board({...before,cards:before.cards.map(p => ({...p,x:300}))},'Move cards',before),/changed|changes/i);
  assert.equal(boardNow().cards[0].y,500,'a refreshed external edit is not overwritten');
  assert.equal(boardNow().cards[0].x,200);
});

test('registered workspace switching saves first and keeps the old workspace when opening fails',async t=>{
  const folder=await fs.mkdtemp(join(tmpdir(),'heavens-door-workspace-switch-')),root=join(folder,'Notes');await fs.mkdir(root);
  const w=await Workspace.open(root,join(folder,'cache'));await w.create('','a',0,0);
  let fail=true;
  const bridge={request:async (request:Parameters<Bridge['request']>[0])=>{
    if(request.kind==='card')return w.card(request.path);
    if(request.kind==='saveCard')return w.saveCard(request.path,request.body,request.expected);
    throw new Error('Unexpected request');
  },openWorkspace:async()=>{
    assert.equal((await w.card('a.md')).body,'Save before changing workspace');
    if(fail)throw new Error('Workspace unavailable');
    return {...w.snapshot(),root:'/second',cards:[]};
  }} as unknown as Bridge;
  const session=new Session(bridge);session.update({snapshot:w.snapshot()});
  t.after(async()=>{session.dispose();w.close();await fs.rm(folder,{recursive:true,force:true});});
  await session.select('a.md');session.edit('Save before changing workspace');
  await assert.rejects(()=>session.open(false,'/second'),/unavailable/);
  assert.equal(session.state.snapshot?.root,w.root);assert.equal(session.state.draft?.body,'Save before changing workspace');
  assert.equal(session.state.status,'Needs attention');assert.equal(session.undoHistory.past.length,1);
  fail=false;await session.open(false,'/second');
  assert.equal(session.state.snapshot?.root,'/second');assert.equal(session.state.draft,null);assert.equal(session.undoHistory.past.length,0);
});


test('pending workspace layout saves before closing or switching and survives a failed write',async t=>{
  const folder=await fs.mkdtemp(join(tmpdir(),'heavens-layout-save-')),root=join(folder,'Notes');await fs.mkdir(root);
  const w=await Workspace.open(root,join(folder,'cache'));
  let fail=true,closing:(action:'reload'|'close'|'update')=>void=()=>undefined;
  const completed:string[]=[],cancelled:string[]=[];
  const bridge={request:async(request:Parameters<Bridge['request']>[0])=>{
    if(request.kind==='preferences'){
      if(fail){fail=false;session.schedulePreferences({navigation:{files:{scroll:42}}},w.root);throw new Error('Disk unavailable');}
      return w.setPreferences(request.patch);
    }
    throw new Error('Unexpected request');
  },onClosing:(callback:typeof closing)=>{closing=callback;return()=>undefined;},finishClosing:(action:string)=>completed.push(action),cancelClosing:(action:string)=>cancelled.push(action),openWorkspace:async()=>{
    const saved=w.snapshot().preferences!;assert.equal(saved.docks?.left.collapsed,true);assert.deepEqual(saved.navigation?.files,{expanded:['','assets'],scroll:42});
    return {...w.snapshot(),root:'/second'};
  }} as unknown as Bridge;
  const session=new Session(bridge);session.update({snapshot:w.snapshot()});session.connectWindow();
  t.after(async()=>{session.dispose();w.close();await fs.rm(folder,{recursive:true,force:true});});
  const docks=defaultDocks();docks.left.collapsed=true;
  session.schedulePreferences({docks,navigation:{files:{expanded:['','assets']}}},w.root);
  closing('reload');await session.run(async()=>undefined);assert.deepEqual(cancelled,['reload']);assert.ok(session.hasPendingPreferences('docks'));
  closing('reload');await session.run(async()=>undefined);assert.deepEqual(completed,['reload']);assert.equal(session.hasPendingPreferences('docks'),false);
  await session.open(false,'/second');session.schedulePreferences({docks:defaultDocks()},w.root);assert.equal(session.hasPendingPreferences('docks'),false,'late callbacks from the previous workspace cannot change the new workspace');
});

test('renaming flushes drafts, retains edits arriving during rename and follows the card through undo',async t=>{
  const folder=await fs.mkdtemp(join(tmpdir(),'heavens-door-rename-')),root=join(folder,'notes');await fs.mkdir(root);
  const w=await Workspace.open(root,join(folder,'cache'));await w.createFolder('','Ideas');await w.create('Ideas','original',0,0);
  const original=await w.card('Ideas/original.md');
  let release:()=>void=()=>undefined,started:()=>void=()=>undefined;
  const gate=new Promise<void>(resolve=>{release=resolve;}),renaming=new Promise<void>(resolve=>{started=resolve;});
  const bridge={request:async r=>{
    if(r.kind==='card')return w.card(r.path);
    if(r.kind==='saveCard')return w.saveCard(r.path,r.body,r.expected);
    if(r.kind==='renameCard'){started();await gate;return w.renameCard(r.path,r.stem,r.expected);}
    if(r.kind==='renameBoard')return w.renameBoard(r.folder,r.name,r.expected);
    if(r.kind==='write')return w.write(r.changes);
    if(r.kind==='snapshot')return w.snapshot();
    throw new Error('Unexpected request '+r.kind);
  }} as Bridge;
  const session=new Session(bridge);session.update({snapshot:w.snapshot()});
  t.after(async()=>{session.dispose();w.close();await fs.rm(folder,{recursive:true,force:true});});
  await session.select(original.path);session.edit('# Unsaved title');
  const pending=session.renameCard(original.id,'renamed');await renaming;
  session.edit('# Unsaved title\n\nTyped during rename');const queued=session.select(original.path);release();await pending;await queued;
  assert.equal(session.state.draft?.card.path,'Ideas/renamed.md');assert.equal(session.state.draft?.dirty,true);
  await session.run(()=>session.flush());assert.match((await w.card('Ideas/renamed.md')).body,/Typed during rename/);
  await assert.rejects(()=>w.read(original.path),/ENOENT/);
  await session.undo();await session.undo();
  assert.equal(session.state.draft?.card.path,original.path);assert.equal(session.state.draft?.card.id,original.id);
  assert.equal((await w.card(original.path)).body,'# Unsaved title');
  await session.undo(true);assert.equal(session.state.draft?.card.path,'Ideas/renamed.md');
  const {documentInfo}=await import('../src/renderer/documents');
  assert.equal(documentInfo('card:'+original.id,session.state.snapshot!).title,'renamed.md','ID-based tabs and starred entries resolve the new filename');
  await session.renameBoard('Ideas','Thoughts');assert.equal(session.state.draft?.card.path,'Thoughts/renamed.md');
  await session.undo();assert.equal(session.state.draft?.card.path,'Ideas/renamed.md');
  await session.undo(true);assert.equal(session.state.draft?.card.path,'Thoughts/renamed.md');
});

test('card deletion confirms content, preserves trash and references, and restores the entire selection with undo',async t=>{
  const folder=await fs.mkdtemp(join(tmpdir(),'heavens-delete-')),root=join(folder,'notes');await fs.mkdir(root);
  const w=await Workspace.open(root,join(folder,'cache'));
  await w.createFolder('','Ideas');await w.createFolder('','Other');
  await w.create('Ideas','empty',0,0);await w.create('Ideas','written',500,0);
  const empty=await w.card('Ideas/empty.md'),written=await w.card('Ideas/written.md');
  await w.saveCard(empty.path,'# \n\n',empty.revision);
  let board=w.snapshot().boards.find(b=>b.folder==='Ideas')!;
  board=(await w.saveBoard({...board,edges:[{id:'e',from:board.cards[0].id,to:board.cards[1].id}]},board.revision)).snapshot.boards.find(b=>b.folder==='Ideas')!;
  const other=w.snapshot().boards.find(b=>b.folder==='Other')!;
  await w.saveBoard({...other,cards:[{...board.cards[0],id:'reference'}]},other.revision);
  const otherRaw=await w.read(other.path);
  const mother=w.snapshot().boards.find(b=>!b.folder)!;
  assert.deepEqual((await w.prepareDeletion(mother.path,mother.cards.map(p=>p.id),[],mother.revision)).changes,[],'card deletion never deletes whiteboard folders');
  const bridge={request:async r=>{
    if(r.kind==='card')return w.card(r.path);
    if(r.kind==='saveCard')return w.saveCard(r.path,r.body,r.expected);
    if(r.kind==='prepareDeletion')return w.prepareDeletion(r.path,r.placements,r.edges,r.expected);
    if(r.kind==='write')return w.write(r.changes);
    if(r.kind==='snapshot')return w.snapshot();
    throw new Error('Unexpected request '+r.kind);
  }} as Bridge;
  const session=new Session(bridge);session.update({snapshot:w.snapshot()});
  t.after(async()=>{session.dispose();w.close();await fs.rm(folder,{recursive:true,force:true});});
  const current=()=>session.state.snapshot!.boards.find(b=>b.path===board.path)!;
  const emptyBytes=await w.read(empty.path),boardBytes=await w.read(board.path);
  assert.equal(await session.deleteSelection(current(),[board.cards[0].id],[],()=>assert.fail('blank heading needs no confirmation')),true);
  await assert.rejects(w.read(empty.path),/ENOENT/);
  const trash=session.undoHistory.past.at(-1)!.edits.find(e=>e.path.startsWith('.heavens-door/trash/'))!.path;
  assert.equal(await fs.readFile(join(root,trash),'utf8'),emptyBytes);
  assert.equal(current().cards.length,1);assert.equal(current().edges.length,0);
  assert.equal(await w.read(other.path),otherRaw,'other boards retain missing references');
  await w.scan();assert.equal(w.snapshot().cards.length,1,'trash is excluded from indexing after restart/rescan');
  await session.undo();assert.equal(await w.read(empty.path),emptyBytes);assert.equal(await w.read(board.path),boardBytes);
  await assert.rejects(fs.readFile(join(root,trash)),/ENOENT/);
  await session.undo(true);await session.undo();
  await session.select(written.path);session.edit('# My title\n\nUnsaved content');
  let confirmations=0;
  const cancel=(names:string[])=>{confirmations++;assert.deepEqual(names,[empty.path,written.path]);return false;};
  assert.equal(await session.deleteSelection(current(),current().cards.map(p=>p.id),['e'],cancel),false);
  assert.equal(confirmations,1);assert.equal(current().cards.length,2);assert.equal(current().edges.length,1);
  assert.match((await w.card(written.path)).body,/Unsaved content/,'draft flushes before confirmation');
  const before=await w.read(written.path),step=session.undoHistory.past.length;
  assert.equal(await session.deleteSelection(current(),current().cards.map(p=>p.id),['e'],()=>true),true);
  assert.equal(current().cards.length,0);assert.equal(session.undoHistory.past.length,step+1);
  await session.undo();assert.equal(await w.read(written.path),before);assert.equal(current().cards.length,2);assert.equal(current().edges.length,1);
  const stale=await w.prepareDeletion(current().path,[current().cards[1].id],[],current().revision);
  const card=await w.card(written.path);await w.saveCard(card.path,'# External update',card.revision);
  await assert.rejects(w.write(stale.changes),/External changes/);
  assert.equal((await w.card(written.path)).body,'# External update');
  assert.equal(await w.read(board.path),boardBytes,'failed deletion does not partially remove placements');
  for(const body of ['# Title','![image](asset.png)','[Link](https://example.com)','---\nstatus: todo\n---\n']){
    const raw=body.startsWith('---')?body:'---\ncard-id: content\n---\n'+body;
    const now=await w.card(written.path);await w.write([{path:written.path,content:raw,expected:now.revision}]);
    const b=w.snapshot().boards.find(b=>b.path===board.path)!,p=b.cards.find(p=>p.cardId===(w.snapshot().cards.find(c=>c.path===written.path)!.id))!;
    assert.deepEqual((await w.prepareDeletion(b.path,[p.id],[],b.revision)).nonEmpty,[written.path]);
  }
});


test('workspace startup exposes pending state and clears it on success or failure',async()=>{
  let release:()=>void=()=>{};const gate=new Promise<void>(resolve=>{release=resolve;});
  const session=new Session({currentWorkspace:async()=>{await gate;return null;}} as Bridge);
  const pending=session.resume();await Promise.resolve();assert.equal(session.state.status,'Opening workspace…');
  release();await pending;assert.equal(session.state.status,'Saved locally');session.dispose();
  const broken=new Session({currentWorkspace:async()=>{throw new Error('Folder unavailable');}} as unknown as Bridge);
  await assert.rejects(()=>broken.resume(),/Folder unavailable/);assert.equal(broken.state.status,'Needs attention');broken.dispose();
});


test('preview view settings preserve Markdown and other drafts, participate in undo, and reject stale sources',async t=>{
  const folder=await fs.mkdtemp(join(tmpdir(),'heavens-door-view-settings-')),root=join(folder,'notes');await fs.mkdir(root);
  const w=await Workspace.open(root,join(folder,'cache'));await w.create('','owner',0,0);await w.create('','other',0,0);
  const definition=newViewBlock(),source=writeViewBlock('',definition),body='# Dashboard\n\n<div>Keep raw HTML</div>\n\n```view-block\n'+source+'```\n\nAn untouched paragraph.\n';
  await w.saveCard('owner.md',body,(await w.card('owner.md')).revision);
  const session=new Session({request:async request=>{
    if(request.kind==='card')return w.card(request.path);
    if(request.kind==='saveCard')return w.saveCard(request.path,request.body,request.expected);
    if(request.kind==='write')return w.write(request.changes);
    throw new Error(request.kind);
  }} as Bridge);session.update({snapshot:w.snapshot()});
  t.after(async()=>{session.dispose();w.close();await fs.rm(folder,{recursive:true,force:true});});
  await session.select('other.md');session.edit('# Unrelated typing');
  definition.views[0].name='Renamed';const next=writeViewBlock(source,definition),revision=(await w.card('owner.md')).revision;
  await session.saveViewBlock('owner.md',revision,0,source,next);
  assert.equal((await w.card('owner.md')).body,body.replace(source,next));assert.equal(session.state.draft?.card.path,'other.md');assert.equal((await w.card('other.md')).body,'# Unrelated typing');
  await session.undo();assert.equal((await w.card('owner.md')).body,body);await session.undo(true);assert.equal((await w.card('owner.md')).body,body.replace(source,next));
  await assert.rejects(session.saveViewBlock('owner.md',revision,0,source,next),/External changes/);
  await session.select('owner.md');session.edit(session.state.draft!.body+'\nNew typing');
  definition.views[0].name='Current draft';const updated=writeViewBlock(next,definition);
  await session.saveViewBlock('owner.md',session.state.snapshot!.cards.find(c=>c.path==='owner.md')!.revision,0,next,updated);
  assert.equal((await w.card('owner.md')).body,body.replace(source,updated)+'\nNew typing');assert.equal(session.state.draft?.body,(await w.card('owner.md')).body);
  await session.saveViewBlock('owner.md',(await w.card('owner.md')).revision,0,updated,null);assert.equal(viewBlockRanges((await w.card('owner.md')).body).length,0);await session.undo();assert.equal(viewBlockRanges((await w.card('owner.md')).body)[0].source,updated.trimEnd());
  const fresh=(await w.card('owner.md')).revision;
  await assert.rejects(session.saveViewBlock('owner.md',fresh,0,source,next),/view changed/);
  await session.select('other.md');await fs.writeFile(join(root,'owner.md'),(await w.read('owner.md'))+'\nExternal edit');
  await assert.rejects(session.saveViewBlock('owner.md',fresh,0,updated,source),/External changes/);
  assert.match(await w.read('owner.md'),/External edit/);assert.equal(viewBlockRanges((await w.card('owner.md')).body)[0].source,updated.trimEnd());
});

 test('new card titles name files once, avoid collisions, and manual names remain stable',async t=>{
  const folder=await fs.mkdtemp(join(tmpdir(),'heavens-auto-name-')),root=join(folder,'notes');await fs.mkdir(root);
  const w=await Workspace.open(root,join(folder,'cache'));await w.createFolder('','Ideas');await w.create('Ideas','A title',0,0);
  const bridge={request:async r=>{if(r.kind==='card')return w.card(r.path);if(r.kind==='create')return w.create(r.folder,r.stem,r.x,r.y,r.place);if(r.kind==='saveCard')return w.saveCard(r.path,r.body,r.expected);if(r.kind==='renameCard')return w.renameCard(r.path,r.stem,r.expected);throw new Error('Unexpected '+r.kind);}} as Bridge;
  const session=new Session(bridge);session.update({snapshot:w.snapshot()});t.after(async()=>{session.dispose();w.close();await fs.rm(folder,{recursive:true,force:true});});
  await session.create('Ideas','untitled',0,0);const id=session.state.draft!.card.id;
  session.edit('# A title\n\nBody');await session.run(()=>session.flush());
  assert.equal(session.state.draft!.card.path,'Ideas/A title_1.md');assert.equal(session.state.draft!.card.id,id);assert.match((await w.card('Ideas/A title_1.md')).body,/Body/);
  session.edit('# Changed title');await session.run(()=>session.flush());assert.equal(session.state.draft!.card.path,'Ideas/A title_1.md','auto naming happens once');
  await session.create('Ideas','untitled',0,0);await session.renameCard(session.state.draft!.card.id,'Manual');session.edit('# Another title');await session.run(()=>session.flush());assert.equal(session.state.draft!.card.path,'Ideas/Manual.md');
});

 test('whiteboard deletion confirms, checks folder changes, keeps references, and restores all contents with undo',async t=>{
  const folder=await fs.mkdtemp(join(tmpdir(),'heavens-delete-board-')),root=join(folder,'notes');await fs.mkdir(root);
  const w=await Workspace.open(root,join(folder,'cache'));await w.createFolder('','Ideas');await w.createFolder('Ideas','Nested');await w.create('Ideas/Nested','note',0,0);await w.createFolder('','Outside');await w.create('Outside','reference',0,0);
  const local=w.snapshot().cards.find(c=>c.path==='Ideas/Nested/note.md')!,external=w.snapshot().cards.find(c=>c.path==='Outside/reference.md')!;
  const board=w.snapshot().boards.find(b=>b.folder==='Ideas')!;await w.saveBoard({...board,cards:[...board.cards,{id:'external-placement',cardId:external.id,x:0,y:0,width:200,height:200}]},board.revision);
  await fs.writeFile(join(root,'Ideas/asset.bin'),Buffer.from([0,1,2,3]));
  const bridge={request:async r=>{if(r.kind==='prepareBoardTrash')return w.prepareBoardTrash(r.folder);if(r.kind==='fileOperation')return w.fileOperation(r.operation);if(r.kind==='snapshot')return w.snapshot();throw new Error('Unexpected '+r.kind);}} as Bridge;
  const session=new Session(bridge);session.update({snapshot:w.snapshot()});t.after(async()=>{session.dispose();w.close();await fs.rm(folder,{recursive:true,force:true});});
  assert.equal(await session.deleteBoard('Ideas',()=>false),false);assert.ok(w.snapshot().boards.some(b=>b.folder==='Ideas'));assert.equal(session.undoHistory.past.length,0);
  await assert.rejects(()=>session.deleteBoard('Ideas',async()=>{await fs.writeFile(join(root,'Ideas/asset.bin'),'changed');return true;}),/External/);assert.ok(w.snapshot().boards.some(b=>b.folder==='Ideas'));
  const mother=w.snapshot().boards.find(b=>!b.folder)!,placement=mother.cards.find(p=>p.folder==='Ideas')!;let confirmed=false;
  assert.equal(await session.deleteSelection(mother,[placement.id],[],(names,boards)=>{assert.deepEqual(names,['Ideas']);assert.equal(boards,true);confirmed=true;return true;}),true);assert.equal(confirmed,true);
  assert.ok(!w.snapshot().boards.some(b=>b.folder==='Ideas'));assert.ok(!w.snapshot().cards.some(c=>c.id===local.id));assert.ok(w.snapshot().cards.some(c=>c.id===external.id));assert.ok((await w.trashEntries()).some(e=>e.kind==='folder'&&e.originalPath==='Ideas'));
  await session.undo();assert.equal(w.snapshot().cards.find(c=>c.id===local.id)?.path,local.path);assert.equal(await fs.readFile(join(root,'Ideas/asset.bin'),'utf8'),'changed');assert.ok(w.snapshot().boards.some(b=>b.folder==='Ideas/Nested'));
  await session.undo(true);assert.ok(!w.snapshot().boards.some(b=>b.folder==='Ideas'));await assert.rejects(()=>session.deleteBoard('',()=>true));
});


test('autosave waits to name a new file until title editing ends',async t=>{
  const folder=await fs.mkdtemp(join(tmpdir(),'heavens-title-draft-')),root=join(folder,'notes');await fs.mkdir(root);const w=await Workspace.open(root,join(folder,'cache'));await w.ensureFolder('Slipbox');
  const session=new Session({request:async r=>{if(r.kind==='card')return w.card(r.path);if(r.kind==='create')return w.create(r.folder,r.stem,r.x,r.y,r.place);if(r.kind==='saveCard')return w.saveCard(r.path,r.body,r.expected,r.source);if(r.kind==='renameCard')return w.renameCard(r.path,r.stem,r.expected);throw new Error(r.kind);}} as Bridge);session.update({snapshot:w.snapshot()});
  t.after(async()=>{session.dispose();w.close();await fs.rm(folder,{recursive:true,force:true});});
  await session.create('Slipbox','untitled',0,0,false);session.edit('# Half title');await session.run(()=>session.flush(undefined,false));assert.equal(session.state.draft!.card.path,'Slipbox/untitled.md');
  session.edit('# Finished title');await session.run(()=>session.flush(undefined,false));assert.equal(session.state.draft!.card.path,'Slipbox/untitled.md');await session.run(()=>session.flush());assert.equal(session.state.draft!.card.path,'Slipbox/Finished title.md');
});

test('full-file source edits preserve comments and unknown metadata, validate IDs/YAML and keep bad drafts recoverable',async t=>{
  const folder=await fs.mkdtemp(join(tmpdir(),'heavens-source-')),root=join(folder,'notes');await fs.mkdir(root);const w=await Workspace.open(root,join(folder,'cache'));await fs.writeFile(join(root,'Source.md'),'---\n# User comment\ncard-id: source-card\ncustom: original\n---\n# Source\n\nBody');await w.scan();
  const session=new Session({request:async r=>{if(r.kind==='card')return w.card(r.path);if(r.kind==='saveCard')return w.saveCard(r.path,r.body,r.expected,r.source);throw new Error(r.kind);}} as Bridge);session.update({snapshot:w.snapshot()});await session.select('Source.md');t.after(async()=>{session.dispose();w.close();await fs.rm(folder,{recursive:true,force:true});});
  const raw=await w.read('Source.md'),changed=raw.replace('original','edited').replace('Body','New body');session.editSource(changed);await session.run(()=>session.flush());assert.equal(await w.read('Source.md'),changed);assert.match(session.state.draft!.card.header!,/# User comment/);assert.equal(session.state.draft!.body,'# Source\n\nNew body');
  session.editSource(changed.replace('custom: edited','custom: [broken'));await assert.rejects(()=>session.run(()=>session.flush()),/Invalid frontmatter/);assert.equal(await w.read('Source.md'),changed);assert.ok(session.state.draft!.dirty);assert.match(session.state.draft!.source!,/broken/);
  session.editSource(changed.replace('source-card','another-id'));await assert.rejects(()=>session.run(()=>session.flush()),/Keep card-id unchanged/);assert.equal(await w.read('Source.md'),changed);
  session.editSource(changed);await session.run(()=>session.flush());assert.equal(session.state.draft!.dirty,false);session.edit('# Source\n\nRich edit');await session.run(()=>session.flush());assert.equal(await w.read('Source.md'),changed.replace('New body','Rich edit'));
});


test('source typing during a color save preserves the body and never overwrites concurrent header changes',async t=>{
  const folder=await fs.mkdtemp(join(tmpdir(),'heavens-source-color-')),root=join(folder,'notes');await fs.mkdir(root);const w=await Workspace.open(root,join(folder,'cache'));await w.create('','Source',0,0);
  let release:()=>void=()=>undefined,started:()=>void=()=>undefined;
  let gate=Promise.resolve(),saving=Promise.resolve();
  const block=()=>{gate=new Promise<void>(resolve=>{release=resolve;});saving=new Promise<void>(resolve=>{started=resolve;});};
  const session=new Session({request:async r=>{
    if(r.kind==='card')return w.card(r.path);
    if(r.kind==='saveCard')return w.saveCard(r.path,r.body,r.expected,r.source);
    if(r.kind==='setFill'){started();await gate;return w.setFill(r.cards,r.color,r.board);}
    throw new Error(r.kind);
  }} as Bridge);session.update({snapshot:w.snapshot()});await session.select('Source.md');t.after(async()=>{session.dispose();w.close();await fs.rm(folder,{recursive:true,force:true});});
  block();let raw=await w.read('Source.md');const color=session.fillCards([session.state.draft!.card.id],'#ccaa88');await saving;session.editSource(raw+'\nBody typed during color save');release();await color;await session.run(()=>session.flush());
  assert.equal((await w.card('Source.md')).fillColor,'#ccaa88');assert.match(await w.read('Source.md'),/Body typed during color save/);
  block();raw=await w.read('Source.md');const next=session.fillCards([session.state.draft!.card.id],'#aabbcc');await saving;session.editSource(raw.replace('#ccaa88','#112233'));release();await next;
  await assert.rejects(()=>session.run(()=>session.flush()),/changes|conflict/i);assert.equal((await w.card('Source.md')).fillColor,'#aabbcc');assert.match(session.state.draft!.source!,/#112233/);assert.equal(session.state.draft!.dirty,true);
});

test('PDF relinking saves pending comments, cancellation keeps the source, and success refreshes the active draft',async t=>{
 const folder=await fs.mkdtemp(join(tmpdir(),'heavens-pdf-session-')),root=join(folder,'notes');await fs.mkdir(root);const w=await Workspace.open(root,join(folder,'cache'));const data=new Uint8Array(Buffer.from('%PDF-1.4\nOriginal\n%%EOF')),imported=await w.importReading({name:'Paper',type:'pdf',data});let cancel=true,chosenRevision='';
 const bridge={relinkPdfSource:async(path:string,expected:string)=>{chosenRevision=expected;return cancel?null:w.relinkPdfSource(path,expected,{name:'Located.pdf',data});},request:async request=>{if(request.kind==='card')return w.card(request.path);if(request.kind==='saveCard')return w.saveCard(request.path,request.body,request.expected);if(request.kind==='snapshot')return w.snapshot();throw new Error('Unexpected request');}} as Bridge;
 const session=new Session(bridge);session.update({snapshot:w.snapshot()});t.after(async()=>{session.dispose();w.close();await fs.rm(folder,{recursive:true,force:true});});await session.select(imported.path);const original=session.state.draft!.card.source!.file;session.edit('# Paper\n\nA pending comment');await session.relinkPdfSource(imported.path);assert.equal(chosenRevision,(await w.card(imported.path)).revision);assert.equal(session.state.draft!.dirty,false);assert.equal(session.state.draft!.card.source!.file,original);assert.match((await w.card(imported.path)).body,/pending comment/);const actions=session.undoHistory.past.length;
 cancel=false;await session.relinkPdfSource(imported.path);assert.notEqual(session.state.draft!.card.source!.file,original);assert.equal(session.state.draft!.body,'# Paper\n\nA pending comment');assert.equal(session.undoHistory.past.length,actions+1);
});
