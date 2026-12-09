import { cloneElement, useId, type ReactElement } from 'react';
import { Label } from '@/components/ui/label';

/** Keep a visible label when a filled field no longer shows its placeholder. */
export default function LabeledField({ label, children }: { label: string; children: ReactElement<{ id?: string }> }) {
  const generated = useId();
  const id = children.props.id || generated;
  return <div className="space-y-1.5"><Label htmlFor={id} className="block text-[13px] font-medium">{label}</Label>{cloneElement(children, { id })}</div>;
}
