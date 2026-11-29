import { Suspense } from 'react';
import { hasSupabaseEnv } from '@/lib/supabase/client';
import { SetupNotice } from '@/components/setup-notice';
import { LoginForm } from './login-form';

export const metadata = { title: 'Sign in' };

export default function LoginPage() {
  if (!hasSupabaseEnv()) return <SetupNotice />;
  return <Suspense><LoginForm /></Suspense>;
}
