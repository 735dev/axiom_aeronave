import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
  type MutableRefObject,
} from 'react';
import { useFormContext, useWatch } from 'react-hook-form';
import { getAvailability } from '../api/availabilityApi';
import { Passenger } from '../types/ticket.types';
import { BusyWindow, documentKeys } from '../utils/occupation';

interface BookingState {
  windows: BusyWindow[];
  loading: boolean;
}

const EMPTY: BookingState = { windows: [], loading: false };
const BookingContext = createContext<BookingState>(EMPTY);

export function useBooking(): BookingState {
  return useContext(BookingContext);
}

interface Props {
  enabled: boolean;
  aircraftKey: string;
  people: ReadonlyArray<Pick<Passenger, 'document' | 'passport_number'>>;
  excludeId?: string;
  windowsRef: MutableRefObject<BusyWindow[]>;
  children: ReactNode;
}

/** Loads open windows for the tail and the people already typed. Dates are checked on the client. */
export function BookingWatch({
  enabled,
  aircraftKey,
  people,
  excludeId,
  windowsRef,
  children,
}: Props) {
  const { control } = useFormContext();
  const aircraft = useWatch({ control, name: aircraftKey || 'aircraft', disabled: !enabled });
  const documents = useMemo(() => documentKeys(people), [people]);
  const documentList = documents.join(',');
  const [windows, setWindows] = useState<BusyWindow[]>([]);
  const [loading, setLoading] = useState(false);
  const tail = typeof aircraft === 'string' ? aircraft.trim().toUpperCase() : '';
  const visible = useMemo(
    () =>
      windows.filter((window) => {
        if (window.kind === 'passenger') return true;
        return tail !== '' && window.aircraft.trim().toUpperCase() === tail;
      }),
    [windows, tail],
  );
  windowsRef.current = visible;

  useEffect(() => {
    const tail = typeof aircraft === 'string' ? aircraft.trim() : '';
    if (!enabled || (!tail && documents.length === 0)) {
      setWindows((current) => (current.length === 0 ? current : []));
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const timer = window.setTimeout(() => {
      void getAvailability({
        aircraft: tail || undefined,
        documents,
        exclude: excludeId,
      }).then((result) => {
        if (cancelled) return;
        setLoading(false);
        setWindows(result.ok ? result.data.windows : []);
      });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [aircraft, documentList, documents, enabled, excludeId]);

  return (
    <BookingContext.Provider value={{ windows: visible, loading: tail ? loading : false }}>
      {children}
    </BookingContext.Provider>
  );
}
