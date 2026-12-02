import Link from 'next/link';

export function AccountTabs({ href, activeTab }: { href: string; activeTab: 'profile' | 'security' }) {
  return (
    <nav aria-label="Account sections" className="flex gap-2 overflow-x-auto border-b">
      {(['profile', 'security'] as const).map((tab) => (
        <Link
          key={tab}
          href={href + '?tab=' + tab}
          aria-current={activeTab === tab ? 'page' : undefined}
          className={`inline-flex items-center min-h-11 shrink-0 border-b-2 px-4 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${activeTab === tab ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground'}`}
        >
          {tab === 'profile' ? 'Profile' : 'Security'}
        </Link>
      ))}
    </nav>
  );
}
