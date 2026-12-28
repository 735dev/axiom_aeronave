import { useEffect, useState } from 'react';
import { getAssignees, updateTicket, type Assignee } from '../api/ticketsApi';
import type { Ticket } from '../types/ticket.types';
import { Button } from '@/shared/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/shared/components/ui/dialog';
import { Select } from '@/shared/components/ui/select';
import { useT } from '@/shared/hooks/useT';
import { notify } from '@/shared/utils/notify';

interface Props {
  ticket: Ticket;
  onSaved: () => void;
}

/** Cambia la persona responsable. La lista solo trae a quien puede abrir el ticket. */
export function ReassignDialog({ ticket, onSaved }: Props) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [people, setPeople] = useState<Assignee[] | null>(null);
  const [chosen, setChosen] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setPeople(null);
    void getAssignees(ticket.id).then((res) => {
      if (!alive) return;
      if (!res.ok) {
        notify.fromApiError(res);
        setOpen(false);
        return;
      }
      setPeople(res.data);
      const current = res.data.find((person) => person.id === ticket.assigned_user_id);
      setChosen(current?.id ?? '');
    });
    return () => {
      alive = false;
    };
  }, [open, ticket.id, ticket.assigned_user_id]);

  const save = async () => {
    setSaving(true);
    const res = await updateTicket(ticket.id, { assigned_user_id: chosen || null });
    setSaving(false);
    if (!res.ok) {
      notify.fromApiError(res);
      return;
    }
    setOpen(false);
    notify.toast.success(t('tickets.reassign.done'));
    onSaved();
  };

  const nobody = ticket.assigned_role_name
    ? `${t('tickets.reassign.role')} ${ticket.assigned_role_name}`
    : t('tickets.reassign.nobody');

  return (
    <>
      <button
        type="button"
        className="text-xs font-medium text-primary hover:underline"
        onClick={() => setOpen(true)}
      >
        {t('tickets.reassign.action')}
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="overflow-visible">
          <DialogHeader>
            <DialogTitle>{t('tickets.reassign.title')}</DialogTitle>
            <DialogDescription>{t('tickets.reassign.hint')}</DialogDescription>
          </DialogHeader>
          <label className="block space-y-1 text-sm">
            <span className="text-muted-foreground">{t('tickets.reassign.person')}</span>
            <Select
              value={chosen}
              disabled={!people || saving}
              onChange={(event) => setChosen(event.target.value)}
            >
              <option value="">{nobody}</option>
              {(people ?? []).map((person) => (
                <option key={person.id} value={person.id}>
                  {`${person.full_name} · ${person.role_name}`}
                </option>
              ))}
            </Select>
          </label>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              type="button"
              disabled={!people || saving || chosen === (ticket.assigned_user_id ?? '')}
              onClick={() => void save()}
            >
              {t('common.save')}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
