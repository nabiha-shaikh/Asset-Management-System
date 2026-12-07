import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, ReferenceProvider, Shell, useAuth } from './components/Shell.jsx';
import { ToastProvider } from './components/ui.jsx';

import SignIn from './pages/SignIn.jsx';
import Overview from './pages/Overview.jsx';
import EquipmentDetailPage from './pages/EquipmentDetail.jsx';
import EquipmentDetailSettings from './pages/EquipmentDetailSettings.jsx';
import UsersPage from './pages/users.jsx';
import AssetDetailPage from './pages/AssetDetail.jsx';
import AssetLabelsPage from './pages/AssetLabels.jsx';
import {
  AssetTypesPage, AuthoritiesPage, BusinessesPage, EmployeesPage, StationsPage, VendorsPage,
} from './pages/master.jsx';
import { ActivityPage, DisposalPage, MovementPage, RegisterAssetPage } from './pages/transactions.jsx';
import {
  ActivityReport, CategoryReport, DetailReport, DisposalReport,
  MasterReport, MovementReport, StationReport, SummaryReport, VendorReport,
} from './pages/reports.jsx';

function Gate() {
  const { user, checking, signOut } = useAuth();

  if (checking) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', color: 'var(--ink-3)', fontSize: 13 }}>
        Checking your session…
      </div>
    );
  }

  if (!user) return <SignIn />;

  return (
    <ReferenceProvider>
      <Routes>
        <Route element={<Shell user={user} onSignOut={signOut} />}>
          <Route index element={<Overview />} />
          
          <Route path="assets/:code" element={<AssetDetailPage />} />
          <Route path="labels" element={<AssetLabelsPage />} />
          <Route path="master/asset-types" element={<AssetTypesPage />} />
          <Route path="master/authorities" element={<AuthoritiesPage />} />
          <Route path="master/vendors" element={<VendorsPage />} />
          <Route path="master/stations" element={<StationsPage />} />
          <Route path="master/employees" element={<EmployeesPage />} />
          <Route path="master/businesses" element={<BusinessesPage />} />

          <Route path="users" element={<UsersPage />} />
          <Route path="equipment/settings" element={<EquipmentDetailSettings />} />
          <Route path="equipment/:section" element={<EquipmentDetailPage />} />

          <Route path="transactions/register" element={<RegisterAssetPage />} />
          <Route path="transactions/activity" element={<ActivityPage />} />
          <Route path="transactions/movement" element={<MovementPage />} />
          <Route path="transactions/disposal" element={<DisposalPage />} />

          <Route path="reports/category" element={<CategoryReport />} />
          <Route path="reports/summary" element={<SummaryReport />} />
          <Route path="reports/master" element={<MasterReport />} />
          <Route path="reports/movement" element={<MovementReport />} />
          <Route path="reports/activity" element={<ActivityReport />} />
          <Route path="reports/disposal" element={<DisposalReport />} />
          <Route path="reports/detail" element={<DetailReport />} />
          <Route path="reports/vendors" element={<VendorReport />} />
          <Route path="reports/stations" element={<StationReport />} />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </ReferenceProvider>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <Gate />
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}