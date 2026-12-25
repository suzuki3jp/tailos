import { Button } from "@/shared/ui/design-systems";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { LoopComposer } from "./loop-composer";
import { selectModel } from "../model/model-effort";

test("shares the model control and keeps the session composer editable with sending disabled", () => {
  const client = new QueryClient();
  try {
    const render = (mode: "home" | "session") =>
      renderToStaticMarkup(
        <QueryClientProvider client={client}>
          <LoopComposer
            mode={mode}
            message=""
            onMessageChange={() => {}}
            projectSelect={<Button type="button">Pick a project</Button>}
          />
        </QueryClientProvider>,
      );
    const session = render("session");
    expect(session).toMatch(
      /<button(?=[^>]*\sdisabled="")[^>]*aria-label="Send message"/,
    );
    expect(session).toMatch(/<textarea[^>]*aria-label="Message"/);
    expect(session).toContain('aria-label="Model and effort: Codex default"');
    expect(session).not.toContain("Pick a project");
    const home = render("home");
    expect(home).toContain("Pick a project");
    // Without a send handler, the home composer cannot send either.
    expect(home).toMatch(
      /<button(?=[^>]*\sdisabled="")[^>]*aria-label="Start loop"/,
    );
    expect(home).toContain('aria-label="Model and effort: Codex default"');
  } finally {
    client.clear();
  }
});

test("home sending is enabled with a handler and shows the send status", () => {
  const client = new QueryClient();
  try {
    const render = (props: Partial<Parameters<typeof LoopComposer>[0]>) =>
      renderToStaticMarkup(
        <QueryClientProvider client={client}>
          <LoopComposer
            mode="home"
            message=""
            onMessageChange={() => {}}
            onSubmit={() => {}}
            {...props}
          />
        </QueryClientProvider>,
      );
    expect(render({})).not.toMatch(/<textarea[^>]*autofocus/i);
    expect(render({ autoFocus: true })).toMatch(/<textarea[^>]*autofocus/i);
    expect(render({})).not.toMatch(
      /<button(?=[^>]*\sdisabled="")[^>]*aria-label="Start loop"/,
    );
    for (const blocked of [{ pending: true }, { disabled: true }])
      expect(render(blocked)).toMatch(
        /<button(?=[^>]*\sdisabled="")[^>]*aria-label="Start loop"/,
      );
    const failed = render({ status: "Your message wasn’t sent." });
    expect(failed).toContain('role="status"');
    expect(failed).toMatch(/<textarea[^>]*aria-describedby="/);
  } finally {
    client.clear();
  }
});

test("switching the model keeps the effort only when the new model supports it", () => {
  const persistent = {
    engine: "codex",
    model: "gpt-6.3-astra",
    effort: "persistent",
  } as const;
  expect(selectModel(persistent, "codex", "gpt-6.3-astra")).toEqual(persistent);
  expect(selectModel(persistent, "codex", "gpt-6.2-sol")).toEqual({
    engine: "codex",
    model: "gpt-6.2-sol",
  });
  const ultra = {
    engine: "codex",
    model: "gpt-6.2-sol",
    effort: "ultra",
  } as const;
  expect(selectModel(ultra, "codex", "gpt-6.1-sol")).toEqual({
    engine: "codex",
    model: "gpt-6.1-sol",
    effort: "ultra",
  });
  expect(selectModel(ultra, "claude", "claude-opus-5-5")).toEqual({
    engine: "claude",
    model: "claude-opus-5-5",
  });
  // The provider's default can be any of its models.
  expect(selectModel(ultra, "codex")).toEqual({
    engine: "codex",
  });
  expect(selectModel({ engine: "codex", effort: "high" }, "claude")).toEqual({
    engine: "claude",
    effort: "high",
  });
});

test("a Session's composer starts from its own Model Provider", () => {
  const render = (engine?: "codex" | "claude") =>
    renderToStaticMarkup(
      <LoopComposer
        mode="session"
        message=""
        onMessageChange={() => {}}
        engine={engine}
      />,
    );
  expect(render("claude")).toContain("Claude default");
  expect(render()).toContain("Codex default");
});

test("shows the saved model and effort when opening the Session composer", () => {
  const html = renderToStaticMarkup(
    <LoopComposer
      mode="session"
      message=""
      onMessageChange={() => {}}
      engine="codex"
      previousSelection={{ model: "gpt-5.5", effort: "high" }}
    />,
  );
  expect(html).toContain('aria-label="Model and effort: GPT-5.5, High"');
});
