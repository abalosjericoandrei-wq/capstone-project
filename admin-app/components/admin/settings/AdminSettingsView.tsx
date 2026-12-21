'use client';

import Link from 'next/link';
import {useSearchParams} from 'next/navigation';
import {Building2,ShoppingCart,Wallet,CalendarClock,Store,ShieldCheck,Plug} from 'lucide-react';
import {AdminPageHeader} from '@/components/admin/AdminPageHeader';
import {useVerifiedAdminProfile} from '@/components/providers/AdminProvider';
import {Select} from '@/components/ui/Select';
import {Button} from '@/components/ui/Button';
import {releasesPath} from '@/lib/customer-releases';
import {settingsCategory} from '@/lib/settings-categories';
import {SystemSettingsQuery} from './SystemSettingsQuery';
import {SettingsFormState} from './SettingsFormState';
import {MessengerIntegrationSettings} from './MessengerIntegrationSettings';

const categories = [
  {id:'business',label:'Business',icon:Building2},
  {id:'checkout',label:'Checkout',icon:ShoppingCart},
  {id:'payments',label:'Payment Accounts',icon:Wallet},
  {id:'operations',label:'Operations',icon:CalendarClock},
  {id:'storefront',label:'Storefront',icon:Store},
  {id:'policies',label:'Policies',icon:ShieldCheck},
  {id:'integrations',label:'Integrations',icon:Plug},
] as const;

export function AdminSettingsView() {
  const profile = useVerifiedAdminProfile();
  const params = useSearchParams();
  const active = settingsCategory(params.get('tab'));
  const category = categories.find(item=>item.id===active)!;
  if (!profile?.is_full_access) return null;

  return <div className="mx-auto max-w-6xl space-y-5">
    <AdminPageHeader eyebrow="Administration" title="Settings"
      subtitle="Manage business information, checkout, operations, and integrations." />
    <div className="grid items-start gap-5 md:grid-cols-[13rem_minmax(0,1fr)]">
      <Select label="Settings category" value={active} containerClassName="md:hidden"
        onValueChange={value=>document.getElementById('settings-nav-'+value)?.click()}>
        {categories.map(item=><option key={item.id} value={item.id}>{item.label}</option>)}
      </Select>
      <nav aria-label="Settings categories" className="hidden space-y-1 md:block">
        {categories.map(({id,label,icon:Icon})=>{
          const url = new URLSearchParams(params.toString());
          url.set('tab',id);
          return <Link key={id} id={'settings-nav-'+id} href={'/admin/settings?'+url} prefetch={false}
            aria-current={active===id?'page':undefined}
            onClick={event=>{
              if(event.metaKey||event.ctrlKey||event.shiftKey||event.altKey) return;
              event.preventDefault();
              if(active!==id) window.history.pushState(null,'','/admin/settings?'+url);
            }}
            className={`flex min-h-11 items-center gap-3 rounded-lg border px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${active===id
              ? 'border-primary/30 bg-primary/10 text-primary-action dark:text-primary'
              : 'border-transparent text-muted-foreground hover:bg-accent hover:text-foreground'}`}>
            <Icon className="size-4 shrink-0" aria-hidden="true" />{label}
          </Link>;
        })}
      </nav>
      <section key={active} aria-label={category.label+' settings'} className="min-w-0 space-y-4">
        {active==='operations' ? <SettingsRow title="Branch hours & closures"
          description="Manage the service timetable and one-off closures by branch."
          href="/admin/settings/branch-schedule" action="Manage branch schedule" /> :
        active==='storefront' ? <SettingsRow title="Customer Releases / Purchase Gallery"
          description="Upload release photos and manage what appears on the storefront."
          href={releasesPath} action="Manage Customer Releases" /> :
        active==='integrations' ? <MessengerIntegrationSettings userId={profile.id} /> :
          <SettingsFormState><SystemSettingsQuery userId={profile.id} category={active} /></SettingsFormState>}
      </section>
    </div>
  </div>;
}

function SettingsRow({title,description,href,action}:{title:string;description:string;href:string;action:string}) {
  return <div className="flex flex-col gap-4 rounded-xl border bg-card p-5 xl:flex-row xl:items-center xl:justify-between">
    <div><h2 className="font-semibold">{title}</h2><p className="mt-1 text-sm text-muted-foreground">{description}</p></div>
    <Button asChild variant="outline" className="shrink-0"><Link prefetch={false} href={href}>{action}</Link></Button>
  </div>;
}
