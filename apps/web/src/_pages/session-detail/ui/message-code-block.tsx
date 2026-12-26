import { IconCopy, IconCheck, IconX } from "@tabler/icons-react";
import { Button } from "@/shared/ui/design-systems";
import styles from "./message-markdown.module.css";
import { Fragment, useEffect, useState } from "react";
import type { ThemedToken } from "shiki/types";

export function MessageCodeBlock({
  source,
  language,
}: {
  source: string;
  language: string | undefined;
}) {
  const [highlight, setHighlight] = useState<{
    source: string;
    language: string;
    tokens: ThemedToken[];
  }>();

  useEffect(() => {
    // The initial HTML includes readable code. Grammars load only in the browser.
    if (!language || import.meta.env.SSR) return;
    let current = true;
    void import("./highlight-message-code")
      .then(({ highlightMessageCode }) =>
        highlightMessageCode(source, language),
      )
      .then((tokens) => {
        if (current && tokens) setHighlight({ source, language, tokens });
      })
      .catch(() => {
        // The plain code is already visible if a grammar fails to load or parse.
      });
    return () => {
      current = false;
    };
  }, [source, language]);

  let code = <>{source}</>;
  if (
    language &&
    highlight?.source === source &&
    highlight.language === language
  ) {
    let end = 0;
    const spans = highlight.tokens.map((token) => {
      // Copy gaps and line endings from the original source.
      const before = source.slice(end, token.offset);
      end = token.offset + token.content.length;
      return (
        <Fragment key={token.offset}>
          {before}
          <span style={{ color: token.color }}>{token.content}</span>
        </Fragment>
      );
    });
    code = (
      <>
        {spans}
        {source.slice(end)}
      </>
    );
  }
  return (
    <div className={styles.codeBlock}>
      <pre>
        <code>{code}</code>
      </pre>
      <CopyCodeButton key={source} source={source} />
    </div>
  );
}

const copyStates = {
  idle: { Icon: IconCopy, label: "コードをコピー" },
  success: { Icon: IconCheck, label: "コピーしました" },
  error: { Icon: IconX, label: "コピーできませんでした" },
};

function CopyCodeButton({ source }: { source: string }) {
  const [result, setResult] = useState<"success" | "error">();
  useEffect(() => {
    if (!result) return;
    const timer = setTimeout(() => setResult(undefined), 2000);
    return () => clearTimeout(timer);
  }, [result]);

  const { Icon, label } = copyStates[result ?? "idle"];
  return (
    <Button
      className={styles.copyButton}
      variant="outline"
      size="icon-sm"
      aria-label={label}
      title={label}
      onPress={async () => {
        try {
          await navigator.clipboard.writeText(source.replace(/\n$/, ""));
          setResult("success");
        } catch {
          setResult("error");
        }
      }}
    >
      <Icon aria-hidden="true" />
    </Button>
  );
}
