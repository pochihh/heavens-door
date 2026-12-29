import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,cpSync,writeFileSync,rmSync,symlinkSync,readFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {Plugins} from '../src/core/plugins';

test('commands require explicit installation and trust, survive restart and stop on changes',async t=>{
 const base=mkdtempSync(join(tmpdir(),'door-plugins-'));
 t.after(()=>rmSync(base,{recursive:true,force:true}));
 const folder=join(base,'plugin'),root=join(base,'workspace'),dir=join(base,'profile');
 mkdirSync(root);writeFileSync(join(root,'a.md'),'Two words');cpSync('extensions/word-count',folder,{recursive:true});
 const plugins=new Plugins(dir,root);
 assert.throws(()=>plugins.install(root));
 plugins.install(folder);
 assert.throws(()=>plugins.install(folder));
 await assert.rejects(plugins.run('word-count','count'));
 plugins.change('word-count','enable');
 const reopened=new Plugins(dir,root);
 assert.match(await reopened.run('word-count','count'),/^2 whitespace/);
 await assert.rejects(reopened.run('word-count','unknown'));
 reopened.change('word-count','disable');
 await assert.rejects(reopened.run('word-count','count'));
 reopened.change('word-count','enable');
 writeFileSync(join(folder,'main.mjs'),'console.log("changed")');
 await assert.rejects(reopened.run('word-count','count'),/changed/);
 reopened.change('word-count','remove');
 assert.deepEqual(reopened.list(),[]);
 const file=join(folder,'manifest.json'),manifest=JSON.parse(readFileSync(file,'utf8'));
 for(const entry of ['../bad.mjs','tool.cmd','link.mjs']){
  if(entry==='link.mjs')symlinkSync(join(folder,'main.mjs'),join(folder,entry));
  manifest.commands[0].entry=entry;writeFileSync(file,JSON.stringify(manifest));assert.throws(()=>reopened.install(folder));
 }
});
