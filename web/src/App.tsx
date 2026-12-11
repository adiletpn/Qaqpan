import { BrowserRouter, Navigate, Route, Routes, useParams } from 'react-router-dom'
import BankApp from './phone/BankApp'
import Director from './pages/Director'
import Stage from './pages/Stage'
import Try from './pages/Try'
import BankPage from './pages/BankConsole'

// «/» opens the self-guided tour at once; /stage, /bank, /director stay for the live demo but are not linked.
// /phone/:id — the app full-screen on a real phone (open the link on any device, or add it to the home screen)
function PhonePage() {
  const { id = 'aigerim' } = useParams()
  return (
    <div className="min-h-[100dvh] bg-slate-50">
      <div className="mx-auto h-[100dvh] max-w-md pt-[env(safe-area-inset-top)]"><BankApp clientId={id} /></div>
    </div>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Try />} />
        <Route path="/try" element={<Try />} />
        <Route path="/stage" element={<Stage />} />
        <Route path="/bank" element={<BankPage />} />
        <Route path="/director" element={<Director />} />
        <Route path="/phone/:id" element={<PhonePage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
