export const pageMeta = {
  title: 'Quire L2 Hybrid Demo',
  description: 'Server-mode hybrid documentation fixture.',
};

export default function HomePage() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-16">
      <h1 className="text-3xl font-semibold tracking-tight">Quire L2 Hybrid Demo</h1>
      <p className="mt-4 text-muted-foreground">
        Server-mode fixture with static prerendering, Markdown negotiation, API routes, and MCP.
      </p>
      <p className="mt-6">
        <a href="/docs" className="underline">
          Open documentation
        </a>
      </p>
    </main>
  );
}
