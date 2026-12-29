import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, Sparkles, X } from 'lucide-react';
import useDemoLogin from '@/hooks/useDemoLogin';
import Hero3D from './Hero3D';

const DISMISSED = 'sastagram:welcome-dismissed';

/**
 * The home page for someone who is not signed in: what SastaGram is, the 3D
 * scene, and the two ways in. It can be closed, and stays closed on this
 * device. Signed-in people never see it.
 */
export default function WelcomeCard() {
  const { startDemo, demoLoading } = useDemoLogin();
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem(DISMISSED) === '1';
    } catch {
      return false;
    }
  });
  if (hidden) return null;

  const dismiss = () => {
    setHidden(true);
    try {
      localStorage.setItem(DISMISSED, '1');
    } catch {
      /* private mode: closed for this visit only */
    }
  };

  return (
    <section className='relative mt-4 mb-2 overflow-hidden rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-gradient-to-br from-orange-50 via-pink-50 to-violet-50 dark:from-zinc-950 dark:via-fuchsia-950/40 dark:to-zinc-950'>
      <button
        type='button'
        onClick={dismiss}
        aria-label='Close the welcome card'
        className='absolute right-2 top-2 z-10 grid h-7 w-7 place-items-center rounded-full text-zinc-500 hover:bg-black/5 hover:text-zinc-900 dark:hover:bg-white/10 dark:hover:text-zinc-100'
      >
        <X className='h-4 w-4' />
      </button>
      <div className='flex flex-col items-center gap-1 sm:flex-row sm:items-center sm:gap-2'>
        <Hero3D className='aspect-square w-full max-w-[13rem] shrink-0 sm:max-w-[11.5rem] sm:order-last' />
        <div className='flex flex-col gap-3 px-5 pb-5 text-center sm:py-5 sm:pr-0 sm:text-left'>
          <div>
            <h2 className='text-2xl font-bold tracking-tight ig-gradient-text'>Welcome to SastaGram</h2>
            <p className='mt-1 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400'>
              Photos, stories, polls and chats, live. Scroll the public feed, or step inside with a
              ready-made sample account.
            </p>
          </div>
          <div className='flex flex-col gap-2 sm:flex-row'>
            <button
              type='button'
              onClick={startDemo}
              disabled={demoLoading}
              className='ig-gradient inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold text-white shadow-md shadow-pink-500/20 transition-opacity hover:opacity-90 disabled:opacity-60'
            >
              {demoLoading ? <Loader2 className='h-4 w-4 animate-spin' /> : <Sparkles className='h-4 w-4' />}
              {demoLoading ? 'Preparing the demo…' : 'Try the demo'}
            </button>
            <Link
              to='/signup'
              className='inline-flex items-center justify-center rounded-lg border border-zinc-300 bg-white/70 px-4 py-2 text-sm font-semibold text-zinc-900 hover:bg-white dark:border-zinc-700 dark:bg-zinc-900/70 dark:text-zinc-100 dark:hover:bg-zinc-900'
            >
              Sign up
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
