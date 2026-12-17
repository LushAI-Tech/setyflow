import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router'
import { AppShell } from './components/AppShell'
import { AuthSessionSync } from './components/AuthSessionSync'
import { ConfirmProvider } from './components/ConfirmProvider'
import { RedirectIfAuthenticated, RequireAdmin, RequireAuth } from './components/RouteGuards'
import { AdminCatalogPage } from './pages/AdminCatalogPage'
import { AdminCatalogSongPage } from './pages/AdminCatalogSongPage'
import { AdminCatalogChartPage } from './pages/AdminCatalogChartPage'
import { AuthorsPage } from './pages/AuthorsPage'
import { AuthorPage } from './pages/AuthorPage'
import { AdminAuthorsPage } from './pages/AdminAuthorsPage'
import { AdminAuthorPage } from './pages/AdminAuthorPage'
import { BandPage } from './pages/BandPage'
import { BandsPage } from './pages/BandsPage'
import { JoinBandPage } from './pages/JoinBandPage'
import { ForgotPasswordPage } from './pages/ForgotPasswordPage'
import { LivePage } from './pages/LivePage'
import { LoginPage } from './pages/LoginPage'
import { ResetPasswordPage } from './pages/ResetPasswordPage'
import { SetlistPage } from './pages/SetlistPage'
import { SetlistsPage } from './pages/SetlistsPage'
import { SignUpPage } from './pages/SignUpPage'
import { SongPage } from './pages/SongPage'
import { ChartEditorPage } from './pages/ChartEditorPage'
import { SongsPage } from './pages/SongsPage'
import { ProfilePage } from './pages/ProfilePage'
import { VerifyEmailPage } from './pages/VerifyEmailPage'
import { PublicSetlistPage } from './pages/PublicSetlistPage'
import { PublicLiveViewPage } from './pages/PublicLiveViewPage'

/** `/songs…` became `/my-songs…` and `/bands…` `/my-bands…`: keep the rest of the path and the query (`?band=`, `?writer=`). */
function RenamedRouteRedirect() {
  const { pathname, search, hash } = useLocation()
  return <Navigate to={pathname.replace(/^\/(songs|bands)/, '/my-$1') + search + hash} replace />
}

function App() {
  return (
    <BrowserRouter>
      {/* Loads /auth/me and mirrors the user into the zustand auth store. */}
      <AuthSessionSync />
      <ConfirmProvider>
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
            <Route path="my-songs" element={<SongsPage />} />
            <Route path="my-songs/:songId" element={<SongPage />} />
            <Route path="my-songs/:songId/chart" element={<ChartEditorPage />} />
            {/* Old addresses (bookmarks, history) still land on the right page. */}
            <Route path="songs/*" element={<RenamedRouteRedirect />} />
            <Route path="authors" element={<AuthorsPage />} />
            <Route path="authors/:writerId" element={<AuthorPage />} />
            <Route path="my-bands" element={<BandsPage />} />
            <Route path="profile" element={<ProfilePage />} />
            <Route path="my-bands/:bandId" element={<BandPage />} />
            {/* Old links. */}
            <Route path="bands/*" element={<RenamedRouteRedirect />} />
            <Route
              path="admin/catalog"
              element={
                <RequireAdmin>
                  <AdminCatalogPage />
                </RequireAdmin>
              }
            />
            <Route
              path="admin/catalog/authors"
              element={
                <RequireAdmin>
                  <AdminAuthorsPage />
                </RequireAdmin>
              }
            />
            <Route
              path="admin/catalog/authors/:writerId"
              element={
                <RequireAdmin>
                  <AdminAuthorPage />
                </RequireAdmin>
              }
            />
            <Route
              path="admin/catalog/:catalogSongId"
              element={
                <RequireAdmin>
                  <AdminCatalogSongPage />
                </RequireAdmin>
              }
            />
            <Route
              path="admin/catalog/:catalogSongId/chart"
              element={
                <RequireAdmin>
                  <AdminCatalogChartPage />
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
          {/* From an email, so it may open on a device that isn't signed in. */}
          <Route path="/verify-email" element={<VerifyEmailPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          {/* A band's invite link: opens signed out too, then sign up or log in to join. */}
          <Route path="/join/:slug/:token" element={<JoinBandPage />} />
          <Route path="/join/:token" element={<JoinBandPage />} />
          {/* Public links: anyone, signed in or not. */}
          <Route path="/s/:slug/:token" element={<PublicSetlistPage />} />
          <Route path="/s/:slug/:token/live" element={<PublicLiveViewPage />} />
          {/* Links without the setlist's name: older ones, and names with no plain letters. */}
          <Route path="/s/:token" element={<PublicSetlistPage />} />
          <Route path="/s/:token/live" element={<PublicLiveViewPage />} />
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
          <Route
            path="/forgot-password"
            element={
              <RedirectIfAuthenticated>
                <ForgotPasswordPage />
              </RedirectIfAuthenticated>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </ConfirmProvider>
    </BrowserRouter>
  )
}

export default App
