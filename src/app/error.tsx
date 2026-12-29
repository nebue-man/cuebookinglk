"use client";

import { useEffect } from "react";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <main className="mx-auto max-w-5xl px-5 py-16">
      <h1 className="text-2xl font-semibold tracking-tight">This page didn’t load</h1>
      <p className="mt-1 text-muted">Check your connection, then try again.</p>
      <button
        type="button"
        onClick={retry}
        className="mt-4 min-h-11 cursor-pointer rounded-md bg-baize px-5 font-medium text-white outline-offset-2 hover:bg-baize-deep focus-visible:outline-2 focus-visible:outline-baize"
      >
        Try again
      </button>
    </main>
  );
}
