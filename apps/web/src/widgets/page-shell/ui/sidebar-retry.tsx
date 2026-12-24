import { Button } from "@/shared/ui/design-systems";

/** Offers to read a list of the sidebar again after a failure. */
export function SidebarRetry({
  message,
  label,
  query,
}: {
  message: string;
  label: string;
  query: { isFetching: boolean; refetch: () => Promise<unknown> };
}) {
  return (
    <div className="px-6 text-xs text-muted-foreground">
      <p role="status">{message}</p>
      <Button
        unstyled
        type="button"
        className="underline"
        isDisabled={query.isFetching}
        onPress={() => void query.refetch()}
      >
        {label}
      </Button>
    </div>
  );
}
