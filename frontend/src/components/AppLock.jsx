// Asks for the app's own password (set in Settings) before opening it.
import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { Lock } from 'lucide-react';
import { API } from '../App';

const AppLock = ({ app, title, onBack, children }) => {
  const [state, setState] = useState('checking'); // checking | locked | open
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    axios.get(`${API}/auth/locks`)
      .then((r) => setState(r.data[app] ? 'locked' : 'open'))
      .catch(() => { setError('Could not check the password. Try again.'); setState('locked'); });
  }, [app]);

  const unlock = async (e) => {
    e.preventDefault();
    try {
      await axios.post(`${API}/auth/unlock`, { app, password });
      setState('open');
    } catch (err) {
      setError(err.response?.status === 401 ? 'Wrong password' : 'Could not check the password');
      setPassword('');
    }
  };

  if (state === 'open') return children;
  if (state === 'checking') return null;
  return (
    <div className="h-screen flex flex-col hub-bg items-center justify-center p-4">
      <form onSubmit={unlock} className="rs-login-card bg-white text-slate-900 rounded-2xl p-8 w-full max-w-md shadow-2xl space-y-4" data-testid="app-lock">
        <h2 className="text-2xl font-extrabold flex items-center gap-2"><Lock className="w-6 h-6" /> {title}</h2>
        <input type="password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Enter password"
          className="w-full px-4 py-3 bg-slate-50 border border-slate-300 rounded-xl" data-testid="app-lock-password" />
        {error && <p className="text-rose-600 font-semibold" data-testid="app-lock-error">{error}</p>}
        <div className="flex gap-3">
          <button type="button" onClick={onBack} className="flex-1 py-3 rounded-xl border border-slate-300 font-bold">Back</button>
          <button type="submit" className="flex-1 py-3 rounded-xl bg-indigo-600 text-white font-bold" data-testid="app-lock-open">Open</button>
        </div>
      </form>
    </div>
  );
};

export default AppLock;
