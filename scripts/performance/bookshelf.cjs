/* eslint-disable @typescript-eslint/no-require-imports -- Native renderer regression. */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
module.exports=async({win,js,pause,folder})=>{
  const run=(fn,...args)=>js('('+fn.toString()+')('+args.map(v=>JSON.stringify(v)).join(',')+')');
  const until=async(fn,...args)=>{
    for(let i=0;i<100;i++){if(await run(fn,...args))return;await pause(70);}
    throw Error('Timed out waiting for '+fn+' '+args+' '+await run(()=>document.querySelector('.active-pane')?.innerText.slice(0,500)));
  };
  const click=async selector=>{await until(s=>!!document.querySelector(s),selector);await run(s=>document.querySelector(s).click(),selector);};
  const menu=async label=>{
    await until(name=>[...document.querySelectorAll('[data-menu-index]')].some(e=>e.textContent===name),label);
    await run(name=>[...document.querySelectorAll('[data-menu-index]')].find(e=>e.textContent===name).click(),label);
  };
  const switchTo=async layout=>{
    await click('.active-pane .document-toolbar [aria-label$=" actions"]');
    await menu('Open as');await menu(layout);
  };
  await until(()=>!!document.querySelector('[data-placement=editor]'));
  const before=await run(()=>window.__readerTestSession.state.snapshot.boards.find(b=>b.folder==='Review').revision);
  await switchTo('Bookshelf');
  await until(()=>document.querySelector('.bookshelf .system-search small')?.textContent==='2');
  const geometry=await run(()=>{
    const page=document.querySelector('.bookshelf'),table=page.querySelector('table');
    return {page:page.offsetWidth,table:table.offsetWidth,pane:page.parentElement.offsetWidth};
  });
  assert.ok(geometry.page>=geometry.pane-1&&geometry.table>geometry.page*.75,JSON.stringify(geometry));
  await click('.bookshelf [aria-label="Include subfolders"]');
  await until(()=>window.__readerTestSession.state.snapshot.boards.find(b=>b.folder==='Review').bookshelf.source.includes('includeSubfolders: true'));
  await click('.bookshelf [aria-label="Add view"]');
  await until(()=>!!document.querySelector('.view-popup form [name=type]'));
  await run(()=>{const form=document.querySelector('.view-popup form');form.elements.namedItem('name').value='Cards';form.elements.namedItem('type').value='gallery';form.requestSubmit();});
  await until(()=>document.querySelectorAll('.bookshelf .view-tab').length===2&&!!document.querySelector('.bookshelf .view-gallery'));
  await pause(250);
  fs.writeFileSync(path.join(folder,'bookshelf.png'),(await win.capturePage()).resize({width:980}).toPNG());
  await click('#tab-files');
  await click('[data-file-path="Review"] > .file-button');
  await click('[data-file-path="Review/Review.whiteboard"] > .file-button');
  await until(()=>!!document.querySelector('[data-placement=editor]'));
  assert.equal(await run(()=>window.__readerTestSession.state.snapshot.boards.find(b=>b.folder==='Review').revision),before);
  await click('[data-file-path="Review/Review.bookshelf"] > .file-button');
  await until(()=>!!document.querySelector('.bookshelf .view-gallery'));
  await click('#tab-whiteboards');
  await click('.active-pane .document-toolbar [aria-label="Bookshelf actions"]');
  await menu('Open in another split');
  await until(()=>document.querySelectorAll('.bookshelf').length===2);
  await switchTo('Whiteboard');
  await until(()=>!!document.querySelector('.active-pane .canvas')&&!!document.querySelector('.bookshelf .view-gallery'));
  await pause(350);
  assert.equal(await run(()=>document.querySelectorAll('.bookshelf').length),1);
  fs.writeFileSync(path.join(folder,'bookshelf-split.png'),(await win.capturePage()).resize({width:980}).toPNG());
  await switchTo('Bookshelf');
  await until(()=>document.querySelectorAll('.bookshelf').length===2);
  await click('.active-pane .document-toolbar [aria-label="Bookshelf actions"]');
  await menu('Remove Bookshelf layout');
  await click('.confirmation-actions button:last-child');
  await until(()=>!!document.querySelector('.active-pane .canvas')&&!document.querySelector('.bookshelf'));
  await run(()=>window.__readerTestSession.undo().then(()=>true));
  await until(()=>!!window.__readerTestSession.state.snapshot.boards.find(b=>b.folder==='Review').bookshelf);
  await switchTo('Bookshelf');
  await until(()=>!!document.querySelector('.active-pane .bookshelf .view-gallery'));
  await click('.active-pane .bookshelf .view-create');
  await until(()=>window.__readerTestSession.state.snapshot.cards.filter(c=>c.path.startsWith('Review/')).length===3);
  return {views:2,fileExplorer:true,canvasPreserved:true,splits:true,undo:true,create:true};
};
