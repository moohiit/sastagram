import { useState } from 'react';
import axios from 'axios';
import { toast } from 'sonner';
import { useDispatch } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { setAuthUser } from '@/redux/authSlice';

/**
 * One-click demo: the server resets the shared demo account and logs in.
 * Used by the login page and the welcome card on the home page.
 */
export default function useDemoLogin() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const [demoLoading, setDemoLoading] = useState(false);

  const startDemo = async () => {
    try {
      setDemoLoading(true);
      const response = await axios.post('/api/v1/user/demo-login', {}, { withCredentials: true });
      if (response.data.success) {
        dispatch(setAuthUser(response.data.user));
        navigate('/');
        toast.success(response.data.message);
      }
    } catch (error) {
      console.error(error);
      toast.error(error.response?.data?.message || 'The demo could not be started. Please try again.');
    } finally {
      setDemoLoading(false);
    }
  };

  return { startDemo, demoLoading };
}
