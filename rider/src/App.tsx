import React from 'react';
import { RiderProvider } from './context/RiderContext';
import { useAuth } from './hooks/useAuth';
import { AuthScreens } from './components/AuthScreens';
import { RiderDashboard } from './components/RiderDashboard';
import { LoadingOverlay } from './components/LoadingOverlay';

function AppContent() {
  const { authChecking, user } = useAuth();

  if (authChecking) {
    return <LoadingOverlay isOpen message="Loading your dashboard..." />;
  }

  if (!user) {
    return <AuthScreens />;
  }

  return <RiderDashboard />;
}

export default function App() {
  return (
    <RiderProvider>
      <AppContent />
    </RiderProvider>
  );
}

