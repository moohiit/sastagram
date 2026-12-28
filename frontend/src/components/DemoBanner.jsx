import { useSelector } from 'react-redux';
import useLogout from '@/hooks/useLogout';

// Slim strip shown while logged in as the shared demo account. It stays in
// view (under the TopBar on phones) so it is always clear this is a sandbox.
// Its height (h-10) is published as --demo-banner-h by MainLayout for
// full-height pages (Chat); keep it in step with DEMO_BANNER_HEIGHT.

function DemoBanner() {
  const { user } = useSelector(store => store.auth);
  const logout = useLogout();
  if (!user?.isDemo) return null;

  return (
    <div
      role='status'
      className='sticky top-14 md:top-0 z-20 flex h-10 items-center justify-center gap-3 border-b border-amber-300 bg-amber-50 px-3 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100'
    >
      <p className='min-w-0 truncate'>
        <span className='font-semibold'>Demo account</span>
        <span className='hidden sm:inline'>
          {' '}
          &middot; what you post here is private and is wiped for the next visitor
        </span>
      </p>
      <button
        type='button'
        onClick={() => logout({ to: '/signup', silent: true })}
        className='shrink-0 cursor-pointer rounded-md ig-gradient px-2.5 py-1 font-semibold text-white transition-opacity hover:opacity-90'
      >
        Create your own account
      </button>
    </div>
  );
}

export default DemoBanner;
