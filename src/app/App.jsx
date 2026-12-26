import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './context/AuthContext'
import { ToastProvider } from './context/ToastContext'
import { isConfigured } from '../shared/lib/supabaseClient'
import Layout from './Layout'
import ProtectedRoute from './ProtectedRoute'
import RoleRoute from './RoleRoute'
import Login from './Login'
import Individuals from '../features/individuals/Individuals'
import Settings from '../features/settings/Settings'
import Registrations from '../features/registrations/Registrations'
import Format from '../features/stages/Format'
import Audit from '../features/audit/Audit'
import Content from '../features/content/Content'
import Team from '../features/users/Team'
import Teams from '../features/standings/Teams'
import Universities from '../features/universities/Universities'
import Live from '../features/live/Live'
import Schedule from '../features/schedule/Schedule'
import FreeFireRooms from '../features/ff-rooms/FreeFireRooms'
import Tournaments from '../features/editions/Tournaments'

export default function App() {
  if (!isConfigured) {
    return (
      <div className="screen-center">
        <div className="card" style={{ maxWidth: 480 }}>
          <h2>Supabase no configurado</h2>
          <p>Crea un archivo <code>.env</code> con <code>VITE_SUPABASE_URL</code> y <code>VITE_SUPABASE_ANON_KEY</code> (ver <code>.env.example</code>) y reinicia el servidor.</p>
        </div>
      </div>
    )
  }
  return (
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route element={<ProtectedRoute />}>
              <Route element={<Layout />}>
                <Route element={<RoleRoute />}>
                  <Route index element={<Registrations />} />
                  <Route path="solo" element={<FreeFireRooms />} />
                  <Route path="torneos" element={<Tournaments />} />
                  <Route path="individuales" element={<Individuals />} />
                  <Route path="inscripciones" element={<Navigate to="/" replace />} />
                  <Route path="formato" element={<Format />} />
                  <Route path="equipos" element={<Teams />} />
                  <Route path="universidades" element={<Universities />} />
                  <Route path="envivo" element={<Live />} />
                  <Route path="cronograma" element={<Schedule />} />
                  <Route path="contenido" element={<Content />} />
                  <Route path="configuracion" element={<Settings />} />
                  <Route path="equipo" element={<Team />} />
                  <Route path="auditoria" element={<Audit />} />
                </Route>
              </Route>
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  )
}
