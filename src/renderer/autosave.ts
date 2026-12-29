import {useLayoutEffect,useRef} from 'react';

// Queue the write before document navigation or closing joins the session queue.
const pending=new Set<()=>void>();
export function flushSettings(){
  for(const flush of pending)flush();
}

export function useAutosave(){
  const timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  const write=useRef<(()=>void)|undefined>(undefined);
  function flush(){
    clearTimeout(timer.current);
    pending.delete(flush);
    const save=write.current;
    write.current=undefined;
    save?.();
  }
  const commit=useRef(flush).current;
  useLayoutEffect(()=>commit,[commit]);
  return {
    schedule(save:()=>void){
      clearTimeout(timer.current);
      write.current=save;
      pending.add(commit);
      timer.current=setTimeout(commit,350);
    },
    flush:commit,
    cancel(){write.current=undefined;commit();}
  };
}
