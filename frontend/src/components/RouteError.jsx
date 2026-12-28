import { useEffect } from 'react';
import { isRouteErrorResponse, useRouteError } from 'react-router-dom';
import NotFound from './NotFound';
import { reportClientError } from '@/lib/reportError';

// errorElement for every top-level route: replaces React Router's default
// developer error screen. A 404 route error shows the not-found page; anything
// else (a render error inside a route) shows a recoverable message and is
// reported when crash reporting is configured (lib/reportError.js).
function RouteError() {
  const error = useRouteError();
  const notFound = isRouteErrorResponse(error) && error.status === 404;

  useEffect(() => {
    if (notFound) return;
    console.error('Route crashed:', error);
    reportClientError(isRouteErrorResponse(error) ? new Error(`${error.status} ${error.statusText}`) : error);
  }, [error, notFound]);

  if (notFound) {
    return (
      <div className='min-h-dvh bg-white dark:bg-black'>
        <NotFound />
      </div>
    );
  }

  return (
    <div className='flex min-h-dvh flex-col items-center justify-center gap-3 bg-white dark:bg-black px-4 text-center'>
      <p className='text-lg font-semibold text-zinc-900 dark:text-gray-100'>Something went wrong.</p>
      <p className='text-sm text-zinc-500 dark:text-zinc-400'>Try reloading the page.</p>
      <div className='mt-2 flex items-center gap-2'>
        <button
          onClick={() => window.location.reload()}
          className='cursor-pointer rounded-lg bg-blue-500 hover:bg-blue-600 px-4 py-2 text-sm font-semibold text-white'
        >
          Reload
        </button>
        <a
          href='/'
          className='rounded-lg bg-zinc-200 dark:bg-zinc-800 px-4 py-2 text-sm font-semibold text-zinc-900 dark:text-gray-100'
        >
          Back to the feed
        </a>
      </div>
    </div>
  );
}

export default RouteError;
