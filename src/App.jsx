import { useEffect, useState } from 'react'
import AuthPage from './components/AuthPage'
import Dashboard from './components/Dashboard'
import EmergencyContactsSetup from './components/EmergencyContactsSetup'
import { BrandShield } from './components/Icons'
import { fetchContacts, fetchCurrentUser, logoutUser } from './utils/api'
import './App.css'

function App() {
  const [user, setUser] = useState(null)
  const [contacts, setContacts] = useState([])
  const [editingContacts, setEditingContacts] = useState(false)
  const [checkingSession, setCheckingSession] = useState(true)

  useEffect(() => {
    let active = true
    async function restoreSession() {
      const currentUser = await fetchCurrentUser()
      if (!active) return
      if (currentUser) {
        setUser(currentUser)
        const res = await fetchContacts()
        if (!active) return
        if (res.ok) {
          setContacts(res.contacts)
        }
      }
      setCheckingSession(false)
    }
    restoreSession()
    return () => {
      active = false
    }
  }, [])

  async function handleAuthenticated(authenticatedUser) {
    const res = await fetchContacts()
    setContacts(res.ok ? res.contacts : [])
    setEditingContacts(false)
    setUser(authenticatedUser)
  }

  function handleContactsSaved(savedContacts, updatedUser) {
    setContacts(savedContacts)
    if (updatedUser) {
      setUser(updatedUser)
    } else {
      setUser((prev) =>
        prev ? { ...prev, setupCompleted: true, contactCount: savedContacts.length } : prev,
      )
    }
    setEditingContacts(false)
  }

  async function handleLogout() {
    await logoutUser()
    setUser(null)
    setContacts([])
    setEditingContacts(false)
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

  const needsSetup = !user.setupCompleted || contacts.length < 2
  if (needsSetup || editingContacts) {
    return (
      <EmergencyContactsSetup
        user={user}
        initialContacts={contacts}
        isEditing={!needsSetup && editingContacts}
        onCompleted={handleContactsSaved}
        onCancel={() => setEditingContacts(false)}
        onLogout={handleLogout}
      />
    )
  }

  return (
    <Dashboard
      user={user}
      contacts={contacts}
      onEditContacts={() => setEditingContacts(true)}
      onLogout={handleLogout}
    />
  )
}

export default App
