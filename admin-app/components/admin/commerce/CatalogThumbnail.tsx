import Image from "next/image";
import { Package } from "lucide-react";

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
  return (
    <div className={`grid shrink-0 place-items-center overflow-hidden border border-border/60 bg-white p-1.5 ${thumbnailClasses[size]}`}>
      {src ? (
        <div className="relative size-full">
          <Image src={src} alt="" fill loading="lazy" unoptimized className="object-contain" />
        </div>
      ) : (
        <Package aria-hidden="true" className="size-5 text-muted-foreground" />
      )}
    </div>
  );
}
