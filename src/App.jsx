import { useEffect, useState } from 'react'
import AuthPage from './components/AuthPage'
import Dashboard from './components/Dashboard'
import { BrandShield } from './components/Icons'
import { fetchCurrentUser, logoutUser } from './utils/api'
import './App.css'

function App() {
  const [user, setUser] = useState(null)
  const [checkingSession, setCheckingSession] = useState(true)

  useEffect(() => {
    let active = true
    async function restoreSession() {
      const currentUser = await fetchCurrentUser()
      if (!active) return
      setUser(currentUser)
      setCheckingSession(false)
    }
    restoreSession()
    return () => {
      active = false
    }
  }, [])

  function handleAuthenticated(authenticatedUser) {
    setUser(authenticatedUser)
  }

  async function handleLogout() {
    await logoutUser()
    setUser(null)
  }

  if (checkingSession) {
    return (
      <div className="loading-screen">
        <div className="tricolor-bar" aria-hidden="true" />
        <div className="loading-card">
          <BrandShield size={44} />
          <strong>Bharat Rescue 112</strong>
          <span>Loading portal…</span>
        </div>
      </div>
    )
  }

  if (!user) {
    return <AuthPage onAuthenticated={handleAuthenticated} />
  }

  return <Dashboard user={user} onLogout={handleLogout} />
}

export default App
