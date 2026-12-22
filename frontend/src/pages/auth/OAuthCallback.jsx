import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useAuth } from '../../auth/AuthContext';
import { getOnboardingRedirect } from '../../auth/guards';
import { Spinner } from '../../components/Spinner';

export function OAuthCallback() {
  const { loginWithToken } = useAuth();
  const navigate = useNavigate();
  const handledRef = useRef(false);

  useEffect(() => {
    // Guard against React StrictMode double-invoke after stripping #token from URL hash
    if (handledRef.current) return;
    handledRef.current = true;

    const hash = window.location.hash.replace(/^#/, '');
    const params = new URLSearchParams(hash);
    const token = params.get('token');
    const error = params.get('error');

    // F17: Immediately remove #token=... / #error=... from URL & browser history
    if (window.location.hash) {
      window.history.replaceState(null, '', window.location.pathname);
    }

    // Popup mode: send result back to main window and close popup
    if (window.opener && window.opener !== window) {
      if (token) {
        window.opener.postMessage({ type: 'OAUTH_SUCCESS', token }, window.location.origin);
      } else {
        window.opener.postMessage(
          { type: 'OAUTH_ERROR', error: error || 'Authentication failed' },
          window.location.origin
        );
      }
      window.close();
      return;
    }

    // Same-tab fallback
    if (error || !token) {
      navigate(`/login?oauthError=${encodeURIComponent(error || 'Sign-in could not be completed.')}`, {
        replace: true,
      });
      return;
    }

    loginWithToken(token)
      .then((me) => {
        toast.success('Signed in successfully');
        navigate(getOnboardingRedirect(me) || '/dashboard', { replace: true });
      })
      .catch(() => {
        navigate('/login?oauthError=Unable+to+load+OAuth+session', { replace: true });
      });
  }, [loginWithToken, navigate]);

  return <Spinner fullScreen />;
}
