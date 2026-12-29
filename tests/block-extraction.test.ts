import {test} from 'node:test';
import assert from 'node:assert/strict';
import {promises as fs} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {insertTransferredBlocks} from '../src/block-insertion';
import {withAnnotations} from '../src/reading';
import {Workspace} from '../src/core/workspace';
import {Session} from '../src/renderer/session';
import {boardDropPosition} from '../src/board-drop';
import type {Bridge,ExtractedBlocks} from '../src/shared';
async function setup(t:{after:(fn:()=>Promise<void>)=>void}){
 const dir=await fs.mkdtemp(join(tmpdir(),'heavens-blocks-')),root=join(dir,'notes');await fs.mkdir(root);const workspace=await Workspace.open(root,join(dir,'cache'));t.after(async()=>{workspace.close();await fs.rm(dir,{recursive:true,force:true});});for(const name of ['From','To'])await workspace.createFolder('',name);await workspace.create('From','Original',0,0);const card=await workspace.card('From/Original.md');await workspace.saveCard(card.path,'# Original\n\nBefore\n\n## Selected\n\n![Figure](image.png)\n\nAfter\n',card.revision);return workspace;
}
test('moving blocks creates one linked card, rebases assets and undoes or redoes all three files together',async t=>{
 const w=await setup(t),source=await w.card('From/Original.md'),before=structuredClone(w.snapshot()),value:ExtractedBlocks={id:'created-blocks',title:'Selected',before:source.body,content:'## Selected\n\n![Figure](image.png)',body:'# Original\n\nBefore\n\n[Selected](card:created-blocks)\n\nAfter\n'};
 const session=new Session({request:async request=>{switch(request.kind){case 'card':return w.card(request.path);case 'extractCardBlocks':return w.extractCardBlocks(request.path,request.expected,request.value,request.folder,request.boardExpected,request.x,request.y);case 'write':return w.write(request.changes);default:throw Error(request.kind);}}} as Bridge);t.after(async()=>session.dispose());session.update({snapshot:before,draft:{card:source,body:source.body,dirty:false}});
 await session.extractCardBlocks(source.path,value,'To',900,400);const created=await w.card('To/Selected.md'),updated=await w.card(source.path);
 assert.equal(created.id,value.id);assert.equal(created.title,'Selected');assert.match(created.body,/^# Selected\n/);assert.match(created.body,/!\[Figure\]\(\.\.\/From\/image.png\)/);assert.match(updated.body,/\[Selected\]\(\.\.\/To\/Selected.md\)/);assert.match(updated.body,/Before[\s\S]*After/);assert.equal((updated.body.match(/Selected/g)??[]).length,2);assert.doesNotMatch(updated.body,/!\[Figure\]/);assert.equal(session.state.draft!.body,updated.body);
 const placement=w.snapshot().boards.find(b=>b.folder==='To')!.cards.find(p=>p.cardId===created.id)!;assert.deepEqual([placement.x,placement.y],[900,400]);assert.equal(session.undoHistory.past.length,1);
 await session.undo();assert.equal((await w.card(source.path)).body,source.body);assert.equal(w.snapshot().cards.some(c=>c.id===created.id),false);assert.deepEqual(w.snapshot().boards.find(b=>b.folder==='To')!.cards,before.boards.find(b=>b.folder==='To')!.cards);
 await session.undo(true);assert.equal((await w.card('To/Selected.md')).id,created.id);assert.equal((await w.card(source.path)).body,updated.body);
});
test('invalid or stale block extraction leaves the source and destination untouched',async t=>{
 const w=await setup(t),source=await w.card('From/Original.md'),board=w.snapshot().boards.find(b=>b.folder==='To')!,value={id:'created-blocks',title:'Selected',before:source.body,content:'Chosen',body:'[Selected](card:created-blocks)'};
 for(const bad of [{...value,before:'stale'},{...value,body:'No reference'},{...value,content:''},{...value,id:source.id}])await assert.rejects(()=>w.extractCardBlocks(source.path,source.revision,bad,'To',board.revision,0,0));
 await assert.rejects(()=>w.extractCardBlocks(source.path,'stale',value,'To',board.revision,0,0));await assert.rejects(()=>w.extractCardBlocks(source.path,source.revision,value,'To','stale',0,0));assert.equal((await w.card(source.path)).body,source.body);assert.equal(w.snapshot().boards.find(b=>b.folder==='To')!.cards.length,0);
});
test('unpositioned board moves use a free column beside expanded PDFs and survive reopening and undo',async t=>{
 const w=await setup(t),pdf=await w.importReading({name:'Large PDF',type:'pdf',data:new Uint8Array(Buffer.from('%PDF-1.4\nfixture')),folder:'To'}),snapshot=w.snapshot(),board=structuredClone(snapshot.boards.find(b=>b.folder==='To')!),paper=board.cards.find(p=>p.cardId===snapshot.cards.find(c=>c.path===pdf.path)!.id)!;
 paper.id=snapshot.boards.find(b=>!b.folder)!.cards.find(p=>p.folder==='From')!.id;paper.collapsed=false;paper.x=100;paper.y=0;paper.width=440;paper.height=280;paper.pdf={expanded:true};await w.saveBoard(board,board.revision);
 const move=await w.fileOperation({action:'move',path:'From',destination:'To/From'}),after=w.snapshot().boards.find(b=>b.folder==='To')!,tile=after.cards.find(p=>p.folder==='To/From')!;
 assert.ok(tile);assert.notEqual(tile.id,paper.id);assert.ok(tile.x>=paper.x+paper.width+480);assert.deepEqual(boardDropPosition(board,snapshot.cards),{x:tile.x,y:tile.y});assert.ok(w.snapshot().boards.some(b=>b.folder==='To/From'));await w.scan();assert.deepEqual(w.snapshot().boards.find(b=>b.folder==='To')!.cards.find(p=>p.folder==='To/From'),tile);
 await w.fileOperation(move.inverse);assert.ok(w.snapshot().boards.find(b=>!b.folder)!.cards.some(p=>p.folder==='From'));assert.equal(w.snapshot().boards.find(b=>b.folder==='To')!.cards.some(p=>p.folder==='To/From'),false);
});

test('typing while extraction is pending stays recoverable instead of being overwritten or saved over the new link',async t=>{
 const w=await setup(t),source=await w.card('From/Original.md'),value={id:'pending-blocks',title:'Selected',before:source.body,content:'Selected text',body:'# Original\n\n[Selected](card:pending-blocks)'};
 let release!:()=>void,started!:()=>void;const gate=new Promise<void>(resolve=>release=resolve),ready=new Promise<void>(resolve=>started=resolve);
 const session=new Session({request:async request=>{switch(request.kind){case 'extractCardBlocks':started();await gate;return w.extractCardBlocks(request.path,request.expected,request.value,request.folder,request.boardExpected,request.x,request.y);case 'card':return w.card(request.path);case 'saveCard':return w.saveCard(request.path,request.body,request.expected);default:throw Error(request.kind);}}} as Bridge);t.after(async()=>session.dispose());session.update({snapshot:w.snapshot(),draft:{card:source,body:source.body,dirty:false}});
 const pending=session.extractCardBlocks(source.path,value,'To',10,20);await ready;session.edit(source.body+'\nTyped during the drop.');release();await assert.rejects(pending,/conflict|chang|another/i);
 assert.match(session.state.draft!.body,/Typed during the drop/);assert.equal(session.state.draft!.dirty,true);assert.equal(session.state.draft!.card.revision,source.revision);assert.match((await w.card(source.path)).body,/\[Selected\]\(\.\.\/To\/Selected.md\)/);assert.ok(w.snapshot().cards.some(c=>c.id==='pending-blocks'));
 await assert.rejects(()=>session.flush(),/conflict|chang|another/i);assert.match(session.state.draft!.body,/Typed during the drop/);
});


test('extracted cards promote text and headings, and title structured blocks without losing their content',async()=>{
 const {withExtractedTitle,leadingTitle}=await import('../src/card-title');
 const cases=[
  ['First line\nSecond line','First line','# First line\n\nSecond line'],
  ['\n\n**First line**\nSecond line','First line','# **First line**\n\nSecond line'],
  ['## Existing heading\n\nBody','Existing heading','# Existing heading\n\nBody'],
  ['Existing heading\n---\n\nBody','Existing heading','# Existing heading\n\nBody'],
  ['- First item\n- Second item','First item','# First item\n\n- First item\n- Second item'],
  ['```cpp\nint value = 1;\n```','int value = 1;','# int value = 1;\n\n```cpp\nint value = 1;\n```'],
  ['![Figure](figure.png)','Figure [1]','# Figure \\[1\\]\n\n![Figure](figure.png)']
 ];
 for(const [body,title,expected] of cases){const result=withExtractedTitle(body,title);assert.equal(result,expected);assert.ok(leadingTitle(result));}
});

test('blocks and standalone images transfer without duplicating files, even across folders',async t=>{
 const w=await setup(t);await w.create('To','Destination',0,0);
 const src=await w.card('From/Original.md'),dst=await w.card('To/Destination.md');
 const fragment={before:src.body,body:'# Original\n\nAfter',content:'## Selected\n\n![Figure](image.png)'};
 const transfer={from:src.path,to:dst.path,fragment,copy:false};
 await assert.rejects(w.transferBlocks(transfer,src.revision,'stale'));
 assert.equal((await w.card(src.path)).body,src.body);
 const result=await w.transferBlocks(transfer,src.revision,dst.revision);
 assert.equal(result.edits.length,2);assert.match((await w.card(dst.path)).body,/## Selected\n\n!\[Figure\]\(\.\.\/From\/image.png\)/);
 const updated=await w.card(src.path),board=w.snapshot().boards.find(b=>b.folder==='To')!;
 assert.equal(updated.body,fragment.body);
 const image={before:updated.body,body:'# Original',content:'<div data-better-edit-image="filled" style="width: 340px;"><img src="image.png" /></div>',imageWidth:340};
 await w.transferBlocks({from:src.path,to:board.path,fragment:image,copy:true,x:70,y:80},updated.revision,board.revision);
 assert.equal((await w.card(src.path)).body,updated.body);
 const next=w.snapshot().boards.find(b=>b.folder==='To')!,placement=next.cards.at(-1)!;
 assert.equal(placement.object?.type,'image');
 await w.transferBlocks({from:next.path,to:src.path,placement:placement.id,copy:false},next.revision,updated.revision);
 assert.ok((await w.card(src.path)).body.includes(image.content));
 assert.ok(!w.snapshot().boards.find(b=>b.folder==='To')!.cards.some(p=>p.id===placement.id));
});

test('cross-card drops preserve the target hierarchy and annotations, and reject stale positions before removing anything',async t=>{
 const w=await setup(t);await w.create('To','Destination',0,0);
 const src=await w.card('From/Original.md'),dst=await w.card('To/Destination.md');
 const content='- [ ] Figure ![Figure](image.png)\n  - Caption';
 await w.saveCard(src.path,'# Original\n\n'+content+'\n\nRetained',src.revision);
 const body=withAnnotations('# Destination\n\nIntro\n\n- Parent\n  - Child\n- Sibling\n\nEnd',[{id:'one',kind:'note',text:'Keep this'}]);
 await w.saveCard(dst.path,body,dst.revision);
 const from=await w.card(src.path),to=await w.card(dst.path);
 const insertion={index:2,count:5,depth:1,edge:'after' as const,nest:true,revision:to.revision};
 const transfer={from:from.path,to:to.path,fragment:{before:from.body,content,body:'# Original\n\nRetained'},copy:false,insertion};
 for(const bad of [{revision:'stale'},{depth:2},{count:6},{index:5},{edge:'before' as const}]){
   await assert.rejects(w.transferBlocks({...transfer,insertion:{...insertion,...bad}},from.revision,to.revision));
   assert.equal((await w.card(src.path)).body,from.body);assert.equal((await w.card(dst.path)).body,body);
 }
 const result=await w.transferBlocks(transfer,from.revision,to.revision);
 assert.equal(result.edits.length,2);
 assert.equal((await w.card(src.path)).body,transfer.fragment.body);
 assert.equal((await w.card(dst.path)).body,body.replace('  - Child','  - Child\n    - [ ] Figure ![Figure](../From/image.png)\n      - Caption'));
});

test('card insertion respects blank lines, CRLF, math, ordered lists and empty cards',()=>{
 const point={index:0,count:1,depth:0,edge:'after' as const,nest:false,revision:'r'};
 const put=(text:string,changes:Partial<import('../src/shared').BlockInsertion>={})=>insertTransferredBlocks(text,'New',{...point,...changes},'Target.md');
 assert.equal(put(''),'New');
 assert.equal(put('# T\n\nIntro\n\n',{count:2,index:1,edge:'before'}),'# T\n\nIntro\n\nNew\n\n');
 const blank='# T\n\nIntro\n\n\n\nEnd';
 assert.equal(put(blank,{count:3,index:1}),'# T\n\nIntro\n\n\n\nNew\n\nEnd');
 assert.equal(put(blank,{count:3,index:1,edge:'before'}),'# T\n\nIntro\n\nNew\n\n\n\nEnd');
 assert.equal(put('# T\r\n\r\n$$\r\nx\r\n$$\r\n\r\nEnd',{count:2}),'# T\r\n\r\n$$\r\nx\r\n$$\r\n\r\nNew\r\n\r\nEnd');
 assert.equal(put('10. Parent\n11. Sibling',{count:2,nest:true}),'10. Parent\n\n    New\n\n11. Sibling');
});
