import {
  useNavigate,
  useLocation,
  useParams as useRouterParams,
  useSearchParams as useRouterSearchParams,
} from 'react-router-dom';

// Shim for `next/navigation`: adapts the App Router hooks used by shared components
// in ../src to react-router equivalents.

export function useRouter() {
  const navigate = useNavigate();
  return {
    push: (href: string) => navigate(href),
    replace: (href: string) => navigate(href, { replace: true }),
    back: () => navigate(-1),
    forward: () => navigate(1),
    refresh: () => {},
    prefetch: () => {},
  };
}

export function usePathname(): string {
  return useLocation().pathname;
}

// next's useSearchParams returns a ReadonlyURLSearchParams (has `.get`);
// react-router returns [URLSearchParams, setter]. We return the params object,
// which is API-compatible for `.get()` usage.
export function useSearchParams(): URLSearchParams {
  const [params] = useRouterSearchParams();
  return params;
}

export function useParams<T extends Record<string, string | undefined>>(): T {
  return useRouterParams() as T;
}
