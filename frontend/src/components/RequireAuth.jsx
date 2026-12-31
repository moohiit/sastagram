import { useSelector } from 'react-redux';
import { Navigate, useLocation } from 'react-router-dom';
import { getLogoutRedirect } from '@/hooks/useLogout';
import PropTypes from 'prop-types';

// Route wrapper for pages that only make sense with a logged-in user
// (messages, notifications, edit profile). Guests are sent to /login and
// returned to where they were headed after logging in. Someone who has just
// logged out on purpose goes where the logout was heading instead, and the
// page they left is not remembered for the next login.
const RequireAuth = ({ children }) => {
  const { user } = useSelector((store) => store.auth);
  const location = useLocation();
  if (!user) {
    const afterLogout = getLogoutRedirect();
    if (afterLogout) return <Navigate to={afterLogout} replace />;
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }
  return <>{children}</>;
};

RequireAuth.propTypes = {
  children: PropTypes.node,
};

export default RequireAuth;
