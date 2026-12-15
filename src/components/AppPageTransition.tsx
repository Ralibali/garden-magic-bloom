import type { ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';

const pageVariants = {
  initial: { opacity: 0, y: 10 },
  animate: { opacity: 1, y: 0 },
};

/**
 * Tonar in varje ny sida i appen.
 *
 * Här finns medvetet ingen utgångsanimation. Under en sådan visar den gamla
 * rutan redan nästa sida, så nästa sida monterades två gånger. Den första
 * kopian hann då tömma det som skickades med i navigeringen, till exempel ett
 * förifyllt såformulär eller "öppna dagboken", innan den riktiga sidan visades.
 */
export default function AppPageTransition({ children }: { children: ReactNode }) {
  const location = useLocation();
  const reduceMotion = useReducedMotion();
  return (
    <motion.div
      key={location.pathname}
      variants={pageVariants}
      initial={reduceMotion ? false : 'initial'}
      animate="animate"
      transition={{ duration: reduceMotion ? 0 : 0.22, ease: [0.16, 1, 0.3, 1] }}
      className="space-y-6"
    >
      {children}
    </motion.div>
  );
}
