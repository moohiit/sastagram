import { useState } from 'react';
import { Compass, Heart, Home, LogIn, LogOut, MessageCircle, PlusSquare, Search } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from './ui/avatar';
import axios from 'axios';
import { Link, useLocation } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import useLogout from '@/hooks/useLogout';
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover';
import { markAllRead } from '@/redux/rtnSlice';
import NotificationItem from './NotificationItem';
import ThemeToggle from './ThemeToggle';
import PropTypes from 'prop-types';

const itemClass =
  'flex items-center gap-4 w-full rounded-lg p-3 my-0.5 cursor-pointer hover:bg-zinc-100 dark:hover:bg-zinc-900 transition-colors text-zinc-900 dark:text-gray-100';

// Desktop/tablet navigation: 244px sidebar >=1264px, 72px icon rail 768-1263px,
// hidden below 768px (TopBar + BottomNav take over).
function LeftSidebar({ openCreate }) {
  const location = useLocation();
  const dispatch = useDispatch();
  const logout = useLogout();
  const { user } = useSelector(store => store.auth);
  const { notifications = [], unreadCount = 0 } = useSelector(store => store.notification) || {};
  const [notifOpen, setNotifOpen] = useState(false);

  // Mark everything read on the server and zero the badge
  const markNotificationsRead = async () => {
    dispatch(markAllRead());
    try {
      await axios.patch('/api/v1/notification/read', {}, { withCredentials: true });
    } catch (error) {
      console.log(error);
    }
  };

  const isActive = (path) =>
    path === '/' ? location.pathname === '/' : location.pathname.startsWith(path);

  const navItems = user
    ? [
        { text: 'Home', path: '/', icon: Home },
        { text: 'Search', path: '/search', icon: Search },
        { text: 'Explore', path: '/explore', icon: Compass },
        { text: 'Messages', path: '/messages', icon: MessageCircle },
      ]
    : [
        { text: 'Home', path: '/', icon: Home },
        { text: 'Search', path: '/search', icon: Search },
        { text: 'Explore', path: '/explore', icon: Compass },
      ];

  const label = (text, active) => (
    <span className={`hidden min-[1264px]:inline text-[15px] ${active ? 'font-bold' : ''}`}>
      {text}
    </span>
  );

  const profileActive = isActive(`/profile/${user?._id}`);

  return (
    <aside className='hidden md:flex fixed left-0 top-0 z-30 h-screen w-[72px] min-[1264px]:w-[244px] flex-col border-r border-zinc-200 dark:border-zinc-800 bg-white dark:bg-black px-3 pt-6 pb-5'>
      <Link
        to='/'
        className='flex items-center gap-2 px-3 py-3 mb-4 text-zinc-900 dark:text-gray-100'
        title='SastaGram'
      >
        {/* The app's own mark (same file as the favicon) */}
        <img src='/favicon.svg' alt='' width={28} height={28} className='h-7 w-7 shrink-0' />
        <span className='hidden min-[1264px]:inline font-bold text-xl tracking-tight ig-gradient-text'>
          SastaGram
        </span>
      </Link>

      <nav className='flex flex-col flex-1'>
        {navItems.map(({ text, path, icon: Icon }) => {
          const active = isActive(path);
          return (
            <Link key={text} to={path} title={text} aria-label={text} className={itemClass}>
              <Icon size={26} strokeWidth={active ? 2.5 : 2} className='shrink-0' />
              {label(text, active)}
            </Link>
          );
        })}

        {user && (
        <>
        <Popover
          open={notifOpen}
          onOpenChange={(isOpen) => {
            setNotifOpen(isOpen);
            if (isOpen) markNotificationsRead();
          }}
        >
          <PopoverTrigger asChild>
            <button type='button' title='Notifications' aria-label='Notifications' className={itemClass}>
              <span className='relative shrink-0'>
                <Heart
                  size={26}
                  strokeWidth={notifOpen ? 2.5 : 2}
                  fill={notifOpen ? 'currentColor' : 'none'}
                />
                {unreadCount > 0 && (
                  <span className='absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 flex items-center justify-center rounded-full bg-red-500 text-white text-[11px] font-semibold leading-none'>
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </span>
              {label('Notifications', notifOpen)}
            </button>
          </PopoverTrigger>
          <PopoverContent side='right' align='start' className='w-80 max-h-96 overflow-y-auto'>
            <h3 className='font-semibold text-base mb-2'>Notifications</h3>
            {notifications.length === 0 ? (
              <p className='text-sm text-zinc-500 dark:text-zinc-400'>No new notification</p>
            ) : (
              notifications.map((notification) => (
                <NotificationItem key={notification._id} notification={notification} />
              ))
            )}
          </PopoverContent>
        </Popover>

        <button type='button' onClick={openCreate} title='Create' aria-label='Create' className={itemClass}>
          <PlusSquare size={26} className='shrink-0' />
          {label('Create', false)}
        </button>

        <Link
          to={`/profile/${user?._id}`}
          title='Profile'
          aria-label='Profile'
          className={itemClass}
        >
          <Avatar className={`h-8 w-8 shrink-0 ${profileActive ? 'ring-2 ring-zinc-900 dark:ring-gray-100' : ''}`}>
            <AvatarImage src={user?.profilePicture} alt={user?.username} />
            <AvatarFallback>{user?.username?.[0]?.toUpperCase() || 'U'}</AvatarFallback>
          </Avatar>
          {label('Profile', profileActive)}
        </Link>
        </>
        )}

        {!user && (
          <div className='mt-4 flex flex-col items-center min-[1264px]:items-stretch gap-3 px-1'>
            <Link
              to='/login'
              title='Log in'
              aria-label='Log in'
              className='flex items-center justify-center gap-2 rounded-lg bg-blue-500 hover:bg-blue-600 text-white font-semibold text-sm h-10 w-10 min-[1264px]:w-full transition-colors'
            >
              <LogIn size={20} className='shrink-0' />
              <span className='hidden min-[1264px]:inline'>Log in</span>
            </Link>
            <Link
              to='/signup'
              className='hidden min-[1264px]:block text-center text-sm font-semibold text-blue-400 hover:text-blue-300'
            >
              Sign up
            </Link>
          </div>
        )}
      </nav>

      <ThemeToggle variant='row' className={itemClass} label={label} />
      {user && (
        <button type='button' onClick={() => logout()} title='Logout' aria-label='Logout' className={itemClass}>
          <LogOut size={26} className='shrink-0' />
          {label('Logout', false)}
        </button>
      )}
    </aside>
  );
}

LeftSidebar.propTypes = {
  openCreate: PropTypes.func,
};

export default LeftSidebar;
