import { useState } from 'react';
import axios from 'axios';
import { Link } from 'react-router-dom';
import { Loader2, MailCheck } from 'lucide-react';
import { Input } from './ui/input';
import { Button } from './ui/button';
import { Label } from './ui/label';
import BuiltBy from './BuiltBy';

const EMAIL_REGEX = /^\S+@\S+\.\S+$/;

// Asks for an email address and requests a reset link. The server answers the
// same way whether or not the address has an account.
const ForgotPassword = () => {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState('');

  const submit = async e => {
    e.preventDefault();
    if (!EMAIL_REGEX.test(email.trim())) {
      setError('Enter a valid email address.');
      return;
    }
    try {
      setLoading(true);
      setError('');
      const res = await axios.post('/api/v1/user/password/forgot', { email: email.trim() });
      setDone(res.data.message);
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
            Forgot your password?
          </h1>
          {done ? (
            <div className='mt-4 flex flex-col items-center gap-3 text-center' role='status'>
              <MailCheck className='h-10 w-10 text-emerald-500' aria-hidden='true' />
              <p className='text-sm text-zinc-600 dark:text-zinc-300'>{done}</p>
              <p className='text-xs text-zinc-500 dark:text-zinc-400'>Check the spam folder too. Nothing arrived? Wait a minute and try again.</p>
            </div>
          ) : (
            <>
              <p className='mb-6 text-center text-sm text-zinc-500 dark:text-zinc-400'>
                Enter the email address of your account and we&apos;ll send you a link to choose a new password.
              </p>
              <form onSubmit={submit} noValidate className='flex flex-col gap-4'>
                <div>
                  <Label htmlFor='forgot-email' className='text-sm font-semibold text-zinc-900 dark:text-gray-100'>
                    Email
                  </Label>
                  <Input
                    id='forgot-email'
                    type='email'
                    autoComplete='email'
                    value={email}
                    onChange={e => { setEmail(e.target.value); setError(''); }}
                    className='mt-1 focus-visible:ring-transparent'
                    aria-invalid={Boolean(error)}
                  />
                  {error ? <p className='mt-1 text-xs text-red-500'>{error}</p> : null}
                </div>
                <Button type='submit' disabled={loading} className='ig-gradient font-semibold text-white hover:opacity-90 transition-opacity'>
                  {loading ? <Loader2 className='mr-2 h-4 w-4 animate-spin' /> : null}
                  Send reset link
                </Button>
              </form>
            </>
          )}
        </div>
        <div className='rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-black p-4 text-center text-sm text-zinc-900 dark:text-gray-100'>
          <Link to='/login' className='font-semibold text-blue-400 hover:text-blue-300'>Back to log in</Link>
        </div>
        <BuiltBy className='mt-1 text-center text-xs' />
      </div>
    </div>
  );
};

export default ForgotPassword;
