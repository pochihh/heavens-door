import { DEFAULT_CARD_FOLDER, type Preferences } from './shared';
import {DEFAULT_TEMPLATES,DEFAULT_JOURNAL} from './journal';
import { panes, updatePane, mapPaneDocuments } from './layout';
export function remapPath(path:string,from:string,to:string) {
  const p=path.replaceAll('\\','/'),a=from.replaceAll('\\','/'),b=to.replaceAll('\\','/');
  return p===a?b:p.startsWith(a+'/')?b+p.slice(a.length):path;
}
export function remapFilePath(path:string,from:string,to:string) {
  const p=path.replaceAll('\\','/'),a=from.replaceAll('\\','/'),b=to.replaceAll('\\','/');
  for(const ext of ['.whiteboard','.bookshelf'])if(p===a+'/'+a.split('/').at(-1)+ext)return b+'/'+b.split('/').at(-1)+ext;
  return remapPath(path,from,to);
}
export function remapKey(key:string,from:string,to:string) {
  return key.replace(/^(board|file|tag):(.*)$/,(_all,kind,path)=>kind+':'+(kind==='file'?remapFilePath(path,from,to):remapPath(path,from,to)));
}
export function remapPreferences(p:Preferences,from:string,to:string):Preferences {
  const key=(k:string)=>remapKey(k,from,to),documents=p.documents?structuredClone(p.documents):undefined;
  if(documents){
    for(const group of panes(documents.tree))documents.tree=updatePane(documents.tree,group.id,g=>mapPaneDocuments(g,key));
    documents.views=Object.fromEntries(Object.entries(documents.views).map(([k,v])=>{const at=k.indexOf(':');return [k.slice(0,at+1)+key(k.slice(at+1)),v];}));
  }
  const folder=(saved:string|undefined,fallback:string)=>{const original=saved??fallback,next=remapPath(original,from,to);return saved===undefined&&next===original?undefined:next;},templates=p.templates??DEFAULT_TEMPLATES,journal=p.journal??DEFAULT_JOURNAL;
  return {...p,cardFolder:folder(p.cardFolder,DEFAULT_CARD_FOLDER),tagsFolder:folder(p.tagsFolder,'tags'),trashFolder:folder(p.trashFolder,'.heavens-door/trash'),boardNavigation:p.boardNavigation?{...p.boardNavigation,showCards:p.boardNavigation.showCards&&Object.fromEntries(Object.entries(p.boardNavigation.showCards).map(([path,on])=>[remapPath(path,from,to),on])),order:Object.fromEntries(Object.entries(p.boardNavigation.order).map(([group,keys])=>[group.startsWith('boards:')?'boards:'+remapPath(group.slice(7),from,to):group,keys.map(key)]))}:undefined,templates:p.templates||remapPath(templates.folder,from,to)!==templates.folder?{...templates,folder:remapPath(templates.folder,from,to)}:undefined,journal:p.journal||remapPath(journal.folder,from,to)!==journal.folder?{...journal,folder:remapPath(journal.folder,from,to),dailyTemplate:remapPath(journal.dailyTemplate,from,to),weeklyTemplate:remapPath(journal.weeklyTemplate,from,to)}:undefined,documents,starred:p.starred.map(key),recent:p.recent.map(key),icons:Object.fromEntries(Object.entries(p.icons).map(([k,v])=>[key(k),v])),navigation:p.navigation&&Object.fromEntries(Object.entries(p.navigation).map(([id,v])=>[id,{...v,expanded:v.expanded?.map(path=>remapPath(path,from,to))}]))};
}
