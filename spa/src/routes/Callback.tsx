import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { createClient } from '@/lib/supabase/client';
import { Spinner } from '@/components/Spinner';

export function Callback() {
  const navigate = useNavigate();

  useEffect(() => {
    (async () => {
      const supabase = createClient();
      try {
        await supabase.auth.exchangeCodeForSession(window.location.href);
      } catch {
        // Ignore — fall through to redirect either way
      }

      const params = new URLSearchParams(window.location.search);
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
    <div className="min-h-dvh bg-surface-void flex items-center justify-center">
      <Spinner />
    </div>
  );
}
