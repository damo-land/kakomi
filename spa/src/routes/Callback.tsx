import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { createClient } from '@/lib/supabase/client';
import { Spinner } from '@/components/Spinner';

export function Callback() {
  const navigate = useNavigate();

  useEffect(() => {
    (async () => {
      const supabase = createClient();
      const params = new URLSearchParams(window.location.search);
      const code = params.get('code');
      if (code) {
        try {
          // exchangeCodeForSession expects the `code` value, not the full URL.
          await supabase.auth.exchangeCodeForSession(code);
        } catch {
          // Ignore — fall through to redirect either way
        }
      }

      let dest = params.get('redirect') || '/';

      // New OAuth users have no profile yet — send them to onboarding (matches the
      // original Next server callback behaviour).
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        const { data: profile } = await supabase
          .from('profiles')
          .select('id')
          .eq('id', user.id)
          .single();
        if (!profile) dest = '/onboarding';
      }

      navigate(dest, { replace: true });
    })();
  }, [navigate]);

  return (
    <div className="min-h-dvh bg-paper flex items-center justify-center pt-[var(--top-pad)]">
      <Spinner />
    </div>
  );
}
