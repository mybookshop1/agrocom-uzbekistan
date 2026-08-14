import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { LanguageProvider } from './i18n/LanguageContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { SidebarProvider } from './contexts/SidebarContext';
import { HighlightProvider } from './contexts/HighlightContext';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { DataProvider } from './store/DataContext';
import { ProtectedRoute } from './components/ProtectedRoute';
import { MainLayout } from './components/layout/MainLayout';
import { PuCounter } from './components/PuCounter';
import { LoginPage } from './pages/LoginPage';
import { RegionDashboard } from './pages/region/RegionDashboard';
import { DistrictDashboard } from './pages/district/DistrictDashboard';
import { DistrictMap } from './pages/district/DistrictMap';
import { FarmersList } from './pages/district/FarmersList';
import { DistrictAlerts } from './pages/district/DistrictAlerts';
import { FarmerDashboard } from './pages/farmer/FarmerDashboard';
import { PlotDetail } from './pages/plot/PlotDetail';
// Admin pages
import { AdminDashboard } from './pages/admin/AdminDashboard';
import { AdminDistricts } from './pages/admin/AdminDistricts';
import { AdminDistrictForm } from './pages/admin/AdminDistrictForm';
import { AdminDistrictDashboard } from './pages/admin/AdminDistrictDashboard';
import { AdminFarmers } from './pages/admin/AdminFarmers';
import { AdminFarmerForm } from './pages/admin/AdminFarmerForm';
import { AdminPlots } from './pages/admin/AdminPlots';
import { AdminPlotForm } from './pages/admin/AdminPlotForm';
import { AdminAgronomists } from './pages/admin/AdminAgronomists';
import { AdminAgronomistForm } from './pages/admin/AdminAgronomistForm';
import { AdminAccounts } from './pages/admin/AdminAccounts';
import { AdminStations } from './pages/admin/AdminStations';
// Agronomist pages
import { AgronomistDashboard } from './pages/agronomist/AgronomistDashboard';
import { AgronomistFarmerView } from './pages/agronomist/AgronomistFarmerView';

const RootRedirect = () => {
  const { user, isAuthenticated } = useAuth();
  if (!isAuthenticated || !user) return <Navigate to="/login" replace />;
  if (user.role === 'super_admin') return <Navigate to="/admin" replace />;
  if (user.role === 'district_admin') return <Navigate to={`/admin/district/${user.scopeId}`} replace />;
  if (user.role === 'region') return <Navigate to={`/region/${user.scopeId}`} replace />;
  if (user.role === 'district') return <Navigate to={`/district/${user.scopeId}`} replace />;
  if (user.role === 'agronomist') return <Navigate to="/agronomist/dashboard" replace />;
  return <Navigate to={`/farm/${user.scopeId}`} replace />;
};

function AppRoutes() {
  const { bootstrapping } = useAuth();
  if (bootstrapping) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: 'var(--bg-app)' }}>
        <div className="w-10 h-10 rounded-full border-2 border-emerald-500/30 border-t-emerald-500 animate-spin" />
      </div>
    );
  }
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      
      <Route element={<ProtectedRoute><MainLayout /></ProtectedRoute>}>
        {/* Hokimiyat dashboards */}
        <Route path="/region/:regionId" element={<RegionDashboard />} />
        <Route path="/district/:districtId" element={<DistrictDashboard />} />
        <Route path="/district/:districtId/map" element={<DistrictMap />} />
        <Route path="/district/:districtId/farmers" element={<FarmersList />} />
        <Route path="/district/:districtId/alerts" element={<DistrictAlerts />} />
        <Route path="/farm/:farmId" element={<FarmerDashboard />} />
        <Route path="/plot/:plotId" element={<PlotDetail />} />
        
        {/* Admin */}
        <Route path="/admin" element={<AdminDashboard />} />
        <Route path="/admin/districts" element={<AdminDistricts />} />
        <Route path="/admin/districts/new" element={<AdminDistrictForm />} />
        <Route path="/admin/districts/:districtId/edit" element={<AdminDistrictForm />} />
        <Route path="/admin/district/:districtId" element={<AdminDistrictDashboard />} />
        <Route path="/admin/farmers" element={<AdminFarmers />} />
        <Route path="/admin/farmers/new" element={<AdminFarmerForm />} />
        <Route path="/admin/farmers/:farmerId/edit" element={<AdminFarmerForm />} />
        <Route path="/admin/plots" element={<AdminPlots />} />
        <Route path="/admin/plots/new" element={<AdminPlotForm />} />
        <Route path="/admin/plots/:plotId/edit" element={<AdminPlotForm />} />
        <Route path="/admin/agronomists" element={<AdminAgronomists />} />
        <Route path="/admin/agronomists/new" element={<AdminAgronomistForm />} />
        <Route path="/admin/agronomists/:agronomistId/edit" element={<AdminAgronomistForm />} />
        <Route path="/admin/accounts" element={<AdminAccounts />} />
        <Route path="/admin/stations" element={<AdminStations />} />

        {/* Agronomist */}
        <Route path="/agronomist/dashboard" element={<AgronomistDashboard />} />
        <Route path="/agronomist/farmer/:farmId" element={<AgronomistFarmerView />} />
      </Route>
      
      <Route path="/" element={<RootRedirect />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <ThemeProvider>
        <SidebarProvider>
          <LanguageProvider>
            <AuthProvider>
              <DataProvider>
                <HighlightProvider>
                  <AppRoutes />
                  <PuCounter />
                </HighlightProvider>
              </DataProvider>
            </AuthProvider>
          </LanguageProvider>
        </SidebarProvider>
      </ThemeProvider>
    </BrowserRouter>
  );
}
