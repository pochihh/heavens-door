import test,{type TestContext} from 'node:test';
import assert from 'node:assert/strict';
import {promises as fs} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {Workspace} from '../src/core/workspace';
import {parseViewBlock,writeViewBlock} from '../src/view-block';
import {documentIndex} from '../src/renderer/documents';

async function fixture(t:TestContext){
  const dir=await fs.mkdtemp(join(tmpdir(),'door-shelf-')),root=join(dir,'Home'),cache=join(dir,'cache');
  await fs.mkdir(root);let workspace=await Workspace.open(root,cache);
  t.after(async()=>{workspace.close();await fs.rm(dir,{recursive:true,force:true});});
  const board=(folder:string)=>workspace.snapshot().boards.find(b=>b.folder===folder)!;
  const rows=(folder:string,search?:string)=>{
    const b=board(folder).bookshelf!;
    return workspace.viewCards(b.source,parseViewBlock(b.source).views[0].id,0,b.path,search).rows.map(r=>r.card.path);
  };
  return {w:workspace,root,board,rows,reopen:async()=>{workspace.close();workspace=await Workspace.open(root,cache);return workspace;}};
}

test('opening another layout preserves the canvas, edges and a single folder identity',async t=>{
  const {w,root,board,rows,reopen}=await fixture(t);
  await w.createFolder('','Lab');
  assert.deepEqual(await fs.readdir(join(root,'Lab')),['Lab.whiteboard']);
  await w.create('Lab','Alpha',40,10);await w.create('Lab','Beta',400,80);
  const b=board('Lab');b.edges.push({id:'link',from:b.cards[0].id,to:b.cards[1].id,label:'kept'});
  await w.saveBoard(b,b.revision);const before=await w.read(b.path);
  await w.openLayout('Lab','bookshelf');
  assert.equal(board('Lab').layout,'bookshelf');
  assert.deepEqual(rows('Lab'),['Lab/Alpha.md','Lab/Beta.md']);
  assert.equal(w.snapshot().boards.filter(x=>x.folder==='Lab').length,1);
  assert.equal(documentIndex(w.snapshot()).paths.get('Lab/Lab.bookshelf'),'board:Lab');
  assert.equal((await w.openLayout('Lab','bookshelf')).edits.length,0);
  const next=await reopen();assert.equal(board('Lab').layout,'bookshelf');
  await next.openLayout('Lab','whiteboard');assert.equal(await next.read(b.path),before);
  assert.equal(board('Lab').edges[0].label,'kept');
  await next.renameBoard('Lab','New Lab',board('Lab').revision);
  assert.equal(board('New Lab').bookshelf?.path,'New Lab/New Lab.bookshelf');
  assert.equal(board('New Lab').edges[0].label,'kept');
  assert.deepEqual(rows('New Lab'),['New Lab/Alpha.md','New Lab/Beta.md']);
});

test('Bookshelf scopes results and creation, including after moves and when nesting both layouts',async t=>{
  const {w,root,board,rows}=await fixture(t);
  await w.setPreferences({folderLayout:'bookshelf',bookshelfView:'gallery'});
  await w.createFolder('','Lab');
  assert.deepEqual(await fs.readdir(join(root,'Lab')),['Lab.bookshelf']);
  const shelf=board('Lab').bookshelf!;
  assert.equal(parseViewBlock(shelf.source).views[0].type,'gallery');
  await w.createFolder('Lab','Child',undefined,'whiteboard');
  await w.createFolder('Lab/Child','Shelf');
  assert.equal(board('Lab').cards[0].folder,'Lab/Child');
  assert.equal(board('Lab/Child').cards[0].folder,'Lab/Child/Shelf');
  await w.create('Lab/Child','Details',0,0);await w.create('Lab2','Outside',0,0,false);
  await w.createViewCard({...shelf,expected:shelf.revision,block:0},'gallery',0);
  assert.equal(rows('Lab').length,1);assert.match(rows('Lab')[0],/^Lab\/[^/]+\.md$/);
  assert.equal(board('Lab').revision,'');
  const source=writeViewBlock(shelf.source,{...parseViewBlock(shelf.source),includeSubfolders:true});
  await w.write([{path:shelf.path,expected:shelf.revision,content:source}]);
  assert.equal(rows('Lab').length,2);assert.deepEqual(rows('Lab','detail'),['Lab/Child/Details.md']);
  await w.renameBoard('Lab','Project',board('Lab').bookshelf!.revision);
  assert.equal(rows('Project').length,2);
  await w.openLayout('Project','whiteboard');
  assert.equal(board('Project').cards.length,2);
  await w.openLayout('Project','bookshelf');
  assert.equal(board('Project').bookshelf?.source,source);
  assert.equal(rows('Project').length,2);
});

test('a bookshelf-only Home survives rescans, layout removal uses Trash and can be undone',async t=>{
  const {w,board,rows,reopen}=await fixture(t);await w.openLayout('','bookshelf');
  const path=board('').path,raw=await w.read(path);
  const removal=await w.fileOperation({action:'trash',path});
  if(w.history.available)assert.ok((await w.history.list()).some(c=>c.label==='Remove Whiteboard layout'));
  assert.equal(board('').revision,'');
  const next=await reopen();assert.equal(board('').revision,'');
  const shelf=board('').bookshelf!;
  await assert.rejects(next.fileOperation({action:'trash',path:shelf.path}));
  await next.createViewCard({...shelf,expected:shelf.revision,block:0},'table',0);
  assert.equal(rows('').length,1);assert.ok(!rows('')[0].includes('/'));
  await next.fileOperation(removal.inverse);
  assert.equal(board('').cards.length,1);
  assert.ok(raw&&board('').bookshelf);
});

test('malformed layout is surfaced and never replaced with defaults',async t=>{
  const {w,root,board}=await fixture(t);await w.createFolder('','Lab');
  const path='Lab/Lab.bookshelf';await fs.writeFile(join(root,path),'broken: true');await w.scan();
  assert.ok(w.snapshot().fileErrors?.[path]);await w.openLayout('Lab','bookshelf');
  assert.equal(await w.read(path),'broken: true');
  await assert.rejects(w.fileOperation({action:'trash',path:board('Lab').path}));
});

test('manual ordering and folder references stay local to the Bookshelf',async t=>{
  const {w,board,rows}=await fixture(t);
  await w.createFolder('','Shelf',undefined,'bookshelf');
  for(const name of ['First','Second'])await w.create('Shelf',name,0,0);
  await w.create('','Outside',0,0);
  const [first,second]=rows('Shelf').map(path=>w.snapshot().cards.find(c=>c.path===path)!);
  const shelf=board('Shelf').bookshelf!;
  assert.equal(w.queryReferences('Shelf').find(b=>b.kind==='board')?.path,shelf.path);
  const move={owner:{...shelf,block:0,expected:shelf.revision},view:'table',from:'rows',to:'rows',before:first.id};
  const outside=w.snapshot().cards.find(c=>c.path==='Outside.md')!;
  await assert.rejects(w.moveViewCard({...move,card:{path:outside.path,expected:outside.revision}}));
  await w.moveViewCard({...move,card:{path:second.path,expected:second.revision}});
  assert.deepEqual(rows('Shelf'),[second.path,first.path]);
  await assert.rejects(w.createViewCard(move.owner,'table',0));
  await w.fileOperation({action:'copy',path:'Shelf',destination:'Another'});
  assert.equal(board('Another').bookshelf?.path,'Another/Another.bookshelf');
  assert.deepEqual(rows('Another').sort(),['Another/First.md','Another/Second.md']);
});
