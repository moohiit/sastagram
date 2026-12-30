import { useCallback } from 'react';
import axios from 'axios';
import { toast } from 'sonner';
import { useDispatch } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { resetApp } from '@/redux/store';

// Where a deliberate logout is heading. Clearing the store makes RequireAuth
// (on pages such as /settings or /messages) redirect on its own; without this
// it would send the user to /login and remember the page they logged out
// from, overriding the destination chosen here.
let logoutRedirect = null;
let logoutRedirectTimer = null;
export const getLogoutRedirect = () => logoutRedirect;

// Log out, clear every slice (see store.js resetApp) and go to `to`.
// Usage: const logout = useLogout(); <button onClick={() => logout()} />
const useLogout = () => {
  const dispatch = useDispatch();
  const navigate = useNavigate();

  return useCallback(
    async ({ to = '/login', silent = false } = {}) => {
      try {
        const response = await axios.post('/api/v1/user/logout', {}, { withCredentials: true });
        if (response.data.success) {
          logoutRedirect = to;
          clearTimeout(logoutRedirectTimer);
          logoutRedirectTimer = setTimeout(() => {
            logoutRedirect = null;
          }, 1500);
          dispatch(resetApp());
          if (!silent) toast.success(response.data.message);
          navigate(to);
          return true;
        }
      } catch (error) {
        toast.error(error.response?.data?.message || 'Logout failed');
      }
      return false;
    },
    [dispatch, navigate]
  );
};

export default useLogout;
