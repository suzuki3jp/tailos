import type { ComponentProps } from "react";
import type { ImageLoaderProps } from "next/image";

// Vinext's Image needs the app's image endpoint. Stories only need the image.
export default function Image({
  src,
  width,
  loader,
  unoptimized,
  ...props
}: Omit<ComponentProps<"img">, "src" | "width"> & {
  src: string;
  width: number;
  loader?: (props: ImageLoaderProps) => string;
  unoptimized?: boolean;
}) {
  return (
    <img
      {...props}
      src={loader && !unoptimized ? loader({ src, width }) : src}
      width={width}
    />
  );
}
