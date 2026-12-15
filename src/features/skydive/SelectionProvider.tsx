'use client';
import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Button, Paper, Stack, Typography } from '@mui/material';
import { selectionId } from './contracts';

export const selectionActions = [
  ['VIEW_ORDER','View order'], ['TRACK_ORDER','Track shipment'], ['VIEW_PRODUCT','View product'], ['ASK_AI','Ask AI'],
] as const;
export type SelectionAction = typeof selectionActions[number][0];
export type SelectionChoice = { action: SelectionAction; orderId: string };

export function SelectionProvider() {
  const [selected, setSelected] = useState<{ id: string; x: number; y: number }>();
  const path = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (!path) return;
    function update() {
      const selection = window.getSelection();
      const element = selection?.anchorNode?.parentElement;
      if (!selection || selection.isCollapsed || selection.rangeCount !== 1 || !element?.closest('main') ||
          element.closest('input,textarea,select,[contenteditable],[data-skydive-private]') ||
          selection.focusNode?.parentElement?.closest('[data-skydive-private], [contenteditable]')) {
        setSelected(undefined);
        return;
      }
      const id = selectionId(selection.toString());
      if (!id) { setSelected(undefined); return; }
      const box = selection.getRangeAt(0).getBoundingClientRect();
      setSelected({ id, x: Math.max(8, Math.min(box.left, window.innerWidth - 260)), y: Math.max(8, Math.min(box.bottom + 10, window.innerHeight - 230)) });
    }
    function dismiss(event: KeyboardEvent) { if (event.key === 'Escape') setSelected(undefined); }
    document.addEventListener('selectionchange', update);
    document.addEventListener('keyup', dismiss);
    window.addEventListener('scroll', update, true);
    return () => {
      document.removeEventListener('selectionchange', update);
      document.removeEventListener('keyup', dismiss);
      window.removeEventListener('scroll', update, true);
    };
  }, [path]);

  function choose(action: SelectionAction, orderId: string) {
    setSelected(undefined);
    window.getSelection()?.removeAllRanges();
    if (path === '/skydive') {
      window.dispatchEvent(new CustomEvent<SelectionChoice>('cogarc:skydive-selection', { detail: { action, orderId } }));
    } else {
      // Keep selected identifiers out of the URL and analytics. Only local, ephemeral handoff.
      try { sessionStorage.setItem('cogarc.skydive.pending', JSON.stringify({ action, orderId })); } catch { /* storage unavailable */ }
      router.push('/skydive');
    }
  }

  return selected ? <Paper role="region" aria-label="Selected order actions" elevation={8}
    sx={{ position:'fixed', left:selected.x, top:selected.y, width:244, p:1.5, zIndex:1450, maxHeight:'45vh', overflow:'auto' }}
    onPointerDown={event => event.preventDefault()}>
    <Typography fontWeight={700}>Order #{selected.id}</Typography>
    <Stack alignItems="flex-start" spacing={0.25}>
      {selectionActions.map(([action,label]) => <Button key={action} size="small" onClick={() => choose(action, selected.id)}>{label}</Button>)}
    </Stack>
  </Paper> : null;
}
