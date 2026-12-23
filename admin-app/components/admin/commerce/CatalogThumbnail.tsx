"use client";

import Image from "next/image";
import { Package } from "lucide-react";
import { useState } from "react";

const thumbnailClasses = {
  40: "size-10 rounded-lg",
  48: "h-12 w-16 rounded-lg",
  64: "h-16 w-20 rounded-xl",
};

export function CatalogThumbnail({
  src,
  size,
}: {
  src: string | null;
  size: keyof typeof thumbnailClasses;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showImage = Boolean(src) && src !== failedSrc;

  return (
    <div
      className={`grid shrink-0 place-items-center overflow-hidden border border-border/60 p-1 ${showImage ? "bg-white" : "bg-muted"} ${thumbnailClasses[size]}`}
    >
      {showImage ? (
        <div className="relative size-full">
          <Image
            src={src!}
            alt=""
            fill
            loading="lazy"
            unoptimized
            className="object-contain"
            onError={() => setFailedSrc(src)}
          />
        </div>
      ) : (
        <Package aria-hidden="true" className="size-5 text-muted-foreground" />
      )}
    </div>
  );
}
