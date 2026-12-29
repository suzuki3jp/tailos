# Tailos design system

The visual reference is the [Home frame](https://www.figma.com/design/8xCaWOhzVybu2PXiJ3Hrij/tailos?node-id=21-10905) and [Design Systems page](https://www.figma.com/design/8xCaWOhzVybu2PXiJ3Hrij/tailos?node-id=6-2). Treat Figma as read-only. Home is a Server Component. Profile, Projects and Sessions are prefetched in parallel for each home request and hydrated into TanStack Query before the initial render. The composer does not start a Run. See [the server prefetch decision](../pdr/records/PDR-20261117-home-server-prefetch.md).

## Ownership

- `apps/web/src/shared/styles/tokens.css`: semantic colors, typography and radii. `index.css` is the stylesheet's public entry.
- `apps/web/src/shared/ui/design-systems` defines Tailos primitives with React Aria Components, CVA variants and semantic tokens. Import the primitives from `@/shared/ui/design-systems`.
- `apps/web/src/shared/lib/cn.ts`: class merging, including Tailos's semantic font-size names. Adding a typography utility also requires registering its name here so it does not conflict with text colors.
- `apps/web/src/_pages/home`: home presentation and Session queries, with small Client boundaries for the personalized greeting, input, pagination and retry.
- `apps/web/src/widgets/page-shell`: the shared Page, Sidebar and account footer for Home, Session and management screens. The server composition is passed through the Project selection and mobile Sheet boundaries.
- `apps/web/src/_pages/sign-in`: the sign-in page, without the shell. It shows the symbol with the product name and the GitHub login with GitHub's own mark.
- `apps/web/src/features/select-project`: Project list queries, in-page selection state and the shared Project picker.
- `apps/web/src/entities/account`: the authenticated profile query shared by the sidebar and greeting.
- `apps/web/src/app/home-data.ts`: request-scoped parallel prefetch and safe dehydration, including serializable failure states. `shared/api/index.server.ts` exposes the server client that forwards only the session cookie, disables caching, and does not follow redirects. Query keys and conditions match the browser client; mounting the hydrated consumers does not repeat the initial requests.
- `apps/web/src/app/(management)`: existing public management routes, composed with the shared Page shell and a settings/connection navigation inside its content. These screens may adopt new styles, fonts and icons freely; preserving their previous appearance is not a requirement. `/login` keeps the previous account screen until its actions move elsewhere. See [the Web design compatibility decision](../pdr/records/PDR-20261128-web-design-compatibility.md).

## Tokens

| Figma | Token | Light value |
| --- | --- | --- |
| light-bg-primary | background | `#fffcf5` |
| light-font-primary | foreground | `#271e18` |
| light-font-secondary | muted-foreground | `#63584a` |
| light-font-link | link | `#454fb1` |
| light-border | border / input | `#ded4c3` |
| light-button-primary | primary | `#855333` |
| light-font-danger | destructive | `#a42b2b` |

Home headings and Session titles currently use black in Figma, exposed separately as `foreground-strong`. Card, popover and sidebar backgrounds alias `background`. Unread marks use the `link` color (`#454fb1`), exposed as `unread`; they are separate from Run state. The selected sidebar Session uses `#ebdcc2` (`light-border-disabled` in Figma), exposed as `sidebar-selected`. The Select focus example uses `#d4d4d4` for its ring. An unlayered `:focus-visible` rule adds a solid primary outline to keyboard-focused controls, overriding the primitives' `outline-none` utilities. For React Aria components it also requires `data-focus-visible`, because React Aria moves focus on hover and browsers can report that as `:focus-visible`. Set `--focus-outline-offset` on a control whose container clips the default 4px offset.

Secondary, muted and hover surfaces are supplemental UI values, mixed from the existing border and background colors. They are not additional colors already specified by Figma. The theme is light-only; no dark theme is enabled.

Geist is self-hosted through the pinned Fontsource package. Font sizes / line heights are `display` 40/40, `page-title` 26/26, `section-title` 22/26.4, `body` 16/16, `caption` 14/14, `control` 14/20 and `control-xs` 12/16 pixels. HTML heading levels express document structure independently of visual size. Radii are 6, 8 and 10 pixels. Use Tailwind's spacing scale for the 4, 6, 8, 10, 12, 24, 36, 48 and 60 pixel spacing in the reference.

`paper`, `panel`, `ink`, `rule`, `signal`, `danger` and `accent-ink` are temporary aliases used by the prototype management screens. They can be migrated to the new tokens without preserving the old appearance. Old text uses of `muted` were migrated to `muted-foreground`; `muted` now means a subtle surface. Do not use legacy color names in new UI.

## Components

- **Button**: `default` for primary actions, `outline` for bordered alternatives, `ghost` for unobtrusive controls. Icon buttons need an accessible name.
- **Select**: `default` 32px, `sm` 28px, `xs` 22px, `lg` 36px. The `ghost` variant is used in the composer; the sidebar uses the bordered variant. Both controls share a selection, initially the first Project returned by the API. Choices show Project names and repositories, including later API pages. The initial choices are server-prefetched; failures and empty lists disable the controls. Selection is not persisted across reloads. It remains a non-editable Select; a searchable Combobox can be added when required.
- **DropdownMenu**: a list of actions opened from a `Button`, with shadcn's composition on React Aria's Menu. Surface, 28px rows and check marks match the Select popover. The `destructive` item uses the `destructive-surface` colors of the destructive Button. The focus outline is drawn inside the item so the menu does not clip it. An item that opens a submenu can show its current choice with `value`. Use Select for choosing a form value. The composer's model control is a DropdownMenu: each Model Provider lists its default and five newest models, older ones are under More models, and Effort offers what the selected model supports. A Session lists only its own provider.
- **InputGroup**: shared focus boundary around a textarea and a `block-end` action area. Like TextField and TextArea, a clicked input only changes the border to `input-focus`; keyboard focus also draws the outline, around the group. [Focus decision](../pdr/records/PDR-20261217-text-input-focus.md) Clicking the action area must not steal focus from its Select or buttons. The composer preserves the draft and reports that preview submission did not send it.
- **Avatar**: the account footer shows the authenticated profile’s 36px avatar, name and email. Missing or failed images fall back to a generic account icon. Profile failures offer a local retry. Signed-out visitors never see the shell: `prefetchSidebar` redirects them to `/sign-in`. [Sign-in decision](../pdr/records/PDR-20261228-sign-in-routing.md) Sample imagery is not presented as the authenticated user.
- **Dialog / Sheet**: shared dialog primitives and mobile navigation. React Aria handles Escape and focus restoration.
- **Recent Sessions**: the server renders the section and its prefetched first page; the Client list handles additional pages and retry. Rows link to actual Session details and show the API's trigger, timestamp and latest Run status. Titles stay on one line and truncate. The metadata line is indented 36px, under the title. Initial timestamps use the hydrated query's update time to avoid hydration differences. Empty and failure states are also present on initial render. Project selection does not filter the account-wide list, and unread marks are not inferred from Run state. Rows can show a 6px unread mark at the icon's top right, but no read state exists yet, so it is never shown.
- **Sidebar Projects**: between the navigation and Recent Sessions, every Project has a 16px heading with its name and up to 5 of its own Sessions, 6px below. A `mini` IconButton-styled link in the heading row opens a new Session in that Project. It appears when the row is hovered or the link is focused, and always where the device cannot hover. [Project sections decision](../pdr/records/PDR-20261228-sidebar-project-sessions-sign-in.md)
- **Sidebar Recent Sessions**: every sidebar lists up to 10 account-wide Sessions above the account footer, under a 16px `Recent Sessions` heading. In both lists, items are 32px tall and inset 24px, with 12px padding and 6px radius; titles truncate before a 17px square that holds the centered 6px unread mark, reserved even when empty. The open Session uses `sidebar-selected`. Failures offer a retry. [Sidebar decision](../pdr/records/PDR-20261228-sidebar-recent-sessions-sign-in.md)

The shared desktop sidebar is 240px wide, with a 60px head, 36px navigation rows, 12px icon gaps, 24px between navigation groups and a 60px account footer pinned to the viewport bottom. There is no desktop main header or border below the sidebar head. On mobile, the Sheet contains focus while open and restores focus to the navigation button on dismissal.

The root layout exposes the Worker's per-response CSP nonce through the `nonce` attribute of `meta[property="csp-nonce"]`. React Aria uses it on generated style elements. The policy allows inline style attributes for overlay positioning and limits image sources to the same origin and `https://avatars.githubusercontent.com`. The Project Select renders its current label and trigger in the initial HTML. [CSP decision](../pdr/records/PDR-20261127-react-aria-csp.md)

## Adding and using primitives

Define shared controls in `apps/web/src/shared/ui/design-systems` and export them through its `index.ts`. Use React Aria at the component boundary and Tailos tokens and CVA for styling and variants. The workspace lint rule restricts direct React Aria imports and the JSX tags `select`, `button`, `label`, `option`, `input` and `textarea` to this directory. [Design system decision](../pdr/records/PDR-20261128-design-system-form-controls.md)

Use `Link` from `next/link` for internal and external links in Web source. Oxlint disallows raw JSX `<a>` throughout Web source, including Design Systems and tests. The page shell’s skip link uses a native fragment anchor with a local lint suppression so the browser can focus the content. [Web link decision](../pdr/records/PDR-20261128-web-links.md)

Use `Button` with `onPress` for actions or `type="submit"` for form submission. Give icon-only controls an accessible name. Use `Label` with `Input` or `Textarea`, and `Checkbox` for a boolean choice. Give `Select` a visible `label` or an accessible name, and options with stable IDs and labels. Options can carry a description or belong to a named group. Use `DropdownMenu` with a `Button` and `DropdownMenuContent`. Items take a plain text label, with `icon`, `description` and `shortcut` as props; `shortcut` only displays the keys. An item with `href` navigates through `next/link`. For checkbox or radio items, set `selectionMode` to `multiple` or `single` on `DropdownMenuGroup` and give its items IDs. For a submenu, put a `DropdownMenuItem` and a `DropdownMenuSubContent` in `DropdownMenuSub`. Use `Dialog` with a trigger and either `DialogContent` or `SheetContent`, with a title for the overlay.

Import individual icons from `@tabler/icons-react`. Use `currentColor` and explicit sizes, and hide decorative icons from assistive technology. [Icon decision](../pdr/records/PDR-20261127-design-system-icons.md)

## Storybook

Run `pnpm --filter @tailos/web run storybook` and open `http://localhost:6006` to check primitives on their own. `build-storybook` writes a static copy to `apps/web/storybook-static`. Put a component's stories next to it as `<component>.stories.tsx` and start them from `#.storybook/preview`. DropdownMenu is the only component with stories so far.

Storybook uses its own Vite config in `apps/web/.storybook`, because the app's config starts vinext and the Worker runtime. It loads the app's global styles and replaces `next/link` with a plain anchor, so client-side navigation and the CSP still need checking in the app. Controls read prop types through `@typescript/typescript6`; type checking stays on TypeScript 7.

## Session execution timeline

The session page places progress and tool activity in the conversation, immediately before the Run's final answer. An active Run starts expanded; a completed Run can be expanded from its recorded `Worked for …` summary. The final answer remains outside the history. No fabricated completion percentage or private reasoning is shown.

| Element | Appearance and behavior |
| --- | --- |
| Progress message | Plain `text-control`, relaxed line height, preserved line breaks. Completed and inspected messages arrive as a unit. No speech bubble or duplicate final answer. |
| Activity Item | `bg-card`, `border-border`, `rounded-lg`, 12px horizontal padding and 10px vertical padding. Command names use `font-mono`; other labels use the body face. Long labels wrap on narrow screens. |
| State | 16px Tabler mark with a text label. `muted-foreground` for normal states, `destructive` for failure. Running marks animate only when reduced motion is not requested. A finished Run's unfinished Item is shown as result unknown. |
| Disclosure | Shared `shared/ui/disclosure` uses native `details` / `summary`, keyboard behavior and the existing focus outline. In Run history, the chevron sits immediately after the label with a 6px gap (`gap-1.5`), above a full-width 1px `muted-foreground` line 4px below the label; other disclosures keep the chevron at the right edge. The chevron rotates on open; no custom keyboard handling or new color is introduced. |
| Output | Loaded only on expansion. `bg-muted`, `rounded-md`, `font-mono`, `text-control-xs`, 12px padding, bounded scrolling. Exit code and measured duration appear with the Item. Missing, expired and failed requests have distinct text; request failures offer Retry. |
| Connection | A small separate status distinguishes live/reconnecting/authentication from Agent execution. Saved content stays visible while reconnecting. |

The session page has no right panel; Sessions are reached from the sidebar's Recent Sessions. The right Slot is reserved for Session information such as its trigger. [Side panel decision](../pdr/records/PDR-20261128-session-detail-side-panel.md) The page hydrates the initial timeline alongside Session and list data. WebSocket attachment does not block rendering. History is paginated, output bodies are excluded from the initial payload, and updates change the affected Item rather than refetching the whole conversation. Auto-follow applies while the reader is at the bottom; otherwise a New activity action brings them back. The session composer continues to have submission disabled.

The first implementation streams message and tool lifecycle events. Command output becomes available on completion; character-by-character output and Agent control are later stages. See the [session display decision](../pdr/records/PDR-20261121-project-session-timeline.md), [timeline contract](../pdr/records/PDR-20261121-session-execution-timeline.md) and [transport](../pdr/records/PDR-20261121-session-realtime-transport.md).

## Session messages

Saved message bodies render Markdown with compact 18px semibold headings, 16px text and square unordered-list markers. The first list level uses solid squares and nested levels use outlined squares. Links are underlined with the `link` token on the page and the text color inside a message bubble. Inline code uses a muted monospace treatment. Code blocks can scroll horizontally within the message and use Shiki when the fence names a supported language. GFM tables use `border` cell rules and a `muted` header row, follow the column alignment, and scroll horizontally within the message when wider than it. [Session Markdown decision](../pdr/records/PDR-20261228-session-message-markdown-table.md)

## Assets

Project-specific Figma imagery and decorations are downloaded under `apps/web/public/assets/design-system`. Temporary Figma asset URLs are not runtime sources. Generic icons are rendered with Tabler components instead of duplicated SVG exports.

| Asset | Figma node / slot |
| --- | --- |
| tailos-symbol.png | Page / Sidebar Head / Logo |
| demo-avatar.png | Historical preview asset; not used as the authenticated account |
| unread.svg | Card Item / Unread |
| separator.svg | Card Item / Line |

## Verification

Compare the home at 1320 × 832 with the reference: sidebar 240px with a 60px head, no desktop main header, hidden right Slot, content 640px inside 24px gutters, 72px home top padding (48px for the base Page), 140px initial composer and 60px between sections. Use minimum heights rather than clipping long content. Verify initial data without JavaScript, parallel server requests, per-request cache isolation, and no duplicate list requests on hydration, including failure cases. Check narrow screens, synchronized Project selection, Sheet dismissal and focus restoration, draft retention, Session pagination and error recovery. Home initially reads profile, Projects and Sessions in parallel. Verify account success, missing avatars, unauthorized and failed profile requests without fabricated user information. Verify built Worker output under the CSP, including GitHub avatar loading. See [the shared Page decision](../pdr/records/PDR-20261125-shared-page-shell.md).

Run the same checks as CI: `pnpm format:check`, `pnpm lint`, `pnpm test`, `pnpm typecheck`, and `pnpm --filter @tailos/web run build`.
