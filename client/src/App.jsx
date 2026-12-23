import { Routes, Route, Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import { SocketProvider } from './context/SocketContext';
import PwaInstallBanner from './components/PwaInstallBanner';
import { LogoMark } from './components/Logo';
import LandingPage from './pages/LandingPage';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import HomePage from './pages/HomePage';
import LobbyPage from './pages/LobbyPage';
import RoomPage from './pages/RoomPage';
import FriendsPage from './pages/FriendsPage';
import InviteJoinPage from './pages/InviteJoinPage';
import { safeRedirect } from './utils/redirect';

function PageLoader({ label = '正在打开自习室...' }) {
  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-paper">
      <div className="flex flex-col items-center text-center animate-fade-in">
        <LogoMark className="h-12 w-12" />
        <div className="mt-5 h-5 w-5 animate-spin rounded-full border-2 border-brand-600 border-t-transparent" />
        <p className="mt-3 text-sm text-ink-400">{label}</p>
      </div>
    </div>
  );
}

function PrivateRoute() {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <PageLoader />;
  if (!user) {
    const redirect = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/login?redirect=${redirect}`} replace />;
  }
  return (
    <>
      <SocketProvider>
        <Outlet />
      </SocketProvider>
      <PwaInstallBanner />
    </>
  );
}

function GuestRoute({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <PageLoader />;
  if (user) {
    const redirect = new URLSearchParams(location.search).get('redirect');
    return <Navigate to={safeRedirect(redirect)} replace />;
  }
  return (
    <>
      {children}
      <PwaInstallBanner />
    </>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/login" element={<GuestRoute><LoginPage /></GuestRoute>} />
      <Route path="/register" element={<GuestRoute><RegisterPage /></GuestRoute>} />

      <Route element={<PrivateRoute />}>
        <Route path="/home" element={<HomePage />} />
        <Route path="/lobby" element={<LobbyPage />} />
        <Route path="/friends" element={<FriendsPage />} />
        <Route path="/invite/:token" element={<InviteJoinPage />} />
        <Route path="/room/:roomId" element={<RoomPage />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}