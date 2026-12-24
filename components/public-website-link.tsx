import NextLink from "next/link";
import type { ComponentProps } from "react";
import { websiteLinkAvailable } from "@/lib/navigation/website-publication";

// Unpublished/platform-only destinations are not advertised as public controls.
// Their original labels remain in the platform source; no redirect invents a demo.
export default function PublicWebsiteLink(props: ComponentProps<typeof NextLink>) {
  const href = typeof props.href === "string" ? props.href : props.href.pathname || "/";
  return websiteLinkAvailable(href) ? <NextLink {...props} /> : null;
}
