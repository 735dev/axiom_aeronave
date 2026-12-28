import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { RequireAuth, RequirePermission } from '@/features/auth/components/Guards';
import { PERMISSIONS } from '@/shared/auth/permissions';
import { AppLayout } from '@/shared/components/layout/AppLayout';

const LoginPage = lazy(() =>
  import('@/features/auth/pages/LoginPage').then((m) => ({ default: m.LoginPage })),
);
const NotificationsPage = lazy(() =>
  import('@/features/notifications/pages/NotificationsPage').then((m) => ({
    default: m.NotificationsPage,
  })),
);
const UsersPage = lazy(() =>
  import('@/features/users/pages/UsersPage').then((m) => ({ default: m.UsersPage })),
);
const RolesPage = lazy(() =>
  import('@/features/roles/pages/RolesPage').then((m) => ({ default: m.RolesPage })),
);
const TicketsPage = lazy(() =>
  import('@/features/tickets/pages/TicketsPage').then((m) => ({ default: m.TicketsPage })),
);
const TicketDetailPage = lazy(() =>
  import('@/features/tickets/pages/TicketDetailPage').then((m) => ({ default: m.TicketDetailPage })),
);
const CatalogsRoute = lazy(() =>
  import('@/app/pages/CatalogsRoute').then((m) => ({ default: m.CatalogsRoute })),
);
const NewPasswordPage = lazy(() =>
  import('@/features/auth/pages/NewPasswordPage').then((m) => ({ default: m.NewPasswordPage })),
);
const ProfilePage = lazy(() =>
  import('@/features/auth/pages/ProfilePage').then((m) => ({ default: m.ProfilePage })),
);
const ModulesPage = lazy(() =>
  import('@/features/roles/pages/ModulesPage').then((m) => ({ default: m.ModulesPage })),
);
const PermissionsPage = lazy(() =>
  import('@/features/roles/pages/PermissionsPage').then((m) => ({ default: m.PermissionsPage })),
);
const AuditPage = lazy(() =>
  import('@/features/audit/pages/AuditPage').then((m) => ({ default: m.AuditPage })),
);
const AnalyticsPage = lazy(() =>
  import('@/features/tickets/pages/AnalyticsPage').then((m) => ({ default: m.AnalyticsPage })),
);
const ReviewPage = lazy(() =>
  import('@/features/tickets/pages/ReviewPage').then((m) => ({ default: m.ReviewPage })),
);
const ReconciliationPage = lazy(() =>
  import('@/features/tickets/pages/ReconciliationPage').then((m) => ({
    default: m.ReconciliationPage,
  })),
);
const ClientsPage = lazy(() =>
  import('@/features/clients/pages/ClientsPage').then((m) => ({ default: m.ClientsPage })),
);
const PersonsPage = lazy(() =>
  import('@/features/clients/pages/PersonsPage').then((m) => ({ default: m.PersonsPage })),
);
const PassengersSearchPage = lazy(() =>
  import('@/features/tickets/pages/PassengersSearchPage').then((m) => ({
    default: m.PassengersSearchPage,
  })),
);
const FlightFormatsPage = lazy(() =>
  import('@/features/tickets/pages/FlightFormatsPage').then((m) => ({
    default: m.FlightFormatsPage,
  })),
);
const RulesPage = lazy(() =>
  import('@/features/tickets/pages/RulesPage').then((m) => ({ default: m.RulesPage })),
);
const CalendarPage = lazy(() =>
  import('@/features/calendar/pages/CalendarPage').then((m) => ({ default: m.CalendarPage })),
);

export function AppRoutes() {
  return (
    <Suspense fallback={null}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/clave" element={<NewPasswordPage />} />

        <Route
          path="/tickets/:id/formatos"
          element={
            <RequireAuth>
              <RequirePermission permission={PERMISSIONS.ticketsView}>
                <FlightFormatsPage />
              </RequirePermission>
            </RequireAuth>
          }
        />

        <Route element={<RequireAuth><AppLayout /></RequireAuth>}>
          <Route path="/" element={<Navigate to="/tickets" replace />} />
          <Route path="/avisos" element={<RequirePermission permission={PERMISSIONS.notificationsView}><NotificationsPage /></RequirePermission>} />
          <Route path="/perfil" element={<ProfilePage />} />
          <Route
            path="/tickets"
            element={
              <RequirePermission permission={PERMISSIONS.ticketsView}>
                <TicketsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/tickets/:id"
            element={
              <RequirePermission permission={PERMISSIONS.ticketsView}>
                <TicketDetailPage />
              </RequirePermission>
            }
          />
          <Route
            path="/pasajeros"
            element={
              <RequirePermission permission={PERMISSIONS.passengersView}>
                <PassengersSearchPage />
              </RequirePermission>
            }
          />
          <Route
            path="/clientes"
            element={
              <RequirePermission permission={PERMISSIONS.clientsView}>
                <ClientsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/personas"
            element={
              <RequirePermission permission={PERMISSIONS.personsView}>
                <PersonsPage />
              </RequirePermission>
            }
          />
          <Route path="/bitacora-rapida" element={<Navigate to="/tickets" replace />} />
          <Route
            path="/usuarios"
            element={
              <RequirePermission permission={PERMISSIONS.usersView}>
                <UsersPage />
              </RequirePermission>
            }
          />
          <Route
            path="/roles"
            element={
              <RequirePermission permission={PERMISSIONS.rolesView}>
                <RolesPage />
              </RequirePermission>
            }
          />
          <Route
            path="/modulos"
            element={
              <RequirePermission permission={PERMISSIONS.rolesManage}>
                <ModulesPage />
              </RequirePermission>
            }
          />
          <Route
            path="/permisos"
            element={
              <RequirePermission permission={PERMISSIONS.rolesManage}>
                <PermissionsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/catalogos"
            element={
              <RequirePermission permission={PERMISSIONS.catalogsView}>
                <CatalogsRoute />
              </RequirePermission>
            }
          />
          <Route
            path="/analitica"
            element={
              <RequirePermission permission={PERMISSIONS.analyticsView}>
                <AnalyticsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/auditoria"
            element={
              <RequirePermission permission={PERMISSIONS.auditView}>
                <AuditPage />
              </RequirePermission>
            }
          />
          <Route
            path="/validacion"
            element={
              <RequirePermission permission={PERMISSIONS.reviewValidate}>
                <ReviewPage />
              </RequirePermission>
            }
          />
          <Route
            path="/conciliacion"
            element={
              <RequirePermission permission={PERMISSIONS.reconciliationView}>
                <ReconciliationPage />
              </RequirePermission>
            }
          />
          <Route
            path="/reglas"
            element={
              <RequirePermission permission={PERMISSIONS.rulesManage}>
                <RulesPage />
              </RequirePermission>
            }
          />
          <Route
            path="/calendario"
            element={
              <RequirePermission permission={PERMISSIONS.calendarView}>
                <CalendarPage />
              </RequirePermission>
            }
          />
          <Route path="/tipos-ticket" element={<Navigate to="/catalogos?tipo=ticket_types" replace />} />
          <Route path="/estados" element={<Navigate to="/catalogos?tipo=statuses" replace />} />
        </Route>

        <Route path="/operaciones" element={<Navigate to="/tickets" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}
