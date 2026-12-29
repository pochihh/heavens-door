import {cardKeyboard} from './editor-keyboard';
import type {Keybindings} from '../keybindings';
import {mathHtml,mathToken,inlineEquation} from './math';
import { ui } from '../text/ui';
import { Extension, InputRule, textblockTypeInputRule, nodeInputRule, Node as TiptapNode, type Editor, type NodeViewRenderer, type JSONContent, type MarkdownRendererHelpers } from '@tiptap/core';
import { Plugin, NodeSelection } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import CodeBlock from '@tiptap/extension-code-block-lowlight';
import {codeHighlight} from './code-highlight';
import StarterKit from '@tiptap/starter-kit';
import {wikiToken} from '../document-links';
const CardKit=StarterKit.extend({addExtensions(){return (this.parent?.()??[]).map(extension=>{
  if(extension.name==='paragraph'){const render=extension.config.renderMarkdown!;return extension.extend({renderMarkdown(node,helpers,context){
    const text=render.call({},node,helpers,context);
    // Paragraph text must not become block syntax when Markdown is read back.
    return text.replace(/^( {0,3})(#{1,6}(?=[ \t]|$)|[-+](?=[ \t])|\d{1,9}[.)](?=[ \t])|[-=]{2,}[ \t]*$)/gm,(_line:string,space:string,marker:string)=>space+(/^\d/.test(marker)?marker.slice(0,-1)+'\\'+marker.at(-1):'\\'+marker));
  }});}
  if(extension.name==='listItem'){const parse=extension.config.parseMarkdown!;return extension.extend({parseMarkdown(token,helpers){
    const node=parse.call({},token,helpers);
    // Markdown permits a heading/list first; the editor requires a leading paragraph.
    if(node&&!Array.isArray(node)&&node.content?.length&&node.content[0].type!=='paragraph')node.content.unshift({type:'paragraph'});
    return node;
  }});}
  return extension.name==='link'?extension.extend({inclusive:false,markdownTokenizer:{name:'wikiLink',level:'inline',start:(source:string)=>source.indexOf('[['),tokenize:wikiToken},renderMarkdown(node:JSONContent,helpers:MarkdownRendererHelpers){
    const href=String(node.attrs?.href??'');if(!href.startsWith('wiki:')){const text=helpers.renderChildren(node),title=node.attrs?.title;return title?`[${text}](${href} "${title}")`:`[${text}](${href})`;}
    const target=decodeURIComponent(href.slice(5)),text=helpers.renderChildren(node);return '[['+target+(text===target?'':'|'+text)+']]';
  }}):extension;
});}});

import { Markdown,MarkdownManager } from '@tiptap/markdown';
import Image from '@tiptap/extension-image';
import {AnnotationMark,TextColors,htmlAttribute,inlineHtmlToken,supportedHtml} from './editor-html';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import { TableKit } from '@tiptap/extension-table';
import { assetPath } from './markdown';

// Match the editor's installed Marked version; preserve empty tasks in mixed lists.
const editorMarkdown=new MarkdownManager().instance;
class CardTokenizer extends editorMarkdown.Tokenizer{
  list(source:string){
    let token=super.list(source);
    // Marked 17 rejects an empty bullet with trailing spaces; retain its original consumed length.
    const empty=/^( {0,3}[-+*])([ \t]+)(?=\n|$)/.exec(source);
    if(!token&&empty){
      token=super.list(empty[1]+source.slice(empty[0].length));
      if(token){token.raw=empty[0]+token.raw.slice(empty[1].length);token.items[0].raw=empty[0]+token.items[0].raw.slice(empty[1].length);}
    }
    if(token)editorMarkdown.walkTokens([token],item=>{if(item.type==='list_item'&&/^[-+*][ \t]+\[[ xX]\]$/.test(item.raw.trim()))item.raw+=' ';});
    return token;
  }
}

// The reserved first heading is editable content; its empty prompt is only CSS.
const CardTitle=Extension.create({
  name:'cardTitle',
  addProseMirrorPlugins(){return [new Plugin({
    appendTransaction(transactions,_previous,state){
      if(!transactions.some(tr=>tr.docChanged))return null;
      const first=state.doc.firstChild;
      if(first?.type.name==='heading'&&first.attrs.level===1)return null;
      const tr=state.tr,heading=state.schema.nodes.heading;
      return first&&['paragraph','heading'].includes(first.type.name)?tr.setNodeMarkup(0,heading,{level:1}):tr.insert(0,heading.create({level:1}));
    },
    props:{decorations(state){
      const first=state.doc.firstChild;
      if(first?.type.name!=='heading'||first.attrs.level!==1)return null;
      return DecorationSet.create(state.doc,[Decoration.node(0,first.nodeSize,{class:'card-title'+(first.content.size?'':' is-empty'),'aria-label':ui.editor.cardTitle})]);
    }},
  })];},
});
export function cardMarkdown(editor:Editor,doc:JSONContent=editor.getJSON()){
  const first=doc.content?.[0];
  if(first?.type==='heading'&&first.attrs?.level===1&&!first.content?.length)doc.content?.shift();
  return editor.markdown!.serialize(doc as ReturnType<Editor['getJSON']>);
}

export function titleMetadata(slot:HTMLElement,visible:()=>boolean=()=>true){return Extension.create({name:'titleMetadata',addProseMirrorPlugins(){return [new Plugin({props:{decorations(state){const first=state.doc.firstChild;return first&&visible()?DecorationSet.create(state.doc,[Decoration.widget(first.nodeSize,slot,{side:-1,stopEvent:()=>true,ignoreSelection:true})]):null;}}})];}});}
export function extensions(path: string,codeView?:NodeViewRenderer,htmlView?:NodeViewRenderer,imageView?:NodeViewRenderer,mathView?:NodeViewRenderer,getBindings?:()=>Keybindings|undefined) {
  // withCardTitle supplies a new card’s body line; trailingNode would recreate deleted lines.
  return [cardKeyboard(getBindings),CardTitle,CardKit.configure({codeBlock:false,undoRedo:false,trailingNode:false,link:{openOnClick:false,protocols:['card','wiki']}}),CodeBlock.extend({addInputRules(){return [/^```([\w#+.-]*)[ \t\n]$/,/^~~~([\w#+.-]*)[ \t\n]$/].map(find=>textblockTypeInputRule({find,type:this.type,getAttributes:match=>({language:match[1]||null})}));},...(codeView?{addNodeView:()=>codeView}:{})}).configure({lowlight:{...codeHighlight,highlightAuto:(text:string)=>codeHighlight.highlight('plaintext',text)}}),Markdown.configure({markedOptions:{tokenizer:new CardTokenizer()}}),TextColors,AnnotationMark,
    ...(['mathInline','mathBlock'] as const).map(name=>TiptapNode.create({name,group:name==='mathBlock'?'block':'inline',inline:name==='mathInline',atom:true,
      addInputRules(){return name==='mathInline'?[nodeInputRule({find:/\$(?!\$)([^\n$]+)\$$/,type:this.type,getAttributes:match=>{const token=mathToken(match[0]);return token?{latex:token.text}:false;}})]:[new InputRule({find:/^\$\$ $/,handler:({state})=>{const {$from}=state.selection;if($from.parent.type.name!=='paragraph'||$from.parentOffset!==$from.parent.content.size||!$from.node(-1).canReplaceWith($from.index(-1),$from.indexAfter(-1),this.type))return null;const from=$from.before(),tr=state.tr;tr.replaceWith(from,$from.after(),[this.type.create(),state.schema.nodes.paragraph.create()]);tr.setSelection(NodeSelection.create(tr.doc,from));}})];},
      addAttributes(){return {latex:{default:''}};},parseHTML(){return [{tag:(name==='mathBlock'?'div':'span')+'[data-latex]',getAttrs:element=>({latex:(element as HTMLElement).dataset.latex})}];},renderHTML({node}){return [name==='mathBlock'?'div':'span',{'data-latex':node.attrs.latex}];},
      markdownTokenName:name,markdownTokenizer:{name,level:name==='mathBlock'?'block':'inline',start:source=>name==='mathBlock'?source.indexOf('$$'):source.search(/\$|\\\(/),tokenize:source=>mathToken(source,name==='mathBlock')},
      parseMarkdown:(token,helpers)=>helpers.createNode(name,{latex:token.text}),renderMarkdown:node=>name==='mathBlock'?'$$\n'+node.attrs?.latex+'\n$$':inlineEquation(node.attrs?.latex??''),
      addNodeView(){if(mathView)return mathView;return ({node})=>{const dom=document.createElement(name==='mathBlock'?'div':'span');dom.className='editor-math';dom.innerHTML=mathHtml(node.attrs.latex,name==='mathBlock');return {dom};};},
    })),
    TiptapNode.create({name:'htmlBlock',group:'block',atom:true,addAttributes(){return {source:{default:''}};},parseHTML(){return [{tag:'div[data-html-source]',getAttrs:element=>({source:(element as HTMLElement).dataset.htmlSource})}];},renderHTML({node}){return ['div',{'data-html-source':node.attrs.source}];},
      markdownTokenName:'html',parseMarkdown(token,helpers){
        const template=document.createElement('template');template.innerHTML=token.raw??'';
        const image=template.content.firstElementChild;
        if(image?.tagName==='IMG'&&template.content.children.length===1&&supportedHtml(token.raw??'')&&!template.content.textContent?.trim())return helpers.createNode('image',{...Object.fromEntries(image.getAttributeNames().map(key=>[key,image.getAttribute(key)])),html:true});
        return helpers.createNode('htmlBlock',{source:(token.raw??'').replace(/\n$/,'')});
      },renderMarkdown:node=>String(node.attrs?.source??''),...(htmlView?{addNodeView:()=>htmlView}:{}),
    }),
    TiptapNode.create({name:'htmlInline',group:'inline',inline:true,atom:true,addAttributes(){return {source:{default:''}};},parseHTML(){return [{tag:'span[data-html-source]',getAttrs:element=>({source:(element as HTMLElement).dataset.htmlSource})}];},renderHTML({node}){return ['span',{'data-html-source':node.attrs.source}];},
      markdownTokenName:'htmlInline',markdownTokenizer:{name:'htmlInline',level:'inline',start:src=>src.indexOf('<'),tokenize(src){const raw=inlineHtmlToken(src);return raw?{type:'htmlInline',raw}:undefined;}},parseMarkdown:(token,helpers)=>helpers.createNode('htmlInline',{source:token.raw}),renderMarkdown:node=>String(node.attrs?.source??''),...(htmlView?{addNodeView:()=>htmlView}:{}),
    }),TaskList,TaskItem.configure({nested:true}),TableKit,Image.extend({
    addAttributes(){return {...this.parent?.(),html:{default:false,rendered:false,parseHTML:()=>true}};},
    renderMarkdown(node){
      const a=node.attrs??{};
      if(!a.html&&!a.width&&!a.height)return a.title?`![${a.alt??''}](${a.src} "${a.title}")`:`![${a.alt??''}](${a.src})`;
      return '<img '+['src','alt','title','width','height'].filter(k=>a[k]!=null).map(k=>`${k}="${htmlAttribute(a[k])}"`).join(' ')+'>';
    },
    addNodeView() { if(imageView)return imageView;return ({node}) => {
      const dom=document.createElement('img');
      const source=assetPath(path,String(node.attrs.src));
      if (source) dom.src=window.door.assetUrl(source);
      dom.alt=String(node.attrs.alt ?? '');
      if(node.attrs.width)dom.setAttribute('width',String(node.attrs.width));
      if(node.attrs.height)dom.setAttribute('height',String(node.attrs.height));
      return {dom};
    }; },
  })];
}
