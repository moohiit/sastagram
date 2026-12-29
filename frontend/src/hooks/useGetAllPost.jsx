import { setFeedError, setFeedPage } from "@/redux/postSlice";
import axios from "axios";
import { useEffect } from "react";
import { useDispatch } from "react-redux";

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
  // Fetch the first page once on mount — depending on `posts` here caused an
  // infinite fetch -> setPosts -> refetch loop that hammered the API.
  useEffect(() => {
    loadFirstFeedPage(dispatch);
  }, [dispatch]);
};

export default useGetAllPost;
