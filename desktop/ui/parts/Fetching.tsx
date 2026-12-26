import { useEffect, useState } from 'react';

import { useFetching } from '../link/fetching';

import { Toast } from './Toast';

/** Anything quicker isn't worth saying. */
const AFTER = 500;

/** Says what's on its way over Bluetooth, for as long as it is: one for each. */
export function Fetching() {
  const now = useFetching();
  return Object.keys(now).map((what) => (now[what] > 0 ? <One key={what} what={what} /> : null));
}

function One({ what }: { what: string }) {
  const [said, setSaid] = useState(false);
  useEffect(() => {
    const later = setTimeout(() => setSaid(true), AFTER);
    return () => clearTimeout(later);
  }, []);
  return said ? <Toast busy>{what}</Toast> : null;
}
