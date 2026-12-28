import React, { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useNavigate } from 'react-router-dom';
import axios from 'axios';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import { setAuthUser } from '@/redux/authSlice';
import { cdn } from '@/lib/cdn';
import { DEMO_HINT, isDemoUser } from '@/lib/demo';
import { Avatar, AvatarFallback, AvatarImage } from './ui/avatar';
import { Button } from './ui/button';
import { Textarea } from './ui/textarea';
import { Label } from './ui/label';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './ui/select';

const EditProfile = () => {
  const { user } = useSelector(store => store.auth);
  const fileRef = useRef();
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const [loading, setLoading] = useState(false);
  // The shared demo account keeps its profile (the server refuses edits)
  const demo = isDemoUser(user);
  const [preview, setPreview] = useState(null); // object URL for a newly chosen photo
  const [input, setInput] = useState({
    profilePicture: null, // File — only appended when the user picks a new photo
    bio: user?.bio || '',
    gender: user?.gender || '',
  });

  // Revoke the preview object URL when it changes / on unmount
  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  const fileChangeHandler = e => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('Please choose an image file.');
      return;
    }
    setInput(prev => ({ ...prev, profilePicture: file }));
    setPreview(URL.createObjectURL(file));
  };

  const editProfileHandler = async () => {
    try {
      setLoading(true);
      const formData = new FormData();
      formData.append('bio', input.bio);
      formData.append('gender', input.gender);
      if (input.profilePicture) {
        formData.append('profilePicture', input.profilePicture);
      }
      const response = await axios.post('/api/v1/user/profile/edit', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        withCredentials: true,
      });
      if (response.data.success) {
        dispatch(
          setAuthUser({
            ...user,
            bio: response.data.user.bio,
            gender: response.data.user.gender,
            profilePicture: response.data.user.profilePicture,
          })
        );
        toast.success(response.data.message);
        navigate(`/profile/${user?._id}`);
      }
    } catch (error) {
      console.error(error);
      toast.error(error.response?.data?.message || 'Could not update profile.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className='mx-auto w-full max-w-[470px] px-4 py-6'>
      <h1 className='mb-4 text-xl font-bold text-zinc-900 dark:text-gray-100'>Edit profile</h1>
      {demo && (
        <p className='mb-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100'>
          The shared demo account keeps its photo and bio. Create a free account to edit a
          profile of your own.
        </p>
      )}
      <section className='flex flex-col gap-6 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-black p-4'>
        {/* Avatar + change photo */}
        <div className='flex items-center justify-between gap-3 rounded-lg bg-zinc-100 dark:bg-zinc-900 p-4'>
          <div className='flex min-w-0 items-center gap-4'>
            <Link to={`/profile/${user?._id}`}>
              <Avatar className='h-11 w-11'>
                <AvatarImage
                  src={preview || cdn(user?.profilePicture, 100)}
                  alt={user?.username}
                />
                <AvatarFallback>{user?.username?.[0]?.toUpperCase() || 'U'}</AvatarFallback>
              </Avatar>
            </Link>
            <div className='min-w-0'>
              <p className='truncate text-sm font-semibold text-zinc-900 dark:text-gray-100'>
                <Link to={`/profile/${user?._id}`}>{user?.username}</Link>
              </p>
              {user?.bio ? (
                <p className='truncate text-sm text-zinc-500 dark:text-zinc-400'>{user.bio}</p>
              ) : null}
            </div>
          </div>
          <input
            onChange={fileChangeHandler}
            type='file'
            accept='image/*'
            className='hidden'
            ref={fileRef}
          />
          <Button
            onClick={() => fileRef.current?.click()}
            disabled={demo}
            title={demo ? DEMO_HINT : undefined}
            className='h-8 shrink-0 bg-blue-500 font-semibold text-white hover:bg-blue-600'
          >
            Change photo
          </Button>
        </div>

        {/* Bio */}
        <div>
          <Label htmlFor='edit-bio' className='text-sm font-semibold text-zinc-900 dark:text-gray-100'>
            Bio
          </Label>
          <Textarea
            id='edit-bio'
            value={input.bio}
            onChange={e => setInput(prev => ({ ...prev, bio: e.target.value }))}
            placeholder='Tell people about yourself'
            disabled={demo}
            className='mt-1 focus-visible:ring-transparent'
          />
        </div>

        {/* Gender */}
        <div>
          <Label className='text-sm font-semibold text-zinc-900 dark:text-gray-100'>Gender</Label>
          <Select
            defaultValue={input.gender || undefined}
            onValueChange={value => setInput(prev => ({ ...prev, gender: value }))}
          >
            <SelectTrigger className='mt-1 w-[180px]'>
              <SelectValue placeholder='Select gender' />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value='male'>Male</SelectItem>
                <SelectItem value='female'>Female</SelectItem>
                <SelectItem value='other'>Other</SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>

        {/* Submit */}
        <div className='flex justify-end'>
          <Button
            onClick={editProfileHandler}
            disabled={loading || demo}
            title={demo ? DEMO_HINT : undefined}
            className='h-8 bg-blue-500 font-semibold text-white hover:bg-blue-600'
          >
            {loading ? (
              <>
                <Loader2 className='mr-2 h-4 w-4 animate-spin' />
                Saving...
              </>
            ) : (
              'Submit'
            )}
          </Button>
        </div>
      </section>
    </div>
  );
};

export default EditProfile;
