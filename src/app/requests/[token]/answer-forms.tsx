"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";

const BUTTON =
  "min-h-12 cursor-pointer rounded-md px-6 font-medium outline-offset-2 focus-visible:outline-2 focus-visible:outline-baize disabled:cursor-wait disabled:opacity-70";
const PRIMARY = `${BUTTON} bg-baize text-white hover:bg-baize-deep`;

export function AnswerForm({ answer }: { answer: (accept: boolean) => Promise<void> }) {
  return (
    <form className="mt-6">
      <AnswerButtons answer={answer} />
    </form>
  );
}

function AnswerButtons({ answer }: { answer: (accept: boolean) => Promise<void> }) {
  const { pending } = useFormStatus();
  return (
    <div className="flex flex-wrap gap-3">
      <button formAction={answer.bind(null, true)} disabled={pending} className={PRIMARY}>
        Confirm booking
      </button>
      <button
        formAction={answer.bind(null, false)}
        disabled={pending}
        className={`${BUTTON} bg-white text-red-700 ring-1 ring-red-700 ring-inset hover:bg-red-50`}
      >
        Reject
      </button>
      <p role="status" className="basis-full text-muted">
        {pending && "Saving your answer…"}
      </p>
    </div>
  );
}

type PinFormProps = {
  enterPin: (previous: string | null, form: FormData) => Promise<string | null>;
};

export function PinForm({ enterPin }: PinFormProps) {
  const [error, action, isPending] = useActionState(enterPin, null);
  return (
    <form action={action} className="mt-4">
      <label htmlFor="pin" className="font-medium">
        Venue PIN
      </label>
      <div className="mt-1 flex gap-3">
        <input
          id="pin"
          name="pin"
          inputMode="numeric"
          autoComplete="off"
          maxLength={6}
          required
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "pin-error" : undefined}
          className="min-h-12 w-36 rounded-md border border-neutral-400 bg-white px-3 text-lg tracking-widest tabular-nums outline-offset-1 focus-visible:outline-2 focus-visible:outline-baize aria-invalid:border-red-700"
        />
        <button disabled={isPending} className={PRIMARY}>
          {isPending ? "Checking…" : "Continue"}
        </button>
      </div>
      {error && (
        <p id="pin-error" role="alert" className="mt-2 text-red-700">
          {error}
        </p>
      )}
    </form>
  );
}
