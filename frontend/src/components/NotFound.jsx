import { Link } from 'react-router-dom';
import { Compass } from 'lucide-react';

// Friendly "page not found" screen. Rendered inside the app shell for unknown
// URLs (the catch-all route) and by RouteError for 404 route errors.
function NotFound() {
  return (
    <div className='flex min-h-[70vh] flex-col items-center justify-center gap-3 px-4 text-center'>
      <div className='rounded-full border border-zinc-300 dark:border-zinc-700 p-4'>
        <Compass size={32} className='text-zinc-900 dark:text-gray-100' />
      </div>
      <h1 className='text-xl font-bold text-zinc-900 dark:text-gray-100'>This page isn&apos;t here</h1>
      <p className='max-w-sm text-sm text-zinc-500 dark:text-zinc-400'>
        The link may be broken, or the page may have been removed.
      </p>
      <div className='mt-2 flex items-center gap-2'>
        <Link
          to='/'
          className='rounded-lg ig-gradient px-4 py-2 text-sm font-semibold text-white transition-opacity hover:opacity-90'
        >
          Back to the feed
        </Link>
        <Link
          to='/explore'
          className='rounded-lg bg-zinc-200 dark:bg-zinc-800 px-4 py-2 text-sm font-semibold text-zinc-900 dark:text-gray-100'
        >
          Explore
        </Link>
      </div>
    </div>
  );
}

export default NotFound;
