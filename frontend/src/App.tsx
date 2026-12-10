import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { AppShell } from './components/AppShell'
import { AuthSessionSync } from './components/AuthSessionSync'
import { RedirectIfAuthenticated, RequireAdmin, RequireAuth } from './components/RouteGuards'
import { AdminCatalogPage } from './pages/AdminCatalogPage'
import { BandPage } from './pages/BandPage'
import { BandsPage } from './pages/BandsPage'
import { LivePage } from './pages/LivePage'
import { LoginPage } from './pages/LoginPage'
import { SetlistPage } from './pages/SetlistPage'
import { SetlistsPage } from './pages/SetlistsPage'
import { SignUpPage } from './pages/SignUpPage'
import { SongPage } from './pages/SongPage'
import { SongsPage } from './pages/SongsPage'

function App() {
  return (
    <BrowserRouter>
      {/* Loads /auth/me and mirrors the user into the zustand auth store. */}
      <AuthSessionSync />
      <Routes>
        {/* Signed-in app, inside the header/nav shell. */}
        <Route
          element={
            <RequireAuth>
              <AppShell />
            </RequireAuth>
          }
        >
          <Route index element={<SetlistsPage />} />
          <Route path="setlists/:setlistId" element={<SetlistPage />} />
          <Route path="songs" element={<SongsPage />} />
          <Route path="songs/:songId" element={<SongPage />} />
          <Route path="bands" element={<BandsPage />} />
          <Route path="bands/:bandId" element={<BandPage />} />
          <Route
            path="admin/catalog"
            element={
              <RequireAdmin>
                <AdminCatalogPage />
              </RequireAdmin>
            }
          />
        </Route>
        {/* Live mode is full screen: no shell. */}
        <Route
          path="/setlists/:setlistId/live"
          element={
            <RequireAuth>
              <LivePage />
            </RequireAuth>
          }
        />
        <Route
          path="/login"
          element={
            <RedirectIfAuthenticated>
              <LoginPage />
            </RedirectIfAuthenticated>
          }
        />
        <Route
          path="/signup"
          element={
            <RedirectIfAuthenticated>
              <SignUpPage />
            </RedirectIfAuthenticated>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}

export default App
