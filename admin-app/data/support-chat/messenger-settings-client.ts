'use client';

import {useEffect,useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {createClient} from '@/data/supabase/client';
import {subscribeStaffChatInbox} from './staff-inbox-realtime';
import {createVisibleRefresh,REALTIME_FALLBACK_MS} from '@/data/visible-refresh';

export function useMessengerEnabled(userId:string|null, enabled:boolean) {
  const [connected,setConnected] = useState(false);
  const query = useQuery({
    queryKey:['messenger-enabled',userId],
    enabled:enabled && Boolean(userId),
    queryFn:async()=>{
      const {data,error} = await createClient().rpc('messenger_integration_is_enabled');
      if(error || typeof data!=='boolean') throw new Error('Messenger status unavailable.');
      return data;
    },
    retry:false,
    staleTime:REALTIME_FALLBACK_MS,
    refetchInterval:connected ? false : REALTIME_FALLBACK_MS,
    refetchIntervalInBackground:false,
  });
  const {refetch} = query;
  useEffect(()=>{
    if(!enabled || !userId) return;
    const refresh = createVisibleRefresh(()=>refetch({cancelRefetch:false}));
    const stop = subscribeStaffChatInbox(event=>{
      if(event==='offline') setConnected(false);
      else if(event==='connected' || event==='messenger_setting_changed') {
        if(event==='connected') setConnected(true);
        refresh.request();
      }
    });
    return ()=>{refresh.dispose();stop();};
  },[enabled,userId,refetch]);
  return query;
}
