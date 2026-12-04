import { useState } from 'react';
import { useAuth } from '../components/Shell.jsx';

export default function SignIn() {
  const { signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await signIn(email.trim(), password);
    } catch (err) {
      setError(err.message || 'That did not work. Try again.');
    } finally {
      setBusy(false);
    }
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
              <h3>Sign in</h3>
              <div className="sub">Use the account your administrator set up.</div>
            </div>
          </div>

          <div className="card-body" style={{ display: 'grid', gap: 14 }}>
            <div className={'field' + (error ? ' err' : '')}>
              <label htmlFor="email">Email</label>
              <input id="email" className="ctrl" type="email" autoComplete="username"
                value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" />
            </div>
            <div className={'field' + (error ? ' err' : '')}>
              <label htmlFor="password">Password</label>
              <input id="password" className="ctrl" type="password" autoComplete="current-password"
                value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" />
              {error && <div className="msg">{error}</div>}
            </div>
          </div>

          <div className="card-foot">
            <span style={{ fontSize: 11.5, color: 'var(--ink-3)' }}>Seeded demo: admin@example.com / admin1234</span>
            <div className="right">
              <button className="btn btn-primary" type="submit" disabled={busy}>
                {busy ? 'Signing in…' : 'Sign in'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
