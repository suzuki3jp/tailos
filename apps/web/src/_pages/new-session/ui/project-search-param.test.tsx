import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NuqsTestingAdapter } from "nuqs/adapters/testing";
import { expect, test, vi } from "vitest";
import {
  CurrentProjectSelect,
  projectsQueryOptions,
  useProjectSelection,
} from "@/features/select-project";
import { ProjectSearchParam } from "./project-search-param";
import { ProjectStatus } from "./project-status";

vi.mock("next/link", () => ({
  default: (props: ComponentProps<"a">) => createElement("a", props),
}));

const projects = [
  { id: "p1", name: "First project", repository: "owner/first" },
  { id: "p2", name: "Second project", repository: "owner/second" },
];

function render(searchParams: string, items = projects) {
  const client = new QueryClient();
  client.setQueryData(projectsQueryOptions().queryKey, items);
  let selected: string | null | undefined;
  function Selected() {
    selected = useProjectSelection().selection.value;
    return null;
  }
  try {
    const html = renderToStaticMarkup(
      <NuqsTestingAdapter searchParams={searchParams}>
        <QueryClientProvider client={client}>
          <ProjectSearchParam>
            <Selected />
            <CurrentProjectSelect compact />
            <ProjectStatus />
          </ProjectSearchParam>
        </QueryClientProvider>
      </NuqsTestingAdapter>,
    );
    return { html, selected };
  } finally {
    client.clear();
  }
}

test("selects the project named by the URL on the initial server response", () => {
  const { html, selected } = render("?project=p2");
  expect(selected).toBe("p2");
  expect(html).toContain("Second project");
  expect(html).not.toContain("not available");
});

test("selects the first project when the URL names none", () => {
  const { html, selected } = render("");
  expect(selected).toBe("p1");
  expect(html).toContain("First project");
});

test("selects nothing instead of another project when the URL's project is not available", () => {
  const { html, selected } = render("?project=missing");
  expect(selected).toBeNull();
  expect(html).toContain("Select a project");
  expect(html).toContain("This project is not available.");
});

test("links to project settings when there are no projects", () => {
  const { html, selected } = render("?project=p1", []);
  expect(selected).toBeNull();
  expect(html).toContain("No projects yet.");
  expect(html).toContain('href="/projects"');
});
