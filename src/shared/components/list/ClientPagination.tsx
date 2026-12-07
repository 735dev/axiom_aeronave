import { PaginatedComplete } from '@/shared/components/pagination/PaginatedComplete';
import { useClientList } from '@/shared/hooks/useClientList';

type ClientList = Pick<
  ReturnType<typeof useClientList>,
  'page' | 'limit' | 'total' | 'links' | 'setPage' | 'setLimit'
>;

/**
 * Paginación de una lista en memoria. Con filas siempre muestra el mismo pie
 * que el resto de tablas (rango y cuántos por página).
 */
export function ClientPagination({ list }: { list: ClientList }) {
  if (list.total === 0) return null;
  return (
    <PaginatedComplete
      page={list.page}
      limit={list.limit}
      total={list.total}
      links={list.links}
      onPageChange={list.setPage}
      onLimitChange={list.setLimit}
    />
  );
}
