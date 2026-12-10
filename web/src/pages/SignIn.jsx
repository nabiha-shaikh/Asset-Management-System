import { useState } from 'react';
import { useAuth } from '../components/Shell.jsx';

export default function SignIn() {
  const { signIn, verifySignIn } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [challengeId, setChallengeId] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);

    try {
      if (!challengeId) {
        const submittedEmail = String(formData.get('username') || '').trim();
        const submittedPassword = String(formData.get('password') || '');
        setEmail(submittedEmail);
        setPassword(submittedPassword);

        const result = await signIn(
          submittedEmail,
          submittedPassword
        );

        if (!result.challengeId) {
          throw new Error('The server did not start email verification. Please try again.');
        }

        setChallengeId(result.challengeId);
        setCode('');
      } else {
        await verifySignIn(challengeId, String(formData.get('code') || ''));
      }
    } catch (err) {
      setError(err.message || 'That did not work. Try again.');
    } finally {
      setBusy(false);
    }
  }

  function goBack() {
    setChallengeId('');
    setCode('');
    setError(null);
  }

  return (
    <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 20, background: 'var(--paper)' }}>
      <div style={{ width: 'min(400px, 100%)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 11, marginBottom: 22 }}>
          <div className="brand-mark">AR</div>
          <div>
            <div style={{ fontFamily: 'Archivo', fontWeight: 700, fontSize: 16 }}>Asset Register</div>
            <div className="eyebrow">Fixed assets</div>
          </div>
        </div>

        <form className="card" onSubmit={submit}>
          <div className="card-head">
            <div>
              <h3>{challengeId ? 'Check your email' : 'Sign in'}</h3>
              <div className="sub">
                {challengeId
                  ? 'Enter the 6-digit code sent to the email address on your account. The code expires in 5 minutes.'
                  : 'Use the account your administrator set up.'}
              </div>
            </div>
          </div>

          <div className="card-body" style={{ display: 'grid', gap: 14 }}>
            {!challengeId ? (
              <>
                <div className="field">
                  <label htmlFor="email">Email</label>
                  <input
                    id="email"
                    name="username"
                    className="ctrl"
                    type="email"
                    autoComplete="username"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    required
                    defaultValue={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@company.com"
                  />
                </div>

                <div className={'field' + (error ? ' err' : '')}>
                  <label htmlFor="password">Password</label>
                  <div className="signin-password">
                    <input
                      id="password"
                      name="password"
                      className="ctrl"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      required
                      defaultValue={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Your password"
                    />
                    <button
                      className="password-toggle"
                      type="button"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      aria-pressed={showPassword}
                      onClick={() => setShowPassword((visible) => !visible)}
                    >
                      {showPassword ? 'Hide' : 'Show'}
                    </button>
                  </div>
                  {error && <div className="msg">{error}</div>}
                </div>
              </>
            ) : (
              <div className={'field' + (error ? ' err' : '')}>
                <label htmlFor="code">6-digit email code</label>
                <input
                  id="code"
                  name="code"
                  className="ctrl"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="123456"
                />
                {error && <div className="msg">{error}</div>}
              </div>
            )}
          </div>

          <div className="card-foot">
            {challengeId && (
              <button className="btn" type="button" onClick={goBack} disabled={busy}>
                Back
              </button>
            )}

            <div className="right">
              <button className="btn btn-primary" type="submit" disabled={busy}>
                {busy
                  ? 'Please wait…'
                  : challengeId
                    ? 'Verify code'
                    : 'Sign in'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}