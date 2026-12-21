'use client';

import {useRef,useState} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {MessageCircle} from 'lucide-react';
import {toast} from 'sonner';
import {Button} from '@/components/ui/Button';
import {Modal} from '@/components/ui/Modal';
import {getMessengerSettingsAction,setMessengerEnabledAction} from '@/data/actions/messenger-settings';

export function MessengerIntegrationSettings({userId}:{userId:string}) {
  const cache=useQueryClient();
  const [confirm,setConfirm]=useState(false);
  const [busy,setBusy]=useState(false);
  const pending=useRef(false);
  const [error,setError]=useState('');
  const query=useQuery({
    queryKey:['messenger-integration-settings',userId],
    queryFn:getMessengerSettingsAction,
    retry:false,
    staleTime:30_000,
  });

  async function save(enabled:boolean) {
    if(pending.current) return;
    pending.current=true;
    setBusy(true);
    setError('');
    try {
      const result=await setMessengerEnabledAction(enabled);
      if(!result.success) {setError(result.error);return;}
      cache.setQueryData(['messenger-integration-settings',userId],{...query.data,enabled});
      await Promise.all([
        cache.invalidateQueries({queryKey:['messenger-enabled']}),
        cache.invalidateQueries({queryKey:['staff-chat-unread-count']}),
        cache.invalidateQueries({queryKey:['staff-chat-inbox']}),
      ]);
      setConfirm(false);
      toast.success(enabled?'Facebook Messenger enabled.':'Facebook Messenger disabled.');
    } catch {
      setError('Could not confirm the setting. Refresh before trying again.');
    } finally {
      pending.current=false;
      setBusy(false);
    }
  }

  return <section className="space-y-4 rounded-xl border bg-card p-5">
    <div className="flex items-start gap-3">
      <MessageCircle className="mt-1 size-5 shrink-0 text-primary" aria-hidden="true" />
      <div className="min-w-0 flex-1 space-y-2">
        <h2 className="font-semibold">Facebook Messenger</h2>
        <p className="text-sm text-muted-foreground">Receive and reply to Facebook Messenger conversations through the Customer chats module.</p>
        {query.data && <>
          <p className="text-sm font-medium">{query.data.enabled?'Enabled':'Disabled'}</p>
          <p className="text-xs text-muted-foreground">{query.data.configured
            ? 'Required configuration is present. Connection validity has not been checked.'
            : 'Required Messenger configuration is missing. Enabling alone will not establish a connection.'}</p>
        </>}
      </div>
      <button type="button" role="switch" aria-label="Enable Facebook Messenger" aria-checked={query.data?.enabled ?? false}
        disabled={busy || !query.data || query.isError}
        onClick={()=>query.data?.enabled ? setConfirm(true) : void save(true)}
        className={`inline-flex h-7 w-12 shrink-0 items-center rounded-full border p-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 ${query.data?.enabled?'border-primary-action bg-primary-action':'border-border bg-muted'}`}>
        <span className={`size-5 rounded-full bg-card shadow-sm transition-transform ${query.data?.enabled?'translate-x-5':'translate-x-0'}`} />
      </button>
    </div>
    {query.isPending && <p role="status" className="text-sm text-muted-foreground">Loading integration settings...</p>}
    {busy && <p role="status" className="text-sm text-muted-foreground">Saving integration setting...</p>}
    {(error || query.isError) && <div role="alert" className="space-y-2 text-sm text-destructive">
      <p>{error || 'Integration settings could not be loaded.'}</p>
      <Button variant="outline" onClick={()=>void query.refetch()} disabled={busy}>Refresh status</Button>
    </div>}
    <Modal open={confirm} title="Disable Facebook Messenger?" onClose={()=>{if(!pending.current)setConfirm(false);}}
      footer={<div className="flex justify-end gap-2">
        <Button variant="outline" disabled={busy} onClick={()=>setConfirm(false)}>Cancel</Button>
        <Button variant="destructive" loading={busy} onClick={()=>void save(false)}>Disable integration</Button>
      </div>}>
      <p className="text-sm text-muted-foreground">Incoming and outgoing Messenger communication through this system will be paused. Existing conversations will be preserved, and website customer chats and internal staff communication will remain available. Messages received while disabled may not be recoverable within this system.</p>
      {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
    </Modal>
  </section>;
}
