import {Marked,marked,type Tokens} from 'marked';
import {mathToken} from './math-token';
import type {BlockInsertion} from './shared';
import {ui} from './text/ui';

export function markdownSource(body:string){
  if(!/(?:<\/div>|<div\b[^>\n]*\/>)[ \t]*\r?\n(?=[ \t]{0,3}(?:[-+*]|\d+[.)])[ \t])/.test(body))return body;
  return marked.lexer(body).map(token=>token.type==='html'?token.raw.replace(/((?:<\/div>|<div\b[^>\n]*\/>)[ \t]*\r?\n)(?=[ \t]{0,3}(?:[-+*]|\d+[.)])[ \t])/g,'$1\n'):token.raw).join('');
}

// Count the same visible rows as the card preview. Keep raw line boundaries so moving
// one block does not reserialize unrelated Markdown, links or custom HTML.
const lexer=new Marked({extensions:[{name:'mathBlock',level:'block',start:source=>source.indexOf('$$'),tokenizer:source=>mathToken(source,true)}]});
const breaks=(s:string)=>s.split('\n').length-1;
type Row={start:number;end:number;depth:number;item:boolean;empty?:boolean};
function insertionRows(body:string){
  const rows:Row[]=[];
  function list(token:Tokens.List,line:number,depth:number){
    for(const item of token.items){
      rows.push({start:line,end:line+breaks(item.raw.trimEnd()),depth,item:true});
      let child=line;
      for(const part of item.tokens){
        if(part.type==='list')list(part as Tokens.List,child,depth+1);
        child+=breaks(part.raw);
      }
      line+=breaks(item.raw);
    }
  }
  const tokens=lexer.lexer(body);
  let line=0,first=true;
  for(const [i,token] of tokens.entries()){
    const lines=breaks(token.raw),end=line+breaks(token.raw.trimEnd());
    if(token.type==='space'){
      const empty=(token.raw.match(/\n\n/g)??[]).length-(i+1<tokens.length&&!first?1:0);
      for(let j=0;j<empty;j++){
        const at=line+(first?0:2)+2*j;
        rows.push({start:at,end:at,depth:0,item:false,empty:true});
      }
    }else if(token.type!=='def'){
      if(token.type==='list')list(token as Tokens.List,line,0);
      else if(!(first&&token.type==='heading'&&token.depth===1))rows.push({start:line,end,depth:0,item:false});
      first=false;
    }
    line+=lines;
  }
  // The preview adds an empty body line after a synthetic title on a new card.
  if(!body)rows.push({start:0,end:0,depth:0,item:false,empty:true});
  return rows;
}

export function insertTransferredBlocks(body:string,moved:string,point:BlockInsertion,path:string){
  const source=body.replaceAll('\r\n','\n'),normalized=markdownSource(source);
  const rows=insertionRows(normalized),row=rows[point.index];
  if(!row||!Number.isInteger(point.index)||point.count!==rows.length||point.depth!==row.depth||
    !['before','after'].includes(point.edge)||typeof point.nest!=='boolean'||point.nest&&(!row.item||point.edge!=='after'))
    throw new Error(ui.errors.draftConflict(path));
  const contentText=moved.replaceAll('\r\n','\n').replace(/\n+$/,'');
  if(!source)return contentText;
  const lines=normalized.split('\n'),at=point.edge==='after'?row.end+1:row.start;
  const prefix=row.item?/^( *)(?:[-+*]|\d+[.)])(?:[ \t]+|$)/.exec(lines[row.start]):null;
  if(row.item&&!prefix)throw new Error(ui.errors.draftConflict(path));
  const indent=prefix?' '.repeat(point.nest?prefix[0].trimEnd().length+1:prefix[1].length):'';
  const content=contentText.replace(/^(?=.)/gm,indent);
  // Sibling items and sublists stay tight. Other blocks need a separating blank line.
  const tight=row.item&&lexer.lexer(moved)[0]?.type==='list';
  const gap=tight?'\n':'\n\n';
  const before=lines.slice(0,at).join('\n'),after=lines.slice(at).join('\n');
  const left=at===0?'':before.endsWith('\n')?'\n':gap;
  const right=at===lines.length?'':!after||after.startsWith('\n')?'\n':gap;
  // Empty paragraphs occupy a pair of newlines, including at the end of the card.
  const result=row.empty
    ?lines.slice(0,row.start).join('\n')+(row.start?'\n':'')+
      (point.edge==='before'?content+'\n\n':'\n\n'+content)+lines.slice(row.start).join('\n')
    :before+left+content+right+after;
  return body.includes('\r\n')?result.replaceAll('\n','\r\n'):result;
}
