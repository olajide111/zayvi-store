import Image from "next/image";

export default function ZayviWordmark({ alt = "Zayvi", className = "block h-auto w-24" }: {
  alt?: string;
  className?: string;
}) {
  return (
    <Image src="/brand/zayvi-wordmark.png" alt={alt} width={768} height={256}
      className={className} unoptimized />
  );
}
