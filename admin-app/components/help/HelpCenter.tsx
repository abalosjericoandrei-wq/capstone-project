'use client';

import { AdminPageHeader } from '@/components/admin/AdminPageHeader';
import Link from 'next/link';
import { CalendarPlus, ChevronDown, MessageCircle, Package, Search } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { customerHelpTopics, type HelpTopic } from '@/data/help/customer-help-topics';

const policyLinks = [
  ['/terms', 'Terms & Conditions'],
  ['/return-policy', 'Return Policy'],
  ['/privacy', 'Privacy Policy'],
] as const;

const customerQuickLinks = [
  { href: '/chat', label: 'Chat with us' },
  { href: '/orders', label: 'View my orders' },
  { href: '/appointments/new', label: 'Book service' },
];

type HelpCenterProps = {
  adminEyebrow?: string;
  title?: string;
  description?: string;
  searchPlaceholder?: string;
  topicGroups?: readonly HelpTopic[];
  quickLinks?: readonly { href: string; label: string }[];
  showPolicies?: boolean;
};

export function HelpCenter({
  adminEyebrow,
  title = 'Help Center',
  description = 'Find answers about shopping, payments, delivery and service.',
  searchPlaceholder = 'Try payment proof or Home Credit',
  topicGroups = customerHelpTopics,
  quickLinks = customerQuickLinks,
  showPolicies = true,
}: HelpCenterProps) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const selected = topicGroups.some(topic => topic.id === category) ? category : 'all';
  const words = search.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const topics = topicGroups
    .filter((topic) => selected === 'all' || topic.id === selected)
    .map((topic) => ({
      ...topic,
      guides: topic.guides.filter((guide) => {
        const text = [topic.label, guide.title, guide.keywords, ...guide.steps].join(' ').toLowerCase();
        return words.every((word) => text.includes(word));
      }),
    }))
    .filter((topic) => topic.guides.length > 0);
  const guideCount = topics.reduce((total, topic) => total + topic.guides.length, 0);

  if (adminEyebrow && !topicGroups.length) {
    return (
      <div className="space-y-4">
        <AdminPageHeader eyebrow={adminEyebrow} title={title} subtitle={description} />
        <p role="status" className="text-sm text-muted-foreground">No guides are available for your current permissions.</p>
      </div>
    );
  }

  return (
    <div className="min-w-0 space-y-4">
      <header>
        {adminEyebrow ? (
          <AdminPageHeader eyebrow={adminEyebrow} title={title} subtitle={description} />
        ) : (
          <>
            <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{title}</h1>
            <p className="mt-2 max-w-xl text-sm leading-6 text-muted-foreground sm:text-base">{description}</p>
          </>
        )}
      </header>

      <section aria-label="Find a guide" className="space-y-3">
        <div className={adminEyebrow
          ? "grid gap-3 rounded-xl border bg-card p-3 sm:grid-cols-[1fr_minmax(12rem,30%)] sm:p-4"
          : "grid min-w-0 grid-cols-1 gap-3"}>
          <Input
            label="Search help guides"
            type="search"
            className="min-h-11"
            placeholder={searchPlaceholder}
            leadingIcon={<Search aria-hidden="true" />}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <Select
            label="Help category"
            containerClassName={adminEyebrow ? undefined : "min-w-0 lg:hidden"}
            className="min-h-11"
            value={selected}
            onValueChange={setCategory}
          >
            <option value="all">All guides</option>
            {topicGroups.map((topic) => <option key={topic.id} value={topic.id}>{topic.label}</option>)}
          </Select>
        </div>
        <p role="status" className="px-1 text-sm text-muted-foreground">
          {guideCount} {guideCount === 1 ? 'guide' : 'guides'} found
        </p>
      </section>

      <div className={adminEyebrow
        ? "grid items-start gap-5 lg:grid-cols-[14rem_minmax(0,1fr)]"
        : "grid grid-cols-1 items-start gap-5 lg:grid-cols-[16rem_minmax(0,1fr)] lg:gap-8"}>
        <aside className={adminEyebrow ? "sticky top-4 hidden lg:block"
          : "order-last lg:sticky lg:top-28 lg:order-first lg:max-h-[calc(100dvh-8rem)] lg:overflow-y-auto"}>
          <nav aria-label="Guide categories" className="hidden space-y-1 lg:block">
            {[{ id: 'all', label: 'All guides' }, ...topicGroups].map(({ id, label }) => (
              <button key={id} type="button" aria-pressed={selected === id} onClick={() => setCategory(id)}
                className="block w-full cursor-pointer rounded-md px-3 py-2 text-left text-sm hover:bg-muted focus-visible:outline-ring aria-pressed:bg-accent aria-pressed:font-semibold aria-pressed:text-accent-foreground">
                {label}
              </button>
            ))}
          </nav>
          {quickLinks.length > 0 && (
            <section className="border-t pt-4 lg:mt-4 lg:px-3">
              <h2 className="mb-2 font-semibold">Need more help?</h2>
              {quickLinks.map(({ href, label }) => {
                const Icon = href === '/chat' ? MessageCircle : href === '/orders' ? Package : CalendarPlus;
                return (
                  <Link key={href} href={href} prefetch={false}
                    className="flex min-h-10 items-center gap-2 text-sm font-medium text-primary underline-offset-4 hover:underline">
                    <Icon className="size-4" aria-hidden="true" />{label}
                  </Link>
                );
              })}
              <p className="mt-1 text-xs leading-5 text-muted-foreground">Sign in to view orders or book service. Guests can chat without an account.</p>
            </section>
          )}
        </aside>
        {topics.length ? (
          <div className="space-y-6">
            {topics.map((topic) => (
              <section key={topic.id} aria-labelledby={`help-${topic.id}`} className="space-y-2">
                <h2 id={`help-${topic.id}`} className="text-lg font-semibold tracking-tight">{topic.label}</h2>
                <div className="divide-y rounded-xl border bg-card">
                  {topic.guides.map((guide) => (
                    <details key={guide.title} className="group">
                      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 py-3 text-sm font-semibold hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-ring sm:px-5 [&::-webkit-details-marker]:hidden">
                        <span>{guide.title}</span>
                        <ChevronDown className="size-4 shrink-0 text-muted-foreground group-open:rotate-180" aria-hidden="true" />
                      </summary>
                      <ol className="list-decimal space-y-2 border-t py-4 pr-4 pl-9 text-sm leading-6 sm:pr-5 sm:pl-10">
                        {guide.steps.map((step) => <li key={step}>{step}</li>)}
                      </ol>
                    </details>
                  ))}
                </div>
              </section>
            ))}
          </div>
        ) : adminEyebrow ? (
          <p className="text-sm text-muted-foreground">No guides match your search.</p>
        ) : (
          <section className="py-3">
            <h2 className="font-semibold">No matching guides</h2>
            <p className="mt-1 text-sm text-muted-foreground">Try a different search or choose another category.</p>
            <Button
              type="button"
              variant="outline"
              className="mt-3"
              onClick={() => { setSearch(''); setCategory('all'); }}
            >
              Clear filters
            </Button>
          </section>
        )}
      </div>

      {showPolicies && (
        <nav aria-label="Help Center policies" className="flex flex-wrap gap-x-5 border-t pt-2">
          {policyLinks.map(([href, label]) => (
            <Link key={href} href={href} prefetch={false} className="inline-flex min-h-11 items-center text-sm font-medium text-foreground underline underline-offset-4">
              {label}
            </Link>
          ))}
        </nav>
      )}
    </div>
  );
}
