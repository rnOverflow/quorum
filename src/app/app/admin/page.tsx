import { redirect } from 'next/navigation';
import { supabaseServer } from '@/lib/supabase/server';
import { AdminConsole } from '@/components/admin/admin-console';

export const metadata = { title: 'Admin' };
export const dynamic = 'force-dynamic';

export default async function Page() {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const { data: me } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle();
  if (me?.role !== 'admin') redirect('/app');   // the RPCs enforce this too; this is just a friendly gate
  return <AdminConsole />;
}
