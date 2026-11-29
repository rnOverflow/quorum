import { supabaseBrowser } from '@/lib/supabase/client';

export type RpcOk<T> = { ok: true } & T;
export type RpcErr = { ok: false; code: string; message: string };
export type RpcResult<T = Record<string, never>> = RpcOk<T> | RpcErr;

/** Calls a SECURITY DEFINER function that answers {ok:true,…} or {ok:false,code,message}. */
export async function callRpc<T = Record<string, never>>(fn: string, args: Record<string, unknown> = {}): Promise<RpcResult<T>> {
  try {
    const { data, error } = await supabaseBrowser().rpc(fn, args);
    if (error) return { ok: false, code: error.code || 'ERROR', message: error.message || 'Something went wrong.' };
    return (data ?? { ok: false, code: 'EMPTY', message: 'Empty response.' }) as RpcResult<T>;
  } catch {
    return { ok: false, code: 'NETWORK', message: 'Network problem — check your connection.' };
  }
}
