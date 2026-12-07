import { useCallback, useEffect, useRef, useState } from 'react';
import { clearApiCache } from '../api/client.js';

export function useAdminQuery(fetcher, deps = [], { enabled = true } = {}) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(Boolean(enabled));
  const [error, setError] = useState('');
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;
  const mountedRef = useRef(true);
  const depKey = JSON.stringify(deps);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const reload = useCallback(async ({ bypassCache = true } = {}) => {
    if (!enabled) {
      if (mountedRef.current) setLoading(false);
      return null;
    }
    if (bypassCache) {
      clearApiCache();
    }
    if (mountedRef.current) {
      setLoading(true);
      setError('');
    }
    try {
      const res = await fetcherRef.current({ bypassCache });
      const next = res?.data ?? res;
      if (mountedRef.current) {
        setData(next);
      }
      return next;
    } catch (err) {
      if (mountedRef.current) {
        setError(err.message || 'Failed to load data');
      }
      return null;
    } finally {
      if (mountedRef.current) {
        setLoading(false);
      }
    }
  }, [depKey, enabled]); // depKey captures caller dependency values without eslint suppression

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    fetcherRef
      .current({ bypassCache: false })
      .then((res) => {
        if (mountedRef.current) {
          setData(res?.data ?? res);
        }
      })
      .catch((err) => {
        if (mountedRef.current) {
          setError(err.message || 'Failed to load data');
        }
      })
      .finally(() => {
        if (mountedRef.current) {
          setLoading(false);
        }
      });
  }, [depKey, enabled]);

  return { data, loading, error, reload, setData };
}
