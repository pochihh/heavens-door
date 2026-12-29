import {PropertyPopover} from './PropertyValue';
import {ui} from '../text/ui';

// Source changes enter the card draft immediately; dismissal never discards an edit.
export function SourcePopover({anchor,label,inputLabel,value,onChange,onDone,onClose,onPlain,wide=false}:{anchor:HTMLElement;label:string;inputLabel:string;value:string;onChange:(value:string)=>void;onDone:()=>void;onClose:()=>void;onPlain?:()=>void;wide?:boolean}){
 return <PropertyPopover anchor={anchor} label={label} className={'math-popover'+(wide?' diagram-popover':'')} onClose={onClose}><form onSubmit={e=>{e.preventDefault();onDone();}}>
  <textarea aria-label={inputLabel} spellCheck={false} rows={wide?5:2} value={value} onChange={e=>onChange(e.currentTarget.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing&&e.keyCode!==229){e.preventDefault();e.currentTarget.form?.requestSubmit();}}}/>
  {onPlain&&<button type="button" className="math-plain" onClick={onPlain}>{ui.editorTools.plain}</button>}
  <button type="submit" className="math-done">{ui.math.done}<span aria-hidden="true">↵</span></button>
 </form></PropertyPopover>;
}
