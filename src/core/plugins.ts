import {execFile} from 'node:child_process';
import {createHash,randomUUID} from 'node:crypto';
import {lstatSync,mkdirSync,readFileSync,realpathSync,renameSync,writeFileSync} from 'node:fs';
import {join,sep} from 'node:path';
import {promisify} from 'node:util';
import type {PluginInfo} from '../shared';
import {ui} from '../text/ui';

const text=ui.plugins;
const validId=(value:unknown):value is string=>typeof value==='string'&&/^[a-z][a-z0-9-]{0,63}$/.test(value);
const label=(value:unknown):value is string=>typeof value==='string'&&value.trim().length>0&&value.length<=128&&!/[\p{Cc}\p{Cf}]/u.test(value);

function inspect(folder:string){
 const hash=createHash('sha256');
 const file=(name:string,limit:number)=>{
  const path=join(folder,name),stat=lstatSync(path);
  if(!stat.isFile()||stat.size>limit)throw Error(text.invalid);
  const bytes=readFileSync(path);
  hash.update(name).update(String(bytes.length)).update(bytes);
  return bytes;
 };
 if(realpathSync(folder)!==folder)throw Error(text.changed);
 const manifest=JSON.parse(file('manifest.json',65536).toString('utf8'));
 const {apiVersion,id,name,version,commands}=manifest;
 if(apiVersion!==1||!validId(id)||!label(name)||!label(version)||!Array.isArray(commands)||!commands.length||commands.length>32)throw Error(text.invalid);
 const ids=new Set<string>(),entries=new Set<string>();
 const actions=commands.map(({id,title,entry})=>{
  if(!validId(id)||ids.has(id)||!label(title)||typeof entry!=='string'||!/^[a-zA-Z0-9_-]+\.(cjs|mjs)$/.test(entry))throw Error(text.invalid);
  ids.add(id);
  if(!entries.has(entry)){file(entry,16*1024*1024);entries.add(entry);}
  return {id,title,entry};
 });
 return {id,name,version,commands:actions,folder,digest:hash.digest('hex'),enabled:false};
}
type Installed=ReturnType<typeof inspect>;

// Trust belongs to this computer and Workspace, never to a copied or restored Workspace file.
export class Plugins {
 private file:string;
 private readonly installed:Installed[];
 private running=false;
 constructor(private directory:string,readonly root:string){
  this.file=join(directory,'installed.json');
  try{this.installed=JSON.parse(readFileSync(this.file,'utf8'));}
  catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;this.installed=[];}
 }
 list():PluginInfo[]{return this.installed.map(({id,name,version,folder,enabled,commands})=>({id,name,version,folder,enabled,commands:commands.map(({id,title})=>({id,title}))}));}
 private save(list:Installed[]){
  mkdirSync(this.directory,{recursive:true,mode:0o700});
  const tmp=this.file+'.'+randomUUID();
  writeFileSync(tmp,JSON.stringify(list),{flag:'wx',mode:0o600});
  renameSync(tmp,this.file);
  this.installed.splice(0,this.installed.length,...list);
 }
 install(path:string){
  const folder=realpathSync(path);
  if(folder===this.root||folder.startsWith(this.root+sep))throw Error(text.outside);
  const plugin=inspect(folder);
  if(this.installed.some(p=>p.id===plugin.id))throw Error(text.duplicate);
  this.save([...this.installed,plugin]);
 }
 private get(id:string){
  const plugin=this.installed.find(p=>p.id===id);
  if(!plugin)throw Error(text.invalid);
  return plugin;
 }
 private verify(plugin:Installed){
  const fresh=inspect(plugin.folder);
  if(fresh.digest!==plugin.digest||fresh.id!==plugin.id)throw Error(text.changed);
  return fresh;
 }
 change(id:string,action:'enable'|'disable'|'remove'){
  const current=this.get(id);
  if(action==='enable')this.verify(current);
  this.save(this.installed.flatMap(p=>p!==current?[p]:action==='remove'?[]:[{...p,enabled:action==='enable'}]));
 }
 async run(id:string,command:string){
  const plugin=this.get(id);
  if(!plugin.enabled||this.running)throw Error(text.unavailable);
  const action=this.verify(plugin).commands.find(c=>c.id===command);
  if(!action)throw Error(text.invalid);
  const data=join(this.directory,'data',id);
  mkdirSync(data,{recursive:true,mode:0o700});
  this.running=true;
  try{
   const {HOME,PATH,TMPDIR,USERPROFILE,SystemRoot,TEMP}=process.env;
   const result=await promisify(execFile)(process.execPath,[join(plugin.folder,action.entry),this.root,command,data],{
    cwd:plugin.folder,env:{HOME,PATH,TMPDIR,USERPROFILE,SystemRoot,TEMP,ELECTRON_RUN_AS_NODE:'1'},
    timeout:120000,maxBuffer:65536,windowsHide:true
   });
   return result.stdout.trim()||text.done;
  }finally{this.running=false;}
 }
}
