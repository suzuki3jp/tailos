import Image from "next/image";
import { returnToParam, signInPath } from "@tailos/core/auth";
import { browserApiBaseUrl } from "@/shared/config";
import { Button } from "@/shared/ui/design-systems";
import { GitHubMark } from "./github-mark";

const buttonSize = "min-h-14 gap-2.5 rounded-xl px-5 text-item-title";

export function SignInPage({
  returnTo,
  failed,
  unavailable,
}: {
  returnTo: string;
  failed: boolean;
  unavailable: boolean;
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
        {unavailable ? (
          <>
            <p role="alert" className="text-caption text-destructive">
              ログイン状態を確認できませんでした。
            </p>
            {/* Opens this page again, which checks once more. */}
            <form action={signInPath}>
              <Button
                size="touch"
                type="submit"
                name={returnToParam}
                value={returnTo}
                className={buttonSize}
              >
                再試行
              </Button>
            </form>
          </>
        ) : (
          <>
            {failed && (
              <p role="alert" className="text-caption text-destructive">
                ログインできませんでした。
              </p>
            )}
            <form
              method="post"
              action={`${browserApiBaseUrl}/auth/login${query}`}
            >
              <Button size="touch" type="submit" className={buttonSize}>
                <GitHubMark />
                GitHub でログイン
              </Button>
            </form>
          </>
        )}
      </div>
    </main>
  );
}
