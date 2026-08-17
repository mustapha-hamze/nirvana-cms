import { type ReactNode } from 'react'
import { BrowserRouter, Routes, Route, Navigate, useParams } from 'react-router-dom'
import { useAppSelector } from './store/hooks'
import { selectIsAuthenticated, selectUser } from './store/authSlice'
import Login from './pages/Login'
import Applications from './pages/Applications'
import SuperAdmins from './pages/SuperAdmins'
import Dashboard from './pages/Dashboard'
import AppUsers from './pages/AppUsers'
import Contents from './pages/Contents'
import ContentForm from './pages/ContentForm'
import Pages from './pages/Pages'
import PageForm from './pages/PageForm'
import Categories from './pages/Categories'
import Tags from './pages/Tags'
import Authors from './pages/Authors'
import Menus from './pages/Menus'
import MenuDetail from './pages/MenuDetail'
import BookingDashboard from './pages/booking/BookingDashboard'
import Properties from './pages/booking/Properties'
import PropertyDetail from './pages/booking/PropertyDetail'
import Amenities from './pages/booking/Amenities'
import Reservations from './pages/booking/Reservations'
import ReservationDetail from './pages/booking/ReservationDetail'
import AdminLayout from './components/AdminLayout'

function ProtectedRoute({ children, roles }: { children: ReactNode; roles?: string[] }) {
  const isAuthenticated = useAppSelector(selectIsAuthenticated)
  const user = useAppSelector(selectUser)
  const { id } = useParams<{ id: string }>()

  if (!isAuthenticated) return <Navigate to="/login" replace />
  if (roles && user && !roles.includes(user.role)) return <Navigate to="/login" replace />
  // Staff may only enter the admin panel for an application they're assigned to.
  if (id && user && user.role !== 'SuperAdmin') {
    const hasAccess = user.applications.some((a) => a._id === id)
    if (!hasAccess) return <Navigate to="/login" replace />
  }
  return <>{children}</>
}

function RootRedirect() {
  const isAuthenticated = useAppSelector(selectIsAuthenticated)
  const user = useAppSelector(selectUser)

  if (!isAuthenticated) return <Navigate to="/login" replace />
  if (user?.role === 'SuperAdmin') return <Navigate to="/applications" replace />
  if (user && user.applications.length > 0) {
    return <Navigate to={`/applications/${user.applications[0]._id}/dashboard`} replace />
  }
  return <Navigate to="/login" replace />
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route
          path="/applications"
          element={
            <ProtectedRoute roles={['SuperAdmin']}>
              <Applications />
            </ProtectedRoute>
          }
        />
        <Route
          path="/super-admins"
          element={
            <ProtectedRoute roles={['SuperAdmin']}>
              <SuperAdmins />
            </ProtectedRoute>
          }
        />
        <Route
          path="/applications/:id"
          element={
            <ProtectedRoute roles={['SuperAdmin', 'WebSiteAdmin', 'WebSiteContentCreator']}>
              <AdminLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<Dashboard />} />
          <Route
            path="users"
            element={
              <ProtectedRoute roles={['SuperAdmin']}>
                <AppUsers />
              </ProtectedRoute>
            }
          />
          <Route path="contents" element={<Contents />} />
          <Route path="contents/create" element={<ContentForm />} />
          <Route path="contents/:contentId/edit" element={<ContentForm />} />
          <Route path="pages" element={<Pages />} />
          <Route path="pages/create" element={<PageForm />} />
          <Route path="pages/:pageId/edit" element={<PageForm />} />
          <Route
            path="categories"
            element={
              <ProtectedRoute roles={['SuperAdmin', 'WebSiteAdmin']}>
                <Categories />
              </ProtectedRoute>
            }
          />
          <Route
            path="tags"
            element={
              <ProtectedRoute roles={['SuperAdmin', 'WebSiteAdmin']}>
                <Tags />
              </ProtectedRoute>
            }
          />
          <Route
            path="authors"
            element={
              <ProtectedRoute roles={['SuperAdmin', 'WebSiteAdmin']}>
                <Authors />
              </ProtectedRoute>
            }
          />
          <Route
            path="menus"
            element={
              <ProtectedRoute roles={['SuperAdmin', 'WebSiteAdmin']}>
                <Menus />
              </ProtectedRoute>
            }
          />
          <Route
            path="menus/:menuId"
            element={
              // MenuDetail's own category management is admin-only (checked
              // client-side via isAppAdmin), but ContentCreators need to
              // reach this route too to manage item content/availability —
              // see the permission decision in the plan.
              <ProtectedRoute roles={['SuperAdmin', 'WebSiteAdmin', 'WebSiteContentCreator']}>
                <MenuDetail />
              </ProtectedRoute>
            }
          />
          {/* Booking module: readable by any staff role, same as Contents/
              Pages — mutating actions (create/edit/delete/approve) are
              gated client-side via isAppAdmin and server-side via
              userIsAppAdmin, not by route access. */}
          <Route path="booking" element={<BookingDashboard />} />
          <Route path="booking/properties" element={<Properties />} />
          <Route path="booking/properties/:propertyId" element={<PropertyDetail />} />
          <Route path="booking/amenities" element={<Amenities />} />
          <Route path="booking/reservations" element={<Reservations />} />
          <Route path="booking/reservations/:reservationId" element={<ReservationDetail />} />
        </Route>
        <Route path="/" element={<RootRedirect />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
