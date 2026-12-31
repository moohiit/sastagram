import { useMemo, useState } from 'react';
import axios from 'axios';
import { toast } from 'sonner';
import { useSelector } from 'react-redux';
import { Loader2, UserPlus } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../ui/dialog';
import { Avatar, AvatarFallback, AvatarImage } from '../ui/avatar';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import PropTypes from 'prop-types';
import { userShape } from '@/lib/propShapes';

// Group admin: add people you follow who are not in the group yet.
const AddMemberDialog = ({ open, onOpenChange, group, onAdded }) => {
  const { followings = [] } = useSelector((store) => store.auth);
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(null); // user id being added

  const memberIds = useMemo(() => new Set((group?.participants || []).map((p) => p._id)), [group]);
  const candidates = useMemo(() => {
    const q = query.trim().toLowerCase();
    return followings
      .filter((f) => f?._id && !memberIds.has(f._id))
      .filter((f) => !q || f.username?.toLowerCase().includes(q));
  }, [followings, memberIds, query]);

  const add = async (person) => {
    try {
      setAdding(person._id);
      const response = await axios.post(
        `/api/v1/message/group/${group._id}/members`,
        { userId: person._id },
        { withCredentials: true }
      );
      if (response.data.success) {
        toast.success(`${person.username} added`);
        onAdded?.(response.data.group);
      }
    } catch (error) {
      toast.error(error.response?.data?.message || 'Could not add this person');
    } finally {
      setAdding(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className='max-w-sm p-4'>
        <DialogTitle>Add people</DialogTitle>
        <DialogDescription className='text-xs'>
          People you follow can be added to “{group?.name}”.
        </DialogDescription>
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder='Search people you follow' />
        <div className='max-h-64 overflow-y-auto mt-1 flex flex-col gap-1'>
          {candidates.length === 0 ? (
            <p className='text-sm text-zinc-500 dark:text-zinc-400 py-4 text-center'>
              {followings.length ? 'Everyone you follow is already here.' : 'Follow people to add them to groups.'}
            </p>
          ) : (
            candidates.map((f) => (
              <div key={f._id} className='flex items-center gap-3 px-2 py-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-900'>
                <Avatar className='h-8 w-8'>
                  <AvatarImage src={f.profilePicture} />
                  <AvatarFallback>{f.username?.slice(0, 2)?.toUpperCase() || 'US'}</AvatarFallback>
                </Avatar>
                <span className='flex-1 text-sm text-zinc-900 dark:text-gray-100 truncate'>{f.username}</span>
                <Button
                  size='sm'
                  variant='secondary'
                  className='h-8'
                  disabled={Boolean(adding)}
                  onClick={() => add(f)}
                  aria-label={`Add ${f.username}`}
                >
                  {adding === f._id ? <Loader2 className='h-4 w-4 animate-spin' /> : <UserPlus className='h-4 w-4' />}
                </Button>
              </div>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};

AddMemberDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  onOpenChange: PropTypes.func.isRequired,
  group: PropTypes.shape({
    _id: PropTypes.string,
    name: PropTypes.string,
    participants: PropTypes.arrayOf(userShape),
  }),
  onAdded: PropTypes.func,
};

export default AddMemberDialog;
