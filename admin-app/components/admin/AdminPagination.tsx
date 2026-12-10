import type { ReactNode } from 'react';
import { Button } from '@/components/ui/Button';

export function AdminPagination({ label, page, totalPages, disabled, onPage, children }: {
  label: string;
  page: number;
  totalPages: number;
  disabled: boolean;
  onPage: (page: number) => void;
  children?: ReactNode;
}) {
  return (
    <nav aria-label={label} aria-busy={disabled}
      className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
      {children}
      <div className="ml-auto flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size="sm" disabled={disabled || page <= 1}
          onClick={() => onPage(page - 1)}>Previous</Button>
        <span className="text-sm text-muted-foreground tabular-nums">Page {page} of {totalPages}</span>
        <Button type="button" variant="outline" size="sm" disabled={disabled || page >= totalPages}
          onClick={() => onPage(page + 1)}>Next</Button>
      </div>
    </nav>
  );
}
