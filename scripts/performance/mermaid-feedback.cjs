/* eslint-disable @typescript-eslint/no-require-imports -- Native renderer regression. */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
module.exports=async({win,js,wait:poll,pause,folder})=>{
 const run=(fn,...args)=>js('('+fn.toString()+')('+args.map(v=>JSON.stringify(v)).join(',')+')');
 const wait=async(code,label)=>{try{return await Promise.race([poll(code,label),pause(10000).then(()=>{throw Error('Timed out: '+label);})]);}catch(error){fs.writeFileSync(path.join(folder,'diagram-diagnostic.json'),JSON.stringify({label,state:await run(()=>({active:document.activeElement?.outerHTML.slice(0,500),input:document.querySelector('.math-popover textarea')?.value,code:document.querySelector('.tiptap')?.editor?.getMarkdown(),draft:window.__readerTestSession.state.draft?.body,camera:window.__readerTestNavigation.current,surface:window.__diagramSurface?.stats(),snapshots:window.__diagramSnapshots}))},null,2));throw error;}};
 await wait('window.__readerTestSession?.state.snapshot?.cards.some(c=>c.path==="Review/Editor.md")','diagram workspace');
 const result={},flow='flowchart LR\nA[Start] --> B[Review]\nB --> C[Done]',mind='mindmap\n  root((Ideas))\n    First\n    Second',sequence='sequenceDiagram\n  Alice->>Bob: Hello\n  Bob-->>Alice: Hi';
 const body='# Diagrams\n\nEditing anchor.\n\n```mermaid\n'+flow+'\n```\n\n```mermaid\n'+mind+'\n```\n\nInline $x^2$.\n\n$$\ny^2\n$$';
 const replace=async value=>{await run(async value=>{const s=window.__readerTestSession;await s.select('Review/Editor.md');s.edit(value);await s.select(null);},value);};
 const select=async()=>{await run(()=>window.__readerTestSession.select('Review/Editor.md'));await wait('!!document.querySelector("[data-placement=editor] .tiptap")','active card');};
 const press=(key,modifiers=[])=>{win.webContents.sendInputEvent({type:'keyDown',keyCode:key,modifiers});if(key==='Return'&&modifiers.includes('shift'))win.webContents.sendInputEvent({type:'char',keyCode:'\r',modifiers});win.webContents.sendInputEvent({type:'keyUp',keyCode:key,modifiers});};
 const input=async value=>{await run(()=>{const t=document.querySelector('.math-popover textarea');t.focus();t.select();});await win.webContents.insertText(value);await wait('document.querySelector(".math-popover textarea")?.value==='+JSON.stringify(value),'source input');};
 const open=async selector=>{win.focus();win.webContents.focus();await pause(120);await run(selector=>document.querySelector(selector).click(),selector);await wait('!!document.querySelector(".math-popover textarea")','source popover');};
 const persisted=()=>run(()=>window.__readerTestSession.bridge.request({kind:'card',path:'Review/Editor.md'}));
 const preview=()=>wait('document.querySelector("[data-placement=editor] .card-preview")?.dataset.ready==="true"','saved diagram preview');
 const geometry=()=>run(()=>[...document.querySelectorAll('[data-placement=editor] .mermaid-diagram>img')].map(img=>{const r=img.getBoundingClientRect();return {width:r.width,height:r.height,source:img.src};}));
 await replace(body);
 await run(async()=>{const s=window.__readerTestSession,b=s.state.snapshot.boards.find(b=>b.folder==='Review');await s.board({...b,cards:b.cards.map(p=>p.id==='editor'?{...p,width:620,autoHeight:true}:p)},'Diagram geometry');const p=b.cards.find(p=>p.id==='editor');window.__readerTestNavigation.set({x:30-p.x*.8,y:30-p.y*.8,zoom:.8});window.__readerTestNavigation.flush();});
 await wait('document.querySelectorAll("[data-placement=editor] .mermaid-diagram>img").length===2','flowchart and mindmap');await pause(100);
 const initial=await geometry();result.preview=initial.map(({width,height})=>({width,height}));assert.ok(result.preview.every(r=>r.width>20&&r.height>20));
 const count=await run(()=>window.__diagramRenders);await select();await wait('document.querySelectorAll(".editor-mermaid").length===2','active diagram blocks');await pause(200);assert.deepEqual(await geometry(),initial,'focus changes SVG geometry or source');assert.equal(await run(()=>window.__diagramRenders),count,'focus rerenders diagrams');result.focusStable=true;
 await open('.editor-mermaid .math-render');
 result.popover=await run(()=>{const p=document.querySelector('.diagram-popover').getBoundingClientRect();return {left:p.left,right:p.right,width:p.width,viewport:innerWidth};});assert.ok(result.popover.left>=8&&result.popover.right<=result.popover.viewport-8&&result.popover.width>400);
 const changed=flow.replace('Review','Changed');await input(changed);
 await wait('window.__readerTestSession.state.draft.body.includes("Changed")','Mermaid autosave before Done');
 // A real outside press both dismisses the popover and deactivates the card.
 const canvas=await run(()=>{const r=document.querySelector('.canvas').getBoundingClientRect();return {x:Math.round(r.right-25),y:Math.round(r.bottom-25)};});
 win.webContents.sendInputEvent({type:'mouseDown',button:'left',clickCount:1,...canvas});win.webContents.sendInputEvent({type:'mouseUp',button:'left',clickCount:1,...canvas});
 await wait('!document.querySelector(".math-popover")','outside source dismissal');await run(()=>window.__readerTestSession.select(null));await preview();assert.ok((await persisted()).body.includes('Changed'));result.outsideSaved=true;
 await select();await open('.editor-mermaid .math-render');await input('flowchart LR\nA --> [');
 await wait('!!document.querySelector(".editor-mermaid .diagram-error")&&!document.querySelector(".editor-mermaid").querySelector(".mermaid-diagram>img")','invalid source replaces the diagram');press('Escape');await wait('!document.querySelector(".math-popover")','Escape closes source');await run(()=>window.__readerTestSession.select(null));assert.ok((await persisted()).body.includes('A --> ['));result.invalidSaved=true;
 fs.writeFileSync(path.join(folder,'mermaid-error.png'),(await win.capturePage()).toPNG());
 await select();await open('.editor-mermaid .math-render');await input(changed);press('Return',['shift']);await pause(60);await win.webContents.insertText('C --> D[Next]');
 await wait('document.querySelector(".math-popover textarea")?.value.includes('+JSON.stringify('\nC --> D')+')','Shift+Enter inserts a source line');press('Return');await wait('!document.querySelector(".math-popover")','Enter closes source');await wait('!!document.querySelector(".editor-mermaid").querySelector(".mermaid-diagram>img")','corrected diagram');result.shortcuts=true;
 await open('.editor-math.is-block .math-render');await input('z^3');press('Escape');await wait('!document.querySelector(".math-popover")','math Escape');assert.ok(await run(()=>window.__readerTestSession.state.draft.body.includes('z^3')));result.blockMathSaved=true;
 await open('.editor-math.is-inline .math-render');await input('a+b');
 // Leaving the document without Enter must still flush the source.
 await run(()=>window.__readerTestSession.select(null));assert.ok((await persisted()).body.includes('$a+b$'));result.inlineMathSaved=true;
 for(const theme of ['light','dark']){
  await run(async theme=>{const s=window.__readerTestSession;await s.run(async()=>{await s.flushPreferences();s.update({snapshot:await s.bridge.request({kind:'preferences',patch:{theme}})});});},theme);
  await wait('document.documentElement.dataset.theme==='+JSON.stringify(theme),'diagram theme');await preview();await wait('document.querySelectorAll("[data-placement=editor] .mermaid-diagram>img").length===2','themed diagrams');await pause(250);
  fs.writeFileSync(path.join(folder,'mermaid-'+theme+'.png'),(await win.capturePage()).toPNG());
 }
 const beforeZoom=await run(()=>window.__diagramRenders),camera=await run(()=>window.__readerTestNavigation.current);
 result.navigation=await run(async()=>{const n=window.__readerTestNavigation,original={...n.current},frames=[];let last=performance.now();for(let i=0;i<40;i++){await new Promise(requestAnimationFrame);const t=performance.now();frames.push(t-last);last=t;n.set({...original,x:original.x+(i<20?i:40-i),zoom:original.zoom*(1+(i<20?i:40-i)/80)});n.flush();}n.set(original);n.flush();frames.sort((a,b)=>a-b);return {p95:frames[Math.floor(frames.length*.95)],max:frames.at(-1)};});
 await pause(200);assert.equal(await run(()=>window.__diagramRenders),beforeZoom,'pan/zoom invoked diagram rendering');assert.deepEqual(await run(()=>window.__readerTestNavigation.current),camera);result.noZoomRenders=true;
 // New fences open the same source popover immediately.
 await replace('# New diagram\n\n');await select();await run(()=>{const e=document.querySelector('[data-placement=editor] .tiptap').editor;e.commands.focus('end',{scrollIntoView:false});});win.focus();win.webContents.focus();await pause(120);
 for(const key of '```mermaid '){win.webContents.sendInputEvent({type:'char',keyCode:key});await pause(15);}
 await wait('!!document.querySelector(".diagram-popover textarea")','new Mermaid fence opens editing');await input(sequence);press('Return');await wait('!!document.querySelector(".editor-mermaid").querySelector(".mermaid-diagram>img")','sequence diagram');result.creation=true;
 // The code language menu must expose the special block too.
 await replace('# Language picker\n\n```text\n'+flow+'\n```');await select();await run(()=>document.querySelector('.code-language-trigger').click());await wait('!!document.querySelector(".code-language-picker [role=option]")','code languages');await run(()=>[...document.querySelectorAll('.code-language-picker [role=option]')].find(b=>b.textContent==='Mermaid').click());await wait('!!document.querySelector(".editor-mermaid").querySelector(".mermaid-diagram>img")','code converted to diagram');result.languagePicker=true;
 await run(()=>window.__readerTestSession.select(null));assert.ok((await persisted()).body.includes('```mermaid'));
 if(await run(()=>!!document.querySelector('.retained-board-surface'))){
  await run(()=>{const s=window.__readerTestSession,p=s.state.snapshot.boards.find(b=>b.folder==='Review').cards.find(p=>p.id==='editor');window.__readerTestNavigation.set({x:30-p.x*.2,y:30-p.y*.2,zoom:.2});window.__readerTestNavigation.flush();});
  await wait('window.__diagramSnapshots?.some(s=>s.diagrams>0&&s.images>0)&&window.__diagramSurface.hasThumbnail(window.__diagramSurface.entries.find(e=>e.id==="editor"))&&!document.querySelector("[data-retained-preparing]")&&document.querySelector(".retained-board-surface").dataset.retainedReady==="true"','cached diagram snapshot');
  result.snapshotStats=await run(()=>{const s=window.__diagramSurface,e=s.entries.find(e=>e.id==='editor');return {thumbnail:s.hasThumbnail(e),failed:s.failed.has('editor')};});assert.equal(result.snapshotStats.thumbnail,true,'diagram SVG was not cached');assert.equal(result.snapshotStats.failed,false,'diagram fell back after a snapshot failure');result.snapshots=await run(()=>window.__diagramSnapshots.filter(s=>s.diagrams));assert.ok(result.snapshots.every(s=>!s.pending&&s.images===s.diagrams),'cached a loading diagram');
 }
 return result;
};
