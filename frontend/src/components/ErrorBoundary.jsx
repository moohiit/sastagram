import React from 'react';
import { reportClientError } from '@/lib/reportError';
import PropTypes from 'prop-types';

// Top-level crash guard: a render error anywhere shows a recoverable screen
// instead of a white page. Errors are logged to the console and, when
// VITE_ERROR_REPORT_URL was set at build time, reported (lib/reportError.js).
class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    console.error('App crashed:', error, info?.componentStack);
    reportClientError(error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className='flex flex-col items-center justify-center min-h-dvh gap-3 bg-white dark:bg-black text-center px-4'>
          <p className='text-lg font-semibold text-zinc-900 dark:text-gray-100'>Something went wrong.</p>
          <p className='text-sm text-zinc-500 dark:text-zinc-400'>Try reloading the page.</p>
          <button
            onClick={() => window.location.reload()}
            className='mt-2 rounded-lg bg-blue-500 hover:bg-blue-600 px-4 py-2 text-sm font-semibold text-white cursor-pointer'
          >
            Reload
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

ErrorBoundary.propTypes = {
  children: PropTypes.node,
};

export default ErrorBoundary;
