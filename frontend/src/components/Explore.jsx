import { useCallback, useEffect, useRef, useState } from 'react'
import axios from 'axios'
import { Heart, Loader2, MessageCircle, Play } from 'lucide-react'
import { cdn } from '@/lib/cdn'
import CommentDialog from './CommentDialog'

const PAGE_SIZE = 30

// Engagement-ranked (gravity score), not just newest-first
const fetchPage = (cursor) =>
  axios.get('/api/v1/post/explore', {
    params: { limit: PAGE_SIZE, ...(cursor ? { cursor } : {}) },
    withCredentials: true,
  })

// Explore: engagement-ranked grid, more posts load as you scroll.
function Explore() {
  const [posts, setPosts] = useState([])
  const [nextCursor, setNextCursor] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [moreError, setMoreError] = useState(false)
  const [selectedPost, setSelectedPost] = useState(null)
  const [open, setOpen] = useState(false)
  const sentinelRef = useRef(null)
  const loadingRef = useRef(false)
  const cursorRef = useRef(null)
  cursorRef.current = nextCursor
  const moreErrorRef = useRef(false)
  moreErrorRef.current = moreError

  const fetchPosts = useCallback(async () => {
    setLoading(true)
    setError(false)
    try {
      const response = await fetchPage(null)
      if (response.data.success) {
        setPosts(response.data.posts || [])
        setNextCursor(response.data.nextCursor || null)
      } else {
        setError(true)
      }
    } catch (err) {
      console.error(err)
      setError(true)
    } finally {
      setLoading(false)
    }
  }, [])

  const loadMore = useCallback(async () => {
    if (loadingRef.current || !cursorRef.current) return
    loadingRef.current = true
    setLoadingMore(true)
    setMoreError(false)
    try {
      const response = await fetchPage(cursorRef.current)
      if (response.data.success) {
        // Likes can move a post between pages while you scroll: show it once
        setPosts((prev) => {
          const seen = new Set(prev.map((p) => p._id))
          return [...prev, ...(response.data.posts || []).filter((p) => !seen.has(p._id))]
        })
        setNextCursor(response.data.nextCursor || null)
      } else {
        setMoreError(true)
      }
    } catch (err) {
      console.error(err)
      setMoreError(true)
    } finally {
      loadingRef.current = false
      setLoadingMore(false)
    }
  }, [])

  useEffect(() => {
    fetchPosts()
  }, [fetchPosts])

  // Load the next page when the end of the grid comes near. Pauses after a
  // failed page, so trying again stays a click. Watching again after each
  // page loads the one after it too if the end is still in view.
  useEffect(() => {
    if (loading || error) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && !moreErrorRef.current) loadMore()
      },
      { rootMargin: '600px' }
    )
    if (sentinelRef.current) observer.observe(sentinelRef.current)
    return () => observer.disconnect()
  }, [loading, error, loadMore, posts.length])

  const openPost = (post) => {
    setSelectedPost(post)
    setOpen(true)
  }

  return (
    <div className='max-w-4xl mx-auto p-4'>
      <h1 className='text-xl font-bold text-zinc-900 dark:text-gray-100 mb-4'>Explore</h1>

      {loading && (
        <div className='grid grid-cols-3 gap-1'>
          {Array.from({ length: 9 }).map((_, i) => (
            <div key={i} className='aspect-square animate-pulse bg-zinc-200 dark:bg-zinc-800 rounded' />
          ))}
        </div>
      )}

      {!loading && error && (
        <div className='flex flex-col items-center gap-2 py-16'>
          <p className='text-sm text-zinc-500 dark:text-zinc-400'>Couldn&apos;t load posts.</p>
          <button
            onClick={fetchPosts}
            className='text-sm font-semibold text-blue-400 hover:text-blue-300 cursor-pointer'
          >
            Retry
          </button>
        </div>
      )}

      {!loading && !error && posts.length === 0 && (
        <div className='flex flex-col items-center gap-1 py-16 text-center'>
          <p className='text-base font-semibold text-zinc-900 dark:text-gray-100'>Nothing to explore yet</p>
          <p className='text-sm text-zinc-500 dark:text-zinc-400'>New posts from public accounts will show up here.</p>
        </div>
      )}

      {!loading && !error && posts.length > 0 && (
        <div className='grid grid-cols-3 gap-1'>
          {posts.map((post) => (
            <button
              key={post._id}
              onClick={() => openPost(post)}
              className='group relative aspect-square overflow-hidden bg-zinc-100 dark:bg-zinc-900 focus:outline-none cursor-pointer'
            >
              <img
                src={cdn(post.image, 500)}
                alt={post.altText || (post.caption ? post.caption.slice(0, 60) : 'Post')}
                loading='lazy'
                className='w-full h-full object-cover'
              />
              {post.mediaType === 'video' && (
                <Play size={18} fill='white' className='absolute top-2 right-2 text-white drop-shadow' />
              )}
              {/* Hover overlay with like/comment counts (desktop) */}
              <div className='absolute inset-0 hidden md:flex items-center justify-center gap-6 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity'>
                <span className='flex items-center gap-1.5 text-white text-sm font-semibold'>
                  <Heart size={20} fill='currentColor' />
                  {post.likesCount ?? post.likes?.length ?? 0}
                </span>
                <span className='flex items-center gap-1.5 text-white text-sm font-semibold'>
                  <MessageCircle size={20} fill='currentColor' />
                  {post.commentsCount ?? post.comments?.length ?? 0}
                </span>
              </div>
            </button>
          ))}
        </div>
      )}

      {!loading && !error && posts.length > 0 && (
        <div ref={sentinelRef} className='flex flex-col items-center justify-center py-4 gap-2'>
          {loadingMore && <Loader2 className='h-6 w-6 animate-spin text-zinc-500 dark:text-zinc-400' />}
          {moreError && !loadingMore && (
            <>
              <span className='text-sm text-zinc-500 dark:text-zinc-400'>Couldn&apos;t load more posts.</span>
              <button
                onClick={loadMore}
                className='text-sm font-semibold text-blue-400 hover:text-blue-300 cursor-pointer'
              >
                Retry
              </button>
            </>
          )}
        </div>
      )}

      {selectedPost && <CommentDialog open={open} setOpen={setOpen} post={selectedPost} />}
    </div>
  )
}

export default Explore
