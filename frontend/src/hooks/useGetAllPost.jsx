import { setFeedError, setFeedPage } from "@/redux/postSlice";
import axios from "axios";
import { useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";

const PAGE_SIZE = 10;

/**
 * Load the first page of the feed. On failure the feed shows an error with a
 * Retry button (Posts.jsx) instead of loading placeholders for ever; Retry
 * calls this again.
 */
export const loadFirstFeedPage = async (dispatch) => {
  dispatch(setFeedError(false));
  try {
    const response = await axios.get(`/api/v1/post/all?limit=${PAGE_SIZE}`, {
      withCredentials: true,
    });
    if (response.data.success) {
      dispatch(setFeedPage({
        posts: response.data.posts,
        nextCursor: response.data.nextCursor,
      }));
    } else {
      dispatch(setFeedError(true));
    }
  } catch (error) {
    console.log(error);
    dispatch(setFeedError(true));
  }
};

const useGetAllPost = () => {
  const dispatch = useDispatch();
  // Keyed on the signed-in account's id: signing in from the home page (the
  // welcome card's demo button) or out loads the right feed. Depending on
  // `posts` here caused an infinite fetch -> setPosts -> refetch loop.
  const userId = useSelector((store) => store.auth.user?._id);
  useEffect(() => {
    loadFirstFeedPage(dispatch);
  }, [dispatch, userId]);
};

export default useGetAllPost;
