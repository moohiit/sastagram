import PropTypes from 'prop-types'
// Credit line linking to the author's portfolio. Shown on the public Login and
// Signup pages (what most visitors and search engines see) and in the sidebar.
// `className` sets alignment, size and spacing (default: centred, extra small).
const BuiltBy = ({ className = 'text-center text-xs' }) => (
  <p className={`text-zinc-500 ${className}`}>
    Built by{' '}
    <a
      href='https://mohitpatel.org'
      target='_blank'
      rel='author noopener'
      className='font-medium text-zinc-700 dark:text-zinc-300 hover:underline'
    >
      Mohit Patel
    </a>
  </p>
);

BuiltBy.propTypes = {
  className: PropTypes.string,
};

export default BuiltBy;
