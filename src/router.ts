import { useEffect, useState } from 'react';

export type Route = string; // today | upcoming | inbox | calendar | focus | notes | integrations | settings | course/<id>

const read = () => decodeURIComponent(location.hash.replace(/^#\/?/, '')) || 'today';

export function useRoute(): [Route, (r: Route) => void] {
  const [r, setR] = useState(read);
  useEffect(() => {
    const on = () => setR(read());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return [r, (next) => { location.hash = '/' + next; }];
}
