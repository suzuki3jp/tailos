"use client";

import Link from "next/link";
import { Button } from "@/shared/ui/design-systems";
import { useQuery } from "@tanstack/react-query";
import { browserApiBaseUrl } from "@/shared/config";
import { RequestState } from "@/widgets/request-state";
import { accountQueryOptions } from "../api/queries";

export function Account() {
  const account = useQuery(accountQueryOptions());

  if (account.isPending)
    return (
      <p role="status" className="text-muted-foreground">
        ログイン状態を確認しています。
      </p>
    );
  const { data } = account;
  // A failed refetch keeps the data of the last successful one.
  if (account.isError || !data || "error" in data) {
    return (
      <RequestState
        status={data && "error" in data ? data.error : undefined}
        missing="GitHub ログインが設定されていません。"
        retry={() => void account.refetch()}
      />
    );
  }
  return (
    <div className="space-y-4">
      <p className="text-signal">GitHub でログイン済みです。</p>
      <div className="flex flex-wrap gap-3">
        <Link href="/projects" className="action">
          Project 設定を管理
        </Link>
        <Link href="/mcp" className="action">
          MCP キーを管理
        </Link>
        {data.connectEnabled && (
          <Link href="/connect" className="action action-primary">
            Agent 接続を開く
          </Link>
        )}
        <form method="post" action={`${browserApiBaseUrl}/auth/logout`}>
          <Button variant="outline" size="touch" type="submit">
            ログアウト
          </Button>
        </form>
      </div>
    </div>
  );
}
