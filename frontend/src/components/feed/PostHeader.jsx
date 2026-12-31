import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Avatar, AvatarImage, AvatarFallback } from '../ui/avatar'
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '../ui/dialog'
import { Loader2, MoreHorizontal } from 'lucide-react'
import { timeAgo } from '@/lib/utils'
import PropTypes from 'prop-types'
import { postShape } from '@/lib/propShapes'

// Post card header: avatar + username + relative time + "..." options menu.
function PostHeader({
  post,
  isOwn,
  isFollowing,
  deleting,
  onDelete,
  onEditCaption,
  onCopyLink,
  onToggleFollow,
}) {
  const [menuOpen, setMenuOpen] = useState(false)

  const menuItem =
    'w-full py-3 text-sm text-center cursor-pointer hover:bg-zinc-100 dark:hover:bg-zinc-900 transition-colors border-b border-zinc-200 dark:border-zinc-800 last:border-b-0'

  return (
    <div className='flex items-center justify-between px-3 py-2.5'>
      <div className='flex items-center gap-2 min-w-0'>
        <Link to={`/profile/${post?.author?._id}`}>
          <Avatar className='h-8 w-8'>
            <AvatarImage src={post?.author?.profilePicture} alt={post?.author?.username} />
            <AvatarFallback>
              {(post?.author?.username || 'U').slice(0, 2).toUpperCase()}
            </AvatarFallback>
          </Avatar>
        </Link>
        <div className='flex items-center gap-1.5 min-w-0'>
          <Link
            to={`/profile/${post?.author?._id}`}
            className='text-sm font-semibold text-zinc-900 dark:text-gray-100 truncate hover:opacity-70'
          >
            {post?.author?.username}
          </Link>
          <span className='text-zinc-500'>&middot;</span>
          <span className='text-xs text-zinc-500'>{timeAgo(post?.createdAt)}</span>
        </div>
      </div>

      <Dialog open={menuOpen} onOpenChange={setMenuOpen}>
        <DialogTrigger asChild>
          <button
            aria-label='Post options'
            className='cursor-pointer rounded-full p-1 hover:bg-zinc-100 dark:hover:bg-zinc-900 transition-colors text-zinc-900 dark:text-gray-100'
          >
            <MoreHorizontal size={20} />
          </button>
        </DialogTrigger>
        <DialogContent className='max-w-xs p-0 gap-0 rounded-xl overflow-hidden'>
          <DialogTitle className='hidden'>Post options</DialogTitle>
          <DialogDescription className='hidden'>Options for this post.</DialogDescription>
          {isOwn && (
            <button
              onClick={() => {
                if (!deleting) onDelete()
              }}
              className={`${menuItem} text-red-500 font-semibold`}
              disabled={deleting}
            >
              {deleting ? (
                <span className='inline-flex items-center gap-2 justify-center'>
                  <Loader2 className='h-4 w-4 animate-spin' /> Deleting...
                </span>
              ) : (
                'Delete'
              )}
            </button>
          )}
          {isOwn && (
            <button
              onClick={() => {
                setMenuOpen(false)
                onEditCaption()
              }}
              className={menuItem}
            >
              Edit caption
            </button>
          )}
          {!isOwn && (
            <button
              onClick={() => {
                setMenuOpen(false)
                onToggleFollow()
              }}
              className={`${menuItem} ${isFollowing ? 'text-red-500 font-semibold' : 'text-blue-400 font-semibold'}`}
            >
              {isFollowing ? 'Unfollow' : 'Follow'}
            </button>
          )}
          <button
            onClick={() => {
              setMenuOpen(false)
              onCopyLink()
            }}
            className={menuItem}
          >
            Copy link
          </button>
          <button onClick={() => setMenuOpen(false)} className={menuItem}>
            Cancel
          </button>
        </DialogContent>
      </Dialog>
    </div>
  )
}

PostHeader.propTypes = {
  post: postShape.isRequired,
  isOwn: PropTypes.bool,
  isFollowing: PropTypes.bool,
  deleting: PropTypes.bool,
  onDelete: PropTypes.func.isRequired,
  onEditCaption: PropTypes.func.isRequired,
  onCopyLink: PropTypes.func.isRequired,
  onToggleFollow: PropTypes.func.isRequired,
}

export default PostHeader
