import { useState } from 'react'
import {
  getPasswordStrength,
  loginUser,
  normalizeEmail,
  registerUser,
  validateEmail,
  validateNewPassword,
} from '../utils/api'
import {
  AlertIcon,
  ArrowRightIcon,
  BrandShield,
  CheckCircleIcon,
  ClockIcon,
  EyeIcon,
  EyeOffIcon,
  LockIcon,
  MailIcon,
  PhoneIcon,
  ShieldCheckIcon,
} from './Icons'

const QUICK_NUMBERS = [
  { code: '100', label: 'Police' },
  { code: '101', label: 'Fire' },
  { code: '108', label: 'Ambulance' },
  { code: '1091', label: 'Women' },
]

export default function AuthPage({ onAuthenticated }) {
  const [mode, setMode] = useState('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  const strength = getPasswordStrength(password)
  const isRegister = mode === 'register'

  function switchMode(nextMode, options = {}) {
    setMode(nextMode)
    setError('')
    setNotice(options.notice ?? '')
    setPassword('')
    setConfirmPassword('')
    setShowPassword(false)
    setShowConfirmPassword(false)
    if (options.email !== undefined) {
      setEmail(options.email)
    }
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    setNotice('')

    const emailError = validateEmail(email)
    if (emailError) {
      setError(emailError)
      return
    }

    if (isRegister) {
      const passwordError = validateNewPassword(password)
      if (passwordError) {
        setError(passwordError)
        return
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match. Please re-enter your new password.')
        return
      }

      setIsSubmitting(true)
      const result = await registerUser(email, password)
      setIsSubmitting(false)

      if (!result.ok) {
        setError(result.error)
        return
      }

      switchMode('login', {
        email: normalizeEmail(email),
        notice:
          'Registration successful. Sign in with your email and the password you created.',
      })
      return
    }

    if (!password) {
      setError('Please enter your password.')
      return
    }

    setIsSubmitting(true)
    const result = await loginUser(email, password)
    setIsSubmitting(false)

    if (!result.ok) {
      setError(result.error)
      return
    }

    onAuthenticated(result.user)
  }

  return (
    <div className="auth-shell">
      <div className="tricolor-bar" aria-hidden="true" />

      <div className="auth-layout">
        <aside className="auth-brand-panel" aria-label="About Bharat Rescue 112">
          <div className="brand-panel-inner">
            <div className="brand-lockup">
              <BrandShield size={48} />
              <div>
                <p className="brand-eyebrow">Unified Emergency Portal</p>
                <h1 className="brand-title">Bharat Rescue 112</h1>
              </div>
            </div>

            <div className="brand-copy">
              <h2>One trusted number. Coordinated help across India.</h2>
              <p>
                Register with your email to access rapid incident reporting,
                essential helplines, and personal emergency readiness tools.
              </p>
            </div>

            <ul className="trust-list">
              <li>
                <span className="trust-icon">
                  <ClockIcon />
                </span>
                <div>
                  <strong>24×7 Emergency Access</strong>
                  <span>Instant directory for Police, Fire, Medical &amp; Disaster units</span>
                </div>
              </li>
              <li>
                <span className="trust-icon">
                  <ShieldCheckIcon />
                </span>
                <div>
                  <strong>Email-Verified Account</strong>
                  <span>Sign in securely using your registered email and password</span>
                </div>
              </li>
              <li>
                <span className="trust-icon">
                  <PhoneIcon />
                </span>
                <div>
                  <strong>Single National Code — 112</strong>
                  <span>One-tap dialing directly from your device in critical moments</span>
                </div>
              </li>
            </ul>

            <div className="quick-strip" aria-label="Emergency helpline numbers">
              {QUICK_NUMBERS.map((item) => (
                <a key={item.code} href={`tel:${item.code}`} className="quick-pill">
                  <span className="quick-code">{item.code}</span>
                  <span className="quick-label">{item.label}</span>
                </a>
              ))}
            </div>
          </div>
        </aside>

        <main className="auth-form-panel">
          <div className="auth-card">
            <div className="mobile-brand-badge">
              <BrandShield size={36} />
              <div>
                <strong>Bharat Rescue 112</strong>
                <span>Unified Emergency Response</span>
              </div>
            </div>

            <div className="auth-tabs" role="tablist" aria-label="Authentication mode">
              <button
                type="button"
                role="tab"
                id="tab-login"
                aria-selected={!isRegister}
                aria-controls="auth-form"
                className={`auth-tab ${!isRegister ? 'is-active' : ''}`}
                onClick={() => switchMode('login')}
              >
                Login
              </button>
              <button
                type="button"
                role="tab"
                id="tab-register"
                aria-selected={isRegister}
                aria-controls="auth-form"
                className={`auth-tab ${isRegister ? 'is-active' : ''}`}
                onClick={() => switchMode('register')}
              >
                Register
              </button>
            </div>

            <div className="auth-card-header">
              <h2>{isRegister ? 'Create your account' : 'Welcome back'}</h2>
              <p>
                {isRegister
                  ? 'Register using your email address and a new password.'
                  : 'Sign in with the email and password entered during registration.'}
              </p>
            </div>

            {notice && (
              <div className="alert-banner is-success" role="status">
                <CheckCircleIcon />
                <span>{notice}</span>
              </div>
            )}

            {error && (
              <div className="alert-banner is-error" role="alert">
                <AlertIcon />
                <span>{error}</span>
              </div>
            )}

            <form
              id="auth-form"
              className="auth-form"
              onSubmit={handleSubmit}
              noValidate
            >
              <div className="field-group">
                <label htmlFor="auth-email">Email address</label>
                <div className="input-wrap">
                  <MailIcon className="input-icon" />
                  <input
                    id="auth-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    placeholder="name@example.com"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="field-group">
                <label htmlFor="auth-password">
                  {isRegister ? 'New password' : 'Password'}
                </label>
                <div className="input-wrap">
                  <LockIcon className="input-icon" />
                  <input
                    id="auth-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={isRegister ? 'new-password' : 'current-password'}
                    placeholder={
                      isRegister
                        ? 'Minimum 8 characters with letters & numbers'
                        : 'Enter your password'
                    }
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                  />
                  <button
                    type="button"
                    className="icon-toggle"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOffIcon /> : <EyeIcon />}
                  </button>
                </div>

                {isRegister && password && (
                  <div className="strength-meter" aria-live="polite">
                    <div className="strength-bars" aria-hidden="true">
                      {[1, 2, 3, 4].map((level) => (
                        <span
                          key={level}
                          className={`strength-bar ${
                            strength.score >= level ? `score-${strength.score}` : ''
                          }`}
                        />
                      ))}
                    </div>
                    <span className={`strength-label score-${strength.score}`}>
                      {strength.label}
                    </span>
                  </div>
                )}
              </div>

              {isRegister && (
                <div className="field-group">
                  <label htmlFor="auth-confirm-password">Confirm new password</label>
                  <div className="input-wrap">
                    <LockIcon className="input-icon" />
                    <input
                      id="auth-confirm-password"
                      name="confirmPassword"
                      type={showConfirmPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      placeholder="Re-enter your new password"
                      value={confirmPassword}
                      onChange={(event) => setConfirmPassword(event.target.value)}
                      required
                    />
                    <button
                      type="button"
                      className="icon-toggle"
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                      aria-label={
                        showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'
                      }
                    >
                      {showConfirmPassword ? <EyeOffIcon /> : <EyeIcon />}
                    </button>
                  </div>
                </div>
              )}

              <button
                type="submit"
                className="btn-primary"
                disabled={isSubmitting}
              >
                <span>
                  {isSubmitting
                    ? 'Please wait…'
                    : isRegister
                      ? 'Create Account'
                      : 'Login to Portal'}
                </span>
                {!isSubmitting && <ArrowRightIcon />}
              </button>
            </form>

            <div className="auth-switch-row">
              {isRegister ? (
                <>
                  Already have an account?{' '}
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => switchMode('login')}
                  >
                    Login here
                  </button>
                </>
              ) : (
                <>
                  New to Bharat Rescue 112?{' '}
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => switchMode('register')}
                  >
                    Register with email
                  </button>
                </>
              )}
            </div>

            <div className="auth-emergency-note">
              <PhoneIcon />
              <span>
                Facing an immediate emergency? Call{' '}
                <a href="tel:112">112</a> directly — no account required.
              </span>
            </div>

            <p className="auth-storage-note">
              Secured with Node.js, Express.js &amp; MySQL — passwords are salted
              and hashed with scrypt.
            </p>
          </div>
        </main>
      </div>
    </div>
  )
}
