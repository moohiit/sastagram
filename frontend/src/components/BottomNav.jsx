import { Link, useLocation } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { Compass, Heart, Home, PlusSquare, Search } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from './ui/avatar';
import PropTypes from 'prop-types';

// Mobile-only (< 768px) fixed bottom navigation.
// Notifications navigates to /notifications, which marks everything read.
function BottomNav({ openCreate }) {
  const location = useLocation();
  const { user } = useSelector(store => store.auth);
  const { unreadCount = 0 } = useSelector(store => store.notification) || {};

  const isActive = (path) =>
    path === '/' ? location.pathname === '/' : location.pathname.startsWith(path);

  const iconProps = (path) => ({
    size: 26,
    strokeWidth: isActive(path) ? 2.5 : 2,
  });

  const itemClass = 'flex flex-1 items-center justify-center py-2.5 text-zinc-900 dark:text-gray-100';

  if (!user) {
    return (
      <nav className='md:hidden fixed bottom-0 inset-x-0 z-30 flex items-center border-t border-zinc-200 dark:border-zinc-800 bg-white dark:bg-black'>
        <Link to='/' aria-label='Home' className={itemClass}>
          <Home {...iconProps('/')} />
        </Link>
        <Link to='/search' aria-label='Search' className={itemClass}>
          <Search {...iconProps('/search')} />
        </Link>
        <Link to='/explore' aria-label='Explore' className={itemClass}>
          <Compass {...iconProps('/explore')} />
        </Link>
        <div className='flex flex-1 items-center justify-center py-1.5'>
          <Link
            to='/login'
            className='rounded-lg bg-blue-500 hover:bg-blue-600 px-4 py-1.5 text-sm font-semibold text-white transition-colors'
          >
            Log in
          </Link>
        </div>
      </nav>
    );
  }

  return (
    <nav className='md:hidden fixed bottom-0 inset-x-0 z-30 flex border-t border-zinc-200 dark:border-zinc-800 bg-white dark:bg-black'>
      <Link to='/' aria-label='Home' className={itemClass}>
        <Home {...iconProps('/')} />
      </Link>
      <Link to='/explore' aria-label='Explore' className={itemClass}>
        <Compass {...iconProps('/explore')} />
      </Link>
      <button type='button' onClick={openCreate} aria-label='Create' className={itemClass}>
        <PlusSquare size={26} />
      </button>
      <Link to='/notifications' aria-label='Notifications' className={itemClass}>
        <span className='relative'>
          <Heart
            {...iconProps('/notifications')}
            fill={isActive('/notifications') ? 'currentColor' : 'none'}
          />
          {unreadCount > 0 && (
            <span className='absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 flex items-center justify-center rounded-full bg-red-500 text-white text-[11px] font-semibold leading-none'>
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </span>
      </Link>
      <Link to={`/profile/${user?._id}`} aria-label='Profile' className={itemClass}>
        <Avatar
          className={`h-7 w-7 ${isActive(`/profile/${user?._id}`) ? 'ring-2 ring-zinc-900 dark:ring-gray-100' : ''}`}
        >
          <AvatarImage src={user?.profilePicture} alt={user?.username} />
          <AvatarFallback>{user?.username?.[0]?.toUpperCase() || 'U'}</AvatarFallback>
        </Avatar>
      </Link>
    </nav>
  );
}

BottomNav.propTypes = {
  openCreate: PropTypes.func,
};

export default BottomNav;
