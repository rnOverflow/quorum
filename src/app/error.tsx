'use client';
export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="grid min-h-dvh place-items-center px-6 text-center">
      <div><p className="text-lg font-semibold">Something went sideways</p><p className="mx-auto mt-2 max-w-sm text-sm text-fog-400">{error.digest ? `Reference: ${error.digest}` : 'An unexpected error occurred.'}</p>
        <button onClick={reset} className="btn-primary mt-6">Try again</button></div>
    </main>
  );
}
