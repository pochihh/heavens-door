import {mathToken} from '../math-token';
export {mathToken};
import katex from 'katex';
// Preserve incomplete inline drafts that cannot round-trip through dollar delimiters.
export function inlineEquation(source:string){
  const text='$'+source+'$';
  return mathToken(text)?.raw===text?text:'\\('+source+'\\)';
}
export function mathHtml(latex:string,block=false){
  return katex.renderToString(latex,{displayMode:block,throwOnError:false,trust:false,maxExpand:1000,maxSize:20});
}
