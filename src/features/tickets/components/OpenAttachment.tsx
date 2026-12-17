import { useState } from 'react';
import { Eye } from 'lucide-react';
import { getAttachmentLink } from '../api/ticketsApi';
import { Button } from '@/shared/components/ui/button';
import { useT } from '@/shared/hooks/useT';
import { notify } from '@/shared/utils/notify';

interface Props {
  ticketId: string;
  fileId: string;
  name: string;
}

/** Opens the original stored in Blackbox. The signed link lasts a few minutes. */
export function OpenAttachment({ ticketId, fileId, name }: Props) {
  const t = useT();
  const [busy, setBusy] = useState(false);

  const open = async () => {
    setBusy(true);
    try {
      const res = await getAttachmentLink(ticketId, fileId);
      if (!res.ok) {
        notify.fromApiError(res);
        return;
      }
      window.open(res.data.url, '_blank', 'noopener,noreferrer');
    } finally {
      setBusy(false);
    }
  };

  return (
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
  );
}
