'use client';

import { useEffect } from 'react';
import { useCart } from './CartProvider';

/** Empties the cart once the stored one has been read, so it is not re-written. */
export default function ClearCartOnMount() {
  const { ready, clear } = useCart();
  useEffect(() => {
    if (ready) clear();
  }, [ready, clear]);
  return null;
}
