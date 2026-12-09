import { Plus, Trash2 } from 'lucide-react';
import { FboServiceDraft } from '../utils/fboServices';
import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';
import { useT } from '@/shared/hooks/useT';

interface Props {
  rows: FboServiceDraft[];
  loading: boolean;
  failed: boolean;
  onChange: (key: string, name: string) => void;
  onAdd: () => void;
  onRemove: (key: string) => void;
}

/** Services that belong to one FBO. They are saved with the FBO record. */
export function FboServicesEditor({ rows, loading, failed, onChange, onAdd, onRemove }: Props) {
  const t = useT();

  return (
    <div className="space-y-2 rounded-md border border-border p-3">
      <p className="text-sm font-medium">{t('catalogs.services')}</p>
      <p className="text-xs text-muted-foreground">{t('catalogs.servicesHint')}</p>
      {loading && <p className="text-sm text-muted-foreground">{t('common.loading')}</p>}
      {failed && <p className="text-sm text-destructive">{t('catalogs.servicesLoadError')}</p>}
      {!loading && !failed && rows.length === 0 && (
        <p className="text-sm text-muted-foreground">{t('catalogs.noServices')}</p>
      )}
      {!loading &&
        !failed &&
        rows.map((row) => (
          <div key={row.key} className="flex items-center gap-2">
            <Input
              value={row.name}
              maxLength={200}
              placeholder={t('catalogs.servicePlaceholder')}
              aria-label={t('catalogs.services')}
              onChange={(event) => onChange(row.key, event.target.value)}
            />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label={t('catalogs.removeService')}
              onClick={() => onRemove(row.key)}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        ))}
      {!loading && !failed && (
        <Button type="button" variant="outline" size="sm" onClick={onAdd}>
          <Plus className="h-4 w-4" />
          {t('catalogs.addService')}
        </Button>
      )}
    </div>
  );
}
