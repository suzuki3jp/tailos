import { Account } from "./account";

export function AccountPage() {
  return (
    <section className="max-w-lg space-y-5">
      <h1 className="text-3xl font-medium">アカウント</h1>
      <p className="text-muted-foreground">
        Agent・MCP の接続の管理とログアウトができます。
      </p>
      <div className="surface space-y-4">
        <Account />
      </div>
    </section>
  );
}
