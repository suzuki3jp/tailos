import Image from "next/image";
import { returnToParam } from "@tailos/core/auth";
import { browserApiBaseUrl } from "@/shared/config";
import { Button } from "@/shared/ui/design-systems";
import { GitHubMark } from "./github-mark";

export function SignInPage({
  returnTo,
  failed,
}: {
  returnTo: string;
  failed: boolean;
}) {
  const query =
    returnTo === "/"
      ? ""
      : `?${new URLSearchParams({ [returnToParam]: returnTo })}`;
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-background px-6 text-foreground">
      <h1 className="flex items-center text-[3.5rem] leading-none font-semibold text-foreground-strong">
        {/* The image has wide margins of its own. */}
        <Image
          src="/assets/design-system/tailos-symbol.png"
          alt=""
          width={120}
          height={120}
          loading="eager"
          className="-mr-3 -ml-7"
        />
        {/* The symbol's long tail makes centered text look raised. */}
        <span className="translate-y-1">Tailos</span>
      </h1>
      <div className="flex flex-col items-center gap-4">
        {failed && (
          <p role="alert" className="text-caption text-destructive">
            ログインできませんでした。
          </p>
        )}
        <form method="post" action={`${browserApiBaseUrl}/auth/login${query}`}>
          <Button
            size="touch"
            type="submit"
            className="min-h-14 gap-2.5 rounded-xl px-5 text-item-title"
          >
            <GitHubMark />
            GitHub でログイン
          </Button>
        </form>
      </div>
    </main>
  );
}
