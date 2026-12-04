import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';

/**
 * Fetches a GET endpoint and re-fetches whenever the params change.
 *
 * `reload` is returned so a page can refresh its listing right after a form
 * submit, which is how a newly saved record appears in the table below the form
 * without a page reload.
 */
export function useResource(path, params, { skip = false } = {}) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(!skip);

  const key = JSON.stringify(params || {});

  const load = useCallback(async () => {
    if (skip) return;
    setLoading(true);
    setError(null);
    try {
      setData(await api.get(path, JSON.parse(key)));
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [path, key, skip]);

  useEffect(() => { load(); }, [load]);

  return { data, error, loading, reload: load };
}
