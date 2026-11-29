import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

// Refreshes the Supabase session cookie and gates /app/*. Never throws:
// without env vars the site still renders (landing + setup guidance).
export async function middleware(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  let response = NextResponse.next({ request });
  if (!url || !key) return response;

  try {
    const supabase = createServerClient(url, key, {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list) => {
          list.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    });
    const { data } = await supabase.auth.getUser();
    const path = request.nextUrl.pathname;
    if (!data.user && path.startsWith('/app')) {
      const to = request.nextUrl.clone();
      to.pathname = '/login';
      to.searchParams.set('next', path);
      return NextResponse.redirect(to);
    }
    if (data.user && path === '/login') {
      const to = request.nextUrl.clone();
      to.pathname = '/app';
      to.search = '';
      return NextResponse.redirect(to);
    }
  } catch {
    /* fail open for public pages; /app pages re-check on the server */
  }
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)'],
};
