// PropTypes shapes for the objects the API sends, shared by the components.
// Only the fields the components read are listed; the API may send more.
import PropTypes from 'prop-types';

export const userShape = PropTypes.shape({
  _id: PropTypes.string,
  username: PropTypes.string,
  profilePicture: PropTypes.string,
  bio: PropTypes.string,
});

export const pollShape = PropTypes.shape({
  question: PropTypes.string,
  options: PropTypes.arrayOf(
    PropTypes.shape({
      text: PropTypes.string,
      votes: PropTypes.array,
    })
  ),
});

export const postShape = PropTypes.shape({
  _id: PropTypes.string,
  // Profile grids get the author's id only; other lists get the user
  author: PropTypes.oneOfType([PropTypes.string, userShape]),
  caption: PropTypes.string,
  image: PropTypes.string,
  video: PropTypes.string,
  mediaType: PropTypes.string,
  altText: PropTypes.string,
  likes: PropTypes.array,
  likesCount: PropTypes.number,
  likedByMe: PropTypes.bool,
  comments: PropTypes.array,
  commentsCount: PropTypes.number,
  poll: pollShape,
  hidden: PropTypes.bool,
  createdAt: PropTypes.string,
});
