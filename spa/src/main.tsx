import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider, Navigate, Outlet } from 'react-router-dom';
import { NextIntlClientProvider } from 'next-intl';
import enMessages from '../../messages/en.json';
import { AuthProvider } from '@/contexts/AuthContext';
import { LocalGameProvider } from '@/store/LocalGameProvider';
import { NavHistory } from '@/components/NavHistory';
import { useNativeShell } from './lib/native';
import { Home } from './routes/Home';
import { Lobby } from './routes/Lobby';
import { PlayGame } from './routes/PlayGame';
import { LocalGame } from './routes/LocalGame';
import { JoinGame } from './routes/JoinGame';
import { AuthLayout } from './routes/AuthLayout';
import { Login } from './routes/Login';
import { Signup } from './routes/Signup';
import { Onboarding } from './routes/Onboarding';
import { Callback } from './routes/Callback';
import { About } from './routes/About';
import { Rules } from './routes/Rules';
import { Leaderboard } from './routes/Leaderboard';
import { Profile } from './routes/Profile';
import { ProfileUser } from './routes/ProfileUser';
import { Privacy } from './routes/Privacy';
import './styles/fonts.css';
import './styles/native.css';
import '@/app/globals.css';

// Root layout: runs the native shell bootstrap (status bar, splash, deep links)
// inside router context (no-ops on web), holds the local match above the
// routes so it survives tab switches, and tracks in-app history depth.
function RootLayout() {
  useNativeShell();
  return (
    <LocalGameProvider>
      <NavHistory />
      <Outlet />
    </LocalGameProvider>
  );
}

const router = createBrowserRouter([
  {
    element: <RootLayout />,
    children: [
      { path: '/', element: <Home /> },
      { path: '/play', element: <Lobby /> },
      { path: '/play/local', element: <LocalGame /> },
      { path: '/play/:gameId', element: <PlayGame /> },
      { path: '/play/join/:code', element: <JoinGame /> },
      {
        element: <AuthLayout />,
        children: [
          { path: '/login', element: <Login /> },
          { path: '/signup', element: <Signup /> },
          { path: '/onboarding', element: <Onboarding /> },
        ],
      },
      { path: '/callback', element: <Callback /> },
      { path: '/about', element: <About /> },
      { path: '/rules', element: <Rules /> },
      { path: '/leaderboard', element: <Leaderboard /> },
      { path: '/profile', element: <Profile /> },
      { path: '/profile/:username', element: <ProfileUser /> },
      { path: '/privacy', element: <Privacy /> },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
]);

// The SPA is English-only for v1: shared components call next-intl's
// `useTranslations`/`useLocale`, so a static English catalog is provided here.
// `timeZone` is set explicitly to silence next-intl's environment-fallback warning.
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <NextIntlClientProvider
      locale="en"
      messages={enMessages}
      timeZone="UTC"
    >
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </NextIntlClientProvider>
  </StrictMode>,
);
