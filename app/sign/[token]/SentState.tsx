export function SentState({ token }: { token: string }) {
  return (
    <div className="min-h-dvh bg-slate-100 px-5 py-10 text-slate-900 [color-scheme:light]">
      <div className="mx-auto max-w-md text-left">
        <h1 className="text-2xl font-semibold">Sent. Thank you!</h1>
        <p className="mt-2 text-slate-600">Your signed letter is on its way. This link is now closed.</p>
        <a
          href={`/api/sign/${token}/download`}
          className="mt-6 inline-flex h-12 items-center rounded-lg bg-blue-600 px-5 font-medium text-white"
        >
          Download your copy
        </a>
      </div>
    </div>
  );
}
