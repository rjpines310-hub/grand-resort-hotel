import { lazy, ReactNode, Suspense } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { PublicLayout } from './layouts/PublicLayout';
import { Home } from './pages/public/Home';
import { Rooms } from './pages/public/Rooms';
import { RoomDetail } from './pages/public/RoomDetail';
import { InquiryForm } from './pages/public/InquiryForm';
import { About, Amenities, Contact, Experiences, Offers } from './pages/public/Editorial';
import { ManageBooking, QuotationView } from './pages/public/GuestServices';
import { Login } from './pages/auth/Login';
import { Register } from './pages/auth/Register';
import { ForgotPassword } from './pages/auth/ForgotPassword';
import { ResetPassword } from './pages/auth/ResetPassword';
import { NotFound } from './pages/NotFound';

// The operations console is split out so guests never download it.
const page = <T extends Record<string, any>>(load: () => Promise<T>, name: keyof T) =>
  lazy(() => load().then(m => ({ default: m[name] })));

const AdminLayout = page(() => import('./layouts/AdminLayout'), 'AdminLayout');
const Dashboard = page(() => import('./pages/admin/Dashboard'), 'Dashboard');
const Reservations = page(() => import('./pages/admin/Reservations'), 'Reservations');
const Calendar = page(() => import('./pages/admin/Calendar'), 'Calendar');
const Inquiries = page(() => import('./pages/admin/Sales'), 'Inquiries');
const Quotations = page(() => import('./pages/admin/Sales'), 'Quotations');
const AdminRooms = page(() => import('./pages/admin/Rooms'), 'Rooms');
const RoomTypes = page(() => import('./pages/admin/RoomTypes'), 'RoomTypes');
const Guests = page(() => import('./pages/admin/Guests'), 'Guests');
const Housekeeping = page(() => import('./pages/admin/Housekeeping'), 'Housekeeping');
const Maintenance = page(() => import('./pages/admin/Maintenance'), 'Maintenance');
const Payments = page(() => import('./pages/admin/Finance'), 'Payments');
const Invoices = page(() => import('./pages/admin/Finance'), 'Invoices');
const Reports = page(() => import('./pages/admin/Reports'), 'Reports');
const Restaurant = page(() => import('./pages/admin/Restaurant'), 'Restaurant');
const Inventory = page(() => import('./pages/admin/Inventory'), 'Inventory');
const OTAIntegrations = page(() => import('./pages/admin/OTAIntegrations'), 'OTAIntegrations');
const CMS = page(() => import('./pages/admin/CMS'), 'CMS');
const Notifications = page(() => import('./pages/admin/Notifications'), 'Notifications');
const Settings = page(() => import('./pages/admin/Settings'), 'Settings');
const Promotions = page(() => import('./pages/admin/Promotions'), 'Promotions');
const RatePlans = page(() => import('./pages/admin/RatePlans'), 'RatePlans');
const Users = page(() => import('./pages/admin/Users'), 'Users');
const Profile = page(() => import('./pages/admin/Profile'), 'Profile');

const Spinner = () => (
  <div className="flex h-[60vh] items-center justify-center" role="status" aria-label="Loading">
    <Loader2 className="h-7 w-7 animate-spin text-hotel-forest" />
  </div>
);

function StaffOnly({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <Spinner />;
  if (!user) return <Navigate to={`/login?redirect=${encodeURIComponent(location.pathname)}`} replace />;
  return <>{children}</>;
}

const ADMIN_PAGES: Array<[string, ReactNode]> = [
  ['inquiries', <Inquiries />], ['quotations', <Quotations />], ['reservations', <Reservations />], ['calendar', <Calendar />],
  ['rooms', <AdminRooms />], ['room-types', <RoomTypes />], ['guests', <Guests />], ['housekeeping', <Housekeeping />],
  ['maintenance', <Maintenance />], ['payments', <Payments />], ['invoices', <Invoices />], ['reports', <Reports />],
  ['restaurant', <Restaurant />], ['inventory', <Inventory />], ['ota', <OTAIntegrations />], ['cms', <CMS />],
  ['notifications', <Notifications />], ['settings', <Settings />], ['promotions', <Promotions />], ['rate-plans', <RatePlans />],
  ['users', <Users />], ['profile', <Profile />],
];

export default function App() {
  return (
    <AuthProvider>
      <Suspense fallback={<Spinner />}>
        <Routes>
          <Route element={<PublicLayout />}>
            <Route path="/" element={<Home />} />
            <Route path="/rooms" element={<Rooms />} />
            <Route path="/rooms/:id" element={<RoomDetail />} />
            <Route path="/amenities" element={<Amenities />} />
            <Route path="/experiences" element={<Experiences />} />
            <Route path="/offers" element={<Offers />} />
            <Route path="/about" element={<About />} />
            <Route path="/contact" element={<Contact />} />
            <Route path="/inquiry" element={<InquiryForm />} />
            <Route path="/manage-booking" element={<ManageBooking />} />
            <Route path="/quotations/:reference" element={<QuotationView />} />
          </Route>

          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/dashboard" element={<Navigate to="/admin" replace />} />

          <Route path="/admin" element={<StaffOnly><AdminLayout /></StaffOnly>}>
            <Route index element={<Dashboard />} />
            {ADMIN_PAGES.map(([path, element]) => <Route key={path} path={path} element={element} />)}
          </Route>

          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </AuthProvider>
  );
}
