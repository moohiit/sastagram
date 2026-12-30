import { useEffect, useState } from 'react';
import axios from 'axios';
import { toast } from 'sonner';
import { Link, useNavigate } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { Loader2 } from 'lucide-react';
import { setAuthUser } from '@/redux/authSlice';
import { Input } from './ui/input';
import { Button } from './ui/button';
import { Label } from './ui/label';
import BuiltBy from './BuiltBy';

// Opened from the email link: /reset-password#token=... The token is read from
// the part after "#" (never sent to a server by the browser) and then removed
// from the address bar so it does not stay in the history.
const readToken = () => new URLSearchParams(window.location.hash.slice(1)).get('token') || '';

const ResetPassword = () => {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const [token] = useState(readToken);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (window.location.hash) window.history.replaceState(null, '', window.location.pathname);
  }, []);

  const submit = async e => {
    e.preventDefault();
    if (password.length < 8) return setError('Use at least 8 characters.');
    if (password !== confirm) return setError('The two passwords do not match.');
    try {
      setLoading(true);
      setError('');
      const res = await axios.post('/api/v1/user/password/reset', { token, password }, { withCredentials: true });
      if (res.data.success) {
        dispatch(setAuthUser(res.data.user));
        toast.success(res.data.message);
        navigate('/');
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className='flex min-h-screen w-full items-center justify-center bg-white dark:bg-black px-4'>
      <div className='flex w-full max-w-sm flex-col gap-3'>
        <div className='rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-black p-8'>
          <h1 className='mb-2 text-center text-2xl font-bold tracking-tight text-zinc-900 dark:text-gray-100'>
            Choose a new password
          </h1>
          {!token ? (
            <p className='mt-4 text-center text-sm text-zinc-600 dark:text-zinc-300'>
              This page needs the link from the reset email.{' '}
              <Link to='/forgot-password' className='font-semibold text-blue-400 hover:text-blue-300'>Ask for a new link</Link>.
            </p>
          ) : (
            <form onSubmit={submit} noValidate className='mt-6 flex flex-col gap-4'>
              <div>
                <Label htmlFor='reset-password' className='text-sm font-semibold text-zinc-900 dark:text-gray-100'>New password</Label>
                <Input id='reset-password' type='password' autoComplete='new-password' value={password}
                  onChange={e => { setPassword(e.target.value); setError(''); }} className='mt-1 focus-visible:ring-transparent' />
              </div>
              <div>
                <Label htmlFor='reset-confirm' className='text-sm font-semibold text-zinc-900 dark:text-gray-100'>Type it again</Label>
                <Input id='reset-confirm' type='password' autoComplete='new-password' value={confirm}
                  onChange={e => { setConfirm(e.target.value); setError(''); }} className='mt-1 focus-visible:ring-transparent' />
              </div>
              {error ? (
                <p className='text-xs text-red-500' role='alert'>
                  {error}{' '}
                  {/expired|not valid/i.test(error) ? <Link to='/forgot-password' className='font-semibold text-blue-400'>Ask for a new link</Link> : null}
                </p>
              ) : null}
              <Button type='submit' disabled={loading} className='ig-gradient font-semibold text-white hover:opacity-90 transition-opacity'>
                {loading ? <Loader2 className='mr-2 h-4 w-4 animate-spin' /> : null}
                Save and log in
              </Button>
              <p className='text-center text-xs text-zinc-500 dark:text-zinc-400'>Every other device signed in to this account will be signed out.</p>
            </form>
          )}
        </div>
        <BuiltBy className='mt-1 text-center text-xs' />
      </div>
    </div>
  );
};

export default ResetPassword;
