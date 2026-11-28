import { StrictMode, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom'
import './index.css'
import Landing from './pages/Landing'
import Brief from './pages/Brief'
import Success from './pages/Success'
import { AuthProvider, RequireAdmin } from './lib/auth'

// Admin screens are split out so clients never download them.
const AdminLogin = lazy(() => import('./pages/admin/Login'))
const ResetPassword = lazy(() => import('./pages/admin/ResetPassword'))
const Dashboard = lazy(() => import('./pages/admin/Dashboard'))
const SubmissionDetail = lazy(() => import('./pages/admin/SubmissionDetail'))

function NotFound() {
  return (
    <div className="grid min-h-dvh place-items-center px-5 text-center">
      <div>
        <p className="text-sm text-muted">Error 404</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight">This page doesn’t exist.</h1>
        <Link to="/" className="btn-primary mt-8">Go to the start</Link>
      </div>
    </div>
  )
}

const Loading = () => (
  <div className="grid min-h-dvh place-items-center text-muted"><span className="spinner size-6" aria-label="Loading" /></div>
)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <Suspense fallback={<Loading />}>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/brief" element={<Brief />} />
          <Route path="/success/:ref" element={<Success />} />
          <Route
            path="/admin/*"
            element={
              <AuthProvider>
                <Routes>
                  <Route path="login" element={<AdminLogin />} />
                  <Route path="reset-password" element={<ResetPassword />} />
                  <Route index element={<RequireAdmin><Dashboard /></RequireAdmin>} />
                  <Route path="briefs/:id" element={<RequireAdmin><SubmissionDetail /></RequireAdmin>} />
                  <Route path="*" element={<NotFound />} />
                </Routes>
              </AuthProvider>
            }
          />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  </StrictMode>,
)
