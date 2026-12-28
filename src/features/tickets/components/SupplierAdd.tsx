import { useState } from 'react';
import { createCatalogItem } from '@/features/catalogs/api/catalogsApi';
import { fetchCatalogOptions } from '@/features/catalogs/api/optionsCache';
import { PERMISSIONS } from '@/shared/auth/permissions';
import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';
import { useCan } from '@/shared/hooks/useCan';
import { useT } from '@/shared/hooks/useT';
import { notify } from '@/shared/utils/notify';

interface Props {
  /** Nombre leído del comprobante, si no estaba en la lista. */
  proposed?: string;
  onAdded: (code: string) => void;
}

/** Agrega un proveedor sin salir del gasto y lo deja elegido. Solo lo ve quien puede hacerlo. */
export function SupplierAdd({ proposed = '', onAdded }: Props) {
  const t = useT();
  const { canAny } = useCan();
  const [name, setName] = useState<string | null>(null);
  const [isSaving, setSaving] = useState(false);

  if (!canAny([PERMISSIONS.suppliersManage, PERMISSIONS.catalogsManage])) return null;

  if (name === null) {
    return (
      <button
        type="button"
        className="mt-1 text-xs font-medium text-primary underline"
        onClick={() => setName(proposed)}
      >
        {t('tickets.supplier.add')}
      </button>
    );
  }

  const save = async () => {
    const clean = name.trim();
    if (!clean || isSaving) return;
    setSaving(true);
    const res = await createCatalogItem({ catalog: 'suppliers', name: clean });
    if (!res.ok) {
      setSaving(false);
      notify.fromApiError(res);
      return;
    }
    // La lista nueva llega antes de elegir: si no, el campo mostraría un código sin nombre.
    await fetchCatalogOptions('suppliers');
    setSaving(false);
    setName(null);
    onAdded(res.data.code);
    notify.toast.success(t('tickets.supplier.added', { name: res.data.name }));
  };

  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <Input
        className="min-w-0 flex-1"
        autoFocus
        maxLength={120}
        value={name}
        aria-label={t('tickets.supplier.name')}
        placeholder={t('tickets.supplier.name')}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return;
          e.preventDefault();
          void save();
        }}
      />
      <Button type="button" size="sm" disabled={!name.trim() || isSaving} onClick={() => void save()}>
        {t('tickets.supplier.save')}
      </Button>
      <Button type="button" size="sm" variant="ghost" onClick={() => setName(null)}>
        {t('common.cancel')}
      </Button>
    </div>
  );
}
