import { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/shared/components/ui/button';
import { useT } from '@/shared/hooks/useT';

interface Props {
  /** Abre el detalle en otra pantalla. */
  detailTo?: string;
  /** Abre el detalle en la misma pantalla (diálogo o fila expandida). */
  onDetail?: () => void;
  onEdit?: () => void;
  /** Sustituye «Editar» cuando la fila tiene un nombre propio. */
  editLabel?: string;
  onDelete?: () => void;
  /** Otras acciones de esa fila, entre editar y eliminar. */
  children?: ReactNode;
}

/** Columna de acciones de un listado: detalle, editar, lo demás y eliminar. */
export function TableActions({ detailTo, onDetail, onEdit, editLabel, onDelete, children }: Props) {
  const t = useT();
  return (
    <>
      {detailTo && (
        <Button size="sm" variant="outline" asChild>
          <Link to={detailTo}>{t('list.detail')}</Link>
        </Button>
      )}
      {onDetail && (
        <Button size="sm" variant="outline" type="button" onClick={onDetail}>
          {t('list.detail')}
        </Button>
      )}
      {onEdit && (
        <Button size="sm" variant="outline" type="button" onClick={onEdit}>
          {editLabel ?? t('common.edit')}
        </Button>
      )}
      {children}
      {onDelete && (
        <Button size="sm" variant="ghost" type="button" onClick={onDelete}>
          {t('common.delete')}
        </Button>
      )}
    </>
  );
}
