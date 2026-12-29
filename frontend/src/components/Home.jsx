import useGetAllPost from '@/hooks/useGetAllPost';
import useGetSuggestedUsers from '@/hooks/useGetSuggestedUsers';
import useGetFollowings from '@/hooks/useGetFollowings';
import Posts from './Posts';
import RightSidebar from './RightSidebar';
import StoriesBar from './stories/StoriesBar';
import MessagesPill from './MessagesPill';
import { useSelector } from 'react-redux';
import WelcomeCard from './hero/WelcomeCard';

export default function Home() {
  useGetAllPost();
  useGetSuggestedUsers();
  useGetFollowings();
  const user = useSelector((store) => store.auth.user);

  return (
    <div className='flex justify-center gap-16 px-4'>
      <div className='w-full max-w-[470px]'>
        {!user && <WelcomeCard />}
        <StoriesBar />
        <Posts />
      </div>
      <aside className='hidden min-[1160px]:block w-[320px] shrink-0'>
        <RightSidebar />
      </aside>
      <MessagesPill />
    </div>
  );
}
