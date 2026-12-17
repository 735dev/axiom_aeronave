import { useState } from 'react';
import { Eye } from 'lucide-react';
import { fetchPersonFile } from '../api';
import { Button } from '@/shared/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog';
import { useT } from '@/shared/hooks/useT';
import { notify } from '@/shared/utils/notify';

/** Name written by the server when the bytes are archived. */
const STORED_FILE = /^[0-9a-f]{32}\.[a-z0-9]{1,5}$/i;

export function isStoredPersonFile(name: string | null | undefined): name is string {
  return Boolean(name && STORED_FILE.test(name));
}

interface Props {
  personId: string;
  stored: string;
  name: string;
}

/** Opens a person's archived document in the page, image or PDF. */
export function ViewPersonFile({ personId, stored, name }: Props) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [src, setSrc] = useState<string | undefined>();
  const [mime, setMime] = useState('');

  const close = () => {
    if (src) URL.revokeObjectURL(src);
    setSrc(undefined);
  };

  const open = async () => {
    setBusy(true);
    try {
      const res = await fetchPersonFile(personId, stored);
      if (!res.ok) {
        notify.fromApiError(res);
        return;
      }
      setMime(res.data.type || '');
      setSrc(URL.createObjectURL(res.data));
    } finally {
      setBusy(false);
    }
  };

  const image = mime.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(name) || /\.(png|jpe?g|webp)$/i.test(stored);

  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={busy}
        aria-label={`${t('attachments.view')}: ${name}`}
        onClick={() => void open()}
      >
        <Eye className="h-4 w-4" />
        {t('attachments.view')}
      </Button>
      <Dialog open={Boolean(src)} onOpenChange={(openDialog) => !openDialog && close()}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle className="truncate text-sm">{name}</DialogTitle>
          </DialogHeader>
          {src &&
            (image ? (
              <img src={src} alt={name} className="max-h-[75vh] w-full object-contain" />
            ) : (
              <iframe title={name} src={src} className="h-[75vh] w-full rounded border border-border" />
            ))}
        </DialogContent>
      </Dialog>
    </>
  );
}
