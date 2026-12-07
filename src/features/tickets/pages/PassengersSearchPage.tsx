import { useEffect, useMemo, useState } from 'react';
import { UserRound } from 'lucide-react';
import { PassengerMatch, searchPassengers } from '../api/passengersApi';
import { AttachmentImage } from '../components/AttachmentImage';
import { PassengerDetail } from '../components/PassengerDetail';
import { Badge } from '@/shared/components/ui/badge';
import { Dialog } from '@/shared/components/ui/dialog';
import { nationalityLabel } from '@/shared/data/nationalities';
import { useT } from '@/shared/hooks/useT';
import { useDebounce } from '@/shared/hooks/useDebounce';
import { notify } from '@/shared/utils/notify';
import { ListToolbar, FilterDef } from '@/shared/components/list/ListToolbar';
import { ExportButton } from '@/shared/components/list/ExportButton';
import { ClientPagination } from '@/shared/components/list/ClientPagination';
import { DataTable, Column } from '@/shared/components/list/DataTable';
import { TableActions } from '@/shared/components/list/TableActions';
import { useClientList } from '@/shared/hooks/useClientList';
import { CsvColumn } from '@/shared/utils/csv';
import { loadRows } from '@/shared/utils/fetchAllPages';

/** Lo mínimo para buscar: con una letra todo coincide y el resultado no informa. */
const MIN_CHARS = 2;
const NO_RESULTS: PassengerMatch[] = [];

interface TripRow {
  person: PassengerMatch;
  op: PassengerMatch['operations'][number];
}

/** Consulta §6.17: en qué operaciones viajó una persona, por documento o nombre. */
export function PassengersSearchPage() {
  const t = useT();
  const [text, setText] = useState('');
  const q = useDebounce(text.trim(), 300);
  const [results, setResults] = useState<PassengerMatch[] | null>(null);
  const [isLoading, setLoading] = useState(false);
  const [openDocument, setOpenDocument] = useState<string | null>(null);

  const people = results ?? NO_RESULTS;
  const list = useClientList<PassengerMatch>({
    items: people,
    filters: {
      nationality: (person, value) => person.nationality === value,
      status: (person, value) => person.operations.some((op) => op.status_name === value),
    },
  });
  const openPerson = people.find((person) => person.document === openDocument) ?? null;

  const nationalities = [...new Set(people.map((person) => person.nationality).filter(Boolean))] as string[];
  const statuses = [...new Set(people.flatMap((person) => person.operations.map((op) => op.status_name)).filter(Boolean))];
  const filters: FilterDef[] = [
    {
      key: 'nationality',
      label: t('listData.csv.nationality'),
      type: 'select',
      options: nationalities.sort().map((n) => ({ value: n, label: nationalityLabel(n) })),
    },
    {
      key: 'status',
      label: t('listData.csv.status'),
      type: 'select',
      options: statuses.sort().map((n) => ({ value: n, label: n })),
    },
  ];

  const tripRows = useMemo<TripRow[]>(
    () => list.filtered.flatMap((person) => person.operations.map((op) => ({ person, op }))),
    [list.filtered],
  );
  const csvColumns: CsvColumn<TripRow>[] = [
    { header: t('listData.csv.document'), value: (r) => r.person.document },
    { header: t('listData.csv.name2'), value: (r) => r.person.full_name },
    { header: t('listData.csv.nationality'), value: (r) => nationalityLabel(r.person.nationality) },
    { header: t('listData.csv.operation'), value: (r) => r.op.code },
    { header: t('listData.csv.date'), value: (r) => r.op.date },
    { header: t('listData.csv.route'), value: (r) => r.op.route },
    { header: t('listData.csv.status'), value: (r) => r.op.status_name },
  ];

  useEffect(() => {
    // Vacío lista a los más recientes; una sola letra no informa y se espera a la segunda.
    if (q.length > 0 && q.length < MIN_CHARS) return;
    let cancelled = false;
    setLoading(true);
    void searchPassengers(q).then((res) => {
      if (cancelled) return;
      setLoading(false);
      if (res.ok) setResults(res.data);
      else notify.fromApiError(res);
    });
    return () => {
      cancelled = true;
    };
  }, [q]);

  const columns: Column<PassengerMatch>[] = [
    {
      key: 'person',
      header: 'listData.csv.name2',
      primary: true,
      cell: (person) => (
        <div className="flex items-center gap-3">
          {person.passport ? (
            <AttachmentImage
              ticketId={person.passport.ticket_id}
              fileId={person.passport.file_id}
              name={t('passengers.passport')}
              zoom
              className="h-12 w-12 rounded-md border border-border"
            />
          ) : (
            <UserRound className="h-6 w-6 shrink-0 text-muted-foreground" />
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold">{person.full_name}</p>
            <p className="data text-xs font-normal text-muted-foreground">{person.document}</p>
          </div>
        </div>
      ),
    },
    {
      key: 'nationality',
      header: 'listData.csv.nationality',
      cell: (person) => nationalityLabel(person.nationality) || '—',
    },
    {
      key: 'times',
      header: 'passengerSearch.times',
      align: 'right',
      cell: (person) => <Badge>{t('passengerSearch.trips', { count: person.operations.length })}</Badge>,
    },
    {
      key: 'lastDate',
      header: 'passengerSearch.lastDate',
      cell: (person) => <span className="data text-muted-foreground">{person.operations[0]?.date || '—'}</span>,
    },
    {
      key: 'lastRoute',
      header: 'passengerSearch.lastRoute',
      cell: (person) => person.operations[0]?.route || '—',
    },
  ];

  return (
    <section className="space-y-5 p-4 md:p-6">
      <header>
        <h1 className="text-2xl font-extrabold">{t('passengerSearch.title')}</h1>
        <p className="text-sm text-muted-foreground">
          {q ? t('passengerSearch.hint') : t('passengerSearch.recent')}
        </p>
      </header>

      <ListToolbar
        search={text}
        onSearch={setText}
        searchPlaceholder={t('passengerSearch.placeholder')}
        searchTestId="passenger-search-input"
        filters={filters}
        values={list.values}
        onFilter={list.setFilter}
        onClear={() => {
          setText('');
          list.clear();
        }}
        actions={
          <ExportButton
            filename={t('passengerSearch.title')}
            title={t('passengerSearch.title')}
            columns={csvColumns}
            figures={[
              { label: t('list.exportPick.people'), value: list.filtered.length },
              { label: t('list.exportPick.operations'), value: tripRows.length },
            ]}
            load={loadRows(tripRows)}
            disabled={tripRows.length === 0}
          />
        }
      />
      <DataTable
        columns={columns}
        rows={list.rows}
        rowKey={(person) => person.document}
        isLoading={isLoading && results === null}
        emptyMessage="passengers.empty"
        showHeaderWhenEmpty
        actions={(person) => <TableActions onDetail={() => setOpenDocument(person.document)} />}
      />

      <ClientPagination list={list} />

      <Dialog open={openPerson !== null} onOpenChange={(open) => !open && setOpenDocument(null)}>
        {openPerson && <PassengerDetail person={openPerson} />}
      </Dialog>
    </section>
  );
}
