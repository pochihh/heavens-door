import {fontSizeCSS} from '../font-size';
import {clampCamera} from '../board-camera';
import {arrangeBoard,prepareArrangement,fitPlacementSize,DEFAULT_ARRANGEMENT,type ArrangementAction,type ArrangementBox} from '../board-arrangement';
import {BOARD_PREVIEW_INVALIDATED} from './board-preview-store';
import {connectorScene} from './connector-proximity';
import {boardMeasurements,rememberBoardMeasurements,type BoardMeasurement} from './board-measurements';
import {RetainedCanvas,RetainedSurface} from './RetainedSurface';
import {SceneIndex,overlappingLive,viewportPreviewDensity,sceneViewport,sceneEdges,type SceneEntry} from './board-scene';
import {useRetainedEnabled} from './retained-setting';
import {pdfPageDragTarget} from './PdfReader';
import {binding,matchesBinding} from '../keybindings';
import {flushSync} from 'react-dom';
import {topicText,textNeighbor,type TextNavigation} from '../topics';
import {readingText} from '../text/reading';
import {BoardObject} from './BoardObject';
import {BoardAnnotations} from './Annotations';
import {BoardPdf} from './BoardPdf';
import {imageHtml} from './image-layout';
import {imageFiles,imageTransferUrl} from './editor-images';
import {clearDocumentDrop,dropDocumentAt,previewDocumentDrop,type DocumentDrag} from './card-drop';
import {createDragPhantom} from './sortable';
import { cardFill, tintColor } from '../colors';
import { ui } from '../text/ui';
import { tooltips } from '../text/tooltips';
import { Edges, MentionLinks } from './Edges';
import { edgeGeometry, opposite } from './edge-geometry';
import type { BoardSelection } from './StyleView';
import type {AnchorSide,Edge} from '../shared';
import type { Mention } from '../shared';
import type { NavigationMode } from '../layout';
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { placementHeight, type Board, type Card, type CardInfo, type EdgeStyle, type Placement, type Preferences, type WhiteboardInput } from '../shared';
import { leadingTitle } from '../card-title';
import { parent, portable } from './documents';
import { preview, previewHtml, titlePreview } from './markdown';
import { BoardNavigation, MIN_ZOOM, type Camera } from './navigation';
import { DocumentIcon, Icon, Tool } from './Icons';
import { InlineName } from './InlineName';
import {ReferencePicker} from './ReferencePicker';
import {PropertyPopover} from './PropertyValue';
import { ActionMenu, type MenuState } from './Overlays';
import {TitleContent} from './TitleContent';
import { CardEditor, type EditorFocus } from './Editor';
import type { ReactNode } from 'react';

export function isVisible(p: Placement, camera: Camera, width: number, height: number, margin = 160, footprint = placementHeight(p)) {
  return (p.x + p.width) * camera.zoom + camera.x > -margin && p.x * camera.zoom + camera.x < width + margin &&
    (p.y + footprint) * camera.zoom + camera.y > -margin && p.y * camera.zoom + camera.y < height + margin;
}
type CardPreview = {revision:string;html:string};
const Preview = memo(function Preview({ card, onOpen, cache, onReady, collapsed=false }: {
  card: CardInfo; collapsed?:boolean; onOpen: (id: string) => void; cache: Map<string, CardPreview>; onReady:()=>void;
}) {
  const key = `${card.path}:${card.revision}`;
  const [content,setContent]=useState(()=>{const cached=cache.get(card.path);return {key:cached?.revision===card.revision?key:'',html:cached?.html??''};});
  const {html}=content,ready=content.key===key&&!!html;
  useEffect(() => {
    if(collapsed)return;
    let live = true;
    const cached = cache.get(card.path);
    if (cached?.revision === card.revision) { setContent({key,html:cached.html}); return; }
    void window.door.request<Card>({ kind: 'card', path: card.path }).then(c => {
      const rendered = preview(c.body, c.path);
      // Bound previews to 256 entries of at most 32k characters each (same memory ceiling).
      if (rendered.length <= 32000 && c.revision === card.revision) {
        if (cache.size >= 256) cache.delete(cache.keys().next().value!);
        cache.set(card.path, {revision:card.revision,html:rendered});
      }
      if (live) setContent({key,html:rendered});
    }).catch(() => { if (live) setContent({key,html:'<p>'+ui.whiteboard.cardUnavailable+'</p>'}); });
    return () => { live = false; };
  }, [card.path, card.revision, key, cache, collapsed]);
  const summary=useMemo(()=>collapsed?titlePreview(card):'',[collapsed,card.title,card.titleMarkdown,card.path]);
  useLayoutEffect(()=>{if(ready||collapsed)onReady();},[html,ready,collapsed,onReady]);

  return <TitleContent path={card.path} data-ready={ready||collapsed} className="prose card-preview" onClick={e => {
    const href = (e.target as HTMLElement).closest('a')?.getAttribute('href');
    if (href) { e.preventDefault(); if (href.startsWith('card:')) onOpen(href.slice(5)); }
  }} html={collapsed?summary:html||preview('',card.path)} />;
});
const OverviewImage=memo(function OverviewImage({html,path}:{html:string;path:string}){
  const content=useMemo(()=>previewHtml(html,path),[html,path]);
  return <div className="board-overview-image" dangerouslySetInnerHTML={{__html:content}}/>;
});
interface Props {
  arrangement?:Preferences['arrangement'];adaptiveDetail?:boolean;icons?:Preferences['icons'];onRenameBoard?:(folder:string,name:string)=>Promise<void>;
  onAttachPdf?:(files:(File|string)[]|undefined,x:number,y:number)=>Promise<void>;
  keybindings?:Preferences['keybindings'];hasCopiedStyle?:boolean;onCopyStyle?:(base:Board,placements:string[],edges:string[])=>Promise<void>;onPasteStyle?:(base:Board,placements:string[],edges:string[])=>Promise<void>;
  onConvertTopics?:(base:Board,ids:string[])=>Promise<CardInfo[]>;
  addTagActions?:(card:CardInfo)=>import('./Overlays').MenuAction[];reveal?:{placement:string;token:number};onRevealed?:()=>void;onOpenCard?:(id:string,mode?:import('../layout').NavigationMode|'popup')=>void;
  textDefaults?:Preferences['whiteboardText'];edgeDefaults?:EdgeStyle;
  mentions?:Mention[]; onSelection?:(selection:BoardSelection)=>void; onStyle?:()=>void;
  inputMode?: WhiteboardInput; onCycleInput?: () => void;
  enabled?: boolean; initialCamera?: Camera; onCamera?: (camera:Camera)=>void; boards?: Board[]; onOpenFolder?: (folder:string,mode?:NavigationMode)=>void; onReference?: (id:string)=>void;
  onDelete?:(board:Board,placements:string[],edges:string[])=>Promise<boolean>;
  onPlaceReference?:(id:string,x:number,y:number)=>Promise<void>;onCreateReference?:(name:string,x:number,y:number)=>Promise<void>;
  onRename?:(id:string,stem:string)=>Promise<void>;
  board: Board; cards: CardInfo[]; onSave: (board: Board, label: string, base: Board) => void | Promise<void>;
  onOpen: (path: string) => void; onCreate: (x: number, y: number) => void; onCreateBoard?:(x:number,y:number,type:import('../shared').FolderLayout)=>void;
  onTitleDone?:()=>void;draft?: { card: Card; body: string } | null; onEdit?: (body: string,label?:string) => void; onFinish?: () => void; cardDetails?: ReactNode;
}
interface Gesture {
  type: 'pan' | 'move' | 'resize' | 'select'; ids: string[]; x: number; y: number; pointerId: number;
  board: Board; camera: Camera; rect: DOMRect; button:number; additive: boolean; initialSelection: string[]; initialEdges:string[];
  moved: boolean; frameTitle?:string; document?:DocumentDrag|null; placements?:Map<string,Placement>; movingEdges?:Edge[]; resizeHeight?:number; editOnClick?: {id:string;focus:EditorFocus};
}
const editable = (target: EventTarget | null) => target instanceof HTMLElement && !!target.closest('input,textarea,select,[contenteditable="true"]');

const autoHeight=(p:Placement)=>!p.object&&!p.folder&&p.autoHeight!==false;
const boardTheme=()=>typeof getComputedStyle==='function'?(()=>{const style=getComputedStyle(document.documentElement);return [style.fontFamily,style.fontSize,...['--text','--canvas','--card','--muted','--card-radius','--editor-font-size','--editor-line-height','--whiteboard-font-size-s','--whiteboard-font-size-m','--whiteboard-font-size-l','--whiteboard-font-size-xl'].map(name=>style.getPropertyValue(name))].join(':');})():'';
const heightKey=(p:Placement)=>p.id+(p.collapsed?':collapsed':':expanded');

export const Whiteboard = memo(function Whiteboard({ arrangement=DEFAULT_ARRANGEMENT,icons,onRenameBoard,adaptiveDetail=false,onAttachPdf,keybindings,hasCopiedStyle,onCopyStyle,onPasteStyle,onConvertTopics,addTagActions,reveal,onRevealed,onOpenCard,textDefaults,edgeDefaults, mentions=[], onSelection, onStyle, board, cards, onSave, onOpen, onCreate, onCreateBoard, draft, onTitleDone, onEdit, onFinish, cardDetails, inputMode='auto', onCycleInput, enabled=true, initialCamera, onCamera, boards=[], onOpenFolder, onReference, onRename, onDelete, onPlaceReference,onCreateReference }: Props) {
  const imageImportLive=useRef(true);
  const [arranging,setArranging]=useState(false);
  const [objectError,setObjectError]=useState(''),[imageDrop,setImageDrop]=useState(false);
  useEffect(()=>{imageImportLive.current=true;return()=>{imageImportLive.current=false;};},[]);
  const viewport = useRef<HTMLDivElement>(null);
  const world = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const zoomLabel = useRef<HTMLButtonElement>(null);
  const selectionBox = useRef<HTMLDivElement>(null);
  const navigation = useRef<BoardNavigation | null>(null);
  const retained=useRetainedEnabled();
  const surface=useMemo(()=>retained?new RetainedSurface(window.door.assetUrl('')+board.path):null,[retained,board.path]);
  const [hovered,setHovered]=useState(''),[hoveredEdge,setHoveredEdge]=useState(''),[previewVersion,setPreviewVersion]=useState(0),[theme,setTheme]=useState(boardTheme);
  const [readyLive,setReadyLive]=useState<Set<string>>(new Set());
  const hoverPending=useRef<{id:string;edge:string;timer:ReturnType<typeof setTimeout>}|undefined>(undefined);
  useEffect(()=>()=>clearTimeout(hoverPending.current?.timer),[surface]);
  const relayed=useRef<{target:HTMLElement;pointer:number;x:number;y:number}|null>(null),suppressClick=useRef(false);
  useEffect(()=>{const refresh=()=>setTheme(boardTheme());refresh();const observer=new window.MutationObserver(refresh);observer.observe(document.documentElement,{attributes:true,attributeFilter:['style','class','data-theme']});return()=>observer.disconnect();},[]);
  const spaceDown = useRef(false);
  const rightPress = useRef(false);
  const gesture = useRef<Gesture | null>(null);
  const pendingSave = useRef<Board | null>(null);
  const deleting=useRef(false);
  const dragFrame = useRef<number | null>(null);
  const dragPoint = useRef({ x: 0, y: 0 });
  const cache = useRef(new Map<string, CardPreview>());
  const [size, setSize] = useState({ width: 1000, height: 800 });
  const [view, setView] = useState<Camera>(()=>initialCamera?clampCamera(initialCamera):{ x: 20, y: 20, zoom: 0.85 });
  const [objectPreview,setObjectPreview]=useState<{id:string;width:number;x?:number}>();
  const [working, setWorking] = useState<Board | null>(null);
  const measurementKey=(window.door?.assetUrl?.('')??'')+board.path;
  const [measuredHeights,setMeasuredHeights]=useState<Record<string,BoardMeasurement>>(()=>boardMeasurements(measurementKey,board.cards.flatMap(p=>[p.id+':expanded',p.id+':collapsed'])));
  useEffect(()=>rememberBoardMeasurements(measurementKey,measuredHeights),[measurementKey,measuredHeights]);
  const [contentVersion,setContentVersion]=useState(0);
  const contentReady=useCallback(()=>setContentVersion(version=>version+1),[]);
  const lookup = useMemo(() => new Map(cards.map(c => [c.id, c])), [cards]);
  const heightSignatures=useMemo(()=>new WeakMap<Placement,string>(),[theme,lookup]);
  const naturalHeight=(p:Placement)=>p.object?.type==='image'||p.object?.type==='text'||lookup.get(p.cardId)?.source?.type==='pdf'||autoHeight(p);
  const heightSignature=(p:Placement)=>{let value=heightSignatures.get(p);if(value===undefined){value=theme+':'+p.width+':'+(p.object?JSON.stringify(p.object):lookup.get(p.cardId)?.revision??'')+':'+JSON.stringify(p.pdf?.expanded?{...p.pdf,page:undefined}:p.pdf);heightSignatures.set(p,value);}return value;};
  const measuredHeight=(p:Placement)=>{const measured=measuredHeights[heightKey(p)];return measured?.signature===heightSignature(p)?measured.height:undefined;};
  const widthOf=(p:Placement)=>objectPreview?.id===p.id?objectPreview.width:(p.object?.type==='text'||!p.collapsed&&lookup.get(p.cardId)?.source?.type==='pdf')&&measuredHeight(p)!==undefined?measuredHeights[heightKey(p)]!.width:p.width;
  const heightOf=(placement:Placement)=>{const p=placements.get(placement.id)??placement;return p.collapsed||naturalHeight(p)?(measuredHeight(p)??placementHeight(p)):p.height;};
  const geometryTop=(item:Placement)=>{const p=placements.get(item.id)??item;return !p.collapsed&&measuredHeight(p)!==undefined?measuredHeights[heightKey(p)]?.top??0:0;};
  const geometryCard=(p:Placement)=>({...p,x:xOf(p),y:p.y+geometryTop(p),width:!p.collapsed&&lookup.get(p.cardId)?.source?.type==='pdf'?p.width:widthOf(p)});
  const geometryHeight=(item:Placement)=>{const p=placements.get(item.id)??item;return measuredHeight(p)!==undefined?measuredHeights[heightKey(p)]!.pdfHeight??heightOf(p)-geometryTop(p):heightOf(p);};
  const mentionPoint=(p:Placement,annotation?:string)=>{if(annotation&&!p.collapsed){const saved=placements.get(p.id)??p,note=measuredHeight(saved)!==undefined?measuredHeights[heightKey(saved)]?.notes?.[annotation]:undefined;return note?{x:p.x+note.x,y:p.y+note.y}:undefined;}return {x:p.x+p.width/2,y:p.y+geometryHeight(p)/2};};
  const expandedHeight=(p:Placement)=>naturalHeight(p)?(measuredHeight({...p,collapsed:false})??p.height):p.height;
  const [menu,setMenu]=useState<(MenuState&{placementId?:string})|null>(null);
  const [reference,setReference]=useState<{x:number;y:number;screenX:number;screenY:number}|null>(null),[referenceAnchor,setReferenceAnchor]=useState<HTMLSpanElement|null>(null),[referenceBusy,setReferenceBusy]=useState(false),[referenceError,setReferenceError]=useState('');
  const [dragged, setDragged] = useState<string[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [selectedEdges,setSelectedEdges]=useState<string[]>([]);
  const [editingPlacement, setEditingPlacement] = useState(''),[editingObject,setEditingObject]=useState('');
  const [focusPoint, setFocusPoint] = useState<EditorFocus>();
  const textOrigin=useRef<{id:string;x:number;width:number;left:boolean}|undefined>(undefined),[textReplacement,setTextReplacement]=useState<string>();
  const current = working ?? board;
  const draftTitle=useMemo(()=>draft?leadingTitle(draft.body)?.text??'':undefined,[draft?.body]);
  // Keep edited content visible through saving and preview loading; retain at most one oversized draft.
  useLayoutEffect(()=>{
    if(!draft)return;
    const html=preview(draft.body,draft.card.path);
    for(const [path,value] of cache.current)if(path!==draft.card.path&&value.html.length>32000)cache.current.delete(path);
    if(cache.current.size>=256&&!cache.current.has(draft.card.path))cache.current.delete(cache.current.keys().next().value!);
    cache.current.set(draft.card.path,{revision:draft.card.revision,html});
  },[draft?.card.path,draft?.card.revision,draft?.body]);
  const active = current.cards.find(p => !p.collapsed && p.id === editingPlacement && p.cardId === draft?.card.id) ?? current.cards.find(p => !p.collapsed && p.cardId === draft?.card.id);
  const shelfCards=useMemo(()=>{
    const groups=new Map(boards.filter(b=>b.layout==='bookshelf').map(b=>[b.folder,[] as Placement[]]));
    if(groups.size)for(const card of cards){
      const folder=portable(card.path).split('/').slice(0,-1).join('/');
      groups.get(folder)?.push({cardId:card.id,id:card.path,x:0,y:0,width:0,height:0});
    }
    return groups;
  },[boards,cards]);
  const boardLookup = useMemo(() => new Map(boards.map(b => [b.folder, b])), [boards]);
  const branchEnds=useMemo(()=>new Map(current.edges.filter(e=>e.kind==='branch').map(e=>[e.to,e.toSide??opposite[e.fromSide??'right']])),[current.edges]);
  const xOf=(p:Placement)=>objectPreview?.id===p.id&&objectPreview.x!==undefined?objectPreview.x:p.x;
  const placements = useMemo(() => new Map(current.cards.map(p => [p.id, p])), [current.cards]);
  const openReference = useCallback((id: string) => {
    const target = lookup.get(id); if (target) { if(onReference) onReference(id); else onOpen(target.path); }
  }, [lookup, onOpen, onReference]);
  const selectionCallback=useRef(onSelection);selectionCallback.current=onSelection;
  useEffect(()=>{if(enabled)selectionCallback.current?.({path:board.path,cards:selected,edges:selectedEdges});},[enabled,board.path,selected,selectedEdges]);
  const latest = useRef({ styleShortcut,deleteSelection, board: current, onFinish, move, end, enabled, onCamera, heightOf, promoteAt });
  latest.current = { styleShortcut,deleteSelection, board: current, onFinish, move, end, enabled, onCamera, heightOf, promoteAt };

  useLayoutEffect(() => {
    const element = viewport.current!;
    const nav = new BoardNavigation(element, world.current!, grid.current!, zoomLabel.current!, camera => {setView(camera);latest.current.onCamera?.(camera);});
    if(initialCamera) { nav.set(initialCamera); nav.flush(); setView(nav.current); }
    navigation.current = nav;
    const observer = new ResizeObserver(([entry]) => {
      setSize({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(element);
    const wheel = (event: WheelEvent) => {
      if ((event.target as HTMLElement).closest('.canvas-controls,.board-arrangement-toolbar,.editor-tools,.card-details')) return;
      const reader=(event.target as HTMLElement).closest<HTMLElement>('.annotation-rail');
      if(reader&&!event.ctrlKey&&!event.metaKey&&reader.scrollHeight>reader.clientHeight)return;
      if (gesture.current) { event.preventDefault(); return; }
      nav.wheel(event);
    };
    const keydown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || !latest.current.enabled || document.querySelector('dialog[open],[popover][data-open="true"]')) return;
      if (event.key === 'Escape') { cancel(); setSelected([]); setSelectedEdges([]); latest.current.onFinish?.(); element.focus({preventScroll:true}); return; }
      if (editable(event.target)) return;
      if(latest.current.styleShortcut(event))return;
      if ((event.key==='Delete'||event.key==='Backspace')&&element.contains(event.target as Node)){event.preventDefault();latest.current.deleteSelection();return;}
      if (event.code === 'Space' && !event.metaKey && !event.ctrlKey && !event.altKey && !(event.target instanceof HTMLElement && event.target.closest('button'))) {
        spaceDown.current = true; element.dataset.space = 'true'; event.preventDefault();
      }
      if ((event.metaKey || event.ctrlKey) && ['=', '+', '-', '0', '1'].includes(event.key)) {
        event.preventDefault();
        if (event.key === '1') fit();
        else nav.zoomTo(event.key === '0' ? 1 : nav.current.zoom * (event.key === '-' ? 0.9 : 1.1));
      }
    };
    const keyup = (event: KeyboardEvent) => {
      if (event.code === 'Space') { spaceDown.current = false; delete element.dataset.space; }
    };
    // Capture can be lost before mouse-up on macOS. It is not a cancellation:
    // keep tracking this pointer through the document until release or pointercancel.
    const pointermove = (event: globalThis.PointerEvent) => {if(element.contains(event.target as Node)||gesture.current)latest.current.promoteAt(event.clientX,event.clientY);latest.current.move(event);};
    const pointerup = (event: globalThis.PointerEvent) => {const relay=relayed.current;relayed.current=null;latest.current.end(event);if(relay&&relay.pointer===event.pointerId){suppressClick.current=true;setTimeout(()=>{suppressClick.current=false;},0);if(relay.target.isConnected&&Math.hypot(event.clientX-relay.x,event.clientY-relay.y)<4&&relay.target.closest('button,a,input'))relay.target.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,clientX:event.clientX,clientY:event.clientY,shiftKey:event.shiftKey,metaKey:event.metaKey,ctrlKey:event.ctrlKey}));}};
    const click=(event:MouseEvent)=>{if(event.isTrusted&&suppressClick.current){event.preventDefault();event.stopPropagation();}};
    const pointercancel = (event: globalThis.PointerEvent) => { if (gesture.current?.pointerId === event.pointerId) cancel(); };
    element.ownerDocument.addEventListener('pointermove', pointermove, true);
    element.ownerDocument.addEventListener('pointerup', pointerup, true);
    element.ownerDocument.addEventListener('click',click,true);
    element.ownerDocument.addEventListener('pointercancel', pointercancel, true);
    const blur = () => { nav.stopWheel(); spaceDown.current = false; delete element.dataset.space; cancel(); };
    element.addEventListener('wheel', wheel, { passive: false, capture: true });
    element.ownerDocument.addEventListener('keydown', keydown);
    element.ownerDocument.addEventListener('keyup', keyup);
    element.ownerDocument.defaultView!.addEventListener('blur', blur);
    return () => {
      clearDocumentDrop();externalPhantom.current?.remove();externalPhantom.current=null;
      observer.disconnect(); latest.current.onCamera?.(nav.current); nav.dispose(); navigation.current = null;
      if (dragFrame.current !== null) element.ownerDocument.defaultView!.cancelAnimationFrame(dragFrame.current);
      element.removeEventListener('wheel', wheel, true);
      element.ownerDocument.removeEventListener('keydown', keydown);
      element.ownerDocument.removeEventListener('keyup', keyup);
      element.ownerDocument.removeEventListener('pointermove', pointermove, true);
      element.ownerDocument.removeEventListener('pointerup', pointerup, true);
      element.ownerDocument.removeEventListener('click',click,true);
      element.ownerDocument.removeEventListener('pointercancel', pointercancel, true);
      element.ownerDocument.defaultView!.removeEventListener('blur', blur);
    };
  }, []);

  useLayoutEffect(() => { navigation.current?.setInputMode(inputMode); }, [inputMode]);

  useEffect(()=>{
    if(!reveal||!enabled)return;
    const p=current.cards.find(p=>p.id===reveal.placement),nav=navigation.current,element=viewport.current;
    if(p&&nav&&element){
      setSelected([p.id]);setSelectedEdges([]);setEditingPlacement('');
      if(p.collapsed)save({...current,cards:current.cards.map(item=>item.id===p.id?{...item,collapsed:false}:item)},ui.history.expandCard);
      const {width,height}=element.getBoundingClientRect(),zoom=nav.current.zoom;
      nav.stopWheel();nav.set({...nav.current,x:(width-p.width*zoom)/2-p.x*zoom,y:Math.max(48,(height-Math.min(expandedHeight(p)*zoom,height-96))/2)-p.y*zoom});nav.flush();
      element.focus({preventScroll:true});
    }
    onRevealed?.();
  },[reveal?.token,enabled]);

  function begin(e: PointerEvent, type: Gesture['type'], ids: string[] = []) {
    const element = viewport.current!, nav = navigation.current!;
    nav.stopWheel(); nav.flush();
    e.preventDefault(); e.stopPropagation(); element.focus({ preventScroll: true });
    const base=pendingSave.current??current;
    gesture.current = { type, ids, placements:base===current?placements:undefined, x: e.clientX, y: e.clientY, pointerId: e.pointerId, board: base,
      camera: { ...nav.current }, rect: element.getBoundingClientRect(), button:e.button,
      additive: e.shiftKey || e.metaKey || e.ctrlKey, initialSelection: selected, initialEdges:selectedEdges, moved:false,
      resizeHeight:type==='resize'?heightOf(current.cards.find(p=>p.id===ids[0])!):undefined };
    // Keep card clicks on the card; viewport capture would turn double-clicks into card creation.
    e.currentTarget.setPointerCapture(e.pointerId);
    if (type === 'pan') element.dataset.panning = 'true';
    else if (type === 'move' || type === 'resize') setDragged(ids);
  }
  function promoteAt(x:number,y:number,immediate=false){
    if(!surface||!viewport.current||!navigation.current)return;const rect=viewport.current.getBoundingClientRect();if(x<rect.left||x>rect.right||y<rect.top||y>rect.bottom)return;const camera=navigation.current.current,point={x:(x-rect.left-camera.x)/camera.zoom,y:(y-rect.top-camera.y)/camera.zoom,width:0,height:0};
    const hit=surface.index.query(point).filter(p=>!gesture.current?.ids.includes(p.id)&&(!surface.live.has(p.id)||lookup.get(p.placement.cardId)?.source?.type!=='pdf')).at(-1),edge=hit?undefined:surface.edgeHit(point.x,point.y,camera.zoom),id=hit&&surface.live.has(hit.id)?hovered:hit?.id??'',edgeId=edge?.id??'';
    const apply=()=>{hoverPending.current=undefined;if(id!==hovered||edgeId!==hoveredEdge)flushSync(()=>{setHovered(id);setHoveredEdge(edgeId);});};
    if(immediate||gesture.current){clearTimeout(hoverPending.current?.timer);apply();}
    else if(viewport.current.dataset.navigating){clearTimeout(hoverPending.current?.timer);hoverPending.current=undefined;}
    else if(id!==hovered||edgeId!==hoveredEdge){if(hoverPending.current?.id!==id||hoverPending.current?.edge!==edgeId){clearTimeout(hoverPending.current?.timer);hoverPending.current={id,edge:edgeId,timer:setTimeout(apply,150)};}}
    else{clearTimeout(hoverPending.current?.timer);hoverPending.current=undefined;}
    return hit;
  }
  function relayPointer(e:PointerEvent,receiver:Element){
    e.preventDefault();e.stopPropagation();
    if(e.button===0&&receiver instanceof HTMLElement)relayed.current={target:receiver,pointer:e.pointerId,x:e.clientX,y:e.clientY};
    receiver.dispatchEvent(new window.PointerEvent('pointerdown',{bubbles:true,cancelable:true,button:e.button,buttons:e.buttons,pointerId:e.pointerId,clientX:e.clientX,clientY:e.clientY,shiftKey:e.shiftKey,metaKey:e.metaKey,ctrlKey:e.ctrlKey}));
  }
  function capture(e: PointerEvent) {
    const handle=(e.target as Element).closest<SVGElement>('.edge-anchor,.edge-keyboard-anchor');
    if(e.button===0&&handle){
      if(surface)promoteAt(e.clientX,e.clientY,true);
      const receiver=viewport.current!.ownerDocument.elementsFromPoint?.(e.clientX,e.clientY).find(node=>node instanceof HTMLElement&&node.closest('[data-placement]'));
      const placement=receiver?.closest<HTMLElement>('[data-placement]'),edge=handle.dataset.edgeId&&current.edges.find(edge=>edge.id===handle.dataset.edgeId),owner=edge?edge[handle.dataset.edgeEndpoint as 'from'|'to']:handle.dataset.anchorCard;
      if(receiver&&placement&&!receiver.matches('.frame-side')&&(!edge||owner!==placement.dataset.placement)){
        const rect=placement.getBoundingClientRect();
        // A cursor hint can be one frame old; covered content wins at the actual press position.
        if(e.clientX>rect.left+1&&e.clientX<rect.right-1&&e.clientY>rect.top+1&&e.clientY<rect.bottom-1){relayPointer(e,receiver);return;}
      }
    }

    if(surface&&(e.button===0||e.button===2)&&!spaceDown.current&&e.target===viewport.current){
      const hit=promoteAt(e.clientX,e.clientY,true),rect=viewport.current!.getBoundingClientRect(),camera=navigation.current!.current,edge=hit?undefined:surface.edgeHit((e.clientX-rect.left-camera.x)/camera.zoom,(e.clientY-rect.top-camera.y)/camera.zoom,camera.zoom);
      const target=hit?document.elementFromPoint(e.clientX,e.clientY) as HTMLElement:null,path=edge?viewport.current!.querySelector<SVGElement>('[data-edge="'+edge.id+'"] .edge-hit'):null;
      const receiver=target?.closest('[data-placement]')?target:hit?[...world.current!.querySelectorAll<HTMLElement>('[data-placement]')].find(node=>node.dataset.placement===hit.id):path;
      if(receiver){relayPointer(e,receiver);if(e.button===2){rightPress.current=true;receiver.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,button:2,clientX:e.clientX,clientY:e.clientY}));}return;}
    }
    const target = e.target as HTMLElement;
    // React portals still bubble through the board; floating editor controls are not canvas presses.
    if(!e.currentTarget.contains(target))return;
    rightPress.current=e.button===2;
    if(e.button===1||(e.button===0&&spaceDown.current)){begin(e,'pan');return;}
    if (target.closest('.edge-layer,.edge-handles')) return;
    if (target.closest('.canvas-controls,.board-arrangement-toolbar,.canvas-empty button,.card-editor,.pdf-reader,.annotation-rail') || editable(target)) return;
    const card = target.closest<HTMLElement>('[data-placement]');
    if (e.button === 1 || (e.button === 0 && spaceDown.current) || (e.button === 2 && !card)) {
      begin(e, 'pan'); return;
    }
    if (!card && e.button === 0) { onFinish?.(); begin(e, 'select'); }
    if (card && e.button === 2) {
      onFinish?.();
      e.preventDefault(); e.stopPropagation();
      const id = card.dataset.placement!; if (!selected.includes(id)) {setSelected([id]);setSelectedEdges([]);}
    }
  }
  function startCard(e: PointerEvent, id: string, title=false) {
    if (e.button !== 0 || !title&&(e.target as HTMLElement).closest('button') || (e.target as HTMLElement).closest('a,input,.card-editor,.annotation-rail') || (e.target as HTMLElement).closest('.pdf-reader')&&!pdfPageDragTarget(e.target)) return;
    if (e.shiftKey || e.metaKey || e.ctrlKey) {
      onFinish?.();
      setSelected(previous => e.shiftKey ? [...new Set([...previous, id])] : previous.includes(id) ? previous.filter(p => p !== id) : [...previous, id]);
      e.preventDefault(); e.stopPropagation(); return;
    }
    if(!selected.includes(id))setSelectedEdges([]);
    if(latest.current.board.cards.find(p=>p.id===id)?.object&&(e.target as HTMLElement).closest('textarea'))return;
    const element=e.currentTarget,body=lookup.get(latest.current.board.cards.find(p=>p.id===id)?.cardId??'')?.source?.type==='pdf'?null:element.querySelector<HTMLElement>('.card-preview,.card-editor .editor-body');
    const last=body?.querySelector('.tiptap')?.lastElementChild??body?.lastElementChild;
    const append=!!last&&e.clientY>last.getBoundingClientRect().bottom&&!(e.target as HTMLElement).closest('.card-drag-strip,.card-top-row');
    onFinish?.();
    const ids = selected.includes(id) ? selected : [id];
    setSelected(ids); begin(e, 'move', ids);
    if((e.target as Element).closest('.frame-title'))gesture.current!.frameTitle=id;
    // Like obsidian-whiteboard: a press is a pending drag; edit only on a quiet release.
    if((body||lookup.get(latest.current.board.cards.find(p=>p.id===id)?.cardId??'')?.source?.type==='web')&&selected.length<2)gesture.current!.editOnClick={id,focus:{x:e.clientX,y:e.clientY,scrollTop:body?.scrollTop??0,append}};
  }
  function selectRegion(g: Gesture, x: number, y: number) {
    const left = Math.min(g.x, x) - g.rect.left, top = Math.min(g.y, y) - g.rect.top;
    const width = Math.abs(x - g.x), height = Math.abs(y - g.y);
    Object.assign(selectionBox.current!.style, { display: 'block', left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
    const a = (left - g.camera.x) / g.camera.zoom, b = (top - g.camera.y) / g.camera.zoom;
    const ids = g.board.cards.filter(p => !(p.object?.type==='frame'&&a>p.x&&b>p.y&&a+width/g.camera.zoom<p.x+p.width&&b+height/g.camera.zoom<p.y+p.height)&&p.x <= a + width / g.camera.zoom && p.x + widthOf(p) >= a && p.y <= b + height / g.camera.zoom && p.y + heightOf(p) >= b).map(p => p.id);
    const next = g.additive ? [...new Set([...g.initialSelection, ...ids])] : ids;
    setSelected(previous => previous.length === next.length && previous.every((id, i) => id === next[i]) ? previous : next);
    const edges=g.board.edges.filter(edge=>{
      const from=placements.get(edge.from),to=placements.get(edge.to);if(!from||!to)return false;
      return edgeGeometry(edge,geometryCard(from),geometryCard(to),geometryHeight).samples.some(p=>p.x>=a&&p.x<=a+width/g.camera.zoom&&p.y>=b&&p.y<=b+height/g.camera.zoom);
    }).map(e=>e.id);
    setSelectedEdges(g.additive?[...new Set([...g.initialEdges,...edges])]:edges);
  }
  const externalPhantom=useRef<HTMLElement|null>(null);
  function draggedDocument(g:Gesture):DocumentDrag|null {
    if(g.document!==undefined)return g.document;
    const ids=new Set(g.ids),items=g.board.cards.filter(p=>ids.has(p.id)),p=items[0];if(g.type!=='move'||!p)return g.document=null;
    const left=Math.min(...items.map(p=>p.x)),top=Math.min(...items.map(p=>p.y));
    return g.document={key:p.folder?'board:'+p.folder:'card:'+p.cardId,path:p.folder??lookup.get(p.cardId)?.path,source:board.folder,placement:p.id,
      imagePlacement:items.length===1&&p.object?.type==='image'&&p.object.html.includes('<img')?p.id:undefined,
      selection:{ids:g.ids,folders:items.flatMap(p=>p.folder?[p.folder]:[]),board:g.board,offset:{x:(g.x-g.rect.left-g.camera.x)/g.camera.zoom-left,y:(g.y-g.rect.top-g.camera.y)/g.camera.zoom-top}}};
  }
  function selectionPhantom(g:Gesture){
    const items=g.board.cards.filter(p=>g.ids.includes(p.id)),left=Math.min(...items.map(p=>p.x)),top=Math.min(...items.map(p=>p.y)),zoom=g.camera.zoom;
    const phantom=document.createElement('div');phantom.className='drag-phantom';phantom.setAttribute('aria-hidden','true');phantom.inert=true;
    Object.assign(phantom.style,{position:'fixed',pointerEvents:'none',zIndex:'1000',width:'0',height:'0'});document.body.appendChild(phantom);
    const edges=viewport.current!.querySelector('.edge-layer')!.cloneNode(true) as SVGSVGElement;
    edges.querySelectorAll('.mention-link,.edge-preview,.edge-hit').forEach(node=>node.remove());
    edges.querySelectorAll<SVGGElement>('[data-edge]').forEach(node=>{
      const edge=g.board.edges.find(e=>e.id===node.dataset.edge&&g.ids.includes(e.from)&&g.ids.includes(e.to));
      if(!edge){node.remove();return;}
      const geometry=edgeGeometry(edge,geometryCard(items.find(p=>p.id===edge.from)!),geometryCard(items.find(p=>p.id===edge.to)!),geometryHeight);
      node.querySelectorAll('path').forEach(path=>path.setAttribute('d',geometry.path));
      const label=node.querySelector('foreignObject');label?.setAttribute('x',String(geometry.midpoint.x-120));label?.setAttribute('y',String(geometry.midpoint.y-20));
    });
    edges.querySelector('.edge-camera')!.setAttribute('transform',`scale(${zoom}) translate(${-left} ${-top})`);
    Object.assign(edges.style,{position:'absolute',left:'0',top:'0',width:'1px',height:'1px',overflow:'visible',pointerEvents:'none'});phantom.appendChild(edges);
    for(const p of items){const source=viewport.current!.querySelector<HTMLElement>('[data-placement="'+p.id+'"]');if(!source)continue;
      const clone=createDragPhantom(source),height=source.getBoundingClientRect().height/zoom;
      Object.assign(clone.style,{position:'absolute',left:(p.x-left)*zoom+'px',top:(p.y-top)*zoom+'px',width:widthOf(p)+'px',height:height+'px',transform:`scale(${zoom})`,transformOrigin:'top left'});phantom.appendChild(clone);
    }
    return phantom;
  }
  // Pointer frames move the live selection; commit the board once on release.
  function previewMove(g:Gesture,x:number,y:number){
    const dx=(x-g.x)/g.camera.zoom,dy=(y-g.y)/g.camera.zoom,moved=new Map<string,Placement>(),base=g.placements??=new Map(g.board.cards.map(p=>[p.id,p]));
    for(const id of g.ids){const p=base.get(id);if(!p)continue;moved.set(id,{...p,x:p.x+dx,y:p.y+dy});const node=world.current?.querySelector<HTMLElement>('[data-placement="'+id+'"]');if(node)node.style.transform=dx||dy?`translate(${dx}px,${dy}px)`:'';}
    g.movingEdges??=g.board.edges.filter(e=>moved.has(e.from)||moved.has(e.to));
    for(const edge of g.movingEdges){const a=moved.get(edge.from)??base.get(edge.from),b=moved.get(edge.to)??base.get(edge.to);if(!a||!b)continue;
      const geometry=edgeGeometry(edge,geometryCard(a),geometryCard(b),geometryHeight),node=viewport.current?.querySelector('[data-edge="'+edge.id+'"]');node?.querySelectorAll('path').forEach(path=>path.setAttribute('d',geometry.path));const label=node?.querySelector('foreignObject');label?.setAttribute('x',String(geometry.midpoint.x-100));label?.setAttribute('y',String(geometry.midpoint.y-18));
    }
    viewport.current?.querySelectorAll<SVGLineElement>('line[data-mention-from]').forEach(line=>{const a=line.dataset.mentionFrom!,b=line.dataset.mentionTo!;if(!moved.has(a)&&!moved.has(b))return;for(const [id,n] of [[a,1],[b,2]] as const){const item=moved.get(id)??base.get(id);if(!item)continue;const point=mentionPoint(geometryCard(item),n===1?line.dataset.mentionAnnotation:undefined);if(point){line.setAttribute('x'+n,String(point.x));line.setAttribute('y'+n,String(point.y));}}});
  }
  const ordinaryCard=(p:Placement)=>!p.object&&!p.folder&&lookup.get(p.cardId)?.source?.type!=='pdf';
  const canFitSize=(p:Placement)=>!!p.folder||ordinaryCard(p);
  function fitSizes(){
    if(arranging)return;onFinish?.();const base=pendingSave.current??current,ids=new Set(selected);
    const cards=base.cards.map(p=>ids.has(p.id)&&canFitSize(p)?fitPlacementSize(p,arrangement):p);
    if(cards.some((p,i)=>p!==base.cards[i]))save({...base,cards},ui.arrangement.fitSizes,base);
  }
  async function organize(action:ArrangementAction){
    if(arranging)return;onFinish?.();setObjectError('');setArranging(true);
    const base=pendingSave.current??current,ids=[...selected],chosen=new Set(ids),boxes=new Map<string,ArrangementBox>(),measured=new Map<string,number>();
    const renderedNodes=new Map([...world.current!.querySelectorAll<HTMLElement>('[data-placement]')].map(node=>[node.dataset.placement!,node]));
    const visiblePreviews=new Map([...renderedNodes].flatMap(([id,node])=>{const preview=node.querySelector<HTMLElement>(':scope>.card-preview[data-ready=true]');return preview?[[id,preview] as const]:[];}));
    const host=document.createElement('div');host.style.cssText='position:absolute;left:-100000px;top:0;visibility:hidden;pointer-events:none';world.current!.append(host);
    try{
      let next={...base,cards:base.cards.map(p=>action==='auto'&&chosen.has(p.id)?prepareArrangement(p,arrangement,ordinaryCard(p)):p)};
      const cardsToMeasure=action==='auto'?next.cards.filter(p=>chosen.has(p.id)&&!p.object&&!p.folder&&lookup.has(p.cardId)&&lookup.get(p.cardId)?.source?.type!=='pdf'):[];
      for(let i=0;i<cardsToMeasure.length;i+=8){
        await Promise.all(cardsToMeasure.slice(i,i+8).map(async p=>{
          const card=lookup.get(p.cardId)!,rendered=visiblePreviews.get(p.id),cached=cache.current.get(card.path),html=rendered?.innerHTML??(cached?.revision===card.revision?cached.html:preview((await window.door.request<Card>({kind:'card',path:card.path})).body,card.path));
          const node=document.createElement('article');node.className='board-card auto-height';node.style.cssText='position:relative;flex:none;width:'+p.width+'px;height:auto';const content=document.createElement('div');content.className='prose card-preview';content.innerHTML=html;node.append(content);host.append(node);
          await Promise.all([...content.querySelectorAll('img')].map(image=>image.decode().catch(()=>undefined)));
          await document.fonts.ready;measured.set(p.id,node.offsetHeight);node.remove();
        }));
        if(!imageImportLive.current)return;
        await new Promise<void>(resolve=>setTimeout(resolve,0));
      }
      next={...next,cards:next.cards.map(p=>measured.has(p.id)?{...p,height:measured.get(p.id)!}:p)};
      if(action==='auto'&&arrangement.collapseLong)next={...next,cards:next.cards.map(p=>chosen.has(p.id)&&!p.object&&!p.folder&&(measured.get(p.id)??heightOf(p))>arrangement.collapseHeight?{...p,collapsed:true}:p)};
      const zoom=navigation.current?.current.zoom??view.zoom;
      for(const p of next.cards){
        if(!chosen.has(p.id))continue;const original=placements.get(p.id)!;
        // Measure the displayed boundary; collapsed titles can exceed the fallback height.
        const rect=p.width===original.width&&!!p.collapsed===!!original.collapsed?renderedNodes.get(p.id)?.getBoundingClientRect():undefined;
        const height=p.collapsed&&!original.collapsed?placementHeight(p):(!p.collapsed&&measured.get(p.id))||(rect?.height??0)/zoom||heightOf(original);
        const width=(rect?.width??0)/zoom||(p.object?.type==='text'?widthOf(p):!p.collapsed&&lookup.get(p.cardId)?.source?.type==='pdf'?measuredHeights[heightKey(original)]?.width??p.width:p.width);
        boxes.set(p.id,{x:p.x,y:p.y,width,height});
      }
      save(arrangeBoard(next,ids,action,boxes,arrangement),action==='auto'?'Automatically arrange selection':'Arrange selection',base);
    }catch(error){if(imageImportLive.current)setObjectError(String(error));}finally{host.remove();if(imageImportLive.current)setArranging(false);}
  }
  function movedBoard(g: Gesture, x: number, y: number): Board {
    const dx = (x - g.x) / g.camera.zoom, dy = (y - g.y) / g.camera.zoom;
    return { ...g.board, cards: g.board.cards.map(p => !g.ids.includes(p.id) ? p : g.type === 'move' ?
      { ...p, x: p.x + dx, y: p.y + dy } : { ...p, width: Math.max(p.object?.type==='image'?40:lookup.get(p.cardId)?.source?.type==='pdf'?120:200, p.width + dx), height: p.collapsed?p.height:Math.max(120, g.resizeHeight! + dy) }) };
  }
  function move(e: Pick<globalThis.PointerEvent, 'clientX' | 'clientY' | 'pointerId'>) {
    const g = gesture.current; if (!g || g.pointerId !== e.pointerId) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    g.moved ||= Math.abs(dx) + Math.abs(dy) > 3;
    if (g.type === 'pan') navigation.current!.set({ ...g.camera, x: g.camera.x + dx, y: g.camera.y + dy });
    else if (g.type === 'select') { if (g.moved) selectRegion(g, e.clientX, e.clientY); }
    else if(g.moved) {
      dragPoint.current = { x: e.clientX, y: e.clientY };
      if (dragFrame.current === null) dragFrame.current = viewport.current!.ownerDocument.defaultView!.requestAnimationFrame(() => {
        dragFrame.current = null;
        if (gesture.current === g) {
          if(g.type==='move'){
            const point=dragPoint.current;
            const drag=draggedDocument(g),source=viewport.current?.querySelector<HTMLElement>('[data-placement="'+g.ids[0]+'"]');
            if(drag&&source){
              previewDocumentDrop(drag,point.x,point.y,source);
              const r=viewport.current!.getBoundingClientRect(),outside=r.width>0&&r.height>0&&(point.x<r.left||point.x>r.right||point.y<r.top||point.y>r.bottom);
              if(outside&&!externalPhantom.current)externalPhantom.current=selectionPhantom(g);
              if(externalPhantom.current){const offset=drag.selection!.offset;externalPhantom.current.style.visibility=outside?'visible':'hidden';externalPhantom.current.style.left=point.x-offset.x*g.camera.zoom+'px';externalPhantom.current.style.top=point.y-offset.y*g.camera.zoom+'px';}
            }
            previewMove(g,point.x,point.y);
          }else setWorking(movedBoard(g,dragPoint.current.x,dragPoint.current.y));
        }
      });
    }
  }
  function end(e: Pick<globalThis.PointerEvent, 'clientX' | 'clientY' | 'pointerId' | 'altKey'>) {
    const g = gesture.current; if (!g || g.pointerId !== e.pointerId) return;
    const moved = g.moved || Math.abs(e.clientX - g.x) + Math.abs(e.clientY - g.y) > 3;
    if (g.type === 'pan') {
      navigation.current!.set({ ...g.camera, x: g.camera.x + e.clientX - g.x, y: g.camera.y + e.clientY - g.y });
    } else if (g.type === 'select') {
      if (moved) selectRegion(g, e.clientX, e.clientY); else if (!g.additive) {setSelected([]);setSelectedEdges([]);}
    } else if (moved) {
      suppressClick.current=true;setTimeout(()=>{suppressClick.current=false;},0);
      // The last pointer event may arrive before React renders the last move.
      const next=movedBoard(g,e.clientX,e.clientY);
      if(g.type==='move')next.cards=[...next.cards.filter(p=>!g.ids.includes(p.id)),...next.cards.filter(p=>g.ids.includes(p.id))];
      const drag=draggedDocument(g),source=viewport.current?.querySelector<HTMLElement>('[data-placement="'+g.ids[0]+'"]'),r=viewport.current!.getBoundingClientRect();
      const dropped=drag&&dropDocumentAt({...drag,copy:e.altKey},e.clientX,e.clientY,source??undefined),inside=!r.width||!r.height||e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom;
      if(!dropped&&(inside||g.type==='resize'))save(next, g.type === 'move' ? ui.history.moveCards : ui.history.resizeCard, g.board);
    }
    cancel();
    if (viewport.current!.hasPointerCapture(e.pointerId)) viewport.current!.releasePointerCapture(e.pointerId);
    if(g.type==='pan'&&g.button===2&&!moved)openCanvasMenu(e.clientX,e.clientY);
    if(!moved&&g.frameTitle){setSelected([g.frameTitle]);setEditingObject(g.frameTitle);}
    if(!moved&&g.editOnClick){
      const {id,focus}=g.editOnClick,placement=current.cards.find(p=>p.id===id),card=placement&&lookup.get(placement.cardId);
      if(card){
        if(card.source){onOpenCard?.(card.id,'popup');return;}
        if(placement.collapsed)toggleCollapsed(placement);
        setSelected([id]);setEditingPlacement(id);setFocusPoint(focus);onOpen(card.path);
      }
    }
  }
  function cancel() {
    const g=gesture.current;if(g?.type==='move'&&g.moved)previewMove(g,g.x,g.y);
    clearDocumentDrop();externalPhantom.current?.remove();externalPhantom.current=null;gesture.current = null; setDragged([]); setWorking(pendingSave.current);
    if (dragFrame.current !== null) {
      viewport.current!.ownerDocument.defaultView!.cancelAnimationFrame(dragFrame.current); dragFrame.current = null;
    }
    if (viewport.current) delete viewport.current.dataset.panning;
    if (selectionBox.current) selectionBox.current.style.display = 'none';
  }
  function save(next: Board, label: string, base = current) {
    // Keep the latest local layout until its own save settles, even if earlier saves reply mid-drag.
    pendingSave.current = next; setWorking(next);
    const settled = () => {
      if (pendingSave.current !== next) return;
      pendingSave.current = null;
      if (!gesture.current) setWorking(null);
    };
    void Promise.resolve(onSave(next, label, base)).then(settled, settled);
  }
  function selectEdges(ids:string[],add:boolean,toggle=false){
    if(!add)setSelected([]);
    setSelectedEdges(previous=>!add?ids:toggle?previous.includes(ids[0])?previous.filter(id=>!ids.includes(id)):[...previous,...ids]:[...new Set([...previous,...ids])]);
    viewport.current?.focus({preventScroll:true});
  }
  async function deleteSelection(placements=selected,edges=selectedEdges){
    if(deleting.current||gesture.current)return;
    if(onDelete){
      deleting.current=true;
      try{if(await onDelete(current,placements,edges)){setSelected([]);setSelectedEdges([]);}}
      catch{ /* Session reports save errors without losing the selection. */ }
      finally{deleting.current=false;}
    }else if(edges.length){
      save({...current,edges:current.edges.filter(e=>!edges.includes(e.id))},ui.history.deleteEdges);setSelectedEdges([]);
    }
  }
  function removeReference(p:Placement){
    save({...current,cards:current.cards.filter(c=>c.id!==p.id),edges:current.edges.filter(e=>e.from!==p.id&&e.to!==p.id)},ui.history.removePlacement);
    setSelected(ids=>ids.filter(id=>id!==p.id));
  }
  function toggleCollapsed(p:Placement) {
    if(!p.collapsed)onFinish?.();
    save({...current,cards:current.cards.map(card=>card.id===p.id?{...card,height:expandedHeight(p),collapsed:!p.collapsed}:card)},p.collapsed?ui.history.expandCard:ui.history.collapseCard);
  }
  function setPdf(id:string,settings:NonNullable<Placement['pdf']>){
    const base=pendingSave.current??latest.current.board;
    save({...base,cards:base.cards.map(p=>p.id===id?{...p,pdf:{...p.pdf,...settings}}:p)},'Change PDF preview',base);
  }
  function copyStyle(ids=selected,lines=selectedEdges){onFinish?.();void onCopyStyle?.(pendingSave.current??latest.current.board,ids,lines).catch(error=>setObjectError(String(error)));}
  function pasteStyle(ids=selected,lines=selectedEdges){onFinish?.();void onPasteStyle?.(pendingSave.current??latest.current.board,ids,lines).catch(error=>setObjectError(String(error)));}
  function styleShortcut(event:KeyboardEvent){
    if(onCopyStyle&&matchesBinding(event,'copyStyle',keybindings,window.door.platform)){event.preventDefault();event.stopPropagation();if(!event.repeat)copyStyle();return true;}
    if(onPasteStyle&&matchesBinding(event,'pasteStyle',keybindings,window.door.platform)){event.preventDefault();event.stopPropagation();if(!event.repeat)pasteStyle();return true;}
    return false;
  }
  const styleActions=(ids=selected,lines=selectedEdges)=>[
    ...(onCopyStyle?[{label:ui.style.copy,icon:'copy' as const,hint:binding('copyStyle',keybindings).replace('Mod-',window.door.platform==='darwin'?'⌘ ':'Ctrl ').replace('Shift-','⇧ '),disabled:ids.length+lines.length!==1,run:()=>copyStyle(ids,lines)}]:[]),
    ...(onPasteStyle?[{label:ui.style.paste,icon:'art' as const,hint:binding('pasteStyle',keybindings).replace('Mod-',window.door.platform==='darwin'?'⌘ ':'Ctrl ').replace('Shift-','⇧ '),disabled:!hasCopiedStyle,run:()=>pasteStyle(ids,lines)}]:[]),
  ];
  function openMenu(p:Placement,anchor:HTMLElement,x:number,y:number) {
    const styles=styleActions(selected.includes(p.id)?selected:[p.id],selected.includes(p.id)?selectedEdges:[]);
    const textIds=current.cards.filter(item=>selected.includes(item.id)&&item.object?.type==='text').map(item=>item.id);
    if(onConvertTopics&&selected.includes(p.id)&&selected.length>1&&textIds.length){setMenu({anchor,label:topicText.selection,x,y,actions:[...styles,{label:topicText.convertMany(textIds.length),icon:'note',run:()=>{void convertTopics(textIds);}},{label:ui.history.deleteSelection,icon:'trash',danger:true,run:()=>{void deleteSelection();}}]});return;}
    if(lookup.get(p.cardId)?.source?.type==='pdf'){
      setMenu({anchor,placementId:p.id,label:readingText.pdfActions,x,y,actions:[
        {label:readingText.expandPdf,checked:!!p.pdf?.expanded,checkType:'checkbox',run:()=>setPdf(p.id,{expanded:!p.pdf?.expanded})},
        {label:readingText.showNotes,checked:p.pdf?.notes!==false,checkType:'checkbox',run:()=>setPdf(p.id,{notes:p.pdf?.notes===false})},
        {label:p.collapsed?tooltips.whiteboard.expandCard:tooltips.whiteboard.collapseCard,icon:p.collapsed?'down':'chevronUp',run:()=>toggleCollapsed(p)},
        ...(onOpenCard?[{label:ui.common.openInPopup,icon:'popup' as const,run:()=>onOpenCard(p.cardId,'popup')},{label:ui.common.openInNewTab,icon:'window' as const,run:()=>onOpenCard(p.cardId,'new')}]:[]),
        ...styles,
        ...(parent(lookup.get(p.cardId)!.path)!==portable(board.folder)?[{label:ui.whiteboard.removeReference,separatorBefore:true,run:()=>removeReference(p)}]:[]),
        ...(onDelete?[{label:ui.card.delete,icon:'trash' as const,danger:true,separatorBefore:true,run:()=>{void deleteSelection([p.id],[]);}}]:[])
      ]});return;
    }
    if(p.object){setMenu({anchor,placementId:p.id,label:readingText.objectActions,x,y,actions:[...styles,...(p.object.type==='frame'?[{label:ui.whiteboard.renameFrame,icon:'edit' as const,hint:ui.whiteboard.renameFrameHint,run:()=>setEditingObject(p.id)},...(onStyle?[{label:tooltips.edges.showStyle,icon:'art' as const,run:onStyle}]:[])]:[]),...(p.object.type==='text'?[{label:topicText.edit,icon:'edit' as const,run:()=>editText(p.id)},{label:topicText.child,hint:topicText.childKey,icon:'branch' as const,run:()=>addRelatedTopic(p.id,'child')},{label:topicText.sibling,hint:topicText.siblingKey,icon:'plus' as const,run:()=>addRelatedTopic(p.id,'sibling')},...(onConvertTopics?[{label:topicText.convert,icon:'note' as const,separatorBefore:true,run:()=>{void convertTopics([p.id]);}}]:[])]:[]),{label:readingText.duplicate,icon:'copy',run:()=>save({...current,cards:[...current.cards,{...p,id:crypto.randomUUID(),x:p.x+24,y:p.y+24}]},'Duplicate object')},{label:readingText.delete,icon:'trash',danger:true,run:()=>{void deleteSelection([p.id],[]);}}]});return;}
    setMenu({anchor,placementId:p.id,label:p.folder?ui.whiteboard.whiteboardActions:ui.whiteboard.cardActions,x,y,actions:p.folder?
      [...styles,{label:shelfCards.has(p.folder!)?ui.folders.openBookshelf:ui.whiteboard.openWhiteboard,icon:shelfCards.has(p.folder!)?'book':'map',run:()=>onOpenFolder?.(p.folder!)},{label:ui.common.openInNewTab,icon:'external',run:()=>onOpenFolder?.(p.folder!,'new')},{label:ui.common.openInAnotherTabGroup,icon:'splitRight',run:()=>onOpenFolder?.(p.folder!,'other')},...(onDelete?[{label:boardLookup.get(p.folder!)?.bookshelf?ui.folders.deleteFolder:ui.whiteboard.delete,icon:'trash' as const,danger:true,separatorBefore:true,run:()=>{void deleteSelection([p.id],[]);}}]:[])]:
      [...styles,...(lookup.has(p.cardId)&&addTagActions?[{label:ui.tags.add,icon:'tag' as const,submenu:addTagActions(lookup.get(p.cardId)!)}]:[]),...(lookup.has(p.cardId)&&onOpenCard?[{label:ui.common.openInPopup,icon:'popup' as const,run:()=>onOpenCard(p.cardId,'popup')},{label:ui.common.openInSameTab,icon:'external' as const,run:()=>onOpenCard(p.cardId,'same')},{label:ui.common.openInNewTab,icon:'window' as const,run:()=>onOpenCard(p.cardId,'new')},{label:ui.common.openInAnotherTabGroup,icon:'splitRight' as const,run:()=>onOpenCard(p.cardId,'other')}]:[]),{label:ui.whiteboard.autoHeight,separatorBefore:!!onOpenCard,checked:autoHeight(p),checkType:'checkbox',run:()=>{
        save({...current,cards:current.cards.map(card=>card.id===p.id?{...card,autoHeight:!autoHeight(p),height:expandedHeight(p)}:card)},autoHeight(p)?ui.history.useFixedCardHeight:ui.history.useAutoCardHeight);
      }},...(!lookup.has(p.cardId)||parent(lookup.get(p.cardId)!.path)!==portable(board.folder)?[{label:ui.whiteboard.removeReference,danger:true,run:()=>removeReference(p)}]:[]),
      ...(lookup.has(p.cardId)&&onDelete?[{label:ui.card.delete,icon:'trash' as const,danger:true,separatorBefore:true,run:()=>{void deleteSelection([p.id],[]);}}]:[])]});
  }
  function openCanvasMenu(clientX:number,clientY:number) {
    const element=viewport.current!,nav=navigation.current!;nav.flush();
    const rect=element.getBoundingClientRect(),x=(clientX-rect.left-nav.current.x)/nav.current.zoom,y=(clientY-rect.top-nav.current.y)/nav.current.zoom;
    onFinish?.();
    setMenu({label:ui.whiteboard.canvasActions,x:clientX,y:clientY,actions:[
      {label:ui.common.newCard,icon:'note',run:()=>onCreate(x,y)},
      {label:ui.common.newWhiteboard,icon:'map',run:()=>onCreateBoard?.(x,y,'whiteboard')},
      {label:ui.folders.newBookshelf,icon:'book',run:()=>onCreateBoard?.(x,y,'bookshelf')},
      {label:topicText.new,icon:'text',run:()=>addTopic(x,y)},
      {label:ui.whiteboard.newFrame,icon:'frame',run:()=>{
        const id=crypto.randomUUID(),base=pendingSave.current??current;
        save({...base,cards:[...base.cards,{id,cardId:'',x,y,width:680,height:420,object:{type:'frame',title:ui.whiteboard.frame}}]},ui.whiteboard.newFrame,base);
        setSelected([id]);setSelectedEdges([]);setEditingObject(id);
      }},
      ...(onAttachPdf?[{label:readingText.attachPdf,icon:'file' as const,run:()=>{void onAttachPdf(undefined,x,y).catch(error=>setObjectError(String(error)));}}]:[]),
      {label:readingText.imageOrFigure,icon:'image',run:()=>addImagePlaceholder(x,y)},
      ...(onPlaceReference?[{label:ui.references.add,icon:'link' as const,run:()=>{setReferenceError('');setReference({x,y,screenX:clientX,screenY:clientY});}}]:[]),
    ]});
  }
  function addTopic(x:number,y:number,from?:string,side:AnchorSide='right',edited?:Placement,rightAnchor?:number) {
    const base=pendingSave.current??latest.current.board;
    const id=crypto.randomUUID(),topic:Placement={id,cardId:'',x:from&&side==='left'?(rightAnchor??x)-240:x,y,width:240,height:80,autoHeight:false,object:{type:'text',text:'',shape:'none',...textDefaults}};
    const edge:Edge|undefined=from?{id:crypto.randomUUID(),kind:'branch',from,to:id,fromSide:side,toSide:side==='right'?'left':side==='left'?'right':side==='top'?'bottom':'top',fromArrowhead:'none',toArrowhead:'arrow',...edgeDefaults}:undefined;
    textOrigin.current={id,x:topic.x,width:topic.width,left:!!from&&side==='left'};setTextReplacement(undefined);
    onFinish?.();save({...base,cards:[...base.cards.map(p=>p.id===edited?.id?edited:p),topic],edges:edge?[...base.edges,edge]:base.edges},'Create text',base);setSelected([id]);setSelectedEdges([]);setEditingObject(id);
  }
  function addRelatedTopic(id:string,mode:'child'|'sibling',object?:Placement['object']) {
    const base=pendingSave.current??latest.current.board,original=base.cards.find(p=>p.id===id);if(!original)return;
    const selected=object?editedText(original,object):original;
    const incoming=base.edges.find(e=>e.kind==='branch'&&e.to===id),parent=mode==='sibling'?incoming:undefined,source=parent?base.cards.find(p=>p.id===parent.from)!:selected;
    const from=mode==='child'?source.id:parent?.from,side=parent?.fromSide??(incoming?.toSide?opposite[incoming.toSide]:incoming?.fromSide)??'right',vertical=side==='top'||side==='bottom';
    // A quick key can arrive before ResizeObserver records the edited text's new size.
    const sizes=new Map([...world.current!.querySelectorAll<HTMLElement>('[data-placement]')].map(node=>[node.dataset.placement,{width:node.offsetWidth,height:node.offsetHeight}]));
    const width=(p:Placement)=>sizes.get(p.id)?.width||widthOf(p),height=(p:Placement)=>sizes.get(p.id)?.height||heightOf(p);
    let x=from?(side==='left'?source.x-330:side==='right'?source.x+width(source)+90:source.x):selected.x;
    let y=from?(side==='top'?source.y-120:side==='bottom'?source.y+height(source)+90:source.y+height(source)/2-14):selected.y+height(selected)+32;
    const siblingIds=new Set(from?base.edges.filter(e=>e.kind==='branch'&&e.from===from).map(e=>e.to):[id]),siblings=base.cards.filter(p=>siblingIds.has(p.id));
    if(siblings.length){if(vertical)x=Math.max(x,...siblings.map(p=>p.x+width(p)+48));else y=Math.max(y,...siblings.map(p=>p.y+height(p)+32));}
    // Place only the new topic; existing manual positions remain untouched.
    const blockers=base.cards.filter(p=>x<p.x+width(p)+16&&x+240>p.x-16).sort((a,b)=>a.y-b.y);
    for(const p of blockers)if(y<p.y+height(p)+16&&y+28>p.y-16)y=p.y+height(p)+32;
    addTopic(x,y,from,side,object?selected:undefined,side==='left'?x+240:undefined);
  }
  function textNode(id:string){return [...world.current!.querySelectorAll<HTMLElement>('[data-placement]')].find(node=>node.dataset.placement===id);}
  function textWidth(p:Placement){const node=textNode(p.id);return (node?.getBoundingClientRect().width??0)/(navigation.current?.current.zoom??1)||node?.offsetWidth||widthOf(p);}
  function editText(id:string,replacement?:string){
    const p=(pendingSave.current??latest.current.board).cards.find(p=>p.id===id);if(p?.object?.type!=='text')return;
    textOrigin.current={id,x:p.x,width:textWidth(p),left:branchEnds.get(id)==='right'};
    setTextReplacement(replacement);setEditingObject(id);
  }
  function editedText(p:Placement,object:Placement['object']){
    const origin=textOrigin.current,width=textWidth(p);
    return {...p,object,x:origin?.id===p.id&&origin.left?origin.x+origin.width-width:p.x};
  }
  function finishTextEdit(focus=false){textOrigin.current=undefined;setObjectPreview(undefined);setEditingObject('');if(focus)viewport.current?.focus({preventScroll:true});}
  function previewObject(p:Placement,width?:number){
    if(width===undefined){setObjectPreview(previous=>previous?.id===p.id?undefined:previous);return;}
    if(p.object?.type==='text')width=textWidth(p);
    const origin=textOrigin.current,x=origin?.id===p.id&&origin.left?origin.x+origin.width-width:undefined;
    setObjectPreview(previous=>previous?.id===p.id&&previous.width===width&&previous.x===x?previous:{id:p.id,width,x});
  }
  function navigateText(id:string,direction:TextNavigation,object?:Placement['object']){
    const base=pendingSave.current??latest.current.board,target=textNeighbor(base,id,direction);
    if(object){const previous=base.cards.find(p=>p.id===id),next=previous&&editedText(previous,object);if(next&&JSON.stringify(next)!==JSON.stringify(previous))save({...base,cards:base.cards.map(p=>p.id===id?next:p)},'Edit whiteboard object',base);}
    finishTextEdit();setSelectedEdges([]);if(target)setSelected([target]);
    const element=viewport.current!,nav=navigation.current!,p=base.cards.find(p=>p.id===target);nav.flush();
    if(p&&element.clientWidth>0&&element.clientHeight>0){const camera=nav.current,left=p.x*camera.zoom+camera.x,top=p.y*camera.zoom+camera.y,right=left+widthOf(p)*camera.zoom,bottom=top+heightOf(p)*camera.zoom,dx=left<24?24-left:right>element.clientWidth-24?element.clientWidth-24-right:0,dy=top<24?24-top:bottom>element.clientHeight-24?element.clientHeight-24-bottom:0;if(dx||dy){nav.set({...camera,x:camera.x+dx,y:camera.y+dy});nav.flush();}}
    element.focus({preventScroll:true});
  }
  async function convertTopics(ids:string[]) {
    if(!onConvertTopics)return;setObjectError('');
    try{const cards=await onConvertTopics(pendingSave.current??latest.current.board,ids);setEditingObject('');setSelected(ids);if(cards.length===1)onOpen(cards[0].path);}catch(error){setObjectError(String(error));}
  }
  function imagePosition(clientX?:number,clientY?:number) {
    const element=viewport.current!,nav=navigation.current!;nav.flush();
    const rect=element.getBoundingClientRect(),camera=nav.current;
    return {x:((clientX??rect.left+rect.width/2)-rect.left-camera.x)/camera.zoom,y:((clientY??rect.top+rect.height/2)-rect.top-camera.y)/camera.zoom};
  }
  function addImagePlaceholder(x:number,y:number){
    const base=pendingSave.current??latest.current.board,id=crypto.randomUUID();
    save({...base,cards:[...base.cards,{id,cardId:'',x,y,width:340,height:80,autoHeight:false,object:{type:'image',html:imageHtml({kind:'placeholder'})}}]},'Add image object',base);setSelected([id]);setSelectedEdges([]);viewport.current?.focus({preventScroll:true});
  }
  async function addImages(files:File[],position:{x:number;y:number},url?:string) {
    setObjectError('');const additions:Placement[]=[];
    try {
      for(const source of files.length?files:[url!]) {
        const image=typeof source==='string'?await window.door.importImageLink(board.path,source):await window.door.importImage(board.path,source.name,source.type,new Uint8Array(await source.arrayBuffer()));
        if(!imageImportLive.current)return;
        additions.push({id:crypto.randomUUID(),cardId:'',x:position.x+additions.length*360,y:position.y,width:340,height:280,autoHeight:false,object:{type:'image',html:imageHtml({kind:'single',...image,width:'340px',alignment:'left'})}});
      }
    } catch(error) {if(imageImportLive.current)setObjectError(String(error));}
    if(additions.length&&imageImportLive.current){const base=pendingSave.current??latest.current.board;save({...base,cards:[...base.cards,...additions]},'Add image object',base);setSelected(additions.map(p=>p.id));setSelectedEdges([]);viewport.current?.focus({preventScroll:true});}
  }
  function acceptsImage(target:EventTarget|null) {
    return enabled&&target instanceof Node&&!!viewport.current?.contains(target)&&!editable(target)&&!(target as HTMLElement).closest('.card-editor,[role="dialog"]');
  }
  function fit() {
    const nav = navigation.current, element = viewport.current;
    if (!nav || !element) return;
    const cards = latest.current.board.cards;
    if (!cards.length) { nav.set({ x: 20, y: 20, zoom: 1 }); return; }
    const left = Math.min(...cards.map(p => p.x)), top = Math.min(...cards.map(p => p.y));
    const width = Math.max(1, Math.max(...cards.map(p => p.x + widthOf(p))) - left);
    const height = Math.max(1, Math.max(...cards.map(p => p.y + latest.current.heightOf(p))) - top);
    const zoom = Math.min(1.6, Math.max(MIN_ZOOM, Math.min((element.clientWidth - 120) / width, (element.clientHeight - 120) / height)));
    nav.flush(); nav.set({ zoom, x: element.clientWidth / 2 - (left + width / 2) * zoom, y: element.clientHeight / 2 - (top + height / 2) * zoom });
  }
  // Measure unknown auto-height cards above the viewport before deciding to cull them.
  // ponytail: cold opens measure that column once; persist a size cache if much larger boards need it.
  const simpleDetail=view.zoom<.08;
  const sceneEntries=useMemo(()=>new WeakMap<Placement,SceneEntry>(),[cards,boards,measuredHeights,objectPreview,theme,simpleDetail]);
  // Frames stay hollow at every zoom. Exclude them from bitmap capture and overlap promotion.
  const scene=useMemo(()=>current.cards.filter(p=>p.object?.type!=='frame').map(p=>{const cached=sceneEntries.get(p);if(cached)return cached;const entry={id:p.id,simple:simpleDetail&&(p.object?.type==='text'||!!p.folder||!p.object&&lookup.get(p.cardId)?.source?.type!=='pdf'&&!autoHeight(p)),measured:!naturalHeight(p)||!!measuredHeight(p)||!!p.collapsed,x:xOf(p),y:p.y,width:!p.collapsed&&lookup.get(p.cardId)?.source?.type==='pdf'?measuredHeights[heightKey(p)]?.width??p.width:widthOf(p),height:heightOf(p),placement:p,fill:p.object||p.folder?p.fillColor:cardFill(lookup.get(p.cardId),p),title:p.object?.type==='text'?p.object.text:p.folder?boardLookup.get(p.folder)?.name??p.folder:lookup.get(p.cardId)?.title??lookup.get(p.cardId)?.name??'',revision:theme+':'+JSON.stringify({...p,x:undefined,y:undefined,pdf:p.pdf?.expanded?{...p.pdf,page:undefined}:p.pdf})+':'+(lookup.get(p.cardId)?.revision??'')+':'+(p.folder?boardLookup.get(p.folder)?.revision:'')+':'+widthOf(p)+':'+heightOf(p)} satisfies SceneEntry;sceneEntries.set(p,entry);return entry;}),[current,sceneEntries]);
  const placementsOrder=useMemo(()=>new Map(current.cards.map((p,i)=>[p.id,i])),[current.cards]);
  const sceneIndex=useMemo(()=>new SceneIndex(scene),[scene]);
  // Hollow frames participate in edge geometry even though they have no bitmap.
  const geometryCache=useMemo(()=>new WeakMap<Placement,Placement>(),[sceneEntries]);
  const geometries=useMemo(()=>current.cards.map(p=>{
    if(p.object?.type==='frame')return p;
    let value=geometryCache.get(p);
    if(!value){value=geometryCard(p);geometryCache.set(p,value);}
    return value;
  }),[current.cards,geometryCache]);
  const retainedEdges=useMemo(()=>sceneEdges(current.edges,geometries,geometryHeight,measurementKey),[scene]);
  const connectors=useMemo(()=>connectorScene(geometries,geometryHeight),[geometries,scene]);
  const retainedView=sceneViewport(view,size.width,size.height,160),density=viewportPreviewDensity(view.zoom,window.devicePixelRatio||1,size.width,size.height);
  const live=useMemo(()=>{if(!surface)return new Set<string>();const wanted=sceneIndex.query(retainedView).filter(p=>lookup.get(p.placement.cardId)?.source?.type==='pdf'||view.zoom>=.35||surface.failed.has(p.id)).map(p=>p.id);return overlappingLive(sceneIndex,[...wanted,...selected,...dragged,hovered,editingObject,active?.id??''].filter(Boolean));},[sceneIndex,view,size,selected,dragged,hovered,editingObject,active?.id,surface,previewVersion]);
  useEffect(()=>{if(!surface)return;const root=world.current!;const refresh=()=>{const next=new Set<string>(),viewportBox=viewport.current!.getBoundingClientRect();for(const node of root.querySelectorAll<HTMLElement>('[data-placement]:not([data-retained-preparing])')){const entry=scene.find(p=>p.id===node.dataset.placement);if(!entry||node.querySelector('[data-ready="false"]')||[...node.querySelectorAll('img')].some(image=>!image.complete))continue;const pages=[...node.querySelectorAll<HTMLElement>('.pdf-page')].filter(page=>{const r=page.getBoundingClientRect();return r.left<viewportBox.right&&r.right>viewportBox.left&&r.top<viewportBox.bottom&&r.bottom>viewportBox.top;});if(pages.some(page=>!page.querySelector('canvas[data-pdf-painted="true"]')||(navigation.current?.current.zoom??1)>=.4&&!page.querySelector('.textLayer[data-pdf-text-ready="true"]')))continue;next.add(entry.id+':'+entry.revision);}setReadyLive(previous=>previous.size===next.size&&[...next].every(key=>previous.has(key))?previous:next);};const observer=new window.MutationObserver(refresh);observer.observe(root,{subtree:true,childList:true,attributes:true,attributeFilter:['data-ready','data-pdf-painted','data-pdf-text-ready']});root.addEventListener('load',refresh,true);refresh();return()=>{observer.disconnect();root.removeEventListener('load',refresh,true);};},[surface,scene,live]);
  const waiting=surface?scene.filter(p=>live.has(p.id)&&surface.available(p,density)&&!readyLive.has(p.id+':'+p.revision)).map(p=>p.id):[];
  const warming=useMemo(()=>overlappingLive(sceneIndex,waiting),[sceneIndex,waiting.join('|')]);
  const drawnLive=useMemo(()=>new Set([...live].filter(id=>!warming.has(id))),[live,warming]);
  useEffect(()=>{if(!surface)return;const invalidate=(event:Event)=>{const id=(event as CustomEvent<string>).detail;for(const entry of surface.entries)if(entry.placement.cardId===id)surface.retry(entry);surface.schedule();setPreviewVersion(v=>v+1);};window.addEventListener(BOARD_PREVIEW_INVALIDATED,invalidate);return()=>window.removeEventListener(BOARD_PREVIEW_INVALIDATED,invalidate);},[surface]);
  const liveEdges=useMemo(()=>new Set([...selectedEdges,hoveredEdge,...current.edges.filter(e=>dragged.includes(e.from)||dragged.includes(e.to)).map(e=>e.id)].filter(Boolean)),[selectedEdges,hoveredEdge,dragged,current.edges]);
  const candidates=surface?sceneIndex.query(retainedView).filter(p=>!live.has(p.id)&&!surface.has(p,density)):[];
  useLayoutEffect(()=>{if(surface)surface.pendingPreviews=candidates.length;},[surface,candidates.length]);
  const nextBatch=(candidates[0]?.simple?candidates.filter(p=>p.simple).slice(0,128):candidates.slice(0,8)).map(p=>p.id),batchKey=nextBatch.join('|');
  const [batch,setBatch]=useState<string[]>([]);
  useEffect(()=>{if(!surface){if(batch.length)setBatch([]);return;}const frame=window.requestAnimationFrame(()=>setBatch(previous=>previous.join('|')===batchKey?previous:nextBatch));return()=>window.cancelAnimationFrame(frame);},[surface,batchKey]);
  const preparing=surface?batch.flatMap(id=>{const entry=scene.find(p=>p.id===id);return entry&&!live.has(id)&&!surface.has(entry,density)?[entry]:[];}):[];
  const preparingIds=new Set(preparing.map(p=>p.id));
  useLayoutEffect(()=>{surface?.refreshTheme(theme);surface?.setScene(scene,retainedEdges,drawnLive,liveEdges);},[surface,scene,retainedEdges,drawnLive,liveEdges,theme]);
  const preparationKey=preparing.map(p=>p.id+':'+p.revision).join('|');
  useEffect(()=>{if(!surface||!preparing.length)return;let cancelled=false,timer:ReturnType<typeof setTimeout>;const capture=async()=>{let changed=false,yielded=performance.now();for(const entry of preparing){if(cancelled)break;const node=[...world.current!.querySelectorAll<HTMLElement>('[data-placement]')].find(node=>node.dataset.placement===entry.id);if(node&&await surface.capture(entry,node,density))changed=true;if(performance.now()-yielded>6){await new Promise(resolve=>setTimeout(resolve,0));yielded=performance.now();}}if(changed)setPreviewVersion(v=>v+1);else if(!cancelled)timer=setTimeout(()=>{void capture();},150);};timer=setTimeout(()=>{void capture();},30);return()=>{cancelled=true;clearTimeout(timer);};},[surface,preparationKey,density,contentVersion]);
  useEffect(()=>{
    if(!surface)return;let cancelled=false,timer:ReturnType<typeof setTimeout>;
    const capture=async()=>{let changed=false,pending=false;
      for(const node of world.current!.querySelectorAll<HTMLElement>('[data-placement]:not([data-retained-preparing])')){
        const entry=scene.find(p=>p.id===node.dataset.placement);if(!entry||!live.has(entry.id)||lookup.get(entry.placement.cardId)?.source?.type==='pdf'||!node.querySelector('img')||surface.hasThumbnail(entry))continue;
        if(cancelled)return;if(await surface.capture(entry,node,density,true))changed=true;else pending=true;
        await new Promise(resolve=>setTimeout(resolve,0));
      }
      if(changed)setPreviewVersion(v=>v+1);if(pending&&!cancelled)timer=setTimeout(()=>{void capture();},180);
    };
    timer=setTimeout(()=>{void capture();},180);return()=>{cancelled=true;clearTimeout(timer);};
  },[surface,scene,live,readyLive,contentVersion,density]);
  const visible = surface?current.cards.filter(p=>p.object?.type==='frame'?editingObject===p.id||dragged.includes(p.id)||isVisible(p,view,size.width,size.height):live.has(p.id)||preparingIds.has(p.id)):current.cards.filter(p => p.id === editingObject || p.id === active?.id || gesture.current?.ids.includes(p.id) || isVisible({...p,x:xOf(p),width:widthOf(p)}, view, size.width, size.height, Math.max(size.width, size.height), naturalHeight(p)&&!p.collapsed&&measuredHeight(p)===undefined?Infinity:heightOf(p)));
  const measuredIds=visible.filter(p=>p.collapsed||naturalHeight(p)).map(p=>heightKey(p)+':'+heightSignature(p)).join(',');
  useLayoutEffect(()=>{
    const nodes=[...world.current!.querySelectorAll<HTMLElement>('.board-placement.collapsed:not([data-overview]),.board-placement.auto-height:not([data-overview])')];
    const measure=()=>setMeasuredHeights(previous=>{
      let next=previous;
      for(const node of nodes){
        if(node.querySelector('.card-preview[data-ready=false],.pdf-reader[data-ready=false]'))continue;
        const image=node.classList.contains('board-image')?node.querySelector('img'):null;if(image&&!image.complete)continue;
        const frame=node.querySelector<HTMLElement>('.board-pdf-selection'),top=frame?.offsetTop??0,pdfHeight=frame?.offsetHeight;
        const id=node.dataset.heightKey!,height=(node.classList.contains('board-image')?node.querySelector<HTMLElement>('.image-media')??node:node).offsetHeight,width=node.offsetWidth,signature=node.dataset.heightSignature!;
        const notes:BoardMeasurement['notes']={};if(node.querySelector('.sticky-note')){const box=node.getBoundingClientRect(),scale=box.width/width||1;for(const note of node.querySelectorAll<HTMLElement>('.sticky-note')){const rect=note.getBoundingClientRect();notes[note.dataset.noteId!]={x:(rect.left+rect.width/2-box.left)/scale,y:(rect.top+rect.height/2-box.top)/scale-top};}}
        if(height>0&&(height!==previous[id]?.height||width!==previous[id]?.width||signature!==previous[id]?.signature||top!==previous[id]?.top||pdfHeight!==previous[id]?.pdfHeight||JSON.stringify(notes)!==JSON.stringify(previous[id]?.notes??{}))){if(next===previous)next={...previous};next[id]={height,width,top,pdfHeight,notes,signature};}
      }
      return next;
    });
    measure();
    const observer=new ResizeObserver(measure);nodes.forEach(node=>observer.observe(node));
    return()=>observer.disconnect();
  },[measuredIds,contentVersion]);
  return <div className="board-shell">
    {objectError&&<p className="editor-image-error" role="alert">{objectError}</p>}
    <div className={"canvas"+(imageDrop?" document-drop-target":"")} data-drop-folder={board.folder} data-drop-kind="board" data-drop-name={board.name} data-navigation="obsidian" ref={viewport} tabIndex={0} aria-label={ui.whiteboard.whiteboardCanvas}
      onPaste={e=>{if(e.defaultPrevented||!acceptsImage(e.target))return;const files=imageFiles(e.clipboardData),url=files.length?undefined:imageTransferUrl(e.clipboardData);if(!files.length&&!url)return;e.preventDefault();void addImages(files,imagePosition(),url);}}
      onDragOver={e=>{if(!acceptsImage(e.target)||(e.target as HTMLElement).closest('.image-placeholder'))return;if([...e.dataTransfer.items].some(item=>item.kind==='file'&&(!item.type||item.type.startsWith('image/')||!!onAttachPdf&&item.type==='application/pdf'))||e.dataTransfer.types.includes('text/html')||e.dataTransfer.types.includes('text/uri-list')){e.preventDefault();e.dataTransfer.dropEffect='copy';setImageDrop(true);}}}
      onDragLeave={e=>{if(!(e.relatedTarget instanceof Node)||!e.currentTarget.contains(e.relatedTarget))setImageDrop(false);}}
      onDropCapture={()=>setImageDrop(false)} onDrop={e=>{setImageDrop(false);if(e.defaultPrevented||!acceptsImage(e.target))return;const pdfs=[...e.dataTransfer.files].filter(file=>file.type==='application/pdf'||/\.pdf$/i.test(file.name));if(pdfs.length&&onAttachPdf){e.preventDefault();e.stopPropagation();const point=imagePosition(e.clientX,e.clientY);void onAttachPdf(pdfs,point.x,point.y).catch(error=>setObjectError(String(error)));return;}const files=imageFiles(e.dataTransfer),url=files.length?undefined:imageTransferUrl(e.dataTransfer);if(!files.length&&!url)return;e.preventDefault();e.stopPropagation();void addImages(files,imagePosition(e.clientX,e.clientY),url);}}
      data-renderer={surface?'retained':'dom'} onPointerLeave={()=>{if(!gesture.current){clearTimeout(hoverPending.current?.timer);hoverPending.current=undefined;setHovered('');setHoveredEdge('');}}} onDragOverCapture={e=>{if(surface)promoteAt(e.clientX,e.clientY,true);}} onPointerDownCapture={capture} onContextMenu={e=>{
        e.preventDefault();
        // Mouse contextmenu fires on press on macOS and on release elsewhere. A quiet right release opens it once; a right drag only pans.
        if(!rightPress.current&&!(e.target as HTMLElement).closest('[data-placement],.edge-layer,.edge-handles,button,input'))openCanvasMenu(e.clientX,e.clientY);
      }} onKeyDown={e=>{
        if(!e.defaultPrevented&&enabled&&!editable(e.target)&&!(e.target as HTMLElement).closest('button,a,select')&&selected.length===1&&!e.metaKey&&!e.ctrlKey&&!e.altKey){
          const p=current.cards.find(p=>p.id===selected[0]);if(p){
            const composing=e.nativeEvent.isComposing||e.keyCode===229||e.key==='Process'||e.key==='Dead';
            if(p.object?.type==='frame'&&e.key==='F2'){e.preventDefault();setEditingObject(p.id);return;}
          if(p.object?.type==='text'&&(e.key==='F2'||e.key===' '||[...e.key].length===1||composing)){
              if(!composing)e.preventDefault();e.stopPropagation();if(!e.repeat)flushSync(()=>editText(p.id,e.key==='F2'||e.key===' '?undefined:composing?'':e.key));return;
            }
            if(composing)return;
            if(e.key==='Tab'&&e.shiftKey||!e.shiftKey&&['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();e.stopPropagation();navigateText(p.id,e.key==='Tab'?'parent':e.key as TextNavigation);return;}
            if(!p.folder&&(p.object?.type==='text'||!p.object)&&!e.shiftKey&&(e.key==='Tab'||e.key==='Enter')){e.preventDefault();e.stopPropagation();if(!e.repeat)addRelatedTopic(p.id,e.key==='Tab'?'child':'sibling');return;}
          }
        }
        if(e.target===e.currentTarget&&(e.key==='ContextMenu'||e.shiftKey&&e.key==='F10')){e.preventDefault();const r=e.currentTarget.getBoundingClientRect();openCanvasMenu(r.left+r.width/2,r.top+r.height/2);}
      }}
      onDoubleClick={e => {
        if(surface&&e.target===viewport.current){const hit=promoteAt(e.clientX,e.clientY,true),target=document.elementFromPoint(e.clientX,e.clientY);if(hit&&target?.closest('[data-placement]')){e.preventDefault();e.stopPropagation();target.dispatchEvent(new MouseEvent('dblclick',{bubbles:true,cancelable:true,clientX:e.clientX,clientY:e.clientY}));return;}}
        if (e.target === viewport.current) {
          const rect = viewport.current.getBoundingClientRect(), camera = navigation.current!.current;
          onCreate((e.clientX - rect.left - camera.x) / camera.zoom, (e.clientY - rect.top - camera.y) / camera.zoom);
        }
      }}>
      <div className="canvas-grid" ref={grid}/>
      <MentionLinks pointOf={mentionPoint} board={{...current,cards:geometries}} mentions={mentions} heightOf={geometryHeight} camera={()=>navigation.current?.current??view}/>
      {surface&&<RetainedCanvas surface={surface} viewport={viewport} camera={()=>navigation.current?.current??view}/> }
        {/* Measured text widths are for edge geometry; keep stored placement sizes on save. */}
        <Edges geometry={retainedEdges} connectors={connectors} onCreateTopic={addTopic} edgeDefaults={edgeDefaults} drawn={surface?liveEdges:undefined} board={{...current,cards:geometries}} mentions={mentions} heightOf={geometryHeight} camera={()=>navigation.current?.current??view} viewport={viewport} enabled={enabled}
          selectedCards={[...new Set([...selected,...(active?[active.id]:[])])]} selectedEdges={selectedEdges} onSelect={selectEdges} onSave={(next,label)=>save({...next,cards:current.cards},label)} styleActions={id=>styleActions([], [id])} onFinish={()=>onFinish?.()} onStyle={()=>onStyle?.()}/>
      <div className="board-world" ref={world}>
        {visible.map(p => {
          if(p.object?.type==='frame'){
            const object=p.object,title=object.title||ui.whiteboard.frame;
            return <article key={p.id} data-placement={p.id} className={'board-placement board-frame'+(selected.includes(p.id)?' selected':'')+(dragged.includes(p.id)?' dragging':'')}
              style={{left:p.x,top:p.y,width:p.width,height:p.height,zIndex:dragged.includes(p.id)?current.cards.length+1:0,
                borderWidth:p.strokeWidth??2,borderStyle:p.strokeStyle==='none'?'solid':p.strokeStyle??'solid',color:tintColor(p.strokeColor,'stroke'),fontSize:fontSizeCSS(object.fontSize??'s')}} onPointerDown={e=>startCard(e,p.id)}
              onContextMenu={e=>{e.preventDefault();e.stopPropagation();setSelected([p.id]);setSelectedEdges([]);openMenu(p,e.currentTarget,e.clientX,e.clientY);}}>
              {['top','right','bottom','left'].map(side=><span key={side} className={'frame-side '+side}/>)}
              {editingObject===p.id?<input className="frame-title" autoFocus aria-label={ui.whiteboard.frameTitle} defaultValue={title} maxLength={200}
                onFocus={e=>{if(title===ui.whiteboard.frame)e.currentTarget.select();}} onKeyDown={e=>{e.stopPropagation();if(e.nativeEvent.isComposing)return;if(e.key==='Escape')e.currentTarget.value=title;if(e.key==='Enter'||e.key==='Escape'){e.preventDefault();viewport.current?.focus({preventScroll:true});}}}
                onBlur={e=>{const name=e.currentTarget.value.trim()||title;setEditingObject('');if(name===title)return;
                  const base=pendingSave.current??latest.current.board;
                  save({...base,cards:base.cards.map(item=>item.id===p.id?{...item,object:{...object,title:name}}:item)},ui.whiteboard.frameTitle,base);}}/>:
                <span className="frame-title" role="button" tabIndex={0} aria-label={ui.whiteboard.renameFrame} onDoubleClick={e=>e.stopPropagation()} onKeyDown={e=>{if(e.key==='Enter'||e.key==='F2'){e.preventDefault();e.stopPropagation();setEditingObject(p.id);}}}>{title}</span>}
              <button className="resize-handle" aria-label={ui.whiteboard.resizeFrame} onPointerDown={e=>{if(!e.button){onFinish?.();setSelected([p.id]);begin(e,'resize',[p.id]);}}}/>
            </article>;
          }
          const savedCard = lookup.get(p.cardId);
          const card=savedCard&&draft?.card.id===savedCard.id?{...savedCard,titleMarkdown:draftTitle}:savedCard, folder = card?parent(card.path):undefined;
          const childBoard = p.folder ? boardLookup.get(p.folder) : undefined;
          const nestedCount = childBoard?.cards.filter(child => child.folder).length ?? 0;
          const shelf=p.folder?shelfCards.get(p.folder):undefined;
          const previews=shelf?[...shelf,...(childBoard?.cards.filter(child=>child.folder)??[])]:childBoard?.cards;
          const cardCount = (previews?.length ?? 0)-nestedCount;
          // Match the CSS grid: 88×34 tiles, 12/8 gaps, 24/12px insets, 80px header and 1px frame.
          const previewCount=Math.max(0,Math.floor((p.width-26)/100))*Math.max(0,Math.floor((p.height-86)/42));
          const text=p.object?.type==='text',pdf=card?.source?.type==='pdf',media=p.object?.type==='image'||pdf||text;
          const lowDetail=adaptiveDetail&&view.zoom<.08&&!selected.includes(p.id)&&active?.id!==p.id&&!p.collapsed&&!text&&!pdf&&!p.folder&&(!!card||p.object?.type==='image')&&(!naturalHeight(p)||measuredHeight(p)!==undefined);
          return <article key={p.id} data-retained-warming={warming.has(p.id)||undefined} data-retained-preparing={preparingIds.has(p.id)||undefined} data-overview={lowDetail||undefined} data-drop-card={card&&!card.source?card.path:undefined} data-drop-revision={card?.revision} data-drop-folder={p.folder} data-drop-kind={shelf?'folder':'board'} data-drop-name={childBoard?.name??p.folder?.split('/').at(-1)} data-placement={p.id} className={`board-placement ${media?'board-media': 'board-card'} ${p.object?.type==='image'?'board-image':''} ${text?'board-text':''} ${pdf?'board-pdf-placement':''} ${selected.includes(p.id) ? 'selected' : ''} ${!card && !p.folder && !p.object ? 'missing' : ''} ${p.object?'board-object':''} ${p.object?.type==='text'?'object-shape-'+p.object.shape:''} ${active?.id === p.id ? 'editing' : ''} ${p.collapsed?'collapsed':''} ${naturalHeight(p)?'auto-height':''} ${p.folder?'board-tile':''} ${dragged.includes(p.id)?'dragging':''} ${dragged.includes(p.id)&&gesture.current?.type==='resize'?'resizing':''} ${menu?.placementId===p.id?'menu-open':''}`}
            data-height-key={heightKey(p)} data-height-signature={heightSignature(p)} data-text-grow-left={text&&branchEnds.get(p.id)==='right'||undefined} style={{ zIndex:dragged.includes(p.id)?current.cards.length+1:placementsOrder.get(p.id),isolation:'isolate',left: xOf(p), top: p.y, width: text?undefined:pdf?'max-content':objectPreview?.id===p.id?objectPreview.width:p.width,height:lowDetail?heightOf(p):gesture.current?.type==='resize'&&dragged.includes(p.id)&&autoHeight(p)&&!pdf&&!p.collapsed?p.height:p.collapsed||naturalHeight(p)?'auto':p.height, background:pdf&&p.collapsed?tintColor(cardFill(savedCard,p))??'var(--card)':media?'transparent':tintColor(p.folder||p.object?p.fillColor:cardFill(savedCard,p)),...(p.object?.type==='text'?{'--object-border-color':p.strokeColor??'var(--muted)','--object-border-width':(p.strokeWidth??2)+'px','--object-border-style':p.strokeStyle??'solid'}:{}) } as React.CSSProperties}
            onContextMenu={e=>{e.preventDefault();e.stopPropagation();onFinish?.();if(!selected.includes(p.id)){setSelected([p.id]);setSelectedEdges([]);}openMenu(p,e.currentTarget,e.clientX,e.clientY);}} onPointerDown={e => startCard(e, p.id)} onDoubleClick={e=>{
              if((e.target as HTMLElement).closest('button,input,.card-top-row,.pdf-reader,.annotation-rail'))return;
              if(p.object?.type==='text'){e.stopPropagation();editText(p.id);}
              else if(p.folder){e.stopPropagation();onOpenFolder?.(p.folder);}
              else if(p.collapsed){e.stopPropagation();toggleCollapsed(p);}
            }}>
            {lowDetail?(p.object?.type==='image'?<OverviewImage html={p.object.html} path={board.path}/>:<TitleContent data-ready className="prose card-preview" path={card!.path} html={titlePreview(card!)}/>):<>
            {!media&&<div className="card-drag-strip" data-tooltip={tooltips.whiteboard.dragCard}/>}
            {!media&&<div className="card-top-row">
              {!p.folder&&card&&<InlineName name={card.name} suffix=".md" tooltip={card.path} onRename={onRename?stem=>onRename(card.id,stem):undefined} onStart={()=>{setSelected([p.id]);onFinish?.();}}/>}
              <Tool icon="more" className="card-more" label={shelf?tooltips.whiteboard.bookshelfActions:p.folder?tooltips.whiteboard.whiteboardActions:tooltips.whiteboard.cardActions} aria-haspopup="menu" aria-expanded={menu?.placementId===p.id}
              onPointerDown={e=>e.stopPropagation()} onClick={e=>{
                if(menu?.placementId===p.id){setMenu(null);return;}
                const rect=e.currentTarget.getBoundingClientRect();openMenu(p,e.currentTarget,rect.right,rect.bottom+4);
              }}/>
            </div>}
            {!media&&!p.folder&&!p.object && <div className="card-actions">{card&&onOpenCard&&<Tool icon="popup" label={ui.common.openInPopup} onClick={()=>{onFinish?.();onOpenCard(card.id,'popup');}}/>}<Tool icon={p.collapsed?'down':'chevronUp'} label={p.collapsed?tooltips.whiteboard.expandCard:tooltips.whiteboard.collapseCard} aria-expanded={!p.collapsed} onClick={()=>toggleCollapsed(p)}/></div>}
            {p.object?<BoardObject selected={selected.includes(p.id)} onParent={object=>navigateText(p.id,'parent',object)} onRelated={(mode,object)=>addRelatedTopic(p.id,mode,object)} onResizePreview={width=>previewObject(p,width)} initialText={textReplacement} editing={editingObject===p.id} onDone={finishTextEdit} onDelete={()=>{void deleteSelection([p.id],[]);}} placement={text?{...p,width:widthOf(p),height:heightOf(p)}:p} path={board.path} onChange={(object,width)=>{const base=pendingSave.current??latest.current.board,original=base.cards.find(item=>item.id===p.id);if(!original)return;const next={...editedText(original,object),...(width?{width}:{})};if(JSON.stringify(next)!==JSON.stringify(original))save({...base,cards:base.cards.map(item=>item.id===p.id?next:item)},'Edit whiteboard object',base);}}/>:pdf?<BoardPdf active={selected.includes(p.id)} collapsed={p.collapsed} onResize={e=>{if(e.button===0){onFinish?.();setSelected([p.id]);begin(e,'resize',[p.id]);}}} onLayout={contentReady} onSelect={event=>{if('shiftKey' in event&&(event.shiftKey||'metaKey' in event&&event.metaKey||'ctrlKey' in event&&event.ctrlKey))return;if(!selected.includes(p.id)){setSelected([p.id]);setSelectedEdges([]);onFinish?.();}}} card={card!} width={p.width} settings={p.pdf} zoom={view.zoom} onRevealPage={page=>{const nav=navigation.current!,rect=page.getBoundingClientRect(),viewportRect=viewport.current!.getBoundingClientRect();nav.set({...nav.current,y:nav.current.y+viewportRect.top+48-rect.top});nav.flush();}} onPage={page=>{if(!preparingIds.has(p.id))setPdf(p.id,{page});}} onShowNotes={()=>setPdf(p.id,{notes:true})} onMore={anchor=>{const r=anchor.getBoundingClientRect();openMenu(p,anchor,r.right,r.bottom+4);}} onCollapse={()=>toggleCollapsed(p)} onOpen={onOpenCard?()=>{onFinish?.();onOpenCard(card!.id,'popup');}:undefined}/>:p.collapsed ? (card?<Preview card={card} collapsed onOpen={openReference} cache={cache.current} onReady={contentReady}/>:<div className="missing-card">{ui.whiteboard.missingCard}</div>) : <>
              {!p.folder && card && folder!==portable(board.folder) && <span className="card-reference" data-tooltip={tooltips.whiteboard.cardReference} aria-label={ui.whiteboard.cardReference}><Icon name="external" size={12}/></span>}
              {p.folder ? <div className="board-tile-body">
                <div className="board-tile-heading">
                  <div className="board-tile-title"><DocumentIcon value={icons?.['board:'+portable(p.folder)]} fallback={shelf?'book':'map'} size={18}/><InlineName name={p.folder.split(/[\\/]/).at(-1)!} tooltip={p.folder} onPointerDown={e=>startCard(e,p.id,true)} onStart={onFinish} onRename={onRenameBoard?name=>onRenameBoard(p.folder!,name):undefined}/></div>
                  <small>{childBoard ? ui.whiteboard.contentsCount(cardCount,nestedCount,!!shelf||childBoard.cards.some(child=>child.folder&&shelfCards.has(child.folder))) : ui.whiteboard.missingWhiteboard}</small>
                </div>
                <div className="board-tile-contents" aria-label={ui.whiteboard.whiteboardContentsPreview}>
                  {previews?.slice(0,previewCount).map(child => <span className="board-tile-item" key={child.id} style={{background:tintColor(child.folder?child.fillColor:cardFill(lookup.get(child.cardId),child))}}>{(child.folder||icons?.['card:'+child.cardId])&&<DocumentIcon value={icons?.[child.folder?'board:'+portable(child.folder):'card:'+child.cardId]} fallback={child.folder?shelfCards.has(child.folder)?'book':'map':'note'} size={12}/>}<span>{child.object?.type==='frame'?child.object.title:child.folder?.split(/[\\/]/).at(-1)||lookup.get(child.cardId)?.title||lookup.get(child.cardId)?.name||ui.whiteboard.missingCard}</span></span>)}
                </div>
              </div> : active?.id === p.id && draft ? <div className="card-editor">
                <CardEditor id={draft.card.id} onTitleDone={onTitleDone} canvas zoom={view.zoom} path={draft.card.path} body={draft.body} cards={cards} onEdit={onEdit!} autofocus focusPoint={focusPoint}/>
                {cardDetails}
              </div> : card ? <Preview card={card} onOpen={openReference} cache={cache.current} onReady={contentReady}/> : <div className="missing-card">{ui.whiteboard.missingCard}<br/><small>{p.cardId.slice(0, 12)}</small></div>}

            </>}
              {!media&&<button className="resize-handle" data-tooltip={p.folder?tooltips.whiteboard.resizeWhiteboard:tooltips.whiteboard.resizeCard} aria-label={ui.whiteboard.resize(p.folder?.split(/[\\/]/).at(-1) ?? card?.name ?? ui.whiteboard.card)} onPointerDown={e => { if (e.button === 0) { onFinish?.(); setSelected([p.id]); begin(e, 'resize', [p.id]); } }}/>}
            </>}
            {selected.includes(p.id)&&selected.length===1&&savedCard?.source?.type==='web'&&!p.collapsed&&view.zoom>=.65&&<BoardAnnotations card={savedCard}/>}
          </article>;
        })}
      </div>
      <div className="selection-box" ref={selectionBox}/>
      {!board.cards.length && <div className="canvas-empty"><button className="primary" data-tooltip={tooltips.common.newCard} onClick={e=>{const button=e.currentTarget.getBoundingClientRect(),r=viewport.current!.getBoundingClientRect(),camera=navigation.current!.current;onCreate((button.left+button.width/2-r.left-camera.x)/camera.zoom-170,(button.top+button.height/2-r.top-camera.y)/camera.zoom-60);}}>{ui.whiteboard.addCard}</button></div>}
      {surface&&candidates.length>0&&<span className="retained-status" role="status">{ui.developer.preparingPreviews}</span>}
      {selected.length+selectedEdges.length>1&&<div className="board-arrangement-toolbar" role="toolbar" aria-label={ui.arrangement.title} onPointerDown={e=>e.stopPropagation()}>
        <span>{ui.arrangement.selected(selected.length+selectedEdges.length)}</span>
        {([['left','imageLeft',ui.arrangement.left],['right','imageRight',ui.arrangement.right],['top','alignTop',ui.arrangement.top],['bottom','alignBottom',ui.arrangement.bottom],['horizontal','imageBetween',ui.arrangement.horizontal],['vertical','spaceVertical',ui.arrangement.vertical]] as const).map(([action,icon,label])=><Tool key={action} icon={icon} label={label} disabled={arranging||selected.length<2||action==='horizontal'&&selected.length<3||action==='vertical'&&selected.length<3} onClick={()=>{void organize(action);}}/>)}
        <Tool icon="expand" label={ui.arrangement.fitSizes} disabled={arranging||!selected.some(id=>{const p=placements.get(id);return p&&canFitSize(p);})} onClick={fitSizes}/>
        <Tool icon="autoInput" label={ui.arrangement.automatic} disabled={arranging||selected.length<2} onClick={()=>{void organize('auto');}}/>
        {arranging&&<span role="status">{ui.arrangement.busy}</span>}
      </div>}
      <div className="canvas-controls">
        <Tool icon="art" label={tooltips.edges.showStyle} onClick={()=>onStyle?.()}/>
        <Tool icon="minus" label={tooltips.whiteboard.zoomOut} onClick={() => navigation.current!.zoomTo(navigation.current!.current.zoom * 0.9)}/>
        <button ref={zoomLabel} className="zoom-level" aria-label={ui.whiteboard.zoomToFit} data-tooltip={tooltips.whiteboard.zoomToFit} onClick={fit}>85%</button>
        <Tool icon="plus" label={tooltips.whiteboard.zoomIn} onClick={() => navigation.current!.zoomTo(navigation.current!.current.zoom * 1.1)}/>
        <button type="button" className="tool navigation-mode" aria-label={tooltips.whiteboard.navigationDevice[inputMode]}
          data-tooltip={tooltips.whiteboard.navigationDevice[inputMode]}
          onClick={onCycleInput}><Icon name={inputMode==='auto'?'autoInput':inputMode}/></button>
      </div>
    </div>
    {reference&&<span ref={setReferenceAnchor} style={{position:'fixed',left:reference.screenX,top:reference.screenY,width:1,height:1}}/>}
    {reference&&referenceAnchor&&<PropertyPopover anchor={referenceAnchor} label={ui.references.add} onClose={()=>{if(!referenceBusy)setReference(null);}}><ReferencePicker cardsOnly disabled={referenceBusy} exclude={board.cards.flatMap(p=>{const card=lookup.get(p.cardId);return card?[card.path]:[];})} onSelect={target=>{setReferenceBusy(true);void onPlaceReference?.(target.key.slice(5),reference.x,reference.y).then(()=>setReference(null)).catch(error=>setReferenceError(String(error))).finally(()=>setReferenceBusy(false));}} onCreate={onCreateReference?async name=>{await onCreateReference(name,reference.x,reference.y);setReference(null);}:undefined}/>{referenceError&&<p role="alert">{referenceError}</p>}</PropertyPopover>}
    {menu&&<ActionMenu menu={menu} onClose={()=>setMenu(null)}/>}
  </div>;
});
