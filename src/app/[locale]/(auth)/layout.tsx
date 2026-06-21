export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-surface-void flex items-center justify-center p-4">
      {children}
    </div>
  );
}
