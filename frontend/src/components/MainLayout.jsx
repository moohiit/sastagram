import React, { useState } from 'react';
import { Outlet } from 'react-router-dom';
import { useSelector } from 'react-redux';
import LeftSidebar from './LeftSidebar';
import TopBar from './TopBar';
import BottomNav from './BottomNav';
import CreatePost from './CreatePost';
import DemoBanner from './DemoBanner';
import { DEMO_BANNER_HEIGHT, isDemoUser } from '@/lib/demo';

/**
 * App shell:
 *  - < 768px: sticky TopBar + fixed BottomNav
 *  - 768–1263px: fixed 72px icon rail
 *  - >= 1264px: fixed 244px sidebar with labels
 * Pages render centered inside <Outlet/>; the shell owns all chrome offsets.
 * While logged in as the demo account a slim banner sits on top of the page;
 * its height is exposed as --demo-banner-h for pages that fill the viewport.
 * The content area fills what is left of the viewport: on phones that is the
 * height minus the TopBar (3.5rem) and the BottomNav (4rem).
 */
function MainLayout() {
  const [createOpen, setCreateOpen] = useState(false);
  const { user } = useSelector(store => store.auth);

  return (
    <div
      className='min-h-screen bg-white dark:bg-black text-zinc-900 dark:text-gray-100'
      style={isDemoUser(user) ? { '--demo-banner-h': DEMO_BANNER_HEIGHT } : undefined}
    >
      <TopBar />
      <LeftSidebar openCreate={() => setCreateOpen(true)} />

      <main className='md:pl-[72px] min-[1264px]:pl-[244px] pb-16 md:pb-0'>
        <DemoBanner />
        <div className='mx-auto w-full max-w-[1000px] min-h-[calc(100vh-7.5rem-var(--demo-banner-h,0px))] md:min-h-[calc(100vh-var(--demo-banner-h,0px))]'>
          <Outlet />
        </div>
      </main>

      <BottomNav openCreate={() => setCreateOpen(true)} />
      <CreatePost open={createOpen} setOpen={setCreateOpen} />
    </div>
  );
}

export default MainLayout;
