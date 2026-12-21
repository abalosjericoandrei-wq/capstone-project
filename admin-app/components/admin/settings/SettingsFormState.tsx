'use client';

import {useEffect,useRef,useState,type ReactNode} from 'react';
import {getDirtyAdminForms} from '@/components/admin/admin-edit-form-state';

export function SettingsFormState({children}:{children:ReactNode}) {
  const container=useRef<HTMLDivElement>(null);
  const [dirty,setDirty]=useState(false);
  useEffect(()=>{
    const root=container.current;
    if(!root) return;
    let frame=0;
    const refresh=()=>{
      cancelAnimationFrame(frame);
      frame=requestAnimationFrame(()=>setDirty(getDirtyAdminForms(root).length>0));
    };
    const observer=new MutationObserver(refresh);
    observer.observe(root,{subtree:true,attributes:true,attributeFilter:['disabled']});
    root.addEventListener('input',refresh);
    root.addEventListener('change',refresh);
    return ()=>{
      cancelAnimationFrame(frame);
      observer.disconnect();
      root.removeEventListener('input',refresh);
      root.removeEventListener('change',refresh);
    };
  },[]);
  return <div ref={container} className="space-y-3">
    {dirty && <p role="status" className="text-sm text-muted-foreground">Unsaved changes</p>}
    {children}
  </div>;
}
