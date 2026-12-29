import {readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
const root=process.argv[2];
let files=0,words=0;
function count(folder){
 for(const item of readdirSync(folder,{withFileTypes:true})){
  if(item.name.startsWith('.')||item.name==='node_modules')continue;
  const path=join(folder,item.name);
  if(item.isDirectory())count(path);
  else if(item.isFile()&&item.name.endsWith('.md')){
   files++;
   const body=readFileSync(path,'utf8').replace(/^---\r?\n[\s\S]*?\r?\n---(\r?\n|$)/,'');
   words+=body.match(/\S+/g)?.length??0;
  }
 }
}
count(root);
console.log(words+' whitespace-separated words across '+files+' Markdown files.');
