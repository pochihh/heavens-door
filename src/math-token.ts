export function mathToken(source:string,block=false){
  if(!block&&source.startsWith('\\(')){
    const end=source.indexOf('\\)',2);
    if(end>=2)return {type:'mathInline',raw:source.slice(0,end+2),text:source.slice(2,end)};
  }
  const match=block?/^\$\$[ \t]*\n([\s\S]*?)\n\$\$[ \t]*(?:\n|$)/.exec(source)??/^\$\$([^\n]+?)\$\$[ \t]*(?:\n|$)/.exec(source):/^\$(?!\$|\s)((?:\\.|[^$\n\\])+?)\$(?!\d)/.exec(source);
  if(!match||!block&&/\s$/.test(match[1]))return;
  return {type:block?'mathBlock':'mathInline',raw:match[0],text:match[1]};
}
