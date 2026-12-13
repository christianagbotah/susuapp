'use client';
import type { ComponentProps, ReactNode } from 'react';
import { Ellipsis } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from '@/components/ui/dropdown-menu';

/** Compact, keyboard-accessible row actions. Portalled content stays visible
 * outside scrolling tables. Stop row activation when operating its menu. */
export function RowActions({label,children}:{label?:string;children:ReactNode}) {
  return <div className="inline-flex" onClick={e=>e.stopPropagation()} onKeyDown={e=>e.stopPropagation()}>
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" size="icon" className="size-9 min-h-11 min-w-11 sm:min-h-0 sm:min-w-0" aria-label={label ? 'Actions for '+label : 'Row actions'} title="Actions" data-row-actions>
          <Ellipsis className="size-4" aria-hidden="true"/>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={4} className="min-w-40" onClick={e=>e.stopPropagation()} onKeyDown={e=>e.stopPropagation()}>
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  </div>;
}
export function RowAction(props:ComponentProps<typeof DropdownMenuItem>) {
  return <DropdownMenuItem className="min-h-9 cursor-pointer" {...props}/>;
}
