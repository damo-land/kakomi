'use client';

import { useEffect } from 'react';

export function ClarityScript() {
  useEffect(() => {
    // Set up clarity queue function
    window.clarity =
      window.clarity ||
      function (...args: unknown[]) {
        (window.clarity!.q = window.clarity!.q || []).push(args);
      };
    // Load the external Clarity tag
    const script = document.createElement('script');
    script.async = true;
    script.src = 'https://www.clarity.ms/tag/ww3df1xyox';
    document.head.appendChild(script);
  }, []);

  return null;
}
