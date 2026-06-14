import { forwardRef } from 'react';
import { Link as RouterLink } from 'react-router-dom';

// Shim for `next/link`: maps Next's `href` prop to react-router's `to`.
// Lets shared components in ../src import `next/link` unedited under Vite.
type NextLinkProps = Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> & {
  href: string;
  prefetch?: boolean;
  replace?: boolean;
  scroll?: boolean;
};

const Link = forwardRef<HTMLAnchorElement, NextLinkProps>(function Link(
  { href, prefetch: _prefetch, scroll: _scroll, replace, ...rest },
  ref,
) {
  return <RouterLink ref={ref} to={href} replace={replace} {...rest} />;
});

export default Link;
