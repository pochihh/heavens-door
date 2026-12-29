/* eslint-disable @typescript-eslint/no-require-imports -- Electron renderer regression. */
const assert=require('node:assert/strict');
module.exports=async({win,js,pause,folder})=>{
 const capture=async name=>require('node:fs').writeFileSync(require('node:path').join(folder,name+'.png'),(await win.capturePage()).toPNG());
 const run=(fn,...args)=>js('('+fn.toString()+')('+args.map(v=>JSON.stringify(v)).join(',')+')');
 const wait=async(code,label)=>{for(let i=0;i<100;i++){if(await js(code))return;await pause(75);}throw Error('Timed out: '+label+' '+await run(()=>JSON.stringify({error:window.__readerTestSession?.state.error,body:window.__readerTestSession?.state.draft?.body,notice:document.querySelector('.context-banner')?.textContent,menu:document.querySelector('.editor-command-menu')?.textContent,focused:document.querySelector('.tiptap')?.editor.isFocused,node:document.querySelector('.tiptap')?.editor.state.selection.$from.parent.toJSON(),active:document.activeElement?.className})));};
 const center=selector=>run(selector=>{const r=document.querySelector(selector).getBoundingClientRect();return {x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)};},selector);
 async function drag(from,to,copy=false,expectedTarget=false){
  win.focus();win.webContents.focus();await pause(130);
  const send=(type,point)=>win.webContents.sendInputEvent({type,button:'left',clickCount:1,modifiers:copy?['alt']:[],...point});
  send('mouseMove',from);await pause(80);
  if(expectedTarget&&!copy)assert.ok(await run(({x,y})=>!!document.elementFromPoint(x,y)?.closest('.editor-block-grip,.board-object-image'),from),'drag starts on a block grip or image at '+JSON.stringify(from));
  send('mouseDown',from);await pause(70);
  for(let i=1;i<=8;i++){send('mouseMove',{x:Math.round(from.x+(to.x-from.x)*i/8),y:Math.round(from.y+(to.y-from.y)*i/8)});await pause(30);}
  await pause(80);
  const state=await run(()=>{
   const markers=[...document.querySelectorAll('.editor-block-drop:not([hidden])')].map(el=>{const r=el.getBoundingClientRect();return {x:r.left,y:r.top,width:r.width};});
   const phantom=document.querySelector('.palette-popover .drag-phantom'),slot=document.querySelector('.palette-list .sort-placeholder');
   return {drag:document.body.className,target:document.querySelector('.document-drop-target')?.dataset.dropCard,markers,
    palette:phantom&&slot&&{x:phantom.getBoundingClientRect().left,y:phantom.getBoundingClientRect().top,width:phantom.offsetWidth,slotWidth:slot.offsetWidth,slotHeight:slot.offsetHeight,height:phantom.offsetHeight}};
  });
  if(state.palette){
   const {x,y,width,height,slotWidth,slotHeight}=state.palette;
   assert.deepEqual([width,height],[slotWidth,slotHeight]);
   assert.ok(Math.abs(y+height/2-to.y)<2&&x<from.x&&from.x<x+28,'the floating palette row follows the grip');
   await capture('palette-drag');
  }
  if(expectedTarget){
   await capture(expectedTarget);
   assert.equal(state.markers.length,1,JSON.stringify(state));
   assert.ok(Math.abs(state.markers[0].x-to.x)<4&&Math.abs(state.markers[0].y-to.y)<12,JSON.stringify({state,to}));
  }
  send('mouseUp',to);if(expectedTarget)assert.equal(state.target,'Review/Target.md',JSON.stringify(state));await pause(220);
  return state;
 }
 const select=async()=>{await js('window.__readerTestSession.select("Review/Editor.md")');await wait('!!document.querySelector("[data-placement=editor] .tiptap")','editor');};
 const card=()=>js('window.door.request({kind:"card",path:"Review/Target.md"})');
 win.focus();win.webContents.focus();
 await wait('window.__readerTestSession?.state.snapshot?.cards.some(c=>c.path==="Review/Target.md")&&!!window.__readerTestNavigation','workspace');
 await run(async()=>{
  const s=window.__readerTestSession;
  await s.select('Review/Editor.md');
  s.edit('# Editor checks\n\nMove this paragraph.\n\n<div data-better-edit-image="filled" style="width: 760px; max-width: 100%;">\n  <img src="Figure.svg" alt="Test" style="width: 100%; max-width: 100%; display: block;" />\n</div>\n');
  await s.select(null);
  const b=s.state.snapshot.boards.find(b=>b.folder==='Review');
  await s.board({...b,edges:[{id:'sample',from:'editor',to:'target',label:'A',strokeColor:'#80aaa6'}],cards:[...b.cards,{id:'outline',cardId:'',x:15,y:55,width:340,height:420,object:{type:'frame',title:'A frame'}}]},'Frame fixture');
  await new Promise(resolve=>setTimeout(resolve,450));
  const n=window.__readerTestNavigation,r=document.querySelector('.canvas').getBoundingClientRect();n.set({x:10,y:10,zoom:Math.min(1,r.width/880,r.height/650)});n.flush();
 });
 await wait('!!document.querySelector(".frame-title")&&!!document.querySelector("[data-placement=editor] .card-preview img")','preview');
 await pause(400);
 const fits=()=>run(()=>{const card=document.querySelector('[data-placement=editor]'),img=card.querySelector('img'),rect=img.getBoundingClientRect(),outer=card.getBoundingClientRect();return rect.width>0&&rect.right<=outer.right&&rect.left>=outer.left&&document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2)?.closest('[data-placement]')===card;});
 assert.ok(await fits(),'preview fits and the outline passes through hits');
 assert.ok(await run(()=>{
  const settings=document.querySelector('.statusbar [aria-label="Settings"]'),r=settings.getBoundingClientRect(),rail=document.querySelector('.activity-bar').getBoundingClientRect();
  const x=r.left+r.width/2,y=r.top+r.height/2;
  return x===rail.left+rail.width/2&&innerHeight-y===16&&settings.contains(document.elementFromPoint(x,y));
 }),'Settings is clickable in the bottom-left corner, aligned with the Action bar');
 const title=await center('.frame-title');
 const clickPoint=async point=>{
  win.webContents.sendInputEvent({type:'mouseMove',...point});await pause(70);
  for(const type of ['mouseDown','mouseUp']){win.webContents.sendInputEvent({type,button:'left',clickCount:1,...point});await pause(75);}
 };
 const titleBox=()=>run(()=>{const el=document.querySelector('.frame-title'),r=el.getBoundingClientRect(),css=getComputedStyle(el);return [r.left,r.top,r.height,css.fontSize,css.fontWeight,css.lineHeight,css.color];});
 const before=await titleBox();
 await clickPoint(title);
 await wait('document.activeElement?.matches("input.frame-title")','in-place Frame title');
 assert.deepEqual(await titleBox(),before);
 await run(()=>document.querySelector('input.frame-title').select());
 await win.webContents.insertText('Cluster');
 for(const type of ['keyDown','keyUp'])win.webContents.sendInputEvent({type,keyCode:'Enter'});
 await wait('document.querySelector("span.frame-title")?.textContent==="Cluster"','renamed Frame');
 await run(()=>document.querySelector('.canvas [aria-label="Style the selection"]').click());
 await wait('!!document.querySelector(".style-view [aria-label=Dashed]")','Frame styles');
 for(const [label,prop,value] of [['Dashed','strokeStyle','dashed'],['4 px','strokeWidth',4],['Teal','strokeColor','#80aaa6'],['XL','object.fontSize','xl']]){
  await run(label=>document.querySelector('.style-view [aria-label="'+label+'"]').click(),label);
  await wait('window.__readerTestSession.state.snapshot.boards.find(b=>b.folder==="Review").cards.find(p=>p.id==="outline").'+prop+'==='+JSON.stringify(value),label);
 }
 await wait('getComputedStyle(document.querySelector(".frame-title")).fontSize==="40px"','XL frame title');
 const xl=await titleBox();
 assert.ok(await run(()=>{
  const frame=getComputedStyle(document.querySelector('.board-frame')),title=document.querySelector('.frame-title');
  return frame.borderStyle==='dashed'&&getComputedStyle(title).color===frame.borderColor&&title.scrollHeight<=title.clientHeight&&
    getComputedStyle(document.querySelector('.edge-label-text')).color===frame.borderColor;
 }),'the title and edge label follow the line color without clipping');
 assert.notEqual(xl.at(-1),before.at(-1));
 await clickPoint(await center('.frame-title'));
 await wait('document.activeElement?.matches("input.frame-title")','edit XL title');
 assert.deepEqual(await titleBox(),xl);
 for(const type of ['keyDown','keyUp'])win.webContents.sendInputEvent({type,keyCode:'Escape'});
 await wait('!!document.querySelector("span.frame-title")','finish XL title');
 await capture('frame-title');
 await run(()=>document.querySelector('button.edge-label').click());
 await wait('document.activeElement?.matches(".edge-label-input")','colored edge label editing');
 assert.equal(await js('getComputedStyle(document.activeElement).color'),xl.at(-1));
 for(const type of ['keyDown','keyUp'])win.webContents.sendInputEvent({type,keyCode:'Escape'});
 await wait('!!document.querySelector("button.edge-label")','finish edge label editing');
 const right=await center('.board-frame .frame-side.right');
 await clickPoint({...right,y:right.y+55});
 await wait('!!document.querySelector(".style-view [aria-label=Dashed]")','reselect frame');
 await run(()=>document.querySelector('.style-view [aria-label="M"]').click());
 await wait('getComputedStyle(document.querySelector(".frame-title")).fontSize==="20px"','M frame title');
 await run(()=>document.querySelector('.palette-edit').click());
 await wait('!!document.querySelector(".palette-popover:popover-open")','palette popover');
 await pause(160);await capture('frame-palette');
 assert.ok(await run(()=>{
  const pop=document.querySelector('.palette-popover'),box=pop.getBoundingClientRect();
  const a=pop.querySelector('.swatch'),b=document.querySelector('.style-view .color-swatch .swatch');
  return box.left>=0&&box.right<=innerWidth&&box.bottom<=innerHeight&&pop.scrollWidth<=pop.clientWidth&&a.offsetWidth===a.offsetHeight&&a.offsetWidth===b.offsetWidth&&getComputedStyle(a).borderRadius===getComputedStyle(b).borderRadius;
 }));
 const colorGrip=await center('.palette-list .palette-row>.tool:first-child'),third=await center('.palette-list .palette-row:nth-child(3)>.tool:first-child');
 assert.ok((await drag(colorGrip,{x:third.x+50,y:third.y})).palette,'the palette uses the shared phantom and slot');
 await wait('window.__readerTestSession.state.snapshot.preferences.palette?.[2]?.id==="rose"','palette drop autosaved');
 assert.deepEqual(await run(()=>[...document.querySelectorAll('.palette-list .palette-row')].slice(0,3).map(el=>el.dataset.fileKey)),['terracotta','ochre','rose']);
 assert.ok(await js('!document.querySelector(".drag-phantom,.sort-placeholder")'));
 assert.equal(await js('document.activeElement.closest(".palette-row")?.dataset.fileKey'),'rose','the dragged grip retains keyboard focus');
 await run(()=>document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true})));
 await wait('!document.querySelector(".palette-popover")','palette closed on Escape');
 await run(()=>document.querySelector('.palette-edit').click());
 await wait('!!document.querySelector(".palette-popover:popover-open")','palette reopened');
 await run(()=>document.querySelector('.palette-hex').select());
 await win.webContents.insertText('#12');
 await wait('!!document.querySelector(".palette-hex[aria-invalid=true]")','incomplete color');
 await clickPoint(await center('.palette-editor header [aria-label="Close dialog"]'));
 await wait('!document.querySelector(".palette-popover")&&document.activeElement?.matches(".palette-edit")','Close dismisses an incomplete edit and restores focus');
 assert.equal(await js('window.__readerTestSession.state.snapshot.preferences.palette[0].color'),'#c99579');
 await pause(150);
 for(const side of ['top','right','bottom','left']){
  const at=await center('.board-frame .frame-side.'+side);
  win.webContents.sendInputEvent({type:'mouseMove',...at});await pause(90);
  assert.ok(await run(({x,y},side)=>{
   const el=document.elementFromPoint(x,y);
   return el.dataset.anchorCard==='outline'&&el.dataset.anchorSide===side;
  },at,side),'Frame anchor is reachable on the '+side+' border');
 }
 const targetTop=await run(()=>{const r=document.querySelector('[data-placement=target]').getBoundingClientRect();return {x:Math.round(r.left+r.width/2),y:Math.round(r.top)};});
 const frameEdge='window.__readerTestSession.state.snapshot.boards.find(b=>b.folder==="Review").edges.find(e=>e.from==="outline"&&e.to==="target")';
 await drag(right,targetTop);
 await wait(frameEdge+'?.fromSide==="right"','Frame edge saved');
 await drag(right,await center('.board-frame .frame-side.bottom'));
 await wait(frameEdge+'?.fromSide==="bottom"','Frame edge reconnected');
 assert.equal(await js(frameEdge+'.toSide'),'top');
 const renamed=await center('.frame-title');
 await drag(renamed,{x:renamed.x+40,y:renamed.y-18});
 await wait('window.__readerTestSession.state.snapshot.boards.find(b=>b.folder==="Review").cards.find(p=>p.id==="outline").x>25','outline moved');
 assert.equal(await js('window.__readerTestSession.state.snapshot.boards.find(b=>b.folder==="Review").cards.find(p=>p.id==="editor").x'),30);
 assert.equal(await js('window.__readerTestSession.state.snapshot.boards.find(b=>b.folder==="Review").edges.length'),2,'reconnect preserves the same edge');
 await select();await wait('!!document.querySelector(".tiptap .image-clip img")','active image');await pause(200);assert.ok(await fits(),'editor image fits');
 const gap=()=>run(()=>{
  const root=document.querySelector('[data-placement=target] .card-preview'),line=root.querySelector('p').getBoundingClientRect(),list=root.querySelector('ul').getBoundingClientRect();
  return {x:Math.round(line.left),y:Math.round((line.bottom+list.top)/2)};
 });
 await run(()=>{const editor=document.querySelector('.tiptap').editor;editor.commands.setTextSelection(editor.state.doc.firstChild.nodeSize+1);});
 // Hover the source line after focus settles, as a user would before grabbing its handle.
 win.focus();win.webContents.focus();await pause(150);
 win.webContents.sendInputEvent({type:'mouseMove',...await center('[data-placement=editor] .tiptap > p')});
 await wait('(()=>{const grip=document.querySelector(".editor-block-grip"),r=grip?.getBoundingClientRect();return !!r&&grip.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))})()','visible editor grip');
 await drag(await center('.editor-block-grip'),await gap(),false,'paragraph-insertion');
 await wait('window.__readerTestSession.state.draft?.body?.includes("Move this paragraph.")===false','block moved');
 assert.match((await card()).body,/Existing text\n\nMove this paragraph\.\n\n- Parent/);
 assert.equal(await js('document.querySelectorAll(".editor-block-drop").length'),0);
 const drop=await run(()=>{const r=document.querySelector('.canvas').getBoundingClientRect();return {x:Math.round(r.left+50),y:Math.round(r.top+r.height*.76)};});
 await drag(await center('.tiptap .image-clip'),drop,true);
 await wait('!!document.querySelector(".board-object-image .image-clip img")','image copy on board');
 assert.ok(await js('window.__readerTestSession.state.draft.body.includes("Figure.svg")'));
 const nested=await run(()=>{
  const row=document.querySelector('[data-placement=target] .card-preview li'),rect=row.getBoundingClientRect();
  return {x:Math.round(rect.left+24*rect.width/row.offsetWidth),y:Math.round(rect.bottom)};
 });
 await drag(await center('.board-object-image .image-clip'),nested,false,'nested-figure');
 await wait('!document.querySelector(".board-object-image")','standalone image moved into card');
 const saved=(await card()).body;
 assert.equal(saved.match(/Figure\.svg/g)?.length,1);assert.match(saved,/Move this paragraph/);
 assert.match(saved,/- Parent\n\n {2}<div data-better-edit-image="filled"[\s\S]*\n {2}<\/div>\n\n- Sibling/);
 await wait('!!document.querySelector("[data-placement=target] .card-preview li .editor-image-layout")','image beneath parent');
 await capture('nested-result');
 await select();
 const copied=await run(async()=>{
  const ed=document.querySelector('.tiptap').editor,clipboardData=new DataTransfer();
  const pos=ed.state.doc.firstChild.nodeSize;
  ed.commands.setNodeSelection(pos);
  ed.view.dom.dispatchEvent(new ClipboardEvent('copy',{clipboardData,bubbles:true,cancelable:true}));
  if(!clipboardData.getData('text/html').includes('data-door-blocks'))return false;
  const s=window.__readerTestSession;await s.select('Review/Target.md');
  await new Promise(resolve=>setTimeout(resolve,250));
  const dest=document.querySelector('[data-placement=target] .tiptap').editor;
  dest.commands.setTextSelection(dest.state.doc.content.size-1);
  dest.view.dom.dispatchEvent(new ClipboardEvent('paste',{clipboardData,bubbles:true,cancelable:true}));
  let figures=0;
  dest.state.doc.descendants(n=>{if(n.type.name==='htmlBlock')figures++;});
  return figures;
 });
 assert.equal(copied,2,'copy selected figure to a second card without replacing its existing figure');
 await select();
 await run(()=>{const s=window.__readerTestSession;s.edit('# Editor checks\n\nBefore\n\n$abc$ and [link](Target.md)\n\nType here');});
 await wait('!!document.querySelector(".tiptap .editor-math.is-inline")','inline math');
 const plain=await run(async()=>{
  const ed=document.querySelector('.tiptap').editor;const pos=ed.state.doc.child(0).nodeSize+ed.state.doc.child(1).nodeSize+1;
  ed.commands.setTextSelection(pos+1);ed.view.focus();
  ed.view.dom.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true,cancelable:true}));
  return ed.state.selection.from===pos;
 });
 assert.ok(plain,'ArrowLeft passes the first equation');
 await run(()=>document.querySelector('.editor-math.is-inline .math-render').click());
 await wait('!!document.querySelector(".math-plain")','unformat math');
 await run(()=>document.querySelector('.math-plain').click());
 await wait('window.__readerTestSession.state.draft.body.includes("abc and")','plain equation');
 for(const [action,value] of [['before','unlinked'],['after','suffix']]){
  await wait('!!document.querySelector(".tiptap a")','link '+action);
  await run(()=>document.querySelector('.tiptap a').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:420,clientY:205})));
  await wait('!!document.querySelector("[role=menuitem]")','link actions');
  await run(action=>[...document.querySelectorAll('[role=menuitem]')].find(b=>b.textContent==='Type '+action+' link').click(),action);
  await pause(180);await win.webContents.insertText(value);await pause(100);
 }
 assert.match(await js('window.__readerTestSession.state.draft.body'),/unlinked\[link\]\(Target.md\)suffix/);
 const paste=await run(()=>{
  const ed=document.querySelector('.tiptap').editor;
  const data=new DataTransfer(),text='- Title one\n- Title two';
  data.setData('text/plain',text);ed.commands.setTextSelection(ed.state.doc.firstChild.nodeSize-1);
  ed.view.dom.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}));
  return ed.state.doc.firstChild.textContent;
 });
 assert.match(paste,/Title one.*Title two/);
 const command=async word=>{
  win.focus();win.webContents.focus();await pause(100);await run(()=>{const ed=document.querySelector('.tiptap').editor;ed.view.dom.blur();ed.commands.focus('end');});
  await pause(100);await win.webContents.insertText('/');await pause(80);await win.webContents.insertText(word);await pause(120);
  await wait('!!document.querySelector(".editor-command-menu [role=option]")','slash '+word);
  await run(()=>document.querySelector('.editor-command-menu [role=option]').click());
 };
 await run(()=>window.__readerTestSession.edit('# Editor checks\n\nType here\n\n'));
 await pause(200);await run(()=>{const ed=document.querySelector('.tiptap').editor;if(ed.state.doc.lastChild.content.size)ed.commands.insertContentAt(ed.state.doc.content.size,{type:'paragraph'});});
 await command('math');await wait('!!document.querySelector(".math-popover textarea")','math command');
 await win.webContents.insertText('x_1');await pause(100);await run(()=>document.querySelector('.math-done').click());
 await pause(150);await command('view');await wait('!!document.querySelector(".view-setup")','empty view');
 assert.equal(await js('!!document.querySelector(".view-results")'),false);
 await run(()=>[...document.querySelectorAll('.view-setup button')].find(b=>b.textContent.includes('New tag')).click());
 await wait('!!document.querySelector(".view-status-editor")','new status tag');
 win.focus();win.webContents.focus();await pause(100);
 await wait('document.activeElement?.getAttribute("aria-label")==="Tag name"','tag name focus');
 await win.webContents.insertText('projects');await pause(100);
 const first=await center('.status-option button'),next=await center('.status-option:nth-child(2) button');
 await drag(first,{x:next.x,y:next.y+6});
 await run(()=>document.querySelector('.status-option [aria-label="Status color"]').click());
 await wait('!!document.querySelector(".status-option .color-swatch")','color swatch');
 await run(()=>document.querySelector('.status-option .color-swatch:nth-child(2)').click());
 await run(()=>document.querySelector('.view-status-editor button[type=submit]').click());
 await wait('!!document.querySelector(".view-results")','scoped view');
 const tag=await js('window.__readerTestSession.state.snapshot.tags.find(t=>t.tag==="projects")');
 assert.equal(tag.fields[0].options[0],'In progress');assert.ok(tag.fields[0].statusColors['In progress']);
 assert.ok(await js('window.__readerTestSession.state.draft.body.includes("projects/Status")'));
 await run(()=>document.querySelector('.view-query-button').click());
 await wait('document.querySelectorAll(".view-tag-actions button").length===2','status owner');
 await run(()=>document.querySelector('.view-tag-actions button:last-child').click());
 await wait('!!document.querySelector(".view-status-editor")','edit status list');
 const renameStatus=value=>run(name=>{const el=document.querySelector('.view-status-editor .status-option input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,name);el.dispatchEvent(new Event('input',{bubbles:true}));},value);
 await renameStatus('Started');
 await wait('window.__readerTestSession.state.snapshot.tags.find(t=>t.tag==="projects").fields[0].options[0]==="Started"','status autosaves while open');
 await renameStatus('Working');
 await run(()=>document.querySelector('.view-status-editor').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})));
 await wait('!document.querySelector(".view-status-editor")&&window.__readerTestSession.state.snapshot.tags.find(t=>t.tag==="projects").fields[0].options[0]==="Working"','last status edit saved on Escape');
 await run(()=>window.__readerTestSession.select(null));
 assert.ok(await js('window.door.request({kind:"card",path:"Review/Editor.md"}).then(c=>c.body.includes("projects/Status"))'));
 await run(async()=>{
  const s=window.__readerTestSession,card=s.state.snapshot.cards.find(c=>c.path==='Review/Target.md');
  await s.setCardTag(card.path,card.revision,'projects',true);
  document.querySelector('[data-placement=target] .card-actions button').click();
 });
 await wait('!!document.querySelector(".card-popup .tag-chip-label")','tagged target popup');
 await run(()=>document.querySelector('.card-popup .tag-chip-label').click());
 await wait('!!document.querySelector(".card-popup .tag-add-property>button")','card properties');
 await run(()=>document.querySelector('.card-popup .tag-add-property>button').click());
 await run(()=>[...document.querySelectorAll('[role=menuitem]')].find(b=>b.textContent==='Text').click());
 await wait('document.activeElement?.getAttribute("aria-label")==="Property name"','new property focus');
 await win.webContents.insertText('Location');
 await run(()=>document.querySelector('.card-popup .tag-definition .tag-value input').focus());
 await win.webContents.insertText('Seattle');
 await run(()=>document.querySelector('.card-popup .card-popup-toolbar button').focus());
 await wait('window.door.request({kind:"cardProperties",path:"Review/Target.md"}).then(c=>c.properties["projects/Location"]==="Seattle")','new property persists on focus change');
 await run(()=>document.querySelector('.card-popup [aria-label="Close dialog"]').click());
 await wait('!document.querySelector(".card-popup")','tagged target closed');
 return {frameAnchors:true,paletteDrag:true,settingsCorner:true,frameTitleStyle:true,frameStyle:true,inlineFrameTitle:true,palettePopover:true,blockInsertion:true,nestedFigure:true,propertyAutosave:true,clipboard:true,view:true,status:true,math:true,link:true,title:true,frameOnly:true,clickThrough:true,fit:true,block:true,imageCopy:true,imageMove:true};
};
